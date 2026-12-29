import test from 'node:test';
import assert from 'node:assert/strict';
import { TILE, ZOOMS, centred, cover, fill, fit, pixel, place, placeAt, sketch, zoomAt } from '../web/js/engine/tiles.js';
import { spot, unpack } from '../web/js/engine/route.js';
import { ROADS } from './roads.mjs';

const routes = ROADS;
// A road as a ride's samples have it: [lat, lon] every 50 m.
const road = id => {
  const r = unpack(routes.find(x => x.id === id));
  return Array.from({ length: Math.floor(r.total / 50) }, (_, i) => { const s = spot(r, i * 50); return [s.lat, s.lon]; });
};
// The usual slippy map tile of a point (wiki.openstreetmap.org/wiki/Slippy_map_tilenames).
const slippy = ([lat, lon], z) => {
  const r = (lat * Math.PI) / 180;
  return [Math.floor(((lon + 180) / 360) * 2 ** z), Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z)];
};

test('tiles: a point lands in the tile the map hosts give it', () => {
  assert.deepEqual(pixel([0, 0], 0), [128, 128]);
  assert.deepEqual(pixel([0, 180], 1), [512, 256]);
  for (const p of [[51.8426, 5.8546], [45.0921, 6.0703], [-33.86, 151.21], [64.1, -21.9], [0.0001, -179.99]]) {
    for (const z of [3, 10, 17]) {
      const [x, y] = pixel(p, z);
      assert.deepEqual([Math.floor(x / TILE), Math.floor(y / TILE)], slippy(p, z), `${p} at ${z}`);
    }
  }
});

test('tiles: the whole road in the box, at the highest zoom it fits', () => {
  const pad = [20, 20, 40, 20];
  for (const id of ['veluwezoom', 'bedoin', 'groesbeek', 'oosterschelde']) {
    const pts = road(id);
    for (const [w, h] of [[288, 220], [358, 220], [600, 220], [1100, 300]]) {
      const v = fit(pts, w, h, pad);
      assert.ok(v.z >= ZOOMS[0] && v.z <= ZOOMS[1]);
      const at = pts.map(p => place(v, p));
      const [xs, ys] = [at.map(p => p[0]), at.map(p => p[1])];
      assert.ok(Math.min(...xs) >= pad[3] - 1 && Math.max(...xs) <= w - pad[1] + 1, `${id} ${w}: across ${Math.min(...xs)} to ${Math.max(...xs)}`);
      assert.ok(Math.min(...ys) >= pad[0] - 1 && Math.max(...ys) <= h - pad[2] + 1, `${id} ${w}: down ${Math.min(...ys)} to ${Math.max(...ys)}`);
      // One zoom closer would not fit.
      const one = pts.map(p => pixel(p, v.z + 1));
      const span = k => Math.max(...one.map(p => p[k])) - Math.min(...one.map(p => p[k]));
      assert.ok(v.z === ZOOMS[1] || span(0) > w - pad[1] - pad[3] || span(1) > h - pad[0] - pad[2], `${id} ${w}: ${v.z} is not the highest`);
      assert.ok(Number.isInteger(v.left) && Number.isInteger(v.top), 'whole pixels, sharp tiles');
    }
  }
  // Wider shows more of it, as a phone held sideways.
  assert.ok(fit(road('bedoin'), 1100, 300).z > fit(road('bedoin'), 288, 220).z);
  // A few metres: as close as the map goes. Half a continent: as far.
  assert.equal(fit([[52, 5], [52.0001, 5.0001]], 300, 200).z, ZOOMS[1]);
  assert.equal(fit([[36, -9], [70, 30]], 300, 200).z, ZOOMS[0]);
});

test('tiles: they cover the box, each once, round the world but not past the poles', () => {
  const v = fit(road('groesbeek'), 358, 220);
  const tiles = cover(v);
  const n = 2 ** v.z;
  assert.equal(new Set(tiles.map(t => `${t.x}/${t.y}`)).size, tiles.length);
  for (const t of tiles) assert.ok(t.x >= 0 && t.x < n && t.y >= 0 && t.y < n && t.z === v.z);
  // Every pixel of the box under a tile.
  for (let x = 0; x < v.w; x += 7) {
    for (let y = 0; y < v.h; y += 7) assert.ok(tiles.some(t => x >= t.left && x < t.left + TILE && y >= t.top && y < t.top + TILE), `${x},${y}`);
  }
  // And no tile wholly outside it.
  for (const t of tiles) assert.ok(t.left < v.w && t.left + TILE > 0 && t.top < v.h && t.top + TILE > 0);
  assert.ok(tiles.length <= 6, `${tiles.length} tiles for a phone`);
  // Over the date line: the tiles of both sides; at the top of the world, none past it.
  const east = cover({ z: 3, w: 300, h: 200, left: 8 * TILE - 100, top: -50 });
  assert.deepEqual([...new Set(east.map(t => t.x))], [7, 0]);
  assert.deepEqual([...new Set(east.map(t => t.y))], [0]);
  assert.deepEqual(east.filter(t => t.x === 0).map(t => t.left), [100]);
});

// The map in the corner of a ride: the whole route as large as it goes,
// and the tiles under it without a gap between them.
test('tiles: the whole road with a tenth of the box free round it, on tiles made smaller', () => {
  for (const id of ['veluwezoom', 'bedoin', 'groesbeek', 'oosterschelde']) {
    for (const [w, h] of [[180, 166], [115, 87]]) {
      const v = fill(road(id), w, h, 0.1), at = road(id).map(p => place(v, p));
      const [xs, ys] = [at.map(p => p[0]), at.map(p => p[1])];
      const free = [Math.min(...xs) / w, 1 - Math.max(...xs) / w, Math.min(...ys) / h, 1 - Math.max(...ys) / h];
      assert.ok(free.every(f => f > 0.09), `${id} ${w}: ${free} free`);
      assert.ok(Math.min(...free) < 0.11, `${id} ${w}: no larger than it could be: ${free} free`);
      const tiles = cover(v);
      for (const t of tiles) {
        assert.ok(t.z === Math.ceil(v.z) && t.w > TILE / 2 - 1 && t.w <= TILE && t.h > TILE / 2 - 1 && t.h <= TILE, `${id}: ${JSON.stringify(t)}`);
        assert.ok([t.left, t.top, t.w, t.h].every(Number.isInteger), 'whole pixels');
      }
      for (let x = 0; x < w; x++) {
        for (let y = 0; y < h; y += 3) assert.equal(tiles.filter(t => x >= t.left && x < t.left + t.w && y >= t.top && y < t.top + t.h).length, 1, `${id}: ${x},${y} under one tile`);
      }
    }
  }
  assert.equal(fill([[52, 5], [52.0001, 5.0001]], 180, 180, 0.1).z, ZOOMS[1], 'a few metres: as close as the map goes');
});

test('tiles: zoomed in and out, the point under the finger stays put, within the zooms served', () => {
  const v = fit(road('groesbeek'), 358, 220);
  const p = road('groesbeek')[10];
  const under = place(v, p);
  for (const dz of [1, 2, -1]) {
    const z = zoomAt(v, dz, under);
    assert.equal(z.z, v.z + dz);
    const now = place(z, p);
    assert.ok(Math.abs(now[0] - under[0]) <= 1 && Math.abs(now[1] - under[1]) <= 1, `at ${dz}: ${now} for ${under}`);
    assert.ok(Number.isInteger(z.left) && Number.isInteger(z.top), 'whole pixels, sharp tiles');
  }
  // Round the middle of the box when no point is given; in and out again is where it was.
  assert.deepEqual(zoomAt(zoomAt(v, 1), -1), v);
  assert.equal(zoomAt({ ...v, z: ZOOMS[1] }, 1).z, ZOOMS[1]);
  assert.equal(zoomAt({ ...v, z: ZOOMS[0] }, -2).z, ZOOMS[0]);
});

// A tap on the map: the place under it, also where the map goes round the world.
test('tiles: which place lies under a tap, and a place in the middle of the box', () => {
  for (const p of [[52.0123, 5.9], [-45.03, 168.66], [79.9, -179.9]]) for (const z of [3, 13, 17]) {
    const v = centred(p, z, 390, 300), deg = 360 / (TILE * 2 ** z), spot = [101, 77];
    const mid = place(v, p), q = placeAt(v, spot), n = TILE * 2 ** z, [x, y] = place(v, q);
    assert.ok(Math.abs(mid[0] - 195) <= 0.51 && Math.abs(mid[1] - 150) <= 0.51, `${mid}`);
    placeAt(v, mid).forEach((c, k) => assert.ok(Math.abs(c - p[k]) < deg / 100, `${c} for ${p[k]}`));
    assert.ok(Math.abs(q[1]) <= 180 && Math.abs(((x - spot[0]) % n + 1.5 * n) % n - n / 2) < 0.01 && Math.abs(y - spot[1]) < 0.01, `${z}: ${x}, ${y}`);
  }
});

test('tiles: a road as a small drawing, north up, in 0 to 99, with the points where it turns', () => {
  for (const id of ['bedoin', 'oosterschelde', 'groesbeek']) {
    const pts = road(id);
    const s = sketch(pts);
    const [xs, ys] = [s.filter((_, i) => i % 2 === 0), s.filter((_, i) => i % 2)];
    assert.ok(s.every(Number.isInteger) && Math.min(...s) >= 0 && Math.max(...s) <= 99, id);
    assert.ok(Math.max(...xs) - Math.min(...xs) === 99 || Math.max(...ys) - Math.min(...ys) === 99, `${id}: the longer side across it all`);
    assert.ok(s.length / 2 < pts.length / 4 && s.length >= 8, `${id}: ${s.length / 2} of ${pts.length} points`);
    // Its start and end where the road's are; north up.
    const at = pts.map(p => pixel(p, 0));
    const [x0, x1] = [Math.min(...at.map(p => p[0])), Math.max(...at.map(p => p[0]))];
    const [y0, y1] = [Math.min(...at.map(p => p[1])), Math.max(...at.map(p => p[1]))];
    const k = 99 / Math.max(x1 - x0, y1 - y0);
    assert.ok(Math.abs(s[0] - ((at[0][0] - (x0 + x1) / 2) * k + 49.5)) <= 0.5 && Math.abs(s[1] - ((at[0][1] - (y0 + y1) / 2) * k + 49.5)) <= 0.5);
  }
  // A straight road is two points.
  assert.deepEqual(sketch([[52, 5], [52.001, 5], [52.002, 5]]), [50, 99, 50, 0]);
});
