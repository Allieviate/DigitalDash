/**
 * The bottom strip on the Default Layout.
 *
 * The owner's idea, in his words: "I wanted to put some information
 * towards the bottom that really wasn't as important but still needs
 * to be there", and "if we can put things like a tracker or like a
 * police scanner or like Android Auto and applications like that,
 * down towards the bottom, where the notifications and stuff would
 * be, then that wouldn't block the turn by turn in the center."
 *
 * Two properties these tests hold, and they pull in opposite
 * directions on purpose.
 *
 * The first is that it REUSES Track's lower zone rather than drawing
 * something that resembles it - same components, same coordinates,
 * same three columns. That is the difference between the clusters
 * agreeing and the clusters looking similar until one is changed,
 * which is the drift that put seven settings on one cluster and not
 * the other.
 *
 * The second is that it only shows what exists. There is no tracker
 * and no police scanner in this project, so there are no tiles for
 * them. An empty frame labelled with a feature nobody built is a
 * promise the dash cannot keep.
 */

import fs from 'fs';
import path from 'path';

const HERE = __dirname;
const ZONE = () => fs.readFileSync(path.join(HERE, '..', 'DefaultLowerZone.jsx'), 'utf8');
const DASH = () => fs.readFileSync(path.join(HERE, '..', 'Dashboard.jsx'), 'utf8');
const HYBRID = () => fs.readFileSync(
  path.join(HERE, '..', '..', '..', 'cluster', 'layouts', 'Hybrid.jsx'), 'utf8',
);

/* The pieces Track's lower zone is built from. Both clusters draw
   the band, so both must draw it out of these. */
const SHARED = ['LowerZone', 'MediaSlot', 'TripBlock', 'NotificationSlot'];

describe('the band is Track\'s band, not a copy of it', () => {
  test.each(SHARED)('%s comes from chrome in both clusters', (part) => {
    expect(ZONE()).toMatch(new RegExp(`\\b${part}\\b`));
    expect(HYBRID()).toMatch(new RegExp(`\\b${part}\\b`));
  });

  test('it imports them rather than redefining them', () => {
    const src = ZONE();
    expect(src).toMatch(/from '\.\.\/\.\.\/cluster\/chrome'/);
    /* A local const of the same name would satisfy the check above
       while quietly being a second implementation. */
    for (const part of SHARED) {
      expect(src).not.toMatch(new RegExp(`const ${part}\\s*=`));
    }
  });

  test('the odometer is formatted the one way, not a second way', () => {
    /* Track converts through lib/units with the speed unit's
       distance partner. A second bit of formatting here is how the
       two clusters end up disagreeing about a mile. */
    for (const src of [ZONE(), HYBRID()]) {
      expect(src).toMatch(/convert\('distance', odoMiles, distanceUnit\)/);
      expect(src).toMatch(/distanceUnitForSpeed/);
    }
  });

  test('both put the band in the same three columns', () => {
    /* MediaSlot left, TripBlock right - the same x in both, so the
       clusters line up rather than nearly lining up. */
    /* This cluster names the column centres now that the clock
       moves between them, so the number is resolved through the
       constant rather than read off the call site. Track still
       writes it inline. */
    const mz = ZONE().match(/const MEDIA_CX = (\d+);/)[1];
    const mh = HYBRID().match(/<MediaSlot cx=\{(\d+)\}/)[1];
    expect(mz).toBe(mh);
    expect(ZONE()).toMatch(/<MediaSlot cx=\{MEDIA_CX\} cy=\{MEDIA_CY\}/);
    expect(ZONE()).toMatch(/<TripBlock\s+cx=\{1480\}/);
  });
});

describe('what the notice covers and what it does not', () => {
  test('the band content fades while a notice is up', () => {
    expect(ZONE()).toMatch(/opacity: notice \? NOTICE_DIM : 1/);
    expect(ZONE()).toMatch(/data-testid="default-lower-content"/);
  });

  test('the notice itself sits outside the fading group', () => {
    /* Inside it, the notice would fade itself out at the moment it
       appeared. */
    const src = ZONE();
    const content = src.indexOf('data-testid="default-lower-content"');
    const slot = src.indexOf('<NotificationSlot note={notice} />');
    expect(content).toBeGreaterThan(-1);
    expect(slot).toBeGreaterThan(-1);
    /* Counting the nesting, not hunting for the first </g> after the
       group opens: that finds whichever tag comes next, including one
       belonging to a child, so it passes with the group left open.
       Same trap as comparing indexOf against a thing that is not
       there. For the slot to sit outside, more groups must close
       between here and it than open. */
    const seg = src.slice(content, slot);
    const opens = (seg.match(/<g[\s>]/g) || []).length;
    const closes = (seg.match(/<\/g>/g) || []).length;
    expect(closes).toBeGreaterThan(opens);
  });

  test('the fade constants come from notifications, not a local copy', () => {
    expect(ZONE()).toMatch(
      /import \{ NOTICE_DIM, NOTICE_FADE_MS \} from '\.\.\/\.\.\/cluster\/notifications';/,
    );
  });
});

describe('the overlay does not swallow what is under it', () => {
  test('the wrapper lets clicks through', () => {
    /* Full-bleed and stacked. The last one of these made the coolant
       and fuel gauges undraggable in edit mode. */
    /* It is top-0 left-0 at the design size now rather than
       inset-0, so it stops stretching itself to a canvas the rest
       of the cluster does not stretch to. What this test is about
       is unchanged: stacked, and letting clicks through. */
    expect(ZONE()).toMatch(/absolute top-0 left-0 z-10 pointer-events-none/);
  });

  test('the one thing that takes a click turns them back on', () => {
    const src = ZONE();
    const auto = src.indexOf("pointerEvents: 'auto'");
    const aa = src.indexOf('<AndroidAutoButton');
    expect(auto).toBeGreaterThan(-1);
    expect(aa).toBeGreaterThan(auto);
  });
});

describe('it only shows what exists', () => {
  test('no tile for a tracker or a scanner', () => {
    /* The owner named three apps. Two of them are not built, and an
       empty frame with a label is a promise the dash cannot keep. */
    const src = ZONE();
    const body = src.slice(src.indexOf('const DefaultLowerZone'));
    expect(body).not.toMatch(/tracker/i);
    expect(body).not.toMatch(/scanner/i);
    expect(body).not.toMatch(/police/i);
  });

  test('Android Auto appears only when there is a session to return to', () => {
    expect(ZONE()).toMatch(/visible=\{handoff\.state === 'background'\}/);
  });

  test('the odometer says nothing rather than zero when it knows nothing', () => {
    /* A zero is a reading - it claims the car has never moved. */
    expect(ZONE()).toMatch(/Number\.isFinite\(odoMiles\)[\s\S]{0,180}: null/);
  });
});

describe('where the band sits', () => {
  test('it drops clear of the dial faces', () => {
    /* Track's lower zone starts at y=470; this cluster's dial faces
       end at y=494, so drawn at Track's height the band would cover
       the bottom arc of both dials. */
    const drop = Number(ZONE().match(/const BAND_DROP = (\d+);/)[1]);
    expect(470 + drop).toBeGreaterThanOrEqual(494);
    /* And not so far down that it runs off a 720px panel. */
    expect(470 + drop + 216).toBeLessThanOrEqual(720);
  });
});

describe('the clock the Default Layout never had', () => {
  test('Dashboard accepts the prop App has always passed it', () => {
    expect(DASH()).toMatch(/Dashboard = \(\{ onOpenSettings, clock = '' \}\)/);
  });

  test('and hands it to the band', () => {
    expect(DASH()).toMatch(/<DefaultLowerZone clock=\{clock\} \/>/);
  });

  test('the band actually renders it', () => {
    const src = ZONE();
    expect(src).toMatch(/data-testid="default-clock"/);
    const i = src.indexOf('data-testid="default-clock"');
    expect(src.slice(i, i + 120)).toMatch(/\{clock\}/);
  });
});

/**
 * The band is drawn in design pixels, not stretched to the canvas.
 *
 * The owner sent a photo of the dash on the Pi with the band climbed
 * into the dial faces and "No device connected" sitting on top of
 * x1000r/min. Reproduced at canvas 1920x600 before anything was
 * changed.
 *
 * The cause: this SVG was width/height 100% over a 1920x720 viewBox,
 * so it squashed its own 720 rows into whatever the canvas was,
 * while every other piece of the cluster kept its design pixels -
 * the pods are 560, the arrows sit on y=200 - and App scales the
 * whole canvas as one piece to fit the screen. A percentage-sized
 * child opts out of that scaling and lands somewhere else.
 */
describe('the band does not scale itself', () => {
  test('it is sized in design pixels', () => {
    const src = ZONE();
    expect(src).toMatch(/const DESIGN_W = 1920;/);
    expect(src).toMatch(/const DESIGN_H = 720;/);
    expect(src).toMatch(/width=\{DESIGN_W\}/);
    expect(src).toMatch(/height=\{DESIGN_H\}/);
  });

  test('nothing in it is sized as a percentage of the canvas', () => {
    /* The whole bug in one character. */
    expect(ZONE()).not.toMatch(/width="100%"/);
    expect(ZONE()).not.toMatch(/height="100%"/);
  });

  test('the viewBox and the box agree', () => {
    /* A viewBox that does not match the drawn size is the same
       mismatch wearing a different hat. */
    expect(ZONE()).toMatch(/viewBox=\{`0 0 \$\{DESIGN_W\} \$\{DESIGN_H\}`\}/);
  });

  test('the wrapper does not stretch either', () => {
    const src = ZONE();
    expect(src).toMatch(/style=\{\{ width: DESIGN_W, height: DESIGN_H \}\}/);
    expect(src).not.toMatch(/absolute inset-0 z-10/);
  });
});
