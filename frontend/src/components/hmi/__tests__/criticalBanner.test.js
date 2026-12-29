/*
 * The critical warning banner renders when there IS a warning.
 *
 * It had no tests. That is not an oversight about coverage, it is the
 * specific hole that let a missing import ship: the banner's first
 * line is `if (!criticalWarnings.hasWarning) return null`, so any
 * test that mounted it without a warning exercised the early return
 * and nothing else. The component was only broken on the path nobody
 * had ever rendered.
 *
 * So every test here gives it a warning. The one that matters is the
 * first: it does not assert any particular markup, it asserts that
 * rendering does not throw.
 */

import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';

import { CriticalWarningBanner } from '../CriticalWarningBanner';
import * as VehicleData from '../../../contexts/VehicleDataContext';

jest.mock('../../../contexts/VehicleDataContext', () => ({
  ...jest.requireActual('../../../contexts/VehicleDataContext'),
  useVehicleData: jest.fn(),
}));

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

const draw = (warnings) => {
  VehicleData.useVehicleData.mockReturnValue({
    criticalWarnings: { hasWarning: warnings.length > 0, warnings },
  });
  root = createRoot(container);
  act(() => root.render(<CriticalWarningBanner />));
};

describe('CriticalWarningBanner', () => {
  it('renders without throwing when a warning is up', () => {
    expect(() => draw(['LOW OIL PRESSURE'])).not.toThrow();
    expect(container.querySelector('[data-testid="critical-warning-banner"]'))
      .not.toBeNull();
  });

  it('prints the warning it was given', () => {
    draw(['CHECK ENGINE']);
    expect(container.textContent).toContain('CHECK ENGINE');
  });

  it('shows the first warning when several are up', () => {
    draw(['LOW OIL PRESSURE', 'ENGINE OVERHEAT']);
    expect(container.textContent).toContain('LOW OIL PRESSURE');
  });

  /* The icons are the part that was undefined. An element count
     rather than a class check: what matters is that two glyphs
     reached the DOM, not what lucide chose to call them. */
  it('draws its two icons', () => {
    draw(['ENGINE OVERHEAT']);
    const banner = container.querySelector('[data-testid="critical-warning-banner"]');
    expect(banner.querySelectorAll('svg').length).toBe(2);
  });

  it('draws nothing when no warning is up', () => {
    draw([]);
    expect(container.querySelector('[data-testid="critical-warning-banner"]'))
      .toBeNull();
  });
});
