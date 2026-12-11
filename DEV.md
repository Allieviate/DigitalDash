# Running the dash without the Pi

The whole stack runs on a normal desktop. You get a live dash in a
browser tab, with fake-but-honest data from the bench simulator, and no
Raspberry Pi, no CAN HAT and no car involved.

This is the better loop for UI work. `npm start` reloads the browser the
moment you save a file, where the Pi needs a two-minute `npm run build`
and a kiosk restart to show the same change.

## What works off the Pi, and what does not

| | Desktop | Needs the Pi |
|---|---|---|
| Gauges, warning lamps, shift lights, boot sequence | yes | |
| Settings, edit mode, widget drag and drop | yes | |
| Simulator, fault injection, lamp test | yes | |
| CAN decoder tests | yes | |
| Reading a real KPro over CAN | | yes |
| Android Auto / OpenAuto | | yes |
| Kiosk, systemd units, boot splash | | yes |

## One-time setup

From the repo root. On Windows use Git Bash; the commands are the same
apart from the venv path, noted below.

**Backend**

```bash
cd backend
python3 -m venv venv
source venv/bin/activate          # Windows Git Bash: source venv/Scripts/activate
pip install -r requirements.txt
```

Seven packages, a few seconds. No database — device preferences live in
a local JSON file.

**Frontend**

```bash
cd frontend
npm install --legacy-peer-deps
```

The legacy flag is needed: React 19 against some older peer ranges.

Then create `frontend/.env` with one line, the same as on the Pi:

```
REACT_APP_BACKEND_URL=http://localhost:8001
```

Without it the frontend asks itself for data instead of the backend, and
every gauge sits at its default — which looks like a healthy idling
engine and is the single most misleading failure in the project.

`backend/.env` is optional on a desktop. `SIGNAL_SOURCE` defaults to
`simulation`, so demo mode is already the default.

## Running it

Two terminals.

```bash
# terminal 1
cd backend && source venv/bin/activate
uvicorn server:app --port 8001 --reload
```

```bash
# terminal 2
cd frontend && npm start
```

A browser opens on `http://localhost:3000`. Boot sequence, then the
dash, with the needles sweeping through the simulator's drive cycle.

Both have hot reload: `--reload` restarts uvicorn when you save a Python
file, `npm start` refreshes the browser when you save a JSX file.

## Driving the simulator

The bench harness exists so every gauge and every warning lamp can be
exercised without an engine. Same endpoints as on the Pi.

```bash
# light every warning lamp at once for 15 seconds
curl -X POST localhost:8001/api/sim/lamp-test \
  -H 'Content-Type: application/json' -d '{"seconds": 15}'

# hold the revs where you can look at the shift lights properly
curl -X POST localhost:8001/api/sim/inject \
  -H 'Content-Type: application/json' -d '{"overrides": {"rpm": 7900}}'

# force an overheat - note this sets the temperature, and the lamp is
# derived from it, the same path the real car will take
curl -X POST localhost:8001/api/sim/inject \
  -H 'Content-Type: application/json' -d '{"overrides": {"coolant_temp_c": 118}}'

# back to the normal drive cycle
curl -X POST localhost:8001/api/sim/clear \
  -H 'Content-Type: application/json' -d '{}'

# what is feeding the dash right now
curl -s localhost:8001/api/source-status
```

Injection is refused with a 409 when the source is not the simulator, so
these cannot be fired at a running engine by accident.

## Tests

The decoder and source tests need no hardware, no network and no running
server:

```bash
cd backend
python3 -m pytest tests/test_hondata_can.py tests/test_source_failures.py -q
```

41 tests, well under a second. Worth running before any push that
touches `hondata_can.py` or `sources.py`.

The other three test files (`test_iteration*.py`, `test_bug_fixes*.py`)
are older HTTP integration tests. They need a live server and they still
reference endpoints that have since been removed or were never built
(`/api/settings`, `/api/dhu/device-event`, `/api/dhu/resize`), so they
will fail for reasons that are not bugs.

## Moving a change to the Pi

The loop is unchanged. Commit, push, then on the Pi:

```bash
git pull
cd frontend && npm run build
sudo systemctl restart frank-kiosk
```

Backend-only changes need just `sudo systemctl restart frank-backend`.

**When a `.service` file changed**, there is one extra step, because
`git pull` updates the repo but not `/etc/systemd/system`:

```bash
./scripts/install_units.sh
```

Do not `sudo cp scripts/*.service /etc/systemd/system/`. The units in
this repo are templates carrying `__USER__`, `__HOME__`,
`__PROJECT_DIR__` and `__SERVE_BIN__`; copied unchanged, systemd
rejects them with "Unit frank-kiosk.service has a bad unit file
setting". `install_units.sh` substitutes all four, refuses to install
anything still holding a placeholder, and reloads systemd. It restarts
nothing — you choose what to restart.

`./scripts/install_units.sh --dry-run` prints what it would write
without touching anything.

`setup_pi.sh` installs the same units the same way, but it also runs a
full `apt upgrade`, rebuilds the virtualenv and reinstalls node
modules. Use it for a fresh Pi, not for a unit file change.

A failed build leaves `build/` broken while `serve` keeps handing it
out, so a blank dash straight after a build is almost always the build
rather than the code. Check that `npm run build` ended with
"Compiled successfully" or "Compiled with warnings" — warnings are fine.

Then, before trusting it with the engine running:

```bash
sudo -E ./scripts/verify_pi.sh
```

## Why "it works on the desktop" is not enough

There is one repo and one branch. The desktop sim and the Pi
deployment are the same code, so they cannot drift apart — but they
are not equivalent, because the desktop never executes some of it.

| Code | Desktop | Pi | If it breaks |
|---|---|---|---|
| `hondata_can.py`, `DecodedCanSource`, `signals.py` | yes | yes | both fail — caught on the desktop |
| `server.py`, the whole frontend | yes | yes | both fail — caught on the desktop |
| `HondataCanSource._open`, `_read_batch`, python-can, SocketCAN | **no** | yes | **desktop passes, car fails** |
| `*.service`, `install_units.sh`, `launch_kiosk.sh`, X11 | **no** | yes | **desktop passes, car fails** |
| `frontend/build` (the Pi serves a bundle; the desktop runs the dev server) | **no** | yes | **desktop passes, car serves stale code** |
| `CanReplaySource` | yes | yes | replay only, never the live bus |

The third row is the sharp one. `HondataCanSource` and
`CanReplaySource` both inherit `DecodedCanSource`, which is what makes
the desktop worth trusting — the replay is not an imitation of the
car's decode path, it is the same path. But only the car's class opens
a socket. Break that half and every desktop test still passes.

Two things guard against it:

`backend/tests/test_source_parity.py` feeds identical frames to both
sources and requires identical signals, identical `live_fields` and
identical decoder statistics. It drives the live source through its
real `next_update()` with a stand-in bus, so the batch drain and change
detection are exercised, and it fails if either class acquires its own
`_derive_available` or `_apply_decoded`. It needs no CAN hardware, so
it runs on Windows — divergence is caught on the desktop, before it
reaches the car.

`scripts/verify_pi.sh` covers what no desktop can. It checks that
python-can is installed, runs the unit tests including parity,
verifies `SIGNAL_SOURCE` is not left on `replay` or `simulation`,
checks the installed units for unsubstituted placeholders and the
`User=root` regression, confirms `frontend/build` is not older than
`frontend/src`, and — with `sudo -E` — puts real frames on a `vcan0`
socket and reads them back through `HondataCanSource` itself. It
changes nothing, starts nothing, deletes `vcan0` afterwards if it
created it, and exits non-zero if anything failed.

So the rule for any change: if it touches a row marked **no** above,
the desktop has not tested it. Run `verify_pi.sh` on the Pi.
