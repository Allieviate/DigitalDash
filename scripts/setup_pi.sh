#!/bin/bash
# =============================================================================
# FRANK Digital Instrument Cluster - Raspberry Pi 5 Setup Script
# For 1989 Honda Accord HMI
#
# This script INSTALLS. It does not author.
#
# Anything it needs to put on the Pi lives as a real file in scripts/ and
# is copied or sed-substituted into place. Nothing is generated inline.
#
# That rule exists because it was broken: this script used to write
# scripts/launch_kiosk.sh from a heredoc, silently overwriting the
# version in the repo with an older copy. Improvements to the launcher
# were undone by the next setup run, and the two copies drifted until
# they no longer matched.
#
# If you need setup to place a new file, add the file to scripts/ and
# install it here. Do not paste its contents into this script.
# =============================================================================

set -euo pipefail

echo "╔═══════════════════════════════════════════════════════════════╗"
echo "║     FRANK - Digital Instrument Cluster Setup                  ║"
echo "║     Raspberry Pi 5 Installation Script                        ║"
echo "╚═══════════════════════════════════════════════════════════════╝"
echo ""

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Get the directory where this script is located
SCRIPT_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"

# -----------------------------------------------------------------------------
# Who are we installing for?
#
# Resolved once. Previously the kiosk unit used ${SUDO_USER:-...} while
# the backend, frontend and display units used $USER, so running this
# under sudo produced three services owned by root and one owned by the
# real user - with the root-owned ones looking for a venv and a build in
# the wrong home directory.
# -----------------------------------------------------------------------------
RUN_USER="${SUDO_USER:-$USER}"

if [ "$RUN_USER" = "root" ]; then
    echo -e "${RED}Refusing to install services owned by root.${NC}"
    echo "Run this as your normal user (it will sudo where needed):"
    echo "  ./scripts/setup_pi.sh"
    exit 1
fi

RUN_HOME="$(getent passwd "$RUN_USER" | cut -d: -f6)"
if [ -z "$RUN_HOME" ]; then
    echo -e "${RED}Could not resolve home directory for user '$RUN_USER'.${NC}"
    exit 1
fi

echo -e "${GREEN}Installing for user '$RUN_USER' (home: $RUN_HOME)${NC}"
echo -e "${GREEN}Project directory: $PROJECT_DIR${NC}"
echo ""

ensure_valid_system_time() {
    # A Pi has no real-time clock. Without network time it can boot with
    # a clock far enough off that apt rejects repository signatures as
    # not-yet-valid or expired.
    #
    # The bound used to be a hardcoded "year >= 2026 means the clock is
    # ahead", which stopped being a sanity check the moment 2026 arrived
    # and started firing on every single run. It is a range now.
    local current_year
    current_year="$(date +%Y)"

    if command -v timedatectl >/dev/null 2>&1; then
        sudo timedatectl set-ntp true || true
    fi

    if [ "$current_year" -lt 2024 ] || [ "$current_year" -gt 2100 ]; then
        echo -e "${YELLOW}System clock looks wrong (${current_year}). Attempting HTTP time sync...${NC}"
        local http_date
        http_date="$(curl -fsI https://deb.debian.org 2>/dev/null | awk -F': ' '/^date:/I {print $2}' | tr -d '\r\n')"
        if [ -n "$http_date" ]; then
            sudo date -s "$http_date" >/dev/null 2>&1 || true
            echo -e "${GREEN}Clock set to: $(date)${NC}"
        else
            echo -e "${YELLOW}Could not reach a time source. Continuing anyway.${NC}"
        fi
    fi
}

# Cleanup stale MongoDB apt source files from previous failed runs before first apt update.
sudo rm -f /etc/apt/sources.list.d/mongodb-org-*.list || true

ensure_valid_system_time

echo -e "${YELLOW}[1/7] Updating system packages...${NC}"
sudo apt update && sudo apt upgrade -y

echo -e "${YELLOW}[2/7] Installing system dependencies...${NC}"
sudo apt install -y \
    python3 \
    python3-pip \
    python3-venv \
    nodejs \
    npm \
    chromium \
    gnupg \
    ca-certificates \
    wmctrl \
    xdotool \
    unclutter \
    xserver-xorg \
    xinit \
    openbox \
    git \
    curl \
    can-utils \
    x11vnc

# MongoDB is gone, and so is everything that installed it.
#
# It was replaced by the JSON device store (backend/device_store.py)
# some time ago, and every reference left in the backend is a comment
# saying so. This script never caught up: it still installed mongodb,
# and when the distribution had no package it added MongoDB's own apt
# repository - whose SHA1-signed key Trixie rejects. That poisoned
# `apt update` for everything, which is how `apt install x11vnc` once
# failed for reasons that had nothing to do with x11vnc.
#
# When that failed too, it fell back to installing Docker and running
# mongo:7 in a container. On a car computer. For a database nothing
# queries.
#
# Steps are renumbered below.


# ---------------------------------------------------------------------
# X display configuration.
#
# Raspberry Pi OS Lite ships no X configuration, because it ships no X.
# The Desktop image carries both of the files written here. That is the
# whole reason a desktop-based install "just worked" for months and the
# first Lite build came up to a blinking cursor with nothing behind it.
# ---------------------------------------------------------------------
install_display_config() {
    sudo mkdir -p /etc/X11/xorg.conf.d

    # ---- which driver owns the screen ----
    #
    # Xorg probes both fbdev and modesetting on a Pi 5. fbdev takes the
    # primary screen and then dies, because with more than one
    # framebuffer device present it demands an explicit BusID:
    #
    #   (EE) Cannot run in framebuffer mode. Please specify busIDs
    #        for all framebuffer devices
    #
    # By then frank-display has already conflicted getty off tty1, so
    # nothing owns the console either: the panel sits on a blinking
    # cursor and the logs are the only clue.
    #
    # Raspberry Pi OS Desktop ships exactly this file. Which driver to
    # match depends on how the panel is wired - vc4 for HDMI, and the
    # RP1 drivers when the display hangs off DSI, DPI or composite on a
    # Pi 5. This is the same test Raspberry Pi's own tooling makes.
    local ident=vc4 matchdrv=vc4
    if ls /dev/dri/by-path/ 2>/dev/null | grep -qE '(vec|dsi|dpi)-card'; then
        ident=rp1
        matchdrv='rp1-vec|rp1-dsi|rp1-dpi'
    fi
    sudo tee /etc/X11/xorg.conf.d/99-v3d.conf > /dev/null <<EOF
Section "OutputClass"
    Identifier "$ident"
    MatchDriver "$matchdrv"
    Driver "modesetting"
    Option "PrimaryGPU" "true"
EndSection
EOF
    echo -e "  ${GREEN}Xorg primary GPU: $ident${NC}"

    # ---- never blank ----
    #
    # Xorg's default blanking timeout is ten minutes. On an instrument
    # cluster that means going dark in the middle of a drive, which is
    # a safety problem rather than an inconvenience.
    #
    # Disabling the DPMS extension outright means nothing can switch it
    # back on later. Zeroing the timeouts is the backstop in case the
    # extension line is ignored.
    sudo tee /etc/X11/xorg.conf.d/10-blanking.conf > /dev/null <<'EOF'
Section "Extensions"
    Option "DPMS" "Disable"
EndSection

Section "ServerFlags"
    Option "BlankTime" "0"
    Option "StandbyTime" "0"
    Option "SuspendTime" "0"
    Option "OffTime" "0"
EndSection
EOF
    echo -e "  ${GREEN}Screen blanking and DPMS disabled${NC}"
}

echo -e "${YELLOW}[3/7] Configuring the X display...${NC}"
install_display_config


# Setup Python virtual environment
echo -e "${YELLOW}[4/7] Setting up Python backend...${NC}"
cd "$PROJECT_DIR/backend"

python3 -m venv venv
source venv/bin/activate

pip install --upgrade pip
pip install -r requirements.txt

# Create .env file if not exists
if [ ! -f .env ]; then
    cat > .env << 'EOF'
CORS_ORIGINS=*

# Which source feeds the gauges.
#
#   simulation   bench harness, invented data
#   hondata_can  real frames from the KPro over CAN
#
# This is deliberately not a user setting. A dash that quietly reverts
# to simulation in front of a running engine shows a healthy idle no
# matter what the engine is actually doing.
SIGNAL_SOURCE=simulation
CAN_CHANNEL=can0

DHU_PATH=/opt/android-auto/desktop-head-unit
DHU_CONFIG=/opt/android-auto/dhu.ini
EOF
    echo -e "${GREEN}Created backend/.env file${NC}"
fi

deactivate

# Setup frontend
echo -e "${YELLOW}[5/7] Setting up React frontend...${NC}"
cd "$PROJECT_DIR/frontend"

# Abort early if merge-conflict markers exist. These cause opaque JSX parse
# errors during npm build on the Pi.
#
# This used ripgrep, which is not installed by default and is not in the
# apt list above. A missing binary inside an `if` just makes the branch
# false, so the check silently never ran - the exact opposite of the
# intent. grep is always present.
if grep -rEn '^(<<<<<<< |=======$|>>>>>>> )' "$PROJECT_DIR/frontend/src" --include='*.js' --include='*.jsx' --include='*.css' 2>/dev/null; then
    echo -e "${RED}Merge conflict markers detected in frontend/src. Resolve conflicts before running setup.${NC}"
    exit 1
fi

# No frontend/.env is written. REACT_APP_BACKEND_URL is baked in at
# build time by CRA, and pinning it to localhost makes a build that
# only works on the Pi - a browser on another machine then loads the
# dash with every gauge dead. Unset, the frontend uses the host the
# page came from.
#
# An older .env from a previous install would still override that, so
# retire just that line and leave anything else in the file alone.
if [ -f .env ] && grep -q '^REACT_APP_BACKEND_URL=' .env; then
    sed -i 's|^REACT_APP_BACKEND_URL=|# retired, see VehicleDataContext: REACT_APP_BACKEND_URL=|' .env
    echo -e "${YELLOW}Retired the REACT_APP_BACKEND_URL pin in frontend/.env${NC}"
fi

# Use npm since yarn might not be available.
# This repo currently has known peer conflicts (e.g. date-fns/react-day-picker),
# so use legacy peer resolution for consistent Pi installs.
npm install --legacy-peer-deps

# Create production build
npm run build

# Install serve for production
sudo npm install -g serve

SERVE_BIN="$(command -v serve || true)"
if [ -z "$SERVE_BIN" ]; then
    SERVE_BIN="/usr/local/bin/serve"
fi

CHROMIUM_BIN="$(command -v chromium || command -v chromium-browser || true)"
if [ -z "$CHROMIUM_BIN" ]; then
    echo -e "${RED}Chromium binary not found. Install chromium and re-run setup.${NC}"
    exit 1
fi

# -----------------------------------------------------------------------------
# Make repo scripts executable.
#
# launch_kiosk.sh used to be written here from a heredoc, which meant
# every improvement to the committed version was overwritten on the next
# setup run. It is a repo file now and setup only marks it executable.
# -----------------------------------------------------------------------------
chmod +x "$PROJECT_DIR/scripts/launch_kiosk.sh"
chmod +x "$PROJECT_DIR/scripts/can_up.sh"
chmod +x "$PROJECT_DIR/scripts/check_updates.sh"
chmod +x "$PROJECT_DIR/scripts/start.sh"
chmod +x "$PROJECT_DIR/scripts/stop.sh"
chmod +x "$PROJECT_DIR/scripts/status.sh"

# Create systemd services
echo -e "${YELLOW}[6/7] Installing systemd services...${NC}"

# Units that exist as real files in the repo are substituted, not
# generated, so they can be reviewed in a diff and read in the garage.
install_unit() {
    local source_file="$1"
    local unit_name="$2"

    sed -e "s#__PROJECT_DIR__#$PROJECT_DIR#g" \
        -e "s#__USER__#$RUN_USER#g" \
        -e "s#__HOME__#$RUN_HOME#g" \
        -e "s#__SERVE_BIN__#$SERVE_BIN#g" \
        "$source_file" | sudo tee "/etc/systemd/system/$unit_name" > /dev/null
}

# CAN interface bring-up.
#
# Note this only raises the interface. The device-tree overlays that
# create it still have to be added to /boot/firmware/config.txt by
# hand - see scripts/can_config.txt - because editing that file wrong
# can leave the Pi unbootable.
# THE PREREQUISITE FOR HARDENING frank-can, not the hardening itself.
#
# frank-can is the only unit that runs as root, and it has to:
# raising a CAN interface needs CAP_NET_ADMIN. Bounding it to just
# that capability was tried twice, in #186 and #187, and took the
# car's only CAN link down both times with status 126 - "found but
# could not be executed".
#
# The cause, identified after the second failure: CapabilityBoundingSet
# drops CAP_DAC_OVERRIDE and CAP_DAC_READ_SEARCH along with everything
# else, and those are what let root ignore permission bits. Raspberry
# Pi OS creates home directories 0700, and can_up.sh lives three
# levels inside one. Bounded root cannot traverse it at all.
#
# That also explains why removing the filesystem protections in #187
# changed nothing - they were never the cause.
#
# So the script moves somewhere root can reach without that
# capability. /usr/local/lib/frank is 0755 all the way down and owned
# by root, which is where a thing root executes belongs anyway.
#
# This lands on its own, with NO hardening directives, so it can be
# confirmed working on the Pi before anything is bounded. Re-landing
# the capability set is a separate change that needs a real systemd
# on real hardware - every assertion in #186 read the unit as text,
# and a unit that parses perfectly can still refuse to execute.
FRANK_LIBDIR=/usr/local/lib/frank
sudo install -d -m 0755 -o root -g root "$FRANK_LIBDIR"
sudo install -m 0755 -o root -g root \
    "$PROJECT_DIR/scripts/can_up.sh" "$FRANK_LIBDIR/can_up.sh"

# Belt and braces on the thing that has already failed twice.
#
# `set -euo pipefail` at the top of this script means a failed
# install above aborts before reaching here, so this guard is not
# load-bearing for that case - and the comment that first sat here
# claimed it was, having missed the set -e by one line. Wrong
# reasons in comments outlive the code they justify, so: the abort
# is the real protection.
#
# The guard stays for the case set -e does not cover - an install
# that reports success but leaves something that will not execute -
# and because this unit's failure mode is the car's only CAN link
# going down with status 126, which has happened twice. Confirming
# the file is there and executable before pointing a root unit at it
# costs one test.
#
# If it is not there, the old unit is left exactly as it is and the
# link keeps working off the checkout copy.
# Bluetooth lockdown: the dash is not pairable until somebody asks.
#
# BlueZ leaves the adapter Pairable at boot and PairableTimeout at 0,
# which the upstream config documents as "stay pairable forever". A
# car's computer that is willing to pair, indefinitely, with nobody
# present, is the standing invitation the owner asked about.
#
# Two halves, because they live in different places:
#
#   PairableTimeout is a main.conf key, set below. It bounds any
#   window that does get opened, so one opened once does not stay
#   open until the next reboot.
#
#   Pairable itself is NOT a config key - it is a runtime property on
#   org.bluez.Adapter1. A first attempt at this shipped a drop-in at
#   /etc/bluetooth/main.conf.d/ setting `Pairable = false`, and both
#   halves were wrong: that directory is not supported by BlueZ (the
#   proposal was explicitly rejected upstream) and there is no such
#   key. It would have been ignored twice over while looking like a
#   fix. Hence a boot-time unit instead.
sudo install -m 0755 -o root -g root \
    "$PROJECT_DIR/scripts/frank-bt-lockdown.sh" "$FRANK_LIBDIR/frank-bt-lockdown.sh"
install_unit "$PROJECT_DIR/scripts/frank-bt-lockdown.service" frank-bt-lockdown.service
sudo systemctl enable frank-bt-lockdown.service >/dev/null 2>&1 || true

# PairableTimeout, idempotently. Matches the DiscoverableTimeout this
# project already relies on, for the reason written beside it: "an
# expiry nobody has to remember to switch off is worth more than one
# that depends on a driver tapping a switch back."
#
# AlwaysPairable is deliberately NOT set. Its default is already
# false - "always allow pairing even if there are no agent
# registered" - so the job is leaving it alone, not turning it on.
BT_CONF=/etc/bluetooth/main.conf
if [ -f "$BT_CONF" ]; then
    if sudo grep -qE '^[[:space:]]*PairableTimeout[[:space:]]*=' "$BT_CONF"; then
        sudo sed -i -E 's/^[[:space:]]*PairableTimeout[[:space:]]*=.*/PairableTimeout = 180/' "$BT_CONF"
        echo "  set PairableTimeout = 180 in $BT_CONF"
    elif sudo grep -qE '^[[:space:]]*#[[:space:]]*PairableTimeout' "$BT_CONF"; then
        sudo sed -i -E 's/^[[:space:]]*#[[:space:]]*PairableTimeout[[:space:]]*=.*/PairableTimeout = 180/' "$BT_CONF"
        echo "  set PairableTimeout = 180 in $BT_CONF (was commented out)"
    else
        echo "  WARNING: no PairableTimeout line in $BT_CONF; left it alone."
        echo "  Add 'PairableTimeout = 180' under [General] by hand."
    fi
else
    echo "  $BT_CONF not present; skipping PairableTimeout"
fi

if sudo test -x "$FRANK_LIBDIR/can_up.sh"; then
    echo "  installed can_up.sh to $FRANK_LIBDIR (root-reachable without CAP_DAC_OVERRIDE)"
    install_unit "$PROJECT_DIR/scripts/frank-can.service" frank-can.service
else
    echo
    echo "  WARNING: could not install can_up.sh to $FRANK_LIBDIR."
    echo "  Leaving the existing frank-can unit alone rather than pointing"
    echo "  it at a file that is not there. The CAN link keeps working."
    echo
fi


# The fault screen, installed BEFORE the unit that references it.
#
# Ordering does not matter to systemd, but it matters for the minutes
# this script is running: frank-kiosk gets OnFailure= pointing here,
# and if the kiosk happened to fail in between, OnFailure would name a
# unit that is not installed yet.
#
# It goes in FRANK_LIBDIR for the same reason can_up.sh does - root
# owned, 0755 the whole way down, reachable without CAP_DAC_OVERRIDE.
# This unit does not run as root, but it is the thing that runs when
# something has already gone wrong, and a fault reporter that cannot
# be read because of a permission bit three levels inside a 0700 home
# is worth nothing at all.
sudo install -m 0755 -o root -g root \
    "$PROJECT_DIR/scripts/frank-fault-screen.sh" "$FRANK_LIBDIR/frank-fault-screen.sh"
install_unit "$PROJECT_DIR/scripts/frank-fault-screen.service" frank-fault-screen.service

# NOT enabled, and that is not an omission.
#
# This unit is triggered by OnFailure= on frank-kiosk, never by a
# target. It deliberately has no [Install] section, so `systemctl
# enable` on it fails with "no installation config" - and enabling it
# is not a thing that would work-but-be-harmless, it is a thing that
# would need a WantedBy, which would run the fault screen on every
# clean boot. The dash would announce it had not started, while
# starting.
#
# Every other unit here gets an enable line. This one not having one
# is the point.

# Kiosk display.
install_unit "$PROJECT_DIR/scripts/frank-kiosk.service" frank-kiosk.service

# Display bootstrap for Lite images (starts Xorg + Openbox on tty1).
#
# This was the last unit still written inline here, and it was the one
# that broke: generated with User=$USER, which is root when setup runs
# under sudo, so X tried to write its .Xauthority to /home/root - a
# directory that does not exist - and never started at boot.
install_unit "$PROJECT_DIR/scripts/frank-display.service" frank-display.service

# Backend and frontend. Both are repo files now; nothing is authored
# inline here. See the header: this script installs, it does not author.
install_unit "$PROJECT_DIR/scripts/frank-backend.service" frank-backend.service
install_unit "$PROJECT_DIR/scripts/frank-frontend.service" frank-frontend.service

# VNC. Installed but deliberately NOT enabled below.
#
# Being able to see the panel from another machine is close to
# essential while the dash is on a bench and the monitor is shared.
# But a VNC server coming up by itself on the computer wired into a
# car is the owner's decision, not this script's - so the unit is put
# in place ready to go and left switched off.
#
#   sudo systemctl enable --now frank-vnc   to turn it on
#
# It needs a password file first, which only the owner can create:
#
#   mkdir -p ~/.vnc && x11vnc -storepasswd
#
# Note x11vnc truncates that password to 8 characters and the session
# is unencrypted, so keep it to the LAN and never forward port 5900.
install_unit "$PROJECT_DIR/scripts/frank-vnc.service" frank-vnc.service

# ── Let the dash switch the radios, and nothing else ──
#
# The Connectivity tab's Wi-Fi and Bluetooth switches read the radios
# without any privilege, but turning one on or off needs root. This is
# the smallest hole that does the job: five complete command lines,
# with no wildcards, so the permission cannot be widened by argument.
#
# `systemctl reboot` is the fifth, for the settings page's Reboot
# button - which until now set a flag and called nothing. It is a
# whole command line like the others: `systemctl` alone, or
# `systemctl *`, would hand over every unit on the machine. Reboot is
# also gated in the backend to loopback and to the car being parked,
# so this rule is the narrowest of three layers rather than the only
# one.
#
# visudo -c before installing. A malformed file in /etc/sudoers.d
# locks sudo out of the whole machine, and this runs on a Pi that
# lives in a car - recovering from that means pulling the card.
#
# Absent or invalid, the dash degrades honestly: the switches stay
# readable and report "Not permitted" rather than appearing to work.
SUDOERS_TMP="$(mktemp)"
cat > "$SUDOERS_TMP" << SUDOEOF
# Installed by FRANK setup_pi.sh. Lets the dashboard turn these two
# radios on and off, and restart the machine, without a password.
# Nothing else is permitted.
#
# Reboot is additionally gated in the backend: loopback-only, and
# refused while the car is moving. This rule is the narrowest of the
# three layers, not the only one.
$RUN_USER ALL=(root) NOPASSWD: /usr/bin/nmcli radio wifi on
$RUN_USER ALL=(root) NOPASSWD: /usr/bin/nmcli radio wifi off
$RUN_USER ALL=(root) NOPASSWD: /usr/bin/bluetoothctl power on
$RUN_USER ALL=(root) NOPASSWD: /usr/bin/bluetoothctl power off
$RUN_USER ALL=(root) NOPASSWD: /usr/bin/systemctl reboot
SUDOEOF
if sudo visudo -c -f "$SUDOERS_TMP" >/dev/null 2>&1; then
    sudo install -m 0440 "$SUDOERS_TMP" /etc/sudoers.d/frank-radios
    echo -e "${GREEN}Dash may switch Wi-Fi and Bluetooth, and reboot (and nothing else)${NC}"
else
    echo -e "${RED}Generated sudoers file did not validate - not installing it.${NC}"
    echo -e "${YELLOW}The Wi-Fi and Bluetooth switches will stay read-only.${NC}"
fi
rm -f "$SUDOERS_TMP"

# ── Let the dash join Wi-Fi networks, and nothing else ──
#
# Joining takes an SSID and a password, both arbitrary strings. A
# sudoers rule for that would need a wildcard, and sudo's wildcard
# matching is exactly where these drop-ins turn into holes.
#
# NetworkManager does not authorise through sudo anyway - it uses
# polkit. So this grants this one user two specific NetworkManager
# actions by name: bringing a connection up or down, and saving a
# system connection. Nothing else, and no wildcard anywhere.
#
# The backend runs as a systemd service rather than in a desktop
# session, so NetworkManager's default "allow active local sessions"
# does not cover it. Hence a rule rather than group membership alone.
POLKIT_RULES_DIR=/etc/polkit-1/rules.d
if [ -d "$POLKIT_RULES_DIR" ]; then
    sudo tee "$POLKIT_RULES_DIR/50-frank-network.rules" > /dev/null <<POLKITEOF
// Installed by FRANK setup_pi.sh. Lets the dashboard's Connectivity
// page join and forget Wi-Fi networks. Nothing else is granted.
polkit.addRule(function(action, subject) {
    if (subject.user == "$RUN_USER" &&
        (action.id == "org.freedesktop.NetworkManager.network-control" ||
         action.id == "org.freedesktop.NetworkManager.settings.modify.system")) {
        return polkit.Result.YES;
    }
});
POLKITEOF
    sudo chmod 0644 "$POLKIT_RULES_DIR/50-frank-network.rules"
    echo -e "${GREEN}Dash may join Wi-Fi networks (and nothing else)${NC}"
else
    echo -e "${YELLOW}No $POLKIT_RULES_DIR - skipping the Wi-Fi join rule.${NC}"
    echo -e "${YELLOW}Scanning will work; joining a network will say 'Not permitted'.${NC}"
fi

# netdev as well. Harmless on its own, and some NetworkManager
# operations check it before falling through to polkit.
sudo usermod -aG netdev "$RUN_USER" 2>/dev/null || true

# Enable services
sudo systemctl daemon-reload
sudo systemctl enable frank-can.service
sudo systemctl enable frank-display.service
sudo systemctl enable frank-backend.service
sudo systemctl enable frank-frontend.service
sudo systemctl enable frank-kiosk.service

echo -e "${YELLOW}[7/7] Verifying install...${NC}"

# Ownership check. A build run under sudo leaves root-owned files in
# build/, and the next ordinary build fails with EACCES while serve
# keeps handing out the stale bundle - which looks like the code is
# broken rather than the permissions.
if find "$PROJECT_DIR" -user root -print -quit 2>/dev/null | grep -q .; then
    echo -e "${YELLOW}Found root-owned files in the project. Fixing ownership...${NC}"
    sudo chown -R "$RUN_USER:$RUN_USER" "$PROJECT_DIR"
fi

echo ""
echo -e "${GREEN}╔═══════════════════════════════════════════════════════════════╗${NC}"
echo -e "${GREEN}║     FRANK HMI Installation Complete!                          ║${NC}"
echo -e "${GREEN}╚═══════════════════════════════════════════════════════════════╝${NC}"
echo ""
echo "  ./scripts/start.sh          start the dash"
echo "  ./scripts/stop.sh           stop it"
echo "  ./scripts/status.sh         services, CAN interfaces, signal source"
echo "  ./scripts/check_updates.sh  is the checkout behind origin"
echo ""
echo "The HMI auto-starts on boot. To disable:"
echo "  sudo systemctl disable frank-kiosk.service"
echo ""
echo -e "${YELLOW}Still to do by hand:${NC}"
echo "  1. CAN overlays -> see scripts/can_config.txt, then reboot"
echo "  2. Boot splash  -> sudo ./scripts/setup_boot_splash.sh"
echo "  3. Android Auto -> sudo ./scripts/install_openauto.sh"
echo ""
echo -e "${YELLOW}Before the dash goes in the car:${NC}"
echo "  set SIGNAL_SOURCE=auto in backend/.env, or it will show"
echo "  simulated data that looks like a perfectly healthy engine."
echo ""
echo "  'auto' simulates on a bench and hands the dash to CAN for good"
echo "  the moment a real frame decodes - it never goes back. Use"
echo "  'hondata_can' only to prove a wiring fault: with no ECU"
echo "  talking it shows nothing at all, by design."
echo ""
echo "  Optional, for viewing the panel from another machine:"
echo "    mkdir -p ~/.vnc && x11vnc -storepasswd"
echo "    sudo systemctl enable --now frank-vnc"
echo ""
