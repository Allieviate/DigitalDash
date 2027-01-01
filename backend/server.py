from fastapi import FastAPI, APIRouter, Request, WebSocket, WebSocketDisconnect, HTTPException
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
import os
import logging
import asyncio
import math
import time
from contextlib import asynccontextmanager
from pathlib import Path
from pydantic import BaseModel
from typing import List, Optional, Dict, Any
from datetime import datetime, timezone

from androidauto import (CONNECTED_STATES as aa_connected_states,
                         act as aa_act, handoff as aa_handoff,
                         request_screen as aa_request_screen,
                         status as aa_status)
from media import media
from navigation import navigation
from odometer import Odometer, is_simulated
import system_net
import system_power
import system_about
from bt_agent import PairingAgent
from bt_media import BluetoothMedia, SnapshotCache, merge_media
from signals import (
    COOLANT_WARN_C,
    LAMP_TEST_FIELDS,
    LOW_FUEL_PCT,
    OIL_PRESSURE_WARN_PSI,
    SIGNAL_SOURCES,
    VTEC_ENGAGE_RPM,
    VehicleSignals,
)
from sources import (
    SignalSnapshot,
    SimulatorSource,
    create_source,
    run_source,
)

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# Configure logging early so startup messages are not swallowed
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

# ============ LOCAL STORAGE ============
# Saved Android Auto devices used to live in MongoDB, with a Docker
# fallback when the apt repository signature failed. That was a server,
# a container runtime and a boot-time dependency in service of a
# handful of key-value records. It is a JSON file now, and the Pi has
# one less thing that has to come up before the dash works.


# ============ SIGNAL SOURCE ============
# Which source this Pi runs is a property of how it is deployed, not a
# user preference, so it lives in backend/.env rather than in the
# settings UI. A dash that silently reverts to simulated data because
# someone cleared browser storage is a bad failure mode.
#
#   SIGNAL_SOURCE=simulation    bench
#   SIGNAL_SOURCE=hondata_can   car

SIGNAL_SOURCE = os.environ.get('SIGNAL_SOURCE', 'simulation')

snapshot = SignalSnapshot()
signal_source = create_source(SIGNAL_SOURCE)
odometer = Odometer()
_source_task: Optional[asyncio.Task] = None


@asynccontextmanager
async def lifespan(app: FastAPI):
    global _source_task
    # The odometer is passed HERE, and this argument being absent was
    # the whole bug. odometer= used to default to None, so the module
    # loaded its reading, served it at /api/odometer, flushed it
    # unchanged on shutdown - and was never once incremented. Twenty
    # four tests covering the integration, the save bounds, the
    # backup recovery and the simulator refusal, all green, on a
    # module production never called. run_source now REQUIRES the
    # argument, so the omission cannot be silent again.
    _source_task = asyncio.create_task(
        run_source(signal_source, snapshot, odometer)
    )
    try:
        yield
    finally:
        # Save before the loop is torn down. A clean stop - a service
        # restart, a reboot, systemctl stop - must not cost miles. The
        # only window left is power being cut without warning, and
        # that one is bounded by SAVE_AFTER_MILES.
        try:
            odometer.flush()
        except Exception:
            logger.exception("Could not flush the odometer on shutdown")

        if _source_task is not None:
            _source_task.cancel()
            try:
                await _source_task
            except asyncio.CancelledError:
                pass


app = FastAPI(lifespan=lifespan)

# Create a router with the /api prefix
api_router = APIRouter(prefix="/api")


def require_simulator():
    """Injection only makes sense against the bench source."""
    if not isinstance(signal_source, SimulatorSource):
        raise HTTPException(
            status_code=409,
            detail=f"Signal source is {signal_source.name!r}; injection requires SIGNAL_SOURCE=simulation"
        )
    return signal_source.simulator


# ============ MODELS ============

# The theme system is gone. ThemeConfig, the THEMES dict and the
# /themes routes went with the frontend half in #163: nothing called
# useTheme, so the theme could never change from type_r, and no
# frontend code has ever fetched /api/themes. Three accent colours
# defined here were a second copy of values that live in
# frontend/src/index.css, which is the duplicated-constant problem
# this project keeps paying for.

# ============ API ROUTES ============

@api_router.get("/")
async def root():
    return {"message": "Accord HMI API v1.0"}

@api_router.get("/vehicle-data", response_model=VehicleSignals)
async def get_vehicle_data():
    """Latest signals from whichever source is running."""
    return snapshot.get()

@api_router.get("/odometer")
async def get_odometer():
    """Total distance travelled.

    Not a sensor reading, so unlike the gauges it is always shown: the
    mileage is recorded history, and losing the speed signal does not
    make the miles already driven unknown.
    """
    return {
        "miles": round(odometer.miles, 1),
        "counting": not is_simulated(signal_source.status()),
    }


LOOPBACK = {"127.0.0.1", "::1", "localhost"}


def require_loopback(request: Request) -> None:
    """Guidance may only be posted from this machine.

    The backend answers on the LAN - that is how the panel reaches it -
    so without this, anything on the network could put a turn arrow on
    the dash of a moving car. OpenAuto runs on the Pi, so loopback
    costs it nothing.
    """
    host = request.client.host if request.client else None
    if host not in LOOPBACK:
        raise HTTPException(status_code=403, detail="navigation is local-only")


class NavStatusIn(BaseModel):
    status: int


class NavTurnIn(BaseModel):
    maneuver_type: int
    maneuver_direction: int = 0
    street_name: str = ""
    roundabout_exit: int = 0


class NavDistanceIn(BaseModel):
    meters: int
    seconds: int = 0
    unit: int = 0


class MediaMetadataIn(BaseModel):
    title: str = ""
    artist: str = ""
    album: str = ""


class MediaPlaybackIn(BaseModel):
    state: int = 0
    source: str = ""


class MediaCommandIn(BaseModel):
    #: One of bt_media.ACTIONS. Validated there against a fixed
    #: table rather than used to build a method name.
    action: str = ""


#: AVRCP over BlueZ. Reads what the phone is playing and presses the
#: four buttons, for the case Android Auto does not cover: music from
#: a phone that is paired but not running an Android Auto session.
bt_media = BluetoothMedia()

#: Three busctl spawns per read, and /api/media is polled every
#: second. See SNAPSHOT_TTL_S.
bt_media_cache = SnapshotCache(bt_media.snapshot)


@api_router.get("/navigation")
async def get_navigation():
    """Turn-by-turn from Android Auto, or nothing.

    Assembled from three separate event streams, and expires on its
    own if they stop - see navigation.py. A turn arrow that outlives
    its turn is worse than no turn arrow.
    """
    return navigation.snapshot()


@api_router.post("/navigation/status")
async def post_nav_status(body: NavStatusIn, request: Request):
    require_loopback(request)
    navigation.on_status(body.status)
    return {"status": "ok"}


@api_router.post("/navigation/turn")
async def post_nav_turn(body: NavTurnIn, request: Request):
    require_loopback(request)
    navigation.on_turn(
        maneuver_type=body.maneuver_type,
        maneuver_direction=body.maneuver_direction,
        street_name=body.street_name,
        roundabout_exit=body.roundabout_exit,
    )
    return {"status": "ok"}


@api_router.post("/navigation/distance")
async def post_nav_distance(body: NavDistanceIn, request: Request):
    require_loopback(request)
    navigation.on_distance(meters=body.meters, seconds=body.seconds, unit=body.unit)
    return {"status": "ok"}


@api_router.get("/media")
async def get_media():
    """What the phone is playing, or nothing.

    Unlike navigation this does not expire on a timer - a six-minute
    song means six minutes without another message, and a paused one
    can sit unchanged for an hour. What ends it is Android Auto going
    away, which is what the handoff state below reports: the bridge
    lives inside autoapp, so when autoapp is gone nothing is playing
    on this dash whatever the last message said.

    THEN BLUETOOTH, which is why this reads two sources. The bridge
    only knows what autoapp told it, so a phone playing music over
    plain A2DP with no Android Auto session left this slot blank -
    correctly, by the logic above, and uselessly. /api/media/bluetooth
    knew the answer and had no caller anywhere in the frontend.

    Offloaded to a thread because the BlueZ read is blocking
    subprocess work and this endpoint is polled once a second by the
    cluster; blocking here stalls the event loop that serves the
    gauges.
    """
    present = aa_handoff().get("state") in aa_connected_states
    state = media.snapshot(connected=present)
    if state.get("track") or not bt_media.available():
        return state
    bt = await asyncio.to_thread(bt_media_cache.get)
    return merge_media(state, bt)


@api_router.post("/androidauto/screen")
async def post_androidauto_screen(request: Request):
    """The cluster's Android Auto button.

    Loopback only, like the rest of the POSTs here. This one ends in
    a signal to autoapp and a window appearing over the instrument
    cluster of a moving car, so it is emphatically not something the
    network should be able to do.
    """
    require_loopback(request)
    return aa_request_screen()


@api_router.post("/media/metadata")
async def post_media_metadata(body: MediaMetadataIn, request: Request):
    require_loopback(request)
    media.on_metadata(title=body.title, artist=body.artist, album=body.album)
    return {"status": "ok"}


@api_router.post("/media/playback")
async def post_media_playback(body: MediaPlaybackIn, request: Request):
    require_loopback(request)
    media.on_playback(state=body.state, source=body.source)
    return {"status": "ok"}


@api_router.get("/media/bluetooth")
async def get_media_bluetooth():
    """What BlueZ says is playing.

    A read, so no loopback guard - it reveals a track title, which
    the dash is already showing on a screen in a car. The POST below
    is a different matter.
    """
    if not bt_media.available():
        return {"connected": False, "state": "none", "track": None,
                "available": False}
    state = dict(await asyncio.to_thread(bt_media_cache.get))
    state["available"] = True
    return state


@api_router.post("/media/command")
async def post_media_command(body: MediaCommandIn, request: Request):
    """Press play, pause, next or previous.

    Loopback only, like every other POST that makes the car do
    something. A page on the network being able to skip the driver's
    music is a small thing; a page on the network being able to do it
    is not.
    """
    require_loopback(request)
    result = bt_media.command(body.action)
    if result.get("ok"):
        # Play and pause are the two things a driver expects to see
        # take effect at once. Waiting out the TTL would make the dash
        # look like it had ignored the press.
        bt_media_cache.invalidate()
    return result


@api_router.post("/navigation/clear")
async def post_nav_clear(request: Request):
    """Phone unplugged. Drops guidance now rather than letting it
    time out, since in this case we actually know."""
    require_loopback(request)
    navigation.clear()
    return {"status": "ok"}


class AndroidAutoIn(BaseModel):
    action: str


@api_router.get("/androidauto")
async def get_androidauto():
    """Whether Android Auto is running, and whether its options
    window is open."""
    return aa_status()


@api_router.get("/androidauto/handoff")
async def get_androidauto_handoff():
    """Where autoapp is in taking or giving back the screen.

    Separate from /androidauto because the dash polls this several
    times a second to time its fade, and that one spawns three
    systemctl processes per call. This reads one short file.

    It is a timing hint, not authority - see androidauto.handoff.
    """
    return aa_handoff()


@api_router.post("/androidauto")
async def post_androidauto(body: AndroidAutoIn, request: Request):
    """stop | setup | close.

    Loopback only, like navigation: this one moves what is on the
    driver's screen, and the panel reaching it is a browser on this
    same machine.
    """
    require_loopback(request)
    result = aa_act(body.action)
    if not result.get("ok"):
        raise HTTPException(status_code=400, detail=result.get("error", "failed"))
    return result


@api_router.get("/source-status")
async def get_source_status():
    """What is feeding the dash, and whether it is still alive."""
    return {
        "source": signal_source.status(),
        "fresh": snapshot.is_fresh,
        "age_seconds": snapshot.age_seconds,
        "sequence": snapshot.sequence,
    }

@api_router.get("/system/about")
async def get_system_about():
    """What machine the dash is running on, for the About page.

    Read-only and unprivileged: nothing here sets anything, nothing
    needs a sudoers entry, and every field comes back None rather
    than raising. The reason someone opens this page is usually that
    something else is already wrong, so it must not be the second
    thing that fails.

    The build's own version and date are not here on purpose. They
    are baked into the frontend bundle at compile time, because a
    folder of static files on the Pi has no git history beside it to
    ask - anything read here would describe the machine rather than
    the build it is serving.
    """
    return system_about.about(
        source_status={
            "source": signal_source.status(),
            "fresh": snapshot.is_fresh,
            "age_seconds": snapshot.age_seconds,
        }
    )


@api_router.get("/system/update-check")
async def get_system_update_check(commit: str = ""):
    """Whether a newer build exists on the branch this dash runs.

    Read-only: it asks GitHub for the head commit and compares. It
    does not pull, build or restart anything. A dashboard that can
    rewrite itself unattended on a car is not a feature anybody asked
    for, and the owner's own rule - that anything which turns off or
    resets the dash is parked-only - points the same way.

    The commit comes from the caller because only the frontend knows
    which build it is: the version is baked into the bundle at build
    time, and the backend process has no way to see it.
    """
    return system_about.check_for_update(commit or None)


@api_router.get("/system/wifi")
async def get_system_wifi():
    """What the Pi's Wi-Fi is doing, or why we cannot say.

    The Connectivity tab's Wi-Fi switch wrote a settings key nothing
    read, which is why it has been drawn greyed out. This is what it
    reads instead. Read-only: nothing here turns a radio on or joins a
    network, which needs privileges and a credential path.
    """
    return system_net.wifi_status()


# One pairing agent for the life of the backend.
#
# It is started on demand rather than at boot: holding a bluetoothctl
# open costs a process, and the dash spends almost all of its life not
# pairing anything.
pairing_agent = PairingAgent()

@api_router.get("/system/bluetooth")
async def get_system_bluetooth():
    """What the Pi's Bluetooth is doing, or why we cannot say."""
    return system_net.bluetooth_status()


class RadioIn(BaseModel):
    on: bool


@api_router.post("/system/wifi/radio")
async def set_system_wifi_radio(body: RadioIn, request: Request):
    """Turn the Wi-Fi radio on or off.

    Loopback-only, like every other POST here. The backend answers on
    the LAN because that is how the panel reaches it, so without this
    anything on the network could switch off the Wi-Fi of a car it does
    not own - and, once joining is wired, do rather more than that.
    """
    require_loopback(request)
    return system_net.set_wifi_radio(body.on)


@api_router.post("/system/bluetooth/power")
async def set_system_bluetooth_power(body: RadioIn, request: Request):
    """Power the Bluetooth adapter up or down. Loopback-only."""
    require_loopback(request)
    return system_net.set_bluetooth_power(body.on)


class DeviceIn(BaseModel):
    address: str


class RebootIn(BaseModel):
    # Only ever sent when the dash could not tell whether the car was
    # moving. It is not a general override: a known non-zero speed is
    # refused with this set.
    confirmed: bool = False


@api_router.post("/system/reboot")
async def post_system_reboot(body: RebootIn, request: Request):
    """Restart the Pi. Loopback-only, and parked-only.

    The button existed and did nothing - handleReboot set a flag,
    cleared it three seconds later, and called nothing at all. A
    control that claims to act and does not is the same class of
    dishonesty as a gauge reading a default, so the owner chose to
    make it work rather than remove it.

    Speed comes from the live snapshot here rather than from the
    caller. A parked check the client supplies is not a check: the
    page asking to reboot would be the page asserting it is safe to.
    """
    require_loopback(request)

    # The module-level SignalSnapshot, read the way every other
    # endpoint reads it: .get() for the signals, .is_fresh for age.
    #
    # A first version invented `signal_source.snapshot().signals`.
    # There is no such attribute - getattr would have returned its
    # default forever, so speed would have read as UNKNOWN on every
    # call. The gate would have asked for confirmation every time and
    # never once checked the speed, while looking like it worked. It
    # also shadowed the module-level `snapshot` on the way past.
    signals = snapshot.get()
    speed = getattr(signals, "speed_mph", None)
    fresh = bool(snapshot.is_fresh)

    gate = system_power.check_parked(speed, fresh, bool(body.confirmed))
    if not gate["ok"]:
        return {
            "ok": False,
            "reason": gate["reason"],
            "needs_confirm": gate["needs_confirm"],
        }

    result = system_power.reboot()
    return {**result, "needs_confirm": False}


@api_router.post("/system/bluetooth/discoverable")
async def set_system_discoverable(body: RadioIn, request: Request):
    """Advertise the adapter so a phone can find it. Loopback-only.

    BlueZ stops advertising on its own after three minutes, and the
    answer says how long so the tab can show it. A car's computer that
    advertises itself for ever is a standing invitation, and an expiry
    nobody has to remember beats a switch someone must tap back.
    """
    require_loopback(request)
    return system_net.set_discoverable(body.on)


@api_router.post("/system/bluetooth/pairable")
async def set_system_pairable(body: RadioIn, request: Request):
    """Accept pairing requests, or stop. Loopback-only."""
    require_loopback(request)
    return system_net.set_pairable(body.on)


@api_router.get("/system/bluetooth/devices")
async def get_system_bluetooth_devices():
    """Every device the adapter knows, with its flags."""
    return system_net.paired_devices()


class ConfirmIn(BaseModel):
    accept: bool


@api_router.get("/system/bluetooth/pairing")
async def bluetooth_pairing_state():
    """Whether a code is waiting to be confirmed, and the last outcome."""
    return pairing_agent.state()


@api_router.post("/system/bluetooth/pairing/start")
async def bluetooth_pairing_start(request: Request):
    """Bring the agent up so a phone's confirmation has somewhere to go."""
    require_loopback(request)
    return pairing_agent.start()


@api_router.post("/system/bluetooth/pairing/stop")
async def bluetooth_pairing_stop(request: Request):
    require_loopback(request)
    pairing_agent.stop()
    return {"ok": True, "reason": None}


@api_router.post("/system/bluetooth/pairing/answer")
async def bluetooth_pairing_answer(body: ConfirmIn, request: Request):
    """Answer the code on screen. Loopback only, like every other
    state-changing call here: without it anything on the network could
    confirm a pairing the owner never saw."""
    require_loopback(request)
    return pairing_agent.answer(bool(body.accept))


@api_router.post("/system/bluetooth/pairing/clear")
async def bluetooth_pairing_clear(request: Request):
    require_loopback(request)
    pairing_agent.clear_result()
    return {"ok": True, "reason": None}


@api_router.post("/system/bluetooth/trust")
async def trust_system_bluetooth_device(body: DeviceIn, request: Request):
    """Let a device reconnect on its own. Loopback-only.

    The address is the first thing in this area that comes from a
    request rather than from a table, and system_net refuses anything
    that is not six colon-separated hex pairs before it runs anything
    at all.
    """
    require_loopback(request)
    return system_net.trust_device(body.address)


@api_router.post("/system/bluetooth/forget")
async def forget_system_bluetooth_device(body: DeviceIn, request: Request):
    """Remove a pairing entirely. Loopback-only."""
    require_loopback(request)
    return system_net.forget_device(body.address)


class JoinIn(BaseModel):
    ssid: str
    password: Optional[str] = None


class NetworkNameIn(BaseModel):
    name: str


@api_router.get("/system/wifi/scan")
async def scan_system_wifi():
    """Wi-Fi networks in range, strongest first, one entry per name."""
    return system_net.scan_networks()


@api_router.get("/system/wifi/saved")
async def saved_system_wifi():
    """Networks NetworkManager already knows."""
    return system_net.saved_networks()


@api_router.post("/system/wifi/join")
async def join_system_wifi(body: JoinIn, request: Request):
    """Join a Wi-Fi network. Loopback-only.

    The password is never logged, never stored by us and never echoed
    back; NetworkManager keeps it, which is its job. The answer is ok
    or not ok, with a reason that names no secret.
    """
    require_loopback(request)
    return system_net.join_network(body.ssid, body.password)


@api_router.post("/system/wifi/forget")
async def forget_system_wifi(body: NetworkNameIn, request: Request):
    """Delete a saved network. Loopback-only."""
    require_loopback(request)
    return system_net.forget_network(body.name)


@api_router.get("/signal-sources")
async def get_signal_sources():
    """Where each signal will really come from once the car is running.

    The dash should treat anything that is not ecu_can as unproven
    until its sender or GPIO input is physically wired."""
    return {
        "sources": SIGNAL_SOURCES,
        "thresholds": {
            "low_fuel_pct": LOW_FUEL_PCT,
            "coolant_warn_c": COOLANT_WARN_C,
            "oil_pressure_warn_psi": OIL_PRESSURE_WARN_PSI,
            "vtec_engage_rpm": VTEC_ENGAGE_RPM,
        },
    }

# Note: /api/settings is gone. The frontend has stored its settings in
# localStorage since the settings cleanup, and never called those
# endpoints. They existed only to keep a MongoDB collection warm.

# ============ BENCH FAULT INJECTION ============

class InjectRequest(BaseModel):
    """Force signals or flags to a value. Raw signals are applied
    before warnings are derived, so injecting coolant_temp_c=118
    lights the overheat lamp the same way the real car would."""
    overrides: Dict[str, Any]

class ClearRequest(BaseModel):
    fields: Optional[List[str]] = None

class LampTestRequest(BaseModel):
    seconds: float = 10.0

@api_router.post("/sim/inject")
async def inject_signals(request: InjectRequest):
    simulator = require_simulator()
    try:
        active = simulator.set_overrides(request.overrides)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    return {"status": "ok", "overrides": active}

@api_router.get("/sim/overrides")
async def get_overrides():
    simulator = require_simulator()
    return {
        "overrides": simulator.overrides,
        "lamp_test_active": time.time() < simulator.lamp_test_until,
    }

@api_router.post("/sim/clear")
async def clear_overrides(request: ClearRequest):
    simulator = require_simulator()
    remaining = simulator.clear_overrides(request.fields)
    return {"status": "ok", "overrides": remaining}

@api_router.post("/sim/lamp-test")
async def lamp_test(request: LampTestRequest):
    """Light every warning lamp at once so the whole panel can be
    confirmed in a single look."""
    simulator = require_simulator()
    simulator.start_lamp_test(request.seconds)
    return {"status": "ok", "seconds": request.seconds, "fields": LAMP_TEST_FIELDS}

@api_router.get("/diagnostics")
async def get_diagnostics():
    """Get detailed diagnostics data (OBD scanner style)"""
    # Every field here is read, never derived.
    #
    # This used to fabricate half of what it returned: engine load as
    # rpm/8000, fuel pressure as 350 + rpm/8000*50, oil temperature as
    # 80 + rpm/8000*30, alternator output as battery voltage plus a
    # half a volt, and - the worst of them - a short fuel trim that
    # was a sine wave of the wall clock. None of those are signals
    # this car sends. They moved when the engine revved, which is
    # exactly what makes invented numbers convincing.
    #
    # They are null now. A null reads as dashes; a plausible number
    # reads as a measurement, and someone diagnosing a running engine
    # off a fabricated fuel trim would be chasing a fault that is not
    # there.
    signals = snapshot.get()
    return {
        "engine": {
            "rpm": round(signals.rpm, 0),
            "load": None,                      # not on KPro's stream
            "coolant_temp_c": round(signals.coolant_temp_c, 1),
            "coolant_temp_f": round(signals.coolant_temp_c * 9/5 + 32, 1),
            "intake_air_temp_c": round(signals.intake_air_temp_c, 1),
            "throttle_position": round(signals.throttle_pct, 1),
            "map_kpa": round(signals.map_kpa, 1),
            "vtec_active": signals.vtec_active,
        },
        "fuel": {
            "fuel_level_pct": round(signals.fuel_pct * 100, 1),
            "fuel_pressure_kpa": None,         # no sender on this car
            "fuel_trim_short": None,           # was sin(wall clock)
            "fuel_trim_long": None,            # was the constant 1.5
        },
        "electrical": {
            "battery_voltage": round(signals.battery_voltage, 2),
            "alternator_output": None,         # not measured separately
        },
        "transmission": {
            "gear": signals.gear,
            "vehicle_speed_mph": round(signals.speed_mph, 0),
            "vehicle_speed_kmh": round(signals.speed_mph * 1.60934, 0),
        },
        "oil": {
            "oil_pressure_psi": round(signals.oil_pressure_psi, 1),
            "oil_temp_c": None,                # no sender on this car
        },
        # The malfunction indicator is real; the code behind it is not
        # readable over this link. "P0118 - Coolant Temp High" used to
        # be returned for any lit lamp, whatever the actual fault -
        # a wrong code sends someone chasing the wrong part.
        "mil": bool(signals.check_engine),
        "dtc_codes": None,
        "source": signal_source.status(),
        "timestamp": datetime.now(timezone.utc).isoformat()
    }

# WebSocket for real-time data
@api_router.websocket("/ws/vehicle-data")
async def websocket_vehicle_data(websocket: WebSocket):
    """Push on change rather than on a timer.

    Hondata transmits at 100Hz cycling through packets, so any one
    channel lands roughly every 70ms. Sending at a fixed 60Hz would
    mean repeating unchanged values most of the time.
    """
    await websocket.accept()
    last_sequence = -1
    try:
        while True:
            if snapshot.sequence != last_sequence:
                last_sequence = snapshot.sequence
                await websocket.send_json(snapshot.get().model_dump())
            await asyncio.sleep(0.005)
    except WebSocketDisconnect:
        pass

# ============ ANDROID AUTO DHU CONTROLLER ============
# For Raspberry Pi 5 Linux - manages OpenAuto or WebAuto subprocess

import subprocess
import signal

class DHUController:
    """
    Android Auto Controller for Raspberry Pi
    Supports both OpenAuto (C++) and WebAuto (Node.js)
    """
    def __init__(self):
        self.process = None
        self.window_id = None

        # Supported Android Auto implementations (in order of preference)
        self.implementations = [
            {
                "name": "openauto-launcher",
                "bin": "/usr/local/bin/openauto-launcher",
                "check": "/usr/local/bin/openauto-launcher",
                "process_name": "autoapp"
            },
            {
                "name": "openauto-build",
                "bin": "/opt/openauto/openauto/build/bin/autoapp",
                "check": "/opt/openauto/openauto/build/bin/autoapp",
                "process_name": "autoapp"
            },
            {
                "name": "openauto-bin",
                "bin": "/opt/openauto/openauto/bin/autoapp",
                "check": "/opt/openauto/openauto/bin/autoapp",
                "process_name": "autoapp"
            },
            {
                "name": "openauto-symlink",
                "bin": "/usr/local/bin/openauto",
                "check": "/usr/local/bin/openauto",
                "process_name": "autoapp"
            },
        ]

    def get_available_implementation(self):
        """Find first available Android Auto implementation"""
        for impl in self.implementations:
            if os.path.exists(impl["check"]):
                return impl
        return None

    def is_running(self):
        if self.process is not None and self.process.poll() is None:
            return True
        # Check if any known process is running
        for impl in self.implementations:
            try:
                result = subprocess.run(['pgrep', '-f', impl["process_name"]], capture_output=True, text=True)
                if result.returncode == 0:
                    return True
            except Exception:
                pass
        return False

    async def start(self, x=640, y=200, width=640, height=480, borderless=True):
        """Launch Android Auto and configure window"""
        if self.is_running():
            return {"status": "running", "message": "Android Auto already running"}

        impl = self.get_available_implementation()

        if not impl:
            return {
                "status": "error", 
                "message": "Android Auto not installed. Run: sudo bash ~/projects/DigitalDash/scripts/install_openauto.sh"
            }

        try:
            env = os.environ.copy()
            env['DISPLAY'] = ':0'

            self.process = subprocess.Popen(
                [impl["bin"]],
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                env=env,
                shell=impl["name"] == "web-auto-electron",
                preexec_fn=os.setsid
            )

            await asyncio.sleep(2.0)
            await self._configure_window(x, y, width, height, borderless)

            return {"status": "running", "message": "OpenAuto started successfully", "pid": self.process.pid}

        except Exception as e:
            logger.error(f"Failed to start OpenAuto: {e}")
            return {"status": "error", "message": str(e)}

    async def _configure_window(self, x, y, width, height, borderless):
        """Configure OpenAuto window position and style using X11 tools"""
        try:
            await asyncio.sleep(1.0)

            result = subprocess.run(
                ["wmctrl", "-l"],
                capture_output=True,
                text=True,
                timeout=5
            )

            window_id = None
            search_terms = ['openauto', 'autoapp', 'android auto', 'aasdk']

            for line in result.stdout.splitlines():
                line_lower = line.lower()
                for term in search_terms:
                    if term in line_lower:
                        window_id = line.split()[0]
                        break
                if window_id:
                    break

            if not window_id:
                if self.process:
                    try:
                        result = subprocess.run(
                            ["xdotool", "search", "--pid", str(self.process.pid)],
                            capture_output=True,
                            text=True,
                            timeout=5
                        )
                        if result.stdout.strip():
                            window_id = result.stdout.strip().split('\n')[0]
                    except Exception:
                        pass

            if not window_id:
                logger.warning("Could not find OpenAuto window - it may need manual positioning")
                return

            self.window_id = window_id

            if borderless:
                subprocess.run(
                    ["xdotool", "windowmove", window_id, str(x), str(y)],
                    timeout=5
                )
                subprocess.run(
                    ["xdotool", "windowsize", window_id, str(width), str(height)],
                    timeout=5
                )
                subprocess.run(
                    ["wmctrl", "-i", "-r", window_id, "-b", "add,above"],
                    timeout=5
                )
            else:
                subprocess.run(
                    ["wmctrl", "-i", "-r", window_id, "-e", f"0,{x},{y},{width},{height}"],
                    timeout=5
                )

            subprocess.run(
                ["wmctrl", "-i", "-a", window_id],
                timeout=5
            )

            logger.info(f"OpenAuto window configured: {window_id} at ({x},{y}) {width}x{height}")

        except FileNotFoundError:
            logger.warning("wmctrl/xdotool not installed. Run: sudo apt install wmctrl xdotool")
        except Exception as e:
            logger.error(f"Error configuring OpenAuto window: {e}")

    async def stop(self):
        """Stop OpenAuto subprocess cleanly"""
        try:
            subprocess.run(['pkill', '-f', 'autoapp'], timeout=5)
            await asyncio.sleep(0.5)

            if self.process is not None:
                try:
                    os.killpg(os.getpgid(self.process.pid), signal.SIGTERM)
                    self.process.wait(timeout=3)
                except Exception:
                    try:
                        os.killpg(os.getpgid(self.process.pid), signal.SIGKILL)
                        self.process.wait(timeout=2)
                    except Exception:
                        pass

            self.process = None
            self.window_id = None
            return {"status": "stopped", "message": "OpenAuto stopped successfully"}

        except Exception as e:
            logger.error(f"Error stopping OpenAuto: {e}")
            return {"status": "error", "message": str(e)}

    def get_status(self):
        """Get current OpenAuto status"""
        if self.is_running():
            pid = self.process.pid if self.process else "unknown"
            return {
                "status": "running",
                "pid": pid,
                "window_id": self.window_id
            }
        return {"status": "stopped"}

# Global DHU controller instance
dhu_controller = DHUController()

# ============ DEVICE PREFERENCES (local JSON) ============

class DevicePreferences(BaseModel):
    serial: str = ""
    device_model: str = ""
    name: str = "Unknown Device"
    connection_type: str = "usb"
    auto_launch: bool = True
    skip_prompt: bool = False
    # Recorded, but not used as the identity. An Android phone
    # re-enumerates from the manufacturer's USB ID to Google's
    # 18d1:2d00 during the accessory handshake, so these change
    # partway through a single connection.
    vendor_id: str = ""
    product_id: str = ""

class DHUStartRequest(BaseModel):
    x: int = 640
    y: int = 200
    width: int = 640
    height: int = 480
    borderless: bool = True
    alwaysOnTop: bool = True

@api_router.post("/dhu/start")
async def start_dhu(config: DHUStartRequest):
    """Start Android Auto DHU with window configuration"""
    return await dhu_controller.start(
        x=config.x,
        y=config.y,
        width=config.width,
        height=config.height,
        borderless=config.borderless
    )

@api_router.post("/dhu/stop")
async def stop_dhu():
    """Stop Android Auto"""
    return await dhu_controller.stop()

@api_router.get("/dhu/status")
async def get_dhu_status():
    """Get DHU status"""
    return dhu_controller.get_status()

# Include the router in the main app
app.include_router(api_router)

# CORS.
#
# `allow_credentials` is False, and that is the whole point of this
# block. It used to be True alongside an origin list defaulting to
# '*', which is the one combination that is worse than either half.
#
# The CORS spec forbids returning `Access-Control-Allow-Origin: *`
# together with `Access-Control-Allow-Credentials: true`, so Starlette
# resolves it by echoing back whatever Origin asked. The effect is
# that ANY page the kiosk browser visits could call this API with
# credentials attached and read the replies.
#
# Nothing here uses credentials. There are no cookies, no
# Authorization header and no withCredentials anywhere in the
# frontend - this API is unauthenticated by design, on a car. So
# turning it off costs nothing and removes the only reason '*' was
# dangerous.
#
# The origin list WAS '*', with a comment saying the proper fix was
# an origin regex for loopback plus the private ranges. This is that
# regex.
#
# Pinning a fixed LIST would break something built on purpose:
# apiUrl.js derives the backend from window.location.hostname so that
# ONE build serves the Pi's own kiosk on localhost AND a browser on
# the workbench pointed at the Pi's address, and keeps working when
# DHCP moves it. A list has to guess all three and goes stale on the
# next lease - the #161 failure mode, every call refused and the dash
# sitting there static.
#
# A regex over the ranges a car's dash can legitimately be reached
# from has no such problem: every address DHCP can hand out on a home
# or workshop network already matches, so the lease can move freely.
#
#   loopback      localhost, 127/8, [::1]
#   private       10/8, 172.16-31/12, 192.168/16
#   link-local    169.254/16, for a laptop plugged straight in
#   mDNS          <host>.local
#
# What it refuses is every PUBLIC origin - which is the entire
# exposure.
#
# Starlette evaluates this with fullmatch, so "192.168.1.1.evil.com"
# cannot match the 192.168 branch however the pattern is anchored -
# fullmatch is what stops it, not the ^ and $. They are kept anyway,
# and belt-and-braces is the wrong reason to keep them: a pattern
# this shape WILL eventually be reused somewhere that calls search,
# and unanchored it hands every private-looking suffix to anyone. The
# tests check it under search as well as under fullmatch, so the
# anchors are not decoration that can be tidied away.
#
# https is absent deliberately: nothing here serves TLS, so an https
# origin reaching this API would mean something unexpected is in
# front of it, and that is worth refusing rather than accommodating.
#
# CORS_ORIGINS still overrides, and when it is set the regex is not
# used - an explicit list is a deliberate act and should win.
LOCAL_ORIGIN_REGEX = (
    r'^http://('
    r'localhost'
    r'|127\.\d{1,3}\.\d{1,3}\.\d{1,3}'
    r'|\[::1\]'
    r'|10\.\d{1,3}\.\d{1,3}\.\d{1,3}'
    r'|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}'
    r'|192\.168\.\d{1,3}\.\d{1,3}'
    r'|169\.254\.\d{1,3}\.\d{1,3}'
    r'|[A-Za-z0-9][A-Za-z0-9-]*\.local'
    r')(:\d{1,5})?$'
)

_cors_env = os.environ.get('CORS_ORIGINS', '').strip()
if _cors_env:
    app.add_middleware(
        CORSMiddleware,
        allow_credentials=False,
        allow_origins=[o.strip() for o in _cors_env.split(',') if o.strip()],
        allow_methods=["*"],
        allow_headers=["*"],
    )
else:
    app.add_middleware(
        CORSMiddleware,
        allow_credentials=False,
        allow_origin_regex=LOCAL_ORIGIN_REGEX,
        allow_methods=["*"],
        allow_headers=["*"],
    )
