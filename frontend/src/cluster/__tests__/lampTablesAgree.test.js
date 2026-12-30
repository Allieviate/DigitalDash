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
 * One real disagreement, recorded rather than quietly fixed.
 *
 * check_engine is 'caution' severity in Track's catalogue and
 * #EF4444 - red - in the Default Layout's config. The two clusters
 * are saying different things about the same fault: Track says look
 * into it, the Default Layout says stop.
 *
 * Convention is on Track's side. An amber MIL is near-universal and
 * means have it looked at; red is for the faults that end a drive -
 * oil pressure, brake, coolant, airbag, all of which ARE red in both
 * tables. The 10th-generation Honda this cluster is modelled on uses
 * amber too.
 *
 * It is left alone here because changing it repaints a lamp the
 * owner looks at every day, and that is his call, not a tidy-up to
 * slip into a test file. Listed so the next new disagreement still
 * fails, and so this one cannot be forgotten.
 */
const KNOWN_DISAGREEMENTS = ['check_engine'];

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

  /* The known one, pinned to what it actually is. If somebody
     resolves it - either way - this fails and the note above has to
     be rewritten rather than left describing a dash that has moved
     on. */
  it('check_engine still disagrees, exactly as recorded', () => {
    expect(catalogue.check_engine.severity).toBe('caution');
    expect(WARNING_CONFIG.check_engine.color).toBe('#EF4444');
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
