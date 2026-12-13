// A group of three, in three browsers: the lobby, the call, a workout with a
// coach, a route with drafting, a lost connection, the results; the roles
// handed over, two tabs, a place taken up on another screen, one freed and
// back, one put out.
// About three minutes: node test/ui/group.mjs [folder for screenshots]
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { URL, demo, launch, legs, peek, rider, serve, sleep } from './lib.mjs';

const out = process.argv[2];
if (out) mkdirSync(out, { recursive: true });
const shot = async (r, name) => { if (out) await r.page.screenshot({ path: `${out}/${name}.png` }); };
const stop = await serve();
const b = await launch();
const all = [];
const until = async (what, fn, ms = 15000) => { for (const t0 = Date.now(); Date.now() - t0 < ms; await sleep(150)) if (await fn()) return; throw new Error('never: ' + what); };
try {
  // The drawn road: three browsers drawing the 3D world in software on one
  // machine would slow each other down, and the riders with them.
  const set = { world3d: false };
  const a = await rider(b, 'Jaap', { ftp: 260, kg: 75, color: 0, maxhr: 188 }, { set });
  all.push(a);
  await shot(a, 'home-phone');
  await demo(a.page);
  await a.page.getByRole('button', { name: /Samen rijden/ }).click();
  const code = (await a.page.textContent('.code')).trim();
  const s = await rider(b, 'Sanne', { ftp: 190, kg: 62, color: 3, maxhr: 192 }, { path: code, width: 844, height: 390, set });
  const c = await rider(b, 'Bram', { ftp: 310, kg: 84, color: 1, maxhr: 180 }, { path: code, width: 1180, height: 820, set });
  all.push(s, c);
  await demo(s.page);
  await demo(c.page);
  for (const r of all) await r.page.getByRole('button', { name: /Bel mee/ }).click();
  for (const r of all) await until(`${r.name} sees the others`, () => peek(r.page, '(app, net, call) => net.room?.riders.length === 3 && net.room.riders.every(x => x.ready && call.video(x.id)?.videoWidth > 0)'));
  console.log('ok  three riders, everyone sees everyone');
  await shot(a, 'lobby-phone');
  // A safety code for each two, from their keys: the same on both screens.
  const codes = {};
  for (const r of all) {
    await r.page.getByRole('button', { name: 'Vergelijk de veiligheidscode' }).click();
    const d = r.page.getByRole('dialog', { name: 'Veiligheidscode' });
    await d.locator('.safety').nth(1).waitFor();
    codes[r.name] = Object.fromEntries(await d.locator('.field').evaluateAll(fs => fs.map(f => [f.querySelector('b').textContent, f.querySelector('.safety').textContent])));
    await r.page.keyboard.press('Escape');
  }
  for (const [x, y] of [['Jaap', 'Sanne'], ['Jaap', 'Bram'], ['Sanne', 'Bram']]) {
    assert.match(codes[x][y] || '', /^\d{4} \d{4}$/);
    assert.equal(codes[x][y], codes[y][x], `${x} and ${y} see one code`);
  }
  assert.notEqual(codes.Jaap.Sanne, codes.Jaap.Bram);
  console.log('ok  the safety code of each two in the call is the same on both screens');

  // A workout, with Sanne as the coach.
  await a.page.getByRole('radio', { name: 'Training' }).click();
  await a.page.getByRole('button', { name: /Wijzig/ }).first().click();
  await shot(a, 'workouts-phone');
  await a.page.getByRole('button', { name: /^VO2max/ }).click();
  await a.page.getByRole('button', { name: /Geen coach/ }).click();
  await a.page.locator('dialog').getByRole('button', { name: 'Sanne' }).click();
  await until('Sanne coaches', () => peek(s.page, '(app, net) => net.room.coach === net.you'));
  await shot(c, 'lobby-tablet');
  await s.page.getByRole('button', { name: /Start de rit/ }).click();
  for (const r of all) await until('the ride', () => peek(r.page, '(app) => app.session?.elapsed > 1'));
  await s.page.getByRole('button', { name: 'Volgende stap' }).click();
  const want = r => peek(r.page, '(app) => app.session.target().watts');
  await until('115% of 260 W', async () => (await want(a)) === 299);
  assert.equal(await want(c), 357, '115% of 310 W');
  await s.page.getByRole('button', { name: /Niveau voor iedereen: minder/ }).click();
  await until('95% of that', async () => (await want(a)) === 284);
  await shot(a, 'coach-says-phone');
  // The coach's word stays 8 s, to be read on the bike; then it stays in the
  // line over the road, until the next.
  const noteOf = r => r.page.evaluate(() => { const n = document.getElementById('note'); return n.classList.contains('show') ? n.textContent : ''; });
  await until('the coach says it', async () => (await noteOf(a)) === 'Coach: iedereen 95%', 3000);
  await sleep(5000);
  assert.equal(await noteOf(a), 'Coach: iedereen 95%', 'still there after 5 s');
  await until('then in the line over the road', () => a.page.evaluate(() => document.querySelector('.shelter').textContent === 'Coach: iedereen 95%'), 6000);
  await s.page.getByRole('button', { name: /Niveau van Bram/ }).click();
  await s.page.getByRole('button', { name: /Bram: minder/ }).click();
  await until('Bram a little less', async () => (await want(c)) === Math.round(310 * 1.15 * 0.95 * 0.95));
  assert.equal(await want(a), 284, 'the others stay as they were');
  await s.page.keyboard.press('Escape');
  await s.page.getByRole('button', { name: 'Extra doelen' }).click();
  // The threshold chosen before there is a ceiling, and kept: the first + is of it.
  const lt = () => peek(s.page, '(app, net) => net.room.clock.lt || 0');
  await s.page.getByRole('radio', { name: 'drempel' }).click();
  assert.equal(await s.page.getByRole('radio', { name: 'drempel' }).getAttribute('aria-checked'), 'true', 'it stays on the threshold');
  await s.page.getByRole('button', { name: /Hartslag: meer/ }).click();
  await until('95% of the threshold', () => peek(a.page, '(app) => app.session.target().hr === Math.round(0.95 * Math.round(0.9 * 188))'));
  await until('Targets is on', async () => / on/.test(await s.page.locator('.aim-btn').getAttribute('class')));
  for (const x of [1, 1.05, 1.1, 0]) {
    await sleep(250);
    await s.page.getByRole('button', { name: /Hartslag: meer/ }).click();
    await until(`the threshold at ${x}`, async () => (await lt()) === x);
  }
  await sleep(250);
  assert.equal(await s.page.getByRole('radio', { name: 'drempel' }).getAttribute('aria-checked'), 'true', 'off, still of the threshold');
  await s.page.getByRole('radio', { name: 'maximum' }).click();
  await s.page.getByRole('button', { name: /Trapfrequentie: meer/ }).click();
  await s.page.getByRole('button', { name: /Hartslag: meer/ }).click();
  await shot(s, 'targets-sideways');
  await until('targets', () => peek(a.page, '(app) => { const t = app.session.target(); return t.rpm === 90 && t.hr === Math.round(188 * 0.85); }'));
  await s.page.keyboard.press('Escape');
  assert.equal(await a.page.getByRole('button', { name: 'Volgende stap' }).count(), 0, 'only the coach runs the workout');
  console.log('ok  the coach sets level, step, cadence, heart rate (of the threshold too) and one rider; each gets their own watts');
  await sleep(9000);
  for (const r of all) await shot(r, 'training-' + r.name);

  // The connection drops, and the ride goes on.
  const before = await peek(a.page, '(app) => app.session.ride.d');
  await a.page.evaluate(() => window.sockets.at(-1).close());
  await until('Jaap is gone', () => peek(a.page, '(app, net) => !net.online'), 3000);
  await until('Jaap is back', () => peek(a.page, '(app, net) => net.online && app.session && app.session.others.length === 2'), 25000);
  assert.ok((await peek(a.page, '(app) => app.session.ride.d')) > before, 'and rode on meanwhile');
  await until('the call is back', () => peek(a.page, '(app, net, call) => net.room.riders.every(x => call.video(x.id)?.videoWidth > 0)'), 25000);
  console.log('ok  a lost connection: rode on, came back to the same place and the call');
  await until('a ride worth saving', () => peek(a.page, '(app) => app.session.rec.samples.length > 34'), 30000);
  await s.page.getByRole('button', { name: 'Stop', exact: true }).click();
  await s.page.getByRole('button', { name: /Stop de rit voor/ }).click();
  await a.page.waitForSelector('.stats');
  await sleep(300);
  // The note that says so lies under the results' title, not over it.
  for (const r of [a, c]) {
    const [text, top, under] = await r.page.evaluate(() => { const n = document.getElementById('note'); return [n.textContent, n.getBoundingClientRect().top, document.querySelector('#app h1').getBoundingClientRect().bottom]; });
    assert.equal(text, 'De rit is gestopt.');
    assert.ok(top >= under, `${r.name}: the note under the title (${top} ${under})`);
  }
  await shot(a, 'results-phone');
  await shot(c, 'results-tablet');
  assert.equal(await peek(a.page, '(app) => app.session'), null);
  for (const r of all) await r.page.getByRole('button', { name: 'Terug' }).click();

  // A route, real legs: the front is for who pushes.
  await a.page.getByRole('radio', { name: 'Route rijden' }).click();
  for (const r of all) await legs(r.page, await peek(r.page, '(app, net) => Math.round(net.room.riders.find(x => x.id === net.you).ftp * 0.75)'));
  await s.page.getByRole('button', { name: /Start de rit/ }).click();
  await until('rolling', () => peek(a.page, '(app) => app.session?.rec.samples.length > 47'), 70000);
  const spots = () => peek(a.page, '(app, net) => Object.fromEntries([[net.you, app.session.ride.d], ...app.session.others.map(o => [o.id, o.d])].map(([id, d]) => [net.room.riders.find(r => r.id === id).name, d]))');
  const first = async () => Object.entries(await spots()).sort((x, y) => y[1] - x[1])[0][0];
  const second = async () => Object.entries(await spots()).sort((x, y) => y[1] - x[1])[1][0];
  for (const r of all) await shot(r, 'route-' + r.name);
  const cf = await peek(c.page, '(app) => app.session.ride.cf');
  assert.ok(cf < 0.7 || (await first()) === 'Bram', `Bram shelters: ${cf}`);
  const name = await second();
  const who = all.find(r => r.name === name);
  await legs(who.page, (await peek(who.page, '(app) => app.session.ride.ftp')) * 1.3);
  await until(`${name} pushes to the front`, async () => (await first()) === name, 25000);
  console.log(`ok  drafting on the route, and ${name} pushed to the front`);
  await sleep(1200);
  await shot(who, 'attack-' + name);

  // The roles during the ride: the coach hands hers to Bram, the host his to Sanne.
  const ids = Object.fromEntries(await peek(a.page, '(app, net) => net.room.riders.map(r => [r.name, r.id])'));
  const tile = (r, id) => r.page.locator(`.faces .tile[data-id="${id}"]`);
  const dialog = r => r.page.locator('dialog[open]').last();
  await tile(s, ids.Bram).click();
  await shot(s, 'rider-sheet-sideways');
  await dialog(s).getByRole('button', { name: 'Maak Bram coach' }).click();
  for (const r of all) await until(`${r.name} sees Bram coach`, () => peek(r.page, `(app, net) => net.room.coach === '${ids.Bram}'`));
  await tile(a, ids.Sanne).click();
  await dialog(a).getByRole('button', { name: 'Maak Sanne host' }).click();
  await until('Sanne hosts', () => peek(s.page, `(app, net) => net.room.host === '${ids.Sanne}'`));
  await until('Jaap no longer leads', async () => (await a.page.locator('.faces button.tile:not(.mine)').count()) === 0);
  console.log('ok  in the ride the coach hands her role over, the host his');

  // Two tabs of one browser are two riders; a reload keeps its place, and a
  // duplicated tab, with a copy of the other's place, takes a new one.
  const tab = async (seat = null) => {
    const p = await c.ctx.newPage();
    p.on('pageerror', e => c.errors.push(`Bram, another tab: ${e.stack || e.message}`));
    if (seat) await p.addInitScript(v => sessionStorage.setItem('waaier.seat', v), seat);
    await p.goto(URL + code);
    await until('another tab in the room', () => peek(p, '(app, net) => net.online && !!app.session'));
    return p;
  };
  const you = p => peek(p, '(app, net) => net.you');
  const other = await tab();
  const two = await you(other);
  await other.reload();
  await until('the reload in its place', async () => (await peek(other, '(app, net) => net.online')) && (await you(other)) === two);
  const copy = await tab(await c.page.evaluate(() => sessionStorage.getItem('waaier.seat')));
  const three = await you(copy);
  assert.equal(new Set([ids.Bram, two, three]).size, 3, 'three tabs, three places');
  // Each its own recording, not the first tab's, which it keeps (live).
  const started = p => peek(p, '(app) => app.session.rec.meta.start');
  assert.equal(new Set([await started(c.page), await started(other), await started(copy)]).size, 3, 'three tabs, three recordings');
  assert.ok(await peek(c.page, `(app, net) => net.online && net.you === '${ids.Bram}' && net.room.riders.length === 5`), 'the first tab keeps its place');
  await copy.close();
  await until('the copy away', () => peek(s.page, `(app, net) => net.room.riders.some(r => r.id === '${three}' && !r.on)`));
  await tile(s, three).click();
  await dialog(s).getByRole('button', { name: 'Plek vrijgeven' }).click();
  await until('its place free', () => peek(a.page, `(app, net) => !net.room.riders.some(r => r.id === '${three}')`));
  console.log('ok  two tabs, two places; a reload keeps its own, a duplicated tab takes a new one; a place freed');

  // The second tab's screen is gone; Bram goes on on another: asks for his
  // place, the host says yes, and he rides on in it.
  await other.close();
  await until('the second tab away', () => peek(s.page, `(app, net) => net.room.riders.some(r => r.id === '${two}' && !r.on)`));
  const laptop = await rider(b, 'Bram', { ftp: 310, kg: 84, color: 1, maxhr: 180 }, { path: code, width: 1180, height: 820, set });
  all.push(laptop);
  await laptop.page.getByRole('dialog', { name: 'Reed je al mee?' }).getByRole('button', { name: 'Bram', exact: true }).click();
  await laptop.page.getByRole('dialog', { name: 'Even wachten' }).waitFor();
  // On the bike no sheet in the way: a note, and the place's tile asks.
  const asks = r => r.page.locator(`.faces .tile.asked[data-id="${two}"]`);
  await until('Sanne hears it', async () => /^Bram vraagt om de plek van Bram\. Tik op Bram/.test(await noteOf(s)));
  await asks(s).waitFor();
  await asks(c).waitFor();
  await shot(s, 'ask-sideways');
  assert.equal((await s.page.getByRole('dialog').count()) + (await c.page.getByRole('dialog').count()), 0, 'no sheet on the bike');
  await tile(s, two).click();
  await dialog(s).getByRole('button', { name: 'Ja, dat is Bram' }).click();
  await until('the laptop in that place', async () => (await peek(laptop.page, '(app, net) => net.online && !!app.session')) && (await you(laptop.page)) === two, 20000);
  await until('the coach\'s tile asks no more', async () => (await asks(c).count()) === 0);
  assert.equal(await peek(c.page, '(app, net) => net.room.coach === net.you'), true, 'the coach is still Bram, here');
  console.log('ok  a screen gone: its rider asks for the place on another, and rides on in it');

  // Bram's place is freed while his connection is gone: back, he rides on
  // in a new place, and is still the coach, with the coach's tools.
  let hold = true;
  await c.page.routeWebSocket(/\/ws$/, ws => { if (hold) ws.close(); else ws.connectToServer(); });
  await c.page.evaluate(() => window.sockets.at(-1).close());
  await until('Bram away', () => peek(s.page, `(app, net) => net.room.riders.some(r => r.id === '${ids.Bram}' && !r.on)`));
  await tile(s, ids.Bram).click();
  await dialog(s).getByRole('button', { name: 'Plek vrijgeven' }).click();
  await until('his place free', () => peek(s.page, `(app, net) => !net.room.riders.some(r => r.id === '${ids.Bram}')`));
  hold = false;
  await until('Bram back, in a new place', () => peek(c.page, `(app, net) => net.online && net.you !== '${ids.Bram}' && app.session?.you === net.you && net.room.coach === net.you`), 25000);
  assert.match(await noteOf(c), /^Je plek was intussen vrijgegeven/);
  await c.page.getByRole('button', { name: 'Extra doelen' }).waitFor();
  await until('his own tile, not a stranger\'s', async () => (await c.page.locator('.faces .tile.mine').getAttribute('data-id')) === (await you(c.page)));
  console.log('ok  a place freed while its rider was away: back in a new one, still the coach');

  // Out: the host puts Jaap out, and he cannot come back.
  await tile(s, ids.Jaap).click();
  await dialog(s).getByRole('button', { name: 'Uit de groep zetten' }).click();
  await dialog(s).getByRole('button', { name: 'Ja, zet Jaap eruit' }).click();
  await until('Jaap out', () => peek(s.page, `(app, net) => !net.room.riders.some(r => r.id === '${ids.Jaap}')`));
  const noteOf2 = p => p.evaluate(() => document.getElementById('note').textContent);
  await until('Jaap hears it', async () => (await noteOf2(a.page)) === 'Je bent uit deze groep gezet.');
  await until('Jaap off the road', () => peek(a.page, '(app, net) => !app.session && !net.online'));
  await a.page.goto(URL + code);
  await until('Jaap kept out', async () => (await noteOf2(a.page)) === 'Je bent uit deze groep gezet.' && !(await peek(a.page, '(app, net) => net.online')));
  console.log('ok  the host puts one out, who cannot come back');
  assert.deepEqual(all.flatMap(r => r.errors), []);
  assert.deepEqual(all.flatMap(r => r.outside), [], 'nothing asked of other sites: no photos unless chosen');
  console.log('ok  no errors in any browser, and nothing asked of another site');
} catch (e) {
  console.error('FAILED', e.message);
  console.error(all.flatMap(r => r.errors).join('\n'));
  for (const r of all) await shot(r, 'failed-' + r.name);
  process.exitCode = 1;
}
await b.close();
stop();
