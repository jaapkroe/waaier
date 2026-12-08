import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as R from '../web/js/engine/route.js';
import { choose, panoramax } from '../web/js/view/street.js';

const road = R.unpack(JSON.parse(readFileSync(new URL('../web/routes.json', import.meta.url))).find(r => r.id === 'zeeland'));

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
