/*
 * A saved layout is thrown away once, on a version bump.
 *
 * The owner had dragged widgets while testing that saving worked,
 * and those offsets rode through every update since - one was a 1.14
 * scale on the dials that looked for a while like a rendering bug.
 * His call: "any saved layout nonsense that you see, go ahead and
 * purge it... We want a fresh layout."
 *
 * Saving still works and is still his to use. This only discards
 * what is stored when the version it was written under is not the
 * current one.
 */

import { renderHook, act } from '../../testUtils/renderHook';
import { useLayoutStore } from '../useLayoutStore';

const KEY = 'frank-dash-layout';
const VERSION_KEY = 'frank-dash-layout-version';

beforeEach(() => localStorage.clear());
afterEach(() => localStorage.clear());

describe('the one-time purge', () => {
  it('throws away a layout saved under no version', () => {
    localStorage.setItem(KEY, JSON.stringify({ tachometer: { x: 5, y: 9, scale: 1.14 } }));
    renderHook(() => useLayoutStore());
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('records the version so it does not happen twice', () => {
    localStorage.setItem(KEY, JSON.stringify({ tachometer: { x: 5, y: 9 } }));
    renderHook(() => useLayoutStore());
    const v = localStorage.getItem(VERSION_KEY);
    expect(v).not.toBeNull();

    localStorage.setItem(KEY, JSON.stringify({ tachometer: { x: 1, y: 2 } }));
    renderHook(() => useLayoutStore());
    expect(localStorage.getItem(KEY)).not.toBeNull();
  });

  /* The version is written BEFORE the removal. If removeItem throws
     - storage full, private mode - the version is already current,
     so this cannot become a layout wiped on every boot. */
  it('keeps a layout saved under the current version', () => {
    renderHook(() => useLayoutStore());
    const v = localStorage.getItem(VERSION_KEY);
    const saved = { speedometer: { x: 3, y: 4, scale: 1, rotation: 0 } };
    localStorage.setItem(KEY, JSON.stringify(saved));
    localStorage.setItem(VERSION_KEY, v);

    const { result } = renderHook(() => useLayoutStore());
    expect(result.current.layout.speedometer).toEqual(saved.speedometer);
  });

  it('starts from defaults when nothing is stored at all', () => {
    const { result } = renderHook(() => useLayoutStore());
    expect(result.current.layout.tachometer).toEqual({ x: 0, y: 0, scale: 1, rotation: 0 });
  });
});
