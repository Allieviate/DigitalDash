/**
 * The two tables that both describe a lamp, held in agreement.
 *
 * Adding a signal to this dash currently means touching about ten
 * files - `low_fuel`, `high_coolant` and `abs_warning` are each named
 * in ten, across the frontend and the backend. The owner's worry,
 * thinking ahead to wiring something new into a KPro input: "if not,
 * it's just going to get lost in the weeds."
 *
 * The groundwork for making that a setting rather than a code change
 * is getting to ONE description of each signal. Two of those
 * descriptions already exist and overlap:
 *
 *   LAMP_CATALOGUE   id, icon, severity, source, name, permanent
 *   WARNING_CONFIG   icon, label, color, critical
 *
 * Seven lamps are in both. Their icons agree today, and nothing makes
 * them. Change one and the Default Layout and Track draw different
 * symbols for the same fault, with no test failing and nothing to see
 * unless both clusters are open side by side.
 *
 * This is the same guard the two permanence tables already have,
 * which caught airbag_warning being permanent on one and not the
 * other. Written the same way: every difference is declared with a
 * reason, so adding one has to be deliberate.
 */
import { LAMP_CATALOGUE } from '../chrome';
import { WARNING_CONFIG } from '../../components/hmi/WarningPanel';
import { ISO_LAMP_ICONS } from '../isoIcons';

const catalogue = Object.fromEntries(LAMP_CATALOGUE.map((l) => [l.id, l]));
const shared = Object.keys(WARNING_CONFIG).filter((k) => catalogue[k]);

/* Lamps one table carries and the other does not, each with why. */
const ONLY_IN = {
  /* The Default Layout's four. Track shows fuel and service on its
     own readouts rather than as telltales, and it carries the beams
     through LAMP_OVERFLOW_CATALOGUE instead of this table. */
  low_fuel: 'warning_config',
  maintenance: 'warning_config',
  low_beam: 'warning_config',
  high_beam: 'warning_config',
  /* Track's one. The Default Layout reads charging off the battery
     gauge's own danger band rather than as a separate lamp. */
  charging: 'lamp_catalogue',
};

/*
 * No disagreements left.
 *
 * There was one: check_engine was 'caution' on Track and red on the
 * Default Layout - the two clusters saying different things about
 * the same fault. Asked which way to settle it, the owner: "keep it
 * as factory as possible." Factory is amber, so the Default Layout's
 * telltale and its dial notice both went amber and the two tables
 * now agree.
 *
 * Kept as an empty list rather than deleted, so that the next one
 * has somewhere to be declared and a reason to be argued for.
 */
const KNOWN_DISAGREEMENTS = [];

describe('both tables describe the same lamp the same way', () => {
  it('finds lamps in both, so this is not passing on an empty set', () => {
    expect(shared.sort()).toEqual([
      'abs_warning', 'airbag_warning', 'brake_warning', 'check_engine',
      'ecu_link', 'high_coolant', 'oil_pressure_warning',
    ]);
  });

  it('agrees on which symbol to draw', () => {
    const disagree = shared
      .filter((k) => catalogue[k].icon !== WARNING_CONFIG[k].icon)
      .map((k) => `${k}: ${catalogue[k].icon} vs ${WARNING_CONFIG[k].icon}`);
    expect(disagree).toEqual([]);
  });

  /* A symbol named in either table that nothing draws is a lamp that
     renders an empty box - which is exactly how airbag_warning sat
     for months, live in the backend and absent from WARNING_CONFIG. */
  it('every named symbol is one that exists', () => {
    const missing = [
      ...LAMP_CATALOGUE.map((l) => l.icon),
      ...Object.values(WARNING_CONFIG).map((c) => c.icon),
    ].filter((icon) => !ISO_LAMP_ICONS[icon]);
    expect(missing).toEqual([]);
  });

  /* Severity and colour are the same fact in two vocabularies: a
     'stop' lamp is red, a 'caution' lamp is not. */
  it('agrees on whether a lamp means stop', () => {
    const wrong = shared.filter((k) => {
      if (KNOWN_DISAGREEMENTS.includes(k)) return false;
      const isStop = catalogue[k].severity === 'stop';
      const isRed = WARNING_CONFIG[k].color === '#EF4444';
      return isStop !== isRed;
    });
    expect(wrong).toEqual([]);
  });

  /* The one that used to disagree, pinned to its settled values so
     a revert has to be deliberate. Amber and caution, on both. */
  it('check_engine is amber on both, which is factory', () => {
    expect(catalogue.check_engine.severity).toBe('caution');
    expect(WARNING_CONFIG.check_engine.color).toBe('#F59E0B');
  });

  /* The dial notice draws the same fault on the speedo face. If it
     and the telltale disagree, the cluster shows one fault in two
     colours at once - which is what happened in #216, in the other
     direction. */
  it('the dial notice matches the telltale', () => {
    const { GAUGE_NOTICES } = require('../gaugeNotice');
    expect(GAUGE_NOTICES.check_engine.color).toBe(WARNING_CONFIG.check_engine.color);
  });
});

describe('the differences between the tables are declared', () => {
  it('every lamp in one table only is accounted for', () => {
    const undeclared = [];
    for (const k of Object.keys(WARNING_CONFIG)) {
      if (!catalogue[k] && ONLY_IN[k] !== 'warning_config') undeclared.push(k);
    }
    for (const l of LAMP_CATALOGUE) {
      if (!WARNING_CONFIG[l.id] && ONLY_IN[l.id] !== 'lamp_catalogue') {
        undeclared.push(l.id);
      }
    }
    expect(undeclared).toEqual([]);
  });

  /* The declarations are checked rather than trusted. A hardcoded
     skip list that nobody rechecks is the fossil this project keeps
     finding - it went stale exactly this way once before. */
  it('no declared exception has quietly become shared', () => {
    for (const [key, side] of Object.entries(ONLY_IN)) {
      const inCat = Boolean(catalogue[key]);
      const inCfg = Boolean(WARNING_CONFIG[key]);
      expect([key, inCat, inCfg]).toEqual(
        side === 'lamp_catalogue' ? [key, true, false] : [key, false, true],
      );
    }
  });
});

describe('permanence is stated once, not twice', () => {
  /*
   * PERMANENT_LAMPS was a hand-kept Set saying what Track's
   * catalogue already said with `permanent: true`. Two statements of
   * one fact, which drifted exactly once - airbag_warning was
   * permanent on Track and absent from the Set, and only the
   * cross-check above caught it. It derives now, so there is nothing
   * left to drift.
   */
  it('derives from the catalogue rather than restating it', () => {
    const fs = require('fs');
    const path = require('path');
    const src = fs.readFileSync(
      path.join(__dirname, '..', '..', 'components', 'hmi', 'WarningPanel.jsx'), 'utf8');
    expect(src).toMatch(/PERMANENT_LAMPS = new Set\(\s*\n?\s*LAMP_CATALOGUE\.filter/);
    /* The literal list is gone, not merely unused beside it. */
    expect(src).not.toMatch(/PERMANENT_LAMPS = new Set\(\[/);
  });

  it('comes out as the lamps this cluster actually draws', () => {
    const { PERMANENT_LAMPS } = require('../../components/hmi/WarningPanel');
    expect([...PERMANENT_LAMPS].sort()).toEqual([
      'airbag_warning', 'brake_warning', 'ecu_link',
      'high_coolant', 'oil_pressure_warning',
    ]);
  });

  /* charging is permanent on Track and has no entry here, because
     this layout reads charging off the battery gauge's danger band
     rather than as a lamp. If it ever gains an entry it becomes
     permanent automatically, which is the point of deriving. */
  it('leaves out a permanent Track lamp this cluster does not draw', () => {
    const { PERMANENT_LAMPS, WARNING_CONFIG: cfg } = require('../../components/hmi/WarningPanel');
    expect(catalogue.charging.permanent).toBe(true);
    expect(cfg.charging).toBeUndefined();
    expect(PERMANENT_LAMPS.has('charging')).toBe(false);
  });
});

describe('the three fields that sound alike', () => {
  /* `critical` governs the PULSE, not hiding - a claim this file's
     own comment once got wrong, which survived a review. Asserted so
     the next person reads it from a test rather than from prose. */
  it('critical drives the pulse, not hideability', () => {
    const fs = require('fs');
    const path = require('path');
    const src = fs.readFileSync(
      path.join(__dirname, '..', '..', 'components', 'hmi', 'WarningPanel.jsx'), 'utf8');
    expect(src).toMatch(/!config\.critical \? 'animate-pulse-glow'/);
    /* Hiding is decided by PERMANENT_LAMPS, and nowhere consults
       `critical` to do it. */
    expect(src).toMatch(/if \(PERMANENT_LAMPS\.has\(type\)\) return true;/);
    expect(src).not.toMatch(/critical.*return true;/);
  });

  /* Colour cannot be derived from severity: the beams are statuses,
     green and blue, with no severity at all. */
  it('colour is not derivable from severity', () => {
    const { WARNING_CONFIG: cfg } = require('../../components/hmi/WarningPanel');
    expect(cfg.low_beam.color).toBe('#4ADE80');
    expect(cfg.high_beam.color).toBe('#60A5FA');
    expect(catalogue.low_beam).toBeUndefined();
  });
});
