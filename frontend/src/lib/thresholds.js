/**
 * Warning thresholds, in canonical units.
 *
 * Canonical because a threshold written in display units becomes
 * nonsense the moment someone changes that setting: "warn above 215"
 * read as Celsius is a warning that will never fire, on the one
 * reading where never firing matters most.
 *
 * ## Why these numbers, and what changed
 *
 * These were duplicated, and the duplicates disagreed. Live
 * Diagnostics warned for coolant above 215F (101.7C) and the
 * Dashboard's coolant gauge warned above 90C - the same signal, the
 * same dash, two different warning points.
 *
 * Unified on the Live Diagnostics set, which was written as "the
 * mechanic's thresholds for a K24". 90C is normal running temperature
 * for this engine, so a warning there fires during ordinary driving,
 * and a light that is on all the time is a light nobody reads.
 *
 * Expressed in Celsius with one decimal because that is exactly what
 * the Fahrenheit numbers convert to - the intent is the round
 * Fahrenheit figure, and the comment is the record of that.
 */

export const THRESHOLDS = {
  // 215F warn, 225F danger
  coolant: { quantity: 'temperature', warnAbove: 101.7, dangerAbove: 107.2 },
  // 105F warn, 115F danger
  iat: { quantity: 'temperature', warnAbove: 40.6, dangerAbove: 46.1 },
  // psi is canonical for pressure, so these are unchanged
  oilPressure: { quantity: 'pressure', warnBelow: 25, dangerBelow: 15 },
  // Volts are volts; no quantity, no conversion.
  battery: { warnBelow: 12.5, dangerBelow: 12.0 },
};

/** Highest value a gauge's bar should represent, canonical. */
export const GAUGE_MAX = {
  coolant: 120,      // C
  oilPressure: 100,  // psi
};
