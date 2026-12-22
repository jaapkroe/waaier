// The world along a route, built once and from then on only drawn: the
// ground, the road and what stands beside it, as triangles for the GPU
// (view/world3d.js). From a route's surroundings, baked beforehand
// (engine/bake.js). No DOM: a worker runs it, and the
// tests.
//
// The camera never leaves the road, so the ground can be fine near the road
// and coarse away from it, once, instead of anew for every frame: tiles of
// 160 m, of 10 m cells near the road and of 80 m ones far from it. A tile
// hangs a skirt from its edges, so no gap shows where it meets a coarser one.
import { actors } from './actors.js';
import { BASE, PATH, country, region } from './looks.js';
import { at, place, turn } from './route.js';
import { LUMA, seasonal, snowLine } from './sky.js';
import { DETAIL, Pen, along, colourOf, house, lamp, part, thing } from './things.js';
import { kerbs, mainOf, rankOf, wayOut } from './junction.js';
import { pattern } from './lines.js';
import { band, covers, outside, pave, shape } from './paving.js';

const M = 111195.08;  // m to a degree of latitude, as the bake has it
export const EX = 1.25; // heights are drawn this much bigger: slopes look flat on a screen
export const EARTH = 6371000 / (1 - 0.13); // m: the earth's radius as light bends round it; d m off lies d² / 2·EARTH lower
export const TILE = 16; // cells of the height grid to a tile's side
const BLOCK = 8;      // tiles to a block's side: what is left out, or drawn, at once
const FAR_BLOCK = 6400; // m: the far ground's blocks
const VIEW_BLOCK = 25600; // m: the far view's
const ROAD_STEP = 2.5;  // m between the road's cross-sections
const MIN_PIECE = 20;  // m: a scrap of a side road left between cuts is not drawn
const LINES = 150;     // m from ours: further, another road's lines and a railway's rails are thinner than a pixel, and not drawn
const RAIL_CLEAR = 4;  // m a railway's bridge over our road stands clear of it
const RAIL_GRADE = 30; // the railway beside it climbs 1 m in this many
const RAIL_DECK = [4.4, 1.2]; // m wide and deep, a railway's bridge: a girder of steel
const JOIN = 8;        // m at most between a road on a bridge and its deck so far, at the map's widths: on the same deck
const DECO = 320;     // m: the side of the small blocks of what is drawn only near
// How far a thing on the map reaches from its point, m: kept that far off the road.
const REACH = { aerialway_station: 7.5, water_tower: 5, wind_turbine: 3, lighthouse: 3, communication_tower: 3, bus_stop: 1.5, fountain: 2.5 };
// What each level of detail (things.js's DETAIL) draws: the houses nearest
// the route, so many; out to how far from the route the map's other roads
// and its streams, windows and doors, chimneys and dormers, street
// furniture, and what is drawn only near (deco).
export const DETAILS = [
  { houses: 3000, roads: 400, glass: 0, fine: 0, furniture: 0, deco: 0, life: 0.35 },
  { houses: 6000, roads: 600, glass: 220, fine: 120, furniture: 150, deco: 450, life: 0.8 },
  { houses: 12000, roads: 1200, glass: 450, fine: 300, furniture: 280, deco: 800, life: 1 },
];
export { DETAIL };
export const KINDS = ['road', 'mark', 'near', 'far']; // the meshes of a block, in the order drawn
// Trees, in groves of GROVE m: those near the camera in full, the others
// plainer (view/world3d.js), as a grove is near or far.
export const TREES = ['pine', 'broad', 'fir', 'poplar', 'birch', 'willow', 'fruit', 'bush'];
const GROVE = 400;

const [GRASS, FARM, MEADOW, FOREST, HEATH, SAND, ROCK, TOWN, WATER, SEA, SNOW, WET, ORCHARD, PAVED, PARK, SCRUB, CEMETERY, PITCH, VINEYARD] = [...Array(19).keys()];
// The colours of a road of dirt, and of one unpaved.
const LOOSE = { dirt: '#a8916d', unpaved: '#b29c7a' };
// m: the ground's photos' tiles fit this a whole number of times, by which
// the place they are laid from moves with the camera (view/shaders/ground.js).
export const ORIGIN = 512;
// What the ground and the roads are of (docs/world3d.md, "Materials"): of
// each a picture (generate/textures.py makes them), size m to a side, a
// whole part of ORIGIN; lands: the kinds of land of it;
// shine: how much of the sky it shows when wet, 0 to 1; dark: how much
// darker the rain makes it, 0 to 1; under: the land's
// colour is that of what stands over it (a wood's crowns, a vineyard's
// vines), so its picture takes only how light that is; plain: the colour of
// the road where nothing changes it, which its picture shows (of the land's:
// its colour in summer, set below). Each corner of the ground and the roads
// has its material, and 1, beside its colour; 0: none (water, walls); a
// house's face what it is made of (things.js's FRONTS).
export const MATERIALS = [
  { name: 'grass', size: 1.28, lands: [GRASS, PARK, TOWN, ORCHARD, CEMETERY, PITCH], dark: 0.08 },
  { name: 'meadow', size: 1.6, lands: [MEADOW], dark: 0.08 },
  { name: 'field', size: 8, lands: [FARM], dark: 0.15 },
  { name: 'forest', size: 2, lands: [FOREST], under: true, dark: 0.1 },
  { name: 'heath', size: 2, lands: [HEATH, SCRUB], dark: 0.12 },
  { name: 'sand', size: 2, lands: [SAND], dark: 0.3 },
  { name: 'rock', size: 2.56, lands: [ROCK], dark: 0.28 },
  { name: 'snow', size: 3.2, lands: [SNOW] },
  { name: 'marsh', size: 4, lands: [WET], dark: 0.08 },
  { name: 'soil', size: 1.6, lands: [VINEYARD], under: true, dark: 0.3 },
  { name: 'slabs', size: 2, lands: [PAVED], shine: 0.7, dark: 0.32 },
  { name: 'asphalt', size: 1.6, shine: 1, dark: 0.32, plain: BASE.road },
  { name: 'setts', size: 2, shine: 0.7, dark: 0.32, plain: BASE.cobble },
  { name: 'clinkers', size: 2, shine: 0.7, dark: 0.32, plain: '#75655c' },
  { name: 'gravel', size: 1.6, dark: 0.32, plain: BASE.gravel },
  { name: 'dirt', size: 1.6, dark: 0.32, plain: LOOSE.dirt },
  { name: 'verge', size: 1.6, dark: 0.15, plain: BASE.verge },
];
export const materialPicture = m => `textures/${m.name}.webp`;
// The kinds of land that are water, of no material.
export const WATERS = [WATER, SEA];
// The materials (Mesh.v) without a picture: 0 what is but its colour, and
// between MATERIALS' and things.js's FRONT_AT the paint of a road's lines, and water.
export const PAINT_MAT = 30, WATER_MAT = 31;
// Of each material, by name, and of each kind of land: what a corner of it has in its alpha.
const MAT = Object.fromEntries(MATERIALS.map((m, i) => [m.name, i + 1]));
const LAND_MAT = new Uint8Array(VINEYARD + 1);
MATERIALS.forEach((m, i) => { for (const k of m.lands || []) LAND_MAT[k] = i + 1; });
// The classes by the names looks.js gives them.
const CLASS = { grass: GRASS, farm: FARM, meadow: MEADOW, forest: FOREST, heath: HEATH, sand: SAND, rock: ROCK, town: TOWN, wet: WET, orchard: ORCHARD,
  paved: PAVED, park: PARK, scrub: SCRUB, vineyard: VINEYARD };
export const CLASSES = Object.keys(CLASS);
// And every class's name, by its number.
const NAMED = Object.fromEntries(Object.entries({ ...CLASS, water: WATER, sea: SEA, snow: SNOW, cemetery: CEMETERY, pitch: PITCH }).map(([k, v]) => [v, k]));

const hex = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16));
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const hash = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
// 0..1 for a pair of whole numbers: the same each time, and quick.
const hash2 = (a, b) => {
  let h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
// Smooth noise, 0..1, at a scale of s metres.
function noise(x, y, s) {
  const X = x / s, Y = y / s, i = Math.floor(X), j = Math.floor(Y), u = X - i, v = Y - j;
  const f = t => t * t * (3 - 2 * t);
  const a = hash2(i, j), b = hash2(i + 1, j), c = hash2(i, j + 1), d = hash2(i + 1, j + 1);
  return a + (b - a) * f(u) + (c - a) * f(v) + (a - b - c + d) * f(u) * f(v);
}

// Each class of ground: two colours, mixed by noise (FARM: one of five fields).
const GROUND = {
  [GRASS]: ['#6a7a38', '#828b46', 1], [MEADOW]: ['#6a7a38', '#828b46', 1], [PARK]: ['#687c38', '#7a8843', 1],
  [FOREST]: ['#4b5330', '#625c40', 1], [HEATH]: ['#6a6640', '#63504a', 1], [SAND]: ['#cbbb93', '#cbbb93', 0],
  [ROCK]: ['#8b897c', '#a3a096', 1], [TOWN]: ['#74803f', '#85806a', 1], [PAVED]: ['#a7a299', '#a7a299', 0],
  [WATER]: ['#3c5b67', '#3c5b67', 0], [SEA]: ['#31596e', '#3a687b', 1], [SNOW]: ['#eef1f4', '#eef1f4', 0],
  [WET]: ['#707d4c', '#707d4c', 0], [ORCHARD]: ['#72803f', '#72803f', 0], [SCRUB]: ['#626c37', '#76794a', 1],
  [CEMETERY]: ['#6f8045', '#7c8a4e', 0.5], [PITCH]: ['#5f7f39', '#6a8a41', 0.3], [VINEYARD]: ['#64712f', '#8c7a57', 1],
};
for (const k in GROUND) GROUND[k] = [hex(GROUND[k][0]), hex(GROUND[k][1]), GROUND[k][2]];
const FIELDS = ['#93795b', '#5f7c3f', '#858c46', '#6f8040', '#a08763'].map(hex);
// Adds the colour of ground of class k, times wt, to acc: of own (the
// season's and the place's colours), else summer's.
function paint(acc, k, n, wt, own = GROUND, fields = FIELDS) {
  if (k === FARM) { const c = fields[Math.min(4, Math.floor(n * 5))]; acc[0] += c[0] * wt; acc[1] += c[1] * wt; acc[2] += c[2] * wt; return; }
  const [a, b, m] = own[k] || GROUND[k] || GROUND[GRASS];
  const t = n * m;
  for (let i = 0; i < 3; i++) acc[i] += (a[i] + (b[i] - a[i]) * t) * wt;
}
// The colour of land of class k in summer, as [r, g, b], as paint gives it
// on the whole (fields of each crop alike).
const summer = k => {
  const acc = [0, 0, 0];
  for (const n of [0.1, 0.3, 0.5, 0.7, 0.9]) paint(acc, k, n, 0.2);
  return acc.map(Math.round);
};
for (const m of MATERIALS) m.plain = m.plain ? hex(m.plain) : summer(m.lands[0]);

// The leaves of each kind of tree in summer.
const LEAF = {
  broad: ['#647a3e', '#6c8044', '#597038', '#536834', '#68793c'], pine: ['#495a36', '#52643c', '#455532'], fir: ['#3b482a', '#435030', '#364329'],
  poplar: ['#667d3e', '#6e8544'], birch: ['#7f9149', '#88994f', '#788a45'], willow: ['#7b8a55', '#84935d', '#72814e'],
  fruit: ['#667f3e', '#708846', '#5f7638'], bush: ['#54642f', '#5e6e36', '#657238', '#4c5a2a'],
};
// The rows of vines in summer (things.js draws them).
const VINE = '#5c6e2c';
// What loses its leaves in winter: all but the pines and firs.
export const BARE = ['broad', 'poplar', 'birch', 'willow', 'fruit', 'bush'];
// The other seasons, over summer: the ground, the five fields, the leaves
// (in winter the twigs of what is bare) and the vines. Spring: fresh green, a field
// of rapeseed, fruit trees in blossom. Autumn: stubble and ploughed land,
// leaves turning. Winter: dull grass, bare fields, bare woods.
const SEASON = {
  spring: {
    ground: { [GRASS]: ['#7b8f45', '#8c9b53', 0.6], [MEADOW]: ['#7b8f45', '#8c9b53', 0.6], [FOREST]: ['#53602f', '#6e693b', 1], [PARK]: ['#748b3e', '#7e9148', 0],
      [ORCHARD]: ['#8e9860', '#8e9860', 0], [TOWN]: ['#7c8b49', '#858657', 1], [SCRUB]: ['#667337', '#7a804a', 1], [VINEYARD]: ['#6e7b36', '#917f5b', 1] },
    fields: ['#89904c', '#6b8740', '#cfc043', '#977f5e', '#8a8f52'], vine: '#6f8538',
    leaf: { broad: ['#7c8e3f', '#879646', '#72863b', '#8c984a'], birch: ['#92a250', '#9aa756'], poplar: ['#819848', '#889d50'], willow: ['#8e9d58', '#97a45e'],
      fruit: ['#ebe3e5', '#eddde2', '#e6e8de'], bush: ['#687a37', '#71833c', '#607132'] },
  },
  autumn: {
    ground: { [GRASS]: ['#7d8648', '#8e9255', 0.6], [MEADOW]: ['#7d8648', '#8e9255', 0.6], [FOREST]: ['#715c34', '#954d2f', 1], [HEATH]: ['#685c35', '#7b693c', 1],
      [PARK]: ['#788341', '#82894b', 0], [ORCHARD]: ['#818a4c', '#818a4c', 0], [SCRUB]: ['#796f40', '#8d764c', 1], [VINEYARD]: ['#837e3c', '#8c7551', 1] },
    fields: ['#b5956b', '#a68652', '#869350', '#c2ab72', '#8c6d4c'], vine: '#af8935',
    leaf: { broad: ['#b57a34', '#976b35', '#be8a3b', '#817b35', '#a35a28'], birch: ['#c29d40', '#caa849', '#b59036'], poplar: ['#bf9e41', '#b59440'],
      willow: ['#a6a05b', '#989651'], fruit: ['#b58940', '#a37835', '#978e40'], bush: ['#8b6d34', '#7a6935', '#935d32', '#726d37'] },
  },
  winter: {
    ground: { [GRASS]: ['#808257', '#95956a', 0.6], [MEADOW]: ['#808257', '#95956a', 0.6], [FOREST]: ['#645044', '#504033', 1], [HEATH]: ['#645b3a', '#766641', 1],
      [PARK]: ['#7b834d', '#86885a', 0], [TOWN]: ['#8c8f66', '#989075', 1], [ORCHARD]: ['#7f8459', '#7f8459', 0], [SCRUB]: ['#706b4c', '#837861', 1],
      [WET]: ['#73774f', '#73774f', 0], [CEMETERY]: ['#737b4e', '#81865b', 0.5], [VINEYARD]: ['#74724b', '#847259', 1] },
    fields: ['#8c785c', '#97845f', '#7e8659', '#816d55', '#a1906b'], vine: '#6a5c4d',
    leaf: { broad: ['#706253', '#79695b', '#695c4d'], birch: ['#847768', '#8d8071'], poplar: ['#726558', '#7a6d5f'], willow: ['#847552', '#8c7d58'],
      fruit: ['#6e5f50', '#77685b'], bush: ['#70604c', '#796752', '#645945'] },
  },
};
for (const s of Object.values(SEASON)) for (const k in s.ground) s.ground[k] = [hex(s.ground[k][0]), hex(s.ground[k][1]), s.ground[k][2]];
const blend = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

// The plants along the road, by the land they grow on (build).
export const PLANTS = ['grass', 'flowers', 'fern', 'reed'];
// The pictures of the trees and the plants (generate/plants.py makes them;
// docs/world3d.md, "Trees and plants"), one each: of a kind of tree its
// leaves or needles, and the plants, cut out for cards; bark to lay round a
// trunk. plain: the colour its picture has on the whole, which plants.py
// brings it to; the trees' and the plants' colours change it (build).
export const SHEETS = [
  { name: 'pine', plain: [69, 115, 79] }, { name: 'broad', plain: [94, 151, 87] }, { name: 'fir', plain: [48, 89, 65] }, { name: 'poplar', plain: [112, 164, 94] },
  { name: 'birch', plain: [144, 191, 107] }, { name: 'willow', plain: [141, 175, 121] }, { name: 'fruit', plain: [113, 169, 94] }, { name: 'bush', plain: [92, 132, 73] },
  { name: 'bark', plain: [92, 74, 59] }, { name: 'birch-bark', plain: [219, 217, 204] }, { name: 'pine-bark', plain: [153, 97, 64] },
  { name: 'grass', plain: [122, 142, 75] }, { name: 'flowers', plain: [109, 119, 69] }, { name: 'fern', plain: [110, 135, 72] },
  { name: 'reed', plain: [112, 123, 82] },
];
export const sheetPicture = s => `plants/${s.name}.webp`;
// How far (x, y) lies from the line from a to b.
const toLine = (x, y, [ax, ay], [bx, by]) => {
  const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - ax - t * dx, y - ay - t * dy);
};

// The colours of a season at a latitude, over summer's: as much as the place
// has seasons (sky.js's seasonal); in the mountains the woods are mostly fir,
// and stay green. place: a region's own summer ground and leaves (looks.js);
// its own leaves keep them all year, as the holm oaks, olives and cypresses
// of the south do. bare: the kinds of tree without leaves now; flowers:
// whether the flowers of spring and summer are out; vine: the colour of the
// vines' rows.
export function seasonColours(season, lat, hill = false, place = {}) {
  const s = SEASON[season], k = s ? seasonal(lat) : 0;
  const base = { ...GROUND }, leaf = {};
  for (const [c, v] of Object.entries(place.ground || {})) base[CLASS[c]] = [hex(v[0]), hex(v[1]), v[2]];
  const ground = { ...base };
  for (const [c, v] of Object.entries(s?.ground || {})) {
    const t = k * (hill && +c === FOREST ? 0.3 : 1);
    ground[c] = [blend(base[c][0], v[0], t), blend(base[c][1], v[1], t), base[c][2]];
  }
  const fields = FIELDS.map((c, i) => blend(c, hex(s?.fields[i] || '#000000'), s ? k : 0));
  for (const kind of TREES) leaf[kind] = (place.leaf?.[kind] || (k > 0.5 && s?.leaf[kind] ? s.leaf[kind] : LEAF[kind])).map(hex);
  return {
    ground, fields, leaf, bare: new Set(season === 'winter' && k > 0.5 ? BARE.filter(x => !place.leaf?.[x]) : []),
    flowers: !(['autumn', 'winter'].includes(season) && k > 0.5), vine: hex((k > 0.5 && s?.vine) || VINE),
  };
}


// ---------- the packed data ----------

// The file, gunzipped: a u32 with the header's length, the header as JSON,
// and the grids at their offsets.
export function decode(buf) {
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, new DataView(buf).getUint32(0, true))));
  // Heights: decimetres above base, each the step from the one to its left
  // (the first of a row: from the first of the row above), wrapping round.
  const heights = g => {
    const raw = new Uint16Array(buf, g.at, g.w * g.h);
    const out = new Float32Array(g.w * g.h);
    let row = 0;
    for (let j = 0; j < g.h; j++) {
      const k0 = j * g.w;
      row = (row + raw[k0]) & 0xffff;
      let q = row;
      out[k0] = g.base + q / 10;
      for (let i = 1; i < g.w; i++) { q = (q + raw[k0 + i]) & 0xffff; out[k0 + i] = g.base + q / 10; }
    }
    return out;
  };
  return {
    ...head,
    near: new Grid(head.near, heights(head.near)),
    cls: new Grid(head.cls, new Uint8Array(buf, head.cls.at, head.cls.w * head.cls.h)),
    far: head.far ? new Grid(head.far, heights(head.far)) : null,
    view: head.view ? new Grid(head.view, heights(head.view)) : null,
  };
}

// Sample (i, j) of a grid lies at x0 + (i + 0.5)·cell east, y1 − (j + 0.5)·cell north.
export class Grid {
  constructor(g, data) { Object.assign(this, { x0: g.x0, y1: g.y1, cell: g.cell, w: g.w, h: g.h, data }); }
  x(i) { return this.x0 + (i + 0.5) * this.cell; }
  y(j) { return this.y1 - (j + 0.5) * this.cell; }
  inside(x, y) { return x >= this.x0 && x <= this.x0 + this.w * this.cell && y <= this.y1 && y >= this.y1 - this.h * this.cell; }
  // Bilinear, held at the edge.
  at(x, y) {
    const fi = Math.min(this.w - 1.001, Math.max(0, (x - this.x0) / this.cell - 0.5));
    const fj = Math.min(this.h - 1.001, Math.max(0, (this.y1 - y) / this.cell - 0.5));
    const i = Math.floor(fi), j = Math.floor(fj), u = fi - i, v = fj - j, k = j * this.w + i, g = this.data;
    return g[k] * (1 - u) * (1 - v) + g[k + 1] * u * (1 - v) + g[k + this.w] * (1 - u) * v + g[k + this.w + 1] * u * v;
  }
  // The nearest sample, or -1 outside.
  nearest(x, y) {
    const i = Math.floor((x - this.x0) / this.cell), j = Math.floor((this.y1 - y) / this.cell);
    return i < 0 || j < 0 || i >= this.w || j >= this.h ? -1 : this.data[j * this.w + i];
  }
}

// The ground, as high as it is drawn: between its samples flat, in the two
// triangles of each square (Mesh's quad), so that all stands on it.
export class Ground extends Grid {
  // The three samples round (x, y), and what share each has in the height there.
  round(x, y) {
    const fi = Math.min(this.w - 1.001, Math.max(0, (x - this.x0) / this.cell - 0.5));
    const fj = Math.min(this.h - 1.001, Math.max(0, (this.y1 - y) / this.cell - 0.5));
    const i = Math.floor(fi), j = Math.floor(fj), u = fi - i, v = fj - j, k = j * this.w + i, c = k + this.w + 1;
    return u >= v ? [k, 1 - u, k + 1, u - v, c, v] : [k, 1 - v, c - 1, v - u, c, u];
  }
  at(x, y) { const [a, p, b, q, c, r] = this.round(x, y), g = this.data; return g[a] * p + g[b] * q + g[c] * r; }
}

// ---------- growing typed arrays ----------

// Its corners, each: its place (p); the way it faces (n), three times ten bits
// and two; its colour in white light and how open it lies (c); its material
// and two numbers of its own (m). docs/world3d.md, "A corner".
export class Mesh {
  constructor() {
    this.p = new Float32Array(3 * 1024); this.n = new Int32Array(1024); this.c = new Uint8Array(4 * 1024); this.m = new Uint8Array(4 * 1024);
    this.i = new Uint32Array(3 * 1024); this.nv = 0; this.ni = 0;
  }
  #more() {
    for (const k of ['p', 'n', 'c', 'm']) { const a = new this[k].constructor(this[k].length * 2); a.set(this[k]); this[k] = a; }
  }
  // A corner at (x, y, z). n: the way it faces, [x, y, z] of any length, as
  // it is drawn (heights EX as big), so for smooth land the mean of what is
  // round it; a fourth, 1: it is a sheet, seen (and lit) from both sides.
  // c: its colour [r, g, b], 0..255, in white light: the season's, with its
  // snow, but no light nor rain in it (world3d.js does those). mat: its
  // material: MATERIALS' number + 1, one of FRONTS' `at`, PAINT_MAT,
  // WATER_MAT, or 0. ao: how much of the sky it sees, 0..1. a, b: 0..1, for
  // what its material makes of them, where all three corners are of one.
  v(x, y, z, n, c, mat = 0, ao = 1, a = 0, b = 0) {
    if (this.nv === this.n.length) this.#more();
    const o = this.nv * 3, q = this.nv * 4, byte = v => Math.max(0, Math.min(255, Math.round(v)));
    this.p[o] = x; this.p[o + 1] = y; this.p[o + 2] = z;
    this.n[this.nv] = packed(n);
    this.c[q] = byte(c[0]); this.c[q + 1] = byte(c[1]); this.c[q + 2] = byte(c[2]); this.c[q + 3] = byte(ao * 255);
    this.m[q] = mat; this.m[q + 1] = byte(a * 255); this.m[q + 2] = byte(b * 255); this.m[q + 3] = 3;
    return this.nv++;
  }
  // One as corner i, dz m higher.
  again(i, dz) {
    if (this.nv === this.n.length) this.#more();
    this.p.copyWithin(this.nv * 3, i * 3, i * 3 + 3);
    this.p[this.nv * 3 + 2] += dz;
    this.n[this.nv] = this.n[i];
    for (const k of ['c', 'm']) this[k].copyWithin(this.nv * 4, i * 4, i * 4 + 4);
    return this.nv++;
  }
  tri(a, b, c) {
    if (this.ni + 3 > this.i.length) { const i = new Uint32Array(this.i.length * 2); i.set(this.i); this.i = i; }
    this.i[this.ni++] = a; this.i[this.ni++] = b; this.i[this.ni++] = c;
  }
  quad(a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); }
}

// A way [x, y, z, both sides] as WebGL's INT_2_10_10_10_REV.
const packed = ([x, y, z, both = 0]) => {
  const l = 511 / (Math.hypot(x, y, z) || 1), bits = v => Math.round(v * l) & 1023;
  return bits(x) | (bits(y) << 10) | (bits(z) << 20) | (both << 30);
};
// And back.
export const unpacked = n => [0, 10, 20].map(k => ((n << (22 - k)) >> 22) / 511);
const LEVEL = [0, 0, 1];

// The corners of meshes one after another, as the GPU has them (pack), of nv
// corners and ni indices at most. A triangle whose corners are of more than
// one material has corners of its own, that know all three (mat: the three,
// and which of them is this one's; else its own, its a and b, and 3), as a
// pixel between them has a part of each.
class Packed {
  constructor(meshes) {
    let nv = 0, ni = 0;
    for (const m of meshes) { nv += m.nv + 3 * mixed(m); ni += m.ni; }
    Object.assign(this, { pos: new Float32Array(nv * 3), nrm: new Int32Array(nv), col: new Uint8Array(nv * 4), mat: new Uint8Array(nv * 4), idx: new Uint32Array(ni), v: 0, i: 0 });
  }
  add(m) {
    const v0 = this.v, { pos, nrm, col, mat, idx } = this;
    pos.set(m.p.subarray(0, m.nv * 3), v0 * 3);
    nrm.set(m.n.subarray(0, m.nv), v0);
    col.set(m.c.subarray(0, m.nv * 4), v0 * 4);
    mat.set(m.m.subarray(0, m.nv * 4), v0 * 4);
    this.v += m.nv;
    for (let i = 0; i < m.ni; i += 3) {
      const t = [m.i[i], m.i[i + 1], m.i[i + 2]], of = t.map(v => m.m[v * 4]);
      const same = of[0] === of[1] && of[1] === of[2];
      t.forEach((v, k) => {
        if (same) { idx[this.i++] = v0 + v; return; }
        const n = this.v++;
        pos.copyWithin(n * 3, (v0 + v) * 3, (v0 + v) * 3 + 3);
        nrm[n] = m.n[v];
        col.copyWithin(n * 4, (v0 + v) * 4, (v0 + v) * 4 + 4);
        mat.set([...of, k], n * 4);
        idx[this.i++] = n;
      });
    }
    return m.ni;
  }
}
const mixed = m => {
  let n = 0;
  for (let i = 0; i < m.ni; i += 3) { const a = m.m[m.i[i] * 4]; if (m.m[m.i[i + 1] * 4] !== a || m.m[m.i[i + 2] * 4] !== a) n++; }
  return n;
};

// Instances: 8 floats each (x, y, z, size, r, g, b, turn).
class Many {
  constructor() { this.a = new Float32Array(8 * 256); this.n = 0; }
  add(x, y, z, s, r, g, b, turn = 0) {
    if (this.n * 8 + 8 > this.a.length) { const a = new Float32Array(this.a.length * 2); a.set(this.a); this.a = a; }
    this.a.set([x, y, z, s, r / 255, g / 255, b / 255, turn], this.n * 8);
    this.n++;
  }
}

// ---------- the road ----------

// What the map calls paving stones, in a colour of the region S.
const paved = (S, colour) => ({ colour, mat: S.paving });

// How wide a road of its class is, how it is marked (mid: the country's
// line down the middle, 'path' a path's), and, where the map says it is of
// setts or gravel, its colour then (roadOf, sideOf). S: the region
// (looks.js); in a hill land grey roads, no red cycle paths.
function classOf([k, surf], S) {
  const hill = S.hill;
  const loose = surf && /gravel|compacted|dirt|ground|unpaved|grass/.test(surf);
  // Setts and clinkers (paved), and a road of gravel: their own colour, no lines.
  if (k !== 'track' && (surf === 'paving_stones' || (loose && k !== 'path' && k !== 'footway'))) {
    const q = classOf([k, null], S);
    return surf === 'paving_stones' ? { ...q, ...paved(S, S.cobble), mid: false, edge: false } : { ...q, colour: S.gravel, mat: 'gravel', mid: false, edge: false };
  }
  const A = 'asphalt';
  if (k === 'cycleway' || k === 'footway' || k === 'path' || k === 'bridleway') return { w: 3.2, colour: hill ? S.road : S.path, mat: A, mid: 'path', edge: false };
  if (k === 'pedestrian') return { w: 4, colour: S.road, mat: 'slabs', mid: false, edge: false };
  if (k === 'track') {
    const of = surf === 'paving_stones' ? paved(S, S.cobble) : loose ? { colour: S.gravel, mat: 'gravel' } : { colour: '#8b8e93', mat: A };
    return { w: 3, ...of, mid: false, edge: false };
  }
  if (k === 'primary' || k === 'trunk') return { w: 7, colour: S.road, mat: A, mid: true, edge: true };
  if (k === 'secondary') return { w: 6.4, colour: S.road, mat: A, mid: true, edge: true };
  if (k === 'tertiary') return { w: 5.8, colour: S.road, mat: A, mid: true, edge: true };
  if (k === 'residential' || k === 'living_street' || k === 'unclassified') return { w: 5, colour: S.road, mat: A, mid: false, edge: false };
  if (k === 'service') return { w: 3.6, colour: S.road, mat: A, mid: false, edge: false };
  return { w: hill ? 6.4 : 3.4, colour: hill ? S.road : S.path, mat: A, mid: true, edge: hill };
}

// The route's own road: its class from the map at each point, its surface
// from the stretches roads/<id>.json has (surfaces), so that it looks as it
// rides: setts and clinkers in the place's colour (red-brown in the Low
// Countries, grey stone in the mountains), red ones on a cycle path; gravel
// and dirt (LOOSE). Without lines.
function roadOf([k], S, kind) {
  const q = classOf([k, null], S);
  if (kind === 'paving_stones') return { ...q, ...paved(S, q.colour === S.path && !S.hill ? S.path : S.cobble), mid: false, edge: false };
  if (kind === 'gravel') return { ...q, colour: S.gravel, mat: 'gravel', mid: false, edge: false };
  return LOOSE[kind] ? { ...q, colour: LOOSE[kind], mat: 'dirt', mid: false, edge: false } : q;
}

// The class of the route's own road at each of its points, without the
// map's slips, and which point's surface goes with it: [class, point]. Up
// to three points of no class (no road of the map within reach) take the
// class and surface of those before them and after them, each half; one or
// two of another class between two of one (a road the route crosses), that
// class. For how it looks, as the map's road it rides (roadOf).
export function steady(own) {
  const k = own.map(o => o?.[0] || ''), out = k.map((v, i) => [v, i]);
  for (let i = 0; i < k.length;) {
    let j = i;
    while (j + 1 < k.length && k[j + 1] === k[i]) j++;
    const before = k[i - 1] || '', after = k[j + 1] || '', n = j - i + 1;
    if (!k[i] && n <= 3 && (before || after)) {
      for (let t = i; t <= j; t++) {
        const src = (t - i <= (n - 1) / 2 && before) || !after ? i - 1 : j + 1;
        out[t] = [k[src], src];
      }
    } else if (k[i] && n <= 2 && before && before === after) for (let t = i; t <= j; t++) out[t] = [before, t];
    i = j + 1;
  }
  return out;
}

// The roads and paths beside it: a road or cycle path as ours (roadOf), so
// that one looks the same where the route leaves it; but a pavement is no
// red cycle path, and a footpath or track is narrower.
function sideOf([k, surf], S) {
  const hill = S.hill;
  const loose = surf && /gravel|compacted|dirt|ground|unpaved|grass|sand/.test(surf);
  if (k === 'footway' || k === 'pedestrian' || k === 'steps' || k === 'sidewalk') return { w: 1.6, colour: '#cbc5b9', mat: 'slabs' };
  const soft = hill || loose || !surf;
  if (k === 'path' || k === 'bridleway') return { w: hill ? 1 : 1.4, colour: hill ? '#aaa684' : soft ? '#c8b48d' : '#cbc5b9', mat: soft ? 'dirt' : 'slabs' };
  if (k === 'track') return { w: 2.6, colour: hill ? '#aaa684' : soft ? '#bba57f' : '#8b8e93', mat: soft ? 'dirt' : 'asphalt' };
  return roadOf([k], S, SURFACES.includes(surf) ? surf : '');
}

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

// For the drawn road, which has no map: where the road runs with water on
// both sides, [[from, to, piers]] in m. piers 1: over the water itself (a
// bridge, the barrier in the Oosterschelde), else 0 (a dam). A side is wet
// in two of four spots out to 60 m: a ditch is no water. Every 10 m; a
// stretch of 60 m or more, a gap of 20 m in it is closed.
export function waters(world, route) {
  const wet = k => k === WATER || k === SEA;
  const place = placer(route, world.lat0, world.lon0);
  const marks = [];
  for (let d = 0; d < route.total; d += 10) {
    const p = place(d);
    const at = off => wet(world.cls.nearest(p.x + Math.cos(p.dir) * off, p.y - Math.sin(p.dir) * off));
    const side = e => [15, 25, 40, 60].filter(o => at(e * o)).length >= 2;
    marks.push(at(0) ? 2 : side(-1) && side(1) ? 1 : 0);
  }
  for (let i = 1; i < marks.length - 1; i++) {
    if (marks[i] || !marks[i - 1]) continue;
    const j = marks.findIndex((m, k) => k > i && m);
    if (j > 0 && j - i <= 2) marks.fill(1, i, j);
  }
  const out = [];
  for (let i = 0; i < marks.length;) {
    let j = i;
    while (j < marks.length && marks[j] === marks[i]) j++;
    if (marks[i]) out.push([i * 10, Math.min(j * 10, Math.floor(route.total)), marks[i] - 1]);
    i = j;
  }
  // Whole stretches of water (dam and piers together) of 60 m or more.
  return out.filter((w, k) => {
    let a = k, b = k;
    while (a > 0 && out[a - 1][1] === out[a][0]) a--;
    while (b < out.length - 1 && out[b + 1][0] === out[b][1]) b++;
    return out[b][1] - out[a][0] >= 60;
  });
}

// For the feel of the road: where the route's own road is no plain asphalt,
// [[from, to, kind]] in m, from the surface the map gives at each point of
// the route (world.own, made for this route). The kinds as Overture Maps
// names them; paved (asphalt, concrete) and what the map does not know are
// left out. A gap of two points (20 m) or less between two of a kind is
// closed; a stretch of fewer than three (30 m) is left out.
export const SURFACES = ['paving_stones', 'gravel', 'dirt', 'unpaved', 'metal'];
export function surfaces(world, route) {
  const own = world.own || [];
  if (own.length !== route.n) return [];
  const kind = own.map(o => (SURFACES.includes(o?.[1]) ? o[1] : null));
  const gap = Math.round(20 / route.step), least = Math.round(30 / route.step);
  for (let i = 1; i < kind.length; i++) {
    if (kind[i] || !kind[i - 1]) continue;
    let j = i;
    while (j < kind.length && !kind[j]) j++;
    if (j < kind.length && kind[j] === kind[i - 1] && j - i <= gap) kind.fill(kind[j], i, j);
    i = j;
  }
  const out = [];
  for (let i = 0; i < kind.length;) {
    let j = i;
    while (j < kind.length && kind[j] === kind[i]) j++;
    if (kind[i] && j - i >= least) out.push([Math.round(i * route.step), Math.min(Math.round(j * route.step), Math.floor(route.total)), kind[i]]);
    i = j;
  }
  return out;
}

// ---------- a world in pieces ----------

// A road ridden again, a lap after a lap or out and back: of each of the
// route's points, the number of the first one the route came by within
// AGAIN m of it, after more than 40 m of other road (as the road's `twice`);
// else its own. In the frame of the route's first point: the same everywhere.
const AGAIN = 15;
export function firstTime(route) {
  const n = route.n, kx = M * Math.cos((route.lat[0] * Math.PI) / 180), gap = 40 / route.step, first = new Int32Array(n), cells = new Map();
  const xs = Float64Array.from(route.lon, v => (v - route.lon[0]) * kx), ys = Float64Array.from(route.lat, v => (v - route.lat[0]) * M);
  const key = (i, j) => (i + 32768) * 65536 + j + 32768;
  for (let i = 0; i < n; i++) {
    const cx = Math.floor(xs[i] / AGAIN), cy = Math.floor(ys[i] / AGAIN);
    first[i] = i;
    for (let a = cx - 1; a <= cx + 1; a++) for (let b = cy - 1; b <= cy + 1; b++) for (const k of cells.get(key(a, b)) || []) {
      if (k < first[i] && i - k > gap && (xs[k] - xs[i]) ** 2 + (ys[k] - ys[i]) ** 2 <= AGAIN ** 2) first[i] = k;
    }
    (cells.get(key(cx, cy)) || cells.set(key(cx, cy), []).get(key(cx, cy))).push(i);
  }
  return first;
}

// The world of a long route comes in pieces, each of a stretch of it, their
// grids overlapping (docs/world3d.md, "A world in pieces"). Each draws what
// lies nearer its own stretch than any other: nearestD(route, lat0, lon0)
// gives (x, y) → the d of the route's point nearest it, the first of those
// as near; where the route came by that point before, the d of the first
// time (firstTime): what lies by a road ridden again is the first time's,
// as that road is. The same in every piece, so no two draw the same and
// none leaves out what lies between them. Within 1.2 km every point
// counts; beyond, one every 200 m.
export function nearestD(route, lat0, lon0) {
  const kx = M * Math.cos((lat0 * Math.PI) / 180), n = route.n, xs = new Float64Array(n), ys = new Float64Array(n);
  for (let i = 0; i < n; i++) { xs[i] = (route.lon[i] - lon0) * kx; ys[i] = (route.lat[i] - lat0) * M; }
  const key = (i, j) => (i + 32768) * 65536 + j + 32768;
  const grid = (size, every) => {
    const cells = new Map();
    for (let i = 0; i < n; i += every) {
      const k = key(Math.floor(xs[i] / size), Math.floor(ys[i] / size));
      (cells.get(k) || cells.set(k, []).get(k)).push(i);
    }
    return { size, cells };
  };
  const fine = grid(200, 1), coarse = grid(2000, Math.max(1, Math.round(200 / route.step)));
  // Ring by ring round (x, y)'s square, till no square further out can hold a nearer point.
  const search = (x, y, { size, cells }, most) => {
    const cx = Math.floor(x / size), cy = Math.floor(y / size);
    let best = Infinity, at = -1;
    const look = (i, j) => {
      for (const k of cells.get(key(i, j)) || []) {
        const d2 = (xs[k] - x) ** 2 + (ys[k] - y) ** 2;
        if (d2 < best || (d2 === best && k < at)) { best = d2; at = k; }
      }
    };
    for (let r = 0; r <= most; r++) {
      if (!r) look(cx, cy);
      for (let i = cx - r; r && i <= cx + r; i++) { look(i, cy - r); look(i, cy + r); }
      for (let j = cy - r + 1; r && j < cy + r; j++) { look(cx - r, j); look(cx + r, j); }
      if (at >= 0 && best <= (r * size) ** 2) return at;
    }
    return -1;
  };
  const first = firstTime(route);
  return (x, y) => {
    const i = search(x, y, fine, 6);
    return first[i >= 0 ? i : search(x, y, coarse, Infinity)] * route.step;
  };
}

// Of a world in pieces ([{from, to}] in m along the route), the ones a ride
// holds where the rider is, d m along as ridden (route.js's place); first:
// firstTime's, or null for a world of one piece. Under the rider the piece
// of where the route first came by here (at), whose world is drawn there,
// and that of the road there if it is another (own); then the one the
// rider comes into next, that of AHEAD m on, else the one after (back from
// the end of a road: the one before); then the one behind, that of AHEAD m
// back, else the one before. want: those, in the order to build them.
const AHEAD = 1000;
export function heldAt(pieces, route, d, first) {
  const N = pieces.length, way = place(route, Math.max(0, d)).back ? -1 : 1, wrap = k => (route.loop ? (k + N) % N : k);
  const of = (e, firstly = true) => {
    const x = place(route, Math.max(0, e)).x, k = Math.min(route.n - 1, Math.round(x / route.step));
    const m = firstly && first && first[k] !== k ? first[k] * route.step : x, f = pieces.findIndex(p => m < p.to);
    return f < 0 ? N - 1 : f;
  };
  const at = of(d), ahead = of(d + AHEAD), behind = of(d - AHEAD);
  const want = [at, of(d, false), ahead === at ? wrap(at + way) : ahead, behind === at ? wrap(at - way) : behind];
  return { at, own: want[1], want: [...new Set(want)].filter(k => k >= 0 && k < N) };
}

// The pieces drawn with piece k while it is the one under the rider
// (heldAt's at), there and back: its far ground lies under their near ground.
export function drawnWith(pieces, route, k, first) {
  const out = new Set([k]);
  for (let d = 0; d < 2 * route.total; d += 50) {
    const h = heldAt(pieces, route, d, first);
    if (h.at === k) for (const j of h.want) out.add(j);
  }
  return [...out];
}

// ---------- the camera ----------

export const BACK = 7;   // m behind me, along the road
export const UP = 2.4;   // m above the road
const TURN_R = 1;        // m: who rides near the middle turns back at the end no tighter than this
const EYE = 2;           // m
export const LOOK = 20;  // m ahead, where it looks
export const DOWN = 0.1; // rad below that: the near road stays in view
export const NEAR = 1.5; // m: nothing nearer is drawn
export const FAR = 160000; // m: nothing farther is drawn, past the far view's corners (bake.js's ROUND)
const wrap = a => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));

// The road's line: straight where the road is straight, round in its
// bends. The route's points are 10 m apart and rounded to 1e-5° (up to
// 0.7 m): a curve through them wobbles, a bridge snakes. So: the fewest
// straight pieces that keep within LINE_TOL m of every point
// (Douglas-Peucker), each corner rounded as far as its pieces leave room:
// no more than CORNER m inside it, but with a radius of TURN m at least, so
// that a road turning at a junction does not fold over itself on the inside
// (a radius of 2 m, as CORNER alone gives at 135°, is less than half a
// road's width). Sampled every metre. A road ridden twice (out and back)
// lies on the first time's line.
const LINE_TOL = 1.2;
const CORNER = 2;
const TURN = 8;
export function line(route, lat0, lon0) {
  const kx = M * Math.cos((lat0 * Math.PI) / 180), n = route.n;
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
      if (worst > LINE_TOL) { keep[at] = 1; stack.push([i, at], [at, j]); }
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
    if (th < 1e-3 || th > 2.9) continue;
    const r = Math.min(Math.min(l1, l2) / 2 / Math.tan(th / 2), Math.max(TURN, CORNER / (1 / Math.cos(th / 2) - 1)));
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
    while (q < parts.length - 1 && s > s0 + parts[q].len) s0 += parts[q++].len;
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
    const B = 5, grid = new Map();
    const far = (a, b) => (ring ? Math.min(Math.abs(a - b), N - 1 - Math.abs(a - b)) : Math.abs(a - b)) * h > 40;
    for (let j = 0; j < N; j++) {
      let best = 2.5, bk = -1;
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
        CX[j] += (px - CX[j]) * w; CY[j] += (py - CY[j]) * w;
        CD[j] += wrap(CD[bk] + back - CD[j]) * w;
      }
      const key = gx * 100003 + gy;
      (grid.get(key) || grid.set(key, []).get(key)).push(j);
    }
  }
  // Where each route point lies along it: the nearest sample, going on.
  const S = new Float64Array(n);
  {
    let j0 = 0;
    if (ring) { let best = Infinity; for (let j = 0; j < N - 1; j++) { const dd = Math.hypot(CX[j] - X[0], CY[j] - Y[0]); if (dd < best) { best = dd; j0 = j; } } }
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
  }
  return { X: CX, Y: CY, D: CD, N, h, L, ring, S };
}

// Where d is on the route, in metres east and north of (lat0, lon0), and
// which way the road runs there (rad, clockwise from north): on line().
// .ride(d, off): where one rides there, off m right of the middle
// (.keep: 1 on a road kept on the right, -1 on the left). Where the road turns
// back on itself (its end, ridden back, or a lap that goes out and back) that
// is a half circle before the end, from one side of the road to the other:
// as long as the metres ridden meanwhile, so nobody jumps across.
export function placer(route, lat0, lon0) {
  const c = line(route, lat0, lon0), { X, Y, D, N, h, L, ring, S } = c;
  const fn = d => {
    const p = at(route, d);
    const u = p.x / route.step, i = Math.min(route.n - 2, Math.floor(u)), f = u - i;
    let s = S[i] + (S[i + 1] - S[i]) * f;
    if (ring) s = ((s % L) + L) % L; else s = Math.min(L, Math.max(0, s));
    const v = s / h, j = Math.min(N - 2, Math.floor(v)), t = v - j;
    const dir = D[j] + wrap(D[j + 1] - D[j]) * t + (p.back ? Math.PI : 0);
    return { x: X[j] + (X[j + 1] - X[j]) * t, y: Y[j] + (Y[j + 1] - Y[j]) * t, z: p.ele, dir };
  };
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
  fn.ride = (d, off) => {
    const r = Math.max(TURN_R, Math.abs(off)), len = Math.PI * r, e = fn.turn(d, len / 2);
    if (e === null) { const p = fn(d); return { ...p, x: p.x + Math.cos(p.dir) * off, y: p.y - Math.sin(p.dir) * off }; }
    // Round a point on the middle of the road, the same on the way there and back.
    const a = (d - e + len / 2) / r, p = fn(e - len / 2), q = fn(e + len / 2), k = a / Math.PI;
    const on = Math.sin(a) * r, aside = Math.cos(a) * off, sin = Math.sin(p.dir), cos = Math.cos(p.dir);
    return { x: p.x + (q.x - p.x) * k + sin * on + cos * aside, y: p.y + (q.y - p.y) * k + cos * on - sin * aside, z: fn(e - len / 2 + on).z, dir: wrap(p.dir - fn.keep * a) };
  };
  return fn;
}

// The camera for a rider at d, eye m right of the middle: on the road behind,
// above it, and looking a little ahead and down; when climbing it looks up
// with the road. It turns after the road softly (was: the camera dt s ago),
// and into a bend no further than `room` rad past me, so I stay in sight.
// back: m behind me, BACK unless the wide view (wideBack) wants more; the
// further back, the higher (upFor), so it looks down over the group. With
// riders behind me in it, it looks at the middle of us (the last, tailOf;
// me; who rides WIDE.ahead m ahead of me), not ahead of me: in a hairpin
// those behind ride round beside the camera, and past the end of a road
// ridden back the point ahead lies under it. half: how wide and high the
// picture is from its middle at the usual lens (half()): given, the lens
// opens as far as it has to, to WIDE.least, so that we stay in it, I
// above all.
export function camera(place, d, eye = 0, was = null, dt = 0, room = 0.3, back = BACK, half = null) {
  // At the start: on a loop, on the end of the lap, if that runs on into
  // the start; else (a road, a lap that ends back down its stem) on the
  // line back from the road's first metre. Just past the end of a road
  // ridden back, those behind me ride on both sides of where the camera
  // would stand: then it stands below us all, as far beyond the furthest
  // from the end as WIDE.spare, on the way back, and looks back up at us
  // (the wide view; the usual one is near enough). Just past the end that
  // is where it stood; when it may stand behind me again, a cut.
  const end = Math.floor(d / place.total) * place.total;
  const turned = !place.loop && back > BACK && d - back >= 0 && d - back < end;
  // Where the road turns back on itself the camera rides that half circle
  // too, behind me: all as seen from my side of the road (on). It swings out
  // to EYE m from the middle at the least, so I do not ride through it.
  const turn = back <= BACK + 1 ? place.turn?.(d - back / 2, 25) ?? null : null, round = turn !== null;
  const wide = round ? eye + (place.keep * Math.max(EYE, place.keep * eye) - eye) * smooth(25, 10, Math.abs(turn - d + back / 2)) : 0;
  const on = round ? (x, off = eye) => place.ride(x, off) : place;
  let c = turned ? place(end + Math.max(d - end, Math.abs(d - tailOf(back) - end)) + WIDE.spare) : d >= back ? on(d - back, wide) : null;
  if (!c) {
    const s = place(0), end = place.loop ? place(d - back + place.total) : null;
    c = end && Math.abs(wrap(end.dir - s.dir)) < 1 ? end : { ...s, x: s.x - Math.sin(s.dir) * (back - d), y: s.y - Math.cos(s.dir) * (back - d) };
  }
  const t = on(d + LOOK), me = on(d);
  const tail = tailOf(back), k = Math.min(1, tail / 10);
  const last = k > 0 ? place(Math.max(0, d - tail)) : null;
  // Who it frames: the last of us, me, and the one on my wheel ahead; and
  // the road between the last and me, every 8 m: round a hairpin who rides
  // in the bend lies outside the three.
  const us = last ? [me, last, ...(WIDE.ahead ? [place(d + WIDE.ahead)] : [])] : [];
  for (let x = d - tail + 8; last && x < d - 4; x += 8) us.push(place(x));
  // Which way, and how far up, a point is from the camera (z m over the
  // road there; the camera at.. m over its own).
  const dirTo = p => Math.atan2(p.x - c.x, p.y - c.y);
  const upAt = (p, at, z) => Math.atan2((p.z - c.z) * EX - at + z, Math.max(1, Math.hypot(p.x - c.x, p.y - c.y)));
  // Higher the further back; but in a low picture (a phone on its side) no
  // higher than lets us all in, from feet to heads, through the usual lens.
  let high = upFor(back);
  if (last && half) {
    const fits = at => Math.max(...us.map(p => upAt(p, at, 2))) - Math.min(...us.map(p => upAt(p, at, 0))) <= 1.7 * Math.atan(half.h);
    if (!fits(high)) {
      let lo = UP, hi = high;
      for (let i = 0; i < 12; i++) if (fits((lo + hi) / 2)) lo = (lo + hi) / 2; else hi = (lo + hi) / 2;
      high = lo;
    }
    if (was?.ground !== undefined) high = was.z - was.ground + (high - (was.z - was.ground)) * Math.min(1, dt * 2);
  }
  const toMe = dirTo(me);
  let want = toMe + Math.max(-room, Math.min(room, wrap(dirTo(t) - toMe)));
  let up = Math.atan2((t.z - c.z) * EX - high + 1, Math.hypot(t.x - c.x, t.y - c.y)) - DOWN;
  if (last) { // the middle of us, as the camera sees us
    const aside = us.map(p => wrap(dirTo(p) - toMe));
    want += wrap(toMe + (Math.min(...aside) + Math.max(...aside)) / 2 - want) * k;
  }
  // From one side of us to the other, at once: a cut, not a turn.
  if (was && Math.hypot(was.x - c.x, was.y - c.y) > 20) was = null;
  let yaw = was ? was.yaw + wrap(want - was.yaw) * Math.min(1, dt * (round ? 9 : 3)) : want;
  // How far up a point is in the picture (z m over the road there): the
  // lens is flat, so a point aside of where it looks lies as far from its
  // middle as one straight ahead as far as it is ahead, not as far away.
  const upTo = (p, z) => Math.atan2((p.z - c.z) * EX - high + z, Math.max(1, (p.x - c.x) * Math.sin(yaw) + (p.y - c.y) * Math.cos(yaw)));
  // The middle of us, from the lowest feet to the highest head.
  if (last) up += ((Math.min(...us.map(p => upTo(p, 0))) + Math.max(...us.map(p => upTo(p, 2)))) / 2 - up) * k;
  const pitch = was ? was.pitch + (up - was.pitch) * Math.min(1, dt * 2) : up;
  let zoom = 1;
  if (last && half) {
    // All of us in, with a rider's width and height to spare: no narrower
    // a lens than lets the furthest aside in.
    const width = p => 1 / Math.max(1, Math.hypot(p.x - c.x, p.y - c.y));
    for (const p of us) {
      const aside = Math.abs(wrap(dirTo(p) - yaw)) + width(p), high2 = Math.max(Math.abs(upTo(p, 0) - pitch), Math.abs(upTo(p, 2) - pitch));
      zoom = Math.min(zoom, half.w / Math.tan(Math.min(1.4, aside)), (0.95 * half.h) / Math.tan(Math.min(1.4, high2)));
    }
    zoom = Math.max(WIDE.least, zoom);
    if (was?.zoom) zoom = was.zoom + (zoom - was.zoom) * Math.min(1, dt * 2);
    // Where even the widest is not enough (a hairpin): I stay in it.
    const most = Math.atan(half.w / zoom) - width(me), off = wrap(toMe - yaw);
    if (Math.abs(off) > most) yaw = toMe - Math.sign(off) * most;
  }
  const side = round ? 0 : eye;
  return { x: c.x + Math.cos(c.dir) * side, y: c.y - Math.sin(c.dir) * side, ground: c.z, z: c.z + high, yaw: wrap(yaw), pitch, zoom };
}

// How wide and high a picture made for fr is from its middle, at the usual
// lens: the tangents of its half angles (lens), for camera.
export const half = fr => { const F = Math.max(fr.h * 0.95, fr.w * 0.5); return { w: fr.w / 2 / F, h: fr.h / 2 / F }; };

// The wide view, on a tap: the camera back far enough to see the rest of my
// group behind me (no gap over WIDE.group m) and the nearest group coming up
// behind, its first within WIDE.reach m, with WIDE.spare m to spare: alone
// that much, at most WIDE.max. others: their places. Who watches gives the
// place followed.
// It looks at the middle of the last of us, me and who rides WIDE.ahead m
// ahead, through the usual lens, or one down to WIDE.least as long where it
// must (a bend), and rises WIDE.rise m for each m further back.
export const WIDE = { max: 90, reach: 80, group: 10, spare: 15, ahead: 5, least: 0.4, rise: 0.3 };
export function wideBack(d, others) {
  const back = others.filter(x => x < d).sort((a, b) => b - a);
  // The last of the group from one at x on.
  const end = x => { for (const y of back) if (y < x) { if (x - y > WIDE.group) break; x = y; } return x; };
  const mine = end(d), next = back.find(x => x < mine);
  return Math.min(WIDE.max, d - (next !== undefined && d - next <= WIDE.reach ? end(next) : mine) + WIDE.spare);
}
// How far behind me the last one in the wide view is, the camera back m.
export const tailOf = back => Math.max(0, back - WIDE.spare);
// How high the camera is, back m behind me: UP near, WIDE.rise of the extra further.
export const upFor = back => UP + Math.max(0, back - BACK) * WIDE.rise;

// How far from the middle of the road one can ride at d (leeway: both build's).
const leewayAt = ({ leeway }, route, d) => {
  const u = Math.min(leeway.length - 1.001, at(route, d).x / ROAD_STEP), n = Math.floor(u);
  return leeway[n] + (leeway[n + 1] - leeway[n]) * (u - n);
};
// Where a rider is at d, m right of the middle of the road: side from the
// riders' path (lane), as bunch.js has it, but on the road, however narrow it is there.
export function pathAt(path, route, d, side) {
  const most = leewayAt(path, route, d);
  return Math.min(most, Math.max(-most, side + path.lane));
}
// The room there for bunch.js, m right of the riders' path: from lo to hi, and the middle of the road.
export function acrossAt(path, route, d) {
  const most = leewayAt(path, route, d);
  return { lo: -most - path.lane, hi: most - path.lane, mid: -path.lane };
}

// What the camera sees on a w × h screen (CSS px). m: the matrix for the
// GPU, column by column, of a point relative to the camera with its height
// already drawn EX higher about cam.ground and lowered by the earth's curve
// (lift; the shaders do that); project:
// the same for one point → [x, y, depth, px per m], or null behind the camera.
// fr: the part of the screen the picture is made for ({x, y, w, h}), where
// the numbers over it leave it free; the rest of the screen shows more of
// the same around it.
export function lens(cam, w, h, fr = { x: 0, y: 0, w, h }) {
  const F = Math.max(fr.h * 0.95, fr.w * 0.5) * (cam.zoom || 1), mx = fr.x + fr.w / 2, my = fr.y + fr.h / 2;
  const sy = Math.sin(cam.yaw), cy = Math.cos(cam.yaw), sp = Math.sin(cam.pitch), cp = Math.cos(cam.pitch);
  const ax = (2 * F) / w, ay = (2 * F) / h, A = (FAR + NEAR) / (FAR - NEAR), B = (-2 * FAR * NEAR) / (FAR - NEAR);
  // right = cy·dx − sy·dy; up = −sy·sp·dx − cy·sp·dy + cp·dz; ahead = sy·cp·dx + cy·cp·dy + sp·dz
  const m = new Float32Array([
    ax * cy, -ay * sy * sp, A * sy * cp, sy * cp,
    -ax * sy, -ay * cy * sp, A * cy * cp, cy * cp,
    0, ay * cp, A * sp, sp,
    0, 0, B, 0,
  ]);
  // Its middle off the screen's: x and y moved on by that much of the depth.
  const kx = (2 * mx) / w - 1, ky = 1 - (2 * my) / h;
  for (let c = 0; c < 16; c += 4) { m[c] += kx * m[c + 3]; m[c + 1] += ky * m[c + 3]; }
  const lift = (z, dx = 0, dy = 0) => cam.ground + (z - cam.ground) * EX - cam.z - (dx * dx + dy * dy) / (2 * EARTH);
  const project = (x, y, z) => {
    const dx = x - cam.x, dy = y - cam.y, dz = lift(z, dx, dy);
    const f0 = dx * sy + dy * cy, f = f0 * cp + dz * sp;
    if (f < NEAR) return null;
    return [mx + (F * (dx * cy - dy * sy)) / f, my - (F * (-f0 * sp + dz * cp)) / f, f, F / f];
  };
  return { m, F, project, lift, horizon: my + F * Math.tan(cam.pitch) };
}

// What turns a point of the screen, (x, y, 1) with x and y of −1..1, into
// the way it looks (x east, y north, z up), from lens's m: a mat3 as WebGL
// has them. m takes a way to the screen's x, y and w; this undoes that.
export function rays(m) {
  const [x, y, w] = [0, 1, 3].map(r => [0, 1, 2].map(c => m[c * 4 + r]));
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const cols = [cross(y, w), cross(w, x), cross(x, y)];
  const det = x[0] * cols[0][0] + x[1] * cols[0][1] + x[2] * cols[0][2];
  return Float32Array.from(cols.flat(), v => v / det);
}

// How far round the camera may look past me on a w × h screen: I stay in
// the middle half.
export const room = (w, h) => Math.min(0.3, Math.atan((w * 0.25) / Math.max(h * 0.95, w * 0.5)));

// Whether the ground hides (x, y, z) from the camera: a hill, or the far
// side of a hairpin below. ground: a Grid of the ground's heights.
export function hidden(ground, cam, x, y, z) {
  const zz = cam.ground + (z - cam.ground) * EX + 0.6;
  for (let t = 0.1; t < 0.96; t += 0.06) {
    const px = cam.x + (x - cam.x) * t, py = cam.y + (y - cam.y) * t;
    if (!ground.inside(px, py)) continue;
    if (cam.ground + (ground.at(px, py) - cam.ground) * EX > cam.z + (zz - cam.z) * t) return true;
  }
  return false;
}

// How far ahead a box (minx, miny, minz, maxx, maxy, maxz, at o) is at its
// nearest corner; Infinity when it is out of sight: all its corners beyond
// one edge of the screen, or behind the camera.
export function sight(view, cam, box, o = 0) {
  const { m } = view;
  let left = 0, right = 0, below = 0, above = 0, behind = 0, near = Infinity;
  for (let c = 0; c < 8; c++) {
    const dx = box[o + (c & 1 ? 3 : 0)] - cam.x, dy = box[o + (c & 2 ? 4 : 1)] - cam.y, dz = view.lift(box[o + (c & 4 ? 5 : 2)], dx, dy);
    const X = m[0] * dx + m[4] * dy + m[8] * dz + m[12], Y = m[1] * dx + m[5] * dy + m[9] * dz + m[13];
    const W = m[3] * dx + m[7] * dy + m[11] * dz + m[15];
    if (X < -W) left++;
    if (X > W) right++;
    if (Y < -W) below++;
    if (Y > W) above++;
    if (W < NEAR) behind++;
    near = Math.min(near, W);
  }
  return left === 8 || right === 8 || below === 8 || above === 8 || behind === 8 ? Infinity : Math.max(0, near);
}

// How sharp to draw, pixels to a CSS pixel, so a weak GPU keeps up: one of
// `steps`, from coarse to the chosen sharpness (the last). Over each two
// seconds of frames drawn, more than SLOW ms a frame is a step coarser; less
// than FAST ms, a step sharper again, but not within `wait` of going coarser,
// which doubles each time (to 2 minutes), so it does not swing to and fro.
// The ride draws at most every 30 ms: 33 or 40 ms a frame is keeping up.
const SLOW = 55, FAST = 45;
export class Pace {
  constructor(steps) {
    this.steps = steps;
    this.top = steps[steps.length - 1];
    this.i = steps.length - 1;
    this.ms = 0;
    this.n = 0;
    this.wait = 20000;
    this.until = 0;
  }

  get scale() { return this.steps[this.i]; }

  // gap: ms since the frame drawn before this one; now: ms.
  frame(gap, now) {
    if (!(gap > 0 && gap < 1000)) return; // a pause, a hidden page: not a frame's time
    this.ms += gap;
    this.n++;
    if (this.ms < 2000) return;
    const per = this.ms / this.n;
    this.ms = this.n = 0;
    if (per > SLOW && this.i > 0) {
      this.i--;
      this.until = now + this.wait;
      this.wait = Math.min(120000, this.wait * 2);
    } else if (per < FAST && this.i < this.steps.length - 1 && now >= this.until) this.i++;
  }
}

// ---------- building it all ----------

// world: decode()'s; route: unpacked (engine/route.js). Returns typed arrays
// for the GPU, and what is drawn over it (signs) and needs the ground.
// The stages of build, in order, each with its share of the time it takes
// (about: a world of water takes longer over it, one of houses over those).
// build calls its step(stage) as each begins; a bar of how far it is goes by
// the shares.
export const STAGES = [['water', 0.28], ['land', 0.25], ['ground', 0.08], ['road', 0.03], ['roads', 0.09], ['houses', 0.14], ['things', 0.03],
  ['trees', 0.06], ['signs', 0.01], ['pack', 0.03]];

// sky: of it only the season (engine/sky.js's skyOf; without one summer), in
// the colours: its ground and leaves, snow from its line up. The light and
// the weather are the shaders', and may change (view/light.js).
// span: [from, to] m along the route, for a piece of a long route's world
// (nearestD): it draws our road from `from` to `to` and what lies nearest
// that stretch of it; its world.own begins at `from`. held: the spans of
// the pieces drawn with it, its own and its neighbours': its far ground
// lies under their near ground (docs/world3d.md, "A world in pieces").
// lines: those painted across our road (lines.js).
export function build(world, route, { detail = 1, step, sky, span, held = span && [span], lines = [] } = {}) {
  const t0 = Date.now(), DET = DETAILS[detail];
  const [s0, s1] = span || [0, Infinity];
  const within = (d, [a, b]) => d >= a && (d < b || b >= route.total);
  const ours = d => within(d, [s0, s1]);
  const nearest = span && nearestD(route, world.lat0, world.lon0);
  const mine = nearest ? (x, y) => ours(nearest(x, y)) : () => true;
  if (span && world.own && world.own.length !== route.n) {
    const own = Array(route.n).fill(null), o = Math.round(s0 / route.step);
    world.own.forEach((x, k) => { if (o + k < route.n) own[o + k] = x; });
    world = { ...world, own };
  }
  // How far it is: step(stage) as each of STAGES begins.
  const phase = stage => step?.(stage);
  // How its region looks and its country marks its roads (looks.js).
  const style = world.style || 'nl', S = region(style), C = country(world.land), hill = S.hill;
  const season = sky?.season || 'summer', lat = sky?.lat ?? world.lat0, now = seasonColours(season, lat, hill, S), snowy = snowLine(season, lat);
  const own = now.ground;
  // Snow, 0..1, at height z on a slope this steep (0 flat): from the line
  // up, but not on a face too steep to hold it.
  const snowAt = (z, steep = 0) => Math.max(smooth(snowy + 200, snowy + 400, z), smooth(snowy, snowy + 150, z) * (1 - smooth(0.2, 0.45, steep)));
  // Which signs stand along it: the numbered hairpins of the Alpe ('bends'),
  // a post every kilometre of a climb ('km').
  const signsOf = new Set((world.signs || '').split(' '));
  // The side of the road the riders keep to, as its country drives: 1 right, -1 left.
  const riding = C.left ? -1 : 1;
  const { near, cls, far, view } = world;
  const kx = M * Math.cos((world.lat0 * Math.PI) / 180);

  // The road every ROAD_STEP m: where, how high, which way, what kind.
  const road = [];
  const place = placer(route, world.lat0, world.lon0);
  // And one at its very end, so a lap's road runs on into its start.
  const ds = [];
  for (let d = 0; d <= route.total + 1e-6; d += ROAD_STEP) ds.push(d);
  if (ds.at(-1) < route.total - 0.05) ds.push(route.total);
  // Its look: the class of the map's road at the nearest point, the surface
  // of its stretch (surfaces), from where that begins.
  const kinds = steady(world.own || []), surface = surfaces(world, route), kindAt = d => surface.find(([a, b]) => d >= a && d < b)?.[2];
  for (const d of ds) {
    const i = Math.min(kinds.length - 1, Math.round(d / route.step)), [k, src] = kinds[i] || ['', i];
    road.push({ d, ...place(Math.min(d, route.total - 1e-6)), k, q: roadOf([k], S, kindAt(d + (src - i) * route.step)) });
  }
  // The way it faces there, up its slope as drawn (EX).
  road.forEach((p, n) => {
    const a = road[Math.max(0, n - 1)], b = road[Math.min(road.length - 1, n + 1)], g = ((b.z - a.z) * EX) / Math.max(1, b.d - a.d);
    p.up = [-g * Math.sin(p.dir), -g * Math.cos(p.dir), 1];
  });
  // The road's samples in buckets of 25 m, to find the nearest quickly.
  const BUCKET = 25;
  const buckets = new Map();
  road.forEach((p, n) => { const key = `${Math.floor(p.x / BUCKET)},${Math.floor(p.y / BUCKET)}`; (buckets.get(key) || buckets.set(key, []).get(key)).push(n); });
  // Each sample of the road within R m of (x, y).
  const around = (x, y, R, fn) => {
    const r = Math.ceil(R / BUCKET), bx = Math.floor(x / BUCKET), by = Math.floor(y / BUCKET);
    for (let i = bx - r; i <= bx + r; i++) for (let j = by - r; j <= by + r; j++) for (const n of buckets.get(`${i},${j}`) || []) fn(road[n], n);
  };
  const nearRoad = (x, y, R) => {
    let best = Infinity, at2 = -1;
    around(x, y, R, (p, n) => { const d = Math.hypot(p.x - x, p.y - y); if (d < best) { best = d; at2 = n; } });
    return { d: best, n: at2 };
  };

  const wet = k => k === WATER || k === SEA;
  const N = near.w * near.h;
  phase('water');
  // Water lies flat: each cell of it as low as the lowest water within
  // 150 m. A map's heights can be older than its water (a channel dug
  // since), and a cell on the shore can have the land's height: else the
  // water stands up its banks in steps, or on a slope.
  const flat = Float32Array.from(near.data), isWet = new Uint8Array(N);
  {
    const { w, h } = near, r = Math.round(150 / near.cell), row = new Float32Array(N).fill(Infinity);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) isWet[j * w + i] = wet(cls.nearest(near.x(i), near.y(j))) ? 1 : 0;
    for (let j = 0; j < h; j++) {
      if (!isWet.subarray(j * w, (j + 1) * w).includes(1)) continue;
      for (let i = 0; i < w; i++) {
        let m = Infinity;
        for (let x = Math.max(0, i - r); x <= Math.min(w - 1, i + r); x++) if (isWet[j * w + x]) m = Math.min(m, near.data[j * w + x]);
        row[j * w + i] = m;
      }
    }
    for (let k = 0; k < N; k++) {
      if (!isWet[k]) continue;
      const i = k % w, j = (k - i) / w;
      for (let y = Math.max(0, j - r); y <= Math.min(h - 1, j + r); y++) flat[k] = Math.min(flat[k], row[y * w + i]);
    }
  }
  const F = new Grid(near, flat);
  // Bridges: where the road runs 3 m or more over the land, or over water,
  // for 20 m or more, and over water somewhere on the way. There the land
  // is not filled up to the road (else a bridge is a dike): it stays, under
  // a deck on piers.
  const deck = new Uint8Array(road.length);
  const over = p => p.z - F.at(p.x, p.y) >= 3 || wet(cls.nearest(p.x, p.y));
  for (let a = 0; a < road.length;) {
    if (!over(road[a])) { a++; continue; }
    let b = a, water = false;
    for (; b < road.length && over(road[b]); b++) water ||= wet(cls.nearest(road[b].x, road[b].y));
    if (water && road[b - 1].d - road[a].d >= 20) deck.fill(1, a, b);
    a = b;
  }

  // A bridge's other roads beside ours (the cars on the Waalbrug, a path on
  // its far side): how far they reach to the left [0] and right [1] of our
  // middle, so its deck is one, as wide as all of them.
  // Only those that join on (JOIN; a main road is often a lane or two
  // wider than the map's width); a bridge of its own beside ours, over the
  // water between, stays apart.
  const beside = [new Float32Array(road.length), new Float32Array(road.length)];
  const lanes = [new Map(), new Map()];
  for (const [k, surf, pts, bridge] of world.roads || []) {
    if (bridge !== 1) continue;
    const hw = sideOf([k, surf], S).w / 2;
    for (let i = 0; i + 1 < pts.length; i++) {
      const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], l = Math.hypot(x1 - x0, y1 - y0), dir = Math.atan2(x1 - x0, y1 - y0);
      for (let t = 0; t <= l; t += 2) {
        const x = x0 + ((x1 - x0) * t) / (l || 1), y = y0 + ((y1 - y0) * t) / (l || 1), hit = nearRoad(x, y, 30);
        if (hit.n < 0 || !deck[hit.n] || Math.abs(Math.cos(dir - road[hit.n].dir)) < 0.9) continue;
        const p = road[hit.n], o = (x - p.x) * Math.cos(p.dir) - (y - p.y) * Math.sin(p.dir);
        if (Math.abs(o) < p.q.w / 2 + hw * 0.5) continue;
        const m = lanes[o > 0 ? 1 : 0];
        (m.get(hit.n) || m.set(hit.n, []).get(hit.n)).push([Math.abs(o) - hw, Math.abs(o) + hw]);
      }
    }
  }
  lanes.forEach((m, e) => {
    for (const [n, list] of m) {
      let edge = road[n].q.w / 2;
      for (const [inner, outer] of list.sort((a, b) => a[0] - b[0])) if (inner <= edge + JOIN) edge = Math.max(edge, outer);
      if (edge > road[n].q.w / 2) beside[e][n] = edge;
    }
  });
  for (const r of beside) {
    const was = r.slice();
    for (let n = 0; n < road.length; n++) {
      let m = 0;
      if (deck[n]) for (let k = Math.max(0, n - 4); k <= Math.min(road.length - 1, n + 4); k++) if (deck[k]) m = Math.max(m, was[k]);
      r[n] = m;
    }
  }
  // The outer edge of the deck, or of the road, each side (e: -1 left, 1 right).
  const edgeOf = (n, e) => { const r = beside[e > 0 ? 1 : 0][n]; return r > road[n].q.w / 2 + 1 ? r + 0.3 : road[n].q.w / 2 + 0.45; };

  phase('land');
  // The ground under and beside the road follows the road's height (cut and
  // fill): flat to 8 m, the land itself from 40 m. Water keeps its own level
  // (moved as the land round it is), and the land under a bridge.
  const R = 45;
  const dist = new Float32Array(N).fill(1e9), top = new Float32Array(N), from = new Float32Array(N);
  const zn = new Float32Array(N), bridged = new Uint8Array(N);
  for (const [n, p] of road.entries()) {
    const ci = (p.x - near.x0) / near.cell - 0.5, cj = (near.y1 - p.y) / near.cell - 0.5, r = Math.ceil(R / near.cell);
    for (let j = Math.max(0, Math.floor(cj) - r); j <= Math.min(near.h - 1, Math.ceil(cj) + r); j++) {
      for (let i = Math.max(0, Math.floor(ci) - r); i <= Math.min(near.w - 1, Math.ceil(ci) + r); i++) {
        const dd = Math.hypot((i - ci) * near.cell, (j - cj) * near.cell), k = j * near.w + i;
        // Under the road itself a hand lower, so it never shows through between samples.
        if (dd < dist[k]) { dist[k] = dd; top[k] = p.z - (dd < p.q.w / 2 + 3 ? 0.2 : 0); from[k] = p.d; zn[k] = p.z; bridged[k] = deck[n]; }
      }
    }
  }
  // Between two legs of a hairpin the ground stays under the lower one, and
  // the upper stands on its bank (below): as high as the upper it would be a
  // terrace, that hides from the lower leg who rides up there.
  const cap = new Float32Array(N).fill(Infinity);
  for (const p of road) {
    const under = p.q.w / 2 + near.cell * 1.2;
    const ci = (p.x - near.x0) / near.cell - 0.5, cj = (near.y1 - p.y) / near.cell - 0.5, r = Math.ceil(under / near.cell);
    for (let j = Math.max(0, Math.floor(cj) - r); j <= Math.min(near.h - 1, Math.ceil(cj) + r); j++) {
      for (let i = Math.max(0, Math.floor(ci) - r); i <= Math.min(near.w - 1, Math.ceil(ci) + r); i++) {
        const k = j * near.w + i;
        if (Math.abs(p.d - from[k]) > under + 1 && Math.hypot((i - ci) * near.cell, (j - cj) * near.cell) < under) cap[k] = Math.min(cap[k], p.z - 0.3);
      }
    }
  }
  // The height map and the route's own heights can differ by tens of
  // metres over a stretch (a map of 10 m to 30 m on a steep face; a route's
  // heights from elsewhere): the land round the road is moved to the road's
  // height, smoothly, and less and less up to 300 m from it. On a grid of
  // 50 m of the frame (so the same in every piece of a world), from the
  // difference every 25 m of road, each weighed by how near.
  const shift = (() => {
    const C = 50, sx = Math.floor(near.x0 / C) * C, sy = Math.ceil(near.y1 / C) * C;
    const cw = Math.ceil((near.x0 + near.w * near.cell - sx) / C) + 1, ch = Math.ceil((sy - near.y1 + near.h * near.cell) / C) + 1;
    const B = 300, bins = new Map();
    // Not from a bridge, nor from its ramps (within 150 m): their height is
    // the bridge's, not the land's.
    const nearDeck = new Uint8Array(road.length);
    for (let n = 0; n < road.length; n++) if (deck[n]) for (let k = Math.max(0, n - 60); k <= Math.min(road.length - 1, n + 60); k++) nearDeck[k] = 1;
    for (const p of road.filter((_, n) => n % 10 === 0 && !nearDeck[n])) {
      const key = `${Math.floor(p.x / B)},${Math.floor(p.y / B)}`;
      (bins.get(key) || bins.set(key, []).get(key)).push([p.x, p.y, p.z - near.at(p.x, p.y)]);
    }
    const out = new Float32Array(cw * ch);
    for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) {
      const x = sx + i * C, y = sy - j * C, bx = Math.floor(x / B), by = Math.floor(y / B);
      let sw = 0, so = 0, dmin = Infinity;
      for (let a = bx - 1; a <= bx + 1; a++) for (let b = by - 1; b <= by + 1; b++) for (const [px, py, o] of bins.get(`${a},${b}`) || []) {
        const q = (px - x) ** 2 + (py - y) ** 2;
        if (q > 90000) continue;
        const w = Math.exp(-q / 12800);
        sw += w; so += w * o;
        if (q < dmin) dmin = q;
      }
      out[j * cw + i] = sw > 0 ? (so / sw) * smooth(300, 100, Math.sqrt(dmin)) : 0;
    }
    return new Grid({ x0: sx - C / 2, y1: sy + C / 2, cell: C, w: cw, h: ch }, out);
  })();
  const land = new Float32Array(N), ground = new Float32Array(N);
  for (let j = 0; j < near.h; j++) for (let i = 0; i < near.w; i++) {
    const k = j * near.w + i, water = isWet[k];
    const dem = (land[k] = (water ? flat[k] : near.data[k]) + shift.at(near.x(i), near.y(j)));
    ground[k] = Math.min(cap[k], dist[k] > 1e8 || water || bridged[k] ? dem : top[k] + (dem - top[k]) * smooth(8, 40, dist[k]));
  }
  // It never comes up through the road: one sample up the bank of a cutting,
  // or by the higher leg of a hairpin, lifts the grass through the road's
  // edge. Where it is less than UNDER below the road, the samples round that
  // place go down, each by its share in the height there; as that lifts it
  // nowhere, once along the road is enough.
  const G = new Ground(near, ground), L = new Grid(near, land), UNDER = 0.15;
  // The way the ground faces at (x, y), as drawn: over a cell either way, so smooth.
  const upAt = (x, y, e = near.cell) => [((G.at(x - e, y) - G.at(x + e, y)) * EX) / (2 * e), ((G.at(x, y - e) - G.at(x, y + e)) * EX) / (2 * e), 1];
  for (const p of road) {
    const half = p.q.w / 2 + 0.45, n = Math.ceil((2 * half) / (near.cell / 6));
    for (let m = 0; m <= n; m++) {
      const o = -half + (2 * half * m) / n, x = p.x + Math.cos(p.dir) * o, y = p.y - Math.sin(p.dir) * o;
      const over = near.inside(x, y) ? G.at(x, y) - (p.z - UNDER) : 0;
      if (over <= 0) continue;
      const [a, u, b, v, c, w] = G.round(x, y), by = over / (u * u + v * v + w * w);
      ground[a] -= by * u; ground[b] -= by * v; ground[c] -= by * w;
    }
  }
  const D = (x, y) => {
    const i = Math.floor((x - near.x0) / near.cell), j = Math.floor((near.y1 - y) / near.cell);
    return i < 0 || j < 0 || i >= near.w || j >= near.h ? 1e9 : dist[j * near.w + i];
  };

  // Blocks: what is left out, or drawn, at once. Each has a mesh per kind:
  // road (and paths, and walls), mark (the lines on it), near (the ground
  // round the road, and houses), far (the ground beyond).
  const blocks = new Map();
  const blockSize = BLOCK * TILE * near.cell;
  const blockAt = (x, y, size = blockSize, far = 0) => {
    const bx = Math.floor(x / size), by = Math.floor(y / size), key = `${far}:${size}:${bx},${by}`;
    let b = blocks.get(key);
    if (!b) blocks.set(key, (b = { far, bx, by, box: [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], m: {}, trees: {} }));
    return b;
  };
  const meshOf = (b, kind) => b.m[kind] || (b.m[kind] = new Mesh());
  const grow = (b, x, y, z) => {
    const o = b.box;
    o[0] = Math.min(o[0], x); o[1] = Math.min(o[1], y); o[2] = Math.min(o[2], z);
    o[3] = Math.max(o[3], x); o[4] = Math.max(o[4], y); o[5] = Math.max(o[5], z);
  };
  // Pens for what stands about: 'near' in the blocks (seen from afar),
  // 'deco' in small blocks drawn only near (windows, lamps, hedges), 'road'
  // and 'mark' on the ground. foot: as Pen has it, until it is next asked for.
  const pens = new Map();
  const penAt = (x, y, kind, foot = null) => {
    const b = kind === 'deco' ? blockAt(x, y, DECO, 3) : blockAt(x, y);
    const key = `${b.far}:${b.bx},${b.by}:${kind}`;
    let pen = pens.get(key);
    if (!pen) pens.set(key, (pen = new Pen(meshOf(b, kind), (px, py, pz) => grow(b, px, py, pz), EX)));
    pen.foot = foot;
    return pen;
  };

  // How far each sample is from the road: exactly near it, beyond that as
  // a chamfer, in two sweeps of the grid (a few % too far at most).
  const reach = dist.slice();
  {
    const w = near.w, c1 = near.cell, c2 = near.cell * Math.SQRT2;
    for (let j = 0; j < near.h; j++) for (let i = 0; i < w; i++) {
      const k = j * w + i;
      let v = reach[k];
      if (i > 0) v = Math.min(v, reach[k - 1] + c1);
      if (j > 0) { v = Math.min(v, reach[k - w] + c1); if (i > 0) v = Math.min(v, reach[k - w - 1] + c2); if (i < w - 1) v = Math.min(v, reach[k - w + 1] + c2); }
      reach[k] = v;
    }
    for (let j = near.h - 1; j >= 0; j--) for (let i = w - 1; i >= 0; i--) {
      const k = j * w + i;
      let v = reach[k];
      if (i < w - 1) v = Math.min(v, reach[k + 1] + c1);
      if (j < near.h - 1) { v = Math.min(v, reach[k + w] + c1); if (i < w - 1) v = Math.min(v, reach[k + w + 1] + c2); if (i > 0) v = Math.min(v, reach[k + w - 1] + c2); }
      reach[k] = v;
    }
  }
  // Of a piece with far ground, the near ground reaches its margin from the
  // route, and the far ground lies beyond (and under) it.
  const edge = (nearest && far && world.piece?.margin) || Infinity;
  const far2 = (x, y) => {
    const i = Math.floor((x - near.x0) / near.cell), j = Math.floor((near.y1 - y) / near.cell);
    return i < 0 || j < 0 || i >= near.w || j >= near.h ? 1e9 : reach[j * near.w + i];
  };

  // How far each tile is from the road, which sets how fine it is.
  const tw = Math.ceil((near.w - 1) / TILE), th = Math.ceil((near.h - 1) / TILE);
  const tileFar = new Float32Array(tw * th).fill(1e9);
  for (let tj = 0; tj < th; tj++) for (let ti = 0; ti < tw; ti++) {
    let v = 1e9;
    for (let j = tj * TILE; j <= Math.min(near.h - 1, (tj + 1) * TILE); j++) {
      for (let i = ti * TILE; i <= Math.min(near.w - 1, (ti + 1) * TILE); i++) v = Math.min(v, reach[j * near.w + i]);
    }
    tileFar[tj * tw + ti] = v;
  }
  const stepOf = far => (far < 200 ? 1 : far < 700 ? 2 : far < 1800 ? 4 : 8);
  const tileStep = (ti, tj) => (ti < 0 || tj < 0 || ti >= tw || tj >= th ? 0 : stepOf(tileFar[tj * tw + ti]));

  // The colour of the ground round (x, y), over `foot` m each way: its
  // classes of the material of the one at (x, y) (so the colour is that
  // material's, for its picture: docs/world3d.md, "Materials"), a slope too
  // steep for grass, and snow up high.
  // Beyond the classes the ground at 0 m is the sea (the bake lifts its
  // floor to it), the rest wood, or meadow up high.
  // cut: how far it stands above a mountain road with edge lines beside it,
  // m: such a road was blasted or walled into the slope, and a bank of a
  // few metres over it is rock.
  const acc = [0, 0, 0], ks = new Int8Array(9);
  const colour = (x, y, z, foot, nz, dRoad, cut = 0) => {
    acc[0] = acc[1] = acc[2] = 0;
    const wx = (noise(x, y, 14) - 0.5) * 6, wy = (noise(y + 50, x, 14) - 0.5) * 6;
    let wild = 0, water = 0, outside = 0, n = 0;
    const n25 = noise(x, y, 25), n70 = noise(x, y, 70);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      let k = cls.nearest(x + a * foot + wx, y + b * foot + wy);
      if (k < 0) { outside++; k = z <= 0 ? SEA : z > 1950 ? MEADOW : FOREST; }
      if (k === FOREST || k === MEADOW || k === GRASS || k === SCRUB || (k === HEATH && hill)) wild++;
      if (wet(k)) water++;
      ks[n++] = k;
    }
    const land = ks[4], mat = LAND_MAT[land];
    n = 0;
    for (const k of ks) if (LAND_MAT[k] === mat) n++;
    for (const k of ks) if (LAND_MAT[k] === mat) paint(acc, k, k === FARM ? n70 : n25, 1 / n, own, now.fields);
    const steep = 1 - nz;
    let rock = wild === 9 && dRoad > 45 ? smooth(0.5, 0.85, steep) : water < 5 ? smooth(1.5, 4, cut) * smooth(0.06, 0.2, steep) : 0;
    if (outside) rock = Math.max(rock, Math.min(1, smooth(2250, 2500, z) + smooth(0.35, 0.6, steep)) * (outside / 9));
    // No snow on the water.
    const snow = water > 4 ? 0 : snowAt(z, steep);
    const rk = GROUND[ROCK][0];
    for (let i = 0; i < 3; i++) {
      acc[i] += (rk[i] - acc[i]) * rock;
      acc[i] += (243 - acc[i]) * snow;
    }
    return [acc[0], acc[1], acc[2], water > 4 ? WATER_MAT : LAND_MAT[snow > 0.5 ? SNOW : rock > 0.5 ? ROCK : land]];
  };

  phase('ground');
  // ---------- the near ground, tile by tile ----------
  const gi = (i, j) => ground[Math.min(near.h - 1, Math.max(0, j)) * near.w + Math.min(near.w - 1, Math.max(0, i))];
  for (let tj = 0; tj < th; tj++) for (let ti = 0; ti < tw; ti++) {
    const s = tileStep(ti, tj);
    const run = (a, b) => { const out = []; for (let v = a; v < b; v += s) out.push(v); out.push(b); return out; };
    const is = run(ti * TILE, Math.min(near.w - 1, (ti + 1) * TILE)), js = run(tj * TILE, Math.min(near.h - 1, (tj + 1) * TILE));
    // A piece's own: each square with a corner of its own, so its edge
    // overlaps the next piece's a little, with no gap between.
    const own = nearest && js.map(j => is.map(i => mine(near.x(i), near.y(j)) && reach[j * near.w + i] <= edge));
    if (own && !own.some(r => r.includes(true))) continue;
    const ours4 = (r, q) => !own || own[r][q] || own[r][q + 1] || own[r + 1][q + 1] || own[r + 1][q];
    const b = blockAt(near.x(ti * TILE + TILE / 2), near.y(tj * TILE + TILE / 2));
    const m = meshOf(b, 'near');
    const ids = [];
    const e = s * near.cell;
    for (const j of js) {
      const row = [];
      for (const i of is) {
        const x = near.x(i), y = near.y(j), z = gi(i, j);
        let nx = -((gi(i + s, j) - gi(i - s, j)) * EX) / (2 * e), ny = ((gi(i, j + s) - gi(i, j - s)) * EX) / (2 * e), nz = 1;
        const nn = Math.hypot(nx, ny, nz); nx /= nn; ny /= nn; nz /= nn;
        const k = j * near.w + i, by = hill && dist[k] < 45 && road[Math.min(road.length - 1, Math.round(from[k] / ROAD_STEP))].q.edge;
        const c = colour(x, y, z, Math.max(2.5, e / 2), nz, dist[k], by ? z - zn[k] : 0);
        row.push(m.v(x, y, z, [nx, ny, nz], c, c[3]));
        grow(b, x, y, z);
      }
      ids.push(row);
    }
    for (let r = 0; r + 1 < ids.length; r++) for (let q = 0; q + 1 < ids[r].length; q++) if (ours4(r, q)) m.quad(ids[r][q], ids[r][q + 1], ids[r + 1][q + 1], ids[r + 1][q]);
    // The skirt, down from each edge (of a piece's, its own part).
    const drop = 2 + e * 0.35;
    const skirt = (edge, ok) => {
      const low = edge.map(n => {
        grow(b, m.p[n * 3], m.p[n * 3 + 1], m.p[n * 3 + 2] - drop);
        return m.again(n, -drop);
      });
      for (let q = 0; q + 1 < edge.length; q++) if (!ok || ok[q] || ok[q + 1]) m.quad(edge[q], edge[q + 1], low[q + 1], low[q]);
    };
    // Only where the next tile is of another fineness: else they meet exactly.
    if (tileStep(ti, tj - 1) !== s) skirt(ids[0], own?.[0]);
    if (tileStep(ti, tj + 1) !== s) skirt(ids.at(-1), own?.at(-1));
    if (tileStep(ti - 1, tj) !== s) skirt(ids.map(r => r[0]), own?.map(r => r[0]));
    if (tileStep(ti + 1, tj) !== s) skirt(ids.map(r => r.at(-1)), own?.map(r => r.at(-1)));
  }

  // ---------- the far ground, round it all, and the far view round that ----------
  // A grid round another keeps out of its way: in blocks of `size`, the
  // cells kept (keep, of a cell e cells to a side), `drop` m lower where
  // under it. From `fine` cells off its middle on, of two by two cells; the
  // corners between two of those on their edge, where it meets the fine
  // ones, on the line between them, so no crack shows.
  const belt = (g, size, keep, under, drop, fine = Infinity) => {
    const at = (i, j) => g.data[Math.min(g.h - 1, Math.max(0, j)) * g.w + Math.min(g.w - 1, Math.max(0, i))];
    const coarse = (i, j) => Math.max(Math.abs(i - g.w / 2), Math.abs(j - g.h / 2)) >= fine;
    const gz = (i, j) => (!coarse(i, j) ? at(i, j) : i & 1 ? (at(i - 1, j) + at(i + 1, j)) / 2 : j & 1 ? (at(i, j - 1) + at(i, j + 1)) / 2 : at(i, j));
    const ids = new Map();
    let tags = 0;
    const vert = (b, m, i, j) => {
      const key = m.tag * 1e6 + j * g.w + i;
      if (ids.has(key)) return ids.get(key);
      const x = g.x(i), y = g.y(j);
      const z = gz(i, j) - (under(x, y) ? drop : 0);
      const e = g.cell;
      let nx = -((gz(i + 1, j) - gz(i - 1, j)) * EX) / (2 * e), ny = ((gz(i, j + 1) - gz(i, j - 1)) * EX) / (2 * e), nz = 1;
      const nn = Math.hypot(nx, ny, nz); nx /= nn; ny /= nn; nz /= nn;
      // Of the land as high as it is, lowered or not.
      const c = colour(x, y, gz(i, j), e / 2, nz, 1e9);
      const n = m.v(x, y, z, [nx, ny, nz], c, c[3]);
      grow(b, x, y, z);
      ids.set(key, n);
      return n;
    };
    for (let j = 0; j + 1 < g.h; j++) for (let i = 0; i + 1 < g.w; i++) {
      // Of a block of two by two, its first cell draws it all.
      const big = coarse(i & ~1, j & ~1) && coarse((i & ~1) + 2, j & ~1) && coarse(i & ~1, (j & ~1) + 2) && coarse((i & ~1) + 2, (j & ~1) + 2);
      const e = big ? 2 : 1;
      if ((big && (i & 1 || j & 1)) || i + e >= g.w || j + e >= g.h || !keep(i, j, e)) continue;
      const b = blockAt(g.x(i), g.y(j), size, 1);
      const m = meshOf(b, 'far');
      m.tag ??= tags++;
      m.quad(vert(b, m, i, j), vert(b, m, i + e, j), vert(b, m, i + e, j + e), vert(b, m, i, j + e));
    }
  };
  // Whether (x, y) lies in a grid's square, `shrink` m in from its edge.
  const inside = (g, shrink) => (x, y) => x > g.x0 + shrink && x < g.x0 + g.w * g.cell - shrink && y < g.y1 - shrink && y > g.y1 - g.h * g.cell + shrink;
  const corners = (g, i, j, e, f) => [[0, 0], [e, 0], [0, e], [e, e]].some(([a, b]) => f(g.x(i + a), g.y(j + b)));
  // The far ground under the near ground, 25 m lower but for the last 100 m
  // of it. Of one world under all its near grid, and left out where it lies
  // wholly under it. Of a piece under the near ground of the pieces drawn
  // with it (held), and all of it there: the ride draws the far ground of the
  // piece under the rider alone (view/world3d.js), and a neighbour may not
  // be built yet.
  if (far) {
    const inNear = inside(near, 100);
    const under = !nearest ? inNear : (x, y) => {
      const d = nearest(x, y), k = Math.round(d / route.step);
      return held.some(h => within(d, h)) && Math.hypot(x - (route.lon[k] - world.lon0) * kx, y - (route.lat[k] - world.lat0) * M) < edge - 100;
    };
    belt(far, FAR_BLOCK, (i, j, e) => nearest || corners(far, i, j, e, (x, y) => !inNear(x, y)), under, 25);
  }
  // The far view beyond the far ground, of its own piece too: under it, where
  // its cells reach in, deep enough to stay under every hill of it, to its
  // last row (half a cell in from its square); from half way out, of two by
  // two cells.
  if (far && view) {
    const inFar = inside(far, far.cell / 2);
    belt(view, VIEW_BLOCK, (i, j, e) => corners(view, i, j, e, (x, y) => !inFar(x, y)), inFar, 300, view.w / 4);
  }

  phase('road');
  // ---------- the road ----------
  const verge = hex(S.verge);
  // The lines as its country paints them: down the middle (two, side by
  // side, where it has a double one; a path's as paths have it), along the
  // edges. midOf(q): the line down the middle of a section, or null.
  const marks = ({ c, dash, double }) => ({ c: hex(c), dash, at: double ? [[-0.17, -0.07], [0.07, 0.17]] : [[-0.06, 0.06]] });
  const roadMid = marks(C.mid), pathMid = marks(PATH), edgeLine = hex(C.edge);
  const midOf = q => (q.mid === 'path' ? pathMid : q.mid ? roadMid : null);
  // Where a zebra crosses it (drawn with the things, below), or one of
  // lines: the line down the middle stops 2.5 m either side. zebra[n]: one
  // at sample n.
  const zebra = new Uint8Array(road.length), zebras = [];
  for (const [kind, x, y] of detail > 0 ? world.points || [] : []) {
    const hit = kind === 'crossing' && near.inside(x, y) ? nearRoad(x, y, 30) : { n: -1 }, p = road[hit.n];
    if (p && hit.d <= p.q.w / 2 && p.q.w >= 5 && !deck[hit.n]) { zebra[hit.n] = 1; zebras.push(p.d); }
  }
  const sampleAt = d => Math.min(road.length - 2, Math.max(0, Math.floor(d / ROAD_STEP))); // the one at d, or just before it
  // At the ends of a road that is no loop, whole on it.
  const onIt = d => (route.loop ? d : Math.min(route.total - 1.3, Math.max(1.3, d)));
  const painted = lines.filter(l => ours(l.at)).map(l => ({ ...l, at: onIt(l.at), n: sampleAt(onIt(l.at)) }));
  for (const { at, n } of painted) { zebra[n] = zebra[n + 1] = 1; zebras.push(at, ...(at < 3 && route.loop ? [route.total] : [])); }
  const atZebra = (a, b) => zebras.some(d => a < d + 2.5 && b > d - 2.5);
  // Where the road has been ridden before, more than 40 m back (out and
  // back, or a lap's end on its start): it is there already, drawn once.
  const twice = road.map(A => { let hit = false; around(A.x, A.y, 2, p => { if (!hit && p.d < A.d - 40 && Math.hypot(p.x - A.x, p.y - A.y) < 1) hit = true; }); return hit; });
  // And where it lies on that road, off its middle (a lap that joins it, or
  // leaves it, at an angle): only its surface is drawn, a hand under that
  // road; the lines, the verges and what stands along it are that road's.
  // Else where laps part, the edge lines of both cross over each other.
  const onRoad = road.map((A, n) => {
    let hit = twice[n];
    around(A.x, A.y, 8, p => { if (!hit && p.d < A.d - 40 && Math.hypot(p.x - A.x, p.y - A.y) < p.q.w / 2) hit = true; });
    return hit;
  });
  // ---------- the map's other roads ----------
  // Its roads and paths as points, 2 m apart near ours and 6 m elsewhere,
  // the map's own among them (corner): which way, and where they run. Where
  // one runs along ours (its middle on ours, the same way: the same road) it
  // is ours there and not drawn. Not on the water but on a bridge. Its runs:
  // from a point drawn to the last before one not.
  // How our road ranks where the map has it, as the map's road it runs along
  // (the route's own class is not known where it rides part of one).
  const alongRank = new Uint8Array(road.length);
  // Where ours is a bridge of the map's (over a road, a railway): no road
  // under it meets it.
  const raised = new Uint8Array(road.length);
  const sides = [];
  for (const [k, surf, pts, bridge] of world.roads || []) {
    if (!pts.some(([x, y]) => far2(x, y) <= DET.roads)) continue;
    const q = sideOf([k, surf], S), hw = q.w / 2;
    let zOf = (x, y) => G.at(x, y);
    if (bridge === 1) {
      const run = [0];
      for (let i = 1; i < pts.length; i++) run.push(run[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
      const z0 = G.at(...pts[0]), z1 = G.at(...pts.at(-1)), all = run.at(-1) || 1;
      zOf = (x, y) => {
        const hit = nearRoad(x, y, 30);
        if (hit.n >= 0) return road[hit.n].z - 0.05;
        let best = 0, bd = Infinity;
        for (let i = 0; i < pts.length; i++) { const dd = Math.hypot(pts[i][0] - x, pts[i][1] - y); if (dd < bd) { bd = dd; best = run[i]; } }
        return z0 + ((z1 - z0) * best) / all;
      };
    }
    const P = [];
    for (let i = 0; i + 1 < pts.length; i++) {
      const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], l = Math.hypot(x1 - x0, y1 - y0);
      if (l < 0.05) continue;
      const m = Math.max(1, Math.ceil(l / (Math.min(far2(x0, y0), far2(x1, y1)) < 40 ? 2 : 6)));
      for (let s2 = 0; s2 < m; s2++) P.push({ x: x0 + ((x1 - x0) * s2) / m, y: y0 + ((y1 - y0) * s2) / m, corner: s2 === 0 });
    }
    if (!P.length) continue;
    P.push({ x: pts.at(-1)[0], y: pts.at(-1)[1], corner: true });
    const n = P.length;
    for (let i = 0; i < n; i++) {
      const p = P[i], a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)];
      let dx = b.x - a.x, dy = b.y - a.y;
      const l = Math.hypot(dx, dy) || 1;
      dx /= l; dy /= l;
      // The mitre (of a bridge's band): wider by 1/cos of half the turn at a corner of the map's line.
      let k2 = 1;
      if (p.corner && i > 0 && i < n - 1) {
        const ux = p.x - a.x, uy = p.y - a.y, vx = b.x - p.x, vy = b.y - p.y, lu = Math.hypot(ux, uy) || 1, lv = Math.hypot(vx, vy) || 1;
        k2 = 1 / Math.max(0.5, Math.sqrt((1 + (ux * vx + uy * vy) / (lu * lv)) / 2));
      }
      p.s = i ? P[i - 1].s + Math.hypot(p.x - P[i - 1].x, p.y - P[i - 1].y) : 0;
      p.rx = dy * k2; p.ry = -dx * k2;
      p.off = !near.inside(p.x, p.y) || (bridge !== 1 && wet(cls.nearest(p.x, p.y)));
      p.under = p.along = false;
      if (far2(p.x, p.y) < 30) {
        const hit = nearRoad(p.x, p.y, 25);
        if (hit.n >= 0) {
          const o = road[hit.n], along = Math.abs(dx * Math.sin(o.dir) + dy * Math.cos(o.dir)) > 0.85;
          // Its middle on ours: under it (a junction), or ours itself.
          if (hit.d < o.q.w / 2 - 0.2) {
            p.under = true;
            if (along) { p.off = p.along = true; alongRank[hit.n] = Math.max(alongRank[hit.n], rankOf(k)); if (bridge === 1) raised[hit.n] = 1; }
          }
        }
      }
      p.z = zOf(p.x, p.y);
    }
    sides.push({ k, surf, q, hw, bridge, pts, P, zOf, runs: [] });
  }
  // Ours where it rides part of a road, or the map has it a few metres
  // apart (the ring of a roundabout the route cuts inside): a road of the
  // class ours has there (the route's own, else of what runs along it), the
  // same way, over ours.
  const rankAt = n => {
    if (road[n].k) return rankOf(road[n].k);
    let v = 1;
    for (let t = Math.max(0, n - 4); t <= Math.min(road.length - 1, n + 4); t++) v = Math.max(v, alongRank[t]);
    return v;
  };
  for (const { k, hw, bridge, P } of sides) {
    if (bridge === 1) continue;
    for (let i = 0; i < P.length; i++) {
      const p = P[i], a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)];
      if (p.off || far2(p.x, p.y) > 12) continue;
      const hit = nearRoad(p.x, p.y, 15), o = road[hit.n];
      if (hit.n < 0 || hit.d > o.q.w / 2 + hw - 0.1 || rankOf(k) !== rankAt(hit.n)) continue;
      const dx = b.x - a.x, dy = b.y - a.y;
      if (Math.abs(dx * Math.sin(o.dir) + dy * Math.cos(o.dir)) > 0.85 * (Math.hypot(dx, dy) || 1)) p.off = p.under = p.along = true;
    }
  }
  // Its runs. One under 20 m from a stretch of ours to another, or to its
  // road's end within 10 m of ours (the corner of the map's that ours cuts
  // where it turns), is ours too. One that crosses ours where ours is no
  // bridge meets it: a crossing, its two halves two arms (not drawn over ours).
  const aloft = n => { for (let t = Math.max(0, n - 4); t <= Math.min(road.length - 1, n + 4); t++) if (deck[t] || raised[t]) return true; return false; };
  for (const r of sides) {
    const { P } = r, n = P.length, near10 = p => { const h = nearRoad(p.x, p.y, 15); return h.n >= 0 && h.d < 10; };
    if (r.bridge !== 1) for (let i = 1; i < n - 1; i++) {
      if (!P[i].under || P[i].off || P[i - 1].under || P[i - 1].off) continue;
      let j = i;
      while (j + 1 < n && P[j + 1].under && !P[j + 1].off) j++;
      const mid = P[(i + j) >> 1], hit = nearRoad(mid.x, mid.y, 15);
      if (j + 1 < n && !P[j + 1].off && hit.n >= 0 && !aloft(hit.n)) for (let t = i; t <= j; t++) P[t].off = P[t].cross = true;
      i = j;
    }
    for (let i = 0; i < n;) {
      if (P[i].off) { i++; continue; }
      let j = i;
      while (j + 1 < n && !P[j + 1].off) j++;
      const a = i > 0 && P[i - 1].along, b = j + 1 < n && P[j + 1].along;
      if (P[j].s - P[i].s < 20 && ((a && b) || (a && j === n - 1 && near10(P[j])) || (b && i === 0 && near10(P[i])))) {
        for (let t = i; t <= j; t++) P[t].off = P[t].along = true;
      } else if (j > i) r.runs.push({ i, j });
      i = j + 1;
    }
  }
  // ---------- the roads as one surface ----------
  // Each run a way (paving.js): its line widened to its width, square
  // across where the run was cut off (the water, the edge of the world),
  // round where its road ends. One that comes onto ours (its end on ours,
  // where it leaves ours, or across it) goes on to ours' middle, where it
  // meets ours in a junction: those within 6 m along ours in one. Two ways
  // of the same road end to end are one; where more meet, or one ends on
  // another, a junction too. In each the kerbs between its arms
  // (junction.js).
  const kerbOf = k => (/cycleway|footway|path|bridleway|steps|pedestrian|sidewalk/.test(k) ? 1.5 : k === 'track' || k === 'service' ? 2.5 : rankOf(k) >= 4 ? 6 : 4);
  // Of our road: where another road leaves its side (mouth, each side: 0
  // left, 1 right), and where it gives way (bare: no lines on it there).
  const mouth = [new Uint8Array(road.length), new Uint8Array(road.length)], bare = new Uint8Array(road.length);
  const mark = (flags, d0, a, b) => { for (let k = Math.max(0, Math.ceil((d0 + a) / ROAD_STEP)); k < road.length && road[k].d <= d0 + b; k++) flags[k] = 1; };
  const on = dd => (route.loop ? dd : Math.min(route.total - 1e-6, Math.max(0, dd)));
  // A run's point s m along it.
  const pointAt = (P, i, j, s) => {
    let t = i;
    while (t + 1 < j && P[t + 1].s < s) t++;
    const A = P[t], B = P[t + 1], f = B.s > A.s ? Math.min(1, Math.max(0, (s - A.s) / (B.s - A.s))) : 0;
    return { x: A.x + (B.x - A.x) * f, y: A.y + (B.y - A.y) * f };
  };
  // The sample nearest (x, y); of a road ridden again, the first time's.
  const firstAt = (x, y, R) => {
    const hit = nearRoad(x, y, R);
    if (hit.n < 0 || !onRoad[hit.n]) return hit;
    let n = hit.n;
    around(x, y, R, (p, k) => { if (!onRoad[k] && k < n && Math.hypot(p.x - x, p.y - y) < hit.d + 1.5) n = k; });
    return { n, d: Math.hypot(road[n].x - x, road[n].y - y) };
  };
  // The map's points where roads that are ours there end or bend, with
  // ours along them on both sides: what ends at one meets ours, also where
  // ours cuts the corner of the map's (not where the other half of a dual
  // carriageway comes beside ours on one side only).
  const spot = ([x, y]) => `${Math.round(x * 10)},${Math.round(y * 10)}`, sidesOf = new Map();
  sides.forEach(({ P }, k) => {
    const ends = P.filter((p, i) => p.corner || i === P.length - 1);
    for (const p of P) if (p.along) for (const e of ends) if (Math.abs(e.s - p.s) < 15) {
      const at = spot([e.x, e.y]);
      (sidesOf.get(at) || sidesOf.set(at, new Set()).get(at)).add(`${k}${p.s < e.s ? '<' : '>'}`);
    }
  });
  const ourNodes = new Set([...sidesOf].filter(([, s]) => s.size > 1).map(([at]) => at));
  // Where a way's end e, near ours' sample n, comes onto ours' middle: on
  // straight as it runs, or (along it, more or less) across: m along ours.
  const onto = (pts, e, n) => {
    const [px, py] = e ? pts.at(-1) : pts[0], [qx, qy] = e ? pts.at(-2) || pts[0] : pts[1] || pts[0], O = road[n];
    const ux = px - qx, uy = py - qy, ul = Math.hypot(ux, uy) || 1, Dx = Math.sin(O.dir), Dy = Math.cos(O.dir), c = (ux * Dy - uy * Dx) / ul;
    const f = Math.abs(c) > 0.35 ? ((O.x - px) * Dy - (O.y - py) * Dx) / c : 0, hx = px + (ux / ul) * f, hy = py + (uy / ul) * f;
    return O.d + (f >= 0 && f < 15 ? (hx - O.x) * Dx + (hy - O.y) * Dy : (px - O.x) * Dx + (py - O.y) * Dy);
  };
  // Each end of a way: 'cut' (square), 'end' of its road (round, or a
  // junction of the map's), 'ours' (at[e] m along ours).
  const ways = [];
  for (const r of sides) {
    if (r.bridge === 1) continue;
    for (const { i, j } of r.runs) {
      const P = r.P, w = { r, rank: rankOf(r.k), pts: P.slice(i, j + 1).filter((p, t) => p.corner || t === 0 || t === j - i).map(p => [p.x, p.y]),
        ends: ['cut', 'cut'], at: [-1, -1], len: P[j].s - P[i].s };
      for (const e of [0, 1]) {
        const end = e ? j : i, p = P[end], next = P[e ? j + 1 : i - 1], cut = !!next && (next.along || next.cross), own = end === 0 || end === P.length - 1;
        if (!cut && !own) continue;
        const hit = firstAt(p.x, p.y, 15);
        let ours = hit.n >= 0 && !aloft(hit.n) && (cut || hit.d <= road[hit.n].q.w / 2 + 3 || ourNodes.has(spot([p.x, p.y])));
        // Where it leaves ours, it meets ours only if it goes its own way: one
        // still beside ours 15 m on is the same road mapped twice.
        if (ours && cut) {
          const by = pointAt(P, i, j, p.s + (e ? -1 : 1) * Math.min(15, w.len)), o = nearRoad(by.x, by.y, 30);
          ours = !(o.n >= 0 && o.d < road[o.n].q.w / 2 + r.hw + 1);
        }
        if (ours) { w.ends[e] = 'ours'; w.at[e] = onto(w.pts, e, hit.n); } else if (own) w.ends[e] = 'end';
      }
      ways.push(w);
    }
  }
  // The ends and the map's points of the ways, by where they lie: [{ w, e }] an end, [{ w, v }] a point between.
  const byPoint = () => {
    const at = new Map(), add = (p, x) => { const k = spot(p); (at.get(k) || at.set(k, []).get(k)).push(x); };
    for (const w of ways) {
      if (w.gone) continue;
      w.pts.forEach((p, v) => (v === 0 || v === w.pts.length - 1 ? add(p, { w, e: v ? 1 : 0 }) : add(p, { w, v })));
    }
    return at;
  };
  // Two ways of a road that end on each other, and nothing else there: one,
  // along each chain of them from its first.
  for (const list of byPoint().values()) {
    const [a, b] = list;
    if (list.length !== 2 || a.e === undefined || b.e === undefined || a.w === b.w) continue;
    if (a.w.ends[a.e] !== 'end' || b.w.ends[b.e] !== 'end' || a.w.r.k !== b.w.r.k || a.w.r.surf !== b.w.r.surf) continue;
    (a.w.next ||= [null, null])[a.e] = [b.w, b.e];
    (b.w.next ||= [null, null])[b.e] = [a.w, a.e];
  }
  for (const w of ways) {
    if (!w.next || w.seen) continue;
    // Back to its first (or round a ring to itself), then on from there.
    let first = w, e = 0;
    while (first.next?.[e] && first.next[e][0] !== w) [first, e] = [first.next[e][0], 1 - first.next[e][1]];
    const pts = e ? [...first.pts].reverse() : [...first.pts], ends = [first.ends[e], null], at = [first.at[e], -1];
    let cur = first, o = 1 - e, len = first.len;
    first.seen = true;
    while (cur.next?.[o] && !cur.next[o][0].seen) {
      const [nw, ne] = cur.next[o];
      for (const p of (ne ? [...nw.pts].reverse() : nw.pts).slice(1)) pts.push(p);
      nw.seen = nw.gone = true;
      len += nw.len;
      [cur, o] = [nw, 1 - ne];
    }
    ends[1] = cur.ends[o];
    at[1] = cur.at[o];
    Object.assign(first, { pts, ends, at, len });
  }
  // An arm of a way, from its point v out, one way (dir).
  const armOf = (w, v, dir) => ({ line: dir > 0 ? w.pts.slice(v) : w.pts.slice(0, v + 1).reverse(), w: w.r.hw, r: kerbOf(w.r.k), rank: w.rank, q: w.r.q, way: w });
  const knots = [];
  // Where the map's ways meet: a point with three arms or more.
  for (const list of byPoint().values()) {
    if (list.reduce((t, x) => t + (x.e === undefined ? 2 : 1), 0) < 3) continue;
    const arms = [];
    for (const x of list) {
      if (x.e !== undefined) { x.w.ends[x.e] = 'knot'; arms.push(armOf(x.w, x.e ? x.w.pts.length - 1 : 0, x.e ? -1 : 1)); continue; }
      // A road through: its two arms, the one the other's.
      arms.push({ ...armOf(x.w, x.v, -1), from: arms.length + 1 }, { ...armOf(x.w, x.v, 1), from: arms.length });
    }
    knots.push({ at: arms[0].line[0], arms, K: kerbs(arms) });
  }
  // A scrap of a way that meets nothing at either end is left out.
  for (const w of ways) if (w.len < MIN_PIECE && w.ends.every(e => e === 'cut' || e === 'end')) w.gone = true;
  // Where ways come onto ours: those within 1.5 m along ours in one
  // junction, where they come on the middle; each way on to there. Our two arms there,
  // each as ours runs, as it ranks on its side. One that runs on along ours
  // either way, and still lies beside it 20 m out, is ours mapped a little
  // apart (a roundabout's ring where the route cuts inside it): no arm, and
  // it stops square. A scrap with both ends in one junction lies on ours:
  // left out.
  const meets = ways.flatMap(w => (w.gone ? [] : [0, 1].filter(e => w.ends[e] === 'ours').map(e => ({ w, e, d: w.at[e] })))).sort((a, b) => a.d - b.d);
  for (let g = 0; g < meets.length;) {
    let h = g;
    while (h + 1 < meets.length && meets[h + 1].d - meets[g].d <= 1.5) h++;
    const group = meets.slice(g, h + 1), d0 = on(group[(group.length - 1) >> 1].d), n0 = Math.max(0, Math.min(road.length - 1, Math.round(d0 / ROAD_STEP)));
    const O = { ...place(d0), q: road[n0].q, k: road[n0].k };
    g = h + 1;
    const ourArm = dir => {
      const line = [[O.x, O.y]];
      for (let t = 2; t <= 24; t += 2) {
        const dd = d0 + dir * t;
        if (!route.loop && (dd < 0 || dd > route.total)) break;
        const p = place(on(dd));
        line.push([p.x, p.y]);
      }
      const k = Math.max(0, Math.min(road.length - 1, Math.round(on(d0 + dir * 10) / ROAD_STEP)));
      return { line, w: O.q.w / 2, r: kerbOf(O.k), rank: rankAt(k), q: road[k].q, ours: dir };
    };
    // Ours one road through: each the other's from (mainOf).
    const arms = [ourArm(-1), ourArm(1)].filter(a => a.line.length > 4);
    if (arms.length === 2) { arms[0].from = 1; arms[1].from = 0; }
    const ourWays = arms.map(a => wayOut(a.line, 8));
    // How far a point lies to the left of ours' middle there.
    const left = ([x, y]) => (y - O.y) * Math.sin(O.dir) - (x - O.x) * Math.cos(O.dir);
    // Whether a line from there, of a road hw m to each side, lies beside ours 20 m out.
    const alongside = (line, hw) => {
      let [x, y] = line.at(-1);
      for (let i = 1, s = 0; i < line.length; i++) {
        const l = Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
        if (s + l >= 20) { const f = (20 - s) / l; x = line[i - 1][0] + (line[i][0] - line[i - 1][0]) * f; y = line[i - 1][1] + (line[i][1] - line[i - 1][1]) * f; break; }
        s += l;
      }
      const hit = nearRoad(x, y, 30);
      return hit.n >= 0 && hit.d < road[hit.n].q.w / 2 + hw + 2;
    };
    for (const { w, e } of group) {
      if (w.gone) continue;
      if (group.some(o => o.w === w && o.e !== e)) { w.gone = true; continue; }
      // Its points past ours' middle left out: on to the middle, not back to it.
      const toward = e ? w.pts : w.pts.reverse(), from = toward.findLast(p => Math.hypot(p[0] - O.x, p[1] - O.y) > 4);
      const s = from ? Math.sign(left(from)) : 0;
      while (s && toward.length > 1 && Math.sign(left(toward.at(-1))) !== s) toward.pop();
      if (!e) w.pts.reverse();
      const line = [[O.x, O.y], ...(e ? [...w.pts].reverse() : w.pts)], u = wayOut(line, 8);
      if (!u || (ourWays.some(v => v && v[0] * u[0] + v[1] * u[1] > 0.9) && alongside(line, w.r.hw))) { w.ends[e] = 'cut'; continue; }
      if (e) w.pts.push([O.x, O.y]); else w.pts.unshift([O.x, O.y]);
      arms.push({ ...armOf(w, e ? w.pts.length - 1 : 0, e ? -1 : 1) });
    }
    if (arms.every(a => a.ours)) continue;
    const K = kerbs(arms);
    // Ours draws its own corner.
    K.kerbs = K.kerbs.filter(k => !(arms[k.i].ours && arms[k.j].ours));
    knots.push({ at: [O.x, O.y], arms, K, d0, n0 });
  }
  // Each way's band, each kerb's piece, and our road's band (where it is no
  // bridge): with its box, [x0, y0, x1, y1].
  const boxOf = (pts, m) => {
    const b = [Infinity, Infinity, -Infinity, -Infinity];
    for (const [x, y] of pts) { b[0] = Math.min(b[0], x - m); b[1] = Math.min(b[1], y - m); b[2] = Math.max(b[2], x + m); b[3] = Math.max(b[3], y + m); }
    return b;
  };
  const meet = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
  for (const J of knots) for (const a of J.arms) if (a.way) (a.way.knots ||= []).push(J);
  for (const w of ways) {
    w.knots ||= [];
    if (w.gone) continue;
    w.band = band(w.pts, w.r.hw, w.ends.map(e => e === 'end' || e === 'knot'));
    w.box = boxOf(w.pts, w.r.hw);
    w.c = hex(w.r.q.colour);
  }
  // The main road of each junction (with arms too short to tell, none).
  // A kerb between it and another road is that road's, under the main
  // road, so that the main road's edge runs on along it; else of the
  // higher of its two arms.
  for (const J of knots) {
    const { arms, K } = J;
    J.main = arms.every((_, i) => K.u[i]) ? mainOf(arms.map((a, i) => ({ ...a, u: K.u[i], from: a.from ?? -1 }))) : null;
    for (const k of K.kerbs) {
      const [A, B] = [arms[k.i], arms[k.j]], side = J.main && J.main.includes(k.i) !== J.main.includes(k.j);
      const lead = side ? (J.main.includes(k.i) ? B : A) : A.rank >= B.rank ? A : B, yields = !!J.main && !J.main.includes(arms.indexOf(lead));
      Object.assign(k, { shape: shape(k.ring), box: boxOf(k.ring, 0), rank: lead.rank, ours: !!lead.ours, colour: lead.q.colour, mat: lead.q.mat, yields });
    }
    // A way that gives way here lies under the others of its class.
    if (J.main) arms.forEach((a, i) => { if (a.way && !J.main.includes(i)) a.way.yields = true; });
  }
  const ourBand = [];
  for (let a = 0; a < road.length;) {
    let b = a;
    while (b + 1 < road.length && road[b + 1].q.w === road[a].q.w && aloft(b + 1) === aloft(a)) b++;
    if (b > a && !aloft(a)) {
      const pts = road.slice(a, b + 1).map(p => [p.x, p.y]);
      // Round at its ends: where ours changes in a bend, no wedge between the two.
      ourBand.push({ shape: band(pts, road[a].q.w / 2), box: boxOf(pts, road[a].q.w / 2) });
    }
    a = b + 1;
  }
  // Where other roads leave ours, its sides open (mouth); where it gives
  // way, no lines on it (bare) between its kerbs.
  for (const J of knots) {
    const { arms, K } = J;
    if (J.d0 === undefined) continue;
    const { d0, n0, main } = J, by = [...K.kerbs.map(k => k.shape), ...arms.filter(a => a.way?.band).map(a => a.way.band)];
    const open = n => {
      const p = road[n], o = p.q.w / 2 + 0.3, lx = -Math.cos(p.dir), ly = Math.sin(p.dir);
      if (covers(by, p.x + lx * o, p.y + ly * o)) mouth[0][n] = 1;
      if (covers(by, p.x - lx * o, p.y - ly * o)) mouth[1][n] = 1;
    };
    for (let n = n0; n >= 0 && road[n].d > d0 - 25; n--) open(n);
    for (let n = n0 + 1; n < road.length && road[n].d < d0 + 25; n++) open(n);
    if (!(main && arms[main[0]].ours && arms[main[1]].ours)) {
      const back = arms.findIndex(a => a.ours < 0), ahead = arms.findIndex(a => a.ours > 0);
      mark(bare, d0, back >= 0 ? -K.throat[back] : 0, ahead >= 0 ? K.throat[ahead] : 0);
    }
  }
  // Strips along a line [[x, y]], o0 to o1 m to its left, whole or in dashes
  // ([on, every] m): quads [[x, y] × 4].
  function stripsAlong(line, o0, o1, dash) {
    const out = [];
    let s = 0;
    for (let i = 0; i + 1 < line.length; i++) {
      const [x0, y0] = line[i], [x1, y1] = line[i + 1], l = Math.hypot(x1 - x0, y1 - y0);
      if (l < 1e-6) continue;
      const nx = -(y1 - y0) / l, ny = (x1 - x0) / l, pt = (f, o) => [x0 + (x1 - x0) * f + nx * o, y0 + (y1 - y0) * f + ny * o];
      const spans = dash ? [] : [[0, l]];
      if (dash) for (let k = Math.floor(s / dash[1]) * dash[1]; k < s + l; k += dash[1]) spans.push([Math.max(0, k - s), Math.min(l, k + dash[0] - s)]);
      for (const [a, b] of spans) if (b > a) out.push([pt(a / l, o0), pt(a / l, o1), pt(b / l, o1), pt(b / l, o0)]);
      s += l;
    }
    return out;
  }
  // Its cross-sections: every 2.5 m in a bend, further apart where it runs
  // straight and even, as long as no point between strays more than 3 cm;
  // on either side of a zebra, where it comes onto a road drawn before, and
  // where a junction's mouth begins or ends.
  const keep = [0];
  const same = (p, q) => p.q.w === q.q.w && p.q.colour === q.q.colour && p.q.mat === q.q.mat && p.q.edge === q.q.edge && p.q.mid === q.q.mid;
  const stray = (a, c, p) => {
    const t = (p.d - a.d) / (c.d - a.d), dx = c.x - a.x, dy = c.y - a.y, l = Math.hypot(dx, dy) || 1;
    return Math.max(Math.abs(((p.x - a.x) * dy - (p.y - a.y) * dx) / l), Math.abs(a.z + (c.z - a.z) * t - p.z), Math.abs(wrap(c.dir - p.dir)) * 4);
  };
  for (let a = 0, b = 1; b < road.length - 1; b++) {
    let ok = road[b + 1].d - road[a].d <= 20 && same(road[a], road[b + 1]) && !zebra[b - 1] && !zebra[b] && !zebra[b + 1] && onRoad[b + 1] === onRoad[a]
      && mouth[0][b + 1] === mouth[0][a] && mouth[1][b + 1] === mouth[1][a] && bare[b + 1] === bare[a];
    for (let i = a + 1; ok && i <= b; i++) ok = stray(road[a], road[b + 1], road[i]) < 0.03;
    if (!ok) { keep.push(b); a = b; }
  }
  keep.push(road.length - 1);
  // Water beside the road, 1 m off its verge: a bridge, or a quay.
  const wetBy = (p, e) => wet(cls.nearest(...across(p, e * (p.q.w / 2 + 1.45))));
  const CONCRETE = hex('#bdbab2'), DECK = hex('#a9a7a0'), RAIL = hex('#9aa3a8');
  const railColour = C.rail !== 'wall' && hex(C.rail);
  // The bank under each edge of the road, down to the ground: where the land
  // falls away, and above all in a hairpin, where the ground between the two
  // legs stays under the lower one. From below, a road above is a slope of
  // the land round it, and never its underside: out at 1 down to 1 across
  // till it meets the ground. Where another stretch of the road comes near
  // first, be it the same hairpin's, it ends there, steeper: a wall of stone.
  const STONE = hex('#a8a296');
  const across = (p, off) => [p.x + Math.cos(p.dir) * off, p.y - Math.sin(p.dir) * off];
  const otherLeg = (x, y, d) => {
    let hit = null;
    around(x, y, 10, p => { if (!hit && Math.abs(p.d - d) > 8 && Math.hypot(p.x - x, p.y - y) < p.q.w / 2 + 1) hit = p; });
    return hit;
  };
  const banks = new Map();
  const bankOf = (n, e) => {
    const key = n * 2 + (e > 0 ? 1 : 0);
    if (banks.has(key)) return banks.get(key);
    const p = road[n], o0 = edgeOf(n, e);
    // On a bridge, or over water, the edge of a deck, or of a quay: 1.1 m
    // of concrete, straight down.
    if (deck[n] || wetBy(p, e)) {
      const out = { o0, o1: o0 + 0.05, z: p.z - 1.1, drop: 1.1, n: [Math.cos(p.dir) * e, -Math.sin(p.dir) * e, 0], c: CONCRETE };
      banks.set(key, out);
      return out;
    }
    let s = 0.5, z = 0;
    for (; s <= 30; s += 0.5) {
      const [x, y] = across(p, e * (o0 + s)), g = G.at(x, y);
      const leg = otherLeg(x, y, p.d);
      // Beside it, as high (out and back a few metres apart): no bank between.
      if (leg && Math.abs(leg.z - p.z) < 1) { s = 0.5; z = p.z; break; }
      if (leg) { s = Math.max(0.5, s - 0.5); z = G.at(...across(p, e * (o0 + s))); break; }
      z = g;
      if (p.z - s <= g) break;
    }
    s = Math.min(s, 30);
    // A hand into the ground, so no slit shows between the two.
    z = Math.min(z, p.z) - 0.4;
    const [x, y] = across(p, e * (o0 + s)), drop = p.z - z;
    const h = Math.hypot(drop * EX, s), nx = (Math.cos(p.dir) * e * drop * EX) / h, ny = (-Math.sin(p.dir) * e * drop * EX) / h, nz = s / h;
    const c = colour(x, y, z, 2.5, nz, 0);
    const t = smooth(3, 6, drop / s) * smooth(1, 2, drop);
    const out = { o0, o1: o0 + s, z, drop, n: [nx, ny, nz], c: [0, 1, 2].map(i => c[i] + (STONE[i] - c[i]) * t), mat: t > 0.5 ? MAT.rock : c[3] };
    banks.set(key, out);
    return out;
  };
  for (let n = 0; n + 1 < keep.length; n++) {
    const A = road[keep[n]], B = road[keep[n + 1]];
    if ((twice[keep[n]] && twice[keep[n + 1]]) || !ours(A.d)) continue;
    const b = blockAt((A.x + B.x) / 2, (A.y + B.y) / 2), under = onRoad[keep[n]] && onRoad[keep[n + 1]];
    const m = meshOf(b, 'road'), mk = meshOf(b, 'mark'), dz = under ? -0.05 : 0;
    const side = (p, off, up = dz) => [p.x + Math.cos(p.dir) * off, p.y - Math.sin(p.dir) * off, p.z + up];
    const strip = (mesh, a0, a1, b0, b1, c, mat = 0) => {
      const pa = side(A, a0), pb = side(A, a1), qb = side(B, b1), qa = side(B, b0);
      const v = [pa, pb, qb, qa].map(([x, y, z], i) => { grow(b, x, y, z); return mesh.v(x, y, z, i < 2 ? A.up : B.up, c, mat); });
      mesh.quad(v[0], v[1], v[2], v[3]);
    };
    const wa = A.q.w / 2, wb = B.q.w / 2;
    if (under) { strip(m, -wa, wa, -wb, wb, hex(B.q.colour), MAT[B.q.mat]); continue; }
    // Where another road leaves ours, a junction's mouth: no verge, bank,
    // edge line or rail on that side; where ours gives way, no lines.
    const open = e => mouth[e > 0 ? 1 : 0][keep[n]] || mouth[e > 0 ? 1 : 0][keep[n + 1]], lines = !bare[keep[n]] && !bare[keep[n + 1]];
    // Its verges: on a deck of the deck's concrete.
    const decked = deck[keep[n]] && deck[keep[n + 1]], [vc, vm] = decked ? [DECK, 0] : [verge, MAT.verge];
    if (!open(-1)) strip(m, -wa - 0.45, -wa, -wb - 0.45, -wb, vc, vm);
    if (!open(1)) strip(m, wa, wa + 0.45, wb, wb + 0.45, vc, vm);
    strip(m, -wa, wa, -wb, wb, hex(B.q.colour), MAT[B.q.mat]);
    // The banks, where there is more than a hand of them to see.
    for (const e of [-1, 1]) {
      const p = bankOf(keep[n], e), q = bankOf(keep[n + 1], e);
      if ((p.drop < 0.7 && q.drop < 0.7) || open(e)) continue;
      const pts = [[...across(A, e * p.o0), A.z], [...across(A, e * p.o1), p.z], [...across(B, e * q.o1), q.z], [...across(B, e * q.o0), B.z]];
      const v = pts.map(([x, y, z], i) => { const k = i < 2 ? p : q; grow(b, x, y, z); return m.v(x, y, z, k.n, k.c, k.mat); });
      m.quad(v[0], v[1], v[2], v[3]);
    }
    if (B.q.edge && lines && !open(-1)) strip(mk, -wa + 0.18, -wa + 0.3, -wb + 0.18, -wb + 0.3, edgeLine, PAINT_MAT);
    if (B.q.edge && lines && !open(1)) strip(mk, wa - 0.3, wa - 0.18, wb - 0.3, wb - 0.18, edgeLine, PAINT_MAT);
    // A line down the middle that runs on (the dashes: below).
    const mid = midOf(B.q);
    if (mid && !mid.dash && lines && !atZebra(A.d + 0.01, B.d - 0.01)) for (const [o0, o1] of mid.at) strip(mk, o0, o1, o0, o1, mid.c, PAINT_MAT);
    // Where the ground falls away beside a mountain road with edge lines (a
    // lane over the meadows has none), but not inside a hairpin: a low stone
    // wall, or the country's steel guard rail on posts. A bridge has its
    // parapets in every place (below).
    if (hill && !deck[keep[n]]) {
      const bend = turn(at(route, Math.max(0, A.d - 8)).dir, at(route, Math.min(route.total, A.d + 8)).dir);
      for (const e of [-1, 1]) {
        if (!A.q.edge || (Math.abs(bend) > 25 && Math.sign(bend) === e) || open(e)) continue;
        const [gx, gy] = side(A, e * (wa + 4));
        if (L.at(gx, gy) >= A.z - 1.2) continue;
        const stone = railColour || hex(Math.floor(A.d / 4) % 2 ? '#a9a398' : '#b3ada1');
        const w0 = e * (wa + 0.5), w1 = e * (wa + 0.9), v0 = e * (wb + 0.5), v1 = e * (wb + 0.9);
        const aside = (o, both) => [Math.cos(A.dir) * o, -Math.sin(A.dir) * o, 0, both];
        const face = (o0, o1, p0, p1, z0, z1, n, P = A, Q = B) => {
          const pts = [side(P, o0, z0), side(P, o1, z1), side(Q, p1, z1), side(Q, p0, z0)];
          const v = pts.map(([x, y, z]) => { grow(b, x, y, z); return m.v(x, y, z, n, stone); });
          m.quad(v[0], v[1], v[2], v[3]);
        };
        if (railColour) {
          face(w0, w0, v0, v0, 0.45, 0.75, aside(-e, 1)); // the rail
          // A post every 4 m, across the road, so it shows as one looks along it.
          for (let d = Math.ceil(A.d / 4) * 4; d < B.d; d += 4) {
            const f = (d - A.d) / (B.d - A.d), o = w0 + (v0 - w0) * f;
            const P = { x: A.x + (B.x - A.x) * f, y: A.y + (B.y - A.y) * f, z: A.z + (B.z - A.z) * f, dir: A.dir };
            face(o - 0.05, o - 0.05, o + 0.05, o + 0.05, 0, 0.7, [Math.sin(A.dir), Math.cos(A.dir), 0, 1], P, P);
          }
          continue;
        }
        face(w0, w0, v0, v0, 0, 0.6, aside(-e)); // facing the road
        face(w0, w1, v0, v1, 0.6, 0.6, LEVEL);  // the top
        face(w1, w1, v1, v1, 0.6, -1.5, aside(e)); // facing away, down the slope
      }
    } else {
      // On a bridge, or over water, a parapet of concrete each side, at the
      // deck's outer edge; where the bridge's roadway lies beside ours, the
      // deck between, a hand lower, and a steel rail at our edge.
      for (const e of [-1, 1]) {
        if (!(deck[keep[n]] && deck[keep[n + 1]]) && !(wetBy(A, e) && wetBy(B, e))) continue;
        const ea = edgeOf(keep[n], e), eb = edgeOf(keep[n + 1], e);
        const aside = (o, both) => [Math.cos(A.dir) * o, -Math.sin(A.dir) * o, 0, both];
        const face = (o0, o1, p0, p1, z0, z1, n, col = CONCRETE) => {
          const pts = [side(A, o0, z0), side(A, o1, z1), side(B, p1, z1), side(B, p0, z0)];
          const v = pts.map(([x, y, z]) => { grow(b, x, y, z); return m.v(x, y, z, n, col); });
          m.quad(v[0], v[1], v[2], v[3]);
        };
        const w0 = e * (ea - 0.15), w1 = e * (ea + 0.05), v0 = e * (eb - 0.15), v1 = e * (eb + 0.05);
        face(w0, w0, v0, v0, 0, 1.05, aside(-e));
        face(w0, w1, v0, v1, 1.05, 1.05, LEVEL);
        face(w1, w1, v1, v1, 1.05, -1.1, aside(e));
        if (ea > wa + 1 || eb > wb + 1) {
          face(e * (wa + 0.45), e * (ea - 0.15), e * (wb + 0.45), e * (eb - 0.15), -0.1, -0.1, LEVEL, DECK);
          face(e * (wa + 0.5), e * (wa + 0.5), e * (wb + 0.5), e * (wb + 0.5), -0.1, 0.75, aside(e, 1), RAIL);
          face(e * (wa + 0.5), e * (wa + 0.62), e * (wb + 0.5), e * (wb + 0.62), 0.75, 0.75, LEVEL, RAIL);
        }
      }
    }
  }
  // The parts of buildings, as the map has them (docs/world3d.md, "Parts of
  // buildings"): a building's parts (those whose boxes touch) together, off
  // the road as a house is, but only the road and 0.3 m kept clear: a path
  // can squeeze past one (the Golden Gate's round the legs of its towers).
  const buildings = [], touch = (a, b) => a[0] <= b[2] + 0.5 && b[0] <= a[2] + 0.5 && a[1] <= b[3] + 0.5 && b[1] <= a[3] + 0.5;
  for (const [ring, top, bottom = 0, roof = '', rh = 0, fc = '', rc = ''] of world.parts || []) {
    if (!(ring?.length > 2) || !near.inside(ring[0][0], ring[0][1])) continue;
    const xs = ring.map(q => q[0]), ys = ring.map(q => q[1]);
    const box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    const q = { ring, top, bottom, map: { roof, rh, fc, rc }, box, x: (box[0] + box[2]) / 2, y: (box[1] + box[3]) / 2, r: Math.hypot(box[2] - box[0], box[3] - box[1]) / 2 };
    const joins = buildings.filter(g => g.some(o => touch(o.box, box)));
    for (const g of joins) buildings.splice(buildings.indexOf(g), 1);
    buildings.push([...joins.flat(), q]);
  }
  // A suspension bridge: where our deck runs through two or more of the
  // map's buildings in parts (its towers) that stand TOWER m or more over it,
  // a cable each side of the deck over their tops, in their colour: between
  // two towers down to 2 m over the deck in the middle, beyond the outer ones
  // down to LOW m over it a quarter of the main span off, or at the deck's
  // end, sagging a SAG-th of that; and hangers every 15 m down to the deck.
  // Where it hangs (hung) there are no piers.
  const STEEL = hex('#8e9ca4'), TOWER = 20, LOW = 1.5, SAG = 40;
  const hung = new Uint8Array(road.length), towers = [], hangs = [];
  for (const all of buildings) {
    const x0 = Math.min(...all.map(q => q.box[0])), y0 = Math.min(...all.map(q => q.box[1])), x1 = Math.max(...all.map(q => q.box[2])), y1 = Math.max(...all.map(q => q.box[3]));
    let n0 = -1, best = Infinity;
    around((x0 + x1) / 2, (y0 + y1) / 2, Math.hypot(x1 - x0, y1 - y0) / 2, (p, n) => {
      const dd = Math.hypot(p.x - (x0 + x1) / 2, p.y - (y0 + y1) / 2);
      if (deck[n] && !twice[n] && p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1 && dd < best) { best = dd; n0 = n; }
    });
    if (n0 < 0) continue;
    const top = Math.min(...all.flatMap(q => q.ring.map(([x, y]) => G.at(x, y)))) + Math.max(...all.map(q => q.top));
    if (top - road[n0].z >= TOWER) towers.push({ n: n0, top, c: all.map(q => colourOf(q.map.fc)).find(Boolean) || STEEL });
  }
  towers.sort((a, b) => a.n - b.n);
  const deckFrom = n => { while (n > 0 && deck[n - 1]) n--; return n; }, deckTo = n => { while (n + 1 < road.length && deck[n + 1]) n++; return n; };
  for (let i = 0, j = 0; i < towers.length; i = j + 1) {
    for (j = i; j + 1 < towers.length && deckFrom(towers[j + 1].n) === deckFrom(towers[i].n);) j++;
    if (j > i) hangs.push(towers.slice(i, j + 1));
  }
  for (const group of hangs) {
    const first = group[0], last = group.at(-1), side = Math.round((group[1].n - first.n) / 4);
    const a = Math.max(deckFrom(first.n), first.n - side), b = Math.min(deckTo(first.n), last.n + side);
    // Each stretch of cable: from n0 at z0 to n1 at z1, sagging s in the middle.
    const runs = [[a, road[a].z + LOW, first.n, first.top, ((first.n - a) * ROAD_STEP) / SAG]];
    for (let k = 0; k + 1 < group.length; k++) {
      const A = group[k], B = group[k + 1];
      runs.push([A.n, A.top, B.n, B.top, (A.top + B.top) / 2 - road[(A.n + B.n) >> 1].z - 2]);
    }
    runs.push([last.n, last.top, b, road[b].z + LOW, ((b - last.n) * ROAD_STEP) / SAG]);
    hung.fill(1, a, b + 1);
    hang(first.c, runs);
  }
  // Where a bridge spans water (not the sea) for 250 m or more, an arch
  // over the middle of it (below), at most 290 m long, with no piers under.
  const spans = [];
  const river = n => deck[n] && !hung[n] && cls.nearest(road[n].x, road[n].y) === WATER;
  for (let a = 0; a < road.length;) {
    if (!river(a)) { a++; continue; }
    let b = a + 1;
    for (let gap = 0; b < road.length && gap * ROAD_STEP <= 10; b++) gap = river(b) ? 0 : gap + 1;
    while (!river(b - 1)) b--;
    const run = road[b - 1].d - road[a].d, L = Math.min(run - 40, 290);
    if (run >= 250 && !twice[a]) spans.push([road[a].d + (run - L) / 2, L]);
    a = b;
  }
  // The piers of a bridge, every 40 m: a wall of concrete across under the
  // deck, down into the land or the water.
  let piers = 0;
  for (let n = 0, last = -Infinity; n < road.length; n++) {
    const p = road[n];
    if (!deck[n] || hung[n] || twice[n] || p.d - last < 40 || spans.some(([d0, L]) => p.d > d0 - 5 && p.d < d0 + L + 5)) continue;
    const z1 = p.z - 1.1, z0 = G.at(p.x, p.y) - 0.5;
    if (z1 - z0 < 2) continue;
    last = p.d;
    piers++;
    if (!ours(p.d)) continue;
    const b = blockAt(p.x, p.y), m = meshOf(b, 'road');
    const ux = Math.sin(p.dir), uy = Math.cos(p.dir), rx = Math.cos(p.dir), ry = -Math.sin(p.dir), a = 0.7, wl = edgeOf(n, -1) - 0.65, wr = edgeOf(n, 1) - 0.65;
    const c = [[-a, -wl], [a, -wl], [a, wr], [-a, wr]].map(([u, v]) => [p.x + ux * u + rx * v, p.y + uy * u + ry * v]);
    for (let i = 0; i < 4; i++) {
      const [x0, y0] = c[i], [x1, y1] = c[(i + 1) % 4], len = Math.hypot(x1 - x0, y1 - y0);
      const out = [(y1 - y0) / len, -(x1 - x0) / len, 0];
      const v = [[x0, y0, z0], [x1, y1, z0], [x1, y1, z1], [x0, y0, z1]].map(([x, y, z]) => {
        grow(b, x, y, z);
        return m.v(x, y, z, out, CONCRETE);
      });
      m.quad(v[0], v[1], v[2], v[3]);
    }
  }
  // The arch over a river: of steel, a sixth as high as it is long; its
  // ribs beside our road and beyond the roadway of the bridge, or each side
  // of ours if it has none, with hangers down to the deck and braces
  // between the ribs overhead.
  for (const [d0, L] of spans) if (ours(d0)) arch(d0, L);
  const bridges = {
    decks: deck.reduce((t, v, n) => t + (v && !deck[n - 1] ? 1 : 0), 0), piers, arches: spans.length, hung: hangs.length,
    // Metres of deck with another road beside ours, on the same deck.
    shared: Math.round(road.reduce((t, p, n) => t + (deck[n] && (edgeOf(n, -1) > p.q.w / 2 + 1 || edgeOf(n, 1) > p.q.w / 2 + 1) ? ROAD_STEP : 0), 0)),
  };
  // The cables of a suspension bridge, in colour c, each side 0.6 m beyond
  // the deck's edge, evened out over 25 m either way, less near its ends (not
  // round a tower's legs), a tube 0.8 m across from one point to the next,
  // 5 m on, from a block of concrete at each end; the hangers every 15 m,
  // from the parapet's top up to the cable, where that is 2 m or more.
  function hang(c, runs) {
    const step = Math.round(5 / ROAD_STEP), every = Math.round(15 / ROAD_STEP), even = Math.round(25 / ROAD_STEP), r = 0.4;
    const a = runs[0][0], b = runs.at(-1)[2];
    const line = [-1, 1].map(e => {
      const raw = [];
      for (let n = a; n <= b; n++) { const p = road[n], o = e * (edgeOf(n, e) + 0.6); raw.push([p.x + Math.cos(p.dir) * o, p.y - Math.sin(p.dir) * o]); }
      return raw.map((_, i) => {
        const k = Math.min(even, i, raw.length - 1 - i), w = raw.slice(i - k, i + k + 1);
        return [w.reduce((t, q) => t + q[0], 0) / w.length, w.reduce((t, q) => t + q[1], 0) / w.length];
      });
    });
    const at3 = (n, e, z) => [...line[e > 0 ? 1 : 0][n - a], z];
    const quad = (pts, ...n) => {
      const b2 = blockAt((pts[0][0] + pts[2][0]) / 2, (pts[0][1] + pts[2][1]) / 2), m = meshOf(b2, 'road');
      const v = pts.map(([x, y, z]) => { grow(b2, x, y, z); return m.v(x, y, z, n, c); });
      m.quad(v[0], v[1], v[2], v[3]);
    };
    // Of eight sides, each corner facing its own way, so it shades round, also close by.
    const tube = (A, B, dir) => {
      const sx = Math.cos(dir), sy = -Math.sin(dir), b2 = blockAt((A[0] + B[0]) / 2, (A[1] + B[1]) / 2), m = meshOf(b2, 'road');
      const ring = Q => Array.from({ length: 8 }, (_, k) => {
        const u = Math.cos((k * Math.PI) / 4), w = Math.sin((k * Math.PI) / 4);
        const x = Q[0] + sx * u * r, y = Q[1] + sy * u * r, z = Q[2] + w * r;
        grow(b2, x, y, z);
        return m.v(x, y, z, [sx * u, sy * u, w], c);
      });
      const ra = ring(A), rb = ring(B);
      for (let k = 0; k < 8; k++) m.quad(ra[k], ra[(k + 1) % 8], rb[(k + 1) % 8], rb[k]);
    };
    for (const n of [a, b]) for (const e of [-1, 1]) {
      if (!ours(road[n].d)) continue;
      const [x, y] = at3(n, e, 0), p = road[n];
      penAt(x, y, 'road').box(x, y, p.z - 1.1, 5, 2.4, LOW + 2.6, Math.atan2(Math.cos(p.dir), Math.sin(p.dir)), CONCRETE);
    }
    for (const [n0, z0, n1, z1, sag] of runs) {
      const zAt = n => { const t = (n - n0) / Math.max(1, n1 - n0); return Math.max(road[n].z + LOW, z0 + (z1 - z0) * t - 4 * sag * t * (1 - t)); };
      for (const e of [-1, 1]) {
        for (let n = n0; n < n1; n += step) {
          const m = Math.min(n1, n + step);
          if (!ours(road[n].d)) continue;
          tube(at3(n, e, zAt(n)), at3(m, e, zAt(m)), road[n].dir);
        }
        // A hanger: two strips across each other, seen from every side.
        for (let n = n0 + every; n < n1; n += every) {
          const z = zAt(n) - r, base = road[n].z + 1.05, dir = road[n].dir;
          if (!ours(road[n].d) || z - base < 2) continue;
          const [x, y] = at3(n, e, 0);
          for (const [ux, uy, nx, ny] of [[Math.sin(dir), Math.cos(dir), Math.cos(dir) * e, -Math.sin(dir) * e], [Math.cos(dir), -Math.sin(dir), Math.sin(dir), Math.cos(dir)]]) {
            const w = 0.08;
            quad([[x - ux * w, y - uy * w, base], [x + ux * w, y + uy * w, base], [x + ux * w, y + uy * w, z], [x - ux * w, y - uy * w, z]], nx, ny, 0, 1);
          }
        }
      }
    }
  }
  function arch(d0, L) {
    const n0 = Math.round(d0 / ROAD_STEP), n1 = Math.round((d0 + L) / ROAD_STEP), wa = road[n0].q.w / 2;
    // How far the roadway of the bridge lies to the right of ours (- left).
    const offs = [];
    for (const [k, surf, pts, bridge] of world.roads || []) {
      if (!bridge || /cycleway|footway|path|bridleway|steps|pedestrian/.test(k)) continue;
      const hw = sideOf([k, surf], S).w / 2;
      for (const [x, y] of pts) {
        const hit = nearRoad(x, y, 40);
        if (hit.n < n0 || hit.n > n1) continue;
        const p = road[hit.n], o = (x - p.x) * Math.cos(p.dir) - (y - p.y) * Math.sin(p.dir);
        if (Math.abs(o) > wa) offs.push(o + Math.sign(o) * hw); // ours itself is among the map's roads
      }
    }
    const e = offs.length ? Math.sign(offs.reduce((t, o) => t + o, 0)) || 1 : 0;
    const ribs = e ? [e * (wa + 0.9), e * (Math.max(...offs.map(o => o * e)) + 0.9)] : [-(wa + 0.9), wa + 0.9];
    const H = L / 6, N = 32;
    const at3 = (t, o, up = 0) => {
      const p = place(d0 + L * t);
      return [p.x + Math.cos(p.dir) * o, p.y - Math.sin(p.dir) * o, p.z + 4 * H * t * (1 - t) + up, p.dir];
    };
    const quad = (pts, ...n) => {
      const b = blockAt((pts[0][0] + pts[2][0]) / 2, (pts[0][1] + pts[2][1]) / 2), m = meshOf(b, 'road');
      const v = pts.map(([x, y, z]) => { grow(b, x, y, z); return m.v(x, y, z, n, STEEL); });
      m.quad(v[0], v[1], v[2], v[3]);
    };
    for (const o of ribs) {
      for (let i = 0; i < N; i++) {
        // A box 1 m across and 1.6 m high, from one point of the rib to the next.
        const [ax, ay, az, ad] = at3(i / N, o), [bx, by, bz, bd] = at3((i + 1) / N, o);
        const ra = [Math.cos(ad) * 0.5, -Math.sin(ad) * 0.5], rb = [Math.cos(bd) * 0.5, -Math.sin(bd) * 0.5];
        const P = (q, r, s, dz) => [q[0] + r[0] * s, q[1] + r[1] * s, q[2] + dz];
        const A = [ax, ay, az], B = [bx, by, bz];
        quad([P(A, ra, -1, 0.8), P(A, ra, 1, 0.8), P(B, rb, 1, 0.8), P(B, rb, -1, 0.8)], 0, 0, 1);
        quad([P(A, ra, -1, -0.8), P(A, ra, 1, -0.8), P(B, rb, 1, -0.8), P(B, rb, -1, -0.8)], 0, 0, -1);
        for (const s2 of [-1, 1]) quad([P(A, ra, s2, -0.8), P(B, rb, s2, -0.8), P(B, rb, s2, 0.8), P(A, ra, s2, 0.8)], ra[0] * 2 * s2, ra[1] * 2 * s2, 0);
      }
      // Hangers every 12 m, where the rib is 3 m or more over the deck.
      for (let t = 12 / L; t < 1; t += 12 / L) {
        const [x, y, z, dir] = at3(t, o), base = place(d0 + L * t).z + 1.05;
        if (z - 0.8 - base < 3) continue;
        const ux = Math.sin(dir) * 0.12, uy = Math.cos(dir) * 0.12;
        quad([[x - ux, y - uy, base], [x + ux, y + uy, base], [x + ux, y + uy, z - 0.8], [x - ux, y - uy, z - 0.8]], Math.cos(dir), -Math.sin(dir), 0, 1);
      }
    }
    // Braces between the ribs overhead, where one rides 8 m or more under them.
    for (let t = 0.1; t < 0.95; t += 24 / L) {
      const [x0, y0, z0] = at3(t, ribs[0], -0.8), [x1, y1, z1, dir] = at3(t, ribs[1], -0.8);
      if (z0 - place(d0 + L * t).z < 8) continue;
      const ux = Math.sin(dir) * 0.4, uy = Math.cos(dir) * 0.4;
      quad([[x0 - ux, y0 - uy, z0], [x0 + ux, y0 + uy, z0], [x1 + ux, y1 + uy, z1], [x1 - ux, y1 - uy, z1]], 0, 0, -1, 1);
      quad([[x0 - ux, y0 - uy, z0], [x1 - ux, y1 - uy, z1], [x1 - ux, y1 - uy, z1 + 0.8], [x0 - ux, y0 - uy, z0 + 0.8]], -Math.sin(dir), -Math.cos(dir), 0, 1);
    }
  }

  // The dashes down the middle: `on` m of every `every`, as the country (or a path) has them.
  for (let n = 0; n < road.length; n++) {
    const A = road[n], mid = midOf(A.q), [on, every] = mid?.dash || [0, 0];
    if (!on || onRoad[n] || bare[n] || !ours(A.d) || A.d % every >= ROAD_STEP - 1e-6 || n + 1 >= road.length || atZebra(A.d, A.d + on)) continue;
    // Its end, between the samples it falls between.
    const k = Math.min(road.length - 2, n + Math.floor(on / ROAD_STEP)), B = road[k], C2 = road[k + 1], f = Math.min(1, (on - (B.d - A.d)) / ROAD_STEP);
    const E = { ...B, x: B.x + (C2.x - B.x) * f, y: B.y + (C2.y - B.y) * f, z: B.z + (C2.z - B.z) * f };
    const b = blockAt((A.x + E.x) / 2, (A.y + E.y) / 2);
    const mk = meshOf(b, 'mark');
    for (const [o0, o1] of mid.at) {
      const v = [[A, o0], [E, o0], [E, o1], [A, o1]].map(([p, o]) => {
        const x = p.x + Math.cos(p.dir) * o, y = p.y - Math.sin(p.dir) * o; grow(b, x, y, p.z);
        return mk.v(x, y, p.z, p.up, mid.c, PAINT_MAT);
      });
      mk.quad(v[0], v[1], v[2], v[3]);
    }
  }

  // The lines across it, at its slope: each corner between the samples it
  // falls between (of a loop, round over its start).
  const roadAt = d => {
    const x = route.loop ? ((d % route.total) + route.total) % route.total : d;
    const n = sampleAt(x), A = road[n], B = road[n + 1], f = (x - A.d) / (B.d - A.d);
    return { x: A.x + (B.x - A.x) * f, y: A.y + (B.y - A.y) * f, z: A.z + (B.z - A.z) * f, dir: A.dir + wrap(B.dir - A.dir) * f };
  };
  for (const l of painted) {
    const b = blockAt(road[l.n].x, road[l.n].y), mk = meshOf(b, 'mark');
    for (const [o0, o1, f0, f1, c] of pattern(l, road[l.n].q.w / 2)) {
      const A = roadAt(l.at + f0), E = roadAt(l.at + f1), col = hex(c);
      const v = [[A, o0], [A, o1], [E, o1], [E, o0]].map(([p, o]) => {
        const x = p.x + Math.cos(p.dir) * o, y = p.y - Math.sin(p.dir) * o, z = p.z + 0.01; grow(b, x, y, z);
        return mk.v(x, y, z, road[l.n].up, col, PAINT_MAT);
      });
      mk.quad(v[0], v[1], v[2], v[3]);
    }
  }

  phase('roads');
  // ---------- other roads and paths ----------
  // The surface (paving.js) in layers: ours on top, not drawn here (ours
  // draws its own, above), then of each colour, the higher its class the
  // higher; in the ground's tiles and cells, at the ground's height, or at
  // ours where it lies on ours' edge (top: of a mark on it).
  const zAt = (x, y, top = false) => {
    if (far2(x, y) < 20) {
      const hit = nearRoad(x, y, 12);
      if (hit.n >= 0 && !aloft(hit.n) && hit.d < road[hit.n].q.w / 2 + 0.3) return road[hit.n].z - (top ? 0 : 0.04);
    }
    return G.at(x, y);
  };
  const colours = new Map(), allKerbs = knots.flatMap(J => J.K.kerbs);
  // A layer of a colour and material; of a class (rank), the roads that give way somewhere under those that do not.
  const layer = (key, c, mat, rank, yields, s) => {
    const L = colours.get(key) || colours.set(key, { c, mat: MAT[mat] || 0, rank, yields, shapes: [] }).get(key);
    L.rank = Math.max(L.rank, rank);
    L.shapes.push(s);
  };
  for (const w of ways) if (!w.gone) layer((w.yields ? '~' : '') + w.r.q.colour + w.r.q.mat, w.c, w.r.q.mat, w.rank, !!w.yields, w.band);
  for (const k of allKerbs) {
    layer((k.ours ? '*' : '') + (k.yields ? '~' : '') + k.colour + k.mat, hex(k.colour), k.mat, k.rank, k.yields, k.shape);
  }
  const layers = [...colours.values()].sort((a, b) => b.rank - a.rank || a.yields - b.yields);
  const lattice = { x0: near.x0 + near.cell / 2, y0: near.y1 - near.cell / 2, size: TILE * near.cell };
  pave(ourBand.map(b => b.shape), layers.map(L => L.shapes), lattice, (i, j) => tileStep(i, j) * near.cell, (l, pts, tris) => {
    let cx = 0, cy = 0;
    for (const [x, y] of pts) { cx += x / pts.length; cy += y / pts.length; }
    if (!mine(cx, cy)) return;
    const { c, mat } = layers[l], b = blockAt(cx, cy), m = meshOf(b, 'road');
    const v = pts.map(([x, y]) => { const z = zAt(x, y); grow(b, x, y, z); return m.v(x, y, z, upAt(x, y), c, mat); });
    for (let k = 0; k < tris.length; k += 3) m.tri(v[tris[k]], v[tris[k + 2]], v[tris[k + 1]]);
  });
  // A mark, a quad [[x, y] × 4], within LINES m of ours; zf its height.
  const markAt = (quad, col, zf = zAt) => {
    const cx = (quad[0][0] + quad[2][0]) / 2, cy = (quad[0][1] + quad[2][1]) / 2;
    if (!mine(cx, cy) || far2(cx, cy) > LINES) return;
    const b = blockAt(cx, cy), mk = meshOf(b, 'mark');
    const v = quad.map(([x, y]) => { const z = zf(x, y, true); grow(b, x, y, z); return mk.v(x, y, z, upAt(x, y), col, PAINT_MAT); });
    mk.quad(v[0], v[1], v[2], v[3]);
  };
  // A line [[x, y]] o m to its left.
  const aside = (pts, o) => pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
    return [p[0] - (dy / l) * o, p[1] + (dx / l) * o];
  });
  // Their lines as the country paints their class, as on ours: down the
  // middle but where it meets ours, a road of a higher class, or the main
  // road of a junction it is not; along the edges where no other road,
  // kerb or ours lies over them.
  for (const w of ways) {
    const q = w.r.q, mid = midOf(q);
    if (w.gone || (!q.edge && !mid) || !w.pts.some(([x, y]) => far2(x, y) < LINES)) continue;
    // What lies over it: ours, and the other roads and kerbs of its junctions.
    const ours = ourBand.filter(b => meet(b.box, w.box)).map(b => b.shape), arms = w.knots.flatMap(J => J.arms.filter(a => a.way?.band && a.way !== w));
    if (mid) {
      const main = w.knots.flatMap(J => (J.main && !J.main.some(i => J.arms[i].way === w) ? J.main.map(i => J.arms[i].way).filter(o => o?.band) : []));
      const over = [...ours, ...arms.filter(a => a.rank > w.rank).map(a => a.way.band), ...main.map(o => o.band)];
      for (const piece of outside([w.pts], over)) for (const [o0, o1] of mid.at) for (const quad of stripsAlong(piece, o0, o1, mid.dash)) markAt(quad, mid.c);
    }
    if (q.edge) {
      const over = [...ours, ...arms.map(a => a.way.band), ...w.knots.flatMap(J => J.K.kerbs.map(k => k.shape))], o = w.r.hw - 0.24;
      for (const piece of outside([aside(w.pts, o), aside(w.pts, -o)], over)) for (const quad of stripsAlong(piece, -0.06, 0.06)) markAt(quad, edgeLine);
    }
  }
  // The map's bridges: each a band on its deck, with its lines.
  for (const r of sides) {
    if (r.bridge !== 1) continue;
    const c = hex(r.q.colour), mid = midOf(r.q), hw = r.hw;
    for (const { i, j } of r.runs) {
      const P = r.P.slice(i, j + 1);
      if (P.at(-1).s - P[0].s < 2) continue;
      for (let t = 0; t + 1 < P.length; t++) {
        const A = P[t], B = P[t + 1];
        if (!mine((A.x + B.x) / 2, (A.y + B.y) / 2)) continue;
        const b = blockAt((A.x + B.x) / 2, (A.y + B.y) / 2), m = meshOf(b, 'road');
        const v = [[A.x - A.rx * hw, A.y - A.ry * hw, A.z], [B.x - B.rx * hw, B.y - B.ry * hw, B.z], [B.x + B.rx * hw, B.y + B.ry * hw, B.z],
          [A.x + A.rx * hw, A.y + A.ry * hw, A.z]].map(([x, y, z]) => { grow(b, x, y, z); return m.v(x, y, z, LEVEL, c, MAT[r.q.mat]); });
        m.quad(v[0], v[1], v[2], v[3]);
      }
      const pts = P.map(p => [p.x, p.y]), deckZ = (x, y) => r.zOf(x, y);
      if (mid) for (const [o0, o1] of mid.at) for (const quad of stripsAlong(pts, o0, o1, mid.dash)) markAt(quad, mid.c, deckZ);
      if (r.q.edge) for (const [o0, o1] of [[hw - 0.3, hw - 0.18], [0.18 - hw, 0.3 - hw]]) for (const quad of stripsAlong(pts, o0, o1)) markAt(quad, edgeLine, deckZ);
    }
  }

  // ---------- what is drawn, and how near ----------
  // The other roads, every 4 m in buckets of 25 m, to find the street a
  // house or a bench faces.
  const streets = new Map();
  for (const [k, surf, pts] of world.roads || []) {
    const hw = sideOf([k, surf], S).w / 2;
    for (let i = 0; i + 1 < pts.length; i++) {
      const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], l = Math.hypot(x1 - x0, y1 - y0);
      for (let t = 0; t < l; t += 4) {
        const x = x0 + ((x1 - x0) * t) / l, y = y0 + ((y1 - y0) * t) / l;
        if (!near.inside(x, y) || far2(x, y) > 520) continue;
        const key = `${Math.floor(x / BUCKET)},${Math.floor(y / BUCKET)}`;
        (streets.get(key) || streets.set(key, []).get(key)).push([x, y, hw]);
      }
    }
  }
  // The nearest edge of a road within R m of (x, y): how far, and the way to it.
  const toStreet = (x, y, R) => {
    const own = nearRoad(x, y, R);
    let best = own.n >= 0 ? own.d - road[own.n].q.w / 2 : Infinity, to = own.n >= 0 ? [road[own.n].x - x, road[own.n].y - y] : null;
    const r = Math.ceil(R / BUCKET), bx = Math.floor(x / BUCKET), by = Math.floor(y / BUCKET);
    for (let i = bx - r; i <= bx + r; i++) for (let j = by - r; j <= by + r; j++) for (const [sx, sy, hw] of streets.get(`${i},${j}`) || []) {
      const d = Math.hypot(sx - x, sy - y) - hw;
      if (d < best) { best = d; to = [sx - x, sy - y]; }
    }
    if (!to || best > R) return null;
    const l = Math.hypot(...to) || 1;
    return { d: best, u: [to[0] / l, to[1] / l] };
  };
  // Facing the nearest road: its right side towards it (things.js's dir).
  const facing = (x, y, R = 40) => { const s = toStreet(x, y, R); return s ? Math.atan2(s.u[1], s.u[0]) + Math.PI / 2 : hash(x + y) * Math.PI; };
  // Where the houses stand, in buckets of 25 m: [x, y, cos, sin, half length, half width].
  const built = new Map();
  const inHouse = (x, y, pad = 0) => {
    const bx = Math.floor(x / BUCKET), by = Math.floor(y / BUCKET);
    for (let i = bx - 1; i <= bx + 1; i++) for (let j = by - 1; j <= by + 1; j++) for (const [hx, hy, ca, sa, l, w] of built.get(`${i},${j}`) || []) {
      const dx = x - hx, dy = y - hy;
      if (Math.abs(dx * ca + dy * sa) < l + pad && Math.abs(-dx * sa + dy * ca) < w + pad) return true;
    }
    return false;
  };
  // Free ground for a table on a terrace: off the roads and out of the houses.
  const free = (x, y) => { const s = toStreet(x, y, 8); return (!s || s.d > 0.6) && !inHouse(x, y, 0.3); };
  const ctx = { pen: penAt, detail, region: S, land: C, glass: DET.glass, fine: DET.fine, furniture: DET.furniture, terrace: free, vine: now.vine };

  phase('houses');
  // ---------- houses and the parts of buildings, where they stand ----------
  // Never on the road: the map's houses and the route's line can lie a few
  // metres apart. How far a footprint stands into the road and pad m beside
  // it, and the bit of road it stands in most; off(x, y): how far a point is
  // from it (0 in it), r: its reach from (x, y). Not where the road passes
  // high over it (on a bridge), nor where it passes 4 m or more over the
  // road (a bridge's beam across it): top, bottom.
  const into = (x, y, r, off, top = Infinity, bottom = -Infinity, pad = 1.5) => {
    let most = 0, at2 = null;
    around(x, y, r + 12, p => {
      if (p.z > top + 2 || p.z + 4 <= bottom) return;
      const by = p.q.w / 2 + pad - off(p.x, p.y);
      if (by > most) { most = by; at2 = p; }
    });
    return { most, at: at2 };
  };
  // A little in: moved off, straight away from the road, and again where
  // that brings it into another bit of it (round a bend), 4 m in all at
  // most; else (far in, in a hairpin) left out: null. hit(dx, dy): into()
  // for it moved by dx, dy; the way to move it, [dx, dy].
  const moveOff = (x, y, hit) => {
    let h = hit(0, 0), dx = 0, dy = 0, moved = 0;
    while (h.most > 0 && moved + h.most <= 4) {
      const p = h.at, rx = Math.cos(p.dir), ry = -Math.sin(p.dir), e = (x + dx - p.x) * rx + (y + dy - p.y) * ry >= 0 ? 1 : -1;
      dx += e * rx * (h.most + 0.2);
      dy += e * ry * (h.most + 0.2);
      moved += h.most + 0.2;
      h = hit(dx, dy);
    }
    return h.most > 0 ? null : [dx, dy];
  };
  // The place's walls and roofs, picked at (x, y), and what each is made of
  // (looks.js's front and roofing); snow on a roof up high.
  const coloursAt = (x, y, z) => {
    const i = Math.floor(hash(x * 0.37 + y * 1.3) * S.walls.length), j = Math.floor(hash(x + y) * S.roofs.length), of = (v, k) => (Array.isArray(v) ? v[k] : v);
    return { wall: hex(S.walls[i]), front: of(S.front, i), roofC: blend(hex(S.roofs[j]), [236, 240, 243], snowAt(z) * 0.85), roofing: of(S.roofing, j) };
  };

  // How far (x, y) is from a ring: 0 in it.
  const offRing = ring => (x, y) => {
    let inside = false, best = Infinity;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [ax, ay] = ring[j], [bx, by] = ring[i], dx = bx - ax, dy = by - ay;
      if ((by > y) !== (ay > y) && x < ax + ((y - ay) * dx) / dy) inside = !inside;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
      best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy));
    }
    return inside ? 0 : best;
  };
  const partsOf = { drawn: 0, moved: 0, left: 0, deck: 0 };
  for (const all of buildings) {
    const ground = (g, to) => Math.min(...g.flatMap(q => q.ring.map(([x, y]) => G.at(x + to[0], y + to[1]))));
    const box = g => [Math.min(...g.map(q => q.box[0])), Math.min(...g.map(q => q.box[1])), Math.max(...g.map(q => q.box[2])), Math.max(...g.map(q => q.box[3]))];
    // Where our road crosses a bridge through a building's parts, a slab 3 m
    // thick or less, from level with the road to 15 m over it, is that
    // bridge's deck as the map has it (the Golden Gate's between and round
    // the legs of its towers, at the map's 73 m, 11 m over our path): the
    // road and the bridge's other roads draw it, so it is left out.
    const z = ground(all, [0, 0]), [bx0, by0, bx1, by1] = box(all), zs = [];
    around((bx0 + bx1) / 2, (by0 + by1) / 2, Math.hypot(bx1 - bx0, by1 - by0) / 2, (p, n) => {
      if (deck[n] && p.x >= bx0 && p.x <= bx1 && p.y >= by0 && p.y <= by1) zs.push(p.z);
    });
    const g = all.filter(q => !(q.bottom > 0 && q.top - q.bottom <= 3 && zs.some(zr => z + q.bottom >= zr - 2 && z + q.bottom <= zr + 15)));
    partsOf.deck += all.length - g.length;
    if (!g.length) continue;
    const [x0, y0, x1, y1] = box(g);
    const to = moveOff((x0 + x1) / 2, (y0 + y1) / 2, (dx, dy) => {
      let worst = { most: 0 };
      for (const q of g) {
        const off = offRing(q.ring), h = into(q.x + dx, q.y + dy, q.r, (x, y) => off(x - dx, y - dy), z + q.top, q.bottom > 0 ? z + q.bottom : -Infinity, 0.3);
        if (h.most > worst.most) worst = h;
      }
      return worst;
    });
    if (!to) { partsOf.left += g.length; continue; }
    if (to[0] || to[1]) partsOf.moved += g.length;
    partsOf.drawn += g.length;
    const z0 = ground(all, to), cx = (x0 + x1) / 2 + to[0], cy = (y0 + y1) / 2 + to[1], { wall, roofC } = coloursAt(cx, cy, z0);
    // By a bridge it keeps to the bridge's height, not its own.
    const P = mine(cx, cy) && penAt(cx, cy, 'near', zs.length ? null : z0);
    for (const q of g) {
      const ring = q.ring.map(([x, y]) => [x + to[0], y + to[1]]), [qx, qy] = [q.x + to[0], q.y + to[1]];
      if (P) part(P, ring, q.bottom > 0 ? z0 + q.bottom : z0 - 0.3, z0 + q.top, q.map, wall, roofC, q.bottom > 0);
      const key = `${Math.floor(qx / BUCKET)},${Math.floor(qy / BUCKET)}`;
      (built.get(key) || built.set(key, []).get(key)).push([qx, qy, 1, 0, (q.box[2] - q.box[0]) / 2, (q.box[3] - q.box[1]) / 2]);
    }
  }

  // A rectangle len × wid round (x, y), turned ca, sa: how far a point is from it.
  const offBox = (x, y, len, wid, ca, sa) => (px, py) => {
    const dx = px - x, dy = py - y, u = dx * ca + dy * sa, v = -dx * sa + dy * ca;
    return Math.hypot(Math.max(0, Math.abs(u) - len / 2), Math.max(0, Math.abs(v) - wid / 2));
  };
  const houses = { kept: 0, moved: 0, left: 0 };
  // The houses nearest the route, as many as the detail builds: out to
  // where the last of them stands.
  const houseOffs = (world.houses || []).map(h => (near.inside(h[0], h[1]) ? far2(h[0], h[1]) : 1e9)).sort((a, b) => a - b);
  const housesTo = houseOffs.length > DET.houses ? houseOffs[DET.houses - 1] : Infinity;
  for (const [hx0, hy0, len, wid, ang, ht, roof, kind, more = {}] of world.houses || []) {
    if (!near.inside(hx0, hy0) || far2(hx0, hy0) > housesTo) continue;
    const ca = Math.cos(ang), sa = Math.sin(ang);
    // A church's tower stands out beyond its west end.
    const churchy = kind === 'church' || kind === 'cathedral' || (more.use === 'church' && len * wid > 150);
    const tower = churchy ? 1.6 * Math.max(4.5, Math.min(8, wid * 0.5)) : kind === 'chapel' ? 1 : 0;
    // With its eaves (its region's) at normal and high.
    const eaves = detail > 0 ? 2 * S.eaves : 0, top = G.at(hx0, hy0) + ht, L = len + tower + eaves, W = wid + eaves;
    const to = moveOff(hx0, hy0, (dx, dy) => into(hx0 + dx, hy0 + dy, Math.hypot(L, W) / 2, offBox(hx0 + dx, hy0 + dy, L, W, ca, sa), top));
    if (!to) { houses.left++; continue; }
    if (to[0] || to[1]) houses.moved++;
    houses.kept++;
    const hx = hx0 + to[0], hy = hy0 + to[1];
    const key = `${Math.floor(hx / BUCKET)},${Math.floor(hy / BUCKET)}`;
    (built.get(key) || built.set(key, []).get(key)).push([hx, hy, ca, sa, len / 2, wid / 2]);
    const corners = [[-len / 2, -wid / 2], [len / 2, -wid / 2], [len / 2, wid / 2], [-len / 2, wid / 2]].map(([u, v]) => [hx + u * ca - v * sa, hy + u * sa + v * ca]);
    // In the water, or out in it with water both sides, or a works building
    // by it (the piers of a storm barrier, a lock): concrete, with a flat top.
    const r = Math.max(len, wid) / 2 + 6, wa = (a, c) => wet(cls.nearest(hx + a, hy + c));
    const inWater = wet(cls.nearest(hx, hy)) || (wa(r, 0) && wa(-r, 0)) || (wa(0, r) && wa(0, -r)) || (kind === 'service' && (wa(r, 0) || wa(-r, 0) || wa(0, r) || wa(0, -r)));
    const z0 = Math.min(...corners.map(([x, y]) => G.at(x, y))) - 0.3;
    const seed = hx * 0.37 + hy * 1.3;
    const near1 = far2(hx, hy);
    if (mine(hx, hy)) house(ctx, {
      x: hx, y: hy, len, wid, ang, ht, roof, kind, more, z0, wet: inWater, dx: hx - hx0, dy: hy - hy0, seed, near: near1, ...coloursAt(hx, hy, z0),
      street: detail > 0 && near1 < DET.glass ? toStreet(hx, hy, 45)?.u : null,
    });
  }

  phase('things');
  // ---------- what stands on its own, and along lines ----------
  // Street furniture, towers, wind turbines, monuments; a zebra where one
  // crosses our road.
  const ZEBRA = hex('#f2f2ee');
  for (const [kind, x, y, ht = 0, more = 0] of world.points || []) {
    if (!near.inside(x, y)) continue;
    const hit = nearRoad(x, y, 30), p = hit.n >= 0 ? road[hit.n] : null;
    if (kind === 'crossing') {
      if (!p || hit.d > p.q.w / 2 || p.q.w < 5 || deck[hit.n] || detail === 0 || !ours(p.d)) continue;
      const m = penAt(p.x, p.y, 'mark'), ca = Math.cos(p.dir), sa = Math.sin(p.dir), fx = Math.sin(p.dir), fy = Math.cos(p.dir);
      for (let o = -p.q.w / 2 + 0.5; o < p.q.w / 2 - 0.4; o += 1.0) {
        const at3 = (a, f) => [p.x + ca * a + fx * f, p.y - sa * a + fy * f, p.z + 0.01];
        m.face([at3(o, -1.5), at3(o + 0.5, -1.5), at3(o + 0.5, 1.5), at3(o, 1.5)], ZEBRA, p.up, PAINT_MAT);
      }
      continue;
    }
    // In the road, the map's few metres off; a big one as far as it reaches.
    if (p && hit.d < p.q.w / 2 + (REACH[kind] || 0.4)) continue;
    // On a roof, or a church's own tower: left out. But a wind turbine's
    // foot is mapped as a building of its own.
    const tall = kind === 'wind_turbine' || kind === 'water_tower' || kind === 'lighthouse' || ht >= 40;
    if ((!tall && inHouse(x, y, 0.5)) || !mine(x, y)) continue;
    thing(ctx, kind, x, y, G.at(x, y) - 0.05, ht, more, far2(x, y), facing(x, y));
  }
  // Monuments of the places list, without a building of their own.
  for (const [x, y, kind] of world.pois || []) {
    if (kind === 'monument' && near.inside(x, y) && mine(x, y) && !inHouse(x, y) && nearRoad(x, y, 10).d > 6) {
      thing(ctx, 'monument', x, y, G.at(x, y) - 0.05, 0, 0, far2(x, y), facing(x, y));
    }
  }
  // A line in pieces of 4 m at most, each point on the ground; cut where it
  // runs on our road (a hedge mapped up to the kerb).
  const onGround = (pts, step, keep = () => true) => {
    const runs = [];
    let run = [];
    for (let i = 0; i + 1 < pts.length; i++) {
      const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], l = Math.hypot(x1 - x0, y1 - y0), n = Math.max(1, Math.ceil(l / step));
      for (let k = i ? 1 : 0; k <= n; k++) {
        const x = x0 + ((x1 - x0) * k) / n, y = y0 + ((y1 - y0) * k) / n;
        if (near.inside(x, y) && keep(x, y)) run.push([x, y, G.at(x, y)]);
        else { if (run.length > 1) runs.push(run); run = []; }
      }
    }
    if (run.length > 1) runs.push(run);
    return runs;
  };
  const offRoad = pad => (x, y) => { const h2 = nearRoad(x, y, 12); return h2.n < 0 || h2.d > road[h2.n].q.w / 2 + pad; };
  // Whether (x, y) lies pad m or more off the map's other roads: their
  // bands and the kerbs of their junctions, filed in squares of BIN m.
  const BIN = 32, filed = new Map(), decks = new Map();
  const file = (box, s, at = filed) => {
    for (let i = Math.floor(box[0] / BIN); i <= Math.floor(box[2] / BIN); i++) for (let j = Math.floor(box[1] / BIN); j <= Math.floor(box[3] / BIN); j++) {
      (at.get(i * 65536 + j) || at.set(i * 65536 + j, []).get(i * 65536 + j)).push(s);
    }
  };
  for (const w of ways) if (!w.gone) for (let i = 1; i < w.pts.length; i++) file(boxOf(w.pts.slice(i - 1, i + 1), w.r.hw), [w.pts[i - 1], w.pts[i], w.r.hw]);
  for (const k of allKerbs) {
    file(k.box, k);
    k.ring.forEach((p, i) => file(boxOf([p, k.ring[(i + 1) % k.ring.length]], 0), [p, k.ring[(i + 1) % k.ring.length], 0]));
  }
  // The map's bridges, the same way: nothing grows through their decks; nor
  // on a railway, on a bridge or not (RAIL_DECK wide).
  for (const r of sides) if (r.bridge === 1) for (const { i, j } of r.runs) for (let t = i + 1; t <= j; t++) {
    const seg = [[r.P[t - 1].x, r.P[t - 1].y], [r.P[t].x, r.P[t].y]];
    file(boxOf(seg, r.hw), [...seg, r.hw], decks);
  }
  for (const [, pts] of world.rails || []) for (let i = 1; i < pts.length; i++) {
    file(boxOf(pts.slice(i - 1, i + 1), RAIL_DECK[0] / 2), [pts[i - 1], pts[i], RAIL_DECK[0] / 2], decks);
  }
  const offWays = (pad, at = filed) => (x, y) => {
    for (let i = Math.floor((x - pad) / BIN); i <= Math.floor((x + pad) / BIN); i++) for (let j = Math.floor((y - pad) / BIN); j <= Math.floor((y + pad) / BIN); j++) {
      for (const s of at.get(i * 65536 + j) || []) {
        if (s.shape ? x > s.box[0] && x < s.box[2] && y > s.box[1] && y < s.box[3] && covers([s.shape], x, y) : toLine(x, y, s[0], s[1]) < s[2] + pad) return false;
      }
    }
    return true;
  };
  for (const [kind, pts] of world.lines || []) {
    if (pts.length < 2) continue;
    const mid = pts[pts.length >> 1], dd = far2(...mid);
    if (kind === 'power_line' || kind === 'minor_line' || /lift|gondola|cable|platter|t-bar|rope/.test(kind)) {
      // Pylons where the map has its points, on the ground; not in the road.
      // A line with its points under 120 m apart hangs on poles, not on pylons.
      const at = pts.filter(([x, y]) => near.inside(x, y));
      const span = at.reduce((t, p, i) => t + (i ? Math.hypot(p[0] - at[i - 1][0], p[1] - at[i - 1][1]) : 0), 0) / Math.max(1, at.length - 1);
      const as = kind === 'power_line' && span < 120 ? 'minor_line' : kind;
      // A pylon's arms reach 10 m to each side: none over the road.
      const tops = at.filter(([x, y]) => mine(x, y) && offRoad(as === 'power_line' ? 10.5 : 1.5)(x, y)).map(([x, y]) => [x, y, G.at(x, y) - 0.1]);
      if (tops.length > 1) along(ctx, as, tops, dd);
      continue;
    }
    if (detail === 0 && kind !== 'city_wall') continue;
    if (dd > (detail > 1 ? 600 : 320)) continue;
    // A hedge, as what grows, on no road at all.
    const keep = (x, y) => mine(x, y) && offRoad(0.6)(x, y) && (kind !== 'hedge' || offWays(0.6)(x, y));
    for (const run of onGround(pts, 4, keep)) along(ctx, kind, run.map(([x, y, z]) => [x, y, z - 0.1]), dd);
  }
  // Ditches, streams and canals: water on the ground, under the roads that cross them.
  const DITCH = GROUND[WATER][0], BANK = hex('#7e9f63');
  for (const [kind, pts] of world.streams || []) {
    const w = { stream: 2.2, ditch: 1.6, drain: 1.3, canal: 5 }[kind];
    if (!w || pts.length < 2 || !pts.some(([x, y]) => far2(x, y) <= DET.roads)) continue;
    for (const run of onGround(pts, 4, (x, y) => !wet(cls.nearest(x, y)) && mine(x, y) && offRoad(0.2)(x, y))) {
      const m = penAt(run[0][0], run[0][1], 'road');
      m.strip(run.map(([x, y, z]) => [x, y, z - 0.02]), w + 1.2, BANK);
      m.strip(run.map(([x, y, z]) => [x, y, z + 0.0]), w, DITCH);
    }
  }
  // Railways: a bed of ballast, two rails, and masts for the wires in the
  // Netherlands. Over a bridge on a deck on piers, at heights straight from
  // end to end; one over our road RAIL_CLEAR m clear of it, and the railway
  // beside it up to that at 1 in RAIL_GRADE, on a bank.
  const BALLAST = hex('#8f877b'), RAILC = hex('#5a5550'), DECKC = hex('#6b6058'), [DW, DH] = RAIL_DECK;
  // The bridges first: where one ends raised for ours, the railway on rises to it.
  const rails = (world.rails || []).filter(([, pts]) => pts.length > 1).sort((a, b) => !!b[2] - !!a[2]), lifted = new Map();
  const joined = new Set(rails.filter(r => !r[2]).flatMap(([, pts]) => [spot(pts[0]), spot(pts.at(-1))]));
  // Points o m to the left of a line's, dz up.
  const offset = (P, o, dz = 0) => P.map((p, i) => {
    const q = P[Math.min(P.length - 1, i + 1)], b = P[Math.max(0, i - 1)], dx = q[0] - b[0], dy = q[1] - b[1], l = Math.hypot(dx, dy) || 1;
    return [p[0] - (dy / l) * o, p[1] + (dx / l) * o, p[2] + dz];
  });
  for (const [, pts, bridge] of rails) {
    let runs;
    if (bridge) {
      // Along the map's points, at heights straight from those of its ends;
      // between them a point each 2 m, to find where it crosses ours.
      const run = [];
      for (let i = 0; i < pts.length; i++) {
        const [x, y] = pts[i], last = run.at(-1), l = last ? Math.hypot(x - last[0], y - last[1]) : 0;
        if (last && l < 0.1) continue;
        const n = Math.ceil(l / 2);
        for (let j = 1; j < n; j++) run.push([last[0] + ((x - last[0]) * j) / n, last[1] + ((y - last[1]) * j) / n, 0, last[3] + (l * j) / n, false]);
        run.push([x, y, 0, last ? last[3] + l : 0, true]);
      }
      const k = run.length - 1, L2 = run[k][3], za = G.at(...pts[0]), zb = G.at(...pts.at(-1));
      if (L2 < 1) continue;
      for (const p of run) p[2] = za + ((zb - za) * p[3]) / L2;
      const need = run.map(([x, y]) => {
        const h2 = near.inside(x, y) ? nearRoad(x, y, 15) : { n: -1 };
        return h2.n >= 0 && h2.d < road[h2.n].q.w / 2 + RAIL_CLEAR ? road[h2.n].z + RAIL_CLEAR + DH : -Infinity;
      });
      for (let i = 1; i <= k; i++) need[i] = Math.max(need[i], need[i - 1] - (run[i][3] - run[i - 1][3]) / RAIL_GRADE);
      for (let i = k - 1; i >= 0; i--) need[i] = Math.max(need[i], need[i + 1] - (run[i + 1][3] - run[i][3]) / RAIL_GRADE);
      const up = run.map(([x, y, z], i) => [x, y, Math.max(z, need[i])]);
      if (up[0][2] > run[0][2]) lifted.set(spot(pts[0]), up[0][2]);
      if (up[k][2] > run[k][2]) lifted.set(spot(pts.at(-1)), up[k][2]);
      // The map's points, and those between where it rises for ours.
      const kept = i => run[i][4] || [i - 1, i, i + 1].some(j => up[j]?.[2] > run[j]?.[2]);
      runs = [up.filter(([x, y], i) => kept(i) && near.inside(x, y))];
      if (runs[0].length < 2 || !mine(runs[0][0][0], runs[0][0][1])) continue;
      // With the roads: over ours it is a road over a road. Its railings.
      const pen = penAt(...runs[0][0].slice(0, 2), 'road');
      pen.band(runs[0].map(([x, y, z]) => [x, y, z - DH]), DW, DH, DECKC);
      for (const e of [-1, 1]) pen.ribbon(offset(runs[0], e * (DW / 2 - 0.05)), 1.1, DECKC);
      // On piers of two columns where it stands 2 m or more over the ground:
      // one just beside each road under it, ours or the map's, and 20 m apart
      // between; none closer than 6 m.
      const clear = j => j < 0 || j > k || (offRoad(1.5)(up[j][0], up[j][1]) && offWays(0.5)(up[j][0], up[j][1]));
      for (let i = 0, last = -Infinity; i <= k; i++) {
        const [x, y, z] = up[i], g = G.at(x, y) - 0.5;
        if (!near.inside(x, y) || !mine(x, y) || z - DH - g < 2.5 || !clear(i) || run[i][3] - last < 6) continue;
        if (run[i][3] - last < 20 && clear(i - 1) && clear(i + 1)) continue;
        last = run[i][3];
        const A = up[Math.max(0, i - 1)], B = up[Math.min(k, i + 1)], ang = Math.atan2(B[1] - A[1], B[0] - A[0]);
        for (const o of [0.6 - DW / 2, DW / 2 - 0.6]) {
          const [cx, cy] = offset([A, up[i], B], o)[1];
          penAt(cx, cy, 'road').box(cx, cy, g, 0.6, 0.6, z - DH - g, ang, CONCRETE);
        }
      }
      // Where it ends raised with no railway on (the map's ends there), its
      // bank ends: straight on, down at 2 in 3 to the ground, its top of ballast.
      for (const [i, j, p] of [[0, 1, pts[0]], [k, k - 1, pts.at(-1)]]) {
        if (!lifted.has(spot(p)) || joined.has(spot(p))) continue;
        const E = up[i], F = up[j], l = Math.hypot(E[0] - F[0], E[1] - F[1]) || 1, end = [];
        for (let t = 0; ; t++) {
          const x = E[0] + ((E[0] - F[0]) / l) * t, y = E[1] + ((E[1] - F[1]) / l) * t, z = E[2] - t / 1.5, g = G.at(x, y);
          end.push([x, y, Math.max(z, g)]);
          if (z <= g) break;
        }
        bank(end);
        penAt(E[0], E[1], 'road').strip(end.map(([x, y, z]) => [x, y, z + 0.02]), 3.4, BALLAST);
      }
    } else {
      const ends = [pts[0], pts.at(-1)].filter(p => lifted.has(spot(p))).map(p => [p, lifted.get(spot(p))]);
      runs = onGround(pts, 4, (x, y) => mine(x, y) && offRoad(-0.5)(x, y))
        .map(run => run.map(([x, y, z]) => [x, y, Math.max(z, ...ends.map(([p, top]) => top - Math.hypot(x - p[0], y - p[1]) / RAIL_GRADE))]));
      for (const run of runs) bank(run);
    }
    for (const run of runs) {
      if (run.length < 2) continue;
      penAt(run[0][0], run[0][1], 'road').strip(run.map(([x, y, z]) => [x, y, z + 0.02]), 3.4, BALLAST);
      // Its rails, as thin as a road's lines: as far off as those (LINES).
      const m = penAt(run[0][0], run[0][1], 'mark');
      const parts = run.reduce((out, p) => (far2(p[0], p[1]) > LINES ? out.push([]) : out.at(-1).push(p), out), [[]]).filter(r => r.length > 1);
      for (const part of parts) for (const e of [-0.72, 0.72]) m.strip(offset(part, e, 0.12), 0.12, RAILC);
      if (detail > 0 && C.masts) {
        let left = 30;
        for (let i = 1; i < run.length; i++) {
          left -= Math.hypot(run[i][0] - run[i - 1][0], run[i][1] - run[i - 1][1]);
          if (left > 0) continue;
          left = 60;
          const [x, y, z] = run[i], dx = run[i][0] - run[i - 1][0], dy = run[i][1] - run[i - 1][1], l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
          if (!offRoad(3)(x + nx * 2.6, y + ny * 2.6)) { left = 5; continue; }
          const P2 = penAt(x, y, 'near');
          P2.box(x + nx * 2.6, y + ny * 2.6, z, 0.3, 0.3, 7, 0, hex('#8d959b'));
          P2.beam([x + nx * 2.6, y + ny * 2.6, z + 6.6], [x - nx * 0.4, y - ny * 0.4, z + 6.6], 0.06, hex('#8d959b'));
        }
      }
    }
  }
  // A railway's bank where it runs over the ground: from its ballast's edge
  // down at 2 in 3 to a hand under the ground, in the land's colour.
  function bank(run) {
    for (let i = 0; i + 1 < run.length; i++) {
      const A = run[i], B = run[i + 1], dx = B[0] - A[0], dy = B[1] - A[1], l = Math.hypot(dx, dy);
      const hA = A[2] - G.at(A[0], A[1]), hB = B[2] - G.at(B[0], B[1]);
      if ((hA < 0.3 && hB < 0.3) || l < 0.1) continue;
      const b = blockAt((A[0] + B[0]) / 2, (A[1] + B[1]) / 2), m = meshOf(b, 'road');
      for (const e of [-1, 1]) {
        const rx = (dy / l) * e, ry = (-dx / l) * e, h = Math.max(hA, hB) + 0.3, k = Math.hypot(h, 1.5 * h), nx = (rx * h) / k, ny = (ry * h) / k, nz = (1.5 * h) / k;
        const top = (P, o = 1.7) => [P[0] + rx * o, P[1] + ry * o, P[2]], foot = (P, hp) => top([P[0], P[1], P[2] - hp - 0.3], 1.7 + 1.5 * (hp + 0.3));
        const pts = e > 0 ? [foot(A, hA), foot(B, hB), top(B), top(A)] : [foot(B, hB), foot(A, hA), top(A), top(B)];
        const c = colour(pts[0][0], pts[0][1], pts[0][2], 2.5, nz, 0);
        const v = pts.map(([x, y, z]) => { grow(b, x, y, z); return m.v(x, y, z, [nx, ny, nz], c, c[3]); });
        m.quad(v[0], v[1], v[2], v[3]);
      }
    }
  }
  // Where our road runs through town: town or paved land round it.
  const town = (x, y) => {
    let n = 0;
    for (const [a, b] of [[0, 0], [15, 0], [-15, 0], [0, 15], [0, -15]]) {
      const k = cls.nearest(x + a, y + b);
      if (k === TOWN || k === PAVED) n++;
    }
    return n >= 3;
  };
  const inTown = road.map(p => town(p.x, p.y));
  const stood = []; // [x, y, r] of the lamps, posts, poles and trees set below: no car or person stands in one
  // Lamps along our road: in town every 32 m, on a bridge each side every
  // 36 m; not where the map has its own lamps.
  if (detail > 0) {
    const lamps = (world.points || []).filter(([k]) => k === 'street_lamp');
    const mapped = (x, y) => lamps.some(([, lx, ly]) => Math.abs(lx - x) < 25 && Math.abs(ly - y) < 25);
    let next = 0;
    for (let n = 0; n < road.length; n++) {
      const p = road[n];
      if (p.d < next || onRoad[n]) continue;
      if (deck[n]) {
        next = p.d + 36;
        for (const e of [-1, 1]) {
          if (!ours(p.d)) break;
          const o = edgeOf(n, e) - 0.3;
          stood.push([p.x + Math.cos(p.dir) * o * e, p.y - Math.sin(p.dir) * o * e]);
          lamp(penAt(p.x, p.y, 'deco', p.z), p.x + Math.cos(p.dir) * o * e, p.y - Math.sin(p.dir) * o * e, p.z,
            Math.atan2(e * Math.sin(p.dir), -e * Math.cos(p.dir)) + Math.PI / 2, C.lamp);
        }
        continue;
      }
      if (!inTown[n] || mapped(p.x, p.y)) continue;
      next = p.d + 32;
      const o = p.q.w / 2 + 0.7, x = p.x + Math.cos(p.dir) * o, y = p.y - Math.sin(p.dir) * o;
      if (inHouse(x, y, 0.5) || !ours(p.d)) continue;
      const z = G.at(x, y) - 0.05;
      stood.push([x, y]);
      lamp(penAt(x, y, 'deco', z), x, y, z, facing(x, y, 6), C.lamp);
    }
  }
  // What its country sets beside our road (looks.js), near only: out of
  // town a post every 50 m each side where the road has edge lines; in
  // town a kerb, and poles with wires on the far side from the lamps.
  if (detail > 0) {
    const [pc, band, ph] = C.posts || [];
    let next = 0;
    if (pc) for (let n = 0; n < road.length; n++) {
      const p = road[n];
      if (p.d < next || !p.q.edge || inTown[n] || deck[n] || onRoad[n]) continue;
      next = p.d + 50;
      for (const e of [-1, 1]) {
        if (!ours(p.d)) break;
        if (mouth[e > 0 ? 1 : 0][n]) continue;
        const o = e * (p.q.w / 2 + 1.1), x = p.x + Math.cos(p.dir) * o, y = p.y - Math.sin(p.dir) * o, z = G.at(x, y) - 0.05, D = penAt(x, y, 'deco');
        stood.push([x, y]);
        D.box(x, y, z, 0.12, 0.12, ph, 0, hex(pc), null);
        D.box(x, y, z + ph * 0.72, 0.13, 0.13, ph * 0.14, 0, hex(band), null);
      }
    }
    if (C.kerb) for (let n = 0; n + 1 < road.length; n++) {
      if (!inTown[n] || deck[n] || onRoad[n] || !ours(road[n].d)) continue;
      const A = road[n], B = road[n + 1], c = hex(C.kerb[n % C.kerb.length]), D = penAt(A.x, A.y, 'deco');
      const at = (p, o, dz) => [p.x + Math.cos(p.dir) * o, p.y - Math.sin(p.dir) * o, p.z + dz];
      for (const e of [-1, 1]) {
        if (mouth[e > 0 ? 1 : 0][n] || mouth[e > 0 ? 1 : 0][n + 1]) continue;
        const wa = e * A.q.w / 2, wb = e * B.q.w / 2;
        D.face([at(A, wa, 0.15), at(B, wb, 0.15), at(B, wb + e * 0.3, 0.15), at(A, wa + e * 0.3, 0.15)], c, [0, 0, 1]);
        D.face([at(A, wa, 0), at(B, wb, 0), at(B, wb, 0.15), at(A, wa, 0.15)], c, [-e * Math.cos(A.dir), e * Math.sin(A.dir), 0]);
      }
    }
    if (C.wires) {
      let run = [];
      const hang = () => { if (run.length > 1) along(ctx, 'minor_line', run, 0); run = []; };
      next = 0;
      for (let n = 0; n < road.length; n++) {
        const p = road[n];
        if (p.d < next) continue;
        next = p.d + 35;
        // 2.2 m off the edge: its cross-arm (0.8 m) not over the road.
        const o = -(p.q.w / 2 + 2.2), x = p.x + Math.cos(p.dir) * o, y = p.y - Math.sin(p.dir) * o;
        const by = nearRoad(x, y, 12);
        if (!inTown[n] || deck[n] || onRoad[n] || !ours(p.d) || inHouse(x, y, 0.5) || (by.n >= 0 && by.d < road[by.n].q.w / 2 + 1.5)) { hang(); continue; }
        // In a bend the wires would cut over the road: a new run from here.
        const last = run.at(-1), k = last ? Math.ceil(Math.hypot(x - last[0], y - last[1]) / 2) : 0;
        const over = Array.from({ length: Math.max(0, k - 1) }, (_, i) => (i + 1) / k).some(t => {
          const hit = nearRoad(last[0] + (x - last[0]) * t, last[1] + (y - last[1]) * t, 12);
          return hit.n >= 0 && hit.d < road[hit.n].q.w / 2 + 0.5;
        });
        if (over) hang();
        run.push([x, y, G.at(x, y) - 0.1]);
        stood.push([x, y]);
      }
      hang();
    }
  }

  phase('trees');
  // ---------- trees: the real ones, and what the land grows ----------
  // Close to the road as dense as the land is; further off fewer but as
  // many as it takes to look like a wood; none beyond 900 m (1300 m at
  // high). Of the kinds that grow there: spruce and fir in the mountains,
  // Scots pine and birch on the heath, willows by the ditches, poplars in
  // the polder, fruit trees in an orchard, bushes under the trees.
  const DENSE = { [FOREST]: 0.55, [PARK]: 0.07, [TOWN]: 0.05, [MEADOW]: 0.008, [GRASS]: 0.02, [FARM]: 0.003, [HEATH]: 0.035, [SCRUB]: 0.06,
    [ORCHARD]: 0.35, [WET]: 0.04, [CEMETERY]: 0.06 };
  // The leaves of the season (in winter the twigs of a bare tree); a fir in the snow a little white.
  const GROWN = { broad: 11, pine: 15, fir: 21, poplar: 21, birch: 12, willow: 6.5, fruit: 5, bush: 1.8 };
  let treeCount = 0;
  const plant = (x, y, kind, size, seed) => {
    // Not on the road, nor so near it that the camera rides into one: a
    // fir's lowest boughs, a third of its height out, not over it either.
    // Nor its crown through a bridge's deck, ours to its edge or the map's.
    if (!mine(x, y)) return;
    const reach = kind === 'bush' ? 2.5 : kind === 'fir' ? Math.max(5, size * 0.36 + 1) : 5, crown = Math.max(reach, size * 0.4);
    const hit = far2(x, y) < 25 ? nearRoad(x, y, 24) : null;
    const dRoad = hit ? hit.d : far2(x, y);
    if (hit && hit.n >= 0 && dRoad < (deck[hit.n] ? Math.max(edgeOf(hit.n, -1), edgeOf(hit.n, 1)) + crown : road[hit.n].q.w / 2 + reach)) return;
    if (!offWays(crown, decks)(x, y)) return;
    // Not on the steep cut beside the road, nor in a house.
    if (dRoad < 30 && Math.abs(G.at(x + 3, y) - G.at(x - 3, y)) + Math.abs(G.at(x, y + 3) - G.at(x, y - 3)) > 5) return;
    if (dRoad < 500 && inHouse(x, y, kind === 'bush' ? 0.5 : 1.5)) return;
    // Nor on another road: its trunk, or a bush's leaves (world3d.js's trees).
    if (!offWays(kind === 'bush' ? size * 0.65 : 0.5)(x, y)) return;
    if (dRoad < 160) stood.push([x, y, kind === 'bush' ? size * 0.4 : 0.35]);
    const leaves = now.leaf[kind] || now.leaf.broad;
    const z = G.at(x, y) - 0.3;
    const c = blend(leaves[Math.floor(hash(seed * 3.1) * leaves.length)], [236, 240, 243], now.bare.has(kind) ? 0 : snowAt(z) * 0.3);
    const b = blockAt(x, y, GROVE, 2);
    (b.trees[kind] ||= new Many()).add(x, y, z, size, c[0], c[1], c[2], hash(seed * 7.3) * Math.PI * 2);
    grow(b, x - size * 0.4, y - size * 0.4, z);
    grow(b, x + size * 0.4, y + size * 0.4, z + size);
    treeCount++;
  };
  // What grows on ground of class k at height z, as its region has it
  // (looks.js's trees); r: 0..1 at random.
  const ON = { [FOREST]: 'forest', [HEATH]: 'heath', [SCRUB]: 'scrub', [WET]: 'wet', [ORCHARD]: 'orchard', [FARM]: 'open', [MEADOW]: 'open', [GRASS]: 'open' };
  const pickOf = (mix, r) => { const k = Object.keys(mix); for (const kind of k) if ((r -= mix[kind]) < 0) return kind; return k.at(-1); };
  const T = S.trees, species = (k, z, r) => pickOf(T.high && z > T.high[0] ? T.high[1] : T[ON[k]] || T.rest, r);
  const size = (kind, r) => GROWN[kind] * (0.7 + r * 0.6);
  for (const [x, y] of world.trees || []) {
    if (!near.inside(x, y)) continue;
    const kind = pickOf(T.map, hash(x * 0.7 + y));
    plant(x, y, kind, kind === 'broad' ? 9 + hash(x) * 7 : size(kind, hash(y)), x + y);
  }
  const bands = [[0, 70, 6], [70, 300, 9], [300, 900, 14]];
  if (detail > 1) bands.push([900, 1300, 20]);
  for (const [lo, hi, S2] of bands) {
    for (let tj = 0; tj < th; tj++) for (let ti = 0; ti < tw; ti++) {
      const f = tileFar[tj * tw + ti];
      if (f >= hi || f + TILE * near.cell * 1.5 < lo) continue;
      const xa = near.x(ti * TILE) - near.cell / 2, ya = near.y(Math.min(near.h - 1, (tj + 1) * TILE)) - near.cell / 2;
      const side = TILE * near.cell;
      for (let gx = Math.floor(xa / S2); gx * S2 < xa + side; gx++) for (let gy = Math.floor(ya / S2); gy * S2 < ya + side; gy++) {
        const x = (gx + hash2(gy, gx)) * S2, y = (gy + hash2(gx + 7, gy - 3)) * S2;
        if (x < xa || x >= xa + side || y < ya || y >= ya + side) continue;
        const dd = far2(x, y);
        if (dd < lo || dd >= hi) continue;
        const k = cls.nearest(x, y);
        if (hash2(gx, gy) > (DENSE[k] || 0)) continue;
        const kind = species(k, G.at(x, y), hash2(gx + 1, gy * 9));
        plant(x, y, kind, size(kind, hash2(gy * 13, gx)) * (S2 > 6 ? 1.1 : 1), gx * 31 + gy);
      }
    }
  }
  // Bushes under the trees and along the woods' edges, near the road; at
  // high in the gardens too.
  if (detail > 0) {
    const UNDER = { [FOREST]: 0.16, [SCRUB]: 0.22, [PARK]: 0.08, [HEATH]: 0.05, [WET]: 0.1, [TOWN]: detail > 1 ? 0.04 : 0 };
    const reach2 = detail > 1 ? 220 : 120;
    for (let tj = 0; tj < th; tj++) for (let ti = 0; ti < tw; ti++) {
      if (tileFar[tj * tw + ti] >= reach2) continue;
      const xa = near.x(ti * TILE) - near.cell / 2, ya = near.y(Math.min(near.h - 1, (tj + 1) * TILE)) - near.cell / 2, side = TILE * near.cell;
      for (let gx = Math.floor(xa / 5); gx * 5 < xa + side; gx++) for (let gy = Math.floor(ya / 5); gy * 5 < ya + side; gy++) {
        const x = (gx + hash2(gy * 3, gx + 1)) * 5, y = (gy + hash2(gx - 5, gy * 7)) * 5;
        if (x < xa || x >= xa + side || y < ya || y >= ya + side || far2(x, y) >= reach2) continue;
        const k = cls.nearest(x, y);
        if (hash2(gx * 7, gy * 11) > (UNDER[k] || 0)) continue;
        plant(x, y, 'bush', size('bush', hash2(gx, gy * 5)) * (k === FOREST ? 1.2 : 1), gx * 17 + gy * 3);
      }
    }
    // Pollard willows along the ditches of the Netherlands.
    if (S.pollards) for (const [kind, pts] of world.streams || []) {
      if (kind !== 'ditch' && kind !== 'stream' && kind !== 'drain') continue;
      for (let i = 0; i + 1 < pts.length; i++) {
        const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], l = Math.hypot(x1 - x0, y1 - y0);
        for (let t = 4; t < l; t += 8) {
          const x = x0 + ((x1 - x0) * t) / l + ((y1 - y0) / l) * 2.2, y = y0 + ((y1 - y0) * t) / l - ((x1 - x0) / l) * 2.2;
          if (!near.inside(x, y) || far2(x, y) > 700 || hash(x * 1.7 + y) > 0.22) continue;
          plant(x, y, 'willow', size('willow', hash(x - y)), x * 3 + y);
        }
      }
    }
    // Vines near the road, in rows 2.5 m apart down the slope: in squares of
    // 40 m, each its own way (to 15°), the rows of two squares the same way in line.
    const VINES = detail > 1 ? 150 : 80, SQ = 40, GAP = 2.5;
    for (let tj = 0; tj < th; tj++) for (let ti = 0; ti < tw; ti++) {
      if (tileFar[tj * tw + ti] >= VINES) continue;
      const xa = near.x(ti * TILE) - near.cell / 2, ya = near.y(Math.min(near.h - 1, (tj + 1) * TILE)) - near.cell / 2, side = TILE * near.cell;
      for (let px = xa; px < xa + side; px += SQ) for (let py = ya; py < ya + side; py += SQ) {
        const cx = px + SQ / 2, cy = py + SQ / 2;
        if (![-1, 0, 1].some(a => [-1, 0, 1].some(b => cls.nearest(cx + a * 15, cy + b * 15) === VINEYARD))) continue;
        const gx = G.at(cx + 10, cy) - G.at(cx - 10, cy), gy = G.at(cx, cy + 10) - G.at(cx, cy - 10);
        const a = Math.round((Math.hypot(gx, gy) > 0.5 ? Math.atan2(gy, gx) : 0) / (Math.PI / 12)) * (Math.PI / 12);
        const ux = Math.cos(a), uy = Math.sin(a), at = cx * -uy + cy * ux, R = SQ * 0.72;
        const keep = (x, y) => x >= px && x < px + SQ && y >= py && y < py + SQ && cls.nearest(x, y) === VINEYARD && far2(x, y) < VINES && mine(x, y)
          && offRoad(1.2)(x, y) && offWays(1.2)(x, y);
        for (let o = Math.ceil((at - R) / GAP) * GAP - at; o <= R; o += GAP) {
          const x = cx - uy * o, y = cy + ux * o;
          for (const run of onGround([[x - ux * R, y - uy * R], [x + ux * R, y + uy * R]], 6, keep)) along(ctx, 'vines', run, far2(x, y));
        }
      }
    }
  }

  let plantCount = 0;
  if (detail > 0) {
    // Grass, flowers, ferns and reeds along our road, as its land grows them
    // (GROWS: of each kind so many a metre of road on each side; grass for
    // ferns where the summers are dry, looks.js's dry), the more the nearer
    // the verge, out to PLANT_OUT m from it. Not in a junction's
    // mouth, on a bridge, a bank or a stretch ridden again, on another road,
    // in a house, on water, on a steep cut, nor where snow lies; flowers
    // only where they are out (seasonColours).
    const GROWS = {
      [GRASS]: { grass: 2 }, [MEADOW]: { grass: 1.4, flowers: 0.8 }, [FARM]: { grass: 1, flowers: 0.4 }, [ORCHARD]: { grass: 1.4 },
      [FOREST]: S.dry ? { grass: 0.6 } : { fern: 0.8, grass: 0.3 }, [SCRUB]: S.dry ? { grass: 1 } : { fern: 0.5, grass: 0.8 },
      [HEATH]: { grass: 0.8 }, [WET]: { reed: 1.6, grass: 0.5 },
      [PARK]: { grass: 0.4 }, [TOWN]: { grass: 0.4 }, [CEMETERY]: { grass: 0.4 }, [PITCH]: { grass: 0.2 }, [VINEYARD]: { grass: 0.8 },
    };
    const TALL = { grass: 0.55, flowers: 0.6, fern: 0.75, reed: 1.6 }, PLANT_OUT = 3.2, SHADE = 0.85;
    // Grass and flowers in the colour of the ground they stand in, a little
    // darker in their own shade (SHADE). Ferns and reeds in their plain one,
    // as much lighter or darker as their land (LAND_OF) is now than in
    // summer, and the rest of that change added.
    const LAND_OF = { fern: FOREST, reed: WET };
    const lum = c => LUMA[0] * c[0] + LUMA[1] * c[1] + LUMA[2] * c[2];
    const tint = Object.fromEntries(SHEETS.filter(x => LAND_OF[x.name]).map(({ name, plain }) => {
      const was = summer(LAND_OF[name]), is = [0, 0, 0];
      for (const n of [0.1, 0.3, 0.5, 0.7, 0.9]) paint(is, LAND_OF[name], n, 0.2, own, now.fields);
      const k = lum(is) / lum(was);
      return [name, plain.map((v, i) => Math.max(0, k * v + is[i] - k * was[i]))];
    }));
    const clear = offWays(0.3), clearOfRoad = offRoad(0.5);
    for (let n = 0; n + 1 < road.length; n++) {
      const p = road[n];
      if (!ours(p.d) || twice[n] || deck[n] || onRoad[n]) continue;
      const ax = Math.sin(p.dir), ay = Math.cos(p.dir), rx = Math.cos(p.dir), ry = -Math.sin(p.dir);
      for (const e of [-1, 1]) {
        if (mouth[e > 0 ? 1 : 0][n]) continue;
        const bank = bankOf(n, e), from = p.q.w / 2 + 0.3;
        const at = across(p, e * (from + 1)), grows = GROWS[cls.nearest(at[0], at[1])];
        if (!grows) continue;
        let i = 0;
        for (const kind in grows) {
          const many = grows[kind] * ROAD_STEP * (kind === 'flowers' && !now.flowers ? 0 : 1);
          for (let j = 0; j < many; j++, i++) {
            const seed = n * 97 + (e > 0 ? 53 : 0) + i * 7.1;
            if (j + 1 > many && hash(seed) > many - j) break;
            const t = hash(seed + 1) * ROAD_STEP, o = from + PLANT_OUT * hash(seed + 2) ** 1.5;
            if (bank.drop >= 0.7 && o < bank.o1) continue;
            const x = p.x + ax * t + rx * e * o, y = p.y + ay * t + ry * e * o;
            if (!mine(x, y) || !clear(x, y) || !clearOfRoad(x, y) || inHouse(x, y, 0.3) || WATERS.includes(cls.nearest(x, y))) continue;
            const z = G.at(x, y);
            if (Math.abs(G.at(x + 1, y) - G.at(x - 1, y)) + Math.abs(G.at(x, y + 1) - G.at(x, y - 1)) > 1.6 || snowAt(z) > 0.3) continue;
            const c = tint[kind] || colour(x, y, z, 1, 1, 0).slice(0, 3).map(u => u * SHADE);
            const v = 0.9 + 0.2 * hash(seed + 3), size = TALL[kind] * (0.75 + 0.5 * hash(seed + 4));
            const b = blockAt(x, y, GROVE, 2);
            (b.trees[kind] ||= new Many()).add(x, y, z - 0.03, size, c[0] * v, c[1] * v, c[2] * v, hash(seed + 5) * Math.PI * 2);
            grow(b, x - size / 2, y - size / 2, z);
            grow(b, x + size / 2, y + size / 2, z + size);
            plantCount++;
          }
        }
      }
    }
  }

  phase('signs');
  // ---------- the signs on a climb: its hairpins, and every kilometre ----------
  // On the verge, in front of a wall (it is drawn over the picture, so
  // behind one it would seem to stand on it): the board of a hairpin on the
  // side where it is seen on the way up to it, turned to where it is seen
  // from; a post on the side the riders keep to, or on the other where the
  // land falls away on theirs (a wall stands there) and not on the other.
  // Each with dir: the way its face looks away from, as place's.
  const signs = [];
  const half = d => road[Math.min(road.length - 1, Math.round(d / ROAD_STEP))].q.w / 2;
  if (signsOf.has('bends')) {
    const bends = hairpins(route);
    bends.forEach((bd, i) => {
      if (!ours(bd.d)) return;
      const { x, y, z, dir } = place(bd.d), w = half(bd.d) + 0.25;
      // On the way up to it, how often its board is seen on the inside and
      // on the outside, and how far off the middle of the picture: where it
      // is seen most and nearest the middle.
      const at2 = e => ({ x: x + Math.cos(dir) * e * w, y: y - Math.sin(dir) * e * w });
      const seen = e => [60, 45, 30, 20].reduce((n, b) => {
        if (bd.d <= b) return n;
        const c = camera(place, bd.d - b), p = at2(e);
        return hidden(G, c, p.x, p.y, z + 2) ? n : n + 1 - Math.abs(wrap(Math.atan2(p.x - c.x, p.y - c.y) - c.yaw)) / 2;
      }, 0);
      const inside = bd.turn > 0 ? 1 : -1, e = seen(-inside) > seen(inside) ? -inside : inside;
      const at = at2(e), from = camera(place, bd.d - 40);
      signs.push({ kind: 'bend', n: bends.length - i, ele: Math.round(z), ...at, z, dir: Math.atan2(at.x - from.x, at.y - from.y) });
    });
  }
  if (signsOf.has('km')) {
    for (let km = 1; km * 1000 < route.total; km++) {
      if (!ours(km * 1000)) continue;
      const d0 = km * 1000, { x, y, z, dir } = place(d0), q = place(Math.min(route.total - 1e-6, d0 + 1000)), wa = half(d0);
      const falls = e => L.at(x + Math.cos(dir) * e * (wa + 4), y - Math.sin(dir) * e * (wa + 4)) < z - 1.2;
      const e = hill && falls(riding) && !falls(-riding) ? -riding : riding, w = wa + 0.25;
      signs.push({ kind: 'km', left: Math.round((route.total - d0) / 1000),
        grade: ((q.z - z) / Math.max(1, Math.min(1000, route.total - d0))) * 100, x: x + Math.cos(dir) * e * w, y: y - Math.sin(dir) * e * w, z, dir });
    }
  }

  // Where the road comes into a town or village: its name on a sign at the
  // verge on the riders' side. In: the land on both sides built-up and
  // houses round it for 60 m, after 400 m or more outside. The name: the
  // nearest place of the map within 3 km (not a quarter of one), not the
  // one just passed.
  const towns = (world.towns || []).filter(t => t[3] === 'locality');
  if (towns.length) {
    const builtUp = p => {
      let n = 0, h = 0;
      for (const [a, b] of [[0, 0], [30, 0], [-30, 0], [0, 30], [0, -30]]) { const k = cls.nearest(p.x + a, p.y + b); if (k === TOWN || k === PAVED) n++; }
      for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) h += (built.get(`${Math.floor(p.x / BUCKET) + i},${Math.floor(p.y / BUCKET) + j}`) || []).length;
      return n >= 3 && h >= 8;
    };
    let out = 400, inRun = 0, last = '', lastD = -1e9;
    for (let n = 0; n < road.length; n += 8) {
      const p = road[n];
      if (deck[n] || onRoad[n]) continue;
      if (!builtUp(p)) { out += 20; inRun = 0; continue; }
      inRun += 20;
      if (out >= 400 && inRun >= 60 && p.d > 150) {
        const at0 = road[Math.max(0, n - 24)];
        let best = null, bd = 3000;
        for (const t of towns) { const dd = Math.hypot(t[0] - at0.x, t[1] - at0.y); if (dd < bd) { bd = dd; best = t; } }
        if (best && !(best[2] === last && p.d - lastD < 2500)) {
          const w = riding * (at0.q.w / 2 + 1.2);
          if (ours(p.d)) signs.push({ kind: 'town', name: best[2], x: at0.x + Math.cos(at0.dir) * w, y: at0.y - Math.sin(at0.dir) * w, z: at0.z, dir: at0.dir });
          last = best[2]; lastD = p.d;
        }
        out = 0;
      }
      if (inRun >= 60) out = 0;
    }
  }

  // ---------- who lives, stands and drives along it (actors.js) ----------
  // What they keep off besides the roads and the houses, filed as the ways:
  // streams, railways, fences and hedges, and what stands (stood, the map's
  // points, the signs).
  const off = new Map();
  const keepOff = (pts, hw) => { for (let i = 1; i < pts.length; i++) if (far2(...pts[i]) < 400) file(boxOf(pts.slice(i - 1, i + 1), hw), [pts[i - 1], pts[i], hw], off); };
  for (const [kind, pts] of world.streams || []) keepOff(pts, { canal: 3.2, stream: 1.8 }[kind] || 1.5);
  for (const [, pts] of world.rails || []) keepOff(pts, 2.6);
  for (const [kind, pts] of world.lines || []) if (!/line|lift|gondola|cable|platter|t-bar|rope/.test(kind)) keepOff(pts, 0.4);
  for (const [x, y, r = 0.3] of [...stood, ...(world.points || []).map(([k, x, y]) => [x, y, REACH[k] || 0.5]), ...signs.map(g => [g.x, g.y, 0.6])]) keepOff([[x, y], [x, y]], r);
  // Where a stream is near enough to hear: its nearest point for every 40 m of our road.
  const murmur = pts => {
    const best = new Map();
    for (let i = 1; i < pts.length; i++) for (let [[x0, y0], [x1, y1]] = [pts[i - 1], pts[i]], n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 10), k = 0; k < n; k++) {
      const x = x0 + ((x1 - x0) * k) / n, y = y0 + ((y1 - y0) * k) / n, h = far2(x, y) < 70 ? nearRoad(x, y, 50) : { n: -1 };
      if (h.n < 0 || !ours(road[h.n].d) || h.d >= (best.get(h.n >> 4)?.m ?? 50)) continue;
      const p = road[h.n];
      best.set(h.n >> 4, { d: p.d, side: (x - p.x) * Math.cos(p.dir) - (y - p.y) * Math.sin(p.dir), m: h.d });
    }
    return [...best.values()];
  };
  const lifeAt = d => Math.min(road.length - 1, Math.max(0, Math.round(d / ROAD_STEP)));
  const life = actors(route, {
    id: world.id, code: world.land, seed: Math.round(route.lat[0] * 1e5) ^ Math.round(route.lon[0] * 1e5), region: S, keep: riding, total: route.total, loop: route.loop,
    step: ROAD_STEP, road: road.map(p => ({ d: p.d, x: p.x, y: p.y, z: p.z, dir: p.dir, w: p.q.w, k: p.k })), place, ours,
    half: d => road[lifeAt(d)].q.w / 2, again: d => onRoad[lifeAt(d)], town: n => inTown[n],
    bare: (n, e) => !!road[n] && !mouth[e > 0 ? 1 : 0][n] && !deck[n] && !onRoad[n] && bankOf(n, e).drop < 0.75,
    both: n => { let hit = false; around(road[n].x, road[n].y, 10, p => { hit ||= Math.abs(p.d - road[n].d) > 60 && Math.cos(p.dir - road[n].dir) < 0.2; }); return hit; },
    wheels: n => !/gravel|dirt/.test(road[n].q.mat), crossed: d => atZebra(d - 1.5, d + 1.5),
    at: (x, y) => NAMED[cls.nearest(x, y)], z: (x, y) => G.at(x, y), inside: (x, y) => near.inside(x, y), far: far2,
    near: (x, y) => { const f = far2(x, y), h = f < 200 ? nearRoad(x, y, f + 12) : { n: -1 }; return h.n < 0 ? { d: f, at: -1e9 } : { d: h.d, at: road[h.n].d }; },
    free: (x, y, r) => near.inside(x, y) && !wet(cls.nearest(x, y)) && !inHouse(x, y, r) && offRoad(r + 0.1)(x, y) && offWays(r + 0.1)(x, y) && offWays(r, off)(x, y),
    street: (x, y) => toStreet(x, y, 45), width: ([k, surf]) => sideOf([k, surf], S).w,
    roads: world.roads, houses: [...built.values()].flat().map(([x, y, ca, sa, l, w]) => ({ x, y, ca, sa, l, w })),
    yards: (world.houses || []).filter(h => /^(farm|barn|farm_auxiliary|cowshed|stable)$/.test(h[7])).map(([x, y, l, w]) => ({ x, y, r: Math.max(l, w) / 2 })),
    streams: (world.streams || []).filter(([kind]) => kind === 'river' || kind === 'stream').flatMap(([, pts]) => murmur(pts)),
    views: (world.points || []).filter(([k]) => k === 'viewpoint').map(([, x, y]) => ({ x, y })),
  }, lines, hairpins(route), DET.life);

  phase('pack');
  // ---------- all in a few arrays ----------
  // Kind by kind, and within a kind block by block, row by row: the blocks
  // in sight next to each other in a row are then one draw.
  const order = (a, b) => a.far - b.far || a.by - b.by || a.bx - b.bx;
  const list = [...blocks.values()].filter(b => b.far < 2).sort(order);
  const groves = [...blocks.values()].filter(b => b.far === 2).sort(order);
  const decos = [...blocks.values()].filter(b => b.far === 3 && b.m.deco?.ni).sort(order);
  const boxes = new Float32Array(list.length * 6), groveBoxes = new Float32Array(groves.length * 6), decoBoxes = new Float32Array(decos.length * 6);
  list.forEach((b, n) => boxes.set(b.box, n * 6));
  groves.forEach((b, n) => groveBoxes.set(b.box, n * 6));
  decos.forEach((b, n) => decoBoxes.set(b.box, n * 6));
  const nt = Object.fromEntries([...TREES, ...PLANTS].map(k => [k, 0]));
  for (const b of groves) for (const k in b.trees) nt[k] += b.trees[k].n;
  const all = new Packed([...list, ...decos].flatMap(b => Object.values(b.m)));
  const trees = Object.fromEntries([...TREES, ...PLANTS].map(k => [k, new Float32Array(nt[k] * 8)]));
  // Per kind: [block, first, count] after each other; count in indices, or in trees.
  const runs = {};
  for (const kind of [...KINDS, 'deco']) {
    const r = [], from = kind === 'deco' ? decos : list;
    for (let n = 0; n < from.length; n++) {
      const m = from[n].m[kind];
      if (!m || !m.ni) continue;
      r.push(n, all.i, all.add(m));
    }
    runs[kind] = Int32Array.from(r);
  }
  for (const kind of [...TREES, ...PLANTS]) {
    const r = [];
    let t0 = 0;
    for (let n = 0; n < groves.length; n++) {
      const t = groves[n].trees[kind];
      if (!t || !t.n) continue;
      trees[kind].set(t.a.subarray(0, t.n * 8), t0 * 8);
      r.push(n, t0, t.n);
      t0 += t.n;
    }
    runs[kind] = Int32Array.from(r);
  }
  // How far from its middle a rider may ride at each sample: to 0.4 m from its
  // edge; where it narrows, beforehand, 1 m every 10 m, and not at a jump.
  const leeway = Float32Array.from(road, p => Math.max(0, p.q.w / 2 - 0.4)), R0 = leeway.length;
  for (let k = 1; k < 2 * R0; k++) leeway[k % R0] = Math.min(leeway[k % R0], leeway[(k - 1) % R0] + ROAD_STEP / 10);
  for (let k = 2 * R0 - 1; k > 0; k--) leeway[(k - 1) % R0] = Math.min(leeway[(k - 1) % R0], leeway[k % R0] + ROAD_STEP / 10);
  // The width of the road in the middle of its widths (of a piece, of its own stretch).
  const mid = list => { const w = (list.length ? list : road).map(p => p.q.w).sort((a, b) => a - b); return w[w.length >> 1]; };
  return {
    pos: all.pos, nrm: all.nrm, col: all.col, mat: all.mat, idx: all.idx, trees, runs, boxes, groves: groveBoxes, decos: decoBoxes, signs, detail, decoFar: DET.deco, life,
    ground: { x0: near.x0, y1: near.y1, cell: near.cell, w: near.w, h: near.h, data: ground },
    lat0: world.lat0, lon0: world.lon0, style, land: world.land || '', fog: world.fog || 3500, by: world.by || '', bare: [...now.bare],
    // m right of the middle of the road (- left), where the riders' path is: on their side, 1.9 m in from its edge
    lane: riding * Math.max(0, mid(road.filter(p => ours(p.d))) / 2 - 1.9), leeway,
    stats: {
      vertices: all.v, triangles: all.i / 3, trees: treeCount, plants: plantCount, blocks: list.length, groves: groves.length, decos: decos.length, houses,
      parts: partsOf, bridges, detail,
      ms: Date.now() - t0,
    },
  };
}
