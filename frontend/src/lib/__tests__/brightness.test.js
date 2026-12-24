/*
 * The cluster dim.
 *
 * The structural half of this - that the lamp band sits outside the
 * dimmed group - cannot be asserted here; it was verified by rendering
 * at 100% and 40% and measuring the lamp band in isolation, which came
 * back pixel-identical (ratio 1.0000) while everything else fell to
 * 0.415. These cover the parts that are computable.
 */

import { dimStyle } from '../brightness';

describe('dimStyle', () => {
  it('is absent at full brightness, not an identity filter', () => {
    // brightness(1) looks like a no-op and is not: it promotes the
    // element into its own compositing layer, costing a full-surface
    // GPU pass every frame for no visible change.
    expect(dimStyle(100)).toBeUndefined();
  });

  it('is absent above 100 too', () => {
    expect(dimStyle(140)).toBeUndefined();
  });

  it('dims below 100', () => {
    expect(dimStyle(40)).toEqual({ filter: 'brightness(0.4)' });
  });

  it.each([[undefined], [null], [''], ['  '], [[]], [false], [NaN], ['bright'], [{}]])(
    'treats %p as full brightness rather than dark', (bad) => {
      // A setting that failed to load must not darken the instruments.
      // null, '', [] and false all pass Number() as 0, which is
      // finite and in range - so each would reach the clamp and dim
      // to 10%. Enumerating them missed []; the guard is a type check.
      expect(dimStyle(bad)).toBeUndefined();
    });

  it('never blacks the cluster out completely', () => {
    // A stored 0 would leave no way to see the control that did it.
    expect(dimStyle(0)).toEqual({ filter: 'brightness(0.1)' });
    expect(dimStyle(-50)).toEqual({ filter: 'brightness(0.1)' });
  });

  it('passes a string number through, since settings are stringly typed', () => {
    expect(dimStyle('40')).toEqual({ filter: 'brightness(0.4)' });
  });
});
