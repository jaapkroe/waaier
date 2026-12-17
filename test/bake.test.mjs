import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateSync, gunzipSync } from 'node:zlib';
import { png } from '../web/js/engine/png.js';
import { fill } from '../web/js/engine/geom.js';
import { bake } from '../web/js/engine/bake.js';
import * as S from '../web/js/engine/scenery.js';

// A PNG of RGB rows, each with its filter byte: made here with zlib, as a
// Terrarium tile is made.
function rgb(w, h, pixel, filters) {
  const crc = b => {
    let c = ~0;
    for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); }
    return ~c >>> 0;
  };
  const chunk = (type, body) => {
    const b = Buffer.alloc(12 + body.length);
    b.writeUInt32BE(body.length, 0);
    b.write(type, 4, 'latin1');
    body.copy(b, 8);
    b.writeUInt32BE(crc(b.subarray(4, 8 + body.length)), 8 + body.length);
    return b;
  };
  const raw = Buffer.alloc(h * (1 + 3 * w)), px = (x, y) => (x < 0 || y < 0 ? [0, 0, 0] : pixel(x, y));
  for (let y = 0; y < h; y++) {
    const f = filters[y % filters.length];
    raw[y * (1 + 3 * w)] = f;
    for (let x = 0; x < w; x++) {
      for (let c = 0; c < 3; c++) {
        const v = px(x, y)[c], a = px(x - 1, y)[c], b = px(x, y - 1)[c], d = px(x - 1, y - 1)[c];
        const p = a + b - d, paeth = Math.abs(p - a) <= Math.abs(p - b) && Math.abs(p - a) <= Math.abs(p - d) ? a : Math.abs(p - b) <= Math.abs(p - d) ? b : d;
        raw[y * (1 + 3 * w) + 1 + 3 * x + c] = (v - [0, a, b, (a + b) >> 1, paeth][f] + 256) % 256;
      }
    }
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0);
  head.writeUInt32BE(h, 4);
  head[8] = 8;
  head[9] = 2;
  return new Uint8Array(Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0))]));
}

// Terrarium: red·256 + green + blue/256 − 32768 m.
const terrarium = m => {
  const v = m + 32768;
  return [Math.floor(v / 256), Math.floor(v) % 256, Math.round((v % 1) * 256)];
};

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
