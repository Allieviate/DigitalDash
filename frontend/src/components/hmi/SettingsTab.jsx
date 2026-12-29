import React, { useState } from 'react';
import { Activity, ChevronRight, Info, Sliders, Wifi, X } from 'lucide-react';
import DiagnosticsTab from './DiagnosticsTab';
import AboutTab from './AboutTab';
import EditableSlider from './EditableSlider';
import ReadoutPicker from './ReadoutPicker';
import ConnectivityTab from './ConnectivityTab';
import { Settings2, Smartphone, LayoutGrid, Car } from 'lucide-react'; 
import GeneralSettingsTab from './GeneralSettingsTab';
import ClusterTab from './ClusterTab';
import AndroidAutoTab from './AndroidAutoTab';
import { useSettings } from '../../contexts/SettingsContext';
import { VTEC_COLORS, VTEC_COLOR_DEFAULT } from '../../cluster/theme';
import {
  TACH_MIN, TACH_MAX, TACH_STEP, tachMax, redlineStart, shiftPoints, MIN_GAP,
} from '../../cluster/tachScale';
import { clusterById, DEFAULT_CLUSTER_ID } from '../../cluster/registry';
import { COLORS } from '../../cluster/theme';
import { LAMP_CONSEQUENCE } from './WarningPanel';
import { speedoScale, SPEEDO_MAX_OPTIONS, SPEEDO_MAX_DEFAULT } from '../../cluster/speedoScale';
import { useUnit } from '../../lib/useUnit';
import { GEAR_COUNT_OPTIONS, GEAR_COUNT_DEFAULT } from '../../cluster/gearStack';

const SHIFT_LIGHT_STYLES = [
  { id: 'classic', label: 'Classic', hint: 'Single orange-red bar' },
  { id: 'sequential', label: 'Sequential', hint: 'Green through amber into red' },
];

/* The four info gauges, what can feed them, and where each one is
 * actually drawn.
 *
 * The last part was missing and it made two of these toggles silent.
 * Every one of them claimed "switch a gauge off and it is gone", but
 * `gauge_visibility` was read only by the Default Layout - so on
 * Track, the cluster that ships, coolant and fuel carried on as if
 * nothing had happened. That is fixed: the edge gauges honour the
 * setting now.
 *
 * Battery and oil pressure are a different case and cannot be fixed
 * the same way, because Track has no such gauge to hide. Battery is a
 * telltale there, and oil pressure is one of the middle readouts,
 * which the driver already chooses for themselves. Saying so is
 * better than a switch that works on one cluster and does nothing on
 * the other with no way to tell which you are on.
 */
const GAUGE_TOGGLES = [
  { key: 'coolant', label: 'Coolant temperature' },
  {
    key: 'battery',
    label: 'Battery voltage',
    note: 'Default Layout only. Track shows this as a telltale, not a gauge.',
  },
  {
    key: 'fuel',
    label: 'Fuel level',
    note: 'No source until a sender is wired to a KPro analog input. '
      + 'Track has no separate low-fuel lamp, so hiding this gauge removes '
      + 'the low-fuel warning with it.',
  },
  {
    key: 'oil_pressure',
    label: 'Oil pressure',
    note: 'No source until a sender is wired to a KPro analog input. '
      + 'Default Layout only - on Track, oil pressure is one of the middle readouts.',
  },
];

/* The telltales a driver is allowed to hide, and where each one is
 * drawn.
 *
 * `lamp_visibility` has existed for a while with no control anywhere,
 * so the only way to set it was to edit the stored settings by hand.
 * LAMP_CONSEQUENCE was written at the same time - one plain sentence
 * per lamp saying what hiding it actually costs - and then shown to
 * nobody, because there was no screen to put it on. This is that
 * screen.
 *
 * The lamps that cannot be hidden are deliberately absent rather
 * than greyed out: a disabled switch implies the rule is a preference
 * someone could change, and it is not.
 *
 * On both clusters that is OIL PRESSURE, TEMP HIGH and BRAKE. Track
 * adds CHARGING and AIRBAG - the owner's call on 2026-12-28, after
 * they turned out to be hideable by the catalogue and absent from the
 * setting, so nothing could hide them and no screen said why.
 *
 * "Cannot be hidden" means the slot keeps its place and stays dark
 * until something fires. It does NOT mean the lamp is lit all the
 * time, which is how the phrase was first read aloud and is nonsense
 * - a telltale that never goes out tells you nothing.
 *
 * The two clusters do not carry the same set, so `where` says which
 * one a toggle reaches. Track has no low-fuel and no service lamp at
 * all, which is the same honesty problem the gauge toggles had in
 * #183: a switch that works on one cluster and silently does nothing
 * on the other, with no way to tell which you are looking at.
 */
const LAMP_TOGGLES = [
  { key: 'check_engine', label: 'Check engine' },
  { key: 'abs_warning', label: 'ABS' },
  {
    key: 'low_fuel',
    label: 'Low fuel',
    where: 'Default Layout only. Track has no low-fuel telltale, so there '
      + 'the fuel gauge is the only thing warning you.',
  },
  {
    key: 'maintenance',
    label: 'Service',
    where: 'Default Layout only. Track has no service telltale.',
  },
];

// ── Vehicle Parameters Tab with RPM & Shift Light Controls ──
/* Exported so the telltale and gauge sections can be rendered on
 * their own. The consequence copy is the part that most needs it: it
 * exists to be read by a driver at the moment they hide a lamp, and
 * a deliberate break proved nothing noticed when it stopped being
 * rendered at all. Copy nobody can see is the same defect as a
 * setting nobody reads. */
export const VehicleParamsTab = () => {
  const { settings, updateSetting } = useSettings();

  // Read from persisted settings, fallback to defaults
  const shiftStyle = settings.shift_light_style ?? 'classic';
  /* Read through tachScale so the screen can never offer a value the
     cluster would then clamp. The old sliders ran 3000-9000 and
     5000-10000 regardless of the dial, which is how you ended up
     having to fight all three into position. */
  const maxRpm = tachMax(settings.tach_max_rpm);
  const redline = redlineStart(settings.redline_start, maxRpm);
  const shift = shiftPoints(
    { start: settings.shift_start, stage1: settings.shift_stage1, stage2: settings.shift_stage2 },
    maxRpm,
  );
  const milBorders = settings.mil_borders ?? false;
  const gaugeVisibility = settings.gauge_visibility ?? {};

  /* The dial the current choice produces, in the unit the dash is
     actually showing. In mph the numerals are the setting; in km/h
     they are a round number above the conversion, so the screen says
     which rather than letting the owner find out by looking at the
     cluster. */
  const gearCount = settings.gear_count ?? GEAR_COUNT_DEFAULT;
  const demoNotifications = settings.demo_notifications === true;
  const speedoMax = settings.speedo_max ?? SPEEDO_MAX_DEFAULT;
  const speedUnit = useUnit('speed');
  const speedoDial = speedoScale(speedoMax, speedUnit);
  const speedoHint = speedUnit === 'kph'
    ? `Shown in km/h, the dial counts to ${speedoDial.max} in ${speedoDial.step}s — the nearest round scale at or above ${speedoMax} mph.`
    : `Numerals every ${speedoDial.step}. The factory dial stopped at 130, behind the original A20.`;

  const setShiftStyle = (val) => updateSetting('shift_light_style', val);
  const setSpeedoMax = (val) => updateSetting('speedo_max', val);
  const setGearCount = (val) => updateSetting('gear_count', val);
  const setDemoNotifications = (val) => updateSetting('demo_notifications', val);
  const setTachMax = (val) => updateSetting('tach_max_rpm', val);
  const setRedline = (val) => updateSetting('redline_start', val);
  const setShiftStart = (val) => updateSetting('shift_start', val);
  const setShiftStage1 = (val) => updateSetting('shift_stage1', val);
  const setShiftStage2 = (val) => updateSetting('shift_stage2', val);
  const setMilBorders = (val) => updateSetting('mil_borders', val);
  const vtecColor = settings.vtec_color ?? VTEC_COLOR_DEFAULT;
  const setVtecColor = (val) => updateSetting('vtec_color', val);
  /* Greyed rather than hidden on a cluster with no VTEC indicator:
     the owner's rule for every control whose thing is absent. */
  const activeCluster = clusterById(settings.cluster_id ?? DEFAULT_CLUSTER_ID);
  const vtecApplies = Boolean(activeCluster && activeCluster.vtecIndicator);
  const setGaugeVisible = (key, val) =>
    updateSetting('gauge_visibility', { ...gaugeVisibility, [key]: val });
  const lampVisibility = settings.lamp_visibility ?? {};
  const setLampVisible = (key, val) =>
    updateSetting('lamp_visibility', { ...lampVisibility, [key]: val });

  // A helper component for our custom sliders

  return (
    <div className="flex flex-col gap-8 h-full">
      
      {/* ── RPM & Shift Lights Section ── */}
      <div style={{ background: '#18181b', border: '1px solid rgba(255,255,255,0.07)', borderRadius: 10, padding: '24px' }}>
        <h3 style={{ fontFamily: 'Orbitron, sans-serif', fontSize: 16, color: '#fff', marginBottom: 20, letterSpacing: '0.1em' }}>
          TACHOMETER
        </h3>

        {/* The scale, a slider rather than four fixed buttons. 500 rpm
            steps, because numerals are drawn every 1000 and a maximum
            like 8347 leaves a sliver of unlabelled arc that reads as a
            mistake rather than a setting. */}
        <EditableSlider
          label="Scale"
          value={maxRpm} min={TACH_MIN} max={TACH_MAX} step={TACH_STEP}
          onChange={setTachMax} color="#fff" unit="RPM"
          hint="How far the dial counts. Numerals every 1000."
        />

        <EditableSlider
          label="Redline starts at"
          value={redline} unit="RPM" min={1000} max={maxRpm - MIN_GAP} step={100}
          onChange={setRedline} color="#DC2626"
          hint={`The red band runs from here to ${maxRpm / 1000}, and the numerals from here up draw red.`}
        />
      </div>

      {/* ── Notifications ── */}
      <div style={{ background: '#18181b', border: '1px solid rgba(255,255,255,0.07)', borderRadius: 10, padding: '24px' }}>
        <h3 style={{ fontFamily: 'Orbitron, sans-serif', fontSize: 16, color: '#fff', marginBottom: 8, letterSpacing: '0.1em' }}>
          NOTIFICATIONS
        </h3>
        <div style={{ fontFamily: 'Helvetica Neue, sans-serif', fontSize: 11, color: 'rgba(255,255,255,0.35)', marginBottom: 18, lineHeight: 1.5 }}>
          Track only, for now.
        </div>

        <label style={{ display: 'flex', alignItems: 'flex-start', gap: 12, cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={demoNotifications}
            onChange={(e) => setDemoNotifications(e.target.checked)}
            data-testid="demo-notifications-toggle"
            aria-label="Simulated door and belt notifications"
            style={{ marginTop: 3, width: 16, height: 16, accentColor: '#CC0000', cursor: 'pointer' }}
          />
          <span>
            <span style={{ fontFamily: 'Helvetica Neue, sans-serif', fontSize: 13, color: '#fff' }}>
              Simulated door and belt notices
            </span>
            {/* Spelled out rather than softened. The honesty rule has
                no exception for a feature someone wants to look at. */}
            <span
              style={{ display: 'block', fontFamily: 'Helvetica Neue, sans-serif', fontSize: 11, color: 'rgba(255,255,255,0.35)', marginTop: 4, lineHeight: 1.5 }}
              data-testid="demo-notifications-caveat"
            >
              Invented. FRAN has no door, hood, trunk or belt switch
              wired to anything the dash can read, so these are made
              up and each one is marked SIMULATED on screen. For
              seeing how the slot behaves — not for driving on.
            </span>
          </span>
        </label>
      </div>

      {/* ── Transmission ── */}
      <div style={{ background: '#18181b', border: '1px solid rgba(255,255,255,0.07)', borderRadius: 10, padding: '24px' }}>
        <h3 style={{ fontFamily: 'Orbitron, sans-serif', fontSize: 16, color: '#fff', marginBottom: 8, letterSpacing: '0.1em' }}>
          TRANSMISSION
        </h3>
        <div style={{ fontFamily: 'Helvetica Neue, sans-serif', fontSize: 11, color: 'rgba(255,255,255,0.35)', marginBottom: 18, lineHeight: 1.5 }}>
          Forward gears. The gear strip draws this many, and a gear
          above it is one the box does not have.
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          {GEAR_COUNT_OPTIONS.map((n) => {
            const isActive = gearCount === n;
            return (
              <button
                key={n}
                onClick={() => setGearCount(n)}
                data-testid={`gear-count-${n}`}
                aria-label={`${n} forward gears`}
                style={{
                  flex: 1,
                  padding: '12px 0',
                  borderRadius: 8,
                  cursor: 'pointer',
                  fontFamily: 'Orbitron, sans-serif',
                  fontSize: 14,
                  color: isActive ? '#fff' : 'rgba(255,255,255,0.7)',
                  background: isActive ? 'rgba(204,0,0,0.12)' : 'rgba(255,255,255,0.03)',
                  border: isActive ? '1px solid rgba(204,0,0,0.55)' : '1px solid rgba(255,255,255,0.08)',
                  transition: 'all 0.18s ease',
                }}
              >
                {n}-speed
              </button>
            );
          })}
        </div>
        {/* The honest limit of what this does. KPro calculates forward
            gears from the rpm/speed ratio rather than sensing them,
            and FRAN's came out of an RSX - so a wrong gear within
            range is indistinguishable from a right one, and saying
            otherwise here would make the setting sound like it fixed
            the readout. */}
        <div
          style={{ fontFamily: 'Helvetica Neue, sans-serif', fontSize: 11, color: 'rgba(255,255,255,0.35)', marginTop: 12, lineHeight: 1.5 }}
          data-testid="gear-count-caveat"
        >
          Neutral and reverse are measured by switches. Forward gears
          are calculated by the ECU from the rpm/speed ratio, so this
          catches a gear the box cannot have — not one that is simply
          wrong.
        </div>
      </div>

      {/* ── Speedometer ── */}
      <div style={{ background: '#18181b', border: '1px solid rgba(255,255,255,0.07)', borderRadius: 10, padding: '24px' }}>
        <h3 style={{ fontFamily: 'Orbitron, sans-serif', fontSize: 16, color: '#fff', marginBottom: 8, letterSpacing: '0.1em' }}>
          SPEEDOMETER
        </h3>
        <div style={{ fontFamily: 'Helvetica Neue, sans-serif', fontSize: 11, color: 'rgba(255,255,255,0.35)', marginBottom: 18, lineHeight: 1.5 }}>
          Default Layout only — Track shows speed as a readout, with no
          dial to scale.
        </div>

        <div style={{ fontFamily: 'Helvetica Neue, sans-serif', fontSize: 10, letterSpacing: '0.2em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.5)', marginBottom: 10 }}>
          Dial counts to
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          {SPEEDO_MAX_OPTIONS.map((mph) => {
            const isActive = speedoMax === mph;
            return (
              <button
                key={mph}
                onClick={() => setSpeedoMax(mph)}
                data-testid={`speedo-max-${mph}`}
                aria-label={`Speedometer dial counts to ${mph} mph`}
                style={{
                  flex: 1,
                  padding: '12px 0',
                  borderRadius: 8,
                  cursor: 'pointer',
                  fontFamily: 'Orbitron, sans-serif',
                  fontSize: 14,
                  color: isActive ? '#fff' : 'rgba(255,255,255,0.7)',
                  background: isActive ? 'rgba(204,0,0,0.12)' : 'rgba(255,255,255,0.03)',
                  border: isActive ? '1px solid rgba(204,0,0,0.55)' : '1px solid rgba(255,255,255,0.08)',
                  transition: 'all 0.18s ease',
                }}
              >
                {mph}
              </button>
            );
          })}
        </div>
        {/* What the dial will actually read, which in km/h is not the
            stored figure. Saying 160 while drawing a 270 dial is the
            same class of lie as a control that does nothing. */}
        <div
          style={{ fontFamily: 'Helvetica Neue, sans-serif', fontSize: 11, color: 'rgba(255,255,255,0.35)', marginTop: 12, lineHeight: 1.5 }}
          data-testid="speedo-max-hint"
        >
          {speedoHint}
        </div>
      </div>

      {/* ── Shift Lights, which do not read the redline ── */}
      <div style={{ background: '#18181b', border: '1px solid rgba(255,255,255,0.07)', borderRadius: 10, padding: '24px' }}>
        <h3 style={{ fontFamily: 'Orbitron, sans-serif', fontSize: 16, color: '#fff', marginBottom: 20, letterSpacing: '0.1em' }}>
          SHIFT LIGHTS
        </h3>

        {/* Style picker */}
        <div style={{ marginBottom: 28 }}>
          <div style={{ fontFamily: 'Helvetica Neue, sans-serif', fontSize: 10, letterSpacing: '0.2em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.5)', marginBottom: 10 }}>
            Style
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            {SHIFT_LIGHT_STYLES.map(option => {
              const isActive = shiftStyle === option.id;
              return (
                <button
                  key={option.id}
                  onClick={() => setShiftStyle(option.id)}
                  data-testid={`shift-style-${option.id}`}
                  style={{
                    flex: 1,
                    textAlign: 'left',
                    padding: '12px 14px',
                    borderRadius: 8,
                    cursor: 'pointer',
                    background: isActive ? 'rgba(204,0,0,0.12)' : 'rgba(255,255,255,0.03)',
                    border: isActive ? '1px solid rgba(204,0,0,0.55)' : '1px solid rgba(255,255,255,0.08)',
                    transition: 'all 0.18s ease',
                  }}
                >
                  <div style={{ fontFamily: 'Helvetica Neue, sans-serif', fontSize: 12, color: isActive ? '#fff' : 'rgba(255,255,255,0.7)', marginBottom: 3 }}>
                    {option.label}
                  </div>
                  <div style={{ fontFamily: 'Helvetica Neue, sans-serif', fontSize: 11, color: 'rgba(255,255,255,0.35)' }}>
                    {option.hint}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <EditableSlider
          label="Lamps start at"
          value={shift.start} unit="RPM" min={0} max={shift.stage1 - MIN_GAP} step={100}
          onChange={setShiftStart} color="#22C55E"
          hint="The first lamps light here, in green."
        />

        <EditableSlider
          label="Stage 1 — amber"
          value={shift.stage1} unit="RPM" min={shift.start + MIN_GAP} max={shift.stage2 - MIN_GAP} step={100}
          onChange={setShiftStage1} color="#FBBF24"
          hint="Lamps turn amber from here."
        />

        <EditableSlider
          label="Stage 2 — red"
          value={shift.stage2} unit="RPM" min={shift.stage1 + MIN_GAP} max={maxRpm} step={100}
          onChange={setShiftStage2} color="#EF4444"
          hint="Lamps turn red from here, and the bar is full. This is your shift point, not the redline."
        />
      </div>

      {/* ── Warning Lights Section ── */}
      <div style={{ background: '#18181b', border: '1px solid rgba(255,255,255,0.07)', borderRadius: 10, padding: '24px' }}>
        <h3 style={{ fontFamily: 'Orbitron, sans-serif', fontSize: 16, color: '#fff', marginBottom: 20, letterSpacing: '0.1em' }}>
          WARNING LIGHTS
        </h3>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
           <div>
             <div style={{ fontFamily: 'Helvetica Neue, sans-serif', fontSize: 12, color: 'rgba(255,255,255,0.7)' }}>
               Show borders around tell-tales
             </div>
             <div style={{ fontFamily: 'Helvetica Neue, sans-serif', fontSize: 11, color: 'rgba(255,255,255,0.35)', marginTop: 4 }}>
               Off means the icons sit directly on the background.
             </div>
           </div>
           <input type="checkbox" checked={milBorders} onChange={(e) => setMilBorders(e.target.checked)} style={{ transform: 'scale(1.5)', accentColor: '#EF4444' }}/>
        </div>

        {/* VTEC lit colour. Swatches rather than a dropdown: the thing
            being chosen is a colour, so the control should show the
            colour. Each button carries its own name for screen readers
            and for anyone who cannot tell the two apart. */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 24, paddingTop: 24, borderTop: '1px solid rgba(255,255,255,0.07)' }}>
           <div>
             <div style={{ fontFamily: 'Helvetica Neue, sans-serif', fontSize: 12, color: 'rgba(255,255,255,0.7)' }}>
               VTEC colour
             </div>
             <div style={{ fontFamily: 'Helvetica Neue, sans-serif', fontSize: 11, color: 'rgba(255,255,255,0.35)', marginTop: 4 }}>
               {vtecApplies
                 ? 'Only when it engages. Unlit it matches the other tell-tales.'
                 : `No VTEC indicator on ${activeCluster ? activeCluster.name : 'this cluster'}`}
             </div>
           </div>
           <div style={{ display: 'flex', gap: 10 }}>
             {Object.entries(VTEC_COLORS).map(([name, hex]) => {
               const chosen = vtecColor === name;
               return (
                 <button
                   key={name}
                   type="button"
                   onClick={() => vtecApplies && setVtecColor(name)}
                   disabled={!vtecApplies}
                   aria-pressed={chosen}
                   aria-label={name}
                   data-testid={`vtec-color-${name}`}
                   style={{
                     width: 46, height: 46, borderRadius: 8,
                     cursor: vtecApplies ? 'pointer' : 'default',
                     background: hex,
                     opacity: vtecApplies ? 1 : 0.3,
                     border: chosen ? '3px solid #fff' : '3px solid rgba(255,255,255,0.12)',
                     outline: 'none',
                   }}
                 />
               );
             })}
           </div>
        </div>

      </div>

      {/* ── Readouts Section ── */}
      <ReadoutPicker
        count={settings.readout_count}
        slots={settings.readout_slots}
        onCount={(v) => updateSetting('readout_count', v)}
        onSlots={(v) => updateSetting('readout_slots', v)}
      />

      {/* ── Gauges Section ── */}
      <div style={{ background: '#18181b', border: '1px solid rgba(255,255,255,0.07)', borderRadius: 10, padding: '24px' }}>
        <h3 style={{ fontFamily: 'Orbitron, sans-serif', fontSize: 16, color: '#fff', marginBottom: 8, letterSpacing: '0.1em' }}>
          GAUGES
        </h3>
        <div style={{ fontFamily: 'Helvetica Neue, sans-serif', fontSize: 11, color: 'rgba(255,255,255,0.35)', marginBottom: 20, lineHeight: 1.5 }}>
          Switch a gauge off and it is gone. Leave one on with nothing
          feeding it and it sits dimmed showing dashes, then comes alive
          on its own once the signal arrives. Where a gauge only exists
          on one cluster, it says so.
        </div>

        {GAUGE_TOGGLES.map(({ key, label, note }) => (
          <div key={key} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
            <div>
              <div style={{ fontFamily: 'Helvetica Neue, sans-serif', fontSize: 12, color: 'rgba(255,255,255,0.7)' }}>
                {label}
              </div>
              {note && (
                <div style={{ fontFamily: 'Helvetica Neue, sans-serif', fontSize: 11, color: 'rgba(255,255,255,0.35)', marginTop: 4 }}>
                  {note}
                </div>
              )}
            </div>
            <input
              type="checkbox"
              checked={gaugeVisibility[key] !== false}
              onChange={(e) => setGaugeVisible(key, e.target.checked)}
              style={{ transform: 'scale(1.5)', accentColor: '#0EA5E9' }}
            />
          </div>
        ))}
      </div>

      {/* ── Telltales Section ── */}
      <div style={{ background: '#18181b', border: '1px solid rgba(255,255,255,0.07)', borderRadius: 10, padding: '24px' }}>
        <h3 style={{ fontFamily: 'Orbitron, sans-serif', fontSize: 16, color: '#fff', marginBottom: 8, letterSpacing: '0.1em' }}>
          TELLTALES
        </h3>
        <div style={{ fontFamily: 'Helvetica Neue, sans-serif', fontSize: 11, color: 'rgba(255,255,255,0.35)', marginBottom: 20, lineHeight: 1.5 }}>
          Switching one off keeps it out of the band while all is well. It
          still lights the moment it actually fires, so this tidies the
          cluster rather than silencing anything. Oil pressure, temperature,
          brake, charging and airbag are not listed: those always keep their
          place, dark until there is something to say.
        </div>

        {LAMP_TOGGLES.map(({ key, label, where }) => {
          const shown = lampVisibility[key] !== false;
          return (
            <div key={key} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 }}>
              <div style={{ paddingRight: 16 }}>
                <div style={{ fontFamily: 'Helvetica Neue, sans-serif', fontSize: 12, color: 'rgba(255,255,255,0.7)' }}>
                  {label}
                </div>
                {where && (
                  <div style={{ fontFamily: 'Helvetica Neue, sans-serif', fontSize: 11, color: 'rgba(255,255,255,0.35)', marginTop: 4 }}>
                    {where}
                  </div>
                )}
                {/* What hiding this one costs, in plain terms, shown at the
                    moment the choice is made rather than sitting there as
                    permanent clutter. Informed consent, not an obstacle. */}
                {!shown && LAMP_CONSEQUENCE[key] && (
                  <div
                    data-testid={`lamp-consequence-${key}`}
                    style={{ fontFamily: 'Helvetica Neue, sans-serif', fontSize: 11, color: '#F59E0B', opacity: 0.85, marginTop: 6, lineHeight: 1.5 }}
                  >
                    {LAMP_CONSEQUENCE[key]}
                  </div>
                )}
              </div>
              <input
                type="checkbox"
                aria-label={label}
                checked={shown}
                onChange={(e) => setLampVisible(key, e.target.checked)}
                style={{ transform: 'scale(1.5)', accentColor: '#0EA5E9', marginTop: 2 }}
              />
            </div>
          );
        })}
      </div>

    </div>
  );
};

// ── Nav config ───────────────────────────────────────────────────────────────

const NAV_ITEMS = [
  { id: 'cluster',      label: 'Cluster',             icon: LayoutGrid,  component: ClusterTab },
  { id: 'diagnostics',  label: 'Live Diagnostics',    icon: Activity,    component: DiagnosticsTab },
  { id: 'general',      label: 'General Settings',    icon: Settings2,   component: GeneralSettingsTab },
  { id: 'vehicle',      label: 'Vehicle Parameters',  icon: Sliders,     component: VehicleParamsTab },
  { id: 'connectivity', label: 'Connectivity',         icon: Wifi,        component: ConnectivityTab },
  { id: 'androidauto',  label: 'Android Auto Options', icon: Car,        component: AndroidAutoTab },
  /* Last, the way a phone puts "About" at the bottom of its settings.
     It is the one tab you go looking for rather than pass through. */
  { id: 'about',        label: 'About',                icon: Info,       component: AboutTab },
];

// ── Main component ────────────────────────────────────────────────────────────

export default function Settings({ onClose }) {
  const [activeTab, setActiveTab] = useState('diagnostics');
  const activeItem = NAV_ITEMS.find(n => n.id === activeTab);
  const ActiveContent = activeItem?.component ?? DiagnosticsTab;

  // Handle close - use prop if provided, otherwise go back
  const handleClose = () => {
    if (onClose) {
      onClose();
    } else {
      window.history.back();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 w-full h-full flex overflow-hidden"
      style={{ background: COLORS.scrim, fontFamily: 'Helvetica Neue, Arial, sans-serif' }}
    >
      {/* Scanline texture */}
      <div
        className="absolute inset-0 pointer-events-none z-0"
        style={{
          backgroundImage:
            'repeating-linear-gradient(to bottom, rgba(255,255,255,0.010) 0px, rgba(255,255,255,0.010) 1px, transparent 1px, transparent 3px)',
        }}
      />

      {/* ── Left Sidebar ── */}
      <aside
        className="relative z-10 flex flex-col"
        style={{
          width: 240,
          minWidth: 240,
          background: '#0c0c0f',
          borderRight: '1px solid rgba(255,255,255,0.06)',
        }}
      >
        {/* Brand / Title */}
        <div style={{ padding: '28px 24px 20px', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
          <div style={{ fontSize: 9, letterSpacing: '0.4em', color: 'rgba(255,255,255,0.25)', textTransform: 'uppercase', marginBottom: 6 }}>
            Project Fran
          </div>
          <div style={{ fontSize: 15, fontWeight: 600, letterSpacing: '0.08em', color: '#fff', textTransform: 'uppercase' }}>
            Settings
          </div>
        </div>

        {/* Nav Items */}
        <nav className="flex-1" style={{ padding: '16px 12px' }}>
          {NAV_ITEMS.map(item => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  width: '100%',
                  padding: '11px 14px',
                  borderRadius: 6,
                  marginBottom: 4,
                  border: 'none',
                  cursor: 'pointer',
                  background: isActive ? 'rgba(204,0,0,0.12)' : 'transparent',
                  borderLeft: isActive ? '2px solid #CC0000' : '2px solid transparent',
                  transition: 'all 0.18s ease',
                }}
                onMouseEnter={e => { if (!isActive) e.currentTarget.style.background = 'rgba(255,255,255,0.04)'; }}
                onMouseLeave={e => { if (!isActive) e.currentTarget.style.background = 'transparent'; }}
              >
                <Icon
                  size={15}
                  style={{ color: isActive ? '#CC0000' : 'rgba(255,255,255,0.35)', flexShrink: 0 }}
                />
                <span
                  style={{
                    fontSize: 11,
                    letterSpacing: '0.12em',
                    textTransform: 'uppercase',
                    color: isActive ? '#fff' : 'rgba(255,255,255,0.45)',
                    fontWeight: isActive ? 500 : 400,
                    flex: 1,
                    textAlign: 'left',
                  }}
                >
                  {item.label}
                </span>
                {isActive && <ChevronRight size={12} style={{ color: '#CC0000', opacity: 0.7 }} />}
              </button>
            );
          })}
        </nav>

        {/* Back to Dash button */}
        <div style={{ padding: '16px 12px', borderTop: '1px solid rgba(255,255,255,0.06)' }}>
          <button
            onClick={handleClose}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              width: '100%',
              padding: '11px 14px',
              borderRadius: 6,
              border: '1px solid rgba(255,255,255,0.08)',
              background: 'transparent',
              cursor: 'pointer',
              transition: 'all 0.2s ease',
            }}
            onMouseEnter={e => {
              e.currentTarget.style.background = 'rgba(204,0,0,0.15)';
              e.currentTarget.style.borderColor = 'rgba(204,0,0,0.5)';
              e.currentTarget.querySelector('span').style.color = '#fff';
              e.currentTarget.querySelector('svg').style.color = '#CC0000';
            }}
            onMouseLeave={e => {
              e.currentTarget.style.background = 'transparent';
              e.currentTarget.style.borderColor = 'rgba(255,255,255,0.08)';
              e.currentTarget.querySelector('span').style.color = 'rgba(255,255,255,0.35)';
              e.currentTarget.querySelector('svg').style.color = 'rgba(255,255,255,0.25)';
            }}
          >
            <X size={14} style={{ color: 'rgba(255,255,255,0.25)', transition: 'color 0.2s' }} />
            <span style={{ fontSize: 11, letterSpacing: '0.15em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.35)', fontWeight: 400, transition: 'color 0.2s' }}>
              Back to Dash
            </span>
          </button>
        </div>
      </aside>

      {/* ── Main Content ── */}
      <main className="relative z-10 flex-1 flex flex-col overflow-hidden">
        {/* Content header */}
        <div
          style={{
            padding: '28px 36px 20px',
            borderBottom: '1px solid rgba(255,255,255,0.06)',
          }}
        >
          <div style={{ fontSize: 9, letterSpacing: '0.4em', color: 'rgba(255,255,255,0.25)', textTransform: 'uppercase', marginBottom: 6 }}>
            Configuration
          </div>
          <div style={{ fontSize: 18, fontWeight: 600, letterSpacing: '0.06em', color: '#fff', textTransform: 'uppercase' }}>
            {activeItem?.label}
          </div>
        </div>

        {/* Tab content */}
        <div className="flex-1 overflow-auto" style={{ padding: '36px' }}>
          <ActiveContent />
        </div>
      </main>
    </div>
  );
}

// Named export for compatibility with App.js
export { Settings as SettingsPanel };
