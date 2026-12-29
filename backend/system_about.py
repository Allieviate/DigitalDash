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
