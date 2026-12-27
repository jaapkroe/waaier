import assert from 'node:assert/strict';
import * as S from '../web/js/engine/scenery.js';
import { MAT } from '../web/js/engine/world/land.js';
import { STRETCHES } from '../web/js/engine/stretches.js';

// Small worlds of the 3D world, made here for the tests, and what lies in
// them: a road 600 m north, of the map's class k, over land of class
// `land` whose height is z(x, y), m east of the road and m along it; the road's own height, where the map has it otherwise: runs(x, y).
export const M = 111195.08, LAT = 45, LON = 6, KX = M * Math.cos((LAT * Math.PI) / 180), LONG = 600;
export const near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what || ''} ${a} is not within ${by} of ${b}`);
export const nameOf = m => S.MATERIALS[m - 1]?.name || (m >= 32 ? 'front' : 'plain');
export function world({ z, k = 'secondary', land = 2, style = 'alps', country = 'FR', bend = () => 0, from = [LAT, LON], ...more }) {
  const [LAT, LON] = from, KX = M * Math.cos((LAT * Math.PI) / 180);
  const cell = 10, w = 60, h = 100, x0 = -300, y1 = 800, n = more.pts?.length || LONG / 10 + 1;
  const g = { x0, y1, cell, w, h }, at = (i, j) => [x0 + (i + 0.5) * cell, y1 - (j + 0.5) * cell];
  const heights = Float32Array.from({ length: w * h }, (_, i) => z(...at(i % w, Math.floor(i / w))));
  const c = { x0, y1, cell: 5, w: w * 2, h: h * 2 }, cls = Uint8Array.from({ length: c.w * c.h }, (_, i) => {
    const x = x0 + ((i % c.w) + 0.5) * 5, y = y1 - (Math.floor(i / c.w) + 0.5) * 5;
    return typeof land === 'function' ? land(x, y) : land;
  });
  const pts = more.pts || Array.from({ length: n }, (_, i) => [bend(i * 10), i * 10]);
  const lat = pts.map(([, y]) => LAT + y / M), lon = pts.map(([x]) => LON + x / KX), ele = pts.map(([x, y]) => (more.runs || z)(x, y) - (more.under || 0));
  let total = 0;
  for (let i = 1; i < n; i++) total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  const route = { n, step: total / (n - 1), total, loop: !!more.loop, lat, lon, ele, grade: ele.map(() => 0) };
  const made = { id: 't', lat0: LAT, lon0: LON, style, land: country, near: new S.Grid(g, heights), cls: new S.Grid(c, cls), far: null, view: null, houses: [], trees: [], roads: [],
    own: Array(n).fill([k, null]), ...more };
  const make = { s: S.build, W: S.raise }, once = {}, of = k => (once[k] ||= make[k](made, route, { detail: more.detail ?? 1, lines: more.across }));
  return { world: made, route, get s() { return of('s'); }, get W() { return of('W'); } };
}
// The triangles of that world with stretches of its own (stretches.js), each [from, to, what] in m along its road; or its W.
export function having(list, options, of = 's') {
  STRETCHES.t = list.map(([a, b, has]) => ({ from: [LAT + a / M, LON], to: [LAT + b / M, LON], has }));
  try { return world(options)[of]; } finally { delete STRETCHES.t; }
}
// The corners of its triangles of a kind, [x, y, z] each; and its fittings of those kinds, {x, y, z, l, w, h, turn}.
export const corners = (s, kind) => { const out = []; for (let r = s.runs[kind], i = 0; i < r.length; i += 3) for (let n = r[i + 1]; n < r[i + 1] + r[i + 2]; n++) out.push([...s.pos.subarray(s.idx[n] * 3, s.idx[n] * 3 + 3)]); return out; };
export const fitted = (W, ...kinds) => [...W.blocks.values()].flatMap(b => kinds.flatMap(k => {
  const { n, f, s } = b.fits[k] || { n: 0 };
  return Array.from({ length: n }, (_, i) => ({ x: f[i * 8], y: f[i * 8 + 1], z: f[i * 8 + 2], l: s[i * 16 + 6] / 200, w: s[i * 16 + 7] / 200, h: s[i * 16 + 8] / 200, turn: (s[i * 16 + 9] * 2 * Math.PI) / 65536 }));
}));
// The corners of what is drawn only near (deco), [x, y, z] each, three to a triangle, without the loose stones beside the road.
export function small(s) {
  const out = [];
  for (let r = s.runs.deco, i = 0; i < r.length; i += 3) for (let n = r[i + 1]; n < r[i + 1] + r[i + 2]; n++) {
    if (s.mat[s.idx[n] * 4] !== MAT.rock) out.push([...s.pos.subarray(s.idx[n] * 3, s.idx[n] * 3 + 3)]);
  }
  return out;
}
// The triangles over (x, y), topmost first: [its height there, what it is of].
export function over(s, x, y, kinds = ['close', 'road', 'near']) {
  const out = [];
  for (const kind of kinds) for (let r = s.runs[kind], i = 0; i < r.length; i += 3) {
    const b = s.boxes.subarray(r[i] * 6, r[i] * 6 + 6);
    if (b[0] > x || b[3] < x || b[1] > y || b[4] < y) continue;
    for (let n = r[i + 1]; n < r[i + 1] + r[i + 2]; n += 3) {
      const [A, B, C] = [0, 1, 2].map(q => s.pos.subarray(s.idx[n + q] * 3, s.idx[n + q] * 3 + 3));
      const d = (B[1] - C[1]) * (A[0] - C[0]) + (C[0] - B[0]) * (A[1] - C[1]);
      const u = ((B[1] - C[1]) * (x - C[0]) + (C[0] - B[0]) * (y - C[1])) / d, v = ((C[1] - A[1]) * (x - C[0]) + (A[0] - C[0]) * (y - C[1])) / d;
      if (!(u >= 0 && v >= 0 && u + v <= 1)) continue;
      const own = s.mat.subarray(s.idx[n] * 4, s.idx[n] * 4 + 4);
      out.push([u * A[2] + v * B[2] + (1 - u - v) * C[2], own[3] < 3 ? 'between two' : nameOf(own[0])]);
    }
  }
  return out.sort((a, b) => b[0] - a[0]);
}
export const top = (s, x, y) => over(s, x, y)[0] || [NaN, 'nothing'];
