"""Tests for CanReplaySource.

The replay source is what Phase 5 will use to check the decoder
against a real capture, so it has to be trustworthy itself: a replay
that silently dropped frames, or invented them, would launder a
decoder bug into a clean bill of health.
"""

import asyncio
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from hondata_can import ID_ENGINE, ID_TEMPS  # noqa: E402
from sources import CanReplaySource, NullSource, create_source  # noqa: E402


# A KPro engine packet: 3000 rpm, 60 kph, raw gear 2 (= third), 14.0V
ENGINE_FRAME = "0BB8003C028C"
# IAT 25C, ECT 90C, no MIL, no VTEC
TEMPS_FRAME = "0019005A0000"


def write_log(tmp_path, lines, name="capture.log"):
    path = tmp_path / name
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return path


class TestParseLine:
    def test_logged_format(self):
        parsed = CanReplaySource.parse_line(
            "(1763000000.123456) can0 660#0BB8003C028C"
        )
        assert parsed is not None
        timestamp, can_id, data = parsed
        assert timestamp == pytest.approx(1763000000.123456)
        assert can_id == ID_ENGINE
        assert data == bytes.fromhex(ENGINE_FRAME)

    def test_terminal_format(self):
        parsed = CanReplaySource.parse_line(
            "  can0  661   [6]  00 19 00 5A 00 00"
        )
        assert parsed is not None
        timestamp, can_id, data = parsed
        assert timestamp is None
        assert can_id == ID_TEMPS
        assert data == bytes.fromhex(TEMPS_FRAME)

    @pytest.mark.parametrize("line", [
        "",
        "\n",
        "# a comment",                        # reads as ID 0x0A if unguarded
        "(not-a-number) can0 660#0BB8",
        "can0",
        "(1763000000.0) can0 ZZZ#0BB8",
        "(1763000000.0) can0 660#NOTHEX",
        "(1763000000.0) can0 660#0BB",        # odd number of hex digits
        "(1763000000.0) can0 660#",           # no payload
        "(1763000000.0) can0 66#0BB8",        # identifier too narrow
    ])
    def test_junk_is_rejected_not_guessed(self, line):
        # A line we cannot read must not become a frame. Inventing one
        # would put fabricated data on the gauges.
        assert CanReplaySource.parse_line(line) is None


class TestLoading:
    def test_missing_file_produces_nothing(self, tmp_path):
        src = CanReplaySource(str(tmp_path / "nope.log"))
        asyncio.run(src.start())
        assert src.frames == []
        assert "no such file" in src.last_error
        assert src.status()["receiving"] is False

    def test_empty_file_produces_nothing(self, tmp_path):
        path = write_log(tmp_path, ["", "# nothing here"])
        src = CanReplaySource(str(path))
        asyncio.run(src.start())
        assert src.frames == []
        assert "no CAN frames" in src.last_error

    def test_offsets_are_relative_to_first_frame(self, tmp_path):
        path = write_log(tmp_path, [
            f"(1000.000000) can0 660#{ENGINE_FRAME}",
            f"(1000.070000) can0 660#{ENGINE_FRAME}",
            f"(1000.140000) can0 660#{ENGINE_FRAME}",
        ])
        src = CanReplaySource(str(path))
        asyncio.run(src.start())
        offsets = [round(f[0], 4) for f in src.frames]
        assert offsets == [0.0, 0.07, 0.14]

    def test_untimestamped_frames_get_hondata_spacing(self, tmp_path):
        path = write_log(tmp_path, [
            "can0 660 [6] 0B B8 00 3C 02 8C",
            "can0 661 [6] 00 19 00 5A 00 00",
        ])
        src = CanReplaySource(str(path))
        asyncio.run(src.start())
        assert [round(f[0], 4) for f in src.frames] == [0.0, 0.01]

    def test_junk_lines_do_not_abort_the_load(self, tmp_path):
        path = write_log(tmp_path, [
            f"(1000.0) can0 660#{ENGINE_FRAME}",
            "garbage that is not a frame",
            f"(1000.07) can0 661#{TEMPS_FRAME}",
        ])
        src = CanReplaySource(str(path))
        asyncio.run(src.start())
        assert len(src.frames) == 2


class TestReplay:
    def test_frames_reach_the_signals(self, tmp_path):
        path = write_log(tmp_path, [
            f"(1000.0) can0 660#{ENGINE_FRAME}",
            f"(1000.0) can0 661#{TEMPS_FRAME}",
        ])

        async def run():
            src = CanReplaySource(str(path), loop=False)
            await src.start()
            last = None
            for _ in range(len(src.frames)):
                update = await src.next_update()
                if update is not None:
                    last = update
            return last

        signals = asyncio.run(run())
        assert signals is not None
        assert signals.rpm == 3000
        assert signals.speed_mph == pytest.approx(60 / 1.609344, abs=0.01)
        assert signals.gear == 3            # raw 2 -> third
        assert signals.coolant_temp_c == 90
        assert signals.intake_air_temp_c == 25
        assert signals.battery_voltage == pytest.approx(14.0)

    def test_derived_warnings_follow_their_inputs(self, tmp_path):
        # ECT 120C, which is over COOLANT_WARN_C.
        hot = "00190078 0000".replace(" ", "")
        path = write_log(tmp_path, [f"(1000.0) can0 661#{hot}"])

        async def run():
            src = CanReplaySource(str(path), loop=False)
            await src.start()
            return await src.next_update(), src

        signals, src = asyncio.run(run())
        assert signals.coolant_temp_c == 120
        assert signals.high_coolant is True
        assert "high_coolant" in src.seen_fields
        # Nothing carried oil pressure, so it must not be asserted
        # healthy from the model default.
        assert "oil_pressure_warning" not in src.seen_fields

    def test_loop_wraps_without_losing_position(self, tmp_path):
        path = write_log(tmp_path, [
            f"(1000.00) can0 660#{ENGINE_FRAME}",
            f"(1000.01) can0 661#{TEMPS_FRAME}",
        ])

        async def run():
            src = CanReplaySource(str(path), loop=True)
            await src.start()
            for _ in range(5):            # more passes than frames
                await src.next_update()
            return src

        src = asyncio.run(run())
        assert src._index == 1            # wrapped twice, still playing
        assert src.decoder.stats()["decode_errors"] == 0

    def test_no_loop_stops_at_the_end(self, tmp_path):
        path = write_log(tmp_path, [f"(1000.0) can0 660#{ENGINE_FRAME}"])

        async def run():
            src = CanReplaySource(str(path), loop=False)
            await src.start()
            await src.next_update()
            return src

        src = asyncio.run(run())
        assert src.frames == []

    def test_never_transmits(self, tmp_path):
        # The replay source has no bus at all, which is the point: it
        # cannot put a frame on a car's network even by mistake.
        src = CanReplaySource(str(tmp_path / "x.log"))
        assert not hasattr(src, "bus")


class TestWiring:
    def test_create_source_without_a_log_refuses_to_guess(self, monkeypatch):
        monkeypatch.delenv("REPLAY_LOG", raising=False)
        src = create_source("replay")
        assert isinstance(src, NullSource)
        assert "REPLAY_LOG" in src.status()["reason"]

    def test_create_source_builds_a_replay(self, monkeypatch, tmp_path):
        path = write_log(tmp_path, [f"(1000.0) can0 660#{ENGINE_FRAME}"])
        monkeypatch.setenv("REPLAY_LOG", str(path))
        src = create_source("replay")
        assert isinstance(src, CanReplaySource)
        assert src.loop is True

    @pytest.mark.parametrize("value,expected", [
        ("0", False), ("false", False), ("no", False),
        ("1", True), ("yes", True), ("", True),
    ])
    def test_replay_loop_env_var(self, monkeypatch, tmp_path, value, expected):
        path = write_log(tmp_path, [f"(1000.0) can0 660#{ENGINE_FRAME}"])
        monkeypatch.setenv("REPLAY_LOG", str(path))
        monkeypatch.setenv("REPLAY_LOOP", value)
        assert create_source("replay").loop is expected
