/*
 * Where the backend lives.
 *
 * REACT_APP_BACKEND_URL wins when it is set, but it is baked in at
 * build time by Create React App - it is not read at runtime. A build
 * made with http://localhost:8001 therefore only works when the page
 * is opened ON the Pi. Open the same build from a browser on the
 * workbench PC and every request goes to that PC's own localhost,
 * where nothing is listening, so the dash renders with every gauge
 * dead and no clue why.
 *
 * So the fallback assumes the backend is on the same host as the page.
 * One build then serves both: the Pi's own kiosk reaches it on
 * localhost, and a browser pointed at the Pi's address reaches it
 * there. No rebuild per machine, and nothing breaks when DHCP moves
 * the Pi. setup_pi.sh actively retires any REACT_APP_BACKEND_URL pin
 * it finds in frontend/.env for exactly this reason.
 *
 * This lives in its own module because having it in one context file
 * meant everything else wrote its own, and what they wrote was
 *
 *     const API_URL = process.env.REACT_APP_BACKEND_URL || '';
 *
 * which looks like the same thing and is not. With the variable
 * retired that collapses to an empty string, so every call goes out
 * relative - to port 3000, where the frontend is served from and the
 * API is not. On the Pi that is a 404 for every request those files
 * make, which was all of the Android Auto and saved-device plumbing
 * plus the classic dashboard's own fetches.
 *
 * Import this. Do not re-derive it.
 */
export const resolveApiUrl = () => {
  const explicit = process.env.REACT_APP_BACKEND_URL;
  if (explicit) return explicit.replace(/\/$/, '');

  // No window during tests or any non-browser render. Returning empty
  // keeps requests relative rather than throwing at module load.
  if (typeof window === 'undefined') return '';

  const port = process.env.REACT_APP_BACKEND_PORT || '8001';
  return `${window.location.protocol}//${window.location.hostname}:${port}`;
};

export const API_URL = resolveApiUrl();

export default API_URL;
