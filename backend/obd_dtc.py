"""Diagnostic trouble code decoding, and the gate on asking for them.

This module decodes. It does not transmit, and it does not open a bus.
The transmit path is deliberately somewhere else, so that reading this
file tells you nothing about how to put a frame on the car's network.

## Why there is a gate at all

Until now the dash was a strict listener. HondataCanSource says so in
its own docstring, and the reason is not squeamishness: the Pi shares
a bus with the engine management, and a passive node cannot cause a
fault it did not read.

Reading codes breaks that, because a scan tool has to ask. There is no
passive way to request a DTC - the ECU answers questions, it does not
broadcast its fault memory. So the rule is relaxed on purpose and
narrowly: only standard diagnostic requests, only when a person asks
for them, and clearing only with the engine off behind a confirmation.

The gate below is the whole of that policy, as a pure function, so it
can be tested and so there is exactly one place to read to know what
the dash is permitted to say out loud.

## What asks whom, and over what

Worth being exact, because it determines what hardware is needed:

  factory Honda, 2008+   codes over CAN (ISO 15765-4), pins 6 and 14.
                         The CAN HAT can do this today.

  KPro on FRAN           NOT over CAN. KPro's CAN output is a one-way
                         broadcast (Hondata format, 0x660-0x669); it
                         carries the MIL lamp but no fault memory, and
                         the ECU does not answer requests on it. On
                         that ECU generation diagnostics are K-line,
                         ISO 9141-2, pin 7 - a different wire and a
                         different transceiver.

Both return the same two-byte DTC encoding, which is what this module
handles, so the decoding is shared even though the plumbing is not.
"""

from typing import List, Optional, Sequence, Tuple

# ---- the two-byte DTC encoding (SAE J2012 / ISO 15031-6) ----
#
#   bits 15-14   system letter
#   bits 13-12   first digit, 0-3
#   bits 11-0    three hex digits
#
# So 0x0118 is P0118 and 0xC100 is U0100. The letter is not stored as
# a character anywhere in the frame; it is two bits, which is why a
# decoder that "looks mostly right" can still put a chassis fault
# under powertrain.
_SYSTEM_LETTERS = ("P", "C", "B", "U")

# A response pads unused slots with zero. 0x0000 would decode to the
# syntactically valid "P0000", which is not a code - it is empty space.
# Treating padding as a fault is how a scan tool reports four problems
# on a healthy car.
_NO_CODE = 0x0000


def decode_dtc(high: int, low: int) -> Optional[str]:
    """One code from its two bytes, or None for padding.

    Raises on bytes outside 0-255 rather than masking them: a value
    that large means the caller sliced the payload wrongly, and
    silently truncating it would turn a framing bug into a plausible
    code.
    """
    for name, value in (("high", high), ("low", low)):
        if not isinstance(value, int) or isinstance(value, bool):
            raise TypeError(f"{name} byte must be an int, got {value!r}")
        if not 0 <= value <= 0xFF:
            raise ValueError(f"{name} byte out of range: {value}")

    word = (high << 8) | low
    if word == _NO_CODE:
        return None

    letter = _SYSTEM_LETTERS[(word >> 14) & 0b11]
    first = (word >> 12) & 0b11
    return f"{letter}{first}{word & 0x0FFF:03X}"


def decode_dtc_response(payload: Sequence[int]) -> List[str]:
    """Every code in a mode 03/07/0A payload, in order, padding dropped.

    The payload is the bytes after the mode echo, so it is pairs. A
    trailing odd byte means the response was truncated - raising keeps
    a half-read frame from becoming a confident short list.
    """
    data = list(payload)
    if len(data) % 2:
        raise ValueError(
            f"DTC payload has an odd length ({len(data)}); frame truncated")

    codes = []
    for i in range(0, len(data), 2):
        code = decode_dtc(data[i], data[i + 1])
        if code is not None:
            codes.append(code)
    return codes


# ---- the gate ----

READ_CODES = "read_codes"
CLEAR_CODES = "clear_codes"

# ---- yielding to a real scan tool ----
#
# CAN itself is fine with two testers: arbitration sorts out a
# collision and the loser retries, so nothing is damaged electrically.
# The damage is to the conversation. Both tools address the ECU at the
# same ID and the ECU answers at one ID, so each sees the other's
# replies. Short exchanges come back merely odd; a multi-frame reply
# (a VIN, a long code list) has both tools sending flow control for
# the same transfer, and one or both get garbage or time out.
#
# So the dash yields. It is the optional tool on the bus - the one the
# person plugged in is the one they are trying to use.
#
# Detection is passive, which is the nice part: these are the IDs a
# tester sends to, and the dash is already listening to everything. A
# frame addressed to an ECU that the dash did not send means something
# else is asking questions.
TESTER_REQUEST_IDS = frozenset(
    {0x7DF}                      # functional - "any ECU that can answer"
    | set(range(0x7E0, 0x7E8))   # physical - a specific ECU
)

# How long to keep quiet after hearing one. A scan tool's session is a
# sequence of requests with gaps between them, so backing off only for
# the instant of a frame would step on the next one. Fifteen seconds
# outlasts the normal gap without stranding the dash after the tool is
# unplugged mid-session.
FOREIGN_TESTER_QUIET_SECONDS = 15.0

# Below this the car is treated as stopped. Shared intent with
# useMotionLock's MOVING_ABOVE_MPH on the frontend: GPS and wheel
# speed both dither around zero, so an exact == 0 test would make the
# feature randomly unavailable while parked.
STOPPED_BELOW_MPH = 3.0


def may_request(
    action: str,
    *,
    speed_mph: Optional[float],
    engine_running: Optional[bool],
    user_confirmed: bool,
    foreign_tester_age_seconds: Optional[float] = None,
) -> Tuple[bool, str]:
    """Whether the dash may put this diagnostic request on the bus.

    Returns (allowed, reason). The reason is written to be shown to
    the person, because "no" without a reason reads as a broken
    button.

    Unknown speed or unknown engine state is refused, not assumed
    stopped. This is the same honesty rule the gauges follow: a
    missing signal is not a zero. The cost of being wrong here is a
    request going out on a moving car's bus.

    foreign_tester_age_seconds is how long ago a request from another
    tester was last seen, or None for none seen. None is safe to read
    as "none" here, unlike the signals above, because the dash is
    listening to every frame whenever the bus is open - and when the
    bus is not open there is nothing to transmit on, so the question
    does not arise.
    """
    if action not in (READ_CODES, CLEAR_CODES):
        raise ValueError(f"unknown diagnostic action: {action!r}")

    if not user_confirmed:
        return False, "Waiting for confirmation."

    if speed_mph is None:
        return False, "Vehicle speed unknown — cannot confirm the car is stopped."
    if speed_mph >= STOPPED_BELOW_MPH:
        return False, "Vehicle is moving. Stop the car first."

    # Reading is allowed with the engine running - that is how you
    # catch a fault that only appears warm. Clearing is not: it resets
    # readiness monitors, and doing that mid-idle is how someone ends
    # up at an emissions test with "not ready".
    if action == CLEAR_CODES:
        if engine_running is None:
            return False, "Engine state unknown — cannot confirm the engine is off."
        if engine_running:
            return False, "Turn the engine off, key on, before clearing codes."

    # Checked last, because it is the one condition the person cannot
    # fix by doing something to the car - the message should be the
    # one they see once everything else is satisfied.
    if (foreign_tester_age_seconds is not None
            and foreign_tester_age_seconds < FOREIGN_TESTER_QUIET_SECONDS):
        return False, "Another scan tool is connected. Unplug it and try again."

    return True, "OK"
