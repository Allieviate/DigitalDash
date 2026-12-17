import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import {
  CRESCENT, SWOOP_Y, crescentCell, crescentNumeral, cellsLit, crescentThickness,
  redlineFromCell, shiftSegments, isEconomical, SHIFT, arcPath,
} from '../geometry';
import { COLORS, FONT_UI, FONT_NUM, cellColor } from '../theme';
import {
  Defs, LampBand, EdgeGauges, LowerZone, DataGrid, TripBlock, MediaSlot, SettingsCog,
} from '../chrome';
import { useSmoothedSignal } from '../useSmoothedSignal';
import { useLampStates } from '../useLampStates';
import { useVehicleSignal, useSignalIsAvailable } from '../../contexts/VehicleDataContext';

const DASH = '- - - -';

/* The red line, and the valley the speed sits in. */
const SWOOP = 'M 262 342 L 775 342 C 812 342 808 452 845 452 '
  + 'L 1075 452 C 1112 452 1108 342 1145 342 L 1660 342';

const cToF = (c) => (Number.isFinite(c) ? Math.round(c * 1.8 + 32) : null);

/* Backend convention: -1 reverse, 0 neutral, 1..n forward. It returns
 * the last known gear rather than inventing one mid-shift, so there is
 * nothing to guard against here beyond a missing signal. */
const gearLabel = (g) => {
  if (!Number.isFinite(g)) return '-';
  if (g === 0) return 'N';
  if (g === -1) return 'R';
  return String(g);
};

/* The shift animation.
 *
 * The number punches outward and settles back, white going up and red
 * coming down. Supercar clusters do this and it is worth having for a
 * plain reason: a gear number that simply swaps glyphs is a change you
 * can miss, and a shift is one of the few things on this dash you
 * genuinely want confirmed without looking straight at it. Motion in
 * the periphery is noticed; a changed digit is not.
 *
 * SHIFT_MS is short on purpose. Long enough to register, over before
 * the next shift in a quick run through the gears.
 */
const SHIFT_MS = 260;
const SHIFT_SCALE_UP = 1.26;
const SHIFT_SCALE_DOWN = 1.16;

/* Where the gear glyph sits, so it scales about its own middle rather
 * than the corner of the panel.
 *
 * Measured per shift instead of hard-coded, because the text is
 * anchored at its right edge: a 1 is narrower than a 4, so the centre
 * moves with the glyph. A fixed origin punches each number slightly
 * off-axis, which is the kind of thing that looks wrong without
 * showing you why.
 *
 * getBBox forces a layout read, so it happens once when the shift
 * starts and never inside the frame loop.
 *
 * Done by hand as translate/scale/translate rather than the tidier
 * transform-box: fill-box with transform-origin: center. If that pair
 * is not honoured the glyph scales about the SVG origin and leaves the
 * screen, which is a poor way to find out on a dashboard. */
const gearCentre = (el) => {
  try {
    const b = el.getBBox();
    if (b.width > 0) return [b.x + b.width / 2, b.y + b.height / 2];
  } catch {
    /* getBBox throws if the element is not rendered yet. */
  }
  return [1630, 283];
};

/* Fast out, slow in. The punch should look like it was struck rather
 * than eased into. */
const easeOut = (u) => 1 - (1 - u) ** 3;

/**
 * The S2000 crescent over an FL5 valley.
 *
 * Nothing in here is driven by React state. The crescent, the shift
 * lights and the speed are all written straight into the DOM from one
 * animation loop; the component itself renders once and then holds
 * still. See useSmoothedSignal for why.
 */
const Hybrid = ({ mode = '+R', clock = '', onOpenSettings }) => {
  const cellEls = useRef([]);
  const cellColors = useRef([]);
  const shiftEls = useRef([]);
  const shiftColors = useRef([]);
  const speedEl = useRef(null);
  const railEl = useRef(null);

  // Every signal gets its availability asked for alongside its value.
  //
  // Number.isFinite() is not the same question. It asks whether there
  // is a number; availability asks whether the number means anything.
  // Those come apart in the case that matters most: CAN latches, the
  // car is running, and then the bus stops - ignition off, a connector
  // shaken loose on a bump. The backend keeps holding the last value
  // it saw, so every one of these stays a perfectly finite number.
  //
  // Until this, the tach and the speedo went to dashes - they were the
  // only two that asked - while the grid underneath carried on showing
  // the last coolant, oil pressure, intake and throttle readings. A
  // full set of plausible numbers for an engine that is not running,
  // sitting right beside two gauges correctly reporting nothing.
  //
  // That is the honesty rule's own failure case, so it is worth being
  // blunt about: a stale reading is a lie, and a confident one.
  const rpmLive = useSignalIsAvailable('rpm');
  const speedLive = useSignalIsAvailable('speed_mph');
  const mapLive = useSignalIsAvailable('map_kpa');
  const coolantLive = useSignalIsAvailable('coolant_temp_c');
  const iatLive = useSignalIsAvailable('intake_air_temp_c');
  const oilPsiLive = useSignalIsAvailable('oil_pressure_psi');
  const tpsLive = useSignalIsAvailable('throttle_pct');
  const fuelLive = useSignalIsAvailable('fuel_pct');
  const gearLive = useSignalIsAvailable('gear');

  const mapKpa = useVehicleSignal('map_kpa');
  const coolantC = useVehicleSignal('coolant_temp_c');
  const iatC = useVehicleSignal('intake_air_temp_c');
  const oilPsi = useVehicleSignal('oil_pressure_psi');
  const tps = useVehicleSignal('throttle_pct');
  const fuelPct = useVehicleSignal('fuel_pct');
  const gearRaw = useVehicleSignal('gear');
  const gear = gearLive ? gearLabel(gearRaw) : gearLabel(undefined);
  const lampStates = useLampStates();

  const gearEl = useRef(null);
  const prevGear = useRef(gearRaw);
  const shiftFrame = useRef(null);

  /* Runs only while a shift is settling, then stops.
   *
   * A permanent rAF loop for something that happens a few times a
   * minute would burn a callback every frame for nothing. The two that
   * already run are earning it - the crescent and the speedo move
   * continuously - and this one does not. */
  useEffect(() => {
    const from = prevGear.current;
    prevGear.current = gearRaw;

    const el = gearEl.current;
    if (!el) return undefined;
    if (!gearLive || !Number.isFinite(gearRaw) || !Number.isFinite(from)) return undefined;
    if (gearRaw === from) return undefined;

    const up = gearRaw > from;
    const peak = up ? SHIFT_SCALE_UP : SHIFT_SCALE_DOWN;
    const flash = up ? COLORS.white : COLORS.red;
    const [cx, cy] = gearCentre(el);
    const start = performance.now();

    if (shiftFrame.current !== null) cancelAnimationFrame(shiftFrame.current);

    const step = (now) => {
      const u = Math.min(1, (now - start) / SHIFT_MS);
      const e = easeOut(u);
      const scale = peak + (1 - peak) * e;

      /* No filter anywhere in here. The component this grew out of
       * animated a drop-shadow from 30px to 0, which is the worst
       * thing to ask the Pi's V3D for: the filter is re-rendered
       * every frame of the animation. Scale and colour read as the
       * same gesture and cost a transform. */
      el.setAttribute(
        'transform',
        `translate(${cx} ${cy}) scale(${scale.toFixed(4)}) `
        + `translate(${-cx} ${-cy})`,
      );
      el.setAttribute('fill', u < 1 ? flash : COLORS.white);

      if (u < 1) {
        shiftFrame.current = requestAnimationFrame(step);
      } else {
        /* Settle exactly, rather than at 0.9997 of the way. */
        el.removeAttribute('transform');
        el.setAttribute('fill', COLORS.white);
        shiftFrame.current = null;
      }
    };

    shiftFrame.current = requestAnimationFrame(step);
    return () => {
      if (shiftFrame.current !== null) {
        cancelAnimationFrame(shiftFrame.current);
        shiftFrame.current = null;
        /* Unmounting or shifting again mid-animation must not leave
         * the glyph parked at 1.2x in red. */
        el.removeAttribute('transform');
        el.setAttribute('fill', COLORS.white);
      }
    };
  }, [gearRaw, gearLive]);

  // Refs so the animation loop sees current values without being
  // rebuilt every time one of them ticks.
  const live = useRef({ rpmLive, speedLive, mapLive, mapKpa });
  live.current = { rpmLive, speedLive, mapLive, mapKpa };

  /* Static geometry. Built once and never rebuilt: identical element
   * references mean React skips this whole subtree on every later
   * render, so eighty paths cost nothing after the first paint. */
  const cellPaths = useMemo(
    () => Array.from({ length: CRESCENT.cells }, (_, i) => crescentCell(i)), [],
  );
  const numerals = useMemo(
    () => Array.from({ length: 9 }, (_, n) => ({ n, ...crescentNumeral(n) })), [],
  );
  const shiftGeom = useMemo(() => shiftSegments(0), []);
  const railPath = useMemo(() => arcPath(
    CRESCENT.cx, CRESCENT.cy, CRESCENT.r - crescentThickness(0) / 2 - 5,
    -CRESCENT.span, CRESCENT.span,
  ), []);

  const applyRpm = useCallback((rpm) => {
    const { rpmLive: ok, mapLive: mapOk, mapKpa: map } = live.current;
    const lit = ok ? cellsLit(rpm) : 0;
    const redFrom = redlineFromCell();

    for (let i = 0; i < CRESCENT.cells; i += 1) {
      const el = cellEls.current[i];
      if (!el) continue;
      let want;
      if (i < lit) want = i >= redFrom ? COLORS.redHot : cellColor(i / (CRESCENT.cells - 1));
      else want = i >= redFrom ? COLORS.redDim : 'none';
      if (cellColors.current[i] !== want) {
        el.setAttribute('fill', want);
        cellColors.current[i] = want;
      }
    }

    const segs = shiftSegments(ok ? rpm : 0);
    for (let i = 0; i < segs.length; i += 1) {
      const el = shiftEls.current[i];
      if (!el) continue;
      const s = segs[i];
      const want = !s.lit ? '#1a1a20'
        : s.tier === 'green' ? COLORS.green
          : s.tier === 'amber' ? COLORS.amber : COLORS.red;
      if (shiftColors.current[i] !== want) {
        el.setAttribute('fill', want);
        shiftColors.current[i] = want;
      }
    }

    if (railEl.current) {
      // Both halves have to be real. The rail says 'you are using
      // little fuel', which is a claim about load - rpm x MAP - so a
      // stale MAP would turn it green on no evidence.
      const want = ok && mapOk && isEconomical(rpm, map) ? COLORS.green : COLORS.rim;
      if (railEl.current.getAttribute('stroke') !== want) {
        railEl.current.setAttribute('stroke', want);
      }
    }
  }, []);

  const applySpeed = useCallback((mph) => {
    const el = speedEl.current;
    if (!el) return;
    const text = live.current.speedLive ? String(Math.round(mph)) : DASH;
    if (el.textContent !== text) el.textContent = text;
  }, []);

  useSmoothedSignal('rpm', applyRpm, { tau: 0.07, epsilon: 2 });
  useSmoothedSignal('speed_mph', applySpeed, { tau: 0.18, epsilon: 0.4 });

  // NaN rather than 0 when unavailable: a coolant needle resting at
  // cold is a reading, and we do not have one.
  const coolantFrac = coolantLive && Number.isFinite(coolantC)
    ? Math.max(0, Math.min(1, (coolantC - 40) / 80)) : NaN;

  const grid = [
    { key: 'ect', badge: 'ECT', value: coolantLive ? (cToF(coolantC) ?? DASH) : DASH, unit: '°F' },
    { key: 'iat', badge: 'IAT', value: iatLive ? (cToF(iatC) ?? DASH) : DASH, unit: '°F' },
    // Oil temp has no sender fitted, so it is dashes by construction
    // rather than by availability. If one is ever wired, this becomes
    // a signal like its neighbours.
    { key: 'oilt', badge: 'OIL T', value: DASH, unit: '°F' },
    { key: 'tps', badge: 'TPS', value: tpsLive && Number.isFinite(tps) ? Math.round(tps) : DASH, unit: '%' },
    { key: 'oilp', badge: 'OIL P', value: oilPsiLive && Number.isFinite(oilPsi) ? Math.round(oilPsi) : DASH, unit: 'psi' },
    { key: 'map', badge: 'MAP', value: mapLive && Number.isFinite(mapKpa) ? Math.round(mapKpa) : DASH, unit: 'kPa' },
  ];

  return (
    <svg
      viewBox="0 0 1920 720"
      width="100%"
      height="100%"
      style={{ display: 'block', background: COLORS.bg }}
      data-testid="cluster-hybrid"
    >
      <Defs />

      <clipPath id="cl-underarch">
        <path d={`M 240 60 L 240 ${SWOOP_Y} ${SWOOP.slice(2)} L 1680 ${SWOOP_Y} L 1680 60 Z`} />
      </clipPath>
      <g clipPath="url(#cl-underarch)">
        <ellipse cx="960" cy="392" rx="590" ry="286" fill="url(#cl-bloom)" />
        {/* The breathing core. Small on purpose - see the note in
            index.css; breathing the full bloom cost 6fps and 44 extra
            dropped frames under throttle, and nobody can see the outer
            third of a glow move anyway. */}
        <ellipse className="cluster-bloom" cx="960" cy="392" rx="300" ry="150" fill="url(#cl-bloom)" />
      </g>

      {/* Drawn once, referenced twice: the reflection is a <use> of the
          live crescent, so it can never drift out of step with it. */}
      <g id="cl-crescent">
        {cellPaths.map((d, i) => (
          <path key={i} ref={(el) => { cellEls.current[i] = el; }} d={d} fill="none" />
        ))}
        <path
          ref={railEl}
          d={railPath}
          fill="none"
          stroke={COLORS.rim}
          strokeWidth="3"
          opacity="0.95"
        />
        {numerals.map(({ n, x, y }) => (
          <text key={n} x={x} y={y + 10} fontFamily={FONT_NUM} fontSize="30" fontWeight="900"
            textAnchor="middle" fill={n < 7 ? COLORS.white : COLORS.red}>{n}</text>
        ))}
      </g>
      <g mask="url(#cl-mirrormask)" opacity="0.34">
        <use href="#cl-crescent" transform="translate(0,684) scale(1,-1)" />
      </g>

      <text x="960" y="146" fontFamily={FONT_UI} fontSize="16" letterSpacing="1"
        textAnchor="middle" fill={COLORS.label}>x1000 r/min</text>

      <path d={SWOOP} fill="none" stroke="url(#cl-swoop)" strokeWidth="5" />

      <text ref={speedEl} x="960" y="408" fontFamily={FONT_NUM} fontSize="116" fontWeight="900"
        textAnchor="middle" fill={COLORS.white}>{speedLive ? '0' : DASH}</text>
      <text x="960" y="446" fontFamily={FONT_UI} fontSize="33" fontWeight="500" letterSpacing="2"
        textAnchor="middle" fill={COLORS.white}>mph</text>

      <text ref={gearEl} x="1664" y="322" fontFamily={FONT_NUM} fontSize="108"
        fontWeight="900" textAnchor="end" fill={COLORS.white}>{gear}</text>
      <text x="1688" y="268" fontFamily={FONT_UI} fontSize="22" fontWeight="500" letterSpacing="2"
        fill={COLORS.red}>{mode}</text>

      <g>
        {shiftGeom.map((s, i) => (
          <rect key={i} ref={(el) => { shiftEls.current[i] = el; }}
            x={s.x} y={SHIFT.y} width={s.w} height="11" rx="3" fill="#1a1a20" />
        ))}
      </g>

      <LampBand y={28} states={lampStates} />
      <SettingsCog y={28} onOpen={onOpenSettings} />

      <EdgeGauges
        coolantFrac={coolantFrac}
        fuelFrac={fuelLive ? fuelPct : NaN}
        fillerSide="left"
      />

      <LowerZone>
        <MediaSlot cx={452} cy={532} track={null} />
        <text x="452" y="634" fontFamily={FONT_NUM} fontSize="19" textAnchor="middle"
          fill={COLORS.value}>{clock}</text>
        <DataGrid items={grid} />
        <TripBlock cx={1480} cy={548} />
      </LowerZone>
    </svg>
  );
};

export default Hybrid;
