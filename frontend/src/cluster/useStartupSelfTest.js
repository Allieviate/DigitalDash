import { useCallback, useEffect, useRef, useState } from 'react';
/* gaugeAngle, not Retro89Cluster's needleAngleFor.
 *
 * They compute the same thing, and the import was the cheaper-looking
 * one at the time. It also meant this hook pulled in a whole cluster
 * component - which did not matter while only the Default Layout ran
 * the self-test, and did the moment Track did: Track's import graph
 * grew the Default Layout's gauge pod and its dial notice, neither of
 * which it draws. Found by the cross-layout guard, which reported
 * gaugeNotice reaching a cluster that has no dial to paint it on.
 *
 * gaugeAngle is also the better of the two: it guards a max of zero
 * or a non-finite value, where needleAngleFor divides straight
 * through and returns NaN. */
import { gaugeAngle } from './analogGauge';
import { onSelfTestRequested,
  SELF_TEST_SWEEP_MS, SELF_TEST_HOLD_MS, SELF_TEST_SETTLE_MS,
  SELF_TEST_SWEEP_STEP_MS } from './selfTest';

/*
 * The cluster proving itself, on the cluster you actually drive with.
 *
 * This used to be a screen of its own: BootSequence had a `sweep`
 * phase that mounted a tach pod and a row of lamps purely to animate
 * them, then threw both away and handed over to the real dash. The
 * owner's objection was the right one - "move that gauge sweep and
 * bulb check to the actual gauges and bulbs that are on the dash" -
 * and it is what a factory cluster does. The instrument that sweeps
 * is the instrument being checked. A replica sweeping next door
 * proves nothing about the one you then drive away watching.
 *
 * It also deletes the phase rather than shortening it: roughly two
 * seconds off a boot that was long enough to sit through.
 *
 * REFS, NOT STATE
 *
 * Same reason the old boot sweep ended up this way. Two state values
 * set inside requestAnimationFrame is a hundred-odd re-renders a
 * second, each redrawing a full pod - face, ticks, numerals, notice
 * and all - to rotate one line. On a Pi already driving 1920x720
 * that stutters, on the first thing anybody sees. React renders the
 * pods once; this sets a transform on the needle nodes and touches
 * nothing else.
 *
 * ANGLES FROM THE POD'S OWN FORMULA
 *
 * gaugeAngle is what the pod's own helper uses to place the needle for a
 * value, so the sweep runs to exactly where the last numeral is - on
 * whatever the tach and speedo are currently set to. The old one ran
 * between fixed degrees over fixed artwork and stopped short of, or
 * past, the real top whenever those settings changed.
 */
export const useStartupSelfTest = () => {
  const [active, setActive] = useState(true);
  /* Bumped to run the whole sequence again on request - see
     onSelfTestRequested. The effect below keys off it, so a bump
     tears the old run down (clearing its timers and restoring the
     needles) and starts a clean one. */
  const [runId, setRunId] = useState(0);

  /* Someone asked for the check to run again. Bumping runId tears
     the current sequence down through the effect's own cleanup -
     timers cleared, needle transitions restored - and starts a
     fresh one, so a second request mid-run cannot leave two sweeps
     fighting over the same nodes. */
  useEffect(() => onSelfTestRequested(() => {
    setActive(true);
    setRunId((n) => n + 1);
  }), []);
  /* The same out-and-back journey the needles make, as a fraction,
     for clusters whose gauges are segmented bars.
   
     Pushed to subscribers rather than held in state. #245 held it in
     state and stepped it 20 times a second, which re-rendered the
     whole cluster - 370 SVG elements on Track - at every step. The
     subscribe function is stable, so the provider renders once. */
  const sweepSubs = useRef(new Set());
  const subscribe = useCallback((fn) => {
    sweepSubs.current.add(fn);
    return () => sweepSubs.current.delete(fn);
  }, []);
  const pushSweep = (frac) => { for (const fn of sweepSubs.current) fn(frac); };
  const tachNeedle = useRef(null);
  const speedoNeedle = useRef(null);

  useEffect(() => {
    let frame = null;
    const nodes = [tachNeedle.current, speedoNeedle.current].filter(Boolean);

    /* The pods animate their needles in normal running, so a sweep
       driven frame by frame would be fighting a CSS transition the
       whole way. Taken off for the duration and restored at the end,
       the same way the old sweep did it. */
    const saved = nodes.map((n) => n.style.transition);
    nodes.forEach((n) => { n.style.transition = 'none'; });

    const point = (node, frac) => {
      if (node) node.style.transform = `rotate(${gaugeAngle(frac, 1)}deg)`;
    };

    let settle = null;
    let start = null;
    const animate = (now) => {
      if (start === null) start = now;
      const progress = Math.min((now - start) / SELF_TEST_SWEEP_MS, 1);
      /* Out over the first half, back over the second, eased at each
         end so it settles rather than stopping dead. */
      const leg = progress < 0.5 ? progress * 2 : 1 - (progress - 0.5) * 2;
      const eased = 1 - Math.pow(1 - leg, 3);
      point(tachNeedle.current, eased);
      point(speedoNeedle.current, eased);
      if (progress < 1) frame = requestAnimationFrame(animate);
    };
    frame = requestAnimationFrame(animate);

    /* Stepped at 50ms rather than per frame - see the note on
       SELF_TEST_SWEEP_STEP_MS. A segmented bar has no in-between
       states, so a smooth drive would be redrawing it to show the
       same thing. */
    const stepStart = Date.now();
    const stepper = setInterval(() => {
      const progress = Math.min((Date.now() - stepStart) / SELF_TEST_SWEEP_MS, 1);
      const leg = progress < 0.5 ? progress * 2 : 1 - (progress - 0.5) * 2;
      pushSweep(1 - Math.pow(1 - leg, 3));
      if (progress >= 1) clearInterval(stepper);
    }, SELF_TEST_SWEEP_STEP_MS);

    const done = setTimeout(() => {
      /*
       * Travel to the live reading, rather than letting go of it.
       *
       * Clearing the inline transform here was the bug. React's
       * virtual value for that style never changed while the sweep
       * ran, so React does not re-apply it on the next render - the
       * needle was left with no transform at all, resting at zero,
       * until the next rpm tick finally differed and snapped it
       * across the dial in the pod's ordinary 100ms.
       *
       * So the inline transform stays, and is set to where React
       * already means the needle to be: data-angle, which the pod
       * publishes for exactly this. A longer transition carries it
       * there, and the needle arrives at the value the DOM and React
       * now agree on. Nothing has to be cleared, and the first real
       * rpm change overwrites it in the ordinary way.
       */
      nodes.forEach((n) => {
        const live = Number(n.getAttribute('data-angle'));
        n.style.transition = `transform ${SELF_TEST_SETTLE_MS}ms ease-out`;
        if (Number.isFinite(live)) n.style.transform = `rotate(${live}deg)`;
      });
      /* The lamps go out now; the needles do NOT hand back yet.
       
         setActive(false) used to fire here, and that was the other
         half of the snap. Flipping it re-renders the pod with
         React's own style back on the needle - transform plus its
         ordinary 100ms transition - WHILE the 800ms settle is still
         travelling. The browser keeps the same destination but
         retimes the journey to 100ms, so the needle arrives in a
         tenth of the time it was given. Measured smooth here because
         the distance left to travel was small; on a loaded Pi, where
         the starved frame loop leaves the needle further out, the
         same retime is a jump across the dial.
       
         So the pod keeps its hands off until the travel is done,
         and React resumes at the angle the needle has actually
         reached. */
      pushSweep(null);

      settle = setTimeout(() => {
        nodes.forEach((n, i) => { n.style.transition = saved[i] || ''; });
        setActive(false);
      }, SELF_TEST_SETTLE_MS);
    }, SELF_TEST_HOLD_MS);

    return () => {
      if (frame !== null) cancelAnimationFrame(frame);
      clearTimeout(done);
      clearInterval(stepper);
      if (settle !== null) clearTimeout(settle);
      /* Unmount is the one case where clearing IS right: the pods are
         going away with it, so there is no React angle to agree with
         and nothing left to look wrong. */
      nodes.forEach((n, i) => {
        if (!n) return;
        n.style.transform = '';
        n.style.transition = saved[i] || '';
      });
    };
  }, [runId]);   // a bump reruns the whole sequence; see onSelfTestRequested

  return { active, subscribeSweep: subscribe, tachNeedle, speedoNeedle };
};
