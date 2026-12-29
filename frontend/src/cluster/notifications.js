/**
 * Door ajar, belt unfastened, hood up - the things a cluster says
 * rather than gauges.
 *
 * ## This is a simulation, and that is the whole problem with it
 *
 * FRAN has no door switches wired to anything FRANK can read. KPro
 * broadcasts rpm, speed, gear, battery, coolant, intake air, MAP,
 * throttle and the check-engine bit, and nothing else - there is no
 * door, hood, trunk or belt anywhere in that set.
 *
 * So every notification this produces is invented. That is in direct
 * tension with the rule the rest of the dash is built on: a gauge
 * reading a default is worse than one reading nothing, and a warning
 * nobody can substantiate is the strongest form of that mistake. A
 * driver who sees DOOR AJAR pulls over and checks their doors.
 *
 * Three things keep it honest:
 *
 * 1. The setting is OFF by default and named for what it is.
 * 2. Every notification carries a quiet SIMULATED tag. It costs a
 *    little of the look, and the look is the point of the feature -
 *    so this is the judgement call in here and the one most worth
 *    arguing with. Shipping an unmarked fabricated warning is the one
 *    thing this project has consistently refused to do.
 * 3. When real switches exist, they feed this same slot and the
 *    simulated source goes away rather than sitting alongside it.
 *
 * ## Why the timing is random
 *
 * Asked for directly: "not like every single 10 minutes or anything
 * like that. It can queue randomly." A fixed cadence reads as a
 * demo loop; an irregular one reads like something happening.
 */

/* What the slot can say. Kept as data rather than strings in the
   component so the catalogue is one list to extend when real
   switches arrive - each entry is already shaped like something a
   signal could fill in. */
/* Title case, not block capitals.
 *
 * The owner sent a photograph of a factory cluster doing this: a
 * small plan-view car with the open door swung out in red, and the
 * words "Door Open" beside it in plain type. Capitals read as an
 * alarm and need letter spacing to stay legible, which makes a
 * six-word string very wide; title case reads as a sentence and
 * fits. The colour still carries the urgency.
 *
 * The text names which door because nothing else does yet. Once the
 * car is in the slot beside this, the car says which and these can
 * shorten to what the photograph shows. */
export const NOTIFICATIONS = [
  { id: 'door_fl', text: 'Driver Door Open', tone: 'warn' },
  { id: 'door_fr', text: 'Passenger Door Open', tone: 'warn' },
  { id: 'door_rl', text: 'Rear Left Door Open', tone: 'warn' },
  { id: 'door_rr', text: 'Rear Right Door Open', tone: 'warn' },
  { id: 'hood', text: 'Hood Open', tone: 'warn' },
  { id: 'trunk', text: 'Trunk Open', tone: 'warn' },
  { id: 'belt', text: 'Fasten Seat Belt', tone: 'alert' },
];

/** How long one notification stays up. */
export const SHOW_MS = 6000;

/* The window a gap is drawn from. Twenty seconds is short enough
   that someone evaluating the look does not sit waiting; seventy is
   long enough that it does not feel like a carousel. */
export const GAP_MIN_MS = 20000;
export const GAP_MAX_MS = 70000;

/**
 * How long to wait before the next one.
 *
 * Takes its randomness as an argument rather than calling Math.random
 * itself, so a test can pin the sequence instead of sampling it and
 * hoping. `random` is expected in [0, 1).
 */
export function nextGapMs(random) {
  const r = Number.isFinite(random) ? Math.min(Math.max(random, 0), 1) : 0.5;
  return Math.round(GAP_MIN_MS + r * (GAP_MAX_MS - GAP_MIN_MS));
}

/**
 * Which notification comes up next.
 *
 * Avoids repeating the one just shown. Two of the same in a row reads
 * as the dash being stuck rather than as two events, and with seven
 * entries a naive pick repeats about one time in seven.
 */
export function pickNotification(random, lastId = null) {
  const pool = NOTIFICATIONS.filter((n) => n.id !== lastId);
  const r = Number.isFinite(random) ? Math.min(Math.max(random, 0), 0.999999) : 0;
  return pool[Math.floor(r * pool.length)] || NOTIFICATIONS[0];
}

/**
 * The scrim behind a notification, as gradient stops.
 *
 * Darkens the middle of the lower zone and fades to nothing at the
 * edges, so the readouts either side stay where they are rather than
 * the whole band going flat. Not a blur: the Pi's V3D GPU is poor at
 * filters and backdrop-filter is the worst of them, which the
 * stylesheet already says and this follows.
 *
 * The owner described wanting it to "kind of blur it out, show the
 * notification, and then when it goes away it returns back to the way
 * it was" - this is that, done with opacity.
 */
/* How far the band's own content steps back while a notice is up,
 * and how long it takes to get there and back.
 *
 * 0.12 rather than 0: at zero the band would blink empty and the
 * notice would look like it was floating on nothing. A faint ghost
 * keeps the zone's shape, which is what makes it read as the same
 * band saying something else rather than a panel being replaced.
 *
 * Measured, not guessed. The scrim is already 85% black over the
 * readout chips and they still read straight through it; at 0.12
 * under that scrim a chip lands near 2% of its drawn brightness,
 * which is gone. */
export const NOTICE_DIM = 0.12;
export const NOTICE_FADE_MS = 260;

export const SCRIM_STOPS = [
  { offset: 0, opacity: 0.92 },
  { offset: 0.55, opacity: 0.82 },
  { offset: 1, opacity: 0 },
];
