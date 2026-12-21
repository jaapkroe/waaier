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
// picture, <name>-<k>.bin.gz: for each pixel, from the top, BYTES numbers of a
// byte, then how far it is (f32, m; 0: the sky), then, of a rider, who moves,
// which place on that part of the rider it is (3 × f32, m). Each pixel is of
// the four the world is drawn in, two by two: its colour, how level its face
// is, its grain and its shade are their mean, as a smooth edge has them; its
// kind and how far it is those of the nearest. In <name>.json the camera of
// each, how to come from a pixel to the place in the world, and where each part
// of each rider is. <name>.png: its third picture, twice as big and smooth, for the teacher;
// of a film, of every picture.
//
// The world's own shaders draw it. Here they are given more to write down:
// `patch`, in the page, before the world makes them.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzip } from 'node:zlib';
import { promisify } from 'node:util';
import { chromium } from 'playwright';
import { URL, serve } from '../test/ui/lib.mjs';

const W = 640, H = 384;
// Of each pixel: its colour (3), kind, how level, grain fine and coarse, how much light the shade leaves, the kind of land and 1
// (scenery.js), the kinds of its four, of a rider 1 + 16 × which of them + which part of it (rider3d.js), 0 (2).
const BYTES = 16;
const RIDER = 20; // the kind of a rider; a tree's is 10 and which of TREES it is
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

// In the page, before anything else: every shader that draws the world also
// writes, in a second and a third picture, the kind of thing, how level its
// face is, the grain of the place it is at, and how far it is.
function patch() {
  const P = WebGL2RenderingContext.prototype, own = P.shaderSource;
  const GRAIN = `
uint mixed(uvec3 v) { v = v * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; return v.x; }
float lattice(ivec3 c) { return float(mixed(uvec3(c + 1000000)) >> 8) / 16777216.0; }
float smoothed(vec3 p) {
  ivec3 c = ivec3(floor(p)); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  vec4 a = vec4(lattice(c), lattice(c + ivec3(1, 0, 0)), lattice(c + ivec3(0, 1, 0)), lattice(c + ivec3(1, 1, 0)));
  vec4 b = vec4(lattice(c + ivec3(0, 0, 1)), lattice(c + ivec3(1, 0, 1)), lattice(c + ivec3(0, 1, 1)), lattice(c + ivec3(1, 1, 1)));
  vec4 m = mix(a, b, f.z); vec2 n = mix(m.xy, m.zw, f.y); return mix(n.x, n.y, f.x);
}
// Grain of the world, as big as some pixels: of the two sizes nearest that, as far as each is.
float grain(vec3 p, float pixels) {
  float s = log2(max(1e-4, pixels * sqrt(length(dFdx(p)) * length(dFdy(p))))), l = floor(s);
  return mix(smoothed(p / exp2(l)), smoothed(p / exp2(l + 1.0) + 17.0), s - l);
}`;
  P.shaderSource = function (s, src) {
    const end = more => { src = src.replace(/\}\s*$/, `${more}\n}`); };
    if (src.includes('uniform mat4 uM;') && src.includes('out vec3 vCol;')) {
      src = src.replace('void main() {', 'out highp vec3 vAt;\nflat out float vLand;\nflat out float vPart;\nout highp vec3 vOwn;\nvoid main() {');
      if (src.includes('aAt;')) end('  vAt = aAt.xyz + q * size; vLand = 0.0; vPart = 0.0; vOwn = vec3(0.0);');
      else if (src.includes('uBone[')) {
        // A rider goes along with its grain.
        src = src.replace('uniform vec3 uAt;', 'uniform vec3 uAt;\nuniform float uWho;');
        end('  vAt = aPos + aOf.x * 3.0; vLand = 0.0; vPart = 1.0 + uWho * 16.0 + floor(aOf.x + 0.5); vOwn = aPos;');
      } else end('  vAt = aPos; vLand = aCol.a * 255.0; vPart = 0.0; vOwn = vec3(0.0);');
    } else if (src.includes('in vec3 vCol;')) {
      src = src.replace('precision mediump float;', `precision highp float;
precision highp int;
in highp vec3 vAt;
flat in float vLand;
flat in float vPart;
in highp vec3 vOwn;
uniform float uKind;
layout(location = 1) out vec4 oG;
layout(location = 2) out vec4 oD;
layout(location = 3) out vec4 oS;${GRAIN}`)
        .replace('out vec4 o;', 'layout(location = 0) out vec4 o;')
        .replace('uniform float uBare;', 'uniform mediump float uBare;')
        // No picture here of more samples to a pixel: a leaf is there or not.
        .replace('if (a < 0.1) discard;', 'if (a < 0.5) discard;');
      end(`  vec3 face = normalize(cross(dFdx(vP), dFdy(vP)));
  float lit = dot(${src.includes('vLeaf') ? 'c' : 'vCol'}, vec3(1.0));
  oG = vec4(uKind / 255.0, abs(face.z), grain(vAt, 2.5), grain(vAt, 14.0));
  oD = vec4(length(vP), vOwn);
  oS = vec4(clamp(dot(o.rgb, vec3(1.0)) / max(lit, 0.01), 0.0, 1.0), vLand / 255.0, vPart / 255.0, 1.0);`);
    } else if (src.includes('uniform vec3 uTop;')) {
      src = src.replace('out vec4 o;', 'layout(location = 0) out vec4 o;\nlayout(location = 1) out vec4 oG;\nlayout(location = 2) out vec4 oD;\nlayout(location = 3) out vec4 oS;');
      end('  oG = vec4(0.0);\n  oD = vec4(0.0);\n  oS = vec4(1.0, 0.0, 0.0, 1.0);');
    }
    own.call(this, s, src);
  };
}

// In the page: the world of a route, and a picture of it at d.
async function open({ id, sky, W, H, BYTES, RIDER }) {
  const [{ World }, { World3D }, { surfaceAt, unpack }, { TREES, EX }] = await Promise.all([import('/js/view/world.js'), import('/js/view/world3d.js'), import('/js/engine/route.js'), import('/js/engine/scenery.js')]);
  const route = unpack(await (await fetch(`/roads/${id}.json`)).json());
  sky = { ...sky, lat: route.lat?.[0] ?? 52 };
  window.was?.();
  const box = document.body.appendChild(document.createElement('div'));
  box.style.cssText = `position: fixed; left: 0; top: 0; width: ${W}px; height: ${H}px; z-index: 2147483647`;
  const c = box.appendChild(document.createElement('canvas')), fill = 'position: absolute; left: 0; top: 0; width: 100%; height: 100%';
  c.style.cssText = fill;
  const w3 = new World3D(new World(c), id, route, sky), gl = w3.gl;
  w3.c.style.cssText = fill;
  window.was = () => { w3.close(); box.remove(); };
  let sharp = 1;
  Object.defineProperty(w3, 'scale', { get: () => sharp });
  w3.pace = { frame() {} };
  for (w3.go(100); !w3.ready && !w3.failed; w3.go(100)) await new Promise(r => setTimeout(r, 50));
  if (w3.failed) throw new Error(w3.failed);
  for (const p of w3.parts.values()) p.signs = []; // their letters are not to be painted
  if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('no float pictures');

  // The kind of what is drawn, from what the world sets before it draws.
  let M = null, program = null, kind = 4, vao = null, j = 0;
  const where = new Map(), over = (name, f) => { const was = gl[name].bind(gl); gl[name] = (...a) => { f(...a); return was(...a); }; };
  const place = name => { const k = program; if (!where.has(k)) where.set(k, {}); return (where.get(k)[name] ??= gl.getUniformLocation(k, name)); };
  over('useProgram', p => { program = p; kind = 4; j = 0; });
  over('uniformMatrix4fv', (l, t, m) => { if (program === w3.mesh.p && m.length === 16) M = Array.from(m); });
  over('polygonOffset', (a, b) => { kind = b === -2 ? 1 : b === -4 ? 2 : 3; });
  over('disable', k => { if (k === gl.POLYGON_OFFSET_FILL) kind = 4; });
  over('bindVertexArray', v => { vao = v; });
  const tell = () => {
    let k = kind;
    TREES.forEach((t, i) => { if (w3.leaf[t]?.vao === vao || [...w3.parts.values()].some(p => p.trees[t].some(x => x.vao === vao))) k = 10 + i; });
    const u = place('uKind');
    if (u) gl.uniform1f(u, k);
  };
  over('drawElements', tell);
  const parts = gl.getExtension('OES_draw_buffers_indexed'), OTHERS = [1, 2, 3];
  const rest = on => { for (const i of OTHERS) parts.colorMaskiOES(i, on, on, on, on); };
  const plainArrays = gl.drawArrays.bind(gl);
  gl.drawArrays = (...a) => {
    if (program === w3.rider.p) { gl.uniform1f(place('uKind'), RIDER); gl.uniform1f(place('uWho'), j++); }
    // The dim patch under a rider changes the colour alone.
    if (program === w3.patch.p) { for (const i of OTHERS) parts.disableiOES(gl.BLEND, i); rest(false); }
    plainArrays(...a);
    if (program === w3.patch.p) rest(true);
  };
  // The twigs of a bare crown further off are a shell that what is behind shows through, drawn last and mixed in. Painted it would be one of
  // glass: so it is left out of the colours, and only says that there is a tree, how far it is, and its grain. Not to the teacher.
  let mixed = false, without = false;
  over('enable', k => { if (k === gl.BLEND) mixed = true; });
  over('disable', k => { if (k === gl.BLEND) mixed = false; });
  const instanced = gl.drawArraysInstanced.bind(gl);
  gl.drawArraysInstanced = (...a) => {
    if (mixed && without) return;
    tell();
    if (mixed) for (const i of OTHERS) parts.disableiOES(gl.BLEND, i);
    if (mixed) parts.colorMaskiOES(0, false, false, false, false);
    instanced(...a);
    if (mixed) parts.colorMaskiOES(0, true, true, true, true);
  };

  const pictures = scale => {
    const f = gl.createFramebuffer(), w = W * scale, h = H * scale;
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    [gl.RGBA8, gl.RGBA8, gl.RGBA32F, gl.RGBA8].forEach((kindOf, i) => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texStorage2D(gl.TEXTURE_2D, 1, kindOf, w, h);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0);
    });
    const d = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, d);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d);
    gl.drawBuffers([0, 1, 2, 3].map(i => gl.COLOR_ATTACHMENT0 + i));
    return { f, w, h };
  };
  const double = pictures(2), fine = pictures(4);
  const draw = (d, dt, p, scale, riders, wider) => {
    sharp = scale;
    w3.drawn = '';
    w3.go(d);
    gl.bindFramebuffer(gl.FRAMEBUFFER, p.f);
    gl.clearBufferfv(gl.COLOR, 1, [0, 0, 0, 0]);
    w3.draw({ route, d, dt, wider, riders });
  };
  const send = (name, body) => fetch('/kept/' + name, { method: 'POST', body });
  const n = W * H, rgb = new Uint8Array(n * 16), g = new Uint8Array(n * 16), shade = new Uint8Array(n * 16), far = new Float32Array(n * 16);
  window.take = {
    total: route.total,
    under: d => surfaceAt(route, d) || 'asphalt',
    start() { w3.cam = null; w3.pedal.clear(); },
    // The picture at d, dt s after the last: its numbers, and the camera.
    async frame(name, d, dt, riders, wider) {
      draw(d, dt, double, 2, riders, wider);
      const look = (i, format, type, into) => { gl.readBuffer(gl.COLOR_ATTACHMENT0 + i); gl.readPixels(0, 0, W * 2, H * 2, format, type, into); };
      look(0, gl.RGBA, gl.UNSIGNED_BYTE, rgb); look(1, gl.RGBA, gl.UNSIGNED_BYTE, g); look(2, gl.RGBA, gl.FLOAT, far); look(3, gl.RGBA, gl.UNSIGNED_BYTE, shade);
      const out = new Uint8Array(n * (BYTES + 16)), f = new Float32Array(out.buffer, n * BYTES, n * 4), all = [0, 0, 0, 0];
      for (let y = 0, b = 0; y < H; y++) for (let x = 0; x < W; x++, b++) {
        const a = ((H * 2 - 1 - y * 2) * W * 2 + x * 2) * 4, o = b * BYTES;
        all[0] = a; all[1] = a + 4; all[2] = a - W * 8; all[3] = a - W * 8 + 4;
        let near = all[0];
        for (const q of all) if (far[q] > 0 && (far[q] < far[near] || far[near] <= 0)) near = q;
        const mean = (from, k) => (from[all[0] + k] + from[all[1] + k] + from[all[2] + k] + from[all[3] + k] + 2) >> 2;
        for (let k = 0; k < 3; k++) { out[o + k] = mean(rgb, k); out[o + 4 + k] = mean(g, 1 + k); }
        out[o + 3] = g[near];
        out[o + 7] = mean(shade, 0);
        out[o + 8] = shade[near + 1];
        out[o + 13] = shade[near + 2];
        for (let k = 0; k < 4; k++) out[o + 9 + k] = g[all[k]];
        f[b] = far[near];
        if (g[near] === RIDER) f.set(far.subarray(near + 1, near + 4), n + b * 3);
      }
      const { x, y, z, ground } = w3.cam;
      await send(name, out);
      return { d, M, at: [x, y, z], ground, riders: w3.shown.map(r => ({ at: Array.from(r.at), bones: Array.from(r.bones, v => Math.round(v * 1e5) / 1e5) })) };
    },
    // The same, twice as big and smooth: two pixels each way to one.
    async smooth(name, d, riders, wider) {
      without = true;
      draw(d, 1e-9, fine, 4, riders, wider);
      without = false;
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
await page.addInitScript(patch);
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
    const info = await page.evaluate(open, { id, sky, W, H, BYTES, RIDER }), frames = [], n = Math.floor(((to - from) / SPEED) * RATE);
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
        info = await page.evaluate(open, { id, sky, W, H, BYTES, RIDER });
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
