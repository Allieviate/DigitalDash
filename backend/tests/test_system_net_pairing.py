"""Pairing: the first place a request reaches a command line.

Everything else in system_net takes a bool and looks a literal up in a
table, which is why none of it needed validating. Trusting or
forgetting a device needs that device's address, and an address comes
from the browser.

So the assertion that matters here is not "a bad address returns an
error". It is that a bad address runs NOTHING - subprocess is never
reached at all. A validator that rejects after the fact is a validator
that can be bypassed by whatever it failed to anticipate.

These also pin the decision not to use sudo for any of this. A sudoers
rule would need a wildcard - "bluetoothctl trust *" - and sudo's
wildcard matching is the classic way these drop-ins become a hole.
BlueZ lets the `bluetooth` group manage the adapter over D-Bus, so
group membership does the job without one.
"""

import subprocess

import pytest

import system_net


class Recorder:
    def __init__(self, stdout=""):
        self.calls = []
        self.stdout = stdout

    def __call__(self, argv, **kwargs):
        self.calls.append(argv)
        return subprocess.CompletedProcess(argv, 0, self.stdout, "")


@pytest.fixture
def btctl_present(monkeypatch):
    monkeypatch.setattr(system_net, "_resolve", lambda c, n: "/usr/bin/bluetoothctl")


class TestAddressValidation:
    @pytest.mark.parametrize("mac", [
        "2C:CF:67:02:2D:3E",          # the real controller from the Pi
        "aa:bb:cc:dd:ee:ff",
        "AA:BB:CC:DD:EE:FF",
        "Aa:bB:cC:dD:eE:fF",
        "00:00:00:00:00:00",
    ])
    def test_accepts_real_addresses(self, mac):
        assert system_net.is_valid_mac(mac) is True

    @pytest.mark.parametrize("bad", [
        "",
        "   ",
        "AA:BB:CC:DD:EE",                     # too short
        "AA:BB:CC:DD:EE:FF:00",               # too long
        "AA-BB-CC-DD-EE-FF",                  # wrong separator
        "AABBCCDDEEFF",                       # no separators
        "GG:BB:CC:DD:EE:FF",                  # not hex
        "AA:BB:CC:DD:EE:FF ",                 # trailing space
        " AA:BB:CC:DD:EE:FF",                 # leading space
        "AA:BB:CC:DD:EE:FF\n",                # trailing newline
        "AA:BB:CC:DD:EE:FF\nAA:BB:CC:DD:EE:FF",
    ])
    def test_rejects_malformed(self, bad):
        assert system_net.is_valid_mac(bad) is False

    @pytest.mark.parametrize("hostile", [
        "AA:BB:CC:DD:EE:FF; rm -rf /",
        "AA:BB:CC:DD:EE:FF && reboot",
        "AA:BB:CC:DD:EE:FF | tee /etc/passwd",
        "$(reboot)",
        "`reboot`",
        "../../etc/passwd",
        "AA:BB:CC:DD:EE:FF --help",
        "--version",
        "-rf",
    ])
    def test_rejects_hostile_input(self, hostile):
        assert system_net.is_valid_mac(hostile) is False

    @pytest.mark.parametrize("value", [None, 42, [], {}, object()])
    def test_rejects_non_strings_without_raising(self, value):
        assert system_net.is_valid_mac(value) is False


class TestABadAddressRunsNothing:
    """The assertion that actually matters."""

    @pytest.mark.parametrize("fn", ["trust_device", "forget_device"])
    @pytest.mark.parametrize("bad", [
        "AA:BB:CC:DD:EE:FF; rm -rf /", "$(reboot)", "", None, "--version",
    ])
    def test_subprocess_is_never_reached(self, btctl_present, monkeypatch, fn, bad):
        rec = Recorder()
        monkeypatch.setattr(subprocess, "run", rec)
        got = getattr(system_net, fn)(bad)
        assert got["ok"] is False
        assert got["reason"] == "Not a Bluetooth address"
        assert rec.calls == []          # nothing ran

    @pytest.mark.parametrize("fn,verb", [("trust_device", "trust"), ("forget_device", "remove")])
    def test_a_good_address_runs_exactly_one_command(
        self, btctl_present, monkeypatch, fn, verb
    ):
        rec = Recorder()
        monkeypatch.setattr(subprocess, "run", rec)
        got = getattr(system_net, fn)("2C:CF:67:02:2D:3E")
        assert got["ok"] is True
        assert rec.calls == [["/usr/bin/bluetoothctl", verb, "2C:CF:67:02:2D:3E"]]

    def test_no_sudo_anywhere_in_the_pairing_path(self, btctl_present, monkeypatch):
        # The wildcard that would be needed in sudoers is the thing
        # being avoided; if sudo appears here, that decision was undone.
        rec = Recorder()
        monkeypatch.setattr(subprocess, "run", rec)
        system_net.trust_device("2C:CF:67:02:2D:3E")
        system_net.forget_device("2C:CF:67:02:2D:3E")
        system_net.set_discoverable(True)
        system_net.set_pairable(True)
        for argv in rec.calls:
            assert not any("sudo" in part for part in argv)


class TestDiscoverable:
    def test_reports_how_long_it_lasts(self, btctl_present, monkeypatch):
        monkeypatch.setattr(subprocess, "run", Recorder())
        got = system_net.set_discoverable(True)
        assert got["ok"] is True
        assert got["seconds"] == system_net.DISCOVERABLE_SECONDS

    def test_turning_it_off_reports_no_window(self, btctl_present, monkeypatch):
        monkeypatch.setattr(subprocess, "run", Recorder())
        assert system_net.set_discoverable(False)["seconds"] is None

    def test_the_window_is_bluez_default_three_minutes(self):
        # A car's computer advertising itself for ever is a standing
        # invitation. This expiry needs nobody to remember it.
        assert system_net.DISCOVERABLE_SECONDS == 180

    def test_verb_is_looked_up_not_built(self, btctl_present, monkeypatch):
        rec = Recorder()
        monkeypatch.setattr(subprocess, "run", rec)
        system_net.set_discoverable("anything truthy")
        assert rec.calls[0][-1] == "on"

    def test_missing_tool_says_so(self, monkeypatch):
        monkeypatch.setattr(system_net, "_resolve", lambda c, n: None)
        assert system_net.set_discoverable(True)["reason"] == "BlueZ not installed"
        assert system_net.set_pairable(True)["reason"] == "BlueZ not installed"


class TestParseDeviceInfo:
    SAMPLE = (
        "Device 2C:CF:67:02:2D:3E (public)\n"
        "\tName: Pixel 8\n"
        "\tAlias: Pixel 8\n"
        "\tPaired: yes\n"
        "\tTrusted: no\n"
        "\tConnected: yes\n"
    )

    def test_reads_the_flags(self):
        got = system_net.parse_device_info(self.SAMPLE)
        assert got == {
            "name": "Pixel 8", "paired": True, "trusted": False, "connected": True,
        }

    def test_absent_flags_stay_none_not_false(self):
        # A device whose Trusted line did not come back is not a
        # device we know to be untrusted.
        got = system_net.parse_device_info("Device 2C:CF:67:02:2D:3E (public)\n")
        assert got["trusted"] is None
        assert got["connected"] is None

    def test_none_input(self):
        assert system_net.parse_device_info(None)["paired"] is None


class TestPairedDevices:
    def test_lists_with_flags(self, btctl_present, monkeypatch):
        def fake_run(argv, **kwargs):
            if argv[1] == "devices":
                out = "Device 2C:CF:67:02:2D:3E Pixel 8\n"
            else:
                out = "\tName: Pixel 8\n\tTrusted: yes\n\tConnected: no\n"
            return subprocess.CompletedProcess(argv, 0, out, "")
        monkeypatch.setattr(subprocess, "run", fake_run)
        got = system_net.paired_devices()
        assert got["available"] is True
        assert got["devices"] == [{
            "address": "2C:CF:67:02:2D:3E",
            "name": "Pixel 8",
            "trusted": True,
            "connected": False,
        }]

    def test_an_unparseable_address_is_skipped_not_passed_on(
        self, btctl_present, monkeypatch
    ):
        # It came from bluetoothctl rather than a request, but it is
        # about to become an argument, and the rule is the rule.
        rec = Recorder(stdout="Device NOT-A-MAC Something\n")
        monkeypatch.setattr(subprocess, "run", rec)
        got = system_net.paired_devices()
        assert got["devices"] == []
        assert all("NOT-A-MAC" not in " ".join(c) for c in rec.calls[1:])

    def test_missing_tool_says_so(self, monkeypatch):
        monkeypatch.setattr(system_net, "_resolve", lambda c, n: None)
        got = system_net.paired_devices()
        assert got["available"] is False
        assert got["reason"] == "BlueZ not installed"
