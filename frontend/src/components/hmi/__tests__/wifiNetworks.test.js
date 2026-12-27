/*
 * The Wi-Fi join screen.
 *
 * Two things are being pinned. The states - an off radio must not be
 * reported as empty air - and the password, which must leave through
 * exactly one door: the POST body. Not a message, not a retained
 * field, not the DOM.
 */
import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import WifiNetworks from '../WifiNetworks';

const ON = { available: true, on: true };
const PW = 'correct-horse-battery-staple';

let container;
let posts;

beforeAll(() => { global.IS_REACT_ACT_ENVIRONMENT = true; });

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  posts = [];
});

afterEach(() => {
  container.remove();
  container = null;
  delete global.fetch;
});

/** A backend that answers with whatever the test hands it. */
function backend({ scan, saved, join, forget }) {
  global.fetch = jest.fn((url, opts) => {
    const u = String(url);
    if (opts && opts.method === 'POST') posts.push({ url: u, body: opts.body });
    if (u.includes('/wifi/scan')) return Promise.resolve({ json: () => Promise.resolve(scan) });
    if (u.includes('/wifi/saved')) return Promise.resolve({ json: () => Promise.resolve(saved) });
    if (u.includes('/wifi/join')) return Promise.resolve({ json: () => Promise.resolve(join) });
    if (u.includes('/wifi/forget')) return Promise.resolve({ json: () => Promise.resolve(forget) });
    return Promise.resolve({ json: () => Promise.resolve({}) });
  });
}

async function mount(radio = ON) {
  const root = createRoot(container);
  await act(async () => { root.render(<WifiNetworks radio={radio} />); });
  return () => act(() => root.unmount());
}

const q = (sel) => container.querySelector(sel);
const text = () => container.textContent;

const SCAN_OK = {
  available: true,
  reason: null,
  networks: [
    { ssid: 'Setup', signal: 88, secured: true, active: false },
    { ssid: 'OpenCafe', signal: 40, secured: false, active: false },
  ],
};
const SAVED_NONE = { available: true, reason: null, networks: [] };

describe('what it says when there is no list', () => {
  it('says the radio is off rather than that the air is empty', async () => {
    backend({ scan: SCAN_OK, saved: SAVED_NONE });
    const unmount = await mount({ available: true, on: false });
    expect(text()).toContain('Wi-Fi is off');
    expect(text()).not.toMatch(/range/i);
    unmount();
  });

  it('does not even scan while the radio is off', async () => {
    backend({ scan: SCAN_OK, saved: SAVED_NONE });
    const unmount = await mount({ available: true, on: false });
    expect(global.fetch).not.toHaveBeenCalled();
    unmount();
  });

  it('separates a refused scan from an empty one', async () => {
    backend({ scan: { available: false, reason: 'Not permitted', networks: [] }, saved: SAVED_NONE });
    const u1 = await mount();
    expect(text()).toContain('Not permitted');
    u1();

    backend({ scan: { available: true, reason: null, networks: [] }, saved: SAVED_NONE });
    const u2 = await mount();
    expect(text()).toContain('No networks in range');
    u2();
  });

  it('reports an unreachable backend instead of an empty list', async () => {
    global.fetch = jest.fn(() => Promise.reject(new Error('down')));
    const unmount = await mount();
    expect(text()).toContain('Cannot reach the backend');
    unmount();
  });
});

describe('the list', () => {
  it('draws a row per network', async () => {
    backend({ scan: SCAN_OK, saved: SAVED_NONE });
    const unmount = await mount();
    expect(q('[data-testid="wifi-net-Setup"]')).toBeTruthy();
    expect(q('[data-testid="wifi-net-OpenCafe"]')).toBeTruthy();
    unmount();
  });

  it('asks for a password on a secured network it does not know', async () => {
    backend({ scan: SCAN_OK, saved: SAVED_NONE });
    const unmount = await mount();
    await act(async () => { q('[data-testid="wifi-net-Setup"]').click(); });
    expect(q('[data-testid="wifi-password"]')).toBeTruthy();
    unmount();
  });

  it('joins an open network without asking for one', async () => {
    backend({ scan: SCAN_OK, saved: SAVED_NONE, join: { ok: true, reason: null } });
    const unmount = await mount();
    await act(async () => { q('[data-testid="wifi-net-OpenCafe"]').click(); });
    expect(q('[data-testid="wifi-password"]')).toBeFalsy();
    const join = posts.find((p) => p.url.includes('/wifi/join'));
    expect(JSON.parse(join.body)).toEqual({ ssid: 'OpenCafe' });
    unmount();
  });

  it('does not ask again for a network already saved', async () => {
    backend({
      scan: SCAN_OK,
      saved: { available: true, reason: null, networks: ['Setup'] },
      join: { ok: true, reason: null },
    });
    const unmount = await mount();
    await act(async () => { q('[data-testid="wifi-net-Setup"]').click(); });
    expect(q('[data-testid="wifi-password"]')).toBeFalsy();
    unmount();
  });
});

describe('the password', () => {
  async function typeAndJoin(joinResult) {
    backend({ scan: SCAN_OK, saved: SAVED_NONE, join: joinResult });
    const unmount = await mount();
    await act(async () => { q('[data-testid="wifi-net-Setup"]').click(); });

    const input = q('[data-testid="wifi-password"]');
    const setter = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype, 'value',
    ).set;
    await act(async () => {
      setter.call(input, PW);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => {
      q('[data-testid="wifi-password-form"]').dispatchEvent(
        new Event('submit', { bubbles: true, cancelable: true }),
      );
    });
    return unmount;
  }

  it('is sent in the POST body and nowhere else', async () => {
    const unmount = await typeAndJoin({ ok: true, reason: null });
    const join = posts.find((p) => p.url.includes('/wifi/join'));
    expect(JSON.parse(join.body)).toEqual({ ssid: 'Setup', password: PW });
    // and never in a URL, where it would land in any access log
    posts.forEach((p) => expect(p.url).not.toContain(PW));
    unmount();
  });

  it('is cleared from the field after a successful join', async () => {
    const unmount = await typeAndJoin({ ok: true, reason: null });
    const input = q('[data-testid="wifi-password"]');
    expect(input === null || input.value === '').toBe(true);
    unmount();
  });

  it('is cleared after a failed join too', async () => {
    // The likeliest moment to walk away from the car with it still up.
    const unmount = await typeAndJoin({ ok: false, reason: 'Wrong password' });
    const input = q('[data-testid="wifi-password"]');
    expect(input === null || input.value === '').toBe(true);
    expect(text()).toContain('Wrong password');
    unmount();
  });

  it('never reaches the screen, even if the backend leaks it', async () => {
    const unmount = await typeAndJoin({
      ok: false,
      reason: `Secrets were required: 802-11-wireless-security.psk=${PW}`,
    });
    expect(text()).not.toContain(PW);
    expect(container.innerHTML).not.toContain(PW);
    expect(text()).toContain('Could not join');
    unmount();
  });

  it('is dropped when the network is deselected', async () => {
    backend({ scan: SCAN_OK, saved: SAVED_NONE });
    const unmount = await mount();
    await act(async () => { q('[data-testid="wifi-net-Setup"]').click(); });
    const input = q('[data-testid="wifi-password"]');
    const setter = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype, 'value',
    ).set;
    await act(async () => {
      setter.call(input, PW);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => { q('[data-testid="wifi-cancel"]').click(); });
    expect(q('[data-testid="wifi-password"]')).toBeFalsy();
    expect(container.innerHTML).not.toContain(PW);
    unmount();
  });
});

describe('forgetting a network', () => {
  it('offers forget only for networks it knows', async () => {
    backend({
      scan: SCAN_OK,
      saved: { available: true, reason: null, networks: ['Setup'] },
      forget: { ok: true, reason: null },
    });
    const unmount = await mount();
    expect(q('[data-testid="wifi-forget-Setup"]')).toBeTruthy();
    expect(q('[data-testid="wifi-forget-OpenCafe"]')).toBeFalsy();
    unmount();
  });

  it('posts the name and says so when it fails', async () => {
    backend({
      scan: SCAN_OK,
      saved: { available: true, reason: null, networks: ['Setup'] },
      forget: { ok: false, reason: 'Could not forget that network' },
    });
    const unmount = await mount();
    await act(async () => { q('[data-testid="wifi-forget-Setup"]').click(); });
    const f = posts.find((p) => p.url.includes('/wifi/forget'));
    expect(JSON.parse(f.body)).toEqual({ name: 'Setup' });
    expect(text()).toContain('Could not forget that network');
    unmount();
  });
});
