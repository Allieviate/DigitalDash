/*
 * One entry of a `key: '...'` table, cut out of its source file.
 *
 * Tests that assert a settings toggle explains itself have to read
 * the component's source, because the note is copy rather than
 * behaviour. The obvious way to do that is a fixed window -
 * `src.slice(i, i + 420)` - and it is wrong in a way that passes.
 *
 * A fixed window runs off the end of its entry and into the next
 * one. So a test asserting that `low_fuel` says "Default Layout
 * only" stays green after that phrase is deleted from `low_fuel`,
 * because `maintenance` says it eight lines further down and the
 * window reaches that far. Caught by deliberately making exactly
 * that break and watching all 33 tests pass.
 *
 * This is the same shape as the three false-passing assertions
 * already recorded in verification-lessons: an expected string found
 * somewhere other than where it was supposed to be. Bounding the
 * slice at the next key is what makes the check able to fail.
 */
export const entryFor = (src, key) => {
  const start = src.indexOf(`key: '${key}'`);
  if (start === -1) return '';
  const rest = src.slice(start + 1);
  const next = rest.search(/key: '/);
  return next === -1 ? rest : rest.slice(0, next);
};
