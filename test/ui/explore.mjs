// Exploring (docs/world3d.md, "Exploring"): alone, from the lobby's third
// choice, over the roads of a route's world. The buttons and the keys choose
// the next turn left and right, and take it back; the ride goes that way, on a
// world built anew along it, in which the rider does not jump, and it is kept
// as any other; where the next world does not come in time one turns round.
// First, over streets made here, without a world: one turn takes the place of
// the other. Three minutes: node test/ui/explore.mjs [folder for screenshots]
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { demo, launch, peek, rider, serve, skip, sleep, world } from './lib.mjs';

const ROUTE = 'groesbeek', KEYS = { left: 'ArrowLeft', on: 'ArrowUp', right: 'ArrowRight' }, out = process.argv[2];
if (out) mkdirSync(out, { recursive: true });
const stop = await serve();
const b = await launch();
const until = async (what, fn, ms = 60000) => { for (const t0 = Date.now(); Date.now() - t0 < ms; await sleep(150)) if (await fn().catch(() => false)) return; throw new Error('never: ' + what); };
let a;
const shot = async name => { if (out) await a.page.screenshot({ path: `${out}/${name}.png`, timeout: 90000 }); };

async function streets({ page }) {
  // A road north with a street to the west and one to the east of it, the one or the other first. Right and then left, or the other way
  // round, by key and by button: the last one pressed is the way, on the buttons and on the road.
  const WAYS = { left: 'linksaf', right: 'rechtsaf' };
  for (const [west, east] of [[700, 1100], [1100, 700]]) {
    await peek(page, `async app => { const { Explorer, graphOf } = await import('/js/engine/explore.js');
      const near = { x0: -4000, y1: 4000, w: 800, h: 800, cell: 10, at: () => 10 }, roads = [['tertiary', 'paved', [[0, -3900], [0, 700], [0, 1100], [0, 3900]]],
        ['residential', 'paved', [[-3900, ${west}], [0, ${west}]]], ['residential', 'paved', [[0, ${east}], [3900, ${east}]]]];
      const x = new Explorer(graphOf({ lat0: 52, lon0: 6, near, roads }), { lat: 52, lon: 6, dir: 0, name: 'Dorp' });
      app.start(true, { mode: 'explore', route: 'crossing' }, x.route, x); }`);
    await until('both turns', () => peek(page, 'app => { const t = app.session?.explorer.turns(app.session.ride.d || 0); return t.left && t.right; }'));
    for (const by of ['key', 'button']) for (const order of [['right', 'left'], ['left', 'right']]) for (const way of order) {
      await (by === 'key' ? page.keyboard.press(KEYS[way]) : page.locator(`.turns .${way}`).click());
      const now = await peek(page, `app => { const s = app.session, m = s.explorer.steps.findIndex((q, i, all) => i && (q.e !== all[i - 1].e) && s.explorer.graph.edges[q.e].k === 'residential');
        return { lit: [...document.querySelectorAll('.turns .btn')].filter(e => e.getAttribute('aria-pressed') === 'true').map(e => e.classList[e.classList.length - 1]), goes: s.explorer.graph.edges[s.explorer.steps[m].e].p.some(q => q[0] < 0) ? 'left' : 'right' }; }`);
      assert.deepEqual(now, { lit: [way], goes: way }, `${order.join(', then ')} by ${by}, the ${west < east ? 'left' : 'right'} one nearer`);
      await until('the line says so', () => page.evaluate(w => document.querySelector('.shelter').textContent.includes(w), WAYS[way]), 5000);
    }
    // A key after a button: the ring of the one pressed goes with it.
    await page.keyboard.press(KEYS.on);
    assert.ok(await page.evaluate(() => document.activeElement.matches('.turns .ahead[aria-pressed="true"]')), 'the ring is on the one taken');
    await peek(page, 'app => app.finish({ drop: true })');
  }
  console.log('ok  right and then left goes left, left and then right goes right, by key and by button, whichever comes first');
}

async function tour({ page }) {
  await page.getByRole('button', { name: /Alleen rijden/ }).click();
  const sheet = page.locator('dialog[open]');
  await sheet.getByRole('radio', { name: 'Verkennen' }).click();
  await until('the road', () => sheet.getByRole('button', { name: 'Start' }).isEnabled());
  assert.equal(await sheet.getByText('Finish', { exact: true }).count(), 0, 'no finish to choose');
  assert.equal(await sheet.getByText(/computerrijder/).count(), 0, 'nobody along');
  await shot('lobby');
  await sheet.getByRole('button', { name: 'Start' }).click();

  // The world of a first window is waited for; then off.
  // How it is; and that after a press of a button or key, at once, as the ride goes on meanwhile.
  const now = `const s = app.session, x = s?.explorer, [l, o, r] = document.querySelectorAll('.turns .btn'); return x && { d: s.ride.d, wait: s.wait, total: s.route.total, turns: x.turns(s.ride.d || 0),
    step: x.steps.indexOf(x.choice?.step), lit: [l, o, r].map(e => e.getAttribute('aria-pressed') === 'true'), off: [l.disabled, r.disabled], says: [l, o, r].map(e => e.getAttribute('aria-label')),
    line: document.querySelector('.shelter').textContent };`;
  const at = () => peek(page, `app => { ${now} }`);
  const press = (to, by) => peek(page, `app => { ${by === 'tap' ? `document.querySelector('.turns .${to === 'on' ? 'ahead' : to}').click()` : `dispatchEvent(new KeyboardEvent('keydown', { key: '${KEYS[to]}' }))`}; ${now} }`);
  await until('the ride', async () => (await at())?.wait === 0, 90000);
  await until('its world', () => page.evaluate(() => !document.querySelector('.world3d')?.hidden));
  await until('on the way', async () => (await at()).d > 150);
  await shot('ride');
  const x = await at();
  assert.deepEqual(x.lit, [false, true, false], 'straight on, until one chooses');
  assert.match(x.says[1], /^Rechtdoor/);

  // Every turn asked for is taken, and none that is taken back; the road ahead never ends, and nobody jumps.
  const kinds = { left: [0, 'linksaf'], right: [2, 'rechtsaf'] };
  await peek(page, 'app => { const x = app.session.explorer, ask = x.window; x.window = (...a) => (window.asked = ask.apply(x, a)); }');
  await peek(page, `app => { const s = app.session, seen = window.seen = { far: 0, short: Infinity, grade: 0, lines: '' }; let was = null;
    window.look = setInterval(() => { const r = s.ride, i = Math.floor(r.d / 10), q = s.route, y = (q.lat[i] + (q.lat[i + 1] - q.lat[i]) * (r.d / 10 - i)) * 111195, x = (q.lon[i] + (q.lon[i + 1] - q.lon[i]) * (r.d / 10 - i)) * 111195 * Math.cos(q.lat[0] / 57.3);
      if (was) seen.far = Math.max(seen.far, Math.hypot(x - was.x, y - was.y) - (r.d - was.d)); was = { x, y, d: r.d };
      seen.short = Math.min(seen.short, q.total - r.d); seen.grade = Math.max(seen.grade, Math.abs(s.grade));
      const l = document.querySelector('.shelter').textContent; if (!seen.lines.includes(l)) seen.lines += l + '; ';
      const e = s.explorer.end(r.d); if (e < r.d + 100) seen.end = e; }, 50); }`);
  for (const [way, by] of [['left', 'tap'], ['right', 'key']]) {
    await until(`a turn ${way}`, async () => (await at()).turns[way]?.in > 120);
    const [n, word] = kinds[way];
    if (way === 'left') {
      assert.equal((await press(way, by)).turns.chosen, way);
      assert.equal((await press('on', by)).turns.chosen, '', 'taken back');
    }
    const { d, turns, lit, step } = await press(way, by), end = d + turns[way].in;
    assert.equal(turns.chosen, way);
    assert.ok(lit[n] && !lit[1], `${way} is lit`);
    await shot(`chosen-${way}`);
    // On to it: some of the way at once, the last of it ridden.
    await peek(page, `async app => { const s = app.session; while (${end} - s.ride.d > 60) { s.ride.d += 20; s.explorer.go(s.ride.d); await new Promise(r => setTimeout(r, 60)); } }`);
    await until('near it', async () => (await at()).d > end - 35);
    await shot(`near-${way}`);
    await until('past it', async () => (await at()).d > end + 30);
    const { lines } = await page.evaluate(() => window.seen);
    assert.ok(lines.includes(word), `the line over the road said so: ${lines}`);
    await shot(`past-${way}`);
    assert.ok(await peek(page, `app => { const x = app.session.explorer, { way } = x.steps[${step}].ways.${way}[0]; return way.every(([e, s], i) => x.steps[${step} + 1 + i].e === e && x.steps[${step} + 1 + i].s === s); }`),
      `it went ${way}`);
    await until('the way ahead is finished', () => peek(page, 'app => { const { explorer: x, ride: { d } } = app.session; return window.asked?.roads && x.until(window.asked, d) > d + 390; }'), 90000);
    await shot(`built-${way}`);
  }

  // The next one does not come: some way past the turn the road ends, there one turns round, and rides on over the same road.
  await page.evaluate(() => { window.Real = Worker; window.Worker = class { postMessage() {} terminate() {} }; });
  let way = '';
  await until('a turn', async () => { const t = (await at()).turns; way = ['left', 'right'].find(w => t[w]?.in > 120 && t[w].in < 600); return way; });
  await page.evaluate(() => Object.assign(window.seen, { lines: '', end: 0 }));
  const turn = await press(way, 'key'), to = turn.d + turn.turns[way].in;
  await peek(page, `async app => { const s = app.session, x = s.explorer; while (!(x.built < s.ride.d + 120)) { s.ride.d += 20; x.go(s.ride.d); await new Promise(requestAnimationFrame); } }`);
  await until('the end is said', () => page.evaluate(() => /De weg houdt op/.test(window.seen.lines) && window.seen.end), 90000);
  const { end } = await page.evaluate(() => window.seen);
  await shot('ends');
  assert.ok(end > to, `it ends ${end - to} m past the turn`);
  await until('round', async () => (await at()).d > end + 25, 90000);
  await shot('round');
  const off = await peek(page, `async app => { const { at } = await import('/js/engine/route.js'); const q = app.session.route, a = at(q, ${end} - 20), b = at(q, ${end} + 20); return Math.hypot(a.lat - b.lat, a.lon - b.lon) * 111195; }`);
  assert.ok(off < 1, `back over the road one came by, ${off} m beside it`);
  await page.evaluate(() => { window.Worker = window.Real; });
  await peek(page, `app => { const s = app.session; s.ride.d = Math.max(s.ride.d, ${end} + 60); s.explorer.go(s.ride.d); }`);
  await page.evaluate(() => clearInterval(window.look));
  const seen = await page.evaluate(() => window.seen);
  assert.ok(seen.far < 0.5, `nobody jumps: ${seen.far} m`);
  assert.ok(seen.short > 1400, `the road goes on: ${seen.short} m`);
  assert.ok(seen.grade <= 0.2, `no wall: ${seen.grade}`);
  console.log('ok  left by a tap and right by a key, taken back and taken, on a world built along the way; and round where that is not there in time');

  // Kept, as any ride: how far, where, and what it was.
  await until('half a minute', () => peek(page, 'app => app.session.rec.samples.length > 31'));
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await page.getByRole('button', { name: /Stop en bewaar/ }).click();
  await until('the ride after it', () => peek(page, "app => app.screen === 'summary'"));
  const kept = await page.evaluate(async () => { const { rides } = await import('/js/store.js'); const r = (await rides.all())[0]; return { name: r.meta.name, n: r.samples.length, at: r.samples.at(-1).slice(5, 8), records: r.meta.records, race: r.meta.race }; });
  assert.match(kept.name, /^Op verkenning: /);
  assert.ok(kept.at[1] > 51 && kept.at[2] > 5, 'with its places');
  assert.ok(!kept.records && !kept.race, 'no times over it');
  await shot('kept');
  console.log('ok  the ride is kept, without times');
}

try {
  a = await rider(b, 'Jaap', { ftp: 260, color: 0, kg: 75 }, { set: { solo: { plan: { mode: 'ride', route: ROUTE, even: false, together: false, bots: 2 }, road: null, v: 2 }, detail3d: 0, scale3d: 0.5 } });
  await demo(a.page);
  await streets(a);
  if (world(ROUTE)) await tour(a); else skip(ROUTE, 'exploring its world');
  assert.deepEqual(a.errors, []);
} catch (e) {
  await shot('failed').catch(() => {});
  console.error(a?.errors);
  throw e;
} finally {
  await b.close();
  stop();
}
