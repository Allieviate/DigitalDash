#!/usr/bin/env bash
# FRANK: the dash is not pairable until somebody asks for it.
#
# THE FINDING
#
# BlueZ leaves the adapter's Pairable property TRUE at boot and
# PairableTimeout at 0 - "0 = disable timer, i.e. stay pairable
# forever". A car's computer therefore advertises itself as willing
# to pair from the moment it powers up, indefinitely, with nobody
# present.
#
# The owner's concern, in his words: "you can still pick up quite a
# bit of information through just basically connecting to the Pi ...
# someone's able to get that information by connecting via Bluetooth
# spoofing."
#
# WHY THIS IS A SCRIPT AND NOT A CONFIG FILE
#
# It was first written as a drop-in at /etc/bluetooth/main.conf.d/
# setting `Pairable = false`. Both halves of that were wrong:
#
#   1. main.conf.d is NOT supported. It was proposed to BlueZ and
#      explicitly rejected - upstream's position is that /etc belongs
#      to the admin and a package upgrade overwriting main.conf is the
#      packager doing something wrong. A file there is ignored.
#
#   2. There is no `Pairable` key in main.conf at all. Pairable and
#      Discoverable are runtime properties on org.bluez.Adapter1, set
#      over D-Bus. Only the TIMEOUTS are config.
#
# So the file would have been silently ignored AND would have been
# setting a key that does not exist. It would have looked exactly
# like a fix. Checked before shipping, which is the only reason this
# script exists instead.
#
# PairableTimeout belongs in main.conf and is handled by setup_pi.sh.
# The adapter's own state is this script's job, at every boot,
# because it is a property and not a setting.

set -euo pipefail

BTCTL="$(command -v bluetoothctl || echo /usr/bin/bluetoothctl)"
[ -x "$BTCTL" ] || { echo "bluetoothctl not found; nothing to lock down"; exit 0; }

# Pairable off. The dash turns it back on for a bounded window when
# the driver asks, through the loopback-only /system/bluetooth/pairable
# endpoint - pairing becomes an act rather than a standing state.
#
# This does NOT stop an already-paired phone from connecting. Paired
# devices keep working across reboots, which is the entire point of
# pairing, so the driver's own phone is unaffected.
"$BTCTL" pairable off >/dev/null 2>&1 || true

# Discoverable off too. BlueZ's DiscoverableTimeout already expires it
# after 180s, but that only helps if something turned it on; the point
# here is that nothing has, and it starts off.
"$BTCTL" discoverable off >/dev/null 2>&1 || true

echo "Bluetooth: pairable off, discoverable off"
