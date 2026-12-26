// The bars of the worlds the server bakes for routes of one's own
// (docs/world3d.md, "Worlds from the server"), with the server's bakes
// played in the browser (bakery in lib.mjs): no S3, no bake, each state when
// the check says. In the lobby, under the route: queued, the part it is at,
// done with its numbers, refused (429 and 503) and failed, each in its
// words; a GPX without heights chosen only once it has the height map's,
// and shown with them. In the ride, on the drawn road while no piece is
// baked: a slim bar of the part, gone when it is done, over none of the race
// box, the riders' tiles or the buttons, alone, in a group of four in the
// call with the host's many tools, and on a phone on its side. Under a
// minute: node test/ui/worlds.mjs [folder for screenshots]
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { build, pack, parseGpx, unpack, withMapHeights } from '../../web/js/engine/route.js';
import { bakery, demo, gpxFile as gpx, launch, pieces as index, rider, serve, sleep } from './lib.mjs';

const out = process.argv[2];
if (out) mkdirSync(out, { recursive: true });
const shot = async (page, name) => { if (out) await page.screenshot({ path: `${out}/${name}.png` }); };
// BAKE=off: nothing reaches the server's own bakes; the browsers' bakery answers.
const stop = await serve({ BAKE: 'off' });
const b = await launch();
const all = [];
const until = async (what, fn, ms = 15000) => { for (const t0 = Date.now(); Date.now() - t0 < ms; await sleep(150)) if (await fn().catch(() => false)) return; throw new Error('never: ' + what); };
const w = bakery();
// What the bar lies over, of the race box, the riders' tiles and the
// buttons (the picture itself is one: not that); null where it does not show.
const under = page => page.evaluate(() => {
  const bar = document.querySelector('.bake-bar');
  if (!bar?.checkVisibility({ visibilityProperty: true })) return null;
  const a = bar.getBoundingClientRect();
  return [...document.querySelectorAll('.race, .faces .tile, button, [role=button]:not(.scene)')].filter(e => {
    const r = e.getBoundingClientRect();
    return e.checkVisibility({ visibilityProperty: true }) && Math.min(a.right, r.right) > Math.max(a.left, r.left) && Math.min(a.bottom, r.bottom) > Math.max(a.top, r.top);
  }).map(e => (e.getAttribute('aria-label') || e.className).slice(0, 40));
});
// The bar shown, over none of them, once the ride has placed it at this size
// (it does so four times a second).
const clear = async (page, what) => {
  let last = null;
  try { await until(what, async () => (last = await under(page))?.length === 0, 3000); } catch { assert.fail(`${what}: over ${JSON.stringify(last)}`); }
};
// The words under a route: .bake-at has no box of its own.
const text = at => at.evaluate(e => [...e.children].map(c => c.innerText).join(' ').replace(/\s+/g, ' ').trim());
const bar = page => page.evaluate(() => document.querySelector('.bake-bar')?.textContent ?? null);
try {
  const a = await rider(b, 'Ina', { ftp: 250 }, { before: w.serve, set: { solo: { plan: { mode: 'ride', route: 'groesbeek', even: true, together: false, bots: 3 }, road: null, v: 2 } } });
  all.push(a);
  const { page } = a;
  await demo(page);
  await page.getByRole('button', { name: /Alleen rijden/ }).click();
  const box = page.locator('dialog[open] .bake-at');
  const load = async (name, text) => {
    await page.getByRole('button', { name: /Wijzig/ }).first().click();
    const own = page.getByRole('radio', { name: 'Eigen' });
    if ((await own.getAttribute('aria-checked')) !== 'true') await own.click();
    await page.locator('dialog[open] input[type=file]').setInputFiles({ name: name + '.gpx', mimeType: 'application/gpx+xml', buffer: Buffer.from(text) });
  };

  // A GPX without heights: while the height map's come, said so, and not
  // chosen yet; then chosen with them, its climbing and its profile shown,
  // and sent to be baked with them.
  const flat = gpx('Heuvelrondje', 51.8, false);
  const kept = unpack(pack(build('Heuvelrondje', parseGpx(flat).points)));
  const climbed = withMapHeights(kept, w.heights(kept.lat));
  let release;
  w.hold = new Promise(r => { release = r; });
  w.next = { state: 'queued', queue: 2 };
  await load('heuvelrondje', flat);
  await until('the heights asked for', async () => (await page.locator('#note').innerText()) === 'Hoogteprofiel ophalen…');
  assert.equal(await page.getByRole('dialog', { name: 'Kies een route' }).count(), 1, 'not chosen while its heights come');
  assert.deepEqual(w.posts.map(p => p.flat), [true], 'posted without heights');
  release();
  w.hold = null;
  await until('the heights there', async () => (await page.locator('#note').innerText()) === `Hoogteprofiel klaar: ${climbed.gain} hoogtemeters.`);
  const pick = page.locator('dialog[open] .pick', { hasText: 'Heuvelrondje' });
  assert.match(await pick.innerText(), new RegExp(`, ${unpack(pack(climbed)).gain} hoogtemeters`));
  assert.equal(await pick.locator('svg.hills').count(), 1, 'its profile');
  assert.ok(climbed.gain > 30, `a hill: ${climbed.gain} m`);
  await until('sent with them to be baked', async () => w.posts.length === 2);
  assert.equal(w.posts[1].flat, false);
  const key = w.posts[0].key;
  console.log(`ok  a GPX without heights: "Hoogteprofiel ophalen…" while they come, chosen only with them, ${climbed.gain} m and its profile; baked with them`);

  // Under the route: queued and as which; the part it is at and how much is
  // baked; done, and its numbers small under it.
  const says = async (what, ms) => until(what, async () => (await text(box)) === what, ms);
  await says('Bezig met de route bouwen: wacht als 2e in de rij');
  assert.equal(await box.locator('.bake').getAttribute('aria-valuenow'), '0');
  await shot(page, 'lobby-queued');
  w.said.set(key, { state: 'baking', piece: 1, pieces: 3, index: index(3) });
  await says('Bezig met de route bouwen: deel 1/3');
  w.said.set(key, { state: 'baking', piece: 2, pieces: 3, index: index(3, 1) });
  await says('Bezig met de route bouwen: deel 2/3');
  assert.equal(await box.locator('.bake').getAttribute('aria-valuenow'), '33', 'one of three baked');
  await shot(page, 'lobby-baking');
  w.said.set(key, { state: 'done', pieces: 3, index: index(3, 3), stats: { secs: 21, cpu: 11, mb: 72, peakMB: 195, worldKB: 726 } });
  await says('Route klaar Gemaakt in 0:21 min: 72,0 MB opgehaald, 11,0 s gerekend, geheugen ten hoogste 195 MB; 3 delen, 726 kB.');
  await shot(page, 'lobby-done');
  console.log('ok  under the route: waiting as 2nd in line, part 1/3, part 2/3 a third baked, done with its numbers');

  // Refused, too many from here (429) or too many at once (503): said
  // which, and not asked again before Retry-After. Failed: said so.
  w.next = { status: 429, state: 'refused', error: 'too many worlds of late' };
  await load('b', gpx('Rondje B', 51.9));
  await says('De route bouwen kan nu niet: van hier zijn net al routes gebouwd. Later probeert hij het opnieuw.');
  await shot(page, 'lobby-refused');
  w.next = { status: 503, state: 'refused', error: 'too many worlds are being made: later' };
  await load('c', gpx('Rondje C', 52.0));
  await says('De route bouwen kan nu niet: de server bouwt al veel routes. Zo probeert hij het opnieuw.');
  w.next = { state: 'queued', queue: 1 };
  await load('d', gpx('Rondje D', 52.1));
  await says('Bezig met de route bouwen: wacht als 1e in de rij');
  w.said.set(w.posts.at(-1).key, { state: 'failed', error: 'the bake stopped' });
  await says('De route bouwen lukte niet: je rijdt over de getekende weg.');
  const refused = w.posts.slice(-3, -1).map(p => p.key);
  assert.deepEqual(w.asked.filter(k => refused.includes(k)), [], 'a refused one not asked before Retry-After');
  console.log('ok  refused from here (429), refused for too many (503), not asked again meanwhile; failed: each its line');

  // The ride while the server bakes, on the drawn road: the slim bar of the
  // part, over nothing to read or tap, here, on a small phone and on its
  // side; the 3D build's bar not there. Done, it goes.
  w.next = { state: 'baking', piece: 1, pieces: 4, index: index(4) };
  await load('e', gpx('Rondje E', 52.2));
  await says('Bezig met de route bouwen: deel 1/4');
  await page.getByRole('button', { name: 'Finish: meer' }).click();
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.locator('.race strong').waitFor({ timeout: 10000 });
  await until('the bar', async () => (await bar(page)) === 'Bezig met de route bouwen: deel 1/4');
  const ride = w.posts.at(-1).key;
  assert.ok(await page.evaluate(() => document.querySelector('canvas.world3d')?.hidden === true && !document.querySelector('.loading')), 'the drawn road, no 3D build');
  w.said.set(ride, { state: 'baking', piece: 2, pieces: 4, index: index(4) });
  await until('part 2', async () => (await bar(page)) === 'Bezig met de route bouwen: deel 2/4');
  for (const [size, width, height] of [['phone', 390, 844], ['small', 320, 568], ['sideways', 740, 360]]) {
    await page.setViewportSize({ width, height });
    await clear(page, `alone, ${size}: the bar over nothing`);
    await shot(page, `ride-alone-${size}`);
  }
  w.said.set(ride, { state: 'done', pieces: 4, index: index(4), stats: { secs: 30, cpu: 14, mb: 80, peakMB: 200, worldKB: 900 } });
  await until('the bar gone', async () => (await bar(page)) === null);
  console.log('ok  alone in the ride: the bar of the part on the drawn road, over no race box, tile or button on a phone, a small one and on its side; gone when done');
  await a.ctx.close();

  // A group of four in the call, the host with all her tools and the meter:
  // everyone has the bar, over none of it, upright and on its side.
  const host = await rider(b, 'Wilhelmina', { ftp: 260, color: 0 }, { before: w.serve, set: { resources: true } });
  all.push(host);
  const hp = host.page;
  await demo(hp);
  await hp.getByRole('button', { name: /Samen rijden/ }).click();
  const code = (await hp.textContent('.code')).trim();
  w.next = { state: 'baking', piece: 1, pieces: 5, index: index(5) };
  await hp.getByRole('button', { name: /Wijzig/ }).first().click();
  await hp.getByRole('radio', { name: 'Eigen' }).click();
  await hp.locator('dialog[open] input[type=file]').setInputFiles({ name: 'f.gpx', mimeType: 'application/gpx+xml', buffer: Buffer.from(gpx('Rondje F', 52.3)) });
  await until('the host’s bar', async () => (await text(hp.locator('.bake-at'))) === 'Bezig met de route bouwen: deel 1/5');
  const group = w.posts.at(-1).key;
  const riders = [];
  for (const [n, color] of [['Christiaan', 2], ['Bo', 3], ['Marieke', 4]]) {
    const r = await rider(b, n, { ftp: 220, color }, { path: code, before: w.serve });
    await demo(r.page);
    riders.push(r);
  }
  all.push(...riders);
  for (const r of riders) await until(`${r.name}’s bar in the lobby`, async () => (await text(r.page.locator('.bake-at'))) === 'Bezig met de route bouwen: deel 1/5');
  for (const r of [host, ...riders]) await r.page.getByRole('button', { name: /^Bel mee/ }).first().click();
  await hp.getByRole('button', { name: 'Vergelijk de veiligheidscode' }).waitFor({ timeout: 20000 });
  await hp.getByRole('button', { name: 'Finish: meer' }).click();
  await hp.getByRole('button', { name: /Start de rit/ }).click();
  await hp.locator('.race strong').waitFor({ timeout: 60000 }); // once all four have the road
  await hp.locator('.callbtns').getByRole('button', { name: 'Vergelijk de veiligheidscode' }).waitFor({ timeout: 20000 });
  for (const name of ['Doelen', 'Instellingen', 'Zen', 'Coachscherm', 'Berichten', 'Stop']) assert.equal(await hp.locator('.tools').getByRole('button', { name, exact: true }).count(), 1, `${name}, top right`);
  assert.equal(await hp.locator('.meter').count(), 1, 'the meter');
  for (const r of [host, ...riders]) await until(`${r.name}’s bar`, async () => (await bar(r.page)) === 'Bezig met de route bouwen: deel 1/5');
  for (const [size, width, height] of [['phone', 390, 844], ['sideways', 740, 360]]) {
    for (const r of [host, riders[0]]) {
      await r.page.setViewportSize({ width, height });
      await clear(r.page, `${r.name} in the group, ${size}: the bar over nothing`);
      await shot(r.page, `ride-group-${r.name}-${size}`);
    }
  }
  w.said.set(group, { state: 'done', pieces: 5, index: index(5), stats: { secs: 40, cpu: 20, mb: 90, peakMB: 210, worldKB: 1100 } });
  for (const r of [host, ...riders]) await until(`${r.name}’s bar gone`, async () => (await bar(r.page)) === null);
  console.log('ok  a group of four in the call, the host with five tools, the meter and the race: everyone’s bar over nothing, upright and on its side; gone when done');
  assert.deepEqual(all.flatMap(r => r.errors), []);
  assert.deepEqual(all.flatMap(r => r.outside), [], 'nothing from elsewhere');
} catch (e) {
  console.error('FAILED', e.message, all.flatMap(r => r.errors));
  process.exitCode = 1;
} finally {
  await b.close();
  stop();
}
