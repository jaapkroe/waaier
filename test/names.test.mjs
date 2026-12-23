// Where one is on the road, in a word (engine/names.js): a village at its
// sign and a hairpin with its number, for a moment, on the way there alone.
import assert from 'node:assert/strict';
import test from 'node:test';
import { nameAt, names } from '../web/js/engine/names.js';
import { unpack } from '../web/js/engine/route.js';
import { ROADS } from './roads.mjs';

const road = id => unpack(ROADS.find(r => r.id === id));

test('up the Alpe: bend 21 to 1 as their boards count them, Huez on the way', () => {
  const r = road('alpe'), list = names(r);
  assert.deepEqual(list.filter(n => n.bend).map(n => n.bend), Array.from({ length: 21 }, (_, i) => 21 - i));
  const huez = list.find(n => n.name === 'Huez');
  assert.equal(nameAt(list, r, huez.at + 5), huez);
  assert.equal(nameAt(list, r, huez.at - 5), undefined, 'not before its sign');
  assert.equal(nameAt(list, r, huez.at + 200), undefined, 'and not for long');
  assert.equal(nameAt(list, r, 2 * r.total - huez.at - 5), undefined, 'nor on the way back down');
  // Counted from the foot where the boards are.
  assert.equal(names(road('vrsic')).find(n => n.bend).bend, 1);
});

test('round a loop each village again on each lap; no names without a road, nor of a GPX with none', () => {
  const r = road('zevenheuvelen'), list = names(r), beek = list.find(n => n.name === 'Beek');
  assert.ok(beek && list.every(n => !n.bend));
  for (const lap of [0, 1]) assert.equal(nameAt(list, r, lap * r.total + beek.at + 10), beek);
  assert.deepEqual([names(null), names({ ...r, around: undefined })], [[], []]);
});
