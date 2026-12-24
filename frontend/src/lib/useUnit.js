/**
 * The unit the person has chosen for a quantity.
 *
 * Thin on purpose: units.js stays free of React so its conversions
 * can be tested as plain functions, and this is the only bridge.
 */

import { useSettingsSelector } from '../contexts/SettingsContext';
import { resolveUnit } from './units';

export function useUnit(quantity) {
  // Returns a string, so the selector's equality check is stable and
  // this does not re-render on every settings write.
  return useSettingsSelector((s) => resolveUnit(s, quantity));
}
