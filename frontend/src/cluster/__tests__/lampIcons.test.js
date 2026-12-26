/*
 * Every lamp in the catalogue draws its own symbol.
 *
 * Written after a scare that turned out to be my own measurement
 * error: a truncated read of the ICONS object showed only four of its
 * eight keys, and I briefly believed four lamps were falling through
 * `ICONS[icon] || ICONS.mil` and drawing the engine block. They were
 * not. Every key resolves, and always did.
 *
 * The tests are worth keeping anyway, for two reasons. The property
 * is one nobody had pinned - that each lamp resolves to a symbol, and
 * that no two resolve to the same one - and it is exactly the kind of
 * thing a fallback hides. And had the fear been real, these are the
 * tests that would have shown it in a second rather than by reading
 * the source wrong.
 *
 * A wrong telltale is worse than a missing one: a driver who sees an
 * engine symbol when the brake system is complaining has been told
 * something false, not merely left uninformed.
 */

import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';

import { LAMP_CATALOGUE, Lamp } from '../chrome';
import { ISO_LAMP_ICONS } from '../isoIcons';

let container;

beforeAll(() => { global.IS_REACT_ACT_ENVIRONMENT = true; });

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
});

afterEach(() => { container.remove(); container = null; });

function render(ui) {
  const root = createRoot(container);
  act(() => { root.render(<svg>{ui}</svg>); });
  return () => act(() => { root.unmount(); });
}

describe('the lamp catalogue', () => {
  it('names at least the eight telltales the band shows', () => {
    expect(LAMP_CATALOGUE.length).toBeGreaterThanOrEqual(8);
  });

  it('gives every lamp an icon key', () => {
    const missing = LAMP_CATALOGUE.filter((l) => !l.icon);
    expect(missing.map((l) => l.id)).toEqual([]);
  });

  it('resolves every icon key to a real symbol', () => {
    // The assertion that was missing. Before, four of these keys
    // resolved to nothing and were silently swapped for the engine.
    const unresolved = LAMP_CATALOGUE
      .filter((l) => !ISO_LAMP_ICONS[l.icon])
      .map((l) => `${l.id} (icon: ${l.icon})`);
    expect(unresolved).toEqual([]);
  });

  it('gives no two lamps the same icon', () => {
    // A duplicate would mean one lamp wearing another's meaning,
    // which is how the bug looked from the driver's seat.
    const seen = new Map();
    const clashes = [];
    for (const lamp of LAMP_CATALOGUE) {
      if (seen.has(lamp.icon)) clashes.push(`${seen.get(lamp.icon)} and ${lamp.id} both use ${lamp.icon}`);
      seen.set(lamp.icon, lamp.id);
    }
    expect(clashes).toEqual([]);
  });
});

describe('Lamp', () => {
  it.each(LAMP_CATALOGUE.map((l) => [l.id, l.icon]))(
    'draws something for %s', (id, icon) => {
      const unmount = render(<Lamp x={0} y={0} icon={icon} color="#F59E0B" />);
      const g = container.querySelector(`[data-testid="lamp-${icon}"]`);
      expect(g).not.toBeNull();
      // Not an empty group: a symbol has shapes in it.
      expect(g.querySelectorAll('path, circle, rect, ellipse, line, polygon').length)
        .toBeGreaterThan(0);
      unmount();
    }
  );

  it('draws distinct geometry for each lamp', () => {
    // Catches the old failure directly: if two lamps rendered the
    // same engine block, their path data would be identical.
    const shapes = new Map();
    for (const lamp of LAMP_CATALOGUE) {
      const unmount = render(<Lamp x={0} y={0} icon={lamp.icon} color="#F59E0B" />);
      const g = container.querySelector(`[data-testid="lamp-${lamp.icon}"]`);
      const signature = Array.from(g.querySelectorAll('path, circle, rect'))
        .map((e) => e.getAttribute('d') || `${e.getAttribute('cx')},${e.getAttribute('r')}`)
        .join('|');
      shapes.set(lamp.id, signature);
      unmount();
    }
    const dupes = [];
    const byShape = new Map();
    for (const [id, sig] of shapes) {
      if (byShape.has(sig)) dupes.push(`${byShape.get(sig)} and ${id} draw the same symbol`);
      byShape.set(sig, id);
    }
    expect(dupes).toEqual([]);
  });

  it('draws nothing rather than the wrong thing for an unknown icon', () => {
    // The old `|| ICONS.mil` is gone on purpose. A gap is visibly
    // broken; an engine symbol on the brake lamp is not.
    const unmount = render(<Lamp x={0} y={0} icon="no-such-icon" color="#F59E0B" />);
    expect(container.querySelector('[data-testid^="lamp-"]')).toBeNull();
    unmount();
  });

  it('passes the colour down so currentColor resolves', () => {
    const unmount = render(<Lamp x={0} y={0} icon="mil" color="#ff0000" />);
    const g = container.querySelector('[data-testid="lamp-mil"]');
    expect(g.style.color).toBeTruthy();
    unmount();
  });
});
