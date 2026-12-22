// What the 3D world draws besides its own meshes: the rider on the bike, the
// trees with their leaves, and the maps the sun's shadows are made with.
import assert from 'node:assert/strict';
import test from 'node:test';
import { BARE, EX, TREES } from '../web/js/engine/scenery.js';
import { lightOf } from '../web/js/engine/sky.js';
import { BONES, BONES_N, KIT, PAINTS, RIDER_CORNER, pose, riderModel } from '../web/js/view/rider3d.js';
import { LAYERS, Shadows } from '../web/js/view/shadows.js';
import { CORNER, model } from '../web/js/view/trees3d.js';

const bone = (m, k) => ({ x: m.slice(k * 16, k * 16 + 3), y: m.slice(k * 16 + 4, k * 16 + 7), z: m.slice(k * 16 + 8, k * 16 + 11), at: m.slice(k * 16 + 12, k * 16 + 15) });
const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
// The corners of the rider's model as they stand: [x, y, z] each.
const stands = (bones, woman) => {
  const m = riderModel(woman), out = [];
  for (let i = 0; i < m.length; i += RIDER_CORNER) {
    const b = bone(bones, m[i + 6]);
    out.push([0, 1, 2].map(c => b.x[c] * m[i] + b.y[c] * m[i + 1] + b.z[c] * m[i + 2] + b.at[c]));
  }
  return out;
};

// A rider, man or woman, is as big as a person on a bike, whole at every
// turn of the cranks, and stands taller than it sits; the wheels stand on
// the road. Each part is of something: skin of skin, the bike of its frame
// and tyres, the helmet and the shoes their paint alone, the rest of the
// rider of cloth.
for (const woman of [false, true]) test(`a ${woman ? 'woman' : 'man'} fits a bike, seated and standing`, () => {
  const m = riderModel(woman), made = new Map(), names = KIT.map(k => k.name);
  const part = k => (['bike', 'front', 'rear', 'cranks'].includes(BONES[k]) ? 'bike' : BONES[k] === 'head' ? 'head' : BONES[k].startsWith('foot') ? 'feet' : 'body');
  assert.equal(m.length % RIDER_CORNER, 0);
  for (let i = 0; i < m.length; i += RIDER_CORNER) {
    assert.ok(Math.abs(Math.hypot(m[i + 3], m[i + 4], m[i + 5]) - 1) < 1e-3, 'normals of 1');
    assert.ok(m[i + 6] < BONES_N && m[i + 7] < PAINTS.length && Number.isInteger(m[i + 8]) && m[i + 8] <= KIT.length);
    const key = `${part(m[i + 6])} ${PAINTS[m[i + 7]]}`;
    made.set(key, new Set([...(made.get(key) || []), names[m[i + 8]] ?? 'paint']));
  }
  const of = Object.fromEntries([...made].map(([key, kits]) => [key, [...kits].sort().join(' ')]));
  assert.deepEqual(of, {
    'bike null': 'paint', // the frame in the rider's colour
    'bike #2b3b44': 'paint', // the saddle, the bars, the fork
    'bike #8d959b': 'paint', // the spokes, the cranks
    'bike #1f262b': 'tyre',
    'head #e0b394': 'skin', // the face
    'head null': 'paint', // the helmet's stripe in the rider's colour
    'head #2b3b44': 'paint',
    'head #f4f4f2': 'paint',
    ...(woman ? { 'head #5b3d28': 'hair' } : {}), // a ponytail
    'body null': 'fabric', // the jersey and its sleeves
    'body #2b3b44': 'fabric', // the shorts, the gloves
    'body #f4f4f2': 'fabric', // a band, the socks
    'body #e0b394': 'skin', // the arms, the legs, the neck
    'feet #f4f4f2': 'paint', // the shoes
  });
  const high = (a, stand) => Math.max(...stands(pose(a, 3, stand, woman), woman).map(p => p[2]));
  for (let a = 0; a < 6.3; a += 0.7) for (const stand of [0, 1]) {
    const bones = pose(a, a * 5, stand, woman), all = stands(bones, woman);
    assert.ok(bones.every(Number.isFinite));
    for (let k = 0; k < BONES_N; k++) {
      const b = bone(bones, k);
      for (const [p, q] of [[b.x, b.y], [b.y, b.z], [b.z, b.x]]) assert.ok(Math.abs(dot(p, q)) < 1e-3, 'bones are square');
      for (const p of [b.x, b.y, b.z]) assert.ok(Math.abs(dot(p, p) - 1) < 1e-3, 'and keep their size');
    }
    assert.ok(Math.abs(Math.min(...all.map(p => p[2]))) < 0.02, 'on the road');
    assert.ok(Math.max(...all.map(p => Math.abs(p[0]))) < 0.4 && Math.max(...all.map(p => Math.abs(p[1]))) < 1.05);
  }
  assert.ok(high(0, 0) > 1.5 && high(0, 0) < 1.8 && high(0, 1) > high(0, 0) + 0.08);
});

// Every kind of tree is some 1 m tall at every distance, its leaves stay
// within reach of it, and it has cards only near by, not at low detail and
// not when it is bare (BARE in winter).
test('trees have leaves near by, of one size with the tree behind them', () => {
  for (const kind of TREES) for (const bare of BARE.includes(kind) ? [false, true] : [false]) {
    const full = model(kind, false, 1, bare), far = model(kind, true, 1, bare), low = model(kind, false, 0, bare);
    assert.ok(!full.cards.length === bare && !far.cards.length && !low.cards.length, kind);
    assert.ok(far.core.length < full.core.length);
    const top = m => { let t = 0; for (let i = 0; i < m.length; i += CORNER) t = Math.max(t, m[i + 2] + (m[i + 11] < 0 ? 0 : m[i + 10])); return t; };
    for (const m of [full.core, ...(bare ? [] : [full.cards]), far.core]) {
      assert.ok(m.every(Number.isFinite));
      assert.ok(top(m) > 0.75 && top(m) < 1.25, `${kind}: ${top(m)}`);
      for (let i = 0; i < m.length; i += CORNER) assert.ok(Math.hypot(m[i + 4], m[i + 5], m[i + 6]) < 1.1);
    }
    assert.deepEqual(model(kind, false, 1, bare), full, 'the same each time');
  }
});

// What lies behind each other for the sun is at one spot of its map, the
// nearer to the sun the less deep; and what stands still is drawn again only
// when the camera has come some way, the riders every time.
test('the sun’s maps', () => {
  const gl = new Proxy({}, { get: (t, k) => (k === k.toUpperCase() ? 1 : () => ({})) });
  const sun = lightOf({ season: 'autumn', time: 'evening', weather: 'clear', lat: 52 }).sun;
  const s = new Shadows(gl, sun), drawn = [];
  const cam = (x, y) => ({ x, y, z: 102.4, ground: 100, yaw: 0.7, pitch: 0 });
  const go = (x, y, key = 'a') => { drawn.length = 0; s.frame(cam(x, y), key, k => drawn.push(k)); return drawn.join(); };
  const all = LAYERS.map((_, k) => k).join();
  assert.equal(go(0, 0), all);
  assert.equal(go(1, 1), '0');
  assert.equal(go(1, 1, 'b'), all);
  assert.match(go(20, 20), /^0,1/);
  const seen = (k, p) => [0, 1, 2].map(i => dot([0, 1, 2].map(c => s.matrices[k * 16 + c * 4 + i]), p) + s.matrices[k * 16 + 12 + i]);
  const p = [6, 9, -2.4 * 1]; // from the camera, on the road ahead
  for (const k of LAYERS.keys()) {
    const a = seen(k, p), b = seen(k, p.map((v, i) => v + sun[i] * 5));
    assert.ok(Math.abs(a[0] - b[0]) < 1e-4 && Math.abs(a[1] - b[1]) < 1e-4 && b[2] < a[2] - 1e-3);
    assert.ok(a.every(v => v > 0 && v < 1), `in layer ${k}`);
  }
  assert.ok(EX > 1);
});
