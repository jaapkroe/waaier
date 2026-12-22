// The colour grade of the 3D world for each time of day and weather
// (engine/sky.js's GRADE; docs/generate.md, "The grade"): the world as it is
// now, without a grade, at the camera of each photo a model made of it, and
// what makes its pictures of one time and weather, all together, like those
// photos.
//
//   node generate/grade.mjs CLIPS
//
// CLIPS: the painter's teacher's, made by painter/capture.mjs and
// painter/teach.py on the branch neural-frames: of each, <name>.json with
// its sky and the cameras of its pictures, and <name>-photo.png, the photo
// of its third. From the repository's root, on a computer with a GPU;
// prints GRADE.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { URL, serve } from '../test/ui/lib.mjs';

const [clips] = process.argv.slice(2);
if (!clips) throw new Error('node generate/grade.mjs CLIPS');
// The size the pictures are compared at, after the photo's; the camera's
// speed as the clips were taken (painter/capture.mjs's SPEED).
const W = 640, H = 384, SMALL = 4, SPEED = 35 / 3.6;
const LUMA = [0.3, 0.59, 0.11];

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
// both in pixels of SMALL × SMALL, as [ours, theirs] of RGB bytes; null for
// one whose camera was further back (its `wider`), whose view is not ours.
async function take({ id, season, time, weather, list, W, H, SMALL, SPEED }) {
  const [{ World }, { World3D }, { unpack }, { graded }] = await Promise.all([import('/js/view/world.js'), import('/js/view/world3d.js'),
    import('/js/engine/route.js'), import('/js/engine/sky.js')]);
  const route = unpack(await (await fetch(`/roads/${id}.json`)).json());
  const box = document.body.appendChild(document.createElement('div'));
  box.style.cssText = `position: fixed; left: 0; top: 0; width: ${W}px; height: ${H}px`;
  const c = box.appendChild(document.createElement('canvas'));
  c.style.cssText = 'position: absolute; left: 0; top: 0; width: 100%; height: 100%';
  const w3 = new World3D(new World(c), id, route, { season, time, weather, lat: route.lat?.[0] ?? 52 });
  w3.c.style.cssText = c.style.cssText;
  Object.defineProperty(w3, 'scale', { get: () => 1 });
  w3.pace = { frame() {} };
  w3.L.grade = graded([1, 0, 1, 0, 0]);
  for (w3.go(list[0].frames[0].d); !w3.ready && !w3.failed; w3.go(list[0].frames[0].d)) await new Promise(r => setTimeout(r, 50));
  if (w3.failed) throw new Error(`${id}: ${w3.failed}`);
  await w3.pictures;
  const o = new OffscreenCanvas(W, H), g = o.getContext('2d', { willReadFrequently: true }), w = W / SMALL, h = H / SMALL;
  const small = () => {
    const data = g.getImageData(0, 0, W, H).data, s = new Uint8Array(w * h * 3);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let k = 0; k < 3; k++) {
      let a = 0;
      for (let j = 0; j < SMALL; j++) for (let i = 0; i < SMALL; i++) a += data[((y * SMALL + j) * W + x * SMALL + i) * 4 + k];
      s[(y * w + x) * 3 + k] = Math.round(a / SMALL / SMALL);
    }
    return Array.from(s);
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
    g.drawImage(await createImageBitmap(await (await fetch(`/photo/${name}`)).blob()), 0, 0, W, H);
    out.push([ours, small()]);
  }
  return out;
}

// What makes ours like theirs: the lightness's 10th, 50th and 90th
// percentiles meet (a and c by least squares over the three), the colour's
// spread meets (s, the ratio of the two), and its mean (u, v).
function fit(pairs) {
  const Y = [[], []], C = [[[], []], [[], []]];
  for (const pair of pairs) pair.forEach((p, s) => {
    for (let i = 0; i < p.length; i += 3) {
      const [r, g, b] = [p[i] / 255, p[i + 1] / 255, p[i + 2] / 255], y = LUMA[0] * r + LUMA[1] * g + LUMA[2] * b;
      Y[s].push(y);
      C[s][0].push(b - y);
      C[s][1].push(r - y);
    }
  });
  const q = Y.map(y => { y.sort((a, b) => a - b); return [0.1, 0.5, 0.9].map(p => y[Math.floor(p * (y.length - 1))]); });
  const mean = xs => xs.reduce((a, b) => a + b, 0) / xs.length, sd = xs => { const m = mean(xs); return Math.sqrt(mean(xs.map(x => (x - m) ** 2))); };
  const mo = mean(q[0]), mt = mean(q[1]);
  const a = q[0].reduce((p, x, i) => p + (x - mo) * (q[1][i] - mt), 0) / q[0].reduce((p, x) => p + (x - mo) ** 2, 0), c = mt - a * mo;
  const s = (sd(C[1][0]) + sd(C[1][1])) / (sd(C[0][0]) + sd(C[0][1]));
  return [a, c, s, mean(C[1][0]) - s * mean(C[0][0]), mean(C[1][1]) - s * mean(C[0][1])];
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
    // Each world in a page of its own, which takes all it held along.
    await page.goto(URL);
    const pairs = await page.evaluate(take, { id, season, time, weather, list, W, H, SMALL, SPEED });
    const k = `${time}-${weather}`;
    if (!by.has(k)) by.set(k, []);
    for (const p of pairs) if (p) { by.get(k).push(p.map(x => Uint8Array.from(x))); kept++; }
    n += list.length;
    console.error(`${key}: ${n} clips, ${kept} kept`);
  }
  const f3 = v => +v.toFixed(3);
  console.log('export const GRADE = {');
  for (const [k, pairs] of [...by].sort()) console.log(`  '${k}': [${fit(pairs).map(f3).join(', ')}], // of ${pairs.length}`);
  console.log('};');
} finally {
  await b.close();
  await stop();
}
