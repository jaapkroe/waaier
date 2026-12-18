// Where roads meet (scenery.js builds them): a junction is one piece of
// road made from its arms, the roads that leave it. Beside each arm its
// edges run straight; between two arms they meet in a kerb rounded with a
// radius; straight on, or round the outside of a bend, they run on. Each
// arm's own road begins where the junction ends: its throat. Of the arms
// two are the main road, the others give way. docs/world3d.md, "Junctions".
import { earcut } from './things.js';

const ARC = Math.PI / 12; // a kerb's points, 15° apart
const STRAIGHT = 0.05;    // rad: two arms this close to straight on meet without a kerb

// The outline of a junction round its middle (0, 0), arms [{ u: [x, y] the
// unit way out, w: half its width, r: the radius of the kerbs beside it,
// most: how far its throat may lie }]. { ring: [[x, y]] anticlockwise,
// tris: [[i, j, k]] of the ring, throat: [m] of each arm in their order,
// corners: [{ i, j, t, s, edge }]: between arm i and the next
// anticlockwise, j, how far out the kerb leaves i's left edge (t) and meets
// j's right (s), and the outline from the one's end to the other's (edge) }.
export function outline(arms) {
  const n = arms.length, ang = a => Math.atan2(a.u[1], a.u[0]);
  const ord = arms.map((_, i) => i).sort((i, j) => ang(arms[i]) - ang(arms[j]));
  const left = (a, t) => [a.u[0] * t - a.u[1] * a.w, a.u[1] * t + a.u[0] * a.w];
  const right = (a, t) => [a.u[0] * t + a.u[1] * a.w, a.u[1] * t - a.u[0] * a.w];
  const throat = arms.map(() => 0.3);
  // Between each arm and the next anticlockwise: how far out the kerb meets
  // the first's left edge (t) and the next's right edge (s), and its points.
  const corners = ord.map((i, k) => {
    const A = arms[i], j = ord[(k + 1) % n], B = arms[j];
    let th = ang(B) - ang(A);
    if (th <= 1e-9) th += 2 * Math.PI;
    if (th > Math.PI + STRAIGHT) {
      // The outside of a bend: round about the middle, from the one edge to the other.
      const a0 = ang(A) + Math.PI / 2, m = Math.max(1, Math.ceil((th - Math.PI) / ARC)), pts = [];
      for (let q = 0; q <= m; q++) { const a = a0 + ((th - Math.PI) * q) / m, w = A.w + ((B.w - A.w) * q) / m; pts.push([Math.cos(a) * w, Math.sin(a) * w]); }
      return { i, j, t: 0, s: 0, pts };
    }
    if (th >= Math.PI - STRAIGHT) return { i, j, t: 0, s: 0, pts: [] };
    // Where the two edges cross: A's left at t, B's right at s.
    const [lx, ly] = left(A, 0), [rx, ry] = right(B, 0), det = -(A.u[0] * B.u[1] - A.u[1] * B.u[0]);
    const cx = rx - lx, cy = ry - ly;
    const t = (cx * -B.u[1] + B.u[0] * cy) / det, s = (A.u[0] * cy - A.u[1] * cx) / det;
    // The kerb: as round as the arms leave room for, tangent to both edges.
    const tan = Math.tan(th / 2);
    let r = Math.min(A.r, B.r, (A.most - t) * tan, (B.most - s) * tan);
    if (!(r > 0)) {
      // No room: the arms still lie over each other where they end, their
      // ends meet across (the ring below).
      return { i, j, t: Math.min(Math.max(t, 0), A.most), s: Math.min(Math.max(s, 0), B.most), over: true, pts: [] };
    }
    const e = r / tan, p0 = left(A, t + e), p1 = right(B, s + e);
    const bx = A.u[0] + B.u[0], by = A.u[1] + B.u[1], bl = Math.hypot(bx, by) || 1, k2 = r / Math.sin(th / 2);
    const [ox, oy] = left(A, t), mx = ox + (bx / bl) * k2, my = oy + (by / bl) * k2;
    const a0 = Math.atan2(p0[1] - my, p0[0] - mx), a1 = Math.atan2(p1[1] - my, p1[0] - mx);
    const sweep = Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0)), m = Math.max(1, Math.ceil(Math.abs(sweep) / ARC)), pts = [];
    for (let q = 0; q <= m; q++) { const a = a0 + (sweep * q) / m; pts.push([mx + Math.cos(a) * r, my + Math.sin(a) * r]); }
    return { i, j, t: t + e, s: s + e, pts };
  });
  // Each arm's throat: past both its kerbs, within its most.
  for (const c of corners) {
    throat[c.i] = Math.max(throat[c.i], c.t);
    throat[c.j] = Math.max(throat[c.j], c.s);
  }
  arms.forEach((a, i) => { throat[i] = Math.min(a.most, throat[i]); });
  // Where two arms lie over each other to their ends: where the two ends
  // cross, if they do (else straight from the one's to the other's).
  corners.forEach(c => {
    if (!c.over) return;
    const A = arms[c.i], B = arms[c.j], det = A.u[0] * B.u[1] - A.u[1] * B.u[0];
    const x = [(throat[c.i] * B.u[1] - throat[c.j] * A.u[1]) / det, (A.u[0] * throat[c.j] - B.u[0] * throat[c.i]) / det];
    const on = (a, t) => Math.abs((x[0] - a.u[0] * t) * -a.u[1] + (x[1] - a.u[1] * t) * a.u[0]) <= a.w + 1e-6;
    if (Math.abs(det) > 1e-6 && on(A, throat[c.i]) && on(B, throat[c.j])) c.pts = [x];
    else { c.over = false; c.pts = []; }
  });
  const ring = [];
  ord.forEach((i, k) => {
    const c = corners[k];
    if (!corners[(k + n - 1) % n].over) ring.push(right(arms[i], throat[i]));
    if (!c.over) ring.push(left(arms[i], throat[i]));
    ring.push(...c.pts);
  });
  // Points on each other (a kerb that begins at the throat) once.
  const out = ring.filter((p, k) => { const q = ring[(k + ring.length - 1) % ring.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-3; });
  const edge = c => (c.over ? [] : [left(arms[c.i], throat[c.i]), ...c.pts, right(arms[c.j], throat[c.j])]);
  return { ring: out, tris: earcut(out), throat, corners: corners.map(c => ({ i: c.i, j: c.j, t: c.t, s: c.s, edge: edge(c) })) };
}

// Arms within 20° of each other (the two halves of a dual carriageway, a
// cycle path along a road) as one: between them, as wide as both reach 8 m
// out, of the higher class, their parts together; ours stay as they are.
export function merged(arms) {
  const out = arms.map(a => ({ ...a, parts: a.parts || [] }));
  for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) {
    const A = out[i], B = out[j];
    if (A.ours || B.ours || A.u[0] * B.u[0] + A.u[1] * B.u[1] < Math.cos(Math.PI / 9)) continue;
    const ux = A.u[0] * A.w + B.u[0] * B.w, uy = A.u[1] * A.w + B.u[1] * B.w, l = Math.hypot(ux, uy), u = [ux / l, uy / l];
    const reach = a => Math.abs(a.u[0] * u[1] - a.u[1] * u[0]) * 8 + a.w;
    out[i] = { ...(A.rank >= B.rank ? A : B), u, w: Math.max(reach(A), reach(B)), r: Math.min(A.r, B.r), most: Math.min(A.most, B.most),
      rank: Math.max(A.rank, B.rank), from: A.from >= 0 ? A.from : B.from, parts: [...A.parts, ...B.parts] };
    out.splice(j, 1);
    j = i; // again from the next: this one is wider now
  }
  return out;
}

// Which two arms are the main road: of those at least 120° apart, the
// pair of the highest class (rank, the lower of the two first); then one
// road through (an arm that runs on from another: its `from`), before a
// pair of a higher class on one side; else the straighter. [i, j], or
// null where no two run on (a hairpin).
export function mainOf(arms) {
  let best = null, score = -Infinity;
  for (let i = 0; i < arms.length; i++) for (let j = i + 1; j < arms.length; j++) {
    const c = arms[i].u[0] * arms[j].u[0] + arms[i].u[1] * arms[j].u[1], one = arms[i].from === j || arms[j].from === i;
    if (c > -0.5) continue;
    const v = Math.min(arms[i].rank, arms[j].rank) * 100 + (one ? 50 : 0) + (arms[i].rank + arms[j].rank) * 10 - c;
    if (v > score) { score = v; best = [i, j]; }
  }
  return best;
}

// How a road's class ranks at a junction: the main road is the higher.
const RANKS = { motorway: 7, trunk: 6, primary: 6, secondary: 5, tertiary: 4, unclassified: 3, residential: 3, living_street: 2, service: 2 };
export const rankOf = k => RANKS[k] ?? 1;

// The marks of giving way across an arm at its throat: a row of teeth
// pointing into the junction, over the half that comes in (all of a narrow
// arm), in the arm's own frame: [[x, y] × 3] each, x out along it, y to its
// left. keep: the side of the road traffic keeps to (1 right, -1 left).
export function teeth(w, throat, keep = 1) {
  const from = w < 2 ? -w : keep > 0 ? 0 : -w, to = w < 2 ? w : keep > 0 ? w : 0, out = [];
  const n = Math.max(1, Math.floor((to - from - 0.1) / 0.6));
  const gap = (to - from - n * 0.45) / n;
  for (let q = 0; q < n; q++) {
    const y0 = from + gap / 2 + q * (0.45 + gap), x = throat + 0.2;
    out.push([[x + 0.6, y0], [x, y0 + 0.225], [x + 0.6, y0 + 0.45]]);
  }
  return out;
}
