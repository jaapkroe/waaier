import test from 'node:test';
import assert from 'node:assert/strict';
import { mainOf, merged, outline, rankOf, teeth } from '../web/js/engine/junction.js';

const near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what || ''} ${a} is not within ${by} of ${b}`);
const arm = (deg, w, more = {}) => ({ u: [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)], w, r: 4, most: 20, rank: 3, ...more });
const area = r => r.reduce((a, p, i) => { const q = r[(i + 1) % r.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
const covered = J => J.tris.reduce((a, [i, j, k]) => a + Math.abs(area([J.ring[i], J.ring[j], J.ring[k]])), 0);

test('a T: one piece, its kerbs round, each arm beginning past them', () => {
  // A road east-west 6 m wide, a side road north 5 m wide.
  const J = outline([arm(0, 3), arm(180, 3), arm(90, 2.5)]);
  assert.ok(area(J.ring) > 0, 'anticlockwise');
  near(covered(J), area(J.ring), 1e-6, 'its triangles cover it once');
  // The through road's arms begin past the kerb: the side road's half width
  // and the kerb's radius; the side road's past ours and its kerb.
  near(J.throat[0], 2.5 + 4, 1e-9, 'east');
  near(J.throat[1], 2.5 + 4, 1e-9, 'west');
  near(J.throat[2], 3 + 4, 1e-9, 'north');
  // The kerb between east and north: 4 m round the point 4 m out from both
  // edges' corner (2.5, 3); straight on along the south side, no kerb.
  const kerb = J.ring.filter(([x, y]) => x > 2.5 && x < 6.5 && y > 3 && y < 7);
  assert.ok(kerb.length >= 3, 'points on the kerb');
  for (const [x, y] of kerb) near(Math.hypot(x - 6.5, y - 7), 4, 1e-9, 'on its circle');
  assert.ok(J.ring.every(([, y]) => y >= -3 - 1e-9), 'nothing south of the road');
  assert.deepEqual(J.corners.map(c => [c.i, c.j]), [[0, 2], [2, 1], [1, 0]]);
});

test('a crossing of four, a Y, a bend: closed, and no arm past its room', () => {
  const X = outline([0, 90, 180, 270].map(d => arm(d, 3)));
  for (const t of X.throat) near(t, 7, 1e-9);
  near(covered(X), area(X.ring), 1e-6);
  // A fork of two arms 25° apart: their edges meet far out, so their kerb
  // is no rounder than their room allows, and they stop at it.
  const Y = outline([arm(180, 3), arm(10, 3, { most: 12 }), arm(-15, 3, { most: 12 })]);
  assert.ok(Y.throat.every(t => Number.isFinite(t) && t <= 20), JSON.stringify(Y.throat));
  near(Y.throat[1], 12, 1e-9, 'the fork stops at its room');
  near(covered(Y), area(Y.ring), 1e-6);
  // A short path 18° beside a long road: their ends do not cross, so no
  // point of it reaches out where they would.
  const P = outline([arm(180, 3.2), arm(0, 3.2), arm(83, 2.5), arm(101, 1.2, { most: 2.5 }), arm(-78, 1.2, { most: 2.3 })]);
  assert.ok(P.ring.every(([x, y]) => Math.hypot(x, y) < 20 + 3.2), JSON.stringify(P.ring));
  // Two arms that turn 120°: round on the outside, a kerb on the inside.
  const B = outline([arm(180, 3), arm(60, 3)]);
  near(covered(B), area(B.ring), 1e-6);
  const outside = B.ring.filter(([x, y]) => Math.hypot(x, y) < 3.01 && y < 0);
  assert.ok(outside.length >= 3 && outside.every(([x, y]) => Math.abs(Math.hypot(x, y) - 3) < 1e-9), 'the outside round about the middle');
});

test('the main road: the highest class through, one road before a straighter pair, else the straighter', () => {
  const ranked = (deg, rank, more) => arm(deg, 3, { rank, ...more });
  // A side road of a higher class at right angles is no pair with either.
  assert.deepEqual(mainOf([ranked(0, 3), ranked(180, 3), ranked(90, 5)]), [0, 1]);
  // Of two pairs, the higher class.
  assert.deepEqual(mainOf([ranked(0, 3), ranked(175, 3), ranked(-130, 5), ranked(50, 5)]), [2, 3]);
  // Equals: the straighter; but a road that runs on from another (it ran
  // along it before the junction) is the main road, straight or not, also
  // where the straighter pair is a class higher on one side.
  assert.deepEqual(mainOf([ranked(0, 3), ranked(170, 3), ranked(-135, 3)]), [0, 1]);
  assert.deepEqual(mainOf([ranked(0, 3), ranked(170, 3), ranked(-135, 3, { from: 0 })]), [0, 2]);
  assert.deepEqual(mainOf([ranked(0, 3), ranked(170, 4), ranked(-135, 3, { from: 0 })]), [0, 2]);
  // Of three arms two always run on, more or less; a hairpin has none.
  assert.equal(mainOf([ranked(0, 3), ranked(60, 3)]), null);
  assert.ok(rankOf('primary') > rankOf('secondary') && rankOf('secondary') > rankOf('residential') && rankOf('residential') > rankOf('cycleway'));
});

test('giving way: teeth pointing into the junction, over the half that comes in', () => {
  const right = teeth(3, 6), left = teeth(3, 6, -1), narrow = teeth(1.5, 4);
  for (const t of [...right, ...left, ...narrow]) {
    assert.ok(t[1][0] < t[0][0] && t[1][0] < t[2][0], 'the point inward');
    assert.ok(area(t) < 0, 'turned as the road’s other faces are');
  }
  assert.ok(right.length >= 4 && right.every(t => t.every(([, y]) => y >= 0 && y <= 3)), 'keeping right: the left half of the arm out, the right of who comes in');
  assert.ok(left.every(t => t.every(([, y]) => y <= 0 && y >= -3)), 'keeping left: the other half');
  assert.ok(narrow.some(t => t[0][1] < 0) && narrow.some(t => t[2][1] > 0), 'a narrow arm across all of it');
  assert.ok(right.every(t => t.every(([x]) => x >= 6)), 'past the throat');
});

test('two arms within 20° of each other are one, as wide as both, with both their parts', () => {
  // A dual carriageway's two halves 12° apart and a cycle path at right angles.
  const out = merged([arm(180, 3, { ours: true }), arm(0, 3, { ours: true }), arm(84, 3.2, { rank: 5, parts: ['a'] }), arm(96, 3.2, { rank: 5, parts: ['b'] }),
    arm(-90, 1.2, { rank: 1, parts: ['c'] })]);
  assert.equal(out.length, 4);
  const one = out.find(a => a.parts.length === 2);
  assert.deepEqual(one.parts, ['a', 'b']);
  near(Math.atan2(one.u[1], one.u[0]), Math.PI / 2, 1e-9, 'between them');
  near(one.w, Math.sin((6 * Math.PI) / 180) * 8 + 3.2, 1e-9, 'as wide as both reach 8 m out');
  assert.equal(one.rank, 5);
  // Ours stay, however near.
  assert.equal(merged([arm(0, 3, { ours: true }), arm(5, 3, { parts: ['x'] })]).length, 2);
});
