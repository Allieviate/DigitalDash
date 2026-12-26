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
 * Every line also carries "switch not wired yet" while the radio is
 * readable but not controllable. Reading the radio is wired; changing
 * it needs privileges and is a separate piece of work. Until then the
 * switch is inert, and a line that did not say so would leave an
 * inert control looking like a working one.
 */

const NOT_WIRED = '\u2014 switch not wired yet';

export function wifiLine(wifi) {
  if (!wifi) return 'Cannot reach the backend';
  if (!wifi.available) return wifi.reason || 'Unavailable';
  if (!wifi.radio) return `Radio off ${NOT_WIRED}`;
  if (!wifi.network) return `On, not joined ${NOT_WIRED}`;
  const signal = wifi.network.signal;
  const pct = Number.isFinite(signal) ? ` (${signal}%)` : '';
  return `On \u2014 ${wifi.network.ssid || 'hidden network'}${pct}`;
}

export function bluetoothLine(bt) {
  if (!bt) return 'Cannot reach the backend';
  if (!bt.available) return bt.reason || 'Unavailable';
  if (!bt.powered) return `Powered off ${NOT_WIRED}`;
  const devices = bt.devices || [];
  if (devices.length === 0) return `On, nothing connected ${NOT_WIRED}`;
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
