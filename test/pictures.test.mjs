// The pictures the 3D world paints itself (docs/world3d.md, "Pictures"):
// that everything has one, and what of them is plain numbers. Whether they
// paint, and in the right colours, test/ui/pictures.mjs sees in a browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { MATERIALS, SHEETS } from '../web/js/engine/scenery.js';
import { DEFAULTS, TIMES, WEATHERS, lightOf, skyOf } from '../web/js/engine/sky.js';
import { FRONTS } from '../web/js/engine/things.js';
import { LEAVES } from '../web/js/view/leaves.js';
import { BARKS, GROUNDS, KITS, WALLS, WIDE } from '../web/js/view/paintings.js';
import { KINDS, UNITS, picturesOf } from '../web/js/view/pictures.js';
import { KIT } from '../web/js/view/body3d.js';
import { GROUND_FS } from '../web/js/view/shaders/ground.js';
import { SURFACES, weather } from '../web/js/view/signs3d.js';

// Each material, front, kit and sheet has its painting, and no painting is of nothing.
test('everything the world is made of has a painting', () => {
  for (const [what, list, of] of [['ground', MATERIALS, GROUNDS], ['fronts', FRONTS, WALLS], ['kit', KIT, KITS], ['sheets', SHEETS, { ...LEAVES, ...BARKS }]]) {
    assert.deepEqual(Object.keys(of).sort(), list.map(m => m.name).sort(), what);
    for (const [name, p] of Object.entries(of)) assert.ok(p.draw || /vec4 paint\(vec2 u\)/.test(p.glsl), `${name}: how it is painted`);
  }
  for (const w of Object.values({ ...WALLS, ...KITS })) assert.ok(w.worn, 'laid over a paint of any colour');
  for (const g of Object.values(GROUNDS)) assert.ok(g.relief > 0 && !g.worn, 'the light shows how high it is');
  assert.deepEqual(Object.keys(WIDE), ['wear', 'clouds'], 'the shaders have the wear as layer 0, the clouds as layer 1');
});

// What can have a photo (paintings.js) is asked for it before a model's picture, and none lies there (make photos) that nothing asks for.
test('each photo is of a painting that asks for it', () => {
  const asked = Object.entries(KINDS).flatMap(([kind, { list, of }]) => list.filter(m => of[m.name].photo).map(m => picturesOf(kind, m)[0]));
  const web = new URL('../web/', import.meta.url);
  assert.ok(asked.length > 10 && asked.every(f => /^photos\/(ground|fronts)\/[a-z_]+\.webp$/.test(f)), String(asked));
  assert.deepEqual(picturesOf('ground', { name: 'asphalt' }), ['photos/ground/asphalt.webp', 'textures/asphalt.webp']);
  assert.deepEqual(picturesOf('ground', { name: 'grass' }), ['textures/grass.webp'], 'without one, a model\'s');
  if (!existsSync(new URL('photos/', web))) return console.log('skip  the photos: none here (make photos)');
  const there = readdirSync(new URL('photos/', web), { recursive: true }).filter(f => f.endsWith('.webp')).map(f => `photos/${f}`);
  for (const f of there) assert.ok(asked.includes(f), `${f} is of nothing`);
  const size = there.reduce((n, f) => n + statSync(new URL(f, web)).size, 0);
  assert.ok(size < 2e6, `all of them together ${(size / 1e6).toFixed(2)} MB`);
});

// Its arrays lie on units of their own, none that the signs (0), the shadows
// (1), the sky (3) or the painter (14, 15) use.
test('each kind of picture has a texture unit of its own', () => {
  const units = Object.values(UNITS);
  assert.equal(new Set(units).size, units.length);
  assert.ok(units.every(u => ![0, 1, 3, 7, 14, 15].includes(u) && u < 16), String(units));
});

// A picture with a bond (setts, slabs) is shifted by whole stones only: by a
// step of its rows and columns, so the shader has one for each that has it.
test('a bond is shifted by whole stones', () => {
  const steps = /const vec4 LAID\[\d+\] = vec4\[\]\((.*)\);/.exec(GROUND_FS)[1].split('vec4').filter(Boolean).map(v => v.match(/[\d.]+/g).slice(0, 2).map(Number));
  MATERIALS.forEach((m, i) => assert.deepEqual(steps[i], GROUNDS[m.name].step || [512, 512], m.name));
  // Rows in half bond lie the same again after two, those not shifted after one.
  const { setts, slabs } = GROUNDS;
  for (const g of [setts, slabs]) {
    const [, across, , rows, bond] = /bricks\(\w+, ivec2\((\d+)(, (\d+))?\), vec2\(S\), ([\d.]+)/.exec(g.glsl);
    assert.deepEqual(g.step, [+across, (rows || across) / (+bond ? 2 : 1)]);
  }
});

// How much of the sky the clouds cover grows from a clear sky to rain, and is
// some at the least: a clear sky has a few.
test('the clouds cover the more of the sky the greyer it is', () => {
  const cover = weather => lightOf({ ...skyOf(DEFAULTS), weather }).clouds.cover;
  assert.ok(cover('clear') > 0.1 && cover('clear') < 0.5);
  assert.ok(cover('clear') < cover('clouds') && cover('clouds') < 0.5 && cover('overcast') > 0.7 && cover('overcast') < cover('rain') && cover('rain') <= 1);
  for (const time of TIMES) for (const w of WEATHERS) assert.ok(lightOf(skyOf({ time, weather: w })).clouds.cover >= 0);
});

// What a sign is worn by is light and dark about 1, so its paint keeps its
// colour, the same each time, and meets itself at its edges.
test('a sign is weathered evenly', () => {
  for (const s of SURFACES) {
    const n = 64, y = weather(s, n), mean = y.reduce((a, v) => a + v, 0) / y.length;
    assert.ok(Math.abs(mean - 1) < 0.05, `${s.name}: ${mean}`);
    assert.ok(y.every(v => v > 0.6 && v < 1.4), `${s.name}: no holes`);
    assert.deepEqual(weather(s, n), y, `${s.name}: the same each time`);
    // As far from the first column to the last as between any two side by side.
    const step = (a, b) => { let d = 0; for (let j = 0; j < n; j++) d += Math.abs(y[j * n + a] - y[j * n + b]); return d / n; };
    const all = Array.from({ length: n - 1 }, (_, i) => step(i, i + 1)), most = Math.max(...all);
    assert.ok(step(n - 1, 0) <= most * 1.3, `${s.name}: its edges meet`);
  }
});
