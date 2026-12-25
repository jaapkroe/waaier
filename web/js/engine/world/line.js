// The route's line as the 3D world draws it, and where on it a place is.
import { at, climbs, meters, place, turn } from '../route.js';
import { M } from './levels.js';
import { smooth, wrap } from './maths.js';

// The hairpins of a climb: where the road turns more than 130° within 60 m.
export function hairpins(route) {
  const out = [];
  for (let d = 30; d < route.total - 30; d += 10) {
    const t = turn(at(route, d - 30).dir, at(route, d + 30).dir);
    if (Math.abs(t) > 130) {
      const l = out.at(-1);
      if (l && d - l.last <= 30) { l.last = d; if (Math.abs(t) > Math.abs(l.turn)) { l.turn = t; l.d = d; } } else out.push({ d, turn: t, last: d });
    }
  }
  return out.filter(b => b.d < route.total - 200);
}
// The climb of a route, [foot, top] m along it: the one that goes up most, from where the road begins to climb in earnest (FOOT over a
// km). Its boards and posts stand along that, not along the run-in or the way down again. A dip of up to DIP m does not end it.
const DIP = 30, FOOT = 0.03;
export function climbOf({ ele, step }) {
  const all = climbs(ele, step, { dip: DIP }), c = all.reduce((a, b) => (b.gain > a.gain ? b : a), { from: 0, to: 0, gain: 0 }), km = Math.round(1000 / step);
  let foot = c.from;
  while (foot + km < c.to && ele[foot + km] - ele[foot] < FOOT * 1000) foot++;
  return [foot * step, c.to * step];
}
// The hairpins of that climb with the number (n) on their boards: up from the foot, else down to the top.
export function numbered(route, up) {
  const [foot, top] = climbOf(route);
  return hairpins(route).filter(b => b.d > foot && b.d < top).map((b, i, all) => ({ ...b, n: up ? i + 1 : all.length - i }));
}
// The climbs whose hairpins have a board each (view/signs3d.js draws it): look: how it is there; up: counted from the foot, not down to the top; for a road
// whose climb has its top within r m of at.
const BENDS = [{ at: [45.09, 6.07], r: 8000, look: 'alpe' }, { at: [46.53, 10.5], r: 9000, look: 'stelvio' }, { at: [46.44, 13.76], r: 9000, look: 'vrsic', up: true },
  { at: [47.13, 12.82], r: 9000, look: 'glockner', up: true }, { at: [47.47, 12.42], r: 5000, look: 'kitzhorn', up: true }];
export function boardsOf(route) {
  const top = at(route, climbOf(route)[1]);
  return BENDS.find(b => meters(top.lat, top.lon, ...b.at) < b.r) || null;
}

export const TURN_R = 1;        // m: who rides near the middle turns back at the end no tighter than this

// The road's line: straight where the road is straight, round in its
// bends. The route's points are 10 m apart and rounded to 1e-5° (up to
// 0.7 m): a curve through them wobbles, a bridge snakes. So: the fewest
// straight pieces that keep within LINE_TOL m of every point
// (Douglas-Peucker), each corner rounded as far as its pieces leave room:
// no more than CORNER m inside it, but with a radius of TURN m at least, so
// that a road turning at a junction does not fold over itself on the inside
// (a radius of 2 m, as CORNER alone gives at 135°, is less than half a
// road's width). Sampled every metre. A road ridden twice (out and back)
// lies on the first time's line. A road whose points are the map's own (exact:
// the explorer's, explore.js) keeps nearer to them: so two of them that go one way
// lie on each other, and who turns off one does so within the kerbs.
export const LINE_TOL = 1.2;
export const CORNER = 2;
export const TURN = 8;
const EXACT = { tol: 0.3, corner: 0.3, turn: 5, most: 12 /* m of a road that an arc takes at most */ };
const EVEN = 5; // the route's points
const ONTO = 0.3; // m aside in each m along
export function line(route, lat0, lon0) {
  const kx = M * Math.cos((lat0 * Math.PI) / 180), n = route.n, { tol, corner, turn, most } = route.exact ? EXACT : { tol: LINE_TOL, corner: CORNER, turn: TURN, most: Infinity };
  const X = Float64Array.from(route.lon, v => (v - lon0) * kx), Y = Float64Array.from(route.lat, v => (v - lat0) * M);
  // A lap that ends where it starts is a ring.
  const ring = route.loop && Math.hypot(X[n - 1] - X[0], Y[n - 1] - Y[0]) < 15;
  const last = ring ? n - 1 : n; // in a ring point n − 1 is point 0
  const keep = new Uint8Array(n);
  const dp = (a, b) => {
    const stack = [[a, b]];
    while (stack.length) {
      const [i, j] = stack.pop();
      const dx = X[j] - X[i], dy = Y[j] - Y[i], l = Math.hypot(dx, dy);
      let worst = 0, at = -1;
      for (let k = i + 1; k < j; k++) {
        const e = l > 1e-9 ? Math.abs(((X[k] - X[i]) * dy - (Y[k] - Y[i]) * dx) / l) : Math.hypot(X[k] - X[i], Y[k] - Y[i]);
        if (e > worst) { worst = e; at = k; }
      }
      // Straight, but it may run on past one of its ends and come back, where one turned round: that is a corner too.
      if (worst <= tol && l > 1e-9) for (let k = i + 1; k < j; k++) {
        const on = ((X[k] - X[i]) * dx + (Y[k] - Y[i]) * dy) / l, past = Math.max(-on, on - l);
        if (past > worst) { worst = past; at = k; }
      }
      if (worst > tol) { keep[at] = 1; stack.push([i, at], [at, j]); }
    }
  };
  keep[0] = keep[n - 1] = 1;
  if (ring) {
    let f = 0;
    for (let k = 1; k < n - 1; k++) if (Math.hypot(X[k] - X[0], Y[k] - Y[0]) > Math.hypot(X[f] - X[0], Y[f] - Y[0])) f = k;
    keep[f] = 1;
    dp(0, f); dp(f, n - 1);
  } else dp(0, n - 1);
  const V = [];
  for (let k = 0; k < last; k++) if (keep[k]) V.push([X[k], Y[k]]);
  const nv = V.length, at = k => V[ring ? ((k % nv) + nv) % nv : k];
  // Each corner's arc: how far it starts before the corner (T), and its
  // radius. Half of each piece is the most; a corner turned (almost) back
  // on itself stays a point.
  const T = new Float64Array(nv), Rad = new Float64Array(nv), turnAt = new Float64Array(nv);
  for (let k = 0; k < nv; k++) {
    if (!ring && (k === 0 || k === nv - 1)) continue;
    const [ax, ay] = at(k - 1), [bx, by] = at(k), [cx, cy] = at(k + 1);
    const l1 = Math.hypot(bx - ax, by - ay), l2 = Math.hypot(cx - bx, cy - by);
    if (l1 < 1e-6 || l2 < 1e-6) continue;
    const th = Math.abs(wrap(Math.atan2(cx - bx, cy - by) - Math.atan2(bx - ax, by - ay)));
    turnAt[k] = th;
    if (th < 1e-3 || th > 2.8) continue;
    const r = Math.min(Math.min(l1 / 2, l2 / 2, most) / Math.tan(th / 2), Math.max(turn, corner / (1 / Math.cos(th / 2) - 1)));
    Rad[k] = r;
    T[k] = r * Math.tan(th / 2);
  }
  // The pieces in order: a straight to the next arc, the arc.
  const parts = [];
  const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const arcOf = k0 => {
    const k = k0 % nv, P = at(k0), A = at(k0 - 1), C = at(k0 + 1);
    const l1 = Math.hypot(P[0] - A[0], P[1] - A[1]), l2 = Math.hypot(C[0] - P[0], C[1] - P[1]);
    const s0 = lerp(P, A, T[k] / l1), s1 = lerp(P, C, T[k] / l2);
    const u = [(P[0] - A[0]) / l1, (P[1] - A[1]) / l1], side = Math.sign(u[0] * (C[1] - P[1]) - u[1] * (C[0] - P[0])) || 1;
    // The centre: from the arc's start, at right angles to the way in.
    const cx = s0[0] - u[1] * side * Rad[k], cy = s0[1] + u[0] * side * Rad[k];
    return { s0, s1, cx, cy, r: Rad[k], a0: Math.atan2(s0[1] - cy, s0[0] - cx), sweep: side * turnAt[k] };
  };
  const ks = ring ? [...Array(nv + 1).keys()] : [...Array(nv).keys()];
  let from = ring ? (T[0] ? arcOf(0).s1 : at(0)) : at(0);
  for (const k of ks.slice(1)) {
    const arc = T[k % nv] && (ring || k < nv - 1) ? arcOf(k) : null;
    const to = arc ? arc.s0 : at(k);
    parts.push({ line: [from, to], len: Math.hypot(to[0] - from[0], to[1] - from[1]) });
    if (arc) { parts.push({ arc, len: Math.abs(arc.sweep) * arc.r }); from = arc.s1; } else from = to;
  }
  // Every metre along it.
  const L = parts.reduce((t, p) => t + p.len, 0), N = Math.max(2, Math.ceil(L) + 1), h = L / (N - 1);
  const CX = new Float64Array(N), CY = new Float64Array(N), CD = new Float64Array(N);
  for (let j = 0, q = 0, s0 = 0; j < N; j++) {
    const s = j * h;
    // Nor a piece of no length, as between two corners or where a lap begins: it runs no way.
    while (q < parts.length - 1 && (s > s0 + parts[q].len || parts[q].len < 1e-9)) s0 += parts[q++].len;
    const p = parts[q], t = p.len > 1e-9 ? Math.min(1, Math.max(0, (s - s0) / p.len)) : 0;
    if (p.line) {
      const [a, b] = p.line;
      CX[j] = a[0] + (b[0] - a[0]) * t; CY[j] = a[1] + (b[1] - a[1]) * t;
      CD[j] = p.len > 1e-9 ? Math.atan2(b[0] - a[0], b[1] - a[1]) : (j ? CD[j - 1] : 0);
    } else {
      const { cx, cy, r, a0, sweep } = p.arc, a = a0 + sweep * t; // sweep > 0: turning left, anticlockwise
      CX[j] = cx + Math.cos(a) * r; CY[j] = cy + Math.sin(a) * r;
      CD[j] = Math.atan2(-Math.sin(a), Math.cos(a)) + (sweep < 0 ? Math.PI : 0);
    }
  }
  // Ridden twice (out and back, a stretch of a lap ridden again): onto the
  // first time's line, within 2.5 m and running the same way or back.
  {
    const B = 5, grid = new Map(), moving = [];
    let sx = 0, sy = 0;
    const far = (a, b) => (ring ? Math.min(Math.abs(a - b), N - 1 - Math.abs(a - b)) : Math.abs(a - b)) * h > 40;
    for (let j = 0; j < N; j++) {
      let best = 2.5, bk = -1, tx = 0, ty = 0;
      const gx = Math.floor(CX[j] / B), gy = Math.floor(CY[j] / B);
      for (let a = gx - 1; a <= gx + 1; a++) for (let b = gy - 1; b <= gy + 1; b++) for (const k of grid.get(a * 100003 + b) || []) {
        if (!far(j, k) || Math.abs(Math.cos(CD[j] - CD[k])) < 0.9) continue;
        const dd = Math.hypot(CX[j] - CX[k], CY[j] - CY[k]);
        if (dd < best) { best = dd; bk = k; }
      }
      if (bk >= 0) {
        // Onto the first line between its two samples nearest.
        const k2 = bk + 1 < N ? bk + 1 : bk - 1, ex = CX[k2] - CX[bk], ey = CY[k2] - CY[bk], el = ex * ex + ey * ey || 1;
        const t = ((CX[j] - CX[bk]) * ex + (CY[j] - CY[bk]) * ey) / el, px = CX[bk] + ex * t, py = CY[bk] + ey * t;
        const w = smooth(2.5, 1, best), back = Math.cos(CD[j] - CD[bk]) < 0 ? Math.PI : 0;
        tx = (px - CX[j]) * w; ty = (py - CY[j]) * w;
        CD[j] += wrap(CD[bk] + back - CD[j]) * w;
      }
      // It goes onto that line, and off it, over some metres: no more than ONTO m aside in each.
      const gx2 = tx - sx, gy2 = ty - sy, g = Math.hypot(gx2, gy2), k3 = g > ONTO * h ? (ONTO * h) / g : 1;
      sx += gx2 * k3; sy += gy2 * k3;
      CX[j] += sx; CY[j] += sy;
      if (k3 < 1) moving.push(j);
      const key = gx * 100003 + gy;
      (grid.get(key) || grid.set(key, []).get(key)).push(j);
    }
    for (const j of moving) if (j > 0 && j < N - 1) CD[j] = Math.atan2(CX[j + 1] - CX[j - 1], CY[j + 1] - CY[j - 1]);
  }
  // Where each route point lies along it: the nearest sample, going on.
  const S = new Float64Array(n);
  {
    let j0 = 0;
    // A lap may come by its start once more on its way: it begins near an end of its line.
    if (ring) for (let j = 0, best = Infinity; j < N - 1; j++) {
      const dd = Math.min(j, N - 1 - j) * h < T[0] + 40 ? Math.hypot(CX[j] - X[0], CY[j] - Y[0]) : Infinity;
      if (dd < best) { best = dd; j0 = j; }
    }
    S[0] = ring ? j0 * h : 0;
    const look = Math.ceil(30 / h);
    for (let i = 1; i < n; i++) {
      const base = S[i - 1] / h;
      let best = Infinity, bs = S[i - 1];
      for (let q = Math.floor(base); q <= Math.ceil(base) + look; q++) {
        const j = ring ? q % (N - 1) : Math.min(N - 1, q);
        // Where a road turns back on itself, it lies as near on the way back: the one a step on, then.
        const dd = Math.hypot(CX[j] - X[i], CY[j] - Y[i]) + 0.02 * Math.abs(q - base - route.step / h);
        if (dd < best) { best = dd; bs = Math.max(S[i - 1], q * h); }
        if (q >= (ring ? S[0] / h + N - 1 : N - 1)) break;
      }
      S[i] = bs;
    }
    if (!ring) S[n - 1] = L;
    else S[n - 1] = S[0] + L;
    // A corner cut takes metres off the road there, half of them in a hairpin
    // on the map's few points: spread over EVEN points each way, so that who
    // rides on does not stand almost still in it. The start stays where it is.
    const raw = S.slice();
    for (let i = 0; i < n; i++) {
      const w = Math.min(EVEN, i, n - 1 - i);
      let sum = 0;
      for (let k = i - w; k <= i + w; k++) sum += raw[k];
      S[i] = sum / (2 * w + 1);
    }
  }
  return { X: CX, Y: CY, D: CD, N, h, L, ring, S };
}

// Where d is on the route, in metres east and north of (lat0, lon0), and
// which way the road runs there (rad, clockwise from north): on line(); as
// high as `high` ({step, ele}) has it, else the route.
// .ride(d, off): where one rides there, off m right of the middle
// (.keep: 1 on a road kept on the right, -1 on the left), as high as the road
// lies there. Where the road turns
// back on itself (its end, ridden back, or a lap that goes out and back) that
// is a half circle before the end, from one side of the road to the other:
// as long as the metres ridden meanwhile, so nobody jumps across.
export function placer(route, lat0, lon0, high = route) {
  const c = line(route, lat0, lon0), { X, Y, D, N, h, L, ring, S } = c;
  const fn = d => {
    const { x, back } = place(route, d), u = x / route.step, i = Math.min(route.n - 2, Math.floor(u)), f = u - i;
    let s = S[i] + (S[i + 1] - S[i]) * f;
    if (ring) s = ((s % L) + L) % L; else s = Math.min(L, Math.max(0, s));
    const v = s / h, j = Math.min(N - 2, Math.floor(v)), t = v - j;
    const dir = D[j] + wrap(D[j + 1] - D[j]) * t + (back ? Math.PI : 0);
    const [ax, ay, az] = fn.slip, w = x / high.step, k = Math.min(high.ele.length - 2, Math.floor(w));
    return { x: X[j] + (X[j + 1] - X[j]) * t + ax, y: Y[j] + (Y[j + 1] - Y[j]) * t + ay, z: high.ele[k] + (high.ele[k + 1] - high.ele[k]) * (w - k) + az, dir };
  };
  fn.slip = [0, 0, 0]; // m that all of it lies aside and higher, while one road gives way to another (view/world3d.js's #course)
  fn.loop = route.loop;
  fn.total = route.total;
  fn.line = c;
  // The turns of one lap, m from its start, and whether its end is one.
  const about = (a, b) => Math.abs(wrap(b - a)) > 2.4, turns = [];
  for (let j = 0, i = 0; j < N - 1; j++) if (about(D[j], D[j + 1])) {
    const s = (j + 0.5) * h + (ring && (j + 0.5) * h < S[0] ? L : 0);
    while (i < route.n - 2 && S[i + 1] < s) i++;
    if (i && S[i + 1] > S[i]) turns.push(route.step * (i + Math.min(1, (s - S[i]) / (S[i + 1] - S[i]))));
  }
  const ends = !route.loop || about(fn(route.total - 0.5).dir, fn(route.total + 0.5).dir), T = route.total;
  // The turn nearest d, or null where none is within m.
  fn.turn = (d, m) => {
    const lap = Math.floor(d / T), back = !route.loop && lap % 2 === 1;
    const near = [...turns.map(x => (lap + (back ? 1 : 0)) * T + (back ? -x : x)), ...(ends ? [lap * T, (lap + 1) * T] : [])].filter(e => e > 0 && Math.abs(e - d) < m);
    return near.length ? near.reduce((a, b) => (Math.abs(b - d) < Math.abs(a - d) ? b : a)) : null;
  };
  fn.keep = 1;
  // How much higher the road is off m right of its middle at d (camera.js's
  // riseAt), once its world is built; and the place there, on it.
  fn.rise = () => 0;
  fn.on = (d, off) => { const p = fn(d); return { ...p, x: p.x + Math.cos(p.dir) * off, y: p.y - Math.sin(p.dir) * off, z: p.z + fn.rise(d, off) }; };
  fn.ride = (d, off) => {
    const r = Math.max(TURN_R, Math.abs(off)), len = Math.PI * r, e = fn.turn(d, len / 2);
    if (e === null) return fn.on(d, off);
    // Round a point on the middle of the road, the same on the way there and back.
    const a = (d - e + len / 2) / r, p = fn(e - len / 2), q = fn(e + len / 2), k = a / Math.PI;
    const on = Math.sin(a) * r, aside = Math.cos(a) * off, sin = Math.sin(p.dir), cos = Math.cos(p.dir);
    return { x: p.x + (q.x - p.x) * k + sin * on + cos * aside, y: p.y + (q.y - p.y) * k + cos * on - sin * aside, z: fn(e - len / 2 + on).z, dir: wrap(p.dir - fn.keep * a) };
  };
  return fn;
}
