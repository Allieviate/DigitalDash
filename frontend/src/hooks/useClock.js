import { useEffect, useState } from 'react';
import { useSettings } from '../contexts/SettingsContext';
import { formatClock } from '../lib/clockFormat';

/* How often the string is rebuilt.
 *
 * Once per 20 seconds, not once per frame. The cluster shows hours
 * and minutes, so a per-frame clock would be 60 string allocations a
 * second to change the display three times an hour - and 20 seconds
 * keeps the worst-case lag behind the real minute under a third of
 * one, which nobody reads a dash clock closely enough to catch. */
export const CLOCK_TICK_MS = 20000;

/**
 * The cluster's clock, in the form the driver has chosen.
 *
 * This lived inline in App.js, where it could not be tested without
 * mounting the router and the boot sequence - so when the 12/24 hour
 * setting was added, the format helper had twelve tests and the wire
 * between the setting and the screen had none. The whole suite passed
 * with App ignoring the setting entirely.
 *
 * A hook is testable on its own, which is the point of moving it.
 */
export function useClock() {
  const { settings } = useSettings();
  const hour24 = Boolean(settings.clock_24h);
  const [clock, setClock] = useState(() => formatClock(new Date(), hour24));

  useEffect(() => {
    /* Reformatted at once, not at the next tick. The interval is 20
       seconds and the setting is changed by someone watching the
       screen; waiting for the timer would look like the switch had
       not worked. */
    setClock(formatClock(new Date(), hour24));
    const id = setInterval(() => setClock(formatClock(new Date(), hour24)), CLOCK_TICK_MS);
    return () => clearInterval(id);
  }, [hour24]);

  return clock;
}

export default useClock;
