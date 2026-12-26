import {
  wifiLine, bluetoothLine, wifiIsOn, bluetoothIsOn, radioIsControllable,
} from '../connectivityLines';

const DASH = '\u2014';

describe('wifiLine', () => {
  it('says the backend is unreachable rather than guessing', () => {
    expect(wifiLine(null)).toBe('Cannot reach the backend');
    expect(wifiLine(undefined)).toBe('Cannot reach the backend');
  });

  it('passes the backend reason through when the tool is missing', () => {
    expect(wifiLine({ available: false, reason: 'NetworkManager not installed' }))
      .toBe('NetworkManager not installed');
  });

  it('falls back to a word rather than printing nothing', () => {
    expect(wifiLine({ available: false, reason: null })).toBe('Unavailable');
  });

  it('distinguishes a radio that is off from one we cannot read', () => {
    // The distinction this module exists for. Both are "not on", and
    // telling the driver they are the same thing is the failure.
    const off = wifiLine({ available: true, radio: false });
    const unknown = wifiLine({ available: false, reason: 'NetworkManager is not responding' });
    expect(off).not.toBe(unknown);
    expect(off).toBe('Radio off');
    expect(unknown).toContain('not responding');
  });

  it('says when the radio is on but joined to nothing', () => {
    expect(wifiLine({ available: true, radio: true, network: null }))
      .toBe('On, not joined to a network');
  });

  it('shows a refusal reason in place of the status', () => {
    // A switch that moves and snaps back with no explanation is the
    // worst outcome of the three.
    expect(wifiLine({ available: true, radio: true }, 'Not permitted - the sudoers drop-in is missing'))
      .toBe('Not permitted - the sudoers drop-in is missing');
  });

  it('names the network and signal', () => {
    expect(wifiLine({
      available: true, radio: true, network: { ssid: 'HomeNet', signal: 72 },
    })).toBe(`On ${DASH} HomeNet (72%)`);
  });

  it('omits the percentage when the signal could not be read', () => {
    expect(wifiLine({
      available: true, radio: true, network: { ssid: 'HomeNet', signal: null },
    })).toBe(`On ${DASH} HomeNet`);
  });

  it('keeps a zero signal, which is a real reading', () => {
    expect(wifiLine({
      available: true, radio: true, network: { ssid: 'HomeNet', signal: 0 },
    })).toBe(`On ${DASH} HomeNet (0%)`);
  });

  it('names a hidden network rather than printing an empty string', () => {
    expect(wifiLine({
      available: true, radio: true, network: { ssid: null, signal: 88 },
    })).toBe(`On ${DASH} hidden network (88%)`);
  });

  it('an error outranks every other branch, including an unreachable backend', () => {
    expect(wifiLine(null, 'Timed out')).toBe('Timed out');
    expect(wifiLine({ available: false, reason: 'x' }, 'Timed out')).toBe('Timed out');
  });
});

describe('bluetoothLine', () => {
  it('says the backend is unreachable rather than guessing', () => {
    expect(bluetoothLine(null)).toBe('Cannot reach the backend');
  });

  it('passes the backend reason through', () => {
    expect(bluetoothLine({ available: false, reason: 'BlueZ not installed' }))
      .toBe('BlueZ not installed');
  });

  it('distinguishes powered off from unreadable', () => {
    const off = bluetoothLine({ available: true, powered: false });
    const unknown = bluetoothLine({ available: false, reason: 'No Bluetooth adapter' });
    expect(off).not.toBe(unknown);
    expect(off).toBe('Powered off');
  });

  it('says when it is on with nothing connected', () => {
    expect(bluetoothLine({ available: true, powered: true, devices: [] }))
      .toBe('On, nothing connected');
  });

  it('shows a refusal reason in place of the status', () => {
    expect(bluetoothLine({ available: true, powered: true }, 'The command failed'))
      .toBe('The command failed');
  });

  it('names a single connected device', () => {
    expect(bluetoothLine({
      available: true, powered: true, devices: [{ name: 'Pixel 8' }],
    })).toBe(`On ${DASH} Pixel 8`);
  });

  it('counts the rest when several are connected', () => {
    expect(bluetoothLine({
      available: true,
      powered: true,
      devices: [{ name: 'Pixel 8' }, { name: 'Speaker' }, { name: 'Watch' }],
    })).toBe(`On ${DASH} Pixel 8 +2 more`);
  });

  it('falls back to the address when a device has no name', () => {
    expect(bluetoothLine({
      available: true, powered: true, devices: [{ name: null, address: 'AA:BB:CC:DD:EE:FF' }],
    })).toBe(`On ${DASH} AA:BB:CC:DD:EE:FF`);
  });

  it('does not crash when devices is missing entirely', () => {
    expect(bluetoothLine({ available: true, powered: true }))
      .toBe('On, nothing connected');
  });
});

describe('switch position', () => {
  it('follows the real radio, not a stored setting', () => {
    expect(wifiIsOn({ available: true, radio: true })).toBe(true);
    expect(wifiIsOn({ available: true, radio: false })).toBe(false);
    expect(bluetoothIsOn({ available: true, powered: true })).toBe(true);
    expect(bluetoothIsOn({ available: true, powered: false })).toBe(false);
  });

  it('draws unknown as off', () => {
    // A switch has two positions; the line above carries the nuance.
    expect(wifiIsOn(null)).toBe(false);
    expect(wifiIsOn({ available: false, radio: null })).toBe(false);
    expect(bluetoothIsOn(null)).toBe(false);
    expect(bluetoothIsOn({ available: false, powered: null })).toBe(false);
  });

  it('never reports on when the backend said unavailable, whatever the radio field says', () => {
    // A stale radio:true arriving alongside available:false must not
    // light the switch.
    expect(wifiIsOn({ available: false, radio: true })).toBe(false);
    expect(bluetoothIsOn({ available: false, powered: true })).toBe(false);
  });

  it('returns a boolean, not a truthy object', () => {
    expect(wifiIsOn({ available: true, radio: 1 })).toBe(true);
    expect(typeof wifiIsOn(undefined)).toBe('boolean');
  });
});

describe('radioIsControllable', () => {
  it('is true whenever the radio can be read', () => {
    expect(radioIsControllable({ available: true, radio: false })).toBe(true);
    expect(radioIsControllable({ available: true, powered: true })).toBe(true);
  });

  it('is false when we cannot read it at all', () => {
    // Not pretending to control something we cannot even see.
    expect(radioIsControllable(null)).toBe(false);
    expect(radioIsControllable(undefined)).toBe(false);
    expect(radioIsControllable({ available: false, reason: 'NetworkManager not installed' })).toBe(false);
  });

  it('returns a boolean', () => {
    expect(typeof radioIsControllable(undefined)).toBe('boolean');
  });
});
