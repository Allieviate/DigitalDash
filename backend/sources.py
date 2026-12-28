"""Signal sources and the shared snapshot.

Why this exists
---------------
The simulator used to run only when someone asked for data: an HTTP
request arrived, update() ran, the response went out. That is fine for
numbers invented on demand, but real CAN frames arrive on their own
schedule whether anyone is looking or not.

So a background task owns whichever source is configured, reads from
it continuously, and writes into a snapshot. Requests read the
snapshot. Swapping the bench for the car becomes a change of which
class gets constructed, not a rewrite of the request handling.
"""

import asyncio
import logging
import math
import os
import time
from abc import ABC, abstractmethod
from pathlib import Path
from typing import Any, Dict, List, Optional, Set

from hondata_can import HONDATA_IDS, HondataDecoder
from signals import (
    COOLANT_WARN_C,
    FUEL_CYCLE_SECONDS,
    LAMP_TEST_FIELDS,
    LOW_FUEL_PCT,
    OIL_PRESSURE_WARN_PSI,
    RAW_SIGNAL_FIELDS,
    VTEC_ENGAGE_RPM,
    VehicleSignals,
    derive_warnings,
)

logger = logging.getLogger(__name__)


class SignalSnapshot:
    """The most recent signals, plus how old they are.

    Age matters: a gauge showing a plausible number from a source that
    died two minutes ago is worse than a gauge showing nothing.
    """

    def __init__(self):
        self._signals = VehicleSignals()
        self._updated_at: float = 0.0
        self._sequence: int = 0

    def set(self, signals: VehicleSignals) -> None:
        self._signals = signals
        self._updated_at = time.time()
        self._sequence += 1

    def get(self) -> VehicleSignals:
        return self._signals

    @property
    def sequence(self) -> int:
        return self._sequence

    @property
    def age_seconds(self) -> Optional[float]:
        if self._updated_at == 0.0:
            return None
        return time.time() - self._updated_at

    @property
    def is_fresh(self) -> bool:
        age = self.age_seconds
        return age is not None and age < 1.0


class SignalSource(ABC):
    """Anything that can produce VehicleSignals.

    Three methods. A CAN reader, a simulator, and a log replayer all
    satisfy the same contract, which is the whole point.
    """

    name: str = "unknown"
    implemented: bool = True

    @abstractmethod
    async def start(self) -> None:
        """Open whatever the source needs (a bus, a file, nothing)."""

    @abstractmethod
    async def stop(self) -> None:
        """Close it again. Must be safe to call twice."""

    @abstractmethod
    async def next_update(self) -> Optional[VehicleSignals]:
        """Return the latest signals, awaiting new data if needed.

        Returning None means nothing new; the caller just loops.
        """

    def status(self) -> Dict[str, Any]:
        return {"name": self.name, "implemented": self.implemented}


# ============ SIMULATOR ============

class VehicleSimulator:
    """Bench harness. Its job is to let every gauge and every warning
    lamp be exercised without the engine, so that when CAN is wired in
    the wiring is the only untested variable."""

    def __init__(self):
        self.t0 = time.time()
        self.last_update = self.t0
        self.last_blink = 0.0
        self.blink_state = False
        self.signals = VehicleSignals()
        self.overrides: Dict[str, Any] = {}
        self.lamp_test_until: float = 0.0

    def update(self) -> VehicleSignals:
        now = time.time()
        t = now - self.t0

        dt = min(max(now - self.last_update, 0.0), 0.25)
        self.last_update = now

        load = (math.sin(t * 0.15 - math.pi / 2) * 0.5) + 0.5

        self.signals.speed_mph = max(0.0, load * 120.0)
        self.signals.rpm = max(900.0, min(8000.0, 1200.0 + self.signals.speed_mph * 55 + load * 1200))

        sp = self.signals.speed_mph
        if sp < 3:
            self.signals.gear = 0
        elif sp < 30:
            self.signals.gear = 1
        elif sp < 50:
            self.signals.gear = 2
        elif sp < 70:
            self.signals.gear = 3
        elif sp < 95:
            self.signals.gear = 4
        elif sp < 120:
            self.signals.gear = 5
        else:
            self.signals.gear = 6

        self.signals.fuel_pct = 1.0 - ((t / FUEL_CYCLE_SECONDS) % 1.0)

        coolant_target = 35.0 + load * 45.0 + (self.signals.speed_mph / 170.0) * 8.0
        coolant_target = max(20.0, min(98.0, coolant_target))
        self.signals.coolant_temp_c += (coolant_target - self.signals.coolant_temp_c) * 0.35 * dt

        self.signals.intake_air_temp_c = 25.0 + load * 20.0
        self.signals.throttle_pct = min(100.0, load * 100.0)
        self.signals.map_kpa = 30.0 + load * 71.0
        self.signals.oil_pressure_psi = 20 + (self.signals.rpm / 8000) * 60
        self.signals.battery_voltage = 12.6 + (self.signals.rpm / 8000) * 1.8

        phase = t % 20.0
        left_req = 5.0 <= phase < 10.0
        right_req = 10.0 <= phase < 15.0
        hazard_req = phase >= 18.0

        if (now - self.last_blink) > 0.5:
            self.blink_state = not self.blink_state
            self.last_blink = now

        self.signals.turn_left = (left_req or hazard_req) and self.blink_state
        self.signals.turn_right = (right_req or hazard_req) and self.blink_state

        self.signals.headlights = True
        self.signals.high_beams = sp > 60
        self.signals.ac_on = (t % 60.0) < 30.0

        self._apply_raw_overrides()
        derive_warnings(self.signals)
        self.signals.vtec_active = self.signals.rpm >= VTEC_ENGAGE_RPM
        self._apply_flag_overrides()
        self._apply_lamp_test(now)

        return self.signals.model_copy()

    def _apply_raw_overrides(self):
        for key, value in self.overrides.items():
            if key in RAW_SIGNAL_FIELDS:
                setattr(self.signals, key, value)

    def _apply_flag_overrides(self):
        for key, value in self.overrides.items():
            if key not in RAW_SIGNAL_FIELDS:
                setattr(self.signals, key, value)

    def _apply_lamp_test(self, now: float):
        if now < self.lamp_test_until:
            for field in LAMP_TEST_FIELDS:
                setattr(self.signals, field, True)

    # ---- injection control ----

    def set_overrides(self, overrides: Dict[str, Any]) -> Dict[str, Any]:
        valid = VehicleSignals.model_fields.keys()
        unknown = [k for k in overrides if k not in valid]
        if unknown:
            raise ValueError(f"Unknown signal(s): {', '.join(sorted(unknown))}")
        self.overrides.update(overrides)
        return self.overrides

    def clear_overrides(self, fields: Optional[List[str]] = None) -> Dict[str, Any]:
        if fields is None:
            self.overrides.clear()
        else:
            for field in fields:
                self.overrides.pop(field, None)
        return self.overrides

    def start_lamp_test(self, seconds: float):
        self.lamp_test_until = time.time() + seconds


class SimulatorSource(SignalSource):
    """Runs the bench simulator at a fixed tick."""

    name = "simulation"

    def __init__(self, hz: float = 60.0):
        self.simulator = VehicleSimulator()
        self.interval = 1.0 / hz

    async def start(self) -> None:
        logger.info("Signal source: simulation at %.0fHz", 1.0 / self.interval)

    async def stop(self) -> None:
        pass

    async def next_update(self) -> Optional[VehicleSignals]:
        await asyncio.sleep(self.interval)
        return self.simulator.update()


# ============ HONDATA CAN ============

class DecodedCanSource(SignalSource):
    """Everything shared by a source whose data arrives as CAN frames.

    Holds the decoder, the accumulated signals, and the rule about
    which warnings may be derived. Subclasses supply the frames and
    nothing else - HondataCanSource reads them off a real bus,
    CanReplaySource reads them out of a candump log.

    This is deliberately one implementation rather than two. signals.py
    already keeps the thresholds in a single place so that the bench
    and the car cannot disagree about them; the same argument applies
    to the step that turns frames into signals. A replay that decoded
    frames even slightly differently from the live reader would stop
    predicting the car, which is the entire point of having it.
    """

    STALE_AFTER = 3.0

    def __init__(self):
        self.decoder = HondataDecoder()
        self.signals = VehicleSignals()
        self.seen_fields: Set[str] = set()
        self.last_frame_at: Optional[float] = None
        self.last_error: Optional[str] = None
        self._model_fields = set(VehicleSignals.model_fields)

    def _apply_decoded(self) -> VehicleSignals:
        """Fold whatever the decoder knows into the signal set."""
        self.last_frame_at = time.time()

        for key, value in self.decoder.values.items():
            if key in self._model_fields:
                setattr(self.signals, key, value)
                self.seen_fields.add(key)

        self._derive_available()
        return self.signals.model_copy()

    def _derive_available(self) -> None:
        """Only derive a warning whose input has actually arrived.

        derive_warnings() would happily compute oil_pressure_warning
        from VehicleSignals' 40 PSI default and report healthy oil
        pressure on a car with no sender wired. Silence is honest
        there; a confident green light is not.

        A derived field also joins seen_fields once its input has
        arrived, so live_fields means "you can trust this" rather than
        "a frame carried this". Without that the dash cannot tell a
        TEMP HIGH lamp that is genuinely being watched from one with
        nothing behind it, and would dim a working overheat warning.
        """
        if "coolant_temp_c" in self.seen_fields:
            self.signals.high_coolant = self.signals.coolant_temp_c >= COOLANT_WARN_C
            self.seen_fields.add("high_coolant")

        if "fuel_pct" in self.seen_fields:
            self.signals.low_fuel = self.signals.fuel_pct <= LOW_FUEL_PCT
            self.seen_fields.add("low_fuel")

        if "oil_pressure_psi" in self.seen_fields:
            self.signals.oil_pressure_warning = (
                self.signals.oil_pressure_psi < OIL_PRESSURE_WARN_PSI
            )
            self.seen_fields.add("oil_pressure_warning")

        if "map_kpa" in self.seen_fields:
            self.signals.boost_psi = (self.signals.map_kpa - 101.3) * 0.145038
            self.seen_fields.add("boost_psi")

    def _base_status(self) -> Dict[str, Any]:
        age = None
        if self.last_frame_at is not None:
            age = time.time() - self.last_frame_at
        return {
            "name": self.name,
            "implemented": True,
            "receiving": age is not None and age < self.STALE_AFTER,
            "seconds_since_frame": age,
            "live_fields": sorted(self.seen_fields),
            "decoder": self.decoder.stats(),
            "error": self.last_error,
        }


class HondataCanSource(DecodedCanSource):
    """Reads Hondata KPro frames from a SocketCAN interface.

    RECEIVE ONLY. Nothing in this class transmits, and nothing should
    be added that does. The dash is a passive listener on a bus shared
    with the engine management.

    There is one exception that is not ours to make: CAN requires a
    node to acknowledge frames at the bit level, and the controller
    does that in hardware. Setting the interface to listen-only would
    suppress even that, and with the dash as the only other node the
    KPro would go unacknowledged, error-count, and drop to bus-off. So
    the interface runs normally and the software stays silent.

    Verify after a drive:  ip -details -statistics link show can0
    The TX packet count should still be zero.
    """

    name = "hondata_can"

    # A bus that will not open is retried on this schedule rather than
    # being fatal. In the car the Pi and the ECU come up together and
    # can0 can appear a moment after the backend does, and a connector
    # reseated mid-drive should recover without a service restart.
    #
    # It never gives up, because a genuinely miswired car must keep
    # reading as dead for as long as it is dead. Nothing is written to
    # the snapshot while the bus is down, so waiting costs honesty
    # nothing: the dash shows no data rather than invented data.
    REOPEN_BACKOFF_START = 1.0
    REOPEN_BACKOFF_MAX = 10.0

    # How often to repeat an open failure that has not changed.
    #
    # The retry itself stays on its 10 second backoff - the dash should
    # pick CAN up the moment it appears, and that is cheap. What does
    # not need repeating is the log line.
    #
    # Running on a bench with no HAT fitted, this produced three lines
    # every ten seconds: around 26,000 journal lines a day, written to
    # an SD card that has to survive years in a car. Flash wears by
    # writes, and a log that repeats itself is not telling you anything
    # the first line did not.
    ERROR_REPEAT_AFTER = 300.0

    def __init__(self, channel: str = "can0", batch_limit: int = 32):
        super().__init__()
        self.channel = channel
        self.batch_limit = batch_limit
        self.bus = None
        self._reopen_delay = self.REOPEN_BACKOFF_START
        self._last_error_logged = 0.0
        self._errors_suppressed = 0

    def _open(self) -> None:
        """Open the bus. Raises if the interface is not up."""
        import can

        # Hardware acceptance filters. The MCP2515 drops anything that
        # is not Hondata before it ever reaches Python.
        filters = [
            {"can_id": can_id, "can_mask": 0x7FF, "extended": False}
            for can_id in HONDATA_IDS
        ]
        self.bus = can.interface.Bus(
            channel=self.channel,
            interface="socketcan",
            can_filters=filters,
        )

    async def _try_open(self) -> bool:
        """Attempt to open the bus. Records the failure instead of raising."""
        try:
            await asyncio.to_thread(self._open)
        except Exception as exc:
            self.bus = None
            error = f"{type(exc).__name__}: {exc}"
            now = time.monotonic()

            # A different error is always news. The same one is not, so
            # repeat it at most every ERROR_REPEAT_AFTER seconds and say
            # how many attempts it stood for, which keeps the fact that
            # it is still trying visible without the line-per-attempt.
            changed = error != self.last_error
            due = (now - self._last_error_logged) >= self.ERROR_REPEAT_AFTER
            self.last_error = error

            if changed or due:
                suffix = ""
                if self._errors_suppressed:
                    suffix = (
                        f" [{self._errors_suppressed} further attempts since the"
                        " last message, still retrying]"
                    )
                logger.error(
                    "Signal source: cannot open %s (%s). Is the interface up? "
                    "Try: sudo ip link set %s up type can bitrate 500000 "
                    "restart-ms 100%s",
                    self.channel,
                    error,
                    self.channel,
                    suffix,
                )
                self._last_error_logged = now
                self._errors_suppressed = 0
            else:
                self._errors_suppressed += 1
            return False

        self.last_error = None
        # Reset, so a failure after a good open is reported at once
        # rather than being swallowed by the previous outage's window.
        self._errors_suppressed = 0
        self._last_error_logged = 0.0
        self._reopen_delay = self.REOPEN_BACKOFF_START
        logger.info("Signal source: hondata_can on %s (receive only)", self.channel)
        return True

    async def start(self) -> None:
        # A failure here is reported, not raised. next_update() keeps
        # retrying, and produces nothing in the meantime.
        await self._try_open()

    async def stop(self) -> None:
        if self.bus is not None:
            try:
                self.bus.shutdown()
            except Exception:
                logger.exception("Error closing %s", self.channel)
            self.bus = None

    def _read_batch(self):
        """Blocking read, drained in one go.

        Hondata cycles through its packets at 100Hz, so frames arrive
        in bursts. Draining a burst per call keeps thread handoffs to
        a handful per second instead of one per frame.
        """
        messages = []
        first = self.bus.recv(timeout=0.25)
        if first is None:
            return messages
        messages.append(first)
        while len(messages) < self.batch_limit:
            nxt = self.bus.recv(timeout=0.0)
            if nxt is None:
                break
            messages.append(nxt)
        return messages

    async def next_update(self) -> Optional[VehicleSignals]:
        if self.bus is None:
            # Down. Wait, then try again, returning nothing meanwhile so
            # the snapshot stays unwritten and the dash stays honest.
            await asyncio.sleep(self._reopen_delay)
            self._reopen_delay = min(
                self._reopen_delay * 2, self.REOPEN_BACKOFF_MAX
            )
            await self._try_open()
            return None

        try:
            messages = await asyncio.to_thread(self._read_batch)
        except Exception as exc:
            # The bus opened and has since died - the interface went
            # down, or a connector shook loose. Drop it so the reopen
            # path above takes over instead of failing forever.
            self.last_error = f"{type(exc).__name__}: {exc}"
            logger.error("Read failed on %s (%s); reopening", self.channel, self.last_error)
            await self.stop()
            return None

        if not messages:
            return None

        changed = False
        for message in messages:
            if self.decoder.feed(message.arbitration_id, bytes(message.data)):
                changed = True

        if not changed:
            return None

        return self._apply_decoded()

    def status(self) -> Dict[str, Any]:
        # channel and bus_open sit on top of the shared fields. error
        # says why the bus is not open when it is not, which is the
        # difference between "no data because can0 is down" and a
        # shrug.
        return {
            **self._base_status(),
            "channel": self.channel,
            "bus_open": self.bus is not None,
        }


class CanReplaySource(DecodedCanSource):
    """Plays a candump log back through the real decoder.

    Needs no CAN hardware, no SocketCAN and no python-can, so it runs
    the same on Windows, on a Linux desktop and on the Pi. Frames go
    through HondataDecoder and DecodedCanSource exactly as a live bus
    would, which is the point: it exercises the decode path, not a
    second imitation of it.

    Two jobs, and they are the same job:

    Phase 5 wants a capture from the running car replayed against the
    decoder, to settle whether the temperature fields are really
    signed and whether the gear encoding on the wire matches what
    KManager shows. Capture it with `candump -l can0`.

    Before the engine exists, scripts/make_candump.py writes a
    synthetic log in the same format, so the whole path from frame to
    needle can be driven on a desktop.

    Timing comes from the log's own timestamps, so a Hondata capture
    replays at the roughly 14Hz per channel the bus really produces
    rather than as fast as the file can be read. A dash that looks
    smooth only because frames arrived unnaturally fast would be
    telling a comfortable lie about the car.
    """

    name = "replay"

    # A pause longer than this in the log is shortened. Captures often
    # include a gap where the engine was off; sitting through it in
    # real time looks like a hung dash.
    MAX_GAP = 0.5

    def __init__(self, path: str, loop: bool = True):
        super().__init__()
        self.path = Path(path)
        self.loop = loop
        self.frames: List[tuple] = []
        self._index = 0
        self._clock_base = 0.0

    @staticmethod
    def parse_line(line: str) -> Optional[tuple]:
        """Parse one candump line into (timestamp, can_id, data).

        Handles the `candump -l` format:
            (1763000000.123456) can0 660#11940058038E
        and the same without the timestamp, which `candump` prints to
        a terminal:
            can0  660  [6]  11 94 00 58 03 8E
        """
        parts = line.split()
        if not parts:
            return None

        timestamp = None
        if parts[0].startswith("(") and parts[0].endswith(")"):
            try:
                timestamp = float(parts[0][1:-1])
            except ValueError:
                return None
            parts = parts[1:]

        if len(parts) < 2:
            return None

        # Logged form: iface ID#DATA
        if "#" in parts[1]:
            id_text, _, payload = parts[1].partition("#")
        else:
            # Terminal form: iface ID [len] BB BB BB ...
            id_text = parts[1]
            payload = "".join(
                p for p in parts[2:] if len(p) == 2 and not p.startswith("[")
            )

        # A CAN identifier is 3 hex digits for 11-bit or 8 for 29-bit.
        # Checking the width is what separates a frame from a line of
        # prose: without it "# a comment" reads as identifier 0x0A with
        # no data, and a commented-out capture becomes a stream of
        # phantom frames. An empty payload is rejected for the same
        # reason - it carries no dashboard field, so admitting it only
        # inflates the frame count and shifts the replay timing.
        if len(id_text) not in (3, 8) or not payload:
            return None

        try:
            return timestamp, int(id_text, 16), bytes.fromhex(payload)
        except ValueError:
            return None

    def _load(self) -> None:
        frames = []
        first_timestamp = None
        skipped = 0

        with self.path.open("r", encoding="utf-8", errors="replace") as handle:
            for line in handle:
                parsed = self.parse_line(line)
                if parsed is None:
                    if line.strip():
                        skipped += 1
                    continue

                timestamp, can_id, data = parsed
                if timestamp is None:
                    # No timestamps in this file. Space the frames the
                    # way Hondata does: 100Hz across the packets.
                    offset = len(frames) * 0.01
                else:
                    if first_timestamp is None:
                        first_timestamp = timestamp
                    offset = timestamp - first_timestamp
                frames.append((offset, can_id, data))

        self.frames = frames
        if skipped:
            logger.warning("Replay: skipped %d unparseable line(s) in %s", skipped, self.path)

    async def start(self) -> None:
        if not self.path.exists():
            self.last_error = f"no such file: {self.path}"
            logger.error("Replay source: %s", self.last_error)
            return

        try:
            await asyncio.to_thread(self._load)
        except OSError as exc:
            self.last_error = f"{type(exc).__name__}: {exc}"
            logger.error("Replay source: cannot read %s (%s)", self.path, self.last_error)
            return

        if not self.frames:
            self.last_error = f"no CAN frames found in {self.path}"
            logger.error("Replay source: %s", self.last_error)
            return

        self.last_error = None
        self._clock_base = time.monotonic()
        logger.info(
            "Signal source: replaying %d frames from %s (%.1fs, loop=%s)",
            len(self.frames), self.path, self.frames[-1][0], self.loop,
        )

    async def stop(self) -> None:
        pass

    async def next_update(self) -> Optional[VehicleSignals]:
        if not self.frames:
            # Nothing to play. Produce no data rather than inventing
            # any, the same as a bus that will not open.
            await asyncio.sleep(1.0)
            return None

        offset, can_id, data = self.frames[self._index]
        due_in = (self._clock_base + offset) - time.monotonic()
        if due_in > 0:
            await asyncio.sleep(min(due_in, self.MAX_GAP))

        changed = self.decoder.feed(can_id, data)
        self._index += 1

        if self._index >= len(self.frames):
            if not self.loop:
                self.frames = []
                logger.info("Replay finished: %s", self.decoder.stats())
                return self._apply_decoded() if changed else None
            self._index = 0
            self._clock_base = time.monotonic()

        if not changed:
            return None
        return self._apply_decoded()

    def status(self) -> Dict[str, Any]:
        return {
            **self._base_status(),
            "source_file": str(self.path),
            "frames": len(self.frames),
            "position": self._index,
            "loop": self.loop,
        }


class LatchingCanSource(SignalSource):
    """Simulator until real CAN frames arrive, then CAN for good.

    The dash is useful on a bench with no engine attached, and it must
    not lie once there is one. Those pull in opposite directions, and
    the latch is what resolves them.

    Before any CAN frame has ever arrived, the simulator drives the
    gauges. Nothing is connected, nobody is driving, and a dead dash
    teaches you nothing about a layout.

    The moment a real frame is decoded, CAN takes over and the
    simulator is never consulted again - not if the bus goes quiet, not
    if the interface drops, not for the rest of the process's life.
    That is the whole point of the word latch.

    The failure this exists to prevent: a connector shakes loose at
    speed, the dash quietly resumes simulating, and the needles keep
    sweeping plausibly while the real engine does whatever it is doing.
    The driver glances down, sees movement, and reads it as fine. A
    frozen or blank gauge is survivable because it forces a question. A
    confident wrong one does not.

    So once latched, losing CAN surfaces as stale data and a red state,
    never as a return to simulation.
    """

    name = "hondata_can_or_sim"

    # Promote on the first decoded frame. There is no threshold to tune:
    # one real frame means an ECU is talking, and from then on the
    # simulator has no business on this dash.
    STALE_AFTER = 3.0

    def __init__(self, channel: str = "can0"):
        self.can = HondataCanSource(channel=channel)
        self.sim = SimulatorSource()
        self.channel = channel

        # The latch. Set once, never cleared.
        self.can_seen = False
        self.can_seen_at: Optional[float] = None

        self._can_signals: Optional[VehicleSignals] = None
        self._can_task: Optional[asyncio.Task] = None
        self._stopping = False

    async def start(self) -> None:
        await self.sim.start()
        # The CAN reader runs on its own task so a quiet bus cannot
        # stall the simulator. HondataCanSource blocks up to 250ms per
        # read; driving both from one loop would drop the gauges to 4Hz
        # while waiting for an ECU that may not exist.
        self._can_task = asyncio.create_task(self._watch_can())
        logger.info(
            "Signal source: simulating until CAN appears on %s", self.channel
        )

    async def _watch_can(self) -> None:
        try:
            await self.can.start()
        except Exception as exc:
            # A bus that will not open is not fatal here - the simulator
            # is already running. HondataCanSource retries on its own.
            logger.warning("CAN watch: %s: %s", type(exc).__name__, exc)

        while not self._stopping:
            try:
                update = await self.can.next_update()
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                logger.error("CAN watch: %s: %s", type(exc).__name__, exc)
                await asyncio.sleep(1.0)
                continue

            if update is None:
                continue

            self._can_signals = update
            if not self.can_seen:
                self.can_seen = True
                self.can_seen_at = time.time()
                logger.warning(
                    "CAN frames decoded on %s - the simulator is now "
                    "permanently off for this session",
                    self.channel,
                )

    async def stop(self) -> None:
        self._stopping = True
        if self._can_task is not None:
            self._can_task.cancel()
            try:
                await self._can_task
            except asyncio.CancelledError:
                pass
            self._can_task = None
        await self.can.stop()
        await self.sim.stop()

    async def next_update(self) -> Optional[VehicleSignals]:
        if self.can_seen:
            await asyncio.sleep(1 / 60)

            # Latched, and the bus has gone quiet. Return nothing.
            #
            # This used to hand back the last decoded frame forever,
            # reasoning that "status() reports the staleness and the
            # dash dims what it cannot vouch for". The first half was
            # true and the second could never happen, because handing
            # it back is what stopped the dash from finding out:
            # run_source calls snapshot.set() on every non-None value,
            # snapshot.set() stamps _updated_at, so is_fresh was
            # re-asserted sixty times a second against a dead bus.
            #
            # The frontend gate written for exactly this case -
            # "if (!sourceStatus.fresh) return UNAVAILABLE" in
            # VehicleDataContext - therefore never fired. A connector
            # shaken loose at speed left the tach holding 3000, the
            # speed holding its last reading and the coolant holding
            # its last temperature, all at full brightness with no
            # dashes and no warning.
            #
            # SignalSnapshot's own docstring is the judgement on it:
            # "a gauge showing a plausible number from a source that
            # died two minutes ago is worse than a gauge showing
            # nothing."
            #
            # can_seen stays set. The latch is not what was broken -
            # falling back to the simulator is still the one thing
            # this class exists to refuse, and returning None refuses
            # it just as firmly while letting the snapshot go stale.
            if self.mode() == "stale":
                return None

            return self._can_signals

        return await self.sim.next_update()

    def mode(self) -> str:
        """Which badge the dash should show.

        simulation - no CAN has ever been seen; gauges are invented
        live       - CAN is latched and frames are arriving
        stale      - CAN is latched but has gone quiet
        """
        if not self.can_seen:
            return "simulation"

        last = self.can.last_frame_at
        if last is None or (time.time() - last) >= self.STALE_AFTER:
            return "stale"
        return "live"

    def status(self) -> Dict[str, Any]:
        can_status = self.can.status()
        return {
            "name": self.name,
            "implemented": True,
            "mode": self.mode(),
            # Once true this never goes false again, which is what lets
            # the dash distinguish "no ECU yet" from "the ECU stopped
            # talking". They look identical on the wire and mean very
            # different things in a moving car.
            "can_seen": self.can_seen,
            "can_seen_at": self.can_seen_at,
            "channel": self.channel,
            "can": can_status,
            "live_fields": can_status.get("live_fields", []) if self.can_seen else [],
        }


class NullSource(SignalSource):
    """Produces nothing, on purpose.

    Used when a source is configured but cannot run. Falling back to
    the simulator here would be worse: the dash would show a plausible
    coolant temp while the real engine cooks. A dead gauge is honest,
    a lying gauge is not.
    """

    implemented = False

    def __init__(self, name: str, reason: str):
        self.name = name
        self.reason = reason

    async def start(self) -> None:
        logger.error("Signal source %r unavailable: %s", self.name, self.reason)

    async def stop(self) -> None:
        pass

    async def next_update(self) -> Optional[VehicleSignals]:
        await asyncio.sleep(1.0)
        return None

    def status(self) -> Dict[str, Any]:
        return {"name": self.name, "implemented": False, "reason": self.reason}


def create_source(name: str) -> SignalSource:
    """Pick a source by name. Set SIGNAL_SOURCE in backend/.env."""
    key = (name or "").strip().lower()

    if key in ("", "simulation", "simulator", "sim"):
        return SimulatorSource()

    if key in ("hondata_can", "can"):
        try:
            import can  # noqa: F401
        except ImportError:
            # Better a dead dash than one quietly running the
            # simulator in front of a real engine.
            return NullSource(
                "hondata_can",
                "python-can is not installed; rebuild the virtualenv",
            )
        return HondataCanSource(channel=os.environ.get("CAN_CHANNEL", "can0"))

    if key in ("auto", "can_or_sim", "hondata_can_or_sim"):
        # Simulator until an ECU actually talks, then CAN permanently.
        # For bench work on a dash that will later meet an engine.
        try:
            import can  # noqa: F401
        except ImportError:
            return NullSource(
                "hondata_can_or_sim",
                "python-can is not installed; rebuild the virtualenv",
            )
        return LatchingCanSource(channel=os.environ.get("CAN_CHANNEL", "can0"))

    if key in ("replay", "candump"):
        # Needs no CAN hardware, so it runs anywhere - a desktop, the
        # Pi on a bench, or the Pi in the car with the engine off.
        path = os.environ.get("REPLAY_LOG", "")
        if not path:
            return NullSource("replay", "set REPLAY_LOG to a candump log file")
        loop = os.environ.get("REPLAY_LOOP", "1").strip().lower() not in ("0", "false", "no")
        return CanReplaySource(path, loop=loop)

    return NullSource(key, "unrecognised source name")


async def run_source(source: SignalSource, snapshot: SignalSnapshot,
                     odometer: Optional["Odometer"]) -> None:
    """Background loop. Owns the source for the life of the process.

    start() belongs inside the try. It used to sit outside it, and that
    was the whole bug: a source that could not open - a CAN interface
    that is down, which is the normal state at boot until something
    brings it up - raised straight out of this coroutine. Nothing
    awaits this task until shutdown, so the failure was invisible. The
    reader was dead, the snapshot was never written, and
    /api/vehicle-data went on serving VehicleSignals' defaults: rpm
    900, coolant 25C, oil 40 PSI, fuel 100%. A healthy idling engine,
    in front of an engine that might be cooking.

    Inside the try, a start failure is logged, stop() still runs, and
    the snapshot stays unwritten - which /api/source-status reports as
    fresh: false with a null age.
    """
    try:
        await source.start()
        while True:
            try:
                signals = await source.next_update()
            except asyncio.CancelledError:
                raise
            except Exception:
                logger.exception("Signal source %r raised; backing off", source.name)
                await asyncio.sleep(1.0)
                continue

            if signals is not None:
                snapshot.set(signals)
                # Every signal update passes through here, which makes
                # it the one place the odometer can be fed without
                # inventing a second clock or a second loop. It decides
                # for itself whether the source is real; see
                # odometer.is_simulated.
                if odometer is not None:
                    try:
                        odometer.update(signals.speed_mph, source.status())
                    except Exception:
                        # Mileage accounting must never take the dash
                        # down with it.
                        logger.exception("Odometer update failed")
    except asyncio.CancelledError:
        raise
    except Exception:
        logger.exception(
            "Signal source %r could not start; the dash will show no data",
            source.name,
        )
    finally:
        await source.stop()
