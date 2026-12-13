// What group.mjs leaves out: a GPX file of one's own, a late rider, the app
// reloaded during a ride, a ride alone with a workout that waits. About a minute.
import assert from 'node:assert/strict';
import { demo, launch, peek, rider, serve, sleep } from './lib.mjs';

const stop = await serve();
const b = await launch();
const all = [];
const until = async (what, fn, ms = 20000) => { for (const t0 = Date.now(); Date.now() - t0 < ms; await sleep(150)) if (await fn().catch(() => false)) return; throw new Error('never: ' + what); };
const gpx = `<gpx><trk><name>Mijn rondje</name><trkseg>${Array.from({ length: 200 }, (_, i) => `<trkpt lat="${51.8 + i * 0.0002}" lon="5.9"><ele>${10 + i * 0.6}</ele></trkpt>`).join('')}</trkseg></trk></gpx>`;
try {
  const a = await rider(b, '', { ftp: 0 });
  all.push(a);
  a.page.on('dialog', d => d.accept());
  await a.page.getByRole('button', { name: /Samen rijden/ }).click();
  await a.page.getByPlaceholder('Je naam').fill('Jaap');
  // The FTP: one number, a guess from the weight until it is set.
  await a.page.getByRole('button', { name: 'FTP: meer' }).click();
  assert.equal(await a.page.evaluate(() => JSON.parse(localStorage.getItem('waaier.me')).ftp), 185, '2.4 W/kg of 75 kg, and 5 more');
  await a.page.getByRole('button', { name: 'Verder' }).click();
  const code = (await a.page.textContent('.code')).trim();
  await demo(a.page);
  await a.page.getByRole('button', { name: /Wijzig/ }).click();
  await a.page.locator('input[type=file]').setInputFiles({ name: 'x.gpx', mimeType: 'application/gpx+xml', buffer: Buffer.from(gpx) });
  await until('the route', () => peek(a.page, '(app, net) => net.route?.name === "Mijn rondje" && net.room.plan.route === "gpx"'));
  await a.page.getByRole('button', { name: /Start de rit/ }).click();
  await until('riding', () => peek(a.page, '(app) => app.session.ride.d > 90'), 40000);
  const c = await rider(b, 'Laat', { ftp: 200 }, { path: code });
  all.push(c);
  await demo(c.page);
  await until('the late one is in the group, on the same road', () => peek(c.page, '(app) => app.session?.route.name === "Mijn rondje" && app.session.others.length === 1 && Math.abs(app.session.ride.d - app.session.others[0].d) < 15'));
  console.log('ok  first questions, own GPX, and a late rider joins at the back of the group');
  const had = await peek(a.page, '(app) => app.session.rec.samples.length');
  await a.page.reload();
  await until('back in the ride, with the group', () => peek(a.page, '(app) => app.session?.others.length === 1 && Math.abs(app.session.ride.d - app.session.others[0].d) < 40'));
  const has = await peek(a.page, '(app) => app.session.rec.samples.length');
  assert.ok(has > had - 12 && has > 10, `${has} of ${had} seconds kept`);
  console.log(`ok  reloaded during the ride: back in it, ${has} of ${had} seconds kept`);

  const s = await rider(b, 'Solo', { ftp: 250 });
  all.push(s);
  await demo(s.page);
  await s.page.getByRole('button', { name: /Alleen rijden/ }).click();
  await s.page.getByRole('radio', { name: 'Training' }).click();
  await s.page.getByRole('button', { name: 'Start', exact: true }).click();
  await until('the workout runs', () => peek(s.page, '(app) => app.session?.elapsed > 2'));
  await s.page.getByRole('button', { name: 'Volgende stap' }).click();
  await until('step 2', () => peek(s.page, '(app) => app.session.target().at.i === 1'));
  await s.page.getByRole('button', { name: 'Terug naar de vorige stap' }).click();
  await until('undone', () => peek(s.page, '(app) => app.session.target().at.i === 0 && app.session.elapsed < 30'));
  await s.page.evaluate(async () => { const { sensors } = await import('/js/ble/sensors.js'); sensors.stopDemo(); });
  await until('it waits for the legs', () => peek(s.page, '(app) => !app.session.clock.run'));
  await demo(s.page);
  await until('and goes on', () => peek(s.page, '(app) => app.session.clock.run'));
  console.log('ok  alone: next step, undo, and the workout waits while nobody pedals');
  // The numbers change with a tap, and stay so: W/kg, VAM, the ride's time, the clock.
  const tile = cls => s.page.locator(cls);
  await tile('button.watts').click();
  await tile('button.m-kmh').click();
  await tile('button.m-km').click();
  await until('W/kg, VAM and time', async () => /W\/kg/.test(await tile('.watts').innerText()) && /VAM/.test(await tile('.m-kmh').innerText()) && /^\d+:\d\d\n/.test(await tile('.m-km').innerText()));
  await tile('button.m-km').click();
  await until('the clock, of 24 hours', async () => /^\d\d:\d\d\nklok/.test(await tile('.m-km').innerText()));
  await tile('button.m-km').click();
  assert.deepEqual(await s.page.evaluate(() => JSON.parse(localStorage.getItem('waaier.fields'))), { power: 'wkg', speed: 'vam', dist: 'km' });
  assert.match(await s.page.locator('.goal').innerText(), /W\/kg/, 'the target in W/kg too');
  // The profile: 200 m, 2 km, the whole route, and round again; it stays so.
  const zooms = [];
  for (let i = 0; i < 3; i++) { await s.page.locator('.course').click(); zooms.push(await s.page.locator('.course').getAttribute('data-zoom')); }
  assert.deepEqual(zooms, ['all', 'close', 'near']);
  assert.equal(await s.page.evaluate(() => JSON.parse(localStorage.getItem('waaier.zoom'))), 'near');
  assert.equal(await s.page.locator('.pack').count(), 0, 'no strip under it');
  console.log('ok  the numbers switch with a tap: W/kg, VAM, time and a 24-hour clock; the profile at 200 m, 2 km, all');

  // A workout of one's own: built, saved, ridden, and found back.
  const w = await rider(b, 'Bouwer', { ftp: 200 });
  all.push(w);
  w.page.on('dialog', d => d.accept());
  const press = (name, o = {}) => w.page.getByRole('button', { name, exact: true, ...o }).click();
  const made = () => w.page.evaluate(() => JSON.parse(localStorage.getItem('waaier.workouts') || '[]'));
  await demo(w.page);
  await press('Trainingen');
  await press('Maak je eigen training');
  await w.page.getByLabel('Naam').fill('Dinsdag');
  await press('Herhaal: meer');
  await w.page.getByRole('button', { name: 'Vermogen: meer' }).first().click();
  await w.page.getByRole('button', { name: 'Meer opties' }).first().click();
  await w.page.getByRole('button', { name: 'Trappen: meer' }).first().click();
  await w.page.getByRole('button', { name: 'Hartslag: meer' }).first().click();
  // Typed, one down and up again, and swiped.
  const time = w.page.getByRole('button', { name: /^Duur \d/ }).nth(1);
  await time.click();
  await w.page.keyboard.type('107');
  await w.page.keyboard.press('Enter');
  for (const [key, then] of [['minder', '1:00'], ['minder', '0:55'], ['meer', '1:00'], ['meer', '1:07']]) {
    await w.page.getByRole('button', { name: 'Duur: ' + key }).nth(1).click();
    assert.equal(await time.getAttribute('aria-label'), 'Duur ' + then);
  }
  const box = await time.boundingBox();
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await w.page.mouse.move(x, y); await w.page.mouse.down(); await w.page.mouse.move(x + 10, y); await w.page.mouse.move(x + 60, y);
  assert.equal(await time.getAttribute('aria-label'), 'Duur 2:00', 'four steps of 12 px');
  await w.page.mouse.move(x + 10, y);
  assert.equal(await time.getAttribute('aria-label'), 'Duur 1:07', 'and back');
  await w.page.mouse.up();
  await w.page.getByRole('radio', { name: 'watt' }).click();
  await w.page.getByRole('button', { name: /^Vermogen \d/ }).nth(1).click();
  await w.page.keyboard.type('125');
  await w.page.getByRole('radio', { name: '% FTP' }).click();
  assert.equal(await w.page.getByRole('button', { name: /^Vermogen \d/ }).nth(1).getAttribute('aria-label'), 'Vermogen 63%');
  const minus = w.page.getByRole('button', { name: 'Vermogen: minder' }).nth(1);
  await minus.scrollIntoViewIfNeeded();
  await minus.hover();
  await w.page.mouse.down(); await sleep(700); await w.page.mouse.up();
  await press('Blok');
  await press('Eerder');
  await press('Bewaar training');
  const [own] = await made();
  assert.equal(own.name, 'Dinsdag');
  assert.deepEqual(own.blocks.map(x => x.n), [1, 1, 5, 1], 'warm-up, the block moved up, five times, cool-down');
  assert.equal(own.steps.length, 13);
  assert.deepEqual(own.steps[2], { s: 180, p: 1.11, rpm: 90, hr: 0.85 });
  assert.equal(own.steps[3].s, 67);
  assert.ok(own.steps[3].p < 0.62 && own.steps[3].p > 0.5, `125 W, and then held: ${own.steps[3].p}`);
  await press('Start');
  await until('it is ridden', () => peek(w.page, '(app) => app.session?.elapsed > 1 && app.session.plan.workout.steps.length === 13'));
  await press('Stop');
  await press(/Stop en bewaar/);
  await w.page.getByRole('button', { name: 'Terug' }).click().catch(() => {});
  await press('Trainingen');
  await press('Dinsdag aanpassen');
  await press('Verwijder training');
  assert.equal((await made()).length, 0);
  console.log('ok  a workout of one’s own: built, saved, ridden, changed, deleted');
  assert.deepEqual(all.flatMap(r => r.errors), []);
} catch (e) {
  console.error('FAILED', e.message, all.flatMap(r => r.errors));
  for (const r of all) await r.page.screenshot({ path: `/tmp/more-${r.name || 'a'}.png` });
  process.exitCode = 1;
}
await b.close();
stop();
