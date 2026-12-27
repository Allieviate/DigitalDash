/**
 * The shift points and redline, from settings, for every cluster.
 *
 * These began as settings only one of the two clusters read: DashWidgets
 * honoured yellow_shift, red_shift and redline while the hybrid cluster
 * used hardcoded constants and ignored them (#137). One hook fixed that.
 *
 * The settings underneath have since been rebuilt. They used to be
 * three numbers doing four jobs between them - see cluster/tachScale.js
 * for the full account - and they are now four independent ones:
 *
 *     tach_max_rpm    how far the dial counts
 *     redline_start   where the red band begins on that dial
 *     shift_start     where the shift lamps begin filling
 *     shift_stage1    where they turn amber
 *     shift_stage2    where they turn red
 *
 * This hook survives as the adapter for the Default Layout, whose
 * shift bar is built around the older shape (a start, a red point and
 * a hard redline). Keeping it means ONE set of settings drives both
 * clusters rather than each growing its own, which is the exact
 * failure this hook was created to end. The Default Layout's own
 * rebuild is the owner's next piece of work; until then it reads the
 * same numbers the Track cluster does.
 */

import { useMemo } from 'react';
import { useSettingsSelector } from '../contexts/SettingsContext';
import { tachMax, shiftPoints, redlineStart } from './tachScale';

export function useShiftPoints() {
  const maxRpm = tachMax(useSettingsSelector((s) => s.tach_max_rpm));
  const redline = useSettingsSelector((s) => s.redline_start);
  const start = useSettingsSelector((s) => s.shift_start);
  const stage1 = useSettingsSelector((s) => s.shift_stage1);
  const stage2 = useSettingsSelector((s) => s.shift_stage2);

  return useMemo(() => {
    const points = shiftPoints({ start, stage1, stage2 }, maxRpm);
    return {
      maxRpm,
      redline: redlineStart(redline, maxRpm),
      start: points.start,
      stage1: points.stage1,
      stage2: points.stage2,
      /* Older names, for the Default Layout's bar. `yellow` is where
         its lamps begin rather than where anything turns yellow -
         which was true of the old setting too, and was half of why
         the old names misled. */
      yellow: points.start,
      red: points.stage2,
    };
  }, [maxRpm, redline, start, stage1, stage2]);
}
