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
cat > "$SANDBOX/autoapp" <<EOF
#!/bin/bash
# The marker matters: the launcher has to capture autoapp's own
# stdout, not merely create a file.
echo "[FakeAutoapp] hello from stdout"
echo "[FakeAutoapp] and from stderr" >&2
# SIGUSR1 is the real autoapp's cue to announce it is taking video
# focus back and then record that it is projecting. Stood in for here
# by the record alone, which is the part the launcher reacts to.
trap 'printf "projecting\n" > "\$FRANK_OPENAUTO_FOCUS"' USR1
trap 'exit 0' TERM INT
while true; do sleep 0.2; done
EOF
chmod +x "$SANDBOX/autoapp"

cat > "$SANDBOX/bin/xdotool" <<EOF
#!/bin/bash
echo "\$*" >> "$SANDBOX/xdotool.log"
# 'search --pid N' is what the launcher uses to find autoapp's windows
[ "\$1" = search ] && { echo 111; echo 222; }
exit 0
EOF
chmod +x "$SANDBOX/bin/xdotool"

export PATH="$SANDBOX/bin:$PATH"
export FRANK_OPENAUTO_STATE="$SANDBOX/state"
export FRANK_AUTOAPP="$SANDBOX/autoapp"
export XDG_CONFIG_HOME="$SANDBOX/config"
export FRANK_OPENAUTO_FOCUS="$SANDBOX/focus"
export FRANK_OPENAUTO_REQUEST="$SANDBOX/request"
export FRANK_XDOTOOL="$SANDBOX/bin/xdotool"

LOG="$SANDBOX/config/openauto/autoapp.log"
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

# ─── autoapp's output has to be retrievable ──────────────────────────────────
head2 "logging"
# openauto configures no log sink, so its output goes to stdout and
# nowhere else - and under systemd it does not reach the journal
# either. Without this redirect the one component hardest to
# reproduce by hand is the one with no log to read.
if [ -f "$LOG" ]; then
    pass "a log is written"
else
    bad "no log at $LOG - autoapp's output is unretrievable"
fi
grep -q "hello from stdout" "$LOG" 2>/dev/null \
    && pass "captures autoapp's stdout" || bad "autoapp's stdout was not captured"
grep -q "and from stderr" "$LOG" 2>/dev/null \
    && pass "captures autoapp's stderr" || bad "autoapp's stderr was not captured"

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

# ─── Android Auto handing the screen back ───────────────────────────────────
head2 "video focus"
# Android Auto's Exit button arrives as a video focus request with
# mode UNFOCUSED. The patched VideoService writes one word to the
# focus file; everything the driver sees follows from this loop
# reading it.
: > "$SANDBOX/xdotool.log"
echo background > "$SANDBOX/focus"
sleep 2.5

grep -q "windowminimize 111" "$SANDBOX/xdotool.log" \
    && pass "minimises autoapp's windows when the phone hands the screen back" \
    || bad "the window was not hidden - the cluster stays covered"
grep -q "windowunmap" "$SANDBOX/xdotool.log" \
    && bad "used windowunmap - it comes back decorated and windowed" \
    || pass "does not unmap (that loses fullscreen on the way back)"
[ "$(state)" = "background" ] \
    && pass "reports 'background' - connected, but not on screen" \
    || bad "state is '$(state)', so the dash keeps its overlay down"

# The heartbeat must not stamp "running" back over it a second later.
sleep 2
[ "$(state)" = "background" ] \
    && pass "stays 'background' across heartbeats" \
    || bad "the heartbeat overwrote it with '$(state)'"

head2 "taking the screen back"
: > "$SANDBOX/xdotool.log"
echo projecting > "$SANDBOX/focus"
sleep 3

[ "$(state)" = "running" ] && pass "reports 'running' again" \
    || bad "state is '$(state)'"
grep -q "windowactivate 111" "$SANDBOX/xdotool.log" \
    && pass "restores the windows with windowactivate" \
    || bad "the window was never restored"

# The cluster has to be allowed to fade to black before Android Auto
# lands on top of it, or the transition is the hard cut it replaces.
first_line="$(head -1 "$SANDBOX/xdotool.log")"
case "$first_line" in
    search*) pass "looked the windows up before touching them" ;;
    *)       bad "unexpected first action: $first_line" ;;
esac

# ─── the cluster's Android Auto button ──────────────────────────────────────
head2 "Android Auto button"
# The dash cannot speak to autoapp. It writes a request, the launcher
# signals autoapp, and autoapp announces the focus change to the
# phone - without which the window comes back frozen, which is what
# happened on the car.
echo background > "$SANDBOX/focus"
sleep 2.5
[ "$(state)" = "background" ] || bad "setup for the button test failed: state is '$(state)'"

: > "$SANDBOX/xdotool.log"
echo projecting > "$SANDBOX/request"     # what the backend writes
sleep 3.5

[ -f "$SANDBOX/request" ] \
    && bad "the request file was not consumed - it would re-signal every tick" \
    || pass "the request is consumed once"
[ "$(cat "$SANDBOX/focus" 2>/dev/null | tr -d '[:space:]')" = "projecting" ] \
    && pass "autoapp was signalled and announced it is projecting" \
    || bad "autoapp never got the signal"
[ "$(state)" = "running" ] \
    && pass "the dash is told Android Auto has the screen again" \
    || bad "state is '$(state)'"
grep -q "windowactivate" "$SANDBOX/xdotool.log" \
    && pass "the window is restored" || bad "the window was never restored"

# A request while Android Auto is already on screen must do nothing.
: > "$SANDBOX/xdotool.log"
echo projecting > "$SANDBOX/request"
sleep 2
grep -q "windowactivate" "$SANDBOX/xdotool.log" \
    && bad "re-activated a window that was already showing" \
    || pass "a stray request while projecting is ignored"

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

# ─── the log keeps one previous run ──────────────────────────────────────────
head2 "log rotation"
rm -f "$SANDBOX/state"; touch "$SANDBOX/phone"
"$LAUNCHER" >"$SANDBOX/log" 2>&1 &
LPID=$!
sleep 1.5
[ -f "$LOG.1" ] && pass "the previous run is kept as .1" \
    || bad "no .1 - the session before last is lost on every start"
if [ "$(grep -c 'hello from stdout' "$LOG" 2>/dev/null)" = "1" ]; then
    pass "the new run starts clean rather than appending forever"
else
    bad "the log is accumulating across runs and will grow without bound"
fi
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
