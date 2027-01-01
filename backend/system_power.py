"""Restarting the dash, parked only.

The Reboot button in the settings page did nothing. `handleReboot`
set a flag, cleared it three seconds later, and never called
anything - a control that claims to act and does not, which is the
same class of dishonesty as a gauge reading a default.

The owner chose to keep it and make it work rather than remove it.

THREE GATES, and the middle one is the interesting one:

  loopback   Same as every other /system POST. The backend answers on
             the LAN because that is how the panel reaches it, so
             without this anything on the network could reboot a car's
             dash.

  parked     The owner's standing rule, already cited elsewhere in
             this codebase: anything that turns off, restarts or
             resets the dash is parked-only.

  sudoers    One fixed command line, no wildcard. Absent, the button
             reports that it is not permitted rather than appearing
             to work.

WHAT "PARKED" MEANS WHEN THE SPEED IS UNKNOWN

Easy at 0 mph, easy at 40. The case that decides the design is a
speed reading that is not there: no ECU on a bench, or a KPro that
dropped out mid-drive.

Refusing on unknown makes the button dead on a bench, where it most
needs testing. Allowing on unknown lets an ABSENT SIGNAL ACT AS
PERMISSION - a dropped CAN link would silently unlock a reboot at
speed, and that is the failure this project refuses everywhere else.

So neither. Unknown speed requires the caller to say so explicitly,
which puts the decision in front of whoever is there rather than
resolving it silently in either direction. A known non-zero speed is
refused outright and no confirmation overrides it.
"""

from __future__ import annotations

import os
import shutil
import subprocess
from typing import Optional

# Below this, the car is stopped rather than creeping. A strict == 0
# would refuse on sensor noise while stationary, which reads to the
# driver as the button being broken again.
PARKED_MPH = 1.0


def _systemctl() -> str:
    """Named absolutely: the backend's PATH is the venv only."""
    if os.path.isfile("/usr/bin/systemctl"):
        return "/usr/bin/systemctl"
    return shutil.which("systemctl") or "/usr/bin/systemctl"


def _sudo() -> str:
    if os.path.isfile("/usr/bin/sudo"):
        return "/usr/bin/sudo"
    return shutil.which("sudo") or "sudo"


def check_parked(speed_mph: Optional[float], fresh: bool,
                 confirmed: bool = False) -> dict:
    """Decide whether a restart may go ahead.

    speed_mph None, or a stale reading, means unknown - see the module
    docstring. Returns {"ok": bool, "reason": str|None,
    "needs_confirm": bool}.
    """
    known = speed_mph is not None and fresh
    if known and speed_mph >= PARKED_MPH:
        return {
            "ok": False,
            "reason": f"Not while moving ({speed_mph:.0f} mph)",
            "needs_confirm": False,
        }
    if known:
        return {"ok": True, "reason": None, "needs_confirm": False}
    # Unknown. Do not decide it silently in either direction.
    if confirmed:
        return {"ok": True, "reason": None, "needs_confirm": False}
    return {
        "ok": False,
        "reason": "Speed unknown - confirm the car is parked",
        "needs_confirm": True,
    }


def reboot() -> dict:
    """Ask systemd to restart the machine.

    Never checks anything itself: the caller has already applied the
    gates, and a function that re-derives its own permission is a
    second place for the rule to drift.
    """
    try:
        proc = subprocess.run(
            [_sudo(), "-n", _systemctl(), "reboot"],
            capture_output=True, text=True, timeout=10,
        )
    except (subprocess.TimeoutExpired, OSError):
        return {"ok": False, "reason": "Could not reach systemctl"}

    if proc.returncode == 0:
        return {"ok": True, "reason": None}

    stderr = (proc.stderr or "").lower()
    # sudo exits 1 with a message when no rule matches. Say which
    # thing is missing rather than printing raw sudo output at a
    # driver, and never echo stderr - it can carry the full command.
    if "password" in stderr or "not allowed" in stderr or "sudoers" in stderr:
        return {"ok": False, "reason": "Not permitted - reboot rule not installed"}
    return {"ok": False, "reason": "Reboot failed"}
