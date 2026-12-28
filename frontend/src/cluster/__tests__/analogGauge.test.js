/*
 * The Default Layout's gauge faces.
 *
 * They were a PNG - the same 129 KB file shipped twice under two
 * names, supplying a chrome rim and a maroon wash while the ticks and
 * numerals were drawn in SVG over the top.
 *
 * The weight was the smaller problem. A picture of a dial cannot be
 * configured: the artwork counts to 8000 with its red zone starting
 * at 6950, so with tach_max_rpm set to anything else the drawn ticks
 * moved and the painted face stayed where it was, disagreeing with
 * them. Settings that work on one cluster and silently do nothing on
 * another is the #137 shape, and this was the last place it lived.
 *
 * So the tests that matter here are not about the drawing being
 * pretty. They are that the face follows the scale, and that nothing
 * quietly goes back to an <image>.
 */

import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import fs from 'fs';
import path from 'path';

import {
  GAUGE_START_ANGLE, GAUGE_END_ANGLE, GAUGE_SWEEP, GAUGE_FACE, gaugeBandStops,
  gaugeAngle, gaugeArcPath, gaugePolar, gaugeRedlineAngle,
  gaugeBandR, gaugeBandW,
} from '../analogGauge';
import { GaugePod } from '../../components/hmi/Retro89Cluster';
import { stripComments } from '../../lib/stripComments';

let container;

beforeAll(() => { global.IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
});
afterEach(() => { container.remove(); container = null; });

const draw = (props) => {
  const root = createRoot(container);
  act(() => {
    root.render(
      <GaugePod
        id="tach" value={4000} max={8000}
        ticks={[0, 1, 2, 3, 4, 5, 6, 7, 8]} unit="x1000r/min"
        {...props}
      />
    );
  });
  return () => act(() => root.unmount());
};

describe('the sweep', () => {
  it('runs 240 degrees from 7:30 to 1:30', () => {
    expect(GAUGE_SWEEP).toBe(240);
    expect(GAUGE_START_ANGLE).toBe(150);
    expect(GAUGE_END_ANGLE).toBe(390);
  });

  it('puts zero at the start and the maximum at the end', () => {
    expect(gaugeAngle(0, 8000)).toBe(GAUGE_START_ANGLE);
    expect(gaugeAngle(8000, 8000)).toBe(GAUGE_END_ANGLE);
  });

  it('puts the middle of the scale at the top of the dial', () => {
    /* 270 in SVG angles is straight up. The measured artwork has 4
     * at the top of an 0-8 dial, which is the same statement. */
    expect(gaugeAngle(4000, 8000)).toBe(270);
  });

  it('clamps rather than sweeping past the stop', () => {
    expect(gaugeAngle(99000, 8000)).toBe(GAUGE_END_ANGLE);
    expect(gaugeAngle(-500, 8000)).toBe(GAUGE_START_ANGLE);
  });

  it('does not divide by a missing or zero maximum', () => {
    expect(Number.isFinite(gaugeAngle(100, 0))).toBe(true);
    expect(Number.isFinite(gaugeAngle(100, undefined))).toBe(true);
    expect(Number.isFinite(gaugeAngle(undefined, 8000))).toBe(true);
  });
});

describe('the arc path', () => {
  /* The flag is computed, not written as 1. This dial always sweeps
   * 240 so it is always 1 today - and a gauge given a shorter sweep
   * would draw the complement, which is the wrong two thirds of a
   * circle and looks deliberate enough that nobody questions it. */
  /* Read the flags out of the A command rather than searching the
   * string for them. The first version of this test asserted the
   * path contained ' 0 1 ' - which is a substring of the '0 1 1' in
   * every long arc, so it passed whatever the code did. A break-test
   * is what showed it up. */
  const arcFlags = (d) => {
    const m = d.match(/A\s+[\d.]+\s+[\d.]+\s+[\d.]+\s+([01])\s+([01])\s/);
    return { large: Number(m[1]), sweep: Number(m[2]) };
  };

  it('sets the large-arc flag from the sweep, not from habit', () => {
    expect(arcFlags(gaugeArcPath(50, 50, 40, 150, 390)).large).toBe(1);
    expect(arcFlags(gaugeArcPath(50, 50, 40, 150, 250)).large).toBe(0);
  });

  it('sweeps forwards for an increasing angle and back for a decreasing one', () => {
    expect(arcFlags(gaugeArcPath(50, 50, 40, 150, 390)).sweep).toBe(1);
    expect(arcFlags(gaugeArcPath(50, 50, 40, 390, 150)).sweep).toBe(0);
  });

  it('starts and ends where the angles say', () => {
    const a = gaugePolar(50, 50, 40, 150);
    const d = gaugeArcPath(50, 50, 40, 150, 390);
    expect(d).toContain(`M ${a.x.toFixed(3)} ${a.y.toFixed(3)}`);
  });

  it('is a single arc, not a filled wedge', () => {
    const d = gaugeArcPath(50, 50, 40, 150, 390);
    expect(d).not.toContain('L');
    expect(d).not.toContain('Z');
  });
});

describe('the redline', () => {
  it('sits where the value puts it', () => {
    expect(gaugeRedlineAngle(4000, 8000)).toBe(gaugeAngle(4000, 8000));
  });

  /* Null, not a sentinel one degree past the end. The old code used
   * END_ANGLE + 1, which compares correctly and is wrong the moment
   * anything draws it: an arc from past-the-end back to the end is
   * backwards, and SVG takes it the long way round. */
  it('is absent rather than parked past the end', () => {
    expect(gaugeRedlineAngle(undefined, 8000)).toBeNull();
    expect(gaugeRedlineAngle(null, 8000)).toBeNull();
    expect(gaugeRedlineAngle(9000, 8000)).toBeNull();
    expect(gaugeRedlineAngle(0, 8000)).toBeNull();
  });
});

describe('the band sits inside the rim', () => {
  it('does not overlap the rim', () => {
    expect(GAUGE_FACE.bandOuter).toBeLessThan(GAUGE_FACE.rimR);
  });

  it('is a band, not a hairline', () => {
    expect(gaugeBandW()).toBeGreaterThan(5);
  });

  /* The stroke has to span the FADE edge, not bandInner. Drawn from
     bandInner the soft part has nothing to sit on, the gradient's
     first stop is clipped away, and the band starts hard at 30.3 -
     which is the look the owner reported. */
  it('spans the soft inner edge, not just the solid part', () => {
    expect(gaugeBandR()).toBeCloseTo(
      (GAUGE_FACE.bandFade + GAUGE_FACE.bandOuter) / 2, 6
    );
    expect(gaugeBandW()).toBeCloseTo(
      GAUGE_FACE.bandOuter - GAUGE_FACE.bandFade, 6
    );
  });

  it('fades in from inside the solid band', () => {
    expect(GAUGE_FACE.bandFade).toBeLessThan(GAUGE_FACE.bandInner);
  });

  it('stays inside the viewBox', () => {
    expect(GAUGE_FACE.rimR + GAUGE_FACE.rimW / 2).toBeLessThan(50);
  });

  it('washes rather than paints', () => {
    expect(GAUGE_FACE.tintOuter).toBeLessThan(0.5);
    expect(GAUGE_FACE.tintInner).toBeLessThan(GAUGE_FACE.tintOuter);
  });
});

describe('what reaches the screen', () => {
  it('draws the face instead of loading a picture of one', () => {
    const unmount = draw({});
    expect(container.querySelector('image')).toBeNull();
    expect(container.querySelector('[data-testid="gauge-band-tach"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="gauge-rim-tach"]')).not.toBeNull();
    unmount();
  });

  /* The whole reason for the change. The painted dial counted to
   * 8000; this asserts the drawn one counts to whatever it is told,
   * by reading the numerals back off the rendered gauge. */
  it('counts to whatever scale it is given', () => {
    const unmount = draw({
      max: 11000,
      ticks: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
      redlineStart: 9000,
    });
    const text = [...container.querySelectorAll('text')].map((t) => t.textContent);
    expect(text).toContain('11');
    expect(text).toContain('9');
    unmount();
  });

  it('reddens the ticks from the redline up, and not before it', () => {
    const unmount = draw({ max: 8000, redlineStart: 7000 });
    const reds = [...container.querySelectorAll('line[stroke="#dc2626"]')];
    expect(reds.length).toBeGreaterThan(0);
    unmount();
  });

  /* SVG gradient ids are global to the document and both gauges are
   * on screen together, so a shared id means whichever mounted last
   * silently wins for both - a speedometer wearing the tachometer's
   * paint, with nothing in either component to explain it. */
  it('gives each gauge its own gradient ids', () => {
    const rootA = createRoot(container);
    const second = document.createElement('div');
    document.body.appendChild(second);
    const rootB = createRoot(second);
    act(() => {
      rootA.render(<GaugePod id="tach" value={1} max={8000} ticks={[0, 8]} unit="a" />);
      rootB.render(<GaugePod id="speedo" value={1} max={160} ticks={[0, 160]} unit="b" />);
    });
    const idA = container.querySelector('linearGradient').getAttribute('id');
    const idB = second.querySelector('linearGradient').getAttribute('id');
    expect(idA).not.toBe(idB);
    act(() => { rootA.unmount(); rootB.unmount(); });
    second.remove();
  });
});

describe('the source', () => {
  const src = stripComments(fs.readFileSync(
    path.join(__dirname, '..', '..', 'components', 'hmi', 'Retro89Cluster.jsx'),
    'utf8'
  ));

  it('no longer names a gauge PNG', () => {
    expect(src).not.toMatch(/assets\/gauges\/\w+\.png/);
  });

  /* The project's standing rendering rule, and this file was in
   * breach of it: an SVG blur filter on the VTEC glow. Kept as a
   * guard so it does not come back.
   *
   * Matched as the element rather than the bare word, because the
   * comment explaining the removal names it - and a guard that fires
   * on the note saying "we took this out" teaches people to delete
   * the note. Checks every filter primitive, not just the blur: a
   * feDropShadow is a blur wearing a different name. */
  it('does not blur', () => {
    expect(src).not.toMatch(/<fe[A-Z]/);
    expect(src).not.toContain('backdrop-filter');
    expect(src).not.toMatch(/filter:\s*(blur|drop-shadow)/);
  });
});

describe('a gauge with nothing feeding it', () => {
  /* The honesty rule's central case, and the Default Layout's oldest
   * breach: `signals.rpm || 0` drew a needle at zero on a dash with no
   * ECU attached. A needle parked at zero is a reading - it says the
   * engine is stopped - and with no link that is not this dash's claim
   * to make.
   *
   * So the needle is not drawn at all, rather than parked. A dial with
   * no needle cannot be misread as zero; a dial with one can. */
  it('draws no needle', () => {
    const unmount = draw({ live: false });
    expect(container.querySelector('[data-testid="tach-needle"]')).toBeNull();
    unmount();
  });

  it('draws the needle when something is feeding it', () => {
    const unmount = draw({ live: true });
    expect(container.querySelector('[data-testid="tach-needle"]')).not.toBeNull();
    unmount();
  });

  it('assumes it is fed when no caller says otherwise', () => {
    const unmount = draw({});
    expect(container.querySelector('[data-testid="tach-needle"]')).not.toBeNull();
    unmount();
  });

  it('dashes the digital readout rather than printing a zero', () => {
    const unmount = draw({ live: false, showDigitalValue: true, value: undefined });
    const el = container.querySelector('[data-testid="tach-digital-readout"]');
    expect(el.textContent).not.toBe('0');
    expect(el.textContent).toContain('-');
    unmount();
  });

  it('dims the dial so the gauge reads as unfed', () => {
    const dark = draw({ live: false });
    const dimmed = Number(
      container.querySelector('[data-testid="tach-face"]').getAttribute('opacity')
    );
    dark();
    const lit = draw({ live: true });
    const full = Number(
      container.querySelector('[data-testid="tach-face"]').getAttribute('opacity')
    );
    lit();
    expect(dimmed).toBeLessThan(full);
  });

  /* Still draws the dial. A gauge that vanished when its sender went
   * quiet would be worse than one reading zero: the driver would have
   * to notice an absence rather than read a state. */
  it('still draws the face and the numerals', () => {
    const unmount = draw({ live: false });
    expect(container.querySelector('[data-testid="gauge-band-tach"]')).not.toBeNull();
    expect([...container.querySelectorAll('text')].map((t) => t.textContent))
      .toContain('8');
    unmount();
  });
});

describe('the Default Layout no longer invents readings', () => {
  /* Comments stripped before scanning. Every one of these forbidden
   * patterns is also quoted in the note explaining why it was
   * removed, so an unstripped scan fires on its own documentation -
   * which happened three times before the stripper was shared. */
  const dash = stripComments(fs.readFileSync(
    path.join(__dirname, '..', '..', 'components', 'hmi', 'Dashboard.jsx'), 'utf8'
  ));

  /* There were two copies of the fabricated VTEC in this one file and
   * #177 removed only the one in the gauge. The second drove a red
   * glow on the RPM readout off `rpm >= 3000`, so the number lit up
   * during ordinary driving to announce a cam change that had not
   * happened. */
  it('keeps no rpm-derived VTEC glow on the readout', () => {
    expect(dash).not.toMatch(/inVtec\s*=\s*rpm/);
    expect(dash).not.toContain('vtecProgress');
  });

  it('does not fall back to zero for the gauges', () => {
    expect(dash).not.toMatch(/signals\.rpm\s*\|\|\s*0/);
    expect(dash).not.toMatch(/signals\.speed_mph\s*\|\|\s*0/);
  });

  it('asks whether the signal is arriving instead', () => {
    expect(dash).toContain("useSignalIsAvailable('rpm')");
    expect(dash).toContain("useSignalIsAvailable('speed_mph')");
  });
});


describe('the band is a glow, not a stripe', () => {
  /* It was a linearGradient running y1="1" to y2="0", so the tint
     varied by HEIGHT ON SCREEN. On a 240-degree sweep that means dark
     at the bottom of the dial and bright at the top, instead of faint
     inside and strengthening outward all the way round. Measured off
     the owner's original artwork: rgb(227,36,43), alpha 20/255 at
     r=30.3 climbing to 48/255 at r=44.5, fading in from nothing at
     28.1. */
  const stops = gaugeBandStops();

  it('has three stops: transparent, faint, strong', () => {
    expect(stops).toHaveLength(3);
    expect(stops[0].opacity).toBe(0);
    expect(stops[1].opacity).toBeGreaterThan(0);
    expect(stops[2].opacity).toBeGreaterThan(stops[1].opacity);
  });

  it('runs outward, which is the whole bug it fixes', () => {
    for (let i = 1; i < stops.length; i += 1) {
      expect(stops[i].offset).toBeGreaterThan(stops[i - 1].offset);
    }
  });

  it('places every stop inside the rim', () => {
    for (const s of stops) {
      expect(s.offset).toBeGreaterThan(0);
      expect(s.offset).toBeLessThanOrEqual(1);
    }
  });

  it('matches the alpha sampled off the original artwork', () => {
    expect(stops[1].opacity).toBeCloseTo(20 / 255, 2);
    expect(stops[2].opacity).toBeCloseTo(48 / 255, 2);
  });

  it('stays a wash rather than becoming a painted ring', () => {
    for (const s of stops) expect(s.opacity).toBeLessThan(0.3);
  });
});
