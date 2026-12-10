#!/usr/bin/env python3
"""Write a synthetic Hondata KPro candump log.

Phase 5 replays a capture from the running car to settle whether the
decoder reads the bus correctly. This produces a stand-in in the same
format so the frame-to-needle path can be driven before the engine
exists:

    python3 scripts/make_candump.py --seconds 60 -o sim/drive.log
    SIGNAL_SOURCE=replay REPLAY_LOG=sim/drive.log uvicorn server:app --port 8001

Two things it does NOT do, on purpose.

It does not prove the decoder is right. Frames are built here from the
same field layout the decoder reads, so a mistake in that layout would
be reproduced faithfully at both ends and cancel out. Only a real
capture, checked against what KManager shows at the same moment, can
settle that.

It does not pretend to be smooth. Packets are emitted in the order and
at the rate Hondata really uses - 100Hz cycling across the IDs, so any
single channel lands roughly every 70ms. If the needles look steppy on
replay, that is the bus, not the code, and the fix is interpolation in
the gauge rather than a faster feed.
"""

import argparse
import math
import struct
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "backend"))

from hondata_can import (  # noqa: E402
    GEAR_NEUTRAL_RAW,
    GEAR_REVERSE_RAW,
    ID_ANALOG_HIGH,
    ID_ANALOG_LOW,
    ID_CAM,
    ID_ENGINE,
    ID_KNOCK,
    ID_LAMBDA,
    ID_TEMPS,
    ID_THROTTLE,
    ID_TIMING,
)

# Hondata transmits at 100Hz, cycling through whichever packets are
# enabled. Emitting the unread ones too keeps the cadence honest - any
# one channel then lands about every 70ms, as it will in the car - and
# exercises the decoder's "recognised but ignored" path.
PACKET_CYCLE = [
    ID_ENGINE, ID_TEMPS, ID_THROTTLE, ID_TIMING,
    ID_LAMBDA, ID_KNOCK, ID_CAM,
]
FRAME_INTERVAL = 0.01  # 100Hz

MPH_PER_KPH = 1 / 1.609344


def gear_for(speed_kph: float) -> int:
    """KPro encoding: forward gears index from zero, N is 10, R is 11."""
    if speed_kph < 2:
        return GEAR_NEUTRAL_RAW
    for index, ceiling in enumerate((30, 55, 85, 120, 160)):
        if speed_kph < ceiling:
            return index
    return 5


def drive_cycle(t: float, total: float):
    """A lap of idle, pull to redline, cruise, overrun, back to idle."""
    phase = (t / total) * 2 * math.pi
    load = (math.sin(phase - math.pi / 2) * 0.5) + 0.5

    speed_kph = load * 165.0
    rpm = 850 + load * 7200
    ect = 40 + load * 45           # warms with load, never near the 110 limit
    iat = 22 + load * 18
    tps = load * 100
    map_kpa = 30 + load * 71       # naturally aspirated: vacuum at idle
    volts = 13.9 + load * 0.7

    return rpm, speed_kph, ect, iat, tps, map_kpa, volts


def build_frame(can_id: int, t: float, total: float) -> bytes:
    rpm, speed_kph, ect, iat, tps, map_kpa, volts = drive_cycle(t, total)

    if can_id == ID_ENGINE:
        return struct.pack(
            ">HHBB",
            int(rpm), int(speed_kph), gear_for(speed_kph), int(volts * 10),
        )

    if can_id == ID_TEMPS:
        mil = 0
        vtec = 1 if rpm >= 5800 else 0
        return struct.pack(">hhBB", int(iat), int(ect), mil, vtec)

    if can_id == ID_THROTTLE:
        return struct.pack(">HH", int(tps), int(map_kpa * 10))

    # Recognised as Hondata, carrying no dashboard field. Present so the
    # cadence is right and the ignore path gets used.
    return struct.pack(">HH", 0, 0)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--seconds", type=float, default=60.0,
                        help="length of the capture (default 60)")
    parser.add_argument("--interface", default="can0",
                        help="interface name written into the log (default can0)")
    parser.add_argument("-o", "--output", default="sim/drive.log",
                        help="where to write (default sim/drive.log)")
    args = parser.parse_args()

    if args.seconds <= 0:
        parser.error("--seconds must be positive")

    out = Path(args.output)
    out.parent.mkdir(parents=True, exist_ok=True)

    start = time.time()
    frames = 0

    with out.open("w", encoding="utf-8") as handle:
        t = 0.0
        index = 0
        while t < args.seconds:
            can_id = PACKET_CYCLE[index % len(PACKET_CYCLE)]
            data = build_frame(can_id, t, args.seconds)
            handle.write(
                f"({start + t:.6f}) {args.interface} "
                f"{can_id:03X}#{data.hex().upper()}\n"
            )
            frames += 1
            index += 1
            t += FRAME_INTERVAL

    rate = frames / args.seconds / len(PACKET_CYCLE)
    print(f"wrote {frames} frames covering {args.seconds:.0f}s to {out}")
    print(f"  {len(PACKET_CYCLE)} packet IDs at 100Hz, so each channel lands ~{rate:.0f}Hz")
    print()
    print("Replay it with:")
    print(f"  SIGNAL_SOURCE=replay REPLAY_LOG={out} uvicorn server:app --port 8001")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
