"""The DTC decoder and the gate on asking for codes.

The decoder is worth pinning hard because its failure mode is quiet:
a wrong bit-shift still produces a syntactically valid code, and a
wrong code sends someone to the wrong part of the car.
"""

import pytest

from obd_dtc import (
    CLEAR_CODES,
    FOREIGN_TESTER_QUIET_SECONDS,
    TESTER_REQUEST_IDS,
    READ_CODES,
    STOPPED_BELOW_MPH,
    decode_dtc,
    decode_dtc_response,
    may_request,
)


class TestEncoding:
    """Two bits pick the letter. That is the part worth getting right."""

    @pytest.mark.parametrize("high,low,expected", [
        # Real codes, not invented ones. P0134 and P1607 both turn up
        # on K-series cars; P1607 is Honda-specific, which is why the
        # first-digit bits matter as much as the letter.
        (0x01, 0x18, "P0118"),   # coolant temp high
        (0x01, 0x34, "P0134"),   # O2 heater - the racecar-harness code
        (0x16, 0x07, "P1607"),   # Honda ECM internal, first digit 1
        (0xC1, 0x00, "U0100"),   # lost comms with ECM
        (0x52, 0x34, "C1234"),   # chassis
        (0x80, 0x01, "B0001"),   # body
    ])
    def test_known_codes(self, high, low, expected):
        assert decode_dtc(high, low) == expected

    @pytest.mark.parametrize("bits,letter", [
        (0b00, "P"), (0b01, "C"), (0b10, "B"), (0b11, "U"),
    ])
    def test_every_system_letter(self, bits, letter):
        assert decode_dtc(bits << 6, 0x01).startswith(letter)

    @pytest.mark.parametrize("digit", [0, 1, 2, 3])
    def test_every_first_digit(self, digit):
        # Second character is the first digit, straight after the letter.
        assert decode_dtc(digit << 4, 0x42)[1] == str(digit)

    def test_hex_digits_are_hex_not_decimal(self):
        # 0x0ABC must not come back as P02748 or similar. The last
        # three nibbles are printed as hex, and a decimal format here
        # is a plausible-looking mistake.
        assert decode_dtc(0x0A, 0xBC) == "P0ABC"

    def test_letter_and_digit_do_not_bleed_into_each_other(self):
        # 0x7FFF: letter bits 01 (C), first digit 3, then FFF. If the
        # masks are off by a bit this reads as P or as digit 1.
        assert decode_dtc(0x7F, 0xFF) == "C3FFF"


class TestPadding:
    def test_zero_is_not_a_code(self):
        # It would decode to "P0000", which is syntactically fine and
        # completely wrong - it is an empty slot.
        assert decode_dtc(0x00, 0x00) is None

    def test_padding_dropped_from_a_response(self):
        payload = [0x01, 0x18, 0x00, 0x00, 0xC1, 0x00, 0x00, 0x00]
        assert decode_dtc_response(payload) == ["P0118", "U0100"]

    def test_a_clean_ecu_reports_nothing_not_four_faults(self):
        assert decode_dtc_response([0x00] * 8) == []

    def test_order_is_preserved(self):
        # Mode 03 returns stored codes in the ECU's order; re-sorting
        # them loses which fault came first.
        payload = [0xC1, 0x00, 0x01, 0x18, 0x16, 0x07]
        assert decode_dtc_response(payload) == ["U0100", "P0118", "P1607"]


class TestMalformedInput:
    """Framing bugs must not turn into plausible codes."""

    def test_odd_payload_is_a_truncated_frame(self):
        with pytest.raises(ValueError, match="odd length"):
            decode_dtc_response([0x01, 0x18, 0x01])

    @pytest.mark.parametrize("high,low", [(256, 0), (0, 256), (-1, 0)])
    def test_bytes_outside_range_raise(self, high, low):
        # Masking these would hide a bad slice behind a valid-looking
        # code, which is the worst available outcome.
        with pytest.raises(ValueError, match="out of range"):
            decode_dtc(high, low)

    def test_bool_is_not_a_byte(self):
        # True == 1 in Python, so a bool slips through an int check
        # and decodes as a real code.
        with pytest.raises(TypeError):
            decode_dtc(True, 0x18)

    def test_empty_payload_is_not_an_error(self):
        # A mode 03 response with no codes at all is normal.
        assert decode_dtc_response([]) == []


class TestGate:
    """The whole of the relaxed never-transmit rule lives here."""

    PARKED = {"speed_mph": 0.0, "engine_running": False, "user_confirmed": True}

    def test_reading_while_parked_and_confirmed_is_allowed(self):
        allowed, _ = may_request(READ_CODES, **self.PARKED)
        assert allowed

    def test_reading_with_the_engine_running_is_allowed(self):
        # Deliberate: some faults only appear warm, and reading is
        # non-destructive.
        allowed, _ = may_request(
            READ_CODES, speed_mph=0.0, engine_running=True, user_confirmed=True)
        assert allowed

    def test_nothing_happens_without_confirmation(self):
        for action in (READ_CODES, CLEAR_CODES):
            allowed, reason = may_request(
                action, speed_mph=0.0, engine_running=False,
                user_confirmed=False)
            assert not allowed
            assert "confirm" in reason.lower()

    def test_moving_refuses_both(self):
        for action in (READ_CODES, CLEAR_CODES):
            allowed, reason = may_request(
                action, speed_mph=35.0, engine_running=True,
                user_confirmed=True)
            assert not allowed
            assert "moving" in reason.lower()

    def test_unknown_speed_is_refused_not_assumed_stopped(self):
        # The honesty rule, with consequences: a missing signal is not
        # a zero, and guessing wrong puts a request on a moving bus.
        allowed, reason = may_request(
            READ_CODES, speed_mph=None, engine_running=False,
            user_confirmed=True)
        assert not allowed
        assert "unknown" in reason.lower()

    def test_clearing_requires_the_engine_off(self):
        allowed, reason = may_request(
            CLEAR_CODES, speed_mph=0.0, engine_running=True,
            user_confirmed=True)
        assert not allowed
        assert "engine off" in reason.lower()

    def test_clearing_with_unknown_engine_state_is_refused(self):
        allowed, reason = may_request(
            CLEAR_CODES, speed_mph=0.0, engine_running=None,
            user_confirmed=True)
        assert not allowed
        assert "unknown" in reason.lower()

    def test_clearing_parked_engine_off_confirmed_is_allowed(self):
        allowed, _ = may_request(CLEAR_CODES, **self.PARKED)
        assert allowed

    def test_the_stopped_threshold_is_exclusive(self):
        # At exactly the threshold the car counts as moving. Chosen
        # deliberately: the boundary should fail closed.
        at = may_request(READ_CODES, speed_mph=STOPPED_BELOW_MPH,
                         engine_running=False, user_confirmed=True)
        just_under = may_request(READ_CODES, speed_mph=STOPPED_BELOW_MPH - 0.1,
                                 engine_running=False, user_confirmed=True)
        assert not at[0]
        assert just_under[0]

    def test_an_unknown_action_is_rejected_outright(self):
        # Never silently permissive for a verb nobody has thought
        # about - mode 04 variants and manufacturer modes included.
        with pytest.raises(ValueError, match="unknown diagnostic action"):
            may_request("reflash_ecu", speed_mph=0.0, engine_running=False,
                        user_confirmed=True)


class TestYieldingToARealScanTool:
    """The dash is the optional tool on the bus, so it backs off.

    Not an electrical concern - CAN arbitration handles a collision
    fine. The problem is two testers addressing the same ECU and each
    receiving the other's replies, which turns a multi-frame transfer
    (a VIN, a long code list) into garbage for both.
    """

    PARKED = {"speed_mph": 0.0, "engine_running": False, "user_confirmed": True}

    def test_no_other_tester_means_go_ahead(self):
        allowed, _ = may_request(
            READ_CODES, **self.PARKED, foreign_tester_age_seconds=None)
        assert allowed

    def test_a_tester_just_heard_backs_the_dash_off(self):
        allowed, reason = may_request(
            READ_CODES, **self.PARKED, foreign_tester_age_seconds=0.2)
        assert not allowed
        assert "another scan tool" in reason.lower()

    def test_backs_off_for_clearing_too(self):
        allowed, reason = may_request(
            CLEAR_CODES, **self.PARKED, foreign_tester_age_seconds=1.0)
        assert not allowed
        assert "another scan tool" in reason.lower()

    def test_an_unplugged_tester_stops_blocking(self):
        allowed, _ = may_request(
            READ_CODES, **self.PARKED,
            foreign_tester_age_seconds=FOREIGN_TESTER_QUIET_SECONDS + 1)
        assert allowed

    def test_the_quiet_window_outlasts_a_gap_between_requests(self):
        # A scan tool's session is requests with pauses in between. If
        # the window were shorter than the pause the dash would start
        # talking in the middle of someone else's session.
        assert FOREIGN_TESTER_QUIET_SECONDS >= 10.0

    def test_tester_ids_cover_functional_and_every_physical_ecu(self):
        assert 0x7DF in TESTER_REQUEST_IDS            # "any ECU"
        assert {0x7E0, 0x7E7} <= TESTER_REQUEST_IDS   # first and last physical
        assert len(TESTER_REQUEST_IDS) == 9
        # Response IDs must not be in here - the ECU answering is not
        # another tool asking, and treating 0x7E8 as a tester would
        # make the dash back off from its own replies.
        assert not ({0x7E8, 0x7EF} & TESTER_REQUEST_IDS)

    def test_moving_still_wins_over_a_clear_bus(self):
        # Order of refusals should not let a quiet bus unlock a moving
        # car.
        allowed, reason = may_request(
            READ_CODES, speed_mph=40.0, engine_running=True,
            user_confirmed=True, foreign_tester_age_seconds=None)
        assert not allowed
        assert "moving" in reason.lower()
