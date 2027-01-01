import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { MINE } from '../web/js/engine/bunch.js';
import * as S from '../web/js/engine/scenery.js';
import * as R from '../web/js/engine/route.js';
import { keepsLeft } from '../web/js/engine/lands.js';
import { LANDS, RED_PATH, REGIONS, region } from '../web/js/engine/looks.js';
import { NEAR, heavy, odd } from './odd.mjs';
import { ALPE, CAUBERG, DUNES, GLOCKNER, GOLDEN, HILLS, KWAREMONT, NIJMEGEN, POSBANK, ROADS, SCHAUINSLAND, VISSERPLEIN, leg, metreAt, upAndDown } from './roads.mjs';
import { BELOW, bake } from '../web/js/engine/bake.js';
import { tile } from './webp.mjs';
import { KIT } from '../web/js/view/body3d.js';
import { MAT, SEA, WATER } from '../web/js/engine/world/land.js';
import { crowns } from '../web/js/engine/world/crowns.js';
import { SURFACES } from '../web/js/view/signs3d.js';
import { layersOf, model } from '../web/js/view/trees3d.js';
import { FIT, STUFF } from '../web/js/engine/fittings.js';
import { boardsOf, climbOf, numbered } from '../web/js/engine/world/line.js';
import { leewayAt, liftAt } from '../web/js/engine/world/camera.js';
import { packWorld } from '../web/js/engine/world/pack.js';
import { FRONTS, FRONT_AT } from '../web/js/engine/things.js';
import { LANDMARKS } from '../web/js/engine/landmarks.js';

const near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what || ''} ${a} is not within ${by} of ${b}`);
const M = 111195.08;

// A packed world as bake.js makes it, before gzip: heights (m) and classes per row.
function pack(head, rows, classes) {
  const h = rows.length, w = rows[0].length;
  const base = Math.floor(Math.min(...rows.flat())) - 1;
  const q = rows.map(r => r.map(v => Math.round((v - base) * 10)));
  const d = new Uint16Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) d[j * w + i] = ((i ? q[j][i] - q[j][i - 1] : j ? q[j][0] - q[j - 1][0] : q[0][0]) + 65536) % 65536;
  const cls = Uint8Array.from(classes.flat());
  const full = { ...head, near: { ...head.near, w, h, base }, cls: { ...head.cls, w: classes[0].length, h: classes.length }, far: null };
  let text, at;
  for (let tries = 0; tries < 3; tries++) {
    text = new TextEncoder().encode(JSON.stringify(full));
    at = Math.ceil((4 + text.length) / 4) * 4;
    full.near.at = at;
    full.cls.at = Math.ceil((at + d.byteLength) / 4) * 4;
  }
  text = new TextEncoder().encode(JSON.stringify(full));
  const buf = new ArrayBuffer(full.cls.at + cls.length);
  new DataView(buf).setUint32(0, text.length, true);
  new Uint8Array(buf, 4).set(text);
  new Uint8Array(buf, full.near.at).set(new Uint8Array(d.buffer));
  new Uint8Array(buf, full.cls.at).set(cls);
  return buf;
}

// Every route with a world of its own (web/worlds/<id>.bin), as the app loads it.
const ROUTES = ROADS;
// The worlds are made by make worlds, not kept in git: a test of one not
// made is skipped, and said so.
const has = id => existsSync(new URL(`../web/worlds/${id}.bin`, import.meta.url));
const need = (...ids) => (ids.every(has) ? {} : { skip: `no world of ${ids.filter(id => !has(id)).join(', ')}: make worlds` });
const IDS = ROUTES.map(r => r.id).filter(has);
const load = id => {
  const b = gunzipSync(readFileSync(new URL(`../web/worlds/${id}.bin`, import.meta.url)));
  return { world: S.decode(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), route: R.unpack(ROUTES.find(r => r.id === id)) };
};
// The climb to the Alpe d'Huez, of the lap there, as a road of its own.
const alpe = has('huez') ? leg(load('huez'), ...ALPE) : null;
// Of the lap in Flanders the Kwaremont and the Paterberg.
const flanders = () => leg(load('ronde'), ...KWAREMONT);
// Places on the Alpe's road: where it is straight with nothing near, on the straight after its second bend, on a quiet stretch near the top, and in its bends.
const FREE = [45.08899, 6.05913], STRAIGHT = [45.06816, 6.04471], QUIET = [45.09136, 6.06079];
const BENDS = [[45.07172, 6.03929], [45.0666, 6.04221], [45.0678, 6.04202], [45.06614, 6.04329], [45.06871, 6.04287], [45.07193, 6.0479], [45.07109, 6.04439], [45.07264, 6.05112]];
let raised = null, built = null;
const alpeRaised = () => (raised ||= S.raise(alpe.world, alpe.route)), alpeBuilt = () => (built ||= packWorld(alpeRaised()));

test('a packed world unpacks to its heights, also where they go down steeply', () => {
  const rows = [[100, 100.5, 99.9, 3000], [101, 2.3, 150, 149.9], [0.1, 0.2, 4000, 3999.9]];
  const head = { v: 1, id: 't', lat0: 45, lon0: 6, style: 'alps', near: { x0: -20, y1: 15, cell: 10 }, cls: { x0: -20, y1: 15, cell: 5 }, houses: [], trees: [], roads: [], own: [] };
  const w = S.decode(pack(head, rows, [[1, 2, 3, 4, 5, 6, 7, 8], [3, 3, 3, 3, 3, 3, 3, 3]]));
  rows.forEach((r, j) => r.forEach((v, i) => near(w.near.data[j * 4 + i], v, 0.051, `(${i}, ${j})`)));
  assert.equal(w.style, 'alps');
  assert.equal(w.cls.data[2], 3);
  // Sample (i, j) lies at the middle of its cell.
  assert.equal(w.near.x(0), -15);
  assert.equal(w.near.y(0), 10);
  near(w.near.at(-15, 10), 100, 0.051);
  near(w.near.at(-10, 10), 100.25, 0.051, 'between two samples');
  assert.equal(w.cls.nearest(-19, 14), 1);
  assert.equal(w.cls.nearest(-21, 14), -1, 'outside');
});

// The topmost triangle of the road, or of the ground close by it, over (x, y), or -1.
function topmost(s, x, y, kind = 'road') {
  let best = -1, high = -Infinity;
  for (const [blk, n] of triangles(s, kind)) {
    const o = blk * 6;
    if (s.boxes[o] > x || s.boxes[o + 3] < x || s.boxes[o + 1] > y || s.boxes[o + 4] < y) continue;
    const [[ax, ay, az], [bx, by, bz], [cx, cy, cz]] = [0, 1, 2].map(k => s.pos.subarray(s.idx[n + k] * 3, s.idx[n + k] * 3 + 3));
    const d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy), u = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / d, v = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / d;
    if (!(u >= 0 && v >= 0 && u + v <= 1)) continue;
    const z = u * az + v * bz + (1 - u - v) * cz;
    if (z > high) { high = z; best = n; }
  }
  return best;
}

// The vertices of the triangles of one kind: [block, first, count] runs. Of
// the road also those there only close by, with its sides and the ground
// ('close'; as far off, once more: 'plain').
function* triangles(s, kind) {
  if (kind === 'road') yield* own(s, 'close');
  yield* own(s, kind);
}
function* own(s, kind) {
  const r = s.runs[kind];
  for (let i = 0; i < r.length; i += 3) for (let n = r[i + 1]; n < r[i + 1] + r[i + 2]; n += 3) yield [r[i], n];
}
// The material of corner v: its own, of its triangle's three.
const matOf = (s, v) => { const k = s.mat[v * 4 + 3]; return s.mat[v * 4 + (k === 3 ? 0 : k)]; };
const inked = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)).join();

// Tiles of the near ground, the coarser the further from the road, over hills some 600 m apart: where two of another
// fineness meet, each corner of the finer one on the other's edge lies on the line along it, so no crack shows there,
// with what is under it as a row of dark dots.
test('the tiles of the ground meet without a crack', async () => {
  const lat = Array.from({ length: 200 }, (_, i) => 45.1 + i * 9e-5), lon = lat.map(() => 6.1), side = 2 ** 16;
  const hill = (u, v) => 700 + 60 * Math.sin(u * side * 5) * Math.cos(v * side * 6);
  const empty = { schema: [{ 4: 'schema', 5: 0 }], files: [], groups: [] };
  const dem = async (z, x, y) => tile((i, j) => hill((x + i / 512) / 2 ** z, (y + j / 512) / 2 ** z));
  const z = gunzipSync(Buffer.from(await bake({ lat, lon }, { margin: 1500, far: false, land: 'FR' }, { plan: async () => empty, bytes: async () => assert.fail('no bytes to fetch'), dem })));
  const w = S.decode(z.buffer.slice(z.byteOffset, z.byteOffset + z.length));
  const s = S.build(w, R.build('near', lat.map((la, i) => ({ lat: la, lon: lon[i], ele: 700 })), { smooth: 0 }), { detail: 1 });
  // The corners of the grid as drawn, each as high as it lies on top; and the longest side of a triangle from each to the next along x and y.
  const { near: g } = w, at = new Map(), sides = [];
  const cell = v => [(v[0] - g.x0) / g.cell - 0.5, (g.y1 - v[1]) / g.cell - 0.5], on = c => c.every(q => Math.abs(q - Math.round(q)) < 1e-3), key = c => c.map(Math.round).join();
  for (const [, n] of triangles(s, 'near')) {
    const t = [0, 1, 2].map(k => [...s.pos.subarray(s.idx[n + k] * 3, s.idx[n + k] * 3 + 3)]), c = t.map(cell);
    if (!c.every(on) || new Set(c.map(key)).size < 3) continue;
    t.forEach((v, k) => at.set(key(c[k]), Math.max(v[2], at.get(key(c[k])) ?? -Infinity)));
    for (let k = 0; k < 3; k++) { const a = c[k].map(Math.round), b = c[(k + 1) % 3].map(Math.round); if ((a[0] === b[0]) !== (a[1] === b[1])) sides.push([a, b]); }
  }
  let met = 0;
  for (const [a, b] of sides) {
    const l = Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
    for (let k = 1; k < l; k++) {
      const h = at.get(key([0, 1].map(q => a[q] + ((b[q] - a[q]) * k) / l)));
      if (h === undefined) continue;
      met++;
      const line = at.get(key(a)) + ((at.get(key(b)) - at.get(key(a))) * k) / l;
      assert.ok(Math.abs(h - line) < 0.02, `a crack of ${(h - line).toFixed(2)} m at cell ${a} to ${b}`);
    }
  }
  assert.ok(met > 100, `${met} corners where a fine tile meets a coarser one`);
});

// Mountains 2 km high, their ridges 15 km apart, the same at every zoom,
// their valleys 50 m above the sea. Round them the far ground, and round
// that the far view: the view leaves no gap round the far ground, none half
// way out, where its cells become two by two, and none near its edge; and
// where those meet, each corner on the edge of a two by two cell lies on
// the line along it, so no crack shows. Where it reaches in under the far
// ground it stays under it, from 100 m in from the far ground's last row,
// and in those 100 m within 10 m of it: under a step of the depth there
// (some 25 m at 25 km). And it is of the land, not of the sea its lowered
// corners lie below. (Of the triangles of
// the far meshes, those of the far view's are of cells of 500 m and more,
// the far ground's of 200 m.)
test('the far view reaches round the far ground, without a gap or a crack', async () => {
  const lat = Array.from({ length: 60 }, (_, i) => 45.1 + i * 9e-5), lon = lat.map(() => 6.1);
  const hill = (u, v) => 1050 + 1000 * Math.sin(u * 2 ** 14) * Math.cos(v * 2 ** 14);
  const empty = { schema: [{ 4: 'schema', 5: 0 }], files: [], groups: [] };
  const dem = async (z, x, y) => tile((i, j) => hill((x + i / 512) / 2 ** z, (y + j / 512) / 2 ** z));
  const sources = { plan: async () => empty, bytes: async () => assert.fail('no bytes to fetch'), dem, cover: async () => null };
  const z = gunzipSync(Buffer.from(await bake({ lat, lon }, { margin: 100, far: true, land: 'FR' }, sources)));
  const w = S.decode(z.buffer.slice(z.byteOffset, z.byteOffset + z.length));
  const r = R.build('far', lat.map((la, i) => ({ lat: la, lon: lon[i], ele: 1500 })), { smooth: 0 });
  const s = S.build(w, r, { detail: 0 });
  // The view's triangles, by the km squares they reach into; its corners' heights.
  const tris = [], by = new Map(), at = new Map(), key = (x, y) => `${Math.round(x)},${Math.round(y)}`, km = v => Math.floor(v / 1000);
  const ground = new Map();
  for (const [, n] of triangles(s, 'far')) {
    const t = [0, 1, 2].map(k => [...s.pos.subarray(s.idx[n + k] * 3, s.idx[n + k] * 3 + 3)]);
    const xs = t.map(c => c[0]), ys = t.map(c => c[1]);
    if (Math.max(...xs) - Math.min(...xs) < w.view.cell - 1) { // the far ground's, 400 m at most
      for (const [x, y] of t) ground.set(`${km(x)},${km(y)}`, [...(ground.get(`${km(x)},${km(y)}`) ?? []), t]);
      continue;
    }
    for (let k = 0; k < 3; k++) assert.ok(matOf(s, s.idx[n + k]) > 0, `the sea at ${t[k].map(Math.round)}`);
    tris.push(t);
    for (const [x, y, h] of t) at.set(key(x, y), h);
    for (let i = km(Math.min(...xs)); i <= km(Math.max(...xs)); i++) for (let j = km(Math.min(...ys)); j <= km(Math.max(...ys)); j++) {
      if (!by.has(`${i},${j}`)) by.set(`${i},${j}`, []);
      by.get(`${i},${j}`).push(t);
    }
  }
  // Each point of a square round the middle lies in a triangle of the view.
  const inside = (t, x, y) => {
    const d = k => (t[(k + 1) % 3][0] - t[k][0]) * (y - t[k][1]) - (t[(k + 1) % 3][1] - t[k][1]) * (x - t[k][0]);
    const a = d(0), b = d(1), c = d(2);
    return (a >= -1e-6 && b >= -1e-6 && c >= -1e-6) || (a <= 1e-6 && b <= 1e-6 && c <= 1e-6);
  };
  const mid = [w.far.x0 + (w.far.w * w.far.cell) / 2, w.far.y1 - (w.far.h * w.far.cell) / 2];
  for (const half of [(w.far.w * w.far.cell) / 2 + 100, (w.view.w * w.view.cell) / 4 + 300, (w.view.w * w.view.cell) / 2 - 1500]) {
    for (let a = -half; a < half; a += 250) {
      for (const [x, y] of [[a, -half], [half, a], [-a, half], [-half, -a]]) {
        const p = [mid[0] + x, mid[1] + y];
        assert.ok((by.get(`${km(p[0])},${km(p[1])}`) ?? []).some(t => inside(t, ...p)), `a gap at ${p.map(Math.round)}, ${Math.round(half)} m out`);
      }
    }
  }
  // A two by two cell's sides: where a corner of its smaller neighbours lies
  // on one, it lies on the line between that side's ends.
  let met = 0;
  for (const t of tris) for (let k = 0; k < 3; k++) {
    const [a, b] = [t[k], t[(k + 1) % 3]];
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) !== 2 * w.view.cell) continue;
    const h = at.get(key((a[0] + b[0]) / 2, (a[1] + b[1]) / 2));
    if (h === undefined) continue;
    met++;
    assert.ok(Math.abs(h - (a[2] + b[2]) / 2) < 0.01, `a crack of ${(h - (a[2] + b[2]) / 2).toFixed(2)} m at ${a.map(Math.round)}`);
  }
  assert.ok(met > 100, `${met} corners where the two by two cells meet the others`);
  // In from the far ground's last row, 100 m in from its square's edge, by e m.
  const height = (t, x, y) => {
    const [[ax, ay, az], [bx, by_, bz], [cx, cy, cz]] = t, d = (by_ - cy) * (ax - cx) + (cx - bx) * (ay - cy);
    const u = ((by_ - cy) * (x - cx) + (cx - bx) * (y - cy)) / d, v = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / d;
    return u * az + v * bz + (1 - u - v) * cz;
  };
  let under = 0;
  for (const e of [5, 100]) {
    const half = (w.far.w * w.far.cell) / 2 - 100 - e;
    for (let a = -half; a < half; a += 50) {
      for (const [x, y] of [[a, -half], [half, a], [-a, half], [-half, -a]]) {
        const p = [mid[0] + x, mid[1] + y], k = `${km(p[0])},${km(p[1])}`;
        const v = (by.get(k) ?? []).find(t => inside(t, ...p)), g = (ground.get(k) ?? []).find(t => inside(t, ...p));
        if (!v || !g) continue;
        under++;
        assert.ok(height(v, ...p) < height(g, ...p) + (e < 100 ? 10 : 0), `the view over the far ground at ${p.map(Math.round)}`);
      }
    }
  }
  assert.ok(under > 1000, `${under} points where the view lies under the far ground`);
});

// Where the route is on a bridge, as scenery.js has it: over water, and on
// from there as long as it is 3 m or more over the land (which stays, under
// the deck). A function of d.
function bridged({ world, route }) {
  const kx = M * Math.cos((world.lat0 * Math.PI) / 180), step = 25;
  const n = Math.floor(route.total / step) + 1, on = new Uint8Array(n), high = new Uint8Array(n);
  for (let k = 0; k < n; k++) {
    const p = R.at(route, k * step), x = (p.lon - world.lon0) * kx, y = (p.lat - world.lat0) * M;
    on[k] = WET.has(world.cls.nearest(x, y)) ? 1 : 0;
    high[k] = world.near.inside(x, y) && p.ele - world.near.at(x, y) >= 3 ? 1 : 0;
  }
  for (let k = 1; k < n; k++) if (high[k] && on[k - 1]) on[k] = 1;
  for (let k = n - 2; k >= 0; k--) if (high[k] && on[k + 1]) on[k] = 1;
  return d => on[Math.min(n - 1, Math.round(d / step))] === 1;
}

// The height map lies under the route: it is moved to the road's height
// round it, but not by tens of metres; a bridge may stand high (the Golden
// Gate's deck 65 m up).
function liesUnder(w, id) {
  const { world, route } = w, kx = M * Math.cos((world.lat0 * Math.PI) / 180), bridge = bridged(w);
  let worst = 0;
  for (let d = 0; d < route.total; d += 250) {
    const p = R.at(route, d);
    const x = (p.lon - world.lon0) * kx, y = (p.lat - world.lat0) * M;
    assert.ok(world.near.inside(x, y), `${id}: d ${d} is in the world`);
    // As high as the map has it, there or 30 m from it, a cell of what the map is made of: on a cliff the two lie that far apart
    // (Sa Calobra, Chapman's Peak).
    const off = (a, b) => Math.abs(world.near.at(x + a, y + b) - p.ele);
    if (!bridge(d)) worst = Math.max(worst, Math.min(off(0, 0), ...Array.from({ length: 8 }, (_, k) => off(30 * Math.cos((k * Math.PI) / 4), 30 * Math.sin((k * Math.PI) / 4)))));
  }
  assert.ok(worst < 30, `${id}: the height map is off the road by ${worst.toFixed(1)} m somewhere`);
}

// Every triangle in one run of its kind, each block holding its own.
function inBlocks(s, id) {
  const nv = s.pos.length / 3;
  assert.ok(s.idx.every(i => i < nv));
  let at = 0;
  for (const kind of [...S.KINDS, 'deco']) {
    const r = s.runs[kind], boxes = kind === 'deco' ? s.decos : s.boxes;
    for (let i = 0; i < r.length; i += 3) {
      assert.equal(r[i + 1], at, `${id}: ${kind} runs on`);
      at += r[i + 2];
      const box = boxes.subarray(r[i] * 6, r[i] * 6 + 6);
      for (let k = r[i + 1]; k < r[i + 1] + r[i + 2]; k += 97) {
        const v = s.idx[k] * 3;
        for (let c = 0; c < 3; c++) assert.ok(s.pos[v + c] >= box[c] - 1e-3 && s.pos[v + c] <= box[c + 3] + 1e-3, `${id}: ${kind}: a corner outside its block`);
      }
    }
  }
  assert.equal(at, s.idx.length);
  for (const kind of S.TREES) {
    let n = 0;
    for (let i = 0; i < s.runs[kind].length; i += 3) { assert.equal(s.runs[kind][i + 1], n); n += s.runs[kind][i + 2]; }
    assert.equal(n * 8, s.trees[kind].length);
  }
}

// The ground is cut to the road: as high, and never through it, also in a
// hairpin, off m either side of the middle. Water keeps its own height,
// under a bridge, as does the land, and in a hairpin the leg above hangs over the ground kept
// under the one below (the Stelvio has 44 of them).
const WET = new Set([8, 9]); // water and sea, as scenery.js numbers its classes
function cutTo(s, { world, route }, id, off = 3) {
  const g = new S.Ground(s.ground, s.ground.data), place = S.placer(route, s.lat0, s.lon0);
  const bends = S.hairpins(route).map(b => b.d), bridge = bridged({ world, route });
  let close = 0, all = 0;
  for (let d = 0; d < route.total; d += 5) {
    const p = place(d), side = R.widthAt(route, d) < 2 ? 1 : off; // a trail is no wider
    for (const o of [-side, -side / 2, 0, side / 2, side]) {
      const x = p.x + Math.cos(p.dir) * o, y = p.y - Math.sin(p.dir) * o, z = g.at(x, y);
      assert.ok(z <= p.z + 0.08, `${id}: the ground through the road (drawn 0.1 m up) at ${d} m: ${(z - p.z).toFixed(2)} m`);
      if (WET.has(world.cls.nearest(x, y)) || bridge(d) || bends.some(b => Math.abs(b - d) < 120)) continue;
      all++;
      if (z > p.z - 1) close++;
    }
  }
  // Where the road is cut into a slope its sides (sides.js) lie over the ground, which stays under them.
  const least = region(world.style || 'nl').hill ? 0.25 : 0.7;
  assert.ok(close / all > least, `${id}: the ground near the road's height at ${Math.round((close / all) * 100)}%`);
}

// No house stands on the road, though the map has some a few metres off:
// nothing within `by` m of its middle stands higher than the road (nor over a
// narrower one, but for the corner of an eave at its edge), but a
// beam 4 m or more over a bridge's deck (the Golden Gate's between the legs
// of a tower), or over the passage through a building (the Rijksmuseum's). Few are left out: one in 40 (in the City of London, of large blocks with streets through them), or one where there are few (the
// Hotel Belvédère on the Furka, with the road round it in a hairpin).
function noHouseOn(s, w, id, by = 3.5) {
  const { route } = w, place = S.placer(route, s.lat0, s.lon0), bridge = bridged(w);
  const cells = new Map();
  for (let d = 0; d < route.total; d += 2) { const p = { ...place(d), d }, k = `${Math.floor(p.x / 10)},${Math.floor(p.y / 10)}`; (cells.get(k) || cells.set(k, []).get(k)).push(p); }
  // Nor over a road where ours passes over itself (Sa Calobra).
  const above = p => [-1, 0, 1].some(a => [-1, 0, 1].some(b => cells.get(`${Math.floor(p.x / 10) + a},${Math.floor(p.y / 10) + b}`)?.some(q => q.z > p.z + 4)));
  const passages = LANDMARKS.filter(l => l.dress?.through).map(({ at: [lat, lon], dress }) => [(lon - s.lon0) * M * Math.cos((s.lat0 * Math.PI) / 180), (lat - s.lat0) * M, dress.r]);
  const passage = p => passages.some(([x, y, r]) => Math.hypot(p.x - x, p.y - y) < r);
  const seen = new Set();
  for (const [, n] of triangles(s, 'near')) for (let k = 0; k < 3; k++) {
    const v = s.idx[n + k];
    if (seen.has(v)) continue;
    seen.add(v);
    const x = s.pos[v * 3], y = s.pos[v * 3 + 1], z = s.pos[v * 3 + 2], gx = Math.floor(x / 10), gy = Math.floor(y / 10);
    for (let a = gx - 1; a <= gx + 1; a++) for (let b = gy - 1; b <= gy + 1; b++) for (const p of cells.get(`${a},${b}`) || []) {
      const off = Math.hypot(p.x - x, p.y - y);
      assert.ok(off >= by || z <= p.z + 0.5 || off >= narrow(route, p.d) / 2 - 0.2 || (z >= p.z + 4 && (bridge(p.d) || above(p) || passage(p))), `${id}: something ${(z - p.z).toFixed(1)} m high on the road at ${Math.round(p.x)}, ${Math.round(p.y)}`);
    }
  }
  assert.ok(s.stats.houses.left <= Math.max(1, s.stats.houses.kept / 40), `${id}: ${JSON.stringify(s.stats.houses)}`);
}

// How wide our road is where it is narrowest within 20 m, m.
const narrow = (route, d) => Math.min(...[-20, 0, 20].map(e => R.widthAt(route, Math.min(route.total, Math.max(0, d + e)))));

// How high the triangle from s.idx[n] on is at (x, y); NaN beside it.
function heightIn(s, n, x, y) {
  const [A, B, C] = [0, 1, 2].map(k => s.idx[n + k] * 3), P = s.pos, [ax, ay, bx, by, cx, cy] = [P[A], P[A + 1], P[B], P[B + 1], P[C], P[C + 1]];
  const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax), u = ((bx - x) * (cy - y) - (by - y) * (cx - x)) / area, v = ((cx - x) * (ay - y) - (cy - y) * (ax - x)) / area;
  return Math.abs(area) > 1e-7 && u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6 ? u * P[A + 2] + v * P[B + 2] + (1 - u - v) * P[C + 2] : NaN;
}

// The ground is whole beside our road: seen from above there is something at every half metre within 14 m of it; and none of it lies over
// the road itself, 1 m to each side of its middle (on a trail as far as one rides), nor stands beside it as a needle, over the road and 4 m over every corner next to it.
const LAND = new Set(['grass', 'meadow', 'field', 'forest', 'heath', 'sand', 'rock', 'snow', 'marsh', 'soil', 'verge'].map(name => S.MATERIALS.findIndex(m => m.name === name) + 1));
function noHoles(s, { route }, id) {
  const Q = 0.5, OUT = 14, BY = 32, place = S.placer(route, s.lat0, s.lon0), key = (i, j) => i * 4194304 + j, close = new Set(), bare = new Map(), lane = new Map(), tall = new Map();
  place.lift = d => liftAt(s, d);
  for (let d = 2; d < route.total - 2; d += Q) {
    const p = place(d), ca = Math.cos(p.dir), sa = Math.sin(p.dir), half = Math.min(1, leewayAt(s, route, d));
    for (let o = -OUT; o <= OUT; o += Q) {
      const at = key(Math.floor((p.x + ca * o) / Q), Math.floor((p.y - sa * o) / Q));
      bare.set(at, d);
      close.add(key(Math.floor((p.x + ca * o) / Q / BY), Math.floor((p.y - sa * o) / Q / BY)));
      tall.set(at, { d, z: p.z, corners: new Map() });
      if (Math.abs(o) <= half) lane.set(at, { d, z: p.z, land: -Infinity, road: -Infinity });
    }
  }
  for (const kind of ['road', 'near', 'deco']) for (const [, n] of triangles(s, kind)) {
    // Rock in what is drawn only near is a loose stone, no land.
    if (kind === 'deco' && s.mat[s.idx[n] * 4] === MAT.rock) continue;
    const [A, B, C] = [0, 1, 2].map(k => s.idx[n + k] * 3), P = s.pos, ax = P[A], ay = P[A + 1], bx = P[B], by = P[B + 1], cx = P[C], cy = P[C + 1];
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(area) < 1e-7) continue;
    if (LAND.has(s.mat[s.idx[n] * 4])) [A, B, C].forEach((a, t, all) => {
      const on = tall.get(key(Math.floor(P[a] / Q), Math.floor(P[a + 1] / Q))), name = `${P[a].toFixed(1)} ${P[a + 1].toFixed(1)}`;
      const next = all.filter(b => Math.hypot(P[b] - P[a], P[b + 1] - P[a + 1]) > 0.5).map(b => P[b + 2]);
      if (on && next.length && P[a + 2] > on.z + 1) on.corners.set(name, Math.min(on.corners.get(name) ?? Infinity, P[a + 2] - Math.max(...next)));
      if (on) on.top = Math.max(on.top ?? -Infinity, P[a + 2]);
    });
    // Its squares, those of 16 m that lie by our road alone.
    const [i0, i1, j0, j1] = [Math.min(ax, bx, cx), Math.max(ax, bx, cx), Math.min(ay, by, cy), Math.max(ay, by, cy)].map(v => Math.floor(v / Q)), of = LAND.has(s.mat[s.idx[n] * 4]) ? 'land' : 'road';
    for (let u = Math.floor(i0 / BY); u <= i1 / BY; u++) for (let v = Math.floor(j0 / BY); v <= j1 / BY; v++) if (close.has(key(u, v)))
      for (let i = Math.max(i0, u * BY); i <= Math.min(i1, u * BY + BY - 1); i++) for (let j = Math.max(j0, v * BY); j <= Math.min(j1, v * BY + BY - 1); j++) {
        const k = key(i, j), on = lane.get(k);
        if (!bare.has(k) && !on) continue;
        const x = (i + 0.5) * Q, y = (j + 0.5) * Q;
        let z = heightIn(s, n, x, y);
        // A hairline between two edges is no hole: 3 cm from here there is one.
        if (z !== z) {
          const dx = (ax + bx + cx) / 3 - x, dy = (ay + by + cy) / 3 - y, m = Math.hypot(dx, dy) / 0.03;
          z = heightIn(s, n, x + dx / m, y + dy / m);
        }
        if (z !== z) continue;
        bare.delete(k);
        if (on && z > on[of] && z < on.z + 1.5) on[of] = z;
      }
  }
  const under = [...lane.values()].filter(on => on.land > on.road);
  // Not one under our road or a bank's face, where nobody sees its top, nor one beside a corner as high that is none: a bank's end, a rock's edge.
  const stands = on => on && [...on.corners.values()].some(up => up <= 4), round = [-1, 0, 1].flatMap(i => [-1, 0, 1].map(j => key(i, j)));
  const needles = [...tall].filter(([k, on]) => on.corners.size && !round.some(q => stands(tall.get(k + q)) && tall.get(k + q).top > on.top - 1)).filter(([k, on]) => {
    const x = (Math.floor(k / 4194304 + 0.5) + 0.5) * Q, y = (k - Math.floor(k / 4194304 + 0.5) * 4194304 + 0.5) * Q;
    for (const kind of ['road', 'near']) for (const [, n] of triangles(s, kind)) if (heightIn(s, n, x, y) > on.top + 0.1) return false;
    return true;
  }).map(([, on]) => on);
  assert.equal(needles.length, 0, `${id}: a needle of land at ${needles[0]?.d} m`);
  assert.ok(under.length < 4, `${id}: land over our road at ${under.length} places, the first at ${under[0]?.d} m`);
  assert.ok(bare.size < 4, `${id}: ${bare.size} holes, the first at ${[...bare.values()][0]} m`);
}

// What cannot be, as a road that ends in the air or a rail across a lane: no more of it than each route has, as
// `node test/odd.mjs` gives it, and 1 for chance; not named: none. Who solves some lowers its number. Of the map of December 2026:
// another month's (routes/bake.mjs, release) can have a little more of it, or less.
const MOST = {
  amsterdam: 24.9, groesbeek: 12.7, paris: 5.5, fleche: 5.1, liege: 14, london: 7.5, oosterschelde: 10.8, bollenstreek: 2.4, drenthe: 0.9, huez: 13.3,
  amstel: 4.5, depanne: 2.8, copenhagen: 8.9, vevey: 31.2, kotor: 13.3, freiburg: 2.4, trollstigen: 3.1, edelweiss: 2.2, tatra: 1.5, sanremo: 28.9,
  rome: 7.3, ghisallo: 8.7, girona: 2.8, prato: 21.3, reis: 31, madrid: 0.5, campo: 7.1, sintra: 2.7, sella: 3.8, teide: 3, riosa: 1.9, sunmoon: 17.1,
  hafeet: 7.3, kigali2025: 2, asmara: 4.5, capetown: 2.1, singapore: 6.4, rio: 38.7, borabora: 0.6, bogota: 7.8, mexico: 2.1, marin: 10.7,
  antigua: 0.5, rotorua: 1.5, mclaren: 4.6, saipan: 0.9, farellones: 2.7, bariloche: 1.3, maras: 1.9, montreal: 0.8, netcha: 1.4, ronde: 0.6,
  veluwe: 2.7, veluwezoom: 1.2, velodrome: 1.1, muur: 1.5,
};
function noMoreOdd(W, id) {
  const found = odd(W, undefined, NEAR), much = heavy(found), most = MOST[id] || 0;
  assert.ok(much <= most + 1, `${id}: ${much.toFixed(1)} is more than ${most}: ${found.slice(0, 5).map(f => `${f.law} at ${f.d} m, ${f.off} m: ${f.what}`).join('; ')}`);
}

// Nothing stands on a road, ours or the map's within 60 m of it: no post,
// lamp, tree, house, wall, sign, car or person. The roads: what is drawn of a
// road's materials, facing up, in squares of 0.5 m, those whole in it (so half a
// metre in from its edge). On one stands what reaches from 0.4 m to 2.5 m over it.
const PAVING = new Set(['asphalt', 'setts', 'clinkers', 'gravel'].map(name => S.MATERIALS.findIndex(m => m.name === name) + 1));
function nothingOnRoads(s, { route }, id) {
  const Q = 0.5, place = S.placer(route, s.lat0, s.lon0), close = new Set(), top = new Map(), key = (i, j) => i * 1048576 + j;
  for (let d = 0; d < route.total; d += 10) { const p = place(d); for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) close.add(key(Math.floor(p.x / 20) + i, Math.floor(p.y / 20) + j)); }
  const P = i => [s.pos[i * 3], s.pos[i * 3 + 1], s.pos[i * 3 + 2]];
  for (const [, n] of triangles(s, 'road')) {
    const v = [0, 1, 2].map(k => s.idx[n + k]);
    if (!v.every(i => PAVING.has(s.mat[i * 4]) && s.mat[i * 4 + 3] >= 3 && S.unpacked(s.nrm[i])[2] > 0.85)) continue;
    const [a, b, c] = v.map(P), area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (Math.abs(area) < 1e-4 || !close.has(key(Math.floor(a[0] / 20), Math.floor(a[1] / 20)))) continue;
    for (let i = Math.floor(Math.min(a[0], b[0], c[0]) / Q); i <= Math.max(a[0], b[0], c[0]) / Q; i++) for (let j = Math.floor(Math.min(a[1], b[1], c[1]) / Q); j <= Math.max(a[1], b[1], c[1]) / Q; j++) {
      const x = (i + 0.5) * Q, y = (j + 0.5) * Q, u = ((b[0] - x) * (c[1] - y) - (b[1] - y) * (c[0] - x)) / area, w = ((c[0] - x) * (a[1] - y) - (c[1] - y) * (a[0] - x)) / area;
      if (u >= 0 && w >= 0 && u + w <= 1) top.set(key(i, j), u * a[2] + w * b[2] + (1 - u - w) * c[2]);
    }
  }
  // The road's height under (x, y) where there is one within 1.5 m of z (a bridge is no road of what is under it).
  const on = (x, y, z) => {
    const i = Math.floor(x / Q), j = Math.floor(y / Q);
    for (const [a, b] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) if (!top.has(key(i + a, j + b))) return null;
    const h = top.get(key(i, j));
    return z === undefined || Math.abs(h - z) < 1.5 ? h : null;
  };
  const found = [], say = (what, x, y, z) => { let best = 0, far = Infinity; for (let d = 0; d < route.total; d += 5) { const p = place(d), e = Math.hypot(p.x - x, p.y - y); if (e < far) { far = e; best = d; } } found.push(`${what} at ${best} m, ${far.toFixed(1)} m from our middle, ${z.toFixed(1)} m over the road`); };
  for (const kind of S.TREES) for (let i = 0; i < s.trees[kind].length; i += 8) { const [x, y] = s.trees[kind].subarray(i, i + 2); if (on(x, y, s.trees[kind][i + 2]) !== null) say(`a ${kind}`, x, y, 0); }
  for (const a of s.life.still) if (on(a.x, a.y, a.z) !== null) say(`a ${a.kind}`, a.x, a.y, 0);
  for (const g of s.signs) if (on(g.x, g.y, g.z) !== null) say(`a sign (${g.kind})`, g.x, g.y, 0);
  const seen = new Set();
  for (const kind of ['near', 'deco']) for (const [, n] of triangles(s, kind)) {
    const [x, y, z] = [0, 1, 2].map(k => (s.pos[s.idx[n] * 3 + k] + s.pos[s.idx[n + 1] * 3 + k] + s.pos[s.idx[n + 2] * 3 + k]) / 3), z0 = on(x, y);
    if (z0 === null || z - z0 < 0.4 || z - z0 > 2.5 || seen.has(key(Math.floor(x / 4), Math.floor(y / 4)))) continue;
    seen.add(key(Math.floor(x / 4), Math.floor(y / 4)));
    const of = s.mat[s.idx[n] * 4];
    say(`${of >= FRONT_AT ? 'a wall of a house' : S.MATERIALS[of - 1]?.name || 'something plain'} (${kind})`, x, y, z - z0);
  }
  return found;
}

test('the Alpe world: under its route, in blocks, cut to the road, no house on it', need('huez'), () => {
  const s = alpeBuilt();
  assert.equal(alpe.world.style, 'alps');
  liesUnder(alpe, 'alpe');
  inBlocks(s, 'alpe');
  cutTo(s, alpe, 'alpe');
  noHouseOn(s, alpe, 'alpe');
  nothingOnRoads(s, alpe, 'alpe');
  noHoles(s, alpe, 'alpe');
  assert.ok(s.stats.houses.moved > 0 && s.stats.houses.left < s.stats.houses.kept / 100, JSON.stringify(s.stats.houses));
});

// The script finds what cannot be where it is, and only there: four such things put in a quiet stretch of the Alpe's world.
test('a box in the air, a wall in the lane, a slab that ends over nothing and grass over the road are each found at their metre', need('huez'), () => {
  const D = metreAt(alpe.route, QUIET), W = S.raise(alpe.world, alpe.route, { span: [D - 300, D + 250] });
  const seen = () => odd(W, undefined, NEAR).map(f => ({ ...f, d: f.d - D })).filter(f => f.d > -120 && f.d < 170 && f.seen > 0.1).map(f => `${f.law} ${Math.round(f.d / 10) * 10}`);
  assert.deepEqual(seen(), []);
  const at = (d, off, up) => { const p = W.place(D + d); return [p.x + Math.cos(p.dir) * off, p.y - Math.sin(p.dir) * off, p.z + up, -p.dir]; }, grey = [120, 120, 120];
  const put = (d, off, up, kind, draw) => { const [x, y, z, ang] = at(d, off, up); draw(W.penAt(x, y, kind), x, y, z, ang); };
  const slab = of => (pen, x, y, z) => pen.flat([[x - 2, y - 2, z], [x + 2, y - 2, z], [x + 2, y + 2, z], [x - 2, y + 2, z]], grey, S.MATERIALS.findIndex(m => m.name === of) + 1);
  put(-100, -5, 4, 'near', (pen, x, y, z) => pen.box(x, y, z, 2, 2, 2, 0, grey));
  put(-20, 1, 0, 'road', (pen, x, y, z, ang) => pen.box(x, y, z, 2, 0.3, 1, ang, grey));
  put(60, 6, 3, 'road', slab('asphalt'));
  put(140, 0, 0.3, 'near', slab('grass'));
  assert.deepEqual([...new Set(seen())].sort(), ['across -20', 'ends 60', 'foot -100', 'foot 60', 'under 140']);
});

// A post at each whole kilometre from the top of its climb.
const posts = route => { const [foot, top] = climbOf(route); return Math.ceil((top - foot) / 1000) - 1; };
// What holds in every world, each checked on its own route.
for (const id of IDS) {
  test(`the world of ${id}: its region, country and signs, under its route, in blocks, cut to the road, no house on it`, () => {
    const w = load(id), W = S.raise(w.world, w.route), s = packWorld(W);
    // How it looks, as its region and its country have it (looks.js).
    assert.ok(REGIONS[w.world.style], `${id}: ${w.world.style}`);
    assert.equal(w.world.land, ROUTES.find(r => r.id === id).land, id);
    // The riders keep to the side of the road their country drives on, the
    // world as the ride screen (which reads routes.json) does; I ride, and
    // the camera with me, on that side of the middle of the road.
    const left = keepsLeft(ROUTES.find(r => r.id === id).land), keep = left ? -1 : 1;
    assert.equal(keepsLeft(w.world.land), left, `${id}: the world in ${w.world.land || 'no country'}`);
    // Down the middle of a road that is of one lane for most of the way.
    const wide = W.road.filter(p => p.k).map(p => p.q.w).sort((a, b) => a - b), lanes = wide[wide.length >> 1] > 4;
    assert.ok(lanes ? keep * s.lane > 0 : Math.abs(s.lane) < 0.2, `${id}: the path ${s.lane} m right of the middle`);
    const me = s.lane + keep * MINE;
    assert.ok(keep * me > 0, `${id}: I ride ${me.toFixed(2)} m right of the middle`);
    // However narrow it gets: each of us stays on the asphalt (where the
    // ground lies under the road), and no one jumps aside.
    // And the room the riders are told (bunch.js) is that asphalt.
    for (const side of [MINE, 0, -0.8, -1.6]) for (let d = 1; d < w.route.total; d += 4) {
      const [a, b] = [d - 1, d].map(e => S.pathAt(s, w.route, e, keep * side));
      assert.ok(Math.abs(b) <= s.leeway[Math.round(d / 2.5)] + 0.15 && Math.abs(a - b) < 0.11, `${id}: a rider ${b.toFixed(2)} m from the middle at ${d} m, a metre before ${a.toFixed(2)}`);
    }
    for (let d = 0; d < w.route.total; d += 50) {
      const { lo, hi, mid } = S.acrossAt(s, w.route, d);
      // As it is drawn: a link of a path between two tracks is narrow for some metres (Netcha, 750 m).
      const n = Math.round(R.place(w.route, d).x / 2.5), drawn = Math.min(...W.road.slice(Math.max(0, n - 8), n + 9).map(p => p.q.w));
      assert.ok(hi - lo > Math.min(1.5, drawn - 0.9) && lo <= mid && mid <= hi, `${id}: from ${lo} to ${hi} m at ${d} m`);
      near(S.pathAt(s, w.route, d, hi + 1), hi + s.lane, 1e-9);
      near(S.pathAt(s, w.route, d, lo - 1), lo + s.lane, 1e-9);
    }
    liesUnder(w, id);
    inBlocks(s, id);
    // Roads of 3 m to 7 m wide: on the narrowest.
    cutTo(s, w, id, 1.5);
    noHouseOn(s, w, id, 2.5);
    nothingOnRoads(s, w, id);
    noHoles(s, w, id);
    noMoreOdd(W, id);
    const want = new Set((JSON.parse(readFileSync(new URL(`../routes/${id}.json`, import.meta.url), 'utf8')).world.signs || '').split(' '));
    // A board at each hairpin of its climb, on the roads that have them (line.js), and a post every kilometre of that.
    const board = boardsOf(w.route), bends = s.signs.filter(g => g.kind === 'bend');
    assert.equal(bends.length, board ? numbered(w.route).length : 0, `${id}: a board at each hairpin, or none`);
    assert.ok(bends.every(g => g.look === board.look), `${id}: as there`);
    assert.equal(s.signs.filter(g => g.kind === 'km').length, want.has('km') ? posts(w.route) : 0, `${id}: km posts`);
    // The places it rides into, by name; the windmills of Zeeland, as tall
    // as the map has them.
    const towns = s.signs.filter(g => g.kind === 'town').map(g => g.name);
    for (const name of TOWNS[id] || []) assert.ok(towns.includes(name), `${id}: a sign for ${name} among ${towns}`);
    if (id === 'oosterschelde') {
      let tall = 0;
      const g = new S.Ground(s.ground, s.ground.data);
      for (const [, n] of triangles(s, 'near')) { const v = s.idx[n] * 3; if (s.pos[v + 2] - g.at(s.pos[v], s.pos[v + 1]) > 100) tall++; }
      assert.ok(tall > 100, `${id}: ${tall} triangles over 100 m up`);
    }
  });
}
const TOWNS = {
  groesbeek: ['Beek', 'Groesbeek', 'Plasmolen', 'Lent', 'Nijmegen'], amstel: ['Bemelen', 'Valkenburg'], ronde: ['Melden'], vevey: ['Cully'],
};

test('three levels of detail: low draws little that is small, high more than normal', need('amstel'), () => {
  const w = leg(load('amstel'), ...CAUBERG), tris = s => s.runs.deco.reduce((t, v, i) => t + (i % 3 === 2 ? v / 3 : 0), 0), fittings = s => s.stats.fittings;
  const [low, normal, high] = [0, 1, 2].map(detail => S.build(w.world, w.route, { detail }));
  assert.deepEqual([low.detail, normal.detail, high.detail], [0, 1, 2]);
  assert.equal(tris(low), 0, 'no hedges, wires or walls at the low detail');
  assert.ok(tris(normal) > 1000 && tris(high) > tris(normal) * 1.1, `${tris(high)} small triangles at the high detail, ${tris(normal)} at the normal`);
  // Windows, doors, lamps, fences: the houses by the route have windows also at the low detail.
  assert.ok(fittings(low) > 1000 && fittings(normal) > fittings(low) * 2 && fittings(high) > fittings(normal) * 1.1, [low, normal, high].map(fittings).join());
  const trees = s => Object.values(s.trees).reduce((t, a) => t + a.length / 8, 0);
  assert.ok(trees(high) > trees(normal) && trees(normal) >= trees(low), `trees ${trees(low)}, ${trees(normal)}, ${trees(high)}`);
  // The kinds of tree: more than the one of the low detail.
  assert.ok(Object.values(normal.trees).filter(a => a.length).length >= 4, Object.keys(normal.trees).join());
});

// A world keeps all its box has; of a dense town (Kigali)
// each detail builds the houses nearest the route, as many as LEVELS says:
// kept, or left where there was no room.
test('each detail builds as many houses as it says, of a world that has more', need('kigali2025'), () => {
  const w = load('kigali2025');
  assert.ok(w.world.houses.length > S.LEVELS[1].houses);
  for (const detail of [0, 1]) {
    const { kept, left } = S.build(w.world, w.route, { detail }).stats.houses;
    const more = kept + left - S.LEVELS[detail].houses;
    assert.ok(more >= 0 && more < 3, `detail ${detail}: ${more} more, a landmark or two at most`);
  }
});

test('the build tells each of its stages as it begins, in order; their shares make the whole', need('veluwezoom'), () => {
  const w = leg(load('veluwezoom'), ...POSBANK), told = [];
  S.build(w.world, w.route, { detail: 0, step: k => told.push(k) });
  assert.deepEqual(told, S.STAGES.map(([k]) => k));
  near(S.STAGES.reduce((t, [, share]) => t + share, 0), 1, 1e-9, 'the shares');
});

// The app paints only the pictures of what the build says there is
// (view/pictures.js): all that is in the world it hands over, nothing that is
// not, and most of it well before the end, so that nobody waits for it.
test('the build tells what its world has that a picture is made of', need('veluwezoom'), () => {
  const { world, route } = leg(load('veluwezoom'), ...POSBANK), told = {};
  for (const season of ['summer', 'winter']) {
    const w = S.build(world, route, { detail: 0, sky: { season, lat: world.lat0 }, step: (k, uses) => { told[k] = uses; } }), there = new Set();
    for (let i = 0; i < w.mat.length; i += 4) for (let k = 0; k < (w.mat[i + 3] < 3 ? 3 : 1); k++) if (w.mat[i + k]) there.add(w.mat[i + k]);
    assert.deepEqual(w.uses.mats, [...there].sort((a, b) => a - b));
    assert.deepEqual(w.uses.trees, Object.keys(w.trees).filter(k => w.trees[k].length));
    assert.equal(w.uses.bare.length > 0, season === 'winter');
    assert.ok(told.road.mats.length > 5 && told.things.mats.every(m => w.uses.mats.includes(m)) && !told.water.mats.length);
    assert.deepEqual(told.signs.trees, w.uses.trees, 'its trees, before the meshes are packed');
  }
});

// The pictures a model's corners have are those of its leaves and its bark;
// a tree that is bare has twigs for leaves.
test('a tree has the pictures of its leaves and its bark', () => {
  const of = (kind, bare) => { const s = new Set(); for (const level of [0, 1]) layersOf(model(kind, level, 1, bare), s); return [...s].map(i => S.SHEETS[i].name).sort(); };
  assert.deepEqual(of('birch', false), ['birch', 'birch-bark']);
  assert.deepEqual(of('birch', true), ['birch-bark', 'twigs']);
  assert.deepEqual(of('oak', false), ['bark', 'oak']);
  assert.deepEqual(of('pine', false), ['pine', 'pine-bark']);
});

// A lap up a stem and back down over it, past its own start, in which it bends a little: halfway it comes nearer to that than where it begins.
test('a lap that comes by its start once more on its way is drawn where its road is', () => {
  const k = 111195.08, corners = [[0, 0], [0, 600], [200, 600], [200, 400], [0, 400], [0, -300], [60, -300], [60, -240], [8, -240], [0, 0]];
  const r = R.build('stem', corners.map(([x, y]) => ({ lat: y / k, lon: x / k, ele: 10 })), { loop: true }), place = S.placer(r, 0, 0);
  for (let i = 0; i < r.n - 1; i++) {
    const p = place(i * r.step), off = Math.hypot(p.x - r.lon[i] * k, p.y - r.lat[i] * k);
    assert.ok(off < 20, `at ${Math.round(i * r.step)} m it is drawn ${off.toFixed(0)} m off`);
  }
});

// A lap that begins on a corner had a sample there that ran north, whichever way the road goes: its verge lay across our road at the start of the Flèche
// Wallonne, and who rode there turned aside.
test('every road runs the way it goes, metre by metre, also where a lap begins', () => {
  for (const p of ROADS) {
    const r = R.unpack(p), place = S.placer(r, r.lat[0], r.lon[0]);
    for (let d = 2; d < r.total - 2; d += 0.5) {
      const [a, q, b] = [place(d - 1), place(d), place(d + 1)], m = Math.hypot(b.x - a.x, b.y - a.y);
      if (m > 0.6) assert.ok(Math.cos(q.dir - Math.atan2(b.x - a.x, b.y - a.y)) > 0.87, `${p.id} at ${d} m`);
    }
  }
});

// On every road: who rides on, on whatever side of the middle, is drawn as far
// on, also where the road turns back on itself: at its end, at the seam of a lap
// that goes out and back, and halfway one (Posbank, 2.8 km).
test('where a road turns back on itself one rides round, from one side of it to the other, without a jump; so does the camera', () => {
  const laps = [], posbank = upAndDown();
  for (const p of [...ROADS, posbank]) {
    const r = Object.assign(R.unpack(p), { id: p.id }), place = S.placer(r, r.lat[0], r.lon[0]), T = r.total, at = new Set([place.turn(T, 40), p === posbank ? place.turn(T / 2, 40) : null]);
    at.delete(null);
    assert.ok(r.loop || at.has(T), `${p.id}: a road that ends, and nobody turns`);
    if (r.loop && at.has(T)) laps.push(p.id);
    if (p === posbank) assert.equal(at.size, 2, 'and the one halfway');
    place.keep = keepsLeft(p.land) ? -1 : 1;
    for (const e of at) for (const off of [2.35, 0.8, -0.3].map(x => x * place.keep)) {
      let was = null, cam = null;
      for (let d = e - 14; d < e + 14; d += 0.25) {
        const q = place.ride(d, off), c = S.camera(place, d, off, cam, 1 / 30, 0.3), seen = Math.atan2(q.x - c.x, q.y - c.y) - c.yaw;
        if (was) {
          const on = Math.hypot(q.x - was.x, q.y - was.y), turned = Math.acos(Math.min(1, Math.cos(q.dir - was.dir)));
          assert.ok(on < 0.5 && turned < 0.27, `${p.id}: ${on.toFixed(2)} m and ${turned.toFixed(2)} rad on for 0.25 m, at ${d}, ${off} m aside`);
          assert.ok(Math.hypot(c.x - cam.x, c.y - cam.y) < 0.5, `${p.id}: the camera jumps at ${d}`);
          assert.ok(Math.cos(seen) > 0.8 && Math.hypot(q.x - c.x, q.y - c.y) > (off * place.keep > 0.5 ? 2.5 : 1.5), `${p.id}: I am out of sight at ${(d - e).toFixed(1)}, ${off} m aside: ${seen.toFixed(2)} rad, ${Math.hypot(q.x - c.x, q.y - c.y).toFixed(1)} m`);
        }
        [was, cam] = [q, c];
      }
      // On the way back I keep to the same side as I see it: the other one.
      const a = place.ride(e - 6, off), b = place.ride(e + 6, off);
      if (Math.abs(off) > 1) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > 1.5 * Math.abs(off), `${p.id}: across`);
    }
  }
  assert.ok(laps.includes(posbank.id), `the laps that end so: ${laps}`);
  // Posbank there: as far on as ridden, where it stood still for 19 m.
  const r = R.unpack(posbank), place = S.placer(r, r.lat[0], r.lon[0]);
  const half = Math.round(r.total / 2);
  for (let d = half - 50; d < half + 40; d++) if (place.turn(d + 0.5, 1) === null) near(Math.hypot(place(d + 1).x - place(d).x, place(d + 1).y - place(d).y), 1, 0.15, `at ${d} m`);
});

// What hides me from the camera is not drawn of the trees and plants, and nothing else goes (camera.js's shownAt): along a
// straight road and round bends, from any place on it, the long grass and the tufts of its verge stay as the camera sees
// them go by, till they are out of the picture; what is between the camera and me goes, and what hangs right before the lens.
test('the plants beside the road stay in sight as one passes them; what hides me does not', () => {
  let seen = 0;
  for (const id of ['bollenstreek', 'groesbeek', 'prato']) {
    const p = ROADS.find(q => q.id === id), r = R.unpack(p), place = S.placer(r, r.lat[0], r.lon[0]);
    for (const off of [-1.6, 0, 1.6]) for (const from of [2000, 0.5 * r.total, r.total - 1500]) {
      let cam = null;
      for (let d = from; d < from + 120; d += 0.5) {
        cam = S.camera(place, d, off, cam, 0.06);
        const q = place.ride(d, off), up = z => cam.ground + (z - cam.ground) * S.EX - cam.z, me = [q.x - cam.x, q.y - cam.y, up(q.z) + 1.1], view = S.lens(cam, 960, 540);
        assert.ok(S.shownAt(me.map(v => v * 0.6), me) < 0.01 && S.shownAt(me.map(v => v * 0.15), me) < 0.01, 'what is between the camera and me');
        for (const b of [-7, -5, -3, -1, 0, 2]) for (const side of [-3, -2.3, 2.3, 3]) for (const high of [0, 0.5]) {
          const at = place(d + b), x = at.x + Math.cos(at.dir) * side, y = at.y - Math.sin(at.dir) * side, on = view.project(x, y, at.z);
          if (!on || on[0] < 0 || on[0] > 960 || on[1] < 0 || on[1] > 540) continue;
          seen++;
          const there = S.shownAt([x - cam.x, y - cam.y, up(at.z) + high], me);
          assert.ok(there > 0.9, `${id} at ${d}, I ${off} m aside: what is ${high} m high, ${b} m on and ${side} m aside, is ${there.toFixed(2)} there`);
        }
      }
    }
  }
  assert.ok(seen > 10000, `${seen} in the picture`);
  const me = [0, 7, -1.3];
  assert.ok(S.shownAt([0.6, 1.2, 0], me) < 0.01 && S.shownAt([1, 2.4, 0.4], me) > 0.95, 'what hangs before the lens, up to some 2.5 m of it');
  assert.ok(S.shownAt([0.2, 7.6, -1.3], me) > 0.99, 'and what is beyond me stays');
});

// The map gives a hairpin a few points, and its corner cut takes metres off the
// road there. All at one spot, riders all but stood still: on the inside of one
// on the Stelvio at 0.07 of their speed. And far from the
// middle of a tight bend one would stand still too, or fly round it.
test('round a tight bend riders go on at near the speed they ride, on its inside and on its outside', () => {
  for (const id of ['prato', 'vevey', 'riosa', 'fuji', 'kigali2025']) {
    const p = ROADS.find(p => p.id === id), r = R.unpack(p), place = S.placer(r, r.lat[0], r.lon[0]), keep = place.keep = keepsLeft(p.land) ? -1 : 1;
    const path = { lane: 1.1 * keep, leeway: S.leewayOf(place, new Float32Array(Math.ceil(r.total / 2.5) + 2).fill(3)) };
    for (const side of [-0.95, 0.75]) {
      let was = null;
      for (let d = 1; d < r.total; d++) {
        const q = place.ride(d, S.pathAt(path, r, d, keep * side)), on = was && place.turn(d, 8) === null ? Math.hypot(q.x - was.x, q.y - was.y) : 1;
        assert.ok(on > 0.33 && on < 1.6, `${id}: ${on.toFixed(2)} m on for 1 m at ${d}, ${side} m aside`);
        was = q;
      }
    }
    // On a wide road too no further from the middle of a bend than half its radius, or 0.8 m.
    const wide = S.leewayOf(place, new Float32Array(path.leeway.length).fill(9));
    for (let d = 3; d < r.total - 3; d += 2.5) {
      const bend = Math.abs(Math.atan2(Math.sin(place(d + 0.5).dir - place(d - 0.5).dir), Math.cos(place(d + 0.5).dir - place(d - 0.5).dir))), most = Math.min(wide[Math.floor(d / 2.5)], wide[Math.ceil(d / 2.5)]);
      assert.ok(place.turn(d, 8) !== null || most < Math.max(0.8, 0.5 / bend) + 0.3, `${id}: ${most.toFixed(1)} m aside at ${d}, a bend of ${(1 / bend).toFixed(1)} m`);
    }
  }
});

test('a straight road is drawn straight, whatever the rounding of its points', () => {
  // Points every 10 m along a straight line at 20° north of east, rounded to
  // 1e-5° as routes.json packs them (up to some 0.5 m off), and a corner of
  // 90° after 300 m.
  const M0 = 111195.08, kx = M0 * Math.cos((51 * Math.PI) / 180), u = [Math.cos(0.35), Math.sin(0.35)];
  const pts = [];
  for (let i = 0; i <= 30; i++) pts.push([i * 10 * u[0], i * 10 * u[1]]);
  for (let i = 1; i <= 30; i++) pts.push([300 * u[0] - i * 10 * u[1], 300 * u[1] + i * 10 * u[0]]);
  const round = v => Math.round(v * 1e5) / 1e5;
  const r = R.build('recht', pts.map(([x, y]) => ({ lat: round(51 + y / M0), lon: round(5.9 + x / kx), ele: 10 })), { smooth: 0 });
  const place = S.placer(r, 51, 5.9);
  // Straight: off the line from its start to the corner by a few cm, and
  // that line within the rounding of the map's.
  const a = place(5), b = place(285), L = Math.hypot(b.x - a.x, b.y - a.y), across = p => -p.x * u[1] + p.y * u[0];
  let off = 0, turn = 0;
  for (let d = 5; d < 285; d += 0.5) {
    const p = place(d), q = place(d + 0.5);
    off = Math.max(off, Math.abs(((p.x - a.x) * (b.y - a.y) - (p.y - a.y) * (b.x - a.x)) / L));
    turn = Math.max(turn, Math.abs(Math.atan2(Math.sin(q.dir - p.dir), Math.cos(q.dir - p.dir))));
  }
  assert.ok(off < 0.05, `${off.toFixed(2)} m off a straight line`);
  assert.ok(Math.abs(across(a)) < 0.6 && Math.abs(across(b)) < 0.6, `${across(a).toFixed(2)} m, ${across(b).toFixed(2)} m off the map's line`);
  assert.ok(turn < 0.002, `turns ${((turn * 180) / Math.PI).toFixed(2)}° in half a metre on the straight`);
  // The corner: round, with a radius of 8 m at least, so that a road of 7 m
  // does not fold over itself on its inside: some 3.3 m inside the map's,
  // and on along the new way.
  const cx = 300 * u[0], cy = 300 * u[1];
  const c = Math.min(...Array.from({ length: 200 }, (_, i) => { const p = place(250 + i * 0.5); return Math.hypot(p.x - cx, p.y - cy); }));
  assert.ok(c < 3.9 && c > 2.8, `the corner cut by ${c.toFixed(2)} m`);
  let bend = 0;
  for (let d = 270; d < 330; d += 0.5) { const p = place(d), q = place(d + 0.5); bend = Math.max(bend, Math.abs(Math.atan2(Math.sin(q.dir - p.dir), Math.cos(q.dir - p.dir)))); }
  assert.ok(0.5 / bend > 7.5, `a radius of ${(0.5 / bend).toFixed(1)} m in the corner`);
  const p = place(450);
  near((p.x - cx) * u[0] + (p.y - cy) * u[1], 0, 0.6, 'along the second leg');
});

test('a road that comes onto itself goes onto its first line over some metres, not at once', () => {
  // 300 m east, a square round, and along the first again, 1.1 m beside it as a map drawn by hand has it.
  const M0 = 111195.08, kx = M0 * Math.cos((51 * Math.PI) / 180), pts = [];
  const to = (x, y) => { const [a, b] = pts.at(-1) || [x, y], n = Math.max(1, Math.round(Math.hypot(x - a, y - b) / 10)); for (let i = 1; i <= n; i++) pts.push([a + ((x - a) * i) / n, b + ((y - b) * i) / n]); };
  for (const p of [[0, 0], [300, 0], [300, 200], [60, 200], [60, 30], [68, 1.1], [250, 1.1]]) to(...p);
  const place = S.placer(R.build('weer', pts.map(([x, y]) => ({ lat: 51 + y / M0, lon: 5.9 + x / kx, ele: 10 })), { smooth: 0 }), 51, 5.9);
  let far = 0;
  for (let d = 1; d < place.total; d += 0.5) { const a = place(d - 0.5), b = place(d); far = Math.max(far, Math.hypot(b.x - a.x, b.y - a.y)); }
  assert.ok(far < 0.62, `${far.toFixed(2)} m in half a metre`);
  near(place(place.total - 60).y, 0, 0.4, 'on its first line');
});

test('where our road passes over itself it is on a deck, and nothing of it stands on the road below nor on the one above: Sa Calobra', need('reis'), () => {
  const { world, route } = load('reis'), s = S.build(world, route), place = S.placer(route, s.lat0, s.lon0);
  assert.equal(s.stats.bridges.decks, 3, 'over a gully before the pass, and over itself on the way down and on the way up');
  // Under it, on the way up and over the whole lane, there is 4 m of air; and over it, where it climbs in a bend.
  let over = 0;
  for (const [from, to] of [[[39.83192, 2.81586], [39.83213, 2.81607]], [[39.83216, 2.81579], [39.83188, 2.81616]]].map(two => two.map(p => metreAt(route, p, 20000)))) for (let d = from; d <= to; d++) for (const off of [-2.5, 0, 2.5]) {
    const p = place(d), x = p.x + Math.cos(p.dir) * off, y = p.y - Math.sin(p.dir) * off;
    for (const kind of ['road', 'near']) for (const [blk, n] of triangles(s, kind)) {
      const o = blk * 6;
      if (s.boxes[o] > x || s.boxes[o + 3] < x || s.boxes[o + 1] > y || s.boxes[o + 4] < y) continue;
      const [A, B, C] = [0, 1, 2].map(k => s.pos.subarray(s.idx[n + k] * 3, s.idx[n + k] * 3 + 3)), e = (B[1] - C[1]) * (A[0] - C[0]) + (C[0] - B[0]) * (A[1] - C[1]);
      const u = ((B[1] - C[1]) * (x - C[0]) + (C[0] - B[0]) * (y - C[1])) / e, v = ((C[1] - A[1]) * (x - C[0]) + (A[0] - C[0]) * (y - C[1])) / e;
      if (!(u >= 0 && v >= 0 && u + v <= 1)) continue;
      const z = u * A[2] + v * B[2] + (1 - u - v) * C[2] - p.z;
      assert.ok(z < 0.15 || z > 4, `${z.toFixed(1)} m over the road at ${d} m, ${off} m right`);
      if (z > 4) over++;
    }
  }
  assert.ok(over > 5, `${over} times the deck over it`);
});

test('the Waalbrug is straight, and its roadway lies beside the cycle path', need('groesbeek'), () => {
  const nij = leg(load('groesbeek'), ...NIJMEGEN), place = S.placer(nij.route, nij.world.lat0, nij.world.lon0);
  const [from, to] = [[51.84966, 5.87229], [51.85206, 5.87106]].map(p => metreAt(nij.route, p)), a = place(from), b = place(to), L = Math.hypot(b.x - a.x, b.y - a.y);
  let off = 0;
  for (let d = from; d <= to; d += 1) { const p = place(d); off = Math.max(off, Math.abs(((p.x - a.x) * (b.y - a.y) - (p.y - a.y) * (b.x - a.x)) / L)); }
  assert.ok(off < 0.6, `${off.toFixed(2)} m off the straight line over the bridge`);
  // The cars' roadway on the deck beside the cycle path, over the Waalbrug and De Oversteek.
  const s = S.build(nij.world, nij.route);
  assert.ok(s.stats.bridges.shared > 900, JSON.stringify(s.stats.bridges));
});

test('a bridge is a deck on piers over the land, not a dike; an arch over the Waal', need('groesbeek', 'novemesto'), () => {
  const nij = leg(load('groesbeek'), ...NIJMEGEN), s = S.build(nij.world, nij.route), place = S.placer(nij.route, s.lat0, s.lon0);
  const g = new S.Ground(s.ground, s.ground.data);
  assert.equal(s.stats.bridges.arches, 2, `the Waalbrug and De Oversteek: ${JSON.stringify(s.stats.bridges)}`);
  assert.ok(s.stats.bridges.piers >= 10, JSON.stringify(s.stats.bridges));
  // On the Waalbrug over the bank to the south and over the river, and on De Oversteek.
  for (const d of [[51.84948, 5.87238], [51.85129, 5.87146], [51.85817, 5.84144]].map(p => metreAt(nij.route, p))) {
    const p = place(d);
    for (const off of [-8, 0, 8]) assert.ok(p.z - g.at(p.x + Math.cos(p.dir) * off, p.y - Math.sin(p.dir) * off) > 5, `ground ${off} m off the deck at ${d} m`);
  }
  for (const [id, w] of [['the Alpe', alpe], ['novemesto', load('novemesto')]]) {
    assert.equal(S.build(w.world, w.route).stats.bridges.decks, 0, `${id}: no bridges`);
  }
});

test('a bridge has its railings and a deck as wide as both roads in a hilly style too: the Golden Gate', need('marin'), () => {
  // The Marin Headlands are of a dry hilly style, with the mountain's walls and rails
  // off a bridge. On the Golden Gate the bikes' path and the cars' roadway
  // beside it share one deck, from railing to railing, each on its kerb, with no gap down to
  // the sea some 64 m below.
  const hh = leg(load('marin'), ...GOLDEN), s = S.build(hh.world, hh.route, { detail: 0 }), place = S.placer(hh.route, s.lat0, s.lon0);
  const P = v => [s.pos[v * 3], s.pos[v * 3 + 1], s.pos[v * 3 + 2]];
  // Each of the boxes that stand on it (fittings.js): where, and how high, m.
  const { box } = s.fits, view = new DataView(box.buffer, box.byteOffset), boxes = Array.from({ length: box.length / 32 }, (_, i) =>
    [view.getFloat32(i * 32, true), view.getFloat32(i * 32 + 4, true), view.getUint16(i * 32 + 16, true) / 200]);
  for (const d of [[37.81536, -122.47818], [37.81715, -122.47839], [37.82163, -122.47891]].map(p => metreAt(hh.route, p))) {
    const p = place(d), out = (off, z = 0) => [p.x + Math.cos(p.dir) * off, p.y - Math.sin(p.dir) * off, z];
    // The triangles of the road and its marks round here, from above: the highest at a spot.
    const tris = [];
    for (const kind of ['road', 'mark']) {
      for (const [, n] of triangles(s, kind)) {
        const t = [0, 1, 2].map(k => P(s.idx[n + k]));
        if (t.some(([x, y]) => Math.hypot(x - p.x, y - p.y) < 45)) tris.push(t);
      }
    }
    const top = ([x, y]) => {
      let best = -Infinity;
      for (const [A, B, C] of tris) {
        const det = (B[1] - C[1]) * (A[0] - C[0]) + (C[0] - B[0]) * (A[1] - C[1]);
        if (!det) continue;
        const a = ((B[1] - C[1]) * (x - C[0]) + (C[0] - B[0]) * (y - C[1])) / det, b = ((C[1] - A[1]) * (x - C[0]) + (A[0] - C[0]) * (y - C[1])) / det;
        if (a >= -1e-6 && b >= -1e-6 && a + b <= 1 + 1e-6) best = Math.max(best, a * A[2] + b * B[2] + (1 - a - b) * C[2]);
      }
      return best - p.z;
    };
    assert.ok(top(out(-2)) > 0.2, `${d} m: a kerb on our left`);
    assert.ok(boxes.some(([x, y, high]) => high > 0.8 && Math.hypot(x - out(-2)[0], y - out(-2)[1]) < 3.5), `${d} m: a railing on it`);
    // One deck, but for the steel rail between the path and the cars.
    const high = Array.from({ length: 24 }, (_, i) => i - 1).filter(off => Math.abs(top(out(off))) >= 0.3);
    assert.ok(high.length < 3 && high.every(off => off < 5 && top(out(off)) > 0 && top(out(off)) < 1.1), `${d} m: the deck ${high.map(off => `${off} m to the right at ${top(out(off)).toFixed(1)}`)}`);
  }
});

test('the towers of the Golden Gate stand as the map has their parts, 225 m up in orange, the path past their legs and under their beams', need('marin'), () => {
  // The map has each tower as some 22 parts, from the water to 225 m, in
  // International Orange; the path on the bridge runs round a leg of each,
  // within a metre of it. Drawn, each tower reaches its height in its
  // colour, and at a rider's head height nothing of it stands across the
  // path. The map's deck at the towers (slabs 2 m thick at 73 m, 11 m over
  // our path) is left out, as the road is the deck: nothing of the towers
  // lies over the path less than 15 m up. Their beams stand above that.
  const hh = leg(load('marin'), ...GOLDEN), s = S.build(hh.world, hh.route), place = S.placer(hh.route, s.lat0, s.lon0);
  const towers = hh.world.parts.filter(p => p[1] > 224).map(([r]) => [r.reduce((t, q) => t + q[0], 0) / r.length, r.reduce((t, q) => t + q[1], 0) / r.length]);
  assert.equal(towers.length, 4, 'two legs to each tower');
  const P = v => [s.pos[v * 3], s.pos[v * 3 + 1], s.pos[v * 3 + 2]];
  for (const [tx, ty] of towers) {
    let top = -1;
    for (const [, n] of triangles(s, 'near')) for (let k = 0; k < 3; k++) {
      const v = s.idx[n + k], [x, y, z] = P(v);
      if (Math.hypot(x - tx, y - ty) < 12 && (top < 0 || z > s.pos[top * 3 + 2])) top = v;
    }
    assert.ok(top >= 0, `a leg at ${tx.toFixed(0)}, ${ty.toFixed(0)}`);
    const z = s.pos[top * 3 + 2], [r, g, b] = s.col.subarray(top * 4, top * 4 + 3);
    near(z, 225, 3, 'the top of a leg');
    assert.ok(r > 1.8 * g && r > 2.5 * b, `the top of a leg in orange: ${r}, ${g}, ${b}`);
  }
  // The near triangles round the bridge, and the path across at head height
  // (1.5 m up, 1.5 m either side of the middle) every 2 m: nothing in it.
  const tris = [];
  for (const [, n] of triangles(s, 'near')) {
    const t = [0, 1, 2].map(k => P(s.idx[n + k]));
    if (t.some(([x, y]) => towers.some(([tx, ty]) => Math.hypot(x - tx, y - ty) < 60))) tris.push(t);
  }
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const cuts = (o, e, [A, B, C]) => {
    const e1 = sub(B, A), e2 = sub(C, A), h = crs(e, e2), det = dot(e1, h);
    if (Math.abs(det) < 1e-9) return false;
    const t0 = sub(o, A), u = dot(t0, h) / det, q = crs(t0, e1), v = dot(e, q) / det, t = dot(e2, q) / det;
    return u >= 0 && v >= 0 && u + v <= 1 && t >= 0 && t <= 1;
  };
  let checked = 0;
  for (let d = 0; d < hh.route.total; d += 2) {
    const p = place(d);
    if (!towers.some(([tx, ty]) => Math.hypot(p.x - tx, p.y - ty) < 40)) continue;
    checked++;
    const c = Math.cos(p.dir), sn = -Math.sin(p.dir), o = [p.x - c * 1.5, p.y - sn * 1.5, p.z + 1.5], e = [c * 3, sn * 3, 0];
    for (const t of tris) assert.ok(!cuts(o, e, t), `${d} m: something across the path at head height`);
    for (const off of [-1.2, 0, 1.2]) {
      const up = [p.x + c * off, p.y + sn * off, p.z + 0.5];
      for (const t of tris) assert.ok(!cuts(up, [0, 0, 14.5], t), `${d} m: something over the path less than 15 m up`);
    }
  }
  assert.ok(checked > 40, `${checked} places by the towers`);
  assert.equal(s.stats.parts.deck, 6, 'the deck at each tower: a slab between the legs and one round each leg');
});

test('the Golden Gate hangs from its cables over its towers, with no pier in the sea under it', need('marin'), () => {
  // Our deck runs through the map's two towers: a cable each side over
  // their tops, some 225 m up, sagging to a few metres over the deck in the
  // middle of the span between them, and nothing of the road's below the
  // deck there: the piers of a deck stand only beyond the cables' ends.
  const hh = leg(load('marin'), ...GOLDEN), s = S.build(hh.world, hh.route), place = S.placer(hh.route, s.lat0, s.lon0);
  assert.equal(s.stats.bridges.hung, 1, JSON.stringify(s.stats.bridges));
  const legs = hh.world.parts.filter(p => p[1] > 224).map(([r]) => [r.reduce((t, q) => t + q[0], 0) / r.length, r.reduce((t, q) => t + q[1], 0) / r.length]);
  const along = ([x, y]) => {
    let best = 0;
    for (let d = 0, bd = Infinity; d < hh.route.total; d += 5) { const p = place(d), dd = Math.hypot(p.x - x, p.y - y); if (dd < bd) { bd = dd; best = d; } }
    return best;
  };
  const ds = legs.map(along).sort((a, b) => a - b), mid = place((ds[0] + ds.at(-1)) / 2);
  const road = [];
  for (const [, n] of own(s, 'road')) for (let k = 0; k < 3; k++) road.push(s.pos.subarray(s.idx[n + k] * 3, s.idx[n + k] * 3 + 3));
  for (const [x, y] of legs) assert.ok(road.some(([vx, vy, vz]) => Math.hypot(vx - x, vy - y) < 20 && vz > 215), `a cable over the leg at ${x.toFixed(0)}, ${y.toFixed(0)}`);
  const here = road.filter(([x, y]) => Math.hypot(x - mid.x, y - mid.y) < 25);
  assert.ok(here.some(([, , z]) => z > mid.z + 1 && z < mid.z + 5), 'the cables low over the middle of the span');
  assert.ok(!here.some(([, , z]) => z < mid.z - 3), 'no pier under the middle of the span');
  // The cables end on pillars, which stand on the ground or in the sea, not in the air.
  const end = place(ds[0] - (ds.at(-1) - ds[0]) / 4), low = Math.min(...road.filter(([x, y]) => Math.hypot(x - end.x, y - end.y) < 30).map(([, , z]) => z));
  assert.ok(low < 10, `the cable's end stands ${low.toFixed(0)} m up`);
});

test('a railway bridge over our road stands 4 m clear of it, and no tree on a railway: Huy, Nijmegen\'s cycle path', need('fleche', 'groesbeek'), () => {
  // Where the railway crosses the street in Huy and the cycle path in
  // Nijmegen, the map has a bridge, on the ground beyond. Over the road there nothing lies
  // between it and RAIL_CLEAR (4 m) over it, give or take the road's slope,
  // but the deck does, over it. No tree stands within 2 m of a railway's
  // line, on a bridge or not: many stood there when only the
  // bridges were kept free.
  for (const [id, ...ends] of [['fleche', [50.51622, 5.23263], [50.51707, 5.23512]], ['groesbeek', [51.86243, 5.85864], [51.86204, 5.86091]]]) {
    const w = id === 'groesbeek' ? leg(load(id), ...NIJMEGEN) : load(id), W = S.raise(w.world, w.route), s = packWorld(W), place = S.placer(w.route, s.lat0, s.lon0), ps = [], [a, b] = ends.map(p => metreAt(w.route, p));
    for (let d = a; d <= b; d += 2) ps.push(Object.assign(place(d), { d }));
    const tris = [];
    for (const kind of ['road', 'mark', 'near']) for (const [, n] of triangles(s, kind)) {
      const t = [0, 1, 2].map(k => s.pos.subarray(s.idx[n + k] * 3, s.idx[n + k] * 3 + 3));
      if (t.some(([x, y]) => ps.some(p => Math.abs(x - p.x) < 40 && Math.abs(y - p.y) < 40))) tris.push(t);
    }
    let over = 0;
    for (const p of ps) for (const [A, B, C] of tris) {
      const det = (B[1] - C[1]) * (A[0] - C[0]) + (C[0] - B[0]) * (A[1] - C[1]);
      if (!det) continue;
      const u = ((B[1] - C[1]) * (p.x - C[0]) + (C[0] - B[0]) * (p.y - C[1])) / det, v = ((C[1] - A[1]) * (p.x - C[0]) + (A[0] - C[0]) * (p.y - C[1])) / det;
      if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
      const h = u * A[2] + v * B[2] + (1 - u - v) * C[2] - p.z;
      assert.ok(h < 0.3 || h > 3.8, `${id} at ${p.d} m: something ${h.toFixed(1)} m over the road`);
      if (h > 3.8 && h < 10) over++;
    }
    assert.ok(over > 0, `${id}: the railway's deck over the road`);
    // But what is out of use, which is grown over but for its bridges, and what runs in a tunnel (rails.js).
    const rails = W.tracks.filter(t => !t.gone || t.bridge).flatMap(({ pts }) => pts.slice(1).map((p, i) => [pts[i], p]));
    for (const kind of S.TREES) for (let i = 0; i < s.trees[kind].length; i += 8) {
      const [x, y] = s.trees[kind].subarray(i, i + 2);
      for (const [[ax, ay], [bx, by]] of rails) {
        if (x < Math.min(ax, bx) - 2 || x > Math.max(ax, bx) + 2 || y < Math.min(ay, by) - 2 || y > Math.max(ay, by) + 2) continue;
        const ex = bx - ax, ey = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey || 1)));
        assert.ok(Math.hypot(ax + ex * t - x, ay + ey * t - y) > 2, `${id}: a ${kind} on the railway at ${x.toFixed(0)}, ${y.toFixed(0)}`);
      }
    }
  }
});

test('no tree reaches through a bridge\'s deck: the Waalbrug, the Golden Gate', need('groesbeek', 'marin'), () => {
  // Of the trees that stand 3 m or more below our road where it runs on a
  // deck and reach higher than it, the crowns (KIND's wide)
  // keep 14 m off our road: beyond those decks, with the cars' roadway
  // beside ours. They stood through the Waalbrug's deck.
  for (const [id, ...ends] of [['groesbeek', [51.85257, 5.87078], [51.84824, 5.87305]], ['marin', ...GOLDEN]]) {
    const w = leg(load(id), ...(id === 'groesbeek' ? NIJMEGEN : GOLDEN)), s = S.build(w.world, w.route), place = S.placer(w.route, s.lat0, s.lon0), ps = [], [a, b] = ends.map(p => metreAt(w.route, p));
    for (let d = a; d <= b; d += 2) ps.push(place(d));
    for (const kind of S.TREES) for (let i = 0; i < s.trees[kind].length; i += 8) {
      const [x, y, z, size] = s.trees[kind].subarray(i, i + 4);
      let p = ps[0];
      for (const q of ps) if (Math.hypot(x - q.x, y - q.y) < Math.hypot(x - p.x, y - p.y)) p = q;
      if (z > p.z - 3 || z + size < p.z) continue;
      assert.ok(Math.hypot(x - p.x, y - p.y) - S.KIND[kind].wide * size > 14, `${id}: a ${kind} of ${size.toFixed(0)} m by our deck`);
    }
  }
});

// Each faces a stretch of the road before it, 15 to 80 m off, from which
// the riders see it on their way up.
test('the signs of a climb stand on its verge, not on the wall beyond it, facing the riders', need('huez', 'edelweiss'), () => {
  for (const id of ['alpe', 'edelweiss']) {
    const w = id === 'alpe' ? alpe : leg(load(id), ...GLOCKNER), s = id === 'alpe' ? alpeBuilt() : S.build(w.world, w.route), place = S.placer(w.route, s.lat0, s.lon0);
    const line = [];
    for (let d = 0; d < w.route.total; d += 1) line.push(place(d));
    for (const g of s.signs.filter(g => g.kind === 'bend' || g.kind === 'km')) {
      const far = line.map(p => Math.hypot(p.x - g.x, p.y - g.y)), off = Math.min(...far);
      assert.ok(off < 3.9, `${id}: a ${g.kind} sign ${off.toFixed(1)} m from the middle of the road`);
      // A post at its kilometre may stand just past a bend: along the road there.
      const faces = g.kind === 'km' ? Math.cos(g.dir - line[far.indexOf(off)].dir) > 0.9 : line.slice(0, far.indexOf(off)).some(p => {
        const far = Math.hypot(p.x - g.x, p.y - g.y);
        return far > 15 && far < 80 && -(Math.sin(g.dir) * (p.x - g.x) + Math.cos(g.dir) * (p.y - g.y)) / far > 0.9;
      });
      assert.ok(faces, `${id}: a ${g.kind} sign faces the riders`);
    }
  }
});

// The Alpe as if it lay in Japan, where one drives on the left: the group
// keeps left, as the mirror image of how it keeps right: each of us as far
// from the left edge as from the right (the road, the same in both, lies
// evenly about its line). The town signs stand on the left; the km posts too,
// but where the land falls away on one side only a post stands on the
// other, as before. A hairpin's board stays where it is seen.
test('where the country drives on the left, the riders keep left and their signs stand there', need('huez'), () => {
  assert.ok(keepsLeft('JP') && keepsLeft('ZA') && !keepsLeft('FR') && !keepsLeft(''));
  // A country as France, but keeping left: all else as it was.
  LANDS.XL = { ...LANDS.FR, left: true };
  const right = alpeBuilt(), left = S.build({ ...alpe.world, land: 'XL' }, alpe.route), place = S.placer(alpe.route, right.lat0, right.lon0);
  delete LANDS.XL;
  // The road and the world as they were.
  assert.equal(right.pos.length, left.pos.length);
  assert.ok(right.pos.every((v, i) => v === left.pos[i]), 'no corner moved');
  assert.ok(right.lane > 1, `${right.lane} m right`);
  near(left.lane, -right.lane, 1e-9, 'as far from the left edge as from the right');
  const line = [];
  for (let d = 0; d < alpe.route.total; d += 2) line.push(place(d));
  // How far right of the middle of the road a sign stands (- left).
  const across = g => {
    const p = line.reduce((a, b) => (Math.hypot(b.x - g.x, b.y - g.y) < Math.hypot(a.x - g.x, a.y - g.y) ? b : a));
    return (g.x - p.x) * Math.cos(p.dir) - (g.y - p.y) * Math.sin(p.dir);
  };
  assert.equal(left.signs.length, right.signs.length);
  const km = { right: [0, 0], left: [0, 0], moved: 0 };
  right.signs.forEach((g, i) => {
    const h = left.signs[i], a = across(g), b = across(h);
    assert.equal(h.kind, g.kind);
    if (g.kind === 'bend') near(b, a, 0.01, `hairpin ${g.n}`);
    if (g.kind === 'town') { assert.ok(a > 0 && b < 0, `${g.name}: ${a.toFixed(1)}, ${b.toFixed(1)} m`); near(b, -a, 0.01); }
    if (g.kind !== 'km') return;
    assert.ok(Math.abs(b + a) < 0.01 || Math.abs(b - a) < 0.01, `km ${g.left}: ${a.toFixed(1)}, ${b.toFixed(1)} m`);
    if (Math.abs(b + a) < 0.01) km.moved++;
    assert.ok(a > 0 || b < 0, `km ${g.left}: on the far side in both, ${a.toFixed(1)} and ${b.toFixed(1)} m`);
    km.right[a > 0 ? 0 : 1]++;
    km.left[b < 0 ? 0 : 1]++;
  });
  assert.equal(right.signs.filter(g => g.kind === 'town').length, 2, 'Huez and L’Alpe d’Huez');
  // Where the land falls away on the riders' side a post stands on the other: up the Alpe that is half of them.
  assert.ok(km.moved > 0 && km.right[0] > km.moved && km.left[0] > km.moved, `km posts on the riders' side, and elsewhere: ${JSON.stringify(km)}`);
});

// Where the land falls away beside a pass road: a low stone wall in France,
// a steel guard rail where the country has them (Italy, Colombia), and nothing
// beside a forest track. The lines as the country paints them:
// white in France; a yellow one down the middle in Colombia; two in the US
// (as many triangles as the edge lines, two strips each); in South Africa
// the edge lines yellow, the dashes down the middle white; in New Zealand
// and Australia white dashes, as in France. The cycle path over the Golden
// Gate has no lines (stretches.js), so none of the US's double yellow.
test('beside a pass road a stone wall or the guard rail of its country, none by a lane; the lines in its colours', need('huez', 'marin', 'novemesto'), () => {
  const colours = (s, kind) => {
    const out = new Map();
    for (const [, n] of triangles(s, kind)) { const c = [0, 1, 2].map(k => s.col[s.idx[n] * 4 + k]).join(); out.set(c, (out.get(c) || 0) + 1); }
    return out;
  };
  const stone = s => s.get(inked(REGIONS.alps.stone)) || 0, rail = s => s.get(inked(LANDS.ES.rail)) || 0;
  const alps = colours(alpeBuilt(), 'road');
  assert.ok(stone(alps) > 500 && !rail(alps), `the Alpe: stone walls (${stone(alps)}), no rail`);
  for (const land of ['IT', 'CO']) {
    const t = colours(S.build({ ...alpe.world, land }, alpe.route), 'road');
    assert.ok(rail(t) > 500 && stone(t) < stone(alps) / 10, `${land}: a guard rail (${rail(t)}), and hardly a stone wall (${stone(t)}, ${stone(alps)} in France)`);
  }
  // The lines of ours: built without the map's other roads, which have their own.
  const yellow = s => colours(s, 'mark').get(inked(LANDS.US.mid.c)) || 0, white = s => colours(s, 'mark').get(inked(LANDS.FR.mid.c)) || 0;
  const alone = (w, land, r = alpe.route) => S.build({ ...w, roads: [], ...(land && { land }) }, r);
  const fr = white(alone(alpe.world));
  assert.ok(yellow(alone(alpe.world, 'CO')) > 100 && !yellow(alone(alpe.world)), 'yellow down the middle in Colombia, not in France');
  const us = alone(alpe.world, 'US');
  assert.ok(yellow(us) > 0.9 * white(us), `two yellow lines down the middle in the US: ${yellow(us)} triangles, the edges ${white(us)}`);
  const za = alone(alpe.world, 'ZA');
  assert.ok(yellow(za) > 2 * white(za) && white(za) > 100, `in South Africa yellow edges (${yellow(za)}), white dashes (${white(za)})`);
  for (const land of ['NZ', 'AU']) {
    const s = alone(alpe.world, land);
    assert.ok(!yellow(s) && Math.abs(white(s) - fr) < fr / 10, `${land}: white dashes as in France (${white(s)}, ${fr}), no yellow (${yellow(s)})`);
  }
  const hh = leg(load('marin'), ...GOLDEN), h = alone(hh.world, null, hh.route);
  assert.ok(yellow(h) < 150 && white(h) < 150, `the Golden Gate: hardly any yellow (${yellow(h)}), nor white (${white(h)})`);
  const nove = load('novemesto'), k = colours(S.build(nove.world, nove.route), 'road');
  assert.ok(stone(k) < 250, `hardly a wall by the forest tracks of Nové Město: ${stone(k)}`);
});

// A zebra across the Alpe's road at two places, in the US (two
// solid yellow lines) and in France (white dashes):
// the line down the middle stops 2.5 m before it and goes on 2.5 m after.
// Both on a whole 5 m, where a dash begins.
test('the line down the middle stops at a zebra', need('huez'), () => {
  const s0 = alpeBuilt(), place = S.placer(alpe.route, s0.lat0, s0.lon0), at = [[45.06807, 6.04468], [45.07501, 6.04866]].map(p => place(5 * Math.round(metreAt(alpe.route, p) / 5)));
  const points = [...(alpe.world.points || []), ...at.map(p => ['crossing', p.x, p.y])];
  for (const [land, c] of [['US', LANDS.US.mid.c], ['FR', LANDS.FR.mid.c]]) {
    const s = S.build({ ...alpe.world, land, points }, alpe.route), want = inked(c), near = [0, 0];
    for (const [, n] of triangles(s, 'mark')) {
      const v = [0, 1, 2].map(k => s.idx[n + k]);
      if ([0, 1, 2].map(k => s.col[v[0] * 4 + k]).join() !== want) continue;
      for (const p of at) {
        // How far along the road from the zebra's middle the line reaches,
        // and how far across it lies (in the middle, not an edge line).
        const along = Math.min(...v.map(i => Math.abs((s.pos[i * 3] - p.x) * Math.sin(p.dir) + (s.pos[i * 3 + 1] - p.y) * Math.cos(p.dir))));
        const across = Math.max(...v.map(i => Math.abs((s.pos[i * 3] - p.x) * Math.cos(p.dir) - (s.pos[i * 3 + 1] - p.y) * Math.sin(p.dir))));
        if (Math.hypot(s.pos[v[0] * 3] - p.x, s.pos[v[0] * 3 + 1] - p.y) < 20 && across < 0.5) near[along < 2 ? 0 : 1]++;
      }
    }
    assert.equal(near[0], 0, `${land}: the line across the zebra`);
    assert.ok(near[1] > 0, `${land}: the line before and after it`);
  }
});

// The lines across our road (lines.js): the whole width of it, on it, where
// they were asked, and at the ends of a road that is no loop not past them.
test('the start, the finish and the lines of a climb lie across the road', need('huez'), () => {
  const at = [0, 5000, alpe.route.total], s = S.build(alpe.world, alpe.route, { lines: at.map((d, i) => ({ at: d, kind: ['line', 'kom', 'line'][i], end: i > 0 })) });
  const was = alpeBuilt(), place = S.placer(alpe.route, s.lat0, s.lon0);
  for (const [d, c] of [[1.3, '#f2f2ee'], [5000, '#d62f2f'], [alpe.route.total - 1.3, '#1d1d1f']]) {
    const p = place(d), along = [], across = [], found = b => [...triangles(b, 'mark')].flatMap(([, n]) => [0, 1, 2].map(k => b.idx[n + k]))
      .filter(i => [0, 1, 2].map(k => b.col[i * 4 + k]).join() === inked(c) && Math.hypot(b.pos[i * 3] - p.x, b.pos[i * 3 + 1] - p.y) < 8);
    assert.equal(found(was).length, 0, `none at ${d} m unless asked`);
    for (const i of found(s)) {
      const dx = s.pos[i * 3] - p.x, dy = s.pos[i * 3 + 1] - p.y;
      along.push(dx * Math.sin(p.dir) + dy * Math.cos(p.dir));
      across.push(dx * Math.cos(p.dir) - dy * Math.sin(p.dir));
      near(s.pos[i * 3 + 2], p.z, 0.4, `its height at ${d} m`);
    }
    assert.ok(along.length && Math.max(...along.map(Math.abs)) < 1.3, `${d} m: ${along.length} corners, at most 1.3 m from it`);
    assert.ok(Math.min(...across) < -1.2 && Math.max(...across) > 1.2, `${d} m: from side to side`);
  }
});

test('a street that leaves ours is one piece with it: round kerbs, no verge across its mouth, its lines where it is the main road', need('huez'), () => {
  // Ours a secondary road, straight at FREE with nothing near; the map's
  // roads only a residential street to the left, or a primary across.
  const s0 = alpeBuilt(), place = S.placer(alpe.route, s0.lat0, s0.lon0), D = metreAt(alpe.route, FREE);
  // (X, Y): X m on along ours, Y m to its left.
  const at = (X, Y) => { const q = place(D + X); return [q.x - Math.cos(q.dir) * Y, q.y + Math.sin(q.dir) * Y]; };
  const frame = (x, y) => { const q = place(D); return [(x - q.x) * Math.sin(q.dir) + (y - q.y) * Math.cos(q.dir), -(x - q.x) * Math.cos(q.dir) + (y - q.y) * Math.sin(q.dir)]; };
  const own = Array(alpe.route.n).fill(['secondary', null]);
  const built = roads => S.build({ ...alpe.world, own, roads }, alpe.route);
  // Of what the topmost triangle over (X, Y) is, by name: 'verge' for what
  // lies beside a road; the marks with their middle in a box of ours.
  const BESIDE = new Set(['dirt', 'verge', 'grass', 'meadow', 'field', 'forest', 'heath', 'rock']);
  const over = (s, X, Y) => {
    const p = at(X, Y), t = topmost(s, ...p), name = S.MATERIALS[s.mat[s.idx[t] * 4] - 1]?.name;
    return BESIDE.has(name) ? 'verge' : name === 'asphalt' && s.mat[s.idx[t] * 4 + 3] < 3 ? 'verge' : name;
  };
  const marks = (s, x0, x1, y0, y1) => {
    const out = [];
    for (const [, n] of triangles(s, 'mark')) {
      const v = [0, 1, 2].map(k => s.idx[n + k]), [X, Y] = frame(...[0, 1].map(k => v.reduce((t, i) => t + s.pos[i * 3 + k], 0) / 3));
      if (X > x0 && X < x1 && Y > y0 && Y < y1) out.push([X, Y]);
    }
    return out;
  };
  const s = built([['residential', null, [at(0, 0), at(0, 60)]]]);
  // How wide ours is (where its asphalt ends 30 m on), and the street.
  let w = 0, h = 0;
  while (over(s, 30, w + 0.05) === 'asphalt') w += 0.05;
  while (over(s, h + 0.05, 30) === 'asphalt') h += 0.05;
  assert.ok(w > 2.5 && h > 1.5, `${w} ${h}`);
  assert.equal(over(s, 30, w + 0.3), 'verge');
  assert.equal(over(s, 0, w + 0.3), 'asphalt', 'across its mouth asphalt, no verge');
  assert.equal(over(s, -30, w + 0.3), 'verge', 'the verge before it');
  assert.equal(over(s, 0, -w - 0.3), 'verge', 'and on the other side');
  // Its kerbs round, 4 m: asphalt in the corners, none where a square corner's would be.
  for (const e of [-1, 1]) {
    assert.equal(over(s, e * (h + 0.4), w + 0.4), 'asphalt', `the kerb ${e}`);
    assert.equal(over(s, e * (h + 2), w + 2), 'verge', `round ${e}`);
  }
  // Ours is the main road: its edge line, some half a metre in, runs on along the other side, not across the mouth.
  assert.ok(marks(s, -7, 7, -w, -w + 0.9).length > 0, 'the edge line on the other side');
  // The street gives way: nothing of it on ours but ours' middle line.
  assert.equal(marks(s, -h - 0.5, h + 0.5, 0.3, w).length, 0, 'none across the mouth, and the street not on ours');
  // Where the map has its end a little past ours' middle, it ends there all the same: not on the other side.
  const past = built([['residential', null, [at(0, -1.2), at(0, 60)]]]);
  assert.equal(over(past, 0, -w - 0.3), 'verge', 'the verge on the other side');
  assert.equal(over(past, 0, w + 0.3), 'asphalt', 'its mouth');

  // A primary across ours: ours gives way, no lines of ours in the
  // crossing; the primary is drawn on through it.
  const x = built([['primary', null, [at(0, -60), at(0, 0), at(0, 60)]]]);
  // In the crossing (the primary 3.5 m to each side) no marks but its middle line.
  assert.equal(marks(x, -3.6, -0.3, -w, w).length + marks(x, 0.3, 3.6, -w, w).length, 0, 'no lines of ours in it');
  for (let Y = -50; Y <= 50; Y += 0.5) assert.equal(over(x, 0, Y), 'asphalt', `the primary at ${Y} m`);
  // Its lines, as ours has them: the middle on through the crossing, the edges along it, beside the crossing not.
  const middle = (y0, y1) => marks(x, -0.2, 0.2, y0, y1).length;
  assert.ok(middle(-9.5, 9.5) > 0 && middle(15, 50) > 0 && middle(-50, -15) > 0, 'its middle line on through');
  assert.ok(marks(x, -3.6, -2.7, 15, 50).length > 0 && marks(x, 2.7, 3.6, -50, -15).length > 0, 'its edge lines');
  assert.equal(marks(x, -3.6, -2.7, -w, w).length + marks(x, 2.7, 3.6, -w, w).length, 0, 'no edge line across ours');

  // Away from ours, a cobbled street that ends on an asphalt one of its
  // class gives way: the asphalt runs on over the point where they meet,
  // and its edge is where the cobbles begin.
  const c = built([['residential', 'paved', [at(-60, 30), at(0, 30), at(60, 30)]], ['residential', 'paving_stones', [at(0, 30), at(0, 70)]]]);
  const sett = over(c, 0, 55);
  assert.ok(over(c, 30, 30) === 'asphalt' && sett === 'setts', sett);
  for (const Y of [28.5, 30, 31.5]) assert.equal(over(c, 0, Y), 'asphalt', `the asphalt at ${Y} m`);
  assert.equal(over(c, 0, 33.3), sett, 'the cobbles past its edge');

  // Three roads meet 9 m right of ours, and one of them goes on to lie
  // beside ours (the other half of a dual carriageway): they meet there,
  // not on ours, and nothing is paved between.
  const n = at(0, -9), d = built([['secondary', null, [at(-60, -9), n]], ['secondary', null, [n, at(10, -4.5), at(60, -4.5)]], ['secondary', null, [n, at(0, -60)]]]);
  assert.equal(over(d, -2, -5), 'verge', 'nothing between');
});

test('the drawn road knows where water lies on both sides: a dam, a bridge, and a ditch is no water', () => {
  // Due east for 600 m: ditches each side, then water beyond 6 m each side
  // (a dam), land, and water under the road too (on piers).
  const M0 = 111195.08, kx = M0 * Math.cos((51 * Math.PI) / 180);
  const r = R.build('dam', Array.from({ length: 61 }, (_, i) => ({ lat: 51, lon: 5.9 + (i * 10) / kx, ele: 1 })), { smooth: 0 });
  const g = { x0: -50, y1: 100, cell: 5, w: 150, h: 40 };
  const cls = new Uint8Array(g.w * g.h);
  for (let j = 0; j < g.h; j++) for (let i = 0; i < g.w; i++) {
    const x = g.x0 + (i + 0.5) * g.cell, y = g.y1 - (j + 0.5) * g.cell;
    if (x < 200 && Math.abs(Math.abs(y) - 22.5) < 1) cls[j * g.w + i] = 8;
    if (x >= 200 && x < 400 && Math.abs(y) > 6) cls[j * g.w + i] = 9;
    if (x >= 450 && x < 520) cls[j * g.w + i] = 8;
  }
  const w = S.waters({ lat0: 51, lon0: 5.9, cls: new S.Grid(g, cls) }, r);
  const on = d => w.find(([a, b]) => d >= a && d < b)?.[2];
  assert.equal(on(100), undefined, `a ditch: ${JSON.stringify(w)}`);
  assert.equal(on(300), 0, 'a dam');
  assert.equal(on(430), undefined, 'land between');
  assert.equal(on(485), 1, 'on piers');
  for (const [a, b] of w) assert.ok(b > a && a % 10 === 0, JSON.stringify(w));
  near(w.find(x => x[2] === 0)[0], 200, 10, 'from');
  near(w.find(x => x[2] === 0)[1], 400, 10, 'to');
});

test('the Oosterscheldekering and the bridges of Nijmegen on piers in the drawn road, as routes.json has them', () => {
  const on = (w, d) => w.find(([a, b]) => d >= a && d < b)?.[2];
  const zr = R.unpack(ROUTES.find(r => r.id === 'oosterschelde')), z = zr.water;
  const [sea, land] = [[[51.66119, 3.72264], [51.64579, 3.71697], [51.60813, 3.68316]], [[51.66862, 3.72255], [51.6297, 3.69575], [51.59613, 3.69044]]].map(list => list.map(p => metreAt(zr, p)));
  for (const d of sea) assert.equal(on(z, d), 1, `on the barrier at ${d} m: ${JSON.stringify(z)}`);
  for (const d of land) assert.equal(on(z, d), undefined, `on land at ${d} m`);
  // Of a road that is no loop, ridden back from its end: over the same water.
  zr.loop = false;
  for (const d of sea) assert.equal(R.waterAt(zr, 2 * zr.total - d), 2, `back on the barrier at ${d} m`);
  for (const d of land) assert.equal(R.waterAt(zr, 2 * zr.total - d), 0, `back on land at ${d} m`);
  const n = R.unpack(ROUTES.find(r => r.id === 'groesbeek'));
  for (const p of [[51.85129, 5.87146], [51.85817, 5.84144]]) assert.equal(on(n.water, metreAt(n, p)), 1, 'the Waalbrug and De Oversteek');
  // Made from the worlds: node routes/routes.mjs when one changes.
  for (const id of IDS) {
    const x = load(id);
    assert.deepEqual(x.route.water, S.waters(x.world, x.route), id);
  }
  // From another: only stretches as they should be.
  assert.deepEqual(R.unpack({ ...ROUTES[0], water: [[10, 50, 1], [60, 40, 0], 'x', [1, 2], [0, 5, 'a'], [100, 200, 7]] }).water, [[10, 50, 1], [100, 200, 1]]);
  assert.deepEqual(R.unpack({ ...ROUTES[0], water: undefined }).water, []);
});

test('every route has a world', IDS.length ? {} : { skip: 'no worlds: make worlds' }, () => {
  assert.deepEqual(IDS, ROUTES.map(r => r.id));
});

test('no ground nor sea lies below 0 m, but land behind the dikes; far off, the sea at 0 m is water', need('capetown'), () => {
  // Below 0 m the tiles give the floor of the sea and errors of their own:
  // the bake lifts both to 0 m (routes/README.md), near the road and far.
  // Away from the road it keeps the heights in steps from 1 m below the
  // lowest, so there the sea may lie at -1 m.
  const lowest = g => g.data.reduce((a, z) => Math.min(a, z), Infinity);
  for (const id of IDS) {
    if (BELOW.has(ROUTES.find(r => r.id === id).land)) continue;
    const { world } = load(id);
    assert.ok(lowest(world.near) >= -1, `${id}: ${lowest(world.near)} m`);
    if (world.far) assert.ok(lowest(world.far) >= 0, `${id}, far off: ${lowest(world.far)} m`);
  }
  // Past the land's classes, off Chapman's Peak: the ground at 0 m has the
  // colour of the sea, blue, not of a wood, and is water to the view (its
  // shadows faint). But where the map of what covers it has land, low by the
  // shore: that is a little.
  const c = load('capetown');
  const s = S.build(c.world, c.route, { detail: 0 });
  let [sea, wood, low] = [0, 0, 0];
  for (const [, n] of triangles(s, 'far')) {
    for (let k = n; k < n + 3; k++) {
      const v = s.idx[k];
      if (s.pos[v * 3 + 2] !== 0 || c.world.cls.nearest(s.pos[v * 3], s.pos[v * 3 + 1]) >= 0) continue;
      if (s.col[v * 4 + 2] > s.col[v * 4 + 1] && matOf(s, v) === S.WATER_MAT) sea++;
      else if ([-1, 0, 1].some(a => [-1, 0, 1].some(b => ![SEA, WATER].includes(c.world.far.cls.nearest(s.pos[v * 3] + a * c.world.far.cls.cell, s.pos[v * 3 + 1] + b * c.world.far.cls.cell))))) low++;
      else wood++;
    }
  }
  assert.ok(sea > 1000 && wood === 0 && low < 0.005 * sea, `${sea} of the sea, ${wood} of a wood, ${low} of a low shore`);
});

test('each route says in which country it lies', () => {
  for (const r of ROUTES) assert.match(r.land, /^[A-Z]{2}$/, r.id);
  assert.equal(ROUTES.find(r => r.id === 'huez').land, 'FR');
  assert.equal(ROUTES.find(r => r.id === 'oosterschelde').land, 'NL');
});

test('the class of our road at each point, without the slips of the map', () => {
  const o = k => [k, 'paved'];
  // Two points of no class take those before and after them; a crossing road's one point, the road's.
  assert.deepEqual(S.steady([o('cycleway'), o('cycleway'), o(null), o(null), o('residential'), o('secondary'), o('residential'), o('residential')]),
    [['cycleway', 0], ['cycleway', 1], ['cycleway', 1], ['residential', 4], ['residential', 4], ['residential', 5], ['residential', 6], ['residential', 7]]);
  // Four of no class are the map's: no road there.
  assert.deepEqual(S.steady([o('track'), o(null), o(null), o(null), o(null)]).map(([k]) => k), ['track', '', '', '', '']);
  // Three of another class are a road of their own.
  assert.deepEqual(S.steady([o('tertiary'), o('primary'), o('primary'), o('primary'), o('tertiary')]).map(([k]) => k), ['tertiary', 'primary', 'primary', 'primary', 'tertiary']);
});
test('the surface of the road: stretches of a kind, from the map at each point', () => {
  const run = (k, s, n) => Array.from({ length: n }, () => [k, s]);
  const own = [
    ...run('secondary', 'paved', 3), ...run('residential', 'paving_stones', 5), ...run(null, null, 2), ...run('residential', 'paving_stones', 3),
    ...run('secondary', 'paved', 2), ...run('track', 'gravel', 2), ...run('secondary', 'paved', 3),
    ...run(null, 'dirt', 4), ...run('track', 'unknown', 1), ...run('track', 'dirt', 3), ...run('path', 'grass', 4),
    ...run('residential', 'paving_stones', 3), ...run('track', 'gravel', 3), ...run(null, null, 2), ...run('residential', 'paving_stones', 3),
    ...run('bridge', 'metal', 3),
  ];
  const route = { n: own.length, step: 10.002, total: (own.length - 1) * 10.002 };
  assert.deepEqual(S.surfaces({ own }, route), [
    [30, 130, 'paving_stones'], // a gap of two points closed; two of gravel are too few
    [200, 280, 'dirt'], // what has no kind here is a gap too; grass is left out
    [320, 350, 'paving_stones'], [350, 380, 'gravel'], // no gap closed between two kinds
    [400, 430, 'paving_stones'], [430, 450, 'metal'], // to the end of the road
  ]);
  assert.deepEqual(S.surfaces({ own: own.slice(1) }, route), [], 'the road of another route');
  assert.deepEqual(S.surfaces({}, route), []);
  // And how wide it is, by its class: what is shorter than 30 m is as wide as what is before it.
  const wide = [...run('secondary', '', 4), ...run('service', '', 2), ...run('cycleway', '', 5), ...run(null, null, 4), ...run('residential', '', 4)];
  assert.deepEqual(S.widths({ own: wide }, { n: wide.length, step: 10, total: 180 }, region('nl')), [[0, 60, 6.4], [60, 110, 3.2], [150, 180, 5]]);
  // Of a path or track the map knows no surface of: earth, but not a cycle path; a short one is like the road it joins.
  const wild = [...run('tertiary', 'paved', 5), ...run('path', null, 10), ...run('tertiary', 'paved', 5), ...run('path', null, 20), ...run('cycleway', null, 20),
    ...run('track', 'gravel', 5), ...run('path', null, 4), ...run('residential', null, 20), ...run('track', 'gravel', 5), ...run('path', null, 20)];
  const trail = { n: wild.length, step: 10, total: (wild.length - 1) * 10 };
  assert.deepEqual(S.surfaces({ own: wild }, trail), [[200, 400, 'dirt'], [600, 690, 'gravel'], [890, 940, 'gravel'], [940, 1130, 'dirt']]);
  const on = [...run('path', 'unpaved', 2), ...run('path', null, 20)];
  assert.deepEqual(S.surfaces({ own: on }, { n: on.length, step: 10, total: 210 }), [[0, 210, 'unpaved']], 'on from earth: one trail');
  assert.deepEqual(S.widths({ own: wild }, trail, region('nl')).slice(3, 5), [[200, 400, 1.4], [400, 600, 3.2]], 'a trail is narrow');
  // What stretches.js says goes over the map: of the cycle paths of Netcha the map knows no surface, but they are trails of earth.
  const path = run('cycleway', null, 20), netcha = { n: 20, step: 10, total: 190, lat: path.map((_, i) => -22.21 + i * 9e-5), lon: path.map(() => 166.8655) };
  assert.deepEqual(S.surfaces({ own: path }, netcha), [[0, 190, 'dirt']]);
  assert.deepEqual(S.widths({ own: path }, netcha, region('nl')), [[0, 190, 1.4]], 'as narrow as a path of earth');
  // As routes.json has them: node routes/routes.mjs when a world changes.
  for (const id of IDS) {
    const x = load(id), s = ROUTES.find(r => r.id === id).surface || [];
    assert.deepEqual(s, S.surfaces(x.world, x.route), id);
    assert.deepEqual(ROUTES.find(r => r.id === id).width, S.widths(x.world, x.route, region(x.world.style, x.world.land)), `${id}: how wide`);
    for (const [a, b, k] of s) assert.ok(a >= 0 && b > a && b <= x.route.total && S.SURFACES.includes(k), `${id}: ${a} ${b} ${k}`);
  }
  // Nijmegen has streets of clinkers; the Alpe is paved all the way.
  assert.ok(ROUTES.find(r => r.id === 'groesbeek').surface.some(([a, b, k]) => k === 'paving_stones' && b - a >= 200));
  assert.equal(ROUTES.find(r => r.id === 'huez').surface, undefined);
});

test('the 3D road looks like its surface: the clinkers of Nijmegen, without lines', need('groesbeek'), () => {
  const nij = leg(load('groesbeek'), ...NIJMEGEN), s = S.build(nij.world, nij.route), place = S.placer(nij.route, s.lat0, s.lon0);
  // The colour and the material of the road right under a point of the route.
  const under = d => { const p = place(d), v = s.idx[topmost(s, p.x, p.y)]; return [[0, 1, 2].map(k => s.col[v * 4 + k]).concat(matOf(s, v)).join()]; };
  // Red ones on a cycle path, else the red-brown of the Low Countries.
  const clinker = inked(REGIONS.nl.cobble), path = inked(RED_PATH);
  const stretches = S.surfaces(nij.world, nij.route);
  assert.ok(stretches.length > 3);
  let seen = 0;
  // Each point's colours, and beside them their material: clinkers, and asphalt on the bridge.
  const mat = name => String(S.MATERIALS.findIndex(m => m.name === name) + 1);
  const at = d => { const all = under(d).map(c => c.split(',')); return [new Set(all.map(c => c.slice(0, 3).join())), [...new Set(all.map(c => c[3]))]]; };
  for (const [a, b, k] of stretches) {
    assert.equal(k, 'paving_stones');
    for (let d = a + 15; d < b - 15; d += 20) {
      const [c, m] = at(d);
      assert.ok(c.has(clinker) || c.has(path), `clinkers at ${d} m: ${[...c]}`);
      if (c.has(clinker)) seen++;
      assert.deepEqual(m, [mat('clinkers')], `of brick at ${d} m`);
      assert.equal(topmost(s, place(d).x, place(d).y, 'mark'), -1, `no lines at ${d} m`);
    }
  }
  assert.ok(seen > 40, `${seen} points of red-brown clinkers`);
  // The Waalbrug, of asphalt.
  for (const d of [[51.84744, 5.8735], [51.85086, 5.87168]].map(p => metreAt(nij.route, p))) {
    const [c, m] = at(d);
    assert.ok(c.size && !c.has(clinker), `asphalt at ${d} m`);
    assert.deepEqual(m, [mat('asphalt')], `asphalt at ${d} m`);
  }
});

// Every kind of land is of one material, but the water and the sea, of none
// (WATER_MAT, between the materials and the houses' fronts); and the world
// draws each material by its picture: a name, a size and the colour it
// shows; where make textures made them, there is one of each.
test('every kind of land has its material, but water', () => {
  const lands = S.MATERIALS.flatMap(m => m.lands || []), all = [...lands, ...S.WATERS];
  assert.equal(new Set(lands).size, lands.length, 'none twice');
  assert.deepEqual(all.sort((a, b) => a - b), [...all.keys()], 'each kind of land but the waters, and they none');
  assert.ok(S.WATER_MAT > S.MATERIALS.length && S.WATER_MAT < FRONT_AT, 'water no material nor front');
  for (const m of S.MATERIALS) assert.ok(/^[a-z]+$/.test(m.name) && m.size > 0 && (m.shine ?? 0) <= 1, m.name);
  for (const m of S.MATERIALS) assert.ok(m.plain.length === 3 && m.plain.every(v => v > 0 && v < 256), `the plain colour of ${m.name}`);
  // Its tiles fit ORIGIN a whole number of times, so they stay where they lie when it moves.
  for (const m of S.MATERIALS) assert.ok(Math.abs(S.ORIGIN / m.size - Math.round(S.ORIGIN / m.size)) < 1e-9, `the size of ${m.name}`);
});

// make textures makes the pictures of the materials, of the riders' kit, of
// the signs' surfaces and of the houses' fronts and roofs, each of its own
// name; what lies in web/textures/ is of one of them.
test('the pictures of what the world is made of: each of its own name', () => {
  assert.equal(S.materialPicture(S.MATERIALS[0]), 'textures/grass.webp');
  const made = [...S.MATERIALS, ...KIT, ...SURFACES, ...FRONTS].map(m => S.materialPicture(m).split('/').pop());
  assert.equal(new Set(made).size, made.length, 'no name twice');
  if (!existsSync('web/textures')) return console.log('skip  the materials\' pictures: none here (make textures)');
  // One that is not there yet is the app's own painting.
  for (const f of readdirSync('web/textures')) assert.ok(made.includes(f), `${f} is of nothing`);
});

// A corner of the ground has the colour of its own material's land, not
// that of the land beside it, for its picture is changed by how far that
// colour is from the plain one (docs/world3d.md, "Materials"): in summer each
// corner of the wood and the meadow of the Kwaremont has their hue, also at
// their edges (before, a corner of wood by a meadow had up to 1.02 red to
// green, the wood's 0.6).
test('a corner of the ground has the hue of its own material, also beside another land', need('ronde'), () => {
  const w = flanders(), s = S.build(w.world, w.route), crowned = crowns(region(w.world.style, w.world.land), S.seasonColours('summer', 52));
  for (const name of ['forest', 'meadow']) {
    // Its own is of two colours, mixed; a wood where no trees are drawn has the colour of its crowns (crowns.js), as light as may be.
    const at = S.MATERIALS.findIndex(m => m.name === name) + 1, two = S.seasonColours('summer', 52).ground[S.MATERIALS[at - 1].lands[0]].slice(0, 2).map(c => c[0] / c[1]);
    let n = 0;
    for (const [, t] of triangles(s, 'near')) for (let k = 0; k < 3; k++) {
      const v = s.idx[t + k];
      if (matOf(s, v) !== at) continue;
      n++;
      const hue = s.col[v * 4] / s.col[v * 4 + 1], crown = name === 'forest' ? crowned(s.pos[v * 3 + 2]) : null;
      assert.ok((hue > Math.min(...two) - 0.02 && hue < Math.max(...two) + 0.02) || (crown && Math.abs(hue - crown[0] / crown[1]) < 0.02), `${name}: red to green ${hue}, its own ${two}`);
    }
    assert.ok(n > 5000, `${n} corners of ${name}`);
  }
});

// The pictures of the trees and the plants (docs/world3d.md, "Trees and
// plants"): one of each kind's leaves, of three barks and of each
// plant, each with the colour it has on the whole; what make plants or
// make photos made, some or all, is of one of them.
test('every tree and plant has its picture', () => {
  const names = S.SHEETS.map(s => s.name);
  assert.ok(new Set(names).size === names.length && ['bark', 'birch-bark', 'pine-bark', 'twigs', ...S.PLANTS].every(n => names.includes(n)), names.join());
  for (const s of S.SHEETS) assert.ok(s.plain.length === 3 && s.plain.every(v => v > 0 && v < 256), `the plain colour of ${s.name}`);
  assert.equal(S.sheetPicture(S.SHEETS[0]), 'plants/pine.webp');
  if (!existsSync('web/plants')) return console.log('skip  the pictures of the trees and plants: none here (make plants, make photos)');
  const files = S.SHEETS.map(s => S.sheetPicture(s).split('/').pop());
  assert.deepEqual(readdirSync('web/plants').filter(f => !files.includes(f)), []);
});

// Where nothing grows the map has bare land: rock in the mountains, sand on
// the Dutch coast (looks.js's bare), in its colour and of its picture.
test('bare land is of rock, or of what a region has there: sand, and by the sea the heath that grew over it', () => {
  const ROCK = 6, side = 48, flat = Array(side).fill(Array(side).fill(5)), of = name => S.MATERIALS.findIndex(m => m.name === name) + 1;
  const r = R.build('bare', Array.from({ length: 30 }, (_, i) => ({ lat: 45 + ((i - 15) * 10) / M, lon: 6, ele: 5 })), { smooth: 0 });
  for (const [style, name] of [['nl', 'sand'], ['coast', 'heath'], ['alps', 'rock']]) {
    const at = { x0: -240, y1: 240 }, head = { v: 1, id: 't', lat0: 45, lon0: 6, style, near: { ...at, cell: 10 }, cls: { ...at, cell: 5 }, houses: [], trees: [], roads: [], own: [] };
    const s = S.build(S.decode(pack(head, flat, Array(2 * side).fill(Array(2 * side).fill(ROCK)))), r);
    assert.deepEqual([...new Set([...triangles(s, 'near')].map(([, n]) => matOf(s, s.idx[n])))], [of(name)], style);
  }
});

// The plants along the Kwaremont: beside the road, off its tarmac and its
// cobbles (some 5 m wide there), out to PLANT_OUT (3.2 m) past its verge,
// where its land grows them, its edge a sward from the asphalt on; the flowers of summer gone in winter, and no
// plants at low detail (docs/world3d.md, "Trees and plants"). Those beyond the
// route's start or end are measured to no road and left out.
test('plants grow beside the road, as its land and the season have them', need('ronde'), () => {
  const w = flanders(), sky = season => ({ season, time: 'day', weather: 'clear', lat: 50.8 });
  const W = S.raise(w.world, w.route, { sky: sky('summer') }), s = packWorld(W), place = S.placer(w.route, s.lat0, s.lon0);
  // The nearest of all its road, also where it comes back beside itself.
  const nearest = S.nearestD(w.route, s.lat0, s.lon0, null, w.route.lat.map((_, i) => i));
  const byStream = (x, y) => W.streams.some(({ w: wide, at }) => at.some(p => Math.hypot(p.x - x, p.y - y) < wide / 2 + 3));
  for (const kind of S.PLANTS.filter(k => !['reed', 'heather', 'blooms', 'tussock'].includes(k))) assert.ok(s.trees[kind].length / 8 > 100, `${s.trees[kind].length / 8} of ${kind}`);
  assert.equal(s.trees.tussock.length, 0, 'pale tussocks grow on high, dry or heath land, not here');
  assert.ok(s.trees.sward.length / 8 > w.route.total * 2, 'the long grass goes on along it');
  assert.equal(s.stats.plants, S.PLANTS.reduce((n, k) => n + s.trees[k].length / 8, 0));
  for (const kind of S.PLANTS) {
    const t = s.trees[kind];
    for (let i = 0; i < t.length; i += 8) {
      const d = nearest(t[i], t[i + 1]);
      if (d <= 0 || d >= w.route.total) continue;
      const p = place(d), gap = Math.hypot(p.x - t[i], p.y - t[i + 1]);
      // What grows along a stream, reeds and in a wood ferns, stands by the water, however far off.
      assert.ok(gap > (kind === 'sward' ? 1.8 : 2.1) && (kind === 'reed' || byStream(t[i], t[i + 1]) || gap < (kind === 'heather' ? 15 : 12)), `a ${kind} ${gap.toFixed(1)} m from the middle of the road`);
      assert.ok(t[i + 3] > 0.08 && t[i + 3] < 2.3, `a ${kind} ${t[i + 3].toFixed(2)} m high`);
    }
  }
  const winter = S.build(w.world, w.route, { sky: sky('winter') });
  assert.ok(s.trees.blooms.length && !winter.trees.blooms.length && !winter.trees.flowers.length, 'no flowers in winter, nor in the tubs along a street');
  assert.ok(winter.trees.grass.length > 0, 'but grass');
  assert.equal(S.build(w.world, w.route, { detail: 0, sky: sky('summer') }).stats.plants, 0, 'none at low detail');
  // Willowherb and thistles are of cool lands: in the tropics the same road has none (they stood on Bora Bora and by Hell's Gate).
  const hot = S.build(w.world, w.route, { sky: { ...sky('summer'), lat: 5 } }).trees;
  assert.ok(!hot.spires.length && !hot.thistle.length && hot.grass.length, 'no willowherb nor thistles in the tropics');
});

test('in a hairpin the road above shows a bank, never its underside', need('huez'), () => {
  const s = alpeBuilt(), place = S.placer(alpe.route, s.lat0, s.lon0);
  const kinds = [...triangles(s, 'near'), ...triangles(s, 'road')];
  // From the camera 50 m before each hairpin, to points just under the
  // edges of the leg above it, 40 to 160 m after: something is in the way.
  for (const bd of S.hairpins(alpe.route)) {
    const cam = S.camera(place, bd.d - 50, s.lane + 0.75), Z = z => cam.ground + (z - cam.ground) * S.EX;
    for (let t = 40; t <= 160; t += 10) for (const e of [-1, 1]) {
      const U = place(bd.d + t), off = e * 3.65;
      const dx = U.x + Math.cos(U.dir) * off - cam.x, dy = U.y - Math.sin(U.dir) * off - cam.y, dz = Z(U.z - 0.6) - cam.z, L = Math.hypot(dx, dy, dz);
      let hit = false;
      for (const [blk, n] of kinds) {
        const box = s.boxes.subarray(blk * 6, blk * 6 + 6);
        if (box[3] < cam.x + Math.min(0, dx) || box[0] > cam.x + Math.max(0, dx) || box[4] < cam.y + Math.min(0, dy) || box[1] > cam.y + Math.max(0, dy)) continue;
        const [a, b, c] = [0, 1, 2].map(k => { const v = s.idx[n + k] * 3; return [s.pos[v] - cam.x, s.pos[v + 1] - cam.y, Z(s.pos[v + 2]) - cam.z]; });
        if (Math.max(a[0], b[0], c[0]) < Math.min(0, dx) || Math.min(a[0], b[0], c[0]) > Math.max(0, dx) || Math.max(a[1], b[1], c[1]) < Math.min(0, dy) || Math.min(a[1], b[1], c[1]) > Math.max(0, dy)) continue;
        // Möller and Trumbore: where the line from the camera meets the triangle.
        const u = [dx / L, dy / L, dz / L], e1 = b.map((q, i) => q - a[i]), e2 = c.map((q, i) => q - a[i]);
        const cross = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
        const dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
        const pv = cross(u, e2), det = dot(e1, pv);
        if (Math.abs(det) < 1e-9) continue;
        const sv = a.map(q => -q), w1 = dot(sv, pv) / det, qv = cross(sv, e1), w2 = dot(u, qv) / det, at2 = dot(e2, qv) / det;
        if (w1 >= 0 && w2 >= 0 && w1 + w2 <= 1 && at2 > 0.5 && at2 < L - 0.05) { hit = true; break; }
      }
      assert.ok(hit, `under the road ${t} m after hairpin ${bd.d}, on its ${e > 0 ? 'right' : 'left'}, in sight`);
    }
  }
});

test('no tree, bush or hedge on the map\'s other roads', need('huez'), () => {
  // At FREE a street 5 m wide 40 m to the left of
  // ours: the map's trees down its middle and 12 m beside it, a hedge across it.
  const s0 = alpeBuilt(), place = S.placer(alpe.route, s0.lat0, s0.lon0), q = place(metreAt(alpe.route, FREE));
  const at = (X, Y) => [q.x + Math.sin(q.dir) * X - Math.cos(q.dir) * Y, q.y + Math.cos(q.dir) * X + Math.sin(q.dir) * Y];
  const left = ([x, y]) => -(x - q.x) * Math.cos(q.dir) + (y - q.y) * Math.sin(q.dir);
  const on = [], by = [];
  for (let X = -50; X <= 50; X += 5) { on.push(at(X, 40)); by.push(at(X, 52)); }
  const s = S.build({ ...alpe.world, roads: [['residential', null, [at(-80, 40), at(80, 40)]]], trees: [...on, ...by], lines: [['hedge', [at(2, 25), at(2, 55)]]] },
    alpe.route);
  const all = S.TREES.flatMap(kind => Array.from({ length: s.trees[kind].length / 8 }, (_, i) => [kind, s.trees[kind][i * 8], s.trees[kind][i * 8 + 1]]));
  const near = all.filter(([, x, y]) => by.concat(on).some(p => Math.hypot(p[0] - x, p[1] - y) < 0.5));
  assert.ok(near.filter(([, x, y]) => Math.abs(left([x, y]) - 52) < 0.5).length >= 15, 'those beside it stand');
  for (const [kind, x, y] of all) assert.ok(Math.abs(left([x, y]) - 40) > 3 || Math.hypot(...[x - q.x, y - q.y]) > 90, `a ${kind} on the street`);
  // The hedge up to the street and on beyond it, not across it.
  const hedge = [], f = new Float32Array(s.fits.box.buffer);
  for (let i = 0; i < f.length; i += FIT / 4) if (s.fits.box[i * 4 + 30] === STUFF.leaves && Math.hypot(f[i] - at(2, 40)[0], f[i + 1] - at(2, 40)[1]) < 20) hedge.push(left([f[i], f[i + 1]]));
  assert.ok(hedge.some(Y => Y < 36) && hedge.some(Y => Y > 44), 'the hedge on both sides');
  assert.ok(hedge.every(Y => Math.abs(Y - 40) > 2.5), `the hedge on the street: ${hedge.filter(Y => Math.abs(Y - 40) <= 2.5)}`);
});

test('trees stand off the road; the climb has its 21 hairpins and a post every kilometre', need('huez'), () => {
  const s = alpeBuilt(), place = S.placer(alpe.route, s.lat0, s.lon0);
  const road = [];
  for (let d = 0; d < alpe.route.total; d += 2) road.push(place(d));
  // A trunk 1.5 m off the asphalt (2.4 m from its middle where the road is narrowest) at the least, a
  // bush or a crown beside the road, but one that hangs 4.5 m over it or more, wherever its foot is on a slope.
  let over = 0;
  for (const kind of S.TREES) {
    const t = s.trees[kind], { low, wide } = S.KIND[kind];
    for (let i = 0; i < t.length; i += 8 * 13) {
      const off = p => Math.hypot(p.x - t[i], p.y - t[i + 1]), by = road.reduce((a, p) => (off(p) < off(a) ? p : a));
      const gap = off(by) - 2.4, size = t[i + 3], trunk = !S.LOW.includes(kind), up = (t[i + 2] - by.z) * S.EX + size * low;
      assert.ok(gap > (trunk ? 1.4 : 0.6), `a ${kind} ${gap.toFixed(1)} m from the road`);
      if (gap > size * wide + 0.1) continue;
      assert.ok(trunk && up > 4.2, `a ${kind} of ${size.toFixed(1)} m hangs in the road, ${gap.toFixed(1)} m off it, ${up.toFixed(1)} m up`);
      over++;
    }
  }
  assert.ok(over > 5, `${over} crowns over the road, of one in 13`);
  const bends = s.signs.filter(g => g.kind === 'bend');
  assert.deepEqual(bends.map(b => b.n), Array.from({ length: 21 }, (_, i) => 21 - i));
  assert.ok(bends[0].ele < bends[20].ele, 'counted down to the top');
  assert.equal(s.signs.filter(g => g.kind === 'km').length, posts(alpe.route));
  near(s.lane, 1.3, 0.01, 'the riders keep right on a road 6.4 m wide');
});

test('the camera rides behind me and looks ahead along the road, up a climb', need('huez'), () => {
  const s = alpeBuilt(), place = S.placer(alpe.route, s.lat0, s.lon0);
  const d = metreAt(alpe.route, STRAIGHT);
  let cam = null;
  for (let t = d - 60; t <= d; t += 0.2) cam = S.camera(place, t, 0, cam, 1 / 30);
  const me = place(d), back = place(d - S.BACK);
  near(Math.hypot(cam.x - back.x, cam.y - back.y), 0, 0.01, 'on the road behind');
  near(cam.z - back.z, S.UP, 1e-9);
  const view = S.lens(cam, 400, 600);
  const q = view.project(me.x, me.y, me.z);
  assert.ok(q && q[1] > 300 && Math.abs(q[0] - 200) < 60, `I am in sight, low in the middle: ${q}`);
  assert.equal(view.project(back.x - Math.sin(cam.yaw) * 20, back.y - Math.cos(cam.yaw) * 20, back.z), null, 'behind the camera');
  // The GPU's matrix puts a point where project does.
  const p = place(d + 80);
  const dx = p.x - cam.x, dy = p.y - cam.y, dz = view.lift(p.z, dx, dy), m = view.m;
  const X = m[0] * dx + m[4] * dy + m[8] * dz, Y = m[1] * dx + m[5] * dy + m[9] * dz, Z = m[2] * dx + m[6] * dy + m[10] * dz + m[14], W = m[3] * dx + m[7] * dy + m[11] * dz;
  const r = view.project(p.x, p.y, p.z);
  near(200 + (X / W) * 200, r[0], 1e-3);
  near(300 - (Y / W) * 300, r[1], 1e-3);
  assert.ok(Z / W > -1 && Z / W < 1, 'between near and far');
  // Made for the screen's top 360 px, the numbers over the rest: I am low
  // in that part, the horizon in it; the matrix still puts it where project does.
  const v2 = S.lens(cam, 400, 600, { x: 0, y: 0, w: 400, h: 360 }), q2 = v2.project(me.x, me.y, me.z), r2 = v2.project(p.x, p.y, p.z), m2 = v2.m;
  assert.ok(q2[1] > 180 && q2[1] < 360, `I am low in the top part: ${q2}`);
  near(v2.horizon, 180 + 342 * Math.tan(cam.pitch), 1e-6);
  const X2 = m2[0] * dx + m2[4] * dy + m2[8] * dz, Y2 = m2[1] * dx + m2[5] * dy + m2[9] * dz, W2 = m2[3] * dx + m2[7] * dy + m2[11] * dz;
  near(200 + (X2 / W2) * 200, r2[0], 1e-3);
  near(300 - (Y2 / W2) * 300, r2[1], 1e-3);
  // Beside a column of numbers on the left: the middle moves right.
  near(S.lens(cam, 800, 400, { x: 200, y: 0, w: 600, h: 400 }).project(p.x, p.y, p.z)[0] - 500, S.lens(cam, 600, 400).project(p.x, p.y, p.z)[0] - 300, 1e-6);
  // A box at the road ahead is in sight; one behind is not.
  assert.ok(S.sight(view, cam, [p.x - 5, p.y - 5, p.z, p.x + 5, p.y + 5, p.z + 2]) < 100);
  const b = [back.x - Math.sin(cam.yaw) * 50, back.y - Math.cos(cam.yaw) * 50];
  assert.equal(S.sight(view, cam, [b[0] - 5, b[1] - 5, back.z, b[0] + 5, b[1] + 5, back.z + 2]), Infinity);
  // In a hairpin it looks round, but keeps me in the middle half of a phone held upright.
  for (const bend of [[45.07186, 6.03907], [45.07198, 6.04799], [45.0835, 6.06253]].map(p => metreAt(alpe.route, p))) {
    let c = null;
    for (let t = bend - 60; t <= bend + 10; t += 0.2) {
      c = S.camera(place, t, 0, c, 1 / 30, S.room(390, 550));
      const x = S.lens(c, 390, 550).project(place(t).x, place(t).y, place(t).z)[0];
      assert.ok(x > 390 * 0.2 && x < 390 * 0.8, `in the hairpin at ${bend}, at ${t.toFixed(0)} m I am at ${x.toFixed(0)} px of 390`);
    }
  }
  // Turning softly: a camera that looked the other way has turned only part of the way.
  const was = { ...cam, yaw: cam.yaw + Math.PI / 2 };
  const next = S.camera(place, d, 0, was, 1 / 30);
  assert.ok(Math.abs(next.yaw - cam.yaw) > 1, 'not at once');
});

test('the wide view goes back over my group and who comes up behind, and higher', need('huez'), () => {
  const { max, spare } = S.WIDE;
  assert.equal(S.wideBack(500, []), spare, 'alone: a little back');
  assert.equal(S.wideBack(500, [520, 495, 487, 478]), 500 - 478 + spare, 'the last of my group');
  assert.equal(S.wideBack(500, [495, 440]), 500 - 440 + spare, 'one coming up 60 m behind');
  assert.equal(S.wideBack(500, [455, 454, 450]), 500 - 450 + spare, 'a group coming up 45 m behind: all of it');
  assert.equal(S.wideBack(500, [495, 400]), 5 + spare, 'not one 100 m behind');
  assert.equal(S.wideBack(500, [495, 485, 475, 465, 455, 445, 435, 425, 415, 405]), max, 'never further than the most');
  const s = alpeBuilt(), place = S.placer(alpe.route, s.lat0, s.lon0);
  const d = metreAt(alpe.route, STRAIGHT), back = S.wideBack(d, [d - 40]);
  let cam = null;
  for (let t = d - 60; t <= d; t += 0.2) cam = S.camera(place, t, 0, cam, 1 / 30, 0.3, back);
  const at = place(d - back), me = place(d), behind = place(d - 40);
  near(Math.hypot(cam.x - at.x, cam.y - at.y), 0, 0.01, 'further back on the road');
  near(cam.z - at.z, S.upFor(back), 1e-9);
  assert.ok(S.upFor(back) > S.UP + 5, 'and higher');
  // Made for the top 400 px of a phone: me and the one 40 m behind both in it.
  const view = S.lens(cam, 390, 844, { x: 0, y: 0, w: 390, h: 400 });
  for (const p of [me, behind]) {
    const q = view.project(p.x, p.y, p.z);
    assert.ok(q && q[0] > 0 && q[0] < 390 && q[1] > 0 && q[1] < 400, `in sight: ${q}`);
  }
  // At the start too it stands on our own road, behind the last of sixteen and as far back as it goes.
  const last = R.startOf(alpe.route) - 22.5, c0 = S.camera(place, last, 0, null, 0, 0.3, max), p0 = place(last - max);
  assert.ok(last - max > 0);
  near(Math.hypot(c0.x - p0.x, c0.y - p0.y), 0, 0.01, 'behind the last');
});

// The wide view settled for a phone held upright, the picture's free part
// 390 × 640 (or fr: on its side), who of a group at these places is in it,
// and how tall I am.
function wideAt(place, d, rel = [5, -8, -15, -25, -40], fr = { x: 0, y: 0, w: 390, h: 640 }) {
  const others = rel.map(x => d + x), back = S.wideBack(d, others);
  let cam = null;
  for (let i = 0; i < 80; i++) cam = S.camera(place, d, 0, cam, 0.05, S.room(fr.w, fr.h), back, S.half(fr));
  const view = S.lens(cam, fr.x + fr.w, fr.y + fr.h + 150, fr);
  const seen = x => { const p = place(x), q = view.project(p.x, p.y, p.z + 0.9); return !!q && q[0] >= fr.x && q[0] <= fr.x + fr.w && q[1] >= fr.y && q[1] <= fr.y + fr.h; };
  // From the feet to the head, as world3d draws a rider.
  const whole = x => {
    const p = place(x), q = view.project(p.x, p.y, p.z + 0.04);
    return !!q && q[0] >= fr.x && q[0] <= fr.x + fr.w && q[1] - 1.85 * q[3] >= fr.y && q[1] <= fr.y + fr.h;
  };
  const p = place(d), q = view.project(p.x, p.y, p.z + 0.9);
  return { cam, seen, whole, tall: q ? 1.85 * q[3] : 0 };
}

test('the wide view looks at the middle of my group: round a hairpin, and past the end of a road ridden back', need('huez'), () => {
  const s = alpeBuilt(), place = S.placer(alpe.route, s.lat0, s.lon0);
  // On a straight: all of us, and I am big enough to find.
  const mid = metreAt(alpe.route, STRAIGHT), bends = BENDS.map(p => metreAt(alpe.route, p)), straight = wideAt(place, mid);
  for (const x of [5, 0, -8, -15, -25, -40]) assert.ok(straight.seen(mid + x), `on a straight, ${x} m`);
  assert.ok(straight.tall >= 14, `I am ${straight.tall.toFixed(1)} px`);
  // In hairpins: those behind ride round beside the camera; it looks at us,
  // and opens its lens as far as it has to (the one ahead may fall out).
  for (const d of bends.filter((_, k) => k < 4 || k === 5)) {
    const v = wideAt(place, d);
    for (const x of [0, -8, -15, -25]) assert.ok(v.seen(d + x), `in the hairpin at ${d}, ${x} m`);
  }
  // A phone on its side, the picture between the tiles and the profile
  // 670 × 190: the camera lower, so that we are not tiny.
  const side = { x: 170, y: 50, w: 670, h: 190 };
  for (const d of [metreAt(alpe.route, FREE), mid]) {
    const v = wideAt(place, d, undefined, side);
    for (const x of [5, 0, -8, -15, -25, -40]) assert.ok(v.seen(d + x), `on its side at ${d}, ${x} m`);
    assert.ok(v.cam.zoom > 0.8 && v.cam.z - v.cam.ground < S.upFor(S.wideBack(d, [d - 40])), `on its side, lower: lens ${v.cam.zoom.toFixed(2)}`);
    assert.ok(v.tall >= 10, `on its side I am ${v.tall.toFixed(1)} px`);
  }
  // On its side round the hairpins, the picture under the race in one line
  // and the buttons, over the profile (844 × 390): all of us, feet to head;
  // the picture is flat, so who rides aside lies further up or down in it.
  const low = { x: 177, y: 104, w: 667, h: 129 };
  for (const d of bends) {
    const v = wideAt(place, d, undefined, low);
    for (const x of [5, 0, -8, -15, -25, -40]) assert.ok(v.whole(d + x), `on its side in the hairpin at ${d}, ${x} m`);
    assert.ok(v.tall >= 18, `on its side in the hairpin at ${d} I am ${v.tall.toFixed(1)} px`);
  }
  // Past the end, those behind me on both sides of where the camera stood:
  // it stands below us all, and does not look at its own feet.
  for (const past of [6, 16, 36]) {
    const d = alpe.route.total + past, v = wideAt(place, d);
    for (const x of [0, -8, -15, -25, -40]) assert.ok(v.seen(d + x), `${past} m past the end, ${x} m`);
    assert.ok(v.cam.pitch > -0.85, `${past} m past the end it looks down ${v.cam.pitch.toFixed(2)} rad`);
  }
});

test('a hill hides what lies behind it', () => {
  const rows = Array.from({ length: 21 }, () => Array.from({ length: 21 }, (_, i) => (i === 10 ? 100 : 0)));
  const g = new S.Grid({ x0: 0, y1: 210, cell: 10, w: 21, h: 21 }, Float32Array.from(rows.flat()));
  const cam = { x: 15, y: 105, ground: 0, z: 2.4, yaw: Math.PI / 2, pitch: 0 };
  assert.equal(S.hidden(g, cam, 195, 105, 0), true);
  assert.equal(S.hidden(g, cam, 80, 105, 0), false);
});

test('the seasons: fresh in spring, turning in autumn, bare in winter; less of it where there are few seasons', () => {
  const summer = S.seasonColours('summer', 52), autumn = S.seasonColours('autumn', 52), winter = S.seasonColours('winter', 52);
  assert.equal(summer.bare.size, 0);
  assert.deepEqual([...winter.bare].sort(), [...S.BARE].sort());
  assert.ok(!winter.bare.has('fir') && !winter.bare.has('pine'), 'pines and firs keep their needles');
  const red = c => c[0] - c[1];
  assert.ok(red(autumn.leaf.broad[0]) > 40 && red(summer.leaf.broad[0]) < 0, 'brown and orange leaves');
  assert.ok(S.seasonColours('spring', 52).leaf.fruit.every(c => c.every(v => v > 220)), 'fruit trees in blossom');
  // In the tropics a season is hardly one: summer's colours, and no bare trees.
  const hot = S.seasonColours('winter', 5);
  assert.equal(hot.bare.size, 0);
  assert.deepEqual(hot.leaf.broad, summer.leaf.broad);
  // In the mountains the woods are fir: they keep most of their green.
  const forest = s => s.ground[3][0];
  assert.ok(forest(S.seasonColours('winter', 45, true))[1] > forest(winter)[1], 'the green of a fir wood');
});

test('a world in the season of the ride: bare trees, snow up high; its weather is not in the build', need('freiburg'), () => {
  const w = leg(load('freiburg'), ...SCHAUINSLAND);
  const mean = (s, kind, pick = () => true) => {
    const sum = [0, 0, 0];
    let n = 0;
    for (let i = 0; i < s.runs[kind].length; i += 3) {
      for (let k = s.runs[kind][i + 1]; k < s.runs[kind][i + 1] + s.runs[kind][i + 2]; k++) {
        const v = s.idx[k];
        if (!pick(s.pos[v * 3 + 2])) continue;
        for (let c = 0; c < 3; c++) sum[c] += s.col[v * 4 + c];
        n++;
      }
    }
    return sum.map(x => x / Math.max(1, n));
  };
  const summer = S.build(w.world, w.route, { detail: 0, sky: { season: 'summer', time: 'day', weather: 'clear', lat: 47.8 } });
  const winter = S.build(w.world, w.route, { detail: 0, sky: { season: 'winter', time: 'day', weather: 'rain', lat: 47.8 } });
  assert.deepEqual(summer.uses.bare, []);
  assert.ok(winter.uses.bare.includes('broad') && !winter.uses.bare.includes('fir'));
  const top = z => z > 1120, low = z => z < 700;
  const [cold, warm] = [mean(winter, 'near', top), mean(summer, 'near', top)];
  assert.ok(Math.min(...cold) > 200 && Math.min(...warm) < 200, `snow on the top in winter: ${cold.map(Math.round)}, not in summer: ${warm.map(Math.round)}`);
  assert.ok(Math.min(...mean(winter, 'near', low)) < 200, 'none down in the valley');
  // The rain, which the shaders have (view/light.js), may come and go: the road is as dry in its colours.
  assert.deepEqual(mean(winter, 'mark'), mean(summer, 'mark'));
  assert.equal(winter.fog, summer.fog);
  const dark = Object.fromEntries(S.MATERIALS.map(m => [m.name, m.dark || 0]));
  assert.ok(dark.asphalt > 0.25 && dark.asphalt > dark.verge && dark.snow === 0, 'a wet road is darker, more than grass');
});

// A long route's world comes in pieces whose grids overlap (docs/world3d.md,
// "A world in pieces"): each draws what lies nearest its own stretch, so
// together they draw each tree and every sign once, and the ground once but for
// the squares on the line between them, which both draw (no gap). The far
// ground, which each has under it all, apart.
test('a world in pieces: each draws its own stretch, together the whole once', need('ronde'), () => {
  // Its houses near the road alone: of more than it builds a piece takes those nearest its own road.
  const w = flanders(), half = w.route.total / 2, by = S.nearestD(w.route, w.world.lat0, w.world.lon0), at = S.placer(w.route, w.world.lat0, w.world.lon0);
  w.world = { ...w.world, houses: w.world.houses.filter(([x, y]) => { const p = at(by(x, y)); return Math.hypot(p.x - x, p.y - y) < 500; }) };
  const whole = S.build(w.world, w.route), [a, b] = [[0, half], [half, w.route.total]].map(span => S.build(w.world, w.route, { span }));
  assert.ok(Math.abs(a.stats.trees + b.stats.trees - whole.stats.trees) < 3, 'every tree once, but for one or two where they meet');
  assert.equal(a.signs.length + b.signs.length, whole.signs.length, 'every sign once');
  assert.ok(a.signs.length && b.signs.length, 'each its own signs');
  const near3 = s => { let n = s.stats.triangles; for (let i = 2; i < s.runs.far.length; i += 3) n -= s.runs.far[i] / 3; return n; }, tris = near3(a) + near3(b);
  assert.ok(tris >= near3(whole) && tris < near3(whole) * 1.01, `${tris} triangles in two pieces, ${near3(whole)} whole`);
  // Each route point's own place is nearest to it, or to one before it at the same place.
  const near = S.nearestD(w.route, w.world.lat0, w.world.lon0), place = S.placer(w.route, w.world.lat0, w.world.lon0);
  const kx = 111195.08 * Math.cos((w.world.lat0 * Math.PI) / 180);
  for (let i = 0; i < w.route.n; i += 7) {
    const x = (w.route.lon[i] - w.world.lon0) * kx, y = (w.route.lat[i] - w.world.lat0) * 111195.08, d = near(x, y);
    assert.ok(d <= i * w.route.step + 1e-6, `point ${i}: ${d}`);
    if (d < i * w.route.step - 1e-6) assert.ok(Math.hypot(place(d).x - place(i * w.route.step).x, place(d).y - place(i * w.route.step).y) < 15);
  }
});

test('a route whose heights lie 40 m under the map: the water moves with the land round it, no pond stands up out of it', need('groesbeek'), () => {
  // A GPX of other heights than the map's (or none, ridden flat): the land
  // near the road goes down to it, and its ponds with it, else each stands
  // up as a pillar of one cell (seen at Nijmegen's Zevenheuvelenweg).
  const { world, route } = leg(load('groesbeek'), ...HILLS);
  const s = S.build(world, { ...route, ele: route.ele.map(e => e - 40) }), { w, h, data } = s.ground;
  let up = 0;
  for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) {
    const k = j * w + i;
    if (Math.min(data[k] - data[k - 1], data[k] - data[k + 1], data[k] - data[k - w], data[k] - data[k + w]) > 20) up++;
  }
  assert.equal(up, 0);
});

// A canal along a cycle path on land that falls 1 m: the map has the water as high as the land, and level it stood over the path at the low
// end (seen in the Bollenstreek). It lies half a metre under the path or more, level but for less than one sees, and its bank is no water.
test('no water stands over the road beside it', () => {
  const [W0, H0] = [40, 80], y = j => 595 - j * 10, high = v => 2 - Math.min(1, Math.max(0, v / 400));
  const rows = Array.from({ length: H0 }, (_, j) => Array(W0).fill(high(y(j)))), wet = (u, v) => u > -28 && u < -4 && v > 0 && v < 400;
  const classes = Array.from({ length: H0 * 2 }, (_, j) => Array.from({ length: W0 * 2 }, (_, i) => (wet(-197.5 + i * 5, 597.5 - j * 5) ? 8 : 2)));
  const head = { v: 1, id: 't', lat0: 52.2, lon0: 4.5, style: 'nl', land: 'NL', near: { x0: -200, y1: 600, cell: 10 }, cls: { x0: -200, y1: 600, cell: 5 }, houses: [], trees: [], roads: [], own: [] };
  const route = R.build('canal', Array.from({ length: 81 }, (_, i) => ({ lat: 52.2 + (i * 5) / M, lon: 4.5, ele: high(i * 5) })), { smooth: 0 });
  const W = S.raise(S.decode(pack(head, rows, classes)), route), s = packWorld(W), by = [];
  for (const p of W.road) for (const off of [-8, -12]) {
    const level = W.waterAt(p.x + p.ca * off, p.y - p.sa * off);
    if (level !== null) by.push([p.m, level - p.z, level]);
  }
  assert.ok(by.length > 200, `water beside it at ${by.length} places`);
  for (const [m, up] of by) assert.ok(up < -0.45, `at ${m} m the water lies ${up.toFixed(2)} m over the road`);
  for (let i = 2; i < by.length; i++) if (by[i][0] - by[i - 2][0] < 5) assert.ok(Math.abs(by[i][2] - by[i - 2][2]) < 0.1, `a step in the water at ${by[i][0]} m`);
  for (const [, n] of triangles(s, 'road')) {
    const v = [0, 1, 2].map(k => s.idx[n + k]);
    if (!v.every(i => s.mat[i * 4] === S.WATER_MAT && s.pos[i * 3] < 0 && s.pos[i * 3 + 1] > 10 && s.pos[i * 3 + 1] < 390)) continue;
    const over = Math.max(...v.map(i => s.pos[i * 3 + 2] - (W.levelBy(s.pos[i * 3], s.pos[i * 3 + 1]) ?? -Infinity)));
    assert.ok(over < 0.05, `water ${over.toFixed(2)} m up its bank`);
  }
});

// Far off the earth curves away below the eye: what lies at the eye's
// height is drawn as much lower as d² / 2·EARTH m is at d m off, EARTH a
// little more than the earth's radius for the light bending round it.
test('the earth curves away below what lies far off', () => {
  assert.ok(S.EARTH > 6371000 && S.EARTH < 1.2 * 6371000, `${S.EARTH} m`);
  const cam = { x: 0, y: 0, z: 2, ground: 0, yaw: 0, pitch: 0 }, view = S.lens(cam, 600, 400);
  for (const d of [100, 10000, 100000]) {
    const [, y, , px] = view.project(0, d, cam.z / S.EX);
    near(y - 200, (px * d * d) / (2 * S.EARTH), 1e-9, `${d} m off`);
  }
});

// The sky's picture is drawn by the way each pixel looks (view/world3d.js).
test('the way a point of the screen looks is the way to what lens draws there, also with the picture off the middle', () => {
  const cam = { x: 10, y: -20, z: 105, ground: 100, yaw: 0.7, pitch: -0.12 };
  for (const fr of [undefined, { x: 100, y: 0, w: 500, h: 300 }]) {
    const view = S.lens(cam, 600, 400, fr), r = S.rays(view.m);
    for (const [x, y, z] of [[60, 30, 101], [-40, 80, 130], [10, 200, 90]]) {
      const [px, py] = view.project(x, y, z), sx = (2 * px) / 600 - 1, sy = 1 - (2 * py) / 400;
      const way = [0, 1, 2].map(i => r[i] * sx + r[3 + i] * sy + r[6 + i]), to = [x - cam.x, y - cam.y, view.lift(z, x - cam.x, y - cam.y)];
      const unit = v => v.map(c => c / Math.hypot(...v));
      unit(way).forEach((c, i) => assert.ok(Math.abs(c - unit(to)[i]) < 1e-5, `${[x, y, z]}: ${way} towards ${to}`));
    }
  }
});

// The dunes north of Noordwijk are grass with a bush here and there, as on photos, and no wood of bushes.
test('dunes are grass with few bushes', need('bollenstreek'), () => {
  const w = load('bollenstreek'), D = metreAt(w.route, DUNES), span = [D - 150, D + 150];
  const W = S.raise(S.crop(w.world, w.route, span), w.route, { span }), p = S.placer(w.route, W.world.lat0, W.world.lon0)(D), { trees } = packWorld(W);
  const near = kind => { let n = 0; for (let i = 0; i < trees[kind].length; i += 8) n += Math.hypot(trees[kind][i] - p.x, trees[kind][i + 1] - p.y) < 100; return n; };
  const bushes = ['bush', 'hazel', 'thorn'].reduce((n, k) => n + (trees[k] ? near(k) : 0), 0);
  assert.ok(bushes > 0 && bushes < 450, `${bushes} bushes on 3 ha`);
  assert.ok(near('grass') > 100 && !near('fern'), 'grass, no ferns');
});

// Under another road the land is lowered, so that it does not come through; the pavement beside it goes down to that, and hung in pits
// behind the kerb. On Mr. Visserplein (Amsterdam), nearly all of it hangs less than 10 cm at the road's edge.
test('the paving beside another road does not hang into it', need('amsterdam'), () => {
  const w = load('amsterdam'), D = metreAt(w.route, VISSERPLEIN), span = [D - 150, D + 150];
  const W = S.raise(S.crop(w.world, w.route, span), w.route, { span }), { slots, way, own, drawn } = W.small, n = W.near.w, hang = [];
  const at = (i, j) => { const s = slots[(j >> 2) * n + (i >> 2)]; return s >= 0 ? s * 16 + (j & 3) * 4 + (i & 3) : -1; };
  for (let j = 0; j < W.near.h * 4 - 4; j++) for (let i = 0; i < n * 4 - 4; i++) for (const [a, b] of [[at(i, j), at(i + 1, j)], [at(i, j), at(i, j + 1)]]) {
    if (a < 0 || b < 0 || way[a] < 0.1 === way[b] < 0.1) continue;
    const [under, out] = way[a] < 0.1 ? [a, b] : [b, a];
    hang.push(((own[under] - drawn[under]) * way[out]) / (way[out] - way[under]));
  }
  const least = hang.sort((a, b) => a - b)[Math.floor(hang.length * 0.85)];
  assert.ok(hang.length > 1000 && least < 0.12, `${least.toFixed(2)} m, at ${hang.length} edges`);
});
