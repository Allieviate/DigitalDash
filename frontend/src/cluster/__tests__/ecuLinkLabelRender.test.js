/*
 * The label actually reaches the screen.
 *
 * ecuLinkLabel.test.js pins the words and the geometry as pure
 * functions. Neither proves the band renders them: a layout can
 * compute a correct position and then draw nothing, which is exactly
 * how the old SIM text failed - it rendered on `ecu_link === 'sim'`,
 * a value its own state function could never return, so the amber
 * text had never once appeared on the panel.
 *
 * So this mounts the band for each mode and reads the element.
 */

import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';

import { LampBand } from '../chrome';
import { SettingsProvider } from '../../contexts/SettingsContext';
import { useSourceStatus } from '../../contexts/VehicleDataContext';
import { ecuLabelAnchor } from '../geometry';
import { LAMP_CATALOGUE } from '../chrome';

jest.mock('../../contexts/VehicleDataContext', () => ({
  ...jest.requireActual('../../contexts/VehicleDataContext'),
  useSourceStatus: jest.fn(),
}));

const BAND_Y = 34;
const ecuIdx = LAMP_CATALOGUE.slice(4).findIndex((l) => l.id === 'ecu_link');

let container;

beforeAll(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
});

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  useSourceStatus.mockReset();
});

afterEach(() => {
  container.remove();
  container = null;
});

function mountBand(states = {}) {
  const root = createRoot(container);
  act(() => {
    root.render(
      <SettingsProvider>
        <svg>
          <LampBand y={BAND_Y} states={states} />
        </svg>
      </SettingsProvider>
    );
  });
  return () => act(() => { root.unmount(); });
}

const label = () => container.querySelector('[data-testid="ecu-link-label"]');

describe('the ECU link label on screen', () => {
  it.each([
    ['live', 'LIVE'],
    ['simulation', 'SIM'],
    ['stale', 'STALE'],
  ])('renders %p as %p', (mode, text) => {
    useSourceStatus.mockReturnValue({ source: { mode }, fresh: true });
    const unmount = mountBand();

    const el = label();
    expect(el).not.toBeNull();
    expect(el.textContent).toBe(text);

    unmount();
  });

  it('draws nothing when there is no source status', () => {
    useSourceStatus.mockReturnValue(null);
    const unmount = mountBand();
    expect(label()).toBeNull();
    unmount();
  });

  it('draws nothing for an unrecognised mode', () => {
    useSourceStatus.mockReturnValue({ source: { mode: 'replay' } });
    const unmount = mountBand();
    expect(label()).toBeNull();
    unmount();
  });

  it('places the element where the geometry says', () => {
    useSourceStatus.mockReturnValue({ source: { mode: 'simulation' } });
    const unmount = mountBand();

    const el = label();
    const anchor = ecuLabelAnchor(BAND_Y, ecuIdx);
    expect(Number(el.getAttribute('x'))).toBe(anchor.x);
    expect(Number(el.getAttribute('y'))).toBe(anchor.y);
    // Centred, so the drawn text spreads either side of the lamp
    // rather than running rightwards into the panel buttons.
    expect(el.getAttribute('text-anchor')).toBe('middle');

    unmount();
  });

  it('colours a live link differently from a simulated one', () => {
    useSourceStatus.mockReturnValue({ source: { mode: 'live' } });
    let unmount = mountBand();
    const liveFill = label().getAttribute('fill');
    unmount();

    useSourceStatus.mockReturnValue({ source: { mode: 'simulation' } });
    unmount = mountBand();
    const simFill = label().getAttribute('fill');
    unmount();

    expect(liveFill).not.toBe(simFill);
  });
});
