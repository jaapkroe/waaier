// Choosing a route: as pictures, on the globe and three for tonight; what is
// asked for and in what order; favourites; what was ridden; one's own; on
// the map; and its road, that comes when it is chosen.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MORE, TIMES, fitting, known, sorted, tonight } from '../../web/js/engine/choose.js';
import { eye, over } from '../../web/js/engine/globe.js';
import { launch, pastRides, rider, serve, sleep } from './lib.mjs';

const ROADS = JSON.parse(readFileSync(new URL('../../web/routes.json', import.meta.url), 'utf8')), ME = { ftp: 250, kg: 75 };
const stop = await serve();
const b = await launch();
const until = async (what, fn, ms = 20000) => { for (const t0 = Date.now(); Date.now() - t0 < ms; await sleep(100)) if (await fn().catch(() => false)) return; throw new Error('never: ' + what); };
const all = [], nameOf = id => ROADS.find(r => r.id === id).name;

// A rider alone at home, and the route sheet from the plan's route.
async function open(name, route, size, set = {}) {
  const x = await rider(b, name, ME, { ...size, set: { solo: { plan: { mode: 'ride', route, even: false, bots: 0 }, road: null, v: 2 }, ...set } });
  all.push(x);
  const { page } = x, solo = page.getByRole('dialog', { name: 'Alleen rijden' }), routes = page.getByRole('dialog', { name: 'Kies een route' });
  await page.waitForFunction(async () => (await import('/js/main.js')).app.roads.length > 0);
  await page.getByRole('button', { name: /Alleen rijden/ }).click();
  const kept = k => page.evaluate(key => JSON.parse(localStorage.getItem('waaier.' + key)), k), chosen = async () => (await kept('solo')).plan.route;
  return { page, solo, routes, kept, chosen, again: async id => { await solo.getByRole('button', { name: new RegExp(`^${nameOf(id)}`) }).click(); await routes.waitFor(); },
    names: () => routes.locator('.routes-list [data-id] b').allInnerTexts(), view: v => routes.getByRole('radio', { name: v, exact: true }).click(),
    menu: async (from, to) => { await routes.getByRole('button', { name: from }).click(); await routes.locator('.menu').getByRole('radio', { name: to }).click(); },
    card: id => routes.locator(`.routes-list [data-id=${id}]`), one: routes.locator('.route-one') };
}

try {
  // On an iPad: all as pictures, the favourites first; the chosen one marked, in sight, and beside them all there is to know of it.
  {
    const likes = ['huez', 'ronde'], book = { ronde: { secs: 4321, at: 1 } }, list = more => known(ROADS, ME, { likes, book, ...more });
    const { page, routes, names, view, menu, card, one, kept, chosen, again } = await open('Jaap', 'capetown', { width: 1180, height: 820 }, { likes, records: book });
    await again('capetown');
    assert.equal(await routes.getByRole('radio', { name: 'Foto’s' }).getAttribute('aria-checked'), 'true');
    assert.deepEqual(await names(), sorted(list(), 'near').map(x => x.r.name));
    assert.equal(await routes.locator('[aria-current=true]').count(), 1);
    assert.match(await card('capetown').innerText(), /Chapman’s Peak[^]*Gekozen/);
    const inView = l => l.evaluate(e => { const r = e.getBoundingClientRect(), q = e.closest('.routes-list').getBoundingClientRect(); return r.top >= q.top - 1 && r.bottom <= q.bottom + 1; });
    await until('the chosen one in sight', () => inView(card('capetown')));
    assert.match(await one.innerText(), /Chapman’s Peak\s+Zuid-Afrika[^]*712 m[^]*44,8 km[^]*Zwaar/);
    await until('its picture', () => card('capetown').locator('img').evaluate(i => i.complete && i.naturalWidth === 640));
    assert.match(await card('ronde').innerText(), /✓ 1:12:01/, 'my best time on it');
    // A tap shows another; only the button chooses.
    await card('sella').locator('button.about').click();
    assert.match(await one.innerText(), /^\s*Sellaronda/);
    assert.equal(await chosen(), 'capetown');
    // A heart stays where it is tapped: the list does not move under the finger.
    const before = await names();
    await card('sella').getByRole('button', { name: 'Favoriet: Sellaronda' }).click();
    assert.deepEqual([await kept('likes'), await names()], [[...likes, 'sella'], before]);
    await routes.getByRole('button', { name: /^Favorieten 3/ }).waitFor();
    await one.getByRole('button', { name: 'Favoriet: Sellaronda' }).click();
    assert.equal(await card('sella').getByRole('button', { name: 'Favoriet: Sellaronda' }).getAttribute('aria-pressed'), 'false');
    // What is asked for: how many there are said on each choice, and only those shown.
    await routes.getByRole('button', { name: /^Zwaarte/ }).click();
    const counts = await routes.locator('.menu [role=radio]').allInnerTexts();
    assert.deepEqual(counts.map(t => Number(t.match(/\d+$/)[0])), [ROADS.length, ...[0, 1, 2, 3, 4].map(hard => fitting(list(), { hard }).length)]);
    await routes.locator('.menu').getByRole('radio', { name: /^Zwaar / }).click();
    await menu(/^Sfeer/, /^Aan zee/);
    const both = { hard: 3, mood: 'sea' };
    assert.deepEqual(await names(), sorted(fitting(list(), both), 'near').map(x => x.r.name));
    await routes.getByText(`${fitting(list(), both).length} van ${ROADS.length}`).waitFor();
    assert.equal(await one.locator('h3').innerText(), (await names())[0], 'one that no longer fits is not beside them');
    // Another order stays for the next time; what is asked for does not.
    await menu(/^Aanbevolen/, 'Hoogtemeters');
    assert.deepEqual(await names(), sorted(fitting(list(), both), 'up').map(x => x.r.name));
    await routes.getByRole('button', { name: 'Wis alles' }).click();
    assert.equal((await names()).length, ROADS.length);
    // Nothing fits: what to let go of.
    await routes.getByRole('button', { name: /^Favorieten 2/ }).click();
    assert.deepEqual((await names()).sort(), likes.map(nameOf).sort());
    await menu(/^Tijd/, /^Tot 1,5 uur/);
    await routes.getByRole('button', { name: /^Soort/ }).click();
    assert.ok(await routes.locator('.menu').getByRole('radio', { name: /^Vlak/ }).isDisabled(), 'no choice that leaves none');
    await page.keyboard.press('Escape');
    assert.ok(await routes.isVisible(), 'Escape closes the choices, not the sheet');
    assert.equal(await routes.locator('.menu').count(), 0);
    await card('ronde').getByRole('button', { name: 'Favoriet: Ronde van Vlaanderen' }).click();
    await routes.getByText('Geen route past bij deze keuze.').waitFor();
    assert.deepEqual(await kept('likes'), ['huez'], 'no favourite any more');
    await routes.getByRole('button', { name: /^Zonder ‘Favorieten’/ }).click();
    assert.deepEqual(await names(), sorted(fitting(list({ likes: ['huez'] }), { time: 90 }), 'up').map(x => x.r.name));
    await page.keyboard.press('Escape');
    await routes.waitFor({ state: 'detached' });
    await again('capetown');
    assert.deepEqual(await names(), sorted(list({ likes: ['huez'] }), 'up').map(x => x.r.name), 'the order kept, nothing asked for');
    assert.deepEqual(await kept('choice'), { view: 'photos', by: 'up' });
    console.log('ok  as pictures: the chosen one marked and in sight, all there is to know of it beside them; asked for by time, how hard, kind and mood, '
      + 'with how many there are; favourites; the order kept');

    // The globe: the routes in sight on it are the list beside it. A part of the world by its button; a dot shows its route,
    // some close together bring it closer, until one of them shows.
    await page.emulateMedia({ reducedMotion: 'reduce' }); // it turns at once
    await view('Wereld');
    const globe = routes.locator('.globe canvas'), box = await globe.boundingBox(), R = Math.min(box.width, box.height) * 0.46;
    const tap = async (places, id) => { // where the dot of a route is, with these places in sight
      const { at, zoom } = over(places), [x, y] = eye(at)(...ROADS.find(r => r.id === id).at);
      await page.mouse.click(box.x + box.width / 2 + x * R * zoom, box.y + box.height / 2 - y * R * zoom);
    };
    const of = part => list().filter(x => x.part === part).map(x => x.r.at);
    const lines = () => routes.locator('.route-line').count(), has = async (yes, no) => await card(yes).count() === 1 && await card(no).count() === 0;
    await until('the chosen one in sight, the other side of the earth not', () => has('capetown', 'marin'));
    await routes.getByRole('button', { name: /^Afrika/ }).click();
    await until('those in Africa', () => has('mauritius', 'trollstigen'));
    await tap(of('africa'), 'mauritius');
    await until('the route tapped', async () => /^\s*Chamarel/.test(await one.innerText()));
    await routes.getByRole('button', { name: /^Europa/ }).click();
    await until('those in Europe', () => has('amstel', 'capetown'));
    const europe = await lines();
    await tap(of('europe'), 'amstel'); // some close together lie where the first of them in the list does
    await until('closer, with fewer in the list', async () => await lines() < europe && await has('amstel', 'trollstigen'));
    assert.match(await one.innerText(), /^\s*Chamarel/, 'and none of them chosen for me');
    await routes.getByRole('button', { name: /^Europa/ }).click();
    await until('Europe again', async () => await lines() === europe);
    await card('trollstigen').click();
    assert.match(await one.innerText(), /^\s*Trollstigen/);
    await sleep(400);
    assert.equal(await lines(), europe, 'the list stays as it is under the finger');
    await one.getByRole('button', { name: 'Kies deze route' }).click();
    await routes.waitFor({ state: 'detached' });
    assert.equal(await chosen(), 'trollstigen');
    await again('trollstigen');
    assert.equal(await routes.getByRole('radio', { name: 'Wereld' }).getAttribute('aria-checked'), 'true', 'the view kept');
    console.log('ok  the globe: a part of the world, a dot, some close together; chosen from the list beside it');

    // Tonight: three for the time there is, three others, and chosen at once.
    await view('Vanavond');
    const mine = more => tonight(known(ROADS, ME, { likes: ['huez'], book }), ...more).map(o => o.x.r.name), three = () => routes.locator('.route-card.large h3').allInnerTexts();
    assert.deepEqual(await three(), mine([60]));
    await routes.getByRole('button', { name: 'Drie andere' }).click();
    assert.deepEqual(await three(), mine([60, 1]));
    await routes.getByRole('radio', { name: '2 uur of meer' }).click();
    assert.deepEqual(await three(), mine([MORE]));
    assert.ok(TIMES.at(-1) === 120);
    const [first] = await three();
    await routes.getByRole('button', { name: `Kies ${first}` }).click();
    await until('chosen', async () => nameOf(await chosen()) === first);
    console.log('ok  three for tonight, by the time there is; three others; chosen at once');
  }

  // On a phone: what one taps comes up from below, and Escape puts it down again. What was ridden, from the rides kept here.
  {
    const { page, solo, routes, view, menu, card, one, chosen, again, names } = await open('Noor', 'veluwezoom', { width: 390, height: 844 });
    await pastRides(page);
    const rode = new Set(await page.evaluate(async () => { // the last of them on one of ours
      const { rides } = await import('/js/store.js'), last = (await rides.all())[0];
      await rides.put({ ...last, meta: { ...last.meta, road: 'Paris' } });
      return (await rides.all()).map(r => r.meta.road);
    }));
    const list = known(ROADS, ME, { rode, book: await page.evaluate(() => JSON.parse(localStorage.getItem('waaier.records'))) });
    await again('veluwezoom');
    await until('what was ridden', async () => new RegExp(`^Nog niet gereden\\s*${fitting(list, { fresh: true }).length}$`).test(await routes.getByRole('button', { name: /^Nog niet gereden/ }).innerText()));
    assert.match(await card('paris').innerText(), /✓ Gereden/);
    assert.ok(!(await one.isVisible()), 'the list alone');
    await card('paris').locator('button.about').click();
    await one.getByRole('heading', { name: 'Paris' }).waitFor();
    await page.keyboard.press('Escape');
    await until('down again', async () => !(await one.isVisible()));
    assert.ok(await routes.isVisible());
    await menu(/^Soort/, /^Kasseien/);
    await card('velodrome').locator('.scene-pic').click();
    assert.match(await one.innerText(), /^\s*Paris–Roubaix/, 'its picture is a tap on it too');

    // Its road on the map as after a ride, zoomed the same way, its start and which way it goes. This server has no tiles: the road alone.
    await one.getByRole('button', { name: 'Kaart van Paris–Roubaix' }).click();
    const sheet = page.getByRole('dialog', { name: 'Paris–Roubaix' }), road = sheet.locator('.map > svg polyline:not(.rim)');
    await road.waitFor();
    assert.equal(await sheet.locator('.map.tiled, .credit').count(), 0);
    assert.equal(await sheet.locator('.map .start').count(), 1);
    assert.ok(await sheet.locator('.map .way').count() >= 2, 'arrows that point the way');
    const across = () => road.evaluate(l => { const xs = l.getAttribute('points').split(' ').map(p => Number(p.split(',')[0])); return Math.max(...xs) - Math.min(...xs); });
    const before = await across();
    await sheet.getByRole('button', { name: 'Dichterbij' }).click();
    await until('closer', async () => Math.abs((await across()) / before - 2) < 0.05);
    await page.keyboard.press('Escape');
    await sheet.waitFor({ state: 'detached' });
    assert.ok(await one.isVisible(), 'back at the route');

    // By keyboard: a choice opened, picked and closed, the focus on it still.
    await page.keyboard.press('Escape');
    await routes.getByRole('button', { name: 'Kasseien' }).focus();
    await page.keyboard.press('Enter');
    const onto = () => page.evaluate(() => document.activeElement.textContent);
    assert.match(await onto(), /^Alles/, 'on the first of the choices');
    await page.keyboard.press('Enter');
    assert.equal((await names()).length, ROADS.length);

    // The globe with two fingers: closer to what is between them, until the two in London, the nearest of all, are each
    // a dot of its own. Past all routes the list says so, and brings the whole earth back.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await view('Wereld');
    await routes.getByRole('button', { name: /^Europa/ }).click();
    await until('Europe', async () => await card('london').count() === 1 && await card('marin').count() === 0);
    const globe = routes.locator('.globe canvas'), box = await globe.boundingBox(), R = Math.min(box.width, box.height) * 0.46;
    let { at, zoom } = over(known(ROADS, ME).filter(x => x.part === 'europe').map(x => x.r.at));
    const [ex, ey] = eye(at)(...ROADS.find(r => r.id === 'london').at), mid = [box.x + box.width / 2 + ex * R * zoom, box.y + box.height / 2 - ey * R * zoom];
    const pinch = ([x, y], from, to) => globe.evaluate((c, o) => {
      const say = (type, id, dx) => c.dispatchEvent(new PointerEvent(type, { pointerId: id, clientX: o.x + dx, clientY: o.y, bubbles: true }));
      c.setPointerCapture = () => {};
      say('pointerdown', 1, -o.from); say('pointerdown', 2, o.from);
      for (let i = 1; i <= 20; i++) { const d = o.from + ((o.to - o.from) * i) / 20; say('pointermove', 1, -d); say('pointermove', 2, d); }
      say('pointerup', 1, -o.to); say('pointerup', 2, o.to);
    }, { x, y, from, to });
    for (let i = 0; i < 6; i++) await pinch(mid, 20, 80);
    await until('the two in London alone', async () => (await names()).sort().join() === ['london', 'nocturne'].map(nameOf).sort().join());
    await page.mouse.move(box.x + box.width / 2, box.y + 60);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y + 60 + box.height, { steps: 4 });
    await page.mouse.up();
    await routes.getByText('Geen route op dit stuk van de kaart.').waitFor();
    await routes.getByRole('button', { name: 'Hele wereld' }).click();
    await until('Europe and more', async () => (await names()).length > 40);
    console.log('ok  on a phone the globe comes as close as each route alone, and the list has those in sight');

    // One's own: a GPX file, and the open road.
    await view('Eigen');
    await routes.getByRole('button', { name: 'Open een GPX- of FIT-bestand' }).waitFor();
    await routes.getByRole('button', { name: /^Open weg/ }).click();
    assert.equal(await chosen(), 'open');
    await solo.getByRole('button', { name: /^Open weg/ }).click();
    assert.equal(await routes.getByRole('radio', { name: 'Eigen' }).getAttribute('aria-checked'), 'true', 'where the chosen one is');
    await view('Foto’s');
    console.log('ok  on a phone the route tapped comes from below; ridden, from the rides kept; on the map; by keyboard; one’s own');

    // The list is light: a road comes when its route is chosen. Until then a short wait, and no start.
    const choose = async id => { await card(id).locator('button.about').click(); await one.getByRole('button', { name: 'Kies deze route' }).click(); };
    const row = id => solo.getByRole('button', { name: new RegExp(`^${nameOf(id)}`) }), ready = id => solo.getByRole('button', { name: new RegExp(`^${nameOf(id)}.*km`) }).waitFor();
    let release;
    const held = new Promise(r => { release = r; });
    await page.route('**/roads/groesbeek.json', async r => { await held; await r.continue(); });
    await choose('groesbeek');
    assert.equal(await chosen(), 'groesbeek');
    await solo.locator('p.wait', { hasText: 'Even laden…' }).waitFor();
    assert.match(await row('groesbeek').textContent(), /Even laden…/);
    release();
    await ready('groesbeek');
    assert.equal(await solo.locator('p.wait').count(), 0);
    await page.unroute('**/roads/groesbeek.json');
    // A road that does not come is said so, with no start; chosen again after another route, it is asked again.
    let down = true;
    await page.route('**/roads/fleche.json', r => (down ? r.abort() : r.continue()));
    await again('groesbeek');
    await choose('fleche');
    await solo.locator('p.wait', { hasText: 'Laden lukt nu niet' }).waitFor();
    assert.equal(await solo.getByRole('button', { name: /Trainer verbinden/ }).count(), 0, 'no start');
    down = false;
    await again('fleche');
    await choose('groesbeek');
    await ready('groesbeek');
    await again('groesbeek');
    await choose('fleche');
    await ready('fleche');
    assert.equal(await solo.locator('p.wait').count(), 0);
    console.log('ok  a road comes when its route is chosen, and is asked again after it did not');
  }
  for (const x of all) assert.deepEqual(x.errors || [], [], x.name);
} finally {
  await b.close();
  await stop();
}
process.exit();
