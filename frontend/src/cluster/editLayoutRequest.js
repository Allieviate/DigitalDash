/*
 * "Edit layout", asked for from the settings panel.
 *
 * The pencil used to live in the dash's top-right corner, which cost
 * two things. It took a lamp's worth of room out of the telltale row
 * - the row is padded to clear it - and it sat one stray thumb away
 * from edit mode on a touchscreen in a car. That second cost was not
 * hypothetical: a saved 1.14 scale on the dials rode through every
 * update for days and looked like a rendering bug until it was
 * traced back to an accidental drag.
 *
 * Entering edit mode now happens from the Cluster tab, where picking
 * a layout already happens. Leaving it still happens on the dash,
 * because the edit toolbar is already there with Save, Reset and
 * Cancel - and a mode you can enter but not obviously leave is worse
 * than the stray tap.
 *
 * This is a two-listener event rather than lifted state: the panel
 * has to close AND the cluster has to switch mode, and those live in
 * different components with no path between them. Lifting editMode
 * to App would thread a prop through every cluster for one button.
 */

const listeners = new Set();

/** Ask the cluster to enter edit mode, and the settings panel to go. */
export function requestEditLayout() {
  for (const fn of [...listeners]) fn();
}

/** Returns an unsubscribe, for an effect's cleanup. */
export function onEditLayoutRequest(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/* Tests mount and unmount repeatedly; a leaked listener from one
   would fire into an unmounted tree in the next. */
export function _resetEditLayoutListeners() {
  listeners.clear();
}
