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

# TEXT ONLY, for now. The owner asked for the logo with a fault state
# on it, which is the better screen and is not this one.
#
# A first version of this file drew the logo with fbi and fell back to
# text. It was removed before it ever ran, because it could not have
# worked, and would have failed by printing NOTHING - the worst
# available outcome for the one screen whose whole job is to not be
# blank. Four separate reasons, each sufficient:
#
#   1. The unit is Type=oneshot and backgrounded fbi with `&`. When
#      the main process of a oneshot exits, systemd's default
#      KillMode=control-group kills what is left in the cgroup. fbi
#      was that. The image would have died with the script.
#   2. fbi opens /dev/fb0, which is group `video`. The unit grants
#      `tty` and nothing else, by design. It could not have opened
#      the framebuffer.
#   3. It ran `fbi ... &` then `exit 0` unconditionally, so a failure
#      in fbi - either of the above - skipped the text fallback and
#      reported success. Silent, and green.
#   4. Nothing in the repo installs fbi or the png it looked for. The
#      branch was dead on arrival and would only have come alive by
#      surprise, on whichever future day someone installed fbi for an
#      unrelated reason.
#
# The logo version needs a unit that stays running to hold the image,
# the `video` group, an installed renderer, and the artwork itself.
# That is a separate change with a hardware check, not a branch here.
# Text on a VT needs nothing that is not already in the kernel, which
# is the right dependency list for the thing that runs after the web
# stack has already failed.
#
# NOT centred, deliberately, and this is the second thing in this file
# that was wrong in a way its own comment concealed.
#
# The padding below was written to centre the text on an 80-column
# terminal. This panel is 1920x720. At the kernel's 8x16 font that
# console is 240 columns by 45 rows, so "centred" padding of twenty
# spaces put the message hard against the left edge - and the comment
# asserting 80 columns is what made it look considered.
#
# It is not re-centred here, because the column count depends on the
# console font and THAT HAS NOT BEEN CHECKED ON THE PANEL. console-setup
# may load 8x16, or Terminus at 16x32, which halves it. Padding tuned
# to a number nobody measured is how the first version got here, and
# picking 109 instead of 20 would repeat the mistake with a
# better-sounding figure.
#
# So: a deliberate left margin, which reads the same at any width. The
# logo version centres properly for free - an image scaled to fit is
# centred by the renderer, with no font arithmetic at all - and that is
# the right place to spend the effort.
{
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
} > "$TTY" 2>/dev/null || true

exit 0
