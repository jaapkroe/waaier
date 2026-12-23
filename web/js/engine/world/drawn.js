// What of a piece of the 3D world (scenery.js's build) is in one picture: which
// of its blocks and groves, as its level of detail has it (LEVELS). The page
// draws just this (view/passes.js), and test/budget.test.mjs counts it.
import { FACE_TRIS, FITS, SMALL, TRIS } from '../fittings.js';
import { sight } from './camera.js';
import { PLANTS, TREES } from './land.js';
import { KINDS, LEVELS } from './levels.js';

// p: a piece {runs, boxes, groves, decos, trees}. How far ahead each of its
// blocks (p.far.boxes), groves and small blocks (decos) is, seen by view
// (lens) from cam; Infinity: out of sight. For inSight, until the next.
export function look(p, view, cam) {
  p.far ||= Object.fromEntries(['boxes', 'groves', 'decos'].map(k => [k, new Float32Array(p[k].length / 6)]));
  for (const k in p.far) { const far = p.far[k], b = p[k]; for (let n = 0; n < far.length; n++) far[n] = sight(view, cam, b, n * 6); }
}

// Its runs of a kind in sight from lo to hi m ahead (scenery.js's KINDS or
// 'deco': [first, count] of its indices; one of TREES: of its trees), as few
// as there can be: what lies next to each other is one.
export function* inSight(p, kind, lo = 0, hi = Infinity) {
  const runs = p.runs[kind], far = p.far[kind === 'deco' || FITS.includes(kind) ? 'decos' : KINDS.includes(kind) ? 'boxes' : 'groves'];
  let first = -1, count = 0;
  for (let i = 0; i < runs.length; i += 3) {
    const at = far[runs[i]];
    if (at >= hi || at < lo || at === Infinity) continue;
    if (first >= 0 && runs[i + 1] === first + count) { count += runs[i + 2]; continue; }
    if (first >= 0) yield [first, count];
    first = runs[i + 1];
    count = runs[i + 2];
  }
  if (first >= 0) yield [first, count];
}

// From how far off to how far a kind of mesh is drawn, m.
export const reachOf = (kind, detail) => {
  const { deco, marks, plain, fits, bits } = LEVELS[detail];
  if (FITS.includes(kind)) return [0, SMALL.has(kind) ? bits : fits];
  return { deco: [0, deco], mark: [0, marks], close: [0, plain], plain: [plain, Infinity] }[kind] || [0, Infinity];
};

// The trees of a kind of a piece within r m of cam, or its plants, whatever
// way it looks: their numbers, eight each, put into `out`.
export function within(p, kind, cam, r, out) {
  const runs = p.runs[kind], g = p.groves, a = p.trees[kind];
  for (let i = 0; i < runs.length; i += 3) {
    const [b, first, n] = [runs[i] * 6, runs[i + 1], runs[i + 2]];
    if (Math.hypot(Math.max(0, g[b] - cam.x, cam.x - g[b + 3]), Math.max(0, g[b + 1] - cam.y, cam.y - g[b + 4])) > r) continue;
    for (let o = first * 8; o < (first + n) * 8; o += 8) if (Math.hypot(a[o] - cam.x, a[o + 1] - cam.y) < r) for (let k = 0; k < 8; k++) out.push(a[o + k]);
  }
  return out;
}

// How many triangles of a piece are in a picture, but for riders and who is
// along the road; look() before. models: of each kind of tree its triangles
// in full and plain, and of its leaves and of each kind of plant ({full,
// plain, cards}, view/trees3d.js's). whole: also its far ground, as of the piece under the rider.
export function trianglesOf(p, detail, cam, models, whole = true) {
  const L = LEVELS[detail], of = {};
  for (const kind of [...KINDS, 'deco']) if (whole || kind !== 'far') { of[kind] = 0; for (const [, n] of inSight(p, kind, ...reachOf(kind, detail))) of[kind] += n / 3; }
  of.fittings = 0;
  for (const kind of FITS) {
    const window = kind === 'window' || kind === 'shuttered';
    for (const [, n] of inSight(p, kind, 0, window ? L.bits : reachOf(kind, detail)[1])) of.fittings += n * TRIS[kind];
    if (window) for (const [, n] of inSight(p, kind, L.bits, L.fits)) of.fittings += n * FACE_TRIS;
  }
  for (const kind of TREES) {
    of[kind] = 0;
    for (const [, n] of inSight(p, kind, 0, L.full)) of[kind] += n * models[kind].full;
    for (const [, n] of inSight(p, kind, L.full, L.trees)) of[kind] += n * models[kind].plain;
  }
  for (const kind of [...TREES, ...PLANTS]) {
    const r = PLANTS.includes(kind) ? L.plants : L.leaves;
    if (r && models[kind].cards) of[`${kind} leaves`] = (within(p, kind, cam, r + 8, []).length / 8) * models[kind].cards;
  }
  return of;
}
