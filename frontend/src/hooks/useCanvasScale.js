import { useEffect, useState } from 'react';

/*
 * Fit a fixed design canvas to whatever screen the dash is plugged into.
 *
 * The cluster is laid out against a canvas of known size - 1920x720 for
 * the panel going in the car - and this returns the factor that makes
 * that canvas fit the real viewport. One transform on the wrapper then
 * scales everything inside it together, so proportions hold on any
 * display.
 *
 * It replaces a hard-coded rule in App.css:
 *
 *     #root { width: 1920px; height: 1200px; }
 *
 * with the comment "Force the React root to be exactly your screen
 * resolution". That was true for the 1920x1200 display this was
 * scaffolded on and wrong for every screen since: on a 1920x1080 Pi it
 * put 120px of cluster - the whole warning lamp row - below the bottom
 * edge. The workaround was setting Chromium's zoom to 90%, which is
 * 1080/1200 exactly. Browser zoom lives in the profile, is per-origin,
 * and does nothing for a third screen size, so the scaling belongs
 * here instead.
 *
 * Fit, never fill. Scale is the SMALLER of the two ratios, so the
 * canvas always fits whole and the leftover shows as letterbox bars. A
 * speedometer that is not round reads as broken, and stretching to
 * fill would do exactly that.
 */

export const CANVAS_PRESETS = {
  // The panel going in the car: 12.3" LG LA123WF1-SL01.
  panel: { width: 1920, height: 720, label: '12.3" panel (1920x720)' },
  // What the layout was originally built against.
  tall: { width: 1920, height: 1200, label: 'Tall monitor (1920x1200)' },
  // A plain desktop monitor, for bench work.
  monitor: { width: 1920, height: 1080, label: 'Monitor (1920x1080)' },
};

export const DEFAULT_CANVAS = CANVAS_PRESETS.panel;

export function useCanvasScale(width, height) {
  const [scale, setScale] = useState(() => computeScale(width, height));

  useEffect(() => {
    const update = () => setScale(computeScale(width, height));
    update();

    window.addEventListener('resize', update);
    // A screen change or a rotation does not always fire resize on
    // Chromium under X, and the dash outlives any one display - it is
    // moved between a bench monitor and the panel.
    window.addEventListener('orientationchange', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
    };
  }, [width, height]);

  return scale;
}

function computeScale(width, height) {
  if (typeof window === 'undefined') return 1;
  if (!width || !height) return 1;
  return Math.min(window.innerWidth / width, window.innerHeight / height);
}
