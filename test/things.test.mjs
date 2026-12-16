import test from 'node:test';
import assert from 'node:assert/strict';
import { Pen, area, earcut, house, thing, along } from '../web/js/engine/things.js';
import { country, region } from '../web/js/engine/looks.js';

// A mesh that keeps what is drawn in it: [x, y, z] per vertex, triangles.
function meshes() {
  const all = {};
  const pen = (x, y, kind) => {
    const m = (all[kind] ||= { v: [], t: [], v_(...a) { return this.v.push(a) - 1; } });
    return new Pen({ v: (x2, y2, z, r, g, b) => m.v.push([x2, y2, z, r, g, b]) - 1, tri: (a, b, c) => m.t.push([a, b, c]) }, () => {}, () => 1);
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
});
