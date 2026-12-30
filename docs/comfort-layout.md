# Comfort (Twin Ring) — the centre screen idea

Design notes for a centre column between the dials. **Nothing here is
built, and it is parked** — the owner's call on 2026-12-27: finish the
Default Layout first, keep this as a plan.

Companion to `project-state.md`, which carries the state of what
exists.

Last updated 2026-12-28 (just after midnight).

**Note on the name:** this was written when "Twin Ring" was an unbuilt
layout G. The Twin Ring has since been built and *is* the Default
Layout. What remains unbuilt is the **centre column** described here —
the notification centre between the two rings.

---

## What it is

The owner's name for it is **Comfort**. It pairs with Track, and it
matches the Comfort / +R mode thinking already recorded under *Modes*
in the state doc.

**Worth watching:** Comfort is both a layout name and one of the two
proposed *modes*. Those are different things — a mode is about what
the dash prioritises, a layout is about where things sit — and the
shared name will eventually need untangling or deliberately merging.

## Where the idea came from

The owner's own framing: some cars put a notification centre between
the gauges, showing the vehicle, the map, Android Auto, and messages
like door ajar above or below it. He connected it to the **2002–2008
Acura TSX**, whose analogue cluster had a separate centre screen for
exactly this — minus the vehicle graphic.

## The centre column, top to bottom

| | what | notes |
|---|---|---|
| 1 | digital speed | between and above the rings |
| 2 | now playing | the owner put the song above the vehicle |
| 3 | **the main view** | nav or vehicle — see below |
| 4 | range / average | "fuel range and stuff", below, or under a gauge |

**330px wide, not 386.** The first draft overlapped the tach's redline
numerals by 8px and the speedo's 40 by 4px. The numerals sit *outside*
the rings in this layout, so they reach further toward the centre than
they appear to — measured off the ring geometry rather than eyeballed.

The mockup of this is `comfort-centre.png`, sent in chat 2026-12-27.
Its **styling is placeholder and deliberately not the intended look**
— see *Styling direction* below.

## How the vehicle view behaves

The first proposal was two states: a nav view normally, swapping to a
top-down car when something opens. The owner improved on it after
looking at what shipping cars do — **BMW rotates the car** to face the
open side rather than going overhead.

The agreed shape is a hybrid, and the rule is about what can be seen:

- **Navigating** — the driver's car at the bottom of a road that
  narrows toward a horizon, turn arrow ahead of it, distance and
  street name above.
- **One side open** — rotate the car so the open panel faces the
  viewer. Keeps the car recognisable as *a car*, which an overhead
  outline is not.
- **More than one side, or everything open** — drop to top-down,
  because no single angle shows both flanks at once. The owner's own
  example was cleaning the car with all the doors open.

So top-down is the fallback for when rotation cannot answer the
question, not the default. A 3/4 view that silently fails to show a
far-side door would be the dash claiming that side is shut.

## The road is not 3D

A flat trapezoid with dashes spaced so they bunch toward the horizon.
No renderer, no shader, no per-frame geometry — the Pi is driving
1920x720 and already gives up frames to things far cheaper than this
would be.

The same thinking applies to the rotating car: a small set of drawn
angles, not a model being rendered.

## How the manufacturers do it, and what we do

Asked directly whether the car in a modern infotainment screen is live
3D or pre-rendered pictures, the answer is **both, depending on the
car**. GM (Hummer EV, recent Cadillac) runs Unreal Engine; Tesla's and
Rivian's car views are real-time 3D as well, which is why the car turns
smoothly and the doors swing. Older and cheaper systems pre-render a
set of angles and flip between images.

Those cars have dedicated graphics hardware. The Pi 5 shares one GPU
with the cluster itself, so live 3D would be bought out of the gauges'
frame budget — and no third-gen Accord model exists to run anyway, so
one would have to be built regardless.

**So: if a model is ever built, build it once and pre-render the angles
to frames.** That gets the Cadillac look without running 3D live, and
it collapses back to the same flipbook the rest of this plan assumes.

## The car graphic

Not a 3D model. A flat drawing, which is cheaper to run and easier to
get right.

FRAN herself is a stripped shell and no use as a reference right now.
That does not matter: **a top-down outline of a third-gen Accord sedan
is a third-gen Accord sedan**, so a factory drawing, an old brochure,
or a clean photo of someone else's '89 all work as reference.

**Her colour is YR-89M, Honey Beige Metallic** — a Honda and Acura
code of the era, also found on the '88 Civic and on the Integra and
Legend around 1989–92. **She has no rear wing.**

### The reference, as it now stands

Settled 2026-12-28. Three images were collected first, and one of them
was the wrong car:

- **Front 3/4 and rear 3/4 from the left** — auction photographs of
  third-generation (CA) Accord sedans. Both correct. Together they
  cover two of the four corner views; mirroring gives the other two.
- **A four-view line drawing** that turned out to be a **fourth-gen CB
  Accord, 1990–93** — 2,720mm wheelbase against the third-gen 2,600mm,
  which is 107.1in against 102.4in. Nearly five inches, so a visibly
  different car. Discarded.

Then the owner found the real thing: the **1989 Accord service manual
supplement**, 116 scanned pages, a genuine Honda publication.

**Page 3-24, "Body Specifications — 4D Sedan"** is the drawing this
project needs: top, side, front and rear, to scale, dimensioned in mm
and inches, wheelbase printed as **2600 (102.4)**. The four views sit
rotated 90° on the page; a straightened sheet was built from it and
sent to the owner as `accord-3rdgen-bodyspec.png`.

Printed on it: length 4535 (178.5), 4565 (179.7) on KW models, width
1695 (66.7), height 1355 (53.3), tracks 1475 front and 1480 rear.

**The side view already draws each door, the hood and the trunk as
their own closed outlines.** That is the per-panel structure the whole
vehicle view depends on, and Honda's draughtsman did it for us — the
exact thing `cppqtdev/Tesla` lacked.

Also lifted from the book: **page 3-27, the Frame Repair Chart**, sent
as `accord-3rdgen-frame-repair-chart.png`. Nothing to do with the
dash, but it is the underbody measurement set a body shop uses to
check a shell is square, and FRAN is a stripped shell heading for
suspension and then paint.

### The one gap: the nose

The supplement is a **European-market book** — its Design
Specifications pages are headed "European Model" — so the front view is
drawn with **fixed rectangular headlights**. A US-market 1989 Accord,
which is what FRAN is, has **retractable pop-up headlights**; the
owner's own photograph shows them clearly, down, with the body-coloured
cover and its shut line above the corner lamp.

Top, side and rear carry across directly, since it is the same body.
Only the front face needs redrawing, from the photographs.

**Decided 2026-12-28 — the pop-ups animate.** The dash already carries
a `headlights` signal in its catalogue, so the car graphic **raises its
headlights when the lights come on**. The owner's answer when asked was
that it was a given. One extra shape state in the front and corner
views, and close to free.

Note it inherits the honesty rule like everything else: with
`headlights` unavailable the covers are drawn **down**, because down is
the car's resting state and not a claim about the switch. If that ever
reads as a lie, the answer is to dim the whole nose, not to invent a
third position.

### How the tracing gets checked

The owner asked a sharp question: will tracing this run into the same
trouble as the ISO icons, where the check-engine glyph took six
attempts?

**Mostly no, and the reason is what went wrong then.** Those icons were
drawn from memory and description with nothing to line up against, so
there was no check that could fail — the same defect class as every
other false-passing assertion in this project.

Here there is a real drawing. So the check is: **lay the tracing over
the source at the same scale and look at where they diverge**, rather
than trusting the eye. That is a check that can actually fail, and it
is the one to use.

The straight views should be the easy part, since a factory drawing is
already just lines. **The corner views are where it could get hard
again**, because they come from photographs — perspective, reflections
and shadows all blur where a panel's true edge is. That is also the
strongest argument for the pre-render route above: angles that come out
of a model never have to be hand-traced at all.

### What may be traced

The owner found a paid 3D model whose preview renders show the car from
every angle. Those renders are the seller's own work, and not buying
the model does not make them free to trace; looking at one to
understand a shape is a different act from reproducing it.

The framing to work from: **what this project takes from a reference is
the car's geometry, which belongs to nobody.** That applies to the
auction photographs as well — a photograph is its photographer's work,
so the thing to lift is the outline of a Honda, not the photographer's
framing, angle and light. An orthographic factory drawing is the best
source precisely because it is almost pure geometry.

**His own Meshy render** (made from a photo found online) is low-risk
for a personal build. If the dash is ever sold, redo it from his own
photographs of FRAN.

## On borrowing from other projects

The owner asked whether other people have solved this and whether he
can use what they did. Worth recording how that was left, because it
will come up again:

**Ideas are free. Code and artwork are not.** A public repository is
not public domain — the licence file decides. MIT and Apache need the
credit line kept; GPL would require this project's own source to be
open if it ships, which matters given the mass-production thought;
**no licence at all means no permission**, so such a repo can be read
and learned from but not copied. 3D car models usually carry their own
separate licence, often stricter than the code around them.

The owner's position, and the right one: take the approach, write our
own. Rotating the car and falling back to top-down is an idea, and
ideas are fair game.

**Checked and rejected: `cppqtdev/Tesla`** (2026-12-27). MIT licensed,
so the licence was never the problem. It has **no door, hood or trunk
logic at all** — zero matches across every QML and C++ file. Its car is
a flat Figma export whose only ids are auto-generated gradient names,
so the only state it can show is a whole-image swap between light and
dark plus a headlight glow overlay; there is even an "open" button with
no handler. It is Qt/QML rather than web besides. The useful part is
that it **confirms the approach**: a car exported flat can only ever be
swapped wholesale, so per-panel lighting has to be authored
panel-by-panel from the start.

Search terms that were suggested if he goes looking: *digital cluster
door ajar*, *instrument cluster Qt*, *car HMI dashboard*, *vehicle
status door open*, with *react* or *QML* appended. GENIVI and
Automotive Grade Linux both have open cluster demos.

## Signals: what this needs that does not exist

**No door, hood or trunk signal exists in the backend at all.** The
only BODY_GPIO entries are `turn_left`, `turn_right`, `headlights`,
`high_beams`, `brake_warning`, `abs_warning`, `airbag_warning` and
`ac_on` — all "not yet wired".

For the doors, the mechanism is in the owner's favour. A Honda door
jamb switch of this era is a single-wire plunger that **grounds
through its own body** when the door opens; the dome light is the
load. So each door already has a switch, and a wire from each one to a
GPIO pin with a pull-up gives a clean per-door signal.

The catch: those four switches feed **one shared dome-light circuit**.
Tapping that circuit gives "a door is open" and not *which*. Per-door
needs each switch run separately — four wires, not one.

**Hood and trunk have no switch at all** on an LX of this era; those
came with the alarm packages. Both would need a plunger switch added,
which is a few dollars each and a bracket.

So: the drawing is easy and the signal is the whole job, exactly as it
was for the turn signals. Note that the rotate-to-the-open-side
behaviour **needs per-door wiring to work at all** — with only the
shared dome circuit there is no side to rotate toward.

## Styling direction

**OEM plus** — looks like Honda built it, only better. The owner
raised this after the first mockup, which was deliberately generic
dark-modern and should not be taken as the intended look.

Related, and distinct: **the Default Layout should lean toward the
actual 1989 Accord cluster**, so it does not feel foreign when the
dash goes in the car. Track is allowed to be the loud one.

## Parked: vehicle selection at first setup

The owner's idea, explicitly for after the current work: when the Pi
is first set up, pick your vehicle. That choice would drive the car
graphic in the centre view and the cluster the dash starts on, with
customisation from there.

His reasoning was mass production — somebody else's car is not a 1989
Accord, and the centre view only works if the car on screen is theirs.
Recorded rather than planned; it touches the signal catalogue, the
registry and setup, and none of that is worth designing until the
dash itself is finished.

## The notification slot — since built

Separate from this layout and discussed just before it; **shipped in
#194**. A message slot in the dark band under the dial on the Track
cluster: a flat dark wash over that section, like the settings screen,
the message fades in and back out, then the section returns to normal.
No blur — a flat scrim, per the standing rendering rule.

The owner's constraints, all honoured: it must not block the area for
long, since a door ajar or an unfastened belt is a temporary state; it
fires **randomly and not often** rather than on a timer; and until
something real feeds it, it runs **in simulation only** so the
behaviour can be seen on the bench.
