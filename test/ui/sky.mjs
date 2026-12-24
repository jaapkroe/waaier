// The route choice by country, the sky of a ride (season, time of day,
// weather) for the whole group, and the picture: 2D, 3D or street view,
// with a Mapillary token of one's own where the server has none.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { KINDS, partOf } from '../../web/js/engine/lands.js';
import { lapsOf } from '../../web/js/engine/race.js';
import { MATERIALS, SHEETS, materialPicture, sheetPicture } from '../../web/js/engine/scenery.js';
import { skyPicture } from '../../web/js/engine/sky.js';
import { KIT } from '../../web/js/view/rider3d.js';
import { SURFACES } from '../../web/js/view/signs3d.js';
import { FRONTS } from '../../web/js/engine/things.js';
import { layersOf, model } from '../../web/js/view/trees3d.js';
import { demo, launch, pastRides, peek, rider, serve, settings, skip, sleep, world } from './lib.mjs';

const ROADS = JSON.parse(readFileSync(new URL('../../web/routes.json', import.meta.url), 'utf8'));
const stop = await serve();
const b = await launch();
const until = async (what, fn, ms = 20000) => { for (const t0 = Date.now(); Date.now() - t0 < ms; await sleep(150)) if (await fn().catch(() => false)) return; throw new Error('never: ' + what); };
const all = [];
// A season other than the one at first.
const other = page => page.evaluate(async () => { const { SEASONS, DEFAULTS } = await import('/js/engine/sky.js'); return SEASONS.find(x => x !== DEFAULTS.season); });
const NAMES = { spring: 'Lente', summer: 'Zomer', autumn: 'Herfst', winter: 'Winter' };
try {
  // Alone: the routes by part of the world and country, the chosen one marked.
  const a = await rider(b, 'Jaap', { ftp: 250 }, { set: { solo: { plan: { mode: 'ride', route: 'veluwezoom', even: false, bots: 0 }, road: null, v: 2 } } });
  all.push(a);
  const { page } = a;
  await page.waitForFunction(async () => (await import('/js/main.js')).app.roads.length > 0);
  await page.getByRole('button', { name: /Alleen rijden/ }).click();
  const solo = page.getByRole('dialog', { name: 'Alleen rijden' });
  await solo.getByRole('button', { name: /^Posbank/ }).click();
  const routes = page.getByRole('dialog', { name: 'Kies een route' });
  assert.equal(await routes.getByRole('radio', { name: 'Europa' }).getAttribute('aria-checked'), 'true', 'where the chosen one lies');
  // The chosen one's country is open, the others each a line of its routes, open on a tap.
  const land = n => routes.getByRole('button', { name: new RegExp(`^${n} `) });
  assert.equal(await land('Nederland').getAttribute('aria-expanded'), 'true', 'the country of the chosen one open');
  assert.equal(await land('Frankrijk').getAttribute('aria-expanded'), 'false');
  const of = part => ROADS.filter(r => partOf(r.land) === part), countries = new Set(of('europe').map(r => r.land)).size;
  const french = ROADS.filter(r => r.land === 'FR').sort((x, y) => x.total - y.total).map(r => r.name);
  assert.ok((await land('Frankrijk').textContent()).endsWith(`${french.length} routes: ${french.join(', ')}`), 'the shortest first');
  assert.equal(await routes.locator('.land-head').count(), countries, 'each country with a route');
  // By keyboard: the focus stays on the one opened.
  await land('Frankrijk').focus();
  await page.keyboard.press('Enter');
  await routes.getByRole('button', { name: /^Mont Ventoux/ }).waitFor();
  const onto = () => page.evaluate(() => document.activeElement.textContent);
  assert.match(await onto(), /^Frankrijk/, 'the focus stays on the country opened');
  const chosen = routes.locator('[aria-current=true]');
  assert.equal(await chosen.count(), 1);
  assert.match(await chosen.textContent(), /^Posbank.*Gekozen\./);
  assert.ok(await chosen.isVisible());
  // One's own: a GPX file, and the open road.
  await routes.getByRole('radio', { name: 'Eigen' }).click();
  await routes.getByRole('button', { name: 'Open een GPX-bestand' }).waitFor();
  await routes.getByRole('button', { name: /^Open weg/ }).waitFor();
  await routes.getByRole('radio', { name: 'Europa' }).click();
  // The kinds of route there are in a part of the world: one picked, only
  // its routes, of every country; a part without that kind shows all, and
  // back in the first it is picked still.
  {
    const kinds = part => KINDS.filter(k => of(part).some(r => r.kind === k)), row = routes.getByRole('radiogroup', { name: 'Soort' }).getByRole('radio');
    const [far, kind] = ['africa', 'asia', 'oceania'].flatMap(p => kinds('europe').filter(k => !kinds(p).includes(k)).map(k => [p, k]))[0];
    const shown = async () => (await routes.locator('.list-row .pick b').allInnerTexts()).sort(), names = list => list.map(r => r.name).sort();
    assert.equal(await row.count(), 1 + kinds('europe').length, 'all, and each kind there is');
    await row.nth(1 + kinds('europe').indexOf(kind)).click();
    assert.deepEqual(await shown(), names(of('europe').filter(r => r.kind === kind)), `only ${kind}`);
    await routes.getByRole('radio', { name: { africa: 'Afrika', asia: 'Azië', oceania: 'Oceanië' }[far] }).click();
    assert.equal(await row.first().getAttribute('aria-checked'), 'true', `no ${kind} in ${far}: all`);
    await routes.getByRole('radio', { name: 'Europa' }).click();
    assert.equal(await row.nth(1 + kinds('europe').indexOf(kind)).getAttribute('aria-checked'), 'true');
    await row.first().press('Enter');
    assert.equal(await routes.locator('.land-head').count(), countries, 'all of them again');
    assert.equal(await onto(), 'Alle', 'and on the kind picked');
  }
  // Each route's road from above, small beside it; a tap shows it on the
  // map as after a ride, zoomed the same way, its start and which way it
  // goes. This server has no tiles: the road alone.
  assert.equal(await routes.locator('.list-row .sketch').count(), await routes.locator('.list-row .pick').count(), 'each its drawing');
  await routes.getByRole('button', { name: 'Kaart van Mont Ventoux' }).click();
  const ventoux = page.getByRole('dialog', { name: 'Mont Ventoux' });
  const road = ventoux.locator('.map > svg polyline:not(.rim)');
  await road.waitFor();
  assert.equal(await ventoux.locator('.map.tiled, .credit').count(), 0);
  assert.equal(await ventoux.locator('.map .start').count(), 1);
  assert.ok(await ventoux.locator('.map .way').count() >= 2, 'arrows that point the way');
  const across = () => road.evaluate(l => { const xs = l.getAttribute('points').split(' ').map(p => Number(p.split(',')[0])); return Math.max(...xs) - Math.min(...xs); });
  const before = await across();
  await ventoux.getByRole('button', { name: 'Dichterbij' }).click();
  await until('closer', async () => Math.abs((await across()) / before - 2) < 0.05);
  await page.keyboard.press('Escape');
  await ventoux.waitFor({ state: 'detached' });
  assert.ok(await routes.isVisible(), 'back at the routes');
  // The list is light: its road comes when the route is chosen. Until then
  // a short wait, and no start.
  let release;
  const held = new Promise(r => { release = r; });
  await page.route('**/roads/groesbeek.json', async r => { await held; await r.continue(); });
  await routes.getByRole('button', { name: /^Nijmegen en de Zevenheuvelen/ }).click();
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('waaier.solo')).plan.route), 'groesbeek');
  await solo.locator('p.wait', { hasText: 'Even laden…' }).waitFor();
  assert.match(await solo.getByRole('button', { name: /^Nijmegen en de Zevenheuvelen/ }).textContent(), /Even laden…/);
  release();
  await solo.getByRole('button', { name: /^Nijmegen en de Zevenheuvelen.*km/ }).waitFor();
  assert.equal(await solo.locator('p.wait').count(), 0);
  await page.unroute('**/roads/groesbeek.json');
  // A road that does not come is said so, with no start; chosen again after
  // another route, it is asked again.
  let down = true;
  await page.route('**/roads/fleche.json', r => (down ? r.abort() : r.continue()));
  await solo.getByRole('button', { name: /^Nijmegen en de Zevenheuvelen/ }).click();
  await land('België').click();
  await routes.getByRole('button', { name: /^Flèche Wallonne/ }).click();
  await solo.locator('p.wait', { hasText: 'Laden lukt nu niet' }).waitFor();
  assert.equal(await solo.getByRole('button', { name: /Trainer verbinden/ }).count(), 0, 'no start');
  down = false;
  await solo.getByRole('button', { name: /^Flèche Wallonne/ }).click();
  await land('Nederland').click();
  await routes.getByRole('button', { name: /^Nijmegen en de Zevenheuvelen/ }).click();
  await solo.getByRole('button', { name: /^Nijmegen en de Zevenheuvelen.*km/ }).waitFor();
  await solo.getByRole('button', { name: /^Nijmegen en de Zevenheuvelen/ }).click();
  await land('België').click();
  await routes.getByRole('button', { name: /^Flèche Wallonne/ }).click();
  await solo.getByRole('button', { name: /^Flèche Wallonne.*km/ }).waitFor();
  assert.equal(await solo.locator('p.wait').count(), 0);
  await page.unroute('**/roads/fleche.json');
  await solo.getByRole('button', { name: /^Flèche Wallonne/ }).click();
  await land('Nederland').click();
  await routes.getByRole('button', { name: /^Nijmegen en de Zevenheuvelen/ }).click();
  await solo.getByRole('button', { name: /^Nijmegen en de Zevenheuvelen.*km/ }).waitFor();
  console.log('ok  the routes by part of the world, country and kind, the chosen one marked and in sight; one’s own apart; each on the map; '
    + 'a road comes when chosen, and is asked again after it did not');

  // The sky: summer, by day, clear at first; another season, the evening,
  // fog; what is as at first is not kept.
  const season = await other(page);
  await solo.getByRole('button', { name: /Seizoen, tijd, weer en wind/ }).click();
  const sky = page.getByRole('dialog', { name: 'Seizoen, tijd, weer en wind' });
  assert.equal(await sky.getByRole('radio', { name: 'Zomer' }).getAttribute('aria-checked'), 'true', 'summer');
  assert.equal(await sky.getByRole('radio', { name: 'Overdag' }).getAttribute('aria-checked'), 'true', 'by day');
  assert.equal(await sky.getByRole('radio', { name: 'Helder' }).getAttribute('aria-checked'), 'true', 'clear');
  await sky.getByRole('radio', { name: NAMES[season] }).click();
  await sky.getByRole('radio', { name: 'Avond' }).click();
  await sky.getByRole('radio', { name: 'Mist' }).click();
  const kept = () => page.evaluate(() => JSON.parse(localStorage.getItem('waaier.solo')).plan.sky);
  assert.deepEqual(await kept(), { season, time: 'evening', weather: 'fog' });
  await sky.getByRole('radio', { name: 'Overdag' }).click();
  assert.deepEqual(await kept(), { season, weather: 'fog' });
  // Weather that changes: its course beside the sky, with the weather nearest to it, for an app of before.
  await sky.getByRole('radio', { name: 'Wisselend' }).click();
  assert.equal(await sky.getByRole('radio', { name: 'Wisselend' }).getAttribute('aria-checked'), 'true', 'changing');
  await sky.getByText(/een bui en weer droog/).waitFor();
  assert.deepEqual(await kept(), { season, weather: 'clouds' });
  const changing = () => page.evaluate(() => JSON.parse(localStorage.getItem('waaier.solo')).plan.changing);
  assert.ok(await changing() > 0);
  await sky.getByRole('radio', { name: 'Mist' }).click();
  assert.deepEqual([await kept(), await changing()], [{ season, weather: 'fog' }, undefined], 'fog, that stays');
  // A wind: none at first; then its force, and from another side each ride until one is chosen.
  const wind = () => page.evaluate(() => JSON.parse(localStorage.getItem('waaier.solo')).plan.wind);
  assert.equal(await sky.getByRole('radio', { name: 'Geen' }).getAttribute('aria-checked'), 'true', 'no wind');
  assert.equal(await sky.getByRole('radio', { name: 'Elke rit anders' }).count(), 0, 'nor a side it comes from');
  await sky.getByRole('radio', { name: '5', exact: true }).click();
  await sky.getByText(/Een rit met wind geeft geen records/).waitFor();
  assert.equal(await sky.getByRole('radio', { name: 'Elke rit anders' }).getAttribute('aria-checked'), 'true', 'from any side');
  const { from, ...any } = await wind();
  assert.ok(from % 45 === 0 && from < 360);
  assert.deepEqual(any, { bft: 5, any: true });
  await sky.getByRole('radio', { name: 'Zuidwest' }).click();
  await sky.getByRole('radio', { name: '6', exact: true }).click();
  assert.deepEqual(await wind(), { bft: 6, from: 225 }, 'another force, the same side');
  // The picture is not in it: each rider's own, in the settings, 3D by default.
  assert.equal(await sky.getByRole('radio', { name: '3D' }).count(), 0);
  await page.keyboard.press('Escape');
  assert.match(await solo.getByRole('button', { name: /Seizoen, tijd, weer en wind/ }).textContent(), new RegExp(`^${NAMES[season]}, overdag, mist, windkracht 6 uit het zuidwesten`));
  await page.keyboard.press('Escape');
  const mine = await settings(page, 'Beeld');
  assert.equal(await mine.getByRole('radio', { name: '3D' }).getAttribute('aria-checked'), 'true');
  await mine.getByRole('radio', { name: '2D' }).click();
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('waaier.view'))), '2d');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /Alleen rijden/ }).click();
  await demo(page);
  await solo.getByRole('button', { name: 'Start', exact: true }).click();
  await until('the sky of the ride', () => page.evaluate(s => { const k = document.querySelector('canvas.world')?.sky; return k?.season === s && k.time === 'day' && k.weather === 'fog'; }, season));
  assert.equal(await page.locator('canvas.world3d').count(), 0, '2D');
  assert.deepEqual(a.outside, []);
  console.log('ok  the season, the time of day and the weather chosen with the route, summer by day and clear at first and not kept; the ride in them');

  // Street view: the server has no Mapillary token, so the rider's own, with
  // the steps to get one. Photos where there are some, the 3D world beyond.
  // What the 3D world is built with is kept, for the lines across the road.
  const keep = () => { const post = Worker.prototype.postMessage; window.builds = []; window.built = 0; window.uses = {}; Worker.prototype.postMessage = function (m, ...more) {
    if (m?.url) { window.builds.push(m); this.addEventListener('message', e => {
      for (const [k, v] of Object.entries(e.data.uses || {})) window.uses[k] = [...new Set([...(window.uses[k] || []), ...v])];
      if (!e.data.progress) window.built++; }); }
    return post.call(this, m, ...more); }; };
  const c = await rider(b, 'Foto', { ftp: 250 }, { before: ctx => ctx.addInitScript(keep),
    set: { view: 'street', detail3d: 0, scale3d: 0.25, solo: { plan: { mode: 'ride', route: 'boxmeer', even: false, bots: 0 }, road: null, v: 2 } } });
  all.push(c);
  const pictures = [];
  c.page.on('response', r => { const p = new URL(r.url()).pathname; if (/^\/(skies|textures|plants)\//.test(p)) pictures.push(`${p} ${r.status()}`); });
  const asked = [];
  const photo = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgYPgPAAEDAQAIicLsAAAAAElFTkSuQmCC', 'base64');
  const points = await c.page.evaluate(async () => {
    const { unpack, at } = await import('/js/engine/route.js');
    const r = unpack(await (await fetch('/roads/boxmeer.json')).json());
    return Array.from({ length: 30 }, (_, i) => { const p = at(r, i * 12); return { lat: p.lat, lon: p.lon, dir: p.dir }; });
  });
  await c.ctx.route(/graph\.mapillary\.com/, route => {
    asked.push(route.request().url());
    route.fulfill({ contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ data: points.map((p, i) => ({
      id: String(1000 + i), geometry: { type: 'Point', coordinates: [p.lon, p.lat] }, compass_angle: p.dir, is_pano: false, sequence: 'a',
      thumb_1024_url: `https://photos.test/${i}.png`, creator: { username: 'tester' } })) }) });
  });
  await c.ctx.route(/photos\.test/, route => route.fulfill({ contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': '*' }, body: photo }));
  await c.ctx.route(/api\.panoramax\.xyz/, route => route.fulfill({ contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: '{"features": []}' }));
  const own = await settings(c.page, 'Beeld');
  assert.equal(await own.getByRole('radio', { name: 'Straatbeeld' }).getAttribute('aria-checked'), 'true');
  await own.getByText(/Deze server heeft geen Mapillary-token/).waitFor();
  await own.getByText(/mapillary\.com\/dashboard\/developers/).waitFor();
  const token = own.getByRole('textbox', { name: 'Je Mapillary-token' });
  await token.fill('geen token');
  await own.getByRole('button', { name: 'Bewaar' }).click();
  assert.equal(await c.page.evaluate(() => localStorage.getItem('waaier.mapillary')), null, 'not one');
  await token.fill('MLY|1234567890|0123456789abcdef0123456789abcdef');
  await own.getByRole('button', { name: 'Bewaar' }).click();
  await own.getByText(/Je eigen Mapillary-token staat erin/).waitFor();
  await c.page.keyboard.press('Escape');
  // Who sees what, in the help, says so too.
  await c.page.getByRole('button', { name: 'Hulp en uitleg' }).click();
  await c.page.getByRole('button', { name: /^Wie ziet wat/ }).click();
  await c.page.getByText(/Met een eigen Mapillary-token weet Mapillary ook dat jij het bent\. Dat staat nu aan\.$/).waitFor();
  await c.page.keyboard.press('Escape'); await c.page.keyboard.press('Escape');
  await demo(c.page);
  await c.page.getByRole('button', { name: /Alleen rijden/ }).click();
  await c.page.getByRole('button', { name: 'Start', exact: true }).click();
  await until('a photo', () => c.page.evaluate(() => document.querySelector('.ride').classList.contains('photos')), 30000);
  assert.ok(asked.length > 0 && asked.every(u => new URL(u).searchParams.get('access_token') === 'MLY|1234567890|0123456789abcdef0123456789abcdef'), 'with my token');
  assert.equal(await c.page.locator('.by').textContent(), 'tester / Mapillary, CC BY-SA');
  // Beyond the photos: the 3D world, once it is built.
  await peek(c.page, app => { clearInterval(app.session.timer); Object.assign(app.session.ride, { d: 1500, v: 0 }); });
  await until('no photo', () => c.page.evaluate(() => !document.querySelector('.ride').classList.contains('photos')), 10000);
  if (!world('boxmeer')) skip('boxmeer', 'the 3D world beyond the photos');
  else await until('the 3D world', () => c.page.evaluate(() => { const w = document.querySelector('canvas.world3d'); return !!w && !w.hidden && getComputedStyle(w).visibility === 'visible'; }), 60000);
  if (world('boxmeer')) {
    assert.deepEqual(await c.page.evaluate(() => window.builds.at(-1).lines.map(l => l.kind + (l.end ? ' end' : ''))), ['line end', 'sprint'], 'the lines across its road');
    // It asks for the picture of its sky, of the ride's time of day and weather: there where make skies made them.
    const sky = await c.page.evaluate(() => window.builds.at(-1).sky), there = existsSync(join('web', skyPicture(sky)));
    await until('the picture of its sky', async () => pictures.includes(`/${skyPicture(sky)} ${there ? 200 : 404}`));
    // And those of its materials, of all that this world has, once each stretch the ride holds is built: there where make
    // textures made them. They are asked for once they are painted (pictures.js), which without a GPU takes a while (the
    // less at the low detail, in few pixels).
    let still = 0;
    await until('all its stretches', async () => (still = await c.page.evaluate(() => window.built === window.builds.length) ? still + 1 : 0) > 20, 300000);
    const uses = await c.page.evaluate(() => window.uses), leaves = new Set(), ask = list => list.map(p => `/${p} ${existsSync(join('web', p)) ? 200 : 404}`);
    const has = m => uses.mats.includes(m.at || MATERIALS.indexOf(m) + 1), all = [...MATERIALS, ...FRONTS];
    assert.ok(all.some(has) && !all.every(has), `some it has, some not: ${uses.mats}`);
    await until('the pictures of its materials', async () => ask(MATERIALS.filter(has).map(materialPicture)).every(a => pictures.includes(a)), 120000);
    // And those of its trees and plants: there where make plants made them.
    for (const kind of uses.trees) for (const level of [0, 1]) layersOf(model(kind, level, 0, uses.bare.includes(kind)), leaves);
    await until('the pictures of its trees and plants', async () => ask([...leaves].map(i => sheetPicture(SHEETS[i]))).every(a => pictures.includes(a)), 60000);
    // And of what its riders, signs and houses are made of: there where make textures made them.
    await until('the pictures of its riders, signs and houses', async () => ask([...KIT, ...SURFACES, ...FRONTS.filter(has)].map(materialPicture)).every(a => pictures.includes(a)));
    // None of what it has not (a sign's wood or iron may be a roof's too).
    const others = [...all.filter(m => !has(m) && !SURFACES.some(s => s.name === m.name)).map(materialPicture), ...SHEETS.filter((_, i) => !leaves.has(i)).map(sheetPicture)];
    assert.deepEqual(others.filter(p => pictures.some(a => a.startsWith(`/${p} `))), [], 'nor any it has not');
    // Under another sky, the picture of that: the weather may change on the way.
    const next = { ...sky, time: 'evening', weather: 'rain' };
    assert.notEqual(skyPicture(next), skyPicture(sky));
    await c.page.evaluate(async sky => { const { World3D } = await import('/js/view/world3d.js'), { draw } = World3D.prototype; World3D.prototype.draw = function (s) { this.setSky(sky); return draw.call(this, s); }; }, next);
    await until('the picture of the next sky', async () => pictures.some(a => a.startsWith(`/${skyPicture(next)} `)));
  }
  console.log('ok  street view with a Mapillary token of one’s own, where the server has none; photos where there are some, the 3D world beyond, with its lines across the road and the pictures of its sky, materials, trees, plants, riders, signs and houses');
  // The 3D world's shaders grade as sky.js's graded() does (shaders/scene.js's GRADED), with each grade: the world's
  // colours (graded, a row below) and the sky's (lifted, a row above), within a step of 255 or two.
  const apart = await c.page.evaluate(async () => {
    const [{ GRADED }, { CONTRAST, GRADE, graded, soft }] = await Promise.all([import('/js/view/shaders/scene.js'), import('/js/engine/sky.js')]);
    const cs = [[0, 0, 0], [1, 1, 1], [0.5, 0.3, 0.2], [0.1, 0.5, 0.75], [0.05, 0.1, 0.01], [0.9, 0.85, 0.7], [0.3, 0.3, 0.32], [1, 0.95, 0.2]];
    const gl = new OffscreenCanvas(cs.length, 2).getContext('webgl2'), p = gl.createProgram();
    for (const [kind, src] of [[gl.VERTEX_SHADER, 'void main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0, 0.0, 1.0); }'],
      [gl.FRAGMENT_SHADER, `precision mediump float;\nuniform vec3 uC[${cs.length}];\nuniform vec4 uGrade;\n${GRADED}\nout vec4 o;
void main() { vec3 c = uC[int(gl_FragCoord.x)]; o = vec4(gl_FragCoord.y < 1.0 ? graded(c) : lifted(c), 1.0); }`]]) {
      const sh = gl.createShader(kind);
      gl.shaderSource(sh, `#version 300 es\n${src}`);
      gl.compileShader(sh);
      gl.attachShader(p, sh);
    }
    gl.linkProgram(p);
    gl.useProgram(p);
    gl.uniform3fv(gl.getUniformLocation(p, 'uC'), cs.flat());
    let most = 0;
    for (const g of Object.values(GRADE).map(g => [CONTRAST, ...g])) {
      gl.uniform4fv(gl.getUniformLocation(p, 'uGrade'), g);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      const px = new Uint8Array(8 * cs.length);
      gl.readPixels(0, 0, cs.length, 2, gl.RGBA, gl.UNSIGNED_BYTE, px);
      for (const [row, by] of [[0, g.slice(0, 3)], [1, [1, g[3], 1]]]) {
        cs.forEach((c, i) => graded(by, row ? c : soft(c)).forEach((v, k) => { most = Math.max(most, Math.abs(v * 255 - px[4 * (row * cs.length + i) + k])); }));
      }
    }
    return most;
  });
  assert.ok(apart <= 2, `the shaders grade as graded() does: ${apart} of 255 apart`);
  console.log('ok  the 3D world\'s shaders grade as graded() does');
  // Their haze (shaders/scene.js's HAZE), 9 km off: on the level as far as one sees, 1 - 1/e; thinner looking up
  // at a peak 2 km higher, thicker looking down into a valley 1 km lower.
  const hazes = await c.page.evaluate(async () => {
    const [{ HAZE }, { EX }] = await Promise.all([import('/js/view/shaders/scene.js'), import('/js/engine/scenery.js')]);
    const gl = new OffscreenCanvas(3, 1).getContext('webgl2'), p = gl.createProgram();
    for (const [kind, src] of [[gl.VERTEX_SHADER, 'void main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0, 0.0, 1.0); }'],
      [gl.FRAGMENT_SHADER, `precision highp float;\nuniform float uFog;\n${HAZE}\nout vec4 o;
void main() { o = vec4(haze(vec3(9000.0, 0.0, float[](0.0, 2000.0, -1000.0)[int(gl_FragCoord.x)] * ${EX.toFixed(3)})), 0.0, 0.0, 1.0); }`]]) {
      const sh = gl.createShader(kind);
      gl.shaderSource(sh, `#version 300 es\n${src}`);
      gl.compileShader(sh);
      gl.attachShader(p, sh);
    }
    gl.linkProgram(p);
    gl.useProgram(p);
    gl.uniform1f(gl.getUniformLocation(p, 'uFog'), 9000);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const px = new Uint8Array(12);
    gl.readPixels(0, 0, 3, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    return [0, 1, 2].map(i => px[4 * i] / 255);
  });
  assert.ok(Math.abs(hazes[0] - (1 - Math.exp(-1))) <= 2 / 255 && hazes[1] < hazes[0] - 0.1 && hazes[2] > hazes[0] + 0.1, `the haze: ${hazes}`);
  console.log('ok  the 3D world\'s haze: as far as one sees on the level, thinner looking up, thicker looking down');

  // A host's kept plan, while its road comes: shown as kept, and a change
  // then goes to the group with the road, and is kept.
  const k = await rider(b, 'Vast', { ftp: 250 }, { set: { view: '2d', plan: { mode: 'ride', route: 'bedoin', even: false, together: false,
    sky: { time: 'evening', weather: 'rain' } } } });
  all.push(k);
  let come;
  const slow = new Promise(r => { come = r; });
  await k.page.route('**/roads/bedoin.json', async r => { await slow; await r.continue(); });
  await k.page.getByRole('button', { name: /^Samen rijden/ }).first().click();
  await k.page.getByText('Route laden…').waitFor();
  await k.page.getByRole('button', { name: /Hoe we samen rijden/ }).click();
  const ways = k.page.getByRole('dialog', { name: 'De groep' });
  assert.equal(await ways.getByRole('radio', { name: /^Ieder voor zich/ }).getAttribute('aria-checked'), 'true', 'the kept plan, not another');
  await ways.getByRole('radio', { name: /^Bij elkaar blijven/ }).click();
  await k.page.keyboard.press('Escape');
  come();
  await until('plan and road with the group', () => peek(k.page, '(app, net) => net.room.plan.route === "bedoin" && net.route?.name === "Mont Ventoux"'));
  const sent = await peek(k.page, '(app, net) => net.room.plan');
  assert.deepEqual([sent.even, sent.together, sent.sky], [false, true, { time: 'evening', weather: 'rain' }]);
  assert.deepEqual(await k.page.evaluate(() => JSON.parse(localStorage.getItem('waaier.plan'))), { ...sent, route: 'bedoin' });
  await k.ctx.close();
  console.log('ok  a host’s kept plan while its road comes: shown, changed, and sent with the road');

  // A route that went (roads.js's WENT): a ride alone, a plan for a group and a
  // club's plan that still name it get the one in its place, and say so once;
  // its times stay in the record book, under the name it had.
  const old = { mode: 'ride', route: 'oud', even: false, together: false };
  const f = await rider(b, 'Trouw', { ftp: 250 }, { set: { view: '2d', plan: old, solo: { plan: { ...old, bots: 0, finish: { laps: 30 } }, road: null, v: 2 } } });
  all.push(f);
  await pastRides(f.page);
  await f.page.evaluate(() => localStorage.setItem('waaier.records', JSON.stringify({ oud: { secs: 1500, at: Date.now() } })));
  await f.page.evaluate(async () => { (await import('/js/roads.js')).WENT.oud = { name: 'Oude berg', now: 'veluwezoom' }; });
  const said = f.page.locator('#note.show', { hasText: 'De route Oude berg is vervangen. De nieuwe staat voor je klaar.' });
  const keeps = name => f.page.evaluate(k => JSON.parse(localStorage.getItem('waaier.' + k)), name);
  const hush = () => f.page.evaluate(() => document.getElementById('note').classList.remove('show'));
  await f.page.getByRole('button', { name: /Alleen rijden/ }).click();
  await f.page.getByRole('dialog', { name: 'Alleen rijden' }).getByRole('button', { name: /^Posbank.*km/ }).waitFor();
  await said.waitFor();
  assert.deepEqual((await keeps('solo')).plan, { ...old, route: 'veluwezoom', bots: 0, finish: { laps: 30 } }, 'kept with the new one');
  // Thirty laps, of a short one, are on this one as many as come to 100 km at most.
  const most = lapsOf({ laps: 30 }, { ...ROADS.find(r => r.id === 'veluwezoom'), lat: [0] }), finish = f.page.getByRole('group', { name: 'Finish' });
  assert.ok(most > 1 && most < 30);
  assert.match(await finish.innerText(), new RegExp(`^${most} ronden`));
  await finish.getByRole('button', { name: 'Finish: minder' }).click();
  await until('fewer', async () => (await keeps('solo')).plan.finish.laps < most);
  await hush();
  await f.page.keyboard.press('Escape');
  await f.page.getByRole('button', { name: /Alleen rijden/ }).click();
  await f.page.getByRole('dialog', { name: 'Alleen rijden' }).getByRole('button', { name: /^Posbank.*km/ }).waitFor();
  assert.equal(await said.count(), 0, 'said once');
  await f.page.keyboard.press('Escape');
  await f.page.getByRole('button', { name: /Mijn ritten/ }).click();
  await f.page.getByRole('radio', { name: 'Records' }).click();
  assert.match(await f.page.locator('.stretch').innerText(), /^Oude berg, oude route\s+De route\s+25:00/, 'its times under the name it had');
  await f.page.getByRole('button', { name: 'Terug' }).click();
  const there = () => until('the new one, with its road', () => peek(f.page, '(app, net) => net.room.plan.route === "veluwezoom" && net.route?.name === "Posbank en Veluwezoom"'));
  await f.page.getByRole('button', { name: /^Samen rijden/ }).first().click();
  await there();
  await said.waitFor();
  assert.equal((await keeps('plan')).route, 'veluwezoom');
  await hush();
  await peek(f.page, '(app, net) => net.send({ t: "plan", plan: { ...net.room.plan, route: "oud" } })');
  await said.waitFor();
  await there();
  await f.ctx.close();
  console.log('ok  a route that went: the one in its place in a ride alone, a group and a club, said once; its times under its old name');

  // In a group the host's sky, for everyone; each one's own picture.
  const h = await rider(b, 'Host', { ftp: 250 }, { set: { view: '2d' } });
  all.push(h);
  await h.page.getByRole('button', { name: /^Samen rijden/ }).first().click();
  await h.page.waitForSelector('.lobby');
  const code = (await h.page.textContent('.code')).trim();
  const g = await rider(b, 'Gast', { ftp: 220 }, { path: code, set: { view: '2d' } });
  all.push(g);
  await g.page.waitForSelector('.lobby');
  const hs = await other(h.page);
  await h.page.getByRole('button', { name: /Seizoen, tijd, weer en wind/ }).click();
  const hsky = h.page.getByRole('dialog', { name: 'Seizoen, tijd, weer en wind' });
  await hsky.getByText('Iedereen in de groep rijdt erin.', { exact: false }).waitFor();
  await hsky.getByRole('radio', { name: NAMES[hs] }).click();
  await hsky.getByRole('radio', { name: 'Ochtend' }).click();
  await hsky.getByRole('radio', { name: 'Wisselend' }).click();
  await hsky.getByRole('radio', { name: '5', exact: true }).click();
  await h.page.keyboard.press('Escape');
  const want = new RegExp(`^${NAMES[hs]}, ochtend, wisselend, windkracht 5(?! uit)`);
  const row = g.page.locator('.pick', { hasText: 'Seizoen, tijd, weer en wind, van de host' });
  await until('the guest sees it', async () => want.test(await row.textContent()));
  assert.equal(await g.page.getByRole('button', { name: /Seizoen, tijd, weer en wind/ }).count(), 0, 'not the guest’s to choose');
  // But the picture is, in the guest's own settings.
  await (await settings(g.page, 'Beeld')).getByRole('radio', { name: '3D' }).click();
  await g.page.keyboard.press('Escape');
  assert.equal(await g.page.evaluate(() => JSON.parse(localStorage.getItem('waaier.view'))), '3d');
  await demo(h.page);
  await demo(g.page);
  // The start draws where the wind comes from this time, the same for both.
  await h.page.getByRole('button', { name: /Start de rit/ }).click();
  const winds = () => Promise.all([h, g].map(r => peek(r.page, 'app => app.session?.wind')));
  await until('a wind for both', async () => (await winds()).every(w => w?.bft === 5 && w.from % 45 === 0));
  assert.deepEqual(...await winds());
  // Of a course this check knows.
  const stopped = () => peek(g.page, (app, net) => net.room.phase === 'lobby');
  await peek(h.page, (app, net) => net.send({ t: 'stop' }));
  await until('back in the lobby', stopped);
  await peek(h.page, (app, net) => { net.send({ t: 'plan', plan: { ...net.room.plan, wind: undefined, changing: 1 } }); });
  await until('the guest has it', () => peek(g.page, (app, net) => net.room.plan.changing === 1));
  await peek(h.page, (app, net) => net.send({ t: 'start' }));
  await until('the guest rides in it', () => g.page.evaluate(s => { const k = document.querySelector('canvas.world')?.sky; return k?.season === s && k.time === 'morning' && k.weather === 'clear' && k.to === 'clouds'; }, hs), 30000);
  console.log('ok  in a group the host chooses the sky, for everyone; the guest sees it, and picks only the picture');
  // The weather changes for both alike, by the ride's clock: of course 3 (the plan's seed and the ride's number) it
  // rains after some twenty minutes. The host moves the clock on, as to a workout's step: the weather hurries after it.
  const both = [h.page, g.page];
  for (const p of both) await p.waitForSelector('.moment', { state: 'attached' });
  await Promise.all(both.map(p => p.evaluate(() => {
    window.words = [];
    new MutationObserver(() => { const f = document.querySelector('.moment.show strong')?.textContent; if (f && window.words.at(-1) !== f) window.words.push(f); })
      .observe(document.querySelector('.moment'), { attributes: true, childList: true });
  })));
  await until('the ride', async () => (await Promise.all(both.map(p => peek(p, app => app.session.wait === 0)))).every(Boolean), 80000);
  await peek(h.page, app => app.session.op('seek', 20 * 60));
  await until('it rains on both', async () => (await Promise.all(both.map(p => p.evaluate(() => document.querySelector('canvas.world').sky.wet > 0.5)))).every(Boolean), 120000);
  for (const p of both) assert.ok((await p.evaluate(() => window.words)).includes('Er komt een bui aan'), `the ride says so: ${await p.evaluate(() => window.words)}`);
  console.log('ok  weather that changes: the same for the whole group, from clear to a shower, which the ride announces');
  const errors = all.flatMap(r => r.errors);
  assert.deepEqual(errors, []);
} finally {
  await b.close();
  stop();
}
