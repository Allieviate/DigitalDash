"""Turn-by-turn guidance, as Android Auto actually sends it.

The phone does not send "turn left in 500 feet onto Main Street" as
one message. Channel 11 carries three separate ones, and they arrive
at completely different rates:

    NavigationStatus          nav started, stopped, or rerouting
    NavigationTurnEvent       the maneuver and the street name - once,
                              when the next turn changes
    NavigationDistanceEvent   how far to it - continuously, while
                              you drive toward it

So the state here is assembled from three streams rather than copied
out of one message. That shape is the reason this is a module and not
four lines in server.py.

**The part that matters is expiry.**

A gauge that freezes is wrong. A turn arrow that freezes is dangerous:
it says "turn left in 200 feet" while you are three miles past the
turn, and it says it in exactly the confident way the driver has been
trained to obey. If the phone is unplugged, or OpenAuto dies, or the
USB cable is bad - all of which end the event stream without any
closing message - the arrow has to go away on its own.

That is the honesty rule from the gauges, pointed at something with a
shorter fuse. Nothing here is ever shown on the strength of having
once been true.
"""

from __future__ import annotations

import threading
import time
from typing import Any, Dict, Optional

# How long guidance survives silence.
#
# Distance events arrive roughly once a second while moving, so any
# gap much beyond that means the stream has stopped rather than
# slowed. Ten seconds is deliberately forgiving - a phone at a long
# red light, or a momentary USB hiccup, should not blank the arrow -
# but it is a guess until it has been watched against a real phone.
# If it turns out Maps goes quiet while stationary, this goes up; it
# should never go up past the point where a stale arrow outlives its
# turn.
STALE_AFTER_SECONDS = 10.0

# A turn event with no distance behind it is still worth showing: the
# arrow and the street name are true. But it should not sit there
# forever if the distances never start, so it gets its own, longer
# fuse.
TURN_WITHOUT_DISTANCE_SECONDS = 30.0

# Below either of these the turn is "now" rather than "ahead", which
# is what the cluster uses to go bright. Derived, because the protocol
# has no imminent flag - the Android Automotive cluster API has one,
# and that is a different protocol that this is not.
IMMINENT_SECONDS = 12.0
IMMINENT_METERS = 60.0

# aasdk's NavigationStatus.Enum
STATUS_UNAVAILABLE = 0
STATUS_ACTIVE = 1
STATUS_INACTIVE = 2
STATUS_REROUTING = 3

_STATUS_NAMES = {
    STATUS_UNAVAILABLE: "unavailable",
    STATUS_ACTIVE: "active",
    STATUS_INACTIVE: "inactive",
    STATUS_REROUTING: "rerouting",
}

# aasdk's DistanceUnit.Enum. The *_PARTIAL variants are the phone
# asking for one decimal place - "0.5 mi" rather than "1 mi" - which
# is a display instruction, so it is carried through rather than
# resolved here.
_UNIT_NAMES = {
    0: "unknown",
    1: "meters",
    2: "kilometers",
    3: "kilometers_partial",
    4: "miles",
    5: "miles_partial",
    6: "feet",
    7: "yards",
}

# aasdk's ManeuverType.Enum crossed with ManeuverDirection.Enum.
#
# This is not the flat list of 50-odd maneuvers that the Android
# Automotive cluster API uses. Here the turn and the side it goes are
# two separate fields, so "slight left" is SLIGHT_TURN x LEFT.
_MANEUVER_NAMES = {
    0: "unknown",
    1: "depart",
    2: "name_change",
    3: "slight_turn",
    4: "turn",
    5: "sharp_turn",
    6: "u_turn",
    7: "on_ramp",
    8: "off_ramp",
    9: "fork",
    10: "merge",
    11: "roundabout_enter",
    12: "roundabout_exit",
    13: "roundabout_enter_and_exit",
    14: "straight",
    16: "ferry_boat",
    17: "ferry_train",
    19: "destination",
}

_DIRECTION_NAMES = {0: "unknown", 1: "left", 2: "right", 3: "unspecified"}


def _clean(text: Any, limit: int = 120) -> str:
    """A street name is going on a car's dash, from off the USB port.

    Length-capped and stripped of control characters, because the
    cluster renders it and nothing downstream should have to care how
    long or how strange it is.
    """
    if not isinstance(text, str):
        return ""
    out = "".join(ch for ch in text if ch == " " or ch.isprintable())
    return out.strip()[:limit]


class Navigation:
    """Latest guidance, assembled from the three event streams."""

    def __init__(self, now: Optional[float] = None) -> None:
        self._lock = threading.Lock()
        self._status = STATUS_UNAVAILABLE
        self._status_at = 0.0
        self._turn: Optional[Dict[str, Any]] = None
        self._turn_at = 0.0
        self._distance: Optional[Dict[str, Any]] = None
        self._distance_at = 0.0
        self._last_event_at = 0.0
        self._events = 0

    # -- ingest ----------------------------------------------------

    def on_status(self, status: int, now: Optional[float] = None) -> None:
        t = time.monotonic() if now is None else now
        with self._lock:
            self._events += 1
            self._last_event_at = t
            self._status_at = t
            try:
                self._status = int(status)
            except (TypeError, ValueError):
                self._status = STATUS_UNAVAILABLE
            # Nav ending clears the guidance outright rather than
            # letting it time out: we were told, so there is no reason
            # to leave a turn on screen for another ten seconds.
            if self._status in (STATUS_INACTIVE, STATUS_UNAVAILABLE):
                self._turn = None
                self._distance = None

    def on_turn(self, maneuver_type: int, maneuver_direction: int,
                street_name: str = "", roundabout_exit: int = 0,
                now: Optional[float] = None) -> None:
        t = time.monotonic() if now is None else now
        with self._lock:
            self._events += 1
            self._last_event_at = t
            self._turn_at = t
            self._turn = {
                "maneuver": _MANEUVER_NAMES.get(int(maneuver_type), "unknown"),
                "maneuver_code": int(maneuver_type),
                "direction": _DIRECTION_NAMES.get(int(maneuver_direction), "unknown"),
                "street": _clean(street_name),
                "roundabout_exit": max(0, int(roundabout_exit)),
            }
            # The distance belongs to the turn that was current when
            # it arrived. A new turn invalidates it, and showing the
            # old one against the new arrow would be a plausible,
            # specific, wrong instruction.
            self._distance = None

    def on_distance(self, meters: int, seconds: int = 0, unit: int = 0,
                    now: Optional[float] = None) -> None:
        t = time.monotonic() if now is None else now
        with self._lock:
            self._events += 1
            self._last_event_at = t
            self._distance_at = t
            self._distance = {
                "meters": max(0, int(meters)),
                "seconds": max(0, int(seconds)),
                "unit": _UNIT_NAMES.get(int(unit), "unknown"),
            }

    # -- read ------------------------------------------------------

    def snapshot(self, now: Optional[float] = None) -> Dict[str, Any]:
        t = time.monotonic() if now is None else now
        with self._lock:
            if self._events == 0:
                # Never heard from. Distinct from "nav is off": one
                # means no phone, the other means a phone not
                # navigating, and the cluster may want to say so.
                return {
                    "guidance": None,
                    "status": "unknown",
                    "connected": False,
                    "age_seconds": None,
                }

            age = t - self._last_event_at
            status_name = _STATUS_NAMES.get(self._status, "unknown")
            connected = age <= STALE_AFTER_SECONDS

            if not connected:
                # The stream stopped without saying goodbye. Report
                # the silence; show no turn.
                return {
                    "guidance": None,
                    "status": "stale",
                    "connected": False,
                    "age_seconds": round(age, 1),
                }

            if self._status != STATUS_ACTIVE or self._turn is None:
                # Rerouting lands here too, deliberately. The turn we
                # hold is the one from the route being abandoned, so
                # it is not guidance any more - the cluster shows that
                # it is rerouting rather than an arrow that is about
                # to be replaced.
                return {
                    "guidance": None,
                    "status": status_name,
                    "connected": True,
                    "age_seconds": round(age, 1),
                }

            if self._turn_at and (t - self._turn_at) > TURN_WITHOUT_DISTANCE_SECONDS \
                    and self._distance is None:
                return {
                    "guidance": None,
                    "status": "stale",
                    "connected": True,
                    "age_seconds": round(age, 1),
                }

            guidance = dict(self._turn)
            if self._distance is not None:
                guidance.update(self._distance)
                guidance["imminent"] = (
                    self._distance["meters"] <= IMMINENT_METERS
                    or (0 < self._distance["seconds"] <= IMMINENT_SECONDS)
                )
            else:
                # Arrow and street are known, distance is not. Showing
                # the half we have beats showing nothing, as long as
                # the missing half is missing rather than invented.
                guidance["meters"] = None
                guidance["seconds"] = None
                guidance["unit"] = None
                guidance["imminent"] = False

            return {
                "guidance": guidance,
                "status": status_name,
                "connected": True,
                "age_seconds": round(age, 1),
            }

    def clear(self, now: Optional[float] = None) -> None:
        """Phone gone. Called on USB disconnect rather than waited for."""
        with self._lock:
            self._status = STATUS_UNAVAILABLE
            self._turn = None
            self._distance = None


navigation = Navigation()
