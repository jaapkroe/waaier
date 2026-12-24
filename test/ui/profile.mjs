// Where the app's time, memory and bytes go: run it after a large change, and
// look for what costs more than it is worth (docs/world3d.md, "Checking it").
// It says, it does not judge: test/budget.test.mjs holds the triangles.
//
//   node test/ui/profile.mjs [--only huez,groesbeek] [--detail 0,1,2] [--parts loads,rides,worlds,hour]
//                            [--root DIR] [--out numbers.json] [--beside numbers.json]
//
// loads: what a first visit costs until the home page is there, and what a
// ride on the drawn road and one in 3D add: files, KB over the line, the main
// thread's time. rides: such a ride for RIDE s, ten riders: the main thread
// a frame, what of it, and the garbage. worlds: of each route and level of
// detail the build, what lies on the GPU, the triangles and draws of SPOTS
// spots by kind, what a frame costs the main thread and a software GPU, and the most
// costly functions. hour: an hour of a ride by a fast clock, some minutes: the
// memory after each ten minutes, and what made what was added and stayed: the
// samples of the ride (recorder.js), half a megabyte; little else should.
//
// Times are of the processor (a process's or the main thread's own clock), so
// other work on the machine changes them little; there is no GPU here, so
// the GPU's is SwiftShader's: good to compare two versions with, not to
// know a phone by. --root: another checkout, for its numbers; --beside: an
// earlier --out, whose numbers stand before these (was → now).
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { URL, demo, launch, serve, skip, sleep, world } from './lib.mjs';

const args = process.argv.slice(2), opt = (k, d) => (args.includes('--' + k) ? args[args.indexOf('--' + k) + 1] : d);
const ROUTES = opt('only', 'huez,groesbeek,veluwezoom,ronde,stelvio,oosterschelde').split(','), DETAILS = opt('detail', '0,1,2').split(',').map(Number);
const PARTS = opt('parts', 'loads,rides,worlds').split(','), OUT = opt('out') && resolve(opt('out'));
const was = opt('beside') ? JSON.parse(readFileSync(opt('beside'), 'utf8')) : {};
const RIDE = 20;    // s of a ride measured
const SPOTS = 12;   // spread evenly along a route
const STRETCH = 20; // s at SPEED, FPS pictures a second, the main thread's work alone (nothing handed to the GPU)
const SPEED = 9, FPS = 30, RIDERS = 10, W = 960, H = 540, MIN = 10;
if (opt('root')) process.chdir(opt('root'));

// In the page, before the app: what WebGL is asked (window.gpu): the bytes
// of the buffers, textures and render targets that are there, and the
// triangles and draws. dry: draws are counted, not made, so that a frame
// takes only what the main thread does for it.
function hook() {
  const gpu = (window.gpu = { dry: false, buffers: 0, textures: 0, tris: 0, draws: 0, frames: 0 });
  const P = WebGL2RenderingContext.prototype, size = new WeakMap(), wrap = (k, f) => { const real = P[k]; P[k] = function (...a) { return f.call(this, real, a); }; };
  const keep = (o, bytes, what) => { if (!o) return; gpu[what] += bytes - (size.get(o) || 0); size.set(o, bytes); };
  wrap('bufferData', function (real, a) {
    const data = a[1], of = a[0] === this.ELEMENT_ARRAY_BUFFER ? this.ELEMENT_ARRAY_BUFFER_BINDING : a[0] === this.UNIFORM_BUFFER ? this.UNIFORM_BUFFER_BINDING : this.ARRAY_BUFFER_BINDING;
    keep(this.getParameter(of), typeof data === 'number' ? data : data?.byteLength || 0, 'buffers');
    return real.apply(this, a);
  });
  const bytesOf = (gl, f) => ({ [gl.RGBA8]: 4, [gl.RGBA]: 4, [gl.SRGB8_ALPHA8]: 4, [gl.RGB8]: 3, [gl.RG8]: 2, [gl.R8]: 1, [gl.DEPTH_COMPONENT16]: 2, [gl.DEPTH_COMPONENT24]: 4, [gl.RGBA16F]: 8 }[f] || 4);
  const bound = (gl, t) => gl.getParameter({ [gl.TEXTURE_2D]: gl.TEXTURE_BINDING_2D, [gl.TEXTURE_2D_ARRAY]: gl.TEXTURE_BINDING_2D_ARRAY, [gl.TEXTURE_3D]: gl.TEXTURE_BINDING_3D }[t] || gl.TEXTURE_BINDING_CUBE_MAP);
  const store = (levels, w, h, d, b) => { let n = 0; for (let i = 0; i < levels; i++) n += Math.max(1, w >> i) * Math.max(1, h >> i) * d * b; return n; };
  wrap('texStorage2D', function (real, a) { keep(bound(this, a[0]), store(a[1], a[3], a[4], 1, bytesOf(this, a[2])), 'textures'); return real.apply(this, a); });
  wrap('texStorage3D', function (real, a) { keep(bound(this, a[0]), store(a[1], a[3], a[4], a[5], bytesOf(this, a[2])), 'textures'); return real.apply(this, a); });
  // A texture without its sizes beforehand is one from a canvas, with mipmaps: a third more.
  wrap('texImage2D', function (real, a) {
    const [w, h] = a.length > 6 ? [a[3], a[4]] : [a[5].width, a[5].height];
    if (!a[1]) keep(bound(this, a[0]), w * h * bytesOf(this, a[2]) * (a.length > 6 ? 1 : 4 / 3), 'textures');
    return real.apply(this, a);
  });
  wrap('deleteBuffer', function (real, a) { keep(a[0], 0, 'buffers'); return real.apply(this, a); });
  wrap('deleteTexture', function (real, a) { keep(a[0], 0, 'textures'); return real.apply(this, a); });
  const count = (k, n) => wrap(k, function (real, a) { gpu.tris += n(a) / 3; gpu.draws++; return gpu.dry ? undefined : real.apply(this, a); });
  count('drawElements', a => a[1]);
  count('drawArrays', a => a[2]);
  count('drawElementsInstanced', a => a[1] * a[4]);
  count('drawArraysInstanced', a => a[2] * a[3]);
}

const r1 = v => Math.round(v * 10) / 10, MB = v => r1(v / 1048576);
const MAIN = async cdp => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value]));
// The processor's seconds of the pages (renderer) and of the GPU's process, all of the browser's.
const cpu = async root => {
  const { processInfo } = await root.send('SystemInfo.getProcessInfo'), of = t => processInfo.filter(p => p.type === t).reduce((a, p) => a + p.cpuTime, 0);
  return { page: of('renderer'), gpu: of('GPU') };
};
async function attach(page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable', { timeDomain: 'threadTicks' });
  await cdp.send('HeapProfiler.enable');
  return cdp;
}
const fileOf = f => (f.url ? f.url.replace(/^https?:\/\/[^/]+\/(js\/)?/, '') : 'browser');
const nameOf = f => `${f.functionName || (f.url ? 'at line ' + (f.lineNumber + 1) : '?')} (${fileOf(f)})`;
// What fn does on the main thread, by function and by file: ms; and what it leaves for the collector: bytes.
async function profiled(cdp, fn) {
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 250 });
  await cdp.send('Profiler.start');
  const got = await fn(), { profile } = await cdp.send('Profiler.stop');
  await cdp.send('HeapProfiler.startSampling', { samplingInterval: 8192, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
  const again = await fn(), { profile: heap } = await cdp.send('HeapProfiler.stopSampling');
  const by = new Map(profile.nodes.map(n => [n.id, n])), ms = {}, made = {};
  const add = (o, k, v) => { o[k] = (o[k] || 0) + v; };
  profile.samples.forEach((id, i) => {
    const f = by.get(id).callFrame;
    if (['(idle)', '(root)', '(program)'].includes(f.functionName)) return;
    add(ms, nameOf(f), profile.timeDeltas[i] / 1000);
  });
  let bytes = 0;
  const walk = n => { const b = n.selfSize; if (b) { bytes += b; add(made, nameOf(n.callFrame), b); } n.children.forEach(walk); };
  walk(heap.head);
  return { got, again, ms, made, bytes };
}
const top = (o, by, n = 8) => Object.entries(o).filter(([k]) => !/profile\.mjs|\/evaluate|<anonymous>/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => [k, Math.round((v / by) * 100) / 100]);

// Of what was profiled, a picture: the garbage a minute at FPS, and the functions that take and make most.
const costs = p => ({ garbage: MB((p.bytes / p.again) * FPS * 60), functions: top(p.ms, p.got), makes: top(p.made, p.again * 1024) });

const all = { loads: {}, rides: {}, worlds: {}, hour: {} };
const stop = await serve({ BAKE: 'off' });
let b;
try {
  // The app in a browser of its own, for a rider with this route planned, with ten; files: what it fetched, [url, bytes over
  // the line], the workers' too. Without the service worker, which fetches all files once more for later.
  const open = async (id, three, clock = false) => {
    b = await launch();
    const ctx = await b.newContext({ viewport: { width: W, height: H }, serviceWorkers: 'block' }), errors = [], files = [];
    await ctx.addInitScript(hook);
    await ctx.addInitScript(o => { for (const [k, v] of Object.entries(o)) localStorage.setItem('waaier.' + k, JSON.stringify(v)); }, {
      me: { name: 'Ina', color: 0, bio: 'm', weight: 75, ftp: 250 }, lang: 'en', world3d: three, wideSaid: true, gearsSaid: true, detail3d: 1,
      solo: { plan: { mode: 'ride', route: id, even: true, together: true, bots: RIDERS - 1 }, road: null, v: 2 } });
    ctx.on('requestfinished', async r => { const z = await r.sizes().catch(() => null); if (z) files.push([r.url(), z.responseBodySize + z.responseHeadersSize]); });
    // A picture of the ride each 200 ms, not each 33: enough for what grows.
    if (clock) { await ctx.clock.install(); await ctx.addInitScript(() => { window.requestAnimationFrame = f => setTimeout(() => f(performance.now()), 200); window.cancelAnimationFrame = id => clearTimeout(id); }); }
    const page = await ctx.newPage(), cdp = await attach(page), root = await b.newBrowserCDPSession(), began = await cpu(root);
    page.on('pageerror', e => errors.push(e.stack || e.message));
    await page.goto(URL, { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: /Ride alone/ }).waitFor();
    return { page, cdp, files, errors, spent: async () => r1((await cpu(root)).page - began.page) };
  };
  const ride = async page => {
    await demo(page);
    await page.getByRole('button', { name: /Ride alone/ }).click();
    await page.locator('dialog[open]').getByRole('button', { name: /^(Start|Ride|Go)/ }).last().click();
    await page.waitForFunction(() => document.querySelector('.world3d, .ride canvas'), null, { timeout: 30000 });
  };
  // Pictures drawn of a ride, whichever world draws them.
  const counted = page => page.evaluate(async () => {
    const [{ World }, { World3D }] = await Promise.all([import('/js/view/world.js'), import('/js/view/world3d.js')]);
    window.pictures = 0;
    for (const C of [World, World3D]) { const real = C.prototype.draw; C.prototype.draw = function (...a) { window.pictures++; window.shown = this; return real.apply(this, a); }; }
  });
  const shown3d = page => page.waitForFunction(() => document.querySelector('canvas.world3d')?.hidden === false, null, { timeout: 240000, polling: 200 });

  if (PARTS.includes('loads')) for (const [name, three] of [['2D', false], ['3D', true]]) {
    const id = ROUTES[0];
    if (three && !world(id)) { skip(id, 'a ride in 3D'); continue; }
    const { page, cdp, files, spent } = await open(id, three);
    const kindOf = u => [['js', /\.js$/], ['pictures', /\.(webp|png|svg|jpg)$/], ['fonts', /\.woff2$/], ['world', /\.bin$/], ['css', /\.css$/]].find(([, x]) => x.test(u))?.[0] || 'data';
    const sum = async at => {
      const m = await MAIN(cdp), kinds = {};
      for (const [u, n] of files) kinds[kindOf(u)] = (kinds[kindOf(u)] || 0) + n / 1024;
      all.loads[at] = { files: files.length, kb: Math.round(files.reduce((a, f) => a + f[1], 0) / 1024), ms: Math.round(m.TaskDuration * 1000), cpu: await spent(), heap: MB(m.JSHeapUsedSize),
        ...Object.fromEntries(Object.entries(kinds).map(([k, v]) => [k, Math.round(v)])) };
    };
    if (!three) await sum('home page');
    await ride(page);
    if (three) await shown3d(page);
    await sleep(3000);
    await sum(`${name} ride`);
    await b.close();
  }

  if (PARTS.includes('rides')) for (const [name, id] of [['2D', ROUTES[0]], ...ROUTES.slice(0, 2).map(id => ['3D', id])]) {
    if (name === '3D' && !world(id)) { skip(id, 'a ride in 3D'); continue; }
    const { page, cdp, errors } = await open(id, name === '3D');
    await counted(page);
    await page.evaluate(d => { window.gpu.dry = true; return window.there(d); }, made.total * 0.4);
    await ride(page);
    if (name === '3D') await shown3d(page);
    await sleep(8000);
    const drawn = () => page.evaluate(() => window.pictures), m0 = await MAIN(cdp), n0 = await drawn();
    await sleep(RIDE * 1000);
    const m1 = await MAIN(cdp), n = Math.max(1, (await drawn()) - n0), per = k => Math.round(((m1[k] - m0[k]) * 1e5) / n) / 100;
    const p = await profiled(cdp, async () => { const a = await drawn(); await sleep(RIDE * 500); return (await drawn()) - a; });
    all.rides[`${name} ${id}`] = { fps: r1(n / RIDE), ms: per('TaskDuration'), js: per('ScriptDuration'), style: per('RecalcStyleDuration'), layout: per('LayoutDuration'), ...costs(p) };
    if (errors.length) console.log(errors.slice(0, 3).join('\n'));
    await b.close();
  }

  if (PARTS.includes('worlds')) for (const id of ROUTES) for (const detail of DETAILS) {
    if (!world(id)) { skip(id, `${id} at detail ${detail}`); continue; }
    b = await launch();
    const root = await b.newBrowserCDPSession(), ctx = await b.newContext({ viewport: { width: W, height: H }, serviceWorkers: 'block', reducedMotion: 'reduce' });
    await ctx.addInitScript(hook);
    await ctx.addInitScript(d => { localStorage.setItem('waaier.detail3d', String(d)); localStorage.setItem('waaier.scale3d', '1'); }, detail);
    const page = await ctx.newPage();
    page.on('pageerror', e => console.log(e.message));
    await page.goto(URL); // the home page, still behind it (reducedMotion)
    const cdp = await attach(page), c0 = await cpu(root);
    const made = await page.evaluate(async ({ id, W, H, RIDERS, SPEED, FPS }) => {
      const [{ World }, { World3D }, { unpack }, L] = await Promise.all([import('/js/view/world.js'), import('/js/view/world3d.js'), import('/js/engine/route.js'), import('/js/engine/lines.js').catch(() => null)]);
      const raw = await (await fetch(`/roads/${id}.json`)).json(), route = unpack(raw), box = document.body.appendChild(document.createElement('div'));
      box.style.cssText = `position: fixed; left: 0; top: 0; width: ${W}px; height: ${H}px; z-index: 2147483647`;
      const c = box.appendChild(document.createElement('canvas'));
      c.style.cssText = 'position: absolute; left: 0; top: 0; width: 100%; height: 100%';
      const w = (window.w3 = new World3D(new World(c), id, route, { season: 'summer', time: 'day', weather: 'clear', lat: route.lat[0] }, L ? L.lines(route, 0, raw.land) : undefined));
      w.c.style.cssText = c.style.cssText;
      const t0 = performance.now();
      for (w.go(30); !w.ready && !w.failed; w.go(30)) await new Promise(r => setTimeout(r, 50));
      if (w.failed) return { failed: w.failed };
      const secs = (performance.now() - t0) / 1000;
      await w.pictures;
      const COLORS = ['#1f6feb', '#d6402f', '#f2c230', '#1f9d63', '#8250df'];
      window.at = (d, dt) => {
        w.go(d);
        w.draw({ route, d, dt, clock: 1000 + d / SPEED, riders: Array.from({ length: RIDERS }, (_, i) => ({ id: 'r' + i, me: !i, name: 'Rider ' + i, d: d + i * 2.8, v: SPEED, side: i % 2, color: COLORS[i % 5], cadence: 85 + i })) });
      };
      // All there is round d: of a long route's world more than one piece.
      window.there = async d => { for (w.go(d); !w.failed && (!w.ready || w.job); w.go(d)) await new Promise(r => setTimeout(r, 50)); };
      window.ride = (from, secs) => { for (let i = 0; i < secs * FPS; i++) window.at(from + (i * SPEED) / FPS, 1 / FPS); return secs * FPS; };
      return { secs, worker: w.built.ms / 1000, kb: w.built.kb, total: route.total };
    }, { id, W, H, RIDERS, SPEED, FPS });
    if (made.failed) { console.log(`${id} at detail ${detail}: ${made.failed}`); await b.close(); continue; }
    const row = (all.worlds[`${id} ${detail}`] = { cpu: r1((await cpu(root)).page - c0.page), build: r1(made.worker), wall: r1(made.secs), kb: made.kb });
    // The spots: triangles and draws, of what; the second picture of each, as the first draws all of the sun's maps.
    const seen = await page.evaluate(async ({ total, SPOTS }) => {
      const out = [], { gpu, w3 } = window;
      gpu.dry = true;
      for (let k = 0; k < SPOTS; k++) {
        const d = ((k + 0.5) / SPOTS) * (total - 200);
        await window.there(d);
        w3.cam = null;
        window.at(d, 0);
        Object.assign(gpu, { tris: 0, draws: 0 });
        window.at(d + 0.3, 0);
        out.push({ tris: gpu.tris / 1000, draws: gpu.draws, kinds: Object.entries(w3.frame).filter(([k, v]) => v > 0 && !['tris', 'draws', 'gpu', 'js', 'drew', 'shade'].includes(k)) });
      }
      return { out, buffers: gpu.buffers, textures: gpu.textures };
    }, { total: made.total, SPOTS });
    const mean = k => Math.round(seen.out.reduce((a, s) => a + s[k], 0) / SPOTS), kinds = {};
    for (const s of seen.out) for (const [k, v] of s.kinds) kinds[k] = (kinds[k] || 0) + v / SPOTS / 1000;
    Object.assign(row, { buffers: MB(seen.buffers), textures: MB(seen.textures), tris: mean('tris'), most: Math.round(Math.max(...seen.out.map(s => s.tris))), draws: mean('draws'),
      kinds: Object.fromEntries(Object.entries(kinds).map(([k, v]) => [k, Math.round(v)])) });
    // What the GPU does for a picture, at every third of them.
    let gpu = 0;
    for (let k = 1; k < SPOTS; k += 3) {
      const draw = n => page.evaluate(async ([d, n]) => {
        const { gl } = window.w3;
        await window.there(d);
        window.gpu.dry = false;
        for (let i = 0; i < n; i++) window.at(d + i * 0.3, 0.033);
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); // done, not only asked
      }, [((k + 0.5) / SPOTS) * (made.total - 200), n]);
      await draw(3);
      const c = (await cpu(root)).gpu;
      await draw(5);
      gpu += (await cpu(root)).gpu - c;
    }
    row.gpu = Math.round((gpu * 1000) / (5 * SPOTS / 3));
    // A stretch, nothing handed to the GPU: the main thread's own work and garbage.
    await page.evaluate(d => { window.gpu.dry = true; return window.there(d); }, made.total * 0.4);
    await page.evaluate(d => window.ride(d, 5), made.total * 0.4);
    const m0 = await MAIN(cdp), n = await page.evaluate(([d, s]) => window.ride(d, s), [made.total * 0.4, STRETCH]), m1 = await MAIN(cdp);
    const p = await profiled(cdp, () => page.evaluate(([d, s]) => window.ride(d, s), [made.total * 0.4, STRETCH / 2]));
    Object.assign(row, { js: Math.round(((m1.TaskDuration - m0.TaskDuration) * 1e5) / n) / 100, ...costs(p) });
    await cdp.send('HeapProfiler.collectGarbage');
    const heap = await cdp.send('Runtime.getHeapUsage');
    row.heap = MB(heap.usedSize + (heap.backingStorageSize || 0));
    console.log(`${id} ${detail}: ${JSON.stringify({ ...row, functions: undefined, makes: undefined })}`);
    await b.close();
  }

  // An hour by a clock that runs as fast as the page can: Playwright's, which fires every timer and frame on its time.
  if (PARTS.includes('hour')) for (const three of [false, true]) {
    const id = ROUTES[0], at = [];
    if (three && !world(id)) { skip(id, 'an hour in 3D'); continue; }
    const { page, cdp, errors } = await open(id, three, true);
    await counted(page);
    await page.evaluate(d => { window.gpu.dry = true; return window.there(d); }, made.total * 0.4);
    await ride(page);
    if (three) await shown3d(page);
    const look = async min => {
      await cdp.send('HeapProfiler.collectGarbage');
      const h = await cdp.send('Runtime.getHeapUsage'), m = await MAIN(cdp), g = await page.evaluate(() => ({ ...window.gpu }));
      at.push({ min, heap: MB(h.usedSize), arrays: MB(h.backingStorageSize || 0), nodes: m.Nodes, listeners: m.JSEventListeners, buffers: MB(g.buffers), textures: MB(g.textures) });
    };
    for (let min = 0; min <= 60; min += MIN) {
      // From ten minutes on: what is made and still there at the end.
      if (min === MIN + MIN) await cdp.send('HeapProfiler.startSampling', { samplingInterval: 4096 });
      if (min) for (let k = 0; k < MIN * 4; k++) await page.clock.runFor(15000);
      await look(min);
      console.log(three ? '3D' : '2D', JSON.stringify(at.at(-1)));
    }
    const grew = {};
    const walk = n => { if (n.selfSize) grew[nameOf(n.callFrame)] = (grew[nameOf(n.callFrame)] || 0) + n.selfSize; n.children.forEach(walk); };
    walk((await cdp.send('HeapProfiler.stopSampling')).profile.head);
    console.log('  KB more after 50 minutes, by who made it: ' + top(grew, 1024).map(([k, n]) => `${k} ${Math.round(n)}`).join(', '));
    all.hour[three ? '3D' : '2D'] = at;
    if (errors.length) console.log(errors.slice(0, 3).join('\n'));
    await b.close();
  }
} finally {
  await b?.close().catch(() => {});
  stop();
}

// ---------- the tables ----------
const table = (head, rows) => console.log(['', head, head.map(() => '---'), ...rows].map(r => (r ? `| ${r.join(' | ')} |` : '')).join('\n'));
const beside = (part, key, k) => { const now = all[part][key][k], old = was[part]?.[key]?.[k]; return old === undefined || old === now ? `${now ?? '-'}` : `${old} → ${now ?? '-'}`; };
const lay = (part, first, cols) => Object.keys(all[part]).length && table([first, ...cols.map(c => c[1])], Object.keys(all[part]).map(key => [key, ...cols.map(([k]) => beside(part, key, k))]));
lay('loads', 'until then, of a first visit', [['files', 'files'], ['kb', 'KB'], ['js', 'of it JS'], ['pictures', 'pictures'], ['world', 'the world'], ['data', 'data'], ['ms', 'main thread, ms'], ['cpu', 'page and workers, CPU s'], ['heap', 'JS memory, MB']]);
lay('rides', `a ride, ${RIDERS} riders`, [['fps', 'pictures a s'], ['ms', 'main thread, ms a picture'], ['js', 'scripts'], ['style', 'styles'], ['layout', 'layout'], ['garbage', 'garbage, MB a minute']]);
lay('worlds', 'route and detail', [['build', 'build, s'], ['cpu', 'until it shows, CPU s'], ['kb', 'file, KB'], ['buffers', 'buffers, MB'], ['textures', 'textures, MB'], ['heap', 'JS memory, MB'], ['tris', '1000 triangles, sun’s maps too'], ['most', 'at most'], ['draws', 'draws'],
  ['js', 'main thread, ms a picture'], ['gpu', 'software GPU, ms'], ['garbage', 'garbage, MB a minute']]);
for (const part of ['rides', 'worlds']) for (const [key, v] of Object.entries(all[part])) {
  console.log(`\n${key}`);
  if (v.kinds) console.log('  1000 triangles: ' + Object.entries(v.kinds).filter(([, n]) => n).sort((x, y) => y[1] - x[1]).map(([k, n]) => `${k} ${n}`).join(', '));
  console.log('  ms a picture:   ' + v.functions.map(([k, n]) => `${k} ${n}`).join(', '));
  console.log('  KB it makes:    ' + v.makes.map(([k, n]) => `${k} ${n}`).join(', '));
}
if (OUT) writeFileSync(OUT, JSON.stringify({ ...(existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : {}), ...Object.fromEntries(Object.entries(all).filter(([, v]) => Object.keys(v).length)) }, null, 1));
