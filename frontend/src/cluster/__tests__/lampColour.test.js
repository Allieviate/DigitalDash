import { LAMP_CATALOGUE } from '../chrome';
import { COLORS, SEVERITY } from '../theme';

/*
 * ISO 2575's colour convention, locked down.
 *
 * Red means stop driving, amber means see to it, green means a system
 * you chose is running. Getting this wrong is not a cosmetic bug: an
 * amber oil lamp tells the driver they have time they do not have.
 *
 * These assertions are about the catalogue rather than the rendering,
 * because the catalogue is where the mistake would actually be made -
 * a lamp added later picks a severity, and the severity picks the
 * colour.
 */

const STOP = ['oil_pressure_warning', 'high_coolant', 'charging',
  'brake_warning', 'airbag_warning'];
const CAUTION = ['check_engine', 'abs_warning', 'ecu_link'];

describe('severity colours', () => {
  it('maps to ISO 2575', () => {
    expect(SEVERITY.stop).toBe(COLORS.red);
    expect(SEVERITY.caution).toBe(COLORS.amber);
    expect(SEVERITY.active).toBe(COLORS.green);
  });

  it('never resolves two severities to one colour', () => {
    const used = [SEVERITY.stop, SEVERITY.caution, SEVERITY.active, SEVERITY.info];
    expect(new Set(used).size).toBe(used.length);
  });
});

describe('the catalogue', () => {
  it('puts the five stop-driving faults on red', () => {
    STOP.forEach((id) => {
      const lamp = LAMP_CATALOGUE.find((l) => l.id === id);
      expect(lamp).toBeDefined();
      expect(SEVERITY[lamp.severity]).toBe(COLORS.red);
    });
  });

  it('puts the three attend-to-it lamps on amber', () => {
    CAUTION.forEach((id) => {
      const lamp = LAMP_CATALOGUE.find((l) => l.id === id);
      expect(lamp).toBeDefined();
      expect(SEVERITY[lamp.severity]).toBe(COLORS.amber);
    });
  });

  it('accounts for every lamp, so a new one cannot slip in untested', () => {
    expect(LAMP_CATALOGUE.map((l) => l.id).sort())
      .toEqual([...STOP, ...CAUTION].sort());
  });

  it('gives every lamp a severity the palette knows', () => {
    LAMP_CATALOGUE.forEach((l) => {
      expect(SEVERITY[l.severity]).toBeDefined();
    });
  });

  it('keeps an unlit lamp grey while every lit one carries colour', () => {
    // Dark is healthy. The test is chroma, not brightness: red is a
    // dark colour by luminance - darker than amber by a factor of
    // nearly three - so a brightness comparison would either fail on
    // red or be too slack to catch anything. What actually separates
    // an off lamp from a lit one is that the off lamp is grey.
    const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    const sat = (hex) => {
      const c = rgb(hex);
      const max = Math.max(...c);
      return max === 0 ? 0 : (max - Math.min(...c)) / max;
    };
    expect(sat(COLORS.lampOff)).toBeLessThan(0.25);
    expect(Math.max(...rgb(COLORS.lampOff)) / 255).toBeLessThan(0.2);
    [COLORS.red, COLORS.amber, COLORS.green].forEach((c) => {
      expect(sat(c)).toBeGreaterThan(0.7);
    });
  });
});
