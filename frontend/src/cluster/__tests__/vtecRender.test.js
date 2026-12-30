/**
 * The indicator has to actually reach the screen.
 *
 * vtec.test.js proves the decision. This proves the cluster draws it,
 * because a correct pure function wired to nothing is what #137 and
 * #163 both were.
 *
 * Source-scanned rather than rendered: mounting the whole cluster to
 * assert one element is slower and more fragile than reading the file,
 * and the mount tests already cover that it renders at all.
 */
const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '..', '..');
const HYBRID = fs.readFileSync(
  path.join(SRC, 'cluster', 'layouts', 'Hybrid.jsx'), 'utf8',
);
const REGISTRY = fs.readFileSync(
  path.join(SRC, 'cluster', 'registry.js'), 'utf8',
);

describe('the Track cluster draws VTEC', () => {
  it('reads the real signal', () => {
    expect(HYBRID).toMatch(/useVehicleSignal\('vtec_active'\)/);
    expect(HYBRID).toMatch(/useSignalIsAvailable\('vtec_active'\)/);
  });

  it('routes it through the honesty helper', () => {
    expect(HYBRID).toMatch(/vtecIndicatorState\(vtecActive, vtecLive\)/);
  });

  it('renders an indicator', () => {
    expect(HYBRID).toMatch(/data-testid="vtec-indicator"/);
  });

  it('hides it rather than drawing it dark when there is no signal', () => {
    expect(HYBRID).toMatch(/vtecState !== 'hidden' &&/);
  });

  it('takes its lit colour from the setting, not a literal', () => {
    // This assertion used to pin SEVERITY.active, which was right
    // while the colour was fixed. The owner then asked for green or
    // red, so the guard moves with it: the requirement is no longer
    // "is it green" but "does it come from the setting". Green is
    // still the default, and vtecColor.test.js pins that.
    expect(HYBRID).toMatch(/vtecState === 'on' \? vtecLit/);
    expect(HYBRID).toMatch(/vtecLitColor\(/);
  });

  it('never derives VTEC from rpm', () => {
    // The classic cluster's bug, stated as a guard. No rpm threshold
    // and no vtecRange may appear in this file.
    expect(HYBRID).not.toMatch(/vtecRange/);
    expect(HYBRID).not.toMatch(/rpm\s*>=?\s*\d{4}/);
  });

  it('keeps it out of the lamp band', () => {
    // The band is eight fixed fault slots and sits outside the
    // brightness dim. An engaged cam is not a fault.
    const band = HYBRID.match(/<LampBand[^/]*\/>/);
    expect(band).not.toBeNull();
    expect(band[0]).not.toMatch(/vtec/i);
  });
});

describe('the clusters are named as the owner calls them', () => {
  it('calls the hybrid cluster Track', () => {
    expect(REGISTRY).toMatch(/name: 'Track'/);
    expect(REGISTRY).not.toMatch(/name: 'Hybrid'/);
  });

  it('calls the classic cluster Default Layout', () => {
    /* "Default", not "Default Layout" - the list is already headed
       Layouts inside a tab called Cluster, so the word was being
       said three times before you reached the thing. */
    expect(REGISTRY).toMatch(/name: 'Default'/);
    expect(REGISTRY).not.toMatch(/name: 'Classic'/);
  });

  it('leaves the stored ids alone', () => {
    // Renaming an id would silently move anyone whose saved cluster_id
    // no longer resolves onto the default, because that is what
    // resolveCluster is built to do.
    expect(REGISTRY).toMatch(/id: 'hybrid'/);
    expect(REGISTRY).toMatch(/id: 'classic'/);
    expect(REGISTRY).toMatch(/DEFAULT_CLUSTER_ID = 'hybrid'/);
  });

  it('still lists the two that are not built', () => {
    /* Twin Ring is retired from the picker: the Default Layout IS
       the Twin Ring. */
    expect(REGISTRY).not.toMatch(/name: 'Twin Ring'/);
    expect(REGISTRY).toMatch(/name: "Neoclassical '89"/);
  });
});
