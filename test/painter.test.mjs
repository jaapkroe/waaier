import test from 'node:test';
import assert from 'node:assert/strict';
import { IN, OUT, SIZES, biasesOf, count, halves, layers, weightsOf } from '../web/js/view/painter.js';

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
