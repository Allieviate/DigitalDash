/*
 * What the Bluetooth devices screen may claim.
 *
 * The one that matters most: null is not false. bluetoothctl's info
 * output may simply not carry a Trusted line, and a device whose
 * trust we could not read is not a device we know to be untrusted.
 * Treating the two the same would put "Not trusted" under a phone
 * that is perfectly trusted, and offer a button to fix a problem
 * that does not exist.
 */
import {
  DISCOVERABLE_SECONDS, devicesFrom, pairingState, pairingLine,
  discoverableRemaining, countdownLabel, deviceStatus, deviceLabel,
  canTrust, findMeLine,
} from '../bluetoothPairing';

const ON = { available: true, powered: true, name: 'FRANK' };
const LIST = (devices) => ({ available: true, reason: null, devices });

describe('devicesFrom', () => {
  it('is empty unless the list actually came back', () => {
    expect(devicesFrom(null)).toEqual([]);
    expect(devicesFrom({ available: false, devices: [{ address: 'x' }] })).toEqual([]);
    expect(devicesFrom({ available: true, devices: null })).toEqual([]);
  });
});

describe('pairingState', () => {
  it('blames the radio before the list', () => {
    expect(pairingState({ radio: { available: true, powered: false }, list: LIST([]) }))
      .toBe('off');
    expect(pairingState({ radio: { available: false }, list: LIST([]) }))
      .toBe('unavailable');
  });

  it('separates a refused listing from an empty one', () => {
    expect(pairingState({ radio: ON, list: { available: false, reason: 'BlueZ not installed', devices: [] } }))
      .toBe('refused');
    expect(pairingState({ radio: ON, list: LIST([]) })).toBe('none');
  });

  it('reports an unreachable backend above all', () => {
    expect(pairingState({ radio: ON, list: LIST([{ address: 'a' }]), error: 'unreachable' }))
      .toBe('unreachable');
  });

  it('is loading before the first answer', () => {
    expect(pairingState({ radio: ON, list: null })).toBe('loading');
  });

  it('is ok once there is a device', () => {
    expect(pairingState({ radio: ON, list: LIST([{ address: 'a' }]) })).toBe('ok');
  });
});

describe('pairingLine', () => {
  it('gives a reason for every state without a list', () => {
    ['unreachable', 'unavailable', 'off', 'loading', 'refused', 'none']
      .forEach((s) => expect(typeof pairingLine(s, null, null)).toBe('string'));
  });

  it('says nothing when there are devices to show', () => {
    expect(pairingLine('ok', ON, LIST([{ address: 'a' }]))).toBeNull();
  });

  it('never claims nothing is paired when the radio is off', () => {
    expect(pairingLine('off', null, null)).not.toMatch(/paired/i);
  });
});

describe('discoverableRemaining', () => {
  const t0 = 1_000_000;

  it('counts down', () => {
    expect(discoverableRemaining(t0, t0)).toBe(DISCOVERABLE_SECONDS);
    expect(discoverableRemaining(t0, t0 + 60_000)).toBe(DISCOVERABLE_SECONDS - 60);
  });

  it('bottoms out at zero rather than going negative', () => {
    expect(discoverableRemaining(t0, t0 + 10_000_000)).toBe(0);
  });

  it('is null when it was never started, which is not the same as zero', () => {
    // Zero means the window closed; null means there was never one.
    expect(discoverableRemaining(null, t0)).toBeNull();
    expect(discoverableRemaining(undefined, t0)).toBeNull();
    expect(discoverableRemaining(t0, NaN)).toBeNull();
  });
});

describe('countdownLabel', () => {
  it('reads as m:ss', () => {
    expect(countdownLabel(180)).toBe('3:00');
    expect(countdownLabel(65)).toBe('1:05');
    expect(countdownLabel(9)).toBe('0:09');
  });

  it('is null once there is nothing left to count', () => {
    expect(countdownLabel(0)).toBeNull();
    expect(countdownLabel(-5)).toBeNull();
    expect(countdownLabel(null)).toBeNull();
  });
});

describe('deviceStatus', () => {
  it('reports a connected device', () => {
    expect(deviceStatus({ connected: true }).label).toBe('Connected');
  });

  it('reports a paired but disconnected one', () => {
    expect(deviceStatus({ connected: false, trusted: true }).label).toBe('Paired');
  });

  it('flags one we know is untrusted', () => {
    expect(deviceStatus({ connected: false, trusted: false }).label).toBe('Not trusted');
  });

  it('says nothing about a device whose flags did not come back', () => {
    // null is not false. An unread Trusted line is not a distrust.
    expect(deviceStatus({ connected: null, trusted: null }).label).toBeNull();
    expect(deviceStatus({}).label).toBeNull();
    expect(deviceStatus(null).label).toBeNull();
  });
});

describe('deviceLabel', () => {
  it('prefers the name', () => {
    expect(deviceLabel({ name: 'Pixel 8', address: 'AA:BB' })).toBe('Pixel 8');
  });

  it('falls back to the address rather than rendering a blank row', () => {
    expect(deviceLabel({ name: null, address: 'AA:BB' })).toBe('AA:BB');
    expect(deviceLabel({ name: '   ', address: 'AA:BB' })).toBe('AA:BB');
  });

  it('has something to say even with neither', () => {
    expect(deviceLabel({})).toBe('Unknown device');
  });
});

describe('canTrust', () => {
  it('is offered only where we know it is not trusted', () => {
    expect(canTrust({ trusted: false })).toBe(true);
    expect(canTrust({ trusted: true })).toBe(false);
    // Not knowing is not a reason to offer a fix.
    expect(canTrust({ trusted: null })).toBe(false);
    expect(canTrust(null)).toBe(false);
  });
});

describe('findMeLine', () => {
  it('names the adapter so it can be picked out', () => {
    expect(findMeLine({ name: 'FRANK' })).toContain('FRANK');
  });

  it('still gives an instruction when the name is unknown', () => {
    expect(findMeLine({ name: null })).toMatch(/phone/i);
    expect(findMeLine(null)).toMatch(/phone/i);
  });

  it('points at the phone, because that is where pairing happens', () => {
    // There is no BlueZ agent, so the dash cannot answer a pairing
    // confirmation. The copy must not imply otherwise.
    expect(findMeLine(ON).toLowerCase()).toContain('phone');
  });
});
