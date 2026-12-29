/**
 * What build this is, as baked in at compile time.
 *
 * The owner asked for this after an evening of not knowing whether a
 * pull had reached the Pi: "I don't know if it got pushed through or
 * not." Answering that meant git commands over VNC on a car
 * dashboard.
 *
 * craco.config.js reads the values at build time and defines them
 * into the bundle - see there for why build time is the only moment
 * that knows. This module's job is to turn that into something safe
 * to render: the define can be missing entirely (a test runner, a
 * bundle built by something else), and an About page that throws is
 * worse than one that says it does not know.
 */

const UNKNOWN = {
  version: 'unknown',
  builtAt: '',
  commit: 'unknown',
  branch: 'unknown',
  commitAt: '',
};

function parse(raw) {
  if (typeof raw !== 'string' || raw === '') return UNKNOWN;
  try {
    const got = JSON.parse(raw);
    if (!got || typeof got !== 'object') return UNKNOWN;
    return { ...UNKNOWN, ...got };
  } catch {
    return UNKNOWN;
  }
}

export const BUILD_INFO = parse(
  typeof process !== 'undefined' && process.env
    ? process.env.REACT_APP_BUILD_INFO
    : '',
);

/**
 * A build date a person can read, in their own timezone.
 *
 * Returns null rather than a placeholder when there is nothing to
 * show, so the caller decides what absence looks like instead of
 * finding "Invalid Date" on the panel.
 */
export function formatBuildTime(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleString([], {
    year: 'numeric', month: 'short', day: 'numeric',
    hour: 'numeric', minute: '2-digit',
  });
}

/** True when the build could not name itself at all. */
export function buildIsUnknown(info = BUILD_INFO) {
  return info.version === 'unknown' && info.commit === 'unknown';
}
