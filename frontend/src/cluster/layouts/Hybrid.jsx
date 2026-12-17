import React, { useCallback, useMemo, useRef } from 'react';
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

  const rpmLive = useSignalIsAvailable('rpm');
  const speedLive = useSignalIsAvailable('speed_mph');
  const mapKpa = useVehicleSignal('map_kpa');
  const coolantC = useVehicleSignal('coolant_temp_c');
  const iatC = useVehicleSignal('intake_air_temp_c');
  const oilPsi = useVehicleSignal('oil_pressure_psi');
  const tps = useVehicleSignal('throttle_pct');
  const fuelPct = useVehicleSignal('fuel_pct');
  const gear = gearLabel(useVehicleSignal('gear'));
  const lampStates = useLampStates();

  // Refs so the animation loop sees current values without being
  // rebuilt every time one of them ticks.
  const live = useRef({ rpmLive, speedLive, mapKpa });
  live.current = { rpmLive, speedLive, mapKpa };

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
    const { rpmLive: ok, mapKpa: map } = live.current;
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
      const want = ok && isEconomical(rpm, map) ? COLORS.green : COLORS.rim;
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

  const coolantFrac = Number.isFinite(coolantC)
    ? Math.max(0, Math.min(1, (coolantC - 40) / 80)) : NaN;

  const grid = [
    { key: 'ect', badge: 'C', value: cToF(coolantC) ?? DASH, unit: '°F' },
    { key: 'iat', badge: 'I', value: cToF(iatC) ?? DASH, unit: '°F' },
    { key: 'oilt', badge: 'OT', value: DASH, unit: '°F' },
    { key: 'tps', badge: 'T', value: Number.isFinite(tps) ? Math.round(tps) : DASH, unit: '%' },
    { key: 'oilp', badge: 'OP', value: Number.isFinite(oilPsi) ? Math.round(oilPsi) : DASH, unit: 'psi' },
    { key: 'map', badge: 'B', value: Number.isFinite(mapKpa) ? Math.round(mapKpa) : DASH, unit: 'kPa' },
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

      <text x="1664" y="322" fontFamily={FONT_NUM} fontSize="108" fontWeight="900"
        textAnchor="end" fill={COLORS.white}>{gear}</text>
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

      <EdgeGauges coolantFrac={coolantFrac} fuelFrac={fuelPct} fillerSide="left" />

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
