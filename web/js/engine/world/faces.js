// What holds the land beside our road in the 3D world (scenery.js), where it
// was cut into a slope or stands over one (sides.js's h and of): faces of
// rock, in beds with ledges; banks of earth, grown over as the land they are of but for some bare patches; and
// walls of stone with a coping.
import { FRONTS } from '../things.js';
import { FOREST, MAT, ROCK, WATER_MAT } from './land.js';
import { EX } from './levels.js';
import { blend, hash2, hex, noise, smooth, wrap } from './maths.js';
import { TOP_LEANS } from './mesh.js';

// The kinds of face, by how firm each is.
export const FIRM = { earth: 1, rock: 2, wall: 3 };

// Of each detail: how many rows a face has, and how long its pieces are along the road, m.
const ROWS = [3, 5, 6], LONG = [2.5, 1.25, 0.9];
// What a bank is not overgrown with but with grass: it is of a field, a vineyard, a yard or beside water.
const BARE = new Set([MAT.field, MAT.soil, MAT.slabs, WATER_MAT, 0]);
// How much green stands on the bank of a wood, whose leaves slide off it: moss, ivy and fern on dark earth.
const MOSSY = 0.6;
// The coping of a wall, seen along it: [m to the road, m over the wall].
const COPING = [[0.07, 0], [0.07, 0.11], [0.04, 0.14], [-0.34, 0.14], [-0.36, -0.1]];

// face(A, B, e): the face from stop A to stop B (road.js's cutRoad) on side e;
// snowed: a colour with the snow that lies on it.
export function faces(W, snowed) {
  const { detail, S, now, own, verge, colour, blockAt, meshOf, grow } = W;
  const rows = ROWS[detail], long = LONG[detail], wallMat = FRONTS.find(f => f.name === 'stone').at;
  const [rockA, rockB] = own[ROCK], STONE = hex(S.stone), EARTH = blend(hex(S.soil), now.ground[FOREST][0], 0.12).map(k => Math.min(255, k * 1.18));
  const MOSS = blend(hex(S.soil), verge, MOSSY).map(k => k * 0.72);
  // How far a face stands out from its plane, m, at d along the road and y up its h m.
  const swell = (of, d, s, y, h) => {
    if (of === 'wall') return 0;
    const big = noise(d + s * 31, y * 1.3, 3.4) - 0.5, small = noise(d - s * 31, y * 1.6 + 9, 1.25) - 0.5;
    const on = Math.min(1, (6 * y) / h, 5 * (1 - y / h)) * Math.min(1, h / 1.6);
    if (of === 'earth') return on * (1.1 * big + 0.55 * small);
    // Rock lies in beds, each standing out over the one above it, and broken across into blocks, one further out than the next.
    const bed = y / 1.25 + 1.3 * noise(d, s * 31, 8), of1 = Math.floor(bed), block = hash2(Math.floor(d / 2.3 + 0.37 * of1 + 0.2 * y), of1 + s * 31);
    return on * (0.5 * big + 0.42 * small + 0.34 * (0.5 - smooth(0.55, 1, bed - of1)) + 0.5 * (block - 0.5));
  };
  return (from, to, e) => {
    const A = from.o[e], B = to.o[e], up = A.h + B.h > 0, s = A.s;
    const PA = from.p, PB = to.p, len = PB.d - PA.d, high = Math.max(Math.abs(A.h), Math.abs(B.h));
    // Of the softer kind of the two; and before that, up to a line that falls, the firmer that ends there (sides.js's toe).
    const its = [A, B].filter(o => o.h && o.of).sort((p, q) => FIRM[p.of] - FIRM[q.of]), of = its[0].of;
    const firm = [its.at(-1).of, ...its.map(o => o.toe?.[0])].find(k => FIRM[k] > FIRM[of]), wall = of === 'wall';
    const [endA, endB] = [A, B].map(o => (!firm ? 0 : o.of === firm ? Math.abs(o.h) : o.toe?.[0] === firm ? o.toe[1] : 0));
    // The rows of a bank lie closest at its top, where the turf hangs over it in rags.
    const turf = up && of === 'earth', R = wall ? 1 : rows, rowAt = i => (turf && i === R - 1 ? 0.9 : i === R ? 1 : (i / R) * (turf ? 0.92 : 1));
    const C = Math.max(1, Math.round(len / (wall ? 5 : long))), point = (o, j) => [o.X[j], o.Y[j], o.Z[j]];
    const foot = [A, B].map(o => point(o, A.face)), top = [A, B].map(o => point(o, A.face + 1));
    // How much barer a bank is for being steep: by how many m it goes back for each m up.
    const back = [0, 1].map(i => top[0][i] - foot[0][i] + top[1][i] - foot[1][i]), bare = 0.4 * (1 - smooth(0.4, 0.8, Math.hypot(...back) / Math.max(0.1, Math.abs(A.h + B.h))));
    const mix = ([p, q], t) => p.map((v, i) => v + (q[i] - v) * t);
    // The way out from the road, t of the way along; and the point v of the way up.
    const out = t => { const d = PA.dir + wrap(PB.dir - PA.dir) * t; return [Math.cos(d) * s, -Math.sin(d) * s]; };
    const at = (t, v) => {
      const f = mix(foot, t), g = mix(top, t), h = Math.abs(A.h + (B.h - A.h) * t), k = A.own + (B.own - A.own) * t, u = out(t);
      const lip = turf ? 0.34 * smooth(0.76, 0.88, v) * (1 - smooth(0.92, 1, v)) * noise(PA.m + len * t, s * 19, 1.3) * Math.min(1, h) : 0;
      // Out to the road where the land rises, away from it where it falls, there never in under the road's edge.
      const stands = k && h > 0.1 ? k * (swell(of, PA.m + len * t, s, v * h, h) + lip) : 0, w = up ? stands : -Math.max(stands, -0.2 * v * h);
      return [f[0] + (g[0] - f[0]) * v - u[0] * w, f[1] + (g[1] - f[1]) * v - u[1] * w, f[2] + (g[2] - f[2]) * v];
    };
    const b = blockAt((foot[0][0] + foot[1][0]) / 2, (foot[0][1] + foot[1][1]) / 2), m = meshOf(b, 'close'), ids = [];
    // The way it faces: across the ways l along it and w up it, to the road where the land rises, from it where it falls.
    const facing = (l, w, u) => {
      const n = [l[1] * w[2] - l[2] * w[1], l[2] * w[0] - l[0] * w[2], l[0] * w[1] - l[1] * w[0]], k = ((n[0] * u[0] + n[1] * u[1] > 0) === up ? -1 : 1) / (Math.hypot(...n) || 1);
      return n.map(v => v * k);
    };
    const span = (p, q) => [q[0] - p[0], q[1] - p[1], (q[2] - p[2]) * EX];
    // How far below that line it is at t, v, m: 0 or less where the firmer kind stands.
    const under = (t, v) => (up ? v : 1 - v) * Math.abs(A.h + (B.h - A.h) * t) - (endA + (endB - endA) * t);
    // Corner q along and r up, of what kind it is; facet: the way the piece it is of faces, if that has edges.
    const corner = (q, r, kind, facet) => {
      const key = (r * (C + 1) + q) * 4 + FIRM[kind], t = q / C, v = rowAt(r);
      if (!facet && ids[key] !== undefined) return ids[key];
      const P = at(t, v), dt = 0.35 / Math.max(0.35, len), dv = 0.5 / R, u = out(t);
      const l = span(at(t - dt, v), at(t + dt, v)), w = span(at(t, Math.max(0, v - dv)), at(t, Math.min(1, v + dv)));
      let n = facing(l, w, u);
      if (facet) n = n.map((k, i) => 0.3 * k + 0.7 * facet[i]);
      const d = PA.m + len * t, n1 = noise(d + s * 9, P[2] * 1.4, 3), n2 = noise(d * 1.3, P[2] * 2.2, 1.1);
      // How far a bank is grown over there, least at its foot and where it is steep, and as what land.
      const grown = Math.max(smooth(0.3, 0.52, 0.4 * v + 0.62 * n1 + 0.04 - bare), 1 - (A.own + (B.own - A.own) * t)), land = kind === 'earth' && colour(...P, 1.6, 0.9, 0);
      const bank = land && r < R && (land[3] === MAT.forest ? MOSS : BARE.has(land[3]) && verge), over = bank ? [...snowed(bank, P[2]), MAT.verge] : land;
      const [col, mat] = kind === 'wall' ? [STONE.map(k => k * (0.88 + 0.2 * noise(d, s * 5, 5))), wallMat]
        : kind === 'rock' ? [blend(rockA, rockB, n1).map(k => k * (0.86 + 0.24 * n2)), MAT.rock]
          : r === R ? [over, over[3]] : [blend(snowed(EARTH, P[2] - 150 * (1 - v)), over, grown).map(k => k * (0.86 + 0.24 * n2)), grown > 0.5 ? over[3] : MAT.dirt];
      grow(b, ...P);
      // Hardly any snow holds on a face: as much as lies 150 m lower, but on its top.
      const id = m.v(...P, n, land ? col : snowed(col, P[2] - 150 * (1 - v)), mat, up ? 0.66 + 0.34 * smooth(0, 0.35, v) : 0.9);
      return facet ? id : (ids[key] = id);
    };
    // A wall ends stone by stone, rock goes over into earth.
    for (let r = 0; r < R; r++) for (let q = 0; q < C; q++) {
      const block = firm === 'wall' && (under((q + 0.5) / C, (rowAt(r) + rowAt(r + 1)) / 2) < 0 ? firm : of);
      const its4 = [[q, r], [q + 1, r], [q + 1, r + 1], [q, r + 1]].map(([i, k]) => [i, k, block || (firm && under(i / C, rowAt(k)) < 0 ? firm : of)]);
      // Rock is broken: each piece of it faces its own way.
      let facet = null;
      if (its4.some(c => c[2] === 'rock')) {
        const [p, p1, p2, p3] = its4.map(([i, k]) => at(i / C, rowAt(k)));
        facet = facing(span(p, p2), span(p1, p3), out((q + 0.5) / C));
      }
      m.quad(...its4.map(c => corner(...c, facet)));
    }
    if (!wall || !detail || high < 0.5) return;
    // Its coping stands out a little on the side it faces.
    const line = up ? top : foot, k = up ? 1 : -1, u = out(0.5).map(v => v * k), way = (to, z) => [-u[0] * to, -u[1] * to, z];
    const ways = [way(1, 0), way(1, 1), way(TOP_LEANS, 1), way(-1, 0)];
    const edge = (t, [o, z]) => { const P = mix(line, t), w = out(t); return [P[0] - w[0] * o * k, P[1] - w[1] * o * k, P[2] + z]; };
    const pale = STONE.map(v => v * 1.08);
    for (let i = 0; i + 1 < COPING.length; i++) {
      m.quad(...[[0, i], [0, i + 1], [1, i + 1], [1, i]].map(([t, j]) => { const P = edge(t, COPING[j]); grow(b, ...P); return m.v(...P, ways[i], pale, wallMat, i ? 1 : 0.85); }));
    }
  };
}
