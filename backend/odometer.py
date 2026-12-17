"""Total distance travelled.

A factory cluster keeps a mileage count that survives power loss and
cannot be wound back. This is that, and it is the largest thing FRANK
was missing against a real instrument cluster.

Three properties matter, in this order.

**It must never count miles the car did not travel.** The simulator
sweeps speed to 100mph to exercise the gauges; a night on the bench
would otherwise put a few thousand miles on a car sitting in a garage.
So it counts only while the signal source is genuinely live. This is
the honesty rule pointed at history rather than at the current reading:
a number that claims to be distance travelled has to be distance
travelled.

**It must never go backwards.** Only ever added to, never set. On load
it takes the greater of the main file and its backup, so a damaged copy
can lose nothing.

**It must survive the ignition being switched off mid-drive**, without
writing to the SD card hard enough to wear it out. Those pull against
each other, so saves are bounded on both sides: far enough apart to be
gentle on the card, close enough together that a power cut costs a
tenth of a mile.
"""

from __future__ import annotations

import json
import logging
import os
import tempfile
import time
from pathlib import Path
from typing import Any, Dict, Optional

logger = logging.getLogger(__name__)


def default_odometer_path() -> Path:
    """Where the reading lives.

    Same convention as the device store: overridable with
    FRANK_DATA_DIR, otherwise inside the checkout under data/, which is
    gitignored - so it survives a pull, but not `git clean -xdf`.
    """
    override = os.environ.get("FRANK_DATA_DIR")
    base = Path(override) if override else Path(__file__).parent / "data"
    return base / "odometer.json"


def is_simulated(status: Optional[Dict[str, Any]]) -> bool:
    """Whether this source is making the numbers up.

    Two sources simulate and say so differently, exactly as the
    frontend's availabilityOf has to handle: SimulatorSource is *named*
    'simulation' and reports no mode, while LatchingCanSource keeps its
    own name and reports mode 'simulation' until a real frame latches
    it. Accept either.

    Unknown counts as simulated. Refusing to count is recoverable;
    adding miles that were never driven is not.
    """
    if not status:
        return True
    if status.get("name") == "simulation":
        return True
    if status.get("mode") == "simulation":
        return True
    return False


class Odometer:
    """Miles travelled, integrated from road speed."""

    # A power cut can cost at most this much distance.
    SAVE_AFTER_MILES = 0.1

    # ...but never save more often than this. At 60mph a tenth of a
    # mile passes every six seconds, so without a floor the card would
    # take ten writes a minute for the life of the car. With it, an
    # hour of driving costs 360 writes rather than 600, and the worst
    # case loss is whatever was covered in ten seconds.
    SAVE_AFTER_SECONDS = 10.0

    # Speed above this is a decoding fault, not a car. Integrating a
    # spike would add miles that can never be taken off again, so a
    # bad reading is dropped rather than trusted.
    MAX_PLAUSIBLE_MPH = 200.0

    # The longest gap worth integrating across. A backend restart, a
    # paused process or a stalled bus must not turn a ten minute gap
    # into ten minutes at the last known speed.
    MAX_DT_SECONDS = 2.0

    def __init__(self, path: Optional[Path] = None):
        self.path = Path(path) if path else default_odometer_path()
        self.backup_path = self.path.with_suffix(".bak")

        self.miles: float = self._load()
        self._saved_miles: float = self.miles

        # The last sample we were willing to count *from*, and the
        # speed at it. Cleared whenever a sample cannot be trusted, so
        # the interval across untrustworthy time is never integrated.
        self._last_sample: Optional[float] = None
        self._last_speed: float = 0.0

        self._last_save: Optional[float] = None
        self.counted_seconds: float = 0.0

    # ---- reading ----

    def _read_one(self, path: Path) -> Optional[float]:
        try:
            with open(path, "r", encoding="utf-8") as handle:
                data = json.load(handle)
            miles = float(data["miles"])
        except (OSError, ValueError, KeyError, TypeError):
            return None
        # A negative or non-finite reading is damage, not a reading.
        if miles != miles or miles < 0 or miles == float("inf"):
            return None
        return miles

    def _load(self) -> float:
        """The greater of the two copies.

        Taking the max rather than preferring the main file means a
        damaged or stale copy can only ever fail to help - it can never
        wind the reading back.
        """
        candidates = [
            value
            for value in (self._read_one(self.path), self._read_one(self.backup_path))
            if value is not None
        ]
        if not candidates:
            if self.path.exists() or self.backup_path.exists():
                logger.error(
                    "Odometer files at %s exist but could not be read; "
                    "starting from zero rather than guessing",
                    self.path,
                )
            return 0.0
        return max(candidates)

    # ---- counting ----

    def update(self, speed_mph: Any, status: Optional[Dict[str, Any]] = None,
               now: Optional[float] = None) -> None:
        """Add the distance covered since the previous call.

        Call this once per signal update, from wherever the signals
        land. Safe to call when stopped, when the speed is missing, and
        when the source is simulating - each of those simply counts
        nothing.
        """
        now = time.monotonic() if now is None else now

        if is_simulated(status):
            # Nothing is wrong; there is just no car moving. Clearing
            # the mark matters more than it looks: without it the first
            # live sample after CAN latches would integrate all the way
            # back to the last simulated one, quietly backfilling the
            # bench session as real miles.
            self._last_sample = None
            return

        try:
            speed = float(speed_mph)
        except (TypeError, ValueError):
            self._last_sample = None
            return
        if speed != speed or speed < 0 or speed > self.MAX_PLAUSIBLE_MPH:
            # Unreadable or implausible. The interval around it is not
            # trustworthy either, so it is not counted from.
            self._last_sample = None
            return

        previous = self._last_sample
        previous_speed = self._last_speed
        self._last_sample = now
        self._last_speed = speed

        if previous is None:
            # First trustworthy sample. There is no interval behind it
            # yet, and assuming one would invent distance.
            return

        dt = min(now - previous, self.MAX_DT_SECONDS)
        if dt <= 0:
            return

        # Trapezoid rather than rectangle. Over one 60Hz sample the
        # difference is nothing, but it is the right integral and it
        # costs a line: pulling away from a stop should not count the
        # whole interval at the speed reached at the end of it.
        average = (previous_speed + speed) / 2.0
        if average <= 0:
            return

        self.miles += average * dt / 3600.0
        self.counted_seconds += dt
        self._maybe_save(now)

    def _maybe_save(self, now: float) -> None:
        if self.miles - self._saved_miles < self.SAVE_AFTER_MILES:
            return
        if self._last_save is not None and now - self._last_save < self.SAVE_AFTER_SECONDS:
            return
        self.save(now=now)

    # ---- writing ----

    def save(self, now: Optional[float] = None) -> None:
        """Write atomically, main file then backup.

        Same shape as the device store: temp file in the same
        directory, flush, fsync, rename. os.replace is atomic within a
        filesystem, so a power cut leaves either the old file or the
        new one, never half of either.

        The backup is written second and deliberately not atomically
        relative to the main file - the pair can briefly disagree, and
        that is fine, because _load takes the greater of the two.
        """
        if self.miles <= self._saved_miles:
            return

        payload = {
            "miles": round(self.miles, 4),
            "updated": time.time(),
        }

        try:
            self._write(self.path, payload)
            self._write(self.backup_path, payload)
        except OSError:
            # A failed write must not stop the car being driven. Keep
            # counting in memory and try again at the next threshold.
            logger.exception("Could not save the odometer to %s", self.path)
            return

        self._saved_miles = self.miles
        # The caller's clock, not a fresh reading of a different one.
        # Mixing an injected `now` with time.monotonic() here made the
        # rate limit compare two unrelated timebases, and it only
        # showed up because a test drove the clock by hand.
        self._last_save = time.monotonic() if now is None else now

    def _write(self, path: Path, payload: Dict[str, Any]) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp_fd, tmp_name = tempfile.mkstemp(
            dir=str(path.parent), prefix=".odo-", suffix=".tmp"
        )
        try:
            with os.fdopen(tmp_fd, "w", encoding="utf-8") as handle:
                json.dump(payload, handle, sort_keys=True)
                handle.flush()
                os.fsync(handle.fileno())
            os.replace(tmp_name, path)
        except OSError:
            try:
                os.unlink(tmp_name)
            except OSError:
                pass
            raise

    def flush(self) -> None:
        """Save whatever is pending. For a clean shutdown.

        The only loss window FRANK cannot close by itself is power
        being cut without warning. Everything else - a service restart,
        a reboot, a deliberate stop - comes through here first.
        """
        self.save()
