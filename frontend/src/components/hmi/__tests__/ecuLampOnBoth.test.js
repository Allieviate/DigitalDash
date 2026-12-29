/**
 * The ECU link lamp, and the word under it, on both clusters.
 *
 * The owner, looking at the Default Layout's green LIVE tag in the
 * top corner: "should we switch it to what we have on the other
 * one?" Track carries ecu_link as a lamp in the warning row with
 * LIVE, SIM or STALE printed beneath it, which is the same fact in
 * the same place as every other telltale rather than a second
 * convention off in a corner.
 *
 * The bug found on the way is the one worth keeping: the label was
 * silent on BOTH clusters whenever the simulator was feeding the
 * dash, so simulated numbers sat on screen with nothing marking
 * them. Caught by rendering Track and looking for the label, not by
 * reading the code - the code looked right.
 */

import fs from 'fs';
import path from 'path';
import { ecuLinkLabel, ecuLinkState } from '../../../cluster/ecuLink';

const HERE = __dirname;
const DASH = () => fs.readFileSync(path.join(HERE, '..', 'Dashboard.jsx'), 'utf8');
const PANEL = () => fs.readFileSync(path.join(HERE, '..', 'WarningPanel.jsx'), 'utf8');
const CHROME = () => fs.readFileSync(
  path.join(HERE, '..', '..', '..', 'cluster', 'chrome.jsx'), 'utf8',
);

describe('the simulator names itself', () => {
  test('a source called simulation reads as SIM, with no mode at all', () => {
    /* The plain simulation source reports { name: 'simulation' }
       and nothing else; only LatchingCanSource carries a mode. The
       label read mode alone, fell to its default and said nothing,
       which is how the dash came to show simulated numbers unmarked
       on both clusters. */
    expect(ecuLinkLabel({ source: { name: 'simulation' } }))
      .toEqual({ text: 'SIM', tone: 'sim' });
  });

  test('and still does when the mode is the thing that says so', () => {
    expect(ecuLinkLabel({ source: { mode: 'simulation' } }))
      .toEqual({ text: 'SIM', tone: 'sim' });
  });

  test('a source it cannot name still says nothing', () => {
    /* The rule is not loosened. Printing LIVE beside numbers whose
       origin cannot be named is the lie this lamp exists to
       prevent; naming the simulator is not a guess. */
    expect(ecuLinkLabel({ source: { name: 'something_else' } })).toBeNull();
    expect(ecuLinkLabel({ source: {} })).toBeNull();
    expect(ecuLinkLabel({})).toBeNull();
    expect(ecuLinkLabel(null)).toBeNull();
  });

  test('live and stale are unchanged', () => {
    expect(ecuLinkLabel({ source: { mode: 'live' } })).toEqual({ text: 'LIVE', tone: 'live' });
    expect(ecuLinkLabel({ source: { mode: 'stale' } })).toEqual({ text: 'STALE', tone: 'warn' });
  });

  test('the lamp and the word still disagree about nothing', () => {
    /* ecuLinkState decides whether the lamp is lit and
       ecuLinkLabel what is printed. Both are fed the same status,
       so they cannot say different things about one source. */
    const sim = { source: { name: 'simulation' } };
    expect(ecuLinkState(sim)).toBe('sim');
    expect(ecuLinkLabel(sim).text).toBe('SIM');
  });
});

describe('the Default Layout says it the way Track does', () => {
  test('the lamp is in the warning row', () => {
    expect(DASH()).toMatch(/'ecu_link',/);
  });

  test('and in this cluster\'s own lamp catalogue', () => {
    expect(PANEL()).toMatch(/ecu_link: \{/);
  });

  test('the green corner tag is gone', () => {
    const src = DASH();
    expect(src).not.toMatch(/\{isConnected \? 'LIVE' : 'OFFLINE'\}/);
    expect(src).not.toMatch(/ep\('status', 'Status'\)/);
  });

  test('both the lamp and the word come from the shared helpers', () => {
    /* Not a local reading of sourceStatus. One opinion about what
       the link is doing. */
    const src = DASH();
    expect(src).toMatch(/ecuLinkState\(sourceStatus\) !== 'off'/);
    expect(src).toMatch(/ecuLinkLabel\(sourceStatus\)/);
    expect(src).toMatch(/from '\.\.\/\.\.\/cluster\/ecuLink'/);
  });

  test('the colours come from Track\'s palette, not a second copy', () => {
    expect(CHROME()).toMatch(/export const TONE_COLOR = \{/);
    expect(DASH()).toMatch(/TONE_COLOR\[ecuLabel\.tone\]/);
    expect(DASH()).not.toMatch(/const TONE_COLOR\s*=/);
  });

  test('the word is only drawn when there is one', () => {
    /* ecuLinkLabel returns null for "say nothing", and nothing is
       what should then appear. */
    expect(DASH()).toMatch(/\{ecuLabel && \(/);
  });
});
