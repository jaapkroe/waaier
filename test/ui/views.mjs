// The 3D world at fixed spots along every route, against the pictures
// approved before: what a change to the world changes, also on the routes
// nobody looked at (docs/world3d.md, "Checking it"). The spots: many
// spread evenly along each route, its first bridge, its first stretch of
// setts or gravel, its first hairpin, and those of SPOTS. Each is drawn as
// I see it, alone on the road: the normal detail, a summer's day, 960 × 540,
// in the browser of the checks, whose software rendering draws the same
// picture each time on the same machine. The report shows few of them: the
// most changed, and some other changed ones at random.
//
//   node test/ui/views.mjs [--only huez,groesbeek] [--refs]   draw them; report.html shows what changed
//   node test/ui/views.mjs --accept [--only huez,groesbeek]   the pictures last drawn become the approved ones
//
// All of it in ROUTES_DATA/views/ (routes/data/ unless set), outside git as
// the worlds are: approved/, now/, diff/, refs/ and report.html. A view
// counts as changed where any of its pixels differs by more than OFF in a
// colour: the same code draws the same bytes here, and a lamp moved 300 m
// off is a few dozen pixels. How much it changed is the sum of how far
// each pixel did, as so many pixels changed from black to white. Then it exits with 1, as a test that fails,
// until the pictures are approved. Without approved ones every view is new.
// Another version of the browser may draw other bytes: after an update of
// Playwright, approve the pictures once more.
//
// --refs adds pictures of the real place to the views in the report, in refs/: a street
// photo from Mapillary near the spot looking the same way (MAPILLARY_TOKEN,
// chosen as street view chooses them), and with GOOGLE_MAPS_KEY Google's 3D
// map from above, beside the world's wide view from as far back. Google's
// terms do not allow keeping its pictures: they are made anew each run.
import assert from 'node:assert/strict';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { at, unpack } from '../../web/js/engine/route.js';
import { hairpins } from '../../web/js/engine/scenery.js';
import { SOURCES, choose } from '../../web/js/view/street.js';
import { metreAt } from '../roads.mjs';
import { URL, launch, serve, skip, world } from './lib.mjs';

const W = 960, H = 540;
const EVEN = 40;         // spots spread evenly along each route
const MOST = 24;         // the most changed views the report shows
const RANDOM = 8;        // and so many others, at random (the same each time)
const APART = 100;       // m: a spot nearer than this to one before it is left out
const CHANGED = 0;       // of the pixels, more than this: the view changed
const OFF = 8;           // in a colour (0-255), more than this: the pixel changed
const WIDE = 90;         // m the wide view of --refs goes back (world3d.js's wider)
// Spots looked at on purpose, the place of me on the route, and why (the camera
// stands 7 m behind: at a photo's spot, it is 7 m further).
const SPOTS = {
  huez: [[[45.06679, 6.04188], 'towards hairpin 20: its sign, the wall and the trees'], [[45.0715, 6.04745], 'above hairpin 16: the road climbs on, the valley beside it']],
  groesbeek: [[[51.82856, 5.92523], 'Beek, Rijksstraatweg 185: the church'], [[51.82663, 5.92247], 'Beek, Nieuwe Holleweg 53: the junction']],
};

const args = process.argv.slice(2);
const only = args.includes('--only') ? args[args.indexOf('--only') + 1].split(',') : null;
const DIR = join(process.env.ROUTES_DATA || join('routes', 'data'), 'views');
const dirs = Object.fromEntries(['approved', 'now', 'diff', 'refs'].map(k => [k, join(DIR, k)]));
for (const d of Object.values(dirs)) mkdirSync(d, { recursive: true });
const routes = JSON.parse(readFileSync('web/routes.json', 'utf8')).filter(r => !only || only.includes(r.id));
const pngs = (dir, id) => readdirSync(dir).filter(f => f.startsWith(id + '-') && /^[a-z0-9]+-\d{5}\.png$/.test(f));

if (args.includes('--accept')) {
  let n = 0;
  for (const { id } of routes) {
    const now = pngs(dirs.now, id);
    if (!now.length) continue;
    for (const f of pngs(dirs.approved, id)) if (!now.includes(f)) rmSync(join(dirs.approved, f));
    for (const f of now) copyFileSync(join(dirs.now, f), join(dirs.approved, f));
    n += now.length;
  }
  console.log(`approved: ${n} views, in ${dirs.approved}`);
  process.exit(0);
}

// The spots of a route: [[d, why]], in m along it, the first time it is ridden.
function spotsOf(id, road, route) {
  const out = [];
  const add = (d, why) => {
    d = Math.round(Math.min(Math.max(d, 30), route.total - 30));
    if (!out.some(([x]) => Math.abs(x - d) < APART)) out.push([d, why]);
  };
  for (const [p, why] of SPOTS[id] || []) add(metreAt(route, p), why);
  const bridge = (road.water || []).find(w => w[2]);
  if (bridge) add((bridge[0] + bridge[1]) / 2, 'a bridge');
  const loose = (road.surface || [])[0];
  if (loose) add(loose[0] + 30, loose[2].replace('_', ' '));
  const bend = hairpins(route)[0];
  if (bend) add(bend.d - 40, 'a hairpin');
  for (let k = 0; k < EVEN; k++) add(((k + 0.5) / EVEN) * route.total, '');
  return out.sort((a, b) => a[0] - b[0]);
}
const nameOf = (id, d) => `${id}-${String(d).padStart(5, '0')}`;

// In the page: the world of a route built as the ride builds it, then each
// spot drawn with a fresh camera, read back in the same task as the draw
// (the GL canvas keeps no picture after it), and compared with the approved
// one, as base64 PNG; wide: m back of a wide view of each too, else 0. It
// runs in the page: what it uses of this file comes in its argument.
async function draw({ id, spots, W, H, approved, wide, OFF }) {
  const [{ World }, { World3D }, { unpack }] = await Promise.all([import('/js/view/world.js'), import('/js/view/world3d.js'), import('/js/engine/route.js')]);
  const route = unpack(await (await fetch(`/roads/${id}.json`)).json());
  const box = document.body.appendChild(document.createElement('div'));
  box.style.cssText = `position: fixed; left: 0; top: 0; width: ${W}px; height: ${H}px; z-index: 2147483647`;
  const fill = 'position: absolute; left: 0; top: 0; width: 100%; height: 100%';
  const c = box.appendChild(document.createElement('canvas'));
  c.style.cssText = fill;
  const w3 = new World3D(new World(c), id, route);
  w3.c.style.cssText = fill;
  const t0 = performance.now();
  // All there is round a spot: of a long route's world more than one piece.
  const there = async d => { for (w3.go(d); (!w3.ready || w3.job) && !w3.failed; w3.go(d)) await new Promise(r => setTimeout(r, 100)); };
  await there(spots[0]);
  if (w3.failed) { box.remove(); return { failed: w3.failed }; }
  await w3.pictures;
  const built = Math.round(performance.now() - t0);
  const b64 = async blob => {
    const s = new Uint8Array(await blob.arrayBuffer());
    let t = '';
    for (let i = 0; i < s.length; i += 0x8000) t += String.fromCharCode(...s.subarray(i, i + 0x8000));
    return btoa(t);
  };
  const png = canvas => canvas.convertToBlob({ type: 'image/png' }).then(b64);
  const shoot = (d, wider) => {
    w3.cam = null;
    w3.went = false;
    w3.drawn = '';
    w3.draw({ route, d, dt: 0, wider, riders: [{ id: 'me', d, me: true, color: '#1f6feb', cadence: 0 }] });
    const out = new OffscreenCanvas(W, H), g = out.getContext('2d');
    g.drawImage(w3.c, 0, 0, W, H);
    g.drawImage(c, 0, 0, W, H);
    return out;
  };
  const views = [];
  for (const d of spots) {
    await there(d);
    if (w3.failed) { box.remove(); return { failed: w3.failed }; }
    const out = shoot(d, 0);
    const now = out.getContext('2d').getImageData(0, 0, W, H).data;
    const v = { d, png: await png(out) };
    if (approved[d]) {
      const img = await createImageBitmap(new Blob([Uint8Array.from(atob(approved[d]), ch => ch.charCodeAt(0))]));
      const same = img.width === W && img.height === H;
      const g = new OffscreenCanvas(W, H).getContext('2d');
      g.drawImage(img, 0, 0);
      const was = g.getImageData(0, 0, W, H).data, diff = g.createImageData(W, H);
      let n = 0, total = 0;
      for (let i = 0; i < now.length; i += 4) {
        const by = same ? Math.max(Math.abs(was[i] - now[i]), Math.abs(was[i + 1] - now[i + 1]), Math.abs(was[i + 2] - now[i + 2])) : 255, off = by > OFF;
        const y = 150 + (now[i] * 0.3 + now[i + 1] * 0.59 + now[i + 2] * 0.11) * 0.35;
        diff.data.set(off ? [255, 0, 160, 255] : [y, y, y, 255], i);
        n += off;
        if (off) total += by / 255;
      }
      v.changed = n / (W * H);
      v.total = total;
      if (n) { g.putImageData(diff, 0, 0); v.diff = await png(g.canvas); }
    }
    if (wide) v.wide = await png(shoot(d, wide));
    views.push(v);
  }
  w3.close();
  box.remove();
  return { built, views };
}

// Google's 3D map (Maps JavaScript, maps3d) from where the wide view stands:
// WIDE m and the camera's own 7 back along the road, 0.3 m higher for each
// metre back (docs/world3d.md, "Drawing it"), looking at me. Google keeps
// its camera over its trees and roofs, so it may stand higher.
async function google(browser, key) {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  await page.route('http://ref.local/', r => r.fulfill({ contentType: 'text/html', body: `<!doctype html><body style="margin:0">
    <script>window.ready = new Promise(r => { window.go = r; });</script>
    <script async src="https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&v=beta&loading=async&callback=go"></script></body>` }));
  await page.goto('http://ref.local/');
  await page.evaluate(async ([W, H]) => {
    await window.ready;
    const { Map3DElement } = await google.maps.importLibrary('maps3d');
    const m = new Map3DElement({ center: { lat: 0, lng: 0, altitude: 0 }, range: 1000, tilt: 0, mode: 'SATELLITE' });
    m.defaultUIHidden = true;
    m.style.cssText = `width: ${W}px; height: ${H}px; display: block`;
    document.body.append(m);
  }, [W, H]);
  return {
    async at(p, file) {
      const back = WIDE + 7, up = 2.4 + 0.3 * WIDE;
      await page.evaluate(([p, range, tilt]) => new Promise(done => {
        const m = document.querySelector('gmp-map-3d');
        const steady = e => { if (e.isSteady) { m.removeEventListener('gmp-steadychange', steady); done(); } };
        m.addEventListener('gmp-steadychange', steady);
        Object.assign(m, { center: { lat: p.lat, lng: p.lon, altitude: 0 }, heading: p.dir, tilt, range });
        setTimeout(done, 60000);
      }), [p, Math.hypot(back, up), (Math.atan2(back, up) * 180) / Math.PI]);
      await page.waitForTimeout(500);
      await page.screenshot({ path: file });
    },
    close: () => page.close(),
  };
}

// A street photo within 24 m along the road of d, looking the way it goes:
// as street view chooses them (street.js), the one nearest d.
async function photo(route, d, token, file) {
  const p = at(route, d), dy = 60 / 111195, dx = dy / Math.cos((p.lat * Math.PI) / 180);
  const photos = (await SOURCES.mapillary([p.lon - dx, p.lat - dy, p.lon + dx, p.lat + dy], token)).filter(x => !x.pano);
  const [best] = choose(route, d - 24, d + 25, photos).sort((a, b) => Math.abs(a.d - d) - Math.abs(b.d - d));
  if (!best) return null;
  const res = await fetch(best.url);
  if (!res.ok) return null;
  writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  return best.by;
}

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const REFS = args.includes('--refs');
const token = REFS && process.env.MAPILLARY_TOKEN, key = REFS && process.env.GOOGLE_MAPS_KEY;
if (REFS && !token) console.log('skip  street photos: no MAPILLARY_TOKEN');
if (REFS && !key) console.log('skip  Google\'s 3D map: no GOOGLE_MAPS_KEY');
// The server hands out no token or key of its own: the page has nothing from outside.
const stop = await serve({ MAPILLARY_TOKEN: '', GOOGLE_MAPS_KEY: '' });
const b = await launch();
const all = [], failed = [], roads = {};
// The views the report shows: the most changed, and others that changed
// (or are new) at random.
let most = [], others = [];
const random = (s => () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32)(1);
let g = null;
try {
  const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(URL);
  for (const { id } of routes) {
    if (!world(id)) { skip(id, 'its views'); continue; }
    const road = JSON.parse(readFileSync(`web/roads/${id}.json`, 'utf8')), route = unpack(road);
    roads[id] = route;
    const spots = spotsOf(id, road, route);
    const approved = {};
    for (const [d] of spots) {
      const f = join(dirs.approved, nameOf(id, d) + '.png');
      if (existsSync(f)) approved[d] = readFileSync(f).toString('base64');
    }
    const t0 = Date.now();
    const r = await page.evaluate(draw, { id, spots: spots.map(([d]) => d), W, H, approved, wide: 0, OFF });
    if (r.failed) { failed.push(`${id}: ${r.failed}`); console.log(`fail  ${id}: ${r.failed}`); continue; }
    for (const v of pngs(dirs.now, id)) rmSync(join(dirs.now, v));
    for (const [i, v] of r.views.entries()) {
      const name = nameOf(id, v.d), why = spots[i][1];
      writeFileSync(join(dirs.now, name + '.png'), Buffer.from(v.png, 'base64'));
      rmSync(join(dirs.diff, name + '.png'), { force: true });
      if (v.diff) writeFileSync(join(dirs.diff, name + '.png'), Buffer.from(v.diff, 'base64'));
      all.push({ id, d: v.d, name, why, changed: v.changed, total: v.total, refs: {} });
    }
    const changed = all.filter(v => v.id === id && v.changed > CHANGED).length;
    console.log(`${changed ? 'diff' : 'ok  '}  ${id}: ${spots.length} views, ${changed} changed; built in ${(r.built / 1000).toFixed(1)} s, all in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  }
  assert.deepEqual(errors, []);
  most = all.filter(v => v.changed > CHANGED).sort((a, b) => b.total - a.total).slice(0, MOST);
  const rest = all.filter(v => !most.includes(v) && !(v.changed <= CHANGED));
  while (others.length < RANDOM && rest.length) others.push(...rest.splice(Math.floor(random() * rest.length), 1));
  // The pictures of the real place, of the views shown.
  if (key) g = await google(b, key);
  for (const id of REFS ? new Set([...most, ...others].map(v => v.id)) : []) {
    const mine = [...most, ...others].filter(v => v.id === id), route = roads[id];
    const r = await page.evaluate(draw, { id, spots: mine.map(v => v.d), W, H, approved: {}, wide: WIDE, OFF });
    for (const [i, v] of mine.entries()) {
      writeFileSync(join(dirs.refs, v.name + '-wide.png'), Buffer.from(r.views[i].wide, 'base64'));
      v.refs.wide = 'the wide view';
      const file = join(dirs.refs, v.name + '-photo.jpg');
      if (token) v.refs.photo = await photo(route, v.d, token, file).catch(e => { console.log(`      ${v.name}: no photo, ${e.message}`); return null; });
      if (g) { await g.at(at(route, v.d), join(dirs.refs, v.name + '-google.png')); v.refs.google = 'Google'; }
    }
  }
} finally {
  await g?.close();
  await b.close();
  stop();
}

// The report: the most changed views, most first, then those at random;
// the other changed ones by name.
const changed = all.filter(v => v.changed > CHANGED);
const fresh = all.filter(v => v.changed === undefined);
const same = all.filter(v => v.changed !== undefined && v.changed <= CHANGED);
const img = (src, label) => `<figure><img src="${esc(src)}" loading="lazy" alt="${esc(label)}"><figcaption>${esc(label)}</figcaption></figure>`;
const how = v => (v.changed > CHANGED ? `${Math.round(v.changed * W * H)} pixels changed, as ${Math.round(v.total)} fully` : v.changed === undefined ? 'new' : 'the same');
const row = v => {
  const title = `${v.id} at ${(v.d / 1000).toFixed(2)} km${v.why ? ` (${v.why})` : ''}: ${how(v)}`;
  const pics = [
    v.changed > CHANGED && img(`approved/${v.name}.png`, 'approved'),
    img(`now/${v.name}.png`, 'now'),
    v.changed > CHANGED && img(`diff/${v.name}.png`, 'what changed'),
    v.refs.photo && img(`refs/${v.name}-photo.jpg`, v.refs.photo),
    v.refs.wide && img(`refs/${v.name}-wide.png`, `the wide view, ${WIDE} m back`),
    v.refs.google && img(`refs/${v.name}-google.png`, 'Google 3D, from about as far back'),
  ].filter(Boolean);
  return `<section><h2>${esc(title)}</h2><div>${pics.join('')}</div></section>`;
};
const unshown = changed.filter(v => !most.includes(v) && !others.includes(v)).sort((a, b) => b.total - a.total);
writeFileSync(join(DIR, 'report.html'), `<!doctype html><meta charset="utf-8"><title>Views of the 3D world</title>
<style>body{font:14px system-ui;margin:16px;background:#f4f2ee}h2{font-size:15px;margin:18px 0 6px}div{display:flex;flex-wrap:wrap;gap:8px}
figure{margin:0}img{width:480px;display:block}figcaption{font-size:12px;color:#555}</style>
<h1>Views of the 3D world</h1>
<p>${all.length} views: ${changed.length} changed, ${fresh.length} new, ${same.length} the same${failed.length ? `; failed: ${esc(failed.join(', '))}` : ''}.
Approve them with <code>node test/ui/views.mjs --accept</code>.</p>
${most.length ? `<h1>The most changed</h1>\n${most.map(row).join('\n')}` : ''}
${others.length ? `<h1>Others, at random</h1>\n${others.map(row).join('\n')}` : ''}
${unshown.length ? `<h2>Changed, not shown</h2><p>${unshown.map(v => `${esc(v.name)} (${Math.round(v.total)})`).join(', ')}</p>` : ''}`);
console.log(`views: ${all.length}, ${changed.length} changed, ${fresh.length} new, ${same.length} the same${failed.length ? `, ${failed.length} failed` : ''}: ${join(DIR, 'report.html')}`);
process.exit(changed.length || failed.length ? 1 : 0);
