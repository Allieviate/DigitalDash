import React from 'react';
import { useVehicleData } from '../../contexts/VehicleDataContext';
import { useSettingsSelector } from '../../contexts/SettingsContext';
import { useShiftPoints } from '../useShiftPoints';
import { speedoScale } from '../speedoScale';
import { useUnit } from '../../lib/useUnit';
import { gaugePolar, gaugeArcPath } from '../analogGauge';
import { SelfTestContext } from '../selfTest';
import { useStartupSelfTest } from '../useStartupSelfTest';

/*
 * The Neoclassical '89 — first look.
 *
 * Three dials reading as the third-generation Accord cluster in the
 * owner's own photograph: tachometer left, speedometer centre,
 * combined fuel and temperature right with the Prindle's box in the
 * middle of it.
 *
 * THE GOVERNING RULE, from the spec
 *
 * "The '89 cluster tells us how it should look. It never tells us
 * what the numbers are." Typeface, tick spacing, needle shape,
 * colours and proportions come from the stock car. Scale maxima,
 * redline and shift points come from the engine, through settings -
 * so the tach counts to whatever the K24 is set to, not to the 6,500
 * an A20 would have wanted.
 *
 * WHAT THIS IS NOT, YET
 *
 * A first look to react to, not a finished cluster. Deliberately
 * absent: the New/Aged palette toggle, the Stock-mix/All-ISO lamp
 * wording toggle, the odometer drum with its orange tenth, the
 * telltale squares in their own lens colours, and night illumination.
 * Each is a decision in the spec that wants eyes on it before it is
 * drawn, and guessing at five of them at once is how a cluster ends
 * up looking like nobody's car.
 */

/* The face. Dark warm grey, not black - straight from the spec, and
   the single thing that most separates this from Track. */
const FACE = '#2a2724';
const FACE_EDGE = '#1a1816';
const NEEDLE = '#F5EFE3';     // picked from five candidates; pure white read "too blech"
const NUMERAL = '#f2f0ec';
const MPH_SCALE = '#f2f0ec';
const KPH_SCALE = '#E8A33D';  // the inner km/h ring, amber on the stock face
const TACH_BAND = '#E06A2B';  // orange, not red - the stock tach band is orange
const TICK = '#d8d4cd';
const LETTERING = '#b8b2a8';

/* Dial geometry, measured off the owner's photograph rather than
   judged by eye - twice, because judging by eye got it wrong in both
   directions.
   
   The first look drew them far too large. The correction then drew
   them too small, and he caught that too: "if you look at the size
   of the gauges versus the actual size of the back panel of the
   original dash, they're actually fairly big."
   
   So, measured. In his photograph the cluster face inside the bezel
   is about 955 x 445, and on it:
   
     speedometer   255 across  = 0.573 of the face height
     tachometer    240         = 0.539
     fuel / temp   225         = 0.506
     centre spacing 287        = 0.645
   
   Height is the constraining dimension here: the real housing is
   about 2.15:1 and this canvas is 2.67:1, so matching the width
   would have stretched them. Scaled against 720 instead, which is
   what the ratios above become below. */
const R_MAIN = 206;   // 0.573 x 720 / 2
const R_TACH = 194;   // 0.539
const R_FT = 182;     // 0.506
const R_SIDE = R_TACH;
const DIAL_GAP = 464; // 0.645 x 720
const CY = 400;
const CX_SPEEDO = 960;
const CX_TACH = CX_SPEEDO - DIAL_GAP;
const CX_FT = CX_SPEEDO + DIAL_GAP;

const SWEEP_START = 150;
const SWEEP_END = 390;

const polar = (cx, cy, r, deg) => gaugePolar(cx, cy, r, deg);
const angleFor = (v, max) => SWEEP_START + (SWEEP_END - SWEEP_START)
  * Math.max(0, Math.min(1, (v || 0) / max));

/* Long, thin, reaching almost to the numerals, on a small hub.
   The first look stopped them well short with a fat cap, which
   is the single thing that most made it read as a modern dial
   rather than a 1989 one. */
const Needle = ({ cx, cy, len, angle, w = 2.4, tail = 14, hub = 5 }) => {
  const tip = polar(cx, cy, len, angle);
  const back = polar(cx, cy, -tail, angle);
  return (
    <g>
      <line x1={back.x} y1={back.y} x2={tip.x} y2={tip.y}
        stroke={NEEDLE} strokeWidth={w} strokeLinecap="round"
        style={{ transition: 'all 120ms ease-out' }} />
      <circle cx={cx} cy={cy} r={hub} fill="#45413c" stroke="#5e5a53" strokeWidth="0.8" />
    </g>
  );
};

/* A dial face: ticks, numerals and an optional coloured band. */
const Dial = ({ cx, cy, r, max, step, label, sub, band = null, testId }) => {
  const ticks = [];
  const count = Math.round(max / step);
  for (let i = 0; i <= count; i++) {
    const a = angleFor(i * step, max);
    const major = true;
    const o = polar(cx, cy, r - 6, a);
    const inn = polar(cx, cy, r - (major ? 20 : 13), a);
    ticks.push(
      <line key={`t${i}`} x1={o.x} y1={o.y} x2={inn.x} y2={inn.y}
        stroke={TICK} strokeWidth={major ? 2.6 : 1.4} strokeLinecap="round" />,
    );
    const n = polar(cx, cy, r - 34, a);
    ticks.push(
      <text key={`n${i}`} x={n.x} y={n.y + 8} fill={NUMERAL}
        fontSize="19" fontWeight="500" textAnchor="middle"
        fontFamily="Helvetica, Arial, sans-serif">{i * step}</text>,
    );
    /* Minor ticks between the majors, which the stock face has. */
    if (i < count) {
      for (let m = 1; m < 2; m++) {
        const am = angleFor(i * step + (step * m) / 2, max);
        const mo = polar(cx, cy, r - 6, am);
        const mi = polar(cx, cy, r - 13, am);
        ticks.push(<line key={`m${i}-${m}`} x1={mo.x} y1={mo.y} x2={mi.x} y2={mi.y}
          stroke={TICK} strokeWidth="1.3" strokeLinecap="round" opacity="0.8" />);
      }
    }
  }
  return (
    <g data-testid={testId}>
      <circle cx={cx} cy={cy} r={r} fill={FACE} stroke={FACE_EDGE} strokeWidth="3" />
      {band && (
        <path d={gaugeArcPath(cx, cy, r - 11, angleFor(band.from, max), SWEEP_END)}
          stroke={TACH_BAND} strokeWidth="9" fill="none" strokeLinecap="butt"
          data-testid={`${testId}-band`} />
      )}
      {ticks}
      {label && (
        <text x={cx} y={cy + r - 56} fill={LETTERING} fontSize="15"
          letterSpacing="2" textAnchor="middle"
          fontFamily="Helvetica, Arial, sans-serif">{label}</text>
      )}
      {sub && (
        <text x={cx} y={cy + r - 36} fill={LETTERING} fontSize="12"
          letterSpacing="1" textAnchor="middle"
          fontFamily="Helvetica, Arial, sans-serif">{sub}</text>
      )}
    </g>
  );
};

export default function Neoclassical({ clock = '', onOpenSettings }) {
  const { signals } = useVehicleData();
  const tach = useShiftPoints();
  const speedo = speedoScale(
    useSettingsSelector((st) => st.speedo_max), useUnit('speed'),
  );
  const gearCount = useSettingsSelector((st) => st.forward_gears) || 5;
  const selfTest = useStartupSelfTest();

  const rpm = signals?.rpm || 0;
  const mph = signals?.speed_mph || 0;
  const fuel = signals?.fuel_pct ?? 0;
  const coolant = signals?.coolant_temp_c ?? 0;
  const gear = signals?.gear;
  /* The odometer reads what the backend has counted, and says so
     with dashes when it has nothing rather than showing a zero that
     looks like a fresh car. Trip is not kept yet - the drum is drawn
     because the stock cluster has one, and it reads dashes until
     something feeds it. */
  const odo = signals?.odometer_mi;
  const odoText = Number.isFinite(odo)
    ? String(Math.floor(odo)).padStart(6, '0')
    : '------';
  const tripText = '----';

  /* Both scales printed at once, which is what the factory did and
     what this dash does not do anywhere else. We convert and relabel,
     so a km/h driver never sees mph again; the stock face just
     printed both rings. The spec calls this "better than what we do
     now" and it is. */
  const MPH_MAX = 130;
  const KPH_MAX = 200;

  return (
   <SelfTestContext.Provider value={selfTest.active}>
    <svg viewBox="0 0 1920 720" width="100%" height="100%"
      style={{ display: 'block', background: '#141210' }}
      data-testid="cluster-neoclassical">

      {/* Tachometer, left. Counts to whatever the engine is set to,
          with the band starting at the configured redline - the
          governing rule in one widget. The band is ORANGE: the stock
          tach's is, and drawing it red would be borrowing another
          car's convention. */}
      <Dial cx={CX_TACH} cy={CY} r={R_SIDE} max={tach.maxRpm / 1000} step={1}
        label="x1000 r/min" testId="neo-tach"
        band={{ from: tach.redline / 1000 }} />
      <Needle cx={CX_TACH} cy={CY} len={R_SIDE - 26}
        angle={angleFor(rpm / 1000, tach.maxRpm / 1000)} />

      {/* Speedometer, centre and largest. */}
      <Dial cx={CX_SPEEDO} cy={CY} r={R_MAIN} max={MPH_MAX} step={10}
        label="MPH" testId="neo-speedo" />
      {/* The inner km/h ring, in amber. */}
      <g data-testid="neo-speedo-kph">
        {Array.from({ length: KPH_MAX / 20 + 1 }, (_, i) => {
          const v = i * 20;
          const a = angleFor(v / 1.609344, MPH_MAX);
          if (v / 1.609344 > MPH_MAX) return null;
          /* The inner ring sits 28px inside the mph numerals, not 16.
             At 16 the two scales collided - "140" ran into "90" and
             "160" into "100" - which is the sort of thing that looks
             like a font problem and is really a radius one. */
          const p = polar(CX_SPEEDO, CY, R_MAIN - 62, a);
          return (
            <text key={v} x={p.x} y={p.y + 6} fill={KPH_SCALE} fontSize="15"
              textAnchor="middle" fontFamily="Helvetica, Arial, sans-serif">{v}</text>
          );
        })}
        <text x={CX_SPEEDO} y={CY + R_MAIN - 38} fill={KPH_SCALE} fontSize="12"
          letterSpacing="1" textAnchor="middle"
          fontFamily="Helvetica, Arial, sans-serif">km/h</text>
      </g>
      {/* The amber 55, the old US national limit, printed on the face
          between 50 and 60. A detail with no function whatsoever,
          which is exactly why it belongs: it is the thing that makes
          the face read as that car rather than as a generic dial. */}
      {(() => {
        /* The old US national limit, marked on the stock face.
        
           On the inner ring with the km/h numerals, in their amber,
           which is where the real one is - and the only place it
           fits. On the mph ring it sat four pixels from the 50 and
           the 60 and collided with both: 55 is nine degrees from each
           neighbour, which at this radius is less than the numerals
           are wide. 55 mph is 88.5 km/h, between the 80 and 100
           marks, so there is clear space for it there. */
        const a = angleFor(55, MPH_MAX);
        const p = polar(CX_SPEEDO, CY, R_MAIN - 62, a);
        return <text x={p.x} y={p.y + 6} fill={KPH_SCALE} fontSize="16"
          fontWeight="700" textAnchor="middle"
          fontFamily="Helvetica, Arial, sans-serif"
          data-testid="neo-speedo-55">55</text>;
      })()}
      {/* The odometer sits between the hub and the numerals, not
          below the hub - the owner, reading it off his own cluster:
          "the odometer is actually in between the center of the
          needle and the readouts... the actual needle can overlap
          the odometer numbers. Because that's how it is in the
          original dash."
          
          So it rides just above the hub, and the trip sits low on
          the face. Both are drawn BEFORE the needle, which is what
          lets the needle pass over them exactly as it does on the
          real one - draw order is the whole mechanism here. */}
      <g data-testid="neo-odo">
        <rect x={CX_SPEEDO - 58} y={CY - 26} width={116} height={24} rx={2}
          fill="#17150f" stroke="#38342d" strokeWidth="1" />
        <text x={CX_SPEEDO} y={CY - 9} textAnchor="middle" fill="#e8e4da"
          fontSize="16" letterSpacing="2.5"
          fontFamily="Menlo, Consolas, monospace">{odoText}</text>
        <rect x={CX_SPEEDO - 44} y={CY + 84} width={88} height={19} rx={2}
          fill="#17150f" stroke="#38342d" strokeWidth="1" />
        <text x={CX_SPEEDO} y={CY + 98} textAnchor="middle" fill="#cfcabf"
          fontSize="13" letterSpacing="2"
          fontFamily="Menlo, Consolas, monospace"
          data-testid="neo-trip">{tripText}</text>
      </g>
      <Needle cx={CX_SPEEDO} cy={CY} len={R_MAIN - 26} angle={angleFor(mph, MPH_MAX)} />

      {/* Fuel and temperature: ONE unit, not two gauges, with the
          needles pivoting at the outer edges and sweeping inward.
          That is the '88-89 arrangement; '86-87 pivot centrally and
          sweep out, so this is the detail that dates the face. */}
      <g data-testid="neo-fueltemp">
        <circle cx={CX_FT} cy={CY} r={R_FT} fill={FACE}
          stroke={FACE_EDGE} strokeWidth="3" />

        {/* Pivots sit ON the dial's own edge and the needles sweep
            INWARD across the face. That is the '88-89 arrangement;
            '86-87 pivot centrally and sweep out, so this is the
            detail that dates the cluster. The first attempt put the
            pivots 150px either side of centre with a 150 radius,
            which threw both arcs outside the dial entirely. */}
        {(() => {
          const R = R_FT, CX = CX_FT;
          const PIV = R_FT * 0.80;             // how far out each pivot sits
          const LEN = R_FT * 0.72;             // needle, sweeping back inward
          const SPAN = 104;            // degrees of travel
          const f = Math.max(0, Math.min(1, fuel / 100));
          const t = Math.max(0, Math.min(1, ((coolant || 0) - 40) / 80));
          /* Fuel on the left, pivoting at (CX-PIV) and sweeping its
             needle across the face: E low, F high. Temp mirrors it. */
          const fx = CX - PIV, tx = CX + PIV;
          const fFrom = -SPAN / 2, fTo = SPAN / 2;      // relative to pointing right
          return (
            <g>
              <path d={gaugeArcPath(fx, CY, LEN, fFrom, fTo)}
                stroke={TICK} strokeWidth="2" fill="none" opacity="0.45" />
              <path d={gaugeArcPath(fx, CY, LEN, fTo - 18, fTo)}
                stroke="#C2342B" strokeWidth="7" fill="none"
                data-testid="neo-fuel-danger" />
              <Needle cx={fx} cy={CY} len={LEN - 14} w={2.1} tail={0} hub={4}
                angle={fTo - SPAN * f} />

              <path d={gaugeArcPath(tx, CY, LEN, 180 - SPAN / 2, 180 + SPAN / 2)}
                stroke={TICK} strokeWidth="2" fill="none" opacity="0.45" />
              {/* Red at the TOP of the temp arc and the BOTTOM of
                  the fuel arc, per the spec. "Top" here means the end
                  the needle reaches when hot, which is the low-angle
                  end of this sweep - the first version put it at the
                  cold end, which reads as a warning for an engine
                  that has not warmed up. */}
              <path d={gaugeArcPath(tx, CY, LEN, 180 + SPAN / 2 - 18, 180 + SPAN / 2)}
                stroke="#C2342B" strokeWidth="7" fill="none"
                data-testid="neo-temp-danger" />
              <Needle cx={tx} cy={CY} len={LEN - 14} w={2.1} tail={0} hub={4}
                angle={180 + SPAN / 2 - SPAN * t} />

              {/* F and E on the left with the pump, H on the right,
                  as the stock face has them. */}
              {(() => {
                /* Placed at the ends of each needle's actual travel,
                   worked out from the same angles the arcs use,
                   rather than guessed at the dial's corners - which
                   is where they landed first and did not line up
                   with anything. */
                const at = (px, deg, r) => gaugePolar(px, CY, r, deg);
                const fTop = at(fx, fFrom, LEN + 26);
                const fBot = at(fx, fTo, LEN + 26);
                const tTop = at(tx, 180 + SPAN / 2, LEN + 26);
                const tBot = at(tx, 180 - SPAN / 2, LEN + 26);
                const L = (p, ch, key) => (
                  <text key={key} x={p.x} y={p.y + 7} fill={LETTERING} fontSize="20"
                    textAnchor="middle" fontFamily="Helvetica, Arial, sans-serif">{ch}</text>
                );
                return [L(fTop, 'F', 'f'), L(fBot, 'E', 'e'),
                        L(tTop, 'H', 'h'), L(tBot, 'C', 'c')];
              })()}
            </g>
          );
        })()}

        {/* The Prindle's box, dead centre, where the factory put it.
            FRAN is going manual, so the automatic's selector lamps are
            empty space Honda already designed - and the gear goes
            there, laid out the way P R N D4 D3 2 behaved. */}
        <GearNumeral cx={CX_FT} cy={CY - 34} gear={gear} />
        <CarSlot cx={CX_FT} cy={CY + 52} />
      </g>

      <text x={960} y={690} fill={LETTERING} fontSize="14" textAnchor="middle"
        letterSpacing="2" fontFamily="Helvetica, Arial, sans-serif">{clock}</text>

      <g onClick={onOpenSettings} style={{ cursor: 'pointer' }}
        data-testid="neo-settings">
        <circle cx={1864} cy={56} r={22} fill="#201e1b" stroke="#3a3733" />
        <text x={1864} y={63} fill={LETTERING} fontSize="20" textAnchor="middle">⚙</text>
      </g>
    </svg>
   </SelfTestContext.Provider>
  );
}

/*
 * The gear, as a plain numeral.
 *
 * The Prindle stack went in first, laid out the way P R N D4 D3 2
 * behaved, and the owner liked it until he put it beside the real
 * cluster: "the more I think about it, the more it doesn't make
 * sense to have it there."
 *
 * He is right, and the photograph is the argument. His reference is
 * a MANUAL cluster - there is no selector stack on it at all, because
 * there was nothing to select. The Prindle only ever existed on the
 * automatic. Drawing one on a car that is going manual is a callback
 * to a part this car will not have.
 *
 * So: the number, not too big, in the space the automatic's selector
 * would have used.
 */
export const GearNumeral = ({ cx, cy, gear }) => {
  const shown = gear === 0 ? 'N' : gear === -1 ? 'R' : (gear ?? null);
  return (
    <text x={cx} y={cy + 11} textAnchor="middle"
      fill={shown == null ? '#56524c' : NEEDLE}
      fontSize="30" fontWeight="600"
      fontFamily="Helvetica, Arial, sans-serif"
      data-testid="neo-gear">
      {shown == null ? '\u2013' : shown}
    </text>
  );
};

/*
 * The door-ajar outline, and where the car model goes.
 *
 * The stock cluster carries a small car-shaped outline in a box at
 * the bottom of the fuel/temp gauge, lit per door. The owner wants
 * his own model there once it is downloaded: "we obviously don't
 * have the car model yet, so we can't put that there. But when we
 * do, we have the room for it."
 *
 * So the box is drawn and the space is held, empty. It does NOT
 * draw a car: there is no door, hood or trunk signal on this car
 * yet, and an outline sitting there unlit is a claim that the doors
 * are shut and being watched. Same rule as the empty lamp slots.
 */
export const CarSlot = ({ cx, cy, w = 104, h = 52 }) => (
  <g data-testid="neo-car-slot">
    <rect x={cx - w / 2} y={cy - h / 2} width={w} height={h} rx={4}
      fill="none" stroke="#3b3733" strokeWidth="1.4" />
  </g>
);
