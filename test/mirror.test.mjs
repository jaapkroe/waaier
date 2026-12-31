import test from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../web/js/engine/scenery.js';
import { WATER } from '../web/js/engine/world/land.js';
import { Mirror } from '../web/js/view/mirror.js';
import { near, world } from './small-world.mjs';

// What the water of the 3D world mirrors (view/mirror.js), without a GPU.

const CAM = { x: 3, y: -5, z: 106, ground: 100, yaw: 0.4, pitch: -0.12, zoom: 1 };
const on = (m, p) => { const v = [0, 1, 2, 3].map(r => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]); return [v[0] / v[3], v[1] / v[3], v[2] / v[3], v[3]]; };

// A thing over the water is in the mirror where one looks at its image, as deep under the level as it stands over it; and
// what lies under the level is not in it at all, however near or far.
test('water mirrors what stands over it at the pixel one sees it, and nothing that lies under it', () => {
  const view = S.lens(CAM, 1280, 720), z = 98, under = new Mirror(null).view(view, z), h = view.lift(z);
  near(under.h, h, 1e-9, 'its level');
  for (const far of [12, 60, 900, 20000]) for (const side of [-0.3, 0.1, 0.4]) for (const over of [0.2, 0.02 * far, 0.2 * far]) {
    const x = Math.sin(CAM.yaw + side) * far, y = Math.cos(CAM.yaw + side) * far;
    const seen = on(view.m, [x, y, h - over]), there = on(under.m, [x, y, h + over]);
    near(there[0], seen[0], 1e-3, `${far} m off, x`);
    near(there[1], seen[1], 1e-3, `${far} m off, y`);
    if (Math.abs(seen[1]) < 1) assert.ok(there[2] >= -1 && there[2] <= 1, `${far} m off, ${over} m over it: ${there[2]}`);
    assert.ok(on(under.m, [x, y, h - over])[2] < -1, `${far} m off, ${over} m under it`);
  }
});

// The mirror lies at the water one sees most of: not at one out of sight, nor over the eye; and it stays where it is while
// two are about as large.
test('the mirror lies at the water one sees most of, and does not go to and fro', () => {
  const view = S.lens(CAM, 1280, 720), box = (x, y) => [x - 20, y - 20, 90, x + 20, y + 20, 100], m = new Mirror(null);
  const at = (...waters) => m.height([{ boxes: Float32Array.from(waters.flatMap(w => box(0, w.d))), far: { boxes: waters.map(w => w.seen ?? w.d) },
    waters: Float32Array.from(waters.flatMap((w, i) => [i, w.z, w.m2])) }], view, CAM);
  assert.equal(at(), null, 'no water');
  assert.equal(at({ z: 98, m2: 1600, d: 40, seen: Infinity }), null, 'out of sight');
  assert.equal(at({ z: 120, m2: 1600, d: 40 }), null, 'over the eye');
  assert.equal(at({ z: 98, m2: 20, d: 900 }), null, 'a speck');
  near(at({ z: 98, m2: 1600, d: 40 }, { z: 95, m2: 1600, d: 200 }), 98, 0.01, 'the nearer');
  near(at({ z: 98, m2: 1600, d: 40 }, { z: 97, m2: 1500, d: 40 }), 98, 0.01, 'still that');
  near(at({ z: 98, m2: 100, d: 40 }, { z: 97, m2: 1600, d: 40 }), 97, 0.01, 'now the other');
});

// The build says which of its blocks have water, how high and how much: a lake of 100 by 200 m, 4 m under the road.
test('a world says where its water lies and how high', () => {
  const lake = (x, y) => x > 40 && x < 140 && y > 200 && y < 400;
  const { s } = world({ z: (x, y) => (lake(x, y) ? 96 : 100), land: (x, y) => (lake(x, y) ? WATER : 2) });
  let all = 0;
  for (let i = 0; i < s.waters.length; i += 3) {
    const b = s.boxes.subarray(s.waters[i] * 6, s.waters[i] * 6 + 6);
    near(s.waters[i + 1], 96, 0.5, 'its height');
    assert.ok(b[3] > 40 && b[0] < 140 && b[4] > 200 && b[1] < 400, 'where the lake is');
    all += s.waters[i + 2];
  }
  assert.ok(all > 14000 && all < 20500, `${all} m2`);
  assert.equal(world({ z: () => 100 }).s.waters.length, 0, 'none where there is none');
});

// Nothing is mirrored in water that a hill hides: the GPU says so, some pictures later. It is asked once at a time, and until it has said
// so of any water, or once there is none in sight, the water may show.
test('water that is hidden mirrors nothing, some pictures later', () => {
  let said = null, drawn = 0;
  const gl = new Proxy({ QUERY_RESULT: 1, createQuery: () => ({}), getQueryParameter: (q, what) => (what === 1 ? said : said !== null) }, { get: (o, k) => o[k] ?? (() => {}) });
  const view = S.lens(CAM, 1280, 720), m = new Mirror(gl), box = [-20, 20, 90, 20, 60, 100];
  const at = far => m.height([{ boxes: Float32Array.from(box), far: { boxes: [far] }, waters: Float32Array.of(0, 98, 1600) }], view, CAM);
  const f = { world: { patch: {} }, view, cam: CAM, eye: [0, 0, 106], use() {}, board() { drawn++; } };
  const next = (answer, far = 40) => { said = answer; at(far); m.ask(f); return m.seen; };
  assert.equal(next(null), true, 'not asked yet');
  assert.equal(next(null), true, 'no answer yet');
  assert.equal(drawn, 1, 'and not asked again meanwhile');
  assert.equal(next(false), false, 'hidden');
  assert.equal(next(null), false, 'still, as far as it knows');
  assert.equal(next(true), true, 'it shows');
  assert.equal(next(false), false);
  assert.equal(next(false, Infinity), true, 'out of sight: of the next water nothing is known');
});
