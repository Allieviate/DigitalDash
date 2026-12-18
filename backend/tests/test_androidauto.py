"""Android Auto control, and mostly: that a request can never name a
command.

This module is the one place the dashboard is allowed to run anything
as root, so the tests that matter are the ones about what cannot get
through rather than the ones about the happy path.
"""

import subprocess
import pytest

import androidauto
from androidauto import RUNNING_UNIT, SETUP_UNIT


class Recorder:
    """Stands in for subprocess.run and remembers the argv it saw."""

    def __init__(self, returncode=0, stderr=""):
        self.calls = []
        self.returncode = returncode
        self.stderr = stderr

    def __call__(self, argv, **kwargs):
        self.calls.append(argv)
        assert isinstance(argv, list), "must never be a shell string"
        return subprocess.CompletedProcess(argv, self.returncode, "", self.stderr)


def verbs(rec):
    """argv with the absolute binary paths reduced to basenames, so
    the assertions read as commands rather than as filesystem trivia."""
    import os
    return [[os.path.basename(a) if a.startswith("/") else a for a in c]
            for c in rec.calls]


def sudo_calls(rec):
    """Only the calls that actually ask for privilege, with absolute
    binary paths shortened to basenames."""
    import os
    out = []
    for c in rec.calls:
        if c and os.path.basename(c[0]) == "sudo":
            out.append([os.path.basename(a) if a.startswith("/") else a for a in c])
    return out


@pytest.fixture
def run(monkeypatch):
    rec = Recorder()
    monkeypatch.setattr(androidauto.subprocess, "run", rec)
    monkeypatch.setattr(androidauto.shutil, "which", lambda _: "/usr/bin/systemctl")
    return rec


class TestNothingFromARequestReachesACommand:
    def test_only_three_actions_exist(self, run):
        assert set(androidauto._ACTIONS) == {"stop", "setup", "close"}

    @pytest.mark.parametrize("action", [
        "start; rm -rf /",
        "stop frank-openauto; reboot",
        "../../../bin/sh",
        "poweroff",
        "",
        "STOP",
    ])
    def test_anything_else_is_refused_without_running_a_thing(self, run, action):
        result = androidauto.act(action)
        assert result["ok"] is False
        assert run.calls == [], "a refused action must not run anything at all"

    def test_a_unit_name_is_never_built_from_input(self, run):
        androidauto.act("stop")
        assert sudo_calls(run) == [["sudo", "-n", "systemctl", "stop", RUNNING_UNIT]]

    def test_setup_and_close_touch_only_the_setup_unit(self, run):
        # A successful act() reports fresh status afterwards, so the
        # recorder holds unprivileged is-active calls in between.
        # Filtering for the sudo ones is the point of the test.
        androidauto.act("setup")
        androidauto.act("close")
        assert sudo_calls(run) == [
            ["sudo", "-n", "systemctl", "start", SETUP_UNIT],
            ["sudo", "-n", "systemctl", "stop", SETUP_UNIT],
        ]

    def test_sudo_never_prompts(self, run):
        androidauto.act("stop")
        assert "-n" in run.calls[0], "a password prompt would hang a worker"


class TestFailures:
    def test_a_missing_sudoers_rule_explains_itself(self, monkeypatch):
        rec = Recorder(returncode=1, stderr="sudo: a password is required")
        monkeypatch.setattr(androidauto.subprocess, "run", rec)
        monkeypatch.setattr(androidauto.shutil, "which", lambda _: "/usr/bin/systemctl")
        result = androidauto.act("stop")
        assert result["ok"] is False
        assert "sudoers" in result["error"]

    def test_a_timeout_is_an_error_not_a_crash(self, monkeypatch):
        def boom(*a, **k):
            raise subprocess.TimeoutExpired("systemctl", 10)
        monkeypatch.setattr(androidauto.subprocess, "run", boom)
        monkeypatch.setattr(androidauto.shutil, "which", lambda _: "/usr/bin/systemctl")
        assert androidauto.act("stop") == {"ok": False, "error": "systemctl timed out"}

    def test_no_systemctl_at_all(self, monkeypatch):
        monkeypatch.setattr(androidauto.shutil, "which", lambda _: None)
        assert androidauto.act("stop")["ok"] is False
        assert androidauto.status() == {
            "installed": False, "running": False, "options_open": False}

    def test_stderr_is_length_capped(self, monkeypatch):
        rec = Recorder(returncode=1, stderr="x" * 5000)
        monkeypatch.setattr(androidauto.subprocess, "run", rec)
        monkeypatch.setattr(androidauto.shutil, "which", lambda _: "/usr/bin/systemctl")
        assert len(androidauto.act("stop")["error"]) <= 300


class TestStatus:
    def test_reports_both_windows_separately(self, monkeypatch):
        # The driving window and the options window are different
        # units, and the page needs to tell them apart.
        seen = []

        def fake(argv, **kwargs):
            seen.append(argv)
            if "is-active" in argv:
                rc = 0 if argv[-1] == SETUP_UNIT else 3
                return subprocess.CompletedProcess(argv, rc, "", "")
            return subprocess.CompletedProcess(argv, 0, "", "")

        monkeypatch.setattr(androidauto.subprocess, "run", fake)
        monkeypatch.setattr(androidauto.shutil, "which", lambda _: "/usr/bin/systemctl")
        s = androidauto.status()
        assert s["running"] is False
        assert s["options_open"] is True

    def test_status_never_needs_sudo(self, run):
        import os
        androidauto.status()
        assert all(os.path.basename(argv[0]) != "sudo" for argv in run.calls)


class TestInstalledDetection:
    """`systemctl list-unit-files missing.service` exits 0.

    So a returncode check reported installed=True on a machine with no
    Android Auto on it at all. The output is what carries the answer.
    """

    def _status_with(self, monkeypatch, stdout):
        def fake(argv, **kwargs):
            if "list-unit-files" in argv:
                return subprocess.CompletedProcess(argv, 0, stdout, "")
            return subprocess.CompletedProcess(argv, 3, "", "")
        monkeypatch.setattr(androidauto.subprocess, "run", fake)
        monkeypatch.setattr(androidauto.shutil, "which", lambda _: "/usr/bin/systemctl")
        return androidauto.status()

    def test_absent_unit_reports_not_installed(self, monkeypatch):
        # What systemd actually prints for a unit it does not have,
        # with --no-legend: nothing, and exit 0.
        assert self._status_with(monkeypatch, "")["installed"] is False

    def test_whitespace_only_is_still_absent(self, monkeypatch):
        assert self._status_with(monkeypatch, "  \n")["installed"] is False

    def test_present_unit_reports_installed(self, monkeypatch):
        listed = "frank-openauto.service disabled enabled\n"
        assert self._status_with(monkeypatch, listed)["installed"] is True

    def test_the_legend_is_suppressed(self, monkeypatch):
        # Without --no-legend the header alone is non-empty output,
        # which would read as "installed" for every unit on earth.
        seen = []

        def fake(argv, **kwargs):
            seen.append(argv)
            return subprocess.CompletedProcess(argv, 0, "", "")
        monkeypatch.setattr(androidauto.subprocess, "run", fake)
        monkeypatch.setattr(androidauto.shutil, "which", lambda _: "/usr/bin/systemctl")
        androidauto.status()
        listing = [c for c in seen if "list-unit-files" in c]
        assert listing and "--no-legend" in listing[0]


class TestItDoesNotTrustPATH:
    """frank-backend.service pins PATH to the venv, with no /usr/bin.

    Looking systemctl up through PATH therefore found nothing, and the
    page reported Android Auto as not installed on a Pi where it was
    installed and running.
    """

    def test_systemctl_is_an_absolute_path(self):
        assert androidauto.SYSTEMCTL.startswith("/"), \
            "a bare name would be resolved through PATH"

    def test_usr_bin_is_preferred_because_sudoers_names_it(self):
        # The drop-in permits /usr/bin/systemctl exactly. Resolving to
        # /bin/systemctl - the same binary by another name on Debian -
        # would fail the match and every privileged call would be
        # refused with nothing on screen to explain it.
        assert androidauto._SYSTEMCTL_CANDIDATES[0] == "/usr/bin/systemctl"

    def test_commands_use_the_resolved_path(self, run):
        androidauto.act("stop")
        privileged = [c for c in run.calls if c[0].endswith("sudo")]
        assert privileged and androidauto.SYSTEMCTL in privileged[0]

    def test_an_empty_resolution_reports_unavailable(self, monkeypatch):
        monkeypatch.setattr(androidauto, "SYSTEMCTL", "")
        assert androidauto.available() is False
        assert androidauto.act("stop")["ok"] is False
