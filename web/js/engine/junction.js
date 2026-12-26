// Where roads meet (scenery.js; docs/world3d.md, "The
// roads"): between two roads that leave a point a kerb, round, so that
// the corner between them is paved; and which two of them are the main road.

const ARC = Math.PI / 12; // a kerb's points, 15° apart
const STRAIGHT = 0.05;    // rad: two arms this close to straight on (or wider) have no kerb between them
const REACH = 12;         // m along its arms a kerb reaches at most: a narrower corner has a smaller radius
const AHEAD = 8;          // m out along an arm: which way it leaves, before its kerb's reach is known

// Which way a line [[x, y]] (from where the roads meet) leaves: its unit
// way to its point `at` m along it, or null where it is shorter than 10 cm.
export function wayOut(line, at) {
  const [x0, y0] = line[0];
  let k = 0, d = 0, x = x0, y = y0;
  while (k + 1 < line.length) {
    const [ax, ay] = line[k], [bx, by] = line[k + 1], l = Math.hypot(bx - ax, by - ay);
    if (d + l >= at) { const f = (at - d) / (l || 1); x = ax + (bx - ax) * f; y = ay + (by - ay) * f; break; }
    d += l; k++; [x, y] = line[k];
  }
  const l = Math.hypot(x - x0, y - y0);
  return l < 0.1 ? null : [(x - x0) / l, (y - y0) / l];
}

// A line [[x, y]] o m to its left (mitred at its corners), on straight past
// its end so far as to reach REACH m out in any case.
function aside(line, o) {
  const n = line.length, out = [];
  for (let i = 0; i < n; i++) {
    // The normals of the piece before it and the one after: at either end the one there is.
    const a = line[Math.max(0, i - 1)], p = line[i], b = line[Math.min(n - 1, i + 1)], one = i ? a : p, to = i ? p : b;
    const l1 = Math.hypot(to[0] - one[0], to[1] - one[1]) || 1, ux = -(to[1] - one[1]) / l1, uy = (to[0] - one[0]) / l1, both = i > 0 && i < n - 1;
    const l2 = both ? Math.hypot(b[0] - p[0], b[1] - p[1]) || 1 : 1, mx = both ? ux + -(b[1] - p[1]) / l2 : ux, my = both ? uy + (b[0] - p[0]) / l2 : uy;
    const ml = Math.hypot(mx, my) || 1, k = Math.max(0.5, (mx * ux + my * uy) / ml);
    out.push([p[0] + (mx / ml / k) * o, p[1] + (my / ml / k) * o]);
  }
  const [x0, y0] = out.at(-2) || line[0], [x1, y1] = out.at(-1), l = Math.hypot(x1 - x0, y1 - y0) || 1;
  out.push([x1 + ((x1 - x0) / l) * 2 * REACH, y1 + ((y1 - y0) / l) * 2 * REACH]);
  return out;
}

// Where two lines first cross, nearest their starts: [x, y, how far along the one, along the other], or null.
function crossing(P, Q) {
  let best = null;
  for (let i = 1, si = 0; i < P.length; i++) {
    const ax = P[i - 1][0], ay = P[i - 1][1], ux = P[i][0] - ax, uy = P[i][1] - ay, ul = Math.sqrt(ux * ux + uy * uy);
    for (let j = 1, sj = 0; j < Q.length; j++) {
      const cx = Q[j - 1][0], cy = Q[j - 1][1], vx = Q[j][0] - cx, vy = Q[j][1] - cy, vl = Math.sqrt(vx * vx + vy * vy), d = ux * vy - uy * vx;
      const f = ((cx - ax) * vy - (cy - ay) * vx) / d, g = ((cx - ax) * uy - (cy - ay) * ux) / d;
      if (Math.abs(d) >= 1e-12 && f >= 0 && f <= 1 && g >= 0 && g <= 1) {
        const s = si + f * ul, t = sj + g * vl;
        if (!best || s + t < best[2] + best[3]) best = [ax + ux * f, ay + uy * f, s, t];
      }
      sj += vl;
    }
    si += ul;
  }
  return best;
}

// The points of a line's edge o m to its left (right where o < 0), from
// past `from` m along it to short of `to`.
function edge(line, o, from, to) {
  const side = aside(line, o), out = [];
  for (let i = 1, s = 0; i < line.length; i++) {
    s += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
    if (s >= to - 0.05) break;
    if (s > from + 0.05) out.push(side[i]);
  }
  return out;
}

// The point of a line nearest (x, y): [x, y, how far along it].
function foot(line, x, y) {
  let best = null, s = 0;
  for (let i = 0; i + 1 < line.length; i++) {
    const [ax, ay] = line[i], [bx, by] = line[i + 1], l2 = (bx - ax) ** 2 + (by - ay) ** 2, l = Math.sqrt(l2);
    const f = l2 ? Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / l2)) : 0, px = ax + (bx - ax) * f, py = ay + (by - ay) * f;
    const d = Math.hypot(px - x, py - y);
    if (!best || d < best.d) best = { d, p: [px, py, s + f * l] };
    s += l;
  }
  return best.p;
}

// The kerbs where roads meet at the first point of their lines: arms
// [{ line: [[x, y]] out along the road, w: half its width, r: its kerb's
// radius }]. Between each arm and the next anticlockwise, except where they
// run on nearly straight or round the outside of a bend: the circle that
// touches the edges of both as they run, of the smaller radius of the two,
// less where it would reach further than REACH m along them (none where
// even a small one would: side by side). Its middle is where their edges,
// moved out by the radius, cross. Of each: the ring from where their edges
// cross, along the one, round the kerb and back along the other,
// anticlockwise, and how far out along the one arm (t) and the other (s)
// it leaves their edges. { u: [[x, y]] each arm's way
// out (null: too short), kerbs: [{ i, j, ring, t, s }], throat: [m] how far
// out along each arm its kerbs reach }.
export function kerbs(given) {
  // Each line without a point that repeats the one before it, and only so
  // far as a kerb could reach along it, its edge moved out by its radius.
  const arms = given.map(a => {
    const line = [a.line[0]], far = 3 * REACH + 2 * (a.w + a.r);
    for (let k = 1, s = 0; k < a.line.length && s < far; k++) {
      const [px, py] = line.at(-1), l = Math.hypot(a.line[k][0] - px, a.line[k][1] - py);
      if (l > 0.01) { line.push(a.line[k]); s += l; }
    }
    return { ...a, line };
  });
  const [x0, y0] = arms[0].line[0], u = arms.map(a => wayOut(a.line, AHEAD)), ang = i => Math.atan2(u[i][1], u[i][0]);
  const ord = arms.map((_, i) => i).filter(i => u[i]).sort((i, j) => ang(i) - ang(j));
  const throat = arms.map(() => 0), out = [];
  // The middle of the circle of radius r: [x, y, t, s], or null.
  const middle = (A, B, r) => crossing(aside(A.line, A.w + r), aside(B.line, -(B.w + r)));
  for (let k = 0; k < ord.length && ord.length > 1; k++) {
    const i = ord[k], j = ord[(k + 1) % ord.length], A = arms[i], B = arms[j];
    let th = ang(j) - ang(i);
    if (th <= 1e-9) th += 2 * Math.PI;
    if (th >= Math.PI - STRAIGHT) continue;
    let r = Math.min(A.r, B.r), c = middle(A, B, r);
    if (!c || Math.max(c[2], c[3]) > REACH) {
      // Smaller, halving the step, until it reaches no further than REACH.
      let lo = 0.3, hi = r;
      c = middle(A, B, lo);
      if (!c || Math.max(c[2], c[3]) > REACH) continue;
      r = lo;
      for (let q = 0; q < 10; q++) {
        const mid = (lo + hi) / 2, m = middle(A, B, mid);
        if (m && Math.max(m[2], m[3]) <= REACH) { lo = mid; r = mid; c = m; } else hi = mid;
      }
    }
    if (!c) continue;
    // Where it touches each edge: past the foot of its middle on that road's line.
    const [cx, cy] = c, fa = foot(A.line, cx, cy), fb = foot(B.line, cx, cy);
    const touch = ([px, py], w) => { const l = Math.hypot(cx - px, cy - py) || 1; return [px + ((cx - px) / l) * w, py + ((cy - py) / l) * w]; };
    const ta = touch(fa, A.w), tb = touch(fb, B.w);
    // Round the middle clockwise, from A's edge to B's: the side towards the point.
    const a0 = Math.atan2(ta[1] - cy, ta[0] - cx);
    let a1 = Math.atan2(tb[1] - cy, tb[0] - cx);
    while (a1 > a0) a1 -= 2 * Math.PI;
    if (a0 - a1 > Math.PI) continue;
    // From the corner where their edges cross, out along A's edge, round the
    // kerb, and back along B's.
    const corner = crossing(aside(A.line, A.w), aside(B.line, -B.w)) || [x0, y0, 0, 0];
    const m = Math.max(2, Math.ceil((a0 - a1) / ARC)), ring = [[corner[0], corner[1]], ...edge(A.line, A.w, corner[2], fa[2])];
    for (let q = 0; q <= m; q++) {
      const a = a0 + ((a1 - a0) * q) / m;
      ring.push(q === 0 ? ta : q === m ? tb : [cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    }
    ring.push(...edge(B.line, -B.w, corner[3], fb[2]).reverse());
    out.push({ i, j, ring, t: fa[2], s: fb[2] });
    throat[i] = Math.max(throat[i], fa[2]);
    throat[j] = Math.max(throat[j], fb[2]);
  }
  return { u, kerbs: out, throat };
}

// Which two arms are the main road: the two of a higher class than all
// others there, also round a bend, but not side by side; else, of those at least 120° apart, the
// pair of the highest class (rank, the lower of the two first); then one
// road through (an arm that runs on from another: its `from`), before a
// pair of a higher class on one side; else the straighter. Where no two are
// that far apart, as at a hairpin, one road through. [i, j], or null.
export function mainOf(arms) {
  let best = null, score = -Infinity;
  const ranks = arms.map(a => a.rank).sort((a, b) => b - a);
  for (let i = 0; i < arms.length; i++) for (let j = i + 1; j < arms.length; j++) {
    const [A, B] = [arms[i], arms[j]], c = A.u[0] * B.u[0] + A.u[1] * B.u[1], one = A.from === j || B.from === i;
    const least = Math.min(A.rank, B.rank), over = least === ranks[1] && least > ranks[2];
    if (c > (one ? 0.9 : over ? 0.5 : -0.5)) continue;
    const v = (over ? 1e4 : 0) - (c > -0.5 && !over ? 1e4 : 0) + least * 100 + (one ? 50 : 0) + (A.rank + B.rank) * 10 - c;
    if (v > score) { score = v; best = [i, j]; }
  }
  return best;
}

// How a road's class ranks at a junction: the main road is the higher; of two of one class the paved one.
const RANKS = { motorway: 7, trunk: 6, primary: 6, secondary: 5, tertiary: 4, unclassified: 3, residential: 3, living_street: 2, service: 2, cycleway: 1.5 };
const LOOSE = /gravel|dirt|unpaved|compacted|ground|grass|sand/;
export const rankOf = (k, surf) => (RANKS[k] ?? 1) - (LOOSE.test(surf) ? 0.1 : 0);
