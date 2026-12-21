// What the painter sees, along the routes: short pieces of a ride as the 3D
// world draws them, for painter/teach.py to paint and painter/train.py to
// learn from (docs/painter.md, "Teaching it").
//
//   node painter/capture.mjs clips [N] [i/n] [seasons]
//                                              N clips of FRAMES pictures, spread along every route but for FILMS, in
//                                              every season, light and weather; i/n: a part of the routes, to run beside others;
//                                              seasons (autumn,winter): as many more, elsewhere, of these alone
//   node painter/capture.mjs film [name]       one of FILMS, a ride on end
//
// Into PAINTER_DATA (painter/data/ unless set), outside git. For each
// picture, <name>-<k>.bin.gz: for each pixel, from the top, its bytes, then
// how far it is (f32, m; 0: the sky), then, of a rider, who moves, which
// place on that part of the rider it is (3 × f32, m): web/js/view/photo.js's
// `fours` of the four the world is drawn in, two by two. In <name>.json the
// camera of each, how to come from a pixel to the place in the world, and
// where each part of each rider is. <name>.png: its third picture, twice as
// big and smooth, for the teacher; of a film, of every picture.
//
// The world's own shaders draw it, with what the painter sees (world3d.js's
// PAINT), as the photo look has it (web/js/view/photo.js).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzip } from 'node:zlib';
import { promisify } from 'node:util';
import { chromium } from 'playwright';
import { URL, serve } from '../test/ui/lib.mjs';

const W = 640, H = 384;
const JERSEYS = ['#1f6feb', '#f08a24', '#1e9e6a', '#d6408a', '#7a4fd0', '#0f93a3', '#d9372c', '#8a5a2b']; // ui.js's
const FRAMES = 4;
const SEED = 1;
// How often each is chosen: the light the app has unless chosen most of all.
const OFTEN = { season: { spring: 2, summer: 4, autumn: 2, winter: 2 }, time: { morning: 1, day: 3, evening: 2 }, weather: { clear: 5, clouds: 3, fog: 1, rain: 1 } };
const USUAL = { season: 'summer', time: 'day', weather: 'clear' }, HALF = 0.35; // of each route's clips, in the usual light
const SKIES = 6; // on each route, others
// Rides of what it never saw: no clip is taken there, nor anywhere on a route that is here as a whole.
const FILMS = {
  film: { id: 'zevenheuvelen', from: 9000, to: 9300, ...USUAL },
  posbank: { id: 'posbank', from: 2000, to: 2150, whole: true, season: 'autumn', time: 'evening', weather: 'clear' },
  stelvio: { id: 'stelvio', from: 9000, to: 9150, ...USUAL },
  winter: { id: 'mook', from: 8000, to: 8150, season: 'winter', time: 'morning', weather: 'clouds' },
};
const SPEED = 35 / 3.6, RATE = 20;

const what = process.argv[2] || 'clips', [, , , more, part = '0/1', seasons] = process.argv;
const DIR = join(process.env.PAINTER_DATA || join('painter', 'data'), what);
mkdirSync(DIR, { recursive: true });
const zip = promisify(gzip);

// In the page: the world of a route, and a picture of it at d.
async function open({ id, sky, W, H }) {
  const [{ World }, { World3D }, { surfaceAt, unpack }, { EX }, { BYTES, fours, targetOf }] = await Promise.all([import('/js/view/world.js'), import('/js/view/world3d.js'),
    import('/js/engine/route.js'), import('/js/engine/scenery.js'), import('/js/view/photo.js')]);
  const route = unpack(await (await fetch(`/roads/${id}.json`)).json());
  sky = { ...sky, lat: route.lat?.[0] ?? 52 };
  window.was?.();
  const box = document.body.appendChild(document.createElement('div'));
  box.style.cssText = `position: fixed; left: 0; top: 0; width: ${W}px; height: ${H}px; z-index: 2147483647`;
  const c = box.appendChild(document.createElement('canvas')), fill = 'position: absolute; left: 0; top: 0; width: 100%; height: 100%';
  c.style.cssText = fill;
  const w3 = new World3D(new World(c), id, route, sky, [], { inputs: true }), gl = w3.gl;
  w3.c.style.cssText = fill;
  window.was = () => { w3.close(); box.remove(); };
  // As sharp as it gets: never plain, as it is while frames are slow.
  Object.defineProperty(w3, 'scale', { get: () => 2 });
  w3.pace = { frame() {} };
  for (w3.go(100); !w3.ready && !w3.failed; w3.go(100)) await new Promise(r => setTimeout(r, 50));
  if (w3.failed) throw new Error(w3.failed);
  if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('no float pictures');
  // For the teacher, twice as big again and without the twigs of bare crowns: a see-through shell to us, to it of glass.
  const double = targetOf(gl, W * 2, H * 2), fine = { ...targetOf(gl, W * 4, H * 4), twigs: false };
  const draw = (d, dt, p, riders, wider) => {
    w3.target = p;
    w3.drawn = '';
    w3.go(d);
    w3.draw({ route, d, dt, wider, riders });
    gl.bindFramebuffer(gl.FRAMEBUFFER, p.f);
  };
  const send = (name, body) => fetch('/kept/' + name, { method: 'POST', body });
  const n = W * H, rgb = new Uint8Array(n * 16), g = new Uint8Array(n * 16), shade = new Uint8Array(n * 16), far = new Float32Array(n * 16);
  window.take = {
    total: route.total,
    under: d => surfaceAt(route, d) || 'asphalt',
    start() { w3.cam = null; w3.pedal.clear(); },
    // The picture at d, dt s after the last: its numbers, and the camera.
    async frame(name, d, dt, riders, wider) {
      draw(d, dt, double, riders, wider);
      const look = (i, format, type, into) => { gl.readBuffer(gl.COLOR_ATTACHMENT0 + i); gl.readPixels(0, 0, W * 2, H * 2, format, type, into); };
      look(0, gl.RGBA, gl.UNSIGNED_BYTE, rgb); look(1, gl.RGBA, gl.UNSIGNED_BYTE, g); look(2, gl.RGBA, gl.FLOAT, far); look(3, gl.RGBA, gl.UNSIGNED_BYTE, shade);
      // Of each pixel its BYTES numbers, then how far each is, then of a rider where on its part (3 each).
      const { bytes, far: dist, own } = fours({ rgb, g, far, shade }, W, H), out = new Uint8Array(n * (BYTES + 16));
      out.set(bytes);
      new Float32Array(out.buffer, n * BYTES, n * 4).set([...dist, ...own]);
      const { x, y, z, ground } = w3.cam;
      await send(name, out);
      return { d, M: Array.from(w3.view.m), at: [x, y, z], ground, riders: w3.shown.map(r => ({ at: Array.from(r.at), bones: Array.from(r.bones, v => Math.round(v * 1e5) / 1e5) })) };
    },
    // The same, twice as big and smooth: two pixels each way to one.
    async smooth(name, d, riders, wider) {
      draw(d, 1e-9, fine, riders, wider);
      const { w, h } = fine, big = new Uint8Array(w * h * 4), o = new OffscreenCanvas(w / 2, h / 2), q = o.getContext('2d'), im = q.createImageData(w / 2, h / 2);
      gl.readBuffer(gl.COLOR_ATTACHMENT0); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, big);
      for (let y = 0, n = 0; y < h / 2; y++) for (let x = 0; x < w / 2; x++, n += 4) {
        const a = ((h - 1 - y * 2) * w + x * 2) * 4, b = a - w * 4;
        for (let k = 0; k < 3; k++) im.data[n + k] = (big[a + k] + big[a + 4 + k] + big[b + k] + big[b + 4 + k]) / 4;
        im.data[n + 3] = 255;
      }
      q.putImageData(im, 0, 0);
      await send(name, await o.convertToBlob({ type: 'image/png' }));
    },
  };
  return { total: route.total, loop: route.loop, ex: EX, gpu: gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL || gl.RENDERER) };
}

const stop = await serve({ MAPILLARY_TOKEN: '', GOOGLE_MAPS_KEY: '' });
// On this machine's GPU where it has one: many times faster than drawn in software.
const b = await chromium.launch({ args: ['--enable-features=Vulkan', '--use-angle=vulkan', '--ignore-gpu-blocklist'] });
const page = await b.newPage({ viewport: { width: W, height: H } });
page.on('pageerror', e => console.log('page:', e.message));
const writing = new Set();
await page.route('**/kept/*', async r => {
  const name = decodeURIComponent(r.request().url().split('/kept/')[1]), body = r.request().postDataBuffer();
  const p = (name.endsWith('.gz') ? zip(body, { level: 3 }) : Promise.resolve(body)).then(x => { writeFileSync(join(DIR, name), x); writing.delete(p); });
  writing.add(p);
  if (writing.size > 6) await Promise.race(writing);
  await r.fulfill({ status: 204 });
});
await page.goto(URL);
// Riders round me at random, none to eight, men and women, as they ride: at(t), where each is after t s. On a route
// that is no loop, which is ridden back from its end (total), some come towards me.
function company(random, d0, total, loop) {
  const n = random() < 0.12 ? 0 : 1 + Math.floor(random() * 8), colours = JERSEYS.map(c => [random(), c]).sort((a, b) => a[0] - b[0]), meet = !loop && random() < 0.4;
  const all = Array.from({ length: n }, (_, i) => ({
    id: i ? 'r' + i : 'me', me: !i, woman: random() < 0.5, color: colours[i][1], side: i ? (random() - 0.5) * 2.4 : 0, cadence: 65 + random() * 40, stand: random() < 0.15 ? 1 : 0,
    from: i ? (random() < 0.8 ? 1.5 + random() ** 2 * 45 : -3 + random() * 4) : 0, by: i ? (random() - 0.5) * 1.6 : 0, back: !!i && meet && random() < 0.5,
  }));
  return t => all.map(({ from, by, back, ...r }) => ({ ...r, d: (back ? 2 * total - d0 - from : d0 + from) + (SPEED + by) * t }));
}
const dice = s => () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32;
const t0 = performance.now();
try {
  if (what === 'film') {
    const name = more || 'film', { id, from, to, season, time, weather } = FILMS[name], sky = { season, time, weather };
    const info = await page.evaluate(open, { id, sky, W, H }), frames = [], n = Math.floor(((to - from) / SPEED) * RATE);
    const me = { id: 'me', me: true, color: JERSEYS[0], cadence: 85 };
    const others = [{ id: 'a', from: 6, color: JERSEYS[6], cadence: 88 }, { id: 'b', from: 9, color: JERSEYS[2], cadence: 82, side: 0.9, woman: true }, { id: 'c', from: 24, color: JERSEYS[1], cadence: 90, stand: 1 }];
    for (let i = 0; i < n; i++) {
      const d = from + (i * SPEED) / RATE, one = `${name}-${String(i).padStart(4, '0')}`;
      const riders = [{ ...me, d }, ...others.map(({ from, ...r }) => ({ ...r, d: d + from }))];
      frames.push(await page.evaluate(a => window.take.frame(...a), [one + '.bin.gz', d, 1 / RATE, riders, 0]));
      await page.evaluate(a => window.take.smooth(...a), [`${one}.png`, d, riders, 0]);
    }
    writeFileSync(join(DIR, `${name}.json`), JSON.stringify({ id, land: JSON.parse(readFileSync('web/routes.json')).find(r => r.id === id).land, W, H, ex: info.ex, rate: RATE, sky, frames }));
    console.log(`${name}: ${n} pictures, ${info.gpu}`);
  } else {
    const [i, n] = part.split('/').map(Number), held = Object.values(FILMS), all = JSON.parse(readFileSync('web/routes.json')).filter(r => !held.some(f => f.whole && f.id === r.id));
    const each = (Number(more) || 5000) / all.length;
    for (const [at, { id, land }] of all.entries()) {
      // The same for a route whatever part it is in.
      const random = dice(SEED + at * 7919 + (seasons ? 104729 : 0)), often = seasons ? { ...OFTEN, season: Object.fromEntries(seasons.split(',').map(k => [k, 1])) } : OFTEN;
      const pick = of => { let x = random() * Object.values(of).reduce((a, b) => a + b); return Object.keys(of).find(k => (x -= of[k]) < 0); };
      const skies = [USUAL, ...Array.from({ length: SKIES }, () => Object.fromEntries(Object.entries(often).map(([k, of]) => [k, pick(of)])))];
      if (at % n !== i) continue;
      let done = 0, info = null;
      for (const [j, sky] of skies.entries()) {
        const half = seasons ? 0 : HALF, count = Math.round(each * (j ? (1 - half) / SKIES : half));
        if (!count) continue;
        info = await page.evaluate(open, { id, sky, W, H });
        for (let c = 0; c < count; c++) {
          // A route that is no loop, there and back: the same road looks another on the way back.
          const d0 = 30 + ((c + random()) / count) * (info.total * (info.loop ? 1 : 2) - 80), here = Math.min(d0, 2 * info.total - d0), step = 0.25 + random() * 0.6, frames = [];
          if (held.some(f => f.id === id && here > f.from - 60 && here < f.to + 60)) continue;
          const name = `${id}-${String(Math.round(d0)).padStart(5, '0')}-${Object.values(sky).join('-')}`;
          const riders = company(random, d0, info.total, info.loop), wider = random() < 0.12 ? random() * 50 : 0;
          await page.evaluate(() => window.take.start());
          for (let k = 0; k < FRAMES; k++) {
            frames.push(await page.evaluate(a => window.take.frame(...a), [`${name}-${k}.bin.gz`, d0 + k * step, step / SPEED, riders((k * step) / SPEED), wider]));
            if (k === 2) await page.evaluate(a => window.take.smooth(...a), [`${name}.png`, d0 + k * step, riders((k * step) / SPEED), wider]);
          }
          const under = await page.evaluate(d => window.take.under(d), d0 + 2 * step);
          writeFileSync(join(DIR, `${name}.json`), JSON.stringify({ id, land, under, W, H, ex: info.ex, taught: 2, sky, frames }));
          done++;
        }
      }
      console.log(`${id}: ${done} clips, ${Math.round((performance.now() - t0) / 1000)} s so far, ${info.gpu}`);
    }
  }
} finally {
  await Promise.all(writing);
  await b.close();
  await stop();
}
