// After a ride: the FIT file saved and shared, also where sharing is refused,
// and Endurain, played by a small server: connect with a key, a ride on the
// demo trainer kept back, a ride sent by itself, sent again. Endurain of
// one's own; intervals.icu, played in the browser: connect, send with a few
// lines, today's bike workout from its calendar.
// Strava first, by hand where the server has no link. The numbers of a ride,
// an FTP to take, and the rides before: by week, fitness and form, the FTP
// over time, the records. All rides in one file, and back on another device.
// The road on the map: tiles of a tile host played here, through the server.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { PORT, demo, launch, pastRides, rider, serve, sleep, tileHost } from './lib.mjs';

const KEY = 'endurain_' + 'k'.repeat(43);
const seen = [];
const jobs = new Map(); // id: [polls left, activity ids]; none: it was there already
const once = new Map(); // Idempotency-Key: job id
const fake = createServer((req, res) => {
  const chunks = [];
  req.on('data', c => chunks.push(c));
  req.on('end', () => {
    const body = Buffer.concat(chunks);
    seen.push({ method: req.method, url: req.url, key: req.headers['x-api-key'], once: req.headers['idempotency-key'], body });
    const json = (status, o, head = {}) => { res.writeHead(status, { 'Content-Type': 'application/json', ...head }); res.end(JSON.stringify(o)); };
    if (req.headers['x-api-key'] !== KEY) return json(401, { detail: 'Invalid API key' });
    if (req.url.startsWith('/api/v1/jobs?')) return json(200, { items: [], num_records: 1, next_cursor: null });
    if (req.url === '/api/v1/activities/upload') {
      const again = once.get(req.headers['idempotency-key']);
      const id = again || `0c0f8e0e-3f0b-4a50-9a58-6a1d0a2d5d1${jobs.size}`;
      if (!again) { jobs.set(id, [1, jobs.size ? [] : ['7c9e6679-7425-40de-944b-e07fc1f90ae7']]); once.set(req.headers['idempotency-key'], id); }
      return json(202, { id, status: 'queued' }, { 'Retry-After': '1' });
    }
    const job = jobs.get(req.url.split('/').pop());
    if (!job) return json(404, {});
    if (job[0]-- > 0) return json(200, { status: 'running' }, { 'Retry-After': '1' });
    json(200, job[1].length ? { status: 'succeeded', activity_ids: job[1] } : { status: 'failed', error_code: 'no_activities_found', activity_ids: [] });
  });
});
await new Promise(r => fake.listen(PORT + 1, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${PORT + 1}`;
const tiles = await tileHost();
const stop = await serve({ ENDURAIN_URL: BASE, ENDURAIN_OPEN: '1', TILE_URL: tiles.url, TILE_CREDIT: 'CyclOSM' });
const b = await launch();
try {
  const r = await rider(b, 'Jaap', { ftp: 250 });
  const { page } = r;
  const press = (name, o = {}) => page.getByRole('button', { name, exact: true, ...o }).click();

  // Connect: a wrong key is refused, the right one kept.
  await page.locator('.me-btn').click();
  await page.getByRole('button', { name: 'Endurain koppelen' }).click();
  const field = page.getByLabel('API-sleutel');
  await field.fill('iets anders');
  await press('Koppel Endurain');
  await page.getByText('Dit lijkt geen Endurain-sleutel').waitFor();
  await field.fill('endurain_' + 'x'.repeat(43));
  await press('Koppel Endurain');
  await page.getByText('Endurain kent deze sleutel niet').waitFor();
  await field.fill(' ' + KEY.slice(0, 20) + '\n' + KEY.slice(20) + ' ');
  const itself = page.getByRole('switch', { name: /^Elke rit vanzelf naar Endurain/ });
  assert.equal(await itself.getAttribute('aria-checked'), 'false', 'a ride goes only where its rider chose');
  await itself.click();
  await press('Koppel Endurain');
  await page.getByRole('button', { name: 'Endurain ontkoppelen' }).waitFor();
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('waaier.endurain'))), KEY, 'pasted with a break, kept whole');
  assert.equal(await itself.getAttribute('aria-checked'), 'true', 'and so in the settings');
  console.log('ok  Endurain connected with a key; a wrong one is told apart');
  await page.keyboard.press('Escape');

  // A short ride on the demo trainer: a test, not training, so it goes
  // nowhere by itself; a tap would send it.
  await demo(page);
  await page.getByRole('button', { name: /^Alleen rijden/ }).click();
  await press('Start');
  await sleep(33000); // a ride is kept from 30 seconds on
  await press('Stop');
  await press(/Stop en bewaar/);
  await page.getByText('Gereden op de proeftrainer: deze rit gaat niet vanzelf. Met een tik gaat hij wel.').waitFor();
  await page.getByRole('button', { name: 'Zet op Endurain', exact: true }).waitFor();
  await sleep(1500);
  assert.equal(seen.filter(x => x.url === '/api/v1/activities/upload').length, 0, 'not by itself');
  assert.equal(await page.evaluate(async () => (await (await import('/js/store.js')).rides.all())[0].meta.demo), true, 'kept as a demo ride');
  console.log('ok  a ride on the demo trainer is not sent by itself, and says so');

  // The same ride as if on a real trainer: on Endurain by itself, without a tap.
  await page.evaluate(async () => {
    const { rides } = await import('/js/store.js');
    const [ride] = await rides.all();
    delete ride.meta.demo;
    await rides.put(ride);
    (await import('/js/main.js')).app.go('summary', { ride, fresh: true });
  });
  const done = page.locator('.done', { hasText: 'Op Endurain gezet' });
  await done.waitFor({ timeout: 15000 }).catch(async e => { await page.screenshot({ path: '/tmp/endurain-fail.png' }); console.log(seen.map(x => [x.method, x.url, x.key?.slice(0, 12)]), r.errors); throw e; });
  assert.equal(await done.getByRole('link', { name: 'bekijk' }).getAttribute('href'), `${BASE}/activity/7c9e6679-7425-40de-944b-e07fc1f90ae7`);
  const up = seen.find(s => s.url === '/api/v1/activities/upload');
  assert.equal(up.key, KEY);
  assert.match(up.once, /^waaier-\d+$/);
  const text = up.body.toString('latin1');
  assert.ok(text.includes('name="file"; filename="waaier-') && text.includes('.FIT'), 'the FIT file, as the field Endurain reads');
  const name = await page.locator('h1').textContent();
  assert.ok(up.body.includes(Buffer.from(name + '\0')), `the ride's name "${name}" is in the file`);
  assert.equal(seen.filter(x => x.url === '/api/v1/activities/upload').length, 1, 'once');
  console.log('ok  a ride sent to Endurain by itself, followed until it is there, with a link to it');

  // Sent again: Endurain sees the same Idempotency-Key and makes nothing new.
  const again = await page.evaluate(async () => { const { rides } = await import('/js/store.js'); const [ride] = await rides.all(); return (await import('/js/endurain.js')).upload(ride).catch(e => 'error ' + e.message); });
  assert.equal(once.size, 1);
  assert.equal(again, '7c9e6679-7425-40de-944b-e07fc1f90ae7');
  // The same ride under another key: Endurain finds nothing new in it.
  const known = await page.evaluate(async () => { const { rides } = await import('/js/store.js'); const [ride] = await rides.all(); return (await import('/js/endurain.js')).upload({ ...ride, id: ride.id + 1 }).catch(e => 'error ' + e.message); });
  assert.equal(known, 'duplicate');
  // A key that was revoked: unlinked, and asked for again.
  await page.evaluate(() => localStorage.setItem('waaier.endurain', JSON.stringify('endurain_' + 'r'.repeat(43))));
  const revoked = await page.evaluate(async () => { const { rides } = await import('/js/store.js'); const [ride] = await rides.all(); return (await import('/js/endurain.js')).upload(ride).catch(e => e.message); });
  assert.equal(revoked, 'link');
  assert.equal(await page.evaluate(() => localStorage.getItem('waaier.endurain')), null);
  console.log('ok  sent twice is one ride; a revoked key asks to connect again');

  // A browser that says it can share a FIT file, and then refuses (Vivaldi on
  // Android did): the file is saved instead. And to Garmin: saved, and the
  // import page opened.
  await page.evaluate(async () => {
    navigator.canShare = () => true;
    navigator.share = () => Promise.reject(new DOMException('Permission denied', 'NotAllowedError'));
    const { rides } = await import('/js/store.js');
    const { app } = await import('/js/main.js');
    app.go('summary', { ride: (await rides.all())[0] });
  });
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Deel het FIT-bestand' }).click()]);
  assert.match(file.suggestedFilename(), /^waaier-\d{4}-\d\d-\d\d-\d{4}\.fit$/);
  const bytes = await (await import('node:fs/promises')).readFile(await file.path());
  assert.equal(bytes.subarray(8, 12).toString(), '.FIT');
  await page.getByText(/^Bewaard als waaier-/).waitFor();
  // Without Strava on the server, Strava by hand comes first: the file saved,
  // and its upload page opened.
  assert.deepEqual(await page.locator('.send > button.btn').allInnerTexts(), ['Zet op Strava', 'Zet op Garmin'], 'Endurain has it already');
  assert.equal(await page.locator('.send button.go').innerText(), 'Zet op Strava');
  await page.getByText('Zelf kan ook: zet het bestand op strava.com/upload, intervals.icu of Garmin Connect.').waitFor();
  await page.context().route('https://www.strava.com/**', r => r.fulfill({ body: 'Strava' }));
  const [toStrava, stravaPage] = await Promise.all([page.waitForEvent('download'), page.context().waitForEvent('page'), page.getByRole('button', { name: 'Zet op Strava' }).click()]);
  assert.equal(toStrava.suggestedFilename(), file.suggestedFilename());
  await stravaPage.waitForLoadState();
  assert.equal(stravaPage.url(), 'https://www.strava.com/upload/select');
  await stravaPage.close();
  await page.getByText(/Kies dat bestand bij uploaden bij Strava\.$/).waitFor();
  await page.context().route('https://connect.garmin.com/**', r => r.fulfill({ body: 'Garmin' }));
  const [second, garmin] = await Promise.all([page.waitForEvent('download'), page.context().waitForEvent('page'), page.getByRole('button', { name: 'Zet op Garmin' }).click()]);
  assert.equal(second.suggestedFilename(), file.suggestedFilename());
  await garmin.waitForLoadState();
  assert.equal(garmin.url(), 'https://connect.garmin.com/app/import-data');
  await garmin.close();
  const [plain] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Bewaar het FIT-bestand' }).click()]);
  assert.equal(plain.suggestedFilename(), file.suggestedFilename());
  console.log('ok  the FIT file is saved where sharing is refused; Strava by hand first, then Garmin, each gets the file and its page');

  // intervals.icu, played in the browser: the server's part is a Go test.
  const icu = [];
  const zwo = '<workout_file><name>Drempel 2×20</name><workout><Warmup Duration="600" PowerLow="0.5" PowerHigh="0.75"/>'
    + '<SteadyState Duration="1200" Power="0.95"/><SteadyState Duration="300" Power="0.55"/><SteadyState Duration="1200" Power="0.95"/></workout></workout_file>';
  await page.context().route('**/api/intervals/**', (route, req) => {
    const u = new URL(req.url());
    icu.push({ path: u.pathname, q: u.searchParams, id: req.headers()['x-athlete'], key: req.headers()['x-api-key'], body: req.postDataBuffer() });
    if (req.headers()['x-api-key'] !== 'k'.repeat(24)) return route.fulfill({ status: 401, body: 'no' });
    if (u.pathname.endsWith('/check')) return route.fulfill({ status: 200, body: '' });
    if (u.pathname.endsWith('/upload')) return route.fulfill({ status: 201, contentType: 'application/json', body: '{"id":"i77"}' });
    if (u.pathname.endsWith('/today')) {
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify([{ id: 42, name: 'Drempel 2×20', type: 'VirtualRide', workout_file_base64: Buffer.from(zwo).toString('base64') },
        { id: 43, name: 'Rustig', workout_file_base64: '' }, { id: 44, name: 'Duurloop', type: 'Run', workout_file_base64: Buffer.from(zwo.replace('</name>', '</name><sportType>run</sportType>')).toString('base64') },
        { id: 45, name: 'Banen', type: 'Swim', workout_file_base64: '' }]) });
    }
    return route.fulfill({ status: 200, contentType: 'text/plain', body: '<workout_file><name>Rustig</name></workout_file>' });
  });
  await page.evaluate(async () => (await import('/js/main.js')).app.go('home'));
  await page.locator('.me-btn').click();
  await page.getByRole('button', { name: 'intervals.icu koppelen' }).click();
  await page.getByLabel('Atleet-ID').fill(' 12345 ');
  await page.getByLabel('API-sleutel').fill('k'.repeat(24));
  assert.equal(await page.getByRole('switch', { name: /^Elke rit vanzelf naar intervals\.icu/ }).getAttribute('aria-checked'), 'false', 'off until chosen');
  await press('Koppel intervals.icu');
  await page.getByRole('button', { name: 'intervals.icu ontkoppelen' }).waitFor();
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('waaier.intervals'))), { id: 'i12345', key: 'k'.repeat(24) });
  await page.keyboard.press('Escape');
  // The help says so under What goes where: Workouts fetches today's workout there.
  await page.getByRole('button', { name: 'Hulp en uitleg' }).click();
  await page.getByRole('button', { name: /^Wat gaat waarheen/ }).click();
  await page.getByText('Is intervals.icu gekoppeld, dan haalt Trainingen daar je training van vandaag op.').waitFor();
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  // Not chosen to go by itself: a tap sends it, with its name and a few lines.
  await page.evaluate(async () => { const { rides } = await import('/js/store.js'); (await import('/js/main.js')).app.go('summary', { ride: (await rides.all())[0], fresh: true }); });
  await page.getByText('Elke rit vanzelf versturen? Dat kies je bij Instellingen, onder Je ritten.').waitFor();
  assert.equal(await page.locator('.send button.go').innerText(), 'Zet op intervals.icu', 'a linked one first');
  await press('Zet op intervals.icu');
  const atIcu = page.locator('.done', { hasText: 'Op intervals.icu gezet' });
  await atIcu.waitFor();
  assert.equal(await atIcu.getByRole('link', { name: 'bekijk' }).getAttribute('href'), 'https://intervals.icu/activities/i77');
  const sentIcu = icu.find(x => x.path === '/api/intervals/upload');
  assert.equal(sentIcu.id, 'i12345');
  assert.equal(sentIcu.q.get('name'), name);
  assert.match(sentIcu.q.get('description'), /^.+\. Gemiddeld \d+ W, NP \d+ W, TSS \d+\. Gereden met Waaier\.$/);
  assert.equal(sentIcu.body.subarray(8, 12).toString(), '.FIT');
  assert.equal(await page.evaluate(async () => (await (await import('/js/store.js')).rides.all())[0].intervals), 'i77', 'kept with the ride');
  console.log('ok  intervals.icu connected with its id and key; a ride sent with a tap, its name and a few lines, and a link to it');

  // Today's workout on its calendar, ready to ride; one without steps said so.
  await page.evaluate(async () => (await import('/js/main.js')).app.go('home'));
  await page.getByRole('button', { name: /^Alleen rijden/ }).click();
  await page.getByRole('radio', { name: 'Training' }).click();
  await page.getByRole('dialog', { name: 'Alleen rijden' }).getByRole('button', { name: /Wijzig/ }).first().click();
  const list = page.getByRole('dialog', { name: 'Trainingen' });
  await list.getByRole('heading', { name: 'Vandaag bij intervals.icu' }).waitFor();
  await list.getByText('Rustig: zonder stappen om te rijden.').waitFor();
  assert.equal(await list.getByText(/Duurloop|Banen/).count(), 0, 'a triathlete\'s run and swim stay out');
  assert.equal(icu.filter(x => x.path.startsWith('/api/intervals/workout/')).map(x => x.path).join(), '/api/intervals/workout/43', 'nor asked for');
  assert.match(icu.find(x => x.path === '/api/intervals/today').q.get('day'), /^\d{4}-\d\d-\d\d$/);
  await list.getByRole('button', { name: /^Drempel 2×20\s+55:00/ }).click();
  await page.getByRole('dialog', { name: 'Alleen rijden' }).getByText('Drempel 2×20').first().waitFor();
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('waaier.solo')).plan.workout.name), 'Drempel 2×20');
  await page.keyboard.press('Escape');
  console.log('ok  today\'s workout from the intervals.icu calendar, ready to ride; a run and a swim stay out');

  // An Endurain of one's own, where the server allows it: the address goes
  // along with the key; one that will not do is said so.
  await page.evaluate(async () => (await import('/js/main.js')).app.go('home'));
  await page.locator('.me-btn').click();
  await page.getByRole('button', { name: 'Endurain koppelen' }).click(); // unlinked above, as revoked
  const addr = page.getByLabel('Adres van je Endurain');
  await page.getByText(`Leeg: die van deze server, ${BASE}.`).waitFor();
  await addr.fill('http://thuis.example.org:8080');
  await page.getByLabel('API-sleutel').fill(KEY);
  await press('Koppel Endurain');
  await page.getByText('Dit adres kan Waaier niet gebruiken.', { exact: false }).waitFor();
  let asked = '';
  await page.context().route('**/api/endurain/check', (route, req) => { asked = req.headers()['x-endurain']; route.fulfill({ status: 200, body: '{}' }); });
  await addr.fill('Endurain.Thuis.example.org/');
  assert.equal(await page.getByRole('link', { name: 'Beveiliging in je Endurain' }).getAttribute('href'), 'https://endurain.thuis.example.org/settings/security');
  await press('Koppel Endurain');
  await page.getByRole('button', { name: 'Endurain ontkoppelen' }).waitFor();
  assert.equal(asked, 'https://endurain.thuis.example.org');
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('waaier.endurain.at'))), 'https://endurain.thuis.example.org');
  await page.context().unroute('**/api/endurain/check');
  await page.keyboard.press('Escape');
  console.log('ok  an Endurain of one\'s own: its address goes along, one that will not do is told');

  // New here: fitness and form since the first ride, not over 0 weeks.
  await page.evaluate(async () => {
    const { rides } = await import('/js/store.js');
    const { Recorder, stats } = await import('/js/engine/recorder.js');
    const rec = new Recorder({ start: Date.now() - 3 * 864e5, ftp: 250, kg: 72, name: 'Eerste' });
    for (let k = 0; k < 3600; k++) { rec.add({ power: 200, cadence: 90, v: 9, d: k * 9 }); rec.samples.at(-1)[0] = k; }
    await rides.put({ id: rec.meta.start, meta: rec.meta, samples: rec.samples, laps: rec.laps, stats: stats(rec.samples, 250) });
    (await import('/js/main.js')).app.go('rides');
  });
  await page.getByRole('radio', { name: 'Verloop' }).click();
  await page.locator('.board', { has: page.getByRole('heading', { name: 'Fitheid en vorm' }) }).getByText(/^fitheid vermoeidheid, sinds \d+ \w+\.$/).waitFor();
  console.log('ok  a new rider: fitness and form since the first ride');
  assert.deepEqual(r.errors, []);

  // The numbers of a workout just ridden: power, heart and legs on one time,
  // the best efforts against the rides before, each interval against its
  // target, the zones, the road on the map; NP, IF and TSS explained on a tap.
  const j = await rider(b, 'Joris', { ftp: 250, kg: 72, maxhr: 188 });
  const jp = j.page;
  const at = (id, o = {}) => jp.evaluate(async ([x, more]) => {
    const { rides } = await import('/js/store.js');
    (await import('/js/main.js')).app.go('summary', { ride: await rides.get(x), ...more });
  }, [id, o]);
  const stored = id => jp.evaluate(async x => (await import('/js/store.js')).rides.get(x), id);
  const board = name => jp.locator('.board', { has: jp.getByRole('heading', { name, exact: true }) });
  const vo2 = await pastRides(jp);
  await at(vo2, { fresh: true });
  await board('Je beste vermogens').locator('em', { hasText: 'PR!' }).first().waitFor();
  assert.deepEqual(await jp.locator('.axis span').allInnerTexts(), ['0:00', '15:00', '30:00'], 'a time axis under the graphs');
  assert.equal(await jp.locator('svg.trace.heart').count() + await jp.locator('svg.trace.spin').count(), 2, 'heart rate and cadence on the same time');
  const efforts = await board('Je beste vermogens').locator('li').allInnerTexts();
  assert.deepEqual(efforts.map(x => x.split(/\s+/)[0] + ' ' + x.split(/\s+/)[1]), ['5 s', '1 min', '5 min', '20 min']);
  const reps = await board('Intervallen').locator('li').allInnerTexts();
  assert.equal(reps.length, 5);
  assert.match(reps[0], /^1\s+28\d W\s+3:00 · doel 288 W · ♡ \d+ · \d+ rpm\s+op doel$/);
  assert.match(reps[4], /^5\s+2[56]\d W\s+3:00 · doel 288 W.*\s+−\d\d W$/);
  const zones = board('Tijd per zone').locator('.zones li');
  assert.equal(await zones.count(), 12, 'seven of power, five of the heart');
  assert.match(await zones.nth(4).innerText(), /^5 VO2max\s+1\d:\d\d\s+\d+%$/);
  await board('Tijd per zone').getByText('Zones van je maximale hartslag, 188.').waitFor();
  assert.equal(await board('Waar je reed').locator('.map polyline').count(), 2);
  assert.equal(await board('Waar je reed').locator('svg.hills').count(), 1);
  // The road on the map's tiles: at the zoom that shows it whole, nothing
  // cut off, the tiles under all of it; at a phone's width and wider.
  const onMap = async () => {
    const map = board('Waar je reed').locator('.map.tiled');
    await map.locator('.tiles img').first().waitFor();
    await jp.waitForFunction(() => [...document.querySelectorAll('.map .tiles img')].every(i => i.complete && i.naturalWidth === 256));
    return map.evaluate(m => {
      m.scrollIntoView({ block: 'center' });
      const box = m.getBoundingClientRect();
      const tiles = [...m.querySelectorAll('.tiles img')].map(i => i.getBoundingClientRect());
      const road = m.querySelector('svg polyline:not(.rim)');
      const pts = road.getAttribute('points').split(' ').map(p => p.split(',').map(Number));
      const credit = m.querySelector('.credit').getBoundingClientRect();
      const top = document.elementFromPoint(box.left + pts[0][0], box.top + pts[0][1]);
      return { w: box.width, h: box.height, src: m.querySelector('.tiles img').getAttribute('src'), n: tiles.length,
        covered: Math.min(...tiles.map(t => t.left)) <= box.left && Math.max(...tiles.map(t => t.right)) >= box.right
          && Math.min(...tiles.map(t => t.top)) <= box.top && Math.max(...tiles.map(t => t.bottom)) >= box.bottom,
        inside: pts.every(([x, y]) => x >= 8 && x <= box.width - 8 && y >= 8 && y <= credit.top - box.top),
        wide: Math.max(...pts.map(p => p[0])) - Math.min(...pts.map(p => p[0])), high: Math.max(...pts.map(p => p[1])) - Math.min(...pts.map(p => p[1])),
        over: top.closest('svg') !== null, credit: m.querySelector('.credit').innerText, inCredit: credit.left >= box.left && credit.right <= box.right };
    });
  };
  const phone = await onMap();
  assert.ok(phone.covered && phone.inside && phone.over && phone.inCredit, JSON.stringify(phone));
  assert.equal(phone.credit, '© OpenStreetMap-bijdragers, CyclOSM', 'the credit the licence asks');
  const [, zoom] = /^\/api\/tiles\/(\d+)\/\d+\/\d+\.png$/.exec(phone.src);
  assert.ok(phone.wide > (phone.w - 40) / 2 || phone.high > (phone.h - 62) / 2, `the road fills the map at zoom ${zoom}: ${phone.wide}×${phone.high}`);
  await jp.setViewportSize({ width: 1024, height: 800 });
  await jp.waitForFunction(w => document.querySelector('.map.tiled')?.getBoundingClientRect().width > w, phone.w);
  const wide = await onMap();
  assert.ok(wide.covered && wide.inside && wide.over && wide.w > phone.w, JSON.stringify(wide));
  await jp.setViewportSize({ width: 390, height: 844 });
  // Through the server: the host was asked as Waaier, without the rider's
  // address, and the browser asked nothing outside.
  const atZ = tiles.asked.filter(x => x.url.includes(`/${zoom}/`));
  assert.ok(atZ.length >= phone.n && atZ.every(x => /^\/[abc]\//.test(x.url)), tiles.asked.map(x => x.url).join());
  assert.ok(tiles.asked.every(x => /^Waaier\/\S+ \(\+https:\/\/github\.com\/jaapkroe\/waaier\)$/.test(x.head['user-agent']) && !x.head['x-forwarded-for']));
  assert.deepEqual(j.outside, []);
  await jp.getByRole('button', { name: /intensiteit \(IF\)/ }).click();
  await jp.getByRole('dialog', { name: 'Intensiteit (IF)' }).getByText(/^In deze rit: \d+ W gedeeld door je FTP van 250 W\.$/).waitFor();
  await jp.keyboard.press('Escape');
  // The zones, with a ? beside them: the same words as everywhere.
  await board('Tijd per zone').getByRole('button', { name: 'Uitleg: Zones' }).click();
  await jp.getByRole('dialog', { name: 'Zones' }).getByText(/^Je vermogen in zeven stukken, van je FTP: 1 herstel \(tot 55%\)/).waitFor();
  await jp.keyboard.press('Escape');
  await jp.getByRole('button', { name: /belasting \(TSS\)/ }).click();
  await jp.getByRole('dialog', { name: 'Trainingsbelasting (TSS)' }).getByText(/Een uur op je FTP is 100/).waitFor();
  await jp.keyboard.press('Escape');
  console.log('ok  after a workout: the graphs on a time axis, best efforts with a PR, the intervals against target, zones, the map; IF, TSS and the zones on a tap');

  // How hard it felt, kept with the ride and shown in the list.
  await jp.getByRole('radio', { name: '7', exact: true }).click();
  await jp.getByText('7: erg zwaar.').waitFor();
  for (let i = 0; i < 20 && (await stored(vo2)).meta.rpe !== 7; i++) await sleep(100);
  assert.equal((await stored(vo2)).meta.rpe, 7);
  assert.equal(await jp.getByRole('radio', { name: '7', exact: true }).getAttribute('aria-checked'), 'true');
  console.log('ok  how hard it felt, 1 to 10, kept with the ride');

  // A hard ride: its best 20 minutes say the FTP is higher. Taken, it is said to be set.
  const ridden = (name, watts, secs, meta = {}) => jp.evaluate(async ([n, w, t, m]) => {
    const { me, rides } = await import('/js/store.js');
    const { Recorder, stats } = await import('/js/engine/recorder.js');
    const rec = new Recorder({ start: Date.now() - t * 1000, ftp: me.ftp, kg: 72, name: n, ...m });
    for (let k = 0; k < t; k++) { rec.add({ power: w, cadence: 90, v: 10, d: k * 10 }); rec.samples.at(-1)[0] = k; }
    await rides.put({ id: rec.meta.start, meta: rec.meta, samples: rec.samples, laps: rec.laps, stats: stats(rec.samples, rec.meta.ftp) });
    return rec.meta.start;
  }, [name, watts, secs, meta]);
  const setFtp = ftp => jp.evaluate(async x => (await import('/js/main.js')).changeMe({ ftp: x }), ftp);
  const take = jp.getByRole('button', { name: /^Reken voortaan met/ });
  const hard = await ridden('Hard', 300, 1500);
  await at(hard, { fresh: true });
  await jp.getByText('Je FTP is waarschijnlijk hoger: 285 W.').waitFor();
  await jp.getByText('Dat is 95% van je beste 20 minuten in deze rit, 300 W.').waitFor();
  await jp.getByRole('button', { name: 'Reken voortaan met 285 W' }).click();
  assert.equal(JSON.parse(await jp.evaluate(() => localStorage.getItem('waaier.me'))).ftp, 285);
  await jp.getByText('Je FTP staat nu op 285 W.').waitFor();
  await jp.getByText('Je FTP volgens deze rit: 285 W.').waitFor();
  assert.equal(await take.count(), 0);
  // A ramp test with stairs skipped gives none: not from its 20 minutes either.
  await at(await ridden('FTP-test (ramp)', 340, 1300, { test: true, off: 'skip' }));
  await jp.getByText('Geen FTP uit deze test.').waitFor();
  assert.equal(await take.count(), 0);
  // A ride with one after it speaks of then: nothing to take from it.
  await setFtp(250);
  await at(hard);
  await jp.getByText('Volgens deze rit was je FTP toen 285 W.').waitFor();
  await jp.getByText('Je FTP staat nu op 250 W.').waitFor();
  assert.equal(await take.count(), 0);
  await setFtp(285);
  console.log('ok  an FTP to take from a hard 20 minutes, said to be set once taken; none after a ramp test with stairs skipped, nor from an older ride');

  // The rides before: by week and month, fitness and form explained, the FTP
  // over time; the records of power, each to its ride, and of the roads.
  await jp.getByRole('button', { name: 'Terug' }).click();
  await jp.getByText(/· gevoel 7\/10$/).waitFor();
  await jp.getByRole('radio', { name: 'Verloop' }).click();
  const weeks = await jp.locator('.sums tbody tr').allInnerTexts();
  assert.equal(weeks.length, 8);
  assert.match(weeks[0], /^\d+ \w+\.?\s+\d+:\d\d u\s+\d+\s+[\d.]+$/);
  await jp.getByRole('radio', { name: 'Maand' }).click();
  assert.equal(await jp.locator('.sums tbody tr').count(), 6);
  const form = board('Fitheid en vorm');
  assert.match(await form.locator('.stat').nth(2).innerText(), /^[+−]?\d+\nvorm$/);
  await form.getByRole('button', { name: 'Wat betekent dit?' }).click();
  await jp.getByRole('dialog', { name: 'Fitheid, vermoeidheid en vorm' }).getByText(/^Vorm \(TSB\) is fitheid min vermoeidheid/).waitFor();
  await jp.keyboard.press('Escape');
  const ftps = await board('Je FTP').locator('li').allInnerTexts();
  assert.match(ftps[0], /^vanaf \d+ \w+\.?\s+285 W$/, 'the one taken now first');
  assert.match(ftps.at(-1), /180 W\s+geschat$/, 'and a guess at the start');
  assert.equal(await board('Je FTP').locator('svg.ftp-steps').count(), 1);
  await jp.getByRole('radio', { name: 'Records' }).click();
  const power = board('Vermogen').locator('button.pick');
  assert.deepEqual((await power.allInnerTexts()).map(x => x.split('\n')[0]), ['5 s', '1 min', '5 min', '20 min']);
  await board('Tijden per route').getByText('Posbank').waitFor();
  assert.match(await board('Tijden per route').locator('li').first().innerText(), /^Ronde\s+25:00\s+\d+ \w+/);
  await power.last().click();
  await jp.locator('h1', { hasText: 'FTP-test (ramp)' }).waitFor();
  console.log('ok  my rides by week and month, fitness and form explained, the FTP over time, records of power to their ride and of the road');

  // A ramp test ridden as one: its FTP, taken, and then said to be set.
  await at(await ridden('FTP-test (ramp)', 340, 600, { test: true }));
  await jp.getByText('Je FTP volgens deze test: 255 W.').waitFor();
  await jp.getByRole('button', { name: 'Reken voortaan met 255 W' }).click();
  await jp.getByText('Je FTP staat nu op 255 W.').waitFor();
  assert.equal(JSON.parse(await jp.evaluate(() => localStorage.getItem('waaier.me'))).map, 340, 'and its best minute');
  // The FTP set by hand since: the test no longer offers its own.
  await setFtp(240);
  await jp.getByText('Je FTP staat nu op 240 W.').waitFor();
  await jp.getByText('Je FTP volgens deze test: 255 W.').waitFor();
  assert.equal(await take.count(), 0);
  console.log('ok  a ramp test gives its FTP, taken once; not again once the FTP is set since');

  // Offline, or the server cannot reach the tile host: the road as without
  // tiles, on a device that has none of them yet.
  const off = await rider(b, 'Zonder kaart', { ftp: 250 });
  await off.ctx.route('**/api/tiles/**', r => r.abort());
  const offRide = await pastRides(off.page);
  await off.page.evaluate(async id => { const { rides } = await import('/js/store.js'); (await import('/js/main.js')).app.go('summary', { ride: await rides.get(id) }); }, offRide);
  const bare = off.page.locator('.board', { has: off.page.getByRole('heading', { name: 'Waar je reed', exact: true }) });
  await bare.locator('.map > svg.map polyline').first().waitFor();
  assert.equal(await bare.locator('.map.tiled, .credit').count(), 0);
  assert.deepEqual(off.errors, []);
  await off.ctx.close();
  console.log('ok  the road on the map\'s tiles, whole, at a phone\'s width and wider, with the credit; through the server, and without them the road alone');

  // All rides in one file, and all as FIT files in a zip; the file back on a
  // device without rides: the rides and the settings; again, none twice.
  await jp.evaluate(async () => (await import('/js/main.js')).app.go('rides'));
  await jp.getByRole('radio', { name: 'Ritten' }).click();
  const count = await jp.evaluate(async () => (await (await import('/js/store.js')).rides.all()).length);
  const [json] = await Promise.all([jp.waitForEvent('download'), jp.getByRole('button', { name: 'Bewaar alles in één bestand' }).click()]);
  assert.match(json.suggestedFilename(), /^waaier-\d{4}-\d\d-\d\d\.json$/);
  const kept = JSON.parse(await readFile(await json.path(), 'utf8'));
  assert.equal(kept.rides.length, count);
  assert.equal(kept.settings.me.name, 'Joris');
  const [zipped] = await Promise.all([jp.waitForEvent('download'), jp.getByRole('button', { name: 'Alle ritten als FIT (zip)' }).click()]);
  assert.match(zipped.suggestedFilename(), /^waaier-\d{4}-\d\d-\d\d-fit\.zip$/);
  const z = await readFile(await zipped.path());
  assert.equal(z.readUInt32LE(0), 0x04034b50);
  assert.equal(z.readUInt16LE(z.length - 12), count, 'a FIT file for each ride');
  const n = await rider(b, 'Nieuw', { ftp: 0 });
  const np = n.page;
  await np.evaluate(async () => (await import('/js/main.js')).app.go('rides'));
  await np.getByText('Nog geen ritten.', { exact: false }).waitFor();
  await np.locator('input[type=file]').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"rides":[]}') });
  await np.getByText('Dit is geen back-up van Waaier.').waitFor();
  await np.locator('input[type=file]').setInputFiles(await json.path());
  const back = np.getByRole('dialog', { name: 'Back-up terugzetten' });
  await back.getByText(`Nieuw hier: ${count} ritten.`).waitFor();
  assert.equal(await back.getByRole('switch', { name: /^Ook je instellingen/ }).getAttribute('aria-checked'), 'true', 'on a device without rides');
  await back.getByRole('button', { name: 'Zet ze erbij' }).click();
  await np.getByText(`${count} ritten erbij.`).waitFor();
  await np.locator('.list-row').nth(count - 1).waitFor();
  assert.equal(await np.locator('.list-row').count(), count);
  assert.equal(JSON.parse(await np.evaluate(() => localStorage.getItem('waaier.me'))).name, 'Joris');
  await np.locator('input[type=file]').setInputFiles(await json.path());
  await np.getByRole('dialog', { name: 'Back-up terugzetten' }).getByText('Ze staan hier allemaal al.').waitFor();
  await np.getByRole('button', { name: 'Zet ze erbij' }).click();
  await np.getByText('Er was niets nieuws.').waitFor();
  assert.equal(await np.evaluate(async () => (await (await import('/js/store.js')).rides.all()).length), count);
  // A file made to break the app: a ride whose records are no list, a
  // colour of no kind, a prototype of its own, a workout that is none.
  const one = kept.rides[0];
  const bad = JSON.stringify({ ...kept, rides: [{ ...one, id: one.id + 1, meta: { ...one.meta, records: {}, race: { place: 'x' } } }],
    settings: { me: { color: 'x', name: 'Kwaad' }, workouts: [null] } }).replace('"color":"x"', '"color":"x","__proto__":{"evil":1}');
  await np.locator('input[type=file]').setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from(bad) });
  await np.getByRole('switch', { name: /^Ook je instellingen/ }).click();
  await np.getByRole('button', { name: 'Zet ze erbij' }).click();
  await np.getByText('1 rit erbij.').waitFor();
  await np.locator('.list-row').nth(count).waitFor();
  assert.equal(await np.getByRole('heading', { name: 'Mijn ritten' }).count(), 1, 'My rides still drawn');
  assert.deepEqual(await np.evaluate(async () => {
    const { me } = await import('/js/store.js');
    return [me.name, typeof me.color, Object.getPrototypeOf(me) === Object.prototype, 'evil' in me];
  }), ['Kwaad', 'number', true, false]);
  console.log(`ok  all ${count} rides in one file and as FIT files; back on a device without rides with the settings, and none twice`);
  assert.deepEqual([...j.errors, ...n.errors], []);
} finally {
  await b.close();
  stop();
  fake.close();
  tiles.close();
}
