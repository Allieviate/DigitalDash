/*
 * The cluster's clock, as a string.
 *
 * Pure and in a module of its own so the two forms can be pinned
 * without mounting anything. The owner asked for it plainly: "adding
 * time to the settings of like changing to 24 or 12-hour clocks, so
 * basically military time."
 *
 * Locale-formatted rather than assembled by hand. Writing
 * `h > 12 ? h - 12 : h` is the obvious version and it is wrong twice
 * over - midnight becomes 0 instead of 12, and the separator and the
 * position of the meridiem are not the same everywhere. Intl already
 * knows all of that.
 *
 * `hourCycle` is not used, and the omission is deliberate: h11/h12/
 * h23/h24 are exactly the kind of distinction that behaves
 * differently across engines, and a dash clock reading "0:14" one
 * night because a browser preferred h23 would be a bug nobody could
 * reproduce. `hour12` is the boolean this actually wants.
 */

/* 24-hour wants a leading zero and 12-hour does not.
 *
 * "07:30" is right on a 24-hour clock and wrong on a 12-hour one: no
 * car, phone or oven prints "07:30 AM". So this is a pair of option
 * objects rather than one with hour12 flipped.
 *
 * Where the work is actually done is worth stating exactly, because
 * it is not symmetrical. The 12-hour side NEEDS `numeric` - with
 * `2-digit` it renders "07:30 AM", the wrong form. The 24-hour side
 * pads either way under hour12:false, because the hour cycle forces
 * it; `2-digit` there is a statement of intent rather than the thing
 * producing the zero.
 *
 * Measured, not assumed: a break test that swapped the 24-hour field
 * to `numeric` changed no output at all, which is how the asymmetry
 * turned up. Keeping `2-digit` anyway, so the pair reads as two
 * deliberate forms rather than one field that happens not to matter
 * on a locale nobody has changed yet. */
const TWELVE = { hour: 'numeric', minute: '2-digit', hour12: true };
const TWENTY_FOUR = { hour: '2-digit', minute: '2-digit', hour12: false };

export const CLOCK_OPTIONS = [
  { id: '12', label: '12 HR' },
  { id: '24', label: '24 HR' },
];

/**
 * @param {Date} date
 * @param {boolean} hour24
 * @returns {string}
 */
export function formatClock(date, hour24) {
  return date.toLocaleTimeString([], hour24 ? TWENTY_FOUR : TWELVE);
}

/** The picker's id for a stored boolean, and back. */
export const clockIdFor = (hour24) => (hour24 ? '24' : '12');
export const clockHour24For = (id) => id === '24';
