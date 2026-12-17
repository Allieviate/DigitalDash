"""The odometer: counts real miles only, never goes backwards, survives.

Most of these are about what it refuses to count. An odometer that is
merely approximately right is not an odometer.
"""

import json
import os

import pytest

from odometer import Odometer, is_simulated

LIVE = {"name": "hondata_can_or_sim", "mode": "live", "can_seen": True}
SIM = {"name": "simulation", "implemented": True}
LATCHING_SIM = {"name": "hondata_can_or_sim", "mode": "simulation", "can_seen": False}


@pytest.fixture
def odo(tmp_path):
    return Odometer(path=tmp_path / "odometer.json")


def drive(odo, mph, seconds, status=LIVE, step=0.5, t0=1000.0):
    """Run the car at a steady speed, sampling as the backend would."""
    t = t0
    odo.update(mph, status, now=t)  # first sample starts the clock
    elapsed = 0.0
    while elapsed < seconds:
        t += step
        elapsed += step
        odo.update(mph, status, now=t)
    return t


class TestCounting:
    def test_sixty_for_an_hour_is_sixty_miles(self, odo):
        drive(odo, 60, 3600)
        assert odo.miles == pytest.approx(60, rel=1e-3)

    def test_half_speed_half_distance(self, odo):
        drive(odo, 30, 3600)
        assert odo.miles == pytest.approx(30, rel=1e-3)

    def test_stopped_adds_nothing(self, odo):
        drive(odo, 0, 600)
        assert odo.miles == 0

    def test_the_first_sample_invents_no_distance(self, odo):
        # There is no interval before the first reading. Assuming one
        # would add miles at startup, every startup.
        odo.update(60, LIVE, now=1000.0)
        assert odo.miles == 0


class TestWhatItRefuses:
    def test_simulated_miles_are_not_miles(self, odo):
        # The whole reason this check exists: the simulator sweeps to
        # 100mph, and a night on the bench would otherwise put a few
        # thousand miles on a car sitting in a garage.
        drive(odo, 100, 3600, status=SIM)
        assert odo.miles == 0

    def test_the_latching_source_before_it_latches_is_simulated(self, odo):
        drive(odo, 100, 3600, status=LATCHING_SIM)
        assert odo.miles == 0

    def test_an_unknown_source_counts_nothing(self, odo):
        # Refusing to count is recoverable. Adding miles that were
        # never driven is not.
        drive(odo, 60, 3600, status=None)
        assert odo.miles == 0

    def test_an_implausible_speed_is_dropped(self, odo):
        # A decoding fault, not a car. Integrating a spike adds miles
        # that can never be taken off again.
        drive(odo, 5000, 600)
        assert odo.miles == 0

    def test_missing_or_broken_speed_is_dropped(self, odo):
        for bad in (None, float("nan"), "", "fast", -20):
            odo.update(bad, LIVE, now=1000.0)
            odo.update(bad, LIVE, now=1001.0)
        assert odo.miles == 0

    def test_a_long_gap_is_not_integrated(self, odo):
        # A restart, a paused process or a stalled bus must not become
        # ten minutes at the last known speed.
        odo.update(60, LIVE, now=1000.0)
        odo.update(60, LIVE, now=1600.0)  # ten minutes later
        assert odo.miles <= 60 * Odometer.MAX_DT_SECONDS / 3600.0 + 1e-9

    def test_switching_from_sim_to_live_does_not_backfill(self, odo):
        # CAN latching mid-session must not retrospectively count the
        # bench time that came before it.
        drive(odo, 100, 600, status=LATCHING_SIM, t0=1000.0)
        odo.update(60, LIVE, now=2000.0)
        odo.update(60, LIVE, now=2001.0)
        assert odo.miles == pytest.approx(60 / 3600.0, rel=1e-6)


class TestItNeverGoesBackwards:
    def test_reloading_keeps_the_reading(self, tmp_path):
        a = Odometer(path=tmp_path / "odometer.json")
        drive(a, 60, 3600)
        a.flush()

        b = Odometer(path=tmp_path / "odometer.json")
        assert b.miles == pytest.approx(60, rel=1e-3)

    def test_a_damaged_main_file_falls_back_to_the_backup(self, tmp_path):
        a = Odometer(path=tmp_path / "odometer.json")
        drive(a, 60, 3600)
        a.flush()
        (tmp_path / "odometer.json").write_text("{ this is not json")

        b = Odometer(path=tmp_path / "odometer.json")
        assert b.miles == pytest.approx(60, rel=1e-3)

    def test_a_stale_backup_cannot_wind_the_reading_back(self, tmp_path):
        path = tmp_path / "odometer.json"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps({"miles": 50000.0, "updated": 1.0}))
        path.with_suffix(".bak").write_text(json.dumps({"miles": 10.0, "updated": 0.0}))

        assert Odometer(path=path).miles == pytest.approx(50000.0)

    def test_both_files_damaged_starts_at_zero_and_says_so(self, tmp_path, caplog):
        path = tmp_path / "odometer.json"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text("garbage")
        path.with_suffix(".bak").write_text("also garbage")

        import logging
        with caplog.at_level(logging.ERROR):
            odo = Odometer(path=path)
        assert odo.miles == 0
        # Silently resetting an odometer to zero would be the worst
        # possible failure to hide.
        assert any("could not be read" in r.getMessage() for r in caplog.records)

    def test_a_negative_stored_reading_is_refused(self, tmp_path):
        path = tmp_path / "odometer.json"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps({"miles": -5.0}))
        assert Odometer(path=path).miles == 0

    def test_nothing_is_missing_after_a_restart_mid_drive(self, tmp_path):
        # The real sequence: drive, cut power without warning, come
        # back. At most SAVE_AFTER_MILES should be lost.
        a = Odometer(path=tmp_path / "odometer.json")
        drive(a, 60, 1800)  # half an hour, no flush - power cut
        before = a.miles

        b = Odometer(path=tmp_path / "odometer.json")
        lost = before - b.miles
        assert 0 <= lost
        assert lost < Odometer.SAVE_AFTER_MILES + 0.05


class TestCardWear:
    def _count_writes(self, tmp_path):
        return len(list(tmp_path.glob("*.json"))) , None

    def test_saves_are_rate_limited(self, tmp_path, monkeypatch):
        odo = Odometer(path=tmp_path / "odometer.json")
        writes = []
        real_write = odo._write
        monkeypatch.setattr(odo, "_write",
                            lambda p, d: (writes.append(p), real_write(p, d))[1])

        drive(odo, 60, 3600)  # an hour at sixty

        # Two files per save, so halve it. The floor is one save per
        # ten seconds, so an hour cannot exceed 360.
        saves = len(writes) / 2
        assert saves <= 360
        # And it must actually be saving, not silently doing nothing.
        assert saves >= 300

    def test_a_slow_crawl_does_not_write_constantly(self, tmp_path, monkeypatch):
        # Stop-start traffic covers little distance over a long time.
        # The distance threshold, not the clock, should hold here.
        odo = Odometer(path=tmp_path / "odometer.json")
        writes = []
        real_write = odo._write
        monkeypatch.setattr(odo, "_write",
                            lambda p, d: (writes.append(p), real_write(p, d))[1])

        drive(odo, 2, 3600)  # an hour at walking pace: two miles

        saves = len(writes) / 2
        assert saves <= 25

    def test_saving_twice_with_no_movement_writes_once(self, odo, monkeypatch):
        drive(odo, 60, 60)
        odo.flush()
        writes = []
        monkeypatch.setattr(odo, "_write", lambda p, d: writes.append(p))
        odo.flush()
        odo.flush()
        assert writes == []


class TestWriteSafety:
    def test_a_write_failure_does_not_stop_the_count(self, odo, monkeypatch):
        def boom(path, payload):
            raise OSError("read-only filesystem")

        monkeypatch.setattr(odo, "_write", boom)
        drive(odo, 60, 600)
        # The card may be dying; the dash still has to work.
        assert odo.miles > 0

    def test_no_temp_files_are_left_behind(self, tmp_path):
        odo = Odometer(path=tmp_path / "odometer.json")
        drive(odo, 60, 600)
        odo.flush()
        assert [p.name for p in tmp_path.glob(".odo-*")] == []


class TestIsSimulated:
    def test_recognises_both_shapes(self):
        assert is_simulated(SIM)
        assert is_simulated(LATCHING_SIM)
        assert not is_simulated(LIVE)

    def test_unknown_is_treated_as_simulated(self):
        assert is_simulated(None)
        assert is_simulated({})
