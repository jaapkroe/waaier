// Exploring as a group (docs/world3d.md, "Exploring as a group"): a host and a
// guest. Without a world the roads do not come, and the lobby says so and asks
// again. Over streets made here: who leads has the three buttons, the turn is
// taken on both phones, a turn can be handed to the coach, who comes back after
// a reload of the page rides the same road, and past the finish of a route it
// goes the same way. And with a world: chosen in the lobby, ridden in 3D.
// About three minutes: node test/ui/explore-group.mjs [folder for screenshots]
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { bakery, demo, launch, peek, rider, serve, skip, sleep, world } from './lib.mjs';

const ROUTE = 'groesbeek', out = process.argv[2];
if (out) mkdirSync(out, { recursive: true });
const stop = await serve();
const b = await launch();
const until = async (what, fn, ms = 60000) => { for (const t0 = Date.now(); Date.now() - t0 < ms; await sleep(150)) if (await fn().catch(() => false)) return; throw new Error('never: ' + what); };
let all = [];
const shot = async (r, name) => { if (out) await r.page.screenshot({ path: `${out}/${name}.png`, timeout: 90000 }); };
const both = fn => Promise.all(all.map(fn));

// A road north, with a street to the west at 700 m and one to the east at 1100 m.
const STREETS = `const { Explorer, graphOf, onward } = await import('/js/engine/explore.js');
  const near = { x0: -4000, y1: 4000, w: 800, h: 800, cell: 10, at: () => 10 }, roads = [['tertiary', 'paved', [[0, -3900], [0, 700], [0, 1100], [0, 3900]]],
    ['residential', 'paved', [[-3900, 700], [0, 700]]], ['residential', 'paved', [[0, 1100], [3900, 1100]]]], graph = graphOf({ lat0: 52, lon0: 6, near, roads });`;
const begin = `async (app, net) => { ${STREETS}
  const x = new Explorer(graph, { lat: 52, lon: 6, dir: 0, name: 'Dorp' }, { shared: true }); app.start(false, { ...net.room.plan, route: 'place', finish: undefined }, x.route, x); }`;
// Where the road is so many m along, m east and north of (52, 6).
const spot = d => `app => { const r = app.session.route, i = ${d} / 10; return [(r.lon[i] - 6) * 68458, (r.lat[i] - 52) * 111195].map(Math.round); }`;
const shown = r => r.page.locator('.turns .btn:visible').count();

async function group(set, before) {
  const a = await rider(b, 'Jaap', { ftp: 260, kg: 75, color: 0 }, { set, before });
  await demo(a.page);
  await a.page.getByRole('button', { name: /Samen rijden/ }).click();
  const code = (await a.page.textContent('.code')).trim(), s = await rider(b, 'Sanne', { ftp: 250, kg: 62, color: 3 }, { path: code, set, before });
  all = [a, s];
  await demo(s.page);
  await until('both there', () => peek(a.page, '(app, net) => net.room.riders.length === 2 && net.room.riders.every(x => x.ready)'));
  return all;
}

async function streets() {
  const [a, s] = await group({ picture: '3d', detail3d: 0, scale3d: 0.5 }, ctx => ctx.route('**/worlds/*.bin', r => r.abort()));
  await a.page.getByRole('radio', { name: 'Verkennen' }).click();
  await s.page.getByRole('heading', { name: 'Verkennen' }).waitFor();
  await a.page.getByText(/kiest onderweg de afslagen voor iedereen/).waitFor();
  assert.equal(await a.page.getByText('Finish', { exact: true }).count(), 0, 'no finish to choose');
  await a.page.getByText('Bij elkaar blijven').waitFor();
  await a.page.getByRole('button', { name: 'Start de rit' }).click();
  for (const r of all) await r.page.getByText('De wegen laden nu niet. Probeer het zo nog eens.').waitFor();
  for (const r of all) await r.page.getByRole('button', { name: 'Aansluiten bij de rit' }).waitFor();
  console.log('ok  chosen in the lobby, for all to see; roads that do not come are said, with a button that asks again');

  await both(r => peek(r.page, begin));
  await until('riding', async () => (await both(r => peek(r.page, 'app => app.session.rec.samples.length > 1'))).every(Boolean));
  assert.deepEqual([await shown(a), await shown(s)], [3, 0], 'who leads has the buttons');
  await until('a turn', () => peek(a.page, 'app => !document.querySelector(".turns .left").disabled'));
  await s.page.keyboard.press('ArrowLeft'); // not hers to choose
  await a.page.locator('.turns .left').click();
  await until('left on both', async () => (await both(r => peek(r.page, spot(1300)))).every(([x, y]) => x < -350 && Math.abs(y - 700) < 9));
  assert.equal(await peek(s.page, '(app, net) => net.room.way.length'), 1);
  await until('said on both', async () => (await both(r => r.page.locator('.shelter').textContent())).every(t => /linksaf/.test(t)));
  assert.equal(await a.page.locator('.turns .left').getAttribute('aria-pressed'), 'true');
  await shot(a, 'leads'); await shot(s, 'follows');
  // Taken back, and right at the next one: also from the coach, who leads from then on.
  await a.page.locator('.turns .ahead').click();
  await until('straight on', async () => (await both(r => peek(r.page, spot(1000)))).every(([x, y]) => x === 0 && y > 800));
  await peek(a.page, "(app, net) => net.send({ t: 'coach', id: net.room.riders.find(r => r.name === 'Sanne').id })");
  await until('hers to choose', async () => await shown(a) === 0 && await shown(s) === 3);
  await s.page.locator('.turns .right').click();
  await until('right on both', async () => (await both(r => peek(r.page, spot(1800)))).every(([x, y]) => x > 300 && Math.abs(y - 1100) < 9));
  // Who comes back goes through the whole list before the ride goes on.
  await a.page.reload();
  await a.page.getByRole('button', { name: 'Aansluiten bij de rit' }).waitFor();
  await demo(a.page);
  await peek(a.page, begin);
  await until('right again', async () => (await peek(a.page, spot(1800)))[0] > 300);
  assert.deepEqual(await peek(a.page, spot(900)), await peek(s.page, spot(900)));
  console.log('ok  who leads chooses for both, the host or the coach, and who comes back is on the same road');
  await peek(s.page, "(app, net) => net.send({ t: 'coach' })");
  await peek(a.page, "(app, net) => net.send({ t: 'stop' })");
  await until('the end', async () => (await both(r => peek(r.page, 'app => !app.session'))).every(Boolean));

  // Past the finish of a route: the buttons from when who leads is there, and a turn of theirs for who is not yet.
  await both(r => peek(r.page, "app => app.go('lobby')"));
  await peek(a.page, "(app, net) => { net.send({ t: 'plan', plan: { mode: 'ride', route: 'open', even: true } }); net.send({ t: 'start' }); }");
  await until('a ride', async () => (await both(r => peek(r.page, '(app, net) => net.room.phase === "ride" && app.session?.plan.route === "open"'))).every(Boolean));
  await both(r => peek(r.page, `async app => { ${STREETS} const { build } = await import('/js/engine/route.js');
    const route = build('Heuvel', Array.from({ length: 101 }, (_, i) => ({ lat: 52 + (i * 10 - 700) / 111195.08, lon: 6, ele: 10 })));
    app.start(false, { mode: 'ride', route: 'heuvel', finish: { laps: 1 }, even: true }, route); app.session.goOn(onward(graph, route, app.session.ends, true)); }`));
  await until('riding', async () => (await both(r => peek(r.page, 'app => app.session.rec.samples.length > 1'))).every(Boolean));
  assert.equal(await shown(a), 0, 'not before the line');
  await peek(a.page, 'app => { app.session.ride.d = app.session.ends + 5; }');
  await until('the buttons', async () => await shown(a) === 3);
  await until('a turn', () => peek(a.page, 'app => !document.querySelector(".turns .left").disabled'));
  await a.page.locator('.turns .left').click();
  await until('left on both', async () => (await both(r => peek(r.page, spot(1700)))).every(([x, y]) => x < -250 && Math.abs(y - 700) < 9));
  assert.equal(await shown(s), 0);
  console.log('ok  past the finish of a route who leads chooses too, for all');
}

// With a world, and a server (one that is played) that makes land: begun in the lobby, at our route, and then at a place of one's own.
async function real() {
  const there = { state: 'done', index: [{ from: 0, to: 1, at: 0, file: '0-0123456789ab.bin' }] };
  const baker = Object.assign(bakery(), { land: `web/worlds/${ROUTE}.bin`, next: there });
  const [a, s] = await group({ picture: '3d', detail3d: 0, scale3d: 0.5 }, baker.serve);
  const start = a.page.getByRole('button', { name: 'Start de rit' }), now = `app => { const { explorer: x, plan, route: { lat, ele } } = app.session;
    return { way: x.choice?.to, land: [...x.land.keys()].join(' '), from: plan.route, road: JSON.stringify([lat.slice(0, 150), ele.slice(0, 150)]) }; }`;
  const same = async () => { const [x, y] = await both(r => peek(r.page, now)); assert.deepEqual(x, y, 'one road'); return x; };
  const go = async () => {
    await until('Start', () => start.isEnabled());
    await start.click();
    await until('riding in 3D', async () => (await both(r => peek(r.page, "app => app.session?.rec.samples.length > 1 && !document.querySelector('.world3d')?.hidden"))).every(Boolean), 120000);
  };
  await a.page.getByRole('radio', { name: 'Verkennen' }).click();
  await until('the start', () => a.page.getByText(/waar deze route begint/).isVisible());
  await shot(a, 'lobby');
  await go();
  await until('a turn', () => peek(a.page, "app => ['left', 'right'].some(k => !document.querySelector('.turns .' + k).disabled)"));
  const way = await peek(a.page, "app => ['left', 'right'].find(k => !document.querySelector('.turns .' + k).disabled)");
  await a.page.locator(`.turns .${way}`).click();
  await until('taken on both', async () => (await both(r => peek(r.page, now))).every(x => x.way === way));
  await until('the land beside it on both', async () => (await both(r => peek(r.page, now))).every(x => x.land));
  await shot(a, 'real-leads'); await shot(s, 'real-follows');
  assert.equal((await same()).from, ROUTE);
  assert.ok(await peek(a.page, '(app, net) => net.room.way.some(x => x.land)'), 'by the list');
  await peek(a.page, "(app, net) => net.send({ t: 'stop' })");
  await until('the end', async () => (await both(r => peek(r.page, 'app => !app.session'))).every(Boolean));
  await both(r => peek(r.page, "app => app.go('lobby')"));
  await peek(a.page, "(app, net) => net.send({ t: 'plan', plan: { ...net.room.plan, from: { lat: 51.8, lon: 5.9 } } })");
  await a.page.getByText(/Eigen startplek|51,800° N/).first().waitFor();
  await go();
  assert.equal((await same()).from, 'place');
  console.log('ok  from the lobby into a real world, at a route or at a place, in 3D on both, on one road, with the land the server makes');
}

const done = async () => { for (const r of all) { assert.deepEqual(r.errors, []); await r.ctx.close(); } all = []; };
try {
  await streets();
  await done();
  if (world(ROUTE)) { await real(); await done(); } else skip(ROUTE, 'a group exploring its world');
} catch (e) {
  for (const r of all) { await shot(r, `failed-${r.name}`).catch(() => {}); console.error(r.errors); }
  throw e;
} finally {
  await b.close();
  stop();
}
