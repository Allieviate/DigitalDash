/*
 * The lamps between each column's two small gauges.
 *
 * Covers the arrangement decision (stacked, not side by side) and the
 * bug that only surfaced when something was finally asked to draw
 * here: airbag_warning had no WARNING_CONFIG entry, so WarningLight
 * rendered an empty box.
 */
import { WARNING_CONFIG, PERMANENT_LAMPS } from '../WarningPanel';
import { LAMP_CATALOGUE } from '../../../cluster/chrome';
import fs from 'fs';
import path from 'path';

const DASH = fs.readFileSync(path.join(__dirname, '..', 'Dashboard.jsx'), 'utf8');

/*
 * Just the GaugeGapSlots function, and nothing after it.
 *
 * Slicing to end-of-file instead let three of these assertions pass
 * against OverflowSlots, which sits further down and shares the same
 * availability filter and the same empty-state line. Each one went
 * green while testing a different component - and all three stayed
 * green when the real code was mutated.
 */
const GAP_START = DASH.indexOf('const GaugeGapSlots');
const GAP_END = DASH.indexOf('const LampWithWord', GAP_START);
const GAP_FN = DASH.slice(GAP_START, GAP_END);

it('the extracted block really is just GaugeGapSlots', () => {
  expect(GAP_START).toBeGreaterThan(-1);
  expect(GAP_END).toBeGreaterThan(GAP_START);
  expect(GAP_FN).not.toMatch(/OverflowSlots/);
  expect(GAP_FN.length).toBeLessThan(1200);
});

describe('SRS lamp configuration', () => {
  /* The bug. airbag_warning was a live signal, a 'stop' entry in
     Track's catalogue and un-hideable in settings, while having no
     entry in the table that says what to DRAW. It never showed
     because nothing had placed it; the gauge-gap slots did, and it
     came back as a zero-sized element. */
  it('airbag_warning has a config entry, so it draws something', () => {
    const cfg = WARNING_CONFIG.airbag_warning;
    expect(cfg).toBeDefined();
    expect(cfg.icon).toBe('airbag');
    expect(cfg.label).toBe('SRS');
  });

  it('is red and critical - it is a stop-severity lamp', () => {
    expect(WARNING_CONFIG.airbag_warning.color).toBe('#EF4444');
    expect(WARNING_CONFIG.airbag_warning.critical).toBe(true);
  });

  /* The two tables have to agree. Track's catalogue has said
     permanent:true since it was written; this cluster's hide-list
     did not list it, which would have offered a hide switch for the
     lamp that reports whether the airbag will fire. */
  it('permanence agrees with the Track catalogue', () => {
    const entry = LAMP_CATALOGUE.find((l) => l.id === 'airbag_warning');
    expect(entry.permanent).toBe(true);
    expect(PERMANENT_LAMPS.has('airbag_warning')).toBe(true);
  });

  it('its icon is one that is actually drawn', () => {
    const { ISO_LAMP_ICONS } = require('../../../cluster/isoIcons');
    expect(ISO_LAMP_ICONS[WARNING_CONFIG.airbag_warning.icon]).toBeDefined();
  });
});

describe('gauge gap slots', () => {
  /* Side by side gives each lamp 39px of word - four characters -
     and the way out looked like shrinking the symbols. Stacked, two
     fit at full size with 5px to spare, so nothing had to shrink.
     If this ever becomes a row, the words stop fitting. */
  it('stacks the lamps rather than placing them side by side', () => {
    expect(GAP_FN).toMatch(/className="flex flex-col items-center"/);
    expect(GAP_FN).not.toMatch(/flex-row/);
  });

  it('caps each side at two, which is what the gap height allows', () => {
    expect(DASH).toMatch(/const GAUGE_GAP_PER_SIDE = 2;/);
    expect(DASH).toMatch(/\.slice\(0, GAUGE_GAP_PER_SIDE\)/);
  });

  /* Same rule as the top row's overflow and the rest of the dash: a
     lamp nothing is feeding draws nothing, rather than sitting dark
     and claiming it checked. */
  it('filters on availability, not merely on being listed', () => {
    expect(GAP_FN).toMatch(/overflowVisible\(states\[l\.id\]\)/);
  });

  it('renders nothing at all when no lamp qualifies', () => {
    expect(GAP_FN).toMatch(/if \(lamps\.length === 0\) return null;/);
  });

  it('is placed in both columns', () => {
    expect(DASH).toMatch(/<GaugeGapSlots half="left" \/>/);
    expect(DASH).toMatch(/<GaugeGapSlots half="right" \/>/);
  });

  /* Seatbelt is the other lamp the owner named for this spot. It is
     deliberately absent: no backend signal and no drawn symbol, so
     listing it would draw nothing while implying the belt was being
     watched. This fails the day a seatbelt signal arrives, which is
     when the catalogue should gain it. */
  it('lists only lamps that have both a signal and a symbol', () => {
    const block = DASH.slice(DASH.indexOf('const GAUGE_GAP_CATALOGUE'),
                             DASH.indexOf('const GaugeGapSlots'));
    const ids = [...block.matchAll(/id: '([a-z_]+)'/g)].map((m) => m[1]);
    expect(ids.length).toBeGreaterThan(0);
    ids.forEach((id) => {
      expect(WARNING_CONFIG[id]).toBeDefined();
    });
  });
});
