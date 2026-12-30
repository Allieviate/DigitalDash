/**
 * A full-bleed wrapper must not swallow the clicks under it.
 *
 * The owner reported from the car that two gauges would not move in
 * edit mode - "it was the coolant and the fuel gauge" - while the
 * others moved fine. Nothing was wrong with those two gauges. The
 * top centre stack (shift lights, speed, gear) is left-0 right-0 so
 * its contents centre on the panel, which makes it a 1920x257 box
 * even though what you can see is a narrow column up the middle.
 * With z-20 that invisible box covered the whole top quarter of the
 * panel at every x, and every drag that started under it landed on
 * the box instead. Coolant and fuel are the top gauge of each side
 * column and live above y=257; oil and battery sit below it and
 * dragged fine, which is exactly what made it look like a problem
 * with two particular gauges.
 *
 * The rule, which is what these tests hold: an absolutely positioned
 * container that spans the panel AND is stacked above its siblings
 * is pointer-events-none, and its children turn events back on.
 * Stacking is the part that matters - a full-bleed box with no
 * z-index sits under the content and harms nobody, which is why the
 * gauge row itself is not caught by this.
 */

import fs from 'fs';
import path from 'path';

/* src/components/hmi/__tests__ -> src */
const SRC = path.join(__dirname, '..', '..', '..');

const jsxFiles = (dir) => fs.readdirSync(dir, { withFileTypes: true })
  .flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === '__tests__' ? [] : jsxFiles(full);
    return e.name.endsWith('.jsx') ? [full] : [];
  });

/* Deliberate full-screen surfaces, which are a different thing from
   a wrapper that only exists to position its children. Each one
   named here is a decision somebody made on purpose; a new entry
   should have to be argued for rather than appearing by accident. */
/* Empty since BulbCheckSequence.jsx was deleted - it was the only
   entry, and it was a full-screen surface because it was a whole
   startup screen. The bulb check lives inside BootSequence's sweep
   phase now, which is already inside that file's own overlay, so it
   adds no new full-bleed container.

   An empty list is a real state, not a broken one, but it makes the
   "still earning its place" test below vacuous - a loop over nothing
   asserts nothing. The canary beneath it covers that. */
const DELIBERATE_OVERLAYS = [];

const offenders = () => {
  const found = [];
  for (const f of jsxFiles(SRC)) {
    const text = fs.readFileSync(f, 'utf8');
    for (const [, cls] of text.matchAll(/className="([^"]*absolute[^"]*)"/g)) {
      const fullBleed = cls.includes('inset-0')
        || (cls.includes('left-0') && cls.includes('right-0'));
      const stacked = /\bz-\d+\b/.test(cls);
      if (fullBleed && stacked && !cls.includes('pointer-events-none')) {
        found.push({ file: path.basename(f), cls });
      }
    }
  }
  return found;
};

describe('full-bleed stacked containers let clicks through', () => {
  test('the only ones that capture events are deliberate overlays', () => {
    const unexpected = offenders()
      .filter((o) => !DELIBERATE_OVERLAYS.includes(o.file));
    expect(unexpected.map((o) => `${o.file}: ${o.cls}`)).toEqual([]);
  });

  test('the allow-list is still earning its place', () => {
    /* If a named overlay stops being full-bleed and stacked, the
       entry is dead and should go, rather than quietly excusing
       some future container of the same name. */
    const files = offenders().map((o) => o.file);
    for (const named of DELIBERATE_OVERLAYS) {
      expect(files).toContain(named);
    }
  });

  test('the sweep is actually reading files', () => {
    /* With the allow-list empty, the two tests above both pass on an
       empty result - one compares [] to [], the other loops over
       nothing. Neither would notice if jsxFiles silently returned
       nothing at all, which is the shape of failure this whole file
       exists to catch elsewhere. */
    const seen = jsxFiles(SRC).map((f) => path.basename(f));
    expect(seen.length).toBeGreaterThan(20);
    expect(seen).toContain('Dashboard.jsx');
    expect(seen).toContain('BootSequence.jsx');
  });
});

describe('the top centre stack', () => {
  const dash = () => fs.readFileSync(
    path.join(__dirname, '..', 'Dashboard.jsx'), 'utf8',
  );

  test('does not capture events across the panel', () => {
    expect(dash()).toMatch(
      /absolute top-0 left-0 right-0 z-20[^"]*pointer-events-none/,
    );
  });

  test('its three widgets turn events back on', () => {
    /* Half the fix is worse than none: a container with
       pointer-events-none whose children never re-enable them means
       nothing up there can be dragged at all. */
    const src = dash();
    for (const id of ['shift-lights', 'digital-speed', 'gear-display']) {
      const i = src.indexOf(`ep('${id}'`);
      expect(i).toBeGreaterThan(-1);
      const before = src.slice(Math.max(0, i - 220), i);
      expect(before).toMatch(/pointer-events-auto/);
    }
  });

  /* Scoped to the row, and asking only about pointer events.
   *
   * This matched the row's entire class string, top-3 included, so
   * it failed when the row moved up to clear the dials - a change
   * with nothing to do with clicks passing through. A test that
   * breaks on an unrelated edit teaches people to update it without
   * reading it, which is how a real guard gets widened to nothing.
   *
   * Scoping to the element keeps it honest: pointer-events-none has
   * to be on THIS row, not merely somewhere in the file. */
  test('the telltale row lets clicks through too', () => {
    const src = dash();
    const i = src.indexOf('data-testid="dashboard-telltales"');
    expect(i).toBeGreaterThan(-1);
    const el = src.slice(Math.max(0, i - 200), i);
    expect(el).toMatch(/pointer-events-none/);
    expect(el).toMatch(/absolute/);
  });
});

describe('every side gauge is still movable', () => {
  const dash = () => fs.readFileSync(
    path.join(__dirname, '..', 'Dashboard.jsx'), 'utf8',
  );

  test.each([
    ['coolant', 'CoolantGauge'],
    ['oil-pressure', 'OilPressureGauge'],
    ['fuel', 'FuelGauge'],
    ['battery', 'BatteryGauge'],
  ])('%s is wrapped in an EditableWidget', (id, component) => {
    const src = dash();
    const i = src.indexOf(`ep('${id}'`);
    expect(i).toBeGreaterThan(-1);
    expect(src.slice(i, i + 160)).toContain(`<${component}`);
  });
});
