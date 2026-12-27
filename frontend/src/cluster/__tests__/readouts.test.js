/*
 * The middle readout grid.
 *
 * It was six readouts in a literal array, drawn by a DataGrid that
 * knew it had two columns and did `i % 2`. Which channels appeared,
 * how many, and where they landed were one decision taken once in
 * code. They are three decisions, and the tests below are split the
 * same way: what can be shown, how many are shown, and where they go.
 *
 * The cell geometry gets its own section because it is the part that
 * was quietly wrong. The old pill was 46px wide, which fit every one
 * of the six original badges and none of BOOST, VOLTS or SPEED - all
 * measured from the shipped font files rather than guessed at, since
 * Eurostar is condensed and Orbitron is wide and eyeballing got both
 * backwards.
 */

import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';

import {
  READOUT_CATALOGUE, READOUT_BY_ID, READOUT_CELL, READOUT_GRID,
  READOUT_MAX, READOUT_MIN, READOUT_DEFAULTS, READOUT_COUNT_DEFAULT,
  readoutCount, readoutSlots, gridRows, readoutPositions,
} from '../readouts';
import { DataGrid } from '../chrome';
import { DEFAULT_SETTINGS } from '../../contexts/SettingsContext';

/* The dividers that bound the zone, measured off the rendered panel. */
const ZONE_LEFT = 659;
const ZONE_RIGHT = 1269;

describe('how many', () => {
  it('clamps to the grid it actually has', () => {
    expect(readoutCount(0)).toBe(READOUT_MIN);
    expect(readoutCount(-4)).toBe(READOUT_MIN);
    expect(readoutCount(99)).toBe(READOUT_MAX);
    expect(readoutCount(READOUT_MAX)).toBe(READOUT_MAX);
  });

  it('falls back rather than showing nothing', () => {
    expect(readoutCount(undefined)).toBe(READOUT_COUNT_DEFAULT);
    expect(readoutCount(null)).toBe(READOUT_COUNT_DEFAULT);
    expect(readoutCount('nonsense')).toBe(READOUT_COUNT_DEFAULT);
  });

  /* Number(null) is 0 and finite, which is how a null slipped through
   * the tach scale guard in #167 and became a legitimate zero. Zero
   * readouts would be an empty middle with no way to tell it from a
   * crash. */
  it('does not read null as zero', () => {
    expect(readoutCount(null)).not.toBe(READOUT_MIN);
  });

  it('takes a numeric string, since settings round-trip through JSON', () => {
    expect(readoutCount('4')).toBe(4);
  });
});

describe('which channels', () => {
  it('keeps the order the user chose', () => {
    expect(readoutSlots(['map', 'ect', 'tps'], 3)).toEqual(['map', 'ect', 'tps']);
  });

  /* An id that is no longer in the catalogue has no badge, no unit
   * and no signal. There is nothing honest to draw in that slot, so
   * it is dropped and the slot filled rather than rendered blank. */
  it('drops ids the catalogue does not know', () => {
    const got = readoutSlots(['ect', 'does_not_exist', 'map'], 3);
    expect(got).not.toContain('does_not_exist');
    expect(got.length).toBe(3);
    for (const id of got) expect(READOUT_BY_ID[id]).toBeDefined();
  });

  it('never shows the same channel twice', () => {
    const got = readoutSlots(['ect', 'ect', 'ect'], 5);
    expect(new Set(got).size).toBe(got.length);
    expect(got.length).toBe(5);
  });

  it('tops a short list up instead of leaving blanks', () => {
    const got = readoutSlots(['boost'], 9);
    expect(got.length).toBe(9);
    expect(got[0]).toBe('boost');
    expect(new Set(got).size).toBe(9);
  });

  it('truncates a long list to the count asked for', () => {
    expect(readoutSlots(READOUT_CATALOGUE.map((r) => r.id), 2).length).toBe(2);
  });

  it('gives the original six when nothing is stored', () => {
    expect(readoutSlots([], 6)).toEqual(READOUT_DEFAULTS);
  });

  it('can fill every slot from the catalogue', () => {
    expect(READOUT_CATALOGUE.length).toBeGreaterThanOrEqual(READOUT_MAX);
  });
});

describe('the catalogue itself', () => {
  it('has unique ids', () => {
    const ids = READOUT_CATALOGUE.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('gives every entry a badge and a name', () => {
    for (const r of READOUT_CATALOGUE) {
      expect(r.badge).toBeTruthy();
      expect(r.name).toBeTruthy();
    }
  });

  /* Orbitron at 12px runs about 10px a character, so five characters
   * is 50.3px inside a 56px pill and six would not fit. The limit is
   * the pill, not taste. */
  it('keeps every badge inside the pill', () => {
    for (const r of READOUT_CATALOGUE) {
      expect(r.badge.length).toBeLessThanOrEqual(5);
    }
  });

  it('gives every entry either a quantity or a fixed unit', () => {
    for (const r of READOUT_CATALOGUE) {
      const hasUnit = typeof r.unit === 'string';
      expect(Boolean(r.quantity) || hasUnit).toBe(true);
    }
  });

  /* The trap worth a test of its own. The converter's canonical
   * pressure is psi and this signal arrives in kPa, so routing MAP
   * through the pressure quantity would read 101 kPa as 101 psi - a
   * sevenfold error shown confidently in the unit the user picked. */
  it('does not hand MAP to the pressure converter', () => {
    expect(READOUT_BY_ID.map.quantity).toBeUndefined();
    expect(READOUT_BY_ID.map.unit).toBe('kPa');
  });

  it('does hand the psi channels to it, since those are canonical', () => {
    expect(READOUT_BY_ID.oilp.quantity).toBe('pressure');
    expect(READOUT_BY_ID.boost.quantity).toBe('pressure');
  });

  /* Oil temperature has no sender. Keeping it selectable is the
   * point - it is a real channel on this engine - but it must say so
   * with a null signal rather than naming one that does not arrive. */
  it('marks a channel with no sender as having no signal', () => {
    expect(READOUT_BY_ID.oilt.signal).toBeNull();
  });
});

describe('how the rows divide', () => {
  it.each([
    [1, [1]],
    [2, [2]],
    [3, [3]],
    [4, [2, 2]],
    [5, [3, 2]],
    [6, [3, 3]],
    [7, [3, 2, 2]],
    [8, [3, 3, 2]],
    [9, [3, 3, 3]],
  ])('splits %i as %p', (n, want) => {
    expect(gridRows(n)).toEqual(want);
  });

  /* Balanced, not filled. Four as three-and-a-lone-one reads as
   * something having gone wrong, which is a question a driver does
   * not need at a glance. */
  it('never leaves a row with one when it could be balanced', () => {
    expect(gridRows(4)).not.toEqual([3, 1]);
    expect(gridRows(7)).not.toEqual([3, 3, 1]);
  });

  it('never exceeds the grid', () => {
    for (let n = READOUT_MIN; n <= READOUT_MAX; n += 1) {
      const rows = gridRows(n);
      expect(rows.length).toBeLessThanOrEqual(READOUT_GRID.maxRows);
      for (const c of rows) expect(c).toBeLessThanOrEqual(READOUT_GRID.maxCols);
      expect(rows.reduce((a, b) => a + b, 0)).toBe(n);
    }
  });
});

describe('where they land', () => {
  it('gives one position per readout', () => {
    for (let n = READOUT_MIN; n <= READOUT_MAX; n += 1) {
      expect(readoutPositions(n).length).toBe(n);
    }
  });

  /* Centring is what makes a count below nine look chosen rather than
   * truncated. A single readout belongs in the middle of the zone,
   * not clinging to the corner of a grid that is mostly empty. */
  it('centres a single readout on the grid anchor', () => {
    expect(readoutPositions(1)).toEqual([
      { x: READOUT_GRID.cx, y: READOUT_GRID.cy },
    ]);
  });

  it('centres every row horizontally', () => {
    for (let n = READOUT_MIN; n <= READOUT_MAX; n += 1) {
      const byRow = {};
      for (const p of readoutPositions(n)) (byRow[p.y] ||= []).push(p.x);
      for (const xs of Object.values(byRow)) {
        const mid = (Math.min(...xs) + Math.max(...xs)) / 2;
        expect(mid).toBeCloseTo(READOUT_GRID.cx, 6);
      }
    }
  });

  it('centres the block vertically', () => {
    for (let n = READOUT_MIN; n <= READOUT_MAX; n += 1) {
      const ys = readoutPositions(n).map((p) => p.y);
      const mid = (Math.min(...ys) + Math.max(...ys)) / 2;
      expect(mid).toBeCloseTo(READOUT_GRID.cy, 6);
    }
  });

  it('never puts two readouts in the same place', () => {
    for (let n = READOUT_MIN; n <= READOUT_MAX; n += 1) {
      const seen = readoutPositions(n).map((p) => `${p.x},${p.y}`);
      expect(new Set(seen).size).toBe(n);
    }
  });

  /* Drawn content, not the notional cell box. The leftmost cell's box
   * does cross the divider by four pixels; nothing is ever drawn
   * there, and asserting on the box would have failed for a layout
   * that is actually correct. */
  it('keeps every readout between the dividers', () => {
    for (let n = READOUT_MIN; n <= READOUT_MAX; n += 1) {
      for (const p of readoutPositions(n)) {
        expect(p.x + READOUT_CELL.badgeX).toBeGreaterThan(ZONE_LEFT);
        expect(p.x + READOUT_CELL.unitX + READOUT_CELL.maxUnitW)
          .toBeLessThan(ZONE_RIGHT);
      }
    }
  });
});

describe('the cell fits what the catalogue can put in it', () => {
  const {
    badgeX, badgeW, badgeTextX, valueEndX, unitX,
    maxValueW, maxBadgeW, maxUnitW, halfW,
  } = READOUT_CELL;

  it('fits the widest badge in the pill', () => {
    expect(maxBadgeW).toBeLessThanOrEqual(badgeW);
  });

  it('centres the badge text in its pill', () => {
    expect(badgeTextX).toBeCloseTo(badgeX + badgeW / 2, 6);
  });

  /* The failure the old geometry was one pixel from. The value is
   * right-aligned, so it grows leftwards into the badge: at the old
   * offsets the widest value cleared the old pill by 1.4px, and any
   * wider font would have put digits on top of the label. */
  it('keeps the widest value clear of the badge', () => {
    expect(valueEndX - maxValueW).toBeGreaterThan(badgeX + badgeW);
  });

  it('keeps the widest unit inside the cell', () => {
    expect(unitX + maxUnitW).toBeLessThan(halfW);
  });

  it('keeps the badge inside the cell', () => {
    expect(badgeX).toBeGreaterThan(-halfW);
  });

  it('does not let the unit sit on the value', () => {
    expect(unitX).toBeGreaterThan(valueEndX);
  });

  it('matches the column pitch it was sized against', () => {
    expect(halfW).toBeLessThanOrEqual(READOUT_GRID.colPitch / 2);
  });
});

describe('the grid on screen', () => {
  let container;

  beforeAll(() => { global.IS_REACT_ACT_ENVIRONMENT = true; });
  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });
  afterEach(() => { container.remove(); container = null; });

  const draw = (n) => {
    const ids = readoutSlots([], n);
    const items = ids.map((id) => ({
      key: id, badge: READOUT_BY_ID[id].badge, value: '888', unit: 'x',
    }));
    const root = createRoot(container);
    act(() => {
      root.render(<svg><DataGrid items={items} positions={readoutPositions(n)} /></svg>);
    });
    return () => act(() => root.unmount());
  };

  it('draws every readout it is given', () => {
    for (let n = READOUT_MIN; n <= READOUT_MAX; n += 1) {
      const unmount = draw(n);
      expect(container.querySelectorAll('[data-testid^="readout-"]').length).toBe(n);
      unmount();
    }
  });

  /* The grid used to compute its own columns. If it ever goes back to
   * doing that, the positions it is handed will be ignored and this
   * is what notices. */
  it('draws at the positions it is handed, not ones of its own', () => {
    const unmount = draw(3);
    const want = readoutPositions(3);
    const rects = [...container.querySelectorAll('rect')];
    expect(rects.length).toBe(3);
    rects.forEach((r, i) => {
      expect(Number(r.getAttribute('x'))).toBeCloseTo(want[i].x + READOUT_CELL.badgeX, 6);
    });
    unmount();
  });

  it('draws nothing for a readout with no position', () => {
    const root = createRoot(container);
    act(() => {
      root.render(
        <svg>
          <DataGrid
            items={[{ key: 'a', badge: 'A', value: '1', unit: 'x' },
              { key: 'b', badge: 'B', value: '2', unit: 'x' }]}
            positions={[{ x: 950, y: 580 }]}
          />
        </svg>
      );
    });
    expect(container.querySelectorAll('[data-testid^="readout-"]').length).toBe(1);
    act(() => root.unmount());
  });
});

describe('the settings the cluster reads', () => {
  it('ships the six that were hardcoded before', () => {
    expect(DEFAULT_SETTINGS.readout_slots).toEqual(READOUT_DEFAULTS);
    expect(DEFAULT_SETTINGS.readout_count).toBe(READOUT_COUNT_DEFAULT);
  });

  it('ships a count the grid can actually draw', () => {
    expect(readoutCount(DEFAULT_SETTINGS.readout_count))
      .toBe(DEFAULT_SETTINGS.readout_count);
  });

  it('ships slots the catalogue knows', () => {
    for (const id of DEFAULT_SETTINGS.readout_slots) {
      expect(READOUT_BY_ID[id]).toBeDefined();
    }
  });
});
