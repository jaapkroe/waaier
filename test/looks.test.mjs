import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { CODES, biomeAt } from '../web/js/engine/biomes.js';
import { LEFT, LIKE } from '../web/js/engine/countries.js';
import { LANDS, OWN, REGIONS, SIGNS, country, likeOf, region as named, wordsOf } from '../web/js/engine/looks.js';
import { BUILDS, WILD, region, styleOf } from '../web/js/engine/places.js';
import { ANIMALS } from '../web/js/engine/actors.js';
import { KINDS } from '../web/js/engine/herds.js';
import { CLASSES, KIND, seasonColours } from '../web/js/engine/scenery.js';
import { OPENINGS, STUFFS, SURROUNDS } from '../web/js/engine/fittings.js';
import { GABLES, form } from '../web/js/engine/house.js';
import { FRONTS, hex } from '../web/js/engine/things.js';
import { lookOf } from '../web/js/engine/world/classes.js';
import { kinOf } from '../web/js/engine/world/kin.js';

const ROUTES = JSON.parse(readFileSync(new URL('../web/routes.json', import.meta.url), 'utf8'));
// A baked world's header (bake.js): its region (style) and country (land);
// null where it is not made (make worlds; not in git).
const head = id => {
  if (!existsSync(new URL(`../web/worlds/${id}.bin`, import.meta.url))) return null;
  const b = gunzipSync(readFileSync(new URL(`../web/worlds/${id}.bin`, import.meta.url)));
  return JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + b.readUInt32LE(0))));
};

const colour = c => typeof c === 'string' && /^#[0-9a-f]{6}$/.test(c);
const colours = l => Array.isArray(l) && l.length > 0 && l.every(colour);
// Of FRONTS a wall's (a roof's), or null: one, or one for each of list.
const madeOf = (v, list, roof) => (!Array.isArray(v) || v.length === list.length)
  && [v].flat().every(n => n === null || FRONTS.some(f => f.name === n && !!f.roof === roof));
const share = v => v >= 0 && v <= 1, list = (l, ok) => Array.isArray(l) && l.length > 0 && l.every(ok);
const mix = m => m && Object.keys(m).length > 0 && Object.entries(m).every(([k, v]) => KIND[k] && v >= 0) && Math.abs(Object.values(m).reduce((a, b) => a + b) - 1) < 1e-9;
// What each field of a region may hold; a field not here is one no code reads.
const REGION = {
  walls: colours, roofs: colours, road: colour, path: colour, verge: colour, cobble: colour, gravel: colour, dirt: colour, paving: v => ['setts', 'clinkers'].includes(v), hill: v => typeof v === 'boolean',
  floors: l => Array.isArray(l) && l.length > 0 && l.every(f => Number.isInteger(f) && f >= 1 && f <= 8),
  shapes: l => list(l, s => ['gabled', 'hipped', 'half_hipped', 'mansard', 'flat', 'skillion', 'pyramidal'].includes(s)),
  pitch: v => v >= 10 && v <= 50, eaves: v => v >= 0.2 && v <= 1.2, upper: v => v === null || colours(v),
  front: (v, R) => madeOf(v, R.walls, false), roofing: (v, R) => madeOf(v, R.roofs, true),
  uppers: share, row: v => v === null || (v[0] > 3 && v[1] >= v[0] && v[1] < 15), alike: v => typeof v === 'boolean',
  barge: v => v >= 0 && v <= 1.2, thick: v => v > 0 && v < 0.5, trim: colours, under: v => v === null || colour(v), gutter: v => v === null || colours(v),
  yards: v => typeof v === 'boolean', old: v => v === 0 || (v > 10 && v < 40), balconyOn: v => v === null || list(v, f => Number.isInteger(f) && f > 0),
  gables: v => v === null || list(v, g => GABLES[g]),
  garden: l => l.length > 1 && l.every(g => g === null || (['hedge', 'wall', 'pickets', 'planks', 'slats', 'rails'].includes(g[0]) && g[1] > 0.4 && g[1] < 2)),
  parapet: v => v >= 0 && v < 1.2, cornice: v => typeof v === 'boolean', plinth: colours, foot: v => v >= 0.2 && v <= 1.2,
  footOf: v => v === null || FRONTS.some(f => f.name === v && !f.roof), bay: v => v > 1.6 && v < 5, window: ([w, h]) => w > 0.6 && w < 2 && h > 0.8 && h < 1.9,
  wide: v => v >= 0 && v < 3, panes: l => list(l, v => OPENINGS.includes(v)), round: l => list(l, v => SURROUNDS.some(s => s.name === v)), band: v => v >= 0 && v <= 0.5,
  deep: v => v > 0 && v < 0.4, shuts: share, balconies: share, railing: v => STUFFS.includes(v), flowers: share, porch: share, porchOf: v => ['lid', 'roof'].includes(v),
  toplight: share, boarded: share, oriels: share, dormers: share, dormer: v => v === null || colour(v), chimneys: share, chimney: v => v === 'brick' || colour(v),
  skylights: share, shops: share, shopWalls: v => v === null || colours(v), stalls: v => typeof v === 'boolean',
  frame: v => colour(v) || colours(v), doors: colours, shutters: v => v === null || colours(v), balcony: v => v === null || colour(v) || colours(v), timber: v => v === null || colour(v),
  brickFarms: v => typeof v === 'boolean', solar: v => v >= 0 && v <= 1, wall: v => v === 'brick' || colour(v), fence: colour,
  church: v => v === null || ((v.wall === 'brick' || colour(v.wall)) && colour(v.roof) && v.spire >= 0 && v.spire <= 1 && v.copper >= 0 && v.copper <= 1),
  courses: share, courseOf: colour, frieze: share,
  bare: v => ['rock', 'sand', 'scrub', 'farm'].includes(v),
  ground: g => Object.entries(g).every(([k, [a, b, n]]) => CLASSES.includes(k) && colour(a) && colour(b) && n >= 0 && n <= 1),
  leaf: l => Object.entries(l).every(([k, v]) => KIND[k] && colours(v)),
  trees: t => mix(t.rest) && mix(t.map) && Object.entries(t).every(([k, v]) => (k === 'high'
    ? v.every(([z, kinds, share = 1], i) => z > (v[i - 1]?.[0] || 0) && (kinds === null || mix(kinds)) && share > 0 && share <= 1) : mix(v)))
    && Object.keys(t).every(k => ['forest', 'heath', 'scrub', 'wet', 'orchard', 'open', 'rest', 'map', 'shore', 'high'].includes(k)),
  cut: v => v.wall >= 0 && v.rock >= 0 && v.wall + v.rock <= 1, stone: colour, soil: colour, ditches: v => v >= 0 && v <= 1,
  rows: v => v === null || (v[0] > 0 && v[0] < 1 && mix(v[1]) && v[2] >= 5),
  pollards: v => typeof v === 'boolean', thicket: v => typeof v === 'boolean', dunes: v => typeof v === 'boolean', towers: v => typeof v === 'boolean', dry: v => typeof v === 'boolean',
  herds: (t, R) => (t.open || R.old) && Object.entries(t).every(([k, v]) => ['open', 'high', 'water', ...CLASSES].includes(k)
    && Object.keys(k === 'high' ? v[1] : v).every(x => KINDS[x])),
  raptor: v => ['buzzard', 'eagle', 'vulture'].includes(v), waders: t => Object.entries(t).every(([k, v]) => ANIMALS[k] && v > 0 && v < 0.5),
};
// What is otherwise in the heart of its towns is a whole region again.
REGION.inner = v => v === null || (v.inner === null && Object.entries(REGION).every(([k, ok]) => ok(v[k], v)));
const LAND = {
  mid: m => colour(m.c) && (m.dash === undefined || (m.dash[0] > 0 && m.dash[1] > m.dash[0])) && (m.double === undefined || m.double === true),
  lesser: v => v === null || (!v.mid && (v.edge === null || (v.edge.dash[0] > 0 && v.edge.dash[1] > v.edge.dash[0] && v.edge.in > 0))), plates: v => v.length === 2 && colours(v),
  edge: colour, edgeIn: v => v > 0 && v < 1, rail: v => v === 'wall' || colour(v), tubes: v => typeof v === 'boolean', posts: v => v === null || (colour(v[0]) && colour(v[1]) && v[2] > 0.5 && v[2] <= 2.5),
  lamp: v => v === 'arm' || v === 'lantern', sign: v => v.slice(0, 3).every(colour) && (v.length === 3 || v[3] === true),
  kerb: v => v === null || colours(v), wires: v => v === null || colour(v), masts: v => typeof v === 'boolean', stop: colour, post: colour, left: v => typeof v === 'boolean',
};

// A region's broad trees are limes, maples and ashes too, its bushes hazels and hawthorns, as many of all as it says; where
// they keep their leaves all year they are figs, in its own colours, and none of them is bare in winter.
test('a kind in a region’s mix is parted into its kin, which have its colours where the region gives it its own', () => {
  const sum = m => Object.values(m).reduce((a, b) => a + b, 0), kinds = [...Object.values(REGIONS), ...Object.values(OWN)];
  for (const R of kinds) for (const m of Object.values(R.trees).flatMap(v => (Array.isArray(v) ? v.map(b => b[1]) : [v])).filter(Boolean)) {
    const of = kinOf(m, R.leaf);
    assert.ok(Math.abs(sum(of) - 1) < 1e-9 && Object.keys(of).every(k => KIND[k]), JSON.stringify(of));
  }
  assert.deepEqual(Object.keys(kinOf({ broad: 0.5, oak: 0.5 }, {})).sort(), ['ash', 'broad', 'lime', 'maple', 'oak']);
  assert.deepEqual(Object.keys(kinOf({ broad: 1 }, { broad: ['#42562b'] })).sort(), ['broad', 'fig']);
  const now = seasonColours('winter', 50, false, { leaf: { broad: ['#42562b'] } });
  assert.deepEqual(now.leaf.fig, [hex('#42562b')]);
  assert.ok(!now.bare.has('fig') && !now.bare.has('broad') && now.bare.has('hazel') && seasonColours('winter', 50).bare.has('lime'));
});

// Every route's world names a region and a country the tables have, the
// country its own (routes.json); every field of every entry holds what the
// code that reads it takes, and none is there that no code reads.
test('every country has as many words for its shops as there are rows for them', () => {
  for (const land in LANDS) for (const style in REGIONS) {
    const words = wordsOf(style, land);
    assert.ok(words.length === SIGNS.all && new Set(words).size === SIGNS.all && SIGNS.eat < SIGNS.all, `${style} ${land}: ${words.length}`);
  }
});

test('every route has its region and country in the tables, and every field is one the code reads, valid', () => {
  for (const r of ROUTES) {
    assert.ok(LANDS[r.land], `${r.id}: country ${r.land}`);
    const h = head(r.id);
    if (!h) continue;
    assert.ok(REGIONS[h.style], `${r.id}: region ${h.style}`);
    assert.equal(h.land, r.land, `${r.id}: the world's country`);
  }
  for (const [name, R] of Object.entries({ ...REGIONS, ...OWN, ...WILD })) {
    assert.deepEqual(Object.keys(R).sort(), Object.keys(REGION).sort(), name);
    for (const [k, ok] of Object.entries(REGION)) assert.ok(ok(R[k], R), `${name}.${k}: ${JSON.stringify(R[k])}`);
  }
  for (const [name, C] of Object.entries(LANDS)) {
    assert.deepEqual(Object.keys(C).sort(), Object.keys(LAND).sort(), name);
    for (const [k, ok] of Object.entries(LAND)) assert.ok(ok(C[k]), `${name}.${k}: ${JSON.stringify(C[k])}`);
  }
  assert.ok(country('JP').left && country('ZA').left && !country('FR').left && !country('').left, 'who keeps left');
  assert.equal(region('nowhere'), REGIONS.nl);
  // Where a country builds otherwise than the rest of its region it has its own.
  assert.ok(region('tyrol', 'SI') !== region('tyrol') && region('tyrol', 'SI').trees === region('tyrol').trees && region('tyrol', 'AT') === region('tyrol'));
});

// A house the map knows nothing of (no height, no floors, no roof) is built
// as its region builds: in Kigali mostly of one floor under a hipped roof;
// in the Netherlands of two under a gabled one. A measured height and a
// mapped roof stay. A garage, a row of them, a carport or a roof on posts
// has a flat roof, as the bake gave them before the regions chose roofs.
test('a house the map says little of takes its region\'s floors and roofs', () => {
  const houses = Array.from({ length: 400 }, (_, i) => ({ len: 10, wid: 7, ht: 6.5, roof: '', kind: '', more: {}, seed: i * 1.37 + 0.11 }));
  const share = (R, fn) => houses.filter(h => fn(form(R, h))).length / houses.length;
  const low = ({ ht }) => ht < 4.5, hipped = ({ roof }) => roof === 'hipped';
  assert.ok(share(region('rwanda'), low) > 0.7, `Kigali: one floor ${share(region('rwanda'), low)}`);
  assert.ok(share(region('rwanda'), hipped) > 0.5, `Kigali: hipped ${share(region('rwanda'), hipped)}`);
  assert.equal(share(region('nl'), low), 0, 'the Netherlands: two floors');
  assert.ok(share(region('nl'), ({ roof }) => roof === 'gabled') > 0.6);
  assert.deepEqual(form(region('rwanda'), { ...houses[0], ht: 9, roof: 'gabled', more: { h: 1 } }), { roof: 'gabled', ht: 9 });
  assert.equal(form(region('rwanda'), { ...houses[0], len: 30, wid: 20 }).roof, 'flat', 'a big roof the map does not give: flat');
  for (const kind of ['garage', 'garages', 'carport', 'roof']) assert.ok(houses.every(h => form(region('nl'), { ...h, kind }).roof === 'flat'), kind);
});

// Each country the route choice knows a part of the world of has the rules of its roads, its own or another's; a way of
// building for each kind of land there is; and its own side of the road.
test('every country has rules for its roads and a region for each kind of land', () => {
  const parts = /const IN = \{(.*?)\n\};/s.exec(readFileSync(new URL('../web/js/engine/lands.js', import.meta.url), 'utf8'))[1].match(/\b[A-Z]{2}\b/g);
  assert.ok(parts.length > 240);
  for (const land of parts) {
    assert.ok(!LANDS[land] !== !LIKE[land], `${land}: rules of its own or of another, not both`);
    assert.ok(LANDS[likeOf(land)] && BUILDS[land], land);
    assert.deepEqual({ ...country(land), left: false }, { ...LANDS[likeOf(land)], left: false }, land);
    assert.equal(country(land).left, LEFT.has(land), land);
    for (const code of ['', ...CODES]) for (const top of [100, 2000]) {
      const [built, of] = styleOf(land, top, code).split('/');
      for (const name of of === undefined ? [built] : [built, of]) assert.ok(REGIONS[name] || OWN[name] || WILD[name], `${land} ${code}: ${built}/${of}`);
    }
  }
  for (const land of [...Object.keys(LANDS), ...Object.keys(LIKE), ...LEFT]) assert.ok(parts.includes(land), land);
  for (const code of CODES) assert.ok(region(styleOf('QQ', 100, code)) !== REGIONS.nl || code === 'PA4', code);
  for (const land of ['', 'QQ']) assert.ok(likeOf(land) === 'NL' && country(land).mid === LANDS.NL.mid && styleOf(land, 100) === 'nl', land);
});

// Places all over the earth, most of them far from a route of ours, have the land and the houses one finds there; and where
// we do have a route by, the same region as that has by hand.
test('a place has the land that grows there and the houses of its country', () => {
  const at = { 'Oxford GB 51.75 -1.26': 'england/england', 'Fort William GB 56.8 -5.1': 'highland', 'Moscow RU 55.75 37.6': 'coast LT/taiga', 'Irkutsk RU 52.3 104.3': 'coast LT/taiga',
    'Astana KZ 51.2 71.4': 'coast LT/steppe', 'Athens GR 38 23.7': 'mallorca ME', 'Marrakech MA 31.6 -8': 'desert/med', 'Cairo EG 30 31.2': 'desert', 'Delhi IN 28.6 77.2': 'andes MX/monsoon',
    'Bangalore IN 13 77.6': 'andes MX/monsoon', 'Bangkok TH 13.7 100.5': 'rio/subtropic', 'Lhasa CN 29.6 91.1': 'subtropic CN/plateau', 'Sydney AU -33.9 151.2': 'dry/gumwood',
    'Alice Springs AU -23.7 133.9': 'dry/outback', 'Boulder US 40 -105.3': 'homestead/rockies', 'Phoenix US 33.4 -112': 'california/sagebrush', 'San Francisco US 37.8 -122.4': 'california',
    'New York US 40.7 -74': 'homestead', 'Anchorage US 61.2 -149.9': 'homestead/taiga', 'Buenos Aires AR -34.6 -58.4': 'rio/steppe', 'Brasilia BR -15.8 -47.9': 'rio/monsoon',
    'Nuuk GL 64.2 -51.7': 'highland NO/tundra', 'Lagos NG 7.5 3.4': 'savanna/monsoon', 'Utrecht NL 52.1 5.1': 'nl', 'Nice FR 43.7 7.3': 'med', 'Oviedo ES 43.3 -5.9': 'asturias',
    'Kigali RW -1.95 30.1': 'rwanda', 'Adelaide AU -35.2 138.5': 'dry', 'Rotorua NZ -38.2 176.3': 'subtropic NZ', 'Dubai AE 25.2 55.3': 'desert', 'Papeete PF -17.6 -149.5': 'rio PF' };
  for (const [place, style] of Object.entries(at)) {
    const [land, lat, lon] = place.split(' ').slice(-3);
    assert.equal(styleOf(land, 300, biomeAt(+lat, +lon)), style, place);
  }
  assert.equal(styleOf('CH', 2300, biomeAt(46.6, 8.4)), 'tyrol');
  assert.ok(biomeAt(30, -45) === '' && biomeAt(52, 5.1 + 360) === 'PA4' && biomeAt(90, 0) === '' && biomeAt(-90, 180) === '', 'the open sea, round the date line, the poles');
});

// A region on another's land is built as the first and grows as the second, in the heart of its towns too, and is a whole one;
// its belts of trees go down towards the pole. What is written by hand stays as it is, wherever it lies.
test('a region on another land has its houses and that land', () => {
  const R = region('england/tyrol', 'GB', 47), up = region('england/tyrol', 'GB', 35), north = region('england/tyrol', 'GB', 60);
  assert.ok(R.walls === WILD.england.walls && R.trees === REGIONS.tyrol.trees && R.inner.trees === R.trees && R.inner.floors === WILD.england.inner.floors);
  assert.ok(R === region('england/tyrol', 'GB', 47), 'made once');
  for (const [k, ok] of Object.entries(REGION)) for (const x of [R, up, north]) assert.ok(ok(x[k], x), k);
  const top = x => x.trees.high.at(-1)[0];
  assert.ok(top(up) > top(R) + 500 && top(north) < top(R) - 500, `${top(up)} ${top(R)} ${top(north)}`);
  assert.equal(region('tyrol', 'AT', 35), REGIONS.tyrol);
  const read = id => JSON.parse(readFileSync(new URL(`../routes/${id}.json`, import.meta.url), 'utf8'));
  for (const { id, land } of ROUTES) { const { style } = read(id).world; assert.equal(region(style, land, 10), named(style, land), id); }
  assert.equal(region('andes CO/monsoon', 'EC').inner.floors, OWN['andes CO'].inner.floors, "another country's own, by its name");
});

// A cycle path of paving stones is of small red pavers, also in a region whose roads are of large setts (on De Panne's lap it had red setts).
test('a paved cycle path is of clinkers, whatever the setts of the roads there are', () => {
  const S = named('flemish', 'BE', 51), of = k => lookOf([k, 'paving_stones'], S);
  assert.equal(S.paving, 'setts');
  assert.deepEqual([of('cycleway').mat, of('cycleway').colour, of('secondary').mat], ['clinkers', S.path, 'setts']);
});
