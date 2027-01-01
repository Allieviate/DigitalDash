import React from 'react';
import ToggleRow from './ToggleRow';
import { Sun, Moon, RefreshCw } from 'lucide-react';
import { useSettings } from '../../contexts/SettingsContext';
import { UNIT_OPTIONS, resolveUnit, settingKey } from '../../lib/units';
import { CLOCK_OPTIONS, clockIdFor, clockHour24For } from '../../lib/clockFormat';
import { useSignalAvailability } from '../../contexts/VehicleDataContext';
import { controlIsLit, isReceiving } from '../../lib/receiving';
import { API_URL } from '../../apiUrl';

// ── Shared styles ─────────────────────────────────────────────────────────────

const SECTION_LABEL = {
  fontFamily: 'Helvetica Neue, sans-serif',
  fontSize: 9,
  letterSpacing: '0.4em',
  textTransform: 'uppercase',
  color: 'rgba(255,255,255,0.25)',
  marginBottom: 16,
};

const CARD = {
  background: '#18181b',
  border: '1px solid rgba(255,255,255,0.07)',
  borderRadius: 10,
  padding: '8px 28px',
  marginBottom: 16,
};

const minMaxLabel = {
  fontFamily: 'Helvetica Neue, sans-serif',
  fontSize: 8,
  letterSpacing: '0.2em',
  color: 'rgba(255,255,255,0.15)',
};

// ── Pill Toggle ───────────────────────────────────────────────────────────────


// ── Toggle Row ────────────────────────────────────────────────────────────────

/**
 * A setting that depends on hardware shows as present but unavailable,
 * with the reason stated, rather than being hidden or lying.
 *
 * Hidden, you forget the feature exists. A manual "I have this fitted"
 * checkbox is worse still: tick it with nothing wired and the setting
 * looks like it works while doing nothing - which is the same class of
 * mistake as a gauge reading a default. So the dash decides, from
 * whether the signal is actually arriving, and unlocks itself when the
 * hardware appears.
 */

// ── Brightness Slider ─────────────────────────────────────────────────────────

function BrightnessSlider({ value, onChange }) {
  const pct = value;
  const trackFill = '#F59E0B';

  return (
    <div style={{ padding: '16px 0' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <Sun size={16} style={{ color: 'rgba(255,255,255,0.3)', flexShrink: 0 }} />
          <span style={{ fontFamily: 'Helvetica Neue, sans-serif', fontSize: 12, letterSpacing: '0.06em', color: 'rgba(255,255,255,0.65)' }}>
            Global Brightness
          </span>
        </div>
        <span style={{ fontFamily: 'monospace', fontSize: 18, fontWeight: 700, color: trackFill, minWidth: 44, textAlign: 'right' }}>
          {value}%
        </span>
      </div>

      <div style={{ position: 'relative', height: 20, display: 'flex', alignItems: 'center' }}>
        <div style={{ position: 'absolute', left: 0, right: 0, height: 4, borderRadius: 2, background: 'rgba(255,255,255,0.08)' }} />
        <div style={{
          position: 'absolute', left: 0, width: `${pct}%`, height: 4, borderRadius: 2,
          background: `linear-gradient(to right, rgba(245,158,11,0.35), ${trackFill})`,
          transition: 'width 0.08s ease',
          boxShadow: `0 0 8px ${trackFill}66`,
        }} />
        <input
          type="range" min={0} max={100} step={1} value={value}
          onChange={e => onChange(Number(e.target.value))}
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0, cursor: 'pointer', margin: 0 }}
        />
        <div style={{
          position: 'absolute', left: `calc(${pct}% - 8px)`,
          width: 16, height: 16, borderRadius: '50%',
          background: trackFill, boxShadow: `0 0 10px ${trackFill}`,
          pointerEvents: 'none', transition: 'left 0.08s ease',
        }} />
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 4 }}>
        <span style={minMaxLabel}>0%</span>
        <span style={minMaxLabel}>100%</span>
      </div>
    </div>
  );
}

// ── Units Segmented Control ───────────────────────────────────────────────────

/**
 * One quantity's unit, chosen on its own.
 *
 * The presets above are the quick path; these are the point. A single
 * imperial/metric switch cannot say "mph, Fahrenheit and bar", which
 * is a combination someone can reasonably want - and the old toggle
 * was not read by anything anyway, so nothing was being expressed at
 * all.
 */
function QuantityPicker({ label, options, value, onChange }) {
  return (
    <div style={{
      display: 'flex', alignItems: 'center', justifyContent: 'space-between',
      padding: '10px 0',
    }}>
      <div style={{
        fontFamily: 'Helvetica Neue, sans-serif', fontSize: 10,
        letterSpacing: '0.18em', textTransform: 'uppercase',
        color: 'rgba(255,255,255,0.4)',
      }}>
        {label}
      </div>
      <div style={{ display: 'flex', gap: 4 }}>
        {options.map((opt) => {
          const active = value === opt.id;
          return (
            <button
              key={opt.id}
              onClick={() => onChange(opt.id)}
              style={{
                minWidth: 52, padding: '6px 10px', borderRadius: 6,
                border: active ? '1px solid rgba(204,0,0,0.55)' : '1px solid rgba(255,255,255,0.07)',
                background: active ? 'rgba(204,0,0,0.12)' : 'rgba(255,255,255,0.02)',
                cursor: 'pointer', transition: 'all 0.2s ease',
                fontFamily: 'Helvetica Neue, sans-serif', fontSize: 10,
                letterSpacing: '0.1em', textTransform: 'uppercase',
                fontWeight: active ? 600 : 400,
                color: active ? '#fff' : 'rgba(255,255,255,0.4)',
              }}
              onMouseEnter={(e) => { if (!active) e.currentTarget.style.background = 'rgba(255,255,255,0.04)'; }}
              onMouseLeave={(e) => { if (!active) e.currentTarget.style.background = 'rgba(255,255,255,0.02)'; }}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function UnitsToggle({ value, onChange }) {
  const options = [
    { id: 'imperial', label: 'Imperial', sub: 'MPH · °F · PSI' },
    { id: 'metric',   label: 'Metric',   sub: 'KPH · °C · BAR' },
  ];

  return (
    <div style={{ padding: '16px 0' }}>
      <div style={{ fontFamily: 'Helvetica Neue, sans-serif', fontSize: 12, letterSpacing: '0.06em', color: 'rgba(255,255,255,0.65)', marginBottom: 12 }}>
        Measurement Units
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        {options.map(opt => {
          const active = value === opt.id;
          return (
            <button
              key={opt.id}
              onClick={() => onChange(opt.id)}
              style={{
                flex: 1, padding: '12px 16px', borderRadius: 8,
                border: active ? '1px solid rgba(204,0,0,0.55)' : '1px solid rgba(255,255,255,0.07)',
                background: active ? 'rgba(204,0,0,0.12)' : 'rgba(255,255,255,0.02)',
                cursor: 'pointer', textAlign: 'center',
                transition: 'all 0.2s ease',
                boxShadow: active ? '0 0 14px rgba(204,0,0,0.18)' : 'none',
              }}
              onMouseEnter={e => { if (!active) e.currentTarget.style.background = 'rgba(255,255,255,0.04)'; }}
              onMouseLeave={e => { if (!active) e.currentTarget.style.background = 'rgba(255,255,255,0.02)'; }}
            >
              <div style={{
                fontFamily: 'Helvetica Neue, sans-serif', fontSize: 11,
                letterSpacing: '0.14em', textTransform: 'uppercase', fontWeight: active ? 600 : 400,
                color: active ? '#fff' : 'rgba(255,255,255,0.4)', transition: 'color 0.2s',
              }}>
                {opt.label}
              </div>
              <div style={{
                fontFamily: 'Helvetica Neue, sans-serif', fontSize: 8,
                letterSpacing: '0.18em', textTransform: 'uppercase',
                color: active ? 'rgba(255,255,255,0.3)' : 'rgba(255,255,255,0.15)',
                marginTop: 4,
              }}>
                {opt.sub}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ── Main Component ────────────────────────────────────────────────────────────

export default function GeneralSettingsTab() {
  const { settings, updateSetting } = useSettings();
  const brightness = settings.brightness ?? 80;
  const autoDim = settings.auto_dim ?? false;
  // Derived from the per-quantity keys rather than the legacy one, so
  // the control reflects what is actually in force. Shows as neither
  // preset when the three are mixed - which is a legitimate state and
  // the reason this moved off a single toggle.
  const units = (() => {
    const t = resolveUnit(settings, 'temperature');
    const pr = resolveUnit(settings, 'pressure');
    const sp = resolveUnit(settings, 'speed');
    if (t === 'F' && pr === 'psi' && sp === 'mph') return 'imperial';
    if (t === 'C' && pr === 'bar' && sp === 'kph') return 'metric';
    return 'custom';
  })();
  const [rebooting, setRebooting] = React.useState(false);
  const [rebootError, setRebootError] = React.useState(null);
  /* TWO WARNINGS before it commits, which the owner asked for a while
     back and which "got lost in the weeds".
   
     The two say DIFFERENT things on purpose. Two identical "are you
     sure" prompts are theatre: the second tap becomes reflex and the
     gate stops being one. So the first says what will HAPPEN, and the
     second asks what the driver is ATTESTING TO. Only the second
     sends confirmed=true.
   
     REBOOT_IDLE -> REBOOT_WARN_EFFECT -> REBOOT_WARN_PARKED -> sent */
  const [rebootStage, setRebootStage] = React.useState('idle');

  const setBrightness = (val) => updateSetting('brightness', val);
  const setAutoDim = (val) => updateSetting('auto_dim', val);

  // Auto-dim follows the headlights - that is what its own sublabel
  // has always said, and the backend already declares `headlights` as
  // a BODY_GPIO signal that is "not yet wired". So no light sensor is
  // needed, just the optocouplers already planned for the other body
  // signals, and the control unlocks itself the moment that signal
  // starts arriving.
  //
  // The four-state form, not useSignalIsAvailable, which folds UNKNOWN
  // in with LIVE. That fold is right for a telltale - it should not
  // flicker while a poll is in flight - and wrong here: on a dash where
  // /api/source-status never answers, the control would look usable and
  // quietly do nothing. The cost of being strict is a brief grey while
  // the first poll lands; the cost of being loose is a setting that
  // lies. Same trade as the ECU fault panel.
  //
  // SIMULATED still counts, so this is testable on the bench rather
  // than permanently greyed.
  const headlightsAvailable = isReceiving(useSignalAvailability('headlights'));
  // Writes the three per-quantity keys, not the legacy one. The legacy
  // key is migrated only at load, so writing it here would leave the
  // control looking dead until the next boot.
  const unitFor = {
    speed: resolveUnit(settings, 'speed'),
    temperature: resolveUnit(settings, 'temperature'),
    pressure: resolveUnit(settings, 'pressure'),
  };
  const setUnitFor = (quantity, unit) => updateSetting(settingKey(quantity), unit);

  const setUnits = (val) => {
    const preset = val === 'metric'
      ? { units_temperature: 'C', units_pressure: 'bar', units_speed: 'kph' }
      : { units_temperature: 'F', units_pressure: 'psi', units_speed: 'mph' };
    for (const [key, unit] of Object.entries(preset)) updateSetting(key, unit);
  };

  /* This set a flag, cleared it three seconds later, and called
     nothing at all. The button looked like it worked and the Pi
     never restarted - a control claiming to act, which is the same
     class of dishonesty as a gauge reading a default.
   
     The backend does the deciding. It is loopback-only and refuses
     while the car is moving, and it reads the speed from the live
     snapshot rather than from anything sent here: a parked check the
     page supplies is not a check, because the page asking to reboot
     would be the page asserting it is safe to.
   
     needs_confirm comes back when the dash cannot tell whether the
     car is moving - no ECU on a bench, or a KPro that dropped out.
     The driver is asked rather than having it resolved silently in
     either direction. A KNOWN speed is refused outright and
     confirming does not override it. */
  const handleReboot = React.useCallback(async (confirmed = false) => {
    setRebooting(true);
    setRebootError(null);
    try {
      const res = await fetch(`${API_URL}/api/system/reboot`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirmed }),
      });
      const data = await res.json();
      if (data.ok) return;          // the Pi is going down; leave it spinning
      if (data.needs_confirm) {
        /* Should be unreachable: the second warning already sent
           confirmed=true, which is exactly what the backend asks for
           when it cannot tell whether the car is moving.
         
           Kept because "should be unreachable" is a claim about two
           files agreeing, and they are edited separately. If it ever
           does come back, say so plainly rather than spinning. */
        setRebootError('The dash asked for confirmation again - not restarted');
        setRebootStage('idle');
        setRebooting(false);
        return;
      }
      setRebootError(data.reason || 'Reboot failed');
      setRebootStage('idle');
    } catch (e) {
      setRebootError('Could not reach the dash');
      setRebootStage('idle');
    }
    setRebooting(false);
  }, []);

  /* What each warning SAYS. Distinct content is the whole point: a
     second copy of the first would train the driver to tap through
     both without reading either. */
  const REBOOT_WARNINGS = {
    effect: {
      title: 'Restart the dash?',
      body: 'Every gauge goes dark for about 30 seconds. '
          + 'Speed, revs and all warning lamps stop being shown '
          + 'until it comes back.',
      action: 'Continue',
    },
    parked: {
      title: 'Is the car parked?',
      body: 'The dash cannot show you anything while it restarts. '
          + 'Do not do this while driving or with the engine running '
          + 'somewhere you need to watch it.',
      action: 'Parked - restart now',
    },
  };

  return (
    <div style={{ maxWidth: 600 }}>

      {/* ── Display & Appearance ── */}
      <div style={SECTION_LABEL}>Display &amp; Appearance</div>
      <div style={CARD}>
        <BrightnessSlider value={brightness} onChange={setBrightness} />
        <div style={{ borderTop: '1px solid rgba(255,255,255,0.05)' }}>
          <ToggleRow
            icon={Moon}
            label="Auto-Dim at Night"
            sublabel="Headlight Sync"
            enabled={autoDim}
            onChange={setAutoDim}
            unavailable={!headlightsAvailable}
            unavailableReason="No headlight signal — body wiring not connected"
            accentColor="#7C3AED"
            glowColor="rgba(124,58,237,0.5)"
            last
          />
        </div>
      </div>

      {/* ── Localization ── */}
      <div style={{ ...SECTION_LABEL, marginTop: 8 }}>Localization</div>
      <div style={CARD}>
        <UnitsToggle value={units} onChange={setUnits} />
        <div style={{ borderTop: '1px solid rgba(255,255,255,0.05)', paddingTop: 6 }}>
          <QuantityPicker
            label="Speed"
            options={UNIT_OPTIONS.speed}
            value={unitFor.speed}
            onChange={(u) => setUnitFor('speed', u)}
          />
          <QuantityPicker
            label="Temperature"
            options={UNIT_OPTIONS.temperature}
            value={unitFor.temperature}
            onChange={(u) => setUnitFor('temperature', u)}
          />
          <QuantityPicker
            label="Pressure"
            options={UNIT_OPTIONS.pressure}
            value={unitFor.pressure}
            onChange={(u) => setUnitFor('pressure', u)}
          />
          {/* With the units rather than under Display, because it is
              the same kind of choice - how a number is written, not
              what is measured - and it is where the owner put it:
              "maybe that would go under time. In the general
              settings." */}
          <QuantityPicker
            label="Clock"
            options={CLOCK_OPTIONS}
            value={clockIdFor(settings.clock_24h)}
            onChange={(id) => updateSetting('clock_24h', clockHour24For(id))}
          />
        </div>
      </div>

      {/* ── System Power ── */}
      <div style={{ ...SECTION_LABEL, marginTop: 8 }}>System Power</div>
      <div style={{ ...CARD, padding: '20px 28px' }}>
        {/* onClick is () => handleReboot(false), NOT handleReboot.
            onClick passes React's click event as the first argument,
            and an event object is truthy - so `confirmed` would have
            been true on every click and the confirmation gate would
            never have fired once.
          
            This comment sits ABOVE the element: a JSX comment inside
            an attribute list is a syntax error, which is the second
            time that has caught me today. */}
        <button
          onClick={() => setRebootStage('effect')}
          disabled={rebooting || rebootStage !== 'idle'}
          style={{
            width: '100%', padding: '16px 24px', borderRadius: 8,
            border: rebooting ? '1px solid rgba(251,146,60,0.25)' : '1px solid rgba(251,146,60,0.4)',
            background: rebooting ? 'rgba(251,146,60,0.05)' : 'rgba(251,146,60,0.1)',
            cursor: rebooting ? 'not-allowed' : 'pointer',
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12,
            transition: 'all 0.2s ease',
            boxShadow: rebooting ? 'none' : '0 0 16px rgba(251,146,60,0.15)',
            opacity: rebooting ? 0.6 : 1,
          }}
          onMouseEnter={e => { if (!rebooting) e.currentTarget.style.background = 'rgba(251,146,60,0.18)'; }}
          onMouseLeave={e => { if (!rebooting) e.currentTarget.style.background = 'rgba(251,146,60,0.1)'; }}
        >
          <RefreshCw
            size={16}
            style={{
              color: '#FB923C',
              animation: rebooting ? 'spin 1s linear infinite' : 'none',
            }}
          />
          <span style={{
            fontFamily: 'Helvetica Neue, sans-serif', fontSize: 11,
            letterSpacing: '0.22em', textTransform: 'uppercase', fontWeight: 500,
            color: rebooting ? 'rgba(251,146,60,0.5)' : '#FB923C',
            transition: 'color 0.2s',
          }}>
            {rebooting ? 'Rebooting System...' : 'Reboot System'}
          </span>
        </button>

        {rebootStage !== 'idle' && (() => {
          const w = REBOOT_WARNINGS[rebootStage];
          const last = rebootStage === 'parked';
          return (
            <div style={{ marginTop: 14 }} data-testid={`reboot-warn-${rebootStage}`}>
              <div style={{
                fontFamily: 'Helvetica Neue, sans-serif', fontSize: 12,
                letterSpacing: '0.14em', textTransform: 'uppercase',
                color: '#FB923C', marginBottom: 8, fontWeight: 500,
              }}>{w.title}</div>
              <div style={{
                fontFamily: 'Helvetica Neue, sans-serif', fontSize: 11,
                lineHeight: 1.6, color: 'rgba(255,255,255,0.65)',
                marginBottom: 12,
              }}>{w.body}</div>
              {/* Step 1 of 2 / 2 of 2, so the driver can see there is
                  another one coming and does not read the first as
                  the commit. */}
              <div style={{
                fontFamily: 'Helvetica Neue, sans-serif', fontSize: 9,
                letterSpacing: '0.2em', color: 'rgba(255,255,255,0.35)',
                marginBottom: 10,
              }}>{last ? 'STEP 2 OF 2' : 'STEP 1 OF 2'}</div>
              <div style={{ display: 'flex', gap: 10 }}>
                <button
                  data-testid={`reboot-advance-${rebootStage}`}
                  onClick={() => {
                    if (last) { setRebootStage('sending'); handleReboot(true); }
                    else setRebootStage('parked');
                  }}
                  style={{
                    flex: 1, padding: '10px 16px', borderRadius: 6,
                    border: '1px solid rgba(251,146,60,0.5)',
                    background: 'rgba(251,146,60,0.14)', cursor: 'pointer',
                    fontFamily: 'Helvetica Neue, sans-serif', fontSize: 10,
                    letterSpacing: '0.18em', textTransform: 'uppercase',
                    color: '#FB923C',
                  }}
                >{w.action}</button>
                <button
                  data-testid="reboot-cancel"
                  onClick={() => setRebootStage('idle')}
                  style={{
                    flex: 1, padding: '10px 16px', borderRadius: 6,
                    border: '1px solid rgba(255,255,255,0.18)',
                    background: 'transparent', cursor: 'pointer',
                    fontFamily: 'Helvetica Neue, sans-serif', fontSize: 10,
                    letterSpacing: '0.18em', textTransform: 'uppercase',
                    color: 'rgba(255,255,255,0.6)',
                  }}
                >Cancel</button>
              </div>
            </div>
          );
        })()}

        {rebootError && (
          <div
            data-testid="reboot-error"
            style={{
              marginTop: 14,
              fontFamily: 'Helvetica Neue, sans-serif', fontSize: 11,
              letterSpacing: '0.1em', color: 'rgba(248,113,113,0.9)',
            }}
          >{rebootError}</div>
        )}

        <div style={{
          marginTop: 12, fontFamily: 'Helvetica Neue, sans-serif',
          fontSize: 9, letterSpacing: '0.2em', textTransform: 'uppercase',
          color: 'rgba(255,255,255,0.15)', textAlign: 'center',
        }}>
          This will restart the HMI process
        </div>
      </div>

      {/* Spin keyframe */}
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>

      {/* Footer note */}
      <div style={{ textAlign: 'center', marginTop: 8 }}>
        <span style={{
          fontFamily: 'Helvetica Neue, sans-serif', fontSize: 9,
          letterSpacing: '0.3em', textTransform: 'uppercase',
          color: 'rgba(255,255,255,0.12)',
          border: '1px solid rgba(255,255,255,0.06)',
          borderRadius: 3, padding: '4px 10px',
        }}>
          Settings saved locally
        </span>
      </div>
    </div>
  );
}
