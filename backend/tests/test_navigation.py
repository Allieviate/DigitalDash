"""Navigation guidance, and mostly: when it refuses to show a turn.

A frozen gauge is wrong. A frozen turn arrow is dangerous, because it
is a specific, confident instruction that the driver has been trained
to obey. So most of what is worth testing here is the disappearing.

The clock is injected throughout. These behaviours are all about
elapsed time, and a test that sleeps is a test that is slow and flaky
at the same time.
"""

import pytest

from navigation import (
    Navigation,
    STATUS_ACTIVE, STATUS_INACTIVE, STATUS_REROUTING, STATUS_UNAVAILABLE,
    STALE_AFTER_SECONDS, TURN_WITHOUT_DISTANCE_SECONDS,
    IMMINENT_METERS, IMMINENT_SECONDS,
)

TURN_LEFT = dict(maneuver_type=4, maneuver_direction=1, street_name="Main St")


@pytest.fixture
def nav():
    return Navigation()


def drive(nav, t, meters, seconds=60):
    nav.on_distance(meters=meters, seconds=seconds, unit=6, now=t)


class TestNothingUntilToldSomething:
    def test_starts_with_no_guidance_and_says_it_has_not_heard(self, nav):
        snap = nav.snapshot(now=100.0)
        assert snap["guidance"] is None
        assert snap["connected"] is False
        # "unknown", not "inactive": no phone is a different thing
        # from a phone that is not navigating, and the cluster is
        # entitled to tell them apart.
        assert snap["status"] == "unknown"

    def test_distance_alone_is_not_guidance(self, nav):
        # A distance with no turn behind it describes nothing.
        nav.on_status(STATUS_ACTIVE, now=100.0)
        drive(nav, 100.0, meters=300)
        assert nav.snapshot(now=100.5)["guidance"] is None


class TestExpiry:
    def test_guidance_survives_a_normal_gap(self, nav):
        nav.on_status(STATUS_ACTIVE, now=100.0)
        nav.on_turn(**TURN_LEFT, now=100.0)
        drive(nav, 100.0, meters=300)
        snap = nav.snapshot(now=100.0 + STALE_AFTER_SECONDS - 0.1)
        assert snap["guidance"] is not None
        assert snap["connected"] is True

    def test_the_arrow_goes_away_when_the_stream_stops(self, nav):
        # The unplugged-cable case: no closing message ever arrives,
        # so silence is the only signal there is.
        nav.on_status(STATUS_ACTIVE, now=100.0)
        nav.on_turn(**TURN_LEFT, now=100.0)
        drive(nav, 100.0, meters=300)
        snap = nav.snapshot(now=100.0 + STALE_AFTER_SECONDS + 0.1)
        assert snap["guidance"] is None
        assert snap["status"] == "stale"
        assert snap["connected"] is False

    def test_a_turn_that_never_gets_a_distance_eventually_expires(self, nav):
        nav.on_status(STATUS_ACTIVE, now=100.0)
        nav.on_turn(**TURN_LEFT, now=100.0)
        # Keep the stream alive with status updates so the main fuse
        # does not fire - it is specifically the distance-less turn
        # being tested.
        t = 100.0
        while t < 100.0 + TURN_WITHOUT_DISTANCE_SECONDS + 1:
            t += STALE_AFTER_SECONDS / 2
            nav.on_status(STATUS_ACTIVE, now=t)
        assert nav.snapshot(now=t)["guidance"] is None

    def test_a_distance_refreshes_the_fuse(self, nav):
        nav.on_status(STATUS_ACTIVE, now=100.0)
        nav.on_turn(**TURN_LEFT, now=100.0)
        t = 100.0
        for _ in range(20):
            t += 1.0
            drive(nav, t, meters=300)
        assert nav.snapshot(now=t)["guidance"] is not None


class TestStatusDrivesPresence:
    def test_nav_ending_clears_immediately_rather_than_timing_out(self, nav):
        nav.on_status(STATUS_ACTIVE, now=100.0)
        nav.on_turn(**TURN_LEFT, now=100.0)
        drive(nav, 100.0, meters=300)
        nav.on_status(STATUS_INACTIVE, now=101.0)
        snap = nav.snapshot(now=101.1)
        assert snap["guidance"] is None
        assert snap["status"] == "inactive"
        # Still connected - the phone is there, it just is not
        # navigating. That is not the same as the cable falling out.
        assert snap["connected"] is True

    def test_rerouting_shows_no_arrow(self, nav):
        # The held turn belongs to the route being abandoned. It is
        # about to be replaced, and until it is, it is wrong.
        nav.on_status(STATUS_ACTIVE, now=100.0)
        nav.on_turn(**TURN_LEFT, now=100.0)
        drive(nav, 100.0, meters=300)
        nav.on_status(STATUS_REROUTING, now=101.0)
        snap = nav.snapshot(now=101.1)
        assert snap["guidance"] is None
        assert snap["status"] == "rerouting"

    def test_recovers_after_rerouting(self, nav):
        nav.on_status(STATUS_ACTIVE, now=100.0)
        nav.on_turn(**TURN_LEFT, now=100.0)
        nav.on_status(STATUS_REROUTING, now=101.0)
        nav.on_status(STATUS_ACTIVE, now=102.0)
        nav.on_turn(maneuver_type=4, maneuver_direction=2,
                    street_name="Oak Ave", now=102.0)
        drive(nav, 102.0, meters=400)
        g = nav.snapshot(now=102.1)["guidance"]
        assert g["direction"] == "right"
        assert g["street"] == "Oak Ave"


class TestANewTurnDropsTheOldDistance:
    def test_distance_does_not_carry_across_turns(self, nav):
        # This is the one that would produce a plausible, specific,
        # wrong instruction: a fresh arrow wearing the old distance.
        nav.on_status(STATUS_ACTIVE, now=100.0)
        nav.on_turn(**TURN_LEFT, now=100.0)
        drive(nav, 100.0, meters=40)
        assert nav.snapshot(now=100.1)["guidance"]["meters"] == 40

        nav.on_turn(maneuver_type=4, maneuver_direction=2,
                    street_name="Oak Ave", now=101.0)
        g = nav.snapshot(now=101.1)["guidance"]
        assert g["street"] == "Oak Ave"
        assert g["meters"] is None
        assert g["imminent"] is False

    def test_a_turn_without_distance_still_shows_what_is_known(self, nav):
        nav.on_status(STATUS_ACTIVE, now=100.0)
        nav.on_turn(**TURN_LEFT, now=100.0)
        g = nav.snapshot(now=100.1)["guidance"]
        assert g["maneuver"] == "turn"
        assert g["direction"] == "left"
        assert g["street"] == "Main St"
        assert g["meters"] is None


class TestImminent:
    def test_close_in_distance(self, nav):
        nav.on_status(STATUS_ACTIVE, now=100.0)
        nav.on_turn(**TURN_LEFT, now=100.0)
        drive(nav, 100.0, meters=int(IMMINENT_METERS) - 1, seconds=999)
        assert nav.snapshot(now=100.1)["guidance"]["imminent"] is True

    def test_close_in_time(self, nav):
        nav.on_status(STATUS_ACTIVE, now=100.0)
        nav.on_turn(**TURN_LEFT, now=100.0)
        drive(nav, 100.0, meters=9999, seconds=int(IMMINENT_SECONDS) - 1)
        assert nav.snapshot(now=100.1)["guidance"]["imminent"] is True

    def test_far_away(self, nav):
        nav.on_status(STATUS_ACTIVE, now=100.0)
        nav.on_turn(**TURN_LEFT, now=100.0)
        drive(nav, 100.0, meters=2000, seconds=300)
        assert nav.snapshot(now=100.1)["guidance"]["imminent"] is False

    def test_zero_seconds_does_not_count_as_imminent(self, nav):
        # proto2 required field, so it is always present; a phone that
        # does not fill it in sends 0, which must not read as "now".
        nav.on_status(STATUS_ACTIVE, now=100.0)
        nav.on_turn(**TURN_LEFT, now=100.0)
        drive(nav, 100.0, meters=5000, seconds=0)
        assert nav.snapshot(now=100.1)["guidance"]["imminent"] is False


class TestItComesOffAUsbPort:
    def test_street_name_is_length_capped(self, nav):
        nav.on_status(STATUS_ACTIVE, now=100.0)
        nav.on_turn(maneuver_type=4, maneuver_direction=1,
                    street_name="A" * 5000, now=100.0)
        assert len(nav.snapshot(now=100.1)["guidance"]["street"]) <= 120

    def test_control_characters_are_stripped(self, nav):
        nav.on_status(STATUS_ACTIVE, now=100.0)
        nav.on_turn(maneuver_type=4, maneuver_direction=1,
                    street_name="Main\x00\x1b[31m St\n", now=100.0)
        assert nav.snapshot(now=100.1)["guidance"]["street"] == "Main[31m St"

    def test_a_non_string_street_name_does_not_crash(self, nav):
        nav.on_status(STATUS_ACTIVE, now=100.0)
        nav.on_turn(maneuver_type=4, maneuver_direction=1,
                    street_name=None, now=100.0)
        assert nav.snapshot(now=100.1)["guidance"]["street"] == ""

    def test_negative_distance_is_floored(self, nav):
        nav.on_status(STATUS_ACTIVE, now=100.0)
        nav.on_turn(**TURN_LEFT, now=100.0)
        nav.on_distance(meters=-5, seconds=-9, unit=6, now=100.0)
        g = nav.snapshot(now=100.1)["guidance"]
        assert g["meters"] == 0
        assert g["seconds"] == 0

    def test_an_unknown_maneuver_code_is_named_not_dropped(self, nav):
        nav.on_status(STATUS_ACTIVE, now=100.0)
        nav.on_turn(maneuver_type=99, maneuver_direction=1, now=100.0)
        g = nav.snapshot(now=100.1)["guidance"]
        assert g["maneuver"] == "unknown"
        # The raw code survives, so a maneuver added to the protocol
        # later can be identified from a log rather than guessed at.
        assert g["maneuver_code"] == 99


class TestClear:
    def test_disconnect_drops_guidance_without_waiting(self, nav):
        nav.on_status(STATUS_ACTIVE, now=100.0)
        nav.on_turn(**TURN_LEFT, now=100.0)
        drive(nav, 100.0, meters=300)
        nav.clear()
        assert nav.snapshot(now=100.1)["guidance"] is None
