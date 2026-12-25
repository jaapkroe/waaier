// What stands along the road in the 3D world (scenery.js; things.js draws
// it): street furniture, lines of the map, lamps, posts and kerbs.
import { along, HANGS, lamp, SAG, thing } from '../things.js';
import { FARM, PAINT_MAT } from './land.js';
import { EX, REACH, ROAD_STEP } from './levels.js';
import { hash, hex } from './maths.js';

const WIRE = hex('#8b8f90');
const SPANS = { power_line: 60 }, SPAN = 25; // m between two pylons, two poles, at least: the map has every one within a substation
const WIRE_CLEAR = 5.5; // m over the land: none of the map's wires hangs lower
const OVER_US = 4.5; // m over our road: where wires would hang lower, as the land lies otherwise than the map has it, there are none
const ARMS = { power_line: 10.5, minor_line: 1.5 }, LIFT_ARM = 3.2; // m to each side that a pylon, a pole and a lift's mast reach: none over the road
const SCRAP = 12; // m long: a shorter wall of the map holds nothing up

// What stands on its own: street furniture, towers, monuments.
// A wind turbine of which the map has no height, with so many houses within 200 m, is no tall one: how high it is, m, its blades with it.
const AMONG = 5, SMALL_MILL = 14;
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
    const small = kind === 'wind_turbine' && !ht && world.houses.filter(h => Math.hypot(h[0] - x, h[1] - y) < 200).length >= AMONG;
    thing(ctx, kind, x, y, G.at(x, y) - 0.05, small ? SMALL_MILL : ht, more, far2(x, y), facing(x, y));
  }
  // Monuments of the places list, without a building of their own.
  for (const [x, y, kind] of world.pois || []) {
    if (kind === 'monument' && near.inside(x, y) && mine(x, y) && !inHouse(x, y) && nearRoad(x, y, 10).d > 6) {
      thing(ctx, 'monument', x, y, G.at(x, y) - 0.05, 0, 0, far2(x, y), facing(x, y));
    }
  }
}

// What runs along a line of the map: wires, hedges, walls.
export function drawAlong(W) {
  const { world, DET, mine, near, cls, road, wet, G, cut, far2, offRoad, offWays, onFace, land, ctx } = W;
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
  // A line in pieces of `step` m at most, each point on the ground; cut to a metre where it may not be (keep: a hedge mapped up to the kerb).
  const onGround = (pts, step, keep = () => true) => {
    const runs = [];
    let run = [], last = null;
    const put = p => { run.push([...p, G.at(...p)]); last = null; }, end = () => { if (last) put(last); if (run.length > 1) runs.push(run); run = []; };
    for (let i = 0; i + 1 < pts.length; i++) {
      const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], l = Math.hypot(x1 - x0, y1 - y0), n = Math.max(1, Math.ceil(l / step)), fine = Math.max(1, Math.round(l / n));
      for (let k = i ? 1 : 0; k <= n * fine; k++) {
        const p = [x0 + ((x1 - x0) * k) / (n * fine), y0 + ((y1 - y0) * k) / (n * fine)];
        if (!near.inside(...p) || !keep(...p)) end(); else if (k % fine === 0 || !run.length) put(p); else last = p;
      }
    }
    end();
    return runs;
  };
  // Hangs a line's wires from pole a to pole b, `high` m up at each, onto the last of runs: with one more where they would come lowest,
  // less than WIRE_CLEAR m over the land, or the nearest to that where one may stand (free); and so on each side of it.
  const clearOf = offRoad(0), hang = (runs, a, b, high, free) => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]), spots = [];
    for (let i = 1, n = Math.ceil(l / 4); i < n; i++) {
      const t = i / n, x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t, z = G.at(x, y) - 0.1;
      spots.push({ t, at: [x, y, z], clear: high + (a[2] + (b[2] - a[2]) * t - z) * EX - 4 * SAG * l * t * (1 - t) });
    }
    const low = spots.reduce((p, q) => (q.clear < p.clear ? q : p), { clear: WIRE_CLEAR });
    const one = low.at && [...spots].sort((p, q) => Math.abs(p.t - low.t) - Math.abs(q.t - low.t)).find(p => free(p.at[0], p.at[1]))?.at;
    if (one) { hang(runs, a, one, high, free); hang(runs, one, b, high, free); return; }
    if (spots.some(p => p.clear < OVER_US && !clearOf(p.at[0], p.at[1]))) runs.push([]);
    runs.at(-1).push(b);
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
      const free = (x, y) => poleAt(x, y, as, ARMS[as] || LIFT_ARM), tops = at.filter(([x, y]) => free(x, y)).map(([x, y]) => [x, y, G.at(x, y) - 0.1]);
      // The land between two can lie higher than the map's points tell.
      const runs = [tops.slice(0, 1)];
      for (let i = 1; i < tops.length; i++) if (HANGS[as]) hang(runs, tops[i - 1], tops[i], HANGS[as], free); else runs[0].push(tops[i]);
      for (const run of runs) if (run.length > 1) along(ctx, as, run, dd);
      continue;
    }
    if (dd > (kind === 'city_wall' ? DET.lines || 320 : DET.lines)) continue;
    // On no road: there is a gate there, or a gap; nor by what holds the land beside ours (sides.js).
    const keep = (x, y) => mine(x, y) && !onFace(kind, x, y) && offRoad(0.6)(x, y) && offWays(kind === 'hedge' ? 0.6 : 0.3)(x, y);
    // Of a wall no scrap by itself, as short as that on the map or left so between two gaps.
    const long = run => run.reduce((sum, p, i) => sum + (i && Math.hypot(p[0] - run[i - 1][0], p[1] - run[i - 1][1])), 0);
    for (const run of onGround(pts, 4, keep)) if (!/wall/.test(kind) || long(run) >= SCRAP) {
      for (const part of cut(run)) along(ctx, kind, part.map(([x, y, z]) => [x, y, z - 0.1]), dd);
    }
  }
  Object.assign(W, { onGround, poleAt, stood });
}

// What stands along the footway of a town: letter boxes, bins, benches, tubs of flowers, racks and bollards; and in a field whose
// straw is in, its bales.
const STREET = ['waste_basket', 'planter', 'bench', 'post_box', 'planter', 'bicycle_parking', 'bollards', null];
export function furnish(W) {
  const { detail, season, ours, near, cls, road, nearRoad, deck, onRoad, inTown, mouth, bankOf, G, inHouse, offWays, stood, DET, ctx, parts } = W;
  if (!detail) return;
  const alone = (x, y, r) => stood.every(([a, b]) => Math.abs(a - x) > r || Math.abs(b - y) > r);
  const next = (i, e) => i + 11 + Math.floor(hash(i * 1.3 + e) * 8);
  for (const { n: first, to } of parts) for (const e of [-1, 1]) for (let i = 10 + (e > 0 ? 7 : 0), n; (n = i + first - road[first].no) <= to; i = next(i, e)) {
    if (n < first + 3) continue;
    const p = road[n], side = mouth[e > 0 ? 1 : 0], o = e * (p.q.w / 2 + 1.72), x = p.x + Math.cos(p.dir) * o, y = p.y - Math.sin(p.dir) * o,
      what = STREET[Math.floor(hash(i * 7.1 + e) * STREET.length)];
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
  for (const { n: first, to } of parts) for (const e of [-1, 1]) for (let m = 20, n; (n = m + first - road[first].no) <= to; m += 52) {
    if (n < first) continue;
    const p = road[n], off = 14 + 26 * hash(m * 3.7 + e), k = 3 + Math.floor(hash(m * 5.9 + e) * 4), turn = hash(m + e) * Math.PI;
    if (hash(m * 2.3 + e * 1.7) > 0.3 || !ours(p.d) || inTown[n]) continue;
    for (let i = 0; i < k; i++) {
      const f = (i - k / 2) * 13 + 4 * hash(m + i), o = e * (p.q.w / 2 + off + (i % 2) * 9), x = p.x + Math.cos(p.dir) * o + Math.sin(p.dir) * f,
        y = p.y - Math.sin(p.dir) * o + Math.cos(p.dir) * f;
      if (!near.inside(x, y) || cls.nearest(x, y) !== FARM || nearRoad(x, y, 30).d < p.q.w / 2 + 6 || !offWays(3)(x, y) || inHouse(x, y, 3) || DET.furniture < off) continue;
      const lies = [[2, 0], [-2, 0], [0, 2], [0, -2]].map(([a, b]) => G.at(x + a, y + b));
      if (Math.max(...lies) - Math.min(...lies) < 0.5) thing(ctx, 'bale', x, y, G.at(x, y) - 0.05, 0, 0, 0, turn + i);
    }
  }
}

// What its country sets beside our road: lamps, posts, kerbs, wires.
export function drawRoadside(W) {
  const { world, detail, ours, C, road, nearRoad, deck, rimAt, G, penAt, fitAt, onRoad, inTown, mouth, bankOf, facing, inHouse, offWays, ridden, known, ctx, rails, beside, poleAt,
    stood } = W, others = offWays(0.3), mine = offWays(0.3, ridden), clear = (x, y) => others(x, y) && mine(x, y); // of every road, ours too
  // Lamps along our road: in town, and where a stretch has them (stretches.js), every 32 m, on a bridge each side every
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
      if (!(inTown[n] || p.has.lamps) || mapped(p.x, p.y) || [-3, 0, 3].some(k => mouth[1][n + k])) continue;
      next = p.d + 32;
      const o = p.q.w / 2 + 0.7, x = p.x + Math.cos(p.dir) * o, y = p.y - Math.sin(p.dir) * o;
      if (inHouse(x, y, 0.5) || !ours(p.d) || !clear(x, y)) continue;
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
        if (!clear(x, y) || (own && (beside[n][e]?.h > 0.6 || Math.abs(z - p.z) > 1))) continue;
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
        if (!inTown[n] || deck[n] || onRoad[n] || !ours(p.d) || inHouse(x, y, 0.5) || !mine(x, y)) { hang(); continue; }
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
