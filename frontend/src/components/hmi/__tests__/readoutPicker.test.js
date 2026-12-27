/*
 * The readout picker.
 *
 * Two things here are easy to get wrong and invisible when they are.
 *
 * The first is that the picker's grid must be the cluster's grid. If
 * this screen laid four readouts out as a row of three and a lone one
 * while the dash drew two and two, slot 4 would mean different things
 * in the two places and the user would be editing by guesswork.
 *
 * The second is the selection surviving a lower count. Dropping from
 * nine to two with slot 7 selected leaves the channel list editing a
 * slot that is no longer drawn - every tap landing somewhere the user
 * cannot see.
 */

import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';

import ReadoutPicker, { assignSlot } from '../ReadoutPicker';
import {
  gridRows, readoutSlots, READOUT_MAX, READOUT_MIN, READOUT_CATALOGUE,
} from '../../../cluster/readouts';

let container;

beforeAll(() => { global.IS_REACT_ACT_ENVIRONMENT = true; });

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
});

afterEach(() => { container.remove(); container = null; });

function mount(props = {}) {
  const calls = { count: [], slots: [] };
  const root = createRoot(container);
  const render = (p) => act(() => {
    root.render(
      <ReadoutPicker
        count={6}
        slots={readoutSlots([], 6)}
        onCount={(v) => calls.count.push(v)}
        onSlots={(v) => calls.slots.push(v)}
        {...props}
        {...p}
      />
    );
  });
  render({});
  return { calls, render, unmount: () => act(() => root.unmount()) };
}

const tap = (testId) => act(() => {
  container.querySelector(`[data-testid="${testId}"]`)
    .dispatchEvent(new MouseEvent('click', { bubbles: true }));
});

const slots = () => [...container.querySelectorAll('[data-testid^="readout-slot-"]')];

describe('assignSlot', () => {
  it('drops a channel into an empty-ish slot', () => {
    expect(assignSlot(['a', 'b', 'c'], 1, 'z')).toEqual(['a', 'z', 'c']);
  });

  /* Two slots showing coolant temperature is never what anyone meant,
   * and refusing the tap silently would be worse than the obvious
   * thing. */
  it('swaps rather than duplicating when the channel is already placed', () => {
    expect(assignSlot(['a', 'b', 'c'], 0, 'c')).toEqual(['c', 'b', 'a']);
  });

  it('does nothing when the channel is already in that slot', () => {
    expect(assignSlot(['a', 'b', 'c'], 2, 'c')).toEqual(['a', 'b', 'c']);
  });

  it('never returns duplicates', () => {
    const out = assignSlot(['a', 'b', 'c', 'd'], 3, 'a');
    expect(new Set(out).size).toBe(out.length);
  });

  it('does not mutate what it was given', () => {
    const before = ['a', 'b', 'c'];
    assignSlot(before, 0, 'c');
    expect(before).toEqual(['a', 'b', 'c']);
  });
});

describe('the grid it draws', () => {
  it('draws one slot per readout', () => {
    for (let n = READOUT_MIN; n <= READOUT_MAX; n += 1) {
      const { unmount } = mount({ count: n, slots: readoutSlots([], n) });
      expect(slots().length).toBe(n);
      unmount();
    }
  });

  /* The guard that keeps the two screens honest with each other. */
  it('splits its rows exactly as the cluster does', () => {
    for (let n = READOUT_MIN; n <= READOUT_MAX; n += 1) {
      const { unmount } = mount({ count: n, slots: readoutSlots([], n) });
      const perRow = slots().reduce((acc, el) => {
        const row = el.parentElement;
        acc.set(row, (acc.get(row) || 0) + 1);
        return acc;
      }, new Map());
      expect([...perRow.values()]).toEqual(gridRows(n));
      unmount();
    }
  });

  it('shows each slot its channel badge', () => {
    const { unmount } = mount({ count: 3, slots: ['boost', 'volts', 'rpm'] });
    const badges = slots().map((el) => el.textContent);
    expect(badges[0]).toContain('BOOST');
    expect(badges[1]).toContain('VOLTS');
    expect(badges[2]).toContain('RPM');
    unmount();
  });

  it('offers every channel in the catalogue', () => {
    const { unmount } = mount();
    for (const r of READOUT_CATALOGUE) {
      expect(container.querySelector(`[data-testid="readout-channel-${r.id}"]`))
        .not.toBeNull();
    }
    unmount();
  });
});

describe('choosing', () => {
  it('starts on the first slot', () => {
    const { unmount } = mount();
    expect(slots()[0].getAttribute('aria-pressed')).toBe('true');
    unmount();
  });

  it('moves the selection when a slot is tapped', () => {
    const { unmount } = mount();
    tap('readout-slot-3');
    expect(slots()[3].getAttribute('aria-pressed')).toBe('true');
    expect(slots()[0].getAttribute('aria-pressed')).toBe('false');
    unmount();
  });

  it('puts the tapped channel in the selected slot', () => {
    const { calls, unmount } = mount({ count: 3, slots: ['ect', 'iat', 'oilt'] });
    tap('readout-slot-1');
    tap('readout-channel-boost');
    expect(calls.slots.at(-1)).toEqual(['ect', 'boost', 'oilt']);
    unmount();
  });

  it('swaps when the tapped channel is in another slot', () => {
    const { calls, unmount } = mount({ count: 3, slots: ['ect', 'iat', 'oilt'] });
    tap('readout-slot-0');
    tap('readout-channel-oilt');
    expect(calls.slots.at(-1)).toEqual(['oilt', 'iat', 'ect']);
    unmount();
  });

  it('marks the channel sitting in the selected slot', () => {
    const { unmount } = mount({ count: 3, slots: ['ect', 'iat', 'oilt'] });
    tap('readout-slot-2');
    const el = container.querySelector('[data-testid="readout-channel-oilt"]');
    expect(el.getAttribute('aria-pressed')).toBe('true');
    unmount();
  });
});

describe('changing how many', () => {
  /* The selection must not be left pointing past the end. Every tap
   * on the channel list would land on a slot that is not drawn, and
   * nothing on screen would say why the grid was not changing. */
  it('pulls the selection back when the count drops below it', () => {
    const { render, unmount } = mount({ count: 9, slots: readoutSlots([], 9) });
    tap('readout-slot-7');
    expect(slots()[7].getAttribute('aria-pressed')).toBe('true');

    render({ count: 2, slots: readoutSlots([], 2) });
    expect(slots().length).toBe(2);
    expect(slots()[1].getAttribute('aria-pressed')).toBe('true');
    unmount();
  });

  it('still edits the right slot after the count drops', () => {
    const { calls, render, unmount } = mount({ count: 9, slots: readoutSlots([], 9) });
    tap('readout-slot-8');
    render({ count: 2, slots: ['ect', 'iat'] });
    tap('readout-channel-boost');
    expect(calls.slots.at(-1)).toEqual(['ect', 'boost']);
    unmount();
  });
});
