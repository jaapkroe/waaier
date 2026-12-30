import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CLOSEST, NEAR, eye, groups, outlines, over } from '../web/js/engine/globe.js';

const near = (a, b, what) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-9, `${what}: ${a}, not ${b}`));

test('the earth from above a place: that in the middle, north up, east to the right, the other side hidden', () => {
  near(eye([52, 5])(52, 5), [0, 0, 1], 'the place itself');
  near(eye([0, 0])(90, 0), [0, 1, 0], 'the pole on the rim');
  near(eye([0, 0])(0, 90), [1, 0, 0], 'a quarter east');
  assert.ok(eye([52, 5])(-52, -175)[2] < -0.999, 'the other side of the earth');
  const [x, y] = eye([0, 179])(0, -179);
  assert.ok(x > 0 && x < 0.04 && Math.abs(y) < 1e-9, 'over the date line it is near');
});

test('dots close together are one, and the chosen one is always itself', () => {
  const dots = [[0, 0], [10, 0], [100, 0], [12, 5]].map(([x, y], id) => ({ x, y, id }));
  assert.deepEqual(groups(dots, 20).map(g => g.all.map(d => d.id)), [[0, 1, 3], [2]]);
  assert.deepEqual(groups(dots, 20, d => d.id === 1).map(g => g.all.map(d => d.id)), [[1], [0, 3], [2]]);
  assert.deepEqual(groups([], 20), []);
});

test('as close as it goes, each of our routes is a dot of its own', () => {
  const roads = JSON.parse(readFileSync(new URL('../web/routes.json', import.meta.url), 'utf8'));
  for (const r of roads) {
    const see = eye(r.at), dots = roads.map(({ id, at }) => { const [x, y, z] = see(...at); return { id, x: x * CLOSEST, y: y * CLOSEST, z }; }).filter(d => d.z > 0);
    assert.deepEqual(groups(dots, NEAR).find(g => g.all.some(d => d.id === r.id)).all.map(d => d.id), [r.id]);
  }
});

test('where to look for some places: all of them in sight, as close as that goes', () => {
  for (const places of [[[52, 5], [50, 3], [51, 6]], [[-17, -178], [-16, 178]], [[60, 10], [36, -5], [45, 25]]]) {
    const { at, zoom } = over(places), see = eye(at);
    const far = Math.max(...places.map(p => { const [x, y, z] = see(...p); assert.ok(z > 0); return Math.hypot(x, y) * zoom; }));
    assert.ok(far <= 0.601, `${places}: ${far}`);
  }
  const near = Array.from({ length: 12 }, (_, i) => [50 + i / 10, 5]), one = over([...near, [28, -16]]);
  assert.ok(one.zoom > 2 * over([near[0], [28, -16]]).zoom, 'one far from many does not keep them small');
  assert.deepEqual(over([[10, 20]], 8).zoom, 8, 'one place: as close as may be');
  assert.equal(over([[0, 0], [0, 120], [0, -120]]).zoom, 1, 'all round the earth: the whole of it');
});

test('the outlines of the countries: every one of the world, Europe finer, each on earth', () => {
  const { all, europe } = JSON.parse(readFileSync(new URL('../web/countries.json', import.meta.url), 'utf8'));
  for (const [list, codes] of [[all, ['NL', 'FR', 'ZA', 'BR', 'JP', 'NZ']], [europe, ['NL', 'BE', 'IT', 'NO', 'ME']]]) {
    const read = outlines(list);
    assert.deepEqual(codes.filter(c => !read.some(([code]) => code === c)), []);
    for (const [code, p] of read) {
      assert.ok(p.length >= 6 && p.length % 2 === 0, code);
      for (let i = 0; i < p.length; i += 2) assert.ok(Math.abs(p[i]) <= 180.01 && Math.abs(p[i + 1]) <= 90.01, `${code}: ${p[i]}, ${p[i + 1]}`);
    }
  }
  const points = list => list.find(([code]) => code === 'NL')[1].length;
  assert.ok(points(europe) > 2 * points(all));
  // A town in the middle of the Netherlands lies within it as drawn.
  const p = outlines(europe).filter(([code]) => code === 'NL').map(o => o[1]).sort((a, b) => b.length - a.length)[0];
  let inside = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if ((p[i + 1] > 52.2) !== (p[j + 1] > 52.2) && 5.9 < ((p[j] - p[i]) * (52.2 - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) inside = !inside;
  assert.ok(inside, 'Apeldoorn');
});
