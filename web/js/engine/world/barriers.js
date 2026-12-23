// The rails and low walls beside our road in the 3D world (scenery.js), where
// planRails has them (sides.js), as their country makes them (looks.js's rail).
import { FRONTS } from '../things.js';
import { EX, ROAD_STEP } from './levels.js';
import { hash2, hex, noise, wrap } from './maths.js';
import { TOP } from './sides.js';

// How a guard rail of steel is bent, seen along it: [m to the road, m up].
const BEAM = [[0, 0.44], [0.07, 0.5], [0.07, 0.54], [0.01, 0.595], [0.07, 0.65], [0.07, 0.69], [0, 0.75]];
const POST = 4; // m from post to post

// The coping of a wall: [m out from the asphalt's edge, m over the wall], and the way each piece of it faces: to the road, up.
const SLAB = [[0.46, -0.01], [0.46, 0.08], [0.5, 0.11], [0.94, 0.11], [0.96, -0.01]], FACES = [[1, 0], [1, 1], [0, 1], [-1, 0]];

export function putRails(W) {
  const { road, rails, beside, levelOf, ours, twice, detail, C, S, blockAt, meshOf, grow } = W;
  const wallMat = FRONTS.find(f => f.name === 'stone').at, stone = hex(S.stone), steel = C.rail === 'wall' ? null : hex(C.rail);
  for (const e of [0, 1]) for (let n = 0; n + 1 < road.length; n++) {
    const high = [rails[e][n], rails[e][n + 1]], A = road[n], B = road[n + 1], s = e ? 1 : -1;
    if (!high[0] || !high[1] || twice[n] || !ours(A.d)) continue;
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
    const quad = (pts, n3, c, mat = 0, ao = [1, 1, 1, 1]) => m.quad(...pts.map(([x, y, z], i) => { grow(b, x, y, z); return m.v(x, y, z, n3, c, mat, ao[i]); }));
    // A band from (o0, up0) to (o1, up1) all along, as high as the rail is there.
    const band = (o0, up0, o1, up1, n3) => quad([pt(0, o0, up0 * high[0]), pt(0, o1, up1 * high[0]), pt(1, o1, up1 * high[1]), pt(1, o0, up0 * high[1])], n3, steel);
    if (steel) {
      if (C.tubes) for (const up of [0.42, 0.72]) {
        band(0.55, up, 0.6, up + 0.05, way(1, 1));
        band(0.6, up + 0.05, 0.65, up, way(-1, 1));
        band(0.55, up, 0.6, up - 0.05, way(1, -1));
      } else {
        const line = detail ? BEAM : [BEAM[0], BEAM.at(-1)];
        for (let i = 0; i + 1 < line.length; i++) band(0.6 - line[i][0], line[i][1], 0.6 - line[i + 1][0], line[i + 1][1], way(1, (line[i][0] - line[i + 1][0]) * 14, 0, 1));
      }
      // Its posts, of channel steel behind it.
      for (let d = Math.ceil(A.d / POST) * POST; d < B.d - 1e-6; d += POST) {
        const t = (d - A.d) / (B.d - A.d), h = 0.7 * mix(high, t), w = 0.05 / ROAD_STEP, o = C.tubes ? 0.55 : 0.62, dark = steel.map(v => v * 0.86);
        if (h < 0.3) continue;
        const side = ([t0, o0], [t1, o1], n3) => quad([pt(t0, o0, -0.3), pt(t1, o1, -0.3), pt(t1, o1, h), pt(t0, o0, h)], n3, dark);
        side([t - w, o], [t - w, o + 0.11], way(0, 0, -1, 1));
        side([t - w, o], [t + w, o], way(1, 0));
        side([t - w, o + 0.11], [t + w, o + 0.11], way(-1, 0));
      }
      continue;
    }
    // A wall of rubble with a coping of slabs, one or two to a sample, each laid a little otherwise (at the low detail none).
    const top = high.map((h, i) => (0.56 + 0.1 * noise(road[n + i].d, s * 3, 11)) * h);
    quad([pt(0, 0.5, -0.25), pt(1, 0.5, -0.25), pt(1, 0.5, top[1]), pt(0, 0.5, top[0])], way(1, 0), stone, wallMat, [0.66, 0.66, 1, 1]);
    quad([pt(0, 0.92, -1.3), pt(1, 0.92, -1.3), pt(1, 0.92, top[1]), pt(0, 0.92, top[0])], way(-1, 0), stone, wallMat);
    if (!detail) quad([pt(0, 0.5, top[0]), pt(0, 0.92, top[0]), pt(1, 0.92, top[1]), pt(1, 0.5, top[1])], way(0, 1), stone, wallMat);
    for (let k = 0, all = detail; k < all; k++) {
      const [t0, t1] = [k / all + 0.006, (k + 1) / all - 0.006], own = q => hash2(n * 2 + k, e * 3 + q), pale = stone.map(v => v * (0.88 + 0.2 * own(0)));
      const at = (t, [o, up]) => pt(t, o + 0.02 * (own(1) - 0.5), mix(top, t) + up * (0.9 + 0.3 * own(2)));
      FACES.forEach(([to, up], i) => quad([at(t0, SLAB[i]), at(t0, SLAB[i + 1]), at(t1, SLAB[i + 1]), at(t1, SLAB[i])], way(to, up), pale, wallMat));
    }
    // Its ends, closed.
    for (const [k, t, far] of [[n, 0, -1], [n + 1, 1, 1]]) if (!rails[e][k + far]) {
      quad([pt(t, 0.5, -0.25), pt(t, 0.92, -0.25), pt(t, 0.92, top[t] + 0.1), pt(t, 0.5, top[t] + 0.1)], way(0, 0, far), stone, wallMat);
    }
  }
}
