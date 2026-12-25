// What cannot be in the 3D world: each route's is built as the app builds it,
// and measured by a few laws of the real one (LAWS). What breaks one is named
// with where it is along our road, how far off, how large, and how much of it a
// rider sees: its size over how far off it is; the most first.
//   node test/odd.mjs [--routes groesbeek,marin] [--jobs 4] [--top 40] [--law foot,loose] [--why]
// --why builds each world a second time to say which line of the builder made it.
// Not in `make test`: it takes some half a minute a route. test/scenery.test.mjs
// holds each route to what it has now.
import { existsSync, readFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { gunzipSync } from 'node:zlib';
import { FIT, FITS, Fits } from '../web/js/engine/fittings.js';
import { unpack } from '../web/js/engine/route.js';
import * as S from '../web/js/engine/scenery.js';
import { FRONTS, FRONT_AT } from '../web/js/engine/things.js';
import { EX } from '../web/js/engine/world/levels.js';
import { ROADS } from './roads.mjs';

export const LAWS = {
  foot: 'stands on nothing: no land, deck or other thing that rests lies within TOUCH of any of it',
  loose: 'a post, hanger or cable that does not reach what it belongs to',
  ends: 'a road, path or deck ends in the air: beyond its edge it goes down, with no face under that edge',
  gap: 'along the middle of a road of the map there is no road for a while, and the land lies lower',
  step: 'a road goes up or down at once',
  under: 'the land lies over a road',
  across: 'something upright stands in a carriageway or a path',
  dips: 'a road goes up and down as no road does',
  leans: 'a road leans over sideways as no road does',
  land: 'the land lies over or under both the height map and our road beside it',
  waves: 'the land goes up and down beside a level road, as the height map does not',
  water: 'water lies on a slope, or a brook falls otherwise than its land',
  smear: 'the picture of a face is stretched',
};
// What a route has of all these together, of what a rider sees well (and that is within NEAR m of our road): the number after its
// name here, and what test/scenery.test.mjs holds it to.
export const NEAR = 100;
export const heavy = found => found.reduce((sum, f) => sum + (f.seen >= 0.5 ? f.seen : 0), 0);
const FAR = 250;     // m from our road: what lies further off is not looked at, unless odd is told otherwise
const TOUCH = 0.35;  // m: nearer than this one thing rests on, or hangs from, another
const DROP = 0.35;   // m that it goes down beyond the edge of what one rides or walks on, with nothing under that
const CELL = 4;      // m: the squares the triangles are filed in

const matOf = name => S.MATERIALS.findIndex(m => m.name === name) + 1;
const PAVED = new Set(['asphalt', 'setts', 'clinkers', 'gravel', 'dirt', 'slabs'].map(matOf)), SLABS = matOf('slabs');
const WATER = 31; // land.js's WATER_MAT
const isLand = (mat, kind) => mat === WATER || (mat > 0 && mat <= S.MATERIALS.length && (!PAVED.has(mat) || (mat === SLABS && kind === 'near')));
// What one rides over a rider's height at: m over the road.
const HIGH = [0.35, 0.8, 1.4, 2.2];

// The triangles of the world within FAR of our road, those of its fittings
// too, and what is known of each: its corners (P, nine numbers), its material,
// the kind of mesh, how level it lies (up, 0..1, as in the real world) and what
// it is a part of (of: [block, kind, its number there]).
export class Solid {
  constructor(W, far = FAR) {
    Object.assign(this, { W, far });
    const { road } = W, near = new Map(), Q = 32;
    const xs = road.map(p => p.x), ys = road.map(p => p.y), lo = a => a.reduce((m, v) => Math.min(m, v), Infinity) - far - 64, hi = a => a.reduce((m, v) => Math.max(m, v), -Infinity) + far + 64;
    this.x0 = lo(xs); this.y0 = lo(ys); this.w = Math.ceil((hi(xs) - this.x0) / CELL); this.h = Math.ceil((hi(ys) - this.y0) / CELL);
    // How far our road is, by squares of Q m.
    this.off = (x, y) => {
      const k = `${Math.floor(x / Q)},${Math.floor(y / Q)}`;
      if (!near.has(k)) near.set(k, W.nearRoad((Math.floor(x / Q) + 0.5) * Q, (Math.floor(y / Q) + 0.5) * Q, far + Q).d);
      return near.get(k);
    };
    let room = 1 << 18;
    this.n = 0; this.P = new Float32Array(room * 9); this.mat = new Uint8Array(room); this.kind = new Uint8Array(room); this.up = new Float32Array(room); this.part = new Int32Array(room); this.verts = new Int32Array(room * 3);
    const more = () => {
      room *= 2;
      for (const k of ['P', 'mat', 'kind', 'up', 'part', 'verts']) { const a = new this[k].constructor(this[k].length * 2); a.set(this[k]); this[k] = a; }
    };
    const put = (c, mat, kind, part) => {
      if (this.n === room) more();
      const o = this.n * 9;
      for (let i = 0; i < 9; i++) this.P[o + i] = c[i];
      const [ux, uy, uz, wx, wy, wz] = [c[3] - c[0], c[4] - c[1], c[5] - c[2], c[6] - c[0], c[7] - c[1], c[8] - c[2]];
      const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, l = Math.hypot(nx, ny, nz);
      this.mat[this.n] = mat; this.kind[this.n] = kind; this.part[this.n] = part; this.up[this.n] = l > 1e-9 ? Math.abs(nz) / l : 0;
      this.n++;
    };
    const c = new Float64Array(9);
    this.meshes = []; // [first, one past the last, block, its mesh or its fittings]
    for (const [key, b] of W.blocks) if (b.far === 0 || b.far === 3) for (const kind of ['close', 'road', 'near', 'deco']) {
      const m = b.m[kind];
      if (!m) continue;
      const first = this.n, nr = KIND.indexOf(kind);
      for (let i = 0; i < m.ni; i += 3) {
        // Of the lowest of its corners' materials, but land before what is laid on it, and water only where all three are.
        let mat = 255, most = 0;
        for (let k = 0; k < 3; k++) {
          const v = m.i[i + k], q = m.m[v * 4];
          for (let a = 0; a < 3; a++) c[k * 3 + a] = m.p[v * 3 + a];
          if (q < mat) mat = q;
          if (q > most && q !== WATER) most = q;
        }
        if (this.off(c[0], c[1]) <= far) put(c, most && isLand(most, kind) && !isLand(mat, kind) ? most : mat, nr, i / 3);
      }
      if (this.n > first) this.meshes.push({ first, last: this.n, key, m });
    }
    // The fittings: a box each, as view/shaders/fittings.js turns and tilts it; of a window its face.
    const TURN = (2 * Math.PI) / 65536, ring = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];
    for (const [key, b] of W.blocks) for (const kind of FITS) {
      const f = b.fits?.[kind], first = this.n;
      if (!f) continue;
      for (let i = 0; i < f.n; i++) {
        const o = i * FIT, x = f.f[o >> 2], y = f.f[(o >> 2) + 1], z = f.f[(o >> 2) + 2], [l, w, h] = [6, 7, 8].map(k => f.s[(o >> 1) + k] * 0.005), turn = f.s[(o >> 1) + 9] * TURN, tilt = f.s[(o >> 1) + 14] * TURN;
        if (this.off(x, y) > far) continue;
        const [ct, st, ca, sa] = [Math.cos(turn), Math.sin(turn), Math.cos(tilt), Math.sin(tilt)], open = kind === 'window' || kind === 'shuttered', taper = open ? 1 : f.b[o + 27] / 255;
        const at = (u, v, t) => {
          let px = u * l * (t ? taper : 1), pz = t * h;
          const py = v * (open ? 0 : w) * (t ? taper : 1);
          if (!open) [px, pz] = [ca * px - sa * pz, sa * px + ca * pz];
          return [x + ct * px - st * py, y + st * px + ct * py, z + pz / EX];
        };
        const faces = open ? [[at(-0.5, 0, 0), at(0.5, 0, 0), at(0.5, 0, 1), at(-0.5, 0, 1)]]
          : [ring.map(([u, v]) => at(u, v, 0)), ring.map(([u, v]) => at(u, v, 1)), ...ring.map(([u, v], k) => { const [a, d] = ring[(k + 1) % 4]; return [at(u, v, 0), at(a, d, 0), at(a, d, 1), at(u, v, 1)]; })];
        for (const q of faces) for (const [a, d, e] of [[0, 1, 2], [0, 2, 3]]) {
          for (let k = 0; k < 3; k++) { c[k] = q[a][k]; c[k + 3] = q[d][k]; c[k + 6] = q[e][k]; }
          put(c, 0, KIND.indexOf(kind), i);
        }
      }
      if (this.n > first) this.meshes.push({ first, last: this.n, key });
    }
    this.#weld();
    this.#file();
  }
  // What triangle t is of: [block, kind, its number there].
  of(t) { return [this.meshes.find(m => t < m.last).key, KIND[this.kind[t]], this.part[t]]; }
  // Corners in one place (2 cm) by one number: verts then holds those.
  #weld() {
    const { n, P, verts } = this, size = 1 << Math.ceil(Math.log2(n * 6 + 2)), mask = size - 1, table = new Int32Array(size).fill(-1), at = new Int32Array(n * 9), own = new Int32Array(n * 3);
    for (let i = 0; i < n * 9; i++) at[i] = Math.round(P[i] * 50);
    let many = 0;
    for (let c = 0; c < n * 3; c++) {
      const x = at[c * 3], y = at[c * 3 + 1], z = at[c * 3 + 2];
      let h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & mask;
      for (; table[h] >= 0; h = (h + 1) & mask) { const q = table[h] * 3; if (at[q] === x && at[q + 1] === y && at[q + 2] === z) break; }
      if (table[h] < 0) { table[h] = c; own[c] = many++; } else own[c] = own[table[h]];
      verts[c] = own[c];
    }
    this.corners = many;
  }
  // The land and what is not land apart, each by squares; and the box of each triangle.
  #file() {
    const { n, P, x0, y0, w, h } = this, N = w * h, B = (this.B = new Float32Array(n * 6));
    for (let t = 0, o = 0, q = 0; t < n; t++, o += 9, q += 6) for (let a = 0; a < 3; a++) {
      B[q + a] = Math.min(P[o + a], P[o + a + 3], P[o + a + 6]);
      B[q + a + 3] = Math.max(P[o + a], P[o + a + 3], P[o + a + 6]);
    }
    const box = (t, fn) => {
      const q = t * 6, i0 = Math.max(0, Math.floor((B[q] - x0) / CELL)), i1 = Math.min(w - 1, Math.floor((B[q + 3] - x0) / CELL)), j0 = Math.max(0, Math.floor((B[q + 1] - y0) / CELL)), j1 = Math.min(h - 1, Math.floor((B[q + 4] - y0) / CELL));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) fn(j * w + i);
    };
    this.lands = Uint8Array.from({ length: n }, (_, t) => (isLand(this.mat[t], KIND[this.kind[t]]) ? 1 : 0));
    this.files = [0, 1].map(of => {
      const count = new Int32Array(N + 1);
      for (let t = 0; t < n; t++) if (this.lands[t] === of) box(t, k => count[k + 1]++);
      for (let k = 0; k < N; k++) count[k + 1] += count[k];
      const at = count.slice(), list = new Int32Array(count[N]);
      for (let t = 0; t < n; t++) if (this.lands[t] === of) box(t, k => { list[at[k]++] = t; });
      return { count, list };
    });
  }
  // The triangles in the squares within r m of (x, y), of what is no land (0), of the land (1) or of both: fn(t), until it says true.
  about(x, y, r, fn, of = 2) {
    if (of === 2) return this.about(x, y, r, fn, 0) || this.about(x, y, r, fn, 1);
    const { x0, y0, w, h } = this, { count, list } = this.files[of];
    const i0 = Math.max(0, Math.floor((x - r - x0) / CELL)), i1 = Math.min(w - 1, Math.floor((x + r - x0) / CELL)), j0 = Math.max(0, Math.floor((y - r - y0) / CELL)), j1 = Math.min(h - 1, Math.floor((y + r - y0) / CELL));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) for (let k = count[j * w + i]; k < count[j * w + i + 1]; k++) if (fn(list[k])) return true;
    return false;
  }
  // What lies over or under (x, y), but what is as steep as a wall: fn(height, t).
  column(x, y, fn, of = 2, level = 0.25) {
    const { P, B, up } = this;
    this.about(x, y, 0, t => {
      const q6 = t * 6;
      if (up[t] < level || x < B[q6] || x > B[q6 + 3] || y < B[q6 + 1] || y > B[q6 + 4]) return false;
      const o = t * 9, ax = P[o] - x, ay = P[o + 1] - y, bx = P[o + 3] - x, by = P[o + 4] - y, cx = P[o + 6] - x, cy = P[o + 7] - y;
      const u = bx * cy - by * cx, v = cx * ay - cy * ax, q = ax * by - ay * bx, d = u + v + q;
      if (Math.abs(d) < 1e-9 || !((u >= -1e-6 && v >= -1e-6 && q >= -1e-6) || (u <= 1e-6 && v <= 1e-6 && q <= 1e-6))) return false;
      fn((u * P[o + 2] + v * P[o + 5] + q * P[o + 8]) / d, t);
      return false;
    }, of);
  }
  // The height of the land at (x, y), as drawn, or -Infinity; laid: with what is laid on it, as the bank of a railway (rails.js).
  land(x, y, laid = true) {
    let z = -Infinity;
    this.column(x, y, (h, t) => { if (h > z && (laid || KIND[this.kind[t]] !== 'road')) z = h; }, 1);
    return z;
  }
  // The first triangle that the line from a to b goes through, but those ok(t) lets be.
  hit(a, b, ok) {
    const { P, B } = this, [x0, x1] = a[0] < b[0] ? [a[0], b[0]] : [b[0], a[0]], [y0, y1] = a[1] < b[1] ? [a[1], b[1]] : [b[1], a[1]], [z0, z1] = a[2] < b[2] ? [a[2], b[2]] : [b[2], a[2]], dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    let first = 2, at = -1;
    const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
    this.about(mx, my, Math.max(Math.abs(dx), Math.abs(dy)) / 2, t => {
      const q6 = t * 6;
      if (x1 < B[q6] || y1 < B[q6 + 1] || z1 < B[q6 + 2] || x0 > B[q6 + 3] || y0 > B[q6 + 4] || z0 > B[q6 + 5]) return false;
      const o = t * 9, e1x = P[o + 3] - P[o], e1y = P[o + 4] - P[o + 1], e1z = P[o + 5] - P[o + 2], e2x = P[o + 6] - P[o], e2y = P[o + 7] - P[o + 1], e2z = P[o + 8] - P[o + 2];
      const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x, det = e1x * px + e1y * py + e1z * pz;
      if (Math.abs(det) < 1e-9) return false;
      const sx = a[0] - P[o], sy = a[1] - P[o + 1], sz = a[2] - P[o + 2], u = (sx * px + sy * py + sz * pz) / det;
      if (u < 0 || u > 1) return false;
      const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, v = (dx * qx + dy * qy + dz * qz) / det;
      if (v < 0 || u + v > 1) return false;
      const s = (e2x * qx + e2y * qy + e2z * qz) / det;
      if (s >= 0 && s <= 1 && s < first && !ok(t)) { first = s; at = t; }
      return false;
    });
    return at;
  }
  // Whether (x, y, z) is within r m of triangle t.
  by(t, x, y, z, r) {
    const { P, B } = this, o = t * 9, q = t * 6;
    if (x < B[q] - r || y < B[q + 1] - r || z < B[q + 2] - r || x > B[q + 3] + r || y > B[q + 4] + r || z > B[q + 5] + r) return false;
    return toTriangle(x, y, z, P[o], P[o + 1], P[o + 2], P[o + 3], P[o + 4], P[o + 5], P[o + 6], P[o + 7], P[o + 8]) < r;
  }
}
const KIND = ['close', 'road', 'near', 'deco', ...FITS];

// How far p is from triangle abc (Ericson, Real-Time Collision Detection, 5.1.5).
function toTriangle(px, py, pz, ax, ay, az, bx, by, bz, cx, cy, cz) {
  const abx = bx - ax, aby = by - ay, abz = bz - az, acx = cx - ax, acy = cy - ay, acz = cz - az, apx = px - ax, apy = py - ay, apz = pz - az;
  const to = (x, y, z) => Math.sqrt((px - x) ** 2 + (py - y) ** 2 + (pz - z) ** 2);
  const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
  if (d1 <= 0 && d2 <= 0) return to(ax, ay, az);
  const bpx = px - bx, bpy = py - by, bpz = pz - bz, d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) return to(bx, by, bz);
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3 || 1); return to(ax + v * abx, ay + v * aby, az + v * abz); }
  const cpx = px - cx, cpy = py - cy, cpz = pz - cz, d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) return to(cx, cy, cz);
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6 || 1); return to(ax + w * acx, ay + w * acy, az + w * acz); }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / (d4 - d3 + d5 - d6 || 1); return to(bx + w * (cx - bx), by + w * (cy - by), bz + w * (cz - bz)); }
  const k = 1 / (va + vb + vc || 1), v = vb * k, w = vc * k;
  return to(ax + abx * v + acx * w, ay + aby * v + acy * w, az + abz * v + acz * w);
}

// Of each triangle which piece it is of: those that share corners.
function pieces(s) {
  const up = Int32Array.from({ length: s.corners }, (_, i) => i), root = i => { while (up[i] !== i) { up[i] = up[up[i]]; i = up[i]; } return i; };
  for (let c = 0; c < s.n * 3; c += 3) for (let k = 1; k < 3; k++) { const a = root(s.verts[c]), b = root(s.verts[c + k]); if (a !== b) up[a] = b; }
  const list = new Map(), piece = new Int32Array(s.n), all = [];
  for (let t = 0; t < s.n; t++) {
    const r = root(s.verts[t * 3]);
    let k = list.get(r);
    if (k === undefined) { k = all.length; list.set(r, k); all.push({ tris: [], box: [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], land: false }); }
    const p = all[k], o = t * 9;
    piece[t] = k;
    p.tris.push(t);
    p.land ||= s.lands[t] || KIND[s.kind[t]] === 'close'; // our road and its sides rest too
    for (let i = 0; i < 9; i++) { const a = i % 3; p.box[a] = Math.min(p.box[a], s.P[o + i]); p.box[a + 3] = Math.max(p.box[a + 3], s.P[o + i]); }
  }
  return { piece, all };
}

// Law: rests on something. The pieces that touch the land, or one that does, or one that touches that ...
function resting(s, { piece, all }, say) {
  const up = all.map((_, i) => i), root = i => { while (up[i] !== i) { up[i] = up[up[i]]; i = up[i]; } return i; }, P = s.P;
  const rests = new Uint8Array(all.length);
  // On the land, or in it: a corner no more than TOUCH over it. A long piece is asked at its lowest first.
  all.forEach((p, k) => {
    if (p.land) { rests[k] = 1; return; }
    let was = '';
    for (const low of [true, false]) for (const t of p.tris) for (let c = 0; c < 3; c++) {
      const o = t * 9 + c * 3, x = P[o], y = P[o + 1], z = P[o + 2];
      if (z < p.box[2] + 0.5 !== low || was === (was = `${x} ${y}`)) continue;
      if (z <= s.land(x, y) + TOUCH) { rests[k] = 1; return; }
    }
  });
  // What goes on beyond where we look rests there.
  all.forEach((p, k) => { if (!rests[k] && p.tris.some(t => s.off(P[t * 9], P[t * 9 + 1]) > s.far - 45)) rests[k] = 1; });
  // Points of a piece, no further apart than a metre, till fn says true.
  const points = (p, fn) => {
    for (const t of p.tris) for (let c = 0; c < 3; c++) {
      const a = t * 9 + c * 3, b = t * 9 + ((c + 1) % 3) * 3, l = Math.hypot(P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]), n = Math.min(200, Math.max(1, Math.ceil(l)));
      for (let i = 0; i < n; i++) if (fn(P[a] + ((P[b] - P[a]) * i) / n, P[a + 1] + ((P[b + 1] - P[a + 1]) * i) / n, P[a + 2] + ((P[b + 2] - P[a + 2]) * i) / n)) return;
    }
  };
  const loose = all.map((_, k) => k).filter(k => !rests[k]), touch = (k, x, y, z, fn) => s.about(x, y, TOUCH, t => piece[t] !== k && s.by(t, x, y, z, TOUCH) && fn(piece[t]));
  const isLoose = new Uint8Array(all.length);
  for (const k of loose) isLoose[k] = 1;
  const join = (a, b) => { const [x, y] = [root(a), root(b)]; if (x !== y) up[x] = y; };
  const good = new Uint8Array(all.length);
  for (const k of loose) points(all[k], (x, y, z) => touch(k, x, y, z, q => { if (rests[q]) { good[k] = 1; return true; } join(k, q); return false; }) && good[k]);
  // A thing that rests whose corner touches the middle of a loose one's face.
  for (const k of loose) if (!good[k]) for (const m of all[k].tris) {
    const [x0, y0, z0, x1, y1, z1] = s.B.subarray(m * 6, m * 6 + 6);
    if (x1 - x0 < TOUCH && y1 - y0 < TOUCH && z1 - z0 < TOUCH) continue;
    if (s.about((x0 + x1) / 2, (y0 + y1) / 2, Math.max(x1 - x0, y1 - y0) / 2 + TOUCH, t => {
      const q = piece[t];
      if (q === k) return false;
      for (let o = t * 9; o < t * 9 + 9; o += 3) if (s.by(m, P[o], P[o + 1], P[o + 2], TOUCH)) { if (rests[q] || good[q]) { good[k] = 1; return true; } join(k, q); return false; }
      return false;
    }, 0)) break;
  }
  const held = new Set(loose.filter(k => good[k]).map(root)), groups = new Map();
  for (const k of loose) { const r = root(k); if (!held.has(r)) (groups.get(r) || groups.set(r, []).get(r)).push(k); }
  for (const g of groups.values()) {
    const b = g.reduce((m, k) => m.map((v, i) => (i < 3 ? Math.min(v, all[k].box[i]) : Math.max(v, all[k].box[i]))), [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]);
    const t = all[g[0]].tris[0], x = (b[0] + b[3]) / 2, y = (b[1] + b[4]) / 2, size = Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]);
    let below = -Infinity;
    s.column(x, y, h => { if (h < b[2] && h > below) below = h; });
    if (size < 0.4) continue;
    say('foot', { x, y, z: b[2], size, t, what: `${g.length} piece${g.length > 1 ? 's' : ''}, ${size.toFixed(1)} m, ${below > -1e9 ? `${(b[2] - below).toFixed(1)} m over what is under it` : 'over nothing'}` });
  }
  const sticks = [];
  // Law: a stick reaches what it belongs to. One upright: its foot; one that lies: both ends, where it is longer than the arm of a lamp.
  all.forEach((p, k) => {
    if (p.land || p.tris.length > 24) return;
    const pts = p.tris.flatMap(t => [0, 3, 6].map(o => [...P.subarray(t * 9 + o, t * 9 + o + 3)]));
    let far = [0, null, null];
    for (const a of pts.slice(0, 12)) for (const b of pts) { const d = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); if (d > far[0]) far = [d, a, b]; }
    const [l, a, b] = far;
    if (l < 1.5) return;
    const u = b.map((v, i) => (v - a[i]) / l), thick = Math.max(...pts.map(q => { const d = q.map((v, i) => v - a[i]), m = d[0] * u[0] + d[1] * u[1] + d[2] * u[2]; return Math.hypot(...d.map((v, i) => v - u[i] * m)); }));
    if (thick > 0.3 || thick > l / 8) return;
    const end = q => { // the middle of that end of it
      const all2 = pts.filter(v => Math.hypot(v[0] - q[0], v[1] - q[1], v[2] - q[2]) < 2 * thick + 0.02);
      return [0, 1, 2].map(i => (Math.min(...all2.map(v => v[i])) + Math.max(...all2.map(v => v[i]))) / 2);
    };
    // Not by another as itself, as the second of two strips that cross.
    const like = q => all[q].box.every((v, i) => (i < 3 ? v > p.box[i] - 0.2 : v < p.box[i] + 0.2));
    const [lo, hi] = a[2] < b[2] ? [end(a), end(b)] : [end(b), end(a)], held2 = q => q[2] <= s.land(q[0], q[1]) + TOUCH || s.about(q[0], q[1], TOUCH + thick, t => piece[t] !== k && s.by(t, ...q, TOUCH + thick) && !like(piece[t]));
    const upright = Math.abs(u[2]) > 0.7, open = upright ? (held2(lo) ? null : lo) : l < 4 ? null : !held2(lo) ? lo : !held2(hi) ? hi : null;
    if (open) sticks.push({ x: open[0], y: open[1], z: open[2], size: Math.min(l, 6) * Math.min(1, thick / 0.08) ** 2, t: p.tris[0], what: `${upright ? 'the foot' : 'an end'} of one ${l.toFixed(1)} m long` });
  });
  for (const g of near(sticks, 32)) { const o = g[0]; say('loose', { ...o, size: o.size * Math.min(3, g.length ** 0.35), what: o.what + (g.length > 1 ? ` (${g.length} of them)` : '') }); }
}

// Law: what one rides or walks on ends on something, and the land has no hole. Their open edges, a point every 1.5 m of them.
function edges(s, say) {
  const { P, verts } = s, open = [], HOLES = 60; // m from our road: the land further off is seen from too far for a hole
  const flat = t => s.up[t] > 0.85 && s.kind[t] < 2 && (PAVED.has(s.mat[t]) || s.mat[t] === 0) && s.off(P[t * 9], P[t * 9 + 1]) < s.far - 50, ground = t => s.lands[t] && s.up[t] > 0.3 && s.off(P[t * 9], P[t * 9 + 1]) < HOLES;
  const of = [];
  for (let t = 0; t < s.n; t++) if (flat(t) || ground(t)) for (let c = 0; c < 3; c++) of.push(t * 3 + c);
  // Of each edge how many triangles have it, and the first of them.
  const size = 1 << Math.ceil(Math.log2(of.length * 2 + 2)), mask = size - 1, keys = new Float64Array(size).fill(-1), first = new Int32Array(size), many = new Uint8Array(size);
  for (const e of of) {
    const t = Math.floor(e / 3), a = verts[e], b = verts[t * 3 + ((e + 1) % 3)], k = Math.min(a, b) * 67108864 + Math.max(a, b);
    let h = (Math.imul(a + b, 73856093) ^ Math.imul(Math.abs(a - b), 19349663)) & mask;
    while (keys[h] >= 0 && keys[h] !== k) h = (h + 1) & mask;
    if (keys[h] < 0) { keys[h] = k; first[h] = e; }
    many[h] = Math.min(9, many[h] + 1);
  }
  for (let h = 0; h < size; h++) if (many[h] === 1) {
    const t = Math.floor(first[h] / 3), c = first[h] % 3, o = t * 9, [ax, ay, az] = P.subarray(o + c * 3, o + c * 3 + 3), q = ((c + 1) % 3) * 3, [bx, by, bz] = P.subarray(o + q, o + q + 3), r = ((c + 2) % 3) * 3, l = Math.hypot(bx - ax, by - ay);
    if (l < 0.3) continue;
    let nx = (by - ay) / l, ny = -(bx - ax) / l;
    const wide = (P[o + r] - ax) * nx + (P[o + r + 1] - ay) * ny;
    if (wide > 0) { nx = -nx; ny = -ny; }
    if (s.mat[t] === 0 && Math.abs(wide) < 0.8) continue; // the top of a kerb or a wall
    for (let i = 0, n = Math.ceil(l / 1.5); i < n; i++) {
      const f = (i + 0.5) / n, x = ax + (bx - ax) * f, y = ay + (by - ay) * f, z = az + (bz - az) * f;
      // What is next to it: as high, or lower; or it lies under something, and nobody sees it.
      let next = -Infinity, over = false;
      const most = s.lands[t] || s.mat[t] === SLABS ? 8 : 2; // a town's ground is of slabs, as its pavements are
      for (const out of [0.12, 0.3]) s.column(x + nx * out, y + ny * out, h => { if (h < z + 0.3 && h > next) next = h; else if (h >= z + 0.3 && h < z + most) over = true; }, 2, 0.02);
      s.column(x - nx * 0.05, y - ny * 0.05, h => { if (h > z + 0.08 && h < z + 1.5) over = true; }, 2, 0.02);
      if (z - next < (s.lands[t] ? 3 : 1) * DROP || over) continue;
      // The land ends as a brow over what lies lower, or it goes on a little further: then there is a hole in it.
      if (s.lands[t]) {
        let on = false;
        for (let out = 0.6; out < 3.1 && !on; out += 0.5) s.column(x + nx * out, y + ny * out, h => { on ||= Math.abs(h - z) < 0.3 + out * 0.6; });
        if (!on) continue;
      }
      // A face that goes down from there closes it: a kerb, the side of a deck, a wall; and under the verge the bank, that
      // goes back under its lip.
      if (s.about(x, y, 0.5, m => s.up[m] < (s.lands[t] ? 0.9 : 0.6) && s.by(m, x + nx * 0.05, y + ny * 0.05, z - 0.25, 0.4))) continue;
      open.push({ x, y, z, by: Math.min(20, z - next), l: l / n, t, land: s.lands[t], look: [x + nx * 0.2, y + ny * 0.2, z - 0.35] });
    }
  }
  for (const land of [0, 1]) for (const g of near(open.filter(q => q.land === land), 6)) {
    const l = g.reduce((v, o) => v + o.l, 0), by = Math.max(...g.map(o => o.by)), o = g.find(q => q.by === by);
    if (l > 0.6) say('ends', { ...o, size: Math.min(l, 30) * Math.min(1, Math.max(0.05, (by - 0.3) / 1.2)), what: `${l.toFixed(0)} m of edge${land ? ' of the land' : ''}, up to ${by.toFixed(1)} m over what is beyond` });
  }
}
// Those that lie within r m of each other, together.
function near(list, r) {
  const cells = new Map(), up = list.map((_, i) => i), root = i => { while (up[i] !== i) { up[i] = up[up[i]]; i = up[i]; } return i; }, out = new Map();
  list.forEach((o, i) => {
    const a = Math.floor(o.x / r), b = Math.floor(o.y / r);
    for (let u = a - 1; u <= a + 1; u++) for (let v = b - 1; v <= b + 1; v++) for (const j of cells.get(`${u},${v}`) || []) if (Math.hypot(list[j].x - o.x, list[j].y - o.y) < r) up[root(i)] = root(j);
    (cells.get(`${a},${b}`) || cells.set(`${a},${b}`, []).get(`${a},${b}`)).push(i);
  });
  list.forEach((o, i) => { const k = root(i); (out.get(k) || out.set(k, []).get(k)).push(o); });
  return [...out.values()];
}

// The roads as one rides them, ours and the map's: a place every metre, how high it should lie there, how wide it is.
function* lines(W) {
  const { road, sides, onRoad, place, route } = W;
  let own = [];
  for (let d = 0; d < route.total; d++) {
    const n = Math.min(road.length - 1, Math.round(d / 2.5)), p = place(d);
    if (onRoad[n]) { if (own.length > 4) yield { k: 'ours', hw: own[0].hw, pts: own, ours: true, drives: true }; own = []; continue; }
    // Where another road begins it widens or narrows over some metres.
    const w = Math.min(...[-3, -2, -1, 0, 1, 2, 3].map(k => road[n + k]?.q.w ?? Infinity));
    own.push({ x: p.x, y: p.y, z: p.z, hw: w / 2, s: d });
  }
  if (own.length > 4) yield { k: 'ours', hw: own[0].hw, pts: own, ours: true, drives: true };
  for (const r of sides) for (const { i, j } of r.runs) {
    const as = pts => ({ k: r.k, hw: r.hw, pts, drives: !/footway|path|steps|bridleway|track|pedestrian|cycleway/.test(r.k), steps: /steps/.test(r.k) });
    let pts = [];
    for (let t = i; t < j; t++) {
      const A = r.P[t], B = r.P[t + 1], n = Math.max(1, Math.round(B.s - A.s));
      // Where we ride it, or it crosses ours, it is ours, above.
      const hit = W.nearRoad(A.x, A.y, 8);
      if ((A.ours && B.ours) || (r.bridge !== 1 && hit.n >= 0 && hit.d < road[hit.n].q.w / 2)) { if (pts.length > 4) yield as(pts); pts = []; continue; }
      for (let k = 0; k < n; k++) { const f = k / n, x = A.x + (B.x - A.x) * f, y = A.y + (B.y - A.y) * f; pts.push({ x, y, z: r.bridge === 1 ? r.zOf(x, y) : W.G.at(x, y), hw: r.hw, s: A.s + (B.s - A.s) * f }); }
    }
    if (pts.length > 4) yield as(pts);
  }
}

function roads(s, say) {
  const { W } = s, found = { across: [], under: [], gap: [], step: [], dips: [], leans: [] };
  const walls = t => s.up[t] < 0.7;
  for (const r of lines(W)) {
    const pts = r.pts, n = pts.length;
    // Its way, and how high its surface lies in the middle: what is level nearest to where it should be; null where there is none.
    pts.forEach((p, i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      p.ux = (b.x - a.x) / l; p.uy = (b.y - a.y) / l;
      p.far = s.off(p.x, p.y) > s.far - 32 ? Infinity : W.nearRoad(p.x, p.y, s.far).d;
    });
    const top = (p, o) => {
      const x = p.x + p.uy * o, y = p.y - p.ux * o;
      let z = null, land = -Infinity, at = -1, over = -1, laid = false;
      s.column(x, y, (h, t) => {
        if (s.lands[t]) { if (h < p.z + 3 && h > land) { land = h; over = t; } return; }
        // What it is laid with goes before what else lies level there: the top of a wall is no road.
        const paved = PAVED.has(s.mat[t]);
        if (s.kind[t] < 2 && Math.abs(h - p.z) < 1.2 && (z === null || paved > laid || (paved === laid && h > z))) { z = h; at = t; laid = paved; }
      });
      return { x, y, z, land, t: at, over };
    };
    for (const p of pts) if (p.far < s.far) Object.assign(p, { top: top(p, 0) });
    // No road for a while, between two pieces of it.
    for (let i = 1; i < n - 1; i++) {
      if (!pts[i].top || pts[i].top.z !== null || !pts[i - 1].top || pts[i - 1].top.z === null) continue;
      let j = i;
      while (j + 1 < n && pts[j + 1].top && pts[j + 1].top.z === null) j++;
      const p = pts[(i + j) >> 1], next = pts[j + 1];
      if (next?.top && j - i < 80) {
        const deep = Math.max(...pts.slice(i, j + 1).map(q => q.z - q.top.land));
        if (deep > 0.3 && j > i) found.gap.push({ x: p.x, y: p.y, z: p.z, size: (j - i + 1) * Math.min(2, deep) ** 0.5 * (r.drives ? 1.5 : 1), what: `${j - i + 1} m of ${r.k} not there, ${deep.toFixed(1)} m deep` });
      }
      i = j;
    }
    // Up or down at once; and as a hump or a dip: over 12 m, against the straight between.
    for (let i = 1; i < n; i++) {
      const a = pts[i - 1], b = pts[i];
      if (!a.top || !b.top || a.top.z === null || b.top.z === null || r.steps) continue;
      const by = Math.abs(b.top.z - a.top.z - (b.z - a.z)), up = Math.abs(b.top.z - a.top.z);
      if (by > 0.25 && up > 0.25) found.step.push({ ...b.top, z: b.top.z, size: Math.min(2, up) * Math.max(2, 2 * r.hw) * 1.5, what: `${up.toFixed(2)} m at once in ${r.ours ? 'our road' : `a ${r.k}`}` });
    }
    if (!r.steps && !r.ours) for (let i = 8; i < n - 8; i += 4) {
      const [a, b, c] = [pts[i - 8], pts[i], pts[i + 8]];
      if ([a, b, c].some(q => !q.top || q.top.z === null)) continue;
      const by = b.top.z - (a.top.z + c.top.z) / 2, dem = W.land.at(b.x, b.y) - (W.land.at(a.x, a.y) + W.land.at(c.x, c.y)) / 2;
      // Up in the hills a side road does go down steeply from ours, and a path follows the land.
      const much = Math.abs(by) - (W.hill ? 1.2 : 0.7) - (r.drives ? 0 : 0.5 * Math.abs(dem));
      if (much > 0) found.dips.push({ ...b.top, size: much * 12, what: `${by > 0 ? 'a hump' : 'a dip'} of ${Math.abs(by).toFixed(1)} m in 16 m of ${r.k} (the height map: ${dem.toFixed(1)})` });
    }
    // Over sideways.
    if (r.drives && !r.ours && r.hw > 1.4) for (let i = 2; i < n - 2; i += 4) {
      const p = pts[i], o = r.hw - 0.4;
      if (!p.top || p.top.z === null || p.far > 120) continue;
      const [a, b] = [top(p, -o), top(p, o)];
      if (a.z === null || b.z === null) continue;
      const lean = Math.abs(a.z - b.z) / (2 * o);
      if (lean > 0.14) found.leans.push({ ...p.top, size: (lean - 0.12) * 2 * r.hw * 4, what: `${(100 * lean).toFixed(0)}% across, a ${r.k} ${(2 * r.hw).toFixed(0)} m wide` });
    }
    // What one would ride into, 2 m at a time, side by side; and the land over the road.
    const many = Math.max(1, Math.ceil(r.hw / 0.8));
    for (let k = -many; k <= many; k++) {
      let was = null;
      for (let i = 0; i < n; i += 2) {
        const p = pts[i], at = p.far < 150 ? top(p, (Math.max(0.2, p.hw - (r.ours ? 0.35 : 0.5)) * k) / many) : null, on = at && at.z !== null ? at : null;
        if (on && on.land > on.z + 0.04 && on.land < on.z + 2) found.under.push({ x: on.x, y: on.y, z: on.land, t: on.over, size: (r.ours ? 4 : 2) * Math.min(1, 0.3 + on.land - on.z), what: `${(on.land - on.z).toFixed(2)} m of ${s.mat[on.over] === WATER ? 'water' : 'land'} over ${r.ours ? 'our road' : `a ${r.k}`}` });
        if (on && was) for (const h of HIGH) {
          const t = s.hit([was.x, was.y, was.z + h], [on.x, on.y, on.z + h], m => !walls(m) && !(s.lands[m] && h < 0.5 ? false : s.up[m] < 0.9));
          if (t < 0) continue;
          found.across.push({ x: on.x, y: on.y, z: on.z + h, t, size: 2.5 * (r.ours ? 3 : KIND[s.kind[t]] === 'near' ? 0.4 : r.drives ? 1.3 : 0.7), what: `${s.lands[t] ? 'land' : KIND[s.kind[t]] === 'near' ? 'a house or what stands' : KIND[s.kind[t]] === 'road' || KIND[s.kind[t]] === 'close' ? 'a rail, a wall or a pier' : `a fitting (${KIND[s.kind[t]]})`} ${h} m up in ${r.ours ? 'our road' : `a ${r.k}`}` });
          break;
        }
        was = on;
      }
    }
  }
  // Trunks, and who and what stands on ours.
  const cells = new Map(), key = (x, y) => `${Math.floor(x / 4)},${Math.floor(y / 4)}`;
  for (const r of lines(W)) for (const p of r.pts) if (p.far !== Infinity) { const k = key(p.x, p.y); (cells.get(k) || cells.set(k, []).get(k)).push([p, r]); }
  const stands = (x, y, z, r, what) => {
    for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const [p, l] of cells.get(key(x + a * 4, y + b * 4)) || []) {
      if (Math.abs((x - p.x) * p.uy - (y - p.y) * p.ux) < p.hw - 0.3 + r && Math.abs((x - p.x) * p.ux + (y - p.y) * p.uy) < 0.6 && Math.abs(z - p.z) < 1.5) {
        found.across.push({ x, y, z, size: 3 * (l.ours ? 3 : l.drives ? 1.3 : 0.7), what: `${what} in ${l.ours ? 'our road' : `a ${l.k}`}` });
        return;
      }
    }
  };
  for (const b of W.blocks.values()) for (const kind of S.TREES) if (b.trees[kind]) for (let i = 0; i < b.trees[kind].n * 8; i += 8) { const [x, y, z] = b.trees[kind].a.subarray(i, i + 3); stands(x, y, z, 0, `a ${kind}`); }
  for (const { kind, x, y, z } of W.life.still) stands(x, y, z, -0.7, `a ${kind}`);
  for (const g of W.signs) stands(g.x, g.y, g.z, 0, `a sign (${g.kind})`);
  const RUN = { across: 8, under: 8, gap: 10, step: 4, dips: 20, leans: 14 };
  for (const [law, list] of Object.entries(found)) for (const g of near(list, RUN[law])) {
    const o = g.reduce((a, b) => (b.size > a.size ? b : a)), many = law === 'under' && g.length < 3 && o.size < 1.5;
    if (!many) say(law, { ...o, size: o.size * Math.min(3, g.length ** 0.35), what: `${o.what}${g.length > 1 ? ` (${g.length} places)` : ''}` });
  }
}

// Laws of the land, in rows beside our road: it lies between the height map (moved to our road's height round about, or so that it
// goes through our road right here: heights.js moves it so by turns) and our road, or the map's other road there, to which it is
// cut and filled; and beside a level road it does not go up and down as that map does not, but where such a
// road goes through it (those have the laws dips and leans).
function ground(s, say) {
  // In the mountains the map's cells of 10 m are half of one off, 5 m on a slope of 45 degrees, and the land goes up and down over
  // tens of metres: there only what stands up or falls within K samples of 5 m either way is no land.
  const { W } = s, { road, land, F, near: grid, deck, onRoad, hill, bankAt } = W, [most, K] = hill ? [5, 3] : [1.2, 8], off = [], waves = [], OUTS = [-55, -45, -35, -25, -18, 18, 25, 35, 45, 55];
  const mean = (list, i, k, f) => { let t = 0, m = 0; for (let a = Math.max(0, i - k); a <= Math.min(list.length - 1, i + k); a++) if (list[a]?.side === null && list[a].level === null) { t += f(list[a]); m++; } return t / m; };
  // A river, a lake or the sea: that lies as low as it does, whatever the height map has there.
  const wet = (x, y) => W.wet(W.cls.nearest(x, y)), wide = (x, y) => wet(x, y) && [[40, 0], [-40, 0], [0, 40], [0, -40], [28, 28], [-28, 28], [28, -28], [-28, -28]].filter(([a, b]) => wet(x + a, y + b)).length > 3;
  // The map's other roads: the height of the nearest within SIDE m of (x, y), or null.
  const SIDE = 18, sides = new Map(), key = (x, y) => `${Math.floor(x / SIDE)},${Math.floor(y / SIDE)}`;
  for (const r of lines(W)) if (!r.ours) for (const p of r.pts) { const k = key(p.x, p.y); (sides.get(k) || sides.set(k, []).get(k)).push(p); }
  const side = (x, y) => {
    let best = SIDE, z = null;
    for (const a of [-SIDE, 0, SIDE]) for (const b of [-SIDE, 0, SIDE]) for (const p of sides.get(key(x + a, y + b)) || []) { const d = Math.hypot(p.x - x, p.y - y); if (d < best) { best = d; z = p.z; } }
    return z;
  };
  // The height map as heights.js moves it to our road: by how much, the middle of what it is round about, as a bank raised there is in it too,
  // but not by those roads, to which the land is cut.
  const by8 = road.map((p, n) => {
    const at = n % 8 ? [] : [-110, -80, -55, 55, 80, 110].map(o => [p.x + p.ca * o, p.y - p.sa * o]), clear = at.filter(q => side(...q) === null), by = (clear.length ? clear : at).map(q => land.at(...q) - F.at(...q));
    return by.sort((a, b) => a - b)[by.length >> 1] || 0;
  });
  // Evened out over some 80 m either way, as that is there.
  const moved = by8.map((v, n) => { let t = 0, all = 0; if (!(n % 8)) for (let k = -4; k <= 4; k++) if (n + k * 8 in by8) { t += by8[n + k * 8]; all++; } return t / (all || 1); });
  // Nor its shore, which a map of 30 m has as high as the land. That of a canal or a pond goes down to it (levelBy).
  const shore = (x, y) => [[0, 0], [20, 0], [-20, 0], [0, 20], [0, -20]].some(([a, b]) => wide(x + a, y + b));
  for (const o of OUTS) {
    const row = [];
    for (let n = 0; n < road.length; n += 2) {
      const p = road[n], x = p.x + p.ca * o, y = p.y - p.sa * o, hit = W.nearRoad(x, y, 80), z = onRoad[n] || hit.d < Math.abs(o) - 6 || !grid.inside(x, y) || shore(x, y) ? -Infinity : s.land(x, y, false);
      const map = grid.at(x, y) + moved[n - (n % 8)];
      row.push(z === -Infinity ? null : { x, y, z, map, through: deck[n] ? map : grid.at(x, y) + p.z - grid.at(p.x, p.y), road: p.z, bank: bankAt?.(x, y) || 0, level: W.levelBy(x, y), side: side(x, y), n });
    }
    row.forEach((q, i) => {
      if (!q) return;
      const ends = [q.map, q.through, deck[q.n] ? q.map : q.road, q.side ?? q.map, q.level ?? q.map], lo = Math.min(...ends), hi = Math.max(...ends) + q.bank, by = q.z > hi ? q.z - hi : q.z < lo ? q.z - lo : 0;
      if (Math.abs(by) > most) off.push({ ...q, size: Math.abs(by) * 6, what: `${Math.abs(by).toFixed(1)} m ${by > 0 ? 'over' : 'under'} both the height map and our road` });
      if (q.level !== null || q.side !== null) return;
      const [w, r, m] = ['z', 'road', 'map'].map(k => q[k] - mean(row, i, K, v => v[k]));
      // More than the map does there, not less.
      if (Math.abs(w) > 1 && Math.abs(r) < 0.4 && (w - m) * Math.sign(w) > 0.6 * Math.abs(w)) waves.push({ ...q, size: Math.abs(w) * 8, what: `${w > 0 ? 'a hump' : 'a hollow'} of ${Math.abs(w).toFixed(1)} m; the height map ${m.toFixed(1)}` });
    });
  }
  for (const [law, list] of [['land', off], ['waves', waves]]) for (const g of near(list, 16)) {
    if (g.length < 2) continue;
    const o = g.reduce((a, b) => (b.size > a.size ? b : a));
    say(law, { ...o, size: o.size * Math.min(3, g.length ** 0.35), what: `${o.what} (${g.length} places)` });
  }
}

// Law: water lies level, but where it falls into a lower one at a weir, and a brook (a strip on the land: things.js) falls as the
// height map does over 30 m: its faces that slope otherwise, 1 m² of them or more.
function water(s, say) {
  const { P, W } = s, list = [], brook = t => {
    const o = t * 9, [ux, uy, uz, wx, wy, wz] = [3, 4, 5, 6, 7, 8].map(k => P[o + k] - P[o + (k % 3)]), n = ux * wy - uy * wx || 1e-9;
    const gx = (uz * wy - wz * uy) / n, gy = (ux * wz - wx * uz) / n, by = Math.hypot(gx, gy) || 1e-9, at = e => W.near.at(P[o] + (gx / by) * e, P[o + 1] + (gy / by) * e), map = (at(15) - at(-15)) / 30;
    return Math.abs(by - map) < 0.1 + 0.5 * Math.abs(map);
  };
  for (let t = 0; t < s.n; t++) if (s.mat[t] === WATER && s.up[t] < 0.995 && s.up[t] > 0.3 && !(KIND[s.kind[t]] === 'road' && brook(t))) {
    const o = t * 9, x = (P[o] + P[o + 3] + P[o + 6]) / 3, y = (P[o + 1] + P[o + 4] + P[o + 7]) / 3, z = (P[o + 2] + P[o + 5] + P[o + 8]) / 3;
    const area = Math.abs((P[o + 3] - P[o]) * (P[o + 7] - P[o + 1]) - (P[o + 4] - P[o + 1]) * (P[o + 6] - P[o])) / 2;
    let over = false;
    s.column(x, y, h => { over ||= h > z + 0.02 && h < z + 3; });
    if (!over) list.push({ x, y, z, t, area, up: Math.tan(Math.acos(s.up[t])) });
  }
  for (const g of near(list, 12)) {
    const area = g.reduce((v, o) => v + o.area, 0), o = g.reduce((a, b) => (b.area * b.up > a.area * a.up ? b : a));
    if (area > 4) say('water', { ...o, size: Math.sqrt(area) * Math.min(1, 4 * o.up), what: `${area.toFixed(0)} m² of water at up to ${(100 * Math.max(...g.map(q => q.up))).toFixed(0)}%` });
  }
}

// Law: no picture is stretched. How the shaders lay them (view/shaders/ground.js: the land's and the roads' in main, a
// house's in front): from above or against the face, which is how much longer than itself on that face?
function smears(s, say) {
  const { P } = s, list = [];
  for (const { first, last, m } of s.meshes) if (m) for (let t = first; t < last; t++) {
    const mat = s.mat[t];
    if (!mat || mat === 30 || mat === WATER) continue;
    const o = t * 9, i = s.part[t], [a, b, c] = [0, 1, 2].map(k => [P[o + k * 3], P[o + k * 3 + 1], P[o + k * 3 + 2] * EX]), sub = (u, v) => u.map((x, k) => x - v[k]);
    const e1 = sub(b, a), e2 = sub(c, a), f = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]], area = Math.hypot(...f) / 2;
    if (area < 0.15) continue;
    const n = [0, 0, 0];
    for (let k = 0; k < 3; k++) S.unpacked(m.n[m.i[i * 3 + k]]).forEach((v, q) => { n[q] += v / 3; });
    const nl = Math.hypot(n[0], n[1]), front = mat >= FRONT_AT, kind = front ? FRONTS[mat - FRONT_AT] : null;
    const snap = (x, y, ways) => { const g = Math.floor((Math.atan2(y, x) * ways) / (2 * Math.PI) + 0.5) * ((2 * Math.PI) / ways); return [-Math.sin(g), Math.cos(g)]; };
    let u, v; // the ways its picture lies along
    if (front) {
      const out = nl > 0.01 ? [n[0] / nl, n[1] / nl] : [1, 0], level = kind?.roof || n[2] / Math.hypot(...n) > 0.7;
      u = level ? [-out[1], out[0], 0] : [...snap(...out, 32), 0];
      v = level ? [...out, 0] : [0, 0, -1];
    } else if (Math.abs(f[2]) / 2 <= 0.66 * area) { u = [...snap(f[0], f[1], 8), 0]; v = [0, 0, 1]; } else { u = [1, 0, 0]; v = [0, 1, 0]; }
    // The picture's area on the face over the face's: 1 over how much it is stretched.
    const dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2], laid = Math.abs(dot(e1, u) * dot(e2, v) - dot(e1, v) * dot(e2, u)) / 2, by = area / Math.max(laid, area / 50);
    if (by <= 4) continue;
    // Under the land on both sides, as the skirts of the ground's tiles: nobody sees it.
    const [mx, my, mz] = [0, 1, 2].map(k => (a[k] + b[k] + c[k]) / 3), g = Math.hypot(f[0], f[1]) || 1, seen = [-0.3, 0.3].some(e => { let top = -Infinity; s.column(mx + (f[0] / g) * e, my + (f[1] / g) * e, h => { if (h < mz / EX + 3 && h > top) top = h; }); return top < mz / EX; });
    if (seen) list.push({ x: (a[0] + b[0] + c[0]) / 3, y: (a[1] + b[1] + c[1]) / 3, z: Math.min(a[2], b[2], c[2]) / EX, area, by, t, of: front ? kind?.name || 'front' : S.MATERIALS[mat - 1].name });
  }
  for (const g of near(list, 8)) {
    const area = g.reduce((v, o) => v + o.area, 0), o = g.reduce((a, b) => (b.area > a.area ? b : a));
    if (area > 1) say('smear', { ...o, size: Math.sqrt(area), what: `${area.toFixed(0)} m² of ${o.of}, ${o.by >= 49 ? 'over 50' : o.by.toFixed(0)} times` });
  }
}

// Whether one sees a point from our road, coming up to sample n or leaving it: from as high as the camera is, with nothing
// between but in the last metre.
function inSight(s, n, [x, y, z]) {
  const { road } = s.W;
  return [-28, -16, -8, -3, 3, 10].some(k => {
    const p = road[n + k];
    if (!p) return false;
    const eye = [p.x, p.y, p.z + 3 / EX], l = Math.hypot(x - eye[0], y - eye[1], z - eye[2]), t = Math.max(0, 1 - 1 / l);
    return s.hit(eye, [eye[0] + (x - eye[0]) * t, eye[1] + (y - eye[1]) * t, eye[2] + (z - eye[2]) * t], () => false) < 0;
  });
}

export function load(id) {
  const file = new URL(`../web/worlds/${id}.bin`, import.meta.url);
  if (!existsSync(file)) return null;
  const b = gunzipSync(readFileSync(file));
  return { world: S.decode(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), route: unpack(ROADS.find(r => r.id === id)) };
}
// All that is odd in the world W (scenery.js's raise), what a rider sees most of first:
// [{law, d, off (m right of our road, - left), size, seen, what, x, y, z, of}]. far: m from our road, no further.
export function odd(W, laws = Object.keys(LAWS), far = FAR) {
  const s = new Solid(W, far), found = [], { road } = W, on = (...l) => l.some(k => laws.includes(k));
  const say = (law, o) => {
    if (!laws.includes(law)) return;
    const hit = W.nearRoad(o.x, o.y, far + 40), p = road[hit.n];
    if (!p) return;
    const off = (o.x - p.x) * p.ca - (o.y - p.y) * p.sa, away = Math.hypot(hit.d, (o.z ?? p.z) - p.z);
    // Of what is out of sight from the road, behind a brow or a wall, little counts.
    const seen = (Math.min(o.size, 25) / Math.max(5, away)) * (inSight(s, hit.n, o.look || [o.x, o.y, (o.z ?? p.z) + 0.3]) ? 1 : 0.2);
    found.push({ law, d: Math.round(p.d), off: Math.round(off), size: o.size, seen, what: o.what, x: o.x, y: o.y, z: o.z, of: o.t >= 0 ? s.of(o.t) : null });
  };
  if (on('foot', 'loose')) resting(s, pieces(s), say);
  if (on('ends')) edges(s, say);
  if (on('gap', 'step', 'under', 'across', 'dips', 'leans')) roads(s, say);
  if (on('land', 'waves')) ground(s, say);
  if (on('water')) water(s, say);
  if (on('smear')) smears(s, say);
  return found.sort((a, b) => b.seen - a.seen);
}

// Which lines of the builder made each of found (line): the world once more, noting for the triangles and the fittings
// named who asked for them.
function why({ world, route }, found) {
  const wanted = new Set(found.flatMap(f => (f.of ? [f.of[2]] : []))), by = new Map(), { tri } = S.Mesh.prototype, { add } = Fits.prototype, { prepareStackTrace, stackTraceLimit } = Error;
  const TOOLS = /(engine\/(things|fittings|paving)|world\/(mesh|blocks)|test\/odd)\.m?js$/, note = (it, n) => {
    if (!wanted.has(n)) return;
    const e = {};
    Error.captureStackTrace(e);
    (by.get(it) || by.set(it, new Map()).get(it)).set(n, e.stack);
  };
  Error.stackTraceLimit = 14;
  Error.prepareStackTrace = (_, sites) => sites.filter(c => /\.js$/.test(c.getFileName()) && !TOOLS.test(c.getFileName())).slice(0, 2)
    .map(c => `${c.getFileName().split('/').at(-1)}:${c.getLineNumber()}`).filter(l => !l.startsWith('scenery')).join(' < ');
  S.Mesh.prototype.tri = function (...v) { note(this, this.ni / 3); return tri.apply(this, v); };
  Fits.prototype.add = function (...v) { note(this, this.n); return add.apply(this, v); };
  try {
    const { blocks } = S.raise(world, route, { detail: 1 });
    for (const f of found) if (f.of) { const [key, kind, n] = f.of, b = blocks.get(key); f.line = by.get(b.m[kind] || b.fits[kind])?.get(n) || ''; }
  } finally { S.Mesh.prototype.tri = tri; Fits.prototype.add = add; Object.assign(Error, { prepareStackTrace, stackTraceLimit }); }
}

if (!isMainThread && workerData?.odd) {
  parentPort.on('message', id => {
    if (!id) process.exit(0);
    const cpu = () => (process.threadCpuUsage?.() || process.cpuUsage()).user / 1e6, t0 = cpu(), l = load(id);
    if (!l) { parentPort.postMessage({ id, found: null }); return; }
    const W = S.raise(l.world, l.route, { detail: 1 }), t1 = cpu(), found = odd(W, workerData.laws);
    const secs = [t1 - t0, cpu() - t1];
    if (workerData.why) why(l, found);
    parentPort.postMessage({ id, found, secs });
  });
} else if (isMainThread && process.argv[1] === new URL(import.meta.url).pathname) {
  const arg = (k, v) => { const i = process.argv.indexOf('--' + k); return i < 0 ? v : process.argv[i + 1]; };
  const ids = arg('routes', ROADS.map(r => r.id).join(',')).split(','), laws = arg('law', Object.keys(LAWS).join(',')).split(','), top = +arg('top', 40), left = [...ids];
  await Promise.all(Array.from({ length: Math.min(ids.length, +arg('jobs', cpus().length)) }, () => new Promise((done, fail) => {
    const w = new Worker(new URL(import.meta.url), { workerData: { odd: true, laws, why: process.argv.includes('--why') } });
    const next = () => { const id = left.shift(); if (!id) w.terminate().then(done); else w.postMessage(id); };
    w.on('message', r => {
      if (!r.found) console.log(`${r.id}: no world: make worlds`);
      else {
        console.log(`${r.id}: ${heavy(r.found).toFixed(1)}, ${r.found.length} (${r.secs.map(v => v.toFixed(0)).join(' + ')} s) ${laws.map(k => [k, r.found.filter(f => f.law === k).length]).filter(x => x[1]).map(x => x.join(' ')).join(', ')}`);
        for (const f of r.found.slice(0, top)) console.log(`  ${f.seen.toFixed(2).padStart(6)} ${f.law.padEnd(7)}${String(f.d).padStart(6)} m ${`${Math.abs(f.off)} m ${f.off < 0 ? 'left' : 'right'}`.padStart(11)}  ${f.what}${f.line ? `  [${f.line}]` : ''}`);
      }
      next();
    }).on('error', fail);
    next();
  })));
}
