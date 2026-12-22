// The colour grade of the 3D world for each time of day and weather
// (engine/sky.js's GRADE; docs/generate.md, "The grade"): the world as it is
// now, without a grade, at the camera of each photo FLUX.2 klein made of
// it, and what makes the world's pixels of one time and weather, all
// together, like those of the photos, and its sky's like theirs.
//
//   node generate/grade.mjs CLIPS
//
// CLIPS: those photos, made for an earlier trial by painter/capture.mjs and
// painter/teach.py on the branch neural-frames: of each, <name>.json with
// its sky and the cameras of its pictures, and <name>-photo.png, the photo
// of its third. From the repository's root, on a computer with a GPU, with
// Playwright, the worlds, skies, textures and plants (make worlds, skies,
// textures, plants); prints CONTRAST and GRADE.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { URL, serve } from '../test/ui/lib.mjs';
import { LUMA, graded } from '../web/js/engine/sky.js';

const [clips] = process.argv.slice(2);
if (!clips) throw new Error('node generate/grade.mjs CLIPS');
for (const dir of ['worlds', 'skies', 'textures', 'plants']) {
  if (!existsSync(`web/${dir}`) || !readdirSync(`web/${dir}`).length) throw new Error(`no web/${dir}: make ${dir} first`);
}
// The size the pictures are compared at, after the photo's; the camera's
// speed as the clips were taken (painter/capture.mjs's SPEED); how long a
// world may take to be built, or a part of it (ms); the most of a pixel that
// may be of the haze or the sky, which the grade does not change; the
// percentiles of the lightness that are to meet.
const W = 640, H = 384, SMALL = 4, SPEED = 35 / 3.6, BUILT = 120000, NEAR = 0.2, Q = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9];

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
// both in pixels of SMALL × SMALL as RGB bytes, and which of those are of
// the world, with less than NEAR of the haze or the sky in any of its
// pixels (1), or all of the sky (2): [ours, theirs, which]; null for one
// whose camera was further back (its `wider`), whose view is not ours.
async function take({ id, season, time, weather, list, W, H, SMALL, SPEED, BUILT, NEAR }) {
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
  w3.light.L.grade = [1, 0, 1, 0];
  // Until done() holds, going to d; at most BUILT.
  const go = async (d, done) => {
    for (const until = Date.now() + BUILT; (w3.go(d), !done()); await new Promise(r => setTimeout(r, 30))) {
      if (Date.now() > until) throw new Error(`not built in time at ${d} m`);
    }
  };
  await go(list[0].frames[0].d, () => w3.ready || w3.failed);
  if (w3.failed) throw new Error(w3.failed);
  await Promise.race([w3.pictures, new Promise((_, no) => setTimeout(() => no(new Error('no pictures in time')), BUILT))]);
  const o = new OffscreenCanvas(W, H), g = o.getContext('2d', { willReadFrequently: true }), w = W / SMALL, h = H / SMALL;
  // The picture on o in pixels of SMALL × SMALL.
  const small = data => {
    const s = new Uint8Array(w * h * 3);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let k = 0; k < 3; k++) {
      let a = 0;
      for (let j = 0; j < SMALL; j++) for (let i = 0; i < SMALL; i++) a += data[((y * SMALL + j) * W + x * SMALL + i) * 4 + k];
      s[(y * w + x) * 3 + k] = Math.round(a / SMALL / SMALL);
    }
    return Array.from(s);
  };
  const shot = () => { g.drawImage(w3.c, 0, 0, W, H); return g.getImageData(0, 0, W, H).data; };
  // Which pixels of SMALL × SMALL are of the world and which of the sky:
  // drawn again with the sky and the haze magenta, how much of the haze's
  // green each pixel lost is how much of it is of the haze, or the sky.
  const which = (was, now, haze) => {
    const s = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let most = 0, sky = true;
      for (let j = 0; j < SMALL; j++) for (let i = 0; i < SMALL; i++) {
        const p = ((y * SMALL + j) * W + x * SMALL + i) * 4;
        most = Math.max(most, (was[p + 1] - now[p + 1]) / 255 / haze);
        sky &&= now[p] > 252 && now[p + 1] < 3 && now[p + 2] > 252;
      }
      s.push(most < NEAR ? 1 : sky ? 2 : 0);
    }
    return s;
  };
  const out = [];
  for (const { name, frames } of list) {
    w3.cam = null;
    w3.pedal.clear();
    const dt = Math.max(1e-3, (frames[1].d - frames[0].d) / SPEED);
    for (const f of frames) {
      await go(f.d, () => !w3.waiting && !w3.job);
      w3.drawn = '';
      w3.draw({ route, d: f.d, dt, wider: 0, riders: [] });
    }
    const at = frames[2].at;
    if (Math.hypot(w3.cam.x - at[0], w3.cam.y - at[1], w3.cam.z - at[2]) > 0.05) { out.push(null); continue; }
    const ours = shot();
    // Once more, as still as may be, with the sky and the haze magenta.
    const { L, pictures } = w3.light;
    Object.assign(w3.light, { L: { ...L, top: [1, 0, 1], low: [1, 0, 1], haze: [1, 0, 1] }, pictures: new Map() });
    w3.drawn = '';
    w3.draw({ route, d: frames[2].d, dt: 1e-9, wider: 0, riders: [] });
    const mask = which(ours, shot(), L.haze[1]);
    Object.assign(w3.light, { L, pictures });
    g.drawImage(await createImageBitmap(await (await fetch(`/photo/${name}`)).blob()), 0, 0, W, H);
    out.push([small(ours), small(g.getImageData(0, 0, W, H).data), mask]);
  }
  return out;
}

// What makes the world's pixels of ours like theirs, of each time and
// weather (by): the lightness's percentiles Q meet, by a straight line in
// log-odds, whose slope p, the contrast, is that of all of them together
// (by least squares over each one's percentiles about its mean) and whose
// offset b is each one's; then the colour's spread around it, from its 10th
// to its 90th percentile, of ours graded so meets that of theirs (s, the
// ratio of the two). The sky's percentiles meet by a shift in log-odds
// alone (h, their mean). With the lightness's 10th, 50th and 90th
// percentiles of ours, theirs and ours graded, of the world and of the sky.
function fit(by) {
  const lum = c => LUMA[0] * c[0] + LUMA[1] * c[1] + LUMA[2] * c[2];
  const at = (xs, q) => { const s = Float64Array.from(xs).sort(); return q.map(p => s[Math.floor(p * (s.length - 1))]); };
  const odds = y => { const v = Math.min(Math.max(y, 1e-3), 1 - 1e-3); return Math.log(v / (1 - v)); };
  const mean = xs => xs.reduce((a, v) => a + v, 0) / xs.length;
  const ten = cs => at(cs.map(lum), [0.1, 0.5, 0.9]);
  // Of pairs: [[ours, theirs] of the world, [ours, theirs] of the sky], each [r, g, b] of 0..1.
  const pixels = pairs => {
    const rgb = [[[], []], [[], []]];
    for (const [ours, theirs, which] of pairs) [ours, theirs].forEach((p, s) => {
      for (let i = 0; i < which.length; i++) if (which[i]) rgb[which[i] - 1][s].push([p[3 * i] / 255, p[3 * i + 1] / 255, p[3 * i + 2] / 255]);
    });
    return rgb;
  };
  const xy = new Map([...by].map(([k, pairs]) => [k, pixels(pairs)[0].map(cs => at(cs.map(lum), Q).map(odds))]));
  let sxy = 0, sxx = 0;
  for (const [x, y] of xy.values()) x.forEach((v, i) => { sxy += (v - mean(x)) * (y[i] - mean(y)); sxx += (v - mean(x)) ** 2; });
  const p = sxy / sxx;
  const spread = cs => [2, 0].reduce((a, k) => { const [lo, hi] = at(cs.map(c => c[k] - lum(c)), [0.1, 0.9]); return a + hi - lo; }, 0);
  return {
    p,
    each: [...by].map(([k, pairs]) => {
      const [world, sky] = pixels(pairs), [x, y] = xy.get(k), b = mean(y) - p * mean(x);
      const s = spread(world[1]) / spread(world[0].map(c => graded([p, b, 1], c)));
      const [xs, ys] = sky.map(cs => at(cs.map(lum), Q).map(odds)), h = mean(ys) - mean(xs);
      return {
        k, n: pairs.length, grade: [b, s, h],
        world: [...world, world[0].map(c => graded([p, b, s], c))].map(ten),
        sky: [...sky, sky[0].map(c => graded([1, h, 1], c))].map(ten),
      };
    }),
  };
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
      pairs = await page.evaluate(take, { id, season, time, weather, list, W, H, SMALL, SPEED, BUILT, NEAR });
    } catch (e) {
      console.error(`${key}: left out, ${e.message.split('\n')[0]}`);
      continue;
    }
    const k = `${time}-${weather}`;
    if (!by.has(k)) by.set(k, []);
    for (const p of pairs) if (p) { by.get(k).push(p.map(x => Uint8Array.from(x))); kept++; }
    console.error(`${key}: ${n} clips, ${kept} kept`);
  }
  const f3 = v => +v.toFixed(3), { p, each } = fit(new Map([...by].sort()));
  console.log(`export const CONTRAST = ${f3(p)};`);
  console.log('export const GRADE = {');
  for (const { k, n, grade, world, sky } of each) {
    console.log(`  '${k}': [${grade.map(f3).join(', ')}], // of ${n}`);
    for (const [what, q] of [['world', world], ['sky', sky]]) {
      console.error(`${k}: ${what}'s lightness 10/50/90 ours ${q[0].map(f3).join(' ')}, theirs ${q[1].map(f3).join(' ')}, graded ${q[2].map(f3).join(' ')}`);
    }
  }
  console.log('};');
} finally {
  await b.close();
  await stop();
}
