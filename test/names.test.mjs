// Where one is on the road, in a word (engine/names.js): a village at its
// sign and a hairpin with its number, for a moment, on the way there alone.
import assert from 'node:assert/strict';
import test from 'node:test';
import { nameAt, names } from '../web/js/engine/names.js';
import { build, unpack } from '../web/js/engine/route.js';
import { climbOf, hairpins, numbered } from '../web/js/engine/world/line.js';
import { ROADS } from './roads.mjs';

const road = id => unpack(ROADS.find(r => r.id === id));

test('up the Alpe: bend 21 to 1 as their boards count them, none on the run-in or the way down, Huez on the way', () => {
  const r = road('huez'), list = names(r);
  assert.deepEqual(list.filter(n => n.bend).map(n => n.bend), Array.from({ length: 21 }, (_, i) => 21 - i));
  const huez = list.find(n => n.name === 'Huez');
  assert.equal(nameAt(list, r, huez.at + 5), huez);
  assert.equal(nameAt(list, r, huez.at - 5), undefined, 'not before its sign');
  assert.equal(nameAt(list, r, huez.at + 200), undefined, 'and not for long');
  const up = road('bedoin'), all = names(up), village = all.find(n => n.name === 'Bédoin');
  assert.equal(nameAt(all, up, village.at + 5), village);
  assert.equal(nameAt(all, up, 2 * up.total - village.at - 5), undefined, 'nor on the way back down');
  // Counted from the foot where the boards are.
  assert.equal(names(road('vrsic')).find(n => n.bend).bend, 1);
});

test('round a loop each village again on each lap; no names without a road, nor of a GPX with none', () => {
  const r = road('zevenheuvelen'), list = names(r), beek = list.find(n => n.name === 'Beek');
  assert.ok(beek && list.every(n => !n.bend));
  for (const lap of [0, 1]) assert.equal(nameAt(list, r, lap * r.total + beek.at + 10), beek);
  assert.deepEqual([names(null), names({ ...r, around: undefined })], [[], []]);
});

// Out over the flat, up with four hairpins, and down the other side with four more.
test('the boards of a climb stand along the climb, not on the way to it or down from it', () => {
  const pts = [[45, 6, 700]], go = (km, dir, rise) => { for (let i = 0; i < km * 100; i++) { const [a, o, z] = pts.at(-1); pts.push([a + (Math.cos(dir) * 10) / 111195, o + (Math.sin(dir) * 10) / 78630, z + rise / 100]); } };
  go(3, 0, 0);
  for (const rise of [80, -80]) for (let k = 0; k < 5; k++) go(1, k % 2 ? 3.1 : 0.1, rise);
  const r = build('Berg', pts.map(([lat, lon, ele]) => ({ lat, lon, ele })), { smooth: 50 }), [foot, top] = climbOf(r);
  assert.ok(Math.abs(foot - 3000) < 700 && Math.abs(top - 8000) < 200, `from ${foot} to ${top} m`);
  assert.ok(hairpins(r).length >= 8, 'as many on both sides');
  assert.deepEqual(numbered(r).map(b => [b.n, Math.round(b.d / 1000)]), [[4, 4], [3, 5], [2, 6], [1, 7]]);
});
