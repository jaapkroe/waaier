import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { FITS } from '../web/js/engine/fittings.js';
import * as S from '../web/js/engine/scenery.js';
import * as R from '../web/js/engine/route.js';
import { ready } from '../web/js/view/human.js';
import { indexed } from '../web/js/view/indexed.js';
import { RIDER_CORNER, riderModel } from '../web/js/view/body3d.js';
import { CORNER, model } from '../web/js/view/trees3d.js';
import { ALPE, NIJMEGEN, ROADS, SCHAUINSLAND, WOODS, leg } from './roads.mjs';

await ready(async () => readFileSync(new URL('../web/riders/body.bin', import.meta.url)));

// Of a long lap one stretch: the climb to the Alpe d'Huez, the town of Nijmegen, the climb of the Schauinsland, the woods of the Veluwezoom.
const LEGS = { huez: ALPE, freiburg: SCHAUINSLAND, groesbeek: NIJMEGEN, veluwezoom: WOODS };
const has = id => existsSync(new URL(`../web/worlds/${id}.bin`, import.meta.url));

// A picture has no more triangles than its level of detail may (LEVELS' tris)
// at nine of ten spots, and nowhere a tenth more: on a climb with a view, in a
// town and in a wood, in winter too, when the trees show their boughs, 40 spots along each, on a wide screen, which sees the most. Without the riders
// and who is along the road, and without the sun's maps. As the ride has it: of a route over 10 km with all the stretches held there.
for (const [id, detail, season = 'summer'] of [['huez', 0], ['veluwezoom', 0], ['huez', 1], ['groesbeek', 1], ['veluwezoom', 1], ['freiburg', 1, 'winter'], ['groesbeek', 2]]) {
  test(`${id} at the ${S.DETAIL[detail]} detail in ${season} keeps within its triangles`, has(id) ? {} : { skip: `no world of ${id}: make worlds` }, () => {
    const b = gunzipSync(readFileSync(new URL(`../web/worlds/${id}.bin`, import.meta.url))), whole = R.unpack(ROADS.find(r => r.id === id));
    const all = () => { const o = { world: S.decode(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), route: whole }; return LEGS[id] ? leg(o, ...LEGS[id]) : o; };
    const world = () => all().world, { route } = all(), sky = { season, lat: route.lat[0] };
    const held = new S.Held(S.stretched([{ from: 0, to: Infinity }], route.total, route.loop), route);
    const parts = held.pieces.map((p, k) => S.build(p.cut ? S.crop(world(), route, [p.from, p.to]) : world(), route, { detail, sky, ...held.share(k) })), [w] = parts, place = S.placer(route, w.lat0, w.lon0);
    const models = Object.fromEntries([...S.TREES, ...S.PLANTS].map(kind => [kind, [...S.THIN.keys()].map(level => model(kind, level, detail, w.uses.bare.includes(kind)).length / CORNER / 3)]));
    let most = [0], draws = 0;
    const each = [];
    for (let i = 0; i < 40; i++) {
      const d = ((i + 0.5) / 40) * route.total, { at, own, want } = held.at(d), cam = S.camera(place, d, S.pathAt(parts[own], route, d, 0.75)), view = S.lens(cam, 1280, 800), of = {};
      let n = 0;
      for (const k of want) {
        S.look(parts[k], view, cam);
        for (const [kind, v] of Object.entries(S.trianglesOf(parts[k], detail, cam, models, Math.atan2(1280, 2 * view.F), k === at))) of[kind] = (of[kind] || 0) + v;
        n += [...S.KINDS, 'deco', ...FITS].reduce((t, kind) => t + [...S.inSight(parts[k], kind, ...S.reachOf(kind, detail))].length, 0);
      }
      if (S.LEVELS[detail].lawn) of.lawn = S.ringsOf(detail).reduce((out, ring) => S.tufts(ring, cam, Math.atan2(1280, 2 * view.F), out), { a: new Float32Array(0), n: 0 }).n / 4 * S.BLADES * S.BLADE_TRIS;
      const all = Object.values(of).reduce((a, v) => a + v, 0);
      each.push(all);
      if (all > most[0]) most = [all, d, of];
      draws = Math.max(draws, n);
    }
    const p90 = each.sort((a, b) => a - b)[Math.floor(0.9 * each.length)];
    assert.ok(p90 <= S.LEVELS[detail].tris, `${Math.round(p90)} at one of ten spots, of at most ${S.LEVELS[detail].tris}`);
    assert.ok(most[0] <= S.LEVELS[detail].tris * 1.1, `${Math.round(most[0])} at ${Math.round(most[1])} m, of at most ${S.LEVELS[detail].tris}: ${JSON.stringify(most[2])}`);
    assert.ok(draws <= 120, `${draws} draws of the ground, the roads and the houses`);
  });
}

// What lies in a block is drawn with it, so nothing long lies in one whole
// (a hedge, a stream, a railway): a kilometre of it is cut to its blocks.
test('a line of the map is cut to the blocks it goes through', () => {
  const W = { near: { cell: 10 } };
  S.cutBlocks(W);
  const line = Array.from({ length: 401 }, (_, i) => [100 + i * 4, 50 + i, 7]), parts = W.cut(line);
  assert.equal(parts.length, 7);
  assert.deepEqual(parts.flatMap((p, k) => (k ? p.slice(1) : p)), line, 'each goes on where the one before ends');
  for (const p of parts) for (const c of [0, 1]) assert.ok(Math.max(...p.map(q => q[c])) - Math.min(...p.map(q => q[c])) <= 320 + 4);
  assert.deepEqual(W.cut(line.slice(0, 2)), [line.slice(0, 2)]);
});

test('a model’s corners are each there once, and its triangles are the same', () => {
  for (const [data, size] of [[riderModel(false, true), RIDER_CORNER], [model('broad'), CORNER], [model('fir'), CORNER]]) {
    const { data: own, idx } = indexed(data, size), n = data.length / size;
    assert.equal(idx.length, n);
    assert.ok(own.length / size <= n * 0.9, `${own.length / size} of ${n} corners`);
    for (let i = 0; i < n; i++) for (let k = 0; k < size; k++) if (own[idx[i] * size + k] !== data[i * size + k]) assert.fail(`corner ${i}`);
    assert.equal(new Set(Array.from({ length: own.length / size }, (_, i) => own.subarray(i * size, (i + 1) * size).join())).size, own.length / size, 'none twice');
  }
});

// The lawn's tufts stand where they stand, wherever the camera looks from: none twice, all in its reach and none behind it; and as it goes
// on, those in sight of both places are the same.
test('the lawn grows on one grid over the land', () => {
  const cam = { x: 1000.3, y: -250.7, yaw: 0.6 }, half = 0.6, key = (a, i) => [a[i], a[i + 1]].map(v => v.toFixed(3)).join();
  const all = (ring, c) => { const { a, n } = S.tufts(ring, c, half, { a: new Float32Array(0), n: 0 }); return new Map(Array.from({ length: n / 4 }, (_, i) => [key(a, i * 4), a[i * 4 + 3]])); };
  for (const detail of [1, 2]) for (const ring of S.ringsOf(detail)) {
    const { a, n } = S.tufts(ring, cam, half, { a: new Float32Array(0), n: 0 }), here = all(ring, cam);
    assert.ok(n > 400, `${n / 4} tufts`);
    assert.equal(here.size, n / 4, 'none twice');
    for (let i = 0; i < n; i += 4) {
      const dx = a[i] - cam.x, dy = a[i + 1] - cam.y, d = Math.hypot(dx, dy);
      assert.ok(d <= ring.to + S.GOES + 0.01 && (d < 1.5 || dx * Math.sin(cam.yaw) + dy * Math.cos(cam.yaw) > 0), `${d} m off`);
    }
    const on = all(ring, { ...cam, x: cam.x + 1.1, y: cam.y + 1.7 }), both = [...on].filter(([k]) => here.has(k));
    assert.ok(both.length > on.size / 2, `${both.length} of ${on.size}`);
    for (const [k, own] of both) assert.equal(own, here.get(k));
  }
  assert.equal(S.ringsOf(0).length, 0, 'none at the low detail');
});

test('a device starts at the level it can draw', () => {
  assert.equal(S.startLevel(), 1, 'one that says nothing');
  assert.equal(S.startLevel({ touch: true, cores: 6 }), 1, 'an iPhone, which keeps its memory to itself');
  assert.equal(S.startLevel({ touch: true, cores: 8, memory: 3 }), 0, 'an old phone');
  assert.equal(S.startLevel({ touch: true, cores: 2, memory: 4 }), 0);
  for (const gpu of ['ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)', 'ANGLE (AMD, AMD Radeon RX 6700 XT Direct3D11)', 'ANGLE (Apple, ANGLE Metal Renderer: Apple M3 Pro, Unspecified Version)', 'ANGLE (Intel, Intel(R) Arc(TM) A770 Graphics Direct3D11)']) {
    assert.equal(S.startLevel({ gpu, cores: 12 }), 2, gpu);
    assert.equal(S.startLevel({ gpu, touch: true }), 1, 'a tablet has it for an hour in the hand');
  }
  for (const gpu of ['ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11)', 'ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)', 'ANGLE (AMD, AMD Radeon(TM) Graphics Direct3D11)', 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)', 'Apple GPU', 'ANGLE (Intel, Intel(R) Arc(TM) Graphics Direct3D11)']) {
    assert.equal(S.startLevel({ gpu, cores: 8 }), 1, gpu);
  }
});
