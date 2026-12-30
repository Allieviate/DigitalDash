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

  test('falls back on an id that is no longer listed', () => {
    /* A retired id resolves to the default, which is what makes
       removing one safe for a dash that still has it saved.
       
       neoclassical left this test when it was built - it now
       resolves to itself, which is the case below. */
    expect(resolveCluster('twin_ring').id).toBe(DEFAULT_CLUSTER_ID);
  });

  test('the Neoclassical resolves to itself now that it exists', () => {
    expect(resolveCluster('neoclassical').id).toBe('neoclassical');
    expect(resolveCluster('neoclassical').component).toBeTruthy();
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
    /* twin_ring was retired: the Default Layout IS the Twin Ring,
       rebuilt into one over #197-#199, and the picker was carrying
       an unbuilt entry for a cluster already shipping under another
       name. neoclassical is the remaining genuinely unbuilt one. */
    expect(all).toContain('neoclassical');
    expect(all).not.toContain('twin_ring');
  });
});

describe('picker order is not the default', () => {
  /* The owner asked for the Default Layout to be the first thing in
   * the cluster picker. It is, and it is still NOT the cluster the
   * dash falls back to - Track is, and Track is what runs on the
   * panel in the car.
   *
   * These two facts live in different places on purpose, and the
   * danger is someone later deriving one from the other because
   * CLUSTERS[0] looks like an obvious default. That would move the
   * car onto a different cluster as a side effect of a reordering
   * done for display reasons, and nothing on screen would explain
   * it. Both halves are pinned so that change has to be deliberate.
   */
  it('puts the Default Layout first in the picker', () => {
    expect(selectableClusters()[0].id).toBe('classic');
    expect(selectableClusters()[0].name).toBe('Default');
  });

  it('still falls back to Track, which is what the car runs', () => {
    expect(DEFAULT_CLUSTER_ID).toBe('hybrid');
    expect(clusterById(DEFAULT_CLUSTER_ID).name).toBe('Track');
  });

  it('does not take the default from the head of the list', () => {
    expect(DEFAULT_CLUSTER_ID).not.toBe(CLUSTERS[0].id);
  });

  it('sends an unknown id to Track rather than to the first entry', () => {
    expect(resolveCluster('no_such_cluster').id).toBe('hybrid');
  });
});
