import React from 'react';
import { AlertTriangle, CheckCircle2, HelpCircle } from 'lucide-react';
import {
  AVAILABILITY,
  useSignalAvailability,
  useSignalIsAvailable,
  useVehicleSignal,
} from '../../contexts/VehicleDataContext'; // The REAL wiring harness

// The Mechanic's Thresholds for a K24 Engine
const VITALS = [
  { key: 'coolant',    label: 'Coolant',   unit: '°F', warnAbove: 215, dangerAbove: 225 },
  { key: 'iat',        label: 'Intake Air', unit: '°F', warnAbove: 105, dangerAbove: 115 },
  { key: 'battery',    label: 'Battery',   unit: 'V',  warnBelow: 12.5, dangerBelow: 12.0 },
  { key: 'oilPressure', label: 'Oil Press',  unit: 'PSI', warnBelow: 25, dangerBelow: 15 },
];

function getColor(key, value) {
  const vital = VITALS.find(v => v.key === key);
  // No reading, no verdict. Colouring a missing value would put an
  // oil pressure sender that is not wired into the danger band.
  if (!vital || value === undefined || value === null) return '#ffffff';
  if (vital.dangerAbove  && value >= vital.dangerAbove)  return '#EF4444'; // Honda Red
  if (vital.warnAbove    && value >= vital.warnAbove)    return '#F59E0B'; // Amber Warning
  if (vital.dangerBelow  && value <= vital.dangerBelow)  return '#EF4444'; 
  if (vital.warnBelow    && value <= vital.warnBelow)    return '#F59E0B'; 
  return '#ffffff';
}

const cToF = (c) => (c * 9) / 5 + 32;

/**
 * What the ECU fault panel may claim, given what we actually know.
 *
 * Pure and exported so the three outcomes can be pinned in a test
 * rather than inferred from a rendered tree - the same reason
 * isLampShown and nextCover are shaped this way.
 *
 * The rule: only a signal we are genuinely receiving earns a green
 * all-clear, and a simulated one says so. Everything else is "we do
 * not know", because the panel this replaced said "System Normal"
 * with no source at all and sounded certain doing it.
 */
export function faultPanelState(availability, mil) {
  const known = availability === AVAILABILITY.LIVE
    || availability === AVAILABILITY.SIMULATED;
  return {
    state: !known ? 'unknown' : (mil ? 'fault' : 'clear'),
    simulated: availability === AVAILABILITY.SIMULATED,
  };
}

export default function DiagnosticsTab() {
  // ── Pulling directly from our Pub/Sub ECU Store ──
  //
  // This tab used to invent what it did not have: `?? 45` for oil,
  // `?? 14.2` for battery, `? : 195` for coolant, and intake air temp
  // computed from RPM as `77 + (rpm / 8000) * 36`. That last one is
  // the worst of them, because intake_air_temp_c is a real signal on
  // 0x661 - the tab was fabricating a number it could simply have
  // read. A diagnostics screen that makes numbers up is worse than no
  // diagnostics screen.
  const coolantC = useVehicleSignal('coolant_temp_c');
  const iatC = useVehicleSignal('intake_air_temp_c');
  const batteryV = useVehicleSignal('battery_voltage');
  const oilPsi = useVehicleSignal('oil_pressure_psi');

  const coolantLive = useSignalIsAvailable('coolant_temp_c');
  const iatLive = useSignalIsAvailable('intake_air_temp_c');
  const batteryLive = useSignalIsAvailable('battery_voltage');
  const oilLive = useSignalIsAvailable('oil_pressure_psi');

  // ── Fault reporting ──
  //
  // This used to be `const faultCodes = []` - a literal, never
  // written to by anything - feeding a panel that printed
  // "No Active Faults - System Normal" in green whenever the list
  // was empty. Which was always. On a dash with no ECU attached it
  // was a green reassurance that nothing was being read.
  //
  // That is the same bug the vitals above were already cleaned of,
  // in its most convincing form: a gauge reading a default is worse
  // than one reading nothing, and this one did not even have a
  // default to read.
  //
  // Nothing on this car reports DTCs. KPro's stream is engine
  // parameters; there is no code to display and inventing one - as
  // /api/diagnostics still does with "P0118 - Coolant Temp High" -
  // would be worse than saying nothing.
  //
  // What does exist is the malfunction indicator itself, which is
  // the ECU's own fault signal. So the panel reports that, and keeps
  // apart the states that are actually different:
  //
  //   not receiving  we are not being told anything
  //   lit            a fault is being reported, code unknown
  //   dark           no fault is being reported
  //
  // and marks the last two when they come from the simulator.
  //
  // Keyed off the four-state availability rather than the two-state
  // useSignalIsAvailable, which folds UNKNOWN in with LIVE - right
  // for a telltale, which should not flicker while a poll is in
  // flight, wrong here, where it would mean printing a green
  // all-clear before we have heard anything at all. The simulator is
  // called out for the same reason: it reports no fault because it
  // has none to report, and an unqualified green sourced from it is
  // the original bug wearing a different coat.
  const milAvailability = useSignalAvailability('check_engine');
  const mil = useVehicleSignal('check_engine');

  const { state: faultState, simulated } = faultPanelState(milAvailability, mil);

  // null means "nothing behind this", and renders as dashes.
  const activeSignals = {
    coolant: coolantLive && coolantC != null ? cToF(coolantC) : null,
    iat: iatLive && iatC != null ? cToF(iatC) : null,
    battery: batteryLive ? batteryV ?? null : null,
    oilPressure: oilLive ? oilPsi ?? null : null,
  };

  return (
    <div className="flex flex-col gap-6">

      {/* ── Vitals Grid ── */}
      <div className="grid grid-cols-2 gap-4">
        {VITALS.map(vital => {
          const value = activeSignals[vital.key];
          const color = getColor(vital.key, value);
          
          return (
            <div
              key={vital.key}
              style={{
                background: '#18181b',
                border: '1px solid rgba(255,255,255,0.07)',
                borderRadius: 10,
                padding: '20px 24px',
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              <span style={{
                fontFamily: 'Helvetica Neue, sans-serif',
                fontSize: 9,
                letterSpacing: '0.35em',
                textTransform: 'uppercase',
                color: 'rgba(255,255,255,0.3)',
              }}>
                {vital.label}
              </span>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
                <span style={{
                  fontFamily: 'monospace',
                  fontSize: 40,
                  fontWeight: 700,
                  lineHeight: 1,
                  color,
                  letterSpacing: '-0.02em',
                  transition: 'color 0.4s ease',
                }}>
                  {/* Format Battery to 1 decimal, others to whole numbers */}
                  {value === null || value === undefined
                    ? '--'
                    : vital.key === 'battery'
                      ? Number(value).toFixed(1)
                      : Math.round(value)}
                </span>
                <span style={{
                  fontFamily: 'Helvetica Neue, sans-serif',
                  fontSize: 12,
                  color: '#CC0000',
                  letterSpacing: '0.08em',
                }}>
                  {vital.unit}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* ── ECU Diagnostics Panel ── */}
      <div
        style={{
          background: '#18181b',
          border: `1px solid ${
            faultState === 'fault' ? 'rgba(239,68,68,0.3)'
              : faultState === 'clear'
                ? (simulated ? 'rgba(245,158,11,0.25)' : 'rgba(34,197,94,0.2)')
                : 'rgba(255,255,255,0.08)'}`,
          borderRadius: 10,
          padding: '20px 24px',
          transition: 'border-color 0.4s ease',
        }}
      >
        <div style={{ marginBottom: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{
            fontFamily: 'Helvetica Neue, sans-serif',
            fontSize: 9,
            letterSpacing: '0.35em',
            textTransform: 'uppercase',
            color: 'rgba(255,255,255,0.3)',
          }}>
            ECU Diagnostics
          </span>
        </div>

        {faultState !== 'fault' ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {faultState !== 'clear'
              ? <HelpCircle size={18} color="rgba(255,255,255,0.35)" />
              : <CheckCircle2 size={18} color={simulated ? '#F59E0B' : '#22C55E'} />}
            <span style={{
              fontFamily: 'Helvetica Neue, sans-serif',
              fontSize: 12,
              letterSpacing: '0.2em',
              textTransform: 'uppercase',
              color: faultState !== 'clear' ? 'rgba(255,255,255,0.45)'
                : simulated ? '#F59E0B' : '#22C55E',
              textShadow: faultState === 'clear' && !simulated
                ? '0 0 12px rgba(34,197,94,0.6)' : 'none',
            }}>
              {faultState !== 'clear'
                ? 'No Fault Data — ECU Not Reporting'
                : simulated
                  ? 'No Fault Reported — Simulated'
                  : 'No Fault Reported'}
            </span>
          </div>
        ) : (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, width: '100%', marginBottom: 8 }}>
              <AlertTriangle size={16} color="#EF4444" />
              <span style={{ fontSize: 11, letterSpacing: '0.2em', textTransform: 'uppercase', color: '#EF4444' }}>
                {simulated ? 'Fault Reported — Simulated' : 'Fault Reported'}
              </span>
            </div>
            {/* No code, because nothing here reads one. The lamp says
              * a fault exists; naming it would be a guess, and a
              * wrong DTC sends someone chasing the wrong part. */}
            <span style={{
              fontFamily: 'Helvetica Neue, sans-serif',
              fontSize: 11,
              letterSpacing: '0.08em',
              color: 'rgba(255,255,255,0.5)',
            }}>
              Malfunction indicator lit — code not available over this link
            </span>
          </div>
        )}
      </div>

    </div>
  );
}
