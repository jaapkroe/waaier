import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import { copies, cover } from '../web/js/engine/cover.js';
import * as S from '../web/js/engine/scenery.js';
import { FARM, FOREST, MEADOW, SEA, TOWN, WATER } from '../web/js/engine/world/land.js';
import { world } from './small-world.mjs';

// What covers the land far off (cover.js), read out of a file as WorldCover's, made here: 3 by 3 degrees with a copy of 24 pixels to a
// side and one of 12, in tiles of 8, the class of a pixel by its place. A tile that is all of nothing has no bytes.
const TILE = 8, SIZES = [24, 12], kind = (size, i, j) => (j >= size - 4 && size === 12 ? 0 : i * 24 < size * 12 ? 10 : 30) + (size === 24 ? 1 : 0);
function file() {
  const b = Buffer.alloc(1 << 17), late = [];
  b.write('II', 0, 'latin1'); b.writeUInt16LE(42, 2); b.writeUInt32LE(8, 4);
  let ifd = 8, data = 4096;
  SIZES.forEach((size, n) => {
    const across = Math.ceil(size / TILE), at = [], long = [];
    for (let y = 0; y < across; y++) for (let x = 0; x < across; x++) {
      const px = Buffer.from(Array.from({ length: TILE * TILE }, (_, k) => kind(size, Math.min(size - 1, x * TILE + (k % TILE)), Math.min(size - 1, y * TILE + (k >> 3)))));
      const z = px.every(v => !v) ? Buffer.alloc(0) : deflateSync(px);
      z.copy(b, data); at.push(z.length ? data : 0); long.push(z.length); data += z.length;
    }
    const tags = [[256, 3, [size]], [257, 3, [size]], [322, 3, [TILE]], [323, 3, [TILE]], [324, 4, at], [325, 4, long]], end = ifd + 2 + tags.length * 12 + 4;
    let more = end;
    b.writeUInt16LE(tags.length, ifd);
    tags.forEach(([tag, type, v], k) => {
      const e = ifd + 2 + k * 12, w = (x, to) => (type === 3 ? b.writeUInt16LE(x, to) : b.writeUInt32LE(x, to));
      b.writeUInt16LE(tag, e); b.writeUInt16LE(type, e + 2); b.writeUInt32LE(v.length, e + 4);
      if (v.length === 1) w(v[0], e + 8); else { b.writeUInt32LE(more, e + 8); v.forEach((x, q) => w(x, more + 4 * q)); more += 4 * v.length; }
    });
    b.writeUInt32LE(n + 1 < SIZES.length ? more : 0, end - 4);
    ifd = more;
  });
  return new Uint8Array(b);
}

test('the copies in a file, and of them the coarsest that is fine enough', async () => {
  const f = file(), asked = [];
  assert.deepEqual(copies(f).map(c => [c.w, c.tile]), [[24, 8], [12, 8]]);
  const bytes = async (name, at, n) => { asked.push(name); return name.includes('N45E006') ? f.slice(at, at + n) : null; };
  const grid = (n, west) => cover(Array.from({ length: n }, (_, j) => 48 - (j + 0.5) * (3 / n)), Array.from({ length: n }, (_, i) => west + (i + 0.5) * (3 / n)), bytes);
  const coarse = await grid(12, 6), fine = await grid(24, 6);
  assert.deepEqual([coarse[0], coarse[11], coarse[11 * 12]], [10, 30, 0], 'woods in the west, grass in the east, nothing in the south: a tile without bytes');
  assert.deepEqual([fine[0], fine[23]], [11, 31], 'asked finer: of the finer copy');
  assert.ok(new Set(asked).size === 1 && asked[0] === 'ESA_WorldCover_10m_2021_v200_N45E006_Map.tif');
  // Half over the side of the file: beside it there is no file, as at sea.
  const beside = await grid(12, 4.5);
  assert.deepEqual([beside[5], beside[6]], [0, 10]);
  assert.ok(asked.includes('ESA_WorldCover_10m_2021_v200_N45E003_Map.tif'));
});

// The build hands the renderer the colour of each cell, and in alpha what stands on it (pack.js's coverOf): a wood, houses or nothing.
test('what covers the land far off goes to the relief as colours, with its woods and its towns', () => {
  const round = (cell, w) => {
    const at = { x0: (-w / 2) * cell, y1: (w / 2) * cell, cell, w, h: w };
    const cls = new S.Grid(at, new Uint8Array(w * w).map((_, k) => [FOREST, TOWN, MEADOW, FARM, WATER][k % 5]));
    return Object.assign(new S.Grid(at, new Float32Array(w * w).fill(900)), { cls });
  };
  const { relief } = world({ z: () => 500, land: FOREST, far: round(200, 100), view: round(500, 100), detail: 1 }).s;
  assert.deepEqual(relief.covers.map(c => [c.w, c.h, c.data.length]), [[100, 100, 40000], [100, 100, 40000]]);
  const px = k => [...relief.covers[0].data.slice(4 * k, 4 * k + 4)];
  assert.deepEqual([0, 1, 2, 3, 4].map(k => px(k)[3]), [255, 0, 128, 128, 128], 'a wood, houses, and nothing on a meadow, a field and water');
  assert.ok(relief.woods.length === 6 && relief.roof.length === 3 && relief.woods[1] > relief.woods[0], 'the crowns are green');
});

// A world baked before the bake asked for it, still in a browser or on a server: its far land is of meadows, and it draws.
test('a world without what covers its far land is still drawn', () => {
  const round = (cell, w) => new S.Grid({ x0: (-w / 2) * cell, y1: (w / 2) * cell, cell, w, h: w }, new Float32Array(w * w).fill(900));
  const { relief } = world({ z: () => 500, land: MEADOW, far: Object.assign(round(200, 60), { cls: null }), view: Object.assign(round(500, 60), { cls: null }), detail: 1 }).s;
  assert.deepEqual(relief.covers.map(c => [c.w, c.h, c.data[3]]), [[1, 1, 128], [1, 1, 128]]);
});

// Where a storm takes spray from (pack.js's wideWater): the sea, less of it water inland, and not a ditch.
test('the build says where water lies wide', () => {
  const land = kind => world({ z: () => 1, land: kind, detail: 1 }).s.open;
  assert.equal(land(MEADOW), null);
  assert.deepEqual([SEA, WATER].map(k => Math.max(...land(k).data)), [2, 1]);
});
