import React from 'react';
import { 
  AlertTriangle, 
  Droplet, 
  Thermometer, 
  Fuel, 
  CircleAlert,
  ShieldAlert,
  CircleDot
} from 'lucide-react';
import { useSignalIsAvailable, useVehicleData } from '../../contexts/VehicleDataContext';
import { useSettingsSelector } from '../../contexts/SettingsContext';

const WARNING_CONFIG = {
  check_engine: {
    icon: CircleAlert,
    label: 'CHECK ENGINE',
    color: '#EF4444',
    critical: true
  },
  oil_pressure_warning: {
    icon: Droplet,
    label: 'OIL PRESSURE',
    color: '#EF4444',
    critical: true
  },
  high_coolant: {
    icon: Thermometer,
    label: 'TEMP HIGH',
    color: '#EF4444',
    critical: true
  },
  low_fuel: {
    icon: Fuel,
    label: 'LOW FUEL',
    color: '#F59E0B',
    critical: false
  },
  maintenance: {
    icon: AlertTriangle,
    label: 'SERVICE',
    color: '#F59E0B',
    critical: false
  },
  brake_warning: {
    icon: CircleDot,
    label: 'BRAKE',
    color: '#EF4444',
    critical: true
  },
  abs_warning: {
    icon: ShieldAlert,
    label: 'ABS',
    color: '#F59E0B',
    critical: false
  }
};

/*
 * Which tell-tales may be hidden, and what it costs to hide them.
 *
 * Not every lamp carries the same consequence, and pretending they do
 * is its own hazard: one blanket warning over the whole list tells a
 * driver that hiding LOW FUEL is as grave as hiding OIL PRESSURE.
 * Once they learn that is false they discount the warning everywhere,
 * including where it mattered.
 *
 * So the list is tiered. These three cannot be removed at all. They
 * can be moved, resized and restyled - the cluster is still yours -
 * but they cannot be made to disappear, because the gap between
 * noticing and not noticing them is measured in seconds to minutes of
 * engine or vehicle life.
 *
 * Honda arrived at the same rule independently: the 11th-generation
 * owner's manual documents a hide/show list in which some items are
 * greyed out and cannot be removed.
 */
export const PERMANENT_LAMPS = new Set([
  'oil_pressure_warning',
  'high_coolant',
  'brake_warning',
]);

/*
 * Shown once, the first time a given lamp is hidden.
 *
 * Each names what THAT lamp failing to reach you actually costs, in
 * plain terms. A driver who knows the consequence can make the call
 * for themselves, which is the point - this is informed consent, not
 * an obstacle course.
 */
export const LAMP_CONSEQUENCE = {
  check_engine:
    'The engine management light. Hidden, a fault that would normally '
    + 'show here reaches you only if something else goes wrong first. '
    + 'Often emissions-related, occasionally the first sign of damage.',
  abs_warning:
    'Anti-lock braking. Hidden, you will not know ABS has dropped out '
    + 'until you need it and the wheels lock. Normal braking is '
    + 'unaffected.',
  low_fuel:
    'Low fuel. Hidden, the fuel bar is the only thing left watching, '
    + 'and running a pump dry is hard on it.',
  maintenance:
    'Service reminder. The least consequential lamp to hide; nothing '
    + 'time-critical is reported through it.',
};

/*
 * Whether a lamp is drawn at all.
 *
 * Hiding governs the NORMAL state, never the alarm state. A lamp the
 * driver has hidden still appears the moment it fires, because the
 * reason to hide one is to keep a clean cluster when nothing is wrong
 * - not to be left uninformed when something is.
 *
 * That is what makes this safe to offer. Without it, hiding a lamp
 * would mean silencing it, and no warning dialog would make that an
 * acceptable trade.
 */
export function isLampShown(type, active, hiddenByUser) {
  if (PERMANENT_LAMPS.has(type)) return true;
  if (active) return true;
  return !hiddenByUser;
}

export const WarningLight = ({ type, active, className = '' }) => {
  // Off by default. The chip around each lamp was always drawn, lit or
  // not, which reads as a row of empty boxes rather than as tell-tales.
  const showChrome = useSettingsSelector((s) => Boolean(s.mil_borders));

  // A dark tell-tale is a claim: "checked, and fine". For BRAKE, ABS
  // and SERVICE that claim is currently false - they are body
  // electrical or have no source at all, so nothing is watching them.
  // An unmonitored lamp is drawn faint so it reads as absent rather
  // than as reassurance.
  const monitored = useSignalIsAvailable(type);
  const hiddenByUser = useSettingsSelector(
    (st) => st.lamp_visibility?.[type] === false
  );

  const config = WARNING_CONFIG[type];
  if (!config) return null;

  // Hidden governs the normal state, never the alarm state - a lamp
  // the driver has hidden still appears the moment it fires.
  if (!isLampShown(type, active, hiddenByUser)) return null;

  const Icon = config.icon;
  const lit = active && monitored;

  // The border stays in the box model even when hidden, just
  // transparent. Dropping it entirely would shrink each lamp by 2px
  // and shift every widget position saved in the layout.
  const borderColor = showChrome
    ? (lit ? config.color + '40' : 'rgba(255,255,255,0.08)')
    : 'transparent';

  const background = showChrome
    ? (lit ? `${config.color}15` : 'rgba(255,255,255,0.04)')
    : 'transparent';

  return (
    <div 
      className={`
        flex flex-col items-center justify-center transition-all duration-200
        ${className}
      `}
      style={{
        padding: '8px 12px',
        borderRadius: 8,
        background,
        border: `1px solid ${borderColor}`,
        opacity: monitored ? 1 : 0.35,
      }}
      data-testid={`warning-${type}`}
      data-active={lit}
      data-monitored={monitored}
      title={monitored ? undefined : `${config.label}: no source wired`}
    >
      <Icon 
        size={28} 
        className={`
          warning-light
          ${lit ? (config.critical ? 'critical' : 'active animate-pulse-glow') : ''}
        `}
        style={{ 
          color: lit ? config.color : '#71717a',
          filter: lit ? `drop-shadow(0 0 10px ${config.color})` : 'none'
        }}
      />
      <span 
        className="text-[10px] uppercase tracking-wider mt-1.5 font-medium font-orbitron"
        style={{ color: lit ? config.color : '#71717a' }}
      >
        {config.label}
      </span>
    </div>
  );
};

// WARNING PANEL - MORE SPREAD OUT
export const WarningPanel = ({ className = '' }) => {
  const { signals } = useVehicleData();
  
  const warnings = [
    { type: 'check_engine', active: signals.check_engine },
    { type: 'oil_pressure_warning', active: signals.oil_pressure_warning },
    { type: 'high_coolant', active: signals.high_coolant },
    { type: 'low_fuel', active: signals.low_fuel },
    { type: 'maintenance', active: signals.maintenance },
    { type: 'brake_warning', active: signals.brake_warning },
    { type: 'abs_warning', active: signals.abs_warning },
  ];

  return (
    <div
      className={`flex items-center justify-center ${className}`}
      style={{ gap: '50px' }}
      data-testid="warning-panel"
    >
      {warnings.map(({ type, active }) => (
        <WarningLight key={type} type={type} active={active} />
      ))}
    </div>
  );
};

// Turn Signal Arrow — thick solid chevron, ALWAYS filled, never hollow
// Active: bright green with soft glow | Inactive: dim dark green
export const TurnArrow = ({ direction, active }) => {
  const isLeft = direction === 'left';
  const filterId = `turn-glow-${direction}`;

  // Active: deep green fill with glow | Inactive: very dark green, still visible
  const fillColor = active ? '#2D8C4E' : '#152118';
  const strokeColor = active ? '#3DA864' : '#1e3326';

  // Original arrow shape — with shaft, always solid filled
  const chevronPath = 'M4 18 L20 4 L20 12 L44 12 L44 24 L20 24 L20 32 Z';

  return (
    <div
      className="relative flex items-center justify-center"
      style={{ width: 80, height: 70 }}
    >
      {/* Soft bloom glow — always mounted, opacity toggled */}
      <div
        style={{
          position: 'absolute',
          inset: -12,
          borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(45,140,78,0.55) 0%, rgba(45,140,78,0.12) 50%, transparent 75%)',
          filter: 'blur(18px)',
          opacity: active ? 1 : 0,
          transition: active ? 'opacity 0.02s' : 'opacity 0.12s ease-out',
          willChange: 'opacity',
          pointerEvents: 'none',
        }}
      />

      <svg
        width="72"
        height="52"
        viewBox="0 0 48 36"
        style={{
          transform: isLeft ? 'none' : 'scaleX(-1)',
          position: 'relative',
          zIndex: 1,
        }}
      >
        <defs>
          <filter id={filterId} x="-60%" y="-60%" width="220%" height="220%">
            <feGaussianBlur in="SourceGraphic" stdDeviation="2.2" result="blur" />
            <feColorMatrix
              in="blur"
              type="matrix"
              values="0 0 0 0 0.18
                      0 0 0 0 0.55
                      0 0 0 0 0.31
                      0 0 0 0.7 0"
              result="greenGlow"
            />
            <feMerge>
              <feMergeNode in="greenGlow" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        <path
          d={chevronPath}
          fill={fillColor}
          stroke={strokeColor}
          strokeWidth="1.2"
          strokeLinejoin="round"
          filter={active ? `url(#${filterId})` : 'none'}
        />
      </svg>
    </div>
  );
};

// Turn Signals Row — always visible, solid filled
export const TurnSignalsRow = ({ className = '' }) => {
  const { signals } = useVehicleData();

  return (
    <div className={`flex items-center justify-center gap-4 ${className}`} data-testid="turn-signals">
      <TurnArrow direction="left" active={signals.turn_left} />
      <TurnArrow direction="right" active={signals.turn_right} />
    </div>
  );
};

export const CriticalWarningBanner = ({ className = '' }) => {
  const { criticalWarnings } = useVehicleData();
  
  if (!criticalWarnings.hasWarning) return null;
  
  const primaryWarning = criticalWarnings.warnings[0];
  
  return (
    <div 
      className={`
        absolute top-0 left-0 right-0 z-50
        py-3 px-6 flex items-center justify-center gap-3
        bg-red-950/90 border-b border-red-500/50
        animate-pulse-glow
        ${className}
      `}
      style={{ boxShadow: '0 0 30px rgba(239, 68, 68, 0.3)' }}
      data-testid="critical-warning-banner"
    >
      <AlertTriangle className="text-red-500" size={24} />
      <span className="text-red-500 font-bold text-lg uppercase tracking-widest font-orbitron">
        {primaryWarning}
      </span>
      <AlertTriangle className="text-red-500" size={24} />
    </div>
  );
};

export default WarningPanel;
