import test from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../web/js/engine/route.js';
import { Street, choose, panoramax } from '../web/js/view/street.js';
import { ROADS } from './roads.mjs';

const road = R.unpack(ROADS.find(r => r.id === 'oosterschelde'));

test('photos: along the road, looking ahead, from one trip where possible', () => {
  const photos = [];
  for (let d = 0; d < 200; d += 5) {
    const p = R.at(road, 3000 + d);
    const put = (id, o) => photos.push({ id: id + d, lat: p.lat, lon: p.lon, dir: p.dir, pano: false, seq: id, ...o });
    put('good', {});
    put('back', { dir: p.dir + 180 });
    put('field', { lat: p.lat + 0.0004 });
    if (d % 25 === 0) put('other', {});
  }
  const got = choose(road, 3000, 3200, photos);
  assert.ok(got.length >= 15 && got.length <= 17, String(got.length));
  assert.ok(got.slice(1).every(p => p.seq === got[0].seq));
  assert.ok(got.every((p, i) => !i || p.d > got[i - 1].d));
  assert.deepEqual(choose(road, 3000, 3200, photos.filter(p => p.seq === 'back')), []);
});

test('a photo as Panoramax gives it', () => {
  const f = { id: 'x', collection: 'c', geometry: { coordinates: [5.92, 51.83] }, assets: { sd: { href: 'https://panoramax.example/sd.jpg' } },
    providers: [{ name: 'mapcomplete', roles: ['producer'] }, { name: 'Robin', roles: ['producer'] }], properties: { 'view:azimuth': 292, license: 'CC-BY-SA-4.0', 'pers:interior_orientation': { field_of_view: 360 } } };
  assert.deepEqual(panoramax(f), { id: 'x', lat: 51.83, lon: 5.92, dir: 292, pano: true, seq: 'c', url: 'https://panoramax.example/sd.jpg', by: 'Robin / Panoramax, CC-BY-SA-4.0' });
  assert.equal(panoramax({ ...f, assets: { sd: { href: 'http://x' } } }), null);
});

// Who explores takes a turn: the road ahead is another, and the photos of the old one are not shown on it, nor those still on their way.
test('photos: a road that goes another way gets photos of its own', async () => {
  const gl = new Proxy({}, { get: () => () => 0 }), asked = [], was = globalThis.fetch;
  globalThis.fetch = url => new Promise(done => asked.push(() => {
    const [w, s, e, n] = new URL(url).searchParams.get('bbox').split(',').map(Number);
    done({ ok: true, json: async () => ({ features: [{ id: url, geometry: { coordinates: [(w + e) / 2, (s + n) / 2] }, properties: {}, assets: { sd: { href: 'https://x/' } }, providers: [] }] }) });
  }));
  try {
    const road = lon => ({ lat: Array.from({ length: 200 }, (_, i) => 52 + i * 1e-4), lon: Array(200).fill(lon), ele: Array(200).fill(0), n: 200, step: 11.1, total: 2209 });
    const x = new Street({ getContext: () => gl }, {}), all = async () => { for (const f of asked.splice(0)) f(); await new Promise(r => setTimeout(r)); };
    globalThis.Image = class {};
    const route = road(6);
    x.setRoute(route);
    x.update(5);
    await all();
    assert.ok(x.photos.length > 1 && x.photos.every(p => Math.abs(p.lon - 6) < 1e-3));
    x.setRoute(route);
    x.update(5);
    Object.assign(route, road(6.1));
    x.setRoute(route);
    assert.deepEqual(x.photos, []);
    x.update(5);
    await all();
    assert.ok(x.photos.length > 1 && x.photos.every(p => Math.abs(p.lon - 6.1) < 1e-3), JSON.stringify(x.photos.map(p => p.lon)));
  } finally { globalThis.fetch = was; delete globalThis.Image; }
});
