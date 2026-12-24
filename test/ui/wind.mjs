// A ride alone with nine of the company in a wind, as a plan has it: in a side
// wind they ride in an echelon across the road, in the engine as in the
// picture, the trainer feels the wind, and the ride sets no record.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { asReal, demo, launch, legs, peek, rider, serve, sleep } from './lib.mjs';

const stop = await serve();
const b = await launch();
const until = async (what, fn, ms = 20000) => { for (const t0 = Date.now(); Date.now() - t0 < ms; await sleep(150)) if (await fn().catch(() => false)) return; throw new Error('never: ' + what); };
try {
  // The dam at Neeltje Jans runs to the northeast: a wind from the northwest comes from the left.
  const plan = { mode: 'ride', route: 'zeeland', even: false, together: false, bots: 9, pace: 2.8, wind: { bft: 6, from: 315 } };
  const { page, errors } = await rider(b, 'Jaap', { ftp: 250, kg: 75 }, { width: 900, height: 600, set: { world3d: false, wideSaid: true, wide: true, gearsSaid: true, solo: { plan, road: null, v: 2 } } });
  await demo(page);
  await page.getByRole('button', { name: /Alleen rijden/ }).click();
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await until('riding', () => peek(page, 'app => app.session?.ride.v > 5'), 30000);
  await legs(page, 210);
  await peek(page, 'app => app.session.jump(3000)');
  const at = () => peek(page, `app => { const s = app.session, r = s.ride, air = s.roadAt(r.d).air; return { air, width: s.roadAt(r.d).width, v: r.v, on: [...s.lee.all.values()].map(x => ({ id: x.id, S: x.S, to: x.to })),
    side: [s.you, ...s.others.map(o => o.id)].map(id => s.bunch.of(id, 0).side), wind: s.rec.meta.wind, records: s.records, keep: s.bunch.keep }; }`);
  await until('an echelon', async () => { const x = await at(); return x.on.filter(o => o.S > 0.25).length >= 4 && Math.max(...x.side) - Math.min(...x.side) > 1.2; }, 60000);
  const x = await at();
  assert.ok(Math.abs(x.air.side) > 5, `the wind comes from the side: ${JSON.stringify(x.air)}`);
  assert.equal(x.on.length, 10);
  assert.deepEqual(x.wind, plan.wind);
  if (process.argv[2]) { mkdirSync(process.argv[2], { recursive: true }); await page.screenshot({ path: `${process.argv[2]}/wind.png` }); }
  console.log(`ok  ${x.on.filter(o => o.S > 0.25).length} of ten in a lee, over ${(Math.max(...x.side) - Math.min(...x.side)).toFixed(1)} m of a road of ${x.width} m`);
  // A lap by a rider's own legs: a time, and no record.
  await asReal(page);
  const total = await peek(page, 'app => app.session.route.total');
  await peek(page, `app => app.session.splits.open.set('lap', { base: 0, t: 0 }) && app.session.jump`);
  await peek(page, `app => { const s = app.session, by = ${total} - 60 - s.ride.d; s.ride.d += by; for (const o of s.company.bots) o.ride.d += by; }`);
  await until('the lap timed', () => peek(page, `app => app.session.records.some(r => r.id === 'lap')`), 30000);
  assert.deepEqual(await peek(page, `app => app.session.records.filter(r => r.pr || r.was)`), []);
  assert.equal(await page.evaluate(() => localStorage.getItem('waaier.records')), null);
  console.log('ok  its times are no records');
  assert.deepEqual(errors ?? [], []);
} finally {
  await b.close();
  stop();
}
