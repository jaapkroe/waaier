// Builds web/routes.json and web/roads/ from the routes' entries here
// (<id>.json, README.md) and their roads (<id>.gpx): node routes/routes.mjs
// [id ...], those alone or all of them.
// routes.json is light, what the route choice shows, a line for each route;
// its road (its points every 10 m, water and surface) is a file of its own,
// roads/<id>.json, fetched when the route is chosen. The names of the
// streets on it come from Overture (streets.mjs) where the road is not as its
// file has it already.
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { marks } from '../web/js/engine/lines.js';
import { region } from '../web/js/engine/looks.js';
import { build, pack, parseGpx, unpack } from '../web/js/engine/route.js';
import * as scenery from '../web/js/engine/scenery.js';
import { keep } from '../web/js/engine/sky.js';
import { sketch } from '../web/js/engine/tiles.js';
import { around as make } from './around.mjs';
import { entry, ids as all } from './entry.mjs';
import { streets } from './streets.mjs';
import { goUnder } from './under.mjs';

const read = (file, base = import.meta.url) => readFileSync(new URL(file, base), 'utf8');
const stop = why => { console.error(why); process.exit(1); };
const ids = process.argv.length > 2 ? process.argv.slice(2) : all, entries = {};
for (const id of ids) try { entries[id] = entry(id); } catch (e) { stop(e.message); }

const WEB = new URL('../web/', import.meta.url), dir = new URL('roads/', WEB);
mkdirSync(dir, { recursive: true });
// The choice: the sky as a plan has it, what the road unpacks to, so the numbers are the ones of the
// ride, its heights at SHAPE points for the small profile, its climbs, sprint
// and cobbles ([kind, from, to in m]: lines.js's marks), and the road
// from above as a small drawing (sketch in web/js/engine/tiles.js).
const SHAPE = 61;
async function one(id) {
  const m = entries[id];
  if (!existsSync(new URL(`${id}.gpx`, import.meta.url))) stop(`${id}: no road: ${m.way ? `python routes/route.py ${id} makes routes/${id}.gpx` : `routes/${id}.gpx is not there`}`);
  // Where a router was sent to a point off the way, it rides there and back:
  // cut out (not a way there and back that is meant, which is longer).
  const r = build(m.name, parseGpx(read(`${id}.gpx`)).points, { smooth: m.smooth, spurs: 600 });
  let top = 0;
  for (let i = 10; i < r.n; i++) top = Math.max(top, (r.ele[i] - r.ele[i - 10]) / (10 * r.step));
  console.log(`${id}: ${(r.total / 1000).toFixed(1)} km, ${r.gain} m up, steepest 100 m ${(top * 100).toFixed(1)}%, loop ${r.loop}`);
  // From the route's 3D world, on the route as the app unpacks it: water on
  // both sides and what stands round it (around.mjs), for the drawn road, and
  // the surface of the road, for its feel, and its width, for echelons.
  const world = new URL(`worlds/${id}.bin`, WEB);
  const had = existsSync(new URL(`${id}.json`, dir)) ? JSON.parse(read(`${id}.json`, dir)) : null;
  let water, surface, width, around;
  if (existsSync(world)) {
    const b = gunzipSync(readFileSync(world));
    const w = scenery.decode(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
    const lower = goUnder(w, unpack(pack(r)));
    if (lower) { r.ele = r.ele.map((z, i) => z - lower[i]); console.log(`${id}: ${Math.max(...lower).toFixed(1)} m down under a main road`); }
    const u = unpack(pack(r));
    water = scenery.waters(w, u);
    if (water.length) console.log(`${id}: water on both sides ${water.map(([a, b, k]) => `${a}–${b} m${k ? ' on piers' : ''}`).join(', ')}`);
    if (w.own?.length !== u.n) console.log(`${id}: the world has the road of another route (${w.own?.length} points, not ${u.n}): bake it again`);
    surface = scenery.surfaces(w, u);
    if (surface.length) console.log(`${id}: ${surface.map(([a, b, k]) => `${a}–${b} m ${k}`).join(', ')}`);
    width = scenery.widths(w, u, region(w.style, w.land));
    around = make(w, u);
  } else {
    // The worlds are not in git (make worlds): without its world, what its
    // road has of it already.
    if (had) ({ water, surface, width, around } = had);
    console.log(`${id}: no world (make worlds), so its water, surface, width and surroundings as roads/${id}.json has them`);
  }
  const flat = pack({ ...r, src: m.src, water }), same = had && ['lat', 'lon'].every(k => String(had[k]) === String(flat[k]));
  if (around) {
    around.streets = same ? had.around?.streets : undefined;
    try { around.streets ??= await streets(unpack(flat)); } catch (e) { console.log(`${id}: no names of its streets: ${e.message}`); }
  }
  const road = { ...flat, surface: surface?.length ? surface : undefined, width: width?.length ? width : undefined, around };
  writeFileSync(new URL(`${id}.json`, dir), JSON.stringify(road));
  const u = unpack(road);
  const k = Math.max(1, Math.round(100 / u.step));
  let steep = 0;
  for (let i = k; i < u.n; i++) steep = Math.max(steep, (u.ele[i] - u.ele[i - k]) / (k * u.step));
  const segs = marks(u, m.land).map(({ kind, from, to }) => [kind, Math.round(from), Math.round(to)]);
  const shape = Array.from({ length: SHAPE }, (_, i) => Math.round(u.ele[Math.round((i / (SHAPE - 1)) * (u.n - 1))]));
  return { id, land: m.land, at: [u.lat[0], u.lon[0]].map(x => Math.round(x * 100) / 100), kind: m.kind, mood: m.mood, sky: keep(m.sky), hint: m.hint, name: u.name, world: !!m.world, loop: u.loop, flat: u.flat, src: u.src, total: Math.round(u.total), gain: u.gain,
    steep: u.flat ? undefined : Math.round(steep * 1000) / 10, shape: u.flat ? undefined : shape, segs: segs.length ? segs : undefined, trace: sketch(u.lat.map((lat, i) => [lat, u.lon[i]])) };
}
const made = [];
for (const id of ids) made.push(await one(id));
// The others as they are; a route without an entry goes.
const file = new URL('routes.json', WEB), was = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : [];
const light = [...was.filter(r => all.includes(r.id) && !ids.includes(r.id)), ...made].sort((a, b) => (a.id < b.id ? -1 : 1));
for (const f of readdirSync(dir)) if (!all.includes(f.slice(0, -5))) rmSync(new URL(f, dir));
writeFileSync(file, `[\n${light.map(r => JSON.stringify(r)).join(',\n')}\n]\n`);
console.log(`routes.json ${light.length} routes; roads/ ${readdirSync(dir).length} files`);
