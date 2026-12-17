// A route's world baked in JavaScript (web/js/engine/bake.js): a prototype
// beside bake.py and pack.py, which still make the app's worlds.
//
//   node routes/bake.mjs <id | file.gpx> [--out file.bin] [--server http://localhost:8111]
//
// One of the app's routes (web/roads/<id>.json) is baked with bake.py's and
// pack.py's settings for it, to web/worlds/<id>.bin; a GPX file with
// bake.js's defaults, to the file beside it (.bin). Without --server it
// reads Overture Maps from S3 and the heights from Terrarium's tiles, as
// bake.py does. Which files of a type lie where it learns once from the
// last 64 KB of each (GeoParquet's box of the file, some 60 MB of all ten
// types), kept in ROUTES_DATA/overture/ (routes/data/ unless set); then it
// reads the footers of only the files round the route, and makes the plan
// the server would. Height tiles are kept in tiles/ there (TILE_CACHE), as
// bake.py keeps them. With --server it reads all through that Waaier
// server and keeps nothing, as a device does (docs/server.md, "Baking on
// the device").
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bake, THEMES } from '../web/js/engine/bake.js';
import { openParquet, groupsInBox } from '../web/js/engine/parquet.js';
import { build, parseGpx } from '../web/js/engine/route.js';

const HERE = new URL('.', import.meta.url).pathname;
const DATA = process.env.ROUTES_DATA || join(HERE, 'data');
const S3 = 'https://overturemaps-us-west-2.s3.us-west-2.amazonaws.com/';
// bake.py's and pack.py's settings, read from them: one place for each.
const py = name => readFileSync(join(HERE, name), 'utf8');
const RELEASE = /OVERTURE = '[^']*release\/([^/']+)\//.exec(py('bake.py'))[1];
const TILES = /TILES = '([^']+)'/.exec(py('bake.py'))[1];
const ROUTES = Object.fromEntries([...py('bake.py').matchAll(/'(\w+)': dict\(([^)]*)\)/g)].map(([, id, args]) => [id,
  Object.fromEntries(args.split(',').map(a => a.trim().split('=')).map(([k, v]) => [k, v === 'True' ? true : v === 'False' ? false : Number(v)]))]));
const PLACES = Object.fromEntries([...py('pack.py').matchAll(/'(\w+)': \('(\w+)', (\d+), '([^']*)'\)/g)].map(([, id, style, fog, signs]) =>
  [id, { style, fog: Number(fog), signs }]));
const COARSE = new Set(/COARSE = \(([^)]*)\)/s.exec(py('pack.py'))[1].match(/\w+/g));

// Fetching, again after a while when it fails.
async function get(url, init, ok = [200]) {
  for (let k = 0; ; k++) {
    try {
      const r = await fetch(url, init);
      if (r.status === 503 && k < 20) { await sleep(1000 * (+r.headers.get('retry-after') || 5)); continue; }
      if (!ok.includes(r.status)) throw new Error(`${url}: ${r.status} ${(await r.text()).slice(0, 200)}`);
      return r;
    } catch (e) {
      if (k >= 4) throw e;
      await sleep(1000 * (k + 1));
    }
  }
}
const sleep = ms => new Promise(res => setTimeout(res, ms));
async function range(url, start, length) {
  const b = new Uint8Array(await (await get(url, { headers: { Range: `bytes=${start}-${start + length - 1}` } }, [206])).arrayBuffer());
  if (b.length !== length) throw new Error(`${url}: ${b.length} bytes, not ${length}`);
  return b;
}

// Height tiles kept on disk.
async function tile(url, z, x, y) {
  const dir = process.env.TILE_CACHE || join(DATA, 'tiles'), p = join(dir, `${z}-${x}-${y}.png`);
  if (existsSync(p)) return new Uint8Array(readFileSync(p));
  const b = new Uint8Array(await (await get(url)).arrayBuffer());
  mkdirSync(dir, { recursive: true });
  writeFileSync(p + '.part', b);
  renameSync(p + '.part', p);
  return b;
}

// ---------- the sources: a Waaier server ----------

export const viaServer = base => ({
  plan: async (type, [w, s, e, n]) => (await get(`${base}/api/overture/plan?theme=${type}&bbox=${w},${s},${e},${n}`)).json(),
  bytes: async (file, start, length) => {
    const b = new Uint8Array(await (await get(`${base}/api/overture/bytes?file=${encodeURIComponent(file)}&start=${start}&length=${length}`)).arrayBuffer());
    if (b.length !== length) throw new Error(`${file}: ${b.length} bytes, not ${length}`);
    return b;
  },
  dem: async (z, x, y) => new Uint8Array(await (await get(`${base}/api/dem/${z}/${x}/${y}.png`)).arrayBuffer()),
});

// ---------- the sources: S3 and Terrarium, and plans made here ----------

// The files of a type and the box of each, from the last 64 KB of each
// file, where GeoParquet's metadata says it; null where it does not.
async function filesOf(path) {
  const keep = join(DATA, 'overture', RELEASE, `${path.replace(/\W+/g, '_')}.json`);
  if (existsSync(keep)) return JSON.parse(readFileSync(keep, 'utf8'));
  const files = [];
  for (let token = ''; ;) {
    const xml = await (await get(`${S3}?list-type=2&prefix=release/${RELEASE}/${path}/${token && `&continuation-token=${encodeURIComponent(token)}`}`)).text();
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

export const direct = {
  plan: async (type, box) => {
    const [path, columns] = THEMES[type], cols = [...columns, 'bbox'], [w, s, e, n] = box;
    const files = (await filesOf(path)).filter(([, , b]) => !b || (b[0] < e && b[2] > w && b[1] < n && b[3] > s));
    const plan = { release: RELEASE, theme: type, schema: null, files: [], groups: [] };
    for (const [file, size] of files) {
      const f = await openParquet((at, len) => range(`${S3}release/${RELEASE}/${file}`, at, len), size);
      const have = cols.filter(c => f.leaves.some(l => l.path === c || l.path.startsWith(c + '.')));
      plan.schema ??= elementsOf(f.schema, have);
      const leaves = f.leaves.filter(l => have.some(c => l.path === c || l.path.startsWith(c + '.')));
      const gs = groupsInBox(f, box);
      if (!gs.length) continue;
      plan.files.push(file);
      for (const g of gs) {
        const columns = leaves.map(l => f.rowGroups[g].columns[l.leaves[0]]).map(({ start, length, codec, numValues }) => ({ start, length, codec, numValues }));
        plan.groups.push({ file: plan.files.length - 1, numRows: f.rowGroups[g].numRows, columns });
      }
    }
    plan.schema ??= [{ 4: 'schema', 5: 0 }];
    return plan;
  },
  bytes: (file, start, length) => range(`${S3}release/${RELEASE}/${file}`, start, length),
  dem: (z, x, y) => tile(TILES.replace('{z}', z).replace('{x}', x).replace('{y}', y), z, x, y),
};

// ---------- the bake ----------

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();

async function main() {
  const args = process.argv.slice(2), flag = name => (args.includes(name) ? args.splice(args.indexOf(name), 2)[1] : null);
  const server = flag('--server'), out0 = flag('--out'), [what] = args;
  if (!what) {
    console.error('node routes/bake.mjs <id | file.gpx> [--out file.bin] [--server http://localhost:8111]');
    process.exit(2);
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
    const web = join(HERE, '..', 'web'), road = JSON.parse(readFileSync(join(web, 'roads', `${what}.json`), 'utf8'));
    const sum = (a, k) => { let s = 0; return a.map(v => (s += v) / k); };
    route = { lat: sum(road.lat, 1e5), lon: sum(road.lon, 1e5), ele: sum(road.ele, 10) };
    const land = JSON.parse(readFileSync(join(web, 'routes.json'), 'utf8')).find(p => p.id === what)?.land;
    options = { ...ROUTES[what], ...(PLACES[what] ?? { style: 'nl', fog: 3500, signs: '' }), id: what, land: land ?? '', coarse: COARSE.has(what) };
    if (!ROUTES[what]) throw new Error(`${what}: not in bake.py's ROUTES`);
    out = out0 || join(web, 'worlds', `${what}.bin`);
  }

  const t0 = performance.now(), c0 = process.cpuUsage();
  const world = await bake(route, options, server ? viaServer(server.replace(/\/$/, '')) : direct, ({ stage, bytes }) => {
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
