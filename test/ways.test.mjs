import test from 'node:test';
import assert from 'node:assert/strict';
import { mainOf, rankOf } from '../web/js/engine/junction.js';
import { raise } from '../web/js/engine/scenery.js';
import { STRETCHES } from '../web/js/engine/stretches.js';
import { ALONG } from '../web/js/engine/world/levels.js';
import { packWorld } from '../web/js/engine/world/pack.js';
import { KX, LAT, LON, M, corners, near, over, top, world } from './small-world.mjs';

// The roads of the 3D world (web/js/engine/world/ways.js, ridden.js): which of
// them we ride changes nothing in how they look.
const J = [0, 300], ENDS = { S: [0, 0], N: [0, 600], E: [290, 300], W: [-290, 300] };
// A route from one end to another by the junction, a point every 10 m; with the class of each arm.
const ride = ([a, b], kinds) => {
  const pts = [], own = [];
  for (const [arm, back] of [[a, true], [b, false]]) {
    const [x, y] = ENDS[arm], l = Math.hypot(x - J[0], y - J[1]) - 20, n = Math.round(l / 10), line = Array.from({ length: n + 1 }, (_, i) => [J[0] + ((x - J[0]) * i * 10) / (l + 20), J[1] + ((y - J[1]) * i * 10) / (l + 20)]);
    for (const p of back ? line.reverse() : line.slice(1)) { pts.push(p); own.push([kinds[arm], null]); }
  }
  return { pts, own };
};
const built = (way, kinds, roads, more) => world({ z: () => 100, style: 'nl', country: 'NL', ...ride(way, kinds), roads, ...more });
const line = (k, ...at) => [k, null, at.map(a => (a === 'J' ? J : ENDS[a]))];
// The squares of 1 m, within R m of the junction, on which there is paint: by points along each piece of it.
function painted(s, R = 20) {
  const out = new Set(), c = corners(s, 'mark');
  for (let i = 0; i < c.length; i += 3) {
    const t = c.slice(i, i + 3), many = Math.ceil(Math.max(...t.map((p, k) => Math.hypot(p[0] - t[(k + 1) % 3][0], p[1] - t[(k + 1) % 3][1]))) / 0.25);
    for (let u = 0; u <= many; u++) for (let v = 0; v <= many - u; v++) {
      const [x, y] = [0, 1].map(k => (t[0][k] * u + t[1][k] * v + t[2][k] * (many - u - v)) / many - J[k]);
      if (Math.abs(x) < R && Math.abs(y) < R) out.add(`${Math.floor(x + 0.02)} ${Math.floor(y + 0.02)}`);
    }
  }
  return out;
}
const surface = s => { const out = new Map(); for (let x = -14.4; x < 15; x += 1.2) for (let y = -14.4; y < 15; y += 1.2) out.set(`${x.toFixed(1)} ${y.toFixed(1)}`, over(s, J[0] + x, J[1] + y)[0][1]); return out; };

test('a junction looks the same whichever way one rides through it: its lines, its asphalt, its main road', () => {
  for (const [what, kinds, roads, ways] of [
    ['a side street', { S: 'secondary', N: 'secondary', E: 'residential' }, [line('secondary', 'S', 'J', 'N'), line('residential', 'J', 'E')], ['SN', 'SE', 'EN']],
    ['two main roads', { S: 'secondary', N: 'secondary', E: 'secondary', W: 'secondary' }, [line('secondary', 'S', 'J', 'N'), line('secondary', 'J', 'E'), line('secondary', 'J', 'W')], ['SN', 'EW', 'WS']],
    ['a cycle path over a street', { S: 'residential', N: 'residential', E: 'cycleway', W: 'cycleway' }, [line('residential', 'S', 'J', 'N'), line('cycleway', 'E', 'J', 'W')], ['NS', 'WE', 'NE']],
    ['a footpath over a cycle path', { S: 'cycleway', N: 'cycleway', E: 'footway', W: 'footway' }, [['footway', 'paved', [ENDS.E, J, ENDS.W]], line('cycleway', 'S', 'J', 'N')], ['NS', 'EN']],
    ['a street that ends on a cycle path', { S: 'cycleway', N: 'cycleway', E: 'residential' }, [line('cycleway', 'S', 'J', 'N'), line('residential', 'J', 'E')], ['SN', 'SE']],
  ]) {
    let first = null;
    for (const way of ways) {
      const { s, W } = built(way, kinds, roads), paint = painted(s), top = surface(s), main = W.knots.find(k => Math.hypot(k.at[0] - J[0], k.at[1] - J[1]) < 1);
      assert.deepEqual(main.main.map(i => main.arms[i].way.r.k), [kinds.S, kinds.S], `${what}, ${way}: the road from south to north is the main road`);
      first ||= { paint, top };
      const other = [...paint, ...first.paint].filter(p => !paint.has(p) || !first.paint.has(p)), of = [...top].filter(([k, v]) => (v === 'asphalt') !== (first.top.get(k) === 'asphalt'));
      assert.ok(other.length <= 6 && (kinds.S === 'residential' || paint.size > 20), `${what}, ${way}: ${other.length} of ${paint.size} squares have paint one way only: ${other.slice(0, 5)}`);
      // Who turns may cut the corner a little wider than its kerb.
      assert.ok(of.length * 1.44 < 18, `${what}, ${way}: asphalt one way only on ${(of.length * 1.44).toFixed(1)} m²`);
      // And one rides on it, as high as we are.
      for (const p of W.road) if (Math.hypot(p.x - J[0], p.y - J[1]) < 30) for (const o of [-1, 0, 1]) {
        const [z, mat] = over(s, p.x + p.ca * o, p.y - p.sa * o)[0];
        assert.equal(mat, 'asphalt', `${what}, ${way}: ${o} m off the middle at ${p.d} m`);
        near(z, W.surface(p, o), 0.05, `${what}, ${way}, at ${p.d} m`);
      }
    }
  }
});

test('where the street and the one that ends on it are both finished the junction is the same, whichever comes first', () => {
  const kinds = { S: 'secondary', N: 'secondary', E: 'residential' }, roads = [line('secondary', 'S', 'J', 'N'), line('residential', 'J', 'E')];
  const main = built('SN', kinds, roads), side = world({ z: () => 100, pts: Array.from({ length: 30 }, (_, i) => [i * 10, J[1]]), k: 'residential' });
  const rides = [{ route: main.route, own: main.world.own }, { route: side.route, own: side.world.own, seed: 500 }], options = { detail: 1 };
  const [one, other] = [rides, [...rides].reverse()].map(list => raise(main.world, null, { ...options, rides: list }));
  const { mark: marks, close } = Object.fromEntries(['mark', 'close'].map(k => [k, [one, other].map(W => corners(packWorld(W), k))]));
  // Each of its own, with its own sides; the street begins beside the main road, and no piece of anything goes from the one to the other.
  assert.deepEqual(one.parts.map(({ n, to }) => [one.road[n].k, Math.round(one.road[to].d - one.road[n].d)]), [['secondary', 560], ['residential', 285]]);
  assert.ok(one.road.every((p, n) => one.between[n] || Math.abs(p.x - 100) > 30 || one.beside[n].every(Boolean)));
  for (let i = 0; i < close[0].length; i += 3) for (const k of [1, 2]) assert.ok(Math.hypot(close[0][i][0] - close[0][i + k][0], close[0][i][1] - close[0][i + k][1]) < 30);
  const sorted = c => c.map(p => p.map(v => v.toFixed(2)).join()).sort();
  assert.deepEqual(sorted(marks[0]), sorted(marks[1]), 'the same paint in the other order');
  const s = packWorld(one), paint = painted(s), was = painted(main.s), top = surface(s), before = surface(main.s);
  assert.ok([...paint, ...was].filter(p => !paint.has(p) || !was.has(p)).length <= 4, 'the paint as where only the main road is ours');
  assert.ok([...top].filter(([k, v]) => (v === 'asphalt') !== (before.get(k) === 'asphalt')).length * 1.44 < 6, 'and the asphalt');
  for (let m = 0; m < 40; m += 0.5) for (const o of [-1.5, 0, 1.5]) assert.equal(over(s, m, J[1] + o)[0]?.[1], 'asphalt', `${m} m into the street, ${o} m aside`);
});

test('a junction we turn at and later ride straight through is whole, and paved but once', () => {
  // Up to it and to the right, round the block, and through it.
  const way = [[0, 0], [0, 300], [200, 300], [200, 100], [0, 100], [0, 600]], roads = [line('secondary', 'S', 'J', 'N'), ['residential', null, [J, [200, 300], [200, 100], [0, 100]]]];
  const pts = way.flatMap((p, i) => { const q = way[i + 1], n = q && Math.hypot(q[0] - p[0], q[1] - p[1]) / 10; return q ? Array.from({ length: n }, (_, k) => [p[0] + ((q[0] - p[0]) * k) / n, p[1] + ((q[1] - p[1]) * k) / n]) : [p]; });
  const { s, W } = world({ z: () => 100, style: 'nl', country: 'NL', pts, own: pts.map(([x, y]) => [x < 1 && y !== 300 ? 'secondary' : 'residential', null]), roads });
  assert.ok(W.passes.size && [...W.passes.values()].some(l => l.length > 1 && l.some(p => p.on) && l.some(p => !p.on)), 'ridden through both ways');
  for (const p of W.road) if (Math.hypot(p.x, p.y - 300) < 40) for (const o of [-1, 0, 1]) {
    const [z, mat] = over(s, p.x + p.ca * o, p.y - p.sa * o)[0];
    assert.equal(mat, 'asphalt', `${o} m off the middle at ${p.d} m`);
    near(z, W.surface(p, o), 0.1, `${o} m off the middle at ${p.d} m`);
  }
});

test('no hole nor slit shows where our strip goes over into the paving, in a bend', () => {
  // A road that bends all the way, and a street off it that we take: where the strip stops it lies aslant to its line.
  const turn = 300, bend = y => 14 * Math.sin(y / 16), main = Array.from({ length: 61 }, (_, i) => [bend(i * 10), i * 10]), J = main[turn / 10];
  const pts = [...main.slice(0, turn / 10 + 1), ...Array.from({ length: 25 }, (_, i) => [J[0] + (i + 1) * 9.4, J[1] - (i + 1) * 3.4])];
  const { s, W } = world({ z: () => 100, style: 'nl', country: 'NL', pts, own: pts.map((_, i) => [i * 10 < turn ? 'secondary' : 'residential', null]),
    roads: [['secondary', null, main], ['residential', null, [J, pts.at(-1)]]] });
  assert.ok(W.bare.includes(1));
  let open = 0;
  for (let n = 1; n + 1 < W.road.length; n++) if (W.bare[n - 1] !== W.bare[n] || W.bare[n] !== W.bare[n + 1]) for (let t = 0; t < 1; t += 0.05) {
    const [p, q] = [W.road[n], W.road[n + 1]], hw = Math.min(p.q.w, q.q.w) / 2 - 0.1;
    for (let o = -hw; o < hw; o += 0.31) if (over(s, p.x + (q.x - p.x) * t + p.ca * o, p.y + (q.y - p.y) * t - p.sa * o)[0]?.[1] !== 'asphalt') open++;
  }
  assert.equal(open, 0, `${open} places with no asphalt`);
});

test('steps that the map has up to the middle of a road have no treads on it', () => {
  // On ours, and on a street beside it.
  const { s } = world({ z: x => 100 + 0.35 * Math.max(0, x - 3), style: 'nl', country: 'NL', roads: [['steps', null, [[0, 300], [20, 300]]], ['residential', 'paved', [[20, 100], [20, 500]]]] });
  for (const y of [299.6, 300, 300.4]) {
    for (let x = 0; x < 3; x += 0.25) assert.equal(over(s, x, y)[0][1], 'asphalt', `${x} m from our middle`);
    for (let x = 18; x < 22; x += 0.25) assert.equal(over(s, x, y)[0][1], 'asphalt', `at ${x} m, on the street`);
  }
  assert.ok([6, 8, 10, 12, 14].every(x => over(s, x, 300)[0][1] === 'slabs'), 'and they are there');
});

test('what photos show of a road holds for all of it, also where we have left it: its red lanes', () => {
  const kinds = { S: 'secondary', N: 'secondary', E: 'residential' }, roads = [line('secondary', 'S', 'J', 'N'), line('residential', 'J', 'E')];
  STRETCHES.t = [{ from: [LAT + 50 / M, LON], to: [LAT + 550 / M, LON], has: { red: true, edge: null } }];
  try {
    // The broken line along each lane, 1.7 m from the middle.
    const c = corners(built('SE', kinds, roads).s, 'mark'), on = (x, from, to) => c.some(p => Math.abs(p[0] - x) < 0.1 && p[1] > from && p[1] < to);
    for (const x of [-1.7, 1.7]) for (const y of [100, 200, 330, 380]) assert.ok(on(x, y, y + 10), `${x} m aside, ${y} m along`);
  } finally { delete STRETCHES.t; }
});

test('a road is laid in rows square to itself, and worn by its own wheels, whichever way it lies', () => {
  // Two streets at 30 degrees to the grid, one of setts and one of asphalt, a little way from ours.
  const u = [Math.sin(Math.PI / 6), Math.cos(Math.PI / 6)], street = (y, surf) => ['residential', surf, [[8, y], [8 + 60 * u[0], y + 60 * u[1]]]], at = 200;
  const { s } = world({ z: () => 100, style: 'nl', country: 'NL', roads: [street(at, 'paving_stones'), street(at + 120, 'asphalt')] });
  for (const y0 of [at, at + 120]) {
    let many = 0;
    for (let r = 0, { close } = s.runs; r < close.length; r += 3) for (let k = close[r + 1]; k < close[r + 1] + close[r + 2]; k += 3) {
      const v = [0, 1, 2].map(i => s.idx[k + i]), on = v.map(i => { const x = s.pos[i * 3] - 8, y = s.pos[i * 3 + 1] - y0; return [x * u[0] + y * u[1], x * u[1] - y * u[0]]; });
      if (!on.every(([m, o]) => m > 7 && m < 20 && Math.abs(o) < 2.45) || !v.every(i => s.mat[i * 4 + 3] === 4)) continue;
      many++;
      // Its corners as far aside, and as far along from each other, as they are.
      v.forEach((i, c) => {
        near((s.mat[i * 4 + 1] / 255 - 0.5) * 16, on[c][1], 0.04, 'aside');
        near(((s.mat[i * 4 + 2] - s.mat[v[0] * 4 + 2]) / 255) * ALONG, on[c][0] - on[0][0], 0.09, 'along');
      });
    }
    assert.ok(many > 40, `${many} pieces of the street at ${y0} m`);
  }
});

// Where there is no asphalt on ours, m along it: every 0.1 m where it goes over into the paving, in its middle.
const gaps = (s, W) => {
  const out = [];
  for (let n = 2; n + 2 < W.road.length; n++) if (W.bare[n - 1] !== W.bare[n + 2]) for (let t = 0; t < 1; t += 0.04) {
    const [p, q] = [W.road[n], W.road[n + 1]];
    if (over(s, p.x + (q.x - p.x) * t, p.y + (q.y - p.y) * t)[0]?.[1] !== 'asphalt') out.push(+(p.d + (q.d - p.d) * t).toFixed(1));
  }
  return out;
};

test('a road ridden there and back is whole where it goes over into the paving, wherever our samples lie the second time', () => {
  // We turn off it on the way out, come back on it further on, and ride it back: over the junction, its first strip and its first paving.
  const way = [[0, 0], [0, 303], [120, 303], [120, 400], [0, 400], [0, 1]], roads = [line('secondary', 'S', 'N'), ['residential', null, [[0, 303], [120, 303], [120, 400], [0, 400]]]];
  roads[0][2] = [[0, 0], [0, 303], [0, 400], [0, 600]];
  const pts = way.flatMap((p, i) => { const q = way[i + 1], l = q && Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.round(l / 10); return q ? Array.from({ length: n }, (_, k) => [p[0] + ((q[0] - p[0]) * k) / n, p[1] + ((q[1] - p[1]) * k) / n]) : [p]; });
  for (const more of [0, 0.9, 1.7]) { // so that the second time they lie elsewhere
    const { s, W } = world({ z: () => 100, style: 'nl', country: 'NL', pts: [[0, -more], ...pts.slice(1)], own: pts.map(([x]) => [x < 1 ? 'secondary' : 'residential', null]), roads });
    assert.ok(W.bare.some((b, n) => b && W.twice[n]) && W.twice.some((t, n) => t && !W.bare[n]), 'ridden twice, over both');
    assert.deepEqual(gaps(s, W), [], `begun ${more} m further back`);
  }
});

test('a short link on foot from the one road we ride to the next is no neck in ours', () => {
  const pts = Array.from({ length: 61 }, (_, i) => [0, i * 10]), roads = [['secondary', null, [[0, 0], [0, 300]]], ['footway', null, [[0, 300], [0, 316]]], ['residential', null, [[0, 316], [0, 600]]]];
  const { W } = world({ z: () => 100, style: 'nl', country: 'NL', pts, own: pts.map((_, i) => [i < 31 ? 'secondary' : i < 32 ? 'footway' : 'residential', null]), roads });
  assert.ok(Math.min(...W.road.map(p => p.q.w)) > 4, `${Math.min(...W.road.map(p => p.q.w))} m wide`);
});

test('where we turn off, the main road runs on with its lines, and ours is no strip over it', () => {
  const kinds = { S: 'secondary', N: 'secondary', E: 'residential' }, { W } = built('SE', kinds, [line('secondary', 'S', 'J', 'N'), line('residential', 'J', 'E')]);
  const bare = W.road.filter((_, n) => W.bare[n]).map(p => Math.hypot(p.x - J[0], p.y - J[1]));
  assert.ok(bare.length > 12 && Math.max(...bare) < 24, `${bare.length} samples, the last ${Math.max(...bare)} m off`);
  // Straight on along it nothing is left open, nor where a street comes to the outside of a hairpin of it.
  assert.ok(!built('SN', kinds, [line('secondary', 'S', 'J', 'N'), line('residential', 'J', 'E')]).W.bare.includes(1));
  const arm = (deg, rank, from) => ({ u: [Math.sin((deg * Math.PI) / 180), Math.cos((deg * Math.PI) / 180)], rank, from });
  assert.deepEqual(mainOf([arm(160, 4, -1), arm(200, 4, -1), arm(0, 3, -1)]), [0, 2], 'two carriageways side by side go on into one');
  assert.deepEqual(mainOf([arm(150, 4, 1), arm(210, 4, 0), arm(90, 1, -1)]), [0, 1], 'at a hairpin the road itself');
  assert.deepEqual(mainOf([arm(150, 3, 1), arm(210, 3, 0), arm(180, 3, -1)]), [0, 1], 'and where all are of one class');
  assert.equal(mainOf([arm(150, 3, -1), arm(210, 3, -1), arm(180, 3, -1)]), null);
  const [paved, loose] = ['paved', 'gravel'].map(surf => rankOf('cycleway', surf));
  assert.deepEqual(mainOf([arm(0, loose, 1), arm(180, loose, 0), arm(90, paved, -1), arm(200, paved, -1)]), [2, 3], 'of one class the paved road, also where it bends');
});

// A road of who explores, finished from the first of these points to the last, with one every 10 m or so between them.
const finished = (k, ...pts) => {
  const all = pts.flatMap((p, i) => {
    const q = pts[i - 1], n = i ? Math.round(Math.hypot(p[0] - q[0], p[1] - q[1]) / 10) : 0;
    return i ? Array.from({ length: n }, (_, j) => [0, 1].map(e => q[e] + ((p[e] - q[e]) * (j + 1)) / n)) : [p];
  }), n = all.length, to = all.reduce((m, p, i) => m + (i ? Math.hypot(p[0] - all[i - 1][0], p[1] - all[i - 1][1]) : 0), 0);
  const route = { n, step: to / (n - 1), total: to, loop: false, exact: true, lat: all.map(([, y]) => LAT + y / M), lon: all.map(([x]) => LON + x / KX), ele: all.map(() => 10) };
  return { route, own: all.map(() => [k, 'paved', false]), from: 0, to, seed: 0 };
};

// By the start in Kigali, both: the corner between a finished street and the one it ends on hung over the land, with a gap in it.
test('where a finished street ends at the bend of another, that one has its sides on, over what falls away between the two', () => {
  const u = [60 / Math.hypot(60, 120), 120 / Math.hypot(60, 120)], main = [[-200, 300], [0, 300], [0, 100]], street = [[u[0] * 103, 300 + u[1] * 103], [1.5, 302.7]];
  const { world: w } = world({ z: x => 10 - 0.2 * Math.max(0, x), roads: [['residential', 'paved', main], ['residential', 'unpaved', [street[0], [0, 300]]]], own: null });
  const W = raise(w, null, { detail: 1, rides: [main, street].map(pts => finished('residential', ...pts)) }), [{ n, to }, { to: end }] = W.parts;
  assert.ok(Math.hypot(W.road[end].x, W.road[end].y - 300) < 4, 'the street comes up to it');
  for (let k = n; k <= to; k++) assert.ok(W.beside[k][0] && W.beside[k][1], `no side at ${W.road[k].x.toFixed(0)}, ${W.road[k].y.toFixed(0)}`);
});

test('a street finished up to a junction, that passes it a little aside, is paved up to it', () => {
  const main = [[-200, 300], [0, 300], [0, 100]], { world: w } = world({ z: () => 10, roads: [['residential', 'paved', main], ['service', 'unpaved', [[0, 400], [0, 300]]]], own: null });
  const s = packWorld(raise(w, null, { detail: 1, rides: [finished('residential', ...main), finished('service', [1.7, 400], [1.7, 312], [3.8, 298.5])] }));
  for (const [x, y] of [[1, 302], [1, 302.5], [1, 303]]) assert.match(top(s, x, y)[1], /asphalt|dirt/, `at ${x}, ${y}`);
});
