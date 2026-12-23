// The kinds of land of the 3D world (scenery.js), their materials and
// colours, and those of the leaves, over the seasons.
import { BASE } from '../looks.js';
import { seasonal } from '../sky.js';
import { blend, hex } from './maths.js';

// Trees, in groves of GROVE m: those near the camera in full, the others
// plainer (view/world3d.js), as a grove is near or far.
export const TREES = ['pine', 'broad', 'fir', 'poplar', 'birch', 'willow', 'fruit', 'bush'];

export const [GRASS, FARM, MEADOW, FOREST, HEATH, SAND, ROCK, TOWN, WATER, SEA, SNOW, WET, ORCHARD, PAVED, PARK, SCRUB, CEMETERY, PITCH, VINEYARD] = [...Array(19).keys()];
// The colours of a road of dirt, and of one unpaved.
export const LOOSE = { dirt: '#a8916d', unpaved: '#b29c7a' };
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
export const MAT = Object.fromEntries(MATERIALS.map((m, i) => [m.name, i + 1]));
export const LAND_MAT = new Uint8Array(VINEYARD + 1);
MATERIALS.forEach((m, i) => { for (const k of m.lands || []) LAND_MAT[k] = i + 1; });
// The classes by the names looks.js gives them.
export const CLASS = { grass: GRASS, farm: FARM, meadow: MEADOW, forest: FOREST, heath: HEATH, sand: SAND, rock: ROCK, town: TOWN, wet: WET, orchard: ORCHARD,
  paved: PAVED, park: PARK, scrub: SCRUB, vineyard: VINEYARD };
export const CLASSES = Object.keys(CLASS);
// And every class's name, by its number.
export const NAMED = Object.fromEntries(Object.entries({ ...CLASS, water: WATER, sea: SEA, snow: SNOW, cemetery: CEMETERY, pitch: PITCH }).map(([k, v]) => [v, k]));

// Each class of ground: two colours, mixed by noise (FARM: one of five fields).
export const GROUND = {
  [GRASS]: ['#6a7a38', '#828b46', 1], [MEADOW]: ['#6a7a38', '#828b46', 1], [PARK]: ['#687c38', '#7a8843', 1],
  [FOREST]: ['#4b5330', '#625c40', 1], [HEATH]: ['#6a6640', '#63504a', 1], [SAND]: ['#cbbb93', '#cbbb93', 0],
  [ROCK]: ['#8b897c', '#a3a096', 1], [TOWN]: ['#74803f', '#85806a', 1], [PAVED]: ['#a7a299', '#a7a299', 0],
  [WATER]: ['#3c5b67', '#3c5b67', 0], [SEA]: ['#31596e', '#3a687b', 1], [SNOW]: ['#eef1f4', '#eef1f4', 0],
  [WET]: ['#707d4c', '#707d4c', 0], [ORCHARD]: ['#72803f', '#72803f', 0], [SCRUB]: ['#626c37', '#76794a', 1],
  [CEMETERY]: ['#6f8045', '#7c8a4e', 0.5], [PITCH]: ['#5f7f39', '#6a8a41', 0.3], [VINEYARD]: ['#64712f', '#8c7a57', 1],
};
for (const k in GROUND) GROUND[k] = [hex(GROUND[k][0]), hex(GROUND[k][1]), GROUND[k][2]];
export const FIELDS = ['#93795b', '#5f7c3f', '#858c46', '#6f8040', '#a08763'].map(hex);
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

// The leaves of each kind of tree in summer.
export const LEAF = {
  broad: ['#647a3e', '#6c8044', '#597038', '#536834', '#68793c'], pine: ['#495a36', '#52643c', '#455532'], fir: ['#3b482a', '#435030', '#364329'],
  poplar: ['#667d3e', '#6e8544'], birch: ['#7f9149', '#88994f', '#788a45'], willow: ['#7b8a55', '#84935d', '#72814e'],
  fruit: ['#667f3e', '#708846', '#5f7638'], bush: ['#54642f', '#5e6e36', '#657238', '#4c5a2a'],
};
// The rows of vines in summer (things.js draws them).
export const VINE = '#6a7744';
// What loses its leaves in winter: all but the pines and firs.
export const BARE = ['broad', 'poplar', 'birch', 'willow', 'fruit', 'bush'];
// The other seasons, over summer: the ground, the five fields, the leaves
// (in winter the twigs of what is bare) and the vines. Spring: fresh green, a field
// of rapeseed, fruit trees in blossom. Autumn: stubble and ploughed land,
// leaves turning. Winter: dull grass, bare fields, bare woods.
export const SEASON = {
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
  { name: 'bark', plain: [97, 84, 71] }, { name: 'birch-bark', plain: [219, 217, 204] }, { name: 'pine-bark', plain: [126, 99, 79] },
  { name: 'grass', plain: [122, 142, 75] }, { name: 'flowers', plain: [109, 119, 69] }, { name: 'fern', plain: [110, 135, 72] },
  { name: 'reed', plain: [112, 123, 82] },
];
export const sheetPicture = s => `plants/${s.name}.webp`;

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
