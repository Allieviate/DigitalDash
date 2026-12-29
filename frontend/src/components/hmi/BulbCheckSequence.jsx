import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Battery, ChevronLeft, ChevronRight, Droplets, Wrench } from 'lucide-react';
import { GaugePod, needleAngleFor } from './Retro89Cluster';
import { useShiftPoints } from '../../cluster/useShiftPoints';
import { tachNumerals } from '../../cluster/tachScale';
import { speedoScale } from '../../cluster/speedoScale';
import { useSettingsSelector } from '../../contexts/SettingsContext';
import { unitLabel } from '../../lib/units';
import { useUnit } from '../../lib/useUnit';

const SEQUENCE_MS = 3000;
const SWEEP_UP_MS = 1200;
const SWEEP_DOWN_MS = 900;
const SWEEP_REST_MS = 300;

const clamp01 = (value) => Math.min(Math.max(value, 0), 1);
const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);

/* The gauges on this screen were ten <img> tags - five layers each,
 * face, ticks, numbers, needle and centre cap - loaded over HTTP at
 * the moment the car is starting up.
 *
 * They are the same GaugePod the Default Layout draws, now. That is
 * partly weight: rpm-gauge.png and spd-gauge.png are the same 129 KB
 * file shipped twice under different names, and all ten had to be
 * fetched and decoded before the screen looked right.
 *
 * But the reason that matters is the same one as #163. A picture of a
 * dial cannot be configured. This screen had its own RPM_RANGE
 * maxValue of 8000 and SPEED_RANGE maxValue of 170 - a THIRD hardcoded
 * speedo top, disagreeing with both the dial's old 160 and the
 * speedo_max setting - while the painted faces underneath claimed
 * whatever the artwork said. So the sweep ran to numerals that were
 * not the numerals, on a car whose tach can be set to 12000.
 *
 * The bulb check exists to show you the instruments work. An
 * instrument check that sweeps a needle across the wrong scale is
 * checking something other than the instrument. */
const SequenceGauge = ({ size, id, value, max, ticks, unit, redlineStart, needleRef }) => (
  <div className="relative" style={{ width: size, height: size }} data-testid={`sequence-gauge-${id}`}>
    <GaugePod
      id={id}
      value={value}
      max={max}
      ticks={ticks}
      unit={unit}
      redlineStart={redlineStart}
      needleRef={needleRef}
    />
  </div>
);

const Indicator = ({ icon: Icon, label }) => (
  <div className="flex flex-col items-center gap-2">
    <div className="w-12 h-12 rounded-full bg-red-500/20 border border-red-500/60 flex items-center justify-center shadow-[0_0_14px_rgba(239,68,68,0.55)]">
      <Icon size={22} className="text-red-500" />
    </div>
    <span className="text-[10px] uppercase tracking-wider text-zinc-300 font-orbitron">{label}</span>
  </div>
);

export const BulbCheckSequence = ({ onComplete }) => {
  /* The sweep is written straight onto the needles.
   *
   * It used to be two useState values set inside
   * requestAnimationFrame: a hundred and twenty state updates a
   * second, each re-rendering both pods in full - face, ticks,
   * numerals, the lot - to rotate two lines. On a Pi already driving
   * 1920x720 that stutters, and it stutters on the very first thing
   * anybody sees.
   *
   * Refs instead. React renders the pods once; the frame loop sets a
   * transform on the needle nodes and touches nothing else. */
  const rpmNeedle = useRef(null);
  const speedNeedle = useRef(null);
  const [isFadingOut, setIsFadingOut] = useState(false);
  const completedRef = useRef(false);

  /* The same scales the cluster itself will draw a second later. A
     bulb check that sweeps to a different top than the dash it is
     about to hand over to is showing you someone else's instrument. */
  const tach = useShiftPoints();
  const tachTicks = useMemo(
    () => tachNumerals(tach.maxRpm).map((n) => n.n), [tach.maxRpm],
  );
  const speedo = speedoScale(
    useSettingsSelector((st) => st.speedo_max), useUnit('speed'),
  );

  const indicators = useMemo(
    () => [
      { icon: Wrench, label: 'Check Engine' },
      { icon: Droplets, label: 'Oil Pressure' },
      { icon: Battery, label: 'Battery' },
      { icon: ChevronLeft, label: 'Turn Left' },
      { icon: ChevronRight, label: 'Turn Right' },
      { icon: AlertTriangle, label: 'Shift Lights' },
    ],
    []
  );

  /* Read through a ref so changing a scale mid-sweep does not restart
     the animation. The effect runs once; the needle targets it reads
     are whatever the settings say at that frame. */
  const tops = useRef({ rpm: tach.maxRpm, speed: speedo.max });
  tops.current = { rpm: tach.maxRpm, speed: speedo.max };

  useEffect(() => {
    let frameId;
    const startTime = performance.now();

    /* The transition on the pod's needle is for live data arriving
       every 70ms or so; against a 60fps sweep it fights the frame
       loop and smears. Cleared once, here, rather than per frame. */
    const point = (node, value, max) => {
      if (!node) return;
      node.style.transition = 'none';
      node.style.transform = `rotate(${needleAngleFor(value, max)}deg)`;
    };

    const animate = (now) => {
      const elapsed = now - startTime;

      let fraction;
      if (elapsed <= SWEEP_UP_MS) {
        fraction = easeOutCubic(clamp01(elapsed / SWEEP_UP_MS));
      } else if (elapsed <= SWEEP_UP_MS + SWEEP_DOWN_MS) {
        fraction = 1 - easeOutCubic(clamp01((elapsed - SWEEP_UP_MS) / SWEEP_DOWN_MS));
      } else {
        fraction = 0;
      }

      /* The pod's own formula, imported rather than repeated. Two
         copies of this arithmetic would be two things that have to
         agree, and the sweep would drift from the dial it is sweeping
         across the moment either changed. */
      point(rpmNeedle.current, tops.current.rpm * fraction, tops.current.rpm);
      point(speedNeedle.current, tops.current.speed * fraction, tops.current.speed);

      if (elapsed < SWEEP_UP_MS + SWEEP_DOWN_MS + SWEEP_REST_MS) {
        frameId = requestAnimationFrame(animate);
      }
    };

    frameId = requestAnimationFrame(animate);

    const fadeTimer = setTimeout(() => setIsFadingOut(true), 2200);
    const completeTimer = setTimeout(() => {
      if (!completedRef.current) {
        completedRef.current = true;
        onComplete?.();
      }
    }, SEQUENCE_MS);

    return () => {
      cancelAnimationFrame(frameId);
      clearTimeout(fadeTimer);
      clearTimeout(completeTimer);
    };
  }, [onComplete]);

  return (
    <div
      className="absolute inset-0 z-50 bg-black"
      data-testid="bulb-check-sequence"
      style={{
        transition: 'opacity 600ms ease',
        opacity: isFadingOut ? 0 : 1,
      }}
    >
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_100%_100%_at_50%_40%,#2b2b2b_0%,#101010_30%,#000_100%)]" />

      <div className="relative h-full w-full flex flex-col items-center justify-between py-8">
        <div className="text-center">
          <p className="text-zinc-500 uppercase tracking-[0.32em] text-xs font-orbitron">Project Fran</p>
          <h1 className="text-white text-2xl font-bold tracking-[0.18em] font-orbitron mt-2">Functions Check</h1>
        </div>

        <div className="w-full flex items-end justify-center gap-10 px-8">
          <SequenceGauge
            size={430}
            id="tach"
            value={0}
            needleRef={rpmNeedle}
            max={tach.maxRpm}
            ticks={tachTicks}
            unit="x1000r/min"
            redlineStart={tach.redline}
          />

          <div className="w-[440px] h-[280px] border border-zinc-800 rounded-xl bg-zinc-950/75 flex items-center justify-center">
            <span className="text-zinc-500 font-orbitron text-sm tracking-[0.28em] uppercase">Bulb Check Active</span>
          </div>

          <SequenceGauge
            size={430}
            id="speedo"
            value={0}
            needleRef={speedNeedle}
            max={speedo.max}
            ticks={speedo.ticks}
            unit={unitLabel('speed', speedo.unit).toLowerCase()}
          />
        </div>

        <div className="w-full flex items-center justify-center gap-6 pb-2">
          {indicators.map((indicator) => (
            <Indicator key={indicator.label} icon={indicator.icon} label={indicator.label} />
          ))}
        </div>
      </div>
    </div>
  );
};

export default BulbCheckSequence;
