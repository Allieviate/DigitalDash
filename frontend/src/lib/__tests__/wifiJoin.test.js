/*
 * What the network list is allowed to say.
 *
 * The distinctions are the point. "No networks in range" and "we
 * could not scan" look alike on a screen and mean opposite things -
 * one says the air is empty, the other says we are deaf. Same split
 * the connectivity rows were rebuilt around.
 */
import {
  networksFrom, scanState, scanLine, signalBars, needsPassword,
  joinMessage, savedNames,
} from '../wifiJoin';

const ON = { available: true, on: true };
const OK = (networks) => ({ available: true, reason: null, networks });

describe('networksFrom', () => {
  it('is empty unless the scan actually happened', () => {
    expect(networksFrom(null)).toEqual([]);
    expect(networksFrom({ available: false, networks: [{ ssid: 'x' }] })).toEqual([]);
    expect(networksFrom({ available: true, networks: null })).toEqual([]);
  });

  it('passes the networks through when it did', () => {
    expect(networksFrom(OK([{ ssid: 'a' }]))).toEqual([{ ssid: 'a' }]);
  });
});

describe('scanState', () => {
  it('reports the backend being unreachable above all else', () => {
    expect(scanState({ radio: ON, scan: OK([{ ssid: 'a' }]), error: 'unreachable' }))
      .toBe('unreachable');
  });

  it('blames the radio before blaming the air', () => {
    // The ordering that matters: an off radio explains an empty list,
    // so saying "no networks in range" about it would be a lie.
    expect(scanState({ radio: { available: true, on: false }, scan: OK([]) }))
      .toBe('radio-off');
    expect(scanState({ radio: { available: false }, scan: OK([]) }))
      .toBe('radio-unavailable');
  });

  it('separates a refused scan from an empty one', () => {
    expect(scanState({ radio: ON, scan: { available: false, reason: 'Could not scan', networks: [] } }))
      .toBe('refused');
    expect(scanState({ radio: ON, scan: OK([]) })).toBe('empty');
  });

  it('is scanning before the first answer', () => {
    expect(scanState({ radio: ON, scan: null, scanning: true })).toBe('scanning');
    expect(scanState({ radio: ON, scan: null })).toBe('scanning');
  });

  it('is ok once there is something to tap', () => {
    expect(scanState({ radio: ON, scan: OK([{ ssid: 'a' }]) })).toBe('ok');
  });
});

describe('scanLine', () => {
  it('gives a reason for every state that has no list', () => {
    ['unreachable', 'radio-unavailable', 'radio-off', 'scanning', 'refused', 'empty']
      .forEach((s) => expect(typeof scanLine(s, null)).toBe('string'));
  });

  it('says nothing when there is a list to show instead', () => {
    expect(scanLine('ok', OK([{ ssid: 'a' }]))).toBeNull();
  });

  it('prefers the reason the backend gave, when it gave one', () => {
    expect(scanLine('refused', { available: false, reason: 'Not permitted' }))
      .toBe('Not permitted');
  });

  it('never says the air is empty when it could not listen', () => {
    expect(scanLine('refused', null)).not.toMatch(/range/i);
    expect(scanLine('radio-off', null)).not.toMatch(/range/i);
  });
});

describe('signalBars', () => {
  it('maps strength to four bars', () => {
    expect(signalBars(90)).toBe(4);
    expect(signalBars(60)).toBe(3);
    expect(signalBars(30)).toBe(2);
    expect(signalBars(5)).toBe(1);
  });

  it('is null when the AP did not say, rather than guessing one bar', () => {
    expect(signalBars(null)).toBeNull();
    expect(signalBars(undefined)).toBeNull();
    expect(signalBars(NaN)).toBeNull();
  });
});

describe('needsPassword', () => {
  it('asks for one on a secured network it does not know', () => {
    expect(needsPassword({ ssid: 'a', secured: true }, [])).toBe(true);
  });

  it('does not ask on an open network', () => {
    expect(needsPassword({ ssid: 'a', secured: false }, [])).toBe(false);
  });

  it('does not ask again for one already saved', () => {
    // NetworkManager holds the key; asking implies we lost it.
    expect(needsPassword({ ssid: 'a', secured: true }, ['a'])).toBe(false);
  });

  it('copes with a missing saved list', () => {
    expect(needsPassword({ ssid: 'a', secured: true }, null)).toBe(true);
  });
});

describe('joinMessage', () => {
  it('says connected on success', () => {
    expect(joinMessage({ ok: true }, 'hunter2')).toEqual({ ok: true, line: 'Connected' });
  });

  it('passes a failure reason through', () => {
    expect(joinMessage({ ok: false, reason: 'Wrong password' }, 'hunter2').line)
      .toBe('Wrong password');
  });

  it('reports an unreachable backend rather than nothing', () => {
    expect(joinMessage(null, 'hunter2')).toEqual({ ok: false, line: 'Cannot reach the backend' });
  });

  /*
   * The guard that matters.
   *
   * The backend maps nmcli's stderr to fixed phrases rather than
   * passing it through, and has its own test that plants the password
   * in the stderr being mapped. This is the belt to those braces: if a
   * reason ever arrives carrying the password - a backend change, a
   * new nmcli message, a path nobody predicted - it is dropped rather
   * than drawn on a dashboard in a car with windows.
   */
  it('refuses to display a reason that carries the password', () => {
    const pw = 'correct-horse-battery';
    const leaky = { ok: false, reason: `Secrets were required: 802-11-wireless-security.psk=${pw}` };
    const out = joinMessage(leaky, pw);
    expect(out.line).not.toContain(pw);
    expect(out.line).toBe('Could not join');
  });

  it('still shows reasons when no password was involved', () => {
    expect(joinMessage({ ok: false, reason: 'No network name' }, null).line)
      .toBe('No network name');
    expect(joinMessage({ ok: false, reason: 'No network name' }, '').line)
      .toBe('No network name');
  });

  it('falls back rather than showing an empty line', () => {
    expect(joinMessage({ ok: false }, null).line).toBe('Could not join');
  });
});

describe('savedNames', () => {
  it('is empty unless the list came back', () => {
    expect(savedNames(null)).toEqual([]);
    expect(savedNames({ available: false, networks: ['a'] })).toEqual([]);
  });

  it('drops junk entries rather than rendering blanks', () => {
    expect(savedNames({ available: true, networks: ['a', '', null, 'b', 7] }))
      .toEqual(['a', 'b']);
  });
});
