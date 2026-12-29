/**
 * One clock, and a media slot that stops talking.
 *
 * The owner, on the empty middle column of the band: "we can replace
 * that with just a clock". Then, on the one already sitting under
 * the media slot: "that also means the digital time readout that's
 * right there shouldn't be there if there's a clock in the center."
 * And then the part that makes it move: "when there is a device
 * connected, it goes away, and shows the time right below your
 * music... it can show the time right there."
 *
 * So: the middle when there is no phone, tucked under the track when
 * there is. One clock either way - two would be two things to
 * disagree about the time.
 *
 * And: "I'm fine with it saying no device connected, for a bit, but
 * then it should fade away."
 */

jest.mock('axios', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn() },
}));

import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import fs from 'fs';
import path from 'path';

import { MediaSlot, MEDIA_IDLE_MS } from '../../../cluster/chrome';

const HERE = __dirname;
const ZONE = () => fs.readFileSync(path.join(HERE, '..', 'DefaultLowerZone.jsx'), 'utf8');
const DASH = () => fs.readFileSync(path.join(HERE, '..', 'Dashboard.jsx'), 'utf8');

let container;
beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div');
  document.body.appendChild(container);
});
afterEach(() => { container.remove(); container = null; });

const mountSvg = (ui) => {
  const root = createRoot(container);
  act(() => { root.render(<svg>{ui}</svg>); });
  return {
    rerender: (next) => act(() => { root.render(<svg>{next}</svg>); }),
    unmount: () => act(() => { root.unmount(); }),
  };
};
const slot = () => container.querySelector('[data-testid="media-slot"]');
/* What is actually drawn, not what the component thinks. data-idle
   and the opacity can disagree, and the opacity is the one the
   driver sees. */
const shown = () => {
  const el = slot();
  const o = el && el.style.opacity;
  return o === '' || o === undefined ? true : Number(o) > 0.5;
};

describe('there is one clock, and it moves', () => {
  test('exactly one clock is drawn, whichever branch runs', () => {
    /* Both branches carry the same testid, so two of them would be
       two clocks on screen at once - which is the thing he caught. */
    const src = ZONE();
    expect((src.match(/data-testid="default-clock"/g) || []).length).toBe(2);
    expect(src).toMatch(/\{hasTrack \? \(/);
  });

  test('it sits in the middle when there is no phone', () => {
    const src = ZONE();
    const i = src.indexOf('hasTrack ? (');
    const elseBranch = src.slice(src.indexOf(') : (', i));
    expect(elseBranch).toMatch(/x=\{CENTRE_CX\}/);
    expect(elseBranch).toMatch(/y=\{CENTRE_CLOCK_Y\}/);
  });

  test('and under the track when there is', () => {
    const src = ZONE();
    const i = src.indexOf('hasTrack ? (');
    const thenBranch = src.slice(i, src.indexOf(') : (', i));
    expect(thenBranch).toMatch(/x=\{MEDIA_CX\}/);
    expect(thenBranch).toMatch(/MEDIA_CY \+ \d+/);
  });

  test('the middle one is the big one', () => {
    const src = ZONE();
    const sizes = [...src.matchAll(/fontSize="(\d+)"[^>]*\n\s*textAnchor="middle" fill=\{COLORS\.value\}\n\s*data-testid="default-clock"/g)]
      .map((m) => Number(m[1]));
    expect(sizes).toHaveLength(2);
    expect(Math.max(...sizes)).toBeGreaterThan(Math.min(...sizes) * 2);
  });

  test('the columns are Track\'s, not near-misses', () => {
    expect(ZONE()).toMatch(/const MEDIA_CX = 452;/);
    /* Dividers at 660 and 1270, so the middle column's centre is
       965 - 960 is the panel centre and close enough that the two
       clusters still read as aligned. */
    const cx = Number(ZONE().match(/const CENTRE_CX = (\d+);/)[1]);
    expect(cx).toBeGreaterThan(660);
    expect(cx).toBeLessThan(1270);
  });
});

describe('the media slot stops talking', () => {
  test('"No device connected" shows, then fades', () => {
    jest.useFakeTimers();
    const { unmount } = mountSvg(<MediaSlot cx={452} cy={532} track={null} />);
    expect(slot().dataset.idle).toBe('false');
    act(() => { jest.advanceTimersByTime(MEDIA_IDLE_MS + 50); });
    expect(slot().dataset.idle).toBe('true');
    unmount();
    jest.useRealTimers();
  });

  test('it waits rather than vanishing immediately', () => {
    /* "I'm fine with it saying no device connected, for a bit" -
       long enough to read, which a two-second flash is not. */
    expect(MEDIA_IDLE_MS).toBeGreaterThan(3000);
    jest.useFakeTimers();
    const { unmount } = mountSvg(<MediaSlot cx={452} cy={532} track={null} />);
    act(() => { jest.advanceTimersByTime(MEDIA_IDLE_MS - 500); });
    expect(slot().dataset.idle).toBe('false');
    unmount();
    jest.useRealTimers();
  });

  test('a track playing is never faded out', () => {
    jest.useFakeTimers();
    const { unmount } = mountSvg(
      <MediaSlot cx={452} cy={532} track={{ title: 'A', artist: 'B' }} />,
    );
    act(() => { jest.advanceTimersByTime(MEDIA_IDLE_MS * 3); });
    expect(slot().dataset.idle).toBe('false');
    expect(shown()).toBe(true);
    unmount();
    jest.useRealTimers();
  });

  test('it shows again from the start when the phone drops out twice', () => {
    /* The timer resetting on reconnect is what makes this work. Left
       stale, the slot would come back already faded and the message
       would never be read a second time - and asserting data-idle
       alone does not catch it, because the drawn opacity masks a
       stale flag until exactly this sequence. */
    jest.useFakeTimers();
    const { rerender, unmount } = mountSvg(<MediaSlot cx={452} cy={532} track={null} />);
    act(() => { jest.advanceTimersByTime(MEDIA_IDLE_MS + 50); });
    expect(shown()).toBe(false);

    rerender(<MediaSlot cx={452} cy={532} track={{ title: 'A', artist: 'B' }} />);
    expect(shown()).toBe(true);

    rerender(<MediaSlot cx={452} cy={532} track={null} />);
    expect(shown()).toBe(true);
    act(() => { jest.advanceTimersByTime(MEDIA_IDLE_MS - 500); });
    expect(shown()).toBe(true);
    act(() => { jest.advanceTimersByTime(1000); });
    expect(shown()).toBe(false);

    unmount();
    jest.useRealTimers();
  });

  test('it comes straight back when something connects', () => {
    jest.useFakeTimers();
    const { rerender, unmount } = mountSvg(<MediaSlot cx={452} cy={532} track={null} />);
    act(() => { jest.advanceTimersByTime(MEDIA_IDLE_MS + 50); });
    expect(slot().dataset.idle).toBe('true');
    rerender(<MediaSlot cx={452} cy={532} track={{ title: 'A', artist: 'B' }} />);
    expect(slot().dataset.idle).toBe('false');
    unmount();
    jest.useRealTimers();
  });
});

describe('components are declared where they belong', () => {
  test('the lamp is not defined inside a render body', () => {
    /* A component declared in a render body is a new type on every
       render, so React tears it down and rebuilds it each time - on
       a dash updating ten times a second, that is ten remounts a
       second and no transition survives it. */
    const src = DASH();
    const decl = src.indexOf('const LampWithWord');
    const dashStart = src.indexOf('export const Dashboard = (');
    expect(decl).toBeGreaterThan(-1);
    expect(decl).toBeLessThan(dashStart);
  });
});
