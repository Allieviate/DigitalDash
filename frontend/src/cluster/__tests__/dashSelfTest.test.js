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
    const done = src.slice(src.indexOf('const done = setTimeout'),
                           src.indexOf('return () =>'));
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

describe('Track sweeps its gauges too', () => {
  /*
   * #239 gave Track the bulb check and left the sweep out, on the
   * grounds that it has no needles to rotate. True, and not the
   * whole question: its coolant and fuel gauges are rows of marks
   * that light as a fraction passes them, and a bar sweeps perfectly
   * well by running its fill up and back - which is what the real
   * thing does at key-on.
   */
  it('the hook offers a swept fraction, not only a flag', () => {
    const src = code('cluster', 'useStartupSelfTest.js');
    expect(src).toMatch(/const \[sweepFrac, setSweepFrac\] = useState\(0\);/);
    expect(src).toMatch(/return \{ active, sweepFrac,/);
  });

  /* null means "not sweeping, use the real reading" - so the gauges
     go back to the car rather than sticking wherever the sweep
     ended. */
  it('clears to null when the sweep finishes', () => {
    expect(code('cluster', 'useStartupSelfTest.js'))
      .toMatch(/setSweepFrac\(null\);/);
  });

  /* Stepped at 50ms rather than per frame. The standing no-setState-
     in-rAF rule was written for a gauge pod redrawn 120 times a
     second; a dozen short lines at 20 steps a second is a different
     shape, and a segmented bar has no in-between states to show
     anyway. */
  it('steps rather than driving a frame loop', () => {
    const src = code('cluster', 'useStartupSelfTest.js');
    expect(src).toMatch(/setInterval\(/);
    expect(src).toMatch(/SELF_TEST_SWEEP_STEP_MS/);
    const { SELF_TEST_SWEEP_STEP_MS } = require('../selfTest');
    expect(SELF_TEST_SWEEP_STEP_MS).toBeGreaterThanOrEqual(30);
  });

  it('clears its interval on unmount', () => {
    /* Scoped to the cleanup return, because clearInterval(stepper)
       is named twice - the stepper also stops itself at the end of
       the sweep, and an assertion on the whole file was satisfied by
       that one with the cleanup deleted. Fifth instance of this
       shape in the project; see verification-lessons. */
    const src = code('cluster', 'useStartupSelfTest.js');
    const cleanup = src.slice(src.indexOf('return () => {'));
    expect(cleanup.length).toBeGreaterThan(50);
    expect(cleanup).toMatch(/clearInterval\(stepper\)/);
  });

  /* A separate context rather than widening the boolean one, so
     WarningLight and the lamp band keep reading a plain flag. */
  it('rides a context of its own', () => {
    const src = code('cluster', 'selfTest.js');
    expect(src).toMatch(/SelfTestSweepContext = createContext\(null\)/);
    expect(code('cluster', 'layouts', 'Hybrid.jsx'))
      .toMatch(/<SelfTestSweepContext\.Provider/);
  });

  it('the edge gauges prefer the swept fraction while it runs', () => {
    const src = code('cluster', 'chrome.jsx');
    expect(src).toMatch(/const frac = sweep === null \? realFrac : sweep;/);
  });

  /* The danger marks light through the sweep for the same reason the
     lamps do: a bulb check claims the mark CAN light, not that
     anything is wrong. */
  it('lights the danger marks during the sweep', () => {
    expect(code('cluster', 'chrome.jsx'))
      .toMatch(/const alarm = sweep !== null \|\|/);
  });

  /* An unfed gauge draws its marks dark the rest of the time - the
     honesty rule. During the sweep that has to yield, or a cluster
     with no CAN would sweep nothing at all and look broken rather
     than disconnected. */
  it('sweeps even when the real reading is unavailable', () => {
    expect(code('cluster', 'chrome.jsx'))
      .toMatch(/else if \(sweep === null && !known\)/);
  });
});
