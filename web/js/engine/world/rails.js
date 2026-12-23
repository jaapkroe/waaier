// The railways of the 3D world (scenery.js).
import { FRONTS } from '../things.js';
import { LINES, RAIL_CLEAR, RAIL_DECK, RAIL_GRADE } from './levels.js';
import { hex, spot } from './maths.js';
import { lifted, piers, runOf } from './over.js';

// The railways, their bridges and their banks.
export function drawRails(W) {
  const { world, detail, mine, C, near, road, nearRoad, surface, deck, onRoad, G, blockAt, meshOf, grow, penAt, cut, far2, colour, onGround, offRoad, known } = W;
  // Railways: a bed of ballast, two rails, and masts for the wires in the
  // Netherlands. Over a bridge on a deck on piers, at heights straight from
  // end to end; one over our road RAIL_CLEAR m clear of it, and the railway
  // beside it up to that at 1 in RAIL_GRADE, on a bank.
  const BALLAST = hex('#8f877b'), RAILC = hex('#5a5550'), [DW, DH] = RAIL_DECK;
  // The bridges first: where one ends raised for ours, the railway on rises to it.
  const rails = (world.rails || []).filter(([, pts]) => pts.length > 1).sort((a, b) => !!b[2] - !!a[2]), raised = new Map();
  const joined = new Set(rails.filter(r => !r[2]).flatMap(([, pts]) => [spot(pts[0]), spot(pts.at(-1))]));
  // Points o m to the left of a line's, dz up.
  const offset = (P, o, dz = 0) => P.map((p, i) => {
    const q = P[Math.min(P.length - 1, i + 1)], b = P[Math.max(0, i - 1)], dx = q[0] - b[0], dy = q[1] - b[1], l = Math.hypot(dx, dy) || 1;
    return [p[0] - (dy / l) * o, p[1] + (dx / l) * o, p[2] + dz];
  });
  for (const [, pts, bridge] of rails) {
    let runs;
    if (bridge) {
      // Along the map's points, at heights straight from those of its ends;
      // between them a point each 2 m, to find where it crosses ours.
      const run = runOf(pts, (x, y) => G.at(x, y)), k = run.length - 1;
      if (!(run[k][3] >= 1)) continue;
      const up = lifted(W, run, () => RAIL_CLEAR, DH, RAIL_GRADE);
      if (up[0][2] > run[0][2]) raised.set(spot(pts[0]), up[0][2]);
      if (up[k][2] > run[k][2]) raised.set(spot(pts.at(-1)), up[k][2]);
      // The map's points, and those between where it rises for ours.
      const kept = i => run[i][4] || [i - 1, i, i + 1].some(j => up[j]?.[2] > run[j]?.[2]);
      runs = [up.filter(([x, y], i) => kept(i) && near.inside(x, y))];
      if (runs[0].length < 2 || !mine(runs[0][0][0], runs[0][0][1])) continue;
      // With the roads: over ours it is a road over a road. Its railings.
      const pen = penAt(...runs[0][0].slice(0, 2), 'road');
      const steel = hex(known(...runs[0][0])?.girder || '#6b6058'), post = steel.map(v => v * 0.85);
      pen.band(runs[0].map(([x, y, z]) => [x, y, z - DH * 0.7]), DW, DH * 0.7, steel.map(v => v * 0.8), undefined, 0, true);
      // At each side a girder: a plate with a lip along its top and its foot, ribs on it, and a thin railing.
      for (const e of [-1, 1]) {
        const at = (o, dz) => offset(runs[0], e * (DW / 2 + o), dz), posts = [];
        pen.band(at(0, -DH - 0.1), 0.1, DH + 0.3, steel);
        for (const dz of [-DH - 0.16, 0.16]) pen.band(at(0, dz), 0.4, 0.07, steel);
        for (const dz of [0.6, 1.05]) pen.ribbon(at(0, dz), 0.05, post);
        at(0, 0).forEach((p, i, all) => {
          const q = all[i + 1], n = q ? Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 2) : 1;
          for (let j = 0; j < n; j++) posts.push(q ? [p, q].reduce((a, b) => a.map((v, m) => v + ((b[m] - v) * j) / n)) : p);
        });
        const [A, B] = [runs[0][0], runs[0].at(-1)], turn = Math.atan2(B[1] - A[1], B[0] - A[0]);
        for (const [x, y, z] of posts) { pen.box(x, y, z - DH - 0.1, 0.07, 0.3, DH + 0.3, turn, steel); pen.box(x, y, z + 0.2, 0.05, 0.05, 0.88, turn, post); }
      }
      piers(W, up, DW, DH);
      // Where it ends raised with no railway on (the map's ends there), its
      // bank ends: straight on, down at 2 in 3 to the ground, its top of ballast.
      for (const [i, j, p] of [[0, 1, pts[0]], [k, k - 1, pts.at(-1)]]) {
        if (!raised.has(spot(p)) || joined.has(spot(p))) continue;
        const E = up[i], F = up[j], l = Math.hypot(E[0] - F[0], E[1] - F[1]) || 1, end = [];
        for (let t = 0; ; t++) {
          const x = E[0] + ((E[0] - F[0]) / l) * t, y = E[1] + ((E[1] - F[1]) / l) * t, z = E[2] - t / 1.5, g = G.at(x, y);
          end.push([x, y, Math.max(z, g)]);
          if (z <= g) break;
        }
        bank(end);
        penAt(E[0], E[1], 'road').strip(end.map(([x, y, z]) => [x, y, z + 0.02]), 3.4, BALLAST);
      }
    } else {
      const ends = [pts[0], pts.at(-1)].filter(p => raised.has(spot(p))).map(p => [p, raised.get(spot(p))]);
      runs = onGround(pts, 4, (x, y) => mine(x, y) && offRoad(-0.5)(x, y))
        .map(run => run.map(([x, y, z]) => [x, y, Math.max(z, ...ends.map(([p, top]) => top - Math.hypot(x - p[0], y - p[1]) / RAIL_GRADE))]));
      for (const run of runs) bank(run);
      level(pts);
    }
    for (const run of runs) {
      if (run.length < 2) continue;
      for (const part of cut(run)) penAt(part[0][0], part[0][1], 'road').strip(part.map(([x, y, z]) => [x, y, z + 0.02]), 3.4, BALLAST);
      // Its rails, as thin as a road's lines: as far off as those (LINES).
      const parts = run.reduce((out, p) => (far2(p[0], p[1]) > LINES ? out.push([]) : out.at(-1).push(p), out), [[]]).filter(r => r.length > 1);
      for (const part of parts.flatMap(p => cut(p))) for (const e of [-0.72, 0.72]) penAt(part[0][0], part[0][1], 'mark').strip(offset(part, e, 0.12), 0.12, RAILC);
      if (detail > 0 && C.masts) {
        let left = 30;
        for (let i = 1; i < run.length; i++) {
          left -= Math.hypot(run[i][0] - run[i - 1][0], run[i][1] - run[i - 1][1]);
          if (left > 0) continue;
          left = 60;
          const [x, y, z] = run[i], dx = run[i][0] - run[i - 1][0], dy = run[i][1] - run[i - 1][1], l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
          if (!offRoad(3)(x + nx * 2.6, y + ny * 2.6)) { left = 5; continue; }
          const P2 = penAt(x, y, 'near');
          const foot = Math.min(z, G.at(x + nx * 2.6, y + ny * 2.6)) - 0.3;
          P2.box(x + nx * 2.6, y + ny * 2.6, foot, 0.3, 0.3, z + 7 - foot, 0, hex('#8d959b'));
          P2.beam([x + nx * 2.6, y + ny * 2.6, z + 6.6], [x - nx * 0.4, y - ny * 0.4, z + 6.6], 0.06, hex('#8d959b'));
        }
      }
    }
  }
  // Over our road, level: its rails let into slabs, from the one side to the other.
  function level(pts) {
    const slabs = [];
    let last = null;
    for (const [x, y] of runOf(pts, () => 0)) {
      const { n } = nearRoad(x, y, 12), p = road[n], off = p && (x - p.x) * p.ca - (y - p.y) * p.sa, a = last;
      last = p && { x, y, n, off };
      // From the last point on one side of ours to this one on the other.
      if (!a || !last || a.off * off > 0 || Math.abs(n - a.n) > 8 || deck[n] || onRoad[n] || !mine(x, y)) continue;
      const l = Math.hypot(x - a.x, y - a.y) || 1, ux = (x - a.x) / l, uy = (y - a.y) / l, cos = Math.abs(ux * p.ca - uy * p.sa);
      if (cos < 0.35) continue; // it runs along ours
      const t0 = (l * Math.abs(a.off)) / Math.max(0.01, Math.abs(a.off) + Math.abs(off)), half = p.q.w / 2 / cos + 3; // on to where its ballast begins
      slabs.push(Array.from({ length: 13 }, (_, i) => {
        const t = t0 + half * (i / 6 - 1), qx = a.x + ux * t, qy = a.y + uy * t, o = road[nearRoad(qx, qy, 20).n], to = (qx - o.x) * o.ca - (qy - o.y) * o.sa;
        return [qx, qy, Math.abs(to) > o.q.w / 2 ? G.at(qx, qy) + 0.02 : surface(o, to)];
      }));
    }
    for (const run of slabs) {
      const pen = penAt(run[6][0], run[6][1], 'mark');
      pen.strip(run.map(([x, y, z]) => [x, y, z + 0.012]), 2.6, hex('#85827a'));
      for (const e of [-0.72, 0.72]) pen.strip(offset(run, e, 0.02), 0.12, RAILC);
    }
  }
  // A railway's bank where it runs over the ground, or along a slope: from its
  // ballast's edge down at 2 in 3 to a hand under the ground, in the land's colour.
  function bank(run) {
    // How far out a slope goes that is h m high: steeper where our road runs along its foot, there a wall.
    const clear = offRoad(1), OUT = 1.7, wideOf = (P, rx, ry, h) => {
      let o = 0;
      while (o < 1.5 * h && clear(P[0] + rx * (OUT + o + 0.2), P[1] + ry * (OUT + o + 0.2))) o += 0.2;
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
      if (h < 0.6 || l < 0.1) continue;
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
