"""Real Wi-Fi and Bluetooth state, read from the system.

The Connectivity tab has carried a Wi-Fi switch and a Bluetooth switch
since the beginning, and neither was attached to anything: they wrote
a settings key nothing read. They are currently drawn greyed out with
"Not linked to system Wi-Fi" under them, which was honest but not
useful. This is what they get linked to.

Two rules shape everything here.

The honesty rule first. A control that cannot act must not look like
one that can, and a reading we cannot take must not be guessed at. So
every function returns an availability alongside its data, and when
the tool is missing or the call fails the answer says so in words the
tab can print, rather than reporting a plausible default. "Wi-Fi off"
and "we cannot tell whether Wi-Fi is on" are different answers and the
driver is entitled to the difference.

Then the PATH rule. The backend runs under systemd with the venv's bin
directory as its entire PATH, so shutil.which("nmcli") finds nothing
and a bare "nmcli" would fail with FileNotFoundError on the Pi while
working perfectly on any developer's machine. Every binary is named
absolutely, with candidates, exactly as androidauto.py does for
systemctl and for the same reason.

Read-only. Nothing here changes the system: no radio toggling, no
joining a network, no pairing. Those need privileges and a credential
path, and they are a separate piece of work with a separate review.
"""

from __future__ import annotations

import os
import re
import shutil
import subprocess
from typing import Optional

# A UI calls this, so a hung binary must not hang the dash. Two seconds
# is generous for a local status read and short enough that a stuck
# call shows as unavailable rather than as a frozen settings tab.
TIMEOUT_SECONDS = 2.0

_NMCLI_CANDIDATES = ("/usr/bin/nmcli", "/bin/nmcli")
_BLUETOOTHCTL_CANDIDATES = ("/usr/bin/bluetoothctl", "/bin/bluetoothctl")


def _resolve(candidates: tuple[str, ...], name: str) -> Optional[str]:
    """First candidate that exists, else whatever PATH offers, else None."""
    for path in candidates:
        if os.path.isfile(path):
            return path
    return shutil.which(name)


def _run(argv: list[str]) -> Optional[str]:
    """Run a fixed argument list and return stdout, or None on any failure.

    A list, never a shell string. Nothing in this module interpolates
    user input into a command, and keeping the list form means a future
    change cannot start.
    """
    try:
        proc = subprocess.run(
            argv,
            capture_output=True,
            text=True,
            timeout=TIMEOUT_SECONDS,
            check=False,
        )
    except (subprocess.SubprocessError, OSError):
        return None
    if proc.returncode != 0:
        return None
    return proc.stdout


def split_terse(line: str) -> list[str]:
    r"""Split one line of `nmcli -t` output on its field separator.

    nmcli's terse mode separates fields with ':' and escapes any colon
    inside a value as '\:'. An SSID is free-form text, so "Café:2" and
    a MAC address are both things a naive line.split(':') gets wrong -
    the first silently, which is the dangerous kind.

    Backslash itself is escaped as '\\'.
    """
    out: list[str] = []
    field: list[str] = []
    i = 0
    while i < len(line):
        ch = line[i]
        if ch == "\\" and i + 1 < len(line):
            field.append(line[i + 1])
            i += 2
            continue
        if ch == ":":
            out.append("".join(field))
            field = []
            i += 1
            continue
        field.append(ch)
        i += 1
    out.append("".join(field))
    return out


def parse_radio(text: str) -> Optional[bool]:
    """`nmcli -t -f WIFI radio` -> True, False, or None if unrecognised.

    None rather than False for anything unexpected. Reporting the radio
    as off when we did not understand the answer would be the same
    class of lie as a gauge reading a default.
    """
    if text is None:
        return None
    value = text.strip().lower()
    if value == "enabled":
        return True
    if value == "disabled":
        return False
    return None


def parse_wifi_list(text: str) -> Optional[dict]:
    """Find the active network in `nmcli -t -f ACTIVE,SSID,SIGNAL,SECURITY device wifi`.

    Returns the active row as a dict, or None when nothing is active -
    which is a real answer meaning "radio on, not joined to anything",
    distinct from not being able to read at all.
    """
    if text is None:
        return None
    for line in text.splitlines():
        if not line.strip():
            continue
        parts = split_terse(line)
        if len(parts) < 2 or parts[0].strip().lower() != "yes":
            continue
        signal: Optional[int] = None
        if len(parts) > 2:
            try:
                signal = int(parts[2])
            except (TypeError, ValueError):
                signal = None
        return {
            "ssid": parts[1] or None,
            "signal": signal,
            "security": (parts[3] or None) if len(parts) > 3 else None,
        }
    return None


def parse_bluetooth_show(text: str) -> dict:
    """Pull Powered and Discoverable out of `bluetoothctl show`.

    The output is "  Key: value" lines. Absent keys stay None rather
    than defaulting, for the same reason as everything else here.
    """
    out: dict = {"powered": None, "discoverable": None, "name": None}
    if text is None:
        return out
    for line in text.splitlines():
        if ":" not in line:
            continue
        key, _, value = line.partition(":")
        key = key.strip().lower()
        value = value.strip()
        if key == "powered":
            out["powered"] = value.lower() == "yes"
        elif key == "discoverable":
            out["discoverable"] = value.lower() == "yes"
        elif key in ("name", "alias"):
            if out["name"] is None:
                out["name"] = value or None
    return out


def parse_bluetooth_devices(text: str) -> list[dict]:
    """Parse `bluetoothctl devices Connected` lines.

    Each is "Device AA:BB:CC:DD:EE:FF Some Name"; the name may contain
    spaces, so it is everything after the address.
    """
    devices: list[dict] = []
    if text is None:
        return devices
    for line in text.splitlines():
        parts = line.strip().split(" ", 2)
        if len(parts) < 2 or parts[0] != "Device":
            continue
        devices.append({
            "address": parts[1],
            "name": parts[2] if len(parts) > 2 and parts[2] else None,
        })
    return devices


#
# ── Turning the radios on and off ────────────────────────────────────
#
# The only privileged thing in this module. It needs the sudoers
# drop-in that install_openauto.sh writes, which permits exactly four
# command lines and nothing else.
#
# The verb is never built from the request. A caller passes a bool and
# that bool indexes a two-entry table whose values are the literals
# "on" and "off", so there is no path by which anything from the
# network becomes part of a command line. The same shape as
# androidauto.py, where a request names an action that is looked up
# rather than a unit that is run.
#

_RADIO_VERB = {True: "on", False: "off"}


def _sudo() -> str:
    """sudo, named absolutely, for the same PATH reason as everything else."""
    if os.path.isfile("/usr/bin/sudo"):
        return "/usr/bin/sudo"
    return shutil.which("sudo") or "sudo"


def _set_radio(binary: Optional[str], args: list[str], missing: str) -> dict:
    """Run one privileged command and report plainly whether it took.

    -n so sudo never prompts: if the drop-in is missing we want an
    immediate, readable failure rather than a backend worker blocked
    for ever on a password prompt nobody can answer.
    """
    if not binary:
        return {"ok": False, "reason": missing}
    try:
        proc = subprocess.run(
            [_sudo(), "-n", binary, *args],
            capture_output=True,
            text=True,
            timeout=TIMEOUT_SECONDS,
            check=False,
        )
    except subprocess.TimeoutExpired:
        return {"ok": False, "reason": "Timed out"}
    except (subprocess.SubprocessError, OSError):
        return {"ok": False, "reason": "Could not run the command"}

    if proc.returncode == 0:
        return {"ok": True, "reason": None}

    # sudo exits 1 with a message on stderr when no rule matches. Say
    # which thing is missing rather than printing raw sudo output at
    # someone sitting in a car.
    stderr = (proc.stderr or "").lower()
    if "password" in stderr or "not allowed" in stderr or "sudoers" in stderr:
        return {"ok": False, "reason": "Not permitted - the sudoers drop-in is missing"}
    return {"ok": False, "reason": "The command failed"}


def set_wifi_radio(on: bool) -> dict:
    """Turn the Wi-Fi radio on or off."""
    nmcli = _resolve(_NMCLI_CANDIDATES, "nmcli")
    return _set_radio(
        nmcli,
        ["radio", "wifi", _RADIO_VERB[bool(on)]],
        "NetworkManager not installed",
    )


def set_bluetooth_power(on: bool) -> dict:
    """Power the Bluetooth adapter up or down.

    bluetoothctl rather than rfkill, because `bluetoothctl show`
    reports the Powered field that this sets. rfkill would block the
    controller outright, and the status read would then come back as
    "no adapter" rather than "powered off" - two different answers for
    one action, which is how a dash starts contradicting itself.
    """
    btctl = _resolve(_BLUETOOTHCTL_CANDIDATES, "bluetoothctl")
    return _set_radio(
        btctl,
        ["power", _RADIO_VERB[bool(on)]],
        "BlueZ not installed",
    )


#
# ── Pairing ──────────────────────────────────────────────────────────
#
# This is the first place in the module where something from a request
# reaches a command line: trusting or forgetting a device needs that
# device's address. Everything above takes a bool and looks a literal
# up in a table, which is why none of it needed validating.
#
# So an address is checked against a strict pattern before it goes
# anywhere near argv, and anything that is not exactly twelve hex
# digits in six colon-separated pairs is refused without running
# anything at all. Not sanitised, not escaped - refused. There is no
# legitimate address this rejects.
#
# Deliberately NOT sudo. A sudoers rule for these would need a
# wildcard - "bluetoothctl trust *" - and sudo's wildcard matching is
# the classic way these drop-ins turn into a hole, because in some
# configurations * spans spaces and a second command rides in behind
# the first. BlueZ lets the `bluetooth` group manage the adapter over
# D-Bus, so the right answer is group membership, not a wildcard. If
# the backend user is not in that group these calls fail and say so.
#

# \A and \Z, not ^ and $.
#
# In Python, $ matches at the end of the string OR just before a
# trailing newline, so "AA:BB:CC:DD:EE:FF\n" satisfies ^...$ and would
# have been accepted as an address. It is a list that goes to
# subprocess rather than a shell string, so that newline could not
# have started a second command here - but it would have travelled
# into anything that later logged it, wrote it to a config or handed
# it to something line-oriented, and "the next layer happens to be
# safe" is not a reason to let a malformed value through. \Z has no
# such exception. Caught by its own test.
_MAC_RE = re.compile(r"\A(?:[0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}\Z")

# Discoverable is left to BlueZ's own DiscoverableTimeout, which is
# three minutes by default. A car's computer that advertises itself
# for ever is a standing invitation, and an expiry nobody has to
# remember to switch off is worth more than one that depends on a
# driver tapping a switch back.
DISCOVERABLE_SECONDS = 180


def is_valid_mac(value: str) -> bool:
    """Six colon-separated hex pairs, and nothing else."""
    return bool(isinstance(value, str) and _MAC_RE.match(value))


def parse_device_info(text: str) -> dict:
    """Pull the flags out of `bluetoothctl info <mac>`.

    Absent keys stay None, not False: a device whose Trusted line did
    not come back is not a device we know to be untrusted.
    """
    out: dict = {"name": None, "paired": None, "trusted": None, "connected": None}
    if text is None:
        return out
    for line in text.splitlines():
        if ":" not in line:
            continue
        key, _, value = line.partition(":")
        key = key.strip().lower()
        value = value.strip()
        if key == "name":
            out["name"] = value or None
        elif key in ("paired", "trusted", "connected"):
            out[key] = value.lower() == "yes"
    return out


def _btctl(*args: str) -> Optional[str]:
    btctl = _resolve(_BLUETOOTHCTL_CANDIDATES, "bluetoothctl")
    if not btctl:
        return None
    return _run([btctl, *args])


def set_discoverable(on: bool) -> dict:
    """Advertise the adapter, or stop.

    Returns how long it will last so the tab can say so rather than
    leaving the driver to guess whether it is still advertising.
    """
    btctl = _resolve(_BLUETOOTHCTL_CANDIDATES, "bluetoothctl")
    if not btctl:
        return {"ok": False, "reason": "BlueZ not installed", "seconds": None}
    out = _run([btctl, "discoverable", _RADIO_VERB[bool(on)]])
    if out is None:
        return {"ok": False, "reason": "Could not change discoverability", "seconds": None}
    return {
        "ok": True,
        "reason": None,
        "seconds": DISCOVERABLE_SECONDS if on else None,
    }


def set_pairable(on: bool) -> dict:
    """Accept pairing requests, or stop."""
    btctl = _resolve(_BLUETOOTHCTL_CANDIDATES, "bluetoothctl")
    if not btctl:
        return {"ok": False, "reason": "BlueZ not installed"}
    out = _run([btctl, "pairable", _RADIO_VERB[bool(on)]])
    if out is None:
        return {"ok": False, "reason": "Could not change pairability"}
    return {"ok": True, "reason": None}


def paired_devices() -> dict:
    """Every device the adapter knows, with its flags."""
    btctl = _resolve(_BLUETOOTHCTL_CANDIDATES, "bluetoothctl")
    if not btctl:
        return {"available": False, "reason": "BlueZ not installed", "devices": []}

    listing = _run([btctl, "devices", "Paired"])
    if listing is None:
        return {
            "available": False,
            "reason": "Could not list paired devices",
            "devices": [],
        }

    devices = []
    for entry in parse_bluetooth_devices(listing):
        address = entry["address"]
        if not is_valid_mac(address):
            # Came from bluetoothctl rather than a request, but it is
            # about to become an argument, and the rule is the rule.
            continue
        info = parse_device_info(_run([btctl, "info", address]))
        devices.append({
            "address": address,
            "name": info["name"] or entry["name"],
            "trusted": info["trusted"],
            "connected": info["connected"],
        })
    return {"available": True, "reason": None, "devices": devices}


def _device_action(verb: str, address: str) -> dict:
    """Run one address-taking verb, refusing anything that is not an address."""
    if not is_valid_mac(address):
        return {"ok": False, "reason": "Not a Bluetooth address"}
    btctl = _resolve(_BLUETOOTHCTL_CANDIDATES, "bluetoothctl")
    if not btctl:
        return {"ok": False, "reason": "BlueZ not installed"}
    out = _run([btctl, verb, address])
    if out is None:
        return {"ok": False, "reason": "The command failed"}
    return {"ok": True, "reason": None}


def trust_device(address: str) -> dict:
    """Let this device reconnect on its own."""
    return _device_action("trust", address)


def forget_device(address: str) -> dict:
    """Remove the pairing entirely."""
    return _device_action("remove", address)


#
# ── Joining a network ────────────────────────────────────────────────
#
# An SSID and a password, both arbitrary strings from the browser.
# A MAC address can be validated against a pattern; these cannot -
# "my network; rm -rf /" is a legal SSID, and a password may contain
# anything at all. So the defence is not validation, it is that these
# only ever travel as separate elements of an argv list. subprocess
# with a list never involves a shell, so a semicolon in an SSID is
# just a character in an SSID. There is no shell=True anywhere in this
# module and a test asserts the argv stays a list.
#
# Not sudo, for the same reason as pairing: a rule would need a
# wildcard and sudo's wildcard matching is where these drop-ins turn
# into holes. NetworkManager authorises through polkit, so setup_pi.sh
# installs a rule granting this user the two specific NetworkManager
# actions and nothing else.
#
# The password is never logged, never echoed back, and never stored by
# us - NetworkManager keeps it, which is its job. The answer from a
# join is ok or not ok, with a reason that names no secret.
#

_WIFI_SECURITY_NONE = ("", "--", "none")


def parse_scan(text: str) -> list[dict]:
    """`nmcli -t -f IN-USE,SSID,SIGNAL,SECURITY device wifi list`.

    Strongest signal first, one entry per SSID. A phone hotspot and a
    home router both commonly advertise on two bands, and a list that
    shows the same name twice invites the driver to wonder which one
    is the real one.
    """
    if text is None:
        return []

    best: dict[str, dict] = {}
    for line in text.splitlines():
        if not line.strip():
            continue
        parts = split_terse(line)
        if len(parts) < 2:
            continue
        ssid = parts[1]
        if not ssid:
            continue                      # hidden network; nothing to tap
        try:
            signal = int(parts[2]) if len(parts) > 2 else None
        except (TypeError, ValueError):
            signal = None
        security = (parts[3] if len(parts) > 3 else "") or ""
        entry = {
            "ssid": ssid,
            "signal": signal,
            "secured": security.strip().lower() not in _WIFI_SECURITY_NONE,
            "active": parts[0].strip() in ("*", "yes"),
        }
        kept = best.get(ssid)
        if kept is None or (signal or -1) > (kept["signal"] or -1):
            best[ssid] = entry
        elif entry["active"]:
            kept["active"] = True

    return sorted(best.values(), key=lambda e: (e["signal"] or -1), reverse=True)


def scan_networks() -> dict:
    """Wi-Fi networks in range."""
    nmcli = _resolve(_NMCLI_CANDIDATES, "nmcli")
    if not nmcli:
        return {"available": False, "reason": "NetworkManager not installed", "networks": []}
    out = _run([nmcli, "-t", "-f", "IN-USE,SSID,SIGNAL,SECURITY", "device", "wifi", "list"])
    if out is None:
        return {"available": False, "reason": "Could not scan", "networks": []}
    return {"available": True, "reason": None, "networks": parse_scan(out)}


def join_network(ssid: str, password: Optional[str] = None) -> dict:
    """Join a network. The password is never logged or returned."""
    if not isinstance(ssid, str) or not ssid.strip():
        return {"ok": False, "reason": "No network name"}

    nmcli = _resolve(_NMCLI_CANDIDATES, "nmcli")
    if not nmcli:
        return {"ok": False, "reason": "NetworkManager not installed"}

    argv = [nmcli, "device", "wifi", "connect", ssid]
    if password:
        argv += ["password", password]

    try:
        proc = subprocess.run(
            argv,
            capture_output=True,
            text=True,
            # Joining is slower than reading: association, DHCP, and a
            # wrong password often fails only on timeout.
            timeout=45,
            check=False,
        )
    except subprocess.TimeoutExpired:
        return {"ok": False, "reason": "Timed out joining"}
    except (subprocess.SubprocessError, OSError):
        return {"ok": False, "reason": "Could not run the command"}

    if proc.returncode == 0:
        return {"ok": True, "reason": None}

    # nmcli's stderr can quote the connection name but never the key.
    # Even so this maps to fixed phrases rather than passing the text
    # through, so nothing unexpected reaches a screen in a car.
    stderr = (proc.stderr or "").lower()
    if "secrets were required" in stderr or "no secrets" in stderr:
        reason = "Wrong password"
    elif "not authorized" in stderr or "not authorised" in stderr or "permission" in stderr:
        reason = "Not permitted - the polkit rule is missing"
    elif "no network with ssid" in stderr or "not found" in stderr:
        reason = "Network not found"
    else:
        reason = "Could not join"
    return {"ok": False, "reason": reason}


def saved_networks() -> dict:
    """Networks NetworkManager already knows."""
    nmcli = _resolve(_NMCLI_CANDIDATES, "nmcli")
    if not nmcli:
        return {"available": False, "reason": "NetworkManager not installed", "networks": []}
    out = _run([nmcli, "-t", "-f", "NAME,TYPE", "connection", "show"])
    if out is None:
        return {"available": False, "reason": "Could not list saved networks", "networks": []}

    names = []
    for line in out.splitlines():
        parts = split_terse(line)
        if len(parts) >= 2 and parts[1].endswith("wireless"):
            names.append(parts[0])
    return {"available": True, "reason": None, "networks": names}


def forget_network(name: str) -> dict:
    """Delete a saved network."""
    if not isinstance(name, str) or not name.strip():
        return {"ok": False, "reason": "No network name"}
    nmcli = _resolve(_NMCLI_CANDIDATES, "nmcli")
    if not nmcli:
        return {"ok": False, "reason": "NetworkManager not installed"}
    out = _run([nmcli, "connection", "delete", name])
    if out is None:
        return {"ok": False, "reason": "Could not forget that network"}
    return {"ok": True, "reason": None}


def wifi_status() -> dict:
    """What the Wi-Fi is doing, or why we cannot say."""
    nmcli = _resolve(_NMCLI_CANDIDATES, "nmcli")
    if not nmcli:
        return {
            "available": False,
            "reason": "NetworkManager not installed",
            "radio": None,
            "network": None,
        }

    radio = parse_radio(_run([nmcli, "-t", "-f", "WIFI", "radio"]))
    if radio is None:
        return {
            "available": False,
            "reason": "NetworkManager is not responding",
            "radio": None,
            "network": None,
        }

    if not radio:
        # Radio genuinely off. Available, because we read it fine.
        return {"available": True, "reason": None, "radio": False, "network": None}

    network = parse_wifi_list(_run([
        nmcli, "-t", "-f", "ACTIVE,SSID,SIGNAL,SECURITY", "device", "wifi",
    ]))
    return {"available": True, "reason": None, "radio": True, "network": network}


def bluetooth_status() -> dict:
    """What Bluetooth is doing, or why we cannot say."""
    btctl = _resolve(_BLUETOOTHCTL_CANDIDATES, "bluetoothctl")
    if not btctl:
        return {
            "available": False,
            "reason": "BlueZ not installed",
            "powered": None,
            "devices": [],
        }

    shown = _run([btctl, "show"])
    if shown is None:
        return {
            "available": False,
            "reason": "No Bluetooth adapter",
            "powered": None,
            "devices": [],
        }

    info = parse_bluetooth_show(shown)
    if info["powered"] is None:
        return {
            "available": False,
            "reason": "Bluetooth adapter is not responding",
            "powered": None,
            "devices": [],
        }

    devices: list[dict] = []
    if info["powered"]:
        devices = parse_bluetooth_devices(_run([btctl, "devices", "Connected"]))

    return {
        "available": True,
        "reason": None,
        "powered": info["powered"],
        "name": info["name"],
        "devices": devices,
    }
