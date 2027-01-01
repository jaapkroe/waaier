import test from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../web/js/engine/scenery.js';
import { VEHICLES } from '../web/js/engine/actors.js';
import { REGIONS } from '../web/js/engine/looks.js';
import { covers } from '../web/js/engine/paving.js';
import { CLASS, SEA, WATER, WATER_MAT } from '../web/js/engine/world/land.js';
import { EX } from '../web/js/engine/world/levels.js';
import { drawOvers } from '../web/js/engine/world/over.js';
import { STRETCHES } from '../web/js/engine/stretches.js';
import { goUnder } from '../routes/under.mjs';
import { LAT, LON, LONG, M, corners, fitted, having, nameOf, near, over, small, top, world } from './small-world.mjs';

// The road's cross-section (web/js/engine/world/sides.js) on small worlds.

test('a road is round, and leans over to the inside of a bend', () => {
  const flat = world({ z: () => 100 }), path = { falls: flat.s.falls }, at = (d, off, r = flat) => S.riseAt(r === flat ? path : { falls: r.s.falls }, r.route, d, off);
  near(at(300, 0), 0, 1e-9);
  assert.ok(at(300, 3) < -0.04 && at(300, 3) > -0.1 && Math.abs(at(300, 3) - at(300, -3)) < 1e-6, `${at(300, 3)} m`);
  // So it is drawn, and so the place on it says.
  const place = S.placer(flat.route, flat.s.lat0, flat.s.lon0);
  place.rise = (d, off) => at(d, off);
  for (const off of [-3, -1.5, 0, 1.5, 3]) near(top(flat.s, off, 300)[0], place.on(300, off).z, 0.012, `${off} m right of its middle`);
  near(place.ride(300, 2).z, place.on(300, 2).z, 1e-9, 'who rides there');
  // Setts are laid rounder. A bend to the right of some 60 m radius falls to its right side all across.
  const setts = world({ z: () => 100, own: Array(61).fill(['secondary', 'paving_stones']) });
  assert.ok(at(300, 2, setts) < 1.5 * at(300, 2), 'setts');
  const round = world({ z: () => 100, bend: y => 60 - Math.sqrt(Math.max(0, 3600 - Math.min(55, Math.max(0, y - 270)) ** 2)) });
  const d = round.route.total * (295 / 600);
  assert.ok(at(d, 2, round) < -0.05 && at(d, -2, round) > 0.03, `${at(d, 2, round)} right, ${at(d, -2, round)} left`);
});

test('where the land rises beside a hill road there is a face, where it falls a wall; the ground is whole from the one to the other', () => {
  // A slope of 45 %, up to the left of the road.
  const { s } = world({ z: (x, y) => 800 - 0.45 * x + y * 0.05 });
  const z = y => 800 + y * 0.05;
  for (let y = 100; y <= 500; y += 40) {
    // The land stands over the shoulder within 3 m of the asphalt, as high as a rider and more.
    const rise = top(s, -3.2 - 3, y)[0] - z(y), fall = top(s, 3.2 + 5, y)[0] - z(y);
    assert.ok(rise > 1.2, `${rise.toFixed(1)} m up at ${y} m`);
    assert.ok(fall < -1, `${fall.toFixed(1)} m down at ${y} m`);
    for (const x of [-3, 0, 3]) assert.equal(top(s, x, y)[1], 'asphalt', `the road at ${x}, ${y}`);
    // No hole, and no step but the faces: every half metre something, over what the land is at most the road is moved.
    for (let x = -28; x <= 28; x += 0.5) {
      const [h] = top(s, x, y);
      assert.ok(h > 800 - 0.45 * x + y * 0.05 - 9 && h < 800 - 0.45 * x + y * 0.05 + 9, `${h} at ${x}, ${y}`);
    }
  }
  // The wall beside the drop, its top some 0.7 m over the road, and none on the other side.
  const walls = e => { let n = 0; for (let i = 0; i < s.pos.length / 3; i++) if (nameOf(s.mat[i * 4]) === 'front' && s.mat[i * 4 + 3] === 3) { const [x, y, h] = s.pos.subarray(i * 3, i * 3 + 3); if (x * e > 3.5 && x * e < 4.3 && h > z(y) + 0.3) n++; } return n; };
  assert.ok(walls(1) > 400, `${walls(1)} corners of a wall by the drop`);
  // The country's rail instead of it.
  const co = world({ z: (x, y) => 800 - 0.45 * x + y * 0.05, country: 'ES' }), high = [];
  for (let i = 0; i < co.s.pos.length / 3; i++) { const [x, y, h] = co.s.pos.subarray(i * 3, i * 3 + 3); if (x > 3.6 && x < 4 && y > 100 && y < 500 && h > z(y) + 0.2) high.push(h - z(y)); }
  assert.ok(high.length > 400 && Math.max(...high) < 0.75, `a rail of ${high.length} corners, ${Math.max(...high)} m high`);
});

test('a low face holds the foot of a slope over the road, and only where that is a cliff it is high: of rock, no wall, but where the map has one', () => {
  const highest = (slope, more) => {
    const { W } = world({ z: (x, y) => 800 - slope * x + y * 0.05, style: 'alps', ...more }), h = { wall: 0, rock: 0 };
    for (const [n, p] of W.road.entries()) { const o = W.beside[n][0]; if (o?.h > 0 && p.d > 100 && p.d < 500) h[o.of] = Math.max(h[o.of] || 0, o.h); }
    return h;
  };
  const slope = highest(0.62), bare = highest(1.4), walled = highest(1.4, { lines: [['retaining_wall', [[-5, 90], [-5, 510]]]] });
  assert.ok(Math.max(...Object.values(slope)) < 3 && Math.max(...Object.values(slope)) > 1, JSON.stringify(slope));
  assert.ok(bare.rock > 4 && bare.wall < 3.6, JSON.stringify(bare));
  assert.ok(walled.wall > 4, JSON.stringify(walled));
});

test('a bank of earth is grown over as the land it is cut from, bare in patches, with grass where that is a field and moss where it is a wood', () => {
  const on = land => {
    const { W, s } = world({ z: (x, y) => 800 - 0.3 * x + y * 0.05, land, style: 'vosges' }), n = {};
    for (const [k, p] of W.road.entries()) {
      const o = W.beside[k][0];
      if (o?.of !== 'earth' || o.h < 1.5 || p.d < 100 || p.d > 500) continue;
      for (const t of [0.15, 0.4, 0.65]) { const of = top(s, o.X[o.face] + (o.X[o.face + 1] - o.X[o.face]) * t, p.y)[1]; if (of !== 'between two') n[of] = (n[of] || 0) + 1; }
    }
    return n;
  };
  const heath = on(CLASS.heath), field = on(CLASS.farm), wood = on(CLASS.forest);
  assert.ok(heath.heath > heath.dirt && heath.dirt > 5, JSON.stringify(heath));
  assert.ok(field.verge > field.dirt && !field.field, JSON.stringify(field));
  // Fallen leaves slide off it.
  assert.ok(wood.verge > wood.dirt && !wood.forest, JSON.stringify(wood));
});

test("where the route's heights are not the map's the land comes along with the road: one still looks out to the valley", () => {
  // A slope of 45 %, up to the left; between 250 and 350 m the route has our road up to 12 m lower, and further on as much higher than the map.
  const z = (x, y) => 800 - 0.45 * x + y * 0.05, wave = y => (y > 200 && y < 440 ? Math.sin(((y - 200) / 120) * Math.PI) : 0);
  const { s } = world({ z, runs: (x, y) => z(x, y) - 12 * wave(y) });
  for (let y = 100; y <= 540; y += 20) for (const [x, way] of [[10, -1], [16, -1], [24, -1], [40, -1], [-16, 1], [-24, 1], [-40, 1]]) {
    const up = top(s, x, y)[0] - (z(0, y) - 12 * wave(y));
    assert.ok(way * up > 0.5 && Math.abs(up) < 0.45 * Math.abs(x) + 6, `${up} m at ${x}, ${y}`);
  }
});

test('a wall of the map along our road is what holds the land beside it, not one more before that', () => {
  const lines = [['retaining_wall', [[-5, 200], [-5, 400]]], ['wall', [[5, 200], [5, 400]]]], slope = x => 800 + 0.3 * x;
  // How many triangles what stands there takes; and of how many metres along the face on the uphill side is of stone.
  const all = w => small(w.s).length / 3;
  const stone = w => { let n = 0; for (let y = 210; y < 390; y += 4) if ([4.2, 4.5, 4.8, 5.1, 5.4].some(x => over(w.s, x, y)[0][1] === 'front')) n += 4; return n; };
  const as = z => [undefined, lines].map(l => world({ z, lines: l })), [bare, walled] = as(slope), [field, fenced] = as(() => 800);
  assert.equal(all(walled), all(bare), 'on a slope none stands before the face');
  assert.ok(stone(walled) === 180 && stone(bare) < 150, `${stone(walled)} m of wall, and ${stone(bare)} m where the map has none`);
  assert.ok(all(fenced) > all(field) + 400, 'in a field it stands by itself');
});

test('beyond the foot of a wall the land goes on down with no trench, and a bank rises to the wall it comes to over some metres', () => {
  const { s, world: w, route } = world({ z: (x, y) => 800 - 0.2 * x + y * 0.02, k: 'secondary' }), W = S.raise(w, route, { detail: 1 });
  for (let y = 60; y <= 540; y += 12) for (let x = 5.2, was = Infinity; x < 12; x += 0.4) {
    const [z] = top(s, x, y);
    assert.ok(z < was + 0.06, `${(z - was).toFixed(2)} m up at ${x.toFixed(1)}, ${y}`);
    was = z;
  }
  let kinds = 0;
  for (const e of [0, 1]) for (let n = 1; n < W.road.length; n++) {
    const [a, b] = [W.beside[n - 1][e], W.beside[n][e]];
    if (!(a?.h * b?.h > 0)) continue;
    if (a.of !== b.of) kinds++;
    const lean = o => (o.E[o.face + 1] - o.E[o.face]) / Math.abs(o.h);
    assert.ok(Math.abs(lean(a) - lean(b)) < 0.3, `from ${lean(a).toFixed(2)} to ${lean(b).toFixed(2)} at ${W.road[n].d} m`);
  }
  assert.ok(kinds > 2, `${kinds} places where one kind of face goes over into another`);
});

test('a wall comes down to the ground at its end, of stone and with its coping; no scrap of another kind stands there', () => {
  // A slope up to the right that begins at 200 m, with a street into ours at 400 m.
  const { world: w, route } = world({ z: (x, y) => 800 + 0.3 * x * Math.min(1, Math.max(0, (y - 180) / 60)), lines: [['retaining_wall', [[5, 190], [5, 560]]]],
    roads: [['residential', null, [[0, 400], [40, 400]]]] });
  const W = S.raise(w, route, { detail: 1 }), row = W.road.map((p, n) => ({ d: p.d, o: W.beside[n][1] })).filter(({ d, o }) => o && d > 150 && d < 550), stands = row.filter(({ o }) => o.h);
  assert.deepEqual([...new Set(stands.map(({ o }) => o.of))], ['wall']);
  for (const [i, { d, o }] of row.entries()) if (i && row[i - 1].d > d - 3) assert.ok(Math.abs(o.h - row[i - 1].o.h) < 1.3, `${row[i - 1].o.h} to ${o.h} m high at ${d} m`);
  const by = row.filter(({ d }) => Math.abs(d - 400) < 14).map(({ o }) => o.h);
  assert.ok(Math.min(...by) === 0 && Math.max(...by) > 1.5, `${by.map(h => h.toFixed(1))} by the street`);
});

test('a face comes up from nothing also where the slope turns from up to down beside our road', () => {
  const { W } = world({ z: (x, y) => 800 + 0.5 * x * Math.max(-1, Math.min(1, (300 - y) / 8)) });
  for (const e of [0, 1]) {
    const row = W.road.map((p, n) => ({ d: p.d, h: W.beside[n][e]?.h || 0 })).filter(({ d }) => d > 30 && d < 570), high = row.map(({ h }) => h);
    assert.ok(Math.max(...high) > 1.5 && Math.min(...high) < -2, `${Math.max(...high)} up and ${Math.min(...high)} down`);
    row.forEach(({ d, h }, i) => { if (i) assert.ok(Math.abs(h - row[i - 1].h) < 1.3, `${row[i - 1].h} to ${h} m at ${d} m`); });
  }
});

test('where a wall gives way to rock or a bank it comes down along the foot of that, not in one line at full height', () => {
  const { s, W } = world({ z: x => 800 + 1.2 * Math.max(0, x), lines: [['retaining_wall', [[5, 150], [5, 300]]]] }), row = W.road.map((p, n) => ({ p, o: W.beside[n][1] }));
  const i = row.findIndex(({ p, o }, n) => p.d > 280 && row[n - 1].o.of === 'wall' && o.of !== 'wall'), { p, o } = row[i];
  assert.ok(o.h > 2.5 && o.toe[0] === 'wall' && o.toe[1] < row[i - 1].o.h, `${o.toe} of a face of ${o.h} m`);
  // From there on stones of the wall lie low in the face, and of the other kind over them.
  const stones = S.MATERIALS.length, by = (from, to) => [...Array(s.pos.length / 3).keys()].filter(v => { const [x, y] = s.pos.subarray(v * 3); return x > 3 && x < 6 && y > from && y < to; });
  const high = own => by(p.y + 0.1, p.y + 2.4).filter(v => (s.mat[v * 4] > stones) === own).map(v => s.pos[v * 3 + 2] - 800);
  assert.ok(high(true).length && Math.max(...high(true)) < o.h - 1 && Math.max(...high(false)) > o.h - 0.8, `${Math.max(...high(true))} m of wall, ${Math.max(...high(false))} m in all`);
});

// So the shader lays its pictures against them (view/shaders/ground.js): not drawn out over an edge, nor askew on a wall.
test('each piece of a face of rock faces its own way, and the top of a wall tells which way the wall runs', () => {
  const { s } = world({ z: (x, y) => 800 - 0.35 * x + 0.09 * y }), rock = S.MATERIALS.findIndex(m => m.name === 'rock') + 1, off = [];
  for (let i = 0; i < s.idx.length; i += 3) {
    const v = [...s.idx.subarray(i, i + 3)], [a, b, c] = v.map(k => [...s.pos.subarray(k * 3, k * 3 + 3)]);
    if (!v.every(k => s.mat[k * 4] === rock) || !(Math.abs(a[0]) < 5.8)) continue;
    const [p, q] = [b, c].map(o => [o[0] - a[0], o[1] - a[1], (o[2] - a[2]) * EX]), n = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]], l = Math.hypot(...n);
    if (l < 1e-3 || Math.abs(n[2]) > 0.8 * l) continue;
    const m = [0, 1, 2].map(j => v.reduce((t, k) => t + S.unpacked(s.nrm[k])[j], 0));
    off.push((Math.acos(Math.min(1, Math.abs(m[0] * n[0] + m[1] * n[1] + m[2] * n[2]) / l / Math.hypot(...m))) * 180) / Math.PI);
  }
  off.sort((a, b) => a - b);
  assert.ok(off.length > 300 && off[Math.floor(0.95 * off.length)] < 30, `${off.length} triangles, one in twenty over ${off[Math.floor(0.95 * off.length)]}° off`);
  let tops = 0;
  for (let i = 0; i < s.pos.length / 3; i++) {
    const [x, y, z] = S.unpacked(s.nrm[i]);
    if (s.mat[i * 4] <= S.MATERIALS.length || s.mat[i * 4 + 3] !== 3 || Math.hypot(x, y) > 0.07 || z < 0 || Math.abs(s.pos[i * 3]) > 6) continue;
    tops++;
    assert.ok(Math.abs(x) > 0.02 && Math.abs(y) < 0.2 * Math.abs(x), `a wall's top along the road leans ${x}, ${y}`);
  }
  assert.ok(tops > 100, `${tops} corners of a wall's top`);
});

test("where the land falls beside our road its face stands under the road's edge or out from it, never in under it", () => {
  const { s, world: w, route } = world({ z: x => 800 - 0.35 * x }), W = S.raise(w, route, { detail: 1 }), rock = S.MATERIALS.findIndex(m => m.name === 'rock') + 1;
  const falls = W.road.map((p, n) => ({ y: p.y, o: W.beside[n][1], hw: p.q.w / 2 })).filter(({ y, o }) => y > 60 && y < 540 && o.of === 'rock' && o.h < -1);
  assert.ok(falls.length > 20, `${falls.length} samples with a face of rock down from the road`);
  for (let i = 0, n = 0; i < s.pos.length / 3; i++) {
    const [x, y, z] = s.pos.subarray(i * 3, i * 3 + 3), by = s.mat[i * 4] === rock && x > 0 && x < 6 && z < 799.6 && falls.find(f => Math.abs(f.y - y) < 1.3);
    if (by) assert.ok(++n && x > by.hw + by.o.E[3] - 0.15, `${(by.hw + by.o.E[3] - x).toFixed(2)} m in under the edge at ${y.toFixed(0)}, ${(800 - z).toFixed(1)} m down`);
  }
});

test("our side ends on the land also where a path beside it goes off down the slope", () => {
  const { world: w, route } = world({ z: x => 800 - 0.4 * x, roads: [['path', null, [[5.5, 0], [5.5, 250], [6.5, 270], [6, 290], [9, 330], [30, 360], [60, 420]]]] });
  const W = S.raise(w, route, { detail: 1 });
  let by = 0;
  for (const [n, p] of W.road.entries()) for (const o of W.beside[n]) if (o?.E && !o.leg && !o.water && !o.deck) {
    if (o.way) by++;
    const end = o.E.length - 2;
    near(o.Z[end], o.z + o.at(o.E[end]), 0.35, `${p.d} m, ${o.s > 0 ? 'right' : 'left'}:`);
  }
  assert.ok(by > 60, `${by} samples with the path beside them`);
});

test('in a town the road has a kerb and a pavement; land built up with no house on it is no town', () => {
  const houses = Array.from({ length: 30 }, (_, i) => [i % 2 ? 14 : -14, 20 + i * 20, 9, 8, 0, 6]), town = world({ z: () => 50, land: 7, style: 'nl', country: 'NL', houses, k: 'residential' });
  let kerbs = 0;
  for (let y = 60; y < 540; y += 30) for (const e of [-1, 1]) {
    const edge = 2.5, foot = top(town.s, e * (edge - 0.02), y), [up, of] = top(town.s, e * (edge + 1), y);
    assert.equal(of, 'slabs', `a pavement at ${y} m`);
    near(up - foot[0], 0.13, 0.04, `its height at ${y} m`);
    kerbs++;
  }
  assert.ok(kerbs > 20);
  const empty = world({ z: () => 50, land: 7, style: 'nl', country: 'NL', k: 'residential' });
  assert.notEqual(top(empty.s, 3.6, 300)[1], 'slabs');
});

// The chequers of the finish and the white of the start run over the whole of the road, which is higher in its middle; and where the
// road comes over its own earlier pass, a little higher or lower than that, they lie on the higher of the two.
test('the lines across our road lie on top of it, whole, also where it crosses its earlier pass', () => {
  // North over 400 m, round to the left, and back over it at (0, 200).
  const way = [[0, 0], [0, 400], [-60, 460], [-140, 400], [-140, 200], [140, 200]], pts = [way[0]];
  for (let i = 1; i < way.length; i++) {
    const [[a, b], [c, d]] = [way[i - 1], way[i]], k = Math.round(Math.hypot(c - a, d - b) / 10);
    for (let j = 1; j <= k; j++) pts.push([a + ((c - a) * j) / k, b + ((d - b) * j) / k]);
  }
  const long = pts.reduce((sum, p, i) => sum + (i && Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1])), 0);
  const lines = [{ at: 100, kind: 'line', end: false }, { at: long - 140, kind: 'line', end: true }, { at: 300, kind: 'kom', end: true }];
  const { s, W } = world({ z: () => 100, pts, across: lines }), high = (x, y, kind) => over(s, x, y, [kind])[0]?.[0];
  for (const { at } of lines) for (let p = W.place(at), o = -2.9; o <= 2.9; o += 0.21) for (const f of [-0.33, 0.04, 0.38]) {
    const [ca, sa] = [Math.cos(p.dir), Math.sin(p.dir)], [x, y] = [p.x + ca * o + sa * f, p.y - sa * o + ca * f], [paint, road] = [high(x, y, 'mark'), high(x, y, 'close')];
    assert.ok(paint > road + 0.002 && paint < road + 0.06, `${(paint - road).toFixed(3)} m over the road at ${o.toFixed(1)}, ${f} of the line at ${at} m`);
  }
});

// The map has a hillside of a town, or the slope below a car park, as paved.
test('what the map has as paved is that only where it is nearly level', () => {
  const houses = Array.from({ length: 30 }, (_, i) => [i % 2 ? 30 : -30, 20 + i * 20, 9, 8, 0, 6]), beside = fall => top(world({ z: x => 60 + fall * Math.max(0, x), land: 13, style: 'nl', country: 'NL', houses, k: 'residential' }).s, 14, 310)[1];
  assert.equal(beside(0.04), 'slabs');
  assert.notEqual(beside(0.2), 'slabs');
});

test('a field is wide: between our road and a path beside it, or round a house, there is no crop but grass', () => {
  const { s } = world({ z: () => 50, land: 1, style: 'nl', country: 'NL', roads: [['cycleway', null, [[16, 0], [16, 600]]]], own: Array(61).fill(['secondary', null]), houses: [[-40, 300, 9, 8, 0, 6]] });
  assert.equal(top(s, 60, 300)[1], 'field');
  for (let y = 100; y < 500; y += 20) assert.notEqual(top(s, 10, y)[1], 'field', `the verge at ${y} m`);
  assert.notEqual(top(s, -33, 300)[1], 'field', 'its garden');
});

// The map has a street's pavement as a footway of its own beside it: one paving then, not two with a fin of grass between.
test('in a town a footway of the map right beside our road is its pavement; one past a strip of grass lies there', () => {
  const houses = Array.from({ length: 30 }, (_, i) => [i % 2 ? 20 : -20, 20 + i * 20, 9, 8, 0, 6]);
  const across = off => { const { s } = world({ z: () => 50, land: 7, style: 'nl', country: 'NL', houses, k: 'residential', roads: [['footway', null, [[off, 0], [off, 600]]]] });
    return [150, 290, 430].map(y => Array.from({ length: 48 }, (_, i) => (top(s, 2.7 + i * 0.1, y)[1] === 'slabs' ? '#' : '.')).join('').replace(/(.)\1*/g, '$1')); };
  for (const seen of across(5)) assert.equal(seen.replace(/^\./, ''), '#.', 'one pavement');
  for (const seen of across(5.9)) assert.equal(seen.replace(/^\./, ''), '#.#.', 'a pavement and a footway');
  // Out of town it is what gives our road one.
  const out = roads => top(world({ z: () => 50, land: 2, roads }).s, 4.3, 300);
  assert.equal(out([['footway', null, [[5, 0], [5, 600]]]])[1], 'slabs');
  assert.ok(out([['footway', null, [[5, 0], [5, 600]]]])[0] > 50.02 && out([])[1] !== 'slabs', 'with a kerb');
});

// Above the lake at Lavaux a footway beside the road's pavement fell away with the slope from that on: it lies on our side, with the wall beyond it.
test('a footway along our road in a village stays level where the land falls away beyond', () => {
  const houses = Array.from({ length: 30 }, (_, i) => [-14, 20 + i * 20, 9, 8, 0, 6]);
  const { s } = world({ z: x => 200 - 1.2 * Math.max(0, x - 7), land: 7, houses, k: 'residential', roads: [['footway', null, [[5.9, 60], [5.9, 540]]]] });
  for (let y = 100; y < 500; y += 5) near(top(s, 6.5, y)[0], top(s, 5.3, y)[0], 0.12, `the footway from side to side at ${y} m`);
  assert.ok(top(s, 11, 300)[0] < 197, 'the slope beyond it');
});

// Where a shop stands back from the pavement a few metres the ground between is paved; before a farm it is not.
test('before the fronts of a town the ground is paved up to the pavement', () => {
  const at = kind => {
    const { s } = world({ z: () => 50, land: 7, style: 'meuse', country: 'BE', k: 'residential', houses: Array.from({ length: 30 }, (_, i) => [i % 2 ? 11 : -11, 20 + i * 20, 9, 12, 0, 6, '', kind]) });
    let paved = 0;
    for (let i = 4; i < 26; i++) for (const o of [4.6, 5.4, 6]) paved += top(s, i % 2 ? o : -o, 20 + i * 20)[1] === 'slabs';
    return paved;
  };
  assert.equal(at('retail'), 66);
  assert.equal(at('farm'), 0);
});

// The map has the open ground of a dry village for bare rock, and what is built on a bare summit for a town.
test('bare rock among houses is grass, but up where nothing grows it is rock, with houses on it too', () => {
  const houses = Array.from({ length: 30 }, (_, i) => [i % 2 ? 16 : -16, 20 + i * 20, 9, 8, 0, 6]), beside = o => top(world({ style: 'med', k: 'secondary', houses, ...o }).s, 8.5, 300)[1];
  assert.equal(beside({ z: () => 450, land: 6 }), 'grass');
  assert.equal(beside({ z: () => 450, land: 6, houses: [] }), 'rock');
  assert.equal(beside({ z: () => 1900, land: 6 }), 'rock');
  assert.equal(beside({ z: () => 1900, land: 7 }), 'rock');
});

// A lake's shore 14 m off the road's middle: its bank goes up 7 m within a cell of the map's heights. Out on it all is water,
// also where the map has it higher from one place on: it lies level all over.
test('water does not climb a steep shore', () => {
  const { s, W } = world({ z: (x, y) => (x < 14 ? 97 : y < 250 ? 90 : 91.5), land: x => (x > 14 ? 8 : 1), k: 'secondary' });
  let high = 0, n = 0, dry = 0;
  for (const kind of ['close', 'near', 'plain']) for (let r = s.runs[kind], i = 0; i < r.length; i += 3) for (let k = r[i + 1]; k < r[i + 1] + r[i + 2]; k++) {
    const v = s.idx[k], own = s.mat.subarray(v * 4, v * 4 + 4); // mesh.js: its material, or the three of its triangle and which is its own
    const [x, y, z] = s.pos.subarray(v * 3, v * 3 + 3);
    if (own[own[3] < 3 ? own[3] : 0] !== WATER_MAT) { if (x > 30) dry++; } else { n++; if (x < 30) high = Math.max(high, z - W.levelBy(60, y)); }
  }
  assert.ok(n > 500 && high < 0.7, `${n} corners of water, up to ${high} m over it`);
  assert.equal(dry, 0);
  for (let y = 0; y < 600; y += 10) near(W.levelBy(60, y), W.levelBy(60, 100), 0.01, `the lake at ${y} m`);
});

// The height map knows no road: where a hairpin was dug into a slope it can have the slope as it was, over both its legs.
test('inside a hairpin the land goes from the one leg to the other, with no hill over both', () => {
  const pts = [...Array(28).keys()].map(i => [0, i * 10]);
  for (let a = 0; a <= 8; a++) pts.push([11 - 11 * Math.cos((a * Math.PI) / 8), 274 + 11 * Math.sin((a * Math.PI) / 8)]);
  for (let i = 27; i >= 0; i--) pts.push([22, i * 10]);
  const { s } = world({ z: x => 100 + x / 11 + 9 * Math.max(0, 1 - Math.abs(x - 11) / 11), runs: x => 100 + x / 11, land: 1, pts });
  for (let y = 60; y <= 260; y += 8) for (let x = 5; x <= 17; x += 2) assert.ok(top(s, x, y)[0] < 102.5, `${top(s, x, y)[0]} m at ${x}, ${y}`);
});

test('between two legs of a hairpin that part their sides meet halfway, along an even line and with no pit between them', () => {
  // From 11 m apart to 25 m, the one some 5 m over the other.
  const pts = [...Array(28).keys()].map(i => [0, i * 10]);
  for (let a = 0; a <= 8; a++) pts.push([5.5 - 5.5 * Math.cos((a * Math.PI) / 8), 274 + 5.5 * Math.sin((a * Math.PI) / 8)]);
  for (let i = 27; i >= 0; i--) pts.push([11 + (270 - i * 10) * 0.055, i * 10]);
  const far = y => 11 + (270 - y) * 0.055, { s, W } = world({ z: (x, y) => 100 + (5 * x) / far(y), land: 1, pts });
  const to = W.road.map((p, n) => ({ p, o: W.beside[n][1] })).filter(({ p, o }) => p.d > 60 && p.d < 180 && o.meets && !o.leg).map(({ o }) => o.to);
  assert.ok(to.length > 20);
  to.forEach((m, i) => { if (i) near(m, to[i - 1], 0.35, 'the end of our side goes from'); });
  for (let y = 80; y <= 170; y += 0.7) for (let x = 5; x < far(y) - 5; x += 0.4) assert.ok(top(s, x, y)[0] > 99.5, `${(100 - top(s, x, y)[0]).toFixed(1)} m under the lower leg at ${x.toFixed(1)}, ${y.toFixed(1)}`);
});

// The land between two stretches of ours was as much the one's as the other's up to their edges: a pavement lay a metre up beside the lower.
test('round the corner of a steep street the ground beside us begins at our edge, and a path there lies level with us', () => {
  const pts = Array.from({ length: 41 }, (_, i) => (i < 21 ? [0, 100 + i * 10] : [(i - 20) * 10, 300])), falls = (x, y) => 100 + 0.14 * Math.max(0, 300 - y) * Math.min(1, Math.max(0, (60 - x) / 60));
  const { s } = world({ pts, z: falls, land: 5, style: 'nl', country: 'NL', roads: [['footway', null, [[14, 292], [60, 292]]]] });
  for (let x = 16; x <= 40; x += 2) near(top(s, x, 292)[0], 100, 0.35, `the path at ${x} m`);
});

test('inside a sharp bend the ground goes from the one leg to the edge of the other, though that lies aslant', () => {
  // The bend of the national championships of 2026 at 2,000 m, down round a hill.
  const round = [[0, 0], [-2, 4.4], [-3.9, 8.8], [-5.8, 13.2], [-7.6, 17.5], [-9.5, 21.9], [-11.4, 26.3], [-13.2, 30.8], [-14.4, 35.4], [-13.3, 39.6], [-8.7, 39.5], [-4.1, 38.4]];
  const pts = [...Array.from({ length: 20 }, (_, i) => [1.9 * (20 - i), -4.4 * (20 - i)]), ...round, ...Array.from({ length: 20 }, (_, i) => [-4.1 + 4.65 * (i + 1), 38.4 - 1.1 * (i + 1)])];
  const { W } = world({ z: () => 104, runs: () => 100, land: 1, k: 'unclassified', pts });
  let seen = 0;
  for (const { p, o: [, o] } of W.stops) if (p.d > 110 && p.d < 170 && o && !o.seam) for (const q of W.road) if (Math.abs(q.d - p.d) > 6 && Math.abs(q.d - p.d) < 30) {
    const off = Math.hypot(o.X[8] - q.x, o.Y[8] - q.y) - q.q.w / 2;
    seen++;
    assert.ok(off > 0.25, `the ground of ${p.d.toFixed(1)} m ends ${off.toFixed(1)} m from the asphalt of ${q.d} m`);
  }
  assert.ok(seen > 50);
});

test('where the legs of a hairpin lie close the higher stands on walls, whole along the road, and no land comes through them', () => {
  // The one 13 m beside the other and 5 m higher.
  const pts = [...Array(28).keys()].map(i => [0, i * 10]);
  for (let a = 0; a <= 8; a++) pts.push([6.5 - 6.5 * Math.cos((a * Math.PI) / 8), 274 + 6.5 * Math.sin((a * Math.PI) / 8)]);
  for (let i = 27; i >= 0; i--) pts.push([13, i * 10]);
  const { s, world: w, route } = world({ z: x => 100 + (5 * x) / 13, land: 1, pts }), W = S.raise(w, route, { detail: 1 });
  const row = W.road.map((p, n) => ({ p, o: W.beside[n][1] })).filter(({ p }) => p.d > 60 && p.d < 240), { p: { q } } = row[0];
  for (const { p, o } of row) assert.ok(o.h > 1.3 && o.of === 'wall', `${o.of} ${o.h} m high at ${p.d} m`);
  for (let y = 60; y <= 240; y += 1) for (const m of [0.2, 0.45]) assert.ok(top(s, q.w / 2 + m, y)[0] < 100.1, `${top(s, q.w / 2 + m, y)[0] - 100} m over the road, ${m} m beside it at ${y}`);
});

// The bends of the Stelvio: a turn on r m, tighter than its road is wide, on a road that climbs `climb` m a m from `low` m on, its second leg
// going off from the first by `part` m a m.
const TURN = 150;
function hairpin(r, climb, low = 100, part = 0) {
  const pts = [...Array(60).keys()].map(i => [0, i * 2.5]), on = TURN + Math.PI * r;
  for (let a = 0; a <= 3; a++) pts.push([r - r * Math.cos((a * Math.PI) / 3), TURN + r * Math.sin((a * Math.PI) / 3)]);
  for (let i = 59; i >= 0; i--) pts.push([2 * r + part * (TURN - i * 2.5), i * 2.5]);
  const high = (x, y) => low + climb * (y > TURN ? TURN + r * Math.atan2(y - TURN, r - x) : x < r + (part * (TURN - y)) / 2 ? y : on + TURN - y);
  return world({ z: (x, y) => high(x, Math.min(y, TURN)), runs: high, land: 1, pts });
}
test('a hairpin tighter than the road is wide is one surface of asphalt, with no fold and nothing of its sides on it', () => {
  const { s, route } = hairpin(2.4, 0.1), place = S.placer(route, s.lat0, s.lon0);
  let seen = 0;
  for (let d = TURN - 6; d <= TURN + 13; d += 0.5) {
    const p = place(d), at = [];
    for (let o = 0; o <= 2.8; o += 0.2) at.push(top(s, p.x + Math.cos(p.dir) * o, p.y - Math.sin(p.dir) * o));
    at.forEach(([z, of], i) => {
      assert.equal(of, 'asphalt', `${(i * 0.2).toFixed(1)} m inside at ${d} m`);
      if (i) near(z, at[i - 1][0], 0.25, `a step ${(i * 0.2).toFixed(1)} m inside at ${d} m:`);
    });
    seen++;
  }
  assert.ok(seen > 30);
  // Round it our road has a side everywhere, outside and in, of no width where the legs are one.
  for (const r of [2.4, 3.1, 3.4, 4]) { const { W } = hairpin(r, 0.1); W.road.forEach((p, n) => { if (Math.abs(p.d - TURN) < 40) assert.ok(W.beside[n][0] && W.beside[n][1], `at ${p.d} m of one of ${r} m`); }); }
  // Where its legs part a wall begins at once; up in the snow too, which lies on what that is of.
  assert.ok(hairpin(2.8, 0.12, 3200, 1).s.stats.triangles > 1000);
});

// The map has a shore in steps, now nearer our road and now further off: beside it one wall or bank runs on down into the water, and
// nothing comes and goes.
test('along a lake the side of the road runs on down to the water, whole and even, with no piece of a bridge beside it', () => {
  const shore = y => [-5, -10, -7, -5, -12, -5][Math.floor(y / 15) % 6], { s } = world({ z: x => (x < -11 ? 94 : 100), land: (x, y) => (x < shore(y) ? 8 : 1) });
  const edge = -3.2, foot = [];
  for (let y = 60; y < 540; y += 2.5) {
    // But for its rail, 0.6 m from the asphalt; and the wall has a coping.
    const down = Array.from({ length: 60 }, (_, i) => over(s, edge - i / 5, y, ['close']).find(([, of]) => of !== 'plain')).filter(Boolean);
    assert.ok(over(s, edge - 1.1, y, ['close']).every(([z]) => z < 100.05), `${y} m: nothing stands there`);
    down.slice(1).forEach(([z], i) => assert.ok(z < Math.max(94, down[i][0]) + 0.25, `${y} m: it goes down to the water`));
    foot.push(down.findIndex(([z]) => z < 95) / 5);
  }
  assert.ok(Math.min(...foot) > 0, `down in the water everywhere, ${foot}`);
  foot.slice(1).forEach((m, i) => near(m, foot[i], 1.7, `the shore ${62.5 + i * 2.5} m on`));
});

// A square of the map out in the water that is land is as low as the water there, not as high as the road it is near to.
test('no spike of land stands up out of the water beside the road', () => {
  const { s } = world({ z: x => (x < -4 ? 94 : 100), runs: () => 100, k: 'residential', land: (x, y) => (x < 0 && !(x > -10 && x < -5 && y > 300 && y < 305) ? 8 : 1) });
  const lake = top(s, -60, 300)[0];
  for (let y = 290; y <= 315; y += 1) for (let x = -11; x <= -6; x += 0.5) assert.ok(top(s, x, y)[0] < lake + 0.7, `${top(s, x, y)[0] - lake} m over it at ${x}, ${y}`);
});

// Each water of the map lies at its own height: before, all of it within 150 m went down to the lowest.
test('a pond by a river lies level at its own height, and a brook runs down with its land', () => {
  const pond = (x, y) => Math.abs(x - 60) < 20 && Math.abs(y - 300) < 25, { s } = world({ z: x => (x > 170 ? 90 : 97), land: (x, y) => (x > 180 || pond(x, y) ? 8 : 4), style: 'nl', country: 'NL' });
  for (const y of [285, 300, 315]) near(top(s, 60, y)[0], 97, 0.1, `the pond at ${y}`);
  near(top(s, 210, 300)[0], 90, 0.1, 'the river');
  // Nor does one lie up the bank of a cutting of ours.
  const cut = world({ z: () => 97, runs: () => 93, land: (x, y) => (Math.abs(x - 24) < 11 && y > 200 && y < 400 ? 8 : 4), style: 'nl', country: 'NL' }).s;
  for (let x = 14; x < 34; x += 2) assert.ok(top(cut, x + 2, 300)[0] - top(cut, x, 300)[0] < 1.1, `the bank ${x} m from ours`);
  const fall = (x, y) => 300 - 0.1 * y + 0.2 * Math.max(0, Math.abs(x - 62) - 10), brook = world({ z: fall, land: x => (x > 54 && x < 72 ? 8 : 1) });
  for (let y = 60; y < 540; y += 20) near(top(brook.s, 63, y)[0], 300 - 0.1 * y, 1, `the brook at ${y}`);
});

// The height map has a river in steps of 1.6 m and here and there a hole: as low as the lowest within 150 m, it stood in steps too, a wall in the water.
test('a river that the map has in steps, or with a hole in it, goes down evenly', () => {
  const { s } = world({ z: (x, y) => 100 - 1.6 * Math.floor(y / 150) - (Math.abs(x - 100) < 10 && Math.abs(y - 400) < 10 ? 5 : 0), runs: () => 103, land: x => (x > 30 ? 8 : 4), style: 'nl', country: 'NL' });
  for (const x of [80, 100, 140]) for (let y = 60; y < 540; y += 10) near(top(s, x, y + 10)[0], top(s, x, y)[0], 0.5, `the river at ${x}, ${y}`);
});

// A brook that winds was evened out along the rows and the columns of the land's cells, of which it has two or three each: it stood 2 m higher in one
// cell than in the next (by the VAM hill in Drenthe). The map has its bed only here and there, and its banks elsewhere.
test('a brook that winds goes down evenly, and lies level from bank to bank', () => {
  const mid = y => 90 + 35 * Math.sin(y / 45), wet = (x, y) => Math.abs(x - mid(y)) < 9, bed = y => 96 - 0.012 * y;
  const { W } = world({ z: (x, y) => (wet(x, y) ? bed(y) + (Math.floor(y / 10) % 5 ? 2.4 : 0) : 100), runs: () => 100, land: (x, y) => (wet(x, y) ? 8 : 1), style: 'nl', country: 'NL' });
  for (let y = 40; y < 560; y += 5) near(W.levelBy(mid(y), y), bed(y) + 0.3, 0.75, `its water at ${y} m`);
});

// On the quay of the Meuse in Huy the map has the river under the path beside our road: our side went down to the water before that, and there the
// path was off by as much.
test('a path between our road and a river lies on land, also where the map has water there', () => {
  const { s } = world({ z: x => (x < -10 ? 96 : 100), runs: () => 100, land: x => (x < -5 ? 8 : 4), style: 'meuse', country: 'BE', roads: [['cycleway', 'paved', [[-7.5, 0], [-7.5, 600]]]] });
  for (let y = 100; y < 500; y += 5) for (let x = -8.5; x < 0; x += 0.5) near(top(s, x, y)[0], 100, 0.35, `the land at ${x}, ${y}`);
  for (let y = 100; y < 500; y += 20) near(top(s, -25, y)[0], 96, 0.2, `the river at ${y}`);
});

// Closely measured land has the road's own bench in it: made level for 40 m more, a slope by the Meuse became a terrace with a cliff at its edge.
test('beside a road on a slope the land is as the map has it, where that is closely measured', () => {
  const slope = x => 100 + (Math.abs(x) < 4 ? 0 : -0.45 * (x - 4 * Math.sign(x))), at = measured => world({ z: slope, runs: () => 100, land: 1, style: 'meuse', country: 'BE', measured }).W.G;
  for (const x of [18, 25, 32]) near(at(true).at(x, 300), slope(x), 0.6, `${x} m off`);
  assert.ok(at(undefined).at(18, 300) > slope(18) + 2, 'else nearer our road');
});

// The side of our road was of water from 0.4 m over it, and the ground beside it lay in a groove 0.4 m deep: water on a slope, right beside us.
// Nor does it lie less than half a metre under the road, however high the map has it.
test('water beside our road lies level up to its shore', () => {
  for (const up of [0.1, 0.6]) {
    const { s } = world({ z: x => (x < -7 ? 100 - up : 100), runs: () => 100, land: x => (x < -7 ? 8 : 1), style: 'nl', country: 'NL' });
    let wets = 0;
    for (let y = 100; y < 500; y += 7) for (let x = -20; x < -3; x += 0.25) {
      const [z, of] = top(s, x, y);
      if (of === nameOf(WATER_MAT)) { wets++; near(z, 100 - Math.max(up, 0.5), 0.13, `the water at ${x}, ${y}`); }
    }
    assert.ok(wets > 1000, `${wets} places of water`);
  }
});

// A lake the map has at one height lies at that all over, also where a brook leaves it and by a shore that is lower in the map; before it sloped down
// to those over 150 m. A river that the map has as high as its quay does not go up all the way with that, to our road.
test('a lake lies level up to its shore, and a river under its quay', () => {
  const wet = (x, y) => x > 60 && x < 260 && y > 100 && y < 500, brook = (x, y) => Math.abs(x - 165) < 10 && y <= 100;
  const z = (x, y) => (brook(x, y) ? 86 + 0.04 * y : wet(x, y) ? (x < 80 && y > 280 && y < 320 ? 88 : 90) : 94);
  const { s } = world({ z, land: (x, y) => (wet(x, y) || brook(x, y) ? 8 : 1) });
  for (const [x, y] of [[72, 300], [85, 300], [165, 115], [165, 200], [200, 480]]) near(top(s, x, y)[0], 90, 0.05, `the lake at ${x}, ${y}`);
  near(top(s, 165, 25)[0], 87, 0.7, 'the brook that leaves it');
  const river = world({ z: () => 100, runs: () => 105, land: x => (x > 30 ? 8 : 4), style: 'nl', country: 'NL' }).s;
  for (const y of [150, 300, 450]) near(top(river, 80, y)[0], 103, 0.1, `the river at ${y}`);
});

// A street that the map's land has in the water up to where its bridge begins was left out there: a gap with the river in it. And a stream
// goes into the ground at our road, where it was cut off square.
test('a street goes on to its bridge over a river, and a stream into its pipe', () => {
  const land = x => (x > 40 && x < 70 ? 8 : 4), z = x => (x > 40 && x < 70 ? 98 : 100);
  const { s } = world({ z, land, style: 'nl', country: 'NL', roads: [['residential', null, [[0, 300], [47, 300]]], ['residential', null, [[47, 300], [63, 300]], 1], ['residential', null, [[63, 300], [140, 300]]]] });
  for (let x = 6; x < 135; x += 1) assert.equal(top(s, x, 300)[1], 'asphalt', `the street ${x} m from ours`);
  near(top(s, 55, 260)[0], 98, 0.1, 'the river beside it');
  const pipe = world({ z: () => 100, land: 4, style: 'nl', country: 'NL', streams: [['stream', [[-60, 300], [60, 300]]]] });
  const m = [...pipe.W.blocks.values()].flatMap(b => { const { nv, p, m } = b.m.road || { nv: 0 }; return Array.from({ length: nv }, (_, i) => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2], m[i * 4]]); }).filter(v => v[3] === WATER_MAT);
  const out = Math.min(...m.map(v => Math.abs(v[0])));
  for (const [x, y, z] of m.filter(v => Math.abs(v[0]) < out + 0.5)) assert.ok(z < pipe.W.G.at(x, y) - 0.2, `its water ${(z - pipe.W.G.at(x, y)).toFixed(2)} m over the ground ${x} m from the middle of ours`);
});

// Where its water is drawn: the corners of what is of water on the ground, [x, y, z] each.
const waterOf = W => [...W.blocks.values()].flatMap(b => { const { nv, p, m } = b.m.road || { nv: 0 }; return Array.from({ length: nv }, (_, i) => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2], m[i * 4]]); }).filter(v => v[3] === WATER_MAT);

// A stream was a flat band laid over the land: a plank on a slope, a sheet of glass where it ended, loose pieces beside our road.
test('a stream lies in a bed by our road and on level land beyond it, and is left out on a slope', () => {
  const across = (z, y = () => 300) => world({ z, land: 1, streams: [['stream', [[6, y(6)], [60, y(60)], [150, y(150)]]]] }).W, flat = across(x => 100 - 0.02 * Math.max(0, x - 8), x => 300 + 0.3 * x), its = waterOf(flat);
  assert.ok(its.length > 100, 'it shows on level land');
  for (const [x, y, z] of its) assert.ok(z < flat.G.at(x, y) + 0.09, `its water ${(z - flat.G.at(x, y)).toFixed(2)} m over the ground ${x} m from ours`);
  for (let x = 14; x < 19; x += 1) assert.ok(flat.G.at(x, 300 + 0.3 * x) < flat.G.at(x, 310 + 0.3 * x) - 0.6, `its bed ${x} m from ours`);
  const ends = Math.min(...its.map(v => v[0]));
  for (const [x, y, z] of its.filter(v => v[0] < ends + 1)) assert.ok(z < flat.G.at(x, y), 'at our road it goes in under the land');
  assert.equal(waterOf(across(x => 100 + 0.25 * Math.max(0, x - 8))).length, 0, 'straight up a slope');
  assert.equal(waterOf(across((x, y) => 100 + 0.4 * y)).length, 0, 'along a slope');
  const street = world({ z: () => 100, land: 1, roads: [['residential', null, [[0, 200], [40, 200], [40, 400]]]], streams: [['stream', [[8, 300], [150, 300]]]] }).W;
  for (const [x] of waterOf(street)) assert.ok(Math.abs(x - 40) > 3.4, `over a street, ${(x - 40).toFixed(1)} m from its middle`);
});

test('a ditch the map has right beside our road is the ditch of that side', () => {
  const { W } = world({ z: () => 100, land: 1, streams: [['ditch', [[8, 100], [8, 500]]]] });
  assert.equal(waterOf(W).length, 0);
  for (const [n, p] of W.road.entries()) if (p.y > 130 && p.y < 470) assert.ok(W.beside[n][1].ditch > 0.4 && !W.beside[n][0].ditch, `at ${p.y}`);
});

// Ponds of a few metres and stretches of a brook on a slope were flat pieces with straight edges on the grass, or dug a pit.
test('a water too small or too steep for the land to have it level is left out', () => {
  const pond = (z, x1, y1) => { const s = world({ z, land: (x, y) => (x > 60 && x < x1 && y > 290 && y < y1 ? 8 : 1) }).s; return top(s, (60 + x1) / 2, (290 + y1) / 2)[1]; };
  assert.equal(pond(() => 100, 120, 350), nameOf(WATER_MAT));
  assert.notEqual(pond(() => 100, 75, 305), nameOf(WATER_MAT));
  assert.notEqual(pond(x => 100 + 0.12 * Math.max(0, x - 20), 120, 350), nameOf(WATER_MAT));
});

// Where the shore of a pond comes by the road's side that went down to the water at once, a step across the grass.
test('at the ends of a shore the side of the road comes up to the land, not in a step', () => {
  const wet = (x, y) => x > 8 && x < 100 && y > 200 && y < 400, { s } = world({ z: (x, y) => (wet(x, y) ? 98.6 : 100), land: (x, y) => (wet(x, y) ? 8 : 1) });
  near(top(s, 12, 300)[0], 98.6, 0.1, 'the pond');
  for (const x of [6, 7.5, 9]) for (let y = 150; y < 450; y += 2.5) near(top(s, x, y + 2.5)[0], top(s, x, y)[0], 0.45, `${x} m from the middle, at ${y} m`);
});

// The height map is too coarse for the bank of a river: laid as low as it is, the water had a cliff of one cell round it, in steps.
test('the bank of a water goes down to it with the land over some cells, not at once', () => {
  const { s } = world({ z: x => (x < 60 ? 108 : Math.max(100, 108 - (x - 60) / 10)), runs: () => 108, land: x => (x > 60 ? 8 : 1) });
  const at = [15, 25, 35, 45, 55, 65].map(x => top(s, x, 300)[0]);
  near(at.at(-1), 100, 0.3, 'the water');
  for (let i = 1; i < at.length; i++) assert.ok(at[i - 1] - at[i] < 4 && at[i - 1] > at[i] - 0.01, `${at.map(z => z.toFixed(1))}`);
});

// The shore of a river in a town was a bank of grass, ragged as the map's cells are.
test('a town has a quay by a large water, and open land a bank', () => {
  const by = (of, shore = 60) => {
    const land = x => (x > shore ? 8 : of), houses = Array.from({ length: 12 }, (_, i) => [shore > 30 ? 28 : -20, 40 + i * 45, 14, 10, 0, 7, '', 'house', {}]);
    return world({ z: x => (x > shore ? 97 : 100), land, houses, style: 'nl', country: 'NL' });
  }, { W, s } = by(CLASS.town);
  assert.equal(W.quays.length, 1);
  for (let y = 100; y < 500; y += 5) {
    assert.equal(top(s, 60, y)[1], 'slabs', `its paving at ${y} m`);
    near(top(s, 60, y)[0], 100, 0.3, 'its top');
    near(top(s, 64.5, y)[0], 97, 0.2, `the water at its foot at ${y} m`);
    near(W.G.at(60, y), top(s, 60, y)[0], 0.05, 'what stands on it');
  }
  assert.equal(by(CLASS.grass).W.quays.length, 0);
  // Of a river right beside our road too: its side ends at the paving of that.
  const beside = by(CLASS.town, 11);
  for (let y = 100; y < 500; y += 5) near(top(beside.s, 7, y)[0], 100, 0.2, `beside ours at ${y} m`);
  for (let y = 100; y < 500; y += 5) near(top(beside.s, 15, y)[0], 97, 0.2, `the water at ${y} m`);
});

// Amsterdam: a street along a canal made its water land for ten metres out, and of one between two streets nothing was left but sand.
test('a canal between two streets is water, between two straight quays', () => {
  const land = x => (x > 12 && x < 37 ? 8 : CLASS.town), z = x => (x > 12 && x < 37 ? 98.4 : 100), roads = [['residential', null, [[8, 0], [8, 600]]], ['residential', null, [[41, 0], [41, 600]]]];
  const houses = Array.from({ length: 48 }, (_, i) => [i % 2 ? 58 : -16, 5 + Math.floor(i / 2) * 25, 20, 10, Math.PI / 2, 9, '', 'house', {}]);
  const { W, s } = world({ z, land, roads, houses, style: 'nl', country: 'NL' });
  const quays = W.quays.filter(run => run.length > 100);
  assert.equal(quays.length, 2);
  for (let y = 100; y < 500; y += 10) {
    near(top(s, 24.5, y)[0], 98.4, 0.1, `the water at ${y} m`);
    assert.ok(![15, 20, 24.5, 30, 34].some(x => top(s, x, y)[1] === 'sand'), `no sand at ${y} m`);
    for (const x of [8, 41]) { const [up, of] = top(s, x, y); assert.equal(of, 'asphalt', `the street at ${x} m`); near(up, 99.7, 0.4, `its height at ${y} m`); }
  }
  for (const run of quays) for (const p of run.filter(p => p.y > 50 && p.y < 550)) near(p.x, run[70].x, 0.3, 'its wall, straight');
});

// Valkenburg: the Geul, ten metres wide through the town, ran between heaps of paving. So narrow it was taken for an inlet, that has no quay, and a
// quay all round a water, that ends where it begins, for a stump. Nor does one stand higher than our road beside it.
test('a river of ten metres through a town runs between quays; at the mouth of an inlet the quay goes on', () => {
  const geul = of => world({ z: (x, y) => 100 - 0.01 * y, land: (x, y) => (x > 10 && x < 20 && y > 100 && y < 500 ? 8 : of), style: 'nl', country: 'NL' }), { W, s } = geul(CLASS.paved);
  for (let y = 120; y < 480; y += 10) {
    assert.equal(top(s, 15, y)[1], nameOf(WATER_MAT), `the water at ${y} m`);
    for (const x of [8, 22]) { const [up, of] = top(s, x, y); assert.equal(of, 'slabs', `its quay at ${x}, ${y}`); near(up, (x === 8 ? 99.9 : 100) - 0.01 * y, x === 8 ? 0.25 : 0.45, `its height at ${x}, ${y}`); }
  }
  const long = W.quays.reduce((sum, run) => sum + run.length, 0);
  assert.ok(long > 150, `${long} points of it`);
  assert.equal(geul(CLASS.town).W.quays.length, 0, 'among gardens it has a bank');
  // With a quay on its other bank alone the land on ours stays as it is, up to the water.
  const far = world({ z: x => (x > 10 && x < 20 ? 98 : 100), land: (x, y) => (x > 10 && x < 20 && y > 100 && y < 500 ? 8 : x > 15 ? CLASS.paved : 1), style: 'nl', country: 'NL' });
  const its = far.W.quays.flat().filter(p => p.y > 130 && p.y < 470);
  assert.ok(its.length > 60 && its.every(p => p.x > 15), 'a quay there, and none here');
  for (let y = 130; y < 470; y += 10) assert.ok(top(far.s, 6, y)[0] > 99.5, `our bank at ${y} m lies at ${top(far.s, 6, y)[0].toFixed(2)}`);
  const wet = (x, y) => x > 60 || (x > 35 && y > 285 && y < 295), houses = Array.from({ length: 12 }, (_, i) => [28, 40 + i * 45, 14, 10, 0, 7, '', 'house', {}]);
  const lake = world({ z: (x, y) => (wet(x, y) ? 97 : 100), land: (x, y) => (wet(x, y) ? 8 : CLASS.town), houses, style: 'nl', country: 'NL' }).W.quays;
  assert.equal(lake.length, 1, 'one quay along the lake');
  assert.ok(lake[0].every(p => Math.abs(p.x - 60) < 4), 'straight on past the mouth of its inlet');
});

// Amsterdam: at the end of a pavement the ground under it came up through the edge of the asphalt, a slab here and there.
test('under a pavement the ground beside the kerb lies lower than the road', () => {
  const { W } = world({ z: () => 100, k: 'residential', land: CLASS.paved, style: 'nl', country: 'NL', bend: () => -1 }), { small, near: g } = W, e = g.cell / 4, x0 = g.x0 + g.cell / 2;
  let n = 0;
  for (const p of W.road.filter(p => p.d > 60 && p.d < 540)) for (let I = Math.floor((p.x - 6 - x0) / e); I * e + x0 < p.x + 6; I++) {
    const v = small.id(I, Math.round((g.y1 - g.cell / 2 - p.y) / e)), o = I * e + x0 - p.x, m = Math.abs(o) - p.q.w / 2;
    if (v < 0 || m < 0 || m > 2) continue;
    assert.ok(small.drawn[v] < W.surface(p, Math.sign(o) * p.q.w / 2) - 0.05, `${(small.drawn[v] - p.z).toFixed(2)} m, ${m.toFixed(1)} m from the kerb at ${p.d} m`);
    n++;
  }
  assert.ok(n > 100, `${n} points`);
});

// Its short bridges were dams, and the land under a houseboat an island of paving.
test('a road goes over a canal of ten metres on a bridge, and a speck of land in the water is none', () => {
  const canal = (x, y) => y > 295 && y < 308, speck = (x, y) => x > 60 && x < 70 && y > 295 && y < 305, wide = (x, y) => canal(x, y) || (x > 45 && y > 200 && y < 400);
  const { W, s } = world({ z: (x, y) => (wide(x, y) ? 98 : 100), runs: () => 100, land: (x, y) => (wide(x, y) && !speck(x, y) ? 8 : CLASS.town), style: 'nl', country: 'NL' });
  assert.ok(W.deck[Math.round(301 / 2.5)], 'on a deck');
  near(top(s, 8, 302)[0], 98, 0.1, 'the water beside it');
  near(top(s, 65, 300)[0], 98, 0.1, 'and where the speck was');
});

// De Panne, Bourg d'Oisans: a river that the map has as high as a low bridge went down to it in a hollow, or stood over its edge.
test('the river under a low bridge lies level round it, clear of its deck', () => {
  const wet = (x, y) => y > 200 && y < 260, { s } = world({ z: (x, y) => (wet(x, y) ? 99.6 : 100), runs: () => 100, land: (x, y) => (wet(x, y) ? 8 : 1), style: 'nl', country: 'NL' });
  const [low] = top(s, 7, 230);
  assert.ok(low < 98.8, `${low}: clear of the deck`);
  for (const x of [-30, -15, -7, 10, 20, 35]) for (const y of [215, 230, 245]) near(top(s, x, y)[0], low, 0.05, `the water at ${x}, ${y}`);
});

// Amsterdam, over the Amstel: the paving of the quay, higher than our bridge, lay as a bank across the street behind it.
test('a street that comes to our road just behind a quay lies as its own line has it, not as the quay', () => {
  const houses = Array.from({ length: 24 }, (_, i) => [-270 + (i % 12) * 45 + (i % 12 > 5 ? 30 : 0), i < 12 ? 235 : 250, 14, 10, 0, 7, '', 'house', {}]);
  const { W, s } = world({ z: (x, y) => (y < 200 ? 97 : 100 + Math.min(3, Math.abs(x) / 8)), runs: () => 100, land: (x, y) => (y < 200 && y > 60 ? 8 : CLASS.town), houses, style: 'nl', country: 'NL',
    roads: [['residential', null, [[0, 0], [0, 600]]], ['residential', null, [[0, 206], [100, 206], [250, 206]]]] });
  assert.equal(W.quays.length, 4, 'on both shores, and both sides of our bridge');
  for (let x = 2.5; x < 7; x += 0.25) assert.ok(top(s, x, 206)[0] < 100.05, `${(top(s, x, 206)[0] - 100).toFixed(2)} m up at ${x} m`);
});

// The Prato and McLaren Vale: a trench of bare ground, as wide as a hand, lay between the two.
test('between our road and a cycle path close beside it lies a verge, level with both', () => {
  for (const [x, to] of [[5, 3.4], [5.4, 3.8], [5.9, 4.3]]) {
    const { s } = world({ z: () => 100, land: CLASS.forest, roads: [['cycleway', 'paved', [[x, 0], [x, 600]]]] });
    for (let y = 300; y < 303; y += 0.5) for (let o = 3.25; o < to; o += 0.1) {
      const [z, of] = top(s, o, y);
      assert.ok(z > 99.84 && of !== 'forest', `${of}, ${(100 - z).toFixed(2)} m down, ${o.toFixed(2)} m off with one at ${x} m`);
    }
  }
});

// In level land the ground beside ours is as high as it for 8 m: a path went down at once, and up again onto that.
test('a path that leaves ours goes down from the land beside it, without a hump', () => {
  const { s } = world({ z: x => 100 - 5 * Math.min(1, Math.abs(x) / 25), land: 4, style: 'nl', country: 'NL', roads: [['footway', null, [[0, 300], [70, 300]]]] });
  for (let x = 5; x < 40; x += 1) assert.ok(top(s, x + 1, 300)[0] < top(s, x, 300)[0] + 0.12, `${x} m from ours it goes up ${top(s, x + 1, 300)[0] - top(s, x, 300)[0]} m`);
});

// The Alpe d'Huez: a path from our road to the bridge over it stood as a needle of paving against the wall between them.
test('a path that would go straight up a wall from our road is left out there', () => {
  const by = high => world({ z: () => high, runs: () => 200, land: 1, roads: [['track', null, [[-8, 300], [8, 300]], 1], ['residential', 'paved', [[8, 300], [80, 300]]], ['residential', 'paved', [[-80, 300], [-8, 300]]],
    ['footway', 'paved', [[1, 308], [8, 300]]]] }).s;
  for (const [high, of] of [[206, true], [212, false]]) for (const x of [4.5, 5.4]) {
    assert.equal(top(by(high), x, 308 - ((x - 1) * 8) / 7)[1] === 'asphalt', of, `land at ${high} m, ${x} m from ours`);
  }
});

// Up the Mur de Huy, at the corner of a side street: the ground lay a hand under the sample of our road that is nearest, up the hill from it, so
// that grass came through the asphalt.
test('up a steep street of a town the ground stays under our road', () => {
  const up = y => 100 + 0.2 * y, mid = y => 0.2 * y; // aslant to the cells of the ground
  const houses = Array.from({ length: 48 }, (_, i) => { const y = 5 + Math.floor(i / 2) * 25; return [mid(y) + (i % 2 ? 14 : -14), y, 14, 10, Math.PI / 2, 8, '', 'house', {}]; });
  const roads = [120, 163, 206, 249, 292, 335, 378, 421].map(y => ['residential', null, [[mid(y), y], [mid(y) + 60, y - 12]]]);
  const { s } = world({ z: (x, y) => up(y) + 0.4, runs: (x, y) => up(y), bend: mid, k: 'residential', land: CLASS.town, houses, roads });
  const found = [];
  for (let y = 100; y < 450; y += 0.5) for (let x = -2; x <= 2; x += 0.5) { const [z, of] = top(s, mid(y) + x, y); if (of !== 'asphalt') found.push(`${of} ${(z - up(y)).toFixed(2)} m up at ${x}, ${y}`); }
  assert.deepEqual(found.slice(0, 5), []);
});

// Up a bank steeper than one walks a path went level from ours for 5 m, and then up all of it at once; and as wide as it is, between two points of
// the ground, it leaned as that does.
test('a path up a bank beside ours goes up evenly from its edge, level from side to side, with the bank open for it', () => {
  const line = [[0, 300], [12, 308], [40, 320]], { s } = world({ z: x => 200 + 1.6 * Math.min(1, Math.max(0, (x - 4) / 5)) + 0.25 * Math.max(0, x), roads: [['path', null, line]] });
  let last = top(s, 3.6, 302.4)[0];
  for (let x = 4.6; x < 38; x += 1) {
    const y = x < 12 ? 300 + (x * 8) / 12 : 308 + ((x - 12) * 12) / 28, l = Math.hypot(12, 8), side = 0.35, [z, of] = top(s, x, y);
    assert.equal(of, 'dirt', `${x} m from ours`);
    if (x > 6) near(top(s, x - (side * 8) / l, y + (side * 12) / l)[0], top(s, x + (side * 8) / l, y - (side * 12) / l)[0], 0.12, `from side to side ${x} m from ours`);
    assert.ok(Math.abs(z - last) < 0.7, `${x} m from ours it goes up ${(z - last).toFixed(2)} m in 1.2 m`);
    last = z;
  }
});

// It began with a square cut, a whole road wide, where the map has it no longer as near ours as to be the same.
test('a carriageway that comes to lie beside ours goes on beside it, and does not stop in a square end', () => {
  const { s } = world({ z: () => 100, land: 4, roads: [['secondary', null, [[-20, 40], [-7, 240], [-5, 340], [-4, 560]]]] }), wide = y => { let m = 0; while (top(s, -3 - m, y)[1] === 'asphalt') m += 0.25; return m; };
  let last = wide(150);
  for (let y = 152; y < 420; y += 2) { const m = wide(y); assert.ok(last - m < 1.1, `at ${y} m it is ${last - m} m less wide at once`); last = m; }
});

test('a road that stops in the land grows over there: it narrows, and its lines end before', () => {
  const { s } = world({ z: () => 100, land: 4, roads: [['tertiary', null, [[0, 300], [60, 300]]]] }), wide = x => { let m = 0; for (let y = -4; y <= 4; y += 0.2) m += 0.2 * (top(s, x, 300 + y)[1] === 'asphalt'); return m; };
  assert.ok(wide(40) > 5, `${wide(40)} m wide`);
  assert.ok(wide(52) < wide(40) && wide(57) < 0.7 * wide(40) && wide(59.5) < 0.5 * wide(40), `${[52, 57, 59.5].map(wide)} m wide at its end`);
  assert.ok(Math.max(...corners(s, 'mark').filter(([x]) => x > 5).map(([x]) => x)) < 50, 'its lines');
});

test('steps up a bank are steps, each as high as one takes', () => {
  const { s } = world({ z: x => 100 + 0.5 * Math.max(0, x - 4), roads: [['steps', null, [[0, 300], [20, 300]]]] }), up = Array.from({ length: 80 }, (_, i) => top(s, 7 + i * 0.05, 300)[0]);
  const rises = up.map((z, i) => z - (up[i - 1] ?? z)).filter(v => v > 0.01);
  assert.ok(rises.length > 8 && rises.length < 16 && rises.every(v => v > 0.12 && v < 0.24), `${rises.map(v => v.toFixed(2))}`);
});

// The bank of a road along a slope goes down beyond the path that runs along it: it went down from the road's edge, with the path on it.
test('a path along our road is level with it, also where the land falls away beyond', () => {
  const { s } = world({ z: x => 200 - 0.6 * Math.max(0, x - 6), roads: [['path', null, [[5, 60], [5, 540]]]] });
  for (let y = 80; y < 520; y += 5) near(top(s, 5, y)[0], 200, 0.3, `the path at ${y} m`);
  assert.ok(top(s, 14, 300)[0] < 197, 'the slope beyond it');
});

// A cycle path that ours rides for a while and that turns off to a bridge close by (Nijmegen, 2,965 m): the few metres between were taken for
// ours too, and the bridge began in the grass.
test('a path that turns off ours to a bridge beside it goes up to that', () => {
  const { s } = world({ z: x => (x > 10 && x < 40 ? 96 : 100), k: 'cycleway', land: x => (x > 10 && x < 40 ? 8 : 4), style: 'nl', country: 'NL',
    roads: [['cycleway', null, [[0, 100], [0, 300], [7, 303]]], ['cycleway', null, [[7, 303], [44, 319]], 1], ['cycleway', null, [[44, 319], [80, 334]]]] });
  for (let x = 1; x <= 60; x += 1) assert.equal(top(s, x, 300 + (x * 3) / 7)[1], 'asphalt', `${x} m from ours`);
});

// The waves of the sea are too big for a ditch: between its banks it sees less of the sky, and by that the ground's shader (`waves`) lays it
// still; a lake lies a little less open than the sea, and has the smaller waves in a storm.
test('a ditch sees less of the sky than a lake, and a lake less than the sea', () => {
  const seen = wide => {
    const { s } = world({ z: x => (x > 200 ? 0 : 7), land: x => (x > 200 ? wide : 1), streams: [['ditch', [[60, 100], [60, 400]]]] }), sky = { ditch: new Set(), wide: new Set() };
    for (let v = 0; v < s.pos.length / 3; v++) if (s.mat[v * 4 + 3] === 3 && s.mat[v * 4] === WATER_MAT) sky[s.pos[v * 3] < 100 ? 'ditch' : 'wide'].add(s.col[v * 4 + 3]);
    return sky;
  };
  const lake = seen(WATER), sea = seen(SEA);
  assert.deepEqual([...sea.wide], [255]);
  assert.ok(lake.wide.size === 1 && [...lake.wide][0] > 0.9 * 255 && [...lake.wide][0] < 0.97 * 255, `${[...lake.wide]}`);
  for (const { ditch } of [lake, sea]) assert.ok(ditch.size > 0 && Math.max(...ditch) < 0.85 * 255, `${[...ditch]}`);
});

// How many m what stands within r m of (x, y) reaches over ground at z0; the build draws heights EX times as big.
const reach = (s, x, y, r, z0) => {
  let top = -Infinity;
  for (let i = 0; i < s.pos.length; i += 3) if (Math.hypot(s.pos[i] - x, s.pos[i + 1] - y) < r) top = Math.max(top, (s.pos[i + 2] - z0) * EX);
  return top;
};

// What a road is known by is drawn once: what the map has there itself (a mast, a church's tower) makes room for it, and so do trees.
test('where a landmark stands the map\'s own tower is left out, elsewhere it stands', () => {
  // The Ventoux's tower 40 m beside the road: 77 m high, the map's 90.
  const from = [44.173763 - 300 / M, 5.277765 - 40 / (M * Math.cos((44.173763 * Math.PI) / 180))];
  const { s } = world({ z: () => 900, land: 1, style: 'provence', from, points: [['communication_tower', 40, 300, 90], ['communication_tower', 40, 500, 90]] });
  near(reach(s, 40, 300, 12, 900), 77, 1, 'the landmark');
  near(reach(s, 40, 500, 12, 900), 90, 1, 'the map\'s');
});

test('a place of worship close by a church of the map is its office, further off a church', () => {
  const high = d => {
    const { s } = world({ z: () => 50, land: 1, houses: [[60, 200, 30, 14, 0, 14, '', 'church', {}], [60, 200 + d, 24, 16, 0, 6.5, '', '', { use: 'church' }]] });
    return reach(s, 60, 200 + d, 20, 50);
  };
  assert.ok(high(45) < 14, `${high(45)} m`);
  assert.ok(high(90) > 18, `${high(90)} m`);
});

// A house of the map is a rectangle, its road a line with a width we guess: where the two lie through each other the house gives way.
test('no house stands in a street: its side is set back, and with a street right through it is left out; one at a path stays', () => {
  const at = x => [[x, 300, 20, 10, 0, 7, '', 'house', {}]], street = k => [[k, null, [[-3, 302], [-120, 302]]]];
  const { s } = world({ z: () => 50, land: 1, houses: at(-40), roads: street('residential') });
  for (let x = -49; x <= -31; x += 2) for (const y of [300, 302, 304]) near(top(s, x, y)[0], 50, 0.3, `the street at ${x}, ${y}`);
  const beside = world({ z: () => 50, land: 1, houses: [[-40, 296, 20, 10, 0, 7, '', 'house', {}]], roads: street('residential') }).s;
  assert.ok(reach(beside, -40, 293, 12, 50) > 5, 'one that stands in it with a side');
  for (let x = -49; x <= -31; x += 2) near(top(beside, x, 300.6)[0], 50, 0.3, 'whose side is set back');
  assert.ok(reach(world({ z: () => 50, land: 1, houses: at(-40), roads: street('footway') }).s, -40, 300, 12, 50) > 5, 'at a path');
  // One with an outline of its own is cut off there too, and so is one far off our road.
  const poly = [[-50, 291], [-30, 291], [-30, 301], [-40, 301], [-40, 299.6], [-50, 299.6]], far = [-170, 298, 20, 10, 0, 7, 'flat', 'house', {}];
  const own = world({ z: () => 50, land: 1, houses: [[-40, 296, 20, 10, 0, 7, 'flat', 'house', { poly }], far], roads: [['residential', null, [[-3, 302], [-260, 302]]]] }).s;
  for (const x of [-40, -170]) assert.ok(reach(own, x, 294, 12, 50) > 5, `one with a flat roof at ${x} m`);
  for (let x = -49; x <= -31; x += 2) near(top(own, x, 300.6)[0], 50, 0.3, `the street before it at ${x}`);
  for (let x = -179; x <= -161; x += 2) near(top(own, x, 300.6)[0], 50, 0.3, `the street before the far one at ${x}`);
  // One whose outline goes round the end of a street stands whole, though its rectangle has the street in it.
  const round = [[-65, 280], [-25, 280], [-25, 290], [-55, 290], [-55, 320], [-65, 320]];
  const bent = world({ z: () => 50, land: 1, houses: [[-45, 300, 40, 40, 0, 9, 'flat', '', { poly: round }]], roads: [['residential', null, [[-3, 305], [-48, 305]]]] }).s;
  for (const [x, y] of [[-60, 285], [-60, 315], [-30, 285]]) assert.ok(top(bent, x, y)[0] > 55, `its roof at ${x}, ${y}`);
  near(top(bent, -40, 305)[0], 50, 0.3, 'the street it goes round');
});

// Sun Moon Lake. The map's line of our own road was a road under our bridge, that cut a level bed 20 m wide into the slope above; and the land
// went down to a lake below us from beyond our road on.
test('beside our bridge along a slope, and above our road over a lake, the land lies as the height map has it', () => {
  const valley = (x, y) => (y > 230 && y < 370 ? 200 : 209.5) - 1.4 * x;
  const { s } = world({ z: valley, runs: () => 210, land: (x, y) => (Math.abs(y - 300) < 12 && x > -8 ? 8 : 1), roads: [['secondary', null, [[0.5, 40], [0.5, 560]]]] });
  for (let y = 240; y <= 360; y += 10) for (const x of [-20, -16, -12]) near(top(s, x, y)[0], valley(x, y), 5, `the slope over the bridge at ${x}, ${y}`);
  const shore = world({ z: x => Math.max(140, 200 - 0.6 * x), land: x => (x > 14 ? 8 : 1) }).s;
  for (let y = 100; y <= 500; y += 10) for (const x of [-20, -16, -12]) near(top(shore, x, y)[0], 200 - 0.6 * x, 3, `the slope over the lake at ${x}, ${y}`);
});

// The other carriageway of our road, half a metre from it: the ground beside ours was taken to have all of it, and its far half lay up the slope (Jebel Hafeet).
test('a carriageway right beside ours lies level from side to side on a slope', () => {
  const { s } = world({ z: (x, y) => 200 + 0.03 * y - 0.5 * x, runs: (x, y) => 200 + 0.03 * y, land: 1, roads: [['secondary', null, [[-6.2, 40], [-6.2, 560]]]] });
  for (let y = 80; y <= 520; y += 4) for (const x of [-8.6, -6.2, -4]) near(top(s, x, y)[0], 200 + 0.03 * y, 0.35, `it at ${x}, ${y}`);
});

// A church and a row of homes are drawn as a rectangle, whatever their outline: that has to be clear of our road. So does a hall down the slope, whose
// roof lies lower than we ride.
test('no house stands on our road by its rectangle, nor from down the slope', () => {
  const poly = [[7, 280], [34, 280], [34, 320], [20, 320], [20, 290], [7, 290]];
  for (const [what, z, its, roads = []] of [
    ['a church', () => 200, [14, 300, 40, 40, 0, 12, '', 'church', { poly }]],
    ['the choir of a church', () => 200, [-35, 300, 44, 40, 0, 12, '', 'church', {}]],
    ['a row of homes', () => 200, [16, 300, 40, 12, 0, 7, '', 'house', { poly }]],
    ['a block that is as narrow as a row once it is set back from a street', () => 200, [10, 300, 40, 17, Math.PI / 2, 8, '', 'residential', { poly: [[5, 280], [18.5, 280], [18.5, 320], [5, 320], [5, 310], [6, 310]] }],
      [['residential', null, [[18.7, 250], [18.7, 350]]]]],
    ['a hall', x => 200 - 0.3 * Math.max(0, x - 4), [30, 300, 72, 40, 0, 4.5, 'flat', '', {}]],
  ]) {
    const { s } = world({ z, land: 1, style: 'med', country: 'IT', houses: [its], roads });
    for (let y = 278; y <= 322; y += 2) for (const x of [-2.6, 0, 2.6]) near(top(s, x, y)[0], 200, 0.4, `${what}: our road at ${x}, ${y}`);
  }
});

test('another road lies on the land with a thickness, level from side to side, and nothing over it', () => {
  // A street that leaves ours to the right, on a slope of 12 % down to the north, and a path beside ours.
  const has = { z: (x, y) => 200 - 0.12 * y + Math.sin(x / 9) * 0.8, roads: [['residential', null, [[0, 300], [60, 300], [120, 300]]], ['cycleway', null, [[-9, 40], [-9, 560]]]] };
  const { s } = world(has);
  for (let x = 6; x <= 100; x += 2) for (const off of [-2, 0, 2]) assert.equal(top(s, x, 300 + off)[1], 'asphalt', `the street at ${x}, ${off}`);
  for (let y = 60; y <= 540; y += 5) assert.equal(top(s, -9, y)[1], 'asphalt', `the path at ${y}`);
  for (let x = 14; x <= 18; x += 1) near(top(s, x, 298)[0], top(s, x, 302)[0], 0.12, `level at ${x} m`);
  // Its mouth: no kerb nor face of ours across it.
  for (const off of [-1.5, 0, 1.5]) near(top(s, 3.4, 300 + off)[0], top(s, 3, 300 + off)[0], 0.05, 'even from ours to it');
});

test('no slit shows where a street leaves ours in a bend, nor between two paths that all but touch', () => {
  const bend = y => 9 * Math.sin(y / 22), pts = Array.from({ length: 61 }, (_, i) => [bend(i * 10), i * 10]);
  const ways = pts.filter((_, i) => [8, 11, 14, 17].includes(i)).map(p => ['residential', null, [p, [p[0] + 40, p[1] + 6]]]);
  const { s, route } = world({ z: () => 100, land: 4, bend, roads: ways }), place = S.placer(route, s.lat0, s.lon0);
  let n = 0, wide = 0; // cm
  for (let d = 70; d < 200; d += 1.1) {
    const at = off => { const p = place.on(d, off); return top(s, p.x, p.y)[1]; };
    if (at(3.6) !== 'asphalt' || at(2.7) !== 'asphalt') continue; // no street there
    n++;
    for (let off = 3.05, open = 0; off < 3.35; off += 0.01) { open = at(off) === 'asphalt' ? 0 : open + 1; wide = Math.max(wide, open); }
  }
  assert.ok(n > 15 && wide < 3, `${n} places in a mouth, a slit of ${wide} cm`);
  // Two paths side by side, 3 cm between them.
  const two = world({ z: () => 100, land: 4, roads: [[20, 60], [21.63, 60]].map(([x, y]) => ['footway', null, [[x, y], [x, 540]]]) }).s;
  for (let y = 100; y < 500; y += 97) for (let x = 20.7; x < 20.95; x += 0.01) assert.notEqual(top(two, x, y)[1], 'between two', `at ${x.toFixed(2)}, ${y}`);
});

// Before, they lay on the land as it is: 40 % over sideways here, and with a hump where the land rises beside ours.
test('along a slope the map\'s other roads lie level from side to side, without a hump from ours on, and the land is its own again beside them', () => {
  const lines = [[[0, 300], [30, 335], [30, 420], [0, 455]], [[60, 100], [60, 500]]], { s } = world({ z: x => 200 + 0.4 * x, roads: lines.map(pts => ['residential', null, pts]) });
  for (let y = 120; y <= 480; y += 15) near(top(s, 61.8, y)[0], top(s, 58.2, y)[0], 0.3, `level at ${y}, 60 m from ours`);
  for (let y = 345; y <= 410; y += 5) near(top(s, 31.8, y)[0], top(s, 28.2, y)[0], 0.3, `level at ${y}, 30 m from ours`);
  const up = Array.from({ length: 21 }, (_, i) => top(s, (30 * (i + 2)) / 23, 300 + (35 * (i + 2)) / 23)[0]);
  for (let i = 4; i < 17; i++) near(up[i], (up[i - 4] + up[i + 4]) / 2, 0.8, `even ${2 * i} m up from ours`);
  for (const [x, z] of [[85, 234], [140, 256]]) near(top(s, x, 300)[0], z, 0.2, `the land ${x} m from ours`);
});

test('two streets close by up a slope, as the legs of a hairpin, each lie level at their own height', () => {
  const { s } = world({ z: x => 200 + 0.4 * x, roads: [60, 74].map(x => ['residential', null, [[x, 100], [x, 500]]]) });
  for (let y = 120; y <= 480; y += 9) for (const x of [60, 74]) near(top(s, x + 1.8, y)[0], top(s, x - 1.8, y)[0], 0.25, `level at ${x}, ${y}`);
  near(top(s, 74, 300)[0] - top(s, 60, 300)[0], 5.6, 1, 'the one over the other');
});

// Our sides are drawn every 2.5 m: a path that came out between two of them was in neither, and the rock went on over it.
test('the rock beside our road is open for a path, also where that comes out between two of its samples', () => {
  const at = [300, 300.6, 301.2, 301.8, 302.4], roads = at.map((y, i) => ['path', null, [[0, y - 200 + i * 90], [40, y - 200 + i * 90]]]), { s } = world({ z: x => 200 + 0.4 * Math.max(0, x), roads });
  at.forEach((_, i) => {
    const y = at[i] - 200 + i * 90;
    for (let x = 3.6; x < 12; x += 0.4) assert.equal(top(s, x, y)[1], 'dirt', `the path at ${y} m, ${x} m from the middle of ours`);
  });
});

// The ground's points beside the street were as high as the path: the street's edge went up to them, with its line.
test('a street stays level beside a path that ends just over it, which stands there on a wall', () => {
  const { s } = world({ z: x => (x > 19 ? 106 : 100), roads: [['residential', null, [[16.2, 100], [16.2, 500]]], ['footway', null, [[45, 331], [20, 314]]]] });
  for (let y = 300; y < 330; y += 0.5) near(top(s, 18.5, y)[0], top(s, 13.9, y)[0], 0.1, `the street at ${y} m`);
  assert.ok(top(s, 22, 315.4)[0] > top(s, 18.5, 315.4)[0] + 2, `the path ${top(s, 22, 315.4)[0]}`);
});

test('a canal by a street does not pull it over', () => {
  const { s } = world({ z: x => (x > 65 && x < 85 ? 94 : 97), land: x => (x > 65 && x < 85 ? 8 : 4), style: 'nl', country: 'NL', roads: [['residential', null, [[60, 100], [60, 500]]]] });
  for (let y = 120; y <= 480; y += 15) for (const x of [58, 60, 62]) near(top(s, x, y)[0], 97, 0.25, `the street at ${y}`);
  near(top(s, 75, 305)[0], 94, 0.1, 'the canal');
});

test('a street up the slope beside ours is whole at low detail too, whose ground has only large cells', () => {
  const { s } = world({ z: (x, y) => 200 + Math.max(0, x) * 0.25 + 1.5 * Math.sin(y / 14) * Math.min(1, Math.abs(x) / 12), detail: 0,
    roads: [['residential', null, [[0, 300], [30, 312], [90, 340]]]] });
  for (let x = 6; x <= 88; x += 1) assert.equal(top(s, x, x < 30 ? 300 + x * 0.4 : 312 + ((x - 30) * 28) / 60)[1], 'asphalt', `${x} m from ours`);
});

test('beside a straight road down a slope the land goes down as evenly as the road, in a flat land too', () => {
  const { s } = world({ z: (x, y) => 100 - 0.07 * y, land: 4, style: 'nl', country: 'NL' });
  for (let y = 60; y < 540; y += 3) for (const x of [-11, -8, -5, 5, 8, 11]) near(top(s, x, y)[0], 100 - 0.07 * y, 0.25, `${x} m aside at ${y} m`);
});

test('where ours begins and ends the map\'s road goes on without a gap or a step, though the land there is higher than ours', () => {
  const up = y => 4 * Math.min(1, Math.max(0, (y - 560) / 40, (40 - y) / 40));
  const { s } = world({ z: (x, y) => 100 + up(y), runs: () => 100, land: 4, roads: [['secondary', null, [[0, -120], [0, 0], [0, 600], [0, 760]]]] });
  for (const [a, b] of [[-100, 6], [594, 740]]) for (let y = a; y < b; y += 1) {
    assert.equal(top(s, 0.4, y)[1], 'asphalt', `at ${y} m`);
    near(top(s, 0.4, y)[0], top(s, 0.4, y + 1)[0], 0.3, `no step at ${y} m`);
  }
});

test('a bridge of the map\'s beside ours lies on the land where that comes up to it, and is a deck where it does not', () => {
  // The land falls 8 m away beside ours for 60 m.
  const gap = (x, y) => (x > 14 && y > 270 && y < 330 ? 8 : 0);
  const { s } = world({ z: (x, y) => 100 - gap(x, y), land: 4, style: 'nl', country: 'NL', roads: [['tertiary', null, [[26, 100], [26, 500]], 1]] });
  for (let y = 110; y < 490; y += 4) for (const x of [24, 26, 28]) assert.equal(top(s, x, y)[1], 'asphalt', `${x} m aside at ${y} m`);
  assert.ok(over(s, 26, 300).at(-1)[0] < top(s, 26, 300)[0] - 4, 'clear of the land under it');
});

// Ours over a river 100 m wide in a valley 8 m deep, on a bridge of the map's, and a main road beside it, whose bridge the map begins
// and ends 10 m further on (or `bridges`); more: roads and such.
const river = ({ roads = [], bridges, land = 4, ...more } = {}) => world({
  z: (x, y) => 100 - 8 * Math.min(1, Math.max(0, (y - 235) / 15, 0) * Math.max(0, (365 - y) / 15)), runs: () => 100, style: 'nl', country: 'NL',
  land: (x, y) => (y > 255 && y < 345 ? WATER : land), pts: more.pts, roads: [
    ['cycleway', null, more.line || [[0, 240], [0, 360]], 1],
    ...bridges || [['primary', null, [[10, 0], [10, 250]]], ['primary', null, [[10, 250], [10, 350]], 1], ['primary', null, [[10, 350], [10, 600]]]], ...roads], ...more });

test('at the end of our bridge the ground beside the road comes up to the deck, also where water lies there', () => {
  // The harbour lies on beside the road past the end of the bridge.
  const wet = (x, y) => y > 250 && (y < 350 || x > 4), { s, W } = world({ z: (x, y) => (wet(x, y) ? 95 : 100), runs: () => 100, style: 'nl', country: 'NL', k: 'unclassified',
    land: (x, y) => (wet(x, y) ? WATER : 4), roads: [['unclassified', null, [[0, 240], [0, 360]], 1]] }), end = W.road.findIndex((p, n) => n && W.deck[n - 1] && !W.deck[n]);
  const p = W.road[end], hw = p.q.w / 2;
  for (let y = p.y - 0.5; y < p.y; y += 0.1) assert.ok(top(s, hw + 0.7, y)[0] > 99.2, `${top(s, hw + 0.7, y)} beside the road at ${y.toFixed(1)}, the bridge's end at ${p.y}`);
});

test('along a steep slope the land beside the end of our bridge goes down from the road without a spike', () => {
  const { s } = world({ z: (x, y) => 1000 - 1.1 * Math.max(-20, x) - (y > 250 && y < 350 ? 25 : 0), runs: () => 1000, roads: [['secondary', null, [[0, 240], [0, 360]], 1]] });
  for (let y = 362; y <= 390; y += 1) for (let x = 5, low = Infinity; x < 24; x += 0.5) {
    const [z] = top(s, x, y);
    assert.ok(z < low + 0.7, `${(z - low).toFixed(1)} m up again at ${x}, ${y}`);
    low = Math.min(low, z);
  }
});

test('the roads beside ours come onto a bridge without a gap or a step, also where the map begins their bridge elsewhere', () => {
  const { s } = river();
  for (let y = 150; y < 450; y += 1) {
    for (const x of [7, 10, 13]) {
      assert.equal(top(s, x, y)[1], 'asphalt', `the main road at ${x}, ${y}`);
      near(top(s, x, y)[0], 100, 0.4, `level with ours at ${x}, ${y}`);
      near(top(s, x, y)[0], top(s, x, y + 1)[0], 0.15, `no step at ${x}, ${y}`);
    }
    // Between the two there is land or deck up to there, and no hole.
    for (const x of [2.5, 4, 5.5]) assert.ok(top(s, x, y)[0] > 99.4, `${top(s, x, y)} between them at ${x}, ${y}`);
  }
  // The bridge is one from end to end of the map's, over the bank too, clear of the land; and a wall closes it at its end.
  assert.ok(over(s, 0, 252).every(([z]) => z > 98.7 || z < 97), 'clear of the bank');
  assert.ok(over(s, 5, 242, ['road']).some(([z]) => z < 99.5 && z > 99), 'the wall under its end');
  assert.ok(over(s, 5, 300).some(([z]) => Math.abs(z - 98.9) < 0.05), 'closed from below');
});

// The map has stairs from the edge of a bridge down to the bank, and the few metres of path to them on the deck: no scrap of paving lies there.
test('no scrap of a path to its stairs lies on our bridge', () => {
  const scrap = [['footway', null, [[0, 300], [5, 300]], 1], ['steps', null, [[5, 300], [5, 312]], 1]], slabs = roads => { const { s } = river({ roads }); let n = 0;
    for (let x = 1.6; x < 6; x += 0.4) for (let y = 296; y < 314; y += 0.7) n += top(s, x, y)[1] === 'slabs';
    return n; };
  assert.equal(slabs(scrap), 0);
});

test('a road that meets ours at the end of a bridge has its corners there, and no railing across it', () => {
  const { s } = river({ line: [[0, 238], [0, 362]], bridges: [['tertiary', null, [[-60, 232], [0, 232], [60, 232]]]] });
  for (const e of [-1, 1]) assert.equal(top(s, e * 4, 228)[1], 'asphalt', 'the corner is round');
  near(top(s, 0, 232)[0], 100, 0.02, 'ours lies on top');
  const { round, box } = s.fits;
  for (const f of [round, box]) for (let i = 0, v = new DataView(f.buffer, f.byteOffset); i < f.length / 32; i++) {
    const [x, y] = [v.getFloat32(i * 32, true), v.getFloat32(i * 32 + 4, true)];
    assert.ok(Math.abs(y - 232) > 2.9 || Math.abs(x) > 8, `something stands on it at ${x}, ${y}`);
  }
});

// Drenthe: where we turn left at a junction and onto a bridge at once, the paving of that lay down on the land under the deck at the edge of it, and
// left a hole as wide as half the road.
test('no hole opens in the asphalt between a junction and the bridge right behind it', () => {
  const [sa, ca] = [Math.sin(0.17), Math.cos(0.17)], go = d => [d * sa, d * ca], pts = [...Array.from({ length: 21 }, (_, i) => [i * 5 - 100, 0]), ...Array.from({ length: 40 }, (_, i) => go(5 * (i + 1)))];
  const wet = (x, y) => { const d = x * sa + y * ca; return d > 6 && d < 20 && Math.abs(x) < 60; }, path = (...line) => ['cycleway', 'asphalt', line];
  const { W, s } = world({ z: (x, y) => (wet(x, y) ? 97.5 : 100), runs: () => 100, land: (x, y) => (wet(x, y) ? 8 : 1), k: 'cycleway', style: 'nl', country: 'NL', pts,
    roads: [path([-100, 0], [0, 0]), path([0, 0], [100, 0]), path([0, 0], go(6)), [...path(go(6), go(20)), 1], path(go(20), go(200))] });
  const from = W.deck.indexOf(1);
  assert.ok(W.bare[from - 1] && !W.bare[from], 'paved with the junction up to the bridge');
  for (const p of W.road.slice(from - 4, from + 3)) for (let t = 0; t < 2.5; t += 0.25) for (let o = -1.4; o <= 1.4; o += 0.2) {
    const [z, of] = top(s, p.x + p.sa * t + p.ca * o, p.y + p.ca * t - p.sa * o);
    assert.ok(z > p.z - 0.08, `${of} at ${z.toFixed(2)} m, ${o.toFixed(1)} m from the middle at ${(p.d + t).toFixed(1)} m`);
  }
  // Nor a slit along it on the outside of the bend: what is paved with the junction reaches to our edge between two samples too.
  const paved = W.low.map(l => l.shape), bend = W.stops.filter(({ n }) => n > from - 5 && n < from && W.bare[n]);
  assert.ok(bend.length > 6, `${bend.length} stops in it`);
  for (const { p } of bend) for (const e of [-1, 1]) {
    assert.ok(covers(paved, ...W.across(p, e * (p.q.w / 2 - 0.05))), `to our edge at ${p.d.toFixed(1)} m`);
  }
});

// The ground of a path that crosses ours where our bridge has begun was higher than the deck.
test('no ground lies on our deck where a path crosses it at its end', () => {
  const { s } = river({ line: [[0, 238], [0, 362]], z: (x, y) => (y > 250 && y < 350 ? 94 : 100 + 0.03 * x), roads: [['footway', null, [[-60, 243], [60, 243]]]] });
  for (let x = -3; x <= 3; x += 0.25) for (const y of [242, 243, 244]) assert.equal(top(s, x, y)[1], 'asphalt', `${x} m from its middle, ${y}`);
});

test('a street along the foot of a bridge, just past its wall, goes level under it', () => {
  // Ours comes to it on a bank 2.8 m high over a valley floor.
  const floor = (x, y) => 100 - 2.8 * Math.min(1, Math.max(0, (y - 150) / 30)) * Math.min(1, Math.max(0, (450 - y) / 30));
  const { s } = river({ z: floor, line: [[0, 238], [0, 362]], roads: [['service', null, [[-60, 243], [60, 243]]]] });
  for (let x = -18; x <= 18; x++) near(over(s, x, 243).findLast(([, of]) => of === 'asphalt')?.[0] ?? NaN, 97.2, 0.25, `${x} m aside`);
});

test('the edge of a deck follows the roads on it, and no rail or kerb crosses them, where ours goes round the leg of a tower', () => {
  // Ours swings 6 m out over 30 m, the main road goes straight on.
  const aside = y => -6 * Math.max(0, Math.cos(((y - 300) / 30) * Math.PI) + 1) / 2 * (Math.abs(y - 300) < 30 ? 1 : 0), line = Array.from({ length: 61 }, (_, i) => [aside(i * 10), i * 10]);
  const { s } = river({ pts: line, line: line.slice(24, 37) });
  const { round, box } = s.fits;
  for (const f of [round, box]) {
    const v = new DataView(f.buffer, f.byteOffset), n = f.length / 32;
    for (let i = 0; i < n; i++) {
      const [x, y, z] = [0, 4, 8].map(o => v.getFloat32(i * 32 + o, true));
      assert.ok(!(x > 6.5 && x < 13.4 && y > 240 && y < 360 && z < 103), `a rail or a post on the main road at ${x}, ${y}`);
    }
  }
  for (let y = 245; y < 355; y += 1) for (let x = 7; x <= 13; x += 1) near(top(s, x, y)[0], 100, 0.25, `the main road at ${x}, ${y}`);
  // Nor where the main road comes nearer to ours on the bridge: it is on the same deck from its end on.
  const wide = river({ bridges: [['primary', null, [[17, 0], [17, 238]]], ['primary', null, [[17, 238], [17, 245], [10, 275], [10, 362]], 1], ['primary', null, [[10, 362], [10, 600]]]] }).s;
  for (let y = 236; y < 275; y += 1) for (const o of [-2.5, 0, 2.5]) near(top(wide, 10 + 7 * Math.min(1, (275 - y) / 30) + o, y)[0], 100, 0.35, `the main road ${o} m off its middle at ${y} m`);
  const v = new DataView(wide.fits.round.buffer, wide.fits.round.byteOffset);
  for (let i = 0; i < wide.fits.round.length / 32; i++) {
    const [x, y, l] = [v.getFloat32(i * 32, true), v.getFloat32(i * 32 + 4, true), v.getUint16(i * 32 + 16, true) / 200];
    assert.ok(!(y > 230 && y < 370 && l > 6 && x < 16), `a rail of ${l} m from ${x}, ${y}, across the road`);
  }
  // And its rail stands along the far edge of the main road all the way.
  for (let y = 250; y < 350; y += 5) assert.ok(Array.from({ length: 15 }, (_, i) => 13.5 + i / 10).some(x => top(s, x, y)[0] > 100.1), `a kerb at ${y} m`);
});

test("a path on a little bridge under ours lies down there, not beside us in the air", () => {
  const { s } = river({ land: 4, roads: [['footway', 'paved', [[-40, 250], [-30, 252]]], ['footway', 'paved', [[-30, 252], [-3, 253]], 1]] });
  for (const x of [-28, -20, -12]) near(top(s, x, 252.5)[0], 92.5, 1.2, `${x} m aside`);
});

test("a bridge of the map's away from ours is a deck with a rail on columns, and comes onto the land without a step", () => {
  // A dell 6 m deep beside our road; the land rises a little higher than straight across before it falls.
  const dell = x => 100 - 0.8 * Math.min(1, Math.max(0, (x - 14) / 10)) - 5.2 * Math.min(1, Math.max(0, (x - 24) / 8)) * Math.min(1, Math.max(0, (76 - x) / 8));
  const { s } = world({ z: dell, land: 4, roads: [['footway', 'paved', [[8, 300], [14, 300]]], ['footway', 'paved', [[14, 300], [90, 300]], 1], ['footway', 'paved', [[90, 300], [120, 300]]]] });
  const way = Array.from({ length: 100 }, (_, i) => over(s, 12 + i, 300).find(([, of]) => of !== 'plain')[0]);
  way.slice(1).forEach((z, i) => near(z, way[i], 0.2, `no step ${13 + i} m aside`));
  assert.ok(over(s, 50, 300).at(-1)[0] < 94.6 && way[38] > 99, 'over the dell');
  assert.ok(over(s, 50, 300).some(([z, of]) => of === 'plain' && z < way[38] && z > way[38] - 0.2), 'on a deck of its own');
  assert.ok(over(s, 50, 300).some(([z]) => Math.abs(z - (way[38] - 0.38)) < 0.05), 'closed from below');
  let low = 0;
  for (const kind of ['road', 'close']) for (let r = s.runs[kind], i = 0; i < r.length; i += 3) for (let n = r[i + 1]; n < r[i + 1] + r[i + 2]; n++) {
    const [x, y, z] = s.pos.subarray(s.idx[n] * 3, s.idx[n] * 3 + 3);
    if (x > 34 && x < 66 && Math.abs(y - 300) < 2 && z < 94.3 && nameOf(s.mat[s.idx[n] * 4]) === 'plain') low++;
  }
  assert.ok(low > 0, 'columns under it');
});

test('the wires of a line hang clear of the land: on a rise between two poles of the map others stand', () => {
  const rise = (x, y) => 100 + 14 * Math.max(0, 1 - Math.hypot(x + 60, y - 300) / 90), high = [];
  const { s } = world({ z: rise, land: 4, lines: [['minor_line', [[-200, 300], [80, 300]]]] });
  for (const [x, y, z] of small(s)) if (Math.abs(x) > 6 && Math.abs(y - 300) < 1) high.push((z - rise(x, y)) * EX);
  assert.ok(high.length > 50 && Math.min(...high) > 5, `${high.length} corners of wires, ${Math.min(...high)} m over the land and more`);
});

// Up the Alpe d'Huez a cabin hung 1.4 m over our road, which lies on a rise between two masts of the map.
test('the cabins of a lift hang clear of the land and of our road', () => {
  const rise = (x, y) => 100 + 7 * Math.max(0, 1 - Math.hypot(x, y - 300) / 90), high = [];
  const { s } = world({ z: rise, land: 4, detail: 2, lines: [['gondola', [[-150, 300], [150, 300]]]] });
  for (const [x, y, z] of small(s)) if (Math.abs(y - 300) < 4 && z > rise(x, y) + 1.2) high.push((z - rise(x, y)) * EX);
  assert.ok(high.length > 50 && Math.min(...high) > 4.5, `${high.length} corners of cables and cabins, ${Math.min(...high)} m over the land and more`);
});

test('a bridge the map begins on our road lies as high as that there, and nothing of it over us', () => {
  // The road goes down and up again, so that straight on from end to end it would stand 2 m over us.
  const dip = (x, y) => 100 + 0.08 * Math.abs(y - 280), { s } = world({ z: dip, land: 4, roads: [['track', null, [[8, 244], [1, 262], [1, 290], [12, 304], [34, 310]], 1]] });
  for (let y = 246; y < 300; y += 1) for (const x of [-2, 0, 1, 2]) for (const [z] of over(s, x, y)) assert.ok(z < dip(x, y) + 0.15, `${z - dip(x, y)} m over us at ${x}, ${y}`);
});

// Rue Caulaincourt in Paris: its bridge is hardly over the height map, so ours lies on the land there; the map's line of our own road and its
// pavements were each a bridge, with railings, one of them in our road.
test('on a bridge of the map where our road lies on the land the pavements beside it do too, and no railing stands in it', () => {
  // It sags, as a street does and the line from end to end of a bridge does not.
  const on = [[0, 200], [0, 350]], beside = [[6.5, 200], [6.5, 350]], z = y => 101.5 + 1.8 * Math.min(1, ((y - 275) / 75) ** 2);
  const { s } = world({ z: () => 100, runs: (x, y) => z(y), land: 5, roads: [['secondary', null, on, 1], ['footway', null, beside, 1], ['footway', null, [[1, 420], [60, 424]], 1]] });
  for (let y = 190; y < 440; y += 1.3) for (let x = -2.6; x <= 2.6; x += 0.4) near(top(s, x, y)[0], z(y), 0.25, `our road at ${x}, ${y}`);
  for (let y = 215; y < 335; y += 1.3) for (let x = 3; x <= 8.5; x += 0.25) assert.ok(top(s, x, y)[0] < z(y) + 0.3, `${top(s, x, y)} beside it at ${x}, ${y}`);
});

test('a bridge of the map that lies on the land but for a hand gets no deck there, and no rails, nor one over a ditch', () => {
  const drawn = (high, to = 12) => {
    let n = 0;
    const pen = { band: () => n++, ribbon: () => n++, box: () => n++ }, P = Array.from({ length: 20 }, (_, i) => ({ x: 10, y: i * 2, z: 100 + (i > 8 && i < to ? high : 0), s: i * 2 }));
    drawOvers({ overs: new Map(), sides: [{ bridge: 1, pts: [], P, hw: 3.5, runs: [{ i: 0, j: 19 }] }], mine: () => true, near: { inside: () => true }, G: { at: () => 100 },
      byDeck: () => false, offRoad: () => () => true, offWays: () => () => true, penAt: () => pen, cut: pts => [pts], CONCRETE: [1, 1, 1] });
    return n;
  };
  assert.equal(drawn(0.3), 0);
  assert.ok(drawn(1.5) > 5);
  assert.equal(drawn(0.6, 10), 0);
});

test('along the fields of the low lands there is a ditch here and there, and none in the hills', () => {
  const deep = s => { let n = 0; for (let y = 20; y < 580; y += 5) for (const e of [-1, 1]) if (Math.min(...[5.5, 6, 6.5, 7].map(x => top(s, e * x, y)[0])) < 10 - 0.4) n++; return n; };
  assert.ok(REGIONS.nl.ditches > 0);
  const nl = deep(world({ z: () => 10, land: 1, style: 'nl', country: 'NL' }).s);
  assert.ok(nl > 10 && nl < 200, `${nl} places by a ditch`);
  assert.equal(deep(world({ z: () => 10, land: 1 }).s), 0);
});

test('a road of the map on a bridge over ours goes clear over it, on a deck the land comes up to; one that ends beside ours stays', () => {
  const lines = [['tertiary', null, [[-140, 300], [-8, 300]]], ['tertiary', null, [[-8, 300], [8, 300]], 1], ['tertiary', null, [[8, 300], [140, 300]]]];
  const { s } = world({ z: () => 100, land: 5, roads: lines });
  const at = x => over(s, x, 300).filter(([, of]) => of === 'asphalt')[0]?.[0];
  assert.ok(over(s, 0, 300).at(-1)[0] < 100.1 && at(0) > 105 && at(0) < 106, `over ours at ${at(0)} m`);
  // Its underside is clear, and it goes down to the land with no step: on its deck, then on the bank there.
  assert.ok(over(s, 0, 300).every(([z]) => z < 100.1 || z > 104.5), 'nothing between');
  for (let x = 4; x < 136; x += 2) near(at(x), at(x - 2), 0.32, `${x} m from ours`);
  near(at(130), 100, 0.3, 'the land');
  // A footpath's bridge begun beside ours is no bridge over it.
  const low = world({ z: () => 100, land: 5, roads: [['footway', null, [[2, 200], [14, 200]], 1]] });
  assert.ok(over(low.s, 0, 200)[0][0] < 100.1);
});

// The bank up to such a bridge and the roads by it are one: it was raised over them, so that a path beside it lay in a trench or went over it.
test('the bank up to a bridge comes down to a path that passes it, and a street that comes to it goes up as a road does', () => {
  const lines = [['tertiary', null, [[-140, 300], [-8, 300]]], ['tertiary', null, [[-8, 300], [8, 300]], 1], ['tertiary', null, [[8, 300], [30, 300], [140, 300]]],
    ['path', null, [[24, 200], [24, 284], [60, 284], [60, 200]]], ['service', null, [[30, 300], [30, 400]]]];
  const { s } = world({ z: () => 100, land: 5, roads: lines }), high = (x, y) => over(s, x, y).find(([, of]) => of !== 'grass')?.[0] ?? NaN;
  for (let x = 24; x <= 60; x += 2) near(high(x, 284), 100, 0.4, `the path at ${x} m`);
  assert.ok(high(30, 306) > 102, `the street begins at ${high(30, 306)} m`);
  for (let y = 306; y < 360; y += 2) near(high(30, y), high(30, y + 2), 0.75, `the street, ${y - 300} m from it`);
});

test('on level land ours dips under a main road, which stays level; no hill is built for it, and a street climbs over ours as before', () => {
  const lines = (k, x = 30) => [[k, null, [[-250, 300], [-x, 300]]], [k, null, [[-x, 300], [x, 300]], 1], [k, null, [[x, 300], [250, 300]]]];
  const flat = { z: () => 100, land: 4, style: 'nl', country: 'NL' }, main = world({ ...flat, roads: lines('primary') }), lower = goUnder(main.world, main.route);
  near(Math.max(...lower), 5.3, 0.4, 'a street with lorries goes 4.6 m under its deck');
  near(lower.indexOf(Math.max(...lower)), 30, 1, 'where they cross');
  for (let i = 1; i < lower.length; i++) near(lower[i], lower[i - 1], 10 / 14 + 0.01, 'no steeper than a road goes');
  const path = world({ ...flat, k: 'cycleway', roads: lines('primary') });
  near(Math.max(...goUnder(path.world, path.route)), 3.9, 0.4, 'a path less deep');
  // Not under a street, which may climb; nor where the land it comes from lies as high as its deck.
  assert.equal(goUnder(...(({ world: w, route }) => [w, route])(world({ ...flat, roads: lines('residential') }))), null);
  assert.equal(goUnder(...(({ world: w, route }) => [w, route])(world({ ...flat, z: x => 100 + 6 * Math.min(1, Math.max(0, (Math.abs(x) - 10) / 15)), roads: lines('primary') }))), null);
  // Nor where ours goes over the same bridge on another stretch of its lap, 8 m higher (Nijmegen's quay and the Waalbrug); on a lap it
  // dips round its line, one road there.
  const lap = [...Array.from({ length: 61 }, (_, i) => [0, i * 10]), ...Array.from({ length: 20 }, (_, i) => [10 + i * 10, 600]), ...Array.from({ length: 28 }, (_, i) => [200, 590 - i * 10]), ...Array.from({ length: 40 }, (_, i) => [190 - i * 10, 312])];
  assert.equal(goUnder(...(({ world: w, route }) => [w, route])(world({ ...flat, roads: lines('primary'), pts: lap, runs: (x, y) => (y === 312 ? 108 : 100) }))), null);
  const begin = world({ ...flat, roads: lines('primary').map(([k, , pts, ...on]) => [k, null, pts.map(([x]) => [x, 20]), ...on]) }), ring = goUnder(begin.world, { ...begin.route, loop: true });
  near(ring.at(-1), ring[0], 0.8, 'its end as its start');
  // So drawn, the main road is level from end to end, and the land beside it as the map has it.
  const { s } = world({ ...flat, runs: (x, y) => 100 - lower[Math.round(y / 10)], roads: lines('primary') });
  for (let x = -240; x <= 240; x += 5) near(over(s, x, 300).find(([, of]) => of === 'asphalt')[0], 100, 0.6, `the main road ${x} m aside`);
  for (const x of [-120, 120]) for (const y of [280, 320]) near(top(s, x, y)[0], 100, 0.5, `the land at ${x}, ${y}`);
  // A ditch beside it would stand over who rides there: it goes on in a pipe, and is there again where ours is as high as it.
  const wet = world({ ...flat, land: (x, y) => (x > 16 && x < 42 && y > 200 && y < 400 ? WATER : 4), runs: (x, y) => 100 - lower[Math.round(y / 10)], roads: lines('primary') }).s;
  for (const y of [260, 270, 280, 320, 330, 340]) assert.notEqual(over(wet, 30, y).at(-1)[1], nameOf(WATER_MAT), `at ${y} m`);
  assert.equal(top(wet, 30, 205)[1], nameOf(WATER_MAT));
});

test('a cycle path of ours is of the asphalt a stretch gives the paths there, without the lanes and the edge lines of the road beside it', () => {
  STRETCHES.t = [{ from: [LAT, LON], to: [LAT + LONG / M, LON], has: { red: true, edge: {}, path: '#9e9a97' } }];
  try {
    const [path, road] = ['cycleway', 'secondary'].map(k => world({ z: () => 100, style: 'nl', country: 'NL', k }).W.road.find(p => p.d >= 400));
    assert.equal(path.q.colour, '#9e9a97');
    assert.ok(!path.has.red && !path.has.edge && path.has.mid);
    assert.ok(road.q.colour !== '#9e9a97' && road.has.red && road.has.edge);
  } finally { delete STRETCHES.t; }
});

test("a park's road the map calls paved is of asphalt, a shopping street of slabs: Amsterdam's Vondelpark", () => {
  const [park, shops] = ['paved', null].map(surf => world({ z: () => 100, style: 'nl', country: 'NL', own: Array(61).fill(['pedestrian', surf]) }).W.road.find(p => p.d >= 400).q.mat);
  assert.deepEqual([park, shops], ['asphalt', 'slabs']);
});

test("a railway's bank that comes to its bridge over ours is closed there by a wall", () => {
  const { s } = world({ z: () => 100, land: 4, style: 'nl', country: 'NL', rails: [['standard_gauge', [[-150, 300], [-20, 300]]], ['standard_gauge', [[-20, 300], [20, 300]], 1], ['standard_gauge', [[20, 300], [150, 300]]]] });
  for (const e of [-1, 1]) {
    const wall = [];
    for (let v = 0; v < s.pos.length; v += 3) {
      const [x, y, z] = s.pos.subarray(v, v + 3);
      if (Math.abs(x - e * 20) < 0.1 && Math.abs(y - 300) < 12 && nameOf(s.mat[(v / 3) * 4]) === 'front') wall.push([y - 300, z]);
    }
    assert.ok(wall.some(([y, z]) => y < -5 && z < 100.2) && wall.some(([y, z]) => y > 5 && z < 100.2) && wall.some(([, z]) => z > 104), `${wall.length} corners of it`);
  }
});

// The map can end a bridge right beside our road, where the bank stands back from that: its deck hung in the air by a metre (Schin op Geul).
test('a railway bridge over ours reaches the banks on both sides of it', () => {
  const [a, b] = [[-3.5, 300], [3.5, 300]], { s } = world({ z: () => 100, land: 4, style: 'nl', country: 'NL', rails: [['standard_gauge', [[-150, 300], a]], ['standard_gauge', [a, b], 1], ['standard_gauge', [b, [150, 300]]]] });
  for (let x = -9; x <= 9; x += 0.25) assert.ok(top(s, x, 300)[0] > 104.5, `${top(s, x, 300)} on the track ${x} m from the middle of our road`);
});

// The tram on the Hogesluis in Amsterdam: its bridge begins at the corner of our road, and stood 5 m over it on a bank of stone.
test('a bridge of the rails that only begins beside our road lies as the map has it', () => {
  const { s } = world({ z: () => 100, land: 4, style: 'nl', country: 'NL', rails: [['tram', [[5, 300], [60, 300]], 1], ['tram', [[60, 300], [150, 300]]]] });
  for (let x = 6; x < 58; x += 1) assert.ok(top(s, x, 300)[0] < 101, `${top(s, x, 300)} at ${x} m`);
});

test('a railway bridge has a girder and a railing at each side near our road, none between two tracks', () => {
  const { s } = world({ z: () => 100, land: 4, rails: [300, 304].map(y => ['standard_gauge', [[-250, y], [250, y]], 1]) }), all = corners(s, 'road').filter(([, y]) => y > 297 && y < 307);
  const at = (y, x0, x1) => all.filter(p => Math.abs(p[1] - y) < 0.35 && p[0] > x0 && p[0] < x1), high = y => Math.max(...at(y, 20, 60).map(p => p[2]));
  for (const y of [297.8, 306.2]) {
    assert.ok(high(y) > high(302) + 1, `a railing at ${y} m to ${high(y)} m, between the two no more than their decks: ${high(302)} m`);
    assert.ok(at(y, 140, 240).length / 100 < at(y, 20, 60).length / 40 / 5, `${at(y, 140, 240).length} corners of it in 100 m far off, ${at(y, 20, 60).length} in 40 m near`);
  }
});

test('a railway along a slope lies level too, the land cut and filled to it', () => {
  const { s } = world({ z: x => 100 - 0.4 * x, land: 4, style: 'nl', country: 'NL', rails: [['standard_gauge', [[60, 100], [60, 500]]]] });
  for (let y = 120; y <= 480; y += 15) for (const x of [57.8, 62.2]) near(top(s, x, y)[0], 76, 0.3, `the land ${x - 60} m aside at ${y}`);
  near(top(s, 90, 300)[0], 64, 0.2, 'and its own again further on');
});

test('of two tracks side by side each has its masts on its outer side', () => {
  const { s } = world({ z: () => 100, land: 4, style: 'nl', country: 'NL', rails: [['standard_gauge', [[60, 100], [60, 500]]], ['standard_gauge', [[64, 500], [64, 100]]]] });
  const high = corners(s, 'near').filter(([x, , z]) => x > 50 && x < 74 && z > 106.8).map(([x]) => x); // the tops of the masts: their arms lie lower
  assert.ok(high.length > 20 && high.every(x => Math.abs(x - 57.4) < 0.2 || Math.abs(x - 66.6) < 0.2), `${[...new Set(high.map(x => x.toFixed(1)))]}`);
});

test('a railway level with our road crosses it with its rails', () => {
  const { s } = world({ z: () => 100, land: 4, rails: [['standard_gauge', [[-150, 300], [150, 306]]]] }), rails = new Set();
  for (let r = s.runs.mark, i = 0; i < r.length; i += 3) for (let n = r[i + 1]; n < r[i + 1] + r[i + 2]; n++) {
    const [x, y, z] = s.pos.subarray(s.idx[n] * 3, s.idx[n] * 3 + 3);
    if (Math.abs(x) < 3.3 && Math.abs(Math.abs(y - 303 - x * 0.02) - 0.72) < 0.15 && Math.abs(z - 100) < 0.15) rails.add(Math.round(x));
  }
  assert.ok(rails.size >= 5, `rails at ${[...rails]} m from its middle`);
});

test('where a railway crosses ours no wall stands over its track, and one that ends by itself has a buffer', () => {
  // Ours along a slope, with a wall on its high side; the railway across it, another that ends 30 m from ours, and one that goes on from its end.
  const slope = { z: x => 100 + 0.35 * Math.max(-15, Math.min(15, x)), runs: () => 100, land: 4 }, rail = (...pts) => ['standard_gauge', pts];
  const { s, W } = world({ ...slope, rails: [rail([-150, 300], [150, 300]), rail([30, 400], [140, 400]), rail([140, 400], [280, 400])] });
  const high = (r, y) => Math.max(...[4, 4.5, 5, 5.5, 6].map(x => top(r, x, y)[0]));
  assert.ok(high(s, 340) > 101 && high(s, 300) < 101, `the side is ${high(s, 340)} m high along ours, ${high(s, 300)} m at the track`);
  const buffers = fitted(W, 'box', 'bit').concat(corners(s, 'deco').map(([x, y, z]) => ({ x, y, z }))).filter(f => Math.abs(f.y - 400) < 1.3 && f.x > 20);
  assert.ok(buffers.some(f => Math.abs(f.x - 31) < 0.5) && !buffers.some(f => f.x > 120), 'a buffer at its loose end alone');
});

test('a railway that crosses ours at a sharp angle goes straight on over it', () => {
  // 22 degrees from our way: north 2.5 m for each to the right.
  const { s } = world({ z: () => 100, land: 4, rails: [['standard_gauge', [[-80, 100], [80, 500]]]] }), off = corners(s, 'mark')
    .filter(([x]) => Math.abs(x) > 3.4).map(([x, y]) => Math.abs((x * 2.5 - (y - 300)) / Math.hypot(1, 2.5)));
  assert.ok(off.length > 200 && off.every(o => Math.abs(o - 0.72) < 0.1 || [0.43, 0.44, 1.3].some(v => Math.abs(o - v) < 0.012)), `rails and slabs ${Math.min(...off).toFixed(2)} to ${Math.max(...off).toFixed(2)} m from its middle`);
});

test('a railway is in a tunnel where the land goes up as none can, with a mouth at each end, and does not come over our road there', () => {
  // A hill of 40 m under our road, the railway straight through it.
  const hill = x => 100 + 40 * Math.exp(-((x / 45) ** 2)), { s } = world({ z: hill, land: 4, rails: [['standard_gauge', [[-290, 300], [290, 300]]]] }), rails = corners(s, 'mark').filter(([x, y]) => Math.abs(y - 300) < 0.9 && Math.abs(x) > 4);
  assert.ok(rails.some(([x]) => x < -120) && rails.some(([x]) => x > 120), 'its rails lie before and behind the hill');
  assert.ok(rails.every(([x]) => Math.abs(x) > 60), `none over it, the nearest at ${Math.min(...rails.map(([x]) => Math.abs(x)))} m`);
  for (const e of [-1, 1]) {
    const high = corners(s, 'near').filter(([x, y, z]) => x * e > 50 && x * e < 110 && Math.abs(y - 300) < 2.6 && z > hill(x) + 3.5);
    assert.ok(high.length > 8, `${high.length} corners of a mouth`);
  }
  // And on under the houses of a town at the foot of the hill, to where none stands on it.
  const town = corners(world({ z: hill, land: 4, houses: [[100, 300, 10, 9, 0, 6]], rails: [['standard_gauge', [[-290, 300], [290, 300]]]] }).s, 'mark').filter(([, y]) => Math.abs(y - 300) < 0.9).map(([x]) => x);
  assert.ok(town.some(x => x > 120) && !town.some(x => x > 60 && x < 100), `rails from ${Math.min(...town.filter(x => x > 5))} m`);
  // Along a slope with no more than a hump in it, it runs on.
  const hump = corners(world({ z: x => 100 + 9 * Math.exp(-(((x - 150) / 60) ** 2)), land: 4, rails: [['standard_gauge', [[20, 300], [290, 300]]]] }).s, 'mark');
  assert.ok(hump.some(([x, y]) => Math.abs(x - 150) < 4 && Math.abs(y - 300) < 0.9));
});

test('no house stands on the tracks of a railway in use', () => {
  const at = kind => world({ z: () => 100, land: 4, houses: [[60, 300, 20, 11, 0, 6]], rails: [[kind, [[20, 301], [250, 301]]]] }).W.houses.kept;
  assert.equal(at('narrow_gauge'), 0);
  assert.equal(at('unknown'), 1);
});

test('of a railway out of use only the bridge stands, with the banks up to it; one in use lies beside our road, not on it', () => {
  const laid = kind => world({ z: () => 100, land: 4, rails: [[kind, [[-250, 300], [-20, 300]]], [kind, [[-20, 300], [20, 300]], 1], [kind, [[20, 300], [250, 300]]]] }).s;
  const at = (s, x) => corners(s, 'mark').some(([a, b]) => Math.abs(a - x) < 5 && Math.abs(Math.abs(b - 300) - 0.72) < 0.1);
  const [used, gone] = [laid('standard_gauge'), laid('unknown')];
  assert.ok(at(used, 0) && at(used, 60) && at(used, 130));
  assert.ok(at(gone, 0) && !at(gone, 60) && !at(gone, 130), 'its rails lie on the bridge alone');
  assert.ok(top(gone, 40, 300)[0] > 102 && top(gone, 230, 300)[0] < 100.2, `its bank is ${top(gone, 40, 300)[0]} m high at the bridge, ${top(gone, 230, 300)[0]} m further on`);
  // Mapped 4 m from the middle of a road 6.5 m wide: moved to its edge, all of its bed off the asphalt.
  const { s } = world({ z: () => 100, land: 4, rails: [['standard_gauge', [[4, 100], [4, 500]]]] });
  const rails = corners(s, 'mark').filter(([x, y]) => x > 3.4 && x < 8 && y > 110 && y < 490);
  assert.ok(rails.length > 200, `${rails.length} corners of its rails`);
  const plants = S.PLANTS.flatMap(kind => Array.from({ length: (s.trees[kind]?.length || 0) / 8 }, (_, i) => [...s.trees[kind].subarray(i * 8, i * 8 + 2)])).filter(([, y]) => y > 110 && y < 490);
  assert.ok(plants.filter(([x]) => x < 0).length > 100 && !plants.some(([x]) => x > 3.6 && x < 6.6), 'plants on the other side, none in the track');
  for (let y = 150; y < 450; y += 7) assert.equal(top(s, 3, y)[1], 'asphalt');
});

test('no pole of the wires stands in a street or in water, nor closer to the next than a span', () => {
  const { W } = world({ z: () => 100, land: x => (x > 150 ? WATER : 4), style: 'nl', country: 'NL', roads: [['residential', null, [[90, -100], [90, 700]]]],
    lines: [['minor_line', [[-40, 100], [0, 100], [40, 100], [43, 100], [46, 100], [49, 100], [70, 100], [90, 100], [120, 100], [170, 100]]]] });
  const poles = fitted(W, 'round', 'rod').filter(f => Math.abs(f.h - 9) < 0.01).map(f => Math.round(f.x)).sort((a, b) => a - b);
  assert.deepEqual(poles, [-40, 40, 70, 120]);
});

test('no edge line of a road lies on another, nor of our road on its other pass', () => {
  // Two roads that cross near ours, with no point in common on the map.
  const lines = corners(world({ z: () => 100, land: 4, style: 'nl', country: 'BE', k: 'residential', roads: [['secondary', null, [[9, 300], [60, 300]]], ['secondary', null, [[18, 200], [18, 400]]]] }).s, 'mark');
  const edge = lines.filter(([x, y]) => Math.abs(x - 18) > 2 && Math.abs(x - 18) < 4), on = edge.filter(([, y]) => Math.abs(y - 300) > 0.5 && Math.abs(y - 300) < 2);
  const by = edge.filter(([, y]) => Math.abs(y - 300) > 6);
  assert.ok(by.length > 100 && on.length === 0, `${by.length} corners of its lines, ${on.length} of the one's lines on the other`);
  // Ours north, round, and back onto it from the side.
  const way = [[0, 0], [0, 400], [-60, 460], [-140, 400], [-140, 120], [0, 200], [0, 330]], pts = [way[0]];
  for (let i = 1; i < way.length; i++) {
    const [[a, b], [c, d]] = [way[i - 1], way[i]], k = Math.round(Math.hypot(c - a, d - b) / 10);
    for (let j = 1; j <= k; j++) pts.push([a + ((c - a) * j) / k, b + ((d - b) * j) / k]);
  }
  const own = corners(world({ z: () => 100, pts, style: 'nl', country: 'BE' }).s, 'mark'), left = own.filter(([x]) => x < -2.4 && x > -3.4);
  assert.ok(left.some(([, y]) => y > 100 && y < 150) && !left.some(([, y]) => (y > 196 && y < 197.5) || (y > 199.2 && y < 201)), 'the line along the edge stops where the other pass comes on, whose own middle line runs up to it');
  assert.ok(!own.some(([x, y]) => Math.abs(x) > 0.5 && Math.abs(x) < 2.6 && y > 150 && y < 300), 'none of the other pass lies on it');
});

test('no parked car stands in a hedge, a garden wall or a pole', () => {
  // A street with houses behind their gardens on both sides, and poles along it (Belgium).
  const houses = [-1, 1].flatMap(e => Array.from({ length: 38 }, (_, i) => [e * 13, 20 + i * 15, 10, 8, 0, 6, 'gabled', 'house', {}]));
  const { W } = world({ z: () => 100, land: 7, style: 'nl', country: 'BE', k: 'residential', houses }), cars = W.life.still.filter(c => VEHICLES[c.kind]);
  const things = fitted(W, 'box', 'bit', 'round', 'rod').filter(f => f.z < 101 && f.z + f.h > 100.4);
  assert.ok(cars.length > 15 && things.length > 300, `${cars.length} cars, ${things.length} things`);
  for (const c of cars) {
    const V = VEHICLES[c.kind], [ux, uy] = [Math.sin(c.dir), Math.cos(c.dir)];
    for (const f of things) for (let k = 0, n = Math.ceil(f.l / 0.4); k <= n; k++) {
      const t = (k / n - 0.5) * f.l, dx = f.x + Math.cos(f.turn) * t - c.x, dy = f.y + Math.sin(f.turn) * t - c.y;
      assert.ok(Math.abs(dx * ux + dy * uy) > V.long / 2 - 0.1 || Math.abs(dx * uy - dy * ux) > V.wide / 2 - 0.1, `a ${c.kind} at ${c.x.toFixed(1)}, ${c.y.toFixed(1)} in what stands at ${f.x.toFixed(1)}, ${f.y.toFixed(1)}`);
    }
  }
});

test('a stretch of a route has its own lines, rail, red lanes and banks, where its country has others', () => {
  // The colours of the lines right of the middle, m along; and how much of the road's own triangles is red.
  const paint = (s, x0, x1) => { let n = 0; const r = s.runs.mark; for (let i = 0; i < r.length; i += 3) for (let k = r[i + 1]; k < r[i + 1] + r[i + 2]; k++) { const x = s.pos[s.idx[k] * 3]; if (x > x0 && x < x1) n++; } return n; };
  const plain = world({ z: () => 100, style: 'nl', country: 'NL' }).s, half = 3.2;
  assert.ok(paint(plain, -0.2, 0.2) && paint(plain, half - 0.4, half) && paint(plain, -half, 0.4 - half), 'its country has a middle line and edge lines');
  // The Stelvio has none down the middle, Angliru none along the edges.
  const own = id => having([[0, LONG, STRETCHES[id][0].has]], { z: () => 100, style: 'nl', country: 'NL' });
  assert.ok(!paint(own('prato'), -0.2, 0.2) && paint(own('prato'), half - 0.4, half));
  assert.ok(paint(own('riosa'), -0.2, 0.2) && !paint(own('riosa'), half - 0.4, half));
  // From 300 m on red lanes, from 550 m a bank on its right and none on its left, higher than who rides there, as on the Cauberg.
  const s = having([[300, LONG, { red: true, mid: null, edge: null }], [550, LONG, { banks: [0, 4] }]], { z: () => 100, style: 'nl', country: 'NL' }), red = (x, y) => { const [, of] = top(s, x, y); return of; };
  assert.equal(red(2.5, 400), 'asphalt');
  assert.ok(top(s, 9, 590)[0] > 101.5 && Math.abs(top(s, -9, 590)[0] - 100) < 0.6, `its bank is ${top(s, 9, 590)[0]} m high`);
  assert.ok(Math.abs(top(s, 9, 400)[0] - 100) < 0.6);
  // A path that comes to ours goes through it, where it lay over it as a sheet.
  const through = world({ z: () => 100, style: 'nl', country: 'NL', id: 'amstel', roads: [['path', null, [[0, 590], [60, 590]]]] }).s;
  for (let x = 4; x < 19; x += 1) near(top(through, x, 590)[0], 100, 0.25, `the path ${x} m from ours`);
  // So does one that leads from such a path to another, along ours: it went up over the bank between them.
  const link = having([[150, 450, { banks: [0, 4] }]], { z: () => 100, style: 'nl', country: 'NL', roads: [[[0, 270], [12, 270]], [[12, 270], [12, 300]], [[12, 300], [12, 330]], [[12, 330], [0, 330]]].map(p => ['path', null, p]) });
  for (let y = 272; y < 330; y += 4) near(top(link, 12, y)[0], 100, 0.25, `the path along ours at ${y} m`);
  // Nor is a mound of it left between two that come out close by each other.
  const two = having([[150, 450, { banks: [0, 4] }]], { z: () => 100, style: 'nl', country: 'NL', roads: [270, 290].map(y => ['path', null, [[0, y], [60, y]]]) });
  near(top(two, 11, 280)[0], 100, 0.8, 'the land between two paths');
  assert.ok(top(two, 11, 380)[0] > 102.5, 'the bank further on');
  // One that turns off in the opening to go on along ours goes up the bank as a path does, not with it at once.
  const along = having([[150, 450, { banks: [0, 4] }]], { z: () => 100, style: 'nl', country: 'NL', roads: [['path', null, [[0, 270], [12, 270], [60, 270]]], ['path', null, [[12, 270], [12, 420]]]] });
  for (let y = 272; y < 300; y += 2) assert.ok(top(along, 12, y + 2)[0] - top(along, 12, y)[0] < 1.05, `the path up the bank at ${y} m`);
  assert.ok(top(along, 12, 340)[0] > 103, 'and lies on it further on');
  // Below the Furka guard stones stand over the drop, with room between them.
  const falls = x => (x > 5 ? 100 - 2 * (x - 5) : 100), tall = (s, x, from) => Array.from({ length: 200 }, (_, i) => top(s, x, from + i * 0.1)[0] > 100.4).filter(Boolean).length;
  const stones = tall(having([[300, LONG, STRETCHES.edelweiss[0].has]], { z: falls, country: 'CH' }), 3.9, 400);
  assert.ok(stones > 5 && stones < 40, `${stones} of 200 places have a stone`);
  // A path beside our road that its map has unpaved is of asphalt, where a stretch says so.
  const path = list => top(having(list, { z: () => 100, style: 'nl', country: 'FR', roads: [['path', 'unpaved', [[7, 0], [7, 200], [7, 600]], 0]] }), 7, 311)[1];
  assert.deepEqual([path([]), path([[80, LONG, { path: '#7d7873' }]])], ['dirt', 'asphalt']);
});

// A path in the woods whose surface the map does not know: earth, 1.4 m wide, with no line, rail or kerb by it; a cycle path stays paved.
test('a path of unknown surface is a trail of earth', () => {
  const [trail, paved] = ['path', 'cycleway'].map(k => world({ z: () => 100, k, land: CLASS.forest })), across = s => [-1.4, -0.5, 0, 0.5, 1.4].map(x => top(s, x, 300)[1]);
  assert.deepEqual(trail.W.road[100].q, { ...trail.W.road[100].q, w: 1.4, mat: 'dirt', mid: false, edge: false });
  assert.deepEqual(across(trail.s).slice(1, 4), ['dirt', 'dirt', 'dirt']);
  assert.ok(!trail.s.runs.mark.length && trail.s.lane === 0, 'no lines on it, and one rides its middle');
  assert.deepEqual(across(paved.s), Array(5).fill('asphalt'));
});

test('where our road joins its earlier pass there is only asphalt, and no side of the one across the other', () => {
  // North over 400 m, round to the left, and back onto it from the side at (0, 200).
  const way = [[0, 0], [0, 400], [-60, 460], [-140, 400], [-140, 120], [0, 200], [0, 330]], pts = [way[0]];
  for (let i = 1; i < way.length; i++) {
    const [[a, b], [c, d]] = [way[i - 1], way[i]], k = Math.round(Math.hypot(c - a, d - b) / 10);
    for (let j = 1; j <= k; j++) pts.push([a + ((c - a) * j) / k, b + ((d - b) * j) / k]);
  }
  const { s } = world({ z: () => 100, pts });
  // Up the first pass, and over the last metres to it. Past those, where both are one road, that has its two sides.
  for (const x of [-4.2, 4.2]) for (const y of [240, 270, 300]) assert.ok(top(s, x, y)[0] > 99.7 && top(s, x, y)[0] < 100.1, `the verge ${top(s, x, y)[0]} m up at ${x}, ${y}`);
  const spots = Array.from({ length: 40 }, (_, i) => [0.5, 170 + i * 2]);
  for (let m = 1; m < 24; m += 0.5) for (const o of [-1.2, 0, 1.2]) spots.push([-0.87 * m - 0.5 * o, 200 - 0.5 * m + 0.87 * o]);
  for (const [x, y] of spots) {
    const [z, of] = top(s, x, y);
    assert.ok(of === 'asphalt' && Math.abs(z - 100) < 0.15 && over(s, x, y).filter(([v]) => v > 99.75).every(([, v]) => v === 'asphalt'), `${of} at ${x}, ${y}: ${z}`);
  }
});

// The last metres of a lap lie against its first, not on them: drawn as a road under that one they were a hand too low, with the
// land through them and a hole in the bank beside them.
test('a lap runs on over its line as it does elsewhere: one road, its lines and its banks', () => {
  const R = 80, N = 100, pts = Array.from({ length: N + 1 }, (_, i) => [R * Math.cos((2 * Math.PI * i) / N), 300 + R * Math.sin((2 * Math.PI * i) / N)]);
  // Cut into a hillside on its right.
  const { s, W, route } = world({ z: (x, y) => 100 + Math.max(0, Math.hypot(x, y - 300) - R - 3), runs: () => 100, pts, loop: true });
  assert.ok(W.ring && !W.onRoad.some(Boolean), 'no metre of it lies on another');
  const lie = d => [0, -2.5, 2.5, -4.5, 4.5, -6, 6, -9, 9, -12, 12].map(off => {
    const a = d / R, [z, of] = top(s, (R + off) * Math.cos(a), 300 + (R + off) * Math.sin(a));
    assert.ok(z > 99, `nothing ${off} m aside of ${d} m`);
    if (Math.abs(off) < 3) assert.ok(of === 'asphalt' || of === 'plain', `${of} on the road at ${d} m, ${off} m aside`);
    return z;
  });
  const there = lie(route.total / 2);
  for (let d = -7.99; d <= 4; d += 0.25) for (const k of [0, 1, 2]) near(lie(d)[k], there[k], k ? 0.045 : 0.02, `${d} m from the line, spot ${k}:`);
});

test('a road hewn into a cliff has a roof over it, clear of who rides there, and no rail under it, on whichever side the cliff is', () => {
  for (const e of [-1, 1]) {
    const hewn = [[0, 600, { rail: { of: 'wall', side: -e } }], [100, 300, { roof: { of: 'gallery', side: e }, rail: {} }], [300, 500, { roof: { of: 'rock', side: e }, rail: {} }]];
    // The cliff on that side, the sea far below on the other.
    const s = having(hewn, { z: (v, y, x = -e * v) => (x < -3 ? 100 + Math.min(60, -3 * (x + 3)) : x > 4 ? Math.max(60, 100 - 2 * (x - 4)) : 100), style: 'cape', country: 'ZA' });
    for (const [y, high] of [[60, 0], [150, 1], [250, 1], [350, 1], [450, 1], [540, 0]]) for (const x of [-2.5, 0, 2.5]) {
      const up = over(s, x, y).map(([z]) => z - 100).filter(z => z > 0.6);
      assert.equal(up.length > 0, !!high, `at ${y} m, ${x} m aside`);
      if (high) assert.ok(Math.min(...up) > 4.2, `${Math.min(...up)} m over the road at ${y} m, ${x} m aside`);
    }
    // It is closed where it begins and ends, but not over the road.
    const run = s.runs.road, ends = [];
    for (let i = 0; i < run.length; i += 3) for (let n = run[i + 1]; n < run[i + 1] + run[i + 2]; n += 3) {
      const t = [0, 1, 2].map(q => s.pos.subarray(s.idx[n + q] * 3, s.idx[n + q] * 3 + 3));
      if (Math.max(...t.map(c => c[1])) - Math.min(...t.map(c => c[1])) < 0.01 && Math.max(...t.map(c => c[2])) > 103) ends.push(t);
    }
    assert.ok(ends.length > 20);
    for (const [a, b, c] of ends) for (const x of [-2.5, -1, 0, 1, 2.5]) for (const z of [100.5, 102, 104]) {
      const side = ([p, , q], [r, , t]) => (r - p) * (z - q) - (t - q) * (x - p), k = [side(a, b), side(b, c), side(c, a)];
      assert.ok(Math.min(...k) < 0 && Math.max(...k) > 0, `a wall ${z - 100} m over the road, ${x} m aside, at ${a[1].toFixed(0)} m`);
    }
    // Its rail (over the shoulder, waist high) stands before the roof, not under it.
    const railed = y => [3.8, 3.9, 4].some(x => over(s, -e * x, y).some(([z]) => z > 100.4 && z < 101.5));
    assert.ok(railed(61) && !railed(151.2) && !railed(400));
  }
});

test('the posts of a stretch stand on both sides of it, but in no bank', () => {
  const posts = { c: '#7d6a50', high: 1.15, every: 5, wire: true }, more = z => { const [a, b] = [{ rail: {}, posts }, { rail: {} }].map(has => having([[0, LONG, has]], { z }).stats.triangles); return a - b; };
  const flat = more(() => 100), cliff = more(x => (x < -3 ? 100 + Math.min(60, -3 * (x + 3)) : 100));
  assert.ok(flat > 2 * 100 * 8, `${flat} triangles of posts and wire`);
  assert.ok(Math.abs(cliff - flat / 2) < flat * 0.05, `${cliff} with a cliff on one side`);
});

// Two towers on our bridge over a river, as the map has Tower Bridge's: a block from the deck up over all its width. And a palace on the
// bank, of which only the box round it holds the bridge's end.
test('the road goes under an arch through a tower on its bridge, and only between towers astride it hangs a bridge', () => {
  const ring = (x, y, a, b) => [[x - a, y - b], [x + a, y - b], [x + a, y + b], [x - a, y + b]], towers = [275, 325].map(y => [ring(0, y, 10, 6), 47, 8]);
  const s = river({ parts: towers }).s, up = y => over(s, 0, y, ['near', 'road']).filter(([z]) => z > 101).map(([z]) => z);
  assert.equal(s.stats.bridges.hung, 1, JSON.stringify(s.stats.bridges));
  for (const y of [275, 325]) assert.ok(up(y).length && Math.min(...up(y)) > 106, `something ${Math.min(...up(y))} m up over the deck at 100 m`);
  assert.ok(over(s, 7, 275, ['near']).some(([z]) => z > 105), 'it stands beside the road');
  const wings = [[-40, 345, 8, 48], [0, 398, 45, 6], [-40, 255, 8, 40], [0, 203, 45, 13]].map(at => [ring(...at), 60]);
  assert.equal(river({ parts: wings }).s.stats.bridges.hung, 0, 'two palaces round its ends');
});

// The Rijksmuseum, which the map has as blocks across our road: its passage is open, as its mark says (landmarks.js). Any other building
// across the road is left out.
test('the road goes through the passage of the Rijksmuseum, and through no other building', () => {
  const ring = (x, y, a, b) => [[x - a, y - b], [x + a, y - b], [x + a, y + b], [x - a, y + b]], parts = [[ring(0, 300, 30, 12), 27, 0, 'gabled', 8, '', '']];
  // Within its mark, but off the vaults and pillars that lie the way of the real one.
  const [here, there] = [[52.35944, 4.88562], [52.1, 5.1]].map(([lat, lon]) => corners(world({ z: () => 100, land: 1, from: [lat - 300 / M, lon], parts }).s, 'near')
    .filter(([x, y]) => Math.abs(x) < 31 && Math.abs(y - 300) < 11));
  const high = (all, x0, x1) => all.filter(([x, , z]) => x >= x0 && x <= x1 && z > 100.5).map(([, , z]) => z - 100);
  assert.ok(Math.min(...high(here, -3, 3)) > 4, `something ${Math.min(...high(here, -3, 3))} m up over the road`);
  assert.ok(Math.max(...high(here, -31, 31)) > 20, 'the building stands');
  assert.ok(Math.max(0, ...high(there, -31, 31)) < 15, 'another across the road is left out');
});

// A river 300 m wide, as the Thames at Westminster: what the map does not say, an arch over the road, is not made up.
test('a long bridge over a river stands on piers, with an arch only where landmarks.js knows one', () => {
  const at = from => world({ from, z: (x, y) => (y > 145 && y < 455 ? 92 : 100), runs: () => 100, style: 'nl', country: 'NL', land: (x, y) => (y > 150 && y < 450 ? WATER : 4),
    roads: [['primary', null, [[0, 140], [0, 460]], 1]] }).s.stats.bridges, waal = [51.8525 - 300 / M, 5.8712];
  assert.deepEqual([at().arches, at(waal).arches], [0, 1]);
  assert.ok(at().piers >= 6 && at(waal).piers <= 2, `${at().piers} piers, ${at(waal).piers} under the arch`);
});

// The Arc de Triomphe, as the map has it: blocks without a colour or a material.
test('a monument has no windows, and the colour of its stone', () => {
  const parts = [[[[30, 290], [50, 290], [50, 310], [30, 310]], 32]], far = [48.87379 - 300 / M, 2.29503 - 40 / (M * Math.cos((48.87379 * Math.PI) / 180))];
  const panes = from => { const { W } = world({ z: () => 100, land: 4, style: 'paris', from, parts }); return fitted(W, 'pane', 'window').filter(o => Math.hypot(o.x - 40, o.y - 300) < 25).length; };
  assert.ok(panes() > 10, `${panes()} windows in the same block elsewhere`);
  assert.equal(panes(far), 0);
});

// Applecross: over the water another shore, whose foot the coarse classes have as sea.
test('far out what the map has as sea is water only as low as the sea', () => {
  const wide = new S.Grid({ x0: -5000, y1: 5000, cell: 100, w: 100, h: 100 }, new Uint8Array(100 * 100).fill(SEA)), { W } = world({ z: () => 5, land: 2, wide });
  const of = z => W.colour(-3000, 300, z, 80, 1, 1e9)[3];
  assert.equal(of(0), WATER_MAT);
  assert.notEqual(of(40), WATER_MAT);
});

// Homes 6 m wide wall to wall along both sides of the road and of streets behind it, floors as many: [x, y, long, wide, turned, high, roof, kind].
const street = (deep, floors, every, kind = 'apartments') => [-1, 1].flatMap(e => [0, 1, 2].flatMap(row => Array.from({ length: Math.floor(500 / every) }, (_, i) =>
  [e * (8 + deep / 2 + row * (deep + 12)), 50 + i * every, deep, 6, 0, floors * 3, '', kind, { h: 1 }])));

// In the heart of a town, houses of four floors wall to wall, the ground is paved and the homes have their gables on the street, though
// the map calls them flats; a suburb of two floors with gardens between keeps those.
test('the heart of an old town is paved, its narrow homes with a front of their own; a suburb has gardens', () => {
  const at = (floors, every) => world({ z: () => 2, k: 'residential', land: 7, style: 'nl', country: 'NL', houses: street(12, floors, every) }).W, old = at(4, 6), new1 = at(2, 14);
  assert.ok(old.inner(12, 300) && !new1.inner(12, 300));
  assert.equal(old.cls.nearest(5.5, 300), 13, 'paved');
  assert.equal(new1.cls.nearest(5.5, 300), 7, 'a garden');
  const beams = W => fitted(W, 'bit').filter(f => f.l < 1.2 && Math.abs(f.w - 0.15) < 0.01 && Math.abs(f.h - 0.15) < 0.01 && f.z > 11).length;
  assert.ok(beams(old) > 20, `${beams(old)} beams of a front`);
  assert.equal(beams(new1), 0);
});

// On the moor of the Highlands, 80 m up, hardly a bush grows, by the road neither, where its region gives a share (looks.js's high); down by the sea they do.
test('a belt with few trees has few bushes along the road too', () => {
  const bushes = z => (world({ z: () => z, land: 15, style: 'highland', country: 'GB' }).s.trees.bush?.length || 0) / 8, low = bushes(5), moor = bushes(80);
  assert.ok(low > 300 && moor < low * 0.05, `${low} down by the sea, ${moor} on the moor`);
});

// Along the Bealach is rock and no wall of masonry: where a region's share of walls is none (looks.js's cut), none stands over its roads, of whatever class.
test('a region that builds no walls over its roads has none', () => {
  const of = new Set(['trunk', 'primary', 'secondary', 'tertiary', 'unclassified'].flatMap(k => world({ z: x => x * 0.45, k, land: 15, style: 'highland', country: 'GB' })
    .W.beside.flatMap(sides => sides.filter(o => o?.h > 0).map(o => o.of))));
  assert.deepEqual([...of].sort(), ['earth', 'rock']);
});

// A square, over a hundred metres from the last houses of such a heart is paved, not a lawn; as far from a suburb it is grass. And the wood along a
// road through London is a park, with a pavement beside the road; in the Netherlands a wood.
test('a square beside the heart of a town is paved, and the woods of a great city are parks', () => {
  const at = (floors, every) => world({ z: () => 2, k: 'residential', land: 7, style: 'nl', country: 'NL', houses: street(12, floors, every).filter(h => h[1] < 250) }).W.cls.nearest(12, 370);
  assert.equal(at(4, 6), 13);
  assert.equal(at(2, 14), 0);
  const wood = (style, country) => { const { W } = world({ z: () => 2, k: 'secondary', land: 3, style, country }); return [W.cls.nearest(20, 300), W.walked(60, 1)]; };
  assert.deepEqual(wood('london', 'GB').map(Number), [14, 1]);
  assert.deepEqual(wood('nl', 'NL').map(Number), [3, 0]);
});

// A Dutch road of the third class has a broken line along each edge and none down its middle, one that meets it too; a second class road its three.
test('the lesser roads of the Netherlands have broken lines along their edges and none between', () => {
  const at = (k, country) => { const { W, s } = world({ z: () => 2, k, style: 'nl', country, roads: [[k, 'paved', [[3, 300], [200, 300]]]] });
    const has = W.road[80].has, side = Array.from({ length: 24 }, (_, i) => 80 + i / 2);
    return [has.mid && 'mid', has.edge && (has.edge.dash?.join(' ') || 'edge'), side.some(x => [0, 0.12].some(o => over(s, x, 300 + o, ['mark']).length)) && 'mid']; };
  assert.deepEqual(at('tertiary', 'NL'), [null, '1 5', false]);
  assert.deepEqual(at('secondary', 'NL'), ['mid', 'edge', 'mid']);
  assert.deepEqual(at('tertiary', 'BE'), ['mid', null, 'mid'], 'in Belgium one down the middle and none along the edges');
  assert.deepEqual(at('tertiary', 'FR'), ['mid', 'edge', 'mid']);
});

// A dike along the road, which no height map has: a slope of 1 in 3 up from beside it, its crest, and down again to the land beyond; none in the water.
test('a dike lies along the road where its stretch has one', () => {
  STRETCHES.t = [{ from: [LAT + 150 / M, LON], to: [LAT + 450 / M, LON], has: { dike: [6, 0] } }];
  try {
    const { W } = world({ z: () => 1, k: 'unclassified', land: x => (x < -90 ? WATER : 0), style: 'coast', country: 'NL' }), at = x => W.G.at(x, 300);
    near(at(-14), 1 + (14 - 2.5 - 2.5) / 3, 0.35, 'up its slope');
    assert.equal(W.beside[120][0].h, 0, 'no face of earth');
    near(at(-28), 7, 0.4, 'its crest');
    near(at(-62), 1, 0.4, 'the land beyond');
    near(at(8), 1, 0.1, 'the other side');
    near(W.G.at(-20, 100), 1, 0.1, 'before it begins');
  } finally { delete STRETCHES.t; }
});

// A deep home in a row faces the street before it, not the alley beside the row, which lies nearer to its middle.
test('a home in a row faces the street before it', () => {
  const rows = [0, 1, 2, 3, 4, 5], { W } = world({ z: () => 2, k: 'residential', land: 7, style: 'nl', country: 'NL',
    roads: rows.map(r => ['footway', null, [[5, 233 + r * 36], [60, 233 + r * 36]]]),
    houses: rows.flatMap(r => [0, 1, 2, 3, 4].map(i => [14, 200 + r * 36 + i * 6 + 3, 16, 6, 0, 12, '', 'house', { h: 1 }])) });
  const front = fitted(W, 'window').filter(f => Math.abs(f.x - 6) < 0.3 && f.z > 4).length;
  assert.equal(front, 30 * 2, 'two windows upstairs in each');
});

// The windows of a wall that no house hides, over it or beside it, from who rides; and none in the others.
test('the back of a block has no windows, and what stands behind it only where it comes up over it', () => {
  const row = (x, ht) => Array.from({ length: 80 }, (_, i) => [x, 23 + i * 6, 16, 6, 0, ht, '', 'house', { h: 1 }]);
  const seen = (...houses) => { const { W } = world({ z: () => 2, k: 'residential', land: 7, style: 'nl', country: 'NL', houses: houses.flat() });
    return x => fitted(W, 'window', 'shuttered').filter(f => Math.abs(f.x - x) < 0.4 && f.y > 200 && f.y < 280).length; };
  const both = seen(row(14, 12), row(50, 12)), behind = seen(row(50, 12)), tall = seen(row(14, 12), row(50, 40));
  assert.ok(both(6) > 20, `${both(6)} windows to the road`);
  assert.equal(both(22), 0, 'at the back');
  assert.equal(both(42), 0, 'on a house behind it');
  assert.ok(behind(42) > 20 && tall(42) > 20, `${behind(42)} where nothing stands before it, ${tall(42)} on a tall one`);
});

// A tree the map has stands where it is, at the kerb and on the edge of a canal; one in the road by the map, where that is narrower than
// ours, at its edge; none in the water.
test('the trees of the map stand along a street and its canal', () => {
  const water = x => x > 15, { W } = world({ z: x => (water(x) ? 0 : 1.5), runs: () => 1.5, k: 'residential', land: x => (water(x) ? WATER : 7), style: 'nl', country: 'NL',
    trees: [[4, 200], [14, 220], [1.8, 240], [24, 260], [-3.4, 280]] });
  const at = y => W.stood.filter(s => Math.abs(s[1] - y) < 0.5 && s[2] > 0.3 && Math.abs(s[0]) < 26).map(s => s[0]);
  near(at(200)[0], 4, 0.01, 'at the kerb');
  near(at(220)[0], 14, 0.01, 'on the edge of the canal');
  near(at(240)[0], 3.2, 0.1, 'set back to our kerb');
  assert.equal(at(260).length, 0, 'none in the water');
  near(at(280)[0], -3.4, 0.01);
});

// Reeds stand along the bank of a river beside a road in the Netherlands, and along none of the Alps.
test('along a river of the Low Countries grow reeds', () => {
  const at = (style, country) => world({ z: x => (x > 9 ? 0 : 1), runs: () => 1, land: x => (x > 9 ? WATER : 0), style, country, k: 'cycleway' }).W,
    n = W => [...W.blocks.values()].reduce((t, b) => t + (b.trees.reed?.n || 0), 0);
  assert.ok(n(at('nl', 'NL')) > 200, `${n(at('nl', 'NL'))} reeds`);
  assert.equal(n(at('alps', 'FR')), 0);
});

// Where a railway crosses our road level a barrier stands before it on each side, on the right of who comes there, and none for a tram.
test('a level crossing has its barriers, a tram none', () => {
  const at = kind => { const { W } = world({ z: () => 2, style: 'nl', country: 'NL', rails: [[kind, [[-200, 300], [0, 300], [200, 300]]]] });
    return [W.crossings.length, fitted(W, 'box').filter(f => Math.abs(f.w - 0.45) < 0.01 || Math.abs(f.l - 0.45) < 0.01).filter(f => Math.abs(f.y - 300) < 9)]; };
  const [crossings, posts] = at('standard_gauge');
  assert.equal(crossings, 1);
  assert.deepEqual(posts.map(f => [Math.sign(f.x), Math.sign(f.y - 300)]).sort(), [[-1, 1], [1, -1]], JSON.stringify(posts));
  assert.equal(at('tram')[1].length, 0);
  // The road for cars beside ours over the same track has its own.
  const { W } = world({ z: () => 2, k: 'cycleway', style: 'nl', country: 'NL', rails: [['standard_gauge', [[-200, 300], [0, 300], [200, 300]]]], roads: [['secondary', 'paved', [[-12, 0], [-12, 600]]]] });
  const all = fitted(W, 'box').filter(f => Math.abs(f.w - 0.45) < 0.01 || Math.abs(f.l - 0.45) < 0.01).filter(f => Math.abs(f.y - 300) < 9);
  assert.deepEqual(all.map(f => [Math.round(f.x), Math.sign(f.y - 300)]).sort((a, b) => a[0] - b[0]), [[-16, 1], [-8, -1], [-2, 1], [2, -1]]);
});

test('a stretch has its trees in a row on both sides, in a town behind the pavement', () => {
  const palms = more => {
    STRETCHES.t = [{ at: [LAT + 300 / M, LON], r: 200, has: { rows: [{ palm: 1 }, 10] } }];
    try { return [...world({ z: () => 5, style: 'med', country: 'IT', ...more }).W.blocks.values()].flatMap(b => { const t = b.trees.palm; return t ? Array.from({ length: t.n }, (_, i) => [...t.a.subarray(i * 8, i * 8 + 2)]) : []; }); } finally { delete STRETCHES.t; }
  };
  for (const more of [{ land: 0 }, { land: 7, houses: street(12, 2, 14) }]) {
    const at = palms(more);
    for (const e of [-1, 1]) { const side = at.filter(([x, y]) => x * e > 0 && Math.abs(x) < 9 && y > 100 && y < 500); assert.ok(side.length > 25, `${side.length} on side ${e}`); }
    if (more.houses) assert.ok(at.every(([x]) => Math.abs(x) > 3.2 + 1.6), 'none on the pavement');
  }
});

test('one side of an avenue has a broken white line between its lanes, and nobody comes towards who rides there', () => {
  const on = (z, ...roads) => { const { W } = world({ z, k: 'secondary', country: 'BR', roads: roads.map(([k, ...pts]) => [k, null, pts]) }), p = W.road.find(q => q.d >= 300); return p.has; }, at = (...roads) => on(() => 100, ...roads);
  const ours = ['secondary', [0, 0], [0, 300], [0, 600]];
  assert.ok(!at(ours).one && at(ours).mid.at.length === 2, 'a road by itself has the double line of Brazil');
  const one = at(ours, ['secondary', [-12, 0], [-12, 300], [-12, 600]]);
  assert.ok(one.one && one.mid.at.length === 1 && one.mid.dash, 'beside its other side');
  assert.ok(!at(ours, ['residential', [-12, 0], [-12, 600]]).one, 'beside a side street');
  assert.ok(!at(ours, ['secondary', [-60, 0], [-60, 600]]).one, 'beside another road');
  // The map may have both sides as one line; but the next leg of a hairpin is no other side.
  const back = x => ['secondary', [0, 0], [0, 300], [0, 600], [x, 600], [x, 300], [x, 0]];
  assert.ok(at(back(-12)).one, 'as one line there and back');
  assert.ok(!at(back(-30)).one, 'the next leg');
  assert.ok(!on(x => 100 - 0.4 * x, ours, ['secondary', [-20, 0], [-20, 600]]).one, 'that leg of another road, 8 m higher');
});

test('a barrier of concrete stands on both sides, before a face too, and lamps along a road that has them out of a town', () => {
  const here = { z: (x, y) => 800 - 0.45 * x + y * 0.05 }, has = { rail: { of: 'barrier', c: '#d9d5cb', side: 0 } }, s = having([[0, 600, has]], here);
  // Its top half a metre and more over our road's middle, which lies higher than its shoulder, 0.64 to 0.82 m out from the asphalt.
  for (const e of [-1, 1]) {
    const tops = [];
    for (let i = 0; i < s.pos.length / 3; i++) {
      const [x, y, h] = s.pos.subarray(i * 3, i * 3 + 3);
      if (x * e > 3.8 && x * e < 4.1 && y > 200 && y < 400) tops.push(h - 800 - y * 0.05);
    }
    assert.ok(tops.filter(h => h > 0.5).length > 200, `side ${e}: ${tops.filter(h => h > 0.5).length} corners up there`);
  }
  const flat = { z: () => 100, land: 0 }, lamps = W => [...W.blocks.values()].reduce((n, b) => n + Object.values(b.fits).reduce((m, f) => m + f.n, 0), 0);
  assert.ok(lamps(having([[0, 600, { lamps: true }]], flat, 'W')) >= lamps(world(flat).W) + 12);
});

// Towers of a bridge as the map has them: over water from 100 to 500 m along, our deck 20 m over it.
const DEEP = { z: (x, y) => (y > 100 && y < 500 ? 80 : 100), runs: () => 100, land: (x, y) => (y > 100 && y < 500 ? 8 : 1) };
const square = (x, y, w, h) => [[x - w, y - h], [x + w, y - h], [x + w, y + h], [x - w, y + h]];
// The Golden Gate, ridden out on its one side and back on its other: of its two towers the one stood nearer the way out, the other the way back.
test('a bridge between two towers hangs from cables, also where we ride back over it, and has no pier in the water', () => {
  const tower = (x, y) => [[square(x - 15, y, 2, 3), 60, 0, 'flat', 0, '#a14744', ''], [square(x + 15, y, 2, 3), 60, 0, 'flat', 0, '#a14744', ''], [square(x, y, 17, 2), 58, 52, 'flat', 0, '#a14744', '']];
  const line = Array.from({ length: 61 }, (_, i) => i * 10), pts = [...line.map(y => [0, y]), [8, 606], ...line.map(y => [16, 600 - y])];
  const { s } = world({ ...DEEP, pts, own: pts.map(() => ['cycleway', 'paved']), parts: [...tower(7, 200), ...tower(9, 400)] }), at = corners(s, 'road');
  assert.equal(s.stats.bridges.hung, 1);
  assert.ok(at.some(([, y, z]) => Math.abs(y - 200) < 3 && z > 138), 'a cable over its top');
  assert.ok(!at.some(([, y, z]) => y > 220 && y < 380 && z < 95), 'a pier');
});

// Tower Bridge, the gate on its north bank: its roof hung in the air over the road; and London's round cinema was a dome with nothing under it.
test('a gate over a bridge of which the map has the roof alone stands on walls, with the road through them', () => {
  const { s } = world({ ...DEEP, parts: [[square(0, 300, 12, 8), 45, 35, 'hipped', 10, '', ''], [square(0, 300, 4, 4), 38, 35, 'gabled', 3, '', '']] }), at = corners(s, 'near').filter(([x, y]) => Math.abs(x) < 13 && Math.abs(y - 300) < 9);
  for (const e of [-1, 1]) assert.ok(at.some(([x, , z]) => x * e > 3 && z < 81), 'a leg in the water');
  assert.ok(!at.some(([x, , z]) => Math.abs(x) < 3 && z > 100.5 && z < 107), 'something in the road');
  assert.ok(!at.some(([, , z]) => z > 107.6 && z < 114.9), 'a leg has no roof of its own');
  const dome = world({ z: () => 100, land: 1, parts: [[square(30, 300, 12, 12), 27, 22, 'dome', 7, '', '']] });
  assert.ok(corners(dome.s, 'near').some(([x, y, z]) => Math.abs(x - 30) < 13 && Math.abs(y - 300) < 13 && z < 101), 'the walls under a dome');
});

// The Torre del Mangia stands against the Palazzo Pubblico, one building of parts to the map: each has the colours of its own mark
// (landmarks.js), and the tower's crown, from 70 m up, is paler than its shaft.
test('a tower that is part of a palace has its own walls, and a crown of its own stone', () => {
  const from = [43.318289 - 300 / M, 11.332198 - 40 / (M * Math.cos((43.318289 * Math.PI) / 180))];
  const { s } = world({ z: () => 320, land: 1, style: 'tuscany', from, parts: [[square(40, 300, 3.4, 3.4), 70, 0, 'flat', 0, '', ''], [square(40, 300, 4, 4), 87, 70, 'flat', 0, '', ''], [square(56, 300, 12, 10), 25, 0, 'flat', 0, '', '']] });
  const light = (x0, x1, z0, z1) => { // of the corners of its walls between those heights
    const all = [];
    for (let i = 0; i < s.pos.length / 3; i++) if (s.pos[i * 3] > x0 && s.pos[i * 3] < x1 && Math.abs(s.pos[i * 3 + 1] - 300) < 11 && s.pos[i * 3 + 2] > 320 + z0 / EX && s.pos[i * 3 + 2] < 320 + z1 / EX) all.push(s.col[i * 4 + 2] / s.col[i * 4]);
    assert.ok(all.length > 3, `nothing at ${z0} m`);
    return all.reduce((a, b) => a + b) / all.length; // how blue against red: brick is not
  };
  const shaft = light(36.5, 43.5, 60, 70.5), crown = light(35.5, 44.5, 71, 87.5);
  assert.ok(crown > shaft + 0.1, `the crown ${crown}, the shaft ${shaft}`);
});

test('no field lies on a slope too steep to till: it is meadow', () => {
  // How many corners there are of each on a slope up to the left of the road, beyond what holds it; a step in it lies level.
  const count = (slope, to) => {
    const { s } = world({ z: x => 800 - slope * x, land: CLASS.farm, style: 'vosges' }), n = { field: 0, meadow: 0 };
    for (let i = 0; i < s.pos.length / 3; i++) {
      const [x, y] = s.pos.subarray(i * 3, i * 3 + 2), own = s.mat[i * 4 + 3];
      if (x < -15 && x > -40 && y > 50 && y < 550 && S.unpacked(s.nrm[i])[2] < to) n[nameOf(s.mat[i * 4 + (own < 3 ? own : 0)])]++;
    }
    return n;
  };
  const level = count(0.1, 2), steep = count(0.6, 0.88);
  assert.ok(level.field > 1000 && !level.meadow, `on level land ${level.field} corners of a field, ${level.meadow} of a meadow`);
  assert.ok(steep.meadow > 1000 && !steep.field, `on a steep slope ${steep.field} corners of a field, ${steep.meadow} of a meadow`);
});
