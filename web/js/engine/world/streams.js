// The streams, ditches and canals of the map in the 3D world (scenery.js):
// where each runs open, its bed, its water and what grows where it ends.
import { FOREST, GROUND, MAT, WATER, WATER_MAT } from './land.js';
import { MIN_PIECE, STREAMS } from './levels.js';
import { cellKey, hash2, hex, smooth } from './maths.js';
import { OUT } from './sides.js';

const BIN = 32, STEP = 3; // m: the squares its beds are filed in; between two points of it
const RISE = 0.03;  // m a m that its water goes up again, at most: under what lies higher it goes on as in a pipe
const UNDER = 0.5, DEEP = 0.3; // m its water lies under the lower of its banks, and is deep
const BANK = 2;     // m from its bed up to the land: over less, the small cells (2.5 m) have it in loose pits
const OFF = 1.2;    // m from a road: there it is in a pipe under it
const END = 6;      // m over which it ends, in a pipe or in the land
// How the land under it lies, m a m, where it is drawn: along it and across. In its bed by our road; and beyond, where the
// cells of the land are too large for a bed and it lies on them as a band. On what is steeper that is a plank on the slope: left out.
const BEDDED = [0.16, 0.3], ON_LAND = [0.07, 0.07];

// Where each runs open: W.streams, [{ w, at: [{ x, y, ux, uy, z, bed, end }] }], a point every STEP m: how high its water lies in its bed,
// how much of a bed it has there (0..1), and how much of it is left (0 at an end, but where it comes out in a lake or the world ends).
// One that runs along our road, within reach of its sides, is the ditch of that side there: W.ditched[side][n] (sides.js).
export function planStreams(W) {
  const { world, DET, near, cls, wet, G, road, nearRoad, far2, offRoad, offWays } = W, clear = [offRoad(OFF), offWays(OFF)], beds = new Map();
  W.streams = [];
  W.ditched = [0, 1].map(() => new Uint8Array(road.length));
  const along = p => {
    const { n, d } = nearRoad(p.x, p.y, 16), r = road[n];
    if (!r || d > r.q.w / 2 + OUT || Math.abs(p.ux * r.sa + p.uy * r.ca) < 0.9) return false;
    W.ditched[(p.x - r.x) * r.ca - (p.y - r.y) * r.sa > 0 ? 1 : 0].fill(1, Math.max(0, n - 1), n + 2);
    return true;
  };
  for (const [kind, pts] of world.streams || []) {
    const w = STREAMS[kind], o = w / 2 + BANK, at = [];
    if (!w || pts.length < 2 || !pts.some(([x, y]) => far2(x, y) <= DET.roads)) continue;
    for (let i = 1, on = 0; i < pts.length; i++) {
      const [[x0, y0], [x1, y1]] = [pts[i - 1], pts[i]], l = Math.hypot(x1 - x0, y1 - y0) || 1e-6, ux = (x1 - x0) / l, uy = (y1 - y0) / l;
      for (; on <= l; on += STEP) at.push({ x: x0 + ux * on, y: y0 + uy * on, ux, uy });
      on -= l;
    }
    for (const p of at) {
      p.in = far2(p.x, p.y) <= DET.roads;
      const across = p.in ? [-o, 0, o].map(e => G.at(p.x + p.uy * e, p.y - p.ux * e)) : [NaN];
      p.lies = Math.min(...across); p.tilt = (Math.max(...across) - p.lies) / (2 * o);
      p.lake = p.in && wet(cls.nearest(p.x, p.y));
      p.bed = DET.rough || !p.in ? 0 : smooth(DET.small - 1, DET.small - 6, far2(p.x, p.y));
    }
    const its = at.filter(p => p.in);
    if (its.length && its.at(-1).lies > its[0].lies + 1) at.reverse();
    let was = Infinity;
    at.forEach((p, i) => {
      if (!p.in) return;
      p.z = was = Math.min(was + RISE * STEP, p.lies - UNDER);
      const [a, b] = [at[Math.max(0, i - 2)], at[Math.min(at.length - 1, i + 2)]], [fall, tilt] = p.bed ? BEDDED : ON_LAND;
      p.open = !(kind !== 'canal' && along(p)) && !p.lake && p.lies - p.z < UNDER + 0.7 && p.tilt < tilt && !(Math.abs(a.lies - b.lies) > fall * 4 * STEP);
      p.open &&= clear.every(f => f(p.x, p.y));
    });
    for (let a = 0; a < at.length; a++) if (at[a].open) {
      let b = a;
      while (at[b + 1]?.open) b++;
      const run = at.slice(a, b + 1), goesOn = q => q && (q.lake || !q.in), n = run.length;
      run.forEach((p, i) => { p.end = Math.min(goesOn(at[a - 1]) ? 1 : smooth(0, END, i * STEP), goesOn(at[b + 1]) ? 1 : smooth(0, END, (n - 1 - i) * STEP)); });
      if ((n - 1) * STEP >= MIN_PIECE) {
        W.streams.push({ w, at: run });
        for (let i = 1; i < n; i++) {
          const [p, q] = [run[i - 1], run[i]], r = w / 2 + BANK, k = v => Math.floor(v / BIN);
          for (let i = k(Math.min(p.x, q.x) - r); i <= k(Math.max(p.x, q.x) + r); i++) for (let j = k(Math.min(p.y, q.y) - r); j <= k(Math.max(p.y, q.y) + r); j++) {
            const key = cellKey(i, j);
            (beds.get(key) || beds.set(key, []).get(key)).push([p, q, w / 2]);
          }
        }
      }
      a = b;
    }
  }
  // The streams by (x, y): fn(how far it is from the edge of one's bed, m, how deep that bed's floor lies there).
  const by = (x, y, fn) => {
    for (const [p, q, hw] of beds.get(cellKey(Math.floor(x / BIN), Math.floor(y / BIN))) || []) {
      const dx = q.x - p.x, dy = q.y - p.y, t = Math.min(1, Math.max(0, ((x - p.x) * dx + (y - p.y) * dy) / (dx * dx + dy * dy || 1)));
      const floor = s => s.lies + (s.z - DEEP - s.lies) * s.end;
      fn(Math.hypot(x - p.x - t * dx, y - p.y - t * dy) - hw, floor(p) + (floor(q) - floor(p)) * t);
    }
  };
  // How high the ground of z lies at (x, y) with the bed of a stream in it; and whether one runs within pad m.
  W.bedAt = (x, y, z) => { let low = z; by(x, y, (off, floor) => { if (off < BANK) low = Math.min(low, z + (floor - z) * smooth(BANK, 0.2, off)); }); return low; };
  W.onStream = (x, y, pad) => { let on = false; by(x, y, off => { on ||= off < pad; }); return on; };
}

// Its water: in its bed, wide enough to go into its banks; beyond on the land, as that lies. It sees less of the sky than a lake, and lies still.
export function drawStreams(W) {
  const { streams, mine, G, penAt } = W, DITCH = GROUND[WATER][0], EDGE = hex('#5d6038');
  for (const { w, at } of streams) {
    const side = (p, half, up, e) => {
      const x = p.x + p.uy * half * e, y = p.y - p.ux * half * e;
      return [x, y, G.at(x, y) + up];
    };
    const band = (p, more, up) => [-1, 1].map(e => {
      const v = side(p, (w / 2 + more) * (p.bed + (1 - p.bed) * p.end) + BANK * p.bed, up, e);
      v[2] += (p.z - v[2]) * p.bed;
      return v;
    });
    for (let i = 1; i < at.length; i++) {
      const [p, q] = [at[i - 1], at[i]], x = (p.x + q.x) / 2, y = (p.y + q.y) / 2;
      if (!mine(x, y)) continue;
      const quad = (more, up, c, of, ao) => { const [a, b] = [p, q].map(v => band(v, more, up)); penAt(x, y, 'road').face([a[0], b[0], b[1], a[1]], c, [0, 0, 1], of, ao); };
      if (p.bed < 1 && q.bed < 1) quad(0.6, 0.03, EDGE, MAT.verge, 1);
      quad(0, 0.06, DITCH, WATER_MAT, 0.8);
    }
  }
}

// What grows by one where it ends, and now and then along it: put(kind, x, y, share of its size, turn, seed) (trees.js).
export function growStreams(W, put) {
  const { streams, S, cls, far2 } = W;
  for (const { w, at } of streams) for (const [i, p] of at.entries()) if (far2(p.x, p.y) < 60) {
    const kind = cls.nearest(p.x, p.y) === FOREST ? 'fern' : S.dry || (S.hill && p.z > 1000) ? 'grass' : 'reed', many = p.end < 1 ? 5 : 1;
    for (let j = 0; j < many; j++) for (const e of [-1, 1]) {
      const seed = Math.round(p.x * 3) + j * 7 + e, r = k => hash2(seed, i * 5 + k);
      if (many === 1 && r(0) > 0.4) continue;
      const o = e * (p.end * (w / 2 + 0.9) + 1.1 * r(1)), f = (r(2) - 0.5) * STEP;
      put(kind, p.x + p.uy * o + p.ux * f, p.y - p.ux * o + p.uy * f, 0.6 + 0.5 * r(3), r(4) * Math.PI * 2, seed);
    }
  }
}
