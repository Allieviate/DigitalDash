import {
  CLUSTERS,
  DEFAULT_CLUSTER_ID,
  clusterById,
  resolveCluster,
  selectableClusters,
} from '../registry';

describe('cluster registry', () => {
  test('ids are unique', () => {
    const ids = CLUSTERS.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  test('every built cluster has a component to render', () => {
    // Guards the easy mistake: adding an entry, marking it built, and
    // forgetting the import. That would hand App.js a null component.
    for (const cluster of CLUSTERS.filter((c) => c.built)) {
      expect(cluster.component).toBeTruthy();
    }
  });

  test('the default cluster is itself built', () => {
    // resolveCluster falls back to the default. If the default were
    // unbuilt the fallback would return a null component, and the
    // failure would land on a screen in a car rather than here.
    const fallback = clusterById(DEFAULT_CLUSTER_ID);
    expect(fallback).toBeTruthy();
    expect(fallback.built).toBe(true);
    expect(fallback.component).toBeTruthy();
  });

  test('every cluster has a name and a blurb for the picker', () => {
    for (const cluster of CLUSTERS) {
      expect(cluster.name).toBeTruthy();
      expect(cluster.blurb).toBeTruthy();
    }
  });
});

describe('resolveCluster', () => {
  test('returns the one asked for when it is real', () => {
    expect(resolveCluster('hybrid').id).toBe('hybrid');
    expect(resolveCluster('classic').id).toBe('classic');
  });

  test('falls back rather than throwing on an unknown id', () => {
    // A saved setting outlives the build that wrote it, and URLs get
    // kept. Neither should leave a car looking at a blank screen.
    expect(resolveCluster('does_not_exist').id).toBe(DEFAULT_CLUSTER_ID);
    expect(resolveCluster('').id).toBe(DEFAULT_CLUSTER_ID);
    expect(resolveCluster(undefined).id).toBe(DEFAULT_CLUSTER_ID);
    expect(resolveCluster(null).id).toBe(DEFAULT_CLUSTER_ID);
  });

  test('falls back on a cluster that is listed but not built yet', () => {
    expect(resolveCluster('twin_ring').id).toBe(DEFAULT_CLUSTER_ID);
    expect(resolveCluster('neoclassical').id).toBe(DEFAULT_CLUSTER_ID);
  });

  test('never returns something without a component', () => {
    for (const id of ['hybrid', 'classic', 'twin_ring', 'nonsense', null]) {
      expect(resolveCluster(id).component).toBeTruthy();
    }
  });
});

describe('selectableClusters', () => {
  test('offers only what is built', () => {
    const ids = selectableClusters().map((c) => c.id);
    expect(ids).toContain('hybrid');
    expect(ids).toContain('classic');
    expect(ids).not.toContain('twin_ring');
  });

  test('unbuilt clusters stay in the full list, to be shown greyed out', () => {
    // Hiding them would say the dash has two looks and no plans.
    const all = CLUSTERS.map((c) => c.id);
    expect(all).toContain('twin_ring');
    expect(all).toContain('neoclassical');
  });
});
