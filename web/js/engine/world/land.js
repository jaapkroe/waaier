// The kinds of land of the 3D world (scenery.js), their materials and
// colours, and those of the leaves, over the seasons.
import { BASE } from '../looks.js';
import { seasonal } from '../sky.js';
import { leavesOf, ownLeaf } from './kin.js';
import { BARE } from './kinds.js';
import { blend, hash2, hex } from './maths.js';

export const [GRASS, FARM, MEADOW, FOREST, HEATH, SAND, ROCK, TOWN, WATER, SEA, SNOW, WET, ORCHARD, PAVED, PARK, SCRUB, CEMETERY, PITCH, VINEYARD] = [...Array(19).keys()];
// That of a pavement, a footway and a yard, of slabs.
export const SLABS = '#8d867d';
export const SNOWY = [236, 240, 243]; // what lies on roofs and pavements up high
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
  { name: 'dirt', size: 1.6, dark: 0.32, plain: BASE.dirt },
  { name: 'verge', size: 1.6, dark: 0.15, plain: BASE.verge },
];
export const materialPicture = m => `textures/${m.name}.webp`;
// The kinds of land that are water, of no material.
export const WATERS = [WATER, SEA];
// The materials (Mesh.v) without a picture: 0 what is but its colour, and
// between MATERIALS' and things.js's FRONT_AT the paint of a road's lines, and water.
export const PAINT_MAT = 30, WATER_MAT = 31;
// Concrete and steel, whose joints, stains and rust the shader makes (shaders/ground.js's weathered): Mesh.v's a: 0.5 kerbstones, 1 a length
// cast in pieces, 0 as the world lies; b: how far along it that is.
export const CONCRETE_MAT = 28, STEEL_MAT = 29;
export const RUN = 20; // m along till it goes back again, so that what is one all along needs no seam
export const runAt = m => { const u = ((m % (2 * RUN)) + 2 * RUN) % (2 * RUN); return (u > RUN ? 2 * RUN - u : u) / RUN; };
// Of each material, by name, and of each kind of land: what a corner of it has in its alpha.
export const MAT = Object.fromEntries(MATERIALS.map((m, i) => [m.name, i + 1]));
export const LAND_MAT = new Uint8Array(VINEYARD + 1);
MATERIALS.forEach((m, i) => { for (const k of m.lands || []) LAND_MAT[k] = i + 1; });
// The classes by the names looks.js gives them.
export const CLASS = { grass: GRASS, farm: FARM, meadow: MEADOW, forest: FOREST, heath: HEATH, sand: SAND, rock: ROCK, town: TOWN, wet: WET, orchard: ORCHARD,
  paved: PAVED, park: PARK, scrub: SCRUB, vineyard: VINEYARD, sea: SEA };
export const CLASSES = Object.keys(CLASS);
// And every class's name, by its number.
export const NAMED = Object.fromEntries(Object.entries({ ...CLASS, water: WATER, snow: SNOW, cemetery: CEMETERY, pitch: PITCH }).map(([k, v]) => [v, k]));

// Each class of ground: two colours, mixed by noise (FARM: one of five fields).
export const GROUND = {
  [GRASS]: ['#6a7a38', '#828b46', 1], [MEADOW]: ['#6a7a38', '#828b46', 1], [PARK]: ['#687c38', '#7a8843', 1],
  [FOREST]: ['#4b5330', '#625c40', 1], [HEATH]: ['#6a6640', '#63504a', 1], [SAND]: ['#cbbb93', '#cbbb93', 0],
  [ROCK]: ['#8b897c', '#a3a096', 1], [TOWN]: ['#74803f', '#85806a', 1], [PAVED]: [SLABS, SLABS, 0],
  [WATER]: ['#3e5049', '#3e5049', 0], [SEA]: ['#254b5c', '#2f5c6b', 1], [SNOW]: ['#eef1f4', '#eef1f4', 0],
  [WET]: ['#707d4c', '#707d4c', 0], [ORCHARD]: ['#72803f', '#72803f', 0], [SCRUB]: ['#626c37', '#76794a', 1],
  [CEMETERY]: ['#6f8045', '#7c8a4e', 0.5], [PITCH]: ['#5f7f39', '#6a8a41', 0.3], [VINEYARD]: ['#64712f', '#8c7a57', 1],
};
for (const k in GROUND) GROUND[k] = [hex(GROUND[k][0]), hex(GROUND[k][1]), GROUND[k][2]];
export const FIELDS = ['#93795b', '#5f7c3f', '#858c46', '#6f8040', '#a08763'].map(hex);
// How the farmland lies in parcels with straight sides: in tracts TRACT m to a side, turned by TURNED (rad), each of whose parcels lie
// their own way, are WIDE[0] to WIDE[0] + WIDE[1] m across and LONG[0] to LONG[0] + LONG[1] m long, and shift from one strip to the
// next. SHARE: up to where, of a number 0..1, each of FIELDS goes. The shader works out the same (view/shaders/ground.js).
export const PARCEL = { TRACT: 620, TURNED: 0.35, WIDE: [55, 90], LONG: [150, 170], SHARE: [0.16, 0.4, 0.6, 0.84, 1] };
// Which of the fields lies at (x, y).
export function fieldAt(x, y) {
  const { TRACT, TURNED, WIDE, LONG, SHARE } = PARCEL, c = Math.cos(TURNED), s = Math.sin(TURNED), tx = x * c + y * s, ty = y * c - x * s;
  const i = Math.floor(tx / TRACT), j = Math.floor(ty / TRACT), a = hash2(i, j) * Math.PI, u = tx * Math.cos(a) + ty * Math.sin(a), v = ty * Math.cos(a) - tx * Math.sin(a);
  const strip = Math.floor(u / (WIDE[0] + WIDE[1] * hash2(i + 911, j))), row = Math.floor(v / (LONG[0] + LONG[1] * hash2(i, j + 577)) + hash2(strip, i * 31 + j));
  const k = hash2(strip * 7 + i * 131, row * 13 + j * 197);
  return SHARE.findIndex(to => k < to);
}
// Adds the colour of ground of class k, times wt, to acc: of own (the
// season's and the place's colours), else summer's.
export function paint(acc, k, n, wt, own = GROUND, fields = FIELDS) {
  if (k === FARM) { const c = fields[Math.min(4, Math.floor(n * 5))]; acc[0] += c[0] * wt; acc[1] += c[1] * wt; acc[2] += c[2] * wt; return; }
  const [a, b, m] = own[k] || GROUND[k] || GROUND[GRASS];
  const t = n * m;
  for (let i = 0; i < 3; i++) acc[i] += (a[i] + (b[i] - a[i]) * t) * wt;
}
// The colour of land of class k in summer, as [r, g, b], as paint gives it
// on the whole (fields of each crop alike).
export const summer = k => {
  const acc = [0, 0, 0];
  for (const n of [0.1, 0.3, 0.5, 0.7, 0.9]) paint(acc, k, n, 0.2);
  return acc.map(Math.round);
};
for (const m of MATERIALS) m.plain = m.plain ? hex(m.plain) : summer(m.lands[0]);

// The other seasons, over summer: the ground and the five fields
// (the leaves: kin.js). Spring: fresh green, a field of rapeseed. Autumn:
// stubble and ploughed land. Winter: dull grass, bare fields.
export const SEASON = {
  spring: {
    ground: { [GRASS]: ['#7b8f45', '#8c9b53', 0.6], [MEADOW]: ['#7b8f45', '#8c9b53', 0.6], [FOREST]: ['#53602f', '#6e693b', 1], [PARK]: ['#748b3e', '#7e9148', 0],
      [ORCHARD]: ['#8e9860', '#8e9860', 0], [TOWN]: ['#7c8b49', '#858657', 1], [SCRUB]: ['#667337', '#7a804a', 1], [VINEYARD]: ['#6e7b36', '#917f5b', 1] },
    fields: ['#89904c', '#6b8740', '#cfc043', '#977f5e', '#8a8f52'],
  },
  autumn: {
    ground: { [GRASS]: ['#7d8648', '#8e9255', 0.6], [MEADOW]: ['#7d8648', '#8e9255', 0.6], [FOREST]: ['#715c34', '#954d2f', 1], [HEATH]: ['#685c35', '#7b693c', 1],
      [PARK]: ['#788341', '#82894b', 0], [ORCHARD]: ['#818a4c', '#818a4c', 0], [SCRUB]: ['#796f40', '#8d764c', 1], [VINEYARD]: ['#837e3c', '#8c7551', 1] },
    fields: ['#b5956b', '#a68652', '#869350', '#c2ab72', '#8c6d4c'],
  },
  winter: {
    ground: { [GRASS]: ['#808257', '#95956a', 0.6], [MEADOW]: ['#808257', '#95956a', 0.6], [FOREST]: ['#645044', '#504033', 1], [HEATH]: ['#645b3a', '#766641', 1],
      [PARK]: ['#7b834d', '#86885a', 0], [TOWN]: ['#8c8f66', '#989075', 1], [ORCHARD]: ['#7f8459', '#7f8459', 0], [SCRUB]: ['#706b4c', '#837861', 1],
      [WET]: ['#73774f', '#73774f', 0], [CEMETERY]: ['#737b4e', '#81865b', 0.5], [VINEYARD]: ['#74724b', '#847259', 1] },
    fields: ['#8c785c', '#97845f', '#7e8659', '#816d55', '#a1906b'],
  },
};
for (const s of Object.values(SEASON)) for (const k in s.ground) s.ground[k] = [hex(s.ground[k][0]), hex(s.ground[k][1]), s.ground[k][2]];

// The plants along the road, by the land they grow on (build), and the blooms of a tub (things.js).
export const PLANTS = ['sward', 'grass', 'tussock', 'flowers', 'daisies', 'umbels', 'poppies', 'spires', 'thistle', 'heather', 'fern', 'reed', 'blooms', 'weeds', 'brush'];
// The pictures of the trees and the plants (generate/plants.py makes them;
// docs/world3d.md, "Trees and plants"): sprays of leaves, needles or bare
// twigs, of which each kind of tree has one (view/trees3d.js), and the plants, cut
// out for cards; bark to lay round a trunk. plain: the colour its picture has on the whole, which plants.py
// brings it to; the trees' and the plants' colours change it (build).
export const SHEETS = [
  { name: 'pine', plain: [69, 115, 79] }, { name: 'broad', plain: [94, 151, 87] }, { name: 'fir', plain: [48, 89, 65] }, { name: 'poplar', plain: [112, 164, 94] },
  { name: 'birch', plain: [144, 191, 107] }, { name: 'willow', plain: [141, 175, 121] }, { name: 'fruit', plain: [113, 169, 94] }, { name: 'bush', plain: [92, 132, 73] },
  { name: 'bark', plain: [97, 84, 71] }, { name: 'birch-bark', plain: [219, 217, 204] }, { name: 'pine-bark', plain: [126, 99, 79] },
  { name: 'grass', plain: [122, 142, 75] }, { name: 'flowers', plain: [109, 119, 69] }, { name: 'fern', plain: [110, 135, 72] },
  { name: 'reed', plain: [112, 123, 82] }, { name: 'twigs', plain: [116, 101, 85] }, { name: 'frond', plain: [104, 136, 70] },
  { name: 'sward', plain: [120, 134, 70] }, { name: 'heather', plain: [124, 98, 100] }, { name: 'umbels', plain: [138, 148, 104] }, { name: 'poppies', plain: [138, 106, 58] },
  { name: 'wheat', plain: [178, 148, 88] }, { name: 'maize', plain: [92, 126, 58] }, { name: 'blooms', plain: [138, 92, 58] },
  { name: 'weeds', plain: [92, 120, 62] }, { name: 'brush', plain: [84, 112, 60] },
  { name: 'oak', plain: [94, 142, 78] }, { name: 'maple', plain: [98, 150, 82] }, { name: 'ash', plain: [108, 152, 92] }, { name: 'smooth-bark', plain: [136, 132, 122] },
  { name: 'tussock', plain: [150, 142, 88] }, { name: 'daisies', plain: [127, 135, 95] }, { name: 'spires', plain: [111, 112, 78] }, { name: 'thistle', plain: [110, 122, 89] },
];
export const sheetPicture = s => `plants/${s.name}.webp`;

// The colours of a season at a latitude, over summer's: as much as the place
// has seasons (sky.js's seasonal); in the mountains the woods are mostly fir,
// and stay green. place: a region's own summer ground and leaves (looks.js);
// its own leaves keep them all year, as the holm oaks, olives and cypresses
// of the south do. bare: the kinds of tree without leaves now; flowers:
// whether the flowers of spring and summer are out; season: what of the year it is
// there, summer where the place has none; cool: how much of a year it has, 0 in the tropics to 1.
export function seasonColours(season, lat, hill = false, place = {}) {
  const s = SEASON[season], k = s ? seasonal(lat) : 0;
  const base = { ...GROUND };
  for (const [c, v] of Object.entries(place.ground || {})) base[CLASS[c]] = [hex(v[0]), hex(v[1]), v[2]];
  const ground = { ...base };
  for (const [c, v] of Object.entries(s?.ground || {})) {
    const t = k * (hill && +c === FOREST ? 0.3 : 1);
    ground[c] = [blend(base[c][0], v[0], t), blend(base[c][1], v[1], t), base[c][2]];
  }
  const fields = FIELDS.map((c, i) => blend(c, hex(s?.fields[i] || '#000000'), s ? k : 0));
  return {
    ground, fields, leaf: leavesOf(season, k > 0.5, place.leaf), bare: new Set(season === 'winter' && k > 0.5 ? BARE.filter(x => !ownLeaf(place.leaf, x)) : []),
    season: s && k > 0.5 ? season : 'summer', flowers: !(['autumn', 'winter'].includes(season) && k > 0.5), cool: seasonal(lat),
  };
}
