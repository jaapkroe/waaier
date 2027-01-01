// Where the others are shown from what is heard of them (engine/heard.js):
// near where they are, in the order they ride in, and never backwards.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Heard } from '../web/js/engine/heard.js';

const seeded = (x = 7) => () => ((x = (x * 16807) % 2147483647) / 2147483647);

// Six riders side by side at some 9 m/s, each slowly ahead and back, on phones
// that say their place every 250 ms over a way of lag s (and up to twice that);
// what a seventh phone shows. at: they say when it was, by a clock some
// milliseconds wrong; else the server takes when it came in.
function listen({ at, lag = [0.1, 0.3], secs = 60 }) {
  const rnd = seeded(5), heard = new Heard(), n = 6, mail = [], srv = Array(n).fill(null);
  const place = (i, t) => 100 + 9 * t + 0.9 * Math.sin(t / 9 + i * 1.7) + 0.2 * i, speed = i => t => (place(i, t + 0.05) - place(i, t - 0.05)) / 0.1;
  const way = Array.from({ length: n + 1 }, () => lag[0] + rnd() * (lag[1] - lag[0])), wrong = Array.from({ length: n }, () => (rnd() - 0.5) * 0.03), told = way.map(() => rnd() * 0.25);
  const slow = i => way[i] * (0.8 + 0.8 * rnd()), was = new Map(), order = { shown: 0, real: 0 }, sign = new Map();
  let back = 0, off = 0, jump = 0, most = 0;
  for (let k = 0; k < secs * 20; k++) {
    const t = k * 0.05;
    for (const m of mail.splice(0).sort((a, b) => a.t - b.t)) if (m.t <= t) m.go(); else mail.push(m);
    for (let i = 0; i < n; i++) if (t - told[i] >= 0.25) {
      told[i] = t;
      const p = [+place(i, t).toFixed(2), 0, +speed(i)(t).toFixed(2), 200, 90, 0, 0], in_ = t + slow(i);
      mail.push({ t: in_, go: () => { srv[i] = { p, t: at ? Math.min(in_, t + wrong[i]) : in_ }; } });
    }
    // A pack each 250 ms; my own place in it (sent when, is known) dates it.
    if (k % 5 === 0) {
      const list = srv.map((s, i) => s && ['r' + i, (t - s.t) * 1000, s.p]).filter(Boolean), mine = slow(n);
      mail.push({ t: t + slow(n), go() { heard.pack(list, (at ? t : t - mine) * 1000, this.t * 1000, 'me'); } });
    }
    const out = heard.others(t * 1000, 0.05);
    for (const o of out) {
      const real = place(+o.id[1], t);
      if (was.has(o.id)) { back += o.d < was.get(o.id) ? 1 : 0; jump = Math.max(jump, o.d - was.get(o.id)); }
      was.set(o.id, o.d);
      if (t > 10) { off += Math.abs(o.d - real); most = Math.max(most, Math.abs(o.d - real)); order.n = (order.n || 0) + 1; }
    }
    if (t > 10) for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) for (const [what, x] of [['shown', out[i].d - out[j].d], ['real', place(+out[i].id[1], t) - place(+out[j].id[1], t)]]) {
      const id = what + out[i].id + out[j].id, s = Math.sign(x);
      if (sign.has(id) && sign.get(id) !== s) order[what]++;
      sign.set(id, s);
    }
  }
  return { back, jump, off: off / order.n, most, order };
}

test('the others are shown near where they ride, and change places hardly more often than they do', () => {
  const now = listen({ at: true }), old = listen({ at: false });
  for (const [r, what] of [[now, 'with the time they say'], [old, 'without: older apps']]) {
    assert.equal(r.back, 0, `${what}: nobody rolls back`);
    assert.ok(r.jump < 0.6, `${what}: ${r.jump.toFixed(2)} m in 50 ms`);
  }
  assert.ok(now.off < 0.3 && now.most < 1, `${now.off.toFixed(2)} m off, at most ${now.most.toFixed(2)}`);
  assert.ok(now.order.shown < 3 * now.order.real + 10, `${now.order.shown} times past each other shown, ${now.order.real} ridden`);
  assert.ok(old.order.shown < 8 * old.order.real, `without: ${old.order.shown}`);
});

test('who stands still stays where it is, who is far off is put there, and who is silent goes', () => {
  const h = new Heard(), p = (d, v) => [d, v, v, 0, 0, 0, 2];
  h.pack([['a', 0, p(100, 8)], ['me', 0, p(90, 8)]], 0, 0, 'me');
  assert.deepEqual([...h.spots.keys()], ['a']);
  assert.ok(h.road.get('me') === 90 && h.far.get('a') === 100 && h.spots.get('a').pass, 'what was said is kept');
  let d = 0;
  for (let t = 0; t < 1000; t += 50) d = h.others(t, 0.05)[0].d;
  // It stopped at 104 m, while it was shown riding on: it waits there, and does not come back.
  h.pack([['a', 0, p(104, 0)]], 1000, 1000, 'me');
  for (let t = 1000; t < 4000; t += 50) { const n = h.others(t, 0.05)[0].d; assert.ok(n >= d, `${n} after ${d}`); d = n; }
  h.pack([['a', 0, p(900, 5)]], 4000, 4000, 'me');
  assert.equal(h.others(4000, 0.05)[0].d, 900, 'elsewhere on the road: there at once');
  assert.equal(h.others(12100, 0.05).length, 0);
  h.clear();
  assert.equal(h.road.size + h.far.size + h.spots.size, 0);
});

// The coach's screen has the target a rider's own screen asks, and whether the
// heart rate holds it back; an older app says neither. And where one rides across
// the road, and in a wind where for the lee.
test('the flags and the target of another, and its place across', () => {
  const h = new Heard();
  h.pack([['a', 0, [100, 8, 8, 150, 90, 152, 6, 171]], ['b', 0, [100, 8, 8, 150, 90, 152, 0, 180]], ['c', 0, [100, 8, 8, 150, 90, 152, 2]]], 0, 0, 'me');
  assert.deepEqual(['a', 'b', 'c'].map(id => { const s = h.spots.get(id); return [s.pass, s.held, s.aim]; }), [[true, true, 171], [false, false, 180], [true, false, 0]]);
  h.pack([['a', 0, [100, 8, 8, 150, 90, 152, 0, 0, -1.5, -1.6]], ['b', 0, [100, 8, 8, 150, 90, 152, 0, 0, 0.7]]], 100, 100, 'me');
  assert.deepEqual(h.others(100, 0.05).map(o => [o.across, o.y]), [[-1.5, -1.6], [0.7, undefined], [undefined, undefined]]);
});
