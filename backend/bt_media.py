"""Media controls over Bluetooth AVRCP, through BlueZ.

WHY THIS EXISTS

Android Auto carries its own media metadata and FRANK already shows
it (see media.py and the openauto bridge). This is the other half:
the dash being able to PRESS play, pause, next and previous, and to
read what is playing when Android Auto is not the thing playing it -
a phone connected for music alone, or the radio app, or anything
else BlueZ can see.

The owner chose Bluetooth over an Android Auto input channel for
this, and the reason holds up: AVRCP is what a car stereo uses, it
works whether or not the Android Auto session is up, and the phone
is paired anyway.

WHY busctl AND NOT A PYTHON D-BUS BINDING

BlueZ exposes org.bluez.MediaPlayer1 on the system bus. The usual way
to reach that from Python is dbus-python or pydbus, neither of which
is installed on the Pi, and adding a compiled dependency to a car's
dash for four buttons is a poor trade.

busctl ships with systemd, which the Pi is already running, and it
speaks JSON. So this shells out to it the same way system_net.py
shells out to nmcli - absolute path, fixed argument list, never a
shell string. The backend's PATH is the venv only, so an absolute
path is not optional here.

WHAT IS TESTABLE AND WHAT IS NOT

Everything that reads or decides is a pure function over real busctl
output. The process is injectable. What remains unproven without a
phone and an adapter is the single line that actually runs busctl -
which is the same shape bt_agent.py settled on, for the same reason.

The JSON shapes below are BlueZ's as documented. They have NOT been
confirmed against the owner's BlueZ version, so the parsers are
written to tolerate a missing key rather than to assume one, and
every one of them returns something usable on garbage.
"""

from __future__ import annotations

import json
import os
import subprocess
import time
from typing import Any, Callable, Dict, List, Optional

BUSCTL_CANDIDATES = ("/usr/bin/busctl", "/bin/busctl")

#: How long one BlueZ read is reused before busctl is asked again.
#:
#: The cluster polls /api/media once a second. One read here is THREE
#: subprocess spawns - tree, Track, Status - and each may block for up
#: to CALL_TIMEOUT_S. Three spawns a second, for ever, on the same
#: event loop that answers the gauges is how a media slot freezes a
#: tachometer. A track changes every few minutes, so reusing an answer
#: for a few seconds costs nothing anybody can see.
SNAPSHOT_TTL_S = 3.0

#: What the dash calls a track that arrived over AVRCP rather than
#: from the Android Auto bridge.
BLUETOOTH_SOURCE = "Bluetooth"

#: How long a busctl call may take before it is abandoned. A hung
#: call must never hold the signal loop, and D-Bus on a healthy
#: system answers in milliseconds.
CALL_TIMEOUT_S = 2.0

#: BlueZ reports these; the dash's own vocabulary is in media.py.
#: Mapped rather than passed through, so a BlueZ release inventing a
#: new one cannot put an unknown string on the dash.
_STATUS_MAP = {
    "playing": "playing",
    "paused": "paused",
    "stopped": "stopped",
    "forward-seek": "playing",
    "reverse-seek": "playing",
    "error": "stopped",
}

#: What the dash may ask for. A fixed set, looked up - never a
#: method name taken from a request, which is the same rule the
#: sudoers drop-ins follow.
ACTIONS = {
    "play": "Play",
    "pause": "Pause",
    "next": "Next",
    "previous": "Previous",
}


def resolve_busctl() -> Optional[str]:
    for path in BUSCTL_CANDIDATES:
        if os.path.exists(path):
            return path
    return None


def _unwrap(value: Any) -> Any:
    """busctl's JSON wraps every value as {"type": ..., "data": ...}.

    Nested variants wrap again, so this unwraps until it reaches
    something that is not a wrapper. Written as a loop rather than
    recursion because a malformed reply should cost a few iterations,
    not a stack.
    """
    seen = 0
    while isinstance(value, dict) and "data" in value and "type" in value and seen < 8:
        value = value["data"]
        seen += 1
    return value


def parse_player_paths(tree_output: str) -> List[str]:
    """Every MediaPlayer1 object path in `busctl tree org.bluez` output.

    The tree is drawn with box characters and indentation; the paths
    are the only thing on each line that starts with a slash. A
    player path looks like
    /org/bluez/hci0/dev_AA_BB_CC_DD_EE_FF/player0.

    Returns them in the order found, because a phone that has just
    connected tends to appear last and the newest player is the one
    somebody is listening to.
    """
    paths: List[str] = []
    for raw in (tree_output or "").splitlines():
        start = raw.find("/org/bluez")
        if start < 0:
            continue
        path = raw[start:].strip()
        if "/player" in path and path not in paths:
            paths.append(path)
    return paths


def parse_track(json_text: str) -> Optional[Dict[str, Any]]:
    """The Track property as the dash wants it, or None.

    BlueZ gives a{sv} with any of Title, Artist, Album, Duration.
    A track with no title is not a track worth showing - the slot
    would say nothing - so that returns None rather than a blank.
    """
    try:
        payload = json.loads(json_text)
    except (ValueError, TypeError):
        return None
    data = _unwrap(payload)
    if isinstance(data, list):
        data = data[0] if data else None
    if not isinstance(data, dict):
        return None

    def field(name: str) -> str:
        value = _unwrap(data.get(name))
        return value.strip() if isinstance(value, str) else ""

    title = field("Title")
    if not title:
        return None
    duration = _unwrap(data.get("Duration"))
    return {
        "title": title,
        "artist": field("Artist"),
        "album": field("Album"),
        # BlueZ reports milliseconds; the dash thinks in seconds.
        "duration": round(duration / 1000) if isinstance(duration, int) and duration > 0 else 0,
    }


def parse_status(json_text: str) -> str:
    """The Status property, mapped into the dash's vocabulary.

    Anything unrecognised becomes 'stopped' rather than passing
    through: an unknown string on a dash is worse than a wrong one,
    because nothing downstream knows what to do with it.
    """
    try:
        payload = json.loads(json_text)
    except (ValueError, TypeError):
        return "stopped"
    value = _unwrap(payload)
    if not isinstance(value, str):
        return "stopped"
    return _STATUS_MAP.get(value.strip().lower(), "stopped")


def merge_media(aa: Dict[str, Any], bt: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    """One answer for the media slot, out of the two things that know.

    WHY THIS IS IN THE BACKEND AND NOT THE HOOK

    useMedia.js already says it, about itself: "The backend decides
    when a track stops counting - see media.py. This does not add
    rules of its own, because two places deciding when to blank the
    same slot is how they end up disagreeing." Merging in the hook
    would have been precisely that second decider.

    PRECEDENCE

    Android Auto wins whenever it has a track. It carries more than
    AVRCP does and it is the thing already on the screen. Bluetooth
    answers the case that nothing answered before: a phone playing
    music with no Android Auto session - which is what a car stereo
    does, and what the owner was doing when the slot sat blank.

    THE HONESTY RULE

    A connected phone that has not told us a title comes back
    connected with no track. That is a different fact from nothing
    being connected, and the slot is entitled to the difference. It
    must not fill the gap with a placeholder, which is why there is no
    branch here that invents one.
    """
    if aa.get("track"):
        return aa
    if not isinstance(bt, dict) or not bt.get("connected"):
        return aa

    track = bt.get("track")
    if not track:
        # A phone is sitting there connected and has told us nothing
        # worth printing. Say connected; say nothing else.
        return {**aa, "connected": True, "source": BLUETOOTH_SOURCE}

    return {
        "track": track,
        "state": bt.get("state") or "none",
        "source": BLUETOOTH_SOURCE,
        "connected": True,
        # media.py measures age from the last bridge message. AVRCP is
        # polled, so there is no equivalent and None is the honest
        # answer rather than a zero that would read as "just now".
        "age_seconds": None,
    }


class SnapshotCache:
    """A short-lived copy of the last BlueZ answer.

    Deliberately NOT inside BluetoothMedia.snapshot(). A test pins
    that the player path is looked up on every call, and the reason it
    gives is sound: a cached path outlives the phone that owned it,
    and the dash would question a dead object and report the silence
    as a stopped track. This caches the ANSWER, not the path, and
    drops it on a timer.

    `clock` is injectable so expiry can be tested without sleeping.
    """

    def __init__(self, read: Callable[[], Dict[str, Any]],
                 ttl_s: float = SNAPSHOT_TTL_S,
                 clock: Callable[[], float] = time.monotonic):
        self._read = read
        self._ttl = ttl_s
        self._clock = clock
        self._value: Optional[Dict[str, Any]] = None
        self._at: Optional[float] = None

    def get(self) -> Dict[str, Any]:
        now = self._clock()
        if self._value is not None and self._at is not None \
                and now - self._at < self._ttl:
            return self._value
        self._value = self._read()
        self._at = now
        return self._value

    def invalidate(self) -> None:
        """Forget it, so the next poll re-reads.

        Called after a button press: play and pause are the two things
        a driver expects to see take effect at once, and waiting out
        the TTL would make the dash look like it had ignored them.
        """
        self._value = None
        self._at = None


class BluetoothMedia:
    """Reads and controls whatever BlueZ is playing.

    `run` is injectable so every path above the process boundary can
    be exercised against recorded busctl output. It takes an argument
    LIST and returns (ok, stdout) - never a shell string, so there is
    nothing for a track title to escape into.
    """

    def __init__(self, run: Optional[Callable[[List[str]], Any]] = None):
        self._run = run or self._run_busctl
        self._player: Optional[str] = None

    # ── process boundary ─────────────────────────────────────────

    @staticmethod
    def _run_busctl(args: List[str]):
        """The one part a phone is needed to prove."""
        binary = resolve_busctl()
        if not binary:
            return False, ""
        try:
            done = subprocess.run(
                [binary] + args,
                capture_output=True, text=True, timeout=CALL_TIMEOUT_S, check=False,
            )
        except (OSError, subprocess.SubprocessError):
            return False, ""
        return done.returncode == 0, done.stdout or ""

    # ── reading ──────────────────────────────────────────────────

    def available(self) -> bool:
        return resolve_busctl() is not None

    def find_player(self) -> Optional[str]:
        """The newest MediaPlayer1 path, or None if nothing is playing.

        Re-read rather than cached between calls: a phone that
        disconnects takes its player object with it, and a cached
        path would have the dash asking an object that no longer
        exists and reporting the silence as a stopped track.
        """
        ok, out = self._run(["tree", "org.bluez"])
        if not ok:
            self._player = None
            return None
        paths = parse_player_paths(out)
        self._player = paths[-1] if paths else None
        return self._player

    def _property(self, player: str, name: str) -> Optional[str]:
        ok, out = self._run([
            "--json=short", "get-property", "org.bluez", player,
            "org.bluez.MediaPlayer1", name,
        ])
        return out if ok else None

    def snapshot(self) -> Dict[str, Any]:
        """What is playing right now, in the dash's own shape.

        Returns connected=False when there is no player at all, which
        is a different fact from a player that is paused - and the
        media slot needs to tell those apart to avoid claiming no
        device while a phone sits connected and quiet.
        """
        player = self.find_player()
        if not player:
            return {"connected": False, "state": "none", "track": None}
        raw_track = self._property(player, "Track")
        raw_status = self._property(player, "Status")
        return {
            "connected": True,
            "state": parse_status(raw_status) if raw_status is not None else "stopped",
            "track": parse_track(raw_track) if raw_track is not None else None,
        }

    # ── control ──────────────────────────────────────────────────

    def command(self, action: str) -> Dict[str, Any]:
        """Press one of the four buttons.

        `action` is looked up in a fixed table and never used to build
        a method name. A request that names something else is refused
        before anything is spawned - the same rule the sudoers
        drop-ins follow, and for the same reason.
        """
        method = ACTIONS.get(str(action or "").strip().lower())
        if not method:
            return {"ok": False, "reason": "unknown action"}
        player = self._player or self.find_player()
        if not player:
            return {"ok": False, "reason": "no player"}
        ok, _ = self._run([
            "call", "org.bluez", player, "org.bluez.MediaPlayer1", method,
        ])
        if not ok:
            # The player may have gone between finding it and calling
            # it. Drop it so the next call looks again rather than
            # asking the same dead object.
            self._player = None
            return {"ok": False, "reason": "player did not answer"}
        return {"ok": True, "action": method}
