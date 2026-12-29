/**
 * Which settings reach which cluster, held shut.
 *
 * Six times now a control has been found wired to one cluster and not
 * the other, and every one of them was found by the owner looking at
 * the screen rather than by anything here:
 *
 *   #137  the three shift points    - read by the Default Layout only
 *         the tell-tale borders     - read by the Default Layout only
 *   #183  gauge_visibility          - read by the Default Layout only
 *   #184  lamp_visibility           - Track's band ignored it
 *   #185  the faint unmonitored lamp treatment
 *   #189  brightness                - read by Track only
 *   this  shift_light_style         - read by the Default Layout only
 *
 * The owner's own formulation after the fifth: "There's no reason to
 * diverge from template to template." This file is that rule written
 * down somewhere it can fail.
 *
 * It is deliberately NOT "both clusters read everything". Two of these
 * are correctly one-sided - the Default Layout has no readout grid, so
 * readout_count means nothing there - and a test demanding symmetry
 * would have forced a fake read to satisfy it. The rule is: every
 * difference is declared here with a reason. Adding a setting to one
 * cluster and not the other fails until someone writes down which it
 * is.
 */

import fs from 'fs';
import path from 'path';
import { DEFAULT_SETTINGS } from '../../contexts/SettingsContext';

const SRC = path.join(__dirname, '..', '..');

/* Walk imports out from an entry file and return every source file
   reachable from it.

   Transitive on purpose. The first attempt at this sweep was done by
   folder - anything under cluster/ was called Track's - which put
   useShiftPoints.js on Track's side because of where it sits, and
   reported five tach settings as Track-only when both clusters read
   all five through that very hook. Reading the import graph is the
   only way to get the question right. */
const reachableFrom = (entry) => {
  const seen = new Set();
  const stack = [entry];

  while (stack.length) {
    const file = stack.pop();
    if (seen.has(file) || !fs.existsSync(file)) continue;
    seen.add(file);

    const src = fs.readFileSync(file, 'utf8');
    const dir = path.dirname(file);

    for (const m of src.matchAll(/from\s+'(\.[^']+)'/g)) {
      const rel = m[1];
      // Try each extension the project actually uses, plus index files.
      const bases = [rel, path.join(rel, 'index')];
      for (const base of bases) {
        for (const ext of ['.jsx', '.js', '']) {
          const candidate = path.resolve(dir, base + ext);
          if (ext !== '' && fs.existsSync(candidate)) {
            stack.push(candidate);
            break;
          }
        }
      }
    }
  }

  return seen;
};

/* A setting is read by a cluster if its key appears as a property
   access anywhere in that cluster's reachable source.

   Keyed off DEFAULT_SETTINGS rather than a pattern for
   useSettingsSelector, because the read sites are not uniform - some
   destructure `settings`, some take a selector, some are nested inside
   a hook two files away - and a pattern that missed one would have
   missed it on BOTH sides and reported them identical. Setting names
   are distinctive enough that `.tach_max_rpm` is never anything else.

   SettingsContext itself is excluded: it defines all of them. */
const settingsReadBy = (entry) => {
  const found = new Set();
  const keys = Object.keys(DEFAULT_SETTINGS);

  for (const file of reachableFrom(entry)) {
    if (file.includes('SettingsContext')) continue;
    const src = fs.readFileSync(file, 'utf8')
      // Comments name settings constantly, including ones a file does
      // not read. Without this every cluster "reads" everything the
      // commentary mentions and the whole test goes quiet.
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/[^\n]*/g, '');

    for (const key of keys) {
      if (new RegExp(`\\.${key}\\b`).test(src)) found.add(key);
    }
  }

  return found;
};

const TRACK = path.join(SRC, 'cluster', 'layouts', 'Hybrid.jsx');
const DEFAULT_LAYOUT = path.join(SRC, 'components', 'hmi', 'Dashboard.jsx');

/* The declared differences, each with the reason it is allowed.
   Anything NOT in here must reach both clusters. */
/* demo_notifications was listed here as Track-only. The Default
   Layout has a bottom band now and it draws the same notification
   slot, so both clusters read it and the entry is no longer true.
   This guard caught the same entry twice in one evening - once when
   the car briefly used it, once when the band did for good - which
   is the whole reason the declarations are themselves checked for
   staleness rather than trusted. */
const ALLOWED_DIFFERENCES = {
  readout_count: 'track',
  readout_slots: 'track',
  /* Track draws speed as a digital readout, not a dial. "How far the
     dial counts" has nothing to scale there, so this is a real
     one-sided setting rather than the #137 shape - and the settings
     screen says Default Layout only beside it, which is the honest
     version of a control that cannot act where you are standing. */
  speedo_max: 'default',
  /* The notification slot is laid over Track's lower zone, which the
     Default Layout does not have - its centre is being rebuilt as the
     '89 cluster, and the slot goes in there as part of that rather
     than being bolted onto a layout about to change underneath it.
     Revisit when the rebuild lands; this is a deferral, not a
     permanent asymmetry. */
  auto_dim: 'neither',
};

describe('the import graph is actually being read', () => {
  /* Canaries. Without these the whole file could pass by finding
     nothing at all on either side - two empty sets are equal, and
     that is precisely the shape of failure this test exists to
     catch in the code it checks. */

  it('reaches past the entry file itself', () => {
    const files = reachableFrom(TRACK);
    expect(files.size).toBeGreaterThan(5);
    expect([...files].some((f) => f.endsWith('theme.js'))).toBe(true);
  });

  it('follows a setting through a hook two files away', () => {
    // tach_max_rpm is read in Hybrid directly AND inside
    // useShiftPoints, which Dashboard reaches only via the hook. If
    // the walk stopped at direct imports this would be Track-only.
    expect(settingsReadBy(DEFAULT_LAYOUT).has('shift_start')).toBe(true);
  });

  it('finds a setting on each side', () => {
    expect(settingsReadBy(TRACK).has('tach_max_rpm')).toBe(true);
    expect(settingsReadBy(DEFAULT_LAYOUT).has('tach_max_rpm')).toBe(true);
  });

  it('does not count a setting merely named in a comment', () => {
    // widget_visibility was removed; auto_dim is a placeholder read by
    // nothing. If commentary counted, a dead key would look wired in.
    expect(settingsReadBy(TRACK).has('auto_dim')).toBe(false);
    expect(settingsReadBy(DEFAULT_LAYOUT).has('auto_dim')).toBe(false);
  });
});

describe('no setting reaches one cluster only', () => {
  it('holds for every key in DEFAULT_SETTINGS', () => {
    const track = settingsReadBy(TRACK);
    const dflt = settingsReadBy(DEFAULT_LAYOUT);

    const undeclared = [];
    for (const key of Object.keys(DEFAULT_SETTINGS)) {
      const inTrack = track.has(key);
      const inDefault = dflt.has(key);
      if (inTrack === inDefault) continue;
      if (ALLOWED_DIFFERENCES[key] === (inTrack ? 'track' : 'default')) continue;
      undeclared.push(`${key}: ${inTrack ? 'Track only' : 'Default Layout only'}`);
    }

    expect(undeclared).toEqual([]);
  });

  it('the declared exceptions are still real, not stale', () => {
    const track = settingsReadBy(TRACK);
    const dflt = settingsReadBy(DEFAULT_LAYOUT);

    // An exception that has quietly become symmetrical, or that names
    // a key nobody reads any more, is a comment pretending to be a
    // rule. The hardcoded skip list in #185 went stale exactly this
    // way, so these are checked rather than trusted.
    for (const [key, side] of Object.entries(ALLOWED_DIFFERENCES)) {
      expect(Object.keys(DEFAULT_SETTINGS)).toContain(key);
      if (side === 'track') {
        expect([key, track.has(key), dflt.has(key)]).toEqual([key, true, false]);
      } else if (side === 'default') {
        expect([key, track.has(key), dflt.has(key)]).toEqual([key, false, true]);
      } else {
        expect([key, track.has(key), dflt.has(key)]).toEqual([key, false, false]);
      }
    }
  });

  it('shift_light_style now reaches both, which was this change', () => {
    expect(settingsReadBy(TRACK).has('shift_light_style')).toBe(true);
    expect(settingsReadBy(DEFAULT_LAYOUT).has('shift_light_style')).toBe(true);
  });

  it('brightness still reaches both, which was #189', () => {
    expect(settingsReadBy(TRACK).has('brightness')).toBe(true);
    expect(settingsReadBy(DEFAULT_LAYOUT).has('brightness')).toBe(true);
  });
});
