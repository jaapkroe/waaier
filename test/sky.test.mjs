import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as K from '../web/js/engine/sky.js';

const day = (y, m, d) => new Date(y, m - 1, d, 12);

test('the season by the months, the other way round south of the equator', () => {
  const at = (m, lat) => K.seasonAt(day(2026, m, 15), lat);
  assert.deepEqual([12, 1, 2, 3, 5, 6, 8, 9, 11].map(m => at(m, 52)),
    ['winter', 'winter', 'winter', 'spring', 'spring', 'summer', 'summer', 'autumn', 'autumn']);
  assert.deepEqual([12, 3, 6, 9].map(m => at(m, -34)), ['summer', 'autumn', 'winter', 'spring']);
  assert.equal(at(7, 0.5), 'summer', 'on the equator: by the north');
});

test('a ride’s sky: what the plan names, else today’s season where the route lies, by day, clear', () => {
  const dec = day(2026, 12, 15);
  assert.deepEqual(K.skyOf(undefined, 52, dec), { season: 'winter', time: 'day', weather: 'clear', lat: 52 });
  assert.deepEqual(K.skyOf(undefined, -33.9, dec), { season: 'summer', time: 'day', weather: 'clear', lat: -33.9 });
  assert.deepEqual(K.skyOf({ season: 'autumn', weather: 'rain' }, 45, dec), { season: 'autumn', time: 'day', weather: 'rain', lat: 45 });
  // What is not of its kind counts for nothing: as now.
  assert.deepEqual(K.skyOf({ season: 'monsoon', time: 'night' }, 52, dec), { season: 'winter', time: 'day', weather: 'clear', lat: 52 });
  assert.equal(K.skyOf(undefined, NaN, dec).lat, 52, 'the open road: the Netherlands');
});

test('a plan keeps only what is not as now, so a season left alone follows the calendar', () => {
  const dec = day(2026, 12, 15);
  assert.equal(K.keep({ season: 'winter', time: 'day', weather: 'clear' }, 52, dec), undefined);
  assert.deepEqual(K.keep({ season: 'winter', time: 'evening', weather: 'fog' }, 52, dec), { time: 'evening', weather: 'fog' });
  assert.deepEqual(K.keep({ season: 'winter', time: 'day', weather: 'clear' }, -34, dec), { season: 'winter' }, 'winter in December is chosen in the south');
  for (const ok of [undefined, {}, { season: 'spring' }, { time: 'morning', weather: 'rain' }]) assert.ok(K.valid(ok), JSON.stringify(ok));
  for (const bad of [null, 'winter', [], { season: 'x' }, { night: true }, { weather: 1 }]) assert.ok(!K.valid(bad), JSON.stringify(bad));
});

test('the light: low and warm in the evening, grey and from above under clouds, short sight in fog, wet in the rain', () => {
  const L = (time, weather, season = 'summer', lat = 52) => K.lightOf({ season, time, weather, lat });
  const day0 = L('day', 'clear'), eve = L('evening', 'clear'), morn = L('morning', 'clear'), grey = L('day', 'clouds'), fog = L('day', 'fog'), rain = L('day', 'rain');
  // A clear summer's day is the light the world was made in.
  assert.deepEqual(day0.tint, [1, 1, 1]);
  assert.ok(Math.abs(K.shade(day0)(0, 0, 1) - 0.9785) < 0.001);
  assert.ok(eve.sun[2] < 0.25 && eve.sun[0] < -0.8, 'the evening sun low in the west');
  assert.ok(morn.sun[2] < 0.3 && morn.sun[0] > 0.8, 'the morning sun low in the east');
  assert.ok(K.lightOf({ season: 'winter', time: 'day', weather: 'clear', lat: 52 }).sun[2] < day0.sun[2], 'lower in winter');
  assert.ok(day0.sun[1] < 0 && K.lightOf({ season: 'summer', time: 'day', weather: 'clear', lat: -34 }).sun[1] > 0, 'by the south in the north, by the north in the south');
  assert.ok(eve.tint[0] > eve.tint[2], 'warm');
  assert.ok(grey.sun[2] > 0.85 && grey.amb > day0.amb, 'under clouds: from above, softer');
  assert.ok(fog.far < 300 && rain.far < 2000 && day0.far === Infinity);
  assert.ok(rain.rain && rain.wet && !day0.rain && fog.fog);
  assert.ok(rain.tint.every(v => v < 0.85), 'rain is darker');
  // Flat ground nearly as light at every hour.
  for (const x of [morn, eve, grey, fog]) assert.ok(Math.abs(K.shade(x)(0, 0, 1) - 0.9785) < 0.2);
  // A colour in the light: tinted, and greyer under clouds.
  assert.deepEqual(K.tone(day0, [100, 150, 200]), [100, 150, 200]);
  const g = K.tone(grey, [100, 150, 200]);
  assert.ok(g[2] - g[0] < 100, 'less colour');
});

test('snow lies from its line: low in winter in the Alps, high in summer, never low in the tropics', () => {
  assert.equal(K.snowLine('winter', 45), 1200);
  assert.ok(K.snowLine('winter', 47.8) < 1178, 'the top of the Ballon d’Alsace in winter');
  assert.ok(K.snowLine('summer', 45) > 2500 && K.snowLine('autumn', 45) > 1850, 'the Alpe’s top is bare then');
  assert.ok(K.snowLine('spring', 45) < 1850);
  assert.ok(K.snowLine('winter', 5) > 4000);
  assert.equal(K.seasonal(5), 0);
  assert.equal(K.seasonal(50), 1);
});

test('in fog the drawn road fades what stands in it by how far it is: the bare trees of winter too', async () => {
  globalThis.devicePixelRatio ??= 1;
  const { World } = await import('../web/js/view/world.js');
  const { unpack } = await import('../web/js/engine/route.js');
  const route = unpack(JSON.parse(readFileSync(new URL('../web/roads/zevenheuvelen.json', import.meta.url), 'utf8')));
  for (const season of K.SEASONS) {
    // A canvas that keeps what is painted: its alpha, and whether it is of a
    // gradient. The last of those is the fog's veil; after it what stands in it.
    const painted = [];
    const ctx = new Proxy({ globalAlpha: 1, fillStyle: '' }, {
      get(o, k) {
        if (k in o) return o[k];
        if (k === 'createLinearGradient') return () => ({ addColorStop() {} });
        if (k === 'measureText') return () => ({ width: 10 });
        if (['fill', 'fillRect', 'stroke'].includes(k)) return () => painted.push([k !== 'stroke' && typeof o.fillStyle === 'object', o.globalAlpha]);
        return () => {};
      },
      set(o, k, v) { o[k] = v; return true; },
    });
    const w = new World({ clientWidth: 800, clientHeight: 500, getContext: () => ctx });
    w.setSky(K.skyOf({ season, weather: 'fog' }, 51.8));
    w.draw({ route, d: 3000, riders: [], dt: 0.03 });
    const veil = painted.findLastIndex(([grad]) => grad), standing = painted.slice(veil + 1).map(([, a]) => a);
    assert.ok(standing.length > 30 && standing.every(a => a < 0.95), `${season}: ${standing.filter(a => a >= 0.95).length} of ${standing.length} not faded`);
  }
});
