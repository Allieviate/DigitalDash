#!/bin/bash
# =============================================================================
# Does this commit still work on the Pi?
#
# Run it after a git pull, before trusting the dash:
#
#     ./scripts/verify_pi.sh              # everything that needs no root
#     sudo -E ./scripts/verify_pi.sh      # adds the live CAN path check
#
# Why this exists.
#
# The desktop sim and the Pi deployment are the same code - one repo,
# one branch. That removes any question of the two drifting apart, but
# it does not make them equivalent, because the desktop never exercises
# the parts that only exist here:
#
#   CanReplaySource reads frames from a file. python-can is never
#   imported, no socket is opened, HondataCanSource._open() is never
#   called, and systemd and X11 are not involved at all.
#
# So a change can pass on Windows and break the car. Everything below
# is a check the desktop structurally cannot perform.
#
# Changes nothing and starts nothing. Exits non-zero if any check fails,
# so it can gate a deployment.
# =============================================================================
set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(dirname "$SCRIPT_DIR")"
cd "$REPO_DIR" || exit 1

PASS=0
FAIL=0
SKIP=0

pass() { echo "  OK    $*"; PASS=$((PASS + 1)); }
bad()  { echo "  FAIL  $*"; FAIL=$((FAIL + 1)); }
skip() { echo "  SKIP  $*"; SKIP=$((SKIP + 1)); }
head2() { echo; echo "--- $*"; }

# The venv's interpreter, falling back to the system one. setup_pi.sh
# creates the venv at backend/venv.
PY="$REPO_DIR/backend/venv/bin/python"
[ -x "$PY" ] || PY="$(command -v python3)"

echo "=== FRANK Pi verification ==="
echo "repo:   $REPO_DIR"
echo "python: $PY"
echo "commit: $(git rev-parse --short HEAD 2>/dev/null || echo unknown) \
on $(git rev-parse --abbrev-ref HEAD 2>/dev/null || echo unknown)"

# ─── 1. python-can ───────────────────────────────────────────────────────────
# The one dependency the desktop does not need. If a requirements.txt
# edit for the desktop's sake dropped it, the sim keeps working and the
# car stops reading the bus.
head2 "python-can"
if "$PY" -c "import can" 2>/dev/null; then
    pass "importable ($("$PY" -c 'import can; print(can.__version__)' 2>/dev/null))"
else
    bad "not importable. The desktop does not need it, the car does.
        Fix:  $PY -m pip install -r backend/requirements.txt"
fi

# ─── 2. Unit tests, parity included ──────────────────────────────────────────
# test_source_parity.py asserts the car's source and the desktop's
# source decode identical frames identically. It runs anywhere, but
# running it here confirms it against this machine's interpreter.
head2 "backend unit tests"
if "$PY" -m pytest backend/tests/test_hondata_can.py \
                   backend/tests/test_source_failures.py \
                   backend/tests/test_replay_source.py \
                   backend/tests/test_source_parity.py \
                   -q >/tmp/frank_pytest.log 2>&1; then
    pass "$(tail -1 /tmp/frank_pytest.log)"
else
    bad "failures below. Full log: /tmp/frank_pytest.log"
    tail -15 /tmp/frank_pytest.log | sed 's/^/        /'
fi

# ─── 3. The signal source this Pi will actually use ──────────────────────────
# The failure this catches: someone runs the desktop sim, it writes a
# replay setting somewhere, and the car boots replaying a log file while
# the engine runs. Replay is selected by environment variable rather
# than by editing .env, so this should never trip - which is exactly
# why it is worth checking.
head2 "signal source"
ENV_FILE="$REPO_DIR/backend/.env"
if [ ! -f "$ENV_FILE" ]; then
    skip "backend/.env not present; the backend will default to 'simulation'.
        For the car:  SIGNAL_SOURCE=auto   (or hondata_can to require CAN)"
else
    SRC="$(grep -E '^[[:space:]]*SIGNAL_SOURCE=' "$ENV_FILE" | tail -1 | cut -d= -f2- | tr -d '"'"'"' \t\r')"
    case "${SRC:-}" in
        hondata_can|can)
            pass "SIGNAL_SOURCE=$SRC" ;;
        auto|can_or_sim|hondata_can_or_sim)
            # The latching source, and the right answer for a car that
            # is still being built. It runs the simulator until a real
            # frame decodes and then CAN owns the dash permanently - it
            # cannot fall back, which is the property that matters.
            #
            # This used to fail here, which pushed people toward
            # hondata_can. On a bench with no engine that shows a dash
            # of dashes, so the dash cannot be proven before it goes in
            # the car. Failing the safe option is how you get talked
            # into the unsafe one.
            pass "SIGNAL_SOURCE=$SRC (latching: simulator until CAN is heard, then CAN permanently)" ;;
        replay|candump)
            bad "SIGNAL_SOURCE=$SRC - this Pi would replay a LOG FILE, not the engine.
        Fix:  set SIGNAL_SOURCE=auto in backend/.env" ;;
        simulation|simulator|sim|"")
            bad "SIGNAL_SOURCE='${SRC:-unset}' - the dash would show a simulated
        engine while the real one runs. Fix: SIGNAL_SOURCE=hondata_can" ;;
        *)
            bad "SIGNAL_SOURCE='$SRC' is not a name the backend recognises;
        it will produce no data. Expected: hondata_can" ;;
    esac
fi

# ─── 4. systemd units ────────────────────────────────────────────────────────
# The units in scripts/ are templates with __PLACEHOLDER__ fields.
# Copying one into place directly instead of running install_units.sh
# leaves the placeholders in, and systemd rejects the file with
# "bad unit file setting" - which has already happened twice.
head2 "systemd units"
UNITS_FOUND=0
for unit in frank-can frank-backend frank-frontend frank-display frank-kiosk; do
    if ! systemctl list-unit-files "$unit.service" >/dev/null 2>&1 \
         || ! systemctl cat "$unit.service" >/dev/null 2>&1; then
        continue
    fi
    UNITS_FOUND=$((UNITS_FOUND + 1))
    BODY="$(systemctl cat "$unit.service" 2>/dev/null)"
    if echo "$BODY" | grep -q '__[A-Z_]*__'; then
        bad "$unit.service still contains template placeholders:
        $(echo "$BODY" | grep -o '__[A-Z_]*__' | sort -u | tr '\n' ' ')
        Fix:  ./scripts/install_units.sh    (never 'sudo cp' these)"
    elif echo "$BODY" | grep -qE '^(User=root|Environment=HOME=/home/root)'; then
        bad "$unit.service runs as root with HOME=/home/root, which does not
        exist - X cannot write .Xauthority. Fix: ./scripts/install_units.sh"
    else
        pass "$unit.service looks substituted"
    fi
done
[ "$UNITS_FOUND" -eq 0 ] && skip "no frank-*.service units installed yet (run setup_pi.sh)"

# ─── 5. The live CAN path ────────────────────────────────────────────────────
# The decisive check, and the one the desktop cannot do at all: real
# frames over a real SocketCAN socket, read back through
# HondataCanSource. Uses vcan0 so the actual bus and the running
# services are left completely alone.
head2 "live CAN path (SocketCAN)"
if [ "$(id -u)" -ne 0 ]; then
    skip "needs root to create vcan0. Run:  sudo -E ./scripts/verify_pi.sh"
elif ! command -v ip >/dev/null 2>&1; then
    skip "'ip' not found, so vcan0 cannot be created"
else
    CREATED=0
    if [ ! -e /sys/class/net/vcan0 ]; then
        modprobe vcan 2>/dev/null
        if ip link add dev vcan0 type vcan 2>/dev/null; then
            ip link set up vcan0 2>/dev/null
            CREATED=1
        fi
    fi

    if [ -e /sys/class/net/vcan0 ]; then
        if "$PY" "$SCRIPT_DIR/can_loopback_check.py" vcan0; then
            pass "frames round-tripped through SocketCAN and decoded correctly"
        else
            bad "the live CAN path is broken on this machine (details above).
        The desktop sim cannot catch this - it never opens a socket."
        fi
    else
        skip "could not create vcan0. Is the vcan module available?
        Try:  sudo modprobe vcan && dmesg | tail"
    fi

    # Leave the machine as it was found.
    [ "$CREATED" -eq 1 ] && ip link delete vcan0 2>/dev/null
fi

# ─── 6. Frontend build ───────────────────────────────────────────────────────
# The Pi serves a prebuilt bundle; the desktop runs the dev server and
# never needs one. So a frontend change can look right on Windows and
# leave the Pi serving the previous build.
head2 "frontend build"
BUILD="$REPO_DIR/frontend/build/index.html"
if [ ! -f "$BUILD" ]; then
    bad "frontend/build is missing; there is nothing for the Pi to serve.
        Fix:  cd frontend && npm run build"
else
    NEWER="$(find "$REPO_DIR/frontend/src" -newer "$BUILD" -type f 2>/dev/null | head -5)"
    if [ -n "$NEWER" ]; then
        bad "frontend/src is newer than the build - the Pi is serving stale code:
$(echo "$NEWER" | sed 's/^/          /')
        Fix:  cd frontend && npm run build"
    else
        pass "build is newer than src"
    fi
fi

# ─── Android Auto launcher ───────────────────────────────────────────────────
#
# frank-openauto.service runs /usr/local/bin/openauto-launcher, which
# install_openauto.sh used to put there as a copy. A copy has no
# version and nothing compares it to anything, so a change to the
# launcher could be committed, pulled onto the Pi and still not be
# what ran - which is exactly what happened to the screen-handoff
# fade. It is a symlink now, and this says so when it is not.
head2 "Android Auto launcher"
INSTALLED_LAUNCHER=/usr/local/bin/openauto-launcher
LAUNCHER_SRC="$REPO_DIR/scripts/openauto-launcher"

if [ ! -e "$INSTALLED_LAUNCHER" ]; then
    skip "$INSTALLED_LAUNCHER is not installed (no Android Auto on this Pi)"
elif [ ! -f "$LAUNCHER_SRC" ]; then
    bad "$LAUNCHER_SRC is missing from the repo"
elif [ -L "$INSTALLED_LAUNCHER" ] \
     && [ "$(readlink -f "$INSTALLED_LAUNCHER")" = "$(readlink -f "$LAUNCHER_SRC")" ]; then
    pass "launcher is linked to the repo - a git pull is enough"
elif cmp -s "$INSTALLED_LAUNCHER" "$LAUNCHER_SRC"; then
    pass "launcher is a copy, but it matches the repo"
else
    bad "the installed launcher differs from the repo - the Pi is running
        old code and a git pull will not change that:
          installed  $INSTALLED_LAUNCHER
          repo       $LAUNCHER_SRC
        Fix:  sudo ln -sfn $LAUNCHER_SRC $INSTALLED_LAUNCHER"
fi

# ─── xdotool ─────────────────────────────────────────────────────────────────
#
# openauto-launcher minimises and restores autoapp's windows with it
# when Android Auto hands the screen back. Without it the Exit button
# leaves a black rectangle over the cluster, exactly as it did before
# any of this was built - and nothing else would say why.
head2 "xdotool"
if command -v xdotool >/dev/null 2>&1; then
    pass "installed - Android Auto's Exit button can hand the screen back"
else
    bad "not installed. Android Auto's Exit button will leave the screen
        black instead of showing the cluster.
        Fix:  sudo apt-get install -y xdotool"
fi

# ─── Summary ─────────────────────────────────────────────────────────────────
echo
echo "=== $PASS passed, $FAIL failed, $SKIP skipped ==="
if [ "$FAIL" -gt 0 ]; then
    echo "Do not trust this commit on the car until the failures above are fixed."
    exit 1
fi
if [ "$SKIP" -gt 0 ]; then
    echo "Skipped checks were not run; re-run with sudo -E to cover the CAN path."
fi
echo "Nothing failed."
exit 0
