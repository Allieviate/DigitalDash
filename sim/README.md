# Replaying CAN logs

`SIGNAL_SOURCE=replay` plays a candump log through the real decoder.
No CAN hardware, no SocketCAN, no kernel modules — so it runs on the
Pi with the engine off, and on any desktop.

```bash
cd backend
SIGNAL_SOURCE=replay REPLAY_LOG=../sim/drive.log uvicorn server:app --port 8001
```

Then the frontend as usual, and `curl localhost:8001/api/source-status`
reports how many frames were parsed, where in the log it is, and which
fields are live.

## Why replay rather than the simulator

`SIGNAL_SOURCE=simulation` generates signals directly, so it never
touches `HondataDecoder` — the part most likely to be wrong, because
it encodes assumptions about Hondata's wire format that have not been
checked against a real bus.

Replay goes through the decoder. A mistake in the packet layout, the
temperature signedness or the gear encoding shows up as a wrong needle
instead of hiding behind a hand-written signal.

`HondataCanSource` and `CanReplaySource` share `DecodedCanSource`, so
the replay is not an imitation of the car's decode path — it is the
same path. `backend/tests/test_source_parity.py` enforces that: it
feeds identical frames to both and requires identical output.

## Phase 5: checking the decoder against the real car

Two assumptions in `hondata_can.py` are still unverified, and only the
car can settle them: whether the temperature fields are really signed,
and whether the gear values on the wire match what KManager shows.

On the Pi, with the engine running:

```bash
candump -l can0                 # writes candump-<date>.log, Ctrl+C to stop
```

Drive it through idle, a pull to redline, each gear, neutral and
reverse, and let it warm up. Then replay that capture:

```bash
cd backend
SIGNAL_SOURCE=replay REPLAY_LOG=../candump-2026-12-10_120000.log \
  REPLAY_LOOP=0 uvicorn server:app --port 8001
```

Compare the dash against what KManager showed at the same moment. A
gear that reads one too low, or a coolant temp that goes negative when
it should climb, is the decoder — and now it is reproducible as many
times as needed, without the engine running.

`REPLAY_LOOP=0` plays the log through once and stops, which is what
you want for a capture of a specific drive. The default loops.

## Environment variables

| Variable | Meaning |
|---|---|
| `SIGNAL_SOURCE=replay` | selects `CanReplaySource` |
| `REPLAY_LOG` | path to the candump log |
| `REPLAY_LOOP` | `0` to play once, `1` to loop (default) |

These are read from the environment, and python-dotenv does not
override a variable already set there — so passing them on the command
line wins without `backend/.env` being touched. For the car that file
must say `SIGNAL_SOURCE=hondata_can`; `scripts/verify_pi.sh` checks it.

## A synthetic log, before the engine exists

```bash
python3 scripts/make_candump.py --seconds 120 -o sim/drive.log
```

Idle → pull to redline → cruise → overrun → idle, with gears, VTEC
above 5800 rpm, and coolant warming under load. It stays short of the
110°C warning threshold, so warning lamps stay off; use
`/api/sim/inject` or `/api/sim/lamp-test` to exercise those.

It **cannot** validate the decoder. Frames are built from the same
field layout the decoder reads, so a mistake there is reproduced at
both ends and cancels out. Only a real capture can settle that, which
is what the section above is for.
