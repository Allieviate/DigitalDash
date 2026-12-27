/*
 * What the Wi-Fi network list is allowed to say.
 *
 * Pure, imports nothing. The same reason ecuLink.js and markerState.js
 * import nothing: these get read by a component that the component
 * tree also reaches, and a cycle hands one module an undefined binding
 * at evaluation time, which fails silently.
 *
 * The distinctions here are the whole point. "No networks found" and
 * "we could not scan" look alike on a screen and mean opposite things
 * - one says the air is empty, the other says we are deaf. The same
 * split the connectivity rows were rebuilt around: off and
 * cannot-tell are different answers.
 */

/** Networks worth drawing, and nothing when the scan did not happen. */
export function networksFrom(scan) {
  if (!scan || scan.available !== true || !Array.isArray(scan.networks)) return [];
  return scan.networks;
}

/**
 * What state the list is in.
 *
 * Order matters. A radio that is off explains an empty list, so it is
 * checked before emptiness - otherwise the screen says "no networks
 * found" about a radio that was never listening.
 */
export function scanState({ radio, scan, error, scanning }) {
  if (error) return 'unreachable';
  if (radio && radio.available === false) return 'radio-unavailable';
  if (radio && radio.on === false) return 'radio-off';
  if (scanning && !scan) return 'scanning';
  if (!scan) return 'scanning';
  if (scan.available !== true) return 'refused';
  if (networksFrom(scan).length === 0) return 'empty';
  return 'ok';
}

/** One line of plain English for that state. */
export function scanLine(state, scan) {
  switch (state) {
    case 'unreachable':       return 'Cannot reach the backend';
    case 'radio-unavailable': return (scan && scan.reason) || 'No Wi-Fi adapter';
    case 'radio-off':         return 'Wi-Fi is off';
    case 'scanning':          return 'Looking for networks…';
    case 'refused':           return (scan && scan.reason) || 'Could not scan';
    case 'empty':             return 'No networks in range';
    default:                  return null;
  }
}

/** Signal as a count of four bars. Null when the AP did not say. */
export function signalBars(signal) {
  if (!Number.isFinite(signal)) return null;
  if (signal >= 75) return 4;
  if (signal >= 50) return 3;
  if (signal >= 25) return 2;
  return 1;
}

/**
 * Whether tapping this network will ask for a password.
 *
 * A saved network does not, because NetworkManager already holds the
 * key - asking again would imply we lost it.
 */
export function needsPassword(network, savedNames) {
  if (!network || !network.secured) return false;
  const saved = Array.isArray(savedNames) ? savedNames : [];
  return !saved.includes(network.ssid);
}

/**
 * The message for a join attempt - and the last place a password
 * could escape.
 *
 * The backend promises its reasons name no secret: it maps nmcli's
 * stderr to fixed phrases rather than passing it through, and a test
 * there plants the password in the stderr being mapped to prove the
 * mapping is what stops the leak. This is the belt to that braces.
 * If a reason ever arrives carrying the password - a backend change,
 * a new nmcli message, a path nobody predicted - it is replaced
 * wholesale rather than shown. The screen loses some detail; the
 * password does not end up in a screenshot of a car dashboard.
 */
export function joinMessage(result, password) {
  if (!result) return { ok: false, line: 'Cannot reach the backend' };
  if (result.ok) return { ok: true, line: 'Connected' };

  const reason = result.reason || 'Could not join';
  if (password && String(password).length > 0 && String(reason).includes(password)) {
    return { ok: false, line: 'Could not join' };
  }
  return { ok: false, line: reason };
}

/** Saved network names, and nothing when the list did not come back. */
export function savedNames(saved) {
  if (!saved || saved.available !== true || !Array.isArray(saved.networks)) return [];
  return saved.networks.filter((n) => typeof n === 'string' && n.length > 0);
}
