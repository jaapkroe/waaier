// The 3D worlds of routes of one's own, which the server bakes: a
// prototype (docs/world3d.md, "Worlds from the server"). A world is known by
// its route's key, which the server works out the same way from the points
// it gets: the SHA-256 of the JSON of [[lat, lon], …], each to 6 decimals as
// JavaScript writes a number. So whoever rides the route, alone or in the
// host's group, finds the same world.
import { app } from './main.js';
import { api } from './where.js';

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
// error, stats, index, at}; state 'none' where it has no world, 'refused'
// where it would not bake it now (why: the HTTP status). Asked again after
// EVERY ms, BAKING while it is being made; not before retry.
const EVERY = 10000, BAKING = 2000;
const states = new Map(), asking = new Set();
export async function ask(key) {
  try {
    const res = await fetch(api(`/api/worlds/${key}`), { cache: 'no-store' });
    if (res.ok || res.status === 404) states.set(key, { ...(res.ok ? await res.json() : { state: 'none' }), at: Date.now() });
    else states.set(key, { ...states.get(key), at: Date.now() });
  } catch {
    states.set(key, { ...states.get(key), at: Date.now() });
  }
  return states.get(key);
}
// How it is with the world of key now, as last said; asked again when due.
export function stateNow(key) {
  const s = states.get(key), wait = s?.state === 'queued' || s?.state === 'baking' ? BAKING : EVERY;
  if (!asking.has(key) && Date.now() >= (s?.retry || 0) && !(Date.now() - (s?.at || 0) < wait)) {
    asking.add(key);
    ask(key).finally(() => asking.delete(key));
  }
  return s;
}

// Asks the server to bake the world of route, once at a time: what it
// says, {key, state, ...}, and of a route without heights its heights
// (ele, one a point), also when it refuses. Throws where it cannot.
const posting = new Map(); // key → the ask under way
export async function make(route) {
  const key = await keyOf(route);
  if (!posting.has(key)) posting.set(key, post(route, key).finally(() => posting.delete(key)));
  return posting.get(key);
}
async function post(route, mine) {
  const points = route.lat.map((lat, i) => (route.flat ? [r6(lat), r6(route.lon[i])] : [r6(lat), r6(route.lon[i]), Math.round(route.ele[i] * 10) / 10]));
  try {
    const s = await send({ name: route.name, points });
    // Not the key worked out here: no one else in the group would find this world.
    if (s.key !== mine) console.warn('worlds: the server’s key is not ours', s.key, mine);
    return s;
  } catch (e) {
    // Not again by itself: loading the route again asks again.
    states.set(mine, { state: 'failed', error: e.message, retry: Infinity, at: Date.now() });
    throw e;
  }
}
// Asks for a world, and keeps what the server says of it.
async function send(body) {
  const res = await fetch(api('/api/worlds'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), text = await res.text();
  let s = null;
  try { s = JSON.parse(text); } catch { /* a refusal of another kind */ }
  if (!s?.key) throw new Error(text.trim() || String(res.status));
  const { ele, ...state } = s, retry = state.state === 'refused' ? Date.now() + 1000 * (+res.headers.get('retry-after') || 60) : 0;
  states.set(s.key, { ...states.get(s.key), ...state, why: res.status, retry, at: Date.now() });
  return s;
}

// The square of land [i, j] (engine/world/squares.js) beside the world one explores, or of a frame without far the first one: the address of
// its file, once the server has made it; undefined where it does not, or nobody waits for it any more (still()). told(s): what the server
// says of it meanwhile. Throws where it cannot be asked.
export async function square({ lat0, lon0, far }, [i, j], still, told = () => {}) {
  const { key } = await send({ origin: [r6(lat0), r6(lon0)], square: [i, j], far });
  for (let s = states.get(key); still(); s = await ask(key)) {
    told(s);
    if (s.state === 'done') return api(`/api/worlds/${key}/${s.index[0].file}`);
    if (s.state !== 'queued' && s.state !== 'baking') return undefined;
    await new Promise(r => setTimeout(r, BAKING));
  }
}

// The world of a route of one's own, 'gpx:' and its key, once the server
// knows its pieces: done, or while it bakes them; meanwhile it is asked
// now and then, where the server bakes (worlds in /api/config).
export function served(route) {
  if (!route?.lat || !app.config.worlds) return null;
  const key = keyNow(route), s = key && stateNow(key);
  return (s?.state === 'done' || s?.state === 'baking') && s.index?.length ? 'gpx:' + key : null;
}

// The pieces of the world of key, as world3d.js loads them: [{from, to,
// url}], from and to in m along the route as this app measures it (step by
// step). Each begins at its first point (the index's `at`, of the points
// posted, which are the route's), and ends where the next begins. One not
// baked yet has no url. The same list while what the server said is.
const lists = new WeakMap();
export function pieces(key, route) {
  const s = states.get(key);
  if (lists.has(s)) return lists.get(s);
  const list = (s?.index || []).filter(p => Number.isInteger(p.at)).sort((a, b) => a.at - b.at);
  const from = p => Math.min(route.n - 1, Math.max(0, p.at)) * route.step;
  const out = list.map((p, k) => ({ from: k ? from(p) : 0, to: k < list.length - 1 ? from(list[k + 1]) : Infinity,
    url: /^\d+-[0-9a-f]{12}\.bin$/.test(p.file) ? api(`/api/worlds/${key}/${p.file}`) : null }));
  if (s) lists.set(s, out);
  return out;
}
