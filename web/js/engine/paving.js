// The map's roads as one surface (scenery.js; docs/world3d.md, "The
// roads"): each widened to its width, the kerbs where they meet
// (junction.js), all of it one piece in layers, a road over a path where
// they lie over each other; cut into the cells of the ground, so that each
// piece lies on it, and in triangles. Shapes are Clipper2's paths, in cm.
import { Clipper64, ClipType, EndType, FillRule, InternalClipper, JoinType, PointInPolygonResult, area, difference, inflatePaths,
  pointInPolygon, rectClip, simplifyPaths, union } from '../../vendor/clipper2.js';
import earcut from '../../vendor/earcut.js';

const U = 1000;     // Clipper reckons in whole numbers: these to a metre, so that no slit between two pieces shows
const WORN = 0.7;   // m between the bites in the edge of a road that grows over
const SIMPLE = 0.05; // m: a point of the surface's edge this near the straight past it is left out

// Clipper2's port tells three points in a line by products of BigInts,
// exact far past 2^53; ours (cm, within a world) stay under 2^48: plain
// products give the same answer, in a fraction of the time.
InternalClipper.isCollinear = (a, b, c) => (b.x - a.x) * (c.y - b.y) === (b.y - a.y) * (c.x - b.x);

const path = pts => pts.map(([x, y]) => ({ x: Math.round(x * U), y: Math.round(y * U) }));
const metres = p => p.map(q => [q.x / U, q.y / U]);

// A road's band: its line [[x, y]] widened hw m to each side, round at its
// bends and at each end in round [first, last], square across the others.
// Round in as many points as keep it within a twentieth of hw. At an end in
// frays [m, m] it grows over: over its last m it narrows, with a worn edge.
export function band(line, hw, round = [true, true], frays = [0, 0]) {
  const d = hw * U, tol = d / 20;
  if (round[0] && round[1] && !frays[0] && !frays[1]) return inflatePaths([path(line)], d, JoinType.Round, EndType.Round, 2, tol);
  const out = inflatePaths([path([0, 1].reduce((l, e) => cutShort(l, e, frays[e]), line))], d, JoinType.Round, EndType.Butt, 2, tol);
  const dot = (p, r) => out.push(...inflatePaths([path([p])], r, JoinType.Round, EndType.Round, 2, tol));
  for (const e of [0, 1]) {
    if (!frays[e] && round[e]) dot(line.at(-e), d);
    for (let m = frays[e]; m > 0; m -= WORN) dot(cutShort(line, e, m).at(-e), d * (0.25 + 0.75 * Math.sqrt(m / frays[e])));
  }
  return out;
}

// A line [[x, y]] without the last m metres before its end e (0 its first, 1 its last).
export function cutShort(line, e, m) {
  if (!m) return line;
  const out = e ? [...line] : line.toReversed();
  while (out.length > 1) {
    const [x, y] = out.pop(), [a, b] = out.at(-1), l = Math.hypot(a - x, b - y);
    if (l > m) { out.push([x + ((a - x) * m) / l, y + ((b - y) * m) / l]); break; }
    m -= l;
  }
  return e ? out : out.reverse();
}

// A ring [[x, y]] as a shape, anticlockwise.
export function shape(ring) {
  const p = path(ring);
  return [area(p) < 0 ? p.reverse() : p];
}

// Whether (x, y) lies in one of shapes (each anticlockwise, without holes).
export function covers(shapes, x, y) {
  const pt = { x: Math.round(x * U), y: Math.round(y * U) };
  return shapes.some(s => s.some(p => area(p) > 0 && pointInPolygon(pt, p) === PointInPolygonResult.IsInside));
}

// The pieces of lines [[x, y]] outside shapes, as lines (either way along).
export function outside(lines, shapes) {
  if (!lines.length) return [];
  if (!shapes.length) return lines;
  const c = new Clipper64(), open = [];
  c.addOpenSubject(lines.map(path));
  c.addClip(shapes.flat());
  c.execute(ClipType.Difference, FillRule.NonZero, [], open);
  return open.map(metres);
}

// The surface of layers of shapes, the first on top, under `over` (shapes
// that cover them but are not paved here), in tiles `size` m to a side from
// (x0, y0), i east and j south: of each tile in which there are any, and of
// each layer, what is of it and of none above; each shape's edge simplified
// first. Cut into the tile's cells, cellOf(i, j) m to a side (one that
// divides size; 0: the tile is not drawn), those where small(x, y), of a
// cell's north-west corner, is more than 1 into so many again each way, and
// each of them (but where it is 0) along its diagonal, north-west to
// south-east, as the ground's are (grids.js's Ground), so that it lies flat on it; in triangles:
// piece(layer, pts [[x, y]], tris [a, b, c, ...] each anticlockwise).
// Of a cell in small ones piece is called for those, with `close` true, and
// for the cell whole, false; of any other cell with undefined. rim(layer,
// [x, y], [x, y]): each stretch of a layer's edge, the layer on its left.
export function pave(over, layers, { x0, y0, size }, cellOf, piece, { small = () => 1, rim = null } = {}) {
  const S = Math.round(size * U), X0 = Math.round(x0 * U), Y0 = Math.round(y0 * U), tiles = new Map();
  [over, ...layers].forEach((shapes, l) => {
    for (const s of shapes) {
      const [a, b, c, d] = boxOf(s);
      let paths = null;
      for (let i = Math.floor((a - X0) / S); i <= Math.floor((c - X0) / S); i++) {
        for (let j = Math.floor((Y0 - d) / S); j <= Math.floor((Y0 - b) / S); j++) {
          const k = `${i},${j}`;
          let t = tiles.get(k);
          if (!t) tiles.set(k, (t = { i, j, cell: Math.round(cellOf(i, j) * U), by: [over, ...layers].map(() => []) }));
          if (t.cell) for (const p of (paths ||= simplifyPaths(s, SIMPLE * U))) t.by[l].push(p);
        }
      }
    }
  });
  for (const { i, j, cell, by } of tiles.values()) {
    if (!cell) continue;
    const rect = { left: X0 + i * S, right: X0 + (i + 1) * S, top: Y0 - (j + 1) * S, bottom: Y0 - j * S };
    // Each layer as one, less what lies above it: of that only the paths
    // whose box meets its own.
    const above = rectClip(rect, by[0]).map(p => ({ p, box: boxOf([p]) }));
    for (let l = 1; l < by.length; l++) {
      if (!by[l].length) continue;
      const all = union(rectClip(rect, by[l]), FillRule.NonZero), [a, b, c, d] = boxOf(all);
      const over = above.filter(({ box }) => box[0] <= c && box[2] >= a && box[1] <= d && box[3] >= b).map(o => o.p);
      const own = over.length ? difference(all, over, FillRule.NonZero) : all;
      cut(own, rect, cell, (x, y) => small(x / U, y / U), (pts, tris, close) => piece(l - 1, pts, tris, close));
      // Its edge, but where the tile's cuts it.
      if (rim) for (const p of own) p.forEach((q, k) => {
        const r = p[(k + 1) % p.length];
        if ((q.x === r.x && (q.x === rect.left || q.x === rect.right)) || (q.y === r.y && (q.y === rect.top || q.y === rect.bottom))) return;
        rim(l - 1, [q.x / U, q.y / U], [r.x / U, r.y / U]);
      });
      for (const p of all) above.push({ p, box: boxOf([p]) });
    }
  }
}

// The box of paths: [x0, y0, x1, y1].
function boxOf(paths) {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const p of paths) for (const q of p) { if (q.x < a) a = q.x; if (q.x > c) c = q.x; if (q.y < b) b = q.y; if (q.y > d) d = q.y; }
  return [a, b, c, d];
}

// Paths cut into cells of a rectangle (rows, then the cells of a row; those small() says into smaller ones), each
// piece in triangles, none over its cell's diagonal: fn(pts, tris).
function cut(paths, rect, cell, small, fn) {
  if (!paths.length) return;
  for (let y = rect.top; y < rect.bottom; y += cell) {
    const row = rectClip({ left: rect.left, right: rect.right, top: y, bottom: y + cell }, paths);
    if (!row.length) continue;
    let a = Infinity, c = -Infinity;
    for (const p of row) for (const q of p) { if (q.x < a) a = q.x; if (q.x > c) c = q.x; }
    for (let x = rect.left + Math.floor((a - rect.left) / cell) * cell; x < c; x += cell) {
      const piece = rectClip({ left: x, right: x + cell, top: y, bottom: y + cell }, row), k = piece.length ? small(x, y + cell) : 1;
      if (!piece.length) continue;
      if (k === 0) { triangles(piece, fn); continue; }
      const X = x / U, Y = (y + cell) / U, e = cell / k / U;
      triangles(piece, (pts, tris) => {
        fn(pts, split(pts, tris, 1, 1, X + Y), k > 1 ? false : undefined);
        if (k === 1) return;
        // The small cells: along their edges, and the diagonal of each.
        for (let i = 1; i < k; i++) { tris = split(pts, tris, 1, 0, X + i * e); tris = split(pts, tris, 0, 1, Y - i * e); }
        for (let i = 1 - k; i < k; i++) tris = split(pts, tris, 1, 1, X + Y + i * e);
        fn(pts, tris, true);
      });
    }
  }
}

// Triangles cut where they cross the line a x + b y = c, the points there added to pts: the triangles of it.
function split(pts, tris, a, b, c) {
  const NEAR = 0.004;
  // Of a small piece in a large cell most lines pass by it.
  let under = false, over = false;
  for (let v = 0; v < pts.length && !(under && over); v++) { const d = a * pts[v][0] + b * pts[v][1] - c; if (d > NEAR) over = true; else if (d < -NEAR) under = true; }
  if (!under || !over) return tris;
  const side = v => { const d = a * pts[v][0] + b * pts[v][1] - c; return d > NEAR ? 1 : d < -NEAR ? -1 : 0; };
  let out = null;
  // The points made on it, few: each after the two it lies between.
  const made = [], between = (u, v) => {
    const lo = Math.min(u, v), hi = Math.max(u, v);
    for (let k = 0; k < made.length; k += 3) if (made[k] === lo && made[k + 1] === hi) return made[k + 2];
    const p = pts[u], q = pts[v], du = a * p[0] + b * p[1] - c, t = du / (du - (a * q[0] + b * q[1] - c));
    made.push(lo, hi, pts.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]) - 1);
    return pts.length - 1;
  };
  for (let k = 0; k < tris.length; k += 3) {
    const s0 = side(tris[k]), s1 = side(tris[k + 1]), s2 = side(tris[k + 2]);
    // Most lie on one side of it: as they are.
    if ((s0 < 1 && s1 < 1 && s2 < 1) || (s0 > -1 && s1 > -1 && s2 > -1)) { out?.push(tris[k], tris[k + 1], tris[k + 2]); continue; }
    out ||= tris.slice(0, k);
    // Turned so that the first corner is on the line, or alone on its side of it.
    const first = s0 === 0 || s1 === s2 ? 0 : s1 === 0 || s0 === s2 ? 1 : 2, p = tris[k + first], q = tris[k + (first + 1) % 3], r = tris[k + (first + 2) % 3];
    if (s0 === 0 || s1 === 0 || s2 === 0) { const m = between(q, r); out.push(p, q, m, p, m, r); continue; }
    const m = between(p, q), n = between(p, r);
    out.push(p, m, n, m, q, r, m, r, n);
  }
  return out || tris;
}

// A piece (outer rings anticlockwise, holes clockwise) in triangles, each
// outer with the holes in it.
function triangles(paths, fn) {
  // A hole cut by the cell's edge lies on its outer's: as one again, they are apart.
  if (paths.some(p => area(p) < 0)) paths = union(paths, FillRule.NonZero);
  const outers = paths.filter(p => area(p) > 0), holes = paths.filter(p => area(p) < 0);
  for (const o of outers) {
    const mine = holes.filter(h => h.some(q => pointInPolygon(q, o) === PointInPolygonResult.IsInside)), flat = [], at = [];
    for (const r of [o, ...mine]) {
      if (r !== o) at.push(flat.length / 2);
      for (const q of r) flat.push(q.x / U, q.y / U);
    }
    const tris = earcut(flat, at);
    // Each anticlockwise.
    for (let k = 0; k < tris.length; k += 3) {
      const a = tris[k] * 2, b = tris[k + 1] * 2, c = tris[k + 2] * 2;
      if ((flat[b] - flat[a]) * (flat[c + 1] - flat[a + 1]) - (flat[b + 1] - flat[a + 1]) * (flat[c] - flat[a]) < 0) [tris[k + 1], tris[k + 2]] = [tris[k + 2], tris[k + 1]];
    }
    const pts = [];
    for (let k = 0; k < flat.length; k += 2) pts.push([flat[k], flat[k + 1]]);
    fn(pts, tris);
  }
}
