/*
 * Turning chosen readout ids into something drawable.
 *
 * Hooks are called for the WHOLE catalogue, every render, in
 * catalogue order - not for the ids actually chosen. That looks
 * wasteful and is the only correct option: the chosen set changes
 * when the user edits the grid, and a hook list that changes length
 * between renders is the thing React cannot survive. A fixed list of
 * eleven costs nothing and can never go out of order.
 */

import { useVehicleSignal, useSignalIsAvailable } from '../contexts/VehicleDataContext';
import { useUnit } from '../lib/useUnit';
import { formatValue, unitLabel } from '../lib/units';
import { READOUT_CATALOGUE, READOUT_BY_ID } from './readouts';

export const READOUT_DASH = '- - - -';

/* A readout with no sender is dashes by construction, and that is
 * decided here rather than asked of the availability system. Asked
 * for a signal it has never heard of, that system answers UNKNOWN,
 * which counts as available - sensible for a real channel whose
 * status poll has not landed yet, wrong for a channel that does not
 * exist. Oil temperature would have reported live and then drawn
 * whatever `undefined` formats to. */
const valueFor = (entry, raw, live, units) => {
  if (!entry.signal || !live) return { value: READOUT_DASH, unit: units.label(entry) };
  if (!Number.isFinite(raw)) return { value: READOUT_DASH, unit: units.label(entry) };
  if (entry.quantity) {
    const unit = units.for(entry.quantity);
    return {
      value: formatValue(entry.quantity, raw, unit) ?? READOUT_DASH,
      unit: unitLabel(entry.quantity, unit),
    };
  }
  return { value: raw.toFixed(entry.dp ?? 0), unit: entry.unit };
};

export function useReadoutItems(ids) {
  /* One hook per quantity the catalogue can ask for, called
   * unconditionally for the same reason the signal hooks are. */
  const temperature = useUnit('temperature');
  const pressure = useUnit('pressure');
  const speed = useUnit('speed');
  const chosenUnit = { temperature, pressure, speed };

  const raw = {};
  const live = {};
  for (const entry of READOUT_CATALOGUE) {
    const key = entry.signal || '__no_sender';
    /* eslint-disable react-hooks/rules-of-hooks */
    raw[entry.id] = useVehicleSignal(key);
    live[entry.id] = useSignalIsAvailable(key);
    /* eslint-enable react-hooks/rules-of-hooks */
  }

  const units = {
    for: (q) => chosenUnit[q],
    label: (entry) => (entry.quantity
      ? unitLabel(entry.quantity, chosenUnit[entry.quantity])
      : entry.unit),
  };

  return ids
    .map((id) => READOUT_BY_ID[id])
    .filter(Boolean)
    .map((entry) => ({
      key: entry.id,
      badge: entry.badge,
      ...valueFor(entry, raw[entry.id], live[entry.id], units),
    }));
}
