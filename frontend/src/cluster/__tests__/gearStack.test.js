/**
 * How many gears the car has, and what both clusters do about it.
 *
 * Both assumed six. Track's strip was a literal
 * [-1, 0, 1, 2, 3, 4, 5, 6], so a five-speed carried a phantom sixth
 * slot nothing could reach. The Default Layout's readout ended with
 * `if (g === 6) return ' '`, so standing in fifth in a five-speed it
 * offered a sixth gear as the next one up.
 *
 * The limit of what this fixes is the interesting part and is tested
 * explicitly below: KPro CALCULATES forward gears from the rpm/speed
 * ratio against a table in KManager, and FRAN's KPro came out of an
 * RSX. So a gear above the count is provably impossible and gets
 * rejected; a wrong gear within range is indistinguishable from a
 * right one and nothing here touches it.
 */

import {
  gearSlots, gearLabels, gearPlausible,
  GEAR_COUNT_OPTIONS, GEAR_COUNT_DEFAULT,
} from '../gearStack';
import { DEFAULT_SETTINGS } from '../../contexts/SettingsContext';

describe('the default', () => {
  it('is six, which is what both clusters already assumed', () => {
    // A default that changed the dash for anyone who had not chosen
    // would be a setting arriving as a regression.
    expect(GEAR_COUNT_DEFAULT).toBe(6);
    expect(DEFAULT_SETTINGS.gear_count).toBe(6);
  });

  it('offers four, for a car keeping the original automatic', () => {
    // FRAN's own Prindle read P R N D4 D3 2. Four is not padding.
    expect(GEAR_COUNT_OPTIONS).toContain(4);
    expect(GEAR_COUNT_OPTIONS).toContain(5);
    expect(GEAR_COUNT_OPTIONS).toContain(6);
  });
});

describe('the strip slots', () => {
  it('ends at the top gear, with no phantom slot past it', () => {
    expect(gearSlots(5)).toEqual([-1, 0, 1, 2, 3, 4, 5]);
    expect(gearSlots(6)).toEqual([-1, 0, 1, 2, 3, 4, 5, 6]);
    expect(gearSlots(4)).toEqual([-1, 0, 1, 2, 3, 4]);
  });

  it('always starts reverse, neutral, first', () => {
    for (const n of GEAR_COUNT_OPTIONS) {
      expect(gearSlots(n).slice(0, 3)).toEqual([-1, 0, 1]);
    }
  });

  it('keeps neutral at index 1 whatever the count', () => {
    // The strip's geometry is measured from neutral, so this is load
    // bearing rather than incidental.
    for (const n of GEAR_COUNT_OPTIONS) {
      expect(gearSlots(n).indexOf(0)).toBe(1);
    }
  });

  it('has one slot per gear plus reverse and neutral', () => {
    for (const n of GEAR_COUNT_OPTIONS) {
      expect(gearSlots(n)).toHaveLength(n + 2);
    }
  });
});

describe('what counts as a gear this car has', () => {
  it('accepts reverse, neutral and every forward gear', () => {
    for (const g of [-1, 0, 1, 2, 3, 4, 5]) {
      expect(gearPlausible(g, 5)).toBe(true);
    }
  });

  it('rejects a gear above the count', () => {
    expect(gearPlausible(6, 5)).toBe(false);
    expect(gearPlausible(5, 4)).toBe(false);
    expect(gearPlausible(7, 6)).toBe(false);
  });

  it('rejects nothing at all', () => {
    for (const g of [null, undefined, NaN, '3', 1.5, -2]) {
      expect(gearPlausible(g, 6)).toBe(false);
    }
  });
});

describe('the readout', () => {
  it('shows the gear with its neighbours', () => {
    expect(gearLabels(3, 6)).toMatchObject({ prev: '2', current: '3', next: '4' });
  });

  it('names reverse and neutral rather than numbering them', () => {
    expect(gearLabels(-1, 6)).toMatchObject({ prev: ' ', current: 'R', next: 'N' });
    expect(gearLabels(0, 6)).toMatchObject({ prev: 'R', current: 'N', next: '1' });
    expect(gearLabels(1, 6)).toMatchObject({ prev: 'N', current: '1', next: '2' });
  });

  it('stops at top gear instead of offering one more', () => {
    /* The bug. In a five-speed, fifth used to offer a sixth, because
       the top-of-stack test was the literal 6. */
    expect(gearLabels(5, 5).next).toBe(' ');
    expect(gearLabels(5, 6).next).toBe('6');
    expect(gearLabels(6, 6).next).toBe(' ');
    expect(gearLabels(4, 4).next).toBe(' ');
  });

  it('says nothing when the gear is one the box cannot have', () => {
    // A readout that says nothing beats one that says 6 to a driver
    // holding a five-speed shifter.
    const out = gearLabels(6, 5);
    expect(out.current).toBe('--');
    expect(out.known).toBe(false);
    expect(out.prev).toBe(' ');
    expect(out.next).toBe(' ');
  });

  it('says nothing when there is no reading', () => {
    expect(gearLabels(undefined, 6).current).toBe('--');
    expect(gearLabels(null, 6).current).toBe('--');
  });

  it('marks a real gear as known', () => {
    // Without this the two tests above pass against a function that
    // returns known:false for everything.
    expect(gearLabels(3, 6).known).toBe(true);
    expect(gearLabels(0, 6).known).toBe(true);
    expect(gearLabels(-1, 6).known).toBe(true);
  });
});

describe('a count that has gone bad', () => {
  it('falls back rather than drawing an empty strip', () => {
    for (const bad of [undefined, null, 0, -3, NaN, 'six', {}]) {
      const slots = gearSlots(bad);
      expect(slots.length).toBeGreaterThanOrEqual(GEAR_COUNT_OPTIONS[0] + 2);
      expect(slots.slice(0, 2)).toEqual([-1, 0]);
    }
  });

  it('clamps rather than trusting an absurd count', () => {
    // 40 slots would run the strip off the panel.
    expect(gearSlots(40)).toHaveLength(8);
    expect(gearSlots(1)).toHaveLength(6);
  });
});

describe('the honest limit of all this', () => {
  /* Stated as tests so it cannot quietly be forgotten and the setting
     start sounding like it fixed the gear readout. */

  it('cannot tell a wrong in-range gear from a right one', () => {
    // KPro derives forward gears from the rpm/speed ratio against a
    // KManager table. FRAN's came out of an RSX, so until that table
    // matches the gearbox the reported gear can be wrong - and a
    // wrong 3 looks exactly like a right 3.
    expect(gearPlausible(3, 6)).toBe(true);
    expect(gearLabels(3, 6).known).toBe(true);
  });

  it('only rejects what is impossible', () => {
    // The detectable subset: the ratio table being wrong at the top
    // of the box. Nothing more is claimed.
    const impossible = [6, 7, 8].filter((g) => !gearPlausible(g, 5));
    const undetectable = [1, 2, 3, 4, 5].filter((g) => gearPlausible(g, 5));
    expect(impossible).toEqual([6, 7, 8]);
    expect(undetectable).toEqual([1, 2, 3, 4, 5]);
  });
});
