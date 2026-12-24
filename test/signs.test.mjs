// The signs along the road in the 3D world, drawn on a 2D context that keeps
// what is drawn where: each sign stays on its board, and wears the pictures
// of SURFACES alone, or none and is paint alone.
import assert from 'node:assert/strict';
import test from 'node:test';
import { LANDS } from '../web/js/engine/looks.js';
import { sized, townAt } from '../web/js/engine/world/signs.js';
import { SURFACES, boardOf } from '../web/js/view/signs3d.js';

globalThis.DOMMatrix ??= class { scale() { return this; } };

// A 2D context that keeps the corners of every shape and line of text, m,
// and the pictures it made patterns of. Letters are 0.6 of their size wide.
const context = () => {
  let at = [0, 0, 1];
  const stack = [], corners = [], patterns = [], put = (x, y) => corners.push([at[0] + at[2] * x, at[1] + at[2] * y]);
  const box = (x, y, w, h) => (put(x, y), put(x + w, y + h));
  return {
    corners, patterns, font: '', fillStyle: '', textAlign: '', globalCompositeOperation: '',
    save: () => stack.push(at), restore: () => (at = stack.pop()),
    translate: (x, y) => (at = [at[0] + at[2] * x, at[1] + at[2] * y, at[2]]), scale: k => (at = [at[0], at[1], at[2] * k]),
    beginPath() {}, fill() {}, rect: box, fillRect: box, roundRect: box,
    measureText: text => ({ width: 60 * text.length }),
    fillText: text => box(-30 * text.length, -100, 60 * text.length, 100),
    createPattern: pic => (patterns.push(pic), { setTransform() {} }),
  };
};

const SIGNS = [
  ...['alpe', 'stelvio', 'vrsic', 'glockner', 'kitzhorn'].map(look => ({ kind: 'bend', look, n: 21, ele: 1850, turn: 1 })), { kind: 'km', left: 13, grade: 10.4 },
  ...Object.keys(LANDS).flatMap(land => ['Ax', 'Saint-Martin-de-la-Porte-sur-Arc'].map(name => ({ kind: 'town', name, land }))),
].map(sized);

// Every sign, a town's of each country with a short name and a long one,
// is drawn within the board boardOf gives it, its foot in the middle.
test('each sign is drawn on its board', () => {
  for (const g of SIGNS) {
    const { w, h, back, draw } = boardOf(g, g.land), ctx = context();
    draw(ctx);
    assert.match(back, /^#[0-9a-f]{6}$/);
    for (const [x, y] of ctx.corners) {
      assert.ok(Math.abs(x) <= w / 2 + 1e-9 && y >= -h - 1e-9 && y <= 1e-9, `${g.kind} ${g.name ?? ''}: (${x}, ${y}) off ${w} × ${h}`);
    }
  }
});

// The signs ask only for the pictures of SURFACES, and between them wear
// each of those; without the pictures they are their paint alone.
test('the signs wear the pictures of SURFACES, or none', () => {
  const asked = new Set(), worn = new Set();
  const pictures = new Proxy({}, { get: (_, name) => (asked.add(name), { name }) });
  for (const g of SIGNS) {
    const ctx = context();
    boardOf(g, g.land, pictures).draw(ctx);
    for (const p of ctx.patterns) worn.add(p.name);
    const bare = context();
    boardOf(g, g.land).draw(bare);
    assert.equal(bare.patterns.length, 0);
  }
  const names = SURFACES.map(s => s.name).sort();
  assert.deepEqual([...asked].sort(), names);
  assert.deepEqual([...worn].sort(), names);
});

test('a sign has the name of the nearest place, of a town sooner than of a hamlet beside it: Groesbeek, not De Kamp', () => {
  const towns = [[665, 430, 'De Kamp', 'locality', 'hamlet'], [0, -1180, 'Groesbeek', 'locality', 'town'], [0, 4000, 'Berg en Dal', 'locality', 'village']];
  assert.equal(townAt(towns, 0, 0)[2], 'Groesbeek');
  assert.equal(townAt(towns, 600, 400)[2], 'De Kamp', 'in the hamlet itself');
  assert.equal(townAt(towns, 0, 1200)[2], 'De Kamp');
  assert.equal(townAt(towns, 3000, 1500)[2], 'De Kamp', 'the only one within 3 km');
  assert.equal(townAt(towns, 9000, 0), undefined);
});
