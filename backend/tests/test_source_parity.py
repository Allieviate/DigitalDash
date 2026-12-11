"""The car's source and the desktop's source must agree.

HondataCanSource and CanReplaySource share DecodedCanSource. That is
what makes the desktop worth trusting: the replay is not an imitation
of the car's decode path, it is the same path.

Sharing it is not self-enforcing, though. Either class could acquire
an override, a field mapping of its own, or a different idea of which
warnings may be derived - and if that happened to the car's class, the
desktop would keep passing, because the desktop never opens a bus.
A dash that works perfectly on Windows and reads wrong on the engine
is the exact failure these tests exist to catch.

So they feed identical frames to both and require identical output.
The live source is driven through its real next_update() with a stand-in
bus, not by poking its decoder, so the batch read and the change
detection are exercised too. No CAN hardware and no python-can needed,
which means this runs on Windows - the point being that divergence is
caught on the desktop, before it reaches the car.
"""

import asyncio
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from sources import CanReplaySource, HondataCanSource  # noqa: E402


# A drive's worth of frames: idle in neutral, then pulling through the
# gears, warming up, VTEC engaging, throttle opening.
FRAME_SEQUENCE = [
    (0x660, "035200000A8B"),   # 850 rpm, 0 kph, neutral, 13.9V
    (0x661, "001600280000"),   # IAT 22, ECT 40, no MIL, no VTEC
    (0x662, "0000012C"),       # TPS 0, MAP 30.0
    (0x663, "00000000"),       # recognised, carries no dash field
    (0x660, "0BB8003C028C"),   # 3000 rpm, 60 kph, raw gear 2, 14.0V
    (0x661, "0019005A0000"),   # IAT 25, ECT 90
    (0x662, "001E02BC"),       # TPS 30, MAP 70.0
    (0x660, "1B58006E058C"),   # 7000 rpm, 110 kph, raw gear 5
    (0x661, "001E00640001"),   # IAT 30, ECT 100, VTEC on
    (0x662, "006403E8"),       # TPS 100, MAP 100.0
    (0x660, "0352000008B"[:12].ljust(12, "0")),  # back toward idle
    (0x667, "0000CCCC"),       # analog channel
]


class FakeMessage:
    def __init__(self, arbitration_id, data):
        self.arbitration_id = arbitration_id
        self.data = data


class FakeBus:
    """Stands in for a SocketCAN bus, one frame per recv().

    Deliberately not a mock with recorded calls. The point is to run
    HondataCanSource's real next_update() - the batch drain, the
    change detection, the field mapping - against something that
    behaves like a bus, so the code under test is the code that runs
    in the car.
    """

    def __init__(self, frames):
        self.frames = list(frames)
        self.transmitted = []

    def recv(self, timeout=None):
        if not self.frames:
            return None
        can_id, payload = self.frames.pop(0)
        return FakeMessage(can_id, bytes.fromhex(payload))

    def send(self, *args, **kwargs):
        # Nothing in the dash may transmit. Recorded rather than
        # raising, so the assertion names the offender.
        self.transmitted.append((args, kwargs))

    def shutdown(self):
        pass


def drive_live(frames):
    """Run the car's source over the frames, one recv at a time."""
    async def run():
        source = HondataCanSource(channel="fake0", batch_limit=1)
        source.bus = FakeBus(frames)
        for _ in range(len(frames)):
            await source.next_update()
        return source

    return asyncio.run(run())


def drive_replay(frames, tmp_path):
    """Run the desktop's source over the same frames, from a log."""
    log = tmp_path / "parity.log"
    log.write_text(
        "\n".join(
            f"({1000.0 + i * 0.01:.6f}) can0 {can_id:03X}#{payload}"
            for i, (can_id, payload) in enumerate(frames)
        ) + "\n",
        encoding="utf-8",
    )

    async def run():
        source = CanReplaySource(str(log), loop=False)
        await source.start()
        for _ in range(len(frames)):
            await source.next_update()
        return source

    return asyncio.run(run())


class TestParity:
    def test_identical_frames_give_identical_signals(self, tmp_path):
        live = drive_live(FRAME_SEQUENCE)
        replay = drive_replay(FRAME_SEQUENCE, tmp_path)

        assert live.signals.model_dump() == replay.signals.model_dump(), (
            "The car's source and the desktop's source disagree about "
            "the same frames. Whichever changed, the desktop can no "
            "longer be trusted to predict the car."
        )

    def test_identical_frames_give_identical_live_fields(self, tmp_path):
        live = drive_live(FRAME_SEQUENCE)
        replay = drive_replay(FRAME_SEQUENCE, tmp_path)

        # live_fields is what dims a gauge the dash cannot vouch for.
        # If the two sources disagree here, the desktop shows a lamp as
        # trustworthy that the car shows as dark, or the reverse.
        assert live.seen_fields == replay.seen_fields

    def test_identical_decoder_statistics(self, tmp_path):
        live = drive_live(FRAME_SEQUENCE)
        replay = drive_replay(FRAME_SEQUENCE, tmp_path)

        assert live.decoder.stats() == replay.decoder.stats()

    def test_both_share_the_derive_rule(self):
        # An override of _derive_available or _apply_decoded on either
        # class is how the two would quietly drift apart, so require
        # them to be the inherited ones.
        for method in ("_derive_available", "_apply_decoded"):
            assert method not in vars(HondataCanSource), (
                f"HondataCanSource overrides {method}; the desktop no "
                "longer exercises what the car runs."
            )
            assert method not in vars(CanReplaySource), (
                f"CanReplaySource overrides {method}; the desktop no "
                "longer exercises what the car runs."
            )

    def test_both_report_the_shared_status_fields(self):
        source = CanReplaySource("x.log")
        shared = {"name", "implemented", "receiving", "seconds_since_frame",
                  "live_fields", "decoder", "error"}
        assert shared <= set(source.status())
        assert shared <= set(HondataCanSource().status())


class TestSilence:
    def test_the_live_source_never_transmits(self):
        # The dash is a passive listener on a bus shared with the
        # engine management. Nothing in it may send.
        bus = FakeBus(FRAME_SEQUENCE)

        async def run():
            source = HondataCanSource(channel="fake0", batch_limit=4)
            source.bus = bus
            for _ in range(len(FRAME_SEQUENCE)):
                await source.next_update()

        asyncio.run(run())
        assert bus.transmitted == [], (
            f"The dash transmitted {len(bus.transmitted)} frame(s). "
            "It must never put anything on the car's bus."
        )

    def test_the_replay_source_has_no_bus_to_transmit_on(self):
        assert not hasattr(CanReplaySource("x.log"), "bus")


class TestBatching:
    def test_a_drained_batch_matches_one_frame_at_a_time(self, tmp_path):
        # The car drains a burst of frames per call; the desktop takes
        # one at a time. The end state must not depend on which.
        one_at_a_time = drive_live(FRAME_SEQUENCE)

        async def run():
            source = HondataCanSource(channel="fake0", batch_limit=32)
            source.bus = FakeBus(FRAME_SEQUENCE)
            while source.bus.frames:
                await source.next_update()
            return source

        drained = asyncio.run(run())
        assert one_at_a_time.signals.model_dump() == drained.signals.model_dump()
        assert one_at_a_time.seen_fields == drained.seen_fields
