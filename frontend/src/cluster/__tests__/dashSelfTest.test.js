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
