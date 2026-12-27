// A map for the tests: the plan and the bytes of Overture's rows, made here as a Parquet file has them, for bake()'s sources.

// WKB, little-endian: a line, or a polygon of rings, [lon, lat] each point.
const points = l => { const b = Buffer.alloc(4 + 16 * l.length); b.writeUInt32LE(l.length); l.flat().forEach((v, k) => b.writeDoubleLE(v, 4 + 8 * k)); return b; };
const kind = n => Buffer.from([1, n, 0, 0, 0]), count = n => Buffer.from([n, 0, 0, 0]);
export const lineString = l => ({ at: l, geometry: Buffer.concat([kind(2), points(l)]) });
export const polygon = (...rings) => ({ at: rings.flat(), geometry: Buffer.concat([kind(3), count(rings.length), ...rings.map(points)]) });
export const point = p => ({ at: [p], geometry: Buffer.concat([kind(1), points([p]).subarray(4)]) });

// A column's one page: its header (Thrift's compact protocol), then each value as PLAIN has it, none missing.
function page(values) {
  const body = Buffer.concat(values.map(v => {
    if (typeof v === 'number') { const b = Buffer.alloc(8); b.writeDoubleLE(v); return b; }
    const s = Buffer.from(v), n = Buffer.alloc(4);
    n.writeUInt32LE(s.length);
    return Buffer.concat([n, s]);
  }));
  const int = n => { const out = []; for (n *= 2; n > 127; n = Math.floor(n / 128)) out.push((n % 128) | 128); return [...out, n]; };
  return Buffer.concat([Buffer.from([0x15, 0, 0x15, ...int(body.length), 0x15, ...int(body.length), 0x2c, 0x15, ...int(values.length), 0x15, 0, 0x15, 6, 0x15, 6, 0, 0]), body]);
}

// map: { type: [{ at, geometry, ...the columns of text }] }, each row of a type with the same columns → plan and bytes. As the server's
// plan does, it leaves the rows round the box to the bake: one row group of all.
export function overture(map) {
  const files = {};
  const plan = async type => {
    const rows = map[type] ?? [], text = Object.keys(rows[0] ?? {}).filter(k => k !== 'at' && k !== 'geometry');
    if (!rows.length) return { schema: [{ 4: 'schema', 5: 0 }], files: [], groups: [] };
    const box = r => [0, 1].flatMap(k => [Math.min(...r.at.map(p => p[k])), Math.max(...r.at.map(p => p[k]))]);
    const pages = [...text.map(k => rows.map(r => r[k])), rows.map(r => r.geometry), ...[0, 1, 2, 3].map(k => rows.map(r => box(r)[k]))].map(page);
    let start = 0;
    const columns = pages.map(b => { const c = { start, length: b.length, codec: 0, numValues: rows.length }; start += b.length; return c; });
    files[type] = Buffer.concat(pages);
    return { files: [type], groups: [{ file: 0, numRows: rows.length, columns }], schema: [{ 4: 'schema', 5: text.length + 2 },
      ...text.map(name => ({ 1: 6, 3: 0, 4: name, 6: 0 })), { 1: 6, 3: 0, 4: 'geometry' },
      { 3: 0, 4: 'bbox', 5: 4 }, ...['xmin', 'xmax', 'ymin', 'ymax'].map(name => ({ 1: 5, 3: 0, 4: name }))] };
  };
  return { plan, bytes: async (file, start, n) => new Uint8Array(files[file].subarray(start, start + n)) };
}
