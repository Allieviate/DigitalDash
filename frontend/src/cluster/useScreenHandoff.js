import { useEffect, useRef, useState } from 'react';
import { API_URL } from '../apiUrl';

/* Four times a second. The endpoint behind this reads one short file,
 * which is the whole reason it exists separately from /api/androidauto
 * - that one spawns three systemctl processes per call and polling it
 * at this rate would cost the cluster frames.
 *
 * The rate is what bounds how long the screen sits black after autoapp
 * dies: its window vanishes the instant it is killed, and the dash
 * cannot start fading up until it next asks. */
export const POLL_MS = 250;

/* Long enough to read as deliberate, short enough not to feel like a
 * stall. Down is quicker than up because the cluster is on its way
 * out either way, while coming back is the moment worth easing. */
export const FADE_OUT_MS = 450;
export const FADE_IN_MS = 650;

/* The dash must never be stuck behind a black overlay.
 *
 * Everything here reacts to a hint written to a world-writable file by
 * a script that can be killed before it tidies up. None of it is
 * allowed to hold the instrument cluster dark: if the screen has been
 * covered this long with no sign of autoapp actually having it, the
 * overlay comes off regardless of what the file says.
 *
 * Generous, because a slow Pi genuinely can take several seconds to
 * get autoapp's window up, and lifting the overlay early would put the
 * cluster back on screen just in time to be cut away again. */
export const COVER_TIMEOUT_MS = 12000;

/* States in which autoapp is actually over the top of the cluster.
 *
 * 'background' is deliberately not here. That is Android Auto still
 * connected but having handed the screen back - its Exit button - with
 * its window minimised. The cluster is visible and the phone is
 * attached, which is the one combination in which the media slot has
 * anything to show, so the overlay comes off. */
const COVERED = new Set(['starting', 'running']);

/* Returned in place of a target when the overlay should be left
 * exactly as it is. */
export const HOLD = null;

export const CLEAR = { opacity: 0, ms: FADE_IN_MS };
export const COVER = { opacity: 1, ms: FADE_OUT_MS };

/**
 * What the overlay should do next, given what the launcher reports.
 *
 * Split out from the hook and kept pure so the decisions can be tested
 * without a clock or a network: every rule here is about failing
 * towards a visible cluster, and that is worth testing directly.
 *
 * `coveredSince` is when the screen was first reported covered, or
 * null. It is threaded through rather than read from a closure so a
 * test can drive the timeout without waiting twelve seconds.
 */
export function nextCover(state, coveredSince, now) {
  if (COVERED.has(state)) {
    const since = coveredSince === null ? now : coveredSince;
    /* Covered for implausibly long. Something is wrong - autoapp
     * failed to start, the launcher died, the file is a lie - and
     * none of those are worth a black instrument cluster. */
    if (now - since > COVER_TIMEOUT_MS) {
      return { cover: CLEAR, coveredSince: since };
    }
    return { cover: COVER, coveredSince: since };
  }

  /* autoapp on its way out but still on screen. Hold: the overlay is
   * already down and the dash is behind it. Fading up now would
   * brighten a cluster nobody can see, and then cut to it at full
   * brightness anyway - which is the hard cut this exists to remove. */
  if (state === 'releasing') {
    return { cover: HOLD, coveredSince };
  }

  return { cover: CLEAR, coveredSince: null };
}

/**
 * How dark the screen should be while autoapp takes it or gives it
 * back.
 *
 * There is no compositor on a kiosk Pi, so X cannot cross-fade two
 * separate applications: autoapp's window simply appears over the
 * browser and later disappears. What can be done is a dip through
 * black at both ends. Both screens are already black, so a fade down
 * before the cut and up after it reads as one transition rather than
 * two hard cuts - and the cut itself happens while the screen is
 * black, where there is nothing to see.
 *
 * Returns the target opacity of a black overlay and the duration to
 * reach it, so the caller animates with CSS rather than per-frame
 * state. Nothing here runs a timer against the animation; it sets a
 * target and lets the compositor get there.
 */
export function useScreenHandoff() {
  const [cover, setCover] = useState(CLEAR);
  /* Reported alongside the overlay because the Android Auto
   * button needs it: it exists only while a phone is connected
   * and has handed the screen over. Two polls of the same
   * endpoint for two consumers would be wasteful and could
   * disagree with each other. */
  const [state, setState] = useState('idle');
  const coveredSince = useRef(null);

  useEffect(() => {
    let cancelled = false;

    const read = async () => {
      let reported = 'idle';
      try {
        const response = await fetch(`${API_URL}/api/androidauto/handoff`);
        if (!response.ok) throw new Error(String(response.status));
        const data = await response.json();
        reported = data?.state ?? 'idle';
      } catch {
        /* A backend that stopped answering is not a reason to black
         * out the cluster. Unreachable reads as idle, which lifts the
         * overlay - the failure mode is the dash visible, never the
         * dash hidden. */
        reported = 'idle';
      }
      if (cancelled) return;
      setState(reported);

      const next = nextCover(reported, coveredSince.current, Date.now());
      coveredSince.current = next.coveredSince;
      if (next.cover !== HOLD) setCover(next.cover);
    };

    read();
    const timer = setInterval(read, POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  return { ...cover, state };
}

export default useScreenHandoff;
