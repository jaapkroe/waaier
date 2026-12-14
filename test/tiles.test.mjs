import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TILE, ZOOMS, cover, fit, pixel, place } from '../web/js/engine/tiles.js';
import { spot, unpack } from '../web/js/engine/route.js';

const routes = JSON.parse(readFileSync(new URL('../web/routes.json', import.meta.url)));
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
  for (const id of ['posbank', 'alpe', 'nijmegen', 'zeeland']) {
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
  assert.ok(fit(road('alpe'), 1100, 300).z > fit(road('alpe'), 288, 220).z);
  // A few metres: as close as the map goes. Half a continent: as far.
  assert.equal(fit([[52, 5], [52.0001, 5.0001]], 300, 200).z, ZOOMS[1]);
  assert.equal(fit([[36, -9], [70, 30]], 300, 200).z, ZOOMS[0]);
});

test('tiles: they cover the box, each once, round the world but not past the poles', () => {
  const v = fit(road('nijmegen'), 358, 220);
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
