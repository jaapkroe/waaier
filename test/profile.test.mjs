import test from 'node:test';
import assert from 'node:assert/strict';
import { BRIDGE, TUNNEL, heightsAlong, onRoads, straighten } from '../web/js/engine/profile.js';
import { rgb, terrarium } from './png.mjs';

const M = 111195.08;
// A route north from (52, 5), a point every 10 m.
const north = n => ({ lat: Array.from({ length: n }, (_, i) => 52 + (i * 10) / M), lon: Array(n).fill(5) });

// The height map's heights are bilinear between the pixels' centres, as a
// bake reads them (and the server did, in Go): of tiles made up so that the
// height rises evenly with the pixel, also across the tiles' edges (the
// third point lies on one), to 0.1 m. Each tile is asked for once.
test('the heights along a route are the height map’s, bilinear between the pixels’ centres', async () => {
  const height = (px, py) => 0.5 * (px - 2165760) + 0.25 * (py - 1385000) + 100;
  const asked = [];
  const dem = async (z, x, y) => {
    asked.push(`${z}/${x}/${y}`);
    return rgb(256, 256, (i, j) => terrarium(height(x * 256 + i, y * 256 + j)), [0, 1]);
  };
  const route = { lat: [52, 52.0001, 52.0002], lon: [5.9, 5.90002, (8461 * 360) / 16384 - 180] };
  const ele = await heightsAlong(route, dem);
  route.lat.forEach((lat, i) => {
    const side = 256 * 2 ** 14, l = (lat * Math.PI) / 180;
    const want = height(((route.lon[i] + 180) / 360) * side - 0.5, ((1 - Math.asinh(Math.tan(l)) / Math.PI) / 2) * side - 0.5);
    assert.ok(Math.abs(ele[i] - want) <= 0.05 + 1e-9, `point ${i}: ${ele[i]} m, want ${want.toFixed(2)}`);
    assert.equal(Math.round(ele[i] * 10), ele[i] * 10);
  });
  assert.equal(new Set(asked).size, asked.length);
  assert.ok(asked.length >= 2, 'the third point takes the tile beside');
});

// A point is on a bridge or in a tunnel where a road flagged so runs within
// 10 m of it the same way: over its flagged stretch only (between), not a
// road farther off, not one crossing over or under, not another flag.
test('the route rides the bridges and tunnels of the roads that run along it', () => {
  const roads = onRoads(north(101));
  const flag = (v, between = null) => [{ values: [v], between }];
  roads.add([Float64Array.of(5, 300, 5, 500)], flag('is_bridge'));
  roads.add([Float64Array.of(15, 600, 15, 700)], flag('is_bridge'));
  roads.add([Float64Array.of(-100, 750, 100, 750)], flag('is_bridge'));
  roads.add([Float64Array.of(3, 800, 3, 1000)], flag('is_tunnel', [0.5, 1]));
  roads.add([Float64Array.of(0, 0, 0, 200)], flag('is_link'));
  const want = Array.from({ length: 101 }, (_, i) => (i >= 30 && i <= 50 ? BRIDGE : i >= 90 ? TUNNEL : 0));
  assert.deepEqual([...roads.marks], want);
});

// routes/route.py's rule: over a bridge the heights go straight from the
// point before it to the point after it, with a rise of 0.8 % of its length
// in the middle, 6 m at most; through a tunnel straight; elsewhere as they were.
test('the heights go straight over a bridge, with a gentle rise, and through a tunnel', () => {
  const r = north(101), ele = r.lat.map((_, i) => 10 + i / 10), marks = new Uint8Array(101);
  for (let i = 30; i <= 50; i++) [ele[i], marks[i]] = [-5, BRIDGE]; // the water under the deck, 210 m
  for (let i = 70; i <= 80; i++) [ele[i], marks[i]] = [60, TUNNEL]; // the hill over the tube
  const out = straighten(r, ele, marks);
  // From point 29 (12.9 m) to 51 (15.1 m), 220 m: 1.76 m higher in the middle.
  assert.equal(out[40], 15.8);
  assert.equal(out[35], Math.round((12.9 + 2.2 * (60 / 220) + 1.76 * Math.sin((Math.PI * 60) / 220)) * 10) / 10);
  // From 69 (16.9 m) to 81 (18.1 m), straight.
  assert.equal(out[75], 17.5);
  for (const i of [0, 29, 51, 60, 69, 81, 100]) assert.equal(out[i], ele[i], `point ${i}`);
  // Over 2 km the rise is 6 m.
  const long = north(201), flat = Array(201).fill(-30), all = new Uint8Array(201).fill(BRIDGE, 1, 200);
  [flat[0], flat[200]] = [20, 40];
  assert.equal(straighten(long, flat, all)[100], 36);
});
