// Who lives along the road, for the drawn road (view/world.js) and the 3D
// world alike: the animals on the fields, by the region (looks.js's herds)
// and the land they stand on; flocks of birds that fly up as one comes; a
// tractor on the arable land; the train where rails run. Each from its place
// alone, by a hash of the field, so that everyone sees the same cow. No DOM.
//
// land, what they are put on (around.js's open gives one):
//   region  the style's (looks.js)
//   box     [x0, y0, x1, y1], m east and north of the route's first point
//   kind(x, y)     the class of land there, by looks.js's names, 'water' or 'sea', or ''
//   ele(x, y)      how high it lies, m
//   off(x, y)      m from the middle of the route's road; 99 or more: far
//   clear(x, y, r) whether no road, water's edge or house is within r m

// 0..1 for a pair of whole numbers and a third: the same each time.
export function chance(a, b, k = 0) {
  let h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(k | 0, 1440662683);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = Math.imul(h ^ (h >>> 16), 974711);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

// Each kind: how long and how high at the back (m), and how many stand
// together. swims: it lives on the water; open: it keeps out of the woods.
export const KINDS = {
  cow: { l: 2.2, h: 1.45, herd: [3, 7] }, brown: { l: 2.1, h: 1.4, herd: [3, 7] }, highland: { l: 2.1, h: 1.35, herd: [2, 5] },
  longhorn: { l: 2.2, h: 1.45, herd: [2, 6] }, sheep: { l: 1.2, h: 0.85, herd: [4, 9] }, goat: { l: 1.1, h: 0.85, herd: [3, 6] },
  pig: { l: 1.5, h: 0.8, herd: [3, 6] }, horse: { l: 2.2, h: 1.6, herd: [1, 3] }, donkey: { l: 1.6, h: 1.2, herd: [1, 3] },
  zebra: { l: 2, h: 1.35, herd: [3, 7] },
  deer: { l: 1.5, h: 1.05, herd: [2, 4] }, kangaroo: { l: 0.9, h: 1.3, herd: [2, 5] }, monkey: { l: 0.8, h: 0.6, herd: [2, 5] },
  duck: { l: 0.45, h: 0.25, herd: [3, 7], swims: true }, swan: { l: 1, h: 0.45, herd: [1, 3], swims: true }, gull: { l: 0.45, h: 0.3, herd: [3, 7] },
  marmot: { l: 0.5, h: 0.25, herd: [1, 3], open: true },
};

export const FIELD = 80; // m: a field's side; a herd to a field at most
const VERGE = 7;         // m from the middle of our road: nearer stands nobody

// What stands on class k of land at height z in a region, and how often.
const table = (herds, k, z) => (herds.high && z > herds.high[0] ? { ...herds[k], ...herds.high[1] } : herds[k]) || (k === 'meadow' || k === 'grass' ? herds.open : null);

// The animals on field (a, b): [{kind, x, y, dir, seed}]. dir: which way it
// looks, rad from the north; seed: 0..1, its own, for how it moves. Most of
// the herds stand on the side of the field by the road, where one sees them;
// none stands where a tractor works.
export function herd(land, a, b) {
  if (tractor(land, a, b)) return [];
  const { herds } = land.region, spots = [];
  for (let q = 0; q < 5; q++) {
    const x = (a + 0.1 + 0.8 * chance(a, b, q + 1)) * FIELD, y = (b + 0.1 + 0.8 * chance(a, b, q + 11)) * FIELD, k = land.kind(x, y);
    const of = k && table(k === 'sea' ? { ...herds, sea: herds.water } : herds, k, land.ele(x, y)), off = of ? land.off(x, y) : 0;
    if (of && off > VERGE + 3) spots.push({ x, y, of, off });
  }
  if (!spots.length) return [];
  if (chance(a, b, 21) < 0.75) spots.sort((p, q) => p.off - q.off);
  const [at] = spots;
  // Oftener by the road: that is where one sees them.
  let r = chance(a, b, 22) / (at.off < 45 ? 1.7 : 1), kind = null;
  for (const [k, share] of Object.entries(at.of)) { if (r < share) { kind = k; break; } r -= share; }
  if (!kind) return [];
  const { l, herd: [least, most], swims, open } = KINDS[kind], n = least + Math.floor(chance(a, b, 23) * (most - least + 1)), out = [];
  for (let q = 0; q < n * 3 && out.length < n; q++) {
    // Scattered over the field, wider the more of them.
    const turn = 2 * Math.PI * chance(a, b, 30 + q), far = (2 + 4 * l + n) * Math.sqrt(chance(a, b, 60 + q));
    const x = at.x + Math.cos(turn) * far, y = at.y + Math.sin(turn) * far, k = land.kind(x, y), wet = k === 'water' || k === 'sea';
    if (!k || (swims ? !wet : wet) || (open && k === 'forest') || !(swims || table(herds, k, land.ele(x, y))?.[kind])) continue;
    if (land.off(x, y) < VERGE || !land.clear(x, y, l / 2 + 0.8) || out.some(o => Math.hypot(o.x - x, o.y - y) < l * 1.3)) continue;
    out.push({ kind, x, y, dir: 2 * Math.PI * chance(a, b, 90 + q), seed: chance(a, b, 120 + q) });
  }
  return out;
}

// All of them along a route.
export function herds(land) {
  const [x0, y0, x1, y1] = land.box, out = [];
  for (let b = Math.floor(y0 / FIELD); b * FIELD < y1; b++) for (let a = Math.floor(x0 / FIELD); a * FIELD < x1; a++) out.push(...herd(land, a, b));
  return out;
}

// ---------- birds ----------

const FLOCK = 160; // m of road to a flock, at most
const RISE = 32;   // m: as near as one comes before they fly up
// Flocks on the ground beside the road (place: d → {x, y, dir}), over total m
// of it: [{d, x, y, n, seed, away}]; away: which way they fly off, rad.
export function flocks(land, place, total) {
  const out = [];
  for (let k = 0; (k + 1) * FLOCK < total; k++) {
    if (chance(k, 7, 1) > 0.55) continue;
    const d = (k + 0.2 + 0.6 * chance(k, 7, 2)) * FLOCK, p = place(d), side = chance(k, 7, 3) < 0.5 ? -1 : 1, off = 8 + 8 * chance(k, 7, 4);
    const x = p.x + Math.cos(p.dir) * off * side, y = p.y - Math.sin(p.dir) * off * side;
    if (!land.clear(x, y, 3) || !land.kind(x, y)) continue;
    out.push({ d, x, y, n: 4 + Math.floor(chance(k, 7, 5) * 5), seed: chance(k, 7, 6), away: p.dir + side * (0.3 + 0.9 * chance(k, 7, 7)) });
  }
  return out;
}
export const startles = (f, x, y) => Math.hypot(f.x - x, f.y - y) < RISE;

// Bird q of a flock t s after it was startled (0: on the ground): [x, y, m
// over the ground there, flap −1..1]. Up steeply first, then away, gone after GONE s.
export const GONE = 9;
export function bird(f, q, t) {
  const s = Math.floor(f.seed * 1e4), a = 2 * Math.PI * chance(q, s, 1), r = 0.6 + 2.2 * chance(q, s, 2);
  const u = Math.max(0, t - 0.5 * chance(q, s, 3)), v = u < 1 ? (u * u) / 2 : u - 0.5; // off the ground, then as fast as they fly
  const turn = f.away + 0.5 * (chance(q, s, 4) - 0.5) + 0.15 * u, go = v * (6 + 1.5 * chance(q, s, 5));
  return [f.x + Math.cos(a) * r + Math.sin(turn) * go, f.y + Math.sin(a) * r + Math.cos(turn) * go, v * 2.6 * (1 + 0.3 * chance(q, s, 6)),
    u ? Math.sin(u * 22 + q * 2) : 0];
}

// ---------- a tractor, a train ----------

// The tractor on field (a, b), or null: {x, y, dir, len, colour}: it drives
// len m along dir from (x, y) and back.
const TRACTORS = ['#c8402f', '#3f8f4a', '#2f6fb0'];
export function tractor(land, a, b) {
  if (chance(a, b, 200) > 0.16) return null;
  const at = [(a + 0.5) * FIELD, (b + 0.5) * FIELD], dir = chance(a, b, 201) * Math.PI, len = 44, on = [];
  for (let s = -len / 2; s <= len / 2; s += 11) on.push([at[0] + Math.sin(dir) * s, at[1] + Math.cos(dir) * s]);
  if (!on.every(([x, y]) => land.kind(x, y) === 'farm' && land.off(x, y) > VERGE + 4 && land.clear(x, y, 4))) return null;
  return { x: on[0][0], y: on[0][1], dir, len, colour: TRACTORS[Math.floor(chance(a, b, 202) * TRACTORS.length)] };
}
// Where it is t s into the ride: {x, y, dir}. It turns round at each end.
export function drives(o, t, speed = 2.2) {
  const s = (t * speed) % (2 * o.len), back = s > o.len, u = back ? 2 * o.len - s : s;
  return { x: o.x + Math.sin(o.dir) * u, y: o.y + Math.cos(o.dir) * u, dir: o.dir + (back ? Math.PI : 0) };
}

// The train on a railway's line (points [[x, y], ...], m): its coaches t s
// into the ride, [[x, y, dir], ...], front first; none while it is elsewhere.
// One comes by every EVERY s, there and back by turns.
export const COACH = 18; // m from one coach to the next
const EVERY = 75, COACHES = 4, FAST = 24;
export function train(points, t, seed = 0) {
  const at = [0];
  for (let i = 1; i < points.length; i++) at.push(at[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
  const L = at[at.length - 1], u = t + seed * EVERY, turn = Math.floor(u / EVERY), s0 = (u - turn * EVERY) * FAST, out = [];
  if (L < 120) return out;
  for (let k = 0; k < COACHES; k++) {
    let s = s0 - k * COACH;
    if (s < COACH / 2 || s > L - COACH / 2) continue;
    if (turn % 2) s = L - s;
    let i = 1;
    while (i < at.length - 1 && at[i] < s) i++;
    const [p, q] = [points[i - 1], points[i]], f = (s - at[i - 1]) / (at[i] - at[i - 1] || 1);
    out.push([p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f, Math.atan2(q[0] - p[0], q[1] - p[1]) + (turn % 2 ? Math.PI : 0)]);
  }
  return out;
}
