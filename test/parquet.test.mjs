import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { openParquet, readRows, stats, groupsInBox } from '../web/js/engine/parquet.js';
import { unzstd } from '../web/js/engine/zstd.js';

// A Parquet file with the kinds of columns Overture Maps has, and the rows
// and statistics pyarrow reads from it: test/data/make.py makes them.
const bytes = name => new Uint8Array(readFileSync(new URL(`data/${name}`, import.meta.url)));
const want = JSON.parse(readFileSync(new URL('data/overture.json', import.meta.url), 'utf8'));
const NAMES = Object.keys(want.groups[0].rows[0]);

function open(name, codecs) {
  const b = bytes(name), ranges = [];
  const read = async (offset, length) => { ranges.push([offset, length]); return b.subarray(offset, offset + length); };
  return openParquet(read, b.length, codecs).then(file => Object.assign(file, { ranges }));
}

// Bytes and integers past 2^53 as make.py writes them in JSON.
function plain(v) {
  if (v instanceof Uint8Array) return { $bytes: Buffer.from(v).toString('base64') };
  if (typeof v === 'bigint') return { $int64: String(v) };
  if (Array.isArray(v)) return v.map(plain);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plain(x)]));
  return v;
}

const rows = async (file, g, names = NAMES) => plain([...(await readRows(file, g, names))]);
const pick = (list, names) => list.map(r => Object.fromEntries(names.map(n => [n, r[n]])));

test('the footer: its rows, its row groups and every leaf column with its levels', async () => {
  const file = await open('overture.parquet');
  assert.equal(file.numRows, want.numRows);
  assert.equal(file.createdBy, want.createdBy);
  assert.deepEqual(file.rowGroups.map(g => g.numRows), want.groups.map(g => g.rows.length));
  assert.deepEqual(file.leaves.map(l => ({ name: l.path, type: l.type, def: l.def, rep: l.rep })), want.leaves);
  assert.equal(JSON.parse(file.meta.geo).primary_column, 'geometry', 'the key-value metadata');
  assert.deepEqual(file.schema.children.map(c => c.name), NAMES, 'the top-level columns, in order');
  const [, n] = file.ranges[1];
  assert.deepEqual(file.ranges, [[file.size - 8, 8], [file.size - 8 - n, n]], 'its length, then the footer');
});

// Structs, lists of three levels, maps, lists in structs in lists, nulls
// and empty lists at every level; text from dictionaries and from PLAIN
// pages after the dictionary fell back; several pages a column chunk.
test('every row of every row group, as pyarrow reads it', async () => {
  const file = await open('overture.parquet');
  for (const [g, group] of want.groups.entries()) assert.deepEqual(await rows(file, g), group.rows, `row group ${g}`);
  const all = want.groups.flatMap(g => g.rows), names = all.map(r => r.names);
  assert.ok(names.includes(null) && names.some(n => n?.primary === null && n.common === null && n.rules === null), 'the file has a null struct and null fields');
  assert.ok(names.some(n => n?.common?.length === 0) && names.some(n => n?.common?.some(([, v]) => v === null)), 'an empty map and a null value');
  assert.ok(names.some(n => n?.rules?.includes(null)) && names.some(n => n?.rules?.some(r => r?.between?.includes(null))), 'null items in lists');
  assert.ok(all.some(r => r.big?.$int64) && all.some(r => Number.isInteger(r.big)), 'an INT64 past 2^53 is a BigInt, else a Number');
  assert.ok(all.some(r => r.count > 2 ** 31), 'a UINT32 stays unsigned');
  assert.ok(all.some(r => r.class?.startsWith('\ufeff')), 'text keeps a byte order mark it starts with');
});

test('the statistics of each column chunk, and a column that is not there', async () => {
  const file = await open('overture.parquet');
  for (const [g, group] of want.groups.entries()) {
    for (const leaf of file.leaves) {
      const s = stats(file, g, leaf.path);
      assert.deepEqual(plain(s.min === undefined ? { nulls: s.nulls } : s), group.stats[leaf.path], `${leaf.path} in ${g}`);
    }
  }
  assert.throws(() => stats(file, 0, 'bbox.zmin'), /no column bbox.zmin/);
  await assert.rejects(readRows(file, 0, ['nothing']), /no column nothing/);
});

test('only the chunks of the columns asked for are fetched, those side by side in one range', async () => {
  const file = await open('overture.parquet');
  const chunk = (g, name) => file.rowGroups[g].columns[file.leaves.findIndex(l => l.path === name)];
  const span = (g, from, to) => [chunk(g, from).start, chunk(g, to).start + chunk(g, to).length - chunk(g, from).start];
  file.ranges.length = 0;
  assert.deepEqual(await rows(file, 1, ['bbox', 'version', 'id']), pick(want.groups[1].rows, ['bbox', 'version', 'id']));
  assert.deepEqual(file.ranges, [span(1, 'id', 'bbox.ymax')], 'id, version and bbox lie together');
  file.ranges.length = 0;
  assert.deepEqual(await rows(file, 2, ['height', 'names']), pick(want.groups[2].rows, ['height', 'names']));
  assert.deepEqual(file.ranges, [span(2, 'names.primary', 'names.rules.list.element.between.list.element'), span(2, 'height', 'height')]);
});

test('the row groups whose bbox statistics meet a box', async () => {
  const file = await open('overture.parquet');
  const box = g => ['xmin', 'xmax', 'ymin', 'ymax'].map(k => want.groups[g].stats[`bbox.${k}`]);
  const [[x0], [, x1], [y0], [, y1]] = [0, 1, 2].map(box).flatMap(b => b.map(s => [s.min, s.max])).reduce(
    (a, [lo, hi], i) => (a[i % 4] = [Math.min(a[i % 4][0], lo), Math.max(a[i % 4][1], hi)], a), [[1e9, -1e9], [1e9, -1e9], [1e9, -1e9], [1e9, -1e9]]);
  assert.deepEqual(groupsInBox(file, [x0 - 1, y0 - 1, x1 + 1, y1 + 1]), [0, 1, 2], 'all');
  assert.deepEqual(groupsInBox(file, [x1 + 1, y0, x1 + 2, y1]), [], 'east of them all');
  const [b1] = box(1);
  assert.deepEqual(groupsInBox(file, [b1.min + 0.01, y0, b1.min + 0.02, y1]), [1], 'one');
  assert.deepEqual(groupsInBox(file, [x0 - 1, y0, box(1)[0].min, y1]), [0], 'a group that only touches the box is out, as bake.py filters rows');
  assert.deepEqual(groupsInBox(file, [x0, y1, x1, y1 + 1]), [], 'north of them all');
  for (const c of file.rowGroups[2].columns) c.stats = null;
  assert.deepEqual(groupsInBox(file, [x0, y1, x1, y1 + 1]), [2], 'a group without statistics is kept');
});

// As bake.js reads a route's box: the box of each row first, the rest
// only of the rows in it; as profile.js reads its roads, by more than one
// column first.
test('with where, only the rows whose value passes are read and yielded', async () => {
  const file = await open('overture.zstd.parquet'), all = want.groups[0].rows;
  const inside = b => b !== null && b.xmin < all[5].bbox.xmin;
  const got = await readRows(file, 0, NAMES, { where: ['bbox', inside] });
  assert.deepEqual(plain([...got]), all.filter(r => inside(r.bbox)));
  assert.ok(all.some(r => !inside(r.bbox)) && all.some(r => inside(r.bbox)), 'some in, some out');
  file.ranges.length = 0;
  assert.deepEqual([...await readRows(file, 0, NAMES, { where: ['bbox', () => false] })], []);
  assert.equal(file.ranges.length, 1, 'no row passes: only the box is fetched');
  // Of several columns: the test has a row's value of each, in order.
  const both = (b, c) => inside(b) && c !== null;
  const two = await readRows(file, 0, NAMES, { where: [['bbox', 'class'], both] });
  assert.deepEqual(plain([...two]), all.filter(r => both(r.bbox, r.class)));
  assert.ok(all.some(r => inside(r.bbox) && r.class === null) && all.some(r => both(r.bbox, r.class)), 'the second column counts');
});

// The first row group again with ZSTD, as all of Overture's pages are:
// read through zstd.js unless a caller gives its own codec.
test('pages compressed with ZSTD are read as pyarrow reads them', async () => {
  const file = await open('overture.zstd.parquet');
  assert.ok(file.rowGroups[0].columns.every(c => c.codec === 6), 'every chunk is ZSTD');
  assert.deepEqual(await rows(file, 0), want.groups[0].rows);
});

test('a caller may give a codec, which gets each page with its size', async () => {
  const calls = [];
  const own = (b, size) => { calls.push(size); return unzstd(b, size); };
  const file = await open('overture.zstd.parquet', { ZSTD: own });
  assert.deepEqual(await rows(file, 0), want.groups[0].rows);
  assert.ok(calls.length > file.leaves.length, 'every page, the dictionaries too');
  const slow = await open('overture.zstd.parquet', { ZSTD: async (b, size) => unzstd(b, size) });
  assert.deepEqual(await rows(slow, 0, ['names']), pick(want.groups[0].rows, ['names']), 'a codec may give a Promise');
  const short = await open('overture.zstd.parquet', { ZSTD: b => unzstd(b).subarray(1) });
  await assert.rejects(readRows(short, 0, ['id']), /ZSTD gave \d+ bytes, not \d+/);
  const snappy = await open('overture.zstd.parquet');
  for (const c of snappy.rowGroups[0].columns) c.codec = 1;
  await assert.rejects(readRows(snappy, 0, ['id']), /no codec for SNAPPY/);
});
