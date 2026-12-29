/*
 * The telltale labels clear the dials.
 *
 * The owner, looking at the panel: "they're almost clipping the
 * gauges. And it just doesn't look good."
 *
 * Measured before changing anything: the words sat at y73-88 and the
 * tach's outer ring reaches y96 at the x where HEADLIGHTS sits.
 * Eight pixels. Not an overlap - which is exactly why it survived
 * every test and every build - but it read as cramped, and it was.
 *
 * WHY THIS IS A SOURCE ASSERTION
 *
 * jsdom has no layout engine. Every getBoundingClientRect is zero,
 * so the thing this guards - a vertical gap between two elements -
 * is not observable from the test runner at all. The real check was
 * a Chromium render at 1920x720, measuring both and cropping the
 * result to look at it.
 *
 * What a test CAN hold is the one line that bought the room, and the
 * reason the room could not come from anywhere else. That is a
 * weaker claim than "the gap is 20px" and is labelled as one.
 */

const fs = require('fs');
const path = require('path');

const DASHBOARD = fs.readFileSync(
  path.join(__dirname, '..', 'Dashboard.jsx'), 'utf8'
);
const WARNING_PANEL = fs.readFileSync(
  path.join(__dirname, '..', 'WarningPanel.jsx'), 'utf8'
);

/* Comments stripped before matching. This file's own explanation
   names the classes it is checking for, and a guard that fires on
   the note explaining it is lesson two in this project's list. */
const strip = (s) => s
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
  .replace(/^\s*\/\/.*$/gm, '');

const dash = strip(DASHBOARD);
const panel = strip(WARNING_PANEL);

describe('the guard can fail', () => {
  it('left real code behind after stripping comments', () => {
    expect(dash).toContain('dashboard-telltales');
    expect(panel).toContain('GLOW_BOX');
  });
});

describe('the telltale row is pinned to the top edge', () => {
  /* Scoped to the row's own element rather than the file: top-3
     appears elsewhere in this layout legitimately, and a file-wide
     match would pass off one of those. */
  const row = dash.slice(
    Math.max(0, dash.indexOf('data-testid="dashboard-telltales"') - 300),
    dash.indexOf('data-testid="dashboard-telltales"') + 60
  );

  it('found the row to scope to', () => {
    expect(row).toContain('absolute');
    expect(row).toContain('dashboard-telltales');
  });

  it('sits at the top edge, not inset from it', () => {
    expect(row).toMatch(/\btop-0\b/);
  });

  it('is not inset by any of the values it used to be', () => {
    for (const cls of ['top-1', 'top-2', 'top-3', 'top-4']) {
      expect(row).not.toMatch(new RegExp(`\\b${cls}\\b`));
    }
  });
});

/*
 * The room could not come from below, and these say why.
 *
 * Each of these is shared with the Track cluster, and the padding is
 * additionally what every saved widget position in frank-dash-layout
 * was measured against. If a later change buys space here by
 * shrinking one of them, it moves Track's lamps and shifts saved
 * layouts for a cosmetic fix on one cluster - so these fail and say
 * so rather than letting it happen quietly.
 */
describe('the shared lamp box is unchanged', () => {
  it('keeps the padding saved layouts were measured against', () => {
    expect(panel).toMatch(/padding:\s*'8px 12px'/);
  });

  it('keeps the glow box big enough not to clip the bloom', () => {
    const m = panel.match(/const GLOW_BOX = (\d+);/);
    expect(m).not.toBeNull();
    expect(Number(m[1])).toBe(46);
  });

  it('keeps the glyph smaller than the box that blooms around it', () => {
    const glyph = panel.match(/IsoLampGlyph[^>]*size=\{(\d+)\}/);
    expect(glyph).not.toBeNull();
    expect(Number(glyph[1])).toBeLessThan(46);
  });
});
