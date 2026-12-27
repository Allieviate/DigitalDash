/*
 * What the middle of the cluster shows, and where each one sits.
 *
 * The six readouts here were fixed furniture: a literal array in
 * Hybrid, drawn by a DataGrid that knew it had two columns and did
 * `i % 2`. Which channel appeared, how many appeared, and where they
 * landed were all the same decision, taken once, in code.
 *
 * They are three decisions, and only the last one belongs to the
 * layout. So the catalogue says what CAN be shown, the settings say
 * what IS shown and in what order, and the geometry below says where
 * a given number of them goes.
 *
 * Nine is the ceiling, and it is a measured one rather than a round
 * number. The zone between the dividers is 610px wide; three columns
 * with gutters give 190px cells, and the widest readout the catalogue
 * can produce - BOOST -12.4 psi - needs 169 of them. Four columns
 * would give 140px cells and that same readout would overflow into
 * its neighbour by 45px. So the limit is where the text stops
 * fitting, not where the grid stops dividing.
 */

/* Columns and rows at full extent. The centre anchors are today's
 * grid: a six-readout layout drew its middle row at y=580, and the
 * columns at 750/950/1150 put the 190px cells exactly between the
 * dividers at x=659 and x=1269. */
export const READOUT_GRID = {
  maxCols: 3,
  maxRows: 3,
  colPitch: 200,
  rowPitch: 54,
  cx: 950,
  cy: 580,
};

/* Where the three pieces of a readout sit inside its cell, as offsets
 * from the cell's centre.
 *
 * Every number here came out of the shipped font files rather than
 * off the screen by eye, because the two fonts pull in opposite
 * directions and eyeballing got it wrong in both. Eurostar Black is
 * condensed, so the values are narrower than they look - the widest
 * the catalogue can produce is 6500 at 66.6px. Orbitron is wide, so
 * the badges are broader than they look: VOLTS is 50.3px and was
 * overflowing the 46px pill the old grid drew, and mph at 34.6px ran
 * past the edge of the cell.
 *
 * Neither showed up before because the six hardcoded readouts had no
 * badge longer than OIL P and no unit wider than kPa. Adding BOOST,
 * VOLTS and SPEED is what made the pill too small.
 *
 * Budget, at the widest the catalogue can go: 56 + 8 + 67 + 8 + 35 =
 * 174 in a 190px cell, which leaves 8 either side.
 */
export const READOUT_CELL = {
  badgeX: -87,
  badgeW: 56,
  badgeH: 22,
  badgeTextX: -59,
  valueEndX: 44,
  unitX: 52,
  /* Measured, at the sizes the grid actually draws: value 26px
   * Eurostar Black, badge 12px and unit 15px Orbitron Medium. */
  maxValueW: 67,
  maxBadgeW: 51,
  maxUnitW: 35,
  /* Half a cell: the 200px column pitch less a 10px gutter. */
  halfW: 95,
};

export const READOUT_MAX = READOUT_GRID.maxCols * READOUT_GRID.maxRows;
export const READOUT_MIN = 1;
export const READOUT_COUNT_DEFAULT = 6;

/* Every channel that can be put in a slot.
 *
 * `signal` is the backend's own name, so a readout is wired by naming
 * a signal rather than by writing a component. `quantity` hands the
 * value to the units system, which is what puts degrees or miles on
 * it; a readout with a fixed `unit` has no user-facing choice to make.
 *
 * `signal: null` means no sender is fitted. Oil temperature is the
 * standing example - it has always drawn dashes, and it draws them
 * because nothing is connected rather than because the number happens
 * to be missing today. Keeping it selectable is deliberate: it is a
 * real channel on this engine, and the day a sender goes in, this
 * entry gains a signal and nothing else changes.
 */
export const READOUT_CATALOGUE = [
  { id: 'ect', badge: 'ECT', name: 'Coolant temperature', signal: 'coolant_temp_c', quantity: 'temperature' },
  { id: 'iat', badge: 'IAT', name: 'Intake air temperature', signal: 'intake_air_temp_c', quantity: 'temperature' },
  { id: 'oilt', badge: 'OIL T', name: 'Oil temperature', signal: null, quantity: 'temperature' },
  { id: 'tps', badge: 'TPS', name: 'Throttle', signal: 'throttle_pct', unit: '%', dp: 0 },
  { id: 'oilp', badge: 'OIL P', name: 'Oil pressure', signal: 'oil_pressure_psi', quantity: 'pressure' },
  /* MAP keeps a fixed kPa and does NOT go through the pressure
   * quantity, even though it is plainly a pressure. The converter's
   * canonical pressure is psi and this signal arrives in kPa, so
   * handing it over would read 101 kPa as 101 psi - a sevenfold
   * error, displayed confidently, in the unit the user asked for. */
  { id: 'map', badge: 'MAP', name: 'Manifold pressure', signal: 'map_kpa', unit: 'kPa', dp: 0 },
  { id: 'boost', badge: 'BOOST', name: 'Boost', signal: 'boost_psi', quantity: 'pressure' },
  { id: 'volts', badge: 'VOLTS', name: 'Battery', signal: 'battery_voltage', unit: 'V', dp: 1 },
  { id: 'rpm', badge: 'RPM', name: 'Engine speed', signal: 'rpm', unit: '', dp: 0 },
  { id: 'speed', badge: 'SPEED', name: 'Road speed', signal: 'speed_mph', quantity: 'speed' },
  { id: 'fuel', badge: 'FUEL', name: 'Fuel level', signal: 'fuel_pct', unit: '%', dp: 0 },
];

export const READOUT_BY_ID = Object.fromEntries(
  READOUT_CATALOGUE.map((r) => [r.id, r])
);

/* What the cluster shipped with, so a dash that has never had the
 * grid touched looks exactly as it did before. */
export const READOUT_DEFAULTS = ['ect', 'iat', 'oilt', 'tps', 'oilp', 'map'];

/** How many readouts to show, from whatever the setting holds. */
export function readoutCount(stored) {
  /* Number(null) is 0 and finite, and Number('') is 0 too. A naive
   * Number() plus a finite check lets both through as a legitimate
   * zero, which clamps to one readout - a dash that silently shows a
   * single value is indistinguishable from one that has broken. This
   * is the same trap the tach scale fell into in #167, found here by
   * the test written against it. */
  let n;
  if (typeof stored === 'number') n = stored;
  else if (typeof stored === 'string' && stored.trim() !== '') n = Number(stored);
  else return READOUT_COUNT_DEFAULT;
  if (!Number.isFinite(n)) return READOUT_COUNT_DEFAULT;
  return Math.min(READOUT_MAX, Math.max(READOUT_MIN, Math.round(n)));
}

/* Which channels sit in the slots.
 *
 * Unknown ids are dropped rather than drawn, because an id that no
 * longer exists in the catalogue has no badge, no unit and no signal -
 * there is nothing honest to put in that slot. Short lists are topped
 * up from the defaults, skipping anything already chosen, so asking
 * for nine when six are stored fills the rest instead of leaving
 * three blanks the user cannot see to fix.
 */
export function readoutSlots(stored, count) {
  const n = readoutCount(count);
  const chosen = [];
  const seen = new Set();
  for (const id of Array.isArray(stored) ? stored : []) {
    if (READOUT_BY_ID[id] && !seen.has(id)) { seen.add(id); chosen.push(id); }
    if (chosen.length === n) return chosen;
  }
  for (const id of [...READOUT_DEFAULTS, ...READOUT_CATALOGUE.map((r) => r.id)]) {
    if (chosen.length === n) break;
    if (!seen.has(id)) { seen.add(id); chosen.push(id); }
  }
  return chosen;
}

/* How many go on each row.
 *
 * Balanced rather than filled: four readouts are two and two, not
 * three and a lone one hanging off the left. The eye reads a
 * lopsided last row as something having gone wrong, and at a glance
 * on a moving car that is a question the driver does not need.
 */
export function gridRows(n) {
  const count = readoutCount(n);
  const rows = Math.ceil(count / READOUT_GRID.maxCols);
  const base = Math.floor(count / rows);
  const extra = count % rows;
  return Array.from({ length: rows }, (_, r) => base + (r < extra ? 1 : 0));
}

/* Where each readout lands, centred both ways around the grid's own
 * anchor. Centring is what makes a count below nine look chosen
 * rather than truncated: three readouts sit in the middle of the zone
 * instead of clinging to the top-left corner of a grid that is mostly
 * empty. */
export function readoutPositions(n) {
  const { colPitch, rowPitch, cx, cy } = READOUT_GRID;
  const counts = gridRows(n);
  const rows = counts.length;
  return counts.flatMap((cols, r) => {
    const y = cy + (r - (rows - 1) / 2) * rowPitch;
    return Array.from({ length: cols }, (_, c) => ({
      x: cx + (c - (cols - 1) / 2) * colPitch,
      y,
    }));
  });
}
