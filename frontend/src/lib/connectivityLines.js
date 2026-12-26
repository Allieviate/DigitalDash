/*
 * What the Wi-Fi and Bluetooth rows say, in one line each.
 *
 * Pure and separate from the tab so the distinction these exist to
 * make can be tested. That distinction is between "off" and "we
 * cannot tell", which this project has had to relearn twice on the
 * CAN side: a latched bus that went quiet kept reporting fresh, and a
 * telltale read the wrong field and stayed dark whatever happened.
 * Both were a confident answer standing in for a missing one.
 *
 * So there are four distinct outcomes per radio, not two:
 *   - the backend is unreachable        -> say so
 *   - the tool is missing or not talking -> say what the backend said
 *   - the radio is genuinely off         -> say off
 *   - the radio is on                    -> say what it is attached to
 *
 * The switch acts now: a readable radio is a switchable one, backed by
 * a sudoers drop-in permitting exactly four command lines. When that
 * drop-in is missing the POST comes back refused, and `error` carries
 * the backend's reason so the row says why instead of silently
 * snapping back - a switch that moves and then returns with no
 * explanation is the worst of the three outcomes.
 */

export function wifiLine(wifi, error) {
  if (error) return error;
  if (!wifi) return 'Cannot reach the backend';
  if (!wifi.available) return wifi.reason || 'Unavailable';
  if (!wifi.radio) return 'Radio off';
  if (!wifi.network) return 'On, not joined to a network';
  const signal = wifi.network.signal;
  const pct = Number.isFinite(signal) ? ` (${signal}%)` : '';
  return `On \u2014 ${wifi.network.ssid || 'hidden network'}${pct}`;
}

export function bluetoothLine(bt, error) {
  if (error) return error;
  if (!bt) return 'Cannot reach the backend';
  if (!bt.available) return bt.reason || 'Unavailable';
  if (!bt.powered) return 'Powered off';
  const devices = bt.devices || [];
  if (devices.length === 0) return 'On, nothing connected';
  const first = devices[0].name || devices[0].address || 'a device';
  return devices.length === 1
    ? `On \u2014 ${first}`
    : `On \u2014 ${first} +${devices.length - 1} more`;
}

/* Whether the switch should be drawn in its "on" position.
 *
 * Reads the real radio, never a stored setting. The old rows read
 * settings.wifi_enabled, a value the Pi never saw, so the switch
 * showed whatever had last been tapped rather than what the hardware
 * was doing. Unknown draws as off, because a switch has only two
 * positions and the line above carries the nuance. */
export function wifiIsOn(wifi) {
  return Boolean(wifi && wifi.available && wifi.radio);
}

export function bluetoothIsOn(bt) {
  return Boolean(bt && bt.available && bt.powered);
}

/* Whether the switch may be moved at all.
 *
 * A radio we cannot read is one we must not pretend to control, so the
 * row greys out and the line says why. A radio we CAN read is live,
 * even if the sudoers drop-in turns out to be missing - that failure
 * surfaces as a reason on the row when the POST is refused, which is
 * more use than a control greyed out for a cause nobody can see. */
export function radioIsControllable(status) {
  return Boolean(status && status.available);
}
