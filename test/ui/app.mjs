// The web app as the iPhone and the Android app have it in them (app/bundle.mjs,
// docs/apps.md), from another address than the server's, with a pretend
// shell: it starts at once with no server to reach, finds it when the network
// is back, opens a group on it, and shares the server's address; an app too
// old says so. The probe of the real apps (app/probe.js) rides in it. And the
// rides of the iPhone app before come along (app/takeover.js), once and over
// nothing. Under a minute: node test/ui/app.mjs [folder for screenshots]
// On a Mac, INDOOR_TOURIST_UI_BROWSER=webkit: that ride alone, in WebKit on the Mac's
// GPU, as an iPhone has them (.github/workflows/ios.yml).
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { PORT, WEBKIT, launch, serve, skip, world } from './lib.mjs';

const out = process.argv[2];
if (out) mkdirSync(out, { recursive: true });
const dir = mkdtempSync(join(tmpdir(), 'indoor-tourist-app-')), APP = PORT + 1, SITE = `http://localhost:${PORT}`, HERE = `http://127.0.0.1:${APP}`;
execFileSync('node', ['app/bundle.mjs', dir], { env: { ...process.env, APP_SERVER_WAAIER: SITE, APP_BUILD: '7' }, stdio: 'inherit' });
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webp': 'image/webp' };
const shell = createServer((q, r) => {
  const p = new URL(q.url, 'http://x').pathname;
  try {
    const b = p === '/empty' ? '<!doctype html>' : readFileSync(join(dir, p.includes('.') ? p : 'index.html'));
    r.writeHead(200, { 'Content-Type': p === '/empty' ? 'text/html' : MIME[extname(p) || '.html'] || 'application/octet-stream', 'Content-Length': b.length });
    r.end(b);
  } catch { r.writeHead(404); r.end(); }
});
await new Promise(ok => shell.listen(APP, '127.0.0.1', ok));

const b = await launch();
let stop = null;
const errors = [];
async function start(before) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, locale: 'nl-NL', userAgent: 'Mozilla/5.0 (Linux; Android 16; Pixel 9 Build/X; wv) AppleWebKit/537.36 Chrome/144.0 Mobile Safari/537.36 IndoorTourist/1.1' });
  await ctx.addInitScript(() => {
    window.told = [];
    window.indoorTouristPort = { postMessage: text => { const m = JSON.parse(text); window.told.push(m);
      setTimeout(() => window.indoorTouristPort.onmessage({ data: JSON.stringify({ n: m.n, value: m.op === 'available' ? true : null }) })); } };
  });
  await before?.(ctx);
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(e.stack || e.message));
  page.on('console', m => { if (/Content Security Policy|blocked by CORS/.test(m.text()) && !/ERR_FAILED/.test(m.text()) && stop) errors.push(m.text()); });
  await page.goto(`${HERE}/`);
  return page;
}
const note = page => page.locator('#note').innerText();

async function app() {
  // No server yet: at home at once, and riding alone is all there is.
  const page = await start(ctx => ctx.addInitScript(() => { if (!localStorage.getItem('waaier.me')) localStorage.setItem('waaier.me', '{"name":"Ina","ftp":220}'); localStorage.setItem('waaier.rules', '1'); }));
  await page.getByRole('button', { name: /Samen rijden/ }).click();
  await page.getByText('De server is niet bereikbaar. Alleen rijden kan wel.').waitFor();
  assert.ok((await page.locator('.version').innerText()).includes(`Indoor Tourist ${readFileSync('app/version.txt', 'utf8').trim()}`), 'its version');
  assert.equal(await page.evaluate(() => navigator.serviceWorker.controller), null, 'no service worker');
  if (out) await page.screenshot({ path: `${out}/alone.png` });

  // Android's back, from the first moment on: a sheet closes, a screen goes back, and only at home the app may go away.
  const back = () => page.evaluate(() => window.__indoorTourist({ type: 'back' })), sheets = () => page.locator('dialog[open]').count();
  await page.locator('.home .trainer').click();
  assert.equal(await back(), true);
  assert.equal(await sheets(), 0, 'the sheet is closed');
  assert.equal(await back(), false, 'at home');
  await page.getByRole('button', { name: 'Mijn ritten' }).click();
  await page.waitForFunction(() => !document.querySelector('.home'));
  assert.equal(await back(), true);
  await page.locator('.home .trainer').waitFor();
  assert.equal(await back(), false, 'home again');

  // The server is there: found when the network comes back, without a reload.
  stop = await serve({ ORIGINS: HERE, PRIVACY_URL: 'https://example.org/privacy.html' });
  await page.evaluate(() => dispatchEvent(new Event('online')));
  await page.waitForFunction(async () => !(await import('/js/main.js')).app.config.offline);
  await page.getByRole('button', { name: /Samen rijden/ }).click();
  const code = (await page.locator('.invite .code').innerText()).trim();
  assert.match(code, /^[A-Z]{4}$/);
  await page.getByRole('button', { name: 'Deel link' }).click();
  await page.waitForFunction(() => window.told.some(m => m.op === 'share'));
  assert.equal(await page.evaluate(() => window.told.find(m => m.op === 'share').url), `${SITE}/${code}`, 'the server’s address, not the app’s');
  console.log('ok  the app starts without a server, goes back as Android does, finds it when the network is back, opens a group and shares the server’s address');

  // Strava lets a site in by its host: the server's.
  await page.goto(`${HERE}/`);
  await page.getByRole('button', { name: /^Apps koppelen/ }).click();
  await page.getByRole('button', { name: 'Strava koppelen' }).click();
  assert.equal(await page.locator('dialog[open] .copy .literal').innerText(), 'localhost');
  await page.context().close();

  // The licences are read in the page: an app has no other window for them.
  const read = await start();
  await read.getByRole('button', { name: 'Hulp' }).click();
  await read.getByRole('link', { name: 'licenties' }).click();
  await read.locator('.notices', { hasText: 'OpenStreetMap contributors' }).waitFor();
  await read.keyboard.press('Escape');
  // The server's privacy statement, which the app stores want in the app; a page it does not have gets no link.
  assert.equal(await read.getByRole('link', { name: 'Privacyverklaring' }).getAttribute('href'), 'https://example.org/privacy.html');
  assert.equal(await read.getByRole('link', { name: 'Hulp en contact' }).count(), 0);
  await read.context().close();

  // Too old for the server: said at home and at a tap, with where the new one is.
  const old = await start(ctx => ctx.route('**/api/config', async r => { const res = await r.fetch(); await r.fulfill({ response: res, json: { ...(await res.json()), app: '9.0', android: 'https://example.org/indoor-tourist.apk' } }); }));
  const board = old.locator('.board.alert', { hasText: 'Deze app is te oud voor de server' });
  await board.waitFor();
  assert.equal(await board.getByRole('link', { name: 'Haal de nieuwe app' }).getAttribute('href'), 'https://example.org/indoor-tourist.apk');
  await old.getByRole('button', { name: /Samen rijden/ }).click();
  await old.waitForFunction(() => /te oud voor de server/.test(document.getElementById('note').textContent));
  if (out) await old.screenshot({ path: `${out}/old.png` });
  await old.context().close();
  console.log('ok  Strava comes back to the server; an app too old for it says so, with where the new one is');

  // What the iPhone app before kept with the site's address comes along: its
  // settings and rides; what the app has already stays.
  const ctx = await b.newContext();
  const at = await ctx.newPage(), run = (call, arg) => at.evaluate(`(async arg => { ${readFileSync('app/takeover.js', 'utf8')}\nreturn ${call}; })(${JSON.stringify(arg ?? null)})`);
  await at.goto(SITE + '/api/health');
  assert.equal(await run('read()'), '{"kept":{},"rides":[]}', 'nothing yet');
  const before = { kept: { 'waaier.me': '{"name":"Ina"}', 'waaier.strava': '{"access":"x"}' }, rides: [{ id: 1, samples: [[1, 2]] }, { id: 2, samples: [] }] };
  assert.equal(await run('write(arg)', JSON.stringify(before)), 2);
  await at.evaluate(() => localStorage.setItem('else', 'not ours'));
  const text = await run('read()');
  assert.deepEqual(JSON.parse(text), before);
  await at.goto(`${HERE}/empty`);
  await run('write(arg)', JSON.stringify({ kept: { 'waaier.me': '{"name":"Ina, now"}' }, rides: [{ id: 2, samples: [[9]] }] }));
  assert.equal(await run('write(arg)', text), 2);
  assert.deepEqual(JSON.parse(await run('read()')), { kept: { ...before.kept, 'waaier.me': '{"name":"Ina, now"}' }, rides: [before.rides[0], { id: 2, samples: [[9]] }] });
  await at.goto(`${HERE}/`);
  await at.getByRole('button', { name: /Ina, now/ }).waitFor();
  await ctx.close();
  console.log('ok  the rides and settings of the app before come along, over nothing the app has');

}

// The probe of the real apps, here with the pretend shell.
async function ride() {
  if (!world('oosterschelde')) return skip('oosterschelde', 'the ride of the apps’ probe');
  const p = await start();
  await p.evaluate(readFileSync('app/probe.js', 'utf8'));
  const line = p.locator('#probe', { hasText: /probe: (ok|failed)/ });
  await line.waitFor({ timeout: 300000 });
  const said = await line.innerText();
  assert.match(said, /^probe: ok/, said);
  assert.ok(await p.evaluate(() => window.told.some(m => m.op === 'awake' && m.on)), 'the screen stays on');
  if (out) await p.screenshot({ path: `${out}/ride.png` });
  // A file it saves goes to the shell.
  await p.evaluate(async () => (await import('/js/ui.js')).saveFile(new File(['x'], 'a.fit')));
  await p.waitForFunction(() => window.told.some(m => m.op === 'save' && m.files[0].name === 'a.fit' && m.files[0].data === 'eA=='));
  await p.context().close();
  console.log('ok  ' + said);
}

try {
  if (WEBKIT) stop = await serve({ ORIGINS: HERE, PRIVACY_URL: 'https://example.org/privacy.html' });
  else await app();
  await ride();
  assert.deepEqual(errors, []);
} finally {
  await b.close();
  shell.close();
  stop?.();
  rmSync(dir, { recursive: true, force: true });
}
