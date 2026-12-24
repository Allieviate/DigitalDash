"""Road test sessions: pick values parked, watch them driving, review parked.

The shape of this comes from how the dash differs from a handheld
scan tool. A handheld sees the car from the moment it is plugged in.
The dash is already on the bus for the whole drive, so the thing it
can do that a Snap-on cannot is watch a complete run and keep it.

## The rule, and what it is actually protecting against

Live data wants to be read while driving - that is the point of it.
But asking for live data means transmitting, and the gate in
obd_dtc.py refuses to transmit while moving.

Those are two different worries wearing one coat:

  bus traffic     small. A few requests a second is nothing on a
                  500kbps bus, and technicians road-test with
                  scan tools plugged in as a matter of course.

  the driver      the real one. Scrolling a menu, picking PIDs and
                  reading graphs at speed is the hazard, and it has
                  nothing to do with CAN.

So the split is by interaction, not by traffic. Choosing what to
watch, and reviewing afterwards, require a stopped car. Watching
the values you already chose does not - the screen is read-only
and the data arrives on its own.

## Writes

One file per drive on the Pi, written in batches and capped.

Not an arbitrary caution: the SD card in this car has already died
once. Flash wears by write cycles, so a recorder that appends every
sample individually at 5Hz is 18,000 writes an hour aimed at the one
component whose failure takes the whole dash down. Batching turns
that into a few hundred.

Reaching the cap stops the recording and says so. It does not wrap
or silently drop samples: a log with a hole in it is worse than a
log that ended, because you cannot tell which one you are looking at.
"""

import time
from typing import Any, Dict, List, Optional, Sequence, Tuple

# ---- session states ----
IDLE = "idle"
SELECTING = "selecting"      # choosing which PIDs to watch - parked
RECORDING = "recording"      # the road test itself - read-only screen
REVIEWING = "reviewing"      # graphs, afterwards - parked

# Reusing the gate's threshold rather than declaring a second one.
# Two independent definitions of "stopped" is how they drift apart.
from obd_dtc import STOPPED_BELOW_MPH  # noqa: E402

# How often the buffer is flushed to disk. Either condition fires.
#
# 5 seconds at 5Hz is ~25 samples a write, so a half-hour drive is
# around 360 writes instead of 9,000. The sample count is the second
# trigger so a faster poll rate does not grow the buffer unbounded.
FLUSH_EVERY_SECONDS = 5.0
FLUSH_EVERY_SAMPLES = 50

# A drive's log is capped. At 5Hz with a handful of PIDs a sample is
# a couple of hundred bytes, so 16MB is many hours - long enough that
# hitting it means something is wrong, not that someone drove far.
MAX_FILE_BYTES = 16 * 1024 * 1024

# An upper bound on how many PIDs may be watched at once. Each one is
# its own request-and-answer, so the poll rate per value falls as this
# grows - eight at 5Hz is already 40 exchanges a second.
MAX_SELECTED_PIDS = 8


def is_stopped(speed_mph: Optional[float]) -> bool:
    """Unknown speed is not stopped. Same rule as the diagnostic gate."""
    if speed_mph is None:
        return False
    return speed_mph < STOPPED_BELOW_MPH


def may_enter(state: str, *, speed_mph: Optional[float]) -> Tuple[bool, str]:
    """Whether the session may move into this state right now.

    Returns (allowed, reason), the reason written to be shown.
    """
    if state not in (IDLE, SELECTING, RECORDING, REVIEWING):
        raise ValueError(f"unknown road test state: {state!r}")

    # Stopping a recording is always allowed. It is one tap, it
    # reduces bus traffic, and refusing it would mean the only way to
    # end a run is to pull over - which is worse for the driver than
    # the tap.
    if state == IDLE:
        return True, "OK"

    # Everything else is an interaction: picking values, or reading
    # graphs. Those need the car stopped.
    if state in (SELECTING, REVIEWING):
        if not is_stopped(speed_mph):
            return False, "Stop the car to change what's being watched."
        return True, "OK"

    # Starting a run is itself an interaction, so it starts parked -
    # but once running it continues at any speed. That is the whole
    # point of a road test.
    if not is_stopped(speed_mph):
        return False, "Stop the car to start a road test."
    return True, "OK"


def may_continue_recording(*, speed_mph: Optional[float]) -> bool:
    """A run in progress is never interrupted by speed.

    Separate from may_enter on purpose. Entering RECORDING requires a
    stopped car; staying there does not, and conflating the two would
    cut the recording off at the end of the driveway.
    """
    return True


class SampleBuffer:
    """Batches samples and enforces the cap.

    Holds no file handle. The caller does the writing, which keeps
    this testable without touching a disk and keeps the wear policy
    in one readable place.
    """

    def __init__(
        self,
        *,
        flush_every_seconds: float = FLUSH_EVERY_SECONDS,
        flush_every_samples: int = FLUSH_EVERY_SAMPLES,
        max_file_bytes: int = MAX_FILE_BYTES,
    ):
        if flush_every_samples < 1:
            raise ValueError("flush_every_samples must be at least 1")
        self.flush_every_seconds = flush_every_seconds
        self.flush_every_samples = flush_every_samples
        self.max_file_bytes = max_file_bytes

        self._pending: List[Dict[str, Any]] = []
        self._bytes_written = 0
        self._last_flush = time.monotonic()
        self.stopped_reason: Optional[str] = None

    @property
    def bytes_written(self) -> int:
        return self._bytes_written

    @property
    def pending_count(self) -> int:
        return len(self._pending)

    @property
    def full(self) -> bool:
        return self._bytes_written >= self.max_file_bytes

    def append(self, sample: Dict[str, Any]) -> bool:
        """Queue a sample. False once the cap has been reached."""
        if self.full:
            self.stopped_reason = "Recording stopped: log size limit reached."
            return False
        self._pending.append(sample)
        return True

    def due(self, now: Optional[float] = None) -> bool:
        """Whether it is time to write, by either trigger."""
        if not self._pending:
            return False
        if len(self._pending) >= self.flush_every_samples:
            return True
        now = time.monotonic() if now is None else now
        return (now - self._last_flush) >= self.flush_every_seconds

    def drain(self, now: Optional[float] = None) -> List[Dict[str, Any]]:
        """Hand over the queued samples and reset the timer.

        Returns a new list, so a caller that holds onto it cannot be
        surprised by the next append.
        """
        batch = self._pending
        self._pending = []
        self._last_flush = time.monotonic() if now is None else now
        return batch

    def record_written(self, byte_count: int) -> None:
        """Told after a successful write, so the cap tracks reality."""
        if byte_count < 0:
            raise ValueError("byte_count cannot be negative")
        self._bytes_written += byte_count


def validate_selection(pids: Sequence[str]) -> Tuple[bool, str]:
    """Whether this set of PIDs may be watched at once."""
    if not pids:
        return False, "Pick at least one value to watch."
    if len(set(pids)) != len(pids):
        return False, "The same value is selected twice."
    if len(pids) > MAX_SELECTED_PIDS:
        return False, (
            f"Too many values selected — {MAX_SELECTED_PIDS} is the limit, "
            "so each one updates often enough to be useful.")
    return True, "OK"
