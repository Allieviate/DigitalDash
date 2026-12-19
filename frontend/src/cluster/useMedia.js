import { useEffect, useState } from 'react';
import { API_URL } from '../apiUrl';

/* A track changes every few minutes, so there is nothing to gain by
 * asking faster. Matched to useNavigation rather than tuned, because
 * both answer the same question - what is my phone doing - and two
 * different poll rates against the same backend is a thing to explain
 * later for no benefit now. */
const POLL_MS = 1000;

/* How many polls in a row may fail before the slot empties.
 *
 * Softer reasoning than useNavigation's, which clears for the same
 * count because a stale turn arrow is dangerous. A stale track is
 * only wrong, so this is not about safety - it is that a backend we
 * cannot reach is a backend that cannot tell us the song changed,
 * and the slot would otherwise sit on whatever was playing when the
 * connection died, indefinitely and confidently. */
const FAILURES_BEFORE_CLEARING = 3;

const NOTHING = { track: null, state: 'none', source: '', connected: false };

/**
 * What the phone is playing, or nothing.
 *
 * The backend decides when a track stops counting - see media.py.
 * This does not add rules of its own, because two places deciding
 * when to blank the same slot is how they end up disagreeing.
 */
export function useMedia() {
  const [media, setMedia] = useState(NOTHING);

  useEffect(() => {
    let cancelled = false;
    let failures = 0;

    const read = async () => {
      try {
        const response = await fetch(`${API_URL}/api/media`);
        if (!response.ok) throw new Error(String(response.status));
        const data = await response.json();
        if (cancelled) return;
        failures = 0;
        setMedia(data);
      } catch {
        if (cancelled) return;
        failures += 1;
        if (failures >= FAILURES_BEFORE_CLEARING) setMedia(NOTHING);
      }
    };

    read();
    const timer = setInterval(read, POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  return media;
}

export default useMedia;
