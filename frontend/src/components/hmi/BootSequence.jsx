import React, { useMemo, useState, useEffect, useLayoutEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { GaugePod } from './Retro89Cluster';
import { WARNING_CONFIG } from './WarningPanel';
import { IsoSymbol } from '../../cluster/chrome';
import { ISO_LAMP_ICONS } from '../../cluster/isoIcons';
import { useShiftPoints } from '../../cluster/useShiftPoints';
import { tachNumerals } from '../../cluster/tachScale';
import {
  GAUGE_START_ANGLE, GAUGE_END_ANGLE, GAUGE_SWEEP,
} from '../../cluster/analogGauge';
import { useBootChecks, CHECK_STATE } from '../../hooks/useBootChecks';

/*
 * The boot lines used to be four hardcoded strings on fixed timers -
 * ECU LINK: OK at 0ms, SENSORS: ONLINE at 200ms, and so on. Nothing
 * was checked, so the dash reported ECU LINK: OK with can0 down and
 * the ECU unplugged. useBootChecks reports real findings instead,
 * including the bad ones.
 *
 * Only the cadence lives here now: each line appears STEP_INTERVAL_MS
 * after the one before it, so they still arrive in sequence rather
 * than all at once.
 */
const CHECK_COLOR = {
  [CHECK_STATE.PENDING]: '#71717a',
  [CHECK_STATE.OK]: '#a1a1aa',
  [CHECK_STATE.WARN]: '#F59E0B',
  [CHECK_STATE.FAIL]: '#EF4444',
};

const STEP_INTERVAL_MS = 200;
const STEP_SETTLE_MS = 400;

/*
 * The logo used to be fetched from a Supabase bucket belonging to
 * whatever tool scaffolded this project, on three separate <img> tags.
 *
 * That is a network request on the boot path of a device that spends
 * its life in a car. Parked without wifi it fails, on a marginal
 * connection it stalls, and it depends on a third party's storage
 * continuing to exist.
 *
 * Local file now. If it is missing the inline mark below renders
 * instead, so a fresh checkout still boots to something rather than
 * three broken image icons.
 */
const LOGO_SRC = '/assets/gauges/honda-logo.png';

/*
 * The sweep dial used to be four 800x800 PNGs, ~170KB, preloaded and
 * decoded during the logo phase so the sweep did not start on a
 * decode. That preload is gone with them: it is the same GaugePod the
 * cluster draws, so there is nothing to fetch and nothing to decode.
 *
 * And the sweep now runs to the dial's real top rather than an
 * arbitrary +/-120 degrees over painted numerals that said 8000
 * whatever the tach was set to. A gauge sweep test that does not
 * sweep the gauge is a animation, not a test.
 */

/** Simple geometric fallback. Not a brand asset, just a shape. */
const FallbackMark = ({ size, style }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 100 100"
    style={style}
    aria-label="FRANK"
  >
    <rect
      x="6" y="22" width="88" height="56" rx="10"
      fill="none" stroke="#DC2626" strokeWidth="5"
    />
    <path
      d="M28 36 V64 M28 50 H72 M72 36 V64"
      stroke="#DC2626" strokeWidth="9"
      strokeLinecap="round" strokeLinejoin="round"
      fill="none"
    />
  </svg>
);

const BootLogo = ({ size = 220, style, className }) => {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return <FallbackMark size={size} style={style} />;
  }

  return (
    <img
      src={LOGO_SRC}
      alt="FRANK"
      className={className}
      onError={() => setFailed(true)}
      style={{ width: size, height: 'auto', objectFit: 'contain', ...style }}
    />
  );
};

/**
 * Hold a callback in a ref so timers do not depend on its identity.
 *
 * The timer effects listed onComplete in their dependencies, and
 * onComplete was a fresh arrow function on every parent render.
 * VehicleDataProvider polls /api/source-status every two seconds and
 * calls setSourceStatus with a fresh object, so the tree below it
 * re-renders on that schedule - which cleared and rescheduled the boot
 * timers every two seconds. The logo phase needs 3.2 uninterrupted
 * seconds to advance, so it never advanced.
 */
const useCallbackRef = (callback) => {
  const ref = useRef(callback);
  useEffect(() => {
    ref.current = callback;
  }, [callback]);
  return ref;
};

const HondaLogoAnimation = ({ onComplete }) => {
  const [phase, setPhase] = useState(0);
  const onCompleteRef = useCallbackRef(onComplete);

  useEffect(() => {
    const t1 = setTimeout(() => setPhase(1), 800);
    const t2 = setTimeout(() => setPhase(2), 2200);
    const t3 = setTimeout(() => onCompleteRef.current?.(), 3200);
    return () => [t1, t2, t3].forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="relative w-full h-full flex items-center justify-center overflow-hidden">
      <div
        className="absolute inset-0 pointer-events-none z-10"
        style={{
          backgroundImage:
            'repeating-linear-gradient(to bottom, rgba(255,255,255,0.012) 0px, rgba(255,255,255,0.012) 1px, transparent 1px, transparent 3px)',
        }}
      />

      <motion.div
        className="absolute rounded-full pointer-events-none"
        initial={{ opacity: 0, scale: 0.3 }}
        animate={{
          opacity: phase >= 1 ? [0, 0.18, 0.1] : 0,
          scale: phase >= 1 ? [0.3, 1.6, 1.2] : 0.3,
        }}
        transition={{ duration: 1.4, ease: 'easeOut' }}
        /*
         * The glow used to be this gradient plus filter: blur(30px).
         *
         * A radial gradient is already a soft edge, so the blur was
         * paying for softness the gradient supplies for free - and
         * this layer animates `scale`, which means the blur had to be
         * re-rasterised at a new size on every frame of a 1.4s
         * animation. Large-radius blur is one of the few things a Pi
         * 5's GPU is genuinely bad at, and this was three of them at
         * once, on the very first thing the dash ever draws.
         *
         * The stops below carry the fade instead, out to fully
         * transparent at the edge of the box so there is no boundary
         * to see, and the box is grown to cover the spread the blur
         * used to add. Same glow; the scale animation is now a plain
         * composited transform.
         */
        style={{
          width: 480, height: 480,
          background:
            'radial-gradient(circle, rgba(200,0,0,0.50) 0%, rgba(190,0,0,0.30) 28%, rgba(170,0,0,0.10) 52%, rgba(150,0,0,0.03) 74%, transparent 100%)',
        }}
      />

      <motion.div
        className="absolute rounded-full pointer-events-none"
        initial={{ opacity: 0 }}
        animate={{ opacity: phase >= 2 ? 0.07 : 0 }}
        transition={{ duration: 1.2 }}
        /* Was blur(60px) over 600x600 - the most expensive layer on
         * screen, for a wash that is 7% opaque. Gradient stops now. */
        style={{
          width: 720, height: 720,
          background:
            'radial-gradient(circle, rgba(210,0,0,0.50) 0%, rgba(200,0,0,0.26) 30%, rgba(180,0,0,0.08) 58%, transparent 100%)',
        }}
      />

      <div className="relative z-20 flex flex-col items-center select-none">
        <motion.div
          className="relative flex items-center justify-center"
          initial={{ opacity: 1, scale: 1 }}
          animate={{ scale: phase >= 1 ? 1.02 : 1 }}
          transition={{ duration: 1.5, ease: [0.22, 1, 0.36, 1] }}
        >
          <motion.div
            className="absolute pointer-events-none rounded-full"
            initial={{ opacity: 0 }}
            animate={{ opacity: phase >= 1 ? 1 : 0 }}
            transition={{ duration: 1.4 }}
            /* Was blur(28px). Same treatment as the two above. */
            style={{
              width: 320, height: 320,
              background:
                'radial-gradient(circle, rgba(200,0,0,0.32) 0%, rgba(180,0,0,0.16) 32%, rgba(160,0,0,0.05) 62%, transparent 100%)',
              zIndex: 0,
            }}
          />

          <BootLogo size={220} style={{ position: 'relative', zIndex: 1 }} />
        </motion.div>
      </div>
    </div>
  );
};


/*
 * The bulb check: every telltale lit at once, during the sweep.
 *
 * WHY IT RIDES ALONG WITH THE SWEEP
 *
 * A real cluster does both at key-on together - needles out and back
 * while every lamp lights - and it is the same question being asked
 * of the dash: does the thing that is supposed to warn you still
 * work. Giving it its own phase would add seconds to a boot that is
 * already long enough to sit through. This costs none.
 *
 * WHAT IT REPLACES
 *
 * BulbCheckSequence.jsx, which was built for exactly this and was
 * imported by nothing - the startup check never ran on the car. It
 * was not simply unwired, either. It swept its own gauges, which
 * duplicated the sweep this file already does, and its "lamps" were
 * six lucide icons: a wrench for check engine, a droplet for oil, a
 * triangle labelled "Shift Lights". Those are not the symbols this
 * dash shows, which is why WarningPanel is held lucide-free by a
 * guard. A bulb check that lights different pictures from the ones
 * you will see at speed verifies nothing and teaches the wrong
 * glyphs.
 *
 * DRIVEN FROM THE LAMP TABLE, NOT A LIST
 *
 * The lamps come from WARNING_CONFIG itself, in its own colours. A
 * hand-written list here is a list that goes stale the first time a
 * lamp is added - which is precisely how the old one ended up
 * missing ABS, SRS, brake, coolant, maintenance and both beams while
 * carrying an entry for shift lights, which are not a telltale at
 * all.
 */
const BULB_SIZE = 30;
const BULB_BOX = 34;

export const BulbCheckRow = () => {
  const lamps = Object.entries(WARNING_CONFIG)
    .filter(([, cfg]) => ISO_LAMP_ICONS[cfg.icon]);
  return (
    <div
      className="flex items-center justify-center flex-wrap"
      style={{ gap: 14, maxWidth: 560 }}
      data-testid="boot-bulb-check"
    >
      {lamps.map(([key, cfg]) => (
        <svg
          key={key}
          width={BULB_BOX}
          height={BULB_BOX}
          viewBox={`0 0 ${BULB_BOX} ${BULB_BOX}`}
          data-testid={`boot-bulb-${key}`}
        >
          <IsoSymbol
            x={BULB_BOX / 2}
            y={BULB_BOX / 2}
            icon={cfg.icon}
            color={cfg.color}
            size={BULB_SIZE}
            testId={`boot-bulb-sym-${key}`}
          />
        </svg>
      ))}
    </div>
  );
};

export const BootSequence = ({ onComplete }) => {
  const [phase, setPhase] = useState('logo');
  const [visibleSteps, setVisibleSteps] = useState([]);

  /*
   * The checks, held in a ref.
   *
   * useBootChecks recomputes whenever the status poll lands, which is
   * every couple of seconds. If the text-phase effect depended on the
   * array it would tear down and restart its timers on each poll, and
   * the boot screen would never reach the sweep - the same class of
   * re-entrancy that made the whole sequence loop on the Pi before
   * useCallbackRef, and it looked like a hang rather than a bug.
   *
   * Reading through a ref means the lines show whatever was known
   * when the text phase began. That is the honest reading anyway: a
   * key-on self-check reports what it found at key-on.
   */
  const bootChecks = useBootChecks();
  const checksRef = useRef(bootChecks);
  checksRef.current = bootChecks;
  /*
   * The sweep needle is driven straight into the DOM node, not held
   * in state.
   *
   * It used to be useState, set from inside requestAnimationFrame -
   * so every one of the 108 frames of the sweep re-rendered this
   * whole component: AnimatePresence, the full-screen backdrop, the
   * progress bar and every framer-motion node under them, all to
   * change one rotation. React reconciliation 60 times a second, on a
   * Pi, to move a needle the GPU could have moved by itself.
   *
   * Writing node.style.transform costs one property assignment and no
   * render at all.
   *
   * Note there is deliberately no `transform` in the needle's JSX
   * style. If there were, React would reset it to that value on the
   * next re-render - and the source-status poll lands every two
   * seconds, so a sweep would snap back to its start mid-stroke.
   */
  const podRef = useRef(null);

  /* The same dial the cluster is about to draw. A sweep test that
     runs to a different top than the instrument it hands over to is
     testing someone else's gauge. */
  const tach = useShiftPoints();
  const tachTicks = useMemo(
    () => tachNumerals(tach.maxRpm).map((n) => n.n), [tach.maxRpm],
  );
  const [showK, setShowK] = useState(false);

  const onCompleteRef = useCallbackRef(onComplete);

  // Stable across renders, so HondaLogoAnimation's timer effect is not
  // torn down every time this component re-renders.
  const handleLogoComplete = useRef(() => setPhase('name')).current;


  // Name phase: "Fran" fades, "K" slams in
  useEffect(() => {
    if (phase !== 'name') return;
    const kTimer = setTimeout(() => setShowK(true), 1200);
    const nextTimer = setTimeout(() => setPhase('text'), 3000);
    return () => { clearTimeout(kTimer); clearTimeout(nextTimer); };
  }, [phase]);

  // Text phase: system checks
  useEffect(() => {
    if (phase !== 'text') return;
    const checks = checksRef.current;

    setVisibleSteps([]);

    const timers = checks.map((check, index) =>
      setTimeout(() => {
        setVisibleSteps(prev => [...prev, check]);
        if (index === checks.length - 1) {
          timers.push(setTimeout(() => setPhase('sweep'), STEP_SETTLE_MS));
        }
      }, index * STEP_INTERVAL_MS)
    );

    return () => timers.forEach(clearTimeout);
    // checksRef, not checks: the status poll replaces sourceStatus
    // every couple of seconds, and depending on the array would clear
    // and restart these timers each time - the same re-entrancy that
    // made the whole boot sequence loop before useCallbackRef.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  // Sweep phase: gauge test.
  //
  // useLayoutEffect, not useEffect: this parks the needle at the start
  // of its travel, and a layout effect runs before the browser paints.
  // From useEffect the first painted frame would show the needle
  // un-rotated and it would visibly jump into position.
  useLayoutEffect(() => {
    if (phase !== 'sweep') return undefined;

    /* The pod's needle, found after mount.
     
       GaugePod positions it from its `value` prop, which is the right
       shape for a cluster reading a signal and the wrong one for a
       1.8s sweep - driving it that way means a re-render per frame,
       which is the mistake that had this screen at 25fps before it
       was rewritten. The pod is rendered once at rest and its needle
       is then moved directly.
     
       Its 100ms ease is removed for the same reason: a transition
       chasing a per-frame write fights the animation rather than
       smoothing it. */
    const node = podRef.current
      ? podRef.current.querySelector('[data-testid="tach-needle"]')
      : null;
    if (node) node.style.transition = 'none';
    const setAngle = (deg) => {
      if (node) node.style.transform = `rotate(${deg}deg)`;
    };

    const duration = 1800;
    let startTime = null;
    let frame = null;
    let doneTimer = null;

    // rAF hands us a timestamp; Date.now() inside the callback was
    // measuring from whenever the effect happened to run rather than
    // from the first frame actually drawn.
    const animate = (now) => {
      if (startTime === null) startTime = now;
      const progress = Math.min((now - startTime) / duration, 1);

      /* Out to the top of the dial over the first half, back to rest
         over the second, eased at each end so it settles rather than
         stops dead.
       
         The angles are the pod's own, so the needle actually reaches
         the last numeral. It used to run -120 to +120 against painted
         artwork, which meant the sweep stopped somewhere short of, or
         past, whatever the tach was set to. */
      const leg = progress < 0.5 ? progress * 2 : (progress - 0.5) * 2;
      const eased = 1 - Math.pow(1 - leg, 3);
      setAngle(progress < 0.5
        ? GAUGE_START_ANGLE + GAUGE_SWEEP * eased
        : GAUGE_END_ANGLE - GAUGE_SWEEP * eased);

      if (progress < 1) {
        frame = requestAnimationFrame(animate);
      } else {
        setAngle(GAUGE_START_ANGLE);
        doneTimer = setTimeout(() => {
          setPhase('complete');
          onCompleteRef.current?.();
        }, 200);
      }
    };

    setAngle(GAUGE_START_ANGLE);
    frame = requestAnimationFrame(animate);

    return () => {
      if (frame !== null) cancelAnimationFrame(frame);
      if (doneTimer !== null) clearTimeout(doneTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  return (
    <AnimatePresence>
      {phase !== 'complete' && (
        <motion.div
          className="fixed inset-0 z-50 flex flex-col items-center justify-center"
          style={{ background: '#000000' }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.8, ease: 'easeInOut' }}
          data-testid="boot-sequence"
        >
          {phase === 'logo' && (
            <HondaLogoAnimation onComplete={handleLogoComplete} />
          )}

          {phase === 'name' && (
            <motion.div
              className="flex flex-col items-center"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.5 }}
            >
              {/* The logo's glow is a gradient behind it, not a
                  drop-shadow on it.
                  It was `filter: drop-shadow(...)` on an element that
                  framer-motion animates - opacity and y together - so
                  the filter was re-rasterised on every frame of the
                  entrance for the sake of a soft red halo that a
                  radial gradient produces for free. Same substitution
                  the turn arrows got, and the same reason the
                  cluster's own bloom was always a gradient. */}
              <motion.div
                className="mb-6"
                initial={{ opacity: 1, y: 0 }}
                animate={{ opacity: 0.9, y: -10 }}
                transition={{ duration: 0.8 }}
                style={{ position: 'relative' }}
              >
                <div
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    inset: '-18%',
                    borderRadius: '50%',
                    background:
                      'radial-gradient(circle, rgba(200,0,0,0.34) 0%, rgba(200,0,0,0.12) 45%, transparent 72%)',
                    pointerEvents: 'none',
                  }}
                />
                <div style={{ position: 'relative' }}>
                  <BootLogo size={224} />
                </div>
              </motion.div>

              <div className="flex items-center justify-center mb-4">
                <motion.span
                  className="font-orbitron text-7xl font-bold tracking-tight"
                  style={{ color: '#ffffff', textShadow: '0 0 30px rgba(255, 255, 255, 0.3)' }}
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 1.0, ease: [0.25, 0.46, 0.45, 0.94] }}
                >
                  FRAN
                </motion.span>

                <AnimatePresence>
                  {showK && (
                    <motion.span
                      className="font-orbitron text-7xl font-black tracking-tight"
                      style={{ color: '#DC2626', textShadow: '0 0 40px rgba(220, 38, 38, 0.8), 0 0 80px rgba(220, 38, 38, 0.4)' }}
                      initial={{ opacity: 0, scale: 3, x: 50, rotate: -15 }}
                      animate={{ opacity: 1, scale: 1, x: 0, rotate: 0 }}
                      transition={{ duration: 0.4, ease: [0.68, -0.55, 0.265, 1.55], scale: { duration: 0.3, ease: 'easeOut' } }}
                    >
                      K
                    </motion.span>
                  )}
                </AnimatePresence>
              </div>

              <motion.div
                className="text-base uppercase tracking-[0.4em] text-zinc-400 font-orbitron"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 1.5, duration: 0.8 }}
              >
                Digital Instrument Cluster
              </motion.div>
            </motion.div>
          )}

          {phase === 'text' && (
            <div className="flex flex-col items-center">
              <div className="mb-6" style={{ opacity: 0.6 }}>
                <BootLogo size={128} />
              </div>
              <div className="font-orbitron text-sm space-y-1 text-left w-72">
                {visibleSteps.map((check, index) => (
                  <motion.div key={index} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} className="flex items-center gap-2">
                    <span style={{ color: CHECK_COLOR[check.state] }}>&rsaquo;</span>
                    <span style={{ color: CHECK_COLOR[check.state] }}>{check.text}</span>
                  </motion.div>
                ))}
              </div>
            </div>
          )}

          {phase === 'sweep' && (
            <div className="flex flex-col items-center gap-4">
              {/* The pod renders its own needle, ticks, numerals and
                  hub cap. The needle is still driven imperatively -
                  see the sweep effect - by reaching for it after mount
                  rather than by re-rendering the pod sixty times a
                  second with a new value. */}
              <div className="relative w-56 h-56" ref={podRef} data-testid="boot-sweep-gauge">
                <GaugePod
                  id="tach"
                  value={0}
                  max={tach.maxRpm}
                  ticks={tachTicks}
                  unit="x1000r/min"
                  redlineStart={tach.redline}
                />
              </div>
              <BulbCheckRow />
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-xs uppercase tracking-widest text-zinc-500 font-orbitron">
                Gauge Sweep &amp; Bulb Check
              </motion.div>
            </div>
          )}

          <div className="absolute bottom-10 left-1/2 -translate-x-1/2 w-56">
            <div className="h-1 bg-zinc-900 rounded-full overflow-hidden">
              {/*
                * scaleX rather than width. Animating width re-runs
                * layout on every frame of the 0.6s transition; a
                * transform is composited and touches neither layout
                * nor paint. The bar is full width and squashed, so
                * the red-to-white gradient still spans exactly the
                * filled portion, as it did before.
                */}
              <motion.div
                className="h-full w-full rounded-full origin-left"
                style={{ background: 'linear-gradient(90deg, #DC2626 0%, #ffffff 100%)' }}
                initial={{ scaleX: 0 }}
                animate={{
                  scaleX: phase === 'logo' ? 0.25 :
                          phase === 'name' ? 0.5 :
                          phase === 'text' ? 0.75 :
                          phase === 'sweep' ? 0.95 : 1
                }}
                transition={{ duration: 0.6 }}
              />
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default BootSequence;
