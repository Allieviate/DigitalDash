/*
 * The ECU-link telltale.
 *
 * It read `status.mode`, but status is the whole /api/source-status
 * payload and the mode lives at `status.source.mode`. Every branch
 * fell through to 'off' - drawn dark, which means healthy - so the
 * lamp was dark while the simulator drove the gauges, and dark again
 * when a latched CAN bus went quiet.
 *
 * That matters most alongside the freshness bug fixed in the same
 * change: a connector shaken loose at speed froze every gauge AND
 * left the one lamp that would have said so unlit.
 */

import { ecuLinkState } from '../useLampStates';

const status = (mode) => ({
  source: { name: 'hondata_can_or_sim', mode },
  fresh: true,
  age_seconds: 0.01,
  sequence: 12,
});

describe('ecuLinkState', () => {
  it('shows SIM while the simulator is driving', () => {
    // LampBand renders its amber SIM text on exactly this value, so
    // before the fix that text could never appear.
    expect(ecuLinkState(status('simulation'))).toBe('sim');
  });

  it('lights when a latched bus has gone quiet', () => {
    expect(ecuLinkState(status('stale'))).toBe('on');
  });

  it('is dark when the link is live', () => {
    expect(ecuLinkState(status('live'))).toBe('off');
  });

  it('lights when nothing has been heard yet', () => {
    expect(ecuLinkState(null)).toBe('on');
    expect(ecuLinkState(undefined)).toBe('on');
  });

  it('reads source.mode, not status.mode', () => {
    // THE guard. A payload with the mode at the top level - the shape
    // the old code assumed - must not be mistaken for a live link.
    expect(ecuLinkState({ mode: 'simulation' })).not.toBe('off');
    expect(ecuLinkState({ mode: 'stale' })).not.toBe('off');
  });

  it('a payload with no source reads as unknown, not healthy', () => {
    // Dark means healthy on this lamp. Claiming healthy from a
    // payload that never said what is feeding the dash is the same
    // mistake as a gauge reading a default.
    expect(ecuLinkState({ fresh: true })).toBe('on');
  });
});
