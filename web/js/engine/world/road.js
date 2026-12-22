// Our own road in the 3D world (scenery.js): the asphalt, its verges and
// banks, walls and rails, and the lines on it.
import { pattern } from '../lines.js';
import { PATH } from '../looks.js';
import { at, turn } from '../route.js';
import { roadOf, steady, surfaces } from './classes.js';
import { MAT, PAINT_MAT } from './land.js';
import { EX, ROAD_STEP } from './levels.js';
import { placer } from './line.js';
import { hex, smooth, wrap } from './maths.js';
import { LEVEL } from './mesh.js';

// Our road, sampled, and how to find the nearest of it.
export function sampleRoad(W) {
  const { world, route, S } = W;
  // The road every ROAD_STEP m: where, how high, which way, what kind.
  const road = [];
  const place = placer(route, world.lat0, world.lon0);
  // And one at its very end, so a lap's road runs on into its start.
  const ds = [];
  for (let d = 0; d <= route.total + 1e-6; d += ROAD_STEP) ds.push(d);
  if (ds.at(-1) < route.total - 0.05) ds.push(route.total);
  // Its look: the class of the map's road at the nearest point, the surface
  // of its stretch (surfaces), from where that begins.
  const kinds = steady(world.own || []), surface = surfaces(world, route), kindAt = d => surface.find(([a, b]) => d >= a && d < b)?.[2];
  for (const d of ds) {
    const i = Math.min(kinds.length - 1, Math.round(d / route.step)), [k, src] = kinds[i] || ['', i];
    road.push({ d, ...place(Math.min(d, route.total - 1e-6)), k, q: roadOf([k], S, kindAt(d + (src - i) * route.step)) });
  }
  // The way it faces there, up its slope as drawn (EX).
  road.forEach((p, n) => {
    const a = road[Math.max(0, n - 1)], b = road[Math.min(road.length - 1, n + 1)], g = ((b.z - a.z) * EX) / Math.max(1, b.d - a.d);
    p.up = [-g * Math.sin(p.dir), -g * Math.cos(p.dir), 1];
  });
  // The road's samples in buckets of 25 m, to find the nearest quickly.
  const BUCKET = 25;
  const buckets = new Map();
  road.forEach((p, n) => { const key = `${Math.floor(p.x / BUCKET)},${Math.floor(p.y / BUCKET)}`; (buckets.get(key) || buckets.set(key, []).get(key)).push(n); });
  // Each sample of the road within R m of (x, y).
  const around = (x, y, R, fn) => {
    const r = Math.ceil(R / BUCKET), bx = Math.floor(x / BUCKET), by = Math.floor(y / BUCKET);
    for (let i = bx - r; i <= bx + r; i++) for (let j = by - r; j <= by + r; j++) for (const n of buckets.get(`${i},${j}`) || []) fn(road[n], n);
  };
  const nearRoad = (x, y, R) => {
    let best = Infinity, at2 = -1;
    around(x, y, R, (p, n) => { const d = Math.hypot(p.x - x, p.y - y); if (d < best) { best = d; at2 = n; } });
    return { d: best, n: at2 };
  };
  Object.assign(W, { road, place, BUCKET, around, nearRoad });
}

// The lines on our road, and where it runs over itself.
export function planMarks(W) {
  const { world, route, detail, lines, ours, phase, S, C, near, road, around, nearRoad, deck } = W;
  phase('road');
  const verge = hex(S.verge);
  // The lines as its country paints them: down the middle (two, side by
  // side, where it has a double one; a path's as paths have it), along the
  // edges. midOf(q): the line down the middle of a section, or null.
  const marks = ({ c, dash, double }) => ({ c: hex(c), dash, at: double ? [[-0.17, -0.07], [0.07, 0.17]] : [[-0.06, 0.06]] });
  const roadMid = marks(C.mid), pathMid = marks(PATH), edgeLine = hex(C.edge);
  const midOf = q => (q.mid === 'path' ? pathMid : q.mid ? roadMid : null);
  // Where a zebra crosses it (drawn with the things, below), or one of
  // lines: the line down the middle stops 2.5 m either side. zebra[n]: one
  // at sample n.
  const zebra = new Uint8Array(road.length), zebras = [];
  for (const [kind, x, y] of detail > 0 ? world.points || [] : []) {
    const hit = kind === 'crossing' && near.inside(x, y) ? nearRoad(x, y, 30) : { n: -1 }, p = road[hit.n];
    if (p && hit.d <= p.q.w / 2 && p.q.w >= 5 && !deck[hit.n]) { zebra[hit.n] = 1; zebras.push(p.d); }
  }
  const sampleAt = d => Math.min(road.length - 2, Math.max(0, Math.floor(d / ROAD_STEP))); // the one at d, or just before it
  // At the ends of a road that is no loop, whole on it.
  const onIt = d => (route.loop ? d : Math.min(route.total - 1.3, Math.max(1.3, d)));
  const painted = lines.filter(l => ours(l.at)).map(l => ({ ...l, at: onIt(l.at), n: sampleAt(onIt(l.at)) }));
  for (const { at, n } of painted) { zebra[n] = zebra[n + 1] = 1; zebras.push(at, ...(at < 3 && route.loop ? [route.total] : [])); }
  const atZebra = (a, b) => zebras.some(d => a < d + 2.5 && b > d - 2.5);
  // Where the road has been ridden before, more than 40 m back (out and
  // back, or a lap's end on its start): it is there already, drawn once.
  const twice = road.map(A => { let hit = false; around(A.x, A.y, 2, p => { if (!hit && p.d < A.d - 40 && Math.hypot(p.x - A.x, p.y - A.y) < 1) hit = true; }); return hit; });
  // And where it lies on that road, off its middle (a lap that joins it, or
  // leaves it, at an angle): only its surface is drawn, a hand under that
  // road; the lines, the verges and what stands along it are that road's.
  // Else where laps part, the edge lines of both cross over each other.
  const onRoad = road.map((A, n) => {
    let hit = twice[n];
    around(A.x, A.y, 8, p => { if (!hit && p.d < A.d - 40 && Math.hypot(p.x - A.x, p.y - A.y) < p.q.w / 2) hit = true; });
    return hit;
  });
  Object.assign(W, { verge, edgeLine, midOf, zebra, sampleAt, painted, atZebra, twice, onRoad });
}

// Our road: its asphalt, verges, banks, walls and rails.
export function drawRoad(W) {
  const {
    route, ours, C, hill, cls, road, around, wet, deck, edgeOf, G, L, blockAt, meshOf, grow, colour, verge, edgeLine, midOf, zebra, atZebra, twice,
    onRoad, mouth, bare,
  } = W;
  // Its cross-sections: every 2.5 m in a bend, further apart where it runs
  // straight and even, as long as no point between strays more than 3 cm;
  // on either side of a zebra, where it comes onto a road drawn before, and
  // where a junction's mouth begins or ends.
  const keep = [0];
  const same = (p, q) => p.q.w === q.q.w && p.q.colour === q.q.colour && p.q.mat === q.q.mat && p.q.edge === q.q.edge && p.q.mid === q.q.mid;
  const stray = (a, c, p) => {
    const t = (p.d - a.d) / (c.d - a.d), dx = c.x - a.x, dy = c.y - a.y, l = Math.hypot(dx, dy) || 1;
    return Math.max(Math.abs(((p.x - a.x) * dy - (p.y - a.y) * dx) / l), Math.abs(a.z + (c.z - a.z) * t - p.z), Math.abs(wrap(c.dir - p.dir)) * 4);
  };
  for (let a = 0, b = 1; b < road.length - 1; b++) {
    let ok = road[b + 1].d - road[a].d <= 20 && same(road[a], road[b + 1]) && !zebra[b - 1] && !zebra[b] && !zebra[b + 1] && onRoad[b + 1] === onRoad[a]
      && mouth[0][b + 1] === mouth[0][a] && mouth[1][b + 1] === mouth[1][a] && bare[b + 1] === bare[a];
    for (let i = a + 1; ok && i <= b; i++) ok = stray(road[a], road[b + 1], road[i]) < 0.03;
    if (!ok) { keep.push(b); a = b; }
  }
  keep.push(road.length - 1);
  // Water beside the road, 1 m off its verge: a bridge, or a quay.
  const wetBy = (p, e) => wet(cls.nearest(...across(p, e * (p.q.w / 2 + 1.45))));
  const CONCRETE = hex('#bdbab2'), DECK = hex('#a9a7a0'), RAIL = hex('#9aa3a8');
  const railColour = C.rail !== 'wall' && hex(C.rail);
  // The bank under each edge of the road, down to the ground: where the land
  // falls away, and above all in a hairpin, where the ground between the two
  // legs stays under the lower one. From below, a road above is a slope of
  // the land round it, and never its underside: out at 1 down to 1 across
  // till it meets the ground. Where another stretch of the road comes near
  // first, be it the same hairpin's, it ends there, steeper: a wall of stone.
  const STONE = hex('#a8a296');
  const across = (p, off) => [p.x + Math.cos(p.dir) * off, p.y - Math.sin(p.dir) * off];
  // Whether the land falls away on side e (−1, 1) of the road at p: there stands a wall or a rail.
  const falls = (p, e) => L.at(...across(p, e * (p.q.w / 2 + 4))) < p.z - 1.2;
  const otherLeg = (x, y, d) => {
    let hit = null;
    around(x, y, 10, p => { if (!hit && Math.abs(p.d - d) > 8 && Math.hypot(p.x - x, p.y - y) < p.q.w / 2 + 1) hit = p; });
    return hit;
  };
  const banks = new Map();
  const bankOf = (n, e) => {
    const key = n * 2 + (e > 0 ? 1 : 0);
    if (banks.has(key)) return banks.get(key);
    const p = road[n], o0 = edgeOf(n, e);
    // On a bridge, or over water, the edge of a deck, or of a quay: 1.1 m
    // of concrete, straight down.
    if (deck[n] || wetBy(p, e)) {
      const out = { o0, o1: o0 + 0.05, z: p.z - 1.1, drop: 1.1, n: [Math.cos(p.dir) * e, -Math.sin(p.dir) * e, 0], c: CONCRETE };
      banks.set(key, out);
      return out;
    }
    let s = 0.5, z = 0;
    for (; s <= 30; s += 0.5) {
      const [x, y] = across(p, e * (o0 + s)), g = G.at(x, y);
      const leg = otherLeg(x, y, p.d);
      // Beside it, as high (out and back a few metres apart): no bank between.
      if (leg && Math.abs(leg.z - p.z) < 1) { s = 0.5; z = p.z; break; }
      if (leg) { s = Math.max(0.5, s - 0.5); z = G.at(...across(p, e * (o0 + s))); break; }
      z = g;
      if (p.z - s <= g) break;
    }
    s = Math.min(s, 30);
    // A hand into the ground, so no slit shows between the two.
    z = Math.min(z, p.z) - 0.4;
    const [x, y] = across(p, e * (o0 + s)), drop = p.z - z;
    const h = Math.hypot(drop * EX, s), nx = (Math.cos(p.dir) * e * drop * EX) / h, ny = (-Math.sin(p.dir) * e * drop * EX) / h, nz = s / h;
    const c = colour(x, y, z, 2.5, nz, 0);
    const t = smooth(3, 6, drop / s) * smooth(1, 2, drop);
    const out = { o0, o1: o0 + s, z, drop, n: [nx, ny, nz], c: [0, 1, 2].map(i => c[i] + (STONE[i] - c[i]) * t), mat: t > 0.5 ? MAT.rock : c[3] };
    banks.set(key, out);
    return out;
  };
  for (let n = 0; n + 1 < keep.length; n++) {
    const A = road[keep[n]], B = road[keep[n + 1]];
    if ((twice[keep[n]] && twice[keep[n + 1]]) || !ours(A.d)) continue;
    const b = blockAt((A.x + B.x) / 2, (A.y + B.y) / 2), under = onRoad[keep[n]] && onRoad[keep[n + 1]];
    const m = meshOf(b, 'road'), mk = meshOf(b, 'mark'), dz = under ? -0.05 : 0;
    const side = (p, off, up = dz) => [p.x + Math.cos(p.dir) * off, p.y - Math.sin(p.dir) * off, p.z + up];
    const strip = (mesh, a0, a1, b0, b1, c, mat = 0) => {
      const pa = side(A, a0), pb = side(A, a1), qb = side(B, b1), qa = side(B, b0);
      const v = [pa, pb, qb, qa].map(([x, y, z], i) => { grow(b, x, y, z); return mesh.v(x, y, z, i < 2 ? A.up : B.up, c, mat); });
      mesh.quad(v[0], v[1], v[2], v[3]);
    };
    const wa = A.q.w / 2, wb = B.q.w / 2;
    if (under) { strip(m, -wa, wa, -wb, wb, hex(B.q.colour), MAT[B.q.mat]); continue; }
    // Where another road leaves ours, a junction's mouth: no verge, bank,
    // edge line or rail on that side; where ours gives way, no lines.
    const open = e => mouth[e > 0 ? 1 : 0][keep[n]] || mouth[e > 0 ? 1 : 0][keep[n + 1]], lines = !bare[keep[n]] && !bare[keep[n + 1]];
    // Its verges: on a deck of the deck's concrete.
    const decked = deck[keep[n]] && deck[keep[n + 1]], [vc, vm] = decked ? [DECK, 0] : [verge, MAT.verge];
    if (!open(-1)) strip(m, -wa - 0.45, -wa, -wb - 0.45, -wb, vc, vm);
    if (!open(1)) strip(m, wa, wa + 0.45, wb, wb + 0.45, vc, vm);
    strip(m, -wa, wa, -wb, wb, hex(B.q.colour), MAT[B.q.mat]);
    // The banks, where there is more than a hand of them to see.
    for (const e of [-1, 1]) {
      const p = bankOf(keep[n], e), q = bankOf(keep[n + 1], e);
      if ((p.drop < 0.7 && q.drop < 0.7) || open(e)) continue;
      const pts = [[...across(A, e * p.o0), A.z], [...across(A, e * p.o1), p.z], [...across(B, e * q.o1), q.z], [...across(B, e * q.o0), B.z]];
      const v = pts.map(([x, y, z], i) => { const k = i < 2 ? p : q; grow(b, x, y, z); return m.v(x, y, z, k.n, k.c, k.mat); });
      m.quad(v[0], v[1], v[2], v[3]);
    }
    if (B.q.edge && lines && !open(-1)) strip(mk, -wa + 0.18, -wa + 0.3, -wb + 0.18, -wb + 0.3, edgeLine, PAINT_MAT);
    if (B.q.edge && lines && !open(1)) strip(mk, wa - 0.3, wa - 0.18, wb - 0.3, wb - 0.18, edgeLine, PAINT_MAT);
    // A line down the middle that runs on (the dashes: below).
    const mid = midOf(B.q);
    if (mid && !mid.dash && lines && !atZebra(A.d + 0.01, B.d - 0.01)) for (const [o0, o1] of mid.at) strip(mk, o0, o1, o0, o1, mid.c, PAINT_MAT);
    // Where the ground falls away beside a mountain road with edge lines (a
    // lane over the meadows has none), but not inside a hairpin: a low stone
    // wall, or the country's steel guard rail on posts. A bridge has its
    // parapets in every place (below).
    if (hill && !deck[keep[n]]) {
      const bend = turn(at(route, Math.max(0, A.d - 8)).dir, at(route, Math.min(route.total, A.d + 8)).dir);
      for (const e of [-1, 1]) {
        if (!A.q.edge || (Math.abs(bend) > 25 && Math.sign(bend) === e) || open(e)) continue;
        if (!falls(A, e)) continue;
        const stone = railColour || hex(Math.floor(A.d / 4) % 2 ? '#a9a398' : '#b3ada1');
        const w0 = e * (wa + 0.5), w1 = e * (wa + 0.9), v0 = e * (wb + 0.5), v1 = e * (wb + 0.9);
        const aside = (o, both) => [Math.cos(A.dir) * o, -Math.sin(A.dir) * o, 0, both];
        const face = (o0, o1, p0, p1, z0, z1, n, P = A, Q = B) => {
          const pts = [side(P, o0, z0), side(P, o1, z1), side(Q, p1, z1), side(Q, p0, z0)];
          const v = pts.map(([x, y, z]) => { grow(b, x, y, z); return m.v(x, y, z, n, stone); });
          m.quad(v[0], v[1], v[2], v[3]);
        };
        if (railColour) {
          face(w0, w0, v0, v0, 0.45, 0.75, aside(-e, 1)); // the rail
          // A post every 4 m, across the road, so it shows as one looks along it.
          for (let d = Math.ceil(A.d / 4) * 4; d < B.d; d += 4) {
            const f = (d - A.d) / (B.d - A.d), o = w0 + (v0 - w0) * f;
            const P = { x: A.x + (B.x - A.x) * f, y: A.y + (B.y - A.y) * f, z: A.z + (B.z - A.z) * f, dir: A.dir };
            face(o - 0.05, o - 0.05, o + 0.05, o + 0.05, 0, 0.7, [Math.sin(A.dir), Math.cos(A.dir), 0, 1], P, P);
          }
          continue;
        }
        face(w0, w0, v0, v0, 0, 0.6, aside(-e)); // facing the road
        face(w0, w1, v0, v1, 0.6, 0.6, LEVEL);  // the top
        face(w1, w1, v1, v1, 0.6, -1.5, aside(e)); // facing away, down the slope
      }
    } else {
      // On a bridge, or over water, a parapet of concrete each side, at the
      // deck's outer edge; where the bridge's roadway lies beside ours, the
      // deck between, a hand lower, and a steel rail at our edge.
      for (const e of [-1, 1]) {
        if (!(deck[keep[n]] && deck[keep[n + 1]]) && !(wetBy(A, e) && wetBy(B, e))) continue;
        const ea = edgeOf(keep[n], e), eb = edgeOf(keep[n + 1], e);
        const aside = (o, both) => [Math.cos(A.dir) * o, -Math.sin(A.dir) * o, 0, both];
        const face = (o0, o1, p0, p1, z0, z1, n, col = CONCRETE) => {
          const pts = [side(A, o0, z0), side(A, o1, z1), side(B, p1, z1), side(B, p0, z0)];
          const v = pts.map(([x, y, z]) => { grow(b, x, y, z); return m.v(x, y, z, n, col); });
          m.quad(v[0], v[1], v[2], v[3]);
        };
        const w0 = e * (ea - 0.15), w1 = e * (ea + 0.05), v0 = e * (eb - 0.15), v1 = e * (eb + 0.05);
        face(w0, w0, v0, v0, 0, 1.05, aside(-e));
        face(w0, w1, v0, v1, 1.05, 1.05, LEVEL);
        face(w1, w1, v1, v1, 1.05, -1.1, aside(e));
        if (ea > wa + 1 || eb > wb + 1) {
          face(e * (wa + 0.45), e * (ea - 0.15), e * (wb + 0.45), e * (eb - 0.15), -0.1, -0.1, LEVEL, DECK);
          face(e * (wa + 0.5), e * (wa + 0.5), e * (wb + 0.5), e * (wb + 0.5), -0.1, 0.75, aside(e, 1), RAIL);
          face(e * (wa + 0.5), e * (wa + 0.62), e * (wb + 0.5), e * (wb + 0.62), 0.75, 0.75, LEVEL, RAIL);
        }
      }
    }
  }
  Object.assign(W, { CONCRETE, across, bankOf, falls });
}

// The dashes down the middle, and the lines across.
export function drawLines(W) {
  const { route, ours, road, blockAt, meshOf, grow, midOf, sampleAt, painted, atZebra, onRoad, bare } = W;
  // The dashes down the middle: `on` m of every `every`, as the country (or a path) has them.
  for (let n = 0; n < road.length; n++) {
    const A = road[n], mid = midOf(A.q), [on, every] = mid?.dash || [0, 0];
    if (!on || onRoad[n] || bare[n] || !ours(A.d) || A.d % every >= ROAD_STEP - 1e-6 || n + 1 >= road.length || atZebra(A.d, A.d + on)) continue;
    // Its end, between the samples it falls between.
    const k = Math.min(road.length - 2, n + Math.floor(on / ROAD_STEP)), B = road[k], C2 = road[k + 1], f = Math.min(1, (on - (B.d - A.d)) / ROAD_STEP);
    const E = { ...B, x: B.x + (C2.x - B.x) * f, y: B.y + (C2.y - B.y) * f, z: B.z + (C2.z - B.z) * f };
    const b = blockAt((A.x + E.x) / 2, (A.y + E.y) / 2);
    const mk = meshOf(b, 'mark');
    for (const [o0, o1] of mid.at) {
      const v = [[A, o0], [E, o0], [E, o1], [A, o1]].map(([p, o]) => {
        const x = p.x + Math.cos(p.dir) * o, y = p.y - Math.sin(p.dir) * o; grow(b, x, y, p.z);
        return mk.v(x, y, p.z, p.up, mid.c, PAINT_MAT);
      });
      mk.quad(v[0], v[1], v[2], v[3]);
    }
  }

  // The lines across it, at its slope: each corner between the samples it
  // falls between (of a loop, round over its start).
  const roadAt = d => {
    const x = route.loop ? ((d % route.total) + route.total) % route.total : d;
    const n = sampleAt(x), A = road[n], B = road[n + 1], f = (x - A.d) / (B.d - A.d);
    return { x: A.x + (B.x - A.x) * f, y: A.y + (B.y - A.y) * f, z: A.z + (B.z - A.z) * f, dir: A.dir + wrap(B.dir - A.dir) * f };
  };
  for (const l of painted) {
    const b = blockAt(road[l.n].x, road[l.n].y), mk = meshOf(b, 'mark');
    for (const [o0, o1, f0, f1, c] of pattern(l, road[l.n].q.w / 2)) {
      const A = roadAt(l.at + f0), E = roadAt(l.at + f1), col = hex(c);
      const v = [[A, o0], [A, o1], [E, o1], [E, o0]].map(([p, o]) => {
        const x = p.x + Math.cos(p.dir) * o, y = p.y - Math.sin(p.dir) * o, z = p.z + 0.01; grow(b, x, y, z);
        return mk.v(x, y, z, road[l.n].up, col, PAINT_MAT);
      });
      mk.quad(v[0], v[1], v[2], v[3]);
    }
  }
}
