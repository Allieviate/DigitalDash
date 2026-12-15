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
  test('4 sits at the crown, on the panel centre line', () => {
    expect(crescentNumeral(4).x).toBeCloseTo(960, 1);
  });

  test('0 and 8 are symmetric about the centre', () => {
    const zero = crescentNumeral(0);
    const eight = crescentNumeral(8);
    expect(960 - zero.x).toBeCloseTo(eight.x - 960, 1);
    expect(zero.y).toBeCloseTo(eight.y, 1);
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
