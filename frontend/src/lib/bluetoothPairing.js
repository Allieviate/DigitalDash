/*
 * What the Bluetooth devices screen is allowed to say.
 *
 * Pure, imports nothing - same reason as the others.
 *
 * The shape of this screen is decided by something the backend does
 * not have: a BlueZ agent. An agent is the thing that answers the
 * six-digit confirmation a phone puts up during pairing. Without one,
 * the dash cannot complete a pairing it initiates, and it certainly
 * cannot show a code it was never handed.
 *
 * So the dash does not offer to pair. It offers to *be discoverable*,
 * which is exactly what it can do, and says that the pairing happens
 * on the phone. That is not a workaround dressed up as a feature -
 * it is the same flow a car stereo uses, and it is honest about which
 * device is driving.
 *
 * If a confirmation turns out to be needed on this end, that is an
 * agent in the backend, not a label here.
 */

/** How long the adapter stays visible, matching DISCOVERABLE_SECONDS. */
export const DISCOVERABLE_SECONDS = 180;

export function devicesFrom(list) {
  if (!list || list.available !== true || !Array.isArray(list.devices)) return [];
  return list.devices;
}

/**
 * The state of the screen as a whole.
 *
 * Radio before emptiness, as on the Wi-Fi side: a powered-down
 * adapter explains an empty list, and "no devices paired" about a
 * radio that was never on is a different claim than the one the
 * screen would be making.
 */
export function pairingState({ radio, list, error }) {
  if (error) return 'unreachable';
  if (radio && radio.available === false) return 'unavailable';
  if (radio && radio.powered === false) return 'off';
  if (!list) return 'loading';
  if (list.available !== true) return 'refused';
  if (devicesFrom(list).length === 0) return 'none';
  return 'ok';
}

export function pairingLine(state, radio, list) {
  switch (state) {
    case 'unreachable': return 'Cannot reach the backend';
    case 'unavailable': return (radio && radio.reason) || 'No Bluetooth adapter';
    case 'off':         return 'Bluetooth is off';
    case 'loading':     return 'Checking…';
    case 'refused':     return (list && list.reason) || 'Could not list devices';
    case 'none':        return 'No devices paired yet';
    default:            return null;
  }
}

/**
 * Seconds of visibility left.
 *
 * Returns 0 once it has run out and null when it was never started,
 * which are different: one means the window closed, the other that
 * there was never a window. The caller shows a countdown for the
 * first and nothing at all for the second.
 */
export function discoverableRemaining(startedAtMs, nowMs, seconds = DISCOVERABLE_SECONDS) {
  if (!Number.isFinite(startedAtMs)) return null;
  if (!Number.isFinite(nowMs)) return null;
  const left = Math.ceil((startedAtMs + seconds * 1000 - nowMs) / 1000);
  return left > 0 ? left : 0;
}

/** m:ss, for a countdown that is read at a glance. */
export function countdownLabel(secondsLeft) {
  if (!Number.isFinite(secondsLeft) || secondsLeft <= 0) return null;
  const m = Math.floor(secondsLeft / 60);
  const s = secondsLeft % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/**
 * What to say about one device.
 *
 * `trusted` and `connected` may each be null, and null is not false.
 * A device whose Trusted line did not come back is not one we know to
 * be untrusted, so it says nothing rather than accusing it.
 */
export function deviceStatus(device) {
  if (!device) return { tone: 'idle', label: null };
  if (device.connected === true) return { tone: 'live', label: 'Connected' };
  if (device.trusted === false) return { tone: 'warn', label: 'Not trusted' };
  if (device.connected === false) return { tone: 'idle', label: 'Paired' };
  return { tone: 'idle', label: null };
}

/** A device with no name is shown by address rather than as blank. */
export function deviceLabel(device) {
  if (!device) return '';
  const name = typeof device.name === 'string' ? device.name.trim() : '';
  return name || device.address || 'Unknown device';
}

/** Trusting is only worth offering where we know it is not trusted. */
export function canTrust(device) {
  return Boolean(device) && device.trusted === false;
}

/** The instruction, which names the adapter so it can be found. */
export function findMeLine(radio) {
  const name = radio && typeof radio.name === 'string' && radio.name.trim()
    ? radio.name.trim()
    : null;
  return name
    ? `Open Bluetooth settings on your phone and choose ${name}`
    : 'Open Bluetooth settings on your phone and choose this dash';
}
