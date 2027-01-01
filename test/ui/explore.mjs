// Exploring (docs/world3d.md, "Exploring"): alone, from the lobby's third
// choice, over the roads of a route's world. The buttons and the keys choose
// the next turn left and right, and take it back; the ride goes that way, on a
// world built anew along it, in which the rider does not jump, and it is kept
// as any other; where the next world does not come in time one turns round.
// First past the edge of the world, on land the server makes; and over streets
// made here, without a world: one turn takes the place of the other. And past
// the finish of a route, which one rides on from in the same way. Five
// minutes: node test/ui/explore.mjs [folder for screenshots]
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { bakery, demo, launch, peek, rider, serve, skip, sleep, world } from './lib.mjs';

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

// Past the finish of a route the road goes on, over streets made here: till there the profile has the whole route, as at the start, and no
// turns to choose; from there on the road round me, and the three buttons. Nobody rides back, and the ride keeps its time.
async function onwards({ page }) {
  await peek(page, `async app => { const [{ graphOf, onward }, { build }] = await Promise.all([import('/js/engine/explore.js'), import('/js/engine/route.js')]);
    const near = { x0: -4000, y1: 4000, w: 800, h: 800, cell: 10, at: () => 10 }, roads = [['tertiary', 'paved', [[0, -3900], [0, 500], [0, 3900]]], ['residential', 'paved', [[0, 500], [3900, 500]]]];
    const route = build('Heuvel', Array.from({ length: 101 }, (_, i) => ({ lat: 52 + (i * 10 - 1000) / 111195.08, lon: 6, ele: 10 })));
    app.start(true, { mode: 'ride', route: 'heuvel', finish: { laps: 1 }, even: false }, route);
    window.on = onward(graphOf({ lat0: 52, lon0: 6, near, roads }), route, app.session.ends); }`);
  const now = () => peek(page, `app => { const s = app.session, r = s.route, i = Math.floor(s.ride.d / 10); return { d: s.ride.d, y: (r.lat[i] - 52) * 111195, ends: s.ends, fin: s.times.fin, turns: document.querySelectorAll('.turns .btn').length,
    zoom: document.querySelector('.course').dataset.zoom, says: document.querySelector('.course').innerText, flag: document.querySelector('.moment')?.innerText || '' }; }`);
  await until('riding', () => peek(page, 'app => app.session.rec.samples.length > 1'));
  const start = await now();
  assert.deepEqual([start.zoom, start.turns, Math.round(start.ends)], ['all', 0, 1000]);
  await peek(page, 'app => { const s = app.session; s.goOn(window.on); s.ride.d = s.ends - 40; }');
  assert.equal((await now()).turns, 0, 'not before the line');
  let flag = '';
  await until('the buttons', async () => { const x = await now(); flag ||= /^Finish!/.test(x.flag) ? x.flag : ''; return x.turns === 3; });
  assert.match(flag, /De weg gaat door: kies zelf waarheen/);
  const past = await now();
  assert.equal(past.zoom, 'near');
  assert.ok(past.fin > 0 && past.d > past.ends, JSON.stringify(past));
  await shot('past-the-finish');
  await until('on', async () => (await now()).d > past.ends + 120);
  const far = await now();
  assert.ok(far.y > 100, `on past the line, not back: ${far.y} m`);
  await page.keyboard.press(KEYS.right);
  assert.equal(await peek(page, 'app => app.session.explorer.turns(app.session.ride.d).chosen'), 'right');
  await page.locator('.course').click();
  await until('how far it is explored', async () => /km verkend/.test((await now()).says));
  await peek(page, 'app => app.finish({ drop: true })');
  console.log('ok  past the finish of a route the road goes on, with the three buttons; until there the whole route on the profile');
}

// The same on a real route in 3D: its roads come some way before the end, and its world is drawn on past it.
async function finish({ page }) {
  await peek(page, `async app => { const { unpack } = await import('/js/engine/route.js');
    app.start(true, { mode: 'ride', route: '${ROUTE}', finish: { laps: 1 }, even: false, sky: {} }, unpack(await (await fetch('/roads/${ROUTE}.json')).json())); }`);
  await until('its world', () => peek(page, "app => app.session.rec.samples.length > 1 && !document.querySelector('.world3d')?.hidden"), 90000);
  await peek(page, 'app => { const s = app.session; s.ride.d = s.ends - 90; }');
  await until('the roads past the end', () => peek(page, 'app => app.session.explorer'), 90000);
  await until('the buttons', () => peek(page, "app => app.session.ride.d > app.session.ends && document.querySelectorAll('.turns .btn').length === 3"));
  await until('a world built round me, and on in it', () => peek(page, `app => { const { ride: { d }, ends } = app.session; return d > ends + 120 && !document.querySelector('.world3d').hidden; }`), 90000);
  await shot('finish');
  await peek(page, 'app => app.finish({ drop: true })');
  console.log('ok  past the finish of a real route, in its world');
}

// Past the edge of the world: the server (one that is played) is asked for the land beside it, the nearest square first and one at a time, and
// where the road ended one rides on, in 3D, and does not jump.
async function beyond({ page }, baker) {
  await peek(page, `async app => { const [{ explorerOf }, { unpack }] = await Promise.all([import('/js/screens/explore.js'), import('/js/engine/route.js')]);
    const { graph: g, constructor: Explorer } = await explorerOf('${ROUTE}', unpack(await (await fetch('/roads/${ROUTE}.json')).json())), kx = 111195.08 * Math.cos(g.lat0 * Math.PI / 180);
    // A road that ends at the edge, straight for its last 150 m.
    const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), [a, b] = g.nodes.flatMap((p, i) => (g.at[i].length === 1 && Math.min(...p.map((v, k) => Math.min(Math.abs(v - g.box[2 * k]), Math.abs(v - g.box[2 * k + 1])))) < 0.2 ? [g.at[i][0]] : []))
      .flatMap(([e, s]) => { const { k, p } = g.edges[e], q = s > 0 ? p : [...p].reverse(); return /residential|unclassified|tertiary|secondary|primary/.test(k) && far(q[0], q[1]) > 155 ? [q] : []; })[0], t = 150 / far(a, b);
    const x = new Explorer(g, { lat: g.lat0 + (a[1] + (b[1] - a[1]) * t) / 111195.08, lon: g.lon0 + (a[0] + (b[0] - a[0]) * t) / kx, dir: Math.atan2(a[0] - b[0], a[1] - b[1]) * 180 / Math.PI, name: 'Rand' });
    window.edge = 300; window.box = g.box; window.asked = null; const ask = x.window; x.window = (...v) => (window.asked = ask.apply(x, v));
    window.out = d => { const r = x.route, i = Math.floor(d / 10), X = (r.lon[i] - g.lon0) * kx, Y = (r.lat[i] - g.lat0) * 111195.08; return Math.max(g.box[0] - X, X - g.box[1], g.box[2] - Y, Y - g.box[3]); };
    app.start(true, { mode: 'explore', route: '${ROUTE}', sky: {} }, x.route, x); }`);
  await until('the land is asked for', async () => baker.posts.length > 0);
  const { square, origin, far } = baker.posts[0];
  assert.ok(square.every(Number.isInteger) && origin.every(v => Math.abs(v * 1e6 - Math.round(v * 1e6)) < 1e-3) && far === false, JSON.stringify(baker.posts[0]));
  assert.ok(await page.evaluate(() => window.out(window.edge + 100) < 0), 'round at the edge as long as there is none');
  await sleep(2500);
  assert.equal(baker.posts.length, 1, 'one at a time');
  const there = { state: 'done', index: [{ from: 0, to: 1, at: 0, file: '0-0123456789ab.bin' }] };
  baker.next = there;
  for (const key of baker.said.keys()) baker.said.set(key, there);
  await until('the road goes on', () => page.evaluate(() => window.out(window.edge + 100) > 60));
  await until('its world', () => page.evaluate(() => !document.querySelector('.world3d')?.hidden), 90000);
  await peek(page, `async app => { const s = app.session; while (s.ride.d < window.edge + 60) { s.ride.d += 10; s.explorer.go(s.ride.d); await new Promise(r => setTimeout(r, 60)); } }`);
  await until('built with that land', () => page.evaluate(() => window.asked?.land.length), 90000);
  await until('and drawn', () => peek(page, 'app => { const { explorer: x, ride: { d } } = app.session; return window.asked?.roads && window.asked.land.length && x.until(window.asked, d) > d + 50; }'), 90000);
  await shot('beyond');
  assert.ok(await page.evaluate(() => !document.querySelector('.world3d').hidden && window.out(300) > -30));
  const all = baker.posts.map(p => String(p.square));
  assert.equal(new Set(all).size, all.length, `each square once: ${all}`);
  await peek(page, 'app => app.finish({ drop: true })');
  console.log('ok  past the edge of the world, on land the server makes: the nearest square first, one at a time, and the road goes on in it');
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
  const set = { solo: { plan: { mode: 'ride', route: ROUTE, even: false, together: false, bots: 2 }, road: null, v: 2 }, detail3d: 0, scale3d: 0.5 };
  if (world(ROUTE)) {
    const baker = Object.assign(bakery(), { land: `web/worlds/${ROUTE}.bin`, next: { state: 'baking' } });
    a = await rider(b, 'Rand', { ftp: 260 }, { set, before: baker.serve });
    await demo(a.page);
    await beyond(a, baker);
    assert.deepEqual(a.errors, []);
    await a.ctx.close();
  }
  a = await rider(b, 'Jaap', { ftp: 260, color: 0, kg: 75 }, { set });
  await demo(a.page);
  await streets(a);
  await onwards(a);
  if (world(ROUTE)) { await finish(a); await tour(a); } else skip(ROUTE, 'exploring its world');
  assert.deepEqual(a.errors, []);
} catch (e) {
  await shot('failed').catch(() => {});
  console.error(a?.errors);
  throw e;
} finally {
  await b.close();
  stop();
}
