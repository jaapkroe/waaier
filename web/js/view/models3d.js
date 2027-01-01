// The shapes of who lives, stands and drives along the road of the 3D world
// (actors3d.js draws them): each kind made here once, of round tubes and
// lumps with soft edges, at three levels of detail (LEVELS). Metres: x to
// the right, y ahead, z up from the ground under it, at its real size. No DOM.
//
// A corner has its place, the way it faces, what paint it has (PAINTS: the
// first four are the one's own colours) and how it moves (JOINTS), about
// which point. shaders/actors.js reads both lists.

export const LEVELS = 3; // 0 near by, 1 further on, 2 far off
export const CORNER = 10; // numbers to a corner: place, normal, paint + 32 × joint, the joint's point

// The paints, by number: a, b, c and d are of the one itself (actors3d.js's
// coat); the others are these colours, and how much they shine, 0..1.
const FIXED = {
  glass: ['#39454d', 0.9], tyre: ['#2b2c2e', 0.05], rim: ['#a9adb0', 0.5], lamp: ['#f1f0e6', 0.8], tail: ['#a82420', 0.7], trim: ['#2f3234', 0.15],
  hoof: ['#4a423c', 0], beak: ['#d9912f', 0], bill: ['#b4452f', 0], pale: ['#ece8dd', 0], pink: ['#cf9d92', 0], steel: ['#b4b9bb', 0.4],
  wood: ['#a58c68', 0], eye: ['#1d1a18', 0.3], orange: ['#d9812a', 0.3], horn: ['#cdbfa0', 0.1], black: ['#26282a', 0.1], red: ['#b03a30', 0], lip: ['#b0665a', 0],
};
export const PAINTS = ['a', 'b', 'c', 'd', ...Object.keys(FIXED), 'shin', 'sleeve'];
export const FIXED_AT = 4;
export const fixed = Object.values(FIXED).map(([c, shine]) => [...[1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255), shine]);
const PAINT = Object.fromEntries(PAINTS.map((k, i) => [k, i]));

// How a corner moves: head: an animal's, down to the grass and up again;
// tail; legA, legB: a leg, and one that goes the other way; wheel; arm,
// fore: a person's upper arm and forearm; wing, tip: a bird's, near the body
// and further out; span: to its side by half the width it
// is told. hat, long, horns: there or not, by the one's options, of value 1, 2 and 4. cloth: a flag's, how far from its stick (0..1), how
// long it is and how high the middle of its hem hangs on the stick: the wind lifts it.
export const JOINTS = ['none', 'head', 'tail', 'legA', 'legB', 'wheel', 'arm', 'fore', 'wing', 'tip', 'span', 'hat', 'long', 'horns', 'cloth'];
const JOINT = Object.fromEntries(JOINTS.map((k, i) => [k, i]));

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a, b) => a.map((v, i) => v - b[i]);
const unit = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };
const bent = (v, p) => Math.sign(v) * Math.abs(v) ** (2 / p); // a circle's cos or sin, squarer for p over 2

class Shape {
  constructor() { this.list = []; }

  // joint: [name, x, y, z of its point]
  tri(a, b, c, paint, joint = ['none', 0, 0, 0]) {
    const n = cross(sub(b, a), sub(c, a));
    if (Math.hypot(...n) > 1e-9) this.list.push({ p: [a, b, c], n, of: PAINT[paint] + 32 * JOINT[joint[0]], at: joint.slice(1) });
  }

  quad(a, b, c, d, paint, joint) { this.tri(a, b, c, paint, joint); this.tri(a, c, d, paint, joint); }

  // Thin, seen from both sides: two faces a hair apart, so neither shows through the other.
  sheet(a, b, c, d, paint, joint) {
    const n = unit(cross(sub(b, a), sub(c, a))), off = t => p => p.map((v, i) => v + n[i] * t);
    this.quad(...[a, b, c, d].map(off(0.0015)), paint, joint);
    this.quad(...[d, c, b, a].map(off(-0.0015)), paint, joint);
  }

  // A skin over rings, [[points], ...], each as many points round, on in the
  // direction they turn about; its ends closed, or open, or in a paint of
  // their own. paint: a name, or of row i and place k the name.
  skin(rings, paint, joint, ends = [true, true]) {
    const n = rings[0].length, of = typeof paint === 'function' ? paint : () => paint;
    for (let i = 0; i + 1 < rings.length; i++) for (let k = 0; k < n; k++) {
      const l = (k + 1) % n, [a, b] = [rings[i], rings[i + 1]], name = of(i, k);
      if (name) this.quad(a[k], a[l], b[l], b[k], name, joint);
    }
    for (const [e, ring, i] of [[0, rings[0], 0], [1, rings.at(-1), rings.length - 2]]) {
      if (!ends[e]) continue;
      const mid = ring.reduce((s, p) => s.map((v, j) => v + p[j] / n), [0, 0, 0]);
      for (let k = 0; k < n; k++) {
        const l = (k + 1) % n, name = ends[e] === true ? of(i, k) : ends[e];
        this.tri(mid, ...(e ? [ring[k], ring[l]] : [ring[l], ring[k]]), name, joint);
      }
    }
  }

  // A tube along rows of [x, y, z, half its width, half its depth], n round:
  // width along x (or `wide`), depth square to that and to the way it goes. pow: 2 round, more: squarer.
  tube(rows, n, paint, joint, { pow = 2, wide = [1, 0, 0], ends, turn = 0.5 } = {}) {
    const rings = rows.map((r, i) => {
      const p = rows[Math.max(0, i - 1)], q = rows[Math.min(rows.length - 1, i + 1)], t = unit([q[0] - p[0], q[1] - p[1], q[2] - p[2]]);
      const u = unit(sub(wide, t.map(v => v * dot(t, wide)))), v = cross(t, u), [ru, rv] = [r[3], r[4] ?? r[3]];
      return Array.from({ length: n }, (_, k) => {
        const a = ((k + turn) / n) * 2 * Math.PI, c = bent(Math.cos(a), pow) * ru, s = bent(Math.sin(a), pow) * rv;
        return [r[0] + u[0] * c + v[0] * s, r[1] + u[1] * c + v[1] * s, r[2] + u[2] * c + v[2] * s];
      });
    });
    this.skin(rings, paint, joint, ends);
  }

  // An egg round [x, y, z] of half sizes r, n round and m up.
  egg([x, y, z], [rx, ry, rz], n, m, paint, joint) {
    this.tube(Array.from({ length: m + 1 }, (_, i) => { const a = (i / m) * Math.PI; return [x, y, z - Math.cos(a) * rz, Math.sin(a) * rx, Math.sin(a) * ry]; }),
      n, paint, joint);
  }

  // A box from corner to corner.
  box([x0, y0, z0], [x1, y1, z1], paint, joint) {
    const p = (i, j, k) => [i ? x1 : x0, j ? y1 : y0, k ? z1 : z0];
    this.skin([0, 1].map(k => [p(0, 0, k), p(1, 0, k), p(1, 1, k), p(0, 1, k)]), paint, joint);
  }

  // A wheel at (x, y), r high at its middle, w wide.
  wheel(x, y, r, w, n, { rim = 'rim', hub = 0.62 } = {}) {
    const joint = ['wheel', x, y, r], e = Math.sign(x) || 1, ring = (dx, k) => Array.from({ length: n }, (_, i) => {
      const a = (i / n) * 2 * Math.PI * -e;
      return [x + dx, y + Math.cos(a) * r * k, r + Math.sin(a) * r * k];
    });
    const rings = [ring((-e * w) / 2, 1), ring((e * w) / 2 - e * 0.02, 1), ring((e * w) / 2, 0.9)].slice(0, n > 9 ? 3 : 2);
    this.skin(rings, 'tyre', joint, [false, n <= 9]);
    if (n > 9) this.skin([rings.at(-1), ring((e * w) / 2 - e * 0.004, hub), ring((e * w) / 2 - e * 0.012, 0.2), ring((e * w) / 2 - e * 0.004, 0.1)],
      (i, k) => (i ? (i === 1 && k % 3 === 0 ? 'trim' : rim) : 'tyre'), joint, [false, true]);
  }

  // The dark opening over a wheel r high at (x, y), on the body's side at x, in m pieces.
  mouth(x, y, r, m, by = 0.065) {
    const R = r + by, arc = Array.from({ length: m + 1 }, (_, i) => { const a = -0.28 + (i / m) * (Math.PI + 0.56); return [x, y + Math.cos(a) * R,
      r + Math.sin(a) * R]; });
    for (let i = 0; i < m; i++) this.tri([x, y, r], ...(x > 0 ? [arc[i], arc[i + 1]] : [arc[i + 1], arc[i]]), 'black');
  }

  // Every corner's numbers. Faces that meet at less than some 50° share one
  // light where they meet; at more, there is an edge.
  done(soft = 0.64) {
    // A corner's place in half millimetres, as one number.
    const key = ([x, y, z]) => ((Math.round(x * 2000) + 32768) * 65536 + Math.round(y * 2000) + 32768) * 65536 + Math.round(z * 2000) + 32768, at = new Map(),
      out = new Float32Array(this.list.length * 3 * CORNER);
    for (const t of this.list) { t.u = unit(t.n); for (const p of t.p) { const k = key(p); (at.get(k) || at.set(k, []).get(k)).push(t); } }
    let o = 0;
    for (const t of this.list) for (let i = 0; i < 3; i++) {
      const p = t.p[i], [u, v, w] = t.u;
      let [x, y, z] = [0, 0, 0];
      for (const q of at.get(key(p))) if (q.u[0] * u + q.u[1] * v + q.u[2] * w > soft) { x += q.n[0]; y += q.n[1]; z += q.n[2]; }
      const l = Math.hypot(x, y, z) || 1;
      out.set(p, o);
      out[o + 3] = x / l;
      out[o + 4] = y / l;
      out[o + 5] = z / l;
      out[o + 6] = t.of;
      out.set(t.ats ? t.ats[i] : t.at, o + 7);
      o += CORNER;
    }
    return out;
  }
}
const SIDES = [-1, 1];
// A ring of points from its left half, below to above: rows of them from the front back look outward.
const whole = half => [...half.map(([x, y, z]) => [-x, y, z]), ...half.slice(1, -1).reverse()];

// ---------- animals on four legs ----------

// Of an adult, m. body: rows from the rump to the chest, [y, z, half wide,
// half high]; neck: rows [y, z, half wide, half high]; head: the same, from the
// poll to the nose, `nose` its last rows' paint; legs: [x, y] of the front and
// the hind ones, thick: how thick they are over a cow's; bend: how far back
// the hock stands. mane, udder, wool; ears: [long, wide, how far up they
// stand]; horns: rows [x, y, z, r], from the poll; tail: [long, thick, tuft].
const FOUR = {
  cow: { body: [[-0.98, 1.24, 0.08, 0.1], [-0.9, 1.17, 0.24, 0.25], [-0.64, 1.09, 0.32, 0.35], [-0.2, 1.0, 0.39, 0.43], [0.25, 1.0, 0.37, 0.42],
    [0.58, 1.06, 0.28, 0.38], [0.8, 1.1, 0.17, 0.28]],
    neck: [[0.52, 1.12, 0.17, 0.27], [0.86, 1.22, 0.12, 0.2], [1.14, 1.32, 0.105, 0.15]], head: [[1.1, 1.38, 0.1, 0.1], [1.22, 1.36, 0.125, 0.135],
      [1.42, 1.26, 0.1, 0.11], [1.57, 1.185, 0.088, 0.088], [1.67, 1.13, 0.092, 0.08], [1.72, 1.1, 0.06, 0.05]],
    front: [0.19, 0.56], hind: [0.21, -0.68], thick: 1, bend: 0.1, ears: [0.17, 0.065, 0],
      horns: [[0.09, 1.16, 1.46, 0.022], [0.17, 1.17, 1.52, 0.018], [0.2, 1.21, 1.6, 0.006]], udder: 0.17, tail: [0.78, 0.022, 0.05] },
  highland: { like: 'cow', shaggy: 1, thick: 1.35, ears: [0.16, 0.07, -0.3], horns: [[0.09, 1.16, 1.44, 0.034], [0.32, 1.18, 1.46, 0.03], [0.5, 1.24, 1.58, 0.02],
    [0.56, 1.28, 1.76, 0.006]], udder: 0, tail: [0.8, 0.03, 0.09] },
  longhorn: { like: 'cow', horns: [[0.08, 1.14, 1.46, 0.045], [0.22, 1.12, 1.66, 0.05], [0.4, 1.12, 1.98, 0.038], [0.42, 1.16, 2.24, 0.008]], udder: 0 },
  sheep: { body: [[-0.52, 0.66, 0.08, 0.08], [-0.48, 0.63, 0.2, 0.18], [-0.32, 0.6, 0.26, 0.25], [0, 0.58, 0.28, 0.27], [0.28, 0.61, 0.25, 0.25],
    [0.42, 0.65, 0.17, 0.18], [0.48, 0.68, 0.06, 0.08]],
    neck: [[0.32, 0.68, 0.13, 0.15], [0.48, 0.79, 0.095, 0.11], [0.56, 0.86, 0.08, 0.09]],
      head: [[0.52, 0.93, 0.05, 0.05], [0.58, 0.91, 0.075, 0.08], [0.68, 0.85, 0.06, 0.065], [0.77, 0.79, 0.038, 0.04]],
    front: [0.12, 0.3], hind: [0.13, -0.33], thick: 0.48, bend: 0.03, ears: [0.11, 0.035, -0.2], tail: [0.24, 0.045, 0], bare: 'b' },
  goat: { body: [[-0.5, 0.72, 0.05, 0.06], [-0.45, 0.68, 0.13, 0.15], [-0.25, 0.62, 0.17, 0.2], [0.05, 0.6, 0.18, 0.21], [0.3, 0.64, 0.14, 0.19],
    [0.42, 0.68, 0.08, 0.12]],
    neck: [[0.3, 0.7, 0.085, 0.13], [0.46, 0.85, 0.06, 0.09], [0.54, 0.95, 0.055, 0.07]], head: [[0.5, 1.03, 0.045, 0.045], [0.57, 1.01, 0.06, 0.07],
      [0.68, 0.95, 0.045, 0.055], [0.77, 0.9, 0.03, 0.035]],
    front: [0.09, 0.3], hind: [0.1, -0.33], thick: 0.46, bend: 0.05, ears: [0.12, 0.032, -0.1],
      horns: [[0.035, 0.53, 1.07, 0.02], [0.06, 0.47, 1.18, 0.016], [0.09, 0.36, 1.22, 0.004]], tail: [0.1, 0.03, 0], up: 1, beard: true },
  pig: { body: [[-0.72, 0.56, 0.06, 0.06], [-0.66, 0.52, 0.2, 0.22], [-0.42, 0.48, 0.26, 0.28], [0, 0.46, 0.27, 0.28], [0.36, 0.48, 0.25, 0.26],
    [0.58, 0.5, 0.18, 0.21]],
    neck: [[0.36, 0.5, 0.21, 0.23], [0.56, 0.49, 0.18, 0.2], [0.7, 0.47, 0.15, 0.16]], head: [[0.62, 0.5, 0.15, 0.15], [0.74, 0.46, 0.13, 0.13],
      [0.86, 0.39, 0.075, 0.075], [0.95, 0.35, 0.06, 0.055]],
    front: [0.15, 0.36], hind: [0.16, -0.46], thick: 0.62, bend: 0.03, ears: [0.13, 0.06, 0.5], tail: [0.12, 0.014, 0], nose: 'pink' },
  horse: { body: [[-0.92, 1.3, 0.08, 0.1], [-0.84, 1.24, 0.22, 0.24], [-0.6, 1.2, 0.29, 0.32], [-0.15, 1.12, 0.29, 0.34], [0.25, 1.12, 0.28, 0.35],
    [0.55, 1.18, 0.23, 0.34], [0.74, 1.2, 0.14, 0.24]],
    neck: [[0.44, 1.26, 0.14, 0.26], [0.78, 1.5, 0.09, 0.2], [1.02, 1.74, 0.075, 0.14]], head: [[0.98, 1.9, 0.055, 0.07], [1.08, 1.84, 0.09, 0.12],
      [1.28, 1.66, 0.075, 0.095], [1.46, 1.5, 0.055, 0.065], [1.52, 1.44, 0.055, 0.055]],
    front: [0.16, 0.52], hind: [0.17, -0.62], thick: 0.98, bend: 0.13, ears: [0.13, 0.035, 1.3], mane: 'b', tail: [0.85, 0.045, 0.075, 'b'], socks: true },
  donkey: { like: 'horse', scale: 0.74, ears: [0.32, 0.05, 1.2], tail: [0.7, 0.025, 0.05, 'b'], nose: 'pale', socks: false },
  zebra: { like: 'horse', scale: 0.86, ears: [0.17, 0.045, 1.3], tail: [0.7, 0.025, 0.05, 'b'], nose: 'b', socks: false },
  deer: { body: [[-0.6, 0.93, 0.05, 0.06], [-0.54, 0.88, 0.14, 0.16], [-0.32, 0.84, 0.18, 0.2], [0.05, 0.81, 0.18, 0.21], [0.35, 0.85, 0.15, 0.2],
    [0.5, 0.9, 0.09, 0.14]],
    neck: [[0.34, 0.92, 0.1, 0.15], [0.55, 1.12, 0.06, 0.1], [0.66, 1.3, 0.055, 0.075]], head: [[0.63, 1.41, 0.045, 0.05], [0.7, 1.37, 0.065, 0.075],
      [0.84, 1.29, 0.045, 0.055], [0.94, 1.23, 0.03, 0.035]],
    front: [0.09, 0.36], hind: [0.1, -0.4], thick: 0.5, bend: 0.09, ears: [0.17, 0.05, 0.8], tail: [0.13, 0.04, 0, 'pale'], up: 1,
    horns: [[0.03, 0.63, 1.46, 0.014], [0.1, 0.58, 1.62, 0.012], [0.16, 0.6, 1.8, 0.009], [0.13, 0.68, 1.94, 0.004]] },
};

function four(name, level) {
  const own = FOUR[name], f = own.like ? { ...FOUR[own.like], ...own } : own, S = new Shape(), k = f.scale || 1;
  const n = [12, 7, 6][level], limb = [6, 4, 3][level], fine = level === 0, at = r => r.map(v => v * k);
  const row = ([y, z, w, h]) => at([0, y, z, w, h]);
  const some = rows => (level < 2 ? rows : rows.filter((_, i) => i % 2 === (rows.length > 5 ? 1 : 0) || i === rows.length - 1));
  const [cy, cz, cw, ch] = f.body.at(-1);
  S.tube([...some(f.body), [cy + ch * 0.35, cz, cw * 0.45, ch * 0.5]].map(row), n, 'a', undefined, { pow: 2.3 });
  // The head and the neck turn about a point in the chest: `down` rad, and longer by `long`, has the nose at the grass.
  const [py, pz] = [f.neck[0][0] * k, (f.neck[0][1] - 0.06) * k], nose = f.head.at(-1), reach = Math.hypot(nose[0] * k - py, nose[1] * k - pz);
  const to = Math.asin(Math.min(0.94, (pz - 0.05) / (reach * 1.12))), down = to + Math.atan2(nose[1] * k - pz, nose[0] * k - py);
  const J = ['head', 0, py, pz], skin = f.bare || 'a';
  S.tube(f.neck.map(row), Math.max(4, n - 2), 'a', J, { ends: [false, true] });
  const last = f.head.length - 2;
  S.tube((level < 2 ? f.head : [f.head[1], f.head.at(-1)]).map(row), Math.max(4, n - 2),
    i => (level < 2 && i >= last && f.nose !== undefined ? f.nose : level < 2 && i >= last && f.udder ? 'pink' : skin), J, { pow: 2.4 });
  const poll = f.head[1];
  if (level < 2) for (const e of SIDES) {
    const [l, w, up] = f.ears.map((v, i) => (i < 2 ? v * k : v)), c = Math.cos(up), s = Math.sin(up), x = poll[2] * k * 0.8 * e, y = (poll[0] - 0.05) * k,
      z = (poll[1] + poll[3] * 0.55) * k;
    S.tube([[x, y, z, w * 0.5, w * 0.4], [x + e * l * 0.45 * c, y - l * 0.08, z + l * 0.45 * s, w, w * 0.3], [x + e * l * c, y, z + l * s, 0.004, 0.004]], fine ? 6 : 4,
      skin, J, { wide: [0, s > 0.7 ? 0 : 1, s > 0.7 ? 1 : 0.2] });
    if (f.horns) S.tube(f.horns.map(([hx, hy, hz, r]) => [e * hx * k, hy * k, hz * k, r * k]), fine ? 6 : 4, 'horn', ['horns', 0, py, pz]);
    if (fine) S.egg([e * poll[2] * k * 0.93, (poll[0] + 0.07) * k, (poll[1] + 0.03) * k], [0.012, 0.022, 0.022].map(v => v * (0.6 + 0.4 * k)), 6, 4, 'eye', J);
  }
  if (f.beard && level < 2) S.tube([[0, 0.7 * k, 0.86 * k, 0.02], [0, 0.69 * k, 0.76 * k, 0.004]], 4, 'b', J);
  if (f.mane) {
    const [a, b, c] = f.neck, crest = ([y, z, , h], w) => [0, (y - h * 0.62) * k, (z + h * 0.62) * k, w * k, 0.09 * k];
    S.tube([crest(a, 0.02), crest(b, 0.045), crest(c, 0.04), [0, (f.head[0][0] + 0.02) * k, (f.head[0][1] + 0.05) * k, 0.035 * k, 0.05 * k],
      [0, (f.head[1][0] + 0.05) * k, (f.head[1][1] + 0.08) * k, 0.02 * k, 0.015 * k]],
      [6, 4, 3][level], 'b', J);
  }
  if (f.shaggy && level < 2) S.tube([[0, 1.17, 1.5, 0.1, 0.05], [0, 1.31, 1.44, 0.1, 0.05], [0, 1.43, 1.28, 0.07, 0.02]], 6, 'a', J);
  // The legs: down to a hoof; the hind ones over the hock.
  const T = f.thick * k, belly = (f.body[3] || f.body[2]), top = (belly[1] - belly[3] * 0.1) * k, knee = (belly[1] - belly[3]) * k * 0.62;
  for (const [i, [lx, ly]] of [f.front, f.hind].entries()) for (const e of SIDES) {
    const x = e * lx * k, y = ly * k, b = i ? f.bend * k : 0, hip = i ? 1.35 : 1, joint = [(e > 0) === !!i ? 'legA' : 'legB', x, y, top], low = f.shaggy ? 1.3 : 1;
    const shin = f.bare || (f.socks && !i && e < 0 ? 'pale' : 'a'), rows = [[x, y + 0.02 * k, top, 0.075 * T, 0.11 * T * hip],
      [x, y + 0.03 * k, (top + knee) * 0.5, 0.066 * T, 0.085 * T * hip],
      [x, y - b, knee, 0.05 * T, 0.056 * T], [x, y - b * 0.85, knee * 0.5, 0.036 * T * low, 0.042 * T * low],
        [x, y - b * 0.55, 0.1 * T, 0.045 * T * low, 0.052 * T * low], [x, y - b * 0.5 + 0.015 * T, 0, 0.055 * T, 0.066 * T]];
    if (level < 2) S.tube(rows, limb, r => (r > 3 ? 'hoof' : r > 1 ? shin : 'a'), joint, { ends: [false, false] });
    else S.tube([rows[0], rows[2], rows[5]], 3, r => (r ? shin : 'a'), joint, { ends: [false, false] });
  }
  if (f.udder && level < 2) S.egg([0, -0.42, belly[1] - belly[3] + 0.06], [0.13, 0.19, 0.12], 7, 4, 'pink');
  const [tl, tr, tuft, tp = 'a'] = f.tail, [ty, tz] = [f.body[0][0] * k, (f.body[0][1] + (f.up ? 0 : 0.05)) * k], TJ = ['tail', 0, ty, tz], out = f.up ? 0.7 : -0.98;
  if (level < 2 || tr > 0.04) S.tube([[0, ty + 0.05 * k, tz, tr * k * 1.3], [0, ty - tl * k * 0.12, tz + tl * k * 0.1 * out, tr * k],
    [0, ty - tl * k * 0.2, tz + tl * k * out * 0.7, (tuft || tr) * k * 0.8], [0, ty - tl * k * 0.18, tz + tl * k * out, 0.008]],
    level ? 4 : 5, i => (tuft && i > 0 ? (tp === 'a' ? 'b' : tp) : tp), TJ);
  return { shape: S, head: [py, pz, down, 0.12], walks: name === 'pig' ? 0.8 : 1.6 * k, belly: (belly[1] - belly[3]) * k };
}

// ---------- others on the ground ----------

// A kangaroo: up on its hind feet, over a long thick tail.
function kangaroo(level) {
  const S = new Shape(), n = [10, 7, 5][level], few = [6, 5, 3][level], J = ['head', 0, 0.06, 0.95];
  S.tube([[0, -0.26, 0.42, 0.08, 0.08], [0, -0.22, 0.5, 0.17, 0.19], [0, -0.1, 0.66, 0.18, 0.19], [0, 0, 0.88, 0.13, 0.14], [0, 0.05, 1.02, 0.1, 0.1],
    [0, 0.07, 1.1, 0.05, 0.05]], n, 'a');
  S.tube([[0, 0.03, 1.0, 0.075, 0.08], [0, 0.09, 1.16, 0.05, 0.055], [0, 0.13, 1.25, 0.05, 0.055]], few, 'a', J);
  S.tube([[0, 0.07, 1.33, 0.03, 0.03], [0, 0.13, 1.32, 0.055, 0.065], [0, 0.23, 1.28, 0.038, 0.045], [0, 0.31, 1.25, 0.024, 0.026]], few, 'a', J);
  S.tube([[0, -0.3, 0.42, 0.1, 0.1], [0, -0.52, 0.2, 0.07, 0.07], [0, -0.8, 0.06, 0.05, 0.05], [0, -1.15, 0.03, 0.025, 0.025]], few, 'a', ['tail', 0, -0.3, 0.4]);
  for (const e of SIDES) {
    if (level < 2) S.tube([[e * 0.03, 0.09, 1.35, 0.018, 0.012], [e * 0.07, 0.08, 1.45, 0.03, 0.012], [e * 0.08, 0.08, 1.53, 0.004, 0.004]], 5, 'a', J);
    S.tube([[e * 0.13, -0.14, 0.6, 0.09, 0.15], [e * 0.16, 0.04, 0.42, 0.06, 0.1], [e * 0.16, -0.14, 0.2, 0.035, 0.045], [e * 0.16, -0.2, 0.05, 0.035, 0.035],
      [e * 0.16, 0.02, 0.03, 0.035, 0.025], [e * 0.16, 0.18, 0.015, 0.02, 0.012]], few, 'a');
    if (level < 2) S.tube([[e * 0.08, 0.04, 0.97, 0.05], [e * 0.12, 0.2, 0.8, 0.026], [e * 0.1, 0.28, 0.82, 0.02], [e * 0.1, 0.33, 0.79, 0.012]], 5, 'a');
  }
  return { shape: S, head: [0.06, 0.95, 0.7, 0], walks: 0 };
}

// A monkey: sitting up, or so it seems from the road.
function monkey(level) {
  const S = new Shape(), n = [9, 6, 4][level], few = [6, 5, 3][level], J = ['head', 0, 0.06, 0.46];
  S.tube([[0, -0.1, 0.02, 0.13, 0.13], [0, -0.08, 0.14, 0.15, 0.15], [0, 0, 0.34, 0.12, 0.12], [0, 0.05, 0.48, 0.09, 0.08], [0, 0.07, 0.53, 0.05, 0.05]], n, 'a');
  S.egg([0, 0.1, 0.6], [0.08, 0.09, 0.09], n, 5, 'a', J);
  if (level < 2) S.egg([0, 0.175, 0.575], [0.045, 0.06, 0.05], 6, 4, 'b', J);
  S.tube([[0, -0.2, 0.06, 0.025], [0, -0.42, 0.04, 0.02], [0, -0.58, 0.2, 0.018], [0, -0.55, 0.38, 0.008]], few, 'a', ['tail', 0, -0.2, 0.06]);
  for (const e of SIDES) {
    S.tube([[e * 0.11, -0.02, 0.1, 0.06, 0.07], [e * 0.15, 0.17, 0.22, 0.04, 0.045], [e * 0.13, 0.2, 0.05, 0.025], [e * 0.13, 0.28, 0.015, 0.02, 0.015]], few, 'a');
    S.tube([[e * 0.1, 0.04, 0.44, 0.04], [e * 0.14, 0.14, 0.3, 0.028], [e * 0.1, 0.24, 0.24, 0.018]], few, 'a');
  }
  return { shape: S, head: [0.06, 0.46, 0.5, 0], walks: 0 };
}

// A marmot: sitting up to look round, and down on its four feet to graze. So all
// of it but its rump, hind feet and tail moves with its head, about its hips.
function marmot(level) {
  const S = new Shape(), n = [10, 7, 5][level], few = [6, 5, 3][level], J = ['head', 0, -0.08, 0.1];
  S.egg([0, -0.1, 0.105], [0.1, 0.125, 0.1], n, [6, 4, 3][level], 'a');
  S.tube([[0, -0.09, 0.08, 0.085, 0.09], [0, -0.07, 0.18, 0.095, 0.095], [0, -0.03, 0.29, 0.078, 0.075], [0, 0, 0.37, 0.055, 0.055], [0, 0.015, 0.42, 0.045, 0.045]], n, 'a', J);
  S.egg([0, 0.035, 0.45], [0.046, 0.062, 0.046], few + 2, [5, 4, 3][level], 'b', J);
  if (level < 2) S.egg([0, 0.085, 0.437], [0.029, 0.03, 0.027], 6, 4, 'c', J);
  S.tube([[0, -0.19, 0.06, 0.03], [0, -0.28, 0.045, 0.036], [0, -0.37, 0.04, 0.026], [0, -0.41, 0.045, 0.006]], few, i => (i ? 'b' : 'a'), ['tail', 0, -0.19, 0.06]);
  for (const e of SIDES) {
    S.tube([[e * 0.05, -0.13, 0.14, 0.02, 0.03], [e * 0.078, -0.07, 0.1, 0.036, 0.055], [e * 0.09, 0, 0.04, 0.03, 0.03], [e * 0.085, 0.05, 0.015, 0.02, 0.013]], few, 'a');
    if (level < 2) {
      S.tube([[e * 0.03, -0.03, 0.345, 0.02], [e * 0.058, 0.01, 0.318, 0.03], [e * 0.06, 0.055, 0.298, 0.021], [e * 0.045, 0.1, 0.295, 0.014]], 5, i => (i > 1 ? 'b' : 'a'), J);
      S.egg([e * 0.04, 0.01, 0.482], [0.012, 0.009, 0.015], 5, 3, 'a', J);
    }
    if (!level) S.egg([e * 0.038, 0.066, 0.462], [0.007, 0.008, 0.008], 5, 3, 'eye', J);
  }
  return { shape: S, head: [-0.08, 0.1, 1.2, 0], walks: 0 };
}

// Birds on their feet or on the water. body: [half long, half wide, half
// high], at `up` m; neck: rows [y, z, r]; head: its half length; bill: [long, thick, paint];
// legs: their paint, or none on the water; rump: how far the tail goes, and up.
const FOWL = {
  duck: { body: [0.2, 0.095, 0.085], up: 0.07, neck: [[0.12, 0.1, 0.05], [0.17, 0.17, 0.035], [0.19, 0.22, 0.034]], head: 0.055, bill: [0.06, 0.016, 'beak'],
    rump: [0.08, 0.04], neckPaint: 'b' },
  swan: { body: [0.46, 0.21, 0.19], up: 0.16, neck: [[0.34, 0.24, 0.085], [0.47, 0.36, 0.05], [0.44, 0.55, 0.042], [0.42, 0.7, 0.04], [0.5, 0.8, 0.045]], head: 0.085,
    bill: [0.11, 0.024, 'beak'], rump: [0.14, 0.09] },
  goose: { body: [0.26, 0.125, 0.12], up: 0.37, neck: [[0.17, 0.42, 0.065], [0.27, 0.54, 0.04], [0.29, 0.66, 0.034], [0.31, 0.72, 0.034]], head: 0.062,
    bill: [0.06, 0.02, 'beak'], rump: [0.1, 0.03], legs: 'beak' },
  gull: { body: [0.17, 0.065, 0.065], up: 0.19, neck: [[0.11, 0.21, 0.04], [0.15, 0.26, 0.034]], head: 0.042, bill: [0.045, 0.011, 'beak'], rump: [0.1, 0],
    legs: 'beak', back: 'b' },
  crow: { body: [0.15, 0.06, 0.06], up: 0.14, neck: [[0.09, 0.16, 0.04], [0.13, 0.21, 0.034]], head: 0.04, bill: [0.045, 0.012, 'black'], rump: [0.09, -0.01],
    legs: 'black' },
  hen: { body: [0.14, 0.085, 0.09], up: 0.21, neck: [[0.07, 0.25, 0.06], [0.12, 0.33, 0.036]], head: 0.034, bill: [0.026, 0.012, 'beak'], rump: [0.09, 0.13],
    legs: 'beak', comb: true },
  stork: { body: [0.25, 0.115, 0.115], up: 0.66, neck: [[0.17, 0.72, 0.06], [0.28, 0.85, 0.035], [0.29, 0.98, 0.032], [0.33, 1.03, 0.032]], head: 0.058,
    bill: [0.19, 0.019, 'bill'], rump: [0.12, -0.03], legs: 'bill', tail: 'black' },
  heron: { body: [0.23, 0.085, 0.095], up: 0.55, neck: [[0.15, 0.6, 0.045], [0.27, 0.7, 0.026], [0.21, 0.8, 0.024], [0.25, 0.9, 0.024]], head: 0.05,
    bill: [0.13, 0.014, 'beak'], rump: [0.09, -0.04], legs: 'hoof', neckPaint: 'pale' },
};
function fowl(name, level) {
  const f = FOWL[name], S = new Shape(), n = [10, 6, 4][level], [l, w, h] = f.body, z = f.up + (f.legs ? 0 : 0.02), J = ['head', 0, f.neck[0][0], f.neck[0][1]],
    tone = f.neckPaint || 'a';
  const [out, lift] = f.rump, tail = f.tail || 'a', m = level < 2 ? 1 : 0;
  S.tube([[0, -l - out, z + h * 0.3 + lift, 0.02, 0.008], [0, -l * 0.72, z + h * 0.18, w * 0.6, h * 0.55], ...(m ? [[0, -l * 0.3, z, w * 0.96, h * 0.95]] : []),
    [0, l * 0.2, z - h * 0.05, w, h], ...(m ? [[0, l * 0.7, z + h * 0.06, w * 0.68, h * 0.75]] : []), [0, l, z + h * 0.2, w * 0.15, h * 0.2]],
    n, i => (i ? 'a' : tail));
  // The folded wings.
  if (level < 2) for (const e of SIDES) S.tube([[e * w * 0.5, l * 0.5, z + h * 0.25, 0.01, h * 0.2], [e * w * 0.82, l * 0.15, z + h * 0.24, w * 0.24, h * 0.62],
    [e * w * 0.72, -l * 0.5, z + h * 0.32, w * 0.2, h * 0.5], [e * w * 0.25, -l * 1.08, z + h * 0.42 + lift * 0.5, 0.008, h * 0.12]], 5,
    i => (f.tail && i === 2 ? 'black' : f.back || (name === 'duck' ? 'c' : 'a')));
  const [hy, hz] = f.neck.at(-1), H = f.head;
  S.tube((level < 2 ? f.neck : [f.neck[0], f.neck.at(-1)]).map(([y, t, r]) => [0, y, t, r]), [7, 5, 3][level], tone, J, { ends: [false, true] });
  S.egg([0, hy + H * 0.35, hz + H * 0.25], [H * 0.62, H, H * 0.66], [8, 5, 4][level], [5, 4, 2][level], tone, J);
  if (level < 2) {
    const [bl, bt, bp] = f.bill;
    S.tube([[0, hy + H * 1.15, hz + H * 0.2, bt, bt], [0, hy + H * 1.2 + bl, hz + H * 0.1 - bl * 0.15, bt * 0.5, bt * 0.25]], 4, bp, J);
    if (f.comb) { S.egg([0, hy + H * 0.4, hz + H * 1.02], [0.007, 0.028, 0.02], 5, 3, 'red', J); S.egg([0, hy + H * 1.2, hz - H * 0.35], [0.008, 0.012, 0.02],
      5, 3, 'red', J); }
  }
  if (f.legs) for (const e of SIDES) {
    const x = e * w * 0.42, r = 0.008 + 0.012 * l, J2 = [e > 0 ? 'legA' : 'legB', x, 0, z];
    S.tube([[x, 0, z - h * 0.5, r * 1.6], [x, -0.01, z * 0.5, r], [x, 0, 0.01, r]], level ? 3 : 5, f.legs, J2, { ends: [false, false] });
    if (level < 2) S.tube([[x, -0.02, 0.012, 0.01, 0.006], [x, 0.05 + 0.1 * l, 0.006, 0.02 + 0.06 * l, 0.004]], 4, f.legs, J2);
  }
  // As far down as its bill comes at the grass, or in the water.
  const [ny, nz] = f.neck[0], reach = Math.hypot(hy + H + f.bill[0] - ny, hz - nz),
    down = Math.asin(Math.min(0.97, (nz - 0.02) / reach)) + Math.atan2(hz - nz, hy + H - ny);
  return { shape: S, head: [ny, nz, down, 0], walks: name === 'hen' ? 0.5 : 0.8 };
}

// Birds in the air, m from tip to tip 2 × span. chord: how wide a wing is
// by the body and near its tip; fork: how the tail ends; fingers: at the tips.
const FLYING = {
  crow: { span: 0.46, chord: [0.17, 0.12], body: [0.2, 0.045], tail: [0.15, 0.06], tone: 'a' },
  gull: { span: 0.62, chord: [0.15, 0.08], body: [0.19, 0.045], tail: [0.11, 0.06], tone: 'a', back: 'b', tips: 'black' },
  buzzard: { span: 0.62, chord: [0.24, 0.17], body: [0.24, 0.065], tail: [0.2, 0.11], tone: 'a', tips: 'b', fingers: true },
  eagle: { span: 1.05, chord: [0.36, 0.25], body: [0.4, 0.09], tail: [0.3, 0.14], tone: 'a', tips: 'b', fingers: true },
  vulture: { span: 1.25, chord: [0.46, 0.36], body: [0.42, 0.1], tail: [0.18, 0.12], tone: 'a', tips: 'b', fingers: true },
};
function flying(name, level) {
  const f = FLYING[name], S = new Shape(), [bl, br] = f.body, n = [8, 5, 3][level], back = f.back || f.tone, tips = f.tips || back;
  S.tube([[0, -bl, 0, br * 0.3], [0, -bl * 0.3, 0, br * 0.9], [0, bl * 0.35, 0, br], [0, bl * 0.75, 0.005, br * 0.6], [0, bl * 0.95, 0.01, br * 0.62],
    [0, bl * 1.12, 0, br * 0.15]], n, i => (i > 3 ? 'beak' : f.tone));
  S.sheet([-0.02, -bl * 0.8, 0], [0.02, -bl * 0.8, 0], [f.tail[1], -bl - f.tail[0], 0], [-f.tail[1], -bl - f.tail[0], 0], back);
  for (const e of SIDES) {
    // Two parts, each with an edge in front and one behind: from the body to the wrist, and on to the tip.
    const [c0, c1] = f.chord, w = f.span * 0.46, y = bl * 0.4, J = ['wing', e * br * 0.5, 0, 0], K = ['tip', e * w, 0, 0], at = (x, dy, z = 0) => [e * x, y + dy, z];
    const face = (a, b, c, d, paint, joint) => (e > 0 ? S.sheet(a, b, c, d, paint, joint) : S.sheet(d, c, b, a, paint, joint));
    face(at(br * 0.4, -c0), at(w, -c0 * 0.92), at(w, c0 * 0.2), at(br * 0.4, 0), back, J);
    face(at(w, -c0 * 0.92), at(f.span * 0.8, -c1 * 0.86), at(f.span * 0.8, c0 * 0.08), at(w, c0 * 0.2), f.fingers ? back : tips === 'black' ? back : tips, K);
    if (f.fingers && level < 2) for (let i = 0; i < 4; i++) {
      const u = i / 4, a = c0 * 0.08 - u * (c1 + c0 * 0.06), b = a - (c1 / 4) * 0.8, t = f.span * (1 - 0.05 * Math.abs(i - 1));
      face(at(f.span * 0.8, b), at(t, b + c1 * (0.1 - u * 0.4)), at(t, a - c1 * 0.05 - c1 * u * 0.3), at(f.span * 0.8, a), tips, K);
    } else face(at(f.span * 0.8, -c1 * 0.86), at(f.span, -c1 * 0.75), at(f.span, -c1 * 0.5), at(f.span * 0.8, c0 * 0.08), tips, K);
  }
  return { shape: S, head: [0, 0, 0, 0], walks: 0 };
}

// ---------- people ----------

// Of each build, m: how high it is to the crotch (legs) and the shoulders (back), half as wide at those, the waist and the hips; how
// thick its limbs are and how large its head is over a man's; bust. A man is 1.77 m, a woman 1.67, a child 1.2, with its large head.
const BUILDS = {
  person: { legs: 0.83, back: 1.44, wide: 0.188, waist: 0.15, hips: 0.166, limbs: 1, head: 1, beard: true },
  woman: { legs: 0.79, back: 1.35, wide: 0.163, waist: 0.124, hips: 0.17, limbs: 0.88, head: 0.96, bust: 0.016 },
  skirt: { legs: 0.79, back: 1.35, wide: 0.163, waist: 0.124, hips: 0.17, limbs: 0.88, head: 0.96, bust: 0.016, skirt: true },
  child: { legs: 0.52, back: 0.93, wide: 0.13, waist: 0.112, hips: 0.12, limbs: 0.72, head: 0.88 },
};
export const FOLK = Object.keys(BUILDS);
// A head, m over its chin: [up, half as wide, how far it comes forward and back], and the hair over it, whose front lies in the
// face where that has none.
const SKULL = [[0, 0.026, 0.074, 0.01], [0.022, 0.05, 0.087, -0.035], [0.05, 0.062, 0.091, -0.062], [0.078, 0.069, 0.09, -0.076], [0.104, 0.074, 0.088, -0.086],
  [0.13, 0.075, 0.08, -0.092], [0.154, 0.076, 0.092, -0.094], [0.182, 0.072, 0.086, -0.09], [0.212, 0.052, 0.058, -0.066], [0.232, 0.016, 0.02, -0.024]];
const HAIR = [[0.062, 0.045, -0.03, -0.088], [0.1, 0.08, -0.02, -0.1], [0.135, 0.084, 0.0, -0.105], [0.165, 0.085, 0.045, -0.106], [0.182, 0.082, 0.094, -0.102],
  [0.215, 0.064, 0.074, -0.082], [0.244, 0.02, 0.024, -0.03]];
const LONG = [[0.19, 0.084, 0.03, -0.1], [0.11, 0.094, 0.01, -0.112], [0.02, 0.1, -0.005, -0.112], [-0.07, 0.096, -0.02, -0.112], [-0.13, 0.05, -0.05, -0.1]];
const BEARD = [[-0.008, 0.03, 0.08, 0.0], [0.012, 0.052, 0.095, -0.02], [0.044, 0.066, 0.097, -0.01], [0.072, 0.0705, 0.074, 0.0]];
const CAP = [[0.168, 0.085, 0.1, -0.106], [0.2, 0.083, 0.098, -0.1], [0.234, 0.064, 0.07, -0.078], [0.252, 0.016, 0.02, -0.02]];
const BRIM = [[0.176, 0.18, 0.19, -0.185], [0.184, 0.09, 0.104, -0.108], [0.232, 0.08, 0.09, -0.094], [0.246, 0.03, 0.03, -0.034]];

// Someone: a top (a), trousers or a skirt (b), skin (c) and hair (d); bare shins and forearms, a cap, long hair, and a beard or a tail
// of hair (horns) as its options have it. The arms hang; the shader raises them and turns the head (JOINTS), about the points `head` has.
const person = build => level => {
  const S = new Shape(), B = BUILDS[build], far = level > 1, n = [12, 8, 4][level], limb = [8, 5, 3][level], k = B.limbs, open = { ends: [false, false] };
  const up = v => B.legs + (B.back - B.legs) * v, few = (rows, keep) => (level ? rows.filter((_, i) => keep.includes(i)) : rows);
  const w = B.wide, bust = B.bust || 0, chin = B.back + 0.1 * B.head, neck = ['head', 0, 0, chin + 0.02];
  // The top, with its hem over the hips; far off with the hips in one.
  const top = [[0, 0, up(0.08), B.hips * 1.06, B.hips * 0.75], [0, 0, up(0.22), B.hips * 1.03, B.hips * 0.72], [0, 0.004, up(0.45), B.waist * 1.03, B.waist * 0.74],
    [0, 0.01, up(0.62), (B.waist + w) / 2, w * 0.58], [0, 0.012 + bust, up(0.77), w * 0.93, w * 0.63 + bust], [0, 0.002, up(0.92), w * 0.97, w * 0.56],
      [0, -0.008, up(1), w * 0.84, w * 0.43],
    [0, -0.01, up(1.055), w * 0.5, w * 0.34], [0, -0.006, up(1.09), 0.066 * B.head, 0.062 * B.head]];
  if (far) S.tube([[0, 0, up(-0.02), B.hips, B.hips * 0.7], top[2], top[4], top[7]], n, i => (i < 1 && !B.skirt ? 'b' : 'a'),
    undefined, { pow: 2.3, ends: [false, false] });
  else {
    S.tube(few(top, [0, 2, 4, 6, 8]), n, 'a', undefined, { pow: 2.35, ends: [false, false] });
    // Its hem from below, the collar, and the neck.
    if (!level) S.tube([[0, 0, up(0.1), B.hips * 0.88, B.hips * 0.6], [0, 0, up(0.08), B.hips * 1.06, B.hips * 0.75]], n, 'a', undefined, { pow: 2.35, ...open });
    if (!level) S.tube([[0, -0.006, up(1.075), 0.076 * B.head, 0.07 * B.head], [0, -0.004, up(1.075) + 0.018, 0.069 * B.head, 0.066 * B.head],
      [0, -0.004, up(1.075) + 0.01, 0.05 * B.head, 0.05 * B.head]], n, 'a', undefined, open);
    S.tube([[0, -0.008, up(1.04), 0.054 * B.head, 0.054 * B.head], [0, 0.004, chin + 0.035, 0.05 * B.head, 0.052 * B.head]], limb, 'c', undefined, open);
  }
  if (B.skirt) S.tube(few([[0, 0, B.legs * 0.6, 0.235, 0.205], [0, 0, B.legs * 0.8, 0.205, 0.17], [0, 0, B.legs, 0.18, 0.138], [0, 0, up(0.3),
    B.waist * 1.1, B.waist * 0.8]], [0, 2, 3]), n, 'b', undefined, open);
  else if (!far) S.tube(few([[0, 0, B.legs - 0.03, 0.02, 0.05], [0, 0, B.legs - 0.01, B.hips * 0.8, B.hips * 0.6], [0, -0.004, B.legs + 0.05, B.hips, B.hips * 0.71],
    [0, 0, up(0.18), B.hips * 0.95, B.hips * 0.67]], [0, 2, 3]), n, 'b', undefined, { pow: 2.2, ends: [true, false] });

  // The head: rings of its outline, [up, half as wide, forward, back].
  const round = (rows, m, paint, joint, ends) => S.skin(rows.map(([z, x, f, b]) => Array.from({ length: m }, (_, i) => {
    const a = ((i + 0.5) / m) * 2 * Math.PI, y = Math.sin(a), mid = Math.min(0, (f + b) / 2);
    return [Math.cos(a) * x * B.head, (y > 0 ? mid + (f - mid) * y : mid + (mid - b) * y) * B.head, chin + z * B.head];
  })), paint, joint, ends);
  const at = (x, y, z) => [x * B.head, y * B.head, chin + z * B.head], egg = (p, r, m, q, paint) => S.egg(at(...p), r.map(v => v * B.head), m, q, paint, neck);
  const on = name => [name, ...neck.slice(1)], m = [12, 8, 5][level];
  if (far) round([0, 4, 7, 9].map(i => SKULL[i]), m, (i, q) => (i > 1 || (i && q > 2) ? 'd' : 'c'), neck);
  else {
    round(few(SKULL, [0, 2, 5, 7, 9]), m, 'c', neck);
    round(few(HAIR, [1, 3, 4, 5, 6]), m, 'd', neck, [false, true]);
    round(few(LONG, [0, 1, 3, 4]).reverse(), level ? 6 : 10, 'd', on('long'), [true, false]);
    if (B.beard) round(few(BEARD, [0, 1, 3]), m, 'd', on('horns'), [true, false]);
    else S.tube(few([[0, -0.085, 0.19, 0.024], [0, -0.135, 0.18, 0.03], [0, -0.158, 0.1, 0.028], [0, -0.14, 0.0, 0.022], [0, -0.13, -0.06, 0.006]],
      [0, 1, 3, 4]).map(([x, y, z, r]) => [...at(x, y, z), r * B.head]),
      level ? 4 : 6, 'd', on('horns'));
    if (B.beard || build === 'child') {
      round(few(CAP, [0, 1, 3]), m, 'a', on('hat'), [false, true]);
      S.tube([[...at(0, 0.075, 0.178), 0.078 * B.head, 0.01], [...at(0, 0.185, 0.163), 0.052 * B.head, 0.005]], level ? 4 : 6, 'a', on('hat'), { ends: [false, true] });
    } else round(BRIM, m, 'pale', on('hat'));
  }
  if (!level) {
    S.tube([[0, 0.084, 0.142, 0.009, 0.01], [0, 0.1, 0.112, 0.0115, 0.012], [0, 0.108, 0.088, 0.0165, 0.013],
      [0, 0.092, 0.078, 0.012, 0.008]].map(([x, y, z, a, b]) => [...at(x, y, z), a * B.head, b * B.head]), 6, 'c', neck);
    egg([0, 0.0885, 0.05], [0.025, 0.008, 0.0075], 6, 4, 'lip');
    for (const e of SIDES) {
      egg([e * 0.031, 0.0795, 0.127], [0.0125, 0.0075, 0.0055], 6, 3, 'pale');
      egg([e * 0.0305, 0.0855, 0.1275], [0.0062, 0.0035, 0.0056], 5, 2, 'eye');
      egg([e * 0.033, 0.0885, 0.149], [0.0175, 0.0055, 0.0038], 5, 2, 'd');
      egg([e * 0.077, -0.006, 0.112], [0.008, 0.017, 0.029], 5, 4, 'c');
    }
  }

  const joint = [w + 0.002, up(0.955)], elbow = [w + 0.03, joint[1] - 0.27 * (B.back - B.legs) / 0.61], L = (B.back - B.legs) / 0.61;
  for (const e of SIDES) {
    // A leg, to the knee in what one wears, below it as its options have it; and its shoe, on a sole.
    const x = e * B.hips * 0.52, knee = B.legs * 0.585, foot = 0.045 * k ** 0.5 + 0.03, bare = B.skirt ? 'c' : 'shin';
    const thigh = [[x, 0, B.legs + 0.03, 0.086 * k, 0.094 * k], [x * 1.03, 0.004, B.legs * 0.87, 0.081 * k, 0.086 * k],
      [x * 1.08, 0.012, knee + 0.03, 0.067 * k, 0.07 * k]];
    const shin = [[x * 1.08, 0.012, knee + 0.035, 0.055 * k, 0.058 * k], [x * 1.1, 0.016, knee - 0.03, 0.051 * k, 0.056 * k],
      [x * 1.12, -0.004, B.legs * 0.43, 0.0545 * k, 0.061 * k],
      [x * 1.15, -0.012, B.legs * 0.25, 0.043 * k, 0.047 * k], [x * 1.17, -0.012, foot, 0.036 * k, 0.041 * k]];
    if (far) S.tube([thigh[0], shin[1], [x * 1.17, 0, 0, 0.045 * k, 0.07 * k]], limb, i => (i ? bare : 'b'), undefined, open);
    else {
      if (!B.skirt) S.tube(few(thigh, [0, 2]), limb, 'b', undefined, open);
      S.tube(few(shin, [0, 2, 4]), limb, bare, undefined, open);
      const shoe = [[x * 1.18, -0.085, 0.045, 0.024, 0.03], [x * 1.18, -0.07, 0.048, 0.035, 0.046], [x * 1.2, 0.0, 0.052, 0.041, 0.05],
        [x * 1.26, 0.085, 0.036, 0.045, 0.034], [x * 1.3, 0.155, 0.027, 0.037, 0.025],
        [x * 1.3, 0.185, 0.022, 0.014, 0.014]].map(([a, b, z, u, v]) => [a, b * k ** 0.6, z, u * k ** 0.5, v]);
      S.tube(few(shoe, [0, 2, 3, 5]), limb, (_, q) => (q < limb / 2 ? 'trim' : 'pale'), undefined, { pow: 2.6 });
    }
    // An arm: a round shoulder, a sleeve that ends over the elbow, a forearm, and a hand with its thumb.
    const [sx, sz] = joint, [ex, ez] = elbow, J = ['arm', e * sx, 0, sz], K = ['fore', e * ex, -0.01, ez];
    const upper = (z, r, out) => [e * (sx + out), -0.002, sz + z * L, r * k], lower = (z, y, r, r2 = r, out = 0) => [e * (ex + out),
      -0.01 + y, ez + z * L, r * k, r2 * k];
    S.tube(far ? [upper(0.03, 0.05, -0.02), [e * ex, -0.01, ez, 0.042 * k]] : few([upper(0.042, 0.02, -0.055), upper(0.034, 0.045, -0.03),
      upper(-0.005, 0.0525, -0.002), upper(-0.07, 0.0515, 0.012),
      upper(-0.16, 0.0505, 0.023)], [0, 2, 4]), limb, 'a', J, open);
    if (!far) S.tube([upper(-0.145, 0.045, 0.022), [e * ex, -0.01, ez, 0.0395 * k], ...(level ? [] : [[e * ex, -0.008, ez - 0.012, 0.03 * k]])],
      limb, 'sleeve', J, open);
    S.tube(far ? [lower(0.02, 0, 0.04), lower(-0.39, 0.03, 0.02)] : few([lower(0.02, 0, 0.036), lower(-0.03, 0.003, 0.041), lower(-0.09, 0.008, 0.0405),
      lower(-0.17, 0.016, 0.032), lower(-0.245, 0.024, 0.0245, 0.028)], [0, 2, 4]),
      limb, 'sleeve', K, open);
    if (far) continue;
    S.tube(few([lower(-0.235, 0.023, 0.02, 0.026), lower(-0.27, 0.027, 0.0185, 0.037), lower(-0.32, 0.032, 0.0165, 0.042, -0.003),
      lower(-0.365, 0.034, 0.014, 0.038, -0.008), lower(-0.415, 0.03, 0.009, 0.022, -0.014)],
      [0, 2, 4]), limb, 'c', K, { ends: [false, true] });
    if (!level) S.tube([lower(-0.262, 0.045, 0.011, 0.012, -0.004), lower(-0.3, 0.071, 0.0115, 0.0115, -0.012), lower(-0.34, 0.078, 0.007, 0.007, -0.018)],
      5, 'c', K, { ends: [false, true] });
  }
  return { shape: S, head: [...joint, ...elbow], walks: 0 };
};

// An umbrella, on its stick, held up beside who stands under it.
function umbrella(level) {
  const S = new Shape(), n = [12, 8, 5][level], [x, y] = [0.1, 0.1], open = { ends: [false, false] };
  S.tube([[0.25, 0.33, 1.08, 0.012], [x, y, 2.34, 0.008]], level ? 3 : 5, 'trim', undefined, open);
  // Up over its edge to the top, and the same from below.
  const rows = [[x, y, 2.0, 0.58], [x, y, 2.16, 0.46], [x, y, 2.27, 0.25], [x, y, 2.31, 0.02]].filter((_, i) => level < 2 || i !== 1);
  S.tube(rows, n, 'a', undefined, open);
  S.tube([...rows].reverse().map(([a, b, z, r]) => [a, b, z - 0.006, r * 0.99]), n, 'a', undefined, open);
  return { shape: S, head: [0, 0, 0, 0], walks: 0 };
}

// A flag on a stick, held up beside someone: three bands (a, b, c), a sheet of n by 3 pieces that the shader has waving in the wind.
function flag(level) {
  const S = new Shape(), n = [10, 6, 3][level], [x, y] = [0.1, 0.1], long = 0.95, high = 0.63, top = 2.5;
  S.tube([[0.25, 0.33, 1.08, 0.012], [x, y, top + 0.03, 0.009]], level ? 3 : 5, 'wood', undefined, { ends: [false, true] });
  for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) {
    const at = (u, v) => [[x, y + 0.004 + u * long, top - (v * high) / 3], u], q = [at(i / n, j + 1), at((i + 1) / n, j + 1), at((i + 1) / n, j), at(i / n, j)], paint = 'abc'[j];
    // Both its sides, a hair apart.
    for (const [o, four] of [[0.002, q], [-0.002, [...q].reverse()]]) {
      const p = four.map(([[a, b, c], u]) => [[a + o, b, c], u]), n3 = [Math.sign(o), 0, 0];
      for (const k of [[0, 1, 2], [0, 2, 3]]) S.list.push({ p: k.map(m => p[m][0]), n: n3, of: PAINT[paint] + 32 * JOINT.cloth, ats: k.map(m => [p[m][1], long, top]) });
    }
  }
  return { shape: S, head: [0, 0, 0, 0], walks: 0 };
}

// ---------- cars ----------

// From the front to the back, m. low: rows of the body [y, top, half wide,
// bottom]; cabin: rows [y, roof, half wide at the glass's top], the first
// and the last on the body (where the windscreen and the rear window meet
// it), belt: where the glass begins; glass: from this row on its side is
// painted, and the rear window too where it is a panel van's (panel). axles, wheel: its
// radius. What lies on it without a shape of its own is drawn for each pixel
// (CAR in shaders/actors.js), out of `on`: the front, the middle and the back edge
// of its doors, y; its head lamps and its tail lamps [x, z, half wide, half high] and its grille [half wide, z, half high].
export const CARS = {
  hatch: { low: [[2.03, 0.64, 0.56, 0.26], [2.0, 0.75, 0.7, 0.2], [1.9, 0.82, 0.8, 0.18], [1.62, 0.885, 0.86, 0.17], [1.2, 0.935, 0.88, 0.17], [0.85, 0.965, 0.88, 0.17],
    [0, 0.955, 0.88, 0.17], [-0.95, 0.975, 0.88, 0.17], [-1.55, 0.995, 0.865, 0.19], [-1.88, 0.985, 0.8, 0.25], [-2.0, 0.86, 0.75, 0.28], [-2.03, 0.64, 0.7, 0.3]],
    cabin: [[1.02, 0.945, 0.74], [0.2, 1.4, 0.605], [-0.3, 1.475, 0.605], [-1.2, 1.455, 0.585], [-1.66, 1.4, 0.555], [-1.93, 0.99, 0.67]], belt: 0.95, glass: 3,
    axles: [1.27, -1.26], wheel: 0.315, on: { doors: [0.78, -0.22, -1.02], head: [0.6, 0.715, 0.17, 0.062], tail: [0.63, 0.84, 0.14, 0.085], grille: [0.36, 0.665, 0.035] } },
  estate: { low: [[2.33, 0.64, 0.58, 0.26], [2.3, 0.74, 0.73, 0.2], [2.18, 0.81, 0.83, 0.17], [1.82, 0.87, 0.89, 0.16], [1.4, 0.91, 0.91, 0.16], [1, 0.945, 0.91, 0.16],
    [0, 0.935, 0.91, 0.16], [-1.1, 0.955, 0.91, 0.16], [-1.85, 0.975, 0.895, 0.18], [-2.17, 0.97, 0.83, 0.25], [-2.3, 0.85, 0.78, 0.28], [-2.33, 0.62, 0.73, 0.3]],
    cabin: [[1.18, 0.93, 0.77], [0.3, 1.38, 0.625], [-0.28, 1.465, 0.625], [-1.78, 1.42, 0.595], [-1.98, 1.39, 0.58], [-2.24, 0.965, 0.69]], belt: 0.935,
    glass: 3, axles: [1.42, -1.38], wheel: 0.33, rails: true,
    on: { doors: [0.92, -0.14, -1.06], head: [0.62, 0.705, 0.18, 0.055], tail: [0.62, 0.83, 0.18, 0.065], grille: [0.38, 0.645, 0.06] } },
  suv: { low: [[2.23, 0.72, 0.6, 0.34], [2.2, 0.88, 0.75, 0.27], [2.08, 0.97, 0.86, 0.25], [1.75, 1.025, 0.915, 0.24], [1.35, 1.06, 0.93, 0.24], [0.98, 1.09, 0.93, 0.24],
    [0, 1.075, 0.93, 0.24], [-1.1, 1.095, 0.93, 0.24], [-1.8, 1.11, 0.915, 0.26], [-2.08, 1.1, 0.85, 0.32], [-2.2, 0.95, 0.8, 0.35], [-2.23, 0.72, 0.75, 0.37]],
    cabin: [[1.14, 1.075, 0.78], [0.38, 1.56, 0.645], [-0.18, 1.655, 0.65], [-1.2, 1.64, 0.635], [-1.82, 1.57, 0.605], [-2.12, 1.1, 0.71]], belt: 1.075, glass: 3,
    axles: [1.36, -1.32], wheel: 0.37, sill: true, rails: true,
    on: { doors: [0.86, -0.18, -1.02], head: [0.63, 0.85, 0.17, 0.052], tail: [0.66, 0.96, 0.13, 0.1], grille: [0.4, 0.76, 0.085] } },
  van: { low: [[2.65, 0.76, 0.7, 0.3], [2.62, 0.96, 0.85, 0.26], [2.45, 1.09, 0.95, 0.24], [2.05, 1.17, 0.99, 0.24], [1.6, 1.2, 1, 0.24], [0.6, 1.2, 1, 0.24],
    [-1.2, 1.2, 1, 0.24], [-2.4, 1.2, 1, 0.26], [-2.62, 1.2, 0.97, 0.32], [-2.65, 0.6, 0.94, 0.36]],
    cabin: [[2.02, 1.18, 0.88], [1.2, 2.12, 0.8], [0.95, 2.29, 0.83], [0.4, 2.35, 0.85], [-2.35, 2.33, 0.85], [-2.612, 1.2, 0.93]], belt: 1.19, glass: 2, panel: true,
    axles: [1.68, -1.62], wheel: 0.35, on: { doors: [1.62, 0.52, -0.72], head: [0.74, 0.9, 0.14, 0.09], tail: [0.93, 1.12, 0.06, 0.22], grille: [0.46, 0.83, 0.07] } },
};
// What the shader is told of a car to draw that (uCar), six times four numbers.
export function drawnOn(kind) {
  const f = CARS[kind];
  if (!f) return null;
  const { doors, head, tail, grille } = f.on, first = f.low[0], last = f.low.at(-1), roof = Math.max(...f.cabin.map(r => r[1]));
  return [...doors, f.belt, f.cabin[0][0], first[0], last[0], f.panel ? 1 : 0, ...head, ...tail, ...grille, f.low[5][2], f.wheel, ...f.axles, roof];
}
// The row of `rows` at y, between those round it.
function rowAt(rows, y) {
  const i = Math.min(rows.length - 2, Math.max(0, rows.findIndex(r => r[0] < y) - 1)), [a, b] = [rows[i], rows[i + 1]], t = Math.max(0, Math.min(1, (a[0] - y) / (a[0] - b[0])));
  return a.map((v, k) => (k ? v + (b[k] - v) * t : y));
}
function car(name, level) {
  const f = CARS[name], S = new Shape(), near = !level, far = level > 1, r = f.wheel, W = f.low[5][2], ARCH = r + 0.045;
  // The rows of the body, and round each wheel some more, by which its side goes up over it: how high it is open there (from), or 0.
  const arch = f.axles.flatMap(ya => (far ? [] : near ? [0, 28, 58, 90, 122, 152, 180] : [0, 55, 125, 180]).map(deg => {
    const a = (deg * Math.PI) / 180;
    return [ya + Math.cos(a) * ARCH, r + Math.sin(a) * ARCH];
  }));
  const beside = near ? f.axles.flatMap(ya => [[ya + ARCH + 0.004, 0], [ya - ARCH - 0.004, 0]]) : [];
  const kept = f.low.filter(([y], i) => (far ? [0, 2, 5, f.low.length - 3, f.low.length - 1].includes(i) : (near || (i !== 1 && i !== 6)))
    && (far || !f.axles.some(ya => Math.abs(y - ya) < ARCH + 0.03)));
  const at = [...kept.map(([y]) => [y, 0]), ...arch, ...beside].sort((a, b) => b[0] - a[0]);
  // Round it: its left half, from below to the middle of the top, mirrored.
  const body = ([y, open]) => {
    const [, top, w, z0] = rowAt(f.low, y), high = top - z0;
    if (far) return whole([[0, y, z0], [-w, y, z0 + 0.06], [-w * 0.95, y, top], [0, y, top + 0.02]]);
    const lip = open ? 0.012 : 0, up = z => Math.max(z, open);
    const side = [[0.975, z0 + 0.02], [1, z0 + 0.16], [1.006, z0 + high * 0.55], [0.985, top - high * 0.17], [0.93, top - 0.012]];
    return whole([[0, y, z0], [-w * (open ? 0.72 : 0.9), y, open || z0], ...(near ? side : side.slice(1)).map(([k, z]) => [-w * k - (z < open ? lip : 0), y, up(z)]),
      ...(near ? [[-w * 0.62, y, top + 0.018]] : []), [0, y, top + 0.03]]);
  };
  const rings = at.map(body), N = rings[0].length, dark = near ? 2 : 1;
  S.skin(rings, (i, k) => (far ? 'a' : Math.min(k, N - 1 - k) < dark ? 'black' : near && f.sill && Math.min(k, N - 1 - k) === dark ? 'trim' : 'a'), undefined, ['a', 'a']);
  // The cabin: the glass at its side, the pillar or the edge of the roof over that, the roof (in front and behind
  // the glass of the windows there), bent forward and back in the middle.
  const cab = ([y, z, w], i, all) => {
    const end = !i || i === all.length - 1, b = Math.min(f.belt, z), h = z - b;
    const out = end ? Math.min(W * 0.92, rowAt(f.low, y)[2] * 0.96) : W * 0.945, bow = i < 2 ? 0.1 : i > all.length - 3 ? -0.06 : 0;
    const half = far ? [[0, b - 0.05], [out, b], [w, z - 0.03], [0, z + 0.01]] : [[0, b - 0.06], [out, b - 0.012],
      [end ? out * 0.985 : w + (out - w) * (0.075 / h), end ? z + 0.004 : z - 0.075],
      [end ? out * 0.9 : w * 0.93, end ? z + 0.012 : z - 0.012], ...(near ? [[(end ? out : w) * 0.6, z + (end ? 0.016 : 0.012)]] : []), [0, z + 0.022]];
    return whole(half.map(([x, zz]) => [-x, y + bow * (1 - (x / out) ** 2), zz]));
  };
  const rows = f.cabin, C = far ? 6 : near ? 10 : 8, back = rows.length - 2;
  S.skin(rows.map(cab), (i, k) => {
    const from = Math.min(k, C - 1 - k); // 0 under it, 1 its side, 2 the pillar, or far off the roof
    if (!from) return null;
    if (from === 1) return i < f.glass ? 'glass' : 'a';
    if (from === 2 && !far) return 'a';
    return i === 0 || (i === back && !f.panel) ? 'glass' : 'a';
  }, undefined, [false, false]);
  if (far) {
    for (const y of f.axles) for (const e of SIDES) { const x = e * (W + 0.01), a = [x, y - r * 0.85, 0], b = [x, y + r * 0.85, 0],
      c = [x, y + r, r], d = [x, y + r * 0.6, 2 * r], g = [x, y - r * 0.6, 2 * r], h = [x, y - r, r];
    for (const t of [[a, b, c], [a, c, d], [a, d, g], [a, g, h]]) S.tri(...(e > 0 ? t : [t[0], t[2], t[1]]), 'tyre'); }
  } else {
    const n = near ? 14 : 9;
    for (const y of f.axles) for (const e of SIDES) {
      // Its tyre, and its rim sunk in that; the spokes are CAR's.
      const x = e * (W - 0.012), turn = i => (i / n) * 2 * Math.PI * -e;
      const ring = (dx, k) => Array.from({ length: n }, (_, i) => [x - e * dx, y + Math.cos(turn(i)) * r * k, r + Math.sin(turn(i)) * r * k]);
      S.skin([ring(0.2, 1), ring(0.02, 1), ...(near ? [ring(0, 0.93), ring(0.004, 0.68), ring(0.035, 0.62)] : [])], 'tyre', ['wheel', x, y, r], [false, true]);
    }
    for (const e of SIDES) {
      // The mirrors, on a foot.
      const [my, mz] = [f.on.doors[0] - 0.13, f.belt + 0.09], tall = name === 'van' ? 0.13 : 0.068, mx = W * 0.95 + 0.1;
      S.tube([[e * mx, my + 0.07, mz, 0.06, tall * 0.6], [e * mx, my + 0.035, mz, 0.1, tall], [e * mx, my - 0.05, mz, 0.105, tall]],
        near ? 8 : 5, near ? 'a' : 'trim', undefined, { pow: 3, ends: [true, 'glass'] });
      if (near) S.box([e * (W * 0.92 + 0.02) - 0.05, my - 0.02, f.belt - 0.005], [e * (W * 0.92 + 0.02) + 0.05, my + 0.03, f.belt + 0.05], 'black');
      if (near && f.rails) S.tube([[-0.05, 0], [-0.15, 0.045], [-1.35, 0.045], [-1.45, 0]].map(([y, up]) => {
        const [, z, w] = rowAt(f.cabin, y);
        return [e * w * 0.9, y, z + up, 0.014];
      }), 4, 'trim');
    }
  }
  // Its number plates, each of its country's colour (looks.js).
  const [y0] = f.low[0], [yb] = f.low.at(-1);
  S.box([-0.26, y0 - 0.03, 0.42], [0.26, y0 + 0.012, 0.53], 'b');
  const zb = f.panel ? 0.62 : f.on.tail[1] - 0.19;
  S.box([-0.26, yb - 0.012, zb], [0.26, yb + 0.05, zb + 0.11], 'c');
  return { shape: S, head: [0, 0, 0, 0], walks: 0 };
}

// A box on wheels: rounded at its corners, w and h m, from y0 to y1, z0 up; nose: how much shorter it is at the top in front.
function hull(S, [y1, y0], w, [z0, z1], n, paint, { r = 0.16, nose = 0, tail = 0, ends } = {}) {
  const row = (y, k, t) => {
    const W = w / 2 - (1 - k) * r, lo = z0 + (1 - k) * r * 0.5, hi = z1 - (1 - k) * r;
    const half = [[0, lo], [-W * 0.97, lo], [-W, lo + 0.12], [-W, lo + (hi - lo) * 0.36], [-W, lo + (hi - lo) * 0.78], [-W, hi - r], [-W + r * 0.32, hi - r * 0.3],
      [-W + r, hi], [0, hi + 0.015]].map(([x, z]) => [x, y - t * Math.max(0, (z - z0 - (z1 - z0) * 0.3) / (z1 - z0)), z]);
    return whole(half);
  };
  const inner = Array.from({ length: n + 1 }, (_, i) => y1 - r + ((y0 - y1 + 2 * r) * i) / n);
  S.skin([row(y1, 0, nose), ...(n > 2 ? [row(y1 - r * 0.3, 0.7, nose)] : []), ...inner.map((y, i) => row(y, 1, i ? 0 : nose)),
    ...(n > 2 ? [row(y0 + r * 0.3, 0.7, -tail)] : []), row(y0, 0, -tail)], paint, undefined, ends);
}
function bus(level) {
  const S = new Shape(), n = [10, 6, 3][level], N = 16, front = 2;
  hull(S, [5.8, -5.8], 2.5, [0.32, 3.05], n, (i, k) => {
    const side = Math.min(k, N - 1 - k); // 0 below .. 7 the middle of the roof
    return side === 0 ? 'trim' : side === 3 && i >= front && i < front + n ? 'glass' : side === 2 && i >= front && i < front + n ? 'b' : 'a';
  }, { r: 0.2, nose: 0.18, ends: ['a', 'a'] });
  // The windscreen: over the whole front, and a dark bumper.
  S.sheet([-1.06, 5.812, 1.12], [1.06, 5.812, 1.12], [1.02, 5.712, 2.62], [-1.02, 5.712, 2.62], 'glass');
  S.box([-1.1, 5.7, 0.34], [1.1, 5.83, 0.56], 'trim');
  if (level < 2) {
    S.box([-0.8, 5.55, 2.68], [0.8, 5.72, 2.92], 'black');
    // Pillars over the windows' band.
    for (const e of SIDES) for (let y = -4.9; y < 5; y += 1.4) S.box([e * 1.25 - 0.006, y - 0.045, 1.3], [e * 1.25 + 0.006, y + 0.045, 2.47], 'black');
  }
  for (const e of SIDES) {
    for (const y of [3.3, -2.9]) { S.wheel(e * 1.13, y, 0.48, 0.28, [14, 9, 6][level]); S.mouth(e * 1.254, y, 0.48, [10, 6, 4][level], 0.09); }
    S.box([e * 0.92 - 0.16, 5.7, 0.66], [e * 0.92 + 0.16, 5.825, 0.82], 'lamp');
    S.box([e * 1.05 - 0.1, -5.83, 0.9], [e * 1.05 + 0.1, -5.7, 1.3], 'tail');
    if (level < 2) { S.box([e * 1.42 - 0.09, 5.6, 1.9], [e * 1.42 + 0.09, 5.7, 2.35], 'black'); S.box([e * 1.32 - 0.12, 5.62, 2.36],
      [e * 1.32 + 0.12, 5.66, 2.4], 'black'); }
  }
  if (level < 2) S.sheet([-0.95, -5.815, 1.6], [0.95, -5.815, 1.6], [0.95, -5.815, 2.6], [-0.95, -5.815, 2.6], 'glass');
  return { shape: S, head: [0, 0, 0, 0], walks: 0 };
}
// A camper: a house of 2.9 m behind and over a van's cab.
function camper(level) {
  const S = new Shape(), n = [4, 3, 2][level], N = 16;
  hull(S, [1.45, -3.1], 2.2, [0.42, 2.88], n, (i, k) => (k === 0 || k === N - 1 ? 'trim' : 'a'), { r: 0.12, ends: ['a', 'a'] });
  // The bed over the cab.
  hull(S, [2.35, 1.2], 2.14, [2.02, 2.8], level < 2 ? 3 : 2, 'a', { r: 0.14, nose: 0.35 });
  const cab = [[3.1, 0.66, 0.72, 0.34], [3.03, 0.9, 0.88, 0.28], [2.8, 1.06, 0.96, 0.26], [2.42, 1.18, 0.98, 0.26], [1.4, 1.22, 0.98, 0.26]];
  S.skin(cab.map(([y, t, w, z]) => whole([[0, y, z], [-w * 0.95, y, z], [-w, y, z + Math.min(0.3, (t - z) / 2)], [-w * 0.98, y, t - 0.08], [-w * 0.88, y, t],
    [0, y, t + 0.02]])),
    (i, k) => (k === 0 || k === 9 ? 'trim' : 'a'));
  S.skin([[2.5, 1.17], [1.86, 2.06], [1.35, 2.08]].map(([y, z]) => whole([[0, y, 1.1], [-0.9, y, 1.16], [-(z > 1.5 ? 0.8 : 0.88), y, z], [0, y, z + 0.01]])),
    (i, k) => (k === 0 || k === 5 ? 'trim' : (k === 1 || k === 4) || !i ? 'glass' : 'a'));
  for (const e of SIDES) {
    for (const [y, x] of [[2.12, 0.98], [-1.75, 1.1]]) { S.wheel(e * (x - 0.09), y, 0.34, 0.22, [14, 9, 6][level]); S.mouth(e * (x + 0.004),
      y, 0.34, [10, 6, 4][level]); }
    S.egg([e * 0.72, 2.95, 0.84], [0.16, 0.12, 0.09], level ? 5 : 8, level ? 3 : 5, 'lamp');
    S.box([e * 0.98 - 0.06, -3.13, 0.75], [e * 0.98 + 0.06, -3, 1.2], 'tail');
    if (level < 2) {
      // Its windows, a stripe, and the mirrors.
      for (const [y, w, z, h] of [[-0.2, 1, 1.55, 0.55], [-2.1, 0.8, 1.7, 0.42]]) S.box([e * 1.1 - 0.012, y - w / 2, z], [e * 1.1 + 0.012, y + w / 2, z + h], 'glass');
      S.box([e * 1.1 - 0.006, -3, 1.05], [e * 1.1 + 0.006, 1.4, 1.17], 'b');
      S.box([e * 1.16 - 0.08, 2.2, 1.3], [e * 1.16 + 0.08, 2.3, 1.62], 'trim');
    }
  }
  if (level < 2) { S.box([-0.55, -3.125, 1.6], [0.55, -3.08, 2.1], 'glass'); S.box([-0.8, -1.6, 2.86], [0.5, -0.4, 2.95], 'pale'); }
  return { shape: S, head: [0, 0, 0, 0], walks: 0 };
}
function tractor(level) {
  const S = new Shape(), n = [18, 11, 7][level], few = [8, 6, 4][level];
  S.tube([[0, 0.4, 1.16, 0.38, 0.38], [0, 1.2, 1.13, 0.36, 0.36], [0, 1.9, 1.09, 0.32, 0.31], [0, 1.99, 1.08, 0.25, 0.24]], few + 4,
    i => (i > 1 && level < 2 ? 'black' : 'a'), undefined, { pow: 5 });
  S.box([-0.26, 0.2, 0.5], [0.26, 1.95, 0.9], 'trim');
  S.box([-0.4, -1.3, 0.55], [0.4, 0.4, 1.05], 'trim');
  // The cab: glass between four posts, its roof over them.
  const cab = (y, w, z) => [[-w, y, z], [w, y, z]], [f0, b0, f1, b1] = [cab(0.42, 0.62, 1.15), cab(-1.05, 0.72, 1.15), cab(0.25, 0.66, 2.55), cab(-1.0, 0.68, 2.55)];
  S.skin([[b0[0], b0[1], f0[1], f0[0]], [b1[0], b1[1], f1[1], f1[0]]], 'glass');
  S.tube([[0, -0.38, 2.52, 0.8, 0.84], [0, -0.38, 2.64, 0.84, 0.88], [0, -0.38, 2.74, 0.7, 0.72]], few + 4, 'a', undefined, { pow: 6 });
  if (level < 2) for (const [p, q] of [[b0[0], b1[0]], [b0[1], b1[1]], [f0[0], f1[0]], [f0[1], f1[1]]]) S.tube([[...p, 0.04], [...q, 0.035]], 4, 'black');
  for (const e of SIDES) {
    S.wheel(e * 0.86, -0.72, 0.85, 0.5, n, { rim: 'b', hub: 0.56 });
    S.wheel(e * 0.74, 1.35, 0.55, 0.36, n, { rim: 'b', hub: 0.52 });
    // The mudguards, over the hind wheels.
    const m = level < 2 ? 6 : 3, arc = k => Array.from({ length: m + 1 }, (_, i) => { const a = 0.35 + (i / m) * 2.3;
      return [k, -0.72 + Math.cos(a) * 0.95, 0.85 + Math.sin(a) * 0.95]; }), [p, q] = [arc(e * 0.6), arc(e * 1.12)];
    for (let i = 0; i < m; i++) S.sheet(p[i], q[i], q[i + 1], p[i + 1], 'a');
    if (level < 2) S.egg([e * 0.15, 1.98, 1.14], [0.07, 0.05, 0.06], 6, 4, 'lamp');
  }
  if (level < 2) S.tube([[0.26, 0.9, 1.4, 0.035], [0.26, 0.9, 2.15, 0.035]], 6, 'black');
  return { shape: S, head: [0, 0, 0, 0], walks: 0 };
}

// A motorbike and who rides it, in leather (b) and a helmet (c).
function moto(level) {
  const S = new Shape(), n = [16, 10, 6][level], few = [7, 5, 3][level], tube = (rows, paint, more) => S.tube(rows, few, paint, undefined, more);
  for (const [y, w] of [[0.74, 0.06], [-0.72, 0.09]]) for (const e of SIDES) S.wheel((e * w) / 2, y, 0.32, w, n);
  // The frame and the engine, the tank and the seat, the fork and its lamp.
  tube([[0, -0.5, 0.42, 0.1, 0.1], [0, -0.15, 0.42, 0.16, 0.16], [0, 0.3, 0.46, 0.14, 0.18], [0, 0.45, 0.55, 0.06, 0.08]], 'trim');
  tube([[0, 0.5, 0.86, 0.06, 0.08], [0, 0.32, 0.88, 0.16, 0.13], [0, 0.02, 0.82, 0.15, 0.11], [0, -0.3, 0.78, 0.14, 0.07], [0, -0.72, 0.86, 0.12, 0.05],
    [0, -0.95, 0.92, 0.05, 0.03]], 'a');
  for (const e of SIDES) {
    if (level < 2) S.tube([[e * 0.1, 0.74, 0.34, 0.025], [e * 0.1, 0.52, 0.98, 0.025]], 4, 'steel');
    tube([[e * 0.13, 0.1, 0.36, 0.05], [e * 0.17, -0.35, 0.36, 0.055], [e * 0.18, -0.85, 0.46, 0.05]], 'steel');
    // The rider's legs, and the arms to the bars.
    tube([[e * 0.12, -0.28, 0.9, 0.09, 0.1], [e * 0.22, 0.16, 0.78, 0.07], [e * 0.2, -0.02, 0.4, 0.055], [e * 0.2, 0.1, 0.32, 0.045, 0.04]], 'b');
    tube([[e * 0.17, -0.02, 1.32, 0.07], [e * 0.29, 0.2, 1.1, 0.055], [e * 0.33, 0.45, 1.06, 0.045]], 'b');
    if (level < 2) S.box([e * 0.38 - 0.05, 0.42, 1.12], [e * 0.38 + 0.05, 0.45, 1.2], 'trim');
  }
  tube([[-0.38, 0.48, 1.04, 0.018], [0.38, 0.48, 1.04, 0.018]], 'trim', { wide: [0, 1, 0] });
  S.egg([0, 0.62, 0.92], [0.12, 0.1, 0.12], few + 2, [6, 4, 3][level], 'lamp');
  S.box([-0.08, -0.98, 0.84], [0.08, -0.94, 0.9], 'tail');
  S.tube([[0, -0.3, 0.84, 0.15, 0.13], [0, -0.26, 1.02, 0.16, 0.13], [0, -0.12, 1.25, 0.2, 0.13], [0, -0.03, 1.36, 0.13, 0.09]], few + 2, 'b', undefined, { pow: 2.3 });
  S.egg([0, 0.04, 1.36], [0.125, 0.15, 0.135], few + 3, [7, 5, 3][level], 'c');
  if (level < 2) S.egg([0, 0.09, 1.37], [0.1, 0.112, 0.05], few + 3, 4, 'glass');
  return { shape: S, head: [0, 0, 0, 0], walks: 0 };
}

// ---------- at the finish ----------

// A barrier of 2.4 m, along the road: a frame of tube, bars, and a board of the race's colour.
function barrier(level) {
  const S = new Shape(), L = 1.17, r = 0.02, n = level ? 3 : 6, pipe = (a, b, q = r) => S.tube([[...a, q], [...b, q]], n, 'steel', undefined,
    { wide: Math.abs(a[0] - b[0]) > 0.3 ? [0, 0, 1] : [1, 0, 0], ends: [false, false] });
  for (const y of [-L, L]) { pipe([0, y, 0], [0, y, 1.08]); pipe([-0.3, y * 0.8, 0.02], [0.3, y * 0.8, 0.02]); }
  for (const z of [0.2, 1.08]) pipe([0, -L, z], [0, L, z]);
  if (level < 1) for (let y = -L + 0.13; y < L; y += 0.13) pipe([0, y, 0.2], [0, y, 1.08], 0.007);
  S.sheet([0.03, -L * 0.96, 0.28], [0.03, L * 0.96, 0.28], [0.03, L * 0.96, 0.98], [0.03, -L * 0.96, 0.98], 'a');
  if (level < 2) S.sheet([0.034, -L * 0.96, 0.28], [0.034, L * 0.96, 0.28], [0.034, L * 0.96, 0.4], [0.034, -L * 0.96, 0.4], 'b');
  return { shape: S, head: [0, 0, 0, 0], walks: 0 };
}
// The arch over the finish, blown up: two legs and a beam, spread by the joint `span` to the width asked.
export const ARCH = { r: 0.42, beam: 4.75 }; // half as thick as it is; how high its middle is over the road
function arch(level) {
  const S = new Shape(), n = [14, 10, 6][level], { r, beam } = ARCH;
  for (const e of SIDES) {
    const J = ['span', e, 0, 0], x = e * r, bend = level < 2 ? 6 : 3, rows = [[x, 0, 0, r * 1.12], [x, 0, 0.12, r * 1.16], [x, 0, 0.5, r], [x, 0, beam - 1.1, r]];
    for (let i = 1; i <= bend; i++) { const a = ((i / bend) * Math.PI) / 2; rows.push([x - e * 1.1 * (1 - Math.cos(a)), 0, beam - 1.1 + 1.1 * Math.sin(a), r]); }
    S.tube(rows, n, i => (i < 1 ? 'b' : i === 2 ? 'a' : 'a'), J, { wide: [0, 1, 0], ends: [false, false] });
  }
  // The beam, as long as the two ends are apart.
  const row = (e, t) => Array.from({ length: n }, (_, k) => { const a = ((k + 0.5) / n) * 2 * Math.PI * -1; return [e * (r - 1.1),
    Math.cos(a) * r, beam + Math.sin(a) * r + t]; });
  const [A, B] = [row(-1, 0), row(1, 0)];
  for (let k = 0; k < n; k++) {
    const l = (k + 1) % n, L = ['span', -1, 0, 0], R = ['span', 1, 0, 0], c = PAINT.a;
    for (const t of [[[A[k], L], [A[l], L], [B[l], R]], [[A[k], L], [B[l], R], [B[k], R]]]) {
      const p = t.map(([q]) => q), m = cross(sub([p[1][0] + (t[1][1][1] - t[0][1][1]) * 5, p[1][1], p[1][2]], p[0]),
        sub([p[2][0] + (t[2][1][1] - t[0][1][1]) * 5, p[2][1], p[2][2]], p[0]));
      S.list.push({ p, n: m, of: c + 32 * JOINT.span, ats: t.map(([, j]) => j.slice(1)) });
    }
  }
  return { shape: S, head: [0, 0, 0, 0], walks: 0 };
}

// ---------- all of them ----------

const KINDS = {
  ...Object.fromEntries(Object.keys(FOUR).map(k => [k, l => four(k, l)])), brown: l => four('cow', l), kangaroo, monkey, marmot,
  ...Object.fromEntries(Object.keys(FOWL).map(k => [k, l => fowl(k, l)])), ...Object.fromEntries(Object.keys(FLYING).map(k => [`fly ${k}`, l => flying(k, l)])),
  ...Object.fromEntries(FOLK.map(k => [k, person(k)])), umbrella, flag, ...Object.fromEntries(Object.keys(CARS).map(k => [k, l => car(k, l)])), bus, camper,
    tractor, moto, barrier, arch,
};
export const SHAPES = Object.keys(KINDS);

// The model of a kind at a level: {data: CORNER numbers a corner, three to a
// triangle; tris; head: [y, z of the point its head turns about, rad down
// to the grass, how much longer the neck then is], of someone [x, z of the shoulder, x, z of the elbow]; walks: m it goes at a
// time; belly: how high that is, m; tall, long, wide: m, the last two half of it}.
export function modelOf(kind, level) {
  const { shape, head, walks, belly = 0 } = KINDS[kind](level), data = shape.done();
  let [tall, long, wide] = [0, 0, 0];
  for (let i = 0; i < data.length; i += CORNER) { wide = Math.max(wide, Math.abs(data[i])); long = Math.max(long, Math.abs(data[i + 1])); tall = Math.max(tall,
    data[i + 2]); }
  return { data, tris: data.length / CORNER / 3, head, walks, belly, tall, long, wide };
}
