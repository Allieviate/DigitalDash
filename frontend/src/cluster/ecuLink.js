/*
 * What the ECU link is doing, as a lamp state and as a label.
 *
 * Pure, and deliberately in a module of its own that imports nothing:
 * chrome.jsx draws the label and useLampStates.js resolves the lamp,
 * and useLampStates already imports LAMP_CATALOGUE from chrome. Had
 * these lived in either of those files, the other would have had to
 * import back and close a cycle. A cycle here would not fail loudly -
 * it would hand one module an undefined binding at evaluation time,
 * which is the same silent shape as the temporal dead zone that put a
 * black screen on the panel in #137.
 *
 * The backend's mode() returns exactly three strings - "simulation",
 * "stale", "live" - and `status` is the whole /api/source-status
 * payload, { source, fresh, age_seconds, sequence }, so the mode is at
 * status.source.mode and not at status.mode.
 */

/**
 * The telltale state: 'sim', 'on' (fault) or 'off' (healthy).
 *
 * Pure and exported so the three outcomes can be pinned, which is how
 * a bug was found: it read `status.mode`, so `mode` was always
 * undefined, every branch fell through to 'off', and the lamp was dark
 * while the simulator drove the gauges and dark again when CAN went
 * quiet. Wrong since this hook was introduced in #78.
 */
export function ecuLinkState(status) {
  // No status, or a status carrying no source, both mean the same
  // thing: we have not been told what is feeding the dash. Dark means
  // healthy on this lamp, and claiming healthy from no information is
  // the one thing this project does not do.
  //
  // The second half of that test is not hypothetical - a payload with
  // the mode at the top level is exactly the shape the old code
  // assumed, so anything still producing it must not read as fine.
  if (!status || !status.source) return 'on';
  const mode = status.source.mode;
  if (mode === 'simulation') return 'sim';
  if (mode === 'stale') return 'on';           // latched, then lost
  return 'off';
}

/**
 * The words under the ECU link lamp: what is feeding the dash.
 *
 * The lamp alone cannot say this. Dark means healthy, so a live link
 * and a lamp nobody has wired look identical, and 'on' covers both a
 * stale link and no information at all. The label exists to close
 * that: LIVE means frames are arriving now, SIM means the numbers are
 * invented, STALE means the link was real and went quiet with the last
 * values still on screen.
 *
 * Note where this deliberately parts company with ecuLinkState above.
 * That function ends `return 'off'` - anything not simulation or stale
 * is treated as healthy, which is right for a telltale that must not
 * cry wolf. This one does the opposite with the same input: a mode it
 * does not recognise returns null and the dash says nothing, because
 * printing LIVE next to numbers whose origin we cannot name is exactly
 * the lie the lamp exists to prevent. Silence is honest; a guess is
 * not.
 *
 * Returns null for "say nothing", otherwise { text, tone }. The tone
 * is resolved to a colour by the caller, which is what owns the
 * palette.
 */
export function ecuLinkLabel(status) {
  if (!status || !status.source) return null;
  switch (status.source.mode) {
    case 'simulation':
      return { text: 'SIM', tone: 'sim' };
    case 'stale':
      return { text: 'STALE', tone: 'warn' };
    case 'live':
      return { text: 'LIVE', tone: 'live' };
    default:
      return null;
  }
}
