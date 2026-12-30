/**
 * Behaviour meant to be shared, held to every cluster that should
 * carry it.
 *
 * The owner, twice in one evening: "make sure that the things that
 * we're fixing, in regards to the things that are staying across
 * layouts, are actually being fixed across layouts."
 *
 * He was right, and checking found three misses in one night's work:
 *
 *   #231  the coolant amber band  - Default Layout only; Track still
 *         went straight from normal to red at 110
 *   #233  the startup self-test   - Default Layout only; switching to
 *         Track skipped the bulb check entirely
 *   #237  the check engine colour - red on one, caution on the other
 *
 * All three were found by hand, by somebody asking. `settingsByCluster`
 * already holds the SETTINGS matrix shut and `lampTablesAgree` holds
 * the two lamp tables together; this is the third of the same shape,
 * for the modules a cluster has to actually reach.
 *
 * It reads the import graph rather than the folder a file sits in,
 * for the reason importGraph.js records: a sweep done by folder put a
 * hook on the wrong side and called five shared settings one-sided.
 */
import path from 'path';
import { CLUSTERS } from '../registry';

const { reachableFrom } = require('../../lib/importGraph');

const SRC = path.join(__dirname, '..', '..');
const ENTRY = {
  default: path.join(SRC, 'components', 'hmi', 'Dashboard.jsx'),
  track: path.join(SRC, 'cluster', 'layouts', 'Hybrid.jsx'),
  neoclassical: path.join(SRC, 'cluster', 'layouts', 'Neoclassical.jsx'),
};

const reaches = (entry, moduleName) =>
  [...reachableFrom(entry)].some((f) => path.basename(f).startsWith(moduleName));

/*
 * What every cluster has to carry, and why.
 *
 * `all` means exactly that: a cluster that draws gauges and lamps at
 * all needs these, and one that does not reach them is drawing
 * something the rest of the dash has already decided differently.
 */
const SHARED = {
  /* Thresholds. When the engine is too hot, or the tank is low, is
     the same fact on any screen - where the needle sits and what the
     dial looks like are the layout's business, and these are not. */
  'markerState': ['default', 'track'],
  /* The startup self-test. A bulb check is a safety ritual, not a
     style choice: whichever cluster is up at key-on has to prove its
     lamps. */
  'selfTest': ['default', 'track', 'neoclassical'],
  /* The ISO symbols themselves, so two clusters cannot draw
     different pictures for one fault. */
  'isoIcons': ['default', 'track'],
};

/*
 * Deliberate asymmetries, each with the reason it is allowed.
 *
 * As in settingsByCluster: the rule is not "everything everywhere",
 * because two of these are genuinely one-sided. The rule is that
 * every difference is written down, so adding one has to be
 * deliberate.
 */
const ALLOWED = {
  /* The dial notice paints a message across the speedo face. Track
     has no speedo dial - speed is a digital readout - and carries a
     notification band in its lower zone instead. A real difference
     in what the clusters are, not a fix that missed one. */
  'gaugeNotice': ['default'],
  /* The Neoclassical is a first look. It draws its three dials and
     nothing else yet: no lamps, no notification zone, no lower zone.
     Everything here is expected to grow, and this entry is the
     reminder that it has not yet. */
  'useLampStates': ['default', 'track'],
};

describe('the sweep is really reading the graph', () => {
  /* Canaries. Without these the whole file passes by finding nothing
     on any side - which is the exact failure it exists to catch in
     the code it checks. */
  it('reaches past each entry file itself', () => {
    for (const [name, entry] of Object.entries(ENTRY)) {
      expect([name, reachableFrom(entry).size > 5]).toEqual([name, true]);
    }
  });

  it('finds a module that is genuinely shared', () => {
    expect(reaches(ENTRY.default, 'markerState')).toBe(true);
    expect(reaches(ENTRY.track, 'markerState')).toBe(true);
  });

  it('finds a module that is genuinely one-sided', () => {
    expect(reaches(ENTRY.default, 'gaugeNotice')).toBe(true);
    expect(reaches(ENTRY.track, 'gaugeNotice')).toBe(false);
  });
});

describe('shared behaviour reaches every cluster that needs it', () => {
  for (const [moduleName, clusters] of Object.entries(SHARED)) {
    for (const cluster of clusters) {
      it(`${moduleName} reaches the ${cluster} cluster`, () => {
        expect(reaches(ENTRY[cluster], moduleName)).toBe(true);
      });
    }
  }
});

describe('the one-sided ones are declared, not accidental', () => {
  for (const [moduleName, clusters] of Object.entries(ALLOWED)) {
    it(`${moduleName} is where it says it is`, () => {
      for (const name of Object.keys(ENTRY)) {
        expect([moduleName, name, reaches(ENTRY[name], moduleName)])
          .toEqual([moduleName, name, clusters.includes(name)]);
      }
    });
  }
});

describe('every built cluster is covered by this file', () => {
  /* The gap that let the self-test ship to one cluster was nobody
     asking the question for the new one. A cluster that gets built
     and is not listed here fails until somebody says what it should
     carry. */
  it('each built cluster has an entry point declared', () => {
    const built = CLUSTERS.filter((c) => c.built).map((c) => c.id);
    const covered = { classic: 'default', hybrid: 'track', neoclassical: 'neoclassical' };
    for (const id of built) {
      expect([id, Boolean(ENTRY[covered[id]])]).toEqual([id, true]);
    }
  });
});
