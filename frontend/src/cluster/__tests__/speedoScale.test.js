/**
 * The speedometer's scale, and the two things that were wrong with it.
 *
 * It was hardcoded: max 160, ticks every 20, labelled "mph". So the
 * dial could not be adjusted at all, and switching the dash to km/h
 * changed every other gauge while leaving the speedometer reading
 * miles per hour under an MPH label.
 *
 * The digital readout beside it had the same label bug plus a worse
 * one: Math.round(undefined) is NaN, and with no ECU attached it
 * rendered the three characters "NaN" at 72px.
 */

import {
  speedoScale, SPEEDO_MAX_OPTIONS, SPEEDO_MAX_DEFAULT,
} from '../speedoScale';
import { convert } from '../../lib/units';
import { DEFAULT_SETTINGS } from '../../contexts/SettingsContext';

describe('the stored setting', () => {
  it('defaults to 160, not the factory 130', () => {
    // The owner's reasoning: a dial that stops short of what the car
    // can do reads as a governor. 160 is also the TSX's, which is the
    // factory cluster for the engine now in the bay.
    expect(DEFAULT_SETTINGS.speedo_max).toBe(160);
    expect(SPEEDO_MAX_DEFAULT).toBe(160);
  });

  it('is stored in mph, which is canonical', () => {
    /* The test that matters most here. If the figure were stored in
       display units, switching to km/h would leave 160 meaning
       160km/h - 99mph - and the car would appear to have grown a
       governor. So the same stored number must produce a bigger dial
       in km/h, not the same one. */
    const mph = speedoScale(160, 'mph');
    const kph = speedoScale(160, 'kph');
    expect(kph.max).toBeGreaterThan(mph.max);
    expect(kph.max).toBeGreaterThanOrEqual(convert('speed', 160, 'kph'));
  });
});

describe('every offered dial', () => {
  for (const mph of SPEEDO_MAX_OPTIONS) {
    for (const unit of ['mph', 'kph']) {
      describe(`${mph} mph shown in ${unit}`, () => {
        const dial = speedoScale(mph, unit);

        it('never counts lower than the setting', () => {
          // Rounding DOWN is the one thing this must not do: that is
          // the governor problem again, arrived at by arithmetic.
          const target = unit === 'kph' ? convert('speed', mph, 'kph') : mph;
          expect(dial.max).toBeGreaterThanOrEqual(Math.floor(target));
        });

        it('has round numerals', () => {
          for (const t of dial.ticks) {
            expect(Number.isInteger(t)).toBe(true);
            expect(t % 5).toBe(0);
          }
        });

        it('spaces them evenly from zero to the top', () => {
          /* GaugePod spaces major ticks evenly across the sweep and
             uses their values only as labels. Uneven values would
             make the numerals lie about where the needle is - which
             is why the km/h dial cannot simply be the converted
             numbers. */
          expect(dial.ticks[0]).toBe(0);
          expect(dial.ticks[dial.ticks.length - 1]).toBe(dial.max);
          const gaps = dial.ticks.slice(1).map((t, i) => t - dial.ticks[i]);
          expect(new Set(gaps).size).toBe(1);
          expect(gaps[0]).toBe(dial.step);
        });

        it('is legible rather than crowded or coarse', () => {
          expect(dial.ticks.length).toBeGreaterThanOrEqual(6);
          expect(dial.ticks.length).toBeLessThanOrEqual(10);
        });

        it('reports the unit it was built for', () => {
          expect(dial.unit).toBe(unit);
        });
      });
    }
  }
});

describe('the mph dials are exact', () => {
  it('counts to the stored figure itself', () => {
    // Every offered option divides by 20, so mph needs no snapping and
    // the owner gets the number they picked.
    for (const mph of SPEEDO_MAX_OPTIONS) {
      expect(speedoScale(mph, 'mph').max).toBe(mph);
      expect(speedoScale(mph, 'mph').exact).toBe(true);
    }
  });

  it('prefers the finer scale when two fit equally well', () => {
    /* The tie-break was the other way round first, on the reasoning
       that fewer numerals is less crowded. Printing the dials showed
       a 200mph dial counting in 40s and a 180 in 30s when 20s fit
       both exactly. A driver reads a speedo by its numerals. */
    expect(speedoScale(180, 'mph').step).toBe(20);
    expect(speedoScale(200, 'mph').step).toBeLessThanOrEqual(25);
  });
});

describe('the km/h dials', () => {
  it('counts to a round number above the conversion', () => {
    const dial = speedoScale(160, 'kph');
    // 160mph is 257.5km/h. A dial reading 0, 32, 64 ... 257 is not a
    // dial anybody would fit to a car.
    expect(dial.max).toBe(270);
    expect(dial.step).toBe(30);
  });

  it('says it is not exact, so the screen can say so too', () => {
    expect(speedoScale(160, 'kph').exact).toBe(false);
  });

  it('stays within a sensible margin of the real conversion', () => {
    // Round up, but not so far that the dial is mostly empty.
    for (const mph of SPEEDO_MAX_OPTIONS) {
      const target = convert('speed', mph, 'kph');
      const over = (speedoScale(mph, 'kph').max - target) / target;
      expect(over).toBeGreaterThanOrEqual(0);
      expect(over).toBeLessThan(0.12);
    }
  });

  it('remembers the mph figure it came from', () => {
    expect(speedoScale(160, 'kph').fromMph).toBe(160);
  });
});

describe('a setting that has gone bad', () => {
  /* Reachable from a corrupted store or a hand-edited file. A dial
     with no scale at all is worse than an ugly one. */

  it('falls back rather than drawing nothing', () => {
    for (const bad of [undefined, null, 0, -40, NaN, 'fast', {}]) {
      const dial = speedoScale(bad, 'mph');
      expect(dial.max).toBeGreaterThan(0);
      expect(dial.ticks.length).toBeGreaterThan(1);
      expect(dial.ticks.every((t) => Number.isFinite(t))).toBe(true);
    }
  });

  it('falls back to the default, not to zero', () => {
    expect(speedoScale(undefined, 'mph').max).toBe(SPEEDO_MAX_DEFAULT);
  });

  it('gives round numerals for an off-list figure', () => {
    /* An earlier draft returned the stored value unsnapped for mph,
       which for a stored 130 produced a dial counting 0, 18.6, 37.1.
       Both units go through the same snap now. */
    const dial = speedoScale(130, 'mph');
    expect(dial.ticks.every((t) => Number.isInteger(t))).toBe(true);
    expect(dial.max).toBeGreaterThanOrEqual(130);
  });

  it('treats an unknown unit as mph rather than throwing', () => {
    expect(speedoScale(160, 'knots').max).toBe(160);
    expect(speedoScale(160, undefined).unit).toBe('mph');
  });
});
