import { useEffect, useState } from 'react';
import { API_URL } from '../apiUrl';

/* Distance events arrive from the phone roughly once a second, so
 * there is nothing to gain by asking faster. */
const POLL_MS = 1000;

/* How many polls in a row may fail before the arrow comes down.
 *
 * One dropped request should not blank the screen, so this is not 1.
 * But it is small, and that is the point: this is the opposite of the
 * odometer, which keeps its last reading when a poll fails because
 * the miles already driven did not stop existing. Guidance is not
 * like that. "Turn left in 200 feet" stops being true almost
 * immediately, and goes on looking exactly as authoritative as it did
 * when it was true. If we cannot reach the backend, we do not know
 * what the turn is, and the honest display of not knowing is nothing
 * at all. */
const FAILURES_BEFORE_CLEARING = 3;

/**
 * Turn-by-turn guidance from Android Auto, or null.
 *
 * Null covers every case that is not live guidance: no phone, a phone
 * not navigating, rerouting, a stalled event stream, a backend that
 * stopped answering. The cluster does not need to tell most of those
 * apart - it needs to know whether there is a turn to draw - so they
 * all arrive here the same way, and `status` carries the detail for
 * the one case worth captioning.
 */
export function useNavigation() {
  const [nav, setNav] = useState({ guidance: null, status: 'unknown' });

  useEffect(() => {
    let cancelled = false;
    let failures = 0;

    const read = async () => {
      try {
        const response = await fetch(`${API_URL}/api/navigation`);
        if (!response.ok) throw new Error(String(response.status));
        const data = await response.json();
        if (cancelled) return;
        failures = 0;
        setNav(data);
      } catch {
        if (cancelled) return;
        failures += 1;
        if (failures >= FAILURES_BEFORE_CLEARING) {
          setNav({ guidance: null, status: 'unknown' });
        }
      }
    };

    read();
    const timer = setInterval(read, POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  return nav;
}

export default useNavigation;
