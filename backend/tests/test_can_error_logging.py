"""An unchanged CAN open failure should be logged once, not forever.

Running on a bench with no HAT fitted, HondataCanSource logged three
lines every ten seconds - roughly 26,000 journal lines a day, written
to an SD card that has to survive years in a car. Flash wears by
writes, and the ten-thousandth copy of a message tells you nothing the
first one did not.

The retry cadence is deliberately untouched by any of this. The dash
should pick CAN up the moment it appears; it is only the log line that
is throttled.
"""

import asyncio
import logging

from sources import HondataCanSource

# A channel that cannot be opened, on any machine, with no HAT fitted.
#
# Worth being precise about why, because it differs by machine and the
# test is sound either way: with python-can installed the open fails
# because the interface does not exist, and without it the deferred
# `import can` inside _open() raises first. Both are "the bus did not
# open", which is the only thing these tests are about - they assert on
# how often a failure is logged, never on which failure it was. The one
# test that depends on a specific error raises it explicitly.
MISSING_CHANNEL = "can_nope0"


def open_failures(caplog):
    """The 'cannot open' lines emitted so far."""
    return [r for r in caplog.records if "cannot open" in r.getMessage()]


def test_first_failure_is_logged(caplog):
    source = HondataCanSource(channel=MISSING_CHANNEL)
    with caplog.at_level(logging.ERROR):
        assert asyncio.run(source._try_open()) is False
    assert len(open_failures(caplog)) == 1


def test_the_same_failure_is_not_logged_again(caplog):
    source = HondataCanSource(channel=MISSING_CHANNEL)
    with caplog.at_level(logging.ERROR):
        for _ in range(20):
            asyncio.run(source._try_open())

    # Twenty attempts, one line. At the old ten-second cadence those
    # twenty attempts spanned barely three minutes.
    assert len(open_failures(caplog)) == 1
    assert source._errors_suppressed == 19


def test_it_speaks_up_again_once_the_window_passes(caplog):
    source = HondataCanSource(channel=MISSING_CHANNEL)
    with caplog.at_level(logging.ERROR):
        asyncio.run(source._try_open())
        for _ in range(5):
            asyncio.run(source._try_open())

        # Pretend the repeat window has elapsed.
        source._last_error_logged -= source.ERROR_REPEAT_AFTER + 1
        asyncio.run(source._try_open())

    lines = open_failures(caplog)
    assert len(lines) == 2

    # The second line has to carry the fact that it never stopped
    # trying, otherwise a five-minute gap reads like it gave up.
    assert "further attempts" in lines[1].getMessage()
    assert "still retrying" in lines[1].getMessage()
    assert "5 further attempts" in lines[1].getMessage()


def test_a_different_error_is_reported_at_once(caplog):
    """A new fault is news, whatever the throttle says."""
    source = HondataCanSource(channel=MISSING_CHANNEL)
    with caplog.at_level(logging.ERROR):
        asyncio.run(source._try_open())
        assert len(open_failures(caplog)) == 1

        # Same source, different failure - a bus that exists but will
        # not come up reads differently from one that is not there.
        def other_failure():
            raise OSError(16, "Device or resource busy")

        source._open = other_failure
        asyncio.run(source._try_open())

    assert len(open_failures(caplog)) == 2
    assert "Device or resource busy" in open_failures(caplog)[1].getMessage()


def test_a_good_open_resets_the_throttle(caplog):
    """An outage after a healthy period is reported immediately.

    Without the reset, a failure arriving inside the previous outage's
    five-minute window would be swallowed - exactly the case that
    matters most, because it means CAN dropped while driving.
    """
    source = HondataCanSource(channel=MISSING_CHANNEL)
    with caplog.at_level(logging.ERROR):
        asyncio.run(source._try_open())
        asyncio.run(source._try_open())
        assert len(open_failures(caplog)) == 1

        source._open = lambda: None  # the bus comes up
        assert asyncio.run(source._try_open()) is True
        assert source.last_error is None
        assert source._errors_suppressed == 0

        del source._open  # and goes away again
        asyncio.run(source._try_open())

    assert len(open_failures(caplog)) == 2


def test_retry_backoff_is_unchanged():
    """The throttle must not have slowed down the retrying itself."""
    assert HondataCanSource.REOPEN_BACKOFF_START == 1.0
    assert HondataCanSource.REOPEN_BACKOFF_MAX == 10.0
