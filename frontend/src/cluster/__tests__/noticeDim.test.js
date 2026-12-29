/**
 * The notice has to own the band, and the scrim alone could not give
 * it that.
 *
 * Measured against a live notice on the real layout: the scrim is
 * already 85% black over the readout chips, and 15% of a near-white
 * glyph on a black panel is still perfectly readable. ECT, TPS,
 * OIL P and MAP sat straight through "REAR RIGHT DOOR OPEN", and the
 * SIMULATED tag - the one part that must be read, because these
 * notices are invented - was lost among them at 2.6:1.
 *
 * Pushing the scrim to fully opaque would stop being a scrim and
 * start being a box dropped on the dash. So the band's own content
 * steps back instead, which is also nearer what was asked for: "kind
 * of blur it out, show the notification, and then when it goes away
 * it returns back to the way it was", done with opacity because this
 * project draws no blur anywhere.
 *
 * After: chips either side of the tag went from a peak of 36 to 11,
 * while the notice text held at 167 and the tag at 92 - both sit
 * outside the fading group on purpose.
 */

import fs from 'fs';
import path from 'path';
import { NOTICE_DIM, NOTICE_FADE_MS, SCRIM_STOPS } from '../notifications';

const HYBRID = () => fs.readFileSync(
  path.join(__dirname, '..', 'layouts', 'Hybrid.jsx'), 'utf8',
);

describe('how far the band steps back', () => {
  test('far enough to put the chips out of reach', () => {
    /* Under a scrim already near 85%, anything above about a fifth
       leaves a white chip legible, which is the whole bug. */
    expect(NOTICE_DIM).toBeLessThan(0.2);
  });

  test('not all the way to nothing', () => {
    /* At zero the band blinks empty and the notice looks like it is
       floating on nothing. A faint ghost keeps the zone's shape, so
       it reads as the same band saying something else. */
    expect(NOTICE_DIM).toBeGreaterThan(0);
  });

  test('it fades rather than cutting', () => {
    expect(NOTICE_FADE_MS).toBeGreaterThan(100);
    /* Long enough to read as a fade, short enough that a notice is
       not half-arrived for a meaningful part of its six seconds. */
    expect(NOTICE_FADE_MS).toBeLessThan(600);
  });

  test('the scrim is still doing its half of the job', () => {
    /* Dimming the content does not make the scrim redundant: it is
       what darkens the dot pattern and gives the soft edge. */
    expect(SCRIM_STOPS[0].opacity).toBeGreaterThan(0.8);
    expect(SCRIM_STOPS[SCRIM_STOPS.length - 1].opacity).toBe(0);
  });
});

describe('what fades and what does not', () => {
  test('the band content is in a group driven by the notice', () => {
    const src = HYBRID();
    expect(src).toMatch(/opacity: notice \? NOTICE_DIM : 1/);
    expect(src).toMatch(/data-testid="lower-zone-content"/);
  });

  test('the constants come from notifications, not a local copy', () => {
    expect(HYBRID()).toMatch(
      /import \{ NOTICE_DIM, NOTICE_FADE_MS \} from '\.\.\/notifications';/,
    );
  });

  test('the notice itself sits outside the fading group', () => {
    /* Inside it, the notice would fade itself out at exactly the
       moment it appeared. */
    const src = HYBRID();
    const content = src.indexOf('data-testid="lower-zone-content"');
    const slot = src.indexOf('<NotificationSlot note={notice} />');
    expect(content).toBeGreaterThan(-1);
    expect(slot).toBeGreaterThan(-1);
    /* Counting the nesting, not hunting for the first </g> after the
       group opens: that finds whichever tag comes next, including one
       belonging to a child, so it passes with the group left open.
       Same trap as comparing indexOf against a thing that is not
       there. For the slot to sit outside, more groups must close
       between here and it than open. */
    const seg = src.slice(content, slot);
    const opens = (seg.match(/<g[\s>]/g) || []).length;
    const closes = (seg.match(/<\/g>/g) || []).length;
    expect(closes).toBeGreaterThan(opens);
  });

  test('the fade is on the group, not on each child', () => {
    const src = HYBRID();
    expect(src).toMatch(/transition: `opacity \$\{NOTICE_FADE_MS\}ms ease`/);
  });
});
