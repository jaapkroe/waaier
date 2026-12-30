// The pictures the 3D world paints itself (docs/world3d.md, "Pictures"), on
// the GPU of a browser: only those that are asked for, the ones there stay as
// they are when more come; each has the colour it is to have on the whole, its
// edges meet, no part of it stands out, the light finds it flat on the whole; a model's takes the place
// of its own alone; and the sky has the more clouds the more they cover.
// And every shader program of a world is well, at the low and the normal
// detail, in summer and in winter: here also where there is no world.
// node test/ui/pictures.mjs
import assert from 'node:assert/strict';
import { URL as APP, launch, serve } from './lib.mjs';

const stop = await serve();
const b = await launch();
try {
  const page = await b.newPage(), faults = [];
  page.on('pageerror', e => faults.push(e.message));
  await page.goto(APP);
  const got = await page.evaluate(async () => {
    const [{ Pictures }, { wholeOf }, { GROUNDS, WALLS, KITS, BARKS }, { MATERIALS, SHEETS }, { FRONTS }, { KIT }] = await Promise.all(['/js/view/pictures.js', '/js/view/paint.js', '/js/view/paintings.js',
      '/js/engine/scenery.js', '/js/engine/things.js', '/js/view/body3d.js'].map(m => import(m)));
    const gl = new OffscreenCanvas(8, 8).getContext('webgl2'), f = gl.createFramebuffer(), real = window.fetch;
    // A model's picture of grass, all of one colour; a photo of asphalt and one of brick, its right half high and lighter; and of nothing else.
    const drawn = (w, h, ...parts) => {
      const c = new OffscreenCanvas(w, h), g = c.getContext('2d');
      for (const [colour, ...at] of parts) { g.fillStyle = colour; g.fillRect(...at); }
      return c.convertToBlob();
    };
    const photo = await drawn(16, 32, ['rgb(90, 80, 70)', 0, 0, 8, 16], ['rgb(180, 160, 140)', 8, 0, 8, 16], ['#000', 0, 16, 8, 16], ['#fff', 8, 16, 8, 16]);
    const there = { 'textures/grass.webp': await drawn(16, 16, ['rgb(180, 60, 40)', 0, 0, 16, 16]), 'photos/ground/asphalt.webp': photo, 'photos/fronts/brick.webp': photo };
    window.fetch = url => Promise.resolve(there[url] ? new Response(there[url]) : new Response('', { status: 404 }));
    // A layer's pixels at a mip, n × n of them.
    const read = (map, layer, level, n) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, map, level, layer);
      const px = new Uint8Array(4 * n * n);
      gl.readPixels(0, 0, n, n, gl.RGBA, gl.UNSIGNED_BYTE, px);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return px;
    };
    const mean = (map, layer, n) => [...read(map, layer, Math.log2(n), 1)];
    // As a phone with an Adreno GPU has it: of an array one copies out of (copyTexSubImage3D) it reads the first layer, whichever is asked for.
    const { framebufferTextureLayer: attach, copyTexSubImage3D: copied } = WebGL2RenderingContext.prototype;
    let from = null;
    gl.framebufferTextureLayer = (...x) => { from = x; attach.apply(gl, x); };
    gl.copyTexSubImage3D = (...x) => { attach.call(gl, ...from.slice(0, 4), 0); copied.apply(gl, x); };
    const m = new Pictures(gl, { most: 256 }), out = {};
    // First of the ground the last of all, asphalt and grass, then the rest: the array is as long as what it has.
    const asphalt = MATERIALS.findIndex(x => x.name === 'asphalt'), some = [MATERIALS.length - 1, asphalt, 0], bytes = i => read(m.maps.ground.map, m.at.ground[i], 0, 256).join();
    m.want('ground', some);
    await m.painted;
    out.first = { layers: m.maps.ground.layers, at: [...m.at.ground], done: m.done, kinds: Object.keys(m.maps) };
    const was = some.map(bytes);
    for (const [kind, all] of [['ground', MATERIALS], ['sheets', SHEETS], ['fronts', FRONTS]]) m.want(kind, all.keys());
    m.want('ground', some);
    out.busy = !m.done;
    await m.painted;
    // The canvas is still drawn on.
    const px = new Uint8Array(4);
    gl.clearColor(0.2, 0.4, 0.6, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    out.canvas = [...px];
    out.then = { layers: m.maps.ground.layers, at: [...m.at.ground], done: m.done, same: some.map((i, k) => bytes(i) === was[k]) };
    const all = kind => ({ kind, n: m.maps[kind].n });
    // How unlike two columns or rows of it side by side are: at most within, and where it meets itself.
    const seam = (px, n) => {
      const of = at => { let d = 0; for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) d += Math.abs(px[4 * at(i)[0] + c] - px[4 * at(i)[1] + c]); return d / n; };
      const across = k => of(i => [i * n + k, i * n + ((k + 1) % n)]), up = k => of(i => [k * n + i, ((k + 1) % n) * n + i]);
      return [across, up].map(q => [q(n - 1), Math.max(...Array.from({ length: n - 1 }, (_, k) => q(k)))]);
    };
    const { map, slopes, n } = m.maps.ground, { at } = m;
    Object.assign(out, { kinds: Object.keys(m.maps).map(all), error: String(m.error || '') });
    const ground = () => MATERIALS.map((x, i) => ({ name: x.name, want: wholeOf(GROUNDS[x.name], x.plain), got: mean(map, at.ground[i], n) }));
    // How light its sixteen parts are, the lightest to the darkest.
    const parts = (m2, i, k) => { const p = read(m2, i, Math.log2(k) - 2, 4), y = Array.from({ length: 16 }, (_, j) => p[4 * j] + 2 * p[4 * j + 1] + p[4 * j + 2]); return Math.max(...y) / Math.min(...y); };
    out.ground = ground().map((x, i) => ({ ...x, slope: mean(slopes, at.ground[i], n).slice(0, 2), seams: seam(read(map, at.ground[i], 0, n), n), patches: parts(map, at.ground[i], n) }));
    out.fronts = FRONTS.map((x, i) => ({ name: x.name, worn: !!WALLS[x.name].worn, got: mean(m.maps.fronts.map, at.fronts[i], m.maps.fronts.n) }));
    out.kit = KIT.map((x, i) => ({ name: x.name, worn: !!KITS[x.name].worn, got: mean(m.maps.kit.map, at.kit[i], m.maps.kit.n) }));
    // Of a sheet its colour where there is some.
    out.sheets = SHEETS.map((x, i) => {
      const px = read(m.maps.sheets.map, at.sheets[i], 0, 256), sum = [0, 0, 0, 0];
      for (let k = 0; k < px.length; k += 4) { for (let c = 0; c < 3; c++) sum[c] += px[k + c] * px[k + 3]; sum[3] += px[k + 3]; }
      return { name: x.name, bark: !!BARKS[x.name], want: x.plain, got: sum.slice(0, 3).map(v => v / sum[3]), full: sum[3] / 255 / 65536 };
    });
    await m.all;
    window.fetch = real;
    out.after = ground();
    // Of the two photos a spot in the left and one in the right half: its colour, and how high.
    const spots = (map, layer) => { const p = read(map, layer, 0, 256), at = x => [...p.slice(4 * (128 * 256 + x), 4 * (128 * 256 + x) + 4)]; return [at(64), at(192)]; };
    out.photos = { ground: spots(m.maps.ground.map, at.ground[asphalt]), fronts: spots(m.maps.fronts.map, at.fronts[FRONTS.findIndex(x => x.name === 'brick')]) };
    out.gl = gl.getError();
    // The sky by day straight up from the horizon, with fewer and more clouds: how much of it is not blue.
    const [{ Light }, { SKY_FS, SKY_VS }, { skyOf }] = await Promise.all(['/js/view/light.js', '/js/view/shaders/sky.js', '/js/engine/sky.js'].map(x => import(x)));
    const p = gl.createProgram();
    for (const [kind, src] of [[gl.VERTEX_SHADER, SKY_VS], [gl.FRAGMENT_SHADER, SKY_FS[2]]]) { const s = gl.createShader(kind); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = k => gl.getUniformLocation(p, k), target = gl.createTexture();
    gl.useProgram(p);
    for (const [k, unit] of [['uWide', 10], ['uSkyMap', 3]]) gl.uniform1i(u(k), unit);
    gl.uniformBlockBinding(p, gl.getUniformBlockIndex(p, 'Scene'), 0);
    gl.bindVertexArray(gl.createVertexArray());
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, target);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, 128, 128);
    out.sky = [0, 0.45, 0.6, 1].map(cover => {
      const l = new Light(gl, skyOf({}), () => {});
      l.L.clouds.cover = cover;
      l.write(0, true);
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target, 0);
      gl.viewport(0, 0, 128, 128);
      // Looking away from the sun, 45° up.
      const way = l.L.sun.slice(0, 2).map(v => -v / Math.hypot(l.L.sun[0], l.L.sun[1])), r = Math.SQRT1_2;
      gl.uniformMatrix3fv(u('uRay'), false, [way[1], -way[0], 0, -way[0] * r, -way[1] * r, r, way[0] * r, way[1] * r, r]);
      gl.uniform1f(u('uHorizon'), -2);
      gl.uniform2f(u('uEye'), 0, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      const px = new Uint8Array(4 * 128 * 128);
      gl.readPixels(0, 0, 128, 128, gl.RGBA, gl.UNSIGNED_BYTE, px);
      let grey = 0;
      for (let k = 64 * 128 * 4; k < px.length; k += 4) if (px[k + 2] - px[k] < 40) grey++;
      return grey / (64 * 128);
    });
    m.close();
    return out;
  });
  assert.equal(got.error, '');
  assert.equal(got.gl, 0);
  assert.deepEqual(got.first.kinds, ['wide', 'kit', 'ground'], 'what nobody asked for is not painted');
  assert.equal(got.first.layers, 3);
  assert.deepEqual(got.first.at.filter(v => v >= 0).sort(), [0, 1, 2]);
  assert.ok(got.first.done && got.busy && got.then.done, 'done while nothing is left to paint');
  assert.equal(got.then.layers, got.ground.length, 'none twice');
  got.first.at.forEach((v, i) => { if (v >= 0) assert.equal(got.then.at[i], v); });
  assert.deepEqual([...got.then.at].sort((a, b) => a - b), got.ground.map((_, i) => i));
  assert.deepEqual(got.then.same, [true, true, true], 'those that were there are the same to the byte');
  assert.deepEqual(got.canvas, [51, 102, 153, 255], 'and the canvas is still drawn on');
  console.log('ok  only what is asked for is painted, and what comes later beside it');
  assert.deepEqual(got.kinds.map(k => k.kind), ['wide', 'kit', 'ground', 'sheets', 'fronts']);
  const near = (a, b, most, what) => b.forEach((v, i) => assert.ok(Math.abs(a[i] - v) <= most, `${what}: ${a.slice(0, b.length).map(Math.round)}, not ${b.map(Math.round)}`));
  for (const { name, want, got: c, slope, seams, patches } of got.ground) {
    near(c, want, 4, `${name} on the whole`);
    near(slope, [127.5, 127.5], 4, `${name}: how it slopes on the whole`);
    for (const [there, most] of seams) assert.ok(there <= most * 1.2 + 2, `${name}: its edges meet (${there.toFixed(1)}, elsewhere ${most.toFixed(1)} at most)`);
    assert.ok(patches < 1.16, `${name}: no part of it so light or dark that one sees it again and again: ${patches.toFixed(2)}`);
  }
  for (const { name, worn, got: c } of [...got.fronts, ...got.kit]) { assert.ok(worn); near(c, [128], 3, `${name}: as light as its paint on the whole`); }
  for (const { name, bark, want, got: c, full } of got.sheets) {
    near(c, want, bark ? 4 : 14, `${name} on the whole`);
    assert.ok(bark ? full > 0.99 : full > 0.1 && full < 0.8, `${name}: how much of its card it fills: ${full.toFixed(2)}`);
  }
  console.log('ok  what the ground, the houses, the riders and the trees are made of is painted, in its plain colour, its edges meeting');
  got.after.forEach(({ name, got: c }, i) => (name === 'grass' ? near(c, [180, 60, 40], 3, 'the model\'s grass')
    : name === 'asphalt' ? near(c, got.ground[i].want, 4, 'the photo of asphalt on the whole') : assert.deepEqual(c, got.ground[i].got, `${name} stays the app's own`)));
  const [[low, high], [joint, brick]] = [got.photos.ground, got.photos.fronts];
  assert.ok(high[0] > 1.7 * low[0] && low[3] < 5 && high[3] > 250, `a photo's light and dark and its height: ${low} ${high}`);
  assert.ok(brick[0] > 1.7 * joint[0] && joint[1] > 250 && brick[1] < 5, `a wall's mortar lies low: ${joint} ${brick}`);
  console.log('ok  a photo and a model\'s picture take the place of their own alone');
  const [none, few, more, full] = got.sky;
  assert.ok(none < 0.02 && few > none + 0.02 && more > few + 0.1 && full > 0.95, `the clouds in the sky: ${got.sky.map(v => v.toFixed(2))}`);
  console.log('ok  the sky has the more clouds the more they cover, none to all of it');
  const wrong = await page.evaluate(async () => {
    const [{ World }, { World3D }, { unpack }] = await Promise.all(['/js/view/world.js', '/js/view/world3d.js', '/js/engine/route.js'].map(x => import(x)));
    const route = unpack(await (await fetch('/roads/huez.json')).json()), out = [];
    for (const [detail, season] of [[0, 'summer'], [1, 'summer'], [1, 'winter']]) {
      localStorage.setItem('waaier.detail3d', detail);
      const w = new World3D(new World(document.body.appendChild(document.createElement('canvas'))), 'huez', route, { season, time: 'day', weather: 'clear', lat: 45 });
      w.begin();
      await w.linked.catch(e => out.push(`${season}, detail ${detail}: ${e.message}`));
      if (w.gl.getError()) out.push(`${season}, detail ${detail}: WebGL has a fault`);
      w.close();
    }
    return out;
  });
  assert.deepEqual(wrong, []);
  console.log('ok  every shader program of a world, at the low and the normal detail, in summer and in winter');
  assert.deepEqual(faults, []);
} finally {
  await b.close();
  stop();
}
