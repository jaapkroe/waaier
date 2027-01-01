// The track of a velodrome (docs/world3d.md, "The track of a velodrome"): the finale of Paris-Roubaix rides one and a half laps of its
// own, and where stretches.js says so the road is a banked one of concrete, closed all round but at its gate.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { at, unpack } from '../web/js/engine/route.js';
import { liftAt } from '../web/js/engine/seen.js';
import { STRETCHES } from '../web/js/engine/stretches.js';
import { TRACK } from '../web/js/engine/world/track.js';
import { ROADS } from './roads.mjs';
import { KX, LAT, LON, M, near, over, world } from './small-world.mjs';

// A road from the east, straight onto a track of two straights of LONG m and half circles of R m about [0, 300 -+ LONG / 2], and 1.5 laps of it.
const R = 43.85, LONG = 112.13, LAP = 2 * (LONG + Math.PI * R), LAND = 100;
function onTrack(m, off = 0) {
  const s = ((m % LAP) + LAP) % LAP, half = LAP / 2, t = (s + LONG / 2) % half, e = (s + LONG / 2) % LAP < half ? 1 : -1, r = R + off;
  const a = Math.max(0, t - LONG) / R, x = r * Math.cos(a), y = Math.min(t, LONG) - LONG / 2 + r * Math.sin(a);
  return [e * x, 300 + e * y];
}
const velodrome = (() => {
  const pts = [], place = ([x, y]) => [LAT + y / M, LON + x / KX], half = k => ({
    from: place(onTrack(5 + (k * LAP) / 2)), to: place(onTrack(5 + ((k + 1) * LAP) / 2)), via: [1, 2, 3, 4, 5, 6, 7].map(i => place(onTrack(5 + ((k + i / 8) * LAP) / 2))),
    has: { track: -1, surface: '', kerb: false, rail: {}, open: 0 } });
  for (let x = 200; x > R + 1; x -= 5) pts.push([x, 300]);
  for (let m = 0; m <= 1.5 * LAP; m += 5) pts.push(onTrack(m));
  STRETCHES.t = [half(0), half(1)];
  try { const w = world({ z: () => LAND, k: 'service', style: 'flemish', pts, detail: 2 }); return { s: w.s, W: w.W }; } finally { delete STRETCHES.t; }
})();

test('the finale of Paris-Roubaix ends with one and a half laps of the track, to the left', () => {
  const r = unpack(ROADS.find(o => o.id === 'velodrome')), xy = d => { const p = at(r, d); return [p.lon * M * Math.cos((50.678 * Math.PI) / 180), p.lat * M]; };
  const apart = (a, b) => { const [p, q] = [xy(a), xy(b)]; return Math.hypot(p[0] - q[0], p[1] - q[1]); };
  for (let back = 0; back < 240; back += 20) assert.ok(apart(r.total - back, r.total - back - 499.75) < 4, `${back} m before the finish it was there a lap of 499.75 m before`);
  assert.ok(apart(r.total, r.total - 250) > 80, 'and half a lap before on its other side');
  let turned = 0;
  for (let d = r.total - 490; d < r.total; d += 10) {
    const [a, b, c] = [xy(d - 10), xy(d), xy(d + 9)], way = (p, q) => Math.atan2(q[1] - p[1], q[0] - p[0]), t = way(b, c) - way(a, b);
    turned += Math.atan2(Math.sin(t), Math.cos(t));
  }
  near(turned, 2 * Math.PI, 0.3, 'it turns once round to the left in a lap:');
});

test('the track is banked about its middle, its inner edge on the land, and who rides it is as high as it is drawn', () => {
  const { W, s } = velodrome, on = W.road.filter(p => p.has.track), at2 = m => on.reduce((a, p) => { const [x, y] = onTrack(m), d = q => Math.hypot(q.x - x, q.y - y); return d(p) < d(a) ? p : a; });
  assert.ok(on.length * 2.5 > 1.45 * LAP, 'all of it is one');
  const edges = p => [-1, 1].map(e => W.surface(p, (e * TRACK.w) / 2) - LAND), bend = edges(at2(LAP / 4)), straight = edges(at2(LAP / 2));
  near(bend[0], 0, 0.05, 'the inner edge in a bend'); near(straight[0], 0, 0.05, 'and along a straight');
  assert.ok(bend[1] > 2 && straight[1] > 0.4 && straight[1] < 1, `the outer edge ${bend[1].toFixed(2)} m up in a bend and ${straight[1].toFixed(2)} along a straight`);
  for (const p of on) near(liftAt(s, p.d), p.z - LAND, 0.05, `the middle at ${p.d} m`);
  let last = null;
  for (const p of W.road) { if (last) assert.ok(Math.abs(p.z - last.z) < 0.35, `no step at ${p.d} m`); last = p; }
});

test('it is closed all round: concrete from edge to edge, a strip inside it and a wall outside but at the gate', () => {
  const { s, W } = velodrome, bare = [], gate = [], first = W.road.findIndex(p => p.has.track), lap = W.road.slice(first, first + Math.ceil(LAP / 2.5) + 1);
  lap.forEach((p, n) => {
    const top = off => over(s, p.x + p.ca * off, p.y - p.sa * off), hw = TRACK.w / 2, m = n * 2.5;
    for (const off of [-3.2, -1.6, 0.1, 1.6, 3.2]) { const [[z, what] = [NaN, 'nothing']] = top(off); if (what !== 'asphalt' || z < LAND - 0.1) bare.push(`${what} ${m} m round, ${off} m out`); }
    if (top(-hw - 1.5)[0]?.[1] !== 'asphalt') bare.push(`no strip ${m} m round`);
    if (![0.05, 0.1, 0.15].some(o => top(hw + o).some(([z]) => z > W.surface(p, hw) + 0.8))) gate.push(m > LAP / 2 ? m - LAP : m);
  });
  assert.deepEqual(bare, []);
  assert.ok(gate.length > 1 && Math.min(...gate) > -12 && Math.max(...gate) < 3, `no wall at ${gate.map(m => m.toFixed(0))} m from where the road is on the track`);
});
