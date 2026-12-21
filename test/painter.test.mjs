import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TREES } from '../web/js/engine/scenery.js';
import { SEASONS, TIMES, WEATHERS } from '../web/js/engine/sky.js';
import { IN, OUT, SIZES, biasesOf, count, halves, layers, weightsOf } from '../web/js/view/painter.js';
import { KIND, inverse, toldOf, weightsFor } from '../web/js/view/photo.js';

// Each layer reads what one before it made, of the size and the channels it
// made, and adds what has its own: else the shaders would read another's numbers.
test('the painter\'s layers fit on each other', () => {
  for (const w of Object.values(SIZES)) {
    const made = new Map([['in', { level: 1, out: IN }]]);
    for (const q of layers(w)) {
      const from = made.get(q.from), add = q.add && made.get(q.add);
      assert.equal(from.out, q.in);
      assert.equal(q.level - from.level, { conv: 0, down: 1, up: -1 }[q.op]);
      if (q.add) assert.deepEqual([add.level, add.out], [q.level, q.out]);
      assert.equal(q.out % 4 + q.in % 4, 0);
      made.set(q.to, q);
    }
    assert.equal(made.get(layers(w).at(-1).to).out, OUT);
  }
});

// As many weights as painter/net.py has at each size (of its `layers()`).
test('the painter has as many weights as the network that is taught', () => {
  assert.deepEqual(Object.values(SIZES).map(count), [821336, 3254424, 7299288]);
  const [first] = layers(16);
  assert.deepEqual([weightsOf(first), biasesOf(first)], [9 * IN * 16, 16]);
});

// Where a browser has no Float16Array our own rounding is used: within half a
// step of the true number, also the very small, and endless beyond the largest.
test('numbers in 16 bits without Float16Array', () => {
  const was = globalThis.Float16Array, x = Float32Array.from([0, -0, 1, -2.5, 0.1, 65504, 1e6, 6e-8, 3e-5, -1.0009765625, 1 / 3]);
  const value = u => { const e = (u >> 10) & 31, m = u & 1023, s = u >> 15 ? -1 : 1; return e === 31 ? s * Infinity : s * (e ? 2 ** (e - 15) * (1 + m / 1024) : m * 2 ** -24); };
  globalThis.Float16Array = undefined;
  try {
    const got = Array.from(halves(x), value);
    x.forEach((v, i) => (v > 65520 ? assert.equal(got[i], Infinity) : assert.ok(Math.abs(got[i] - v) <= Math.max(2 ** -25, Math.abs(v) * 2 ** -11), `${v}: ${got[i]}`)));
  } finally {
    globalThis.Float16Array = was;
  }
});

// The photo look tells the network the kinds of things, the ride's sky and
// the trees as painter/clips.py told it while it learned, in the same order.
test('the photo look tells the network what clips.py told it', () => {
  const py = readFileSync('painter/clips.py', 'utf8'), line = name => py.match(new RegExp(`^${name} = (.*?)(  #.*)?$`, 'm'))[1];
  const kinds = line('SKY, ROAD, LINES, SMALL, LAND, TREES, RIDER').split(', ').map(Number);
  assert.deepEqual(Object.values(KIND), kinds);
  assert.deepEqual(JSON.parse(line('KINDS')), TREES);
  assert.deepEqual(Object.values(JSON.parse(line('SKIES'))), [SEASONS, TIMES, WEATHERS]);
  assert.deepEqual(toldOf({ season: 'winter', time: 'evening', weather: 'fog' }), [0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]);
});

// What painter/export.py writes: of each layer its weights, its biases and
// what each told thing adds to them; then the lands. Made-up numbers that
// 16 bits hold as they are: the weights come out in place, each bias plus
// what the ride's season, hour and weather add, and the lands last.
test('the photo look reads the network for the ride\'s sky', () => {
  const w = SIZES.small, n = toldOf({}).length, all = [];
  for (const q of layers(w)) {
    all.push(...Array(weightsOf(q)).fill(0.25), ...Array(biasesOf(q)).fill(1));
    for (let i = 0; i < biasesOf(q); i++) all.push(...Array.from({ length: n }, (_, k) => k / 16));
  }
  all.push(...Array.from({ length: 80 }, (_, i) => i / 128));
  const { weights, land } = weightsFor(halves(Float32Array.from(all)), w, { season: 'summer', time: 'day', weather: 'rain' });
  const [first] = layers(w), plus = 1 + (1 + 5 + 10) / 16;
  assert.equal(weights.length, count(w));
  assert.ok(weights.subarray(0, weightsOf(first)).every(v => v === 0.25));
  assert.ok(weights.subarray(weightsOf(first), weightsOf(first) + biasesOf(first)).every(v => v === plus));
  assert.deepEqual(Array.from(land), Array.from({ length: 80 }, (_, i) => i / 128));
  assert.throws(() => weightsFor(halves(Float32Array.from(all.slice(1))), w, {}), /numbers, not/);
});

// The last picture moves along with the camera by the inverse of its matrix.
test('the inverse of a camera\'s matrix', () => {
  const m = [1.2, 0, 0, 0, 0, 2.1, 0.3, 0, 0.4, -0.2, -1.002, -1, 5, -3, 7, 1];
  const inv = inverse(m), one = Array.from({ length: 16 }, (_, i) => [0, 1, 2, 3].reduce((s, k) => s + m[k * 4 + (i % 4)] * inv[(i >> 2) * 4 + k], 0));
  one.forEach((v, i) => assert.ok(Math.abs(v - +(i % 5 === 0)) < 1e-5, `${i}: ${v}`));
});
