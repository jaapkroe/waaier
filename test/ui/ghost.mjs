// My best ride of a road rides along, alone: found among the rides on this
// device, from the line on, on the drawn road and in the 3D world, with how far it
// is before or behind me; not once turned off. Half a minute.
//   node test/ui/ghost.mjs [folder for screenshots]
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { demo, launch, peek, rider, serve, skip, sleep, world } from './lib.mjs';

const out = process.argv[2];
if (out) mkdirSync(out, { recursive: true });
const stop = await serve();
const b = await launch();
const until = async (what, fn, ms = 30000) => { for (const t0 = Date.now(); Date.now() - t0 < ms; await sleep(100)) if (await fn().catch(() => false)) return; throw new Error(`never: ${what}`); };
// A lap of 2.6 km ridden last week at 9 m/s, the best of the two in that ride, and the record it set.
const lastWeek = async () => {
  const [{ rides, store }, { Recorder, stats }, { unpack, startOf }, { roadKey }] = await Promise.all(['/js/store.js', '/js/engine/recorder.js', '/js/engine/route.js', '/js/engine/race.js'].map(x => import(x)));
  const route = unpack(await (await fetch('/roads/boxmeer.json')).json()), rec = new Recorder({ start: Date.now() - 7 * 864e5, ftp: 220, road: route.name }), line = startOf(route);
  let d = line - 5, t = 0;
  for (; d < line + 2 * route.total + 20; t++) { rec.add({ power: 200, cadence: 90, hr: 140, v: 9, d }); rec.samples.at(-1)[0] = t; d += d < line + route.total ? 8 : 9; }
  const secs = Math.round((route.total / 9) * 10) / 10;
  rec.meta.records = [{ id: 'lap', secs: Math.round((route.total / 8) * 10) / 10, was: 0, pr: false }, { id: 'lap', secs, was: 0, pr: true }];
  await rides.put({ id: rec.meta.start, meta: rec.meta, samples: rec.samples, laps: rec.laps, stats: stats(rec.samples, 220) });
  store.set('records', { [roadKey('boxmeer', route)]: { secs, at: rec.meta.start + t * 1000 } });
};
// The app opened anew with that ride kept, and the settings `more`.
const start = async (r, more = {}) => {
  await r.page.evaluate(lastWeek);
  await r.page.evaluate(({ more }) => { for (const [k, v] of Object.entries(more)) localStorage.setItem('waaier.' + k, JSON.stringify(v)); }, { more });
  await r.page.reload();
  await demo(r.page);
};
const ride = r => peek(r.page, `async app => { const { unpack } = await import('/js/engine/route.js');
  app.start(true, { route: 'boxmeer', mode: 'ride', bots: 0 }, unpack(await (await import('/js/roads.js')).fetchRoad('boxmeer'))); }`);
const haunted = r => peek(r.page, 'app => app.session.haunted()');
try {
  const a = await rider(b, 'Jaap', { ftp: 260, color: 0 }, { set: { world3d: false } });
  await start(a);
  await ride(a);
  await until('the ghost beside me', async () => !!(await haunted(a)), 40000);
  const g = await haunted(a), d = await peek(a.page, 'app => app.session.ride.d');
  assert.ok(Math.abs(g.d - d) < 60 && Math.abs(g.v - 9) < 1.5, `at the line with me: ${JSON.stringify(g)}, I at ${d.toFixed(0)}`);
  await a.page.getByText(/^(\d.* (voor|achter) op|Gelijk met) je beste rit$/).waitFor({ timeout: 15000 });
  assert.ok(await a.page.evaluate(() => document.querySelector('.view canvas').riders?.some(r => r.id === 'ghost') || [...document.querySelectorAll('canvas')].some(c => c.riders?.some(r => r.id === 'ghost'))), 'drawn');
  if (out) await a.page.screenshot({ path: `${out}/ghost-2d.png` });
  // Behind me it falls as I ride faster: how it stands goes by the time, not the metres.
  assert.equal(await peek(a.page, 'app => { const s = app.session, lap = s.splits.open.get("lap"); return Math.abs(s.haunted().gap - (s.ghost.when(s.ride.d - lap.base - s.start) - (s.since - lap.t))) < 0.3; }'), true);
  assert.deepEqual(a.errors, []);
  await a.ctx.close();
  console.log('ok  my best lap of last week rides along from the line on, with how far it is before or behind me');

  const c = await rider(b, 'Jaap', { ftp: 260, color: 0 }, { set: { world3d: false } });
  await start(c, { ghost: false });
  await ride(c);
  await until('past the line', () => peek(c.page, 'app => app.session?.splits?.open.has("lap")'), 40000);
  assert.equal(await haunted(c), null);
  await c.ctx.close();
  console.log('ok  turned off, it does not');

  if (!world('boxmeer')) skip('boxmeer', 'the ghost in the 3D world');
  else {
    const e = await rider(b, 'Jaap', { ftp: 260, color: 0 }, { width: 960, height: 540, touch: false });
    await start(e, { world3d: true, view: '3d' });
    await ride(e);
    await until('the 3D world', () => peek(e.page, 'app => document.querySelectorAll("canvas").length > 1 && !!app.session.haunted()'), 100000);
    await sleep(300);
    if (out) await e.page.screenshot({ path: `${out}/ghost-3d.png` });
    assert.deepEqual(e.errors, []);
    await e.ctx.close();
    console.log('ok  in the 3D world too');
  }
} catch (e) { console.error('FAILED', e.stack || e); process.exitCode = 1; }
await b.close();
stop();
process.exit();
