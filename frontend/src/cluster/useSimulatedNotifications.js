import { useEffect, useRef, useState } from 'react';
import { useSettingsSelector } from '../contexts/SettingsContext';
import {
  SHOW_MS, nextGapMs, pickNotification,
} from './notifications';

/**
 * Invented door and belt notifications, for looking at the slot.
 *
 * Off unless `demo_notifications` is on. See notifications.js for why
 * that default is not negotiable: nothing in KPro's broadcast carries
 * a door, hood, trunk or belt state, so every one of these is
 * fabricated, and a fabricated warning is the strongest version of
 * the mistake this dash is built to avoid.
 *
 * Returns the notification currently showing, or null. When real
 * switches exist they feed the same slot and this hook is deleted
 * rather than left running beside them.
 */
export function useSimulatedNotifications() {
  const enabled = useSettingsSelector((s) => s.demo_notifications) === true;
  const [active, setActive] = useState(null);
  const lastId = useRef(null);

  useEffect(() => {
    if (!enabled) {
      setActive(null);
      return undefined;
    }

    let timer = null;
    let cancelled = false;

    /* setTimeout rather than setInterval, rescheduled each time from
       a fresh gap. An interval cannot have a varying period, and the
       whole point of this is that the cadence is irregular - a fixed
       one reads as a demo loop. */
    const schedule = (ms, fn) => {
      timer = setTimeout(() => {
        if (!cancelled) fn();
      }, ms);
    };

    const show = () => {
      const next = pickNotification(Math.random(), lastId.current);
      lastId.current = next.id;
      setActive(next);
      schedule(SHOW_MS, () => {
        setActive(null);
        schedule(nextGapMs(Math.random()), show);
      });
    };

    // First one comes sooner than a full gap, so turning the setting
    // on does not look like it did nothing.
    schedule(2000, show);

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      // Leaves nothing on screen when the setting is switched off
      // mid-notification.
      setActive(null);
    };
  }, [enabled]);

  return active;
}
