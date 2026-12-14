// A group of three, in three browsers: the lobby, the call, a workout with a
// coach, a route with drafting, a lost connection, the results, a race to a
// line. About four minutes: node test/ui/group.mjs [folder for screenshots]
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { demo, launch, legs, peek, rider, serve, sleep } from './lib.mjs';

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
    assert.match(codes[x][y] || '', /^\d{4} \d{4} \d{4} \d{4}$/);
    assert.equal(codes[x][y], codes[y][x], `${x} and ${y} see one code`);
  }
  assert.notEqual(codes.Jaap.Sanne, codes.Jaap.Bram);
  console.log('ok  the safety code of each two in the call is the same on both screens');

  // How steep a climb feels is each one's own, chosen with the road: also
  // by who does not pick the road.
  const steep = r => r.page.evaluate(async () => (await import('/js/store.js')).me.steep);
  await c.page.getByRole('button', { name: 'Helling: meer' }).click();
  await until('Bram’s slope', async () => (await steep(c)) === 0.6);
  assert.equal(await c.page.getByRole('group', { name: 'Helling' }).locator('output').innerText(), '60%');
  assert.equal(await steep(a), 0.5, 'only his');
  console.log('ok  the slope chosen in the lobby with the road, by each rider for themselves');

  // A workout, with Sanne as the coach. Everyone reads what it is for.
  await a.page.getByRole('radio', { name: 'Training' }).click();
  await a.page.getByRole('button', { name: /Wijzig/ }).first().click();
  await shot(a, 'workouts-phone');
  await a.page.getByRole('button', { name: /^VO2max/ }).click();
  await a.page.getByRole('button', { name: /Geen coach/ }).click();
  await a.page.locator('dialog').getByRole('button', { name: 'Sanne' }).click();
  await until('Sanne coaches', () => peek(s.page, '(app, net) => net.room.coach === net.you'));
  await c.page.getByText('Vijf keer drie minuten heel hard, met evenveel rust', { exact: false }).waitFor();
  assert.equal(await c.page.getByRole('button', { name: 'Helling: meer' }).count(), 0, 'a workout on ERG feels no slope');
  await shot(c, 'lobby-tablet');
  await s.page.getByRole('button', { name: /Start de rit/ }).click();
  for (const r of all) await until('the ride', () => peek(r.page, '(app) => app.session?.elapsed > 1'));
  await s.page.getByRole('button', { name: 'Volgende stap' }).click();
  const want = r => peek(r.page, '(app) => app.session.target().watts');
  await until('115% of 260 W', async () => (await want(a)) === 299);
  assert.equal(await want(c), 357, '115% of 310 W');
  // The level by 1%: taps quicker than the room answers add up.
  for (let i = 0; i < 3; i++) await s.page.getByRole('button', { name: /Niveau voor iedereen: minder/ }).click();
  await until('97% of that', () => peek(a.page, '(app, net) => net.room.clock.level === 0.97'));
  await s.page.getByRole('button', { name: /Niveau voor iedereen: meer/ }).click();
  await s.page.getByRole('button', { name: /Niveau voor iedereen: meer/ }).click();
  await until('99% of that', async () => (await want(a)) === 296);
  await shot(a, 'coach-says-phone');
  // The coach's word stays 8 s, to be read on the bike; then it stays in the
  // line over the road, until the next.
  const noteOf = r => r.page.evaluate(() => { const n = document.getElementById('note'); return n.classList.contains('show') ? n.textContent : ''; });
  await until('the coach says it', async () => (await noteOf(a)) === 'Coach: iedereen 99%', 3000);
  await sleep(5000);
  assert.equal(await noteOf(a), 'Coach: iedereen 99%', 'still there after 5 s');
  await until('then in the line over the road', () => a.page.evaluate(() => document.querySelector('.shelter').textContent === 'Coach: iedereen 99%'), 6000);
  await s.page.getByRole('button', { name: /Niveau van Bram/ }).click();
  await s.page.getByRole('button', { name: /Bram: minder/ }).click();
  await until('Bram a little less', async () => (await want(c)) === Math.round(310 * 1.15 * 0.99 * 0.95));
  assert.equal(await want(a), 296, 'the others stay as they were');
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
  // Who is not the coach taps another's tile for what its % is.
  await a.page.getByRole('button', { name: /^Bram\b.*tik voor wat de cijfers zeggen$/ }).click();
  await a.page.getByRole('dialog', { name: '% van je FTP' }).getByText('Op de tegel van Bram: de watts, het % van de eigen FTP en de hartslag.').waitFor();
  await a.page.keyboard.press('Escape');
  console.log('ok  the coach sets level (by 1%), step, cadence, heart rate (of the threshold too) and one rider; each gets their own watts; '
    + 'the others tap a tile for what its % is');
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
  // How much out of the wind, with a ? beside it for what that is.
  const asks = r => r.page.locator('.shelter').getByRole('button', { name: 'Uitleg: Uit de wind' });
  let sheltered;
  await until('out of the wind, with its ?', async () => { for (const r of all) if (await asks(r).count()) return (sheltered = r); }, 10000);
  assert.match(await sheltered.page.locator('.shelter').innerText(), /^\d+% uit de wind$/);
  await asks(sheltered).click();
  await sheltered.page.getByRole('dialog', { name: 'Uit de wind' }).getByText(/vlak achter een ander, in het wiel/).waitFor();
  await sheltered.page.keyboard.press('Escape');
  const name = await second();
  const who = all.find(r => r.name === name);
  await legs(who.page, (await peek(who.page, '(app) => app.session.ride.ftp')) * 1.3);
  await until(`${name} pushes to the front`, async () => (await first()) === name, 25000);
  console.log(`ok  drafting on the route, and ${name} pushed to the front`);
  await sleep(1200);
  await shot(who, 'attack-' + name);
  assert.match(await who.page.locator('.race').innerText(), /^1e van 3\n/, 'the place, on the bike');
  // The gap to each of the others, in seconds and metres: the metres left
  // out only when less than 5 m apart (slow, up a hill). No targets to set
  // on a ride without a workout.
  const apart = () => peek(a.page, `async (app) => {
    const { gaps } = await import('/js/engine/race.js');
    const all = app.session.racers;
    const m = Object.fromEntries(gaps(all.find(o => o.me), all.filter(o => !o.me), app.session.since).map(o => [o.name, o.m]));
    return [...document.querySelectorAll('.race .gap')].map(g => [g.textContent, m[g.querySelector('b').textContent]]);
  }`);
  await until('the gaps to both', async () => (await apart()).filter(([t, m]) => /^(Sanne|Bram)(in (het|je) wiel|\d+ s · [\d,]+ k?m)$/.test(t)
    || (/^(Sanne|Bram)\d+ s$/.test(t) && m < 8)).length === 2, 5000);
  assert.equal(await s.page.getByRole('button', { name: 'Extra doelen' }).count(), 0, 'no targets without a workout');
  await until('the yellow ring for who is in front', () => a.page.evaluate(n => document.querySelector('.tile.first')?.textContent.includes(n === 'Jaap' ? 'Jij' : n), name), 5000);

  // A race to a line: the coach sets a finish, which turns equal effort off
  // and is told to the others. Who is in stops and saves; the result there
  // grows as the others come in, through the room.
  await s.page.getByRole('button', { name: 'Stop', exact: true }).click();
  await s.page.getByRole('button', { name: /Stop de rit voor/ }).click();
  for (const r of all) await r.page.getByRole('button', { name: 'Terug' }).click();
  await s.page.getByRole('button', { name: 'Finish: meer' }).click();
  await until('a race', () => peek(a.page, '(app, net) => net.room.plan.finish?.laps === 1 && net.room.plan.even === false'));
  await c.page.getByText(/^Een wedstrijd: de finish is na 1 ronde, [\d,]+ km\.$/).waitFor();
  // A short one, for the check.
  await peek(s.page, "(app, net) => net.send({ t: 'plan', plan: { ...net.room.plan, finish: { km: 0.7 } } })");
  await until('the short line', () => peek(a.page, '(app, net) => net.room.plan.finish?.km === 0.7'));
  await legs(a.page, 330);
  await legs(c.page, 330);
  await legs(s.page, 70);
  await s.page.getByRole('button', { name: /Start de rit/ }).click();
  await until('Jaap is in', () => peek(a.page, '(app) => app.session?.times.fin > 0'), 120000);
  await until('in, and where', async () => /^Binnen: [12]e van 3\n\d:\d\d$/.test(await a.page.locator('.race').innerText()), 5000);
  await until('the others know', () => peek(c.page, '(app, net) => net.room.riders.find(r => r.name === "Jaap").times?.fin > 0'), 5000);
  await a.page.getByRole('button', { name: 'Stop', exact: true }).click();
  await a.page.getByRole('button', { name: /Stop en bewaar mijn rit/ }).click();
  const result = a.page.locator('.board', { has: a.page.getByRole('heading', { name: 'Uitslag' }) }).locator('.places li');
  await until('the result', async () => (await result.count()) === 3, 5000);
  // Bram, as hard on more kilos, is in a wheel or some seconds after Jaap:
  // his time comes to the result through the room.
  await until('Bram in too', async () => (await result.allInnerTexts()).some(t => /^[12]\s+Bram\s/.test(t)), 30000);
  assert.match(await result.nth(2).innerText(), /^–\s+Sanne\s+niet binnen$/);
  await shot(a, 'result-phone');
  // Sanne crosses the line while her connection is away: the time sent then
  // never came, so it goes again once she is back.
  await peek(s.page, '(app) => { window.sockets.at(-1).close(); app.session.ride.d = app.session.finish - 0.5; }');
  await until('Sanne is in', () => peek(s.page, '(app) => app.session?.times.fin > 0'), 120000);
  await until('and on Jaap’s result', async () => /^3\s+Sanne\s+\+[\d,:]+( s)?$/.test(await result.nth(2).innerText()), 5000);
  await until('kept with his ride', () => a.page.evaluate(async () => { const { rides } = await import('/js/store.js'); const [r] = await rides.all(); return r.meta.race.riders.find(x => x.name === 'Sanne').times.fin > 0; }), 5000);
  console.log('ok  a race to a line: the place on the bike, the times through the room, again after a lost connection; a result that grows as the others come in');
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
