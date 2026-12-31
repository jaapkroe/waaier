// What of a piece of the 3D world (scenery.js's build) is in one picture: which
// of its blocks and groves, as its level of detail has it (LEVELS). The page
// draws just this (view/passes.js), and test/budget.test.mjs counts it.
import { FACE_TRIS, FITS, SMALL, TRIS } from '../fittings.js';
import { sights } from './camera.js';
import { TREES } from './kinds.js';
import { PLANTS } from './land.js';
import { KINDS, LEVELS } from './levels.js';

// p: a piece {runs, boxes, groves, decos, trees}. How far ahead each of its
// blocks (p.far.boxes), groves and small blocks (decos) is, seen by view
// (lens) from cam; Infinity: out of sight. For inSight, until the next. who:
// 'eye', or 'sun' for its maps: what the eye saw stays (p.seen.eye).
export function look(p, view, cam, who = 'eye') {
  p.far = (p.seen ||= {})[who] ||= Object.fromEntries(['boxes', 'groves', 'decos'].map(k => [k, new Float32Array(p[k].length / 6)]));
  for (const k in p.far) sights(view, cam, p[k], p.far[k]);
}

// All its trees in one: grove by grove, and in each kind by kind, so that
// those of the groves in sight are few draws (p.runs.trees: [grove, first,
// count]). Eight numbers each, as Many's (mesh.js), but the kind's number in
// TREES, times 8, with its turn.
export function woodsOf(p) {
  const at = TREES.map(() => 0), runs = [], n = TREES.reduce((t, k) => t + p.trees[k].length, 0), all = new Float32Array(n);
  let o = 0;
  for (let g = 0; g < p.groves.length / 6; g++) {
    const first = o;
    TREES.forEach((kind, k) => {
      const r = p.runs[kind];
      if (r[at[k]] !== g) return;
      const from = p.trees[kind].subarray(r[at[k] + 1] * 8, (r[at[k] + 1] + r[at[k] + 2]) * 8);
      all.set(from, o);
      for (let i = o + 7; i < o + from.length; i += 8) all[i] += 8 * k;
      o += from.length;
      at[k] += 3;
    });
    if (o > first) runs.push(g, first / 8, (o - first) / 8);
  }
  p.runs.trees = Int32Array.from(runs);
  return all;
}

// Its runs of a kind in sight from lo to hi m ahead (scenery.js's KINDS or
// 'deco': [first, count] of its indices; 'trees': of woodsOf's), as few
// as there can be: what lies next to each other is one. Those within CLOSE m first, so
// that the GPU need not work out what they hide.
const CLOSE = 120;
export function inSight(p, kind, lo = 0, hi = Infinity) {
  const runs = p.runs[kind], far = p.far[kind === 'deco' || FITS.includes(kind) ? 'decos' : KINDS.includes(kind) ? 'boxes' : 'groves'], close = [], further = [];
  for (let i = 0; i < runs.length; i += 3) {
    const at = far[runs[i]];
    if (at >= hi || at < lo || at === Infinity) continue;
    const to = at < CLOSE ? close : further, last = to.at(-1);
    if (last && runs[i + 1] === last[0] + last[1]) last[1] += runs[i + 2]; else to.push([runs[i + 1], runs[i + 2]]);
  }
  return [...close, ...further];
}

// From how far off to how far a kind of mesh is drawn, m.
export const reachOf = (kind, detail) => {
  const { deco, marks, plain, fits, bits } = LEVELS[detail];
  if (FITS.includes(kind)) return [0, SMALL.has(kind) ? bits : fits];
  return { deco: [0, deco], mark: [0, marks], close: [0, plain], plain: [plain, Infinity] }[kind] || [0, Infinity];
};

// The trees of a kind of a piece within r m of cam, and no nearer than `from`, or its plants: their
// numbers, eight each, put into `out` ({a, n}: room for numbers, which grows, and how many there are). Those the
// camera may see before it goes STEP m or turns by TURN: half, half as wide as it sees, rad; without it all round.
export const STEP = 8, TURN = 0.2, BY = 14; // BY: m, so near it takes all
export function within(p, kind, cam, r, out, half = Math.PI, from = 0) {
  const runs = p.runs[kind], g = p.groves, a = p.trees[kind], most = half + TURN + 0.12, least = most < Math.PI ? Math.cos(most) : -2;
  const sy = Math.sin(cam.yaw), cy = Math.cos(cam.yaw);
  for (let i = 0; i < runs.length; i += 3) {
    const [b, first, n] = [runs[i] * 6, runs[i + 1], runs[i + 2]];
    const ex = Math.max(0, g[b] - cam.x, cam.x - g[b + 3]), ey = Math.max(0, g[b + 1] - cam.y, cam.y - g[b + 4]);
    if (ex * ex + ey * ey > r * r) continue;
    if (out.n + n * 8 > out.a.length) { const more = new Float32Array(2 * (out.n + n * 8)); more.set(out.a); out.a = more; }
    for (let o = first * 8; o < (first + n) * 8; o += 8) {
      const dx = a[o] - cam.x, dy = a[o + 1] - cam.y, d = Math.sqrt(dx * dx + dy * dy);
      if (d < r && d >= from && (d < BY || dx * sy + dy * cy > least * d)) for (let k = 0; k < 8; k++) out.a[out.n++] = a[o + k];
    }
  }
  return out;
}

// Those in `out` from number `from` on, the nearest to cam first: the leaves
// of one tree then hide those behind it before these are painted, not after.
export function nearestFirst(out, from, cam) {
  const a = out.a.slice(from, out.n), n = a.length / 8, far = Float32Array.from({ length: n }, (_, i) => Math.hypot(a[i * 8] - cam.x, a[i * 8 + 1] - cam.y));
  Uint32Array.from(far.keys()).sort((i, j) => far[i] - far[j]).forEach((i, k) => out.a.set(a.subarray(i * 8, i * 8 + 8), from + k * 8));
}

// How far off a tree goes over into its picture: from OVER of where that is
// on, each a little sooner or later than the others (view/shaders/trees.js).
export const OVER = 0.65;

// How much of a tree shows, of its leaves and its boughs: at a part FULL of
// LEVELS' near all, from there on the less the further off, the last of THIN at
// least. It is drawn with a model that has as much as shows there at most, one
// of each of THIN: grades has from where to where, m, of LEVELS' near and mid.
export const FULL = 0.4, THIN = [1, 0.56, 0.35, 0.2];
export function grades({ near, mid }) {
  const to = [...THIN.slice(1).map(much => Math.min(mid, (FULL * near) / much)), mid];
  return to.map((r, i) => [i ? to[i - 1] : 0, r]);
}

// How many triangles of a piece are in a picture, but for riders and who is
// along the road; look() before. models: of each kind of tree its triangles
// of each of THIN's models, further off two, and of each kind of plant
// ([n]; view/trees3d.js's). half: within's. whole: also its far ground, as of the piece under the rider.
export function trianglesOf(p, detail, cam, models, half, whole = true) {
  const L = LEVELS[detail], of = { trees: 0, fittings: 0 };
  for (const kind of [...KINDS, 'deco']) if (whole || kind !== 'far') { of[kind] = 0; for (const [, n] of inSight(p, kind, ...reachOf(kind, detail))) of[kind] += n / 3; }
  for (const kind of FITS) {
    const window = kind === 'window' || kind === 'shuttered';
    for (const [, n] of inSight(p, kind, 0, window ? L.bits : reachOf(kind, detail)[1])) of.fittings += n * TRIS[kind];
    if (window) for (const [, n] of inSight(p, kind, L.bits, L.fits)) of.fittings += n * FACE_TRIS;
  }
  if (!p.runs.trees) woodsOf(p);
  for (const [, n] of inSight(p, 'trees', 0, L.trees)) of.trees += 2 * n;
  for (const kind of [...TREES, ...PLANTS]) for (const [i, [from, r]] of (PLANTS.includes(kind) ? [[0, L.plants]] : grades(L)).entries()) {
    if (r > from) of[kind] = (of[kind] || 0) + (within(p, kind, cam, r + STEP, { a: new Float32Array(0), n: 0 }, half, from - STEP).n / 8) * models[kind][i];
  }
  return of;
}
