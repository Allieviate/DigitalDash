import {
  nextCover,
  HOLD,
  CLEAR,
  COVER,
  COVER_TIMEOUT_MS,
  FADE_IN_MS,
  FADE_OUT_MS,
} from '../useScreenHandoff';

/*
 * This drives a black sheet over the instrument cluster, so the thing
 * worth testing is not the fade. It is every path that has to end
 * with the cluster visible.
 */

const T = 1_000_000;

describe('screen handoff', () => {
  test('nothing happening leaves the cluster visible', () => {
    expect(nextCover('idle', null, T).cover).toEqual(CLEAR);
  });

  test('autoapp starting covers the screen before its window appears', () => {
    // The point of acting on 'starting' rather than 'running': autoapp
    // takes seconds to map a window, and the dash has to already be
    // black by the time it does or the cut is visible.
    expect(nextCover('starting', null, T).cover).toEqual(COVER);
  });

  test('autoapp running keeps it covered', () => {
    expect(nextCover('running', T - 1000, T).cover).toEqual(COVER);
  });

  test('releasing holds, it does not fade up', () => {
    // autoapp is on its way out but still on screen. Fading up here
    // would brighten a cluster nobody can see, then cut to it at full
    // brightness - the exact hard cut this exists to remove.
    expect(nextCover('releasing', T - 1000, T).cover).toBe(HOLD);
  });

  test('releasing does not forget when the cover started', () => {
    // Otherwise the timeout clock would restart on the way out and a
    // wedged release could hold the cluster dark past its deadline.
    const started = T - 5000;
    expect(nextCover('releasing', started, T).coveredSince).toBe(started);
  });

  test('gone means the cluster comes back', () => {
    expect(nextCover('idle', T - 5000, T).cover).toEqual(CLEAR);
  });

  test('coming back clears the timeout clock', () => {
    expect(nextCover('idle', T - 5000, T).coveredSince).toBeNull();
  });

  test('the first covered poll starts the clock', () => {
    expect(nextCover('starting', null, T).coveredSince).toBe(T);
  });

  test('a later covered poll does not restart the clock', () => {
    // If it did, the timeout below could never fire: every poll would
    // push the deadline out by another quarter second.
    expect(nextCover('running', T - 8000, T).coveredSince).toBe(T - 8000);
  });

  test('covered too long uncovers anyway', () => {
    // The safety net. autoapp failed to start, or the launcher died,
    // or the file is lying. None of those are worth a black dash.
    const started = T - (COVER_TIMEOUT_MS + 1);
    expect(nextCover('running', started, T).cover).toEqual(CLEAR);
  });

  test('just inside the timeout stays covered', () => {
    const started = T - (COVER_TIMEOUT_MS - 1);
    expect(nextCover('running', started, T).cover).toEqual(COVER);
  });

  test('background uncovers the cluster', () => {
    // Android Auto connected but having handed the screen back. The
    // window is minimised, the cluster is visible, and the media slot
    // finally has something to draw - so the overlay must come off.
    expect(nextCover('background', T - 1000, T).cover).toEqual(CLEAR);
  });

  test('background clears the timeout clock', () => {
    // It is not a covered state, so it must not leave a clock running
    // that a later cover would inherit and trip early.
    expect(nextCover('background', T - 1000, T).coveredSince).toBeNull();
  });

  test('an unknown state is treated as nothing happening', () => {
    // A word this build does not know must not be able to black out
    // the cluster - including one written by a newer launcher.
    expect(nextCover('projecting', T - 1000, T).cover).toEqual(CLEAR);
    expect(nextCover('', null, T).cover).toEqual(CLEAR);
    expect(nextCover(undefined, null, T).cover).toEqual(CLEAR);
  });

  test('coming back is slower than going away', () => {
    // Losing the cluster is incidental; getting it back is the moment
    // worth easing, and it is the direction that was complained about.
    expect(FADE_IN_MS).toBeGreaterThan(FADE_OUT_MS);
  });

  test('both fades are short enough not to read as a stall', () => {
    expect(FADE_IN_MS).toBeLessThanOrEqual(1000);
    expect(FADE_OUT_MS).toBeLessThanOrEqual(1000);
  });

  test('the timeout outlasts a slow autoapp start', () => {
    // Lifting the overlay early would put the cluster back on screen
    // just in time to be cut away again, which is worse than the cut
    // this is removing.
    expect(COVER_TIMEOUT_MS).toBeGreaterThan(5000);
  });
});
