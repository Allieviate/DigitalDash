/**
 * One settings row: an icon, a label, and a switch.
 *
 * This lived twice - once in GeneralSettingsTab and once in
 * ConnectivityTab - with the two copies differing only in whitespace
 * and in how accentColor defaulted. The logic that decides whether a
 * row reads as lit was already shared through controlIsLit; the
 * markup around it was not, so a change to the look had to be made in
 * two places and would eventually have been made in one.
 */
import React from 'react';
import { controlIsLit } from '../../lib/receiving';

/* PillToggle lives here because ToggleRow is its only user. It was
 * duplicated in the same two files, differing only in line breaks -
 * the extraction missed it at first because the dependency check was
 * a list of identifiers I expected rather than a scan of the ones
 * actually referenced. The mount tests caught it: both tabs threw
 * ReferenceError: PillToggle is not defined. */
function PillToggle({ enabled, onChange, accentColor = '#CC0000', glowColor = 'rgba(204,0,0,0.5)' }) {
  return (
    <button
      onClick={() => onChange(!enabled)}
      style={{
        width: 44, height: 24, borderRadius: 12,
        border: 'none', cursor: 'pointer',
        background: enabled ? accentColor : 'rgba(255,255,255,0.1)',
        position: 'relative',
        transition: 'background 0.25s ease',
        boxShadow: enabled ? `0 0 12px ${glowColor}` : 'none',
        flexShrink: 0,
      }}
    >
      <div style={{
        position: 'absolute', top: 3,
        left: enabled ? 23 : 3,
        width: 18, height: 18, borderRadius: '50%',
        background: '#fff',
        transition: 'left 0.25s ease',
      }} />
    </button>
  );
}

function ToggleRow({
  icon: Icon, label, sublabel, enabled, onChange,
  accentColor = '#CC0000', glowColor, last,
  unavailable = false, unavailableReason = null,
}) {
  // Greyed, not hidden, and never shown as on: an unavailable setting
  // that still reads as enabled from a previous session would be
  // claiming to do something it cannot.
  const lit = controlIsLit(enabled, unavailable);
  return (
    <div style={{
      display: 'flex', alignItems: 'center', justifyContent: 'space-between',
      padding: '16px 0',
      borderBottom: last ? 'none' : '1px solid rgba(255,255,255,0.05)',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
        <Icon size={16} style={{ color: lit ? accentColor : 'rgba(255,255,255,0.2)', transition: 'color 0.25s', flexShrink: 0, opacity: unavailable ? 0.5 : 1 }} />
        <div>
          <div style={{
            fontFamily: 'Helvetica Neue, sans-serif', fontSize: 12,
            letterSpacing: '0.06em',
            color: unavailable ? 'rgba(255,255,255,0.3)'
              : lit ? '#fff' : 'rgba(255,255,255,0.45)',
            transition: 'color 0.2s',
          }}>
            {label}
          </div>
          {(unavailable ? unavailableReason : sublabel) && (
            <div style={{
              fontFamily: 'Helvetica Neue, sans-serif', fontSize: 9,
              letterSpacing: '0.2em', textTransform: 'uppercase',
              color: unavailable ? 'rgba(245,158,11,0.65)'
                : lit ? 'rgba(255,255,255,0.35)' : 'rgba(255,255,255,0.15)',
              marginTop: 3, transition: 'color 0.2s',
            }}>
              {unavailable ? unavailableReason : sublabel}
            </div>
          )}
        </div>
      </div>
      <div style={{ opacity: unavailable ? 0.3 : 1, pointerEvents: unavailable ? 'none' : 'auto' }}>
        <PillToggle
          enabled={lit}
          onChange={unavailable ? () => {} : onChange}
          accentColor={accentColor}
          glowColor={glowColor}
        />
      </div>
    </div>
  );
}

export default ToggleRow;
