// What the 3D world is made of, one by one, for who looks it through
// (screens/review.js): each a piece of a flat world of its own, built as every
// world is (engine/scenery.js), in which it stands alone. What there is comes
// from the tables of the parts of the app that draw it, so a new or a changed
// one is here by itself. No DOM: a worker builds them (exhibit-worker.js), and
// the tests.
import { FITS, FIT, OPENINGS, STUFFS } from '../engine/fittings.js';
import { BIG, BLIND, CHURCHES, FARM, PITCHED } from '../engine/house.js';
import { DESIGNS } from '../engine/kit.js';
import { DRAW, LANDMARKS, pier } from '../engine/landmarks.js';
import { Grid, raise } from '../engine/scenery.js';
import { HANGS, along, hash, hex, thing } from '../engine/things.js';
import { KIND, LOW, TREES } from '../engine/world/kinds.js';
import { PITCH, PLANTS, SHEETS } from '../engine/world/land.js';
import { EX, M } from '../engine/world/levels.js';
import { packWorld } from '../engine/world/pack.js';
import { SIZE, putSign } from '../engine/world/signs.js';
import { FOLK, SHAPES, modelOf } from './models3d.js';
import { MODES } from './rider3d.js';
import { POSES } from './shaders/actors.js';

// The stage: grass, flat, with a road north over x = 0. What stands on it, stands at (x, MID), m, its face to the road.
const LONG = 600, STEP = 10, X = 40, WIDE = 180; // WIDE: the x of what is as large as a tower
export const MID = 300;
const SOUTH_WEST = 1.25 * Math.PI, FACING = 1.5 * Math.PI; // rad from the north; as things.js's dir
const kinds = f => [...new Set([...f.toString().matchAll(/case '([^']+)'/g)].map(m => m[1]))]; // of a function that is one switch of them: its table

// How large a building is of which only the kind is known: length, width and height, m.
const sizeOf = kind => (CHURCHES.has(kind) ? [28, 12, 9] : BIG.has(kind) || kind === 'apartments' || kind === 'hotel' ? [32, 16, 12] : FARM.has(kind) ? [22, 12, 7]
  : BLIND.has(kind) ? [7, 4, 2.8] : kind === 'windmill' ? [9, 9, 14] : [11, 8.5, 6]);
const house = (kind, { roof = '', more = {}, size = sizeOf(kind) } = {}) => ({ x: X, apart: size[0] + 8,
  map: (x, y) => ({ houses: [[x, y, size[0], size[1], Math.PI / 2, size[2], roof, kind, more]] }) });
const model = k => modelOf(k, 0);
const small = PLANTS.concat(LOW);

// The groups, each {names, of(name)}: what one of them is, {x: where it stands (0: on the road), apart: m between two of them, and how
// it comes there: map(x, y): what the map has there; put(W, x, y, i): what is drawn there, on the world as it is raised (i: the how
// manieth); or rider: of a picture's}.
export const GROUPS = {
  trees: { names: TREES.filter(k => !LOW.includes(k)), of: kind => ({ x: X, apart: KIND[kind].tall * Math.max(0.5, 2.1 * KIND[kind].wide),
    put: (W, x, y, i) => grow(W, kind, x, y, KIND[kind].tall * (i ? 0.72 + 0.56 * hash(i) : 1), i) }) },
  // So many of them that they stand as they do in a field or a verge.
  plants: { names: small, of: kind => ({ x: X, apart: 0, put: (W, x, y, i) => {
    const size = KIND[kind]?.tall || 1, gap = size * (KIND[kind] ? 1.3 * KIND[kind].wide : 0.55);
    if (!i) grow(W, kind, x, y, size, 0);
    else for (let k = 0; k < 6 * i; k++) {
      const a = (k * Math.PI) / (3 * i), out = gap * i * (0.85 + 0.3 * hash(k + 9 * i));
      grow(W, kind, x + out * Math.cos(a), y + out * Math.sin(a), size * (0.8 + 0.4 * hash(k + i)), i * 40 + k);
    }
  } }) },
  life: { names: [...SHAPES, ...POSES.map(p => `${FOLK[0]}, ${p}`)], of: name => {
    const [kind, pose] = name.split(', '), { long, wide } = model(kind);
    return { x: X, apart: 2.4 * Math.max(long, wide) + (kind === 'arch' ? 9 : 0.3), put: (W, x, y, i) => {
      const at = { kind, x, y, z: kind.startsWith('fly ') ? 3 : 0.02, dir: kind === 'arch' || kind === 'barrier' ? 0 : SOUTH_WEST, size: 1, seed: hash(i * 7.3 + 1), pose };
      if (kind === 'arch') W.life.gates.push({ ...at, dir: Math.PI / 2, w: 7 }); else W.life[kind === 'barrier' ? 'fences' : 'still'].push(at);
    } };
  } },
  street: { names: kinds(thing), of: kind => ({ x: X, apart: 14, put: (W, x, y) => {
    // One of which the map must say how high it is, is some 40 m.
    const full = count(W);
    for (const ht of [0, 40]) if (count(W) === full) thing(W.ctx, kind, x, y, -0.05, ht, 1, 0, FACING);
  } }) },
  lines: { names: kinds(along), of: kind => {
    const hangs = kind in HANGS, step = kind === 'power_line' ? 160 : hangs ? 45 : 3, n = hangs ? 1 : 3;
    return { x: hangs ? WIDE : X, apart: 0, put: (W, x, y, i) => { if (!i) along(W.ctx, kind, Array.from({ length: 2 * n + 1 }, (_, k) => [x, y + (k - n) * step, -0.1]), 0); } };
  } },
  houses: { names: ['house', 'row', 'apartments', 'hotel', 'shop', 'cafe', 'windmill', ...CHURCHES, ...FARM, ...BIG, ...BLIND], of: kind => (
    kind === 'row' ? house('', { size: [42, 9, 6] }) : kind === 'shop' || kind === 'cafe' ? house('', { more: { use: kind } }) : house(kind === 'house' ? '' : kind)) },
  roofs: { names: [...PITCHED, 'skillion', 'flat'], of: roof => house('', { roof }) },
  landmarks: { names: [...Object.keys(DRAW), 'pier'], of: how => ({ x: WIDE, apart: 0, put: (W, x, y, i) => {
    const D = { P: W.penAt(x, y, 'near', 0), F: W.fitAt(x, y, 0) };
    if (i) return;
    if (how === 'pier') pier(D, { x, y, l: 9, w: 11, ang: Math.PI / 2, z0: 0, zr: 6, side: 1, next: null });
    else DRAW[how](D, { x, y, z0: 0, ang: FACING, rise: () => 0, text: LANDMARKS.find(l => l.draw === how)?.text });
  } }) },
  signs: { names: ['town', ...Object.keys(SIZE)], of: look => ({ x: X, apart: 3, put: (W, x, y, i) => {
    const says = look === 'town' ? { kind: 'town', name: 'Velovous' } : look === 'km' ? { kind: 'km', left: 5 - i, grade: 7.4 }
      : { kind: 'bend', look, n: 7 + i, ele: 1210, turn: i % 2 ? -1 : 1 };
    putSign(W, W.signs, { x, y, z: 0, dir: Math.PI / 2, ...says });
  } }) },
  openings: { names: OPENINGS, of: what => ({ x: X, apart: 4, put: ({ fitAt }, x, y) => {
    const F = fitAt(x, y, 0), wall = hex('#dcd4c2');
    F.box(x + 0.2, y, 0, 3, 0.4, 3, Math.PI / 2, wall, wall, { small: false });
    F.open(x, y, 0.45, [0, -1], 1.5, 2, { what, frame: hex('#efebe0'), leaf: hex('#4a6b4c'), wall });
  } }) },
  stuffs: { names: STUFFS, of: of => ({ x: X, apart: 3, put: ({ fitAt }, x, y) => {
    fitAt(x, y, 0).box(x, y, 0.1, 1.6, 1.6, 1.6, 0.3, hex('#b8a58a'), hex('#b8a58a'), { of, small: false });
  } }) },
  riders: { names: [...DESIGNS, ...Object.keys(MODES)], of: name => ({ x: 0, rider: {
    name: '', color: '#1f6feb', kit: { design: 1 + Math.max(0, DESIGNS.indexOf(name)), second: 11 }, ...(name in MODES ? { [name]: 1 } : {}) } }) },
};
export const exhibits = () => Object.entries(GROUPS).flatMap(([group, { names }]) => [...new Set(names)].map(name => ({ group, name })));

// One tree or plant, in a colour the season gives it.
function grow({ now, plantAt }, kind, x, y, size, seed) {
  const own = now.leaf[kind], c = own ? own[Math.floor(hash(seed * 3.1) * own.length)] : SHEETS.find(s => s.name === kind)?.plain || [122, 142, 75];
  plantAt(kind, x, y, -0.05, size, c, hash(seed * 7.3) * Math.PI * 2);
}
// How much is drawn so far: corners, fittings and plants.
const count = W => [...W.blocks.values()].reduce((n, b) => n + Object.values(b.m).reduce((s, m) => s + m.nv, 0) + Object.values(b.fits).reduce((s, f) => s + f.n, 0), 0);

// The route over the stage.
export const LAT = 45, LON = 6;
const n = LONG / STEP + 1;
export const ROUTE = { n, step: STEP, total: LONG, loop: false, lat: Array.from({ length: n }, (_, i) => LAT + (i * STEP) / M), lon: Array(n).fill(LON),
  ele: Array(n).fill(0), grade: Array(n).fill(0) };
const flat = (x0, y1, cell, w, h, v, of = Float32Array) => new Grid({ x0, y1, cell, w, h }, new of(w * h).fill(v));
const stage = () => ({ id: 'stage', lat0: LAT, lon0: LON, near: flat(-300, 800, 10, 90, 100, 0), cls: flat(-300, 800, 5, 180, 200, PITCH, Uint8Array),
  far: Object.assign(flat(-6000, 6300, 200, 60, 60, 0), { cls: flat(-6000, 6300, 200, 60, 60, PITCH, Uint8Array) }), view: null,
  houses: [], trees: [], roads: [], own: Array(n).fill(['unclassified', null]) });

// The world of one ({group, name}), many of it beside each other, as scenery.js's build gives it, and look: the box it stands in, m as
// drawn, {at: its middle, half: half its sides}; null where nothing is drawn, as of what is only drawn with something else.
// style and land: the region and the country (looks.js); season; detail.
export function show({ group, name }, { style, land, season = 'summer', detail = 1, many = 1 }) {
  const { x, apart = 0, map, put, rider } = GROUPS[group].of(name), world = { ...stage(), style, land };
  const spots = Array.from({ length: many }, (_, i) => MID + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * apart);
  for (const y of map ? spots : []) for (const [k, list] of Object.entries(map(x, y))) world[k] = [...world[k], ...list];
  const W = raise(world, ROUTE, { detail, sky: { season, lat: LAT } });
  W.life = { still: [], fences: [], gates: [], ways: [], flocks: [], birds: [], near: [] };
  if (put) spots.forEach((y, i) => put(W, x, y, i));
  const out = packWorld(W);
  return { ...out, look: rider ? { at: [0, MID, 0.95], half: [0.3, 0.85, 0.95] } : boxOf(out, x) };
}

// The box round all that stands about x on the stage, but for what grows by the road.
function boxOf({ pos, fits, trees, life, signs }, x) {
  const lo = [Infinity, Infinity, 0], hi = [-Infinity, -Infinity, -Infinity], room = x - 16;
  const add = (a, b, c, wide, tall = 0, deep = wide) => {
    if (Math.abs(a - x) > room) return;
    [[a, wide], [b, deep]].forEach(([v, by], i) => { lo[i] = Math.min(lo[i], v - by); hi[i] = Math.max(hi[i], v + by); });
    hi[2] = Math.max(hi[2], c + tall);
  };
  for (let i = 0; i < pos.length; i += 3) if (pos[i + 2] > 0.02) add(pos[i], pos[i + 1], pos[i + 2] * EX, 0);
  for (const kind of FITS) {
    const f = new Float32Array(fits[kind].buffer), s = new Uint16Array(fits[kind].buffer);
    for (let i = 0; i < fits[kind].length; i += FIT) {
      const [l, w, h] = [6, 7, 8].map(k => s[i / 2 + k] / 200), turn = (s[i / 2 + 9] / 32768) * Math.PI, [c, d] = [Math.abs(Math.cos(turn)), Math.abs(Math.sin(turn))];
      const lies = s[i / 2 + 14] % 32768 > 0; // tilted: its far end is not looked for, others stand there
      add(f[i / 4], f[i / 4 + 1], f[i / 4 + 2] * EX, lies ? w / 2 : (l * c + w * d) / 2, lies ? 0 : h, lies ? w / 2 : (l * d + w * c) / 2);
    }
  }
  for (const [kind, a] of Object.entries(trees)) for (let i = 0; i < a.length; i += 8) if (!PLANTS.includes(kind) || Math.abs(a[i] - x) < 8) {
    add(a[i], a[i + 1], a[i + 2] * EX, a[i + 3] * (KIND[kind]?.wide ?? 0.4), a[i + 3]);
  }
  for (const a of [...life.still, ...life.fences]) { const m = model(a.kind); add(a.x, a.y, a.z * EX, Math.max(m.long, m.wide), m.tall); }
  for (const g of life.gates) add(g.x, g.y, 0, g.w / 2 + 1, 5.6);
  for (const g of signs) add(g.x, g.y, g.size[2], g.size[0] / 2, g.size[1]);
  return hi[2] > -Infinity ? { at: lo.map((v, i) => (v + hi[i]) / 2), half: lo.map((v, i) => (hi[i] - v) / 2) } : null;
}
