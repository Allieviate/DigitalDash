import { useSourceStatus } from '../contexts/VehicleDataContext';

/*
 * What the dash knows about its own link to the ECU.
 *
 * This is a different question from any other tell-tale on the
 * cluster, and that is why it earns its own lamp. The MIL reports a
 * fault the ECU has found. This reports whether the ECU can be heard
 * at all.
 *
 * They are not redundant, because the MIL's own state arrives over
 * CAN. With the link down, a dark MIL does not mean "no fault" - it
 * means "unknown". Identical pixels, opposite conclusions. The link
 * lamp is what tells the driver whether to trust the other lamps.
 *
 * Five states, from the backend's LatchingCanSource:
 *
 *   checking    the bulb check at key-on, before anything is known
 *   live        frames arriving. The lamp is OUT - silence is the
 *               healthy signal, as with every other tell-tale
 *   simulating  the numbers are invented. Never goes quiet, because
 *               the hazard here is forgetting rather than failing
 *   absent      no ECU has ever been heard. Amber: wrong, not urgent
 *   lost        CAN was live and has gone. Red, and the gauges it fed
 *               should go unavailable with it - this is the dangerous
 *               one, because every needle is now showing the last
 *               thing it heard rather than the engine
 */

export const LINK = {
  CHECKING: 'checking',
  LIVE: 'live',
  SIMULATING: 'simulating',
  ABSENT: 'absent',
  LOST: 'lost',
};

// How each state presents. Colours follow the convention the rest of
// the car already uses, so no new vocabulary has to be learned:
// amber is attention, red is act now, and anything healthy is dark.
export const LINK_PRESENTATION = {
  [LINK.CHECKING]: { lamp: true, color: '#F59E0B', blink: false, label: 'ECU LINK' },
  [LINK.LIVE]: { lamp: false, color: null, blink: false, label: null },
  [LINK.SIMULATING]: { lamp: true, color: '#F59E0B', blink: true, label: 'SIM' },
  [LINK.ABSENT]: { lamp: true, color: '#F59E0B', blink: false, label: 'NO ECU' },
  [LINK.LOST]: { lamp: true, color: '#EF4444', blink: true, label: 'ECU LOST' },
};

/*
 * Map the backend's source status onto a link state.
 *
 * can_seen is the field that does the work. It latches true on the
 * first decoded frame and is never cleared, which is the only way to
 * tell "no ECU yet" from "the ECU stopped talking". On the wire those
 * are identical - no frames either way - and in a moving car they
 * could hardly be more different.
 */
export function deriveLinkState(sourceStatus) {
  if (!sourceStatus) return LINK.CHECKING;

  const source = sourceStatus.source;
  if (!source) return LINK.CHECKING;

  // The plain simulator, chosen deliberately. Not a fault.
  if (source.name === 'simulation') return LINK.SIMULATING;

  // The latching source reports its own verdict; prefer it.
  if (source.mode === 'simulation') return LINK.SIMULATING;
  if (source.mode === 'live') return LINK.LIVE;
  if (source.mode === 'stale') return LINK.LOST;

  // A plain CAN source without the latch: fall back to freshness.
  if (source.can_seen === false) return LINK.ABSENT;
  if (sourceStatus.fresh) return LINK.LIVE;
  return source.can_seen ? LINK.LOST : LINK.ABSENT;
}

export function useLinkState() {
  // useSourceStatus rather than useVehicleData: this lamp changes at
  // the poll interval at most, and useVehicleData would redraw it at
  // streaming rates for a battery voltage tick.
  return deriveLinkState(useSourceStatus());
}
