// The painter (web/js/view/painter.js) gives what its network gives in
// PyTorch (painter/net.py), and the speed test page measures it. Needs a GPU
// that WebGPU reaches: without one it says so and skips.
//
//   node test/ui/painter.mjs [a folder for the pages' pictures]
//
// test/data/painter.json: what a small network gave there, made by
// painter/check.py; its weights and what it is given are made up here as there.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { URL, serve } from './lib.mjs';

const out = process.argv[2];
const given = JSON.parse(readFileSync('test/data/painter.json', 'utf8'));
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
