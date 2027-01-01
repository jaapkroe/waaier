// The built world as the page and the GPU have it (scenery.js).
import { FIT, FITS } from '../fittings.js';
import { leewayOf } from './camera.js';
import { TREES } from './kinds.js';
import { crowns } from './crowns.js';
import { FARM, FOREST, MEADOW, PLANTS, ROCK, SEA, SNOW, TOWN, WATER, WATER_MAT, paint } from './land.js';
import { KINDS } from './levels.js';
import { hash2, hex } from './maths.js';
import { Packed } from './mesh.js';

// What is in a world as far as it is built that a picture is made of (view/pictures.js): the materials of its corners, by
// number (Mesh.v), and its kinds of trees and plants, of which `bare` have no leaves now.
export function usesOf({ blocks, now }) {
  const mats = new Uint8Array(256), kinds = new Set();
  for (const b of blocks?.values() || []) {
    for (const { m, nv } of Object.values(b.m)) for (let i = 0; i < nv * 4; i += 4) mats[m[i]] = 1;
    for (const k in b.trees) if (b.trees[k].n) kinds.add(k);
  }
  return { mats: [...mats.keys()].filter(m => m && mats[m]), trees: [...TREES, ...PLANTS].filter(k => kinds.has(k)), bare: [...now.bare] };
}

// All in a few arrays for the GPU.
// The water of the blocks: [block, how high it lies, m²] after each other, of each the height most of it lies at. Not the far
// ground's under the near, where it lies out of sight, lower (ground.js's drawFarGround).
function watersOf({ pos, mat, idx }, runs, { near, piece, covered, edge }) {
  const under = (x, y) => (piece ? covered(x, y, edge) < Infinity : near.inside(x, y));
  const out = [];
  for (const kind of ['near', 'far']) for (let r = 0; r < runs[kind].length; r += 3) {
    const at = new Map();
    for (let i = runs[kind][r + 1], end = i + runs[kind][r + 2]; i < end; i += 3) {
      const [a, b, c] = [idx[i] * 3, idx[i + 1] * 3, idx[i + 2] * 3];
      if ([a, b, c].some(v => mat[(v / 3) * 4] !== WATER_MAT || mat[(v / 3) * 4 + 3] < 3)) continue;
      if (kind === 'far' && under((pos[a] + pos[b] + pos[c]) / 3, (pos[a + 1] + pos[b + 1] + pos[c + 1]) / 3)) continue;
      const z = (pos[a + 2] + pos[b + 2] + pos[c + 2]) / 3, m2 = Math.abs((pos[b] - pos[a]) * (pos[c + 1] - pos[a + 1]) - (pos[c] - pos[a]) * (pos[b + 1] - pos[a + 1])) / 2;
      const one = at.get(Math.round(z * 2)) || [0, 0];
      at.set(Math.round(z * 2), [one[0] + m2, one[1] + m2 * z]);
    }
    const [m2, sum] = [...at.values()].reduce((a, b) => (b[0] > a[0] ? b : a), [0, 0]);
    if (m2) out.push(runs[kind][r], sum / m2, m2);
  }
  return Float32Array.from(out);
}

// What the relief of the mountains is painted from (view/relief.js): the heights of the near ground, of the far ground and of the
// far view, the height the snow begins at (m), and the two tones of the rock, 0..1; none at a level without, nor in a world
// without mountains. And what covers the last two (covers: a picture of each), the tones of the crowns of a wood low and high up, and of the roofs.
function reliefOf({ DET, S, now, near, ground, far, view, own, snowy }) {
  if (!DET.relief || !far) return null;
  const crown = crowns(S, now), low = crown(WOODS[0]) || crown(0) || own[FOREST][0], high = crown(WOODS[1]) || low, tone = l => l.flatMap(c => c.slice(0, 3).map(v => v / 255));
  const grids = [{ ...near, data: ground }, far, view].filter(Boolean).map(({ x0, y1, cell, w, h, data }) => ({ x0, y1, cell, w, h, data: Float32Array.from(data) }));
  return { grids, snow: Math.max(1, snowy), rock: tone(own[ROCK].slice(0, 2)), covers: [far, view || far].map(g => coverOf(g.cls || BLANK, own, now.fields)),
    woods: tone([low, high]), roof: tone([hex(S.roofs[0])]), from: DET.trees };
}

// The colour of each cell of what covers the land far off (cls), and in alpha what stands on it: 0 houses, 0.5 nothing, 1 a wood, so
// that between a town and a wood it is open. A wood's own colour is that of its clearings.
function coverOf(cls, own, fields) {
  const out = new Uint8Array(cls.w * cls.h * 4);
  cls.data.forEach((k, n) => {
    const acc = [0, 0, 0], r = hash2(n % cls.w, Math.floor(n / cls.w));
    if (k === SNOW) acc.fill(243);
    else paint(acc, k === FOREST || k === WATER || k === SEA ? MEADOW : k, k === FARM ? r : 0.3 + 0.4 * r, 1, own, fields);
    out.set([...acc, k === TOWN ? 0 : k === FOREST ? 255 : 128], 4 * n);
  });
  return { w: cls.w, h: cls.h, data: out };
}
const BLANK = { w: 1, h: 1, data: [MEADOW] };
// Where water lies wide enough for a storm to take spray from: squares of WIDE classes, 2 the sea, 1 water inland, 0 land; null without any.
const WIDE = 8;
function wideWater(cls) {
  const w = Math.floor(cls.w / WIDE), h = Math.floor(cls.h / WIDE), data = new Uint8Array(w * h);
  const at = (i, j) => cls.data[(j * WIDE + (WIDE >> 1)) * cls.w + i * WIDE + (WIDE >> 1)];
  const wet = (i, j) => (i < 0 || j < 0 || i >= w || j >= h ? -1 : at(i, j) === SEA ? 2 : at(i, j) === WATER ? 1 : 0);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const k = wet(i, j);
    if (k > 0 && [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([a, b]) => wet(i + a, j + b))) data[j * w + i] = k;
  }
  return data.some(Boolean) ? { x0: cls.x0, y1: cls.y1, cell: cls.cell * WIDE, w, h, data } : null;
}
const WOODS = [500, 1500]; // m: how high the two tones of a wood are of

export function packWorld(W) {
  const {
    world, route, detail, t0, phase, style, riding, near, road, between, ground, blocks, bridges, partsOf, houses, signs, life,
  } = W;
  phase('pack');
  // Kind by kind, and within a kind block by block, squares of blocks within
  // squares (Morton's order): those in sight that lie together are then one draw.
  const spread = v => {
    let x = (v + 0x4000) & 0x7fff;
    for (const [by, mask] of [[8, 0xff00ff], [4, 0xf0f0f0f], [2, 0x33333333], [1, 0x55555555]]) x = (x | (x << by)) & mask;
    return x;
  };
  const turn = new Map([...blocks.values()].map(b => [b, spread(b.bx) + 2 * spread(b.by)])), order = (a, b) => a.far - b.far || turn.get(a) - turn.get(b);
  const list = [...blocks.values()].filter(b => b.far < 2).sort(order);
  const groves = [...blocks.values()].filter(b => b.far === 2).sort(order);
  const decos = [...blocks.values()].filter(b => b.far === 3 && (b.m.deco?.ni || Object.keys(b.fits).length)).sort(order);
  const boxes = new Float32Array(list.length * 6), groveBoxes = new Float32Array(groves.length * 6), decoBoxes = new Float32Array(decos.length * 6);
  list.forEach((b, n) => boxes.set(b.box, n * 6));
  groves.forEach((b, n) => groveBoxes.set(b.box, n * 6));
  decos.forEach((b, n) => decoBoxes.set(b.box, n * 6));
  const nt = Object.fromEntries([...TREES, ...PLANTS].map(k => [k, 0]));
  for (const b of groves) for (const k in b.trees) nt[k] += b.trees[k].n;
  const many = kinds => kinds.reduce((n, k) => n + nt[k], 0);
  const all = new Packed([...list, ...decos].flatMap(b => Object.values(b.m)));
  const trees = Object.fromEntries([...TREES, ...PLANTS].map(k => [k, new Float32Array(nt[k] * 8)]));
  // Per kind: [block, first, count] after each other; count in indices, or in trees.
  const runs = {};
  for (const kind of [...KINDS, 'deco']) {
    const r = [], from = kind === 'deco' ? decos : list;
    for (let n = 0; n < from.length; n++) {
      const m = from[n].m[kind];
      if (!m || !m.ni) continue;
      r.push(n, all.i, all.add(m));
    }
    runs[kind] = Int32Array.from(r);
  }
  const waters = watersOf(all, runs, W);
  for (const kind of [...TREES, ...PLANTS]) {
    const r = [];
    let t0 = 0;
    for (let n = 0; n < groves.length; n++) {
      const t = groves[n].trees[kind];
      if (!t || !t.n) continue;
      trees[kind].set(t.a.subarray(0, t.n * 8), t0 * 8);
      r.push(n, t0, t.n);
      t0 += t.n;
    }
    runs[kind] = Int32Array.from(r);
  }
  // The fittings, by kind, in the small blocks.
  const fits = {};
  for (const kind of FITS) {
    const r = [], all2 = new Uint8Array(decos.reduce((n, b) => n + (b.fits[kind]?.n || 0), 0) * FIT);
    let first = 0;
    decos.forEach((b, n) => {
      const f = b.fits[kind];
      if (!f?.n) return;
      all2.set(f.bytes, first * FIT);
      r.push(n, first, f.n);
      first += f.n;
    });
    fits[kind] = all2;
    runs[kind] = Int32Array.from(r);
  }
  // The width of the road in the middle of its widths, where the map has it (of a piece that is baked by itself, its own stretch): of all
  // the route, so that every piece has the riders on the same line.
  const mid = list => { const w = (list.length ? list : road).map(p => p.q.w).sort((a, b) => a - b); return w[w.length >> 1]; };
  return {
    pos: all.pos, nrm: all.nrm, col: all.col, mat: all.mat, idx: all.idx, trees, fits, runs, boxes, groves: groveBoxes, decos: decoBoxes, signs, detail, life,
    waters, open: wideWater(world.cls), relief: reliefOf(W), fields: Float32Array.from(W.now.fields.flatMap(c => c.map(v => v / 255))),
    ground: { x0: near.x0, y1: near.y1, cell: near.cell, w: near.w, h: near.h, data: ground },
    lat0: world.lat0, lon0: world.lon0, style, land: world.land || '', fog: world.fog || 3500, by: world.by || '', uses: usesOf(W),
    // m right of the middle of the road (- left), where the riders' path is: on their side, 1.9 m in from its edge
    lane: riding * Math.max(0, mid(road.filter(p => p.k)) / 2 - 1.9), leeway: leewayOf(W.place, road.map(p => p.q.w / 2)),
    // How the road falls to its sides at each sample, left and right (riseAt).
    falls: Float32Array.from(road.flatMap(p => p.fall)),
    // How much higher its middle is there than the route has it: that of a velodrome's track, which is banked (sides.js).
    lifts: Float32Array.from(road, p => p.lift || 0),
    // And of the roads of who explores where each sample is, for the way one rides over them (explore.js's course): x, y, z, dir.
    roads: route.n ? null : Float32Array.from(road.flatMap((p, n) => (between[n] ? [NaN, NaN, NaN, NaN] : [p.x, p.y, p.z, p.dir]))),
    stats: {
      vertices: all.v, triangles: all.i / 3, trees: many(TREES), plants: many(PLANTS), fittings: FITS.reduce((n, k) => n + fits[k].length / FIT, 0), blocks: list.length,
        groves: groves.length, decos: decos.length, houses,
      parts: partsOf, bridges, detail,
      ms: Date.now() - t0,
    },
  };
}
