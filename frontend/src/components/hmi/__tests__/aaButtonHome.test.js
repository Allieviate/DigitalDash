/*
 * The Android Auto mark has two homes and picks the same way the
 * clock does.
 *
 * It was pinned at a fixed 936,528. With nothing playing that is
 * near enough the big centre clock to look intentional; with a track
 * up, the clock moves to the media column and the mark stays behind,
 * floating over empty panel.
 *
 * Both halves came from the owner. "That can sit right above the
 * time in the middle slot", and of the mark while music is playing,
 * "it needs to be within that section."
 *
 * Positions are read off the rendered SVG rather than from the
 * constants, so a test cannot pass by agreeing with a number that
 * was never used.
 */

import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';

import DefaultLowerZone from '../DefaultLowerZone';
import { SettingsProvider } from '../../../contexts/SettingsContext';
import { VehicleDataProvider } from '../../../contexts/VehicleDataContext';

/* The hooks are mocked, not the HTTP under them.
 *
 * What changed is where the mark is drawn given a track and a
 * handoff state, and that is all this should be able to fail on.
 * Driving it through the real polling would make these tests fail
 * for a dozen reasons that have nothing to do with position. */
jest.mock('../../../cluster/useMedia', () => ({ useMedia: jest.fn() }));
jest.mock('../../../cluster/useScreenHandoff', () => ({ useScreenHandoff: jest.fn() }));
jest.mock('../../../cluster/useNavigation', () => ({ useNavigation: jest.fn() }));
jest.mock('../../../cluster/useOdometer', () => ({ useOdometer: jest.fn() }));
jest.mock('../../../cluster/useSimulatedNotifications', () => ({
  useSimulatedNotifications: jest.fn(),
}));

// eslint-disable-next-line import/first
import { useMedia } from '../../../cluster/useMedia';
// eslint-disable-next-line import/first
import { useScreenHandoff } from '../../../cluster/useScreenHandoff';
// eslint-disable-next-line import/first
import { useNavigation } from '../../../cluster/useNavigation';
// eslint-disable-next-line import/first
import { useOdometer } from '../../../cluster/useOdometer';
// eslint-disable-next-line import/first
import { useSimulatedNotifications } from '../../../cluster/useSimulatedNotifications';

class SilentSocket {
  constructor() { this.readyState = 0; }
  send() {} close() {} addEventListener() {} removeEventListener() {}
}

/* The clock's own anchors, from DefaultLowerZone. Restated so that
   moving the clock without moving the mark fails here and says so. */
const CENTRE_CX = 960;
const CENTRE_CLOCK_Y = 590;
const MEDIA_CX = 452;
const MEDIA_CY = 532;

let container;
let root;
let saved;

beforeAll(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  saved = { ws: global.WebSocket, fetch: global.fetch };
  global.WebSocket = SilentSocket;
  global.fetch = jest.fn(() => Promise.reject(new Error('no backend')));
});

afterAll(() => {
  global.WebSocket = saved.ws;
  global.fetch = saved.fetch;
});

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
});

afterEach(() => {
  if (root) act(() => root.unmount());
  root = null;
  container.remove();
});

/* CRA's jest config sets resetMocks, so the implementation goes in
   here rather than at module scope. */
const mountWith = ({ track, handoff }) => {
  useMedia.mockReturnValue({ connected: Boolean(track), track });
  useScreenHandoff.mockReturnValue({ state: handoff });
  useNavigation.mockReturnValue(null);
  useOdometer.mockReturnValue(142000);
  useSimulatedNotifications.mockReturnValue(null);

  root = createRoot(container);
  act(() => root.render(
    <SettingsProvider>
      <VehicleDataProvider>
        <DefaultLowerZone clock="2:14 AM" />
      </VehicleDataProvider>
    </SettingsProvider>
  ));
};

const markCentre = () => {
  const hit = container.querySelector('[data-testid="android-auto-button"]');
  if (!hit) return null;
  // The hit rect is centred on the mark, so its middle is the mark's
  // position whatever the box size is.
  const x = Number(hit.getAttribute('x')) + Number(hit.getAttribute('width')) / 2;
  const y = Number(hit.getAttribute('y')) + Number(hit.getAttribute('height')) / 2;
  return { x, y };
};

const clockPos = () => {
  const c = container.querySelector('[data-testid="default-clock"]');
  return c ? { x: Number(c.getAttribute('x')), y: Number(c.getAttribute('y')) } : null;
};

describe('the Android Auto mark follows the phone', () => {
  it('sits over the centre column with nothing playing', async () => {
    await act(async () => { mountWith({ track: null, handoff: 'background' }); });
    const m = markCentre();
    expect(m).not.toBeNull();
    expect(m.x).toBeCloseTo(CENTRE_CX, 0);
  });

  it('sits above the centre clock, not below it', async () => {
    await act(async () => { mountWith({ track: null, handoff: 'background' }); });
    expect(markCentre().y).toBeLessThan(CENTRE_CLOCK_Y);
  });

  it('moves over the media column when a track is playing', async () => {
    await act(async () => {
      mountWith({ track: { title: 'Nightcall', artist: 'Kavinsky' }, handoff: 'background' });
    });
    const m = markCentre();
    expect(m).not.toBeNull();
    expect(m.x).toBeCloseTo(MEDIA_CX, 0);
  });

  it('sits above the track title', async () => {
    await act(async () => {
      mountWith({ track: { title: 'Nightcall', artist: 'Kavinsky' }, handoff: 'background' });
    });
    expect(markCentre().y).toBeLessThan(MEDIA_CY);
  });

  /* The real point: it goes where the clock went, so neither is ever
     left annotating an empty column. */
  it('shares a column with the clock either way', async () => {
    for (const track of [null, { title: 'Nightcall', artist: 'Kavinsky' }]) {
      await act(async () => { mountWith({ track, handoff: 'background' }); });
      expect(Math.abs(markCentre().x - clockPos().x)).toBeLessThan(1);
      if (root) { await act(async () => root.unmount()); root = null; }
    }
  });

  it('is not drawn when Android Auto is not in the background', async () => {
    await act(async () => { mountWith({ track: null, handoff: 'idle' }); });
    expect(markCentre()).toBeNull();
  });
});
