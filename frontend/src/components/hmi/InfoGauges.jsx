import React from 'react';
import {
  Fuel,
  Thermometer,
  Zap,
  Droplet,
  AlertCircle,
} from 'lucide-react';
import { useSignalIsAvailable, useVehicleSignal } from '../../contexts/VehicleDataContext';
import { useSettingsSelector } from '../../contexts/SettingsContext';
import { useSelfTest } from '../../cluster/selfTest';
import { formatValue, unitLabel } from '../../lib/units';
import { useUnit } from '../../lib/useUnit';
import { GAUGE_MAX, THRESHOLDS } from '../../lib/thresholds';
import {
  LOW_FUEL_FRAC, FUEL_WARNING_FRAC,
  COOLANT_GAUGE_MIN_C, COOLANT_GAUGE_MAX_C, COOLANT_CAUTION_C,
  coolantColdness, mixHex,
  coolantMarkerState,
} from '../../cluster/markerState';
import { IsoSymbol } from '../../cluster/chrome';
import { GAUGE_START_ANGLE, GAUGE_SWEEP } from '../../cluster/analogGauge';

/**
 * InfoGauge - Modular info tile for vertical/horizontal bar displays
 * Used for: Fuel, Coolant Temp, Battery, Oil Pressure, etc.
 */
/* The mark column's geometry and palette.
 *
 * Fourteen marks reads as a scale rather than a row of dashes, and at
 * 4.5px with a 7px pitch they stay separate at arm's length on a
 * 6.56 px/mm panel. Two marks at the business end are the danger
 * zone. */
/* Which way the four side gauges are drawn. One constant so the
   whole cluster switches together - this is a trial, and the point
   is to be able to look at both. */
export const SIDE_GAUGE_STYLE = 'round';

const MARK_COUNT = 14;
const DANGER_MARKS = 2;
const GAUGE_W = 30;
const GAUGE_H = 150;
const MARK_INSET = 6;
const MARK_ON = '#ffffff';
const MARK_OFF = '#1e1e26';
const DANGER_DIM = '#5a1a20';
/* The lit colour for a side gauge's symbol during the self-test. */
export const DANGER_RED = '#EF4444';

/* The cold end of the coolant gauge. Same two colours Track mixes
   between through MARKER_PALETTE - grey when the reading is nothing
   special, blue as it gets colder. */
export const COLD_IDLE = '#6e6e7a';
export const COLD_BLUE = '#5BA4D4';

/* Volts.
 *
 * The scale runs 10-16 rather than 0-15 so both ends of it are
 * places the needle actually goes. 12V systems live between about
 * 11.5 resting-flat and 14.7 charging; outside that is a fault.
 *
 * OVERCHARGE at 15.0: above this a regulator has failed and the
 * battery is being boiled. LOW at 11.5 and WARN at 12.0 are the
 * thresholds this gauge already used, kept as they were. */
export const BATTERY_GAUGE_MIN_V = 10;
export const BATTERY_GAUGE_MAX_V = 16;
export const BATTERY_OVERCHARGE_V = 15.0;
export const BATTERY_LOW_V = 11.5;
export const BATTERY_WARN_V = 12.0;
export const BATTERY_OVER_RED = '#EF4444';

/* The round form's geometry.
 *
 * It sweeps the same 240 degrees as the two big pods rather than a
 * half circle, for two reasons. It makes the small dials speak the
 * same language as the large ones instead of looking like a
 * different instrument borrowed in. And 240 degrees leaves face
 * below the pivot, which is where the symbol goes - the same place
 * the tach puts its rpm readout. A half circle has nothing down
 * there but background.
 *
 * ROUND_SYM_DY places the symbol below the pivot; ROUND_SYM is sized
 * to clear the needle's hub and still sit inside the arc's open
 * ends. */
const ROUND_D = 142;
const ROUND_VB_H = 74;
const ROUND_CX = 50;
const ROUND_CY = 47;
const ROUND_R = 38;
/* Thirteen, so the quarters land on marks.
 *
 * It was eleven, with majors at the two ends and the middle - three
 * big ticks, which the owner called out: "every quarter is a bigger
 * tick, instead of doing just three, because three doesn't make
 * sense." He is right. A fuel gauge reads E, quarter, half, three
 * quarters, F; thirds are not a thing anyone looks for.
 *
 * Eleven marks cannot do it: a quarter of the way along eleven
 * marks is mark 2.5. Thirteen gives twelve gaps, so the quarters
 * fall exactly on marks 0, 3, 6, 9 and 12, with two minor ticks
 * between each pair. ROUND_QUARTER is derived rather than written
 * down, and a test holds that the count stays divisible by four. */
const ROUND_MARKS = 13;
const ROUND_QUARTER = (ROUND_MARKS - 1) / 4;
const ROUND_SYM_DY = 15;
const ROUND_SYM = 15;

const roundAngle = (f) => ((GAUGE_START_ANGLE + f * GAUGE_SWEEP) * Math.PI) / 180;

const roundArc = (f0, f1, r) => {
  const p = (a) => `${ROUND_CX + Math.cos(a) * r} ${ROUND_CY + Math.sin(a) * r}`;
  /* The large-arc flag has to follow the sweep: at 240 degrees an
     arc drawn with flag 0 takes the short way round and comes out
     as the 120 degrees we did not want. */
  const large = (f1 - f0) * GAUGE_SWEEP > 180 ? 1 : 0;
  return `M ${p(roundAngle(f0))} A ${r} ${r} 0 ${large} 1 ${p(roundAngle(f1))}`;
};

const InfoGauge = ({
  available = true,
  icon: Icon,
  /* ISO 7000 symbol drawn on the round face. The lucide `icon` is
     still used by the bar forms, which have no face to put one on. */
  isoIcon,
  label,
  /* Which end of the scale is the bad one. Hot is the top of a
     coolant gauge; empty is the bottom of a fuel gauge, and low is
     the bottom of oil pressure and volts. Getting this wrong would
     paint the danger marks at the end nothing goes wrong at. */
  dangerEnd = 'top',
  /* A second, independent state for the OTHER end of the scale.
   *
   * dangerEnd alone assumes exactly one end of a gauge can go wrong,
   * which was true until two of them stopped being true at once.
   * Volts can be too low AND too high - a flat alternator and a
   * failed regulator are different faults at opposite ends of the
   * same dial - and coolant wants blue when cold as well as red when
   * hot, which is not a danger at all.
   *
   * So: `endColor` paints the marks at the far end from dangerEnd,
   * and null leaves them alone. Fuel and oil pass nothing and are
   * unchanged. */
  endColor = null,
  /* Overrides the colour of the dangerEnd marks when they are lit.
     Coolant uses it to take Track's exact hot colour rather than
     this file's own. */
  dangerColor = null,
  value = 0,
  max = 100,
  // The number to print, when it differs from `value`. The bar still
  // fills from value/max, which stay canonical: a Fahrenheit scale
  // does not start at zero where a Celsius one does, so converting
  // both would quietly change how full the gauge looks.
  displayValue = null,
  unit = '',
  warning = false,
  danger = false,
  orientation = 'vertical', // 'vertical' or 'horizontal'
  className = '',
}) => {
  const selfTest = useSelfTest();
  // Nothing behind this gauge: no bar, dashes instead of a number, and
  // no warning colour. The danger band especially has to go - an oil
  // pressure sender that is not wired yet reads as 0 PSI, and 0 PSI is
  // exactly what a spun bearing looks like. A red lamp for a sender
  // that does not exist teaches you to ignore the red lamp.
  const percentage = available
    ? Math.min(Math.max((value / max) * 100, 0), 100)
    : 0;

  let barColor = '#0EA5E9'; // Default cyan
  if (!available) barColor = '#3f3f46'; // Zinc: present, but saying nothing
  else if (danger) barColor = '#EF4444'; // Red
  else if (warning) barColor = '#F59E0B'; // Amber

  const alert = available && (danger || warning);
  // displayValue carries the already-converted, already-rounded
  // string when a caller has one; Math.round here would undo the
  // decimals that bar pressure needs.
  const valueText = !available ? '--'
    : displayValue !== null && displayValue !== undefined ? displayValue
      : Math.round(value);

  return (
    <div
      className={`flex ${
        orientation === 'vertical'
          ? 'flex-col items-center gap-2'
          : orientation === 'round'
            ? 'flex-col items-center'
          : 'flex-row items-center gap-3'
      } ${className}`}
      data-testid={`info-gauge-${label}`}
      data-available={available}
      style={{ opacity: available ? 1 : 0.45 }}
      title={available ? undefined : `${label}: no signal`}
    >
      {/* Icon. The round form draws its ISO symbol on the dial face
          instead, so this one would be a second symbol for the same
          reading sitting above the first. */}
      {orientation !== 'round' && (
        <Icon
          size={16}
          style={{
            color: selfTest ? DANGER_RED : (alert ? barColor : '#52525b'),
          }}
        />
      )}

      {orientation === 'round' ? (
        <>
          {/* NSX-style auxiliary dial.
           *
           * The NA1's small gauges are round, black-faced, white
           * marks and a white needle, sweeping the top half with the
           * pivot at the bottom. Small enough to flank the two big
           * dials without competing with them, which is the whole
           * trick of that cluster.
           *
           * Drawn rather than borrowed: same marks-on-a-dark-face
           * language as the main pods, so it belongs to this cluster
           * rather than looking imported. */}
          <svg
            width={ROUND_D}
            height={(ROUND_D * ROUND_VB_H) / 100}
            viewBox={`0 0 100 ${ROUND_VB_H}`}
            data-testid={`info-gauge-round-${label}`}
          >
            {/* Face and rim */}
            <path
              d={roundArc(0, 1, ROUND_R + 7)}
              fill="none"
              stroke="#2a2a30"
              strokeWidth="1.2"
            />
            {Array.from({ length: ROUND_MARKS }, (_, i) => {
              const f = i / (ROUND_MARKS - 1);
              const major = i % ROUND_QUARTER === 0;
              const atDangerEnd = dangerEnd === 'top' ? f > 0.82 : f < 0.18;
              /* The far end from dangerEnd, mirrored on the same
                 thresholds so the two groups are the same size. */
              const atOtherEnd = dangerEnd === 'top' ? f < 0.18 : f > 0.82;
              const inner = major ? ROUND_R - 9 : ROUND_R - 5;
              const a = roundAngle(f);
              const x1 = ROUND_CX + Math.cos(a) * inner;
              const y1 = ROUND_CY + Math.sin(a) * inner;
              const x2 = ROUND_CX + Math.cos(a) * ROUND_R;
              const y2 = ROUND_CY + Math.sin(a) * ROUND_R;
              let col;
              if (atDangerEnd) {
                col = alert ? (dangerColor || barColor) : DANGER_DIM;
              } else if (atOtherEnd && endColor) {
                col = endColor;
              } else {
                col = major ? '#e8e8ee' : '#6e6e7a';
              }
              return (
                <line key={i} x1={x1} y1={y1} x2={x2} y2={y2}
                  stroke={col} strokeWidth={major ? 2.4 : 1.4}
                  strokeLinecap="round" />
              );
            })}

            {/* Needle. Absent entirely when nothing is feeding it -
                a needle parked at the bottom of the scale is a
                reading, and says the tank is empty or the engine is
                stone cold. */}
            {available && (() => {
              const a = roundAngle(Math.min(Math.max(percentage / 100, 0), 1));
              return (
                <line
                  x1={ROUND_CX} y1={ROUND_CY}
                  x2={ROUND_CX + Math.cos(a) * (ROUND_R - 4)}
                  y2={ROUND_CY + Math.sin(a) * (ROUND_R - 4)}
                  stroke={alert ? barColor : '#F5EFE3'}
                  strokeWidth="2.2" strokeLinecap="round"
                  data-testid={`info-gauge-needle-${label}`}
                />
              );
            })()}
            <circle cx={ROUND_CX} cy={ROUND_CY} r="3.4" fill="#4a4a52" />

            {/* The ISO symbol, on the face below the pivot. These are
                the same drawings the telltale row uses - a gauge and
                its warning lamp should not be two different pictures
                of the same thing. It carries the alert colour,
                because four of the lamps left that row and landed
                here. */}
            <IsoSymbol
              x={ROUND_CX}
              y={ROUND_CY + ROUND_SYM_DY}
              icon={isoIcon}
              /* Lit during the startup self-test like any other
                 telltale. These four symbols are the warning lamps
                 for coolant, oil, fuel and battery - they left the
                 top row and landed on the dials - so a bulb check
                 that skipped them would leave four of the car's
                 warnings unproven. Drawn in the danger colour,
                 because that is the state being checked. */
              color={selfTest ? DANGER_RED : (alert ? barColor : '#8a8a96')}
              size={ROUND_SYM}
              testId={`info-gauge-iso-${label}`}
            />
          </svg>

          {/* Same value and label treatment as the mark columns, so
              switching style does not also change what it says. */}
          <div className="text-center -mt-1">
            <span
              className="font-orbitron text-sm font-bold"
              style={{ color: alert ? barColor : '#e4e4e7' }}
            >
              {valueText}
            </span>
            {available && (
              <span className="text-zinc-600 text-[10px] ml-0.5">{unit}</span>
            )}
          </div>
          {/* No word under the dial.
           *
           * The NSX does not label its small gauges and neither
           * should this: the icon above says which one it is. It is
           * also what was eating the centre. "OIL PRESSURE" at
           * tracking-widest is far wider than the 142px dial, and a
           * flex column is as wide as its widest child - so the four
           * labels were costing about 190px a side and had pushed the
           * middle down to 173px, narrower than the 225 this started
           * from. The dials were never the problem. */}
        </>
      ) : orientation === 'vertical' ? (
        <>
          {/* A column of marks, the way the edge gauges on Track are
              drawn.

              It was a 12px rounded pill with a gradient fill and a
              glow - the owner's words were that the side gauges "don't
              fit... it's their style", and that is the whole of it.
              Nothing else on this cluster is a glowing capsule. The
              dials are drawn as marks and numerals on a dark face, so
              these are too: discrete marks, lit to the level, unlit
              above it. No gradient, no glow, no rounded ends on the
              track.

              Reading a level off counted marks is also easier at a
              glance than judging the height of a continuous bar,
              which is why instruments have used them for a century. */}
          <svg
            width={GAUGE_W}
            height={GAUGE_H}
            viewBox={`0 0 ${GAUGE_W} ${GAUGE_H}`}
            data-testid={`info-gauge-marks-${label}`}
          >
            {Array.from({ length: MARK_COUNT }, (_, i) => {
              /* i counts from the bottom, so mark i is lit once the
                 reading reaches i/(n-1) of full scale. */
              const frac = i / (MARK_COUNT - 1);
              const y = GAUGE_H - MARK_INSET - frac * (GAUGE_H - MARK_INSET * 2);
              const atDangerEnd = dangerEnd === 'top'
                ? i >= MARK_COUNT - DANGER_MARKS
                : i < DANGER_MARKS;

              let col;
              if (atDangerEnd) {
                /* The danger marks are always there, dim, so you can
                   see where the limit is before you reach it - and
                   they go full red only when the reading actually
                   says so. */
                col = alert ? barColor : DANGER_DIM;
              } else if (!available) {
                col = MARK_OFF;
              } else {
                col = frac <= percentage / 100 + 1e-9 ? MARK_ON : MARK_OFF;
              }

              return (
                <line
                  key={i}
                  x1={MARK_INSET}
                  y1={y}
                  x2={GAUGE_W - MARK_INSET}
                  y2={y}
                  stroke={col}
                  strokeWidth="4.5"
                  strokeLinecap="round"
                />
              );
            })}
          </svg>

          {/* Value */}
          <div className="text-center">
            <span
              className="font-orbitron text-sm font-bold"
              style={{ color: alert ? barColor : '#e4e4e7' }}
            >
              {valueText}
            </span>
            {available && (
              <span className="text-zinc-600 text-[10px] ml-0.5">{unit}</span>
            )}
          </div>

          {/* Label */}
          <span className="text-[9px] uppercase tracking-widest text-zinc-600 font-orbitron">
            {label}
          </span>
        </>
      ) : (
        <>
          {/* Horizontal layout */}
          <div className="flex-1">
            {/* Horizontal bar container */}
            <div
              className="relative h-3 rounded-full overflow-hidden mb-1"
              style={{
                background: '#18181b',
                border: '1px solid #27272a',
              }}
            >
              <div
                className="absolute left-0 top-0 bottom-0 rounded-full transition-all duration-150"
                style={{
                  width: `${percentage}%`,
                  background: barColor,
                  boxShadow: `0 0 8px ${barColor}40`,
                }}
              />
            </div>

            {/* Value */}
            <div className="flex justify-between items-center text-xs">
              <span className="uppercase tracking-wider text-zinc-600">
                {label}
              </span>
              <span
                className="font-mono font-bold"
                style={{ color: alert ? barColor : '#ffffff' }}
              >
                {valueText}
                {available ? unit : ''}
              </span>
            </div>
          </div>
        </>
      )}
    </div>
  );
};

/**
 * Should this gauge be drawn at all?
 *
 * Two independent questions, and it matters that they stay separate:
 *
 *   visibility  - your choice. A gauge switched off in settings is
 *                 gone, whether or not its signal exists.
 *   availability - the car's answer. A gauge left on but with nothing
 *                 behind it renders dimmed with dashes, and comes
 *                 alive on its own the moment data arrives.
 *
 * The selector returns a boolean rather than the gauge_visibility
 * object, because useSyncExternalStore compares snapshots by identity
 * and a fresh object each check would re-render forever.
 */
const useGaugeVisible = (key, override) => {
  const enabled = useSettingsSelector((s) => s.gauge_visibility?.[key] !== false);
  return override ?? enabled;
};

/**
 * FuelGauge - Fuel level indicator
 *
 * fuel_pct has no source until a sender is wired into a KPro analog
 * input, so on the car as it stands this sits dimmed.
 */
export const FuelGauge = ({ visible, className = '' }) => {
  const fuelPct = useVehicleSignal('fuel_pct') ?? 0;
  const available = useSignalIsAvailable('fuel_pct');
  const shown = useGaugeVisible('fuel', visible);

  if (!shown) return null;

  return (
    <InfoGauge
      icon={Fuel}
      isoIcon="fuel"
      label="FUEL"
      dangerEnd="bottom"
      available={available}
      value={fuelPct * 100}
      max={100}
      unit="%"
      danger={fuelPct < LOW_FUEL_FRAC}
      warning={fuelPct < FUEL_WARNING_FRAC}
      orientation={SIDE_GAUGE_STYLE}
      className={className}
    />
  );
};

/**
 * CoolantGauge - Engine coolant temperature
 */
export const CoolantGauge = ({ visible, className = '' }) => {
  const coolantTemp = useVehicleSignal('coolant_temp_c') ?? 0;
  const available = useSignalIsAvailable('coolant_temp_c');
  const shown = useGaugeVisible('coolant', visible);
  const unit = useUnit('temperature');

  if (!shown) return null;

  /* Compared in Celsius, shown in whatever was chosen.
   *
   * These come from markerState now - the same module Track's edge
   * gauge reads - rather than this cluster's own copy in
   * thresholds.js. The two disagreed: Track goes hot at 110C, pinned
   * to COOLANT_WARN_C in backend/signals.py, which is the value that
   * actually raises the high_coolant lamp; this gauge was going red
   * at 107.2.
   *
   * That gap did not matter much while a lamp sat above the dial
   * saying the same thing. It does now the lamp has gone and the
   * gauge IS the warning: red here is a claim that the car is
   * reporting an overheat, and at 107.2 the car is not. A gauge that
   * cries three degrees early teaches its owner to discount it.
   *
   * There IS now an amber lead-in, which reverses what stood here.
   *
   * The old note said hot is a single fact that has to line up with
   * the telltale, and a second threshold is a second thing to drift.
   * The first half still holds and is untouched: COOLANT_WARN_C is
   * still the only thing that turns this red, and it is still the
   * same number that raises high_coolant.
   *
   * The drift worry is answered by keeping the amber purely a
   * display threshold - it raises no lamp and has no counterpart in
   * signals.py, so there is nothing for it to drift out of step
   * with. What it costs is one more constant; what it buys is the
   * one case this gauge exists for. Coolant's normal failure is a
   * slow climb, and of the four small gauges it was the only one
   * going from fine straight to critical with nothing in between. */
  const hot = coolantMarkerState(coolantTemp, available) === 'hot';

  /* Blue at the cold end, the way Track's edge gauge does it.
   *
   * The owner: "still go with the cold side being blue, and then the
   * hot side being red. How they do on the track side."
   *
   * coolantColdness and mixHex are the functions Track already calls
   * through coolantMarkerColor, so this is the same rule read from
   * the same place rather than a second one that agrees today. It
   * fades rather than snapping, because cold is a matter of degree -
   * markerState says so in as many words, and refuses to make 'cold'
   * a state for exactly that reason.
   *
   * Zero coldness with no reading, so an unknown temperature comes
   * out neutral. Blue is a claim that the engine is cold, and not
   * knowing is not that claim. */
  const coldness = coolantColdness(coolantTemp, available);
  const coldColor = coldness > 0
    ? mixHex(COLD_IDLE, COLD_BLUE, coldness)
    : null;

  return (
    <InfoGauge
      icon={Thermometer}
      isoIcon="temp"
      label="COOLANT"
      dangerEnd="top"
      endColor={coldColor}
      available={available}
      value={coolantTemp - COOLANT_GAUGE_MIN_C}
      max={COOLANT_GAUGE_MAX_C - COOLANT_GAUGE_MIN_C}
      displayValue={formatValue('temperature', coolantTemp, unit)}
      unit={unitLabel('temperature', unit)}
      danger={hot}
      warning={coolantTemp >= COOLANT_CAUTION_C}
      orientation={SIDE_GAUGE_STYLE}
      className={className}
    />
  );
};

/**
 * BatteryGauge - Battery voltage
 */
export const BatteryGauge = ({ visible, className = '' }) => {
  const batteryVoltage = useVehicleSignal('battery_voltage') ?? 0;
  const available = useSignalIsAvailable('battery_voltage');
  const shown = useGaugeVisible('battery', visible);

  if (!shown) return null;

  /* Red at both ends, white in between.
   *
   * The owner asked for green in the healthy range first and then
   * took it back: "when it's in the green range, it turns back to
   * white. Instead of green because that looks weird." He is right -
   * a gauge that colours its normal state is a gauge with no resting
   * appearance, and the eye stops reading colour as meaning
   * anything.
   *
   * Both ends, because volts is the one gauge here with two
   * different faults at opposite ends. A flat alternator sinks it;
   * a failed regulator pushes it up and cooks the battery. The
   * owner's own framing of the second one: "if it's overcharge
   * issue, go into the last two dashes and make it red." */
  const over = available && batteryVoltage > BATTERY_OVERCHARGE_V;

  return (
    <InfoGauge
      icon={Zap}
      isoIcon="batt"
      label="BATTERY"
      dangerEnd="bottom"
      endColor={over ? BATTERY_OVER_RED : null}
      available={available}
      /* Offset scale, the way the coolant gauge does it.
       *
       * This was 0-15. Two things were wrong with that, and both
       * only show up once the marks start meaning something.
       *
       * The low danger marks sit in the bottom 18% of the dial - on
       * a 0-15 scale that is 0 to 2.7V, a region a 12V system never
       * visits. They lit on a real fault but pointed at a stretch of
       * dial the needle cannot reach.
       *
       * And normal charging, 14.2V or so, parked at 95% of travel,
       * which reads as pegged. On 10-16 it sits around 70%, and the
       * top 18% becomes 14.9V and up - so "the last two dashes" is
       * genuinely the overcharge zone rather than normal running. */
      value={batteryVoltage - BATTERY_GAUGE_MIN_V}
      max={BATTERY_GAUGE_MAX_V - BATTERY_GAUGE_MIN_V}
      displayValue={batteryVoltage.toFixed(1)}
      unit="V"
      danger={batteryVoltage < BATTERY_LOW_V}
      warning={batteryVoltage < BATTERY_WARN_V}
      orientation={SIDE_GAUGE_STYLE}
      className={className}
    />
  );
};

/**
 * OilPressureGauge - Oil pressure indicator
 *
 * The gauge this whole change exists for. oil_pressure_psi has no
 * source until a sender is wired into a KPro analog input, and the
 * backend model default is 40 PSI - so before this it drew a
 * confident, healthy 40 PSI on a car with nothing plumbed in. The
 * `|| 0` here was worse still: it turned a missing reading into 0 PSI,
 * sitting in the danger band, which is what a spun bearing looks like.
 */
export const OilPressureGauge = ({ visible, className = '' }) => {
  const oilPressure = useVehicleSignal('oil_pressure_psi') ?? 0;
  const oilUnit = useUnit('pressure');
  const available = useSignalIsAvailable('oil_pressure_psi');
  const shown = useGaugeVisible('oil_pressure', visible);

  if (!shown) return null;

  return (
    <InfoGauge
      icon={Droplet}
      isoIcon="oil"
      label="OIL PRESSURE"
      dangerEnd="bottom"
      available={available}
      value={oilPressure}
      displayValue={formatValue('pressure', oilPressure, oilUnit)}
      max={80}
      unit={unitLabel('pressure', oilUnit)}
      danger={oilPressure < 20}
      warning={oilPressure < 30}
      orientation={SIDE_GAUGE_STYLE}
      className={className}
    />
  );
};

export default {
  FuelGauge,
  CoolantGauge,
  BatteryGauge,
  OilPressureGauge,
  InfoGauge,
};
