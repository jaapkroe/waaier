// Who lives, stands and drives along the road of the 3D world (world3d.js),
// drawn: the shapes of models3d.js, each as many times as there are of it, in
// one draw a kind and level. Who is where comes from engine/actors.js (what
// stands still, once, with the world) and is worked out here for what moves,
// by the ride's clock. docs/world3d.md, "Life along the road".
import { aside, driving } from '../engine/actors.js';
import { GONE, bird, startles } from '../engine/herds.js';
import { EX } from '../engine/seen.js';
import { indexed } from './indexed.js';
import { country } from '../engine/looks.js';
import { CORNER, FOLK, LEVELS, SHAPES, drawnOn, modelOf } from './models3d.js';
import { ACTOR_FS, ACTOR_VS, FOOT_FS, FOOT_VS, HAS, POSES } from './shaders/actors.js';
import { DEPTH_FS } from './shaders/ground.js';
import { OPEN, SUNLIT } from './shadows.js';

// By the world's level of detail, m for each m that one is big: up to where
// it is drawn in full, up to where less so, and how far off it still is.
export const REACH = [[0, 10, 70], [8, 20, 130], [14, 36, 180]];
// How big a model (models3d.js's) of a kind is for that, m: a bird in the
// air, against the sky, from tip to tip; and none so small as to go before it is out of sight.
export const bigOf = (kind, { tall, long, wide }) => Math.max(tall, long, kind.startsWith('fly') ? 2 * wide : 0.5);
const FURTHEST = 650; // m: none is drawn beyond, however big
const STEP = 6;       // m the camera goes, or TURN rad it turns, before it is looked again who stands in sight
const TURN = 0.15;
const ROW = 16;       // numbers to one: 12, and its four colours
const CAR_N = 24;     // and to what is drawn on a car: none on what is no car
const FOOT = 16;      // and to its patch: 12, half as long and as wide as it is, how far it walks and whether it swims

// ---------- how each of them looks ----------

// Of each kind the colours to choose from, [a, b] of one together; coat:
// ACTOR_FS's; grazes: how much of the time its nose is in the grass; swims.
const COATS = {
  ...Object.fromEntries(FOLK.map(k => [k, { coat: 6 }])),
  cow: { coat: 1, of: [['#d3cdc0', '#45413e'], ['#d3cdc0', '#45413e'], ['#d3cdc0', '#45413e'], ['#d3cbbb', '#7d4730']], grazes: 0.7, lies: 0.22 },
  brown: { of: [['#8b6142', '#4a3426'], ['#a37a54', '#5a4230'], ['#75523a', '#3a2a20'], ['#b39b80', '#6a5a4a']], grazes: 0.7, lies: 0.22 },
  highland: { coat: 3, of: [['#8c5631', '#7a4522'], ['#9c6d43', '#8a5a30'], ['#6a452e', '#4a2e1c'], ['#3d3632', '#221e1c']], grazes: 0.7, lies: 0.15 },
  longhorn: { of: [['#7a4129', '#4a281a'], ['#8f5335', '#5a3422'], ['#5c3423', '#38211a']], grazes: 0.65 },
  sheep: { coat: 2, of: [['#c6bfae', '#bdb4a2'], ['#cbc4b3', '#3a3633'], ['#bfb7a4', '#bdb4a2']], grazes: 0.8, lies: 0.2 },
  goat: { of: [['#e0d9c9', '#b8ad9a'], ['#8a6a4c', '#3a302a'], ['#4a3f38', '#2a2522'], ['#c2a07a', '#4a3a30']], grazes: 0.55, lies: 0.1 },
  pig: { coat: 1, of: [['#dcab99', '#dcab99'], ['#d39f8d', '#d39f8d'], ['#d8a897', '#4a3f3b']], grazes: 0.85, lies: 0.3 },
  horse: { of: [['#6f4630', '#2a2320'], ['#8a5a3a', '#8a5a3a'], ['#3f302a', '#231d1b'], ['#a9835e', '#d9cdb8'], ['#cfc9bf', '#a39c92'], ['#7d5136', '#2a2320']], grazes: 0.6 },
  donkey: { of: [['#8d857c', '#4d453f'], ['#6f655d', '#38322e'], ['#7d6a58', '#3f352d']], grazes: 0.6 },
  zebra: { coat: 5, of: [['#d3cbbc', '#2c2826'], ['#cfc4b0', '#332d29']], grazes: 0.6 },
  deer: { coat: 4, of: [['#94683f', '#6a4a2f'], ['#85603f', '#5a4030']], grazes: 0.5 },
  kangaroo: { coat: 4, of: [['#a07f5c', '#7a5f45'], ['#8c7863', '#6a5a4a']], grazes: 0.4 },
  monkey: { of: [['#7a7060', '#54423a'], ['#6d6050', '#54423a']], grazes: 0.25 },
  marmot: { coat: 3, of: [['#8d7656', '#544436', '#b9a98c'], ['#7d6a52', '#493c31', '#ab9c84']], grazes: 0.55 },
  duck: { of: [['#a09a90', '#2f5a45', '#7a7066'], ['#8a7355', '#7d684e', '#6d5a43']], grazes: 0.2, swims: true },
  swan: { of: [['#f0ede6', '#f0ede6']], grazes: 0.25, swims: true },
  goose: { of: [['#8d8375', '#6a6056'], ['#e8e4da', '#d8d2c6']], grazes: 0.7 },
  gull: { of: [['#efede8', '#a5aeb5']], grazes: 0.15 }, crow: { of: [['#2c2c2f', '#232326']], grazes: 0.5 },
  hen: { of: [['#a3522f', '#7a3d25'], ['#e3dccd', '#cfc6b3'], ['#4a3a30', '#33281f']], grazes: 0.75 },
  stork: { of: [['#eeeae0', '#2a2a2c']], grazes: 0.5 }, heron: { of: [['#98a3ab', '#e0ddd5']], grazes: 0.15 },
  'fly crow': { of: [['#2c2c2f', '#232326']] }, 'fly gull': { of: [['#efede8', '#a5aeb5']] }, 'fly buzzard': { of: [['#8a6b50', '#4a3829']] },
  'fly eagle': { of: [['#5b4431', '#33271d']] }, 'fly vulture': { of: [['#9b8062', '#3b2f26']] },
};
// The cars' paints, as often as one sees them; the vans', and of a bus and a tractor two each.
const PAINT = ['#e4e4e1', '#e4e4e1', '#e4e4e1', '#2d2f32', '#2d2f32', '#2d2f32', '#8b9094', '#8b9094', '#5f656b', '#b7bbbd', '#b7bbbd', '#36496a', '#36496a', '#8a2e29',
  '#8a2e29', '#5b6b5c', '#b3a386', '#2f6480', '#c0622b', '#74868f'];
const VANS = ['#e6e6e2', '#e6e6e2', '#e6e6e2', '#c9cccc', '#36496a', '#d0a63a'];
const PAIRS = { bus: [['#e3e0d6', '#2f6a9a'], ['#e3e0d6', '#b83a2f'], ['#d9b23c', '#e3e0d6'], ['#e3e0d6', '#3f8550']],
  tractor: [['#3f7a3d', '#d9b13a'], ['#ad3a2d', '#d6d2c6'], ['#2f5f97', '#d6d2c6']],
  moto: [['#a8322a', '#3a3c42'], ['#36496a', '#4b4640'], ['#4a4d52', '#3a3c42'], ['#3f6a4a', '#5a4a3a']],
  camper: [['#e9e7e0', '#7f8c99'], ['#e9e7e0', '#a8653f'], ['#e2ddd0', '#54708a']] };
// People: their tops, trousers, hair, and skin by land from light to dark.
const TOPS = ['#b8342c', '#e0b42f', '#2f5f9f', '#e6e4dd', '#4b4f59', '#3f8a5a', '#d9722f', '#7fa8cc', '#8a3f6a', '#c9c3b4', '#5a6a4a', '#f0e6c8', '#4a5a7a', '#c76a7a'];
const BOTTOMS = ['#3b4658', '#2c2e33', '#5d6268', '#8f7f66', '#4d5d78', '#b5a688', '#3f4a3c'],
  SKIRTS = ['#3b4658', '#7a3040', '#c9b994', '#4f6b5a', '#2c2e33', '#9a5a6a', '#d8d2c2'], HAIR = ['#2a211c', '#45322a', '#75573c', '#a88a5c', '#8e8a84', '#1f1a18', '#5a3a28'];
const SKIN = ['#e3b697', '#dba884', '#cd9670', '#b07a56', '#7d5238', '#573726'], DARK = { RW: 4, ZA: 2, BR: 1.6, CO: 1.4, IN: 2.4 };
// The flags people wave: of the land, its three bands from the top, or in one of the race's colours.
const FLAGS = { NL: ['#ae1c28', '#f2f0ea', '#21468b'], LU: ['#c8313e', '#f2f0ea', '#3f8fc4'], DE: ['#222222', '#b9202c', '#e0b33a'], AT: ['#c8313e', '#f2f0ea', '#c8313e'],
  ES: ['#a8202a', '#e6b52f', '#a8202a'], CO: ['#e6c12f', '#2a4b8d', '#b9202c'], LT: ['#e0b32f', '#2f6a44', '#a82a2f'], AR: ['#7fb2d9', '#f2f0ea', '#7fb2d9'] };
const RACES = [['#e0b32f', '#e0b32f', '#e0b32f'], ['#f2f0ea', '#c8313e', '#f2f0ea'], ['#2f5f9f', '#f2f0ea', '#2f5f9f'],
  ['#c8313e', '#c8313e', '#c8313e'], ['#3f8a5a', '#f2f0ea', '#3f8a5a']];
const UMBRELLAS = ['#3a4a63', '#45484f', '#8f2f2c', '#3f6f5a', '#2f5f97', '#d0a63a', '#55585e'];
// The race's colours: the boards on the barriers, and the arch.
const RACE = ['#3f74ad', '#dcae35'];

const numbers = new Map();
// '#rrggbb' as one number, its bytes red, green, blue, 255 in the memory of the GPU.
const packed = c => { let v = numbers.get(c); if (v === undefined) numbers.set(c,
  (v = (parseInt(c.slice(5, 7), 16) << 16 | parseInt(c.slice(3, 5), 16) << 8 | parseInt(c.slice(1, 3), 16) | 0xff000000) >>> 0)); return v; };
const one = (list, u) => list[Math.floor((u % 1) * list.length)];

// How one looks: [has (HAS), [a, b, c, d]], by its seed; covered: it is cold, or it rains.
function looks(kind, seed, land, covered) {
  const u = k => (seed * 977.13 * k) % 1;
  if (FOLK.includes(kind)) {
    const dark = DARK[land] || 0, skin = SKIN[Math.min(SKIN.length - 1, Math.floor(dark + u(3) * (dark ? 2 : 2.7)))],
      long = u(5) < (kind === 'person' ? 0.05 : kind === 'child' ? 0.4 : 0.6), warm = u(7);
    return [(u(11) < 0.3 ? HAS.hat : 0) + (long ? HAS.long : 0) + (!long && u(23) < (kind === 'person' ? 0.25 : 0.55) ? HAS.horns : 0)
      + (covered ? 0 : (warm < 0.55 ? HAS.shins : 0) + (warm < 0.7 ? HAS.sleeves : 0)),
      [one(TOPS, u(13)), one(kind === 'skirt' ? SKIRTS : BOTTOMS, u(17)), skin, dark > 2 ? HAIR[5] : one(HAIR, u(19))]];
  }
  if (PAIRS[kind]) { const [a, b] = one(PAIRS[kind], u(3)); return [0, [a, b, kind === 'moto' ? one(['#d6d4cc', '#a8322a', '#3a3c42'], u(5)) : a, b]]; }
  if (kind === 'flag') { const [a, b, c] = FLAGS[land] && u(5) < 0.7 ? FLAGS[land] : one(RACES, u(7)); return [0, [a, b, c, a]]; }
  if (kind === 'umbrella') return [0, [one(UMBRELLAS, u(23)), '#ffffff', '#ffffff', '#ffffff']];
  if (kind === 'barrier' || kind === 'arch') return [0, [...RACE, ...RACE]];
  const c = COATS[kind];
  if (!c) { const a = one(kind === 'van' ? VANS : PAINT, u(3)); return [0, [a, ...country(land).plates, a]]; }
  const [a, b, d = b] = one(c.of, u(3));
  return [HAS.horns * (kind === 'deer' ? u(5) < 0.4 : true) + (u(7) < (c.lies || 0) ? HAS.lies : 0), [a, b, d, d]];
}

// Of whom a person along the road (engine/actors.js) has the build, and its size over that: a small one is a child, of the others half
// are women, some in a skirt while it is warm.
export function buildOf({ size, seed }, covered) {
  const u = (seed * 617.31) % 1;
  return size < 0.8 ? ['child', size / 0.66] : [u < 0.5 ? 'person' : u < 0.8 || covered ? 'woman' : 'skirt', size];
}

// ---------- drawing them ----------

export class Actors {
  // program(vs, fs): makes one ({p, u}); shaded: with the sun's shadows; cold: the season is. land: the world's country, once it is known.
  constructor(gl, program, shaded, cold) {
    Object.assign(this, { gl, land: '', cold });
    this.programs = [program(ACTOR_VS, ACTOR_FS.replace(SUNLIT, OPEN)), ...(shaded ? [program(ACTOR_VS, ACTOR_FS)] : [])];
    if (shaded) this.cast = program(ACTOR_VS, DEPTH_FS);
    this.foot = program(FOOT_VS, FOOT_FS);
    this.models = new Map();
    this.reaches = [];
    this.ahead = [];
    this.coming = []; // the cars on our road near by, as the last picture had them: the riders make room for them
    this.parts = new Map();
    this.up = new Map(); // the flocks that flew up: since when, by this.time
    // Who is drawn: what stands still, looked for again now and then; what
    // moves, for each picture; and what throws a shadow though it is out of sight.
    this.still = this.#batch();
    this.moving = this.#batch();
    this.movers = []; // where each is who moves now, for the sun's map (shadows.js's closest)
    this.near = this.#batch();
  }

  #batch() { const { gl } = this; return { buffer: gl.createBuffer(), feet: gl.createBuffer(), footVao: gl.createVertexArray(), vaos: new Map(), runs: [], n: 0 }; }

  // The model of kind number k at a level, on the GPU: made when first asked for.
  #model(k, level) {
    const key = k * LEVELS + level;
    if (!this.models.has(key)) {
      const { gl } = this, m = modelOf(SHAPES[k], level), { data, idx } = indexed(m.data, CORNER), shape = gl.createBuffer(), corners = gl.createBuffer();
      gl.bindVertexArray(null);
      gl.bindBuffer(gl.ARRAY_BUFFER, shape);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, corners);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
      // Where it touches the ground, half as long and as wide: its patch.
      let foot = [0, 0];
      for (let i = 0; i < m.data.length; i += CORNER) if (m.data[i + 2] < 0.3 * m.tall) foot = [Math.max(foot[0], Math.abs(m.data[i + 1])), Math.max(foot[1], Math.abs(m.data[i]))];
      if (/^(fly|umbrella|flag|arch|barrier)/.test(SHAPES[k])) foot = null;
      this.models.set(key, { ...m, data: null, shape, corners, n: idx.length, k, kind: SHAPES[k], coat: COATS[SHAPES[k]] || {}, foot,
        car: new Float32Array(drawnOn(SHAPES[k]) || CAR_N) });
    }
    return this.models.get(key);
  }

  // One's numbers into the row at o of a Float32Array and the same as Uint32Array.
  #row(f, u, o, kind, x, y, z, size, dir, seed, extra, [lx, ly, there, road], wet) {
    const [has, colours] = looks(kind, seed, this.land, wet || this.cold);
    f.set([x, y, z, size, dir, seed, has, extra, lx, ly, there, road], o);
    colours.forEach((c, i) => { u[o + 12 + i] = packed(c); });
  }

  // A piece of the world, and who is there (engine/scenery.js's life).
  add(key, life) {
    this.parts.set(key, { life, dry: null, wet: null });
    this.seen = null;
    // The models it will ask for, made one a picture, before they come in sight.
    const kinds = new Set([...life.still.map(a => a.kind), ...life.ways.flatMap(w => Object.keys(w.kinds)), ...life.birds.map(b => `fly ${b.bird}`),
      ...(life.flocks.length ? ['crow', 'fly crow'] : [])]);
    if (kinds.delete('person')) for (const k of FOLK) kinds.add(k);
    this.ahead = [...kinds].flatMap(k => [0, 1, 2].map(l => [SHAPES.indexOf(k), l]));
  }

  // Its rows {rows, kinds, big} of what stands still, when it is dry or, half of the people under an umbrella, when it rains.
  #stood(part, rains) {
    const name = rains ? 'wet' : 'dry';
    return (part[name] ||= this.#rows(part, rains));
  }

  #rows({ life }, wet) {
    const list = [];
    for (const a of life.still) {
      const dry = !wet || a.kind !== 'person' || (a.seed * 531.7) % 1 > 0.55;
      // In the dry some of who cheers has a flag.
      const flag = dry && a.pose === 'cheer' && a.size > 0.8 && (a.seed * 313.7) % 1 < 0.22;
      list.push(dry && !flag ? a : { ...a, pose: 'hold' });
      if (!dry || flag) list.push({ ...a, kind: flag ? 'flag' : 'umbrella' });
    }
    const all = list.length + life.fences.length + life.gates.length, f = new Float32Array(all * ROW), u = new Uint32Array(f.buffer), kinds = new Uint8Array(all),
      big = new Float32Array(all);
    let n = 0;
    const put = (kind, a, size, extra, lean) => {
      const k = SHAPES.indexOf(kind);
      if (k < 0) return;
      this.#row(f, u, n * ROW, kind, a.x, a.y, a.z, size, a.dir, a.seed ?? 0, extra, lean, wet);
      kinds[n] = k;
      big[n++] = size;
    };
    for (const a of list) {
      const { lean: [lx, ly] = [0, 0] } = a; // a person stands upright
      const [kind, size] = a.kind === 'person' ? buildOf(a, wet || this.cold) : [a.kind, a.size];
      put(kind, a, size, a.pose ? POSES.indexOf(a.pose) : 0, [lx * EX, ly * EX, 1, 0]);
    }
    for (const a of life.fences) put('barrier', a, 1, 0, [0, 0, 1, 0]);
    for (const a of life.gates) put('arch', a, 1, a.w / 2, [0, 0, 1, 0]);
    return { rows: f.subarray(0, n * ROW), kinds: kinds.subarray(0, n), big: big.subarray(0, n) };
  }

  drop(key) { this.parts.delete(key); this.seen = null; }

  // How far off kind number k is drawn in full, less so and at all, m for one of its full size, by the detail.
  #reach(k, detail) {
    const key = k * REACH.length + detail;
    if (!this.reaches[key]) { const big = bigOf(SHAPES[k], this.#model(k, 1)); this.reaches[key] = REACH[detail].map(r => r * big); }
    return this.reaches[key];
  }

  // Rows into a batch: list: [{rows (Float32Array), kinds, big}], of each those `level` gives one: 0..2, or -1.
  #fill(batch, list, level) {
    const { gl } = this, count = new Map(), picks = [];
    for (const p of list) for (let i = 0; i < p.kinds.length; i++) {
      const l = level(p.rows[i * ROW] , p.rows[i * ROW + 1], p.kinds[i], p.big[i]);
      if (l < 0) continue;
      const key = p.kinds[i] * LEVELS + l;
      picks.push(key, p, i);
      count.set(key, (count.get(key) || 0) + 1);
    }
    let first = 0;
    batch.runs = [...count].sort((a, b) => a[0] - b[0]).map(([key, n]) => { const r = { key, first, n, at: first }; first += n; return r; });
    batch.n = first;
    if (!first) return;
    const data = new Float32Array(first * ROW), feet = new Float32Array(first * FOOT), by = new Map(batch.runs.map(r => [r.key, r]));
    let q = 0;
    for (let k = 0; k < picks.length; k += 3) {
      const [key, p, i] = [picks[k], picks[k + 1], picks[k + 2]], r = by.get(key), row = p.rows.subarray(i * ROW, (i + 1) * ROW),
        m = this.#model(Math.floor(key / LEVELS), key % LEVELS);
      data.set(row, r.at++ * ROW);
      if (m.foot) { feet.set(row.subarray(0, 12), q * FOOT); feet.set([...m.foot, m.coat.grazes ? m.walks : 0, m.coat.swims ? 1 : 0], q++ * FOOT + 12); }
    }
    batch.feetN = q;
    gl.bindBuffer(gl.ARRAY_BUFFER, batch.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, batch.feet);
    gl.bufferData(gl.ARRAY_BUFFER, feet.subarray(0, q * FOOT), gl.DYNAMIC_DRAW);
    for (const r of batch.runs) this.#vao(batch, r);
    if (!batch.footed) {
      batch.footed = true;
      gl.bindVertexArray(batch.footVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, batch.feet);
      this.#each(3, FOOT, 0);
      gl.enableVertexAttribArray(6);
      gl.vertexAttribPointer(6, 4, gl.FLOAT, false, FOOT * 4, 48);
      gl.vertexAttribDivisor(6, 1);
    }
    gl.bindVertexArray(null);
  }

  // Of the buffer bound the first 12 numbers of each, from the one at `first`, as attributes `at` and on.
  #each(at, row, first) {
    const { gl } = this;
    for (let i = 0; i < 3; i++) {
      gl.enableVertexAttribArray(at + i);
      gl.vertexAttribPointer(at + i, 4, gl.FLOAT, false, row * 4, first * row * 4 + i * 16);
      gl.vertexAttribDivisor(at + i, 1);
    }
  }

  // What a run of a batch reads: its model's corners, and its rows.
  #vao(batch, r) {
    const { gl } = this, m = this.#model(Math.floor(r.key / LEVELS), r.key % LEVELS);
    let v = batch.vaos.get(r.key);
    if (v) gl.bindVertexArray(v);
    else {
      batch.vaos.set(r.key, (v = gl.createVertexArray()));
      gl.bindVertexArray(v);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.corners);
      gl.bindBuffer(gl.ARRAY_BUFFER, m.shape);
      [[3, 0], [3, 3], [4, 6]].forEach(([n, o], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, CORNER * 4, o * 4); });
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, batch.buffer);
    this.#each(3, ROW, r.first);
    for (let i = 0; i < 4; i++) {
      gl.enableVertexAttribArray(6 + i);
      gl.vertexAttribPointer(6 + i, 4, gl.UNSIGNED_BYTE, true, ROW * 4, (r.first * ROW + 12 + i) * 4);
      gl.vertexAttribDivisor(6 + i, 1);
    }
    Object.assign(r, { vao: v, m });
  }

  // Who is in sight of cam, now. s: {clock: the ride's, s; time: s of
  // riding; riders: [{x, y, d, off: m right of the middle of the road}, ...];
  // detail: the world's, less while frames are slow; half: rad from the middle of the picture to its side; shaded; rains}.
  frame(cam, s) {
    const wide = Math.cos(Math.min(3, s.half + TURN + 0.12)), ahead = [Math.sin(cam.yaw), Math.cos(cam.yaw)], was = this.seen;
    const level = (x, y, k, size) => {
      const dx = x - cam.x, dy = y - cam.y, d = Math.hypot(dx, dy);
      if (d > FURTHEST || (d > 20 && dx * ahead[0] + dy * ahead[1] < d * wide)) return -1;
      const reach = this.#reach(k, s.detail), m = d / size;
      return m > reach[2] ? -1 : m < reach[0] ? 0 : m < reach[1] ? 1 : 2;
    };
    if (!was || was.detail !== s.detail || was.shaded !== s.shaded || was.rains !== s.rains || Math.hypot(cam.x - was.x,
      cam.y - was.y) > STEP || Math.abs(Math.sin((cam.yaw - was.yaw) / 2)) > TURN / 2) {
      this.seen = { x: cam.x, y: cam.y, yaw: cam.yaw, detail: s.detail, shaded: s.shaded, rains: s.rains };
      const all = [...this.parts.values()].map(p => this.#stood(p, s.rains));
      this.#fill(this.still, all, level);
      const x0 = cam.x + ahead[0] * 48, y0 = cam.y + ahead[1] * 48;
      if (s.shaded) this.#fill(this.near, all, (x, y) => (Math.abs(x - x0) > 78 || Math.abs(y - y0) > 78 ? -1 : Math.hypot(x - cam.x, y - cam.y) < 26 ? 1 : 2));
    }
    const move = this.#movers(cam, s);
    this.movers = Array.from(move.kinds, (_, i) => [move.rows[i * ROW], move.rows[i * ROW + 1]]);
    this.#fill(this.moving, [move], level);
    while (this.ahead.length) { const [k, l] = this.ahead.pop(); if (!this.models.has(k * LEVELS + l)) { this.#model(k, l); break; } }
  }

  // Who moves, and is anywhere near: the cars on their ways, the flocks that
  // fly up as a rider comes, and the birds that circle.
  #movers(cam, { clock, time, riders }) {
    const rows = [], put = (kind, x, y, z, size, dir, seed, extra, lean) => rows.push([kind, x, y, z, size, dir, seed, extra, lean]);
    this.coming = [];
    for (const [key, { life }] of this.parts) {
      for (const c of driving(life.ways, clock, (x, y) => Math.abs(x - cam.x) < 420 && Math.abs(y - cam.y) < 420)) {
        const [up, over] = [c.up * EX, c.over * EX], [s, k] = [Math.sin(c.dir), Math.cos(c.dir)], way = life.ways[c.way];
        const [to, there] = way.field ? [0, 1] : aside(c, riders, Math.sign(c.off) || 1);
        if (c.d !== null) this.coming.push(c);
        if (there) put(c.kind, c.x + k * to, c.y - s * to, c.z + c.over * to, 1, c.dir, c.seed, c.gone % 1e4,
          [up * s + over * k, up * k - over * s, c.fade * there, way.field ? 0 : 1]);
      }
      for (const [i, f] of life.flocks.entries()) {
        const far = Math.hypot(f.x - cam.x, f.y - cam.y), name = `${key} ${i}`;
        if (far > 260) { this.up.delete(name); continue; }
        if (!this.up.has(name) && riders.some(({ x, y }) => startles(f, x, y))) this.up.set(name, time);
        const t = this.up.has(name) ? time - this.up.get(name) : 0;
        if (t > GONE) continue;
        for (let q = 0; q < f.n; q++) {
          const [x, y, up, flap] = bird(f, q, t), [x1, y1] = up ? bird(f, q, t + 0.1) : [];
          if (up > 0.02) put('fly crow', x, y, f.z + (up + 0.15) / EX, 1, Math.atan2(x1 - x, y1 - y), f.seed + q * 0.13, flap, [0, 0, Math.min(1, (GONE - t) / 2), 0]);
          else put('crow', x, y, f.z, 1, f.seed * 9 + q * 2.4, (f.seed + q * 0.131) % 1, 0, [0, 0, 1, 0]);
        }
      }
      for (const b of life.birds) {
        if (Math.hypot(b.x - cam.x, b.y - cam.y) > 480) continue;
        for (let q = 0; q < b.n; q++) {
          const own = (b.seed * 7 + q * 0.37) % 1, a = b.way * 2 * Math.PI * (clock % (b.turn * 1000)) / b.turn + q * 2.4 + b.seed * 6, r = b.wide * (0.75 + 0.4 * own);
          const beats = Math.max(0, Math.sin(clock % 6283 * (b.bird === 'gull' ? 0.9 : 0.35) + own * 20) - (b.bird === 'gull' ? 0.1 : 0.8)) * 2.4;
          // It leans into its turn.
          put(`fly ${b.bird}`, b.x + Math.cos(a) * r, b.y + Math.sin(a) * r, b.z + (b.over + 5 * own + 2 * Math.sin(a * 0.5)) / EX, 1, b.way > 0 ? -a : Math.PI - a, own,
            Math.min(1, beats) * Math.sin(clock % 6283 * (b.bird === 'gull' ? 11 : 7)), [0.3 * Math.cos(a), 0.3 * Math.sin(a), 1, 0]);
        }
      }
    }
    const f = new Float32Array(rows.length * ROW), u = new Uint32Array(f.buffer), kinds = new Uint8Array(rows.length), big = new Float32Array(rows.length).fill(1);
    rows.forEach((r, i) => { kinds[i] = SHAPES.indexOf(r[0]); this.#row(f, u, i * ROW, ...r); });
    return { rows: f, kinds, big };
  }

  // Draws them. use(program): makes it the one in use, as the world has it.
  // What: 0 or 1: as seen, without or with shadows; 'near' or 'moving': as the sun sees that batch.
  // Gives [triangles, draws].
  draw(use, what) {
    const { gl } = this, sun = typeof what === 'string', prog = sun ? this.cast : this.programs[what], { u } = prog;
    let tris = 0, draws = 0;
    use(prog);
    // One that comes or goes covers a part of each pixel: it fades, at its full size.
    if (!sun) gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    for (const b of sun ? [this[what]] : [this.still, this.moving]) for (const { vao, m, n } of b.runs) {
      const { coat } = m, folk = FOLK.includes(m.kind), far = Math.min(FURTHEST, this.#reach(m.k, this.seen.detail)[2]);
      gl.bindVertexArray(vao);
      gl.uniform4f(u.uHead, ...m.head);
      // An animal grazes; -1: a person, 0: what does neither.
      gl.uniform4f(u.uWays, m.walks, folk ? -1 : coat.grazes || 0, coat.swims ? 1 : 0, m.belly);
      gl.uniform1f(u.uTall, m.tall);
      gl.uniform1f(u.uFar, sun ? 1e6 : far);
      if (!sun) {
        gl.uniform1i(u.uCoat, coat.coat || 0);
        gl.uniform4fv(u.uCar, m.car);
        gl.uniform1f(u.uShines, coat.coat || coat.of || m.kind === 'umbrella' || m.kind === 'flag' ? 0 : 0.75);
        gl.uniform1f(u.uThrough, m.kind.startsWith('fly') ? 0.6 : 0);
      }
      gl.drawElementsInstanced(gl.TRIANGLES, m.n, gl.UNSIGNED_SHORT, 0, n);
      tris += m.tris * n;
      draws++;
    }
    gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    gl.bindVertexArray(null);
    return [tris, draws];
  }

  // The dim patches under them; the world has blending on.
  feet(use) {
    const { gl } = this;
    let draws = 0;
    use(this.foot);
    gl.uniform1f(this.foot.u.uFar, 160);
    for (const b of [this.still, this.moving]) if (b.runs.length && b.feetN) {
      gl.bindVertexArray(b.footVao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, b.feetN);
      draws++;
    }
    gl.bindVertexArray(null);
    return draws;
  }

  close() {
    const { gl } = this;
    for (const m of this.models.values()) for (const b of [m.shape, m.corners]) gl.deleteBuffer(b);
    for (const b of [this.still, this.moving, this.near]) {
      gl.deleteBuffer(b.buffer);
      gl.deleteBuffer(b.feet);
      for (const v of [b.footVao, ...b.vaos.values()]) gl.deleteVertexArray(v);
    }
    this.parts.clear();
  }
}
