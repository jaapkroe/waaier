// Strava: linked with the rider's own Strava API app. Its client id and
// secret, and the tokens, stay on this device; the server passes them on
// when they are needed, and the file when a ride goes up.
import { encode } from './engine/fit.js';
import { store } from './store.js';
import { api } from './where.js';

const post = (path, body) => fetch(api(path), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  .then(r => (r.ok ? r.json() : Promise.reject(new Error(r.status))));
const hex = bytes => [...bytes].map(b => b.toString(16).padStart(2, '0')).join('');

// Tokens of the server's own app, from before each rider had their own: no
// way to renew them now. Gone, and linking again is asked for (again()).
if (store.get('strava') && !store.get('strava.app')) {
  store.set('strava', undefined);
  store.set('strava.again', true);
}

// The rider's app: {id, secret}, or undefined.
export const app = () => store.get('strava.app');
export const linked = () => !!store.get('strava') && !!app();
export const again = () => !!store.get('strava.again') && !linked();
export const unlink = () => ['strava', 'strava.app', 'strava.wait', 'strava.again'].forEach(k => store.set(k, undefined));
// As Strava shows them; spaces from pasting go.
export const tidy = text => text.replace(/\s+/g, '');
export const looksRight = (id, secret) => /^\d{1,20}$/.test(id) && /^[A-Za-z0-9]{20,100}$/.test(secret);

// To Strava, to let the app in; back at /#strava=… (claim).
export function connect(id, secret) {
  const state = hex(crypto.getRandomValues(new Uint8Array(32)));
  store.set('strava.app', { id, secret });
  store.set('strava.wait', state);
  location.href = api('/api/strava/start?' + new URLSearchParams({ c: id, s: state }));
}

// Back from Strava (q: what came after the #): the code made into tokens,
// only when it came with the state this device sent.
export async function claim(q) {
  const want = store.get('strava.wait');
  store.set('strava.wait', undefined);
  const a = app();
  if (q.get('strava') !== 'ok' || !want || q.get('state') !== want || !a) return false;
  try {
    store.set('strava', await post('/api/strava/claim', { client: a.id, secret: a.secret, code: q.get('code') }));
    store.set('strava.again', undefined);
    return true;
  } catch {
    return false;
  }
}

async function token() {
  let t = store.get('strava');
  const a = app();
  if (!t || !a) throw new Error('link');
  if (t.expires * 1000 < Date.now() + 60000) {
    try {
      t = await post('/api/strava/refresh', { client: a.id, secret: a.secret, refresh: t.refresh });
    } catch (e) {
      if (e.message !== '401' && e.message !== '400') throw e;
      store.set('strava', undefined);
      throw new Error('link');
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
  const res = await fetch(api('/api/strava/upload?' + q), { method: 'POST', headers, body: encode(ride) });
  if (res.status === 401 || res.status === 403) { store.set('strava', undefined); throw new Error('link'); }
  if (!res.ok) throw new Error('Strava ' + res.status);
  let up = await res.json();
  for (let i = 0; i < 20 && !up.activity_id && !up.error; i++) {
    await new Promise(r => setTimeout(r, 1500));
    up = await fetch(api('/api/strava/upload/' + (up.id_str || up.id)), { headers }).then(r => r.json());
  }
  if (up.error) throw new Error(/duplicate/i.test(up.error) ? 'duplicate' : up.error);
  if (!up.activity_id) throw new Error('busy');
  // On a real road the ride must not count for its segments.
  if (ride.samples.some(s => s[6] != null)) await fetch(api('/api/strava/virtual/' + up.activity_id), { method: 'PUT', headers });
  return up.activity_id;
}
