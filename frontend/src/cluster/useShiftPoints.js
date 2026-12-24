/**
 * The shift points, from settings, for every cluster.
 *
 * These existed as settings that only one of the two clusters read.
 * DashWidgets honoured yellow_shift, red_shift and redline; the hybrid
 * cluster used hardcoded constants in geometry.js and ignored them -
 * so changing your shift lights did nothing on the cluster that ships
 * as default.
 *
 * One hook, so a third cluster cannot quietly opt out the way the
 * second one did.
 */

import { useSettingsSelector } from '../contexts/SettingsContext';

// Matching DashWidgets' existing fallbacks rather than inventing new
// ones - two sets of defaults for one setting is how the coolant
// thresholds ended up disagreeing.
export const SHIFT_DEFAULTS = { yellow: 7000, red: 7800, redline: 8500 };

const num = (value, fallback) => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

export function useShiftPoints() {
  const yellow = useSettingsSelector((s) => num(s.yellow_shift, SHIFT_DEFAULTS.yellow));
  const red = useSettingsSelector((s) => num(s.red_shift, SHIFT_DEFAULTS.red));
  const redline = useSettingsSelector((s) => num(s.redline, SHIFT_DEFAULTS.redline));
  return { yellow, red, redline };
}
