# Running FRANK on a desktop

Start here:

```
python sim/run_sim.py setup     # once, needs internet
python sim/run_sim.py           # every time after
```

On Windows you can double-click `sim/run-windows.cmd` instead; it does
both steps. Either way the dash opens at <http://localhost:3000> with
CAN frames replayed from a log, and `Ctrl+C` stops everything.

If something is missing, `python sim/run_sim.py check` lists what and
how to fix it without starting anything.

---

## What this is, and what it is not

It is the real dash software, with real CAN frames going through the
real decoder. The backend, the frontend, `HondataDecoder`,
`DecodedCanSource` and the whole frame-to-needle path are the same
code that runs in the car. Frames arrive at the cadence Hondata really
uses, so the gauges move the way they will move on the engine.

It is **not** an emulated Raspberry Pi. Nothing here runs ARM code.
These parts of the Pi deployment are not exercised at all and still
have to be tested on the hardware:

| Not covered here | Where it has to be tested |
|---|---|
| The systemd units and `install_units.sh` | On the Pi |
| `launch_kiosk.sh`, X11, the boot-to-dash path | On the Pi |
| The CAN HAT, SPI, real bus wiring | On the Pi, engine running |
| OpenAuto / Android Auto | On the Pi, phone plugged in |
| The 12.3" panel's real resolution | On the panel |

That last row is worth doing early. The layout currently assumes
1920×1200 with two fixed 420px gauge pods, and the planned
LA123WF1-SL01 is 1920×720. Resizing the browser window to 1920×720
will show the overflow long before the panel arrives.

## Why replay instead of a simulator

`SIGNAL_SOURCE=simulation` already exists and is useful for checking
that the UI renders. It generates signals directly, though, so it
never touches the decoder — the part most likely to be wrong, because
it encodes assumptions about Hondata's wire format that have not yet
been checked against a real bus.

Replay goes through the decoder. A mistake in the packet layout, the
temperature signedness or the gear encoding shows up as a wrong needle
instead of hiding behind a hand-written signal.

It also needs no CAN hardware, no SocketCAN and no kernel modules, so
it behaves identically on Windows, on a Linux desktop and on the Pi
with the engine off.

## Phase 5: checking the decoder against the real car

The synthetic log is a stand-in. It cannot validate the decoder,
because `scripts/make_candump.py` builds frames from the same field
layout the decoder reads — a mistake in that layout is reproduced at
both ends and cancels out. Two assumptions in `hondata_can.py` are
still unverified and only the car can settle them: whether the
temperature fields are really signed, and whether the gear values on
the wire match what KManager shows.

On the Pi, with the engine running:

```bash
candump -l can0                 # writes candump-<date>.log, Ctrl+C to stop
```

Drive it through idle, a pull to redline, each gear, neutral and
reverse, and let it warm up. Then copy that file to the desktop and
replay it:

```
python sim/run_sim.py --log candump-2026-12-10_120000.log --once
```

Compare the dash against what KManager showed at the same moment. A
gear that reads one too low, or a coolant temp that goes negative when
it should climb, is the decoder — and now it is reproducible on a
desktop, as many times as needed, without the engine running.

`--once` plays the log through and stops rather than looping, which is
what you want for a capture of a specific drive.

## Running from a USB thumb drive

Partly possible, with one real limit.

The drive can carry the repo, the replay log, and portable builds of
Python and Node, so the dash runs on a Windows PC with nothing
installed. Point `run_sim.py` at the portable interpreters and keep
`.venv` on the drive. This works and is genuinely self-contained.

What a thumb drive cannot carry is WSL2 or Docker. Both need
host-level installation and virtualization enabled in firmware, which
is a change to the host machine, not a file you can bring with you.
That matters because WSL2 is the only practical way to test the bash
scripts and systemd units on Windows — and even then, WSL2 ships no
SocketCAN support, so `vcan` needs a custom-built kernel. That is a
lot of work to reach a place the replay source already reaches more
directly.

So: the thumb drive is for running the dash anywhere. Testing the Pi's
boot and service machinery stays on the Pi.

## Environment variables

The sim passes these to the child processes and **never writes
`backend/.env`**. python-dotenv does not override variables already in
the environment, so passing them wins — and a sim run therefore cannot
leave the Pi configured to replay a log the next time it starts in the
car.

| Variable | Meaning |
|---|---|
| `SIGNAL_SOURCE=replay` | selects `CanReplaySource` |
| `REPLAY_LOG` | path to the candump log |
| `REPLAY_LOOP` | `0` to play once, `1` to loop (default) |
| `FRANK_DATA_DIR` | kept under `sim/data/` so saved devices stay separate |

To run the backend alone, without the frontend:

```bash
cd backend
SIGNAL_SOURCE=replay REPLAY_LOG=../sim/drive.log uvicorn server:app --port 8001
```

Then `curl localhost:8001/api/source-status` reports how many frames
were parsed, where in the log it is, and which fields are live.

## Generating a different synthetic log

```
python scripts/make_candump.py --seconds 300 -o sim/long-drive.log
```

The cycle is idle → pull to redline → cruise → overrun → idle, with
gears, VTEC above 5800 rpm, and coolant warming under load. It stays
well short of the 110°C warning threshold, so warning lamps stay off;
to exercise those, use `/api/sim/inject` or `/api/sim/lamp-test`.

## Branch

This lives on `sim/pi-on-windows`, branched from `Version-3`. The
replay source is Phase 5 work and belongs in `Version-3` eventually;
the desktop runner can stay here as long as it is useful.
