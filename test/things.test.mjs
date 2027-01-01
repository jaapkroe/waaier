import test from 'node:test';
import assert from 'node:assert/strict';
import { FACE_TRIS, FIT, FITS, Fits, Fitter, OPENINGS, STUFFS, TRIS } from '../web/js/engine/fittings.js';
import { form, homes, house, inset, isOld, part, plainer } from '../web/js/engine/house.js';
import { DRAW, LANDMARKS, pier, piersOf } from '../web/js/engine/landmarks.js';
import { FRONTS, FRONT_AT, Pen, area, colourOf, earcut, thing, along } from '../web/js/engine/things.js';
import { MATERIALS } from '../web/js/engine/scenery.js';
import { OWN, REGIONS, country, region } from '../web/js/engine/looks.js';
import { models } from '../web/js/view/fittings3d.js';
import { CORNER, model } from '../web/js/view/trees3d.js';
import { corners, world } from './small-world.mjs';

// A mesh that keeps what is drawn in it: [x, y, z, its normal, its colour, its material, how open, its own first number] per vertex, triangles.
function meshes() {
  const all = {};
  const pen = (x, y, kind) => {
    const m = (all[kind] ||= { v: [], t: [], v_(...a) { return this.v.push(a) - 1; } });
    return new Pen({ v: (x2, y2, z, n, c, mat, ao, a) => m.v.push([x2, y2, z, n, c, mat, ao, a]) - 1, tri: (a, b, c) => m.t.push([a, b, c]) }, () => {});
  };
  // The fittings, by kind, all in one block.
  const fits = {}, fit = (x, y, foot = null) => { const f = new Fitter(kind => (fits[kind] ||= new Fits()), () => {}); f.foot = foot; return f; };
  // What grows in one (blocks.js's plantAt).
  const plants = [], plant = (kind, x, y, z, size, c) => plants.push({ kind, x, y, z, size, c });
  return { all, pen, fits, fit, plants, plant };
}
const ctxAt = (detail, more = {}) => {
  const m = meshes();
  return { m, ctx: { pen: m.pen, fit: m.fit, plant: m.plant, detail, region: region('nl'), land: country('NL'), glass: detail ? 220 : 0, fine: detail ? 120 : 0, whole: detail ? 70 : 0,
    furniture: detail ? 150 : 0, terrace: () => true, ...more } };
};
// Fittings as they are kept, read back: {x, y, z, l, w, h, turn, tilt, what} each, of the kinds asked for.
const readBack = (fits, kinds = FITS) => kinds.flatMap(kind => {
  const { n, f, s, b } = fits[kind] || { n: 0 }, T = (2 * Math.PI) / 65536;
  return Array.from({ length: n }, (_, i) => ({ kind, x: f[i * 8], y: f[i * 8 + 1], z: f[i * 8 + 2], l: s[i * 16 + 6] / 200, w: s[i * 16 + 7] / 200, h: s[i * 16 + 8] / 200,
    turn: s[i * 16 + 9] * T, tilt: s[i * 16 + 14] * T, what: (kind === 'window' || kind === 'shuttered' ? OPENINGS : STUFFS)[b[i * FIT + 30]] }));
});
const WINDOWS = ['window', 'shuttered'];
const top = mesh => Math.max(...mesh.v.map(v => v[2]));

test('a colour of the map: its code, its word, and a word the map gives as a code is that word', () => {
  assert.deepEqual(colourOf('#C0362C'), [0xc0, 0x36, 0x2c]);
  assert.deepEqual(colourOf('#FF0000'), colourOf('red'));
  assert.ok(colourOf('red')[0] < 180);
  assert.equal(colourOf('striped'), null);
});

test('a ring is cut into triangles that fill it, also one with a corner inward', () => {
  // An L: 10 × 10 with a 5 × 5 bite out of a corner.
  const L = [[0, 0], [10, 0], [10, 5], [5, 5], [5, 10], [0, 10]];
  const tris = earcut(L);
  assert.equal(tris.length, L.length - 2);
  const sum = tris.reduce((t, [a, b, c]) => t + Math.abs(area([L[a], L[b], L[c]])), 0);
  assert.ok(Math.abs(sum - Math.abs(area(L))) < 1e-6, `${sum} m² of ${area(L)}`);
  // None outside: the middle of each lies in the L, not in the bite.
  for (const [a, b, c] of tris) {
    const x = (L[a][0] + L[b][0] + L[c][0]) / 3, y = (L[a][1] + L[b][1] + L[c][1]) / 3;
    assert.ok(!(x > 5 && y > 5), `a triangle in the bite at ${x}, ${y}`);
  }
});

test('a church has its tower at the west end, higher than its roof', () => {
  // A nave of 30 × 12 m along east–west.
  const { m, ctx } = ctxAt(1);
  house(ctx, { x: 0, y: 0, len: 30, wid: 12, ang: 0, roof: 'gabled', kind: 'church', z0: 10, wall: [200, 180, 160], roofC: [90, 90, 90], seed: 0.3, near: 50 });
  const near = m.all.near, high = top(near);
  assert.ok(high > 10 + 30, `tower up to ${high - 10} m`);
  const tip = near.v.find(v => v[2] === high);
  assert.ok(tip[0] < -15, `its tip at x ${tip[0].toFixed(1)}, west of the nave`);
});

// One of 10 × 8 m, 40 m from the route, its street to the south, on level ground.
const HOUSE = { x: 0, y: 0, len: 10, wid: 8, ang: 0.3, ht: 6.5, roof: 'gabled', kind: 'house', z0: 0, floor: 0.3, wall: [200, 120, 90], roofC: [120, 60, 50], front: 'brick', roofing: 'roof_tiles',
  seed: 0.5, near: 40, street: [0, -1], gap: 6 };
test('a house near has windows and a door; at the low detail, or far off, none', () => {
  const low = ctxAt(0), normal = ctxAt(1), far = ctxAt(1);
  house(low.ctx, HOUSE);
  house(normal.ctx, HOUSE);
  house(far.ctx, { ...HOUSE, near: 400 });
  assert.equal(readBack(low.m.fits).length + readBack(far.m.fits).length, 0);
  const open = readBack(normal.m.fits, WINDOWS), doors = open.filter(o => /door|boarded/.test(o.what));
  assert.ok(open.length >= 8 && doors.length === 1, `${open.length} windows, ${doors.length} doors`);
  // All of it on its walls: none further than a hand from the house, or up its roof.
  const ca = Math.cos(0.3), sa = Math.sin(0.3);
  for (const o of open) {
    const u = o.x * ca + o.y * sa, v = -o.x * sa + o.y * ca;
    assert.ok(o.what === 'pane' || Math.abs(Math.abs(u) - 5) < 0.1 || Math.abs(Math.abs(v) - 4) < 0.1 || o.z > 6.5, `a window off the house at ${u.toFixed(1)}, ${v.toFixed(1)}`);
    assert.ok(o.h > 0.5 && o.h < 3 && o.z > 0, 'as large as in life');
  }
  // The door on the street side, on the ground.
  assert.ok(-doors[0].x * sa + doors[0].y * ca < -3.9 && Math.abs(doors[0].z - 0.3) < 0.01, `its door at ${doors[0].x}, ${doors[0].y}, ${doors[0].z}`);
});

// Courses of pale stone run through the brick between the windows, never across one, only where the region has them and never through plaster.
test('courses of stone lie on a wall round its windows and doors', () => {
  const of = (R, seed, front = 'brick') => { const { m, ctx } = ctxAt(1, { region: { ...region('nl'), ...R } }); house(ctx, { ...HOUSE, ang: 0, front, seed, kin: seed });
    return { open: readBack(m.fits, WINDOWS).filter(o => o.what !== 'pane'), stones: readBack(m.fits, ['box', 'bit']).filter(b => b.what === 'stone' && Math.abs(b.h - 0.12) < 0.01 && Math.abs(b.w - 0.05) < 0.01) }; };
  for (let seed = 0.05; seed < 1; seed += 0.1) {
    assert.equal(of({ courses: 0 }, seed).stones.length, 0);
    assert.equal(of({ courses: 1 }, seed, 'plaster').stones.length, 0);
    const { open, stones } = of({ courses: 1 }, seed);
    assert.ok(stones.length > 12, `${stones.length} stones`);
    for (const b of stones) for (const o of open) {
      const c = Math.cos(b.turn), s = Math.sin(b.turn), along = Math.abs((o.x - b.x) * c + (o.y - b.y) * s), off = Math.abs((o.y - b.y) * c - (o.x - b.x) * s);
      assert.ok(off > 0.3 || along >= (b.l + o.l) / 2 - 0.01 || b.z >= o.z + o.h || b.z + b.h <= o.z, `a course across a ${o.what} at ${b.x.toFixed(1)}, ${b.y.toFixed(1)}, ${b.z.toFixed(1)}`);
    }
  }
});

// Near the route a house is built whole: its roof as thick as it is, over
// walls on a foot, so of more faces, and none of it below the ground's foot.
test('a house by the route has a roof with a thickness, a foot and gutters', () => {
  const near = ctxAt(1), off = ctxAt(1);
  house(near.ctx, HOUSE);
  house(off.ctx, { ...HOUSE, near: 100 });
  assert.ok(near.m.all.near.t.length > off.m.all.near.t.length * 2, `${near.m.all.near.t.length} triangles, ${off.m.all.near.t.length} further off`);
  assert.ok(near.m.all.near.t.length < 200, `${near.m.all.near.t.length} triangles`);
  // A gutter lies along the eaves: level, as long as the roof.
  const gutters = readBack(near.m.fits, ['bit']).filter(o => o.what === 'metal' && Math.abs(Math.sin(o.tilt)) < 0.01);
  assert.ok(gutters.length >= 2 && gutters.every(g => g.l >= 10 && g.l < 11.5 && g.z > 5.5 && g.z < 7.5), JSON.stringify(gutters));
});

// On a slope its floor lies over the ground at its front; where the hill
// covers a wall there is no window in it, and none stands before another house.
test('no window lies in the ground, nor against another house', () => {
  const rise = (x, y) => Math.max(0, y) * 0.9, on = o => readBack(o.m.fits, WINDOWS);
  const slope = ctxAt(1), level = ctxAt(1), against = ctxAt(1), H = { ...HOUSE, ang: 0 };
  house(slope.ctx, { ...H, rise });
  house(level.ctx, H);
  house(against.ctx, { ...H, covered: x => x > 5 });
  assert.ok(on(slope).length < on(level).length, 'fewer where the hill is');
  for (const o of on(slope)) assert.ok(rise(o.x, o.y + (o.y > 3.9 ? 0.3 : 0)) <= o.z + 0.13, `a window ${o.z.toFixed(1)} m up in the ground at ${o.y.toFixed(1)}`);
  assert.ok(on(level).some(o => o.x > 4.9) && !on(against).some(o => o.x > 4.9), 'none on the side of its neighbour');
});

test('the roof of a shop over the path stands on no post in a street round the corner', () => {
  const posts = apart => { let n = 0;
    for (let seed = 1; seed < 40; seed++) {
      const { m, ctx } = ctxAt(1, { region: region('rwanda', 'RW'), apart });
      house(ctx, { ...HOUSE, seed, kin: seed, town: true, more: { use: 'shop' } });
      n += readBack(m.fits, ['rod']).filter(o => o.h > 2 && o.l < 0.2 && o.z < 0.5).length;
    }
    return n; };
  assert.ok(posts(() => 9) > 10, `${posts(() => 9)} posts where there is room`);
  assert.equal(posts(x => (x > 1 ? 0 : 9)), 0);
});

test('a house whose ground falls away under it has windows all the way down, on every floor there is room for', () => {
  const { m, ctx } = ctxAt(1);
  house(ctx, { ...HOUSE, floor: 9.3, rise: () => 0 });
  const under = readBack(m.fits, WINDOWS).filter(o => o.z < 9).map(o => o.z), floors = new Set(under.map(z => Math.round(z / 2.9)));
  assert.ok(floors.size >= 3 && Math.min(...under) > 0.2, `windows at ${[...new Set(under.map(z => z.toFixed(1)))]} m`);
});

// A door high over the ground has steps all the way down, each as high as one is in life: straight out where there is room, else along the wall.
test('a building in the water is a works with a door, louvres and a roof slab, and a garage has a pitched roof in the hills', () => {
  const built = (detail, kind = '') => { const { m, ctx } = ctxAt(detail); house(ctx, { x: 0, y: 0, len: 9, wid: 9, ang: 0, ht: 6.5, roof: '', kind, z0: 10, wet: true, wall: [200, 180, 160], roofC: [90, 90, 90], street: [0, -1], seed: 0.3, near: 30 }); return readBack(m.fits); };
  const now = built(1).map(f => f.what);
  assert.ok(now.filter(v => v === 'louvre').length >= 4 && now.filter(v => v === 'boarded').length === 1, now.join());
  assert.ok(built(1).some(f => f.kind === 'box' && f.l > 9.5 && f.z > 16), 'a slab over its walls');
  assert.equal(built(0).length, 0);
  const roof = (name, kind) => form(region(name), { len: 7, wid: 5, ht: 2.6, roof: '', kind, seed: 0.3 }).roof;
  assert.deepEqual([roof('nl', 'garage'), roof('alps', 'garage') === 'flat', roof('alps', 'garages')], ['flat', false, 'flat']);
});

test('a houseboat is a low hull with a bow and a cabin on it, not a block of flats', () => {
  const { m, ctx } = ctxAt(1);
  house(ctx, { x: 0, y: 0, len: 38, wid: 6, ang: 0, ht: 6.5, roof: '', kind: 'houseboat', z0: 10, wet: true, wall: [200, 180, 160], roofC: [90, 90, 90], street: [0, -1], seed: 0.3, near: 30 });
  assert.ok(top(m.all.near) < 14.2 && top(m.all.near) > 13, `${top(m.all.near)} m`);
  assert.ok(m.all.near.v.filter(v => v[0] > 18.9).every(v => Math.abs(v[1]) < 0.1), 'it has a bow');
  assert.ok(readBack(m.fits).filter(f => f.what === 'ribbon').length > 20, 'windows all round');
});

test('steps go from a door down to the ground', () => {
  for (const [floor, gap, straight] of [[1, 6, true], [1, 1.2, false], [2.6, 6, false]]) {
    const { m, ctx } = ctxAt(1);
    house(ctx, { ...HOUSE, ang: 0, near: 20, floor, gap, seed: 0.7 });
    const door = readBack(m.fits, WINDOWS).find(o => /door|boarded/.test(o.what)), courses = readBack(m.fits, ['box', 'bit']).filter(o => o.what === 'stone' && o.y < -4 && o.z + o.h < floor + 0.01
      && Math.abs(o.x - door.x) < 6).sort((a, b) => b.z + b.h - a.z - a.h), tops = courses.map(o => o.z + o.h);
    assert.ok(Math.abs(tops[0] - floor) < 0.02 && tops.at(-1) < 0.3, `from ${tops[0]} down to ${tops.at(-1)}`);
    tops.forEach((z, i) => assert.ok(!i || tops[i - 1] - z < 0.18, `a step of ${tops[i - 1] - z}`));
    const out = -4 - Math.min(...courses.map(o => o.y - o.w / 2));
    assert.ok(straight ? out > 1.5 : out < 1.2, `${out.toFixed(1)} m out, ${floor} m up, ${gap} m from the street`);
  }
  // Four metres over it there is none on that side.
  const { m, ctx } = ctxAt(1);
  house(ctx, { ...HOUSE, ang: 0, near: 20, floor: 4.2, gap: 6, seed: 0.7 });
  assert.ok(!readBack(m.fits, WINDOWS).some(o => /door|boarded/.test(o.what)));
});

// A garden's hedge, wall or fence and the path to its door go up and down a slope with the ground, and on a bank there is none.
test('a garden follows the slope it lies on, and none lies on a bank', () => {
  const pieces = steep => [1, 2, 3, 4, 5, 6, 7, 8].flatMap(seed => {
    const { m, ctx } = ctxAt(1, { apart: () => 8 }), up = x => (x - HOUSE.x) * steep;
    house(ctx, { ...HOUSE, ang: 0, near: 20, gap: 6, kind: 'house', seed, z0: -4, floor: 3, rise: up });
    // Before its front, further from it than its steps are.
    return readBack(m.fits, ['box', 'bit']).filter(b => ['leaves', 'stone', 'brick', 'planks', 'slats', 'rails'].includes(b.what) && b.l > 1 && Math.abs(b.y - HOUSE.y) > HOUSE.wid / 2 + 1.5)
      .map(b => ({ ...b, along: Math.abs(Math.cos(b.turn)) > 0.9, over: b.z - up(b.x) }));
  });
  const level = pieces(0), slope = pieces(0.25), along = slope.filter(b => b.along);
  assert.ok(level.length > 40 && slope.length === level.length && along.length >= 30, `${slope.length} pieces on a slope, ${level.length} on level ground`);
  for (const b of along) assert.ok(Math.abs(Math.abs(Math.sin(b.tilt)) - Math.sin(Math.atan(0.25))) < 0.01, `a piece of ${b.what} turned ${b.tilt} up`);
  for (const [i, b] of slope.entries()) assert.ok(Math.abs(b.over - level[i].over) < 0.2, `${b.what} ${b.over} m over the ground, ${level[i].over} on level ground`);
  assert.equal(pieces(0.6).filter(b => b.along).length, 0, 'on a bank');
  // The path from its door runs up to the way before it or is not there: before a bank no slab of it lies by itself in the lawn.
  const slabs = drop => [1, 2, 3, 4, 5, 6, 7, 8].map(seed => {
    const { m, ctx } = ctxAt(1, { apart: (x, y) => y - (HOUSE.y - HOUSE.wid / 2 - 6), lawn: (x, y) => y > HOUSE.y - HOUSE.wid / 2 - 6 });
    house(ctx, { ...HOUSE, ang: 0, near: 20, gap: 6, kind: 'house', seed, z0: -4, floor: 0.3, rise: (x, y) => (y < HOUSE.y - HOUSE.wid / 2 - 3.6 ? -drop : 0) });
    return readBack(m.fits, ['bit']).filter(b => b.what === 'stone' && b.w > 1 && b.w < 1.1 && b.h < 0.21).length;
  });
  assert.ok(slabs(0).filter(n => n === 5).length >= 6, `${slabs(0)} slabs`);
  assert.deepEqual(slabs(1.5), Array(8).fill(0));
});

// In a town a front on the street stands on paved ground from its wall out, all along it; not out of town, nor behind a garden's hedge,
// nor where the region's towns stand on earth.
test('in a town the ground before a front without a garden is paved', () => {
  const yards = (h, more = {}) => {
    const got = [], { ctx } = ctxAt(1, { yard: (at, w) => got.push([at(0, 0), at(w, 2), w]) > 0, apart: () => 8, ...more });
    house(ctx, { ...HOUSE, ang: 0, near: 20, town: true, gap: 3, kind: 'retail', ...h });
    return got;
  };
  const [[a, b, w], ...rest] = yards();
  assert.ok(!rest.length && w === 10, 'one, as wide as its front');
  assert.deepEqual([a, b].map(p => p.map(v => Math.round(v * 10) / 10)), [[-5, -4], [5, -6]], 'from its wall on the street out');
  assert.equal(yards({ town: false }).length + yards({ kind: 'farm' }).length + yards({ street: null }).length + yards({}, { region: region('rwanda', 'RW') }).length, 0);
  const hedged = [1, 2, 3, 4, 5, 6, 7, 8].map(seed => yards({ kind: 'house', seed, gap: 6 }).length);
  assert.ok(hedged.includes(0) && hedged.includes(1), `some behind a garden: ${hedged}`);
});

// A house on the map longer than its region's homes are wide is a row of them;
// a farm, a shop the map names, or a region without rows keeps it one.
test('a long house is a row of homes, as wide as its region has them', () => {
  const long = { len: 36, wid: 9, kind: 'house' };
  assert.equal(homes(region('nl'), long), 6);
  assert.equal(homes(region('nl'), { ...long, len: 10 }), 1);
  assert.equal(homes(region('nl'), { ...long, kind: 'farm' }), 1);
  assert.equal(homes(region('nl'), { ...long, more: { use: 'shop' } }), 1);
  assert.equal(homes(region('tyrol'), long), 1, 'a long chalet');
});

// Every region builds each kind of house, near and far, of every roof.
test('every region builds every kind of house', () => {
  const kinds = ['', 'house', 'apartments', 'farm', 'garage', 'industrial', 'school', 'retail', 'church', 'chapel', 'hotel', 'shed', 'greenhouse', 'windmill', 'houseboat'];
  for (const [style, R] of Object.entries({ ...REGIONS, ...OWN })) {
    kinds.forEach((kind, k) => ['', 'flat', 'hipped', 'half_hipped', 'mansard', 'pyramidal', 'skillion'].forEach((roof, r) => {
      const { m, ctx } = ctxAt(1, { region: R }), seed = k * 7.3 + r * 1.9;
      house(ctx, { ...HOUSE, kind, roof, seed, kin: seed, town: true, near: 20 + r * 30, party: [false, r % 2 === 0, false, r % 3 === 0], front: [R.front].flat()[0], roofing: [R.roofing].flat()[0] });
      assert.ok(m.all.near.v.every(v => v.slice(0, 3).every(Number.isFinite)) && m.all.near.t.length > 5, `${style} ${kind} ${roof}`);
      for (const o of readBack(m.fits)) assert.ok([o.x, o.y, o.z].every(Number.isFinite) && o.what && Math.hypot(o.x, o.y) < 30, `${style} ${kind} ${roof}: ${JSON.stringify(o)}`);
    }));
  }
});

// A fitting is kept in FIT bytes: a board or a pipe goes from where it was
// put to where, however it slopes; an opening faces out of its wall.
test('a fitting is where it was put', () => {
  const fits = {}, F = new Fitter(kind => (fits[kind] ||= new Fits()), () => {}, 1.25);
  F.foot = 10;
  const ends = ({ x, y, z, l, h, turn, tilt }, long) => (long === 'h' ? [[0, 0], [0, h]] : [[-l / 2, 0], [l / 2, 0]]).map(([a, c]) => {
    const e = Math.cos(tilt) * a - Math.sin(tilt) * c;
    return [x + Math.cos(turn) * e, y + Math.sin(turn) * e, 10 + (z - 10) * 1.25 + Math.sin(tilt) * a + Math.cos(tilt) * c];
  });
  for (const [a, b] of [[[1, 2, 13], [4, -3, 13]], [[1, 2, 13], [4, -3, 16]], [[-2, 5, 17], [1, 5, 12]]]) {
    F.pipe(a, b, 0.06, [1, 1, 1]);
    F.plank(a, b, 1.5, 0.05, [1, 1, 1]);
    for (const [kind, long] of [['rod', 'h'], ['box', 'l']]) {
      const got = ends(readBack(fits, [kind]).at(-1), long);
      [a, b].forEach((p, i) => p.forEach((v, k) => assert.ok(Math.abs(got[i][k] - v) < 0.04, `${kind}: ${got[i]} for ${p}`)));
    }
  }
  assert.equal(new Fits().bytes.length, 0);
  assert.equal(fits.rod.bytes.length, 3 * FIT);
});

test('each kind of fitting has its model, of as many triangles as is counted', () => {
  const m = models();
  assert.deepEqual(Object.keys(m).sort(), [...FITS].sort());
  for (const kind of FITS) {
    assert.equal(m[kind].i.length / 3, TRIS[kind], kind);
    // Each faces out as its normal says: seen from there its corners go round anticlockwise.
    const at = i => m[kind].v.slice(i * 7, i * 7 + 6);
    for (let t = 0; t < m[kind].i.length; t += 3) {
      const [a, b, c] = m[kind].i.slice(t, t + 3).map(at), u = [0, 1, 2].map(k => b[k] - a[k]), v = [0, 1, 2].map(k => c[k] - a[k]);
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], way = [0, 1, 2].map(k => a[3 + k] + b[3 + k] + c[3 + k]);
      assert.ok(Math.hypot(...n) > 0 && (kind === 'window' || kind === 'shuttered' || n[0] * way[0] + n[1] * way[1] + n[2] * way[2] > 0), `${kind} ${t / 3}`);
    }
  }
  assert.ok(m.window.i.slice(0, 3 * FACE_TRIS).every(i => m.window.v[i * 7 + 6] === 0), 'first the face of a window');
});

// A block of 24 by 16 m, drawn by its outline, with the street before its long side and no roof on the map. In Paris it is an old house whatever is in
// it now: rows of tall windows on six floors and a steep roof all round, over its walls. Higher than those, of glass, or in a region of no such streets
// it is an office: bands of wide windows under a flat top.
test('a block in an old street has rows of tall windows and its region\'s roof all round, an office bands under a flat one', () => {
  const poly = [[-12, -8], [12, -8], [12, 8], [-12, 8]];
  const at = (style, ht, more = {}) => {
    const { m, ctx } = ctxAt(1, { region: region(style), glass: 220, fine: 120, whole: 70 });
    house(ctx, { x: 0, y: 0, len: 24, wid: 16, ang: 0, ht, roof: 'flat', guess: true, outlined: true, kind: 'office', more: { poly, f: Math.round(ht / 3.2), ...more }, z0: 0, wall: [200, 180, 160],
      roofC: [90, 90, 90], front: 'plaster', roofing: null, seed: 0.3, near: 20, street: [0, -1], gap: 4, town: true });
    const panes = readBack(m.fits, WINDOWS).filter(w => !['shop', 'door'].includes(w.what));
    return { tall: panes.filter(w => w.h > 1.3 * w.l).length, wide: panes.filter(w => w.l > 1.5 * w.h).length, top: top(m.all.near) };
  };
  const old = at('paris', 19.2);
  assert.ok(old.tall > 100 && !old.wide, `${old.tall} tall windows, ${old.wide} bands`);
  assert.ok(old.top > 21, `a roof up to ${old.top} m over walls of 19.5`);
  for (const [style, ht, more] of [['paris', 45], ['paris', 19.2, { fm: 'glass' }], ['nl', 19.2]]) {
    const now = at(style, ht, more);
    assert.ok(now.wide > 20 && !now.tall && now.top < ht + 1.5, `${style} ${ht}: ${now.wide} bands, ${now.tall} tall, ${now.top} m`);
  }
  assert.ok(!isOld(region('paris'), { ht: 12, kind: 'warehouse' }));
});

// A large building that the map says nothing of, by its outline: of three floors and no deeper than daylight comes it is flats or a hotel, in a hill land
// under its region's roof, in the Low Countries under a flat one; a low or a deep one is a hall.
test('a large building of rooms has windows and balconies, and in a hill land a roof; a shed and a deep hall do not', () => {
  const at = (style, wid, ht, more) => {
    const { m, ctx } = ctxAt(1, { region: region(style, 'IT'), glass: 220, fine: 120, whole: 70 }), poly = [[-25, -wid / 2], [25, -wid / 2], [25, wid / 2], [-25, wid / 2]];
    house(ctx, { x: 0, y: 0, len: 50, wid, ang: 0, ht, roof: 'flat', guess: true, outlined: true, kind: '', more: { poly, h: ht, ...more }, z0: 0, wall: [200, 180, 160],
      roofC: [90, 90, 90], front: 'plaster', roofing: null, seed: 0.3, near: 20, street: [0, -1], gap: 8, town: true });
    const all = readBack(m.fits, WINDOWS);
    return { doors: all.filter(w => w.what === 'glazed').length, bands: all.filter(w => w.what === 'ribbon').length, over: top(m.all.near) - ht };
  };
  const hotel = at('tyrol', 16, 12), flats = at('nl', 16, 12);
  for (const it of [hotel, flats]) assert.ok(it.doors > 10 && !it.bands, JSON.stringify(it));
  assert.ok(hotel.over > 2 && flats.over < 1.5, `${hotel.over} m of roof, ${flats.over} m`);
  assert.ok(at('tyrol', 34, 12, { use: 'hotel' }).doors > 10, 'a deep one that is a hotel');
  const floors = style => form(region(style, 'ES'), { len: 25, wid: 15, ht: 12, roof: '', kind: 'apartments', seed: 0.3 }).ht;
  assert.ok(floors('paris') > 14 && floors('nl') === 12, 'the flats of a great city are as high as its houses');
  for (const it of [at('tyrol', 34, 12), at('tyrol', 16, 6)]) assert.ok(it.bands > 5 && it.doors < 3 && it.over < 1.5, JSON.stringify(it));
});

// An outline comes in by as much on every side, round a corner that goes in too; not where it is too narrow. Its small steps are left out first.
test('an outline comes in by as much on every side, or not at all', () => {
  const L = [[0, 0], [20, 0], [20, 8], [8, 8], [8, 20], [0, 20]];
  assert.deepEqual(inset(L, 1).map(p => p.map(v => Math.round(v * 1e6) / 1e6)), [[1, 1], [19, 1], [19, 7], [7, 7], [7, 19], [1, 19]]);
  assert.equal(inset(L, 5), null);
  assert.deepEqual(plainer([[0, 0], [9, 0], [9, 0.4], [20, 0.4], [20, 12], [0, 12]]).length, 4);
});

// What a house's walls and roof are made of, as drawn: [walls, roof], each
// the names of FRONTS on them ('plain': none) in order. Its region's
// colour `colour` and what that is made of, as scenery.js's coloursAt picks
// them; h: more of the house. Every face is of one material, and its normal
// is the way it faces, one way or the other.
function madeOf(style, h = {}, colour = 0) {
  const R = region(style), pickOf = (v, n) => (Array.isArray(v) ? v[colour % n] : v);
  const { m, ctx } = ctxAt(1, { region: R, glass: 30, whole: 0 }), got = { walls: new Set(), roof: new Set() };
  house(ctx, { x: 0, y: 0, len: 10, wid: 8, ang: 0.4, ht: 9, roof: 'gabled', kind: 'house', more: {}, z0: 0, wall: [200, 180, 160], roofC: [90, 90, 90],
    front: pickOf(R.front, R.walls.length), roofing: pickOf(R.roofing, R.roofs.length), seed: 0.3, near: 50, ...h });
  for (const [a, b, c] of m.all.near.t) {
    const [p, q, r] = [a, b, c].map(i => m.all.near.v[i]), n = [(q[1] - p[1]) * (r[2] - p[2]) - (q[2] - p[2]) * (r[1] - p[1]),
      (q[2] - p[2]) * (r[0] - p[0]) - (q[0] - p[0]) * (r[2] - p[2]), (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])];
    assert.ok(p[5] === q[5] && q[5] === r[5], 'a face of one material');
    if (Math.hypot(...n) < 1e-9) continue; // a pyramid's quad, its top a point
    const f = p[5] ? FRONTS[p[5] - FRONT_AT] : null, own = p[3], turned = Math.abs(n[0] * own[0] + n[1] * own[1] + n[2] * own[2]) / Math.hypot(...n) / Math.hypot(...own);
    assert.ok(turned > 0.99, `${f?.name || 'plain'} faces ${n.map(v => v.toFixed(2))}, its normal is ${own}`);
    got[Math.abs(n[2]) < 1e-6 * Math.hypot(...n) ? 'walls' : 'roof'].add(f ? f.name : 'plain');
  }
  return [[...got.walls].sort().join(' '), [...got.roof].sort().join(' ')];
}

// A house's walls and roof are of what the map says they are made of, else
// of what its region's colour for them is: brick under tiles in the
// Netherlands but the pale walls rendered, the red walls among the marl of
// brick, slate on the Moselle, iron in Kigali. A material of
// the map's there is no picture of is plain, and so is a big shed of metal
// or concrete, walls and roof, a greenhouse and a house on the water. The
// region's stone is of houses of up to three floors; the upper floors of
// some in Tyrol of wood, but not of a taller one. The materials and FRONTS
// share a byte.
test('a house is made of what the map says, else of what its region\'s colour for it is', () => {
  assert.ok(MATERIALS.length < FRONT_AT && FRONTS.every((f, i) => f.at === FRONT_AT + i && f.at < 256), 'the materials and FRONTS in a byte');
  assert.deepEqual(madeOf('nl'), ['brick', 'roof_tiles']);
  assert.deepEqual(madeOf('nl', {}, 4), ['plaster', 'roof_tiles'], 'pale walls rendered');
  assert.deepEqual(madeOf('marl', {}, 4), ['brick', 'roof_tiles'], 'red walls of brick');
  assert.deepEqual(madeOf('mosel'), ['plaster', 'slate']);
  assert.deepEqual(madeOf('rwanda'), ['plaster', 'iron'], 'an iron roof');
  assert.deepEqual(madeOf('nl', { more: { fm: 'stone', rm: 'slate' } }), ['stone', 'slate']);
  assert.deepEqual(madeOf('nl', { more: { fm: 'concrete', rm: 'copper' } }), ['plain', 'plain']);
  assert.deepEqual(madeOf('flemish', { kind: 'farm' }, 4), ['brick', 'roof_tiles'], 'a farm of brick');
  assert.deepEqual(madeOf('flemish', { kind: 'farm', more: { fm: 'timber_framing' } }, 4), ['plain', 'roof_tiles'], 'but not where the map says');
  const sheds = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8].map(seed => madeOf('nl', { kind: 'warehouse', len: 40, wid: 20, seed }).join(' under '));
  assert.ok(sheds.every(s => s === 'plain under plain' || s === 'brick under roof_tiles') && new Set(sheds).size === 2, `sheds: ${sheds.join(', ')}`);
  assert.deepEqual(madeOf('nl', { kind: 'greenhouse' }), ['plain', 'plain']);
  assert.deepEqual(madeOf('nl', { wet: true }), ['plain', 'plain']);
  assert.deepEqual(madeOf('meuse', { roof: 'flat', more: { f: 3 } }), ['stone', 'plain']);
  assert.deepEqual(madeOf('meuse', { roof: 'flat', ht: 15, more: { f: 5 } }), ['plaster', 'plain'], 'a block of five floors rendered');
  const seeds = [0.3, 1.3, 2.3, 3.3, 4.3, 5.3, 6.3, 7.3];
  const tyrol = seeds.map(seed => madeOf('tyrol', { seed })[0]), tall = seeds.map(seed => madeOf('tyrol', { seed, roof: 'flat', ht: 13, more: { f: 4 } })[0]);
  assert.ok(tyrol.includes('plaster') && tyrol.includes('plaster wood'), `the walls of Tyrol's houses: ${tyrol.join(', ')}`);
  assert.ok(tall.every(w => w === 'plaster'), `of its blocks: ${tall.join(', ')}`);
});

// Every roof's faces and every wall, of an outline either way round, carry
// the way they face (madeOf checks it), so a picture lies level along them.
test('a house\'s faces are turned the way they face, of every roof and outline', () => {
  for (const roof of ['gabled', 'hipped', 'pyramidal', 'skillion']) {
    for (const ang of [0, 0.4, 2, -1.2]) assert.deepEqual(madeOf('nl', { roof, ang }), ['brick', 'roof_tiles'], `${roof} at ${ang}`);
  }
  const L = [[0, 0], [0, 10], [5, 10], [5, 5], [12, 5], [12, 0]];
  for (const poly of [L, [...L].reverse()]) assert.deepEqual(madeOf('nl', { roof: 'flat', more: { poly } }), ['brick', 'plain']);
});

// A building the map has in parts: a big block has windows on each floor, but
// not where another part or the ground is before them; a tower or one with a
// pitched roof none; a roof over a forecourt stands on posts.
test('a part of a building has its windows, or its posts', () => {
  const square = (r, x = 0) => [[x - r, -r], [x + r, -r], [x + r, r], [x - r, r]], M2 = { roof: '', rh: 0, fc: '', rc: '' };
  const drawn = (ring, z0, z1, map = {}, more = {}) => {
    const { m, ctx } = ctxAt(1);
    part(ctx.pen(0, 0, 'near'), ring, z0, z1, { ...M2, ...map }, [200, 190, 180], [90, 90, 90], z0 > 1, { F: ctx.fit(0, 0), rise: () => 0, ...more });
    return { windows: readBack(m.fits, WINDOWS), near: m.all.near };
  };
  const block = drawn(square(10), 0, 10).windows;
  assert.equal(block.length, 3 * 4 * 4, 'three floors of four each side');
  assert.ok(block.every(o => o.z > 0.5 && o.z + o.h < 10 && Math.abs(Math.max(Math.abs(o.x), Math.abs(o.y)) - 10) < 0.01), 'in its walls');
  assert.equal(drawn(square(10), 0, 10, {}, { covered: x => x > 10 }).windows.length, 36, 'none on the side of the next part');
  assert.equal(drawn(square(3), 0, 30).windows.length + drawn(square(10), 0, 10, { roof: 'gabled' }).windows.length + drawn(square(10), 0, 10, {}, { F: null }).windows.length, 0);
  const roof = drawn(square(10), 4.8, 5).near;
  assert.ok(roof.v.some(v => v[2] < 0) && roof.v.every(v => v[2] > 4.7 || Math.max(Math.abs(v[0]), Math.abs(v[1])) < 10), 'on posts within its edge');
  assert.ok(drawn(square(10), 12, 13).near.v.every(v => v[2] > 11), 'one high up on none');
});

test('a wind turbine is as tall as the map says, its hub where the map has it', () => {
  const { m, ctx } = ctxAt(1);
  thing(ctx, 'wind_turbine', 0, 0, 2, 150, 95, 300, 0);
  // Its blades turned any way: their tips 55 m from the hub, so up to 150 m.
  const near = m.all.near, high = top(near), reach = Math.max(...near.v.filter(v => v[2] > 90 || Math.hypot(v[0], v[1]) > 3).map(v => Math.hypot(v[0], v[1], v[2] - 2 - 95)));
  assert.ok(high - 2 <= 150.5 && high - 2 > 95 + 55 / 2, `up to ${(high - 2).toFixed(1)} m`);
  assert.ok(Math.abs(reach - 55) < 3, `blades of ${reach.toFixed(1)} m`);
  assert.ok(near.v.some(v => Math.abs(v[2] - 2 - 95) < 2 && Math.hypot(v[0], v[1]) < 4), 'a nacelle at the hub');
});

test('a power line hangs on pylons where the map has its points, its wires only near', () => {
  const pts = [[0, 0, 0], [300, 0, 5], [600, 0, 0]];
  const low = ctxAt(0), normal = ctxAt(1);
  along(low.ctx, 'power_line', pts, 100);
  along(normal.ctx, 'power_line', pts, 100);
  for (const { m } of [low, normal]) {
    const near = m.all.near;
    for (const [x] of pts) assert.ok(near.v.some(v => Math.abs(v[0] - x) < 8 && v[2] > 35), `a pylon at ${x}`);
  }
  assert.equal(low.m.all.deco, undefined, 'no wires at the low detail');
  assert.ok(normal.m.all.deco.t.length > 0, 'wires at the normal detail');
  // They are too thin to throw a shadow (shaders/ground.js's CAST_VS); the pylon's legs do.
  assert.ok(normal.m.all.deco.v.every(v => v[5] === 0 && v[7] === 1), 'no shadow of a wire');
  assert.ok(normal.m.all.near.v.some(v => v[7] === 0), 'one of a pylon');
});

// What one knows a road by (landmarks.js): each draws something whole, stands
// on the ground, or lies on it as a square does, and costs no more than a street of houses.
test('each landmark stands on its ground, whole, and is not dear', () => {
  for (const l of LANDMARKS) {
    assert.ok(l.draw || l.dress, 'it draws, or dresses what the map has');
    if (!l.draw) continue;
    for (const detail of [0, 1]) {
      const { m, ctx } = ctxAt(detail), D = { P: ctx.pen(0, 0, 'near'), F: detail ? ctx.fit(0, 0, 100) : null };
      DRAW[l.draw](D, { ...l, x: 0, y: 0, ang: 0.4, z0: 100, rise: () => 100.3 });
      const { v, t } = m.all.near, z = v.map(p => p[2]);
      assert.ok(v.every(p => p.flat().every(Number.isFinite)), `${l.draw}: numbers`);
      const flat = l.draw === 'shell';
      assert.ok(Math.min(...z) <= (flat ? 100.4 : 100.3) && Math.max(...z) > (flat ? 100.3 : 103), `${l.draw}: from ${Math.min(...z)} to ${Math.max(...z)}`);
      assert.ok(t.length < 3000, `${l.draw}: ${t.length} triangles`);
    }
  }
});

// The barrier in the Oosterschelde: of what stands in the water the square
// ones in a row are its piers, each gate from one to the next once; one
// alone, or a long quay, is none.
test('the piers of a storm barrier are found by their row', () => {
  const row = [0, 45, 90, 135].map(y => [0, y, 1, 0, 4.9, 4.8]), alone = [900, 0, 1, 0, 4.9, 4.8], quay = [0, 180, 1, 0, 30, 4], piers = piersOf([...row, alone, quay]);
  assert.deepEqual([...piers.keys()], row);
  assert.deepEqual(row.map(o => piers.get(o)), [row[1], row[2], row[3], null]);
  const { m, ctx } = ctxAt(1);
  pier({ P: ctx.pen(0, 0, 'near'), F: ctx.fit(0, 0, 0) }, { x: 0, y: 0, l: 9.8, w: 9.6, ang: Math.PI / 2, z0: 0, zr: 8, side: 1, next: row[1] });
  // Between the pillars one looks through: no wall across the middle, from the road to the box.
  const { v, t } = m.all.near, across = t.filter(k => k.every(i => Math.abs(v[i][0]) < 1.6 && v[i][2] > 8.5 && v[i][2] < 13.5 && Math.abs(Math.abs(v[i][1]) - 2.6) > 0.7));
  assert.equal(across.length, 0);
  assert.ok(Math.max(...v.map(p => p[2])) > 26, 'its cylinders 19 m over the road');
  // Its stairs begin on its foot.
  const stairs = readBack(m.fits).filter(b => b.what === 'metal' && Math.abs(b.tilt % Math.PI) > 0.1), foot = Math.max(...v.map(p => p[2]).filter(z => z < 4 && z > 0.5));
  assert.ok(stairs.length >= 4 && Math.min(...stairs.map(b => b.z)) < foot + 2, `from ${Math.min(...stairs.map(b => b.z))} m, its foot at ${foot} m`);
});

// What we set along the footway of a town and in a field of ourselves
// (world/things.js's furnish) stands on the ground, no higher than a man.
test('the station of a lift is a hall one looks into at both ends, under a roof out over it', () => {
  const { m, ctx } = ctxAt(0);
  thing(ctx, 'aerialway_station', 0, 0, 5, 0, 0, 20, 0);
  const { v } = m.all.near, dark = v.filter(p => p[4].every(c => c < 40)), wide = z => Math.max(...v.filter(p => Math.abs(p[2] - z) < 0.01).map(p => p[0]));
  for (const e of [-1, 1]) assert.ok(dark.some(p => p[0] * e > 6 && p[2] > 9), `an opening at ${e}`);
  assert.ok(wide(5 + 5.95) > wide(5 + 5.5 - 4.4) + 0.5, 'its roof');
});

test('street furniture and bales stand on the ground', () => {
  for (const kind of ['waste_basket', 'planter', 'bench', 'post_box', 'bicycle_parking', 'bollard', 'bale']) {
    const { m, ctx } = ctxAt(1);
    thing(ctx, kind, 3, 4, 100, 0, 0, 10, 0.7);
    const all = readBack(m.fits), low = Math.min(...all.map(f => f.z)), high = Math.max(...all.map(f => f.z));
    assert.ok(all.length && low > 99 && low < 101 && high < 102, `${kind}: ${all.length} pieces from ${low} to ${high}`);
    assert.ok(all.every(f => Math.hypot(f.x - 3, f.y - 4) < 3), `${kind} stands where it is put`);
  }
});

// A tub of flowers is a round tub of earth with a low mound of plants in it (view/trees3d.js), that hangs over its rim but
// stands on no more than that, in one of a few colours; in winter the earth alone.
test('a tub is round, and what blooms in it are plants, not a box', () => {
  const tubs = Array.from({ length: 12 }, (_, i) => { const { m, ctx } = ctxAt(1); thing(ctx, 'planter', 3 + i, 4, 100, 0, 0, 10, 0.7); return m; });
  for (const m of tubs) {
    const all = readBack(m.fits), rim = Math.max(...all.map(f => f.z)), [p, ...more] = m.plants;
    assert.ok(all.length && all.every(f => f.kind === 'round' && f.what !== 'flowers'), all.map(f => `${f.kind} of ${f.what}`).join());
    assert.ok(p?.kind === 'blooms' && !more.length && Math.abs(p.z - rim) < 0.1, `${m.plants.length} in it, ${p?.z - rim} m over its rim`);
    const at = model('blooms'), wide = [], high = [];
    for (let i = 0; i < at.length; i += CORNER) { wide.push(p.size * Math.hypot(at[i], at[i + 1])); high.push(p.size * at[i + 2]); }
    assert.ok(Math.max(...wide) > 0.55 && Math.max(...wide) < 0.9, `${Math.max(...wide)} m out`);
    assert.ok(Math.max(...high) > 0.3 && Math.max(...high) < 0.6 && Math.min(...high) < -0.04 && Math.min(...high) > -0.35, `from ${Math.min(...high)} to ${Math.max(...high)} m`);
  }
  assert.ok(new Set(tubs.map(m => m.plants[0].c.join())).size > 2, 'in a few colours');
  const { m, ctx } = ctxAt(1, { blooms: false });
  thing(ctx, 'planter', 3, 4, 100, 0, 0, 10, 0.7);
  assert.ok(readBack(m.fits).length && !m.plants.length, 'none in winter');
});

test('a wind turbine among houses is a small one, where the map does not say how high it is', () => {
  const homes = Array.from({ length: 8 }, (_, i) => [90, 200 + i * 25, 10, 8, 0, 6.5, 'gabled', 'house']), at = (houses, ht) => {
    const all = corners(world({ z: () => 100, land: 0, houses, points: [['wind_turbine', 60, 300, ht]] }).s, 'near').filter(([x, y]) => Math.hypot(x - 60, y - 300) < 20);
    return Math.max(...all.map(v => v[2])) - 100;
  };
  assert.ok(at(homes) > 5 && at(homes) < 16, `${at(homes)} m`);
  assert.ok(at([]) > 60, 'in the open a tall one');
  assert.ok(at(homes, 100) > 50, 'as high as the map says');
});

test('what the map has on a beach as large as a street block is no house, but one of a size to be one is', () => {
  const built = (len, wid, more) => { const { W } = world({ z: () => 3, land: 5, houses: [[100, 300, len, wid, 0, 8, '', '', more]] }); return W.houses.kept; };
  assert.equal(built(120, 60), 0);
  assert.equal(built(30, 15), 1);
  assert.equal(built(120, 60, { h: 1 }), 1, 'of a height the map knows');
});

test('of the trees of the map those by a warm sea are palms', () => {
  const trees = Array.from({ length: 40 }, (_, i) => [30, 100 + i * 10]), palms = (land, style = 'rio') => {
    const { W } = world({ z: () => 3, style, country: 'BR', trees, land });
    return [...W.blocks.values()].reduce((n, b) => n + (b.trees.palm?.n || 0), 0);
  };
  assert.ok(palms(x => (x > 120 ? 9 : 5)) > 25, `${palms(x => (x > 120 ? 9 : 5))} by the sea`);
  assert.ok(palms(() => 5) < 15, `${palms(() => 5)} inland`);
});
