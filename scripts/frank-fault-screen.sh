#!/bin/bash
#
# THE DASH DID NOT START.
#
# Shown when frank-kiosk exhausts its restart limit. A black screen is
# the furniture version of a gauge reading a default: it asserts
# nothing and could mean anything - a dead backlight, an unplugged
# HDMI, a flat battery, or software. Saying which half is broken is
# the whole point of drawing anything at all.
#
# ---------------------------------------------------------------------
# WHY THIS TAKES A CONSOLE OF ITS OWN, which is the third design this
# file has had and the first that was ever seen on the panel.
#
# The first drew the logo with fbi and fell back to text. It could not
# have worked - a backgrounded renderer under Type=oneshot is killed
# when the main process exits, fbi needs the video group this unit
# does not grant, and nothing installs fbi or the png it looked for.
#
# The second wrote straight to /dev/tty1, and on the owner's Pi it
# produced NOTHING while reporting success. The whole chain was
# correct: the kiosk gave up after five tries, OnFailure fired, this
# script ran, the write to /dev/tty1 succeeded, systemd logged
# status=0/SUCCESS. The panel stayed black.
#
# The reason is that frank-kiosk only WANTS frank-display - it does
# not own it. launch_kiosk.sh runs Chromium with
# --ozone-platform=wayland, so when the kiosk dies the compositor is
# still running and still holding the display. Text written to a
# virtual console cannot appear while a live compositor holds the DRM
# master. Everything was writing to the right place; something else
# was on top of it.
#
# Diagnosed on the hardware, and every guess before it was wrong:
# console blanking is off (consoleblank=0), there is no getty on tty1
# (inactive), and the console is tty1 and not tty3. The thing that
# worked was `chvt 2`, which showed a login prompt - because switching
# virtual consoles pushes the compositor's console to the background.
#
# So: allocate a FREE console, switch to it, and draw there. Confirmed
# on the panel before this was written - the text appeared instantly.
# ---------------------------------------------------------------------

set -uo pipefail

# Absolute paths. A unit's PATH does not include /bin or /sbin on this
# Pi - it is merged-usr tainted and systemd's own Environment= shows
# /usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin - so a bare name
# that resolves on a developer's machine can fail here.
find_bin() {
    for candidate in "$@"; do
        [ -x "$candidate" ] && { printf '%s' "$candidate"; return 0; }
    done
    return 1
}

OPENVT="$(find_bin /usr/bin/openvt /bin/openvt)" || OPENVT=""
FGCONSOLE="$(find_bin /usr/bin/fgconsole /bin/fgconsole)" || FGCONSOLE=""
FALLBACK_TTY=/dev/tty1

# WHERE THE DISPLAY WAS, so it can be given back.
#
# openvt -s switches the panel to the new console and does NOT switch
# back when its command ends. Found the hard way: after the fault
# screen was stopped and the kiosk restarted, frank-kiosk was
# active(running) with chromium as its main process and the panel
# still showed nothing, because the display was sitting on the
# console this unit had taken. `chvt 1` brought the dash straight
# back.
#
# Taking over the screen while the dash is dead is the entire point.
# Keeping it after the dash recovers is not, and a fault screen that
# has to be manually chvt'd away from is a second failure wearing the
# first one's coat.
#
# Recorded to /run rather than held in a variable because the
# switch-back runs from ExecStopPost=, which is a separate process.
# /run is root-owned and tmpfs, so it is empty again after a reboot -
# which is correct, since a console number does not survive one.
PREV_VT_FILE=/run/frank-fault-screen.prev-vt
if [ -n "$FGCONSOLE" ] && PREV_VT="$("$FGCONSOLE" 2>/dev/null)"; then
    printf '%s' "$PREV_VT" > "$PREV_VT_FILE" 2>/dev/null \
        || echo "frank-fault-screen: could not record the previous console" >&2
else
    echo "frank-fault-screen: could not read the current console;" \
         "the switch back will fall back to tty1" >&2
fi

# The message, built once into a plain string.
#
# NOT an exported function. A `draw` function exported with `export
# -f` does reach a child bash, and it was written that way first -
# but if it ever failed to cross, the child would print nothing and
# then `sleep infinity` would hold a BLANK console open for ever.
# That is this file's own bug a fourth time: a blank panel that looks
# like a working fault screen. A string passed as an argument either
# arrives or the command fails loudly.
MESSAGE="$(
    printf '\033[2J\033[H'          # clear, home
    printf '\033[?25l'              # hide the cursor
    printf '\n\n'
    printf '\033[1;31m'             # bright red
    printf '    THE DASH DID NOT START\n\n'
    printf '\033[0;37m'             # grey
    printf '    It tried five times. Gauges are not being shown.\n\n'
    printf '    The car is fine. This is the display, not the engine.\n\n\n'
    printf '\033[0;90m'
    printf '    Turn the key off and on to try again.\n'
    printf '    systemctl status frank-kiosk   for why\n'
    printf '\033[0m'
)"

# stderr goes to the journal, so anything said here lands in
# `systemctl status frank-fault-screen`.
#
# THIS MATTERS MORE THAN IT LOOKS. The previous version ended with
#
#     } > "$TTY" 2>/dev/null || true
#     exit 0
#
# which discarded every possible failure and exited 0 regardless. That
# is how a blank panel reported status=0/SUCCESS for an hour. For the
# one unit whose entire job is to say that something broke, reporting
# success unconditionally is exactly backwards. It still exits 0 - a
# failure handler that itself enters `failed` helps nobody - but the
# reason now goes where someone will find it.
if [ -z "$OPENVT" ]; then
    echo "frank-fault-screen: openvt not found; falling back to $FALLBACK_TTY," \
         "which will NOT be visible if a compositor still holds the display" >&2
    if printf '%s' "$MESSAGE" > "$FALLBACK_TTY" 2>/dev/null; then
        echo "frank-fault-screen: wrote to $FALLBACK_TTY" >&2
    else
        echo "frank-fault-screen: could not write to $FALLBACK_TTY either;" \
             "nothing was shown" >&2
    fi
    exit 0
fi

# -s switches to the new console, -w waits for the command to finish.
#
# The command has to BLOCK, and the unit has to be Type=simple, so the
# message stays on screen. A oneshot that prints and exits would have
# its console deallocated and switched away from immediately - the
# same cgroup-kill that silently defeated the fbi branch. This unit
# being `active` means precisely "the fault screen is on the panel",
# which is an honest thing for its status to say.
if ! "$OPENVT" -s -w -- /bin/bash -c 'printf "%s" "$1"; exec sleep infinity' \
        frank-fault-screen "$MESSAGE"; then
    echo "frank-fault-screen: openvt failed; the panel was not changed" >&2
    exit 0
fi
exit 0
