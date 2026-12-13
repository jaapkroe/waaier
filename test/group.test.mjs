import test from 'node:test';
import assert from 'node:assert/strict';
import { PEERS, peers, pick } from '../web/js/engine/mesh.js';

const ids = n => Array.from({ length: n }, (_, i) => 'r' + i);
// Each two agree: a connects to b when b connects to a.
const agreed = (all, o) => {
  const of = Object.fromEntries(all.map(id => [id, peers(all, id, o)]));
  for (const a of all) for (const b of of[a]) assert.ok(of[b].has(a), `${a} calls ${b}, not back`);
  return of;
};

test('up to nine in a call, everyone calls everyone', () => {
  const all = ids(PEERS + 1);
  const of = agreed(all, { coach: 'r4' });
  for (const id of all) assert.equal(of[id].size, PEERS);
});

test('more: the coach first, then the first in the room; nobody past eight but the coach', () => {
  const all = ids(14);
  const of = agreed(all, { coach: 'r3' });
  assert.equal(of.r3.size, 13, 'the coach is heard by all');
  for (const id of all.filter(x => x !== 'r3')) {
    assert.ok(of[id].has('r3'), `${id} has the coach`);
    assert.ok(of[id].size <= PEERS, `${id}: ${of[id].size}`);
  }
  assert.deepEqual([...of.r0].sort(), ['r1', 'r2', 'r3', 'r4', 'r5', 'r6', 'r7', 'r8']);
  assert.deepEqual([...of.r13], ['r3'], 'the last in: only the coach');
});

test('on the road, those nearest each other', () => {
  const all = ids(2 * PEERS + 1);
  // Two bunches, 500 m apart, and the coach who does not ride.
  const at = id => (id === 'r0' ? undefined : (+id.slice(1) % 2) * 500 + +id.slice(1));
  const of = agreed(all, { coach: 'r0', at });
  for (const id of all.slice(1)) {
    assert.ok(of[id].has('r0'));
    for (const o of of[id]) if (o !== 'r0') assert.equal(+o.slice(1) % 2, +id.slice(1) % 2, `${id} and ${o} ride in one bunch`);
  }
  assert.equal(pick(all, 'r5', { coach: 'r0', at }).size, PEERS);
  // More than the coach picks: the last in miss the coach too.
  const more = ids(20);
  assert.equal(peers(more, 'r0', { coach: 'r0', at }).size, 2 * PEERS);
  assert.ok(!peers(more, 'r19', { coach: 'r0', at }).has('r0'));
});
