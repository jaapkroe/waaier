// Who is along the road of the 3D world (docs/world3d.md, "Life along the
// road"), on the GPU of a browser, at the end of a race up the Ventoux: a crowd
// and the arch are drawn, fewer at a lower detail and while frames are slow,
// within the triangles there is room for; they move while nobody rides, but
// not at the low detail; a rider's own name is among the words on the road,
// and none of the company's; the sound has what is near; and WebGL has no
// fault to say of it.
// node test/ui/life.mjs [folder for screenshots]
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { URL as APP, launch, serve, skip, world } from './lib.mjs';

const out = process.argv[2];
if (out) mkdirSync(out, { recursive: true });
if (!world('bedoin')) { skip('bedoin', 'life along the road'); process.exit(0); }
const stop = await serve();
const b = await launch();
try {
  for (const detail of [0, 1]) {
    const page = await b.newPage({ viewport: { width: 640, height: 360 } }), faults = [];
    page.on('pageerror', e => faults.push(e.message));
    await page.goto(APP);
    await page.evaluate(d => { localStorage.setItem('waaier.detail3d', String(d)); localStorage.setItem('waaier.textures3d', 'false'); }, detail);
    const got = await page.evaluate(async () => {
      const [{ World }, { World3D }, { unpack }, { lines }] = await Promise.all(['view/world.js', 'view/world3d.js', 'engine/route.js', 'engine/lines.js'].map(f => import(`/js/${f}`)));
      const packed = await (await fetch('/roads/bedoin.json')).json(), route = unpack(packed), box = document.body.appendChild(document.createElement('div'));
      box.style.cssText = 'position: fixed; inset: 0; z-index: 2147483647';
      const c = box.appendChild(document.createElement('canvas')), fill = 'position: absolute; left: 0; top: 0; width: 100%; height: 100%';
      c.style.cssText = fill;
      const w = new World3D(new World(c), 'bedoin', route, null, lines(route, route.total, packed.land)), d = route.total - 45, { gl } = w;
      w.c.style.cssText = fill;
      for (w.go(d); !w.ready && !w.failed; w.go(d)) await new Promise(r => setTimeout(r, 100));
      if (w.failed) return { failed: w.failed };
      await w.pictures;
      // Me alone, standing still, at a time of the ride's clock: what was drawn, and the picture.
      const draw = clock => {
        w.draw({ route, d, dt: 0, clock, riders: [{ id: 'me', who: 'Wiebe de Vries', name: 'Jij', d, me: true, color: '#1f6feb', cadence: 0 },
          { id: 'bot0', who: 'Tadej', d: d + 400, color: '#1f6feb', cadence: 0 }] });
        const px = new Uint8Array(4 * w.c.width * w.c.height);
        if (w.frame.drew) gl.readPixels(0, 0, w.c.width, w.c.height, gl.RGBA, gl.UNSIGNED_BYTE, px);
        return { drew: w.frame.drew, life: w.frame.life, tris: w.frame.tris, draws: w.frame.draws, px };
      };
      const [first, same] = [draw(1000), draw(1000.01)];
      const png = w.c.toDataURL('image/png').split(',')[1];
      w.time += 0.5;
      const later = draw(1000.5);
      let moved = 0;
      for (let i = 0; i < first.px.length; i += 4) if (Math.abs(first.px[i] - later.px[i]) + Math.abs(first.px[i + 1] - later.px[i + 1]) > 20) moved++;
      const words = [...w.parts.values()].length && w.letters.names, tell = ({ px, ...o }) => o, near = w.near, fault = gl.getError();
      // As while frames are slow, or on a hot phone (engine/pace.js's ladder): first the people.
      Object.defineProperty(w, 'step', { get: () => [1, 1] });
      w.drawn = '';
      return { first: tell(first), same: tell(same), later: tell(later), moved, words, near, fault, slow: tell(draw(1001)), png };
    });
    assert.ok(!got.failed, got.failed);
    assert.deepEqual(faults, []);
    assert.equal(got.fault, 0);
    if (out) writeFileSync(`${out}/life-${detail}.png`, Buffer.from(got.png, 'base64'));
    assert.ok(got.first.drew && got.first.life > (detail ? 35000 : 8000) && got.first.life < (detail ? 200000 : 60000), `${got.first.life} triangles of them at detail ${detail}`);
    assert.ok(!got.same.drew, 'drawn again though nothing moved');
    if (detail) {
      assert.ok(got.later.drew && got.moved > 300, `${got.moved} pixels moved in half a second`);
      assert.ok(got.slow.life < got.first.life * 0.6, `${got.slow.life} of ${got.first.life} while frames are slow`);
    } else assert.ok(!got.later.drew, 'the low detail stands still with the riders');
    assert.deepEqual(got.words, ['WIEBE']);
    assert.ok(got.near.some(n => n.kind === 'crowd') && got.near.every((n, i, all) => !i || n.d >= all[i - 1].d), 'what the sound has');
    await page.close();
    console.log(`ok  detail ${detail}: ${got.first.life} of ${got.first.tris} triangles, ${got.first.draws} draws${detail ? `, ${got.moved} pixels moved` : ''}`);
  }
} finally {
  await b.close();
  stop();
}
