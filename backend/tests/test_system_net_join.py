"""Joining a Wi-Fi network: two arbitrary strings from the browser.

A MAC address can be checked against a pattern. An SSID cannot -
"my network; rm -rf /" is a perfectly legal SSID - and a password may
contain anything at all. So the defence here is not validation. It is
that these only ever travel as separate elements of an argv list, and
subprocess with a list never involves a shell.

Which makes the tests different in kind from the pairing ones. There
the assertion was "a bad value runs nothing". Here the assertion is
"a hostile value runs, and is harmless, because it arrives as one
argument rather than as syntax".

The other thing pinned here is that the password does not come back
out: not in a reason, not in an error, not anywhere a screen in a car
could show it.
"""

import subprocess

import pytest

import system_net


class Recorder:
    def __init__(self, returncode=0, stderr="", stdout=""):
        self.calls = []
        self.kwargs = []
        self.returncode = returncode
        self.stderr = stderr
        self.stdout = stdout

    def __call__(self, argv, **kwargs):
        self.calls.append(argv)
        self.kwargs.append(kwargs)
        return subprocess.CompletedProcess(argv, self.returncode, self.stdout, self.stderr)


@pytest.fixture
def nmcli(monkeypatch):
    monkeypatch.setattr(system_net, "_resolve", lambda c, n: "/usr/bin/nmcli")


HOSTILE = [
    "home; rm -rf /",
    "net && reboot",
    "$(reboot)",
    "`reboot`",
    "net | tee /etc/passwd",
    "net\nsecond line",
    "--help",
    "-rf",
    "'; DROP TABLE --",
]


class TestHostileInputTravelsAsData:
    @pytest.mark.parametrize("ssid", HOSTILE)
    def test_ssid_is_one_argv_element_unchanged(self, nmcli, monkeypatch, ssid):
        rec = Recorder()
        monkeypatch.setattr(subprocess, "run", rec)
        system_net.join_network(ssid, "hunter2")
        argv = rec.calls[0]
        # Exactly one element equals the SSID, byte for byte. Not
        # escaped, not quoted, not split - just an argument.
        assert argv.count(ssid) == 1
        assert argv[:4] == ["/usr/bin/nmcli", "device", "wifi", "connect"]
        assert argv[4] == ssid

    @pytest.mark.parametrize("password", HOSTILE)
    def test_password_is_one_argv_element_unchanged(self, nmcli, monkeypatch, password):
        rec = Recorder()
        monkeypatch.setattr(subprocess, "run", rec)
        system_net.join_network("HomeNet", password)
        argv = rec.calls[0]
        assert argv[-2] == "password"
        assert argv[-1] == password

    def test_never_uses_a_shell(self, nmcli, monkeypatch):
        rec = Recorder()
        monkeypatch.setattr(subprocess, "run", rec)
        system_net.join_network("HomeNet", "hunter2")
        system_net.forget_network("HomeNet")
        system_net.scan_networks()
        for argv, kwargs in zip(rec.calls, rec.kwargs):
            assert isinstance(argv, list)
            assert all(isinstance(a, str) for a in argv)
            assert kwargs.get("shell") in (None, False)


class TestThePasswordDoesNotComeBack:
    SECRET = "correct horse battery staple"

    @pytest.mark.parametrize("returncode,stderr", [
        (0, ""),
        (1, "Error: Secrets were required, but not provided."),
        (1, "Error: Connection activation failed: not authorized"),
        (1, f"Error: something odd happened with {SECRET}"),
    ])
    def test_no_branch_leaks_it(self, nmcli, monkeypatch, returncode, stderr):
        monkeypatch.setattr(subprocess, "run", Recorder(returncode, stderr))
        got = system_net.join_network("HomeNet", self.SECRET)
        blob = repr(got)
        assert self.SECRET not in blob
        assert "horse" not in blob

    def test_stderr_is_mapped_not_passed_through(self, nmcli, monkeypatch):
        # Whatever nmcli says, a fixed phrase reaches the screen.
        monkeypatch.setattr(subprocess, "run", Recorder(
            1, "Error: Secrets were required, but not provided."))
        assert system_net.join_network("HomeNet", "x")["reason"] == "Wrong password"

        monkeypatch.setattr(subprocess, "run", Recorder(1, "Error: not authorized"))
        assert "polkit" in system_net.join_network("HomeNet", "x")["reason"]

        monkeypatch.setattr(subprocess, "run", Recorder(1, "something unexpected"))
        assert system_net.join_network("HomeNet", "x")["reason"] == "Could not join"

    def test_open_network_sends_no_password_argument(self, nmcli, monkeypatch):
        rec = Recorder()
        monkeypatch.setattr(subprocess, "run", rec)
        system_net.join_network("FreeWifi")
        assert "password" not in rec.calls[0]

    def test_empty_ssid_runs_nothing(self, nmcli, monkeypatch):
        rec = Recorder()
        monkeypatch.setattr(subprocess, "run", rec)
        assert system_net.join_network("   ", "x")["ok"] is False
        assert rec.calls == []


class TestScanParsing:
    SAMPLE = (
        "*:HomeNet:72:WPA2\n"
        ":HomeNet:48:WPA2\n"          # same network, 2.4GHz band
        ":Neighbour:55:WPA2\n"
        ":FreeWifi:31:\n"
        "::90:WPA2\n"                 # hidden, no SSID
    )

    def test_one_entry_per_ssid_strongest_kept(self):
        got = system_net.parse_scan(self.SAMPLE)
        names = [n["ssid"] for n in got]
        assert names.count("HomeNet") == 1
        assert next(n for n in got if n["ssid"] == "HomeNet")["signal"] == 72

    def test_sorted_by_signal(self):
        got = system_net.parse_scan(self.SAMPLE)
        signals = [n["signal"] for n in got]
        assert signals == sorted(signals, reverse=True)

    def test_hidden_networks_excluded(self):
        # Nothing to tap, so nothing to show.
        assert all(n["ssid"] for n in system_net.parse_scan(self.SAMPLE))

    def test_open_network_marked_unsecured(self):
        got = {n["ssid"]: n for n in system_net.parse_scan(self.SAMPLE)}
        assert got["FreeWifi"]["secured"] is False
        assert got["HomeNet"]["secured"] is True

    def test_active_network_flagged(self):
        got = {n["ssid"]: n for n in system_net.parse_scan(self.SAMPLE)}
        assert got["HomeNet"]["active"] is True
        assert got["Neighbour"]["active"] is False

    def test_ssid_with_an_escaped_colon(self):
        got = system_net.parse_scan(r":Cafe\:2:60:WPA2" + "\n")
        assert got[0]["ssid"] == "Cafe:2"

    def test_empty_and_none(self):
        assert system_net.parse_scan("") == []
        assert system_net.parse_scan(None) == []


class TestSavedNetworks:
    def test_lists_only_wireless(self, nmcli, monkeypatch):
        monkeypatch.setattr(subprocess, "run", Recorder(stdout=(
            "HomeNet:802-11-wireless\n"
            "Wired connection 1:802-3-ethernet\n"
            "phone-hotspot:802-11-wireless\n"
        )))
        got = system_net.saved_networks()
        assert got["networks"] == ["HomeNet", "phone-hotspot"]

    def test_forget_runs_one_command(self, nmcli, monkeypatch):
        rec = Recorder()
        monkeypatch.setattr(subprocess, "run", rec)
        assert system_net.forget_network("HomeNet")["ok"] is True
        assert rec.calls == [["/usr/bin/nmcli", "connection", "delete", "HomeNet"]]

    def test_forget_refuses_an_empty_name(self, nmcli, monkeypatch):
        rec = Recorder()
        monkeypatch.setattr(subprocess, "run", rec)
        assert system_net.forget_network("")["ok"] is False
        assert rec.calls == []

    def test_missing_tool_says_so(self, monkeypatch):
        monkeypatch.setattr(system_net, "_resolve", lambda c, n: None)
        assert system_net.scan_networks()["reason"] == "NetworkManager not installed"
        assert system_net.saved_networks()["reason"] == "NetworkManager not installed"
        assert system_net.join_network("x", "y")["reason"] == "NetworkManager not installed"
