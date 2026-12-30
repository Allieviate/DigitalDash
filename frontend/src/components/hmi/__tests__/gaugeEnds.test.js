/*
 * Both ends of a side gauge can mean something.
 *
 * Until now a gauge declared one `dangerEnd` and that was the only
 * end that could be coloured. Two gauges stopped fitting that at
 * once:
 *
 *   coolant - blue when cold AND red when hot, and cold is not a
 *             danger at all
 *   battery - red at BOTH ends, because a flat alternator and a
 *             failed regulator are different faults at opposite ends
 *             of the same dial
 *
 * The owner's words for each: "still go with the cold side being
 * blue, and then the hot side being red. How they do on the track
 * side", and "if it's overcharge issue, go into the last two dashes
 * and make it red."
 *
 * And explicitly NOT green in the healthy range: "when it's in the
 * green range, it turns back to white. Instead of green because that
 * looks weird." He is right - a gauge that colours its normal state
 * has no resting appearance, and the eye stops reading colour as
 * meaning anything.
 *
 * Verified in Chromium against the backend's own fault injection
 * (POST /api/sim/inject), not by editing defaults - the simulator
 * GENERATES coolant and volts, so a changed default in signals.py is
 * simply ignored. A first attempt did exactly that and read the
 * unchanged values back as a failure of the code.
 */

import {
  coolantColdness, coolantMarkerState, mixHex,
  COOLANT_COLD_C, COOLANT_WARM_C, COOLANT_WARN_C,
  COOLANT_GAUGE_MIN_C, COOLANT_GAUGE_MAX_C,
} from '../../../cluster/markerState';

/* IMPORTED, not restated.
 *
 * The first version of this file declared its own copies of these
 * with a comment claiming "so a change there fails here" - which was
 * exactly backwards. Nothing linked them, so every arithmetic test
 * below was a statement about six numbers in this file and could not
 * fail on any change to the gauge. Break tests that put the scale
 * back to 0-15, called 14V an overcharge and called a healthy
 * resting battery flat all passed clean.
 *
 * That is this project's own tautology lesson in a new costume, and
 * it was caught the way the others were: by breaking the source on
 * purpose and seeing green. */
import {
  BATTERY_GAUGE_MIN_V, BATTERY_GAUGE_MAX_V, BATTERY_OVERCHARGE_V,
  BATTERY_LOW_V, COLD_IDLE, COLD_BLUE,
} from '../InfoGauges';

/* The marks at either end are the outer 18%, which on a 13-mark dial
   is three marks each side. */
const END_FRAC = 0.18;

describe('coolant takes Track\'s rule, not a second one', () => {
  it('is fully cold below the cold point', () => {
    expect(coolantColdness(COOLANT_COLD_C - 10, true)).toBe(1);
  });

  it('is not cold at all once warm', () => {
    expect(coolantColdness(COOLANT_WARM_C + 1, true)).toBe(0);
  });

  /* Fading, not snapping. markerState refuses to make 'cold' a state
     for this reason: cold is a matter of degree, and a threshold
     would invite a second copy of that threshold. */
  it('fades between the two', () => {
    const mid = coolantColdness((COOLANT_COLD_C + COOLANT_WARM_C) / 2, true);
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(1);
  });

  /* Blue is a claim that the engine is cold. Not knowing is not that
     claim. */
  it('is never cold with no reading', () => {
    expect(coolantColdness(NaN, true)).toBe(0);
    expect(coolantColdness(20, false)).toBe(0);
  });

  it('gives a real blue at full coldness and grey at none', () => {
    expect(mixHex(COLD_IDLE, COLD_BLUE, 1).toLowerCase()).toBe(COLD_BLUE.toLowerCase());
    expect(mixHex(COLD_IDLE, COLD_BLUE, 0).toLowerCase()).toBe(COLD_IDLE.toLowerCase());
  });

  /* The two ends of the fade have to be telling apart on a dash at
     arm's length. The test above passes whatever COLD_BLUE is -
     including COLD_IDLE itself, which a break test proved - because
     mixing a colour with itself returns it. */
  it('is a different colour from the idle grey', () => {
    expect(COLD_BLUE.toLowerCase()).not.toBe(COLD_IDLE.toLowerCase());
  });

  it('is actually blue, not merely different', () => {
    const chan = (hex) => {
      const h = hex.replace('#', '');
      return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
    };
    const [r, g, b] = chan(COLD_BLUE);
    expect(b).toBeGreaterThan(r + 40);
    expect(b).toBeGreaterThan(g + 20);
  });

  it('still goes hot at the lamp\'s own threshold', () => {
    expect(coolantMarkerState(COOLANT_WARN_C, true)).toBe('hot');
    expect(coolantMarkerState(COOLANT_WARN_C - 1, true)).toBe('ok');
  });

  /* Both ends have to be ON the dial, or they colour marks the
     needle can never reach. */
  it('puts both the cold point and the hot point on the scale', () => {
    for (const c of [COOLANT_COLD_C, COOLANT_WARN_C]) {
      expect(c).toBeGreaterThan(COOLANT_GAUGE_MIN_C);
      expect(c).toBeLessThan(COOLANT_GAUGE_MAX_C);
    }
  });
});

describe('the battery scale is a scale the needle uses', () => {
  const frac = (v) => (v - BATTERY_GAUGE_MIN_V)
    / (BATTERY_GAUGE_MAX_V - BATTERY_GAUGE_MIN_V);

  /* The old 0-15 scale put the low danger marks at 0 to 2.7V, which
     a 12V system never visits - they lit on a real fault while
     pointing at a stretch of dial the needle cannot reach. */
  it('puts the low marks where a flat battery actually reads', () => {
    expect(frac(BATTERY_LOW_V)).toBeLessThan(0.5);
    expect(frac(BATTERY_LOW_V)).toBeGreaterThan(0);
  });

  /* "The last two dashes" has to mean overcharge, not normal
     running. On 0-15 the outer 18% began at 12.3V, which is a
     perfectly healthy resting battery. */
  it('puts overcharge in the top marks', () => {
    expect(frac(BATTERY_OVERCHARGE_V)).toBeGreaterThan(1 - END_FRAC);
  });

  /* Normal charging is 13.5 to 14.7 on a healthy alternator. It must
     not read as pegged, and must not fall in either end group. */
  it('leaves normal charging in the plain middle of the dial', () => {
    for (const v of [13.5, 14.2, 14.7]) {
      expect(frac(v)).toBeGreaterThan(END_FRAC);
      expect(frac(v)).toBeLessThan(1 - END_FRAC);
    }
  });

  it('does not call a healthy alternator an overcharge', () => {
    expect(BATTERY_OVERCHARGE_V).toBeGreaterThan(14.7);
  });

  it('does not call a healthy resting battery flat', () => {
    expect(BATTERY_LOW_V).toBeLessThan(12.4);
  });

  it('spans the range a 12V system can reach, and not much more', () => {
    expect(BATTERY_GAUGE_MIN_V).toBeGreaterThanOrEqual(8);
    expect(BATTERY_GAUGE_MAX_V).toBeLessThanOrEqual(18);
    expect(BATTERY_GAUGE_MAX_V - BATTERY_GAUGE_MIN_V).toBeLessThanOrEqual(8);
  });
});

/*
 * What is drawn, read off the source.
 *
 * jsdom gives no layout and these are SVG stroke attributes computed
 * per mark, so the rendered check was a Chromium run against injected
 * values - which returned, for a 42C engine and 15.4V:
 *
 *   coolant  #5ba4d4 x3 at the cold end, dim red at the hot
 *   battery  dim red x3 at the low end, #EF4444 x3 at the high
 */
describe('the mechanism exists in the component', () => {
  const fs = require('fs');
  const path = require('path');
  const code = fs.readFileSync(path.join(__dirname, '..', 'InfoGauges.jsx'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');

  it('left real code behind after stripping comments', () => {
    expect(code).toContain('const InfoGauge');
  });

  it('colours the far end as well as the danger end', () => {
    expect(code).toMatch(/const atOtherEnd\s*=/);
    expect(code).toMatch(/atOtherEnd && endColor/);
  });

  it('mirrors the two ends on the same threshold', () => {
    const danger = code.match(/const atDangerEnd = [^;]+;/)[0];
    const other = code.match(/const atOtherEnd = [^;]+;/)[0];
    for (const n of ['0.82', '0.18']) {
      expect(danger).toContain(n);
      expect(other).toContain(n);
    }
  });

  it('leaves a gauge that passes no endColor exactly as it was', () => {
    expect(code).toMatch(/endColor = null/);
  });

  it('paints no green anywhere in the healthy range', () => {
    expect(code).not.toMatch(/#22C55E|#4ADE80|green/i);
  });
});
