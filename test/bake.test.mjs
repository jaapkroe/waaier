import test from 'node:test';
import assert from 'node:assert/strict';
import { gunzipSync } from 'node:zlib';
import { png } from '../web/js/engine/png.js';
import { fill } from '../web/js/engine/geom.js';
import { bake, blunt, defaults, dig, house, level, SIDE, stretches, surfacesOf, withParts, worldBox } from '../web/js/engine/bake.js';
import { piecesOf } from '../routes/bake.mjs';
import * as S from '../web/js/engine/scenery.js';
import { rgb, terrarium } from './png.mjs';

test('a PNG decodes to its pixels, through each of the five filters', async () => {
  const pixel = (x, y) => terrarium(-30 + x * 97.25 + y * 1301.5);
  const im = await png(rgb(7, 5, pixel, [0, 1, 2, 3, 4]));
  assert.deepEqual([im.width, im.height, im.channels], [7, 5, 3]);
  for (let y = 0; y < 5; y++) for (let x = 0; x < 7; x++) assert.deepEqual([...im.data.subarray((y * 7 + x) * 3, (y * 7 + x) * 3 + 3)], pixel(x, y), `(${x}, ${y})`);
  await assert.rejects(png(new Uint8Array(20)), /not a PNG/);
});

// Each mask as Pillow 13's ImageDraw.polygon fills it, made with it: the
// corners cut to whole pixels, and its own rules at corners and edges.
test('a polygon is filled pixel for pixel as Pillow fills it', () => {
  const cases = [
    [6, 7, [-2.001, 1, 0.5, 1.75, -2.5, 0.75, 0.999, -0.25, -1, 5.75, -1.001, 10.75], [], '100000 100000 100000 000000 000000 000000 000000'],
    [9, 7, [2.957, 5.163, 9.913, 2.398, 4.656, 7.646, 6.074, 6.466, 2.957, 5.163], [], '000000000 000000000 000000000 000000011 000011110 001111100 000001100'],
    [8, 6, [0.5, 0.5, 7.5, 0.5, 7.5, 5.5, 0.5, 5.5], [[2.5, 1.5, 5.5, 1.5, 5.5, 4.5, 2.5, 4.5]], '11111111 11000011 11000011 11000011 11000011 11111111'],
    [10, 8, [1.2, 0.3, 8.7, 2.1, 6.4, 7.9, 0.4, 5.5, 3.3, 3.3], [],
      '0100000000 0011100000 0011111110 0001111110 0011111100 1111111100 0001111000 0000001000'],
  ];
  for (const [w, h, ring, holes, want] of cases) {
    const m = new Uint8Array(w * h);
    fill(m, w, h, ring, 1);
    for (const hole of holes) fill(m, w, h, hole, 0);
    assert.equal(Array.from({ length: h }, (_, j) => m.subarray(j * w, (j + 1) * w).join('')).join(' '), want);
  }
});

// A railway of some km with a bridge somewhere along it is on the ground but
// for that bridge, which the app draws over what it crosses: the
// mine railway of Arenberg is a deck only over the cobbles, not for 1.4 km.
test('a road or railway is a bridge only where Overture says, and all in a tunnel not at all', () => {
  const B = (...between) => ({ values: ['is_bridge'], between }), T = (...between) => ({ values: ['is_tunnel'], between });
  assert.deepEqual(stretches(), [[0, 1, false]]);
  assert.deepEqual(stretches(null), [[0, 1, false]], 'a railway Overture gives no flags');
  assert.deepEqual(stretches([B(0.4, 0.42)]), [[0, 0.4, false], [0.4, 0.42, true], [0.42, 1, false]]);
  assert.deepEqual(stretches([{ values: ['is_bridge'] }]), [[0, 1, true]]);
  assert.deepEqual(stretches([{ values: ['is_tunnel'] }]), []);
  assert.deepEqual(stretches([B(0.2, 0.3), T(0.7, 0.8)]), [[0, 0.2, false], [0.2, 0.3, true], [0.3, 1, false]], 'an underpass along it stays');
  assert.deepEqual(stretches([B(0.2, 0.3), T(0.3, 1)]), [[0, 0.2, false], [0.2, 0.3, true]], 'a tunnel from a bridge on');
  assert.deepEqual(stretches([B(0.1, 0.3), B(0.25, 0.5)]), [[0, 0.1, false], [0.1, 0.5, true], [0.5, 1, false]], 'overlapping, one bridge');
});

// What a road is of is told by stretch: Siena's white roads begin as asphalt, and were drawn as that to their end.
test('a road is cut where its surface changes, and a bit of a few metres goes with the one before it', () => {
  const G = { value: 'gravel', between: [0.2, 0.6] }, P = { value: 'paved', between: [0, 0.2] };
  assert.deepEqual(surfacesOf(null, 0, 1), [[0, 1, null]]);
  assert.deepEqual(surfacesOf([{ value: 'gravel' }], 0.1, 0.9), [[0.1, 0.9, 'gravel']], 'one for all of it');
  assert.deepEqual(surfacesOf([P, G], 0, 1), [[0, 0.2, 'paved'], [0.2, 0.6, 'gravel'], [0.6, 1, null]]);
  assert.deepEqual(surfacesOf([P, G], 0.3, 0.5), [[0.3, 0.5, 'gravel']], 'a bridge in the gravel');
  assert.deepEqual(surfacesOf([P, { value: 'paved', between: [0.2, 1] }], 0, 1), [[0, 1, 'paved']], 'told in two, one road');
  assert.deepEqual(surfacesOf([P, { value: 'dirt', between: [0.2, 0.21] }, { value: 'gravel', between: [0.21, 1] }], 0, 1, 0.05), [[0, 0.21, 'paved'], [0.21, 1, 'gravel']]);
});

// The whole bake on a map with nothing on it and ground 12.5 m high: a
// world as scenery.js reads it, its grids as large as the route and its
// margin take, its region from its country and height.
test('a route on an empty map bakes to a world of flat grass', async () => {
  const route = { lat: Array.from({ length: 60 }, (_, i) => 51.9 + i * 9e-5), lon: Array.from({ length: 60 }, () => 5.8) };
  const empty = { schema: [{ 4: 'schema', 5: 0 }], files: [], groups: [] }, flat = rgb(256, 256, () => terrarium(12.5), [0]);
  const steps = [];
  const sources = { plan: async () => empty, bytes: async () => assert.fail('no bytes to fetch'), dem: async () => flat };
  const packed = await bake(route, { margin: 100, zoom: 15, far: false, land: 'NL' }, sources, p => steps.push(p.stage));
  const b = gunzipSync(Buffer.from(packed)), w = S.decode(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
  assert.deepEqual([w.land, w.style, w.fog, w.signs, w.far], ['NL', 'nl', 3500, '', null]);
  assert.deepEqual([w.cls.w, w.cls.h, w.near.w, w.near.h], [40, 159, 20, 79], 'the route, 590 m, and 100 m round it, in cells of 5 and 10 m');
  assert.ok(w.cls.data.every(c => c === 0), 'grass');
  assert.ok(w.near.data.every(h => Math.abs(h - 12.5) < 0.051), 'the ground at 12.5 m');
  assert.equal(w.own.length, 60, 'a road for each point');
  assert.deepEqual([w.houses, w.roads, w.towns], [[], [], []]);
  assert.deepEqual(steps.slice(0, 2), ['land', 'land_cover']);
  assert.deepEqual(steps.slice(-2), ['heights', 'pack']);
});

// In the lagoon of Bora Bora the tiles have hills of 100 m, and off Applecross
// a slope of 60 m: the sea is flat. Land below it is only behind the dikes.
test('the sea lies at 0 m, whatever the tiles have there', () => {
  const at = below => { const h = [102, -4, -3, 7]; level(h, k => k < 2, below); return h; };
  assert.deepEqual(at(false), [0, 0, 0, 7]);
  assert.deepEqual(at(true), [0, 0, -3, 7]);
});

// Samples 200 m apart: of a needle of 1300 m, two samples thick, nothing is
// left over the land round it, a pit is filled, and a steep ridge stays.
test('a needle in the height map is no mountain', () => {
  const w = 9, h = Array.from({ length: 81 }, () => 2000), at = (i, j) => j * w + i;
  h[at(2, 2)] = 3300; h[at(3, 2)] = 2900; h[at(6, 2)] = 900;
  for (let i = 1; i < 8; i++) h[at(i, 6)] = 2190;
  blunt(h, w, 200);
  assert.deepEqual([h[at(2, 2)], h[at(3, 2)], h[at(6, 2)], h[at(4, 6)]], [2000, 2000, 2000, 2190]);
});

// The tiles have Amsterdam's canals as high as its streets: they are lowered to
// a quay's height under them; not a river that lies lower already, nor a lake
// among fields, and a harbour no lower than the sea it opens to.
test('a canal in a town lies a quay under its streets', () => {
  const TOWN = 7, WATER = 8, SEA = 9, w = 40, h = 40, across = (street, water, { land = TOWN, sea = false, floor = 0 } = {}) => {
    const wet = k => k % w > 17 && k % w < 22, kind = Uint8Array.from({ length: w * h }, (_, k) => (!wet(k) ? land : sea && k < 6 * w ? SEA : WATER));
    const z = Float64Array.from(kind, k => (k === SEA ? 0 : k === WATER ? water : street));
    dig(z, w, h, floor, kind);
    return [z[20 * w + 19], z[20 * w + 10]].map(v => +v.toFixed(2));
  };
  assert.deepEqual(across(6, 6), [4.6, 6]);
  assert.deepEqual(across(6, 5.6), [4.6, 6]);
  assert.deepEqual(across(6, 3), [3, 6]);
  assert.deepEqual(across(6, 6, { land: 2 }), [6, 6]);
  assert.deepEqual(across(1, 1, { sea: true }), [0, 1]);
  assert.deepEqual(across(1, 1), [0, 1], 'nor under the sea');
  assert.deepEqual(across(-2, -2, { floor: -Infinity }), [-3.4, -2], 'but behind the dikes');
  assert.deepEqual(across(2, 9), [9, 2], 'nor a pit over a town that lies lower');
});

// The pieces of a long route each have their own box, but on lattices of
// the route's frame: the near ground's edges on the 160 m of the app's tiles,
// the far ground's samples every 200 m, the far view's every 500 m. Where
// two pieces' grids overlap, their samples, tiles and far ground lie at the
// same places.
test('the pieces of a route share the lattices of their grids', async () => {
  const lat = Array.from({ length: 120 }, (_, i) => 51.9 + i * 9e-5), lon = lat.map((_, i) => 5.8 + i * 4e-5);
  const empty = { schema: [{ 4: 'schema', 5: 0 }], files: [], groups: [] }, flat = rgb(256, 256, () => terrarium(12.5), [0]);
  const sources = { plan: async () => empty, bytes: async () => assert.fail('no bytes to fetch'), dem: async () => flat };
  const piece = async (a, b) => {
    const options = { margin: 100, zoom: 15, far: true, land: 'NL', origin: [lat[0], lon[0]], piece: { from: a * 10, to: b * 10, at: a } };
    const z = gunzipSync(Buffer.from(await bake({ lat: lat.slice(a, b), lon: lon.slice(a, b) }, options, sources)));
    return S.decode(z.buffer.slice(z.byteOffset, z.byteOffset + z.length));
  };
  const [p, q] = await Promise.all([piece(0, 61), piece(60, 120)]);
  const on = (v, m) => ((v % m) + m) % m === 0;
  for (const w of [p, q]) {
    assert.ok(on(w.near.x0, 160) && on(w.near.y1, 160), `the near ground from ${w.near.x0}, ${w.near.y1}`);
    assert.equal(w.far.cell, 200);
    assert.ok(on(w.far.x(0), 200) && on(w.far.y(0), 200), `the far ground's first sample at ${w.far.x(0)}, ${w.far.y(0)}`);
    assert.equal(w.view.cell, 500);
    assert.ok(on(w.view.x(0), 500) && on(w.view.y(0), 500), `the far view's first sample at ${w.view.x(0)}, ${w.view.y(0)}`);
    assert.equal(w.piece.margin, 100, 'its margin in its header');
  }
  assert.notEqual(p.near.y1, q.near.y1, 'each its own box');
});

// A route whose world fits in one (20 km a side) is baked whole, however
// long it is: so a road ridden again, a lap after a lap, is in the same
// world, as all round it (docs/server.md, "Worlds of one's own"). Only a
// route spread too far for one world is baked in pieces of some 5 km.
test('a route is baked whole where its world fits in one, else in pieces', () => {
  const route = pts => ({ lat: pts.map(p => p[0]), lon: pts.map(p => p[1]), ele: pts.map(() => 10) });
  const of = r => piecesOf(r, { ...defaults(r), origin: [r.lat[0], r.lon[0]] });
  // Fifteen laps of a square of 2.5 km a side, a point every 10 m: 150 km.
  const d = 2500 / 111195.08, lap = [];
  for (let i = 0; i < 1000; i++) {
    const s = Math.floor(i / 250), t = (i % 250) / 250, [x, y] = [[t, 0], [1, t], [1 - t, 1], [0, 1 - t]][s];
    lap.push([52 + y * d, 5 + (x * d) / Math.cos((52 * Math.PI) / 180)]);
  }
  const laps = route(Array.from({ length: 15 }, () => lap).flat()), whole = of(laps);
  assert.equal(whole.length, 1, 'one world');
  assert.deepEqual([whole[0].from, whole[0].at, whole[0].route.lat.length], [0, 0, 15000]);
  assert.ok(Math.abs(whole[0].to - 150000) < 100, `to ${whole[0].to}`);
  // 60 km to the north-east, a box of some 44 × 44 km; and 60 km to the
  // east, of 62 × 2 km, no more cells than 20 × 20 km but longer: in pieces of 5 km.
  for (const [dlat, dlon] of [[0.00636, 0.01033], [0, 0.01461]]) {
    const far = route(Array.from({ length: 6001 }, (_, i) => [52 + (i * dlat) / 100, 5 + (i * dlon) / 100]));
    const { W, H } = worldBox(far, { ...defaults(far), origin: [far.lat[0], far.lon[0]] });
    assert.ok(W > SIDE || H > SIDE, `${W} × ${H} cells`);
    const pieces = of(far);
    assert.equal(pieces.length, 12);
    assert.ok(pieces.every(p => Math.abs(p.to - p.from - 5000) < 50), pieces.map(p => p.to - p.from).join());
  }
});

// A rectangle as Overture's polygons come decoded, and a building of the map.
const box = (x0, y0, x1, y1) => ({ type: 'Polygon', polys: [[Float64Array.of(x0, y0, x1, y0, x1, y1, x0, y1, x0, y0)]] });
const building = (g, more) => ({ g, class: null, height: null, num_floors: null, roof_shape: null, ...more });

test('a building drawn as its parts is no house: the parts are', () => {
  // The Golden Gate's tower: a building 0.01 m high, its parts up to 227 m.
  const tower = building(box(0, 0, 10, 30), { id: 't', height: 0.01 });
  const parts = [{ building_id: 't', g: box(0, 0, 10, 12), height: 227, min_height: 0 },
    { building_id: 't', g: box(0, 12, 10, 30), height: 13, min_height: 0, facade_color: '#BF4E3B' }];
  const [left, out] = withParts([tower], parts);
  assert.deepEqual(left, []);
  assert.deepEqual(out.map(p => [p[1], p[2], p[5]]), [[227, 0, ''], [13, 0, '#BF4E3B']]);
});

test('a church whose tower alone is a part keeps its nave', () => {
  // The Stevenskerk: the church with its tower as a part (5 % of it), and
  // the tower once more as a building of its own, which is left out.
  const church = building(box(0, 0, 100, 30), { id: 'c', class: 'church' }), tower = building(box(-12, 10, 0, 21), { id: 't2', height: 71 });
  const [left, out] = withParts([church, tower], [{ building_id: 'c', g: box(-12, 10, 0, 21), height: 71 }]);
  assert.deepEqual([left.map(b => b.id), out.length], [['c'], 1]);
});

test('a part without height takes its building\'s; parts of which none has one tell no more than their building', () => {
  const a = building(box(0, 0, 20, 20), { id: 'a', num_floors: 4 }), b = building(box(50, 0, 70, 20), { id: 'b' });
  const parts = [{ building_id: 'a', g: box(0, 0, 20, 10), height: 30 }, { building_id: 'a', g: box(0, 10, 20, 20) }, { building_id: 'b', g: box(50, 0, 70, 20) }];
  const [left, out] = withParts([a, b], parts);
  assert.deepEqual([left.map(b => b.id), out.map(p => p[1])], [['b'], [30, 13.5]]);
});

test('an unknown roof is left to the app, and only a mapped height is marked measured', () => {
  // No roof on the map: '' (the place's roofs), not a gable guessed from the size.
  const small = house(building(box(10, 0, 20, 10)), box(10, 0, 20, 10).polys[0]);
  const big = house(building(box(10, 0, 40, 20), { height: 9, roof_shape: 'hipped' }), box(10, 0, 40, 20).polys[0]);
  assert.deepEqual([small[5], small[6], small[8]], [6.5, '', {}]);
  assert.deepEqual([big[5], big[6], big[8]], [9, 'hipped', { h: 1 }]);
});

