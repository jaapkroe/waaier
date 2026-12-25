// The height map of a city with towers has their roofs in it, as hills: the blocks along Ipanema's beach stood on one of 15 to 30 m,
// and so did the road round Marina Bay. In a region that says so (looks.js's towers) the land among its houses goes down to what the lowest
// places round it make of it, by no more than those houses can have lifted it: a slope with houses on it stays a slope.
const S = 3;       // cells of the map to one of ours
const REACH = 200; // m: a hill narrower than twice this is roofs
const LIFTS = 5; // m at most, of each m that all houses would be high if they covered all the land round there

// The lowest (or highest) of each row within r of a place, and then of each column.
function within(a, w, h, r, of) {
  for (const [n, m, at] of [[h, w, (i, j) => i * w + j], [w, h, (i, j) => j * w + i]]) {
    const out = new Float32Array(a.length), L = new Float32Array(m + 2 * r), R = new Float32Array(m + 2 * r), long = 2 * r + 1;
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < L.length; k++) L[k] = R[k] = a[at(i, Math.min(m - 1, Math.max(0, k - r)))];
      for (let k = 1; k < L.length; k++) if (k % long) L[k] = of(L[k - 1], L[k]);
      for (let k = R.length - 2; k >= 0; k--) if ((k + 1) % long) R[k] = of(R[k + 1], R[k]);
      for (let k = 0; k < m; k++) out[at(i, k)] = of(R[k], L[k + 2 * r]);
    }
    a = out;
  }
  return a;
}

// near: the map's heights, a Grid, put right in place; houses: the world's.
export function bare(near, houses) {
  const { w, h, cell, data } = near, W = Math.ceil(w / S), H = Math.ceil(h / S), mean = new Float32Array(W * H), many = new Uint8Array(W * H), built = new Float32Array(W * H);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const k = Math.floor(j / S) * W + Math.floor(i / S); mean[k] += data[j * w + i]; many[k]++; }
  for (let k = 0; k < mean.length; k++) mean[k] /= many[k];
  const r = Math.round(REACH / cell / S), open = within(within(mean, W, H, r, Math.min), W, H, r, Math.max);
  // How high its houses would be over all the land of a square, each spread over the squares it covers; the mean of the squares round it.
  for (const [x, y, len, wid, , ht] of houses) {
    const i = Math.floor((x - near.x0) / cell / S), j = Math.floor((near.y1 - y) / cell / S), n = Math.max(0, Math.round(Math.max(len, wid) / cell / S / 2 - 0.5));
    for (let q = Math.max(0, j - n); q <= Math.min(H - 1, j + n); q++) for (let p = Math.max(0, i - n); p <= Math.min(W - 1, i + n); p++) {
      built[q * W + p] += (len * wid * ht) / ((2 * n + 1) * cell * S) ** 2;
    }
  }
  const off = new Float32Array(W * H), at = (a, i, j) => a[Math.min(H - 1, Math.max(0, j)) * W + Math.min(W - 1, Math.max(0, i))];
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    let sum = 0;
    for (let q = -2; q <= 2; q++) for (let p = -2; p <= 2; p++) sum += at(built, i + p, j + q);
    off[j * W + i] = (sum / 25) * LIFTS;
  }
  // Between the squares by their share, so that no edge of one shows.
  const mixed = (a, i, j) => {
    const x = (i + 0.5) / S - 0.5, y = (j + 0.5) / S - 0.5, p = Math.floor(x), q = Math.floor(y), u = x - p, v = y - q;
    return (at(a, p, q) * (1 - u) + at(a, p + 1, q) * u) * (1 - v) + (at(a, p, q + 1) * (1 - u) + at(a, p + 1, q + 1) * u) * v;
  };
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) data[j * w + i] -= Math.max(0, Math.min(data[j * w + i] - mixed(open, i, j), mixed(off, i, j)));
}
