/*
 * The settings cog must be clickable.
 *
 * Diagnostic for a report that the cog stopped responding on the
 * panel. Asserts existence, that a click reaches the handler, and
 * reports the ancestor chain so a filtered or pointer-events-blocking
 * ancestor shows up by name rather than by guesswork.
 */

import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';

import Hybrid from '../layouts/Hybrid';
import { SettingsProvider } from '../../contexts/SettingsContext';
import { VehicleDataProvider } from '../../contexts/VehicleDataContext';

class SilentSocket {
  constructor() { this.readyState = 0; }
  send() {}
  close() {}
  addEventListener() {}
  removeEventListener() {}
}

let container;
let originalWebSocket;
let originalFetch;
let originalRaf;

beforeAll(() => {
  originalWebSocket = global.WebSocket;
  originalFetch = global.fetch;
  originalRaf = global.requestAnimationFrame;
  global.WebSocket = SilentSocket;
  global.fetch = () => Promise.reject(new Error('offline in tests'));
  global.requestAnimationFrame = () => 0;
  global.cancelAnimationFrame = () => {};
  global.IS_REACT_ACT_ENVIRONMENT = true;
});

afterAll(() => {
  global.WebSocket = originalWebSocket;
  global.fetch = originalFetch;
  global.requestAnimationFrame = originalRaf;
});

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
});

afterEach(() => {
  container.remove();
  container = null;
  localStorage.clear();
});

function mount(ui) {
  const root = createRoot(container);
  act(() => { root.render(ui); });
  return () => act(() => { root.unmount(); });
}

const withProviders = (child) => (
  <SettingsProvider>
    <VehicleDataProvider>
      {child}
    </VehicleDataProvider>
  </SettingsProvider>
);

/* Walk from the cog up to the svg root, reporting anything that would
 * affect hit testing. */
function ancestorReport(el) {
  const out = [];
  let node = el;
  while (node && node.tagName !== 'BODY') {
    const style = node.getAttribute && node.getAttribute('style');
    const pe = node.getAttribute && node.getAttribute('pointer-events');
    out.push({
      tag: node.tagName,
      testid: node.getAttribute && node.getAttribute('data-testid'),
      style: style || null,
      pointerEvents: pe || null,
    });
    node = node.parentNode;
  }
  return out;
}

describe('the settings cog', () => {
  it('exists and a click reaches the handler', () => {
    const onOpenSettings = jest.fn();
    const unmount = mount(withProviders(
      <Hybrid onOpenSettings={onOpenSettings} />
    ));

    const cog = container.querySelector('[data-testid="settings-cog"]');
    expect(cog).not.toBeNull();

    // eslint-disable-next-line no-console
    console.log('COG ANCESTORS:', JSON.stringify(ancestorReport(cog), null, 1));

    act(() => {
      cog.dispatchEvent(new MouseEvent('click', {
        bubbles: true, cancelable: true,
      }));
    });

    expect(onOpenSettings).toHaveBeenCalledTimes(1);
    unmount();
  });

  it('is clickable at a dimmed brightness too', () => {
    localStorage.setItem('fran.dashboard.settings.v2', JSON.stringify({
      version: 2, brightness: 40,
    }));
    const onOpenSettings = jest.fn();
    const unmount = mount(withProviders(
      <Hybrid onOpenSettings={onOpenSettings} />
    ));

    const cog = container.querySelector('[data-testid="settings-cog"]');
    expect(cog).not.toBeNull();

    // eslint-disable-next-line no-console
    console.log('COG ANCESTORS (dimmed):',
      JSON.stringify(ancestorReport(cog), null, 1));

    act(() => {
      cog.dispatchEvent(new MouseEvent('click', {
        bubbles: true, cancelable: true,
      }));
    });

    expect(onOpenSettings).toHaveBeenCalledTimes(1);
    unmount();
  });

  /* The keyboard route exists because a dead digitizer in the car
   * would otherwise mean no way into settings at all. */
  it.each(['Enter', ' '])('opens on %p from the keyboard', (key) => {
    const onOpenSettings = jest.fn();
    const unmount = mount(withProviders(
      <Hybrid onOpenSettings={onOpenSettings} />
    ));

    const cog = container.querySelector('[data-testid="settings-cog"]');
    expect(cog.getAttribute('tabindex')).toBe('0');
    expect(cog.getAttribute('role')).toBe('button');

    act(() => {
      cog.dispatchEvent(new KeyboardEvent('keydown', {
        key, bubbles: true, cancelable: true,
      }));
    });

    expect(onOpenSettings).toHaveBeenCalledTimes(1);
    unmount();
  });

  it('ignores keys that are not Enter or Space', () => {
    const onOpenSettings = jest.fn();
    const unmount = mount(withProviders(
      <Hybrid onOpenSettings={onOpenSettings} />
    ));

    const cog = container.querySelector('[data-testid="settings-cog"]');
    for (const key of ['a', 'Tab', 'Escape', 'ArrowDown', 'Shift']) {
      act(() => {
        cog.dispatchEvent(new KeyboardEvent('keydown', {
          key, bubbles: true, cancelable: true,
        }));
      });
    }

    expect(onOpenSettings).not.toHaveBeenCalled();
    unmount();
  });

  it('does not throw when activated with no handler passed', () => {
    // Hybrid is mounted without onOpenSettings in several tests and
    // by ?cluster= with no prop; a bare onOpen() would throw here.
    const unmount = mount(withProviders(<Hybrid />));
    const cog = container.querySelector('[data-testid="settings-cog"]');

    expect(() => {
      act(() => {
        cog.dispatchEvent(new KeyboardEvent('keydown', {
          key: 'Enter', bubbles: true, cancelable: true,
        }));
      });
    }).not.toThrow();

    unmount();
  });
});
