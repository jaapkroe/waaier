// What the 3D world has very many of, small and of few shapes: windows and
// doors with their sills and shutters, gutters, chimneys, balconies, posts,
// lamps, benches. Each is one of a few models (view/fittings3d.js), drawn as
// often as there are of it: FIT bytes for one, not its triangles. No DOM.
// docs/world3d.md, "Fittings".

export const FIT = 32;
// The kinds, each drawn on its own: an opening in a wall with its sill, one
// with shutters too; a box and a round one; and those too small to be seen
// from far (engine/world/levels.js's BITS).
export const FITS = ['window', 'shuttered', 'box', 'round', 'bit', 'rod'];
export const SMALL = new Set(['bit', 'rod']);
// How many triangles the model of each has (view/fittings3d.js), and a window from far, its face alone.
export const TRIS = { window: 12, shuttered: 32, box: 12, round: 28, bit: 12, rod: 28 }, FACE_TRIS = 2;

// What an opening is, by its number (view/shaders/fittings.js draws each).
export const OPENINGS = ['pane', 'pair', 'cross', 'bars', 'sash', 'ribbon', 'arch', 'leaded', 'louvre', 'clock', 'door', 'boarded', 'glazed', 'garage', 'barn', 'shop', 'roller'];
export const OPENING = Object.fromEntries(OPENINGS.map((k, i) => [k, i]));
// What a box or a round one is made of, the same way.
export const STUFFS = ['paint', 'boards', 'planks', 'slats', 'brick', 'stone', 'metal', 'glass', 'flowers', 'cornice', 'stripes', 'iron', 'lamp', 'rails', 'leaves', 'letters',
  'print'];
export const STUFF = Object.fromEntries(STUFFS.map((k, i) => [k, i]));
// What lies round an opening: its colour, that of its sill, and how it goes:
// 0 nothing but the sill, 1 a row of bricks on end over it, 2 a lintel of one
// stone, 3 a band all round.
export const SURROUNDS = [
  { name: 'plain', c: '#b9b3a7', sill: '#aaa59a', way: 0 }, { name: 'bricks', c: '#7d5846', sill: '#76675c', way: 1 },
  { name: 'bluestone', c: '#8b9095', sill: '#848a8f', way: 2 }, { name: 'bluestone band', c: '#8b9095', sill: '#848a8f', way: 3 },
  { name: 'sandstone', c: '#cdb98f', sill: '#c2ae86', way: 3 }, { name: 'white', c: '#e9e5da', sill: '#dcd8cd', way: 3 },
  { name: 'granite', c: '#a7a59c', sill: '#9d9b92', way: 3 }, { name: 'wood', c: '#6b4c33', sill: '#6b4c33', way: 3 },
    { name: 'white sill', c: '#e9e5da', sill: '#e4e0d5', way: 0 },
];
export const SURROUND = Object.fromEntries(SURROUNDS.map((s, i) => [s.name, i]));

// A number of m as it is kept: in steps of 5 mm, up to 327 m; a turn in 65536ths of a round.
const m5 = v => Math.max(0, Math.min(65535, Math.round(v * 200))), round = a => Math.round((a / (2 * Math.PI)) * 65536) & 65535;
const byte = v => Math.max(0, Math.min(255, Math.round(v)));

// Those of one kind in one block, as they grow. Each: where it stands (three
// floats), its length, width and height and which way it is turned, two
// colours [r, g, b] with a number 0..1 each, how far it is tilted, what it is
// (of OPENINGS or STUFFS), and a number of its own, 0..1.
export class Fits {
  constructor() { this.n = 0; this.#room(64); }
  #room(n) {
    const b = new ArrayBuffer(n * FIT), was = this.b;
    Object.assign(this, { b: new Uint8Array(b), f: new Float32Array(b), s: new Uint16Array(b), most: n });
    if (was) this.b.set(was);
  }
  add(x, y, z, l, w, h, turn, a, ka, b, kb, tilt, what, seed) {
    if (this.n === this.most) this.#room(this.most * 2);
    const o = this.n * FIT, f = o >> 2, s = o >> 1;
    this.f[f] = x; this.f[f + 1] = y; this.f[f + 2] = z;
    this.s[s + 6] = m5(l); this.s[s + 7] = m5(w); this.s[s + 8] = m5(h); this.s[s + 9] = round(turn);
    for (let i = 0; i < 3; i++) { this.b[o + 20 + i] = byte(a[i]); this.b[o + 24 + i] = byte(b[i]); }
    this.b[o + 23] = byte(ka * 255); this.b[o + 27] = byte(kb * 255);
    this.s[s + 14] = tilt; this.b[o + 30] = what; this.b[o + 31] = byte((seed - Math.floor(seed)) * 255);
    this.n++;
  }
  get bytes() { return this.b.subarray(0, this.n * FIT); }
}

// What puts them in a block: as things.js's Pen, and with its box, cyl and
// beam, so that a thing can be drawn by either. of(kind): the block's Fits of
// a kind; foot, tall: as Pen has them.
export class Fitter {
  constructor(of, grow, tall = 1) { this.of = of; this.grow = grow; this.tall = tall; this.foot = null; }
  #put(kind, x, y, high, l, w, h, turn, a, ka, b, kb, tilt, what, seed) {
    const { foot, tall } = this, z = foot === null ? high : foot + (high - foot) / tall, r = tilt ? Math.hypot(l, w, h) : Math.hypot(l, w) / 2;
    this.grow(x - r, y - r, tilt ? z - r : z);
    this.grow(x + r, y + r, z + (tilt ? r : h));
    this.of(kind).add(x, y, z, l, w, h, turn, a, ka, b, kb, tilt, what, seed);
  }
  // A box l × w × h, its foot's middle at (x, y, z0), turned ang: its sides'
  // colour and its top's. small: not seen from far; of: one of STUFFS; tilt:
  // rad, its far end up; taper: how much of its foot its top has, 1 all.
  box(x, y, z0, l, w, h, ang, side, top = side, { of = 'paint', small = l * w * h < 0.12, tilt = 0, taper = 1, seed = x + y } = {}) {
    this.#put(small ? 'bit' : 'box', x, y, z0, l, w, h, ang, side, 0, top || side, taper, round(tilt), STUFF[of], seed);
  }
  // Round, r0 at z0 to r1 at z1 (0: a point); n is the Pen's. It may lie: tilt.
  cyl(x, y, z0, z1, r0, r1, n, c, top = c, { of = 'paint', small = r0 < 0.16, tilt = 0, turn = 0, seed = x + y } = {}) {
    const h = z1 - z0, up = r1 > r0;
    // A model narrows upward: one that widens stands on its head.
    this.#put(small ? 'rod' : 'round', x, y, up ? z1 : z0, 2 * Math.max(r0, r1), 2 * Math.max(r0, r1), h, turn, c, 0, top || c, Math.min(r0, r1) / Math.max(r0, r1, 1e-6),
      up ? 32768 : round(tilt), STUFF[of], seed);
  }
  // Level from a to b ([x, y, z]), r thick: a gutter, a rail.
  pipe(a, b, r, c, o = {}) {
    const [run, up] = this.#way(a, b), l = Math.hypot(run, up);
    this.#put(o.small ?? r < 0.16 ? 'rod' : 'round', a[0], a[1], a[2], 2 * r, 2 * r, l, Math.atan2(b[1] - a[1], b[0] - a[0]), c, 0, c, 1, round(Math.atan2(up, run) - Math.PI / 2),
      STUFF[o.of || 'paint'], o.seed ?? a[0]);
  }
  // A board from a to b, w wide across and t thick, its middle on that line.
  plank(a, b, w, t, c, top = c, o = {}) {
    const [run, up] = this.#way(a, b), l = Math.hypot(run, up), tilt = Math.atan2(up, run), turn = Math.atan2(b[1] - a[1], b[0] - a[0]);
    // It turns round the middle of its foot, which lies t / 2 under the line.
    const at = [(a[0] + b[0]) / 2 + Math.cos(turn) * Math.sin(tilt) * t / 2, (a[1] + b[1]) / 2 + Math.sin(turn) * Math.sin(tilt) * t / 2,
      (a[2] + b[2]) / 2 - (Math.cos(tilt) * t / 2) / (this.foot === null ? this.tall : 1)];
    this.#put(o.small ?? l * w * t < 0.12 ? 'bit' : 'box', ...at, l, w, t, turn, c, 0, top, o.taper ?? 1, round(tilt), STUFF[o.of || 'paint'], o.seed ?? a[0]);
  }
  beam(a, b, r, c, o) { this.plank(a, b, 2 * r, 2 * r, c, c, o); }
  #way(a, b) { return [Math.hypot(b[0] - a[0], b[1] - a[1]), (b[2] - a[2]) * (this.foot === null ? this.tall : 1)]; }
  // An opening in a wall that runs the way u ([x, y], outward to its right): the middle of its foot at
  // (x, y, z), l wide and h high, its frame or leaf deep m back in the wall. what: one of OPENINGS; frame, leaf: its
  // colours; wall: that of the wall, whose thickness one sees; round: one of SURROUNDS, band: how wide, m;
  // shut: its shutters' colour, in place of leaf's.
  open(x, y, z, u, l, h, { what = 'pane', deep = 0.1, frame, leaf = frame, wall, round: s = 'plain', band = 0, shut = null, seed = x + y } = {}) {
    const c = shut || leaf, turn = Math.atan2(u[1], u[0]), [r, g, b] = wall.map(byte);
    this.#put(shut ? 'shuttered' : 'window', x, y, z, l, deep, h, turn, frame, Math.min(1, band / 0.5), c, SURROUND[s] / 255, ((r >> 3) << 11) | ((g >> 2) << 5) | (b >> 3),
      OPENING[what], seed);
  }
}
