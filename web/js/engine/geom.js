// Plane geometry for bake.js, in metres, as routes/bake.py has it from
// shapely and Pillow: a geometry from wkb.js in the route's frame, areas
// and centroids, distances to many lines at once, the smallest rectangle
// round a polygon, simplifying an outline, points along a line, and
// filling a polygon on a grid the way Pillow does. Lines and rings are
// Float64Arrays of x y x y..., a ring closed (its last point its first).
// Prototype (docs/world3d.md).

const M = 111195.08; // m per degree of latitude, as route.js

// A geometry of wkb.js in metres east and north of (lat0, lon0), its own
// arrays changed: { type, points, lines, polys, box }. points: one array of
// all its points; lines: its lines; polys: its polygons, each its rings,
// the outer first. box: [x0, y0, x1, y1]. Z and M are dropped.
export function local(g, lat0, lon0) {
  const kx = M * Math.cos((lat0 * Math.PI) / 180), stride = g.dims.length, box = [Infinity, Infinity, -Infinity, -Infinity];
  const move = a => {
    const out = stride === 2 ? a : new Float64Array((a.length / stride) * 2);
    for (let i = 0, o = 0; i < a.length; i += stride, o += 2) {
      const x = (a[i] - lon0) * kx, y = (a[i + 1] - lat0) * M;
      out[o] = x;
      out[o + 1] = y;
      if (x < box[0]) box[0] = x;
      if (y < box[1]) box[1] = y;
      if (x > box[2]) box[2] = x;
      if (y > box[3]) box[3] = y;
    }
    return out;
  };
  const out = { type: g.type, points: null, lines: [], polys: [], box };
  const add = (type, c) => {
    if (type === 'Point' || type === 'MultiPoint') out.points = move(c);
    else if (type === 'LineString') out.lines.push(move(c));
    else if (type === 'MultiLineString') for (const l of c) out.lines.push(move(l));
    else if (type === 'Polygon') out.polys.push(c.map(move));
    else if (type === 'MultiPolygon') for (const p of c) out.polys.push(p.map(move));
  };
  if (g.type === 'GeometryCollection') for (const p of g.geometries) add(p.type, p.coords);
  else add(g.type, g.coords);
  return out;
}

export const polygonal = g => g.type === 'Polygon' || g.type === 'MultiPolygon';

// Twice the signed area of a ring (counterclockwise positive).
function twice(r) {
  let s = 0;
  for (let i = 0; i + 3 < r.length; i += 2) s += r[i] * r[i + 3] - r[i + 2] * r[i + 1];
  return s;
}

// A polygon's area: its outer ring's less its holes'.
export const area = rings => rings.reduce((s, r, i) => s + (i ? -1 : 1) * Math.abs(twice(r)) / 2, 0);
export const areaOf = g => g.polys.reduce((s, p) => s + area(p), 0);

// The polygon of the most area (shapely's max by area: the first of equals).
export const largest = g => g.polys.reduce((a, p) => (area(p) > area(a) ? p : a), g.polys[0]);

// The centroid of polygons, by area (holes take away).
export function centroid(polys) {
  let sa = 0, sx = 0, sy = 0;
  for (const rings of polys) {
    for (const [k, r] of rings.entries()) {
      const sign = (k ? -1 : 1) * Math.sign(twice(r));
      for (let i = 0; i + 3 < r.length; i += 2) {
        const c = (r[i] * r[i + 3] - r[i + 2] * r[i + 1]) * sign;
        sa += c;
        sx += (r[i] + r[i + 2]) * c;
        sy += (r[i + 1] + r[i + 3]) * c;
      }
    }
  }
  return [sx / (3 * sa), sy / (3 * sa)];
}

// Whether (x, y) lies in a ring (even-odd), in a polygon (and in no hole).
function inRing(r, x, y) {
  let inside = false;
  for (let i = 0; i + 3 < r.length; i += 2) {
    const ay = r[i + 1], by = r[i + 3];
    if (ay > y !== by > y && x < r[i] + ((y - ay) * (r[i + 2] - r[i])) / (by - ay)) inside = !inside;
  }
  return inside;
}
export const inPolygon = (rings, x, y) => inRing(rings[0], x, y) && !rings.slice(1).some(h => inRing(h, x, y));

// The squared distance from (x, y) to the segment a-b.
export function segDist2(x, y, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
  let t = l ? ((x - ax) * dx + (y - ay) * dy) / l : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const ex = ax + t * dx - x, ey = ay + t * dy - y;
  return ex * ex + ey * ey;
}

function crosses(ax, ay, bx, by, cx, cy, dx, dy) {
  const o = (px, py, qx, qy, rx, ry) => Math.sign((qx - px) * (ry - py) - (qy - py) * (rx - px));
  const o1 = o(ax, ay, bx, by, cx, cy), o2 = o(ax, ay, bx, by, dx, dy), o3 = o(cx, cy, dx, dy, ax, ay), o4 = o(cx, cy, dx, dy, bx, by);
  return o1 !== o2 && o3 !== o4;
}

const boxDist2 = (b, x, y) => {
  const dx = Math.max(b[0] - x, 0, x - b[2]), dy = Math.max(b[1] - y, 0, y - b[3]);
  return dx * dx + dy * dy;
};
const boxesDist2 = (a, b) => {
  const dx = Math.max(a[0] - b[2], 0, b[0] - a[2]), dy = Math.max(a[1] - b[3], 0, b[1] - a[3]);
  return dx * dx + dy * dy;
};

// Many lines (the route, or roads), in runs of up to 16 segments, each with
// its box, and the runs in squares of 64 m: which lines come near a point,
// how near, and whether a geometry comes within m of them.
export class Lines {
  constructor(lines) {
    this.lines = lines;
    this.runs = [];
    for (const [id, l] of lines.entries()) {
      for (let s = 0; s + 3 < l.length; s += 32) {
        const e = Math.min(l.length, s + 34), b = [Infinity, Infinity, -Infinity, -Infinity];
        for (let i = s; i < e; i += 2) {
          b[0] = Math.min(b[0], l[i]); b[1] = Math.min(b[1], l[i + 1]); b[2] = Math.max(b[2], l[i]); b[3] = Math.max(b[3], l[i + 1]);
        }
        this.runs.push({ id, s, e, b });
      }
    }
    this.squares = new Map();
    for (const [k, r] of this.runs.entries()) {
      for (let i = Math.floor(r.b[0] / 64); i <= Math.floor(r.b[2] / 64); i++) {
        for (let j = Math.floor(r.b[1] / 64); j <= Math.floor(r.b[3] / 64); j++) {
          const key = i * 1e6 + j;
          (this.squares.get(key) ?? this.squares.set(key, []).get(key)).push(k);
        }
      }
    }
  }

  // Each line within r of (x, y) once, with its distance: fn(id, d).
  near(x, y, r, fn) {
    const best = new Map(), seen = new Set(), r2 = r * r;
    for (let i = Math.floor((x - r) / 64); i <= Math.floor((x + r) / 64); i++) {
      for (let j = Math.floor((y - r) / 64); j <= Math.floor((y + r) / 64); j++) {
        for (const k of this.squares.get(i * 1e6 + j) ?? []) {
          if (seen.has(k)) continue;
          seen.add(k);
          const run = this.runs[k];
          if (boxDist2(run.b, x, y) > r2) continue;
          const l = this.lines[run.id];
          let d = best.get(run.id) ?? Infinity;
          for (let s = run.s; s + 3 < run.e; s += 2) d = Math.min(d, segDist2(x, y, l[s], l[s + 1], l[s + 2], l[s + 3]));
          if (d <= r2) best.set(run.id, d);
        }
      }
    }
    for (const [id, d] of [...best].sort((a, b) => a[0] - b[0])) fn(id, Math.sqrt(d));
  }

  // The distance from (x, y) to the nearest line.
  dist(x, y) {
    let d = Infinity;
    for (const run of this.runs) {
      if (boxDist2(run.b, x, y) >= d) continue;
      const l = this.lines[run.id];
      for (let s = run.s; s + 3 < run.e; s += 2) d = Math.min(d, segDist2(x, y, l[s], l[s + 1], l[s + 2], l[s + 3]));
    }
    return Math.sqrt(d);
  }

  // Whether geometry g (local's) comes within m of a line, as shapely's
  // dwithin: a polygon round a line is at 0.
  within(g, m) {
    if (m === Infinity) return true;
    const m2 = m * m, runs = this.runs.filter(r => boxesDist2(r.b, g.box) <= m2);
    if (!runs.length) return false;
    const parts = [...g.lines, ...g.polys.flat()];
    const close = (x, y) => runs.some(run => {
      if (boxDist2(run.b, x, y) > m2) return false;
      const l = this.lines[run.id];
      for (let s = run.s; s + 3 < run.e; s += 2) if (segDist2(x, y, l[s], l[s + 1], l[s + 2], l[s + 3]) <= m2) return true;
      return false;
    });
    if (g.points) for (let i = 0; i < g.points.length; i += 2) if (close(g.points[i], g.points[i + 1])) return true;
    for (const p of parts) for (let i = 0; i < p.length; i += 2) if (close(p[i], p[i + 1])) return true;
    // A line's points near g's lines, or inside its polygons; a crossing.
    for (const run of runs) {
      const l = this.lines[run.id];
      for (let s = run.s; s < run.e; s += 2) {
        const x = l[s], y = l[s + 1];
        if (boxDist2(g.box, x, y) > m2) continue;
        for (const p of parts) for (let i = 0; i + 3 < p.length; i += 2) if (segDist2(x, y, p[i], p[i + 1], p[i + 2], p[i + 3]) <= m2) return true;
        if (g.polys.some(rings => inPolygon(rings, x, y))) return true;
      }
      for (let s = run.s; s + 3 < run.e; s += 2) {
        for (const p of parts) {
          for (let i = 0; i + 3 < p.length; i += 2) if (crosses(l[s], l[s + 1], l[s + 2], l[s + 3], p[i], p[i + 1], p[i + 2], p[i + 3])) return true;
        }
      }
    }
    return false;
  }
}

// The distance from (x, y) to a polygon: 0 inside.
export function polygonDist(rings, x, y) {
  if (inPolygon(rings, x, y)) return 0;
  let d = Infinity;
  for (const r of rings) for (let i = 0; i + 3 < r.length; i += 2) d = Math.min(d, segDist2(x, y, r[i], r[i + 1], r[i + 2], r[i + 3]));
  return Math.sqrt(d);
}

// The convex hull of a ring's points (Andrew's monotone chain), counterclockwise.
function hull(r) {
  const p = [];
  for (let i = 0; i < r.length; i += 2) p.push([r[i], r[i + 1]]);
  p.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [], upper = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower.at(-2), lower.at(-1), q) <= 0) lower.pop();
    lower.push(q);
  }
  for (const q of p.reverse()) {
    while (upper.length >= 2 && cross(upper.at(-2), upper.at(-1), q) <= 0) upper.pop();
    upper.push(q);
  }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}

// The rectangle of least area round a polygon's outer ring (shapely's
// minimum_rotated_rectangle): its centre, its long and short side, the
// angle of its long side (−π..π; a rectangle turned half round is the
// same), its area.
export function rectangle(ring) {
  const h = hull(ring);
  let best = null;
  for (let k = 0; k < h.length; k++) {
    const [ax, ay] = h[k], [bx, by] = h[(k + 1) % h.length], len = Math.hypot(bx - ax, by - ay);
    if (!len) continue;
    const ux = (bx - ax) / len, uy = (by - ay) / len;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const [x, y] of h) {
      const u = x * ux + y * uy, v = -x * uy + y * ux;
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    }
    const a = (u1 - u0) * (v1 - v0);
    if (!best || a < best.area) best = { area: a, ux, uy, u0, u1, v0, v1 };
  }
  if (!best) return null;
  const { ux, uy, u0, u1, v0, v1 } = best, cu = (u0 + u1) / 2, cv = (v0 + v1) / 2, du = u1 - u0, dv = v1 - v0;
  return { x: cu * ux - cv * uy, y: cu * uy + cv * ux, long: Math.max(du, dv), short: Math.min(du, dv),
    angle: du >= dv ? Math.atan2(uy, ux) : Math.atan2(ux, -uy), area: best.area };
}

// A ring simplified as GEOS's TopologyPreservingSimplifier does it (that of
// shapely's simplify), without its checks against crossing the other
// rings: Douglas-Peucker, cut at least twice from the start, then the
// start itself dropped where it lies within tol of the line past it.
export function simplify(r, tol) {
  const n = r.length / 2, segs = [];
  const size = () => (segs.length ? segs.length + 1 : 0);
  const section = (i, j, depth) => {
    if (i + 1 === j) { segs.push([i, j]); return; }
    let ok = !(size() < 4 && depth + 2 < 4), far = i, most = -1;
    for (let k = i + 1; k < j; k++) {
      const d = segDist2(r[2 * k], r[2 * k + 1], r[2 * i], r[2 * i + 1], r[2 * j], r[2 * j + 1]);
      if (d > most) { most = d; far = k; }
    }
    if (Math.sqrt(most) > tol) ok = false;
    if (ok) { segs.push([i, j]); return; }
    section(i, far, depth + 1);
    section(far, j, depth + 1);
  };
  section(0, n - 1, 0);
  if (size() > 4) {
    const first = segs[0], last = segs.at(-1);
    const [a, e, b] = [last[0], first[0], first[1]];
    if (Math.sqrt(segDist2(r[2 * e], r[2 * e + 1], r[2 * a], r[2 * a + 1], r[2 * b], r[2 * b + 1])) <= tol) {
      first[0] = a;
      segs.pop();
    }
  }
  const out = new Float64Array(2 * (segs.length + 1));
  out[0] = r[2 * segs[0][0]];
  out[1] = r[2 * segs[0][0] + 1];
  segs.forEach(([, j], k) => { out[2 * k + 2] = r[2 * j]; out[2 * k + 3] = r[2 * j + 1]; });
  return out;
}

// Along a line: its length, the point d m along it, how far along it lies
// nearest to (x, y), and the part of it from a to b m.
export function length(l) {
  let s = 0;
  for (let i = 0; i + 3 < l.length; i += 2) s += Math.hypot(l[i + 2] - l[i], l[i + 3] - l[i + 1]);
  return s;
}

export function along(l, d) {
  d = Math.max(0, d);
  for (let i = 0; i + 3 < l.length; i += 2) {
    const s = Math.hypot(l[i + 2] - l[i], l[i + 3] - l[i + 1]);
    if (d <= s && s > 0) return [l[i] + ((l[i + 2] - l[i]) * d) / s, l[i + 1] + ((l[i + 3] - l[i + 1]) * d) / s];
    d -= s;
  }
  return [l.at(-2), l.at(-1)];
}

export function project(l, x, y) {
  let best = Infinity, at = 0, run = 0;
  for (let i = 0; i + 3 < l.length; i += 2) {
    const dx = l[i + 2] - l[i], dy = l[i + 3] - l[i + 1], s2 = dx * dx + dy * dy, s = Math.sqrt(s2);
    const t = s2 ? Math.min(1, Math.max(0, ((x - l[i]) * dx + (y - l[i + 1]) * dy) / s2)) : 0;
    const ex = l[i] + t * dx - x, ey = l[i + 1] + t * dy - y, d = ex * ex + ey * ey;
    if (d < best) { best = d; at = run + t * s; }
    run += s;
  }
  return at;
}

// As shapely.ops.substring, for 0 <= a < b: the points between, and the two ends.
export function substring(l, a, b) {
  const L = length(l);
  a = Math.max(a, 0);
  b = Math.min(b, L);
  const out = [...along(l, a)];
  let run = 0;
  for (let i = 0; i + 3 < l.length; i += 2) {
    if (a < run && run < b) out.push(l[i], l[i + 1]);
    else if (run >= b) break;
    run += Math.hypot(l[i + 2] - l[i], l[i + 3] - l[i + 1]);
  }
  out.push(...along(l, b));
  return Float64Array.from(out);
}

// ---------- filling polygons as Pillow does (ImageDraw.polygon) ----------
// Its src/libImaging/Draw.c of Pillow 13: the corners cut to whole pixels
// (towards 0), each row of pixels y crossed at y by the edges, in floats of
// 32 bits, and its quirks at the corners kept, so that a grid comes out as
// bake.py's.

const f32 = Math.fround;
const roundf = x => Math.sign(x) * Math.floor(Math.abs(x) + 0.5);
const up = f => (f >= 0 ? Math.floor(f32(f + 0.5)) : -Math.floor(Math.abs(f) + 0.5));
const down = f => (f >= 0 ? Math.ceil(f32(f - 0.5)) : -Math.ceil(Math.abs(f) - 0.5));

function edge(x0, y0, x1, y1) {
  return { xmin: Math.min(x0, x1), xmax: Math.max(x0, x1), ymin: Math.min(y0, y1), ymax: Math.max(y0, y1), x0, y0,
    dx: y0 === y1 ? 0 : f32(f32(x1 - x0) / (y1 - y0)) };
}

function hline(mask, w, h, x0, y, x1, ink) {
  if (y < 0 || y >= h) return;
  if (x0 < 0) x0 = 0;
  else if (x0 >= w) return;
  if (x1 < 0) return;
  if (x1 >= w) x1 = w - 1;
  if (x0 <= x1) mask.fill(ink, y * w + x0, y * w + x1 + 1);
}

const xAt = (e, y) => f32(f32(f32(y - e.y0) * e.dx) + e.x0);

// Fills a ring on mask (w × h, a byte each) with ink: xy its points in
// pixels, as Pillow takes them, the ring closed or not.
export function fill(mask, w, h, xy, ink) {
  const n = xy.length / 2, p = Int32Array.from(xy, Math.trunc), edges = [];
  let i = 0;
  for (; i < n - 1; i++) {
    const x0 = p[2 * i], y0 = p[2 * i + 1], x1 = p[2 * i + 2], y1 = p[2 * i + 3];
    if (y0 === y1 && i !== 0 && y0 === p[2 * i - 1]) {
      const last = edges.at(-1);
      if (x1 > x0 && x0 > p[2 * i - 2]) { last.xmax = x1; continue; }
      if (x1 < x0 && x0 < p[2 * i - 2]) { last.xmin = x1; continue; }
    }
    edges.push(edge(x0, y0, x1, y1));
  }
  if (p[2 * i] !== p[0] || p[2 * i + 1] !== p[1]) edges.push(edge(p[2 * i], p[2 * i + 1], p[0], p[1]));
  let ymin = h - 1, ymax = 0;
  const table = [];
  for (const e of edges) {
    ymin = Math.min(ymin, e.ymin);
    ymax = Math.max(ymax, e.ymax);
    if (e.ymin === e.ymax) hline(mask, w, h, e.xmin, e.ymin, e.xmax, ink);
    else table.push(e);
  }
  ymin = Math.max(ymin, 0);
  ymax = Math.min(ymax, h);
  // The edges that a row crosses, in the order of the table: Pillow goes
  // through all of them each row; the same, sooner.
  table.forEach((e, k) => { e.k = k; });
  const starts = [...table].sort((a, b) => a.ymin - b.ymin || a.k - b.k);
  const xx = new Float32Array(table.length * 2);
  let active = [], next = 0;
  for (let y = ymin; y <= ymax; y++) {
    let added = false;
    while (next < starts.length && starts[next].ymin <= y) { active.push(starts[next++]); added = true; }
    if (added) active.sort((a, b) => a.k - b.k);
    if (active.some(e => e.ymax < y)) active = active.filter(e => e.ymax >= y);
    let j = 0;
    for (let a = 0; a < active.length; a++) {
      const cur = active[a];
      xx[j++] = xAt(cur, y);
      if (y === cur.ymax && y < ymax) {
        xx[j] = xx[j - 1];
        j++;
      } else if ((y === cur.ymin || y === cur.ymax) && cur.dx !== 0) {
        // Pillow's "connect discontiguous corners".
        for (let b = 0; b < a; b++) {
          const o = active[b];
          if ((y !== o.ymin && y !== o.ymax) || o.dx === 0) continue;
          if (roundf(xx[j - 1]) !== roundf(xAt(o, y))) continue;
          const off = y === cur.ymax ? -1 : 1, adj = xAt(cur, y + off);
          if (y + off >= o.ymin && y + off <= o.ymax) {
            const adjo = xAt(o, y + off);
            if (xx[j - 1] > f32(adj + 1) && xx[j - 1] > f32(adjo + 1)) xx[j - 1] = f32(roundf(Math.max(adj, adjo)) + 1);
            else if (xx[j - 1] < f32(adj - 1) && xx[j - 1] < f32(adjo - 1)) xx[j - 1] = f32(roundf(Math.min(adj, adjo)) - 1);
            break;
          }
        }
      }
    }
    const row = xx.subarray(0, j).sort();
    for (let k = 1; k < j; k += 2) hline(mask, w, h, up(row[k - 1]), y, down(row[k]), ink);
  }
}
