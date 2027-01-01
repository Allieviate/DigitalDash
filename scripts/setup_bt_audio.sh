#!/usr/bin/env bash
# Make the dash a Bluetooth audio RECEIVER, so a phone has something
# to connect to - and route what arrives to HDMI.
#
# THE FINDING THIS FIXES
#
# `bluetoothctl show | grep -i uuid` on the owner's Pi returned:
#
#   Generic Attribute / Generic Access / SIM Access / PnP Information
#   A/V Remote Control Target / A/V Remote Control / Device Information
#
# No Audio Sink (0000110b). No Handsfree Unit. No Headset.
#
# Every UUID the PHONE advertises is a role the phone plays: Audio
# Source, Handsfree Audio Gateway, A/V Remote Control Target. It is
# looking for a speaker or a car kit. The Pi offered neither, so the
# phone saw a paired, bonded, trusted device with nothing it could
# connect FOR - and tapping connect did nothing at all, rather than
# failing. The Pi could still connect OUTWARD, because that direction
# only needs the phone's services, which is exactly what was observed.
#
# It also explains bt_media.py finding no player. That module reads
# org.bluez.MediaPlayer1, and its own header admits the shapes were
# never confirmed against real hardware. The parsing was fine:
# MediaPlayer1 only exists once a device connects over A2DP, and
# nothing could.
#
# None of this was caused by the pairing lockdown. Pairable off
# blocks new pairings; it has no bearing on an established one.
#
# WHAT A2DP MEANS FOR THE PHONE'S OWN SPEAKER
#
# A2DP is exclusive. Once the phone connects to a sink it STOPS
# playing locally and sends the stream here. A sink with nowhere to
# route is therefore not "metadata only" - it is silence, with the
# audio arriving and being discarded.
#
# So this routes to HDMI. The owner's Android Auto already plays
# through headphones on his monitor, which proves HDMI audio works on
# this Pi, and a USB DAC later is a change of one device name.

set -uo pipefail

GREEN='\033[0;32m'; YELLOW='\033[1;33m'; RED='\033[0;31m'; NC='\033[0m'

echo "[1/4] Installing bluez-alsa-utils..."
# Debian's package, present in Bookworm, which Pi OS is based on. It
# ships its own systemd service and the ALSA glue.
if ! sudo apt install -y bluez-alsa-utils; then
    echo -e "${RED}Could not install bluez-alsa-utils.${NC}"
    echo -e "${YELLOW}Nothing has changed. The dash works as before.${NC}"
    exit 1
fi

echo "[2/4] Setting the profile to SINK..."
# The shipped unit's default profile is not guaranteed to be a2dp-sink
# - and a source does the opposite of what is wanted here, leaving the
# adapter advertising nothing a phone can stream to. Set explicitly in
# a drop-in rather than by editing the packaged unit, so an upgrade
# does not revert it.
#
# The unit is bluez-alsa.service in Debian, not bluealsa.service.
# Checked rather than assumed, because a drop-in for a unit that does
# not exist is silently ignored - which is the failure mode this whole
# script exists to fix a different instance of.
BT_UNIT=""
for candidate in bluez-alsa.service bluealsa.service; do
    if systemctl list-unit-files "$candidate" >/dev/null 2>&1 \
       && systemctl cat "$candidate" >/dev/null 2>&1; then
        BT_UNIT="$candidate"
        break
    fi
done

if [ -z "$BT_UNIT" ]; then
    echo -e "${RED}bluez-alsa installed but no service unit found.${NC}"
    echo -e "${YELLOW}Report this - the package layout has changed.${NC}"
    exit 1
fi
echo -e "  unit is ${GREEN}$BT_UNIT${NC}"

sudo mkdir -p "/etc/systemd/system/$BT_UNIT.d"
sudo tee "/etc/systemd/system/$BT_UNIT.d/10-frank-sink.conf" >/dev/null <<'DROPIN'
# FRANK: the dash RECEIVES audio, it does not send it.
#
# a2dp-sink is what makes the adapter advertise Audio Sink, which is
# the UUID a phone looks for. Without it the phone has nothing to
# connect to and its connect button does nothing at all.
[Service]
ExecStart=
ExecStart=/usr/bin/bluealsa -p a2dp-sink
DROPIN

sudo systemctl daemon-reload
sudo systemctl enable --now "$BT_UNIT" >/dev/null 2>&1 \
    && echo -e "  ${GREEN}$BT_UNIT running as a sink${NC}" \
    || echo -e "  ${YELLOW}$BT_UNIT did not start - check systemctl status $BT_UNIT${NC}"

echo "[3/4] Finding the HDMI audio output..."
# DETECTED, not hardcoded. The Pi 5 exposes HDMI audio as vc4hdmi0 and
# vc4hdmi1, and which one carries the panel depends on which port the
# cable is in. Writing hw:0,0 into a config file and hoping is how a
# thing silently plays into nothing.
#
# The Pi 5 has no analogue output at all - the 3.5mm jack is gone - so
# HDMI or USB is the whole list.
HDMI_DEV="$(aplay -L 2>/dev/null | grep -E '^hdmi:CARD=vc4hdmi[0-9]' | head -1)"

# Fall back to any HDMI-looking device before giving up.
if [ -z "$HDMI_DEV" ]; then
    HDMI_DEV="$(aplay -L 2>/dev/null | grep -E '^(hdmi|sysdefault):' | head -1)"
fi

if [ -z "$HDMI_DEV" ]; then
    echo -e "${YELLOW}No HDMI audio device found.${NC}"
    echo -e "${YELLOW}The sink is installed and your phone can now connect,${NC}"
    echo -e "${YELLOW}but audio will arrive and go nowhere until an output${NC}"
    echo -e "${YELLOW}exists. Check 'aplay -L' with the panel plugged in.${NC}"
    echo
    echo -e "${GREEN}Metadata will work. Audio will not. Said plainly rather${NC}"
    echo -e "${GREEN}than leaving you to find silence on your own.${NC}"
    exit 0
fi
echo -e "  output is ${GREEN}$HDMI_DEV${NC}"

echo "[4/4] Routing the sink to that output..."
# bluealsa-aplay is the piece that moves audio from the Bluetooth sink
# to a real card. Without it, bluealsa accepts the stream and nothing
# plays it - the phone goes quiet and the dash looks broken.
sudo tee /etc/systemd/system/frank-bt-aplay.service >/dev/null <<UNIT
[Unit]
Description=FRANK Bluetooth audio out (sink -> HDMI)
After=$BT_UNIT
Requires=$BT_UNIT

[Service]
Type=simple
ExecStart=/usr/bin/bluealsa-aplay --pcm=$HDMI_DEV
Restart=on-failure
RestartSec=5
User=$USER
SupplementaryGroups=audio

NoNewPrivileges=yes
CapabilityBoundingSet=
PrivateTmp=yes
ProtectHome=yes
RestrictNamespaces=yes
RestrictRealtime=yes
LockPersonality=yes
MemoryDenyWriteExecute=yes
SystemCallArchitectures=native

[Install]
WantedBy=multi-user.target
UNIT

sudo systemctl daemon-reload
sudo systemctl enable --now frank-bt-aplay.service >/dev/null 2>&1 \
    && echo -e "  ${GREEN}routing to $HDMI_DEV${NC}" \
    || echo -e "  ${YELLOW}routing did not start - systemctl status frank-bt-aplay${NC}"

echo
echo -e "${GREEN}Done. Check with:${NC}"
echo "  bluetoothctl show | grep -i uuid     # Audio Sink should now be listed"
echo
echo "Then tap connect on the phone. Expect:"
echo "  - it connects rather than doing nothing"
echo "  - the dash's media controls find a player"
echo "  - audio comes out of HDMI, not the phone - A2DP is exclusive"
