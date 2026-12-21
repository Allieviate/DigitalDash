#!/bin/bash
# ============================================
# OpenAuto Installation Script for Raspberry Pi 5
# For FRANK Dashboard - Android Auto Support
# Version 12.0 - Complete Working Build
# ============================================
#
# Tested and working on Raspberry Pi 5 with:
# - OpenSSL 3.x compatibility patches
# - RtAudio 6.x compatibility patches
# - GStreamer video (no OMX/VideoCore)
# - C++17 support
# - Manual h264bitstream compilation
#
# Usage:
#   sudo bash install_openauto.sh          # Normal install (skips already-built steps)
#   sudo bash install_openauto.sh --force  # Clean rebuild everything
# ============================================

set -e

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
NC='\033[0m'

echo "=========================================="
echo "  OpenAuto Installer for FRANK Dashboard"
echo "  Version 12.0 - Pi 5 Complete Build"
echo "=========================================="
echo ""

if [ "$EUID" -ne 0 ]; then
    echo -e "${RED}Please run as root: sudo bash install_openauto.sh${NC}"
    exit 1
fi

# Parse arguments
FORCE_REBUILD=false
if [ "${1:-}" = "--force" ] || [ "${1:-}" = "-f" ]; then
    FORCE_REBUILD=true
    echo -e "${YELLOW}Force rebuild mode: will clean and rebuild everything${NC}"
    echo ""
fi

SECONDS=0
OPENAUTO_DIR="/opt/openauto"
# Resolved once, here, before anything cds anywhere.
#
# ${BASH_SOURCE[0]} is however the script was invoked - and invoked as
# `sudo ./scripts/install_openauto.sh` that is relative. Recomputing
# it later, after the build steps have cd'd into
# /opt/openauto/openauto/build, resolves ./scripts against the build
# directory and dies:
#
#   install_openauto.sh: line 550: cd: ./scripts: No such file or directory
#
# which took out step 6 and everything after it.
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
case "$SCRIPT_DIR" in
    /*) ;;
    *) echo "could not resolve an absolute path to this script" >&2; exit 1 ;;
esac

# ============================================
# Helper: Git clone with retry
# ============================================
git_clone_retry() {
    local url="$1"
    local dir="$2"
    local branch="$3"
    local max_attempts=3
    local attempt=1
    
    while [ $attempt -le $max_attempts ]; do
        echo -e "${YELLOW}Attempt $attempt/$max_attempts: Cloning $url...${NC}"
        if [ -n "$branch" ]; then
            if git clone --depth 1 -b "$branch" "$url" "$dir" 2>&1; then
                return 0
            fi
        else
            if git clone --depth 1 "$url" "$dir" 2>&1; then
                return 0
            fi
        fi
        rm -rf "$dir" 2>/dev/null || true
        sleep 5
        attempt=$((attempt + 1))
    done
    echo -e "${RED}Failed to clone $url after $max_attempts attempts${NC}"
    return 1
}

# ============================================
# Helper: Print step header
# ============================================
step_header() {
    echo ""
    echo -e "${CYAN}[$1] $2${NC}"
    echo "-------------------------------------------"
}

# ============================================
# STEP 0: System Preparation
# ============================================
step_header "0/8" "Preparing system..."

# Disable MongoDB repo if exists (SHA1 key issue on some Pi images)
if ls /etc/apt/sources.list.d/mongodb*.list 1>/dev/null 2>&1; then
    for f in /etc/apt/sources.list.d/mongodb*.list; do
        mv "$f" "$f.disabled" 2>/dev/null || true
    done
    echo -e "${YELLOW}Disabled conflicting MongoDB repo files${NC}"
fi

# Move conflicting protobuf/abseil out of /usr/local.
#
# Stale headers here cause runtime_version.h conflicts, so the build
# does need a clean /usr/local. But this used to be `rm -rf`, run
# unconditionally on every invocation - so anything else on the Pi
# that had installed protobuf from source was destroyed silently, by
# a script the user ran to install a car stereo.
#
# Now it moves rather than deletes. The build gets the same clean
# tree, and nothing is unrecoverable.
PROTOBUF_BACKUP="/opt/frank-usrlocal-backup-$(date +%Y%m%d-%H%M%S)"
stash_usrlocal() {
    local p
    local moved=0
    for p in /usr/local/include/google /usr/local/include/absl \
             /usr/local/include/aap_protobuf /usr/local/include/utf8_range \
             /usr/local/lib/cmake/protobuf /usr/local/lib/cmake/absl \
             /usr/local/lib/cmake/utf8_range /usr/local/bin/protoc \
             /usr/local/lib/libprotobuf* /usr/local/lib/libabsl* \
             /usr/local/lib/libutf8*; do
        # The globs stay unexpanded when nothing matches, so test first.
        [ -e "$p" ] || continue
        if [ "$moved" -eq 0 ]; then
            echo -e "${YELLOW}Moving conflicting protobuf/abseil out of /usr/local...${NC}"
            mkdir -p "$PROTOBUF_BACKUP"
            moved=1
        fi
        # Keep the tree shape so a restore is a straight copy back.
        local dest="$PROTOBUF_BACKUP${p#/usr/local}"
        mkdir -p "$(dirname "$dest")"
        mv "$p" "$dest" 2>/dev/null || true
    done
    if [ "$moved" -eq 1 ]; then
        echo -e "${GREEN}Moved to ${PROTOBUF_BACKUP}${NC}"
        echo -e "${CYAN}  To put it back:  sudo cp -a ${PROTOBUF_BACKUP}/. /usr/local/ && sudo ldconfig${NC}"
        ldconfig
    fi
}
stash_usrlocal

# Force rebuild: clean everything
if [ "$FORCE_REBUILD" = true ]; then
    echo -e "${YELLOW}Force mode: removing previous builds...${NC}"
    rm -rf "$OPENAUTO_DIR" 2>/dev/null || true
    rm -f /usr/local/lib/libh264bitstream.a 2>/dev/null || true
    rm -f /usr/local/lib/libaasdk* 2>/dev/null || true
    rm -rf /usr/local/include/aasdk 2>/dev/null || true
    ldconfig
fi

# Increase swap for compilation (Pi 5 4GB can OOM during protobuf build)
#
# This runs under `set -e`, and the build OOMing is precisely the case
# that aborts the script - which used to leave 2GB of swap in place
# permanently, because the restore lived at step 7 and step 7 was
# never reached. 2GB of swap on an SD card is a lot of write wear to
# inherit from a failed install. A trap restores it on any exit.
SWAP_RAISED=""
SWAP_ORIGINAL=""

restore_swap() {
    # Deliberately always returns 0. This is called directly at step 7
    # as well as from the trap, and the script runs under `set -e`: a
    # non-zero return from the direct call would kill the install at
    # the last moment, having done all the work.
    case "$SWAP_RAISED" in
        dphys)
            # Put back whatever was there, rather than a number of our
            # choosing: the size was the user's setting, not ours.
            sed -i "s/CONF_SWAPSIZE=.*/CONF_SWAPSIZE=${SWAP_ORIGINAL:-100}/" /etc/dphys-swapfile
            dphys-swapfile swapoff 2>/dev/null || true
            dphys-swapfile setup 2>/dev/null || true
            dphys-swapfile swapon 2>/dev/null || true
            echo -e "${GREEN}Swap restored to ${SWAP_ORIGINAL:-100}MB${NC}"
            ;;
        manual)
            swapoff /opt/openauto_swap 2>/dev/null || true
            rm -f /opt/openauto_swap 2>/dev/null || true
            echo -e "${GREEN}Build swap removed${NC}"
            ;;
    esac
    SWAP_RAISED=""
    return 0
}

echo -e "${YELLOW}Setting up 2GB swap for compilation...${NC}"
if [ -f /etc/dphys-swapfile ]; then
    SWAP_ORIGINAL=$(grep '^CONF_SWAPSIZE=' /etc/dphys-swapfile | cut -d= -f2)
    SWAP_RAISED=dphys
    trap restore_swap EXIT
    sed -i 's/CONF_SWAPSIZE=.*/CONF_SWAPSIZE=2048/' /etc/dphys-swapfile
    dphys-swapfile swapoff 2>/dev/null || true
    dphys-swapfile setup 2>/dev/null || true
    dphys-swapfile swapon 2>/dev/null || true
    echo -e "${GREEN}Swap set to 2048MB (was ${SWAP_ORIGINAL:-100}MB)${NC}"
else
    # Manual swap if dphys-swapfile not available
    SWAP_RAISED=manual
    trap restore_swap EXIT
    if [ ! -f /opt/openauto_swap ]; then
        fallocate -l 2G /opt/openauto_swap
        chmod 600 /opt/openauto_swap
        mkswap /opt/openauto_swap
    fi
    swapon /opt/openauto_swap 2>/dev/null || true
    echo -e "${GREEN}Manual 2GB swap enabled${NC}"
fi

echo -e "${GREEN}[0/8] System prepared${NC}"

# ============================================
# STEP 1: Install Dependencies
# ============================================
step_header "1/8" "Installing dependencies..."

apt-get update
apt-get install -y \
    xdotool \
    cmake \
    build-essential \
    git \
    libboost-all-dev \
    libusb-1.0-0-dev \
    libssl-dev \
    libprotobuf-dev \
    protobuf-compiler \
    libglib2.0-dev \
    libqt5multimedia5 \
    libqt5multimedia5-plugins \
    libqt5multimediawidgets5 \
    qtmultimedia5-dev \
    qtbase5-dev \
    qtdeclarative5-dev \
    qml-module-qtquick2 \
    qml-module-qtquick-controls2 \
    qml-module-qtmultimedia \
    libqt5bluetooth5 \
    libqt5bluetooth5-bin \
    qtconnectivity5-dev \
    pulseaudio \
    libpulse-dev \
    librtaudio-dev \
    libtag1-dev \
    gstreamer1.0-plugins-base \
    gstreamer1.0-plugins-good \
    gstreamer1.0-plugins-bad \
    gstreamer1.0-plugins-ugly \
    gstreamer1.0-libav \
    gstreamer1.0-tools \
    gstreamer1.0-alsa \
    gstreamer1.0-pulseaudio \
    libgstreamer1.0-dev \
    libgstreamer-plugins-base1.0-dev \
    libudev-dev \
    libevdev-dev \
    adb \
    wmctrl \
    xdotool

echo -e "${GREEN}[1/8] Dependencies installed${NC}"

# ============================================
# STEP 2: Build h264bitstream from source
# ============================================
# h264bitstream is NOT available via apt on Bookworm/Pi 5.
# We compile it manually from source using gcc.
step_header "2/8" "Building h264bitstream..."

if [ -f /usr/local/lib/libh264bitstream.a ] && [ "$FORCE_REBUILD" = false ]; then
    echo -e "${GREEN}h264bitstream already installed, skipping...${NC}"
else
    mkdir -p "$OPENAUTO_DIR"
    cd "$OPENAUTO_DIR"
    
    rm -rf h264bitstream 2>/dev/null || true
    git_clone_retry "https://github.com/aizvorski/h264bitstream.git" "h264bitstream"
    
    cd h264bitstream
    
    # Manual compilation — no Makefile or CMakeLists exists in this repo
    echo "Compiling h264bitstream objects..."
    gcc -c h264_stream.c -o h264_stream.o
    gcc -c h264_nal.c -o h264_nal.o
    gcc -c h264_sei.c -o h264_sei.o
    ar rcs libh264bitstream.a h264_stream.o h264_nal.o h264_sei.o
    
    cp libh264bitstream.a /usr/local/lib/
    cp *.h /usr/local/include/
    ldconfig
    
    echo -e "${GREEN}h264bitstream compiled and installed${NC}"
fi

echo -e "${GREEN}[2/8] h264bitstream ready${NC}"

# ============================================
# STEP 3: Build aasdk (openDsh fork)
# ============================================
# aasdk is the Android Auto SDK that handles the USB protocol.
# The openDsh fork is maintained and works with recent compilers.
step_header "3/8" "Building aasdk (openDsh)..."

mkdir -p "$OPENAUTO_DIR"
cd "$OPENAUTO_DIR"

if [ -f "/usr/local/lib/libaasdk.so" ] && [ "$FORCE_REBUILD" = false ]; then
    echo -e "${GREEN}aasdk already installed, skipping...${NC}"
else
    rm -rf aasdk 2>/dev/null || true
    git_clone_retry "https://github.com/openDsh/aasdk.git" "aasdk"
    
    cd aasdk
    
    # ── CRITICAL PATCH: OpenSSL 3.x Compatibility ──
    # Pi 5 (Bookworm) ships OpenSSL 3.x which removed/deprecated these functions.
    # Without these patches, aasdk will NOT compile on Pi 5.
    echo -e "${YELLOW}Patching for OpenSSL 3.x compatibility...${NC}"
    
    if [ -f src/Transport/SSLWrapper.cpp ]; then
        # Remove FIPS_mode_set(0) — removed in OpenSSL 3.x
        sed -i 's/FIPS_mode_set(0);/\/\/ FIPS_mode_set(0); \/\/ Removed for OpenSSL 3.x/' src/Transport/SSLWrapper.cpp 2>/dev/null || true
        
        # Remove deprecated init functions
        sed -i 's/ERR_load_BIO_strings();/\/\/ ERR_load_BIO_strings(); \/\/ Deprecated in OpenSSL 3.x/' src/Transport/SSLWrapper.cpp 2>/dev/null || true
        sed -i 's/SSL_load_error_strings();/\/\/ SSL_load_error_strings(); \/\/ Deprecated in OpenSSL 3.x/' src/Transport/SSLWrapper.cpp 2>/dev/null || true
        
        # Replace SSL_library_init() with modern equivalent
        sed -i 's/SSL_library_init();/OPENSSL_init_ssl(0, NULL);/' src/Transport/SSLWrapper.cpp 2>/dev/null || true
        
        echo -e "${GREEN}OpenSSL 3.x patches applied${NC}"
    else
        echo -e "${YELLOW}Warning: SSLWrapper.cpp not found at expected path${NC}"
    fi
    
    rm -rf build 2>/dev/null || true
    mkdir -p build && cd build
    
    # C++17 for the Boost and protobuf headers on modern compilers.
    cmake .. \
        -DCMAKE_BUILD_TYPE=Release \
        -DCMAKE_CXX_STANDARD=17
    
    # Use -j2 NOT -j4 to prevent OOM on Pi 5 4GB
    make -j2
    make install
    ldconfig
    
    # There used to be a block here that copied protobuf headers out
    # of aasdk/build/_deps/protobuf-src/, on the stated grounds that
    # "aasdk uses CMake FetchContent to download and compile
    # protobuf."
    #
    # It does not. openDsh/aasdk calls find_package(Protobuf REQUIRED)
    # in both CMakeLists, and its own Debian packaging lists
    # libprotobuf-dev as a dependency. There is no FetchContent
    # anywhere in it, so _deps/ never existed and that block copied
    # nothing, every time, in silence.
    #
    # What it masked was that protobuf was never installed at all -
    # which is why a clean machine failed at cmake with
    #
    #   Could NOT find Protobuf (missing: Protobuf_LIBRARIES
    #   Protobuf_INCLUDE_DIR)
    #
    # libprotobuf-dev and protobuf-compiler are in step 1 now. Debian
    # trixie ships 3.21, which is the era aasdk was written for and
    # predates protobuf's abseil dependency, so this needs no
    # source build and no pinning.
    ldconfig
fi

echo -e "${GREEN}[3/8] aasdk ready${NC}"

# ============================================
# STEP 4: Build OpenAuto (openDsh fork)
# ============================================
# OpenAuto is the actual Android Auto head unit application.
# The openDsh fork supports GStreamer video (required for Pi 5 which has no OMX).
step_header "4/8" "Building OpenAuto (openDsh)..."

cd "$OPENAUTO_DIR"

if [ -f "$OPENAUTO_DIR/openauto/build/bin/autoapp" ] && [ "$FORCE_REBUILD" = false ]; then
    echo -e "${GREEN}OpenAuto already built, skipping...${NC}"
else
    rm -rf openauto 2>/dev/null || true
    git_clone_retry "https://github.com/openDsh/openauto.git" "openauto" "develop"
    
    cd openauto
    
    # ── CRITICAL PATCH: RtAudio 6.x Compatibility ──
    # Pi 5 (Bookworm) ships RtAudio 6.x which renamed RtAudioError to std::exception.
    # Without this patch, openauto will NOT compile on Pi 5.
    echo -e "${YELLOW}Patching for RtAudio 6.x compatibility...${NC}"
    
    if [ -f openauto/Projection/RtAudioOutput.cpp ]; then
        sed -i 's/RtAudioError/std::exception/g' openauto/Projection/RtAudioOutput.cpp
        echo -e "${GREEN}RtAudio 6.x patch applied${NC}"
    else
        echo -e "${YELLOW}Warning: RtAudioOutput.cpp not found at expected path${NC}"
    fi
    
    # ── CRITICAL PATCH: Disable OMX/VideoCore for Pi 5 ──
    # Pi 5 does NOT have VideoCore/OMX hardware acceleration.
    # These sed commands comment out the OMX-specific definitions in CMakeLists.txt
    # so the build uses GStreamer instead.
    echo -e "${YELLOW}Disabling OMX/VideoCore for Pi 5 (using GStreamer instead)...${NC}"
    
    if [ -f CMakeLists.txt ]; then
        sed -i 's/^[[:space:]]*add_definitions(-DUSE_OMX/# add_definitions(-DUSE_OMX/' CMakeLists.txt 2>/dev/null || true
        sed -i 's/^[[:space:]]*set(BCM_HOST_LIBRARIES/# set(BCM_HOST_LIBRARIES/' CMakeLists.txt 2>/dev/null || true
        sed -i 's/^[[:space:]]*set(BCM_HOST_INCLUDE_DIRS/# set(BCM_HOST_INCLUDE_DIRS/' CMakeLists.txt 2>/dev/null || true
        sed -i 's/^[[:space:]]*set(ILCLIENT_INCLUDE_DIRS/# set(ILCLIENT_INCLUDE_DIRS/' CMakeLists.txt 2>/dev/null || true
        sed -i 's/^[[:space:]]*set(ILCLIENT_LIBRARIES/# set(ILCLIENT_LIBRARIES/' CMakeLists.txt 2>/dev/null || true
        echo -e "${GREEN}OMX/VideoCore disabled in CMakeLists.txt${NC}"
    fi
    
    rm -rf build 2>/dev/null || true
    mkdir -p build && cd build
    
    # Build flags for Pi 5:
    # -DCMAKE_CXX_STANDARD=17 : Required for modern protobuf compatibility
    #
    # There used to be a -DNOPI=ON here, commented as disabling
    # Pi-specific OMX/VideoCore hardware acceleration. openDsh's
    # openauto has no such variable, and cmake said so on every single
    # build:
    #
    #   CMake Warning:
    #     Manually-specified variables were not used by the project:
    #       NOPI
    #
    # So the flag did nothing and the comment described behaviour that
    # was never happening - which is worse than no comment, because
    # anyone later wondering about hardware decoding would have read
    # it and looked elsewhere. NOPI belongs to the older f1xpl tree.
    #
    # NOTE: Do NOT use -DGST_BUILD=TRUE — it requires QGlib (qt-gstreamer)
    # which was removed from Debian Bookworm. Qt Multimedia uses GStreamer
    # automatically under the hood via its GStreamer backend plugin, so
    # video decoding still works through GStreamer without the QGlib wrapper.
    cmake .. \
        -DCMAKE_BUILD_TYPE=Release \
        -DCMAKE_CXX_STANDARD=17
    
    # Use -j2 NOT -j4 to prevent OOM on Pi 5 4GB
    make -j2
fi

echo -e "${GREEN}[4/8] OpenAuto ready${NC}"

# ============================================
# STEP 5: Create Launcher Script
# ============================================
step_header "5/8" "Creating launcher..."

# The launcher lives in scripts/openauto-launcher as a real file
# rather than a heredoc. It is also the file that decides where
# autoapp keeps its settings - see the comment in it.
#
# Linked, not copied.
#
# It used to be copied here, with a comment saying that meant it could
# be fixed with a cp rather than a full reinstall. Nothing ever ran
# that cp. So every change to the launcher landed in the repo, git
# pull reported success, and the Pi went on running whatever this
# installer had copied months earlier - silently, with no version to
# compare and nothing to say the two had diverged. The screen-handoff
# fade shipped, was pulled, and did nothing at all for exactly that
# reason.
#
# A symlink removes the second copy, so there is nothing to go stale:
# git pull updates the file the service actually executes. The repo
# was already load-bearing anyway - frank-backend and frank-kiosk both
# run straight out of it - so this is the odd one out being brought
# into line rather than a new dependency.
LAUNCHER_SRC="$SCRIPT_DIR/openauto-launcher"
if [ ! -f "$LAUNCHER_SRC" ]; then
    echo -e "${RED}openauto-launcher not found next to this script${NC}"
    exit 1
fi

# The service runs it directly, so the repo copy is the one that needs
# the bit set, not a copy in /usr/local/bin.
chmod +x "$LAUNCHER_SRC"
ln -sfn "$LAUNCHER_SRC" /usr/local/bin/openauto-launcher

if [ ! -x /usr/local/bin/openauto-launcher ]; then
    echo -e "${RED}/usr/local/bin/openauto-launcher does not resolve to an"
    echo -e "executable file. Is $LAUNCHER_SRC readable by all?${NC}"
    exit 1
fi

# Create convenience symlinks
ln -sf /usr/local/bin/openauto-launcher /usr/local/bin/android-auto
ln -sf /usr/local/bin/openauto-launcher /usr/local/bin/openauto

echo -e "${GREEN}[5/8] Launcher created (android-auto, openauto, openauto-launcher)${NC}"

# ============================================
# STEP 6: Setup USB Auto-Detect + Permissions
# ============================================
step_header "6/8" "Setting up USB auto-detect and permissions..."

# Detect the project directory (where FRANK dashboard is installed)
# There was a FRANK_PROJECT_DIR probe here, looking for the dash in
# /home/<user>/DigitalDash or /opt/frank. It was assigned in three
# places and read in none, and neither path is where the project
# actually lives on this Pi (~/projects/DigitalDash). So it looked
# like the script located the project that way, and it never did.
#
# SCRIPT_DIR at the top is the real answer, and it works wherever the
# checkout is.

# USB permissions only — no auto-detect monitor

# Simple USB permissions for Android devices — NO auto-detect triggers
cat > /etc/udev/rules.d/51-android.rules << 'EOF'
# FRANK Dashboard - Android USB permissions only
# Grants USB access to plugdev group for ADB/OpenAuto

# Google (Pixel)
SUBSYSTEM=="usb", ATTR{idVendor}=="18d1", MODE="0666", GROUP="plugdev"
# Samsung
SUBSYSTEM=="usb", ATTR{idVendor}=="04e8", MODE="0666", GROUP="plugdev"
# OnePlus
SUBSYSTEM=="usb", ATTR{idVendor}=="2a70", MODE="0666", GROUP="plugdev"
# Xiaomi
SUBSYSTEM=="usb", ATTR{idVendor}=="2717", MODE="0666", GROUP="plugdev"
# Huawei
SUBSYSTEM=="usb", ATTR{idVendor}=="12d1", MODE="0666", GROUP="plugdev"
# Motorola
SUBSYSTEM=="usb", ATTR{idVendor}=="22b8", MODE="0666", GROUP="plugdev"
# Sony
SUBSYSTEM=="usb", ATTR{idVendor}=="0fce", MODE="0666", GROUP="plugdev"
# HTC
SUBSYSTEM=="usb", ATTR{idVendor}=="0bb4", MODE="0666", GROUP="plugdev"
# LG
SUBSYSTEM=="usb", ATTR{idVendor}=="1004", MODE="0666", GROUP="plugdev"
# OPPO / Realme
SUBSYSTEM=="usb", ATTR{idVendor}=="22d9", MODE="0666", GROUP="plugdev"
# Nokia
SUBSYSTEM=="usb", ATTR{idVendor}=="0421", MODE="0666", GROUP="plugdev"
# Nothing Phone
SUBSYSTEM=="usb", ATTR{idVendor}=="2970", MODE="0666", GROUP="plugdev"

# There used to be a catch-all here:
#
#   SUBSYSTEM=="usb", MODE="0666", GROUP="plugdev"
#
# with no ATTR match, so it applied to EVERY USB device on the Pi -
# storage, a USB-CAN adapter, anything plugged in - and made all of
# them world-writable. It also made every rule above it pointless,
# since the last matching rule wins.
#
# If a phone is not in the list above, add it rather than widening
# the net. Plug it in and run:
#
#   lsusb
#
# then take the four hex digits before the colon as idVendor.
EOF

# Add the actual user (not root) to plugdev group for USB access
REAL_USER="${SUDO_USER:-$(logname 2>/dev/null || echo pi)}"
usermod -aG plugdev "$REAL_USER" 2>/dev/null || true

# ── Start Android Auto when a phone appears ──
#
# autoapp exits when the phone is unplugged, so without this nothing
# is listening the next time you plug in: the phone charges, the head
# unit stays dark, and the only way back is an ssh session.
#
# Not enabled at boot on purpose - see the [Install] note in the unit.
REAL_HOME="$(getent passwd "$REAL_USER" | cut -d: -f6)"
if [ -f "$SCRIPT_DIR/frank-openauto.service" ]; then
    sed -e "s#__USER__#$REAL_USER#g" \
        -e "s#__HOME__#${REAL_HOME:-/home/$REAL_USER}#g" \
        "$SCRIPT_DIR/frank-openauto.service" \
        > /etc/systemd/system/frank-openauto.service
    sed -e "s#__USER__#$REAL_USER#g" \
        -e "s#__HOME__#${REAL_HOME:-/home/$REAL_USER}#g" \
        "$SCRIPT_DIR/frank-openauto-setup.service" \
        > /etc/systemd/system/frank-openauto-setup.service
    cp "$SCRIPT_DIR/52-frank-openauto.rules" /etc/udev/rules.d/52-frank-openauto.rules

    # ── Let the dash start and stop Android Auto, and nothing else ──
    #
    # The backend runs as the login user; systemd units need root.
    # This is the smallest hole that does the job: two verbs, two
    # units, named in full. visudo -c before installing, because a
    # malformed sudoers file locks sudo out of the whole machine.
    SUDOERS_TMP="$(mktemp)"
    cat > "$SUDOERS_TMP" << SUDOEOF
# Installed by FRANK install_openauto.sh. Lets the dashboard's
# Android Auto Options page start and stop these two units without a
# password. Nothing else is permitted.
$REAL_USER ALL=(root) NOPASSWD: /usr/bin/systemctl start frank-openauto-setup.service
$REAL_USER ALL=(root) NOPASSWD: /usr/bin/systemctl stop frank-openauto-setup.service
$REAL_USER ALL=(root) NOPASSWD: /usr/bin/systemctl stop frank-openauto.service
SUDOEOF
    if visudo -c -f "$SUDOERS_TMP" >/dev/null 2>&1; then
        install -m 0440 "$SUDOERS_TMP" /etc/sudoers.d/frank-openauto
        echo -e "${GREEN}Dash may start/stop Android Auto (and nothing else)${NC}"
    else
        echo -e "${RED}Generated sudoers file did not validate - not installing it.${NC}"
        echo -e "${YELLOW}The Android Auto Options page will not be able to act.${NC}"
    fi
    rm -f "$SUDOERS_TMP"

    systemctl daemon-reload
    echo -e "${GREEN}Android Auto starts on plug-in (frank-openauto.service)${NC}"
else
    echo -e "${YELLOW}frank-openauto.service not found next to this script - skipping${NC}"
fi

udevadm control --reload-rules
udevadm trigger

echo -e "${GREEN}[6/8] USB auto-detect + permissions configured for user: $REAL_USER${NC}"

# ============================================
# STEP 7: Restore Swap to Normal
# ============================================
step_header "7/8" "Restoring swap to normal size..."

# One implementation, called here on the happy path and by the EXIT
# trap on any other. restore_swap clears SWAP_RAISED, so the trap
# firing afterwards is a no-op rather than a second restore.
restore_swap
trap - EXIT

echo -e "${GREEN}[7/8] Swap restored${NC}"

# ============================================
# STEP 8: Verify Installation
# ============================================
step_header "8/8" "Verifying installation..."

AUTOAPP_BIN=""
if [ -f "$OPENAUTO_DIR/openauto/build/bin/autoapp" ]; then
    AUTOAPP_BIN="$OPENAUTO_DIR/openauto/build/bin/autoapp"
elif [ -f "$OPENAUTO_DIR/openauto/bin/autoapp" ]; then
    AUTOAPP_BIN="$OPENAUTO_DIR/openauto/bin/autoapp"
fi

echo ""
echo "──── Installation Verification ────"
echo ""

# Check all components
PASS=true

check_component() {
    local name="$1"
    local path="$2"
    if [ -f "$path" ] || [ -x "$path" ]; then
        echo -e "  ${GREEN}[PASS]${NC} $name: $path"
    else
        echo -e "  ${RED}[FAIL]${NC} $name: $path"
        PASS=false
    fi
}

check_component "h264bitstream"    "/usr/local/lib/libh264bitstream.a"
check_component "aasdk library"    "/usr/local/lib/libaasdk.so"
check_component "autoapp binary"   "${AUTOAPP_BIN:-NOT_FOUND}"
check_component "launcher"         "/usr/local/bin/openauto-launcher"
check_component "udev rules"       "/etc/udev/rules.d/51-android.rules"

echo ""

if [ -n "$AUTOAPP_BIN" ] && [ "$PASS" = true ]; then
    echo "=========================================="
    echo -e "${GREEN}  OpenAuto Installation Complete!${NC}"
    echo "=========================================="
    echo ""
    echo "  Binary:   $AUTOAPP_BIN"
    echo "  Launcher: /usr/local/bin/openauto-launcher"
    echo "  Symlinks: android-auto, openauto"
    echo ""
    echo "  Build time: $(($SECONDS / 60)) minutes $(($SECONDS % 60)) seconds"
    echo ""
    echo -e "${YELLOW}  Usage:${NC}"
    echo "    1. Connect phone via USB"
    echo "    2. Enable USB debugging on phone"
    echo "    3. Run: android-auto"
    echo "    4. Accept USB debugging prompt on phone"
    echo ""
    echo -e "${YELLOW}  Troubleshooting:${NC}"
    echo "    - Rebuild:  sudo bash install_openauto.sh --force"
    echo "    - Check ADB: adb devices"
    echo "    - Test launch: openauto-launcher"
    echo ""
else
    echo -e "${RED}Installation FAILED${NC}"
    echo ""
    echo "Checked paths:"
    echo "  - $OPENAUTO_DIR/openauto/build/bin/autoapp"
    echo "  - $OPENAUTO_DIR/openauto/bin/autoapp"
    echo ""
    echo "Try running with --force flag:"
    echo "  sudo bash install_openauto.sh --force"
    echo ""
    exit 1
fi
