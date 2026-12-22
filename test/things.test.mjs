import test from 'node:test';
import assert from 'node:assert/strict';
import { FRONTS, FRONT_AT, Pen, area, earcut, house, thing, along } from '../web/js/engine/things.js';
import { MATERIALS } from '../web/js/engine/scenery.js';
import { country, region } from '../web/js/engine/looks.js';

// A mesh that keeps what is drawn in it: [x, y, z, its normal, its colour, its material, how open, its own first number] per vertex, triangles.
function meshes() {
  const all = {};
  const pen = (x, y, kind) => {
    const m = (all[kind] ||= { v: [], t: [], v_(...a) { return this.v.push(a) - 1; } });
    return new Pen({ v: (x2, y2, z, n, c, mat, ao, a) => m.v.push([x2, y2, z, n, c, mat, ao, a]) - 1, tri: (a, b, c) => m.t.push([a, b, c]) }, () => {});
  };
  return { all, pen };
}
const ctxAt = (detail, more = {}) => { const m = meshes(); return { m, ctx: { pen: m.pen, detail, region: region('nl'), land: country('NL'), glass: detail ? 220 : 0, fine: detail ? 120 : 0, furniture: detail ? 150 : 0, terrace: () => true, ...more } }; };
const top = mesh => Math.max(...mesh.v.map(v => v[2]));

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

test('a house near has windows and a door; at the low detail, or far off, none', () => {
  const h = { x: 0, y: 0, len: 10, wid: 8, ang: 0.3, roof: 'gabled', kind: 'house', z0: 0, wall: [200, 120, 90], roofC: [120, 60, 50], seed: 0.5, near: 40, street: [0, -1] };
  const low = ctxAt(0), normal = ctxAt(1), far = ctxAt(1);
  house(low.ctx, h);
  house(normal.ctx, h);
  house(far.ctx, { ...h, near: 400 });
  assert.equal(low.m.all.deco, undefined);
  assert.equal(far.m.all.deco, undefined);
  assert.ok(normal.m.all.deco.t.length > 40, `${normal.m.all.deco.t.length} triangles of windows and door`);
  // All of it on its walls: none further than a hand from the house.
  const R = Math.hypot(5, 4) + 0.4;
  for (const v of normal.m.all.deco.v) assert.ok(Math.hypot(v[0], v[1]) < R, `a window off the house at ${v[0].toFixed(1)}, ${v[1].toFixed(1)}`);
});

// What a house's walls and roof are made of, as drawn: [walls, roof], each
// the names of FRONTS on them ('plain': none) in order. Its region's
// colour `colour` and what that is made of, as scenery.js's coloursAt picks
// them; h: more of the house. Every face is of one material, and its normal
// is the way it faces, one way or the other.
function madeOf(style, h = {}, colour = 0) {
  const R = region(style), pickOf = (v, n) => (Array.isArray(v) ? v[colour % n] : v);
  const { m, ctx } = ctxAt(0, { region: R }), got = { walls: new Set(), roof: new Set() };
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
// brick, slate on the Moselle, an iron roof in Kigali plain. A material of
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
  assert.deepEqual(madeOf('rwanda'), ['plaster', 'plain'], 'an iron roof plain');
  assert.deepEqual(madeOf('nl', { more: { fm: 'stone', rm: 'slate' } }), ['stone', 'slate']);
  assert.deepEqual(madeOf('nl', { more: { fm: 'concrete', rm: 'metal' } }), ['plain', 'plain']);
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
