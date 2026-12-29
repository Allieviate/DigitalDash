/*
 * The Default Layout's telltales are ISO symbols, and nothing in the
 * frontend blurs.
 *
 * The lamps were lucide icons - generic interface glyphs standing in
 * for automotive telltales. CHECK ENGINE was a circle with an
 * exclamation mark, OIL PRESSURE a water droplet, BRAKE a dot in a
 * circle, ABS a shield.
 *
 * That last pair is the #150 complaint in different clothes. The
 * owner reported then that brake and ABS looked the same; here they
 * were a circled dot and a shield, and neither is the symbol on his
 * car. A driver learns telltales once and reads them by shape, so a
 * cluster with its own vocabulary makes them read the caption
 * instead - which is the opposite of what a telltale is for.
 *
 * The blur sweep lives here too, because this change is where the
 * last filter rules in the frontend were found: two in the stylesheet
 * on `.warning-light`, and three more hiding as Tailwind
 * `drop-shadow-[...]` utilities on the gear flash, which compile to
 * the same thing.
 */

import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import fs from 'fs';
import path from 'path';

import { WarningLight, WARNING_CONFIG, TurnArrow } from '../WarningPanel';
import { ISO_LAMP_ICONS } from '../../../cluster/isoIcons';
import { SettingsProvider } from '../../../contexts/SettingsContext';
import { useSignalIsAvailable } from '../../../contexts/VehicleDataContext';
import { stripComments } from '../../../lib/stripComments';

jest.mock('../../../contexts/VehicleDataContext', () => ({
  ...jest.requireActual('../../../contexts/VehicleDataContext'),
  useSignalIsAvailable: jest.fn(),
}));

const SRC = path.join(__dirname, '..', '..', '..');

let container;

beforeAll(() => { global.IS_REACT_ACT_ENVIRONMENT = true; });

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  useSignalIsAvailable.mockReset();
  useSignalIsAvailable.mockReturnValue(true);
});

afterEach(() => { container.remove(); container = null; });

const draw = (type, active = true) => {
  const root = createRoot(container);
  act(() => {
    root.render(
      <SettingsProvider><WarningLight type={type} active={active} /></SettingsProvider>
    );
  });
  return () => act(() => root.unmount());
};

const glyphOf = (type) => {
  const unmount = draw(type);
  const el = container.querySelector('[data-iso-icon]');
  const name = el && el.getAttribute('data-iso-icon');
  const markup = el && el.innerHTML;
  unmount();
  return { name, markup };
};

describe('every telltale is an ISO symbol', () => {
  it('names an icon the ISO table knows', () => {
    for (const [type, cfg] of Object.entries(WARNING_CONFIG)) {
      expect(typeof cfg.icon).toBe('string');
      expect(ISO_LAMP_ICONS[cfg.icon]).toBeDefined();
      expect(glyphOf(type).name).toBe(cfg.icon);
    }
  });

  it('draws one for every configured lamp', () => {
    for (const type of Object.keys(WARNING_CONFIG)) {
      expect(glyphOf(type).markup).toBeTruthy();
    }
  });

  /* The #150 complaint, pinned. Two telltales that render identical
   * markup are two telltales the driver cannot tell apart, whatever
   * the caption underneath says. */
  it('gives brake and ABS visibly different symbols', () => {
    const brake = glyphOf('brake_warning');
    const abs = glyphOf('abs_warning');
    expect(brake.name).not.toBe(abs.name);
    expect(brake.markup).not.toBe(abs.markup);
  });

  it('gives every lamp a symbol of its own', () => {
    const markups = Object.keys(WARNING_CONFIG).map((t) => glyphOf(t).markup);
    expect(new Set(markups).size).toBe(markups.length);
  });

  it('shares its symbol table with the Track cluster', () => {
    const src = stripComments(
      fs.readFileSync(path.join(SRC, 'components', 'hmi', 'WarningPanel.jsx'), 'utf8')
    );
    expect(src).not.toContain('lucide-react');
    expect(src).toContain('IsoLampGlyph');
  });
});

describe('nothing in the frontend blurs', () => {
  /* A sweep rather than a list of the files that were wrong. The two
   * stylesheet rules were known about and written down as the last
   * ones; the three Tailwind `drop-shadow-[...]` utilities on the
   * gear flash were not, because they do not contain the word
   * "filter" anywhere. A guard naming files would have missed them
   * exactly as the written note did.
   */
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true })
    .flatMap((e) => {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) return e.name === 'node_modules' ? [] : walk(p);
      return /\.(jsx?|css)$/.test(e.name) && !/\.test\.jsx?$/.test(e.name) ? [p] : [];
    });

  const files = walk(SRC);

  it('is searching a real tree', () => {
    expect(files.length).toBeGreaterThan(40);
    expect(files.some((f) => f.endsWith('index.css'))).toBe(true);
    expect(files.some((f) => f.endsWith(path.join('hmi', 'DashWidgets.jsx')))).toBe(true);
  });

  /* Matched as the function call, not as the word after `filter:`.
   * The first version of this looked for /filter:\s*(blur|drop-shadow)/
   * and missed both of the real ones: the lamps said
   * `filter: lit ? \`drop-shadow(...)\`` and the turn arrows said
   * `filter: 'blur(18px)'`, so in neither case did the keyword follow
   * the colon. Break-tests found that; reading the regex did not.
   *
   * `blur(` lowercase cannot match `onBlur(`, which is the only
   * near-miss in this codebase. */
  it.each([
    ['drop-shadow filters', /\bdrop-shadow\s*\(/],
    ['blur filters', /\bblur\s*\(/],
    ['backdrop-filter', /backdrop-filter/],
    ['SVG filter primitives', /<fe[A-Z]/],
    ['Tailwind drop-shadow utilities', /\bdrop-shadow-\[/],
  ])('is free of %s', (_label, pattern) => {
    const offenders = files
      .filter((f) => pattern.test(stripComments(fs.readFileSync(f, 'utf8'))))
      .map((f) => path.relative(SRC, f));
    expect(offenders).toEqual([]);
  });

  /* The substitute, so a later cleanup does not quietly take the glow
   * away entirely and call it a performance win.
   *
   * Read off the rendered lamp rather than out of the file. A
   * file-level `toContain('boxShadow')` passed when the lamp's own
   * shadow was deleted, because another element further down the same
   * file still had one - the same coincidence that made a source scan
   * for `useSignalIsAvailable` useless two PRs ago. */
  /* The glow is a radial gradient now rather than a box-shadow,
   * because a box-shadow paints outside the border box and left a
   * ring floating around every lit lamp. jsdom drops gradients it
   * cannot parse and returns an empty string, so the painted value
   * is no longer readable here - the lamp publishes the fact as an
   * attribute, and the shape of the gradient is checked in
   * lampGlow.test.js where it can be, as a pure function. */
  it('still glows when lit, by cheaper means', () => {
    const unmount = draw('check_engine', true);
    const lamp = container.querySelector('.warning-light');
    expect(lamp.dataset.glow).toBe('on');
    expect(lamp.style.filter).toBe('');
    expect(lamp.style.boxShadow).not.toMatch(/\dpx/);
    unmount();
  });

  it('does not glow when dark', () => {
    const unmount = draw('check_engine', false);
    const lamp = container.querySelector('.warning-light');
    expect(lamp.dataset.glow).toBe('off');
    expect(lamp.style.background).toBe('none');
    unmount();
  });

  it('keeps the gear flash glowing with a text-shadow', () => {
    const widgets = stripComments(
      fs.readFileSync(path.join(SRC, 'components', 'hmi', 'DashWidgets.jsx'), 'utf8')
    );
    expect(widgets).toContain('textShadow');
  });
});

describe('the turn arrows', () => {
  const arrow = (direction, active) => {
    const root = createRoot(container);
    act(() => {
      root.render(
        <SettingsProvider><TurnArrow direction={direction} active={active} /></SettingsProvider>
      );
    });
    const el = container.querySelector('[data-iso-icon]');
    const name = el && el.getAttribute('data-iso-icon');
    act(() => root.unmount());
    return name;
  };

  /* The owner asked for these first: the Default Layout drew its own
   * hand-rolled chevron while Track had used the ISO arrow since
   * #175. Two clusters, two ideas of what a turn signal looks like. */
  it('draws the ISO arrow, not a hand-rolled chevron', () => {
    expect(arrow('left', true)).toBe('turn_left');
    expect(arrow('right', true)).toBe('turn_right');
  });

  it('points left on the left', () => {
    expect(arrow('left', false)).toBe('turn_left');
    expect(arrow('right', false)).toBe('turn_right');
  });

  /* Dark, not absent. Unlike a fault telltale, a turn signal that is
   * off is not making a claim about anything - and its place being
   * learnable before it first lights is the point. */
  it('stays visible when it is not lit', () => {
    const root = createRoot(container);
    act(() => {
      root.render(
        <SettingsProvider><TurnArrow direction="left" active={false} /></SettingsProvider>
      );
    });
    const el = container.querySelector('[data-testid="turn-arrow-left"]');
    expect(el).not.toBeNull();
    expect(el.getAttribute('data-active')).toBe('false');
    expect(container.querySelector('[data-iso-icon]')).not.toBeNull();
    act(() => root.unmount());
  });
});
