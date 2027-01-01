// A route's world baked (web/js/engine/bake.js): the worlds of the app's own
// routes (make worlds), and how the server bakes a route of one's own,
// whole or in pieces, and a square of land beside a route's world
// (docs/server.md, "Worlds of one's own").
//
//   node routes/bake.mjs <id | file.gpx> [--out file.bin] [--server URL] [--cache <dir> --cache-mb <n>]
//   node routes/bake.mjs --pieces <dir> [--server URL] [--cache <dir> --cache-mb <n>] <route.json | square.json | file.gpx | ->
//   node routes/bake.mjs --profile [--server URL] [--cache <dir> --cache-mb <n>] <route.json | file.gpx | ->
//   node routes/bake.mjs --release    # which release of Overture Maps a bake without --server reads
//
// One of the app's routes (web/roads/<id>.json) is baked whole with its
// settings in routes/<id>.json, to web/worlds/<id>.bin; a GPX file with
// bake.js's defaults, to the file beside it (.bin).
//
// --pieces bakes a route as the server does: from {"points": [[lat, lon,
// ele?], ...]} (as POST /api/worlds takes it; "key" names the worlds), in a
// file or on stdin (-), or from a GPX file as the app reads it. Whole, as
// one piece, where its world is at most 20 km a side (bake.js's SIDE); else in
// pieces of some 5 km of route (PIECE), one after the other, each in the
// frame of the route's first point and with its own box round its stretch:
// its world as <dir>/<i>-<hash>.bin, named by its bytes, and
// <dir>/index.json says which metres along the route each covers and its
// file. All is made in <dir>.part and renamed when it is
// whole; on a failure nothing is left. On stdout a line of JSON: first the
// pieces it will bake ({plan: [{from, to, at}, ...]}), then as each stage
// begins {piece, pieces, stage, mb}, once piece k is written there {made:
// k, file}, and at the end {done, ...the numbers}. A square of land,
// {"origin", "square", "far"} as POST /api/worlds takes it, goes the same
// way: one piece, of no length along a route.
//
// --profile gives the heights of a route taken as --pieces takes it, for
// one posted without them (profile.js): on stdout a line {ele: [...]} of
// the height map's, then {ele: [...], done, ...the numbers} with those
// straightened over the bridges and through the tunnels it rides.
//
// Overture's bytes come straight from S3, FETCHES requests at once, a range
// of more than PART bytes in parts; with --cache each part is kept in that
// folder, --cache-mb MB at most (the least recently used go): pieces side
// by side read many of the same row groups. With --server the plans and the
// heights come from that Indoor Tourist server, which answers only this process (it
// passes INDOOR_TOURIST_BAKE_TOKEN in its environment). Without it the plans are
// made here: which files of a type lie where it learns once from the last
// 64 KB of each (GeoParquet's box of the file, some 60 MB of all ten
// types), kept in ROUTES_DATA/overture/ (routes/data/ unless set); then it
// reads the footers of only the files round the route. Height tiles are
// then kept in heights/ there (TILE_CACHE).
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, unlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bake, defaults, SIDE, THEMES, worldBox } from '../web/js/engine/bake.js';
import { COVER_URL } from '../web/js/engine/cover.js';
import { openParquet, groupsInBox, readRows } from '../web/js/engine/parquet.js';
import { crossings, heightsAlong, straighten, BRIDGE, TUNNEL } from '../web/js/engine/profile.js';
import { build, meters, parseGpx } from '../web/js/engine/route.js';

const HERE = new URL('.', import.meta.url).pathname;
const DATA = process.env.ROUTES_DATA || join(HERE, 'data');
const S3 = 'https://overturemaps-us-west-2.s3.us-west-2.amazonaws.com/';
// The heights: Mapterhorn's tiles, as server/overture.go's mapterhorn.
const MAPTERHORN = 'https://tiles.mapterhorn.com/{z}/{x}/{y}.webp';
const FETCHES = 16, PART = 1 << 20, PIECE = 5000;
// The index's version: the server bakes again a world of an older one (server/worlds.go's worldV).
// 2: a route that fits is one piece; 3: its files named by their bytes; 4: the route's own roads among the roads;
// 5: the kind of road the route rides, found by following it (follow.js); 6: the far view round the far ground;
// 7: heights by Mapterhorn; 8: what covers the land far off;
// 9: its region by what grows there.
const WORLD_V = 9;
// Fetching, again after a while when it fails, also halfway through its body: read gives what came of it.
async function get(url, init, ok, read) {
  for (let k = 0; ; k++) {
    try {
      const r = await fetch(url, init);
      if (r.status === 503 && k < 20) { await sleep(1000 * (+r.headers.get('retry-after') || 5)); continue; }
      if (!ok.includes(r.status)) throw new Error(`${url.split('?')[0]}: ${r.status} ${(await r.text()).slice(0, 200)}`);
      return await read(r);
    } catch (e) {
      if (k >= 4) throw e;
      await sleep(1000 * (k + 1));
    }
  }
}
const sleep = ms => new Promise(res => setTimeout(res, ms));
async function range(url, start, length) {
  const b = await get(url, { headers: { Range: `bytes=${start}-${start + length - 1}` } }, [206], whole);
  if (b.length !== length) throw new Error(`${url}: ${b.length} bytes, not ${length}`);
  return b;
}

// At most n of fn at once: queue(fn) → a Promise of fn's.
function limiter(n) {
  let busy = 0;
  const waiting = [];
  const next = () => {
    if (busy >= n || !waiting.length) return;
    busy++;
    const [fn, ok, no] = waiting.shift();
    fn().then(ok, no).finally(() => { busy--; next(); });
  };
  return fn => new Promise((ok, no) => { waiting.push([fn, ok, no]); next(); });
}

// What came, or null where there is no such thing.
const whole = async r => (r.status === 404 ? null : new Uint8Array(await r.arrayBuffer()));
// A part of a file of what covers the land far off (cover.js), kept beside the height tiles; none of a file at sea.
async function covering(file, at, length) {
  const dir = join(DATA, 'cover'), p = join(dir, `${file}-${at}-${length}`);
  if (!existsSync(p)) {
    const b = await get(COVER_URL + file, { headers: { Range: `bytes=${at}-${at + length - 1}` } }, [206, 404], whole);
    mkdirSync(dir, { recursive: true });
    writeFileSync(p + '.part', b || '');
    renameSync(p + '.part', p);
  }
  const b = new Uint8Array(readFileSync(p));
  return b.length ? b : null;
}
// Height tiles kept on disk; one there is none of as an empty file.
async function tile(url, z, x, y) {
  const dir = process.env.TILE_CACHE || join(DATA, 'heights'), p = join(dir, `${z}-${x}-${y}.webp`);
  if (!existsSync(p)) {
    const b = await get(url, undefined, [200, 404], whole);
    mkdirSync(dir, { recursive: true });
    writeFileSync(p + '.part', b || '');
    renameSync(p + '.part', p);
  }
  const b = new Uint8Array(readFileSync(p));
  return b.length ? b : null;
}

// ---------- Overture's bytes: from S3, kept on disk ----------

// Parts of files kept in dir, mb MB at most: by file and range, each part a
// file named by their hash. The least recently used go first, also of an
// earlier run (a file's time is when it was last used); a file half written
// (.tmp-) goes at the start.
function partsKept(dir, mb) {
  mkdirSync(dir, { recursive: true });
  const most = mb * 1e6, used = new Map();
  let size = 0;
  const all = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (name.startsWith('.tmp-')) { rmSync(p, { force: true }); continue; }
    try { const st = statSync(p); all.push([name, st.size, st.mtimeMs]); } catch {}
  }
  for (const [name, n] of all.sort((a, b) => a[2] - b[2])) { used.set(name, n); size += n; }
  const room = () => {
    for (const [name, n] of used) {
      if (size <= most) break;
      used.delete(name);
      size -= n;
      try { unlinkSync(join(dir, name)); } catch {}
    }
  };
  room();
  return {
    get(name) {
      try {
        const b = new Uint8Array(readFileSync(join(dir, name)));
        const n = used.get(name) ?? b.length;
        used.delete(name);
        used.set(name, n);
        const now = new Date();
        utimesSync(join(dir, name), now, now);
        return b;
      } catch {
        return null;
      }
    },
    put(name, b) {
      const tmp = join(dir, `.tmp-${process.pid}-${name}`);
      try {
        writeFileSync(tmp, b);
        renameSync(tmp, join(dir, name));
      } catch {
        rmSync(tmp, { force: true });
        return;
      }
      size += b.length - (used.get(name) ?? 0);
      used.delete(name);
      used.set(name, b.length);
      room();
    },
  };
}

// bytes(path, start, length) of Overture's files on S3 (path from the
// bucket's root), FETCHES requests at once, a range in parts of PART; each
// part from kept when it has it. counts: what came from S3, and from kept.
function fromS3(kept, counts) {
  const queue = limiter(FETCHES);
  const part = async (path, start, length) => {
    const name = kept && createHash('sha256').update(`${path}:${start}:${length}`).digest('hex').slice(0, 32);
    const had = kept?.get(name);
    if (had?.length === length) {
      counts.hits++;
      counts.hitBytes += length;
      return had;
    }
    const b = await queue(() => range(S3 + path, start, length));
    counts.s3 += length;
    kept?.put(name, b);
    return b;
  };
  return async (path, start, length) => {
    if (length <= PART) return part(path, start, length);
    const out = new Uint8Array(length), parts = [];
    for (let at = 0; at < length; at += PART) parts.push(part(path, start + at, Math.min(PART, length - at)).then(b => out.set(b, at)));
    await Promise.all(parts);
    return out;
  };
}

// ---------- the sources: an Indoor Tourist server for the plans and heights ----------

// Its plans name the files from the release; S3 has them from its root.
export const viaServer = (base, bytes) => {
  const headers = { 'X-Bake-Token': process.env.INDOOR_TOURIST_BAKE_TOKEN || '' };
  return {
    plan: async (type, [w, s, e, n]) => {
      const p = await get(`${base}/api/overture/plan?theme=${type}&bbox=${w},${s},${e},${n}`, { headers }, [200], r => r.json());
      p.files = p.files.map(f => `release/${p.release}/${f}`);
      return p;
    },
    bytes,
    dem: (z, x, y) => get(`${base}/api/dem/${z}/${x}/${y}.webp`, { headers }, [200, 404], whole),
    cover: (file, at, length) => get(COVER_URL + file, { headers: { Range: `bytes=${at}-${at + length - 1}` } }, [206, 404], whole),
  };
};

// ---------- the sources: S3 and Mapterhorn, and plans made here ----------

// Overture Maps' release: OVERTURE_RELEASE, else, as S3 keeps one 60 days, the newest there that has been
// out a week (one just out may still be on its way there), as server/overture.go's current. Asked once.
let asked;
const release = () => (asked ??= process.env.OVERTURE_RELEASE ? Promise.resolve(process.env.OVERTURE_RELEASE)
  : get(`${S3}?list-type=2&prefix=release/&delimiter=/`, undefined, [200], r => r.text()).then(xml => {
    const found = newestOf([...xml.matchAll(/<Prefix>release\/([^<]+)\/<\/Prefix>/g)].map(m => m[1]), Date.now());
    if (!found) throw new Error('no release of Overture Maps in its bucket');
    return found;
  }));
export function newestOf(there, now) {
  const all = there.filter(r => /^\d{4}-\d\d-\d\d\.\d+$/.test(r)).sort();
  return all.findLast(r => now - Date.parse(r.slice(0, 10)) >= 7 * 864e5) ?? all[0];
}

// The files of a type and the box of each, from the last 64 KB of each
// file, where GeoParquet's metadata says it; null where it does not.
async function filesOf(path) {
  const RELEASE = await release(), keep = join(DATA, 'overture', RELEASE, `${path.replace(/\W+/g, '_')}.json`);
  if (existsSync(keep)) return JSON.parse(readFileSync(keep, 'utf8'));
  const files = [];
  for (let token = ''; ;) {
    const xml = await get(`${S3}?list-type=2&prefix=release/${RELEASE}/${path}/${token && `&continuation-token=${encodeURIComponent(token)}`}`, undefined, [200], r => r.text());
    for (const [, key, size] of xml.matchAll(/<Key>([^<]+)<\/Key>.*?<Size>(\d+)<\/Size>/g)) if (key.endsWith('.parquet')) files.push([key, +size]);
    token = /<NextContinuationToken>([^<]+)</.exec(xml)?.[1];
    if (!token) break;
  }
  console.error(`  ${path}: ${files.length} files, their boxes once`);
  const out = await many(files, 16, async ([key, size]) => {
    const tail = new TextDecoder('latin1').decode(await range(S3 + key, Math.max(0, size - 65536), Math.min(size, 65536)));
    const at = tail.indexOf('"primary_column"'), box = at < 0 ? null : /"bbox": \[([^\]]+)\]/.exec(tail.slice(at))?.[1].split(',').map(Number);
    return [key.slice(`release/${RELEASE}/`.length), size, box?.length === 4 ? box : null];
  });
  mkdirSync(dirname(keep), { recursive: true });
  writeFileSync(keep, JSON.stringify(out));
  return out;
}

// The rows of one of Overture's types in a box, of the columns asked (and bbox): for what no world has (streets.mjs).
export async function rowsOf(type, box, columns) {
  const RELEASE = await release(), [w, s, e, n] = box, meets = b => b && b.xmin < e && b.xmax > w && b.ymin < n && b.ymax > s, out = [];
  for (const [file, size, b] of await filesOf(THEMES[type][0])) {
    if (b && !(b[0] < e && b[2] > w && b[1] < n && b[3] > s)) continue;
    const f = await openParquet((at, len) => range(`${S3}release/${RELEASE}/${file}`, at, len), size);
    for (const g of groupsInBox(f, box)) for await (const row of await readRows(f, g, [...columns, 'bbox'], { where: ['bbox', meets] })) out.push(row);
  }
  return out;
}

async function many(list, n, fn) {
  const out = new Array(list.length);
  let next = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (next < list.length) { const k = next++; out[k] = await fn(list[k], k); } }));
  return out;
}

// The footer's elements of the columns asked (and bbox), as GET
// /api/overture/plan gives them: from parquet.js's tree, which keeps all
// that reading needs (UTF8 for text, UINT for unsigned, LIST and MAP).
const TYPES = ['BOOLEAN', 'INT32', 'INT64', 'INT96', 'FLOAT', 'DOUBLE', 'BYTE_ARRAY', 'FIXED_LEN_BYTE_ARRAY'];
function elementsOf(schema, columns) {
  const want = p => columns.some(c => c === p || c.startsWith(p + '.') || p.startsWith(c + '.'));
  const out = [];
  const walk = (node, path) => {
    const e = { 4: node.name };
    if (path) e[3] = node.repetition;
    if (node.children) {
      const kids = node.children.map(c => [c, path ? `${path}.${c.name}` : c.name]).filter(([, p]) => want(p));
      e[5] = kids.length;
      if (node.items) e[6] = node.children[0].pair ? 1 : 3;
      out.push(e);
      for (const [c, p] of kids) walk(c, p);
      return;
    }
    e[1] = TYPES.indexOf(node.type);
    if (node.size !== undefined) e[2] = node.size;
    if (node.string) e[6] = 0;
    else if (node.unsigned) e[6] = node.type === 'INT64' ? 14 : 13;
    out.push(e);
  };
  walk(schema, '');
  return out;
}

export const direct = bytes => ({
  plan: async (type, box) => {
    const RELEASE = await release(), [path, columns] = THEMES[type], cols = [...columns, 'bbox'], [w, s, e, n] = box;
    const files = (await filesOf(path)).filter(([, , b]) => !b || (b[0] < e && b[2] > w && b[1] < n && b[3] > s));
    const plan = { release: RELEASE, theme: type, schema: null, files: [], groups: [] };
    for (const [file, size] of files) {
      const f = await openParquet((at, len) => range(`${S3}release/${RELEASE}/${file}`, at, len), size);
      const have = cols.filter(c => f.leaves.some(l => l.path === c || l.path.startsWith(c + '.')));
      plan.schema ??= elementsOf(f.schema, have);
      const leaves = f.leaves.filter(l => have.some(c => l.path === c || l.path.startsWith(c + '.')));
      const gs = groupsInBox(f, box);
      if (!gs.length) continue;
      plan.files.push(`release/${RELEASE}/${file}`);
      for (const g of gs) {
        const columns = leaves.map(l => f.rowGroups[g].columns[l.leaves[0]]).map(({ start, length, codec, numValues }) => ({ start, length, codec, numValues }));
        plan.groups.push({ file: plan.files.length - 1, numRows: f.rowGroups[g].numRows, columns });
      }
    }
    plan.schema ??= [{ 4: 'schema', 5: 0 }];
    return plan;
  },
  bytes,
  dem: (z, x, y) => tile(MAPTERHORN.replace('{z}', z).replace('{x}', x).replace('{y}', y), z, x, y),
  cover: covering,
});

// ---------- pieces ----------

// The pieces of a route ({lat, lon, ele}), o its bake's options: one, the
// whole route, where its world fits in one (fits), however often it rides
// the same roads; else about PIECE m each, cut where so many metres along it
// (route.js's meters, from point to point) lie. Each { from, to, at, route }:
// its metres, the number of its first point, and its points, from the last
// at or before from to the first at or after to.
export function piecesOf(r, o) {
  const N = r.lat.length, d = new Float64Array(N);
  for (let i = 1; i < N; i++) d[i] = d[i - 1] + meters(r.lat[i - 1], r.lon[i - 1], r.lat[i], r.lon[i]);
  const total = d[N - 1], n = fits(r, o) ? 1 : Math.max(1, Math.round(total / PIECE)), out = [];
  for (let k = 0, a = 0; k < n; k++) {
    const from = (k * total) / n, to = k === n - 1 ? total : ((k + 1) * total) / n;
    while (a + 1 < N && d[a + 1] <= from) a++;
    let b = a + 1;
    while (b < N - 1 && d[b] < to) b++;
    b = Math.min(b, N - 1);
    const cut = a2 => a2.slice(a, b + 1);
    out.push({ from: Math.round(from * 10) / 10, to: Math.round(to * 10) / 10, at: a, route: { lat: cut(r.lat), lon: cut(r.lon), ele: cut(r.ele) } });
  }
  return out;
}

// Whether route r is baked as one world: SIDE cells a side at most, as bake.js counts them. One of ours may be longer and narrower; one that
// a ride waits for comes sooner in pieces, and an app from before engine/world/crop.js builds one file whole, however long.
function fits(r, o) {
  const { W, H } = worldBox(r, o);
  return W <= SIDE && H <= SIDE;
}

// What --pieces bakes: a JSON file (or stdin) as POST /api/worlds takes it,
// a route or a square of land ({ origin, square, far }), or a route's GPX
// file. Its id: the key it gives, else the file's name.
function routeOf(what) {
  if (what.endsWith('.gpx')) {
    const g = parseGpx(readFileSync(what, 'utf8')), r = build(g.name || basename(what, '.gpx'), g.points);
    if (!r) throw new Error(`${what}: no route in it`);
    return { id: basename(what, '.gpx'), route: { lat: r.lat, lon: r.lon, ele: r.ele } };
  }
  const { key, points: p, origin, square, far } = JSON.parse(readFileSync(what === '-' ? 0 : what, 'utf8')), id = String(key ?? basename(what, '.json'));
  if (square) return { id, land: { origin, square, far } };
  if (!Array.isArray(p) || p.length < 2) throw new Error('no points');
  return { id, route: { lat: p.map(q => q[0]), lon: p.map(q => q[1]), ele: p.map(q => q[2] ?? NaN) } };
}

async function inPieces(what, dir, sources, counts) {
  const { id, route, land } = routeOf(what), t0 = performance.now(), c0 = process.cpuUsage();
  const o = route ? { ...defaults(route), id, origin: [route.lat[0], route.lon[0]] } : { ...land, id };
  const pieces = route ? piecesOf(route, o) : [{ from: 0, to: 0, at: 0, route: null }];
  for (const [k, p] of pieces.entries()) if (route && !fits(p.route, o)) throw new Error(`piece ${k + 1}: its points lie too far apart`);
  const part = `${dir}.part`, say = x => process.stdout.write(JSON.stringify(x) + '\n');
  rmSync(part, { recursive: true, force: true });
  mkdirSync(part, { recursive: true });
  say({ plan: pieces.map(({ from, to, at }) => ({ from, to, at })) });
  try {
    const index = [];
    let size = 0, largest = 0;
    for (const [k, p] of pieces.entries()) {
      const world = await bake(p.route, { ...o, piece: route && { from: p.from, to: p.to, at: p.at } }, sources,
        ({ stage }) => say({ piece: k + 1, pieces: pieces.length, stage, mb: Math.round(counts.s3 / 1e5) / 10 }));
      // Named by its bytes: a browser keeps it a year, and a world baked again is another file.
      const file = `${k}-${createHash('sha256').update(new Uint8Array(world)).digest('hex').slice(0, 12)}.bin`;
      writeFileSync(join(part, file), new Uint8Array(world));
      say({ made: k, file });
      index.push({ from: p.from, to: p.to, at: p.at, file });
      size += world.byteLength;
      largest = Math.max(largest, world.byteLength);
    }
    const cpu = process.cpuUsage(c0);
    const stats = { secs: Math.round((performance.now() - t0) / 100) / 10, cpu: Math.round((cpu.user + cpu.system) / 1e5) / 10,
      mb: Math.round(counts.s3 / 1e5) / 10, hits: counts.hits, hitMB: Math.round(counts.hitBytes / 1e5) / 10,
      worldKB: Math.round(size / 1024), largestKB: Math.round(largest / 1024), peakMB: Math.round(process.resourceUsage().maxRSS / 1024) };
    writeFileSync(join(part, 'index.json'), JSON.stringify({ v: WORLD_V, pieces: index, stats }));
    rmSync(dir, { recursive: true, force: true });
    renameSync(part, dir);
    say({ done: true, pieces: pieces.length, ...stats });
  } catch (e) {
    rmSync(part, { recursive: true, force: true });
    throw e;
  }
}

// ---------- the profile ----------

// --profile: the heights of a route (profile.js): first a line of the
// height map's, {ele}, then the same straightened over the bridges and
// through the tunnels the route rides, {ele, done, bridges, tunnels, ...}.
// What fails after the first line leaves that one.
async function profileOf(what, sources, counts) {
  const { route } = routeOf(what), t0 = performance.now(), say = x => process.stdout.write(JSON.stringify(x) + '\n');
  const plain = await heightsAlong(route, sources.dem);
  say({ ele: Array.from(plain) });
  const tiles = performance.now() - t0, marks = await crossings(route, sources), ele = straighten(route, plain, marks);
  const runs = kind => marks.reduce((n, m, i) => n + (m === kind && marks[i - 1] !== kind), 0), cpu = process.cpuUsage();
  say({ ele: Array.from(ele), done: true, bridges: runs(BRIDGE), tunnels: runs(TUNNEL), secs: Math.round((performance.now() - t0) / 100) / 10,
    tileSecs: Math.round(tiles / 100) / 10, cpu: Math.round((cpu.user + cpu.system) / 1e5) / 10, mb: Math.round(counts.s3 / 1e5) / 10,
    hitMB: Math.round(counts.hitBytes / 1e5) / 10, peakMB: Math.round(process.resourceUsage().maxRSS / 1024) });
}

// ---------- the bake ----------

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    await main();
  } catch (e) {
    console.error(String(e?.message || e));
    process.exit(1);
  }
}

async function main() {
  if (process.argv[2] === '--release') {
    console.log(await release());
    return;
  }
  const args = process.argv.slice(2), flag = name => (args.includes(name) ? args.splice(args.indexOf(name), 2)[1] : null);
  const server = flag('--server'), out0 = flag('--out'), pieces = flag('--pieces'), cache = flag('--cache'), mb = Number(flag('--cache-mb') || 1024);
  const profile = args.includes('--profile') && args.splice(args.indexOf('--profile'), 1);
  const [what] = args;
  if (!what) {
    console.error('node routes/bake.mjs <id | file.gpx> [--out file.bin] [--server URL] [--cache <dir> --cache-mb <n>]\n'
      + 'node routes/bake.mjs --pieces <dir> [--server URL] [--cache <dir> --cache-mb <n>] <route.json | file.gpx | ->\n'
      + 'node routes/bake.mjs --profile [--server URL] [--cache <dir> --cache-mb <n>] <route.json | file.gpx | ->');
    process.exit(2);
  }
  const counts = { s3: 0, hits: 0, hitBytes: 0 }, bytes = fromS3(cache ? partsKept(cache, mb) : null, counts);
  const sources = server ? viaServer(server.replace(/\/$/, ''), bytes) : direct(bytes);
  if (pieces) {
    await inPieces(what, pieces.replace(/\/$/, ''), sources, counts);
    return;
  }
  if (profile) {
    await profileOf(what, sources, counts);
    return;
  }

  // The route, its settings and where it goes.
  let route, options, out;
  if (what.endsWith('.gpx')) {
    const g = parseGpx(readFileSync(what, 'utf8'));
    route = build(g.name || basename(what, '.gpx'), g.points);
    if (!route) throw new Error(`${what}: no route in it`);
    options = { id: basename(what, '.gpx') };
    out = out0 || what.replace(/\.gpx$/, '.bin');
  } else {
    // Imported only here: the server's image, which bakes no route of ours, does not have it.
    const { land, world } = (await import('./entry.mjs')).entry(what);
    const web = join(HERE, '..', 'web'), road = JSON.parse(readFileSync(join(web, 'roads', `${what}.json`), 'utf8'));
    const sum = (a, k) => { let s = 0; return a.map(v => (s += v) / k); };
    route = { lat: sum(road.lat, 1e5), lon: sum(road.lon, 1e5), ele: sum(road.ele, 10) };
    options = { signs: '', ...world, id: what, land };
    out = out0 || join(web, 'worlds', `${what}.bin`);
  }

  const t0 = performance.now(), c0 = process.cpuUsage();
  const world = await bake(route, options, sources, ({ stage, bytes }) => {
    const m = process.memoryUsage();
    console.error(`  ${((performance.now() - t0) / 1000).toFixed(1).padStart(6)} s ${(bytes / 1e6).toFixed(1).padStart(7)} MB fetched`
      + ` ${(m.rss / 1e6).toFixed(0).padStart(5)} MB in use  ${stage}`);
  });
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, new Uint8Array(world));
  const cpu = process.cpuUsage(c0), wall = performance.now() - t0;
  console.error(`${out}: ${(world.byteLength / 1e6).toFixed(2)} MB; ${(wall / 1000).toFixed(1)} s, CPU ${((cpu.user + cpu.system) / 1e6).toFixed(1)} s,`
    + ` at most ${(process.resourceUsage().maxRSS / 1024).toFixed(0)} MB of memory`);
}
