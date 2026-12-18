import test from 'node:test';
import assert from 'node:assert/strict';
import { kerbs, mainOf, rankOf, teeth } from '../web/js/engine/junction.js';

const near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what || ''} ${a} is not within ${by} of ${b}`);
const arm = (deg, w, more = {}) => ({ u: [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)], w, r: 4, most: 20, rank: 3, ...more });
const area = r => r.reduce((a, p, i) => { const q = r[(i + 1) % r.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;

// An arm of a road from (0, 0) at deg°, 40 m long and straight.
const line = deg => [[0, 0], [40 * Math.cos((deg * Math.PI) / 180), 40 * Math.sin((deg * Math.PI) / 180)]];
const kerbArm = (deg, w, r = 4) => ({ line: line(deg), w, r });

test('a T: a kerb in each corner, round and tangent to both edges, none along the straight side', () => {
  // A road east-west 6 m wide, a side road north 5 m wide, whose line has
  // the point where they meet twice, as a road that ends on ours does.
  const side = kerbArm(90, 2.5);
  const K = kerbs([kerbArm(0, 3), kerbArm(180, 3), { ...side, line: [[0, 0], ...side.line] }]);
  assert.deepEqual(K.kerbs.map(k => [k.i, k.j]), [[0, 2], [2, 1]]);
  const east = K.kerbs[0];
  assert.ok(area(east.ring) > 0, 'anticlockwise');
  near(east.ring[0][0], 2.5, 1e-9, 'from where their edges cross');
  near(east.ring[0][1], 3, 1e-9);
  // 4 m round the point 4 m out from that corner (2.5, 3).
  for (const [x, y] of east.ring.slice(1)) near(Math.hypot(x - 6.5, y - 7), 4, 1e-9, 'on its circle');
  near(east.t, 2.5 + 4, 1e-9, 'it leaves the through road this far out');
  near(east.s, 3 + 4, 1e-9, 'and the side road this far');
  // Each arm's throat: past its kerbs.
  near(K.throat[0], 6.5, 1e-9);
  near(K.throat[2], 7, 1e-9);
});

test('a sharp fork: the kerb no further out than REACH; side by side, none; a bend: on its inside only', () => {
  // Two arms 40° apart: their edges meet 8 m out, so the kerb is smaller,
  // to end 12 m out.
  const Y = kerbs([kerbArm(180, 3), kerbArm(20, 3), kerbArm(-20, 3)]);
  const fork = Y.kerbs.find(k => k.i === 2 && k.j === 1);
  near(Math.max(fork.t, fork.s), 12, 0.01, 'its reach, to a cm');
  // The radius of its arc, through three of its points.
  const [a, b, c] = [fork.ring[1], fork.ring[fork.ring.length >> 1], fork.ring.at(-1)], d = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
  assert.ok((d(a, b) * d(b, c) * d(c, a)) / (4 * Math.abs(area([a, b, c]))) < 4, 'a smaller radius than its arms\' 4 m');
  // Two arms 3° apart: their edges meet only far out, no kerb; round the
  // other side of them is the outside of a bend, none either.
  assert.equal(kerbs([kerbArm(0, 3), kerbArm(3, 3)]).kerbs.length, 0);
  // A bend of 60°: on its inside a kerb, on its outside none.
  const B = kerbs([kerbArm(180, 3), kerbArm(60, 3)]);
  assert.equal(B.kerbs.length, 1);
  assert.ok(B.kerbs[0].ring.slice(1).every(([, y]) => y > 0), 'on the inside');
});

test('an arm that bends: its kerb follows its way out as far as the kerb reaches', () => {
  // A side road north that bends east 5 m out: its way out over the kerb's
  // reach is turned, not as it is 8 m out.
  const bent = { line: [[0, 0], [0, 5], [30, 20]], w: 2.5, r: 4 };
  const K = kerbs([kerbArm(0, 3), kerbArm(180, 3), bent]);
  assert.ok(K.u[2][0] > 0.3, 'way out, 8 m along: turned east');
  assert.equal(K.kerbs.length, 2);
});

test('an arm that curves away: each kerb one ring, within its reach', () => {
  // Ours from the west, on round to the south in a quarter circle of 15 m;
  // a path north. Taken as far out as a kerb reaches, the corner between
  // the path and the curve turns into the outside of a bend.
  const curve = Array.from({ length: 10 }, (_, k) => { const a = (k / 9) * (Math.PI / 2); return [15 * Math.sin(a), 15 * Math.cos(a) - 15]; });
  const K = kerbs([{ line: [[0, 0], [-40, 0]], w: 1.6, r: 1.5 }, { line: curve, w: 1.6, r: 1.5 }, kerbArm(90, 0.8, 1.5)]);
  const cross = (a, b, c, d) => { const s = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])); return s(a, b, c) * s(a, b, d) < 0 && s(c, d, a) * s(c, d, b) < 0; };
  for (const { ring } of K.kerbs) {
    assert.ok(area(ring) > 0, 'anticlockwise');
    assert.ok(ring.every(([x, y]) => Math.hypot(x, y) < 12 + 1.6 + 1.5), 'within its reach');
    const n = ring.length, edges = ring.map((p, k) => [p, ring[(k + 1) % n]]);
    for (let a = 0; a < n; a++) for (let b = a + 2; b < n; b++) if (!(a === 0 && b === n - 1)) assert.ok(!cross(...edges[a], ...edges[b]), 'its edges do not cross');
  }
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
