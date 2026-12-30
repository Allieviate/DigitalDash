/*
 * Edit layout moved off the dash and into the Cluster tab.
 *
 * The pencil sat in the dash's top-right corner, which cost two
 * things. It was one stray thumb away from edit mode on a
 * touchscreen in a car - which is how a 1.14 scale ended up saved on
 * the dials and rode through every update looking like a rendering
 * bug - and the telltale row above is padded to clear it, so it was
 * costing a lamp's worth of space as well.
 *
 * Entering happens from settings now. LEAVING still happens on the
 * dash, in EditModeLegend, which already carries Save, Reset and
 * Cancel: a mode you can enter but not obviously leave would be
 * worse than the stray tap this removes.
 */

import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';

import {
  requestEditLayout, onEditLayoutRequest, _resetEditLayoutListeners,
} from '../../../cluster/editLayoutRequest';
import { CLUSTERS, resolveCluster, DEFAULT_CLUSTER_ID } from '../../../cluster/registry';

beforeEach(() => _resetEditLayoutListeners());
afterEach(() => _resetEditLayoutListeners());

describe('the request reaches more than one listener', () => {
  /* Two things have to happen at once and they live in different
     components with no path between them: the panel closes and the
     cluster changes mode. */
  it('calls every subscriber', () => {
    const a = jest.fn();
    const b = jest.fn();
    onEditLayoutRequest(a);
    onEditLayoutRequest(b);
    requestEditLayout();
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
  });

  it('stops calling one that unsubscribed', () => {
    const a = jest.fn();
    const off = onEditLayoutRequest(a);
    off();
    requestEditLayout();
    expect(a).not.toHaveBeenCalled();
  });

  it('survives a listener removing itself mid-call', () => {
    const second = jest.fn();
    const off = onEditLayoutRequest(() => off());
    onEditLayoutRequest(second);
    expect(() => requestEditLayout()).not.toThrow();
    expect(second).toHaveBeenCalledTimes(1);
  });

  /* Everyone present when the request went out gets it, even if
     another listener unsubscribes them first.
     
     This is the assertion that makes the [...listeners] copy mean
     something. A break test that removed the copy passed the
     self-removal case above, because deleting the CURRENT entry
     during Set iteration is already safe in JS - the hazard is a
     listener removing a DIFFERENT one that has not run yet, which
     live iteration silently skips.
     
     It matters here because the two real listeners unmount each
     other: opening edit mode closes the settings panel. */
  it('calls a listener that another one unsubscribed mid-call', () => {
    const second = jest.fn();
    let offSecond;
    onEditLayoutRequest(() => offSecond());
    offSecond = onEditLayoutRequest(second);
    requestEditLayout();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('does nothing with nobody listening', () => {
    expect(() => requestEditLayout()).not.toThrow();
  });
});

describe('the dash no longer carries the pencil', () => {
  const fs = require('fs');
  const path = require('path');
  const strip = (s) => s
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
    .replace(/^\s*\/\/.*$/gm, '');
  const dash = strip(fs.readFileSync(
    path.join(__dirname, '..', 'Dashboard.jsx'), 'utf8'));

  it('left real code behind after stripping comments', () => {
    expect(dash).toContain('const Dashboard');
  });

  it('has no edit button in the corner', () => {
    expect(dash).not.toContain('edit-mode-btn');
  });

  it('does not import the pencil any more', () => {
    expect(dash).not.toMatch(/\bPencil\b/);
  });

  /* The way IN is gone; the way OUT must not be. */
  it('still renders the edit toolbar while editing', () => {
    expect(dash).toContain('EditModeLegend');
    expect(dash).toMatch(/onSave=\{saveAndExit\}/);
    expect(dash).toMatch(/onCancel=\{cancelEdit\}/);
    expect(dash).toMatch(/onReset=\{handleReset\}/);
  });

  it('listens for the request instead', () => {
    expect(dash).toMatch(/onEditLayoutRequest\(enterEditMode\)/);
  });
});

describe('the picker says each name once', () => {
  /* The owner counted the repeats: "it does say cluster twice...
     and then it shows what the clusters are below." */
  it('calls the classic cluster Default', () => {
    expect(CLUSTERS.find((c) => c.id === 'classic').name).toBe('Default');
  });

  it('carries no name still ending in Layout', () => {
    for (const c of CLUSTERS) expect(c.name).not.toMatch(/ Layout$/);
  });

  /* The Default Layout IS the Twin Ring - rebuilt into one over
     #197-#199, with the two names left drifting apart. */
  it('no longer offers Twin Ring as a separate cluster', () => {
    expect(CLUSTERS.map((c) => c.id)).not.toContain('twin_ring');
    expect(CLUSTERS.map((c) => c.name)).not.toContain('Twin Ring');
  });

  /* Which is only safe because a retired id still lands somewhere. */
  it('sends a dash that still has it saved to the default', () => {
    expect(resolveCluster('twin_ring').id).toBe(DEFAULT_CLUSTER_ID);
  });

  it('did not take the real clusters with it', () => {
    const ids = CLUSTERS.map((c) => c.id);
    for (const id of ['classic', 'hybrid', 'neoclassical']) {
      expect(ids).toContain(id);
    }
  });
});

describe('the buttons are in the Cluster tab', () => {
  const fs = require('fs');
  const path = require('path');
  const tab = fs.readFileSync(
    path.join(__dirname, '..', 'ClusterTab.jsx'), 'utf8');

  it('offers both', () => {
    expect(tab).toContain('cluster-edit-layout');
    expect(tab).toContain('cluster-reset-layout');
  });

  /* Both end with the dash in a state where everything moves, which
     is not a thing to start at speed - the same reason the layout
     list itself is locked. */
  it('locks both while the car is moving', () => {
    const edit = tab.slice(tab.indexOf('cluster-edit-layout') - 400,
                           tab.indexOf('cluster-edit-layout'));
    const reset = tab.slice(tab.indexOf('cluster-reset-layout') - 400,
                            tab.indexOf('cluster-reset-layout'));
    expect(edit).toMatch(/disabled=\{locked\}/);
    expect(reset).toMatch(/disabled=\{locked\}/);
  });

  it('heads the list Layouts rather than Cluster again', () => {
    expect(tab).toContain('>Layouts<');
    expect(tab).not.toMatch(/>Cluster</);
  });
});
