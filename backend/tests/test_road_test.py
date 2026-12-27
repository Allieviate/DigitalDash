"""Road test sessions.

Two things are being protected here and they are easy to conflate:
the driver's attention (no menus at speed) and the SD card (no
per-sample writes). Neither is about CAN traffic, which is the
intuition these tests exist to prevent sliding back into.
"""

import pytest

from road_test import (
    FLUSH_EVERY_SAMPLES,
    IDLE,
    MAX_SELECTED_PIDS,
    RECORDING,
    REVIEWING,
    SELECTING,
    SampleBuffer,
    is_stopped,
    may_continue_recording,
    may_enter,
    validate_selection,
)


class TestStopped:
    def test_unknown_speed_is_not_stopped(self):
        # The honesty rule again: a missing signal is not a zero.
        assert is_stopped(None) is False

    @pytest.mark.parametrize("mph,expected", [
        (0.0, True), (2.9, True), (3.0, False), (40.0, False),
    ])
    def test_threshold(self, mph, expected):
        assert is_stopped(mph) is expected

    def test_shares_the_diagnostic_gate_threshold(self):
        # One definition of "stopped", not two that drift apart.
        from obd_dtc import STOPPED_BELOW_MPH
        import road_test
        assert road_test.STOPPED_BELOW_MPH is STOPPED_BELOW_MPH


class TestInteractionsNeedAStoppedCar:
    """Picking values and reading graphs are the actual hazard."""

    @pytest.mark.parametrize("state", [SELECTING, REVIEWING, RECORDING])
    def test_moving_refuses_entry(self, state):
        allowed, reason = may_enter(state, speed_mph=45.0)
        assert not allowed
        assert "stop the car" in reason.lower()

    @pytest.mark.parametrize("state", [SELECTING, REVIEWING, RECORDING])
    def test_unknown_speed_refuses_entry(self, state):
        assert not may_enter(state, speed_mph=None)[0]

    @pytest.mark.parametrize("state", [SELECTING, REVIEWING, RECORDING])
    def test_parked_allows_entry(self, state):
        assert may_enter(state, speed_mph=0.0)[0]

    def test_stopping_a_run_is_always_allowed(self):
        # One tap, reduces bus traffic, and refusing it would mean the
        # only way to end a run is to pull over.
        assert may_enter(IDLE, speed_mph=70.0)[0]
        assert may_enter(IDLE, speed_mph=None)[0]

    def test_an_unknown_state_raises(self):
        with pytest.raises(ValueError, match="unknown road test state"):
            may_enter("flashing", speed_mph=0.0)


class TestARunIsNotInterruptedByDriving:
    """The whole point of a road test is that it happens while moving."""

    @pytest.mark.parametrize("mph", [0.0, 35.0, 90.0, None])
    def test_recording_continues_at_any_speed(self, mph):
        assert may_continue_recording(speed_mph=mph) is True

    def test_entering_and_continuing_are_different_questions(self):
        # Conflating them cuts the recording off at the end of the
        # driveway, which is the bug this separation exists to prevent.
        assert not may_enter(RECORDING, speed_mph=40.0)[0]
        assert may_continue_recording(speed_mph=40.0)


class TestBatchingProtectsTheCard:
    def test_nothing_is_due_when_nothing_is_queued(self):
        assert SampleBuffer().due(now=1e9) is False

    def test_due_once_the_sample_count_is_reached(self):
        buf = SampleBuffer(flush_every_samples=5, flush_every_seconds=1e9)
        for i in range(4):
            buf.append({"i": i})
        assert not buf.due()
        buf.append({"i": 4})
        assert buf.due()

    def test_due_on_time_even_with_few_samples(self):
        # A slow poll rate must still reach disk eventually, or a short
        # drive writes nothing at all.
        #
        # The clock is pinned to zero rather than left at whatever
        # time.monotonic() returned. This test used to read
        # buf._last_flush and add to it:
        #
        #     assert buf.due(now=buf._last_flush + 5.0)
        #
        # and due() compares (now - _last_flush) >= 5.0. For an
        # arbitrary float x, (x + 5.0) - x is not exactly 5.0 - at
        # x = 31.459264963 it comes out 4.999999999999996, and the
        # assertion fails. x is time.monotonic(), so whether this test
        # passed depended on how long the machine had been up. It
        # passed here on two Python versions and failed on a fresh CI
        # runner, which is the worst way to find out.
        #
        # Zero is exactly representable, so the boundary is now
        # deterministic and actually means something.
        buf = SampleBuffer(flush_every_samples=1000, flush_every_seconds=5.0)
        buf._last_flush = 0.0
        buf.append({"rpm": 800})
        assert not buf.due(now=1.0)
        assert not buf.due(now=4.9)
        assert buf.due(now=5.0)      # the boundary itself, exactly
        assert buf.due(now=5.5)

    def test_draining_hands_over_and_clears(self):
        buf = SampleBuffer()
        buf.append({"a": 1})
        buf.append({"a": 2})
        assert buf.drain() == [{"a": 1}, {"a": 2}]
        assert buf.pending_count == 0

    def test_a_drained_batch_is_not_aliased(self):
        # A caller writing the batch out must not have it mutate under
        # them as new samples arrive.
        buf = SampleBuffer()
        buf.append({"a": 1})
        batch = buf.drain()
        buf.append({"a": 2})
        assert batch == [{"a": 1}]

    def test_draining_resets_the_clock(self):
        buf = SampleBuffer(flush_every_samples=1000, flush_every_seconds=5.0)
        buf.append({"a": 1})
        buf.drain(now=100.0)
        buf.append({"a": 2})
        assert not buf.due(now=103.0)
        assert buf.due(now=105.0)

    def test_the_default_batches_meaningfully(self):
        # The point of the whole class. If this is ever 1, every sample
        # is its own write and the card is back in the firing line.
        assert FLUSH_EVERY_SAMPLES >= 10

    def test_flush_every_samples_cannot_be_zero(self):
        with pytest.raises(ValueError):
            SampleBuffer(flush_every_samples=0)


class TestTheCapEndsCleanly:
    def test_appends_stop_once_full(self):
        buf = SampleBuffer(max_file_bytes=100)
        buf.record_written(100)
        assert buf.full
        assert buf.append({"rpm": 800}) is False

    def test_a_reason_is_given_rather_than_silence(self):
        # A log with a hole is worse than one that ended, because you
        # cannot tell which you are looking at.
        buf = SampleBuffer(max_file_bytes=10)
        buf.record_written(10)
        buf.append({"rpm": 800})
        assert buf.stopped_reason is not None
        assert "limit" in buf.stopped_reason.lower()

    def test_under_the_cap_still_accepts(self):
        buf = SampleBuffer(max_file_bytes=100)
        buf.record_written(99)
        assert buf.append({"rpm": 800}) is True

    def test_written_bytes_accumulate(self):
        buf = SampleBuffer()
        buf.record_written(40)
        buf.record_written(60)
        assert buf.bytes_written == 100

    def test_negative_write_is_rejected(self):
        with pytest.raises(ValueError):
            SampleBuffer().record_written(-1)


class TestSelection:
    def test_at_least_one_value(self):
        allowed, reason = validate_selection([])
        assert not allowed
        assert "at least one" in reason.lower()

    def test_duplicates_rejected(self):
        # Two slots polling the same PID halves the rate for no gain.
        allowed, reason = validate_selection(["rpm", "rpm"])
        assert not allowed
        assert "twice" in reason.lower()

    def test_a_reasonable_set_is_accepted(self):
        assert validate_selection(["rpm", "coolant", "stft"])[0]

    def test_the_limit_is_enforced(self):
        too_many = [f"pid{i}" for i in range(MAX_SELECTED_PIDS + 1)]
        allowed, reason = validate_selection(too_many)
        assert not allowed
        assert str(MAX_SELECTED_PIDS) in reason

    def test_exactly_the_limit_is_fine(self):
        assert validate_selection([f"pid{i}" for i in range(MAX_SELECTED_PIDS)])[0]
