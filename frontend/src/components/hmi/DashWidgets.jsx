import React, { useState, useEffect, memo } from 'react';
import { useShiftPoints } from '../../cluster/useShiftPoints';
import { useSelfTest } from '../../cluster/selfTest';
import { SHIFT_FLASH_MS, SHIFT_FLASH_DIM } from '../../cluster/tachScale';
import { gearLabels, GEAR_COUNT_DEFAULT } from '../../cluster/gearStack';
import { useVehicleSignal, useSignalIsAvailable } from '../../contexts/VehicleDataContext';
import { useSettingsSelector } from '../../contexts/SettingsContext';
import { formatValue, unitLabel } from '../../lib/units';
import { useUnit } from '../../lib/useUnit';

// Each widget subscribes only to the signal it draws.
//
// These previously called useVehicleData(), which returns the whole
// signals object. Any field changing - battery voltage, intake air
// temp, a turn signal blink - re-rendered every widget in the tree.
// useVehicleSignal re-renders only when that one value changes, so
// the speed readout no longer redraws because coolant moved a tenth
// of a degree.

const LIGHT_COUNT = 7;

// Classic bar colour, unchanged.
const CLASSIC_GRADIENT =
  'radial-gradient(circle at 30% 30%, #FFCC4040 -20%, #FF6B35 60%, #E83A14 100%)';

// Sequential ramp stops: green through amber into red.
const RAMP_GREEN = [34, 197, 94];
const RAMP_AMBER = [251, 191, 36];
const RAMP_RED = [239, 68, 68];

const mix = (a, b, t) => a.map((channel, i) => Math.round(channel + (b[i] - channel) * t));

/**
 * Colour for one LED by its position along the bar.
 *
 * First half ramps green into amber, second half amber into red, so
 * the bar reads as a progression toward redline rather than seven
 * identical lamps.
 */
const rampColor = (position, forceRed) => {
  if (forceRed) return RAMP_RED;
  if (position <= 0.5) return mix(RAMP_GREEN, RAMP_AMBER, position / 0.5);
  return mix(RAMP_AMBER, RAMP_RED, (position - 0.5) / 0.5);
};

const rgb = ([r, g, b], alpha) =>
  alpha === undefined ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${alpha})`;

// Shift lights bar
export const ShiftLightsBar = memo(({ className = '' }) => {
  const rpm = useVehicleSignal('rpm');
  /* The shift lights are lamps, and a bulb check checks lamps.
     They had been left out of it on both clusters that carry them -
     the owner: "the rev limiter light up top... that doesn't do the
     bulb check as well. For some odd reason, it's supposed to."
     The '89 has none and correctly gets none. */
  const selfTest = useSelfTest();

  // These three sliders live in Settings > Vehicle Parameters and,
  // until now, were saved and never read. The bar hardcoded a light
  // every 1000rpm starting at 1000, which meant lamps lit at idle,
  // and flashed at a hardcoded 7600 that matched no setting.
  const style = useSettingsSelector((s) => s.shift_light_style ?? 'classic');
  /* One source for both clusters. These used to be three direct
     reads of yellow_shift, red_shift and redline - settings that have
     since been replaced by an untangled set. The hook adapts. */
  const shiftPoints = useShiftPoints();
  const yellowShift = shiftPoints.yellow;
  const redShift = shiftPoints.red;
  const redline = shiftPoints.redline;

  const sequential = style === 'sequential';

  // Lamps span stage 1 up to the hard redline, so the first lights at
  // yellowShift and the last at redline.
  const span = Math.max(redline - yellowShift, 1);
  const step = span / (LIGHT_COUNT - 1);

  const thresholdFor = (index) => yellowShift + step * index;

  const getLightOpacity = (index) => {
    /* Every lamp full during the check. Same rule as the telltales:
       the claim is "this bulb works", which is true whatever the
       engine is doing. */
    if (selfTest) return 1;
    const threshold = thresholdFor(index);
    // Fade in over the gap between this lamp and the previous one.
    return Math.min(Math.max((rpm - threshold) / step + 1, 0), 1);
  };

  const isRedline = rpm >= redline;

  const [flashState, setFlashState] = useState(1);

  useEffect(() => {
    if (!isRedline) {
      setFlashState(1);
      return;
    }

    /* The cadence is shared with Track rather than written twice.
       Track derives its phase from the clock in the frame it is
       already painting; this one cannot - it has no animation loop to
       hang off - so it keeps the timer. Two mechanisms, one pair of
       numbers, which is the part that would otherwise drift. */
    const interval = setInterval(() => {
      setFlashState(prev => (prev === 1 ? SHIFT_FLASH_DIM : 1));
    }, SHIFT_FLASH_MS);

    return () => clearInterval(interval);
  }, [isRedline]);

  return (
    <div 
      className={`flex items-center justify-center gap-3 ${className}`}
      style={{ opacity: isRedline ? flashState : 1 }}
      data-testid="shift-lights-bar"
      data-style={style}
    >
      {Array.from({ length: LIGHT_COUNT }, (_, i) => {
        const opacity = getLightOpacity(i);
        const position = i / (LIGHT_COUNT - 1);

        if (!sequential) {
          return (
            <div
              key={i}
              className="w-[28px] h-[28px] rounded-full transition-opacity duration-75"
              style={{
                opacity,
                background: CLASSIC_GRADIENT,
                boxShadow: opacity > 0.5
                  ? '0 0 16px 5px rgba(255, 107, 53, 0.6)'
                  : 'none',
              }}
            />
          );
        }

        // Anything at or past stage 2 is full red regardless of where
        // it sits on the ramp, so the slider stays meaningful.
        const color = rampColor(position, thresholdFor(i) >= redShift);

        return (
          <div
            key={i}
            className="w-[28px] h-[28px] rounded-full transition-opacity duration-75"
            style={{
              // Unlit lamps keep a dim tint of their own colour so the
              // bar reads as a bar rather than appearing out of thin
              // air one lamp at a time.
              background: `radial-gradient(circle at 30% 30%, ${rgb(color, 0.25 + opacity * 0.75)} -20%, ${rgb(color, 0.15 + opacity * 0.85)} 60%, ${rgb(color, 0.1 + opacity * 0.9)} 100%)`,
              opacity: 0.12 + opacity * 0.88,
              boxShadow: opacity > 0.5 ? `0 0 16px 5px ${rgb(color, 0.55)}` : 'none',
            }}
          />
        );
      })}
    </div>
  );
});
ShiftLightsBar.displayName = 'ShiftLightsBar';

/* Digital Speed display - Orbitron font
 *
 * Two things were wrong here and both were visible on the bench.
 *
 * The label was the literal string MPH and the number was raw
 * speed_mph, so switching the dash to km/h changed every other gauge
 * and left this one reading miles per hour under an MPH label. The
 * unit picker was telling the truth everywhere except the largest
 * number on the screen.
 *
 * And it had no availability guard at all. With the source stale -
 * frames that arrived once and stopped, or a CAN interface that
 * never came up, which is this car's state today - it showed the
 * signal store's default of 0. A zero is a reading: it says the car
 * is stationary, which is a claim nobody is in a position to make.
 * It shows a dash now.
 *
 * This comment first claimed the readout rendered "NaN" at 72px,
 * reasoning by analogy from the background bug in #189. It does not:
 * that bug read `signals.speed`, a key that does not exist, while
 * this reads speed_mph, which the store defaults to 0. The test
 * written to prove the NaN failed, which is how the claim got
 * corrected rather than shipped. */
export const DigitalSpeed = memo(({ className = '' }) => {
  const speedRaw = useVehicleSignal('speed_mph');
  const live = useSignalIsAvailable('speed_mph');
  const unit = useUnit('speed');

  // formatValue returns null for a missing reading rather than a
  // placeholder, so the caller chooses - and here the choice is the
  // same dash the cluster uses.
  const shown = formatValue('speed', speedRaw, unit);

  return (
    <div className={`flex flex-col items-center ${className}`} data-testid="digital-speed">
      <div
        className="font-orbitron font-medium text-white tracking-tight leading-none"
        style={{ fontSize: '72px' }}
        data-live={live ? 'true' : 'false'}
      >
        {live && shown !== null ? shown : '--'}
      </div>
      <div className="font-orbitron text-white/70 text-xl tracking-widest -mt-1">
        {unitLabel('speed', unit)}
      </div>
    </div>
  );
});
DigitalSpeed.displayName = 'DigitalSpeed';

// Gear display - URUS LAMBORGHINI STYLE with Instant Pop, Slow Fade
export const GearDisplay = memo(({ className = '' }) => {
  const gear = useVehicleSignal('gear');
  const [lastGear, setLastGear] = useState(gear);
  const [flashType, setFlashType] = useState(null);

  /* The stack, from the transmission the owner says is in the car.
     getNextGearText used to end with `if (g === 6) return ' '`, so a
     five-speed standing in fifth was offered a sixth gear as the next
     one up - and getGearText would have rendered a reported 6 as 6,
     which on a five-speed is a gear the box does not have. */
  const gearCount = useSettingsSelector((s) => s.gear_count) ?? GEAR_COUNT_DEFAULT;
  const labels = gearLabels(gear, gearCount);

  useEffect(() => {
    if (gear !== lastGear) {
      setFlashType(gear > lastGear ? 'up' : 'down');
      setLastGear(gear);
      const timer = setTimeout(() => setFlashType(null), 50);
      return () => clearTimeout(timer);
    }
  }, [gear, lastGear]);

  /* The flash glow is a text-shadow, not a drop-shadow.
   *
   * These were Tailwind's `drop-shadow-[...]` utilities, which compile
   * to `filter: drop-shadow(...)` - a filter, with everything that
   * costs: the element is promoted to its own compositing layer and
   * re-rasterised, and this one fires on every gear change at the
   * moment the driver is least able to afford a dropped frame.
   *
   * text-shadow is the purpose-built thing for a glowing glyph. It
   * never reads back the element's rendered alpha, so there is no
   * filter pass at all, and on a 54px numeral it looks the same. */
  let gearFlashClass = "";
  let gearTransitionClass = "";
  let gearGlow = 'none';
  if (flashType === 'up') {
    gearFlashClass = "text-white scale-125";
    gearGlow = '0 0 30px rgba(255,255,255,1)';
    gearTransitionClass = "transition-none";
  } else if (flashType === 'down') {
    gearFlashClass = "text-red-500 scale-110";
    gearGlow = '0 0 30px rgba(255,0,0,1)';
    gearTransitionClass = "transition-none";
  } else {
    gearFlashClass = "text-red-600 scale-100";
    gearTransitionClass = "transition-all duration-300 ease-out";
  }

  return (
    <div className={`flex flex-col items-center ${className}`} data-testid="gear-display">
      <div className="flex items-center justify-center" style={{ gap: '6px' }}>
        <span className="font-orbitron font-medium text-center" style={{ width: '40px', fontSize: '28px', color: 'white', opacity: 0.45 }}>
          {labels.prev}
        </span>
        <span
          className={`font-orbitron font-bold text-center ${gearFlashClass} ${gearTransitionClass}`}
          style={{ width: '60px', fontSize: '54px', textShadow: gearGlow }}
          data-testid="current-gear"
          data-flash-type={flashType || 'idle'}
        >
          {labels.current}
        </span>
        <span className="font-orbitron font-medium text-center" style={{ width: '40px', fontSize: '28px', color: 'white', opacity: 0.45 }}>
          {labels.next}
        </span>
      </div>
      <div className="font-orbitron text-white/70 text-base tracking-widest mt-2">
        GEAR
      </div>
    </div>
  );
});
GearDisplay.displayName = 'GearDisplay';

// Combined for backward compat
export const DigitalSpeedGear = ({ className = '' }) => (
  <div className={`flex flex-col items-center ${className}`} data-testid="digital-speed-gear">
    <DigitalSpeed className="mb-4" />
    <GearDisplay />
  </div>
);

export default ShiftLightsBar;
