// Our bridges in the 3D world (scenery.js): their decks, piers, cables and arches.
import { bridgeAt } from '../landmarks.js';
import { colourOf, made } from '../things.js';
import { lookOf } from './classes.js';
import { WATER, CONCRETE_MAT, STEEL_MAT } from './land.js';
import { EX, JOIN, M, OVER_SELF, ROAD_STEP } from './levels.js';
import { hex, smooth, spot } from './maths.js';
import { runOf } from './over.js';

const WALKED = /cycleway|footway|path|bridleway|steps|pedestrian/;
const ALONG = 0.9; // the cosine of the angle within which a road runs along ours
const ABUT = 4; // m: how far the land goes on under a deck's end, to the wall under it

// Where our road is a bridge, and how wide its deck is.
export function findDecks(W) {
  const { S, cls, road, around, nearRoad, wet, F } = W, N = road.length;
  // The points of a line of the map's, 2 m apart, within 30 m of ours: fn(our sample there, m right of its middle, how much it runs
  // along ours there: the cosine, the number of the point it comes after, how far from ours). `line`: another line beside ours, of as
  // many samples, to measure from.
  const byOurs = (pts, fn, line = road) => {
    for (let i = 0; i + 1 < pts.length; i++) {
      const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], l = Math.hypot(x1 - x0, y1 - y0), ux = (x1 - x0) / l, uy = (y1 - y0) / l;
      if (l < 0.5) continue; // the map can have two points in one place
      for (let t = 0; t <= l; t += 2) {
        const x = x0 + ux * t, y = y0 + uy * t, hit = nearRoad(x, y, 30), far = k => Math.hypot(line[k].x - x, line[k].y - y);
        let { n } = hit;
        if (n < 0) continue;
        if (line !== road) for (const s of [-1, 1]) while (line[n + s] && far(n + s) < far(n)) n += s;
        const p = line[n];
        fn(n, (x - p.x) * p.ca - (y - p.y) * p.sa, Math.abs(ux * p.sa + uy * p.ca), i, hit.d);
      }
    }
  };
  // Each stretch [a, b] of a list where it is set; and those shorter than `most` samples where it is not, between two of it, set too.
  const stretches = list => {
    const out = [];
    for (let a = 0; a < N; a++) if (list[a] && !list[a - 1]) { let b = a; while (list[b + 1]) b++; out.push([a, b]); }
    return out;
  };
  const close = (list, most) => {
    stretches(list).reduce((last, [a, b]) => { if (last >= 0 && a - last <= most) list.fill(1, last, a); return b; }, -1);
    return list;
  };
  const LEAST = 20 / ROAD_STEP, HIGH = 3, CANAL = 10 / ROAD_STEP;
  // Bridges: where ours rides one of the map's, from end to end of it, if there is water under it or the land falls away HIGH m
  // or more between its ends. Where the map has none, where the road runs HIGH m or more over the land, or over water, and over
  // water somewhere on the way. Of 20 m or more, all over water of 10. There the land is not filled up to the road (else a bridge is a dike): it
  // stays, under a deck on piers.
  const deck = new Uint8Array(N), mapped = new Uint8Array(N), up = road.map(p => p.z - F.at(p.x, p.y)), sea = road.map(p => wet(cls.nearest(p.x, p.y)));
  for (const [, , pts, bridge] of W.world.roads || []) if (bridge === 1) byOurs(pts, (n, o, way) => { if (way > ALONG && Math.abs(o) < road[n].q.w / 2 + 0.5) mapped[n] = 1; });
  for (const [a, b] of stretches(close(mapped, 4))) {
    const [u, v] = [up[Math.max(0, a - 4)], up[Math.min(N - 1, b + 4)]], falls = n => up[n] - u - ((v - u) * (n - a)) / Math.max(1, b - a) >= HIGH;
    let is = false;
    for (let n = a; n <= b; n++) is ||= sea[n] || falls(n);
    if (is && b - a >= LEAST) deck.fill(1, a, b + 1);
  }
  for (const [a, b] of stretches(up.map((h, n) => h >= HIGH || sea[n]))) {
    const over = sea.slice(a, b + 1);
    if (b - a >= LEAST ? over.includes(true) : b - a >= CANAL && over.every(v => v)) deck.fill(1, a, b + 1);
  }
  close(deck, LEAST);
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

  // The map's roads that go on from one of its bridges beside our deck are on that too, as far as they run beside it and a step
  // onto the land: the abutment the map has there is in no height map.
  const ends = new Set((W.world.roads || []).flatMap(([, , pts, bridge]) => (bridge === 1 ? [spot(pts[0]), spot(pts.at(-1))] : [])));
  const beyond = (list, end) => {
    if (!ends.has(spot(end))) return 0;
    let i = 0;
    byOurs(list, (n, o, way, at) => { if (way > 0.7 && deck[n] === 1 && at <= i + 1) i = at + 1; });
    return i && Math.min(list.length - 1, i + 1);
  };
  // Where ours lies on the land on such a bridge, its other roads beside ours do too.
  const lies = pts => {
    let on = 0, all = 0;
    byOurs(pts, (n, o, way, at, d) => { if (way > 0.7 && d < 20 && mapped[n] && !deck[n]) on++; });
    for (let i = 1; i < pts.length; i++) all += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]) / 2;
    return on > all / 2;
  };
  const roads = W.world.roads?.flatMap(r => {
    const [k, surf, pts, bridge] = r;
    if (bridge === 1 && lies(pts)) return [[k, surf, pts]];
    if (bridge === 1 || k === 'steps' || pts.length < 2 || !(ends.has(spot(pts[0])) || ends.has(spot(pts.at(-1))))) return [r];
    const line = runOf(pts, () => 0), last = line.length - 1, a = beyond(line, pts[0]), b = Math.max(a, last - beyond([...line].reverse(), pts.at(-1)));
    if (!a && b === last) return [r];
    const part = (i, j, on) => (j > i ? [[k, surf, line.slice(i, j + 1).filter((p, t) => p[4] || t === 0 || t === j - i).map(([x, y]) => [x, y]), on]] : []);
    return [...part(0, a, 1), ...part(a, b, bridge), ...part(b, last, 1)];
  });
  const world = (W.world = { ...W.world, roads });
  // The line of our decks: ours, evened out over EVEN samples either way, less near their ends, so that it goes straight on
  // where ours goes round the leg of a tower. { x, y, ca, sa }, as a sample of ours.
  const EVEN = 25 / ROAD_STEP, line = [...road];
  const decks = stretches(deck);
  for (const [a, b] of decks) for (let n = a; n <= b; n++) {
    const k = Math.min(EVEN, n - a, b - n), q = { x: 0, y: 0 };
    if (!k) continue;
    let dx = 0, dy = 0;
    for (let i = -k; i <= k; i++) {
      const p = road[n + i], s = Math.sign(i);
      q.x += p.x / (2 * k + 1); q.y += p.y / (2 * k + 1); dx += s * p.x; dy += s * p.y;
    }
    const l = Math.hypot(dx, dy) || 1;
    line[n] = { ...q, ca: dy / l, sa: dx / l };
  }
  // A bridge's other roads beside ours (the cars on the Waalbrug, a path on
  // its far side): how far they reach to the left [0] and right [1] of the
  // line, so its deck is one, as wide as all of them; and where the nearest roadway for cars begins.
  // Only those that join on (JOIN; a main road is often a lane or two
  // wider than the map's width); a bridge of its own beside ours, over the
  // water between, stays apart. One that joins on, and again within TOWER m, does so between,
  // where it goes round the other leg of a tower, and from an end of the deck that near.
  const beside = [new Float32Array(N), new Float32Array(N)], cars = [new Float32Array(N), new Float32Array(N)], TOWER = 60 / ROAD_STEP;
  for (const [e, s] of [[0, -1], [1, 1]]) {
    const at = Array.from({ length: N }, () => []), joined = new Map();
    for (const r of world.roads || []) if (r[3] === 1) {
      const hw = lookOf(r, S).w / 2;
      byOurs(r[2], (n, o, way, i, far) => { if (deck[n] && o * s >= hw && far > road[n].q.w / 2 + hw * 0.5) at[n].push([o * s - hw, o * s + hw, r, way > ALONG]); }, line);
    }
    at.forEach((list, n) => {
      let edge = road[n].q.w / 2;
      for (const [a, b, r, way] of list.sort((p, q) => p[0] - q[0])) if (way && a <= edge + JOIN) {
        edge = Math.max(edge, b);
        (joined.get(r) || joined.set(r, new Uint8Array(N)).get(r))[n] = 1;
      }
    });
    for (const list of joined.values()) {
      close(list, TOWER);
      // And from an end of the deck.
      for (const [a, b] of decks) {
        for (let n = a; n <= Math.min(b, a + TOWER); n++) if (list[n]) { list.fill(1, a, n); break; }
        for (let n = b; n >= Math.max(a, b - TOWER); n--) if (list[n]) { list.fill(1, n, b + 1); break; }
      }
    }
    at.forEach((list, n) => {
      if (!list.length) return;
      const on = list.filter(([, , r]) => joined.get(r)?.[n]), wheels = on.filter(([, , r]) => !WALKED.test(r[0]));
      if (on.length) beside[e][n] = Math.max(...on.map(l => l[1]));
      if (wheels.length) cars[e][n] = Math.max(0.1, Math.min(...wheels.map(l => l[0])));
    });
    // As far as they reach within 10 m either way; and where no point of theirs lies nearest a sample, on from the one to the other.
    for (const [r, most] of [[beside[e], Math.max], [cars[e], Math.min]]) {
      stretches(r).reduce((last, [a, b]) => {
        if (last >= 0 && a - last <= TOWER) for (let n = last + 1; n < a; n++) r[n] = r[last] + ((r[a] - r[last]) * (n - last)) / (a - last);
        return b;
      }, -1);
      const was = r.slice();
      for (let n = 0; n < N; n++) {
        let m = 0;
        if (deck[n]) for (let k = Math.max(0, n - 4); k <= Math.min(N - 1, n + 4); k++) if (deck[k] && was[k]) m = m ? most(m, was[k]) : was[k];
        r[n] = m;
      }
    }
  }
  // The outer edge of the deck, or of the road, each side (e: -1 left, 1 right): how far off the middle, and where, `more` m further out.
  const wideAt = (n, e) => beside[e > 0 ? 1 : 0][n] > road[n].q.w / 2 + 1;
  const edgeOf = (n, e) => (wideAt(n, e) ? beside[e > 0 ? 1 : 0][n] + 0.3 : road[n].q.w / 2 + 0.45);
  const off = (q, o) => [q.x + q.ca * o, q.y - q.sa * o], rimAt = (n, e, more = 0) => off(wideAt(n, e) ? line[n] : road[n], e * (edgeOf(n, e) + more));
  // Whether (x, y) lies over or under it.
  const byDeck = (x, y) => {
    const { n } = nearRoad(x, y, 30), p = road[n], o = p && (x - p.x) * p.ca - (y - p.y) * p.sa;
    return !!p && deck[n] === 1 && Math.abs(o) < edgeOf(n, o) + 0.5;
  };
  // Where a road leaves that deck or comes onto it (its edge jumps from sample a to c): there it has no rail nor kerb.
  const openAt = (a, c, e) => Math.abs(edgeOf(c, e) - edgeOf(a, e)) > (c - a) * ROAD_STEP * 0.6;
  // Where a rail stands between us and the cars beside ours on the deck, or null where there are none.
  const carsAt = (n, e) => { const c = wideAt(n, e) && cars[e > 0 ? 1 : 0][n]; return c ? off(line[n], e * Math.max(c - 0.45, road[n].q.w / 2 + 0.5)) : null; };
  // Its ends, where the road goes on over land: the sample there, which way is off it (out), and how wide it is there to the left and right.
  const tips = stretches(deck.map(v => (v === 1 ? 1 : 0))).flatMap(([a, b]) => [[a, -1], [b, 1]]).filter(([n, out]) => road[n + out])
    .map(([n, out]) => ({ n, out, wide: [-1, 1].map(e => edgeOf(n, e)) }));
  // (x, y) from such an end: m along ours off the deck, - on it, and m right of ours.
  const fromTip = ({ n, out }, x, y) => { const p = road[n], dx = x - p.x, dy = y - p.y; return [(dx * p.sa + dy * p.ca) * out, dx * p.ca - dy * p.sa]; };
  // How high the land lies there at (x, y), or null: as high as the deck, from its one side to the other and ABUT m in under it, where a wall
  // stands (drawBridges), its sides down as steep as earth lies from 3 m beyond it, and steeper the further down, to be the land's own
  // again 20 m on; a hand lower where the deck lies on it.
  const tipAt = (x, y) => {
    let z = null;
    for (const tip of tips) {
      const { n, out, wide } = tip, dx = x - road[n].x, dy = y - road[n].y;
      if (Math.abs(dx) > 64 || Math.abs(dy) > 64) continue;
      const [t, o] = fromTip(tip, x, y), spare = t < 0 ? 0 : 3;
      if (t < -ABUT || t > 20 || Math.abs(o) > 60) continue;
      const at = Math.min(N - 1, Math.max(0, n + (out * t) / ROAD_STEP)), k = Math.min(N - 2, Math.floor(at)), high = road[k].z + (road[k + 1].z - road[k].z) * (at - k);
      const s = Math.max(0, -o - wide[0] - spare, o - wide[1] - spare), down = (s + (s * s) / 25) / 1.15 / Math.max(0.01, 1 - smooth(8, 20, t));
      z = Math.max(z ?? -Infinity, high - 0.08 - 0.19 * smooth(10, 3, t) - down);
    }
    return z;
  };
  // Whether (x, y) lies just past that wall, under the deck or beside it: there the land is its own at once, for a street along its foot.
  const pastTip = (x, y) => tips.some(tip => { const [t, o] = fromTip(tip, x, y); return t < -ABUT && t > -16 && o > -tip.wide[0] - 40 && o < tip.wide[1] + 40; });
  // The bridge one knows it by here (landmarks.js), or null; and the railing at the edge of its deck at sample n: [how, colour], of steel
  // where the map's land is flat; null: a parapet of concrete.
  const known = (x, y) => bridgeAt(world.lat0 + y / M, world.lon0 + x / W.kx), rail = new Map();
  const railing = n => {
    const k = n >> 6;
    if (!rail.has(k)) rail.set(k, known(road[n].x, road[n].y)?.rail || (S.hill ? null : ['tubes', '#9aa3a8']));
    return rail.get(k);
  };
  Object.assign(W, { deck, wideAt, edgeOf, rimAt, byDeck, openAt, carsAt, tips, tipAt, pastTip, known, railing });
}

// What carries our bridges: cables, piers, arches.
export function drawBridges(W) {
  const {
    world, ours, S, cls, road, place, around, nearRoad, deck, wideAt, edgeOf, rimAt, openAt, tips, G, blockAt, meshOf, grow, penAt, fitAt, twice, mouth, CONCRETE, buildings, known,
    railing, overs, wet, offWays,
  } = W;
  // A suspension bridge: where our deck runs through two or more of the
  // map's buildings in parts (its towers) that stand TOWER m or more over it,
  // a cable each side of the deck over their tops, in their colour: between
  // two towers down to 2 m over the deck in the middle, beyond the outer ones
  // down to LOW m over it a quarter of the main span off, or at the deck's
  // end, sagging a SAG-th of that; and hangers every 15 m down to the deck.
  // Where it hangs (hung) there are no piers.
  const STEEL = hex('#8e9ca4'), TOWER = 20, LOW = 1.5, SAG = 40, BESIDE = 35;
  const hung = new Uint8Array(road.length), towers = [], hangs = [];
  const deckFrom = n => { while (n > 0 && deck[n - 1]) n--; return n; }, deckTo = n => { while (n + 1 < road.length && deck[n + 1]) n++; return n; };
  for (const all of buildings) {
    const x0 = Math.min(...all.map(q => q.box[0])), y0 = Math.min(...all.map(q => q.box[1])), x1 = Math.max(...all.map(q => q.box[2])), y1 = Math.max(...all.map(q => q.box[3]));
    // Of a bridge we ride out and back the first time, at each of its towers.
    const far = n => Math.hypot(road[n].x - (x0 + x1) / 2, road[n].y - (y0 + y1) / 2), inside = [];
    around((x0 + x1) / 2, (y0 + y1) / 2, Math.hypot(x1 - x0, y1 - y0) / 2, (p, n) => {
      if (deck[n] && !twice[n] && p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1) inside.push(n);
    });
    const from = Math.min(...inside), n0 = inside.filter(n => deckFrom(n) === deckFrom(from)).reduce((a, n) => (a < 0 || far(n) < far(a) ? n : a), -1);
    if (n0 < 0) continue;
    // It stands astride the deck: something of it on both sides, near by. The box round a palace beside a bridge's end holds some of the bridge too.
    const { x: ox, y: oy, ca, sa } = road[n0], sides = new Set(all.flatMap(q => q.ring).map(([x, y]) => [(x - ox) * ca - (y - oy) * sa, (x - ox) * sa + (y - oy) * ca])
      .filter(([u, v]) => Math.abs(u) < BESIDE && Math.abs(v) < BESIDE).map(([u]) => Math.sign(u)));
    if (sides.size < 2) continue;
    const top = Math.min(...all.flatMap(q => q.ring.map(([x, y]) => G.at(x, y)))) + Math.max(...all.map(q => q.top));
    if (top - road[n0].z >= TOWER) towers.push({ n: n0, top, c: known(ox, oy)?.chains ? hex(known(ox, oy).chains) : all.map(q => colourOf(q.map.fc)).find(Boolean) || STEEL });
  }
  towers.sort((a, b) => a.n - b.n);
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
      if (known(road[A.n].x, road[A.n].y)?.chains) { walks(A, B); continue; }
      runs.push([A.n, A.top, B.n, B.top, (A.top + B.top) / 2 - road[(A.n + B.n) >> 1].z - 2]);
    }
    runs.push([last.n, last.top, b, road[b].z + LOW, ((b - last.n) * ROAD_STEP) / SAG]);
    hung.fill(1, a, b + 1);
    // The way back over it too.
    road.forEach((p, k) => { if (deck[k] && !hung[k]) around(p.x, p.y, BESIDE, (q, n) => { if (n >= a && n <= b && Math.hypot(p.x - q.x, p.y - q.y) < BESIDE) hung[k] = 1; }); });
    hang(first.c, runs);
  }
  // Where a bridge that has an arch over it (BRIDGES of landmarks.js) spans the
  // river: the arch over the middle (below), at most 290 m long, with no piers under.
  const spans = [];
  const river = n => deck[n] && !hung[n] && cls.nearest(road[n].x, road[n].y) === WATER;
  for (let a = 0; a < road.length;) {
    if (!river(a)) { a++; continue; }
    let b = a + 1;
    for (let gap = 0; b < road.length && gap * ROAD_STEP <= 10; b++) gap = river(b) ? 0 : gap + 1;
    while (!river(b - 1)) b--;
    const run = road[b - 1].d - road[a].d, L = Math.min(run - 40, 290);
    const as = known(road[(a + b) >> 1].x, road[(a + b) >> 1].y);
    if (as?.ours && run >= 250 && !twice[a]) spans.push([road[a].d + (run - L) / 2, L, as]);
    a = b;
  }
  // The piers of a bridge, every 40 m: a wall of concrete across under the
  // deck, down into the land or the water; beside a road that goes under it, ours too, no more than 120 m from the last.
  const under = (x, y, z) => { let on = false; around(x, y, 8, q => { on ||= z - q.z > 2 && Math.hypot(x - q.x, y - q.y) < q.q.w / 2 + 1.2; }); return on; };
  let piers = 0;
  for (let n = 0, last = -Infinity; n < road.length; n++) {
    const p = road[n];
    if (deck[n] !== 1 || hung[n] || twice[n] || p.d - last < 40 || spans.some(([d0, L]) => p.d > d0 - 5 && p.d < d0 + L + 5)) continue;
    const z1 = p.z - 1.1, z0 = G.at(p.x, p.y) - 0.5;
    if (z1 - z0 < 2) continue;
    if (p.d - last < 120 && [0, 0.2, 0.4, 0.6, 0.8, 1].some(t => {
      const [[x0, y0], [x1, y1]] = [rimAt(n, -1), rimAt(n, 1)], x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t;
      return !offWays(1.2)(x, y) || under(x, y, p.z);
    })) continue;
    last = p.d;
    piers++;
    if (!ours(p.d)) continue;
    const b = blockAt(p.x, p.y), m = meshOf(b, 'road');
    const [l, r] = [-1, 1].map(e => rimAt(n, e, -0.65)), a = 0.7;
    const c = [[-a, l], [a, l], [a, r], [-a, r]].map(([u, [x, y]]) => [x + p.sa * u, y + p.ca * u]);
    for (let i = 0; i < 4; i++) {
      const [x0, y0] = c[i], [x1, y1] = c[(i + 1) % 4], len = Math.hypot(x1 - x0, y1 - y0);
      const out = [(y1 - y0) / len, -(x1 - x0) / len, 0];
      const v = [[x0, y0, z0], [x1, y1, z0], [x1, y1, z1], [x0, y0, z1]].map(([x, y, z]) => {
        grow(b, x, y, z);
        return m.v(x, y, z, out, CONCRETE, CONCRETE_MAT);
      });
      m.quad(v[0], v[1], v[2], v[3]);
    }
  }
  // The wall under each end of a deck, from side to side, that holds up the land there (tipAt).
  for (const { n, out, wide } of tips) {
    const p = road[n], [l, r] = wide.map(v => v - 0.05), u = (-out * ABUT) / 2, v = (r - l) / 2, x = p.x + p.sa * u + p.ca * v, y = p.y + p.ca * u - p.sa * v;
    if (!ours(p.d) || twice[n] || !road[n - 2 * out]) continue;
    const low = Math.min(...[-l, 0, r].flatMap(o => [0, 1].map(k => { const t = -out * ABUT * (1 + k); return G.at(p.x + p.sa * t + p.ca * o, p.y + p.ca * t - p.sa * o); }))) - 1;
    if (p.z - low > 2) penAt(x, y, 'road').box(x, y, low, l + r, ABUT, Math.min(p.z, road[n - 2 * out].z) - 0.6 - low, Math.atan2(-p.sa, p.ca), CONCRETE, CONCRETE, CONCRETE_MAT);
  }
  // The arch over a river: of steel, a sixth as high as it is long; its
  // ribs beside our road and beyond the roadway of the bridge, or each side
  // of ours if it has none, with hangers down to the deck and braces
  // between the ribs overhead.
  for (const [d0, L, as] of spans) if (ours(d0)) arch(d0, L, as);
  railings();
  knots();
  for (const { run, wide } of overs.values()) {
    const over = run.length && known(run[0][0], run[0][1])?.over;
    if (over && W.mine(run[0][0], run[0][1])) hangOver(run.filter(([x, y]) => W.near.inside(x, y)), wide / 2 + 0.7, hex(over));
  }
  const bridges = {
    decks: deck.reduce((t, v, n) => t + (v && !deck[n - 1] ? 1 : 0), 0), piers, arches: spans.length, hung: hangs.length,
    // Metres of deck with another road beside ours, on the same deck.
    shared: Math.round(road.reduce((t, p, n) => t + (deck[n] && (wideAt(n, -1) || wideAt(n, 1)) ? ROAD_STEP : 0), 0)),
  };
  // The two walks between a pair of towers, HIGH_UP m over the road and WALK m aside of its middle.
  function walks(A, B) {
    const HIGH_UP = 31, WALK = 6, p = road[A.n], q = road[B.n], x = (p.x + q.x) / 2, y = (p.y + q.y) / 2;
    if (!ours((p.d + q.d) / 2)) return;
    const long = Math.hypot(q.x - p.x, q.y - p.y), ang = Math.atan2(q.y - p.y, q.x - p.x), c = hex(known(p.x, p.y).chains);
    for (const e of [-WALK, WALK]) {
      penAt(x, y, 'road').box(x - Math.sin(ang) * e, y + Math.cos(ang) * e, (p.z + q.z) / 2 + HIGH_UP, long, 3.2, 4, ang, c, c.map(v => v * 0.8), STEEL_MAT, true);
    }
  }
  // The cables of a suspension bridge, in colour c, each side 0.6 m beyond
  // the deck's edge, evened out over 25 m either way, less near its ends (not
  // round a tower's legs), a tube 0.8 m across from one point to the next,
  // 5 m on, from a pillar of concrete at each end; the hangers every 15 m,
  // from the side of the deck up to the cable, where that is 2 m or more over the parapet.
  function hang(c, runs) {
    const step = Math.round(5 / ROAD_STEP), every = Math.round(15 / ROAD_STEP), even = Math.round(25 / ROAD_STEP), r = 0.4;
    const a = runs[0][0], b = runs.at(-1)[2];
    const line = [-1, 1].map(e => {
      const raw = [];
      for (let n = a; n <= b; n++) raw.push(rimAt(n, e, 0.6));
      return raw.map((_, i) => {
        const k = Math.min(even, i, raw.length - 1 - i), w = raw.slice(i - k, i + k + 1);
        return [w.reduce((t, q) => t + q[0], 0) / w.length, w.reduce((t, q) => t + q[1], 0) / w.length];
      });
    });
    // Low down it keeps clear of our edge, also where ours swings out.
    const at3 = (n, e, z) => {
      const [x, y] = line[e > 0 ? 1 : 0][n - a], p = road[n], low = z - p.z < 5 && ((x - p.x) * p.ca - (y - p.y) * p.sa) * e < edgeOf(n, e) + 0.5;
      return [...(low ? rimAt(n, e, 0.5) : [x, y]), z];
    };
    const quad = (pts, ...n) => {
      const b2 = blockAt((pts[0][0] + pts[2][0]) / 2, (pts[0][1] + pts[2][1]) / 2), m = meshOf(b2, 'road');
      const v = pts.map(([x, y, z]) => { grow(b2, x, y, z); return m.v(x, y, z, n, c, STEEL_MAT); });
      m.quad(v[0], v[1], v[2], v[3]);
    };
    // Of eight sides, each corner facing its own way, so it shades round, also close by.
    const tube = (A, B, dir) => {
      const sx = Math.cos(dir), sy = -Math.sin(dir), b2 = blockAt((A[0] + B[0]) / 2, (A[1] + B[1]) / 2), m = meshOf(b2, 'road');
      const ring = Q => Array.from({ length: 8 }, (_, k) => {
        const u = Math.cos((k * Math.PI) / 4), w = Math.sin((k * Math.PI) / 4);
        const x = Q[0] + sx * u * r, y = Q[1] + sy * u * r, z = Q[2] + w * r;
        grow(b2, x, y, z);
        return m.v(x, y, z, [sx * u, sy * u, w], c, STEEL_MAT);
      });
      const ra = ring(A), rb = ring(B);
      for (let k = 0; k < 8; k++) m.quad(ra[k], ra[(k + 1) % 8], rb[(k + 1) % 8], rb[k]);
    };
    for (const n of [a, b]) for (const e of [-1, 1]) {
      if (!ours(road[n].d)) continue;
      const p = road[n], [x, y] = rimAt(n, e, 1.3), foot = Math.min(p.z - 1.1, G.at(x, y) - 1); // outside the railing
      penAt(x, y, 'road').box(x, y, foot, 5, 2.4, p.z + LOW + 1.5 - foot, Math.atan2(Math.cos(p.dir), Math.sin(p.dir)), CONCRETE, CONCRETE, CONCRETE_MAT);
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
          const z = zAt(n) - r, { z: deckZ, dir } = road[n];
          if (!ours(road[n].d) || z - deckZ < 3) continue;
          const [x, y] = at3(n, e, z), [fx, fy] = rimAt(n, e, 0.1), base = deckZ - 0.6;
          for (const [ux, uy, nx, ny] of [[Math.sin(dir), Math.cos(dir), Math.cos(dir) * e, -Math.sin(dir) * e], [Math.cos(dir), -Math.sin(dir), Math.sin(dir), Math.cos(dir)]]) {
            const w = 0.08;
            quad([[fx - ux * w, fy - uy * w, base], [fx + ux * w, fy + uy * w, base], [x + ux * w, y + uy * w, z], [x - ux * w, y - uy * w, z]], nx, ny, 0, 1);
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
        if (mouth[e > 0 ? 1 : 0][n] || mouth[e > 0 ? 1 : 0][n + 2] || openAt(n, n + 2, e)) continue;
        const [a, b] = [[A, n], [B, n + 2]].map(([p, m]) => [...rimAt(m, e, -0.05), p.z]);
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
  // It follows the road on it, up and round: u m along that from the middle, v m to its left, h m over the lower road; top: how high it is there, just under that road.
  function masonry(lo, hi) {
    const P = penAt(lo.x, lo.y, 'road', lo.z), at = (u, v, h) => { const p = place(hi.d + u); return [p.x - Math.cos(p.dir) * v, p.y + Math.sin(p.dir) * v, lo.z + h]; };
    const top = u => (place(hi.d + u).z - lo.z) * EX - 0.3, a = (lo.q.w / 2 + 0.9) / Math.abs(Math.sin(hi.dir - lo.dir)), H = Math.min(top(-a), top(a)), T = hi.q.w / 2 + 0.8;
    const crown = Math.min(H - 1.1, a + 5), foot = Math.max(1.5, crown - a), E = a + 8, N = 14, of = made('stone'), c = hex(S.stone), pale = c.map(v => v * 1.14),
      arc = k => { const t = (k / N) * Math.PI; return [-a * Math.cos(t), foot + (crown - foot) * Math.sin(t)]; };
    // Along it in steps of some 2 m.
    const steps = (u0, u1, fn) => { for (let k = 0, n = Math.ceil((u1 - u0) / 2), l = (u1 - u0) / n; k < n; k++) fn(u0 + k * l, u0 + (k + 1) * l); };
    for (const s of [-1, 1]) {
      const face = (pts, col, out = 0) => { const q = pts.map(([u, h]) => at(u, s * (T + out), h)); P.flat(s > 0 ? q.reverse() : q, col, of); };
      for (const [u0, u1] of [[-E, -a], [a, E]]) steps(u0, u1, (p, q) => face([[p, -2], [q, -2], [q, top(q)], [p, top(p)]], c));
      for (let k = 0; k < N; k++) {
        const [p, q] = [arc(k), arc(k + 1)], r = 0.75, over = ([u, h]) => { const l = Math.hypot(u / a, (h - foot) / (crown - foot)) || 1;
          return [u * (1 + r / a / l), h + (r * (h - foot)) / (crown - foot) / l]; };
        face([p, q, [q[0], top(q[0])], [p[0], top(p[0])]], c);
        // The stones of the arch, a hand proud.
        face([p, q, over(q), over(p)], k % 2 ? pale : pale.map(v => v * 0.93), 0.09);
      }
      // Pilasters beside it, and the parapet on it.
      for (const u of [-a - 1.1, a + 1.1]) P.box(...at(u, s * T, -2), 0.9, 0.5, top(u) + 2.9, Math.PI / 2 - place(hi.d + u).dir, pale, pale, of);
      steps(-E, E, (p, q) => {
        const wall = (v0, h0, v1, h1, col) => P.flat([at(p, v0, top(p) + h0), at(q, v0, top(q) + h0), at(q, v1, top(q) + h1), at(p, v1, top(p) + h1)], col, of);
        const inner = s * (T - 0.33), outer = s * (T + 0.09), [left, right] = s > 0 ? [outer, inner] : [inner, outer];
        wall(right, -0.2, right, 1.05, c); wall(right, 1.05, left, 1.05, pale); wall(left, 1.05, left, -0.2, c);
      });
      for (const [u, out] of [[s * E, -s], [s * a, s]]) {
        const h = Math.abs(u) > a ? top(u) : foot, q = [at(u, out * T, -2), at(u, -out * T, -2), at(u, -out * T, h), at(u, out * T, h)];
        P.flat(q, out === s ? c.map(v => v * 0.85) : c, of, ...(out === s ? [0.7] : []));
      }
    }
    for (let k = 0; k < N; k++) { const [p, q] = [arc(k), arc(k + 1)]; P.flat([at(p[0], T, p[1]), at(q[0], T, q[1]), at(q[0], -T, q[1]), at(p[0], -T, p[1])].reverse(),
      c.map(v => v * 0.8), of, 0.6); }
    steps(-E, E, (p, q) => P.flat([at(p, -T, top(p)), at(q, -T, top(q)), at(q, T, top(q)), at(p, T, top(p))], c, of));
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

  // How: 'truss': each rib two chords with posts and struts between; 'rib': one box, wide, on two splayed legs at each end.
  function arch(d0, L, { ours: how, c: colour }) {
    const n0 = Math.round(d0 / ROAD_STEP), n1 = Math.round((d0 + L) / ROAD_STEP), wa = road[n0].q.w / 2, c = hex(colour);
    // How far the roadway of the bridge lies to the right of ours (- left).
    const offs = [];
    for (const [k, surf, pts, bridge] of world.roads || []) {
      if (!bridge || /cycleway|footway|path|bridleway|steps|pedestrian/.test(k)) continue;
      const hw = lookOf([k, surf], S).w / 2;
      for (const [x, y] of pts) {
        const hit = nearRoad(x, y, 40);
        if (hit.n < n0 || hit.n > n1) continue;
        const p = road[hit.n], o = (x - p.x) * Math.cos(p.dir) - (y - p.y) * Math.sin(p.dir);
        if (Math.abs(o) > wa) offs.push(o + Math.sign(o) * hw); // ours itself is among the map's roads
      }
    }
    const e = offs.length ? Math.sign(offs.reduce((t, o) => t + o, 0)) || 1 : 0;
    // Beside the cars on the deck, or where nothing lies beyond them on it, just outside its edge.
    const by = how === 'rib' ? 1.5 : 1.1, wide = how === 'rib' ? 1 : 0.5, edge = e && edgeOf((n0 + n1) >> 1, e), far = Math.max(...offs.map(o => o * e)) + by;
    const ribs = e ? [e * (wa + by), e * (far + wide < edge ? far : Math.max(far, edge + wide))] : [-(wa + by), wa + by], mid = (ribs[0] + ribs[1]) / 2;
    const H = L / (how === 'rib' ? 5 : 6), N = Math.round(L / 12), high = t => 4 * H * t * (1 - t);
    // A place on it: t of its length on, o m right of our road, up m over the deck, as high as it is.
    const at = (t, o, up) => { const p = place(d0 + L * t); return [p.x + Math.cos(p.dir) * o, p.y - Math.sin(p.dir) * o, p.z + up / EX]; };
    const beam = (a, b, r) => penAt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 'road').beam(a, b, r, c);
    // A box from a to b, w across and h high; closed at the arch's two ends.
    const girder = (t0, t1, o0, o1, z0, z1, w, h) => {
      const P = penAt(...at((t0 + t1) / 2, (o0 + o1) / 2, 0).slice(0, 2), 'road'), q = (t, o, z, s, d) => at(t, o + (s * w) / 2, z + (d * h) / 2);
      const [a, b] = [[t0, o0, z0], [t1, o1, z1]], ring = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      for (let k = 0; k < 4; k++) { const [r0, r1] = [ring[k], ring[(k + 1) % 4]]; P.flat([q(...a, ...r0), q(...b, ...r0), q(...b, ...r1), q(...a, ...r1)].reverse(), c); }
      if (t0 === 0) P.flat(ring.map(r => q(...a, ...r)).reverse(), c);
      if (t1 === 1) P.flat(ring.map(r => q(...b, ...r)), c);
    };
    if (how === 'rib') {
      // Its legs come together where it is LEG m over the deck.
      const LEG = 15, half = Math.abs(ribs[1] - ribs[0]) / 2;
      const splay = z => half * Math.min(1, Math.max(0, 1 - z / LEG));
      for (let i = 0; i < 2 * N; i++) {
        const [t0, t1] = [i / (2 * N), (i + 1) / (2 * N)], [z0, z1] = [high(t0), high(t1)], [s0, s1] = [splay(z0), splay(z1)];
        for (const s of s0 || s1 ? [-1, 1] : [0]) girder(t0, t1, mid + s * s0, mid + s * s1, z0, z1, s ? 2 : 3.2, 2.6);
      }
      // Its cables, slanting both ways to each edge of the deck.
      for (let k = 2; k < 2 * N - 1; k++) for (const s of [-1, 1]) for (const lean of [-1, 1]) {
        const t = k / (2 * N), z = high(t) - 1.2, u = t + (lean * z * 0.35) / L, o = mid + s * half;
        if (z > LEG && u > 0 && u < 1) beam(at(t, mid, z), at(u, Math.sign(o) * Math.min(Math.abs(o), edgeOf(Math.round(n0 + u * (n1 - n0)), o) - 0.1), -0.3), 0.045);
      }
      return;
    }
    const deep = t => 4.6 + 5 * Math.abs(2 * t - 1) ** 2;
    for (const o of ribs) for (let i = 0; i < N; i++) {
      const [t0, t1] = [i / N, (i + 1) / N], [z0, z1] = [high(t0), high(t1)];
      const [d1, d2] = [deep(t0), deep(t1)];
      girder(t0, t1, o, o, z0, z1, 1, 0.9);
      girder(t0, t1, o, o, z0 + d1, z1 + d2, 1, 0.9);
      beam(at(t0, o, z0), at(t0, o, z0 + d1), 0.22);
      beam(...(i < N / 2 ? [at(t0, o, z0), at(t1, o, z1 + d2)] : [at(t0, o, z0 + d1), at(t1, o, z1)]), 0.2);
      // A hanger down to the deck, where the rib is 3 m or more over it.
      if (i && z0 > 4) beam(at(t0, o, -0.3), at(t0, o, z0 - 0.4), 0.2);
    }
    // Braces between the ribs overhead, where one rides 8 m or more under them.
    for (let i = 1; i < N; i++) {
      const t = i / N, z = high(t), up = deep(t);
      if (z < 9) continue;
      beam(at(t, ribs[0], z + up), at(t, ribs[1], z + up), 0.3);
      if (i + 1 < N && high((i + 1) / N) >= 9) for (const [p, q] of [ribs, [...ribs].reverse()]) beam(at(t, p, z + up),
        at((i + 1) / N, q, high((i + 1) / N) + deep((i + 1) / N)), 0.16);
      // The first and the last: a gate, crossed.
      if (high((i - 1) / N) < 9 || high((i + 1) / N) < 9) {
        beam(at(t, ribs[0], z), at(t, ribs[1], z), 0.35);
        for (const [p, q] of [ribs, [...ribs].reverse()]) beam(at(t, p, z), at(t, q, z + up), 0.2);
      }
    }
  }
  Object.assign(W, { bridges });
}
