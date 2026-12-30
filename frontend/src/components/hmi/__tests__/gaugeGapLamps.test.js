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
/* LampWithWord used to be the marker for where this function ends.
   It now sits ABOVE GaugeGapSlots - the gap renders it, so it has to
   be defined first - and indexOf went to -1, which silently made the
   slice empty and every assertion against it vacuous. The canary
   below is what said so. */
const GAP_END = DASH.indexOf('export const Dashboard', GAP_START);
const GAP_FN = DASH.slice(GAP_START, GAP_END);

it('the extracted block really is just GaugeGapSlots', () => {
  expect(GAP_START).toBeGreaterThan(-1);
  expect(GAP_END).toBeGreaterThan(GAP_START);
  expect(GAP_FN).not.toMatch(/OverflowSlots/);
  expect(GAP_FN).toMatch(/GAUGE_GAP_CATALOGUE/);
  expect(GAP_FN.length).toBeLessThan(2200);
});

describe('the word a lamp can do without', () => {
  const PANEL = fs.readFileSync(path.join(__dirname, '..', 'WarningPanel.jsx'), 'utf8');

  /* Asserting the caller passes hideWord says nothing about whether
     WarningLight acts on it. A break test that made the word render
     unconditionally passed clean until this was added. */
  it('WarningLight actually honours hideWord', () => {
    expect(PANEL).toMatch(/hideWord = false/);
    expect(PANEL).toMatch(/\{!hideWord && \(/);
    expect(PANEL).not.toMatch(/\{true && \(/);
  });

  it('defaults to showing the word, so the top row is unaffected', () => {
    expect(PANEL).toMatch(/hideWord = false/);
  });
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

/*
 * overflowSlots.test.js and lampsPerSide.test.js were deleted with
 * the component they covered. OverflowSlots put extra lamps into the
 * spare slots of the TOP ROW - it was never a separate area - and
 * once the beams and ECU LINK moved down to these gaps it had
 * nothing left to place and nothing rendering it. Twenty-four tests
 * went with it, all of them about where that row's overflow sat.
 *
 * What replaced them is below: the gaps are the overflow now.
 */
describe('gauge gap slots', () => {
  /* Side by side gives each lamp 39px of word - four characters -
     and the way out looked like shrinking the symbols. Stacked, two
     fit at full size with 5px to spare, so nothing had to shrink.
     If this ever becomes a row, the words stop fitting. */
  it('stacks the lamps rather than placing them side by side', () => {
    expect(GAP_FN).toMatch(/className="flex flex-col items-center justify-start"/);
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

  /* Each gap holds two lamps and no more, and the pairing that
     nearly did not fit is the right one: a wordless beam at 56px
     plus ECU LINK at 88, because that lamp carries SIM, LIVE or
     STALE on a second line. 144 of the 151 available, which is what
     fixes the spacing between them at 7. The first version used 12
     and ran the lower lamp 5px into the battery gauge. */
  it('reserves the full gap height so the first lamp never moves', () => {
    expect(DASH).toMatch(/const GAUGE_GAP_H = 151;/);
    expect(DASH).toMatch(/const GAUGE_GAP_SPACING = 7;/);
    expect(GAP_FN).toMatch(/height: GAUGE_GAP_H/);
  });

  /* The beams drop their words to make that arithmetic work, on the
     owner's own rule for tight spots - only lamps everyone knows go
     where there is no room to label them. */
  it('drops the word only for the two beams', () => {
    expect(DASH).toMatch(/GAP_WORDLESS = new Set\(\['low_beam', 'high_beam'\]\)/);
    expect(GAP_FN).toMatch(/GAP_WORDLESS\.has\(l\.id\)/);
    expect(GAP_FN).toMatch(/hideWord/);
  });

  /* ECU LINK's second line is most of the point of that lamp, and a
     bare WarningLight drops it silently while still looking right. */
  it('renders ECU LINK through LampWithWord so its sub-label survives', () => {
    expect(GAP_FN).toMatch(/<LampWithWord/);
    expect(GAP_FN).toMatch(/ecuLabel=\{ecuLabel\}/);
  });

  /* The contents, by side. Nothing pinned these, so a break test
     that deleted ECU LINK from the gaps passed clean - and losing it
     takes the SIM/LIVE/STALE readout off the dash entirely, while
     the right gap still looks populated because the beam is there. */
  it('carries the beams, together, with the right gap held open', () => {
    const block = DASH.slice(DASH.indexOf('const GAUGE_GAP_CATALOGUE'),
                             DASH.indexOf('const GaugeGapSlots'));
    const pairs = [...block.matchAll(/id: '([a-z_]+)', half: '([a-z]+)'/g)]
      .map((m) => `${m[2]}:${m[1]}`);
    /* Both beams on one side, which is the point: "that kind of
       drifts your eyes apart if you look at them." They are the same
       lamp in two states, so reading one should not mean checking
       the far side of the dash for the other.
       
       SRS and ECU LINK went back up top - SRS because a lit airbag
       lamp is a fault, ECU LINK because it had sat beside the cog
       long enough to look wrong anywhere else. Nothing is catalogued
       for the right gap, deliberately: it holds two and draws
       nothing until there is something to put there. */
    expect(pairs.sort()).toEqual(['left:high_beam', 'left:low_beam']);
  });

  it('is placed in both columns', () => {
    expect(DASH).toMatch(/<GaugeGapSlots half="left"/);
    expect(DASH).toMatch(/<GaugeGapSlots half="right"/);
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
