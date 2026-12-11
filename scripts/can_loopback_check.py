#!/usr/bin/env python3
"""Prove the car's CAN path works, on this machine's real kernel.

    python3 scripts/can_loopback_check.py vcan0

This is the check the desktop cannot perform. On Windows, and on a
Linux desktop, CanReplaySource reads frames out of a file - python-can
is never imported, no socket is opened, and HondataCanSource._open()
is never called. So the desktop can pass completely while the car's
path is broken.

Here, frames are put on a real SocketCAN interface and read back
through HondataCanSource itself. That exercises python-can, the
socketcan backend, the hardware acceptance filters, the batch drain,
and the shared DecodedCanSource field mapping - the same objects that
run with the engine turning.

It needs an interface that already exists and is up; it creates
nothing and changes no configuration. Use vcan0 so the real bus is
left alone:

    sudo modprobe vcan
    sudo ip link add dev vcan0 type vcan
    sudo ip link set up vcan0

verify_pi.sh does that setup and then calls this.

Exit status is 0 on success and 1 on any failure, so it can gate a
deployment.
"""

import argparse
import asyncio
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "backend"))

# What to send, and what the decoder must make of it. Picked so every
# field a packet carries is non-default and distinguishable: a decode
# that silently produced model defaults would otherwise pass.
CASES = [
    (0x660, "0BB8003C028C", {
        "rpm": 3000.0,
        "gear": 3,                 # raw 2 -> third
        "battery_voltage": 14.0,
    }),
    (0x661, "0019005A0001", {
        "intake_air_temp_c": 25.0,
        "coolant_temp_c": 90.0,
        "vtec_active": True,
    }),
    (0x662, "001E02BC", {
        "throttle_pct": 30.0,
        "map_kpa": 70.0,
    }),
]


def fail(message: str) -> int:
    print(f"  FAIL  {message}")
    return 1


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("interface", nargs="?", default="vcan0")
    parser.add_argument("--bitrate", type=int, default=500000,
                        help="ignored for vcan, used for a real can device")
    args = parser.parse_args()

    print(f"CAN path check on {args.interface}")

    try:
        import can
    except ImportError:
        return fail(
            "python-can is not installed. The car needs it; the desktop "
            "does not, which is why this can pass on Windows and fail "
            "here. Fix:  pip install -r backend/requirements.txt"
        )

    try:
        from sources import HondataCanSource
    except Exception as exc:
        return fail(f"cannot import HondataCanSource: {type(exc).__name__}: {exc}")

    if not Path(f"/sys/class/net/{args.interface}").exists():
        return fail(
            f"{args.interface} does not exist. Create it with:\n"
            f"          sudo modprobe vcan\n"
            f"          sudo ip link add dev {args.interface} type vcan\n"
            f"          sudo ip link set up {args.interface}"
        )

    # A sender of our own, separate from the source's bus. On vcan every
    # socket sees every frame, so the source reads what this writes.
    try:
        sender = can.interface.Bus(channel=args.interface, interface="socketcan")
    except Exception as exc:
        return fail(
            f"cannot open {args.interface} for sending "
            f"({type(exc).__name__}: {exc}). Is it up? "
            f"ip -brief link show {args.interface}"
        )

    source = HondataCanSource(channel=args.interface, batch_limit=32)

    async def run():
        await source.start()
        if source.bus is None:
            return None, f"HondataCanSource could not open it: {source.last_error}"

        signals = None
        for can_id, payload, _ in CASES:
            sender.send(can.Message(
                arbitration_id=can_id,
                data=bytes.fromhex(payload),
                is_extended_id=False,
            ))
            # next_update() blocks on recv with a 0.25s timeout, so a
            # frame that never arrives shows up as a None update rather
            # than a hang.
            deadline = time.monotonic() + 3.0
            while time.monotonic() < deadline:
                update = await source.next_update()
                if update is not None:
                    signals = update
                    break
            else:
                return None, f"no frame came back for {can_id:#05x} within 3s"

        return signals, None

    try:
        signals, error = asyncio.run(run())
    finally:
        sender.shutdown()
        asyncio.run(source.stop())

    if error:
        return fail(error)
    if signals is None:
        return fail("no frames were decoded at all")

    problems = []
    for can_id, _, expected in CASES:
        for field, want in expected.items():
            got = getattr(signals, field)
            if isinstance(want, bool):
                ok = got is want
            else:
                ok = abs(float(got) - float(want)) < 0.01
            if not ok:
                problems.append(f"{field}: expected {want}, decoded {got}")

    stats = source.decoder.stats()
    if stats["decode_errors"]:
        problems.append(f"decoder reported {stats['decode_errors']} decode error(s)")
    if stats["unknown_gears"]:
        problems.append(f"decoder saw {stats['unknown_gears']} unknown gear value(s)")

    # The dash is a passive listener. Our sender transmitted, the
    # source must not have.
    tx = 0
    counters = Path(f"/sys/class/net/{args.interface}/statistics/tx_packets")
    if counters.exists():
        try:
            tx = int(counters.read_text().strip())
        except (OSError, ValueError):
            tx = -1

    if problems:
        print(f"  FAIL  the CAN path decoded {len(problems)} field(s) wrongly:")
        for problem in problems:
            print(f"          {problem}")
        print("\n  This passes on the desktop and fails here, which means the")
        print("  break is in the live bus path, not in the decoder's arithmetic.")
        return 1

    print(f"  OK    {len(CASES)} packets round-tripped through SocketCAN")
    print(f"        decoder: {stats}")
    print(f"        rpm={signals.rpm:.0f} gear={signals.gear} "
          f"ect={signals.coolant_temp_c:.0f}C tps={signals.throttle_pct:.0f}% "
          f"vtec={signals.vtec_active}")
    if tx > len(CASES):
        print(f"        NOTE: {args.interface} tx_packets is {tx}, more than the "
              f"{len(CASES)} this check sent. On vcan that is usually other "
              "tooling; on a real bus, investigate.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
