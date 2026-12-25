// The railways of the 3D world (scenery.js).
import { DRIVES } from '../actors.js';
import { FRONTS, thing } from '../things.js';
import { lookOf } from './classes.js';
import { MAT } from './land.js';
import { EX, LINES, RAIL_CLEAR, RAIL_DECK, RAIL_GRADE } from './levels.js';
import { cellKey, hex, spot, toLine } from './maths.js';
import { lifted, overAt, piers, runOf } from './over.js';

// m a railway climbs in a metre at most; one of another class (a funicular, a tram) climbs as the land does.
const CLIMBS = { standard_gauge: 0.04, light_rail: 0.07, narrow_gauge: 0.15 };
const HILL = 15, MOUTH = 4; // m of land over it: with so much somewhere it is in a tunnel there, from where it has MOUTH over it
const ON = 300;             // m: a tunnel goes on under the houses that stand on its line, each no further than this from the last
const CRUMB = 1;            // m: a point of its line nearer than this to its end is left out
const BED = 1.7;            // m from its middle to the edge of its ballast

// The railways as they lie (W.tracks: {kind, pts, bridge, gone, mouths}), of the map's (world.rails). The worlds do not say where one is in
// a tunnel, or out of use: a tunnel is where the land goes up as no railway can, and on from there under the houses (ON); it is left out, its
// ends in mouths, each [x, y] on into the hill. So is the monorail of a vineyard, a thin rail on posts between the vines. Of the class 'unknown'
// are those lifted, closed or still to be built (Overture's flags say so): of them only the bridges stand, and the banks up to those (gone).
export function layTracks(W) {
  const { world, near } = W, tracks = [], CELL = 64;
  // Where the map cuts one it can have a point a hand from its end, which gives that no way to go: that point is none.
  const lines = (world.rails || []).filter(([kind, pts]) => pts.length > 1 && kind !== 'monorail').map(([kind, pts, ...rest]) => {
    const far = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) > CRUMB;
    return [kind, pts.filter((p, i) => !i || i === pts.length - 1 || (far(p, pts[0]) && far(p, pts.at(-1)))), ...rest];
  });
  // Whether a house of the map's stands on (x, y).
  let homes = null;
  const housed = (x, y) => {
    if (!homes) {
      homes = new Map();
      for (const h of world.houses || []) { const k = cellKey(Math.floor(h[0] / CELL), Math.floor(h[1] / CELL)); (homes.get(k) || homes.set(k, []).get(k)).push(h); }
    }
    const i = Math.floor(x / CELL), j = Math.floor(y / CELL);
    for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) for (const [hx, hy, len, wid, ang] of homes.get(cellKey(a, b)) || []) {
      const u = x - hx, v = y - hy, ca = Math.cos(ang), sa = Math.sin(ang);
      if (Math.abs(u * ca + v * sa) < len / 2 && Math.abs(v * ca - u * sa) < wid / 2) return true;
    }
    return false;
  };
  const ends = new Set(lines.filter(r => r[2]).flatMap(([, pts]) => [spot(pts[0]), spot(pts.at(-1))]));
  for (const [kind, pts, bridge] of lines) {
    const gone = kind === 'unknown', climb = CLIMBS[kind];
    if (gone && !bridge && !ends.has(spot(pts[0])) && !ends.has(spot(pts.at(-1)))) continue;
    if (bridge || !climb) { tracks.push({ kind, pts, bridge: !!bridge, gone, mouths: [] }); continue; }
    const run = runOf(pts, () => 0), land = run.map(([x, y]) => (near.inside(x, y) ? near.at(x, y) : Infinity)), low = [...land], k = run.length - 1;
    for (let i = 1; i <= k; i++) low[i] = Math.min(low[i], low[i - 1] + climb * (run[i][3] - run[i - 1][3]));
    for (let i = k - 1; i >= 0; i--) low[i] = Math.min(low[i], low[i + 1] + climb * (run[i + 1][3] - run[i][3]));
    const over = land.map((z, i) => (z < Infinity ? z - low[i] : 0)), way = (i, j) => run.slice(i, j).map(p => p.slice(0, 2));
    let from = 0;
    const lay = (to, mouths) => {
      if (to - from > 1) tracks.push({ kind, pts: run.slice(from, to).filter((p, i, all) => p[4] || !i || i === all.length - 1), bridge: false, gone, mouths });
    };
    let before = [];
    for (let i = 0; i <= k; i++) {
      if (over[i] <= MOUTH) continue;
      let j = i;
      while (j < k && over[j + 1] > MOUTH) j++;
      if (Math.max(...over.slice(i, j + 1)) > HILL) {
        // On under the houses, either way.
        for (let t = i - 1; t >= from && run[i][3] - run[t][3] < ON; t--) if (housed(run[t][0], run[t][1])) i = t;
        for (let t = j + 1; t <= k && run[t][3] - run[j][3] < ON; t++) if (housed(run[t][0], run[t][1])) j = t;
        lay(i, [...before, way(Math.max(0, i - 1), j + 1)]);
        before = [way(i, Math.min(k, j + 1) + 1).reverse()];
        from = j + 1;
      }
      i = j;
    }
    lay(k + 1, before);
  }
  Object.assign(W, { tracks });
}

// Whether the bed of a railway at (x, y) lies off our road.
const offOurs = ({ road, nearRoad }, x, y) => {
  const { n, d } = nearRoad(x, y, 12), p = road[n];
  return !p || d > p.q.w / 2 + BED;
};

// Where those cross ours level (W.crossings): the place, how square it is (cos), and the line of the track over it (run), from where its bed
// is off ours to there on the other side. There our sides open as at a street's mouth, with no wall or kerb over the track.
export function crossRails(W) {
  const { tracks, road, nearRoad, deck, onRoad, mouth } = W, crossings = [];
  for (const { kind, pts, bridge, gone } of tracks) {
    if (bridge || gone) continue;
    const line = runOf(pts, () => 0);
    let last = null;
    for (const [i, [x, y]] of line.entries()) {
      const { n } = nearRoad(x, y, 12), p = road[n], off = p && (x - p.x) * p.ca - (y - p.y) * p.sa, a = last;
      last = p && { x, y, n, off };
      // From the last point on one side of ours to this one on the other.
      if (!a || !last || !a.off || a.off * off > 0 || Math.abs(n - a.n) > 8 || deck[n] || onRoad[n]) continue;
      const l = Math.hypot(x - a.x, y - a.y) || 1, ux = (x - a.x) / l, uy = (y - a.y) / l, cos = Math.abs(ux * p.ca - uy * p.sa);
      if (cos < 0.35) continue; // it runs along ours
      const t = (l * Math.abs(a.off)) / Math.max(0.01, Math.abs(a.off) + Math.abs(off)), at = { x: a.x + ux * t, y: a.y + uy * t, ux, uy, cos, kind, n };
      let [i0, i1] = [i - 1, i];
      while (i0 > 0 && !offOurs(W, line[i0][0], line[i0][1])) i0--;
      while (i1 < line.length - 1 && !offOurs(W, line[i1][0], line[i1][1])) i1++;
      at.run = line.slice(i0, i1 + 1).map(q => q.slice(0, 2));
      crossings.push(at);
      for (let k = Math.max(0, n - 12); k < Math.min(road.length, n + 13); k++) for (const e of [0, 1]) {
        const o = (e ? 1 : -1) * (road[k].q.w / 2), dx = road[k].x + road[k].ca * o - at.x, dy = road[k].y - road[k].sa * o - at.y;
        if (Math.abs(dx * uy - dy * ux) < BED + 1.3) mouth[e][k] = 1;
      }
    }
  }
  Object.assign(W, { crossings });
}

// The railways, their bridges and their banks.
export function drawRails(W) {
  const { tracks, crossings, detail, DET, mine, C, near, road, nearRoad, surface, G, blockAt, meshOf, grow, penAt, cut, far2, colour, onGround, offRoad, offWays, decks,
    known, riding, world, ctx } = W;
  // Railways: a bed of ballast, two rails, and masts for the wires in the
  // Netherlands. Over a bridge on a deck on piers, at heights straight from
  // end to end; one over our road RAIL_CLEAR m clear of it, and the railway
  // beside it up to that at 1 in RAIL_GRADE, on a bank.
  const BALLAST = hex('#8f877b'), RAILC = hex('#5a5550'), GROWN = hex('#6d7440'), [DW, DH] = RAIL_DECK;
  // The bridges first: where one ends raised for ours, the railway on rises to it.
  const rails = [...tracks].sort((a, b) => b.bridge - a.bridge), raised = new Map();
  // The bridges that go over ours, and those that go on from them: one that only begins beside our road lies as the map has it.
  const bridges = rails.filter(r => r.bridge).map(r => r.pts), over = bridges.filter(pts => overAt(W, pts) >= 0), ends = pts => [spot(pts[0]), spot(pts.at(-1))];
  for (const pts of over) over.push(...bridges.filter(q => !over.includes(q) && ends(q).some(e => ends(pts).includes(e))));
  // Whether one of those runs on at the end p of this one.
  const onward = ([x, y], own) => tracks.some(({ pts }) => pts !== own && pts.some((b, i) => i && toLine(x, y, pts[i - 1], b) < 1.5));
  // Points o m to the left of a line's, dz up.
  const offset = (P, o, dz = 0) => P.map((p, i) => {
    const q = P[Math.min(P.length - 1, i + 1)], b = P[Math.max(0, i - 1)], dx = q[0] - b[0], dy = q[1] - b[1], l = Math.hypot(dx, dy) || 1;
    return [p[0] - (dy / l) * o, p[1] + (dx / l) * o, p[2] + dz];
  });
  // Its bed lies beside our road, not on it: a point of a railway along it is moved to its edge, and one that crosses it goes straight on
  // and stops there.
  const beside = ([x, y], dx, dy) => {
    const { n, d } = nearRoad(x, y, 12), p = road[n], need = p && p.q.w / 2 + BED + 0.2;
    if (!p || d >= need || d < need - 2 || Math.abs(dx * p.sa + dy * p.ca) < 0.9) return [x, y];
    if (crossings.some(c => Math.hypot(c.x - x, c.y - y) < (need + 1) / c.cos)) return [x, y];
    return [p.x + ((x - p.x) * need) / d, p.y + ((y - p.y) * need) / d];
  };
  const clear = (x, y) => offOurs(W, x, y);
  for (const { pts, bridge, gone, mouths } of rails) {
    let runs;
    if (bridge) {
      // Along the map's points, at heights straight from those of its ends;
      // between them a point each 2 m, to find where it crosses ours.
      const run = runOf(pts, (x, y) => G.at(x, y)), k = run.length - 1;
      if (!(run[k][3] >= 1)) continue;
      const up = !over.includes(pts) ? run : lifted(W, run, () => RAIL_CLEAR, DH, RAIL_GRADE);
      if (up[0][2] > run[0][2]) raised.set(spot(pts[0]), up[0][2]);
      if (up[k][2] > run[k][2]) raised.set(spot(pts.at(-1)), up[k][2]);
      // The map's points, and those between where it rises for ours.
      const kept = i => run[i][4] || [i - 1, i, i + 1].some(j => up[j]?.[2] > run[j]?.[2]);
      runs = [up.filter(([x, y], i) => kept(i) && near.inside(x, y))];
      if (runs[0].length < 2 || !mine(runs[0][0][0], runs[0][0][1])) continue;
      // On at both ends to where its bank begins, clear of ours.
      for (const [i, j] of [[0, 1], [runs[0].length - 1, runs[0].length - 2]]) {
        const [x, y, ...more] = runs[0][i], [u, v] = runs[0][j], l = Math.hypot(x - u, y - v) || 1, on = t => [x + ((x - u) * t) / l, y + ((y - v) * t) / l];
        let t = 0;
        while (t < 4 && !clear(...on(t))) t += 0.25;
        runs[0][i] = [...on(t), ...more];
      }
      // With the roads: over ours it is a road over a road. Its railings.
      const pen = penAt(...runs[0][0].slice(0, 2), 'road');
      const steel = hex(known(...runs[0][0])?.girder || '#6b6058'), post = steel.map(v => v * 0.85);
      pen.band(runs[0].map(([x, y, z]) => [x, y, z - DH * 0.7]), DW, DH * 0.7, steel.map(v => v * 0.8), undefined, 0, true);
      // At each side a girder, but where another track's deck lies there: a plate with a lip along its top and its foot; near our road
      // ribs on it, and a thin railing.
      const nigh = p => far2(p[0], p[1]) < DET.fine, single = offWays(0, decks);
      for (const e of [-1, 1]) {
        const at = (o, dz) => offset(runs[0], e * (DW / 2 + o), dz), posts = [];
        if (at(0.8, 0).filter(p => single(p[0], p[1])).length < runs[0].length / 2) continue;
        pen.band(at(0, -DH - 0.1), 0.1, DH + 0.3, steel);
        for (const dz of [-DH - 0.16, 0.16]) pen.band(at(0, dz), 0.4, 0.07, steel);
        if (!runs[0].some(nigh)) continue;
        for (const dz of [0.6, 1.05]) pen.ribbon(at(0, dz), 0.05, post);
        at(0, 0).forEach((p, i, all) => {
          const q = all[i + 1], n = q ? Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 2) : 1;
          for (let j = 0; j < n; j++) posts.push(q ? [p, q].reduce((a, b) => a.map((v, m) => v + ((b[m] - v) * j) / n)) : p);
        });
        const [A, B] = [runs[0][0], runs[0].at(-1)], turn = Math.atan2(B[1] - A[1], B[0] - A[0]);
        for (const [x, y, z] of posts.filter(nigh)) { pen.box(x, y, z - DH - 0.1, 0.07, 0.3, DH + 0.3, turn, steel); pen.box(x, y, z + 0.2, 0.05, 0.05, 0.88, turn, post); }
      }
      piers(W, up, DW, DH);
      // Where it ends raised with no railway on (the map's ends there), its
      // bank ends: straight on, down at 2 in 3 to the ground, its top of ballast.
      for (const [i, j, p] of [[0, 1, pts[0]], [k, k - 1, pts.at(-1)]]) {
        if (!raised.has(spot(p)) || onward(p, pts)) continue;
        const E = up[i], F = up[j], l = Math.hypot(E[0] - F[0], E[1] - F[1]) || 1, end = [];
        for (let t = 0; ; t++) {
          const x = E[0] + ((E[0] - F[0]) / l) * t, y = E[1] + ((E[1] - F[1]) / l) * t, z = E[2] - t / 1.5, g = G.at(x, y);
          end.push([x, y, Math.max(z, g)]);
          if (z <= g) break;
        }
        bank(end);
        penAt(E[0], E[1], 'road').strip(end.map(([x, y, z]) => [x, y, z + 0.02]), 2 * BED, gone ? GROWN : BALLAST, gone ? MAT.verge : 0);
      }
    } else {
      const ends = [pts[0], pts.at(-1)].filter(p => raised.has(spot(p))).map(p => [p, raised.get(spot(p))]);
      const rise = (x, y, z) => Math.max(z, ...ends.map(([p, top]) => top - Math.hypot(x - p[0], y - p[1]) / RAIL_GRADE));
      const line = onGround(pts, 4).flat().map((p, i, all) => {
        const a = all[Math.max(0, i - 1)], b = all[Math.min(all.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        return beside(p, (b[0] - a[0]) / l, (b[1] - a[1]) / l);
      });
      // Cut where it comes to ours, to a hand.
      const laid = line.flatMap((p, i) => {
        const q = line[i + 1], on = clear(...p);
        if (!q || clear(...q) === on) return [p];
        let [t0, t1] = [0, 1];
        const at = t => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
        for (let k = 0; k < 6; k++) { const t = (t0 + t1) / 2; if (clear(...at(t)) === on) t0 = t; else t1 = t; }
        return [p, at(on ? t0 : t1)];
      });
      runs = onGround(laid, 4, (x, y) => mine(x, y) && clear(x, y) && (!gone || rise(x, y, -Infinity) > G.at(x, y))).map(run => run.map(([x, y, z]) => [x, y, rise(x, y, z)]));
      for (const run of runs) bank(run);
      // What is out of use is grown over, and has neither rails nor masts.
      if (gone) {
        for (const run of runs) for (const part of cut(run)) penAt(part[0][0], part[0][1], 'road').strip(part.map(([x, y, z]) => [x, y, z + 0.02]), 2 * BED, GROWN, MAT.verge);
        continue;
      }
      for (const way of mouths) mouth(way);
      // A track that ends by itself has a buffer there.
      for (const [p, q] of [[pts[0], pts[1]], [pts.at(-1), pts.at(-2)]]) {
        const l = Math.hypot(p[0] - q[0], p[1] - q[1]) || 1, x = p[0] - (p[0] - q[0]) / l, y = p[1] - (p[1] - q[1]) / l;
        if (!detail || !near.inside(x, y) || !mine(x, y) || !clear(x, y) || far2(x, y) > LINES || mouths.some(([m]) => spot(m) === spot(p)) || onward(p, pts)) continue;
        const z = rise(x, y, G.at(x, y)), F = penAt(x, y, 'deco'), turn = Math.atan2(p[1] - q[1], p[0] - q[0]);
        for (const o of [-0.72, 0.72]) F.box(x - Math.sin(turn) * o, y + Math.cos(turn) * o, z, 0.25, 0.18, 0.9, turn, RAILC);
        F.box(x, y, z + 0.65, 0.3, 2.3, 0.35, turn, hex('#b23a30'));
      }
    }
    for (const run of runs) {
      if (run.length < 2) continue;
      for (const part of cut(run)) penAt(part[0][0], part[0][1], 'road').strip(part.map(([x, y, z]) => [x, y, z + 0.02]), 2 * BED, BALLAST);
      // Its rails, as thin as a road's lines: as far off as those (LINES).
      const parts = run.reduce((out, p) => (far2(p[0], p[1]) > LINES ? out.push([]) : out.at(-1).push(p), out), [[]]).filter(r => r.length > 1);
      for (const part of parts.flatMap(p => cut(p))) for (const e of [-0.72, 0.72]) penAt(part[0][0], part[0][1], 'mark').strip(offset(part, e, 0.12), 0.12, RAILC);
      if (detail > 0 && C.masts) {
        let left = 30;
        for (let i = 1; i < run.length; i++) {
          left -= Math.hypot(run[i][0] - run[i - 1][0], run[i][1] - run[i - 1][1]);
          if (left > 0) continue;
          left = 60;
          const [x, y, z] = run[i], dx = run[i][0] - run[i - 1][0], dy = run[i][1] - run[i - 1][1], l = Math.hypot(dx, dy) || 1;
          // On the side where no other track or road lies.
          const free = [offRoad(3), offWays(0.4), offWays(0.3, decks)], side = [1, -1].map(e => [(-dy / l) * e, (dx / l) * e])
            .find(([nx, ny]) => free.every(off => off(x + nx * 2.6, y + ny * 2.6)));
          if (!side) { left = 5; continue; }
          const [nx, ny] = side, P2 = penAt(x, y, 'near'), foot = Math.min(z, G.at(x + nx * 2.6, y + ny * 2.6)) - 0.3;
          P2.box(x + nx * 2.6, y + ny * 2.6, foot, 0.3, 0.3, z + 7 - foot, 0, hex('#8d959b'));
          P2.beam([x + nx * 2.6, y + ny * 2.6, z + 6.6], [x - nx * 0.4, y - ny * 0.4, z + 6.6], 0.06, hex('#8d959b'));
        }
      }
    }
  }
  // Where one crosses ours level: its rails let into slabs, from the one side to the other.
  for (const { x, y, run } of crossings) {
    if (!mine(x, y)) continue;
    // On ours as round as that is, and as high as its edge to a metre beside it, so that the asphalt does not come up through them.
    const pen = penAt(x, y, 'mark'), line = run.flatMap((p, i) => { const q = run[i + 1]; return q ? [p, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]] : [p]; });
    const at = (o, up) => offset(line, o).map(([a, b]) => {
      const p = road[nearRoad(a, b, 20).n], to = (a - p.x) * p.ca - (b - p.y) * p.sa, w = p.q.w / 2;
      return [a, b, up + (Math.abs(to) > w + 1 ? G.at(a, b) + 0.02 : surface(p, Math.max(-w, Math.min(w, to))))];
    });
    const flat = (o0, o1, up, c) => {
      const [A, B] = [at(o0, up), at(o1, up)];
      for (let i = 0; i + 1 < line.length; i++) pen.face([A[i], A[i + 1], B[i + 1], B[i]], c, [0, 0, 1]);
    };
    for (const o of [-1.3, -0.43, 0.43]) flat(o, o + 0.87, 0.022, hex('#85827a'));
    for (const o of [-0.78, 0.66]) flat(o, o + 0.12, 0.032, RAILC);
  }
  // The barriers before it, but a tram's, each on the side one keeps to: of two tracks before the first one comes to. For who comes over
  // (x, y) the way (ux, uy), square to the track by cos, on a road w m wide.
  const barred = detail > 0 ? crossings.filter(c => c.kind !== 'tram') : [], free = [offRoad(0.3), offWays(0.3)];
  const barrier = ({ x, y, cos }, ux, uy, w) => {
    const back = (BED + 1.8) / cos, o = riding * (w / 2 + 0.75), [bx, by] = [x - ux * back + uy * o, y - uy * back - ux * o];
    if (mine(bx, by) && free.every(off => off(bx, by))) thing(ctx, 'level_crossing', bx, by, G.at(bx, by) - 0.05, 0, -riding, far2(bx, by), Math.atan2(-ux, uy));
  };
  const barring = [[barred, barred[0] && road[barred[0].n].q.w]];
  // And of the roads for cars close by over the same tracks, as the one our path runs beside.
  for (const [k, surf, pts, bridge] of barred.length ? world.roads || [] : []) if (!bridge && k in DRIVES) for (let i = 1; i < pts.length; i++) {
    const [[x0, y0], [x1, y1]] = [pts[i - 1], pts[i]], l = Math.hypot(x1 - x0, y1 - y0) || 1, ux = (x1 - x0) / l, uy = (y1 - y0) / l, met = [];
    for (const c of barred) {
      const [a, b] = [[x0, y0], [x1, y1]].map(([x, y]) => (x - c.x) * c.uy - (y - c.y) * c.ux), t = a / (a - b), x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t;
      const off = Math.hypot(x - c.x, y - c.y), cos = Math.abs(ux * c.uy - uy * c.ux);
      if (a * b < 0 && cos > 0.35 && off < 40 && off > road[c.n].q.w / 2 + 1) met.push({ x, y, cos, way: [ux, uy] });
    }
    if (met.length) barring.push([met, lookOf([k, surf], W.S).w]);
  }
  for (const [met, w] of barring) for (const c of met) for (const e of [1, -1]) {
    const [ux, uy] = (c.way || [road[c.n].sa, road[c.n].ca]).map(v => v * e);
    if (!met.some(o => o !== c && Math.abs(o.x - c.x) + Math.abs(o.y - c.y) < 40 && (o.x - c.x) * ux + (o.y - c.y) * uy < 0)) barrier(c, ux, uy, w);
  }
  // The mouth of a tunnel: a box of stone, open in front, from there on into the hill to where the land lies over it; none where a road comes first.
  function mouth(way) {
    const [[x0, y0], [x1, y1]] = way, z0 = G.at(x0, y0), l = Math.hypot(x1 - x0, y1 - y0) || 1, [ux, uy] = [(x1 - x0) / l, (y1 - y0) / l], W2 = 2.5, H = 5.6, tube = [];
    if (!mine(x0, y0) || far2(x0, y0) > 400) return;
    let under = false;
    for (const [x, y] of way) {
      if (!near.inside(x, y) || !offRoad(W2 + 0.5)(x, y) || !offWays(W2)(x, y) || tube.length > 40) break;
      tube.push([x, y, z0 - 0.4]);
      if ((under = G.at(x, y) > z0 + H / EX)) break;
    }
    if (!under || tube.length < 2) return;
    const P = penAt(x0, y0, 'near', z0), stone = hex(W.S.stone), at = (o, up, out = 0) => [x0 - uy * o - ux * out, y0 + ux * o - uy * out, z0 + up], back = [-ux, -uy, 0];
    P.band(tube, 2 * W2, H + 0.4, stone, stone, FRONTS.find(f => f.name === 'stone').at);
    // The opening, round at its top, and its ring of stones.
    const arch = r => Array.from({ length: 9 }, (_, i) => [r * Math.cos((i * Math.PI) / 8), 2.7 + r * Math.sin((i * Math.PI) / 8)]), [inner, outer] = [arch(1.9), arch(2.25)];
    P.face([[1.9, 0], ...inner, [-1.9, 0]].map(([o, up]) => at(-o, up, 0.03)), hex('#15140f'), back);
    for (let i = 0; i < 8; i++) P.face([outer[i], outer[i + 1], inner[i + 1], inner[i]].map(([o, up]) => at(-o, up, 0.06)), stone.map(v => Math.min(255, v * 1.15)), back);
  }
  // A railway's bank where it runs over the ground, or along a slope: from its
  // ballast's edge down at 2 in 3 to a hand under the ground, in the land's colour.
  function bank(run) {
    // How far out a slope goes that is h m high: steeper where a road runs along its foot, there a wall.
    const ours = offRoad(1), theirs = offWays(0.4), free = (x, y) => ours(x, y) && theirs(x, y), OUT = BED, wideOf = (P, rx, ry, h) => {
      let o = 0;
      while (o < 1.5 * h && free(P[0] + rx * (OUT + o + 0.2), P[1] + ry * (OUT + o + 0.2))) o += 0.2;
      return Math.min(o, 1.5 * h);
    };
    for (let i = 0; i + 1 < run.length; i++) {
      const A = run[i], B = run[i + 1], dx = B[0] - A[0], dy = B[1] - A[1], l = Math.hypot(dx, dy);
      if (l < 0.1) continue;
      const b = blockAt((A[0] + B[0]) / 2, (A[1] + B[1]) / 2), m = meshOf(b, 'road');
      for (const e of [-1, 1]) {
        // As high as it stands over the ground beside its ballast there: on a slope on one side only.
        const rx = (dy / l) * e, ry = (-dx / l) * e, [hA, hB] = [A, B].map(P => P[2] - G.at(P[0] + rx * OUT, P[1] + ry * OUT) + 0.3);
        if (hA < 0.42 && hB < 0.42) continue;
        const wA = wideOf(A, rx, ry, hA), wB = wideOf(B, rx, ry, hB), h = Math.max(hA, hB), w = Math.max(0.1, wA, wB);
        const k = Math.hypot(h, w), nx = (rx * h) / k, ny = (ry * h) / k, nz = w / k, wall = wA + wB < 2.4 * h;
        const at = (P, o, z) => [P[0] + rx * (OUT + o), P[1] + ry * (OUT + o), z], [fA, fB] = [at(A, wA, A[2] - hA), at(B, wB, B[2] - hB)];
        const pts = e > 0 ? [fA, fB, at(B, 0, B[2]), at(A, 0, A[2])] : [fB, fA, at(A, 0, A[2]), at(B, 0, B[2])];
        const c = wall ? [...hex(W.S.stone), FRONTS.find(f => f.name === 'stone').at] : colour(pts[0][0], pts[0][1], pts[0][2], 2.5, nz, 0);
        const v = pts.map(([x, y, z]) => { grow(b, x, y, z); return m.v(x, y, z, wall ? [rx, ry, 0] : [nx, ny, nz], c, c[3]); });
        m.quad(v[0], v[1], v[2], v[3]);
      }
    }
    // Its ends closed, by a wall under the bridge it comes to.
    for (const [P, Q] of [[run[0], run[1]], [run.at(-1), run.at(-2)]]) {
      const l = Q ? Math.hypot(P[0] - Q[0], P[1] - Q[1]) : 0, h = P[2] - G.at(P[0], P[1]) + 0.3;
      if (h < 0.42 || l < 0.1) continue;
      const ux = (P[0] - Q[0]) / l, uy = (P[1] - Q[1]) / l, b = blockAt(P[0], P[1]), m = meshOf(b, 'road'), [wl, wr] = [-1, 1].map(e => OUT + wideOf(P, uy * e, -ux * e, h));
      const v = [[-wl, -h], [wr, -h], [OUT, 0], [-OUT, 0]].map(([o, up]) => {
        const [x, y, z] = [P[0] + uy * o, P[1] - ux * o, P[2] + up];
        grow(b, x, y, z);
        return m.v(x, y, z, [ux, uy, 0, 1], hex(W.S.stone), FRONTS.find(f => f.name === 'stone').at);
      });
      m.quad(v[0], v[1], v[2], v[3]);
    }
  }
}
