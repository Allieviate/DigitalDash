import { useEffect, useRef, useState } from 'react';
import { needleAngleFor } from '../components/hmi/Retro89Cluster';
import { SELF_TEST_SWEEP_MS, SELF_TEST_HOLD_MS } from './selfTest';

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
 * needleAngleFor is what the pod uses to place the needle for a
 * value, so the sweep runs to exactly where the last numeral is - on
 * whatever the tach and speedo are currently set to. The old one ran
 * between fixed degrees over fixed artwork and stopped short of, or
 * past, the real top whenever those settings changed.
 */
export const useStartupSelfTest = () => {
  const [active, setActive] = useState(true);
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
      if (node) node.style.transform = `rotate(${needleAngleFor(frac, 1)}deg)`;
    };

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

    const done = setTimeout(() => {
      /* Hand the needles back to React before the lamps go out.
         Clearing the inline transform is what lets the pod's own
         rendered angle take over again; leaving it would freeze both
         needles at rest no matter what the car was doing. */
      nodes.forEach((n, i) => {
        n.style.transform = '';
        n.style.transition = saved[i] || '';
      });
      setActive(false);
    }, SELF_TEST_HOLD_MS);

    return () => {
      if (frame !== null) cancelAnimationFrame(frame);
      clearTimeout(done);
      nodes.forEach((n, i) => {
        if (!n) return;
        n.style.transform = '';
        n.style.transition = saved[i] || '';
      });
    };
  }, []);

  return { active, tachNeedle, speedoNeedle };
};
