"""What machine the dash is running on, read-only.

The owner asked for an About page "like an Android, how they have
the phone information settings". This is the half of it the Pi
knows: the build's own version and date come from the bundle, baked
in at compile time, because a folder of static files has no git
history beside it to ask.

Everything here is read, never set. Nothing shells out to a
privileged command, nothing needs a sudoers entry, and every field
degrades to None rather than raising - an About page that cannot
load is worse than one with a blank line, especially when the reason
someone opened it is that something else is already wrong.

The backend's PATH is the venv only, so any binary is named by its
absolute path. That has bitten this project before.
"""

from __future__ import annotations

import json
import os
import platform
import shutil
import subprocess
import time
from typing import Any, Dict, Optional

IP_BIN = "/usr/sbin/ip"
PROC_UPTIME = "/proc/uptime"
MODEL_PATHS = (
    "/proc/device-tree/model",
    "/sys/firmware/devicetree/base/model",
)
OS_RELEASE = "/etc/os-release"


def _read_text(path: str) -> Optional[str]:
    """A file's contents, or None. Never raises."""
    try:
        with open(path, "rb") as fh:
            # Device-tree strings are NUL-terminated.
            return fh.read().decode("utf-8", "replace").replace("\x00", "").strip()
    except OSError:
        return None


def board_model() -> Optional[str]:
    """'Raspberry Pi 5 Model B Rev 1.0', or None off a Pi."""
    for path in MODEL_PATHS:
        got = _read_text(path)
        if got:
            return got
    return None


def os_name() -> Optional[str]:
    """The PRETTY_NAME from os-release.

    Parsed rather than shelled out to, because lsb_release is not
    installed on Raspberry Pi OS Lite - which is what this runs on,
    deliberately.
    """
    text = _read_text(OS_RELEASE)
    if not text:
        return None
    for line in text.splitlines():
        if line.startswith("PRETTY_NAME="):
            return line.split("=", 1)[1].strip().strip('"')
    return None


def uptime_seconds() -> Optional[float]:
    text = _read_text(PROC_UPTIME)
    if not text:
        return None
    try:
        return float(text.split()[0])
    except (ValueError, IndexError):
        return None


def can_state(interface: str = "can0") -> Dict[str, Any]:
    """Whether the CAN interface exists and is up.

    Named by absolute path: the backend's PATH is the venv only, so a
    bare `ip` is not found. Reported as present=False rather than an
    error when the HAT is unplugged, because that is a normal state on
    the bench and not a fault to shout about.
    """
    out: Dict[str, Any] = {"interface": interface, "present": False, "up": None, "bitrate": None}
    if not os.path.exists(IP_BIN):
        return out
    try:
        res = subprocess.run(
            [IP_BIN, "-details", "link", "show", interface],
            capture_output=True, text=True, timeout=2.0, check=False,
        )
    except (OSError, subprocess.SubprocessError):
        return out
    if res.returncode != 0:
        return out
    text = res.stdout
    out["present"] = True
    out["up"] = "state UP" in text or "<NOARP,UP" in text or ",UP," in text
    # `ip -details` prints "bitrate 500000" inside the can line.
    parts = text.replace("\n", " ").split()
    for i, token in enumerate(parts):
        if token == "bitrate" and i + 1 < len(parts):
            try:
                out["bitrate"] = int(parts[i + 1])
            except ValueError:
                pass
            break
    return out


def disk_free(path: str = "/") -> Optional[Dict[str, int]]:
    try:
        usage = shutil.disk_usage(path)
    except OSError:
        return None
    return {"total": usage.total, "free": usage.free}


def about(source_status: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    """Everything the About page asks the Pi for.

    `source_status` is passed in rather than imported, so this module
    stays free of the signal loop and can be read on its own.
    """
    return {
        "board": board_model(),
        "os": os_name(),
        "kernel": platform.release(),
        "arch": platform.machine(),
        "python": platform.python_version(),
        "hostname": platform.node(),
        "uptime_seconds": uptime_seconds(),
        "disk": disk_free(),
        "can": can_state(),
        "source": source_status,
        "server_time": time.time(),
    }


# ---------------------------------------------------------------- #
# Checking whether a newer build exists.
# ---------------------------------------------------------------- #

#: Where to ask. The repository is this project's own, and the branch
#: is the one the dash is built from - the owner merges straight to
#: Version-3 and pulls that onto the Pi.
UPDATE_REPO = "Allieviate/DigitalDash"
UPDATE_BRANCH = "Version-3"

#: Short, because this runs on a car that may be on a phone hotspot
#: or nothing at all. A settings page that hangs for thirty seconds
#: on a dead network is worse than one that says it could not reach
#: GitHub.
UPDATE_TIMEOUT_S = 6.0


def check_for_update(current_commit: Optional[str], *, opener=None) -> Dict[str, Any]:
    """Is there a newer commit on the branch this dash is built from?

    Read-only in every sense: it asks GitHub for the head commit and
    compares, and it neither pulls nor writes anything. Applying an
    update is a separate decision and is not made here - a dashboard
    that can rewrite itself unattended on a car is not a feature
    anybody asked for.

    Returns a dict with ``ok`` plus, when ok, ``behind`` and the head
    commit. On any failure ``ok`` is False and ``reason`` is a fixed
    phrase - never the raw exception, which can carry a proxy URL or
    a token from the environment.
    """
    if opener is None:  # pragma: no cover - exercised via the injected opener
        from urllib.request import urlopen

        opener = urlopen

    url = (
        f"https://api.github.com/repos/{UPDATE_REPO}"
        f"/commits/{UPDATE_BRANCH}"
    )

    try:
        with opener(url, timeout=UPDATE_TIMEOUT_S) as response:
            payload = json.loads(response.read().decode("utf-8"))
    except Exception:
        # Deliberately not reporting the exception. urllib puts the
        # full URL in its errors, and on this machine that can be a
        # proxy address; nothing here is worth leaking onto a screen
        # in a car park.
        return {"ok": False, "reason": "Could not reach GitHub"}

    head = payload.get("sha")
    if not isinstance(head, str) or not head:
        return {"ok": False, "reason": "GitHub gave an answer we could not read"}

    committed_at = None
    commit = payload.get("commit")
    if isinstance(commit, dict):
        committer = commit.get("committer")
        if isinstance(committer, dict):
            committed_at = committer.get("date")

    # An unknown local commit is not "up to date". A build that cannot
    # name itself cannot be compared against anything, and saying
    # "you are current" on no evidence is the one answer that could
    # stop someone pulling a fix they need.
    if not current_commit or current_commit == "unknown":
        return {
            "ok": True,
            "behind": None,
            "head": head[:7],
            "head_committed_at": committed_at,
            "reason": "This build does not record which commit it came from",
        }

    return {
        "ok": True,
        "behind": not head.startswith(current_commit),
        "head": head[:7],
        "head_committed_at": committed_at,
    }
