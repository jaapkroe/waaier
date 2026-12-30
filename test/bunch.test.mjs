// Where each of us rides across the road (engine/bunch.js): nobody through
// another, nobody jumps aside, and who is beside whom does not change about.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ALONG, AY, Bunch, MINE, MIN, VY, bending, leaning } from '../web/js/engine/bunch.js';
import { Company, RIDERS, companyEffort, likeYou } from '../web/js/engine/company.js';
import { grid } from '../web/js/engine/race.js';
import { BIKE_LEN } from '../web/js/engine/physics.js';
import { Ride } from '../web/js/engine/ride.js';

const near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what || ''} ${a} is not within ${by} of ${b}`);
const seeded = (x = 7) => () => ((x = (x * 16807) % 2147483647) / 2147483647);
const road = (lo, hi, mid) => () => ({ lo, hi, mid });
const WIDE = road(-4.1, 1.5, -1.3); // a road of 6.4 m, kept on the right

// Riders [{id, d, v, y?}] at steady speeds for secs s; each(t, places by id).
function ride(riders, secs, { room = WIDE, keep = 1, dt = 0.05, each = () => {}, bunch = new Bunch({ keep }) } = {}) {
  const at = riders.map(r => ({ ...r }));
  bunch.step(dt, at, room);
  for (const r of riders) if (r.y !== undefined) Object.assign(bunch.all.get(r.id), { y: r.y, to: r.y });
  for (let t = dt; t < secs; t += dt) {
    for (const r of at) r.d += (typeof r.v === 'function' ? r.v(t) : r.v) * dt;
    bunch.step(dt, at.map(r => ({ ...r, v: typeof r.v === 'function' ? r.v(t) : r.v })), room);
    each(t, Object.fromEntries(at.map(r => [r.id, bunch.of(r.id, r.d)])), bunch);
  }
  return bunch;
}
const through = (p, q) => Math.abs(p.d - q.d) < BIKE_LEN && Math.abs(p.side - q.side) < 0.5;

test('one who comes up from behind goes round once, and back to its own line', () => {
  for (const [keep, dt] of [[1, 0.05], [-1, 0.1]]) for (const fast of [9.5, 11, 14]) {
    // Three on one line, 2.2 m apart; the fourth comes from 40 m back on the same line.
    const line = 0.2, slow = ['a', 'b', 'c'].map((id, i) => ({ id, d: 100 - 2.2 * i, v: 8, y: line })), way = [], bunch = new Bunch({ keep });
    ride([...slow, { id: 'x', d: 70, v: fast, y: line }], 50, { keep, dt, bunch, room: keep > 0 ? WIDE : road(-1.5, 4.1, 1.3), each: (t, p) => {
      if (t < 3) for (const id of ['a', 'b', 'c', 'x']) bunch.all.get(id).line = line; // one line for all of them
      for (const id of ['a', 'b', 'c']) assert.ok(!through(p.x, p[id]), `x through ${id} at ${t.toFixed(1)} s, ${fast} m/s`);
      assert.ok(Math.abs(p.x.vy) <= VY + 1e-9, `${p.x.vy} m/s aside`);
      way.push(keep * p.x.side);
    } });
    // Out once and in once: its way across has one furthest point.
    const far = way.reduce((m, y, i) => (Math.abs(y - line) > Math.abs(way[m] - line) ? i : m), 0), most = Math.abs(way[far] - line);
    assert.ok(most >= MIN && most < 1.6, `${most.toFixed(2)} m out`);
    const turns = way.filter((y, i) => i > 10 && i < way.length - 1 && Math.abs(y - line) > 0.25 && (way[i + 1] - y) * (y - way[i - 1]) < 0).length;
    assert.ok(turns <= 2, `${turns} times about`);
    near(way.at(-1), line, 0.15, 'back on its own line');
  }
});

// On a trail of 1.4 m (0.6 m to ride on) three in a file, and one of 1 m/s
// faster who comes past them all.
test('on a trail all keep to the verge, and who comes past has the other side', () => {
  const file = ['a', 'b', 'c'].map((id, i) => ({ id, d: 100 - 4 * i, v: 6 }));
  ride([...file, { id: 'x', d: 80, v: 7 }], 60, { room: road(-0.3, 0.3, 0), each: (t, p) => {
    if (t > 3) for (const id of ['a', 'b', 'c']) assert.ok(!through(p.x, p[id]), `x through ${id} at ${t.toFixed(1)} s`);
  } });
});

test('nobody moves aside faster than a rider does, nor starts or stops at once', () => {
  let last = null, most = 0, sudden = 0;
  ride([{ id: 'x', d: 80, v: 12, y: 0 }, { id: 'a', d: 100, v: 8, y: 0 }, { id: 'b', d: 98, v: 8, y: -0.8 }], 20, { each: (t, p) => {
    if (last) for (const id of ['x', 'a', 'b']) { most = Math.max(most, Math.abs(p[id].vy)); sudden = Math.max(sudden, Math.abs(p[id].vy - last[id].vy) / 0.05); }
    last = p;
  } });
  assert.ok(most <= VY + 1e-9 && most > 0.2, `${most.toFixed(2)} m/s`);
  assert.ok(sudden <= 2 * AY + 1e-9, `${sudden.toFixed(2)} m/s²`);
});

// Two on the same watts, heard over a network: which one is ahead changes
// about all the time, by up to 0.4 m either way.
test('two side by side who change about by a little noise stay where they are', () => {
  const noise = seeded(3), bunch = new Bunch(), ys = { a: [], b: [] }, front = new Set();
  for (let t = 0; t < 60; t += 0.05) {
    const d = 100 + 9 * t, off = () => 0.25 * Math.sin(t * 2.1) + 0.3 * (noise() - 0.5);
    bunch.step(0.05, [{ id: 'a', d: d + off(), v: 9 }, { id: 'b', d: d - off(), v: 9 }], WIDE);
    if (t < 10) continue;
    for (const id of ['a', 'b']) ys[id].push(bunch.of(id, 0).side);
    front.add(bunch.order[0]);
  }
  for (const y of Object.values(ys)) assert.ok(Math.max(...y) - Math.min(...y) < 0.25, `keeps its line: from ${Math.min(...y).toFixed(2)} to ${Math.max(...y).toFixed(2)}`);
  assert.equal(front.size, 1, 'the one in front stays the one in front');
});

test('on the left it is the mirror of on the right', () => {
  const at = [{ id: 'me', d: 100, v: 9, me: true }, ...['a', 'b', 'c', 'd'].map((id, i) => ({ id, d: 96 - i * 3, v: 9.5 + 0.3 * i }))], right = [], left = [];
  ride(at, 30, { each: (t, p) => right.push(...Object.values(p).map(x => x.side)) });
  ride(at, 30, { keep: -1, room: road(-1.5, 4.1, 1.3), each: (t, p) => left.push(...Object.values(p).map(x => -x.side)) });
  right.forEach((y, i) => near(left[i], y, 1e-9));
  near(new Bunch({ keep: -1 }).of('me', 5).side, -MINE, 1e-9, 'before the first step');
});

test('ten on the same watts, four side by side as the physics leaves them, on a narrow road: none in another, and I where I am', () => {
  // Rows of four, four and two, 2 m apart, each a little off its row; on 3 m of road.
  const noise = seeded(4), riders = Array.from({ length: 10 }, (_, i) => ({ id: i ? 'r' + i : 'me', d: 100 - 2 * (i >> 2) + 0.3 * (noise() - 0.5), v: 9, me: !i }));
  let over = 0, n = 0, along = 0;
  ride(riders, 40, { room: road(-1.8, 1.2, -0.6), each: (t, p, b) => {
    if (t < 15) return;
    const all = Object.values(p);
    for (const [i, a] of all.entries()) for (const q of all.slice(i + 1)) { n++; if (through(a, q)) over++; }
    for (const [id, s] of b.all) { assert.ok(Math.abs(s.a) <= ALONG + 1e-9, `${id} ${s.a} m along`); along = Math.max(along, Math.abs(s.va)); }
    assert.equal(b.all.get('me').a, 0, 'I where I am');
    for (const s of b.all.values()) assert.ok(s.y < 1.3 && s.y > -1.9, `on the road: ${s.y}`);
  } });
  assert.ok(over / n < 0.01, `${over} of ${n} through each other`);
  assert.ok(along < 0.05, 'and at rest');
});

test('where the road narrows on my side, I move in and who rides beside me makes room', () => {
  // Three side by side at 9 m/s, 0.8 m apart; my edge goes from 1.5 to -0.2 m within 20 m, as at the Mosel.
  const at = [{ id: 'me', d: 100, v: 9, me: true, y: 0.75 }, { id: 'a', d: 100.2, v: 9, y: -0.05 }, { id: 'b', d: 99.8, v: 9, y: -0.85 }];
  let edge = 9, close = 9;
  ride(at, 20, { room: d => ({ lo: -3, hi: Math.max(-0.2, Math.min(1.5, 1.5 - (d - 200) * 0.085)), mid: -1.6 }), each: (t, p) => {
    const hi = Math.max(-0.2, Math.min(1.5, 1.5 - (100 + 9 * t - 200) * 0.085));
    edge = Math.min(edge, hi - p.me.side);
    close = Math.min(close, p.me.side - p.a.side, p.a.side - p.b.side);
  } });
  assert.ok(edge > -0.05, `${(-edge).toFixed(2)} m over the edge`);
  assert.ok(close > 0.5, `no closer than ${close.toFixed(2)} m`);
});

// Each on a phone of its own, which hears where the others ride a little off and
// where they go across 0.3 s late: a duo, and eight who pass each other all the
// time on 3 m of road. Each phone had its own rider at the verge, so of two each
// saw itself on the right.
test('a group rides on the same side of each other on every phone', () => {
  for (const [n, secs] of [[2, 30], [8, 60]]) {
    const rnd = seeded(5), dt = 0.05, my = Array.from({ length: n }, () => ({ far: 1 + 3 * rnd(), slow: 6 + 10 * rnd(), from: 6 * rnd(), said: [] })), bunches = my.map(() => new Bunch());
    const place = (i, t) => 100 + 9 * t + my[i].far * Math.sin(t / my[i].slow + my[i].from), seen = (i, me, t) => place(i, t) + (i === me ? 0 : 0.25 * Math.sin(1.3 * t + 3 * i + 5 * me));
    let swapped = 0, over = 0, pairs = 0, off = 0;
    for (let k = 0; k * dt < secs; k++) {
      const t = k * dt;
      for (const [me, b] of bunches.entries()) b.step(dt, my.map((r, i) => ({ id: 'r' + i, n: i, me: i === me, d: seen(i, me, t), v: (place(i, t + dt) - place(i, t)) / dt,
        across: i === me ? undefined : r.said.findLast(([at]) => at < t - 0.3)?.[1] })), road(-1.8, 1.2, -0.6));
      if (k % 5 === 0) for (const [i, r] of my.entries()) r.said.push([t, bunches[i].goes('r' + i)]);
      const all = bunches.map((b, me) => my.map((_, i) => b.of('r' + i, seen(i, me, t))));
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
        if (Math.abs(place(i, t) - place(j, t)) > 6) continue;
        const by = all.map(p => p[i].side - p[j].side);
        pairs++;
        off += Math.max(...by) - Math.min(...by);
        if (Math.max(...by) > 0.3 && Math.min(...by) < -0.3) swapped++;
        for (const p of all) if (through(p[i], p[j])) over += 1 / n;
        if (n === 2) assert.ok(Math.min(...by.map(Math.abs)) > MIN, `beside each other, not in one line: ${by}`);
      }
    }
    assert.ok(pairs > 100, `${pairs} times near each other`);
    assert.ok(swapped / pairs < 0.005, `${n} riders: ${swapped} of ${pairs} times on another side`);
    assert.ok(off / pairs < 0.1, `${n} riders: ${(off / pairs).toFixed(2)} m between the phones`);
    assert.ok(over / pairs < 0.01, `${n} riders: ${over.toFixed(0)} of ${pairs} times through each other`);
  }
});

// Two ride 0.7 to 0.85 m apart, and a third comes up between them, too fast to
// drop behind either in time: they rode 2.2 s in each other.
test('two with no room between them for who comes up there make room', () => {
  for (const [y, gap, dx] of [[-0.5, 0.7, 0.6], [-0.2, 0.7, 0.3], [-0.16, 0.85, 0.3], [0, 0.85, 0.3]]) {
    let secs = 0;
    ride([{ id: 'a', d: 100, v: 5.2, y: y - gap }, { id: 'b', d: 100, v: 4.9, y }, { id: 'x', d: 98.2, v: 7, y: y - dx }], 12, { each: (t, p) => {
      if (through(p.a, p.x) || through(p.b, p.x)) secs += 0.05;
    } });
    assert.ok(secs < 1, `${secs.toFixed(1)} s in each other, from ${y} m`);
  }
});

// Four side by side as the physics leaves them, and I come past at twice to
// three times their speed (ride.js, FULL): they make room, on 3 m of road.
test('four side by side make room for who comes past clearly faster: none in another', () => {
  for (const [v, mine] of [[0.75, 2.1], [3.6, 4.5], [9.4, 10.4]]) {
    let secs = 0;
    ride([...['a', 'b', 'c', 'd'].map((id, i) => ({ id, d: 100 + 0.1 * i, v })), { id: 'me', d: 94, v: mine, me: true }], 30, { room: road(-1.5, 1.5, 0), each: (t, p) => {
      const all = Object.values(p);
      if (t > 1) for (const [i, a] of all.entries()) for (const q of all.slice(i + 1)) if (through(a, q)) secs += 0.05;
    } });
    assert.ok(secs < 0.5, `${(3.6 * mine).toFixed(0)} km/h past four at ${(3.6 * v).toFixed(0)}: ${secs.toFixed(1)} s in each other`);
  }
});

test('the company of nine on the road, a minute and a half: nobody through another for long, nobody jumps', () => {
  for (const [seed, wkg, grade] of [[7, 0, 0], [8, 2.6, 0], [9, 0, 0.07]]) {
    const ftp = 265, noise = seeded(seed + 101), me = new Ride({ ftp, kg: 72, d: grid(0, 9) }), co = new Company(Object.keys(RIDERS).slice(0, 9), { ftp, kg: 72, even: false, wkg, random: seeded(seed) });
    const bunch = new Bunch(), dt = 0.05, was = new Map();
    let like = { avg: null, secs: 0 }, power = 0, through1 = 0, jump = 0, hid = 0, n = 0;
    for (let k = 0; k * dt < 90; k++) {
      if (k % 20 === 0) { power = 0.7 * ftp + (noise() - 0.5) * 12; like = likeYou(like, power / ftp, me.saved); }
      const others = co.seen();
      co.step(dt, { effort: companyEffort(like), grade, me: { id: 'me', d: me.d, v: me.v, power, wind: me.wind, ftp } });
      me.step(dt, { power, grade, others });
      const all = [{ id: 'me', d: me.d, v: me.v, me: true }, ...co.seen()];
      bunch.step(dt, all, WIDE);
      const p = all.map(o => ({ id: o.id, ...bunch.of(o.id, o.d) }));
      if (k * dt > 20) {
        for (const [i, a] of p.entries()) for (const b of p.slice(i + 1)) if (through(a, b)) through1 += dt;
        hid += p.some(o => o.d - me.d > 1.7 && o.d - me.d < 12 && Math.abs(o.side - p[0].side) < 0.3) ? 1 : 0;
        n++;
      }
      for (const o of p) { if (was.has(o.id)) jump = Math.max(jump, Math.abs(o.side - was.get(o.id))); was.set(o.id, o.side); }
    }
    assert.ok(through1 < 2, `${through1.toFixed(1)} pair-seconds through each other`);
    assert.ok(jump <= VY * dt + 1e-9, `${jump.toFixed(3)} m aside in a step`);
    assert.ok(hid / n < 0.35, `someone right in front of me ${(100 * hid / n).toFixed(0)}% of the time`);
  }
});

test('a rider leans into a bend, the more the faster, and no further than it dares', () => {
  assert.equal(leaning(10, 0), 0);
  assert.ok(leaning(10, 1 / 50) > 0.15 && leaning(10, -1 / 50) < -0.15);
  assert.ok(leaning(5, 1 / 50) < leaning(10, 1 / 50));
  assert.ok(leaning(20, 1 / 8) <= 0.5);
  assert.ok(leaning(8, 0, AY) > 0.05 && leaning(8, 0, AY) < 0.1, 'a little as it moves aside');
  // How sharp the road bends: 50 m to the right; and turning left right round at
  // its end, in a half circle of 1 or 2.4 m (placer's ride), to the left all the way.
  near(bending(m => 1 + m / 50), 1 / 50, 1e-9);
  for (const r of [1, 2.4]) for (let at = 0.2; at < Math.PI * r; at += 0.2) {
    const b = bending(m => 3 - Math.min(Math.PI, Math.max(0, (at + m) / r)));
    assert.ok(b < -0.03, `${r} m, ${at.toFixed(1)} m round: ${b.toFixed(2)}`);
  }
});
