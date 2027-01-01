import test from 'node:test';
import assert from 'node:assert/strict';
import * as H from '../web/js/engine/herds.js';
import { REGIONS } from '../web/js/engine/looks.js';

// Land 2 km by 2 km with a road north through its middle: west of it
// meadow, east arable, a pond in the far west.
const plain = (style = 'nl', ele = 10) => ({
  region: REGIONS[style], box: [-1000, 0, 1000, 2000], ele: () => ele, off: x => Math.abs(x),
  kind: x => (Math.abs(x) > 1000 ? '' : x < -700 ? 'water' : x < 0 ? 'meadow' : 'farm'),
  clear: (x, y, r) => Math.abs(x) > 3 + r,
});
const place = d => ({ x: 0, y: d, z: 10, dir: 0 });

// Everyone sees the same animals at the same places, each on its own kind of
// land, none on the road and no two in each other.
test('herds graze where the region has them: the same each time, off the road, apart, ducks on the water', () => {
  const land = plain(), all = H.herds(land), kinds = new Set(all.map(o => o.kind));
  assert.deepEqual(H.herds(land), all);
  assert.ok(all.length > 100 && ['cow', 'sheep', 'pig', 'duck'].every(k => kinds.has(k)), `${all.length} of ${[...kinds]}`);
  for (const o of all) {
    assert.ok(Math.abs(o.x) >= 7, `${o.kind} ${Math.abs(o.x)} m from the road`);
    assert.equal(!!H.KINDS[o.kind].swims, land.kind(o.x) === 'water', `${o.kind} at ${o.x}`);
    if (land.kind(o.x) !== 'water') assert.ok(REGIONS.nl.herds[land.kind(o.x) === 'meadow' ? 'open' : 'farm'][o.kind], `${o.kind} on ${land.kind(o.x)}`);
  }
  for (const [i, o] of all.entries()) for (const p of all.slice(i + 1)) assert.ok(Math.hypot(o.x - p.x, o.y - p.y) > 0.4);
  // By field, as the drawn road asks for them, it is the same list.
  const by = [];
  for (let b = 0; b < 2000 / H.FIELD; b++) for (let a = Math.floor(-1000 / H.FIELD); a * H.FIELD < 1000; a++) by.push(...H.herd(land, a, b));
  assert.deepEqual(by, all);
});

test('each region has its own animals, all of a kind that is known; goats and sheep above the tree line', () => {
  for (const [style, R] of Object.entries(REGIONS)) {
    for (const [k, t] of Object.entries(R.herds)) {
      const of = k === 'high' ? t[1] : t, sum = Object.values(of).reduce((a, b) => a + b, 0);
      assert.ok(Object.keys(of).every(x => H.KINDS[x]) && sum > 0 && sum <= 0.75, `${style} ${k}`);
    }
    assert.ok(H.herds(plain(style)).length > 30, `${style}: animals on its meadows`);
  }
  const kinds = o => new Set(H.herds(o).filter(a => a.x < 0 && a.x > -700).map(a => a.kind));
  assert.ok(kinds(plain('dry')).has('kangaroo') && !kinds(plain('nl')).has('kangaroo'));
  assert.ok(kinds(plain('savanna')).has('zebra') && !kinds(plain('rwanda')).has('zebra'));
  assert.ok(kinds(plain('alps', 800)).has('brown') && !kinds(plain('alps', 800)).has('cow') && kinds(plain('alps', 2000)).has('goat'));
});

// Above the tree line of the Alps, where the map has open land: a few among hundreds of sheep and goats.
test('marmots live high in the Alps, out of the woods, and are rare', () => {
  const on = (style, ele, of = 'meadow') => H.herds({ ...plain(style, ele), kind: x => (Math.abs(x) > 1000 ? '' : of) }), count = l => l.filter(a => a.kind === 'marmot').length;
  for (const style of ['alps', 'tyrol']) {
    const all = on(style, 2000);
    assert.ok(count(all) > 0 && count(all) < 0.05 * all.length, `${style}: ${count(all)} of ${all.length}`);
    assert.equal(count(on(style, 1200)) + count(on(style, 2000, 'forest')), 0, style);
  }
  assert.equal(count(on('nl', 2000)), 0);
});

test('birds sit by the road and fly up as one comes: up and away, and gone', () => {
  const land = plain(), all = H.flocks(land, place, 20000);
  assert.ok(all.length > 40 && all.length < 100, `${all.length} flocks in 20 km`);
  const f = all[0];
  assert.ok(H.startles(f, 0, f.d) && !H.startles(f, 0, f.d - 100));
  for (let q = 0; q < f.n; q++) {
    const [x, y, up, flap] = H.bird(f, q, 0), later = H.bird(f, q, 4);
    assert.ok(Math.hypot(x - f.x, y - f.y) < 3 && up === 0 && flap === 0);
    assert.ok(later[2] > 5 && Math.hypot(later[0], later[1] - f.d) > 15 && Math.abs(later[3]) <= 1);
  }
});

test('a tractor goes up and down its field, where nothing grazes; a train comes by along the rails, and goes back', () => {
  const land = plain();
  let n = 0;
  for (let a = 0; a < 12; a++) for (let b = 0; b < 25; b++) {
    const o = H.tractor(land, a, b);
    if (!o) continue;
    n++;
    assert.deepEqual(H.herd(land, a, b), []);
    for (let t = 0; t < 100; t += 3) { const p = H.drives(o, t); assert.ok(p.x > 9 && land.kind(p.x) === 'farm' && Math.hypot(p.x - o.x, p.y - o.y) <= o.len + 1e-9); }
  }
  assert.ok(n > 10, `${n} tractors`);
  const rails = [[0, 0], [300, 0], [300, 400]], seen = [];
  for (let t = 0; t < 150; t++) {
    const coaches = H.train(rails, t);
    for (const [x, y] of coaches) assert.ok(Math.abs(y) < 1e-9 || Math.abs(x - 300) < 1e-9);
    if (coaches.length === 4) seen.push([t, coaches[0][0] + coaches[0][1]]);
  }
  assert.ok(seen.length > 20 && seen[1][1] > seen[0][1] && seen.at(-1)[1] < seen.at(-2)[1], 'there, then back');
});
