/**
 * Chromium's own zoom, off; and a bound on how far a widget scales.
 *
 * The owner, after a dash that came up with everything crowding
 * everything else: "any of the basic features for Chromium, such as
 * scaling... should be patched up... definitely the zooming
 * feature." And on what must NOT be broken: "I wouldn't say dragging
 * things because in order to drag things in the edit feature, you
 * kind of need that feature. But and to scroll through the
 * settings."
 *
 * So pinch-zoom and double-tap zoom go; panning, scrolling and
 * dragging stay.
 */

import fs from 'fs';
import path from 'path';

const HERE = __dirname;
const HTML = () => fs.readFileSync(
  path.join(HERE, '..', '..', '..', '..', 'public', 'index.html'), 'utf8',
);
const CSS = () => fs.readFileSync(
  path.join(HERE, '..', '..', '..', 'index.css'), 'utf8',
);
const APP = () => fs.readFileSync(
  path.join(HERE, '..', '..', '..', 'App.js'), 'utf8',
);
const WIDGET = () => fs.readFileSync(
  path.join(HERE, '..', 'EditableWidget.jsx'), 'utf8',
);

describe('the browser cannot zoom the dash', () => {
  test('the viewport pins the scale', () => {
    const meta = HTML().match(/<meta\s+name="viewport"[\s\S]*?\/>/)[0];
    expect(meta).toMatch(/user-scalable=no/);
    expect(meta).toMatch(/maximum-scale=1/);
    expect(meta).toMatch(/minimum-scale=1/);
  });

  test('and the CSS says so too', () => {
    /* Chromium has shipped releases that honour the CSS and ignore
       the meta, so both are set rather than one trusted. */
    expect(CSS()).toMatch(/html, body, #root \{\s*touch-action: pan-x pan-y;/);
  });

  test('panning and scrolling are left alone', () => {
    /* `none` would have killed scrolling a settings list and
       dragging in edit mode, which is exactly what must not break. */
    expect(CSS()).not.toMatch(/html, body, #root \{\s*touch-action: none/);
  });

  test('ctrl with the wheel is blocked as well', () => {
    /* The bench is a desktop. The meta and touch-action cover touch
       and neither closes this one. */
    const src = APP();
    expect(src).toMatch(/if \(e\.ctrlKey\) e\.preventDefault\(\)/);
    expect(src).toMatch(/'wheel', stopZoom, \{ passive: false \}/);
  });

  test('the wheel listener can actually cancel', () => {
    /* A passive listener cannot preventDefault, which would make the
       whole thing decorative. */
    expect(APP()).not.toMatch(/'wheel'[^)]*passive: true/);
  });

  test('trackpad pinch is covered too', () => {
    /* Matching the word is not enough: the cleanup line names the
       same events, so removing the listener left the bare name in
       the file and this passed. Match the construct - the add - the
       way this project has had to learn twice already. */
    const src = APP();
    for (const ev of ['gesturestart', 'gesturechange']) {
      expect(src).toMatch(new RegExp(`addEventListener\\('${ev}'`));
    }
  });

  test('the listeners are cleaned up', () => {
    const src = APP();
    for (const ev of ['wheel', 'gesturestart', 'gesturechange']) {
      expect(src).toMatch(new RegExp(`removeEventListener\\('${ev}'`));
    }
  });
});

describe('a widget cannot be scaled into a demolition', () => {
  test('the range is a nudge, not a redesign', () => {
    const src = WIDGET();
    const min = Number(src.match(/const SCALE_MIN = ([\d.]+);/)[1]);
    const max = Number(src.match(/const SCALE_MAX = ([\d.]+);/)[1]);
    /* It was 0.3 to 3. A 560px dial at 3x is 1680px on a 720px
       panel. */
    expect(max).toBeLessThanOrEqual(1.5);
    expect(min).toBeGreaterThanOrEqual(0.5);
    expect(max).toBeGreaterThan(1);
    expect(min).toBeLessThan(1);
  });

  test('the clamp reads the constants, not literals', () => {
    expect(WIDGET()).toMatch(
      /Math\.max\(SCALE_MIN, Math\.min\(SCALE_MAX, origScale \* ratio\)\)/,
    );
    expect(WIDGET()).not.toMatch(/Math\.min\(3,/);
  });

  test('dragging is untouched', () => {
    /* Explicitly asked for: edit mode needs it. */
    const src = WIDGET();
    expect(src).toMatch(/const startDrag/);
    expect(src).toMatch(/onUpdate\(id, \{ x: snap\(rawX, gridSize\), y: snap\(rawY, gridSize\) \}\)/);
  });
});
