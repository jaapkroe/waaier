// The shapes of who lives, stands and drives along the road
// (web/js/view/models3d.js): that there is one of all that engine/actors.js
// places, that each is as big as it is in the world, its faces outward, and
// of no more triangles than its level may have.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ANIMALS, VEHICLES } from '../web/js/engine/actors.js';
import { REGIONS } from '../web/js/engine/looks.js';
import { REACH, bigOf, buildOf } from '../web/js/view/actors3d.js';
import * as folk from '../web/js/view/folk.js';
import { CARS, CORNER, JOINTS, PAINTS, SHAPES, drawnOn, modelOf } from '../web/js/view/models3d.js';

const { FOLK, HAS, PIECES } = folk;
await folk.ready(async () => readFileSync(new URL('../web/riders/crowd.bin', import.meta.url)));
const models = Object.fromEntries(SHAPES.map(k => [k, [0, 1, 2].map(l => modelOf(k, l))]));

test('all that lives and drives along a road has a shape', () => {
  for (const k of [...Object.keys(ANIMALS), ...Object.keys(VEHICLES), 'person', 'umbrella', 'barrier', 'arch', 'fly crow', 'fly gull',
    ...Object.values(REGIONS).map(r => `fly ${r.raptor}`)]) assert.ok(models[k], k);
});

test('each is as big as in the world', () => {
  // high at the back (a head or horns may be higher), long and wide, as engine/actors.js places them, m
  for (const [k, { long, wide, high }] of Object.entries(VEHICLES)) {
    const m = models[k][0];
    assert.ok(Math.abs(2 * m.long - long) < 0.35 && Math.abs(m.tall - high) < 0.15, `${k}: ${2 * m.long} long, ${m.tall} high`);
    assert.ok(2 * m.wide >= wide * 0.97 && 2 * m.wide < wide + 0.55, `${k}: ${2 * m.wide} wide`); // with its mirrors
  }
  for (const [k, { h }] of Object.entries(ANIMALS)) assert.ok(models[k][0].tall > h * 0.85 && models[k][0].tall < h * 2, `${k}: ${models[k][0].tall}, its back at ${h}`);
  // Someone along the road: a man, an older one, a woman and a child, in their shoes, each as tall from close by as from far off.
  for (const [k, tall] of [['person', 1.81], ['elder', 1.77], ['woman', 1.7], ['child', 1.27]]) for (const m of models[k]) assert.ok(Math.abs(m.tall - tall) < 0.04, `${k}: ${m.tall}`);
});

test('each has fewer triangles the further off, and never more than a frame has room for', () => {
  for (const k of SHAPES) {
    const [near, mid, far] = models[k].map(m => m.tris), big = VEHICLES[k] || k === 'arch';
    assert.ok(near >= mid && mid >= far, `${k}: ${near}, ${mid}, ${far}`);
    const [a, b, c] = big ? [1700, 1050, 620] : FOLK.includes(k) ? [4300, 1400, 160] : [950, 600, 210]; // a crowd is many of them, few near by
    assert.ok(near <= a && mid <= b && far <= c, `${k}: ${near}, ${mid}, ${far}`);
  }
});

// What the pixels draw on a car (its doors, lamps and grille) has no shape that shows where it is: it must lie on the body, and the wheels in their arches.
test('a car has its lamps, doors and grille on its body, and its wheels in open arches', () => {
  assert.equal(drawnOn('cow'), null);
  for (const [k, f] of Object.entries(CARS)) {
    assert.equal(drawnOn(k).length, 24);
    assert.ok(drawnOn(k).every(Number.isFinite), k);
    const { doors, head, tail, grille } = f.on, [front, back] = f.axles, wide = f.low[5][2], ends = [[head, f.low.slice(0, 4)], [tail, f.low.slice(-4)], [[0, grille[1], grille[0], grille[2]], f.low.slice(0, 4)]];
    for (const [[x, z, w, h], rows] of ends) {
      assert.ok(x + w <= wide && z - h > Math.min(...rows.map(r => r[3])), `${k}: a lamp beside its body`);
      assert.ok(z + h <= Math.max(...rows.map(r => r[1])) + (f.panel ? 0.15 : 0), `${k}: a lamp over its body`);
    }
    assert.ok(front > doors[0] && doors[0] > doors[1] && doors[1] > doors[2] && doors[2] > back, `${k}: its doors between its wheels`);
    // Of its side nothing but the wheel itself lies where the wheel is; from far off it is painted on.
    for (const { data } of models[k].slice(0, 2)) for (let i = 0; i < data.length; i += CORNER) {
      const [x, y, z] = data.subarray(i, i + 3), paint = PAINTS[data[i + 6] % 32];
      if (paint === 'a' && Math.abs(x) > 0.8 * wide) for (const axle of f.axles) assert.ok(Math.hypot(y - axle, z - f.wheel) > f.wheel, `${k}: its side before a wheel, at ${y}, ${z}`);
    }
  }
});

test('along the road stand men, older ones, women, and children', () => {
  const n = {};
  for (let i = 0; i < 1000; i++) { const [k] = buildOf({ size: i % 10 ? 1 : 0.66, seed: i / 1000 }); n[k] = (n[k] || 0) + 1; }
  assert.equal(n.child, 100);
  assert.ok(['person', 'elder', 'woman'].every(k => n[k] > 200 && n[k] < 400), JSON.stringify(n));
  assert.ok(Math.abs(buildOf({ size: 0.66, seed: 0.3 })[1] - 1) < 1e-9, 'a child of its own size');
});

// Of pieces that cannot be worn together one is, and none that is not in the file; by the season, and the same each time.
test('everyone is dressed, for the weather, and no two alike', () => {
  const ones = (kind, warm, pose) => Array.from({ length: 500 }, (_, i) => folk.wears(kind, i / 500, 'NL', warm, pose)), part = (all, k) => all.filter(([has]) => has & HAS[k]).length / all.length;
  for (const kind of FOLK) for (const warm of [0, 1, 2]) for (const [has, colours] of ones(kind, warm)) {
    const on = k => +!!(has & HAS[k]);
    for (const either of [['longsleeve', 'baresleeve'], ['longleg', 'bareleg'], ['trunks', 'skirt']]) assert.equal(either.reduce((s, k) => s + on(k), 0), 1, `${kind}: ${either}`);
    assert.ok(on('short') + on('long') > 0 && !(on('collar') && on('hood')) && !(on('beard') && kind !== 'person' && kind !== 'elder') && !on('phone'), kind);
    assert.ok(colours.length === 4 && colours.every(c => /^#[0-9a-f]{6}$/.test(c)), `${kind}: ${colours}`);
  }
  assert.ok(ones('person', 2, 'film').every(([has]) => has & HAS.phone), 'who films has a phone');
  const [cold, warm] = [ones('person', 0), ones('person', 2)];
  assert.ok(part(cold, 'bareleg') === 0 && part(cold, 'longsleeve') === 1 && part(warm, 'bareleg') > 0.3 && part(warm, 'baresleeve') > 0.6);
  assert.ok(new Set(ones('woman', 1).map(String)).size > 490, 'many wear the very same');
  assert.deepEqual(folk.wears('woman', 0.37, 'FR', 1), folk.wears('woman', 0.37, 'FR', 1));
  // Each piece worn is there to draw.
  for (const k of FOLK) for (const { data } of models[k].slice(0, 2)) {
    const there = new Set(), worn = [0, 1, 2].flatMap(warm => [...ones(k, warm), ...ones(k, warm, 'film')]).reduce((s, [has]) => s | has, 0);
    for (let i = 6; i < data.length; i += CORNER) there.add(PIECES[data[i] >> 5]);
    for (const p of PIECES) assert.ok(!(worn & HAS[p]) || there.has(p), `${k}: no ${p}`);
  }
});

// A bird of prey circles some 70 m aside and 40 m up, 100 m ahead: there it must be drawn, however short it is from bill to tail.
test('what flies is seen from as far as it circles', () => {
  for (const k of ['fly buzzard', 'fly eagle', 'fly vulture', 'fly gull']) assert.ok(REACH[1][2] * bigOf(k, models[k][1]) > Math.hypot(100, 70, 40), k);
  assert.ok(REACH[1][2] * bigOf('duck', models.duck[1]) > 60);
});

test('their faces look outward, and every corner has a paint, a joint and a normal of length 1', () => {
  for (const k of SHAPES) for (const { data } of models[k]) {
    let volume = 0;
    for (let i = 0; i < data.length; i += 3 * CORNER) {
      const [a, b, c] = [0, 1, 2].map(j => data.subarray(i + j * CORNER, i + j * CORNER + 3));
      volume += a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
    }
    assert.ok(volume > 0, `${k} is inside out`);
    for (let i = 0; i < data.length; i += CORNER) {
      assert.ok(Math.abs(Math.hypot(data[i + 3], data[i + 4], data[i + 5]) - 1) < 1e-3, `${k}: a normal`);
      assert.ok(data[i + 6] % 32 < (FOLK.includes(k) ? folk.PAINTS : PAINTS).length && data[i + 6] >> 5 < (FOLK.includes(k) ? PIECES : JOINTS).length, `${k}: its paint`);
    }
  }
});

test('a head let down has its nose at the grass, not under it', () => {
  for (const k of ['cow', 'sheep', 'goat', 'horse', 'deer', 'pig', 'goose', 'marmot']) {
    const { data, head: [y, z, down, longer] } = models[k][0], joint = JOINTS.indexOf('head');
    let low = Infinity;
    for (let i = 0; i < data.length; i += CORNER) if (data[i + 6] >> 5 === joint) {
      const [a, b] = [(data[i + 1] - y) * (1 + longer), (data[i + 2] - z) * (1 + longer)];
      low = Math.min(low, z - Math.sin(down) * a + Math.cos(down) * b);
    }
    assert.ok(low > -0.12 && low < 0.14, `${k}: its nose ${low.toFixed(2)} m up`);
  }
});
