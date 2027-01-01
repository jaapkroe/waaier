// The quays of the 3D world (scenery.js): where a town comes to a river, a
// harbour or a lake near our road its shore is a wall with paving on it. The
// map has that shore in steps of its cells, and no wall: elsewhere it is a bank.
import { FRONTS } from '../things.js';
import { MAT, PAVED, SLABS, TOWN } from './land.js';
import { hex } from './maths.js';
import { TOP_LEANS } from './mesh.js';

const FAR = 90;     // m from our road: further off a shore is as the land has it
const LEAST = 15;   // m of shore along a town, or it has none
const INLET = 60;   // m: a water of less than three cells wide is an inlet when it is shorter than so, else a river or a canal
export const WALL = 2.6; // m behind its wall the ground lies as low as the water: a small cell and a bit
const LEAST_WIDE = 0.6; // m of its paving, or there is no quay
const EVEN = 3;     // points: how far round about its line is evened out
const BEND = 1.6;   // m that leaves of the map's steps: straight, till it turns by more
const OUT = 1;      // m it stands out into the water; what of the map's steps lies before it is water there (small.js, ground.js)
const LARGE = 300, BASIN = 30; // cells of the land's: a pond among houses has a bank, a smaller one with paving round it too
const ASIDE = 4;    // m it stands out further at most, round a road whose edge lies over it
const FRONT = 6;    // m before its wall where what the map has of land is water: beyond that lies the other bank
export const WIDE = 5.2;   // m of paving behind it: over where the small cells (2.5 m) go down to the water
const LOW = 0.9, LOWER = -0.5, HIGH = 4.6; // m over the water: its top, at least, but no higher than our road beside it; the land behind it, where it is no polder, nor a bank
const UP = 0.06;    // m a m: how much higher than ours its top can be, by how far off it stands
export const LEVEL = 0.6, MORE = 3; // m: a road as high as that, but for so much, and so much further from it has the paving come up to it

// Where they are: W.quays, [[{ x, y, nx, ny, top, level }]], a point every 5 m or so, (nx, ny) to the land. The ground there is of small cells.
export function planQuays(W) {
  const { near, cls, wet, G, DET, settled, levelBy, reach, lies, body, road, nearRoad, deck, edgeOf, offWays, lineBy } = W, w = cls.w;
  // Water, but for an inlet, which no bridge of ours goes over: the quay goes on over its mouth.
  const water = (i, j) => i >= 0 && j >= 0 && i < w && j < cls.h && wet(cls.data[j * w + i]), ROUND = [-1, 0, 1].flatMap(a => [-1, 0, 1].map(b => [a, b]));
  const bridged = (x, y) => { const { n } = nearRoad(x, y, 25); return n >= 0 && !!deck[n]; };
  const wide = (i, j) => ROUND.some(([a, b]) => ROUND.every(([c, d]) => water(i + a + c, j + b + d)));
  // Of a narrow one's cells, by their number, whether it is INLET m long: looked at from one of them till it is, or has no more.
  const known = new Map(), long = (i, j) => {
    const first = j * w + i;
    if (known.has(first)) return known.get(first);
    const its = [first], seen = new Set(its), box = [i, i, j, j];
    let is = false;
    for (let n = 0; n < its.length && !is; n++) {
      const a = its[n] % w, b = Math.floor(its[n] / w);
      box[0] = Math.min(box[0], a); box[1] = Math.max(box[1], a); box[2] = Math.min(box[2], b); box[3] = Math.max(box[3], b);
      is = Math.hypot(box[1] - box[0] + 1, box[3] - box[2] + 1) * cls.cell >= INLET;
      for (const [c, d] of ROUND) {
        const k = (b + d) * w + a + c;
        if (!seen.has(k) && water(a + c, b + d) && !wide(a + c, b + d)) { seen.add(k); its.push(k); }
      }
    }
    for (const k of its) known.set(k, is);
    return is;
  };
  const is = (i, j) => water(i, j) && (wide(i, j) || long(i, j) || bridged(cls.x0 + (i + 0.5) * cls.cell, cls.y1 - (j + 0.5) * cls.cell));
  W.quays = [];
  // Whether the map has such a narrow water at (x, y).
  W.inletAt = (x, y) => { const i = Math.floor((x - cls.x0) / cls.cell), j = Math.floor((cls.y1 - y) / cls.cell); return water(i, j) && !is(i, j); };
  W.quayed = new Uint8Array(near.w * near.h);
  W.quayAt = null;
  if (DET.rough) return;
  const large = new Map();
  for (let k = 0; k < body.length; k++) if (lies[k] === lies[k]) large.set(body[k], (large.get(body[k]) || 0) + 1);
  const isLarge = (x, y, least) => {
    const k = Math.floor((near.y1 - y) / near.cell) * near.w + Math.floor((x - near.x0) / near.cell);
    return [0, -1, 1, -near.w, near.w].some(q => lies[k + q] === lies[k + q] && large.get(body[k + q]) >= least);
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
  // Whether no road, nor ours, lies over (x, y); under a bridge of ours one does.
  const clear = offWays(0), free = (x, y) => {
    const { n, d } = nearRoad(x, y, 40), p = road[n];
    return clear(x, y) && (!p || d > (deck[n] ? edgeOf(n, (x - p.x) * p.ca - (y - p.y) * p.sa) + 0.3 : p.q.w / 2 + LEAST_WIDE));
  };
  // How far aside its wall stands from the shore at p, out of the way of a road beside it, over the ground that goes down behind it where
  // there is room for that; null under a bridge.
  const asideOf = p => {
    for (const room of [[-0.5, 0, 1, 2, WALL + 0.3], [-0.5, 0, LEAST_WIDE]]) {
      for (let s = 0; s <= ASIDE; s += 0.25) if (room.every(m => free(p.x + p.nx * (m - s), p.y + p.ny * (m - s)))) return s;
    }
    return null;
  };
  // How wide its paving is, 0 where there is no quay: up to another road close behind it, no strip of grass between the two, and no
  // further than one that lies higher or lower.
  const wideOf = p => {
    if (![-0.5, 0, LEAST_WIDE].every(m => free(p.x + p.nx * m, p.y + p.ny * m))) return 0;
    for (let m = LEAST_WIDE; m < WIDE + 1.6; m += 0.25) {
      const x = p.x + p.nx * m, y = p.y + p.ny * m;
      if (!clear(x, y)) return Math.abs((lineBy(x, y, Infinity)?.[1] ?? G.at(x, y)) - p.top) < LEVEL ? m + 0.1 : Math.min(WIDE, Math.max(LEAST_WIDE, m - 0.3));
    }
    return WIDE;
  };
  const roadBy = p => {
    for (let m = LEAST_WIDE; m < WIDE + 1.6; m += 0.5) { const x = p.x + p.nx * m, y = p.y + p.ny * m; if (!clear(x, y)) return lineBy(x, y, Infinity)?.[1] ?? G.at(x, y); }
    return null;
  };
  const between = (p, q, t) => Object.fromEntries(['x', 'y', 'nx', 'ny', 'level', 'top'].map(k => [k, p[k] + (q[k] - p[k]) * t]));
  const lines = [], follow = a => { const out = [a]; for (let b; (b = next.get(a)?.pop()) !== undefined; a = b) out.push(b); return out; };
  for (const a of [...[...next.keys()].filter(k => !heads.has(k)), ...next.keys()]) while (next.get(a)?.length) lines.push(follow(a));
  for (const line of lines) {
    const raw = line.map(k => [cls.x0 + (k % (w + 1)) * cls.cell, cls.y1 - Math.floor(k / (w + 1)) * cls.cell]), n = raw.length, last = n - 1;
    if (last * cls.cell < LEAST) continue;
    const mean = its => its.reduce((t, v) => t + v, 0) / (its.length || 1);
    const even = raw.map((_, i) => { const r = Math.min(EVEN, i, last - i), its = raw.slice(i - r, i + r + 1); return [0, 1].map(e => mean(its.map(p => p[e]))); });
    // Straight from corner to corner of it.
    for (const todo = [[0, last]]; todo.length;) {
      const [a, b] = todo.pop(), [[x0, y0], [x1, y1]] = [even[a], even[b]], l = Math.hypot(x1 - x0, y1 - y0);
      let far = BEND, k = 0;
      for (let i = a + 1; i < b; i++) {
        const [x, y] = [even[i][0] - x0, even[i][1] - y0], off = l > 1 ? Math.abs(x * (y1 - y0) - y * (x1 - x0)) / l : Math.hypot(x, y);
        if (off > far) [far, k] = [off, i];
      }
      if (k) todo.push([a, k], [k, b]);
      else for (let i = a + 1; i < b; i++) even[i] = [x0, y0].map((v, e) => v + (([x1, y1][e] - v) * (i - a)) / (b - a));
    }
    const at = even.map(([x, y], i) => {
      const [a, b] = [even[Math.max(0, i - 1)], even[Math.min(last, i + 1)]], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (b[1] - a[1]) / l, ny = -(b[0] - a[0]) / l;
      const high = Math.max(...[4, 7, 10].map(m => G.at(x + nx * m, y + ny * m))), level = levelBy(x - nx * 4, y - ny * 4) ?? levelBy(x, y);
      // Of a narrow one, but by a bridge, only where the land beside it is paved: among gardens that has a bank.
      const of = cls.nearest(x + nx * 5, y + ny * 5), built = of === PAVED || of === TOWN, [u, v] = [x - nx * 3, y - ny * 3];
      const up = high - level, town = level !== null && up > LOWER && up < HIGH && isLarge(x - nx * 6, y - ny * 6, built ? BASIN : LARGE)
        && (of === PAVED || ((wide(Math.floor((u - cls.x0) / cls.cell), Math.floor((cls.y1 - v) / cls.cell)) || bridged(u, v)) && (built || settled(x + nx * 9, y + ny * 9))));
      return { x: x - nx * OUT, y: y - ny * OUT, nx, ny, level, high, town, wide: WIDE };
    });
    // A gap of some metres, a slipway, a lawn or such a mouth, is none.
    at.forEach((p, i) => { p.on = p.level !== null && [-2, -1, 0, 1, 2].filter(k => at[i + k]?.town).length > 1; });
    for (let a = 0; a < n; a++) if (at[a].on) {
      let b = a;
      while (at[b + 1]?.on) b++;
      const run = at.slice(a, b + 1);
      if ((b - a) * cls.cell * 0.8 >= LEAST) {
        const aside = run.map(asideOf), out = run.map((_, i) => Math.max(0, ...[-1, 0, 1].map(k => aside[i + k] ?? 0)));
        run.forEach((p, i) => { const s = mean([-1, 0, 1].map(k => out[i + k] ?? out[i])); p.x -= p.nx * s; p.y -= p.ny * s; });
        // As high as the road along it, or the land behind it.
        run.forEach(p => { p.high = roadBy(p) ?? (p.town ? p.high : NaN); });
        run.forEach((p, i) => {
          const { n, d } = nearRoad(p.x, p.y, 40), ours = n < 0 ? Infinity : road[n].z + UP * Math.max(0, d - road[n].q.w / 2 - WIDE - MORE);
          p.top = Math.max(p.level + Math.min(LOW, Math.max(LOW / 3, ours - p.level)), mean(run.slice(Math.max(0, i - 3), i + 4).map(q => q.high).filter(z => z === z)));
        });
        run.forEach(p => { p.wide = wideOf(p); });
        // As far as the side of a bridge; and no stump of one is left between two places without.
        const upTo = (p, q) => {
          if (!q) return [];
          let [t, off] = [0, 1];
          while (off - t > 0.03) { const m = (t + off) / 2; if (wideOf(between(p, q, m))) t = m; else off = m; }
          const end = between(p, q, t);
          return t ? [{ ...end, wide: wideOf(end) }] : [];
        };
        for (let i = 0, j; i < run.length; i = j + 1) {
          let l = 0; // along it: one all round a water ends where it begins
          for (j = i; run[i].wide && run[j + 1]?.wide; j++) l += Math.hypot(run[j + 1].x - run[j].x, run[j + 1].y - run[j].y);
          if (l < LEAST / 2) continue;
          W.quays.push([...upTo(run[i], run[i - 1]), ...run.slice(i, j + 1), ...upTo(run[j], run[j + 1])]);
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
    const [p, q] = [run[i - 1], run[i]], by = new Set([p, q].flatMap(v => [-6, 0, 9, 18].map(o => square(v.x + v.nx * o, v.y + v.ny * o))));
    for (const at of by) (file.get(at) || file.set(at, []).get(at)).push([p, q, i === 1, i === run.length - 1]);
  }
  // By (x, y) near one: [how far from its wall, + to the land, its top, its water, how wide its paving is there], or null. The road's sides
  // end before that (sides.js), and the ground goes down under it (small.js).
  W.quayAt = (x, y) => {
    let best = null, least = 100;
    for (const [p, q, first, end] of file.get(square(x, y)) || []) {
      const dx = q.x - p.x, dy = q.y - p.y, by = ((x - p.x) * dx + (y - p.y) * dy) / (dx * dx + dy * dy || 1), u = Math.min(1, Math.max(0, by));
      if ((first && by < -0.05) || (end && by > 1.05)) continue;
      // In the corner between two of its pieces as far as from that.
      const ax = x - p.x - u * dx, ay = y - p.y - u * dy, on = ax * (p.nx + (q.nx - p.nx) * u) + ay * (p.ny + (q.ny - p.ny) * u);
      const off = by === u || (first && by < 0) || (end && by > 1) ? on : Math.sign(on) * Math.hypot(ax, ay);
      if (off > -FRONT && Math.abs(off) < least) { least = Math.abs(off); best = [off, p.top + (q.top - p.top) * u, p.level, Math.min(p.wide, q.wide)]; }
    }
    return best && best[3] >= LEAST_WIDE ? best : null;
  };
}

// Its wall, its coping and its paving; from here on what stands there stands on them (topAt).
export function drawQuays(W) {
  const { quays, quayed, quayAt, road, nearRoad, beside, near, small, topAt, S, mine, penAt, deck } = W;
  const STONE = hex(S.stone), PALE = STONE.map(v => v * 1.08), SLAB = hex(SLABS);
  const stone = FRONTS.find(f => f.name === 'stone').at;
  const onOurs = (x, y) => {
    const { n, d } = nearRoad(x, y, 40), r = road[n];
    return !!r && !deck[n] && d < r.q.w / 2 + (beside[n][(x - r.x) * r.ca - (y - r.y) * r.sa > 0 ? 1 : 0]?.to || 0);
  };
  for (const run of quays) {
    // Up to our road's own side.
    for (const p of run) {
      const level = Math.abs((road[nearRoad(p.x, p.y, 40).n]?.z ?? Infinity) - p.top) < LEVEL && p.wide === WIDE, most = level ? WIDE + MORE + 1 : p.wide;
      let m = LEAST_WIDE;
      while (m < most && !onOurs(p.x + p.nx * m, p.y + p.ny * m)) m += 0.2;
      if (m < most || !level) p.wide = Math.min(m, most);
    }
    for (let i = 1; i < run.length; i++) {
      const [p, q] = [run[i - 1], run[i]];
      if (Math.min(p.wide, q.wide) < LEAST_WIDE) continue;
      if (!mine((p.x + q.x) / 2, (p.y + q.y) / 2)) continue;
      const m = penAt((p.x + q.x) / 2, (p.y + q.y) / 2, 'near'), at = (v, o, z) => [v.x + v.nx * o, v.y + v.ny * o, z], out = [-(p.nx + q.nx) / 2, -(p.ny + q.ny) / 2, 0];
      const quad = (o0, z0, o1, z1, c, to, of, ao) => m.face([at(p, o0, z0(p)), at(q, o0, z0(q)), at(q, o1, z1(q)), at(p, o1, z1(p))], c, to, of, ao), top = up => v => v.top + up;
      quad(0, v => v.level - 1, 0, top(0), STONE, out, stone, [0.7, 0.7, 1, 1]);
      quad(-0.06, top(-0.12), -0.06, top(0.1), PALE, out, stone);
      quad(-0.06, top(0.1), 0.45, top(0.1), PALE, [...out.slice(0, 2).map(v => v * TOP_LEANS), 1], stone);
      quad(0.45, top(0.1), 0.45, top(0.02), PALE, out.map(v => -v), stone);
      m.face([at(p, 0.45, p.top + 0.02), at(q, 0.45, q.top + 0.02), at(q, q.wide, q.top + 0.02), at(p, p.wide, p.top + 0.02)], SLAB, [0, 0, 1], MAT.slabs);
      // Its back, where what lies there is lower; and an end of it goes back into the land.
      m.face([at(p, p.wide, p.top + 0.02), at(q, q.wide, q.top + 0.02), at(q, q.wide, q.level), at(p, p.wide, p.level)], STONE, out.map(v => -v), stone);
      for (const [v, from, s] of [[p, run[i - 2], -1], [q, run[i + 1], 1]]) if (!from || from.wide < LEAST_WIDE) {
        m.face([at(v, 0, v.level - 1), at(v, v.wide, v.level - 1), at(v, v.wide, v.top + 0.02), at(v, 0, v.top + 0.02)], STONE, [(q.x - p.x) * s, (q.y - p.y) * s, 0], stone);
      }
    }
  }
  if (!quays.length) return;
  W.topAt = (x, y) => { const t = topAt(x, y), q = t === null ? quayAt(x, y) : null; return q && q[0] > 0 && q[0] < q[3] ? q[1] + 0.02 : t; };
  for (let k = 0; k < quayed.length; k++) if (quayed[k] && small.by[k]) small.by[k] |= 2;
}
