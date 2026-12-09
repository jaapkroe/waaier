// After a ride: the FIT file saved and shared, also where sharing is refused,
// and Endurain, played by a small server: connect with a key, send, send again.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { demo, launch, rider, serve, sleep } from './lib.mjs';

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
await new Promise(r => fake.listen(18112, '127.0.0.1', r));
const BASE = 'http://127.0.0.1:18112';
const stop = await serve({ ENDURAIN_URL: BASE });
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
  await press('Koppel Endurain');
  await page.getByRole('button', { name: 'Endurain ontkoppelen' }).waitFor();
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('waaier.endurain'))), KEY, 'pasted with a break, kept whole');
  console.log('ok  Endurain connected with a key; a wrong one is told apart');
  await page.keyboard.press('Escape');

  // A short ride, then to Endurain.
  await demo(page);
  await page.getByRole('button', { name: /^Alleen rijden/ }).click();
  await press('Start');
  await sleep(33000); // a ride is kept from 30 seconds on
  await press('Stop');
  await press(/Stop en bewaar/);
  await press('Zet op Endurain');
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
  console.log('ok  a ride sent to Endurain, followed until it is there, with a link to it');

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
  await page.context().route('https://connect.garmin.com/**', r => r.fulfill({ body: 'Garmin' }));
  const [second, garmin] = await Promise.all([page.waitForEvent('download'), page.context().waitForEvent('page'), page.getByRole('button', { name: 'Zet op Garmin' }).click()]);
  assert.equal(second.suggestedFilename(), file.suggestedFilename());
  await garmin.waitForLoadState();
  assert.equal(garmin.url(), 'https://connect.garmin.com/app/import-data');
  await garmin.close();
  const [plain] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Bewaar het FIT-bestand' }).click()]);
  assert.equal(plain.suggestedFilename(), file.suggestedFilename());
  console.log('ok  the FIT file is saved where sharing is refused; Garmin gets the file and its import page');
  assert.deepEqual(r.errors, []);
} finally {
  await b.close();
  stop();
  fake.close();
}
