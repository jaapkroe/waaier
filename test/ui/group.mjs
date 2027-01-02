// A group of three, in three browsers: the lobby, the call, a workout with a
// coach, her screen, her word and the riders' own, a route with drafting, a
// lost connection, the results and the group's, a race to a line; the roles
// handed over, two tabs, a place taken up on another screen, one freed and
// back, one put out. About five minutes: node test/ui/group.mjs [folder for screenshots]
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import { URL, demo, launch, legs, peek, rider, serve, settings, sleep } from './lib.mjs';

const out = process.argv[2];
if (out) mkdirSync(out, { recursive: true });
const shot = async (r, name) => { if (out) await r.page.screenshot({ path: `${out}/${name}.png` }); };
let stop = await serve();
const b = await launch();
const all = [];
const until = async (what, fn, ms = 30000) => { for (const t0 = Date.now(); Date.now() - t0 < ms; await sleep(150)) if (await fn()) return; throw new Error('never: ' + what); };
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
  // Alone in the group: not asked to call. Once the others are in, each is
  // asked, over the riders, with one tap; who says not now is not asked
  // again before the next ride, and joins with the button further down.
  const asked = r => r.page.getByText(/^Bel mee\? Jullie zijn met 3: zie en hoor elkaar, ook onderweg\.$/);
  assert.equal(await a.page.getByText(/^Bel mee\?/).count(), 0, 'alone, not asked');
  const s = await rider(b, 'Sanne', { ftp: 190, kg: 62, color: 3, maxhr: 192 }, { path: code, width: 844, height: 390, set });
  // Bram's trainer comes on just as he is in, before he heard who else is:
  // the room's state is held up for him until then, on his first connection alone, not in another tab's.
  const held = ctx => ctx.addInitScript(() => {
    const W = window.WebSocket;
    window.WebSocket = class extends W {
      constructor(...x) {
        super(...x);
        let kept = localStorage.getItem('held') ? null : [];
        localStorage.setItem('held', '1');
        window.pass = () => { const list = kept; kept = null; for (const e of list || []) this.onmessage(e); };
        this.addEventListener('message', e => { if (kept && JSON.parse(e.data).t === 'room') { e.stopImmediatePropagation(); kept.push(e); } });
      }
    };
  });
  const c = await rider(b, 'Bram', { ftp: 310, kg: 84, color: 1, maxhr: 180 }, { path: code, width: 1180, height: 820, set, before: held });
  all.push(s, c);
  await demo(s.page);
  await until('Bram in', () => peek(c.page, '(app, net) => net.online && !net.room'));
  await demo(c.page);
  await c.page.evaluate(() => window.pass());
  await until('each trainer seen', () => peek(a.page, '(app, net) => net.room.riders.length === 3 && net.room.riders.every(x => x.ready)'), 5000);
  console.log('ok  a trainer that comes on just as its rider comes in is seen by the others');
  for (const r of all) await asked(r).waitFor();
  await c.page.getByRole('button', { name: 'Nu niet' }).click();
  await until('Bram not asked', async () => (await asked(c).count()) === 0);
  await a.page.getByRole('button', { name: 'Bel mee met beeld en geluid' }).click();
  await until('Jaap in the call', () => peek(c.page, '(app, net) => net.room.riders.some(x => x.name === "Jaap" && x.call)'));
  assert.equal(await asked(c).count(), 0, 'not asked again');
  assert.equal(await asked(a).count(), 0, 'in the call, not asked');
  await asked(s).waitFor();
  for (const r of [s, c]) await r.page.getByRole('button', { name: /Bel mee/ }).click();
  console.log('ok  with others in the group each is asked to join the call, with one tap; not now is not asked again');
  for (const r of all) await until(`${r.name} sees the others`, () => peek(r.page, '(app, net, call) => net.room?.riders.length === 3 && net.room.riders.every(x => x.ready && call.video(x.id)?.videoWidth > 0)'));
  console.log('ok  three riders, everyone sees everyone');
  const open = r => r.page.locator('dialog[open]').last();
  // Words before the ride: a whole sentence, and how many I did not read yet on the button.
  const say = 'Ik ben er over vijf minuten, want mijn band is zacht en de pomp ligt nog in de schuur bij de buren.';
  await s.page.getByRole('button', { name: 'Berichten' }).click();
  await open(s).getByRole('textbox').fill(say);
  await open(s).getByRole('button', { name: 'Stuur' }).click();
  await until('her own word in the list', async () => (await open(s).locator('.chats .mine').textContent()).includes(say));
  await s.page.keyboard.press('Escape');
  await a.page.getByRole('button', { name: 'Berichten, 1 nieuw' }).click();
  await open(a).locator('.chats li', { hasText: say }).waitFor();
  await a.page.keyboard.press('Escape');
  await a.page.getByRole('button', { name: 'Berichten', exact: true }).waitFor();
  console.log('ok  messages in the group before the ride, and how many are new');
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

  // How steep a climb feels is each rider's own, so it is in the settings
  // and not with the road, which is the group's; also of who does not pick
  // the road.
  const steep = r => r.page.evaluate(async () => (await import('/js/store.js')).me.steep);
  assert.equal(await a.page.getByRole('button', { name: 'Helling: minder' }).count(), 0, 'not with the road');
  await settings(c.page, 'Rijden');
  await c.page.getByRole('button', { name: 'Helling: minder' }).click();
  await until('Bram’s slope', async () => (await steep(c)) === 0.9);
  assert.equal(await c.page.getByRole('button', { name: 'Helling 90%' }).count(), 1);
  await c.page.keyboard.press('Escape');
  assert.equal(await steep(a), 1, 'only his');
  console.log('ok  the slope chosen in the settings, by each rider for themselves, and not with the road');

  // A power meter, no smart trainer: the lobby says so, not that a trainer is ready.
  const meter = on => c.page.evaluate(async x => {
    const { sensors } = await import('/js/ble/sensors.js');
    if (x) { sensors.stopDemo(); sensors.slots.meter = { name: 'Pedalen', state: 'on' }; } else delete sensors.slots.meter;
    sensors.changed();
  }, on);
  const row = a.page.locator('.rider', { hasText: 'Bram' });
  await meter(true);
  await until('Jaap sees Bram’s power meter', async () => /Vermogensmeter klaar/.test(await row.innerText()));
  await meter(false);
  await demo(c.page);
  await until('and his trainer again', async () => /Trainer klaar/.test(await row.innerText()));
  console.log('ok  a power meter without a smart trainer is said so in the lobby');

  // A workout, with Sanne as the coach. Everyone reads what it is for.
  await a.page.getByRole('radio', { name: 'Training' }).click();
  // Chosen once the room says so: then the first Wijzig is the workout's.
  await until('a workout chosen', async () => (await a.page.getByRole('radio', { name: 'Training' }).getAttribute('aria-checked')) === 'true');
  await a.page.getByRole('button', { name: /Wijzig/ }).first().click();
  await shot(a, 'workouts-phone');
  await a.page.getByRole('button', { name: /^VO2max/ }).click();
  await a.page.getByRole('button', { name: /Geen coach/ }).click();
  await a.page.locator('dialog').getByRole('button', { name: 'Sanne' }).click();
  await until('Sanne coaches', () => peek(s.page, '(app, net) => net.room.coach === net.you'));
  await c.page.getByText('Vijf keer drie minuten heel hard, met evenveel rust', { exact: false }).waitFor();
  await shot(c, 'lobby-tablet');
  await s.page.getByRole('button', { name: /Start de rit/ }).click();
  for (const r of all) await until('the ride', () => peek(r.page, '(app) => app.session?.elapsed > 1'));
  // The safety codes on the bike too: in a large group pairs are made on the road.
  await a.page.locator('.callbtns').getByRole('button', { name: 'Vergelijk de veiligheidscode' }).click();
  await a.page.getByRole('dialog', { name: 'Veiligheidscode' }).locator('.safety').nth(1).waitFor();
  await a.page.keyboard.press('Escape');
  await s.page.getByRole('button', { name: 'Volgende stap' }).click();
  const want = r => peek(r.page, '(app) => app.session.target().watts');
  await until('115% of 260 W', async () => (await want(a)) === 299);
  assert.equal(await want(c), 357, '115% of 310 W');
  // The level by 1%: taps quicker than the room answers add up.
  await settings(s.page, 'Vorm');
  for (let i = 0; i < 3; i++) await s.page.getByRole('button', { name: 'Training: minder' }).click();
  await until('97% of that', () => peek(a.page, '(app, net) => net.room.clock.level === 0.97'));
  // The coach's word stays 8 s, to be read on the bike; then it stays in the
  // line over the road, until the next. Timed on the phone itself, which a
  // busy machine does not make shorter.
  const noteOf = r => r.page.evaluate(() => { const n = document.getElementById('note'); return n.classList.contains('show') ? n.textContent : ''; });
  await until('97% said', async () => (await noteOf(a)) === 'Coach: iedereen 97%', 3000); // so 99% is the one on the way up
  const stays = a.page.evaluate(() => new Promise(ok => {
    const n = document.getElementById('note'), on = () => n.classList.contains('show') && n.textContent === 'Coach: iedereen 99%';
    let from = 0;
    const look = setInterval(() => { if (on()) from ||= performance.now(); else if (from) { clearInterval(look); ok(performance.now() - from); } }, 50);
  }));
  for (let i = 0; i < 2; i++) await s.page.getByRole('button', { name: 'Training: meer' }).click();
  await s.page.keyboard.press('Escape');
  await until('99% of that', async () => (await want(a)) === 296);
  await until('the coach says it', async () => (await noteOf(a)) === 'Coach: iedereen 99%', 3000);
  await shot(a, 'coach-says-phone');
  const ms = await stays;
  assert.ok(ms > 5000, `still there after 5 s, not gone after ${Math.round(ms)} ms`);
  await until('then in the line over the road', () => a.page.evaluate(() => document.querySelector('.shelter').textContent === 'Coach: iedereen 99%'), 6000);
  await s.page.getByRole('button', { name: /Niveau van Bram/ }).click();
  await s.page.getByRole('button', { name: /Bram: minder/ }).click();
  await until('Bram a little less', async () => (await want(c)) === Math.round(310 * 1.15 * 0.99 * 0.95));
  assert.equal(await want(a), 296, 'the others stay as they were');
  await s.page.keyboard.press('Escape');
  // Each rider a little harder or easier, as far as the coach allows.
  await settings(a.page, 'Vorm');
  for (let i = 0; i < 2; i++) { await a.page.getByRole('button', { name: 'Mijn eigen niveau: meer' }).click(); await sleep(300); }
  await a.page.keyboard.press('Escape');
  await until('Jaap 2% more', async () => (await want(a)) === Math.round(260 * 1.15 * 0.99 * 1.02));
  await settings(s.page, 'Vorm');
  // On a link of half a second: the sheet has the new number when the room
  // answers, so that the next tap goes on from it.
  await s.page.evaluate(() => { const w = window.sockets.at(-1); w.send = m => setTimeout(() => WebSocket.prototype.send.call(w, m), 500); });
  for (const most of ['±4%', '±3%', '±2%', '±1%']) {
    await open(s).getByRole('button', { name: 'Eigen niveau: minder' }).click();
    await open(s).getByText(most, { exact: true }).waitFor({ timeout: 15000 });
  }
  await s.page.evaluate(() => { delete window.sockets.at(-1).send; });
  await until('1% at most now', async () => (await want(a)) === Math.round(260 * 1.15 * 0.99 * 1.01));
  await s.page.keyboard.press('Escape');
  assert.equal(await want(c), Math.round(310 * 1.15 * 0.99 * 0.95), 'Bram as he was');
  console.log('ok  a rider sets their own level, as far as the coach allows');

  // The coach's screen: each rider's numbers over 3 s, on target or not.
  assert.equal(await a.page.getByRole('button', { name: 'Coachscherm' }).count(), 0, 'only for who leads');
  await s.page.getByRole('button', { name: 'Coachscherm' }).click();
  const board = s.page.locator('.cboard');
  await board.waitFor();
  assert.equal(await board.getByRole('button', { name: 'Vergelijk de veiligheidscode' }).count(), 1, 'the codes on her screen too');
  await until('everyone\'s numbers', () => board.locator('.cb-row').evaluateAll(rows => rows.length === 3 && rows.every(r => /^\d+$/.test(r.querySelector('.cb-w b').textContent) && /op doel|te laag|te hoog/.test(r.querySelector('.cb-state').textContent))));
  assert.match(await board.locator('.cb-row', { hasText: 'Jaap' }).textContent(), /eigen \+1%/);
  assert.match(await board.locator('.cb-row', { hasText: 'Bram' }).textContent(), /niveau 95%.*doel 3\d\d W/);
  // A step to ride free, as an imported workout has: no target, so nobody on one.
  const tally = () => board.locator('.cb-tally > span').first().innerText();
  await peek(s.page, '(app) => { app.session.target().at.step.free = true; }');
  await until('riding free, none on target', async () => /^3 op de fiets · vrij rijden( · (gemiddeld|hartslag) .*)?$/.test((await tally()).trim()));
  await peek(s.page, '(app) => { delete app.session.target().at.step.free; }');
  await until('on target again', async () => / op doel/.test(await tally()));
  await shot(s, 'coach-board-sideways');
  // Her word, big on every screen: a countdown from the same moment, a
  // phrase in each one's language, her own words to one rider alone.
  const shout = r => r.page.evaluate(() => document.querySelector('.shout.show')?.textContent || '');
  await board.getByRole('button', { name: 'Aan iedereen' }).click();
  await shot(s, 'say-sideways');
  await open(s).getByRole('button', { name: 'Tel af van 5 seconden' }).click();
  await until('Jaap sees it count down', async () => /^Sanne[1-5]$/.test(await shout(a)), 3000);
  await shot(a, 'countdown-phone');
  await until('and go', async () => (await shout(a)) === 'SanneNu!', 8000);
  // Each screen looks at the clock four times a second, so not in the same instant.
  await until('on every screen at once', async () => (await shout(c)) === 'SanneNu!', 1000);
  await board.getByRole('button', { name: 'Aan iedereen' }).click();
  await open(s).getByRole('button', { name: 'Sprint!' }).click();
  await until('Sprint!', async () => (await shout(c)) === 'SanneSprint!', 3000);
  await board.locator('.cb-row', { hasText: 'Bram' }).locator('.cb-main').click();
  await open(s).getByRole('button', { name: 'Bericht aan Bram' }).click();
  await open(s).getByRole('textbox').fill('<b>Hou vol</b>, Bram');
  await open(s).getByRole('button', { name: 'Stuur' }).click();
  await until('to Bram alone', async () => (await shout(c)) === 'Sanne, alleen aan jou<b>Hou vol</b>, Bram', 3000);
  assert.equal(await c.page.locator('.shout b').count(), 0, 'as text');
  assert.doesNotMatch(await shout(a), /Hou vol/, 'not to Jaap');
  await shot(c, 'shout-tablet');
  await board.getByRole('button', { name: 'Rijscherm' }).click();
  await until('the road again', () => s.page.evaluate(() => !document.querySelector('.ride.boarded')));
  console.log('ok  the coach\'s screen, and her word big on everyone\'s: a countdown, a phrase, to one alone');
  // Among the riders: a thumbs-up, a word.
  await a.page.locator('.faces .tile', { hasText: 'Sanne' }).click();
  await open(a).getByRole('button', { name: 'Duim omhoog' }).click();
  await until('Sanne gets it', async () => (await noteOf(s)) === 'Jaap steekt een duim naar je op!', 3000);
  await c.page.getByRole('button', { name: 'Berichten' }).click();
  await open(c).getByRole('button', { name: 'Lekker bezig!' }).click();
  await until('Jaap reads it', async () => (await noteOf(a)) === 'Bram: Lekker bezig!', 3000);
  assert.equal(await a.page.getByRole('button', { name: 'Berichten, 1 nieuw' }).innerText(), '1', 'and its button says one is new');
  await until('in Bram\'s list', async () => /Jij Lekker bezig!/.test(await open(c).textContent()), 3000);
  await shot(c, 'chat-tablet');
  await c.page.keyboard.press('Escape');
  console.log('ok  a thumbs-up and a word among the riders');
  // Eight on the road: on Sanne's phone sideways and Bram's laptop the
  // tiles go on a row below, none out of sight, their own too.
  const more = [];
  for (let i = 1; i <= 5; i++) more.push(await new Promise((ok, no) => {
    const w = new WebSocket(URL.replace(/^http/, 'ws') + 'ws');
    w.onopen = () => w.send(JSON.stringify({ t: 'join', code, person: String(i).padStart(32, '0'), rider: { name: 'Renner ' + i, ftp: 200 } }));
    w.onmessage = e => { const m = JSON.parse(e.data); if (m.t === 'joined') ok(w); if (m.t === 'error') no(new Error(m.code)); };
  }));
  const lines = r => r.page.evaluate(() => {
    const f = document.querySelector('.faces').getBoundingClientRect();
    const ts = [...document.querySelectorAll('.faces .tile')].map(t => t.getBoundingClientRect());
    const seen = ts.length === 8 && !!document.querySelector('.faces .tile.mine') && ts.every(t => t.left >= Math.max(f.left, 0) - 1 && t.right <= Math.min(f.right, innerWidth) + 1 && t.bottom <= f.bottom + 1);
    return seen ? new Set(ts.map(t => Math.round(t.top))).size : 0;
  });
  for (const r of all) await until(`${r.name}: all eight in sight`, async () => (await lines(r)) > 0);
  assert.ok((await lines(s)) > 1, 'sideways, on a row below');
  await shot(s, 'eight-sideways');
  await shot(c, 'eight-tablet');
  for (const w of more) w.send(JSON.stringify({ t: 'leave' }));
  await until('the five gone', () => peek(a.page, '(app, net) => net.room.riders.length === 3'));
  for (const w of more) w.close();
  console.log('ok  eight riders: on a phone, sideways and on a laptop every tile in sight');
  // The second goal, one at a time: a ceiling of the heart rate, of each one's
  // maximum or threshold, or a cadence, for everyone.
  await s.page.getByRole('button', { name: 'Doelen' }).click();
  const lt = () => peek(s.page, '(app, net) => net.room.clock.lt || 0'), goal2 = name => open(s).getByRole('radiogroup', { name: 'Tweede doel' }).getByRole('radio', { name });
  await goal2('Hartslag').click();
  await open(s).getByRole('radio', { name: 'drempel' }).click();
  await until('85% of the threshold', () => peek(a.page, '(app) => app.session.target().hr === Math.round(0.85 * Math.round(0.9 * 188))'));
  await until('Goals is on', async () => / on/.test(await s.page.locator('.aim-btn').getAttribute('class')));
  for (const x of [0.9, 0.95, 1, 1.05, 1.1]) {
    await open(s).getByRole('button', { name: 'Hartslag: meer' }).click();
    await until(`the threshold at ${x}`, async () => (await lt()) === x);
    await open(s).getByText(`${Math.round(x * 100)}%`, { exact: true }).first().waitFor();
  }
  await goal2('Trapfrequentie').click();
  await until('a cadence, and no ceiling', () => peek(a.page, '(app) => { const t = app.session.target(); return t.rpm === 90 && t.hr === 0; }'));
  await goal2('Hartslag').click();
  await shot(s, 'targets-sideways');
  await until('a ceiling, and no cadence', () => peek(a.page, '(app) => { const t = app.session.target(); return t.rpm === 0 && t.hr === Math.round(188 * 0.85); }'));
  // A target reads at its number, also where that is the large one of the cycle computer.
  const wears = fields => a.page.evaluate(async x => { (await import('/js/hud.js')).setHud({ fields: x }); (await import('/js/main.js')).app.refresh(); }, fields);
  await wears(['hr', 'rpm', 'w', 'kmh', 'km']);
  await until('the ceiling at the large number', async () => /tot 160/.test(await a.page.locator('#app .watts').innerText()));
  await wears(['w', 'rpm', 'hr', 'kmh', 'km']);
  await s.page.keyboard.press('Escape');
  assert.equal(await a.page.getByRole('button', { name: 'Volgende stap' }).count(), 0, 'only the coach runs the workout');
  // Who is not the coach taps another's tile, and there its ? for what its % is.
  await a.page.getByRole('button', { name: 'Bram: rol en plek' }).click();
  await a.page.getByRole('dialog', { name: 'Bram' }).getByRole('button', { name: 'Uitleg: % van je FTP' }).click();
  await a.page.getByRole('dialog', { name: '% van je FTP' }).getByText('Op de tegel van Bram: de watts, het % van de eigen FTP en de hartslag.').waitFor();
  await a.page.keyboard.press('Escape');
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
  // The results say that it stopped, with the day under the title: no note
  // lies over them.
  for (const r of [a, c]) {
    assert.match(await r.page.locator('.when').textContent(), /, met .*\. De rit is gestopt\. Kies je niets, dan blijft hij op dit apparaat\.$/);
    assert.equal(await r.page.evaluate(() => {
      const n = document.getElementById('note'), [p, q] = [n, document.querySelector('.when')].map(e => e.getBoundingClientRect());
      return n.classList.contains('show') && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 0 && n.textContent;
    }), false, `${r.name}: a note over the results`);
  }
  await shot(a, 'results-phone');
  await shot(c, 'results-tablet');
  // The group after the ride, as each phone sent it: the watts for who leads.
  await a.page.getByRole('button', { name: 'De groep na de rit' }).click();
  await until('three rides', async () => (await open(a).locator('.gsum').count()) === 3);
  const sums = await open(a).textContent();
  for (const x of [/Jaap \(jij\)/, /van de FTP/, /op doel, \d+:\d\d/, /Vermogenszones: Z\d \d+:\d\d/, /Hartslagzones: Z\d/]) assert.match(sums, x);
  assert.doesNotMatch(sums, /genormaliseerd/, 'Jaap does not lead: no watts');
  await shot(a, 'group-after-phone');
  await s.page.getByRole('button', { name: 'De groep na de rit' }).click();
  await until('three for Sanne too', async () => (await open(s).locator('.gsum').count()) === 3);
  assert.match(await open(s).textContent(), /genormaliseerd/);
  const [dl] = await Promise.all([s.page.waitForEvent('download'), open(s).getByRole('button', { name: 'Bewaar als bestand voor een spreadsheet' }).click()]);
  assert.match(dl.suggestedFilename(), /^indoor-tourist-[A-Z]{4}-\d{4}-\d\d-\d\d\.csv$/);
  const rows = readFileSync(await dl.path(), 'utf8').split('\r\n').filter(Boolean);
  assert.equal(rows.length, 4, 'a head and three riders');
  assert.match(rows[0], /^\ufeffNaam,Tijd \(s\),km,Gemiddeld \(W\)/);
  for (const r of [a, s]) await r.page.keyboard.press('Escape');
  console.log('ok  the group after the ride: time, distance, share of FTP, heart rate, on target, zones; the watts and a file for who leads');
  assert.equal(await peek(a.page, '(app) => app.session'), null);
  for (const r of all) await r.page.getByRole('button', { name: 'Terug' }).click();

  // A route, real legs: the front is for who pushes.
  await a.page.getByRole('radio', { name: 'Route rijden' }).click();
  for (const r of all) await legs(r.page, await peek(r.page, '(app, net) => Math.round(net.room.riders.find(x => x.id === net.you).ftp * 0.75)'));
  await s.page.getByRole('button', { name: /Start de rit/ }).click();
  // What the start says lies under the others' tiles, the race and the
  // buttons over the road: on the phone, sideways and on the tablet.
  const covers = r => r.page.evaluate(() => {
    const n = document.getElementById('note'), q = n.getBoundingClientRect();
    return !n.classList.contains('show') ? null : [...document.querySelectorAll('.faces .tile, .race, .tools .btn')].filter(e => {
      const p = e.getBoundingClientRect();
      return p.height && Math.min(p.right, q.right) - Math.max(p.left, q.left) > 2 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 2;
    }).map(e => e.textContent.trim().slice(0, 12) || e.getAttribute('aria-label'));
  });
  for (const r of all) await until(`${r.name}: a note at the start`, async () => !!(await covers(r)), 20000);
  for (let i = 0; i < 8; i++, await sleep(250)) for (const r of all) assert.deepEqual((await covers(r)) || [], [], `${r.name}: the note over these`);
  console.log('ok  the notes at the start lie under the tiles, the race and the buttons');
  await until('rolling', () => peek(a.page, '(app) => app.session?.rec.samples.length > 47'), 70000);
  // Who rides where, of the room's riders (not the made-up late one above).
  const spots = () => peek(a.page, '(app, net) => Object.fromEntries([[net.you, app.session.ride.d], ...app.session.others.map(o => [o.id, o.d])].map(([id, d]) => [net.room.riders.find(r => r.id === id)?.name, d]).filter(([n]) => n))');
  const first = async () => Object.entries(await spots()).sort((x, y) => y[1] - x[1])[0][0];
  const second = async () => Object.entries(await spots()).sort((x, y) => y[1] - x[1])[1][0];
  // The word agrees with the shelter each screen works out where each one
  // rides (physics.js, saving): "Op kop" only with someone in my wheel; a
  // little slack, as the word is a quarter of a second behind the places.
  const agree = r => peek(r.page, `async (app) => {
    const { saving } = await import('/js/engine/physics.js');
    const all = app.session.racers.filter(o => !o.fin).map(o => ({ ...o, v: o.speed })), on = all.filter(o => o.v > 0.3), mine = all.find(o => o.me);
    const S = (a, b) => { const x = saving(a, on); return x.wheel?.id === b?.id ? x.S : 0; };
    return document.querySelector('.shelter').textContent === 'Op kop' && !all.some(o => S(o, mine) > 0.05) ? 'Op kop, nobody in my wheel' : '';
  }`);
  // One look may catch the words a draw behind; wrong twice in a row is wrong.
  const agreeing = async ms => {
    const was = new Map();
    for (const t0 = Date.now(); Date.now() - t0 < ms; await sleep(250)) {
      for (const r of all) {
        const bad = await agree(r);
        if (bad && was.get(r)) assert.equal(bad, '', `${r.name}: words without shelter`);
        was.set(r, bad);
      }
    }
  };
  // On the FTP % level, equal legs ride beside each other, in the wind; Bram
  // goes to 2.2 m behind who is just ahead of him, or else nearest, and stays
  // there as a rider does: harder as the gap grows or opens, easier as it closes.
  // In his own page, so that a slow machine asking the others keeps no legs waiting.
  await agreeing(6000);
  await c.page.evaluate(async () => {
    const [{ app }, { sensors }] = await Promise.all([import('/js/main.js'), import('/js/ble/sensors.js')]);
    window.sits = setInterval(() => {
      const me = app.session.ride, by = app.session.others.map(o => ({ gap: o.d - me.d, faster: o.speed - me.speed })).sort((x, y) => Math.abs(x.gap) - Math.abs(y.gap));
      const { gap, faster } = by.find(o => o.gap > 0.5) || by[0];
      sensors.demo.watts = Math.round(Math.max(60, Math.min(420, 200 + 60 * (gap - 2.2) + 300 * faster)));
    }, 150);
  });
  await until('Bram shelters', () => peek(c.page, '(app) => app.session.ride.cf < 0.7'), 60000);
  // Whose wheel: on his screen its tile says ahead (an arrow up), on that
  // one's screen Bram's says behind, in metres so close.
  const tiles = r => r.page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.faces .tile')]
    .map(t => [t.querySelector('.cap b span').textContent, { text: t.querySelector('.live').textContent, up: !!t.querySelector('.gap.up') }])));
  const wheel = await peek(c.page, `async (app, net) => { const { saving } = await import('/js/engine/physics.js');
    const on = app.session.racers.map(o => ({ ...o, v: o.speed })); return net.room.riders.find(r => r.id === saving(on.find(o => o.me), on).wheel?.id)?.name; }`);
  await until(`Bram has ${wheel} ahead`, async () => { const t = (await tiles(c))[wheel]; return t.up && /^\d+ m$/.test(t.text); }, 5000);
  await until(`${wheel} has Bram behind`, async () => { const t = (await tiles(all.find(r => r.name === wheel))).Bram; return !t.up && /^\d+ m$/.test(t.text); }, 5000);
  await agreeing(3000);
  console.log(`ok  the wheel: Bram in ${wheel}'s, ahead on his screen and he behind on the other's, in metres; nobody leads without someone in the wheel`);
  // Each across the road where its own phone has it: the same on every screen.
  const across = r => peek(r.page, 'app => Object.fromEntries(app.session.racers.filter(o => !o.gone).map(o => [app.session.room.riders.find(x => x.id === o.id).name, app.session.bunch.goes(o.id)]))');
  await until('the same places across the road on every screen', async () => {
    const [mine, ...theirs] = await Promise.all(all.map(across)), names = Object.keys(mine);
    return names.length >= 3 && theirs.every(o => names.every(n => Math.abs(o[n] - mine[n]) < 0.15));
  }, 10000);
  console.log('ok  everyone on the same side of each other on every screen');
  // Two screens, one truth: a busy phone that gets to a pack late still
  // knows when the places in it were true, by its own place in it, which it
  // timed as it sent it. Here a pack comes 400 ms late; another's place in
  // it was true 200 ms before Jaap's left (their ages 300 and 100 ms).
  const late = await peek(a.page, `async (app, net) => {
    const { spotOf } = await import('/js/net.js');
    const mine = await new Promise(ok => { const send = net.send; net.send = m => { send(m); if (m.t === 'pos') { net.send = send; ok({ p: m.p, at: performance.now() }); } }; });
    while (performance.now() - mine.at < 400);
    const r = [[net.you, 100, mine.p], ['late', 300, [0, 0, 0, 0, 0, 0, 0, 0]]];
    window.sockets.at(-1).dispatchEvent(new MessageEvent('message', { data: JSON.stringify({ t: 'pack', r }) }));
    return spotOf('late').at - mine.at;
  }`);
  assert.ok(Math.abs(late + 200) < 30, `the place of a late pack as it was: ${Math.round(late)} ms after mine left, not -200`);
  console.log('ok  a pack handled late: the places in it as they were when they left, by my own place in it');
  for (const r of all) await shot(r, 'route-' + r.name);
  // How much out of the wind, with a ? beside it for what that is.
  const why = r => r.page.locator('.shelter').getByRole('button', { name: 'Uitleg: Uit de wind' });
  let sheltered;
  await until('out of the wind, with its ?', async () => { for (const r of all) if (await why(r).count()) return (sheltered = r); }, 10000);
  await c.page.evaluate(() => clearInterval(window.sits));
  assert.match(await sheltered.page.locator('.shelter').innerText(), /^\d+% uit de wind$/);
  await why(sheltered).click();
  await sheltered.page.getByRole('dialog', { name: 'Uit de wind' }).getByText(/vlak achter een ander, in het wiel/).waitFor();
  await sheltered.page.keyboard.press('Escape');
  const name = await second();
  const who = all.find(r => r.name === name);
  await legs(who.page, (await peek(who.page, '(app) => app.session.ride.ftp')) * 1.3);
  await until(`${name} pushes to the front`, async () => (await first()) === name, 25000);
  console.log(`ok  drafting on the route, and ${name} pushed to the front`);
  // The land beside the drawn road is of the map for each of them, also for who has the road from the room, without it.
  assert.equal(await peek(s.page, '(app, net) => !!net.route.around'), false, 'the room has the road alone');
  for (const r of all) await until(`${r.name} rides through the map's land`, async () => (await r.page.locator('.by').textContent()).includes('OpenStreetMap'));
  console.log('ok  each rides through the land of the map, which the room does not send');
  // First is who leads by some way, not by a wheel (engine/bunch.js, LEAD):
  // until then the two are beside each other and the place stays as it was;
  // then it is hers, and stays so while she pushes on.
  const nth = async () => /^(\d)e van 3$/.exec(await who.page.locator('.race strong').textContent())?.[1];
  await until('the place, on the bike', async () => (await nth()) === '1', 8000);
  await shot(who, 'attack-' + name);
  for (let i = 0; i < 6; i++, await sleep(200)) assert.equal(await nth(), '1', 'the place, kept');
  // Each one's tile has the gap: seconds, within a second metres, beside me
  // less than a bike's length off; ahead or behind as they ride. Mine has my
  // place, as the box over the road. No targets to set on a ride without a
  // workout.
  const gapsNow = () => peek(a.page, `async (app) => {
    const { gaps } = await import('/js/engine/race.js');
    const all = app.session.racers;
    return gaps(all.find(o => o.me), all.filter(o => !o.me), app.session.since).map(o => [o.name, o.up, o.m, o.secs]);
  }`);
  await until('the gap on both tiles', async () => {
    const t = await tiles(a), now = await gapsNow();
    return now.length === 2 && now.every(([n, up, m, secs]) => (t[n].text === 'naast je' ? m < 2.5 : t[n].up === up
      && (/ m$/.test(t[n].text) ? secs < 1.3 && Math.abs(parseInt(t[n].text) - m) < 3 : secs > 0.7 && Math.abs(parseInt(t[n].text) - secs) < 1.5)));
  }, 8000);
  await until('my place on my own', async () => /^[123]e van 3$/.test((await tiles(a)).Jij.text) && (await a.page.locator('.race strong').textContent()) === (await tiles(a)).Jij.text, 5000);
  assert.equal(await s.page.getByRole('button', { name: 'Volgende stap' }).count(), 0, 'no steps without a workout');
  // The goals of a ride without one are one's own.
  await a.page.getByRole('button', { name: 'Doelen' }).click();
  await a.page.getByRole('radiogroup', { name: 'Hoofddoel' }).getByRole('radio', { name: 'Trapfrequentie' }).click();
  assert.deepEqual([await peek(a.page, '(app) => app.session.target().rpm'), await peek(s.page, '(app) => app.session.target().rpm')], [90, 0]);
  await a.page.getByRole('radiogroup', { name: 'Hoofddoel' }).getByRole('radio', { name: 'Geen' }).click();
  await a.page.keyboard.press('Escape');
  await until('the yellow ring for who is in front', () => a.page.evaluate(n => document.querySelector('.tile.first')?.textContent.includes(n === 'Jaap' ? 'Jij' : n), name), 5000);
  // A tile is as wide as its numbers, on the tablet as it lies and upright.
  const cut = r => r.page.evaluate(() => [...document.querySelectorAll('.faces .tile')].filter(t => {
    const x = t.querySelector('.cap');
    return x && (x.scrollWidth > x.clientWidth + 1 || t.scrollWidth > t.clientWidth + 1);
  }).map(t => t.querySelector('.live').textContent));
  // The others' pictures in them are large where there is room: on a phone sideways they are not.
  for (const [width, height, face] of [[844, 390, 42], [1180, 820, 150], [820, 1180, 140]]) {
    await c.page.setViewportSize({ width, height });
    await sleep(600);
    assert.deepEqual(await cut(c), [], `tiles cut off at ${width} × ${height}`);
    const faces = await c.page.evaluate(() => [...document.querySelectorAll('.tile.seen .shot')].map(x => x.offsetWidth));
    assert.ok(faces.length === 2 && faces.every(w => (face < 50 ? w <= face : w >= face)), `the faces at ${width} × ${height}: ${faces} px`);
  }
  await c.page.setViewportSize({ width: 1180, height: 820 });
  console.log('ok  the tiles whole on the tablet, as it lies and upright, with the others\' faces large');
  // Bram reloads his page: back on the road, and as fast as he went when it
  // was last kept (every ten seconds; the road is up and down here), not from
  // a standstill; his trainer comes back after it (the demo, again).
  const was = await peek(c.page, "(app) => Math.min(app.session.ride.v, JSON.parse(localStorage.getItem('waaier.live')).v)");
  // Looked at by the page itself, the moment he is back: without his trainer
  // he slows down, much on a slow machine.
  await c.page.addInitScript(() => addEventListener('DOMContentLoaded', async () => {
    const { app } = await import('/js/main.js');
    const look = setInterval(() => { if (app.session?.ride.d != null) { clearInterval(look); window.backAt = app.session.ride.v; } }, 20);
  }));
  await c.page.reload();
  const now = await (await c.page.waitForFunction(() => window.backAt !== undefined && { v: window.backAt })).evaluate(x => x.v);
  assert.ok(was > 3 && now > 0.7 * was, `after the reload ${(now * 3.6).toFixed(1)} km/h, before it ${(was * 3.6).toFixed(1)}`);
  await demo(c.page);
  console.log('ok  a reload in the ride: back on the road as fast as before it');

  // A race to a line: the coach sets a finish, which turns the FTP % level off
  // and is told to the others. Who is in stops and saves; the result there
  // grows as the others come in, through the room.
  await s.page.getByRole('button', { name: 'Stop', exact: true }).click();
  await s.page.getByRole('button', { name: /Stop de rit voor/ }).click();
  // Back from the results, the browser's back too: to the group, in the call.
  await until('Jaap’s results', () => peek(a.page, '(app) => app.screen === "summary"'));
  await a.page.goBack();
  for (const r of [s, c]) await r.page.getByRole('button', { name: 'Terug' }).click();
  await until('Jaap in the lobby', () => peek(a.page, '(app, net, call) => app.screen === "lobby" && call.in && !!net.room'));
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
  // Bram, as strong, comes in a moment after him (0.4 s): Jaap knows before
  // he stops, as those not in yet are listed in no order of how far they got.
  await until('Bram is in too', () => peek(a.page, '(app, net) => net.room.riders.find(r => r.name === "Bram").times?.fin > 0'), 15000);
  await a.page.getByRole('button', { name: 'Stop', exact: true }).click();
  // Deleting it would say what the group keeps; he goes back, and keeps it.
  await a.page.getByRole('button', { name: 'Stop en verwijder de rit' }).click();
  await a.page.getByText(/^De groep krijgt je getallen na de rit niet\. Wat hij al heeft, zoals je tijden, houdt hij tot de volgende rit\.$/).waitFor();
  await a.page.getByRole('button', { name: 'Nee, terug' }).click();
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

  // Again on the road, without a line, for the roles and places: a ride of
  // its own, as those who are put out or ride on elsewhere end theirs.
  await s.page.getByRole('button', { name: 'Stop', exact: true }).click();
  await s.page.getByRole('button', { name: /Stop de rit voor/ }).click();
  for (const r of all) await r.page.getByRole('button', { name: 'Terug' }).click();
  await peek(s.page, "(app, net) => { const { finish, ...plan } = net.room.plan; net.send({ t: 'plan', plan }); }");
  await until('no line', () => peek(a.page, '(app, net) => !net.room.plan.finish'));
  // The open road, chosen after a route: the route stays in the room, and
  // nobody rides it.
  await s.page.getByRole('button', { name: /Wijzig/ }).first().click();
  await s.page.getByRole('dialog', { name: 'Kies een route' }).getByRole('radio', { name: 'Eigen' }).click();
  await s.page.getByRole('button', { name: /^Open weg/ }).click();
  await until('the open road', () => peek(a.page, "(app, net) => net.room.plan.route === 'open' && !!net.route"));
  await s.page.getByRole('button', { name: /Start de rit/ }).click();
  for (const r of all) await until(`${r.name} on the open road`, () => peek(r.page, '(app) => !!app.session && app.session.route === null'), 15000);
  console.log('ok  the open road after a route: nobody rides the route');
  // Long enough to be kept, and past what the start says (who leads).
  for (const r of all) await until('on the road again', () => peek(r.page, '(app) => app.session?.rec.samples.length > 34'), 60000);

  // The roles during the ride: the coach hands hers to Bram, the host his to Sanne.
  const ids = Object.fromEntries(await peek(a.page, '(app, net) => net.room.riders.map(r => [r.name, r.id])'));
  const tile = (r, id) => r.page.locator(`.faces .tile[data-id="${id}"]`);
  const dialog = r => r.page.locator('dialog[open]').last();
  await tile(s, ids.Bram).click();
  await shot(s, 'rider-sheet-sideways');
  await dialog(s).getByRole('button', { name: 'Maak Bram coach' }).click();
  for (const r of all) await until(`${r.name} sees Bram coach`, () => peek(r.page, `(app, net) => net.room.coach === '${ids.Bram}'`));
  // Who leads now, and why, said to everyone.
  await until('Jaap hears who leads', async () => (await noteOf(a)) === 'Bram leidt nu de training, in plaats van Sanne.', 3000);
  await until('Bram hears it is him', async () => (await noteOf(c)) === 'Jij leidt nu de training, in plaats van Sanne. Je hebt de knoppen van de coach.', 3000);
  await tile(a, ids.Sanne).click();
  await dialog(a).getByRole('button', { name: 'Maak Sanne host' }).click();
  await until('Sanne hosts', () => peek(s.page, `(app, net) => net.room.host === '${ids.Sanne}'`));
  await until('Jaap no longer leads', async () => (await a.page.locator('.faces .tile[aria-label$="rol en plek"]').count()) === 0);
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
  // Its own level too, as far as the coach allows (1% still).
  const ownOf = () => peek(other, `(app, net) => net.room.riders.find(r => r.id === '${two}')?.own || 1`);
  await other.evaluate(async () => (await import('/js/session.js')).setOwn(1.01));
  await until('its own level', async () => (await ownOf()) === 1.01);
  await other.reload();
  await until('the reload in its place', async () => (await peek(other, '(app, net) => net.online')) && (await you(other)) === two);
  await until('and its own level', async () => (await ownOf()) === 1.01);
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
  // A ride without a workout has no targets: his tool here is the coach's screen.
  await c.page.getByRole('button', { name: 'Coachscherm' }).waitFor();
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
  // In a group of his own, no words of the one before.
  await a.page.getByRole('button', { name: 'Terug' }).click();
  await a.page.getByRole('button', { name: /Samen rijden/ }).click();
  await a.page.getByRole('button', { name: /Start de rit/ }).click();
  await a.page.getByRole('button', { name: 'Berichten' }).click();
  assert.equal(await dialog(a).locator('.chats').textContent(), 'Nog niemand zei iets.', 'not Bram\'s words');
  await a.page.keyboard.press('Escape');
  await a.page.goto(URL + code);
  await until('Jaap kept out', async () => (await noteOf2(a.page)) === 'Je bent uit deze groep gezet.' && !(await peek(a.page, '(app, net) => net.online')));
  console.log('ok  the host puts one out, who cannot come back');

  // The server is restarted while Sanne and Bram ride: their group is gone, and each rides on alone, in the same ride.
  const then = await Promise.all([s, c].map(r => peek(r.page, '(app, net) => ({ d: app.session.ride.d, secs: app.session.rec.samples.length, since: app.session.since })')));
  stop();
  await until('the connection lost', () => peek(s.page, '(app, net) => !net.online'));
  stop = await serve();
  for (const [i, r] of [s, c].entries()) {
    await until(`${r.name} alone`, () => peek(r.page, '(app, net) => app.screen === "ride" && app.session?.solo && !net.room'));
    assert.match(await noteOf(r), /^De groep is er niet meer op de server\. Je rijdt alleen verder/);
    const { d, secs, since } = then[i];
    await until(`${r.name} rides on`, () => peek(r.page, `(app, net) => app.session.ride.d > ${d} + 20 && app.session.rec.samples.length > ${secs} + 3`));
    const on = await peek(r.page, '(app, net) => app.session.since');
    assert.ok(on > since && on < since + 90, `the clock runs on: ${since.toFixed(0)}, then ${on.toFixed(0)} s`);
    assert.equal(await r.page.getByRole('button', { name: /^(Berichten|Coachscherm)$/ }).count(), 0, 'nobody to talk to, or to coach');
    await shot(r, 'group-gone-' + r.name);
  }
  await s.page.getByRole('button', { name: 'Stop', exact: true }).click();
  await s.page.getByRole('button', { name: /Stop en bewaar mijn rit/ }).click();
  await until('Sanne has her ride, with who rode along', () => peek(s.page, `async (app) => app.screen === 'summary'
    && (await (await import('/js/store.js')).rides.all()).some(r => r.meta.partners?.includes('Bram') && r.stats.secs > ${then[0].secs})`));
  // A club this server no longer has: said so, also under Meedoen, until the next tap there.
  await a.page.evaluate(() => localStorage.setItem('waaier.clubs', JSON.stringify([{ name: 'zondagclub', when: null }])));
  await a.page.goto(URL);
  for (const [line, left] of [['Naar de clubrit', 1], ['Is er niet meer op deze server', 0]]) {
    await a.page.getByRole('button', { name: /Meedoen/ }).click();
    await dialog(a).getByRole('button', { name: `zondagclub ${line}` }).click();
    await until('told the club is gone', async () => (await noteOf2(a.page)) === 'De club zondagclub is er niet (meer) op deze server. Wie hem maakte, kan hem opnieuw maken.');
    assert.equal(await a.page.evaluate(() => JSON.parse(localStorage.getItem('waaier.clubs')).length), left);
    await a.page.evaluate(() => { document.getElementById('note').textContent = ''; });
  }
  console.log('ok  the server restarted during a ride: each rides on alone and keeps the ride; a club that went says so');
  assert.deepEqual(all.flatMap(r => r.errors).filter(e => !/ERR_CONNECTION_(REFUSED|RESET)|closed before receiving a handshake response/.test(e)), [], 'but that the server was away');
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
