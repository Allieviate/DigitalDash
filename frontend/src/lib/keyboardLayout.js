/*
 * The on-screen keyboard's layout, in millimetres.
 *
 * Pure, imports nothing - same reason as ecuLink.js, markerState.js
 * and wifiJoin.js.
 *
 * Keys are sized in millimetres and converted once, rather than
 * picked in pixels until they look right on a laptop. This panel is
 * 1920px across 292.5mm, so a key chosen as "about 100px" is 15mm
 * here and would be something else entirely on the 600-nit panel or
 * the Tesla one, both of which are still open questions. A fingertip
 * stays the same size whichever panel gets fitted.
 *
 * 15mm is deliberately larger than a phone's ~10mm. This is operated
 * with the car stopped, but by someone sitting at arm's length rather
 * than holding the screen, and often in gloves in winter.
 */

/** 1920 px across 292.5 mm of active area. */
export const PX_PER_MM = 1920 / 292.5;

export const KEY_MM = { w: 15, h: 12.5, gap: 1.3 };

export const px = (mm) => Math.round(mm * PX_PER_MM);

export const KEY_W = px(KEY_MM.w);
export const KEY_H = px(KEY_MM.h);
export const KEY_GAP = px(KEY_MM.gap);

/* Special keys carry an id rather than a character. `span` is in key
 * widths, so a 2-wide key is two keys plus the gap between them. */
export const SHIFT = { id: 'shift', label: '⇧', span: 1.6 };
export const BACKSPACE = { id: 'backspace', label: '⌫', span: 1.6 };
export const LAYER = { id: 'layer', span: 1.8 };
export const SPACE = { id: 'space', label: 'space', span: 4 };
export const ENTER = { id: 'enter', span: 2.4 };

const row = (chars) => chars.split('').map((c) => ({ id: c, label: c, char: c }));

/* The digits stay put across both layers. Hiding them behind a layer
 * switch is the single most annoying thing a phone keyboard does, and
 * a Wi-Fi key is mostly digits and letters. */
const DIGITS = row('1234567890');

export const LAYOUTS = {
  letters: [
    DIGITS,
    row('qwertyuiop'),
    row('asdfghjkl'),
    [SHIFT, ...row('zxcvbnm'), BACKSPACE],
  ],
  /* No shift on the symbols layer. Shift only has a meaning for
   * letters here - the uppercase of '#' is '#' - so a shift key on
   * this layer is one that does nothing when pressed, which is the
   * same sin as a settings toggle with no hardware behind it. */
  symbols: [
    DIGITS,
    row('!@#$%^&*()'),
    row('-_=+[]{}\\|'),
    [...row(';:\'",.<>/?'), BACKSPACE],
  ],
};

/* The two left over once the symbols layer's three rows are full.
 * Between the layers every printable ASCII character is reachable,
 * which is the point rather than a flourish: a character the keyboard
 * cannot type is a network the dash cannot join, and the owner would
 * have no way to tell why. A test checks the whole set. */
export const EXTRA_SYMBOLS = row('~`');

/** The rows for a layer, with shift applied to letters only. */
export function rowsFor(layer, shifted) {
  const base = LAYOUTS[layer] || LAYOUTS.letters;
  if (!shifted) return base;
  return base.map((r) => r.map((k) => {
    if (!k.char) return k;
    const up = k.char.toUpperCase();
    /* Digits and symbols have no shifted form here - the symbols
     * layer is where those live, so shift leaves them alone rather
     * than silently doing nothing on some keys and something on
     * others. */
    return up === k.char ? k : { ...k, id: up, label: up, char: up };
  }));
}

/** Total width of a row, in pixels, including the gaps. */
export function rowWidth(keys) {
  const spans = keys.reduce((t, k) => t + (k.span || 1), 0);
  return Math.round(spans * KEY_W + (keys.length - 1) * KEY_GAP);
}

/** Width of one key in pixels, from its span. */
export function keyWidth(key) {
  const span = key.span || 1;
  return Math.round(span * KEY_W + (span - 1) * KEY_GAP);
}

/** The label for the layer-switch key, which names where it goes. */
export function layerLabel(layer) {
  return layer === 'symbols' ? 'ABC' : '?123';
}

/**
 * Apply a key press to a string.
 *
 * Pure, so the behaviour that matters - backspace on an empty string,
 * a character landing at the end - is testable without a DOM. The
 * component holds no text of its own; it reports presses and is given
 * the value back, so there is one copy of a password in the app and
 * not two.
 */
export function applyKey(value, key) {
  const text = typeof value === 'string' ? value : '';
  if (!key) return text;
  if (key.char) return text + key.char;
  switch (key.id) {
    case 'backspace': return text.slice(0, -1);
    case 'space':     return `${text} `;
    default:          return text;
  }
}
