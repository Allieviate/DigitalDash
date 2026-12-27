import {
  CRESCENT,
  SWOOP_Y,
  MM_PER_PX,
  crescentNumeral,
  crescentLowestY,
  crescentThickness,
  cellsLit,
  redlineFromCell,
  edgeGaugeMarks,
  shiftSegments,
  isEconomical,
  SHIFT,
} from '../geometry';

describe('crescent', () => {
  /* crescentNumeral takes a FRACTION along the dial, not an index.
   * It was `n` against a `top` default of 8, which equals the rpm
   * fraction only when the scale is a whole multiple of 1000 - so an
   * 8500 dial drew its numeral 8 at the very end of the arc, as
   * though 8 were the top.
   *
   * These calls used to pass 4 and 8. Passing an index now clamps to
   * the end of the arc, which is how this change was caught: the
   * crown assertion came back 1445 instead of 960. */
  test('the midpoint sits at the crown, on the panel centre line', () => {
    expect(crescentNumeral(0.5).x).toBeCloseTo(960, 1);
  });

  test('the ends are symmetric about the centre', () => {
    const zero = crescentNumeral(0);
    const top = crescentNumeral(1);
    expect(960 - zero.x).toBeCloseTo(top.x - 960, 1);
    expect(zero.y).toBeCloseTo(top.y, 1);
  });

  test('a fraction past the ends is clamped rather than drawn off-dial', () => {
    expect(crescentNumeral(4).x).toBeCloseTo(crescentNumeral(1).x, 1);
    expect(crescentNumeral(-1).x).toBeCloseTo(crescentNumeral(0).x, 1);
  });

  // The horns clipped through the red line at 56 degrees. The lowest
  // ink is a cell's inner corner, not its centreline, which is why
  // eyeballing the mid-radius got this wrong.
  test('horns clear the red line by about 10px', () => {
    const clearance = SWOOP_Y - crescentLowestY();
    expect(clearance).toBeGreaterThan(6);
    expect(clearance).toBeLessThan(16);
  });

  test('tapers from crown to horn', () => {
    expect(crescentThickness(0)).toBeGreaterThan(crescentThickness(CRESCENT.span));
  });

  test('100 rpm per cell', () => {
    expect(CRESCENT.maxRpm / CRESCENT.cells).toBe(100);
  });

  test('cells light proportionally and clamp', () => {
    expect(cellsLit(0)).toBe(0);
    expect(cellsLit(4000)).toBeCloseTo(40, 6);
    expect(cellsLit(8000)).toBe(80);
    expect(cellsLit(99999)).toBe(80);
    expect(cellsLit(-50)).toBe(0);
    expect(cellsLit(undefined)).toBe(0);
  });

  test('redline band starts at 7000', () => {
    expect(redlineFromCell()).toBe(70);
    expect(redlineFromCell() * 100).toBe(CRESCENT.redlineRpm);
  });
});

describe('panel scale', () => {
  // 12.3in at 1920x720 is exactly 8:3, giving a 292.5mm active width.
  test('a cell is about 2.2mm wide, below the 2.7mm legibility floor', () => {
    const arcLen = CRESCENT.r * 2 * ((CRESCENT.span * Math.PI) / 180);
    const mm = (arcLen / CRESCENT.cells) * MM_PER_PX;
    expect(mm).toBeGreaterThan(1.8);
    expect(mm).toBeLessThan(2.6);
  });
});

describe('edge gauges', () => {
  test('coolant marks its danger at the hot end, fuel at the empty end', () => {
    const hot = edgeGaugeMarks('left').filter((m) => m.danger);
    const empty = edgeGaugeMarks('right').filter((m) => m.danger);
    expect(hot).toHaveLength(2);
    expect(empty).toHaveLength(2);
    hot.forEach((m) => expect(m.fillAt).toBeGreaterThan(0.9));
    empty.forEach((m) => expect(m.fillAt).toBeLessThan(0.1));
  });

  test('the marks at each extreme are the long ones', () => {
    const marks = edgeGaugeMarks('left');
    const len = (m) => Math.hypot(m.x2 - m.x1, m.y2 - m.y1);
    expect(len(marks[0])).toBeGreaterThan(len(marks[5]));
    expect(len(marks[marks.length - 1])).toBeGreaterThan(len(marks[5]));
  });
});

describe('shift lights', () => {
  test('nothing lit below the threshold', () => {
    expect(shiftSegments(SHIFT.fromRpm - 1).some((s) => s.lit)).toBe(false);
    expect(shiftSegments(0).some((s) => s.lit)).toBe(false);
  });

  test('all lit at redline', () => {
    expect(shiftSegments(SHIFT.redlineRpm).every((s) => s.lit)).toBe(true);
  });

  // The whole point of the Type R's bar: it closes inward, so you read
  // the gap rather than chasing one travelling edge.
  test('fills from the outside in', () => {
    const half = shiftSegments((SHIFT.fromRpm + SHIFT.redlineRpm) / 2);
    expect(half[0].lit).toBe(true);
    expect(half[half.length - 1].lit).toBe(true);
    const mid = Math.floor(half.length / 2);
    expect(half[mid].lit).toBe(false);
  });

  test('outer segments are green, the middle pair red', () => {
    const segs = shiftSegments(SHIFT.redlineRpm);
    expect(segs[0].tier).toBe('green');
    expect(segs[Math.floor(segs.length / 2)].tier).toBe('red');
  });

  test('is symmetric', () => {
    const segs = shiftSegments(6000);
    for (let i = 0; i < segs.length / 2; i += 1) {
      expect(segs[i].lit).toBe(segs[segs.length - 1 - i].lit);
    }
  });
});

describe('economy', () => {
  test('cruising counts, full load does not', () => {
    expect(isEconomical(2200, 38)).toBe(true);
    expect(isEconomical(6700, 98)).toBe(false);
  });

  test('says no when it has no numbers rather than guessing yes', () => {
    expect(isEconomical(undefined, 38)).toBe(false);
    expect(isEconomical(2200, null)).toBe(false);
    expect(isEconomical(NaN, NaN)).toBe(false);
  });
});


/*
 * Shift points are settings, not constants.
 *
 * They were hardcoded here at 4200-7000 while the settings screen
 * offered yellow_shift, red_shift and redline - which only DashWidgets
 * read. So changing your shift lights worked on the classic cluster
 * and did nothing on the hybrid one, which is the default.
 */
describe('shiftSegments honours configured shift points', () => {
  const lit = (segs) => segs.filter((s) => s.lit ?? s.on ?? s.fill !== undefined).length;

  it('still behaves as before when given nothing', () => {
    // Existing callers and the tests above must not shift under this.
    const a = shiftSegments(5000);
    const b = shiftSegments(5000, {});
    expect(b).toEqual(a);
  });

  it('a higher first shift point lights later', () => {
    // Only fromRpm differs, so this fails if fromRpm is ignored and
    // the constant is used. An earlier version of this test varied
    // redlineRpm too and passed for the wrong reason.
    const early = shiftSegments(5000, { fromRpm: 4200, redlineRpm: 8500 });
    const late = shiftSegments(5000, { fromRpm: 7000, redlineRpm: 8500 });
    expect(JSON.stringify(late)).not.toEqual(JSON.stringify(early));

    // And specifically: at 5000 the later setting is not yet lit.
    const dark = shiftSegments(0, { fromRpm: 7000, redlineRpm: 8500 });
    expect(JSON.stringify(late)).toEqual(JSON.stringify(dark));
  });

  it('the redline point alone changes how fast the bar fills', () => {
    // Likewise isolated: same start, different redline.
    const near = shiftSegments(6000, { fromRpm: 4200, redlineRpm: 7000 });
    const far = shiftSegments(6000, { fromRpm: 4200, redlineRpm: 8500 });
    expect(JSON.stringify(near)).not.toEqual(JSON.stringify(far));
  });

  it('is fully lit at and above the configured redline', () => {
    const at = shiftSegments(8500, { fromRpm: 7000, redlineRpm: 8500 });
    const over = shiftSegments(12000, { fromRpm: 7000, redlineRpm: 8500 });
    expect(JSON.stringify(over)).toEqual(JSON.stringify(at));
  });

  it('is dark below the first shift point', () => {
    const idle = shiftSegments(800, { fromRpm: 7000, redlineRpm: 8500 });
    const zero = shiftSegments(0, { fromRpm: 7000, redlineRpm: 8500 });
    expect(JSON.stringify(idle)).toEqual(JSON.stringify(zero));
  });

  it('survives a redline at or below the first shift point', () => {
    // Would divide by zero or go negative, lighting the whole bar at
    // idle - which on a shift light is the worst available failure.
    const silly = shiftSegments(800, { fromRpm: 7000, redlineRpm: 7000 });
    const sillier = shiftSegments(800, { fromRpm: 7000, redlineRpm: 3000 });
    const dark = shiftSegments(0, { fromRpm: 7000, redlineRpm: 8500 });
    expect(JSON.stringify(silly)).toEqual(JSON.stringify(dark));
    expect(JSON.stringify(sillier)).toEqual(JSON.stringify(dark));
  });

  it('ignores junk and falls back to the constants', () => {
    const base = shiftSegments(5000);
    expect(shiftSegments(5000, { fromRpm: NaN, redlineRpm: null })).toEqual(base);
    expect(shiftSegments(5000, { fromRpm: undefined })).toEqual(base);
  });
});

describe('redlineFromCell is clamped to the dial', () => {
  it('still matches the constant when given nothing', () => {
    expect(redlineFromCell()).toBe(70);
  });

  it('follows a configured redline', () => {
    expect(redlineFromCell(6000)).toBe(60);
  });

  it('never indexes past the last cell', () => {
    // The shipped default redline is 8500 against a maxRpm of 8000.
    // Unclamped that is cell 85 of 80, so the red band would simply
    // never be drawn.
    expect(redlineFromCell(8500)).toBe(CRESCENT.cells - 1);
    expect(redlineFromCell(99000)).toBe(CRESCENT.cells - 1);
  });

  it('never goes negative', () => {
    /* Used to expect cell 0. The redline is now measured against the
     * dial's scale rather than a constant, and redlineStart holds it
     * inside a sane window - so a negative asks for the lowest legal
     * redline (1000) rather than the bottom of the dial. The property
     * this test exists for, that the index is never negative, still
     * holds and is what is asserted. */
    expect(redlineFromCell(-500)).toBeGreaterThanOrEqual(0);
    expect(redlineFromCell(-99999)).toBeGreaterThanOrEqual(0);
  });

  it('falls back on junk', () => {
    expect(redlineFromCell(NaN)).toBe(70);
    expect(redlineFromCell(null)).toBe(70);
  });
});
