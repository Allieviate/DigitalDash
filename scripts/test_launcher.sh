#!/bin/bash
# =============================================================================
# openauto-launcher, driven against a fake phone and a fake autoapp.
#
# The launcher decides two things nothing else can: when Android Auto
# gets the screen back off the cluster, and what the dash is told
# about it. Both have now been got wrong in ways that looked fine:
#
#   the watchdog nearly killed autoapp mid-handshake, because the
#   phone genuinely disappears for about a second while it switches
#   into accessory mode
#
#   write_state "running" was written once and never refreshed, so
#   every session longer than the reader's thirty-second expiry
#   reported that nothing was on screen. The fade never noticed,
#   because it only needs states that are written at the moment they
#   matter. The media slot did.
#
# Neither is visible by reading the script, and both are cheap to
# catch by running it. No phone, no Pi and no openauto build needed -
# lsusb and autoapp are both stood in for.
#
#   ./scripts/test_launcher.sh
# =============================================================================
set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LAUNCHER="$SCRIPT_DIR/openauto-launcher"

PASS=0
FAIL=0
pass() { echo "  OK    $*"; PASS=$((PASS + 1)); }
bad()  { echo "  FAIL  $*"; FAIL=$((FAIL + 1)); }
head2() { echo; echo "--- $*"; }

SANDBOX="$(mktemp -d)"
trap 'rm -rf "$SANDBOX"; pkill -f "$SANDBOX/autoapp" 2>/dev/null' EXIT

# A phone that is present exactly when $SANDBOX/phone exists.
mkdir -p "$SANDBOX/bin"
cat > "$SANDBOX/bin/lsusb" <<EOF
#!/bin/bash
[ -f "$SANDBOX/phone" ] && echo "Bus 001 Device 005: ID 18d1:2d01 Google Inc. Nexus"
echo "Bus 001 Device 001: ID 1d6b:0002 Linux Foundation root hub"
EOF
chmod +x "$SANDBOX/bin/lsusb"

# An autoapp that does nothing but stay alive until it is told not to.
cat > "$SANDBOX/autoapp" <<'EOF'
#!/bin/bash
trap 'exit 0' TERM INT
while true; do sleep 0.2; done
EOF
chmod +x "$SANDBOX/autoapp"

export PATH="$SANDBOX/bin:$PATH"
export FRANK_OPENAUTO_STATE="$SANDBOX/state"
export FRANK_AUTOAPP="$SANDBOX/autoapp"
export XDG_CONFIG_HOME="$SANDBOX/config"

state() { cat "$SANDBOX/state" 2>/dev/null; }
state_age() {
    local now mtime
    now=$(date +%s)
    mtime=$(stat -c %Y "$SANDBOX/state" 2>/dev/null || echo 0)
    echo $((now - mtime))
}
stop_all() {
    kill "${1:-0}" 2>/dev/null
    pkill -f "$SANDBOX/autoapp" 2>/dev/null
    wait "${1:-0}" 2>/dev/null
    sleep 0.4
}

# ─── the screen is claimed before autoapp can draw on it ─────────────────────
head2 "taking the screen"
rm -f "$SANDBOX/state"; touch "$SANDBOX/phone"
"$LAUNCHER" >"$SANDBOX/log" 2>&1 &
LPID=$!
sleep 0.2
first="$(state)"
if [ "$first" = "starting" ] || [ "$first" = "running" ]; then
    pass "state is '$first' within 200ms, before autoapp can map a window"
else
    bad "state was '$first', expected starting or running"
fi

sleep 1.5
[ "$(state)" = "running" ] && pass "settles on running" \
    || bad "expected running, got '$(state)'"

# ─── the regression: running has to stay true ────────────────────────────────
head2 "running does not go stale"
# The reader expires the file after 30s. Nothing here waits that long;
# what matters is that the mtime keeps moving while autoapp is up,
# which is the property that was missing.
before="$(stat -c %Y "$SANDBOX/state")"
sleep 3
after="$(stat -c %Y "$SANDBOX/state")"
if [ "$after" -gt "$before" ]; then
    pass "state file is refreshed while autoapp runs (mtime moved ${before} -> ${after})"
else
    bad "state file was not refreshed in 3s - a session outliving the
        reader's expiry will report an empty screen"
fi

age="$(state_age)"
if [ "$age" -le 3 ]; then
    pass "state is ${age}s old, well inside the reader's 30s expiry"
else
    bad "state is ${age}s old; the reader will treat it as idle"
fi

# ─── a real unplug ───────────────────────────────────────────────────────────
head2 "giving the screen back"
rm -f "$SANDBOX/phone"
saw_releasing=no
for _ in $(seq 1 60); do
    sleep 0.2
    [ "$(state)" = "releasing" ] && saw_releasing=yes
    kill -0 $LPID 2>/dev/null || break
done
[ "$saw_releasing" = yes ] && pass "announced 'releasing' before killing autoapp" \
    || bad "never announced releasing; the dash cannot time its fade"
[ "$(state)" = "idle" ] && pass "ends on idle" || bad "ended on '$(state)'"
pgrep -f "$SANDBOX/autoapp" >/dev/null && bad "autoapp survived the unplug" \
    || pass "autoapp was shut down"
stop_all $LPID

# ─── the handshake must not look like an unplug ──────────────────────────────
head2 "handshake tolerance"
for gap in 1 2; do
    rm -f "$SANDBOX/state"; touch "$SANDBOX/phone"
    "$LAUNCHER" >"$SANDBOX/log" 2>&1 &
    LPID=$!
    sleep 1.5
    rm -f "$SANDBOX/phone"; sleep "$gap"; touch "$SANDBOX/phone"
    sleep 2
    if kill -0 $LPID 2>/dev/null; then
        pass "survived a ${gap}s gap - the phone re-enumerating is not an unplug"
    else
        bad "a ${gap}s gap killed Android Auto mid-handshake"
    fi
    stop_all $LPID
done

# ─── setup mode ──────────────────────────────────────────────────────────────
head2 "options window (--setup)"
rm -f "$SANDBOX/state" "$SANDBOX/phone"
"$LAUNCHER" --setup >"$SANDBOX/log" 2>&1 &
LPID=$!
sleep 1.5
[ "$(state)" = "running" ] && pass "claims the screen" || bad "state is '$(state)'"

before="$(stat -c %Y "$SANDBOX/state")"
sleep 3
[ "$(stat -c %Y "$SANDBOX/state")" -gt "$before" ] \
    && pass "heartbeats too - an options window left open stays reported" \
    || bad "setup mode does not refresh; a window open past the expiry reads as idle"

# No phone at all, and it must stay up anyway: the watchdog exists to
# notice a phone leaving, and there was never one here.
sleep 3
kill -0 $LPID 2>/dev/null && pass "no watchdog in setup mode" \
    || bad "setup window was shut down by the watchdog"

pkill -f "$SANDBOX/autoapp" 2>/dev/null       # the user pressing Exit
sleep 1.5
[ "$(state)" = "idle" ] && pass "releases the screen when the window closes" \
    || bad "state stayed '$(state)' after the window closed"
stop_all $LPID

echo
echo "=== $PASS passed, $FAIL failed ==="
[ "$FAIL" -eq 0 ] || exit 1
