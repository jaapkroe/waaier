// The trees and the plants of the 3D world (forest.js draws them): a model of
// each kind, 1 m tall, that every one of that kind is drawn with. A tree is
// wood, round limbs that taper and fork, and leaves: cards, each with the
// picture of a spray of them (SHEETS), in bunches at the ends of its boughs,
// all over them and darker within. Each card and each bough has a rank, 0 to 1:
// further off those of a high rank are not there, and the others so much
// larger (shaders/trees.js's thinned), so a tree gains its leaves one by one as
// one comes nearer. A plant is cards that stand on their foot. Each the same every time.
import { CROP, KIND, SHEETS, THIN, TREES } from '../engine/seen.js';

export const CORNER = 20; // numbers to a corner (TREE_VS)
// How a card stands: as it is; turned to who looks, whichever way up, or upright, as leaves on strands hang; or as the bough it is of
// goes, and round that turned to who looks.
export const FIXED = 0, ROUND = 1, HANGS = 2, ALONG = 3;
export const LAYERS = SHEETS.length, LAYER = Object.fromEntries(SHEETS.map((s, i) => [s.name, i]));
// The barks, each a picture and the colour it has: a corner's `what` is its number + 1; below 1 it is a leaf's (Grower's one).
const BARKS = [['bark', [112, 101, 87]], ['bark', [134, 128, 119]], ['birch-bark', [205, 201, 188]], ['pine-bark', [118, 103, 90]], ['bark', [172, 160, 141]],
  ['pine-bark', [124, 96, 78]], ['bark', [128, 117, 102]], ['smooth-bark', [138, 134, 124]], ['smooth-bark', [112, 100, 84]]];
const [OAK, GREY, BIRCH, PINE, PALE, RED, PALM, SMOOTH, BROWN] = BARKS.keys();
const vec = c => c.map(v => (v / 255).toFixed(4)).join();
// The plain colours of SHEETS, as SHEET[layer], the barks, as WOOD[number], and of each kind of tree the layer of its leaves.
export const SHEET = `const vec3 SHEET[${SHEETS.length}] = vec3[](${SHEETS.map(x => `vec3(${vec(x.plain)})`)});
const vec4 WOOD[${BARKS.length}] = vec4[](${BARKS.map(([s, c]) => `vec4(${vec(c)}, ${LAYER[s]}.0)`)});`;

// Pseudo-random, 0..1, the same each time.
const dice = seed => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const unit = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const GOLDEN = 2.39996;
export const COMING = 0.2; // a card is this part of the way from none to all of them coming, from nothing to its size

// What a model is made with. plain: its trunk as one sees it from further off. leaf: the layer of its
// leaves. full: how many cards for the usual (the high detail has more).
// bare: its cards are twigs, one sees through it to all its boughs.
class Grower {
  // fine: how often its leaves' picture lies on a card, each way: a tall tree's card is some 3 m wide, and a leaf on it no larger than a hand.
  constructor(seed, plain, leaf, full = 1, bare = false, fine = 1) {
    Object.assign(this, { out: [], rnd: dice(seed), plain, leaf, full, bare, fine: bare ? 1 : fine, cards: 0, stands: FIXED });
  }
  span(a, b) { return a + (b - a) * this.rnd(); }
  // The rank of the next card or bough, 0 to 1, spread evenly: the same of all its corners.
  one() { return (++this.cards * 0.7549) % 1; }

  // A limb along points, r[i] thick at each, dark at its foot and in the shade of the leaves; how it bends in the wind grows with its height.
  // root: of each point how far its foot goes out there into roots, 0 to 1.
  // rank: 0: it is always there; a bough within the leaves goes before they do.
  limb(pts, r, bark, sides = 7, root = [], rank = (this.bare ? 0 : 0.4) + (this.bare ? 1 : 0.6) * this.one()) {
    this.wood ??= bark;
    const rings = pts.map((p, i) => {
      const d = unit([0, 1, 2].map(k => pts[Math.min(i + 1, pts.length - 1)][k] - pts[Math.max(i - 1, 0)][k]));
      const u = unit(Math.abs(d[2]) > 0.95 ? cross([0, 1, 0], d) : cross([0, 0, 1], d)), v = cross(d, u);
      const long = i ? Math.hypot(...p.map((c, k) => c - pts[i - 1][k])) : 0;
      return { p, u, v, r: r[i], long, root: root[i] || 0 };
    });
    let along = 0;
    const at = (g, a, l) => {
      const n = [0, 1, 2].map(k => g.u[k] * Math.cos(a) + g.v[k] * Math.sin(a)), out = g.r * (1 + g.root * (0.35 + 0.65 * Math.cos(4 * a + 1)));
      const q = g.p.map((c, k) => c + n[k] * out);
      const light = (0.62 + 0.38 * smooth(0, 0.12, q[2])) * (this.bare ? 1 : 1 - 0.38 * smooth(0.3, 0.6, q[2]));
      return [...q, bark + 1, ...n, light, 0, l, 0, 0.1 * q[2] * q[2], ...g.p, FIXED, 0, 0, 0, rank];
    };
    // Its bark as often round it as it is thick.
    const round = Math.max(1, Math.round(r[0] * 2 * Math.PI * 16));
    for (let i = 0; i + 1 < rings.length; i++) {
      const [A, B] = [rings[i], rings[i + 1]], next = along + B.long;
      for (let k = 0; k < sides; k++) {
        const a = (k / sides) * 2 * Math.PI, b = ((k + 1) / sides) * 2 * Math.PI;
        const q = [at(A, a, along), at(A, b, along), at(B, b, next), at(B, a, next)];
        [k, k + 1, k + 1, k].forEach((c, j) => { q[j][8] = (c / sides) * round; });
        for (const j of [0, 1, 2, 0, 2, 3]) this.out.push(...q[j]);
      }
      along = next;
    }
  }

  // A trunk: a limb that widens at its foot, and there parts into four roots. Its boughs begin on it (stem).
  trunk(pts, r, bark) {
    this.stem = { pts, r };
    if (this.plain) { this.limb(pts, r, bark, 5, [], 0); return; }
    const [a, b] = pts, at = z => { const t = (z - a[2]) / (b[2] - a[2]); return [a.map((v, k) => v + (b[k] - v) * t), r[0] + (r[1] - r[0]) * t]; };
    const feet = [[a[2], 1], [0.004, 0.62], [0.016, 0.24], [0.04, 0]].filter(([z]) => z < b[2] * 0.7).map(([z, root]) => [...at(z), root]);
    this.limb([...feet.map(f => f[0]), ...pts.slice(1)], [...feet.map(f => f[1]), ...r.slice(1)], bark, 12, feet.map(f => f[2]), 0);
  }

  // The middle of the trunk at height z, and how thick it is there.
  stemAt(z) {
    const { pts, r } = this.stem, i = Math.max(1, pts.findIndex((p, k) => k && (p[2] >= z || k === pts.length - 1))), a = pts[i - 1], b = pts[i];
    const t = Math.min(1, Math.max(0, (z - a[2]) / (b[2] - a[2])));
    return [a.map((v, k) => v + (b[k] - v) * t), r[i - 1] + (r[i] - r[i - 1]) * t];
  }

  // A card of leaves: its middle, the way its spot of the crown faces, which way the card does and along it is up, half its width and
  // height. part: from where to where, down its picture, it shows of that; foot: how light its foot is, of its tip; one: its rank.
  card(at, out, flat, up, w, h, tone, { sway = 0.25 + at[2] * at[2], part = [0.004, this.fine - 0.004], foot = 1, one = this.one() } = {}) {
    const k = dot(up, flat), v = unit(up.map((c, i) => c - flat[i] * k)), u = cross(v, flat), big = Math.max(w, h), q = [];
    for (const [s, t] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const o = [0, 1, 2].map(i => u[i] * s * w + v[i] * t * h);
      const x = s > 0 ? this.fine - 0.004 : 0.004, y = part[t > 0 ? 0 : 1]; // where on the picture
      q.push([...at.map((c, i) => c + o[i]), one, ...unit(this.stands === FIXED ? out.map((c, i) => c + (o[i] / big) * 0.5) : out),
        tone * (t > 0 ? 1 : foot), x, y, this.leaf + this.fine / 10, sway,
        ...at, this.stands, ...v.map(c => c * t * h), s * w]);
    }
    for (const j of [0, 1, 2, 0, 2, 3]) this.out.push(...q[j]);
  }

  // Leaves over lumps [x, y, z, r, rz]: `many` cards, `size` half as wide, on
  // each, but not deep in another; and some dark ones within, so that one does
  // not look through it. up: how much its cards stand; flat: how wild they lie.
  crown(lumps, many, size, { up = 1, wild = 1.25, inside = 0.2, dark = 0.45, middle = null } = {}) {
    const { bare } = this;
    this.stands = [LAYER.birch, LAYER.willow].includes(this.leaf) ? HANGS : ROUND;
    if (bare) {
      [many, inside, dark] = [many * 0.72, 0, 0.75];
      // The boughs that carry the twigs: from each lump's middle out to its skin.
      lumps.forEach(([x, y, z, r, rz], j) => {
        for (let i = 0; i < 3; i++) {
          const a = i * GOLDEN + j, h = this.span(-0.2, 0.9), q = Math.sqrt(1 - h * h) * 0.9, w = Math.min(0.0065, r * 0.03);
          this.limb([[x, y, z - rz * 0.3], [x + Math.cos(a) * r * q, y + Math.sin(a) * r * q, z + h * rz * 0.9]], [w, w * 0.3], this.wood, 3);
        }
      });
    }
    const n = Math.max(3, Math.round(many * this.full)), big = size * (this.full > 1 ? 0.88 : 1);
    const lo = [0, 1, 2].map(k => Math.min(...lumps.map(l => l[k] - l[k > 1 ? 4 : 3]))), hi = [0, 1, 2].map(k => Math.max(...lumps.map(l => l[k] + l[k > 1 ? 4 : 3])));
    const C = middle || lo.map((v, k) => (v + hi[k]) / 2), R = lo.map((v, k) => Math.max(0.02, (hi[k] - v) / 2));
    const toneAt = (p, o) => (dark + (1 - dark) * smooth(0.3, 0.95, Math.hypot(...p.map((c, k) => (c - C[k]) / R[k])))) * (0.7 + 0.36 * smooth(-0.9, 0.8, o[2]));
    lumps.forEach((l, j) => {
      const S = [l[3], l[3], l[4]];
      for (let i = 0; i < n; i++) {
        const z = 1 - (2 * (i + 0.5)) / n, a = i * GOLDEN + j * 1.7, r = Math.sqrt(1 - z * z), o = [Math.cos(a) * r, Math.sin(a) * r, z], k = this.span(0.72, 1);
        const at = o.map((c, m) => l[m] + c * S[m] * k), w = big * this.span(0.82, 1.2);
        if (lumps.some((q, m) => m !== j && Math.hypot((at[0] - q[0]) / q[3], (at[1] - q[1]) / q[3], (at[2] - q[2]) / q[4]) < 0.6)) continue;
        const out = unit([0, 1, 2].map(m => 0.45 * ((at[m] - C[m]) / R[m]) + 0.9 * o[m]));
        const flat = unit(o.map(c => c + (this.rnd() - 0.5) * wild));
        this.card(at, out, flat, [(this.rnd() - 0.5) * 1.2, (this.rnd() - 0.5) * 1.2, up], w, w, toneAt(at, o) * this.span(0.88, 1.12));
      }
    });
    const deep = Math.round(lumps.length * n * inside);
    for (let i = 0; i < deep; i++) {
      // As large as their lump leaves room for: one that came out of it would be a black spot in the light.
      const l = lumps[i % lumps.length], a = i * GOLDEN, k = this.span(0, 0.45), w = Math.min(big * 1.35, l[3] * 0.85, l[4]);
      const at = [l[0] + (C[0] - l[0]) * 0.35 + Math.cos(a) * l[3] * k, l[1] + (C[1] - l[1]) * 0.35 + Math.sin(a) * l[3] * k,
        l[2] + Math.min((this.rnd() - 0.5) * l[4], l[4] * 0.75 - w)];
      const o = unit(at.map((c, m) => (c - C[m]) / R[m] + 1e-3));
      this.card(at, o, unit([Math.cos(a * 1.3), Math.sin(a * 1.3), (this.rnd() - 0.5) * 0.8]), [0, 0, 1], w, w, dark * 0.8);
    }
    this.stands = FIXED;
  }

  // A card that stands on its foot at (x, y), along `way`, half as wide as `half`, dark at its foot; lean: how far its top is from over its foot.
  // Half of a field's are there at any distance: seen from above it has no bare ground.
  stand([x, y], way, half, tall, dark, lean = [0, 0]) {
    const one = this.one() * 0.45, q = [];
    for (const [s, t] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) {
      const to = [x, y].map((v, i) => v + way[i] * s * half + lean[i] * t);
      q.push([...to, t * tall - 0.03, one, ...unit([way[0] * s * 0.4 - way[1] * 0.3, way[1] * s * 0.4 + way[0] * 0.3, 1]),
        dark + (1 - dark) * t,
        s > 0 ? 0.996 : 0.004, 0.996 - 0.992 * t, this.leaf, t * 0.8, x, y, -0.03, FIXED, 0, 0, 0, 0]);
    }
    for (const j of [0, 1, 2, 0, 2, 3]) this.out.push(...q[j]);
  }

  // Lumps spread over an egg round (0, 0, z): `many`, r out of it and rz up, each `s` of it large; and boughs from the trunk to some.
  // loose: how unlike they are, in size and in how far out they stand, 0 to 1.
  egg(many, z, r, rz, s, from, bark, thick, boughs = many, loose = 0.4) {
    const lumps = [];
    for (let i = 0; i < many; i++) {
      const h = many > 1 ? 1 - (1.86 * i) / (many - 1) : 0, a = i * GOLDEN + this.rnd() * 0.5, q = Math.sqrt(Math.max(0, 1 - h * h * 0.92));
      const k = this.span(1 - 0.3 * loose, 1 + 0.2 * loose), big = this.span(1 - 0.4 * loose, 1 + 0.3 * loose);
      lumps.push([Math.cos(a) * r * (1 - s) * q * k, Math.sin(a) * r * (1 - s) * q * k, z + h * rz * (1 - s) * k, r * s * big, rz * s * big * 1.08]);
    }
    this.boughs(this.bare ? lumps : lumps.slice(many - boughs), from, bark, thick);
    return lumps;
  }

  // From the trunk to these lumps, the lower ones from lower on it, between from[0] and from[1]: out, then up in a curve, never as thick as
  // the trunk is there, with two side boughs each.
  boughs(lumps, from, bark, thick) {
    const { bare } = this, zs = lumps.map(l => l[2]), lo = Math.min(...zs), high = Math.max(...zs) - lo || 1;
    for (const [i, l] of lumps.entries()) {
      const z0 = from[0] + (from[1] - from[0]) * Math.min(1, Math.max(0, (l[2] - lo) / high + this.span(-0.12, 0.12))), [a, most] = this.stemAt(z0);
      const w = Math.min(thick, most * 0.8), side = this.span(-0.12, 0.12), dx = l[0] - a[0], dy = l[1] - a[1];
      const c = [a[0] + dx * 0.62 - dy * side, a[1] + dy * 0.62 + dx * side, z0 + (l[2] - z0) * 0.32];
      const at = t => a.map((v, k) => (1 - t) ** 2 * v + 2 * t * (1 - t) * c[k] + t * t * l[k]);
      this.limb([0, 0.28, 0.62, 1].map(at), [w, w * 0.78, w * 0.5, w * 0.16], bark, 4);
      for (const [t, e] of bare ? [[0.6, i % 2 ? 1 : -1]] : [[0.45, 1], [0.7, -1]]) {
        const p = at(t), turn = e * (0.75 + 0.3 * ((i * 0.618) % 1)), s = Math.sin(turn), k = Math.cos(turn), long = l[3] * 0.8;
        const n = Math.hypot(dx, dy) || 1, q = [p[0] + ((dx * k - dy * s) / n) * long, p[1] + ((dx * s + dy * k) / n) * long, p[2] + long * this.span(0.35, 0.9)];
        this.limb([p, q], [w * 0.42, w * 0.1], bark, 3);
      }
    }
  }

  // Boughs in rows round a trunk, from z0 to z1, as a fir's: reach(t) how far out at t of the way up, droop how they hang. each
  // a card along it; and dark ones round the trunk. The most of them are there far off too: it has few, and is seen through without.
  tiers(z0, z1, rows, reach, { droop = 0.42, wide = 0.42, gap = 50, dark = 0.5, tone = 1 } = {}) {
    const { bare } = this, m = Math.max(4, Math.round(rows * Math.sqrt(this.full)));
    this.stands = ALONG;
    for (let row = 0; row < m; row++) {
      const t = (row + 0.2) / m, z = z0 + (z1 - z0) * t ** 0.92, r = reach(t), n = Math.max(4, Math.round(r * gap * Math.sqrt(this.full)));
      for (let i = 0; i < n; i++) {
        const a = ((i + row * 0.5 + this.rnd() * 0.45) / n) * 2 * Math.PI, l = r * this.span(0.82, 1.14), o = [Math.cos(a), Math.sin(a), 0], side = [-o[1], o[0], 0];
        const along = unit([o[0], o[1], -droop * this.span(0.6, 1.25)]), flat = unit(cross(side, along).map((c, j) => c + side[j] * (this.rnd() - 0.5) * 1.5));
        const at = [o[0] * l * 0.54, o[1] * l * 0.54, z - droop * l * 0.4];
        this.card(at, unit([o[0], o[1], 0.5]), flat, along,
          l * Math.max(wide, 0.55 * t), l * 0.52, tone * this.span(0.88, 1.12) * (0.92 + 0.14 * t), { foot: 0.6, one: this.one() * 0.6 });
      }
    }
    // Its tip: a leader that stands.
    this.card([0, 0, z1 - 0.03], [0, 0, 1], [1, 0, 0], [0, 0, 1], 0.014, 0.055, tone, { one: 0 });
    // Within, round the trunk: dark, and never quite dark.
    const inner = bare ? 0 : 7;
    for (let i = 0; i < inner; i++) {
      const t = (i + 0.3) / inner, z = z0 + (z1 - z0) * t * 0.88, h = ((z1 - z0) / inner) * 0.8, a = i * GOLDEN;
      for (const b of [a, a + Math.PI / 2]) {
        const o = [Math.cos(b), Math.sin(b), 0];
        this.card([0, 0, Math.min(z + h * 0.55, z1 - h * 1.3)], unit([o[0], o[1], 0.4]), o, [0, 0, 1], reach(t) * 0.72, h, tone * dark,
          { sway: 0.1 + z * z, one: this.one() * 0.6 });
      }
    }
    this.stands = FIXED;
  }

  // A column of leaves that all stand, as a cypress's: r(t) thick at t of the way from z0 to z1. plumes: how deep the folds are between
  // the shoots that go up it, as a poplar has, dark within, 0 to 1.
  column(z0, z1, rows, r, round, size, plumes = 0) {
    const m = Math.round(rows * Math.sqrt(this.full)), big = size;
    this.stands = ALONG;
    for (let i = 0; i < m; i++) {
      const t = (i + 0.5) / m, z = z0 + (z1 - z0) * t, n = Math.max(3, Math.round((round * (0.45 + r(t) / r(0.4) / 1.8) * (this.bare ? 0.6 : 1))));
      for (let k = 0; k < n; k++) {
        const a = ((k + this.rnd() * 0.5) / n) * 2 * Math.PI + i * GOLDEN,
          fold = plumes * (1 - t ** 3) * (0.5 + 0.5 * Math.cos(5 * a + 7 * t)),
          o = [Math.cos(a), Math.sin(a), 0], q = r(t) * this.span(0.58, 0.97) * (1 - fold);
        const flat = unit([o[0] + (this.rnd() - 0.5) * 0.9, o[1] + (this.rnd() - 0.5) * 0.9, 0.12]);
        // Not all of a row as high as each other, or one sees rings.
        // Leaves hang from a poplar's shoots: its cards the other way up.
        this.card([o[0] * q, o[1] * q, z + (this.rnd() - 0.5) * ((z1 - z0) / m)], unit([o[0], o[1], 0.35 + 0.8 * t * t]), flat,
          plumes ? [-o[0] * 0.2, -o[1] * 0.2, -1] : [o[0] * 0.12, o[1] * 0.12, 1], big * 0.62, big * this.span(0.95, 1.25),
          (0.8 + 0.2 * t) * this.span(0.84, 1.08) * (1 - fold));
      }
      if (!(i % 2) && !this.bare) for (const b of [i * GOLDEN, i * GOLDEN + 1.57]) {
        const o = [Math.cos(b), Math.sin(b), 0];
        this.card([0, 0, Math.min(z, z1 - big * 1.6)], unit([o[0], o[1], 0.3]), o, [0, 0, 1], r(t) * 0.9, big * 1.3, 0.5, { sway: 0.1 + z * z });
      }
    }
    this.stands = FIXED;
  }
}

// What is sown over a whole field, on its square of CROP m: cards in rows, each a little lower than the one before it is high, and dark at their feet.
const sown = (g, { tall }, dark) => {
  const n = 13, half = CROP / tall / 2;
  for (let i = 0; i < n; i++) {
    const a = (i % 2 ? 1.57 : 0) + g.span(-0.25, 0.25), o = [Math.cos(a), Math.sin(a), 0], off = ((i + 0.5) / n - 0.5) * 2 * half * 0.9;
    g.stand([-o[1] * off, o[0] * off], o, half * 1.05, g.span(0.92, 1.06), dark);
  }
};
// Of each kind of tree its picture (SHEETS), if not its own name's, how fine that lies on it (Grower's), and how it grows.
const SHAPES = {
  broad: { fine: 2, grow: g => {
    g.trunk([[0, 0, -0.02], [0.004, 0, 0.1], [-0.006, 0.006, 0.34], [0.012, 0, 0.58], [0.004, 0.006, 0.82]], [0.022, 0.0165, 0.014, 0.008, 0.002], OAK);
    g.crown(g.egg(12, 0.62, 0.34, 0.375, 0.4, [0.24, 0.56], OAK, 0.0105, 8, 0.35), 16, 0.086);
  } },
  lime: { leaf: 'poplar', fine: 2, grow: g => {
    g.trunk([[0, 0, -0.02], [-0.003, 0, 0.12], [0.004, 0.004, 0.45], [0, 0, 0.88]], [0.021, 0.015, 0.0105, 0.002], BROWN);
    g.crown(g.egg(13, 0.565, 0.275, 0.43, 0.37, [0.15, 0.7], BROWN, 0.008, 9, 0.3), 15, 0.077, { up: 1.3 });
  } },
  maple: { fine: 2, grow: g => {
    g.trunk([[0, 0, -0.02], [0.005, 0, 0.1], [-0.006, 0.005, 0.28], [0.012, 0, 0.5], [0, 0.01, 0.78]], [0.024, 0.0175, 0.015, 0.009, 0.002], BROWN);
    g.crown(g.egg(13, 0.6, 0.41, 0.39, 0.4, [0.19, 0.48], BROWN, 0.0125, 9, 0.6), 15, 0.096, { up: 0.8, wild: 1.1 });
  } },
  ash: { fine: 2, grow: g => {
    g.trunk([[0, 0, -0.02], [0.003, 0, 0.1], [0.008, -0.004, 0.36], [-0.006, 0.004, 0.64], [0.006, 0, 0.92]], [0.019, 0.0142, 0.012, 0.007, 0.002], GREY);
    g.crown(g.egg(14, 0.655, 0.305, 0.35, 0.29, [0.28, 0.72], GREY, 0.0085, 11, 0.7), 11, 0.07, { up: 0.9, wild: 1.5, inside: 0.08, dark: 0.55 });
  } },
  // Its lumps lie side by side in a flat dome, on boughs that all begin where the trunk ends.
  fig: { leaf: 'fruit', fine: 2, grow: g => {
    g.trunk([[0, 0, -0.02], [0.01, 0, 0.12], [-0.01, 0.01, 0.3], [0.01, 0, 0.62]], [0.045, 0.034, 0.03, 0.008], SMOOTH);
    const lumps = Array.from({ length: 14 }, (_, i) => {
      const a = i * GOLDEN, r = 0.53 * Math.sqrt((i + 0.4) / 14);
      return [Math.cos(a) * r, Math.sin(a) * r, 0.86 - 0.75 * r * r + g.span(-0.03, 0.03), 0.185 * g.span(0.9, 1.1), 0.105 * g.span(0.85, 1.15)];
    });
    g.boughs(lumps.slice(2), [0.24, 0.42], SMOOTH, 0.018);
    g.crown(lumps, 14, 0.1, { up: 0.6, inside: 0.12, middle: [0, 0, 0.5] });
  } },
  oak: { fine: 2, grow: g => {
    g.trunk([[0, 0, -0.02], [0.006, 0, 0.09], [-0.012, 0.01, 0.26], [0.02, -0.01, 0.52], [0.04, -0.05, 0.8]], [0.027, 0.02, 0.017, 0.01, 0.002], OAK);
    const lumps = [[0.2, 0.06, 0.56], [-0.19, 0.12, 0.6], [0.02, -0.22, 0.57], [-0.1, -0.12, 0.74], [0.13, 0.14, 0.76], [0.06, -0.07, 0.86], [-0.24, -0.1, 0.48], [0.26,
      -0.13, 0.47],
      [-0.04, 0.26, 0.5]].map(([x, y, z], i) => [x, y, z, 0.155 + 0.02 * (i % 3), 0.115 + 0.012 * (i % 2)]);
    g.boughs(lumps, [0.2, 0.5], OAK, 0.0145);
    g.crown(lumps, 19, 0.088, { dark: 0.42 });
  } },
  beech: { leaf: 'broad', fine: 2, grow: g => {
    g.trunk([[0, 0, -0.02], [0, 0.003, 0.08], [0.004, 0, 0.4], [-0.004, 0, 0.8]], [0.021, 0.0135, 0.0115, 0.003], SMOOTH);
    g.crown(g.egg(13, 0.65, 0.31, 0.35, 0.37, [0.3, 0.7], SMOOTH, 0.0085, 9, 0.4), 15, 0.078, { up: 0.6, wild: 1.0 });
  } },
  birch: { fine: 2, grow: g => {
    g.trunk([[0, 0, -0.02], [0.006, 0, 0.3], [-0.004, 0.004, 0.62], [0.012, 0, 0.94]], [0.0125, 0.0095, 0.007, 0.002], BIRCH);
    g.crown(g.egg(10, 0.65, 0.2, 0.345, 0.4, [0.34, 0.7], BIRCH, 0.0042, 6), 21, 0.052, { inside: 0.12, dark: 0.55, wild: 1.5 });
  } },
  poplar: { fine: 2, grow: g => {
    g.trunk([[0, 0, -0.01], [0, 0, 0.12], [0, 0, 0.8]], [0.02, 0.014, 0.004], OAK);
    g.column(0.06, 0.945, 17, t => 0.095 * Math.min(1, 0.35 + t * 2.4) * Math.max(0.12, 1 - t ** 2.4), 9, 0.056, 0.45);
  } },
  willow: { fine: 2, grow: g => {
    g.trunk([[0, 0, -0.02], [0.02, 0, 0.18], [-0.01, 0.01, 0.4], [0, 0, 0.47]], [0.085, 0.066, 0.074, 0.05], OAK);
    const lumps = g.egg(9, 0.69, 0.42, 0.31, 0.46, [0.42, 0.46], OAK, 0.013, 9);
    g.crown(lumps, 13, 0.15, { wild: 1.3, inside: 0.14, dark: 0.5 });
  } },
  fruit: { fine: 2, grow: g => {
    g.trunk([[0, 0, -0.02], [0.02, 0.01, 0.16], [0, 0.01, 0.38]], [0.036, 0.028, 0.022], OAK);
    g.crown(g.egg(10, 0.64, 0.44, 0.33, 0.41, [0.28, 0.38], OAK, 0.017, 8, 0.5), 14, 0.12, { dark: 0.5 });
  } },
  bush: { fine: 2, grow: g => {
    const lumps = [[0, 0, 0.58, 0.36, 0.38], [0.3, 0.1, 0.38, 0.27, 0.34], [-0.26, 0.17, 0.4, 0.28, 0.36], [0.03, -0.3, 0.36, 0.28, 0.33], [-0.2, -0.2, 0.52, 0.24, 0.32],
      [0.2, 0.28, 0.3, 0.24, 0.3]];
    for (const [x, y] of [[0.2, 0.05], [-0.18, 0.1], [0.02, -0.2]]) g.limb([[x * 0.2, y * 0.2, -0.02], [x, y, 0.5]], [0.009, 0.003], OAK, 3);
    g.crown(lumps, 12, 0.19, { up: 1.3, wild: 1.0, dark: 0.5, middle: [0, 0, 0.18] });
  } },
  hazel: { leaf: 'poplar', fine: 2, grow: g => {
    const lumps = [];
    for (let i = 0; i < 9; i++) {
      const a = i * GOLDEN, r = 0.36 * Math.sqrt((i + 0.3) / 9), h = 0.76 - 1.5 * r * r + g.span(-0.05, 0.05);
      lumps.push([Math.cos(a) * r, Math.sin(a) * r, h, 0.21 * g.span(0.85, 1.1), 0.2 * g.span(0.9, 1.15)]);
      g.limb([[Math.cos(a) * 0.04, Math.sin(a) * 0.04, -0.02], [Math.cos(a) * r * 0.45, Math.sin(a) * r * 0.45, h * 0.55], [Math.cos(a) * r, Math.sin(a) * r, h]],
        [0.012, 0.009, 0.003], BROWN, 3);
    }
    // And what hangs over, lower.
    for (let i = 0; i < 4; i++) { const a = i * 1.57 + 0.5; lumps.push([Math.cos(a) * 0.36, Math.sin(a) * 0.36, 0.36, 0.2, 0.19]); }
    g.crown(lumps, 8, 0.135, { up: 0.9, wild: 1.3, dark: 0.5, inside: 0.14, middle: [0, 0, 0.35] });
  } },
  thorn: { leaf: 'bush', fine: 2, grow: g => {
    g.trunk([[0, 0, -0.02], [0.015, 0, 0.16], [-0.01, 0.01, 0.5]], [0.04, 0.03, 0.012], OAK);
    const lumps = g.egg(9, 0.6, 0.5, 0.4, 0.42, [0.06, 0.3], OAK, 0.016, 5, 0.5);
    for (let i = 0; i < 4; i++) { const a = i * 1.57; lumps.push([Math.cos(a) * 0.3, Math.sin(a) * 0.3, 0.27, 0.22, 0.2]); }
    g.crown(lumps, 10, 0.125, { up: 0.8, wild: 1.5, dark: 0.45, middle: [0, 0, 0.3] });
  } },
  stone: { leaf: 'pine', fine: 2, grow: g => {
    g.trunk([[0, 0, -0.02], [0.02, 0.005, 0.28], [-0.008, 0.01, 0.56], [0.01, 0, 0.8]], [0.0215, 0.0155, 0.0125, 0.004], RED);
    const lumps = Array.from({ length: 13 }, (_, i) => {
      const a = i * GOLDEN, r = 0.375 * Math.sqrt((i + 0.4) / 13);
      return [Math.cos(a) * r, Math.sin(a) * r, 0.91 - 0.85 * r * r + g.span(-0.015, 0.015), 0.125 * g.span(0.9, 1.1), 0.065 * g.span(0.9, 1.15)];
    });
    g.boughs(lumps.slice(2), [0.5, 0.68], RED, 0.009);
    g.crown(lumps, 13, 0.075, { up: 1.2, inside: 0.14, dark: 0.5, middle: [0, 0, 0.7] });
  } },
  pine: { fine: 2, grow: g => {
    g.trunk([[0, 0, -0.02], [0.012, 0, 0.3], [-0.01, 0.008, 0.62], [0.015, 0, 0.9]], [0.0175, 0.012, 0.0095, 0.003], PINE);
    const lumps = [[0.03, 0, 0.91, 0.12, 0.07], [0.15, 0.05, 0.8, 0.11, 0.055], [-0.13, 0.08, 0.83, 0.12, 0.06], [-0.02, -0.15, 0.79, 0.12, 0.055], [0.11, -0.12, 0.68, 0.1, 0.045],
      [-0.16, -0.06, 0.66, 0.1, 0.05], [0.04, 0.17, 0.7, 0.11, 0.05], [0.17, 0.02, 0.59, 0.08, 0.035], [-0.1, 0.13, 0.56, 0.075, 0.035]];
    g.boughs(lumps.slice(1), [0.48, 0.8], PINE, 0.0085);
    g.crown(lumps, 14, 0.064, { inside: 0.16, dark: 0.55, wild: 1.5 });
  } },
  fir: { grow: g => {
    g.trunk([[0, 0, -0.02], [0, 0, 0.3]], [0.018, 0.012], PINE);
    g.tiers(0.09, 0.985, 20, t => 0.185 * (1 - t) ** 0.82 + 0.014);
  } },
  spruce: { leaf: 'fir', grow: g => {
    g.trunk([[0, 0, -0.02], [0.003, 0, 0.35], [0, 0, 0.8]], [0.0105, 0.0075, 0.003], PINE);
    // The dead boughs the shade has left.
    for (let i = 0; i < 9; i++) { const a = i * GOLDEN, z = 0.12 + i * 0.024, l = 0.05 + 0.03 * g.rnd(); g.limb([[0, 0, z], [Math.cos(a) * l, Math.sin(a) * l,
      z - 0.008]], [0.0022, 0.0006], PINE, 3); }
    g.tiers(0.36, 0.99, 18, t => 0.125 * Math.min(1, 0.55 + 2.4 * t) * (1 - t) ** 0.72 + 0.011, { gap: 66 });
  } },
  larch: { leaf: 'fir', grow: g => {
    g.trunk([[0, 0, -0.02], [0.004, 0, 0.4], [0, 0, 0.95]], [0.0135, 0.009, 0.002], PINE);
    g.tiers(0.26, 0.98, 14, t => 0.165 * Math.min(1, 0.5 + 2.2 * t) * (1 - t) ** 0.7 + 0.012, { gap: 48, droop: 0.24, dark: 0.62, wide: 0.36 });
  } },
  cedar: { leaf: 'fir', grow: g => {
    g.trunk([[0, 0, -0.02], [0, 0, 0.5], [0, 0, 0.9]], [0.0125, 0.009, 0.003], RED);
    g.tiers(0.52, 0.99, 13, t => 0.108 * Math.min(1, 0.5 + 2.6 * t) * (1 - t) ** 0.55 + 0.014, { gap: 66, droop: 0.2, wide: 0.55 });
  } },
  cypress: { leaf: 'fir', grow: g => {
    g.trunk([[0, 0, -0.01], [0, 0, 0.12]], [0.012, 0.01], OAK);
    g.column(0.045, 0.95, 16, t => 0.066 * Math.min(1, 0.6 + t * 1.8) * Math.sqrt(Math.max(0.03, 1 - t ** 1.7)), 9, 0.055);
  } },
  olive: { leaf: 'willow', fine: 2, grow: g => {
    g.trunk([[0, 0, -0.02], [0.03, 0.01, 0.12], [-0.02, 0.02, 0.27], [0, 0, 0.5]], [0.06, 0.044, 0.04, 0.016], GREY);
    const lumps = [[0.2, 0.06, 0.6, 0.23, 0.2], [-0.2, 0.12, 0.62, 0.22, 0.2], [0.0, -0.22, 0.57, 0.22, 0.19], [0.04, 0.05, 0.79, 0.23, 0.18], [-0.13, -0.12, 0.72, 0.19,
      0.17], [0.2, -0.16, 0.45, 0.17, 0.14]];
    g.boughs(lumps, [0.2, 0.28], GREY, 0.024);
    g.crown(lumps, 15, 0.14, { wild: 1.7, inside: 0.12, dark: 0.55 });
  } },
  holm: { leaf: 'bush', fine: 2, grow: g => {
    g.trunk([[0, 0, -0.02], [0.02, 0, 0.12], [-0.01, 0.01, 0.3]], [0.042, 0.03, 0.026], OAK);
    g.crown(g.egg(10, 0.58, 0.44, 0.4, 0.42, [0.16, 0.3], OAK, 0.017, 7), 16, 0.115, { dark: 0.42 });
  } },
  gum: { leaf: 'willow', fine: 2, grow: g => {
    const lumps = [[0.03, 0.02, 0.89, 0.15, 0.1], [0.18, 0.05, 0.78, 0.15, 0.1], [-0.17, 0.08, 0.8, 0.15, 0.1], [0.04, -0.19, 0.73, 0.15, 0.1], [0.2, -0.1, 0.63, 0.13, 0.08],
      [-0.2, -0.08, 0.64, 0.14, 0.085], [0.02, 0.18, 0.66, 0.15, 0.09], [-0.03, -0.03, 0.62, 0.13, 0.07]];
    g.trunk([[0, 0, -0.02], [0.015, 0, 0.2], [0.06, 0.01, 0.5], [0.03, 0.02, 0.88]], [0.021, 0.015, 0.01, 0.003], PALE);
    for (const l of lumps.slice(1, 7)) { const z = 0.2 + 0.4 * l[2] * g.span(0.5, 1), b = 0.3; g.limb([[0.03, 0, z], [l[0] * 0.5 + 0.02, l[1] * 0.5,
      z + (l[2] - z) * (0.5 + b * 0.3)], [l[0], l[1], l[2]]], [0.0075, 0.005, 0.002], PALE, 5); }
    g.crown(lumps, 21, 0.054, { inside: 0.06, dark: 0.62, wild: 1.6 });
  } },
  palm: { leaf: 'frond', grow: g => {
    g.trunk([[0, 0, -0.02], [0.02, 0, 0.3], [0.05, 0.01, 0.62], [0.06, 0.01, 0.84]], [0.022, 0.0135, 0.012, 0.011], PALM);
    const n = 24;
    for (let i = 0; i < n; i++) {
      // A frond in two halves: up and out, then over and down; the lowest hang along the trunk.
      const a = i * GOLDEN, rise = 1.5 - (2.4 * (i + 0.5)) / n, o = [Math.cos(a), Math.sin(a), 0], side = [-o[1], o[0], 0], l = 0.17 * g.span(0.88, 1.08);
      const roll = (i % 2 ? 1 : -1) * g.span(0.15, 0.55), tone = 0.72 + 0.33 * smooth(-0.6, 1.2, rise);
      let p = [0.06, 0.01, 0.835];
      g.cards++;
      for (const [down, part] of [[0, [0.5, 0.996]], [1.05, [0.004, 0.5]]]) {
        g.cards--; // both of one rank
        const d = unit([o[0], o[1], rise - down]), q = p.map((v, k) => v + d[k] * l), face = unit(cross(side, d));
        g.card(p.map((v, k) => (v + q[k]) / 2), unit([o[0], o[1], 0.7]), unit(face.map((c, k) => c + side[k] * roll)), d, l * 0.52, l * 0.52, tone, { sway: 0.9, part });
        p = q;
      }
    }
  } },
  vine: { leaf: 'maple', grow: g => {
    g.limb([[0, 0, -0.05], [0.02, 0, 0.3], [0, 0.01, 0.5]], [0.022, 0.018, 0.012], OAK, 4, [], 0);
    g.limb([[0.36, 0, -0.05], [0.36, 0, 1.02]], [0.016, 0.016], PALE, 4, [], 0);
    const n = 13;
    for (let i = 0; i < n; i++) {
      const x = ((i * 0.618) % 1 - 0.5) * 0.66, z = 0.42 + 0.5 * ((i * 0.382 + 0.2) % 1), side = i % 2 ? 1 : -1, w = 0.2;
      g.card([x, side * g.span(0.04, 0.13), z], unit([x * 0.6, side, 0.5]), unit([(g.rnd() - 0.5) * 0.8, side, (g.rnd() - 0.5) * 0.7]), [g.rnd() - 0.5, 0, 1], w, w,
        0.68 + 0.36 * z);
    }
  } },
  wheat: { grow: g => sown(g, KIND.wheat, 0.55) }, blades: { leaf: 'grass', grow: g => sown(g, KIND.blades, 0.6) }, rape: { leaf: 'wheat', grow: g => sown(g, KIND.rape, 0.4) },
  // Beets in their rows, a rosette of broad leaves each.
  beet: { leaf: 'bush', grow: g => {
    const half = CROP / 0.42 / 2, rows = 5, each = 7;
    for (let i = 0; i < rows; i++) for (let j = 0; j < each; j++) {
      const x = ((i + 0.5) / rows - 0.5) * 2 * half, y = ((j + 0.5) / each - 0.5) * 2 * half + g.span(-0.1, 0.1), a = g.span(0, 3.1), size = 0.46;
      for (const b of [a, a + 1.57]) {
        g.card([x, y, size * 0.95], unit([Math.cos(b) * 0.6, Math.sin(b) * 0.6, 1]), unit([-Math.sin(b), Math.cos(b), 0.35]), [0, 0, 1], size, size, 0.8);
      }
    }
  } },
  maize: { grow: g => {
    const n = 10, half = CROP / 2.3 / 2;
    for (let i = 0; i < n; i++) {
      const a = (i % 2 ? 1.57 : 0) + g.span(-0.3, 0.3), o = [Math.cos(a), Math.sin(a), 0], off = ((i + 0.5) / n - 0.5) * 2 * half * 0.9;
      g.stand([-o[1] * off, o[0] * off], o, half * 1.15, g.span(0.9, 1.04), 0.45);
    }
  } },
  dwarf: { leaf: 'pine', fine: 2, grow: g => {
    const lumps = [[0, 0, 0.55, 0.34, 0.36], [0.42, 0.12, 0.42, 0.3, 0.32], [-0.38, 0.22, 0.45, 0.31, 0.34], [0.08, -0.42, 0.4, 0.3, 0.32], [-0.3, -0.3, 0.42, 0.28, 0.32],
      [0.26, 0.4, 0.36, 0.27, 0.3]];
    g.crown(lumps, 12, 0.2, { up: 1.6, wild: 1.1, dark: 0.5, middle: [0, 0, 0.12] });
  } },
};

// Of each plant how many cards round its foot, how wide, and how far they lean out from its middle, so that from the saddle one looks
// into it and not on their edges; of the sward along a road none.
const TUFTS = { sward: [0], grass: [4, 1.2, 0.3], tussock: [5, 1.35, 0.4], flowers: [4, 1.2, 0.22], daisies: [4, 1.2, 0.24], spires: [3, 0.9, 0.1],
  thistle: [3, 0.95, 0.12], fern: [5, 1.1, 0.25], reed: [3, 0.9, 0.08], umbels: [3, 1.1, 0.12], poppies: [4, 1.1, 0.18],
  heather: [7, 1.5, 0.55], weeds: [3, 1.05, 0.1], brush: [7, 1.5, 0.5] };

// A tub's flowers, a low mound 1.2 m across from its rim up: a ring of cards that hang over that, one
// round it that lies on, some on top, and a few that stand, so that from the side too its outline is of leaves.
function mound(g) {
  const lay = (n, r, z, lie, size, tone) => { for (let i = 0; i < n; i++) {
    const a = ((i + g.rnd() * 0.4) / n) * 2 * Math.PI, o = [Math.cos(a), Math.sin(a)], at = [o[0] * r, o[1] * r, z + g.span(-0.02, 0.02)];
    g.card(at, unit([o[0] * 0.8, o[1] * 0.8, 1]), unit([o[0], o[1], lie]), [g.rnd() - 0.5, g.rnd() - 0.5, 1], size, size * 0.9, tone * g.span(0.92, 1.08), { sway: 0.15 + z });
  } };
  lay(8, 0.46, 0.03, 0.7, 0.2, 0.86);
  lay(6, 0.27, 0.17, 1.7, 0.22, 0.98);
  lay(2, 0.08, 0.26, 4, 0.22, 1.05);
  for (let i = 0; i < 3; i++) { const a = (i + 0.3) * 1.05; g.stand([0, 0], [Math.cos(a), Math.sin(a)], 0.46, 0.4, 0.6); }
}

const seedOf = kind => kind.length * 977 + kind.charCodeAt(0) * 31 + kind.charCodeAt(1) * 7;
// A model's corners, three a triangle: its place and what it is of; the way
// it faces, and how light its spot of the crown is; where on its picture it
// is, that picture's layer (a bark's is WOOD's) and how far it goes with the
// wind; the middle of its card, or of the bough there, and how that stands;
// and half the length of its card along that, and half its width, or a bough's
// rank. level: which of THIN: only what is of a rank that shows there. bare: in winter, with twigs for leaves.
export function model(kind, level = 0, detail = 1, bare = false) {
  if (kind === 'blooms') { const g = new Grower(seedOf(kind), 0, LAYER[kind]); mound(g); return new Float32Array(g.out); }
  if (TUFTS[kind]) {
    const g = new Grower(seedOf(kind), 0, LAYER[kind]), [n, wide, lean] = TUFTS[kind];
    for (let i = 0; i < n; i++) {
      // Round the middle, each with its back to it; of a cushion (many of them) two stand up in it.
      const a = (i + g.rnd() * 0.4) * (n > 5 ? (2 * Math.PI) / (n - 2) : GOLDEN), o = [Math.cos(a), Math.sin(a)], up = n > 5 && i >= n - 2 ? 0 : 1;
      g.stand(o.map(v => v * up * lean * wide * 0.45), [-o[1], o[0]], (wide / 2) * (n > 5 ? 0.72 : 1), i % 2 ? 0.88 : 1, 0.74, o.map(v => v * up * lean));
    }
    // Along the road, one behind the other; none across, which would stand in the road and be cut off by it.
    if (!n) for (const [y, a, half] of [[-0.3, 0.14, 1.4], [0.25, -0.2, 1.3], [0.7, 0.32, 0.9]]) g.stand([0, y], [Math.cos(a), Math.sin(a)], half, 1, 0.7);
    return new Float32Array(g.out);
  }
  const { leaf = kind, fine, grow } = SHAPES[kind], g = new Grower(seedOf(kind), level > 0, LAYER[bare ? 'twigs' : leaf], detail > 1 ? 1.6 : 1, bare, fine);
  grow(g);
  const out = new Float32Array(g.out), rank = i => (out[i + 3] < 1 ? out[i + 3] : out[i + 19]);
  if (!level) return out;
  let n = 0;
  for (let i = 0; i < out.length; i += CORNER) if (rank(i) < rankAt(THIN[level])) { out.copyWithin(n, i, i + CORNER); n += CORNER; }
  return out.slice(0, n);
}
// Up to what rank there is something of a tree of which so much shows (shaders/trees.js's thinned).
const rankAt = much => much / (1 - COMING);
// Of each kind of tree the layer of its leaves: that of their picture, whose plain colour theirs changes.
export const leafLayer = (kind, bare) => LAYER[bare ? 'twigs' : SHAPES[kind].leaf || kind];

// How much each tree of a kind differs from its model, 0 to 1 (shaders/trees.js's grown): a fir or a cypress grows straight, corn alike.
const STRAIGHT = { fir: 0.25, spruce: 0.25, larch: 0.4, cedar: 0.2, cypress: 0.2, poplar: 0.35, palm: 0.6, vine: 0, wheat: 0, maize: 0, rape: 0, beet: 0, blades: 0 };
export const ownOf = kind => (KIND[kind] ? STRAIGHT[kind] ?? 1 : 0);

// The layers of the pictures a model's corners have, its leaves' and its bark's, into a set.
export function layersOf(corners, into) {
  for (let i = 0; i < corners.length; i += CORNER) into.add(corners[i + 3] >= 1 ? LAYER[BARKS[corners[i + 3] - 1][0]] : Math.floor(corners[i + 10]));
}

// How wide a kind's model is, from its middle, and from where to where it is high: the picture of it far off is of that box.
export function boxOf(corners) {
  let r = 0, lo = 0, hi = 0;
  for (let i = 0; i < corners.length; i += CORNER) {
    // A card that turns is round: it reaches as far every way.
    const turns = corners[i + 15] !== FIXED, [x, y, z] = corners.subarray(i + (turns ? 12 : 0));
    const out = turns ? Math.max(Math.hypot(...corners.subarray(i + 16, i + 19)), Math.abs(corners[i + 19])) : 0;
    r = Math.max(r, Math.hypot(x, y) + out);
    lo = Math.min(lo, z - out);
    hi = Math.max(hi, z + out);
  }
  return [r, lo, hi];
}
export { KIND, TREES };
