"""The screen-handoff hint, and mostly: when it refuses to be trusted.

This drives a black overlay on the instrument cluster, and it reads a
file in a world-writable directory written by a script that can be
killed before it tidies up. So the interesting cases are all the ones
where the answer has to be "idle" - a missing file, a stale file, a
word nobody recognises, bytes that are not text at all. Every one of
those has to fail towards the cluster being visible.

The clock is injected. These behaviours are about elapsed time, and a
test that sleeps is slow and flaky at once.
"""

import os

import pytest

import androidauto


@pytest.fixture
def state_file(tmp_path, monkeypatch):
    path = tmp_path / "frank-openauto.state"
    monkeypatch.setattr(androidauto, "HANDOFF_FILE", str(path))
    return path


def write(path, word, *, age_seconds=0.0, now=1_000_000.0):
    path.write_text(word)
    os.utime(path, (now - age_seconds, now - age_seconds))


NOW = 1_000_000.0


def test_no_file_is_idle(state_file):
    assert androidauto.handoff(now=NOW)["state"] == "idle"


@pytest.mark.parametrize(
    "word", ["idle", "starting", "running", "releasing", "background"])
def test_every_known_state_round_trips(state_file, word):
    write(state_file, word, now=NOW)
    assert androidauto.handoff(now=NOW)["state"] == word


def test_trailing_newline_and_case_are_tolerated(state_file):
    # printf in the launcher writes no newline, but a person
    # debugging with echo will, and that should not read as garbage.
    write(state_file, "  RUNNING\n", now=NOW)
    assert androidauto.handoff(now=NOW)["state"] == "running"


def test_unknown_word_is_idle(state_file):
    write(state_file, "projecting", now=NOW)
    assert androidauto.handoff(now=NOW)["state"] == "idle"


def test_empty_file_is_idle(state_file):
    write(state_file, "", now=NOW)
    assert androidauto.handoff(now=NOW)["state"] == "idle"


def test_stale_running_is_idle(state_file):
    """A launcher killed outright leaves "running" behind forever.

    Without the expiry the dash would take that as a reason to sit
    black over the cluster indefinitely.
    """
    write(state_file, "running",
          age_seconds=androidauto.HANDOFF_MAX_AGE_SECONDS + 1, now=NOW)
    assert androidauto.handoff(now=NOW)["state"] == "idle"


def test_just_inside_the_expiry_still_counts(state_file):
    write(state_file, "running",
          age_seconds=androidauto.HANDOFF_MAX_AGE_SECONDS - 1, now=NOW)
    assert androidauto.handoff(now=NOW)["state"] == "running"


def test_age_is_reported(state_file):
    write(state_file, "running", age_seconds=4.0, now=NOW)
    assert androidauto.handoff(now=NOW)["age_seconds"] == pytest.approx(4.0)


def test_clock_skew_does_not_produce_negative_age(state_file):
    """An mtime in the future must not read as a negative age.

    Nothing downstream expects one, and the Pi has no RTC - its clock
    jumps when NTP lands, which can be seconds after the launcher
    wrote the file.
    """
    write(state_file, "running", age_seconds=-30.0, now=NOW)
    result = androidauto.handoff(now=NOW)
    assert result["age_seconds"] == 0.0
    assert result["state"] == "running"


def test_binary_rubbish_does_not_raise(state_file):
    state_file.write_bytes(b"\xff\xfe\x00\x01")
    os.utime(state_file, (NOW, NOW))
    assert androidauto.handoff(now=NOW)["state"] == "idle"


def test_a_long_file_cannot_be_used_to_do_work(state_file):
    """Only the first few bytes are read.

    The file is world-writable. Someone dropping a gigabyte there
    should cost one short read, not a gigabyte of it, on the process
    serving the instrument cluster.
    """
    state_file.write_text("running" + "x" * 5_000_000)
    os.utime(state_file, (NOW, NOW))
    assert androidauto.handoff(now=NOW)["state"] == "idle"


def test_directory_in_place_of_file_is_idle(state_file, tmp_path):
    os.mkdir(state_file)
    assert androidauto.handoff(now=NOW)["state"] == "idle"


def test_background_is_a_real_state(state_file):
    """Android Auto connected but not on screen.

    The phone pressed Exit and handed the screen back. Treating this
    as "idle" would be wrong twice over: the session is still up, and
    it is the one state in which the cluster is visible with a phone
    attached - which is the only time the media slot has anything to
    show.
    """
    write(state_file, "background", now=NOW)
    assert androidauto.handoff(now=NOW)["state"] == "background"


def test_background_counts_as_connected(state_file):
    assert "background" in androidauto.CONNECTED_STATES


def test_releasing_and_idle_are_not_connected(state_file):
    assert "releasing" not in androidauto.CONNECTED_STATES
    assert "idle" not in androidauto.CONNECTED_STATES


def test_a_stale_background_also_expires(state_file):
    # Same reasoning as a stale "running": a launcher killed outright
    # leaves whatever it last wrote, and the dash must not take that
    # as a phone still being attached.
    write(state_file, "background",
          age_seconds=androidauto.HANDOFF_MAX_AGE_SECONDS + 1, now=NOW)
    assert androidauto.handoff(now=NOW)["state"] == "idle"


def test_request_screen_writes_a_request(tmp_path, monkeypatch):
    """The cluster's Android Auto button.

    Only records the wish - the launcher knows autoapp's pid and does
    the signalling. Writing straight to the handoff file instead would
    put two processes on one file, and the loser of that race is a
    cluster stuck behind a black overlay.
    """
    path = tmp_path / "frank-openauto.request"
    monkeypatch.setattr(androidauto, "REQUEST_FILE", str(path))
    assert androidauto.request_screen()["status"] == "ok"
    assert path.read_text().strip() == "projecting"


def test_request_screen_does_not_raise_when_it_cannot_write(monkeypatch):
    # It is called from a touch handler on a moving car's dash. A
    # failure means the button did nothing and the driver presses it
    # again; it must not become an exception out of the endpoint.
    monkeypatch.setattr(androidauto, "REQUEST_FILE", "/proc/nope/nope")
    assert androidauto.request_screen()["status"] == "error"


def test_the_request_and_handoff_files_are_different(tmp_path, monkeypatch):
    # One writer per file. autoapp writes the handoff state, the
    # backend writes the request; sharing one would race.
    assert androidauto.REQUEST_FILE != androidauto.HANDOFF_FILE
