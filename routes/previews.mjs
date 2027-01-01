// The picture of each route in the route choice → web/previews/<id>.webp
// (make previews): its own 3D world at the spot its entry names (view:
// {at: metres}), under the sky it proposes (sky), as the camera sees the road
// there, without riders. Needs the worlds (make worlds) and a browser
// (npm i --no-save playwright).
//   node routes/previews.mjs [--out DIR] [id ...]    those alone, or all
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { URL as HOME, launch, serve, skip, world } from '../test/ui/lib.mjs';
import { entry, ids as all } from './entry.mjs';

const args = process.argv.slice(2), at = args.indexOf('--out'), out = resolve(at < 0 ? 'web/previews' : args.splice(at, 2)[1]);
mkdirSync(out, { recursive: true });
// W by H of the picture; TALL: how high it is drawn, of which the picture
// is what lies from TOP on: the road, and as much of the sky as is worth it.
// BACK: how many m the camera is further back than behind a rider.
const VIEW = { W: 640, H: 376, TALL: 540, TOP: 44, BACK: 5, QUALITY: 0.72 };

async function draw({ id, view: { at: d }, sky, W, H, TALL, TOP, BACK, QUALITY }) {
  const [{ World }, { World3D }, { unpack }, { skyOf }] = await Promise.all(['view/world.js', 'view/world3d.js', 'engine/route.js', 'engine/sky.js'].map(f => import('/js/' + f)));
  const route = unpack(await (await fetch(`/roads/${id}.json`)).json());
  if (d > route.total) return { why: `view.at is beyond its end, ${Math.round(route.total)} m` };
  const box = document.body.appendChild(document.createElement('div')), c = box.appendChild(document.createElement('canvas')), flat = new World(c), s = skyOf(sky, route.lat[0]);
  box.style.cssText = `position:fixed;left:0;top:0;width:${W}px;height:${TALL}px;z-index:99`;
  flat.setSky(s);
  const w3 = new World3D(flat, id, route, s);
  for (const x of [c, w3.c]) x.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%';
  for (w3.go(d); (!w3.ready || w3.job) && !w3.failed; w3.go(d)) await new Promise(r => setTimeout(r, 60));
  if (w3.failed) return { why: `its world does not draw: ${w3.failed}` };
  await w3.pictures;
  w3.draw({ route, d, dt: 0, wider: BACK, riders: [] });
  const o = new OffscreenCanvas(W, H);
  o.getContext('2d').drawImage(w3.c, 0, -TOP, W, TALL);
  const bytes = new Uint8Array(await (await o.convertToBlob({ type: 'image/webp', quality: QUALITY })).arrayBuffer());
  return { bytes: btoa(Array.from(bytes, b => String.fromCharCode(b)).join('')) };
}

const stop = await serve(), b = await launch();
let sum = 0;
try {
  const page = await (await b.newContext({ viewport: { width: VIEW.W, height: VIEW.TALL } })).newPage();
  for (const id of args.length ? args : all) {
    if (!world(id)) { skip(id, `the picture of ${id}`); continue; }
    await page.goto(HOME);
    const { view, sky } = entry(id), { bytes, why } = await page.evaluate(draw, { id, view, sky, ...VIEW });
    if (why) { console.error(`${id}: ${why}`); process.exitCode = 1; continue; }
    const file = Buffer.from(bytes, 'base64');
    writeFileSync(join(out, `${id}.webp`), file);
    sum += file.length;
    console.log(`${id}: ${Math.round(file.length / 1000)} kB`);
  }
  console.log(`${Math.round(sum / 1000)} kB in all`);
} finally { await b.close(); await stop(); }
process.exit();
