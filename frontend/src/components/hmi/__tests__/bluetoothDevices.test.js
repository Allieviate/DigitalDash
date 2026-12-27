/*
 * The Bluetooth devices screen.
 *
 * The dash offers to be discoverable, not to pair, because the
 * backend has no BlueZ agent to answer a pairing confirmation with.
 * A button labelled "Pair" would be a control with nothing behind it.
 * There is a test below that holds that line, so a later rename
 * cannot quietly promise something the backend still cannot do.
 */
import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import BluetoothDevices from '../BluetoothDevices';

const ON = { available: true, powered: true, name: 'FRANK' };
const PHONE = { address: 'AA:BB:CC:DD:EE:FF', name: 'Pixel 8', trusted: true, connected: true };
const STRANGER = { address: '11:22:33:44:55:66', name: 'Headset', trusted: false, connected: false };

let container;
let posts;

beforeAll(() => { global.IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  posts = [];
});
afterEach(() => {
  container.remove(); container = null;
  delete global.fetch;
  jest.useRealTimers();
});

function backend({ devices, ok = true, reason = null, pairing = null }) {
  global.fetch = jest.fn((url, opts) => {
    const u = String(url);
    if (opts && opts.method === 'POST') posts.push({ url: u, body: opts.body });
    if (u.includes('/bluetooth/devices')) {
      return Promise.resolve({ json: () => Promise.resolve(devices) });
    }
    if (u.includes('/bluetooth/pairing') && !(opts && opts.method === 'POST')) {
      return Promise.resolve({ json: () => Promise.resolve(
        pairing || { available: true, running: true, pending: null, result: null },
      ) });
    }
    return Promise.resolve({ json: () => Promise.resolve({ ok, reason }) });
  });
}

async function mount(radio = ON) {
  const root = createRoot(container);
  await act(async () => { root.render(<BluetoothDevices radio={radio} />); });
  return () => act(() => root.unmount());
}

const q = (sel) => container.querySelector(sel);
const text = () => container.textContent;
const LIST = (d) => ({ available: true, reason: null, devices: d });

describe('what it says with no list', () => {
  it('says the radio is off rather than that nothing is paired', async () => {
    backend({ devices: LIST([PHONE]) });
    const unmount = await mount({ available: true, powered: false });
    expect(text()).toContain('Bluetooth is off');
    expect(text()).not.toMatch(/paired yet/i);
    unmount();
  });

  it('does not ask the backend while the radio is off', async () => {
    backend({ devices: LIST([]) });
    const unmount = await mount({ available: true, powered: false });
    expect(global.fetch).not.toHaveBeenCalled();
    unmount();
  });

  it('separates a refused listing from an empty one', async () => {
    backend({ devices: { available: false, reason: 'BlueZ not installed', devices: [] } });
    const u1 = await mount();
    expect(text()).toContain('BlueZ not installed');
    u1();

    backend({ devices: LIST([]) });
    const u2 = await mount();
    expect(text()).toContain('No devices paired yet');
    u2();
  });

  it('reports an unreachable backend', async () => {
    global.fetch = jest.fn(() => Promise.reject(new Error('down')));
    const unmount = await mount();
    expect(text()).toContain('Cannot reach the backend');
    unmount();
  });
});

describe('the device list', () => {
  it('draws a row per device', async () => {
    backend({ devices: LIST([PHONE, STRANGER]) });
    const unmount = await mount();
    expect(q(`[data-testid="bt-device-${PHONE.address}"]`)).toBeTruthy();
    expect(q(`[data-testid="bt-device-${STRANGER.address}"]`)).toBeTruthy();
    expect(text()).toContain('Pixel 8');
    unmount();
  });

  it('marks what is connected and what is not trusted', async () => {
    backend({ devices: LIST([PHONE, STRANGER]) });
    const unmount = await mount();
    expect(q(`[data-testid="bt-status-${PHONE.address}"]`).textContent).toBe('Connected');
    expect(q(`[data-testid="bt-status-${STRANGER.address}"]`).textContent).toBe('Not trusted');
    unmount();
  });

  it('says nothing about a device whose flags did not come back', async () => {
    const vague = { address: '99:88:77:66:55:44', name: 'Vague', trusted: null, connected: null };
    backend({ devices: LIST([vague]) });
    const unmount = await mount();
    expect(q(`[data-testid="bt-status-${vague.address}"]`)).toBeFalsy();
    expect(text()).not.toContain('Not trusted');
    unmount();
  });

  it('offers trust only where it is known to be missing', async () => {
    backend({ devices: LIST([PHONE, STRANGER]) });
    const unmount = await mount();
    expect(q(`[data-testid="bt-trust-${STRANGER.address}"]`)).toBeTruthy();
    expect(q(`[data-testid="bt-trust-${PHONE.address}"]`)).toBeFalsy();
    unmount();
  });

  it('posts the address when trusting and when forgetting', async () => {
    backend({ devices: LIST([STRANGER]) });
    const unmount = await mount();
    await act(async () => { q(`[data-testid="bt-trust-${STRANGER.address}"]`).click(); });
    await act(async () => { q(`[data-testid="bt-forget-${STRANGER.address}"]`).click(); });
    const trust = posts.find((p) => p.url.includes('/trust'));
    const forget = posts.find((p) => p.url.includes('/forget'));
    expect(JSON.parse(trust.body)).toEqual({ address: STRANGER.address });
    expect(JSON.parse(forget.body)).toEqual({ address: STRANGER.address });
    unmount();
  });

  it('says so when an action fails', async () => {
    backend({ devices: LIST([STRANGER]), ok: false, reason: 'Not permitted' });
    const unmount = await mount();
    await act(async () => { q(`[data-testid="bt-forget-${STRANGER.address}"]`).click(); });
    expect(text()).toContain('Not permitted');
    unmount();
  });
});

describe('becoming discoverable', () => {
  it('offers it, and does not offer to pair', async () => {
    // The dash has no agent to answer a confirmation with. If this
    // ever says "Pair", the backend gained an agent or the screen
    // started lying - either way somebody should look.
    backend({ devices: LIST([]) });
    const unmount = await mount();
    const btn = q('[data-testid="bt-discoverable"]');
    expect(btn.textContent).toBe('Make discoverable');
    expect(text()).not.toMatch(/\bpair\b(?!ed)/i);
    unmount();
  });

  it('turns on discoverable and pairable together', async () => {
    // Advertising without accepting would show the dash on the phone
    // and then refuse it, which is worse than not appearing at all.
    backend({ devices: LIST([]) });
    const unmount = await mount();
    await act(async () => { q('[data-testid="bt-discoverable"]').click(); });
    expect(posts.some((p) => p.url.includes('/discoverable'))).toBe(true);
    expect(posts.some((p) => p.url.includes('/pairable'))).toBe(true);
    unmount();
  });

  it('then tells you to finish on the phone', async () => {
    backend({ devices: LIST([]) });
    const unmount = await mount();
    await act(async () => { q('[data-testid="bt-discoverable"]').click(); });
    const line = q('[data-testid="bt-find-me"]');
    expect(line).toBeTruthy();
    expect(line.textContent).toContain('FRANK');
    expect(line.textContent.toLowerCase()).toContain('phone');
    unmount();
  });

  it('counts down while it is visible', async () => {
    backend({ devices: LIST([]) });
    const unmount = await mount();
    await act(async () => { q('[data-testid="bt-discoverable"]').click(); });
    expect(q('[data-testid="bt-discoverable"]').textContent).toMatch(/Visible \d+:\d\d/);
    unmount();
  });

  it('says so when it could not become discoverable', async () => {
    backend({ devices: LIST([]), ok: false, reason: 'Could not change discoverability' });
    const unmount = await mount();
    await act(async () => { q('[data-testid="bt-discoverable"]').click(); });
    expect(text()).toContain('Could not change discoverability');
    expect(q('[data-testid="bt-discoverable"]').textContent).toBe('Make discoverable');
    unmount();
  });

  it('turns both back off when stopped', async () => {
    backend({ devices: LIST([]) });
    const unmount = await mount();
    await act(async () => { q('[data-testid="bt-discoverable"]').click(); });
    posts.length = 0;
    await act(async () => { q('[data-testid="bt-discoverable"]').click(); });
    const off = posts.filter((p) => JSON.parse(p.body).on === false);
    expect(off.length).toBe(2);
    unmount();
  });

  it('is not offered at all while the radio is off', async () => {
    backend({ devices: LIST([]) });
    const unmount = await mount({ available: true, powered: false });
    expect(q('[data-testid="bt-discoverable"]')).toBeFalsy();
    unmount();
  });
});


/*
 * Confirming the code.
 *
 * The failure this fixes: the dash advertised itself, the phone asked
 * for a confirmation, and nothing on this end could answer, so pairing
 * silently never completed. The agent has to come up before the
 * advertising, and the code has to reach the screen.
 */
describe('the pairing code', () => {
  const CODE = { available: true, running: true, result: null,
    pending: { passkey: '653248', address: 'AA:BB:CC:DD:EE:FF', name: 'Pixel 8' } };

  it('starts the agent before advertising', async () => {
    backend({ devices: LIST([]) });
    const unmount = await mount();
    await act(async () => { q('[data-testid="bt-discoverable"]').click(); });
    const order = posts.map((p) => p.url);
    const agent = order.findIndex((u) => u.includes('pairing/start'));
    const disc = order.findIndex((u) => u.includes('/discoverable'));
    expect(agent).toBeGreaterThanOrEqual(0);
    expect(agent).toBeLessThan(disc);
    unmount();
  });

  it('says so when the agent will not start', async () => {
    backend({ devices: LIST([]), ok: false, reason: 'BlueZ not installed' });
    const unmount = await mount();
    await act(async () => { q('[data-testid="bt-discoverable"]').click(); });
    expect(text()).toContain('BlueZ not installed');
    unmount();
  });

  it('shows the code once one is waiting', async () => {
    backend({ devices: LIST([]), pairing: CODE });
    const unmount = await mount();
    await act(async () => { q('[data-testid="bt-discoverable"]').click(); });
    await act(async () => {});
    expect(q('[data-testid="bt-confirm"]')).toBeTruthy();
    expect(q('[data-testid="bt-passkey"]').textContent).toBe('653248');
    expect(text()).toContain('Pixel 8');
    unmount();
  });

  it('offers exactly pair and cancel', async () => {
    backend({ devices: LIST([]), pairing: CODE });
    const unmount = await mount();
    await act(async () => { q('[data-testid="bt-discoverable"]').click(); });
    await act(async () => {});
    // Two buttons, and the words say what they do. The prompt above
    // is an instruction, so a yes/no answer would not read correctly,
    // and this is what the phone being compared against shows.
    expect(q('[data-testid="bt-confirm-yes"]').textContent).toBe('Pair');
    expect(q('[data-testid="bt-confirm-no"]').textContent).toBe('Cancel');
    expect(container.querySelectorAll('[data-testid^="bt-confirm-"]').length).toBe(2);
    unmount();
  });

  it('sends the answer', async () => {
    backend({ devices: LIST([]), pairing: CODE });
    const unmount = await mount();
    await act(async () => { q('[data-testid="bt-discoverable"]').click(); });
    await act(async () => {});
    await act(async () => { q('[data-testid="bt-confirm-yes"]').click(); });
    const sent = posts.find((p) => p.url.includes('pairing/answer'));
    expect(JSON.parse(sent.body)).toEqual({ accept: true });
    unmount();
  });

  it('sends a refusal as a refusal, not a silence', async () => {
    backend({ devices: LIST([]), pairing: CODE });
    const unmount = await mount();
    await act(async () => { q('[data-testid="bt-discoverable"]').click(); });
    await act(async () => {});
    await act(async () => { q('[data-testid="bt-confirm-no"]').click(); });
    const sent = posts.find((p) => p.url.includes('pairing/answer'));
    expect(JSON.parse(sent.body)).toEqual({ accept: false });
    unmount();
  });

  it('shows no dialog when nothing is waiting', async () => {
    backend({ devices: LIST([]) });
    const unmount = await mount();
    await act(async () => { q('[data-testid="bt-discoverable"]').click(); });
    await act(async () => {});
    expect(q('[data-testid="bt-confirm"]')).toBeFalsy();
    unmount();
  });

  it('reports the outcome afterwards', async () => {
    backend({ devices: LIST([]), pairing: {
      available: true, running: true, pending: null,
      result: { ok: false, line: 'The codes did not match' },
    } });
    const unmount = await mount();
    await act(async () => { q('[data-testid="bt-discoverable"]').click(); });
    await act(async () => {});
    expect(q('[data-testid="bt-outcome"]').textContent).toBe('The codes did not match');
    unmount();
  });

  it('does not poll for a code while not advertising', async () => {
    // Nothing can ask for a confirmation when the dash is invisible,
    // so a poll running then is a request per second for nothing.
    backend({ devices: LIST([]), pairing: CODE });
    const unmount = await mount();
    const polled = global.fetch.mock.calls
      .filter(([u]) => String(u).includes('/bluetooth/pairing'));
    expect(polled.length).toBe(0);
    unmount();
  });
});
