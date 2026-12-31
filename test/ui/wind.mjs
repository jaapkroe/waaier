// A ride alone with nine of the company in a wind, as a plan has it: in a side
// wind they ride in an echelon across the road, in the engine as in the
// picture, the trainer feels the wind, and the ride sets no record. And two in a
// group: each has the same place across the road on both screens.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { asReal, demo, launch, legs, peek, rider, serve, settings, sleep } from './lib.mjs';

const stop = await serve();
const b = await launch();
const until = async (what, fn, ms = 20000) => { for (const t0 = Date.now(); Date.now() - t0 < ms; await sleep(150)) if (await fn().catch(() => false)) return; throw new Error('never: ' + what); };
try {
  // From 24.4 km on the road runs east for 2.8 km without a bend: a wind from the north comes from the left all the way.
  const plan = { mode: 'ride', route: 'oosterschelde', even: false, together: false, bots: 9, pace: 2.8, wind: { bft: 6, from: 0 } };
  const records = { oosterschelde: { secs: 1234.5, at: 1 } }; // from a ride without wind
  const { page, errors } = await rider(b, 'Jaap', { ftp: 250, kg: 75 }, { width: 900, height: 600, set: { world3d: false, wideSaid: true, wide: true, gearsSaid: true, solo: { plan, road: null, v: 2 }, records } });
  await demo(page);
  await page.getByRole('button', { name: /Alleen rijden/ }).click();
  // The route's own line, where a ride without wind has the record.
  assert.doesNotMatch(await page.getByText(/hoogtemeters/).first().textContent(), /Jouw beste/, 'no record to beat in a wind');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await until('riding', () => peek(page, 'app => app.session?.ride.v > 5'), 30000);
  assert.deepEqual(await peek(page, 'app => app.session.book'), {}, '... nor on the way');
  await legs(page, 210);
  await peek(page, 'app => app.session.jump(24500)'); // where it is straight: the ten need half a minute to come behind each other, by chance over a minute
  const at = () => peek(page, `app => { const s = app.session, r = s.ride, air = s.roadAt(r.d).air; return { air, width: s.roadAt(r.d).width, v: r.v, on: [...s.lee.all.values()].map(x => ({ id: x.id, S: x.S, to: x.to })),
    side: [s.you, ...s.others.map(o => o.id)].map(id => s.bunch.of(id, 0).side), wind: s.rec.meta.wind, records: s.records, keep: s.bunch.keep }; }`);
  await until('an echelon', async () => { const x = await at(); return x.on.filter(o => o.S > 0.25).length >= 4 && Math.max(...x.side) - Math.min(...x.side) > 1.2; }, 150000);
  const x = await at();
  assert.ok(Math.abs(x.air.side) > 5, `the wind comes from the side: ${JSON.stringify(x.air)}`);
  assert.equal(x.on.length, 10);
  assert.deepEqual(x.wind, plan.wind);
  // The trainer feels it: it is told the road as steeper than it is, by what the wind holds me back at that moment.
  const told = await peek(page, async app => { const [{ sensors }, { slopeOf }] = await Promise.all([import('/js/ble/sensors.js'), import('/js/engine/physics.js')]), { drive } = sensors, s = app.session;
    return new Promise(done => { sensors.drive = want => { sensors.drive = drive; done({ more: want.grade - s.grade, wind: slopeOf(s.ride.v, 75, s.ride.cf, s.ride.air) }); return sensors.drive(want); }; }); });
  assert.ok(told.more > 0.0005 && Math.abs(told.more - told.wind) < 1e-6, `the trainer is told the wind: ${JSON.stringify(told)}`);
  if (process.argv[2]) { mkdirSync(process.argv[2], { recursive: true }); await page.screenshot({ path: `${process.argv[2]}/wind.png` }); }
  console.log(`ok  ${x.on.filter(o => o.S > 0.25).length} of ten in a lee, over ${(Math.max(...x.side) - Math.min(...x.side)).toFixed(1)} m of a road of ${x.width} m`);
  // The wide view has all of it in the picture, from the one edge of the road to the other: I in its middle, wherever I rode.
  await peek(page, 'app => { const s = app.session, d = s.others.map(o => o.d).sort((a, b) => a - b); s.ride.d = d[4]; }');
  const drawn = () => peek(page, `app => { const c = document.querySelector('canvas.world'), s = app.session, d = s.ride.d, at = new Map(c.riders.map(r => [r.id, r]));
    return s.others.filter(o => Math.abs(o.d - d) < 20).map(o => { const r = at.get(o.id); return !!r && r.x > 0 && r.x < c.clientWidth && r.y > 0 && r.y < c.clientHeight; }); }`);
  await until('all of the echelon in the picture', async () => { const all = await drawn(); return all.length >= 4 && all.every(Boolean); });
  // An arrow over the profile, in words for who cannot see it; and the line over the road says where I ride, with a ? for what that is.
  // (Of where I ride by now, which may be past a bend.)
  await until('the wind in words, from the side it comes from', () => peek(page, `app => { const s = app.session, from = s.roadAt(s.ride.d).air.side > 0 ? 'links' : 'rechts';
    return new RegExp(' windkracht 6, .*van ' + from + ', ').test(document.querySelector('.course').getAttribute('aria-label')); }`));
  const arrow = page.locator('.course .c-wind .icon'), inPlan = page.locator('.race .c-wind');
  assert.match(await arrow.evaluate(e => e.style.transform), /^rotate\(-?\d+deg\)$/);
  assert.equal(await inPlan.isVisible(), false, 'one arrow');
  // Without the profile, turned off or in a view too low for it, it stands in the plan's line.
  const part = async on => { await (await settings(page, 'Scherm')).getByRole('switch', { name: /^Hoogteprofiel/ }).click(); await page.keyboard.press('Escape');
    await until(`the profile ${on ? 'on' : 'off'}`, async () => (await arrow.isVisible()) === on && (await inPlan.isVisible()) !== on); };
  await part(false);
  assert.match(await inPlan.textContent(), new RegExp(`^ windkracht 6, .*van ${x.air.side > 0 ? 'links' : 'rechts'}, $`));
  await part(true);
  // Whether I am in a lee, or in the gutter, is up to who rides where (test/wind.test.mjs): here each is given.
  const line = page.locator('.shelter'), given = (among, cf) => peek(page, `app => { const { lee, ride } = app.session; lee.among = () => '${among}';
    Object.defineProperty(ride, 'cf', { get: () => ${cf}, set() {}, configurable: true }); }`);
  await given('echelon', 0.7);
  await until('in the echelon', async () => /^In de waaier: 30% uit de wind/.test(await line.textContent()));
  await line.getByRole('button', { name: 'Uitleg: Waaier' }).click();
  await page.getByRole('dialog', { name: 'Waaier' }).getByText(/rijdt op de kant/).waitFor();
  await page.keyboard.press('Escape');
  await given('gutter', 1);
  await until('in the gutter', async () => /^Op de kant: de waaier is vol/.test(await line.textContent()));
  await given('', 0.7);
  await until('behind a wheel', async () => /^30% uit de wind/.test(await line.textContent()));
  assert.equal(await line.getByRole('button', { name: 'Uitleg: Uit de wind' }).count(), 1, 'with the word for that');
  await peek(page, 'app => { delete app.session.lee.among; delete app.session.ride.cf; app.session.ride.cf = 1; }');
  console.log('ok  the arrow of the wind, and the line over the road: in the echelon, in the gutter');
  // A lap by a rider's own legs: a time, and no record.
  await asReal(page);
  const total = await peek(page, 'app => app.session.route.total');
  await peek(page, `app => app.session.splits.open.set('lap', { base: 0, t: 0 }) && app.session.jump`);
  await peek(page, `app => { const s = app.session, by = ${total} - 60 - s.ride.d; s.ride.d += by; for (const o of s.company.bots) o.ride.d += by; }`);
  await until('the lap timed', () => peek(page, `app => app.session.records.some(r => r.id === 'lap')`), 30000);
  assert.deepEqual(await peek(page, `app => app.session.records.filter(r => r.pr || r.was)`), []);
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('waaier.records'))), records);
  console.log('ok  its times are no records');
  assert.deepEqual(errors, []);
  await page.context().close();

  const set = { world3d: false, plan: { ...plan, bots: 0 } }, wide = { width: 900, height: 600 };
  const a = await rider(b, 'Jaap', { ftp: 250, kg: 75, color: 0 }, { ...wide, set });
  await demo(a.page);
  await a.page.getByRole('button', { name: /Samen rijden/ }).click();
  const s = await rider(b, 'Sanne', { ftp: 250, kg: 75, color: 3 }, { ...wide, set: { world3d: false }, path: (await a.page.textContent('.code')).trim() });
  await demo(s.page);
  await until('both ready', () => peek(a.page, '(app, net) => net.room.riders.length === 2 && net.room.riders.every(x => x.ready)'));
  await a.page.getByRole('button', { name: /^Start/ }).click();
  for (const r of [a, s]) await until(`${r.name} rides`, () => peek(r.page, 'app => app.session?.ride.v > 5'), 60000);
  // Each side by side at the start, and then where the wind has them; a place is a quarter of a second under way.
  const places = r => peek(r.page, 'app => Object.fromEntries([...app.session.lee.all.values()].map(x => [app.session.room.riders.find(o => o.id === x.id).name, x.to]))');
  await until('the same places on both', async () => { const [x, y] = await Promise.all([places(a), places(s)]); return ['Jaap', 'Sanne'].every(n => Math.abs(x[n] - y[n]) < 0.02); });
  const said = await peek(s.page, 'app => app.session.others[0].y');
  assert.ok(Number.isFinite(said), 'as his own phone says');
  console.log(`ok  two in a group: Jaap rides ${said.toFixed(1)} m from the middle on both screens`);
  assert.deepEqual([...a.errors, ...s.errors], []);
} finally {
  await b.close();
  stop();
}
