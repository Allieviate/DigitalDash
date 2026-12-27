/**
 * The VTEC lit colour is the owner's choice. Three things have to hold.
 *
 * 1. What is stored is a NAME, never a hex. A hex in localStorage is a
 *    copy of a palette value that stops tracking it the moment the
 *    palette moves - the duplicated-constant problem that has already
 *    cost this project the coolant warn point and the low-fuel
 *    thresholds.
 * 2. Only the LIT state is configurable. Unlit matches every other
 *    telltale, which is what the owner asked for and is also what
 *    stops a "customised" dash from having a telltale that reads
 *    differently when it is dark.
 * 3. An unknown stored value falls back rather than drawing nothing.
 */
import fs from 'fs';
import path from 'path';
import { VTEC_COLORS, VTEC_COLOR_DEFAULT, vtecLitColor, COLORS } from '../theme';
import { clusterById } from '../registry';

const SRC = path.join(__dirname, '..', '..');
const HYBRID = fs.readFileSync(
  path.join(SRC, 'cluster', 'layouts', 'Hybrid.jsx'), 'utf8',
);
const TAB = fs.readFileSync(
  path.join(SRC, 'components', 'hmi', 'SettingsTab.jsx'), 'utf8',
);

describe('the palette', () => {
  it('offers exactly green and red', () => {
    // The owner narrowed it to these two. Amber is this project's
    // caution colour and an engaged cam is not a caution.
    expect(Object.keys(VTEC_COLORS).sort()).toEqual(['green', 'red']);
  });

  it('defaults to green', () => {
    expect(VTEC_COLOR_DEFAULT).toBe('green');
    expect(vtecLitColor(undefined)).toBe(COLORS.green);
  });

  it('resolves a stored name to the live palette value', () => {
    expect(vtecLitColor('green')).toBe(COLORS.green);
    expect(vtecLitColor('red')).toBe(COLORS.red);
  });

  it('references the palette rather than copying it', () => {
    /* The assertion above cannot catch this on its own, and that was
     * found by breaking it: replacing COLORS.green with the literal
     * '#36d07a' left every test passing, because the two strings are
     * equal. Equality is exactly what a copied constant preserves on
     * the day it is copied - and the drift starts the day after.
     *
     * So this reads the source instead. A hex inside the VTEC_COLORS
     * block is a second definition of a palette colour, which is the
     * failure mode behind the coolant warn point and the low-fuel
     * thresholds both. */
    const theme = fs.readFileSync(path.join(SRC, 'cluster', 'theme.js'), 'utf8');
    const block = theme.match(/export const VTEC_COLORS = \{[\s\S]*?\};/);
    expect(block).not.toBeNull();
    expect(block[0]).not.toMatch(/#[0-9a-fA-F]{3,8}/);
    expect(block[0]).toMatch(/COLORS\./);
  });

  it('falls back rather than returning nothing', () => {
    // A name from an older build, or junk. Returning undefined would
    // draw an unpainted element, which is invisible on black.
    for (const bad of ['purple', '', null, 0, '#36d07a']) {
      expect(vtecLitColor(bad)).toBe(COLORS.green);
    }
  });
});

describe('what the cluster does with it', () => {
  it('uses the chosen colour only when lit', () => {
    expect(HYBRID).toMatch(/vtecState === 'on' \? vtecLit : COLORS\.lampOff/);
  });

  it('leaves the unlit colour alone and unconfigurable', () => {
    // COLORS.lampOff, the same dark slot as every other telltale.
    expect(HYBRID).toMatch(/COLORS\.lampOff/);
    expect(HYBRID).not.toMatch(/vtec_color.*lampOff|lampOff.*vtec_color/);
  });

  it('reads the setting by name', () => {
    expect(HYBRID).toMatch(/vtecLitColor\(useSettingsSelector\(\(s\) => s\.vtec_color\)\)/);
  });

  it('stores no hex in the cluster', () => {
    // The indicator must not carry its own copy of a colour.
    const block = HYBRID.match(/data-testid="vtec-indicator"[\s\S]{0,200}/);
    expect(block).not.toBeNull();
    expect(block[0]).not.toMatch(/#[0-9a-fA-F]{6}/);
  });
});

describe('the control', () => {
  it('offers a swatch per colour', () => {
    expect(TAB).toMatch(/data-testid=\{`vtec-color-\$\{name\}`\}/);
    expect(TAB).toMatch(/Object\.entries\(VTEC_COLORS\)/);
  });

  it('names each swatch for anyone who cannot tell them apart', () => {
    expect(TAB).toMatch(/aria-label=\{name\}/);
    expect(TAB).toMatch(/aria-pressed=\{chosen\}/);
  });

  it('greys rather than hides when the cluster has no VTEC', () => {
    // The owner's standing rule: keep the control visible, grey it,
    // state the reason.
    expect(TAB).toMatch(/disabled=\{!vtecApplies\}/);
    expect(TAB).toMatch(/opacity: vtecApplies \? 1 : 0\.3/);
    expect(TAB).toMatch(/No VTEC indicator on/);
  });

  it('asks the registry rather than comparing an id', () => {
    // An id comparison in a settings screen is how a control ends up
    // pointing at a cluster that no longer has the thing it configures.
    expect(TAB).toMatch(/activeCluster\.vtecIndicator/);
    expect(TAB).not.toMatch(/cluster_id\s*===\s*'hybrid'/);
  });
});

describe('which clusters declare a VTEC indicator', () => {
  it('the Track cluster does', () => {
    expect(clusterById('hybrid').vtecIndicator).toBe(true);
  });

  it('the Default Layout does not', () => {
    // It derives VTEC from rpm and does not read this setting. When
    // that is fixed, this is the line that says so.
    expect(clusterById('classic').vtecIndicator).toBeFalsy();
  });
});
