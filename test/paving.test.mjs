import test from 'node:test';
import assert from 'node:assert/strict';
import { band, covers, outside, pave, shape } from '../web/js/engine/paving.js';

const near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what || ''} ${a} is not within ${by} of ${b}`);
const tri = (P, a, b, c) => ((P[b][0] - P[a][0]) * (P[c][1] - P[a][1]) - (P[b][1] - P[a][1]) * (P[c][0] - P[a][0])) / 2;
// All of pave's pieces, under `over`: [{ layer, pts, tris, area }].
const paved = (layers, size, cell, over = []) => {
  const out = [];
  pave(over, layers, { x0: 0, y0: 0, size }, () => cell, (layer, pts, tris) => {
    let a = 0;
    for (let k = 0; k < tris.length; k += 3) a += tri(pts, tris[k], tris[k + 1], tris[k + 2]);
    out.push({ layer, pts, tris, area: a });
  });
  return out;
};
const sum = (list, f) => list.reduce((t, x) => t + f(x), 0);

test('a band: as wide as its road, round at the ends asked, square across the others', () => {
  // 20 m long, 3 m each side: 120 m², and a half circle at each round end,
  // within a twentieth of its radius (all round: 2π·3·0.15 m²).
  const both = paved([[band([[10, -50], [30, -50]], 3)]], 160, 10), one = paved([[band([[10, -50], [30, -50]], 3, [false, true])]], 160, 10);
  near(sum(both, p => p.area), 120 + Math.PI * 9, 2 * Math.PI * 3 * 0.15, 'round both ends');
  near(sum(one, p => p.area), 120 + (Math.PI * 9) / 2, Math.PI * 3 * 0.15, 'round at its last');
  assert.ok(one.every(p => p.pts.every(([x]) => x >= 10 - 1e-6)), 'square across its first');
});

test('the surface: one piece where roads lie over each other, in the cells of the ground, each triangle anticlockwise', () => {
  // Two roads crossing, 6 m wide, in a tile of 160 m with cells of 20.
  const cross = [band([[0, -80], [160, -80]], 3, [false, false]), band([[80, 0], [80, -160]], 3, [false, false])];
  const pieces = paved([cross], 160, 20);
  near(sum(pieces, p => p.area), 2 * 160 * 6 - 36, 0.5, 'their crossing once');
  for (const p of pieces) {
    for (let k = 0; k < p.tris.length; k += 3) assert.ok(tri(p.pts, p.tris[k], p.tris[k + 1], p.tris[k + 2]) > 0, 'anticlockwise');
    const xs = p.pts.map(([x]) => x), ys = p.pts.map(([, y]) => y);
    assert.ok(Math.max(...xs) - Math.min(...xs) <= 20.02 && Math.max(...ys) - Math.min(...ys) <= 20.02, 'within one cell, to a cm or two');
  }
});

test('a large surface keeps all of itself in the cells it is cut into', () => {
  // Clipper2's port lost a corner of a cell that an edge passes right
  // through (make vendor mends it): these two lost 100 and 183 m².
  for (const Q of [[[8.25, -5.33], [130.93, -33.19], [142.47, -149.3], [25.77, -146.99]], [[24.34, -24.68], [129.54, -8.45], [140.26, -132.63], [5.85, -135.59]]]) {
    const want = Math.abs(Q.reduce((t, p, i) => t + (p[0] * Q[(i + 1) % 4][1] - Q[(i + 1) % 4][0] * p[1]) / 2, 0));
    near(sum(paved([[shape(Q)]], 160, 20), p => p.area), want, 2, `${Q}`);
  }
});

test('layers: a road over a path, the path only where the road is not, also under one not paved; a hole in a cell stays one', () => {
  const road = band([[0, -80], [160, -80]], 3, [false, false]), path = band([[80, -40], [80, -120]], 1, [false, false]);
  const pieces = paved([[road], [path]], 160, 160);
  near(sum(pieces.filter(p => p.layer === 0), p => p.area), 160 * 6, 0.5, 'the road whole');
  near(sum(pieces.filter(p => p.layer === 1), p => p.area), 80 * 2 - 12, 0.5, 'the path less where the road is');
  // Under a road that covers but is not paved: the path less it, the road not at all.
  const under = paved([[path]], 160, 160, [road]);
  near(sum(under, p => p.area), 80 * 2 - 12, 0.5, 'under one not paved');
  // A square with a square hole, in one cell.
  const ring = shape([[20, -20], [60, -20], [60, -60], [20, -60]]), hole = shape([[30, -30], [30, -50], [50, -50], [50, -30]]);
  hole[0].reverse();
  near(sum(paved([[[...ring, ...hole]]], 160, 80), p => p.area), 1600 - 400, 1e-6, 'less its hole');
});

test('no slit shows between two roads that all but touch over a third, however they lie to the cells', () => {
  // Aslant, 12 mm between them: there the third lies everywhere.
  const u = [Math.cos(0.3), Math.sin(0.3)], at = (m, o) => [20 + u[0] * m - u[1] * o, -20 + u[1] * m + u[0] * o];
  const road = o => [band([at(-30, o), at(30, o)], 3, [false, false])], list = paved([road(0), road(6.012), [band([[-10, -20], [50, -20]], 15, [false, false])]], 40, 2.5);
  const on = p => list.some(({ pts, tris }) => {
    const P = [...pts, p], q = pts.length;
    for (let k = 0; k < tris.length; k += 3) if ([0, 1, 2].every(i => tri(P, tris[k + i], tris[k + ((i + 1) % 3)], q) >= 0)) return true;
    return false;
  });
  let open = 0;
  for (let m = -15; m < 15; m += 0.037) for (const o of [2.997, 3.006, 3.015]) if (!on(at(m, o))) open++;
  assert.equal(open, 0, `${open} places in a slit`);
});

test('of lines, the pieces outside shapes; whether a point is in one', () => {
  const road = band([[0, 0], [0, 100]], 3, [false, false]);
  const pieces = outside([[[-20, 50], [20, 50]]], [road]);
  assert.equal(pieces.length, 2);
  near(sum(pieces, l => Math.hypot(l[1][0] - l[0][0], l[1][1] - l[0][1])), 34, 1e-6, 'all but its 6 m across the road');
  assert.ok(covers([road], 2, 50) && !covers([road], 4, 50));
  assert.deepEqual(outside([[[10, 0], [20, 0]]], []), [[[10, 0], [20, 0]]]);
});
