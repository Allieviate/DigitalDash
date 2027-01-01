#!/bin/bash
# =============================================================================
# FRANK Digital Instrument Cluster - Simple Honda Logo Boot Splash
# =============================================================================

set -e

echo "╔═══════════════════════════════════════════════════════════════╗"
echo "║     FRANK - Custom Boot Splash Setup                          ║"
echo "║     Raspberry Pi 5 Boot Splash (Honda logo only)              ║"
echo "╚═══════════════════════════════════════════════════════════════╝"
echo ""

# Must run as root
if [ "$EUID" -ne 0 ]; then
    echo "Please run as root (sudo)"
    exit 1
fi

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

SCRIPT_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
SPLASH_DIR="/usr/share/plymouth/themes/frank-hmi"

set_config_key() {
    local file="$1"
    local key="$2"
    local value="$3"

    if grep -q "^${key}=" "$file"; then
        sed -i "s#^${key}=.*#${key}=${value}#" "$file"
    else
        echo "${key}=${value}" >> "$file"
    fi
}

echo -e "${YELLOW}[1/5] Installing Plymouth for boot splash...${NC}"
apt install -y plymouth plymouth-themes

echo -e "${YELLOW}[2/5] Creating FRANK boot theme directory...${NC}"
mkdir -p "$SPLASH_DIR"

# Copy logo to splash directory
if [ -f "$PROJECT_DIR/frontend/public/assets/gauges/honda-logo.png" ]; then
    cp "$PROJECT_DIR/frontend/public/assets/gauges/honda-logo.png" "$SPLASH_DIR/logo.png"
    echo -e "${GREEN}Copied Honda logo${NC}"
else
    echo -e "${RED}Error: honda-logo.png not found at frontend/public/assets/gauges/honda-logo.png${NC}"
    exit 1
fi

echo -e "${YELLOW}[3/5] Creating Plymouth theme files...${NC}"

# Simple logo-only splash (clean black background)
cat > "$SPLASH_DIR/frank-hmi.script" << 'PLYSCRIPT'
# FRANK HMI Splash Script - Honda logo centered on 1920x720

Window.SetBackgroundTopColor(0.0, 0.0, 0.0);
Window.SetBackgroundBottomColor(0.0, 0.0, 0.0);

logo.original = Image("logo.png");

# Scale logo to ~70% of original (500px -> 350px)
logo_w = logo.original.GetWidth() * 0.70;
logo_h = logo.original.GetHeight() * 0.70;
logo.image = logo.original.Scale(logo_w, logo_h);

logo.sprite = Sprite(logo.image);
logo.sprite.SetOpacity(0);

# Centering must happen in refresh callback because
# Window.GetWidth()/GetHeight() returns 0 at script init
global.tick = 0;
global.centered = 0;

fun refresh_callback() {
    global.tick++;

    # Center the logo once window dimensions are available
    if (!global.centered && Window.GetWidth() > 0) {
        logo.sprite.SetX(Window.GetWidth() / 2 - logo.image.GetWidth() / 2);
        logo.sprite.SetY(Window.GetHeight() / 2 - logo.image.GetHeight() / 2);
        global.centered = 1;
    }

    # Soft fade in (about 0.75s at 60fps)
    opacity = global.tick / 45.0;
    if (opacity > 1) opacity = 1;
    logo.sprite.SetOpacity(opacity);
}

Plymouth.SetRefreshFunction(refresh_callback);

fun quit_callback() {
    # Instant hide — React app picks up the visual seamlessly
    logo.sprite.SetOpacity(0);
}

Plymouth.SetQuitFunction(quit_callback);
PLYSCRIPT

cat > "$SPLASH_DIR/frank-hmi.plymouth" << EOF2
[Plymouth Theme]
Name=FRANK HMI
Description=FRANK Honda Logo Boot Splash
ModuleName=script

[script]
ImageDir=$SPLASH_DIR
ScriptFile=$SPLASH_DIR/frank-hmi.script
EOF2

echo -e "${YELLOW}[4/5] Configuring Plymouth...${NC}"
plymouth-set-default-theme -R frank-hmi

# THE SHUTDOWN HALF, which is what the owner actually asked about:
# "I can see the terminal of stop session 4 scope, user service ...
# a normal dash doesn't show all that."
#
# Plymouth ships units that put the splash back up while the machine
# goes down, so the systemd stop log never reaches the panel. They
# are usually enabled with the package, but not always on a minimal
# install - and this Pi runs Raspberry Pi OS Lite, which is exactly
# where "usually" stops being true.
#
# Enabled explicitly rather than assumed. Failing to enable one is
# not fatal, so this does not abort the rest of the splash setup:
# a dash that boots silently and chatters on the way down is still
# better than no splash at all.
for unit in plymouth-reboot.service plymouth-poweroff.service plymouth-halt.service; do
    if systemctl list-unit-files "$unit" >/dev/null 2>&1; then
        sudo systemctl enable "$unit" >/dev/null 2>&1 \
            && echo -e "${GREEN}Enabled $unit${NC}" \
            || echo -e "${YELLOW}Could not enable $unit - shutdown text may still show${NC}"
    fi
done

# console=tty3 on the kernel command line is the belt to this
# braces: even if a message escapes Plymouth, it goes to a virtual
# terminal nobody is looking at rather than to the panel.
update-initramfs -u

echo -e "${YELLOW}[5/5] Configuring boot parameters...${NC}"

# Backup cmdline.txt
cp /boot/firmware/cmdline.txt /boot/firmware/cmdline.txt.backup 2>/dev/null || \
cp /boot/cmdline.txt /boot/cmdline.txt.backup 2>/dev/null || true

CMDLINE_FILE="/boot/firmware/cmdline.txt"
if [ ! -f "$CMDLINE_FILE" ]; then
    CMDLINE_FILE="/boot/cmdline.txt"
fi

if [ -f "$CMDLINE_FILE" ]; then
    # 1920x720, NOT 1920x1200.
    #
    # This said 1200 in three places - here, framebuffer_height, and
    # hdmi_mode=69 - on a panel that is 1920x720. The script had never
    # been run on this Pi (setup_pi.sh lists it as a by-hand step), so
    # nothing was broken; running it as it stood would have set the
    # output mode wrong on a panel that cannot display it.
    #
    # The layouts have known the real number all along: Neoclassical
    # draws into viewBox="0 0 1920 720" and calls it "the panel's
    # visible glass". The splash script was the one place that
    # disagreed.
    #
    # The extra parameters hide what the first script could not:
    #   logo.nologo                hides the raspberry logos the kernel
    #                              draws before Plymouth starts
    #   loglevel=0                 `quiet` still lets level<4 through,
    #                              which is where the remaining boot
    #                              text comes from
    #   vt.global_cursor_default=0 no blinking cursor behind the splash
    #   console=tty3               console text goes to a VT nobody
    #                              looks at, so neither boot NOR
    #                              SHUTDOWN messages reach the panel
    #
    # console=tty3 is the one with a cost: if the dash ever fails to
    # start, the screen shows nothing rather than an error. That is
    # the right trade for a car - a driver cannot read a kernel
    # message anyway - and ssh still reaches everything.
    sed -i 's/splash//g; s/quiet//g; s/plymouth.ignore-serial-consoles//g; s/video=HDMI-A-1:[^ ]*//g; s/logo.nologo//g; s/loglevel=[0-9]//g; s/vt.global_cursor_default=[0-9]//g; s/console=tty[0-9]//g' "$CMDLINE_FILE"
    sed -i 's/$/ quiet splash plymouth.ignore-serial-consoles logo.nologo loglevel=0 vt.global_cursor_default=0 console=tty3 video=HDMI-A-1:1920x720@60D/' "$CMDLINE_FILE"
    sed -i 's/  */ /g' "$CMDLINE_FILE"
    echo -e "${GREEN}Updated boot cmdline: silent boot and shutdown, 1920x720@60${NC}"
fi

CONFIG_FILE="/boot/firmware/config.txt"
if [ ! -f "$CONFIG_FILE" ]; then
    CONFIG_FILE="/boot/config.txt"
fi

if [ -f "$CONFIG_FILE" ]; then
    # disable_splash kills the firmware's rainbow square, which is
    # the earliest thing on the screen and the only one of these the
    # Pi 5 still honours.
    set_config_key "$CONFIG_FILE" "disable_splash" "1"

    # framebuffer_width/height, hdmi_group and hdmi_mode are LEGACY.
    # The Pi 5 runs the KMS driver (vc4-kms-v3d), which ignores all of
    # them - they were setting 1920x1200 on a 1920x720 panel and doing
    # nothing at the same time, which is the worst of both: wrong, and
    # inert, so the wrongness never showed up as a symptom.
    #
    # The mode now comes from video=HDMI-A-1: on the kernel command
    # line, which KMS does read. Not set here, deliberately: two
    # places naming a resolution is how they came to disagree.
fi

echo ""
echo -e "${GREEN}╔═══════════════════════════════════════════════════════════════╗${NC}"
echo -e "${GREEN}║     FRANK Boot Splash Installation Complete!                  ║${NC}"
echo -e "${GREEN}╚═══════════════════════════════════════════════════════════════╝${NC}"
echo ""
echo "Installed splash: Honda logo only (clean black background)."
echo ""
echo "To test the splash without rebooting:"
echo "  sudo plymouthd"
echo "  sudo plymouth --show-splash"
echo "  sleep 5"
echo "  sudo plymouth quit"
echo ""
echo -e "${YELLOW}Reboot to see the new boot splash:${NC}"
echo "  sudo reboot"
echo ""
