// A coach on a laptop without a bike, and three riders on their phones, one in
// English: a ceiling for the heart rate, the messages, the group she comes
// back to after her tab closed, a race to its finish as her screen has it; the
// graphs (power, heart, stamina, curve) and the numbers of the ride, during it and after it.
// About two minutes: node test/ui/coach.mjs [folder for screenshots]
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { demo, launch, legs, pastRides, peek, rider, serve, sleep } from './lib.mjs';

const out = process.argv[2];
if (out) mkdirSync(out, { recursive: true });
const shot = async (r, name) => { if (out) await r.page.screenshot({ path: `${out}/${name}.png` }); };
const stop = await serve();
const b = await launch();
const all = [];
const until = async (what, fn, ms = 30000) => { for (const t0 = Date.now(); Date.now() - t0 < ms; await sleep(150)) if (await fn()) return; throw new Error('never: ' + what); };
try {
  const set = { world3d: false };
  const p = await rider(b, 'Pieter', { kg: 80, color: 0 }, { set, width: 1280, height: 800, touch: false });
  await p.page.getByRole('button', { name: /Samen rijden/ }).click();
  const code = (await p.page.textContent('.code')).trim();
  // Anna gave her maximum heart rate, Bert only his age, Carla speaks English.
  const phone = (name, me, more) => rider(b, name, me, { set, path: code, ...more });
  const anna = await phone('Anna', { ftp: 200, kg: 62, color: 2, maxhr: 190 });
  const bert = await phone('Bert', { ftp: 250, kg: 84, color: 4, age: 50 });
  const carla = await phone('Carla', { ftp: 220, kg: 66, color: 6, maxhr: 184 }, { lang: 'en', width: 844, height: 390 });
  all.push(p, anna, bert, carla);
  const riders = [anna, bert, carla];
  for (const r of riders) await demo(r.page);
  await until('three ready', () => peek(p.page, '(app, net) => net.room.riders.filter(x => x.ready).length === 3'));
  const open = r => r.page.locator('dialog[open]').last();
  // Carla lets the coach compare today with her own earlier rides: only once she turns it on, and only one number.
  await pastRides(carla.page);
  const beat = () => peek(p.page, "(app, net) => net.room.riders.find(x => x.name === 'Carla').beat");
  assert.equal(await beat(), undefined, 'off until turned on');
  await carla.page.locator('.gear-btn, .me-btn').first().click();
  await open(carla).getByRole('radio', { name: 'Fitness', exact: true }).click();
  await open(carla).getByRole('button', { name: /^From your last rides/ }).click();
  const share = carla.page.getByRole('switch', { name: 'Share my usual heart rate' });
  await share.click();
  await carla.page.getByText(/^The group gets: \d+ beats around your FTP\.$/).waitFor();
  await until('her usual heart rate at the coach', async () => (await beat()) > 120);
  await share.scrollIntoViewIfNeeded();
  await shot(carla, 'phone-share');
  await carla.page.keyboard.press('Escape');
  await carla.page.keyboard.press('Escape');
  console.log('ok  how a rider’s heart usually beats reaches the coach only once the rider shares it');
  await p.page.getByRole('radio', { name: 'Training' }).click();
  await p.page.getByRole('button', { name: /Start de rit/ }).click();
  await p.page.locator('.cboard').waitFor();
  let board = p.page.locator('.cboard');
  const row = name => board.locator('.cb-row', { hasText: name }).locator('.cb-state');
  const says = async name => (await row(name).innerText()).replace(/\s+/g, ' ');
  const spoken = r => r.page.evaluate(() => document.querySelector('.shout.show strong')?.textContent || '');
  const aim = r => peek(r.page, '(app) => app.session.target().watts');
  await until('each on target', async () => { for (const n of ['Anna', 'Bert', 'Carla']) if (!/^op doel doel \d+ W$/.test(await says(n))) return false; return true; });

  // The ride so far, kept on her device: a graph of each, the numbers to sort by; a rider's level in the row.
  const pick = (where, name) => where.locator('.cb-views').getByRole('radio', { name }).click();
  await until('some of the ride', () => peek(p.page, '(app) => app.session.team.secs > 12'));
  await pick(board, 'Grafieken');
  await until('a graph of each', async () => (await board.locator('.tm-graph .graph.power rect').count()) > 15 && (await board.locator('.tm-graph').count()) === 3);
  const plot = board.locator('.tm-graph', { hasText: 'Bert' }).locator('.large'), size = await plot.boundingBox();
  const last = await peek(p.page, '(app) => app.session.team.secs / 300'); // how far along the five minutes she rode
  await plot.click({ position: { x: size.width * (last > 1 ? 0.9 : 0.02), y: 20 } });
  const said = await board.locator('.tm-graph .readout').allInnerTexts();
  assert.ok(said.every(x => /^\d:\d\d: /.test(x)) && said.some(x => /\d+ W · \d+% · doel \d+/.test(x)), 'one moment, of all three: ' + said);
  await shot(p, 'coach-graphs');
  // The same of the heart, in its zones (Bert gave no maximum: one grey), of what is left, and the curve, which has no span to pick.
  const graph = async name => { await board.locator('.tm-pick').getByRole('radio', { name }).click(); };
  const colours = name => board.locator('.tm-graph', { hasText: name }).locator('.large rect').evaluateAll(l => [...new Set(l.map(e => e.style.fill))]);
  await graph('Hartslag');
  await until('hearts, on average', async () => /♡ gem\. \d+/.test(await board.locator('.tm-graph', { hasText: 'Anna' }).innerText()));
  assert.deepEqual(await colours('Bert'), ['var(--z1)']);
  assert.match(await board.locator('.tm-graph', { hasText: 'Bert' }).innerText(), /geen max\. opgegeven/);
  assert.equal(await board.locator('.tm-graph', { hasText: 'Anna' }).locator('.large .grid').count(), 4, 'the edges of five zones');
  await shot(p, 'coach-heart');
  await graph('Stamina');
  await until('what each has left', async () => (await board.locator('.tm-graph .readout').allInnerTexts()).every(x => /^nu \d+% · laagste \d+%/.test(x)));
  await shot(p, 'coach-stamina');
  await graph('Curve');
  await until('a curve of each', async () => (await board.locator('.graph.curve .best').count()) === 3);
  assert.equal(await board.locator('.tm-pick').getByRole('radio', { name: '20 min' }).count(), 0);
  await shot(p, 'coach-curve');
  await graph('Vermogen');
  await pick(board, 'Cijfers');
  await board.getByRole('button', { name: 'gem. W' }).click();
  const col = await board.locator('.tm-table tbody tr:not(.mean) td:nth-of-type(2)').allInnerTexts();
  assert.deepEqual(col.map(Number), col.map(Number).sort((x, y) => y - x), 'sorted by the watts, the most first');
  assert.equal(await board.locator('.tm-table [aria-sort=descending]').innerText(), 'gem. W');
  await shot(p, 'coach-numbers');
  await pick(board, 'Nu');
  await board.getByRole('button', { name: 'Bert: zwaarder' }).click();
  await until('Bert’s level', async () => /niveau 105%/.test(await board.locator('.cb-row', { hasText: 'Bert' }).innerText()));
  await board.getByRole('button', { name: 'Bert: lichter' }).click();
  await until('Bert’s level again', async () => /niveau 100%/.test(await board.locator('.cb-row', { hasText: 'Bert' }).innerText()));
  console.log('ok  the coach has a graph of each rider, their numbers to sort by, and each one’s level in the row');

  // A low ceiling: the app lowers each one's target, and her screen has the
  // target the rider's own screen asks, that the heart rate lowered it, and
  // of whom the maximum is a guess.
  await board.getByRole('button', { name: 'Doelen' }).click();
  const less = open(p).getByRole('button', { name: 'Hartslag: minder' });
  await open(p).getByRole('radio', { name: 'Hartslag' }).click();
  for (const x of ['80%', '75%', '70%', '65%', '60%']) { await less.click(); await open(p).getByText(x, { exact: true }).waitFor(); }
  await p.page.keyboard.press('Escape');
  // Hearts well over it from here on, not once the demo's have come up; past 10 s of it the first watts go.
  for (const r of riders) await r.page.evaluate(async () => { (await import('/js/ble/sensors.js')).sensors.demo.hr = 160; });
  for (const r of riders) await until(`${r.name} held back`, () => peek(r.page, '(app) => app.session.hr.x < 0.95'), 60000);
  for (const [r, guess] of [[anna, ''], [bert, ', max geschat'], [carla, '']]) {
    await until(`${r.name}’s own target on her screen`, async () => (await says(r.name)) === `op doel doel ${await aim(r)} W lager door hartslag${guess}`);
  }
  console.log('ok  under a ceiling of the heart rate the coach sees the target each rider’s own screen asks, and why it is lower');
  await shot(p, 'coach-held');
  await shot(anna, 'phone-held');
  await shot(carla, 'phone-held-sideways');
  // Where the trainer holds the target the watts come down by themselves;
  // where it follows the road it is up to the legs, and the app says so.
  const line = r => r.page.evaluate(() => document.querySelector('.shelter')?.textContent || ''), erg = on => carla.page.evaluate(async x => (await import('/js/main.js')).changeMe({ erg: x }), on);
  await until('the trainer does it', async () => /^Heart rate above \d+\. Ease off: the watts come down by themselves\.$/.test(await line(carla)));
  await erg(false);
  await until('the legs do it', async () => /^Heart rate above \d+\. Ease off a little\.$/.test(await line(carla)));
  await erg(true);
  console.log('ok  over the ceiling, the watts are said to come down by themselves only where the trainer holds them');
  await board.locator('.cb-row', { hasText: 'Bert' }).locator('.cb-main').click();
  await open(p).getByText(/^Bert vulde geen maximale hartslag in: de grens rekent met een schatting/).waitFor();
  await shot(p, 'coach-bert');

  // What she says, to one and to all, stays in the messages: on the
  // riders' phones and on her own screen, each in their language.
  await open(p).getByRole('button', { name: 'Bericht aan Bert' }).click();
  await open(p).getByRole('textbox').fill('Hou je knieën stil');
  await open(p).getByRole('button', { name: 'Stuur' }).click();
  await until('Bert reads it', async () => (await spoken(bert)) === 'Hou je knieën stil', 3000);
  await board.getByRole('button', { name: 'Aan iedereen' }).click();
  await open(p).getByRole('button', { name: 'Even drinken.' }).click();
  await until('Carla reads it in English', async () => (await spoken(carla)) === 'Have a drink.', 3000);
  await anna.page.getByRole('button', { name: 'Berichten' }).click();
  await open(anna).getByRole('button', { name: 'Lekker bezig!' }).click();
  const list = async r => (await open(r).locator('.chats li').allInnerTexts()).map(x => x.trim());
  await until('Anna’s list', async () => (await list(anna)).join('|') === 'Pieter (coach) Even drinken.|Jij Lekker bezig!');
  await shot(anna, 'phone-messages');
  await anna.page.keyboard.press('Escape');
  await bert.page.getByRole('button', { name: 'Berichten' }).click();
  await until('Bert’s list', async () => (await list(bert)).join('|') === 'Pieter, alleen aan jou Hou je knieën stil|Pieter (coach) Even drinken.|Anna Lekker bezig!');
  await bert.page.keyboard.press('Escape');
  await board.getByRole('button', { name: 'Berichten' }).click();
  await until('her own list', async () => (await list(p)).join('|') === 'Jij, alleen aan Bert Hou je knieën stil|Jij Even drinken.|Anna Lekker bezig!');
  await shot(p, 'coach-messages');
  console.log('ok  what the coach says is in the messages of who it was for, and there is a way to them on her screen');

  // Her tab closed, not left: the browser's home screen knows the group, and
  // it is one tap back to her place beside the road, with her screen.
  await p.page.close();
  p.page = await p.ctx.newPage();
  await p.page.goto(new URL('/', anna.page.url()).href);
  await p.page.getByText(`Je zit nog in groep ${code}: je ging er niet uit.`).waitFor();
  await shot(p, 'home-back');
  await p.page.getByRole('button', { name: 'Terug naar de groep' }).click();
  await p.page.locator('.ride.watching.boarded .cboard').waitFor();
  board = p.page.locator('.cboard');
  assert.equal(await peek(p.page, '(app, net) => net.room.riders.length'), 4, 'in the same place');
  await until('a ride worth saving', async () => { for (const r of riders) if (!(await peek(r.page, '(app) => app.session.rec.samples.length > 34'))) return false; return true; });
  await p.page.getByRole('button', { name: 'Stop', exact: true }).click();
  await p.page.getByRole('button', { name: /Stop de rit voor/ }).click();
  await until('the group again', () => peek(p.page, '(app, net) => net.room.phase === "lobby"'));
  // What her device heard since she came back is there after the ride too.
  await until('the group after it', async () => (await open(p).locator('.gsum').count()) === 3);
  await pick(open(p), 'Cijfers');
  assert.equal(await open(p).locator('.tm-table tbody tr').count(), 4, 'three riders and their mean');
  await shot(p, 'coach-after');
  await p.page.keyboard.press('Escape');
  console.log('ok  after her tab closed the home screen leads back to the group that rides on');

  // A race: the ride's clock runs, and each one's place, gap and time at the
  // finish are on her screen, and on the tiles on the road.
  for (const r of riders) { await r.page.waitForSelector('.stats'); await r.page.locator('.bar').getByRole('button').first().click(); }
  await p.page.getByRole('radio', { name: 'Route rijden' }).click();
  await peek(p.page, '(app, net) => { const plan = { ...net.room.plan, mode: "ride", route: "open", finish: { km: 0.8 }, even: false, together: false }; net.send({ t: "plan", plan }); }');
  await until('a race', () => peek(p.page, '(app, net) => net.room.plan.finish?.km === 0.8'));
  await p.page.getByRole('button', { name: /Start de/ }).click();
  await board.waitFor();
  await until('the race runs', () => peek(anna.page, '(app) => app.session?.since > 1'));
  await legs(anna.page, 330);
  await legs(bert.page, 260);
  await legs(carla.page, 150);
  const clock = () => p.page.locator('.plan strong').innerText();
  await until('the clock runs', async () => /^0:(0[5-9]|[1-5]\d)$/.test(await clock()));
  await until('who is where', async () => /^1e finish over \d+ m$/.test(await says('Anna')) && /^2e \+\d+ (s|m)$/.test(await says('Bert')) && /^3e \+\d+ (s|m)$/.test(await says('Carla')), 60000);
  await shot(p, 'coach-race');
  await board.getByRole('button', { name: 'De weg' }).click();
  const tile = async name => (await p.page.locator('.faces .tile', { hasText: name }).locator('.live').innerText()).replace(/\s+/g, ' ').trim();
  await until('on the tiles too', async () => (await tile('Anna')) === '1e' && /^2e \d+ (s|m)$/.test(await tile('Bert')));
  assert.match(await p.page.locator('.race').innerText(), /^Voorop: Anna\s+finish over \d+ m$/);
  await shot(p, 'coach-race-road');
  await p.page.setViewportSize({ width: 390, height: 844 });
  await until('places that fit a phone', () => p.page.evaluate(() => [...document.querySelectorAll('.faces .live')].every(e => e.textContent && e.scrollWidth <= e.clientWidth + 1)));
  await shot(p, 'coach-race-phone');
  await p.page.setViewportSize({ width: 1280, height: 800 });
  await p.page.getByRole('button', { name: 'Coachscherm' }).click();
  await until('Anna in, with her time', async () => /^1e \d:\d\d$/.test(await says('Anna')), 120000);
  await until('all in', async () => /3 binnen/.test(await board.locator('.cb-tally').innerText()), 120000);
  await shot(p, 'coach-race-end');
  console.log('ok  in a race the coach sees the clock, the places, the gaps and the times at the finish');
  assert.deepEqual(all.flatMap(r => r.errors), []);
} catch (e) {
  for (const r of all) await r.page.screenshot({ path: `${out || '/tmp'}/coach-fail-${r.name}.png` }).catch(() => {});
  throw e;
} finally {
  await b.close();
  stop();
}
