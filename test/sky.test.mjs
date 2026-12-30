import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import * as K from '../web/js/engine/sky.js';

test('a ride’s sky: what the plan names, else summer, by day, clear, wherever the route lies', () => {
  assert.deepEqual(K.skyOf(undefined, 52), { season: 'summer', time: 'day', weather: 'clear', lat: 52 });
  assert.deepEqual(K.skyOf(undefined, -33.9), { season: 'summer', time: 'day', weather: 'clear', lat: -33.9 });
  assert.deepEqual(K.skyOf({ season: 'autumn', weather: 'rain' }, 45), { season: 'autumn', time: 'day', weather: 'rain', lat: 45 });
  // What is not of its kind counts for nothing: as at first.
  assert.deepEqual(K.skyOf({ season: 'monsoon', time: 'night' }, 52), { season: 'summer', time: 'day', weather: 'clear', lat: 52 });
  assert.equal(K.skyOf(undefined, NaN).lat, 52, 'the open road: the Netherlands');
});

test('a plan keeps only what is not as at first', () => {
  assert.equal(K.keep({ season: 'summer', time: 'day', weather: 'clear' }), undefined);
  assert.deepEqual(K.keep({ season: 'summer', time: 'evening', weather: 'fog' }), { time: 'evening', weather: 'fog' });
  assert.deepEqual(K.keep({ season: 'winter', time: 'day', weather: 'clear' }), { season: 'winter' });
  for (const ok of [undefined, {}, { season: 'spring' }, { time: 'morning', weather: 'rain' }]) assert.ok(K.valid(ok), JSON.stringify(ok));
  for (const bad of [null, 'winter', [], { season: 'x' }, { night: true }, { weather: 1 }]) assert.ok(!K.valid(bad), JSON.stringify(bad));
});

test('the light: low and warm in the evening, grey and from above when overcast, short sight in fog, wet in the rain, far off blue when clear', () => {
  const L = (time, weather, season = 'summer', lat = 52) => K.lightOf({ season, time, weather, lat });
  const day0 = L('day', 'clear'), eve = L('evening', 'clear'), morn = L('morning', 'clear'), grey = L('day', 'overcast'), broken = L('day', 'clouds'), fog = L('day', 'fog'), rain = L('day', 'rain');
  // A clear summer's day is the light the world was made in.
  assert.deepEqual(day0.tint, [1, 1, 1]);
  // Flat ground in the sun then has its own colour, a tenth lighter, also graded: the tables' colours are what a photo shows of it, over
  // sun and shade. In the shade of that sun it is some two fifths as light, as on a photo.
  for (const c of [[0.49, 0.54, 0.29], [0.49, 0.48, 0.46]]) {
    const seen = K.graded(day0.grade, K.soft(K.shade(day0, [0, 0, 1]).map((v, i) => v * c[i])));
    assert.ok(seen.every((v, i) => Math.abs(v / c[i] - 1.09) < 0.09), `${c} is seen as ${seen.map(v => v.toFixed(2))}`);
    const y = v => K.LUMA.reduce((a, k, i) => a + k * v[i], 0), dark = K.graded(day0.grade, K.soft(K.shade(day0, [0, 0, 1], 0).map((v, i) => v * c[i])));
    assert.ok(y(dark) / y(seen) > 0.34 && y(dark) / y(seen) < 0.48, `in the shade ${(y(dark) / y(seen)).toFixed(2)}`);
  }
  assert.ok(eve.sun[2] < 0.25 && eve.sun[0] < -0.8, 'the evening sun low in the west');
  assert.ok(morn.sun[2] < 0.3 && morn.sun[0] > 0.8, 'the morning sun low in the east');
  assert.ok(K.lightOf({ season: 'winter', time: 'day', weather: 'clear', lat: 52 }).sun[2] < day0.sun[2], 'lower in winter');
  assert.ok(day0.sun[1] < 0 && K.lightOf({ season: 'summer', time: 'day', weather: 'clear', lat: -34 }).sun[1] > 0, 'by the south in the north, by the north in the south');
  assert.ok(eve.tint[0] > eve.tint[2], 'warm');
  // Overcast the sun stands where it did, but hardly any of it comes through: a wall in the sun is as light as one in the shade.
  const wall = (x, k) => K.shade(x, [k * x.sun[0], k * x.sun[1], 0].map(v => v / Math.hypot(x.sun[0], x.sun[1])))[1];
  assert.deepEqual(grey.sun, day0.sun);
  assert.ok(wall(day0, 1) > 1.5 * wall(day0, -1) && wall(grey, 1) < 1.2 * wall(grey, -1) && wall(rain, 1) === wall(rain, -1), 'the sun');
  // Broken cloud: the sun out as on a clear day, its shadows as dark, and its colours nearly those.
  assert.ok(broken.shine > 0.9 && wall(broken, 1) > 1.4 * wall(broken, -1) && broken.clouds.cover > day0.clouds.cover && broken.clouds.cover < grey.clouds.cover - 0.2, 'broken cloud');
  assert.ok(broken.top[2] - broken.top[0] > 0.7 * (day0.top[2] - day0.top[0]) && broken.top[2] - broken.top[0] > 2 * (grey.top[2] - grey.top[0]), 'blue between');
  assert.ok(K.shade(day0, [0, 0, 1])[1] > K.shade(day0, [0, 0, -1])[1] && K.shade(grey, [0, 0, 1])[1] > K.shade(grey, [0, 0, -1])[1], 'more light from above than from below');
  assert.ok(fog.far < 300 && rain.far < 2000 && day0.far === Infinity);
  // Where one sees 240 m no cloud shows, dark over a pale hill: the sky is as light as the fog.
  assert.ok(fog.clouds.cover === 0 && [0, 1, 2].every(i => fog.haze[i] - fog.top[i] < 0.12), 'fog hides the clouds');
  // Clear air dims blue more than green, and green more than red; fog's droplets all nearly alike.
  assert.ok(day0.air[0] < day0.air[1] && day0.air[1] < day0.air[2] && day0.air[1] === 1, 'clear air');
  assert.ok(fog.air[2] - fog.air[0] < 0.1 * (day0.air[2] - day0.air[0]), 'fog');
  assert.ok(rain.rain && rain.wet && !day0.rain && fog.fog);
  // Flat ground darker than at noon at every other hour and weather, but not by much: the eye goes along.
  for (const x of [morn, eve, broken, grey, fog, rain]) assert.ok(K.shade(x, [0, 0, 1])[1] < 1.02 * 1.1 && K.shade(x, [0, 0, 1])[1] > 0.75, `${K.shade(x, [0, 0, 1])}`);
});

// Weather that changes (a plan's `changing`): from its seed alone, so the same on every phone; from clear by cloudy and
// overcast to a shower within some twenty minutes, and dry and clear again; never a leap. What is in the plan's sky
// stays of the kinds an app of before knows.
test('weather that changes: the same course for a seed, easing from clear to a shower and back', () => {
  const sky = K.skyOf({ season: 'autumn', time: 'evening', weather: 'clouds' }, 45), NEXT = { clear: ['clouds'], clouds: ['clear', 'overcast'], overcast: ['rain'], rain: ['clouds'] };
  const seeds = [1, 2, 77, 123456, K.COURSES - 1], rainy = [];
  for (const seed of seeds) {
    let was = null, first = 0, dry = 0;
    const seen = new Set();
    for (let s = 0; s < 5400; s += 4) {
      const now = K.skyNow(sky, seed, s), L = K.lightOf(now);
      assert.deepEqual(K.skyNow(sky, seed, s), now);
      assert.deepEqual([now.season, now.time, now.lat], ['autumn', 'evening', 45]);
      assert.ok(NEXT[now.weather].includes(now.to) && now.k >= 0 && now.k <= 1 && now.rain >= 0 && now.rain <= 1 && now.wet >= now.rain * 0.4 && now.wet <= 1, JSON.stringify(now));
      assert.ok(Object.values(L).flat().every(v => typeof v === 'object' || Number.isFinite(v) || v === Infinity), JSON.stringify(L));
      seen.add(now.weather);
      if (now.rain > 0.1) first ||= s; else if (first && now.wet === 0) dry ||= s;
      // Rain falls from a grey sky.
      if (now.rain > 0.1) assert.ok(L.clouds.grey > 0.5 && L.shine < 0.5, `${seed} ${s}: ${JSON.stringify(now)}`);
      // In four seconds nothing changes by more than an eye would hardly see.
      if (was) for (const [a, b] of [[L.shine, was.shine], [L.wet, was.wet], [L.rain, was.rain], [L.clouds.cover, was.clouds.cover], [1 / L.far, 1 / was.far], ...['top', 'low', 'haze', 'sunlight', 'skylight', 'grade'].flatMap(k => L[k].map((v, i) => [v, was[k][i]]))]) {
        assert.ok(Math.abs(a - b) < 0.11, `${seed} at ${s} s: ${b} to ${a}`);
      }
      was = L;
    }
    assert.equal(K.skyNow(sky, seed, 0).weather, 'clear');
    assert.equal(seen.size, 4);
    assert.ok(first > 9 * 60 && first < 24 * 60, `the first rain after ${(first / 60).toFixed(1)} min`);
    assert.ok(dry > first && dry < first + 25 * 60, `dry again after ${(dry / 60).toFixed(1)} min`);
    rainy.push(first);
  }
  assert.equal(new Set(rainy).size, seeds.length, 'each seed its own');
  // At a stage's end it is wholly the next one's.
  const L = K.lightOf({ ...sky, weather: 'clear', to: 'clouds', k: 1 }), to = K.lightOf(sky);
  for (const k of ['top', 'sunlight', 'grade']) L[k].forEach((v, i) => assert.ok(Math.abs(v - to[k][i]) < 1e-9, k));
  assert.equal(K.skyPicture(K.skyNow(sky, 1, 0)), '', 'under the painted sky');
  // The plan: a seed, or none; another ride another course.
  for (const ok of [undefined, 1, K.course(), K.COURSES - 1]) assert.ok(K.validCourse(ok), String(ok));
  for (const bad of [0, -1, 1.5, NaN, K.COURSES, '7', true, null]) assert.ok(!K.validCourse(bad), String(bad));
  const plan = { mode: 'ride', route: 'alpe', sky: { weather: 'clouds' }, changing: 7 };
  assert.ok(K.validCourse(K.anew(plan).changing) && K.anew(plan).changing !== 7);
  assert.deepEqual({ ...K.anew(plan), changing: 7 }, plan);
  assert.equal(K.anew(K.DEFAULTS), K.DEFAULTS);
});

// A wind of the plan: from another side each ride where that is chosen, else as it is.
test('a wind from any side is drawn anew for each ride, one from a side of one’s own stays', () => {
  const plan = { mode: 'ride', route: 'alpe', wind: { bft: 5, from: 45, any: true } }, drawn = new Set();
  for (let i = 0; i < 200; i++) {
    const { wind, ...rest } = K.anew(plan);
    assert.ok(K.validWind(wind) && wind.bft === 5 && wind.any && K.WAYS.includes(wind.from));
    assert.deepEqual(rest, { mode: 'ride', route: 'alpe' });
    drawn.add(wind.from);
  }
  assert.equal(drawn.size, 8, 'all of them come');
  const mine = { ...plan, wind: { bft: 3, from: 45 } };
  assert.equal(K.anew(mine), mine);
});

test('the sun by day stands as high as at noon where the route lies: high all year in the tropics, low in a Dutch winter, high in summer in the south too', () => {
  // How high it stands (degrees) and whether to the north, on a clear day.
  const sun = (season, lat, time = 'day') => K.lightOf({ season, time, weather: 'clear', lat }).sun;
  const high = (season, lat, time) => (Math.asin(sun(season, lat, time)[2]) * 180) / Math.PI;
  // 48 to 49° (TOP in sky.js): 48° only in Rio's winter, at the tropic.
  for (const [name, lat] of [['Bogotá', 4.668], ['Kigali', -1.96], ['Rio', -22.97]]) {
    for (const season of K.SEASONS) assert.ok(high(season, lat) > 48, `${name} in ${season}: ${high(season, lat).toFixed(1)}°`);
  }
  // At 52° N low in winter, high in summer, between them in spring and autumn.
  assert.ok(high('winter', 52) < 20 && high('summer', 52) > 45, `${high('winter', 52)}°, ${high('summer', 52)}°`);
  assert.ok(high('winter', 52) < high('autumn', 52) && high('autumn', 52) < high('spring', 52) && high('spring', 52) <= high('summer', 52));
  // Summer's sun is the high one, in the south too.
  assert.ok(high('summer', -34) > high('winter', -34) + 10, `Cape Town: ${high('summer', -34)}° in summer, ${high('winter', -34)}° in winter`);
  assert.ok(high('summer', 52) > high('winter', 52) + 25);
  assert.ok(high('winter', 4.668) > 45 && high('winter', -1.96) > 45, 'no low winter sun in Bogotá, nor in Kigali');
  // Never higher than on a Dutch summer's afternoon, the light the colours were made in.
  for (const lat of [52, 45, 4.668, -1.96, -22.97, -34]) for (const season of K.SEASONS) assert.ok(high(season, lat) <= 49 + 1e-9);
  // To the south in the north, to the north beyond the tropic in the south,
  // and in the tropics to where the sun stands overhead: north in June.
  const north = (season, lat) => sun(season, lat)[1] > 0;
  assert.ok(K.SEASONS.every(s => !north(s, 52) && north(s, -34)));
  assert.ok(north('summer', 4.668) && !north('winter', 4.668), 'Bogotá');
  assert.ok(north('winter', -1.96) && !north('summer', -1.96), 'Kigali');
  // Morning and evening keep their low sun under a high noon one, from the east and the west.
  assert.ok(Math.abs(high('winter', 4.668, 'morning') - 14) < 1e-9 && Math.abs(high('winter', 4.668, 'evening') - 11) < 1e-9);
  assert.ok(sun('summer', 4.668, 'morning')[0] > 0.8 && sun('summer', 4.668, 'evening')[0] < -0.8);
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
  const route = unpack(JSON.parse(readFileSync(new URL('../web/roads/groesbeek.json', import.meta.url), 'utf8')));
  for (const season of K.SEASONS) {
    // A canvas that keeps the colours painted, from far to near.
    const painted = [];
    const ctx = new Proxy({ globalAlpha: 1, fillStyle: '' }, {
      get(o, k) {
        if (k in o) return o[k];
        if (k === 'createLinearGradient') return () => ({ addColorStop() {} });
        if (k === 'measureText') return () => ({ width: 10 });
        if (['fill', 'fillRect'].includes(k)) return () => { if (typeof o.fillStyle === 'string') painted.push(o.fillStyle); };
        return () => {};
      },
      set(o, k, v) { o[k] = v; return true; },
    });
    const w = Object.assign(new World({ clientWidth: 800, clientHeight: 500, getContext: () => ctx }), { patience: Infinity }), sky = K.skyOf({ season, weather: 'fog' }, 51.8);
    w.setSky(sky);
    w.draw({ route, d: 3000, riders: [], dt: 0.03 });
    // How far each is from the haze, on average: far off all but gone, near by not.
    const haze = K.lightOf(sky).haze.map(v => v * 255), land = painted.filter(c => c.startsWith('rgb('));
    const clear = list => list.reduce((sum, c) => sum + Math.hypot(...c.match(/\d+/g).map((v, i) => v - haze[i])), 0) / list.length, n = Math.floor(land.length / 5);
    assert.ok(land.length > 200 && clear(land.slice(0, n)) < 0.4 * clear(land.slice(-n)), `${season}: ${clear(land.slice(0, n)).toFixed(0)} far off, ${clear(land.slice(-n)).toFixed(0)} near`);
  }
});

// The drawn road has the lines across it too (engine/lines.js): chequers
// where it ends, on a lap after the first as well, and none far off.
test('the drawn road has its start, its finish and its segments as lines', async () => {
  const { World } = await import('../web/js/view/world.js');
  const { build } = await import('../web/js/engine/route.js');
  const ring = build('Rond', Array.from({ length: 121 }, (_, i) => ({ lat: 52 + 0.002 * Math.sin(i * Math.PI / 60), lon: 5 + 0.003 * Math.cos(i * Math.PI / 60), ele: 0 })));
  assert.ok(ring.loop);
  const fills = (d, lines) => {
    let n = 0;
    const ctx = new Proxy({ globalAlpha: 1, fillStyle: '' }, {
      get: (o, k) => (k in o ? o[k] : k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : k === 'measureText' ? () => ({ width: 10 }) : k === 'fill' ? () => { n++; } : () => {}),
      set(o, k, v) { o[k] = v; return true; },
    });
    Object.assign(new World({ clientWidth: 800, clientHeight: 500, getContext: () => ctx }), { patience: Infinity }).draw({ route: ring, d, riders: [], dt: 0.03, lines });
    return n;
  };
  const line = [{ at: 0, kind: 'line', end: true }], lap = ring.total;
  for (const d of [lap - 10, 2 * lap - 10]) assert.ok(fills(d, line) > fills(d) + 20, `chequers at ${Math.round(d)} m`);
  assert.equal(fills(lap / 2, line), fills(lap / 2), 'none half a lap off');
});

// The 3D world takes the one of its sky; make skies makes them all, or none are here. A clear sky and broken
// cloud have none: their clouds go by and throw shadows.
test('a picture of the sky for each time of day and weather, but where clouds go by', () => {
  assert.equal(K.skyPicture({ season: 'winter', time: 'evening', weather: 'rain' }), 'skies/evening-rain.webp');
  assert.equal(K.skyPicture({ weather: 'fog' }), 'skies/day-fog.webp', 'as lightOf: by day');
  for (const weather of ['clear', 'clouds']) assert.equal(K.skyPicture({ time: 'day', weather }), '');
  const all = K.TIMES.flatMap(t => K.PICTURED.map(w => `${t}-${w}.webp`));
  if (!existsSync('web/skies')) return console.log('skip  the skies: none here (make skies)');
  const there = readdirSync('web/skies');
  for (const s of all) assert.ok(there.includes(s), s);
});

// The grade makes the world's colours like photos (generate/grade.mjs fits it): one for each time of day and weather,
// within what a camera does, with the camera's contrast, as lightOf gives it. Lightness goes along an S that is
// straight in log-odds, from black to white and never past them; the colour goes with it, as colourful around it as s
// says; [1, 0, 1] leaves every colour as it is, and [1, h, 1] makes the sky lighter. The drawn road has its own
// colours, greyer and darker in the weather, and no grade.
test('a colour grade of each time of day and weather: lightness along an S from black to white, colour with it', () => {
  assert.deepEqual(Object.keys(K.GRADE).sort(), K.TIMES.flatMap(t => [...K.WEATHERS, 'overcast'].map(w => `${t}-${w}`)).sort());
  assert.ok(K.CONTRAST > 1 && K.CONTRAST < 2.5, `the contrast: ${K.CONTRAST}`);
  for (const [name, [b, s, h]] of Object.entries(K.GRADE)) assert.ok(Math.abs(b) < 1.5 && s > 0.6 && s < 1.6 && Math.abs(h) < 2, `${name}: ${[b, s, h]}`);
  assert.deepEqual(K.lightOf({ time: 'evening', weather: 'rain' }).grade, [K.CONTRAST, ...K.GRADE['evening-rain']]);
  assert.deepEqual(K.lightOf({}).grade, [K.CONTRAST, ...K.GRADE['day-clear']], 'as lightOf: by day and clear');
  const near = (p, q, e = 1e-9) => p.forEach((v, i) => assert.ok(Math.abs(v - q[i]) < e, `${p} is not ${q}`));
  const y = ([r, g, b]) => K.LUMA[0] * r + K.LUMA[1] * g + K.LUMA[2] * b, odds = v => Math.log(v / (1 - v));
  for (const c of [[0, 0, 0], [1, 1, 1], [0.8, 0.3, 0.1], [0.1, 0.5, 0.75], [0.02, 0.01, 0.005]]) near(K.graded([1, 0, 1], c), c);
  const c = [0.5, 0.3, 0.2], g = K.graded([1.6, 0.3, 1.2], c);
  near([odds(y(g))], [1.6 * odds(y(c)) + 0.3]);
  near(g.map(v => v - y(g)), c.map(v => (y(g) / y(c)) * 1.2 * (v - y(c))));
  const grey = [0, 0.05, 0.2, 0.5, 0.8, 0.95, 1].map(v => K.graded([1.8, 0.4, 1], [v, v, v])[0]);
  assert.ok(grey[0] === 0 && grey.at(-1) === 1 && grey.every((v, i) => i === 0 || v > grey[i - 1]), `black to white: ${grey}`);
  for (const g of Object.values(K.GRADE)) for (const c of [[1, 0, 0], [0, 0, 1], [0.05, 0.1, 0.01], [1, 0.95, 0.2]]) {
    assert.ok(K.graded([K.CONTRAST, ...g], c).every(v => v >= 0 && v <= 1), `${g} of ${c}`);
  }
  assert.ok(y(K.graded([1, 0.5, 1], [0.5, 0.55, 0.6])) > 0.6, 'the sky lighter by h');
  // What is lit past white still differs from what is lit less, and is not white; what is darker stays as it is.
  near(K.soft([0.6, 0.7, 0.5]), [0.6, 0.7, 0.5]);
  const lit = [0.7, 0.8, 1, 1.2, 1.4].map(v => K.soft([v, v, v])[0]);
  assert.ok(lit.every((v, i) => v < 0.98 && (!i || v > lit[i - 1] + 0.01)), `lit: ${lit}`);
  // The drawn road: as it is by a clear day; greyer and darker in the rain, and tinted.
  near(K.tone(K.lightOf({}), [180, 214, 146]), [180, 214, 146]);
  const L = K.lightOf({ time: 'evening', weather: 'rain' }), wet = K.tone(L, [180, 214, 146]), m = y(wet);
  near(wet.map((v, i) => v / L.tint[i] / L.dim), [180, 214, 146].map(v => y([180, 214, 146]) + (v - y([180, 214, 146])) * L.sat), 1e-6);
  assert.ok(L.sat < 1 && L.dim < 1 && m < y([180, 214, 146]), `${wet}`);
});

// The sea has crests from force 6 on, foam from 7, and is white at 9: a breeze, and a ride without a wind, is none of a storm.
test('a storm begins at force 6 and is whole at 9', () => {
  const at = bft => K.galeOf({ bft, from: 0 });
  assert.deepEqual([undefined, { bft: 3, from: 0 }, { bft: 5, from: 0 }].map(w => K.galeOf(w)), [0, 0, 0]);
  assert.ok(at(6) > 0.05 && at(6) < 0.25 && at(7) > 0.35 && at(8) > at(7) && at(9) === 1, [6, 7, 8, 9].map(at).join());
});
