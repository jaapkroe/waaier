// What the map does not say of a road (stretches.js): by place on earth, so
// on every route that rides there, whichever way and however long its run-in.
import test from 'node:test';
import assert from 'node:assert/strict';
import { unpack } from '../web/js/engine/route.js';
import { STRETCHES, hintsOf, stretchesOn } from '../web/js/engine/stretches.js';
import { SURFACES } from '../web/js/engine/world/classes.js';
import { KIND } from '../web/js/engine/world/kinds.js';
import { CLASS } from '../web/js/engine/world/land.js';
import { ROADS } from './roads.mjs';

const M = 111195, LAT = 45, LON = 6;
// A route through these places, [m east, m north] of (LAT, LON), a point every 10 m.
function through(...way) {
  const pts = [way[0]];
  for (let i = 1; i < way.length; i++) {
    const [[a, b], [c, d]] = [way[i - 1], way[i]], k = Math.round(Math.hypot(c - a, d - b) / 10);
    for (let j = 1; j <= k; j++) pts.push([a + ((c - a) * j) / k, b + ((d - b) * j) / k]);
  }
  const [lat, lon] = [pts.map(p => LAT + p[1] / M), pts.map(p => LON + p[0] / M / Math.cos((LAT * Math.PI) / 180))];
  return { n: pts.length, step: 10, total: (pts.length - 1) * 10, lat, lon };
}
const place = (x, y) => [LAT + y / M, LON + x / M / Math.cos((LAT * Math.PI) / 180)];
// What such a route has of these, [from, to, what], in m to the nearest ten.
function on(route, ...list) {
  const all = Object.entries(STRETCHES);
  for (const [k] of all) delete STRETCHES[k];
  STRETCHES.t = list;
  try { return stretchesOn(route).map(([a, b, has]) => [Math.round(a / 10) * 10, Math.round(b / 10) * 10, has]); } finally { delete STRETCHES.t; Object.assign(STRETCHES, Object.fromEntries(all)); }
}

test('a stretch lies along its line, whatever comes before it; ridden the other way its left is its right', () => {
  const has = { banks: [4, 0], dike: [0, 6], open: 1, rail: { of: 'wall', side: -1 } }, back = { banks: [0, 4], dike: [6, 0], open: -1, rail: { of: 'wall', side: 1 } };
  const bend = { from: place(0, 200), via: [place(0, 500)], to: place(300, 500), has };
  assert.deepEqual(on(through([0, 0], [0, 500], [600, 500]), bend), [[200, 800, has]]);
  assert.deepEqual(on(through([-1000, 0], [0, 0], [0, 500], [600, 500]), bend), [[1200, 1800, has]], 'a longer run-in');
  assert.deepEqual(on(through([600, 500], [0, 500], [0, 0]), bend), [[300, 900, back]], 'the other way');
  assert.deepEqual(on(through([0, 0], [0, 500], [200, 500], [0, 500], [0, 0]), bend), [[200, 700, has], [700, 1200, back]], 'there and back');
  assert.deepEqual(on(through([400, 300], [150, 300], [150, 500], [600, 500]), bend).map(([a, b]) => [a, b]), [[440, 600]], 'joined halfway, from a corner before it');
});

test('a road that only crosses a stretch, or comes by it, does not have it', () => {
  const line = { from: place(0, 0), to: place(0, 1000), has: { red: true } };
  assert.deepEqual(on(through([-500, 400], [500, 400]), line), []);
  assert.deepEqual(on(through([500, 0], [10, 500], [500, 1000]), line), []);
  assert.deepEqual(on(through([20, 0], [20, 1000]), line), [], 'the road beside it');
  assert.deepEqual(on(through([8, 0], [8, 1000]), line), [[0, Infinity, { red: true }]], 'a GPS some metres off it');
});

test('round a place all our road has it, the later over the earlier', () => {
  const list = [{ at: place(0, 500), r: 300, has: { mid: null, kerb: false } }, { from: place(0, 400), to: place(0, 600), has: { mid: {}, red: true } }];
  const got = on(through([0, 0], [0, 1000]), ...list), hints = hintsOf(got);
  assert.deepEqual(got.map(([a, b]) => [a, b]), [[200, 800], [400, 600]]);
  assert.deepEqual([100, 300, 500, 900].map(d => hints(d)), [{}, { mid: null, kerb: false }, { mid: {}, kerb: false, red: true }, {}]);
  assert.equal(hints(300), hints(700), 'the same object wherever it has the same');
});

// A hint nobody rides past is a wrong place, or of a route that went.
test('each stretch has a place that a route of ours rides, and what the build reads', () => {
  const colour = v => /^#[0-9a-f]{6}$/.test(v), line = v => v === null || ((!v.c || colour(v.c)) && (!v.dash || (v.dash[0] > 0 && v.dash[1] > v.dash[0])));
  const valid = { mid: line, edge: line, red: v => v === true, path: colour, kerb: v => v === false, paving: v => v === 'slabs', open: v => [-1, 0, 1].includes(v), lamps: v => v === true, track: v => [-1, 1].includes(v), rows: ([of, gap]) => Object.keys(of).every(k => KIND[k]) && gap > 3, bare: v => v in CLASS,
    banks: v => v.length === 2 && v.every(h => h >= 0 && h < 8), dike: v => v.length === 2 && v.every(h => h >= 0 && h < 9), cut: v => v.wall >= 0 && v.rock >= 0 && v.wall + v.rock <= 1,
    roof: v => ['gallery', 'rock'].includes(v.of) && [-1, 1].includes(v.side),
    rail: v => !Object.keys(v).length || ['beam', 'double', 'tubes', 'bars', 'logs', 'barrier', 'wall', 'stones'].includes(v.of) && (['wall', 'stones'].includes(v.of) || colour(v.c)),
    surface: v => v === '' || SURFACES.includes(v), posts: v => colour(v.c) && (!v.band || colour(v.band)) && v.high > 0.5 && v.every > 2 };
  const routes = ROADS.map(unpack), names = new Map(Object.entries(STRETCHES).flatMap(([id, list]) => list.map((s, i) => [s, `${id} ${i}`])));
  for (const [s, name] of names) {
    const { at, r, from, to, via, has, ...more } = s;
    assert.ok(at ? r > 0 && !from && !to && !via : from && to && !r, `${name}: its place`);
    assert.deepEqual(more, {}, name);
    // Of a place all round no left or right.
    if (at) assert.ok(![has.rail, has.edge, has.roof].some(v => v?.side) && !has.open && !has.track && [has.banks, has.dike].every(v => !v || v[0] === v[1]), `${name}: a side, of no way`);
    for (const [k, w] of Object.entries(has)) assert.ok(valid[k]?.(w), `${name}: ${k}`);
  }
  const all = Object.entries(STRETCHES), ridden = new Set();
  for (const [k] of all) delete STRETCHES[k];
  try { for (const [s, name] of names) { STRETCHES.t = [s]; if (routes.some(r => stretchesOn(r).length)) ridden.add(name); } } finally { delete STRETCHES.t; Object.assign(STRETCHES, Object.fromEntries(all)); }
  assert.deepEqual([...names.values()].filter(n => !ridden.has(n)), []);
});
