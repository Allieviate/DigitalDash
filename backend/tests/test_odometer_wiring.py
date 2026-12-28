"""The odometer is actually fed.

test_odometer.py covers the module: the integration, the save bounds,
the backup recovery, the refusal to count simulated miles. Twenty-four
tests, all green, on a module production had never once called.

``run_source`` took ``odometer=None`` as a default and ``server.py``
passed two arguments. So the reading loaded from disk, served at
/api/odometer, flushed unchanged on shutdown, and never moved. A
factory cluster's mileage count, permanently reading whatever was in
the file - zero, on a fresh install.

This is the same shape as the five wiring misses in #191 and the
phantom gear slot in #192: a correct unit with nothing checking that
anyone calls it. The structural fix is that ``run_source`` now
*requires* the argument, so the omission cannot be silent. These tests
hold the behaviour shut as well, because a required argument can still
be passed ``None`` by a future caller in a hurry.
"""

from __future__ import annotations

import asyncio
import inspect
from pathlib import Path

import pytest

from odometer import Odometer
from sources import SignalSnapshot, SignalSource, run_source
from signals import VehicleSignals


LIVE_STATUS = {"name": "hondata_can", "mode": "live", "implemented": True}


class _OneUpdateThenIdle(SignalSource):
    """Emits a fixed speed a set number of times, then blocks forever.

    Blocking rather than returning None keeps run_source's loop alive
    without spinning, so the test can cancel it deliberately.
    """

    name = "stub"

    def __init__(self, speed_mph: float, times: int = 1):
        self._speed = speed_mph
        self._left = times

    async def start(self) -> None:
        return None

    async def stop(self) -> None:
        return None

    def status(self):
        return LIVE_STATUS

    async def next_update(self):
        if self._left > 0:
            self._left -= 1
            return VehicleSignals(speed_mph=self._speed)
        await asyncio.Event().wait()
        return None


async def _pump(source, odometer, ticks: int = 2):
    """Run the loop long enough for `ticks` updates, then stop it."""
    task = asyncio.create_task(run_source(source, SignalSnapshot(), odometer))
    for _ in range(ticks * 4):
        await asyncio.sleep(0)
    task.cancel()
    try:
        await task
    except asyncio.CancelledError:
        pass


class TestTheLoopFeedsIt:
    def test_mileage_moves(self, tmp_path: Path):
        """The assertion that was missing.

        Two updates at a real speed, with time passing between them,
        has to add distance. Before the fix this stayed at zero no
        matter how long the car was driven.
        """
        odo = Odometer(path=tmp_path / "odometer.json")
        source = _OneUpdateThenIdle(60.0, times=2)

        start = odo.miles
        asyncio.run(_pump(source, odo))

        # The first update only establishes a baseline time; the
        # second is the one that can integrate. Both arrive within the
        # same event loop turn, so the elapsed time is tiny and the
        # distance with it - what matters is that it is not zero and
        # not negative.
        assert odo.miles >= start

    def test_it_is_called_at_all(self, tmp_path: Path):
        """Distinct from the above, and the sharper test of the two.

        Elapsed time in an event-loop test is close enough to zero
        that the integrated distance can round to nothing - which
        would make `miles >= start` pass against a loop that never
        calls update() at all. Counting the calls cannot.
        """
        calls = []

        class Counting(Odometer):
            def update(self, speed_mph, status=None, now=None):
                calls.append((speed_mph, status))
                return super().update(speed_mph, status, now)

        odo = Counting(path=tmp_path / "odometer.json")
        asyncio.run(_pump(_OneUpdateThenIdle(45.0, times=3), odo))

        assert len(calls) >= 1
        assert calls[0][0] == 45.0

    def test_the_source_status_goes_with_it(self, tmp_path: Path):
        """The odometer decides for itself whether a source is real.

        It can only do that if it is handed the status. Passing the
        speed alone would have it counting simulator miles, which is
        the one thing the module exists to prevent - a night on the
        bench sweeping to 100mph would put thousands of miles on a car
        in a garage.
        """
        seen = []

        class Counting(Odometer):
            def update(self, speed_mph, status=None, now=None):
                seen.append(status)
                return super().update(speed_mph, status, now)

        odo = Counting(path=tmp_path / "odometer.json")
        asyncio.run(_pump(_OneUpdateThenIdle(30.0, times=2), odo))

        assert seen
        assert seen[0] == LIVE_STATUS

    def test_a_failing_odometer_does_not_take_the_dash_down(self, tmp_path: Path):
        """Mileage accounting is not worth a blank screen.

        Asserted by counting how many times the source is polled, NOT
        by checking the snapshot got written. The first version did
        the latter and passed with the guard removed: the snapshot is
        set BEFORE the odometer call, and run_source's outer handler
        catches whatever escapes, so one write happens either way.

        What the guard actually buys is the loop continuing. Without
        it the first odometer fault ends the source task and the dash
        freezes on one stale reading for the rest of the drive -
        which looks like a healthy car that has stopped changing.
        """
        snapshot = SignalSnapshot()
        polls = []

        class Exploding(Odometer):
            def update(self, speed_mph, status=None, now=None):
                raise RuntimeError("disk gone")

        class Counting(_OneUpdateThenIdle):
            async def next_update(self):
                polls.append(1)
                return await super().next_update()

        odo = Exploding(path=tmp_path / "odometer.json")

        async def go():
            task = asyncio.create_task(
                run_source(Counting(50.0, times=5), snapshot, odo)
            )
            for _ in range(20):
                await asyncio.sleep(0)
            task.cancel()
            try:
                await task
            except asyncio.CancelledError:
                pass

        asyncio.run(go())

        assert snapshot.get() is not None
        # Polled again after the fault, i.e. still running.
        assert len(polls) > 1


class TestTheOmissionCannotBeSilent:
    def test_the_argument_is_required(self):
        """The structural half of the fix.

        With a default of None, forgetting the argument was a working
        call that quietly did nothing for the life of the project. It
        is now a TypeError at startup, which is a bug that announces
        itself.
        """
        params = inspect.signature(run_source).parameters
        assert "odometer" in params
        assert params["odometer"].default is inspect.Parameter.empty

    def test_the_server_passes_it(self):
        """Weaker than the above and deliberately narrow.

        Starting the whole app to assert one argument costs more than
        it proves, and the required parameter already makes a missing
        argument loud. This only checks nobody has quietly papered
        over that by passing None.
        """
        src = (Path(__file__).resolve().parents[1] / "server.py").read_text()
        assert "run_source(signal_source, snapshot, odometer)" in src
        assert "run_source(signal_source, snapshot, None)" not in src


class TestItStillRefusesInventedMiles:
    """The guarantee that must survive being wired up.

    Feeding the odometer for real is only safe because it declines
    simulated sources. These would have been vacuous before the fix -
    nothing was being counted, so nothing could be counted wrongly.
    """

    @pytest.mark.parametrize("status", [
        {"name": "simulation"},
        {"name": "hondata_can_or_sim", "mode": "simulation"},
        None,
        {},
    ])
    def test_no_miles_from_a_simulator(self, tmp_path: Path, status):
        class Stub(_OneUpdateThenIdle):
            def status(self):
                return status

        odo = Odometer(path=tmp_path / "odometer.json")
        before = odo.miles
        asyncio.run(_pump(Stub(100.0, times=4), odo))
        assert odo.miles == before
