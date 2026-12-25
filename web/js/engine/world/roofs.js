// What hangs over our road where that was hewn into a cliff (stretches.js's
// roof), in the 3D world (scenery.js): a gallery, a slab of concrete on
// columns, or half a tunnel, the rock itself.
import { earcut, made } from '../things.js';
import { MAT, ROCK } from './land.js';
import { ROAD_STEP } from './levels.js';
import { blend, hex, noise } from './maths.js';

const CONCRETE = hex('#b3aa9b'), RUBBLE = hex('#a2917a');
const COLUMN = 5; // m between a gallery's columns
// Each as one sees it along the road, from its foot on the cliff's side over the road to its lip, and back over itself into the cliff:
// [times half the road's width toward the cliff, m more, m over the road, how open it lies, how rough it is, m]. The last lies on the land there.
const SHAPES = {
  gallery: [[1, 0.3, -0.4, 0.7], [1, 0.3, 5.1, 0.6], [-1, -0.7, 5.1, 0.8], [-1, -0.7, 4.7, 0.8], [-1, -1.3, 4.7, 0.9], [-1, -1.3, 5.9, 1],
    [-1, -0.6, 5.9, 1], [-1, -0.2, 7.4, 1], [1, 4, 8.5, 1]],
  rock: [[1, 0.3, -0.4, 0.8, 0], [1, 0.7, 2.2, 0.75, 0.3], [1, 0.4, 4, 0.65, 0.4], [0.55, 0, 5.4, 0.6, 0.4], [-0.1, 0, 6.2, 0.65, 0.4], [-0.8, 0, 6, 0.8, 0.4],
    [-0.95, 0, 6.9, 1, 0.4], [-0.6, 0, 8.2, 1, 0.5], [0.4, 0, 9.6, 1, 0.6], [1, 4, 11.5, 1, 0.6]],
};

export function drawRoofs(W) {
  const { road, mine, G, own, penAt, meshOf, blockAt, grow } = W, [rockA, rockB] = own[ROCK];
  // Of a gallery what is over its edge is rubble.
  const look = (of, d, j) => (of === 'rock' ? [blend(rockA, rockB, noise(d * 1.7, j * 3, 2.5)).map(v => v * (0.84 + 0.2 * noise(d, j * 5, 1.4))), MAT.rock]
    : j > 5 ? [RUBBLE, made('stone')] : [CONCRETE, made('plaster')]);
  road.forEach((p, n) => {
    const roof = p.has.roof, next = road[n + 1];
    if (!roof || next?.has.roof !== roof || !mine(p.x, p.y)) return;
    const shape = SHAPES[roof.of], last = shape.length - 1, e = roof.side;
    const across = (q, o, z) => [q.x + q.ca * o * e, q.y - q.sa * o * e, q.z + z];
    const ring = q => shape.map(([k, more, z, , rough = 0], j) => {
      const r = rough * (noise(q.d, j * 7, 6) + noise(q.d, j * 7 + 40, 2.3) - 1), P = across(q, (q.q.w / 2) * k + more + (j > 6 ? r : -r), z + r * 0.6);
      return j < last ? P : [P[0], P[1], Math.min(P[2], Math.max(G.at(P[0], P[1]) + 0.3, q.z + z - 4))];
    });
    const b = blockAt(p.x, p.y), m = meshOf(b, 'road'), ends = [p, next], P = ends.map(ring);
    const put = (at, way, d, j, ao) => { const [c, mat] = look(roof.of, d, j); grow(b, ...at); return m.v(...at, way, c, mat, ao); };
    // The way the piece from j to i of a ring faces: out of what hangs there.
    const out = (q, R, j, i) => { const u = R[i].map((v, k) => v - R[j][k]); return [-u[2] * q.ca, u[2] * q.sa, u[0] * q.ca - u[1] * q.sa].map(v => v * e); };
    // Concrete has sharp edges, rock none.
    const sharp = roof.of !== 'rock';
    for (let j = 0; j < last; j++) {
      m.quad(...[[0, j], [1, j], [1, j + 1], [0, j + 1]].map(([k, i]) => put(P[k][i], out(ends[k], P[k], sharp ? j : Math.max(0, i - 1), sharp ? j + 1 : Math.min(last, i + 1)),
        ends[k].d, sharp ? j : i, shape[i][3])));
    }
    // Closed where it begins and ends.
    for (const [k, f, on] of [[0, -1, road[n - 1]], [1, 1, road[n + 2]]]) {
      if (on?.has.roof === roof) continue;
      const ids = P[k].map((at, j) => put(at, [ends[k].sa * f, ends[k].ca * f, 0], ends[k].d, sharp ? 8 : j, 0.9));
      // earcut's ring goes anticlockwise: the cliff on its left, whichever side it is on.
      const flat = P[k].map(([x, y, z]) => [((x - ends[k].x) * ends[k].ca - (y - ends[k].y) * ends[k].sa) * -e, z]);
      for (const t of earcut(flat)) m.tri(...t.map(i => ids[i]));
    }
    if (sharp && Math.floor(p.m / COLUMN) !== Math.floor((p.m - ROAD_STEP) / COLUMN)) {
      const [x, y, z] = across(p, -p.q.w / 2 - 1, -0.4);
      penAt(x, y, 'road').cyl(x, y, z, p.z + 4.8, 0.3, 0.3, 12, CONCRETE);
    }
  });
}
