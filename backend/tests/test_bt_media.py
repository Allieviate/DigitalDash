"""Bluetooth AVRCP media, tested the way bt_agent is.

Everything that reads or decides is a pure function over busctl
output, so all of it is exercised here against recorded shapes. What
is NOT proven is the single line that runs busctl, which needs a
phone and an adapter - and is deliberately the only thing left.

The JSON shapes are BlueZ's as documented, not as observed on the
owner's BlueZ version. The parsers are therefore written to tolerate
a missing key, and these tests check that tolerance as much as they
check the happy path.
"""

import json

import pytest

import bt_media
from bt_media import BluetoothMedia, parse_player_paths, parse_status, parse_track


# ── what busctl actually prints ──────────────────────────────────

TREE = """\
org.bluez
├─/org
│ └─/org/bluez
│   └─/org/bluez/hci0
│     └─/org/bluez/hci0/dev_AA_BB_CC_DD_EE_FF
│       └─/org/bluez/hci0/dev_AA_BB_CC_DD_EE_FF/player0
"""

TREE_TWO_PHONES = TREE + """\
│     └─/org/bluez/hci0/dev_11_22_33_44_55_66
│       └─/org/bluez/hci0/dev_11_22_33_44_55_66/player0
"""

TREE_NO_PLAYER = """\
org.bluez
├─/org
│ └─/org/bluez
│   └─/org/bluez/hci0
"""

TRACK = json.dumps({
    "type": "a{sv}",
    "data": [{
        "Title": {"type": "s", "data": "Kashmir"},
        "Artist": {"type": "s", "data": "Led Zeppelin"},
        "Album": {"type": "s", "data": "Physical Graffiti"},
        "Duration": {"type": "u", "data": 508000},
    }],
})

STATUS_PLAYING = json.dumps({"type": "s", "data": "playing"})


class FakeBus:
    """Records the argument lists it was given, and replays answers."""

    def __init__(self, answers=None):
        self.calls = []
        self.answers = answers or {}

    def __call__(self, args):
        self.calls.append(list(args))
        for key, value in self.answers.items():
            if key in args:
                return value
        return True, ""


# ── finding the player ───────────────────────────────────────────

def test_finds_the_player_path_in_the_tree():
    assert parse_player_paths(TREE) == [
        "/org/bluez/hci0/dev_AA_BB_CC_DD_EE_FF/player0",
    ]


def test_no_player_when_nothing_is_connected():
    assert parse_player_paths(TREE_NO_PLAYER) == []


def test_two_phones_keep_their_order():
    """The newest is used, and the newest is the last to appear."""
    paths = parse_player_paths(TREE_TWO_PHONES)
    assert len(paths) == 2
    assert paths[-1].endswith("dev_11_22_33_44_55_66/player0")


def test_tree_garbage_is_not_a_player():
    for junk in ("", "no slashes here", "/org/bluez/hci0", None):
        assert parse_player_paths(junk) == []


# ── the track ────────────────────────────────────────────────────

def test_reads_a_track():
    track = parse_track(TRACK)
    assert track["title"] == "Kashmir"
    assert track["artist"] == "Led Zeppelin"
    assert track["album"] == "Physical Graffiti"


def test_duration_comes_back_in_seconds():
    """BlueZ reports milliseconds. 508000 is 8:28, not 141 hours."""
    assert parse_track(TRACK)["duration"] == 508


def test_a_track_with_no_title_is_not_a_track():
    """The slot would say nothing, which is worse than saying it is
    empty - the media slot has its own words for empty."""
    body = json.dumps({"type": "a{sv}", "data": [{
        "Artist": {"type": "s", "data": "Someone"},
    }]})
    assert parse_track(body) is None


def test_missing_fields_do_not_lose_the_track():
    """Half the phones in the world send a title and nothing else."""
    body = json.dumps({"type": "a{sv}", "data": [{
        "Title": {"type": "s", "data": "Untitled"},
    }]})
    track = parse_track(body)
    assert track["title"] == "Untitled"
    assert track["artist"] == ""
    assert track["duration"] == 0


def test_a_nonsense_duration_is_zero_not_a_crash():
    for bad in ('"later"', "-5", "null"):
        body = json.dumps({"type": "a{sv}", "data": [{
            "Title": {"type": "s", "data": "T"},
            "Duration": {"type": "u", "data": json.loads(bad)},
        }]})
        assert parse_track(body)["duration"] == 0


def test_track_garbage_is_no_track():
    for junk in ("", "{", "null", "[]", None):
        assert parse_track(junk) is None


# ── the status ───────────────────────────────────────────────────

@pytest.mark.parametrize("reported,shown", [
    ("playing", "playing"),
    ("paused", "paused"),
    ("stopped", "stopped"),
    ("forward-seek", "playing"),
    ("reverse-seek", "playing"),
    ("error", "stopped"),
])
def test_status_is_mapped_not_passed_through(reported, shown):
    assert parse_status(json.dumps({"type": "s", "data": reported})) == shown


def test_an_unknown_status_becomes_stopped():
    """An unknown string on a dash is worse than a wrong one, because
    nothing downstream knows what to do with it."""
    assert parse_status(json.dumps({"type": "s", "data": "vibing"})) == "stopped"


def test_status_garbage_is_stopped():
    for junk in ("", "{", "null", None):
        assert parse_status(junk) == "stopped"


# ── the snapshot ─────────────────────────────────────────────────

def test_snapshot_with_a_phone_playing():
    bus = FakeBus({"tree": (True, TREE), "Track": (True, TRACK),
                   "Status": (True, STATUS_PLAYING)})
    state = BluetoothMedia(run=bus).snapshot()
    assert state["connected"] is True
    assert state["state"] == "playing"
    assert state["track"]["title"] == "Kashmir"


def test_no_player_is_not_connected():
    """Different from a connected phone sitting paused, which is the
    distinction the media slot needs to stop claiming no device."""
    bus = FakeBus({"tree": (True, TREE_NO_PLAYER)})
    state = BluetoothMedia(run=bus).snapshot()
    assert state["connected"] is False
    assert state["track"] is None


def test_a_connected_phone_with_nothing_playing_is_still_connected():
    bus = FakeBus({"tree": (True, TREE), "Track": (True, "null"),
                   "Status": (True, json.dumps({"type": "s", "data": "stopped"}))})
    state = BluetoothMedia(run=bus).snapshot()
    assert state["connected"] is True
    assert state["track"] is None


def test_the_player_is_looked_up_every_time():
    """A cached path outlives the phone that owned it, and the dash
    would ask a dead object and report the silence as stopped."""
    bus = FakeBus({"tree": (True, TREE), "Track": (True, TRACK),
                   "Status": (True, STATUS_PLAYING)})
    media = BluetoothMedia(run=bus)
    media.snapshot()
    media.snapshot()
    assert sum(1 for c in bus.calls if "tree" in c) == 2


# ── control ──────────────────────────────────────────────────────

@pytest.mark.parametrize("action,method", [
    ("play", "Play"), ("pause", "Pause"),
    ("next", "Next"), ("previous", "Previous"),
])
def test_the_four_buttons(action, method):
    bus = FakeBus({"tree": (True, TREE)})
    assert BluetoothMedia(run=bus).command(action)["ok"] is True
    assert any(method in c for c in bus.calls)


def test_an_unknown_action_spawns_nothing():
    """Looked up in a fixed table, never used to build a method name
    - the rule the sudoers drop-ins follow, for the same reason."""
    bus = FakeBus({"tree": (True, TREE)})
    result = BluetoothMedia(run=bus).command("Introspect")
    assert result["ok"] is False
    assert bus.calls == []


def test_command_arguments_are_a_list_never_a_string():
    """Nothing for a track title or a device name to escape into."""
    bus = FakeBus({"tree": (True, TREE)})
    BluetoothMedia(run=bus).command("play")
    assert all(isinstance(c, list) for c in bus.calls)
    assert all(isinstance(part, str) for c in bus.calls for part in c)


def test_no_player_means_no_command():
    bus = FakeBus({"tree": (True, TREE_NO_PLAYER)})
    assert BluetoothMedia(run=bus).command("play")["ok"] is False


def test_a_failed_call_drops_the_player():
    """It may have gone between finding it and calling it. Dropping
    it makes the next call look again rather than asking a dead
    object forever."""
    bus = FakeBus({"tree": (True, TREE), "Play": (False, "")})
    media = BluetoothMedia(run=bus)
    assert media.command("play")["ok"] is False
    assert media._player is None


# ── the process boundary ─────────────────────────────────────────

def test_busctl_is_named_absolutely():
    """The backend's PATH is the venv only, so a bare name would not
    resolve - the same reason nmcli and bluetoothctl are absolute."""
    assert all(p.startswith("/") for p in bt_media.BUSCTL_CANDIDATES)


def test_a_missing_busctl_is_reported_not_raised():
    media = BluetoothMedia()
    original = bt_media.BUSCTL_CANDIDATES
    try:
        bt_media.BUSCTL_CANDIDATES = ("/definitely/not/here",)
        assert media.available() is False
        assert media._run_busctl(["tree"]) == (False, "")
    finally:
        bt_media.BUSCTL_CANDIDATES = original


def test_calls_cannot_hang_the_signal_loop():
    assert 0 < bt_media.CALL_TIMEOUT_S <= 5


# ── the endpoints ────────────────────────────────────────────────

def test_the_control_endpoint_is_loopback_only():
    """Every POST that makes the car do something is. A page on the
    network being able to skip the driver's music is a small thing;
    a page on the network being able to do it is not."""
    import pathlib
    src = pathlib.Path(__file__).resolve().parents[1].joinpath('server.py').read_text()
    block = src[src.index('@api_router.post("/media/command")'):
                src.index('@api_router.post("/navigation/clear")')]
    assert len(block) > 150
    assert 'require_loopback(request)' in block


def test_the_read_endpoint_says_when_busctl_is_missing():
    """A dash that cannot ask is different from a phone that is not
    there, and the slot needs to tell them apart."""
    import pathlib
    src = pathlib.Path(__file__).resolve().parents[1].joinpath('server.py').read_text()
    block = src[src.index('@api_router.get("/media/bluetooth")'):
                src.index('@api_router.post("/media/command")')]
    assert len(block) > 150
    assert 'bt_media.available()' in block
    assert '"available": False' in block


def test_the_action_is_never_used_to_build_a_method_name():
    """Checked at the module as well as in the handler, because this
    is the one place a request reaches a D-Bus method."""
    import pathlib
    src = pathlib.Path(__file__).resolve().parents[1].joinpath('bt_media.py').read_text()
    block = src[src.index('def command'):]
    assert 'ACTIONS.get(' in block
    # No f-string or concatenation building a method from the input.
    assert 'f"' not in block.split('ok, _ = self._run(')[0].split('method =')[1]
