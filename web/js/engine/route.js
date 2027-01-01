// Roads to ride: a GPX file or one of ours, as points at equal distances.
// A route: {name, loop, step, n, lat[], lon[], ele[], total, gain}. That of who
// explores (explore.js) grows as it is ridden: grows, how often it has.

import { ROLLING } from './physics.js';
import { between, elements } from './xml.js';

const R = 6371008.8;
const rad = Math.PI / 180;
const MAX_POINTS = 10001; // a point every 10 m up to 100 km
const MAX_GRADE = 0.2;

export function meters(aLat, aLon, bLat, bLon) {
  const x = Math.sin(((bLat - aLat) * rad) / 2) ** 2 +
    Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(((bLon - aLon) * rad) / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(x)));
}

// Degrees from north, 0 to 360.
export function bearing(aLat, aLon, bLat, bLon) {
  const y = Math.sin((bLon - aLon) * rad) * Math.cos(bLat * rad);
  const x = Math.cos(aLat * rad) * Math.sin(bLat * rad) - Math.sin(aLat * rad) * Math.cos(bLat * rad) * Math.cos((bLon - aLon) * rad);
  return (Math.atan2(y, x) / rad + 360) % 360;
}

// The shortest turn from a to b, −180 to 180.
export const turn = (a, b) => ((b - a + 540) % 360) - 180;

// The points of a GPX file: its tracks, or its routes when it has none.
export function parseGpx(xml) {
  const read = tag => [...elements(xml, tag, { flags: '', prefix: '(?:\\w+:)?' })].map(([, at, inner]) => ({
    lat: Number(/\blat\s*=\s*["']([^"']+)/.exec(at)?.[1]),
    lon: Number(/\blon\s*=\s*["']([^"']+)/.exec(at)?.[1]),
    ele: Number(/<(?:\w+:)?ele>\s*([-\d.eE+]+)/.exec(inner)?.[1] ?? NaN),
  })).filter(p => Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180);
  const trk = read('trkpt');
  const points = trk.length > 1 ? trk : read('rtept');
  const on = /<(?:trk|rte)>/.exec(xml);
  const name = (on && between(xml, '<name>', '</name>', { from: on.index, flags: '' })) ?? between(xml, '<name>', '</name>', { flags: '' });
  return { points, name: (name || '').replace(/<!\[CDATA\[|\]\]>/g, '').replace(/&amp;/g, '&').trim().slice(0, 60) };
}

// Builds a route of points {lat, lon, ele}. Heights are smoothed over about
// `smooth` metres: what a GPS or a height map adds in noise would be felt as
// walls. Without heights the route is flat (`flat`). A spur, out and straight
// back the same way for up to `spurs` m (a router sent to a point just off
// the way, a GPS's jump), is cut out.
export function build(name, points, { smooth = 120, loop, spurs = 30 } = {}) {
  let pts = [];
  for (const p of points) {
    const l = pts[pts.length - 1];
    const d = l ? meters(l.lat, l.lon, p.lat, p.lon) : 0;
    if (l && d < 0.5) continue;
    pts.push({ ...p, d: l ? l.d + d : 0 });
  }
  pts = unspur(pts, spurs);
  const total = pts.length > 1 ? pts[pts.length - 1].d : 0;
  if (total < 200) return null;
  const known = pts.filter(p => Number.isFinite(p.ele));
  const flat = known.length < pts.length / 2;
  const n = Math.min(MAX_POINTS, Math.round(total / 10)) + 1;
  const step = total / (n - 1);
  const r = { name, step, n, lat: [], lon: [], ele: [], total, flat };
  for (let i = 0, k = 1, e = 1; i < n; i++) {
    const d = i * step;
    while (k < pts.length - 1 && pts[k].d < d) k++;
    const a = pts[k - 1];
    const b = pts[k];
    const x = Math.min(1, Math.max(0, (d - a.d) / (b.d - a.d)));
    r.lat.push(a.lat + (b.lat - a.lat) * x);
    r.lon.push(a.lon + (b.lon - a.lon) * x);
    if (flat) { r.ele.push(0); continue; }
    while (e < known.length - 1 && known[e].d < d) e++;
    const p = known[Math.max(0, e - 1)];
    const q = known[e] || p;
    r.ele.push(q.d > p.d ? p.ele + (q.ele - p.ele) * Math.min(1, Math.max(0, (d - p.d) / (q.d - p.d))) : p.ele);
  }
  r.loop = loop ?? (total > 1000 && meters(r.lat[0], r.lon[0], r.lat[n - 1], r.lon[n - 1]) < 100);
  return flat ? finish(r) : withHeights(r, r.ele, { smooth });
}

// The route r with the heights ele, one a point: a file's, or a height
// map's for a file without them (worlds.js). Smoothed over about `smooth`
// metres, as build smooths them; one height to a road ridden again
// (oneHeight), before the smoothing and after it, and where it crosses
// itself at a junction, after it.
export function withHeights(r, ele, { smooth = 120 } = {}) {
  const half = Math.max(1, Math.round(smooth / 2 / r.step));
  return finish({ ...r, flat: false, ele: oneHeight(r, box(box(oneHeight(r, ele), half, r.loop), half, r.loop), true) });
}

// A road ridden again, a lap or out and back, is the same road, as high as
// the first time: a point within SAME_ROAD m of where the route came by more
// than 15 m before, running the same way or back, takes the height it had
// there; a loop's last point is its first. A file's heights, or a map's,
// differ by where on the road each lap was measured, by up to 6 m on the
// laps of a town's round, and a GPS drifts: else a later lap rides above or
// under the road drawn, the ground between bulges, and a loop has a step at
// the line. What a stretch of road of its own is off at its two ends is
// spread evenly along it: a drift.
// With `across`, for smoothed heights alone, as a height map has the ground
// under a bridge, a dip in the road over it:
// - where the route crosses road ridden before less than CROSS m higher or
//   lower (a junction, not a bridge over it as at Sa Calobra's knot), the
//   piece across meets it at its height;
// - where it runs beside road ridden before within BESIDE m, that road's other
//   half or its cycle path, it takes its height too, where that is less than
//   CROSS m off: else a wall stands down the middle of the two. Not a
//   hairpin's other leg, which runs back within HAIRPIN m along and has
//   climbed, unless it lies closer than half BESIDE;
// - what a stretch of its own is off then comes of the smoothing, and is gone
//   FADE m on: the road lies on its land again.
const SAME_ROAD = 2.5; // m: as the 3D road puts it onto the first time's line (scenery.js's line)
// m: a bridge's deck lies at least this high over the road under it, 4 m clear and the deck; two passes that cross
// closer in height are a junction (ours by up to 2.7 m, smoothed; Sa Calobra's bridge by 8.8)
const CROSS = 5;
const BESIDE = 9, HAIRPIN = 500, FADE = 500;
function oneHeight(r, ele, across = false) {
  const n = r.n, kx = 111195 * Math.cos(r.lat[0] * rad), out = [...ele];
  const X = r.lon.map(v => (v - r.lon[0]) * kx), Y = r.lat.map(v => (v - r.lat[0]) * 111195);
  // Squares as wide as a point's reach: to a piece within BESIDE m of it, or across the piece before it.
  const size = 2 * r.step + BESIDE, cells = new Map(), key = (i, j) => (i + 32768) * 65536 + j + 32768, gap = 15 / r.step;
  // The points from `own` on are of their own, up to j: a point ridden before, or the end
  // (free: off by what is left there of what the one before them is).
  let own = 0;
  const fade = across ? FADE : Infinity, left = (dl, k, most = fade) => dl * Math.max(0, 1 - (k * r.step) / most);
  const spread = (j, free = j >= n) => {
    const a = own > 0 ? own - 1 : 0, dl = out[a] - ele[a], dr = free ? 0 : out[j] - ele[j], most = free ? fade : Math.min(fade, (j - a) * r.step);
    for (let k = own; k < j; k++) out[k] = ele[k] + left(dl, k - a, most) + left(dr, j - k, most);
  };
  for (let i = 0; i < n; i++) {
    const i0 = Math.max(0, i - 1), i1 = Math.min(n - 1, i + 1), dx = X[i1] - X[i0], dy = Y[i1] - Y[i0], dn = Math.hypot(dx, dy) || 1;
    const cx = Math.floor(X[i] / size), cy = Math.floor(Y[i] / size);
    let first = -1, ft = 0, cross = -1, ct = 0, cs = 0, by = -1, bt = 0, off = BESIDE;
    for (let u = cx - 1; u <= cx + 1; u++) for (let v = cy - 1; v <= cy + 1; v++) for (const k of cells.get(key(u, v)) || []) {
      if (i - k - 1 <= gap) continue;
      const ex = X[k + 1] - X[k], ey = Y[k + 1] - Y[k], el = Math.hypot(ex, ey);
      if (el < 1e-6) continue;
      const same = (dx * ex + dy * ey) / (dn * el);
      if (Math.abs(same) >= 0.9) {
        const to = ((X[i] - X[k]) * ex + (Y[i] - Y[k]) * ey) / (el * el), t = Math.min(1, Math.max(0, to)), m = Math.hypot(X[k] + ex * t - X[i], Y[k] + ey * t - Y[i]);
        if (m <= SAME_ROAD) { if (first < 0 || k < first) { first = k; ft = t; } }
        else if (across && m <= off && Math.abs(to - t) * el <= SAME_ROAD && (same > 0 || i - k > HAIRPIN / r.step || m < BESIDE / 2)
          && Math.abs(out[k] + (out[k + 1] - out[k]) * t - ele[i]) < CROSS) { by = k; bt = t; off = m; }
      } else if (across && i > 0 && (cross < 0 || k < cross)) {
        // Where the piece from i - 1 to i crosses this one: s along the one, t along the other.
        const fx = X[i] - X[i - 1], fy = Y[i] - Y[i - 1], wx = X[k] - X[i - 1], wy = Y[k] - Y[i - 1], den = fx * ey - fy * ex;
        const s = (wx * ey - wy * ex) / den, t = (wx * fy - wy * fx) / den;
        if (s > 0 && s <= 1 && t >= 0 && t <= 1) { cross = k; ct = t; cs = s; }
      }
    }
    if (first < 0 && r.loop && i === n - 1) first = 0;
    if (first < 0 && cross < 0) { first = by; ft = bt; }
    // What this stretch of its own is off by so far; whether the road it crosses lies in it too.
    const was = k => ele[k] + (own > 0 ? left(out[own - 1] - ele[own - 1], k - own + 1) : 0), back = (first >= 0 ? first : cross) + 1 >= own;
    if (first < 0 && cross >= 0) {
      // How far this piece is to be off to meet the road it crosses, as that is or will be.
      const h = back ? was : k => out[k], z = h(cross) + (h(cross + 1) - h(cross)) * ct;
      const o = z - (ele[i - 1] + (ele[i] - ele[i - 1]) * cs);
      if (Math.abs(ele[i] + o - was(i)) < CROSS) {
        if (back) { spread(cross + 2, true); own = cross + 2; }
        // The piece's ends, where still of their own.
        if (own < i) { out[i - 1] = ele[i - 1] + o; spread(i - 1); }
        out[i] = ele[i] + o;
        own = i + 1;
      }
    } else if (first >= 0) {
      // Ridden before in this stretch of its own (the route came back over itself): as it is up to there.
      if (back) { spread(first + 2, true); own = first + 2; }
      out[i] = out[first] + (out[first + 1] - out[first]) * ft;
      // It comes onto the first of the road there is, between its last point and this one: so high there as that begins.
      if (own < i && first === 0 && across) {
        const fx = X[i] - X[i - 1], fy = Y[i] - Y[i - 1], s = ((X[0] - X[i - 1]) * fx + (Y[0] - Y[i - 1]) * fy) / (fx * fx + fy * fy || 1);
        if (s > 0 && s < 0.8 && dx * (X[1] - X[0]) + dy * (Y[1] - Y[0]) > 0) { out[i - 1] = (out[0] - out[i] * s) / (1 - s); spread(i - 1); own = i; }
      }
      if (own < i) spread(i);
      own = i + 1;
    }
    const c = key(cx, cy);
    (cells.get(c) || cells.set(c, []).get(c)).push(i);
  }
  if (own < n) spread(n);
  return out;
}

// The route r with the server's heights for a file without them, one a
// point: the height map's, straight over the bridges and through the
// tunnels the route rides (profile.js). What is left of the ground, a dike
// crossed, a cutting, a bridge the map does not have, would count as
// climbing: the median over MAP_MEDIAN m takes out what is narrower than
// half of it and leaves a climb as it is; then they are smoothed as a
// file's (docs/world3d.md, "Worlds from the server").
export const MAP_MEDIAN = 400;
export function withMapHeights(r, ele) {
  const half = Math.max(1, Math.round(MAP_MEDIAN / 2 / r.step)), n = ele.length;
  const mid = ele.map((_, i) => {
    const w = [];
    for (let k = -half; k <= half; k++) {
      const j = r.loop ? (i + k + n) % n : i + k;
      if (j >= 0 && j < n) w.push(ele[j]);
    }
    return w.sort((a, b) => a - b)[w.length >> 1];
  });
  return withHeights(r, mid);
}

// Cuts out each spur: where the way turns back on itself and runs back
// within 6 m of where it came, for at most `most` m each way. Its points
// are {lat, lon, d}, d the distance along.
export function unspur(pts, most) {
  for (let pass = 0; pass < 20; pass++) {
    const n = pts.length;
    if (n < 3 || !(most > 0)) return pts;
    const total = pts[n - 1].d;
    let k = 0;
    // Where d is: a point between two of them.
    const pos = d => {
      while (k > 0 && pts[k].d > d) k--;
      while (k < n - 2 && pts[k + 1].d < d) k++;
      const a = pts[k], b = pts[k + 1], t = b.d > a.d ? Math.min(1, Math.max(0, (d - a.d) / (b.d - a.d))) : 0;
      return { lat: a.lat + (b.lat - a.lat) * t, lon: a.lon + (b.lon - a.lon) * t, ele: Number.isFinite(a.ele) && Number.isFinite(b.ele) ? a.ele + (b.ele - a.ele) * t : a.ele, d };
    };
    let cut = null;
    for (let j = 1; j < n - 1 && !cut; j++) {
      const d = pts[j].d;
      if (d < 5 || d > total - 5) continue;
      const a = pos(d - 5), b = pos(d + 5);
      if (meters(a.lat, a.lon, b.lat, b.lon) > 3) continue;
      // How far back it runs the same way. Longer than `most`, or back to
      // the start or on to the end: not a spur but the route (out and back).
      let s = 5, apart = false;
      while (s + 2 <= most && d - s - 2 > 0 && d + s + 2 < total) {
        const p = pos(d - s - 2), q = pos(d + s + 2);
        if (meters(p.lat, p.lon, q.lat, q.lon) > 6) { apart = true; break; }
        s += 2;
      }
      if (apart) cut = [d - s, d + s];
    }
    if (!cut) return pts;
    const [a, b] = cut.map(pos);
    const out = [...pts.filter(p => p.d < cut[0]), a];
    const join = meters(a.lat, a.lon, b.lat, b.lon), shift = cut[1] - cut[0] - join;
    for (const p of [b, ...pts.filter(p => p.d > cut[1])]) out.push({ ...p, d: p.d - shift });
    pts = out;
  }
  return pts;
}

// The mean of a over half points to each side; round a loop's line, where its last point is its first.
function box(a, half, loop) {
  const n = a.length, m = n - 1;
  return a.map((_, i) => {
    let s = 0;
    let c = 0;
    for (let k = -half; k <= half; k++) {
      const j = loop ? (((i + k) % m) + m) % m : i + k;
      if (j < 0 || j >= n) continue;
      s += a[j];
      c++;
    }
    return s / c;
  });
}

function finish(r) {
  r.gain = 0;
  for (let i = 1; i < r.n; i++) r.gain += Math.max(0, r.ele[i] - r.ele[i - 1]);
  r.gain = Math.round(r.gain);
  return r;
}

// Where the line is, m along the route: a ride starts behind it, and a lap,
// a finish and what is left count from it (docs/physics.md, "Racing"). A lap
// that runs on into its own start (the same way within RUNS_ON degrees) has it
// at 0 m: behind it lies the end of the lap. On any other road it lies RUN_UP m
// on, or a tenth of a shorter one, so that there too our own road runs behind
// the riders and the camera.
const RUN_UP = 150, RUNS_ON = 60;
export function startOf(r) {
  if (!r?.lat) return 0;
  const n = r.n - 1, j = Math.min(n, Math.max(1, Math.round(20 / r.step))), way = (a, b) => bearing(r.lat[a], r.lon[a], r.lat[b], r.lon[b]);
  const round = r.loop && meters(r.lat[n], r.lon[n], r.lat[0], r.lon[0]) < 15 && Math.abs(turn(way(n - j, n), way(0, j))) <= RUNS_ON;
  return round ? 0 : Math.min(RUN_UP, r.total / 10);
}

// Where d metres of riding is on the route. A loop goes round, and before its
// start lies the end of the lap; any other route is ridden back from its end,
// and begins at 0. One that grows ends where it does so far.
export function place(r, d) {
  if (!r.loop) d = Math.max(0, r.grows ? Math.min(d, r.total - 0.01) : d);
  const laps = Math.floor(d / r.total);
  const x = d - laps * r.total;
  const back = !r.loop && laps % 2 === 1;
  return { x: back ? r.total - x : x, back, laps };
}

// Water on both sides at d as ridden (r.water, from the route's world): 0
// none, 1 a dam, 2 on piers. Round a loop, and back from the end of a road:
// the way back runs over the same dam.
export function waterAt(r, d) {
  if (!r?.water?.length) return 0;
  const { x } = place(r, d);
  for (const [a, b, k] of r.water) if (x >= a && x < b) return 1 + k;
  return 0;
}

// The road's surface at d as ridden (r.surface, from the route's world): a
// kind of physics.js's ROLLING, or '' for asphalt or concrete.
export function surfaceAt(r, d) {
  if (!r?.surface?.length) return '';
  const { x } = place(r, d);
  for (const [a, b, k] of r.surface) if (x >= a && x < b) return k;
  return '';
}

// How wide the road is at d as ridden, m (r.width, from the route's world):
// ROAD_M where nothing says.
const ROAD_M = 5;
export function widthAt(r, d) {
  if (!r?.width?.length) return ROAD_M;
  const { x } = place(r, d);
  for (const [a, b, m] of r.width) if (x >= a && x < b) return m;
  return ROAD_M;
}
// For who ride side by side: as wide as it still is SOON m on, so that they
// are behind each other when it narrows.
const SOON = 25;
export const roomAt = (r, d) => Math.min(widthAt(r, d), widthAt(r, d + SOON));

// The map names the clinkers of a Dutch street and the setts (kasseien)
// elsewhere alike, paving_stones. land: the country, where it is known.
export const setts = land => !!land && land !== 'NL';

export function at(r, d) {
  const { x, back, laps } = place(r, d);
  const i = Math.min(r.n - 2, Math.floor(x / r.step));
  const f = x / r.step - i;
  const mix = a => a[i] + (a[i + 1] - a[i]) * f;
  let grade = Math.min(MAX_GRADE, Math.max(-MAX_GRADE, (r.ele[i + 1] - r.ele[i]) / r.step));
  // The heading over some 20 m, so it does not jump from point to point.
  const j = Math.min(r.n - 1, i + Math.max(1, Math.round(20 / r.step)));
  let dir = bearing(r.lat[i], r.lon[i], r.lat[j], r.lon[j]);
  if (back) { grade = -grade; dir = (dir + 180) % 360; }
  return { lat: mix(r.lat), lon: mix(r.lon), ele: mix(r.ele), grade, dir, laps, x, back };
}

// The heights of the road as it is ridden, every `step` m from `back` m
// behind d to `len` m ahead: round a loop, and back from the end of a road.
export function ahead(r, d, { back = 0, len = 2000, step = 20 } = {}) {
  const out = [];
  for (let x = -back; x <= len + 1e-6; x += step) {
    const u = place(r, d + x).x / r.step, i = Math.min(r.n - 2, Math.floor(u));
    out.push(r.ele[i] + (r.ele[i + 1] - r.ele[i]) * (u - i));
  }
  return out;
}

// The climbs in a run of heights: rises of `gain` m or more, each from its
// foot: from there it is at `grade` or more on average up to every point of
// it, so the flat road before it is not of it. A dip of less than `dip` m does
// not end a climb; `flat` m without getting any higher does.
// [{from, to, gain, grade}], from and to as indexes.
export function climbs(e, step, { dip = 5, gain = 10, grade = 0.02, flat = 300 } = {}) {
  const turns = [];
  let lo = 0;
  let hi = 0;
  let i = 1;
  for (; i < e.length; i++) {
    if (e[i] < e[lo]) lo = i;
    if (e[i] > e[hi]) hi = i;
    if (e[hi] - e[lo] >= dip) break;
  }
  if (i >= e.length) return [];
  let up = lo < hi;
  turns.push(up ? lo : hi);
  let c = up ? hi : lo;
  for (i++; i < e.length; i++) {
    if (up ? e[i] > e[c] : e[i] < e[c]) c = i;
    else if (Math.abs(e[i] - e[c]) >= dip || (up && (i - c) * step > flat)) { turns.push(c); up = !up; c = i; }
  }
  turns.push(c);
  const out = [];
  for (let k = 0; k + 1 < turns.length; k++) {
    let [a, b] = [turns[k], turns[k + 1]];
    for (let i = a + 1; i <= b; i++) if (e[i] - e[a] < grade * (i - a) * step) a = i;
    const g = e[b] - e[a];
    if (g >= gain) out.push({ from: a, to: b, gain: g, grade: g / ((b - a) * step) });
  }
  return out;
}

// What lies ahead of d: the climb one is on (to its top) or the next one
// within `look` m, how far round this lap or to the end of the road (back
// from it: to the line), and which lap. Everything in metres from here. A climb that still rises where
// the look ends goes on: then it looks further, up to `most` m, so the top
// of a long climb is its real one, not the end of the look. It looks back
// too, `back` m, for the foot of the climb one is on.
export function outlook(r, d, { look = 5000, step = 20, most = 40000, back = 5000 } = {}) {
  const here = back / step;
  let e, on, next;
  for (let len = look; ; len *= 2) {
    e = ahead(r, d, { back, len, step });
    const cs = climbs(e, step);
    on = cs.find(c => c.from <= here && c.to > here);
    next = cs.find(c => c.from > here);
    const c = on || next;
    if (!c || (e.length - 1 - c.to) * step > 300 || len >= most) break;
  }
  const start = startOf(r), p = place(r, d), lap = Math.max(0, d - start) / r.total;
  return {
    top: on ? { in: (on.to - here) * step, gain: e[on.to] - e[here], grade: on.grade } : null,
    climb: next ? { in: (next.from - here) * step, len: (next.to - next.from) * step, gain: next.gain, grade: next.grade } : null,
    toGo: r.grows ? undefined : r.loop ? r.total * (1 - (lap % 1)) : p.back ? Math.max(0, p.x - start) : r.total - p.x,
    lap: r.loop ? Math.floor(lap) + 1 : Math.floor(p.laps / 2) + 1,
    back: p.back,
    x: p.x,
  };
}

// For the wire and the phone's memory: differences as whole numbers.
export function pack(r) {
  const diff = (a, k) => { let p = 0; return a.map(v => { const q = Math.round(v * k); const o = q - p; p = q; return o; }); };
  return { name: r.name, loop: r.loop, step: r.step, flat: r.flat, src: r.src, lat: diff(r.lat, 1e5), lon: diff(r.lon, 1e5), ele: diff(r.ele, 10),
    water: r.water?.length ? r.water : undefined, surface: r.surface?.length ? r.surface : undefined, width: r.width?.length ? r.width : undefined };
}

export function unpack(p) {
  const ok = a => Array.isArray(a) && a.length > 1 && a.length <= MAX_POINTS + 1 && a.every(Number.isFinite);
  if (!p || !ok(p.lat) || !ok(p.lon) || !ok(p.ele) || p.lat.length !== p.lon.length || p.lat.length !== p.ele.length || !(p.step > 0.5 && p.step < 500)) return null;
  const sum = (a, k) => { let s = 0; return a.map(v => (s += v) / k); };
  const n = p.lat.length;
  const r = { name: String(p.name || '').slice(0, 60), loop: !!p.loop, flat: !!p.flat, src: p.src, step: p.step, n, lat: sum(p.lat, 1e5),
    lon: sum(p.lon, 1e5), ele: sum(p.ele, 10), total: p.step * (n - 1) };
  // Where the road has water on both sides, for the drawn road: [[from, to, piers]].
  r.water = (Array.isArray(p.water) ? p.water.slice(0, 100) : [])
    .filter(w => Array.isArray(w) && w.length === 3 && w.every(Number.isFinite) && w[0] >= 0 && w[0] < w[1]).map(([a, b, k]) => [a, b, k ? 1 : 0]);
  // Where the road is no asphalt: [[from, to, kind]].
  r.surface = (Array.isArray(p.surface) ? p.surface.slice(0, 500) : [])
    .filter(s => Array.isArray(s) && s.length === 3 && Number.isFinite(s[0]) && Number.isFinite(s[1]) && s[0] >= 0 && s[0] < s[1] && Object.hasOwn(ROLLING, s[2]))
    .map(([a, b, k]) => [a, b, k]);
  // How wide it is: [[from, to, m]].
  r.width = (Array.isArray(p.width) ? p.width.slice(0, 500) : [])
    .filter(w => Array.isArray(w) && w.length === 3 && w.every(Number.isFinite) && w[0] >= 0 && w[0] < w[1] && w[2] >= 1 && w[2] <= 30);
  // What stands round it, for the drawn road (around.js), as it is packed.
  if (p.around && typeof p.around === 'object') r.around = p.around;
  // The rounded heights step by 0.1 m: smooth that away again. A road
  // ridden again as high as the first time, and one height where it crosses
  // itself at a junction, also in a route sent before.
  if (!r.flat) r.ele = oneHeight(r, box(r.ele, Math.max(1, Math.round(15 / r.step)), r.loop), true);
  return finish(r);
}

// The open road without a map: flat, straight on, as long as you like.
export const OPEN = { id: 'open', name: '', loop: true, flat: true, step: 1000, n: 2, lat: null, total: 1000, gain: 0, ele: [0, 0] };
export const open = () => ({ lat: null, lon: null, ele: 0, grade: 0, dir: 0, laps: 0, x: 0, back: false });
export const spot = (r, d) => (r?.lat ? at(r, d) : open());

// Which way the road runs at d, in degrees, from where it is 12 m behind to
// 12 m ahead. It turns smoothly, where the heading of each 10 m piece jumps
// a few degrees at every point: the drawn road and the far view jumped with it.
export function heading(r, d) {
  if (!r?.lat) return 0;
  const a = at(r, d - 12);
  const b = at(r, d + 12);
  return bearing(a.lat, a.lon, b.lat, b.lon);
}
