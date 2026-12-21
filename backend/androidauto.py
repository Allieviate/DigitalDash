"""Start and stop Android Auto from the dash.

The dash runs as the login user and systemd units need root, so this
shells out to sudo. That is a privilege the dashboard did not have
before, and it is kept as small as it can be:

  - the command is a fixed list, never a shell string, and nothing
    from a request ever reaches it
  - only the three units below can be named, by a lookup rather than
    by interpolation
  - the sudoers drop-in that install_openauto.sh writes permits
    exactly `systemctl start|stop` on those two units and nothing else

So the worst a bug here can do is start or stop Android Auto.

WHY THERE ARE TWO UNITS

frank-openauto.service is the driving one, started by udev when a
phone is plugged in, showing a badge and nothing else.

frank-openauto-setup.service is the same window started with --setup,
which makes autoapp's own Settings, Wireless, Exit and Toggle cursor
buttons visible. Those are Qt dialogs living inside autoapp's process;
they cannot be rebuilt in a browser without reimplementing its config
editor and its Bluetooth pairing. So the dash summons the window that
already has them rather than pretending to replace it.
"""

from __future__ import annotations

import os
import shutil
import subprocess
import time
from typing import Any, Dict

RUNNING_UNIT = "frank-openauto.service"
SETUP_UNIT = "frank-openauto-setup.service"

# Lookup, not interpolation. A request names an action; it never names
# a unit, and nothing a request carries is ever part of a command.
_ACTIONS = {
    "stop":  ("stop", RUNNING_UNIT),
    "setup": ("start", SETUP_UNIT),
    "close": ("stop", SETUP_UNIT),
}

TIMEOUT_SECONDS = 10

# Absolute, and deliberately not found through PATH.
#
# frank-backend.service pins the backend's PATH to the venv:
#
#   Environment="PATH=<project>/backend/venv/bin"
#
# so there is no /usr/bin in it and shutil.which("systemctl") comes
# back None. The first version of this module asked PATH, concluded
# systemctl did not exist, and reported Android Auto as not installed
# on a Pi where it was installed and running.
#
# /usr/bin/systemctl is tried first rather than last because that is
# the exact path the sudoers drop-in names. Resolving to /bin/systemctl
# instead - a symlink to the same binary on Debian - would not match
# the rule, and every privileged call would be refused for a reason
# nothing on screen could explain.
_SYSTEMCTL_CANDIDATES = ("/usr/bin/systemctl", "/bin/systemctl")


def _find_systemctl() -> str:
    for path in _SYSTEMCTL_CANDIDATES:
        if os.path.isfile(path) and os.access(path, os.X_OK):
            return path
    return shutil.which("systemctl") or ""


SYSTEMCTL = _find_systemctl()


def _systemctl(*args: str) -> subprocess.CompletedProcess:
    return subprocess.run(
        [SYSTEMCTL, *args],
        capture_output=True, text=True, timeout=TIMEOUT_SECONDS,
    )


def _sudo_systemctl(verb: str, unit: str) -> subprocess.CompletedProcess:
    # -n: never prompt. If the sudoers drop-in is missing we want an
    # immediate failure with a readable message, not a backend worker
    # blocked on a password prompt nobody can answer.
    #
    # sudo is named absolutely for the same PATH reason as systemctl.
    sudo = "/usr/bin/sudo" if os.path.isfile("/usr/bin/sudo") else (shutil.which("sudo") or "sudo")
    return subprocess.run(
        [sudo, "-n", SYSTEMCTL, verb, unit],
        capture_output=True, text=True, timeout=TIMEOUT_SECONDS,
    )


def available() -> bool:
    """Is this even an installed Android Auto setup?"""
    return bool(SYSTEMCTL)


def _active(unit: str) -> bool:
    try:
        return _systemctl("is-active", "--quiet", unit).returncode == 0
    except (subprocess.SubprocessError, OSError):
        return False


def status() -> Dict[str, Any]:
    if not available():
        return {"installed": False, "running": False, "options_open": False}
    try:
        # The returncode is useless here: `systemctl list-unit-files
        # some-unit-that-does-not-exist.service` exits 0 and prints
        # "0 unit files listed." So this used to report installed=True
        # on a machine with no Android Auto on it at all.
        #
        # --no-legend drops the header, leaving output that is empty
        # when the unit is absent and a line when it is present.
        #
        # list-unit-files is also the right call rather than
        # `systemctl show -p LoadState`, which needs a live systemd
        # bus. This one reads from disk, so it still answers in a
        # container or an image build.
        listed = _systemctl("list-unit-files", "--no-legend", RUNNING_UNIT)
        enabled = bool((listed.stdout or "").strip())
    except (subprocess.SubprocessError, OSError):
        enabled = False
    return {
        "installed": enabled,
        "running": _active(RUNNING_UNIT),
        "options_open": _active(SETUP_UNIT),
    }


# ---------------------------------------------------------------- #
# Screen handoff
#
# The dash is a browser window that autoapp covers and uncovers. It is
# never hidden, so there is no visibility event to listen for, and it
# has no way of its own to know the moment it is about to lose the
# screen or has just got it back. Without that it cannot fade, and the
# driver gets a hard cut from Google Maps to a lit instrument cluster.
#
# status() above cannot answer at the rate a fade needs: it spawns
# three systemctl processes per call, and polling that several times a
# second on a Pi that also has to hold 60fps is not a trade worth
# making.
#
# So openauto-launcher, which brackets autoapp's life exactly, writes
# one word to a file, and this reads it. A stat and a short read, which
# is cheap enough to poll four times a second.
#
# This is a timing hint and nothing more. The file lives in a world-
# writable directory, so the dash treats it as a cue to start a fade,
# never as authority to stay dark - status() remains the slow truth,
# and the overlay has a hard timeout of its own. The worst a bogus
# value can do is dim the cluster for a moment.
HANDOFF_FILE = os.environ.get("FRANK_OPENAUTO_STATE",
                              "/tmp/frank-openauto.state")

# "background" is autoapp alive but not on screen: the phone pressed
# Exit in Android Auto, handed the screen back, and the launcher
# minimised the window. The session is still up - media and
# turn-by-turn keep arriving - so it is emphatically not "idle", and
# it is the one state in which the cluster is both visible and has a
# phone attached.
HANDOFF_STATES = ("idle", "starting", "running", "releasing", "background")

# States in which Android Auto is connected, whether or not it is the
# thing on screen.
CONNECTED_STATES = ("starting", "running", "background")

# A launcher that was killed outright cannot write "idle" on its way
# out. Without an expiry the dash would take a stale "running" as a
# reason to sit black, so anything older than this reads as idle.
HANDOFF_MAX_AGE_SECONDS = 30.0


# Where the dash asks for the screen back.
#
# Separate from the handoff file, which autoapp writes and the
# launcher reads. One writer per file: two processes editing the same
# one would race, and the loser would be a cluster stuck behind a
# black overlay or an Android Auto window that never returns.
REQUEST_FILE = os.environ.get("FRANK_OPENAUTO_REQUEST",
                              "/tmp/frank-openauto.request")


def request_screen() -> Dict[str, Any]:
    """Ask for Android Auto to be brought back.

    Only records the wish. The launcher knows autoapp's pid and
    signals it; autoapp announces the focus change to the phone, which
    starts sending frames again. Showing the window without that gives
    a frozen one.
    """
    try:
        with open(REQUEST_FILE, "w", encoding="utf-8") as fh:
            fh.write("projecting")
        return {"status": "ok"}
    except OSError as exc:
        return {"status": "error", "detail": str(exc)}


def handoff(now: float | None = None) -> Dict[str, Any]:
    """Where autoapp is in taking or giving back the screen."""
    now = time.time() if now is None else now
    try:
        stat = os.stat(HANDOFF_FILE)
        with open(HANDOFF_FILE, "r", encoding="utf-8", errors="replace") as fh:
            word = fh.read(32).strip().lower()
    except (OSError, ValueError):
        return {"state": "idle", "age_seconds": None}

    age = max(0.0, now - stat.st_mtime)
    if word not in HANDOFF_STATES or age > HANDOFF_MAX_AGE_SECONDS:
        return {"state": "idle", "age_seconds": round(age, 2)}
    return {"state": word, "age_seconds": round(age, 2)}


def act(action: str) -> Dict[str, Any]:
    """Run one of the three permitted actions."""
    if action not in _ACTIONS:
        return {"ok": False, "error": "unknown action"}
    if not available():
        return {"ok": False, "error": "systemctl not available"}

    verb, unit = _ACTIONS[action]
    try:
        result = _sudo_systemctl(verb, unit)
    except subprocess.TimeoutExpired:
        return {"ok": False, "error": "systemctl timed out"}
    except OSError as exc:
        return {"ok": False, "error": str(exc)}

    if result.returncode != 0:
        detail = (result.stderr or result.stdout or "").strip()
        # The most likely failure by far, and the least obvious from
        # the raw message.
        if "password" in detail.lower() or "sudo:" in detail.lower():
            detail = ("the dash is not permitted to run systemctl - "
                      "the sudoers drop-in from install_openauto.sh is missing")
        return {"ok": False, "error": detail[:300] or "systemctl failed"}

    return {"ok": True, **status()}
