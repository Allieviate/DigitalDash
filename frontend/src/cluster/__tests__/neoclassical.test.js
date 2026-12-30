/**
 * The Neoclassical '89 — first look.
 *
 * Three dials reading as the third-generation Accord cluster in the
 * owner's own photograph. This covers the spec decisions that are
 * easy to undo by accident, not the look itself, which needs his
 * eyes rather than a test.
 */
import fs from 'fs';
import path from 'path';
import { CLUSTERS } from '../registry';

const RAW = fs.readFileSync(
  path.join(__dirname, '..', 'layouts', 'Neoclassical.jsx'), 'utf8');
const SRC = RAW;
/* Comments stripped, for the absence checks below. The file's own
   header lists what is deliberately missing, so matching raw source
   finds the word in the note that explains why it is not there -
   which is exactly what happened on the first run. */
const CODE = RAW.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

describe('it is registered and built', () => {
  const entry = CLUSTERS.find((c) => c.id === 'neoclassical');

  it('no longer says it does not exist', () => {
    expect(entry.built).toBe(true);
    expect(entry.component).not.toBeNull();
  });
});

describe('the governing rule: look from the car, numbers from the engine', () => {
  /* "The '89 cluster tells us how it should look. It never tells us
     what the numbers are." The stock car redlines about 6,500 because
     it had an A20; FRAN has a K24A2. Drawing 6,500 would be
     period-accurate and wrong about the car. */
  it('the tach counts to the configured maximum, not a painted one', () => {
    expect(SRC).toMatch(/max=\{tach\.maxRpm \/ 1000\}/);
    expect(SRC).not.toMatch(/max=\{8\}/);
    expect(SRC).not.toMatch(/6500|6\.5/);
  });

  it('the band starts at the configured redline', () => {
    expect(SRC).toMatch(/band=\{\{ from: tach\.redline \/ 1000 \}\}/);
  });
});

describe('the details that date the face', () => {
  /* Orange, not red. Borrowing another car's convention here would
     be the one thing a period cluster cannot get away with. */
  it("the tach band is the stock orange, not a red one", () => {
    expect(SRC).toMatch(/const TACH_BAND = '#E06A2B'/);
    expect(SRC).not.toMatch(/const TACH_BAND = '#EF4444'/);
  });

  /* Warm off-white, picked from five candidates. Pure white read
     "too blech". */
  it('the needles are the colour he picked, not white', () => {
    expect(SRC).toMatch(/const NEEDLE = '#F5EFE3'/);
    expect(SRC).not.toMatch(/const NEEDLE = '#fff'/i);
  });

  it('the face is dark warm grey rather than black', () => {
    expect(SRC).toMatch(/const FACE = '#2a2724'/);
    expect(SRC).not.toMatch(/const FACE = '#000'/);
  });

  /* Both scales printed at once, which the factory did and this dash
     does nowhere else - we convert and relabel, so a km/h driver
     never sees mph again. */
  it('prints both speed scales rather than converting one', () => {
    expect(SRC).toMatch(/neo-speedo-kph/);
    expect(SRC).toMatch(/const KPH_SCALE = '#E8A33D'/);
  });

  /* The old US national limit, marked on the stock face. No function
     whatsoever, which is why it belongs: it is what makes the dial
     read as that car rather than a generic one. */
  it('keeps the amber 55', () => {
    expect(SRC).toMatch(/neo-speedo-55/);
  });
});

describe('the Prindle callback', () => {
  /* Stacked the way P R N D4 D3 2 behaved, in the box the factory
     put in the middle of the right gauge. FRAN is going manual, so
     that space is already designed and empty. */
  it('stacks the gears rather than laying them in a row', () => {
    expect(SRC).toMatch(/const items = \['R', 'N',/);
    expect(SRC).toMatch(/neo-prindle-\$\{g\}/);
  });

  /* Past five it collapses to one numeral on the same spot - a stack
     of ten would be unreadable at that size, and the owner called
     that cutoff himself. */
  it('collapses past five forward gears', () => {
    expect(SRC).toMatch(/const collapsed = gearCount > 5;/);
    expect(SRC).toMatch(/neo-prindle-collapsed/);
  });

  it('reads the gear count from settings rather than assuming', () => {
    expect(SRC).toMatch(/useSettingsSelector\(\(st\) => st\.forward_gears\)/);
  });
});

describe('what is deliberately not here yet', () => {
  /* Five spec decisions that want his eyes before they are drawn.
     Guessing at all of them at once is how a cluster ends up looking
     like nobody's car. If one appears, this test should be updated
     rather than deleted. */
  it('has no New/Aged palette toggle yet', () => {
    expect(CODE).not.toMatch(/aged|AGED/i);
    expect(CODE).toMatch(/const NEEDLE/);   // the strip left real code behind
  });

  it('has no words-or-symbols lamp toggle yet', () => {
    expect(CODE).not.toMatch(/stock_mix|stockMix/);
  });

  it('says so in its own header', () => {
    expect(SRC).toMatch(/WHAT THIS IS NOT, YET/);
  });
});
