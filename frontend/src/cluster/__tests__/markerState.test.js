/*
 * What the edge gauge markers mean.
 *
 * The rule these all serve: "cold" is a claim about the engine, and
 * an absent sensor is not entitled to make it. A blue marker on a car
 * whose coolant sensor has dropped out would be telling the driver
 * something nobody knows - the same failure as a gauge resting at
 * zero because there is no reading, which is the thing this project
 * keeps coming back to. Grey is the honest answer to a question
 * nobody can answer.
 */
import fs from 'fs';
import path from 'path';
import {
  COOLANT_WARN_C, COOLANT_COLD_C, COOLANT_WARM_C,
  LOW_FUEL_FRAC, FUEL_WARNING_FRAC,
  coolantGaugeFrac, coolantMarkerState, coolantColdness,
  fuelMarkerState, mixHex, coolantMarkerColor, fuelMarkerColor,
} from '../markerState';

const PALETTE = { idle: '#5a5a68', cold: '#4aa8ff', hot: '#ff2a1a', low: '#F59E0B' };

describe('the overheat threshold', () => {
  /*
   * The number that actually raises the telltale lives in the Python.
   * If the two drift, the gauge reddens at one temperature and the
   * lamp lights at another, and the dash contradicts itself about a
   * single fact. That is worth a test that reaches across languages.
   */
  it('is the same number the backend raises high_coolant at', () => {
    const src = fs.readFileSync(
      path.resolve(__dirname, '../../../../backend/signals.py'), 'utf8',
    );
    const m = src.match(/^COOLANT_WARN_C\s*=\s*([0-9.]+)/m);
    expect(m).toBeTruthy();
    expect(Number(m[1])).toBe(COOLANT_WARN_C);
  });
});

describe('the fuel thresholds', () => {
  /*
   * There were three numbers for two facts: the edge gauge lit its
   * danger marks below 0.15, the info gauge went amber below 0.30 and
   * red below 0.20. They are one source now, unified upward - nothing
   * warns later than it used to, and the pump lights a little sooner.
   *
   * The source scan is the part that lasts. Agreeing today is easy;
   * what matters is that writing the number back into a component
   * fails rather than quietly reintroducing the split.
   */
  it('warns before it alarms', () => {
    expect(FUEL_WARNING_FRAC).toBeGreaterThan(LOW_FUEL_FRAC);
  });

  it('never moved a warning later than it already was', () => {
    // The info gauge's tiers before unification.
    expect(LOW_FUEL_FRAC).toBeGreaterThanOrEqual(0.2);
    expect(FUEL_WARNING_FRAC).toBeGreaterThanOrEqual(0.3);
  });

  it('is the only place the numbers are written', () => {
    const files = [
      '../../components/hmi/InfoGauges.jsx',
      '../chrome.jsx',
    ];
    files.forEach((rel) => {
      const src = fs.readFileSync(path.resolve(__dirname, rel), 'utf8');
      const bare = src.match(/fuel\w*\s*[<>]=?\s*0?\.\d+/gi) || [];
      expect(bare).toEqual([]);
    });
  });
});

describe('coolantMarkerState', () => {
  it('is hot at the warn point and above', () => {
    expect(coolantMarkerState(COOLANT_WARN_C, true)).toBe('hot');
    expect(coolantMarkerState(COOLANT_WARN_C + 15, true)).toBe('hot');
  });

  it('is ok below it, however hot that still feels', () => {
    expect(coolantMarkerState(COOLANT_WARN_C - 0.1, true)).toBe('ok');
    expect(coolantMarkerState(90, true)).toBe('ok');
    expect(coolantMarkerState(-20, true)).toBe('ok');
  });

  it('is unknown with no reading, and never hot', () => {
    expect(coolantMarkerState(120, false)).toBe('unknown');
    expect(coolantMarkerState(NaN, true)).toBe('unknown');
    expect(coolantMarkerState(undefined, true)).toBe('unknown');
    expect(coolantMarkerState(null, true)).toBe('unknown');
  });
});

describe('coolantColdness', () => {
  it('is fully cold at the cold mark and below', () => {
    expect(coolantColdness(COOLANT_COLD_C, true)).toBe(1);
    expect(coolantColdness(0, true)).toBe(1);
    expect(coolantColdness(-30, true)).toBe(1);
  });

  it('is gone by operating temperature', () => {
    expect(coolantColdness(COOLANT_WARM_C, true)).toBe(0);
    expect(coolantColdness(95, true)).toBe(0);
  });

  it('fades across the band rather than switching', () => {
    const mid = (COOLANT_COLD_C + COOLANT_WARM_C) / 2;
    expect(coolantColdness(mid, true)).toBeCloseTo(0.5, 6);
    // and it only ever decreases as the engine warms
    let last = Infinity;
    for (let c = COOLANT_COLD_C; c <= COOLANT_WARM_C; c += 1) {
      const v = coolantColdness(c, true);
      expect(v).toBeLessThanOrEqual(last);
      last = v;
    }
  });

  it('is zero with no reading, so unknown never looks cold', () => {
    expect(coolantColdness(20, false)).toBe(0);
    expect(coolantColdness(NaN, true)).toBe(0);
    expect(coolantColdness(undefined, true)).toBe(0);
  });
});

describe('coolantGaugeFrac', () => {
  it('clamps to the scale', () => {
    expect(coolantGaugeFrac(-50, true)).toBe(0);
    expect(coolantGaugeFrac(500, true)).toBe(1);
  });

  it('puts the middle of the scale in the middle', () => {
    expect(coolantGaugeFrac(80, true)).toBeCloseTo(0.5, 6);
  });

  it('is NaN with no reading, not zero', () => {
    // Zero would park the needle at cold, which is a reading.
    expect(Number.isNaN(coolantGaugeFrac(90, false))).toBe(true);
    expect(Number.isNaN(coolantGaugeFrac(NaN, true))).toBe(true);
  });
});

describe('fuelMarkerState', () => {
  it('is low below the mark and ok at it', () => {
    expect(fuelMarkerState(LOW_FUEL_FRAC - 0.01, true)).toBe('low');
    expect(fuelMarkerState(0, true)).toBe('low');
    expect(fuelMarkerState(LOW_FUEL_FRAC, true)).toBe('ok');
    expect(fuelMarkerState(1, true)).toBe('ok');
  });

  it('is unknown with no sender, and never low', () => {
    // There is no fuel sender wired yet, so this is the live case.
    expect(fuelMarkerState(0, false)).toBe('unknown');
    expect(fuelMarkerState(NaN, true)).toBe('unknown');
  });
});

describe('mixHex', () => {
  it('returns the ends exactly', () => {
    expect(mixHex('#000000', '#ffffff', 0)).toBe('#000000');
    expect(mixHex('#000000', '#ffffff', 1)).toBe('#ffffff');
  });

  it('meets in the middle', () => {
    expect(mixHex('#000000', '#ffffff', 0.5)).toBe('#808080');
  });

  it('clamps out-of-range and non-numeric t', () => {
    expect(mixHex('#000000', '#ffffff', -3)).toBe('#000000');
    expect(mixHex('#000000', '#ffffff', 9)).toBe('#ffffff');
    expect(mixHex('#000000', '#ffffff', NaN)).toBe('#000000');
  });

  it('understands three-digit hex', () => {
    expect(mixHex('#000', '#fff', 1)).toBe('#ffffff');
  });

  it('falls back rather than throwing on nonsense', () => {
    expect(() => mixHex('not a colour', '#fff', 0.5)).not.toThrow();
    expect(mixHex('not a colour', '#fff', 0.9)).toBe('#fff');
  });
});

describe('coolantMarkerColor', () => {
  it('is blue when cold', () => {
    expect(coolantMarkerColor(10, true, PALETTE)).toBe(PALETTE.cold);
  });

  it('is the resting grey at operating temperature', () => {
    expect(coolantMarkerColor(90, true, PALETTE)).toBe(PALETTE.idle);
  });

  it('is red once the telltale is up', () => {
    expect(coolantMarkerColor(COOLANT_WARN_C, true, PALETTE)).toBe(PALETTE.hot);
  });

  it('is grey when there is no reading, not blue', () => {
    expect(coolantMarkerColor(NaN, true, PALETTE)).toBe(PALETTE.idle);
    expect(coolantMarkerColor(10, false, PALETTE)).toBe(PALETTE.idle);
  });

  it('walks between grey and blue rather than jumping', () => {
    const seen = [40, 50, 60, 70, 80, 90].map(
      (c) => coolantMarkerColor(c, true, PALETTE),
    );
    expect(new Set(seen).size).toBeGreaterThan(3);
    expect(seen[0]).toBe(PALETTE.cold);
    expect(seen[seen.length - 1]).toBe(PALETTE.idle);
  });
});

describe('fuelMarkerColor', () => {
  it('lights when low and rests otherwise', () => {
    expect(fuelMarkerColor(0.05, true, PALETTE)).toBe(PALETTE.low);
    expect(fuelMarkerColor(0.8, true, PALETTE)).toBe(PALETTE.idle);
  });

  it('rests when there is no sender', () => {
    expect(fuelMarkerColor(0, false, PALETTE)).toBe(PALETTE.idle);
  });
});
