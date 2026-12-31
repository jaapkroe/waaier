// The rails and low walls beside our road in the 3D world (scenery.js), where
// planRails has them (sides.js), of the kind the road has there (road.js's has).
import { FRONTS } from '../things.js';
import { EX, ROAD_STEP } from './levels.js';
import { hash2, hex, noise, wrap } from './maths.js';
import { CONCRETE_MAT, STEEL_MAT, runAt } from './land.js';
import { TOP_LEANS } from './mesh.js';
import { TOP } from './sides.js';

// How a guard rail of steel is bent, seen along it: [m to the road, m up].
const BEAM = [[0, 0.44], [0.07, 0.5], [0.07, 0.54], [0.01, 0.595], [0.07, 0.65], [0.07, 0.69], [0, 0.75]];
const POST = 4; // m from post to post
// Rails that are round: how high their middles, how thick, how far out from the asphalt's edge, and on what posts.
const ROUND = { tubes: { up: [0.42, 0.72], r: 0.05, post: 0.05 }, bars: { up: [0.28, 0.52, 0.76], r: 0.04, post: 0.06 }, logs: { up: [0.72], r: 0.1, post: 0.09 } };
const OUT = 0.6, STONES = 5; // m from the asphalt; and between guard stones

// A barrier of concrete, seen along it from the road over its top and down its back: [m out from the asphalt's edge, m up].
const BARRIER = [[0.4, -0.25], [0.4, 0.08], [0.56, 0.33], [0.64, 0.86], [0.82, 0.86], [0.96, -0.8]];

// The coping of a wall: [m out from the asphalt's edge, m over the wall], and the way each piece of it faces: to the road, up.
const SLAB = [[0.46, -0.01], [0.46, 0.08], [0.5, 0.11], [0.94, 0.11], [0.96, -0.01]], FACES = [[1, 0], [1, 1], [TOP_LEANS, 1], [-1, 0]];

export function putRails(W) {
  const { road, rails, beside, levelOf, ours, twice, detail, S, blockAt, meshOf, grow } = W;
  const wallMat = FRONTS.find(f => f.name === 'stone').at, stone = hex(S.stone);
  for (const e of [0, 1]) for (let n = 0; n + 1 < road.length; n++) {
    const high = [rails[e][n], rails[e][n + 1]], A = road[n], B = road[n + 1], s = e ? 1 : -1;
    if (!high[0] || !high[1] || twice[n] || !ours(A.d)) continue;
    const { of, c } = A.has.rail, steel = c ? hex(c) : null, round = ROUND[of];
    const b = blockAt((A.x + B.x) / 2, (A.y + B.y) / 2), m = meshOf(b, 'close'), mix = ([p, q], t) => p + (q - p) * t;
    // It stands on the shoulder, or at the back of a town's pavement: a point
    // o m out from the asphalt's edge and up m over the ground there, t of the way along.
    const on = [n, n + 1].map(k => beside[k][e]), back = on.map(o => (o.town ? o.E[TOP] - 0.95 : 0)), foot = on.map((o, i) => levelOf(o, 0.6 + back[i]));
    const pt = (t, o, up) => {
      const off = s * (mix([A.q.w / 2, B.q.w / 2], t) + o + mix(back, t)), dir = mix([A.dir, A.dir + wrap(B.dir - A.dir)], t);
      return [mix([A.x, B.x], t) + Math.cos(dir) * off, mix([A.y, B.y], t) - Math.sin(dir) * off, mix(foot, t) + up / EX];
    };
    // A way it faces: to the road, up, along; both: seen from both sides.
    const cos = Math.cos(A.dir), sin = Math.sin(A.dir), way = (to, up, along = 0, both = 0) => [-cos * s * to + sin * along, sin * s * to + cos * along, up, both];
    const quad = (pts, n3, c, mat = 0, ao = [1, 1, 1, 1], run = null) => m.quad(...pts.map(([x, y, z], i) => {
      grow(b, x, y, z);
      return m.v(x, y, z, n3, c, mat, ao[i], run ? 1 : 0, run ? run[i] : 0);
    }));
    // A band from (o0, up0) to (o1, up1) all along, as high as the rail is there.
    const band = (o0, up0, o1, up1, n3) => quad([pt(0, o0, up0 * high[0]), pt(0, o1, up1 * high[0]), pt(1, o1, up1 * high[1]), pt(1, o0, up0 * high[1])], n3, steel,
      of === 'barrier' ? CONCRETE_MAT : of === 'logs' ? 0 : STEEL_MAT, [1, 1, 1, 1], [A.m, A.m, B.m, B.m].map(runAt));
    if (steel) {
      if (round) for (const up of round.up) {
        // Seen from the road, and from over it: four of its six sides.
        const { r } = round, k = r * 0.87, ring = [[-r / 2, -k], [-r, 0], [-r / 2, k], [r / 2, k], [r, 0]];
        for (let i = 0; i + 1 < ring.length; i++) band(OUT + ring[i][0], up + ring[i][1], OUT + ring[i + 1][0], up + ring[i + 1][1], way([1, 1, 0, -1][i], [-0.6, 0.6, 1, 0.6][i]));
      } else if (of === 'barrier') for (let i = 0; i + 1 < BARRIER.length; i++) {
        const [[o0, z0], [o1, z1]] = [BARRIER[i], BARRIER[i + 1]];
        band(o0, z0, o1, z1, way(z1 - z0, o1 - o0));
      } else for (const down of of === 'double' ? [0, 0.36] : [0]) {
        const line = detail ? BEAM : [BEAM[0], BEAM.at(-1)];
        for (let i = 0; i + 1 < line.length; i++) {
          const [[o0, z0], [o1, z1]] = [line[i], line[i + 1]];
          band(OUT - o0, z0 - down, OUT - o1, z1 - down, way(1, (o0 - o1) * 14, 0, 1));
        }
      }
      // Its posts: of channel steel behind it, or under a round one.
      if (of !== 'barrier') for (let m = Math.ceil(A.m / POST) * POST; m < B.m - 1e-6; m += POST) {
        const t = (m - A.m) / (B.m - A.m), h = 0.7 * mix(high, t), dark = steel.map(v => v * 0.86);
        const w = (round?.post || 0.05) / ROAD_STEP, deep = round ? 2 * round.post : 0.11, o = round ? OUT - round.post : 0.62;
        if (h < 0.3) continue;
        const side = ([t0, o0], [t1, o1], n3) => quad([pt(t0, o0, -0.3), pt(t1, o1, -0.3), pt(t1, o1, h), pt(t0, o0, h)], n3, dark, of === 'logs' ? 0 : STEEL_MAT);
        side([t - w, o], [t - w, o + deep], way(0, 0, -1, 1));
        side([t - w, o], [t + w, o], way(1, 0));
        side([t - w, o + deep], [t + w, o + deep], way(-1, 0));
      }
      continue;
    }
    // Guard stones: a row of them, square, a little narrower at their top.
    if (of === 'stones') {
      for (let m = Math.ceil(A.m / STONES) * STONES; m < B.m - 1e-6; m += STONES) {
        const t = (m - A.m) / (B.m - A.m), at0 = Math.round(m), up = (0.66 + 0.12 * hash2(at0, e)) * mix(high, t);
        const pale = stone.map(v => v * (0.95 + 0.25 * hash2(at0, 7 + e)));
        const at = (a, o, z, k) => pt(t + (a * k) / ROAD_STEP, 0.7 + o * k, z);
        const side = (a, o, a1, o1, n3) => quad([at(a, o, -0.3, 0.17), at(a1, o1, -0.3, 0.17), at(a1, o1, up, 0.13), at(a, o, up, 0.13)], n3, pale, wallMat, [0.7, 0.7, 1, 1]);
        side(-1, -1, 1, -1, way(1, 0)); side(-1, 1, 1, 1, way(-1, 0)); side(-1, -1, -1, 1, way(0, 0, -1)); side(1, -1, 1, 1, way(0, 0, 1));
        quad([at(-1, -1, up, 0.13), at(1, -1, up, 0.13), at(1, 1, up, 0.13), at(-1, 1, up, 0.13)], way(TOP_LEANS, 1), pale, wallMat);
      }
      continue;
    }
    // A wall of rubble with a coping of slabs, one or two to a sample, each laid a little otherwise (at the low detail none).
    const top = high.map((h, i) => (0.56 + 0.1 * noise(road[n + i].m, s * 3, 11)) * h);
    quad([pt(0, 0.5, -0.25), pt(1, 0.5, -0.25), pt(1, 0.5, top[1]), pt(0, 0.5, top[0])], way(1, 0), stone, wallMat, [0.66, 0.66, 1, 1]);
    quad([pt(0, 0.92, -1.3), pt(1, 0.92, -1.3), pt(1, 0.92, top[1]), pt(0, 0.92, top[0])], way(-1, 0), stone, wallMat);
    if (!detail) quad([pt(0, 0.5, top[0]), pt(0, 0.92, top[0]), pt(1, 0.92, top[1]), pt(1, 0.5, top[1])], way(TOP_LEANS, 1), stone, wallMat);
    for (let k = 0, all = detail; k < all; k++) {
      const [t0, t1] = [k / all + 0.006, (k + 1) / all - 0.006], own = q => hash2(A.no * 2 + k, e * 3 + q), pale = stone.map(v => v * (0.88 + 0.2 * own(0)));
      const at = (t, [o, up]) => pt(t, o + 0.02 * (own(1) - 0.5), mix(top, t) + up * (0.9 + 0.3 * own(2)));
      FACES.forEach(([to, up], i) => quad([at(t0, SLAB[i]), at(t0, SLAB[i + 1]), at(t1, SLAB[i + 1]), at(t1, SLAB[i])], way(to, up), pale, wallMat));
    }
    // Its ends, closed.
    for (const [k, t, far] of [[n, 0, -1], [n + 1, 1, 1]]) if (!rails[e][k + far]) {
      quad([pt(t, 0.5, -0.25), pt(t, 0.92, -0.25), pt(t, 0.92, top[t] + 0.1), pt(t, 0.5, top[t] + 0.1)], way(0, 0, far), stone, wallMat);
    }
  }
}
