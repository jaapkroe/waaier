// Well-known binary, in which Overture Maps gives its geometries, to plain
// objects: { type, dims, coords } with GeoJSON's types and nesting, each
// point, line or ring one Float64Array of its coordinates after each other
// (x y, x y z, x y m or x y z m, as dims says): one copy of the bytes and
// no array per point, for the hundreds of thousands of buildings of a
// world. A MultiPoint is one Float64Array of all its points, an empty
// point NaNs; a GeometryCollection is { type, dims, geometries }. Reads
// ISO WKB (Z and M as 1000s on the type) and EWKB (as flags, and an SRID,
// which is skipped), little- and big-endian. Not used by the app yet
// (docs/world3d.md, "Overture on the device").

const TYPES = [, 'Point', 'LineString', 'Polygon', 'MultiPoint', 'MultiLineString', 'MultiPolygon', 'GeometryCollection'];
const LE = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1;

export function wkb(bytes) {
  const r = { b: bytes, dv: new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), p: 0 };
  return geometry(r);
}

function geometry(r) {
  const le = r.b[r.p] === 1, code = r.dv.getUint32(r.p + 1, le);
  r.p += 5;
  if (code & 0x20000000) r.p += 4;
  const base = code & 0xffff, iso = Math.floor(base / 1000);
  const z = (code & 0x80000000) !== 0 || iso === 1 || iso === 3, m = (code & 0x40000000) !== 0 || iso === 2 || iso === 3;
  const type = TYPES[base % 1000] ?? fail(`type ${code}`), dims = 'xy' + (z ? 'z' : '') + (m ? 'm' : ''), stride = dims.length;
  const count = () => { r.p += 4; return r.dv.getUint32(r.p - 4, le); };
  const many = read => Array.from({ length: count() }, read);
  const line = () => coords(r, count() * stride, le);
  switch (type) {
    case 'Point': return { type, dims, coords: coords(r, stride, le) };
    case 'LineString': return { type, dims, coords: line() };
    case 'Polygon': return { type, dims, coords: many(line) };
    case 'MultiPoint': {
      const out = new Float64Array(count() * stride);
      for (let k = 0; k < out.length; k += stride) out.set(geometry(r).coords, k);
      return { type, dims, coords: out };
    }
    case 'GeometryCollection': return { type, dims, geometries: many(() => geometry(r)) };
  }
  return { type, dims, coords: many(() => geometry(r).coords) };
}

// n doubles: copied as they lie when the bytes are in this machine's order,
// to a buffer of their own (theirs need not be aligned); else one by one.
function coords(r, n, le) {
  const at = r.p;
  r.p += 8 * n;
  if (le === LE) return new Float64Array(new Uint8Array(r.b.subarray(at, r.p)).buffer);
  return Float64Array.from({ length: n }, (_, k) => r.dv.getFloat64(at + 8 * k, le));
}

function fail(why) { throw new Error(`wkb: ${why}`); }
