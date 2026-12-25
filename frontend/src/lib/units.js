/**
 * Per-quantity units: one place that decides how a number is shown.
 *
 * Replaces a single imperial/metric toggle that nothing read. Three
 * display sites had each decided for themselves - the cluster layout
 * converted to Fahrenheit, the Dashboard's coolant gauge showed raw
 * Celsius, and Live Diagnostics labelled Fahrenheit - so the same
 * signal appeared in different units on different screens.
 *
 * Per-quantity is also what was actually wanted: mph with Fahrenheit
 * and bar is a perfectly reasonable combination, and a single toggle
 * cannot express it.
 *
 * ## Canonical units
 *
 * Canonical is whatever the signal arrives as, which is mixed because
 * the ECU's broadcast is mixed: coolant_temp_c is Celsius,
 * oil_pressure_psi is psi, speed_mph is mph. Converting on the way in
 * would mean every consumer guessing what it had.
 *
 * Everything stored in code - thresholds especially - is canonical.
 * This is the part that is easy to get wrong: a threshold written in
 * display units reads as "warn above 215" in Celsius the moment
 * someone switches, which is a warning that will never fire.
 */

// What each quantity arrives as from the backend.
export const CANONICAL = {
  temperature: 'C',
  pressure: 'psi',
  speed: 'mph',
  // Distance has no picker of its own - it follows the speed unit,
  // the way a car does. Nobody wants km/h with an odometer in miles.
  distance: 'mi',
};

// Offered in settings, in the order shown.
export const UNIT_OPTIONS = {
  temperature: [
    { id: 'F', label: '°F' },
    { id: 'C', label: '°C' },
  ],
  pressure: [
    { id: 'psi', label: 'PSI' },
    { id: 'bar', label: 'BAR' },
    { id: 'kPa', label: 'kPa' },
  ],
  speed: [
    { id: 'mph', label: 'MPH' },
    { id: 'kph', label: 'KM/H' },
  ],
  // Present so unitLabel and convert work for it, but deliberately
  // not offered in the settings UI, which lists speed, temperature
  // and pressure explicitly.
  distance: [
    { id: 'mi', label: 'mi' },
    { id: 'km', label: 'km' },
  ],
};

/** The distance unit that goes with a speed unit. */
export const distanceUnitForSpeed = (speedUnit) => (speedUnit === 'kph' ? 'km' : 'mi');

// From canonical into each unit. Identity entries are deliberate -
// having every unit present means a lookup miss is a real bug rather
// than something that silently falls through to "no conversion".
const FROM_CANONICAL = {
  temperature: {
    C: (c) => c,
    F: (c) => c * 9 / 5 + 32,
  },
  pressure: {
    psi: (psi) => psi,
    bar: (psi) => psi * 0.0689476,
    kPa: (psi) => psi * 6.89476,
  },
  speed: {
    mph: (mph) => mph,
    kph: (mph) => mph * 1.609344,
  },
  distance: {
    mi: (mi) => mi,
    km: (mi) => mi * 1.609344,
  },
};

// How many decimals each unit deserves. Not cosmetic: bar reads 0-7
// where psi reads 0-100, so the same zero-decimal rounding that suits
// psi would show oil pressure as "4" for everything between 3.5 and
// 4.5 bar.
const DECIMALS = {
  temperature: { C: 0, F: 0 },
  pressure: { psi: 0, bar: 2, kPa: 0 },
  speed: { mph: 0, kph: 0 },
  distance: { mi: 0, km: 0 },
};

export const QUANTITIES = Object.keys(CANONICAL);

/** Settings key holding the chosen unit for a quantity. */
export const settingKey = (quantity) => `units_${quantity}`;

function assertKnown(quantity, unit) {
  const table = FROM_CANONICAL[quantity];
  if (!table) throw new Error(`unknown quantity: ${quantity}`);
  if (!(unit in table)) {
    throw new Error(`unknown unit for ${quantity}: ${unit}`);
  }
  return table;
}

/**
 * A canonical value in the requested unit, or null if there is no
 * value.
 *
 * Missing stays missing. Returning 0 here would hand every gauge a
 * plausible reading for a sensor that is not plumbed in, which is the
 * mistake the gauges were already cleaned of once.
 */
export function convert(quantity, value, unit) {
  const table = assertKnown(quantity, unit);
  if (value === null || value === undefined) return null;
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return table[unit](value);
}

/** The label shown next to a value, e.g. '°F'. */
export function unitLabel(quantity, unit) {
  assertKnown(quantity, unit);
  return UNIT_OPTIONS[quantity].find((o) => o.id === unit).label;
}

/**
 * A display string for a canonical value, or null if there is none.
 *
 * Returns null rather than a dash so the caller picks its own
 * placeholder - the cluster and the settings screens use different
 * ones.
 */
export function formatValue(quantity, value, unit) {
  const converted = convert(quantity, value, unit);
  if (converted === null) return null;
  return converted.toFixed(DECIMALS[quantity][unit]);
}

/**
 * The unit chosen for a quantity, falling back sensibly.
 *
 * Reads the per-quantity key, then migrates from the old single
 * imperial/metric setting if that is all there is, then defaults.
 * The migration matters because the old key is already saved on the
 * car and silently defaulting a metric user back to Fahrenheit would
 * look like the setting had been forgotten.
 */
export function resolveUnit(settings, quantity) {
  if (!FROM_CANONICAL[quantity]) {
    throw new Error(`unknown quantity: ${quantity}`);
  }
  const chosen = settings?.[settingKey(quantity)];
  if (chosen && chosen in FROM_CANONICAL[quantity]) return chosen;

  const legacy = settings?.units;
  if (legacy === 'metric') {
    return { temperature: 'C', pressure: 'bar', speed: 'kph', distance: 'km' }[quantity];
  }
  if (legacy === 'imperial') {
    return { temperature: 'F', pressure: 'psi', speed: 'mph', distance: 'mi' }[quantity];
  }

  // Imperial by default: the car is in Arizona and the owner works in
  // psi and Fahrenheit.
  return { temperature: 'F', pressure: 'psi', speed: 'mph', distance: 'mi' }[quantity];
}
