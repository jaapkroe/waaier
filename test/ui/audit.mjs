// Every screen at six sizes: touch targets of at least 44 px, text contrast
// of at least 4.5 (3 for large text), nothing cut off or wider than the
// screen, and buttons with names. node test/ui/audit.mjs [folder] keeps a
// picture of each screen there.
import { mkdirSync } from 'node:fs';
import { URL as HOME, bakery, demo, gpxFile, launch, pastRides, pieces, peek, rider as anyone, serve, settings, sleep, tileHost } from './lib.mjs';

const out = process.argv[2];
if (out) mkdirSync(out, { recursive: true });
const SIZES = { small: [320, 568], phone: [390, 780], sideways: [740, 360], tablet: [1280, 800], ipad: [1024, 768], ipadAir: [1180, 820] };
const found = new Map();
// All ride the drawn road, also where the 3D worlds are made (make worlds): so it measures the same on every machine, and one without a GPU
// has not a group's worlds to draw meanwhile.
const rider = (b, name, me, o = {}) => anyone(b, name, me, { ...o, before: async ctx => { await ctx.route('**/worlds/*.bin', r => r.fulfill({ status: 404 })); await o.before?.(ctx); } });

const check = () => {
  const bad = [];
  const top = [...document.querySelectorAll('dialog[open]')].pop() || document.body;
  const lum = c => { const [r, g, b] = c.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const rgb = s => { const m = s.match(/[\d.]+/g)?.map(Number) || [0, 0, 0, 0]; return { c: m.slice(0, 3), a: m[3] ?? 1 }; };
  const name = e => `${e.tagName.toLowerCase()}.${e.className || ''} "${(e.getAttribute('aria-label') || e.textContent).trim().slice(0, 30)}"`;
  // The coach's screen scrolls, and so does the list of routes: what lies beyond its edges is not there.
  const box = e => { const r = e.getBoundingClientRect(); const c = e.closest('.cboard, .routes-list')?.getBoundingClientRect(); return c ? { left: r.left, right: r.right, top: Math.max(r.top, c.top), bottom: Math.min(r.bottom, c.bottom), width: r.width } : r; };
  if (document.documentElement.scrollWidth > innerWidth + 1) bad.push('the page is wider than the screen');
  for (const e of top.querySelectorAll('button, a, input:not([hidden]), [role=switch]')) {
    const r = e.getBoundingClientRect();
    if (!r.width || e.closest('[hidden], [inert]')) continue;
    if ((r.width < 44 || r.height < 44) && e.tagName !== 'A' && e.type !== 'range') bad.push(`small target ${Math.round(r.width)}×${Math.round(r.height)} ${name(e)}`);
    if (e.scrollWidth > e.clientWidth + 1 && e.tagName === 'BUTTON' && !e.closest('.tile')) bad.push(`the text does not fit ${name(e)}`);
    for (const c of e.matches('.tile') ? [e.querySelector('.cap')] : []) if (c.getBoundingClientRect().bottom > r.bottom + 1) bad.push(`caption cut off ${name(e)}`);
    // The row of riders scrolls when more ride than fit, and so do what is asked for at the route choice and the coach's tables.
    if ((r.right > innerWidth + 1 || r.left < -1) && !e.closest('.faces, .ask-row, .tm-scroll')) bad.push(`off the screen ${name(e)}`);
    if (!(e.getAttribute('aria-label') || e.textContent.trim() || e.placeholder || e.closest('label'))) bad.push(`no name ${name(e)}`);
    for (const o of top.querySelectorAll('button')) {
      if (o === e || o.contains(e) || e.contains(o) || o.closest('.faces') || e.closest('.faces') || e.closest('.sheet-head, .lobby-go, .sheet-go') || o.closest('.sheet-head, .lobby-go, .sheet-go')
        || o.closest('[inert], .ask-row') || e.closest('.ask-row')) continue;
      const [p, q] = [box(e), box(o)];
      if (q.width && Math.min(p.right, q.right) - Math.max(p.left, q.left) > 2 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 2) bad.push(`${name(e)} overlaps ${name(o)}`);
    }
  }
  for (const e of top.querySelectorAll('.list-row > *')) if (e.getBoundingClientRect().right > e.parentElement.getBoundingClientRect().right + 1) bad.push(`sticks out of its row ${name(e)}`);
  const walk = document.createTreeWalker(top, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const e = walk.currentNode.parentElement;
    if (!walk.currentNode.textContent.trim() || !e.getClientRects().length || e.closest('[aria-hidden=true]:not(.pack), .by, .sr, :disabled, noscript') || getComputedStyle(e).visibility === 'hidden') continue;
    const st = getComputedStyle(e);
    let b = e;
    while (b && rgb(getComputedStyle(b).backgroundColor).a < 0.7) b = b.parentElement;
    const bg = b ? rgb(getComputedStyle(b).backgroundColor).c : [233, 243, 248];
    const [x, y] = [lum(rgb(st.color).c), lum(bg)].sort((p, q) => q - p);
    const size = parseFloat(st.fontSize);
    const ratio = (x + 0.05) / (y + 0.05);
    if (ratio < (size >= 24 || (size >= 18.5 && st.fontWeight >= 700) ? 3 : 4.5)) bad.push(`contrast ${ratio.toFixed(1)} ${name(e)}`);
    const range = document.createRange();
    range.selectNodeContents(walk.currentNode);
    const t = range.getBoundingClientRect();
    for (let c = e; c && c !== top && !c.matches('.tm-scroll'); c = c.parentElement) {
      const cs = getComputedStyle(c);
      if (cs.overflowX === 'hidden' || cs.overflowX === 'clip') { if (t.right > c.getBoundingClientRect().right + 2 && cs.textOverflow !== 'ellipsis') bad.push(`cut off ${name(e)}`); break; }
    }
    if (t.right > innerWidth + 2 && !e.closest('.faces, .ask-row, .tm-scroll')) bad.push(`text off the screen ${name(e)}`);
  }
  return [...new Set(bad)];
};

// The map's tiles from a tile host played here, through the server.
const tiles = await tileHost();
const stop = await serve({ IOS_APP_URL: 'https://testflight.apple.com/join/Tourist1', PRIVACY_URL: 'https://example.org/privacy.html', SUPPORT_URL: 'https://example.org/support.html',
  TILE_URL: tiles.url, TILE_CREDIT: 'CyclOSM' });
// intervals.icu, played in the browser: a workout on today's calendar, and one without steps.
const ZWO = Buffer.from('<workout_file><name>Drempel 2×20</name><workout><Warmup Duration="600" PowerLow="0.5" PowerHigh="0.75"/>'
  + '<SteadyState Duration="1200" Power="0.95"/><SteadyState Duration="300" Power="0.55"/><SteadyState Duration="1200" Power="0.95"/></workout></workout_file>').toString('base64');
const icu = (route, req) => route.fulfill(new URL(req.url()).pathname.endsWith('/today')
  ? { contentType: 'application/json', body: JSON.stringify([{ id: 42, name: 'Drempel 2×20', workout_file_base64: ZWO }, { id: 43, name: 'Rustig' }]) }
  : { status: 200, contentType: 'application/json', body: '{"id":"i7"}' });
const b = await launch();
// The ride has begun: nobody waited for any more, and no count.
const off = p => p.waitForFunction(() => document.querySelector('.count')?.textContent === '' && document.querySelector('.waits')?.hidden, null, { timeout: 90000 });
let errors = [];
for (const [size, [width, height]] of Object.entries(SIZES)) {
  // A club she rides with, under Meedoen on the home screen.
  const r = await rider(b, 'Wilhelmina', { ftp: 260, kg: 75, color: 0, maxhr: 188 }, { width, height, set: { clubs: [{ name: 'wtc-de-waaier', when: { day: 4, min: 1170 } }] } });
  const { page } = r;
  // Each size a home of its own, as one network (an IPv4 /24) names at most
  // five clubs: the server takes the address a proxy on this machine names.
  await r.ctx.setExtraHTTPHeaders({ 'X-Forwarded-For': `10.0.${Object.keys(SIZES).indexOf(size) + 1}.1` });
  page.on('dialog', d => d.accept());
  const look = async (p, screen) => {
    await sleep(350);
    if (out) await p.screenshot({ path: `${out}/${size}-${screen}.png` });
    for (const x of await p.evaluate(check)) found.set(x + ' | ' + screen, [...(found.get(x + ' | ' + screen) || []), size]);
  };
  const see = screen => look(page, screen);
  const tap = (name, o = {}) => page.getByRole('button', { name, ...o }).first().click();
  // What lies over the ride, chosen in the settings on the bike: the size, a look, a part.
  const screen = async (...taps) => { const d = await settings(page, 'Scherm'); for (const [role, name] of taps) await d.getByRole(role, { name }).click(); await page.keyboard.press('Escape'); await d.waitFor({ state: 'detached' }); };
  const big = on => screen(['radio', on ? 'Groot' : 'Normaal']);
  await see('home');
  // The signpost and what is under it, all on the screen: no scrolling to find them.
  if (await page.evaluate(() => [...document.querySelectorAll('.home button')].some(e => e.getBoundingClientRect().bottom > innerHeight + 1))) found.set('below the screen | home', [...(found.get('below the screen | home') || []), size]);
  await tap('NL, Taal'); await see('languages'); await page.keyboard.press('Escape');
  await tap(/Meedoen/); await see('join'); await page.keyboard.press('Escape');
  await page.context().route('**/api/intervals/**', icu);
  // The settings, each of their tabs.
  await tap(/Wilhelmina/); await see('me');
  for (const [tab, screen] of [['Vorm', 'me-body'], ['Rijden', 'me-ride'], ['Beeld', 'me-view'], ['Scherm', 'me-screen']]) {
    await page.getByRole('radio', { name: tab, exact: true }).click(); await see(screen);
    if (screen === 'me-body') { await tap(/^Hartslagzones:/); await see('me-zones'); await page.keyboard.press('Escape'); }
    if (screen === 'me-body') { await tap(/^Uit je laatste ritten/); await see('me-mine'); await page.keyboard.press('Escape'); }
  }
  // What a number of the cycle computer shows, out of the list.
  await tap(/^Getal 4/); await see('me-number'); await page.keyboard.press('Escape');
  // The dashboard of who makes the app: a tree, its sheet, the textures and the sounds.
  await page.keyboard.press('Escape'); await page.evaluate(() => { location.hash = 'review'; });
  await page.locator('.exhibit').first().waitFor(); await see('review'); await page.locator('.exhibit').first().scrollIntoViewIfNeeded();
  await page.locator('.exhibit canvas[data-done]').first().waitFor({ timeout: 60000 }); await see('review-cards');
  await page.locator('.exhibit .name').first().click(); await page.locator('.view[data-done]').waitFor({ timeout: 60000 }); await see('review-look'); await page.keyboard.press('Escape');
  for (const [part, screen] of [['Texturen', 'review-textures'], ['Geluiden', 'review-sounds']]) { await page.getByRole('radio', { name: part, exact: true }).click(); await see(screen); }
  await tap('Terug', { exact: true });
  // Street view: the first time it says what it sends where; then with the steps to a Mapillary token.
  await settings(page, 'Beeld'); await page.getByRole('radio', { name: 'Straatbeeld' }).click(); await see('street-told');
  await tap('Zet het aan'); await see('me-view-street'); await page.getByRole('radio', { name: '3D' }).click();
  await page.keyboard.press('Escape');
  // The help: what the words mean, all of them and one; the trainer, the
  // iPhone app, what goes where.
  await tap('Hulp en uitleg'); await see('help');
  await tap(/^Wat betekent wat/); await see('words'); await page.locator('dialog[open] .pick').last().click(); await see('word');
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  for (const [topic, name] of [[/^Zo begin je/, 'help-start'], [/^Je trainer verbinden/, 'help-trainer'], [/^Op een iPhone of iPad/, 'help-iphone'], [/^Op de fiets/, 'help-ride'],
    [/^Samen rijden/, 'help-together'], [/^Huisregels/, 'help-rules'], [/^Beeld, geluid/, 'help-look'], [/^Je ritten/, 'help-rides'], [/^Wie ziet wat/, 'help-where']]) {
    await page.locator('dialog[open]').getByRole('button', { name: topic }).click(); await see(name); await page.keyboard.press('Escape');
  }
  // What it costs, where a group needs a pass (pass.mjs buys one).
  await page.keyboard.press('Escape'); await peek(page, `app => { app.config.pass = 'x'; }`); await tap('Hulp en uitleg');
  await tap(/^Wat het kost/); await see('help-pass'); await page.keyboard.press('Escape'); await peek(page, 'app => { delete app.config.pass; }');
  await page.keyboard.press('Escape');
  // Koppelen: each way out, Endurain, and intervals.icu linked: its rides
  // go by themselves, its workouts are in the list. Strava with an app of
  // one's own.
  await tap(/^Apps koppelen/); await see('links');
  await tap('Endurain koppelen'); await see('endurain'); await page.keyboard.press('Escape');
  await tap('intervals.icu koppelen'); await see('intervals');
  await page.getByLabel('Atleet-ID').fill('i1'); await page.getByLabel('API-sleutel').fill('k'.repeat(24)); await tap('Koppel intervals.icu');
  await page.getByRole('button', { name: 'intervals.icu ontkoppelen' }).waitFor(); await see('links-linked');
  await tap('Strava koppelen'); await see('strava'); await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  await tap(/Trainer verbinden/); await see('sensors'); await page.keyboard.press('Escape');
  await demo(page);
  // Alone up the Alpe, in its 3D world, with the meter.
  await page.evaluate(() => { localStorage.setItem('waaier.solo', JSON.stringify({ plan: { mode: 'ride', route: 'huez', even: true, together: false, bots: 2 }, road: null })); localStorage.setItem('waaier.world3d', 'true'); localStorage.setItem('waaier.resources', 'true'); });
  await tap(/Alleen rijden/); await see('solo');
  // Where one starts exploring.
  await page.getByRole('radio', { name: 'Verkennen' }).click(); await page.getByRole('button', { name: /waar deze route begint/ }).click();
  await page.getByRole('button', { name: 'Begin hier' }).waitFor(); await sleep(500); await see('start'); await tap('Alle startpunten'); await sleep(300); await see('start-all'); await page.keyboard.press('Escape');
  await page.getByRole('radio', { name: 'Training' }).click();
  await tap(/Wijzig/); await see('workouts');
  // A plan of a few weeks, and the next of it ready in the list.
  await tap(/^Volg een schema/); await see('plans'); await tap('Begin met dit schema'); await see('workouts-plan');
  await tap(/Maak je eigen/); await see('editor'); await page.getByRole('button', { name: 'Warming-up', exact: true }).click(); await tap('Meer opties'); await tap('Trappen: meer'); await tap('Hartslag: meer'); await tap(/^Duur \d/); await see('editor-ramp'); for (let i = 0; i < 3; i++) await page.keyboard.press('Escape'); // the number, the editor, the list
 
  await page.getByRole('button', { name: /Wijzig/ }).nth(1).click(); await see('routes');
  // Choosing a route: a choice open, the route shown, the globe, tonight, one's own.
  { const sheet = page.getByRole('dialog', { name: 'Kies een route' }), view = v => sheet.getByRole('radio', { name: v, exact: true }).click();
    await sheet.getByRole('button', { name: /^Zwaarte/ }).click(); await see('routes-asked'); await sheet.locator('.menu').getByRole('radio', { name: /^Alles/ }).click();
    await sheet.locator('[data-id=groesbeek] button.about').click(); await see('routes-one');
    if (await sheet.locator('.veil:not([hidden])').isVisible()) await page.keyboard.press('Escape');
    for (const [v, name] of [['Wereld', 'world'], ['Vanavond', 'tonight'], ['Eigen', 'own']]) { await view(v); await sleep(300); await see('routes-' + name); } }
  await page.keyboard.press('Escape');
  // The weather, with the route, and a wind: its arrow then is over the profile.
  await tap(/Seizoen, tijd, weer en wind/); await page.getByRole('radio', { name: '5', exact: true }).click(); await see('sky'); await page.keyboard.press('Escape');
  await tap('Start', { exact: true }); await off(page); await sleep(1500); await see('solo-training');
  await settings(page, 'Vorm'); await see('ride-settings-body'); await tap(/^Training 100%: wat is dat/); await see('level'); await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  await big(true); await see('solo-training-big');
  await screen(['radio', 'Donker']); await see('solo-training-big-dark'); await big(false); await see('solo-training-dark');
  await screen(['radio', 'Licht'], ['switch', /^Training/], ['switch', /^Fietscomputer/]); await see('solo-training-off'); await screen(['switch', /^Training/], ['switch', /^Fietscomputer/]);
  await tap('Doelen'); await page.getByRole('radio', { name: 'Hartslag' }).click(); await see('targets'); await page.keyboard.press('Escape');
  // The same sheet on the way: without what cannot be chosen then.
  await tap('Instellingen', { exact: true }); await see('ride-settings'); await settings(page, 'Rijden'); await see('ride-settings-ride'); await page.keyboard.press('Escape');
  await tap('Stop', { exact: true }); await see('stop');
  // Deleted: whether it reached the 30 s a kept ride needs depends on how fast this computer draws.
  await tap('Stop en verwijder de rit'); await see('stop-delete'); await tap('Ja, verwijder de rit'); await sleep(300);
  await tap(/Mijn ritten/); await see('rides'); await tap('Terug');
  // A race alone up the Alpe against the company: the box on the bike, and
  // after it the result, the climbs, the times and what it earned.
  await tap(/Alleen rijden/); await page.getByRole('radio', { name: 'Route rijden' }).click(); await tap('Finish: meer');
  // The group's choices in a sheet of their own: two more of the company; a pace of their own, and back to mine.
  await tap(/Wie er meerijdt/); await tap('Computerrijders: meer'); await tap('Computerrijders: meer'); await see('solo-group');
  await page.getByRole('radio', { name: /^Een eigen tempo/ }).click(); await see('solo-group-pace');
  await page.getByRole('radio', { name: /^Zoals jij/ }).click(); await page.keyboard.press('Escape'); await see('solo-race');
  // Before the start, as on a phone that still makes its world; and then off.
  await tap('Start', { exact: true });
  await page.evaluate(async () => { const { app } = await import('/js/main.js'), s = app.session; s.there = () => {}; s.local.clock.at = Date.now() + 63000; });
  await page.locator('.waits').waitFor(); await see('solo-race-waits');
  await page.locator('.waits').getByRole('button', { name: 'Start nu' }).click();
  await page.locator('.race strong').waitFor({ timeout: 20000 }); await see('solo-race-ride');
  await big(true); await see('solo-race-big'); await big(false);
  await screen(['radio', 'Doorzichtig'], ['switch', /^Renners/]); await see('solo-race-clear'); await screen(['radio', 'Donker'], ['switch', /^Renners/]); await see('solo-race-dark');
  await screen(['radio', 'Licht']);
  // The flag at its fullest: the finish, with a lap and the sprint on the same line.
  await page.evaluate(async () => (await import('/js/main.js')).app.session.news.push({ id: 'lap', secs: 3605, was: 3700, pr: true }, { id: 's', secs: 70, was: 65 }, { id: 'fin', secs: 3605, was: 3500 }));
  await page.locator('.moment.show').waitFor(); await see('solo-race-flag');
  await tap('Zen', { exact: true }); await see('solo-race-zen'); await tap('Zen', { exact: true });
  // The map in the corner, on its tiles: on and off in the settings.
  const corner = () => screen(['switch', /^Kaart in de hoek/]);
  await corner(); await page.locator('.corner .tiles img').first().waitFor(); await sleep(500); await see('solo-race-map'); await corner();
  await page.evaluate(async () => {
    const { app } = await import('/js/main.js');
    const s = app.session;
    const { samples } = s.rec;
    for (let i = 0; !samples.length && i < 100; i++) await new Promise(r => setTimeout(r, 100));
    while (samples.length < 40) samples.push([...samples.at(-1)]);
    // Times as if it was ridden, not by the demo trainer: in, a climb, a record beaten.
    Object.defineProperty(s.rec.meta, 'demo', { get() {}, set() {}, enumerable: false });
    s.times = { fin: 3605, k1: 3100, s: 70 };
    s.records.push({ id: 'k1', secs: 3100, was: 3200, pr: true }, { id: 's', secs: 70, was: 0, pr: false }, { id: 'fin', secs: 3605, was: 3500, pr: false });
    s.local.riders.slice(1).forEach((r, i) => { r.times = { fin: 3600 + i * 40, k1: 3090 + i * 30, s: 72 }; });
  });
  await tap('Stop', { exact: true }); await tap(/Stop en bewaar/); await page.locator('.places').first().waitFor(); await page.locator('.badges').waitFor(); await see('summary-race');
  await tap('Terug'); await tap(/Mijn ritten/); await page.locator('.badges').waitFor(); await see('rides-race'); await tap('Terug');
  // Exploring, over two roads that cross, made here: the ride of who has no 3D world.
  await page.evaluate(async () => {
    const { app } = await import('/js/main.js'), { Explorer, graphOf } = await import('/js/engine/explore.js');
    const near = { x0: -4000, y1: 4000, w: 800, h: 800, cell: 10, at: () => 10 }, roads = [['tertiary', 'paved', [[0, -3900], [0, 700], [0, 3900]]], ['residential', 'paved', [[-3900, 700], [0, 700], [3900, 700]]]];
    const x = new Explorer(graphOf({ lat0: 52, lon0: 6, near, roads }), { lat: 52, lon: 6, dir: 0, name: 'Nijmegen en de Zevenheuvelen' });
    app.start(true, { mode: 'explore', route: 'crossing' }, x.route, x);
  });
  await off(page); await page.waitForFunction(() => /\d+ m$/.test(document.querySelector('.turns .left')?.textContent)); await tap(/^Links over/); await page.waitForFunction(() => /linksaf/.test(document.querySelector('.shelter').textContent)); await see('solo-explore');
  await big(true); await see('solo-explore-big'); await big(false);
  await page.evaluate(async () => (await import('/js/main.js')).app.finish({ drop: true }));
  // The numbers of a workout, a word explained, and the rides before: by
  // week, fitness and form explained, the FTP over time, the records.
  const vo2 = await pastRides(page);
  await page.evaluate(async () => (await import('/js/main.js')).relearn());
  await settings(page, 'Vorm'); await tap(/^Uit je laatste ritten: \d+ W/); await see('me-mine-rides'); await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  await page.evaluate(async id => { const { rides } = await import('/js/store.js'); (await import('/js/main.js')).app.go('summary', { ride: await rides.get(id) }); }, vo2);
  await page.locator('.map.tiled .tiles img').first().waitFor();
  await page.waitForFunction(() => [...document.querySelectorAll('.map .tiles img')].every(i => i.complete)); await see('summary-workout');
  await tap(/belasting \(TSS\)/); await see('explain'); await page.keyboard.press('Escape');
  await tap('Terug'); await page.getByRole('radio', { name: 'Verloop' }).click(); await see('rides-progress');
  await tap('Uitleg: Fitheid en vorm'); await see('load'); await page.keyboard.press('Escape');
  await page.getByRole('radio', { name: 'Records' }).click(); await see('rides-records');
  await page.getByRole('radio', { name: 'Ritten' }).click();
  // A backup put back: what is in it, and what is new here.
  const kept = await page.evaluate(async () => {
    const { backup } = await import('/js/engine/backup.js'); const { rides } = await import('/js/store.js');
    return JSON.stringify(backup((await rides.all()).slice(0, 3).map(r => ({ ...r, id: r.id + 1 })), { lang: 'nl' }));
  });
  await page.locator('input[type=file]').setInputFiles({ name: 'waaier.json', mimeType: 'application/json', buffer: Buffer.from(kept) });
  await page.getByRole('dialog', { name: 'Back-up terugzetten' }).waitFor(); await see('restore'); await page.keyboard.press('Escape');
  await tap('Terug');
  await tap(/Samen rijden/); await page.waitForSelector('.code');
  const code = (await page.textContent('.code')).trim();
  const friends = [];
  for (const n of ['Christiaan', 'Bo', 'Marieke', 'Johannes']) friends.push(await rider(b, n, { ftp: 220, color: friends.length + 2 }, { path: code, width: 320, height: 300 }));
  await page.waitForFunction(() => document.querySelectorAll('.rider').length === 5);
  await see('lobby');
  // As a group explores: by its plan, as this page is in 2D.
  const plan = x => page.evaluate(async x => { const { net } = await import('/js/net.js'); net.send({ t: 'plan', plan: { ...net.room.plan, ...x } }); }, x);
  await plan({ mode: 'explore', even: false, together: true }); await page.getByText(/kiest onderweg de afslagen/).waitFor(); await see('lobby-explore');
  await plan({ mode: 'ride', even: true, together: false }); await page.getByText('FTP %-niveau').first().waitFor();
  // Who joins: what the host chose, each with its ?; on the bike later, the
  // others' tiles to tap for what their % is.
  const joined = friends[1].page;
  await joined.setViewportSize({ width, height }); await look(joined, 'lobby-joined');
  // The group made the club's: its name, and when it rides.
  await tap('Maak er een vaste clublink van'); await page.getByRole('textbox', { name: 'Naam van de club' }).fill('club-' + size); await see('club');
  await tap('Maak de link'); await page.waitForSelector('.code.club');
  await tap('Kies een vaste tijd'); await see('when'); await tap('Bewaar');
  await tap('Rij mee met een andere groep'); await see('follow'); await page.keyboard.press('Escape');
  // Open: under Meedoen on the next size's home screen.
  await page.getByRole('switch', { name: /Open rit/ }).click();
  await page.getByRole('button', { name: 'In je agenda' }).waitFor(); await see('club-lobby');
  // Her phone as a second screen, beside her laptop.
  await tap('Telefoon als tweede scherm'); await page.locator('dialog .link-text').waitFor(); await see('mate-sheet');
  const link = new URL(await page.textContent('dialog .link-text')); await page.keyboard.press('Escape');
  const mate = await rider(b, 'Wilhelmina', { ftp: 260, color: 0 }, { path: link.pathname.slice(1) + link.search, width, height });
  await mate.page.getByRole('heading', { name: 'Tweede scherm' }).waitFor(); await look(mate.page, 'mate');
  // What the host can do about a rider: the roles, the place, out.
  await page.locator('.rider', { hasText: 'Christiaan' }).click(); await see('seat');
  await tap('Blokkeren of melden'); await see('person'); await tap('Blokkeren'); await page.locator('.rider', { hasText: 'Geblokkeerd' }).click();
  await tap('Blokkeren of melden'); await tap('Opheffen'); await page.locator('.rider', { hasText: 'Christiaan' }).click();
  await tap('Uit de groep zetten'); await see('kick'); await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  // A screen gone: its rider, on another, asks for the place, and the host says yes.
  await friends[3].ctx.close();
  await page.waitForFunction(() => document.querySelectorAll('.rider.away').length === 1);
  const again = await rider(b, 'Johannes', { ftp: 220, color: 5 }, { path: code, width, height });
  const asks = again.page.getByRole('dialog', { name: 'Reed je al mee?' });
  await asks.waitFor(); await look(again.page, 'away');
  await asks.getByRole('button', { name: 'Johannes', exact: true }).click();
  await again.page.getByRole('dialog', { name: 'Even wachten' }).waitFor(); await look(again.page, 'wait');
  await page.getByRole('dialog', { name: 'Verder op een ander scherm?' }).waitFor(); await see('ask');
  await tap('Ja, dat is Johannes'); await again.page.waitForSelector('.lobby');
  friends[3] = again;
  // Two in the call, and the safety code they compare; then off again.
  await tap(/Bel mee/); await friends[0].page.getByRole('button', { name: /Bel mee/ }).click();
  await page.getByRole('button', { name: 'Vergelijk de veiligheidscode' }).waitFor({ timeout: 20000 });
  await tap('Vergelijk de veiligheidscode'); await page.locator('dialog .safety').waitFor(); await see('safety'); await page.keyboard.press('Escape');
  await tap('Groep verlaten'); await see('leave'); await tap('Blijf in de groep en het gesprek');
  await tap('Ophangen'); await friends[0].page.getByRole('button', { name: 'Ophangen' }).click();
  await page.getByRole('radio', { name: 'Training' }).click(); await sleep(200);
  await tap(/Wijzig/); await tap(/^Sweetspot 3×10/);
  // The start waits for who has no road yet: for the host here, as on a phone that still makes its world.
  await page.evaluate(async () => { const { Session } = await import('/js/session.js'); Session.prototype.there = () => {}; });
  await tap(/Start de rit/); await page.locator('.waits').waitFor(); await see('group-waits');
  await page.locator('.waits').getByRole('button', { name: 'Start nu' }).click(); await off(page); await sleep(2000); await see('group-coach');
  await look(mate.page, 'mate-ride');
  await tap('Niveau van Christiaan aanpassen'); await see('ride-rider'); await page.keyboard.press('Escape');
  // The first interval, its count; the rest after it, the count of those
  // done and my average.
  await tap('Volgende stap'); await page.locator('.rep:not(.off)').waitFor({ timeout: 10000 }); await see('group-coach-interval');
  // A second Next within a second is the same tap (ride.js): this one comes later.
  await sleep(1100); await tap('Volgende stap'); await page.locator('.rep.off').waitFor({ timeout: 10000 });
  await page.locator('.step .avg').waitFor({ timeout: 10000, state: 'attached' }); await see('group-coach-rest');
  await look(joined, 'group-rider');
  await joined.getByRole('button', { name: 'Wilhelmina: duim omhoog, beeld en meer' }).click();
  await joined.getByRole('button', { name: 'Uitleg: % van je FTP' }).click(); await look(joined, 'tile-pct');
  await joined.keyboard.press('Escape'); await joined.keyboard.press('Escape');
  // In the ride, someone asks for the place of one who is away: no sheet, the tile says it.
  await friends[2].ctx.close();
  await page.waitForSelector('.faces .tile.away');
  const asker = await rider(b, 'Marieke', { ftp: 220, color: 4 }, { path: code, width: 320, height: 300 });
  await asker.page.getByRole('dialog', { name: 'Reed je al mee?' }).getByRole('button', { name: 'Marieke', exact: true }).click();
  await page.waitForSelector('.faces .tile.asked'); await see('ride-ask');
  await page.locator('.faces .tile.asked').click(); await see('ride-ask-sheet');
  await page.locator('dialog[open]').getByRole('button', { name: 'Nee', exact: true }).click();
  friends[2] = asker;
  // The coach's screen, her word big on every screen, the messages; a
  // rider's own level, and another rider's tile.
  const jo = friends[3].page;
  await tap('Coachscherm'); await see('coach-board');
  for (const [name, shot] of [['Grafieken', 'graphs'], ['Cijfers', 'numbers'], ['Intervallen', 'intervals'], ['Nu', '']]) {
    await page.locator('.cb-views').getByRole('radio', { name }).click();
    if (shot) await see('coach-' + shot);
    if (shot === 'graphs') for (const [k, as] of [['Hartslag', 'heart'], ['Stamina', 'stamina'], ['Curve', 'curve']]) {
      await page.locator('.tm-pick').getByRole('radio', { name: k }).click(); await see('coach-' + as);
    }
  }
  await tap('Aan iedereen'); await see('say'); await tap('Sprint!');
  await jo.locator('.shout.show').waitFor(); await look(jo, 'shout');
  await tap('Rijscherm');
  await tap('Berichten'); await see('chat'); await page.keyboard.press('Escape');
  await settings(jo, 'Vorm'); await jo.getByRole('button', { name: 'Mijn eigen niveau: meer' }).waitFor(); await look(jo, 'ride-own'); await jo.keyboard.press('Escape');
  await jo.locator('.faces .tile[aria-label^="Wilhelmina"]').click(); await look(jo, 'rider-bits'); await jo.keyboard.press('Escape');
  // After the ride, the group's numbers side by side; and who leads, for the others.
  await page.evaluate(async () => { const { app } = await import('/js/main.js'); const { samples } = app.session.rec; while (!samples.length) await new Promise(r => setTimeout(r, 200)); while (samples.length < 40) samples.push([...samples.at(-1)]); });
  await tap('Stop', { exact: true }); await tap('Stop de rit voor iedereen');
  await tap('De groep na de rit'); await page.locator('dialog .gsum').first().waitFor(); await see('group-after');
  await page.locator('dialog .cb-views').getByRole('radio', { name: 'Cijfers' }).click(); await see('group-after-numbers'); await page.keyboard.press('Escape');
  // (Who rode for half a minute by then, on a slow machine, has a ride of their own to see first.)
  const lobby = jo.locator('.lobby'), back = jo.getByRole('button', { name: 'Terug', exact: true });
  await lobby.or(back).first().waitFor();
  if (!(await lobby.count())) await back.click();
  await lobby.waitFor(); await jo.getByRole('button', { name: /Geen coach/ }).click(); await look(jo, 'lead');
  // One put out, and who may come back.
  await tap('Terug'); await page.waitForSelector('.lobby');
  await page.locator('.rider', { hasText: 'Christiaan' }).click(); await tap('Uit de groep zetten'); await tap('Ja, zet Christiaan eruit');
  await page.getByRole('button', { name: 'Christiaan mag terug' }).waitFor(); await see('out');
  errors = errors.concat(r.errors, mate.errors, ...friends.map(f => f.errors));
  for (const f of [...friends, mate, r]) await f.ctx.close();

  // Safari on an iPhone: no Bluetooth, the app step by step; or, where
  // the server has no link to it, what to do.
  for (const link of [true, false]) {
    const ctx = await b.newContext({ viewport: { width, height }, deviceScaleFactor: 1, hasTouch: true, locale: 'nl',
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1' });
    await ctx.addInitScript(() => { Object.defineProperty(navigator, 'bluetooth', { value: undefined }); localStorage.setItem('waaier.me', '{"name":"Ina","ftp":200}'); });
    const ip = await ctx.newPage();
    ip.on('pageerror', e => errors.push(`iPhone: ${e.message}`));
    await ip.goto(HOME);
    await ip.waitForFunction(async () => (await import('/js/main.js')).app.config.version !== undefined);
    if (!link) await ip.evaluate(async () => { (await import('/js/main.js')).app.config.ios = ''; });
    await ip.getByRole('button', { name: /Trainer verbinden/ }).click(); await look(ip, link ? 'sensors-iphone' : 'sensors-iphone-nolink');
    if (link) { await ip.getByRole('button', { name: /Stap voor stap/ }).click(); await look(ip, 'testflight'); }
    await ctx.close();
  }

  // A route of one's own whose world the server bakes, played (bakery):
  // under the route how far it is, then done with its numbers; in a race
  // with company, the ride's slim bar.
  const w = bakery();
  const g = await rider(b, 'Ina', { ftp: 250 }, { width, height, before: w.serve,
    set: { solo: { plan: { mode: 'ride', route: 'groesbeek', even: true, together: false, bots: 3 }, road: null, v: 2 } } });
  const gp = g.page;
  const own = async (name, lat0) => {
    await gp.getByRole('button', { name: /Wijzig/ }).first().click();
    const tab = gp.getByRole('radio', { name: 'Eigen' });
    if ((await tab.getAttribute('aria-checked')) !== 'true') await tab.click();
    await gp.locator('dialog[open] input[type=file]').setInputFiles({ name: 'route.gpx', mimeType: 'application/gpx+xml', buffer: Buffer.from(gpxFile(name, lat0)) });
  };
  await demo(gp);
  await gp.getByRole('button', { name: /Alleen rijden/ }).click();
  w.next = { state: 'baking', piece: 2, pieces: 3, index: pieces(3, 1) };
  await own('Heuvelrondje', 51.8);
  await gp.locator('dialog[open] .bake[role=progressbar]').waitFor(); await look(gp, 'bake-lobby');
  w.said.set(w.posts.at(-1).key, { state: 'done', pieces: 3, index: pieces(3, 3), stats: { secs: 21, cpu: 11, mb: 72, peakMB: 195, worldKB: 726 } });
  await gp.getByText('Route klaar').waitFor(); await look(gp, 'bake-done');
  w.next = { state: 'baking', piece: 1, pieces: 4, index: pieces(4) };
  await own('Rondje E', 52.2);
  await gp.getByRole('button', { name: 'Finish: meer' }).click();
  await gp.getByRole('button', { name: 'Start', exact: true }).click();
  await gp.locator('.race strong').waitFor({ timeout: 10000 }); await gp.locator('.bake-bar').waitFor(); await look(gp, 'bake-ride');
  errors = errors.concat(g.errors);
  await g.ctx.close();

  // The first time: the questions, once. Then the FTP test alone, on the
  // route's resistance with a virtual gear, and what it gave.
  const n = await rider(b, '', { ftp: 0, erg: false }, { width, height });
  const np = n.page;
  const press = (name, o = {}) => np.getByRole('button', { name, ...o }).first().click();
  await demo(np);
  await press(/Alleen rijden/); await look(np, 'first');
  await press('Uitleg: FTP', { exact: true }); await look(np, 'first-ftp'); await np.keyboard.press('Escape');
  await np.getByRole('radio', { name: /^Ik weet mijn FTP/ }).click(); await look(np, 'first-own');
  await np.getByRole('radio', { name: /^Af en toe/ }).click();
  await np.getByPlaceholder('Je naam').fill('Nieuw');
  await press('Verder');
  await np.getByRole('radio', { name: 'Training' }).click();
  await np.locator('dialog button.pick').first().click();
  await press(/^FTP-test/); await look(np, 'solo-test');
  await press('Start', { exact: true }); await off(np);
  await press('Volgende stap'); await np.getByRole('button', { name: 'Ik kan niet meer' }).waitFor({ timeout: 10000 }); await look(np, 'ride-test');
  // Kept from 30 seconds on: these few made more, once there is one.
  await np.evaluate(async () => {
    const { app } = await import('/js/main.js'); const { samples } = app.session.rec;
    for (let i = 0; !samples.length && i < 100; i++) await new Promise(r => setTimeout(r, 100)); // a slow machine: the first one
    while (samples.length < 40) samples.push([...samples.at(-1)]);
  });
  await press('Ik kan niet meer');
  await press('Stop', { exact: true }); await press(/Stop en bewaar/); await np.getByText('Geen FTP uit deze test.').waitFor(); await look(np, 'summary-test');
  errors = errors.concat(n.errors);
  await n.ctx.close();
}
await b.close();
stop();
tiles.close();
for (const [x, sizes] of found) console.log(`${x} (${sizes.join(', ')})`);
console.log(`${found.size} findings, ${errors.length} errors`, errors.slice(0, 3));
process.exitCode = found.size || errors.length ? 1 : 0;
