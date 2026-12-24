// The quays of the 3D world (scenery.js): where a town comes to a river, a
// harbour or a lake near our road its shore is a wall with paving on it. The
// map has that shore in steps of its cells, and no wall: elsewhere it is a bank.
import { FRONTS } from '../things.js';
import { MAT, SLABS } from './land.js';
import { hex } from './maths.js';

const FAR = 90;     // m from our road: further off a shore is as the land has it
const LEAST = 40;   // m of shore along a town, or it has none
export const WALL = 2.6; // m behind its wall the ground lies as low as the water: a small cell and a bit
const LEAST_WIDE = 0.6; // m of its paving, or there is no quay
const EVEN = 3;     // points: how far round about its line is evened out
const OUT = 3;      // m it stands out into the water, so that no step of the shore shows before it
const LARGE = 300;  // cells of the land's: a pond among houses has a bank
export const WIDE = 5.2;   // m of paving behind it: over where the small cells (2.5 m) go down to the water
const LOW = 0.9, HIGH = 4.6; // m the land behind it lies over the water, and so its top: lower it is a beach, higher a bank
export const LEVEL = 0.6, MORE = 3; // m: a road as high as that, but for so much, and so much further from it has the paving come up to it

// Where they are: W.quays, [[{ x, y, nx, ny, top, level }]], a point every 5 m or so, (nx, ny) to the land. The ground there is of small cells.
export function planQuays(W) {
  const { near, cls, wet, G, DET, settled, levelBy, reach, isWet, body, nearRoad, deck, edgeOf, offWays } = W, w = cls.w;
  // Water, but for a brook or an inlet of less than three cells wide: the quay goes on over its mouth.
  const water = (i, j) => i >= 0 && j >= 0 && i < w && j < cls.h && wet(cls.data[j * w + i]), ROUND = [-1, 0, 1].flatMap(a => [-1, 0, 1].map(b => [a, b]));
  const is = (i, j) => water(i, j) && ROUND.some(([a, b]) => ROUND.every(([c, d]) => water(i + a + c, j + b + d)));
  W.quays = [];
  W.quayed = new Uint8Array(near.w * near.h);
  W.quayAt = null;
  if (DET.rough) return;
  const large = new Map();
  for (let k = 0; k < body.length; k++) if (isWet[k]) large.set(body[k], (large.get(body[k]) || 0) + 1);
  const isLarge = (x, y) => {
    const k = Math.floor((near.y1 - y) / near.cell) * near.w + Math.floor((x - near.x0) / near.cell);
    return [0, -1, 1, -near.w, near.w].some(q => isWet[k + q] && large.get(body[k + q]) >= LARGE);
  };
  // The sides of the wet cells on the land, each from corner to corner with the land on its right hand: from one to the next.
  const next = new Map(), heads = new Set(), key = (i, j) => j * (w + 1) + i, add = (a, b) => { (next.get(a) || next.set(a, []).get(a)).push(b); heads.add(b); };
  for (let k = 0; k < reach.length; k++) if (reach[k] <= FAR) {
    const x = near.x(k % near.w), y = near.y(Math.floor(k / near.w));
    const i0 = Math.round((x - near.cell / 2 - cls.x0) / cls.cell), j0 = Math.round((cls.y1 - y - near.cell / 2) / cls.cell), many = Math.round(near.cell / cls.cell);
    for (let j = j0; j < j0 + many; j++) for (let i = i0; i < i0 + many; i++) if (is(i, j)) {
      if (!is(i, j - 1)) add(key(i + 1, j), key(i, j));
      if (!is(i, j + 1)) add(key(i, j + 1), key(i + 1, j + 1));
      if (!is(i - 1, j)) add(key(i, j), key(i, j + 1));
      if (!is(i + 1, j)) add(key(i + 1, j + 1), key(i + 1, j));
    }
  }
  // How wide its paving is, 0 where there is no quay: up to another road close behind it, no strip of grass between the two, and no
  // further than one that lies higher or lower; none where such a one lies over the ground that goes down behind its wall, or under a bridge of ours.
  const clear = offWays(0), wideOf = p => {
    const { n, d } = nearRoad(p.x, p.y, 40);
    if (n >= 0 && deck[n] && d < edgeOf(n, 1) + 0.3) return 0;
    for (let m = -0.5; m < WIDE + 1.6; m += 0.25) {
      const x = p.x + p.nx * m, y = p.y + p.ny * m;
      if (clear(x, y)) continue;
      const level = m > LEAST_WIDE && Math.abs(G.at(x, y) - p.top) < LEVEL;
      if (!level || m > WIDE) return level ? m + 0.1 : m > WALL + 1 ? Math.min(WIDE, m - 0.3) : 0;
    }
    return WIDE;
  };
  const lines = [], follow = a => { const out = [a]; for (let b; (b = next.get(a)?.pop()) !== undefined; a = b) out.push(b); return out; };
  for (const a of [...[...next.keys()].filter(k => !heads.has(k)), ...next.keys()]) while (next.get(a)?.length) lines.push(follow(a));
  for (const line of lines) {
    const raw = line.map(k => [cls.x0 + (k % (w + 1)) * cls.cell, cls.y1 - Math.floor(k / (w + 1)) * cls.cell]), n = raw.length, last = n - 1;
    if (last * cls.cell < LEAST) continue;
    const mean = its => its.reduce((t, v) => t + v, 0) / (its.length || 1);
    const even = raw.map((_, i) => { const r = Math.min(EVEN, i, last - i), its = raw.slice(i - r, i + r + 1); return [0, 1].map(e => mean(its.map(p => p[e]))); });
    const at = even.map(([x, y], i) => {
      const [a, b] = [even[Math.max(0, i - 1)], even[Math.min(last, i + 1)]], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (b[1] - a[1]) / l, ny = -(b[0] - a[0]) / l;
      const high = Math.max(...[4, 7, 10].map(m => G.at(x + nx * m, y + ny * m))), level = levelBy(x - nx * 4, y - ny * 4) ?? levelBy(x, y);
      const town = level !== null && high - level > LOW && high - level < HIGH && isLarge(x - nx * 6, y - ny * 6) && settled(x + nx * 9, y + ny * 9);
      return { x: x - nx * OUT, y: y - ny * OUT, nx, ny, level, high, town, wide: WIDE };
    });
    // A gap of some metres, a slipway, a lawn or such a mouth, is none.
    at.forEach((p, i) => { p.on = p.level !== null && [-2, -1, 0, 1, 2].filter(k => at[i + k]?.town).length > 1; });
    for (let a = 0; a < n; a++) if (at[a].on) {
      let b = a;
      while (at[b + 1]?.on) b++;
      const run = at.slice(a, b + 1);
      if ((b - a) * cls.cell * 0.8 >= LEAST) {
        run.forEach((p, i) => { p.top = Math.max(p.level + LOW, mean(run.slice(Math.max(0, i - 6), i + 7).filter(q => q.town).map(q => q.high))); });
        run.forEach(p => { p.wide = wideOf(p); });
        // No stump of one is left between two places without.
        for (let i = 0, j; i < run.length; i = j + 1) {
          for (j = i; run[i].wide && run[j + 1]?.wide;) j++;
          if (Math.hypot(run[j].x - run[i].x, run[j].y - run[i].y) >= LEAST / 2) W.quays.push(run.slice(i, j + 1));
        }
        for (const p of run) {
          const i = Math.floor((p.x - near.x0) / near.cell - 0.5), j = Math.floor((near.y1 - p.y) / near.cell - 0.5);
          for (let y = j - 1; y <= j + 1; y++) for (let x = i - 1; x <= i + 1; x++) if (x >= 0 && y >= 0 && x < near.w && y < near.h) W.quayed[y * near.w + x] = 1;
        }
      }
      a = b;
    }
  }
  if (!W.quays.length) return;
  const file = new Map(), square = (x, y) => Math.floor(x / 16) * 65536 + Math.floor(y / 16);
  for (const run of W.quays) for (let i = 1; i < run.length; i++) {
    const [p, q] = [run[i - 1], run[i]], by = new Set([p, q].flatMap(v => [-6, 0, 9].map(o => square(v.x + v.nx * o, v.y + v.ny * o))));
    for (const at of by) (file.get(at) || file.set(at, []).get(at)).push([p, q]);
  }
  // By (x, y) near one: [how far from its wall, + to the land, its top, its water, how wide its paving is there], or null. The road's sides
  // end before that (sides.js), and the ground goes down under it (small.js).
  W.quayAt = (x, y) => {
    let best = null, least = 100;
    for (const [p, q] of file.get(square(x, y)) || []) {
      const dx = q.x - p.x, dy = q.y - p.y, u = ((x - p.x) * dx + (y - p.y) * dy) / (dx * dx + dy * dy || 1);
      if (u < -0.05 || u > 1.05) continue;
      const off = (x - p.x - u * dx) * (p.nx + q.nx) / 2 + (y - p.y - u * dy) * (p.ny + q.ny) / 2;
      if (Math.abs(off) < least) { least = Math.abs(off); best = [off, p.top + (q.top - p.top) * u, p.level, Math.min(p.wide, q.wide)]; }
    }
    return best && best[3] >= LEAST_WIDE ? best : null;
  };
}

// Its wall, its coping and its paving; from here on what stands there stands on them (topAt).
export function drawQuays(W) {
  const { quays, quayed, quayAt, road, nearRoad, beside, near, small, topAt, S, mine, penAt, deck } = W;
  const STONE = hex(S.stone), PALE = STONE.map(v => v * 1.08), PAVED = hex(SLABS);
  const stone = FRONTS.find(f => f.name === 'stone').at;
  for (const run of quays) {
    // Up to our road's own side.
    for (const p of run) {
      const { n, d } = nearRoad(p.x, p.y, 40), r = road[n], o = r && beside[n][(p.x - r.x) * r.ca - (p.y - r.y) * r.sa > 0 ? 1 : 0];
      const free = !r || deck[n] ? Infinity : d - r.q.w / 2 - (o?.to || 0) + 0.3;
      if (free < p.wide || (p.wide === WIDE && free < WIDE + MORE + 1 && Math.abs(r.z - p.top) < LEVEL)) p.wide = free;
    }
    for (let i = 1; i < run.length; i++) {
      const [p, q] = [run[i - 1], run[i]];
      if (Math.min(p.wide, q.wide) < LEAST_WIDE) continue;
      if (!mine((p.x + q.x) / 2, (p.y + q.y) / 2)) continue;
      const m = penAt((p.x + q.x) / 2, (p.y + q.y) / 2, 'near'), at = (v, o, z) => [v.x + v.nx * o, v.y + v.ny * o, z], out = [-(p.nx + q.nx) / 2, -(p.ny + q.ny) / 2, 0];
      const quad = (o0, z0, o1, z1, c, to, of, ao) => m.face([at(p, o0, z0(p)), at(q, o0, z0(q)), at(q, o1, z1(q)), at(p, o1, z1(p))], c, to, of, ao), top = up => v => v.top + up;
      quad(0, v => v.level - 1, 0, top(0), STONE, out, stone, [0.7, 0.7, 1, 1]);
      quad(-0.06, top(-0.12), -0.06, top(0.1), PALE, out, stone);
      quad(-0.06, top(0.1), 0.45, top(0.1), PALE, [0, 0, 1], stone);
      quad(0.45, top(0.1), 0.45, top(0.02), PALE, out.map(v => -v), stone);
      m.face([at(p, 0.45, p.top + 0.02), at(q, 0.45, q.top + 0.02), at(q, q.wide, q.top + 0.02), at(p, p.wide, p.top + 0.02)], PAVED, [0, 0, 1], MAT.slabs);
      // An end of it goes back into the land.
      for (const [v, from, s] of [[p, run[i - 2], -1], [q, run[i + 1], 1]]) if (!from || from.wide < LEAST_WIDE) {
        m.face([at(v, 0, v.level - 1), at(v, v.wide, v.level - 1), at(v, v.wide, v.top + 0.02), at(v, 0, v.top + 0.02)], STONE, [(q.x - p.x) * s, (q.y - p.y) * s, 0], stone);
      }
    }
  }
  if (!quays.length) return;
  W.topAt = (x, y) => { const t = topAt(x, y), q = t === null ? quayAt(x, y) : null; return q && q[0] > 0 && q[0] < q[3] ? q[1] + 0.02 : t; };
  for (let k = 0; k < quayed.length; k++) if (quayed[k] && small.by[k]) small.by[k] |= 2;
}
