// The colour grade of the 3D world for each time of day and weather
// (engine/sky.js's GRADE; docs/generate.md, "The grade"): the world as it is
// now, without a grade, at the camera of each photo FLUX.2 klein made of
// it, and what makes the world's pixels of one time and weather, all
// together, like those of the photos.
//
//   node generate/grade.mjs CLIPS
//
// CLIPS: those photos, made for an earlier trial by painter/capture.mjs and
// painter/teach.py on the branch neural-frames: of each, <name>.json with
// its sky and the cameras of its pictures, and <name>-photo.png, the photo
// of its third. From the repository's root, on a computer with a GPU, with
// Playwright, the worlds, skies, textures and plants (make worlds, skies,
// textures, plants); prints GRADE.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { URL, serve } from '../test/ui/lib.mjs';
import { LUMA } from '../web/js/engine/sky.js';

const [clips] = process.argv.slice(2);
if (!clips) throw new Error('node generate/grade.mjs CLIPS');
for (const dir of ['worlds', 'skies', 'textures', 'plants']) {
  if (!existsSync(`web/${dir}`) || !readdirSync(`web/${dir}`).length) throw new Error(`no web/${dir}: make ${dir} first`);
}
// The size the pictures are compared at, after the photo's; the camera's
// speed as the clips were taken (painter/capture.mjs's SPEED); how long a
// world may take to be built (ms); the most contrast a grade may add: what
// the photos have more of because of what ours lacks (a wet road that
// shines in the rain) is not made up by it, which would wash out the rest.
const W = 640, H = 384, SMALL = 4, SPEED = 35 / 3.6, BUILT = 120000, MOST = 1.8;

// The clips by route and sky, so that each world is built once.
const groups = new Map();
for (const name of readdirSync(clips).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5))) {
  const c = JSON.parse(readFileSync(join(clips, `${name}.json`)));
  const key = [c.id, c.sky.season, c.sky.time, c.sky.weather].join('/');
  if (!groups.has(key)) groups.set(key, []);
  groups.get(key).push({ name, frames: c.frames.slice(0, 3).map(f => ({ d: f.d, at: f.at })) });
}

// In the page: of each clip of a route and sky, the world without a grade at
// the camera of its third picture, as the clip went there, and the photo,
// both in pixels of SMALL × SMALL as RGB bytes, and which of those are all
// of the world, not of the sky: [ours, theirs, world]; null for one whose
// camera was further back (its `wider`), whose view is not ours.
async function take({ id, season, time, weather, list, W, H, SMALL, SPEED, BUILT }) {
  const [{ World }, { World3D }, { unpack }] = await Promise.all([import('/js/view/world.js'), import('/js/view/world3d.js'), import('/js/engine/route.js')]);
  const route = unpack(await (await fetch(`/roads/${id}.json`)).json());
  const box = document.body.appendChild(document.createElement('div'));
  box.style.cssText = `position: fixed; left: 0; top: 0; width: ${W}px; height: ${H}px`;
  const c = box.appendChild(document.createElement('canvas'));
  c.style.cssText = 'position: absolute; left: 0; top: 0; width: 100%; height: 100%';
  const w3 = new World3D(new World(c), id, route, { season, time, weather, lat: route.lat?.[0] ?? 52 });
  w3.c.style.cssText = c.style.cssText;
  Object.defineProperty(w3, 'scale', { get: () => 1 });
  w3.pace = { frame() {} };
  w3.L.grade = [1, 0, 1];
  const until = Date.now() + BUILT;
  for (w3.go(list[0].frames[0].d); !w3.ready && !w3.failed; w3.go(list[0].frames[0].d)) {
    if (Date.now() > until) throw new Error('not built in time');
    await new Promise(r => setTimeout(r, 50));
  }
  if (w3.failed) throw new Error(w3.failed);
  await w3.pictures;
  const o = new OffscreenCanvas(W, H), g = o.getContext('2d', { willReadFrequently: true }), w = W / SMALL, h = H / SMALL;
  // The picture on o in pixels of SMALL × SMALL; and which of them have no
  // pixel of the sky drawn magenta.
  const small = () => {
    const data = g.getImageData(0, 0, W, H).data, s = new Uint8Array(w * h * 3);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let k = 0; k < 3; k++) {
      let a = 0;
      for (let j = 0; j < SMALL; j++) for (let i = 0; i < SMALL; i++) a += data[((y * SMALL + j) * W + x * SMALL + i) * 4 + k];
      s[(y * w + x) * 3 + k] = Math.round(a / SMALL / SMALL);
    }
    return Array.from(s);
  };
  const ground = () => {
    const data = g.getImageData(0, 0, W, H).data, s = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let sky = false;
      for (let j = 0; j < SMALL; j++) for (let i = 0; i < SMALL; i++) {
        const p = ((y * SMALL + j) * W + x * SMALL + i) * 4;
        sky ||= data[p + 1] < 96 && data[p] > 128 && data[p + 2] > 128;
      }
      s.push(sky ? 0 : 1);
    }
    return s;
  };
  const out = [];
  for (const { name, frames } of list) {
    w3.cam = null;
    w3.pedal.clear();
    const dt = Math.max(1e-3, (frames[1].d - frames[0].d) / SPEED);
    for (const f of frames) {
      for (w3.go(f.d); w3.waiting || w3.job; w3.go(f.d)) await new Promise(r => setTimeout(r, 30));
      w3.drawn = '';
      w3.draw({ route, d: f.d, dt, wider: 0, riders: [] });
    }
    const at = frames[2].at;
    if (Math.hypot(w3.cam.x - at[0], w3.cam.y - at[1], w3.cam.z - at[2]) > 0.05) { out.push(null); continue; }
    g.drawImage(w3.c, 0, 0, W, H);
    const ours = small();
    // Once more, as still as may be, with the sky magenta.
    const { L, skyMap } = w3;
    w3.L = { ...L, top: [1, 0, 1], low: [1, 0, 1] };
    w3.skyMap = null;
    w3.drawn = '';
    w3.draw({ route, d: frames[2].d, dt: 1e-9, wider: 0, riders: [] });
    g.drawImage(w3.c, 0, 0, W, H);
    const world = ground();
    w3.L = L;
    w3.skyMap = skyMap;
    g.drawImage(await createImageBitmap(await (await fetch(`/photo/${name}`)).blob()), 0, 0, W, H);
    out.push([ours, small(), world]);
  }
  return out;
}

// What makes the world's pixels of ours like theirs: the lightness's 10th,
// 50th and 90th percentiles meet (a and c by least squares over the three,
// a at most MOST), and the colour's spread around it, from its 10th to its
// 90th percentile (s, the ratio of the two). With those percentiles.
function fit(pairs) {
  const Y = [[], []], C = [[], []];
  for (const [ours, theirs, world] of pairs) [ours, theirs].forEach((p, s) => {
    for (let i = 0; i < world.length; i++) {
      if (!world[i]) continue;
      const [r, g, b] = [p[3 * i] / 255, p[3 * i + 1] / 255, p[3 * i + 2] / 255], y = LUMA[0] * r + LUMA[1] * g + LUMA[2] * b;
      Y[s].push(y);
      C[s].push([b - y, r - y]);
    }
  });
  const at = (xs, q) => { const s = [...xs].sort((a, b) => a - b); return q.map(p => s[Math.floor(p * (s.length - 1))]); };
  const q = Y.map(y => at(y, [0.1, 0.5, 0.9]));
  const mo = (q[0][0] + q[0][1] + q[0][2]) / 3, mt = (q[1][0] + q[1][1] + q[1][2]) / 3;
  const a = Math.min(MOST, q[0].reduce((p, x, i) => p + (x - mo) * (q[1][i] - mt), 0) / q[0].reduce((p, x) => p + (x - mo) ** 2, 0));
  const spread = cs => [0, 1].reduce((p, k) => { const [lo, hi] = at(cs.map(c => c[k]), [0.1, 0.9]); return p + hi - lo; }, 0);
  return { grade: [a, mt - a * mo, spread(C[1]) / spread(C[0])], q };
}

const stop = await serve();
// On the computer's GPU: many times faster than drawn in software.
const b = await chromium.launch({ args: ['--enable-features=Vulkan', '--use-angle=vulkan', '--ignore-gpu-blocklist'] });
try {
  const page = await b.newPage({ viewport: { width: W, height: H } });
  page.on('pageerror', e => console.error('page:', e.message));
  await page.route('**/photo/*', r => r.fulfill({ body: readFileSync(join(clips, `${decodeURIComponent(r.request().url().split('/photo/')[1])}-photo.png`)) }));
  const by = new Map();
  let n = 0, kept = 0;
  for (const [key, list] of groups) {
    const [id, season, time, weather] = key.split('/');
    n += list.length;
    // Each world in a page of its own, which takes all it held along; one
    // that fails is left out.
    await page.goto(URL);
    let pairs;
    try {
      pairs = await page.evaluate(take, { id, season, time, weather, list, W, H, SMALL, SPEED, BUILT });
    } catch (e) {
      console.error(`${key}: left out, ${e.message.split('\n')[0]}`);
      continue;
    }
    const k = `${time}-${weather}`;
    if (!by.has(k)) by.set(k, []);
    for (const p of pairs) if (p) { by.get(k).push(p.map(x => Uint8Array.from(x))); kept++; }
    console.error(`${key}: ${n} clips, ${kept} kept`);
  }
  const f3 = v => +v.toFixed(3);
  console.log('export const GRADE = {');
  for (const [k, pairs] of [...by].sort()) {
    const { grade, q } = fit(pairs);
    console.log(`  '${k}': [${grade.map(f3).join(', ')}], // of ${pairs.length}`);
    console.error(`${k}: lightness 10/50/90 ours ${q[0].map(f3).join(' ')}, theirs ${q[1].map(f3).join(' ')}`);
  }
  console.log('};');
} finally {
  await b.close();
  await stop();
}
