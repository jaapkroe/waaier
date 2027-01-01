// The ground beside our road in the 3D world (scenery.js), drawn from its
// cross-sections (sides.js): the asphalt's worn lip, the grit and grass of
// the shoulder, or a kerb and a pavement in town; what holds the land
// (faces.js), and the land to where the rest of it goes on (small.js).
import { faces } from './faces.js';
import { CONCRETE_MAT, GROUND, MAT, PAVED, ROCK, SLABS, SNOWY, WATER, WATER_MAT, runAt } from './land.js';
import { EX, ROAD_STEP } from './levels.js';
import { blend, hex } from './maths.js';
import { EDGE, FOOT, LAST, LIP, SHOULDER, TOP } from './sides.js';
import { trackOf } from './track.js';

// The points that are drawn, all of them, and at the low detail these (kerbed: those of a side with a kerb).
const ALL = [...Array(LAST + 1).keys()], FEW = [EDGE, SHOULDER, FOOT, TOP, LAST - 1, LAST], FEW_KERBED = [EDGE, SHOULDER, TOP, TOP + 1, TOP + 2, LAST - 1, LAST];
const STRIPE = 1; // m
const DRY = 0.4; // m: water stands in a ditch as deep as this, not where it comes up at its ends
// How high a face is at least, m, or it is a slope of the ground: a wall comes down to the ground at its ends.
const isTall = o => Math.abs(o?.h || 0) >= (o?.of === 'wall' ? 0.3 : 0.9);

// strips(A, B, b, shared): both sides from stop A to stop B (road.js's
// cutRoad), into block b; shared: what corners it has there already.
// plain(a, c, b): from sample a to c the same for far off (levels.js's KINDS).
// kerbed(o): whether a side has a kerb.
export function roadside(W) {
  const { road, beside, small, cls, colour, verge, own, snowAt, meshOf, grow, detail, S, C } = W;
  const KERBS = (C.kerb || ['#aba79c']).map(hex), SLAB = hex(SLABS), GRIT = blend(verge, hex('#7f7565'), 0.6);
  const kerbOf = p => KERBS[Math.floor(p.m / ROAD_STEP) % KERBS.length];
  const snowed = (c, z) => { const k = snowAt(z) * 0.85; return k ? blend(c, SNOWY, k) : c; };
  const kerbed = o => !!o && o.town && !o.open;
  // A side with the places of its points (X, Y), by the sample p it is at: m
  // from the asphalt's edge as that wanders.
  const placed = (o, p) => {
    o.X = new Float64Array(LAST + 1);
    o.Y = new Float64Array(LAST + 1);
    for (let j = 0; j <= LAST; j++) {
      const off = o.s * (p.reach[o.s > 0 ? 1 : 0] + o.E[j] + o.out * Math.max(0, 1 - o.E[j] / 1.4));
      o.X[j] = p.x + p.ca * off;
      o.Y[j] = p.y - p.sa * off;
    }
    return o;
  };
  // Of each sample's sides, which points another road lies over (low, a bit
  // each), and how much of its own shape its face has: none where another kind of face begins, or none is.
  const kindOf = (n, e) => (isTall(beside[n]?.[e]) ? beside[n][e].of : null);
  for (let n = 0; n < road.length; n++) for (const e of [0, 1]) {
    const o = beside[n][e];
    if (!o) continue;
    placed(o, road[n]);
    o.low = 0;
    if (!o.deck) for (let j = 0; j < LAST; j++) if (!(j <= o.strip) && !small.offWay(o.X[j], o.Y[j], 0.12)) o.low |= 1 << j;
    const k = kindOf(n, e), alike = m => kindOf(n - m, e) === k && kindOf(n + m, e) === k;
    // Under a roof (roofs.js) it lies flat behind that one's wall.
    o.own = !k || !alike(1) || road[n].has.roof?.side === o.s ? 0 : alike(2) ? 1 : 0.6;
  }
  const face = faces(W, snowed);
  // What point j is of, as a corner of what lies inside it (from point j - 1)
  // or outside it: its colour, its material and how open it lies.
  const look = (o, p, j, inside, town) => {
    const x = o.X[j], y = o.Y[j], z = o.Z[j], built = p.has.track && trackOf(o.s === p.has.track, j);
    if (built) return [...built, 1];
    if (j === EDGE) return town && !inside ? [kerbOf(p), CONCRETE_MAT, 0.62] : [hex(p.q.colour), MAT[p.q.mat], o.open ? 1 : 0.86];
    if (town && j <= TOP) return (inside && j <= FOOT) || (detail && j < FOOT) ? [snowed(kerbOf(p), z), CONCRETE_MAT, 1] : [snowed(SLAB, z), MAT.slabs, 1];
    // A path through a town's paving has no verge.
    if ((j === LIP || j === SHOULDER) && cls.nearest(x, y) === PAVED) return [snowed(SLAB, z), MAT.slabs, 1];
    if (j === LIP) return [snowed(GRIT, z), MAT.dirt, 0.8];
    if (j === SHOULDER || j <= o.strip) return [snowed(verge, z), MAT.verge, 1];
    if (o.ditch > DRY && j === TOP + 1) return [GROUND[WATER][0], WATER_MAT, 0.8];
    const [a, b] = [Math.max(1, j - 1), Math.min(LAST - 1, j + 1)], g = ((o.Z[b] - o.Z[a]) * EX) / Math.max(0.2, o.E[b] - o.E[a]);
    const c = colour(x, y, z, 1.6, 1 / Math.hypot(1, g), 0, 0.03);
    return [c, c[3], (j === o.face && o.h > 0) || (o.ditch > 0 && (j === TOP || j === TOP + 2)) ? 0.7 : 1];
  };
  // Corner i of a stop's side e, of the strip from point j to the next; town: with its kerb, whose edges are sharp, so each strip has its own.
  const corner = (m, b, shared, stop, e, i, j, town) => {
    const sharp = (town || stop.p.has.track) && j < TOP, twin = i === j && (i === EDGE || (town && i <= TOP));
    const key = stop.i * 8192 + (town ? 4096 : 0) + e * 2048 + i * 16 + (sharp ? 1 + j : 0) + (twin ? 8 : 0);
    let v = shared.get(key);
    if (v !== undefined) return v;
    const o = stop.o[e], p = stop.p, i0 = sharp ? j : Math.max(0, i - 1), i1 = sharp ? j + 1 : Math.min(LAST - 1, i + 1);
    const z = o.Z[i] - (i > EDGE && (o.low >> i) & 1 ? 0.22 : 0), l = look(o, p, i, i > j, town);
    const g = Math.max(-8, Math.min(8, ((o.Z[i1] - o.Z[i0]) * EX) / Math.max(0.01, o.E[i1] - o.E[i0]))) * o.s;
    grow(b, o.X[i], o.Y[i], z);
    shared.set(key, (v = m.v(o.X[i], o.Y[i], z, l[1] === WATER_MAT ? [0, 0, 1] : [p.up[0] - g * p.ca, p.up[1] + g * p.sa, 1], l[0], l[1], l[2],
      ...(l[1] === CONCRETE_MAT ? [0.5, runAt(p.m)] : []))));
    return v;
  };
  // A kerb painted in turns, from its point j to i: a piece of STRIPE m in each colour.
  const striped = (m, A, B, e, j, i, b) => {
    const [o, q, len] = [A.o[e], B.o[e], B.p.m - A.p.m], g = Math.max(-8, Math.min(8, ((o.Z[i] - o.Z[j]) * EX) / Math.max(0.01, o.E[i] - o.E[j]))) * o.s;
    const way = [A.p.up[0] - g * A.p.ca, A.p.up[1] + g * A.p.sa, 1], at = (k, t) => ['X', 'Y', 'Z'].map(v => o[v][k] + (q[v][k] - o[v][k]) * t);
    for (let d = A.p.m; d < B.p.m - 1e-6;) {
      const n = Math.floor(d / STRIPE + 1e-6), to = Math.min(B.p.m, (n + 1) * STRIPE), [t0, t1] = [d, to].map(v => (v - A.p.m) / len), c = KERBS[n % KERBS.length];
      m.quad(...[at(j, t0), at(i, t0), at(i, t1), at(j, t1)].map((P, k) => { grow(b, ...P); return m.v(...P, way, c, 0, j === EDGE && (k === 0 || k === 3) ? 0.62 : 1); }));
      d = to;
    }
  };
  const strips = (A, B, b, shared) => {
    const m = meshOf(b, 'close');
    for (let e = 0; e < 2; e++) {
      const o = A.o[e], q = B.o[e];
      // At the end of a bridge it comes from the deck's edge, but where that is wider than our road (bridges.js).
      const n = o?.deck ? A.n : B.n;
      if (!o || !q || (o.deck && q.deck) || ((o.deck || q.deck) && W.wideAt(n, o.s))) continue;
      // Where a kerb ends it goes down into the verge.
      const town = kerbed(o) && kerbed(q), tall = (isTall(o) || isTall(q)) && !o.ditch && !q.ditch;
      const row = detail ? ALL : town ? FEW_KERBED : FEW;
      for (let k = 0; k + 1 < row.length; k++) {
        const j = row[k], i = row[k + 1];
        if (j === o.face && tall) { face(A, B, e); continue; }
        if (o.E[i] - o.E[j] < 1e-3 && q.E[i] - q.E[j] < 1e-3 && Math.abs(o.Z[i] - o.Z[j]) < 1e-3) continue;
        if (town && KERBS.length > 1 && i <= FOOT) { striped(m, A, B, e, j, i, b); continue; }
        m.quad(corner(m, b, shared, A, e, j, j, town), corner(m, b, shared, A, e, i, j, town),
          corner(m, b, shared, B, e, i, j, town), corner(m, b, shared, B, e, j, j, town));
      }
    }
  };
  // The same plain, for far off: the verge, a face or a bank flat, and the land beyond.
  const PLAIN = o => [EDGE, SHOULDER, o.face, o.face + 1, LAST - 1, LAST];
  const plain = (a, c, b) => {
    const m = meshOf(b, 'plain');
    for (const e of [0, 1]) {
      const o = beside[a][e], q = beside[c][e];
      if (!o || !q || o.deck || q.deck || (o.open && q.open)) continue;
      const row = (n, s) => PLAIN(s).map(j => {
        const x = s.X[j], y = s.Y[j], z = s.Z[j], p = road[n], [col, mat, ao] = j === EDGE ? [verge, MAT.verge, 1] : look(s, p, j, false, false);
        const [i0, i1] = [Math.max(0, j - 1), Math.min(LAST - 1, j + 1)], g = Math.max(-3, Math.min(3, ((s.Z[i1] - s.Z[i0]) * EX) / Math.max(0.2, s.E[i1] - s.E[i0]))) * s.s;
        grow(b, x, y, z);
        const at = j === s.face || j === s.face + 1 ? stuffOf(s) || [col, mat] : [col, mat];
        return m.v(x, y, z, [p.up[0] - g * p.ca, p.up[1] + g * p.sa, 1], at[0], at[1], ao);
      });
      const ra = row(a, o), rc = row(c, q);
      for (let i = 0; i + 1 < ra.length; i++) m.quad(ra[i], ra[i + 1], rc[i + 1], rc[i]);
    }
  };
  const [rock, stone, soil] = [own[ROCK][0], hex(S.stone), hex(S.soil)];
  const stuffOf = o => (!isTall(o) ? null : o.of === 'rock' ? [rock, MAT.rock] : o.of === 'wall' ? [stone, 0] : [blend(soil, verge, 0.75), MAT.verge]);
  return { strips, plain, kerbed, placed };
}
