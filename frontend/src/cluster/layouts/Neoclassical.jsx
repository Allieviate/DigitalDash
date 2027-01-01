import React from 'react';
import { PX_PER_IN_89, DIAL_SCALE_89, px89 } from '../theme';
import { Retro89Telltales } from './Retro89Telltales';
import { useVehicleData } from '../../contexts/VehicleDataContext';
import { useSettingsSelector } from '../../contexts/SettingsContext';
import { useShiftPoints } from '../useShiftPoints';
import { speedoScale } from '../speedoScale';
import { useUnit } from '../../lib/useUnit';
import { gaugePolar, gaugeArcPath } from '../analogGauge';
import { IsoSymbol } from '../chrome';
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
/* The 55 is its own colour on the real face - a brighter yellow than
   the ring it sits on, because it is not part of that scale. It is
   the old federal speed limit, which Honda marked so it could be
   found without reading the numerals around it. */
const SPEED_55 = '#FFCC33';
/* The tenths drum is an AGED WHITE, not orange.
 
   Owner, looking at the panel: "that orange box inside of the
   odometer and trip is actually ... an old white colour ... a little
   bit darker, more of an older white than what we have on the gauge
   currently."
 
   Sampling his photograph settles it: the lit face of that drum
   reads about #ABA291, a warm cream rather than a colour.
   Photographs underexpose, so this sits between that reading and the
   face's own white (#e8e4da), and deliberately below it - the drum
   is older plastic behind a window, not fresh lettering.
 
   The orange was a guess with a comment asserting the factory used
   one, which is the kind of sentence that stops anyone checking. */
const ODO_TENTH = '#d2c9b4';

/* SIXTEEN numerals on the speedometer, not eight.
 
   The owner, reading his own cluster: "this speedometer, unlike the
   other ones, goes in increments of 10 ... 10, smaller tick
   representing 15, then 20, smaller tick, 30".
 
   speedoScale caps a dial at nine intervals, and that cap is RIGHT
   for the pod it was written for - the Default Layout draws its
   numerals in 56px and they collide past nine. This dial is 620px
   across and the real part numbers it every 10, so the cap is the
   other layout's constraint leaking into this one.
 
   Passing the ceiling in, rather than hardcoding step 10 here, keeps
   the snapping that stops a km/h dial counting 0, 18.6, 37.1. At this
   ceiling km/h lands on 20s to a top of 260 - 2.5 over the true
   257.5, where the nine-interval dial overshot by 12.5. The finer
   ceiling made the metric dial more accurate, not less. */
const NEO_DIAL_INTERVALS = 16;

const TACH_BAND = '#E06A2B';  // orange, not red - the stock tach band is orange
const TICK = '#d8d4cd';
const LETTERING = '#b8b2a8';

/* Dial geometry, measured off the real cluster with a tape measure.
   
   This replaces two earlier attempts. The first look drew the dials
   far too large; the correction drew them too small, and he caught
   that too: "if you look at the size of the gauges versus the actual
   size of the back panel of the original dash, they're actually
   fairly big." A third pass measured his photograph, which was closer
   but still a photograph.
   
   These are the parts themselves, 2026-12-30:
   
     housing            14.5 x 4.5 in
     speedometer         4.25 in across
     tachometer          3.75
     fuel / temp         3.75   (the same as the tach, not smaller)
     centre spacing      4.25   (identical both sides, so one number)
     needle hub          0.5 in diameter
     needle              2 in, hub centre to tip
     needle width        3/16 in at the base
     odometer box        1.25 x 0.25 in
     trip box            the same
   
   WIDTH IS THE CONSTRAINT, and this corrects what this file used to
   say. The earlier note had it as height, reasoning from the
   photograph's 2.15:1 face. The real housing is 14.5 x 4.5, which is
   3.22:1, and the three dials plus their outer radii span 12.25 x
   4.25 in - 2.88:1 against this canvas's 2.66:1. So the width runs
   out first:
   
     fit the width   11.539 / 12.25  = 0.942
     fit the height    4.339 / 4.25  = 1.021
   
   The canvas's 1920 x 720 is the panel's visible glass, 293.10 x
   110.20 mm, so 1 inch is 166.4 px at life size. Scaled to 0.92
   rather than the 0.942 that would fit exactly, which leaves 22px of
   margin a side instead of none: 153.08 px per inch.
   
   At that scale the cluster is close to life size on the panel,
   which is what he found holding the parts up to the screen - "when
   I put the gauge up to the screen, it's approximately the same
   size." */
export const PX_PER_IN = PX_PER_IN_89;

/* THE ONE COMPROMISE IN THE LAYOUT, named rather than baked in.
 
   At full measured size the dials run y 35..685 of 720, leaving 35px
   above the speedometer. The telltale row needs about 44 to read at
   arm's length, and that row is not optional - it is twelve of the
   cluster's instruments. So something had to give, and the owner
   chose: "it can shrink the gauges just a bit."
 
   0.954 is the smallest shrink that buys a usable band. It costs
   under five percent of each dial and yields 76px above them. Every
   figure below is still the MEASURED one - the inches read off the
   parts - with this single factor applied, so the measurements stay
   legible and the compromise stays one number. Put it back to 1.0
   and you have the dials he measured and no room for the row. */
export const DIAL_SCALE = DIAL_SCALE_89;
const px = px89;

export const R_MAIN = px(4.25 / 2);   // speedometer, 4.25 in across
export const R_TACH = px(3.75 / 2);   // tachometer,  3.75
export const R_FT = R_TACH;           // fuel / temp, measured equal to the tach
const R_SIDE = R_TACH;
export const DIAL_GAP = px(4.25);     // between centres, both sides

/* The dials sit below the band, centred in what is left rather than
   on the canvas, so the air under them matches the air under the
   row. */
export const TELLTALE_BAND_H = 720 - 2 * R_MAIN - 24;
export const CY = TELLTALE_BAND_H + R_MAIN;
const CX_SPEEDO = 960;
const CX_TACH = CX_SPEEDO - DIAL_GAP;
const CX_FT = CX_SPEEDO + DIAL_GAP;

/* The needle, and the one place a measurement had to be read rather
   than taken literally. Two inches on a 2.125 in radius dial reaches
   94% of the way out - but the same two inches on the 1.875 in tach
   would hang over its edge, so the 2 in is the speedometer's needle
   and the others follow the ratio rather than the absolute. */
/* "The tip of the needle touches the tick."
   
   So the length is the dial's own tick geometry rather than a
   fraction of the radius. The Dial draws its major ticks from r - 6
   inward to r - 20, so the needle runs to r - 20 and meets them.
   
   This replaces NEEDLE_REACH = 0.94, which landed at 305.5 against
   this rule's 305 - right by coincidence on the speedometer at this
   radius, and a coincidence that would not survive either number
   changing. A rule that happens to agree is not the rule. */
/* THE WHOLE SCALE SITS INSIDE THE SECOND RING. "Everything is
   within that second ring", and the ticks were the one thing that
   was not: they ran from r - 6 to r - 20 against a ring at
   r - RING_INSET, so they STRADDLED it - starting outside and
   ending inside. Measured 21px past it on both the tach and the
   speedometer.
 
   Derived from RING_INSET rather than written as numbers, so the
   scale follows the ring if the ring is ever re-measured. The
   needle follows too: needleLen reads TICK_INNER, so "the tip of
   the needle touches the tick" survives the move without being
   restated. That is the whole value of having expressed it as a
   rule instead of a length. */
/* The second ring's inset, declared HERE rather than beside the
   component that draws it, because the tick geometry below derives
   from it. Left where it was, this file compiled clean and rendered
   a blank page - the constant was in its temporal dead zone at
   module load. Fourth time this week a build has passed and the app
   has not. */
export const RING_INSET = px(3 / 16);

const TICK_GAP = 4;                               // air inside the ring
const TICK_OUTER = RING_INSET + TICK_GAP;
/* MEASURED off the owner's photograph of an intact cluster, scaled
   against the tachometer's known 3 3/4in face.
 
     major tick   0.17in   was 14px, which is 0.096in - barely half
     minor tick   0.11in   was 7px, 0.048in - well under half
     numerals     0.23in cap height, against a fontSize of 19
 
   The whole scale was drawn small and thin. On the real face the
   numerals are chunky and fill the dial; the first build had them
   at under half their size, which is the single biggest reason the
   '89 read as a drawing of a cluster rather than as one. */
const TICK_LEN_MAJOR = px(0.17);
const TICK_LEN_MINOR = px(0.11);
/* Cap height is about 0.7 of the em, so a 0.23in cap wants an em
   near 0.33in. Stated as the measurement it comes from rather than
   as the pixel figure it works out to. */
const NUMERAL_SIZE = px(0.23 / 0.7);
const TICK_INNER = TICK_OUTER + TICK_LEN_MAJOR;
const NUMERAL_INSET = TICK_INNER + TICK_LEN_MAJOR;
/* Exported so the tests read THIS number rather than recomputing it.
   A test that recomputes a formula in its own local variables passes
   against code the formula no longer matches - it happened tonight to
   the telltale clearance check, which passed against a row pushed
   90px into the dials, and again to the first version of the numeral
   fit below. */
export const MARKER_55_RATIO = 0.78;

const needleLen = (r) => r - TICK_INNER;
export const HUB_R = px(0.5 / 2);

/* Both readout boxes, 1.25 x 0.25 in. */
export const BOX_W = px(1.25);
export const BOX_H = px(0.25);
/* The trip is NOT the odometer's box reused.
   Owner, measuring: "the trip box is smaller than the odometer box,
   and the width of that is an inch and 2/16." */
export const TRIP_W = px(1.125);
export const ODO_Y = CY - HUB_R - BOX_H - 12;
/* The shaft's width, and the one measurement that did not survive
   being rendered.
   
   3/16 in is 29px here, and on screen that is a slab - it covers the
   hub completely and reads as a pointer off a pressure gauge rather
   than a car. Shown 1/16, 1/8 and 3/16 side by side on the same
   dial, he picked between the first two: "3/16 is technically right,
   but 29 pixels is way too big... the closest one, at least size
   accuracy, is 1/16, but that is still too skinny." Settled at 15px.
   
   That is 3/32 in, which is exactly half of what the tape said. A
   factor of two is a suspicious kind of wrong - the sort of thing a
   half-scale ruler marking or a radius-for-diameter reading
   produces - so the number to re-check one day is this one, not the
   rendering. Left as the pixel figure he judged by eye rather than
   dressed up as a fraction nobody measured. */
const NEEDLE_BASE_W = 12.5;

/* Where the two scale labels sit. The Dial component draws MPH
   itself at cy + r - 56; km/h goes below the trip box. Named so the
   collision test can compare them rather than re-deriving both. */
/* The unit labels sit BETWEEN the hub and the trip box, stacked -
   "we need to move the unit of measurements, kilometer and miles
   per hour, above the trip." They were split apart: MPH at the
   bottom of the dial where Dial draws every label, km/h below the
   trip box. On the real face they are one block, together. */
export const UNIT_LABEL_Y = 78;
export const UNIT_LABEL_GAP = 19;
export const TRIP_Y = UNIT_LABEL_Y + UNIT_LABEL_GAP + 14;
export const KPH_LABEL_Y = CY + UNIT_LABEL_Y + UNIT_LABEL_GAP;
export const MPH_LABEL_Y = CY + R_MAIN - 56;         // as Dial draws it

/* The fuel and temperature needles.
 
   They were left on the Needle component's old defaults - a 2.1px
   shaft on a 4px hub - while the main dials got the measured ones,
   so they read as hairlines on pinheads beside them: "their bevels
   are very small."
 
   Scaled to their own dial rather than given the mains' numbers.
   These needles are 0.72 of a 287px radius against the speedo's 305,
   so about two thirds the length, and a needle's parts scale with
   the needle. No measurement for them yet - he has offered to take
   the fuel gauge's spacing - so this is proportion, and it is
   labelled as such. */
const FT_SHAFT_W = Math.round(NEEDLE_BASE_W * 0.68 * 10) / 10;
const FT_HUB = Math.round(HUB_R * 0.62);
/* NO TAIL on the fuel and temperature needles. These pivot at the
   rim and sweep inward, so a tail behind the hub has nowhere to go
   but at the edge of the dial - measured, it reached 241 from the
   dial's centre against a second ring at 247, which is what "it's
   basically almost touching the circle" was describing. The arcs
   themselves only reach 142. The speedometer and tachometer needles
   pivot centrally and keep theirs. */
const FT_TAIL = 0;

/* The fuel door arrow: which side the filler is on.
 *
 * The stock '89 face does NOT have this - the owner pointed that
 * out himself and then asked for it anyway: "this doesn't show
 * which direction the gas tank is in, but it is on the driver's
 * side." "No, let's show the fuel door arrow."
 *
 * So this is one of the few places the cluster deliberately departs
 * from stock, and it earns it: the arrow is the single most useful
 * thing a fuel gauge can tell a driver who is not the owner.
 *
 * It points LEFT because FRAN's filler is on the driver's side and
 * FRAN is left-hand drive. That is a fact about this car, not a
 * convention, which is why it is stated here rather than assumed -
 * a right-hand-drive car or a different tank would flip it.
 */
const FUEL_DOOR_SIDE = -1;              // -1 points left, +1 right

export const FuelDoorArrow = ({ x, y }) => {
  const d = FUEL_DOOR_SIDE;
  const tip = x + d * 24, back = x + d * 15;
  return (
    <polygon data-testid="neo-fuel-door-arrow"
      points={`${tip},${y} ${back},${y - 6} ${back},${y + 6}`}
      fill={LETTERING} opacity="0.85" />
  );
};

/* MEASURED, and not symmetric.
 
   Owner, with a tape across the real speedometer: 2.5in between the
   closest points of the 0 and 130 ticks, and "the zero sits higher
   than the 130" by about a quarter inch.
 
   The chord gives the sweep outright - two points on a 1.74in circle
   2.5in apart subtend 92 degrees, so the scale covers the other 268.
   The quarter inch gives the tilt: 5.7 degrees of rotation drops the
   130 end by exactly that much.
 
   Three readings agree, which none of the earlier ones did. The
   photograph puts the 0 tick at 143 degrees and the 130 at 408, a
   265 degree sweep tilted 7 - within its perspective error of both.
   The 240 here before was not measured at all, and an earlier
   attempt to read the sweep off "half an inch above the bottom of
   the dial" implied 296, which the chord rules out.
 
   The tilt is the cluster's, not the speedometer's: the tachometer
   in the same photograph is rotated the same way by about 5. Its
   sweep reads slightly tighter there, near 249, but that is the
   dial furthest from the lens and it has not been measured with a
   tape, so it shares these until it is. */
const SWEEP_SPAN = 268;

/* THE TILT IS THE SPEEDOMETER'S ALONE.
 
   Owner: "that rotation we did on the speedometer was only for the
   speedometer, not for the tachometer. The tachometer needs to
   rotate back to where the four is centre."
 
   I had applied it to every dial, on the strength of reading his
   photograph: the tach looked rotated the same way by about five
   degrees, and the file said so in a comment. It is not. That was
   a measurement taken off the dial furthest from the lens, in a
   picture shot at an angle, and it agreed with what I already
   believed - which is the whole reason it was convincing.
 
   The tach is symmetric, and the test of that is a plain one: 4 of
   8 sits at the crown. Anything else and the dial is tipped. */
const SWEEP_TILT_SPEEDO = 5.7;
const SWEEP_TILT_NONE = 0;
const sweepStart = (tilt) => 90 + (360 - SWEEP_SPAN) / 2 + tilt;
const SWEEP_START = sweepStart(SWEEP_TILT_NONE);
const SWEEP_END = SWEEP_START + SWEEP_SPAN;

const polar = (cx, cy, r, deg) => gaugePolar(cx, cy, r, deg);
export const angleFor = (v, max, tilt = SWEEP_TILT_NONE) => sweepStart(tilt) + SWEEP_SPAN
  * Math.max(0, Math.min(1, (v || 0) / max));

/* The needle: a boxy shaft with a trapezoid tip.
   
   Third shape. It was a <line> with strokeWidth 2.4 until the real
   width arrived - 3/16 in, 29px here - and then a blade tapering the
   whole way from hub to point. Both wrong, and the second one
   plausibly so, which is why it took describing the part to catch:
   
     "it's more rectangular, so it looks almost like our normal
      needle that we have, but it's more boxy. And then towards the
      end of it, that's pointing towards the number, it has like a
      soft triangle... where the tip is kind of flat."
   
   and, on being told the second version tapered:
   
     "it does come to almost like a triangular taper. It's like a
      trapezoid tip almost, where the base of it is wide, but the top
      of it is narrower. But boxed off."
   
   So there IS a taper, and it is confined to the tip. The shaft runs
   parallel-sided at the measured 3/16 for most of the length, then
   the last stretch narrows from both sides and stops flat rather
   than at a point - a trapezoid, not a triangle.
   
       hub |======================\____/  flat tip
           '-------- shaft ------' '--' the trapezoid
   
   A continuous taper gets all three wrong at once: too thin at the
   hub, too wide through the middle, too sharp at the end. The
   measured 3/16 is the shaft's width, not a base that narrows from
   the moment it leaves the hub. */
/* The trapezoid is confined to the tip - "that's for the tip, not
   the whole entire needle." He placed it against the face: with the
   needle on 40, the chamfer's edge sits out by the numeral. The
   numerals ride at r - 34, so the shoulder is just inside them and
   the boxy shaft runs almost the whole way. */
const NEEDLE_SHOULDER_AT = 0.90;   // of the length: where the parallel sides stop
const NEEDLE_TIP_W = 0.30;

/* The needle's shadow offset. Down and to the right, matching the
   bevel's light source up and to the left. Small - 2px at this
   scale is about 1/80in on the real part, which is the sort of lift
   a needle actually sits at above the face. */
/* A LAMP ABOVE THE DIAL THAT IS NEVER DRAWN.
 
   The shadow was a fixed offset, down and a little right, which is
   what a sticker's shadow does. A real needle is lit from somewhere,
   and as it sweeps, its shadow swings round to the far side of the
   light. The owner, on the old one: "sometimes it's like a soft
   shadow, but I mean, it works, I guess" - and then, on the idea of
   a light: "is it to where there's technically no light showing,
   but as the needle moves it kind of simulates it?"
 
   That is exactly what this is. Nothing bright is drawn anywhere.
   The only evidence of the lamp is that the shadow is not always in
   the same place.
 
   Put a lamp well above the dial's centre, out of the plane. A point
   on the needle at (r, angle) is displaced from the lamp by
   (r*cos, r*sin + LIGHT_H), and its shadow falls that way. With
   LIGHT_H large compared with the needle, the offset is mostly
   downward with a sideways splay that follows the sweep: straight
   down at the crown, down-and-left on the left of the dial, down-
   and-right on the right.
 
   Taken at the needle's midpoint rather than per-point, because one
   offset for the whole polygon keeps this to two multiplies on a
   thing that redraws 60 times a second.
 
   "Just make sure it's subtle and not too noticeable" - so the drop
   is the 3px it already was. What changes is the direction, not the
   weight. */
const NEEDLE_LIGHT_H = 2.4;         // of the needle's length, above the hub
/* The lamp is not dead overhead. The bevel on the blade is lit from
   the upper LEFT, and has been since it was measured, so a lamp
   straight above would throw the shadow straight down at the crown
   and the needle would read as lit from two directions at once.
   Offset left by slightly MORE than half the needle - far enough
   that the lamp is outside the needle's own reach. At a third, a
   needle pointing hard left put its own midpoint left of the lamp
   and the shadow leaned back the other way: invisible at a quarter
   of a pixel, but it means the light is on the wrong side of the
   needle, and the rule is that the bevel and the shadow agree about
   where the light is. Past half, they always do. */
const NEEDLE_LIGHT_X = -0.55;       // of the needle's length, left of the hub
const NEEDLE_SHADOW_DROP = 3.4;     // px, the same softness as before

export const needleShadowOffset = (len, angleDeg) => {
  const a = (angleDeg * Math.PI) / 180;
  const h = NEEDLE_LIGHT_H * len;
  const mx = Math.cos(a) * (len / 2) - NEEDLE_LIGHT_X * len;
  const my = Math.sin(a) * (len / 2) + h;
  const d = Math.hypot(mx, my) || 1;
  return { dx: (mx / d) * NEEDLE_SHADOW_DROP, dy: (my / d) * NEEDLE_SHADOW_DROP };
};

/* The tail is measured too: "the base of the needle goes through
   the center and comes out 1/16 past the center circle." So it is
   not a stub of its own length - it reaches the hub's outer edge
   and then a sixteenth of an inch beyond it, which is 10px here.
   Tied to HUB_R so the two cannot drift apart. */
const NEEDLE_TAIL = HUB_R + Math.round((1 / 16) * PX_PER_IN);   // 38 + 10

const Needle = ({ cx, cy, len, angle, shaftW = NEEDLE_BASE_W, tail = NEEDLE_TAIL, hub = HUB_R }) => {
  const shadow = needleShadowOffset(len, angle);
  const rad = (angle * Math.PI) / 180;
  /* Perpendicular to the needle, to give it width. */
  const ux = -Math.sin(rad);
  const uy = Math.cos(rad);
  const at = (d, w) => {
    const q = polar(cx, cy, d, angle);
    return [`${q.x + ux * w},${q.y + uy * w}`, `${q.x - ux * w},${q.y - uy * w}`];
  };
  const halfShaft = shaftW / 2;
  const halfTip = (shaftW * NEEDLE_TIP_W) / 2;
  /* The counterweight is a FLAT RECTANGLE at the shaft's own width.
   
     It used to narrow to 62%, which read as a second taper at the
     blunt end: "the end of the needle that isn't touching any
     numbers looks like it's tapering. It's supposed to be just flat
     rectangle, and you did a perfect job of that on the fuel gauge."
   
     The fuel gauge got it right by accident - those needles pass
     tail={0}, so they have no counterweight to taper. */
  const [tailA, tailB] = at(-tail, halfShaft);
  const [rootA, rootB] = at(hub * 0.15, halfShaft);
  const [shoA, shoB] = at(len * NEEDLE_SHOULDER_AT, halfShaft);
  const [tipA, tipB] = at(len, halfTip);
  /* The bevel runs the shaft's length and stops where the trapezoid
     starts - a ridge on a blade does not continue onto the chamfer. */
  const bevelBack = polar(cx, cy, -tail * 0.72, angle);
  const bevelTip = polar(cx, cy, len * NEEDLE_SHOULDER_AT, angle);
  return (
    <g style={{ transition: 'all 120ms ease-out' }}>
      {/* Hub first, needle over it - "it sits on top of it. That's
          why", answering why the tail shows past the cap at all.
          Drawn the other way round the cap covers the tail and the
          1/16 measurement means nothing. */}
      <circle cx={cx} cy={cy} r={hub} fill="#45413c" stroke="#5e5a53" strokeWidth="1.2" />
      <circle cx={cx} cy={cy} r={hub * 0.42} fill="#35312c" />
      {/* THE SHADOW, and it is a second polygon rather than an SVG
          filter.
        
          "Could you add a shadow to the needles? It looks like
           there's nothing on the white ones." The face is black,
          grey and white throughout, so a white needle crossing a
          grey arc has nothing to separate it.
        
          A feDropShadow would be fewer lines and the wrong choice
          here. These needles rotate continuously, and a filter
          re-rasterises its subject every frame - on the Pi that is
          paid sixty times a second, for every needle, forever. An
          offset copy is one more polygon in a tree that already
          holds hundreds, and its cost does not depend on how fast
          the needle moves.
        
          Offset down and right, away from a light source up and to
          the left, which is where the bevel below already puts it.
          The two have to agree or the needle reads as lit from two
          directions at once. */}
      <polygon
        points={[tailA, rootA, shoA, tipA, tipB, shoB, rootB, tailB].join(' ')}
        fill="#15130f" opacity="0.55"
        transform={`translate(${shadow.dx.toFixed(2)} ${shadow.dy.toFixed(2)})`}
      />
      <polygon
        points={[tailA, rootA, shoA, tipA, tipB, shoB, rootB, tailB].join(' ')}
        fill={NEEDLE}
      />
      {/* The bevel. The real needle is not a flat plate - it has a
          raised ridge down its spine, which catches the light as two
          faint lines rather than one: "it's like a soft triangle
          shape with a line down the center, or technically it's two
          lines down the center. It's like a bevel almost."
       
          So: one lighter line just off centre and one darker just
          the other side, both at low opacity. Two thin strokes
          rather than a gradient, because a gradient on a rotating
          element re-renders its paint server every frame and this
          needle is already driven imperatively 60 times a second. */}
      <line x1={bevelBack.x} y1={bevelBack.y} x2={bevelTip.x} y2={bevelTip.y}
        stroke="#ffffff" strokeWidth={Math.max(1, shaftW * 0.15)}
        strokeLinecap="butt" opacity="0.65"
        transform={`translate(${ux * shaftW * 0.2} ${uy * shaftW * 0.2})`} />
      <line x1={bevelBack.x} y1={bevelBack.y} x2={bevelTip.x} y2={bevelTip.y}
        stroke="#7d7468" strokeWidth={Math.max(1, shaftW * 0.15)}
        strokeLinecap="butt" opacity="0.75"
        transform={`translate(${-ux * shaftW * 0.2} ${-uy * shaftW * 0.2})`} />
      {/* NOTHING GOES OVER THE NEEDLE.
       
          There was a small cap here, drawn after the polygon, on the
          reasoning that it made the needle read as turning on
          something rather than crossing it. The real part is the
          other way round and he said so plainly: "the needle sits on
          top of the bevel, nothing sits on top of the needle."
       
          Which is how a real instrument is built - the needle is the
          last thing fitted, pressed onto the spindle, so there is
          nothing above it to cast a shadow on it. */}
    </g>
  );
};

/* A dial face: ticks, numerals and an optional coloured band. */
/* How big a numeral can be on a dial with `count` gaps in it.
 
   The 0.23in cap height was measured off the TACHOMETER, scaled
   against its known 3 3/4in face. Applying it to the speedometer put
   48px numerals in 60px of arc, and 70-80-90 ran together at the
   crown.
 
   That is not a drawing error to nudge: the real part cannot have
   equal numerals on both dials either. The speedo sweeps the same
   240 degrees as the tach and fits SIXTEEN numerals in it where the
   tach fits eight, so each one gets half the room. Its numerals are
   necessarily smaller, and the honest size is the one its own
   geometry allows rather than the one measured off its neighbour.
 
   Three digits is the widest numeral any of these dials carries, and
   0.56em is about the digit advance in this family. The 0.85 keeps a
   gap rather than letting 130 and 140 touch at their corners. */
/* How far a numeral's own box reaches along the radius at `deg`.
 
   The numerals are NOT rotated to follow the dial, so what a numeral
   presents to its tick depends on where it sits. At the crown the
   radius runs through its cap height, about 10px. At the dial's side
   the radius runs through its WIDTH, and "160" is 25px wide.
 
   Measuring the gap with cap height alone said every numeral had
   14px of air. The owner, looking at the screen: "160 to about 120
   are touching their ticks". He was right and the arithmetic was
   wrong - it had measured the one numeral on the dial whose width
   does not matter.
 
   This is the support function of an axis-aligned box along a
   direction: |cos|*halfWidth + |sin|*halfHeight. */
export const radialReach = (text, size, deg) => {
  const a = (deg * Math.PI) / 180;
  const halfW = (0.56 * size * String(text).length) / 2;
  const halfH = (size * 0.7) / 2;
  return Math.abs(Math.cos(a)) * halfW + Math.abs(Math.sin(a)) * halfH;
};

/* Clear air between a tick's inner end and the nearest ink of the
   numeral it belongs to. The same for every numeral on every dial,
   which is the point: it is a constant gap, not a constant radius. */
const NUMERAL_TICK_GAP = 5;

/* An EIGHTH of an inch thick, measured on the tach and the speedo.
 
   They were 2.6px, which is 0.017in - fourteen times too thin. The
   photograph shows chunky white bars and these were hairlines.
 
   CORRECTED from an eighth, which was said once and withdrawn on
   sight: "the ticks are way too big ... I meant an eighth. Sorry,
   not an eighth - a sixteenth."
 
   A sixteenth is what the combined gauge's arc ticks were measured
   at too, so the whole cluster marks at one weight. The reasoning
   that talked me into an eighth - bigger dial, heavier mark - was a
   story invented to explain a number, and it then read back as
   corroboration for it. The minors keep the 0.45 ratio of the
   arcs. */
const DIAL_TICK_THICK = px(1 / 16);
const DIAL_TICK_THIN = Math.max(2, Math.round(DIAL_TICK_THICK * 0.45));

/* The km/h ring's tick is a SQUARE, not a line.
 
   From the owner's photograph: every metric numeral has a small
   square beside it, radially outboard - ".20 .40 .60" down the left
   of the dial, "160. 180. 200." up the right, and the dots sitting
   above "100" and "120" across the crown.
 
   It reads as decoration and is not: an inner ring has no room for
   a tick line, so the square IS the scale mark and the numeral hangs
   inboard of it. Without them the ring gives no position at all -
   just numbers floating on the face - which is the furniture version
   of a gauge reading a default. */
export const KPH_DOT = 4;
const KPH_DOT_GAP = 3;

export const KphDot = ({ cx, cy, deg, text, size, ringR }) => {
  const r = ringR + radialReach(text, size, deg) + KPH_DOT_GAP + KPH_DOT / 2;
  const a = (deg * Math.PI) / 180;
  return (
    <rect x={cx + Math.cos(a) * r - KPH_DOT / 2}
      y={cy + Math.sin(a) * r - KPH_DOT / 2}
      width={KPH_DOT} height={KPH_DOT} fill={KPH_SCALE}
      data-testid="neo-kph-dot" />
  );
};

export const numeralSizeFor = (r, count, measured) => {
  const slot = (r - NUMERAL_INSET) * ((SWEEP_END - SWEEP_START) * Math.PI / 180) / count;
  return Math.min(measured, Math.floor((slot * 0.85) / (0.56 * 3)));
};

/* ---------------------------------------------------------------
   The odometer and trip drums.

   Mechanical wheels, not a text field. On the real cluster each
   wheel only turns when the one to its right passes nine, so most
   of the time the display is still and a single digit is caught
   halfway between two numbers. Drawing it as text loses exactly the
   thing that makes an odometer look like an odometer.

   The rule, for the wheel showing 10^k miles:

     u      = value / 10^k
     digit  = floor(u) mod 10
     roll   = u's fraction is past 0.9 ? (frac - 0.9) * 10 : 0

   so a wheel sits still through nine tenths of the wheel below it
   and then turns over in the last tenth - the carry, which is the
   whole behaviour. The tenths wheel is the exception: it is geared
   to the cable and turns continuously, so its roll is just its
   fraction.

   Nothing here animates on a timer. The roll is a function of the
   value, so the drums move exactly as fast as the car does, and a
   parked car's drums are as still as a parked car's wheels.
   --------------------------------------------------------------- */

/* How far past a wheel's own digit the one below has to get before
   it starts to carry. Nine tenths: real wheels are geared so the
   turn happens in the last tenth of the neighbour's rotation. */
const DRUM_CARRY = 0.9;

export const drumState = (value, k, continuous = false) => {
  if (!Number.isFinite(value)) return { digit: null, roll: 0 };
  /* Nudged before flooring, because binary floating point does not
     hold tenths. 73578.4 * 10 is 735783.9999999999, so a bare floor
     reads the tenths wheel as 3 when the odometer says 4 - and it
     would have done that for most tenths, on the one digit that
     changes fastest and is therefore most watched. */
  const u = value / Math.pow(10, k);
  const whole = Math.floor(u + 1e-9);
  const frac = Math.min(1, Math.max(0, u - whole));
  const roll = continuous
    ? frac
    : (frac >= DRUM_CARRY ? (frac - DRUM_CARRY) / (1 - DRUM_CARRY) : 0);
  return { digit: ((whole % 10) + 10) % 10, roll };
};

/* One wheel: the digit, and the next one coming up beneath it,
   both sliding through a window that clips them. */
export const Drum = ({ x, y, w, h, digit, roll, size, fill, id }) => {
  const clip = `drum-${id}`;
  const dy = roll * h;
  const next = digit === null ? null : (digit + 1) % 10;
  const glyph = (d, offset) => (
    <text x={x + w / 2} y={y + h * 0.74 - offset} textAnchor="middle"
      fill={fill} fontSize={size} fontFamily="Menlo, Consolas, monospace">
      {d === null ? '-' : d}
    </text>
  );
  return (
    <g>
      <defs>
        <clipPath id={clip}>
          <rect x={x} y={y} width={w} height={h} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clip})`}>
        {glyph(digit, dy)}
        {roll > 0 && glyph(next, dy - h)}
      </g>
    </g>
  );
};

/* The window the wheels show through is a CUT-OUT, not a panel.

   Owner: "would it be smart to kind of add some depth to the
   windows of them as well?" It is - the real one is a hole in the
   face with the drums behind it, so the face's own thickness throws
   a shadow across the top of the opening and catches a little light
   along the bottom. One dark line under the top edge and one pale
   line above the bottom edge is the whole trick, and it is what
   separates a recess from a rectangle drawn on a surface.
 
   TURNED DOWN by better than half after the first look: "the drop
   shadow for the odometer and trip are not that subtle." A recess
   reads from a hint of one; once it is legible AS a shadow it has
   stopped being depth and started being a graphic - the same
   mistake as the needle shadow that never moved, in the opposite
   direction. The left edge came out entirely: three lines were
   describing a hole that needs two. */
export const WindowDepth = ({ x, y, w, h }) => (
  <g pointerEvents="none">
    <rect x={x} y={y} width={w} height={Math.max(2, h * 0.16)}
      fill="#000" opacity="0.16" />
    <line x1={x} y1={y + 0.5} x2={x + w} y2={y + 0.5}
      stroke="#000" strokeWidth="1" opacity="0.34" />
    <line x1={x} y1={y + h - 0.5} x2={x + w} y2={y + h - 0.5}
      stroke="#8c8678" strokeWidth="1" opacity="0.22" />
  </g>
);

/* A row of wheels. `places` counts whole-mile wheels; `tenths` adds
   the geared one on the end, which the factory cluster prints on an
   orange drum so a glance tells you which digit is the fraction. */
export const DrumRow = ({ cx, y, w, h, value, places, tenths, size, fill, id }) => {
  const cells = places + (tenths ? 1 : 0);
  const cw = w / cells;
  const x0 = cx - w / 2;
  const out = [];
  for (let i = 0; i < places; i++) {
    const k = places - 1 - i;
    const { digit, roll } = drumState(value, k);
    out.push(
      <Drum key={`p${k}`} x={x0 + i * cw} y={y} w={cw} h={h}
        digit={digit} roll={roll} size={size} fill={fill} id={`${id}-${k}`} />,
    );
  }
  if (tenths) {
    const { digit, roll } = drumState(value, -1, true);
    out.push(
      <rect key="tbg" x={x0 + places * cw} y={y} width={cw} height={h}
        fill={ODO_TENTH} data-testid={`${id}-tenth`} />,
      <Drum key="t" x={x0 + places * cw} y={y} w={cw} h={h}
        digit={digit} roll={roll} size={size} fill="#17150f" id={`${id}-t`} />,
    );
  }
  return <g data-testid={id}>{out}</g>;
};

const Dial = ({ cx, cy, r, max, step, label, sub, band = null, testId, fixedNumSize = null, tilt = SWEEP_TILT_NONE }) => {
  const ticks = [];
  const count = Math.round(max / step);
  const numSize = fixedNumSize ?? numeralSizeFor(r, count, NUMERAL_SIZE);
  for (let i = 0; i <= count; i++) {
    const a = angleFor(i * step, max, tilt);
    const major = true;
    const o = polar(cx, cy, r - TICK_OUTER, a);
    const inn = polar(cx, cy, r - (major ? TICK_INNER : TICK_OUTER + TICK_LEN_MINOR), a);
    ticks.push(
      <line key={`t${i}`} x1={o.x} y1={o.y} x2={inn.x} y2={inn.y}
        stroke={TICK} strokeWidth={major ? DIAL_TICK_THICK : DIAL_TICK_THIN}
        strokeLinecap="butt" />,
    );
    /* Placed against its own tick, not at a shared radius. */
    const nr = r - TICK_INNER - NUMERAL_TICK_GAP
      - radialReach(i * step, numSize, a);
    const n = polar(cx, cy, nr, a);
    ticks.push(
      <text key={`n${i}`} x={n.x} y={n.y + numSize * 0.35} fill={NUMERAL}
        fontSize={numSize} fontWeight="500" textAnchor="middle"
        fontFamily="Helvetica, Arial, sans-serif">{i * step}</text>,
    );
    /* Minor ticks between the majors, which the stock face has. */
    if (i < count) {
      for (let m = 1; m < 2; m++) {
        const am = angleFor(i * step + (step * m) / 2, max, tilt);
        const mo = polar(cx, cy, r - TICK_OUTER, am);
        const mi = polar(cx, cy, r - TICK_OUTER - TICK_LEN_MINOR, am);
        ticks.push(<line key={`m${i}-${m}`} x1={mo.x} y1={mo.y} x2={mi.x} y2={mi.y}
          stroke={TICK} strokeWidth={DIAL_TICK_THIN} strokeLinecap="butt"
          opacity="0.8" />);
      }
    }
  }
  return (
    <g data-testid={testId}>
      <circle cx={cx} cy={cy} r={r} fill={FACE} stroke={FACE_EDGE} strokeWidth="3" />
      <InnerRing cx={cx} cy={cy} r={r} />
      {/* The redline band sits INSIDE the second ring, with the rest
          of the scale. It was at r - 11, outside the ring by 16px,
          and the last thing on the face still crossing it. Centred
          on the tick band so it reads against the ticks it marks. */}
      {band && (
        <path d={gaugeArcPath(cx, cy, r - TICK_OUTER - TICK_LEN_MAJOR / 2,
          angleFor(band.from, max, tilt), sweepStart(tilt) + SWEEP_SPAN)}
          stroke={TACH_BAND} strokeWidth={DIAL_TICK_THICK * 1.4}
          fill="none" strokeLinecap="butt"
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
    NEO_DIAL_INTERVALS,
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
  /* Trip is not kept yet, so the drums read dashes rather than a
     zero that would look like a trip somebody had just reset. */
  const trip = signals?.trip_mi;

  /* Both scales printed at once, which is what the factory did and
     what this dash does not do anywhere else. We convert and relabel,
     so a km/h driver never sees mph again; the stock face just
     printed both rings. The spec calls this "better than what we do
     now" and it is. */
  /* THE DIAL FOLLOWS THE SETTING. It did not: speedoScale was called
     at the top of this component, its result never referenced once,
     and the face drawn from a hard 130 while the stored setting said
     160. The needle ran past the last numeral on the dial, which is
     the exact failure this project refuses everywhere else - a gauge
     reading something the scale does not support.
   
     A computed value that nothing uses is worse than no computation:
     it reads as wired up. */
  const DIAL_MAX = speedo.max;
  const DIAL_STEP = speedo.step;
  /* SIXTEEN numerals, not eight.
   
     The owner, reading his own cluster: "this speedometer, unlike the
     other ones, goes in increments of 10 ... 10, smaller tick
     representing 15, then 20, smaller tick, 30".
   
     speedoScale caps a dial at nine intervals, and that cap is
     correct for the pod it was written for - the Default Layout draws
     its numerals in 56px. This dial is 620px across, and the real
     part numbers it every 10. Passing the ceiling in rather than
     hardcoding a step keeps the snapping logic that stops a km/h dial
     counting 0, 18.6, 37.1: at this ceiling km/h lands on 20s to a
     top of 260, which is 2.5 over the true 257.5 rather than the
     12.5 the nine-interval dial overshot by. */

  /* The inner ring is whichever unit is NOT on the outer one, so the
     two never show the same scale twice and never lose one. */
  const innerIsKph = speedo.unit !== 'kph';
  const toInner = (outer) => (innerIsKph ? outer * 1.609344 : outer / 1.609344);
  const fromInner = (inner) => (innerIsKph ? inner / 1.609344 : inner * 1.609344);
  const INNER_MAX = Math.floor(toInner(DIAL_MAX) / 20) * 20;
  /* DERIVED from where the outer numerals actually end, not a
     fraction of the radius.
   
     It was R_MAIN * 0.70, chosen when the outer numerals were 19px.
     At their measured size - 48 - the two scales sat ten pixels
     apart and ran into each other. A fraction of the radius cannot
     know that: it has no idea how big the thing above it is.
   
     Half the outer numeral, half the inner one, and a gap. */
  const INNER_SIZE = Math.round(NUMERAL_SIZE * 0.42);
  /* The INNERMOST ink any mph numeral reaches.
   
     Each numeral is now inset by its own reach and then extends that
     reach again inward, so the widest ones at the dial's sides sit
     far deeper than they used to. Derived from a single shared
     radius, the km/h ring ended up exactly touching them. */
  /* FIXED to the face, not to the setting.
   
     numeralSizeFor takes the interval count, so a 120 dial - twelve
     numerals instead of sixteen - got more room per slot and grew
     its type from 33px to 45. Changing the top speed in a settings
     screen changed the size of the LETTERING, which no instrument
     does: a cluster is printed once, at one size, and the scale is
     what varies. On a lower max the numerals simply sit further
     apart.
   
     Declared HERE, above SPEEDO_INK, which reads it. It was below,
     and the build compiled clean - the eighth dead-zone blank page
     this week, caught by an ordering assertion rather than by a
     render. */
  const SPEEDO_NUM_SIZE = numeralSizeFor(R_MAIN, NEO_DIAL_INTERVALS, NUMERAL_SIZE);
  const SPEEDO_INK = (() => {
    let inner = Infinity;
    for (let v = 0; v <= DIAL_MAX; v += DIAL_STEP) {
      const reach = radialReach(v, SPEEDO_NUM_SIZE, angleFor(v, DIAL_MAX, SWEEP_TILT_SPEEDO));
      inner = Math.min(inner, R_MAIN - TICK_INNER - NUMERAL_TICK_GAP - 2 * reach);
    }
    return inner;
  })();
  /* The 55 sits between the two scales in size, as it does on the
     real face: "it is a bigger text than the smaller numbers" but
     still smaller than the speed numerals it sits inside. */
  /* Sized against the SPEEDOMETER's numerals, not against the
     measured ceiling - which is the tachometer's size, and put a
     29px 55 beside a 30px 60. They overlapped. In the photograph
     the 55 is plainly the smaller of the two. */
  /* FIXED to the face, not to the setting.
   
     numeralSizeFor takes the interval count, so a 120 dial - twelve
     numerals instead of sixteen - was handed more room per slot and
     grew its type from 33px to 45. Changing the top speed in a
     settings screen changed the size of the lettering, which no
     instrument does: a cluster is printed once, at one size, and
     the scale is what varies.
   
     So the size is computed for the dial this face is designed
     around, whatever the current max happens to be. On a lower max
     the numerals simply sit further apart. */
  const MARKER_55_SIZE = Math.round(SPEEDO_NUM_SIZE * MARKER_55_RATIO);
  /* The OUTERMOST thing on the inner ring is the dot, not the
     numeral - the dot sits a numeral's full reach outboard of it.
     That was left out, so the ring was placed by the numerals and
     the dots landed 3px inside the mph ink. At EVERY setting: the
     gap was -3 at 160, 140 and 120 alike. It only became obvious at
     the lower ones because the numerals there are bigger.
   
     Measured against the widest metric numeral the dial can show,
     not a guess at it. */
  const KPH_OUT = (() => {
    let out = 0;
    for (let v = 0; v <= INNER_MAX; v += 20) {
      if (fromInner(v) > DIAL_MAX) continue;
      out = Math.max(out, radialReach(v, INNER_SIZE, angleFor(fromInner(v), DIAL_MAX, SWEEP_TILT_SPEEDO)));
    }
    return out + KPH_DOT_GAP + KPH_DOT / 2;
  })();
  const INNER_RING_R = SPEEDO_INK - KPH_OUT - 6;

  return (
   <SelfTestContext.Provider value={selfTest.active}>
    <svg viewBox="0 0 1920 720" width="100%" height="100%"
      style={{ display: 'block', background: '#141210' }}
      data-testid="cluster-neoclassical">

      {/* The telltale row, in the band the dials were shrunk to make.
          0.954 was chosen as the smallest shrink that would leave
          room for this, so the band existing and staying empty was
          the one outstanding debt on this face. */}
      <Retro89Telltales cx={CX_SPEEDO} />

      {/* Tachometer, left. Counts to whatever the engine is set to,
          with the band starting at the configured redline - the
          governing rule in one widget. The band is ORANGE: the stock
          tach's is, and drawing it red would be borrowing another
          car's convention. */}
      <Dial cx={CX_TACH} cy={CY} r={R_SIDE} max={tach.maxRpm / 1000} step={1}
        label="x1000 r/min" testId="neo-tach"
        band={{ from: tach.redline / 1000 }} />
      <Needle cx={CX_TACH} cy={CY} len={needleLen(R_SIDE)}
        angle={angleFor(rpm / 1000, tach.maxRpm / 1000)} />

      {/* Speedometer, centre and largest. */}
      <Dial cx={CX_SPEEDO} cy={CY} r={R_MAIN} max={DIAL_MAX} step={DIAL_STEP}
        fixedNumSize={SPEEDO_NUM_SIZE} tilt={SWEEP_TILT_SPEEDO} testId="neo-speedo" />
      {/* The inner km/h ring, in amber. */}
      <g data-testid="neo-speedo-kph">
        {Array.from({ length: INNER_MAX / 20 + 1 }, (_, i) => {
          const v = i * 20;
          const a = angleFor(fromInner(v), DIAL_MAX, SWEEP_TILT_SPEEDO);
          if (fromInner(v) > DIAL_MAX) return null;
          const p = polar(CX_SPEEDO, CY, INNER_RING_R, a);
          /* A FRAGMENT, not a comma.
           
             This was written as `return (<KphDot />, <text />)`,
             which is the comma operator: it builds the dot, throws
             it away and returns the text. Compiles clean, no
             warning, and renders exactly half of what it says. */
          return (
            <g key={v}>
              <KphDot cx={CX_SPEEDO} cy={CY} deg={a}
                text={v} size={INNER_SIZE} ringR={INNER_RING_R} />
              <text x={p.x} y={p.y + 6} fill={KPH_SCALE} fontSize={INNER_SIZE}
                textAnchor="middle" fontFamily="Helvetica, Arial, sans-serif">{v}</text>
            </g>
          );
        })}
        {/* Below the trip box, not at 0.82 of the radius, which put it
            within three pixels of the MPH the Dial draws at
            cy + r - 56. Two scales, two labels, stacked rather than
            superimposed. */}
        <text x={CX_SPEEDO} y={CY + UNIT_LABEL_Y} fill={LETTERING} fontSize="15"
          letterSpacing="2" textAnchor="middle"
          fontFamily="Helvetica, Arial, sans-serif"
          data-testid="neo-speedo-unit">{speedo.unit === 'kph' ? 'km/h' : 'MPH'}</text>
        <text x={CX_SPEEDO} y={KPH_LABEL_Y} fill={KPH_SCALE} fontSize="13"
          letterSpacing="1" textAnchor="middle"
          fontFamily="Helvetica, Arial, sans-serif">{innerIsKph ? 'km/h' : 'MPH'}</text>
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
        const a = angleFor(speedo.unit === 'kph' ? 88.5 : 55, DIAL_MAX, SWEEP_TILT_SPEEDO);
        /* OUT on the mph ring, not down on the km/h one.
         
           The owner: "it needs to be closer to the tick ... a bit
           northwest ... about 5 pixels shy of touching". The
           photograph agrees - the 55 sits beside the 60 at the outer
           numerals, in amber, not among the metric numbers.
         
           Placed against the MINOR tick it belongs to, by the same
           rule as every other numeral, so the 5px is the same 5px. */
        const r55 = R_MAIN - TICK_OUTER - TICK_LEN_MINOR - NUMERAL_TICK_GAP
          - radialReach(55, MARKER_55_SIZE, a);
        const p = polar(CX_SPEEDO, CY, r55, a);
        return <text x={p.x} y={p.y + MARKER_55_SIZE * 0.35} fill={SPEED_55}
          fontSize={MARKER_55_SIZE}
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
        <rect x={CX_SPEEDO - BOX_W / 2} y={ODO_Y} width={BOX_W} height={BOX_H} rx={2}
          fill="#17150f" stroke="#38342d" strokeWidth="1" />
        <DrumRow cx={CX_SPEEDO} y={ODO_Y} w={BOX_W} h={BOX_H} value={odo}
          places={5} tenths size={Math.round(BOX_H * 0.62)} fill="#e8e4da"
          id="neo-odo-drums" />
        <WindowDepth x={CX_SPEEDO - BOX_W / 2} y={ODO_Y} w={BOX_W} h={BOX_H} />

        <rect x={CX_SPEEDO - TRIP_W / 2} y={CY + TRIP_Y} width={TRIP_W} height={BOX_H} rx={2}
          fill="#17150f" stroke="#38342d" strokeWidth="1" />
        <DrumRow cx={CX_SPEEDO} y={CY + TRIP_Y} w={TRIP_W} h={BOX_H} value={trip}
          places={3} tenths size={Math.round(BOX_H * 0.52)} fill="#cfcabf"
          id="neo-trip" />
        <WindowDepth x={CX_SPEEDO - TRIP_W / 2} y={CY + TRIP_Y} w={TRIP_W} h={BOX_H} />
      </g>
      <Needle cx={CX_SPEEDO} cy={CY} len={needleLen(R_MAIN)} angle={angleFor(speedo.unit === 'kph' ? mph * 1.609344 : mph, DIAL_MAX, SWEEP_TILT_SPEEDO)} />

      {/* Fuel and temperature: ONE unit, not two gauges, with the
          needles pivoting at the outer edges and sweeping inward.
          That is the '88-89 arrangement; '86-87 pivot centrally and
          sweep out, so this is the detail that dates the face. */}
      <g data-testid="neo-fueltemp">
        <circle cx={CX_FT} cy={CY} r={R_FT} fill={FACE}
          stroke={FACE_EDGE} strokeWidth="3" />
        <InnerRing cx={CX_FT} cy={CY} r={R_FT} />

        {/* Pivots sit ON the dial's own edge and the needles sweep
            INWARD across the face. That is the '88-89 arrangement;
            '86-87 pivot centrally and sweep out, so this is the
            detail that dates the cluster. The first attempt put the
            pivots 150px either side of centre with a 150 radius,
            which threw both arcs outside the dial entirely. */}
        {(() => {
          const R = R_FT, CX = CX_FT;
          /* The whole arc assembly sits slightly ABOVE the dial's
             centre. "They're a little off centered, not directly in
             the centre - move the gauges maybe 5 to 10 pixels up."
             Judged on the panel, so it is a pixel figure and stays
             one rather than being dressed up as a fraction nobody
             measured. */
          const FT_LIFT = 8;
          const FTY = CY - FT_LIFT;
          /* MEASURED, all of it, replacing three estimates.
           
             The arc radius was R_FT * 0.72, the sweep a flat 104
             degrees, and the pivot R_FT * 0.80; none came off the
             car. The tape says the hub sits 1in from the arc at its
             nearest point AND 1in from it at the ends. Equal
             distances from a point is the definition of a circular
             arc about that point, so each arc is simply a circle of
             radius 1in about its own hub - no bowing, no control
             points.
           
             The arc's height then fixes the sweep rather than
             leaving it to taste: a 1 1/4in chord on a 1in radius
             subtends 2*asin(0.625) = 77.6 degrees. */
          const LEN = px(1);                   // arc radius, hub to arc
          const ARC_CHORD = px(1.25);          // arc height, end to end
          const SPAN = 2 * Math.asin((ARC_CHORD / 2) / LEN) * 180 / Math.PI;

          /* THE PIVOTS SIT OUT AT THE RIM and the needles sweep
             INWARD, as the owner's photograph of this gauge shows.
           
             PIV is no longer a fraction of the dial anybody chose.
             The 15/16in he measured is the gap between the two arcs
             where they come closest. Each arc's nearest point to
             centre lies LEN from its own hub, so that gap is
             2 * (PIV - LEN), and the pivot falls out of two
             measurements:
           
                 PIV = LEN + (15/16)/2 = 1 + 0.469 = 1.469 in
           
             Which lands within 2% of the R_FT * 0.80 that sat here
             by guesswork. The guess was nearly right; it is now a
             consequence of the tape rather than a coincidence, and
             it moves if either measurement is revised.
           
             This number was briefly read as the hub-to-hub spacing,
             which put the pivots half an inch off centre and the
             needles sweeping outward. The photograph killed that
             reading. Worth leaving on the record: the same 15/16
             supports two completely different gauges, and only
             asking which pair of points it spanned told them apart. */
          const ARC_GAP = px(0.9375);          // 15/16 in between the arcs
          const PIV = LEN + ARC_GAP / 2;

          /* NO RED BANDS ON THE ARCS. They were a 17% stroke along
             each arc - low fuel at the E end, overheat at the H -
             and they were wrong twice over.
           
             Wrong as a drawing: the real face marks those points
             with a red TICK standing slightly off the arc, not a
             band laid along it.
           
             Wrong as a thing to look at: a heavy band at the top of
             one arc and the bottom of the other pulls the eye
             diagonally and made the whole assembly read as
             off-centre. It is not - both arcs have their midpoint
             at the same height and sit the same distance from the
             dial's centre, measured. The owner found the cause
             himself: "I think it's because the red lines are
             supposed to be the ticks."
           
             The needle against the E and the H still says what the
             band said, so nothing is lost by taking them out while
             the ticks are still to be measured. */
          const f = Math.max(0, Math.min(1, fuel / 100));
          const t = Math.max(0, Math.min(1, ((coolant || 0) - 40) / 80));
          /* Fuel on the left, pivoting at (CX-PIV) and sweeping its
             needle across the face: E low, F high. Temp mirrors it. */
          const fx = CX - PIV, tx = CX + PIV;
          /* Angles, with 0 pointing right and positive going DOWN
             (y = cy + r*sin), both needles sweeping outward from the
             middle of the face.
           
             The hubs are on the rim and the needles reach inward,
             so fuel (left hub) is centred on 0 - pointing right -
             with empty down and full up. Temperature mirrors it
             about 180. The arcs then bow away from each other,
             which is the shape in the photograph. Named rather than written as expressions so
             that "the red goes at the empty end" is something the
             code says out loud instead of something a reader has to
             work out from a sign. */
          const fEmpty = SPAN / 2, fFull = -SPAN / 2;
          const tCold = 180 - SPAN / 2, tHot = 180 + SPAN / 2;

          /* Interpolate BETWEEN the named ends rather than adding a
             span to one of them with a hand-written sign.
           
             Both needles had the wrong sign, and each had exactly
             the sign the other needed - a swapped pair. Fuel read
             `fEmpty + SPAN * f`, which at full lands on 116 when F
             is at -39; coolant read `tCold - SPAN * t`, which at
             hot lands on 64 when H is at 219. Each swung a whole
             span past the wrong end of its own arc.
           
             Only the coolant was visible, because it is the one
             with live data - the fuel sender is not wired, so that
             needle sat at zero where the start angle happens to be
             right. A bug in both gauges, hidden in one by a missing
             signal.
           
             Written as a lerp there is no sign to get wrong: the
             ends are named, and the needle goes from one to the
             other. */
          const between = (a, b, k) => a + (b - a) * k;

          /* The symbol positions live HERE, in the gauge's own
             scope, because the letters are placed beside them and
             two sibling IIFEs cannot see each other's locals. They
             were declared inside the symbols' block; the labels
             referencing them compiled clean and rendered a blank
             page - the third time this week a build has passed and
             the app has not loaded. */
          const fSymEnd = gaugePolar(fx, FTY, LEN, fFull);
          const tSymEnd = gaugePolar(tx, FTY, LEN, tHot);
          const fp = { x: fSymEnd.x, y: fSymEnd.y - 64 };
          const tp = { x: tSymEnd.x, y: tSymEnd.y - 64 };
          return (
            <g>
              <path d={gaugeArcPath(fx, FTY, LEN, fEmpty, fFull)}
                stroke={TICK} strokeWidth="2" fill="none" opacity="0.45" />
              {/* Red at the EMPTY end, standing just off the arc.
                  White thick at full, thin ones between. */}
              <ArcTick hx={fx} hy={FTY} r={LEN} deg={fEmpty} color="#C2342B"
                width={TICK_THICK} standoff={TICK_RED_STANDOFF} />
              <ArcTick hx={fx} hy={FTY} r={LEN} deg={fFull} color={TICK}
                width={TICK_THICK} />
              {/* ONE in the middle, not two. "The fuel only has
                  three - the middle two you currently have could
                  just be one straight in the middle." */}
              <ArcTick hx={fx} hy={FTY} r={LEN}
                deg={(fEmpty + fFull) / 2} color={TICK} width={TICK_THIN} />
              <Needle cx={fx} cy={FTY} len={LEN - 14} shaftW={FT_SHAFT_W}
                tail={FT_TAIL} hub={FT_HUB}
                angle={between(fEmpty, fFull, f)} />

              <path d={gaugeArcPath(tx, FTY, LEN, tHot, tCold)}
                stroke={TICK} strokeWidth="2" fill="none" opacity="0.45" />
              {/* Mirror of the fuel arc: red at HOT, white thick at
                  cold. "It's like that for both, they're just
                  flipped." */}
              <ArcTick hx={tx} hy={FTY} r={LEN} deg={tHot} color="#C2342B"
                width={TICK_THICK} standoff={TICK_RED_STANDOFF} />
              <ArcTick hx={tx} hy={FTY} r={LEN} deg={tCold} color={TICK}
                width={TICK_THICK} />
              {/* NOTHING in the middle of the coolant arc. "It
                  doesn't have anything in the middle at all - it
                  just has the upper and lower one."
                
                  Which settles a count that looked like a
                  contradiction. Three on fuel and two on coolant
                  cannot both be mirror images, so one of them had
                  to be wrong - except the mirroring was always
                  about the ARCS, which are mirrored, and never
                  about what is drawn on them. Two statements about
                  different things, read as one about the same
                  thing. */}
              <Needle cx={tx} cy={FTY} len={LEN - 14} shaftW={FT_SHAFT_W}
                tail={FT_TAIL} hub={FT_HUB}
                angle={between(tCold, tHot, t)} />

              {/* THE ISO SYMBOLS, which this gauge was missing
                  entirely - the owner: "for the fuel and cooling
                  gauges, for one, they don't have the ISO symbols."
               
                  The stock face has a pump by the fuel arc and a
                  thermometer by the temperature one, and this is a
                  combined gauge with no label of its own, so without
                  them the only thing saying which half is which is
                  the letters. On a cluster that is going to run in a
                  car, a symbol reads faster than an E. */}
              {(() => {
                /* AT THE TOP, by the F and the H - not down the
                   outside of the face where they first landed.
                   "With the telltale lights being the fuel and the
                   coolant temperatures, they sit up top with the F
                   and the H, and it shows the symbol."
                 
                   Same angle as each letter, further out, so a
                   change to the sweep carries both the letter and
                   its symbol together instead of pulling them
                   apart. */
                return (
                  <g>
                    <IsoSymbol x={fp.x} y={fp.y} icon="fuel"
                      color={LETTERING} size={34} testId="neo-fuel-iso" />
                    <FuelDoorArrow x={fp.x} y={fp.y} />
                    <IsoSymbol x={tp.x} y={tp.y} icon="temp"
                      color={LETTERING} size={34} testId="neo-temp-iso" />
                  </g>
                );
              })()}

              {/* F and E on the left with the pump, H on the right,
                  as the stock face has them. */}
              {(() => {
                /* Placed at the ends of each needle's actual travel,
                   worked out from the same angles the arcs use,
                   rather than guessed at the dial's corners - which
                   is where they landed first and did not line up
                   with anything. */
                /* AT THE ARC'S ENDS, offset VERTICALLY - above the
                   top end, below the bottom one.
                 
                   They were placed radially, at LEN + 26 from the
                   hub. That reads as "just outside the arc" and is
                   wrong here, because these needles sweep INWARD:
                   radially outward from the hub points at the middle
                   of the dial, so every letter landed inboard of its
                   own arc, in the middle of the face. The owner spotted
                   it from the render - "the letters sit at the bottom
                   of the gauges, they don't sit on the inside, that's
                   why they're getting in the way."
                 
                   It also explains an argument about the car slot. The
                   slot kept appearing to swallow the E and the C, which
                   looked like the slot being too wide; it was the
                   letters being in the wrong place. A wrong number was
                   blamed for two rounds before the real fault was
                   found. */
                /* PLACED AGAINST THINGS ON THE FACE, not against a
                   ratio measured off a photograph.
                 
                   Two rounds went on nudging these by percentages
                   taken out of the owner's picture, and they kept
                   landing "almost in the same spot". He then gave
                   the rule the part actually uses:
                 
                     "The F and the H sit next to the ISO symbols."
                     "The letters are offset away from the trapezoid,
                      about a quarter of an inch."
                 
                   So F and H sit beside their symbols and E and C
                   stand 1/4in clear of the slot's edge at their own
                   height. Both are positions the face defines, which
                   is why they need no fitting and why they stay
                   right when what they sit against moves.
                 
                   NOTE the FTY. This helper read CY while the arcs
                   and needles had already been lifted to FTY, so
                   every label was being positioned against a centre
                   the gauge no longer used - 8px of silent drift
                   that would have looked like one more bad offset. */
                const end = (px, deg) => gaugePolar(px, FTY, LEN, deg);
                const SYM_GAP = px(0.24);     // symbol half + letter half + air
                const SLOT_GAP = px(0.25);    // his quarter inch
                const slotHalf = (y) =>
                  carSlotHalfWidthAt(CY, R_FT - RING_INSET - px(1 / 16), y);
                const fTop = { x: fp.x - SYM_GAP, y: fp.y };
                const tTop = { x: tp.x + SYM_GAP, y: tp.y };
                const fBotY = end(fx, fEmpty).y + px(0.26);
                const tBotY = end(tx, tCold).y + px(0.26);
                const fBot = { x: CX - slotHalf(fBotY) - SLOT_GAP, y: fBotY };
                const tBot = { x: CX + slotHalf(tBotY) + SLOT_GAP, y: tBotY };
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
        {/* Dropped from CY+52 to clear the gear. The slot grew from
            52px tall to 183 when it was measured, and at the old
            centre its top edge cut through the numeral - the gear
            spans y 336..369 and the slot began at 347. Measured, not
            guessed: the render is what caught it. */}
        {/* POSITIONED FROM THE RIM, not from an offset anyone chose.
            "The bottom line of the trapezoid is one sixteenth hugging
            away from the bottom of the gauge." So the slot's lowest
            drawn point - the arc's deepest, not the chord - sits
            1/16in above the dial's edge, and everything else follows
            from its height.
          
            It was CY + 78, a number picked to clear the gear
            numeral. That cleared the gear by 3px and was otherwise
            arbitrary.
          
            MEASURED FROM THE SECOND RING, not the outer bezel.
            "Everything is within that second ring" - the ring is a
            step up in the real part, and the face sits inside it.
            The bezel is what he put the tape against, so the outer
            edge is the datum for his figures, but nothing on the
            face crosses the ring.
          
            That distinction matters here: 1/16in off the BEZEL puts
            the slot's base 20px past the ring. 1/16in inside the
            RING is what the part actually does.
          
            It costs a cross-check. He also said the slot's top sits
            flush with the bottom of the two arcs; off the bezel that
            landed within 1/16in, off the ring it sits about 1/4in
            high. Both cannot hold with a 1 2/16in height - a slot
            running from the arc bottoms to just inside the ring
            measures almost exactly 1in, which was his FIRST reading
            before he re-measured. The ring constraint is the
            explicit one and wins; the gap is recorded rather than
            split. */}
        {/* 1/16in inside the second ring, which is itself 3/16in
            inside the bezel. "Everything is within that second
            ring." The slot needs no vertical placement of its own -
            the base radius fixes it. */}
        <CarSlot cx={CX_FT} dialCy={CY}
          baseR={R_FT - RING_INSET - px(1 / 16)} />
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
/* Measured off the car, like everything else on this face: the top
 * edge is 3/4in, the bottom is 2in corner to corner, and it stands
 * 1 2/16in tall.
 *
 * The height was first read as 1 1/4in and re-measured straight
 * down the centre as 1 2/16. The second reading is the one here:
 * he went back to the part specifically to check it, which counts
 * for more than the first pass. Note it is NOT the same number as
 * the arc's 1 1/4in height - two different objects that happened
 * to measure close, and treating them as one would have hidden
 * this correction.
 *
 * It is not a rectangle - it is a trapezoid, narrow
 * at the top and wide at the base, and the bottom is an arc rather
 * than a straight line. ("The window is more of a trapezoid, but
 * then at the bottom it turns into an arc instead of a straight
 * line.")
 *
 * CAR_SLOT_BOW is the one figure NOT measured. The bottom edge sits
 * at an angle on the real part and he said straight out that it was
 * hard to get a tape on. So this is a guess at how deep the arc
 * bows, set to 1/8in, and it wants his eyes before it is trusted.
 * Everything else here is his tape.
 */
/* THE SECOND RING. "There's two rings. You have the utmost outer
 * edge, and then you have another circle that stretches about 3/16
 * of an inch." A concentric line inset from the rim on each dial -
 * the face has it, and without it the dials read as flat discs.
 */
/* THE ARC TICKS.
 *
 * Radial marks running from the arc back toward the needle's hub -
 * "two white diagonal lines connecting to the arc going back
 * towards the centre needle bezel" - not marks laid along the arc.
 *
 * The thick ones are 1/16in wide, measured. The red one stands
 * slightly off the arc rather than touching it, "less than 1/16 of
 * an inch away"; the white ones are integrated into the arc itself.
 *
 * THE COUNTS, settled: the fuel arc carries three - red at empty,
 * white at full, and one thin white at the midpoint. The coolant
 * arc carries two, its ends only, with nothing between.
 *
 * They are NOT mirrored in what they carry, which is what made the
 * first counts look contradictory. "It's like that for both, just
 * flipped" was about the arcs, which are mirrored; the ticks on
 * them are not. Two statements about different things, read as one.
 *
 * Still not measured: how long they run. TICK_LEN is judged on
 * screen.
 */
export const TICK_THICK = px(1 / 16);
export const TICK_THIN = Math.max(2, Math.round(TICK_THICK * 0.45));
export const TICK_LEN = px(0.15);
export const TICK_RED_STANDOFF = px(1 / 24);   // "less than a sixteenth"

export const ArcTick = ({ hx, hy, r, deg, color, width, standoff = 0 }) => {
  const outer = gaugePolar(hx, hy, r - standoff, deg);
  const inner = gaugePolar(hx, hy, r - standoff - TICK_LEN, deg);
  return (
    <line x1={outer.x} y1={outer.y} x2={inner.x} y2={inner.y}
      stroke={color} strokeWidth={width} strokeLinecap="butt"
      data-testid="neo-arc-tick" />
  );
};


export const InnerRing = ({ cx, cy, r }) => (
  <circle cx={cx} cy={cy} r={r - RING_INSET} fill="none"
    stroke={FACE_EDGE} strokeWidth="1.6" opacity="0.9"
    data-testid="neo-inner-ring" />
);

export const CAR_SLOT_TOP_W = px(0.75);
export const CAR_SLOT_BOT_W = px(2);
export const CAR_SLOT_H = px(1.125);
export const CAR_SLOT_BOW = px(0.125);

/* The slot's half-width at a given height, so anything placed
 * against its edge uses the same geometry the slot is drawn from
 * rather than a second copy of the arithmetic. */
export const carSlotHalfWidthAt = (dialCy, baseR, y) => {
  const halfTop = CAR_SLOT_TOP_W / 2, halfBot = CAR_SLOT_BOT_W / 2;
  const yLow = dialCy + baseR;
  const yCorner = dialCy + Math.sqrt(Math.max(0, baseR * baseR - halfBot * halfBot));
  const yTop = yLow - CAR_SLOT_H;
  const t = Math.max(0, Math.min(1, (y - yTop) / Math.max(1, yCorner - yTop)));
  return halfTop + t * (halfBot - halfTop);
};

export const CarSlot = ({ cx, dialCy, baseR }) => {
  const halfTop = CAR_SLOT_TOP_W / 2;
  const halfBot = CAR_SLOT_BOT_W / 2;
  /* THE BASE RIDES THE DIAL. "It's doing this weird tapering away
     from the circle - it rides along the circle, almost like a
     parallel."
   
     The base is an arc about the DIAL'S OWN CENTRE at radius baseR,
     so it stays parallel to the rim the whole way across. It was a
     quadratic with a bow of its own, which gave it a curvature
     unrelated to the dial's and let it drift away from the rim
     toward the corners.
   
     Everything below is derived from that, which is why the shape
     needs no vertical placement passed in:
   
       - the lowest point of the base is dialCy + baseR, straight
         below the centre;
       - the corners sit where x = cx +/- halfBot meets that circle,
         so they ride UP from the lowest point, exactly as they do
         on the part;
       - the top edge is CAR_SLOT_H above the lowest point, because
         that is how the height was measured: "straight down the
         centre of that little trapezoid".
   
     That last point matters. Measuring the height down the centre
     and drawing it from the corners would have made the slot too
     short by the sagitta - about 50px here, a third of its height.
   
     This also retires CAR_SLOT_BOW, the one figure nobody could
     measure, the real edge sitting at an angle no tape would reach
     squarely. It never needed measuring: the curvature was the
     dial's, and the dial is measured. */
  const yLow = dialCy + baseR;                    // deepest point, on centre
  const yCorner = dialCy + Math.sqrt(Math.max(0, baseR * baseR - halfBot * halfBot));
  const yTop = yLow - CAR_SLOT_H;
  const d = `M ${cx - halfTop} ${yTop}`
    + ` L ${cx + halfTop} ${yTop}`
    + ` L ${cx + halfBot} ${yCorner.toFixed(2)}`
    + ` A ${baseR.toFixed(2)} ${baseR.toFixed(2)} 0 0 1 ${cx - halfBot} ${yCorner.toFixed(2)}`
    + ' Z';
  return (
    <g data-testid="neo-car-slot">
      {/* Filled, not hollow: "you can put the background inside
          that trapezoid weird shape". It reads as a window in the
          face rather than an outline floating on it, which is what
          it is - the aperture the car model will sit behind once
          there is one. Still no car drawn: there is no door, hood
          or trunk signal on this car, and an outline sitting there
          unlit claims the doors are shut and being watched. */}
      <path d={d} fill={FACE} stroke="#3b3733" strokeWidth="1.4" />
    </g>
  );
};
