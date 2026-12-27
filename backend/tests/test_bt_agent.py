"""The pairing agent.

There is no Bluetooth adapter in CI and none in the container this was
written in, so the live path is unverifiable here. That is exactly why
the parsing and the sequencing are separated from the process: the
part that cannot be tested is reduced to spawning and writing bytes,
and everything that decides anything is tested against a fake.

The lines below are real bluetoothctl output, escapes included.
"""

import time

import pytest

from bt_agent import (
    PairingAgent,
    REQUEST_TIMEOUT_SECONDS,
    friendly_failure,
    parse_line,
    strip_ansi,
)


# ── the parser ──────────────────────────────────────────────────────

def test_strips_colour_escapes():
    raw = "\x1b[0;94m[agent]\x1b[0m Confirm passkey 653248 (yes/no): "
    assert strip_ansi(raw) == "[agent] Confirm passkey 653248 (yes/no):"


def test_reads_the_passkey():
    raw = "\x1b[0;94m[agent]\x1b[0m Confirm passkey 653248 (yes/no): "
    assert parse_line(raw) == {"kind": "confirm", "passkey": "653248"}


def test_pads_a_short_passkey():
    # BlueZ passkeys are six digits and may have leading zeros, which
    # must survive to the screen or the owner compares the wrong thing.
    assert parse_line("Confirm passkey 1234 (yes/no):")["passkey"] == "001234"


def test_reads_the_device_line():
    line = "[NEW] Device AA:BB:CC:DD:EE:FF Fran's Pixel 8"
    assert parse_line(line) == {
        "kind": "device", "address": "AA:BB:CC:DD:EE:FF", "name": "Fran's Pixel 8",
    }


def test_a_status_change_is_not_a_name():
    out = parse_line("[CHG] Device AA:BB:CC:DD:EE:FF Paired: yes")
    assert out["kind"] == "device"
    assert out["name"] is None


def test_recognises_success_and_failure():
    assert parse_line("Pairing successful") == {"kind": "success"}
    out = parse_line("Failed to pair: org.bluez.Error.AuthenticationFailed")
    assert out["kind"] == "failed"
    assert "AuthenticationFailed" in out["reason"]


def test_recognises_service_authorisation():
    line = "[agent] Authorize service 0000110d-0000-1000-8000-00805f9b34fb (yes/no):"
    assert parse_line(line)["kind"] == "authorize"


def test_recognises_a_pin_request():
    assert parse_line("[agent] Enter PIN code:")["kind"] == "pin"


def test_noise_is_noise():
    for line in ("", "   ", "[bluetooth]#", "Agent registered",
                 "\x1b[0;94m[bluetooth]\x1b[0m# ", "Discovery started"):
        assert parse_line(line) is None


def test_failure_reasons_become_something_actionable():
    assert friendly_failure("org.bluez.Error.AuthenticationFailed") == "The codes did not match"
    assert friendly_failure("org.bluez.Error.AuthenticationCanceled") == "Pairing cancelled"
    assert friendly_failure("org.bluez.Error.AuthenticationRejected") == "The phone rejected the pairing"
    assert friendly_failure(None) == "Pairing failed"
    # An error nobody predicted still says something, rather than
    # printing a D-Bus name at a driver.
    assert friendly_failure("org.bluez.Error.Whatever") == "Pairing failed"


# ── the agent, against a fake process ───────────────────────────────

class FakeProc:
    """A bluetoothctl that says whatever a test wants it to say."""

    def __init__(self, script=()):
        self.written = []
        self._script = list(script)
        self._alive = True

    # what PairingAgent uses
    def poll(self):
        return None if self._alive else 0

    def terminate(self):
        self._alive = False

    @property
    def stdout(self):
        return self

    def readline(self):
        if self._script:
            return self._script.pop(0)
        # Output ending is not the process ending. A real bluetoothctl
        # sits there silently between events, and an earlier version of
        # this fake died at the end of its script, which made the agent
        # look like it had exited.
        return ""

    def __iter__(self):
        return self


class FakeClock:
    def __init__(self):
        self.now = 1000.0

    def __call__(self):
        return self.now


def build(script=(), clock=None):
    clock = clock or FakeClock()
    proc = FakeProc(script)
    agent = PairingAgent(spawn=lambda: proc, clock=clock)
    agent.stdin = []
    # stand in for a real binary being present
    agent.available = lambda: True  # type: ignore[assignment]
    agent._write = lambda text: proc.written.append(text)  # type: ignore[assignment]
    return agent, proc, clock


def drain(agent, lines):
    """Feed lines through the handler the reader thread would use."""
    for line in lines:
        event = parse_line(line)
        if event:
            agent._handle(event)


def test_start_registers_a_display_yes_no_agent():
    agent, proc, _ = build()
    assert agent.start() == {"ok": True, "reason": None}
    # DisplayYesNo is the capability that gets asked to compare a
    # number. NoInputNoOutput would silently "just work" and pair
    # anything in range without ever showing a code.
    assert "agent DisplayYesNo" in proc.written
    assert "default-agent" in proc.written
    agent.stop()


def test_start_is_idempotent():
    agent, proc, _ = build()
    agent.start()
    before = len(proc.written)
    agent.start()
    assert len(proc.written) == before
    agent.stop()


def test_reports_unavailable_without_bluez():
    agent = PairingAgent(spawn=lambda: None)
    agent.available = lambda: False  # type: ignore[assignment]
    assert agent.start() == {"ok": False, "reason": "BlueZ not installed"}


def test_a_confirmation_becomes_pending_with_its_device():
    agent, proc, _ = build()
    agent.start()
    drain(agent, [
        "[NEW] Device AA:BB:CC:DD:EE:FF Fran's Pixel 8",
        "Request confirmation",
        "[agent] Confirm passkey 653248 (yes/no):",
    ])
    state = agent.state()
    assert state["pending"]["passkey"] == "653248"
    assert state["pending"]["address"] == "AA:BB:CC:DD:EE:FF"
    assert state["pending"]["name"] == "Fran's Pixel 8"
    agent.stop()


def test_answering_yes_writes_yes():
    agent, proc, _ = build()
    agent.start()
    drain(agent, ["[agent] Confirm passkey 653248 (yes/no):"])
    assert agent.answer(True)["ok"] is True
    assert proc.written[-1] == "yes"
    agent.stop()


def test_answering_no_writes_no_and_says_so():
    agent, proc, _ = build()
    agent.start()
    drain(agent, ["[agent] Confirm passkey 653248 (yes/no):"])
    agent.answer(False)
    assert proc.written[-1] == "no"
    assert agent.state()["result"]["ok"] is False
    assert agent.state()["result"]["line"] == "Pairing declined"
    agent.stop()


def test_answering_nothing_is_refused_rather_than_sent():
    # A stray tap must not write "yes" into a session that is not
    # asking anything - the next question would inherit the answer.
    agent, proc, _ = build()
    agent.start()
    before = list(proc.written)
    out = agent.answer(True)
    assert out["ok"] is False
    assert proc.written == before


def test_the_question_cannot_be_answered_twice():
    agent, proc, _ = build()
    agent.start()
    drain(agent, ["[agent] Confirm passkey 653248 (yes/no):"])
    agent.answer(True)
    sent = list(proc.written)
    assert agent.answer(True)["ok"] is False
    assert proc.written == sent
    agent.stop()


def test_the_timeout_is_a_sane_length():
    # Asserted as an absolute, because the expiry test below advances
    # the clock relative to this constant and therefore cannot notice
    # it being wrong. An earlier version only had that test, and
    # setting the timeout to a billion seconds still passed.
    assert 10 <= REQUEST_TIMEOUT_SECONDS <= 120


def test_a_stale_code_expires_instead_of_waiting_to_be_pressed():
    clock = FakeClock()
    agent, proc, _ = build(clock=clock)
    agent.start()
    drain(agent, ["[agent] Confirm passkey 653248 (yes/no):"])
    assert agent.state()["pending"] is not None
    clock.now += 121
    state = agent.state()
    assert state["pending"] is None
    assert state["result"]["line"] == "The pairing request expired"
    assert agent.answer(True)["ok"] is False
    agent.stop()


def test_success_trusts_the_device_so_it_reconnects_on_its_own():
    agent, proc, _ = build()
    agent.start()
    drain(agent, [
        "[NEW] Device AA:BB:CC:DD:EE:FF Pixel 8",
        "[agent] Confirm passkey 653248 (yes/no):",
    ])
    agent.answer(True)
    drain(agent, ["Pairing successful"])
    state = agent.state()
    assert state["result"] == {"ok": True, "line": "Paired", "address": "AA:BB:CC:DD:EE:FF"}
    assert "trust AA:BB:CC:DD:EE:FF" in proc.written
    agent.stop()


def test_failure_is_reported_in_words():
    agent, proc, _ = build()
    agent.start()
    drain(agent, [
        "[agent] Confirm passkey 653248 (yes/no):",
        "Failed to pair: org.bluez.Error.AuthenticationFailed",
    ])
    state = agent.state()
    assert state["pending"] is None
    assert state["result"] == {"ok": False, "line": "The codes did not match"}
    agent.stop()


def test_service_authorisation_is_answered_without_asking_again():
    # It follows a pairing the owner just confirmed. A second dialog
    # for one decision is how people learn to tap dialogs blindly.
    agent, proc, _ = build()
    agent.start()
    drain(agent, ["[agent] Authorize service 0000110d-0000-1000-8000-00805f9b34fb (yes/no):"])
    assert proc.written[-1] == "yes"
    assert agent.state()["pending"] is None
    agent.stop()


def test_a_pin_request_is_refused_with_a_reason():
    agent, proc, _ = build()
    agent.start()
    drain(agent, ["[agent] Enter PIN code:"])
    state = agent.state()
    assert state["pending"] is None
    assert "PIN" in state["result"]["line"]
    agent.stop()


def test_state_does_not_leak_internal_timing():
    agent, _, _ = build()
    agent.start()
    drain(agent, ["[agent] Confirm passkey 653248 (yes/no):"])
    assert "asked_at" not in agent.state()["pending"]
    agent.stop()


def test_clearing_a_result_leaves_it_cleared():
    agent, _, _ = build()
    agent.start()
    drain(agent, ["Pairing successful"])
    assert agent.state()["result"] is not None
    agent.clear_result()
    assert agent.state()["result"] is None
    agent.stop()
