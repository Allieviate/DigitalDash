"""Switching the radios: the privileged path.

Two things are worth pinning here.

First, that nothing from a request reaches a command line. The caller
passes a bool, and that bool indexes a table whose values are the
literals "on" and "off". There is no string formatting anywhere in the
path, and these tests fail if someone introduces one.

Second - and this is the one that would otherwise break silently on
the Pi and nowhere else - that the command lines this module builds
are character-for-character the ones the sudoers drop-in permits. sudo
matches on the full command line. "/usr/bin/nmcli radio wifi on" and
"/usr/bin/nmcli -t radio wifi on" are different commands to sudo, so a
harmless-looking flag added here would be refused in the car while
every test on a developer machine still passed.
"""

import re
import subprocess
from pathlib import Path

import pytest

import system_net


SETUP_SCRIPT = Path(__file__).resolve().parents[2] / "scripts" / "setup_pi.sh"


def permitted_command_lines() -> set[str]:
    """The exact commands /etc/sudoers.d/frank-radios will allow."""
    text = SETUP_SCRIPT.read_text()
    found = set()
    for line in text.splitlines():
        m = re.search(r"NOPASSWD:\s*(/\S+.*)$", line.strip())
        if m:
            found.add(" ".join(m.group(1).split()))
    return found


class Recorder:
    """Stands in for subprocess.run and remembers the argv."""

    def __init__(self, returncode=0, stderr=""):
        self.argv = None
        self.returncode = returncode
        self.stderr = stderr

    def __call__(self, argv, **kwargs):
        self.argv = argv
        return subprocess.CompletedProcess(argv, self.returncode, "", self.stderr)


@pytest.fixture
def forced_binaries(monkeypatch):
    """Pretend both tools exist at their canonical paths."""
    def fake_resolve(candidates, name):
        return candidates[0]
    monkeypatch.setattr(system_net, "_resolve", fake_resolve)
    monkeypatch.setattr(system_net, "_sudo", lambda: "/usr/bin/sudo")


class TestTheCommandsMatchTheSudoersFile:
    def test_the_setup_script_still_grants_four_lines(self):
        # If this changes, the assertions below are checking against
        # something other than what will be installed.
        assert len(permitted_command_lines()) >= 4

    @pytest.mark.parametrize("on", [True, False])
    def test_wifi_command_is_permitted_verbatim(self, forced_binaries, monkeypatch, on):
        rec = Recorder()
        monkeypatch.setattr(subprocess, "run", rec)
        system_net.set_wifi_radio(on)
        # Drop the leading sudo -n; what sudo matches is the rest.
        assert rec.argv[:2] == ["/usr/bin/sudo", "-n"]
        assert " ".join(rec.argv[2:]) in permitted_command_lines()

    @pytest.mark.parametrize("on", [True, False])
    def test_bluetooth_command_is_permitted_verbatim(self, forced_binaries, monkeypatch, on):
        rec = Recorder()
        monkeypatch.setattr(subprocess, "run", rec)
        system_net.set_bluetooth_power(on)
        assert " ".join(rec.argv[2:]) in permitted_command_lines()


class TestTheVerbIsLookedUpNotBuilt:
    @pytest.mark.parametrize(
        "value,expected",
        [(True, "on"), (False, "off"), (1, "on"), (0, "off"), ("", "off"), ([], "off")],
    )
    def test_anything_truthy_becomes_on_and_anything_falsy_off(
        self, forced_binaries, monkeypatch, value, expected
    ):
        # bool() first, then a table lookup. A caller cannot smuggle a
        # third value through, however odd the input.
        rec = Recorder()
        monkeypatch.setattr(subprocess, "run", rec)
        system_net.set_wifi_radio(value)
        assert rec.argv[-1] == expected

    def test_the_table_has_exactly_two_entries(self):
        assert set(system_net._RADIO_VERB) == {True, False}
        assert set(system_net._RADIO_VERB.values()) == {"on", "off"}

    def test_argv_is_a_list_never_a_shell_string(self, forced_binaries, monkeypatch):
        rec = Recorder()
        monkeypatch.setattr(subprocess, "run", rec)
        system_net.set_wifi_radio(True)
        assert isinstance(rec.argv, list)
        assert all(isinstance(a, str) for a in rec.argv)


class TestFailuresAreReportedHonestly:
    def test_missing_tool_says_so(self, monkeypatch):
        monkeypatch.setattr(system_net, "_resolve", lambda c, n: None)
        assert system_net.set_wifi_radio(True) == {
            "ok": False, "reason": "NetworkManager not installed",
        }
        assert system_net.set_bluetooth_power(True)["reason"] == "BlueZ not installed"

    def test_success(self, forced_binaries, monkeypatch):
        monkeypatch.setattr(subprocess, "run", Recorder(returncode=0))
        assert system_net.set_wifi_radio(True) == {"ok": True, "reason": None}

    def test_a_missing_sudoers_rule_is_named(self, forced_binaries, monkeypatch):
        # What sudo actually says when no rule matches.
        monkeypatch.setattr(subprocess, "run", Recorder(
            returncode=1,
            stderr="sudo: a password is required",
        ))
        got = system_net.set_wifi_radio(True)
        assert got["ok"] is False
        assert "sudoers" in got["reason"]

    def test_other_failures_do_not_claim_a_cause(self, forced_binaries, monkeypatch):
        monkeypatch.setattr(subprocess, "run", Recorder(returncode=1, stderr="device busy"))
        assert system_net.set_wifi_radio(True) == {"ok": False, "reason": "The command failed"}

    def test_timeout(self, forced_binaries, monkeypatch):
        def boom(*a, **k):
            raise subprocess.TimeoutExpired(cmd="nmcli", timeout=2)
        monkeypatch.setattr(subprocess, "run", boom)
        assert system_net.set_wifi_radio(True)["reason"] == "Timed out"

    def test_oserror_does_not_escape(self, forced_binaries, monkeypatch):
        def boom(*a, **k):
            raise OSError("no such file")
        monkeypatch.setattr(subprocess, "run", boom)
        got = system_net.set_wifi_radio(True)
        assert got["ok"] is False
        assert got["reason"] == "Could not run the command"
