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
import { formatValue, unitLabel } from '../../lib/units';
import { useUnit } from '../../lib/useUnit';
import { GAUGE_MAX, THRESHOLDS } from '../../lib/thresholds';
import { LOW_FUEL_FRAC, FUEL_WARNING_FRAC } from '../../cluster/markerState';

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
const MARK_COUNT = 14;
const DANGER_MARKS = 2;
const GAUGE_W = 30;
const GAUGE_H = 150;
const MARK_INSET = 6;
const MARK_ON = '#ffffff';
const MARK_OFF = '#1e1e26';
const DANGER_DIM = '#5a1a20';

const InfoGauge = ({
  available = true,
  icon: Icon,
  label,
  /* Which end of the scale is the bad one. Hot is the top of a
     coolant gauge; empty is the bottom of a fuel gauge, and low is
     the bottom of oil pressure and volts. Getting this wrong would
     paint the danger marks at the end nothing goes wrong at. */
  dangerEnd = 'top',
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
          : 'flex-row items-center gap-3'
      } ${className}`}
      data-testid={`info-gauge-${label}`}
      data-available={available}
      style={{ opacity: available ? 1 : 0.45 }}
      title={available ? undefined : `${label}: no signal`}
    >
      {/* Icon */}
      <Icon
        size={16}
        style={{
          color: alert ? barColor : '#52525b',
        }}
      />

      {orientation === 'vertical' ? (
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
      label="FUEL"
      dangerEnd="bottom"
      available={available}
      value={fuelPct * 100}
      max={100}
      unit="%"
      danger={fuelPct < LOW_FUEL_FRAC}
      warning={fuelPct < FUEL_WARNING_FRAC}
      orientation="vertical"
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

  // Compared in Celsius, shown in whatever was chosen. This gauge used
  // to warn above 90C, which is normal running temperature for a K24 -
  // see thresholds.js for why that moved.
  const t = THRESHOLDS.coolant;

  return (
    <InfoGauge
      icon={Thermometer}
      label="COOLANT"
      dangerEnd="top"
      available={available}
      value={coolantTemp}
      max={GAUGE_MAX.coolant}
      displayValue={formatValue('temperature', coolantTemp, unit)}
      unit={unitLabel('temperature', unit)}
      danger={coolantTemp > t.dangerAbove}
      warning={coolantTemp > t.warnAbove}
      orientation="vertical"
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

  return (
    <InfoGauge
      icon={Zap}
      label="BATTERY"
      dangerEnd="bottom"
      available={available}
      value={batteryVoltage}
      max={15}
      unit="V"
      danger={batteryVoltage < 11.5}
      warning={batteryVoltage < 12}
      orientation="vertical"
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
      label="OIL PRESSURE"
      dangerEnd="bottom"
      available={available}
      value={oilPressure}
      displayValue={formatValue('pressure', oilPressure, oilUnit)}
      max={80}
      unit={unitLabel('pressure', oilUnit)}
      danger={oilPressure < 20}
      warning={oilPressure < 30}
      orientation="vertical"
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
