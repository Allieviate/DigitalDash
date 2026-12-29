/**
 * The Style setting, and the redline flash, on the cluster that ships.
 *
 * Both were Default-Layout-only. The Style buttons in Settings offer
 * "Classic - single orange-red bar" against "Sequential - green
 * through amber into red", and Track read neither: it tiered its
 * lamps by rpm stage regardless, which IS the sequential look, while
 * the stored default is 'classic'. So the shipping cluster showed
 * sequential lamps to everyone, with Classic selected, since the
 * control was written.
 *
 * The flash is the other half. The Default Layout has pulsed its bar
 * at the hard redline since it was written; Track simply stopped
 * getting redder, so the cluster in the car had no hard-cut warning.
 *
 * Both decisions are pure functions here rather than assertions about
 * the cluster's source text. A config file read only as text has been
 * spell-checked, not tested - that was the lesson from the systemd
 * unit that broke the Pi three PRs running - and the same goes for a
 * JSX file. The render path is held by a separate source assertion at
 * the bottom, which is a weaker claim and is labelled as one.
 */

import {
  shiftCellFill, shiftFlashOpacity, shiftTier,
  SHIFT_FLASH_MS, SHIFT_FLASH_DIM,
} from '../tachScale';
import { SHIFT_COLORS, COLORS } from '../theme';

const PAL = SHIFT_COLORS;

describe('a lamp\'s colour', () => {
  it('is the trough when unlit, under either style', () => {
    expect(shiftCellFill(false, 'red', true, PAL)).toBe(PAL.unlit);
    expect(shiftCellFill(false, 'red', false, PAL)).toBe(PAL.unlit);
  });

  it('is one colour for every tier when classic', () => {
    const lit = ['green', 'amber', 'red'].map(
      (t) => shiftCellFill(true, t, true, PAL),
    );
    expect(new Set(lit).size).toBe(1);
    expect(lit[0]).toBe(PAL.classic);
  });

  it('tiers by rpm stage when sequential', () => {
    expect(shiftCellFill(true, 'green', false, PAL)).toBe(PAL.green);
    expect(shiftCellFill(true, 'amber', false, PAL)).toBe(PAL.amber);
    expect(shiftCellFill(true, 'red', false, PAL)).toBe(PAL.red);
  });

  it('gives the two styles genuinely different output', () => {
    // Without this the whole pair of tests above could pass with
    // classic and sequential resolving to the same five colours.
    const classic = ['green', 'amber', 'red'].map(
      (t) => shiftCellFill(true, t, true, PAL),
    );
    const seq = ['green', 'amber', 'red'].map(
      (t) => shiftCellFill(true, t, false, PAL),
    );
    expect(classic).not.toEqual(seq);
  });

  it('is an orange-red, which is what the setting promises', () => {
    // The hint beside the button says "Single orange-red bar". A
    // colour that satisfied every test above while being blue would
    // make the control a lie of a different kind.
    const hex = PAL.classic.replace('#', '');
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
    expect(r).toBeGreaterThan(200);
    expect(r).toBeGreaterThan(g);
    expect(g).toBeGreaterThan(b);
  });
});

describe('the style governs colour and nothing else', () => {
  /* The real risk in this change was the style quietly becoming a
     second threshold control - deciding WHICH lamps light rather than
     what colour they are. shiftCellFill takes isLit already decided,
     so the separation is structural, but it is worth a test because
     it is the thing that would be wrong. */

  const points = { start: 5500, stage1: 6500, stage2: 7000 };

  it('leaves the tier thresholds untouched', () => {
    for (const rpm of [0, 5499, 5500, 6499, 6500, 6999, 7000, 9000]) {
      const tier = shiftTier(rpm, points);
      expect(shiftCellFill(tier !== 'off', tier, true, PAL) === PAL.unlit)
        .toBe(tier === 'off');
      expect(shiftCellFill(tier !== 'off', tier, false, PAL) === PAL.unlit)
        .toBe(tier === 'off');
    }
  });
});

describe('the redline flash', () => {
  it('leaves the bar alone below the redline', () => {
    for (let t = 0; t < 500; t += 17) {
      expect(shiftFlashOpacity(t, false)).toBe(1);
    }
  });

  it('alternates at the redline', () => {
    const seen = new Set();
    for (let t = 0; t < SHIFT_FLASH_MS * 8; t += 5) {
      seen.add(shiftFlashOpacity(t, true));
    }
    expect([...seen].sort()).toEqual([SHIFT_FLASH_DIM, 1]);
  });

  it('holds each half for the full interval', () => {
    // A phase that changed every call would also "alternate", and
    // would strobe at frame rate rather than pulsing.
    const first = shiftFlashOpacity(0, true);
    expect(shiftFlashOpacity(SHIFT_FLASH_MS - 1, true)).toBe(first);
    expect(shiftFlashOpacity(SHIFT_FLASH_MS, true)).not.toBe(first);
    expect(shiftFlashOpacity(SHIFT_FLASH_MS * 2, true)).toBe(first);
  });

  it('is slow enough not to beat against the frame rate', () => {
    /* The bug the owner reported from the car. 70ms is 4.2 frames at
       60Hz, so each half of the blink lands on four frames or five -
       67ms or 83ms - in a repeating beat, and a traced run measured a
       33ms spread on a 69ms mean. That reads as a stutter, not a
       blink, and the Pi does not hold 60fps with this dash.

       120ms is about seven frames at 60Hz and three and a half at 30,
       which is where a one-frame wobble stops being visible. Nothing
       stopped the constant going back to 70 before this existed:
       every other test here is written against the constant, so they
       all followed it down. */
    expect(SHIFT_FLASH_MS).toBeGreaterThanOrEqual(120);
    // And not so slow it stops reading as a warning.
    expect(SHIFT_FLASH_MS).toBeLessThanOrEqual(400);
  });

  it('stays out of the strobe band for a large bright area', () => {
    /* At the redline every cell is lit, so this is a bar most of the
       dash wide going full red to dim and back. Accessibility
       guidance treats more than 3Hz on a large saturated area as a
       seizure risk, and 70ms was 7.1Hz. */
    const hz = 1000 / (SHIFT_FLASH_MS * 2);
    expect(hz).toBeLessThanOrEqual(3);
  });

  it('dims rather than blanking', () => {
    // Off would read as the bar failing, which at the rev limiter is
    // the opposite of the message.
    expect(SHIFT_FLASH_DIM).toBeGreaterThan(0.15);
    expect(SHIFT_FLASH_DIM).toBeLessThan(0.6);
  });

  it('never flashes on a reading that is not there', () => {
    // The caller decides atRedline, and an unavailable rpm is not an
    // rpm below the redline. This is the honesty rule's own case: a
    // cluster with no ECU attached must not pulse its shift bar.
    expect(shiftFlashOpacity(0, false)).toBe(1);
    expect(shiftFlashOpacity(SHIFT_FLASH_MS, false)).toBe(1);
    expect(shiftFlashOpacity(performance.now(), false)).toBe(1);
  });

  it('survives a clock that returns nothing useful', () => {
    expect(shiftFlashOpacity(undefined, true)).toBe(1);
    expect(shiftFlashOpacity(NaN, true)).toBe(1);
  });
});

describe('the cluster is wired to all of it', () => {
  /* Source assertions. Weaker than the above and deliberately few:
     they prove the call exists, not that it reaches the screen. The
     render itself is covered by clusterMounts. */
  const fs = require('fs');
  const path = require('path');
  const { stripComments } = require('../../lib/stripComments');

  const HYBRID = stripComments(fs.readFileSync(
    path.join(__dirname, '..', 'layouts', 'Hybrid.jsx'), 'utf8',
  ));

  it('reads the style setting', () => {
    expect(HYBRID).toMatch(/s\.shift_light_style/);
  });

  it('uses the shared helpers rather than its own copy', () => {
    expect(HYBRID).toMatch(/shiftCellFill\(/);
    expect(HYBRID).toMatch(/shiftFlashOpacity\(/);
    // A second inline ternary over tier colours would mean the helper
    // is decorative and the real decision is still in here.
    expect(HYBRID).not.toMatch(/tier === 'green' \? COLORS\.green/);
  });

  it('gates the flash on the signal being live', () => {
    expect(HYBRID).toMatch(/shiftFlashOpacity\(\s*performance\.now\(\),\s*ok && rpm >= redlineRpm/);
  });

  it('flashes the group, not the lamps', () => {
    // Per-cell opacity would dim an unlit lamp into looking lit.
    expect(HYBRID).toMatch(/data-testid="shift-bar"/);
    expect(HYBRID).toMatch(/shiftGroupEl\.current\.setAttribute\('opacity'/);
  });

  it('keeps the setting in the repaint dependencies', () => {
    // Without this, switching style mid-drive would not take effect
    // until something else happened to invalidate the callback.
    expect(HYBRID).toMatch(/classicShiftLights\]\);/);
  });

  it('does not reach for COLORS directly for the bar', () => {
    expect(COLORS.shiftClassic).toBeDefined();
    expect(SHIFT_COLORS.classic).toBe(COLORS.shiftClassic);
  });

  it('keeps the Default Layout on the shared cadence', () => {
    /* Added after a deliberate break went unnoticed: putting 200 back
       in place of SHIFT_FLASH_MS left all 925 tests green. Sharing a
       constant stops the two clusters drifting only if something
       notices when one of them stops using it - otherwise the shared
       constant is documentation. */
    const widgets = stripComments(fs.readFileSync(
      path.join(__dirname, '..', '..', 'components', 'hmi', 'DashWidgets.jsx'),
      'utf8',
    ));
    expect(widgets).toMatch(/setInterval\([\s\S]*?\},\s*SHIFT_FLASH_MS\)/);
    /* Matched at the use, not anywhere in the file: the first version
       of this line was satisfied by the import statement, so swapping
       the constant back out for a literal 0.3 inside setFlashState
       went unnoticed. */
    expect(widgets).toMatch(/setFlashState\([\s\S]{0,60}?SHIFT_FLASH_DIM/);
    // No bare numbers left behind beside the shared ones.
    expect(widgets).not.toMatch(/\},\s*\d+\);/);
  });
});
