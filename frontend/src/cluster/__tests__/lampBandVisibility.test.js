/*
 * The telltale toggles work on the cluster that ships.
 *
 * `lamp_visibility` has existed in DEFAULT_SETTINGS for some time with
 * two things wrong with it. It was read in exactly one place -
 * WarningPanel, which is the Default Layout - so the Track band
 * ignored it entirely. And there was no control for it anywhere, so
 * the only way to set it at all was to edit stored settings by hand.
 *
 * That is the third time this exact shape has turned up: the shift
 * points in #137, the tell-tale borders when LampBand was written,
 * and the gauge toggles in #183. A setting the Default Layout honours
 * and the shipping cluster does not.
 *
 * The rule being pinned here is the one WarningPanel already applies,
 * restated in the band's own terms: a permanent lamp always draws, a
 * firing lamp always draws, and hiding governs only the quiet state.
 * That last part is what makes hiding safe to offer at all - if
 * hiding meant silencing, no amount of warning copy would make it an
 * acceptable thing to put in a settings screen.
 */

import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import fs from 'fs';
import path from 'path';

import {
  LampBand, LAMP_CATALOGUE, MAIN_LAMP_COUNT, lampActive, lampBandVisible,
  lampMonitored,
} from '../chrome';
import { lampSlotX } from '../geometry';
import { UNMONITORED_OPACITY } from '../theme';
import {
  SettingsProvider, DEFAULT_SETTINGS, sanitizeSettings,
} from '../../contexts/SettingsContext';
import { PERMANENT_LAMPS, WARNING_CONFIG } from '../../components/hmi/WarningPanel';
import { entryFor } from '../../lib/sourceEntry';
import { stripComments } from '../../lib/stripComments';
import { useSourceStatus } from '../../contexts/VehicleDataContext';

jest.mock('../../contexts/VehicleDataContext', () => ({
  ...jest.requireActual('../../contexts/VehicleDataContext'),
  useSourceStatus: jest.fn(),
}));

const KEY = 'fran.dashboard.settings.v2';
const BAND_Y = 34;

const MAIN = LAMP_CATALOGUE.slice(0, MAIN_LAMP_COUNT);
const PERHALF = MAIN_LAMP_COUNT / 2;
const LEFT_IDS = MAIN.slice(0, PERHALF).map((l) => l.id);
const RIGHT_IDS = MAIN.slice(PERHALF).map((l) => l.id);

let container;

beforeAll(() => { global.IS_REACT_ACT_ENVIRONMENT = true; });

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  localStorage.removeItem(KEY);
  useSourceStatus.mockReset();
  useSourceStatus.mockReturnValue({ source: { mode: 'live' }, fresh: true });
});

afterEach(() => { container.remove(); container = null; });

function mountBand({ visibility = null, states = {} } = {}) {
  if (visibility) {
    localStorage.setItem(KEY, JSON.stringify({ version: 2, lamp_visibility: visibility }));
  }
  const root = createRoot(container);
  act(() => {
    root.render(
      <SettingsProvider>
        <svg><LampBand y={BAND_Y} states={states} /></svg>
      </SettingsProvider>
    );
  });
  return () => act(() => { root.unmount(); });
}

/* Which of the main eight are on screen, in the order drawn. The
 * slot carries the lamp's id; the symbol inside it carries the icon
 * name, which is a different namespace and deliberately not what is
 * asked for here. */
const drawn = () => [...container.querySelectorAll('[data-testid^="band-lamp-"]')]
  .map((el) => el.getAttribute('data-testid').replace('band-lamp-', ''));

/* Where a lamp actually ended up. The symbol positions itself with a
 * transform rather than x/y, so the number is read back out of it -
 * the rendered position, not a recomputed guess at one. */
const xOf = (id) => {
  const inner = container.querySelector(`[data-testid="band-lamp-${id}"] g[transform]`);
  if (!inner) return null;
  const m = inner.getAttribute('transform').match(/^translate\((-?[\d.]+),/);
  return m ? Number(m[1]) : null;
};

describe('the quiet band, by default', () => {
  it('draws all eight main lamps', () => {
    const unmount = mountBand();
    expect(drawn()).toEqual(MAIN.map((l) => l.id));
    unmount();
  });

  it('ships with every hideable lamp shown', () => {
    for (const v of Object.values(DEFAULT_SETTINGS.lamp_visibility)) {
      expect(v).toBe(true);
    }
  });
});

describe('switching one off', () => {
  it('takes the check engine lamp off the band', () => {
    const unmount = mountBand({ visibility: { check_engine: false } });
    expect(drawn()).not.toContain('check_engine');
    unmount();
  });

  it('leaves every other lamp exactly where it was in the list', () => {
    const unmount = mountBand({ visibility: { check_engine: false } });
    expect(drawn()).toEqual(MAIN.map((l) => l.id).filter((id) => id !== 'check_engine'));
    unmount();
  });

  it('can hide every hideable lamp at once and keep the rest', () => {
    const all = Object.fromEntries(
      Object.keys(DEFAULT_SETTINGS.lamp_visibility).map((k) => [k, false])
    );
    const unmount = mountBand({ visibility: all });
    const left = drawn();
    for (const id of Object.keys(all)) expect(left).not.toContain(id);
    /* Everything the setting has no key for stays, and nothing else
       has gone missing alongside the hidden ones. That is more than
       just the permanent lamps - see below. */
    expect(left).toEqual(MAIN.map((l) => l.id).filter((id) => !(id in all)));
    unmount();
  });
});

describe('every main lamp is either permanent or has a toggle', () => {
  /* There were two that were neither. `charging` and `airbag_warning`
     are on Track, were not marked permanent, and had no key in
     `lamp_visibility` - so nothing could hide them and no screen said
     why. Found by a failing assertion here rather than by reading the
     code.

     The owner's call was that both stay visible rather than gaining
     toggles, so the gap closed by making them permanent. This is the
     invariant that replaced it, and it is the better one to hold: a
     lamp that cannot be hidden and that nothing tells you about is
     the actual defect, whichever side it gets resolved on. */
  const unaccounted = MAIN
    .filter((l) => !l.permanent && !(l.id in DEFAULT_SETTINGS.lamp_visibility))
    .map((l) => l.id);

  it('leaves none of the main eight unaccounted for', () => {
    expect(unaccounted).toEqual([]);
  });

  it.each(['charging', 'airbag_warning'])('keeps %s on the band permanently', (id) => {
    expect(MAIN.find((l) => l.id === id).permanent).toBe(true);
    const unmount = mountBand({ visibility: { [id]: false } });
    expect(drawn()).toContain(id);
    unmount();
  });
});

describe('hiding never silences', () => {
  /* The whole safety case for this feature. A driver who tidies the
     check engine lamp off the band has asked for a clean cluster, not
     to be kept in the dark when the engine has something to say. */
  it('brings a hidden lamp back the moment it fires', () => {
    const unmount = mountBand({
      visibility: { check_engine: false },
      states: { check_engine: 'on' },
    });
    expect(drawn()).toContain('check_engine');
    unmount();
  });

  it('does so for every hideable lamp the band carries', () => {
    for (const id of Object.keys(DEFAULT_SETTINGS.lamp_visibility)) {
      if (!MAIN.some((l) => l.id === id)) continue;
      const unmount = mountBand({
        visibility: { [id]: false },
        states: { [id]: 'on' },
      });
      expect(drawn()).toContain(id);
      unmount();
    }
  });

  it('keeps it hidden while it is merely off or unreported', () => {
    for (const st of ['off', 'unavailable', undefined]) {
      const unmount = mountBand({
        visibility: { check_engine: false },
        states: { check_engine: st },
      });
      expect(drawn()).not.toContain('check_engine');
      unmount();
    }
  });
});

describe('what cannot be hidden', () => {
  /* The setting has no key for these, but a hand-edited settings file
     can carry anything, and the sanitiser drops unknown sub-keys
     rather than the component defending itself. Both halves are
     checked: the predicate refuses, and the real settings path
     refuses too. */
  const permanent = MAIN.filter((l) => l.permanent).map((l) => l.id);

  it('has some permanent lamps to speak of', () => {
    expect(permanent.length).toBeGreaterThan(0);
  });

  it.each(permanent)('keeps %s on the band whatever the setting says', (id) => {
    const unmount = mountBand({ visibility: { [id]: false } });
    expect(drawn()).toContain(id);
    unmount();
  });

  it('refuses in the predicate itself, not only through settings', () => {
    for (const id of permanent) {
      const lamp = MAIN.find((l) => l.id === id);
      expect(lampBandVisible(lamp, 'off', { [id]: false })).toBe(true);
    }
  });

  it('offers no toggle for any of them', () => {
    for (const id of permanent) {
      expect(DEFAULT_SETTINGS.lamp_visibility).not.toHaveProperty(id);
    }
  });
});

describe('packing', () => {
  /* Hiding closes the gap within the half it happened in. It must not
     reach across: a lamp that changes sides because an unrelated one
     was hidden is worse than a hole, because the driver learns where
     their telltales live. */
  it('never moves a lamp from one half to the other', () => {
    const unmount = mountBand({ visibility: { check_engine: false } });
    const leftXs = LEFT_IDS.filter((id) => id !== 'check_engine').map(xOf);
    const rightXs = RIGHT_IDS.map(xOf);
    expect(Math.max(...leftXs)).toBeLessThan(Math.min(...rightXs));
    unmount();
  });

  it('keeps the right half exactly where it was', () => {
    const before = (() => {
      const u = mountBand();
      const v = Object.fromEntries(RIGHT_IDS.map((id) => [id, xOf(id)]));
      u();
      return v;
    })();
    const unmount = mountBand({ visibility: { check_engine: false } });
    for (const id of RIGHT_IDS) expect(xOf(id)).toBe(before[id]);
    unmount();
  });

  it('shuffles the survivors up into the vacated slot', () => {
    /* check_engine is the left half's first entry, so whatever came
       second takes slot 0. Compared against the geometry function the
       band itself uses, so a change to slot spacing moves both. */
    const second = LEFT_IDS[1];
    const unmount = mountBand({ visibility: { check_engine: false } });
    expect(xOf(second)).toBe(lampSlotX('left', 0));
    unmount();
  });

  it('leaves no lamp sitting in a slot past the half', () => {
    const unmount = mountBand({ visibility: { check_engine: false } });
    const lastSlot = lampSlotX('right', PERHALF - 1);
    for (const id of drawn()) expect(xOf(id)).toBeLessThanOrEqual(lastSlot);
    unmount();
  });
});

describe('absence and junk mean shown', () => {
  it('treats a key nobody wrote as shown', () => {
    const unmount = mountBand({ visibility: { abs_warning: true } });
    expect(drawn()).toContain('check_engine');
    unmount();
  });

  it('treats a junk value as shown rather than losing the lamp', () => {
    const unmount = mountBand({ visibility: { check_engine: 'nope' } });
    expect(drawn()).toContain('check_engine');
    unmount();
  });

  /* Where that guarantee really lives. The selector reads
     `!== false`, which looks like the defence but is not: the
     sanitiser has already spread the defaults in and rejected
     anything that is not a boolean, so neither case above can reach
     the component. Pinning it here means the component test is not
     quietly testing the sanitiser by accident. */
  it('fills in every lamp key the caller left out', () => {
    const out = sanitizeSettings({ lamp_visibility: { low_fuel: false } }).lamp_visibility;
    expect(out).toEqual({ ...DEFAULT_SETTINGS.lamp_visibility, low_fuel: false });
  });

  it('keeps a non-boolean from reaching the cluster', () => {
    const out = sanitizeSettings({ lamp_visibility: { check_engine: 'nope' } }).lamp_visibility;
    expect(out.check_engine).toBe(true);
  });

  it('drops a lamp key nobody knows', () => {
    const out = sanitizeSettings({ lamp_visibility: { invented: false } }).lamp_visibility;
    expect(out).not.toHaveProperty('invented');
  });
});

describe('lampActive', () => {
  /* Named once and shared, because the colour of a lamp and whether a
     hidden one has to reappear are the same question. They were the
     same expression written out twice, which is how a constant drifts. */
  it('counts only a lamp that is actually saying something', () => {
    expect(lampActive('on')).toBe(true);
    expect(lampActive('off')).toBe(false);
    expect(lampActive('unavailable')).toBe(false);
    expect(lampActive(undefined)).toBe(false);
    expect(lampActive('')).toBe(false);
  });
});

describe('the two permanence tables agree', () => {
  /* Permanence is written down twice: PERMANENT_LAMPS for the Default
     Layout, and a `permanent` flag per catalogue entry for Track.
     Both are legitimate, because the two clusters do not carry the
     same lamps - but they must not disagree about a lamp they share,
     or one telltale would be unhideable on one cluster and hideable
     on the other.

     The exemption is derived rather than hardcoded. It was a literal
     `if (lamp.id === 'ecu_link') continue` first, which went stale the
     moment charging and airbag became permanent on Track and stayed
     absent from the Default Layout entirely. A skip list that has to
     be maintained by hand is the same fossil as a constant written
     twice. */
  const sharedWith = (id) => id in WARNING_CONFIG;

  it('says the same thing about every lamp both clusters carry', () => {
    const shared = MAIN.filter((l) => sharedWith(l.id));
    expect(shared.length).toBeGreaterThan(0);
    for (const lamp of shared) {
      expect(lamp.permanent).toBe(PERMANENT_LAMPS.has(lamp.id));
    }
  });

  it('names the lamps only Track carries, rather than quietly skipping them', () => {
    /* ecu_link left this list when the Default Layout took the lamp
       in place of its green LIVE tag in the corner.

       airbag_warning left it for the same kind of reason: the slots
       between the small gauges gave the Default Layout somewhere to
       put it, and it turned out to have had no WARNING_CONFIG entry
       at all - a live signal, 'stop' severity on Track, and nothing
       here that said what to draw. Adding the entry is what moved it
       out of this list.

       charging is still Track's alone. */
    const trackOnly = MAIN.filter((l) => !sharedWith(l.id)).map((l) => l.id).sort();
    expect(trackOnly).toEqual(['charging']);
  });
});

describe('the settings screen', () => {
  const src = fs.readFileSync(
    path.join(__dirname, '..', '..', 'components', 'hmi', 'SettingsTab.jsx'), 'utf8'
  );

  /* Bounded at the map call rather than by a character count, for the
     reason sourceEntry.js exists. */
  const telltaleIntro = () => {
    const a = src.indexOf('TELLTALES');
    const b = src.indexOf('LAMP_TOGGLES.map');
    return a === -1 || b === -1 ? '' : src.slice(a, b);
  };

  it.each(['charging', 'airbag'])('names %s among the lamps that cannot be hidden', (word) => {
    expect(telltaleIntro()).toMatch(new RegExp(word, 'i'));
  });

  it('does not offer either of them a switch', () => {
    for (const key of ['charging', 'airbag_warning']) {
      expect(src).not.toContain(`key: '${key}'`);
    }
  });

  it('offers a toggle for every lamp the settings store knows', () => {
    for (const key of Object.keys(DEFAULT_SETTINGS.lamp_visibility)) {
      expect(src).toContain(`key: '${key}'`);
    }
  });

  /* Track has neither of these lamps, so the toggle genuinely cannot
     do anything there. Saying so is the honest version; the gauge
     toggles reached the same conclusion in #183.

     Read through entryFor rather than a fixed window. A window got
     this wrong first time round: deleting the phrase from low_fuel
     left all 33 tests green, because the slice ran on into
     maintenance, which says the same thing. */
  it.each(['low_fuel', 'maintenance'])('says %s is Default Layout only', (key) => {
    expect(entryFor(src, key)).toMatch(/Default Layout only/);
  });

  it('does not claim the two shared lamps are limited to one cluster', () => {
    for (const key of ['check_engine', 'abs_warning']) {
      expect(src).toContain(`key: '${key}'`);
      expect(entryFor(src, key)).not.toMatch(/Default Layout only/);
    }
  });
});

describe('a lamp nobody is watching', () => {
  /* A dark telltale is a claim: checked, and fine. For a lamp with no
     source wired that claim is false - and on this car it is not a
     hypothetical, because airbag, brake and ABS are body-electrical
     entries nobody has wired and FRAN has no SRS at all.

     The Default Layout has drawn unmonitored lamps faint since it was
     written. The Track band drew 'unavailable' and 'off' in the same
     flat dark colour, so on the cluster that ships the two were
     indistinguishable. Fifth instance of that shape. */
  const opacityOf = (id) => {
    const el = container.querySelector(`[data-testid="band-lamp-${id}"]`);
    return el ? el.getAttribute('opacity') : null;
  };
  const monitoredAttr = (id) => {
    const el = container.querySelector(`[data-testid="band-lamp-${id}"]`);
    return el ? el.getAttribute('data-monitored') : null;
  };
  const allStates = (st) => Object.fromEntries(MAIN.map((l) => [l.id, st]));

  it('is drawn faint', () => {
    const unmount = mountBand({ states: allStates('unavailable') });
    for (const l of MAIN) expect(Number(opacityOf(l.id))).toBe(UNMONITORED_OPACITY);
    unmount();
  });

  it('comes up to full strength once something reports it', () => {
    const unmount = mountBand({ states: allStates('off') });
    for (const l of MAIN) expect(Number(opacityOf(l.id))).toBe(1);
    unmount();
  });

  it('says so in the markup, so it is not only a visual difference', () => {
    const unmount = mountBand({
      states: { ...allStates('off'), airbag_warning: 'unavailable' },
    });
    expect(monitoredAttr('airbag_warning')).toBe('false');
    expect(monitoredAttr('charging')).toBe('true');
    unmount();
  });

  it('faints only the lamps that need it, not the whole band', () => {
    const unmount = mountBand({
      states: { ...allStates('off'), airbag_warning: 'unavailable' },
    });
    expect(Number(opacityOf('airbag_warning'))).toBe(UNMONITORED_OPACITY);
    for (const l of MAIN.filter((x) => x.id !== 'airbag_warning')) {
      expect(Number(opacityOf(l.id))).toBe(1);
    }
    unmount();
  });

  it('can never read as lit, however severe the lamp', () => {
    /* colorFor goes through lampActive, which excludes 'unavailable' -
       so an unwatched stop-severity lamp draws in the off colour and
       not in red. Faint AND dark; either alone would be a half-truth. */
    const unmount = mountBand({ states: allStates('unavailable') });
    const lamps = [...container.querySelectorAll('[data-testid^="band-lamp-"] g[style]')];
    for (const el of lamps) {
      expect(el.getAttribute('style')).not.toMatch(/rgb\(239|#ef4444/i);
    }
    unmount();
  });
});

describe('lampMonitored', () => {
  it('counts anything that reported, and nothing that did not', () => {
    expect(lampMonitored('off')).toBe(true);
    expect(lampMonitored('on')).toBe(true);
    expect(lampMonitored('sim')).toBe(true);
    expect(lampMonitored('unavailable')).toBe(false);
    expect(lampMonitored(undefined)).toBe(false);
    expect(lampMonitored('')).toBe(false);
  });

  it('is a different question from lampActive', () => {
    /* Watched and quiet is the common case, and the two helpers must
       not collapse into one another. */
    expect(lampMonitored('off')).toBe(true);
    expect(lampActive('off')).toBe(false);
  });
});

describe('the clusters do not diverge on how faint is faint', () => {
  /* The owner's rule, stated plainly on 2026-12-28: there is no reason
     to diverge from template to template. The number lives in theme.js
     and both clusters read it, so neither can drift. */
  const read = (rel) => fs.readFileSync(path.join(__dirname, '..', '..', rel), 'utf8');

  /* The rendered-opacity assertions above compare against this same
     constant, so they can only ever prove the two agree - never that
     the number is a sensible one. Changing it to 0.9 left all 135
     tests green. So the value itself is pinned here, by intent rather
     than by equality: clearly faded, still legible. An exact-match
     assertion would just be the literal written down a third time. */
  it('is faint enough to read as absent, and not so faint it vanishes', () => {
    expect(UNMONITORED_OPACITY).toBeGreaterThan(0.15);
    expect(UNMONITORED_OPACITY).toBeLessThan(0.6);
  });

  it('neither cluster writes the opacity as a literal', () => {
    for (const f of ['cluster/chrome.jsx', 'components/hmi/WarningPanel.jsx']) {
      const src = stripComments(read(f));
      expect(src).toContain('UNMONITORED_OPACITY');
      expect(src).not.toMatch(/opacity[^\n]*0\.35/);
    }
  });
});
