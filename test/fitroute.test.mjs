import test from 'node:test';
import assert from 'node:assert/strict';
import { encode } from '../web/js/engine/fit.js';
import { isFit, parseFit } from '../web/js/engine/fitroute.js';
import { build } from '../web/js/engine/route.js';

// A ride of ours, as it goes to Strava, is a route again: its places to a metre, its heights to 0.2 m, its name.
test('a ride as a FIT file gives its road back', () => {
  const samples = Array.from({ length: 400 }, (_, t) => [t, 200, 90, 140, 8, t * 8, t < 5 ? null : 51.8 + t * 7e-5, t < 5 ? null : 5.9 + t * 1e-5, 40 + t / 10]);
  const file = encode({ meta: { start: Date.UTC(2026, 11, 28), ftp: 250, name: 'Rondje Ooij' }, samples: samples.map(s => s.map(v => v ?? undefined)), laps: [0] });
  assert.ok(isFit(file) && !isFit(new TextEncoder().encode('<gpx><trk></trk></gpx>')));
  const { points, name } = parseFit(file);
  assert.deepEqual([name, points.length], ['Rondje Ooij', 395], 'the seconds without a place are no points');
  points.forEach((p, i) => {
    const s = samples[i + 5];
    assert.ok(Math.abs(p.lat - s[6]) < 1e-6 && Math.abs(p.lon - s[7]) < 1e-6 && Math.abs(p.ele - s[8]) <= 0.11, `${i}: ${JSON.stringify(p)}`);
  });
  const r = build(name, points);
  assert.ok(!r.flat && Math.abs(r.total - 394 * 7.814) < 10, `${r.total}`);
  assert.ok(parseFit(file.subarray(0, 4000)).points.length > 50, 'cut off: what there is');
});

// A course as a bike computer may write it: the largest byte first, its name in a message of its own, heights in the newer field, a field
// of an app beside ours, a message with its time in the head, and a point without a place. Two files in one: the road goes on.
test('a course of a bike computer, with all a FIT file may have', () => {
  const be = (n, size) => Array.from({ length: size }, (_, i) => (n / 256 ** (size - 1 - i)) & 255), semi = d => (Math.round((d * 2 ** 31) / 180) + 2 ** 32) % 2 ** 32;
  const point = (lat, lon, h) => [...be(lat === null ? 0x7fffffff : semi(lat), 4), ...be(lon === null ? 0x7fffffff : semi(lon), 4), ...be(h === null ? 2 ** 32 - 1 : (h + 500) * 5, 4), 9, 9];
  const file = (name, points) => {
    const text = [...new TextEncoder().encode(name)], body = [
      0x40, 0, 1, 0, 31, 1, 5, text.length + 1, 7, 0, ...text, 0, // the course, its name in field 5
      0x61, 0, 1, 0, 20, 3, 0, 4, 0x85, 1, 4, 0x85, 78, 4, 0x86, 1, 0, 2, 0, // a record: lat, lon, the enhanced height; and 2 bytes of an app
      ...points.flatMap((p, i) => [i % 2 ? 1 : 0x80 | (1 << 5) | i, ...point(...p)]), // every other with its time in the head
    ];
    return [14, 0x20, 0, 0, ...be(body.length, 4).reverse(), 0x2e, 0x46, 0x49, 0x54, 0, 0, ...body, 0, 0];
  };
  const road = [[-33.9, 18.4, 12], [-33.901, 18.401, 14.4], [null, null, 15], [-33.902, 18.402, null]];
  const { points, name } = parseFit(Uint8Array.from([...file('Chapman’s Peak', road), ...file('Deel 2', [[-33.903, 18.403, 20]])]));
  assert.equal(name, 'Chapman’s Peak');
  assert.deepEqual(points.map(p => [p.lat.toFixed(5), p.lon.toFixed(5), +p.ele.toFixed(1)]), [['-33.90000', '18.40000', 12], ['-33.90100', '18.40100', 14.4], ['-33.90200', '18.40200', NaN], ['-33.90300', '18.40300', 20]]);
});
