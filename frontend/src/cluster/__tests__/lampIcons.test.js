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

import { LAMP_CATALOGUE, Lamp, EdgeGauges, GAUGE_ICON_SIZE, MARKER_FADE_MS } from '../chrome';
import { SettingsProvider } from '../../contexts/SettingsContext';
import { COOLANT_WARN_C, LOW_FUEL_FRAC } from '../markerState';
import { COLORS } from '../theme';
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
  /* Wrapped in the provider because EdgeGauges reads
   * gauge_visibility now - the two edge gauges are the Track
   * cluster's coolant and fuel gauges, and the settings screen has
   * always claimed those toggles work. */
  act(() => { root.render(<SettingsProvider><svg>{ui}</svg></SettingsProvider>); });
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
    // The assertion that was missing. Nothing was failing it, but
    // nothing was checking it either, and the old `|| ICONS.mil`
    // fallback would have hidden it if something had.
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

/*
 * No shape may fall through to SVG's default fill.
 *
 * This is the test for the bug that shipped in the first ISO pass.
 * Each source symbol declares fill="currentColor" on its own root
 * <svg>. The components are that root's children, so extracting them
 * dropped it, and every shape drawn as a fill rather than a stroke
 * reverted to the SVG default - black. On a black band that is not a
 * wrong colour, it is nothing at all: the oil-pressure and airbag
 * telltales disappeared completely, and both are stop-severity.
 *
 * Measured off a photograph of the real panel, the oil and airbag
 * slots had no pixel brighter than the band behind them.
 *
 * So the rule is not "the wrapper happens to set a fill". It is that
 * every drawable shape must inherit a fill from somewhere, whether
 * that is its own attribute, a group inside the icon, or the wrapper.
 * A new icon that relies on a root attribute fails here instead of
 * going dark in the car.
 */
describe('fill inheritance', () => {
  const SHAPES = 'path,circle,rect,ellipse,polygon,polyline,line';

  test.each(LAMP_CATALOGUE.map((l) => [l.id, l.icon]))(
    '%s has no shape left to the default fill',
    (id, icon) => {
      const unmount = render(<Lamp x={0} y={0} icon={icon} color="#F59E0B" />);
      const wrapper = container.querySelector(`[data-testid="lamp-${icon}"]`);
      expect(wrapper).toBeTruthy();

      const orphans = [];
      wrapper.querySelectorAll(SHAPES).forEach((el) => {
        let node = el;
        let found = false;
        while (node) {
          if (node.hasAttribute && node.hasAttribute('fill')) { found = true; break; }
          if (node === wrapper) break;
          node = node.parentNode;
        }
        if (!found) orphans.push(el.tagName);
      });

      expect(orphans).toEqual([]);
      unmount();
    },
  );

  it('is the wrapper that supplies it', () => {
    const unmount = render(<Lamp x={0} y={0} icon="oil" color="#F59E0B" />);
    const wrapper = container.querySelector('[data-testid="lamp-oil"]');
    expect(wrapper.getAttribute('fill')).toBe('currentColor');
    unmount();
  });
});


/*
 * The edge gauges draw their markers from the same library.
 *
 * The coolant marker used to be a hand-drawn thermometer, which says
 * "a temperature" and not which one - on this car that could be
 * intake or oil as easily as coolant. It is ISO 0246 now, the same
 * symbol the coolant telltale uses, and the test below is what keeps
 * those two from drifting apart: one symbol, two places, one source.
 *
 * They go through IsoSymbol, so the fill rule covers them too. That
 * matters more here than on the band - these markers are drawn dim
 * rather than lit, so a shape reverting to black would look like a
 * slightly sparse icon rather than an obviously missing one.
 */
describe('edge gauge markers', () => {
  const SHAPES = 'path,circle,rect,ellipse,polygon,polyline,line';

  function renderGauges(props = {}) {
    return render(
      <EdgeGauges
        coolantC={90} coolantAvailable
        fuelFrac={0.8} fuelAvailable
        {...props}
      />,
    );
  }

  it('marks the coolant gauge and the fuel gauge', () => {
    const unmount = renderGauges();
    expect(container.querySelector('[data-testid="gauge-icon-temp"]')).toBeTruthy();
    expect(container.querySelector('[data-testid="gauge-icon-fuel"]')).toBeTruthy();
    unmount();
  });

  it('uses the same coolant symbol as the telltale', () => {
    const u1 = renderGauges();
    const onGauge = [...container.querySelectorAll('[data-testid="gauge-icon-temp"] path')]
      .map((el) => el.getAttribute('d')).join('|');
    u1();

    const u2 = render(<Lamp x={0} y={0} icon="temp" color="#fff" />);
    const onBand = [...container.querySelectorAll('[data-testid="lamp-temp"] path')]
      .map((el) => el.getAttribute('d')).join('|');
    u2();

    expect(onGauge).toBe(onBand);
    expect(onGauge.length).toBeGreaterThan(0);
  });

  it('leaves no marker shape to the default fill', () => {
    const unmount = renderGauges();
    ['temp', 'fuel'].forEach((kind) => {
      const wrapper = container.querySelector(`[data-testid="gauge-icon-${kind}"]`);
      expect(wrapper.getAttribute('fill')).toBe('currentColor');
      wrapper.querySelectorAll(SHAPES).forEach((el) => {
        let node = el;
        let found = false;
        while (node) {
          if (node.hasAttribute && node.hasAttribute('fill')) { found = true; break; }
          if (node === wrapper) break;
          node = node.parentNode;
        }
        expect(found).toBe(true);
      });
    });
    unmount();
  });

  it('sizes the markers from one named constant', () => {
    expect(GAUGE_ICON_SIZE).toBeGreaterThan(0);
    const unmount = renderGauges();
    const t = container.querySelector('[data-testid="gauge-icon-temp"]');
    // 200-unit symbol scaled to GAUGE_ICON_SIZE
    expect(t.getAttribute('transform')).toContain(`scale(${GAUGE_ICON_SIZE / 200})`);
    unmount();
  });
});


/*
 * The markers report a condition by colour.
 *
 * Blue cold, grey once it is up to temperature, red when the overheat
 * telltale is up; the pump lights when the tank is low. The case that
 * matters most is none of those: with no reading the marker rests
 * grey, because blue is a claim that the engine is cold and nobody
 * knows that. The same reason the needle reads NaN rather than zero.
 */
describe('marker colours', () => {
  function renderGauges(props = {}) {
    return render(
      <EdgeGauges
        coolantC={90} coolantAvailable
        fuelFrac={0.8} fuelAvailable
        {...props}
      />,
    );
  }

  const rgb = (hex) => {
    const h = hex.replace('#', '');
    const n = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
    return `rgb(${n.join(', ')})`;
  };
  const colourOf = (kind) =>
    container.querySelector(`[data-testid="gauge-icon-${kind}"]`).style.color;

  it('shows blue on a cold engine', () => {
    const unmount = renderGauges({ coolantC: 15 });
    expect(colourOf('temp')).toBe(rgb(COLORS.coolantCold));
    unmount();
  });

  it('rests grey at operating temperature', () => {
    const unmount = renderGauges({ coolantC: 90 });
    expect(colourOf('temp')).toBe(rgb(COLORS.dim));
    unmount();
  });

  it('turns red exactly when the overheat telltale would light', () => {
    const u1 = renderGauges({ coolantC: COOLANT_WARN_C - 1 });
    expect(colourOf('temp')).not.toBe(rgb(COLORS.redHot));
    u1();
    const u2 = renderGauges({ coolantC: COOLANT_WARN_C });
    expect(colourOf('temp')).toBe(rgb(COLORS.redHot));
    u2();
  });

  it('rests grey with no coolant reading, not blue', () => {
    const unmount = renderGauges({ coolantC: 15, coolantAvailable: false });
    expect(colourOf('temp')).toBe(rgb(COLORS.dim));
    expect(colourOf('temp')).not.toBe(rgb(COLORS.coolantCold));
    unmount();
  });

  it('fades through the warm-up instead of switching', () => {
    const seen = [40, 60, 70, 85].map((c) => {
      const unmount = renderGauges({ coolantC: c });
      const v = colourOf('temp');
      unmount();
      return v;
    });
    expect(new Set(seen).size).toBe(4);
    expect(seen[0]).toBe(rgb(COLORS.coolantCold));
    expect(seen[3]).toBe(rgb(COLORS.dim));
  });

  it('lights the pump when the tank is low', () => {
    const unmount = renderGauges({ fuelFrac: LOW_FUEL_FRAC - 0.01 });
    expect(colourOf('fuel')).toBe(rgb(COLORS.amber));
    unmount();
  });

  it('rests the pump with no sender, rather than reading empty', () => {
    // There is no fuel sender wired to the KPro yet, so this is today.
    const unmount = renderGauges({ fuelFrac: 0, fuelAvailable: false });
    expect(colourOf('fuel')).toBe(rgb(COLORS.dim));
    unmount();
  });

  it('fades the markers but never a telltale', () => {
    const u1 = renderGauges();
    const marker = container.querySelector('[data-testid="gauge-icon-temp"]');
    expect(marker.style.transition).toContain(`${MARKER_FADE_MS}ms`);
    u1();

    const u2 = render(<Lamp x={0} y={0} icon="oil" color={COLORS.redHot} />);
    const lamp = container.querySelector('[data-testid="lamp-oil"]');
    expect(lamp.style.transition).toBe('');
    u2();
  });
});
