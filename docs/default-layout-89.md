# The Neoclassical '89 cluster — the spec

Everything decided for the three-dial cluster that reads as a 1989
Accord.

**Status: partly built.** It rendered for the first time in #240 and
has been corrected against the owner's photograph in #241, #242 and
#243. This document is still the brief; `project-state.md` carries
what actually exists.

Companion to `project-state.md` and to `comfort-layout.md`, which is
the other unbuilt plan.

Written 2026-12-28, in the early hours, off the owner's own cluster
photograph and a long call.

---

## Correction, 2026-12-29

**This document used to be titled "The Default Layout's '89 styling
pass" and described reshaping the Default Layout into the '89
cluster. That framing was wrong and the owner corrected it on the
call.**

His words: *"the default layout is the same as the twin ring layout,
not the Neoclassic 89. The Neoclassic 89 is a three dial cluster."*
And: *"the twin ring is the default layout... the 3 dial 89 is the
neoclassical that is at the bottom of the list."*

So:

| cluster | what it is |
|---|---|
| **Default Layout** | the Twin Ring — two large dials, built and shipping |
| **Neoclassical** | the three-dial '89 — this spec, built as of #240 |

Everything below is the brief for the **Neoclassical**. It is not a
plan to change the Default Layout, which has gone a different way
entirely — see "What the Default Layout actually got" at the end.

---

## The governing rule

**The '89 cluster tells us how it should look. It never tells us what
the numbers are.**

Typeface, tick spacing, needle shape, colours, proportions, where the
telltales sit, how the fuel and temp needles sweep — all of that
comes from the stock car. Scale maxima, redline position and shift
points follow the *engine*, through settings.

This is #177's lesson restated. That change found a gauge face
painted to 8000 with red from 6950 sitting under a scale that went to
12000, each saying something different. The stock car's redline is
about 6,500 because it had an A20; FRAN has a K24A2. Drawing 6,500
would be perfectly period-accurate and wrong about the car.

---

## The reference

The owner's own photograph of a third-gen cluster — automatic, so it
carries the Prindle the manual does not. Read off it directly:

### Measured geometry

Set by eye first and **wrong in both directions** — far too large,
then too small. A third pass measured his photograph, which was
closer and still a photograph. These are the parts, taken with a
tape measure 2026-12-30:

| | measured | on the canvas |
|---|---|---|
| housing | 14.5 x 4.5 in | — |
| speedometer | 4.25 across | r 325 |
| tachometer | 3.75 | r 287 |
| fuel / temp | 3.75 — **the same as the tach** | r 287 |
| centre spacing | 4.25, identical both sides | 651 |
| needle hub | 0.5 diameter | r 38 |
| needle | 2 in, hub to tip | 306 |
| needle width | 3/16 at the base | 29 |
| odometer box | 1.25 x 0.25 | 191 x 38 |
| trip box | the same | 191 x 38 |

**Width is the constraint — this corrects the earlier note**, which
reasoned from the photograph's 2.15:1 face and said height. The real
housing is 3.22:1, and the three dials plus their outer radii span
12.25 x 4.25 in, 2.88:1, against the canvas's 2.66:1:

| | scale |
|---|---|
| fit the width | 11.539 / 12.25 = **0.942** |
| fit the height | 4.339 / 4.25 = 1.021 |

The canvas's 1920 x 720 is the panel's visible glass, 293.10 x
110.20 mm, so an inch is 166.4px at life size. Built at **0.92**
rather than the 0.942 that fits exactly, leaving 22px of margin a
side: **153.08 px per inch**.

That puts the cluster close to life size on the panel, which is what
he found holding the parts up to the screen — *"when I put the gauge
up to the screen, it's approximately the same size."*

**Two measurements are read rather than taken literally.** Two inches
of needle reaches 94% of the speedometer but would overhang the
1.875in tach, so the 2 in is the speedometer's and the others take
the ratio. And 3/16 in is 29px: a uniform 29px stroke is a plank with
a cap the size of a thumb, so the needle is a tapered blade and the
measured width is its base.

### The housing, for the mount

14.5 x 4.5 in, and the panel's visible glass is 11.54 x 4.34 — so the
width fits with room and the height is close. The 600-nit panel's
**outside** dimension is 322.63 x 142.11 mm, about 12.7 x 5.6 in,
which is taller than the housing. It fits because the cover over the
housing is larger again, with about an inch to spare, so the housing
itself can grow half an inch.

The dash side needs a **3D scan** to produce a STEP file; the curves
are not measurable by hand. The panel side does not — Waveshare
supplied both a drawing and a 3D model.

### Speedometer
- **Two scales printed at once.** mph outer in white to **130**,
  numbered every 10. km/h inner in **amber** to **200**.
- An **amber 55** between 50 and 60 — the old US national limit,
  marked on the face. It rides on the inner ring.
- Mechanical odometer drum, white digits, **tenth on an orange drum**.
  Trip below it. Reset knob bottom right.
- "UNLEADED FUEL ONLY" printed beside the knob.

**The dual scale is better than what we do now.** We convert and
relabel, so a km/h driver never sees mph again. The factory just
printed both. Worth copying.

### Tachometer
- Counts **0–8**, `x1000r/min` underneath.
- Band starts about **6.5** and runs past 8, and it is **orange, not
  red**.

### Fuel and temperature
- **One combined unit**, not two gauges.
- Needles pivot at the **outer edges and sweep inward** — this is the
  '88–89 arrangement; '86–87 pivot centrally and sweep out.
- F and E on the left with the pump icon, H on the right.
- Red marks at the **bottom** of the fuel arc and the **top** of the
  temp arc.

### The telltale row, read off the real cluster

Taken down from the owner's own housing, 2026-12-30. **Twelve
squares in two rows**, which settles the count the forums only ever
agreed nine of - the other three are blank on this car, which is
presumably why nobody could name them.

**Row one, eight across:**

| | |
|---|---|
| 1 | *(blank)* |
| 2 | *(blank)* |
| 3 | battery |
| 4 | oil |
| 5 | brake |
| 6 | seatbelt |
| 7 | cruise control |
| 8 | *(blank)* |

**Row two, four across, directly below the first:**

| | |
|---|---|
| 1 | high beam |
| 2 | turn left |
| 3 | turn right |
| 4 | fuel |

**All twelve sit at the top of the cluster** - two rows together,
not one row up and one somewhere else. Four slots a side in the top
row, two a side below it.

### What goes in them is open

The list above is what Honda put there. It is not what FRANK has to
put there, and the owner said so directly: *"we can switch some of
those for other ones. Because like the oil is already not oil. The
coolant is already there. The fuel is already there. So we can get
rid of the fuel up top and put something else. And then the ones
that were blank, we can replace them for extra lights."*

Which is right, and the reason is this cluster's own geometry rather
than taste. **Four of the twelve are already drawn on the dials** -
fuel and temperature on the right-hand gauge, and the warnings that
ride with them. A lamp repeated two inches above the gauge that
already shows it is a slot spent saying nothing new.

So the row has **up to seven slots genuinely free**: the three blanks,
plus whichever of fuel, oil, coolant and battery turn out to be
duplicated by the dials.

**Candidates with a real signal behind them**, which is the only
list worth choosing from: check engine, maintenance, SRS/airbag,
ABS, ECU link, low beam. Everything else in the catalogue is either
already on the dials or has nothing feeding it - and per the standing
rule, a lamp with no source does not get drawn at all.

**Worth noting:** no check engine lamp in the stock row. On a car
whose ECU reports one, that is a slot the original did not need and
this one does.

**The three blanks stay blank until something real fills them.** A
square drawn and never lit is furniture pretending to be an
instrument.

**The three blanks stay blank**, and that is the honesty rule rather
than laziness: a square with nothing behind it is not a lamp, and
drawing one that never lights would be furniture pretending to be an
instrument. The real cluster has them because Honda built one housing
for several markets and trims.

Note what this row does NOT contain: no check engine lamp, which the
research expected. If that is right it is worth knowing, because
FRANK draws one and the K24 certainly has one to report.

### Colours
- Face is a **dark warm grey**, not black. `#2a2724`.
- Numerals **white**.
- Needles a **warm off-white** — the owner picked `#F5EFE3` from five
  candidates, rejecting pure white as "too blech".
- High beam **blue**, turn arrows **green**.
- Unlit telltale squares a **dark maroon**.

**Why maroon, and it matters for drawing:** the owner's insight. The
stock lamps are a white bulb behind a coloured lens. Unlit, you are
looking at the lens itself. So an unlit telltale is not neutral grey
— it is its own colour at low value. Our `COLORS.lampOff` is one flat
tone for every lamp; the stock look tints each one toward its own
lens.

### Night illumination
**Green.** Sourced from an owner describing his dash as "stock green"
before converting it. This settles the night-mode glow colour.

---

## Decisions taken on the call

### No Prindle stack
He liked it until the comparison, then reversed: *"the more I think
about it, the more it doesn't make sense to have it there."* A manual
cluster has no selector stack; there was nothing to select. The gear
is a plain numeral in that spot, not too big.

Superseded the earlier plan, which had the engaged gear lit in a
vertical **R N 1 2 3 4 5** stack as a callback to P R N D4 D3 2.
Recorded because the reasoning behind the reversal is the useful part:
a callback to a thing the factory built only works if the factory
would have built it for *this* car.

### Needle colour
**`#F5EFE3`, warm white.** Picked from a swatch sheet rather than
from an adjective.

### New or aged — a setting
Both, the owner's choice at runtime. His reasoning: *"it might just
be a mood for the day of just having the dash look old instead of
new."*

Worth noting that **every "old white" in any photograph is 36 years
of UV**, not what Honda fitted. So the two presets are:

| preset | what it is |
|---|---|
| **New** | as it left the factory. Needles `#F5EFE3`, numerals near-white |
| **Aged** | as a sunned car reads today. Everything shifted warmer and duller |

**Scope: palette only, not texture.** Aged means the whites go
toward bone and the face dulls — a colour shift across the needles,
numerals, lettering and face together. It does **not** mean drawn
scratches, uneven yellowing or lens haze. Those are texture work,
they fight the no-blur and cheap-rendering rules, and on a Pi driving
1920×720 they are exactly the cost nobody budgets for.

**Watch the setting count.** This is the second look-toggle for one
cluster, alongside words-or-symbols, and they multiply into a matrix
rather than adding. #163 deleted five settings that nothing read. If
a third appears, the right move is probably one "finish" preset
rather than three independent switches.

**Not drawn yet — wants his eyes.**

### Words or symbols — a setting
The stock cluster **mixes them**: BRAKE and CRUISE CONTROL are
printed words in boxes; engine, battery, oil, high beam, turns, seat
belt and fuel are symbols.

The owner's reasoning for making it a choice: *"especially if you
don't know what the hell that picture is."*

**Two coherent presets, not a free choice per lamp:**

| preset | what it does |
|---|---|
| **Stock mix** | words where Honda printed words, symbols elsewhere |
| **All ISO** | what Track does today |

**"All words" is not an option** and should not be offered. Only two
or three lamps ever had text; the rest would need words Honda never
printed, which is not the factory look — it is a third look nobody
asked for.

Proposed defaults: the Neoclassical opens on **Stock mix**, Track
stays **All ISO**. Both clusters read the same setting, per the
standing no-divergence rule.

The trade is genuine and that is exactly what makes it a setting
rather than a decision: a symbol you know reads faster at a glance,
and a word needs no learning at all. Note this does **not** reopen
#150 — words for BRAKE are English, not a private vocabulary.

**Not drawn yet — wants his eyes.**

### The odometer sits under the needle
Between the hub and the numerals, with the needle passing **over** it,
because that is how the original reads. Draw order is the mechanism:
odometer at `CY - 26` and trip at `CY + 84`, both drawn before the
needle.

### Night mode
Off the `headlights` signal: numerals and needles take the green
glow, background goes dark. Same signal that raises the car graphic's
pop-up headlights in the Comfort plan — one signal, two behaviours.

---

## Settings this pass needs

### `speedo_max` — **built**

The speedometer reads `speedo_max` through `speedoScale()`, honours
`units_speed`, and converts at the point of display rather than
storing per-unit.

The reasoning behind the default is worth keeping whole, because it
is an honesty argument rather than an aesthetic one.

**Default: 160.** 140 was proposed first on the grounds that it
wastes less sweep. The owner rejected it: **a dial that stops short
of what the car can do is a lie of exactly the kind this project
keeps removing.** Peg the needle at 140 while the car is still
accelerating and it reads as a limiter — the dash claiming a governor
that is not there. *"Don't want to tell any lies, so let's just tell
them up front."*

160 is also the number Honda themselves printed on the car this
engine came out of: the 2004–08 TSX speedometer runs 0–160. So it is
a callback to what is actually in the bay rather than to the A20 the
shell was born with.

**It lines up with the tach for free.** A TSX owner's explanation for
the 160 was that it matches the rev counter tick for tick, where 140
would leave the two gauges uneven. With `tach_max_rpm` defaulting to
8000 and the speedo numbered every 20, both dials carry eight
intervals. Two round gauges side by side with matching tick counts is
most of what makes a cluster look deliberate.

### Gear count — still outstanding
`MAX_FORWARD_GEARS = 6` is a hardcoded constant in
`backend/hondata_can.py`. Make it a setting.

**Auto-detection does not work, and the reason is worth keeping.**
KPro does not sense the gear — it *calculates* it from the rpm/speed
ratio against a table configured in KManager. Our own comment says
so. The owner's KPro came out of an RSX, so until that table matches
whatever box goes in, **every forward gear it reports will be
wrong**, and `translate_gear` will not catch it: it rejects
*unrecognised* raw values, and a wrong-but-plausible gear passes
every check we have.

Neutral and reverse are different — they come from real switches on
the box, and the ECU overrides its calculation when either closes.
**So N and R are measured; 1..n are inferred.** The dash currently
treats all of them as equally real.

The weaker objection also stands: highest-gear-seen is a floor, not a
count. A drive that never leaves 4th would have the dash conclude
4-speed and then revise itself. A number that changes its mind is
worse than one that is merely wrong.

**So: the setting is the truth, the observation is a check.** Told
five and then see a six, say so — either the setting is wrong or the
ratio table is. Same "learn once, then verify" shape as the source
discovery plan.

One display consequence: a 10-speed needs two digits where a 5-speed
needs one. Size for it at the start.

---

## Still visibly wrong on the built cluster

- Numerals crowd at 90/100.
- The dials sit high, with dead space below them.
- **The telltale row across the top of the real housing is not drawn
  at all.**
- The car-model box is drawn and held empty, waiting on the Meshy
  download.

Known and inherited from the Default Layout: **the needle crosses the
numerals** at some angles, which can make `8` read as `0`. Fixing it
means moving the numeral radius or the needle length — a look
decision, so it belongs in this pass.

---

## What the research could not settle

A background search covering parts catalogues, auction records and
owner forums answered the structural questions and almost none of the
visual ones, because it could not see photographs. The owner's own
photo closed most of that gap. What it confirmed and is worth keeping:

- **The '89 LX sedan had a tachometer** — part 78125-SE3 is listed
  for every sedan trim across four model years. No source anywhere
  says a US third-gen trim lacked one.
- **For '88–89 four-doors every trim shares the same cluster
  hardware**, so an LX cluster and an SE-i cluster are the same
  parts. There is no LX-versus-LX-i styling decision to make.
- **'86–87 differ** — the LX-i used a different speedometer head from
  DX/LX. What differed is unestablished. By '88 the split is gone.
- **Sedan, coupe and hatchback use different speedometer heads and
  cases.** Do not use coupe photographs as reference for a sedan.
- Two suppliers, **Nippon Seiki and Denso**, named at the bottom of
  the speedometer face.
- **Twelve indicator squares.** Nine identified: engine check,
  battery, oil, high beam, hazard, parking brake, low fuel, left and
  right turn. The remaining three are disputed on the forums.
- The **1986–89 owner's manual** would settle most of the remaining
  detail at once. Online archives start at 1990; a reprint is sold by
  Faxon Auto Literature.

---

## What the Default Layout actually got

Recorded here so nobody reads this spec and assumes the Default
Layout is waiting for it. It went a different way, over roughly
twenty PRs on 28–29 December:

- The **Twin Ring** rebuild: two large dials with NSX-style round
  side gauges (coolant and oil left, fuel and battery right), each
  carrying the warning its own thresholds used to raise.
- A **bottom band** reusing Track's lower zone — media slot, trip
  block, notification slot, Android Auto mark — with the clock moving
  between the centre and the media column depending on whether a
  phone is connected.
- **Warnings printed on the speedometer face**, Honda 10th-gen style:
  the centre of the dial fades, the ISO symbol and the words appear,
  the numerals stay bright and the needle tip shows past the fade.
  See the notes in `cluster/gaugeNotice.jsx`.
- **Quarter marks** on the fluid gauges, ISO symbols under the needle
  pivots, telltale slots between the side gauges, arrows on the gear
  line.
- A **startup self-test**: needles sweep, every telltale lights.

None of that moves this spec. The Neoclassical remains three dials.

## Measurements taken 2026-12-31, after midnight

Read off the real cluster with a tape, over voice, in one sitting.
Recorded here as inches, which is how they were measured. The layout
code turns inches into pixels with one factor, so these stay the
source of truth and the pixel figures are derived.

### The car slot (the "window" below the gear)

The empty box held open since #240. It is NOT a rectangle.

| part | measured |
|---|---|
| top edge | 3/4 in |
| bottom edge, corner to corner | 2 in |
| height | 1 1/4 in |
| bottom edge | an arc, not a straight line |

> "The window is more of a trapezoid, but then at the bottom it
> turns into an arc instead of a straight line."

**The bow depth is NOT measured.** The bottom edge sits at an angle
on the real part and a tape would not reach it squarely. The code
guesses 1/8 in and says so in a comment. That figure is the one
thing on this face that is not his tape, and it wants checking
against the panel before anyone trusts it.

A correction worth recording: the bottom was first read as 1 in,
from a tape held 1 to 3. It is 2.

### The fuel and coolant arcs

Mirror images of each other, so one set of numbers covers both.

| part | measured |
|---|---|
| hub centre to the furthest edge of the arc | 1 in |
| hub centre to the middle of the arc | 1 in |
| height of the arc | 1 1/4 in |

The first two being **the same number** is the whole answer: an arc
equidistant from a point at its ends and at its middle is a circular
arc about that point. So these are not bowed curves needing control
points - they are plain circular arcs of radius 1 in, centred on
each needle's own hub.

The height then pins the sweep. A 1 1/4 in chord on a 1 in radius
gives a half-angle of asin(0.625) = 38.7 deg, so the arcs sweep
about 77 deg. That is an ordinary gauge sweep, which is a good sign
the three numbers are consistent rather than three guesses.

He expected this to be the hard one: "there are arcs too, so really
don't know how we're gonna go about that." Two radial measurements
settled it.

### The pivot, and one number that described two gauges

A fourth measurement arrived after the three above: **15/16 in**,
given as "how far apart they are from each other".

Read as the spacing between the two **hubs**, it puts the pivots
just under half an inch either side of centre, with the needles
sweeping outward. That version was built and rendered. A reference
photograph of the same cluster then showed the pivots out on the
**rim**, needles sweeping inward, which is what the file had before.

Read as the gap between the two **arcs** at their closest, it fits
the photograph exactly and derives the one number nobody had
measured. Each arc's nearest point to centre lies `LEN` from its own
hub, so that gap is `2 * (PIV - LEN)`:

    PIV = LEN + (15/16)/2 = 1 + 0.469 = 1.469 in

That is within 2% of the `R_FT * 0.80` that had sat in the file as
a guess. The guess was nearly right. It is now a consequence of the
tape instead of a coincidence, and it moves if either measurement
is revised.

**The lesson is not that the measurement was wrong - it was exactly
right.** The same number supported two completely different gauges,
and nothing in the number said which. Only asking *which pair of
points the tape spanned* told them apart. The next measurement will
be ambiguous in the same way, so the question to ask with any
distance is what it was measured between, not how long it was.

### Two things that still do not reconcile

Recorded rather than resolved, because splitting the difference
between two honest readings produces a number neither of them
supports.

**The slot's base.** Measured at 2 in, from a tape running 1 to 3.
But the slot's sides were also measured at a quarter inch inside
the E and the C, and those letters are 144px apart on the panel -
so a quarter inch inboard of each leaves room for about 1 in, not
2. The reference photograph reads about 1 in as well. The build
uses the 2 in as measured and the base currently overhangs both
letters.

**The arc ends.** The build puts them 1.38 in apart; the photograph
reads about 1.47. That one is within the photograph's own error -
it is shot slightly off-axis and the foreshortening runs the right
way - so it is noted, not chased.

### Not yet built

The tick marks. Described as three on the fuel arc (one red at the
bottom, two white) and four on the coolant, running **radially**
back toward the hub rather than along the arc, with the red one
standing slightly off the arc - under 1/16 in - rather than
touching it. The white ones are integrated into the arc itself.

### Corrections from the second pass

**The slot's height: 1 1/4 in -> 1 2/16 in.** Re-measured straight
down the centre, deliberately, after the first reading. The second
reading is the one in the build. Worth noting the first reading
matched the arc's height exactly, and they are different objects -
two numbers that happened to land close. If the layout had shared
one constant between them for tidiness, this correction would have
silently moved the arcs too.

**The 15/16 in, settled.** "The middle of the two gauges - the
highest point on the arc - the difference between the two." That is
the gap between the arcs at their closest approach, which is how
the build already used it. The pivot derivation stands.

### The second ring

Every dial has two rings: the outer bezel, and a second circle
**3/16 in inside it**, measured as the band width on one side. It is
a step up in the real part, bringing the face forward so it sits
flush in the housing.

Two consequences, and they are easy to get backwards:

1. **The bezel is the datum.** Every figure recorded here was taken
   from the outermost perimeter, because that is what the tape was
   held against.
2. **Nothing on the face crosses the second ring.** "Everything is
   within that second ring." So anything positioned relative to the
   edge is positioned relative to the RING, 3/16 in further in.

The car slot sits 1/16 in inside the ring - which is 1/4 in from
the bezel, not 1/16.

### The letters sit BELOW the arcs, not inside them

The single most expensive mistake of the night, and a drawing error
rather than a measurement one.

F, E, H and C were placed radially, at `LEN + 26` from each hub,
which reads as "just outside the arc". That is wrong on this gauge:
the needles sweep INWARD, so radially outward from a hub points at
the middle of the dial. Every letter landed inboard of its own arc,
in the centre of the face.

The visible symptom was the **car slot** appearing to swallow the E
and the C. The slot's measured 2 in base was blamed. It was held at
1 in for two rounds, with the photograph and a clearance
measurement both seeming to agree, and a re-measure was about to be
requested - all to compensate for a fault somewhere else entirely.

> "The letters sit at the bottom of the gauges. They don't sit on
> the inside of the gauges. That's why they're getting in the way."

With the letters at their arc ends - F and H above, E and C below -
the 2 in base fits with room to spare. **The tape was right and the
drawing was wrong**, and the drawing error was quietly rewriting
the tape.

Guarded by a test that asserts all four labels and both symbols are
placed off the arc ends, and that no radial placement exists on the
face. Nothing caught this before that test was written.

### The slot's base rides the rim

> "It's doing this weird tapering away from the circle. It rides
> along the circle, almost like a parallel."

The base is an arc **concentric with the dial**, at a fixed radius
inside it - not a curve with a bow of its own. Drawn as a quadratic
it had a curvature unrelated to the dial's and drifted away from
the rim toward the corners.

This retires `CAR_SLOT_BOW`, the one figure nobody could measure,
the real edge sitting at an angle no tape reaches squarely. It
never needed measuring: the curvature was the dial's, and the dial
is measured. **A guess can disappear by finding the rule behind it
rather than by pinning the number down.**

One consequence worth stating. The height was measured "straight
down the centre", so it runs from the top edge to the base's
LOWEST point, not to its corners. Drawing it from the corners makes
the slot short by the sagitta - about 50px here, a third of its
height.

## The speedometer counts in tens, and why that took a parameter

The owner, reading his own cluster: *"this speedometer, unlike the
other ones, goes in increments of 10 ... 10, smaller tick
representing 15, then 20, smaller tick, 30"*. Sixteen numerals to
160, minor tick on every five.

`speedoScale` was returning eight, because of this:

```js
const MAX_INTERVALS = 9;   // numerals collide at the 56px pod
```

That cap is **right for the Default Layout**, whose pods are 56px
across. The '89 speedo is 620px. One layout's crowding limit had
become every layout's.

It is now the last argument of `speedoScale(maxMph, unit,
maxIntervals)`, defaulting to nine. The '89 passes sixteen.

Passing the *ceiling* rather than hardcoding step 10 matters: a
metric dial counting in tens runs to 260 in twenty-six numerals. The
snapping logic still picks a round step per unit — and at the finer
ceiling km/h got **more** accurate, landing on 20s to a top of 260
against a true 257.5, where nine intervals overshot to 270.

## One measurement, two dials, and only one of them it described

The 0.23in numeral cap height was measured off the **tachometer**,
scaled against its known 3¾in face. It was then used on both dials.
At 48px in 60px of arc the speedo ran 70-80-90 together at the crown.

The instinct is to nudge the number down. The geometry says
something stronger: **the real part cannot have equal numerals
either.** Both dials sweep 240°. The speedo fits sixteen numerals
where the tach fits eight, so each one gets half the room.

So numeral size is fitted per dial and *capped* by the measurement:

```js
export const numeralSizeFor = (r, count, measured) => {
  const slot = (r - NUMERAL_INSET) * (SWEEP * Math.PI / 180) / count;
  return Math.min(measured, Math.floor((slot * 0.85) / (0.56 * 3)));
};
```

The tach is under its ceiling and keeps the measured 48. The speedo
takes 30.

This is the third time a measurement has turned out to describe a
different object than the one it was applied to — after the 15/16in
that was read as hub spacing, and the 2in slot base blamed for
mispositioned letters. The tell is the same each time: the number is
right, and the thing it is attached to is wrong.

## The 55

Its own colour, `#FFCC33`, brighter than the ring's `#E8A33D` — it is
not part of that scale. It is the old federal limit, marked so it can
be found without reading the numerals around it. Sized between the
two scales: *"a bigger text than the smaller numbers"*, still smaller
than the speed numerals.

## The tilt belongs to the speedometer alone

The 268-degree sweep is shared. The 5.7-degree rotation is not.

It was applied to every dial on the strength of reading the
photograph: the tachometer appeared rotated the same way by about
five degrees, and this file said so. The owner, looking at the real
part: *"that rotation we did on the speedometer was only for the
speedometer, not for the tachometer. The tachometer needs to rotate
back to where the four is centre."*

That photo reading was taken off the dial furthest from the lens,
in a picture shot at an angle, and **it agreed with what I already
believed** — which is the whole reason it was convincing. A
measurement that confirms the thing you just decided deserves more
suspicion than one that contradicts it, not less.

The test of a square dial is a plain one: 4 of 8 sits at the crown,
and 0 and 8 sit at the same height.

```js
const sweepStart = (tilt) => 90 + (360 - SWEEP_SPAN) / 2 + tilt;
export const angleFor = (v, max, tilt = SWEEP_TILT_NONE) => ...
```

The default is the design decision. Tilt-by-default is how every
dial ended up rotated off one reading of one photograph; now a dial
carries its own tilt or it is square. Everything drawn in the
speedometer's frame — the ring, the dots, the 55, the needle — has
to be handed that tilt, because tipping the scale and leaving any
one of them behind points it at the wrong numeral.
