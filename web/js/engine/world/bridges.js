// Our bridges in the 3D world (scenery.js): their decks, piers, cables and arches.
import { bridgeAt } from '../landmarks.js';
import { colourOf, made } from '../things.js';
import { sideOf } from './classes.js';
import { WATER } from './land.js';
import { EX, JOIN, M, OVER_SELF, ROAD_STEP } from './levels.js';
import { hex, spot } from './maths.js';

// Where our road is a bridge, and how wide its deck is.
export function findDecks(W) {
  const { S, cls, road, around, nearRoad, wet, F } = W;
  // Bridges: where the road runs 3 m or more over the land, or over water,
  // for 20 m or more, and over water somewhere on the way. There the land
  // is not filled up to the road (else a bridge is a dike): it stays, under
  // a deck on piers.
  const deck = new Uint8Array(road.length);
  const over = p => p.z - F.at(p.x, p.y) >= 3 || wet(cls.nearest(p.x, p.y));
  for (let a = 0; a < road.length;) {
    if (!over(road[a])) { a++; continue; }
    let b = a, water = false;
    for (; b < road.length && over(road[b]); b++) water ||= wet(cls.nearest(road[b].x, road[b].y));
    if (water && road[b - 1].d - road[a].d >= 20) deck.fill(1, a, b);
    a = b;
  }
  // And where it passes over itself (Sa Calobra's knot): 2, from where its middle is over that road up to 2 m beyond it.
  const above = (p, within) => {
    let hit = false;
    around(p.x, p.y, 8, q => { hit ||= p.z - q.z > OVER_SELF && Math.hypot(q.x - p.x, q.y - p.y) < within(q); });
    return hit;
  };
  for (const [n, p] of road.entries()) if (!deck[n] && above(p, () => 1.5)) {
    const on = k => road[k] && !deck[k] && above(road[k], q => q.q.w / 2 + 2);
    let lo = n, hi = n;
    while (on(lo - 1)) lo--;
    while (on(hi + 1)) hi++;
    deck.fill(2, lo, hi + 1);
  }

  // Between two bridges of the map's its roads by our deck are on that too: the abutment the map has there is in no height map.
  const ends = new Set((W.world.roads || []).flatMap(([, , pts, bridge]) => (bridge === 1 ? [spot(pts[0]), spot(pts.at(-1))] : [])));
  const joins = p => { const hit = nearRoad(...p, 30); return ends.has(spot(p)) && hit.n >= 0 && deck[hit.n] === 1; };
  const roads = W.world.roads?.map(r => (r[3] !== 1 && joins(r[2][0]) && joins(r[2].at(-1)) ? [r[0], r[1], r[2], 1] : r));
  const world = (W.world = { ...W.world, roads });
  // A bridge's other roads beside ours (the cars on the Waalbrug, a path on
  // its far side): how far they reach to the left [0] and right [1] of our
  // middle, so its deck is one, as wide as all of them.
  // Only those that join on (JOIN; a main road is often a lane or two
  // wider than the map's width); a bridge of its own beside ours, over the
  // water between, stays apart.
  const beside = [new Float32Array(road.length), new Float32Array(road.length)];
  const lanes = [new Map(), new Map()];
  for (const [k, surf, pts, bridge] of world.roads || []) {
    if (bridge !== 1) continue;
    const hw = sideOf([k, surf], S).w / 2;
    for (let i = 0; i + 1 < pts.length; i++) {
      const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], l = Math.hypot(x1 - x0, y1 - y0), dir = Math.atan2(x1 - x0, y1 - y0);
      if (l < 0.5) continue; // the map can have two points in one place
      for (let t = 0; t <= l; t += 2) {
        const x = x0 + ((x1 - x0) * t) / l, y = y0 + ((y1 - y0) * t) / l, hit = nearRoad(x, y, 30);
        if (hit.n < 0 || !deck[hit.n] || Math.abs(Math.cos(dir - road[hit.n].dir)) < 0.9) continue;
        const p = road[hit.n], o = (x - p.x) * Math.cos(p.dir) - (y - p.y) * Math.sin(p.dir);
        if (Math.abs(o) < p.q.w / 2 + hw * 0.5) continue;
        const m = lanes[o > 0 ? 1 : 0];
        (m.get(hit.n) || m.set(hit.n, []).get(hit.n)).push([Math.abs(o) - hw, Math.abs(o) + hw]);
      }
    }
  }
  lanes.forEach((m, e) => {
    for (const [n, list] of m) {
      let edge = road[n].q.w / 2;
      for (const [inner, outer] of list.sort((a, b) => a[0] - b[0])) if (inner <= edge + JOIN) edge = Math.max(edge, outer);
      if (edge > road[n].q.w / 2) beside[e][n] = edge;
    }
  });
  for (const r of beside) {
    const was = r.slice();
    for (let n = 0; n < road.length; n++) {
      let m = 0;
      if (deck[n]) for (let k = Math.max(0, n - 4); k <= Math.min(road.length - 1, n + 4); k++) if (deck[k]) m = Math.max(m, was[k]);
      r[n] = m;
    }
  }
  // The outer edge of the deck, or of the road, each side (e: -1 left, 1 right).
  const edgeOf = (n, e) => { const r = beside[e > 0 ? 1 : 0][n]; return r > road[n].q.w / 2 + 1 ? r + 0.3 : road[n].q.w / 2 + 0.45; };
  // The bridge one knows it by here (landmarks.js), or null; and the railing at the edge of its deck at sample n: [how, colour], of steel
  // where the map's land is flat; null: a parapet of concrete.
  const known = (x, y) => bridgeAt(world.lat0 + y / M, world.lon0 + x / W.kx), rail = new Map();
  const railing = n => {
    const k = n >> 6;
    if (!rail.has(k)) rail.set(k, known(road[n].x, road[n].y)?.rail || (S.hill ? null : ['tubes', '#9aa3a8']));
    return rail.get(k);
  };
  Object.assign(W, { deck, edgeOf, known, railing });
}

// What carries our bridges: cables, piers, arches.
export function drawBridges(W) {
  const { world, ours, S, cls, road, place, around, nearRoad, deck, edgeOf, G, blockAt, meshOf, grow, penAt, fitAt, twice, mouth, CONCRETE, buildings, known, railing, overs,
    wet } = W;
  // A suspension bridge: where our deck runs through two or more of the
  // map's buildings in parts (its towers) that stand TOWER m or more over it,
  // a cable each side of the deck over their tops, in their colour: between
  // two towers down to 2 m over the deck in the middle, beyond the outer ones
  // down to LOW m over it a quarter of the main span off, or at the deck's
  // end, sagging a SAG-th of that; and hangers every 15 m down to the deck.
  // Where it hangs (hung) there are no piers.
  const STEEL = hex('#8e9ca4'), TOWER = 20, LOW = 1.5, SAG = 40;
  const hung = new Uint8Array(road.length), towers = [], hangs = [];
  for (const all of buildings) {
    const x0 = Math.min(...all.map(q => q.box[0])), y0 = Math.min(...all.map(q => q.box[1])), x1 = Math.max(...all.map(q => q.box[2])), y1 = Math.max(...all.map(q => q.box[3]));
    let n0 = -1, best = Infinity;
    around((x0 + x1) / 2, (y0 + y1) / 2, Math.hypot(x1 - x0, y1 - y0) / 2, (p, n) => {
      const dd = Math.hypot(p.x - (x0 + x1) / 2, p.y - (y0 + y1) / 2);
      if (deck[n] && !twice[n] && p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1 && dd < best) { best = dd; n0 = n; }
    });
    if (n0 < 0) continue;
    const top = Math.min(...all.flatMap(q => q.ring.map(([x, y]) => G.at(x, y)))) + Math.max(...all.map(q => q.top));
    if (top - road[n0].z >= TOWER) towers.push({ n: n0, top, c: all.map(q => colourOf(q.map.fc)).find(Boolean) || STEEL });
  }
  towers.sort((a, b) => a.n - b.n);
  const deckFrom = n => { while (n > 0 && deck[n - 1]) n--; return n; }, deckTo = n => { while (n + 1 < road.length && deck[n + 1]) n++; return n; };
  for (let i = 0, j = 0; i < towers.length; i = j + 1) {
    for (j = i; j + 1 < towers.length && deckFrom(towers[j + 1].n) === deckFrom(towers[i].n);) j++;
    if (j > i) hangs.push(towers.slice(i, j + 1));
  }
  for (const group of hangs) {
    const first = group[0], last = group.at(-1), side = Math.round((group[1].n - first.n) / 4);
    const a = Math.max(deckFrom(first.n), first.n - side), b = Math.min(deckTo(first.n), last.n + side);
    // Each stretch of cable: from n0 at z0 to n1 at z1, sagging s in the middle.
    const runs = [[a, road[a].z + LOW, first.n, first.top, ((first.n - a) * ROAD_STEP) / SAG]];
    for (let k = 0; k + 1 < group.length; k++) {
      const A = group[k], B = group[k + 1];
      runs.push([A.n, A.top, B.n, B.top, (A.top + B.top) / 2 - road[(A.n + B.n) >> 1].z - 2]);
    }
    runs.push([last.n, last.top, b, road[b].z + LOW, ((b - last.n) * ROAD_STEP) / SAG]);
    hung.fill(1, a, b + 1);
    hang(first.c, runs);
  }
  // Where a bridge spans water (not the sea) for 250 m or more, an arch
  // over the middle of it (below), at most 290 m long, with no piers under.
  const spans = [];
  const river = n => deck[n] && !hung[n] && cls.nearest(road[n].x, road[n].y) === WATER;
  for (let a = 0; a < road.length;) {
    if (!river(a)) { a++; continue; }
    let b = a + 1;
    for (let gap = 0; b < road.length && gap * ROAD_STEP <= 10; b++) gap = river(b) ? 0 : gap + 1;
    while (!river(b - 1)) b--;
    const run = road[b - 1].d - road[a].d, L = Math.min(run - 40, 290);
    if (run >= 250 && !twice[a]) spans.push([road[a].d + (run - L) / 2, L]);
    a = b;
  }
  // The piers of a bridge, every 40 m: a wall of concrete across under the
  // deck, down into the land or the water.
  let piers = 0;
  for (let n = 0, last = -Infinity; n < road.length; n++) {
    const p = road[n];
    if (deck[n] !== 1 || hung[n] || twice[n] || p.d - last < 40 || spans.some(([d0, L]) => p.d > d0 - 5 && p.d < d0 + L + 5)) continue;
    const z1 = p.z - 1.1, z0 = G.at(p.x, p.y) - 0.5;
    if (z1 - z0 < 2) continue;
    last = p.d;
    piers++;
    if (!ours(p.d)) continue;
    const b = blockAt(p.x, p.y), m = meshOf(b, 'road');
    const ux = Math.sin(p.dir), uy = Math.cos(p.dir), rx = Math.cos(p.dir), ry = -Math.sin(p.dir), a = 0.7, wl = edgeOf(n, -1) - 0.65, wr = edgeOf(n, 1) - 0.65;
    const c = [[-a, -wl], [a, -wl], [a, wr], [-a, wr]].map(([u, v]) => [p.x + ux * u + rx * v, p.y + uy * u + ry * v]);
    for (let i = 0; i < 4; i++) {
      const [x0, y0] = c[i], [x1, y1] = c[(i + 1) % 4], len = Math.hypot(x1 - x0, y1 - y0);
      const out = [(y1 - y0) / len, -(x1 - x0) / len, 0];
      const v = [[x0, y0, z0], [x1, y1, z0], [x1, y1, z1], [x0, y0, z1]].map(([x, y, z]) => {
        grow(b, x, y, z);
        return m.v(x, y, z, out, CONCRETE);
      });
      m.quad(v[0], v[1], v[2], v[3]);
    }
  }
  // The arch over a river: of steel, a sixth as high as it is long; its
  // ribs beside our road and beyond the roadway of the bridge, or each side
  // of ours if it has none, with hangers down to the deck and braces
  // between the ribs overhead.
  for (const [d0, L] of spans) if (ours(d0)) {
    const at = place(d0 + L / 2);
    arch(d0, L, known(at.x, at.y) || {});
  }
  railings();
  knots();
  for (const { run, wide } of overs.values()) {
    const over = run.length && known(run[0][0], run[0][1])?.over;
    if (over && W.mine(run[0][0], run[0][1])) hangOver(run.filter(([x, y]) => W.near.inside(x, y)), wide / 2 + 0.7, hex(over));
  }
  const bridges = {
    decks: deck.reduce((t, v, n) => t + (v && !deck[n - 1] ? 1 : 0), 0), piers, arches: spans.length, hung: hangs.length,
    // Metres of deck with another road beside ours, on the same deck.
    shared: Math.round(road.reduce((t, p, n) => t + (deck[n] && (edgeOf(n, -1) > p.q.w / 2 + 1 || edgeOf(n, 1) > p.q.w / 2 + 1) ? ROAD_STEP : 0), 0)),
  };
  // The cables of a suspension bridge, in colour c, each side 0.6 m beyond
  // the deck's edge, evened out over 25 m either way, less near its ends (not
  // round a tower's legs), a tube 0.8 m across from one point to the next,
  // 5 m on, from a block of concrete at each end; the hangers every 15 m,
  // from the parapet's top up to the cable, where that is 2 m or more.
  function hang(c, runs) {
    const step = Math.round(5 / ROAD_STEP), every = Math.round(15 / ROAD_STEP), even = Math.round(25 / ROAD_STEP), r = 0.4;
    const a = runs[0][0], b = runs.at(-1)[2];
    const line = [-1, 1].map(e => {
      const raw = [];
      for (let n = a; n <= b; n++) { const p = road[n], o = e * (edgeOf(n, e) + 0.6); raw.push([p.x + Math.cos(p.dir) * o, p.y - Math.sin(p.dir) * o]); }
      return raw.map((_, i) => {
        const k = Math.min(even, i, raw.length - 1 - i), w = raw.slice(i - k, i + k + 1);
        return [w.reduce((t, q) => t + q[0], 0) / w.length, w.reduce((t, q) => t + q[1], 0) / w.length];
      });
    });
    const at3 = (n, e, z) => [...line[e > 0 ? 1 : 0][n - a], z];
    const quad = (pts, ...n) => {
      const b2 = blockAt((pts[0][0] + pts[2][0]) / 2, (pts[0][1] + pts[2][1]) / 2), m = meshOf(b2, 'road');
      const v = pts.map(([x, y, z]) => { grow(b2, x, y, z); return m.v(x, y, z, n, c); });
      m.quad(v[0], v[1], v[2], v[3]);
    };
    // Of eight sides, each corner facing its own way, so it shades round, also close by.
    const tube = (A, B, dir) => {
      const sx = Math.cos(dir), sy = -Math.sin(dir), b2 = blockAt((A[0] + B[0]) / 2, (A[1] + B[1]) / 2), m = meshOf(b2, 'road');
      const ring = Q => Array.from({ length: 8 }, (_, k) => {
        const u = Math.cos((k * Math.PI) / 4), w = Math.sin((k * Math.PI) / 4);
        const x = Q[0] + sx * u * r, y = Q[1] + sy * u * r, z = Q[2] + w * r;
        grow(b2, x, y, z);
        return m.v(x, y, z, [sx * u, sy * u, w], c);
      });
      const ra = ring(A), rb = ring(B);
      for (let k = 0; k < 8; k++) m.quad(ra[k], ra[(k + 1) % 8], rb[(k + 1) % 8], rb[k]);
    };
    for (const n of [a, b]) for (const e of [-1, 1]) {
      if (!ours(road[n].d)) continue;
      const [x, y] = at3(n, e, 0), p = road[n];
      penAt(x, y, 'road').box(x, y, p.z - 1.1, 5, 2.4, LOW + 2.6, Math.atan2(Math.cos(p.dir), Math.sin(p.dir)), CONCRETE);
    }
    for (const [n0, z0, n1, z1, sag] of runs) {
      const zAt = n => { const t = (n - n0) / Math.max(1, n1 - n0); return Math.max(road[n].z + LOW, z0 + (z1 - z0) * t - 4 * sag * t * (1 - t)); };
      for (const e of [-1, 1]) {
        for (let n = n0; n < n1; n += step) {
          const m = Math.min(n1, n + step);
          if (!ours(road[n].d)) continue;
          tube(at3(n, e, zAt(n)), at3(m, e, zAt(m)), road[n].dir);
        }
        // A hanger: two strips across each other, seen from every side.
        for (let n = n0 + every; n < n1; n += every) {
          const z = zAt(n) - r, base = road[n].z + 1.05, dir = road[n].dir;
          if (!ours(road[n].d) || z - base < 2) continue;
          const [x, y] = at3(n, e, 0);
          for (const [ux, uy, nx, ny] of [[Math.sin(dir), Math.cos(dir), Math.cos(dir) * e, -Math.sin(dir) * e], [Math.cos(dir), -Math.sin(dir), Math.sin(dir), Math.cos(dir)]]) {
            const w = 0.08;
            quad([[x - ux * w, y - uy * w, base], [x + ux * w, y + uy * w, base], [x + ux * w, y + uy * w, z], [x - ux * w, y - uy * w, z]], nx, ny, 0, 1);
          }
        }
      }
    }
  }
  // The railing along our decks, on their kerb: in pieces of 5 m tubes on posts, or bars one sees through.
  function railings() {
    for (let n = 0; n + 2 < road.length; n += 2) {
      if (deck[n] !== 1 || !deck[n + 2] || twice[n] || !ours(road[n].d) || !railing(n)) continue;
      const [how, colour] = railing(n), c = hex(colour), [A, B] = [road[n], road[n + 2]];
      for (const e of [-1, 1]) {
        if (mouth[e > 0 ? 1 : 0][n] || mouth[e > 0 ? 1 : 0][n + 2]) continue;
        const [a, b] = [[A, n], [B, n + 2]].map(([p, m]) => { const o = e * (edgeOf(m, e) - 0.05); return [p.x + Math.cos(p.dir) * o, p.y - Math.sin(p.dir) * o, p.z]; });
        const F = fitAt(a[0], a[1]), up = ([x, y, z], h) => [x, y, z + h / EX], mid = [0, 1, 2].map(i => (a[i] + b[i]) / 2), l = Math.hypot(b[0] - a[0], b[1] - a[1]);
        F.pipe(up(a, 1.12), up(b, 1.12), 0.05, c, { small: false });
        if (how === 'tubes') for (const h of [0.52, 0.82]) F.pipe(up(a, h), up(b, h), 0.032, c);
        else F.box(...up(mid, 0.24), l, 0.04, 0.84, Math.atan2(b[1] - a[1], b[0] - a[0]), c, c, { of: 'rails', small: false });
        F.box(...up(a, 0.2), 0.09, 0.09, 0.92, Math.atan2(b[1] - a[1], b[0] - a[0]), c, c, { small: false });
      }
    }
  }

  // Where our road goes over itself (a knot, as at Cals Reis on Mallorca): an arch of rubble over the lower road, as thick as the upper one is wide.
  function knots() {
    const cells = new Map(), HIGH = 4.5, done = [];
    road.forEach((p, n) => {
      const cx = Math.floor(p.x / 4), cy = Math.floor(p.y / 4), key = `${cx},${cy}`;
      for (let i = cx - 1; i <= cx + 1; i++) for (let j = cy - 1; j <= cy + 1; j++) for (const m of cells.get(`${i},${j}`) || []) {
        const q = road[m], [lo, hi] = q.z < p.z ? [q, p] : [p, q];
        if (n - m < 20 || hi.z - lo.z < HIGH || Math.hypot(p.x - q.x, p.y - q.y) > 1.8 || Math.abs(Math.sin(p.dir - q.dir)) < 0.6
          || done.some(d => Math.hypot(d.x - p.x, d.y - p.y) < 30)) continue;
        done.push(lo);
        if (ours(lo.d)) masonry(lo, hi);
      }
      (cells.get(key) || cells.set(key, []).get(key)).push(n);
    });
  }
  function masonry(lo, hi) {
    const ux = Math.sin(hi.dir), uy = Math.cos(hi.dir), P = penAt(lo.x, lo.y, 'road', lo.z), at = (u, v, h) => [lo.x + ux * u - uy * v, lo.y + uy * u + ux * v, lo.z + h];
    const a = (lo.q.w / 2 + 0.9) / Math.abs(Math.sin(hi.dir - lo.dir)), H = (hi.z - lo.z) * EX - 0.3, crown = Math.min(H - 1.1, a + 5), foot = Math.max(1.5, crown - a),
      T = hi.q.w / 2 + 0.8;
    const E = a + 8, N = 14, of = made('stone'), c = hex(S.stone), pale = c.map(v => v * 1.14),
      arc = k => { const t = (k / N) * Math.PI; return [-a * Math.cos(t), foot + (crown - foot) * Math.sin(t)]; };
    for (const s of [-1, 1]) {
      const face = (pts, col, out = 0) => { const q = pts.map(([u, h]) => at(u, s * (T + out), h)); P.flat(s > 0 ? q.reverse() : q, col, of); };
      face([[-E, -2], [-a, -2], [-a, H], [-E, H]], c);
      face([[a, -2], [E, -2], [E, H], [a, H]], c);
      for (let k = 0; k < N; k++) {
        const [p, q] = [arc(k), arc(k + 1)], r = 0.75, over = ([u, h]) => { const l = Math.hypot(u / a, (h - foot) / (crown - foot)) || 1;
          return [u * (1 + r / a / l), h + (r * (h - foot)) / (crown - foot) / l]; };
        face([p, q, [q[0], H], [p[0], H]], c);
        // The stones of the arch, a hand proud.
        face([p, q, over(q), over(p)], k % 2 ? pale : pale.map(v => v * 0.93), 0.09);
      }
      // Pilasters beside it, and the parapet on it.
      for (const u of [-a - 1.1, a + 1.1]) P.box(...at(u, s * T, -2), 0.9, 0.5, H + 2.9, Math.atan2(uy, ux), pale, pale, of);
      P.box(...at(0, s * (T - 0.12), H - 0.2), 2 * E, 0.42, 1.25, Math.atan2(uy, ux), c, pale, of);
      P.flat(s > 0 ? [at(E, -T, -2), at(E, T, -2), at(E, T, H), at(E, -T, H)] : [at(-E, T, -2), at(-E, -T, -2), at(-E, -T, H), at(-E, T, H)], c, of);
      P.flat(s > 0 ? [at(a, T, -2), at(a, -T, -2), at(a, -T, foot), at(a, T, foot)] : [at(-a, -T, -2), at(-a, T, -2), at(-a, T, foot), at(-a, -T, foot)], c.map(v => v * 0.85),
        of, 0.7);
    }
    for (let k = 0; k < N; k++) { const [p, q] = [arc(k), arc(k + 1)]; P.flat([at(p[0], T, p[1]), at(q[0], T, q[1]), at(q[0], -T, q[1]), at(p[0], -T, p[1])].reverse(),
      c.map(v => v * 0.8), of, 0.6); }
    P.flat([at(-E, -T, H), at(E, -T, H), at(E, T, H), at(-E, T, H)], c, of);
  }

  // One of the map's bridges over ours, hung from two cables over two gates, each at the bank it goes over the water from; deck half `half` m wide.
  function hangOver(run, half, c) {
    const len = run.at(-1)[3] - run[0][3], over = run.map(([x, y]) => wet(cls.nearest(x, y))), first = over.indexOf(true), last = over.lastIndexOf(true);
    if (len < 80 || last - first < 20) return;
    const gates = [Math.max(1, first - 2), Math.min(run.length - 2, last + 2)], span = run[gates[1]][3] - run[gates[0]][3], H = span / 9 + 1.5;
    const at = (i, e, up) => {
      const [p, q] = [run[Math.max(0, i - 1)], run[Math.min(run.length - 1, i + 1)]], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      return [run[i][0] - ((q[1] - p[1]) / l) * e * half, run[i][1] + ((q[0] - p[0]) / l) * e * half, run[i][2] + up / EX];
    };
    // How high the cable hangs over the deck at point i: from gate to gate, and down to its ends.
    const high = i => {
      const s = run[i][3], [g0, g1] = gates.map(g => run[g][3]), t = (s - g0) / (g1 - g0);
      return t < 0 ? 1 + (H - 1) * Math.max(0, 1 - (g0 - s) / (span * 0.35)) : t > 1 ? 1 + (H - 1) * Math.max(0, 1 - (s - g1) / (span * 0.35)) : 1.5 + (H - 1.5) * (2 * t - 1) ** 2;
    };
    const pen = ([x, y]) => penAt(x, y, 'road');
    for (const e of [-1, 1]) {
      for (let i = 0; i + 2 < run.length; i += 2) {
        const h = high(i), k = high(i + 2);
        if (h > 1.05 || k > 1.05) pen(run[i]).beam(at(i, e, h), at(i + 2, e, k), 0.16, c);
        if (h > 2 && i % 6 === 0) pen(run[i]).beam(at(i, e, 0), at(i, e, h), 0.05, c);
      }
      for (const g of gates) { const p = at(g, e * 1.12, H + 0.6); pen(run[g]).beam([p[0], p[1], G.at(p[0], p[1]) - 0.5], p, 0.55, c); }
    }
    for (const g of gates) for (const up of [H * 0.62, H + 0.1]) pen(run[g]).beam(at(g, -1.12, up), at(g, 1.12, up), 0.42, c);
  }

  // How: 'truss': each rib two chords with posts and struts between; 'rib': one box, wide, on two splayed legs at each end; without: a box each.
  function arch(d0, L, { ours: how = 'box', c: colour }) {
    const n0 = Math.round(d0 / ROAD_STEP), n1 = Math.round((d0 + L) / ROAD_STEP), wa = road[n0].q.w / 2, c = colour ? hex(colour) : STEEL;
    // How far the roadway of the bridge lies to the right of ours (- left).
    const offs = [];
    for (const [k, surf, pts, bridge] of world.roads || []) {
      if (!bridge || /cycleway|footway|path|bridleway|steps|pedestrian/.test(k)) continue;
      const hw = sideOf([k, surf], S).w / 2;
      for (const [x, y] of pts) {
        const hit = nearRoad(x, y, 40);
        if (hit.n < n0 || hit.n > n1) continue;
        const p = road[hit.n], o = (x - p.x) * Math.cos(p.dir) - (y - p.y) * Math.sin(p.dir);
        if (Math.abs(o) > wa) offs.push(o + Math.sign(o) * hw); // ours itself is among the map's roads
      }
    }
    const e = offs.length ? Math.sign(offs.reduce((t, o) => t + o, 0)) || 1 : 0;
    const ribs = e ? [e * (wa + 0.9), e * (Math.max(...offs.map(o => o * e)) + 0.9)] : [-(wa + 0.9), wa + 0.9], mid = (ribs[0] + ribs[1]) / 2;
    const H = L / (how === 'rib' ? 5 : 6), N = Math.round(L / 12), high = t => 4 * H * t * (1 - t);
    // A place on it: t of its length on, o m right of our road, up m over the deck, as high as it is.
    const at = (t, o, up) => { const p = place(d0 + L * t); return [p.x + Math.cos(p.dir) * o, p.y - Math.sin(p.dir) * o, p.z + up / EX]; };
    const beam = (a, b, r) => penAt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 'road').beam(a, b, r, c);
    // A box from a to b, w across and h high.
    const girder = (t0, t1, o0, o1, z0, z1, w, h) => {
      const P = penAt(...at((t0 + t1) / 2, (o0 + o1) / 2, 0).slice(0, 2), 'road'), q = (t, o, z, s, d) => at(t, o + (s * w) / 2, z + (d * h) / 2);
      const [a, b] = [[t0, o0, z0], [t1, o1, z1]], ring = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      for (let k = 0; k < 4; k++) { const [r0, r1] = [ring[k], ring[(k + 1) % 4]]; P.flat([q(...a, ...r0), q(...b, ...r0), q(...b, ...r1), q(...a, ...r1)].reverse(), c); }
    };
    if (how === 'rib') {
      // Its legs come together where it is LEG m over the deck.
      const LEG = 15, half = Math.abs(ribs[1] - ribs[0]) / 2;
      const splay = z => half * Math.max(0, 1 - z / LEG);
      for (let i = 0; i < 2 * N; i++) {
        const [t0, t1] = [i / (2 * N), (i + 1) / (2 * N)], [z0, z1] = [high(t0), high(t1)], [s0, s1] = [splay(z0), splay(z1)];
        for (const s of s0 || s1 ? [-1, 1] : [0]) girder(t0, t1, mid + s * s0, mid + s * s1, z0, z1, s ? 2 : 3.2, 2.6);
      }
      // Its cables, slanting both ways to each edge of the deck.
      for (let k = 2; k < 2 * N - 1; k++) for (const s of [-1, 1]) for (const lean of [-1, 1]) {
        const t = k / (2 * N), z = high(t) - 1.2, u = t + (lean * z * 0.35) / L;
        if (z > LEG && u > 0 && u < 1) beam(at(t, mid, z), at(u, mid + s * half, 0.4), 0.045);
      }
      return;
    }
    const truss = how === 'truss', deep = t => 4.6 + 5 * Math.abs(2 * t - 1) ** 2;
    for (const o of ribs) for (let i = 0; i < N; i++) {
      const [t0, t1] = [i / N, (i + 1) / N], [z0, z1] = [high(t0), high(t1)];
      girder(t0, t1, o, o, z0, z1, 1, truss ? 0.9 : 1.6);
      if (truss) {
        const [d1, d2] = [deep(t0), deep(t1)];
        girder(t0, t1, o, o, z0 + d1, z1 + d2, 1, 0.9);
        beam(at(t0, o, z0), at(t0, o, z0 + d1), 0.22);
        beam(...(i < N / 2 ? [at(t0, o, z0), at(t1, o, z1 + d2)] : [at(t0, o, z0 + d1), at(t1, o, z1)]), 0.2);
      }
      // A hanger down to the deck, where the rib is 3 m or more over it.
      if (i && z0 > 4) beam(at(t0, o, 0.3), at(t0, o, z0 - 0.4), truss ? 0.2 : 0.1);
    }
    // Braces between the ribs overhead, where one rides 8 m or more under them.
    for (let i = 1; i < N; i++) {
      const t = i / N, z = high(t), up = truss ? deep(t) : 0;
      if (z < 9) continue;
      beam(at(t, ribs[0], z + up), at(t, ribs[1], z + up), 0.3);
      if (truss && i + 1 < N && high((i + 1) / N) >= 9) for (const [p, q] of [ribs, [...ribs].reverse()]) beam(at(t, p, z + up),
        at((i + 1) / N, q, high((i + 1) / N) + deep((i + 1) / N)), 0.16);
      // The first and the last: a gate, crossed.
      if (truss && (high((i - 1) / N) < 9 || high((i + 1) / N) < 9)) {
        beam(at(t, ribs[0], z), at(t, ribs[1], z), 0.35);
        for (const [p, q] of [ribs, [...ribs].reverse()]) beam(at(t, p, z), at(t, q, z + up), 0.2);
      }
    }
  }
  Object.assign(W, { bridges });
}
