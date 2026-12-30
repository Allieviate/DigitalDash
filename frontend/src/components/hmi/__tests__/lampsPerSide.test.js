/*
 * Four lamps a side, counting the fixed ones.
 *
 * The owner asked for five once the pencil freed the corner: "we can
 * add one more telltale light on both sides. Which will be five on
 * both sides."
 *
 * Five does not fit, and this file is how that was found rather than
 * assumed. The overflow slots fill INWARD toward the centre and the
 * pencil was OUTBOARD, so removing it freed 160px where no slot
 * grows. The arithmetic below, run against the measured positions
 * with the widest lamp box, puts the right side's second slot 52px
 * inside the shift bar.
 *
 * The cap is a SIDE TOTAL, not an overflow count, and that
 * distinction is the whole file. The five fixed warning keys split
 * two/three, so reaching five means three overflow slots on the left
 * and two on the right. A single OVERFLOW_PER_SIDE of 3 would read
 * as symmetrical and silently give the right side six - which is
 * where the shift bar is.
 *
 * Geometry measured in Chromium at 1920x720 after #228:
 *
 *   left   fixed end x418, three slots reach x662, shift bar x826
 *   right  fixed start x1310, two slots reach x1199, shift bar
 *          ends x1094
 */

const fs = require('fs');
const path = require('path');

const DASH = fs.readFileSync(path.join(__dirname, '..', 'Dashboard.jsx'), 'utf8');
const code = DASH
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
  .replace(/^\s*\/\/.*$/gm, '');

const num = (name) => {
  const m = code.match(new RegExp(`const ${name} = (\\d+);`));
  expect(m).not.toBeNull();
  return Number(m[1]);
};

/* Lamp box widths, measured from the render rather than guessed:
   roughly 95 for a short word, 118 for a long one, 16 of gap. */
const LAMP_W = 118;
const GAP = 16;

/* Where the fixed lamps stop, and what they must not reach. */
const LEFT_FIXED_END = 418;
const RIGHT_FIXED_START = 1310;
const SHIFT_L = 826;
const SHIFT_R = 1094;

describe('the guard can fail', () => {
  it('left real code behind after stripping comments', () => {
    expect(code).toContain('const Dashboard');
    expect(code).toContain('OverflowSlots');
  });
});

describe('the cap is a side total', () => {
  it('is four', () => {
    expect(num('LAMPS_PER_SIDE')).toBe(4);
  });

  /* The mistake this exists to prevent. */
  it('is not a flat overflow count', () => {
    expect(code).not.toMatch(/const OVERFLOW_PER_SIDE/);
    expect(code).toMatch(/const overflowRoom = \(half\)/);
  });

  it('subtracts the fixed lamps on that side', () => {
    const fn = code.match(/const overflowRoom = \(half\) => [\s\S]*?;/)[0];
    expect(fn).toContain('LAMP_SPLIT');
    expect(fn).toContain('WARNING_KEYS.length');
  });

  it('is what the slot list actually slices by', () => {
    expect(code).toMatch(/\.slice\(0, overflowRoom\(half\)\)/);
  });
});

describe('the arithmetic lands where it was measured', () => {
  const split = num('LAMP_SPLIT');
  const total = num('LAMPS_PER_SIDE');
  const keys = (code.match(/const WARNING_KEYS = \[([\s\S]*?)\]/)[1]
    .match(/'/g) || []).length / 2;

  const room = { left: total - split, right: total - (keys - split) };

  it('reads five warning keys split two and three', () => {
    expect(keys).toBe(5);
    expect(split).toBe(2);
  });

  it('gives the left two and the right one', () => {
    expect(room.left).toBe(2);
    expect(room.right).toBe(1);
  });

  it('brings both sides to four', () => {
    expect(split + room.left).toBe(4);
    expect((keys - split) + room.right).toBe(4);
  });

  /* The left fills rightward toward the centre. */
  it('leaves the left side clear of the shift bar', () => {
    const end = LEFT_FIXED_END + room.left * (LAMP_W + GAP);
    expect(end).toBeLessThan(SHIFT_L);
  });

  /* The right fills leftward toward the centre. */
  it('leaves the right side clear of the shift bar', () => {
    const end = RIGHT_FIXED_START - room.right * (LAMP_W + GAP);
    expect(end).toBeGreaterThan(SHIFT_R);
  });

  /* The reason the cap is four and not five. This is the assertion
     that found it: the first attempt set five, and the right side's
     second slot came out at x1042 against a shift bar ending at
     x1094. */
  it('would not clear it with one more on the right', () => {
    const end = RIGHT_FIXED_START - (room.right + 1) * (LAMP_W + GAP);
    expect(end).toBeLessThan(SHIFT_R);
  });

  /* And the left is not quietly tight either - a third slot there
     clears by six pixels, which is not clearance. */
  it('would be too tight with one more on the left', () => {
    const end = LEFT_FIXED_END + (room.left + 1) * (LAMP_W + GAP);
    expect(SHIFT_L - end).toBeLessThan(20);
  });

  /* Both sides have real air at the cap, not a near miss. */
  it('clears by a comfortable margin as it stands', () => {
    const leftEnd = LEFT_FIXED_END + room.left * (LAMP_W + GAP);
    const rightEnd = RIGHT_FIXED_START - room.right * (LAMP_W + GAP);
    expect(SHIFT_L - leftEnd).toBeGreaterThan(100);
    expect(rightEnd - SHIFT_R).toBeGreaterThan(50);
  });
});
