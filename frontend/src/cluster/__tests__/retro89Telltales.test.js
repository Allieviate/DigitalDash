import fs from 'fs';
import path from 'path';
import {
  RETRO89_ROW_1, RETRO89_ROW_2, RETRO89_SLOTS, RETRO89_SOURCES,
} from '../layouts/Retro89Telltales';
import {
  LAMP_CATALOGUE, LAMP_OVERFLOW_CATALOGUE, TURN_SIGNAL_CATALOGUE,
} from '../chrome';
import { TELLTALE_BAND_H } from '../layouts/Neoclassical';

const SRC = fs.readFileSync(
  path.join(__dirname, '..', 'layouts', 'Retro89Telltales.jsx'), 'utf8');
const CATALOGUE = [
  ...LAMP_CATALOGUE, ...LAMP_OVERFLOW_CATALOGUE, ...TURN_SIGNAL_CATALOGUE,
];

describe("the '89's telltale row", () => {
  it('is twelve squares, eight over four', () => {
    /* The owner, counting them off the part: "at the very top I see
       4 slots... in the second row there's 4 in total, 2 on each
       side." Eight and four. */
    expect(RETRO89_ROW_1).toHaveLength(8);
    expect(RETRO89_ROW_2).toHaveLength(4);
    expect(RETRO89_SLOTS).toHaveLength(12);
  });

  it('names every lamp it draws in a catalogue that exists', () => {
    /* THE FAILURE THIS GUARDS, which happened twice while the row
       was being written.

       `maintenance` was put in a slot because the Default Layout
       uses that name - it lives in WarningPanel's own WARNING_CONFIG
       and has never been in the cluster catalogue. And the turn
       signals were missed because they are in a THIRD list,
       TURN_SIGNAL_CATALOGUE, not the two that were imported.

       Neither broke the build. Neither threw. Both rendered a square
       with nothing in it - identical to the seatbelt and cruise
       slots that are empty on purpose. A deliberate absence and a
       typo look exactly alike here, which is why this asserts the
       names resolve rather than trusting the picture. */
    for (const slot of RETRO89_SLOTS) {
      if (slot.lamp === null) continue;
      const entry = CATALOGUE.find((l) => l.id === slot.lamp);
      expect(entry).toBeDefined();
      expect(entry.icon).toBeTruthy();
    }
  });

  it('leaves empty exactly the slots this car cannot fill, by name', () => {
    /* BY NAME, not by count. Counting would pass if a lamp silently
       failed to resolve and a deliberate blank were filled in the
       same change. */
    const empty = RETRO89_SLOTS.filter((s) => s.lamp === null).map((s) => s.was);
    expect(empty.sort()).toEqual(['blank', 'cruise', 'seatbelt']);
  });

  it('draws nothing for seatbelt and cruise, rather than drawing them faint', () => {
    /* The honesty rule, at its sharpest. Faint means "this exists
       and nothing is watching it yet" and is right for a signal
       whose wiring has not been run. Seatbelt and cruise have no
       catalogue entry, no sender and no path to one on a 1989
       Accord - faint would claim a watch that cannot happen.

       Same reasoning that took the SRS lamp off this row: a lamp
       that cannot light is not a lamp. */
    const seatbelt = RETRO89_SLOTS.find((s) => s.was === 'seatbelt');
    const cruise = RETRO89_SLOTS.find((s) => s.was === 'cruise');
    expect(seatbelt.lamp).toBeNull();
    expect(cruise.lamp).toBeNull();
    expect(CATALOGUE.find((l) => l.id === 'seatbelt')).toBeUndefined();
    expect(CATALOGUE.find((l) => l.id === 'cruise')).toBeUndefined();
  });

  it('gives every drawn lamp a real source', () => {
    /* A lamp with source null - ecu_link is the one - reports where
       the numbers come from rather than anything about the car, and
       has no place in a row of the car's own telltales. */
    RETRO89_SLOTS.forEach((slot, i) => {
      if (slot.lamp === null) {
        expect(RETRO89_SOURCES[i]).toBeNull();
        return;
      }
      expect(RETRO89_SOURCES[i]).toBeTruthy();
    });
    expect(RETRO89_SLOTS.some((s) => s.lamp === 'ecu_link')).toBe(false);
  });

  it('does not repeat what the dials already carry', () => {
    /* "The oil is already not oil. The coolant is already there. The
       fuel is already there." The combined gauge carries fuel and
       coolant with their own arcs, letters and symbols, so a lamp
       repeating either adds a second and less informative place to
       look - a lamp says something is wrong, a gauge says that and
       how wrong.

       Oil STAYS: this face has no oil gauge, so its lamp is the only
       thing watching it. */
    expect(RETRO89_SLOTS.some((s) => s.lamp === 'low_fuel')).toBe(false);
    expect(RETRO89_SLOTS.some((s) => s.lamp === 'high_coolant')).toBe(false);
    expect(RETRO89_SLOTS.some((s) => s.lamp === 'oil_pressure_warning')).toBe(true);
  });

  it('keeps the stock position of every lamp the car still has', () => {
    /* The row is the real cluster's, so a lamp that exists on both
       sits where the part puts it. `was` records the stock contents
       so a swap is visibly a decision. */
    const at = (row, i) => row[i];
    expect(at(RETRO89_ROW_1, 2)).toMatchObject({ lamp: 'charging', was: 'battery' });
    expect(at(RETRO89_ROW_1, 3)).toMatchObject({ lamp: 'oil_pressure_warning', was: 'oil' });
    expect(at(RETRO89_ROW_1, 4)).toMatchObject({ lamp: 'brake_warning', was: 'brake' });
    expect(at(RETRO89_ROW_2, 0)).toMatchObject({ lamp: 'high_beam', was: 'high beam' });
    expect(at(RETRO89_ROW_2, 1)).toMatchObject({ lamp: 'turn_left', was: 'turn left' });
    expect(at(RETRO89_ROW_2, 2)).toMatchObject({ lamp: 'turn_right', was: 'turn right' });
  });

  it('fits inside the band the dials were shrunk to make', () => {
    /* 0.954 was chosen as the smallest shrink that would leave room
       for this row, so the row overflowing the band would mean the
       dials were shrunk for nothing. */
    const h = Number(SRC.match(/const SQ_H = (\d+);/)[1]);
    const r1 = Number(SRC.match(/const ROW1_Y = (\d+);/)[1]);
    const r2 = Number(SRC.match(/const ROW2_Y = (\d+);/)[1]);
    expect(r1 - h / 2).toBeGreaterThanOrEqual(0);
    expect(r2 + h / 2).toBeLessThanOrEqual(TELLTALE_BAND_H);
    /* And the two rows must not overlap each other. */
    expect(r2 - r1).toBeGreaterThanOrEqual(h);
  });

  it('reads all its sources in one call, not a hook per square', () => {
    /* Twelve squares, each asking whether its signal is available,
       is a hook inside a loop - a lint error even where the array is
       a fixed-length constant. useSignalsAreAvailable exists for
       exactly this. */
    expect(SRC).toMatch(/useSignalsAreAvailable\(/);
    expect(SRC).not.toMatch(/useSignalIsAvailable\(/);
  });

  it('sizes and places the row from the housing, not by eye', () => {
    /* MEASURED off the spare housing: "the first line of where the
       first telltale should start is an inch and a quarter away from
       centre, and the width of each telltale is 3/4 of an inch."
     
       Two numbers fix the whole row. The first version used 34px
       squares with a 16px gap, bunched into 384px over the
       speedometer; these put row one across 1246px of the 1920, ends
       over the side dials, which is what the part does. */
    expect(SRC).toMatch(/const SQ_W = px89\(0\.75\)/);
    expect(SRC).toMatch(/const ROW_START = px89\(1\.25\)/);
    expect(SRC).not.toMatch(/const GAP =/);
  });

  it('steps row two half an inch further out than row one', () => {
    /* "They're a little weird. The second row starts an extra half
       an inch after the start of the first row." Written as a base
       plus an offset rather than two independent measurements, so
       the relationship survives a re-measure of either. */
    expect(SRC).toMatch(/const ROW2_OFFSET = px89\(0\.5\)/);
    expect(SRC).toMatch(/const ROW2_START = ROW_START \+ ROW2_OFFSET/);
    expect(SRC).toMatch(/rowX\(RETRO89_ROW_2\.length, i, cx, ROW2_START\)/);
    expect(SRC).toMatch(/rowX\(RETRO89_ROW_1\.length, i, cx, ROW_START\)/);
  });

  it('takes its scale from theme, never from the layout it draws in', () => {
    /* THE SIXTH BLANK PAGE, and the first caused by a cycle rather
       than by declaration order.
     
       This module sizes itself in inches, so it needs the face's
       scale; the scale lived in Neoclassical, which imports THIS
       module to draw the row. The two imported each other, and this
       one read PX_PER_IN at module load while it was still in its
       temporal dead zone: "Cannot access 'Ny' before
       initialization". Compiled clean, blank screen.
     
       theme.js imports nothing, so nothing it holds can be caught in
       a cycle. That property is the fix, not tidiness. */
    expect(SRC).toMatch(/import \{[^}]*px89[^}]*\} from '\.\.\/theme'/);
    expect(SRC).not.toMatch(/from '\.\/Neoclassical'/);
  });
});
