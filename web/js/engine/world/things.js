// What stands along the road in the 3D world (scenery.js; things.js draws
// it): street furniture, lines of the map, streams, lamps, posts and kerbs.
import { along, HANGS, lamp, SAG, thing } from '../things.js';
import { FARM, GROUND, MAT, PAINT_MAT, WATER, WATER_MAT } from './land.js';
import { EX, REACH, STREAMS } from './levels.js';
import { hash, hex } from './maths.js';

const WIRE = hex('#8b8f90');
const SPANS = { power_line: 60 }, SPAN = 25; // m between two pylons, two poles, at least: the map has every one within a substation
const WIRE_CLEAR = 5.5; // m over the land: none of the map's wires hangs lower

// What stands on its own: street furniture, towers, monuments.
export function drawPoints(W) {
  const { world, detail, ours, mine, phase, near, road, nearRoad, deck, G, penAt, far2, offWays, onTop, facing, inHouse, cleared, ctx } = W;
  phase('things');
  // Street furniture, towers, wind turbines, monuments; a zebra where one
  // crosses our road.
  const ZEBRA = hex('#f2f2ee');
  for (const [kind, x, y, ht = 0, more = 0] of world.points || []) {
    if (!near.inside(x, y) || cleared(x, y)) continue;
    const hit = nearRoad(x, y, 30), p = hit.n >= 0 ? road[hit.n] : null;
    if (kind === 'crossing') {
      if (!p || hit.d > p.q.w / 2 || p.q.w < 5 || deck[hit.n] || detail === 0 || !ours(p.d)) continue;
      const m = penAt(p.x, p.y, 'mark'), at3 = (o, f) => { const [px, py, z] = onTop(p.d + f, o); return [px, py, z + 0.005]; };
      for (let o = -p.q.w / 2 + 0.5; o < p.q.w / 2 - 0.4; o += 1.0) for (const [f0, f1] of [[-1.5, 0], [0, 1.5]]) {
        m.face([at3(o, f0), at3(o + 0.5, f0), at3(o + 0.5, f1), at3(o, f1)], ZEBRA, p.up, PAINT_MAT);
      }
      continue;
    }
    // In the road, the map's few metres off, or in another; a big one as far as it reaches.
    if (p && hit.d < p.q.w / 2 + (REACH[kind] || 0.4)) continue;
    if (!offWays(0.3)(x, y)) continue;
    // On a roof, or a church's own tower: left out. But a wind turbine's
    // foot is mapped as a building of its own.
    const tall = kind === 'wind_turbine' || kind === 'water_tower' || kind === 'lighthouse' || ht >= 40;
    if ((!tall && inHouse(x, y, 0.5)) || !mine(x, y)) continue;
    // Nor on the face of a cut or a wall beside our road, where the map has the ground level.
    const lies = [[0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]].map(([a, b]) => G.at(x + a, y + b));
    if (!tall && Math.max(...lies) - Math.min(...lies) > 0.8) continue;
    thing(ctx, kind, x, y, G.at(x, y) - 0.05, ht, more, far2(x, y), facing(x, y));
  }
  // Monuments of the places list, without a building of their own.
  for (const [x, y, kind] of world.pois || []) {
    if (kind === 'monument' && near.inside(x, y) && mine(x, y) && !inHouse(x, y) && nearRoad(x, y, 10).d > 6) {
      thing(ctx, 'monument', x, y, G.at(x, y) - 0.05, 0, 0, far2(x, y), facing(x, y));
    }
  }
}

// What runs along a line of the map: wires, hedges, walls, streams.
export function drawAlong(W) {
  const { world, DET, mine, near, cls, road, nearRoad, wet, G, penAt, cut, far2, offRoad, offWays, onFace, land, ctx } = W;
  const stood = []; // [x, y, r] of the poles, lamps, posts and trees: no car or person stands in one
  // Whether a pole of wires stands at (x, y): off every road, ours by `pad` m, out of the water, and a span from the others but
  // for one there already, where two lines meet.
  const poles = [], poleAt = (x, y, kind, pad) => {
    if (!mine(x, y) || !offRoad(pad)(x, y) || !offWays(0.4)(x, y)) return false;
    if ([[0, 0], [1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5]].some(([a, b]) => wet(cls.nearest(x + a, y + b)))) return false;
    const span = SPANS[kind] || SPAN;
    if (poles.some(([a, b]) => { const d = Math.hypot(a - x, b - y); return d > 0.5 && d < span; })) return false;
    poles.push([x, y]);
    stood.push([x, y]);
    return true;
  };
  // A line in pieces of 4 m at most, each point on the ground; cut where it
  // runs on our road (a hedge mapped up to the kerb).
  const onGround = (pts, step, keep = () => true) => {
    const runs = [];
    let run = [];
    for (let i = 0; i + 1 < pts.length; i++) {
      const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], l = Math.hypot(x1 - x0, y1 - y0), n = Math.max(1, Math.ceil(l / step));
      for (let k = i ? 1 : 0; k <= n; k++) {
        const x = x0 + ((x1 - x0) * k) / n, y = y0 + ((y1 - y0) * k) / n;
        if (near.inside(x, y) && keep(x, y)) run.push([x, y, G.at(x, y)]);
        else { if (run.length > 1) runs.push(run); run = []; }
      }
    }
    if (run.length > 1) runs.push(run);
    return runs;
  };
  // The poles between two of a line's, a and b, its wires `high` m up at each: where they would come lowest, less than WIRE_CLEAR m over
  // the land, or the nearest to that where one may stand (free); and so on each side of it.
  const between = (a, b, high, free) => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]), spots = [];
    for (let i = 1, n = Math.ceil(l / 4); i < n; i++) {
      const t = i / n, x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t, z = G.at(x, y) - 0.1;
      spots.push({ t, at: [x, y, z], clear: high + (a[2] + (b[2] - a[2]) * t - z) * EX - 4 * SAG * l * t * (1 - t) });
    }
    const low = spots.reduce((p, q) => (q.clear < p.clear ? q : p), { clear: WIRE_CLEAR });
    const one = low.at && spots.sort((p, q) => Math.abs(p.t - low.t) - Math.abs(q.t - low.t)).find(p => free(p.at[0], p.at[1]))?.at;
    return one ? [...between(a, one, high, free), one, ...between(one, b, high, free)] : [];
  };
  for (const [kind, pts] of world.lines || []) {
    if (pts.length < 2) continue;
    const mid = pts[pts.length >> 1], dd = far2(...mid);
    if (kind === 'power_line' || kind === 'minor_line' || /lift|gondola|cable|platter|t-bar|rope/.test(kind)) {
      // Pylons where the map has its points, on the ground; not in the road.
      // A line with its points under 120 m apart hangs on poles, not on pylons.
      const at = pts.filter(([x, y]) => near.inside(x, y));
      const span = at.reduce((t, p, i) => t + (i ? Math.hypot(p[0] - at[i - 1][0], p[1] - at[i - 1][1]) : 0), 0) / Math.max(1, at.length - 1);
      const as = kind === 'power_line' && span < 120 ? 'minor_line' : kind;
      // A pylon's arms reach 10 m to each side: none over the road.
      const free = (x, y) => poleAt(x, y, as, as === 'power_line' ? 10.5 : 1.5), tops = at.filter(([x, y]) => free(x, y)).map(([x, y]) => [x, y, G.at(x, y) - 0.1]);
      // The land between two can lie higher than the map's points tell: where the wires would hang too low, one more stands.
      const hung = tops.flatMap((b, i) => (i && HANGS[as] ? [...between(tops[i - 1], b, HANGS[as], free), b] : [b]));
      if (hung.length > 1) along(ctx, as, hung, dd);
      continue;
    }
    if (dd > (kind === 'city_wall' ? DET.lines || 320 : DET.lines)) continue;
    // On no road: there is a gate there, or a gap; nor by what holds the land beside ours (sides.js).
    const keep = (x, y) => mine(x, y) && !onFace(kind, x, y) && offRoad(0.6)(x, y) && offWays(kind === 'hedge' ? 0.6 : 0.3)(x, y);
    for (const run of onGround(pts, 4, keep)) for (const part of cut(run)) along(ctx, kind, part.map(([x, y, z]) => [x, y, z - 0.1]), dd);
  }
  // Ditches, streams and canals: water on the ground, under the roads that
  // cross them; near our road in a bed (ways.js's bedAt), which it fills in part. It sees less of the sky than a lake, and lies still.
  const DITCH = GROUND[WATER][0], BANK = hex('#5d6038');
  // In a bed near ours: there it lies under the lower of its banks, o m aside.
  const small = (x, y) => !DET.rough && far2(x, y) <= DET.small - 4, lowBank = (run, i, o) => {
    const [x, y, z] = run[i], [a, b] = [run[Math.max(0, i - 1)], run[Math.min(run.length - 1, i + 1)]], by = o / (Math.hypot(b[0] - a[0], b[1] - a[1]) || 1);
    return small(x, y) ? Math.min(...[-by, by].map(e => G.at(x - (b[1] - a[1]) * e, y + (b[0] - a[0]) * e))) : z;
  };
  // Down as the land goes, but hardly up again (RISE m a m): it goes on under what lies higher there, as in a pipe.
  const RISE = 0.03, downhill = run => {
    const [first, ...rest] = run.at(-1)[2] > run[0][2] + 1 ? [...run].reverse() : run;
    let was = first;
    for (const p of rest) { p[2] = Math.min(p[2], was[2] + RISE * Math.hypot(p[0] - was[0], p[1] - was[1])); was = p; }
    return run;
  };
  // Where it ends by a road, or in the land, it goes into the ground: not where it comes out in a lake, or goes on in the next piece of the world.
  const intoPipe = run => {
    for (const [i, j] of [[0, 1], [run.length - 1, run.length - 2]]) {
      const [x, y] = [0, 1].map(a => 2 * run[i][a] - run[j][a]);
      if (!wet(cls.nearest(x, y)) && mine(x, y)) run[i][2] -= 1;
    }
    return run;
  };
  for (const [kind, pts] of world.streams || []) {
    const w = STREAMS[kind];
    if (!w || pts.length < 2 || !pts.some(([x, y]) => far2(x, y) <= DET.roads)) continue;
    // Not down the bank of a cutting of ours: there it is in a pipe.
    for (const whole of onGround(pts, 4, (x, y) => !wet(cls.nearest(x, y)) && mine(x, y) && offRoad(0.5)(x, y) && G.at(x, y) > land.at(x, y) - 1.2)) {
      for (const run of cut(intoPipe(downhill(whole.map(([x, y], i) => [x, y, lowBank(whole, i, w / 2 + 1.2)]))))) {
        const m = penAt(run[0][0], run[0][1], 'road'), bed = small(...run[run.length >> 1]), at = up => run.map(([x, y, z]) => [x, y, z + up]);
        if (!bed) m.strip(at(0.03), w + 1.2, BANK, MAT.verge);
        m.strip(at(bed ? -0.25 : 0.06), bed ? w + 1.4 : w, DITCH, WATER_MAT, 0.8);
      }
    }
  }
  Object.assign(W, { onGround, poleAt, stood });
}

// What stands along the footway of a town: letter boxes, bins, benches, tubs of flowers, racks and bollards; and in a field whose
// straw is in, its bales.
const STREET = ['waste_basket', 'planter', 'bench', 'post_box', 'planter', 'bicycle_parking', 'bollards', null];
export function furnish(W) {
  const { detail, season, ours, near, cls, road, nearRoad, deck, onRoad, inTown, mouth, bankOf, G, inHouse, offWays, stood, DET, ctx } = W;
  if (!detail) return;
  const alone = (x, y, r) => stood.every(([a, b]) => Math.abs(a - x) > r || Math.abs(b - y) > r);
  for (const e of [-1, 1]) for (let n = 10 + (e > 0 ? 7 : 0); n < road.length; n += 11 + Math.floor(hash(n * 1.3 + e) * 8)) {
    const p = road[n], side = mouth[e > 0 ? 1 : 0], o = e * (p.q.w / 2 + 1.72), x = p.x + Math.cos(p.dir) * o, y = p.y - Math.sin(p.dir) * o,
      what = STREET[Math.floor(hash(n * 7.1 + e) * STREET.length)];
    if (!what || !inTown[n] || deck[n] || onRoad[n] || !ours(p.d) || !near.inside(x, y) || [-3, -2, -1, 0, 1, 2, 3].some(k => side[n + k]) || bankOf(n, e).drop > 0.4) continue;
    if (inHouse(x, y, 0.45) || !offWays(1.2)(x, y) || nearRoad(x, y, 12).d < p.q.w / 2 + 1.4 || !alone(x, y, 2.6)) continue;
    // Its front (things.js's dir) to the road, a letter box's too.
    const dir = Math.atan2(e * Math.sin(p.dir), -e * Math.cos(p.dir)) + Math.PI / 2, spots = what === 'bollards' ? [-3, -1.5, 0, 1.5, 3] : [0];
    for (const f of spots) {
      const bx = x + Math.sin(p.dir) * f, by = y + Math.cos(p.dir) * f;
      thing(ctx, what === 'bollards' ? 'bollard' : what, bx, by, G.at(bx, by) - 0.03, 0, 0, 0, dir);
    }
    stood.push([x, y, { bollards: 3.3, bicycle_parking: 1.6, bench: 1 }[what] || 0.5]);
  }
  if (season !== 'summer' && season !== 'autumn') return;
  for (const e of [-1, 1]) for (let n = 20; n < road.length; n += 52) {
    const p = road[n], off = 14 + 26 * hash(n * 3.7 + e), k = 3 + Math.floor(hash(n * 5.9 + e) * 4), turn = hash(n + e) * Math.PI;
    if (hash(n * 2.3 + e * 1.7) > 0.3 || !ours(p.d) || inTown[n]) continue;
    for (let i = 0; i < k; i++) {
      const f = (i - k / 2) * 13 + 4 * hash(n + i), o = e * (p.q.w / 2 + off + (i % 2) * 9), x = p.x + Math.cos(p.dir) * o + Math.sin(p.dir) * f,
        y = p.y - Math.sin(p.dir) * o + Math.cos(p.dir) * f;
      if (!near.inside(x, y) || cls.nearest(x, y) !== FARM || nearRoad(x, y, 30).d < p.q.w / 2 + 6 || !offWays(3)(x, y) || inHouse(x, y, 3) || DET.furniture < off) continue;
      const lies = [[2, 0], [-2, 0], [0, 2], [0, -2]].map(([a, b]) => G.at(x + a, y + b));
      if (Math.max(...lies) - Math.min(...lies) < 0.5) thing(ctx, 'bale', x, y, G.at(x, y) - 0.05, 0, 0, 0, turn + i);
    }
  }
}

// What its country sets beside our road: lamps, posts, kerbs, wires.
export function drawRoadside(W) {
  const { world, detail, ours, C, road, nearRoad, deck, rimAt, G, penAt, fitAt, onRoad, inTown, mouth, bankOf, facing, inHouse, offWays, known, ctx, rails, beside, poleAt,
    stood } = W;
  // Lamps along our road: in town every 32 m, on a bridge each side every
  // 36 m; not where the map has its own lamps.
  if (detail > 0) {
    const lamps = (world.points || []).filter(([k]) => k === 'street_lamp');
    const mapped = (x, y) => lamps.some(([, lx, ly]) => Math.abs(lx - x) < 25 && Math.abs(ly - y) < 25);
    let next = 0;
    for (let n = 0; n < road.length; n++) {
      const p = road[n];
      if (p.d < next || onRoad[n]) continue;
      if (known(p.x, p.y)?.dark) { next = p.d + 100; continue; }
      if (deck[n]) {
        next = p.d + 36;
        for (const e of [-1, 1]) {
          if (!ours(p.d)) break;
          const at = rimAt(n, e, -0.3);
          stood.push(at);
          lamp(fitAt(p.x, p.y, p.z), ...at, p.z, Math.atan2(e * Math.sin(p.dir), -e * Math.cos(p.dir)) + Math.PI / 2, C.lamp);
        }
        continue;
      }
      if (!inTown[n] || mapped(p.x, p.y) || [-3, 0, 3].some(k => mouth[1][n + k])) continue;
      next = p.d + 32;
      const o = p.q.w / 2 + 0.7, x = p.x + Math.cos(p.dir) * o, y = p.y - Math.sin(p.dir) * o;
      if (inHouse(x, y, 0.5) || !ours(p.d) || !offWays(0.3)(x, y)) continue;
      const z = G.at(x, y) - 0.05;
      stood.push([x, y]);
      lamp(fitAt(x, y, z), x, y, z, facing(x, y, 6), C.lamp);
    }
  }
  // What its country sets beside our road (looks.js), near only: out of
  // town a post every 50 m each side where the road has edge lines, or
  // those of its stretch (stretches.js); in town poles with wires on the far
  // side from the lamps.
  if (detail > 0) {
    const theirs = C.posts && { c: C.posts[0], band: C.posts[1], high: C.posts[2], every: 50 };
    let next = 0;
    for (let n = 0, last = [null, null]; n < road.length; n++) {
      const p = road[n], own = p.has.posts, posts = own || (p.q.edge && theirs);
      if (!posts || inTown[n] || deck[n] || onRoad[n]) { last = [null, null]; continue; }
      if (p.d < next) continue;
      next = p.d + posts.every;
      for (const e of [0, 1]) {
        const s = e ? 1 : -1, was = last[e];
        last[e] = null;
        if (!ours(p.d) || mouth[e][n] || (own ? rails[e][n] > 0 : bankOf(n, s).drop > 0.7)) continue;
        const o = s * (p.q.w / 2 + 1.1), x = p.x + Math.cos(p.dir) * o, y = p.y - Math.sin(p.dir) * o, z = G.at(x, y) - 0.05, D = penAt(x, y, 'deco');
        // Not in a bank or a face, nor down one.
        if (own && (beside[n][e]?.h > 0.6 || Math.abs(z - p.z) > 1)) continue;
        stood.push([x, y]);
        D.box(x, y, z, 0.12, 0.12, posts.high, 0, hex(posts.c), null);
        if (posts.band) for (let k = 0.72; k > 0 && (own || k === 0.72); k -= 0.28) D.box(x, y, z + posts.high * k, 0.13, 0.13, posts.high * 0.14, 0, hex(posts.band), null);
        if (!posts.wire) continue;
        last[e] = [x, y, z];
        if (was) for (const up of [0.5, 0.92]) D.ribbon([was, last[e]].map(([a, b, c]) => [a, b, c + posts.high * up]), 0.025, WIRE);
      }
    }
    if (C.wires) {
      let run = [];
      const hang = () => { if (run.length > 1) along(ctx, 'minor_line', run, 0); run = []; };
      next = 0;
      for (let n = 0; n < road.length; n++) {
        const p = road[n];
        if (p.d < next) continue;
        next = p.d + 35;
        // 2.2 m off the edge: its cross-arm (0.8 m) not over the road.
        const o = -(p.q.w / 2 + 2.2), x = p.x + Math.cos(p.dir) * o, y = p.y - Math.sin(p.dir) * o;
        if (!inTown[n] || deck[n] || onRoad[n] || !ours(p.d) || inHouse(x, y, 0.5)) { hang(); continue; }
        if (!poleAt(x, y, 'minor_line', 1.5)) { next = p.d + 5; continue; } // the wires hang on to one a little further
        // In a bend the wires would cut over the road, and none hang 70 m free: a new run from here.
        const last = run.at(-1), k = last ? Math.ceil(Math.hypot(x - last[0], y - last[1]) / 2) : 0;
        const over = Array.from({ length: Math.max(0, k - 1) }, (_, i) => (i + 1) / k).some(t => {
          const hit = nearRoad(last[0] + (x - last[0]) * t, last[1] + (y - last[1]) * t, 12);
          return hit.n >= 0 && hit.d < road[hit.n].q.w / 2 + 0.5;
        });
        if (over || k > 35) hang();
        run.push([x, y, G.at(x, y) - 0.1]);
      }
      hang();
    }
  }
}
