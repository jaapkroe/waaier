// The heights of the ground, for a bake (bake.js) and for the profile of a route (profile.js): Mapterhorn's tiles, one map of the
// earth out of the national surveys, most by laser. No DOM.
//
// tile(z, x, y): a Promise of the bytes of a tile, or null where there is none. WHOLE is the zoom up to which the map has all of the
// earth's land, and none is open sea; at DETAIL it has only what a country has measured closely. There these take that, and
// elsewhere what WHOLE has.
import { webp } from './webp.js';

export const WHOLE = 12, DETAIL = 14;
const SIDE = 512; // pixels to a side of a tile
const RAD = Math.PI / 180;

// Where a place lies on the map at zoom z, in pixels from its north-west corner.
const across = (lon, z) => ((lon + 180) / 360) * SIDE * 2 ** z;
const down = (lat, z) => ((1 - Math.asinh(Math.tan(Math.max(-85.05, Math.min(85.05, lat)) * RAD)) / Math.PI) / 2) * SIDE * 2 ** z;
// Which tile of zoom z a place lies on, as `x/y`.
export const tileOf = (lat, lon, z) => `${Math.floor(across(lon, z) / SIDE)}/${Math.floor(down(lat, z) / SIDE)}`;
// The pixel whose middle lies before p, and how far p is from there to the next.
const between = (p, z) => { const i = Math.min(Math.max(Math.floor(p - 0.5), 0), SIDE * 2 ** z - 2); return [i, Math.min(Math.max(p - 0.5 - i, 0), 1)]; };

// The heights of a tile, m, row by row; null where there is none. Red is 256 m, green 1 m and blue 1/256 m, from -32768 m on.
async function read(tile, z, x, y) {
  const bytes = await tile(z, x, y);
  if (!bytes) return z > WHOLE ? null : new Float32Array(SIDE * SIDE);
  const { width, height, data } = webp(bytes), out = new Float32Array(SIDE * SIDE);
  if (width !== SIDE || height !== SIDE) throw new Error(`heights: tile ${z}/${x}/${y} is ${width} × ${height}`);
  for (let k = 0; k < out.length; k++) out[k] = data[4 * k] * 256 + data[4 * k + 1] + data[4 * k + 2] / 256 - 32768;
  return out;
}

// At every (lats[j], lons[i]), row by row: a Float32Array, between the four pixels round it, to 1/256 m. queue: how many tiles at
// once (bake.js's limiter).
export async function grid(lats, lons, z, tile, queue = fn => fn()) {
  const xs = Array.from(lons, l => between(across(l, z), z)), ys = Array.from(lats, l => between(down(l, z), z));
  // The first and the last tile of them.
  const span = list => {
    let a = Infinity, b = -Infinity;
    for (const [i] of list) { a = Math.min(a, i); b = Math.max(b, i + 1); }
    return [Math.floor(a / SIDE), Math.floor(b / SIDE)];
  };
  const [x0, x1] = span(xs), [y0, y1] = span(ys), w = (x1 - x0 + 1) * SIDE, big = new Float32Array(w * (y1 - y0 + 1) * SIDE).fill(NaN), jobs = [];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) jobs.push(queue(async () => {
    const h = await read(tile, z, x, y);
    if (h) for (let j = 0; j < SIDE; j++) big.set(h.subarray(j * SIDE, (j + 1) * SIDE), ((y - y0) * SIDE + j) * w + (x - x0) * SIDE);
    return !h;
  }));
  const bare = (await Promise.all(jobs)).some(Boolean) ? await grid(lats, lons, WHOLE, tile, queue) : null;
  const out = new Float32Array(lats.length * lons.length);
  for (let j = 0, n = 0; j < ys.length; j++) {
    const [r, v] = ys[j], row = (r - y0 * SIDE) * w - x0 * SIDE;
    for (let i = 0; i < xs.length; i++, n++) {
      const [c, u] = xs[i], k = row + c, h = (big[k] * (1 - u) + big[k + 1] * u) * (1 - v) + (big[k + w] * (1 - u) + big[k + w + 1] * u) * v;
      out[n] = h === h ? Math.floor(h * 256) / 256 : bare[n];
    }
  }
  return out;
}

// At each (lats[i], lons[i]) of a line of places, however long: a Float64Array. Only the tiles it comes through, `atOnce` at a time.
export async function along(lats, lons, tile, atOnce = 4, z = DETAIL) {
  const N = lats.length, at = Array.from({ length: N }, (_, i) => [...between(across(lons[i], z), z), ...between(down(lats[i], z), z)]), need = new Map();
  const px = new Float64Array(4 * N).fill(NaN);
  at.forEach(([c, , r], i) => {
    for (let k = 0; k < 4; k++) {
      const x = Math.floor((c + (k & 1)) / SIDE), y = Math.floor((r + (k >> 1)) / SIDE), key = `${x}/${y}`;
      (need.get(key) ?? need.set(key, { x, y, of: [] }).get(key)).of.push(4 * i + k);
    }
  });
  const jobs = [...need.values()];
  await Promise.all(Array.from({ length: Math.min(atOnce, jobs.length) }, async () => {
    for (let job; (job = jobs.shift());) {
      const h = await read(tile, z, job.x, job.y);
      if (h) for (const n of job.of) { const [c, , r] = at[n >> 2]; px[n] = h[((r + ((n & 3) >> 1)) % SIDE) * SIDE + ((c + (n & 1)) % SIDE)]; }
    }
  }));
  const out = Float64Array.from(at, ([, u, , v], i) => (px[4 * i] * (1 - u) + px[4 * i + 1] * u) * (1 - v) + (px[4 * i + 2] * (1 - u) + px[4 * i + 3] * u) * v);
  const bare = [...out.keys()].filter(i => out[i] !== out[i]);
  if (bare.length) (await along(bare.map(i => lats[i]), bare.map(i => lons[i]), tile, atOnce, WHOLE)).forEach((h, n) => { out[bare[n]] = h; });
  return out;
}
