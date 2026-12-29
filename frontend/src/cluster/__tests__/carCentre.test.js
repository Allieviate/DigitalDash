/**
 * FRAN in the centre of the Default Layout, and the thing she must
 * not say.
 *
 * No door switch, hood switch or trunk switch is wired to FRANK, and
 * backend/signals.py has no signal for any of them. So the car can
 * be drawn - a shape is not a claim - but its panels must read as
 * unknown rather than as a tidy shut car. Crisp shut-lines would be
 * a claim that the doors are closed, which is the same mistake as a
 * gauge parking its needle at zero with nothing feeding it. Unknown
 * is not off.
 *
 * The far doors are drawn through the body on purpose. The camera
 * was swept from 30 to 75 degrees of elevation and they never
 * emerge, because the roof spans the car's full width and covers
 * them at every angle that still looks like a CA5. Clipping them to
 * the silhouette is what stops them reading as two rectangles
 * floating beside the car.
 */

import fs from 'fs';
import path from 'path';
import {
  panelState, panelStates, panelsSensed,
  PANEL_IDS, PANEL_SIGNAL, PANEL_UNKNOWN, PANEL_CLOSED, PANEL_OPEN,
} from '../doorState';
import { CAR_VIEWBOX, CAR_PATHS } from '../carGeometry';
import { panelStroke, panelFill, panelWidth } from '../CarPanels';

const SRC = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');
const DASH = () => fs.readFileSync(
  path.join(__dirname, '..', '..', 'components', 'hmi', 'Dashboard.jsx'), 'utf8',
);
const BACKEND = () => fs.readFileSync(
  path.join(__dirname, '..', '..', '..', '..', 'backend', 'signals.py'), 'utf8',
);

describe('what the cluster knows about the panels', () => {
  test('nothing, because nothing is wired', () => {
    /* The day this fails is the day someone adds a door signal, and
       the drawing should start telling the truth on the same day. */
    for (const id of PANEL_IDS) {
      expect(BACKEND()).not.toMatch(new RegExp(`\\b${PANEL_SIGNAL[id]}\\b`));
    }
    expect(panelsSensed(undefined)).toBe(false);
    expect(panelsSensed(() => undefined)).toBe(false);
  });

  test('a missing signal is unknown, never closed', () => {
    const states = panelStates(() => undefined, null);
    for (const id of PANEL_IDS) expect(states[id]).toBe(PANEL_UNKNOWN);
  });

  test('closed is only ever said on an explicit false', () => {
    expect(panelState(false, true)).toBe(PANEL_CLOSED);
    expect(panelState(true, true)).toBe(PANEL_OPEN);
    /* Everything that is not a boolean from a live signal is a
       don't-know, including the shapes a half-built backend hands
       out while it is warming up. */
    expect(panelState(false, false)).toBe(PANEL_UNKNOWN);
    expect(panelState(undefined, true)).toBe(PANEL_UNKNOWN);
    expect(panelState(null, true)).toBe(PANEL_UNKNOWN);
    expect(panelState(0, true)).toBe(PANEL_UNKNOWN);
    expect(panelState('false', true)).toBe(PANEL_UNKNOWN);
  });

  test('a real signal is sensed', () => {
    const read = (n) => (n === PANEL_SIGNAL.hood ? { value: false, available: true } : undefined);
    expect(panelsSensed(read)).toBe(true);
    const st = panelStates(read, null);
    expect(st.hood).toBe(PANEL_CLOSED);
    expect(st.door_fl).toBe(PANEL_UNKNOWN);
  });
});

describe('a simulated notice', () => {
  test('opens the panel it names and no other', () => {
    const st = panelStates(() => undefined, { id: 'door_rr' });
    expect(st.door_rr).toBe(PANEL_OPEN);
    for (const id of PANEL_IDS.filter((i) => i !== 'door_rr')) {
      expect(st[id]).toBe(PANEL_UNKNOWN);
    }
  });

  test('a notice that names no panel opens nothing, and adds nothing', () => {
    /* The belt warning is in the same notification list and is not
       a panel. Checking the six panels is not enough: the guard is
       there to stop a stray id becoming a key at all, so the
       assertion is on the shape of the whole answer. */
    const st = panelStates(() => undefined, { id: 'belt' });
    for (const id of PANEL_IDS) expect(st[id]).toBe(PANEL_UNKNOWN);
    expect(Object.keys(st).sort()).toEqual([...PANEL_IDS].sort());
  });

  test('is never counted as a measurement', () => {
    expect(panelsSensed(() => undefined)).toBe(false);
  });

  test('is tagged where it is shown', () => {
    expect(DASH()).toMatch(/data-testid="car-simulated"/);
    expect(DASH()).toMatch(/Boolean\(notice\) && !doorsSensed/);
  });
});

describe('how a panel is drawn', () => {
  test('open, shut and unknown are three different things', () => {
    const s = [panelStroke(PANEL_OPEN), panelStroke(PANEL_CLOSED), panelStroke(PANEL_UNKNOWN)];
    expect(new Set(s).size).toBe(3);
  });

  test('only an open panel is filled', () => {
    expect(panelFill(PANEL_OPEN)).not.toBe('none');
    expect(panelFill(PANEL_CLOSED)).toBe('none');
    expect(panelFill(PANEL_UNKNOWN)).toBe('none');
  });

  test('unknown is the faintest of the three', () => {
    const lum = (hex) => parseInt(hex.slice(1, 3), 16)
      + parseInt(hex.slice(3, 5), 16) + parseInt(hex.slice(5, 7), 16);
    expect(lum(panelStroke(PANEL_UNKNOWN))).toBeLessThan(lum(panelStroke(PANEL_CLOSED)));
  });

  test('open is the heaviest line', () => {
    expect(panelWidth(PANEL_OPEN)).toBeGreaterThan(panelWidth(PANEL_CLOSED));
    expect(panelWidth(PANEL_CLOSED)).toBe(panelWidth(PANEL_UNKNOWN));
  });
});

describe('the drawing itself', () => {
  test('every panel has a path to draw', () => {
    for (const id of PANEL_IDS) {
      expect(typeof CAR_PATHS[id]).toBe('string');
      expect(CAR_PATHS[id].startsWith('M ')).toBe(true);
    }
  });

  test('the viewBox is a landscape box around the car', () => {
    const [, , w, h] = CAR_VIEWBOX.split(' ').map(Number);
    expect(w).toBeGreaterThan(h);
    expect(w / h).toBeGreaterThan(1.5);
    expect(w / h).toBeLessThan(2.6);
  });

  test('the far doors are clipped to the silhouette', () => {
    const src = SRC('CarPanels.jsx');
    expect(src).toMatch(/FAR_PANELS = \['door_fr', 'door_rr'\]/);
    expect(src).toMatch(/clipPath=\{`url\(#\$\{clipId\}\)`\}/);
    /* Unclipped they sit outside the body and read as two
       rectangles floating next to the car. */
    const far = src.indexOf('data-testid="car-far-panels"');
    const clip = src.lastIndexOf('clipPath=', far);
    expect(clip).toBeGreaterThan(-1);
    expect(far - clip).toBeLessThan(120);
  });

  test('the near side is painted over the far side', () => {
    const src = SRC('CarPanels.jsx');
    expect(src.indexOf("'side_far'")).toBeLessThan(src.indexOf("'side_near'"));
  });

  test('the pop-up covers are in the drawing', () => {
    /* The third-generation Accord is the one that had them. Without
       these it is a generic sedan. */
    expect(CAR_PATHS.lamp_l).toBeTruthy();
    expect(CAR_PATHS.lamp_r).toBeTruthy();
  });

  test('the geometry records where it came from', () => {
    const src = SRC('carGeometry.js');
    expect(src).toMatch(/179\.0 x 67\.0 x 53\.0/);
    expect(src).toMatch(/102\.3/);
    expect(src).toMatch(/belongs to nobody/);
  });
});

describe('where it sits on the panel', () => {
  const num = (name) => Number(DASH().match(new RegExp(`const ${name} = ([0-9]+);`))[1]);

  test('the car clears the gear block', () => {
    /* The gear readout ends at y=257. Centring the car on the panel
       put its roof through the label. */
    expect(num('CENTRE_TOP')).toBeGreaterThan(257);
  });

  test('the bottom band is held back', () => {
    /* The owner asked to keep the strip for notifications and the
       lower-priority apps, so the car must not grow into it. */
    expect(num('BOTTOM_BAND')).toBeGreaterThan(100);
    const h = num('PANEL_H') - num('CENTRE_TOP') - num('BOTTOM_BAND');
    expect(h).toBeGreaterThan(200);
  });

  test('navigation draws over the car, not instead of it', () => {
    const src = DASH();
    const car = src.indexOf('<CarPanels');
    const nav = src.indexOf('data-testid="centre-nav"');
    expect(car).toBeGreaterThan(-1);
    expect(nav).toBeGreaterThan(car);
    /* The car is unconditional; only the nav is gated. Checking for
       one particular conditional shape is no good - any guard at all
       means the centre can empty out, which is the thing the owner
       chose against. So: nothing between the stage opening and the
       car may introduce one. */
    const stage = src.indexOf('data-testid="centre-stage"');
    const between = src.slice(stage, car);
    expect(between).not.toMatch(/&&|\?|nav/);
    expect(src).toMatch(/\{nav && nav\.guidance && \(/);
  });
});
