import { useEffect, useRef } from 'react';
import { useVehicleSignal } from '../contexts/VehicleDataContext';

/**
 * Ease a signal toward its latest value at frame rate, without
 * re-rendering anything.
 *
 * Two facts force this shape.
 *
 * KPro cycles its packets at 100Hz across ten identifiers, so any one
 * channel lands at roughly 14Hz. The panel draws at 60. Painting the
 * raw value steps the gauge fourteen times a second, and on a bar of
 * eighty cells that reads as the thing stuttering rather than moving.
 *
 * And easing a value through React state would re-render sixty times
 * a second. That is exactly what had the boot screen running at 25fps
 * before it was rewritten - setState inside requestAnimationFrame is
 * the same mistake wearing a different hat.
 *
 * So the eased value lives in a ref and is handed to a callback that
 * writes straight to the DOM. No state, no render, no reconciliation.
 *
 * `apply` is called every frame, including frames where nothing
 * changed; it is expected to be cheap and to no-op on its own when
 * the value has not moved enough to matter.
 */
export function useSmoothedSignal(signalKey, apply, options = {}) {
  const { tau = 0.09, epsilon = 0.5, fallback = 0 } = options;

  const target = useVehicleSignal(signalKey);

  // Refs so the animation loop never has to be torn down and rebuilt
  // when the target or the callback changes - which is every frame.
  const targetRef = useRef(target);
  targetRef.current = target;
  const applyRef = useRef(apply);
  applyRef.current = apply;

  const valueRef = useRef(Number.isFinite(target) ? Number(target) : fallback);

  useEffect(() => {
    let frame = null;
    let last = null;

    const tick = (now) => {
      if (last === null) last = now;
      // Clamped: a backgrounded tab resumes with a huge delta, and
      // without this the gauge would snap rather than sweep.
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;

      const t = Number(targetRef.current);
      if (Number.isFinite(t)) {
        const k = 1 - Math.exp(-dt / tau);
        const next = valueRef.current + (t - valueRef.current) * k;
        // Snap the last fraction, otherwise an exponential approach
        // never actually arrives and the gauge creeps forever.
        valueRef.current = Math.abs(t - next) < epsilon ? t : next;
      }

      applyRef.current(valueRef.current);
      frame = requestAnimationFrame(tick);
    };

    frame = requestAnimationFrame(tick);
    return () => {
      if (frame !== null) cancelAnimationFrame(frame);
    };
  }, [tau, epsilon]);

  return valueRef;
}

export default useSmoothedSignal;
