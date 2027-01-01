// Where the server is. The site's page asks the server it came from. In the
// apps (docs/apps.md) the page comes from the app itself: the server is
// elsewhere, or there is none. Which, app/bundle.mjs writes before the
// page's scripts: globalThis.indoorTouristApp, {server, version}; the site has none.
export const APP = globalThis.indoorTouristApp || null;
const SERVER = APP?.server || '';

// An address of the server, /api/... .
export const api = path => SERVER + path;
// The site, for a link to share and for Strava to come back to; '' in an app without a server.
export const HOME = APP ? SERVER : globalThis.location?.origin || '';
export const socket = () => HOME.replace(/^http/, 'ws') + '/ws';

// The app is older than the oldest this server still works with (`app` in
// GET /api/config): "1.2" before "1.10".
export function outdated(oldest) {
  if (!APP || !oldest) return false;
  const [a, b] = [APP.version, oldest].map(v => String(v).split('.').map(Number));
  for (let i = 0; i < Math.max(a.length, b.length); i++) if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) < (b[i] || 0);
  return false;
}

// How hot the phone is, as its app says (app/bridge.js): 0 cool, 1 warm,
// 2 so hot that it slows down, 3 about to stop. 0 in a browser.
export const heat = () => APP?.heat || 0;
