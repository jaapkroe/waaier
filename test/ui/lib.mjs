// Browsers for the checks: playwright from wherever it is installed.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';

const require = createRequire(import.meta.url);
const { chromium, firefox, webkit } = (() => { for (const p of ['playwright', '/opt/node22/lib/node_modules/playwright']) { try { return require(p); } catch { /* the next */ } } throw new Error('npm i playwright'); })();

// INDOOR_TOURIST_UI_PORT: another port, for checks that run beside others.
export const PORT = Number(process.env.INDOOR_TOURIST_UI_PORT) || 18111;
export const URL = `http://localhost:${PORT}/`;

// env: more settings for the server, as in waaier.env; flags: its flags, as
// -games DIR. The map's tiles only from a tile host of the check's own
// (tileHost), kept in a folder of this run alone, and no world is baked
// (bakery plays that): the server reaches no other host. It goes with the
// check, also with one that fails; and where another is on this port, left by
// one before, that would be the one that is checked: then this says so.
export async function serve(env = {}, flags = []) {
  const answers = () => fetch(URL + 'api/health').then(r => r.ok, () => false);
  for (let i = 0; await answers(); i++) { if (i > 20) throw new Error(`there is a server on port ${PORT} already`); await new Promise(r => setTimeout(r, 100)); }
  const dir = env.TILE_URL && mkdtempSync(join(tmpdir(), 'indoor-tourist-tiles-'));
  const tiles = env.TILE_URL ? { TILES: 'on', TILE_DIR: dir } : { TILES: 'off' };
  const s = spawn('go', ['run', './server', '-addr', `127.0.0.1:${PORT}`, '-web', 'web', ...flags], { stdio: 'inherit', detached: true, env: { ...process.env, BAKE: 'off', ...tiles, ...env } });
  const stop = () => { try { process.kill(-s.pid); } catch { /* gone */ } if (dir) rmSync(dir, { recursive: true, force: true }); };
  process.on('exit', stop);
  for (const how of ['SIGINT', 'SIGTERM']) process.once(how, () => process.exit(1));
  for (let i = 0; i < 100 && !(await answers()); i++) await new Promise(r => setTimeout(r, 300));
  return stop;
}

// A tile host on this machine, for TILE_URL: for each tile a picture as a
// map looks (land, a park, water, white roads, a bike route), whole across
// the tiles. What it was asked, and with which headers, it keeps.
export async function tileHost(port = PORT + 2) {
  const asked = [];
  const s = createServer((req, res) => {
    asked.push({ url: req.url, head: req.headers });
    const m = /^\/([abc])\/(\d+)\/(\d+)\/(\d+)\.png$/.exec(req.url);
    if (!m) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': 'image/png' });
    res.end(mapTile(Number(m[3]), Number(m[4])));
  });
  await new Promise(r => s.listen(port, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${port}/{s}/{z}/{x}/{y}.png`, asked, close: () => s.close() };
}

function mapTile(tx, ty) {
  const C = { land: [242, 239, 233], park: [200, 236, 192], water: [170, 211, 223], main: [252, 214, 164], mainEdge: [201, 154, 107],
    road: [255, 255, 255], edge: [190, 190, 190], route: [60, 90, 230] };
  const raw = Buffer.alloc(257 * 3 * 256);
  for (let y = 0; y < 256; y++) {
    raw[y * 769] = 0; // no filter
    for (let x = 0; x < 256; x++) {
      const [X, Y] = [tx * 256 + x, ty * 256 + y];
      const [a, b, c, d] = [X % 230, Y % 270, X % 57, Y % 63];
      const k = Math.abs(((Y + 0.5 * X) % 700) - 350) < 12 ? 'water' : (a < 9 || b < 9) ? (a === 0 || a === 8 || b === 0 || b === 8 ? 'mainEdge' : 'main')
        : Math.abs((X - Y) % 520) < 2 ? 'route' : (c < 4 || d < 4) ? (c === 0 || c === 3 || d === 0 || d === 3 ? 'edge' : 'road')
          : Math.sin(X / 70) * Math.sin(Y / 55) > 0.7 ? 'park' : 'land';
      raw.set(C[k], y * 769 + 1 + x * 3);
    }
  }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const n = Buffer.alloc(4);
    n.writeUInt32BE(data.length);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc32(body));
    return Buffer.concat([n, body, sum]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(256, 0);
  head.writeUInt32BE(256, 4);
  head.set([8, 2, 0, 0, 0], 8); // 8 bits, RGB
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

// The worlds of our routes are made by make worlds, not kept in git: a check
// of one not made is skipped, and says so.
export const world = id => existsSync(join('web', 'worlds', `${id}.bin`));
export const skip = (id, what) => console.log(`skip  ${what}: no world of ${id} here (make worlds)`);

// INDOOR_TOURIST_UI_BROWSER=webkit: Safari's engine, for the check that asks for it (app.mjs); =firefox: Firefox, for the
// pictures (pictures.mjs), in a window, as it has no WebGL without; where there is no screen, under xvfb-run.
export const WEBKIT = process.env.INDOOR_TOURIST_UI_BROWSER === 'webkit', FIREFOX = process.env.INDOOR_TOURIST_UI_BROWSER === 'firefox';
export const launch = () => WEBKIT ? webkit.launch() : FIREFOX ? firefox.launch({ headless: false, firefoxUserPrefs: { 'webgl.force-enabled': true } }) : chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--enable-unsafe-swiftshader', '--disable-features=WebRtcHideLocalIpsWithMdns', '--autoplay-policy=no-user-gesture-required'] });

// Safari on an iPhone, which has no Bluetooth, as no browser there has.
export const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';

// set: other settings to start with, as { world3d: false }. iphone: as Safari on an iPhone.
// before(ctx): what else the browser is to have before the app opens, as a bakery's serve.
// The one-off tips (the wide view, the gears) count as seen and the house rules as agreed to, so they crowd
// out no other note.
export async function rider(browser, name, me = {}, { width = 390, height = 844, scale = 1, lang = 'nl', path = '', touch = true, set = {}, iphone = false, before } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, hasTouch: touch, locale: lang, permissions: ['camera', 'microphone'],
    ...(iphone ? { userAgent: IPHONE } : {}) });
  if (iphone) await ctx.addInitScript(() => Object.defineProperty(navigator, 'bluetooth', { value: undefined }));
  const errors = [];
  await ctx.addInitScript(([m, o]) => { for (const [k, v] of Object.entries({ me: m, wideSaid: true, gearsSaid: true, rules: 1, ...o })) if (localStorage.getItem('waaier.' + k) === null) localStorage.setItem('waaier.' + k, JSON.stringify(v)); }, [{ name, ...me }, set]);
  await ctx.addInitScript(() => { const W = WebSocket; window.sockets = []; window.WebSocket = class extends W { constructor(...x) { super(...x); window.sockets.push(this); } }; });
  // Street photos come from outside: not here. What was asked is kept.
  const outside = [];
  await ctx.route(u => !/localhost/.test(u.hostname) && !u.protocol.startsWith('blob'), r => { outside.push(r.request().url()); r.abort(); });
  await before?.(ctx);
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(`${name}: ${e.stack || e.message}`));
  page.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|Failed to load resource/.test(m.text())) errors.push(`${name}: ${m.text()}`); });
  await page.goto(URL + path);
  return { page, errors, name, ctx, outside };
}

// A server that bakes the worlds of routes of one's own (docs/world3d.md,
// "Worlds from the server"), played in the browsers it serves (serve(ctx)):
// /api/config says it bakes, and POST /api/worlds and GET /api/worlds/{key}
// answer from said, key → {state, ...} as GET gives it, without S3 or a
// bake. A route posted the first time gets next; with a status (429, 503)
// it is refused, and asked again after Retry-After. A route posted without
// heights gets heights(points) with the answer. A POST waits for hold
// while there is one. posts: what was posted, by key; asked: the keys asked.
// A square of land for who explores the same, of the world in the file `land`.
export const worldKey = points => createHash('sha256').update(JSON.stringify(points.map(p => [p[0], p[1]]))).digest('hex');
export function bakery() {
  const w = {
    said: new Map(), next: { state: 'queued', queue: 1 }, hold: null, posts: [], asked: [], land: '',
    heights: points => points.map((_, i) => 20 + 40 * Math.sin((Math.PI * i) / (points.length - 1))),
    serve: async ctx => {
      await ctx.route('**/api/config', async r => { const res = await r.fetch(); await r.fulfill({ response: res, json: { ...(await res.json()), worlds: true } }); });
      await ctx.route(/\/api\/worlds(\/[0-9a-f]{64})?$/, async r => {
        const q = r.request();
        if (q.method() === 'POST') {
          const { points, ...of } = q.postDataJSON(), key = worldKey(points || [of.origin, of.square]), flat = !!points && points.every(p => p.length === 2);
          w.posts.push({ key, flat, ...of });
          await w.hold;
          if (!w.said.has(key)) w.said.set(key, w.next);
          const { status = 200, ...s } = w.said.get(key);
          await r.fulfill({ status, headers: status === 200 ? {} : { 'Retry-After': '600' }, json: { key, ...s, ...(flat ? { ele: w.heights(points) } : {}) } });
          return;
        }
        const key = q.url().split('/').pop(), s = w.said.get(key);
        w.asked.push(key);
        await (s && !s.status ? r.fulfill({ json: { key, ...s } }) : r.fulfill({ status: 404, body: 'no such world' }));
      });
      if (w.land) await ctx.route(/\/api\/worlds\/[0-9a-f]{64}\/.*\.bin$/, r => r.fulfill({ path: w.land }));
    },
  };
  return w;
}
// A GPX file of a route of 6.7 km north from lat0, with heights or without.
export const gpxFile = (name, lat0, heights = true) => `<gpx><trk><name>${name}</name><trkseg>${Array.from({ length: 300 }, (_, i) =>
  `<trkpt lat="${(lat0 + i * 0.0002).toFixed(6)}" lon="5.9">${heights ? `<ele>${10 + i * 0.1}</ele>` : ''}</trkpt>`).join('')}</trkseg></trk></gpx>`;
// A world's pieces as the server's index lists them, the first k baked.
export const pieces = (n, k = 0) => Array.from({ length: n }, (_, i) => ({ from: i * 1000, to: (i + 1) * 1000, at: i * 100, ...(i < k ? { file: `${i}-0123456789ab.bin` } : {}) }));

// The settings on one of their tabs, opened where they are not open yet:
// from my own name, before a ride, or top right, on the way.
export async function settings(page, tab) {
  const d = page.getByRole('dialog', { name: 'Instellingen', exact: true });
  if (!(await d.count())) await page.locator('.gear-btn, .me-btn').first().click();
  await d.getByRole('radiogroup', { name: 'Instellingen' }).getByRole('radio', { name: tab, exact: true }).click();
  return d;
}

// Alone: my dot on the profile dragged to `to` m along the route, as a finger does it.
export async function drag(page, to) {
  const box = await page.locator('.course canvas').boundingBox();
  const [from, wide, d] = await peek(page, `(app) => { const { home: r, ride: { d } } = app.session; return document.querySelector('.course').dataset.zoom === 'all'
    ? [0, r.total, d] : [r.loop ? d - 500 : Math.max(0, d - 500), 1500, d]; }`);
  const at = m => [box.x + ((m - from) / wide) * box.width, box.y + box.height / 2];
  await page.mouse.move(...at(d));
  await page.mouse.down();
  await page.mouse.move(...at((d + to) / 2), { steps: 3 });
  await page.mouse.move(...at(to), { steps: 3 });
  await page.mouse.up();
}

// The demo trainer, as a person switches it on.
export async function demo(page) {
  await page.evaluate(async () => { const { sensors } = await import('/js/ble/sensors.js'); const s = await import('/js/session.js'); sensors.startDemo({ ftp: s.myFtp(), maxhr: s.myMaxHr() }); });
}
// From here on this ride counts as ridden on a trainer of one's own: what the
// demo trainer pedals sets no record and earns no badge.
export const asReal = page => peek(page, `app => { Object.defineProperty(app.session.rec.meta, 'demo', { get() {}, set() {}, enumerable: false }); }`);
export const legs = (page, watts) => page.evaluate(async w => { (await import('/js/ble/sensors.js')).sensors.demo.watts = w; }, watts);
export const peek = (page, fn) => page.evaluate(`(async () => { const { app } = await import('/js/main.js'); const { net } = await import('/js/net.js'); const { call } = await import('/js/call.js'); return (${fn})(app, net, call); })()`);
export const sleep = ms => new Promise(r => setTimeout(r, ms));

// Rides on the device as if ridden: ten weeks of them, the FTP going up from
// a guess, and just now a VO2max workout on the Posbank, its last interval
// under target, with heart rate, cadence and the map. A record of a road too.
export const pastRides = page => page.evaluate(async () => {
  const { rides, store } = await import('/js/store.js');
  const { Recorder, stats } = await import('/js/engine/recorder.js');
  const { unpack, spot } = await import('/js/engine/route.js');
  const W = await import('/js/engine/workout.js');
  const DAY = 864e5;
  const keep = rec => rides.put({ id: rec.meta.start, meta: rec.meta, samples: rec.samples, laps: rec.laps, stats: stats(rec.samples, rec.meta.ftp) });
  for (let k = 0; k < 24; k++) {
    const ftp = k < 6 ? 180 : k < 14 ? 220 : 250;
    const rec = new Recorder({ start: Date.now() - (70 - k * 3) * DAY, ftp, est: k < 6, kg: 72, name: k % 3 ? 'Rustig rijden' : 'Sweetspot 3×10', maxhr: 188 });
    for (let t = 0; t < 1800 + (k % 4) * 600; t++) {
      rec.add({ power: Math.round(ftp * (0.6 + 0.3 * Math.sin(t / 300) ** 2)) + (t % 997 < 5 ? 400 : 0), cadence: 88, hr: 130, v: 8, d: t * 8 });
      rec.samples.at(-1)[0] = t;
    }
    await keep(rec);
  }
  const road = unpack(await (await fetch('/roads/veluwezoom.json')).json());
  const w = W.WORKOUTS.find(x => x.id === 'vo2');
  const rec = new Recorder({ start: Date.now() - 3600e3, ftp: 250, kg: 72, name: 'VO2max 5×3', road: road.name, maxhr: 188, lthr: 0, reps: W.intervals(w) });
  let [d, t] = [0, 0];
  w.steps.forEach((st, i) => {
    for (let k = 0; k < st.s; k++, t++) {
      const p = Array.isArray(st.p) ? st.p[0] + ((st.p[1] - st.p[0]) * k) / st.s : st.p;
      const aim = W.watts(250, p);
      const power = Math.max(0, aim + Math.round(Math.sin(t / 7) * 6) - (i === 9 ? 30 : 0));
      d += 5 + power / 60;
      const at = spot(road, d);
      rec.add({ power, cadence: 85 + (t % 10), hr: Math.round(100 + p * 60 + Math.min(20, k / 6)), v: 5 + power / 60, d, lat: at.lat, lon: at.lon, ele: at.ele, aim, step: i });
      rec.samples.at(-1)[0] = t;
    }
  });
  await keep(rec);
  store.set('records', { veluwezoom: { secs: 1500, at: Date.now() - 9 * DAY }, 'veluwezoom:k1-870': { secs: 400, at: Date.now() - 9 * DAY } });
  return rec.meta.start;
});
