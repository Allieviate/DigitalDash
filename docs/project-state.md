# FRANK — project state and backlog

Running record for the digital cluster in FRAN (1989 Accord LX, K24A2,
Hondata KPro, Raspberry Pi 5, 12.3" 1920×720 panel).

Read this first in a new session. Last updated 2026-12-30 (midday).

Method lives in `verification-lessons.md`. This doc is state.

---

## Where it is now

Repo `Allieviate/DigitalDash`, branch **`Version-3`**, all PRs merge
there directly. Latest merged: **#252. Zero open PRs.**

Suites: frontend **1565**. Backend **541**.

**Three clusters are built.** The *ids* are `classic`, `hybrid` and
`neoclassical`, deliberately unchanged since #164 renamed the labels.

| cluster | what it is |
|---|---|
| **Default Layout** (`classic`) | the Twin Ring — two large dials. First in the picker |
| **Track** (`hybrid`) | S2000 crescent tach over an FL5-style valley. `DEFAULT_CLUSTER_ID` |
| **Neoclassical '89** (`neoclassical`) | the three-dial '89. Built #240, corrected through #243 |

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

**The cluster runs a self-test at key-on** (#233, #239, #245): needles
sweep, segmented bars run their fill up and back, and every telltale
lights — on the real instruments, on both clusters. Boot reaches the
dash at **7.5s**, self-test done by **9.0s**.

**The dash has a WebSocket** (#217) — it had never used one; the
handshake was answered 404 and the frontend polled sixty times a
second. **Needs an install on the Pi** — see *Owed on the Pi*.

**The odometer counts** (#193). It never had, at any point in the
project's life.

**The telltales are ISO 7000 symbols**, from a cleaned 174-symbol
library. Thirteen are drawn as components; the rest are artwork with
no component yet.

**A scan tool is half built.** The DTC decoder and the policy gate are
merged; no transmit path exists yet, so TX on `can0` is still zero.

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
| **the needle snap** | **his eyes** — two races found and fixed in #252, neither seen fixed on the hardware |
| Bluetooth media controls | a phone and BlueZ to test against |
| CAN hardening, CORS origin list | the Pi, with the HAT |
| door / hood / trunk notices | signals that do not exist on the car |
| the car model in the centre | the Meshy download, about $12 — grab the full GLB/FBX |
| the '89's telltale row | **ready to build** — the twelve squares are recorded in the '89 spec |
| New/Aged, lamp wording, night glow | five spec decisions that want his eyes before being drawn |
| SIMULATED tag — keep or drop | his call |
| ten dead gauge PNGs, 432 KB | his artwork; awaiting permission |
| versioning | agreed; starts once the layouts are final |
| layout import | parked at his request |
| STM32 safety backup | parked until the dash goes in the car |

---

## 2026-12-29 → 30: the cross-layout sweep, and the '89 (#222–#245)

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

**Still open: the snap persists on the Pi.** Measured here the needle
eases −95° → −15° over ~420ms with no jump. The owner still sees it
snap, on a build that provably contains the fix. Unexplained.

### Lamp placement, settled

| | lamps |
|---|---|
| top left | check engine, service, SRS |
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
housing is not drawn at all, and the km/h inner ring reads as
scattered where its numerals fall between the mph marks.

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

### The night of the 30th: three races, one shape (#251, #252)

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
| #251 | Track's sweep re-rendered **370 SVG elements, 20 times a second** |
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

**All of it is still a hypothesis** until he sees it on the panel.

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

### Audit findings not yet acted on
- **`scripts/frank-can.service` has no `User=`**, so it runs as root
  with `ExecStart` pointing into the user-owned checkout. The finding
  #186 tried to address and #188 reverted.
- **CORS**: `allow_credentials` is **False** as of #186, so a
  permissive `allow_origins` no longer grants a cross-origin page any
  authority. **Pinning the origin list is still open** and wants the
  owner on the bench: a wrong origin means every API call fails and
  the dash goes static — the #161 failure mode.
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
