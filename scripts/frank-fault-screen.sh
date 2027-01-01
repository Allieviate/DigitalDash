#!/usr/bin/env bash
# The dash gave up. Say so on the panel.
#
# WHY THIS EXISTS
#
# frank-kiosk already retries: Restart=on-failure, RestartSec=5,
# StartLimitBurst=5 over 60 seconds. A hiccup fixes itself. What was
# missing is the fifth failure - systemd marks the unit failed and
# stops trying, and with console=tty3 hiding the boot log there is
# nothing on the panel at all. A black screen that looks identical to
# a dead backlight or an unplugged HDMI.
#
# The owner's reference: the PlayStation 2's "can't read disc"
# screen. It kept the same frame the console always drew and changed
# what it said, so a scratched disc did not look like a broken
# machine.
#
# THE RULE THIS FOLLOWS, which is the project's oldest: a gauge
# reading a default is worse than one reading nothing. A black screen
# is the furniture version of that - it asserts nothing and could mean
# anything. Saying "the dash did not start" is strictly more
# information, and it is true.
#
# WHAT IT DOES NOT DO: retry. systemd owns that, and it has already
# finished trying by the time this runs. A script that retried here
# would be a second restart policy disagreeing with the first.

set -uo pipefail

TTY=/dev/tty1
LOGO=/usr/local/lib/frank/fault.png

# fbi if it is there, plain text if it is not.
#
# Not a preference - a fallback. The thing that just failed is the
# web stack, so the fault screen must not depend on any of it, and
# installing a package to report a failure is a dependency added at
# exactly the wrong moment. Plain text on a VT needs nothing that is
# not already in the kernel.
if command -v fbi >/dev/null 2>&1 && [ -f "$LOGO" ]; then
    fbi -T 1 -noverbose -a "$LOGO" >/dev/null 2>&1 &
    exit 0
fi

# Plain text. Centred roughly by padding; a VT is 80 columns at the
# default font and exact centring is not worth a dependency.
{
    printf '\033[2J\033[H'          # clear, home
    printf '\033[?25l'              # hide the cursor
    printf '\n\n\n\n\n\n'
    printf '\033[1;31m'             # bright red
    printf '                    THE DASH DID NOT START\n\n'
    printf '\033[0;37m'             # grey
    printf '          It tried five times. Gauges are not being shown.\n\n'
    printf '          The car is fine. This is the display, not the engine.\n\n\n'
    printf '\033[0;90m'
    printf '          Turn the key off and on to try again.\n'
    printf '          systemctl status frank-kiosk   for why\n'
    printf '\033[0m'
} > "$TTY" 2>/dev/null || true

exit 0
