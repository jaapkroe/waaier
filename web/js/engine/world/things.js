// What stands along the road in the 3D world (scenery.js; things.js draws
// it): street furniture, lines of the map, streams, lamps, posts and kerbs.
import { covers } from '../paving.js';
import { along, lamp, thing } from '../things.js';
import { GROUND, PAINT_MAT, PAVED, TOWN, WATER } from './land.js';
import { RAIL_DECK, REACH } from './levels.js';
import { hex, toLine } from './maths.js';

// What stands on its own: street furniture, towers, monuments.
export function drawPoints(W) {
  const { world, detail, ours, mine, phase, near, road, nearRoad, deck, G, penAt, far2, facing, inHouse, ctx } = W;
  phase('things');
  // Street furniture, towers, wind turbines, monuments; a zebra where one
  // crosses our road.
  const ZEBRA = hex('#f2f2ee');
  for (const [kind, x, y, ht = 0, more = 0] of world.points || []) {
    if (!near.inside(x, y)) continue;
    const hit = nearRoad(x, y, 30), p = hit.n >= 0 ? road[hit.n] : null;
    if (kind === 'crossing') {
      if (!p || hit.d > p.q.w / 2 || p.q.w < 5 || deck[hit.n] || detail === 0 || !ours(p.d)) continue;
      const m = penAt(p.x, p.y, 'mark'), ca = Math.cos(p.dir), sa = Math.sin(p.dir), fx = Math.sin(p.dir), fy = Math.cos(p.dir);
      for (let o = -p.q.w / 2 + 0.5; o < p.q.w / 2 - 0.4; o += 1.0) {
        const at3 = (a, f) => [p.x + ca * a + fx * f, p.y - sa * a + fy * f, p.z + 0.01];
        m.face([at3(o, -1.5), at3(o + 0.5, -1.5), at3(o + 0.5, 1.5), at3(o, 1.5)], ZEBRA, p.up, PAINT_MAT);
      }
      continue;
    }
    // In the road, the map's few metres off; a big one as far as it reaches.
    if (p && hit.d < p.q.w / 2 + (REACH[kind] || 0.4)) continue;
    // On a roof, or a church's own tower: left out. But a wind turbine's
    // foot is mapped as a building of its own.
    const tall = kind === 'wind_turbine' || kind === 'water_tower' || kind === 'lighthouse' || ht >= 40;
    if ((!tall && inHouse(x, y, 0.5)) || !mine(x, y)) continue;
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
  const { world, DET, mine, near, cls, road, nearRoad, wet, G, penAt, cut, far2, sides, ways, boxOf, allKerbs, ctx } = W;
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
  const offRoad = pad => (x, y) => { const h2 = nearRoad(x, y, 12); return h2.n < 0 || h2.d > road[h2.n].q.w / 2 + pad; };
  // Whether (x, y) lies pad m or more off the map's other roads: their
  // bands and the kerbs of their junctions, filed in squares of BIN m.
  const BIN = 32, filed = new Map(), decks = new Map();
  const file = (box, s, at = filed) => {
    for (let i = Math.floor(box[0] / BIN); i <= Math.floor(box[2] / BIN); i++) for (let j = Math.floor(box[1] / BIN); j <= Math.floor(box[3] / BIN); j++) {
      (at.get(i * 65536 + j) || at.set(i * 65536 + j, []).get(i * 65536 + j)).push(s);
    }
  };
  for (const w of ways) if (!w.gone) for (let i = 1; i < w.pts.length; i++) file(boxOf(w.pts.slice(i - 1, i + 1), w.r.hw), [w.pts[i - 1], w.pts[i], w.r.hw]);
  for (const k of allKerbs) {
    file(k.box, k);
    k.ring.forEach((p, i) => file(boxOf([p, k.ring[(i + 1) % k.ring.length]], 0), [p, k.ring[(i + 1) % k.ring.length], 0]));
  }
  // The map's bridges, the same way: nothing grows through their decks; nor
  // on a railway, on a bridge or not (RAIL_DECK wide).
  for (const r of sides) if (r.bridge === 1) for (const { i, j } of r.runs) for (let t = i + 1; t <= j; t++) {
    const seg = [[r.P[t - 1].x, r.P[t - 1].y], [r.P[t].x, r.P[t].y]];
    file(boxOf(seg, r.hw), [...seg, r.hw], decks);
  }
  for (const [, pts] of world.rails || []) for (let i = 1; i < pts.length; i++) {
    file(boxOf(pts.slice(i - 1, i + 1), RAIL_DECK[0] / 2), [pts[i - 1], pts[i], RAIL_DECK[0] / 2], decks);
  }
  const offWays = (pad, at = filed) => (x, y) => {
    for (let i = Math.floor((x - pad) / BIN); i <= Math.floor((x + pad) / BIN); i++) for (let j = Math.floor((y - pad) / BIN); j <= Math.floor((y + pad) / BIN); j++) {
      for (const s of at.get(i * 65536 + j) || []) {
        if (s.shape ? x > s.box[0] && x < s.box[2] && y > s.box[1] && y < s.box[3] && covers([s.shape], x, y) : toLine(x, y, s[0], s[1]) < s[2] + pad) return false;
      }
    }
    return true;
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
      const tops = at.filter(([x, y]) => mine(x, y) && offRoad(as === 'power_line' ? 10.5 : 1.5)(x, y)).map(([x, y]) => [x, y, G.at(x, y) - 0.1]);
      if (tops.length > 1) along(ctx, as, tops, dd);
      continue;
    }
    if (dd > (kind === 'city_wall' ? DET.lines || 320 : DET.lines)) continue;
    // A hedge, as what grows, on no road at all.
    const keep = (x, y) => mine(x, y) && offRoad(0.6)(x, y) && (kind !== 'hedge' || offWays(0.6)(x, y));
    for (const run of onGround(pts, 4, keep)) for (const part of cut(run)) along(ctx, kind, part.map(([x, y, z]) => [x, y, z - 0.1]), dd);
  }
  // Ditches, streams and canals: water on the ground, under the roads that cross them.
  const DITCH = GROUND[WATER][0], BANK = hex('#7e9f63');
  for (const [kind, pts] of world.streams || []) {
    const w = { stream: 2.2, ditch: 1.6, drain: 1.3, canal: 5 }[kind];
    if (!w || pts.length < 2 || !pts.some(([x, y]) => far2(x, y) <= DET.roads)) continue;
    for (const whole of onGround(pts, 4, (x, y) => !wet(cls.nearest(x, y)) && mine(x, y) && offRoad(0.2)(x, y))) for (const run of cut(whole)) {
      const m = penAt(run[0][0], run[0][1], 'road');
      m.strip(run.map(([x, y, z]) => [x, y, z - 0.02]), w + 1.2, BANK);
      m.strip(run.map(([x, y, z]) => [x, y, z + 0.0]), w, DITCH);
    }
  }
  Object.assign(W, { onGround, offRoad, decks, file, offWays });
}

// What its country sets beside our road: lamps, posts, kerbs, wires.
export function drawRoadside(W) {
  const { world, detail, ours, C, cls, road, nearRoad, deck, edgeOf, G, penAt, onRoad, mouth, facing, inHouse, ctx } = W;
  // Where our road runs through town: town or paved land round it.
  const town = (x, y) => {
    let n = 0;
    for (const [a, b] of [[0, 0], [15, 0], [-15, 0], [0, 15], [0, -15]]) {
      const k = cls.nearest(x + a, y + b);
      if (k === TOWN || k === PAVED) n++;
    }
    return n >= 3;
  };
  const inTown = road.map(p => town(p.x, p.y));
  const stood = []; // [x, y, r] of the lamps, posts, poles and trees set below: no car or person stands in one
  // Lamps along our road: in town every 32 m, on a bridge each side every
  // 36 m; not where the map has its own lamps.
  if (detail > 0) {
    const lamps = (world.points || []).filter(([k]) => k === 'street_lamp');
    const mapped = (x, y) => lamps.some(([, lx, ly]) => Math.abs(lx - x) < 25 && Math.abs(ly - y) < 25);
    let next = 0;
    for (let n = 0; n < road.length; n++) {
      const p = road[n];
      if (p.d < next || onRoad[n]) continue;
      if (deck[n]) {
        next = p.d + 36;
        for (const e of [-1, 1]) {
          if (!ours(p.d)) break;
          const o = edgeOf(n, e) - 0.3;
          stood.push([p.x + Math.cos(p.dir) * o * e, p.y - Math.sin(p.dir) * o * e]);
          lamp(penAt(p.x, p.y, 'deco', p.z), p.x + Math.cos(p.dir) * o * e, p.y - Math.sin(p.dir) * o * e, p.z,
            Math.atan2(e * Math.sin(p.dir), -e * Math.cos(p.dir)) + Math.PI / 2, C.lamp);
        }
        continue;
      }
      if (!inTown[n] || mapped(p.x, p.y)) continue;
      next = p.d + 32;
      const o = p.q.w / 2 + 0.7, x = p.x + Math.cos(p.dir) * o, y = p.y - Math.sin(p.dir) * o;
      if (inHouse(x, y, 0.5) || !ours(p.d)) continue;
      const z = G.at(x, y) - 0.05;
      stood.push([x, y]);
      lamp(penAt(x, y, 'deco', z), x, y, z, facing(x, y, 6), C.lamp);
    }
  }
  // What its country sets beside our road (looks.js), near only: out of
  // town a post every 50 m each side where the road has edge lines; in
  // town a kerb, and poles with wires on the far side from the lamps.
  if (detail > 0) {
    const [pc, band, ph] = C.posts || [];
    let next = 0;
    if (pc) for (let n = 0; n < road.length; n++) {
      const p = road[n];
      if (p.d < next || !p.q.edge || inTown[n] || deck[n] || onRoad[n]) continue;
      next = p.d + 50;
      for (const e of [-1, 1]) {
        if (!ours(p.d)) break;
        if (mouth[e > 0 ? 1 : 0][n]) continue;
        const o = e * (p.q.w / 2 + 1.1), x = p.x + Math.cos(p.dir) * o, y = p.y - Math.sin(p.dir) * o, z = G.at(x, y) - 0.05, D = penAt(x, y, 'deco');
        stood.push([x, y]);
        D.box(x, y, z, 0.12, 0.12, ph, 0, hex(pc), null);
        D.box(x, y, z + ph * 0.72, 0.13, 0.13, ph * 0.14, 0, hex(band), null);
      }
    }
    if (C.kerb) for (let n = 0; n + 1 < road.length; n++) {
      if (!inTown[n] || deck[n] || onRoad[n] || !ours(road[n].d)) continue;
      const A = road[n], B = road[n + 1], c = hex(C.kerb[n % C.kerb.length]), D = penAt(A.x, A.y, 'deco');
      const at = (p, o, dz) => [p.x + Math.cos(p.dir) * o, p.y - Math.sin(p.dir) * o, p.z + dz];
      for (const e of [-1, 1]) {
        if (mouth[e > 0 ? 1 : 0][n] || mouth[e > 0 ? 1 : 0][n + 1]) continue;
        const wa = e * A.q.w / 2, wb = e * B.q.w / 2;
        D.face([at(A, wa, 0.15), at(B, wb, 0.15), at(B, wb + e * 0.3, 0.15), at(A, wa + e * 0.3, 0.15)], c, [0, 0, 1]);
        D.face([at(A, wa, 0), at(B, wb, 0), at(B, wb, 0.15), at(A, wa, 0.15)], c, [-e * Math.cos(A.dir), e * Math.sin(A.dir), 0]);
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
        const by = nearRoad(x, y, 12);
        if (!inTown[n] || deck[n] || onRoad[n] || !ours(p.d) || inHouse(x, y, 0.5) || (by.n >= 0 && by.d < road[by.n].q.w / 2 + 1.5)) { hang(); continue; }
        // In a bend the wires would cut over the road: a new run from here.
        const last = run.at(-1), k = last ? Math.ceil(Math.hypot(x - last[0], y - last[1]) / 2) : 0;
        const over = Array.from({ length: Math.max(0, k - 1) }, (_, i) => (i + 1) / k).some(t => {
          const hit = nearRoad(last[0] + (x - last[0]) * t, last[1] + (y - last[1]) * t, 12);
          return hit.n >= 0 && hit.d < road[hit.n].q.w / 2 + 0.5;
        });
        if (over) hang();
        run.push([x, y, G.at(x, y) - 0.1]);
        stood.push([x, y]);
      }
      hang();
    }
  }
  Object.assign(W, { inTown, stood });
}
