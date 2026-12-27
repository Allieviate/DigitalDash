/*
 * The keyboard's layout.
 *
 * The test that earns its place is the coverage one. A WPA passphrase
 * is any printable ASCII, and a character the keyboard cannot reach
 * is a network the dash cannot join - with no way for the owner to
 * work out why, because the failure arrives as "Wrong password".
 */
import {
  PX_PER_MM, KEY_MM, KEY_W, KEY_H, px,
  LAYOUTS, EXTRA_SYMBOLS, rowsFor, rowWidth, keyWidth,
  layerLabel, applyKey, SHIFT, BACKSPACE, SPACE,
} from '../keyboardLayout';

describe('sizing', () => {
  it('is derived from the panel, not picked in pixels', () => {
    // 1920 px across 292.5 mm of active area.
    expect(PX_PER_MM).toBeCloseTo(6.564, 2);
    expect(px(KEY_MM.w)).toBe(KEY_W);
    expect(px(KEY_MM.h)).toBe(KEY_H);
  });

  it('gives a key a fingertip to aim at', () => {
    // Bigger than a phone's ~10mm: arm's length, in a car, maybe gloved.
    expect(KEY_W / PX_PER_MM).toBeGreaterThanOrEqual(12);
    expect(KEY_H / PX_PER_MM).toBeGreaterThanOrEqual(10);
  });

  it('counts a wide key as its spans plus the gaps it swallows', () => {
    expect(keyWidth({ id: 'a', char: 'a' })).toBe(KEY_W);
    expect(keyWidth(SPACE)).toBeGreaterThan(KEY_W * 3);
  });

  it('fits a row inside the panel', () => {
    Object.values(LAYOUTS).forEach((rows) => {
      rows.forEach((r) => expect(rowWidth(r)).toBeLessThan(1920));
    });
  });
});

describe('every printable ASCII character is reachable', () => {
  function reachable() {
    const out = new Set();
    ['letters', 'symbols'].forEach((layer) => {
      [false, true].forEach((shifted) => {
        rowsFor(layer, shifted).forEach((r) => r.forEach((k) => {
          if (k.char) out.add(k.char);
        }));
      });
    });
    EXTRA_SYMBOLS.forEach((k) => out.add(k.char));
    out.add(' '); // the space bar
    return out;
  }

  it('covers the whole set a WPA passphrase may use', () => {
    const got = reachable();
    const missing = [];
    for (let c = 0x20; c <= 0x7e; c += 1) {
      const ch = String.fromCharCode(c);
      if (!got.has(ch)) missing.push(ch);
    }
    expect(missing).toEqual([]);
  });

  it('reaches both cases of every letter', () => {
    const got = reachable();
    'abcdefghijklmnopqrstuvwxyz'.split('').forEach((c) => {
      expect(got.has(c)).toBe(true);
      expect(got.has(c.toUpperCase())).toBe(true);
    });
  });
});

describe('rowsFor', () => {
  it('uppercases letters when shifted', () => {
    const rows = rowsFor('letters', true);
    const chars = rows.flat().filter((k) => k.char).map((k) => k.char);
    expect(chars).toContain('Q');
    expect(chars).not.toContain('q');
  });

  it('leaves digits alone, rather than half-shifting the row', () => {
    const top = rowsFor('letters', true)[0];
    expect(top.map((k) => k.char).join('')).toBe('1234567890');
  });

  it('keeps the special keys intact through a shift', () => {
    const last = rowsFor('letters', true)[3];
    expect(last[0].id).toBe(SHIFT.id);
    expect(last[last.length - 1].id).toBe(BACKSPACE.id);
  });

  it('puts no shift key on the symbols layer', () => {
    // The uppercase of '#' is '#'. A key that does nothing when
    // pressed is the same sin as a toggle with no hardware behind it.
    const ids = rowsFor('symbols', false).flat().map((k) => k.id);
    expect(ids).not.toContain(SHIFT.id);
  });

  it('falls back to letters on an unknown layer', () => {
    expect(rowsFor('klingon', false)).toBe(LAYOUTS.letters);
  });
});

describe('layerLabel', () => {
  it('names where the key goes, not where it is', () => {
    expect(layerLabel('letters')).toBe('?123');
    expect(layerLabel('symbols')).toBe('ABC');
  });
});

describe('applyKey', () => {
  it('appends a character', () => {
    expect(applyKey('ab', { id: 'c', char: 'c' })).toBe('abc');
  });

  it('appends a space', () => {
    expect(applyKey('ab', SPACE)).toBe('ab ');
  });

  it('backspaces', () => {
    expect(applyKey('abc', BACKSPACE)).toBe('ab');
  });

  it('backspaces an empty string without complaint', () => {
    expect(applyKey('', BACKSPACE)).toBe('');
  });

  it('ignores keys that are not text', () => {
    expect(applyKey('ab', SHIFT)).toBe('ab');
    expect(applyKey('ab', { id: 'layer' })).toBe('ab');
    expect(applyKey('ab', null)).toBe('ab');
  });

  it('treats a missing value as empty rather than throwing', () => {
    expect(applyKey(undefined, { id: 'a', char: 'a' })).toBe('a');
  });
});
