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
  await a.page.getByRole('radio', { name: 'Getraind' }).click();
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
  await s.page.getByRole('button', { name: 'Toch terug' }).click();
  await until('undone', () => peek(s.page, '(app) => app.session.target().at.i === 0 && app.session.elapsed < 30'));
  await s.page.evaluate(async () => { const { sensors } = await import('/js/ble/sensors.js'); sensors.stopDemo(); });
  await until('it waits for the legs', () => peek(s.page, '(app) => !app.session.clock.run'));
  await demo(s.page);
  await until('and goes on', () => peek(s.page, '(app) => app.session.clock.run'));
  console.log('ok  alone: next step, undo, and the workout waits while nobody pedals');
  assert.deepEqual(all.flatMap(r => r.errors), []);
} catch (e) {
  console.error('FAILED', e.message, all.flatMap(r => r.errors));
  for (const r of all) await r.page.screenshot({ path: `/tmp/more-${r.name || 'a'}.png` });
  process.exitCode = 1;
}
await b.close();
stop();
