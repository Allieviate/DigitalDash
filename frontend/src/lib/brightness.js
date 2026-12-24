/**
 * The cluster's dim, as a style object.
 *
 * Lives apart from the layout so the two decisions inside it can be
 * tested rather than inspected:
 *
 * 1. At 100 the property is absent, not brightness(1). An identity
 *    filter still promotes the element into its own compositing layer,
 *    so every frame of every animation pays a full-surface GPU pass
 *    that changes nothing. On a Pi driving 1920x720 that is a
 *    permanent tax for no picture.
 *
 * 2. A missing or junk setting means full brightness, never a dim one.
 *    Dimming a cluster because a setting failed to load is the same
 *    class of mistake as a gauge reading a default - except here the
 *    failure makes the instruments harder to read at speed.
 *
 * What this does NOT cover is the important part, which is structural:
 * the dim must be applied to a group that does not contain the lamp
 * band. A filter cannot be undone by a descendant - brightness()
 * multiplies and clamps, so a lit lamp boosted by 1/L clips at white
 * before the parent dims it and comes out darker than it started.
 * See layouts/Hybrid.jsx.
 */

export function dimStyle(brightness) {
  // Typed before Number(), not enumerated. Number(null), Number(''),
  // Number([]) and Number(false) are all 0 - finite, in range, and
  // indistinguishable from someone deliberately choosing the darkest
  // setting. Any of them reaching the clamp below would dim the
  // cluster to 10% on a car whose settings simply failed to load.
  //
  // Listing the falsy values one by one was the first attempt and it
  // missed []; a type check cannot miss one. Both caught by tests
  // rather than by reading it.
  const isNumber = typeof brightness === 'number';
  const isNumericString = typeof brightness === 'string' && brightness.trim() !== '';
  if (!isNumber && !isNumericString) return undefined;

  const level = Number(brightness);
  if (!Number.isFinite(level) || level >= 100) return undefined;
  // Clamped rather than trusted: a stored 0 would black the cluster
  // out entirely with no way to see the control that did it.
  const clamped = Math.max(10, Math.min(100, level));
  return { filter: `brightness(${clamped / 100})` };
}
