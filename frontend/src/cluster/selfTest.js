import { createContext, useContext } from 'react';

/*
 * The startup self-test, as a flag the whole cluster can see.
 *
 * WHY A CONTEXT RATHER THAN A PROP
 *
 * The lamps are rendered from four places on the Default Layout
 * alone - the top row, both overflow halves, and the slots between
 * the side gauges - plus Track's band. Threading a prop through all
 * of them is five chances to miss one, and a bulb check with one
 * dark lamp is worse than none: that lamp looks tested and fine.
 * WarningLight reads this itself, so every lamp on every cluster is
 * covered by one line.
 *
 * DEFAULTS TO FALSE
 *
 * Nothing outside a provider is ever in a self-test, so a component
 * rendered in a test, or on a cluster that has not been taught about
 * this, behaves exactly as before.
 */
export const SelfTestContext = createContext(false);

export const useSelfTest = () => useContext(SelfTestContext);

/* How long everything stays lit, and how long the needles take to go
   out and come back. Real clusters hold the lamps for a beat after
   the needles settle, which is what the extra 400ms is. */
export const SELF_TEST_SWEEP_MS = 1500;
export const SELF_TEST_HOLD_MS = 1900;

/* How long the needles take to travel from rest to whatever the car
   is actually doing, once the sweep lets go.
   
   The owner, watching it on the Pi's own panel: "it'll go do the
   sweep, but then it'll snap to the simulation. When there should be
   a smooth transition, because in all reality, that would break a
   fucking needle... It's going to go up to that number that you're
   revving at."
   
   Right on both counts. A real needle has mass and cannot teleport,
   and the 100ms the pod uses for ordinary updates is tuned for small
   changes between frames, not for a full-dial journey from rest. */
export const SELF_TEST_SETTLE_MS = 800;
