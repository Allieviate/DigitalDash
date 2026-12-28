/*
 * Lamps past the main eight.
 *
 * The band held exactly eight for its whole life, and both halves
 * were sliced out of the catalogue with open-ended ends - (0,4) and
 * (4). That is correct only while the catalogue is eight long.
 * Appending a ninth entry would have put five lamps in the right
 * half and drawn the fifth at x=1828, twelve pixels off a 1920 panel,
 * with every test still green: nothing rendered the band and nothing
 * knew where it was supposed to stop.
 *
 * So the first thing here is the capacity itself, and the rest is the
 * rule that decides whether an overflow lamp is drawn at all - which
 * is deliberately NOT the rule the main eight follow.
 */

import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import fs from 'fs';
import path from 'path';

import {
  LAMP_BAND, LAMP_OVERFLOW, lampOverflowSlot, lampSlotX, ecuLabelAnchor,
  TURN_SIGNAL, turnSignalSlots, shiftSegments,
} from '../geometry';
import {
  LampBand, LAMP_CATALOGUE, LAMP_OVERFLOW_CATALOGUE, TURN_SIGNAL_CATALOGUE,
  MAIN_LAMP_COUNT,
} from '../chrome';
import { ISO_LAMP_ICONS } from '../isoIcons';
import { SEVERITY, COLORS } from '../theme';
import { SettingsProvider } from '../../contexts/SettingsContext';
import { useSourceStatus } from '../../contexts/VehicleDataContext';

jest.mock('../../contexts/VehicleDataContext', () => ({
  ...jest.requireActual('../../contexts/VehicleDataContext'),
  useSourceStatus: jest.fn(),
}));

const BAND_Y = 34;

let container;

beforeAll(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
});

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  useSourceStatus.mockReset();
  useSourceStatus.mockReturnValue({ source: { mode: 'live' }, fresh: true });
});

afterEach(() => {
  container.remove();
  container = null;
});

function mountBand(states = {}) {
  const root = createRoot(container);
  act(() => {
    root.render(
      <SettingsProvider>
        <svg>
          <LampBand y={BAND_Y} states={states} />
        </svg>
      </SettingsProvider>
    );
  });
  return () => act(() => { root.unmount(); });
}

const slot = (id) => container.querySelector(`[data-testid="overflow-${id}"]`);

/* The colour reaches the DOM through a style property, and jsdom
 * normalises that to rgb() - so asserting on the hex finds nothing
 * even when the colour is right. Comparing in the form the browser
 * actually holds is the honest check; comparing hex to hex here would
 * have been a test that could only ever fail. */
const rgb = (hex) => {
  const m = hex.match(/^#(\w\w)(\w\w)(\w\w)$/);
  const [r, g, b] = m.slice(1).map((h) => parseInt(h, 16));
  return `rgb(${r}, ${g}, ${b})`;
};

/* Every overflow lamp reporting a state, so the band draws all of
 * them. Used where the question is geometry rather than visibility. */
const allOn = () => Object.fromEntries(
  [...LAMP_OVERFLOW_CATALOGUE, ...TURN_SIGNAL_CATALOGUE].map((l) => [l.id, 'on'])
);

describe('capacity', () => {
  it('fills a row before starting the next', () => {
    const { perRow, row0Dy, rowDy } = LAMP_OVERFLOW;
    const first = lampOverflowSlot('left', 0, BAND_Y);
    const lastOfRow = lampOverflowSlot('left', perRow - 1, BAND_Y);
    const firstOfNext = lampOverflowSlot('left', perRow, BAND_Y);

    expect(first.y).toBe(BAND_Y + row0Dy);
    expect(lastOfRow.y).toBe(first.y);
    expect(firstOfNext.y).toBe(first.y + rowDy);
    expect(firstOfNext.x).toBe(first.x);
  });

  it('returns null past the last slot rather than running off the panel', () => {
    const cap = LAMP_OVERFLOW.perRow * LAMP_OVERFLOW.rows;
    expect(lampOverflowSlot('right', cap - 1, BAND_Y)).not.toBeNull();
    expect(lampOverflowSlot('right', cap, BAND_Y)).toBeNull();
    expect(lampOverflowSlot('right', -1, BAND_Y)).toBeNull();
    expect(lampOverflowSlot('right', 1.5, BAND_Y)).toBeNull();
  });

  it('keeps every slot on the panel', () => {
    const cap = LAMP_OVERFLOW.perRow * LAMP_OVERFLOW.rows;
    for (const half of ['left', 'right']) {
      for (let i = 0; i < cap; i += 1) {
        const { x } = lampOverflowSlot(half, i, BAND_Y);
        expect(x - LAMP_OVERFLOW.slotW / 2).toBeGreaterThanOrEqual(0);
        expect(x + LAMP_OVERFLOW.slotW / 2).toBeLessThanOrEqual(1920);
      }
    }
  });

  it('sits in the same columns as the main eight', () => {
    for (const half of ['left', 'right']) {
      for (let i = 0; i < LAMP_OVERFLOW.perRow; i += 1) {
        expect(lampOverflowSlot(half, i, BAND_Y).x).toBe(lampSlotX(half, i));
      }
    }
  });

  /* The whole reason row 0 is 66 below the band and not just clear of
   * the 44-tall slot. The ECU link label lives at labelDy on the
   * right-hand side, and a row that cleared only the lamp would have
   * been drawn through the word LIVE. */
  it('clears the ECU link label, not just the lamp slot', () => {
    const labelY = ecuLabelAnchor(BAND_Y, 0).y;
    const rowTop = lampOverflowSlot('right', 0, BAND_Y).y - LAMP_OVERFLOW.slotH / 2;
    expect(rowTop).toBeGreaterThan(labelY);
  });

  it('clears the main band', () => {
    const bandBottom = BAND_Y + LAMP_BAND.slotH / 2;
    const rowTop = lampOverflowSlot('left', 0, BAND_Y).y - LAMP_OVERFLOW.slotH / 2;
    expect(rowTop).toBeGreaterThan(bandBottom);
  });

  it('does not let the two rows touch', () => {
    const a = lampOverflowSlot('left', 0, BAND_Y).y + LAMP_OVERFLOW.slotH / 2;
    const b = lampOverflowSlot('left', LAMP_OVERFLOW.perRow, BAND_Y).y
      - LAMP_OVERFLOW.slotH / 2;
    expect(b).toBeGreaterThan(a);
  });
});

describe('the main band stops at eight', () => {
  it('splits the main eight evenly and ignores the overflow catalogue', () => {
    expect(MAIN_LAMP_COUNT).toBe(8);
    expect(LAMP_CATALOGUE.length).toBe(MAIN_LAMP_COUNT);
  });

  /* The guard that matters, and it has to be counted off the screen
   * rather than off the constant. The halves were sliced (0,4) and
   * (4) - open-ended - so a ninth main entry would have put five in
   * the right half at x=1828, off a 1920 panel. Asserting that the
   * constant is 8 would not have noticed; only counting what the band
   * actually drew does. */
  it('draws exactly eight lamps in the main band', () => {
    const unmount = mountBand({});
    const all = [...container.querySelectorAll('[data-testid^="lamp-"]')];
    const main = all.filter((el) => !el.closest('[data-testid^="overflow-"]'));
    expect(main.length).toBe(MAIN_LAMP_COUNT);
    unmount();
  });

  it('never draws a main lamp off the end of the panel', () => {
    const perHalf = MAIN_LAMP_COUNT / 2;
    const lastX = lampSlotX('right', perHalf - 1);
    expect(lastX + LAMP_BAND.slotW / 2).toBeLessThanOrEqual(1920);
  });

  it('keeps the two catalogues disjoint', () => {
    const main = new Set(LAMP_CATALOGUE.map((l) => l.id));
    for (const l of LAMP_OVERFLOW_CATALOGUE) {
      expect(main.has(l.id)).toBe(false);
    }
  });
});

describe('what the overflow catalogue declares', () => {
  it('has a drawable icon for every entry', () => {
    for (const l of LAMP_OVERFLOW_CATALOGUE) {
      expect(ISO_LAMP_ICONS[l.icon]).toBeDefined();
    }
  });

  it('names a real side for every entry', () => {
    for (const l of LAMP_OVERFLOW_CATALOGUE) {
      expect(['left', 'right']).toContain(l.half);
    }
  });

  it('fits in the slots available on its side', () => {
    const cap = LAMP_OVERFLOW.perRow * LAMP_OVERFLOW.rows;
    for (const half of ['left', 'right']) {
      const n = LAMP_OVERFLOW_CATALOGUE.filter((l) => l.half === half).length;
      expect(n).toBeLessThanOrEqual(cap);
    }
  });

  it('holds no turn arrows - those have reserved places of their own', () => {
    const ids = LAMP_OVERFLOW_CATALOGUE.map((l) => l.id);
    expect(ids).not.toContain('turn_left');
    expect(ids).not.toContain('turn_right');
  });

  it('takes high beam blue and the beams green, per ISO', () => {
    const by = Object.fromEntries(LAMP_OVERFLOW_CATALOGUE.map((l) => [l.id, l]));
    expect(SEVERITY[by.high_beam.severity]).toBe(SEVERITY.info);
    expect(SEVERITY[by.low_beam.severity]).toBe(COLORS.green);
    expect(SEVERITY.info).not.toBe(COLORS.green);
  });
});

describe('when an overflow lamp is drawn', () => {
  /* The honesty rule, and the one place it differs from the main
   * eight. A dark slot in the main band means "watched, and fine". A
   * dark slot here would mean "watched" for a sender that does not
   * exist - which is the claim #164 took out of the VTEC indicator. */
  it('draws nothing at all when the signal is unavailable', () => {
    const unmount = mountBand({ low_beam: 'unavailable' });
    expect(slot('low_beam')).toBeNull();
    unmount();
  });

  it('draws nothing when the signal is missing entirely', () => {
    const unmount = mountBand({});
    for (const l of LAMP_OVERFLOW_CATALOGUE) expect(slot(l.id)).toBeNull();
    unmount();
  });

  it('draws dark when the signal exists and is off', () => {
    const unmount = mountBand({ low_beam: 'off' });
    const el = slot('low_beam');
    expect(el).not.toBeNull();
    expect(el.innerHTML).toContain(rgb(COLORS.lampOff));
    unmount();
  });

  it('draws lit when the signal is on', () => {
    const unmount = mountBand({ low_beam: 'on' });
    expect(slot('low_beam').innerHTML).toContain(rgb(COLORS.green));
    unmount();
  });

  it('draws high beam in blue, not green', () => {
    const unmount = mountBand({ high_beam: 'on' });
    const html = slot('high_beam').innerHTML;
    expect(html).toContain(rgb(SEVERITY.info));
    expect(html).not.toContain(rgb(COLORS.green));
    unmount();
  });
});

describe('where they land on screen', () => {
  /* Packing from the first slot of the half, counting only what is
   * showing. A lamp whose sender is not wired must not reserve a gap:
   * the area fills in as hardware lands. */
  it('packs from the first slot of its half', () => {
    const unmount = mountBand({ high_beam: 'on' });
    const at = lampOverflowSlot('right', 0, BAND_Y);
    const g = slot('high_beam').querySelector('g[transform]');
    expect(g.getAttribute('transform')).toContain(`translate(${at.x},${at.y})`);
    unmount();
  });

  it('packs a half from its first slot however many are showing', () => {
    const unmount = mountBand(allOn());
    const first = lampOverflowSlot('left', 0, BAND_Y);
    expect(slot('low_beam').innerHTML).toContain(`translate(${first.x},${first.y})`);
    unmount();
  });

  it('is smaller than a main lamp', () => {
    expect(LAMP_OVERFLOW.slotW).toBeLessThan(LAMP_BAND.slotW);
    expect(LAMP_OVERFLOW.slotH).toBeLessThan(LAMP_BAND.slotH);
  });

  /* Measured off the rendered transform rather than read back off the
   * constant, because the constant being small proves nothing about
   * what reached the screen - LampSlot used to ignore size entirely
   * and every overflow lamp would have drawn at the full 56. */
  it('actually renders at the smaller size', () => {
    const unmount = mountBand({ low_beam: 'on' });
    const g = slot('low_beam').querySelector('g[transform]');
    const scale = Number(g.getAttribute('transform').match(/scale\(([\d.]+)\)/)[1]);
    expect(scale).toBeCloseTo(LAMP_OVERFLOW.iconSize / 200, 5);
    expect(LAMP_OVERFLOW.iconSize).toBeLessThan(56);
    unmount();
  });
});

describe('the new ISO symbols', () => {
  const src = fs.readFileSync(
    path.join(__dirname, '..', 'isoIcons.jsx'), 'utf8'
  );

  /* One arrow mirrored, not two drawings. Two that were drawn
   * separately could drift apart, and a pair of turn arrows that are
   * not each other's mirror is the kind of thing nobody can unsee. */
  it('draws one arrow and mirrors it', () => {
    const paths = src.match(/M170 100 L110 44/g) || [];
    expect(paths.length).toBe(1);
    expect(src).toContain('scale(-1,1)');
  });

  /* Rays are stroked while the parent group sets fill. A ray that
   * inherited fill and declared no stroke would draw nothing at all -
   * the exact failure that left the oil and airbag telltales blank. */
  it('strokes the beam rays explicitly', () => {
    const rays = src.slice(src.indexOf('const BeamRays'));
    const body = rays.slice(0, rays.indexOf('const Iso'));
    expect(body).toContain('stroke="currentColor"');
    expect(body).toContain('fill="none"');
  });

  it('separates the two beams by ray slope alone', () => {
    expect(src).toContain('<BeamRays dy={22} />');
    expect(src).toContain('<BeamRays dy={0} />');
    const bodies = src.match(/const BeamBody/g) || [];
    expect(bodies.length).toBe(1);
  });
});

describe('the turn arrows have places of their own', () => {
  /* They were slot 0 of each overflow half: x=44 and x=1476, 1432px
   * apart, one tucked under the check-engine lamp. The owner's words
   * were that one sat way over yonder and the other looked offset. On
   * a real cluster the arrows flank the centre and mirror each other.
   */
  it('mirrors them about the centre of the panel', () => {
    const { left, right } = turnSignalSlots();
    expect((left.x + right.x) / 2).toBeCloseTo(957, 0);
    expect(left.y).toBe(right.y);
  });

  it('sits them further in than the outermost lamp columns', () => {
    const { left, right } = turnSignalSlots();
    expect(left.x).toBeGreaterThan(lampSlotX('left', LAMP_OVERFLOW.perRow - 1));
    expect(right.x).toBeLessThan(lampSlotX('right', 0));
  });

  /* Derived from the shift bar, not written as 558 and 1356, because
   * that is how the position was described - under the last segment
   * on each side. Written as literals they would drift the first time
   * the bar was re-spanned. */
  it('takes its x from the ends of the shift bar', () => {
    const segs = shiftSegments(0);
    const first = segs[0];
    const last = segs[segs.length - 1];
    const { left, right } = turnSignalSlots();
    expect(left.x).toBeCloseTo(first.x + first.w / 2, 6);
    expect(right.x).toBeCloseTo(last.x + last.w / 2, 6);
  });

  it('clears the shift bar it sits under', () => {
    const { left } = turnSignalSlots();
    expect(left.y - TURN_SIGNAL.slotH / 2).toBeGreaterThan(14 + 11);
  });

  it('stays clear of the tach numerals below it', () => {
    const { left } = turnSignalSlots();
    expect(left.y + TURN_SIGNAL.slotH / 2).toBeLessThan(193 - 20);
  });

  /* The reason they are a separate list rather than moved slots: a
   * packed lamp would land on top of them the day it was wired. */
  it('never shares a place with an overflow slot', () => {
    const { left, right } = turnSignalSlots();
    const cap = LAMP_OVERFLOW.perRow * LAMP_OVERFLOW.rows;
    for (const half of ['left', 'right']) {
      for (let i = 0; i < cap; i += 1) {
        const at = lampOverflowSlot(half, i, BAND_Y);
        for (const t of [left, right]) {
          const overlapX = Math.abs(at.x - t.x) < (LAMP_OVERFLOW.slotW + TURN_SIGNAL.slotW) / 2;
          const overlapY = Math.abs(at.y - t.y) < (LAMP_OVERFLOW.slotH + TURN_SIGNAL.slotH) / 2;
          expect(overlapX && overlapY).toBe(false);
        }
      }
    }
  });

  it('draws each arrow at its own reserved place', () => {
    const unmount = mountBand(allOn());
    const { left, right } = turnSignalSlots();
    const l = container.querySelector('[data-testid="turn-turn_left"]');
    const r = container.querySelector('[data-testid="turn-turn_right"]');
    expect(l.innerHTML).toContain(`translate(${left.x},${left.y})`);
    expect(r.innerHTML).toContain(`translate(${right.x},${right.y})`);
    unmount();
  });

  it('draws nothing when the arrows have no sender', () => {
    const unmount = mountBand({});
    expect(container.querySelector('[data-testid="turn-turn_left"]')).toBeNull();
    expect(container.querySelector('[data-testid="turn-turn_right"]')).toBeNull();
    unmount();
  });

  /* Full size, matching the main eight. They inherited the smaller
   * overflow size because they began as overflow lamps, and "a bit
   * smaller" was the owner's call for that row - secondary status
   * that should not compete with the eight that stop a drive. A turn
   * arrow in its own place is not that.
   *
   * Asserted against LAMP_BAND rather than against 64 and 44, so the
   * two cannot drift apart. */
  it('is the same box as a main lamp', () => {
    expect(TURN_SIGNAL.slotW).toBe(LAMP_BAND.slotW);
    expect(TURN_SIGNAL.slotH).toBe(LAMP_BAND.slotH);
  });

  it('is bigger than an overflow lamp', () => {
    expect(TURN_SIGNAL.slotW).toBeGreaterThan(LAMP_OVERFLOW.slotW);
    expect(TURN_SIGNAL.slotH).toBeGreaterThan(LAMP_OVERFLOW.slotH);
  });

  /* Measured off the rendered transform, not read back off a
   * constant. TURN_SIGNAL deliberately carries no iconSize - the slot
   * falls through to the main lamps' default - and the only way to
   * know that actually happened is to look at what was drawn. */
  it('draws its symbol at the main lamp size', () => {
    const unmount = mountBand(allOn());
    const g = container
      .querySelector('[data-testid="turn-turn_left"]')
      .querySelector('g[transform]');
    const scale = Number(g.getAttribute('transform').match(/scale\(([\d.]+)\)/)[1]);
    expect(scale).toBeCloseTo(56 / 200, 5);
    expect(scale).toBeGreaterThan(LAMP_OVERFLOW.iconSize / 200);
    unmount();
  });

  it('keeps the left arrow on the left', () => {
    const by = Object.fromEntries(TURN_SIGNAL_CATALOGUE.map((l) => [l.id, l]));
    expect(by.turn_left.half).toBe('left');
    expect(by.turn_right.half).toBe('right');
    expect(turnSignalSlots().left.x).toBeLessThan(turnSignalSlots().right.x);
  });
});
