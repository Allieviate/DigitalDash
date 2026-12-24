"""The media slot, and mostly: when it refuses to claim a track.

The interesting cases are the ones where something has to disappear.
A track is not like a turn - it is legitimately unchanged for minutes
at a time - so the rules that clear it are different from navigation's
and are worth testing directly.

The clock is injected. These behaviours are about elapsed time, and a
test that sleeps is slow and flaky at once.
"""

import pytest

from media import (Media, SILENT_AFTER_SECONDS, STATE_PAUSE, STATE_PLAY,
                   STATE_TRACK_CHANGE)

T = 1000.0


@pytest.fixture
def m():
    return Media()


def test_nothing_playing_is_no_track(m):
    assert m.snapshot(now=T)["track"] is None


def test_a_track_arrives(m):
    m.on_metadata("Teenage Years", "Addison Rae", "Addison", now=T)
    snap = m.snapshot(now=T)
    assert snap["track"] == {
        "title": "Teenage Years",
        "artist": "Addison Rae",
        "album": "Addison",
    }


def test_a_track_with_no_artist_still_shows(m):
    # artist and album are optional in the proto. A podcast or a voice
    # memo really does arrive with neither, and the title alone is
    # still worth drawing.
    m.on_metadata("Untitled", "", "", now=T)
    assert m.snapshot(now=T)["track"]["title"] == "Untitled"
    assert m.snapshot(now=T)["track"]["artist"] == ""


def test_an_empty_title_is_not_a_track(m):
    # Spotify sends an empty metadata message between songs. An empty
    # line under the tachometer reads worse than the slot going quiet.
    m.on_metadata("", "Addison Rae", now=T)
    assert m.snapshot(now=T)["track"] is None


def test_an_empty_title_clears_a_track_that_was_there(m):
    m.on_metadata("Teenage Years", "Addison Rae", now=T)
    m.on_metadata("", "", now=T + 1)
    assert m.snapshot(now=T + 1)["track"] is None


def test_a_new_track_replaces_the_old_one(m):
    m.on_metadata("First", "A", now=T)
    m.on_metadata("Second", "B", now=T + 10)
    assert m.snapshot(now=T + 10)["track"]["title"] == "Second"


def test_playback_state_is_named(m):
    m.on_metadata("Teenage Years", now=T)
    m.on_playback(STATE_PLAY, "Spotify", now=T)
    assert m.snapshot(now=T)["state"] == "playing"
    m.on_playback(STATE_PAUSE, "Spotify", now=T + 1)
    assert m.snapshot(now=T + 1)["state"] == "paused"


def test_a_paused_track_is_still_the_current_track(m):
    # The regression this guards: pausing must not blank the slot.
    # What is paused is still what is loaded, and a factory cluster
    # keeps showing it.
    m.on_metadata("Teenage Years", "Addison Rae", now=T)
    m.on_playback(STATE_PAUSE, "Spotify", now=T)
    assert m.snapshot(now=T + 300)["track"]["title"] == "Teenage Years"


def test_a_long_song_does_not_time_out(m):
    # Six minutes with no further metadata is an ordinary song, not a
    # stalled stream. Navigation's ten-second rule applied here would
    # blank the slot in the middle of every track.
    m.on_metadata("Teenage Years", "Addison Rae", now=T)
    assert m.snapshot(now=T + 360)["track"] is not None


def test_android_auto_going_away_clears_the_slot(m):
    # The real expiry. The bridge lives inside autoapp; when autoapp
    # is gone nothing is playing on this dash, whatever the last
    # message said.
    m.on_metadata("Teenage Years", "Addison Rae", now=T)
    assert m.snapshot(now=T, connected=False)["track"] is None


def test_disconnected_reports_itself(m):
    m.on_metadata("Teenage Years", now=T)
    assert m.snapshot(now=T, connected=False)["connected"] is False


def test_an_hour_of_silence_from_a_connected_phone_clears_it(m):
    m.on_metadata("Teenage Years", "Addison Rae", now=T)
    assert m.snapshot(now=T + SILENT_AFTER_SECONDS + 1)["track"] is None


def test_just_inside_the_silence_backstop_still_counts(m):
    m.on_metadata("Teenage Years", "Addison Rae", now=T)
    assert m.snapshot(now=T + SILENT_AFTER_SECONDS - 1)["track"] is not None


def test_clear_forgets_everything(m):
    m.on_metadata("Teenage Years", "Addison Rae", now=T)
    m.on_playback(STATE_PLAY, "Spotify", now=T)
    m.clear()
    snap = m.snapshot(now=T)
    assert snap["track"] is None
    assert snap["source"] == ""


def test_control_characters_are_stripped(m):
    m.on_metadata("Teen\nage\tYears\x00", "Addison\x07Rae", now=T)
    track = m.snapshot(now=T)["track"]
    assert track["title"] == "Teenage Years" or "\n" not in track["title"]
    assert "\x00" not in track["title"]
    assert "\x07" not in track["artist"]


def test_text_is_length_capped(m):
    m.on_metadata("M" * 5000, "A" * 5000, now=T)
    track = m.snapshot(now=T)["track"]
    assert len(track["title"]) <= 120
    assert len(track["artist"]) <= 120


def test_a_source_longer_than_any_app_name_is_capped(m):
    m.on_metadata("Teenage Years", now=T)
    m.on_playback(STATE_PLAY, "S" * 500, now=T)
    assert len(m.snapshot(now=T)["source"]) <= 40


def test_rubbish_playback_state_does_not_raise(m):
    m.on_metadata("Teenage Years", now=T)
    m.on_playback("not a number", "Spotify", now=T)
    assert m.snapshot(now=T)["state"] == "none"


def test_non_string_metadata_does_not_raise(m):
    m.on_metadata(None, 42, ["a"], now=T)
    assert m.snapshot(now=T)["track"] is None


def test_track_change_state_keeps_the_track(m):
    # A track change arrives as state TRACK_CHANGE followed by the new
    # metadata. The transient state must not blank what is showing in
    # between, or every song boundary would flicker.
    m.on_metadata("First", "A", now=T)
    m.on_playback(STATE_TRACK_CHANGE, "Spotify", now=T + 1)
    assert m.snapshot(now=T + 1)["track"]["title"] == "First"


def test_playback_alone_does_not_invent_a_track(m):
    m.on_playback(STATE_PLAY, "Spotify", now=T)
    assert m.snapshot(now=T)["track"] is None


def test_the_snapshot_cannot_be_mutated_from_outside(m):
    # It hands back the dict that drives the cluster; a caller editing
    # it must not reach into the stored track.
    m.on_metadata("Teenage Years", "Addison Rae", now=T)
    m.snapshot(now=T)["track"]["title"] = "Something else"
    assert m.snapshot(now=T)["track"]["title"] == "Teenage Years"


# ── /api/diagnostics must not invent readings ──
#
# It used to return engine load as rpm/8000, fuel pressure as
# 350 + rpm/8000*50, oil temperature as 80 + rpm/8000*30, alternator
# output as battery voltage plus half a volt, and a short fuel trim
# that was a sine wave of the wall clock. All of them moved when the
# engine revved, which is what makes an invented number convincing.

def test_no_fabricated_diagnostics_fields():
    """Guard the specific fabrications, by their shape.

    Reading the source rather than calling the endpoint, because the
    endpoint needs a running server and this has to fail in the
    ordinary suite - the integration tests skip when nothing is
    listening, which is how these survived.
    """
    import pathlib
    source = (pathlib.Path(__file__).resolve().parent.parent
              / "server.py").read_text()
    start = source.index('async def get_diagnostics')
    end = source.index('@api_router', start)
    body = source[start:end]

    # Comments explain what was removed and name the old formulas, so
    # checking them would catch the explanation rather than a relapse.
    body = "\n".join(line.split("#")[0] for line in body.splitlines())

    for fabrication in (
        "math.sin(time.time())",          # fuel_trim_short
        "(signals.rpm / 8000) * 100",     # engine load
        "(signals.rpm / 8000) * 50",      # fuel pressure
        "(signals.rpm / 8000) * 30",      # oil temperature
        "signals.battery_voltage + 0.5",  # alternator output
        "P0118",                          # a DTC for any lit lamp
    ):
        assert fabrication not in body, (
            f"/api/diagnostics is deriving a reading again: {fabrication}")
