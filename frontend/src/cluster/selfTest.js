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

/*
 * The swept fill fraction, for clusters whose gauges are segmented
 * bars rather than needles.
 *
 * Track has no pivoting needle: its coolant and fuel gauges are rows
 * of marks that light as a fraction passes them. #239 gave it the
 * bulb check and left the sweep out, because there was nothing to
 * rotate - but a bar can sweep perfectly well by running its fill up
 * and back, which is what the real thing does at key-on.
 *
 * A separate context from the boolean above rather than widening
 * that one, so WarningLight and the lamp band keep reading a plain
 * flag and nothing else has to change.
 *
 * Defaults to null, meaning "not sweeping, use the real reading".
 */
export const SelfTestSweepContext = createContext(null);

export const useSelfTestSweep = () => useContext(SelfTestSweepContext);

/* 50ms, not a frame.
 *
 * The standing rule is no setState inside requestAnimationFrame -
 * written for a gauge pod being redrawn 120 times a second to rotate
 * one line. This is a different shape: a dozen short <line>s whose
 * stroke changes, and at 20 steps a second the whole sweep costs
 * thirty renders of a small group rather than ninety of a large one.
 * Stepped rather than smooth is also what a segmented bar does
 * anyway - it has no in-between states to show. */
export const SELF_TEST_SWEEP_STEP_MS = 50;
