import React, { useMemo } from 'react';
import {
  GAUGE_START_ANGLE, GAUGE_END_ANGLE, GAUGE_FACE,
  gaugeArcPath, gaugeBandR, gaugeBandW, gaugeBandStops,
} from '../../cluster/analogGauge';
import { GaugeNotice } from '../../cluster/gaugeNotice';
import { useSelfTest } from '../../cluster/selfTest';

const DEG = Math.PI / 180;
const polar = (cx, cy, r, angleDeg) => ({
  x: cx + r * Math.cos(angleDeg * DEG),
  y: cy + r * Math.sin(angleDeg * DEG),
});

// Gauge face geometry. Matches the PNG bezel: 240 degree sweep from
// the 7:30 position to the 1:30 position.
const CX = 50;
const CY = 50;
const START_ANGLE = 150;
const END_ANGLE = 390;
const SWEEP = END_ANGLE - START_ANGLE;

const R_TICK = 44;        // outer edge of ticks — aligned to PNG bezel
const R_TICK_MAJOR = 38;  // inner edge of major ticks
const R_TICK_MINOR = 41;  // inner edge of minor ticks
const R_NUM = 32;         // number position radius — matches PNG

const MINOR_PER_MAJOR = 4;

/* The rim and the maroon wash, measured off the artwork they replace.
 *
 * Two gradients rather than flat fills. The original rim is a chrome
 * highlight - dark at its inner edge, bright at r=382 - and the band
 * is a low-alpha red whose opacity climbs outward, which is what
 * makes it read as a glow behind the ticks rather than a painted
 * ring. Flat fills for either look like a sticker.
 *
 * The gradient ids carry the gauge's own id. Two gauges are on screen
 * together and SVG gradient ids are global to the document, so a
 * shared id means whichever mounted last silently wins for both. */
const GaugeFace = ({ id }) => {
  const band = `gauge-band-${id}`;
  const rim = `gauge-rim-${id}`;
  return (
    <g>
      <defs>
        {/* Radial, centred on the dial. It was a linearGradient
            running y1="1" to y2="0", which varies the tint by height
            on screen - so on a 240-degree sweep the band read dark at
            the bottom of the dial and bright at the top, rather than
            faint inside and strengthening outward all the way round.

            userSpaceOnUse so the offsets are real radii against the
            rim, not fractions of some bounding box that changes with
            the arc. The first stop is fully transparent: the original
            fades in from the background rather than starting at a
            hard edge, and that fade is what makes it read as a glow
            instead of a painted ring. */}
        <radialGradient
          id={band}
          gradientUnits="userSpaceOnUse"
          cx={CX} cy={CY} r={GAUGE_FACE.rimR}
        >
          {gaugeBandStops().map((s) => (
            <stop
              key={s.offset}
              offset={`${(s.offset * 100).toFixed(2)}%`}
              stopColor={GAUGE_FACE.tint}
              stopOpacity={s.opacity}
            />
          ))}
        </radialGradient>
        <linearGradient id={rim} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0%" stopColor={GAUGE_FACE.rimDark} />
          <stop offset="100%" stopColor={GAUGE_FACE.rimLight} />
        </linearGradient>
      </defs>
      <path
        d={gaugeArcPath(CX, CY, gaugeBandR(), GAUGE_START_ANGLE, GAUGE_END_ANGLE)}
        fill="none" stroke={`url(#${band})`} strokeWidth={gaugeBandW()}
        data-testid={`gauge-band-${id}`}
      />
      <path
        d={gaugeArcPath(CX, CY, GAUGE_FACE.rimR, GAUGE_START_ANGLE, GAUGE_END_ANGLE)}
        fill="none" stroke={`url(#${rim})`} strokeWidth={GAUGE_FACE.rimW}
        strokeLinecap="round"
        data-testid={`gauge-rim-${id}`}
      />
    </g>
  );
};

/* Where the needle points, as one exported formula.
 *
 * The bulb-check sweep drives its needles imperatively and needs the
 * same arithmetic. Copying it there would be two formulas that have
 * to agree - the shape this project has been bitten by repeatedly,
 * most recently the bulb check's own SPEED_RANGE carrying a third
 * copy of a number that was already a setting. */
export function needleAngleFor(value, max) {
  const clamped = Math.min(Math.max(value, 0), max);
  return START_ANGLE + (clamped / max) * SWEEP;
}

function GaugePod({
  value, max, ticks, unit, redlineStart, id, showDigitalValue,
  /* Hidden unless a caller asks for it. Without this default the
   * speedometer drew a VTEC wordmark: it is handed no vtecState, and
   * `undefined !== 'hidden'` is true, so the dim unlit form rendered
   * on a gauge that has nothing to do with the cam. Caught by looking
   * at the rendered cluster, not by any test - the one that was
   * supposed to cover it only checked the indicator was not lit. */
  vtecState = 'hidden',
  vtecColor,
  /* Whether anything is actually feeding this gauge.
   *
   * Defaults true, because every caller that has one passes it and a
   * gauge with no opinion should read normally rather than appear
   * broken. */
  live = true,
  /* A handle on the needle, for callers that animate it themselves.
   *
   * The startup sweep moves this sixty times a second. Through
   * `value` that is two React state updates and a full re-render of
   * the pod per frame - ticks, numerals and all - for the sake of
   * rotating one line, and the stutter lands on the very first thing
   * anybody sees. With the node in hand the caller writes the
   * transform straight onto it and React renders once.
   *
   * Optional, and every other caller passes nothing and is
   * unaffected. */
  needleRef = null,
  /* The warning message printed across the dial's face, or null.
   *
   * Taken as a prop rather than read from settings here, because the
   * pod has no idea which lamps are lit and should not learn: two of
   * these are on screen at once and only one of them carries the
   * message. The cluster decides, the pod draws. */
  notice = null,
}) {
  /* Read with the other hooks, above any early return. While the
     self-test runs, this node's transform belongs to the sweep. */
  const selfTestRunning = useSelfTest();
  const needleAngle = needleAngleFor(value, max);

  // Ticks never move. They were being rebuilt on every render, which
  // at streaming rates meant roughly 50 SVG nodes per gauge recreated
  // and reconciled per frame, purely so the needle could rotate.
  //
  // ticks arrives as an inline array literal from the parent, so its
  // identity changes every render. Keying the memo on the joined
  // string makes it stable by content instead.
  const ticksKey = ticks.join(',');
  const tickValues = useMemo(() => ticksKey.split(',').map(Number), [ticksKey]);

  const { minorTickEls, majorTickEls } = useMemo(() => {
    const majorCount = tickValues.length;
    const majorStep = SWEEP / (majorCount - 1);
    const totalMinor = (majorCount - 1) * MINOR_PER_MAJOR;
    const minorStep = SWEEP / totalMinor;

    const redlineAngle = redlineStart !== undefined
      ? START_ANGLE + (redlineStart / max) * SWEEP
      : END_ANGLE + 1;

    const minors = [];
    for (let i = 0; i <= totalMinor; i += 1) {
      if (i % MINOR_PER_MAJOR === 0) continue;
      const angle = START_ANGLE + i * minorStep;
      const inRedline = angle >= redlineAngle;
      const outer = polar(CX, CY, R_TICK, angle);
      const inner = polar(CX, CY, R_TICK_MINOR, angle);
      minors.push(
        <line
          key={`mi-${i}`}
          x1={outer.x} y1={outer.y}
          x2={inner.x} y2={inner.y}
          stroke={inRedline ? '#dc2626' : 'rgba(255,255,255,0.6)'}
          strokeWidth="0.4"
        />
      );
    }

    const majors = tickValues.map((tickVal, i) => {
      const angle = START_ANGLE + i * majorStep;
      const inRedline = angle >= redlineAngle;
      const outer = polar(CX, CY, R_TICK, angle);
      const inner = polar(CX, CY, R_TICK_MAJOR, angle);
      const numPos = polar(CX, CY, R_NUM, angle);

      const fontSize = String(tickVal).length >= 3 ? '5px' : '6.5px';

      return (
        <g key={`ma-${i}`}>
          <line
            x1={outer.x} y1={outer.y}
            x2={inner.x} y2={inner.y}
            stroke={inRedline ? '#dc2626' : '#f0f0f0'}
            strokeWidth="1.1"
          />
          <text
            x={numPos.x}
            y={numPos.y}
            textAnchor="middle"
            dominantBaseline="central"
            fill={inRedline ? '#dc2626' : '#f0f0f0'}
            style={{
              fontSize,
              fontFamily: "'Orbitron', sans-serif",
              fontWeight: 500,
            }}
          >
            {tickVal}
          </text>
        </g>
      );
    });

    return { minorTickEls: minors, majorTickEls: majors };
  }, [tickValues, max, redlineStart]);

  /* VTEC comes from the ECU now, not from the rev counter.
   *
   * It used to be `rpm >= 3000`, on a K24A2 whose cam changes at
   * 5800. So it lit 2800 rpm early, during ordinary driving, and it
   * lit whether or not an ECU was connected - the cluster announcing
   * a state of the engine it had no way of knowing. The Track
   * cluster stopped doing this in #164; this was the last place it
   * survived.
   *
   * Three states, the same three: lit when the ECU says the cam has
   * changed, dark when it says it has not, and nothing drawn at all
   * when the signal is not arriving. */
  const inVtec = vtecState === 'on';

  return (
    <svg viewBox="0 0 100 100" style={{ width: '100%', height: '100%' }}>

      {/* The gauge face, drawn.
          It was two <image> tags pointing at a 129 KB PNG that was
          byte-identical for both gauges - a chrome rim and a maroon
          wash, with no ticks or numerals in it; those were always
          drawn in SVG over the top.

          Drawing it means the face follows the scale. The artwork
          was painted counting to 8000 with its red zone at 6950, so
          with tach_max_rpm set to anything else the drawn ticks
          moved and the painted face stayed put, disagreeing with
          them. A dial cannot be a photograph and a setting at the
          same time. */}
      {/* Dimmed when nothing is feeding the gauge, and the needle
          above is not drawn at all.
          A needle parked at zero is a reading - it says the engine is
          stopped, which with no ECU attached is not this dash's claim
          to make. A dial with no needle cannot be misread that way,
          and the dim says the gauge knows it has nothing. */}
      <g opacity={live ? 1 : 0.45} data-testid={`${id}-face`}>
        <GaugeFace id={id} />
      </g>

      {/* Minor ticks */}
      {minorTickEls}

      {/* Major ticks + numbers */}
      {majorTickEls}

      {/* Unit label at bottom center */}
      <text
        x={CX}
        y={CY + 25}
        textAnchor="middle"
        fill="rgba(255,255,255,0.35)"
        style={{
          fontSize: '3px',
          fontFamily: "'Orbitron', sans-serif",
          letterSpacing: '0.1em',
        }}
      >
        {unit}
      </text>

      {/* VTEC: a radial-gradient bloom behind the letters.

          It was an feGaussianBlur first, which breaks the no-blur
          rule - a filter forces the element onto its own compositing
          layer and is re-rasterised every frame, and on a Pi driving
          1920x720 that is the cost nobody budgets for.

          The substitute was a stroked copy of the text at
          strokeWidth 1.6 against a 5px font, which the owner
          reported as "some weird thick outline". He was right, and
          the reason is structural rather than a matter of degree: a
          stroke has a hard edge on BOTH sides, which is the one
          thing a glow does not have. Thinning it would have made a
          thinner outline, not a glow.

          A radial gradient has no hard edge anywhere, costs one
          ellipse, and needs no filter. It is what cl-bloom and the
          boot logo already use - the answer was in the project twice
          over while this was being stroked. */}
      {vtecState !== 'hidden' && (
        <g data-testid="vtec-indicator" data-state={vtecState}>
          {inVtec && (
            <>
              <defs>
                <radialGradient id={`vtec-bloom-${id}`}>
                  <stop offset="0%" stopColor={vtecColor} stopOpacity="0.38" />
                  <stop offset="55%" stopColor={vtecColor} stopOpacity="0.14" />
                  <stop offset="100%" stopColor={vtecColor} stopOpacity="0" />
                </radialGradient>
              </defs>
              {/* Wider than it is tall, because the word is. Sized off
                  the text rather than guessed: four letters of a 5px
                  Orbitron at 0.15em tracking run about 16 units. */}
              <ellipse
                cx={CX} cy={CY - 8} rx="11" ry="4.5"
                fill={`url(#vtec-bloom-${id})`}
                data-testid="vtec-bloom"
              />
            </>
          )}
          <text
            x={CX} y={CY - 8} textAnchor="middle" dominantBaseline="central"
            fill={inVtec ? vtecColor : 'rgba(255,255,255,0.12)'}
            style={{ fontSize: '5px', fontFamily: "'Orbitron', sans-serif",
              fontWeight: 700, letterSpacing: '0.15em' }}
          >
            VTEC
          </text>
        </g>
      )}

      {/* Digital value readout — inside gauge face */}
      {showDigitalValue && (
        <text
          x={CX}
          y={CY + 14}
          textAnchor="middle"
          dominantBaseline="central"
          fill="rgba(255,255,255,0.9)"
          style={{
            /* Smaller than the numerals around the dial, which are
               6.5px for a single digit. It was 8px - BIGGER than the
               scale it sits inside, so the readout was competing with
               the thing it annotates. 5px is the size the dial
               already uses for its three-digit numerals, so it is a
               size this cluster has rather than a new one. */
            fontSize: '5px',
            fontFamily: "'Orbitron', sans-serif",
            fontWeight: 500,
            letterSpacing: '1px',
          }}
          data-testid={`${id}-digital-readout`}
        >
          {live ? Math.round(value) : '- - - -'}
        </text>
      )}

      {/* Needle — uses CSS transform: rotate() for smooth animation.
          The 100ms transition is deliberate: Hondata cycles its packets
          at 100Hz across ten IDs, so rpm lands roughly every 70ms and
          the transition interpolates between arrivals. */}
      {live && (
      <line
        x1={CX - 5} y1={CY}
        x2={CX + 40} y2={CY}
        stroke="#f0f0f0"
        strokeWidth="1.3"
        strokeLinecap="round"
        style={selfTestRunning ? {
          /* DURING THE SELF-TEST THE SWEEP OWNS THIS NODE.
           
             React is left out of transform and transition entirely,
             because otherwise the two of them write the same
             property and race. The sweep writes transform from a
             requestAnimationFrame loop; React writes it from props
             on every rpm tick, which on this cluster arrives about
             every 70ms. On a fast machine the frame loop wins by
             volume and the sweep looks smooth. On a loaded Pi the
             frame loop is starved, React's writes dominate, and the
             needle jumps between live readings instead of sweeping -
             then arrives at the handoff wherever React last put it,
             which is the snap the owner has been seeing.
           
             transformOrigin stays: it is not animated and the sweep
             needs it to pivot about the right point. */
          transformOrigin: `${CX}px ${CY}px`,
          willChange: 'transform',
        } : {
          transformOrigin: `${CX}px ${CY}px`,
          transform: `rotate(${needleAngle}deg)`,
          transition: 'transform 100ms ease-out',
          willChange: 'transform',
        }}
        ref={needleRef}
        /* The angle React means the needle to be at, published so the
           startup self-test can ease into it rather than letting go.
           The sweep drives this node imperatively; handing back by
           clearing the inline transform leaves the needle with none
           at all, because React's virtual value has not changed and
           so it never re-applies one. The needle sat at zero until
           the next rpm tick snapped it across the dial. */
        data-angle={needleAngle}
        data-testid={`${id}-needle`}
      />
      )}

      {/* Center hub cap */}
      <circle cx={CX} cy={CY} r={3.5} fill="#333" stroke="#555" strokeWidth="0.4" />

      {/* Last, so it fades what is under it.
          Order is the mechanism here, not an accident of where the
          line sits: the needle and hub are already drawn, so the fade
          falls over their inner portion and the needle emerges from
          it past r=28 with the scale untouched beyond that. Move this
          above the needle and the needle paints over the message. */}
      <GaugeNotice notice={notice} cx={CX} cy={CY} idSuffix={id} />
    </svg>
  );
}

/* The file's own `Retro89Cluster` component was removed here.
 *
 * It rendered a whole tachometer-and-speedometer cluster and nothing
 * imported it: not Dashboard, which takes GaugePod alone, not the
 * registry, and not any lazy import. It had already rotted quietly -
 * it was still passing the fabricated `vtecRange` prop that the ECU
 * signal replaced, so it would have thrown nothing and drawn a
 * permanently dark VTEC had anything ever mounted it.
 *
 * Dead code that still compiles is the worst kind: it reads as a
 * second opinion about how the cluster should be built. */

export { GaugePod };
