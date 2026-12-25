"""The latch: simulator until CAN speaks, then CAN for good.

Every test here is really one question - can the dash ever go back to
inventing numbers after it has seen a real engine? The answer has to
be no, because the failure is silent: a loose connector at speed, the
needles still sweeping plausibly, and a driver reading movement as
health.
"""

import asyncio
import sys
import time
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from signals import VehicleSignals  # noqa: E402
from sources import LatchingCanSource  # noqa: E402


def make_source():
    """A latching source with both halves stubbed out.

    The real HondataCanSource needs python-can and a bus; the real
    simulator sweeps on a clock. Neither is what these tests are about.
    """
    src = LatchingCanSource(channel="fake0")

    class FakeSim:
        def __init__(self):
            self.ticks = 0

        async def start(self):
            pass

        async def stop(self):
            pass

        async def next_update(self):
            self.ticks += 1
            # A value no real decode would produce, so a test can tell
            # simulated data from CAN data at a glance.
            return VehicleSignals(rpm=1111.0)

    src.sim = FakeSim()
    return src


def set_can(src, rpm, seen_at=None):
    """Pretend a frame arrived and was decoded."""
    src._can_signals = VehicleSignals(rpm=rpm)
    src.can.last_frame_at = seen_at if seen_at is not None else time.time()


class TestBeforeAnyCan:
    def test_simulator_drives_the_gauges(self):
        src = make_source()
        update = asyncio.run(src.next_update())
        assert update.rpm == 1111.0
        assert src.can_seen is False

    def test_mode_is_simulation(self):
        assert make_source().mode() == "simulation"

    def test_status_reports_no_live_fields(self):
        # Nothing has been measured, so the dash must not be told any
        # field is trustworthy.
        assert make_source().status()["live_fields"] == []


class TestTheLatch:
    def test_first_frame_latches(self):
        src = make_source()
        assert src.can_seen is False
        src.can_seen = True            # what _watch_can does on a frame
        src.can_seen_at = time.time()
        set_can(src, 3000.0)

        assert asyncio.run(src.next_update()).rpm == 3000.0
        assert src.mode() == "live"

    def test_simulator_is_never_consulted_again(self):
        src = make_source()
        src.can_seen = True
        set_can(src, 3000.0)

        for _ in range(5):
            asyncio.run(src.next_update())

        # The telling assertion: the simulator never ticked, so it
        # cannot have contributed a single value.
        assert src.sim.ticks == 0

    def test_losing_can_does_not_resume_simulation(self):
        src = make_source()
        src.can_seen = True
        # Last frame well beyond the stale threshold: the bus has gone
        # quiet mid-drive, which is exactly the dangerous moment.
        set_can(src, 3000.0, seen_at=time.time() - 60)

        update = asyncio.run(src.next_update())

        assert src.mode() == "stale"
        # The latch holds: no simulator tick, ever. That is the thing
        # this class exists to refuse and it is unchanged.
        assert src.sim.ticks == 0

        # Nothing is handed back once the bus is quiet.
        #
        # This assertion used to read `update.rpm == 3000.0`, with the
        # comment "Frozen is honest; a fresh plausible number would not
        # be." The instinct was right and the mechanism defeated it.
        # run_source calls snapshot.set() on every non-None value, and
        # snapshot.set() stamps _updated_at - so handing back the
        # frozen frame re-asserted freshness sixty times a second
        # against a dead bus, and the frontend gate written for this
        # exact case ("if (!sourceStatus.fresh) return UNAVAILABLE")
        # could never fire. Frozen was being shown as live.
        #
        # Returning None loses nothing: the snapshot keeps its last
        # value either way, because set() simply stops being called.
        # The reading is still there for anyone who wants it. What
        # changes is that its age is now the truth.
        assert update is None

    def test_latch_survives_a_long_silence(self):
        src = make_source()
        src.can_seen = True
        set_can(src, 3000.0, seen_at=time.time() - 3600)

        for _ in range(10):
            asyncio.run(src.next_update())

        assert src.can_seen is True
        assert src.sim.ticks == 0

    def test_can_seen_is_never_cleared(self):
        # If any future code path clears this flag, simulation can
        # resume on a running engine. Nothing may reset it.
        src = make_source()
        src.can_seen = True
        src.can_seen_at = time.time()

        set_can(src, 0.0, seen_at=time.time() - 999)
        asyncio.run(src.next_update())
        src.status()
        src.mode()

        assert src.can_seen is True


class TestMode:
    def test_live_while_frames_arrive(self):
        src = make_source()
        src.can_seen = True
        set_can(src, 2000.0, seen_at=time.time())
        assert src.mode() == "live"

    def test_stale_once_quiet(self):
        src = make_source()
        src.can_seen = True
        set_can(src, 2000.0, seen_at=time.time() - (LatchingCanSource.STALE_AFTER + 1))
        assert src.mode() == "stale"

    def test_stale_when_latched_but_no_timestamp(self):
        src = make_source()
        src.can_seen = True
        src.can.last_frame_at = None
        assert src.mode() == "stale"

    @pytest.mark.parametrize("mode", ["simulation", "live", "stale"])
    def test_status_carries_the_mode(self, mode):
        src = make_source()
        if mode != "simulation":
            src.can_seen = True
            age = 0 if mode == "live" else LatchingCanSource.STALE_AFTER + 1
            set_can(src, 1.0, seen_at=time.time() - age)
        assert src.status()["mode"] == mode


class TestWiring:
    def test_create_source_without_python_can(self, monkeypatch):
        import builtins
        from sources import NullSource, create_source

        real_import = builtins.__import__

        def no_can(name, *args, **kwargs):
            if name == "can":
                raise ImportError("no python-can")
            return real_import(name, *args, **kwargs)

        monkeypatch.setattr(builtins, "__import__", no_can)
        src = create_source("auto")
        # No python-can means no latch is possible, and quietly running
        # the simulator under a name that promises CAN would be the
        # exact lie this class exists to prevent.
        assert isinstance(src, NullSource)


class TestStaleCanStopsLookingFresh:
    """The bug this file's own latch test was asserting.

    A connector shaken loose at speed left the tach holding 3000, the
    speed holding its last reading and the coolant holding its last
    temperature - all at full brightness, no dashes, no warning -
    because the snapshot was being re-stamped with a frozen frame.
    """

    def test_snapshot_goes_stale_when_the_bus_does(self):
        from sources import SignalSnapshot

        src = make_source()
        src.can_seen = True
        snapshot = SignalSnapshot()

        # A live frame arrives and is published.
        set_can(src, 3000.0, seen_at=time.time())
        live = asyncio.run(src.next_update())
        assert live is not None
        snapshot.set(live)
        assert snapshot.is_fresh

        published = snapshot.sequence

        # The bus goes quiet. Whatever the source yields now must not
        # refresh the snapshot's age.
        #
        # Asserted on sequence rather than is_fresh because is_fresh is
        # age-based and a tight loop takes microseconds - an earlier
        # version of this test waited for an expiry that could not have
        # elapsed, and failed for its own timing rather than for the
        # behaviour. The sequence is the exact mechanism: set() stamps
        # _updated_at and bumps the sequence together, so a sequence
        # that does not move is a snapshot that is being allowed to age.
        set_can(src, 3000.0, seen_at=time.time() - 60)
        for _ in range(5):
            update = asyncio.run(src.next_update())
            if update is not None:
                snapshot.set(update)

        assert src.mode() == "stale"
        assert snapshot.sequence == published, (
            "a dead bus is still re-stamping the snapshot, so every gauge "
            "will read its frozen value as live")

    def test_the_last_reading_is_not_lost(self):
        # Returning None must not blank the data - only age it. The
        # value stays available; what changes is that its age is true.
        from sources import SignalSnapshot

        src = make_source()
        src.can_seen = True
        snapshot = SignalSnapshot()

        set_can(src, 3000.0, seen_at=time.time())
        snapshot.set(asyncio.run(src.next_update()))

        set_can(src, 3000.0, seen_at=time.time() - 60)
        assert asyncio.run(src.next_update()) is None

        assert snapshot.get().rpm == 3000.0

    def test_a_live_bus_is_unaffected(self):
        src = make_source()
        src.can_seen = True
        set_can(src, 4200.0, seen_at=time.time())

        update = asyncio.run(src.next_update())

        assert src.mode() == "live"
        assert update is not None
        assert update.rpm == 4200.0
