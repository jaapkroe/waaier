import test from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../web/js/engine/scenery.js';
import { farOf } from '../web/js/engine/world/crop.js';
import * as R from '../web/js/engine/route.js';

// The world of a long route in pieces (docs/world3d.md, "A world in pieces"),
// on roads and land made here.
const M = 111195.08, LAT = 52, LON = 5, KX = M * Math.cos((LAT * Math.PI) / 180);
const road = pts => R.build('t', pts.map(([x, y]) => ({ lat: LAT + y / M, lon: LON + x / KX, ele: 10 })));
const spans = (route, n) => Array.from({ length: n }, (_, k) => ({ from: (k * route.total) / n, to: ((k + 1) * route.total) / n }));
const xy = (route, i) => [(route.lon[i] - LON) * KX, (route.lat[i] - LAT) * M];
// Up and down, `legs` of `long` m, `apart` m between them.
const snake = (legs, long, apart) => road(Array.from({ length: legs }, (_, k) => Array.from({ length: long / 10 + 1 }, (_, i) => [k * apart, k % 2 ? long - i * 10 : i * 10])).flat());

// Three laps of a square of 1 km a side, in pieces of 1 km: what lies by a
// road ridden again is the first lap's, as the road is, and a ride on the
// third lap holds the first lap's piece there and the third's own. A road
// that comes by no place twice: the piece there, the next and the one before.
test('a road ridden again is the first time\'s, and held there', () => {
  const lap = Array.from({ length: 400 }, (_, i) => { const s = Math.floor(i / 100), t = (i % 100) * 10; return [[t, 0], [1000, t], [1000 - t, 1000], [0, 1000 - t]][s]; });
  const laps = road([...lap, ...lap, ...lap, lap[0]]), L = laps.total / 3, first = S.firstTime(laps);
  for (let i = Math.ceil((2 * L) / laps.step); i < laps.n; i++) {
    const [x, y] = xy(laps, i), [a, b] = xy(laps, first[i]);
    assert.ok(first[i] * laps.step < L && Math.hypot(x - a, y - b) <= 15, `point ${i} of the third lap: the first time ${first[i]}`);
  }
  // 100 m out from the middle of the square's south side: the first lap's.
  const near = S.nearestD(laps, LAT, LON);
  assert.ok(Math.abs(near(500, -100) - 500) < 15, `${near(500, -100)}`);
  assert.equal(S.nearestD(laps, LAT, LON, [[2 * L, laps.total]])(500, -100), -1, 'the third lap has no land of its own');
  const pieces = spans(laps, 12), held = new S.Held(pieces, laps), of = d => pieces.findIndex(p => d < p.to), h = held.at(2 * L + 1500);
  assert.deepEqual([h.at, h.own], [of(1500), of(2 * L + 1500)], 'under the rider: the first lap\'s piece, and the third\'s own road');
  assert.ok([of(2500), of(500)].every(k => h.want.includes(k)), 'and those round the first\'s');
  assert.ok(held.with[of(L - 100)].includes(0), 'at the end of a lap the next one\'s start, the first piece');
  // On a lap that runs on into itself what lies behind the start comes before what is a piece ahead; so does it for who stands behind it.
  const round = road(Array.from({ length: 1201 }, (_, i) => [2000 * Math.sin((i * Math.PI) / 600), 2000 * Math.cos((i * Math.PI) / 600)])), ring = new S.Held(spans(round, 6), round);
  assert.deepEqual(ring.at(20).want.slice(0, 3), [0, 5, 1]);
  assert.equal(ring.at(-20).at, 5);
  const line = snake(1, 12000, 0);
  assert.deepEqual(new S.Held(spans(line, 12), line).at(2500), { at: 2, own: 2, want: [2, 3, 1] });
});

// Which point lies nearest is looked for among the few of a square that can: the same as among all of them, of the route or of some stretches
// of it, close by (every point) and far off (one every 200 m). And a box has something of a stretch wherever a place in it is nearest to it.
test('the point of the route nearest a place is found as among all of them', () => {
  const route = snake(3, 6000, 250), { n, step } = route, P = Array.from({ length: n }, (_, i) => xy(route, i)), first = S.firstTime(route);
  let seed = 11;
  const chance = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff, whole = [0, route.total], some = [[2000, 4500], [9000, 11000]];
  for (const spans of [[whole], some]) {
    const near = S.nearestD(route, LAT, LON, spans), counts = i => first[i] === i && spans.some(([a, b]) => i * step >= a && (i * step < b || b >= route.total));
    const least = (x, y, every) => {
      let best = Infinity, at = -1;
      for (let i = 0; i < n; i += every) if (counts(i)) { const d = Math.hypot(P[i][0] - x, P[i][1] - y); if (d < best - 1e-6) { best = d; at = i; } }
      return [best, at * step];
    };
    for (let k = 0; k < 1500; k++) {
      const wide = k % 3 ? 400 : 9000, [px, py] = P[Math.floor(chance() * n)], x = px + (chance() - 0.5) * wide, y = py + (chance() - 0.5) * wide;
      let [d, at] = least(x, y, 1);
      if (d > 1200) [d, at] = least(x, y, Math.round(200 / step));
      const got = near(x, y), [gx, gy] = P[Math.round(got / step)];
      assert.ok(got === at || Math.abs(Math.hypot(gx - x, gy - y) - d) < 1e-6, `${x.toFixed()}, ${y.toFixed()}: ${got} for ${at}`);
      const on = d => d >= 2000 && d < 4500, box = [x - 90, y - 90, x + 90, y + 90];
      if (on(got)) assert.ok(near.any(box, on), `${x.toFixed()}, ${y.toFixed()}: its box has it`);
    }
    if (spans[0] === whole) assert.ok(!near.any([-3000, -100, -2800, 100], d => d >= 2000 && d < 4500), 'and one beside its start has not');
  }
});

// Out and back over another road 300 m off: round the rider each place is
// drawn by one of the pieces held, those of the other road too, and by no other.
test('round the rider all is drawn, and once', () => {
  const route = snake(2, 14000, 300), held = new S.Held(spans(route, 6), route), world = { lat0: LAT, lon0: LON, near: { inside: () => true } };
  const draws = held.pieces.map((_, k) => { const { span, beside, held: its } = held.share(k); return S.shareOf(world, route, span, beside, its); });
  for (let d = 0; d < route.total; d += 370) {
    const [x, y] = xy(route, Math.round(d / route.step)), { want } = held.at(d);
    assert.ok(want.length <= 5);
    for (let a = -600; a <= 600; a += 60) for (let b = -600; b <= 600; b += 60) {
      const n = want.filter(k => draws[k].mine(x + a, y + b)).length;
      assert.equal(n, 1, `${Math.round(d)} m, ${a} m east and ${b} north: drawn ${n} times`);
    }
    assert.equal(want.filter(k => draws[k].ours(d)).length, 1, 'the road under the rider');
  }
});

// A lap of 12.6 km: one stretch has all from behind who waits for the start to well past the line, so the start waits for no second; each
// place by the line, and by the seam 1 km before it, is drawn once, and so is our road all round.
test('at the line of a lap one stretch is enough', () => {
  const route = road(Array.from({ length: 1257 }, (_, i) => [2000 * Math.sin((i * Math.PI) / 628), 2000 * Math.cos((i * Math.PI) / 628)])), world = { lat0: LAT, lon0: LON, near: { inside: () => true } };
  const held = new S.Held(S.stretched([{ from: 0, to: Infinity }], route.total, route.loop), route);
  assert.equal(route.loop && held.pieces.length, 3);
  for (let d = -120; d <= 500; d += 20) { const { at, own } = held.at(d); assert.deepEqual([at, own], [0, 0], `${d} m`); }
  assert.deepEqual([held.at(-1100).own, held.at(route.total - 900).own, held.at(route.total + 900).own], [2, 0, 0]);
  const draws = held.pieces.map((_, k) => { const { span, beside, held: its } = held.share(k); return S.shareOf(world, route, span, beside, its); });
  for (const d of [0, route.total - 1000, route.total - 20]) {
    const [x, y] = xy(route, Math.round(d / route.step)), { want } = held.at(d);
    for (let a = -400; a <= 400; a += 40) for (let b = -400; b <= 400; b += 40) assert.equal(want.filter(k => draws[k].mine(x + a, y + b)).length, 1, `${d} m, ${a}, ${b}`);
  }
  for (let d = 0; d <= route.total; d += route.step) assert.equal(draws.filter(s => s.ours(d)).length, 1, `our road at ${Math.round(d)} m`);
  // The world cut for it has the land behind the line too.
  const grid = (cell, w) => new S.Grid({ x0: -4000, y1: 4000, cell, w, h: w }, new Uint8Array(w * w)), g = S.crop({ ...world, near: grid(10, 800), cls: grid(5, 1600) }, route, [-1000, 3000]).near;
  assert.ok(g.inside(...xy(route, route.n - 1 - Math.round(1000 / route.step))) && g.x0 <= -2000, `from ${g.x0} m`);
});

test('a long world of one file is built in stretches of some 5 km, a short one and one baked in pieces as they are', () => {
  const one = [{ from: 0, to: Infinity, url: 'a' }];
  assert.deepEqual(S.stretched(one, 9900), one);
  const cut = S.stretched(one, 42000);
  assert.equal(cut.length, 8);
  assert.ok(cut.every((p, k) => p.url === 'a' && p.cut && Math.abs(p.to - p.from - 5250) < 1e-6 && (!k || p.from === cut[k - 1].to)) && cut[0].from === 0);
  // Those of a lap begin before its line.
  assert.deepEqual(S.stretched(one, 12000, true).map(p => [p.from, p.to]), [[-1000, 5000], [5000, 11000]]);
  const baked = [{ from: 0, to: 5000, url: 'a' }, { from: 5000, to: Infinity, url: null }];
  assert.deepEqual(S.stretched(baked, 10200), baked);
});

// A land of hills with a road up and down it, trees and houses: in stretches,
// each cut from the whole (crop.js), as in one.
test('stretches cut from one world are together that world', () => {
  const route = snake(2, 6000, 400), cell = 10, g = { x0: -600, y1: 6600, cell, w: 160, h: 720 }, c = { ...g, cell: 5, w: 320, h: 1440 };
  const near = new S.Grid(g, Float32Array.from({ length: g.w * g.h }, (_, k) => 10 + 4 * Math.sin((k % g.w) / 9) * Math.cos(Math.floor(k / g.w) / 14)));
  const cls = new S.Grid(c, new Uint8Array(c.w * c.h).fill(2)), at = k => [-500 + ((k * 137) % 1400), -500 + ((k * 311) % 7000)];
  const world = { id: 't', lat0: LAT, lon0: LON, style: 'nl', land: 'NL', near, cls, far: null, view: null, own: Array(route.n).fill(['tertiary', null]),
    trees: Array.from({ length: 900 }, (_, k) => at(k)), houses: Array.from({ length: 120 }, (_, k) => [...at(k * 7 + 3), 11, 8, k, 6, '', '']),
    roads: [['residential', null, [[-600, 1800], [1000, 1810]]], ['residential', null, [[-590, 6300], [-560, 6590]]]] };
  const held = new S.Held(spans(route, 4), route), whole = S.raise(world, route, { detail: 0 }), up = held.at(2000);
  const parts = up.want.map(k => {
    const piece = S.crop(world, route, [held.pieces[k].from, held.pieces[k].to]), { x0, y1 } = piece.near;
    // On the lattice of the tiles of 160 m, as they are in the whole; and of a line only what comes in the box.
    assert.ok((x0 - g.x0) % 160 === 0 && (g.y1 - y1) % 160 === 0);
    assert.equal(piece.near.nearest(x0 + 77, y1 - 88), near.nearest(x0 + 77, y1 - 88));
    assert.equal(piece.roads.length, y1 > 6300 ? 2 : 1);
    return S.raise(piece, route, { detail: 0, ...held.share(k) });
  });
  // A world of the route as it was before, of a point more: the setts of its first 50 m are not at the seams too.
  const was = { ...world, own: Array.from({ length: route.n + 1 }, (_, k) => ['tertiary', k < 5 ? 'paving_stones' : null]) }, { from, to } = held.pieces[1];
  const laid = S.raise(S.crop(was, route, [from, to]), route, { detail: 0, ...held.share(1) }).road.filter(p => p.d >= from && p.d < to);
  assert.deepEqual([...new Set(laid.map(p => p.q.mat))], ['asphalt']);
  // As high as in the whole where they draw, each place within 700 m of the rider in one of them; the trees and houses there too.
  const { x, y } = whole.place(2000), close = o => Math.hypot(o[0] - x, o[1] - y) < 700;
  for (let a = -700; a <= 700; a += 35) for (let b = -700; b <= 700; b += 35) {
    const [u, v] = [x + a, y + b];
    if (!close([u, v]) || !near.inside(u, v)) continue;
    const by = parts.filter(W => W.mine(u, v));
    assert.equal(by.length, 1);
    assert.ok(Math.abs(by[0].G.at(u, v) - whole.G.at(u, v)) < 0.02, `${u}, ${v}: ${by[0].G.at(u, v)} m, ${whole.G.at(u, v)} in the whole`);
  }
  // The far ground of the piece under the rider lies under all of that, and is there where no near ground is.
  let under = 0, beyond = 0;
  for (const { m: { far } } of parts[0].blocks.values()) for (let v = 0; far && v < far.nv; v++) {
    const [u, w, z] = far.p.subarray(v * 3, v * 3 + 3), W = parts.find(p => p.mine(u, w));
    if (W && Math.abs(u - 200) < 700) { under++; assert.ok(z < W.G.at(u, w) - 10, `${u}, ${w}: the far ground ${z} m, the near ${W.G.at(u, w)}`); } else beyond++;
  }
  assert.ok(under > 100, `${under} corners under near ground, ${beyond} elsewhere`);
  // On a hillside too: where the near ground ends at the land of a piece that is not there, the far ground beside it is not lowered to the
  // lowest of the hill round it: the mountain would end there, as a horn in the air.
  const steep = new S.Grid(g, Float32Array.from({ length: g.w * g.h }, (_, k) => (k % g.w) * 8)), slope = { ...world, near: steep, far: Object.assign(farOf({ near: steep, cls: world.cls }), { rim: 100 }), houses: [], trees: [] };
  const one = S.raise(S.crop(slope, route, [held.pieces[0].from, held.pieces[0].to]), route, { detail: 0, ...held.share(0), held: [held.share(0).held[0]] });
  let ends = 0;
  for (const { m: { far } } of one.blocks.values()) for (let v = 0; far && v < far.nv; v++) {
    const [u, w, z] = far.p.subarray(v * 3, v * 3 + 3), k = one.mine(u, w);
    if (Math.abs(u - 200) > 900 || [-1, 1].every(e => one.mine(u, w + e * 90) === k)) continue;
    ends++; assert.ok(z > steep.at(u, w) - 26, `${u}, ${w}: the far ground ${z} m, the land ${steep.at(u, w)}`);
  }
  assert.ok(ends > 3, `${ends} corners by the end of the near ground`);
  const stand = W => [...W.blocks.values()].flatMap(b => Object.values(b.trees).flatMap(t => Array.from({ length: t.n }, (_, i) => [...t.a.subarray(i * 8, i * 8 + 2)]))).filter(close)
    .map(p => p.map(v => v.toFixed(1)).join()).sort();
  assert.ok(stand(whole).length > 100);
  assert.deepEqual(parts.flatMap(stand).sort(), stand(whole));
});
