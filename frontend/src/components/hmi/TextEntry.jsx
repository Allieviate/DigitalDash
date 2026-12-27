import React, { useState, useEffect } from 'react';
import { Eye, EyeOff, X } from 'lucide-react';
import { COLORS } from '../../cluster/theme';
import {
  rowsFor, rowWidth, keyWidth, layerLabel, applyKey,
  KEY_H, KEY_GAP, LAYER, SPACE, ENTER, EXTRA_SYMBOLS,
} from '../../lib/keyboardLayout';

/*
 * Typing on the dash, with no USB keyboard attached.
 *
 * A full-screen overlay rather than a bar along the bottom. The panel
 * is 720px tall; a keyboard big enough to hit with a finger takes
 * most of that, and docking it would leave the field it is feeding
 * either hidden behind it or scrolled somewhere off-screen. Taking
 * the whole screen means the thing being typed is always in sight,
 * directly above the keys.
 *
 * It holds no text. Presses are reported upward and the value comes
 * back as a prop, so a password exists in one place in the app rather
 * than two - the field's owner clears it, and there is no second copy
 * left behind in here when this unmounts.
 *
 * A USB keyboard still works throughout. This is an addition, not a
 * replacement: the owner keeps one connected and it is faster.
 */

const FACE = {
  height: KEY_H,
  borderRadius: 8,
  background: '#26262c',
  color: 'rgba(255,255,255,0.92)',
  fontFamily: 'Helvetica Neue, Helvetica, Arial, sans-serif',
  fontSize: 21,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  cursor: 'pointer',
  userSelect: 'none',
  border: 'none',
  padding: 0,
};

function Key({ k, width, onPress, active, tone }) {
  return (
    <button
      type="button"
      onClick={() => onPress(k)}
      data-testid={`key-${k.id}`}
      aria-label={k.label || k.id}
      style={{
        ...FACE,
        width,
        background: tone === 'go' ? '#2563EB' : (active ? '#3d4654' : FACE.background),
        fontSize: k.char ? 21 : 16,
      }}
    >
      {k.label}
    </button>
  );
}

export default function TextEntry({
  title,
  value,
  onChange,
  onSubmit,
  onCancel,
  submitLabel = 'Done',
  secret = false,
  placeholder = '',
}) {
  const [layer, setLayer] = useState('letters');
  const [shifted, setShifted] = useState(false);
  const [revealed, setRevealed] = useState(false);

  /* Never carries a reveal from one entry into the next. */
  useEffect(() => () => setRevealed(false), []);

  const press = (k) => {
    if (k.id === 'shift') { setShifted((s) => !s); return; }
    if (k.id === 'layer') {
      /* Shift is dropped on the way across. The symbols layer has no
       * shift key to unset it with, so a shift left latched here
       * would come back on returning to the letters - a capital
       * appearing from a press made a minute earlier. */
      setShifted(false);
      setLayer((l) => (l === 'letters' ? 'symbols' : 'letters'));
      return;
    }
    if (k.id === 'enter') { onSubmit(); return; }
    onChange(applyKey(value, k));
    /* Shift is one-shot, the way every phone does it. Holding it
     * across a whole passphrase is almost never what was meant. */
    if (k.char && shifted) setShifted(false);
  };

  const rows = rowsFor(layer, shifted);
  const bottom = [
    { ...LAYER, label: layerLabel(layer) },
    ...EXTRA_SYMBOLS,
    SPACE,
    { ...ENTER, label: submitLabel },
  ];

  const shown = secret && !revealed ? '•'.repeat(value.length) : value;

  return (
    <div
      data-testid="text-entry"
      style={{
        position: 'fixed', inset: 0, zIndex: 100,
        background: COLORS.scrimStrong,
        display: 'flex', flexDirection: 'column',
        alignItems: 'center', justifyContent: 'center',
        gap: 18,
      }}
    >
      <div style={{
        display: 'flex', alignItems: 'center', gap: 16,
        width: rowWidth(rows[1]), maxWidth: '94vw',
      }}>
        <span style={{
          fontFamily: 'Helvetica Neue, Helvetica, Arial, sans-serif',
          fontSize: 13, letterSpacing: '0.18em', textTransform: 'uppercase',
          color: 'rgba(255,255,255,0.35)', whiteSpace: 'nowrap',
        }}>
          {title}
        </span>
        <div style={{ flex: 1 }} />
        <button
          type="button"
          onClick={onCancel}
          data-testid="entry-cancel"
          aria-label="Cancel"
          style={{ ...FACE, height: 40, width: 40, background: 'none', fontSize: 15 }}
        >
          <X size={20} />
        </button>
      </div>

      <div style={{
        display: 'flex', alignItems: 'center', gap: 12,
        width: rowWidth(rows[1]), maxWidth: '94vw',
        background: '#121216',
        border: '1px solid rgba(255,255,255,0.14)',
        borderRadius: 10, padding: '0 14px', height: 62,
      }}>
        <span
          data-testid="entry-value"
          style={{
            flex: 1, minWidth: 0, overflow: 'hidden', whiteSpace: 'nowrap',
            direction: 'rtl', textAlign: 'left',
            fontFamily: secret && !revealed
              ? 'Helvetica Neue, sans-serif'
              : 'SFMono-Regular, Menlo, monospace',
            fontSize: 22,
            letterSpacing: secret && !revealed ? '0.18em' : 0,
            color: value.length ? 'rgba(255,255,255,0.95)' : 'rgba(255,255,255,0.25)',
          }}
        >
          {value.length ? shown : placeholder}
        </span>
        {secret && (
          /* Off by default and gone when this closes. A long WPA key
           * typed blind on a touchscreen fails as "Wrong password"
           * with no clue which character was wrong, so the choice to
           * look is worth offering - as a deliberate press, which is
           * a different thing from the dash putting a password on
           * screen by itself. */
          <button
            type="button"
            onClick={() => setRevealed((r) => !r)}
            data-testid="entry-reveal"
            aria-label={revealed ? 'Hide' : 'Show'}
            style={{ ...FACE, height: 40, width: 44, background: 'none' }}
          >
            {revealed ? <EyeOff size={19} /> : <Eye size={19} />}
          </button>
        )}
      </div>

      <div
        data-testid="keyboard"
        style={{ display: 'flex', flexDirection: 'column', gap: KEY_GAP, alignItems: 'center' }}
      >
        {rows.map((r, i) => (
          <div key={i} style={{ display: 'flex', gap: KEY_GAP }}>
            {r.map((k) => (
              <Key
                key={k.id}
                k={k}
                width={keyWidth(k)}
                onPress={press}
                active={k.id === 'shift' && shifted}
              />
            ))}
          </div>
        ))}
        <div style={{ display: 'flex', gap: KEY_GAP }}>
          {bottom.map((k) => (
            <Key
              key={k.id}
              k={k}
              width={keyWidth(k)}
              onPress={press}
              tone={k.id === 'enter' ? 'go' : undefined}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
