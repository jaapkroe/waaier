// Life along the road (docs/world3d.md, "Life along the road"): which
// animals, cars and people there are, where they stand, and where those that
// move are at a time. All from the map, the route and a seed that comes of
// them, never from chance: every rider sees the same cow at the same place,
// and the same car at the same time. The 3D world draws them
// (view/actors3d.js), its build places them (world/life.js), and the sound has
// what is near (nearby). The herds are herds.js's, the same as on the drawn
// road. No DOM.
//
// Each stands on the ground, never on a road, in a house or, unless it
// swims, in water: `land` answers for that, an object of what a place knows
// (world/life.js makes it; each function here says what it asks of it).
import { FIELD, KINDS, chance, flocks, herd, tractor } from './herds.js';
import { segments } from './race.js';
import { at as placeOn } from './route.js';
import { nearby } from './sounds.js';

// ---------- chance that is the same everywhere ----------

// Numbers of 0..1, one after another, always the same for the same seeds
// (whole numbers), on every machine.
export function dice(...seeds) {
  let h = 0x9e3779b9;
  for (const s of seeds) { h = Math.imul(h ^ (s | 0), 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; }
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// The stretches of m metres of the ride, by number, that this road has a part of, and more than `least` of the last.
const cells = ({ total, begins = 0 }, m, least = 0.5) => {
  const first = Math.floor(begins / m);
  return Array.from({ length: Math.max(0, Math.ceil((begins + total) / m - least) - first) }, (_, i) => first + i);
};
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const wrap = a => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
const WATER = new Set(['water', 'sea']);
// How far (x, y) lies to the right of the road at p, m.
const sideAt = (p, x, y) => (x - p.x) * Math.cos(p.dir) - (y - p.y) * Math.sin(p.dir);

// The ground under the four feet or wheels of one turned to dir, l m apart
// along it and w m across: [ahead right, ahead left, behind right, behind left].
const feet = (z, x, y, dir, l, w) => {
  const s = Math.sin(dir) / 2, c = Math.cos(dir) / 2;
  return [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([i, j]) => z(x + s * i * l + c * j * w, y + c * i * l - s * j * w));
};
// How it leans there, all four on the ground: m up a m to the east, and to the north.
const leanOn = (z, x, y, dir, l, w) => {
  const [a, b, c, d] = feet(z, x, y, dir, l, w), on = (a + b - c - d) / (2 * l), to = (a - b + c - d) / (2 * w), s = Math.sin(dir), k = Math.cos(dir);
  return [on * s + to * k, on * k - to * s];
};

// ---------- who there is ----------

// The animals: herds.js's, and the birds that stand in a meadow or a yard.
// l: long, h: high at the back, m; herd: the fewest and the most together.
export const ANIMALS = {
  ...KINDS,
  hen: { l: 0.4, h: 0.35, herd: [4, 9] }, goose: { l: 0.75, h: 0.45, herd: [5, 16] }, stork: { l: 0.95, h: 0.75, herd: [1, 2] }, heron: { l: 0.85, h: 0.65, herd: [1, 1] },
};
// The cars and the like, m: long, wide, high. v: m/s on a straight road of
// its kind; share: how many of all that drive, and of all parked.
export const VEHICLES = {
  hatch: { long: 4.05, wide: 1.76, high: 1.48, v: 1, share: [0.34, 0.46] },
  estate: { long: 4.65, wide: 1.82, high: 1.47, v: 1, share: [0.21, 0.24] },
  suv: { long: 4.45, wide: 1.86, high: 1.66, v: 1, share: [0.17, 0.18] },
  moto: { long: 2.15, wide: 0.78, high: 1.48, v: 1, share: [0.1, 0] },
  van: { long: 5.3, wide: 2, high: 2.35, v: 1, share: [0.12, 0.1] },
  camper: { long: 6.2, wide: 2.2, high: 2.9, v: 0.9, share: [0.02, 0.02] },
  bus: { long: 11.6, wide: 2.5, high: 3.1, v: 0.85, share: [0.04, 0] },
  tractor: { long: 4.2, wide: 2.2, high: 2.75, v: 0.5, share: [0, 0] },
};
// One of a table {name: share} by u, 0..1; null past them all.
const pick = (table, u) => { for (const k in table) if ((u -= table[k]) < 0) return k; return null; };
const PARKED = Object.fromEntries(Object.entries(VEHICLES).map(([k, v]) => [k, v.share[1]]));
const DRIVEN = Object.fromEntries(Object.entries(VEHICLES).map(([k, v]) => [k, v.share[0]]));

// How many come to watch on the climbs of our routes, 0..1: those everyone
// knows are full near the top; any other route's have a few.
export const FAME = {
  huez: 1, bedoin: 0.9, ronde: 1, fleche: 1, roubaix: 0.9, liege: 0.7, paris: 0.7, nocturne: 0.5,
  riosa: 0.95, amstel: 0.9, prato: 0.75, sanremo: 0.8, kigali2025: 0.9, edelweiss: 0.6, tatra: 0.7, farellones: 0.3,
  groesbeek: 0.5, mclaren: 0.6, montreal: 0.45, siena: 0.6, freiburg: 0.4, reis: 0.3, bogota: 0.4, rio: 0.5,
  ghisallo: 0.6, sella: 0.5, madrid: 0.5, teide: 0.3, girona: 0.2,
  fuji: 0.6, hafeet: 0.6, singapore: 0.5, asmara: 0.5,
};
const FEW = 0.1; // the fame of any other route
const PAINTED = 0.5; // from this fame on, names and cheers are painted on the road

// How each country cheers, as it is painted on the road, and first names
// there: invented fans', of nobody in particular.
const CHEERS = {
  NL: ['HUP HUP', 'KOM OP', 'HUP', 'ZET HEM OP', 'BIJNA!'], BE: ['KOM OP', 'ALLEZ', 'HUP', 'ALLEZ ALLEZ', 'DOORGAAN'], FR: ['ALLEZ', 'ALLEZ ALLEZ', 'COURAGE', 'VAS-Y', 'ALLEZ!'],
  IT: ['FORZA', 'DAI DAI', 'VAI!', 'DAI', 'FORZA!'], ES: ['VENGA', '¡VAMOS!', 'ÁNIMO', 'VENGA VENGA', 'AÚPA'], CH: ['HOPP', 'HOPP HOPP', 'ALLEZ', 'HOPP SCHWIIZ'],
  AT: ['AUF GEHT’S', 'HOPP', 'GEMMA', 'LOS LOS'], DE: ['AUF GEHT’S', 'LOS', 'HOPP HOPP', 'ZIEH!'], SI: ['GREMO', 'DAJMO', 'BRAVO', 'GREMO!'],
  PL: ['DAWAJ', 'DAWAJ DAWAJ', 'JAZDA', 'HEJ HEJ'],
  CO: ['VAMOS', '¡DALE!', 'VAMOS'], RW: ['KOMERA', 'ALLEZ', 'KOMERA!'], JP: ['ファイト', '頑張れ', 'GO GO'], CA: ['ALLEZ', 'LET’S GO', 'GO GO GO'],
  PT: ['FORÇA', 'VAMOS', 'BORA', 'FORÇA!'],
};
const NAMES = {
  NL: ['JIP', 'SANNE', 'TEUN', 'FLEUR', 'MEES', 'NOOR', 'OPA JAN', 'ROOS'], BE: ['JEF', 'LIEN', 'STAF', 'AMBER', 'WARD', 'ELKE', 'MIEL', 'LORE'],
  FR: ['LUCAS', 'CHLOÉ', 'HUGO', 'MANON', 'PAPA', 'LÉA', 'JULES', 'ZOÉ'], IT: ['LUCA', 'GIULIA', 'NONNO', 'CHIARA', 'PIPPO', 'SARA'],
  ES: ['PABLO', 'LUCÍA', 'IKER', 'CARMEN', 'PACO', 'NEREA'], CH: ['URS', 'NINA', 'BEAT', 'LENA'], AT: ['SEPP', 'LENA', 'HANNES', 'RESI'],
  DE: ['MAX', 'LENA', 'OTTO', 'MIA'], RW: ['KEZA', 'MANZI', 'GANZA'], JP: ['ユイ', 'ハル', 'ケン'], CA: ['MAËL', 'ZOE', 'LIAM'], SI: ['MIHA', 'ANJA', 'JAKA'],
  PL: ['KUBA', 'ZOSIA', 'JANEK', 'HANIA'],
  PT: ['JOÃO', 'INÊS', 'TIAGO', 'MARTA'],
};
// Of a route its own word, which stands on the road of its last climb in truth; where that climbs more than `steep` that word alone, one after another.
const OWN = { fleche: { word: 'Huy', steep: 0.09 } };
const ANYWHERE = { cheers: ['GO GO GO', 'COME ON', 'GO!', 'DIG IN'], names: ['ALEX', 'SAM', 'KIM', 'ROBIN', 'CHARLIE'] };
// The flags waved there (view/actors3d.js draws them): three colours, side
// by side (across) or over one another.
export const FLAGS = {
  NL: ['#ae1c28', '#f4f4f0', '#21468b'], BE: ['#1c1c1c', '#f2c230', '#c8202c', true], FR: ['#23408f', '#f4f4f0', '#d3303c', true],
  IT: ['#1f8a4c', '#f4f4f0', '#c8303a', true], ES: ['#b8222c', '#f0b929', '#b8222c'], DE: ['#1c1c1c', '#c8202c', '#f2c230'], AT: ['#c8303a', '#f4f4f0', '#c8303a'],
  CO: ['#f2c230', '#21468b', '#c8202c'], RW: ['#2f8fd0', '#f2c230', '#2a8a4a'], SI: ['#f4f4f0', '#21468b', '#c8202c'], IE: ['#1f8a4c', '#f4f4f0', '#e8842c', true],
};
const ABROAD = ['NL', 'BE', 'FR', 'IT', 'ES', 'DE', 'CO'];

// ---------- animals ----------

const VERGE = 3;            // m at least from the road's edge to an animal
const NEAR = 180;           // m from our road's middle: further off none is drawn
const GENTLE = 0.3, STEEP = 0.5; // the steepest ground (m a m) the big ones stand on, and the others
const MEADOW = new Set(['meadow', 'grass', 'wet']), SHY = new Set(['deer', 'kangaroo', 'zebra', 'stork', 'heron']);

// What herds.js asks of the land, and its fields near our road, [[a, b]].
// In a town, HOMES houses or more on a field and those round it, nothing
// grazes: what is green there is lawns and parks.
const HOMES = 18;
function fieldsOf(land) {
  const { region, road, at, z, free, near, ours } = land, wet = (x, y) => WATER.has(at(x, y)), names = new Set(), fields = [], R = Math.ceil(NEAR / FIELD);
  const round = (x, y, r) => [[r, 0], [-r, 0], [0, r], [0, -r]].map(([i, j]) => [x + i, y + j]);
  for (const p of road) {
    if (!ours(p.d)) continue;
    const a = Math.floor(p.x / FIELD), b = Math.floor(p.y / FIELD);
    if (names.has(`${a},${b},`)) continue; // round this one it has been
    names.add(`${a},${b},`);
    for (let i = a - R; i <= a + R; i++) for (let j = b - R; j <= b + R; j++) if (!names.has(`${i},${j}`)) { names.add(`${i},${j}`); fields.push([i, j]); }
  }
  const homes = new Map(); // of a field: how many on it and those round it
  for (const [x, y] of land.homes) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
    const k = `${Math.floor(x / FIELD) + i},${Math.floor(y / FIELD) + j}`;
    homes.set(k, (homes.get(k) || 0) + 1);
  }
  const town = (x, y) => homes.get(`${Math.floor(x / FIELD)},${Math.floor(y / FIELD)}`) >= HOMES;
  const kind = (x, y) => { const k = at(x, y) || ''; return !WATER.has(k) && town(x, y) ? '' : k; };
  const clear = (x, y, r) => (wet(x, y) ? round(x, y, r).every(p => wet(...p)) : free(x, y, r));
  return { fields, open: { region, ele: z, off: (x, y) => near(x, y).d, kind, clear } };
}

// The animals near our road: herds.js's herds, field by field, those of them
// that the ground is not too steep for; and the birds that stand about: the
// region's in its meadows (looks.js's waders), and hens in the farms' yards.
// land: {seed, total, region, road, place(d) → {x, y, z, dir}, half(d): m
// from the road's middle to its edge, at(x, y): the name of its class of
// land, z(x, y), free(x, y, r): whether r m round it is off every road,
// house and thing, and dry, near(x, y) → {d, at}: m to the middle of our
// road and where along it, ours(d): whether this piece draws it, yards:
// [{x, y, r}] of farms, homes: [[x, y]] of all houses, also other pieces',
// begins: m along the ride where its road begins, for who explores}.
// Out: [{kind, x, y, z, lean (leanOn), dir, size, seed, d, side, herd, rank}];
// side: m to the right of the road; rank: 0..1, of a detail that draws less
// than all it draws the lowest.
export function grazing(land) {
  const { seed, region, at, z, free, near, ours, begins = 0 } = land, out = [];
  const steep = (x, y) => Math.hypot(z(x + 2, y) - z(x - 2, y), z(x, y + 2) - z(x, y - 2)) / 4;
  const add = (a, name) => {
    const by = near(a.x, a.y), { l, h } = ANIMALS[a.kind];
    if (by.d > NEAR || !ours(by.at) || by.d < land.half(by.at) + VERGE + l / 2) return false;
    if (!ANIMALS[a.kind].swims && steep(a.x, a.y) > (h > 1.3 ? GENTLE : STEEP)) return false;
    const p = land.place(by.at), own = dice(seed, Math.round(a.x * 10), Math.round(a.y * 10)), young = own() < 0.12 && l > 1;
    out.push({ ...a, z: z(a.x, a.y), lean: ANIMALS[a.kind].swims ? [0, 0] : leanOn(z, a.x, a.y, a.dir, l * 0.6, l * 0.25),
      dir: wrap(a.dir), size: (young ? 0.64 : 1) * (0.94 + 0.12 * a.seed), d: by.at, side: sideAt(p, a.x, a.y), herd: name,
      rank: own() });
    return true;
  };
  const { open, fields } = fieldsOf(land);
  for (const [i, j] of fields) for (const o of herd(open, i, j)) add(o, `${i},${j}`);
  // So many of one kind round (x, y), m apart.
  const stand = (kind, x, y, r, m, on) => {
    const [least, most] = ANIMALS[kind].herd, n = least + Math.floor((most - least + 1) * r()), wide = m * Math.sqrt(n), way = r() * 7;
    const mine = [], name = `${kind},${Math.round(x)},${Math.round(y)}`;
    for (let t = 0; t < n * 3 && mine.length < n; t++) {
      const a = r() * 7, o = n > 1 ? wide * Math.sqrt(r()) : 0, px = x + Math.cos(a) * o, py = y + Math.sin(a) * o, dir = way + (r() - 0.5) * 2.6, s = r();
      if (!on(at(px, py)) || !free(px, py, 0.4) || mine.some(q => Math.hypot(q[0] - px, q[1] - py) < m * 0.6)) continue;
      if (add({ kind, x: px, y: py, dir, seed: s }, name)) mine.push([px, py]);
    }
  };
  for (const c of cells(land, 100)) for (const side of [-1, 1]) {
    const r = dice(seed, 1, c, side), d = (c + 0.15 + 0.7 * r()) * 100 - begins, kind = pick(region.waders, r()), o = side * (land.half(d) + 9 + 45 * r() ** 1.5);
    if (!kind || d < 0 || !ours(d) || land.again(d)) continue;
    const p = land.place(d), x = p.x + Math.cos(p.dir) * o, y = p.y - Math.sin(p.dir) * o;
    if (MEADOW.has(open.kind(x, y)) && !out.some(a => Math.hypot(a.x - x, a.y - y) < 12)) stand(kind, x, y, r, kind === 'goose' ? 1.5 : 4, k => MEADOW.has(k));
  }
  for (const { x, y, r: reach } of land.yards) {
    const r = dice(seed, 2, Math.round(x), Math.round(y)), a = r() * 7;
    if (r() < 0.35) stand('hen', x + Math.cos(a) * (reach + 4), y + Math.sin(a) * (reach + 4), r, 0.9, k => k && !WATER.has(k) && k !== 'forest');
  }
  return out;
}

// The birds that circle over the land (looks.js's raptor; most over hills) or
// the water (gulls), low and near enough to be in the picture as one comes:
// [{bird, x, y, z, n, over: m above the ground, wide: m from the middle,
// turn: s to a round, way: 1 or -1, seed, d, side}]. The flocks beside the
// road that fly up are herds.js's.
const CIRCLES = 450; // m of road to one place where some circle, at most
export function circling(land) {
  const { region: { raptor, hill }, seed, at, z, ours, again, begins = 0 } = land, out = [];
  const place = (d, o) => { const p = land.place(d); return [p.x + Math.cos(p.dir) * o, p.y - Math.sin(p.dir) * o]; };
  for (const c of cells(land, CIRCLES)) {
    const r = dice(seed, 4, c), d = (c + 0.1 + 0.8 * r()) * CIRCLES - begins, side = r() < 0.5 ? -1 : 1, u = r(), s = r();
    if (d < 0 || !ours(d) || again(d)) continue;
    const water = [30, 80, 140].flatMap(m => [-m, m]).find(m => at(...place(d, m)) === 'sea' || (at(...place(d, m)) === 'water' && at(...place(d, m * 1.4)) === 'water'));
    // Gulls by a road along the water hang over it as over the water, low: there one sees them.
    const o = Math.abs(water) === 30 ? Math.sign(water) * 12 : water || side * (25 + 45 * r()), [x, y] = place(d, o);
    if (u > (water ? 0.85 : hill ? 0.35 : 0.1)) continue;
    const wide = water ? 9 + 9 * r() : 12 + 14 * r();
    // Over the ground there, and over the road where that falls away.
    out.push({ bird: water ? 'gull' : raptor, x, y, z: Math.max(z(x, y), land.place(d).z), n: water ? 3 + Math.floor(r() * 5) : 1 + Math.floor(r() * 2.4),
      over: water ? 5 + 6 * r() : 13 + 17 * r(),
      wide, turn: wide * 0.8, way: r() < 0.5 ? 1 : -1, seed: s, d, side: o });
  }
  return out;
}

// ---------- cars that stand still ----------

// Parked: along the streets of a village, just past the verge; by the
// houses, nose to the street; and at a viewpoint and here and there in the
// hills. Each stands level, and none behind a rail.
// land has besides: road: [{d, x, y, z, dir, w, k (its class)}], every STEP
// m; town(n), bare(n, side), railed(n, side): whether sample n is in town,
// whether its side is free of a junction's mouth or a bridge, and
// whether a wall or a rail stands along it; houses:
// [{x, y, ca, sa, l, w}] (half lengths), street(x, y): {d, u} the nearest
// road's edge and the way to it; views: [{x, y}].
const STREETS = new Set(['residential', 'living_street', 'unclassified', 'tertiary', 'secondary', 'primary']);
export function parked(land) {
  const { road, seed, z, free, near, step, begins = 0 } = land, out = [];
  const car = (kind, x, y, dir, r, d, side) => {
    const on = [z, x, y, dir, VEHICLES[kind].long * 0.62, VEHICLES[kind].wide * 0.85]; // its wheels
    out.push({ kind, x, y, z: feet(...on).reduce((a, b) => a + b) / 4, lean: leanOn(...on), dir: wrap(dir), size: 1, seed: r(), d, side, rank: r() });
  };
  // Whether a car stands there on its four wheels, near level: no steeper along it than TILT and `more`, nor across it.
  const TILT = 0.07;
  const level = (x, y, dir, l, w, more = 0) => {
    const [a, b, c, d] = feet(z, x, y, dir, l, w);
    return Math.abs(a + b - c - d) / 2 < l * (TILT + more) && Math.abs(a - b + c - d) / 2 < w * TILT && Math.abs(a - b - c + d) / 2 < 0.2;
  };
  // Beside our road, which may climb: o m from its edge to the car.
  const beside = (n, side, kind, o, r) => {
    const p = road[n], V = VEHICLES[kind], off = side * (p.w / 2 + o + V.wide / 2), x = p.x + Math.cos(p.dir) * off, y = p.y - Math.sin(p.dir) * off;
    const reach = Math.ceil(V.long / 2 / step) + 1;
    for (let k = n - reach; k <= n + reach; k++) if (!road[k] || !land.bare(k, side) || land.railed?.(k, side)) return false;
    const ax = Math.sin(p.dir), ay = Math.cos(p.dir), l = V.long / 2 - 0.4, climb = Math.abs(road[n + 1].z - road[n - 1].z) / (2 * step);
    if (Math.abs(z(x, y) - p.z) > 0.45 || !level(x, y, p.dir, V.long, V.wide, climb) || near(x, y).d < p.w / 2 + V.wide / 2) return false;
    if (![-1, 0, 1].every(i => free(x + ax * l * i, y + ay * l * i, V.wide / 2 + 0.05))) return false;
    car(kind, x, y, p.dir + (side === land.keep ? 0 : Math.PI) + (r() - 0.5) * 0.04, r, p.d, side);
    return true;
  };
  // Along the streets, in rows: some streets full, others with a car here and there.
  const SLOT = Math.round(7.5 / step);
  for (const side of [-1, 1]) for (let n = SLOT; n + SLOT < road.length; n += SLOT) {
    const p = road[n];
    if (!land.town(n) || !STREETS.has(p.k) || !land.ours(p.d) || land.again(p.d)) continue;
    const full = dice(seed, 5, Math.floor((p.d + begins) / 90), side)(), r = dice(seed, 6, n + begins / step, side);
    if (r() > 0.4 + full * 0.55) continue;
    const kind = pick(PARKED, r()) || 'hatch';
    beside(n, side, kind, 0.5 + 0.15 * r(), r); // past the verge
  }
  // On the drives: beside a house, its nose to the street or away from it.
  for (const h of land.houses) {
    const by = near(h.x, h.y);
    if (by.d > 75 || h.l * h.w > 120 || h.l * h.w < 14 || !land.ours(by.at)) continue;
    const r = dice(seed, 7, Math.round(h.x * 2), Math.round(h.y * 2)), to = land.street(h.x, h.y);
    if (r() > 0.42 || !to || to.d < 5.5 || to.d > 30) continue;
    const kind = pick(PARKED, r()) || 'estate', V = VEHICLES[kind], [ux, uy] = to.u, e = r() < 0.5 ? 1 : -1;
    // How far the house reaches along the street, and towards it.
    const across = Math.abs(ux * h.ca + uy * h.sa), along = Math.abs(ux * h.sa - uy * h.ca), wide = along * h.l + across * h.w, deep = across * h.l + along * h.w;
    const s = e * (wide + V.wide / 2 + 0.7), f = Math.max(0, deep - 1.5) * r(), x = h.x - uy * s + ux * f, y = h.y + ux * s + uy * f, dir = Math.atan2(ux, uy);
    const l = V.long / 2 - 0.3;
    if (![-1, 0, 1].every(i => free(x + ux * l * i, y + uy * l * i, V.wide / 2 + 0.25)) || !level(x, y, dir, V.long, V.wide, 0.05)) continue; // a drive may slope
    const by2 = near(x, y), p = land.place(by2.at);
    if (by2.d < land.half(by2.at) + V.long / 2 + 0.4) continue;
    car(kind, x, y, dir + (r() < 0.3 ? Math.PI : 0), r, by2.at, (x - p.x) * Math.cos(p.dir) - (y - p.y) * Math.sin(p.dir) > 0 ? 1 : -1);
  }
  // Up to four at a viewpoint, and one now and then by itself in the hills,
  // a camper often: at the first places within 60 m where the verge is level.
  const stops = (land.views || []).map(v => near(v.x, v.y)).filter(v => v.d < 60).map(v => [v.at, 4]);
  if (land.region.hill) for (const c of cells(land, 1300, 0)) { const r = dice(seed, 8, c); if (r() < 0.6) stops.push([(c + r()) * 1300 - begins, 1]); }
  for (const [d, most] of stops) {
    if (d < 0 || !land.ours(d) || land.again(d)) continue;
    const r = dice(seed, 9, Math.round(d + begins)), first = r() < 0.5 ? 1 : -1;
    let left = 1 + Math.floor(r() * most);
    for (let i = 0; i < 48 && left; i++) for (const side of [first, -first]) {
      const n = Math.round(d / step) + (i % 2 ? 1 : -1) * Math.ceil(i / 2), p = road[n];
      if (!left || !p || land.town(n) || out.some(o => Math.hypot(o.x - p.x, o.y - p.y) < p.w / 2 + 8)) continue;
      if (beside(n, side, r() < 0.65 / most ** 0.5 ? 'camper' : pick(PARKED, r()) || 'hatch', 0.5 + r(), r)) left--;
    }
  }
  return out;
}

// ---------- cars that drive ----------

// The ways cars drive, each a line of points `gap` m apart from its
// beginning to its end, POINT numbers to one: [x, y, z, dir, s, over] (s: how
// long they take to it; over: how the road hangs there, m up a m to their
// right), and they drive `off` m to its side, where z and over are measured;
// every: s between two cars, or 0: one that goes round it; kinds: the shares
// of what drives there; own: how far along our own road it begins, m, else
// null. Along the map's other roads near ours, never over ours nor on it (they
// end KEEP m from it where they come to it, so none seems to stop in mid-air
// near by), and on our own road towards the riders where it is WIDE m wide or
// more (up to ROOMY m only small ones, slower and fewer), not on a path, nor
// where many stand along it (crowd(d), 0..1) or it is ridden the other way too.
// land has besides: roads: [[class, surface, points, bridge]], width(road):
// m, rise(n, off): how high the surface of ours lies at sample n, off m right
// of its middle, over that, inside(x, y): on the map, mine(x, y): this piece's
// to draw, far(x, y): some m to our road.
const AHEAD = 5, WIDE = 4.5, ROOMY = 5.8, KEEP = 60, HANG = 0.35; // m a m: no car on a road that hangs over more
export const POINT = 6;
const NO_CARS = /cycleway|footway|path|bridleway|steps|pedestrian|track/;
export const DRIVES = { primary: 17, secondary: 16, tertiary: 14, unclassified: 11, residential: 8, living_street: 5 };
export function ways(land, crowd = () => 0) {
  const { road, seed, z, near, ours, keep, step } = land, out = [];
  // A way along `line` ([[x, y]], evenly gap m apart), high(p, o, a) m high o m right of its point p, seen along a;
  // v m/s at most, slower in a bend.
  const add = (line, high, v, off, { gap = AHEAD, ...more }) => {
    if (line.length < 20) return;
    const n = line.length, dir = line.map((p, i) => { const a = line[Math.max(0, i - 1)], b = line[Math.min(n - 1, i + 1)]; return Math.atan2(b[0] - a[0], b[1] - a[1]); });
    const at = new Float32Array(n * POINT), vs = dir.map((a, i) => {
      const turn = Math.abs(wrap(dir[Math.min(n - 1, i + 2)] - dir[Math.max(0, i - 2)])) / (4 * gap);
      return Math.min(v, Math.sqrt(1.9 / Math.max(turn, 1e-4)), more.every ? 3 + 0.9 * Math.min(i, n - 1 - i) : v);
    });
    // It brakes before a bend and picks up after it, at 1.5 m/s² at most.
    for (let i = 1; i < n; i++) vs[i] = Math.min(vs[i], Math.sqrt(vs[i - 1] ** 2 + 2 * 1.2 * gap));
    for (let i = n - 2; i >= 0; i--) vs[i] = Math.min(vs[i], Math.sqrt(vs[i + 1] ** 2 + 2 * 1.5 * gap));
    let s = 0, last = 0;
    line.forEach((p, i) => {
      if (i) { s += (2 * gap) / (vs[i - 1] + vs[i]); last += wrap(dir[i] - dir[i - 1]); } else last = dir[0];
      const [l, r] = [-0.8, 0.8].map(o => high(p, off + o, dir[i]));
      at.set([p[0], p[1], (l + r) / 2, last, s, (r - l) / 1.6], i * POINT);
    });
    out.push({ at, off, gap, time: s, ...more });
  };
  const even = pts => {
    const line = [];
    let rest = 0;
    for (let i = 0; i + 1 < pts.length; i++) {
      const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], l = Math.hypot(x1 - x0, y1 - y0);
      let t = rest;
      for (; t < l; t += AHEAD) line.push([x0 + ((x1 - x0) * t) / l, y0 + ((y1 - y0) * t) / l]);
      rest = t - l;
    }
    return line;
  };
  // The map's roads, end to end where two meet and run on straight.
  const list = (land.roads || []).filter(r => DRIVES[r[0]] && !r[3] && r[2].length > 1), ends = new Map(), key = p => `${Math.round(p[0] * 2)},${Math.round(p[1] * 2)}`;
  list.forEach((r, i) => { for (const e of [0, 1]) { const k = key(r[2].at(e ? -1 : 0)); (ends.get(k) || ends.set(k, []).get(k)).push([i, e]); } });
  const used = new Set(), level = ([x, y], o, a) => z(x + Math.cos(a) * o, y - Math.sin(a) * o), paved = (...p) => level(...p) + 0.04; // it lies on the land
  // From the end e of road i on: the next road that is not used, ahead within 40°.
  const on = (i, e) => {
    const P = list[i][2], a = P.at(e ? -1 : 0), b = P.at(e ? -2 : 1), way = Math.atan2(a[0] - b[0], a[1] - b[1]);
    let best = null, least = 0.7;
    for (const [j, f] of ends.get(key(a)) || []) {
      if (used.has(j)) continue;
      const Q = list[j][2], q = Q.at(f ? -2 : 1), t = Math.abs(wrap(Math.atan2(q[0] - a[0], q[1] - a[1]) - way)) + (list[j][0] === list[i][0] ? 0 : 0.2);
      if (t < least) { least = t; best = [j, f]; }
    }
    return best;
  };
  const order = list.map((r, i) => [i, DRIVES[r[0]]]).filter(([i]) => list[i][2].some(p => land.inside(...p) && land.far(...p) < 260)).sort((a, b) => b[1] - a[1] || a[0] - b[0]);
  for (const [i0] of order) {
    if (used.has(i0)) continue;
    used.add(i0);
    const chain = [[i0, 1]]; // [road, which end leads on]
    for (const e of [1, 0]) for (let at = [i0, e], k = 0; k < 40; k++) {
      const next = on(...at);
      if (!next) break;
      used.add(next[0]);
      at = [next[0], 1 - next[1]];
      if (e) chain.push([next[0], 1 - next[1]]); else chain.unshift([next[0], next[1]]);
    }
    const pts = chain.flatMap(([i, e]) => (e ? list[i][2] : [...list[i][2]].reverse())), w = Math.min(...chain.map(([i]) => land.width(list[i])));
    const v = Math.min(...chain.map(([i]) => DRIVES[list[i][0]])), line = even(pts);
    // The stretches of it that keep off ours, on dry land the map knows.
    const by = line.map(([x, y]) => (land.inside(x, y) ? land.far(x, y) : 1e9));
    const ok = line.map(([x, y], i) => {
      if (by[i] > 420 || !land.mine(x, y) || ['water', 'sea', undefined].includes(land.at(x, y))) return false;
      const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)], [l, r] = [-1, 1].map(o => level([x, y], o, Math.atan2(b[0] - a[0], b[1] - a[1])));
      if (Math.abs(r - l) / 2 > HANG) return false;
      if (by[i] > 25) return true;
      const q = near(x, y);
      return q.d > land.half(q.at) + w / 2 + 0.8;
    });
    for (let a = 0; a < line.length;) {
      if (!ok[a]) { a++; continue; }
      let b = a;
      while (b + 1 < line.length && ok[b + 1]) b++;
      let [i, j] = [a, b];
      a = b + 1;
      // Its ends away from our road, unless it runs along it for long.
      const [i1, j1] = [i, j];
      while (i < j && by[i] < KEEP) i++;
      while (j > i && by[j] < KEEP) j--;
      if (j - i < 40) { if (j1 - i1 < 140) continue; [i, j] = [i1, j1]; }
      const part = line.slice(i, j + 1), least = Math.min(...by.slice(i, j + 1));
      if (least > 230 || part.length < 40) continue;
      const mid = part[part.length >> 1], r = dice(seed, 10, Math.round(mid[0]), Math.round(mid[1]));
      const farmed = part.filter(([x, y]) => ['farm', 'meadow', 'vineyard'].includes(land.at(x, y))).length > part.length * 0.6;
      const slow = farmed && v <= 11 && r() < 0.4;
      const kinds = slow ? { tractor: 1 } : v < 9 ? { ...DRIVEN, bus: 0 } : DRIVEN, two = w >= 5.4 && !slow, off = two ? w / 4 : 0;
      // Now and then a car each way; on a narrow road one at a time.
      const time = (part.length * AHEAD) / (slow ? 7 : v), every = Math.max((slow ? 3 : v > 15 ? 13 : v > 13 ? 20 : 48) * (0.8 + 0.6 * r()), two ? 0 : time * 1.6 + 20);
      add(part, paved, slow ? 7 : v, keep * off, { every, kinds, seed: Math.floor(r() * 1e9), own: null });
      if (two) add([...part].reverse(), paved, v, keep * off, { every: every * 1.1, kinds, seed: Math.floor(r() * 1e9), own: null });
    }
  }
  // On the fields: herds.js's tractor, up one row and back along the next.
  const { open, fields } = fieldsOf(land);
  for (const [i, j] of fields) {
    const o = tractor(open, i, j), ROW = 7, turn = (Math.PI * ROW) / 2, line = [];
    if (!o) continue;
    const u = [Math.sin(o.dir), Math.cos(o.dir)], to = (a, b) => [o.x + u[0] * a + u[1] * b, o.y + u[1] * a - u[0] * b], all = 2 * (o.len + turn);
    for (let m = 0; m < all + 1; m += all / 96) {
      const back = m > o.len + turn, k = back ? m - o.len - turn : m, a = Math.max(0, k - o.len) / (ROW / 2);
      const [f, g] = [Math.min(k, o.len) + Math.sin(a) * (ROW / 2), (1 - Math.cos(a)) * (ROW / 2)];
      line.push(back ? to(o.len - f, ROW - g) : to(f, g));
    }
    if (!ours(near(o.x, o.y).at) || !line.every(([x, y]) => open.kind(x, y) === 'farm' && land.free(x, y, 1.6))) continue;
    add(line, level, 2.6, 0, { gap: all / 96, every: 0, field: true, kinds: { tractor: 1 }, seed: Math.floor(chance(i, j, 203) * 1e9), own: null });
  }
  // Our own road, against the riders: where another stretch of it lies
  // beside this one, no cars.
  const driven = (p, n) => p.w >= WIDE && !NO_CARS.test(p.k) && land.wheels(n) && !land.both(n) && crowd(p.d) < 0.6 && !land.fence?.(p.d);
  const lone = road.map((p, n) => land.ours(p.d) && !land.again(p.d) && driven(p, n));
  for (let a = 0; a < road.length;) {
    if (!lone[a]) { a++; continue; }
    let b = a;
    while (b + 1 < road.length && lone[b + 1]) b++;
    const all = road.slice(a, b + 1), r = dice(seed, 11, Math.round(road[b].d)), w = all.reduce((m, p) => Math.min(m, p.w), 99), narrow = w < ROOMY;
    const off = keep * (w / 2 - (narrow ? 1.08 : 1.2)), part = [];
    for (let n = a; n <= b; n += Math.round(AHEAD / step)) part.unshift([road[n].x, road[n].y, n]);
    a = b + 1;
    if (part.length < 60) continue;
    add(part, ([, , n], o) => road[n].z + land.rise(n, -o), w > 6.6 ? 15 : narrow ? 8.5 : 12.5, off, { every: (narrow ? 85 : 60) + 40 * r(),
      kinds: { ...DRIVEN, bus: w > 6.2 ? 0.05 : 0, ...(narrow ? { van: 0, camper: 0 } : {}) }, seed: Math.floor(r() * 1e9), own: road[part[0][2]].d });
  }
  return out;
}

// Where the cars on `ways` are at t, s of the ride's clock (the server's, so
// the same for all): [{kind, seed, x, y, z, dir, up, over, gone (m driven),
// way, d, off, fade}], where up and over are how it leans, m a m ahead and to
// its right, d is how far along our own road it is, or null, off what each
// keeps to its side, and fade 0..1 as it comes and goes at its way's ends.
// to(x, y): whether one there is wanted.
export function driving(list, t, to = () => true) {
  const out = [];
  for (const [w, way] of list.entries()) {
    const { at, time, every, kinds, seed, off, gap, own } = way, n = at.length / POINT;
    for (let k = every ? Math.floor(t / every) : 0, first = every ? k - Math.ceil(time / every) - 1 : 0; k >= first; k--) {
      const r = dice(seed, k % 1e6), u = r(), s = every ? t - (k + 0.6 * u) * every : (t + u * time) % time;
      if (s < 0 || s >= time) continue;
      let lo = 0, hi = n - 1;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (at[m * POINT + 4] <= s) lo = m; else hi = m; }
      const a = lo * POINT, b = a + POINT, f = (s - at[a + 4]) / (at[b + 4] - at[a + 4]), mix = i => at[a + i] + (at[b + i] - at[a + i]) * f;
      const dir = mix(3), x = mix(0) + Math.cos(dir) * off, y = mix(1) - Math.sin(dir) * off;
      if (!to(x, y)) continue;
      const gone = (lo + f) * gap + (every ? 0 : Math.floor(t / time) * (n - 1) * gap);
      out.push({ kind: pick(kinds, r() * 0.9999) || 'hatch', seed: r(), x, y, z: mix(2), dir, up: (at[b + 2] - at[a + 2]) / gap, over: mix(5),
        gone, way: w, d: own === null ? null : own - gone, off, fade: every ? Math.min(1, gone / 25, ((n - 1) * gap - gone) / 25) : 1 });
    }
  }
  return out;
}

// How a car that comes towards the riders on their own road (one of
// driving's) keeps clear of them ([{d, off}, ...]: m along the road, and right
// of its middle; all of it along the road, as round a bend who rides on the
// right is straight ahead of a car): [m it moves aside, to its verge, how far
// it is there, 0..1]. Where that is not room enough (someone rides on its side
// of the road), it is not there: by the time it is near, it is gone.
const MEET = 70, PAST = 15; // m before a car the riders move over for it; and past it, back out
const ROOM_BY = 0.65, ASIDE = 0.5; // m between them, over half a car and with half a rider; m to the verge at most: not into who stands there
export function aside(car, riders, keep = 1) {
  const wide = VEHICLES[car.kind].wide / 2 + ROOM_BY;
  let to = 0, there = 1;
  for (const { d, off } of riders) {
    const right = -(off + car.off) * keep, by = d - car.d, near = 1 - (by > 0 ? smooth(PAST / 3, PAST, by) : smooth(14, 40, -by));
    if (!near || right < -wide || right > wide) continue;
    if (right + wide > ASIDE) there = Math.min(there, 1 - near); else to = Math.max(to, (right + wide) * near);
  }
  return [to * keep, there];
}
// And the riders make room for it: the room across the road at d (scenery.js's
// acrossAt) without what those of the cars that meet them soon need.
export function makeWay(room, d, cars) {
  let { lo, hi, mid } = room;
  for (const { kind, d: at, off } of cars) {
    if (at < d - PAST || at > d + MEET) continue;
    const y = VEHICLES[kind].wide / 2 + ROOM_BY - ASIDE + 0.1 - Math.abs(off); // from the middle, toward the riders' verge
    if (off > 0) lo = Math.max(lo, mid + y); else hi = Math.min(hi, mid - y);
  }
  return { lo, hi, mid };
}

// ---------- people ----------

// How full the roadside is at d, 0..1 a side. In a race: near the top of a
// climb everyone knows, where it is at its steepest and in its hairpins,
// along its cobbles, at the lines across the road, and more and more towards
// the finish. On any other ride one or two people here and there on such a
// climb, and a small group at the finish and at a viewpoint (views: m along
// the route).
export function crowds(route, id, { lines = [], hairpins = [], views = [], race = false }) {
  const fame = FAME[id] ?? FEW, climbs = segments(route).filter(s => s.kind === 'kom'), most = Math.max(1, ...climbs.map(c => c.gain));
  const loop = route.loop, total = route.total, high = d => { const u = Math.min(route.n - 1.001, Math.max(0, d / route.step)), i = Math.floor(u);
    return route.ele[i] + (route.ele[i + 1] - route.ele[i]) * (u - i); };
  // How steep it is over 100 m; and of each climb that at its steepest, and on the whole.
  const steep = d => (high(d + 50) - high(d - 50)) / 100, mean = climbs.map(c => c.gain / (c.to - c.from));
  const worst = climbs.map((c, i) => { let g = mean[i] + 0.03; for (let d = c.from + 50; d < c.to - 50; d += 20) g = Math.max(g, steep(d)); return g; });
  const from = lines.filter(l => l.kind === 'cobbles' && !l.end).map(l => l.at),
    cobbles = lines.filter(l => l.kind === 'cobbles' && l.end).map(l => [Math.max(...from.filter(a => a < l.at)), l.at]);
  const by = (d, x) => { const u = d - x; return loop ? u - total * Math.round(u / total) : u; }; // m past x
  if (!race) return d => {
    const group = (at, k) => k * (1 - smooth(8, 20, Math.abs(by(d, at))));
    return Math.max(climbs.some(c => d > c.from && d < c.to) ? 0.01 * fame : 0, ...views.map(v => group(v, 0.1)),
      ...lines.filter(l => l.kind === 'line' && l.end).map(l => group(l.at, 0.25)));
  };
  return d => {
    let k = 0;
    for (const [i, c] of climbs.entries()) {
      if (d < c.from || d > c.to + 40) continue;
      const f = fame * Math.max(0.35, Math.min(1, (c.gain / most) * 1.2)), last = Math.min(3200, (c.to - c.from) * 0.4), u = 1 - (c.to - d) / last;
      k = Math.max(k, f * (0.05 + (u > 0 ? 0.1 + 0.75 * u * u : 0)), f * 0.7 * smooth(0.4, 0.95, (steep(d) - mean[i]) / (worst[i] - mean[i])) * smooth(0.05, 0.11, steep(d)));
      for (const b of hairpins) if (Math.abs(b.d - d) < 30) k = Math.max(k, f * 0.55 * (1 - Math.abs(b.d - d) / 60));
    }
    if (fame >= PAINTED && cobbles.some(([a, b]) => d > a && d < b)) k = Math.max(k, 0.42 * fame);
    for (const { at, kind, end } of lines) {
      const m = by(d, at), finish = kind === 'line' && end;
      if (finish) k = Math.max(k, (0.55 + 0.45 * fame) * (0.3 * smooth(-600, -170, m) + 0.7 * smooth(-170, -30, m)) * smooth(35, 15, m));
      else if (end) k = Math.max(k, (0.25 + 0.5 * fame) * smooth(-70, -10, m) * smooth(25, 10, m));
      else if (kind === 'line') k = Math.max(k, 0.35 * smooth(-25, -5, m) * smooth(45, 15, m));
    }
    return k;
  };
}

// Who stands there: [{x, y, z, dir, size, seed, pose, flag, d, side, rank}],
// in up to three rows from 1 m off the road's edge, faces to the road and
// to who comes. pose: cheer (both arms up), wave, clap, stand, or flag, with
// the flag of a country of FLAGS. FULL: the most to a m of road and side.
const FULL = 1.5;
export function people(land, crowd) {
  const { road, seed, z, near, free, step, begins = 0 } = land, out = [], home = FLAGS[land.code] && land.code;
  for (let n = 1; n + 1 < road.length; n++) {
    const p = road[n], k = crowd(p.d), town = land.town(n);
    if (!land.ours(p.d) || land.again(p.d)) continue;
    for (const side of [-1, 1]) {
      const r = dice(seed, 12, n + begins / step, side), many = step * (FULL * k ** 1.3 + (town && STREETS.has(p.k) ? 0.012 : 0.0006));
      // They stand together: where one stands, others do.
      const lump = 0.35 + 1.3 * dice(seed, 13, Math.floor((p.d + begins) / 11), side)(), want = many * (k > 0.5 ? 1 : lump * lump);
      for (let i = 0; i < want; i++) {
        if (r() > want - i) break;
        const row = Math.floor(r() * Math.min(3, 1 + k * 2.6)), front = p.w / 2 + (land.fence?.(p.d) ? 1.25 : 0.85) + r() * 0.35, along = (r() - 0.5) * step;
        const s = r(), u = r(), rank = r(), child = r() < 0.13, look = r();
        if (!land.bare(n, side)) continue;
        // In the row that is theirs, or where a wall or a bank leaves no room for it the first with room;
        // in a thick crowd also on top of a cutting's face.
        const [o, x, y] = [row, 0, 1, 2].map(j => {
          const o = front + j * 0.75;
          return [o, p.x + Math.cos(p.dir) * side * o + Math.sin(p.dir) * along, p.y - Math.sin(p.dir) * side * o + Math.cos(p.dir) * along];
        }).find(([, x, y]) => {
          const up = feet(z, x, y, p.dir, 0.4, 0.5).map(h => h - p.z);
          return near(x, y).d >= p.w / 2 + 0.55 && free(x, y, 0.3) && Math.max(...up) < 0.9 + 4 * k && Math.min(...up) > -0.9 && Math.max(...up) - Math.min(...up) < 0.45
            && !out.slice(-60).some(q => Math.hypot(q.x - x, q.y - y) < 0.5);
        }) || [];
        if (!o) continue;
        // Towards the road, and down it to who comes.
        const to = p.dir + Math.PI + side * (0.5 + 0.9 * look), lively = Math.min(1, 0.25 + k * 1.1);
        const pose = u < 0.06 * lively ? 'flag' : u < 0.36 * lively ? 'cheer' : u < 0.6 * lively ? 'wave' : u < 0.88 * lively ? 'clap' : 'stand';
        out.push({ kind: 'person', x, y, z: z(x, y), dir: wrap(to), size: (child ? 0.66 : 0.94 + 0.13 * s), seed: s, pose, d: p.d, side: side * o, rank,
          flag: pose === 'flag' ? (home && look < 0.55 ? home : ABROAD[Math.floor(look * 997) % ABROAD.length]) : undefined });
      }
    }
  }
  return out;
}

// ---------- what fans leave on the road ----------

// The arch over the finish, or as near to it as its legs have room on level
// ground beside the road (ROOM m off it, the first that fits; LEG m thick), and in a race the barriers before and after it: gates [{x,
// y, z, dir, w (m between its legs), d}], fences [{x, y, z, dir, d, side}] of
// BAR m each.
export const BAR = 2.4;
const ROOM = [0.5, 0.15, 1.2, 2, 3, 4], LEG = 0.9;
export function finish(land, lines) {
  const { road, step, z } = land, gates = [], fences = [];
  for (const { at, kind, end, race } of lines) {
    if (kind !== 'line' || !end) continue;
    const on = d => road[Math.min(road.length - 2, Math.max(1, Math.round((land.loop ? (d + land.total) % land.total : d) / step)))];
    const beside = (p, m) => [p.x + Math.cos(p.dir) * m, p.y - Math.sin(p.dir) * m];
    const room = (p, o) => [-1, 1].every(e => {
      const at = m => beside(p, e * (p.w / 2 + o + m));
      return land.free(...at(LEG / 2), LEG / 2) && [0, LEG / 2, LEG * 0.85].every(m => Math.abs(z(...at(m)) - p.z) < 0.4);
    });
    for (let k = 0, found = false; k < 25 && !found; k++) {
      const p = on(at + (k % 2 ? -1 : 1) * Math.ceil(k / 2) * step), o = land.again(p.d) ? 0 : ROOM.find(o => room(p, o));
      if ((found = !!o)) gates.push({ x: p.x, y: p.y, z: p.z, dir: p.dir, w: p.w + 2 * o, d: p.d, legs: [-1, 1].map(e => beside(p, e * (p.w / 2 + o + LEG / 2))) });
    }
    if (race) for (const side of [-1, 1]) for (let m = -62; m <= 26; m += BAR) {
      let d = at + m;
      if (land.loop) d = (d + land.total) % land.total;
      const i = Math.round(d / step), q = road[i];
      if (d < 0 || !q || !land.bare(i, side) || land.again(q.d)) continue;
      const o = side * (q.w / 2 + 0.55), f = d - q.d, x = q.x + Math.cos(q.dir) * o + Math.sin(q.dir) * f, y = q.y - Math.sin(q.dir) * o + Math.cos(q.dir) * f, h = z(x, y);
      if (Math.abs(h - q.z) > 0.6 || !land.free(x, y, 0.1) || land.near(x, y).d < q.w / 2 + 0.3) continue;
      fences.push({ x, y, z: h, dir: q.dir + (side > 0 ? Math.PI : 0), d: q.d, side }); // its board to the road
    }
  }
  return { gates, fences };
}

// The words painted on a climb everyone knows, for the riders coming up:
// [{d, off, long, wide, text, own, worn, seed}]: d: where along the road its
// middle lies, off: m right of the road's middle, long and wide, m, along the
// road and across it; worn 0..1. own: the number of the rider of the group
// whose name goes there instead, where there are so many (view/actors3d.js).
export function painted(route, land, lines, crowd) {
  const fame = FAME[land.id] ?? FEW, climbs = segments(route).filter(c => c.kind === 'kom'), out = [];
  if (fame < PAINTED) return out;
  const names = NAMES[land.code] || ANYWHERE.names;
  const taken = lines.map(l => l.at);
  let own = 0;
  for (const c of climbs) {
    const known = c === climbs.at(-1) ? OWN[land.id] : null, cheers = [...(CHEERS[land.code] || ANYWHERE.cheers), ...(known ? Array(4).fill(known.word) : [])];
    const from = Math.max(c.from + Math.min(known ? 120 : 500, (c.to - c.from) * 0.3), c.to - 5000);
    for (let d = from, i = 0; d < c.to - 12; i++) {
      const r = dice(land.seed, 14, Math.round(c.from), i), k = crowd(d), n = Math.round(d / land.step), p = land.road[n], u = r(), worn = 0.05 + 0.6 * r(), a = r(), b = r();
      const steep = known?.steep < placeOn(route, d).grade, mine = !steep && u < 0.34;
      const text = steep ? known.word : mine || u > 0.72 ? names[Math.floor(a * names.length)] : cheers[Math.floor(a * cheers.length)];
      const wide = Math.min((p?.w || 0) - 0.9, Math.max(1.5, [...text].length * (0.42 + 0.16 * b))), long = 1.5 + 0.9 * r();
      const off = ((p?.w || 0) - 0.7 - wide) * (r() - 0.5);
      const here = d;
      // Closer together the nearer the top.
      const room = 6 + 46 * r();
      d += long + 1.5 + (steep ? 8 + room / 6 : room * (1.15 - Math.min(1, k * 1.3)));
      if (!p || !land.ours(here) || land.again(here) || !land.wheels(n) || taken.some(t => Math.abs(t - here) < long / 2 + 4) || land.crossed?.(here)) continue;
      out.push({ d: here, off, long, wide, text, own: mine ? own++ : -1, worn, seed: r() });
    }
  }
  return out;
}

// ---------- all of it ----------

// Everything along a route, or the piece of it land.ours says: still (the
// animals, parked cars, people), flocks (herds.js's), birds, ways, gates, fences, painted, and near. Of
// what stands still, share (0..1) of the ranks: how much the detail draws.
export function actors(route, land, lines, hairpins, share = 1) {
  const end = lines.find(l => l.kind === 'line' && l.end), race = !!end?.race;
  const views = (land.views || []).map(v => land.near(v.x, v.y)).filter(v => v.d < 60).map(v => v.at);
  const [crowd, full] = [race, true].map(race => crowds(route, land.id, { lines, hairpins, views, race }));
  const by = d => { const u = d - end.at; return land.loop ? u - land.total * Math.round(u / land.total) : u; };
  const { gates, fences } = finish(land, lines), legs = gates.flatMap(g => g.legs);
  const L = { ...land, fence: d => race && by(d) > -63 && by(d) < 27, free: (x, y, r) => land.free(x, y, r) && legs.every(([u, v]) => Math.hypot(x - u, y - v) > r + LEG) };
  const most = a => a.rank < share;
  // What is wild keeps away from a crowd.
  const calm = d => [-60, 0, 60].every(m => crowd(d + m) < 0.12);
  const animals = grazing(L).filter(a => !SHY.has(a.kind) || calm(a.d)), cars = parked(L).filter(c => crowd(c.d) < 0.3 || L.near(c.x, c.y).d > L.half(c.d) + 7);
  // People step round the cars and the barriers.
  const hit = (list, r) => (x, y) => list.some(c => Math.abs(c.x - x) < r && Math.abs(c.y - y) < r && Math.hypot(c.x - x, c.y - y) < r);
  const inCar = hit(cars, 2.6), folk = people({ ...L, free: (x, y, r) => L.free(x, y, r) && !inCar(x, y) }, crowd);
  const birds = circling(L), drives = ways(L, crowd);
  const sits = { clear: L.free, kind: (x, y) => (MEADOW.has(L.at(x, y)) || L.at(x, y) === 'farm' ? 'field' : '') };
  const flown = flocks(sits, L.place, L.total).filter(f => L.ours(f.d) && !L.again(f.d)).map(f => ({ ...f, z: L.z(f.x, f.y), side: sideAt(L.place(f.d), f.x, f.y) }));
  return {
    still: [...animals, ...cars, ...folk].filter(most), flocks: flown, birds, ways: drives, gates: gates.filter(g => land.ours(g.d)), fences: fences.filter(f => land.ours(f.d)),
    painted: painted(route, L, lines, full), near: nearby([...animals, ...folk, ...birds], land.streams),
  };
}
