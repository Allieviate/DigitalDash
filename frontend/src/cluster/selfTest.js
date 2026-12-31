import { createContext, useContext, useEffect } from 'react';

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
 * The startup sweep for clusters whose gauges are segmented bars
 * rather than needles.
 *
 * Track has no pivoting needle: its coolant and fuel gauges are rows
 * of marks that light as a fraction passes them. #239 gave it the
 * bulb check and left the sweep out; #245 added the sweep and drove
 * it with state, 20 steps a second.
 *
 * THAT WAS THE BUG, and the reasoning behind it is worth keeping
 * because it was plausible. The standing rule is no setState inside
 * an animation loop, written for a gauge pod redrawn 120 times a
 * second to rotate one line. #245 argued a dozen short <line>s at 20
 * steps a second was a different shape. It counted the elements that
 * CHANGE. React re-renders the component, and Track's is 370 SVG
 * elements - so the sweep asked for about 7,400 element
 * reconciliations a second, during the busiest moment of the Pi's
 * boot. In a warm x86 container that is invisible. On the real panel
 * the owner saw no animation at all.
 *
 * So it is driven the way the needles are: the marks hand up refs,
 * and the sweep writes their stroke attribute. 28 attribute writes a
 * step instead of a tree, and no render at all.
 */
export const SelfTestSweepContext = createContext(null);

/* 50ms, not a frame. A segmented bar has no in-between states to
   show, so driving it per frame would be writing the same values
   repeatedly. */
export const SELF_TEST_SWEEP_STEP_MS = 50;

const LIT = '#FFFFFF';
const UNLIT = '#1e1e26';
const DANGER_LIT = '#ff2a1a';

/*
 * Paints one step of the sweep onto the given mark elements.
 *
 * Reads each mark's own data-fill-at, so the arithmetic lives with
 * the mark rather than being duplicated here, and restores
 * data-rest at the end - the colour React last decided on, which is
 * the real reading. Restoring to a computed value instead would be
 * this file guessing at what the gauge says.
 */
export const paintSweep = (nodes, frac) => {
  if (!nodes) return;
  for (const el of nodes) {
    if (!el) continue;
    if (frac === null) {
      const rest = el.getAttribute('data-rest');
      if (rest) el.setAttribute('stroke', rest);
      continue;
    }
    if (el.getAttribute('data-danger') === '1') {
      /* Danger marks light for the whole sweep, for the same reason
         the lamps do: a bulb check claims the mark CAN light, not
         that anything is wrong. */
      el.setAttribute('stroke', DANGER_LIT);
      continue;
    }
    const at = Number(el.getAttribute('data-fill-at'));
    el.setAttribute('stroke', Number.isFinite(at) && at <= frac + 1e-9 ? LIT : UNLIT);
  }
};

/*
 * Subscribes a set of mark refs to the sweep.
 *
 * The context carries a SUBSCRIBE FUNCTION, not a number. A number
 * would have to change on the provider to be delivered, which is
 * the re-render this is avoiding - the function is stable, so the
 * provider renders once and the sweep reaches the marks without
 * React being involved again.
 *
 * Takes the refs rather than returning a value, so that a consumer
 * physically cannot re-render on the sweep.
 */
export const useSelfTestSweep = (nodeRef) => {
  const subscribe = useContext(SelfTestSweepContext);
  useEffect(() => {
    if (!subscribe || !nodeRef) return undefined;
    /* The nodes are read at paint time, not at subscribe time: refs
       are still being filled in while this effect runs. */
    return subscribe((frac) => paintSweep(Object.values(nodeRef.current || {}).flat(), frac));
  }, [subscribe, nodeRef]);
};


/*
 * Running the self-test on demand.
 *
 * The startup check happens once, seven and a half seconds into a
 * boot, and lasts under three seconds. That is a terrible thing to
 * debug: every observation costs a reboot, and the owner and I have
 * now disagreed three times about whether Track's sweep runs at all,
 * because he can only ever see it once and I can only ever see it in
 * a container.
 *
 * So it can be asked for. A listener in the hook restarts the whole
 * sequence; a control on the About page fires it. That turns "I
 * don't think it's working" into something either of us can watch as
 * many times as we like, on the hardware that matters.
 *
 * A module-level set rather than a context, because the thing firing
 * it is on another screen entirely and routing a callback from the
 * About page down into whichever cluster happens to be mounted would
 * mean threading it through everything in between.
 */
const runListeners = new Set();

export const onSelfTestRequested = (fn) => {
  runListeners.add(fn);
  return () => runListeners.delete(fn);
};

/* Returns how many clusters picked it up - zero means nothing is
   listening, which is itself worth showing rather than silently
   doing nothing. */
export const requestSelfTest = () => {
  for (const fn of runListeners) fn();
  return runListeners.size;
};
