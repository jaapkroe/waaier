// The painter (web/js/view/painter.js) gives what its network gives in
// PyTorch (painter/net.py); the photo look (web/js/view/photo.js) gives it
// what painter/clips.py and net.py give it, and paints what net.py does of
// its answer; the speed test page measures it. Needs a GPU that WebGPU
// reaches: without one it says so and skips. Chosen under Your view, it
// paints a ride; where the server has no network for it, it says so, and
// the 3D world goes on.
//
//   node test/ui/painter.mjs [a folder for the pages' pictures]
//
// test/data/painter.json: what a small network gave there, made by
// painter/check.py; its weights and what it is given are made up here as
// there. test/data/photo.json: two pictures of a made-up world, as check.py
// has them, and what PyTorch makes of them.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright';
import { SEASONS, TIMES, WEATHERS } from '../../web/js/engine/sky.js';
import { SIZES, biasesOf, count, layers } from '../../web/js/view/painter.js';
import { URL, demo, rider, serve, skip, world } from './lib.mjs';

const out = process.argv[2];
const until = async (what, fn, ms = 30000) => { for (const t0 = Date.now(); Date.now() - t0 < ms; await sleep(200)) if (await fn()) return; throw new Error('never: ' + what); };
const given = JSON.parse(readFileSync('test/data/painter.json', 'utf8')), photo = JSON.parse(readFileSync('test/data/photo.json', 'utf8'));
const stop = await serve();
const b = await chromium.launch({ args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=vulkan', '--ignore-gpu-blocklist'] });
try {
  const page = await b.newPage({ viewport: { width: 390, height: 844 }, locale: 'nl' }), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(URL + 'speed.html?soak=8');
  await page.waitForSelector('h1');
  if (await page.locator('.verdict.no').count()) {
    console.log('skip  the painter: no GPU for WebGPU here');
  } else {
    // In 16 and in 32 bits: the same as PyTorch, but for rounding.
    for (const half of [true, false]) {
      const off = await page.evaluate(async ({ given, half }) => {
        const { IN, Painter, count, halves, layers, weightsOf, biasesOf } = await import('/js/view/painter.js');
        const numbers = (n, s) => Float64Array.from({ length: n }, () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 31 - 1);
        const g = await Painter.gpu();
        if (half && !g.half) return null;
        const { device } = g, { w, W, H } = given, weights = Float32Array.from(numbers(count(w), 1));
        let n = 0;
        for (const q of layers(w)) {
          const scale = Math.fround(1.5 / Math.sqrt(weightsOf(q) / biasesOf(q)));
          for (let i = 0; i < weightsOf(q); i++) weights[n + i] *= scale;
          n += weightsOf(q) + biasesOf(q);
        }
        const net = await new Painter({ device, half }, w, W, H, weights).ready();
        const input = Float32Array.from(numbers((W / 2) * (H / 2) * IN, 2));
        const want = new Float32Array(Uint8Array.from(atob(given.output), c => c.charCodeAt(0)).buffer);
        device.queue.writeBuffer(net.input, 0, half ? halves(input) : input);
        const size = want.length * (half ? 2 : 4), back = device.createBuffer({ size, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
        const e = device.createCommandEncoder();
        net.run(e);
        e.copyBufferToBuffer(net.output, 0, back, 0, size);
        device.queue.submit([e.finish()]);
        await back.mapAsync(GPUMapMode.READ);
        const raw = back.getMappedRange(), got = half ? new Float16Array(raw) : new Float32Array(raw);
        let most = 0, top = 0;
        want.forEach((v, i) => { most = Math.max(most, Math.abs(v - got[i])); top = Math.max(top, Math.abs(v)); });
        return most / top;
      }, { given, half });
      if (off !== null) assert.ok(off < (half ? 0.02 : 1e-4), `${half ? 16 : 32} bits: off by ${off}`);
      console.log(`ok    as PyTorch in ${half ? 16 : 32} bits: ${off === null ? 'not here' : `off by ${(off * 100).toFixed(4)}% at most`}`);
    }
    // The second of two pictures: what the network gets of it, with what was
    // painted of the first (made up) moved along; then what it paints of a
    // made-up answer, and what it writes down. In 16 bits and in 32.
    for (const half of [true, false]) {
      const off = await page.evaluate(async ({ photo, half }) => {
        const { Painting } = await import('/js/view/photo.js');
        const { Painter, SIZES, count, halves } = await import('/js/view/painter.js');
        const g = await Painter.gpu();
        if (half && !g.half) return null;
        const { device } = g, { W, H } = photo;
        const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)), floats = s => new Float32Array(bytes(s).buffer);
        const p = await Painting.make({ device, half }, new Float32Array(count(SIZES.middle)), floats(photo.lands), W, H);
        const step = (f, run) => {
          p.put(bytes(f.packed));
          p.tell(Float32Array.from(f.m), f.cam, f.riders.map(r => ({ r: { id: r.id }, at: r.at, bones: Float32Array.from(r.bones) })));
          const e = device.createCommandEncoder();
          run(e);
          device.queue.submit([e.finish()]);
        };
        const read = async (size, copy) => {
          const back = device.createBuffer({ size, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }), e = device.createCommandEncoder();
          copy(e, back);
          device.queue.submit([e.finish()]);
          await back.mapAsync(GPUMapMode.READ);
          return back.getMappedRange().slice(0);
        };
        // The most a differs from b, of which each n numbers are each m of a (rgb of rgba).
        const most = (a, b, n = 1, m = n) => b.reduce((most, v, i) => Math.max(most, Math.abs(v - a[Math.floor(i / n) * m + (i % n)])), 0);
        step(photo.frames[0], e => p.gather(e));
        p.turn();
        const last = floats(photo.last), rgba = new Float32Array(W * H * 4).fill(1);
        for (let i = 0; i < W * H; i++) rgba.set(last.subarray(i * 3, i * 3 + 3), i * 4);
        device.queue.writeTexture({ texture: p.painted[1 - p.k] }, halves(rgba), { bytesPerRow: W * 8 }, [W, H]);
        device.queue.writeBuffer(p.memory[1 - p.k], 0, floats(photo.written));
        step(photo.frames[1], e => p.gather(e));
        const n = (W / 2) * (H / 2) * 72, want = floats(photo.given);
        const raw = await read(n * (half ? 2 : 4), (e, b) => e.copyBufferToBuffer(p.net.input, 0, b, 0, n * (half ? 2 : 4)));
        const got = half ? new Float16Array(raw) : new Float32Array(raw);
        // Where the last picture says something: the same pixels.
        let kept = 0, wrong = 0;
        for (let i = 0; i < n; i += 72) for (let s = 56; s < 60; s++) { kept += want[i + s]; wrong += Math.abs(want[i + s] - got[i + s]) > 0.5; }
        const answer = floats(photo.raw);
        device.queue.writeBuffer(p.net.output, 0, half ? halves(answer) : answer);
        const e = device.createCommandEncoder();
        p.compose(e);
        device.queue.submit([e.finish()]);
        const painted = new Float16Array(await read(W * H * 8, (e, b) => e.copyTextureToBuffer({ texture: p.painted[p.k] }, { buffer: b, bytesPerRow: W * 8 }, [W, H])));
        const wrote = new Float32Array(await read(W * H * 8, (e, b) => e.copyBufferToBuffer(p.memory[p.k], 0, b, 0, W * H * 8)));
        p.close();
        return { kept, wrong, given: most(got, want), painted: most(painted, floats(photo.painted), 3, 4), wrote: most(wrote, floats(photo.wrote)) };
      }, { photo, half });
      if (off === null) { console.log(`ok    the photo look in ${half ? 16 : 32} bits: not here`); continue; }
      assert.equal(off.wrong, 0, `pixels where the last picture says something, or not, of ${off.kept}`);
      assert.ok(off.given < (half ? 3e-3 : 1e-4) && off.painted < 2e-3 && off.wrote < 1e-5, JSON.stringify(off));
      console.log(`ok    the photo look in ${half ? 16 : 32} bits: as PyTorch, the same ${off.kept} pixels keep the last picture; off by ${off.given.toFixed(5)} at most`);
    }
    // What the world draws for the painter, packed in its GL, is what
    // painter/capture.mjs wrote of it for the network to learn from: the
    // same bytes, and how far, in 16 bits (photo.js's FAR). WebGPU takes
    // it over from the canvas as it is.
    if (!world('zevenheuvelen')) skip('zevenheuvelen', 'the photo look\'s packing');
    else {
      const app = await b.newPage({ viewport: { width: 390, height: 844 }, locale: 'nl' });
      app.on('pageerror', e => errors.push(e.message));
      await app.goto(URL);
      const off = await app.evaluate(async () => {
        const [{ World }, { World3D }, { unpack }, { BYTES, fours, packer, targetOf }, { Painter }] = await Promise.all(['/js/view/world.js', '/js/view/world3d.js',
          '/js/engine/route.js', '/js/view/photo.js', '/js/view/painter.js'].map(m => import(m)));
        // The device first: the canvas keeps its picture only until the page waits.
        const W = 128, H = 64, route = unpack(await (await fetch('/roads/zevenheuvelen.json')).json()), { device } = await Painter.gpu();
        const box = document.body.appendChild(document.createElement('div')), c = box.appendChild(document.createElement('canvas'));
        box.style.cssText = `position: fixed; left: 0; top: 0; width: ${W}px; height: ${H}px`;
        const w3 = new World3D(new World(c), 'zevenheuvelen', route, null, [], { inputs: true }), gl = w3.gl;
        for (w3.go(9040); !w3.ready && !w3.failed; w3.go(9040)) await new Promise(r => setTimeout(r, 50));
        gl.getExtension('EXT_color_buffer_float');
        const target = (w3.target = targetOf(gl, W * 2, H * 2)), riders = [['me', 9040, 0], ['a', 9046, 0.4], ['b', 9049, -0.8]];
        w3.draw({ route, d: 9040, dt: 0.05, riders: riders.map(([id, d, side]) => ({ id, d, side, me: id === 'me', color: '#d9372c', cadence: 85, woman: id === 'b' })) });
        const n = W * H * 16, read = (i, Kind, type) => {
          const out = new Kind(n);
          gl.bindFramebuffer(gl.FRAMEBUFFER, target.f);
          gl.readBuffer(gl.COLOR_ATTACHMENT0 + i);
          gl.readPixels(0, 0, W * 2, H * 2, gl.RGBA, type, out);
          return out;
        };
        const { bytes, far } = fours({ rgb: read(0, Uint8Array, gl.UNSIGNED_BYTE), g: read(1, Uint8Array, gl.UNSIGNED_BYTE),
          far: read(2, Float32Array, gl.FLOAT), shade: read(3, Uint8Array, gl.UNSIGNED_BYTE) }, W, H);
        packer(gl).pack(target);
        const got = new Uint8Array(W * H * 5 * 4);
        gl.readPixels(0, 0, W, H * 5, gl.RGBA, gl.UNSIGNED_BYTE, got);
        // Each tile's bytes of each pixel, of capture.mjs's; the 16 bits of how far.
        const TILE = [[0, 1, 2], [9, 10, 11], [12, 4, 8], [5, 6, 7]];
        let wrong = 0, most = 0, riding = 0;
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
          const b = (y * W + x) * BYTES, at = t => ((H * 5 - 1 - (t * H + y)) * W + x) * 4;
          TILE.forEach((ks, t) => ks.forEach((k, i) => { wrong += got[at(t) + i] !== bytes[b + k]; }));
          wrong += got[at(4) + 2] !== bytes[b + 13];
          riding += bytes[b + 13] > 0;
          const u = far[y * W + x] > 0 ? Math.min(65535, Math.max(1, Math.round((Math.log2(far[y * W + x] + 1) / 15) * 65535))) : 0;
          most = Math.max(most, Math.abs(got[at(4)] * 256 + got[at(4) + 1] - u));
        }
        const { RENDER_ATTACHMENT, COPY_DST, COPY_SRC } = GPUTextureUsage;
        const t = device.createTexture({ format: 'rgba8unorm', size: [W, H * 5], usage: RENDER_ATTACHMENT | COPY_DST | COPY_SRC });
        const back = device.createBuffer({ size: W * H * 5 * 4, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
        device.queue.copyExternalImageToTexture({ source: gl.canvas }, { texture: t }, [W, H * 5]);
        const e = device.createCommandEncoder();
        e.copyTextureToBuffer({ texture: t }, { buffer: back, bytesPerRow: W * 4 }, [W, H * 5]);
        device.queue.submit([e.finish()]);
        await back.mapAsync(GPUMapMode.READ);
        const taken = new Uint8Array(back.getMappedRange());
        let moved = 0;
        for (let y = 0; y < H * 5; y++) for (let i = 0; i < W * 4; i++) moved += taken[y * W * 4 + i] !== got[(H * 5 - 1 - y) * W * 4 + i];
        device.destroy();
        w3.close();
        box.remove();
        return { wrong, most, riding, moved };
      });
      await app.close();
      assert.ok(off.riding > 20, `riders in the picture: ${off.riding} pixels`);
      assert.equal(off.wrong, 0, 'bytes not as capture.mjs has them');
      assert.ok(off.most <= 1, `how far: off by ${off.most} of 65535`);
      assert.equal(off.moved, 0, 'bytes changed on their way to WebGPU');
      console.log(`ok    the photo look's packing: what capture.mjs wrote, riders too (${off.riding} pixels), how far within ${off.most} of 65535; to WebGPU as it is`);
    }
    // A ride with the photo look, chosen in the sheet of the weather and the
    // view: with a network of nothing but zeros, served as web/painter/ has
    // it, it paints the 3D picture as it is; without one it says so.
    const told = SEASONS.length + TIMES.length + WEATHERS.length, zeros = Buffer.alloc(2 * (count(SIZES.middle) + 20 * 4
      + layers(SIZES.middle).reduce((n, q) => n + biasesOf(q) * told, 0)));
    if (!world('zevenheuvelen')) skip('zevenheuvelen', 'a ride in the photo look');
    else for (const there of [true, false]) {
      const r = await rider(b, 'Jaap', { ftp: 250 }, { width: 640, height: 400, set: { solo: { plan: { mode: 'ride', route: 'zevenheuvelen' }, road: null, v: 2 } },
        before: ctx => ctx.route('**/painter/middle.bin', q => q.fulfill(there ? { body: zeros } : { status: 404 })) });
      const { page: p } = r;
      await p.getByRole('button', { name: /Alleen rijden/ }).click();
      await p.getByRole('button', { name: /Seizoen, tijd en weer/ }).click();
      const sheet = p.getByRole('dialog', { name: 'Weer en beeld' });
      assert.equal(await sheet.getByRole('radio', { name: 'Uit' }).getAttribute('aria-checked'), 'true', 'off unless chosen');
      await sheet.getByRole('radio', { name: 'Aan' }).click();
      assert.equal(await p.evaluate(() => localStorage.getItem('waaier.photo3d')), 'true');
      await p.keyboard.press('Escape');
      await demo(p);
      await p.getByRole('button', { name: 'Start', exact: true }).click();
      const shown = () => p.evaluate(() => [...document.querySelectorAll('canvas.world3d')].map(c => !c.hidden));
      if (there) await until('the painted picture', async () => (await shown()).join() === 'false,true');
      else {
        await until('the note', () => p.evaluate(() => /^Deze server heeft de fotolook niet; de 3D-wereld gaat door\./.test(document.getElementById('note').textContent)));
        await until('the 3D world', async () => (await shown()).join() === 'true,false');
      }
      assert.deepEqual(r.errors, []);
      await p.context().close();
    }
    console.log('ok    the photo look in a ride: chosen under Your view, off unless chosen; it paints, or says the server has no network for it');
    await page.click('button.go');
    await page.waitForSelector('.verdict', { timeout: 60000 });
    assert.equal(await page.locator('table tr').count(), 4, 'three networks and a head');
    await page.locator('button:not(.go)').first().click();
    await page.waitForFunction(() => document.querySelectorAll('.verdict').length === 2, null, { timeout: 30000 });
    assert.match(await page.locator('pre').innerText(), /middle, 20 a second/);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the page fits a phone');
    if (out) await page.screenshot({ path: join(out, 'speed.png'), fullPage: true });
    console.log('ok    the speed test, short and long');
  }
  assert.deepEqual(errors, []);
} finally {
  await b.close();
  await stop();
}
