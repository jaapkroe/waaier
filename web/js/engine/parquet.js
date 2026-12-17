// Parquet files read by byte range: the footer with the schema and the
// statistics of each row group, and chosen columns of chosen row groups as
// rows, the same as pyarrow's to_pylist gives them. Made for the GeoParquet
// of Overture Maps (docs/world3d.md, "Overture in JavaScript"), which the
// server's bake reads with it.
//
// readRange(offset, length) gives a Promise of those bytes: of a buffer, a
// fetch with a Range header or a server. Pages compressed with ZSTD, as
// Overture's are, go through zstd.js; a caller may give other codecs, or
// its own for ZSTD, by name: (bytes, rawSize) => bytes or a Promise of them.
//
// A row is an object of the columns asked for: a struct an object of its
// fields, a list an array, a map an array of [key, value] (as to_pylist,
// and bake.py's dict(pairs)), and null where the file has none. Text is a
// string, other bytes a Uint8Array view; an INT64 a Number where it is
// exact (up to 2^53), else a BigInt. Other logical types stay as stored:
// a DATE its days, a TIMESTAMP its count, a DECIMAL unscaled. What
// Overture's files do not have is not read, and says so: data pages of
// version 2, the DELTA and BYTE_STREAM_SPLIT encodings, INT96.

import { unzstd } from './zstd.js';

const TYPES = ['BOOLEAN', 'INT32', 'INT64', 'INT96', 'FLOAT', 'DOUBLE', 'BYTE_ARRAY', 'FIXED_LEN_BYTE_ARRAY'];
const CODECS = ['UNCOMPRESSED', 'SNAPPY', 'GZIP', 'LZO', 'BROTLI', 'LZ4', 'ZSTD', 'LZ4_RAW'];
const ENCODINGS = ['PLAIN', 'GROUP_VAR_INT', 'PLAIN_DICTIONARY', 'RLE', 'BIT_PACKED', 'DELTA_BINARY_PACKED',
  'DELTA_LENGTH_BYTE_ARRAY', 'DELTA_BYTE_ARRAY', 'RLE_DICTIONARY', 'BYTE_STREAM_SPLIT'];
const [PLAIN, PLAIN_DICTIONARY, RLE, RLE_DICTIONARY] = [0, 2, 3, 8];
const [DATA_PAGE, DICTIONARY_PAGE, DATA_PAGE_V2] = [0, 2, 3];
const [REQUIRED, OPTIONAL, REPEATED] = [0, 1, 2];
const utf8 = new TextDecoder('utf-8', { ignoreBOM: true });

// Thrift's compact protocol, in which the footer and the page headers are
// written: [a struct as an object by field id, where it ends]. Binary
// comes back as a view of b.
function thrift(b, at) {
  let p = at;
  const varint = () => {
    let v = 0, m = 1, c;
    do { c = b[p++]; v += (c & 127) * m; m *= 128; } while (c & 128);
    return v;
  };
  const int = () => { const v = varint(); return v % 2 ? -(v + 1) / 2 : v / 2; };
  const value = type => {
    switch (type) {
      case 1: case 2: return type === 1;
      case 3: return (b[p++] << 24) >> 24;
      case 4: case 5: case 6: return int();
      case 7: p += 8; return new DataView(b.buffer, b.byteOffset + p - 8, 8).getFloat64(0, true);
      case 8: { const n = varint(); p += n; return b.subarray(p - n, p); }
      case 9: case 10: {
        const h = b[p++], t = h & 15, n = h >> 4 === 15 ? varint() : h >> 4;
        return Array.from({ length: n }, () => (t === 1 || t === 2 ? b[p++] === 1 : value(t)));
      }
      case 11: {
        const n = varint(), h = n ? b[p++] : 0;
        return Array.from({ length: n }, () => [value(h >> 4), value(h & 15)]);
      }
      case 12: return struct();
    }
    throw new Error(`parquet: thrift type ${type} at ${p}`);
  };
  const struct = () => {
    const out = {};
    for (let id = 0, h = b[p++]; h; h = b[p++]) {
      id = h >> 4 ? id + (h >> 4) : int();
      out[id] = value(h & 15);
    }
    return out;
  };
  return [struct(), p];
}

// The footer of a file of size bytes: { numRows, createdBy, meta, schema,
// leaves, rowGroups }. meta has the key-value metadata (GeoParquet's 'geo');
// schema is the tree of columns, leaves its leaf columns in file order, each
// with its path ('bbox.xmin'), physical type and its maximum definition and
// repetition levels (def, rep). A row group is { numRows, columns }, with a
// column chunk of each leaf: where it lies, its codec, its number of values
// (nulls included) and its statistics.
export async function openParquet(readRange, size, codecs = {}) {
  const end = await readRange(size - 8, 8), n = new DataView(end.buffer, end.byteOffset, 8).getUint32(0, true);
  if (utf8.decode(end.subarray(4)) !== 'PAR1') fail('not a Parquet file');
  const [f] = thrift(await readRange(size - 8 - n, n), 0);
  const { schema, leaves } = schemaOf(f[2]);
  const rowGroups = f[4].map(g => ({
    numRows: g[3],
    columns: g[1].map((c, i) => {
      const m = c[3], leaf = leaves[i];
      const start = m[11] > 0 && m[11] < m[9] ? m[11] : m[9];
      return { start, length: m[7], codec: m[4], numValues: m[5], stats: statsOf(leaf, m[12]) };
    }),
  }));
  const meta = Object.fromEntries((f[5] ?? []).map(kv => [utf8.decode(kv[1]), kv[2] && utf8.decode(kv[2])]));
  return { size, numRows: f[3], createdBy: f[6] && utf8.decode(f[6]), meta, schema, leaves, rowGroups, readRange, codecs: { ZSTD: unzstd, ...codecs } };
}

// The files of a plan of GET /api/overture/plan (docs/server.md, "Baking on
// the device"), each as openParquet gives a file but with only the row
// groups that meet the plan's box and without statistics: the server read
// the footers. readRange(path, offset, length) gives a Promise of bytes.
export function fromPlan(plan, readRange, codecs = {}) {
  const { schema, leaves } = schemaOf(plan.schema);
  return plan.files.map((path, k) => ({
    path, schema, leaves, rowGroups: plan.groups.filter(g => g.file === k),
    readRange: (offset, length) => readRange(path, offset, length), codecs: { ZSTD: unzstd, ...codecs },
  }));
}

// The tree of columns from the flat list in the footer (or of a plan, whose
// names are strings already). Each node has its
// name, repetition, and the definition and repetition levels at which it is
// there (def, rep); a group its children and the leaves below it.
function schemaOf(elements) {
  const leaves = [];
  let k = 0;
  const walk = (path, def, rep) => {
    const e = elements[k++], name = typeof e[4] === 'string' ? e[4] : utf8.decode(e[4]), repetition = path ? (e[3] ?? REQUIRED) : REQUIRED;
    const node = { name, repetition, def: def + (repetition !== REQUIRED), rep: rep + (repetition === REPEATED) };
    path = path ? [...path, name] : [];
    if (e[5] === undefined) {
      const logical = e[10] ?? {};
      Object.assign(node, { path: path.join('.'), type: TYPES[e[1]], size: e[2], leaves: [leaves.length] });
      node.string = [0, 4, 19].includes(e[6]) || Boolean(logical[1] || logical[4] || logical[12]);
      node.unsigned = [11, 12, 13, 14].includes(e[6]) || (logical[10] && !logical[10][2]);
      leaves.push(node);
      return node;
    }
    node.children = Array.from({ length: e[5] }, () => walk(path, node.def, node.rep));
    node.leaves = node.children.flatMap(c => c.leaves);
    // A list or a map: its one repeated child holds the items. In a list of
    // three levels that child's one child is the item (the spec's rules for
    // older files); in a map it is a key and a value.
    const list = e[6] === 3 || e[10]?.[3], map = e[6] === 1 || e[6] === 2 || e[10]?.[2];
    const [r] = node.children;
    if ((list || map) && node.children.length === 1 && r.repetition === REPEATED) {
      node.items = true;
      if (map && r.children) r.pair = true;
      else if (r.children?.length === 1 && r.name !== 'array' && r.name !== `${name}_tuple`) r.item = true;
    }
    return node;
  };
  return { schema: walk(null, 0, 0), leaves };
}

function statsOf(leaf, s) {
  if (!s || leaf.type === 'INT96') return null;
  // The old min and max are sorted as signed bytes: wrong for text.
  const old = !leaf.type.endsWith('BYTE_ARRAY');
  const [min, max] = [s[6] ?? (old ? s[2] : undefined), s[5] ?? (old ? s[1] : undefined)];
  return min && max ? { min: scalar(leaf, min), max: scalar(leaf, max), nulls: s[3] } : { nulls: s[3] };
}

function scalar(leaf, b) {
  if (leaf.type.endsWith('BYTE_ARRAY')) return leaf.string ? utf8.decode(b) : new Uint8Array(b);
  const out = store(leaf, 1);
  plain(leaf, b, 0, out, 0, 1);
  return out[0];
}

// The statistics of the leaf column at path ('bbox.xmin') in row group g:
// { min, max, nulls }, min and max only where the file has both (as
// pyarrow), or null where it has none.
export function stats(file, g, path) {
  const i = file.leaves.findIndex(l => l.path === path);
  return i < 0 ? fail(`no column ${path}`) : file.rowGroups[g].columns[i].stats;
}

// The row groups that may have rows whose box meets [w, s, e, n]: by the
// statistics of the box's columns, as bake.py filters the rows (xmin < e,
// xmax > w, ymin < n, ymax > s). A row group without them is kept.
export function groupsInBox(file, [w, s, e, n], box = 'bbox') {
  return file.rowGroups.flatMap((g, i) => {
    const [x0, x1, y0, y1] = ['xmin', 'xmax', 'ymin', 'ymax'].map(k => stats(file, i, `${box}.${k}`));
    const off = (st, test) => st?.min !== undefined && test(st);
    return off(x0, st => st.min >= e) || off(x1, st => st.max <= w) || off(y0, st => st.min >= n) || off(y1, st => st.max <= s) ? [] : [i];
  });
}

// The rows of row group g, of the top-level columns named, one by one: a
// caller may drop each once read. Only those columns' chunks are fetched,
// in one range where they lie together, and decoded one after the other.
// where: [one of names, test], or [[some of names], test]: those columns
// are read first, test gets a row's values of them, and only the rows that
// pass are read further and yielded. The other columns are fetched only if
// a row passes, and a page of a column of one leaf is not even
// decompressed when no row of it does.
export async function readRows(file, g, names, { where } = {}) {
  const group = file.rowGroups[g];
  const nodes = names.map(name => file.schema.children.find(c => c.name === name) ?? fail(`no column ${name}`));
  const cur = [];
  let keep = null;
  if (where) {
    const first = [where[0]].flat().map(name => nodes[names.indexOf(name)] ?? fail(`no column ${name} among those read`));
    await load(file, g, first.flatMap(n => n.leaves), cur, null);
    const reads = first.map(n => reader(n, cur)), test = where[1];
    keep = new Uint8Array(group.numRows);
    let any = 0;
    for (let r = 0; r < group.numRows; r++) any |= keep[r] = test(...reads.map(read => read())) ? 1 : 0;
    for (const i of first.flatMap(n => n.leaves)) cur[i].i = cur[i].v = 0;
    if (!any) return [][Symbol.iterator]();
  }
  // A page can be passed over in a column of one leaf: its levels are a row each.
  const single = new Set(nodes.filter(n => n.leaves.length === 1 && !file.leaves[n.leaves[0]].rep).map(n => n.leaves[0]));
  await load(file, g, nodes.flatMap(n => n.leaves).filter(i => !cur[i]), cur, keep, single);
  const fields = nodes.map(n => [n.name, reader(n, cur), reader(n, cur, true)]);
  return (function* rows() {
    for (let r = 0; r < group.numRows; r++) {
      if (keep && !keep[r]) {
        for (const f of fields) f[2]();
        continue;
      }
      const row = {};
      for (const [name, read] of fields) row[name] = read();
      yield row;
    }
  })();
}

// The chunks of the leaves (indices) of row group g into cur: fetched, a run
// of them side by side in one range, then decoded one by one.
async function load(file, g, leaves, cur, keep, single) {
  const group = file.rowGroups[g], runs = [];
  for (const i of [...leaves].sort((a, b) => group.columns[a].start - group.columns[b].start)) {
    const c = group.columns[i], last = runs.at(-1);
    if (last && last.end === c.start) { last.end += c.length; last.leaves.push(i); }
    else runs.push({ start: c.start, end: c.start + c.length, leaves: [i] });
  }
  const bytes = await Promise.all(runs.map(r => file.readRange(r.start, r.end - r.start)));
  for (const [k, r] of runs.entries()) {
    for (const i of r.leaves) {
      const c = group.columns[i], at = c.start - r.start;
      cur[i] = await chunk(file, file.leaves[i], c, bytes[k].subarray(at, at + c.length), single?.has(i) ? keep : null);
    }
    bytes[k] = null;
  }
}

function fail(why) { throw new Error(`parquet: ${why}`); }

async function inflate(file, codec, bytes, size) {
  if (codec === 0) return bytes;
  const name = CODECS[codec], unpack = file.codecs[name] ?? fail(`no codec for ${name}`);
  const out = await unpack(bytes, size);
  return out.length === size ? out : fail(`${name} gave ${out.length} bytes, not ${size}`);
}

// One column chunk, page by page: its levels and its values, those that are
// there, in order. i and v are where a reader is in them.
// keep: the rows read, of a leaf with a level a row; a page of none of
// them is passed over, its levels left at none (or, of a required leaf,
// its values left empty).
async function chunk(file, leaf, col, bytes, keep) {
  const n = col.numValues;
  const c = { def: leaf.def ? new Uint8Array(n) : null, rep: leaf.rep ? new Uint8Array(n) : null, values: store(leaf, n), i: 0, v: 0, n };
  let dict = null, at = 0, nv = 0;
  for (let p = 0; p < bytes.length;) {
    const [h, q] = thrift(bytes, p);
    p = q + h[3];
    if (h[1] === DICTIONARY_PAGE) {
      dict = store(leaf, h[7][1]);
      plain(leaf, await inflate(file, col.codec, bytes.subarray(q, p), h[2]), 0, dict, 0, dict.length);
      if (leaf.string) for (let k = 0; k < dict.length; k++) dict[k] = utf8.decode(dict[k]);
    } else if (h[1] === DATA_PAGE) {
      const d = h[5], count = d[1];
      if (at + count > n) fail(`${leaf.path} has more values than its ${n}`);
      if (keep && !keep.subarray(at, at + count).includes(1)) {
        if (!c.def) nv += count;
        at += count;
        continue;
      }
      const page = await inflate(file, col.codec, bytes.subarray(q, p), h[2]);
      if ((c.rep && d[4] !== RLE) || (c.def && d[3] !== RLE)) fail(`${leaf.path}: levels not in RLE`);
      let o = 0, m = count;
      if (c.rep) o = levels(page, o, leaf.rep, count, c.rep, at);
      if (c.def) {
        o = levels(page, o, leaf.def, count, c.def, at);
        m = 0;
        for (let k = at; k < at + count; k++) m += c.def[k] === leaf.def;
      }
      if (d[2] === PLAIN) plain(leaf, page, o, c.values, nv, m);
      else if (d[2] === RLE_DICTIONARY || d[2] === PLAIN_DICTIONARY) {
        if (!dict) fail(`${leaf.path}: indices without a dictionary`);
        const ix = new Uint32Array(m);
        if (m) hybrid(page, o + 1, page.length, page[o], m, ix, 0);
        for (let k = 0; k < m; k++) c.values[nv + k] = dict[ix[k]];
      } else fail(`${leaf.path}: ${ENCODINGS[d[2]]} pages are not read`);
      at += count;
      nv += m;
    } else if (h[1] === DATA_PAGE_V2) fail(`${leaf.path}: data pages of version 2 are not read`);
  }
  return at === n ? c : fail(`${leaf.path} has ${at} values, not ${n}`);
}

// Levels of a data page of version 1: their length, then the hybrid.
function levels(b, o, max, count, out, at) {
  const len = new DataView(b.buffer, b.byteOffset + o, 4).getUint32(0, true);
  hybrid(b, o + 4, o + 4 + len, 32 - Math.clz32(max), count, out, at);
  return o + 4 + len;
}

// The RLE/bit-packed hybrid of levels and dictionary indices: n values of
// w bits from b[p..end) into out from at. A run is a count and one value;
// bit-packed are groups of eight values, low bits first.
function hybrid(b, p, end, w, n, out, at) {
  if (w > 24) fail(`values of ${w} bits`);
  const stop = at + n, mask = (1 << w) - 1;
  while (at < stop && p < end) {
    let h = 0, s = 0, c;
    do { c = b[p++]; h += (c & 127) * 2 ** s; s += 7; } while (c & 128);
    if (h % 2) {
      const groups = (h - 1) / 2, next = p + groups * w;
      let acc = 0, bits = 0;
      for (let k = Math.min(groups * 8, stop - at); k > 0; k--) {
        while (bits < w) { acc |= b[p++] << bits; bits += 8; }
        out[at++] = acc & mask;
        acc >>>= w;
        bits -= w;
      }
      p = next;
    } else {
      let v = 0;
      for (let j = 0; j < w; j += 8) v |= b[p++] << j;
      const k = Math.min(h / 2, stop - at);
      out.fill(v, at, at + k);
      at += k;
    }
  }
  if (at < stop) fail('levels or indices end early');
}

function store(leaf, n) {
  if (leaf.type === 'INT32') return leaf.unsigned ? new Uint32Array(n) : new Int32Array(n);
  if (leaf.type === 'FLOAT') return new Float32Array(n);
  if (leaf.type === 'DOUBLE') return new Float64Array(n);
  return new Array(n);
}

// n values in PLAIN from b[o..] into out from at. Numbers are copied as
// they lie, little-endian, as every phone and computer is; to a buffer of
// their own first, for the alignment.
function plain(leaf, b, o, out, at, n) {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  switch (leaf.type) {
    case 'BOOLEAN':
      for (let k = 0; k < n; k++) out[at + k] = ((b[o + (k >> 3)] >> (k & 7)) & 1) === 1;
      return;
    case 'INT32': case 'FLOAT': case 'DOUBLE':
      out.set(new out.constructor(new Uint8Array(b.subarray(o, o + out.BYTES_PER_ELEMENT * n)).buffer), at);
      return;
    case 'INT64':
      for (let k = 0; k < n; k++, o += 8) {
        const hi = leaf.unsigned ? dv.getUint32(o + 4, true) : dv.getInt32(o + 4, true);
        out[at + k] = hi >= -0x200000 && hi < 0x200000 ? hi * 2 ** 32 + dv.getUint32(o, true)
          : leaf.unsigned ? dv.getBigUint64(o, true) : dv.getBigInt64(o, true);
      }
      return;
    case 'BYTE_ARRAY':
      for (let k = 0; k < n; k++) {
        const len = dv.getUint32(o, true), v = b.subarray(o + 4, o + 4 + len);
        out[at + k] = v;
        o += 4 + len;
      }
      return;
    case 'FIXED_LEN_BYTE_ARRAY':
      for (let k = 0; k < n; k++, o += leaf.size) out[at + k] = b.subarray(o, o + leaf.size);
      return;
  }
  fail(`${leaf.type} values are not read`);
}

// Rows from the levels (Dremel's assembly): a function that reads the value
// of node in the next slot of the columns below it. The levels of any one
// leaf below say whether node is there; where it is not, or is an empty
// list, each leaf below has one entry for it. dry: it only moves on.
function reader(node, cur, dry) {
  const first = cur[node.leaves[0]], below = node.leaves.map(i => cur[i]);
  const level = () => (first.def ? first.def[first.i] : 0);
  const skip = () => { for (const c of below) c.i++; };
  const value = content(node, cur, dry);
  if (node.repetition === REPEATED) {
    return () => {
      if (level() < node.def) { skip(); return dry ? null : []; }
      const out = dry ? null : [];
      do {
        const v = value();
        out?.push(v);
      } while (first.i < first.n && first.rep[first.i] === node.rep);
      return out;
    };
  }
  if (node.repetition === OPTIONAL) return () => (level() < node.def ? (skip(), null) : value());
  return value;
}

// What node holds once it is there: a leaf its value (text decoded only
// now, of the rows read), a list or map the array of its repeated child,
// that child the item or [key, value], a struct an object of its fields.
function content(node, cur, dry) {
  if (!node.children) {
    const c = cur[node.leaves[0]];
    if (dry) return () => { c.i++; c.v++; };
    return () => {
      c.i++;
      const v = c.values[c.v++];
      return node.string && v instanceof Uint8Array ? utf8.decode(v) : v;
    };
  }
  if (node.items || node.item) return reader(node.children[0], cur, dry);
  const fields = node.children.map(c => [c.name, reader(c, cur, dry)]);
  if (dry) return () => { for (const f of fields) f[1](); };
  if (node.pair) return () => [fields[0][1](), fields[1]?.[1]() ?? null];
  return () => {
    const o = {};
    for (const [name, read] of fields) o[name] = read();
    return o;
  };
}
