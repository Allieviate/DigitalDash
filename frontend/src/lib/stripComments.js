/*
 * Remove comments from a source file before scanning it.
 *
 * Guards that read the source tree keep tripping over the comments
 * that explain the very thing they forbid. A guard against a blur
 * matched the note saying the blur had been removed; a guard against
 * a prop matched the note recording that the prop was gone; a guard
 * against `signals.rpm || 0` matched the note explaining why it had
 * been replaced. Three times, in three days.
 *
 * A guard that fires on the note teaches people to delete the note,
 * which is the opposite of what this codebase wants - the notes are
 * how the next person learns why the code is shaped as it is.
 *
 * This lived inside noDeadSettings.test.js, where it was written for
 * the same reason from the other direction: a comment must not count
 * as a reader, because a comment is how two dead settings survived a
 * cull. It is shared now rather than copied, since a definition
 * written down twice is the bug this project keeps paying for.
 *
 * Strings holding a `//` are left alone, or a URL would eat the rest
 * of its line.
 */
export const stripComments = (text) =>
  text
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .map((line) => line.replace(/(^|[^:])\/\/.*$/, '$1'))
    .join('\n');

export default stripComments;
