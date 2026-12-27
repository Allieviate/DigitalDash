/**
 * The editable readout, and the one thing it must not do.
 *
 * Typing "9500" into a field bound to a slider that clamps at 7000
 * passes through "9" on the way. If each keystroke were pushed
 * upstream, the 9 would clamp to 7000 and then fight the next
 * character. So the draft is local and only commits on Enter or blur.
 *
 * Rendered rather than source-scanned, because the bug being guarded
 * against is about *when* onChange fires, which no amount of reading
 * the file proves.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import EditableSlider from '../EditableSlider';

const PROPS = {
  label: 'Scale', min: 7000, max: 12000, step: 500, unit: 'RPM',
};

function mount(extra = {}) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const calls = [];
  const root = createRoot(host);
  act(() => {
    root.render(
      <EditableSlider {...PROPS} value={8000} onChange={(v) => calls.push(v)} {...extra} />,
    );
  });
  return {
    host,
    calls,
    readout: () => host.querySelector('[data-testid="readout-Scale"]'),
    field: () => host.querySelector('[data-testid="edit-Scale"]'),
    slider: () => host.querySelector('[data-testid="slider-Scale"]'),
    cleanup: () => act(() => root.unmount()),
  };
}

/* React maps onBlur to the focusout event rather than blur, because
 * blur does not bubble and React delegates at the root. Dispatching
 * 'blur' here looked right and fired nothing - three tests failed on
 * it before the event name was checked rather than assumed. */
const type = (el, value) => {
  // Mirrors what React's onChange sees from a real keystroke.
  const setter = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype, 'value',
  ).set;
  setter.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
};

describe('the readout', () => {
  it('shows the value and its unit', () => {
    const h = mount();
    expect(h.readout().textContent).toBe('8000 RPM');
    h.cleanup();
  });

  it('becomes a field when clicked', () => {
    const h = mount();
    expect(h.field()).toBeNull();
    act(() => { h.readout().click(); });
    expect(h.field()).not.toBeNull();
    expect(h.field().value).toBe('8000');
    h.cleanup();
  });

  it('does not open when disabled', () => {
    const h = mount({ disabled: true });
    act(() => { h.readout().click(); });
    expect(h.field()).toBeNull();
    h.cleanup();
  });
});

describe('typing', () => {
  it('writes nothing upstream until committed', () => {
    /* The whole point. "9500" passes through 9, 95 and 950, every one
     * of which would clamp to the minimum if pushed through. */
    const h = mount();
    act(() => { h.readout().click(); });
    act(() => { type(h.field(), '9'); });
    act(() => { type(h.field(), '95'); });
    act(() => { type(h.field(), '950'); });
    act(() => { type(h.field(), '9500'); });
    expect(h.calls).toEqual([]);
    h.cleanup();
  });

  it('commits on Enter', () => {
    const h = mount();
    act(() => { h.readout().click(); });
    act(() => { type(h.field(), '9500'); });
    act(() => {
      h.field().dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
      );
    });
    expect(h.calls).toEqual([9500]);
    h.cleanup();
  });

  it('commits on blur', () => {
    const h = mount();
    act(() => { h.readout().click(); });
    act(() => { type(h.field(), '10000'); });
    act(() => { h.field().dispatchEvent(new FocusEvent('focusout', { bubbles: true })); });
    expect(h.calls).toEqual([10000]);
    h.cleanup();
  });

  it('abandons on Escape', () => {
    const h = mount();
    act(() => { h.readout().click(); });
    act(() => { type(h.field(), '11000'); });
    act(() => {
      h.field().dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
      );
    });
    expect(h.calls).toEqual([]);
    h.cleanup();
  });

  it('snaps an off-step value rather than refusing it', () => {
    // 8347 is exactly what someone types. Rounding beats rejecting.
    const h = mount();
    act(() => { h.readout().click(); });
    act(() => { type(h.field(), '8347'); });
    act(() => { h.field().dispatchEvent(new FocusEvent('focusout', { bubbles: true })); });
    expect(h.calls).toEqual([8500]);
    h.cleanup();
  });

  it('clamps beyond the ends', () => {
    for (const [typed, expected] of [['99000', 12000], ['10', 7000]]) {
      const h = mount();
      act(() => { h.readout().click(); });
      act(() => { type(h.field(), typed); });
      act(() => { h.field().dispatchEvent(new FocusEvent('focusout', { bubbles: true })); });
      expect(h.calls).toEqual([expected]);
      h.cleanup();
    }
  });

  it('reverts on empty or junk rather than writing a zero', () => {
    /* Clearing the field and clicking away must not set the tach scale
     * to 0. That is not a value anyone meant. */
    for (const typed of ['', '   ', 'abc']) {
      const h = mount();
      act(() => { h.readout().click(); });
      act(() => { type(h.field(), typed); });
      act(() => { h.field().dispatchEvent(new FocusEvent('focusout', { bubbles: true })); });
      expect(h.calls).toEqual([]);
      h.cleanup();
    }
  });
});

describe('the slider still works', () => {
  it('reports immediately when dragged', () => {
    // Dragging has no draft to hold: each position IS the value.
    const h = mount();
    act(() => { type(h.slider(), '9000'); });
    expect(h.calls).toEqual([9000]);
    h.cleanup();
  });

  it('is disabled along with the readout', () => {
    const h = mount({ disabled: true });
    expect(h.slider().disabled).toBe(true);
    h.cleanup();
  });
});
