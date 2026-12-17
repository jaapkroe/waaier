import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { wkb } from '../web/js/engine/wkb.js';

// Geometries of every type, in ISO WKB both ways round and in EWKB, and
// the coordinates shapely reads from them: test/data/make.py makes them.
const cases = JSON.parse(readFileSync(new URL('data/wkb.json', import.meta.url), 'utf8'));
const rows = JSON.parse(readFileSync(new URL('data/overture.json', import.meta.url), 'utf8')).groups.flatMap(g => g.rows);
const bytes = s => Uint8Array.from(Buffer.from(s, 'base64'));

// As make.py writes them: arrays, and NaN (an empty point) as null.
function plain(g) {
  const flat = c => (c instanceof Float64Array ? [...c].map(v => (Number.isNaN(v) ? null : v)) : c.some(x => typeof x === 'object' && x) ? c.map(flat) : c);
  return g.geometries ? { type: g.type, geometries: g.geometries.map(plain) } : { type: g.type, coords: flat(g.coords) };
}

test('every type of geometry, with z and m, both ways round, ISO and EWKB', () => {
  for (const c of cases) {
    for (const [kind, h] of Object.entries(c.wkb)) {
      const g = wkb(bytes(h));
      assert.equal(g.dims, c.dims, `${c.wkt} (${kind})`);
      assert.deepEqual(plain(g), plain({ type: c.type, coords: c.coords, geometries: c.geometries }), `${c.wkt} (${kind})`);
    }
  }
  assert.deepEqual(new Set(cases.map(c => c.type)).size, 7, 'all seven types');
  assert.ok(cases.some(c => c.dims === 'xyzm') && cases.some(c => c.dims === 'xym'));
});

test('a line or ring is one Float64Array, also from bytes that are not aligned', () => {
  const c = cases.find(x => x.type === 'Polygon' && x.coords.length === 2);
  const b = bytes(c.wkb.iso), odd = new Uint8Array(b.length + 3);
  odd.set(b, 3);
  const g = wkb(odd.subarray(3));
  assert.ok(g.coords.every(r => r instanceof Float64Array));
  assert.deepEqual(plain(g).coords, c.coords);
});

test('the geometries of a Parquet column lie in the bbox of their row', () => {
  for (const r of rows.filter(x => x.bbox)) {
    const g = wkb(bytes(r.geometry.$bytes)), c = g.type === 'Polygon' ? g.coords[0] : g.coords;
    for (let k = 0; k < c.length; k += 2) {
      assert.ok(c[k] >= r.bbox.xmin - 1e-6 && c[k] <= r.bbox.xmax + 1e-6 && c[k + 1] >= r.bbox.ymin - 1e-5 && c[k + 1] <= r.bbox.ymax + 1e-5, r.id);
    }
  }
});

// Every geometry cut short by any number of bytes, and with a byte after it:
// an error of this module each time, never fewer points or another error.
test('bytes that end before the geometry does, or go on after it, are an error', () => {
  for (const c of cases) {
    for (const [kind, s] of Object.entries(c.wkb)) {
      const b = bytes(s);
      for (let n = 0; n < b.length; n++) assert.throws(() => wkb(b.subarray(0, n)), /^Error: wkb: runs past its bytes$/, `${c.wkt} (${kind}) in ${n} bytes`);
      assert.throws(() => wkb(Uint8Array.of(...b, 0)), /^Error: wkb: bytes after the geometry$/, `${c.wkt} (${kind})`);
    }
  }
});
