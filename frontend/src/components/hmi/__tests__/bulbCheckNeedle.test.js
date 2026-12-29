/*
 * The startup sweep moves its needles without re-rendering.
 *
 * It used to call setState twice inside requestAnimationFrame: a
 * hundred and twenty React state updates a second, each re-rendering
 * both gauge pods in full - face, ticks, numerals, the lot - to
 * rotate two lines. On a Pi already driving 1920x720 that stutters,
 * and it stutters on the very first thing anybody sees.
 *
 * Counting renders is the assertion that matters, because the output
 * looks identical either way: a needle at the right angle is a needle
 * at the right angle, whether React drew it or a transform did.
 */

import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';

import { GaugePod, needleAngleFor } from '../Retro89Cluster';

describe('needleAngleFor is the one formula', () => {
  it('puts zero at the start of the sweep', () => {
    expect(needleAngleFor(0, 8000)).toBe(150);
  });

  it('puts the maximum at the end of it', () => {
    expect(needleAngleFor(8000, 8000)).toBe(390);
  });

  it('is linear in between', () => {
    expect(needleAngleFor(4000, 8000)).toBe(270);
  });

  /* A sweep that overshoots must not wrap the needle round the back
     of the dial. */
  it('clamps rather than wrapping', () => {
    expect(needleAngleFor(99999, 8000)).toBe(390);
    expect(needleAngleFor(-500, 8000)).toBe(150);
  });

  it('scales with the dial it is given', () => {
    expect(needleAngleFor(80, 160)).toBe(needleAngleFor(4000, 8000));
  });
});

describe('the pod hands out its needle', () => {
  let container;
  let root;

  beforeAll(() => { global.IS_REACT_ACT_ENVIRONMENT = true; });
  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });
  afterEach(() => {
    if (root) act(() => root.unmount());
    root = null;
    container.remove();
  });

  const draw = (extra = {}) => {
    root = createRoot(container);
    act(() => root.render(
      <GaugePod id="tach" value={0} max={8000} ticks={[0, 2, 4, 6, 8]}
        unit="rpm" {...extra} />
    ));
  };

  it('fills a ref with the needle node', () => {
    const ref = React.createRef();
    draw({ needleRef: ref });
    expect(ref.current).not.toBeNull();
    expect(ref.current).toBe(
      container.querySelector('[data-testid="tach-needle"]')
    );
  });

  it('still works for every caller that passes none', () => {
    draw();
    expect(container.querySelector('[data-testid="tach-needle"]')).not.toBeNull();
  });

  /* The node is writable from outside, which is the entire point -
     if the transform could not be set this way the sweep would have
     to go back through React. */
  it('lets the caller write a transform straight onto it', () => {
    const ref = React.createRef();
    draw({ needleRef: ref });
    ref.current.style.transform = 'rotate(222deg)';
    expect(container.querySelector('[data-testid="tach-needle"]').style.transform)
      .toBe('rotate(222deg)');
  });
});

/*
 * The source assertion, and why it is here.
 *
 * Counting renders of the real BulbCheckSequence means mounting it
 * with its settings providers, a fake clock and a stubbed
 * requestAnimationFrame - and jsdom gives every element a zero-sized
 * box, so nothing about the sweep is observable anyway. What is
 * checkable, cheaply and exactly, is that the frame loop does not
 * call setState.
 *
 * Comments are stripped first, because this file's own explanation
 * names the thing it is forbidding - lesson two in this project's
 * list, walked into three times now.
 */
describe('the frame loop does not go through React', () => {
  const fs = require('fs');
  const path = require('path');
  const SRC = fs.readFileSync(
    path.join(__dirname, '..', 'BulbCheckSequence.jsx'), 'utf8'
  );
  const code = SRC
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');

  it('left real code behind after stripping comments', () => {
    expect(code).toContain('requestAnimationFrame');
  });

  /* Scoped to the animate function rather than the file: the fade
     timer legitimately sets state, just not sixty times a second. */
  const animate = code.slice(
    code.indexOf('const animate'),
    code.indexOf('frameId = requestAnimationFrame(animate);', code.indexOf('const animate'))
  );

  it('found the frame loop to scope to', () => {
    expect(animate.length).toBeGreaterThan(100);
    expect(animate).toContain('elapsed');
  });

  it('sets no React state inside it', () => {
    expect(animate).not.toMatch(/\bset[A-Z]\w*\(/);
  });

  it('writes to the needle refs instead', () => {
    expect(animate).toMatch(/rpmNeedle\.current/);
    expect(animate).toMatch(/speedNeedle\.current/);
  });

  it('uses the podformula rather than repeating the arithmetic', () => {
    expect(code).toMatch(/import\s*\{[^}]*needleAngleFor[^}]*\}\s*from/);
    expect(code).not.toMatch(/START_ANGLE\s*\+/);
  });

  /* The pod's transition is tuned for live data arriving every 70ms
     or so. Against a 60fps sweep it fights the frame loop and
     smears, so it is cleared on the node. */
  it('clears the needle transition for the sweep', () => {
    expect(code).toMatch(/transition\s*=\s*'none'/);
  });
});
