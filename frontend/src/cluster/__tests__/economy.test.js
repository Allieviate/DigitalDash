/**
 * The economy rail fades rather than snaps.
 *
 * It was a boolean: green below a load of 150000, rim above. So the
 * rail flicked between two colours as load wandered across the line,
 * and told you nothing about how close you were to crossing it.
 *
 * The claim it makes is unchanged - rpm x MAP is proportional to mass
 * airflow, and in closed loop that is proportional to fuel flow - but
 * a fade carries more of it.
 */
import fs from 'fs';
import path from 'path';
import {
  economyMix, isEconomical, ECO_LOAD_MAX, ECO_FULL_LOAD,
} from '../geometry';
import { mixHex } from '../markerState';
import { COLORS } from '../theme';

describe('economyMix', () => {
  it('is fully green at light load', () => {
    expect(economyMix(800, 30)).toBe(1);        // idle, 24000
    expect(economyMix(1500, 40)).toBe(1);       // 60000
  });

  it('is not green at or past the threshold', () => {
    expect(economyMix(3000, 50)).toBe(0);       // exactly 150000
    expect(economyMix(5000, 90)).toBe(0);       // well past
  });

  it('fades across the band rather than snapping', () => {
    /* The point of the change. Three loads inside the band must give
     * three different values, strictly decreasing. */
    const low = economyMix(2000, 50);           // 100000
    const mid = economyMix(2400, 50);           // 120000
    const high = economyMix(2800, 50);          // 140000
    expect(low).toBeGreaterThan(mid);
    expect(mid).toBeGreaterThan(high);
    for (const v of [low, mid, high]) {
      expect(v).toBeGreaterThan(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('is continuous at both ends of the band', () => {
    // No step at the joins, or the fade would still visibly snap.
    const eps = 1;
    expect(economyMix(1, ECO_FULL_LOAD - eps)).toBeCloseTo(1, 4);
    expect(economyMix(1, ECO_FULL_LOAD + eps)).toBeCloseTo(1, 3);
    expect(economyMix(1, ECO_LOAD_MAX - eps)).toBeCloseTo(0, 3);
    expect(economyMix(1, ECO_LOAD_MAX + eps)).toBe(0);
  });

  it('sits at half way through the band', () => {
    const middle = (ECO_FULL_LOAD + ECO_LOAD_MAX) / 2;
    expect(economyMix(1, middle)).toBeCloseTo(0.5, 6);
  });

  it('returns 0 for a missing reading, never a green default', () => {
    /* The rail is a claim. With no rpm or no MAP the honest answer is
     * the unlit colour, and 0 is what mixes to it. */
    for (const [rpm, map] of [
      [undefined, 50], [800, undefined], [NaN, 50], [800, NaN],
      [null, null], [undefined, undefined],
    ]) {
      expect(economyMix(rpm, map)).toBe(0);
    }
  });

  it('agrees with the old boolean at the extremes', () => {
    // The threshold has not moved; only what happens near it.
    expect(economyMix(800, 30) > 0).toBe(isEconomical(800, 30));
    expect(economyMix(5000, 90) > 0).toBe(isEconomical(5000, 90));
  });

  it('keeps the band below the threshold, not straddling it', () => {
    expect(ECO_FULL_LOAD).toBeLessThan(ECO_LOAD_MAX);
    expect(ECO_FULL_LOAD).toBeGreaterThan(0);
  });
});

describe('what the rail is painted', () => {
  const src = fs.readFileSync(
    path.join(__dirname, '..', 'layouts', 'Hybrid.jsx'), 'utf8',
  );

  it('mixes between rim and green rather than choosing one', () => {
    expect(src).toMatch(/mixHex\(COLORS\.rim, COLORS\.green, stepped\)/);
  });

  it('no longer asks the boolean', () => {
    expect(src).not.toMatch(/isEconomical/);
  });

  it('quantises before mixing, so the attribute is not rewritten every frame', () => {
    // Load is noisy. Without this the stroke would change on almost
    // every frame for a difference no one can see, and the
    // 'only write when it changed' guard below it would be dead.
    expect(src).toMatch(/Math\.round\(mix \* 32\) \/ 32/);
  });

  it('still writes only when the value actually changed', () => {
    expect(src).toMatch(/getAttribute\('stroke'\) !== want/);
  });

  it('falls to the unlit colour when either reading is missing', () => {
    expect(src).toMatch(/ok && mapOk \? economyMix\(rpm, map\) : 0/);
  });
});

describe('the colours it actually produces', () => {
  const at = (load) => mixHex(COLORS.rim, COLORS.green, economyMix(1, load));

  it('reaches the real endpoint colours', () => {
    expect(at(ECO_FULL_LOAD)).toBe(COLORS.green);
    expect(at(ECO_LOAD_MAX)).toBe(COLORS.rim);
  });

  it('produces distinct steps through the band, with no banding jump', () => {
    /* 32 steps across this pair of colours is about 5 units per step
     * in the widest channel, which is below what reads as a band on a
     * thin line. Checked as a property rather than asserted by eye. */
    const seen = [];
    for (let i = 0; i <= 32; i += 1) {
      const load = ECO_FULL_LOAD + ((ECO_LOAD_MAX - ECO_FULL_LOAD) * i) / 32;
      seen.push(mixHex(COLORS.rim, COLORS.green, Math.round(economyMix(1, load) * 32) / 32));
    }
    expect(new Set(seen).size).toBeGreaterThan(20);

    const red = (hex) => parseInt(hex.slice(1, 3), 16);
    let worst = 0;
    for (let i = 1; i < seen.length; i += 1) {
      worst = Math.max(worst, Math.abs(red(seen[i]) - red(seen[i - 1])));
    }
    expect(worst).toBeLessThanOrEqual(8);
  });
});
