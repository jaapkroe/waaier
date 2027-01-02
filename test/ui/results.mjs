// Koppelen: Endurain, played in the browser with the server's part (a Go
// test): connect with an address and a key, a ride on the demo trainer
// kept back, a ride sent by itself, sent again. Strava with an app of one's
// own: there and back, a state that is not this device's taken for nothing,
// links of before asked again. The first ride with no note before it.
// After a ride: the FIT file saved and shared, also where sharing
// is refused; Strava by hand when it is not linked, and Garmin.
// intervals.icu, played in the browser: connect, send with a few lines,
// today's bike workout from its calendar. The numbers of a ride,
// an FTP to take, and the rides before: by week, fitness and form, the FTP
// over time, the records. All rides in one file, and back on another device.
// The road on the map: tiles of a tile host played here, through the server.
// A ride alone in the game log: one kept with its route, the route's name
// and the metres, and nothing of power or the body, sent or written; one
// too short to keep not at all.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PORT, demo, launch, pastRides, peek, rider, serve, sleep, tileHost } from './lib.mjs';

const KEY = 'endurain_' + 'k'.repeat(43);
const MINE = 'https://endurain.example.org';
const seen = [];
const jobs = new Map(); // id: [polls left, activity ids]; none: it was there already
const once = new Map(); // Idempotency-Key: job id
// The server and the rider's Endurain behind it, as the app sees them: an
// address that will not do is a 400, a key Endurain does not know a 401.
const endurainHere = (route, req) => {
  const u = new URL(req.url());
  const head = req.headers();
  const at = head['x-endurain'] || '';
  seen.push({ method: req.method(), path: u.pathname, key: head['x-api-key'], at, once: 'waaier-' + u.searchParams.get('id'), body: req.postDataBuffer() });
  const json = (status, o, more = {}) => route.fulfill({ status, contentType: 'application/json', headers: more, body: JSON.stringify(o) });
  if (!/^https:\/\/[a-z0-9.-]+\.[a-z]+$/.test(at)) return json(400, {});
  if (head['x-api-key'] !== KEY) return json(401, { detail: 'Invalid API key' });
  if (u.pathname === '/api/endurain/check') return json(200, { items: [], num_records: 1, next_cursor: null });
  if (u.pathname === '/api/endurain/upload') {
    const key = 'waaier-' + u.searchParams.get('id');
    const again = once.get(key);
    const id = again || `0c0f8e0e-3f0b-4a50-9a58-6a1d0a2d5d1${jobs.size}`;
    if (!again) { jobs.set(id, [1, jobs.size ? [] : ['7c9e6679-7425-40de-944b-e07fc1f90ae7']]); once.set(key, id); }
    return json(202, { id, status: 'queued' }, { 'Retry-After': '1' });
  }
  const job = jobs.get(u.pathname.split('/').pop());
  if (!job) return json(404, {});
  if (job[0]-- > 0) return json(200, { status: 'running' }, { 'Retry-After': '1' });
  json(200, job[1].length ? { status: 'succeeded', activity_ids: job[1] } : { status: 'failed', error_code: 'no_activities_found', activity_ids: [] });
};
const tiles = await tileHost();
const games = mkdtempSync(join(tmpdir(), 'indoor-tourist-games-'));
const stop = await serve({ TILE_URL: tiles.url, TILE_CREDIT: 'CyclOSM' }, ['-games', games]);
// The records of rides: the server's own, of its start, aside.
const logged = () => readdirSync(games).flatMap(f => readFileSync(join(games, f), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)))
  .filter(r => r.t !== 'start');
const b = await launch();
try {
  const r = await rider(b, 'Jaap', { ftp: 250, map: 300 });
  const { page } = r;
  const press = (name, o = {}) => page.getByRole('button', { name, exact: true, ...o }).click();
  await page.context().route('**/api/endurain/**', endurainHere);
  const solos = []; // what the app sent of its rides alone, for the game log
  page.on('request', q => { if (new URL(q.url()).pathname === '/api/solo') solos.push(JSON.parse(q.postData())); });

  // Koppelen, on the home screen: each way out, none linked; Garmin said.
  await page.getByRole('button', { name: /^Apps koppelen/ }).click();
  const links = page.getByRole('dialog', { name: 'Apps koppelen' });
  assert.equal(await links.getByText('Niet gekoppeld').count(), 3);
  await links.getByText('Garmin Connect neemt geen ritten aan van andere apps', { exact: false }).waitFor();
  // Connect: an address that will not do, a wrong key, each told; the right one kept.
  await page.getByRole('button', { name: 'Endurain koppelen' }).click();
  const addr = page.getByLabel('Adres van je Endurain');
  const field = page.getByLabel('API-sleutel');
  await field.fill(KEY);
  await press('Koppel Endurain');
  await page.getByText('Vul het adres van je Endurain in.').waitFor();
  await addr.fill('http://thuis.example.org:8080');
  await press('Koppel Endurain');
  await page.getByText('Dit adres kan Indoor Tourist niet gebruiken.', { exact: false }).waitFor();
  await addr.fill('Endurain.Example.org/');
  assert.equal(await page.getByRole('link', { name: 'Beveiliging in je Endurain' }).getAttribute('href'), `${MINE}/settings/security`);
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
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('waaier.endurain.at'))), MINE);
  assert.ok(seen.every(x => x.at === MINE), 'only to the address that would do');
  assert.equal(await itself.getAttribute('aria-checked'), 'true', 'and so in Koppelen');
  await page.keyboard.press('Escape');
  await page.locator('.home-foot .links', { hasText: 'Endurain' }).waitFor();
  console.log('ok  Endurain connected with its address and a key; an address or a key that will not do is told apart');

  // A short ride on the demo trainer: a test, not training, so it goes
  // nowhere by itself; a tap would send it.
  await demo(page);
  // Too short to keep: nothing to the game log.
  await page.getByRole('button', { name: /^Alleen rijden/ }).click();
  await press('Start');
  await press('Stop');
  await press(/Stop en bewaar/);
  await page.getByText('Te kort om te bewaren.').waitFor();
  await sleep(1000);
  assert.deepEqual([solos, logged()], [[], []], 'a ride too short is not sent, nor written');
  await page.getByRole('button', { name: /^Alleen rijden/ }).click();
  await press('Start');
  while (!(await peek(page, 'app => app.session?.rec.samples.length > 30'))) await sleep(500); // a ride is kept from 30 seconds on
  await press('Stop');
  await press(/Stop en bewaar/);
  await page.getByText('Gereden op de proeftrainer: deze rit gaat niet vanzelf. Met een tik gaat hij wel.').waitFor();
  // Kept: its match and end in the game log, with the route by id and name
  // and the metres; sent and written, no field of power or the body.
  for (let i = 0; logged().length < 2 && i < 50; i++) await sleep(100);
  const [sent] = solos;
  const [match, end] = logged();
  assert.equal(solos.length, 1, 'sent once');
  assert.deepEqual([Object.keys(sent).sort(), Object.keys(sent.plan).sort()], [['m', 'name', 'plan', 'secs'], ['even', 'mode', 'route', 'together']]);
  assert.deepEqual([match.t, match.room, match.opts.route, match.opts.routeName, match.players.map(x => [x.seat, x.name]), end.t, end.match, end.total, end.winner],
    ['match', '', 'groesbeek', 'Nijmegen en de Zevenheuvelen', [[0, 'Jaap']], 'end', match.match, [sent.m], 0]);
  assert.ok(sent.m > 0 && sent.secs >= 30, `${sent.m} m in ${sent.secs} s`);
  const keys = x => (x && typeof x === 'object' ? Object.entries(x).flatMap(([k, v]) => [...(Array.isArray(x) ? [] : [k]), ...keys(v)]) : []);
  assert.deepEqual([...new Set(keys([match, end]))].sort(), ['at', 'device', 'even', 'game', 'ip', 'match', 'mode', 'name', 'opts', 'players', 'room',
    'route', 'routeName', 'seat', 't', 'together', 'total', 'version', 'winner'], 'nothing else written');
  console.log('ok  a ride alone, kept, is in the game log with its route, the route\'s name and the metres, and nothing of power or the body; one too short is not');
  await page.getByRole('button', { name: 'Zet op Endurain', exact: true }).waitFor();
  await sleep(1500);
  assert.equal(seen.filter(x => x.path === '/api/endurain/upload').length, 0, 'not by itself');
  assert.equal(await page.evaluate(async () => (await (await import('/js/store.js')).rides.all())[0].meta.demo), true, 'kept as a demo ride');
  assert.equal(await page.evaluate(async () => (await (await import('/js/store.js')).rides.all())[0].meta.map), 300, 'with the best minute its zones lean on');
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
  await done.waitFor({ timeout: 15000 }).catch(e => { console.log(seen.map(x => [x.method, x.path, x.key?.slice(0, 12)]), r.errors); throw e; });
  assert.equal(await done.getByRole('link', { name: 'bekijk' }).getAttribute('href'), `${MINE}/activity/7c9e6679-7425-40de-944b-e07fc1f90ae7`);
  const up = seen.find(s => s.path === '/api/endurain/upload');
  assert.equal(up.key, KEY);
  assert.equal(up.at, MINE);
  assert.match(up.once, /^waaier-\d+$/);
  assert.equal(up.body.subarray(8, 12).toString(), '.FIT', 'the FIT file');
  const name = await page.locator('h1').textContent();
  assert.ok(up.body.includes(Buffer.from(name + '\0')), `the ride's name "${name}" is in the file`);
  assert.equal(seen.filter(x => x.path === '/api/endurain/upload').length, 1, 'once');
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
  assert.match(file.suggestedFilename(), /^indoor-tourist-\d{4}-\d\d-\d\d-\d{4}\.fit$/);
  const bytes = await (await import('node:fs/promises')).readFile(await file.path());
  assert.equal(bytes.subarray(8, 12).toString(), '.FIT');
  await page.getByText(/^Bewaard als indoor-tourist-/).waitFor();
  // Strava not linked: Strava by hand comes first, the file saved, and its
  // upload page opened. And the way to Koppelen.
  assert.deepEqual(await page.locator('.send > button.btn').allInnerTexts(), ['Zet op Strava', 'Zet op Garmin', 'Apps koppelen'], 'Endurain has it already');
  await page.getByText('Met een tik, of vanzelf, naar Strava, intervals.icu of je Endurain? Dat doe je bij Apps koppelen.').waitFor();
  assert.equal(await page.getByText(/telt bij Garmin niet mee/).count(), 0, 'the line about Garmin is in Koppelen, not after the ride');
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
  await page.getByRole('button', { name: /^Apps koppelen/ }).click();
  await page.getByRole('button', { name: 'intervals.icu koppelen' }).click();
  await page.getByLabel('Atleet-ID').fill(' 12345 ');
  await page.getByLabel('API-sleutel').fill('k'.repeat(24));
  assert.equal(await page.getByRole('switch', { name: /^Elke rit vanzelf naar intervals\.icu/ }).getAttribute('aria-checked'), 'false', 'off until chosen');
  await press('Koppel intervals.icu');
  await page.getByRole('button', { name: 'intervals.icu ontkoppelen' }).waitFor();
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('waaier.intervals'))), { id: 'i12345', key: 'k'.repeat(24) });
  await page.keyboard.press('Escape');
  // The help says so under Who sees what: Workouts fetches today's workout there.
  await page.getByRole('button', { name: 'Hulp en uitleg' }).click();
  await page.getByRole('button', { name: /^Wie ziet wat/ }).click();
  await page.getByText('Je intervals.icu is gekoppeld: Trainingen haalt daar je training van vandaag op.').waitFor();
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  // Not chosen to go by itself: a tap sends it, with its name and a few lines.
  await page.evaluate(async () => { const { rides } = await import('/js/store.js'); (await import('/js/main.js')).app.go('summary', { ride: (await rides.all())[0], fresh: true }); });
  await page.getByText('Met een tik, of vanzelf, naar Strava, intervals.icu of je Endurain? Dat doe je bij Apps koppelen.').waitFor();
  assert.equal(await page.locator('.send button.go').innerText(), 'Zet op intervals.icu', 'a linked one first');
  await press('Zet op intervals.icu');
  const atIcu = page.locator('.done', { hasText: 'Op intervals.icu gezet' });
  await atIcu.waitFor();
  assert.equal(await atIcu.getByRole('link', { name: 'bekijk' }).getAttribute('href'), 'https://intervals.icu/activities/i77');
  const sentIcu = icu.find(x => x.path === '/api/intervals/upload');
  assert.equal(sentIcu.id, 'i12345');
  assert.equal(sentIcu.q.get('name'), name);
  assert.match(sentIcu.q.get('description'), /^.+\. Gemiddeld \d+ W, NP \d+ W, TSS \d+\. Gereden met Indoor Tourist\.$/);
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

  // Strava with an app of one's own: the steps, with this server's name to
  // fill in at Strava; there and back (Strava played here: the server's
  // part is a Go test), the code made into tokens with the app's secret.
  await page.evaluate(async () => (await import('/js/main.js')).app.go('home'));
  await page.getByRole('button', { name: /^Apps koppelen/ }).click();
  await page.getByRole('button', { name: 'Strava koppelen' }).click();
  const sv = page.getByRole('dialog', { name: 'Strava koppelen' });
  await sv.getByText('localhost', { exact: true }).waitFor();
  assert.equal(await sv.getByRole('link', { name: 'je API-instellingen bij Strava' }).getAttribute('href'), 'https://www.strava.com/settings/api');
  await page.getByLabel('Client ID').fill(' 12345 ');
  await page.getByLabel('Client Secret').fill('nope');
  await press('Naar Strava');
  await sv.getByText('Dit lijken geen Client ID en Client Secret van Strava.', { exact: false }).waitFor();
  const SECRET = '5e'.repeat(20);
  const CODE = 'c0de'.repeat(10);
  await page.getByLabel('Client Secret').fill(SECRET);
  // Where the server sends the browser, and Strava's yes, at once: a route
  // sees no request a redirect made.
  let authorize = null;
  await page.context().route('**/api/strava/start?*', async route => {
    const to = new URL((await route.fetch({ maxRedirects: 0 })).headers().location);
    assert.equal(to.origin + to.pathname, 'https://www.strava.com/oauth/authorize');
    authorize = to.searchParams;
    const back = new URL(authorize.get('redirect_uri'));
    back.search = new URLSearchParams({ state: authorize.get('state'), code: CODE, scope: 'read,activity:write' });
    route.fulfill({ status: 302, headers: { Location: back.href } });
  });
  let claimed = null;
  await page.context().route('**/api/strava/claim', (route, req) => {
    claimed = JSON.parse(req.postData());
    route.fulfill({ contentType: 'application/json', body: JSON.stringify({ access: 'a1'.repeat(20), refresh: '0f'.repeat(20), expires: Math.round(Date.now() / 1000) + 3600 }) });
  });
  await press('Naar Strava');
  await page.getByText('Strava is gekoppeld.').waitFor();
  assert.equal(authorize.get('client_id'), '12345');
  assert.equal(authorize.get('approval_prompt'), 'force');
  assert.equal(authorize.get('redirect_uri'), `http://localhost:${PORT}/api/strava/back`);
  assert.deepEqual(claimed, { client: '12345', secret: SECRET, code: CODE });
  assert.equal(new URL(page.url()).hash, '', 'the code out of the address bar at once');
  await page.getByRole('dialog', { name: 'Apps koppelen' }).getByRole('button', { name: 'Strava ontkoppelen' }).waitFor();
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('waaier.strava.app'))), { id: '12345', secret: SECRET });
  await page.keyboard.press('Escape');
  // Back with a state this device did not send: nothing is taken.
  claimed = null;
  await page.evaluate(x => { location.hash = x; }, `code=${'f'.repeat(40)}&state=${'ab'.repeat(32)}&strava=ok`);
  await page.reload();
  await page.getByText('Koppelen met Strava is niet gelukt.').waitFor();
  assert.equal(claimed, null, 'no code claimed');
  assert.equal(await page.evaluate(async () => (await import('/js/strava.js')).linked()), true, 'still linked as it was');
  await page.keyboard.press('Escape');
  // A ride to Strava with a tap, as a virtual ride: it was on a map.
  const strava = [];
  await page.context().route('**/api/strava/**', (route, req) => {
    const u = new URL(req.url());
    strava.push([req.method(), u.pathname, req.headers().authorization]);
    if (u.pathname === '/api/strava/upload') return route.fulfill({ status: 201, contentType: 'application/json', body: '{"id":9,"id_str":"9","activity_id":null}' });
    if (u.pathname === '/api/strava/upload/9') return route.fulfill({ contentType: 'application/json', body: '{"id":9,"activity_id":77}' });
    route.fulfill({ contentType: 'application/json', body: '{}' });
  });
  await page.evaluate(async () => {
    const { rides } = await import('/js/store.js');
    const [ride] = await rides.all();
    ride.samples.forEach(x => { x[6] = 52; x[7] = 5.9; });
    (await import('/js/main.js')).app.go('summary', { ride });
  });
  await press('Zet op Strava');
  const atStrava = page.locator('.done', { hasText: 'Op Strava gezet' });
  await atStrava.waitFor();
  assert.equal(await atStrava.getByRole('link', { name: 'bekijk' }).getAttribute('href'), 'https://www.strava.com/activities/77');
  assert.deepEqual(strava.map(x => x.slice(0, 2).join(' ')), ['POST /api/strava/upload', 'GET /api/strava/upload/9', 'PUT /api/strava/virtual/77']);
  assert.ok(strava.every(x => x[2] === 'Bearer ' + 'a1'.repeat(20)));
  await page.context().unroute('**/api/strava/**');
  console.log('ok  Strava with an app of one\'s own: there and back, the code taken with its state only; a ride sent with a tap');

  // Linked before each rider had an app of their own: tokens of then cannot
  // be renewed, so linking again is asked; an Endurain key of then, of the
  // server's Endurain, waits for its address.
  await page.evaluate(k => {
    localStorage.setItem('waaier.strava', JSON.stringify({ access: 'x'.repeat(40), refresh: 'y'.repeat(40), expires: 1 }));
    localStorage.removeItem('waaier.strava.app');
    localStorage.setItem('waaier.endurain', JSON.stringify(k));
    localStorage.removeItem('waaier.endurain.at');
  }, KEY);
  await page.reload();
  await page.locator('.home-foot .links', { hasText: 'Opnieuw koppelen' }).waitFor();
  assert.equal(await page.evaluate(() => localStorage.getItem('waaier.strava')), null, 'the tokens of then are gone');
  await page.getByRole('button', { name: /^Apps koppelen/ }).click();
  await page.getByText('Koppel opnieuw, nu met je eigen Strava-app').waitFor();
  await page.getByText('Vul het adres van je Endurain in; je sleutel is bewaard').waitFor();
  await page.getByRole('button', { name: 'Endurain koppelen' }).click();
  assert.equal(await page.getByLabel('API-sleutel').inputValue(), KEY);
  await page.getByLabel('Adres van je Endurain').fill(MINE);
  await press('Koppel Endurain');
  await page.getByRole('button', { name: 'Endurain ontkoppelen' }).waitFor();
  await page.keyboard.press('Escape');
  console.log('ok  links of before: Strava asks again, an Endurain key waits for its address');

  // The first ride, with nothing linked and nothing ridden before: straight
  // on to it, alone or in a group, and after an invite into that group; no
  // note of what may be linked comes in between.
  const f = await rider(b, 'Fem', { ftp: 200 });
  await f.page.getByRole('button', { name: /^Alleen rijden/ }).click();
  await f.page.getByRole('dialog', { name: 'Alleen rijden' }).waitFor();
  assert.equal(await f.page.locator('dialog[open]').count(), 1, 'the ride alone, and nothing over it');
  const g = await rider(b, 'Gijs', { ftp: 200 });
  await g.page.getByRole('button', { name: /^Samen rijden/ }).click();
  await g.page.waitForSelector('.code');
  const code = (await g.page.textContent('.code')).trim();
  const inv = await rider(b, 'Ivo', { ftp: 200 }, { path: code });
  await inv.page.waitForSelector('.code');
  await g.page.waitForFunction(async () => (await import('/js/net.js')).net.room?.riders.length === 2);
  assert.equal(await inv.page.locator('dialog[open]').count(), 0, 'into the group, and nothing over it');
  assert.deepEqual([...f.errors, ...g.errors, ...inv.errors], []);
  for (const x of [f, g, inv]) await x.ctx.close();
  console.log('ok  the first ride: straight on to it, alone, in a group and after an invite; no note of what may be linked');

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

  // In French: words of its own, and one full stop after a month cut short.
  const fr = await rider(b, 'Margaux', { ftp: 250, kg: 72 }, { lang: 'fr' });
  const jan = Date.UTC(2026, 0, 2, 12);
  await fr.page.evaluate(async start => {
    const { rides } = await import('/js/store.js');
    const { Recorder, stats } = await import('/js/engine/recorder.js');
    const rec = new Recorder({ start, ftp: 250, kg: 72, name: 'Première' });
    for (let k = 0; k <= 800; k++) { rec.add({ power: 200, cadence: 90, v: 9, d: k * 9 }); rec.samples.at(-1)[0] = k; }
    await rides.put({ id: start, meta: rec.meta, samples: rec.samples, laps: rec.laps, stats: stats(rec.samples, 250) });
    (await import('/js/main.js')).app.go('rides');
  }, jan);
  await fr.page.getByText('7,2 km en 1 sortie').waitFor();
  await fr.page.evaluate(async id => (await import('/js/main.js')).app.go('summary', { ride: await (await import('/js/store.js')).rides.get(id) }), jan);
  assert.equal((await fr.page.locator('.when').innerText()).trim(), 'ven. 2 janv.');
  assert.deepEqual(fr.errors, []);
  await fr.ctx.close();
  console.log('ok  in French: the distance of all rides, and a date with one full stop');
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
  // Each on an axis of its own, with its unit. A moment pointed at: a line
  // across all three, and over them its time and the three values; a
  // finger's moment stays when the finger lifts, the mouse's goes with it.
  const plots = jp.locator('.plots');
  const units = await plots.locator('.vaxis').evaluateAll(xs => xs.map(x => [...x.children].map(s => s.textContent)));
  assert.ok(units.length === 3 && units.every(u => u.length > 0), JSON.stringify(units));
  assert.ok(units[0].every(u => /^\d+ W$/.test(u)) && units[1].every(u => /^\d+ bpm$/.test(u)) && units[2].every(u => /^\d+ rpm$/.test(u)), JSON.stringify(units));
  const read = plots.locator('.readout');
  assert.equal(await read.textContent(), 'Tik of wijs een moment aan voor de waarden');
  await plots.evaluate(e => e.scrollIntoView({ block: 'end' })); // under the map: in sight, for the mouse
  const area = await plots.locator('.area').first().boundingBox();
  const lines = () => plots.locator('.cursor').evaluateAll(xs => xs.map(x => (x.hidden ? null : Math.round(x.getBoundingClientRect().left))));
  const secs = (await stored(vo2)).samples.length;
  const when = async f => {
    const [, m, ss] = /^(\d+):(\d\d)/.exec(await read.innerText());
    assert.ok(Math.abs(m * 60 + Number(ss) - f * secs) <= secs / 160 + 1, `${m}:${ss} at ${f} of ${secs} s`);
  };
  await jp.mouse.move(area.x + area.width / 2, area.y + 30);
  assert.match(await read.innerText(), /^\d+:\d\d\s+\d+ W\s+\d+ bpm\s+\d+ rpm$/);
  await when(0.5);
  const [l1, ...rest] = await lines();
  assert.ok(Math.abs(l1 - (area.x + area.width / 2)) < area.width / 100 && rest.length === 2 && rest.every(x => x === l1), 'one line across all three');
  await jp.mouse.move(area.x + area.width / 2, area.y - 300);
  assert.deepEqual(await lines(), [null, null, null]);
  await jp.touchscreen.tap(area.x + area.width / 4, area.y + 100);
  await when(0.25);
  assert.ok((await lines()).every(x => x != null), 'stays after the tap');
  const efforts = await board('Je beste vermogens').locator('li').allInnerTexts();
  assert.deepEqual(efforts.map(x => x.split(/\s+/)[0] + ' ' + x.split(/\s+/)[1]), ['5 s', '1 min', '5 min', '20 min']);
  // The watts of a row are as wide as they read, so they stand against what follows.
  assert.deepEqual(await board('Je beste vermogens').locator('.nums').evaluateAll(els => els.filter(e => {
    const text = document.createRange();
    text.selectNodeContents(e);
    return e.offsetWidth > text.getBoundingClientRect().width + 2;
  }).map(e => e.textContent)), []);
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
  // The map drawn for the box it has now: a box of a new size is fitted by
  // its ResizeObserver and painted a frame later, with the old tiles till then.
  const drawn = () => jp.waitForFunction(() => {
    const m = document.querySelector('.map.tiled'), r = m.getBoundingClientRect(), v = m.querySelector('svg').viewBox.baseVal;
    return v.width === Math.round(r.width) && v.height === Math.round(r.height);
  });
  // The road on the map's tiles: at the zoom that shows it whole, nothing
  // cut off, the tiles under all of it; at a phone's width and wider.
  const onMap = async () => {
    const map = board('Waar je reed').locator('.map.tiled');
    await map.locator('.tiles img').first().waitFor();
    await drawn();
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
  // Closer with +: the tiles of that zoom, the road twice as large. Dragged
  // with it; closer again with the wheel, round the pointer; and back to
  // the whole road, which hides its button again.
  const map = board('Waar je reed').locator('.map');
  await jp.waitForFunction(w => document.querySelector('.map.tiled')?.getBoundingClientRect().width < w, wide.w);
  await drawn();
  const road = () => map.evaluate(m => {
    const pts = m.querySelector('svg polyline:not(.rim)').getAttribute('points').split(' ').map(p => p.split(',').map(Number));
    return { w: Math.max(...pts.map(p => p[0])) - Math.min(...pts.map(p => p[0])), at: pts[0] };
  });
  const tilesAt = z => jp.waitForFunction(x => [...document.querySelectorAll('.map .tiles img')].every(i => i.getAttribute('src').startsWith(`/api/tiles/${x}/`)), z);
  const whole = await road();
  const all = map.getByRole('button', { name: 'De hele weg' });
  assert.equal(await all.isVisible(), false);
  await map.getByRole('button', { name: 'Dichterbij' }).click();
  await tilesAt(Number(zoom) + 1);
  const closer = await road();
  assert.ok(Math.abs(closer.w / whole.w - 2) < 0.05, `${closer.w} after ${whole.w}`);
  const m = await map.boundingBox();
  await jp.mouse.move(m.x + 100, m.y + 100);
  await jp.mouse.down();
  await jp.mouse.move(m.x + 140, m.y + 70, { steps: 4 });
  await jp.mouse.up();
  await jp.waitForFunction(() => new Promise(r => requestAnimationFrame(r)).then(() => true));
  const dragged = await road();
  assert.deepEqual([Math.round(dragged.at[0] - closer.at[0]), Math.round(dragged.at[1] - closer.at[1])], [40, -30], 'moved with the mouse');
  await jp.mouse.move(m.x + 100, m.y + 100);
  await jp.mouse.wheel(0, -100);
  await tilesAt(Number(zoom) + 2);
  const wheeled = await road();
  assert.ok(Math.abs(wheeled.w / closer.w - 2) < 0.05);
  assert.ok(Math.abs(wheeled.at[0] - 100 - 2 * (dragged.at[0] - 100)) <= 1, 'round the pointer');
  await all.click();
  await tilesAt(Number(zoom));
  assert.deepEqual(await road(), whole);
  assert.equal(await all.isVisible(), false);
  // Through the server: the host was asked as Indoor Tourist, without the rider's
  // address, and the browser asked nothing outside.
  const atZ = tiles.asked.filter(x => x.url.includes(`/${zoom}/`));
  assert.ok(atZ.length >= phone.n && atZ.every(x => /^\/[abc]\//.test(x.url)), tiles.asked.map(x => x.url).join());
  assert.ok(tiles.asked.every(x => /^IndoorTourist\/\S+ \(\+https:\/\/github\.com\/jaapkroe\/waaier\)$/.test(x.head['user-agent']) && !x.head['x-forwarded-for']));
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
  console.log('ok  after a workout: the graphs on a time axis and each on its own, the values of a moment on all three, best efforts with a PR, the intervals against target, zones, the map; IF, TSS and the zones on a tap');

  // How hard it felt, kept with the ride and shown in the list.
  await jp.getByRole('radio', { name: '7', exact: true }).click();
  await jp.getByText('7: erg zwaar.').waitFor();
  for (let i = 0; i < 20 && (await stored(vo2)).meta.rpe !== 7; i++) await sleep(100);
  assert.equal((await stored(vo2)).meta.rpe, 7);
  assert.equal(await jp.getByRole('radio', { name: '7', exact: true }).getAttribute('aria-checked'), 'true');
  console.log('ok  how hard it felt, 1 to 10, kept with the ride');

  // A hard ride: its best 20 minutes say the FTP is higher. Taken, it is said to be set.
  // A test: its target the watts, and the last minute `harder` than that, ERG off.
  const ridden = (name, watts, secs, meta = {}, harder = 0, hr = 0) => jp.evaluate(async ([n, w, t, m, more, beats]) => {
    const { me, rides } = await import('/js/store.js');
    const { Recorder, stats } = await import('/js/engine/recorder.js');
    const rec = new Recorder({ start: Date.now() - t * 1000, ftp: me.ftp, kg: 72, name: n, ...m });
    for (let k = 0; k < t; k++) {
      rec.add({ power: w + (k >= t - 60 ? more : 0), cadence: 90, hr: beats && Math.round(beats - (t - k) / 10), v: 10, d: k * 10, ...(m.test ? { aim: w, step: 1 } : {}) });
      rec.samples.at(-1)[0] = k;
    }
    await rides.put({ id: rec.meta.start, meta: rec.meta, samples: rec.samples, laps: rec.laps, stats: stats(rec.samples, rec.meta.ftp) });
    return rec.meta.start;
  }, [name, watts, secs, meta, harder, hr]);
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
  assert.match(weeks[0], /^\d+ \w+\.?\s+\d+(:\d\d){1,2}\s+[\d.]*\d,\d\s+[\d.]+$/);
  await jp.getByRole('radio', { name: 'Maand' }).click();
  assert.equal(await jp.locator('.sums tbody tr').count(), 6);
  const form = board('Fitheid en vorm');
  assert.match(await form.locator('.stat').nth(2).innerText(), /^[+−]?\d+\nvorm$/);
  await form.getByRole('button', { name: 'Uitleg: Fitheid en vorm' }).click();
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

  // A ramp test ridden as one: its FTP, taken, and then said to be set. Its
  // last minute 110 W harder than the stairs asked counts as the stairs.
  // What it was ridden for stands on top; and the heart rate it went up to,
  // over the maximum the app counted with, is offered as the maximum.
  const rampRide = await ridden('FTP-test (ramp)', 340, 600, { test: true, maxhr: 185, hrEst: true }, 110, 197);
  await jp.evaluate(async () => (await import('/js/main.js')).changeMe({ maxhr: 0, age: 0 }));
  await at(rampRide);
  assert.match(await jp.locator('.page > .board').first().innerText(), /^Je FTP volgens deze test/, 'on top');
  await jp.getByText('Je hartslag kwam tot 197. Je maximum was geschat op 185.').waitFor();
  await jp.getByRole('button', { name: 'Reken voortaan met 197 als maximum' }).click();
  await jp.waitForFunction(() => JSON.parse(localStorage.getItem('waaier.me')).maxhr === 197);
  for (let i = 0; i < 20 && (await stored(rampRide)).meta.maxhr !== 197; i++) await sleep(100);
  assert.deepEqual((({ maxhr, hrEst }) => [maxhr, hrEst])((await stored(rampRide)).meta), [197, false], 'the ride counts with it');
  assert.equal(await jp.getByText('Je hartslag kwam tot 197.').count(), 0, 'taken once');
  await jp.getByText('Je FTP volgens deze test: 255 W.').waitFor();
  await jp.getByText('Dat is 75% van je beste minuut op de trappen, 340 W.').waitFor();
  const was = (await stored(rampRide)).stats;
  await jp.getByRole('button', { name: 'Reken voortaan met 255 W' }).click();
  await jp.getByText('Je FTP staat nu op 255 W.').waitFor();
  assert.equal(JSON.parse(await jp.evaluate(() => localStorage.getItem('waaier.me'))).map, 340, 'and its best minute');
  // Taken, the test counts with the FTP it gave, kept so: its IF, load and zones.
  for (let i = 0; i < 20 && (await stored(rampRide)).meta.ftp !== 255; i++) await sleep(100);
  const now = await stored(rampRide);
  assert.equal(now.meta.ftp, 255);
  assert.equal(now.stats.tss, Math.round((600 * now.stats.np ** 2) / (255 ** 2 * 36)));
  assert.ok(now.stats.tss > was.tss && now.stats.if > was.if, `ridden with 285 W, then: TSS ${was.tss} to ${now.stats.tss}`);
  await jp.getByText('Zones van je FTP, 255 W.').waitFor();
  assert.equal(await jp.locator('.stat', { hasText: 'belasting (TSS)' }).locator('strong').first().innerText(), String(now.stats.tss));
  // The FTP set by hand since: the test no longer offers its own.
  await setFtp(240);
  await jp.getByText('Je FTP staat nu op 240 W.').waitFor();
  await jp.getByText('Je FTP volgens deze test: 255 W.').waitFor();
  assert.equal(await take.count(), 0);
  console.log('ok  a ramp test gives its FTP, of the stairs, taken once and counted with it since; not again once the FTP is set since');

  // Offline, or the server cannot reach the tile host: the road as without
  // tiles, on a device that has none of them yet.
  const off = await rider(b, 'Zonder kaart', { ftp: 250 });
  await off.ctx.route('**/api/tiles/**', r => r.abort());
  const offRide = await pastRides(off.page);
  await off.page.evaluate(async id => { const { rides } = await import('/js/store.js'); (await import('/js/main.js')).app.go('summary', { ride: await rides.get(id) }); }, offRide);
  const bare = off.page.locator('.board', { has: off.page.getByRole('heading', { name: 'Waar je reed', exact: true }) });
  const alone = bare.locator('.map > svg polyline:not(.rim)');
  await alone.waitFor();
  assert.equal(await bare.locator('.map.tiled, .credit, .tiles').count(), 0);
  const across = () => alone.evaluate(l => { const xs = l.getAttribute('points').split(' ').map(p => Number(p.split(',')[0])); return Math.max(...xs) - Math.min(...xs); });
  const before = await across();
  await bare.getByRole('button', { name: 'Dichterbij' }).click();
  await off.page.waitForFunction(([w]) => { const xs = document.querySelector('.map > svg polyline:not(.rim)').getAttribute('points').split(' ').map(p => Number(p.split(',')[0])); return Math.max(...xs) - Math.min(...xs) > w * 1.9; }, [before]);
  assert.deepEqual(off.errors, []);
  await off.ctx.close();
  console.log('ok  the road on the map\'s tiles, whole, at a phone\'s width and wider, with the credit; zoomed, dragged and whole again; '
    + 'through the server, and without them the road alone, zoomed the same way');

  // A ride well above its FTP: no bar cut off, so 260 and 300 W stand as
  // high as they are, and the axis names the height of the highest.
  const k = await rider(b, 'Henk', { ftp: 200, kg: 82 });
  const blocks = [[600, 180], [300, 260], [300, 180], [300, 300], [300, 150]].flatMap(([n, w]) => Array(n).fill(w));
  await k.page.evaluate(async power => {
    const { rides } = await import('/js/store.js');
    const { Recorder, stats } = await import('/js/engine/recorder.js');
    const rec = new Recorder({ start: Date.now() - 1800e3, ftp: 200, kg: 82, name: 'Blokken' });
    power.forEach((w, t) => { rec.add({ power: w, cadence: 90, v: 9, d: t * 9 }); rec.samples.at(-1)[0] = t; });
    const ride = { id: rec.meta.start, meta: rec.meta, samples: rec.samples, laps: rec.laps, stats: stats(rec.samples, 200) };
    await rides.put(ride);
    (await import('/js/main.js')).app.go('summary', { ride });
  }, blocks);
  const tall = k.page.locator('.plots svg.tall rect');
  await tall.first().waitFor();
  const heightsOf = await tall.evaluateAll(rs => rs.map(r => Number(r.getAttribute('height'))));
  const [at260, at300] = [750, 1350].map(t => heightsOf[Math.floor((t / blocks.length) * heightsOf.length)]);
  assert.ok(Math.max(...heightsOf) < 100 && Math.abs(at300 / at260 - 300 / 260) < 0.001, `260 W ${at260}%, 300 W ${at300}% high`);
  const named = await k.page.locator('.plots .vaxis').first().locator('span').evaluateAll(xs => xs.map(x => [x.textContent, parseFloat(x.style.top)]));
  assert.deepEqual(named.map(x => x[0]), ['100 W', '200 W', '300 W'], 'up to the highest');
  assert.ok(Math.abs(named[2][1] - (100 - at300)) < 0.01, '300 W named where the 300 W bar ends');
  assert.deepEqual(k.errors, []);
  await k.ctx.close();
  console.log('ok  the power graph cuts off no bar, and its axis names the highest');

  // VO2max on a best minute of 400 W with an FTP of 265 W: its steps of 115%
  // are 335 W, and they count in zone 5, the colour of their bars in the
  // workout, in the zones and in the graph; not in 6 as 126% of the FTP.
  const v = await rider(b, 'Pieter', { ftp: 265, kg: 72, map: 400 });
  const steps = await v.page.evaluate(async () => {
    const { rides } = await import('/js/store.js');
    const { Recorder, stats } = await import('/js/engine/recorder.js');
    const W = await import('/js/engine/workout.js');
    const w = W.WORKOUTS.find(x => x.id === 'vo2');
    const rec = new Recorder({ start: Date.now() - 3600e3, ftp: 265, kg: 72, name: 'VO2max 5×3', map: 400, reps: W.intervals(w) });
    let t = 0;
    w.steps.forEach((st, i) => {
      for (let k = 0; k < st.s; k++, t++) {
        const aim = W.watts(265, Array.isArray(st.p) ? st.p[0] + ((st.p[1] - st.p[0]) * k) / st.s : st.p, { map: 400 });
        rec.add({ power: aim, cadence: 90, v: 9, d: t * 9, aim, step: i });
        rec.samples.at(-1)[0] = t;
      }
    });
    const ride = { id: rec.meta.start, meta: rec.meta, samples: rec.samples, laps: rec.laps, stats: stats(rec.samples, 265) };
    await rides.put(ride);
    (await import('/js/main.js')).app.go('summary', { ride });
    return { aim: W.watts(265, 1.15, { map: 400 }), zone: W.zone(1.15), at: rec.samples.findIndex(s => s[1] === W.watts(265, 1.15, { map: 400 })), secs: t };
  });
  assert.deepEqual([steps.aim, steps.zone], [335, 5]);
  const inZones = v.page.locator('.board', { has: v.page.getByRole('heading', { name: 'Tijd per zone', exact: true }) });
  assert.match(await inZones.locator('.zones li').nth(4).innerText(), /^5 VO2max\s+15:00\s+\d+%$/);
  assert.match(await inZones.locator('.zones li').nth(5).innerText(), /^6 Anaeroob\s+0:00\s+0%$/);
  await inZones.getByText('Zones van je FTP, 265 W; erboven leunen ze op je beste minuut, 400 W, zoals je doelen.').waitFor();
  const fills = await v.page.locator('.plots svg.tall rect').evaluateAll(rs => rs.map(r => r.style.fill));
  assert.equal(fills[Math.floor(((steps.at + 60) / steps.secs) * fills.length)], 'var(--z5)', 'a 335 W bar in the colour of its step');
  assert.deepEqual(v.errors, []);
  await v.ctx.close();
  console.log('ok  above FTP the zones lean on the best minute as the targets do: a VO2max step on target is zone 5 in its bar, the zones and the graph');

  // A short ride counts for what it was: 38 s and 0.4 km, not 0:00 and 0 km.
  const s = await rider(b, 'Marieke', { ftp: 265, kg: 62 });
  await s.page.evaluate(async () => {
    const { rides } = await import('/js/store.js');
    const { Recorder, stats } = await import('/js/engine/recorder.js');
    const rec = new Recorder({ start: Date.now(), ftp: 265, kg: 62, name: 'NK 2026' });
    for (let t = 0; t < 38; t++) { rec.add({ power: 265, cadence: 90, v: 10.5, d: t * 10.5 }); rec.samples.at(-1)[0] = t; }
    await rides.put({ id: rec.meta.start, meta: rec.meta, samples: rec.samples, laps: rec.laps, stats: stats(rec.samples, 265) });
    (await import('/js/main.js')).app.go('rides');
  });
  const said = s.page.locator('.board p').first();
  await said.waitFor();
  assert.equal(await said.innerText(), '0,4 km in 1 rit. Deze week 0:38, 0,4 km.');
  await s.page.getByRole('radio', { name: 'Verloop' }).click();
  assert.match(await s.page.locator('.sums tbody tr').first().innerText(), /^\d+ \w+\.?\s+0:38\s+0,4\s+10$/);
  assert.deepEqual(s.errors, []);
  await s.ctx.close();
  console.log('ok  a short ride counts in My rides for the time and the distance it was');

  {
  // A ride that just ended: above and below it whether it stays or goes. It is kept already: Save only leaves the page. Deleted, after a
  // question, it is gone, with the times it set in the record book.
  const n = await rider(b, 'Femke', { ftp: 265, kg: 62 });
  const ended = () => n.page.evaluate(async () => {
    const { rides, store } = await import('/js/store.js'), { Recorder, stats } = await import('/js/engine/recorder.js'), { unbook } = await import('/js/session.js');
    const rec = new Recorder({ start: Date.now(), ftp: 265, kg: 62, name: 'Even los' });
    for (let t = 0; t < 90; t++) { rec.add({ power: 180, cadence: 90, v: 9, d: t * 9 }); rec.samples.at(-1)[0] = t; }
    const ride = { id: rec.meta.start, meta: rec.meta, samples: rec.samples, laps: rec.laps, stats: stats(rec.samples, 265) };
    await rides.put(ride);
    store.set('records', { amstel: { secs: 100, at: 2 }, 'amstel:k1': { secs: 50, at: 2 }, huez: { secs: 9, at: 1 } });
    (await import('/js/main.js')).app.go('summary', { ride, fresh: true, undo: () => unbook({ amstel: { secs: 120, at: 1 }, 'amstel:k1': 0 }) });
  });
  const kept = () => n.page.evaluate(async () => (await (await import('/js/store.js')).rides.all()).length), book = () => n.page.evaluate(() => JSON.parse(localStorage.getItem('waaier.records')));
  await ended();
  for (const name of ['Bewaren', 'Verwijderen']) assert.equal(await n.page.getByRole('button', { name, exact: true }).count(), 2, `${name}: above and below`);
  await n.page.getByRole('button', { name: 'Bewaren', exact: true }).first().click();
  await n.page.locator('.home').waitFor();
  assert.equal(await kept(), 1);
  await ended();
  n.page.once('dialog', d => d.dismiss());
  await n.page.getByRole('button', { name: 'Verwijderen', exact: true }).last().click();
  assert.equal(await kept(), 2, 'not when the question is answered with no');
  n.page.once('dialog', d => d.accept());
  await n.page.getByRole('button', { name: 'Verwijderen', exact: true }).last().click();
  await n.page.locator('.home').waitFor();
  assert.deepEqual([await kept(), await book()], [1, { amstel: { secs: 120, at: 1 }, huez: { secs: 9, at: 1 } }]);
  assert.deepEqual(n.errors, []);
  await n.ctx.close();
  console.log('ok  a ride that ended: Save and Delete above and below it; deleted it is gone, and its times out of the record book');
  }

  // All rides in one file, and all as FIT files in a zip; the file back on a
  // device without rides: the rides and the settings; again, none twice.
  await jp.evaluate(async () => (await import('/js/main.js')).app.go('rides'));
  await jp.getByRole('radio', { name: 'Ritten' }).click();
  const count = await jp.evaluate(async () => (await (await import('/js/store.js')).rides.all()).length);
  const [json] = await Promise.all([jp.waitForEvent('download'), jp.getByRole('button', { name: 'Bewaar alles in één bestand' }).click()]);
  assert.match(json.suggestedFilename(), /^indoor-tourist-\d{4}-\d\d-\d\d\.json$/);
  const kept = JSON.parse(await readFile(await json.path(), 'utf8'));
  assert.equal(kept.rides.length, count);
  assert.equal(kept.settings.me.name, 'Joris');
  const [zipped] = await Promise.all([jp.waitForEvent('download'), jp.getByRole('button', { name: 'Alle ritten als FIT (zip)' }).click()]);
  assert.match(zipped.suggestedFilename(), /^indoor-tourist-\d{4}-\d\d-\d\d-fit\.zip$/);
  const z = await readFile(await zipped.path());
  assert.equal(z.readUInt32LE(0), 0x04034b50);
  assert.equal(z.readUInt16LE(z.length - 12), count, 'a FIT file for each ride');
  const n = await rider(b, 'Nieuw', { ftp: 0 });
  const np = n.page;
  await np.evaluate(async () => (await import('/js/main.js')).app.go('rides'));
  await np.getByText('Nog geen ritten.', { exact: false }).waitFor();
  await np.locator('input[type=file]').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"rides":[]}') });
  await np.getByText('Dit is geen back-up van Indoor Tourist.').waitFor();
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
  tiles.close();
  rmSync(games, { recursive: true, force: true });
}
