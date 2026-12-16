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

echo -e "${YELLOW}[1/6] Updating system packages...${NC}"
sudo apt update && sudo apt upgrade -y

echo -e "${YELLOW}[2/6] Installing system dependencies...${NC}"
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
    can-utils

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
# Steps are renumbered 1-6 below.


# Setup Python virtual environment
echo -e "${YELLOW}[3/6] Setting up Python backend...${NC}"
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
echo -e "${YELLOW}[4/6] Setting up React frontend...${NC}"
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
echo -e "${YELLOW}[5/6] Installing systemd services...${NC}"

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
install_unit "$PROJECT_DIR/scripts/frank-can.service" frank-can.service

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

# Enable services
sudo systemctl daemon-reload
sudo systemctl enable frank-can.service
sudo systemctl enable frank-display.service
sudo systemctl enable frank-backend.service
sudo systemctl enable frank-frontend.service
sudo systemctl enable frank-kiosk.service

echo -e "${YELLOW}[6/6] Verifying install...${NC}"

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
echo "  set SIGNAL_SOURCE=hondata_can in backend/.env, or it will show"
echo "  simulated data that looks like a perfectly healthy engine."
echo ""
