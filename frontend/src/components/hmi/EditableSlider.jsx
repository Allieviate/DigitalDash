/**
 * A slider whose number you can click and type into.
 *
 * Dragging is good for "a bit more than that" and bad for "exactly
 * 8500". The owner asked for both, so the readout is a button that
 * becomes a text field.
 *
 * Three things this has to get right, none of them obvious:
 *
 * 1. While you are typing, the value must NOT be pushed upstream on
 *    every keystroke. Typing "9500" passes through "9", which on a
 *    slider bounded at 7000 would clamp to 7000 and fight the next
 *    character. So the draft is held locally and committed on Enter or
 *    blur, and Escape abandons it.
 *
 * 2. The committed value still goes through the same clamping and
 *    snapping as the slider. A typed 8347 on a 500-step scale has to
 *    land somewhere the dial can draw, and refusing it outright would
 *    be worse than rounding it.
 *
 * 3. Empty or nonsense reverts rather than writing a zero. A tach
 *    scale of 0 is not a setting anyone meant.
 */
import React, { useState, useRef, useEffect } from 'react';

export default function EditableSlider({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
  color = '#CC0000',
  hint = null,
  unit = '',
  disabled = false,
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const inputRef = useRef(null);

  useEffect(() => {
    if (editing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [editing]);

  const startEditing = () => {
    if (disabled) return;
    setDraft(String(value));
    setEditing(true);
  };

  const commit = () => {
    const n = Number(draft);
    // Empty, blank or junk reverts. Writing 0 because someone cleared
    // the field and clicked away is not what they asked for.
    if (draft.trim() !== '' && Number.isFinite(n)) {
      const snapped = step > 0 ? Math.round(n / step) * step : n;
      onChange(Math.max(min, Math.min(max, snapped)));
    }
    setEditing(false);
  };

  const onKeyDown = (e) => {
    if (e.key === 'Enter') commit();
    if (e.key === 'Escape') setEditing(false);   // abandon, keep the old value
  };

  const readout = { fontFamily: 'monospace', fontSize: 14, fontWeight: 'bold', color };

  return (
    <div style={{ marginBottom: 24, opacity: disabled ? 0.4 : 1 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <span style={{ fontFamily: 'Helvetica Neue, sans-serif', fontSize: 10, letterSpacing: '0.2em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.5)' }}>
          {label}
        </span>

        {editing ? (
          <input
            ref={inputRef}
            type="text"
            inputMode="numeric"
            value={draft}
            data-testid={`edit-${label}`}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={onKeyDown}
            style={{
              ...readout,
              width: 92,
              textAlign: 'right',
              background: 'rgba(255,255,255,0.06)',
              border: `1px solid ${color}`,
              borderRadius: 4,
              padding: '2px 6px',
              outline: 'none',
            }}
          />
        ) : (
          <button
            type="button"
            onClick={startEditing}
            disabled={disabled}
            data-testid={`readout-${label}`}
            title={disabled ? undefined : 'Click to type a value'}
            style={{
              ...readout,
              background: 'transparent',
              border: '1px solid transparent',
              borderRadius: 4,
              padding: '2px 6px',
              cursor: disabled ? 'default' : 'text',
            }}
          >
            {value}{unit ? ` ${unit}` : ''}
          </button>
        )}
      </div>

      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        data-testid={`slider-${label}`}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{
          width: '100%',
          appearance: 'none',
          height: '4px',
          background: 'rgba(255,255,255,0.1)',
          borderRadius: '2px',
          outline: 'none',
          cursor: disabled ? 'default' : 'pointer',
        }}
      />

      {hint && (
        <div style={{ fontFamily: 'Helvetica Neue, sans-serif', fontSize: 11, color: 'rgba(255,255,255,0.35)', marginTop: 6 }}>
          {hint}
        </div>
      )}
    </div>
  );
}
