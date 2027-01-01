import test from 'node:test';
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { around } from '../routes/around.mjs';
import { CELL, LAND, open } from '../web/js/engine/around.js';
import { KINDS, herds } from '../web/js/engine/herds.js';
import { lines } from '../web/js/engine/lines.js';
import { LANDS, REGIONS } from '../web/js/engine/looks.js';
import { build, unpack } from '../web/js/engine/route.js';
import { EX, Grid, acrossAt } from '../web/js/engine/scenery.js';
import { ROADS, metreAt } from './roads.mjs';

globalThis.devicePixelRatio ??= 1;
const lands = new Map();
const landOf = p => { if (!lands.has(p.id)) lands.set(p.id, open(unpack(p))); return lands.get(p.id); };

// Whether (x, y) lies in a flat of the land: [x, y, z, ...].
const over = (p, x, y) => {
  let on = false;
  for (let a = p.length - 3, b = 0; b < p.length; a = b, b += 3) if (p[a + 1] > y !== p[b + 1] > y && x < ((p[b] - p[a]) * (y - p[a + 1])) / (p[b + 1] - p[a + 1]) + p[a]) on = !on;
  return on;
};

// A world of 2 km by 2 km, as decode() gives one: a road north through it, a
// lake in the east, woods in the west, a hill in the north.
function world() {
  const cls = new Uint8Array(400 * 400), near = new Float32Array(200 * 200), x0 = -1000, y1 = 1500;
  for (let j = 0; j < 400; j++) for (let i = 0; i < 400; i++) { const x = x0 + (i + 0.5) * 5; cls[j * 400 + i] = x > 100 ? 8 : x < -100 ? 3 : 2; }
  for (let j = 0; j < 200; j++) for (let i = 0; i < 200; i++) { const x = x0 + (i + 0.5) * 10, y = y1 - (j + 0.5) * 10; near[j * 200 + i] = x > 100 ? 2 : 20 + Math.max(0, y - 500) * 0.06; }
  return { lat0: 52, lon0: 5, style: 'nl', land: 'NL', by: 'the map', near: new Grid({ x0, y1, cell: 10, w: 200, h: 200 }, near), cls: new Grid({ x0, y1, cell: 5, w: 400, h: 400 }, cls),
    far: null, view: null, houses: [[-30, 200, 12, 8, 0.5, 7, 'gabled', 'house'], [2, 400, 20, 10, 0, 7, 'gabled', 'house'], [150, 300, 10, 8, 0, 5, 'gabled', 'house']], trees: [[20, 100]],
    roads: [['residential', null, [[-200, 300], [200, 300]]]], own: null, streams: [], rails: [['standard_gauge', [[-60, 0], [-60, 900]]]], towns: [], points: [['wind_turbine', -400, 600, 100]] };
}
const north = () => build('Noord', Array.from({ length: 101 }, (_, i) => ({ lat: 52 + (i * 10) / 111195, lon: 5, ele: 20 + Math.max(0, i * 10 - 500) * 0.06 })));

// Made of a world and opened again: the same land, and as high as it was.
test('what stands round a route is packed small, and opens as the land it was', () => {
  const route = north(), w = world(), a = around(w, route), land = open(unpack(JSON.parse(JSON.stringify({ ...JSON.parse(JSON.stringify(packed(route))), around: a }))));
  assert.deepEqual(around(w, route), a, 'the same each time');
  assert.equal(land.by, 'the map');
  assert.deepEqual([[-150, 300], [50, 300], [150, 300], [900, 300]].map(([x, y]) => land.kind(x, y)), ['forest', 'meadow', 'water', '']);
  for (const [x, y] of [[-150, 100], [50, 200], [-50, 700], [40, 900]]) assert.ok(Math.abs(land.ele(x, y) - w.near.at(x, y)) < 0.8, `${land.ele(x, y)} for ${w.near.at(x, y)} m at ${x}, ${y}`);
  assert.ok(land.ele(160, 500) < 3, 'the lake as low as it lies');
  // The house on the road is made smaller or left out; the one in the lake is not drawn.
  const houses = [];
  for (let i = -15; i < 15; i++) for (let j = -5; j < 60; j++) houses.push(...(land.square(i, j)?.stands.filter(o => o.what === 'house') || []));
  assert.ok(houses.length === 1 && Math.hypot(houses[0].x + 30, houses[0].y - 200) < 1.5);
  assert.equal(land.tracks.length, 1);
  assert.equal(land.towers.length, 1);
  const { near, sea } = land.skyline(500, 22), at = deg => Math.round(deg / 5);
  assert.ok(near[at(0)] > near[at(180)] && sea[at(90)] < 0 && sea[at(270)] === null, 'the hill in the north, the lake in the east');
});
const packed = r => ({ name: r.name, loop: false, step: r.step, lat: diff(r.lat, 1e5), lon: diff(r.lon, 1e5), ele: diff(r.ele, 10) });
const diff = (a, k) => { let p = 0; return a.map(v => { const q = Math.round(v * k), o = q - p; p = q; return o; }); };

// Each of our routes: small enough to fetch over a phone, made for the road it
// has now, land under all of it, and never over the road.
test('each route has its surroundings: at most 15 kB and 2.5 kB a km, land all along, none of it over the road', () => {
  let green = 0;
  for (const p of ROADS) {
    const { name, trace, shape, hint, ...file } = p, size = gzipSync(JSON.stringify(file)).length, land = landOf(p);
    assert.ok(size < 1024 * (15 + (2.5 * p.total) / 1000), `${p.id}: ${size} bytes`);
    assert.ok(p.around && land.by.includes('OpenStreetMap') && REGIONS[land.style], `${p.id}: no surroundings (node routes/routes.mjs)`);
    for (const { x, y, z, d } of land.P) {
      const kind = land.kind(x, y);
      assert.ok(Object.values(LAND).includes(kind), `${p.id}: no land at ${Math.round(d)} m`);
      if (kind !== 'water') assert.ok(land.ele(x, y) < z + 0.5, `${p.id}: the land ${(land.ele(x, y) - z).toFixed(1)} m over the road at ${Math.round(d)} m`);
    }
    if (land.P.some(q => ['meadow', 'grass', 'farm', 'forest'].includes(land.kind(q.x, q.y)))) green++;
  }
  assert.ok(green > 30);
});

// The dam and the bridges of Zeeland: water under the road on piers.
test('the Oosterscheldekering has the sea under it', () => {
  const land = landOf(ROADS.find(p => p.id === 'oosterschelde')), on = land.P.filter(p => land.wet(p.d) === 2 && land.wet(p.d + 60) === 2 && land.wet(p.d - 60) === 2);
  assert.ok(on.length > 50);
  const wet = on.filter(p => land.kind(p.x, p.y) === 'water');
  assert.ok(wet.length > on.length * 0.8, `${wet.length} of ${on.length}`);
  const least = Math.min(...wet.map(p => p.z - land.ele(p.x, p.y)));
  assert.ok(least > 0.9, `${least.toFixed(1)} m below the deck`);
});

// A route that comes back on its own road, which is drawn once, has no gap
// where the two meet (Huy at 3,600 m, Nijmegen at its finish); and there no
// kerb, pavement or bank of the one lies over the surface of the other.
test('the road lies under its own middle from end to end, and is one where it meets itself', () => {
  for (const id of ['fleche', 'groesbeek']) {
    const land = landOf(ROADS.find(p => p.id === id)), gaps = [];
    const flats = d => { const { x, y } = land.place(d); return { x, y, flats: land.square(Math.floor(x / CELL), Math.floor(y / CELL)).flats }; };
    for (let d = 1; d < land.total; d += 2) {
      const o = flats(d);
      if (!o.flats.some(([what, p]) => ['road', 'path', 'cobble', 'gravel'].includes(what) && over(p, o.x, o.y))) gaps.push(d);
    }
    assert.deepEqual(gaps, [], `${id}: no road at ${gaps} m`);
    if (id !== 'fleche') continue;
    const all = flats(1).flats.map(([what]) => what);
    assert.ok(all.filter(what => what === 'road').length > 1);
    assert.ok(Math.max(...['kerb', 'pavement', 'bank'].map(what => all.lastIndexOf(what))) < all.indexOf('road'), all.join(' '));
  }
});

// stretches.js, as in 3D: no line down the middle in Mallorca, none at all up the old road over Kotor, orange up the Mikuni Pass and white near its top; the path of the
// Curonian Spit is of asphalt without a line, not red as in the Netherlands.
test('each route has its own lines, red lanes and rails', () => {
  const what = (id, spot) => {
    const land = landOf(ROADS.find(p => p.id === id)), d = metreAt(land.route, spot);
    return new Set([-4, 0, 4].flatMap(e => { const { x, y } = land.place(d + e); return land.square(Math.floor(x / CELL), Math.floor(y / CELL)).flats.filter(f => f[4] !== undefined).map(([k]) => k); }));
  };
  const LINES = ['line mid', 'line edge', 'white', 'path'];
  for (const [id, spot, all] of [['reis', [39.83014, 2.80476], ['line edge']], ['kotor', [42.41034, 18.77899], []], ['fuji', [35.38269, 138.94277], ['line mid', 'line edge']],
    ['fuji', [35.40263, 138.92235], ['line edge', 'white']], ['amstel', [50.86128, 5.82541], ['white', 'path']], ['neringa', [55.4417, 21.07173], []]]) {
    const on = what(id, spot);
    assert.deepEqual(LINES.filter(k => on.has(k)), all, `${id} at ${spot}`);
  }
  for (const [id, spot, rail] of [['prato', [46.53347, 10.4769], 'wall'], ['reis', [39.83548, 2.80374], 'logs'], ['reis', [39.83095, 2.80638], 'rail'], ['riosa', [43.2432, -5.92016], 'rail']]) {
    assert.ok(what(id, spot).has(rail), `${id} at ${spot}`);
  }
});

// The Waalbrug's lanes beside our cycle path.
test('a road beside ours over the water lies on a deck, as ours does', () => {
  const land = landOf(ROADS.find(p => p.id === 'groesbeek')), { x, y } = land.place(metreAt(land.route, [51.86195, 5.84416])), i = Math.floor(x / CELL), j = Math.floor(y / CELL);
  const all = [-1, 0, 1].flatMap(a => [-1, 0, 1].map(b => land.square(i + a, j + b)?.flats.map(([what, , , , leg]) => (leg === undefined ? what : '')) || [])).filter(l => l.includes('r'));
  assert.ok(all.length);
  for (const l of all) assert.ok(l.includes('deck') && l.lastIndexOf('deck') < l.indexOf('r'), l.join(' '));
});

// Rivers near a town: seen as far as they are, not on to the horizon where
// the map's classes end, and not through the land before them. The sea and a
// great lake go on.
test('a river is no sea on the skyline, and water behind a hill is not seen', () => {
  const each = (id, f) => { const land = landOf(ROADS.find(p => p.id === id)); for (let d = 0; d < land.total; d += 125) { const s = land.skyline(d, land.place(d).z + 2.4); s.sea.forEach((v, q) => v !== null && f(v, s, q, d)); } };
  for (const id of ['fleche', 'groesbeek', 'veluwezoom', 'boxmeer']) each(id, (v, { near }, q, d) => assert.ok(v < near[q] + 0.012, `${id} at ${d} m, ${q * 5}°: water at ${v.toFixed(3)}, land at ${near[q].toFixed(3)}`));
  for (const id of ['oosterschelde', 'vevey', 'marin', 'capetown']) { let far = 0; each(id, v => { if (Math.abs(v) < 0.03) far++; }); assert.ok(far > 50, `${id}: ${far}`); }
});

// The animals stand on their land: none on a road, in a house or, unless it
// swims, in the water; and there are some on most of the routes.
test('animals graze along most routes, each where it can stand', () => {
  let many = 0;
  for (const id of ['huez', 'groesbeek', 'ronde', 'veluwezoom', 'prato', 'oosterschelde', 'mclaren', 'campo']) {
    const land = landOf(ROADS.find(p => p.id === id)), all = herds(land);
    if (all.length / (land.total / 1000) > 20) many++;
    for (const o of all) {
      assert.equal(land.kind(o.x, o.y) === 'water', !!KINDS[o.kind].swims || (o.kind === 'gull' && land.kind(o.x, o.y) === 'water'), `${id}: a ${o.kind} at ${o.x}, ${o.y}`);
      assert.ok(land.off(o.x, o.y) > 6, `${id}: a ${o.kind} on the road`);
    }
  }
  assert.ok(many >= 7, `${many} of 8 routes have many`);
});

// What the ride hears of the drawn road (sounds.js) is what stands there: each
// herd at its place along the road and on its own side.
test('the sound gets the animals beside the road, and a stream in the hills', () => {
  const heard = new Set();
  for (const id of ['ronde', 'veluwezoom', 'huez']) {
    const land = landOf(ROADS.find(p => p.id === id)), all = herds(land);
    for (let d = 0; d < Math.min(land.total, 9000); d += 60) for (const o of land.near(d)) {
      heard.add(o.kind);
      assert.ok(o.n > 0 && Math.hypot(o.d - d, o.side) < 260, `${id}: ${JSON.stringify(o)} from ${d}`);
      const p = land.place(d), along = o.d - d, x = p.x + Math.sin(p.dir) * along + Math.cos(p.dir) * o.side, y = p.y + Math.cos(p.dir) * along - Math.sin(p.dir) * o.side;
      if (o.kind === 'cow' && o.n > 1) assert.ok(all.some(h => Math.hypot(h.x - x, h.y - y) < 40), `${id}: a cow at ${x}, ${y}`);
    }
  }
  assert.ok(['cow', 'sheep', 'stream'].every(k => heard.has(k)), [...heard].join());
});

// On a pass under snow no cow stands in the picture, and none is heard.
test('where snow lies nothing grazes', async () => {
  const { World } = await import('../web/js/view/world.js'), route = unpack(ROADS.find(p => p.id === 'edelweiss')), d = metreAt(route, [47.1503, 12.81195]);
  const at = season => {
    const { canvas } = painter(), w = Object.assign(new World(canvas), { patience: Infinity });
    w.setSky({ season, time: 'day', weather: 'clear', lat: route.lat[0] });
    w.draw({ route, d, dt: 0.03, eye: 0.75, riders: [] });
    return [w.levels.flatMap(l => l.stands).filter(o => o.what === 'animal').length, w.beside(d).filter(o => o.kind !== 'stream').length];
  };
  assert.ok(at('summer').every(n => n > 0), `summer: ${at('summer')}`);
  assert.deepEqual(at('winter'), [0, 0]);
});

// A road the map says nothing of: land by rule, along its own line.
test('a rider’s own road has land made by rule, the open road a polder', () => {
  const hill = build('Berg', Array.from({ length: 300 }, (_, i) => ({ lat: 45 + 0.0008 * Math.sin(i / 12) + i * 1e-5, lon: 6 + i * 1.2e-4, ele: 900 + i * 6 })));
  const land = open(hill), kinds = new Set(), p = land.place(1000);
  for (let a = -10; a < 10; a++) for (let b = -10; b < 10; b++) kinds.add(land.kind(p.x + a * 20, p.y + b * 20));
  assert.ok(kinds.has('forest') && kinds.has('meadow'), [...kinds].join());
  for (const q of land.P) assert.ok(land.ele(q.x, q.y) < q.z + 0.6, `the land ${(land.ele(q.x, q.y) - q.z).toFixed(1)} m over the road`);
  const polder = open(null);
  for (const d of [0, 5000, 123456]) { const q = polder.place(d); assert.ok(q.y === d && polder.square(Math.floor(q.x / CELL), Math.floor(q.y / CELL)).flats.some(([what]) => what === 'path')); }
});

// Where we ride across it: on our own side where the road has two, over its
// middle on a cycle path, and never off it.
test('on the drawn road the riders keep to their side, as wide as the road is', () => {
  for (const [id, side] of [['huez', 1], ['mclaren', -1], ['groesbeek', 0]]) {
    const route = unpack(ROADS.find(p => p.id === id)), land = open(route), { path } = land;
    assert.ok(side ? path.lane * side >= 0.29 : path.lane === 0, `${id}: ${path.lane}`);
    for (let d = 0; d < land.total; d += 333) {
      const { lo, hi, mid } = acrossAt(path, route, d), { half } = land.own(d);
      assert.ok(mid === -path.lane && hi > lo && lo + path.lane >= -half && hi + path.lane <= half, `${id} at ${d} m: ${lo} to ${hi} on ${half} m`);
    }
  }
});

// ---------- the painter ----------

// A canvas that keeps what was filled: [colour or fade, points].
class Fade { stops = []; addColorStop(...stop) { this.stops.push(stop); } }
function painter(w = 640, h = 400) {
  const fills = [];
  let path = [];
  const ctx = new Proxy({ globalAlpha: 1, fillStyle: '' }, {
    get(o, k) {
      if (k in o) return o[k];
      if (k === 'createLinearGradient') return () => new Fade();
      if (k === 'measureText') return () => ({ width: 10 });
      if (k === 'beginPath') return () => { path = []; };
      if (k === 'moveTo' || k === 'lineTo') return (x, y) => path.push(x, y);
      if (k === 'fill') return () => fills.push([o.fillStyle, path]);
      if (k === 'fillRect') return (x, y, a, b) => fills.push([o.fillStyle, [x, y, x + a, y, x + a, y + b, x, y + b]]);
      return () => {};
    },
    set(o, k, v) { o[k] = v; return true; },
  });
  return { fills, canvas: { clientWidth: w, clientHeight: h, getContext: () => ctx } };
}
// The colours our road is painted in, in dry weather.
const ours = w => ['path', 'road', 'cobble', 'joint', 'cobble dark', 'cobble light', 'gravel', 'track', 'gravel dark', 'white', 'line mid', 'line edge'].map(what => w.p.C(w.look.paint[what]));
const inside = (p, x, y) => {
  let on = false;
  for (let a = p.length - 2, b = 0; b < p.length; a = b, b += 2) if (p[a + 1] > y !== p[b + 1] > y && x < ((p[b] - p[a]) * (y - p[a + 1])) / (p[b + 1] - p[a + 1]) + p[a]) on = !on;
  return on;
};

// The one hard part of painting the land without depth: the road one rides on
// is never covered by the ground of another square, on any route, at any bend
// or crest; and a frame takes no more shapes than a phone can draw.
test('the road under the riders is always seen, on every route, in a few thousand shapes', async () => {
  const { World } = await import('../web/js/view/world.js');
  for (const p of ROADS) {
    // Near the middle of the road, wherever the riders' path is.
    const { fills, canvas } = painter(), w = Object.assign(new World(canvas), { patience: Infinity }), route = unpack(p), side = 0.75 - open(route).path.lane;
    for (let k = 0; k < 6; k++) {
      const d = Math.round(route.total * (0.04 + 0.17 * k));
      fills.length = 0;
      w.cam = null;
      w.draw({ route, d, dt: 0.03, eye: side, riders: [{ id: 1, d, side, color: '#123456' }] });
      assert.ok(fills.length < 2600, `${p.id} at ${d} m: ${fills.length} shapes`);
      // Half a metre to the left of my wheel, on the road.
      const [{ x, y, k: m }] = canvas.riders, last = fills.findLast(([, q]) => q.length && inside(q, x - 0.6 * m, y - 1));
      assert.ok(last && ours(w).includes(last[0]), `${p.id} at ${d} m: ${last?.[0]} where the road is`);
    }
  }
});

// Where the road is covered so many m ahead of d, and with what: seen from
// w's camera, of all that was painted.
function covered(w, fills, d, aheads) {
  const { x, y, z, ground, sy, cy, sp, cp, F, mx, my } = w.v, out = [];
  const roads = ours(w);
  for (const ahead of aheads) for (const side of [-1.2, 0.4, 1.8]) {
    const p = w.land.place(d + ahead), dx = p.x + Math.cos(p.dir) * side - x, dy = p.y - Math.sin(p.dir) * side - y, dz = ground + (p.z - ground) * EX - z;
    const f = dx * sy + dy * cy, k = F / (f * cp + dz * sp), u = mx + (dx * cy - dy * sy) * k, v = my - (dz * cp - f * sp) * k;
    if (f < 3 || u < 0 || u > 640 || v < 0 || v > 400) continue;
    const last = fills.findLast(([, q]) => q.length && inside(q, u, v));
    if (!roads.includes(last?.[0])) out.push(`${Math.round(d)}+${ahead} ${side}: ${last?.[0]}`);
  }
  return out;
}

// Round hairpins too, where trees stand right below the road's edge, the road
// comes back on the same square and the next leg lies over it: nothing of all
// that is painted over the road ahead of me. Nor where the road leaves a
// square and comes back on it higher up, and where a leg runs into another.
test('round a hairpin nothing covers the road ahead: no tree below its edge, no wall, no bank', async () => {
  const { World } = await import('../web/js/view/world.js');
  const over = [];
  for (const [id, ...spots] of [['prato', [46.54484, 10.50504], [46.54132, 10.50203]], ['huez'], ['kotor'], ['fleche'], ['campo', [43.28684, 11.54614]]]) {
    const route = unpack(ROADS.find(p => p.id === id)), { fills, canvas } = painter(), w = Object.assign(new World(canvas), { patience: Infinity });
    w.draw({ route, d: 0, dt: 0.07, riders: [] });
    // The sharpest bends, each ridden into.
    const { land } = w;
    const sharp = land.P.filter(p => { const t = land.place(p.d + 12).dir - land.place(Math.max(0, p.d - 12)).dir; return Math.abs(Math.atan2(Math.sin(t), Math.cos(t))) > 2.3; });
    const bends = sharp.filter((p, i) => !i || p.d - sharp[i - 1].d > 40).slice(0, 8).map(p => p.d);
    assert.ok(spots.length || bends.length > 2, id);
    for (const d of [...bends, ...spots.map(p => metreAt(route, p))]) {
      const draw = d => w.draw({ route, d, dt: 0.28, eye: 0.75, riders: [] });
      w.cam = null;
      for (let q = 14; q > 0; q -= 2) draw(d - q);
      fills.length = 0;
      draw(d);
      // The low wall on the inside of the bend hides the last of the road before it: 1.8 m aside it may.
      over.push(...covered(w, fills, d, [1, 3, 5]).filter(o => !o.includes(' 1.8: ') || !o.endsWith(w.p.C(w.look.paint['wall top']))).map(o => `${id} ${o}`));
    }
  }
  assert.deepEqual(over, []);
});

// A long building stands on many squares: a rider before it is still in front
// of it, and so is the road where it bends along it.
test('no building is painted over a rider or a road before it', async () => {
  const { World } = await import('../web/js/view/world.js');
  for (const [id, spot, ahead] of [['campo', [43.24096, 11.55349], 6], ['groesbeek', [51.83507, 5.85939], 6], ['huez', [45.09211, 6.0659], 6], ['fleche', [50.51631, 5.2462], 25], ['montreal', [45.49921, -73.61593], 60]]) {
    const { fills, canvas } = painter(), route = unpack(ROADS.find(p => p.id === id)), d = metreAt(route, spot), w = Object.assign(new World(canvas), { patience: Infinity });
    w.draw({ route, d, dt: 0.03, eye: 0.75, riders: [{ id: 1, d: d + ahead, side: 0, color: '#123456' }] });
    const [{ x, y, k }] = canvas.riders, after = fills.slice(fills.findLastIndex(([c]) => c === '#123456') + 1).filter(([, q]) => inside(q, x, y - 1.2 * k));
    assert.deepEqual(after.map(([c]) => c), [], `${id} at ${d} m: over the rider ${ahead} m ahead`);
  }
  const { fills, canvas } = painter(), route = unpack(ROADS.find(p => p.id === 'montreal')), w = Object.assign(new World(canvas), { patience: Infinity });
  for (const d of [[45.49887, -73.61629], [45.4989, -73.6163], [45.49891, -73.6163]].map(p => metreAt(route, p))) { fills.length = 0; w.cam = null; w.draw({ route, d, dt: 0.03, eye: 0.75 - open(route).path.lane, riders: [] }); assert.deepEqual(covered(w, fills, d, [10, 15]), []); }
});

// A house goes out of the picture past its side, never at once while a wall
// of it is still in sight near by.
test('a house one rides by stays until it is out of the picture', async () => {
  const { World } = await import('../web/js/view/world.js');
  for (const [id, spot] of [['groesbeek', [51.86016, 5.86461]], ['vevey', [46.47435, 6.78152]], ['montreal', [45.49888, -73.61629]]]) {
    const { canvas } = painter(), route = unpack(ROADS.find(p => p.id === id)), d0 = metreAt(route, spot), w = Object.assign(new World(canvas), { patience: Infinity });
    const houses = () => w.levels.flatMap(l => [...l.low, ...l.stands]).filter(o => o.what === 'house').map(o => o.whole || o);
    let was = [], n = 0;
    for (let d = d0; d < d0 + 80; d += 1) {
      w.draw({ route, d, dt: 0.1, eye: 0.75, riders: [] });
      const { x, y, sy, cy, F, mx } = w.v, all = houses(), now = new Set(all.map(o => `${o.x} ${o.y}`));
      for (const h of was) {
        if (now.has(`${h.x} ${h.y}`)) continue;
        n++;
        const c = Math.cos(h.turn), s = Math.sin(h.turn);
        for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          const dx = h.x + (u * h.l * c - v * h.w * s) / 2 - x, dy = h.y + (u * h.l * s + v * h.w * c) / 2 - y, f = dx * sy + dy * cy, side = dx * cy - dy * sy;
          assert.ok(f < 1.5 || f > 120 || Math.abs(side) > (mx / F) * f, `${id} at ${d} m: a house of ${h.l} by ${h.w} m gone, a corner ${f.toFixed(0)} m ahead, ${side.toFixed(0)} m aside`);
        }
      }
      was = all;
    }
    assert.ok(n > 0, id);
  }
});

// The open road has no route, but a start line, and the finish of a race: the
// picture goes on over both, from a little before the start.
test('the start and the finish lie across the open road', async () => {
  const { World } = await import('../web/js/view/world.js');
  const at = (d, across) => { const { fills, canvas } = painter(); Object.assign(new World(canvas), { patience: Infinity }).draw({ route: null, lines: across, d, dt: 0, riders: [{ id: 1, d, color: '#123456' }] }); return fills.length; };
  for (const d of [0, 4900, 4995]) assert.ok(at(d, lines(null, 5000)) > at(d, []), `a line in sight at ${d} m`);
  assert.equal(at(2000, lines(null, 5000)), at(2000, []));
});

// Setts lie in rows over the width of the road, and gravel has two worn
// tracks; asphalt has neither.
test('cobbles are rows of setts, and gravel has tracks', () => {
  const on = (id, spot) => {
    const land = open(unpack(ROADS.find(p => p.id === id))), d = metreAt(land.route, spot), { x, y } = land.place(d);
    return { half: land.own(d).half, flats: land.square(Math.floor(x / CELL), Math.floor(y / CELL)).flats };
  };
  const { half, flats } = on('velodrome', [50.59479, 3.23415]), joints = flats.filter(([what]) => what === 'joint');
  assert.ok(joints.length > 25, `${joints.length} joints in 20 m`);
  const wide = ([, p]) => Math.max(...p.filter((_, q) => q % 3 === 0).map((x, n) => Math.hypot(x - p[0], p[n * 3 + 1] - p[1])));
  assert.ok(joints.filter(j => wide(j) > half * 2 - 0.3).length > joints.length / 2);
  assert.ok(flats.filter(([what]) => what === 'cobble dark').length > 25);
  assert.ok(on('campo', [43.2631, 11.54786]).flats.filter(([what]) => what === 'track').length >= 2);
  assert.ok(on('huez', [45.06816, 6.04471]).flats.every(([what]) => !['joint', 'track'].includes(what)));
});

// A pavement runs along a street with houses, not where the map says town and nobody lives.
test('a street has a pavement, a road through the land a dark verge', () => {
  const what = (id, spot) => { const land = open(unpack(ROADS.find(p => p.id === id))), { x, y } = land.place(metreAt(land.route, spot)); return new Set(land.square(Math.floor(x / CELL), Math.floor(y / CELL)).flats.map(([k]) => k)); };
  for (const [id, spot, street] of [['ronde', [50.8448, 3.6075], true], ['kigali2025', [-1.96706, 30.04945], true], ['huez', [45.09144, 6.06369], true], ['huez', [45.07089, 6.04431], false],
    ['campo', [43.2631, 11.54786], false], ['mclaren', [-35.28834, 138.57539], false]]) {
    const all = what(id, spot);
    assert.deepEqual([all.has('pavement'), all.has('verge')], [street, !street], `${id} at ${spot}`);
    assert.ok(!street || !all.has('line edge'), `${id} at ${spot}: no edge lines in a street`);
  }
});

// The drawn road's colours are its own (view/flat.js), so a new region needs them there too.
test('each region has its flat colours', async () => {
  const flat = await import('../web/js/view/flat.js');
  assert.deepEqual(Object.keys(flat.REGIONS).sort(), Object.keys(REGIONS).sort());
  for (const k of Object.keys(REGIONS)) {
    const c = flat.colours(k, LANDS.NL, REGIONS[k].hill), all = [...Object.values(c.ground).flat(), ...Object.values(c.crowns).flat(), ...c.walls, ...c.roofs, c.near, c.down, c.off];
    assert.ok(all.every(v => /^#[0-9a-f]{6}$/.test(v)), `${k}: ${all.find(v => !/^#[0-9a-f]{6}$/.test(v))}`);
    // The road's edge is darker than the grass beside it: a pale band is on no photo.
    const light = v => [1, 3, 5].reduce((sum, n) => sum + parseInt(v.slice(n, n + 2), 16), 0);
    assert.ok(light(c.paint.verge) < light(c.ground.grass[1]) - 40, `${k}: verge ${c.paint.verge}`);
  }
  for (const [k, rules] of Object.entries(LANDS)) for (const [what, v] of Object.entries(flat.colours('nl', rules, false).paint)) {
    assert.ok(/^#[0-9a-f]{6}$/.test(v) || (['post', 'band'].includes(what) && !rules.posts), `${k} ${what}: ${v}`);
  }
});

// Pines and firs, and the holm oaks and cypresses of the south, stay green.
test('in autumn the broad trees turn and the evergreens do not', async () => {
  const { World } = await import('../web/js/view/world.js');
  const at = (id, season, kind) => { const w = new World(painter().canvas), route = unpack(ROADS.find(p => p.id === id)); w.setSky({ season, time: 'day', weather: 'clear', lat: route.lat[0] });
    w.draw({ route, d: 100, dt: 0.03, riders: [] }); w.pen.far = w.pen.snow = 0; return w.pen.leaf('#4f8f6b', kind); };
  for (const [id, kind, turns] of [['veluwezoom', 'pine', false], ['veluwezoom', 'fir', false], ['veluwezoom', 'broad', true], ['bedoin', 'broad', false], ['bedoin', 'birch', true]]) {
    assert.equal(at(id, 'autumn', kind) !== at(id, 'summer', kind), turns, `${id}: ${kind}`);
  }
});

// In a group the road comes from the room and its surroundings after it: then the land is the map's.
test('what stands round a road may come after it', async () => {
  const { World } = await import('../web/js/view/world.js'), p = ROADS.find(o => o.id === 'fleche'), route = unpack({ ...p, around: undefined }), w = new World(painter().canvas);
  w.draw({ route, d: 100, dt: 0.03, riders: [] });
  assert.equal(w.by, '');
  route.around = p.around;
  w.draw({ route, d: 100, dt: 0.03, riders: [] });
  assert.match(w.by, /OpenStreetMap/);
});

test('a lap on, the picture is the same', async () => {
  const { World } = await import('../web/js/view/world.js'), route = unpack(ROADS.find(p => p.id === 'amstel'));
  const at = d => { const { fills, canvas } = painter(), w = Object.assign(new World(canvas), { patience: Infinity }); w.draw({ route, d, dt: 0, riders: [] }); return fills; };
  // The clouds and the far birds go their own way: only the land.
  const land = f => f.filter(([c, p]) => typeof c === 'string' && p.length === 8).slice(-200);
  assert.ok(route.loop);
  assert.deepEqual(land(at(2000)).map(f => f[0]), land(at(2000 + route.total)).map(f => f[0]));
});

// What a square of the land and a house are painted with is kept while one
// rides by; a world that has ridden there under other skies, from further off
// and in fog, paints the same as one that is new.
test('what was painted before is painted anew as the sky or the way to it changes', async () => {
  const { World } = await import('../web/js/view/world.js');
  for (const [id, spot] of [['groesbeek', [51.84587, 5.87173]], ['huez', [45.07624, 6.05188]]]) {
    const route = unpack(ROADS.find(p => p.id === id)), d = metreAt(route, spot), sky = (season, weather) => ({ season, time: 'day', weather, lat: route.lat[0] });
    const { fills, canvas } = painter(), old = Object.assign(new World(canvas), { patience: Infinity });
    const at = (w, d, s) => { w.setSky(s); w.cam = null; w.draw({ route, d, dt: 0, riders: [] }); };
    for (const [m, s] of [[d - 90, sky('summer', 'clear')], [d - 40, sky('summer', 'fog')], [d, sky('winter', 'rain')]]) at(old, m, s);
    for (const s of [sky('autumn', 'clouds'), sky('winter', 'fog')]) {
      fills.length = 0;
      at(old, d, s);
      const fresh = painter();
      at(Object.assign(new World(fresh.canvas), { patience: Infinity }), d, s);
      assert.ok(fills.length > 500, id);
      assert.deepEqual(fills, fresh.fills, `${id}, ${s.season}, ${s.weather}`);
    }
  }
});

test('each name is over its own rider, on no other\'s head, and all of a close bunch have one', async () => {
  const { namesAt } = await import('../web/js/view/world.js');
  // Seven of a bunch as the camera sees them, 7 to 14 m on: x and y of the wheels, px to the metre.
  const list = [[420, 505, 120], [300, 420, 86], [395, 412, 84], [480, 418, 85], [350, 380, 66], [440, 372, 63], [520, 368, 60]]
    .map(([x, y, k]) => ({ x, y, k, w: 70, h: 24 }));
  const tops = namesAt(list), head = o => o.y - 1.6 * o.k;
  assert.ok(tops.every(t => t !== null), `each has one: ${tops}`);
  tops.forEach((t, i) => {
    assert.ok(t + 24 <= head(list[i]) + 1e-9, 'over its own head');
    list.forEach((o, j) => {
      if (j !== i) assert.ok(Math.abs(o.x - list[i].x) > 35 || t + 24 <= head(o) || t >= head(o) + 0.3 * o.k, `the name of ${i} on the head of ${j}`);
      if (j < i) assert.ok(Math.abs(o.x - list[i].x) >= 70 || Math.abs(tops[j] - t) >= 24, `the names of ${i} and ${j} on each other`);
    });
  });
  // Alone: right over the head. Who has no name keeps a head that no name covers.
  assert.deepEqual(namesAt([{ x: 100, y: 200, k: 50, w: 40, h: 20 }]), [100]);
  assert.deepEqual(namesAt([{ x: 100, y: 200, k: 50, w: 40, h: 20 }, { x: 110, y: 185, k: 50 }]), [84, null]);
  // Off the top of the picture: none.
  assert.deepEqual(namesAt([{ x: 100, y: 60, k: 50, w: 40, h: 20 }]), [null]);
});
