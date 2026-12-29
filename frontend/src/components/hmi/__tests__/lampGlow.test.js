/**
 * The lit telltale's bloom, and the ring it used to have.
 *
 * The owner, looking at the panel: "they have a weird ring around
 * them." He was right, and the cause is in how box-shadow works: it
 * paints OUTSIDE the element's border box. The glow began at the
 * edge of a box with nothing in it, so what you saw was the glyph,
 * then a gap, then a ring of colour floating around it.
 *
 * A radial gradient has no edge to form a ring on - strongest behind
 * the glyph, fading to nothing. It is also one of the substitutes
 * this project already allows in place of blur, for the reason the
 * comment in WarningPanel gives: a filter re-rasterises every frame
 * and a gradient is painted once.
 *
 * jsdom drops radial-gradient() and hands back an empty style
 * attribute rather than a wrong one, so the gradient itself is
 * checked as a pure function and at the source. That limit is worth
 * stating rather than working around with a weaker DOM assertion
 * that would pass on nothing.
 */

import fs from 'fs';
import path from 'path';
import { glowFor } from '../WarningPanel';

const SRC = () => fs.readFileSync(
  path.join(__dirname, '..', 'WarningPanel.jsx'), 'utf8',
);
const CSS = () => fs.readFileSync(
  path.join(__dirname, '..', '..', '..', 'index.css'), 'utf8',
);

describe('the glow has no edge for a ring to form on', () => {
  test('it is a radial gradient, not a box-shadow', () => {
    const g = glowFor('#4ADE80');
    expect(g.startsWith('radial-gradient(circle')).toBe(true);
    expect(g).not.toMatch(/box-shadow|inset/);
  });

  test('it is strongest at the middle and gone by the edge', () => {
    /* The whole point. A gradient that is weakest in the centre
       would be the ring again, drawn a different way. */
    const g = glowFor('#4ADE80');
    const stops = [...g.matchAll(/#4ADE80([0-9a-f]{2})?\s+(\d+)%/gi)]
      .map((m) => ({ alpha: parseInt(m[1] || 'ff', 16), at: Number(m[2]) }));
    expect(stops.length).toBeGreaterThanOrEqual(3);
    for (let i = 1; i < stops.length; i += 1) {
      expect(stops[i].at).toBeGreaterThan(stops[i - 1].at);
      expect(stops[i].alpha).toBeLessThan(stops[i - 1].alpha);
    }
    expect(g).toMatch(/transparent \d+%\)$/);
  });

  test('it carries the lamp its own colour', () => {
    expect(glowFor('#EF4444')).toContain('#EF4444');
    expect(glowFor('#EF4444')).not.toContain('#4ADE80');
  });

  test('the box-shadow is gone from the lamp', () => {
    /* The one line that made the ring. */
    const src = SRC();
    const i = src.indexOf('className={`warning-light');
    const block = src.slice(i, i + 700);
    expect(block).not.toMatch(/boxShadow/);
    expect(block).toMatch(/background: lit \? glowFor\(config\.color\) : 'none'/);
  });
});

describe('the gradient has room to fade', () => {
  test('the box is bigger than the glyph it blooms behind', () => {
    /* Painted into a box the size of the glyph, the gradient is
       clipped flat and reads as a disc - the same fault wearing a
       different hat. */
    const src = SRC();
    const box = Number(src.match(/const GLOW_BOX = (\d+);/)[1]);
    const glyph = Number(src.match(/<IsoLampGlyph icon=\{config\.icon\} size=\{(\d+)\}/)[1]);
    expect(box).toBeGreaterThan(glyph * 1.3);
  });

  test('the glyph is centred in it', () => {
    const src = SRC();
    const i = src.indexOf('className={`warning-light');
    const block = src.slice(i, i + 700);
    expect(block).toMatch(/width: GLOW_BOX/);
    expect(block).toMatch(/height: GLOW_BOX/);
    expect(block).toMatch(/alignItems: 'center'/);
    expect(block).toMatch(/justifyContent: 'center'/);
  });
});

describe('an unlit lamp does not glow', () => {
  test('nothing is painted behind it', () => {
    /* A dark telltale is furniture, not a light that happens to be
       off-colour. */
    const src = SRC();
    const i = src.indexOf('className={`warning-light');
    expect(src.slice(i, i + 700)).toMatch(/lit \? glowFor\(config\.color\) : 'none'/);
  });
});

describe('still no filter anywhere', () => {
  test('the CSS has not grown a drop-shadow back', () => {
    /* A filter forces the element onto its own compositing layer and
       re-rasterises it every frame. On a Pi driving 1920x720 that is
       the cost nobody budgets for. */
    const css = CSS();
    const live = css.split('\n')
      .filter((l) => !l.trim().startsWith('*') && !l.trim().startsWith('/*'))
      .join('\n');
    expect(live).not.toMatch(/filter:\s*drop-shadow/);
  });

  test('and neither has the component', () => {
    /* Comments stripped first. The note explaining why the filter
       was removed contains the word, so matching the raw source
       fires the guard on the explanation - which is how you teach
       people to delete the explanation. This project has a line
       about that; I walked into it anyway. */
    const code = SRC()
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, '');
    expect(code).not.toMatch(/filter:\s*['`]?drop-shadow/);
    /* And prove the stripper left real code behind, so this cannot
       pass by deleting everything. */
    expect(code).toMatch(/glowFor/);
    expect(code.length).toBeGreaterThan(2000);
  });
});
