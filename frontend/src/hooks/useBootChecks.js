import { useMemo } from 'react';
import { useSourceStatus } from '../contexts/VehicleDataContext';
import { deriveLinkState, LINK } from './useLinkState';

/*
 * What the dash can honestly say about itself at key-on.
 *
 * This replaces four hardcoded strings on fixed timers:
 *
 *   { text: 'ECU LINK: OK',    delay: 0   }
 *   { text: 'SENSORS: ONLINE', delay: 200 }
 *   { text: 'VTEC: READY',     delay: 400 }
 *   { text: 'DISPLAY: READY',  delay: 600 }
 *
 * Nothing was checked. The dash reported ECU LINK: OK with can0 down
 * and the ECU unplugged, every time, because the string was the whole
 * implementation.
 *
 * That is worse than a gauge reading a default, and the project
 * already has a rule against those - sources.py refuses to let a
 * NullSource pretend to be data. A key-on self-check is the one
 * moment a cluster explicitly tells the driver it checked itself. A
 * cluster that lies there has spent the credibility of every lamp
 * behind it.
 *
 * So each line now reports a real finding, including when the finding
 * is bad news. A boot screen that can only say OK is decoration.
 */

export const CHECK_STATE = {
  PENDING: 'pending',  // still looking
  OK: 'ok',            // checked, and good
  WARN: 'warn',        // checked, and something is off
  FAIL: 'fail',        // checked, and it is wrong
};

const LINK_LINES = {
  [LINK.CHECKING]: { text: 'ECU LINK: CHECKING', state: CHECK_STATE.PENDING },
  [LINK.LIVE]: { text: 'ECU LINK: OK', state: CHECK_STATE.OK },
  [LINK.SIMULATING]: { text: 'ECU LINK: SIMULATED', state: CHECK_STATE.WARN },
  [LINK.ABSENT]: { text: 'ECU LINK: NO ECU', state: CHECK_STATE.FAIL },
  [LINK.LOST]: { text: 'ECU LINK: LOST', state: CHECK_STATE.FAIL },
};

export function buildBootChecks(sourceStatus) {
  const link = deriveLinkState(sourceStatus);
  const source = sourceStatus?.source ?? null;
  const liveFields = source?.live_fields ?? [];

  const checks = [LINK_LINES[link] ?? LINK_LINES[LINK.CHECKING]];

  // Sensors: say how many fields actually have something behind them.
  // "ONLINE" was unfalsifiable; a count is not. Zero live fields while
  // claiming to read an ECU is a fault worth seeing at key-on rather
  // than inferring later from gauges that never move.
  if (link === LINK.CHECKING) {
    checks.push({ text: 'SENSORS: CHECKING', state: CHECK_STATE.PENDING });
  } else if (link === LINK.SIMULATING) {
    checks.push({ text: 'SENSORS: SIMULATED', state: CHECK_STATE.WARN });
  } else if (link === LINK.LOST) {
    // live_fields still lists what the decoder once saw, and reporting
    // that as LIVE would be the old lie in a new place: the link is
    // down, so nothing behind those fields is current. Say stale.
    checks.push({
      text: `SENSORS: ${liveFields.length} STALE`,
      state: CHECK_STATE.FAIL,
    });
  } else if (liveFields.length > 0) {
    checks.push({
      text: `SENSORS: ${liveFields.length} LIVE`,
      state: CHECK_STATE.OK,
    });
  } else {
    checks.push({ text: 'SENSORS: NONE', state: CHECK_STATE.FAIL });
  }

  // The decoder's own tally. Frames arriving but failing to decode is
  // a specific, actionable fault - wrong bitrate, wrong packet layout -
  // and it is invisible from the gauges, which simply never move.
  const decoder = source?.can?.decoder ?? source?.decoder ?? null;
  if (decoder && typeof decoder.decode_errors === 'number') {
    if (decoder.decode_errors > 0) {
      checks.push({
        text: `CAN DECODE: ${decoder.decode_errors} ERRORS`,
        state: CHECK_STATE.FAIL,
      });
    } else if (decoder.frames_decoded > 0) {
      checks.push({
        text: `CAN DECODE: ${decoder.frames_decoded} FRAMES`,
        state: CHECK_STATE.OK,
      });
    }
  }

  // The one line that was always true. The display is demonstrably
  // working, because this text is on it.
  checks.push({ text: 'DISPLAY: READY', state: CHECK_STATE.OK });

  return checks;
}

export function useBootChecks() {
  const sourceStatus = useSourceStatus();
  // Keyed on identity: sourceStatus is replaced wholesale by the poll,
  // so this recomputes exactly when the status changes and not on
  // every render of the boot screen.
  return useMemo(() => buildBootChecks(sourceStatus), [sourceStatus]);
}
