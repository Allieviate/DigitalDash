/*
 * The About page, and the one bug it already had.
 *
 * The owner asked for it after an evening of not knowing whether a
 * pull had reached the Pi - "I don't know if it got pushed through or
 * not" - which until now meant git commands typed over VNC onto a car
 * dashboard.
 *
 * The first build of it displayed "not known" for every field while
 * the data sat correctly in the bundle. buildInfo.js guarded the
 * define with `typeof process !== 'undefined' && process.env ? ... :
 * ''`, which looks safer and is strictly worse: DefinePlugin replaces
 * the exact text `process.env.REACT_APP_BUILD_INFO` and nothing else,
 * so the bare `process` in the guard survived into a browser bundle
 * that has no such object, the condition was false, and the whole
 * expression short-circuited to ''.
 *
 * No test could have caught that from Node, where `process` exists
 * and the guard passes. So there is a source assertion below as well
 * as the behavioural ones - it is the only level at which that
 * particular mistake is visible from a test runner.
 */

import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';

import AboutTab from '../AboutTab';
import { SettingsProvider } from '../../../contexts/SettingsContext';

jest.mock('axios');
// eslint-disable-next-line import/first
import axios from 'axios';

jest.mock('../../../cluster/useMotionLock', () => ({
  useMotionLock: jest.fn(),
}));
// eslint-disable-next-line import/first
import { useMotionLock } from '../../../cluster/useMotionLock';

const SYS = {
  board: 'Raspberry Pi 5 Model B Rev 1.0',
  os: 'Debian GNU/Linux 12 (bookworm)',
  kernel: '6.6.51+rpt-rpi-2712',
  arch: 'aarch64',
  python: '3.11.2',
  hostname: 'frank',
  uptime_seconds: 93600,
  disk: { total: 62000000000, free: 41000000000 },
  can: { interface: 'can0', present: true, up: true, bitrate: 500000 },
  source: { source: { name: 'hondata_can', implemented: true } },
};

let container;
let root;

beforeAll(() => { global.IS_REACT_ACT_ENVIRONMENT = true; });

beforeEach(() => {
  localStorage.clear();
  container = document.createElement('div');
  document.body.appendChild(container);
  useMotionLock.mockReturnValue({ locked: false, reason: '' });
  axios.get.mockResolvedValue({ data: SYS });
});

afterEach(() => {
  if (root) act(() => root.unmount());
  root = null;
  container.remove();
});

const mount = async () => {
  await act(async () => {
    root = createRoot(container);
    root.render(<SettingsProvider><AboutTab /></SettingsProvider>);
    await Promise.resolve();
  });
};

const text = (id) => {
  const el = container.querySelector(`[data-testid="${id}"]`);
  return el ? el.textContent.trim() : null;
};

describe('it says what the machine is', () => {
  it('shows the system the backend reported', async () => {
    await mount();
    expect(text('about-board')).toContain('Raspberry Pi 5');
    expect(text('about-os-value')).toContain('bookworm');
    expect(text('about-arch-value')).toBe('aarch64');
  });

  it('shows the canvas actually in use', async () => {
    await mount();
    expect(text('about-canvas')).toBe('1920 x 720');
  });

  it('turns uptime into something a person reads', async () => {
    await mount();
    expect(text('about-uptime-value')).toBe('1d 2h');
  });

  it('turns free disk into something a person reads', async () => {
    await mount();
    expect(text('about-disk-value')).toBe('41.0 GB');
  });

  it('keeps CAN present and CAN up as separate questions', async () => {
    axios.get.mockResolvedValue({
      data: { ...SYS, can: { interface: 'can0', present: true, up: false } },
    });
    await mount();
    expect(text('about-can-present-value')).toBe('yes');
    expect(text('about-can-up-value')).toBe('no');
  });
});

describe('absence is drawn, not filled in', () => {
  it('says not known rather than inventing a board', async () => {
    axios.get.mockResolvedValue({ data: { ...SYS, board: null } });
    await mount();
    expect(text('about-board')).toBe('not known');
  });

  it('says so when the backend is not answering', async () => {
    axios.get.mockRejectedValue(new Error('ECONNREFUSED'));
    await mount();
    expect(container.querySelector('[data-testid="about-system-unreachable"]'))
      .not.toBeNull();
  });

  it('does not print Invalid Date for a missing build time', async () => {
    await mount();
    const built = text('about-built-value');
    expect(built).not.toMatch(/Invalid/i);
  });
});

describe('checking for updates', () => {
  it('is blocked while the car is moving', async () => {
    useMotionLock.mockReturnValue({ locked: true, reason: 'Not while moving' });
    await mount();
    const btn = container.querySelector('[data-testid="about-check-updates"]');
    expect(btn.disabled).toBe(true);
    expect(text('about-update-locked')).toBe('Not while moving');
  });

  it('is available parked', async () => {
    await mount();
    expect(container.querySelector('[data-testid="about-check-updates"]').disabled)
      .toBe(false);
  });

  it('says when a newer build exists', async () => {
    await mount();
    axios.get.mockResolvedValue({ data: { ok: true, behind: true, head: 'f87b5db' } });
    await act(async () => {
      container.querySelector('[data-testid="about-check-updates"]').click();
      await Promise.resolve();
    });
    expect(text('about-update-result')).toContain('f87b5db');
  });

  it('says when it is current', async () => {
    await mount();
    axios.get.mockResolvedValue({ data: { ok: true, behind: false, head: 'f87b5db' } });
    await act(async () => {
      container.querySelector('[data-testid="about-check-updates"]').click();
      await Promise.resolve();
    });
    expect(text('about-update-result')).toMatch(/latest/i);
  });

  /* Neither current nor out of date. Saying "you are up to date" on
     no evidence is the one answer that could stop someone pulling a
     fix they need. */
  it('does not claim to be current when it cannot tell', async () => {
    await mount();
    axios.get.mockResolvedValue({
      data: { ok: true, behind: null, head: 'f87b5db', reason: 'no commit recorded' },
    });
    await act(async () => {
      container.querySelector('[data-testid="about-check-updates"]').click();
      await Promise.resolve();
    });
    /* Not merely "does not say latest" - an empty result satisfies
       that, and a break test which deleted the branch entirely
       passed on it. It has to actually say something. */
    const shown = text('about-update-result');
    expect(shown).not.toMatch(/latest/i);
    expect(shown.length).toBeGreaterThan(0);
    expect(shown).toContain('no commit recorded');
  });

  it('reports a failure instead of looking like a success', async () => {
    await mount();
    axios.get.mockRejectedValue(new Error('boom'));
    await act(async () => {
      container.querySelector('[data-testid="about-check-updates"]').click();
      await Promise.resolve();
    });
    expect(text('about-update-result')).toMatch(/could not/i);
  });
});

/*
 * The define has to be read as a bare expression.
 *
 * This is the only level at which the short-circuit bug is visible
 * from a test runner: under Node `process` exists, so the guarded
 * version works here and fails only in a browser.
 */
describe('the build info is read in a way a bundle can satisfy', () => {
  const fs = require('fs');
  const path = require('path');
  const SRC = fs.readFileSync(
    path.join(__dirname, '..', '..', '..', 'lib', 'buildInfo.js'), 'utf8'
  );
  /* Comments stripped, since this file's own explanation names the
     thing it is checking for. */
  const code = SRC
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');

  it('left real code behind after stripping comments', () => {
    expect(code).toContain('export const BUILD_INFO');
  });

  it('reads the define directly', () => {
    expect(code).toMatch(/process\.env\.REACT_APP_BUILD_INFO/);
  });

  it('does not guard on bare process, which the define never replaces', () => {
    expect(code).not.toMatch(/typeof\s+process/);
  });
});
