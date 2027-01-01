// Where one starts exploring (web/js/screens/start.js): where a route begins,
// out of the list or by its dot, or any place one taps on the map. The land
// round that is made as soon as it is chosen, by a server that is played, and
// then the ride begins there; it says so where there is no road, or no land,
// and where the server makes none there are the routes alone. A minute:
// node test/ui/place.mjs [folder for screenshots]
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { bake } from '../../web/js/engine/bake.js';
import { frameAt } from '../../web/js/engine/explore.js';
import { M } from '../../web/js/engine/world/levels.js';
import { lineString, overture, point } from '../parquet.mjs';
import { tile } from '../webp.mjs';
import { bakery, demo, launch, peek, rider, serve, sleep, tileHost } from './lib.mjs';

const out = process.argv[2], dir = mkdtempSync(join(tmpdir(), 'indoor-tourist-place-'));
if (out) mkdirSync(out, { recursive: true });
const until = async (what, fn, ms = 30000) => { for (const t0 = Date.now(); Date.now() - t0 < ms; await sleep(100)) if (await fn().catch(() => false)) return; throw new Error('never: ' + what); };

// The land of a square: roads that cross every 500 m, or none; its file.
async function land(name, { lat0, lon0 }, roads) {
  const at = ([x, y]) => [lon0 + x / (M * Math.cos((lat0 * Math.PI) / 180)), lat0 + y / M], lines = Array.from({ length: 9 }, (_, i) => i * 500);
  const { plan, bytes } = overture({ division: [{ country: 'FR', subtype: 'locality', ...point(at([2000, 2000])) }],
    segment: roads ? lines.flatMap(a => [lines.map(b => [a, b]), lines.map(b => [b, a])]).map(l => ({ subtype: 'road', class: 'residential', ...lineString(l.map(at)) })) : [] });
  const file = join(dir, `${name}.bin`);
  writeFileSync(file, new Uint8Array(await bake(null, { origin: [lat0, lon0], square: [0, 0] }, { plan, bytes, dem: async () => tile(() => 100), cover: async () => null })));
  return file;
}

const host = await tileHost(), stop = await serve({ TILE_URL: host.url }), b = await launch();
const done = { state: 'done', index: [{ from: 0, to: 0, at: 0, file: '0-0123456789ab.bin' }] };
const solo = (plan = {}) => ({ solo: { plan: { mode: 'explore', route: 'groesbeek', bots: 0, ...plan }, road: null, v: 2 }, detail3d: 0, scale3d: 0.5 });
let a;
const shot = async name => { if (out) await a.page.screenshot({ path: `${out}/${name}.png` }); };
const kept = () => a.page.evaluate(() => JSON.parse(localStorage.getItem('waaier.solo')).plan);
const lobby = () => a.page.getByRole('dialog', { name: 'Alleen rijden' }), pick = () => a.page.getByRole('dialog', { name: 'Waar begin je?' });
const open = async () => { await a.page.getByRole('button', { name: /Alleen rijden/ }).click(); await until('where one starts', async () => !/Even laden/.test(await lobby().textContent())); };
const change = async () => { await lobby().getByRole('button', { name: /Wijzig/ }).first().click(); await pick().getByRole('button', { name: 'Begin hier' }).waitFor(); await sleep(400); };
// A tap on the map, x and y from its middle.
const tap = async (x, y) => { const m = await pick().locator('.map').boundingBox(); await a.page.mouse.click(m.x + m.width / 2 + x, m.y + m.height / 2 + y); await sleep(200); };

try {
  // ---------- a server that makes land ----------
  const baker = Object.assign(bakery(), { next: { state: 'queued', queue: 2 } });
  baker.land = join(dir, 'land.bin');
  a = await rider(b, 'Jaap', { ftp: 260 }, { set: solo(), before: baker.serve });
  await demo(a.page);
  await open();
  assert.match(await lobby().textContent(), /Nijmegen en de Zevenheuvelen.*waar deze route begint/, 'at first where the route of the plan begins');
  await change();
  assert.equal(await pick().locator('.route-line').count(), await peek(a.page, 'app => app.roads.filter(r => r.world).length'), 'every route with a world');
  // Out of the list, then a dot beside it; the map goes along.
  await pick().locator('[data-id=veluwezoom]').click();
  assert.match(await pick().locator('.start-one').textContent(), /^Posbank/);
  await sleep(200);
  assert.equal(await pick().locator('.map .dot.on').count(), 1);
  const box = await pick().locator('.map').boundingBox(), on = await pick().locator('.map .dot.on circle').boundingBox();
  assert.ok(Math.abs(on.x + on.width / 2 - box.x - box.width / 2) < 2 && Math.abs(on.y + on.height / 2 - box.y - box.height / 2) < 2, 'in the middle of the map');
  // Dragged, the map moves and nothing else is chosen.
  await a.page.mouse.move(box.x + 60, box.y + 60); await a.page.mouse.down(); await a.page.mouse.move(box.x + 160, box.y + 110, { steps: 4 }); await a.page.mouse.up();
  await sleep(200);
  const moved = await pick().locator('.map .dot.on circle').boundingBox();
  assert.ok(Math.abs(moved.x - on.x - 100) < 3 && Math.abs(moved.y - on.y - 50) < 3, `${moved.x - on.x}, ${moved.y - on.y}`);
  assert.match(await pick().locator('.start-one').textContent(), /^Posbank/);
  // Its own dot tapped again after a place beside it.
  await tap(-120, -100);
  assert.match(await pick().locator('.start-one').textContent(), /^Plek op de kaart5\d,\d{3}° N, 5,\d{3}° O/);
  await tap(-120 + 220, -100 + 150);
  await shot('map');
  await pick().getByRole('button', { name: 'Alle startpunten' }).click();
  await sleep(300);
  assert.ok(await pick().locator('.map .dot text').count() > 0, 'far off, dots close together are one with their number');
  await shot('all');
  await pick().locator('[data-id=veluwezoom]').click();
  await pick().getByRole('button', { name: 'Begin hier' }).click();
  assert.deepEqual([(await kept()).from, (await kept()).route], ['veluwezoom', 'groesbeek'], 'the route of a ride over one stays');
  assert.equal(baker.posts.length, 0, 'no land asked for where a route begins');
  console.log('ok  a start out of the list and on the map, that drags and zooms');

  // A place of one's own: asked for at once; in line, made, there.
  await change();
  await tap(70, 60);
  assert.equal(baker.posts.length, 0, 'not before it is chosen');
  await pick().getByRole('button', { name: 'Begin hier' }).click();
  const { from } = await kept();
  assert.ok(from.lat > 51 && from.lat < 53 && from.lon > 5 && from.lon < 7, JSON.stringify(from));
  await until('the land is asked for', async () => baker.posts.length === 1);
  const { lat0, lon0 } = frameAt(from), [post] = baker.posts;
  assert.deepEqual([post.origin, post.square, 'far' in post], [[lat0, lon0], [0, 0], false]);
  const start = lobby().getByRole('button', { name: 'Start', exact: true });
  await until('it says so', async () => /wacht als nummer 2/.test(await lobby().textContent()));
  assert.ok(await start.isDisabled());
  baker.said.set(post.key, { state: 'baking' });
  await until('being made', async () => /De server maakt het land rond je start\. /.test(await lobby().textContent()));
  await shot('making');
  await land('land', { lat0, lon0 }, true);
  baker.next = { status: 503, state: 'refused' }; // the land beside it, on the way
  baker.said.set(post.key, done);
  await until('there', () => start.isEnabled());
  assert.match(await lobby().textContent(), /Eigen startplek5\d,\d{3}° N/, 'no town here to name it by');
  await shot('ready');
  await start.click();
  await until('the ride', () => peek(a.page, 'app => app.session?.explorer && app.session.ride.d > 150'));
  const r = await peek(a.page, `app => { const { explorer: x, plan, route } = app.session, i = 15; return { title: app.session.title(), route: plan.route, land: x.graph.land, lat: route.lat[i], lon: route.lon[i] }; }`);
  assert.deepEqual([r.title, r.route, r.land], ['Op verkenning: Eigen startplek', 'place', 'FR']);
  const off = Math.hypot((r.lat - from.lat) * M, (r.lon - from.lon) * M * Math.cos((from.lat * Math.PI) / 180));
  assert.ok(off < 270, `it starts ${off} m from the place`); // the roads lie 500 m apart
  await until('its world', () => a.page.evaluate(() => document.querySelector('.world3d')?.hidden === false), 60000);
  await until('the land beside it is asked for', async () => baker.posts.length > 1);
  assert.deepEqual([baker.posts[1].origin, baker.posts[1].far], [[lat0, lon0], false], 'in the same frame, without mountains as this one');
  await shot('ride');
  await peek(a.page, 'app => app.finish({ drop: true })');
  console.log('ok  a place of one’s own: its land made once chosen, and the ride begins there in 3D, with more land asked for on the way');

  // No road there; and a server that is busy, asked again.
  await land('land', { lat0, lon0 }, false);
  await a.page.reload();
  await demo(a.page);
  await open();
  await until('no road', async () => /Hier is geen weg/.test(await lobby().textContent()));
  assert.ok(await start.isDisabled());
  await land('land', { lat0, lon0 }, true);
  baker.said.set(post.key, { status: 503, state: 'refused' });
  await a.page.reload();
  await demo(a.page);
  await open();
  await until('refused', async () => /hij heeft het druk/.test(await lobby().textContent()));
  await shot('refused');
  baker.said.set(post.key, done);
  await lobby().getByRole('button', { name: 'Probeer opnieuw' }).click();
  await until('there after all', () => start.isEnabled());
  assert.deepEqual(a.errors, []);
  await a.ctx.close();
  console.log('ok  it says that there is no road, or that the server is busy, and asks again');

  // ---------- a server that makes none ----------
  a = await rider(b, 'Rand', { ftp: 260 }, { set: solo({ from }) });
  await demo(a.page);
  await open();
  assert.match(await lobby().textContent(), /Nijmegen en de Zevenheuvelen/, 'the place cannot be: where a route begins');
  await change();
  await tap(-90, 90);
  assert.match(await pick().locator('.start-one').textContent(), /^Nijmegen/, 'a tap beside the dots takes nothing');
  assert.deepEqual(a.errors, []);
  console.log('ok  where the server makes no land one starts where a route begins');
} catch (e) {
  await shot('failed').catch(() => {});
  console.error(a?.errors);
  throw e;
} finally {
  await b.close();
  stop();
  host.close();
  rmSync(dir, { recursive: true, force: true });
}
