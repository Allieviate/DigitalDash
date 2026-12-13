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
        assert src.sim.ticks == 0
        # Last known CAN value, not an invented one. Frozen is honest;
        # a fresh plausible number would not be.
        assert update.rpm == 3000.0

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
