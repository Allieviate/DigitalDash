# How this project verifies things, and the times it didn't

Companion to `project-state.md`. That doc carries the state; this one
carries the method, because every entry here was paid for by something
shipping broken.

Read this before claiming something works.

---

## The shape that keeps recurring

**A thing can pass every check you ran and still be dead, if none of
the checks ever loaded it.**

| | what passed | what was broken |
|---|---|---|
| #138 | compiled, 206 tests green | cluster threw on mount — nothing rendered it |
| #150 | compiled, all tests green | telltales drew black — jsdom can't compute SVG paint |
| #161 | `py_compile` clean, 473 tests green | backend died at startup — nothing imported `server.py` |
| #186 | 507 tests green, the unit file asserted line by line | the service would not execute at all |
| #193 | 24 tests green on the odometer module | production had never once called it |
| #215 | compiled, every test green | **a fault light blanked the whole dash** |
| #232 | a component with its own passing tests | **nothing imported it** — and #222 had optimised it the night before |
| #283 | both small needles green and one of them visibly right | **both pointed the wrong way** — the fuel sender is unwired, so that needle sat at the one value where right and wrong agree |
| #296 | `bt_media.py` fully tested, its route exposed | **the frontend never called that route** — the dash polls `/api/media`, which never read BlueZ |
| #297 | a script and unit tracked, pushed, reviewed | **nothing installed them and nothing triggered them** |

Each time the suite was honest about what it covered and silent about
what it didn't. **A green suite over a dead system is worse than a red
one, because it gets believed.**

#232 is the purest form: `BulbCheckSequence.jsx` was imported by
nothing, so the startup lamp check had never run on the car, and a
PR a night earlier had carefully rewritten its needle sweep from 120
state updates a second to a ref-driven transform. Real work, on a
screen no boot ever mounted. **A test that a thing works is worth less
than a test that it is reached.**

The same silence shows up without a casualty, and is worth noticing
there too: removing **five dead settings keys** in #163 broke not one
of 481 tests. Nothing was harmed, because nothing read them — which is
precisely what the silence was telling you, if you asked it the right
question. *What would have failed if I were wrong?* is the question,
and "nothing" is an answer about the suite, not about the change.

**#176 is the same shape in a quieter register.** `sanitizeSettings`
branched on the type of each default — number, boolean, string, plain
object — and had no branch for an array, so an array setting matched
nothing and kept its default. It could be written. It raised no error.
It came back as the default every single time.

The guard is a round trip over **every key in `DEFAULT_SETTINGS`**,
whatever its type, asserting a changed value survives — not another
test for the types that already worked.

### The guards that now exist

- `cluster/__tests__/clusterMounts` and
  `components/hmi/__tests__/screensMount` — mount every screen. They
  assert almost nothing about behaviour and everything about
  existence: dead zones, hooks out of order, missing imports, bad
  destructures.
- `backend/tests/test_server_imports.py` — imports `server.py` the way
  uvicorn does, and pins every route the frontend calls.
- `cluster/__tests__/lampIcons` — walks every rendered icon and
  asserts no shape is left to SVG's default fill.
- `contexts/__tests__/noDeadSettings` — every key in
  `DEFAULT_SETTINGS` must be read by non-comment code somewhere.
- `contexts/__tests__/settingsRoundTrip` — every key survives being
  saved and loaded, whatever its type.
- `cluster/__tests__/settingsByCluster` — every key reaches both
  clusters or is declared one-sided with a reason, and the
  declarations are themselves checked for staleness (#190).
- `cluster/__tests__/lampTablesAgree` — the two lamp tables say the
  same thing about the lamps they share (#237).
- `cluster/__tests__/sharedBehaviour` — which modules each cluster
  must reach, and which it must not (#241).
- `backend/tests/test_odometer_wiring.py` — the signal loop actually
  feeds the odometer (#193).

Each was written by first reproducing the failure, then confirming the
new test fails on it.

**Three of those read the import graph**, via `lib/importGraph.js`,
rather than the folder a file sits in. A module's cluster is decided
by who imports it, and #241 found a real miss on that basis the first
time it ran: `gaugeNotice` had become reachable from Track, which has
no speedo dial to paint a notice on, because the self-test hook
imported an angle helper from the other cluster's gauge pod.

---

## A line that is never reached is not a line that works

**#215 is the sharpest instance in the project, and it shipped.**
`CriticalWarningBanner` rendered an `<AlertTriangle>` that nothing
imported. The component returns `null` until a critical warning
fires — so the undefined identifier sat on a branch no render ever
took, the build stayed green, and every test passed.

The first time oil pressure, coolant or **an ordinary check engine
light** came up, React threw mid-render and the entire cluster went
blank. A fault light blanked the dash.

This is not the dead-code shape above. The code was live, reachable,
and correct-looking; what was missing was any execution that took the
branch. **An early return is a coverage cliff**, and the code past it
is exactly the code that runs when something has already gone wrong —
which is the worst moment to discover a crash.

**Mount every component in its alarmed state, not only its quiet
one.** The quiet path had been proving nothing about the loud one.

**It happened again on 2026-12-30**, in a module rather than a
branch: `selfTest.js` was edited to use `useEffect` and imported only
`createContext` and `useContext`. The build printed *Compiled
successfully* with no warning, and the entire app rendered **blank** —
no error in the console, nothing on screen. An undefined identifier at
module scope takes the whole bundle down, and the build will not tell
you.

**A build is not a load.** The check after any edit that adds an
identifier is to open the page, not to read the compile output.

---

## A working fallback hides the failure it is covering

**#217.** `requirements.txt` declared plain `uvicorn`, which carries no
WebSocket implementation. Every handshake was answered **404**. The
frontend caught that, fell back to polling, and the dash worked
perfectly — at **sixty round-trips a second, forever**, for the
project's whole life.

Nothing was broken from the outside. The gauges updated. No error
reached a log anyone read. The fallback was doing its job so well
that the thing it was standing in for had never once run.

**A fallback that never reports being used is indistinguishable from
a feature that works.** Where one exists, something has to count it:
a log line the first time it engages, a status the About page can
show, or a test asserting the primary path is the one taken. And when
a declared dependency has optional extras, **the extra is part of the
declaration** — `uvicorn` and `uvicorn[standard]` are different
packages wearing one name.

**An absent signal is the same cover with no fallback in it.** Both
of the '89's small needles had a hand-written sign, and each had
exactly the sign the other needed — each swung a whole span past the
wrong end of its own arc (#283). Only the coolant could be seen to be
wrong. The fuel sender is not wired, so that needle sat at zero,
**which is the one reading where the broken expression and the correct
one agree.** The gauge was just as wrong and had no way to show it.

The signal being absent did not make the code correct; it made the
fault invisible, and it would have surfaced the day a sender went in,
as a gauge that had "always worked". **Where an instrument has no
source yet, the suite is the only thing that can see it at all** — so
drive it from both ends in a test rather than waiting for the signal,
and be suspicious of any expression whose two versions agree at the
value your input is stuck at.

The fix is worth copying: the sign was **removed** rather than
corrected. `between(fEmpty, fFull, f)` names the two ends, which the
gauge already named deliberately, and a test asserts the *shape* —
that no needle angle on this gauge may be built by adding or
subtracting SPAN from an end again. A correctness property outlives
the instance.

The related trap, from the same PR range: **two nulls that mean
different things.** A backend that has died and a backend not yet
polled were both `null`, both mapped to UNKNOWN, and UNKNOWN counted
as available — so dead gauges showed invented values (#219). Three
states now, with a frozen sentinel after three failed polls.

---

## Behaviour fixed on one layout is behaviour fixed on no layout

**The single most valuable question asked in this project**, and it
came from the owner rather than from the suite:

> *"Make sure that the things that we're fixing, in regards to the
> things that are staying across layouts, are actually being fixed
> across layouts."*

It found **three real misses in one night**, two of them from work
shipped hours earlier:

| what | shipped in | the miss |
|---|---|---|
| the coolant amber band | #231 | Track still went normal → red at 110 |
| the startup self-test | #233 | switching to Track skipped the bulb check |
| the check engine colour | — | red on one cluster, amber on the other |

None was caught by 1500 passing tests, because each change was tested
against the layout it was written for. `sharedBehaviour.test.js` now
holds the line, and caught a fourth on its first run. A fifth turned
up in #245: Track had the bulb check but not the sweep.

**When a change is to behaviour rather than to one layout's geometry,
the question is not whether it works — it is which layouts it reached.**

A probe written for one layout will also lie about the other: checking
Track for red above 110 °C found none at 113, because the probe
searched for `#EF4444`, the Default Layout's red. Track's is `#ff2a1a`.
**A cross-layout probe reads each layout's own palette.**

---

## Test that the caller calls it, not only that it is right

**The single most expensive lesson of 2026-12-28.** Five correct units
shipped in one night with nothing checking that anyone calls them, and
every one was found by a deliberate break rather than by the suite:

| | the unit | what the break proved |
|---|---|---|
| #191 | `speedoScale` | putting `max={160}` and the hardcoded tick array back into `Dashboard.jsx` left all 996 tests green |
| #192 | `gearStack` | nothing checked either cluster used it |
| #193 | `Odometer` | 24 tests green on a module production never called |
| #194 | `NotificationSlot` | deleting it from `Hybrid.jsx` left all 1072 tests green |
| #195 | both startup screens | converting them changed the test count by **zero** |

Every break *inside* each helper was caught. Not one break at the call
site was, until tests were written for it specifically.

**A correct pure function wired to nothing is what #137 and #163 both
were.** Unit tests pass because the unit works; they say nothing about
whether it runs.

Found again in #284, on a flag rather than a whole unit. The odometer's
tenths wheel is geared to the cable rather than carried, so `drumState`
takes a `continuous` flag — and every test of it **called `drumState`
itself and passed the flag in**. Removing the flag from the *call
site* left all of them green. **Testing the function proves the gear
exists; only the call site proves it is fitted.** An argument is as
capable of going unpassed as a function is of going uncalled, and a
test that supplies the argument cannot see either.

Two more from the same night, one layer further out again. The route
`/api/media/bluetooth` was built, exposed and fully tested, and **had
no caller anywhere in the frontend** — the dash polls `/api/media`,
which never read BlueZ at all, so every parser in `bt_media.py` was
green while nothing on the path from a phone to the screen called one
(#296). And a systemd unit can be the uncalled unit: the fault
screen's script and unit were tracked and pushed for several hours
with **nothing installing them and nothing triggering them** (#297).
Ask the question at whatever boundary the thing is reached across —
a call site, an HTTP route, an `OnFailure=` line.

### Where to put the assertion

At the **rendered output**, wherever possible. For a dial, that means
reading the numerals off the DOM — the only thing that can tell a dial
built from the setting from a dial built from a literal, because both
look identical in source review.

A single-value assertion is not enough: a hardcoded dial passes "shows
160" by coincidence. **Show it changing.** Two settings, two different
outputs.

### Where a rendered assertion cannot reach

Some things render identically whether the wiring is right or wrong.
`max` governs needle **position**, not tick text — so swapping
`max={speedo.max}` for `max={170}` leaves every numeral identical and
parks full deflection 20% past the last one. At a standstill, the only
state a test mounts these screens in, the needle is at rest either
way. **Three of four misses in #195 were that one cause.**

There the source assertion is the honest tool, and it should be
labelled as the weaker claim it is.

### Better than a test: make it unrepresentable

`run_source` took `odometer=None` as a default, so forgetting the
argument was a working call that quietly did nothing for the project's
whole life. It is now a **required parameter** — a `TypeError` at
startup, which is a bug that announces itself. Callers that genuinely
do not want mileage pass `None` explicitly, which reads as a statement
rather than an omission.

Similarly, `speedoScale` returns a `toDial()` so the call site has no
unit to get wrong, rather than trusting every caller to convert.

**And where a derivation is honest, derive rather than guard.**
`PERMANENT_LAMPS` was a hand-kept Set restating what Track's catalogue
already said with `permanent: true`, held in step by a test, and it
had drifted exactly once anyway. #244 derives it from the catalogue,
filtered to the lamps this cluster draws — the drift is now
unrepresentable rather than merely detected.

**When a break test finds a hole, ask whether the shape can be changed
so the hole cannot exist, before writing a test for it.**

---

## A fast machine is not slow hardware, and the gap hides races

**Three defects in one night had this shape**: correct in a warm x86
container, wrong on the Pi, and invisible to every measurement taken
here. They are not flaky tests. They are real races that only one of
the two machines is slow enough to lose.

| | what raced | why only the Pi saw it |
|---|---|---|
| #245 → #251 | Track's sweep re-rendered 370 SVG elements, 20 times a second | the container absorbs 7,400 reconciliations/sec; a booting Pi does not |
| #252, half one | React and the frame loop both wrote the needle's `transform` | the loop wins by volume at 60fps; starved, React's 14/sec wins |
| #252, half two | React took the needle back mid-travel, retiming 800ms to 100ms | smooth when little distance is left; a jump when the starved loop left the needle further out |

**The tell is two writers on one property, or one writer assuming it
gets its frames.** Neither is visible in a measurement that samples
the end state, and both measure perfectly in a container. The
questions that find them:

- *What else writes this?* If React sets a style from props and
  something also writes it imperatively, that is a race whatever the
  frame rate — the fast machine is just winning it.
- *What happens to this if the frames don't come?* An animation that
  assumes its loop runs is a different program when it doesn't.
- *When does this run?* All three fired at mount, during the busiest
  two seconds of startup. A container is warm by then; a Pi is still
  bringing up the backend, Chromium and the first paint.

**The fix shape, all three times, is to take a writer away** — not to
tune a timing. The sweep owns the needle outright while it runs and
React's style omits the property; the bar sweep writes attributes
instead of asking React to re-render.

### And counting the wrong thing is how the first one got written

#245 argued its way past the standing no-setState-in-an-animation
rule: *"a dozen short `<line>`s at 20 steps a second is a different
shape"* from a gauge pod redrawn 120 times a second.

That counted the elements that **change**. React re-renders the
**component** — 370 elements. The rule was right and the exception
was arithmetic on the wrong number.

**Count what re-renders, not what differs.**

---

## A config file read only as text has been spell-checked, not tested

#186 hardened `frank-can.service` and broke it on the owner's Pi.
Every assertion in that PR read the unit file as a **string**:
directive present, value correct, no typo. All true. **A unit that
parses perfectly can still refuse to execute.**

The actual fault was that `CapabilityBoundingSet=CAP_NET_ADMIN` also
strips `CAP_DAC_OVERRIDE` and `CAP_DAC_READ_SEARCH`, so root could no
longer traverse a `0700` home directory to reach the script. Nothing
textual about the file was wrong.

The same applies to sudoers drop-ins, polkit rules, udev rules and
systemd overrides. **If the artifact is interpreted by something other
than your test, your test is checking spelling.**

And when you do parse it, parse it the way the interpreter does. #297
added `OnFailure=` to `frank-kiosk`'s `[Unit]` section and wrote a
test to prove it landed in the right section — by reading the file
into a **dict of sections**. systemd does not. A duplicate `[Service]`
header collapses into the first key in a dict, so the test **passed
against a file carrying exactly the corruption it was written to
catch**: a first attempt had anchored on the first literal
`[Service]` in that file, which sits inside the comment recording the
last time a directive went in the wrong section, cutting the comment
in half and leaving a bare `[Service]` line systemd would have read as
a header. The test compares **ordered** headers now and checks where
the `StartLimit*` directives landed. Where a format permits a
duplicate and your parser silently merges it, your parser is not the
format.

Two smaller instances of reading an artifact the wrong way round:

- **Read permissions as octal, never off the symbolic column.** A
  setup-time check in #289 read character 10 of `stat -c %A` and
  compared it to `x` — wrong for any directory with the sticky or
  setgid bit, since `/tmp` is `drwxrwxrwt` and a setgid directory is
  `drwxr-sr-x`. Both would have reported *blocked* while being
  perfectly traversable, warning on every install. Its own test caught
  it, and the check is gone — the fix made it unnecessary — but the
  reading rule stands.
- **A key the platform no longer reads is not configuration.**
  `framebuffer_width`, `framebuffer_height`, `hdmi_group` and
  `hdmi_mode` are ignored by the Pi 5's KMS driver, and they carried
  1920×1200 on a 1920×720 panel (#293). Having no effect is why the
  wrong resolution never presented as a symptom. `systemd-analyze
  verify` is the equivalent check for a unit, and it is clean on
  #298's — the failure mode it catches, an unknown key silently
  disabling `StartLimit*`, has already happened once on the kiosk.

### And: an untestable fix is a hypothesis

#187 removed the filesystem directives on the theory that
`ProtectHome` was blocking a script under `/home`. **It failed
identically**, which both ruled out the theory and showed the fix had
been shipped with unearned confidence.

**When a fix for a hardware failure cannot be tested on hardware, it
is not a fix, it is a hypothesis — and it should be labelled one
before it ships**, in the PR and to the owner, so nobody reads a guess
as a repair.

#188 reverted the lot. The error then *changed*, which is what told us
the script was executing again.

**It closed on the third attempt, and what closed it was splitting the
change.** #186 fixed the dependency and the thing depending on it in
one commit, so its failure could not be localised — two changes, one
symptom. #289 moved the script to `/usr/local/lib/frank`, 0755 and
root-owned the whole way, **with no hardening directives at all**, and
that alone was proved on the owner's Pi: `status=0/SUCCESS`, `can0` up
at 500000. The traversal problem was therefore gone *before* the
capability set arrived in #290, rather than being fixed at the same
time as it. **Land the prerequisite alone and verify it alone.** The
guard test asserting the unit carried no hardening stayed in place
until that had happened, and a finding being real does not make the
first fix for it correct.

### Exonerated is not verified

The filesystem half landed last, in #298, and its own commit message
is careful about what the evidence is worth. #187 removed those
directives and the unit failed identically, **which proves they did
not cause the status-126 failure and proves nothing about whether they
work.** The traversal problem masked everything downstream, so the
unit has never once been observed running with them.

**Ruling a suspect out is not the same as testing it.** Two different
claims — *this did not break it* and *this works* — and only the first
is supported by a failure that happened anyway. The distinction
matters most exactly where it arose: an untested directive on the unit
that has already taken the car's only CAN link down twice. It is
listed as owed, with the commands, rather than counted as done.

A related discipline from the same PR: three directives are
deliberately **out**, each with a test pinning it out and the reason
why. `ProtectKernelModules` is redundant against a dropped
`CAP_SYS_MODULE`, and a second mechanism enforcing what the first
already enforces buys nothing and adds a failure surface.
`RestrictAddressFamilies` breaks `ip` outright unless it includes
`AF_NETLINK` — and `frank-fault-screen.service` sets `AF_UNIX` alone,
so **copying that line here would look tidy and kill the bus.** A
guard that records why something is absent is what stops the next
person helpfully adding it back as a bundle.

### The live case: a fix that measures clean and fails on the car

#236 fixed the needle snap at the end of the startup sweep — measured
here, the needle eases −95° to −15° over ~420ms with no jump. The
owner, watching the real panel, still sees it snap, on a build that
provably contains the fix. **Both observations are evidence; neither
is the whole picture.** It stays open rather than being guessed at
again.

**Two causes were found the next night** (#252) — React and the frame
loop writing the same property, and the pod taking the needle back
mid-travel. Both are real races with evidence behind them, both
shipped labelled as hypotheses, and **as of 2026-12-31 neither has
been seen fixed on the panel.** The entry stays here until he says it
is gone.

---

## Break every new test on purpose

A test you have never seen fail is a test you are trusting on faith.

This is not a formality. Across #175 to #245, **well over twenty of
the author's own tests were wrong before the code was**, and every one
was found by breaking it rather than by reading it.

Confirmed failures are recorded in the PR that adds them. Examples
that earned their place:

- A shift-light test passed for the wrong reason — it varied two
  parameters at once, so it still differed when one was ignored.
- The pairing-agent timeout test advanced the clock by
  `REQUEST_TIMEOUT_SECONDS + 1`, so it **moved with the constant it
  was checking**. A timeout of a billion seconds still passed.
- A rendered opacity was compared against **the very constant that set
  it** (#185) — a tautology. Changing the constant to 0.9 passed.
  Replaced with a range assertion.
- A lamp-table test asserted **9 shared lamps and listed the turn
  signals as catalogue-only** (#237). Both figures were wrong: the
  author had counted with a regex over source instead of importing the
  two modules and comparing them. Real answer: 7 shared, 4 one-sided,
  1 the other way.
- A request-for-rerun test asserted the export and the return value,
  so **a version that notified nobody passed clean** (#255) — the
  shape was right and the thing it did was nothing. It exercises the
  real listener now.
- A settle test asserted that the sweep's **final position is
  recorded**, which is not the same as the journey starting there: a
  settle beginning from a hardcoded zero passed (#256). Scoped to the
  settle block, which has to read it.
- Conversely (#150): a test that keeps passing when you break the
  thing it watches is evidence **the thing was never broken**.

---

## Seven ways an assertion quietly cannot fail

They look nothing alike and fail identically.

### 1. The expected string is a substring of the wrong answer

An SVG arc path carries two flags. The test asserted the path
contained `' 0 1 '` for a short arc. Every *long* arc emits `'0 1 1'`,
which contains `' 0 1 '` — so the assertion passed whichever flag the
code produced (#177).

**Before asserting `toContain`, ask what else contains it.**

### 2. The guard fires on the note explaining the removal

A guard forbidding `feGaussianBlur` matched the comment saying the
blur had been taken out (#177). A loose regex for "a vtec assignment
mentioning rpm" matched the comment `{/* RPM Digital Readout */}`
several elements later, because JSX blocks contain no semicolons to
stop at.

Two more, both the author's own explanatory comment written in the
same PR as the test: a guard that `107.2` no longer appears matched
the comment saying why it had gone (#231), and a check that "Aged"
was absent matched the header listing it among the decisions still to
be made (#240).

And once more in #252, this time in a **verification script** rather
than a test: a count of `setActive(false)` in raw source read the
comment *explaining* that the call had moved as a second call. The
rule does not care where the scan lives.

Three at once in #291, in a shell script, with one cause: the
assertions matched `pairable off`, `discoverable off` and
`PairableTimeout = 180` **in the script's own comments and echo
lines**, so mutating the real commands changed nothing they could
see. A script that narrates what it is doing contains every string
its test is looking for. The assertions name the `bluetoothctl`
invocations and the `sed` expressions now, rather than the prose
around them.

Worth recording why that one stings: **this file already had a
`_strip_comments` helper whose docstring describes exactly that
failure, and the test did not use it.** A tool that exists and is not
reached for is the same class of problem this document is mostly
about. When writing an assertion against an artifact, check whether
its test module already has the stripper.

**Match the construct, not the word.** A guard that fires on the note
teaches people to delete the note. `stripComments()` is the standing
approach — **with a guard that the strip leaves real code behind**,
because a stripper with a bad regex returns an empty string and every
`not.toMatch` over an empty string passes.

### 3. "Whether" instead of "which"

"There is red somewhere on the dial" passed with the redline
hardcoded to 7000 against an 11000 scale, because 7000 is still on
that dial (#177).

**An existence check over a positioned thing is almost never the
assertion you meant.**

### 4. The window runs on into the next entry

A fixed-width source window — `slice(i, i + 420)` — was satisfied by
the *next* catalogue entry's text after the phrase it was watching was
deleted (#184). `lib/sourceEntry.js` exists for this: bound a source
scan at the thing it is scanning.

**The mirror failure is a window that runs backwards.** The
needle-easing test sliced from `const done = setTimeout` to
`return () =>`, and a newly added subscribe function introduced an
**earlier** `return () =>` — so the window's end landed before its
start, and every assertion in it ran against an empty string (#251).
`lastIndexOf` now, with a length canary and a content canary. **Fifth
time an assertion in this file has been scoped by a marker that
moved.**

### 5. The match lands on the import, not the use

An assertion that `SHIFT_FLASH_DIM` appears in a file was satisfied by
the **import statement**, so swapping the constant for a literal `0.3`
inside the function passed (#190).

**Match at the use site.** `/setFlashState\([\s\S]{0,60}?SHIFT_FLASH_DIM/`,
not `/SHIFT_FLASH_DIM/`.

### 6. `indexOf` returns −1 for a thing that does not exist

A draw-order test compared `indexOf('notification-slot')` against
`indexOf('trip-block')` — and `TripBlock` had no testid at all, so
`indexOf` returned `-1` and any index beats `-1`. It passed, and it
could not have failed (#194).

**Assert the operands exist before comparing them.** The same trap in
reverse: a helper sliced a file *to* `LampWithWord` as its end marker,
and moving that component higher up made `indexOf` return −1, the
slice empty, and every assertion in the file vacuous (#235). A canary
asserting the slice is non-trivial catches both.

### 7. A second occurrence of the same text

**The most frequent of the lot — five instances in one session**, every
one found by deliberately breaking a test that had just been written.

| | the assertion | what satisfied it instead |
|---|---|---|
| #230 | availability filter in `GaugeGapSlots` | `OverflowSlots`, a near-identical sibling earlier in the file |
| #230 | the slot's empty-state line | the same sibling again |
| #235 | a `LampWithWord` swap | landed in `OverflowSlots`, not the gap |
| #236 | `SELF_TEST_SETTLE_MS` appears in the block | a timer two lines below the line under test |
| #245 | `clearInterval(stepper)` appears | the stepper's own stop condition, with the cleanup deleted |

Three were the same two components. **When a file holds two components
with near-identical bodies, every source assertion over one of them is
ambiguous**, and `str.replace(old, new, 1)` hits whichever comes first.

The fixes, in order of preference: **bound the slice to the function**
and add a canary that it does not contain the sibling's name; **scope
to the line** rather than the block; **scope to the region that means
it** (`clearInterval` in the cleanup is the claim, so the slice starts
at `return () => {`); and **count the matches before trusting either
result** — a mutation reporting MISSED against a term that appears
twice has told you nothing.

**When a break test passes, suspect the assertion before the code.**

### And its mirror: an edit aimed at nothing

Three apparent misses in #243 were a test file that had never been
written — a scripted append targeting a test name reworded earlier,
with no assertion that it matched. It looked like weak assertions; the
assertions were absent.

**A break test reporting MISSED is as likely to mean the test is not
there as that it is weak.** Check the file before rewriting the
assertion.

**And a third cause: the mutation never applied at all.** Twice in
one evening — two mutations in #274 and three in #275 — the harness
reported MISSED for mutations that had never run, because apostrophes
in the mutations' own descriptions broke the shell quoting of the
command that applied them. MISSED is the same word it uses for a
genuinely weak assertion. Re-running #275's three found a real gap
behind one of them: the lens had no test at all.

**A break test has two claims in it: that the mutation happened, and
that nothing caught it.** Only the second is interesting, and the
report does not separate them. Before rewriting an assertion, confirm
the file on disk actually changed — a diff, a grep for the mutated
text, anything that proves the edit landed.

---

## A ban over a whole file is a ban on a future you cannot see

`dashSelfTest.test.js` asserted `not.toMatch(/setAngle|useState\(0\)/)`
over the whole of `useStartupSelfTest.js`, to prove the needles were
ref-driven rather than state-driven. Correct when written, and it
broke the moment Track's segmented bars needed a legitimate
`useState(0)` for a sweep that has no node to rotate (#245).

It is now scoped to the frame loop, with a length canary so an empty
slice fails loudly. That is what it meant all along: **nothing inside
the rAF loop sets state.**

**Scope a prohibition to the region whose behaviour you are claiming**,
not to the file that happens to contain it today.

---

## Two coupled values need a test that requires them to agree

A break that changed only the tachometer's `max` was not caught,
because the numerals come from the tick list and only the red band
comes from the maximum (#177). A dial that counts to eleven with its
redline computed against eight renders perfectly and is wrong.

That is not hypothetical: it is exactly what the painted gauge face
did for years, and what the bulb check's own `SPEED_RANGE` maxValue of
170 did until #195 — a third copy of a number that was already a
setting.

**When one number is derived and its partner is passed in, the test
has to tie them together**, or a break in either half renders
beautifully.

The same holds across files. The coolant gauge reddened at
`frac > 0.86` — 108.8 °C on its scale — while the overheat telltale
came up at 110. Two correct implementations of two different numbers,
disagreeing about one fact by a degree and change.

---

## Assert the property, not the instances

When a cleanup removes several of something, the tempting test names
the things removed. That test is worth almost nothing: it passes
forever and catches only a resurrection of those exact names.

#163 removed five settings that nothing read. The guard asserts the
**property** — every key in `DEFAULT_SETTINGS` is referenced in
non-comment code somewhere — so it fires on the sixth dead key.

**A guard must also prove it cannot pass vacuously.** One that scans
the source tree passes trivially if the walk returns nothing. So it
asserts its own inputs: the walk found more than forty files, the key
list has more than eight entries, the comment stripper leaves URLs
intact.

`settingsByCluster` (#190) is the sharpest case of this. It compares
two sets, and **two empty sets are equal** — precisely the shape of
failure it exists to catch. Four canaries guard it: it must reach past
the entry file, follow a setting through a hook two files away, find
one on each side, and **not** count a setting merely named in a
comment.

It is keyed off `DEFAULT_SETTINGS` rather than a pattern for
`useSettingsSelector`, because the read sites are not uniform and a
pattern that missed one would have missed it on **both** sides and
reported them identical.

**And a hardcoded skip list goes stale.** The #185 permanence
cross-check skipped `ecu_link` by name; it is derived from
`WARNING_CONFIG` now, with a second assertion naming the Track-only
lamps explicitly. The declared exceptions in `settingsByCluster` are
checked for staleness for the same reason.

---

## An irregular cadence needs a stepped test

A test that advanced a randomised interval forward **in one block**
and asserted something was on screen at the end was flaky by
construction: the gap is deliberately random, so a single large jump
lands at an arbitrary point in the next cycle (#194).

It failed on the first run, which is the only reason it was fixed
rather than shipped to annoy someone three weeks later. **Step in
small increments and assert that the thing appeared at some point**,
or assert over the render log rather than one instant.

---

## A comment is not evidence

Two of the five keys in #163 carried a comment saying they were **kept
deliberately**. That was true the day it was written. By the time they
were removed, the functionality existed and did not use them. **The
comment outlived the reason for it and went on arguing its case**,
which is worse than no comment, because it is an argument against
looking.

**When something is confidently documented and the behaviour
disagrees, check the documentation first.**

That cut runs in the other direction as well. The first run of the
dead-settings guard failed on `App.js`, which still carried a comment
explaining nesting that no longer existed. The fix was to retire the
comment, not to loosen the test.

**Dead code that still compiles is the same failure with better
manners.** The `Retro89Cluster` component was imported by nothing and
had already rotted (#177). **Dead CSS is too, and worse: it gets
remembered as a feature.** `.animate-breathe-red` — "PS3 Breathing
Animation, High Speed" — was applied nowhere, while a *real*
speed-driven background existed elsewhere in the same component (#189).
Finding the dead copy nearly produced a flat denial to the owner that
the feature existed at all. **Both can be true. Finding one is not
finding the other.**

### A comment you write is not evidence either

A source comment in #191 claimed the digital speed readout rendered
"NaN" with no ECU, reasoned by analogy from the #189 background bug.
It does not: that bug read `signals.speed`, a key that does not exist,
while the readout reads `speed_mph`, which the store defaults to 0.

**The test written to prove the NaN failed**, which is how the claim
got corrected rather than shipped. The real fault was the absent
availability guard — a `0`, which is a reading, and says the car is
stationary.

**Reasoning by analogy from a bug you just fixed is how you document a
bug that is not there.**

And a story invented to explain a number will be read back as
corroboration for it. The '89's big ticks went in at an eighth of an
inch, and the reasoning beside them was that a bigger dial takes a
heavier mark. The owner: *"I know I said quarter inch ... I meant an
eighth. Sorry, not an eighth — a sixteenth."* A sixteenth is what the
combined gauge's arc ticks were measured at months ago — **the arcs
were sitting in the same file at a sixteenth the whole time** (#286).
The story was not evidence for the eighth; it was a justification
built after the fact, and it then stood in for the check.

The same PR had the pure form of it. The tenths drum was orange, and
it carried a comment asserting the factory had printed the tenth on an
orange drum. *"That orange box inside of the odometer and trip is
actually an old white colour."* Sampling the photograph gives `#ABA291`,
a warm cream. **A sentence explaining a value is the most effective
way to stop anyone checking it** — which makes "why is this number
this?" answered in prose a place to look rather than a reason not to.

And a comment can be wrong the day it is written. #238 added one
claiming `critical` governed whether a lamp could be hidden; it
governs whether a lit lamp pulses, and hideability lives in
`PERMANENT_LAMPS`. It survived six PRs. **Prose in a file can be wrong
and stay green; a test cannot.** The correction went in as a field map
*plus* a test asserting `critical` drives the pulse and that nothing
consults it to decide hiding (#244).

---

## Render it, do not reason about it

For anything drawn, looking means **rendering in a real browser and
measuring pixels** — not reading the code and concluding.

- The Qt splash shipped broken twice because it was mocked as HTML.
- The black telltales were caught by counting lit pixels off a
  photograph of the panel.
- **The speedometer was drawing a VTEC wordmark** (#177) — handed no
  state, checked with `!== 'hidden'`. No test found this. Looking at
  the rendered cluster did.
- **The band was a stripe, not a glow** (#189). A `linearGradient`
  varying by height on screen, on a 240° sweep. The owner found it by
  looking; it was then fixed by **re-measuring the original artwork
  along nine angles** and rendering the result side by side with it.
- **A lamp rendered twice** (#236) — an edit removing `ecu_link` from
  one list had silently matched nothing, because the list is formatted
  across lines with a comment in the middle. The suite was happy.
  Measuring lamp positions in the browser found it in one pass.

That pattern is worth copying: when a drawn thing is reported wrong,
go back to the source artwork and sample it, rather than adjusting
numbers until it looks closer.

Looking also settles false alarms cheaply. The numeral `8` appeared to
render as `0` on the rebuilt dial; reading the text nodes back showed
the numerals were correct and the needle was crossing the glyph's
crossbar at that angle.

### Measure, do not estimate — and measure the right artifact

Fitting text is arithmetic, and the fonts disagree with intuition.
Measured from the shipped font files (#176): Eurostar Black is
condensed, so values are **narrower** than they look. Orbitron is
wide, so badges are **broader** than they look.

Eyeballing had both backwards. Browser fallback metrics had them
backwards too, in the other direction. **Measure with the font that
ships, not the font that happens to be installed.**

The same applies to generated scales. The speedometer's tick-step
chooser preferred **fewer** numerals when two scales fit equally well,
on the reasoning that fewer is less crowded. **Printing every dial it
could produce** showed a 200mph dial counting in 40s and a 180 in 30s
when 20s fit both exactly (#191). A table of outputs beats an argument
about the algorithm.

**And measure the artifact that was reported.** Three PRs shipped under
the title *Track's sweep* — #245, #251 and #255. The first two only
ever touched `EdgeGauges`, the fuel and coolant bars down the sides,
while the report was about the crescent tachometer, which is what
anyone means by *the gauge* on that layout and which **was not wired
to the self-test at all**. Two fixes, both real, neither aimed at the
complaint — and a lesson about fast containers written in between, for
a fault that was partly not a performance fault. What settled it was
the owner naming the instrument: *"the fuel and coolant gauges
actually do react now. But still, nothing from the middle gauge."*

**When a report and a measurement disagree three times, check whether
they are about the same object** before reaching for a third
explanation.

**A picture found it after four numbers did not.** Screenshotting the
crescent at the peak of its sweep showed fifteen cells lit where
seventy-seven had been asked for (#255). Four numeric probes had each
measured something slightly beside the point.

**And a picture has a timestamp.** An earlier capture of Track's shift
lights showed them dark and sent me after a bug that was not there —
it had simply been taken before the check started (#256). Read the
value and take the screenshot in the same instant, or the picture is
evidence about a different moment.

**And when a reference image exists, the proportions are in it.** The
'89 cluster's dial diameters were set by eye and were wrong in *both
directions* — first far too large, then too small — across two PRs,
with the owner correcting each time. Measuring his photograph settled
it: face 955 × 445, speedo 255 across, tach 240, fuel/temp 225,
centres 287 apart, each expressed as a fraction of face height.

Corollary found the same night: the housing is 2.15:1 and the canvas
2.67:1, so **height is the constraint**, and a fraction taken against
width put the dials 17% oversize. Fitting a real object into a
different aspect ratio means picking which dimension governs, and
saying so.

### And the part you are measuring may not be the part

The '89's telltales were built as squares off a tape — half an inch
wide, measured off the spare housing, the most trustworthy kind of
number this project has. They are not squares. The housing he was
measuring **had been cut about to test-fit the panel, straight through
the telltale area** (#276), and a photograph of an intact cluster put
them at roughly 1.6:1.

The tape was honest and the reading was fair; the object was damaged.
Width survived — 0.45in off the photograph agrees with his half inch —
so what was lost was only the figure the cut had destroyed.

Two things follow. **Ask what condition the reference is in**, not
only what it measures; a spare part in a project like this is a spare
because something happened to it. And **name the number that came from
the weaker source**: `TELLTALE_RATIO` is a constant with a comment
saying it came off a dark reflective lens photographed at an angle,
while everything around it came off a tape. That is the one to change
when an uncut housing turns up, and a reader can see which numbers are
load-bearing.

#287 is the same rule with the bias pointing the other way. The '89's
scale is rotated about 5.7°, measured from the owner's own reading
that the 0 sits about ¼in higher than the 130. The tilt was then
applied to **every** dial, and the file was given a line saying the
tachometer was rotated the same way — on the strength of reading it
off the photograph at about five degrees. It is not rotated at all:
*"the tachometer needs to rotate back to where the four is centre."*

That reading came from the dial furthest from the lens, in a picture
shot at an angle, **and it agreed with what had just been decided,
which is the entire reason it was convincing.** A measurement that
confirms the thing you are already doing deserves *more* suspicion
than one that contradicts it, not less, and this one got less.

The structural fix is in the default. `angleFor(v, max, tilt =
SWEEP_TILT_NONE)` — a dial carries its own tilt or it is square.
**Tilt-by-default is how every dial ended up rotated off one reading
of one photograph**, so the default is where the design decision
actually lives. Whatever a shared module applies unless told
otherwise, it will eventually apply to something nobody measured.

The corroborating reading is the one to be most careful with: three
independent readings agreeing is the standard this project reached for
on the sweep itself — a 2.5in chord between two ticks, a ¼in height
difference, and a photograph — and one of those three was the
photograph that then over-reached onto a dial nobody had taped.

### Know what the harness loses

Components are previewed by dumping jsdom's `innerHTML` and loading it
in Chromium.

- **Faithful for SVG**, where paint lives in attributes. This is how
  #150 was caught.
- **Lossy for inline CSS.** jsdom's `cssstyle` drops border
  declarations when it serialises.
- **jsdom normalises colour.** `#36d07a` reads back as
  `rgb(54, 208, 122)`, so asserting on the hex finds nothing even when
  the colour is right (#175). It cost another run in #232.
- **jsdom drops CSS it cannot parse**, including `radial-gradient()`.
  The style attribute comes back **empty rather than wrong** (#189), so
  a DOM assertion about a gradient cannot work. Check it at the source
  and say why.
- **`rsvg-convert` ignores CSS `transform` from a `style` attribute.**
  Renders made with it are honest about SVG attributes and blind to
  CSS transforms — a needle positioned that way is simply absent from
  the dump, while being present in the DOM with the right testid.
- **CRA sets `resetMocks: true`**, which wipes a `jest.mock` factory's
  implementation before every test. The mock stays a mock and silently
  returns `undefined`; set the implementation in `beforeEach` (#191).
- **Querying the whole cluster for `<text>` picks up every other
  numeral on it** — the tach crescent's 1 through 8 made a correct
  five-speed gear strip look like it still had a sixth slot (#192).
  Scope to the element's own group, and give it a testid if it has
  none.
- **jsdom has no layout**, so every `getBoundingClientRect` is 0.
  Anything about position or overlap has to be measured in a real
  browser.
- **jsdom implements neither `getComputedTextLength` nor CSS
  animations**, which is why `FittedText` had only ever been tested
  through its source text. `getComputedTextLength` **can be stubbed on
  the prototype**, and once it is, every decision in the scrolling
  title becomes observable: whether it scrolls, how far, how long it
  takes, and what it does to the anchor (#299). A missing DOM method
  is a reason to stub it, not a reason to test the thing one layer
  back from where it decides.
- **`useId` changes format between React majors.** React 18 yields
  `':r7:'`, whose colon breaks `url(#...)`; React 19 yields `'_r_0_'`,
  measured at 19.2.4 on this checkout. A break test could not
  distinguish the character filter at all, and the comment beside the
  filter asserted React 18's behaviour as current fact. Both now say
  what is true, the test records what it cannot prove, and the filter
  stays — because an unresolvable `clipPath` fails **open**, rendering
  the text across the gauges. **Pin the version any behavioural claim
  about a dependency was observed under.**

Likewise: **walking FastAPI's `app.routes` naively reports zero routes
on an app that has forty**, because including a router produces an
`_IncludedRouter` whose routes hang off `.original_router`.

### And React will not hand a style back by clearing it

#236. A needle's transform and transition are both React inline
styles. Clearing the transform at the end of an imperative sweep left
the element with **none at all** — resting at zero — because React's
own virtual value had not changed, so it never re-applied one. The
next real update then threw the needle across the dial in 100ms.

**Drive an imperatively-animated element *to* the value React means**,
read off the DOM, and let the next genuine change take over. Clearing
is still right on unmount, where React is going away too.

---

## A scripted edit that matches nothing is silent

This is how #161 happened. The import was added by a string
replacement targeting `from system_net import (`. The actual line is
`import system_net`, so the replacement **matched nothing, changed
nothing, and reported nothing**.

Any scripted edit asserts its match before writing:

```python
assert s.count(old) == 1, f"expected one match, found {s.count(old)}"
```

The same applies to `sed -i`, to `Edit`, and to anything else that
rewrites a file from a pattern.

**Three times in one session an unasserted edit did nothing and the
symptom looked like a different problem** — a duplicate lamp, a weak
test, a missing sub-label. The edit is the first thing to check, not
the last.

**And backticks in a shell string are command substitution.** A commit
message passed with a backquoted clause lost it entirely and committed
a sentence with a hole in it. Write long messages to a file and use
`-F`.

---

## `Number(null)` is `0`, and it will catch you twice

The tach scale's stored-value helper did `Number(value)` and checked
finite, so `null` arrived as a legitimate zero rather than falling
back (#167). A settings blob genuinely contains nulls.

It was written again in #176, in `readoutCount`, **by the same author
in the act of writing the test against it**.

And a third time in #192: `gearPlausible` used `Number(gear)`, so the
string `'3'` passed as a gear. The store coerces every signal through
`numeric()` before it gets there, so a string arriving means the shape
changed upstream — and `Number('3')` being a perfectly good 3 is
exactly how that goes unnoticed. **Accept a number, or a non-blank
numeric string. Nothing else.**

---

## Verify at the boundary you actually crossed

- Changed a **constant shared across languages**? A test reads
  `backend/signals.py` and fails if the Python and JS values disagree.
- Changed something **sized for a finger**? Assert millimetres, not
  pixels.
- Removed something **stored on the Pi**? Check how stored state is
  loaded, not just how it is written.
- Added a setting of a **new shape**? See the round-trip guard above.
- Added a setting **at all**? `settingsByCluster` will tell you
  whether it reaches both clusters. Declare the difference or wire it.
- Changed **behaviour** rather than geometry? `sharedBehaviour` will
  tell you which clusters reach the module. Ask the question anyway.
- Added a **lamp**? `lampTablesAgree` holds the two tables in step —
  and check it has a `WARNING_CONFIG` entry at all, which
  `airbag_warning` did not for the project's whole life (#230).
- **Handing back a default?** `sanitizeSettings` shallow-spread
  `DEFAULT_SETTINGS`, so any key the caller did not override came back
  as the *same* array or object the defaults hold — mutable from
  anywhere (#176).
- Changed a **systemd unit, a sudoers file or a polkit rule**? See
  the spell-check section. It has to run.
- Changed something that **only exists on the Pi**? Say so plainly,
  and label an untested fix as a hypothesis.
- Wrote a **regex a framework evaluates**? Evaluate it the way the
  framework does. #288's CORS tests checked the suffix attacks with
  `re.match`, **which anchors the start by itself** — so deleting the
  leading `^` changed nothing the test could observe and the break
  test walked straight through. Chasing that turned up something
  better: Starlette evaluates this pattern with **`fullmatch`**, so
  neither anchor is what refuses `192.168.1.1.evil.com` — fullmatch
  is, and the comment in the file claiming the anchors did that work
  was wrong. The anchors stay for a reason worth writing down, that a
  pattern this shape gets reused and a caller using `search` on an
  unanchored version hands every private-looking suffix to anyone. So
  the tests check it **both ways**: `fullmatch`, because that is the
  production path, and `search`, because that is what makes the
  anchors load-bearing.

---

## When you cannot test it, shrink what you cannot test

`backend/bt_agent.py` is the worked example. The live path needs a
Bluetooth adapter that does not exist in CI or in the container, so:

- all parsing is pure functions over real `bluetoothctl` output,
  colour escapes included
- the process is injectable, so the lifecycle, the timeout and the
  answer path run against a fake
- what remains untestable is reduced to *spawning a process and
  writing bytes to it*

The same move works for anything time-driven. `shiftFlashOpacity`
takes the clock as an **argument** rather than calling
`performance.now()` itself (#190), so a flash can be tested without
waiting for one or faking timers — and the caller can drive it from
the frame it is already painting instead of standing up a timer.

Then say which part is unproven, in the PR and to the owner.

## Import what the module exports; do not match its text

Five blank pages shipped in a week. Each compiled clean, printed
"Compiled successfully", logged no warning, and rendered nothing.
Four were found by a person looking at a screen. The fifth was
found by the test suite, and the difference between them is worth
more than any of the fixes.

| | cause | found by |
|---|---|---|
| `selfTest.js` | `useEffect` used, not imported | the owner |
| `fp` / `tp` | referenced across sibling IIFEs | a render |
| `KPH_LABEL_Y` | read `BOX_H` declared 30 lines below | a render |
| scale constants | read `RING_INSET` declared 300 lines below | **the suite** |

The fifth failed as:

    Test suite failed to run
    ReferenceError: Cannot access 'RING_INSET' before initialization

Not one test failing — the whole file refusing to load, which is
as loud as a signal gets.

**Why that one and not the others.** The '89's tests had been
rewritten to `import { R_MAIN, RING_INSET, ... }` from the layout
instead of regex-matching `const R_MAIN = (\d+)` out of its source.
That rewrite was done for a different reason: source regexes had
passed against code they were meant to catch four separate times -
matching a declaration while the call site had changed, matching
the comment that explained the number, matching a second occurrence
of the same text, and matching a comment that explained a
constant's own removal.

Importing fixed all of that AND turned a silent runtime failure
into a red suite, because a module with a temporal dead zone cannot
be imported at all.

**The rule.** A test that reads a layout's text proves the text
says something. A test that imports its exports proves the module
LOADS and that the value is right. Only the second one can fail for
a blank page.

Corollary: export the constants a test needs, even ones nothing
else uses. The export is not clutter - it is the thing that makes
the module's own evaluation a tested property.

**A sixth blank page, and the first from a cycle** (#274). The '89's
telltale row sizes itself in inches, so it needs the face's scale. The
scale lived in `Neoclassical`, which imports the row in order to draw
it. The two imported each other, the row read `PX_PER_IN_89` at module
load while it was still in its temporal dead zone, and the screen went
blank: *Cannot access 'Ny' before initialization*. Compiled clean,
like all the others.

Declaration order is a thing you can fix by moving a line. A cycle is
not, and no amount of reordering inside either file would have helped.
The fix was to move the three shared constants into `theme.js`,
**which imports nothing** — a module with no imports cannot be a
member of a cycle, and that property is the fix rather than the
tidiness. A test now asserts the row never imports the layout it draws
in, because the cycle can come back the next time someone needs one
value from the other side.

## A test that restates a formula is not testing the formula

Three break tests walked straight through the numeral-fit work on
2026-12-31, and all three failed the same way: the test recomputed
the formula in its own local variables, so nothing it examined came
from the file. Mutate the real code, and the copy in the test stays
right.

| What was mutated | Why the test missed it |
|---|---|
| `numeralSizeFor` shrank the tach too | test reimplemented the fit arithmetic |
| `MARKER_55` halved | test recomputed `NUMERAL_SIZE * 0.6` |
| minor-tick loop bound set to never run | test matched the angle expression, which survives |

It appeared three more times on 2027-01-01. A test computing the 55's
size from the ratio and comparing it to itself let the tach-derived
version walk straight back in (#280) — the 55 had been sized off the
**tachometer's** measured 48px ceiling, giving a 29px 55 beside a 30px
60, and the test could not see it because the test did the same
arithmetic. The rule each time: **name the source the code actually
reads.**

And #282 is the shape with no test at all rather than a self-referring
one. **The suite passed untouched after both changes** — the sweep
going from 240° to 268°, and the tick thickness from 2.6px to 18px.
Two of the most visible numbers on the face, how far the scale wraps
and how heavy its marks are, had no guard whatsoever. A number with no
test is not a weaker case of a number with a bad test; it is the
reason a 28-degree error survived from the day the face was drawn.

This is the fourth appearance of the shape. The telltale clearance
check had it earlier the same night (#275), passing against a row
pushed 90px into the dials — it computed the row's position in local
variables, and nothing it looked at came from the file. It reads
`ROW1_Y` and `ROW2_Y` out of the source now.

The fix is always the same: **export the thing and import it.**
`numeralSizeFor` and `MARKER_55` became exports for no reason other
than that the tests should read them rather than describe them.

Two corollaries found in the same pass:

- **Assert the loop bound, not the body.** `angleFor(i * step +
  (step * m) / 2, max)` stays in the file when `m < 1` means it never
  runs. The bound is what decides whether anything is drawn.

- **`CODE` has its comments stripped on purpose** — so an assertion
  cannot pass by matching the prose explaining a thing instead of the
  thing. A new test searched it for a comment, found nothing, and
  sliced a meaningless window. Anchor on code.

## Blank page #7: an export placed above what it reads

`export const MARKER_55 = Math.round(NUMERAL_SIZE * 0.6)` went in at
module line 81. `NUMERAL_SIZE` is declared at line 215. Temporal dead
zone, whole layout blank, build compiled clean.

The suite caught it by **refusing to load** — `Tests: 0 total` — for
the second time this week, and for the same reason both times: this
file's tests import the module's exports. A test that reads the
layout's text would have passed.

## Blank page #8: the same fault, caught before a browser

`SPEEDO_INK` reads `SPEEDO_NUM_SIZE`, which ended up declared 27 lines
below it (#286). Temporal dead zone, build compiles clean, page blank —
identical to #7 and to the six before it.

What is different is where it was caught: **an ordering assertion in
the edit script, before the change reached a render at all.** The
first time one of these has been stopped without costing a page view.
Eight instances is enough to say the shape is not going to stop
recurring on its own, and the cheapest guard against it is not a test
of the rendered output but a check, at the moment the edit is written,
that every `export const` sits below everything it reads.
