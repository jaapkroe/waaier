// The start of a ride: everyone stands behind the line, and the countdown
// waits until each one connected has the road on the screen, for a minute at
// most. A group of three, one on a slow phone (its 3D world held back), and a
// ride alone. About a minute: node test/ui/start.mjs [folder for screenshots]
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { demo, launch, peek, rider, serve, sleep } from './lib.mjs';

const out = process.argv[2];
if (out) mkdirSync(out, { recursive: true });
const shot = async (r, name) => { if (out) await r.page.screenshot({ path: `${out}/${name}.png` }); };
const stop = await serve();
const b = await launch();
const until = async (what, fn, ms = 30000) => { for (const t0 = Date.now(); Date.now() - t0 < ms; await sleep(100)) if (await fn().catch(() => false)) return; throw new Error('never: ' + what); };
// A phone whose 3D world does not come until given: then there is none here, and the drawn road goes on, as on a server without that world.
const slow = async (name, color, more = {}) => {
  let give;
  const held = new Promise(r => { give = r; });
  const r = await rider(b, name, { ftp: 220, color }, { ...more, before: async ctx => {
    await ctx.addInitScript(() => { delete Navigator.prototype.serviceWorker; });
    await ctx.route('**/js/view/world3d.js', async x => { await held; await x.continue(); });
    await ctx.route('**/worlds/**', x => x.fulfill({ status: 404, body: '' }));
  } });
  return Object.assign(r, { give });
};
// What a phone shows before the start: whom it waits for, how long at most, the button, the count; and where all stand.
const at = r => peek(r.page, `app => { const s = app.session, x = document.querySelector('.waits'); return s && { waits: x.hidden ? '' : x.querySelector('b').textContent, most: x.querySelector('small').textContent,
  button: x.querySelector('button').checkVisibility(), count: document.querySelector('.count').textContent, wait: s.wait, begins: s.begins, ride: s.rideNo,
  on: [{ id: s.you, d: s.ride.d }, ...s.others].map(o => o.d).sort((a, b) => b - a) }; }`);
try {
  // The Ventoux: a road that is no loop, its line 150 m along it.
  const set = { world3d: false };
  const a = await rider(b, 'Jaap', { ftp: 260, color: 0 }, { set });
  await demo(a.page);
  await a.page.getByRole('button', { name: /Samen rijden/ }).click();
  const code = (await a.page.textContent('.code')).trim();
  const s = await rider(b, 'Sanne', { ftp: 230, color: 2 }, { set, path: code }), p = await slow('Piet', 3, { path: code }), all = [a, s, p];
  for (const r of [s, p]) { await r.page.getByRole('button', { name: /^Doe mee/ }).first().click().catch(() => {}); await demo(r.page); }
  await until('all three in', () => peek(a.page, 'async (app, net) => net.room.riders.length === 3'));
  await peek(a.page, "async (app, net) => { net.give(await (await import('/js/roads.js')).fetchRoad('bedoin')); net.send({ t: 'plan', plan: { ...net.room.plan, mode: 'ride', route: 'bedoin', finish: undefined, even: false, together: false } }); }");
  await until('the plan', () => peek(p.page, "(app, net) => net.room.plan.route === 'bedoin' && !net.route?.loop && !!net.route"));
  const begin = () => a.page.getByRole('button', { name: /^Start/ }).first().click();
  await begin();

  // Two can ride, the third not yet: all wait, and see for whom.
  await until('Jaap sees whom he waits for', async () => (await at(a))?.waits === 'Wachten op Piet');
  await until('so does Sanne', async () => (await at(s))?.waits === 'Wachten op Piet');
  await until('and Piet himself', async () => (await at(p))?.waits === 'Wachten op jou');
  await sleep(500);
  const [x, y, z] = [await at(a), await at(s), await at(p)];
  await shot(a, 'wait-host');
  await shot(p, 'wait-slow');
  assert.ok(x.button && !y.button && !z.button, 'the host alone may start sooner');
  assert.match(x.most, /^Nog hooguit (5\d|60) s$/);
  assert.deepEqual([x.count, y.count, z.count], ['', '', ''], 'no count yet');
  assert.equal(await a.page.evaluate(() => [...document.querySelectorAll('.tile .live')].map(e => e.textContent).join('')), '', 'nobody is said not to ride');
  for (const o of [x, y, z]) assert.deepEqual(o.on, [145, 145, 142.5], 'all behind the line, each where the others see them');
  assert.ok(await p.page.evaluate(() => !!document.querySelector('.before .loading')), 'with the bar of what he waits for himself');
  // On a small phone too the two bars leave the buttons and each other free.
  for (const [width, height] of [[320, 568], [360, 640], [740, 360], [667, 375]]) {
    await p.page.setViewportSize({ width, height });
    await sleep(500);
    await shot(p, `wait-${width}`);
    assert.equal(await p.page.evaluate(() => {
      const of = q => [...document.querySelectorAll(q)].filter(e => e.checkVisibility()).map(e => [q, e.getBoundingClientRect()]), bars = [...of('.loading'), ...of('.waits')];
      const over = ([, a], [, b]) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;
      return bars.flatMap((x, i) => [...bars.slice(i + 1), ...of('.tools button'), ...of('.callbtns button'), ...of('.race'), ...of('.course')].filter(y => over(x, y)).map(y => `${x[0]} over ${y[0]}`)).join();
    }), '', `at ${width} by ${height}`);
  }
  console.log('ok  the start waits for who has no road yet, and all see for whom, in rows behind the line');

  // The host has had enough of it: five seconds, and off, all at one moment.
  await a.page.getByRole('button', { name: 'Start nu' }).click();
  await until('the count', async () => /^[1-5]$/.test((await at(s)).count));
  await shot(s, 'count');
  assert.equal((await at(s)).waits, '');
  await until('riding', async () => (await at(a)).wait === 0 && (await at(p)).wait === 0);
  const begun = (await Promise.all(all.map(at))).map(o => o.begins);
  assert.ok(Math.max(...begun) - Math.min(...begun) < 1, `one start: ${begun}`);
  await until('off, over the line', () => peek(a.page, 'app => app.session.ride.d > 150'));
  console.log('ok  the host can start sooner');

  // The next ride: it waits again; not for the slow one once he stops before it begins.
  const again = async () => {
    await peek(a.page, "(app, net) => net.send({ t: 'stop' })");
    for (const r of all) await until(`${r.name} done`, () => peek(r.page, 'app => !app.session'));
    await peek(a.page, "(app, net) => net.send({ t: 'start' })");
    await until('it waits', async () => (await at(a))?.waits === 'Wachten op Piet');
  };
  await again();
  await peek(p.page, 'app => { app.finish(); }');
  await until('the count without Piet', async () => /^[1-5]$/.test((await at(a)).count), 5000);
  console.log('ok  who stops before the start is not waited for');

  // The one after: until the slow one is there.
  await again();
  await sleep(1500);
  assert.ok((await at(a)).wait > 55, 'and goes on waiting');
  const given = Date.now();
  p.give();
  await until('the count', async () => /^[1-5]$/.test((await at(p)).count), 20000);
  await until('nobody waited for', async () => (await at(a)).waits === '');
  await until('riding', async () => (await at(a)).wait === 0 && (await at(p)).wait === 0);
  assert.ok(Date.now() - given < 40000, 'long before the minute is over');
  console.log('ok  and begins once the last one has the road');
  for (const r of all) assert.deepEqual(r.errors, []);
  for (const r of all) await r.ctx.close();

  // Alone: the same on the phone itself; the drawn road is there at once.
  const solo = { plan: { mode: 'ride', route: 'amstel', even: false, together: false, bots: 3 }, road: null, v: 2 };
  const alone = async r => { await demo(r.page); await r.page.getByRole('button', { name: /^Alleen rijden/ }).click(); await r.page.getByRole('button', { name: 'Start', exact: true }).click(); };
  const q = await slow('Els', 4, { set: { solo } });
  await alone(q);
  await until('she waits for the road', async () => (await at(q))?.waits === 'Je start zodra de weg er is');
  await sleep(400);
  await shot(q, 'wait-alone');
  const e = await at(q);
  assert.ok(e.button && e.wait > 50 && e.count === '');
  assert.deepEqual(e.on, [-5, -5, -7.5, -7.5], 'on the end of the lap, before its start, the company before her');
  await q.page.getByRole('button', { name: 'Start nu' }).click();
  await until('three seconds', async () => /^[1-3]$/.test((await at(q)).count));
  await until('riding', async () => (await at(q)).wait === 0);
  await until('over the line', () => peek(q.page, 'app => app.session.ride.d > 0'));
  assert.ok(await peek(q.page, 'app => Math.abs(app.session.rec.meta.start - app.session.begins) < 1500'), 'recorded from the start of the ride, not of the wait');
  assert.deepEqual(q.errors, []);
  // With the page out of sight, where none is built, she does not wait for it.
  await peek(q.page, 'app => { app.finish({ drop: true }); }');
  await q.page.evaluate(() => Object.defineProperty(document, 'hidden', { get: () => true }));
  await peek(q.page, `async app => app.start(true, { ...${JSON.stringify(solo.plan)} }, await (await import('/js/roads.js')).fetchRoad('nk2026').then(async p => (await import('/js/engine/route.js')).unpack(p)))`);
  await until('the count', async () => /^[1-3]$/.test((await at(q)).count), 5000);
  await q.ctx.close();
  const t = await rider(b, 'Tom', { ftp: 220 }, { set: { ...set, solo } });
  await alone(t);
  await until('the count at once', async () => /^[1-3]$/.test((await at(t))?.count));
  assert.ok((await at(t)).wait <= 3);
  await shot(t, 'count-alone');
  // A page held up over the start, as a phone's is while it takes in a world, rode no longer than the ride is on.
  const held = await peek(t.page, `async app => { const s = app.session, nap = ms => new Promise(r => setTimeout(r, ms));
    (await import('/js/ble/sensors.js')).sensors.now = () => ({ power: 200, cadence: 90 }); // the legs go on
    while (s.wait > 2.5) await nap(20);
    for (const t0 = Date.now(); Date.now() - t0 < 6000;);
    await nap(200);
    return { since: s.since, secs: s.rec.samples.length, first: s.rec.samples[0]?.[0], start: s.rec.meta.start - s.begins }; }`);
  assert.ok(held.secs > 0 && held.secs <= held.since && held.first >= 0 && Math.abs(held.start) < 500, JSON.stringify(held));
  assert.deepEqual(t.errors, []);
  console.log('ok  alone the same: until the road is there, or a tap, and three seconds');

  // The first connection of an app just started may hang, neither open nor closed: another is tried, and the group is there.
  const h = await rider(b, 'Hein', { ftp: 220 }, { set, before: ctx => ctx.addInitScript(() => {
    const W = WebSocket;
    window.hung = 0;
    window.WebSocket = class { constructor(...x) { return window.hung++ ? new W(...x) : { readyState: 0, send() {}, close() {} }; } };
  }) });
  await h.page.getByRole('button', { name: /Samen rijden/ }).click();
  await until('a group', async () => /^[A-Z]{4}$/.test((await h.page.textContent('.code', { timeout: 200 })).trim()), 20000);
  assert.equal(await h.page.evaluate(() => window.hung), 2, 'the second one');
  assert.deepEqual(h.errors, []);
  console.log('ok  a connection that hangs as the app starts is tried again');
} finally {
  await b.close();
  stop();
}
