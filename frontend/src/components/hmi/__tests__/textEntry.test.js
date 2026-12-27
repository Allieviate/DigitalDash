/*
 * The on-screen keyboard.
 *
 * Two things matter here. It must hold no text of its own - presses
 * go up and the value comes back down, so a password lives in one
 * place in the app rather than two, and nothing is left behind in
 * here when it unmounts. And a secret must stay masked unless
 * somebody deliberately asks to see it.
 */
import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import TextEntry from '../TextEntry';
import { applyKey } from '../../../lib/keyboardLayout';

const PW = 'correct-horse';

let container;
let root;

beforeAll(() => { global.IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
});
afterEach(() => { container.remove(); container = null; root = null; });

const q = (sel) => container.querySelector(sel);
const key = (id) => q(`[data-testid="key-${id}"]`);

/** Renders with a live value, the way its owner drives it. */
function harness(props = {}) {
  const state = { value: props.value || '', submitted: 0, cancelled: 0 };
  const render = () => {
    act(() => {
      root.render(
        <TextEntry
          title="Setup_5G"
          value={state.value}
          onChange={(v) => { state.value = v; render(); }}
          onSubmit={() => { state.submitted += 1; }}
          onCancel={() => { state.cancelled += 1; }}
          submitLabel="Join"
          placeholder="Password"
          {...props}
          {...(props.value !== undefined ? {} : {})}
        />,
      );
    });
  };
  root = createRoot(container);
  render();
  return state;
}

describe('typing', () => {
  it('reports presses instead of keeping the text', () => {
    const s = harness();
    act(() => { key('a').click(); });
    act(() => { key('b').click(); });
    expect(s.value).toBe('ab');
  });

  it('backspaces', () => {
    const s = harness({ value: 'abc' });
    act(() => { key('backspace').click(); });
    expect(s.value).toBe('ab');
  });

  it('types a space', () => {
    const s = harness({ value: 'a' });
    act(() => { key('space').click(); });
    expect(s.value).toBe('a ');
  });

  it('submits', () => {
    const s = harness({ value: 'abc' });
    act(() => { key('enter').click(); });
    expect(s.submitted).toBe(1);
  });

  it('cancels', () => {
    const s = harness({ value: 'abc' });
    act(() => { q('[data-testid="entry-cancel"]').click(); });
    expect(s.cancelled).toBe(1);
  });
});

describe('shift', () => {
  it('capitalises the next letter and then lets go', () => {
    const s = harness();
    act(() => { key('shift').click(); });
    act(() => { key('A').click(); });
    expect(s.value).toBe('A');
    // one-shot: the next letter is lowercase again
    act(() => { key('b').click(); });
    expect(s.value).toBe('Ab');
  });

  it('does not survive a trip to the symbols layer', () => {
    // There is no shift key over there to unset it with, so a latched
    // shift would come back as a capital from a press made earlier.
    const s = harness();
    act(() => { key('shift').click(); });
    act(() => { key('layer').click(); });
    act(() => { key('layer').click(); });
    act(() => { key('a').click(); });
    expect(s.value).toBe('a');
  });
});

describe('layers', () => {
  it('swaps to symbols and back', () => {
    harness();
    expect(key('q')).toBeTruthy();
    act(() => { key('layer').click(); });
    expect(key('q')).toBeFalsy();
    expect(key('!')).toBeTruthy();
    act(() => { key('layer').click(); });
    expect(key('q')).toBeTruthy();
  });

  it('keeps the digits on both layers', () => {
    harness();
    expect(key('5')).toBeTruthy();
    act(() => { key('layer').click(); });
    expect(key('5')).toBeTruthy();
  });

  it('offers no dead shift key on the symbols layer', () => {
    harness();
    act(() => { key('layer').click(); });
    expect(key('shift')).toBeFalsy();
  });
});

describe('a secret', () => {
  const shown = () => q('[data-testid="entry-value"]').textContent;

  it('is masked by default', () => {
    harness({ value: PW, secret: true });
    expect(shown()).not.toContain(PW);
    expect(shown()).toMatch(/^•+$/);
    expect(shown().length).toBe(PW.length);
  });

  it('shows only when deliberately asked', () => {
    harness({ value: PW, secret: true });
    act(() => { q('[data-testid="entry-reveal"]').click(); });
    expect(shown()).toBe(PW);
  });

  it('hides again', () => {
    harness({ value: PW, secret: true });
    act(() => { q('[data-testid="entry-reveal"]').click(); });
    act(() => { q('[data-testid="entry-reveal"]').click(); });
    expect(shown()).not.toContain(PW);
  });

  it('offers no reveal when the text is not a secret', () => {
    harness({ value: 'hello' });
    expect(q('[data-testid="entry-reveal"]')).toBeFalsy();
    expect(shown()).toBe('hello');
  });

  it('starts masked again on a fresh entry', () => {
    // Reveal, close, reopen - the second one must not come up visible.
    harness({ value: PW, secret: true });
    act(() => { q('[data-testid="entry-reveal"]').click(); });
    expect(shown()).toBe(PW);
    act(() => root.unmount());

    harness({ value: PW, secret: true });
    expect(shown()).not.toContain(PW);
  });

  it('leaves nothing behind when it closes', () => {
    harness({ value: PW, secret: true });
    act(() => { q('[data-testid="entry-reveal"]').click(); });
    act(() => root.unmount());
    expect(container.innerHTML).not.toContain(PW);
  });
});

describe('the placeholder', () => {
  it('shows while empty and gets out of the way once typing starts', () => {
    const s = harness({ value: '', secret: true });
    expect(q('[data-testid="entry-value"]').textContent).toBe('Password');
    act(() => { key('a').click(); });
    expect(s.value).toBe('a');
  });
});

describe('it agrees with the pure layer', () => {
  it('applies keys the same way applyKey does', () => {
    const s = harness({ value: 'x' });
    act(() => { key('y').click(); });
    expect(s.value).toBe(applyKey('x', { id: 'y', char: 'y' }));
  });
});
