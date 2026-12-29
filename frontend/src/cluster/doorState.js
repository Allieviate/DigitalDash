/**
 * What the cluster actually knows about each panel of the car.
 *
 * Today the answer is nothing. There is no door switch, hood switch
 * or trunk switch wired to FRANK, and backend/signals.py has no
 * signal for any of them - grep it. So every panel is UNKNOWN, and
 * the drawing has to say unknown rather than drawing a tidy closed
 * car.
 *
 * That distinction is the whole reason this module exists instead of
 * the component reading a boolean. A car drawn with crisp, confident
 * panel lines is a claim that those panels are shut, and we are not
 * in a position to make it - same rule as a gauge that must not park
 * its needle at zero when nothing is feeding it. Unknown is not off.
 *
 * When real switches arrive, they arrive here: give panelStates a
 * signals object with door_fl and friends, and the drawing starts
 * telling the truth without being touched.
 */

export const PANEL_UNKNOWN = 'unknown';
export const PANEL_CLOSED = 'closed';
export const PANEL_OPEN = 'open';

/** The panels a car this shape can open, in the order a human reads. */
export const PANEL_IDS = ['hood', 'door_fl', 'door_fr', 'door_rl', 'door_rr', 'trunk'];

/** The signal each panel would read, once one exists. */
export const PANEL_SIGNAL = {
  hood: 'hood_open',
  trunk: 'trunk_open',
  door_fl: 'door_fl_open',
  door_fr: 'door_fr_open',
  door_rl: 'door_rl_open',
  door_rr: 'door_rr_open',
};

/**
 * One panel's state.
 *
 * `available` is whether the signal is being fed at all. A missing
 * signal and a signal that has gone stale are the same answer here:
 * we do not know.
 */
export function panelState(value, available) {
  if (!available || typeof value !== 'boolean') return PANEL_UNKNOWN;
  return value ? PANEL_OPEN : PANEL_CLOSED;
}

/**
 * Every panel's state.
 *
 * `read(signalName)` returns `{ value, available }` for a signal, or
 * undefined when the cluster has no such signal - which is the case
 * for all six today. `notice` is a simulated notification, if the
 * demo is switched on; it opens the panel it names and nothing else.
 *
 * The simulated case is marked, not hidden: callers get `simulated`
 * so the drawing can say so. An unmarked invented warning is the one
 * thing this project has consistently refused to ship.
 */
export function panelStates(read, notice) {
  const out = {};
  for (const id of PANEL_IDS) {
    const got = typeof read === 'function' ? read(PANEL_SIGNAL[id]) : undefined;
    out[id] = got
      ? panelState(got.value, got.available)
      : PANEL_UNKNOWN;
  }
  if (notice && PANEL_IDS.includes(notice.id)) {
    out[notice.id] = PANEL_OPEN;
  }
  return out;
}

/**
 * Whether anything is feeding the drawing at all.
 *
 * Drives whether the car is drawn as something being watched or as
 * an outline that happens to be the right shape. A simulated notice
 * does not count - it is not a measurement.
 */
export function panelsSensed(read) {
  if (typeof read !== 'function') return false;
  return PANEL_IDS.some((id) => {
    const got = read(PANEL_SIGNAL[id]);
    return Boolean(got && got.available);
  });
}
