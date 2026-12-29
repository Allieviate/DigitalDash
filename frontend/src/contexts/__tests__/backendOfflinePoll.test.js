/*
 * The poll that has to notice.
 *
 * backendOffline.test.js pins the pure parts: that UNREACHABLE is a
 * state of its own, that it reads as UNAVAILABLE, that the limit is
 * neither one poll nor thirty. All of that passed with the line that
 * actually STORES the sentinel deleted - the whole suite did, 1325
 * tests of it. A fix nothing exercises is a fix on paper.
 *
 * So this one mounts the provider, makes the backend refuse, runs the
 * clock, and asks a consumer what it sees. Fake timers because the
 * poll is every two seconds and the limit is three of them.
 */

import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';

import {
  AVAILABILITY, SOURCE_FAIL_LIMIT, VehicleDataProvider, useSignalAvailability,
} from '../VehicleDataContext';

jest.mock('axios');
// eslint-disable-next-line import/first
import axios from 'axios';

const POLL_MS = 2000;

class SilentSocket {
  constructor() { this.readyState = 0; }
  send() {} close() {} addEventListener() {} removeEventListener() {}
}

let container;
let root;
let saved;
let seen;

const Probe = () => {
  seen = useSignalAvailability('rpm');
  return null;
};

beforeAll(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  saved = { ws: global.WebSocket };
  global.WebSocket = SilentSocket;
});

afterAll(() => { global.WebSocket = saved.ws; });

beforeEach(() => {
  jest.useFakeTimers();
  container = document.createElement('div');
  document.body.appendChild(container);
  seen = undefined;
  axios.post.mockResolvedValue({ data: {} });
});

afterEach(() => {
  if (root) act(() => root.unmount());
  root = null;
  container.remove();
  jest.useRealTimers();
});

/* Each poll is a promise, so advancing the clock is not enough on its
   own - the microtask queue has to drain too, or the catch block has
   not run by the time the next tick arrives. */
const tickPolls = async (n) => {
  for (let i = 0; i < n; i += 1) {
    await act(async () => {
      jest.advanceTimersByTime(POLL_MS);
      await Promise.resolve();
      await Promise.resolve();
    });
  }
};

const mount = () => {
  root = createRoot(container);
  act(() => root.render(
    <VehicleDataProvider><Probe /></VehicleDataProvider>
  ));
};

const refuse = () => {
  axios.get.mockRejectedValue(new Error('ECONNREFUSED'));
};

const answer = (data) => {
  axios.get.mockResolvedValue({ data });
};

const LIVE = {
  source: { name: 'hondata_can', implemented: true, mode: 'live',
    live_fields: ['rpm'] },
  fresh: true,
};

describe('a backend that stops answering', () => {
  it('is eventually reported as unavailable', async () => {
    refuse();
    await act(async () => { mount(); await Promise.resolve(); });
    await tickPolls(SOURCE_FAIL_LIMIT + 1);
    expect(seen).toBe(AVAILABILITY.UNAVAILABLE);
  });

  /* The half that keeps the cluster steady. Blanking on the first
     failure is what made a blip look like a boot. */
  it('is not reported as unavailable after a single miss', async () => {
    answer(LIVE);
    await act(async () => { mount(); await Promise.resolve(); });
    await tickPolls(1);
    expect(seen).toBe(AVAILABILITY.LIVE);

    refuse();
    await tickPolls(1);
    expect(seen).not.toBe(AVAILABILITY.UNAVAILABLE);
  });

  it('holds the last good reading through a blip, then gives up', async () => {
    answer(LIVE);
    await act(async () => { mount(); await Promise.resolve(); });
    await tickPolls(1);

    refuse();
    await tickPolls(SOURCE_FAIL_LIMIT - 1);
    expect(seen).toBe(AVAILABILITY.LIVE);

    await tickPolls(2);
    expect(seen).toBe(AVAILABILITY.UNAVAILABLE);
  });

  /* A run of failures that recovers must not leave the counter
     armed, or the next single blip trips it. */
  it('forgets the failures once it answers again', async () => {
    answer(LIVE);
    await act(async () => { mount(); await Promise.resolve(); });
    await tickPolls(1);

    refuse();
    await tickPolls(SOURCE_FAIL_LIMIT - 1);

    answer(LIVE);
    await tickPolls(1);
    expect(seen).toBe(AVAILABILITY.LIVE);

    refuse();
    await tickPolls(1);
    expect(seen).not.toBe(AVAILABILITY.UNAVAILABLE);
  });

  it('comes back when the backend does', async () => {
    refuse();
    await act(async () => { mount(); await Promise.resolve(); });
    await tickPolls(SOURCE_FAIL_LIMIT + 1);
    expect(seen).toBe(AVAILABILITY.UNAVAILABLE);

    answer(LIVE);
    await tickPolls(1);
    expect(seen).toBe(AVAILABILITY.LIVE);
  });
});
