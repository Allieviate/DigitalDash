import { useEffect, useState } from 'react';
import { API_URL } from '../apiUrl';

/* Ten seconds. A mile takes a minute at sixty, and the reading is
 * shown in whole miles, so anything faster is polling for the sake of
 * it - and this runs behind a cluster that needs its frames. */
const POLL_MS = 10000;

/**
 * Total distance travelled.
 *
 * Deliberately not part of the signals payload. Everything in there is
 * a live reading at 60Hz; this is recorded history that moves a digit
 * once a minute, and putting it on the hot path would mean sending it
 * sixty times a second to change once.
 *
 * It is also the one number on the dash that does NOT dash out when
 * the source dies. Losing the speed signal makes the current speed
 * unknown; it does not make the miles already driven unknown. A
 * factory odometer reads the same with the engine off.
 */
export function useOdometer() {
  const [miles, setMiles] = useState(null);

  useEffect(() => {
    let cancelled = false;

    const read = async () => {
      try {
        const response = await fetch(`${API_URL}/api/odometer`);
        if (!response.ok) return;
        const data = await response.json();
        if (!cancelled && Number.isFinite(data.miles)) setMiles(data.miles);
      } catch {
        /* A failed poll leaves the last known reading on screen, which
         * is the right answer: the miles did not stop existing because
         * the backend hiccuped. */
      }
    };

    read();
    const timer = setInterval(read, POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  return miles;
}

export default useOdometer;
