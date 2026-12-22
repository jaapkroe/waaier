// The railways of the 3D world (scenery.js).
import { LINES, RAIL_CLEAR, RAIL_DECK, RAIL_GRADE } from './levels.js';
import { hex } from './maths.js';

// The railways, their bridges and their banks.
export function drawRails(W) {
  const { world, detail, mine, C, near, road, nearRoad, G, blockAt, meshOf, grow, penAt, cut, far2, colour, spot, CONCRETE, onGround, offRoad, offWays } = W;
  // Railways: a bed of ballast, two rails, and masts for the wires in the
  // Netherlands. Over a bridge on a deck on piers, at heights straight from
  // end to end; one over our road RAIL_CLEAR m clear of it, and the railway
  // beside it up to that at 1 in RAIL_GRADE, on a bank.
  const BALLAST = hex('#8f877b'), RAILC = hex('#5a5550'), DECKC = hex('#6b6058'), [DW, DH] = RAIL_DECK;
  // The bridges first: where one ends raised for ours, the railway on rises to it.
  const rails = (world.rails || []).filter(([, pts]) => pts.length > 1).sort((a, b) => !!b[2] - !!a[2]), lifted = new Map();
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
      const run = [];
      for (let i = 0; i < pts.length; i++) {
        const [x, y] = pts[i], last = run.at(-1), l = last ? Math.hypot(x - last[0], y - last[1]) : 0;
        if (last && l < 0.1) continue;
        const n = Math.ceil(l / 2);
        for (let j = 1; j < n; j++) run.push([last[0] + ((x - last[0]) * j) / n, last[1] + ((y - last[1]) * j) / n, 0, last[3] + (l * j) / n, false]);
        run.push([x, y, 0, last ? last[3] + l : 0, true]);
      }
      const k = run.length - 1, L2 = run[k][3], za = G.at(...pts[0]), zb = G.at(...pts.at(-1));
      if (L2 < 1) continue;
      for (const p of run) p[2] = za + ((zb - za) * p[3]) / L2;
      const need = run.map(([x, y]) => {
        const h2 = near.inside(x, y) ? nearRoad(x, y, 15) : { n: -1 };
        return h2.n >= 0 && h2.d < road[h2.n].q.w / 2 + RAIL_CLEAR ? road[h2.n].z + RAIL_CLEAR + DH : -Infinity;
      });
      for (let i = 1; i <= k; i++) need[i] = Math.max(need[i], need[i - 1] - (run[i][3] - run[i - 1][3]) / RAIL_GRADE);
      for (let i = k - 1; i >= 0; i--) need[i] = Math.max(need[i], need[i + 1] - (run[i + 1][3] - run[i][3]) / RAIL_GRADE);
      const up = run.map(([x, y, z], i) => [x, y, Math.max(z, need[i])]);
      if (up[0][2] > run[0][2]) lifted.set(spot(pts[0]), up[0][2]);
      if (up[k][2] > run[k][2]) lifted.set(spot(pts.at(-1)), up[k][2]);
      // The map's points, and those between where it rises for ours.
      const kept = i => run[i][4] || [i - 1, i, i + 1].some(j => up[j]?.[2] > run[j]?.[2]);
      runs = [up.filter(([x, y], i) => kept(i) && near.inside(x, y))];
      if (runs[0].length < 2 || !mine(runs[0][0][0], runs[0][0][1])) continue;
      // With the roads: over ours it is a road over a road. Its railings.
      const pen = penAt(...runs[0][0].slice(0, 2), 'road');
      pen.band(runs[0].map(([x, y, z]) => [x, y, z - DH]), DW, DH, DECKC);
      for (const e of [-1, 1]) pen.ribbon(offset(runs[0], e * (DW / 2 - 0.05)), 1.1, DECKC);
      // On piers of two columns where it stands 2 m or more over the ground:
      // one just beside each road under it, ours or the map's, and 20 m apart
      // between; none closer than 6 m.
      const clear = j => j < 0 || j > k || (offRoad(1.5)(up[j][0], up[j][1]) && offWays(0.5)(up[j][0], up[j][1]));
      for (let i = 0, last = -Infinity; i <= k; i++) {
        const [x, y, z] = up[i], g = G.at(x, y) - 0.5;
        if (!near.inside(x, y) || !mine(x, y) || z - DH - g < 2.5 || !clear(i) || run[i][3] - last < 6) continue;
        if (run[i][3] - last < 20 && clear(i - 1) && clear(i + 1)) continue;
        last = run[i][3];
        const A = up[Math.max(0, i - 1)], B = up[Math.min(k, i + 1)], ang = Math.atan2(B[1] - A[1], B[0] - A[0]);
        for (const o of [0.6 - DW / 2, DW / 2 - 0.6]) {
          const [cx, cy] = offset([A, up[i], B], o)[1];
          penAt(cx, cy, 'road').box(cx, cy, g, 0.6, 0.6, z - DH - g, ang, CONCRETE);
        }
      }
      // Where it ends raised with no railway on (the map's ends there), its
      // bank ends: straight on, down at 2 in 3 to the ground, its top of ballast.
      for (const [i, j, p] of [[0, 1, pts[0]], [k, k - 1, pts.at(-1)]]) {
        if (!lifted.has(spot(p)) || joined.has(spot(p))) continue;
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
      const ends = [pts[0], pts.at(-1)].filter(p => lifted.has(spot(p))).map(p => [p, lifted.get(spot(p))]);
      runs = onGround(pts, 4, (x, y) => mine(x, y) && offRoad(-0.5)(x, y))
        .map(run => run.map(([x, y, z]) => [x, y, Math.max(z, ...ends.map(([p, top]) => top - Math.hypot(x - p[0], y - p[1]) / RAIL_GRADE))]));
      for (const run of runs) bank(run);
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
          P2.box(x + nx * 2.6, y + ny * 2.6, z, 0.3, 0.3, 7, 0, hex('#8d959b'));
          P2.beam([x + nx * 2.6, y + ny * 2.6, z + 6.6], [x - nx * 0.4, y - ny * 0.4, z + 6.6], 0.06, hex('#8d959b'));
        }
      }
    }
  }
  // A railway's bank where it runs over the ground: from its ballast's edge
  // down at 2 in 3 to a hand under the ground, in the land's colour.
  function bank(run) {
    for (let i = 0; i + 1 < run.length; i++) {
      const A = run[i], B = run[i + 1], dx = B[0] - A[0], dy = B[1] - A[1], l = Math.hypot(dx, dy);
      const hA = A[2] - G.at(A[0], A[1]), hB = B[2] - G.at(B[0], B[1]);
      if ((hA < 0.3 && hB < 0.3) || l < 0.1) continue;
      const b = blockAt((A[0] + B[0]) / 2, (A[1] + B[1]) / 2), m = meshOf(b, 'road');
      for (const e of [-1, 1]) {
        const rx = (dy / l) * e, ry = (-dx / l) * e, h = Math.max(hA, hB) + 0.3, k = Math.hypot(h, 1.5 * h), nx = (rx * h) / k, ny = (ry * h) / k, nz = (1.5 * h) / k;
        const top = (P, o = 1.7) => [P[0] + rx * o, P[1] + ry * o, P[2]], foot = (P, hp) => top([P[0], P[1], P[2] - hp - 0.3], 1.7 + 1.5 * (hp + 0.3));
        const pts = e > 0 ? [foot(A, hA), foot(B, hB), top(B), top(A)] : [foot(B, hB), foot(A, hA), top(A), top(B)];
        const c = colour(pts[0][0], pts[0][1], pts[0][2], 2.5, nz, 0);
        const v = pts.map(([x, y, z]) => { grow(b, x, y, z); return m.v(x, y, z, [nx, ny, nz], c, c[3]); });
        m.quad(v[0], v[1], v[2], v[3]);
      }
    }
  }
}
