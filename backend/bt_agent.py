"""The pairing agent: the piece that answers a phone's confirmation.

Pairing a modern phone uses Secure Simple Pairing with numeric
comparison. Both ends display a six-digit number and a human says
whether they match. Something has to be registered with BlueZ to
receive that question and give an answer, and that something is an
"agent".

Every bluetoothctl call elsewhere in this project is one shot: run,
read stdout, exit. An agent registered by a process that has already
exited is not registered at all, which is why pairing from the phone
did nothing - the dash advertised itself, the phone asked for a
confirmation, and nobody was listening.

So this module keeps one bluetoothctl alive, registers a DisplayYesNo
agent in it, and reads its output for the question. The alternative
was a D-Bus agent via dbus-python, which is the textbook answer and
needs a compiled dependency the Pi's venv does not have. This takes
the same path the owner already took by hand in a terminal, which is
also the path we know works on this hardware.

The parsing is kept pure and separate from the process, because the
process cannot be tested without a Bluetooth adapter and the parsing
can be tested exhaustively without one.
"""

from __future__ import annotations

import os
import re
import subprocess
import threading
import time
from typing import Callable, Optional

# bluetoothctl colourises, so every line arrives wrapped in escapes.
_ANSI = re.compile(r"\x1b\[[0-9;?]*[a-zA-Z]")

# "[agent] Confirm passkey 123456 (yes/no):"
_CONFIRM = re.compile(r"Confirm passkey\s+(\d{1,6})")
# "[agent] Authorize service 0000110d-...-00805f9b34fb (yes/no):"
_AUTHORIZE = re.compile(r"Authorize service\s+([0-9a-fA-F-]{8,})")
# "[agent] Enter PIN code:" - a keyboard-only device, which a phone is not
_PIN = re.compile(r"Enter PIN code")
# "Device AA:BB:CC:DD:EE:FF Some Name"
_DEVICE = re.compile(r"Device\s+((?:[0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2})\s*(.*)")

_SUCCESS = re.compile(r"Pairing successful", re.I)
_FAILED = re.compile(r"Failed to pair:?\s*(.*)", re.I)

#: How long a code stays answerable. BlueZ abandons the request well
#: inside this; the timer exists so a stale code cannot sit on screen
#: inviting a press that answers nothing.
REQUEST_TIMEOUT_SECONDS = 45.0


def strip_ansi(line: str) -> str:
    """Remove colour escapes, which otherwise break every match."""
    if not line:
        return ""
    return _ANSI.sub("", line).replace("\r", "").strip()


def parse_line(line: str) -> Optional[dict]:
    """Classify one line of bluetoothctl output.

    Returns None for the overwhelming majority of lines, which are
    noise. A dict with a "kind" otherwise.

    Order matters: a confirmation line also contains the word Device
    on some versions, and the confirmation is the more specific claim.
    """
    text = strip_ansi(line)
    if not text:
        return None

    m = _CONFIRM.search(text)
    if m:
        return {"kind": "confirm", "passkey": m.group(1).zfill(6)}

    m = _AUTHORIZE.search(text)
    if m:
        return {"kind": "authorize", "uuid": m.group(1)}

    if _PIN.search(text):
        return {"kind": "pin"}

    if _SUCCESS.search(text):
        return {"kind": "success"}

    m = _FAILED.search(text)
    if m:
        return {"kind": "failed", "reason": (m.group(1) or "").strip() or None}

    m = _DEVICE.search(text)
    if m:
        name = m.group(2).strip() or None
        # "Paired: yes" and friends are status words, not names.
        if name and ":" in name and len(name.split()) <= 2:
            name = None
        return {"kind": "device", "address": m.group(1).upper(), "name": name}

    return None


def friendly_failure(reason: Optional[str]) -> str:
    """Turn BlueZ's error names into something a driver can act on."""
    if not reason:
        return "Pairing failed"
    low = reason.lower()
    if "authenticationcanceled" in low or "cancel" in low:
        return "Pairing cancelled"
    if "authenticationfailed" in low:
        return "The codes did not match"
    if "authenticationrejected" in low or "rejected" in low:
        return "The phone rejected the pairing"
    if "timeout" in low or "timed out" in low:
        return "The phone stopped responding"
    if "already exists" in low:
        return "That device is already paired"
    return "Pairing failed"


class PairingAgent:
    """One long-lived bluetoothctl, holding a DisplayYesNo agent open.

    `spawn` is injectable so the whole lifecycle can be exercised
    against a fake process. Nothing in here needs a real adapter to be
    worth testing - the sequencing, the timeout and the answer path
    are where the bugs would be.
    """

    def __init__(self, spawn: Optional[Callable[[], object]] = None,
                 clock: Callable[[], float] = time.monotonic):
        self._spawn = spawn or self._spawn_bluetoothctl
        self._clock = clock
        self._proc = None
        self._reader: Optional[threading.Thread] = None
        self._lock = threading.Lock()
        self._pending: Optional[dict] = None
        self._result: Optional[dict] = None
        self._last_device: Optional[dict] = None
        self._stopping = False

    # ── process ──────────────────────────────────────────────────

    @staticmethod
    def _resolve() -> Optional[str]:
        for path in ("/usr/bin/bluetoothctl", "/bin/bluetoothctl"):
            if os.path.exists(path):
                return path
        return None

    def _spawn_bluetoothctl(self):
        """bluetoothctl on a pseudo-terminal.

        It behaves as an interactive shell and will not prompt the
        same way on a plain pipe, so it gets a pty. The agent prompt
        is the entire point of this module, so losing it to buffering
        would be losing everything.
        """
        import pty  # stdlib, and only needed on the real path

        binary = self._resolve()
        if not binary:
            return None
        master, slave = pty.openpty()
        proc = subprocess.Popen(
            [binary],
            stdin=slave,
            stdout=slave,
            stderr=slave,
            close_fds=True,
            start_new_session=True,
        )
        os.close(slave)
        proc._pty_master = master  # type: ignore[attr-defined]
        return proc

    def available(self) -> bool:
        return self._resolve() is not None

    def running(self) -> bool:
        return self._proc is not None and getattr(self._proc, "poll", lambda: 0)() is None

    def start(self) -> dict:
        """Bring the agent up. Safe to call when it is already up."""
        if self.running():
            return {"ok": True, "reason": None}
        if not self.available():
            return {"ok": False, "reason": "BlueZ not installed"}

        proc = self._spawn()
        if proc is None:
            return {"ok": False, "reason": "Could not start the pairing agent"}
        self._proc = proc
        self._stopping = False

        self._write("agent DisplayYesNo")
        self._write("default-agent")

        self._reader = threading.Thread(target=self._read_loop, daemon=True)
        self._reader.start()
        return {"ok": True, "reason": None}

    def stop(self) -> None:
        self._stopping = True
        proc, self._proc = self._proc, None
        if proc is None:
            return
        try:
            self._write_to(proc, "quit")
        except Exception:
            pass
        try:
            proc.terminate()
        except Exception:
            pass
        with self._lock:
            self._pending = None

    # ── talking to it ────────────────────────────────────────────

    def _write_to(self, proc, text: str) -> None:
        data = (text + "\n").encode()
        master = getattr(proc, "_pty_master", None)
        if master is not None:
            os.write(master, data)
            return
        if getattr(proc, "stdin", None):
            proc.stdin.write(data if isinstance(proc.stdin, object) and hasattr(proc.stdin, "mode") and "b" in getattr(proc.stdin, "mode", "") else text + "\n")
            proc.stdin.flush()

    def _write(self, text: str) -> None:
        if self._proc is not None:
            self._write_to(self._proc, text)

    def _lines(self):
        """Yield decoded lines from whichever channel the process uses."""
        proc = self._proc
        master = getattr(proc, "_pty_master", None)
        if master is not None:
            buf = b""
            while not self._stopping:
                try:
                    chunk = os.read(master, 1024)
                except OSError:
                    return
                if not chunk:
                    return
                buf += chunk
                while b"\n" in buf:
                    line, buf = buf.split(b"\n", 1)
                    yield line.decode("utf-8", "replace")
                # A prompt arrives without a newline, so a buffer that
                # already carries a question is surfaced as-is.
                if b"(yes/no)" in buf:
                    yield buf.decode("utf-8", "replace")
                    buf = b""
            return
        for raw in iter(proc.stdout.readline, ""):
            if self._stopping:
                return
            yield raw if isinstance(raw, str) else raw.decode("utf-8", "replace")

    def _read_loop(self) -> None:
        for line in self._lines():
            event = parse_line(line)
            if event:
                self._handle(event)

    def _handle(self, event: dict) -> None:
        kind = event["kind"]
        with self._lock:
            if kind == "device":
                self._last_device = event
            elif kind == "confirm":
                device = self._last_device or {}
                self._pending = {
                    "kind": "confirm",
                    "passkey": event["passkey"],
                    "address": device.get("address"),
                    "name": device.get("name"),
                    "asked_at": self._clock(),
                }
                self._result = None
            elif kind == "pin":
                # A phone never asks for this. Refusing is safer than
                # inventing a PIN, and it says why rather than hanging.
                self._pending = None
                self._result = {"ok": False, "line": "That device needs a PIN, which the dash cannot enter"}
            elif kind == "authorize":
                # Service authorisation after a pairing the owner
                # already confirmed. Asking twice for one decision is
                # how a dialog trains people to tap it blindly.
                self._answer_raw(True)
            elif kind == "success":
                address = (self._pending or {}).get("address") or (self._last_device or {}).get("address")
                self._pending = None
                self._result = {"ok": True, "line": "Paired", "address": address}
                if address:
                    # Trusting is what lets the phone reconnect on its
                    # own afterwards. Without it every drive would need
                    # this dialog again.
                    self._write(f"trust {address}")
            elif kind == "failed":
                self._pending = None
                self._result = {"ok": False, "line": friendly_failure(event.get("reason"))}

    def _answer_raw(self, accept: bool) -> None:
        self._write("yes" if accept else "no")

    # ── what the API sees ────────────────────────────────────────

    def expire(self) -> None:
        with self._lock:
            p = self._pending
            if p and self._clock() - p["asked_at"] > REQUEST_TIMEOUT_SECONDS:
                self._pending = None
                self._result = {"ok": False, "line": "The pairing request expired"}

    def state(self) -> dict:
        self.expire()
        with self._lock:
            pending = dict(self._pending) if self._pending else None
            if pending:
                pending.pop("asked_at", None)
            return {
                "available": self.available(),
                "running": self.running(),
                "pending": pending,
                "result": dict(self._result) if self._result else None,
            }

    def answer(self, accept: bool) -> dict:
        """Answer the question on screen, if it is still the question."""
        self.expire()
        with self._lock:
            if not self._pending:
                return {"ok": False, "reason": "There is nothing waiting to be confirmed"}
            self._pending = None
        self._answer_raw(accept)
        if not accept:
            with self._lock:
                self._result = {"ok": False, "line": "Pairing declined"}
        return {"ok": True, "reason": None}

    def clear_result(self) -> None:
        with self._lock:
            self._result = None
