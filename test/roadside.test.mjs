import test from 'node:test';
import assert from 'node:assert/strict';
import { FIELDS, FOREST, GRASS, MAT, MEADOW, PARCEL, fieldAt } from '../web/js/engine/world/land.js';
import { world } from './small-world.mjs';

// What keeps the land beside the road from repeating: fields in parcels, plants in drifts, loose stones.

// Farmland lies in parcels with straight sides (land.js's fieldAt): each crop has its share of it, a field is some tens of metres
// wide or more, and a side of one is a straight line: where it is crossed at two places, a third between them lies on it too.
test('farmland lies in parcels with straight sides, of each crop its share', () => {
  const n = FIELDS.map(() => 0), N = 400;
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) n[fieldAt(i * 53.7 - 9000, j * 47.3 + 4000)]++;
  PARCEL.SHARE.forEach((to, i) => assert.ok(Math.abs(n[i] / N ** 2 - (to - (PARCEL.SHARE[i - 1] || 0))) < 0.05, `crop ${i}: ${n[i] / N ** 2}`));
  // Where the crop changes along y = c, from x on, to a centimetre.
  const side = (x, y) => {
    let a = x;
    while (fieldAt(a + 1, y) === fieldAt(x, y)) a++;
    let b = a + 1;
    while (b - a > 0.01) { const m = (a + b) / 2; if (fieldAt(m, y) === fieldAt(x, y)) a = m; else b = m; }
    return a;
  };
  let straight = 0, wide = 0;
  for (let k = 0; k < 60; k++) {
    const x = k * 311, y = k * 173, [a, b, c] = [0, 1.5, 3].map(up => side(x, y + up));
    if (Math.abs(a + c - 2 * b) < 0.05) straight++;
    wide += a - x;
  }
  assert.ok(straight >= 57, `${straight} of 60 sides straight`);
  assert.ok(wide / 60 > 25, `${wide / 60} m to a side`);
});

// Of plants the road has as many as ever, but in drifts: over many a stretch none of a kind, on others several times the mean.
test('the plants beside the road grow in drifts', () => {
  const { s } = world({ z: () => 5, land: MEADOW, style: 'nl', country: 'NL' });
  for (const kind of ['grass', 'flowers']) {
    const at = Array(60).fill(0), t = s.trees[kind];
    for (let i = 0; i < t.length; i += 8) if (t[i + 1] >= 0 && t[i + 1] < 600) at[Math.floor(t[i + 1] / 10)]++;
    const mean = at.reduce((a, b) => a + b) / 60;
    assert.ok(mean > 6, `${mean} of ${kind} in 10 m`);
    assert.ok(Math.max(...at) > 2 * mean, `${kind}: ${at}`);
    assert.ok(at.filter(k => k < 0.5 * mean).length > 10, `${kind}: ${at}`);
  }
  const high = Array.from({ length: s.trees.sward.length / 8 }, (_, i) => s.trees.sward[i * 8 + 3]).sort((a, b) => a - b);
  assert.ok(high[Math.floor(high.length * 0.9)] > 2 * high[Math.floor(high.length * 0.1)], 'tall and short');
});

// In a wood low undergrowth; nettles where nobody mows. Neither at the low detail, as no plants are.
test('undergrowth in a wood, weeds in the verge', () => {
  const wood = world({ z: () => 5, land: FOREST, style: 'nl', country: 'NL' }).s, verge = world({ z: () => 5, land: GRASS, style: 'nl', country: 'NL' }).s;
  assert.ok(wood.trees.brush.length / 8 > 100 && verge.trees.weeds.length / 8 > 60, `${wood.trees.brush.length / 8}, ${verge.trees.weeds.length / 8}`);
  assert.equal(world({ z: () => 5, land: FOREST, detail: 0 }).s.trees.brush.length, 0);
});

// Loose stones lie beside a road in the hills, clear of it, half in the ground; in the Low Countries none do.
test('stones lie beside a road in the hills, and none in the Low Countries', () => {
  const stones = s => {
    const out = [];
    for (let r = s.runs.deco, i = 0; i < r.length; i += 3) for (let k = r[i + 1]; k < r[i + 1] + r[i + 2]; k++) { const v = s.idx[k]; if (s.mat[v * 4] === MAT.rock) out.push([...s.pos.subarray(v * 3, v * 3 + 3)]); }
    return out;
  };
  const hills = stones(world({ z: () => 900, land: MEADOW }).s);
  assert.ok(hills.length / 54 > 30, `${hills.length / 54} stones`); // 18 triangles each
  for (const [x, , z] of hills) assert.ok(Math.abs(x) > 2.4 && Math.abs(x) < 16 && z > 899 && z < 901.5, `at ${x}, ${z}`);
  assert.equal(stones(world({ z: () => 5, land: MEADOW, style: 'nl', country: 'NL' }).s).length, 0);
});
