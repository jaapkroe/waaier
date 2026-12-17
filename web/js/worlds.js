// The 3D worlds of routes of one's own, which the server bakes: a
// prototype (docs/world3d.md, "Worlds from the server"). A world is known by
// its route's key, which the server works out the same way from the points
// it gets: the SHA-256 of the JSON of [[lat, lon], …], each to 6 decimals as
// JavaScript writes a number. So whoever rides the route, alone or in the
// host's group, finds the same world.
import { app } from './main.js';
import { meters } from './engine/route.js';

const r6 = x => Math.round(x * 1e6) / 1e6;
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
const text = route => JSON.stringify(route.lat.map((lat, i) => [r6(lat), r6(route.lon[i])]));
const sha = async route => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text(route))));
// A route by its points, cheaply: an unpacked route is a new one each time.
const print = r => `${r.n}:${r.step}:${r.lat.reduce((t, v, i) => t + v * (i + 1) + r.lon[i] * (i + 2), 0)}`;
const keys = new Map(); // print → key; '' while it is worked out
export const keyNow = route => {
  const p = print(route);
  if (!keys.has(p)) { keys.set(p, ''); sha(route).then(k => keys.set(p, k), () => keys.delete(p)); }
  return keys.get(p);
};
export const keyOf = async route => keyNow(route) || sha(route);

// What the server said of each key, when: {state, queue, piece, pieces,
// error, stats, index, at}; state 'none' where it has no world.
const states = new Map();
export const stateOf = key => states.get(key);
export async function ask(key) {
  try {
    const res = await fetch(`/api/worlds/${key}`, { cache: 'no-store' });
    if (res.ok || res.status === 404) states.set(key, { ...(res.ok ? await res.json() : { state: 'none' }), at: Date.now() });
    else states.set(key, { ...states.get(key), at: Date.now() });
  } catch {
    states.set(key, { ...states.get(key), at: Date.now() });
  }
  return states.get(key);
}

// Asks the server to bake the world of route; gives what it says, {key, state}.
export async function make(route) {
  const points = route.lat.map((lat, i) => (route.flat ? [r6(lat), r6(route.lon[i])] : [r6(lat), r6(route.lon[i]), Math.round(route.ele[i] * 10) / 10]));
  const res = await fetch('/api/worlds', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: route.name, points }) });
  if (!res.ok) throw new Error((await res.text()).trim() || String(res.status));
  const s = await res.json(), mine = await keyOf(route);
  // Not the key worked out here: no one else in the group would find this world.
  if (s.key !== mine) console.warn('worlds: the server’s key is not ours', s.key, mine);
  states.set(s.key, { ...states.get(s.key), ...s, at: Date.now() });
  return s;
}

// The world of a route of one's own, 'gpx:' and its key, once the server
// has it; meanwhile it is asked now and then, every EVERY ms at most,
// where the server bakes (worlds in /api/config).
const EVERY = 10000;
const asking = new Set();
export function served(route) {
  if (!route?.lat || !app.config.worlds) return null;
  const key = keyNow(route), s = key && states.get(key);
  if (!key) return null;
  if (s?.state === 'done' && s.index?.length) return 'gpx:' + key;
  if (!asking.has(key) && !(Date.now() - (s?.at || 0) < EVERY)) { asking.add(key); ask(key).finally(() => asking.delete(key)); }
  return null;
}

// The pieces of the world of key, as world3d.js loads them: [{from, to,
// url}], from and to in m along the route as this app measures it (step
// by step). The server counts its metres along the points; each piece
// begins at the point where its count reaches `from`.
export function pieces(key, route) {
  const list = (states.get(key)?.index || []).filter(p => /^\d+\.bin$/.test(p.file)).sort((a, b) => a.from - b.from);
  const along = [0];
  for (let i = 1; i < route.n; i++) along.push(along[i - 1] + meters(route.lat[i - 1], route.lon[i - 1], route.lat[i], route.lon[i]));
  const ours = m => { let i = 0; while (i < route.n - 1 && along[i] < m - 0.5) i++; return i * route.step; };
  return list.map((p, k) => ({ from: k ? ours(p.from) : 0, to: k < list.length - 1 ? ours(list[k + 1].from) : Infinity, url: `/api/worlds/${key}/${p.file}` }));
}
