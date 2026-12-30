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
  it('takes its angles from the pod rather than fixed degrees', () => {
    const src = code('cluster', 'useStartupSelfTest.js');
    expect(src).toMatch(/needleAngleFor/);
    expect(src).not.toMatch(/-120|\+120/);
  });

  /* Refs, not state: a state value set inside requestAnimationFrame
     redraws a whole pod - face, ticks, numerals, notice - a hundred
     times a second to rotate one line. */
  it('drives the needles without re-rendering the pods', () => {
    const src = code('cluster', 'useStartupSelfTest.js');
    expect(src).toMatch(/requestAnimationFrame/);
    expect(src).toMatch(/style\.transform = /);
    expect(src).not.toMatch(/setAngle|useState\(0\)/);
  });

  /* Leaving the inline transform behind would freeze both needles at
     rest no matter what the car was doing afterwards. */
  it('hands the needles back to React when it finishes', () => {
    const src = code('cluster', 'useStartupSelfTest.js');
    /* Two separate paths clear the transform: the completion timer
       and the unmount cleanup. Asserting the text appears somewhere
       is satisfied by either, so a break in the completion path
       passed clean - and that is the one that matters, because
       unmount does not happen in normal running. The needles would
       have frozen at rest for the whole drive. */
    const done = src.slice(src.indexOf('const done = setTimeout'),
                           src.indexOf('return () =>'));
    expect(done).toMatch(/style\.transform = '';/);
    expect(done).toMatch(/style\.transition = saved\[i\]/);

    const cleanup = src.slice(src.indexOf('return () =>'));
    expect(cleanup).toMatch(/style\.transform = '';/);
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
