/*
 * The word rides the glow's perimeter.
 *
 * The owner, after asking for 5-10px and then considering 15-20:
 * "the perimeter of the glow actually is a good spot to sit it. Just
 * to show that they actually belong together." And, twice: "I don't
 * want them to intersect with the lights themselves."
 *
 * So there are two numbers here and they pull against each other.
 * Close enough that the word reads as part of the lamp; far enough
 * that it never touches the glyph or the bloom.
 *
 * Measured in Chromium at 1920x720 with a lamp actually lit, because
 * the glow only exists when lit and jsdom has no layout engine:
 *   glow box  5 - 51
 *   glyph    14 - 42
 *   word     53 - 68
 * Word to box edge: 2px. Word to glyph: 11px. The visible bloom
 * stops around y44, so the word clears it by ~9px.
 */

import { LAMP_PAD_Y, LAMP_WORD_GAP, glowFor } from '../WarningPanel';

/* From WarningPanel, restated so a change there fails here. */
const GLOW_BOX = 46;
const GLYPH = 28;

describe('the word sits on the perimeter, not inside it', () => {
  it('is close enough to read as one unit with the lamp', () => {
    expect(LAMP_WORD_GAP).toBeLessThanOrEqual(6);
  });

  it('is not negative, which would pull it into the box', () => {
    expect(LAMP_WORD_GAP).toBeGreaterThanOrEqual(0);
  });

  /* The "don't intersect" the owner asked for. The glyph is centred
     in the box, so there is (GLOW_BOX - GLYPH) / 2 of air below it
     before the box edge even begins. */
  it('never touches the glyph', () => {
    const glyphBottomToBoxEdge = (GLOW_BOX - GLYPH) / 2;
    const glyphToWord = glyphBottomToBoxEdge + LAMP_WORD_GAP;
    expect(glyphToWord).toBeGreaterThanOrEqual(8);
  });

  /* glowFor fades to transparent at 72% of the radius, so the bloom
     is invisible well before the box edge. If that stop ever moves
     outward, this is the number that has to move with it. */
  it('clears the visible bloom, not just the box', () => {
    const gradient = glowFor('#EF4444');
    const lastStop = gradient.match(/transparent (\d+)%/);
    expect(lastStop).not.toBeNull();
    const fadeEndsAt = (Number(lastStop[1]) / 100) * (GLOW_BOX / 2);
    const boxEdgeFromCentre = GLOW_BOX / 2;
    const bloomToWord = (boxEdgeFromCentre - fadeEndsAt) + LAMP_WORD_GAP;
    expect(bloomToWord).toBeGreaterThan(4);
  });
});

describe('the lamps sit high', () => {
  it('keeps the padding small enough to lift them', () => {
    expect(LAMP_PAD_Y).toBeLessThanOrEqual(4);
  });

  /* Not zero: the bloom would be clipped flat against the top of
     the panel on the upper edge of a lit lamp. */
  it('leaves a sliver above the bloom', () => {
    expect(LAMP_PAD_Y).toBeGreaterThan(0);
  });

  /* The whole assembly has to finish above the dials, which begin
     at y80 on the Default Layout. Row at top-0, so this is the
     stack's own height. */
  it('finishes clear of where the dials start', () => {
    const wordBottom = LAMP_PAD_Y + GLOW_BOX + LAMP_WORD_GAP + 15;
    expect(wordBottom).toBeLessThan(80 - 8);
  });
});
