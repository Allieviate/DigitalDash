# FRANK — project state and backlog

Running record for the digital cluster in FRAN (1989 Accord LX, K24A2,
Hondata KPro, Raspberry Pi 5, 12.3" 1920×720 panel).

Read this first in a new session. Last updated 2027-01-01.

Method lives in `verification-lessons.md`. This doc is state.

---

## Where it is now

Repo `Allieviate/DigitalDash`, branch **`Version-3`**, all PRs merge
there directly. Latest merged: **#278**; this record is #279.
Nothing open.

**Five commits on this branch have no PR behind them, and all five
are from 2026-12-31.** `1515b1b` is the first change to the cluster
itself ever to land that way; `0c75840`, `5eb3c48`, `17d634e` and
`8b8e32e` are docs. Until this week every change reached this branch
through a PR. Recorded because a change nobody reviewed cannot be told
from one that was by reading the log.

Suites: frontend **1665** across 93 suites. Backend **561**, plus 2
skipped. Both were run for this entry rather than read off a commit
message.

**Three clusters are built.** The *ids* are `classic`, `hybrid` and
`neoclassical`, deliberately unchanged since #164 renamed the labels.

| cluster | what it is |
|---|---|
| **Default Layout** (`classic`) | the Twin Ring — two large dials. First in the picker |
| **Track** (`hybrid`) | S2000 crescent tach over an FL5-style valley. `DEFAULT_CLUSTER_ID` |
| **Neoclassical '89** (`neoclassical`) | the three-dial '89. Built #240, measured off the parts in #247, needle redrawn through #254, face rebuilt off the tape through #272, telltale row built #273–#277 |

The Default Layout being first in the picker is display order only;
both halves are pinned by tests, because deriving the default from
`CLUSTERS[0]` would move the car onto another cluster as a side effect
of reordering a list.

**Android Auto runs on the Pi**, feeds turn-by-turn and media into the
cluster, and hands the screen back and forth both ways. Both proven on
hardware. **Wireless Android Auto also works.**

**The settings menu has been audited end to end and largely rebuilt.**
Units are per-quantity and reach the dash; thresholds are canonical;
brightness no longer dims the warning lamps; controls with nothing
behind them say so.

**Three guards now hold the clusters in step**, each declaring its
exceptions with reasons and checking the declarations are still true:

| guard | holds |
|---|---|
| `settingsByCluster` | every key in `DEFAULT_SETTINGS` reaches both, or says why not |
| `lampTablesAgree` | the two lamp tables say the same thing |
| `sharedBehaviour` | which modules each cluster must reach |

All three read the **import graph**, not the folder a file sits in —
`lib/importGraph.js` records why.

**The cluster runs a self-test at key-on** (#233, #239, #245, #251,
#255–#257): needles sweep, segmented bars run their fill up and back,
Track's crescent tachometer sweeps, the shift lights run up through
the rev range, and every telltale lights — on the real instruments, on
both clusters. Boot reaches the dash at **7.5s**, self-test done by
**9.0s**, plus the 800ms #252 added by holding the lamps until the
needles have arrived.

**It can be asked for now** (#255): a *Run bulb check* control on the
About page reruns the whole sequence on the mounted cluster,
parked-only. It reports how many clusters picked it up, so "nothing
happened" is distinguishable from "nothing was listening". The startup
check happens once, seven and a half seconds into a boot, and is over
in under three — every observation of it used to cost a reboot.

**The dash has a WebSocket** (#217) — it had never used one; the
handshake was answered 404 and the frontend polled sixty times a
second. **Needs an install on the Pi** — see *Owed on the Pi*.

**The odometer counts** (#193). It never had, at any point in the
project's life.

**The telltales are ISO 7000 symbols**, from a cleaned 174-symbol
library. Thirteen are drawn as components; the rest are artwork with
no component yet.

**The '89's telltale row is built** (#273–#277) — twelve lenses in the
band the dials were shrunk to make, sized off his tape at half an inch
and given their proportion by a photograph. They are lenses rather
than icons: the square carries the lamp colour and the symbol is
masked out of it in near-black, which is how the part works. Every one
of the twelve carries a lamp; seatbelt, door and cruise are faint
rather than absent, because *not yet* and *can't ever* are different
things. Seen in a container only.

**A scan tool is half built.** The DTC decoder and the policy gate are
merged; no transmit path exists yet, so TX on `can0` is still zero.

**Bluetooth media has a backend** (#261) — AVRCP over BlueZ through
`busctl`: read what is playing, and press play, pause, next and
previous. Everything that reads or decides is tested here; the one
line that actually runs `busctl` has never run against a phone, and
nothing on the dash shows it yet.

The panel in use is the Waveshare 12.3" 1920×720 at **300 cd/m²**. See
*Panel sourcing* — the main open hardware question.

### Deploying a change

```bash
cd <repo> && git pull
./scripts/fetch_frontend.sh          # downloads the prebuilt release
sudo systemctl restart frank-backend frank-kiosk
```

`fetch_frontend.sh` pulls the **`frontend-latest` release asset**, not
a local build — CI republishes it on merge, so a pull without the
fetch leaves the dash on old JS. For a local build instead:

```bash
cd frontend && npm run build && cd ..
sudo systemctl restart frank-kiosk
```

**A `git pull` alone changes nothing on screen.** The check that
settles it:

```bash
grep -c "<a string from the change>" frontend/build/static/js/*.js
```

Zero means the build is stale.

**The build command is `npm run build`, which runs craco** — not
`react-scripts build`. **Tests are `npx craco test --watchAll=false`**,
not raw `npx jest`.

Units are all prefixed `frank-`; `systemctl list-units 'frank-*'`.
There is no `kiosk.service` — it is `frank-kiosk.service`.

### Owed on the Pi

1. **The WebSocket install.** #217 fixes the declaration; the venv
   still has plain uvicorn until:

   ```bash
   cd ~/DigitalDash/backend && source venv/bin/activate
   pip install -r requirements.txt
   sudo systemctl restart frank-backend
   ```

2. **The CAN service hardening, redone properly.** Reverted entirely
   in #188 after breaking the service three PRs running. Deferred to
   a day the owner is fresh, with the HAT fitted. Shut the Pi down
   before fitting it.
3. **The odometer's starting figure** in `data/odometer.json`. The
   module only ever adds, so nothing winds it back.

---

## Open, with what each is waiting on

| | waiting on |
|---|---|
| **the needle snap** | **his eyes** — two races fixed in #252, neither confirmed on the panel. His wording in #256, *"just like the default layout on how it **was** doing the snapback"*, reads as past tense, which is suggestive and is not a report |
| Bluetooth media controls | a phone and BlueZ — the backend landed in #261; the media slot and the four buttons want the read endpoint confirmed against his own BlueZ first |
| **Track's self-test** | **his eyes** — the crescent sweep, its travel home and the shift-light run have only been seen in a container |
| the media slot's "no device" | **his call** — #258 found it can say that while the screen handoff says a phone is connected |
| CAN hardening, CORS origin list | the Pi, with the HAT |
| door / hood / trunk notices | signals that do not exist on the car |
| the car model in the centre | the Meshy download, about $12 — grab the full GLB/FBX |
| the '89's telltale row: text windows and corner placement | **his eyes** — the photograph shows BRAKE, DOOR and CRUISE as printed words in wider, uneven windows, and the row sitting in the corners with nothing above the speedometer. The built row is twelve uniform windows running continuously outward from 1¼in |
| `TELLTALE_RATIO`, `LENS_GAP` | an uncut housing — the only two numbers on that row not off his tape. The ratio came off a photograph of a dark lens at an angle; the housing he measured had been cut through the telltale area |
| `TICK_LEN` on the '89's arcs | a measurement — still `px(0.15)`, judged on screen, and the file says so |
| the '89's remaining lettering | never specified — the dial ticks and numerals were measured in `1515b1b` and fitted per dial in #278, but the readout boxes, the MPH/KPH labels, the gear drum and the odometer are still literal `fontSize` values |
| **hardware confirmation of the '89 from #263 on** | **his eyes** — the whole rebuilt face, the telltale row included, has only been seen in a container |
| **a security pass** | **his call on timing** — asked for once the layouts settle: Bluetooth pairing closed by default, the CAN service's privileges, the open CORS origins, the Reboot button that does nothing. He named the real worry himself — a car's computer holds paired phone keys and saved Wi-Fi credentials, and sits in a car park all day |
| New/Aged, lamp wording, night glow | five spec decisions that want his eyes before being drawn |
| SIMULATED tag — keep or drop | his call |
| ten dead gauge PNGs, 432 KB | his artwork; awaiting permission |
| versioning | agreed; starts once the layouts are final |
| layout import | parked at his request |
| STM32 safety backup | parked until the dash goes in the car |

---

## 2026-12-31 → 2027-01-01: the '89's telltale row, and the scale at the size the parts are (#273–#278)

### The row the dials were shrunk to make

#272 left the '89's face finished except for one thing: the 76px band
the dials had been shrunk by 0.954 to open, sitting empty. That factor
was chosen as the smallest shrink that would leave room for the
telltale row, so an empty band was a debt rather than a gap. #273
filled it — twelve lenses, eight across the top and four below.

Three of the twelve were drawn **empty** rather than faint. The faint
unmonitored state is this project's way of saying *this exists and
nothing is watching it yet*; the argument in #273 was that seatbelt,
door and cruise have no catalogue entry and no sender on a 1989
Accord, so faint would claim a watch that cannot happen — the same
reasoning that took the SRS lamp off this row in #260.

**#277 reversed it**, and the reasoning is worth more than the lamps.
The argument had been carried over from the airbag case and it does
not travel: a 1989 Accord never had airbags, so *no* '89 can ever feed
that lamp. FRAN has doors, it has seatbelts, and the model line had
cruise — those senders are simply not run yet. In the PR's own words,
**"can't ever" and "not yet" are different things, and drawing them
the same way loses the difference.** "Not yet" is exactly what faint
means, and it resolves itself the day
a sender appears, with no layout change; the empty square said the
opposite and would have stayed wrong silently. The airbag lamp stays
off the row — that case is unchanged. All twelve slots now carry a
lamp.

Two mistakes while writing #273 were both invisible. `maintenance`
went into a slot because the Default Layout uses that name; it lives
in `WarningPanel`'s own `WARNING_CONFIG` and has never been in the
cluster catalogue. The turn signals were missed because they are in a
*third* list, `TURN_SIGNAL_CATALOGUE`, not the two that were
imported. Neither broke the build, neither threw, and both drew a
square with nothing in it — **identical to the slots that were empty
on purpose**. A deliberate absence and a typo render the same here,
which is a hazard this file carries by design, so the tests assert the
empty slots *by name* and that every named lamp *resolves*, rather
than counting squares or trusting the picture.

### The size of a lens, in four passes

#273 drew 34px squares with a 16px gap, bunched into 384px over the
speedometer. Nothing about it was measured. #274 took three numbers
off the spare housing, over voice:

> *"From the centre of the screen, the first line of where the first
> telltale should start is an inch and a quarter away from centre. And
> the width of each telltale is 3/4 of an inch."*
>
> *"They're a little weird. The second row starts an extra half an
> inch after the start of the first row."*

Four to a side, laid edge to edge outward from 1¼in, with the ends of
row one out over the side dials. Row two is written as the base plus
an offset rather than as a second measurement, so the relationship
survives a re-measure of either — which it then had to, twice.

#275 corrected the width to ½in — *"These are squares, so it needs to
be half an inch, which is more accurate"* — which makes them 73px
against the 110 × 34 they replaced. **Narrower than what was there,
which is what had made the row look wrong.**

#275 also settled what a telltale *is* on this part, from his own
question: *"Since the old one had the telltale lights with the lens,
do we basically want to replicate the same thing where the entire box
glows?"* There is no icon printed on a dark face with a bulb behind
it. There is a coloured lens with the symbol **masked out** of it and
a bulb behind the whole thing. So the square carries the lamp colour
and the symbol is drawn near-black, always — an inversion, and the
difference between this and a modern dash. Flat fills and no glow
filter, because the colour *is* the light; this project already paid
for the filter lesson on the needles.

And it dissolved a constraint that was never there. Two rows of 73px
against a 76px band looked like it forced a 12% shrink of every dial,
and the owner had already been asked to choose between that and a
single row. It forces nothing. The dials are **circles**, the row sits
outboard of 1¼in where their corners are empty, and row two hangs 75px
below the band and clears all three with room to spare. **The band was
the wrong thing to measure against** — each dial's half-width at the
row's own depth is the right one, and the answer was a calculation
rather than a compromise.

Then #276 took the squares away again:

> *"I thought they were squares, but when I looked at the image,
> they're actually slightly more rectangular than I thought."*

The housing he had measured **had been cut about to test-fit the
panel, straight through the telltale area**. Squares was a fair
reading of a damaged part, and a photograph of an intact cluster is
what corrected it: about 0.45 × 0.29in, roughly 1.6:1. The width
agrees with his half inch, so the tape stands; the ratio is new.

`TELLTALE_RATIO` is named because it is **the weakest number on this
face**. A dark reflective lens photographed at an angle is poor
material for a measurement and everything else here came off a tape.
With `LENS_GAP` it is one of only two numbers on this row that are not
his tape, and both say so in the file.

### What the photograph also showed

#277 drew what it could from that photograph and recorded what it
could not. The right-hand group is **text, not pictograms** — DOOR and
CRUISE CONTROL are printed words in the real lens, which is why those
windows are wider and uneven rather than a uniform row. They are drawn
as lettering here, and the ISO glyphs that appeared to be missing
turned out not to be needed; demanding an icon would have meant
inventing symbols the car does not use.

The turn-signal lenses are arrows: *"The box for them isn't a box —
it's like a box mixed with a triangle."* The **aperture** is the
arrow, not the symbol inside it. The window comes to a point in the
direction of travel, so a lit indicator reads as a moving arrow at the
edge of vision where a pictogram in a rectangle would not — which is
why the part is made that way. The glyph is reduced inside it, because
a symbol at full size in an aperture of its own shape merges with it
and the lamp stops reading as a symbol in a window.

The seatbelt glyph draws the belt as a **gap** through the torso
rather than a band over it, because these icons paint in
`currentColor` and a strap over the body would disappear into it. The
gap reads as the lens colour showing through, which is what the real
lens does.

Two things the photograph showed are recorded and **not built**, both
raised in #276 as layout questions rather than faults. The row here
draws twelve uniform windows, which is right for the left group and
wrong for the right. And on the real cluster the telltales sit **in
the corners** — above the tach and above the combined gauge, with the
speedometer's crown rising between them and nothing directly above it
— where the row here runs continuously outward from 1¼in. That they do
not collide was checked and is true; the car leaves that space empty
on purpose. Both want his eyes before anyone builds further to a
photograph taken at an angle.

### The sixth blank page, and the first from a cycle

#274 shipped the week's sixth blank page and the first caused by an
**import cycle** rather than by declaration order. The row sizes
itself in inches, so it needs the face's scale; the scale lived in
`Neoclassical`, which imports the row in order to draw it. The two
imported each other, and the row read `PX_PER_IN_89` at module load
while it was still in its temporal dead zone — *"Cannot access 'Ny'
before initialization"*. Compiled clean, blank screen.

`PX_PER_IN_89`, `DIAL_SCALE_89` and `px89` now live in `theme.js`,
**which imports nothing**, so nothing it holds can be caught in a
cycle. That property is the fix rather than the tidiness, and a test
asserts the row never imports the layout it draws in. Both hold in the
tree as of this entry: `theme.js` carries no `import` statement, and
`Retro89Telltales.jsx` takes `px89` from it.

### The figures on the face were at half size

`1515b1b` **landed directly on `Version-3` with no pull request** —
the first change to the cluster itself ever to reach this branch
without one, and authored as Claude rather than FRANK. Its company is
four docs commits pushed the same way on the same day: `5eb3c48`,
`17d634e` and `8b8e32e` from the previous debrief, and `0c75840`,
which followed #278 ten minutes after this entry's range closed.
Recorded here as what it is, because a change nobody reviewed is not
told apart from one that was by reading the log.

Scaled against the tachometer's known 3¾in face: major ticks measure
0.17in against 14px drawn, barely half; minor ticks 0.11in against
7px, well under half; numerals 0.23in cap height, about 48px, against
a literal `fontSize="19"`. In the commit's own words, *"every figure
on the face was at under half its real size, which is most of why the
dial read as a drawing of a cluster rather than as one."*

It also fixed a fault the owner reported — the setting said 160 and
the face drew 130. `speedoScale(speedo_max, unit)` was already being
called at the top of the component and **its result was never
referenced once**, the face drawing from a hardcoded `MPH_MAX = 130`
while the stored setting said something else, so the needle ran past
the last numeral on the dial. Nothing failed and nothing warned; the
only symptom was a number on a screen disagreeing with a number in a
settings page. **A computed value that nothing uses is worse than no
computation, because it reads as wired up.** That is instance 24 under
*Staleness* below. Verified in the tree for this entry: `speedo.max`
and `speedo.step` are now read.

Both scales stay, because Honda printed both; the unit setting decides
which is the outer one and the inner is derived as *whichever is not
outside* rather than assumed to be km/h. `R_MAIN * 0.70` for the inner
ring came out with it — a fraction of the radius cannot know how big
the numerals above it are, and at 48px the two scales sat ten pixels
apart and collided. The ring is computed from where the outer numerals
actually end.

### The speedometer counts in tens (#278)

#278 merged an hour after the rest, while this entry was being
written, which is why the range runs to it. The owner, reading his own
cluster: *"this speedometer, unlike the other ones, goes in
increments of 10 ... 10, smaller tick representing 15, then 20,
smaller tick, 30."* Sixteen numerals to 160, a minor tick on every
five.

`speedoScale` was giving eight, because it **caps a dial at nine
intervals** — a cap that is correct for what it was written for. The
Default Layout draws its numerals in a 56px pod and they collide past
nine. It was one layout's crowding limit quietly imposing itself on a
dial 620px across. The ceiling is a parameter now, with the pod's nine
as its default. Passing a ceiling rather than hardcoding step 10 keeps
the snapping that stops a metric dial counting 0, 18.6, 37.1 — and the
finer ceiling made km/h *more* accurate, landing on 20s to a top of
260 against a true 257.5 where nine intervals had overshot to 270.

**And the 0.23in cap height turned out to describe the wrong dial.**
It was measured off the tachometer, scaled against its known 3¾in
face, and then applied to both. At 48px in 60px of arc the speedo ran
70-80-90 together at the crown. That is not a drawing error to nudge
smaller: both dials sweep 240°, the speedo fits sixteen numerals where
the tach fits eight, so each numeral gets half the room. **The real
part cannot have equal numerals either.** Numeral size is fitted per
dial now and capped by the measurement — the tach is under its ceiling
and keeps 48, the speedo takes 30. This is the same lesson as the
15/16in that described two gauges, one night later: a measurement
carries the object it was taken from.

The 55 gets its own brighter yellow and a size between the two scales,
*"a bigger text than the smaller numbers"* — it is the old federal
limit, marked so it can be found without reading the numerals around
it.

### Two ways a check could not fail

Both are written up in `verification-lessons.md`, and both were found
by breaking a test rather than by reading it.

**A clearance test that held its own copy of the numbers.** #275's
test computed the row's position in local variables and passed against
a row pushed 90px down into the dials — nothing it looked at came from
the file. It reads `ROW1_Y` and `ROW2_Y` out of the source now. The
commit calls it *"the fourth guard in this project to prove only that
its own copy of the numbers was consistent"*, and #278 found three
more of it an hour later — its first break pass went 6 of 9 and all
three misses were that one shape. The fix both times was to export the
thing and import it. It has its own section in
`verification-lessons.md` now.

**A mutation that never ran reports MISSED.** Twice in this range —
#274 and #275 — break tests reported MISSED against mutations that had
failed to apply at all, because apostrophes in the mutations' own
descriptions broke the shell quoting: two in #274, three in #275. A
MISSED meaning *the mutation never happened* is indistinguishable from
a weak assertion until the mutation itself is checked, and re-running
#275's three turned up a real gap — the lens had had no test at all.
#277's three misses were the genuine kind: mutations that ran, walked
through untested geometry, and got guards written for them.

### The PRs in this range

| | PR |
|---|---|
| The '89's telltale row | #273 |
| The row measured off the spare housing; the scale moved to `theme.js` | #274 |
| **The telltales are half-inch lenses** — and the band was the wrong constraint | #275 |
| The telltales are rectangles, from a photograph of an intact housing | #276 |
| **Seatbelt, door and cruise return** — "can't ever" is not "not yet" | #277 |
| The scale drawn at the size the parts are; the speedo follows its setting | *none — direct to `Version-3`* |
| The speedometer counts in tens, and each dial sizes its own numerals | #278 |
| docs: the tens scale and the per-dial numeral fit | *none — direct to `Version-3`* |

**Nothing open at the end of the range.** `0c75840`, the docs for
#278, landed ten minutes after it and is the fifth commit on this
branch with no PR behind it.

**Suites at the end of the range**, both run rather than quoted:
frontend 1665 passing across 93 suites, backend 561 passing with 2
skipped.

---

## 2026-12-31 (small hours): the '89 face, rebuilt off the tape (#262–#272)

Supersedes the midnight automated debrief, which covered #247–#261
and ran before the night's real work started. Eleven PRs merged
after it: **#262 through #272**.

Almost all of it is the '89 Neoclassical face, rebuilt from tape
measurements taken off the real cluster between midnight and two in
the morning, over voice, with the owner reading numbers off the part.

### What the face gained

| | |
|---|---|
| dials | shrunk by one named factor, 0.954, to open a 76px band for the telltale row |
| combined gauge | arc radius, sweep, pivot and danger band all now measured or derived |
| car slot | measured trapezoid, base riding parallel to the rim, filled as an aperture |
| labels | F and H beside their symbols, E and C a quarter inch clear of the slot |
| second ring | 3/16in inside the bezel on all three dials, and nothing crosses it |
| ticks | radial marks, three on fuel, two on coolant, red standing proud |
| needles | no tail on fuel and temp, and a shadow under all of them |

### Three things worth remembering over the fixes

**A measurement can describe two different objects.** "15/16 of an
inch" was read as the spacing between the needle hubs, and a whole
gauge was built on it - pivots near the centre, needles sweeping
outward - before a photograph showed the pivots out on the rim. It
was the gap between the two ARCS. Read correctly it derives the
pivot, which was the last estimate on the face. The number was never
wrong; not asking what it spanned was.

**A drawing error can rewrite a correct measurement.** The labels
were placed radially outward from each hub, which points at the
middle of the dial when needles sweep inward. Every letter landed
inboard, the car slot appeared to swallow the E and the C, and the
slot's correct 2in base was blamed, held at 1in for two rounds, and
nearly re-measured. The owner found it in one sentence from a
render.

**A guess can disappear by finding the rule behind it.** The car
slot's bow depth was the one figure nobody could measure, the edge
sitting at an angle no tape reaches squarely. It never needed
measuring: the base is concentric with the dial, and the dial is
measured.

### The PRs in this range

| | PR |
|---|---|
| Debrief: 2026-12-31 | #262 |
| The '89's needles and the combined gauge, off the panel | #263 |
| Debrief: the open-PR line, corrected | #264 |
| The '89's combined gauge, measured off the car | #265 |
| The '89's car slot, re-measured | #266 |
| The '89's labels, the second ring, and a base that rides the rim | #267 |
| The '89's labels, placed against the face instead of a photograph | #268 |
| No red bands on the '89's arcs | #269 |
| The '89's arc ticks, and a needle that stopped reaching for the rim | #270 |
| The '89's tick counts, and a shadow under the needles | #271 |
| Everything on the '89's face sits inside the second ring | #272 |

**Numbers at the end of the range.** 1597 → 1630 tests passing. Every
PR break-tested; 56 of 58 mutations caught on the first pass, and the
two misses produced the two strongest guards of the night - the
radial-placement rule, and the one that proved a test can catch a
blank page.

*Written as a trailing `# Debrief` block at the foot of this file and
moved here unedited, with the PR table added, so the record keeps one
format and one chronological chain. Its "Still open" list was folded
into `Open, with what each is waiting on` above, which is the live
one.*

---

## 2026-12-30 → 31: the '89 needle, and three rounds on the wrong gauge (#247–#261)

### The '89, measured off the parts

#247 replaced two passes judged by eye and one measured off a
photograph with the parts themselves, tape measure in hand: housing
14.5 × 4.5 in, speedo 4.25 across, tach and the fuel/temp gauge both
3.75 — the same as the tach, not a step down — centres 4.25 apart both
sides, hub 0.5, needle 2 in long and 3/16 at the base, both readout
boxes 1.25 × 0.25.

**Width is the constraint**, which corrects what this doc used to say.
The old note reasoned from the photograph's 2.15:1 face and concluded
height. The real housing is 3.22:1, the three dials and their outer
radii span 2.88:1, and the canvas is 2.66:1 — so fitting the width
needs 0.942 where fitting the height allows 1.021. Built at 0.92,
which leaves 22px of margin a side instead of none and puts the
cluster near life size, which is what he found holding the parts up to
the screen: *"when I put the gauge up to the screen, it's
approximately the same size."*

Two measurements had to be read rather than taken literally. The
needle's 2 inches reaches 94% of the way out on the speedo and would
hang over the tach's edge, so the figure is the speedometer's and the
other needles take the ratio. And 3/16 in is 29px at this scale, which
as a uniform stroke is a plank with a cap the size of a thumb — a real
needle is that wide at the hub and comes to a point, so it became a
tapered polygon with the measured width as its base.

### The needle took three more PRs, because a measurement is not a description

**#249 built it off his description of the part**, which is what it
took to catch a shape that was plausible and wrong:

> *"it's more rectangular, so it looks almost like our normal needle
> that we have, but it's more boxy. And then towards the end of it,
> that's pointing towards the number, it has like a soft triangle...
> where the tip is kind of flat."*

and, told the previous version tapered the whole way:

> *"it does come to almost like a triangular taper. It's like a
> trapezoid tip almost, where the base of it is wide, but the top of
> it is narrower. But boxed off." ... "That's for the tip, not the
> whole entire needle."*

So the taper is confined to the tip: a parallel-sided shaft to 0.90 of
the length, then a narrowing from both sides that stops flat at 30% of
its width. A continuous taper gets all three wrong at once — too thin
at the hub, too wide through the middle, too sharp at the end.

Two other things came off the part in the same pass. **The length is
tick geometry now, not a ratio** — *"the tip of the needle touches the
tick"* — so it runs to `r - 20`, where the Dial draws its major ticks
inward to. The old `NEEDLE_REACH = 0.94` landed at 305.5 against this
rule's 305, right by coincidence at this radius and a coincidence that
would not survive either number changing. **And the draw order was
backwards**: *"It sits on top of it. That's why."* Hub first, needle
over it, or the cap covers the tail and the measured 1/16 of
counterweight means nothing.

**#250 is the one measurement that did not survive being rendered.**
Shown 1/16, 1/8 and 3/16 side by side on the same dial:

> *"3/16 is technically right, but 29 pixels is way too big. I don't
> know why that doesn't seem right. So the closest one, at least size
> accuracy, is 1/16, but that is still too skinny."*

Settled at 15px by eye. **Worth recording: 15px is 3/32 in, exactly
half of what the tape said.** A factor of two is a suspicious kind of
wrong — the sort a half-scale ruler marking or a radius read as a
diameter produces — so the thing to re-check one day is the
measurement, not the rendering. Everything else he measured rendered
at the right size first time, which is itself evidence the scale is
sound and this one number is not. Kept as the pixel figure rather than
dressed up as 3/32, because a fraction nobody measured would read as
authority it has not earned.

**#254, later the same night, fixed three more things off the panel**,
where the needle was finally legible enough to criticise properly:
15px to 12.5 (*"I'd say go between like 10 and 15, so maybe like 12
and a half"*); the tail flattened to a rectangle, because it had been
narrowing to 62% of the shaft and read as a second taper at the blunt
end; and a bevel —

> *"It's like a soft triangle shape with a line down the center, or
> technically it's two lines down the center. It's like a bevel
> almost."*

drawn as one line lighter than the blade and one darker, both at low
opacity, running the shaft and stopping where the trapezoid starts; a
ridge on a blade does not continue onto the chamfer. Two thin strokes
rather than a gradient, because a gradient on a rotating element
re-renders its paint server every frame and this needle is driven
imperatively sixty times a second during the self-test.

**The fuel gauge had the flat tail right by accident** — those needles
pass `tail={0}`, so there was no counterweight to taper. Recorded
because *"copy the one that works"* would have copied an absence
rather than a decision. His own praise named it: *"you did a perfect
job of that on the fuel gauge."*

The Default Layout's needles are deliberately untouched. He raised
that they are too long and then said to leave them: *"you can leave
the default alone, that's fine the way it is."*

### Three races of one shape (#251, #252)

He pulled tonight's build and reported two things from the panel:
*"the snap is still there on the default. And for track, the bulb
check works, but there's nothing animation going on with the track
gauge."*

His build was current — the frontend asset published a minute after
#249 merged — so not staleness. Three defects, all the same shape:
correct in a warm x86 container, wrong on a Pi, invisible to every
measurement taken here.

| | what raced |
|---|---|
| #251 | Track's **side-bar** sweep re-rendered **370 SVG elements, 20 times a second** — the crescent, which is what was actually being reported, was not reached until #255 |
| #252 half one | React and the frame loop both wrote the needle's `transform` |
| #252 half two | React took the needle back mid-travel, retiming 800ms to 100ms |

**#245's mistake is the instructive one.** It argued past the
standing no-setState-in-an-animation rule on the grounds that *"a
dozen short `<line>`s at 20 steps a second is a different shape"*.
That counted the elements that *change*. React re-renders the
*component*. The rule was right; the exception was arithmetic on the
wrong number.

The fix all three times was to **take a writer away** rather than
tune a timing. Measured after #252: 72 needle style writes during the
self-test, none carrying React's transition, and 70 after it with
every one carrying it.

**One visible change:** the lamps now stay lit 800ms longer, because
the self-test is not over until the needles have arrived.

**All of it was labelled a hypothesis**, and one third of it has since
been seen: he can watch the side bars move (#255). The needle snap
itself has still not been confirmed fixed on the panel.

### Three rounds on the wrong gauge (#255)

The lesson of the night, and it is not the one that got written first.

He reported Track's self-test doing nothing **three times**. #245 and
#251 both shipped under the title *Track's sweep* and both only ever
touched `EdgeGauges` — the fuel and coolant bars down the sides. The
crescent tachometer, which is what anyone means by *the gauge* on this
layout, **was never wired to the self-test at all**. What settled it
was him naming the instrument:

> *"the fuel and coolant gauges actually do react now. But still,
> nothing from the middle gauge."*

So #251 was not wrong — the bars move, and he can see them — it was
simply not the thing being reported. In between, a whole lesson got
written about containers being too fast for a fault that was partly
not a performance fault. **When a report and a measurement disagree
three times, check whether they are about the same object** before
reaching for a third explanation.

The fix itself is the needle's race one layout over. The crescent's
cells are already driven imperatively by `applyRpm`, so the sweep
paints them the same way with a swept fraction standing in for the
reading — but `applyRpm` keeps running off the rpm signal, which
arrives continuously where the sweep steps every 50ms, so the rpm wins
and the crescent shows idle. The sweep owns the cells while it runs
and releases **before** handing back; the other order leaves
`applyRpm` returning early and the crescent stuck wherever the sweep
ended. Measured after: 63 cells up to all 80, back to 0, then back to
the live 15.

**It was found with a picture.** Screenshotting the crescent at the
peak of its sweep showed fifteen cells lit where seventy-seven had
been asked for, after four numeric probes had each measured something
slightly beside the point.

#255 also added the *Run bulb check* control to the About page, which
is as much a verification tool as a feature: the startup check happens
once, seven and a half seconds into a boot, and is over in under
three, so every observation used to cost a reboot. That is most of why
this took three rounds — he could only ever see it once, and I could
only ever see it in a container.

### What the self-test grew after that (#256, #257)

Both reported within minutes of #255 landing.

**The crescent snapped back.** *"Just like the default layout on how it
was doing the snapback, the current track setup is doing the same
thing."* Same fault as the needle in #236, on an instrument that had
only just started sweeping at all: releasing and calling `applyRpm` in
the same tick jumps the crescent from wherever the sweep ended —
zero, all cells out — straight to the idle reading. Same answer too:
go **to** the value rather than letting go of it. The needle can use a
CSS transition because it rotates; eighty discrete cell fills cannot,
so the fraction is stepped over the same `SELF_TEST_SETTLE_MS` the
needle uses. One constant, both layouts, so they cannot drift.

**The shift lights had never been part of the bulb check.** *"The rev
limiter light up top... that doesn't do the bulb check as well. For
some odd reason, it's supposed to."* #256 lit every segment for the
duration — and #257 then corrected that, on his own second thought:

> *"while yes, it does work, I didn't mean the shift lights to be a
> bulb check. I know that's what I said, but I was thinking more of
> like how the gauge sweeps work, where it runs through the sweep
> range of the revs."*

He is right on the merits rather than only cosmetically. **All-on
proves the lamps light; running through proves the thresholds do** —
that stage one arrives where the setting says, that the bar fills in
the right order, that the redline flash comes where it should. The
first is a check you could pass with the thresholds wired backwards.
So both layouts now feed the sweep's fraction through the same
arithmetic the live path uses, Track through the real `shiftTier` and
`shiftFill` rather than a copy, and what you watch at key-on is what
you would see winding the engine out. The Default Layout had never
provided the sweep fraction at all, only the self-test boolean,
because its needles are driven through refs the hook already holds.

The '89 has no shift lights and correctly gets none, which is a
difference in the instrument rather than in the behaviour.

### The Android Auto mark was reading the emulator (#258)

*"the Android Auto logo is not up near the settings gauge where it's
usually supposed to be."* It was there. It was reading the wrong
thing.

The mark beside the settings cog polled `/api/dhu/status` — the
Desktop Head Unit, the **development emulator**. On the car there is
no DHU, so that status is never `running` and the mark never appeared,
however connected the phone was. Meanwhile the lower zone's Android
Auto button reads the real screen handoff and showed up exactly as it
should, which is why he saw a mark in the middle of the dash and none
where he expected one. Two indicators for one fact, reading two
different sources, and the one in the obvious place was wired to the
source that is never true on the hardware this runs on. It reads the
handoff now — background **or** foreground, since the phone is
connected in both and the mark is about the phone. `dhuRunning` stays
where it was for the emulator's own controls in settings.

**Worth recording separately:** his *"no device connected"* report
resolved itself. The backend had been restarted under a live Android
Auto session, so its media state was empty while the phone carried on
playing, and reconnecting repopulated it. Not a bug in the dash,
though it does mean the dash asserted something false for a few
minutes. Whether the media slot should say *no device* when the
handoff says otherwise is a real question and a separate one; it is in
the open table now.

### The twelve telltale squares, read off the real cluster (#259)

Taken down from his own housing. **Twelve squares in two rows** —
eight across the top, four directly below, all of them at the top of
the cluster — which settles a count the forums only ever agreed nine
of. The other three are blank on this car, which is presumably why
nobody could name them.

What fills them is open, and he said so directly:

> *"we can switch some of those for other ones. Because like the oil
> is already not oil. The coolant is already there. The fuel is
> already there. So we can get rid of the fuel up top and put
> something else. And then the ones that were blank, we can replace
> them for extra lights."*

Four of the twelve are already drawn on the dials, so a lamp repeated
two inches above the gauge that shows it is a slot spent saying
nothing new. That leaves up to seven slots genuinely free, and the
only list worth choosing from is the lamps with a real signal behind
them. **The stock row has no check engine lamp** — a slot the original
did not need and this one does. The three blanks stay blank until
something real fills them.

### SRS comes off FRAN's lamp row (#260)

Him, working it out mid-conversation: *"which dash has an airbag
light? This car doesn't have airbags. I don't think it can have
airbags at all because it's an '89."*

He is right, and it is sharper than it sounds. A 1989 Accord has no
airbags — not *none fitted to this one*; the model never had them — so
nothing on FRAN can ever feed that lamp. The existing convention draws
an unfed lamp faint rather than dark, because a dark telltale claims
*checked, and fine*. That is right for a signal with no wiring yet and
wrong for one the car cannot produce: faint reads as *not watched*
when the truth is *does not exist*, and it costs a slot in a row where
slots are the scarce thing. #230 had put SRS up there precisely
because a slot opened.

**The catalogue entry stays** — the lamp, its icon and its stop
severity are all correct for a car with airbags, and this project may
yet run on one. What has gone is this layout asserting that FRAN's
restraints are being watched; if a source ever appears, putting it
back is one line. `LAMP_SPLIT` drops from three to two rather than
staying put, because at three, removing one lamp would have pulled the
brake lamp across from the right — shuffling three lamps to remove
one. At two every remaining lamp stays exactly where it has been and
the freed slot opens toward the centre, which is where he asked for
it: *"move the lamps on that side down to fill in that space, and to
free up a slot going towards the center."*

Note the order of the night: #259 listed SRS among the '89 row's
candidates with a real signal behind them, and #260 landed an hour
later establishing that on this car there is no such signal.

### Bluetooth media: everything but the phone (#261)

The other half of the media slot. Android Auto carries its own
metadata and FRANK already shows it; this is the dash being able to
**press** play, pause, next and previous, and to read what is playing
when Android Auto is not the thing playing it — a phone paired for
music alone, the radio app, anything BlueZ can see. The owner chose
Bluetooth over an Android Auto input channel for this, and the reason
holds up: AVRCP is what a car stereo uses, it works whether or not an
Android Auto session is up, and the phone is paired anyway.

**`busctl` rather than a Python D-Bus binding.** BlueZ exposes
`org.bluez.MediaPlayer1` on the system bus; the usual ways in are
`dbus-python` or `pydbus`, neither installed on the Pi, and adding a
compiled dependency to a car's dash for four buttons is a poor trade.
`busctl` ships with systemd and speaks JSON, so this shells out the
way `system_net.py` shells out to `nmcli` — absolute path, fixed
argument list, never a shell string.

**What is proven and what is not.** Everything that reads or decides is
a pure function over recorded `busctl` output, and the process is
injectable, so all of it is tested here. **The single line that
actually runs `busctl` is unproven** and needs a phone and an adapter,
which is the shape `bt_agent.py` settled on for the same reason. And
the JSON shapes are BlueZ's **as documented, not as observed** on his
BlueZ version, so every parser tolerates a missing key and returns
something usable on garbage; if a shape differs the failure is a blank
slot rather than a traceback.

Decisions worth the ink: duration comes back in seconds, because BlueZ
reports milliseconds and 508000 is eight and a half minutes rather
than 141 hours; an unknown `Status` becomes `stopped` rather than
passing through, because an unknown string on a dash is worse than a
wrong one; a track with no title is no track; the player path is
looked up every read and **never cached**, because a cached path
outlives the phone that owned it and the dash would go on asking a
dead object and report the silence as a stopped track — the staleness
class, designed out rather than found. An action is looked up in a
fixed table and never used to build a method name, the rule the
sudoers drop-ins follow. The control endpoint is loopback only, like
every other POST that makes the car do something.

**Still to do, and it needs the Pi:** wire the snapshot into
`media.py`'s state so the slot shows it, and put the four buttons on
the dash. Both want the read endpoint confirmed against his actual
BlueZ first — there is no sense drawing buttons for a shape that might
not match.

### The PRs in this range

| | PR |
|---|---|
| The '89 measured off the parts; width is the constraint | #247 |
| docs: the measurements and the width correction | #248 |
| The '89 needle, described off the part | #249 |
| The '89 needle width, judged on screen | #250 |
| Track's side bars stop re-rendering the cluster to sweep | #251 |
| The needle snap, in the two halves it turned out to be | #252 |
| docs: the races a fast container cannot see | #253 |
| The '89 needle: narrower, flat-tailed, bevelled | #254 |
| **Track's crescent sweeps** — the gauge that was actually missing | #255 |
| Track's crescent travels home; shift lights join the check | #256 |
| The shift lights run the rev range, not all on at once | #257 |
| The Android Auto mark follows the phone, not the emulator | #258 |
| docs: the '89's twelve telltale squares | #259 |
| SRS comes off FRAN's lamp row | #260 |
| **Bluetooth media**: AVRCP over BlueZ, everything but the phone | #261 |

**Suites at the end of the range**, both run rather than quoted:
frontend 1594 passing across 92 suites, backend 561 passing with 2
skipped.

---

## 2026-12-29 → 30: the cross-layout sweep, and the '89 (#222–#246)

### The question that produced most of it

The owner, twice in one evening:

> *"Make sure that the things that we're fixing, in regards to the
> things that are staying across layouts, are actually being fixed
> across layouts."*

It found **three real misses in one night's work**, two from earlier
the same night:

| what | shipped in | missed |
|---|---|---|
| the coolant amber band | #231 | Track still went normal → red at 110 |
| the startup self-test | #233 | switching to Track skipped the bulb check |
| the check engine colour | — | red on one cluster, `caution` on the other |

All three were found by a person asking, not by the suite. #238, #239
and #241 fix them and close the gap.

`sharedBehaviour.test.js` **caught a fourth on its first run**:
`gaugeNotice` was reachable from Track, which has no speedo dial to
paint a notice on. `useStartupSelfTest` had imported `needleAngleFor`
from `Retro89Cluster` — harmless while one cluster ran the self-test,
and the moment #239 wired it into Track, Track's graph grew the
Default Layout's whole gauge pod. That function was a duplicate of
`gaugeAngle`, which also guards a divide-by-zero it didn't.

### The self-test, and where it ended up

Four attempts, the first two wrong in instructive ways.

**#232** built a bulb check into the boot screen and found
`BulbCheckSequence.jsx` **imported by nothing** — the startup lamp
check had never run on the car. #222 had optimised its needle sweep
from 120 state updates a second to a ref-driven transform: real work,
on a screen no boot ever mounted. It was wrong twice over — it
duplicated a sweep `BootSequence` already did, and its "lamps" were
six lucide icons including a triangle labelled "Shift Lights".

**#233** moved it onto the real cluster, on the owner's objection:
*"move that gauge sweep and bulb check to the actual gauges and bulbs
that are on the dash."* The boot screen lost 206 lines and ~2s.

**#236** fixed the handoff he spotted on the real panel: *"right when
it finishes the sweep... it snaps."* The needle's transform and
transition are both React inline styles; clearing the transform to
hand it back left it with none at all, because React's virtual value
hadn't changed and so it never re-applied one.

**#239** gave Track the bulb check, which #233 had missed.

**#245** gave Track the *sweep*, which #239 had left out on the
grounds that Track has no needles to rotate. True, and not the whole
question: its coolant and fuel gauges are rows of marks that light as
a fraction passes them, and a bar sweeps by running its fill up and
back. Stepped at 50ms rather than per frame — a segmented bar has no
in-between states to show. Measured: lit marks run 27 at the peak
down to 5 and back to the real reading of 19.

**The snap persisted on the Pi.** Measured here the needle eases
−95° → −15° over ~420ms with no jump, and the owner went on seeing it
snap on a build that provably contained the fix. Two causes were found
the following night — see *2026-12-30 → 31*.

### Lamp placement, settled

| | lamps |
|---|---|
| top left | check engine, service *(SRS removed in #260 — one slot free, toward the centre)* |
| top right | brake, ABS, ECU link |
| left gauge gap | low beam, high beam (**wordless**) |
| right gauge gap | *(open, holds two)* |
| on the dials | oil, coolant, fuel, battery |

His rule: *"the four meaningful ones up top, and then the ones that
are either not really used or used different times of days... can be
on the side."* The beams dropped their words because the arithmetic
demanded it — a lamp is 73px, ECU LINK is 88px with its SIM line, and
the gap is 151px.

**`airbag_warning` had no `WARNING_CONFIG` entry at all** (#230): a
live backend signal, `severity: 'stop'` on Track, un-hideable in
settings, and nothing telling the dash what to draw. It rendered an
empty box, and had never shown because nothing had placed it.

`OverflowSlots` is deleted. It rendered *inside the top row*, filling
that row's spare slots — never a separate area.

### Decisions taken

- **Coolant gets an amber band, 105–110 °C** (#231). Narrow on
  request — *"just make it like one little line for orange."* 105
  rather than 100 because a Phoenix summer crawl legitimately sits in
  the low 100s and a gauge that cries early teaches its owner to
  discount it. Display-only: raises no lamp, so it cannot drift from
  `signals.py`.
- **Check engine is amber on both** (#238). *"Keep it as factory as
  possible."* Factory is amber.
- **No full-face warning until the engine runs** (#234),
  `ENGINE_RUNNING_RPM = 400`. Gated on **rpm available AND below** —
  if the ECU link drops, warnings still show, because not knowing
  whether the engine is running is not the same as knowing it isn't.
- **The breathing glow**: the Default Layout's speed-triggered
  background goes; Track's centre glow stays. Not a contradiction —
  different layouts.
- **Bluetooth for media controls**, not an Android Auto input channel.

### The Neoclassical '89

`component: null` since it was specced; renders as of #240, corrected
three times since against the owner's photograph of the real cluster —
which is a **manual**, and that mattered.

- **No Prindle stack.** He liked it until the comparison: *"the more I
  think about it, the more it doesn't make sense to have it there."* A
  manual cluster has no selector stack; there was nothing to select.
- **Dial sizes were judged by eye, then off a photograph, and are
  now measured off the parts** (#247): housing 14.5 × 4.5 in, speedo
  4.25 across, tach 3.75, fuel/temp 3.75 — the same as the tach, not
  a step down — centres 4.25 apart both sides, hub 0.5, needle 2 long
  and 3/16 at the base, both readout boxes 1.25 × 0.25.
  **Width is the constraint**, correcting the earlier note: the real
  housing is 3.22:1 and the dials span 2.88:1 against the canvas's
  2.66:1, so fitting the width needs 0.942 where the height allows
  1.021. Built at 0.92 — 153.08 px/in — which is close to life size
  on the panel.
- **The odometer sits between the hub and the numerals**, needle
  passing over it. Draw order is the mechanism.
- **The car-model box is drawn and held empty.**
- **Three label collisions fixed** (#243), all radius problems rather
  than font ones.

**The dead space below the dials is closed** by #247 — CY moved from
400 to 360, so the tallest dial sits centred with equal air above and
below.

**Still visibly wrong:** the telltale row across the top of the real
housing is not drawn at all — the twelve squares are recorded in the
spec as of #259, so it is ready to build rather than unknown — and the
km/h inner ring reads as scattered where its numerals fall between the
mph marks.

### Signal registry groundwork

Adding one signal touches about **ten files** — `low_fuel`,
`high_coolant` and `abs_warning` are each named in ten. Full working
through in `adding-a-signal.md`.

#237 held the two lamp tables in agreement; #244 removed the one
genuine duplicate between them. `PERMANENT_LAMPS` was a hand-kept Set
saying what Track's catalogue already said with `permanent: true`, and
it had drifted exactly once. It derives now.

**Three fields that sound alike and are not**, documented at the top
of `WARNING_CONFIG` after a comment of mine got it wrong:

| field | what it does |
|---|---|
| `critical` | whether a lit lamp holds **steady**; a non-critical one pulses |
| `permanent` | whether it can be **hidden** in settings |
| `severity` / `color` | not derivable from each other — the beams are statuses with no severity |

### Other merges in this range

| | PR |
|---|---|
| Telltale labels lifted off the tach arc | #223 |
| Lamp words at the glow perimeter; one-time layout purge | #224 |
| About page API_URL — the only bare `/api` path in the tree | #225 |
| Both ends of a side gauge can carry a state | #226 |
| Tap a dial notice away; returns on next key start | #227 |
| Cluster tab tidied; edit pencil moved into settings | #228 |
| Side-total lamp cap | #229 |
| Lamp slots between the side gauges, and the SRS lamp | #230 |

---

## 2026-12-28 → 29: the Twin Ring rebuild (#196–#221)

### The correction that reframed two clusters

The owner: *"the default layout is the same as the twin ring layout,
not the Neoclassic 89. The Neoclassic 89 is a three dial cluster."*
`default-layout-89.md` was titled "The Default Layout's '89 styling
pass" and has been corrected — it is the Neoclassical's spec and
always was.

### Three live bugs, all shipping

**A fault light blanked the entire dash (#215).**
`CriticalWarningBanner` drew `AlertTriangle` and nothing imported it.
The component returns `null` until a critical warning fires, so the
undefined identifier was never reached and the build stayed green. The
first time oil pressure, coolant or **an ordinary check engine light**
fired, React threw mid-render and the cluster went blank.

**The dash had never used its WebSocket (#217).** `requirements.txt`
declared plain `uvicorn`, which carries no WebSocket implementation.
The handshake was answered 404 every time and the frontend fell back
to polling at `1000/60` — **sixty round-trips a second, forever**.

**Gauges showed invented values when the backend died (#219).** A dead
backend and a backend not yet polled were both `null`, which maps to
UNKNOWN, which counts as available. Three states now, with a frozen
`SOURCE_UNREACHABLE` sentinel declared after three failed polls.

### What the Default Layout got

| | PR |
|---|---|
| Redline flash timing, 70 → 200ms | #196 |
| **Twin Ring rebuild**, NSX-style round side gauges | #197–#199 |
| Warnings moved onto the gauges carrying their thresholds | #200 |
| Full-bleed wrappers swallowing drags in edit mode | #201 |
| The notice owns the band; 36 → 11 grey levels measured | #202 |
| FRAN drawn in the centre — **reverted in #204** | #203, #204 |
| The bottom band: media, trip, notifications, AA mark | #205 |
| The notice reads as words | #206 |
| Dots off the dial labels; arrows on the gear line | #207 |
| Quarter marks on the fluid gauges | #208 |
| ECU lamp, and two real `ecuLink` bugs | #209 |
| Clock follows the phone; media idle fade | #210 |
| Telltale overflow slots | #211 |
| Band in design pixels | #212 |
| Chromium zoom off; widget scale bounded 0.6–1.25 | #213 |
| Ring off the lit telltales | #214 |
| **Warning printed on the dial, Honda 10th-gen style** | #216 |
| Android Auto mark follows the phone | #218 |
| 12 / 24-hour clock setting | #220 |
| **About page** | #221 |

### The car in the centre, and why it was reverted

Built from real CA5 proportions — 179.0 × 67.0 × 53.0 in, 102.3 in
wheelbase. Camera swept −26° to −42° azimuth and 30° to 75° elevation;
the far-side doors never emerge from behind the roof at any 3/4 angle,
so a plan view is the only angle showing all four doors, hood and
trunk at once.

The owner rejected it: *"it tries to look like a car, but it's like
not even just too cartoony, but it just doesn't look like a car."* The
medium was the problem, not the geometry — vector line art against the
shaded renders he had in mind. He has since produced a good Meshy
render.

### The dial notice

Three 10th-gen Civic reference photos, and the design in one sentence
of his: *"fade out the center, like how Honda does it, and still show
the tip of the speedometer."* Geometry measured against the dial:
numerals at r=32, ticks from r=38, needle to r=40, fade at r=28.

On the speedometer and not the tachometer because the fade hides a
repeat there, whereas the tach's centre carries the rpm figure, which
appears nowhere else.

**Only faults take the face.** `ecu_link`, `maintenance` and
`low_fuel` are excluded: standing conditions, and a message that
cannot be resolved in the next few minutes becomes furniture.

**No "See your dealer."** He *is* the dealership. Faults name the
shop — **MarCel**, his spelling, his children's names combined — and
the two that mean stop the car say "Stop safely".

---

## 2026-12-28 (overnight): six fixes, and four things never wired

| | PR |
|---|---|
| Charging and airbag stay put; unmonitored lamps read faint | #185 |
| Two audit findings closed at the Pi | #186 |
| **Revert the frank-can hardening entirely** | #187, #188 |
| Four things the owner spotted by looking at the screen | #189 |
| The last two of the six, and a test so there is no seventh | #190 |
| The speedometer gets a scale | #191 |
| How many gears the car has | #192 |
| **The odometer has never counted a single mile** | #193 |
| The notification slot, and a SIMULATED tag | #194 |
| The boot sweep stops using pictures of a dial | #195 |

### The one that broke the Pi (#186–#188)

#186 hardened `frank-can.service`. The service failed with
`Permission denied` and `status=126/n/a`. #187 removed the filesystem
directives on a theory and **failed identically** — proving it was a
guess shipped with unearned confidence. #188 reverted byte for byte;
the error then *changed* to `can0 does not exist after 10s`, which is
the HAT not being plugged in.

**The diagnosis, after the fact:**
`CapabilityBoundingSet=CAP_NET_ADMIN` strips `CAP_DAC_OVERRIDE` and
`CAP_DAC_READ_SEARCH`, so root could no longer traverse `/home/fran`,
which Raspberry Pi OS creates `0700`.

### Four things found by looking at the screen (#189)

**The band was a stripe, not a glow** — a `linearGradient` running
`y1="1"` to `y2="0"`, so the tint varied by *height on screen*.
Re-measured along nine angles: alpha 20/255 at r=30.3 climbing to
48/255 at r=44.5, **fading in from nothing at 28.1**.

**The VTEC outline was structurally wrong** — a stroked copy of the
text. A stroke has a hard edge on *both* sides, the one thing a glow
does not have.

**The background watched your speed, and was broken without an ECU.**
With no ECU, `speed` is undefined, `undefined <= 85` is **false**, so
every channel came out `Math.round(43 + 18 * NaN)`. Separately,
`.animate-breathe-red` was applied **nowhere**. **Both things were
true at once: the CSS was dead *and* a real speed-driven background
existed.**

### The odometer had never counted a mile (#193)

`backend/odometer.py` is one of the most carefully built things in the
project. **Twenty-four tests. All green.** `run_source` took
`odometer=None` as a default and `server.py` passed two arguments, so
`if odometer is not None` was never true.

The frontend half was correct the whole time, faithfully displaying a
number nothing incremented.

---

## Earlier history, condensed

Full detail in git. The lessons live in `verification-lessons.md`.

- **2026-12-27 (evening), #175–#179:** overflow lamp rows; readout
  slot picker; the Default Layout gets the Track treatment; four
  backend test fossils retired. **The gauge faces were photographs** —
  artwork counting to 8000 under a scale going to 12000.
- **2026-12-27 (earlier), #164–#174:** VTEC from the ECU's own
  `vtec_active`; **the tachometer was four faults wearing one coat**
  (#167) — `CRESCENT.maxRpm` hardcoded, `redline` doing double duty,
  `yellow_shift` not a colour, `red_shift` doing nothing on Track.
- **2026-12-26, #141–#163:** Wi-Fi and Bluetooth made real; ISO
  telltales; **all Emergent scaffolding purged** — 276 files, 26,926
  lines. `frontend/plugins/visual-edits` read a code-server password,
  allowed CORS from `emergent.sh`, and committed to source via
  `execSync` whenever `NODE_ENV !== "production"`.
- **2026-12-25, #125–#140:** the settings rebuild. Of thirteen stored
  settings **five did nothing**; three displayed fabricated text,
  including a short fuel trim that was **a sine wave of the wall
  clock**.

---

## Staleness: the recurring bug class

**When a thing is correct at the moment it is written and nothing
refreshes it, it is not correct — it is a fossil.**

1. The launcher was a copy (#122). Now a symlink.
2. `running` was written once (#124). Now heartbeated.
3. Thresholds and shift points duplicated and drifted (#134, #137,
   #152, #167).
4. Documentation describing things that were never happening (#103,
   #112, #113, #115).
5. A comment that argued for keeping dead code (#163).
6. A constant that outlived its own scale (#167).
7. A slice that was correct for exactly eight (#175).
8. Artwork that outlived the setting it depicted (#177, #195).
9. Tests for routes deleted on purpose (#178).
10. Two copies of one invention, one missed (#179). **When you find a
    fabricated value, grep the file for the rest before moving on.**
11. **A setting read by one cluster only** — seven instances. Held
    shut by `settingsByCluster.test.js`.
12. Copy written for a screen that was never built (#184).
13. Dead CSS remembered as a feature (#189).
14. **A correct unit nobody calls** (#191–#195) — five in one night,
    including a 24-test odometer module production never invoked.
15. A third copy of a number that was already a setting (#195).
16. **A whole component nobody mounts** (#232) — `BulbCheckSequence`
    was imported by nothing, and #222 had optimised it a night
    earlier. **A test that a thing works is worth less than a test
    that it is reached.**
17. **A lamp with a signal, a severity and no way to draw** (#230) —
    `airbag_warning` had no `WARNING_CONFIG` entry and rendered an
    empty box.
18. **Behaviour fixed on one cluster only** (#238, #239, #241, #245) —
    four instances, three of them in one night and two from hours
    earlier. Held shut by `sharedBehaviour.test.js`.
19. **A fact stated in two tables** (#244) — `PERMANENT_LAMPS` and
    `permanent: true`, which drifted exactly once. Derive rather than
    guard where the derivation is honest.
20. **A comment that was wrong when written** (#244) — claimed
    `critical` governed hiding. It governs the pulse. Prose in a file
    can be wrong; a test cannot be wrong and green.
21. **A prohibition that outlived its reason** (#245) — a test banned
    `useState(0)` from a whole file to prove the needles were
    ref-driven, and broke when a different gauge legitimately needed
    state. Scope a ban to the region it means.
22. **A source that was only ever true in development** (#258) — the
    Android Auto mark beside the settings cog polled
    `/api/dhu/status`, the Desktop Head Unit, which is the development
    emulator and is never running on the car. Not a value that went
    stale: a source that could only ever be true on a desk. Two
    indicators for one fact, and the one in the obvious place was
    wired to the one that never fires in the car.
23. **A check that reached a cluster but not all of its instruments**
    (#255, #256, #257) — the self-test was wired to Track's side bars
    and not its crescent tachometer, then to the crescent and not its
    shift lights. Instance 18 one level down: `sharedBehaviour` asks
    which modules a cluster reaches, not which of its instruments a
    behaviour actually touches.
24. **A computed value that nothing referenced** (`1515b1b`) —
    `speedoScale(speedo_max, unit)` was called at the top of
    `Neoclassical` and its result never read, while the face drew from
    a hardcoded `MPH_MAX = 130`. The setting said 160, the dial said
    130, and the needle ran past the last numeral. Instance 14 —
    *a correct unit nobody calls* — with the call present: **a
    computed value that nothing uses is worse than no computation,
    because it reads as wired up.** Grep for the result of every
    derivation, not only for the derivation.

---

## Settled — do not relitigate

### Screen ownership
**The dash stays in charge.** FRANK renders Maps' turn-by-turn and the
media slot **in its own type**, from the data channel, not projected
pixels.

### Deployment
`git pull`, then `fetch_frontend.sh`, then restart. **npm, not yarn.**
Raspberry Pi OS **Lite**, deliberately. The build is `npm run build`
(craco). Tests are `npx craco test --watchAll=false`.

### Honesty rule
A gauge reading a default is worse than one reading nothing. It cuts
**both ways**: dashes for a signal that *does* have a source is the
same failure. `Number.isFinite` is not the test — a stale number is
finite.

Extended to: **navigation** (a frozen turn arrow is dangerous; media
is the deliberate exception to the timer); **controls** (#135, #140);
**claims** (#131); **colour** (#152); **absence** (#164 — draw nothing
rather than a dark indicator); **furniture** (#175 — a dark slot among
the main eight means "watched, and fine" and earns its space, an
optional lamp does not); **artwork** (#177, #195); **needles** (#179 —
a needle parked at zero is a reading); **hiding** (#184 — hiding
governs the quiet state only); **resting positions**; **the furniture
around the gauges** (#189); **zero** (#191); **the dial's own top**
(#191 — the km/h dial rounds up, never down); **simulation** (#194);
**what a setting can honestly claim** (#192).

Extended to **three states, not two** (#219): a source never asked and
a source that answered nothing are different facts, and a dead backend
must not look like the first two seconds after boot.

Extended to **duration** (#216): what earns the middle of a dial is
how long it lasts, not how bad it is. A message that cannot be
resolved in the next few minutes becomes furniture.

Extended to **the bulb check** (#233, #245): lighting a lamp or a
danger mark during a self-test claims *this bulb works*, not *this is
wrong* — so it overrides the hidden rule, the unmonitored rule and the
unavailable rule, which real clusters do too. An unfed gauge sweeps
anyway, so a cluster with no CAN reads as disconnected rather than
broken.

Extended to **evidence** (#234): warnings are suppressed only on
evidence. "rpm is available **and** below the threshold", never "rpm is
below the threshold" — a missing sensor must not mute a warning.

Extended to **held space** (#230, #240): a slot reserved for something
not yet wired draws nothing at all. An unlit outline is a claim that
the thing is being watched.

Extended to **a signal the car cannot have** (#260): held space assumes
a source that might one day arrive, and a faint lamp says *not watched
yet*. FRAN has no airbags, and no 1989 Accord did, so faint is a claim
about a future that cannot happen — and it spends a slot in the row
where slots are the scarce thing. The catalogue entry stays, because it
is correct for a car with airbags; the **layout** stops asserting that
FRAN's restraints are watched.

### Verification
See `verification-lessons.md`. The short form: **render it, do not
reason about it**; **break every new test on purpose**; **a compile is
not a load, and a green suite is not a working system**; **a config
file read only as text has been spell-checked, not tested**; **an
untestable fix is a hypothesis and should be labelled one**; **assert
that a scripted edit matched something**; **measure with the font that
ships**; **strip comments before scanning source**; **bound a source
scan at the thing it is scanning**; **test that the cluster calls the
helper, not only that the helper is right**; and **when a break test
passes, suspect the assertion before the code**.

### The latch
Simulation only if CAN has *never* been live this session. Once a real
frame decodes, CAN owns the dash permanently.

### Motion lockout (#87)
Switching cluster is blocked while moving. Unknown speed counts as
moving **once CAN has latched**.

### `unavailable` ≠ `off`
A dark TPMS lamp on a car without TPMS means *no information*.

### Rendering
**No `filter: blur()`, ever.** The substitutes are a flat `rgba`
scrim, a radial-gradient scrim, or a **radial-gradient bloom** for a
text glow. As of #181 no `filter:` rule of any kind remains.
**Opacity on a large clipped SVG element is not free.** **No
`setState` inside `requestAnimationFrame`** — the last offender went
with `BulbCheckSequence` in #232. A **stepped interval at 50ms** is a
different shape and is fine for a segmented bar (#245).

**A React inline style is not handed back by clearing it** (#236).
React only re-applies a style when its own virtual value changes, so
clearing a transform it set leaves the element with none at all. Drive
it *to* the value React means, and let the next real change take over.

**SVG gradient ids are global to the document** (#177). **An SVG with
no `viewBox` has no intrinsic coordinate mapping.** An SVG `<text>`
neither wraps nor clips.

**jsdom** drops CSS values it cannot understand including
`radial-gradient()`, normalises colour to `rgb()`, and has no layout —
every `getBoundingClientRect` is 0. **CRA's jest sets
`resetMocks: true`**; set mock implementations in `beforeEach`.

Panel geometry: 1920px across 292.5mm = **6.56 px/mm**. Touch targets
are sized in millimetres and converted once.

### The backend's PATH is the venv only
**Any module shelling out must name the binary absolutely** —
`/usr/bin/systemctl`, `/usr/bin/nmcli`, `/usr/bin/bluetoothctl`,
`/usr/sbin/ip`.

### Privilege
The dash may `start`/`stop` exactly `frank-openauto.service` and
`frank-openauto-setup.service`. Radio switching adds
`/etc/sudoers.d/frank-radios`, four fixed command lines. Commands are
fixed lists, never shell strings; a request names an *action* that is
looked up, never a unit. `visudo -c` validates before install.

**No sudo wildcards anywhere.** Navigation, media and Android Auto
POST endpoints are **loopback only** — the guard is
**`require_loopback`**, not `_require_loopback`.

**systemd capability bounding is not free** (#186–#188).

### CAN transmit
**Narrowly permitted for standard diagnostic requests only**, behind
the gate. `HondataCanSource` still transmits nothing.

The interface runs in **normal mode rather than listen-only** on
purpose: with the dash as the only other node, listen-only would leave
the KPro unacknowledged and drop it to bus-off.

Bench-testing on the 2020 Civic: DLC pin 6 = CAN high, pin 14 = CAN
low, pin 5 = ground. **Turn off the HAT's 120Ω terminator** and bring
the interface up **listen-only** for that.

### Gear encoding
KPro raw: 0 = 1st, 10 = neutral, 11 = reverse. **Neutral and reverse
are measured** by real switches; **forward gears are calculated** by
the ECU from the rpm/speed ratio against a KManager table. FRAN's KPro
came out of an RSX, so until that table matches the gearbox the
forward gear reported can be wrong, and `translate_gear` will not
catch it.

KPro cycles 100 Hz across ten IDs, so one channel lands near 14 Hz
against a 60 Hz panel.

---

## Panel sourcing — the open hardware question

The current Waveshare 12.3" is **300 cd/m²**, which washes out in
Arizona sun.

| option | brightness | temp rating | cost |
|---|---|---|---|
| current Waveshare 12.3" | 300 cd/m² | — | owned |
| Waveshare "12.3inch HDMI LCD" | 600 cd/m² | −20~70 °C | $169.99 |
| Tesla LA123WF1-SL01 + LCDtek | 720 cd/m² | −40~+85 °C | £200+ duty |
| generic bar LCD + HDMI board | 850 cd/m² | not stated | ~$250 |

**The Tesla panel is the only one rated to survive a parked Arizona
cabin.** It is **LG LA123WF1-SL01**, active area 292.032 × 109.512 mm
against the current 293.10 × 110.20 — about a millimetre apart, so
**every layout carries over**.

**The gotcha:** it uses **left/right dual-port LVDS, not odd/even**. A
generic RTD2556 board gives a split image. The **LCDtek/Disteck
IFL123** realigns exactly that. LCDtek quoted **LA123WF4-SR08**, a
different panel — SR variants appear to use **RSDS rather than LVDS**,
so whether that board can drive an SL01 is the open question. Awaiting
reply.

**Storage:** moving to NVMe on the Pi 5. Prefer a board that mounts
*underneath* via PCIe so the GPIO header stays free for the CAN HAT.

---

## Roadmap

### Next
1. **Confirm #251 and #252 on the panel.** Two races were found
   behind the needle snap and Track's missing sweep, both of the
   same shape — correct in a warm container, wrong on a Pi. Fixed
   and break-tested; neither seen working on the hardware that
   shows the fault. If the snap survives, the next lever is **when**
   the self-test runs rather than how: it fires at mount, the
   busiest moment of startup.
2. **The '89's telltale row**, which the real housing carries across
   its top and this cluster does not draw at all. The dial
   measurements are in as of #247.
3. **The CAN service hardening, redone.** The script needs to move
   somewhere root can reach without `CAP_DAC_OVERRIDE` — probably
   `/usr/local/lib/frank/`. **Needs the owner at the Pi.**
4. **Bluetooth media controls** (AVRCP over BlueZ). `org.bluez.
   MediaPlayer1` offers Play, Pause, Next, Previous *and* Position and
   Duration, which supplies the progress bar honestly. Watch for two
   sources of track metadata disagreeing.
5. **The transmit path** for the scan tool, then live PID display and
   road-test graphs.

### Then
- The signal registry proper, and a mapping screen — see
  `adding-a-signal.md`.
- The editable tab; profiles saveable as `profilename_User1`.
- A **Honda factory CAN decoder** (Civic) as a second source beside
  KPro. Needs a real `candump` capture.
- The '89's remaining spec decisions: New/Aged, Stock-mix vs All-ISO
  lamp wording, the odometer drum, lens-tinted telltale squares, green
  night illumination.

### Source discovery
Scan at boot, then bulb-check only the lamps that exist. **Learn once,
then verify**: a module in the recorded set that does not answer is a
**fault, not an absence**. Build it as **source** discovery — a CAN
module *or* a wired GPIO input.

This is also the right long-term home for `lamp_visibility`, and where
real door, hood, trunk and belt switches would land, which is what
retires the simulated notifications in #194.

---

## Backlog

### Fuel
**Range-based low fuel warning.** Needs a fuel level sender wired to a
KPro analog input and a consumption figure.

### Design
- **161 ISO symbols remain in the library with no component.**
- Element system with declared relationships, so layouts become
  placement files rather than hand-drawn.
- **The 15 candidate layouts** (A–O, in `design/layouts/`) are the
  design reference. Twin Ring is layout G; Neoclassical '89 is closest
  to layout A.
- **The needle crosses the numerals** on the Default Layout's round
  gauges at some angles, which can make `8` read as `0`. A look
  decision.
- `honda-logo.png` is still shipped and used by the boot sequence.
  Deliberate: a brand asset with a geometric fallback behind it.

### Audit findings CLOSED 2027-01-01, both confirmed on hardware

- **`frank-can` ran as unbounded root** — closed by #289 and #290.

  #186 tried to bound it and the CAN link died with status 126.
  #187 removed the filesystem half on a theory and it failed
  identically, which is what identified the real cause:
  `CapabilityBoundingSet` drops `CAP_DAC_READ_SEARCH`, and
  `ExecStart` pointed three levels inside a 0700 home.

  What made the third attempt stick was **splitting it**. #289 moved
  the script to `/usr/local/lib/frank` (0755, root-owned) with no
  hardening whatsoever, and that was proved on the Pi on its own
  before anything was bounded. Only then did #290 add the capability
  set — and only the capability set. systemd's own report:

      CapabilityBoundingSet=cap_net_admin
      AmbientCapabilities=cap_net_admin
      NoNewPrivileges=yes
      Process: 3548 ExecStart=/usr/local/lib/frank/can_up.sh
               (code=exited, status=0/SUCCESS)
      can0: <NOARP,UP,LOWER_UP>  bitrate 500000

  The lesson is the ordering, not the directives. #186 fixed the
  dependency and the thing depending on it in one commit, so its
  failure could not be localised. Landing the prerequisite alone,
  and verifying it alone, is what turned a two-evening mystery into
  two clean steps.

  **Filesystem protections remain deliberately absent**, for the
  same reason: #186 bundled them with the capabilities and nobody
  could tell which half broke the bus. A test enforces their absence
  and explains why. They are the next step, on their own.

- **CORS origin list** — closed by #288. Replaced `*` with an origin
  regex over loopback, the private ranges, link-local and `.local`.
  A *range* rather than a list specifically to avoid #161: apiUrl.js
  derives the backend from `window.location.hostname`, so a pinned
  list goes stale on the next DHCP lease. Every address DHCP can hand
  out already matches; every public origin is refused.

  Starlette evaluates the pattern with `fullmatch`, not `match` — so
  the `^`/`$` anchors are not what stop `192.168.1.1.evil.com`. The
  first version of the test used `re.match`, which anchors the start
  by itself, and a break test removing `^` passed. Tests now check
  under both `fullmatch` (the production path) and `search` (what
  makes the anchors load-bearing if the pattern is ever reused).

### Audit findings not yet acted on
- **Bluetooth pairing** is open by default with no confirm code.
- **The Reboot button** in settings does nothing.
- **Filesystem protections on `frank-can`** — see above; held back
  deliberately, not overlooked.
- The Reboot button does nothing.
- `/api/diagnostics` exists but no frontend consumer calls it.

### Repo and Pi loose ends
- **196 remote branches**, essentially all merged. Audited 2026-12-26
  at 112: nothing stranded. `delete_branch_on_merge` still needs the
  owner — **Settings → General → "Automatically delete head
  branches"**.
- Journald cap (`SystemMaxUse=50M`) and swap sizing.

### Needs the car
Real `candump -l can0` to settle temperature signedness, gear
encoding, **whether KPro reports its active calibration** (decides
whether "+R" is real or a paint job), and whether KPro puts anything
unique on the wire.

**The vitals and the shift lights can both be seen without driving** —
CAN HAT on KPro, key on, engine idling in the driveway is enough. Only
speed needs the car moving.

---

## Security

The goal: **stop someone stealing the dash**, a different problem from
stopping someone stealing the car. A lock in the **ECU** stops the car
being driven; a lock in the **dash** only makes the dash worthless
once removed.

**VIN is a weak basis for either.** A 1989 Accord has no factory bus;
KPro's stream very likely carries no VIN; the ECU came from an RSX.

**Better shape, parked until there is wiring**: pair the Pi with a
small hidden board elsewhere in the harness, with an owner recovery
code so a repair never locks the owner out.

`frank-vnc` is installed **disabled by default** — a VNC server
auto-starting on a car's computer is the owner's decision. x11vnc
truncates passwords to 8 characters and the session is unencrypted:
LAN only, **never forward port 5900**.

---

## Parked ideas

**A microcontroller sidekick (STM32).** Own the wired warning lamps so
they never depend on the Pi being alive; watch ignition and shut the
Pi down cleanly before power drops; hold the pairing secret. STM32
over ESP32 — deterministic, CAN on many parts, and **no radio**. Not
redundant with the CAN HAT: if the Pi hangs the HAT goes deaf with it.

**Bluetooth-triggered Android Auto.** On Bluetooth connect, Android
Auto starts as a **background service**; the symbol lights to show it
is ready; the screen **never switches by itself**. **Explicitly
parked** — *"I'd say we leave this on the bench for now."*

**Dash cooling, Arizona.** The worst heat is parked in the sun with
the car off, when the Pi is off too. Electronics tolerate sitting hot
far better than running hot, so the risk window is the first minutes
after start.

**An enclosure.** One printed box holding the Pi, the M.2 board and
the CAN HAT, so a shop that pulls the dash sees a part rather than a
project.

---

## Modes

Leaning toward two: **Comfort** and **+R**. The test for whether a
mode deserves to exist is *does the car behave differently, or only
the dash?* If only the dash it is a skin — and naming a skin "+R"
teaches you the badge means nothing.

A mode that changes **what the dash prioritises** is honest even with
nothing changed under the car: Comfort = trip, media, range; +R = oil,
boost, shift lights, lap timer. Two instruments, not two themes.

An Eco *mode* is probably redundant — Honda's ECON changes throttle
mapping and the A/C compressor. If FRANK can change neither, the
button is a light that does nothing.
