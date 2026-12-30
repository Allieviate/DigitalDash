/**
 * The clusters this dash can draw.
 *
 * One entry is one complete instrument: which gauges exist, where they
 * sit, and what colour they are. Colour is baked in rather than being a
 * second axis, because a layout and a palette are not independent here -
 * the crescent's cell ramp and the FL5 valley glow are the design, not
 * decoration applied to it.
 *
 * Adding a cluster should be an entry in this list and nothing else. It
 * used to be a branch in App.js, which meant every new layout touched
 * the file that decides what the whole app does.
 *
 * The ids are deliberately NOT renamed alongside the names. An id is
 * what sits in a saved setting, and resolveCluster falls back to the
 * default for anything it does not recognise - so changing 'classic'
 * to something else would silently move anyone who had chosen it onto
 * the Track cluster, which is a worse outcome than an id that reads a
 * little historically. 'hybrid' is the Track cluster and 'classic' is
 * the Default Layout; the file names follow the ids for the same
 * reason.
 *
 * `built: false` entries are listed on purpose. A dash that shows only
 * what exists today tells you nothing about where it is going, and the
 * picker greys them out rather than hiding them - the same reasoning as
 * `unavailable` not being the same as `off`.
 */

import Hybrid from './layouts/Hybrid';
import Neoclassical from './layouts/Neoclassical';
import { Dashboard } from '../components/hmi/Dashboard';

/* Order here is the order of the picker, and nothing else.
 *
 * The Default Layout sits first because that is where the owner wants
 * to find it. It is NOT therefore the default cluster: that is
 * DEFAULT_CLUSTER_ID below, named explicitly, and it is still Track -
 * which is what runs on the panel in the car.
 *
 * Those two things being separate is the whole point. Deriving the
 * default from CLUSTERS[0] would look like a tidy-up and would have
 * moved the car onto a different cluster the moment someone reordered
 * this list for a display reason. A test pins both halves. */
export const CLUSTERS = [
  {
    id: 'classic',
    /* "Default", not "Default Layout".
     *
     * The list these names appear in is already headed Layouts,
     * inside a tab called Cluster, so the word was being said three
     * times before you reached the thing itself. The owner counted
     * them: "it does say cluster twice... and then it shows what the
     * clusters are below." */
    name: 'Default',
    blurb: 'The original dash',
    component: Dashboard,
    built: true,
  },
  {
    id: 'hybrid',
    name: 'Track',
    blurb: 'S2000 crescent over an FL5 valley',
    component: Hybrid,
    built: true,
    /* Draws a VTEC indicator from the ECU's own vtec_active signal, so
       the VTEC colour setting means something here. Declared rather
       than inferred from the id, because a settings screen comparing
       ids is how a control ends up pointing at a cluster that no
       longer has the thing it configures. The Default Layout derives
       VTEC from rpm and does not read this setting. */
    vtecIndicator: true,
  },
  /* Twin Ring is gone from this list, and it is not a deletion so
   * much as a duplicate being cleared up: the Default Layout IS the
   * Twin Ring. It was rebuilt into one over #197 to #199 and the two
   * names drifted apart without anyone noticing, leaving an unbuilt
   * entry in the picker for a cluster that was already shipping
   * under another name.
   *
   * The owner spotted it from the list: "getting rid of the twin
   * ring since twin ring is the default layout."
   *
   * resolveCluster already sends any unknown id to the default, so a
   * dash that somehow has 'twin_ring' saved lands on the cluster it
   * was asking for anyway. */
  {
    id: 'neoclassical',
    name: "Neoclassical '89",
    blurb: "FRAN's own three-dial cluster, by instrument colour",
    component: Neoclassical,
    built: true,
  },
];

/** The id used when nothing has been chosen, or the choice is unusable. */
export const DEFAULT_CLUSTER_ID = 'hybrid';

export const clusterById = (id) =>
  CLUSTERS.find((c) => c.id === id) || null;

/**
 * Resolve an id to something that can actually be rendered.
 *
 * Falls back rather than throwing. A cluster id can outlive the cluster
 * that owned it - a saved setting from a build where it existed, a URL
 * someone kept, a typo. None of those should leave a car with a blank
 * screen, so an unknown or unbuilt id lands on the default.
 */
export const resolveCluster = (id) => {
  const wanted = clusterById(id);
  if (wanted && wanted.built && wanted.component) return wanted;
  return clusterById(DEFAULT_CLUSTER_ID);
};

/** Those a person can actually switch to. */
export const selectableClusters = () => CLUSTERS.filter((c) => c.built);
