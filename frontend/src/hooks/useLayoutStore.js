import { useState, useCallback, useEffect, useRef } from 'react';

const STORAGE_KEY = 'frank-dash-layout';

/* Bumped to throw away a saved layout once.
 *
 * The owner had dragged widgets around while testing that saving
 * worked, and those offsets then rode through every update - one of
 * them was a 1.14 scale on the dials that looked for a while like a
 * rendering bug. His call: "I'm not worried about the layout being
 * saved. That should be up to the user. I was only testing the saved
 * layout to make sure it still functioned properly... any saved
 * layout nonsense that you see, go ahead and purge it."
 *
 * Saving still works and is still the user's to use. This only
 * discards what is stored when the version it was written under is
 * not the current one, so it happens once per bump rather than every
 * boot - and the next drag after it saves normally. */
const LAYOUT_VERSION = 2;
const VERSION_KEY = 'frank-dash-layout-version';

// localStorage.setItem is synchronous and blocks the main thread. The
// previous version wrote inside updateWidget, which EditableWidget
// calls on every pointer move, so a drag meant a JSON.stringify of the
// whole layout plus a disk write per frame. That is the jank you feel
// when moving a widget on the Pi.
//
// State still updates immediately, so dragging stays smooth. Only the
// persisting is throttled.
const WRITE_THROTTLE_MS = 300;

// Factory default layout — matches the CSS-driven positions exactly.
// Every widget starts at its natural CSS position (x:0, y:0) with no scaling or rotation.
// This ensures a consistent layout on first boot or after a reset, even with empty localStorage.
const WIDGET_IDS = [
  'shift-lights', 'digital-speed', 'gear-display', 'turn-left', 'turn-right',
  'coolant', 'oil-pressure', 'tachometer', 'speedometer',
  'fuel', 'battery', 'status',
  'warn-check_engine', 'warn-oil_pressure_warning', 'warn-high_coolant',
  'warn-low_fuel', 'warn-maintenance', 'warn-brake_warning', 'warn-abs_warning',
];

const DEFAULT_LAYOUT = Object.fromEntries(
  WIDGET_IDS.map(id => [id, { x: 0, y: 0, scale: 1, rotation: 0 }])
);

const writeLayout = (layout) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(layout));
  } catch {
    // Storage full or unavailable
  }
};

export function useLayoutStore() {
  const [layout, setLayout] = useState(() => {
    try {
      const storedVersion = Number(localStorage.getItem(VERSION_KEY));
      if (storedVersion !== LAYOUT_VERSION) {
        /* Written before the discard, not after. If the removal
           throws - storage full, private mode - the version is
           already current, so this cannot turn into a layout that
           gets wiped on every single boot. */
        localStorage.setItem(VERSION_KEY, String(LAYOUT_VERSION));
        localStorage.removeItem(STORAGE_KEY);
        return DEFAULT_LAYOUT;
      }
      const saved = localStorage.getItem(STORAGE_KEY);
      return saved ? JSON.parse(saved) : DEFAULT_LAYOUT;
    } catch {
      return DEFAULT_LAYOUT;
    }
  });

  const pendingRef = useRef(null);
  const timerRef = useRef(null);
  // Stops the initial mount from writing back what it just read.
  const dirtyRef = useRef(false);

  const flush = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (pendingRef.current === null) return;
    const pending = pendingRef.current;
    pendingRef.current = null;
    writeLayout(pending);
  }, []);

  const scheduleWrite = useCallback((next) => {
    pendingRef.current = next;
    if (timerRef.current) return;
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      flush();
    }, WRITE_THROTTLE_MS);
  }, [flush]);

  // Persist as a reaction to state, not as a side effect inside the
  // updater. Updater functions can run twice under StrictMode, which
  // would have meant double writes.
  useEffect(() => {
    if (!dirtyRef.current) return;
    scheduleWrite(layout);
  }, [layout, scheduleWrite]);

  // A kiosk losing power mid-drag should not lose the move. pagehide
  // fires on navigation and on tab teardown; the unmount cleanup
  // covers the rest.
  useEffect(() => {
    const onHide = () => flush();
    window.addEventListener('pagehide', onHide);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.removeEventListener('pagehide', onHide);
      document.removeEventListener('visibilitychange', onHide);
      flush();
    };
  }, [flush]);

  const saveLayout = useCallback((newLayout) => {
    // Explicit save (leaving edit mode, cancelling). Write now rather
    // than waiting out the throttle.
    dirtyRef.current = false;
    pendingRef.current = null;
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setLayout(newLayout);
    writeLayout(newLayout);
  }, []);

  const updateWidget = useCallback((id, transform) => {
    dirtyRef.current = true;
    setLayout(prev => ({ ...prev, [id]: { ...(prev[id] || {}), ...transform } }));
  }, []);

  const resetLayout = useCallback(() => {
    dirtyRef.current = false;
    pendingRef.current = null;
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setLayout(DEFAULT_LAYOUT);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch { /* ignore */ }
  }, []);

  const getWidgetTransform = useCallback((id) => {
    return layout[id] || { x: 0, y: 0, scale: 1, rotation: 0 };
  }, [layout]);

  return { layout, saveLayout, updateWidget, resetLayout, getWidgetTransform, flushLayout: flush };
}
