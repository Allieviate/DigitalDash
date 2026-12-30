/**
 * The coolant caution band, on both clusters.
 *
 * #231 added an amber sliver before the red and only the Default
 * Layout got it: that cluster's round gauge works out its own
 * warning state, while Track's edge marker asks coolantMarkerColor,
 * which knew only hot and cold. Track went straight from normal to
 * red at 110, exactly as the Default Layout had before #231.
 *
 * The owner, twice: "make sure that the things that we're fixing, in
 * regards to the things that are staying across layouts, are
 * actually being fixed across layouts."
 *
 * A coolant threshold is not a layout choice. Where the needle sits
 * and what the dial looks like are; when the engine is getting too
 * hot is the same fact on any screen.
 */
import {
  coolantMarkerColor, COOLANT_CAUTION_C, COOLANT_WARN_C,
} from '../markerState';

const PALETTE = {
  idle: '#6e6e7a', cold: '#5BA4D4', hot: '#EF4444',
  low: '#F59E0B', caution: '#F59E0B',
};

describe('the shared marker colour has the caution band', () => {
  it('is not caution below the threshold', () => {
    const c = coolantMarkerColor(COOLANT_CAUTION_C - 1, true, PALETTE);
    expect(c).not.toBe(PALETTE.caution);
    expect(c).not.toBe(PALETTE.hot);
  });

  it('turns caution at the threshold', () => {
    expect(coolantMarkerColor(COOLANT_CAUTION_C, true, PALETTE))
      .toBe(PALETTE.caution);
  });

  it('is still caution one degree below the overheat point', () => {
    expect(coolantMarkerColor(COOLANT_WARN_C - 1, true, PALETTE))
      .toBe(PALETTE.caution);
  });

  it('goes to hot at the overheat point, not caution', () => {
    expect(coolantMarkerColor(COOLANT_WARN_C, true, PALETTE))
      .toBe(PALETTE.hot);
  });

  /* The honesty rule outranks the band: nothing reporting means no
     colour claim at all, caution included. */
  it('claims nothing when there is no reading', () => {
    const c = coolantMarkerColor(120, false, PALETTE);
    expect(c).not.toBe(PALETTE.caution);
    expect(c).not.toBe(PALETTE.hot);
  });

  it('claims nothing for a value that is not a number', () => {
    expect(coolantMarkerColor(undefined, true, PALETTE)).not.toBe(PALETTE.caution);
  });

  /* Falls back rather than returning undefined, because a palette
     without `caution` would otherwise paint the marker with nothing
     and leave it invisible at the one temperature it matters. */
  it('falls back to the low colour if a palette lacks caution', () => {
    const { caution, ...without } = PALETTE;
    expect(coolantMarkerColor(COOLANT_CAUTION_C, true, without)).toBe(PALETTE.low);
  });
});

describe('both clusters read it', () => {
  const fs = require('fs');
  const path = require('path');
  const read = (...p) => fs.readFileSync(path.join(__dirname, '..', '..', ...p), 'utf8');

  it("Track's edge marker takes its colour from the shared function", () => {
    expect(read('cluster', 'chrome.jsx')).toMatch(/coolantMarkerColor\(/);
  });

  it("Track's palette supplies a caution colour for it to use", () => {
    expect(read('cluster', 'chrome.jsx')).toMatch(/caution: COLORS\.amber/);
  });

  it("the Default Layout's gauge uses the same threshold constant", () => {
    expect(read('components', 'hmi', 'InfoGauges.jsx'))
      .toMatch(/coolantTemp >= COOLANT_CAUTION_C/);
  });
});
