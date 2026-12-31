/**
 * The cluster proving itself, on the cluster you drive with.
 *
 * This moved off the boot screen, where it animated a throwaway pod
 * and a throwaway row of lamps. The owner: "move that gauge sweep
 * and bulb check to the actual gauges and bulbs that are on the
 * dash. That'll also cut some boot up time too." Both halves of that
 * are asserted here - that it is the real instruments doing it, and
 * that the boot screen gave the time back rather than keeping it.
 */
import fs from 'fs';
import path from 'path';
import { SELF_TEST_SWEEP_MS, SELF_TEST_HOLD_MS } from '../selfTest';
import { stripComments } from '../../lib/stripComments';

const SRC = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(SRC, ...p), 'utf8');
const code = (...p) => stripComments(read(...p));

describe('the self-test reaches every lamp', () => {
  /* A context, not a prop. The Default Layout renders WarningLight
     from four places - the top row, both overflow halves, and the
     slots between the side gauges - and Track's band is a fifth.
     Threading a prop is five chances to miss one, and a bulb check
     with a single dark lamp is worse than none: that lamp looks
     tested and fine. */
  it('WarningLight reads the flag itself', () => {
    const src = code('components', 'hmi', 'WarningPanel.jsx');
    expect(src).toMatch(/const selfTest = useSelfTest\(\);/);
    expect(src).toMatch(/const lit = selfTest \|\| \(active && monitored\);/);
  });

  /* Overrides `monitored`, and that is deliberate. A lamp nothing
     feeds is drawn faint the rest of the time because a dark
     telltale claims "checked, and fine". During a bulb check the
     claim is a different one - this bulb works - and that is true
     whether or not a sender is wired yet. */
  it('lights lamps that nothing is feeding yet', () => {
    const src = code('components', 'hmi', 'WarningPanel.jsx');
    expect(src).toMatch(/const lit = selfTest \|\|/);
    expect(src).not.toMatch(/const lit = active && monitored;/);
  });

  /* And overrides `hidden`: hiding a lamp is about day-to-day
     clutter, not about opting it out of the check. */
  it('lights lamps the driver has hidden', () => {
    expect(code('components', 'hmi', 'WarningPanel.jsx'))
      .toMatch(/if \(!selfTest && !isLampShown/);
  });

  /* The four that left the top row and landed on the dials are
     telltales too. Skipping them would leave coolant, oil, fuel and
     battery unproven. */
  it('lights the symbols on the side gauges', () => {
    const src = code('components', 'hmi', 'InfoGauges.jsx');
    expect(src).toMatch(/const selfTest = useSelfTest\(\);/);
    expect(src).toMatch(/color=\{selfTest \? DANGER_RED/);
  });

  it('defaults to off, so nothing outside a provider is affected', () => {
    expect(code('cluster', 'selfTest.js')).toMatch(/createContext\(false\)/);
  });
});

describe('the needles are the real ones', () => {
  it('the Dashboard hands its own pods the sweep refs', () => {
    const src = code('components', 'hmi', 'Dashboard.jsx');
    expect(src).toMatch(/needleRef=\{selfTest\.tachNeedle\}/);
    expect(src).toMatch(/needleRef=\{selfTest\.speedoNeedle\}/);
  });

  /* The pod's own formula, so the sweep ends exactly at the last
     numeral on whatever the tach and speedo are currently set to.
     The old boot sweep ran between fixed degrees over fixed artwork
     and stopped short of, or past, the real top. */
  it('takes its angles from the shared helper, not fixed degrees', () => {
    const src = code('cluster', 'useStartupSelfTest.js');
    /* gaugeAngle rather than Retro89Cluster's needleAngleFor: the
       same arithmetic, without this hook importing a whole cluster
       component. That import did not matter while only the Default
       Layout ran the self-test, and dragged the Default Layout's
       gauge pod and dial notice into Track's graph the moment Track
       did. The cross-layout guard is what reported it. */
    expect(src).toMatch(/gaugeAngle\(/);
    expect(src).not.toMatch(/Retro89Cluster/);
    expect(src).not.toMatch(/-120|\+120/);
  });

  /* Refs, not state: a state value set inside requestAnimationFrame
     redraws a whole pod - face, ticks, numerals, notice - a hundred
     times a second to rotate one line. */
  it('drives the needles without re-rendering the pods', () => {
    const src = code('cluster', 'useStartupSelfTest.js');
    expect(src).toMatch(/requestAnimationFrame/);
    expect(src).toMatch(/style\.transform = /);
    /* Scoped to the frame loop rather than banning useState from the
       whole file, which is what this did first. Track's segmented
       bars legitimately sweep through state - they have no node to
       rotate - and that broke an assertion aimed at the needles.
       What matters is that nothing inside the rAF loop sets state. */
    const loop = src.slice(src.indexOf('const animate = (now)'),
                           src.indexOf('frame = requestAnimationFrame(animate);'));
    expect(loop.length).toBeGreaterThan(50);
    expect(loop).not.toMatch(/set[A-Z]/);
    expect(loop).toMatch(/point\(/);
  });

  /* Leaving the inline transform behind would freeze both needles at
     rest no matter what the car was doing afterwards. */
  /*
   * The completion path travels to the live reading; it does not let
   * go of it.
   *
   * Clearing the inline transform here was the bug the owner caught
   * on the Pi's own panel: "it'll go do the sweep, but then it'll
   * snap to the simulation." React's virtual value for that style
   * never changed while the sweep ran, so React does not re-apply it
   * - the needle was left with no transform at all, sitting at zero,
   * until the next rpm tick differed and threw it across the dial.
   *
   * Clearing is still right on unmount, where the pods go too.
   */
  it('eases to the live angle instead of clearing the transform', () => {
    const src = code('cluster', 'useStartupSelfTest.js');
    /* lastIndexOf, and a canary. The cleanup's "return () =>" used
       to be the only one in the file; the sweep's subscribe function
       added an earlier one, which put this slice's end BEFORE its
       start and left every assertion below running against an empty
       string. Fifth time an assertion here has been scoped by a
       marker that later moved. */
    const done = src.slice(src.indexOf('const done = setTimeout'),
                           src.lastIndexOf('return () =>'));
    expect(done.length).toBeGreaterThan(200);
    expect(done).toContain('setActive(false)');
    expect(done).toMatch(/getAttribute\('data-angle'\)/);
    expect(done).toMatch(/rotate\(\$\{live\}deg\)/);
    /* The transition line itself, not merely a mention of the
       constant somewhere in the block - it is named again on the
       timer two lines down, which is what let a break replacing this
       transition with 'none' pass clean. */
    expect(done).toMatch(
      /style\.transition = `transform \$\{SELF_TEST_SETTLE_MS\}ms ease-out`/);
    expect(done).not.toMatch(/style\.transform = '';/);
  });

  it('gives ordinary updates their own timing back afterwards', () => {
    const done = code('cluster', 'useStartupSelfTest.js');
    expect(done).toMatch(/settle = setTimeout/);
    expect(done).toMatch(/style\.transition = saved\[i\]/);
    expect(done).toMatch(/clearTimeout\(settle\)/);
  });

  it('still clears on unmount, where the pods go with it', () => {
    const src = code('cluster', 'useStartupSelfTest.js');
    const cleanup = src.slice(src.indexOf('return () =>'));
    expect(cleanup).toMatch(/style\.transform = '';/);
  });

  /* The angle has to come from the pod, or the hook is guessing at
     where React means the needle to be. */
  it('the pod publishes the angle the hook reads', () => {
    expect(code('components', 'hmi', 'Retro89Cluster.jsx'))
      .toMatch(/data-angle=\{needleAngle\}/);
  });

  /* Long enough to read as travel, not so long that it is still
     moving when you pull away. */
  it('settles over most of a second, not the pods 100ms', () => {
    const { SELF_TEST_SETTLE_MS } = require('../selfTest');
    expect(SELF_TEST_SETTLE_MS).toBeGreaterThan(400);
    expect(SELF_TEST_SETTLE_MS).toBeLessThan(1500);
  });

  it('takes the pods transition off first, or it fights a CSS animation', () => {
    expect(code('cluster', 'useStartupSelfTest.js'))
      .toMatch(/style\.transition = 'none'/);
  });

  it('cleans up its frame and its timer on unmount', () => {
    const src = code('cluster', 'useStartupSelfTest.js');
    expect(src).toMatch(/cancelAnimationFrame/);
    expect(src).toMatch(/clearTimeout/);
  });
});

describe('the timings', () => {
  it('holds the lamps a beat past the needles settling', () => {
    expect(SELF_TEST_HOLD_MS).toBeGreaterThan(SELF_TEST_SWEEP_MS);
  });

  /* Long enough to read, short enough not to be in the way. */
  it('is over inside two and a half seconds', () => {
    expect(SELF_TEST_HOLD_MS).toBeLessThan(2500);
    expect(SELF_TEST_SWEEP_MS).toBeGreaterThan(800);
  });
});

describe('the self-test reaches Track as well', () => {
  /*
   * It shipped wired to one cluster in #233. Switching layouts
   * skipped the bulb check entirely, which is exactly the failure
   * the owner asked about twice: "make sure that the things that
   * we're fixing... are actually being fixed across layouts."
   *
   * Track draws its band lamps itself rather than through
   * WarningLight, so the context that lights the Default Layout's
   * telltales reached nothing here on its own.
   */
  it('Hybrid runs the hook and provides the context', () => {
    const src = code('cluster', 'layouts', 'Hybrid.jsx');
    expect(src).toMatch(/useStartupSelfTest\(\)/);
    expect(src).toMatch(/<SelfTestContext\.Provider value=\{selfTest\.active\}>/);
  });

  /* One place, because every band lamp takes its colour from here. */
  it("the band's colour function honours it", () => {
    const src = code('cluster', 'chrome.jsx');
    expect(src).toMatch(/const selfTest = useSelfTest\(\);/);
    expect(src).toMatch(/selfTest \|\| lampActive\(states\[lamp\.id\]\)/);
  });

  /* Same reason WarningLight overrides `monitored`: a bulb check
     claims the lamp can light, not that anything is wrong. */
  it('lights lamps that are not currently active', () => {
    expect(code('cluster', 'chrome.jsx')).not.toMatch(/^\s*lampActive\(states\[lamp\.id\]\)$/m);
  });

  /* No needles on this cluster: speed is a digital readout and the
     coolant and fuel markers travel an arc rather than pivoting. The
     hook's refs go unused, which is the honest shape of a self-test
     here rather than inventing a sweep for something without one. */
  it('does not pretend Track has needles to sweep', () => {
    const src = code('cluster', 'layouts', 'Hybrid.jsx');
    expect(src).not.toMatch(/needleRef=\{selfTest/);
  });
});

describe('Track sweeps its gauges without re-rendering them', () => {
  /*
   * #245 gave Track its sweep and drove it with state, 20 steps a
   * second. The reasoning was that the standing no-setState-in-an-
   * animation rule was written for a gauge pod redrawn 120 times a
   * second, and that a dozen short <line>s was a different shape.
   *
   * It counted the elements that CHANGE. React re-renders the
   * component, and Track's is 370 SVG elements - so the sweep asked
   * for roughly 7,400 element reconciliations a second, during the
   * busiest moment of the Pi's boot. It measured fine in a warm x86
   * container; the owner saw no animation at all on the real panel.
   */
  it('holds no sweep state at all', () => {
    const src = code('cluster', 'useStartupSelfTest.js');
    expect(src).not.toMatch(/setSweepFrac/);
    expect(src).toMatch(/sweepSubs = useRef\(new Set\(\)\)/);
    expect(src).toMatch(/const pushSweep = /);
  });

  /* The context carries a FUNCTION, not a number. A number would
     have to change on the provider to be delivered, which is the
     re-render being avoided. */
  it('the context carries a subscribe function, not a value', () => {
    const src = code('cluster', 'selfTest.js');
    expect(src).toMatch(/SelfTestSweepContext = createContext\(null\)/);
    expect(src).toMatch(/const subscribe = useContext\(SelfTestSweepContext\)/);
    expect(code('cluster', 'layouts', 'Hybrid.jsx'))
      .toMatch(/<SelfTestSweepContext\.Provider value=\{selfTest\.subscribeSweep\}>/);
  });

  it('paints the stroke onto the marks directly', () => {
    expect(code('cluster', 'selfTest.js')).toMatch(/el\.setAttribute\('stroke'/);
    expect(code('cluster', 'chrome.jsx')).toMatch(/sweepNodes\.current\[which\]\[i\] = el/);
  });

  /* Each mark carries its own fill point and its resting colour, so
     the sweep reads them off the DOM rather than duplicating the
     gauge's arithmetic - and restores what React last decided,
     rather than recomputing what the gauge says. */
  it('reads each mark rather than recomputing the gauge', () => {
    const chrome = code('cluster', 'chrome.jsx');
    expect(chrome).toMatch(/data-fill-at=\{m\.fillAt\}/);
    expect(chrome).toMatch(/data-rest=\{col\}/);
    const st = code('cluster', 'selfTest.js');
    expect(st).toMatch(/getAttribute\('data-fill-at'\)/);
    expect(st).toMatch(/getAttribute\('data-rest'\)/);
  });

  /* Danger marks light through the sweep, for the same reason the
     lamps do: a bulb check claims the mark CAN light. */
  it('lights the danger marks during the sweep', () => {
    const st = code('cluster', 'selfTest.js');
    const paint = st.slice(st.indexOf('export const paintSweep'),
                           st.indexOf('export const useSelfTestSweep'));
    expect(paint.length).toBeGreaterThan(200);
    expect(paint).toMatch(/data-danger/);
    expect(paint).toMatch(/DANGER_LIT/);
  });

  /* null puts the real readings back, so the gauges return to the
     car rather than sticking where the sweep ended. */
  it('restores the real reading when the sweep ends', () => {
    expect(code('cluster', 'useStartupSelfTest.js')).toMatch(/pushSweep\(null\)/);
    expect(code('cluster', 'selfTest.js')).toMatch(/if \(frac === null\)/);
  });

  it('stops its interval and drops its subscribers on unmount', () => {
    const src = code('cluster', 'useStartupSelfTest.js');
    const cleanup = src.slice(src.lastIndexOf('return () =>'));
    expect(cleanup.length).toBeGreaterThan(50);
    expect(cleanup).toMatch(/clearInterval\(stepper\)/);
  });
});


describe('the sweep owns the needle, and hands back only when it has arrived', () => {
  /*
   * The snap the owner saw on the real panel, in two halves. Both
   * measured smooth in a warm container and neither was: the
   * container simply never got slow enough for either to show.
   */

  /* HALF ONE: React and the sweep were writing the same property.
   
     The pod set transform and a 100ms transition from props on every
     render, and rpm arrives about every 70ms. The sweep writes
     transform from a frame loop. On a fast machine the frame loop
     wins by volume. On a loaded Pi it is starved, React's writes
     dominate, and the needle jumps between live readings instead of
     sweeping. */
  it('the pod leaves transform alone while the self-test runs', () => {
    const src = code('components', 'hmi', 'Retro89Cluster.jsx');
    expect(src).toMatch(/const selfTestRunning = useSelfTest\(\)/);
    /* The hook is read with the others, above any early return. */
    const body = src.slice(src.indexOf('function GaugePod'));
    expect(body.indexOf('const selfTestRunning')).toBeLessThan(body.indexOf('return ('));
    /* Two style objects: one without transform for the sweep, the
       ordinary one otherwise. transformOrigin stays in both - it is
       not animated and the sweep pivots about it. */
    expect(src).toMatch(/style=\{selfTestRunning \? \{/);
    const sweepStyle = src.slice(src.indexOf('style={selfTestRunning ? {'),
                                 src.indexOf('} : {'));
    expect(sweepStyle.length).toBeGreaterThan(40);
    expect(sweepStyle).toMatch(/transformOrigin/);
    expect(sweepStyle).not.toMatch(/transition:/);
    expect(sweepStyle).not.toMatch(/transform: `rotate/);
  });

  /* HALF TWO: the pod took the needle back mid-journey.
   
     setActive(false) fired at the start of the handoff, which
     re-rendered the pod with React's style - including its 100ms
     transition - while the 800ms settle was still travelling. Same
     destination, a tenth of the time. Smooth here because the
     distance left was small; a jump on a Pi where the starved loop
     leaves the needle further out. */
  it('releases the needle only after the settle has run', () => {
    const src = code('cluster', 'useStartupSelfTest.js');
    /* Comments stripped, because the explanation above this change
       names setActive(false) and a raw-source count reads it as a
       second call - which is how the first version of this check
       failed. */
    const settleAt = src.indexOf('settle = setTimeout');
    const releaseAt = src.indexOf('setActive(false)');
    expect(settleAt).toBeGreaterThan(-1);
    expect(releaseAt).toBeGreaterThan(-1);
    expect(releaseAt).toBeGreaterThan(settleAt);
    /* And exactly one release, so it cannot also fire early. */
    expect(src.split('setActive(false)').length - 1).toBe(1);
  });

  it('still travels to the live angle rather than clearing', () => {
    const src = code('cluster', 'useStartupSelfTest.js');
    const done = src.slice(src.indexOf('const done = setTimeout'),
                           src.lastIndexOf('return () =>'));
    expect(done.length).toBeGreaterThan(200);
    expect(done).toMatch(/getAttribute\('data-angle'\)/);
    expect(done).not.toMatch(/style\.transform = '';/);
  });
});

describe("Track's crescent is the gauge that was missing", () => {
  /*
   * #245 and #251 both shipped under the title of giving Track its
   * sweep, and both only ever touched EdgeGauges - the fuel and
   * coolant bars down the sides. The crescent tachometer, which is
   * the instrument anyone means by "the gauge" on this layout, was
   * never wired to the self-test at all.
   *
   * He reported it three times. I fixed the side bars twice and then
   * went hunting a performance fault that was not there. What
   * settled it was him saying which gauge: "the fuel and coolant
   * gauges actually do react now. But still, nothing from the middle
   * gauge."
   *
   * The lesson is in verification-lessons: when a report and a
   * measurement disagree three times, the thing to check is whether
   * they are about the same object.
   */
  it('the crescent subscribes to the sweep', () => {
    const src = code('cluster', 'layouts', 'Hybrid.jsx');
    expect(src).toMatch(/const paintCrescent = useCallback/);
    expect(src).toMatch(/subscribeSweep\(\(frac\) => paintCrescent\(frac\)\)/);
  });

  /* The same race the needle had, one layout over: applyRpm runs
     continuously off the rpm signal while the sweep steps every
     50ms, so the rpm wins and the crescent shows the idle reading.
     Caught by screenshotting the peak of the sweep - fifteen cells
     lit where seventy-seven were asked for. */
  it('the sweep owns the cells while it runs', () => {
    const src = code('cluster', 'layouts', 'Hybrid.jsx');
    expect(src).toMatch(/const sweeping = useRef\(false\)/);
    const apply = src.slice(src.indexOf('const applyRpm = useCallback'),
                            src.indexOf('const paintCrescent'));
    expect(apply.length).toBeGreaterThan(200);
    expect(apply).toMatch(/if \(sweeping\.current\) return;/);
  });

  /* Release before repainting, or applyRpm returns early and the
     crescent sticks wherever the sweep ended. */
  it('releases before handing back to the live reading', () => {
    const src = code('cluster', 'layouts', 'Hybrid.jsx');
    const paint = src.slice(src.indexOf('const paintCrescent'),
                            src.indexOf('const { subscribeSweep }'));
    expect(paint.length).toBeGreaterThan(150);
    expect(paint.indexOf('sweeping.current = false'))
      .toBeLessThan(paint.indexOf('applyRpm(lastRpm.current)'));
  });

  /* It hands back to the car's own last reading, not to a value
     recomputed here - the honesty rule applied to a handoff. */
  it('hands back to the last live rpm', () => {
    const src = code('cluster', 'layouts', 'Hybrid.jsx');
    expect(src).toMatch(/lastRpm\.current = rpm;/);
    expect(src).toMatch(/applyRpm\(lastRpm\.current\)/);
  });

  it('the cells are findable, so this can be measured at all', () => {
    expect(code('cluster', 'layouts', 'Hybrid.jsx'))
      .toMatch(/data-crescent-cell=\{i\}/);
  });
});

describe('the bulb check can be asked for', () => {
  /*
   * The startup check happens once, seven and a half seconds into a
   * boot, and is over in under three. Every observation cost a
   * reboot, which is most of why the crescent took three rounds to
   * pin down. It can be run on demand now.
   */
  it('a request reaches the mounted cluster', () => {
    const src = code('cluster', 'selfTest.js');
    expect(src).toMatch(/export const requestSelfTest/);
    expect(src).toMatch(/export const onSelfTestRequested/);
    /* It reports how many clusters picked it up, so "nothing
       happened" is distinguishable from "nothing was listening". */
    expect(src).toMatch(/return runListeners\.size/);
    /* And it actually calls them. Asserting the export and the
       return value left a version that notified nobody passing
       clean - the shape of the thing was right and the thing it
       did was nothing. */
    expect(src).toMatch(/for \(const fn of runListeners\) fn\(\);/);
    const { onSelfTestRequested, requestSelfTest } = jest.requireActual('../selfTest');
    let hits = 0;
    const off = onSelfTestRequested(() => { hits += 1; });
    expect(requestSelfTest()).toBeGreaterThan(0);
    expect(hits).toBe(1);
    off();
    expect(requestSelfTest()).toBe(0);
    expect(hits).toBe(1);
  });

  it('the hook reruns the whole sequence, not just the lamps', () => {
    const src = code('cluster', 'useStartupSelfTest.js');
    expect(src).toMatch(/onSelfTestRequested/);
    expect(src).toMatch(/setRunId\(\(n\) => n \+ 1\)/);
    /* Keyed on runId, so a rerun tears the old sequence down
       through the effect's own cleanup rather than leaving two
       sweeps fighting over the same nodes. */
    expect(src).toMatch(/\}, \[runId\]\)/);
  });

  /* Parked only, like everything else that changes what the
     instruments are doing. A cluster whose needles sweep to full
     while the car is moving is lying about the car. */
  it('is parked-only', () => {
    const src = code('components', 'hmi', 'AboutTab.jsx');
    const btn = src.slice(src.indexOf('about-run-self-test') - 700,
                          src.indexOf('about-run-self-test') + 400);
    expect(btn.length).toBeGreaterThan(300);
    expect(btn).toMatch(/disabled=\{locked\}/);
  });
});

describe('the crescent travels home rather than cutting to it', () => {
  /*
   * The same fault the needle had in #236, on the instrument that
   * had only just started sweeping at all. The owner, watching Track
   * after #255: "just like the default layout on how it was doing
   * the snapback, the current track setup is doing the same thing."
   *
   * Releasing and calling applyRpm in the same tick jumps the
   * crescent from wherever the sweep ended - zero, all cells out -
   * straight to the idle reading.
   */
  const hybrid = () => code('cluster', 'layouts', 'Hybrid.jsx');

  it('steps from where the sweep ended to the live reading', () => {
    const src = hybrid();
    expect(src).toMatch(/const sweptFrac = useRef\(0\)/);
    expect(src).toMatch(/sweptFrac\.current = frac;/);
    /* Recording where the sweep got to is not the same as starting
       the journey there - the first version asserted only the
       recording, and a settle that began from a hardcoded zero
       passed clean. Scoped to the settle, which has to read it. */
    const settle = src.slice(src.indexOf('if (frac === null)'),
                             src.indexOf('sweeping.current = true;'));
    expect(settle.length).toBeGreaterThan(200);
    expect(settle).toMatch(/const from = sweptFrac\.current;/);
    expect(settle).toMatch(/from \+ \(to - from\) \* eased/);
    /* The destination is the car's reading, not a constant. */
    expect(settle).toMatch(/cellsLit\(lastRpm\.current, maxRpm\) \/ CRESCENT\.cells/);
  });

  /* The needle could use a CSS transition because it rotates. 80
     discrete cell fills cannot, so the fraction is stepped over the
     same settle window the needle uses - one constant, both
     layouts, so they cannot drift apart. */
  it('uses the same settle window as the needle', () => {
    const src = hybrid();
    expect(src).toMatch(/SELF_TEST_SETTLE_MS/);
    expect(src).toMatch(/SELF_TEST_SWEEP_STEP_MS/);
    expect(src).not.toMatch(/\/ 800,|, 800\)/);
  });

  /* The rpm signal gets its cells back only once the travel is
     finished - the same ordering the needle needed, for the same
     reason. */
  it('holds the cells until the travel is done', () => {
    const src = hybrid();
    const settle = src.slice(src.indexOf('settleTimer.current = setInterval'),
                             src.indexOf('sweeping.current = true;'));
    expect(settle.length).toBeGreaterThan(200);
    expect(settle.indexOf('clearInterval'))
      .toBeLessThan(settle.indexOf('sweeping.current = false'));
    expect(settle.indexOf('sweeping.current = false'))
      .toBeLessThan(settle.indexOf('applyRpm(lastRpm.current)'));
  });

  /* One function turning a fraction into cell fills, used by the
     sweep and the settle. Two copies would be the duplication this
     project keeps finding. */
  it('the sweep and the settle paint through the same function', () => {
    const src = hybrid();
    expect(src).toMatch(/const paintCells = useCallback/);
    /* Two call sites - the sweep and the settle - plus the
       declaration, which useCallback spells without parentheses.
       The first version of this expected three and was simply
       counting wrong. */
    const calls = (src.match(/paintCells\(/g) || []).length;
    expect(calls).toBe(2);
  });

  it('clears the settle on unmount', () => {
    const src = hybrid();
    expect(src).toMatch(/useEffect\(\(\) => \(\) => \{\s*if \(settleTimer\.current\) clearInterval/);
  });
});

describe('the shift lights run through the rev range', () => {
  /*
   * They were left out of the self-test entirely, and the first fix
   * lit every lamp at once like a telltale. That was what had been
   * asked for and not what was meant: "I didn't mean the shift
   * lights to be a bulb check... I was thinking more of like how the
   * gauge sweeps work, where it runs through the sweep range of the
   * revs."
   *
   * Which is the better idea on its merits. All-on proves the lamps
   * light; running through proves the THRESHOLDS do - that stage one
   * arrives where the setting says and the bar fills in the right
   * order. So both layouts feed the sweep's fraction through the
   * same arithmetic the live path uses, as a synthetic rpm.
   *
   * The '89 has no shift lights and correctly gets none - a
   * difference in the instrument, not in the behaviour.
   */
  it('Track drives them through the real shift functions', () => {
    const src = code('cluster', 'layouts', 'Hybrid.jsx');
    const paint = src.slice(src.indexOf('const paintShiftLamps'),
                            src.indexOf('const paintCells'));
    expect(paint.length).toBeGreaterThan(300);
    /* A synthetic rpm, not a fraction of the lamp count - so the
       thresholds decide, exactly as they do when driving. */
    expect(paint).toMatch(/frac \* redlineRpm/);
    expect(paint).toMatch(/shiftTier\(atRpm, shift\)/);
    expect(paint).toMatch(/shiftFill\(atRpm, shift\)/);
    /* And not the all-on version it replaced. */
    expect(paint).not.toMatch(/shiftCellFill\(true, 'red'/);
  });

  it('the Default Layout does the same, through its own thresholds', () => {
    const src = code('components', 'hmi', 'DashWidgets.jsx');
    const paint = src.slice(src.indexOf('const paintSwept'),
                            src.indexOf('const subscribeSweep'));
    expect(paint.length).toBeGreaterThan(200);
    expect(paint).toMatch(/frac \* redline/);
    expect(paint).toMatch(/yellowShift \+/);
    expect(src).not.toMatch(/if \(selfTest\) return 1;/);
  });

  /* Written onto the lamps, not through state. Thirty re-renders a
     second of a cluster is what kept Track's crescent from sweeping
     at all on the Pi. */
  it('neither layout re-renders to animate them', () => {
    const w = code('components', 'hmi', 'DashWidgets.jsx');
    const paint = w.slice(w.indexOf('const paintSwept'), w.indexOf('const subscribeSweep'));
    expect(paint).toMatch(/el\.style\.opacity = String/);
    expect(paint).not.toMatch(/set[A-Z]/);
    expect(w).toMatch(/data-shift-lamp=\{i\}/);
  });

  /* The Default Layout carried only the self-test boolean until
     now - its needles are driven by refs the hook already holds, so
     nothing on it had needed the fraction. */
  it('the Default Layout provides the sweep at all', () => {
    expect(code('components', 'hmi', 'Dashboard.jsx'))
      .toMatch(/<SelfTestSweepContext\.Provider value=\{selfTest\.subscribeSweep\}>/);
  });

  /* null hands the lamps back to the live rpm rather than leaving
     them wherever the sweep ended. */
  it('releases them to the car when the sweep ends', () => {
    expect(code('cluster', 'layouts', 'Hybrid.jsx')).toMatch(/paintShiftLamps\(null\)/);
    expect(code('components', 'hmi', 'DashWidgets.jsx'))
      .toMatch(/el\.style\.removeProperty\('opacity'\)/);
  });

  it('the bar is findable, so it can be measured at all', () => {
    expect(code('cluster', 'layouts', 'Hybrid.jsx')).toMatch(/data-testid="shift-bar"/);
  });
});

