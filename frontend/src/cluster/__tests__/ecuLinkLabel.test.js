/*
 * The ECU link label: what it says, and where it sits.
 *
 * The placement half of this exists because of a real collision. The
 * label used to be the word SIM anchored at x=1790 - immediately right
 * of its own lamp slot, which ends at 1772, and directly on top of the
 * Android Auto button, whose mark spans roughly 1784 to 1824 and whose
 * touch box spans 1772 to 1836. They overlapped by about forty pixels.
 *
 * It survived because reaching it needs two conditions at once:
 * simulated ECU data AND Android Auto holding the screen. That pair
 * happens on a bench and never while driving, so the one person who
 * would see it was the one person not looking for layout bugs.
 *
 * The property pinned below is not "the label is at x=1740". It is
 * that the label occupies a row of its own, below both the lamp slot
 * and the panel buttons' touch boxes - because a separation on y holds
 * however the band is rearranged on x.
 */

import { LAMP_BAND, lampSlotX, ecuLabelAnchor } from '../geometry';
import { LAMP_CATALOGUE, PANEL_HIT } from '../chrome';
import { ecuLinkLabel, ecuLinkState } from '../ecuLink';

const status = (mode) => ({ source: { mode }, fresh: true });

/* The band y the hybrid cluster actually passes. */
const BAND_Y = 34;

/* Where the panel controls sit, from their own defaults in chrome.jsx
 * with the y the hybrid overrides them to. */
const PANEL_CY = 34;

describe('ecuLinkLabel', () => {
  it('names a live link', () => {
    expect(ecuLinkLabel(status('live'))).toEqual({ text: 'LIVE', tone: 'live' });
  });

  it('names simulated data', () => {
    expect(ecuLinkLabel(status('simulation'))).toEqual({ text: 'SIM', tone: 'sim' });
  });

  it('names a stale link rather than calling it live', () => {
    // The whole point. A latched link that went quiet leaves real
    // numbers frozen on screen; saying LIVE there is the lie the
    // label exists to prevent.
    expect(ecuLinkLabel(status('stale'))).toEqual({ text: 'STALE', tone: 'warn' });
  });

  it('says nothing when there is no status or no source', () => {
    expect(ecuLinkLabel(null)).toBeNull();
    expect(ecuLinkLabel(undefined)).toBeNull();
    expect(ecuLinkLabel({})).toBeNull();
    expect(ecuLinkLabel({ fresh: true })).toBeNull();
  });

  it('says nothing for a mode it does not recognise', () => {
    // Deliberately unlike ecuLinkState, which treats anything
    // unrecognised as healthy so the telltale does not cry wolf.
    // A label cannot do that: printing LIVE beside numbers whose
    // origin we cannot name is exactly the claim we must not make.
    expect(ecuLinkLabel(status('replay'))).toBeNull();
    expect(ecuLinkLabel(status(undefined))).toBeNull();
    expect(ecuLinkState(status('replay'))).toBe('off');
  });

  it('reads the mode from source.mode, not the top level', () => {
    // The shape the old code assumed. It must not produce a label.
    expect(ecuLinkLabel({ mode: 'live' })).toBeNull();
    expect(ecuLinkLabel({ mode: 'simulation' })).toBeNull();
  });
});

describe('where the ECU link label sits', () => {
  const ecuIdx = LAMP_CATALOGUE.slice(4).findIndex((l) => l.id === 'ecu_link');

  it('is a lamp in the right-hand half of the band', () => {
    expect(ecuIdx).toBeGreaterThanOrEqual(0);
  });

  it('is centred under its own lamp, not beside it', () => {
    const anchor = ecuLabelAnchor(BAND_Y, ecuIdx);
    expect(anchor.x).toBe(lampSlotX('right', ecuIdx));
  });

  it('sits below the lamp slot', () => {
    const anchor = ecuLabelAnchor(BAND_Y, ecuIdx);
    const slotBottom = BAND_Y + LAMP_BAND.slotH / 2;
    expect(anchor.y).toBeGreaterThan(slotBottom);
  });

  it('clears the panel buttons entirely on y', () => {
    // This is the regression guard. The Android Auto button and the
    // settings cog both hang off PANEL_CY with a PANEL_HIT box; the
    // label must start below the bottom of that box, so no x overlap
    // can matter however the band is laid out.
    const anchor = ecuLabelAnchor(BAND_Y, ecuIdx);
    const panelBottom = PANEL_CY + PANEL_HIT / 2;
    expect(anchor.y).toBeGreaterThan(panelBottom);
  });

  it('no longer lands on the Android Auto mark', () => {
    // The exact failure: the old anchor at 1790 fell inside the
    // Android Auto touch box, which spans 1804 +/- PANEL_HIT/2.
    const OLD_ANCHOR_X = 1790;
    const AA_CX = 1804;
    const aaLeft = AA_CX - PANEL_HIT / 2;
    const aaRight = AA_CX + PANEL_HIT / 2;

    expect(OLD_ANCHOR_X).toBeGreaterThanOrEqual(aaLeft);
    expect(OLD_ANCHOR_X).toBeLessThanOrEqual(aaRight);

    const anchor = ecuLabelAnchor(BAND_Y, ecuIdx);
    expect(anchor.x).toBeLessThan(aaLeft);
  });
});
