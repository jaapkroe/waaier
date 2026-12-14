// Strava: the tokens stay on this device; the server adds the app's secret
// and passes the file on.
import { encode } from './engine/fit.js';
import { store } from './store.js';

const post = (path, body) => fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  .then(r => (r.ok ? r.json() : Promise.reject(new Error(r.status))));

export const linked = () => !!store.get('strava');
export const unlink = () => store.set('strava', undefined);

export async function connect() {
  const secret = [...crypto.getRandomValues(new Uint8Array(24))].map(b => b.toString(16).padStart(2, '0')).join('');
  store.set('strava.wait', secret);
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret));
  location.href = '/api/strava/start?s=' + [...new Uint8Array(hash)].map(b => b.toString(16).padStart(2, '0')).join('');
}

// Back from Strava: pick up the tokens.
export async function claim() {
  const secret = store.get('strava.wait');
  store.set('strava.wait', undefined);
  try {
    store.set('strava', await post('/api/strava/claim', { secret }));
    return true;
  } catch {
    return false;
  }
}

async function token() {
  let t = store.get('strava');
  if (!t) throw new Error('link');
  if (t.expires * 1000 < Date.now() + 60000) {
    try {
      t = await post('/api/strava/refresh', { refresh: t.refresh });
    } catch (e) {
      if (e.message === '401') unlink();
      throw e;
    }
    store.set('strava', t);
  }
  return { Authorization: 'Bearer ' + t.access };
}

// Uploads a ride, with a few lines about it; the activity's id at Strava.
// Throws 'duplicate', or why not.
export async function upload(ride, about = '') {
  const headers = await token();
  const q = new URLSearchParams({ name: ride.meta.name, id: ride.id, description: about });
  const res = await fetch('/api/strava/upload?' + q, { method: 'POST', headers, body: encode(ride) });
  if (res.status === 401 || res.status === 403) { unlink(); throw new Error('link'); }
  if (!res.ok) throw new Error('Strava ' + res.status);
  let up = await res.json();
  for (let i = 0; i < 20 && !up.activity_id && !up.error; i++) {
    await new Promise(r => setTimeout(r, 1500));
    up = await fetch('/api/strava/upload/' + (up.id_str || up.id), { headers }).then(r => r.json());
  }
  if (up.error) throw new Error(/duplicate/i.test(up.error) ? 'duplicate' : up.error);
  if (!up.activity_id) throw new Error('busy');
  // On a real road the ride must not count for its segments.
  if (ride.samples.some(s => s[6] != null)) await fetch('/api/strava/virtual/' + up.activity_id, { method: 'PUT', headers });
  return up.activity_id;
}
