// A club and more than the room holds, in two browsers and four bare
// sockets: a fixed name and link, a ride each week, a newcomer who watches
// and coaches from her screen, levels set before the start, the club on the
// home screen; an open ride,
// a group that rides along with it, and a phone beside a laptop; and the
// server restarted, after which the club is there again (CLUBS_FILE), and the
// ride in it goes on (ROOMS_FILE).
// About a minute: node test/ui/club.mjs [folder for screenshots]
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PORT, demo, launch, peek, rider, serve, sleep } from './lib.mjs';

const out = process.argv[2];
if (out) mkdirSync(out, { recursive: true });
const shot = async (r, name) => { if (out) await r.page.screenshot({ path: `${out}/${name}.png` }); };
// Five places: four riders without a browser fill the room. A club of
// CLUBS, with the key of its host.
const KEY = '0123456789abcdef0123';
const dir = mkdtempSync(join(tmpdir(), 'indoor-tourist-clubs-'));
const env = { MAX_RIDERS: '5', CLUBS: `dinsdag-team host=${KEY}`, CLUBS_FILE: join(dir, 'clubs.jsonl') };
let stop = await serve(env);
const b = await launch();
const all = [];
const until = async (what, fn, ms = 15000) => { for (const t0 = Date.now(); Date.now() - t0 < ms; await sleep(150)) if (await fn()) return; throw new Error('never: ' + what); };
// A rider without a browser, as a club fills up: ready for each ride at once.
const bare = (code, name, i) => new Promise((ok, no) => {
  const s = new WebSocket(`ws://localhost:${PORT}/ws`);
  s.onopen = () => s.send(JSON.stringify({ t: 'join', code, person: String(i).padStart(32, '0'), rider: { name, ftp: 200 + i * 10, est: i === 1, maxhr: 180 + i } }));
  s.onmessage = e => { const m = JSON.parse(e.data); if (m.t === 'joined') ok(Object.assign(s, { me: m.you })); if (m.t === 'error') no(new Error(m.code));
    if (m.t === 'room' && m.room.phase === 'ride' && !m.room.riders.find(r => r.id === s.me)?.there) s.send(JSON.stringify({ t: 'there', ride: m.room.ride })); };
});
// The drawn road, as in group.mjs.
const set = { world3d: false };
try {
  const h = await rider(b, 'Sanne', { ftp: 190, kg: 62, color: 3, maxhr: 192 }, { set, width: 390, height: 844 });
  all.push(h);
  await h.page.getByRole('button', { name: /Samen rijden/ }).click();
  await h.page.waitForSelector('.code');
  // How long the link lasts: on a server that keeps no clubs until a restart.
  for (const [keeps, says] of [[false, /De link werkt tot de server opnieuw opstart, of tot er acht weken niemand komt/], [true, /De link werkt tot er acht weken niemand komt/]]) {
    assert.equal(await peek(h.page, '(app) => app.config.clubs'), true, 'this one keeps them');
    await peek(h.page, `(app) => { app.config.clubs = ${keeps}; }`);
    await h.page.getByRole('button', { name: 'Maak er een vaste clublink van' }).click();
    await h.page.getByRole('button', { name: 'Uitleg: De vaste link' }).click();
    await h.page.getByText(says).waitFor(); // how long it lasts
    await h.page.keyboard.press('Escape');
    if (!keeps) { await h.page.keyboard.press('Escape'); await peek(h.page, '(app) => { app.config.clubs = true; }'); }
  }
  await h.page.getByRole('textbox', { name: 'Naam van de club' }).fill('WTC de Waaier!');
  assert.equal(await h.page.getByRole('textbox', { name: 'Naam van de club' }).inputValue(), 'wtcdewaaier');
  await h.page.getByRole('textbox', { name: 'Naam van de club' }).fill('wtc-de-waaier');
  await shot(h, 'club-sheet');
  await h.page.getByRole('button', { name: 'Maak de link' }).click();
  await until('a club', async () => (await h.page.textContent('.code')) === 'wtc-de-waaier');
  await until('its address', () => h.page.evaluate(() => location.pathname === '/c/wtc-de-waaier'));
  await h.page.getByRole('button', { name: 'Kies een vaste tijd' }).click();
  await h.page.getByRole('button', { name: 'Tijd: meer' }).click();
  const day = await h.page.locator('dialog output').first().textContent();
  await h.page.getByRole('button', { name: 'Bewaar' }).click();
  await until('the next ride', async () => /Volgende rit: .*19:45/.test(await h.page.textContent('.lobby')));
  assert.match(await h.page.textContent('.lobby'), new RegExp(`Elke ${day}, om 19:45`));
  const [dl] = await Promise.all([h.page.waitForEvent('download'), h.page.getByRole('button', { name: 'In je agenda' }).click()]);
  const cal = readFileSync(await dl.path(), 'utf8');
  assert.equal(dl.suggestedFilename(), 'wtc-de-waaier.ics');
  assert.match(cal.replace(/\r\n /g, ''), /DTSTART:\d{8}T194500\r\nDURATION:PT1H\r\nRRULE:FREQ=WEEKLY/);
  assert.match(cal.replace(/\r\n /g, ''), /URL:http:\/\/localhost:\d+\/c\/wtc-de-waaier/);
  await shot(h, 'club-lobby');
  console.log('ok  a club: a fixed name and link, a ride each week, into the calendar');

  // Full of riders: a newcomer may watch, and is not on the road.
  const ws = [];
  for (let i = 1; i <= 4; i++) ws.push(await bare('wtc-de-waaier', 'Lid ' + i, i));
  await h.page.getByRole('radio', { name: 'Training' }).click();
  await until('the leader sees FTPs', async () => /FTP 210 W, geschat · hartslag max 181/.test(await h.page.textContent('.echelon')));
  // On an iPhone: watching needs no Bluetooth.
  const l = await rider(b, 'Lotte', { ftp: 230, color: 5 }, { set, path: 'c/wtc-de-waaier', width: 390, height: 844, iphone: true });
  all.push(l);
  const full = l.page.getByRole('dialog', { name: 'De groep is vol' });
  await full.waitFor();
  await shot(l, 'club-full');
  await full.getByRole('button', { name: 'Kijk mee, zonder fiets' }).click();
  await until('Lotte watches', async () => /Kijkt mee, fietst niet/.test(await h.page.textContent('.echelon')));
  assert.equal(await l.page.getByRole('switch', { name: /Ik fiets niet mee/ }).getAttribute('aria-checked'), 'true');
  // The level of one before the start, kept in the ride.
  await h.page.locator('.rider', { hasText: 'Lid 2' }).click();
  await h.page.getByRole('button', { name: 'Lid 2: minder' }).click();
  await until('Lid 2 at 95%', async () => /niveau 95%/.test(await h.page.textContent('.echelon')));
  await h.page.keyboard.press('Escape');
  await shot(h, 'club-levels');
  // She coaches, without a bike.
  await h.page.getByRole('button', { name: /Geen coach/ }).click();
  await h.page.locator('dialog').getByRole('button', { name: 'Lotte' }).click();
  await until('Lotte coaches', () => peek(l.page, '(app, net) => net.room.coach === net.you'));
  await demo(h.page);
  await h.page.getByRole('button', { name: /Start de rit/ }).click();
  await until('the ride', () => peek(l.page, '(app) => app.session?.elapsed > 1'));
  const lid2 = ws[1].me;
  assert.equal(await peek(h.page, `(app, net) => net.room.clock.adj['${lid2}']`), 0.95);
  for (const s of ws) s.send(JSON.stringify({ t: 'pos', p: [20, 5, 5, 150, 85, 130, 0, 160] }));
  // Heard at once: who says no more is not shown after some seconds.
  await until('the others on the road, with their target for the coach', () => peek(h.page, '(app) => app.session.others.length === 4 && app.session.others.every(o => o.aim === 160)'));
  await sleep(2000);
  const lotte = await peek(l.page, '(app, net) => net.you');
  assert.ok(!(await peek(h.page, `(app) => app.session.others.some(o => o.id === '${lotte}')`)), 'who watches is not on the road');
  // Who watches and coaches has no rider: no tile out of the call, no
  // numbers of her own; her screen is the coach's, with everyone's.
  assert.equal(await h.page.locator(`.faces .tile[data-id="${lotte}"]`).count(), 0, 'no tile out of the call');
  await shot(h, 'club-ride');
  await l.page.locator('.ride.watching.boarded .cboard').waitFor();
  for (const s of ws) s.send(JSON.stringify({ t: 'pos', p: [40, 5, 5, 150, 85, 130, 0, 160] }));
  await until('the coach sees each one', () => l.page.locator('.cb-row').evaluateAll(rows => rows.length === 5 && rows.filter(r => /^150$/.test(r.querySelector('.cb-w b').textContent) && /te laag.*doel 160 W/.test(r.querySelector('.cb-state').textContent)).length === 4));
  assert.equal(await l.page.locator('.cb-row', { hasText: 'Lid 2' }).locator('.cb-name small').textContent(), 'niveau 95%');
  await shot(l, 'club-coach-board');
  await l.page.getByRole('button', { name: 'De weg' }).click();
  await until('the road, behind the group', () => l.page.evaluate(() => !document.querySelector('.ride.boarded') && getComputedStyle(document.querySelector('.dash')).display === 'none'));
  assert.equal(await peek(l.page, '(app) => app.session.ride.d'), null, 'no place on the road');
  await shot(l, 'club-watch-road');
  // In the call, her tile says she coaches. She hands the role on from her
  // screen, and leaves it: the watts and the word to everyone are the leader's.
  await l.page.getByRole('button', { name: /Bel mee/ }).click();
  const role = () => h.page.evaluate(id => document.querySelector(`.faces .tile[data-id="${id}"] .role`)?.textContent || '', lotte);
  await until('her tile: she coaches', async () => (await role()) === 'coacht', 20000);
  await l.page.getByRole('button', { name: 'Coachscherm' }).click();
  await l.page.locator('.cb-row', { hasText: 'Sanne' }).locator('.cb-main').click();
  await l.page.locator('dialog[open]').getByRole('button', { name: 'Maak Sanne coach' }).click();
  await until('the road again', () => l.page.evaluate(() => !document.querySelector('.ride.boarded')));
  assert.equal(await l.page.getByRole('button', { name: /^(Coachscherm|Aan iedereen)$/ }).count(), 0, 'the coach\'s screen is for who leads');
  await until('her tile: she watches', async () => (await role()) === 'kijkt mee');
  console.log('ok  full: a newcomer watches and coaches, beside the road, from her screen, and hands it on; levels set before the start stay; targets reach the coach');
  for (const s of ws) s.close();
  // Home: the club, and its next ride.
  await l.page.getByRole('button', { name: 'Stop', exact: true }).click();
  await l.page.getByRole('button', { name: 'Stop met kijken' }).click();
  await until('Lotte in the lobby', () => l.page.evaluate(() => !!document.querySelector('.lobby')));
  // Still in the call after the ride. Leaving the group ends it: asked
  // first, from the button and from the browser's back. She stays, then goes.
  const inCall = '(app, net, call) => app.screen === "lobby" && call.in && !!net.room';
  assert.ok(await peek(l.page, inCall), 'in the call in the lobby');
  const leaving = l.page.getByRole('dialog', { name: 'Groep verlaten?' });
  await l.page.getByRole('button', { name: 'Groep verlaten' }).click();
  await leaving.getByText('Je gaat dan ook uit het gesprek.').waitFor();
  await leaving.getByRole('button', { name: 'Blijf in de groep en het gesprek' }).click();
  await leaving.waitFor({ state: 'detached' });
  assert.ok(await peek(l.page, inCall), 'still in the group and the call');
  await l.page.goBack();
  await leaving.getByRole('button', { name: 'Verlaat de groep en het gesprek' }).click();
  await until('home, out of the group and the call', () => peek(l.page, '(app, net, call) => app.screen === "home" && !call.in && !net.room'));
  console.log('ok  leaving the group in the call asks first, from the button and from back: stay, or leave both');
  // Under Meedoen, so that the signpost fits on the screen.
  await l.page.getByRole('button', { name: /^Meedoen\s+Club, open rit of code$/ }).click();
  const club = l.page.locator('dialog .club', { hasText: 'wtc-de-waaier' });
  assert.match(await club.textContent(), /wtc-de-waaier.*Volgende rit:.*19:45/);
  await shot(l, 'club-home');
  await club.click();
  // Four who rode are away, not gone: their places wait, so she watches.
  // Who they are she is not told: none has her name.
  const vol = l.page.getByRole('dialog', { name: 'De groep is vol' });
  await vol.waitFor();
  assert.equal(await vol.getByRole('button', { name: /^Lid / }).count(), 0, 'no names of who is away');
  await vol.getByRole('button', { name: 'Kijk mee, zonder fiets' }).click();
  await until('back in the club', () => l.page.evaluate(() => !!document.querySelector('.lobby') && location.pathname === '/c/wtc-de-waaier'));
  console.log('ok  the club on the home screen, under Meedoen, with its next ride, and back in');

  // An open ride: on the home screen of anyone on this server.
  const o = await rider(b, 'Bram', { ftp: 310, color: 1 }, { set, width: 390, height: 844 });
  all.push(o);
  await o.page.getByRole('button', { name: /Samen rijden/ }).click();
  await o.page.waitForSelector('.code');
  await o.page.getByRole('switch', { name: /Open rit/ }).click();
  await until('open', () => peek(o.page, '(app, net) => net.room.open'));
  const m = await rider(b, 'Mila', { ftp: 200, color: 6 }, { set, width: 390, height: 844 });
  all.push(m);
  await m.page.getByRole('button', { name: /^Meedoen/ }).click();
  const line = m.page.locator('dialog .club', { hasText: 'De groep van Bram' });
  await line.waitFor();
  assert.match(await line.textContent(), / · 1 van 5 · in de lobby$/);
  await shot(m, 'open-home');
  await line.click();
  await until('Mila with Bram', () => peek(o.page, '(app, net) => net.room.riders.length === 2'));
  assert.match(await m.page.textContent('.lobby'), /Open rit: iedereen op deze server ziet de groep/);
  console.log('ok  an open ride: on the home screen, joined without a code');

  // Out by mistake: Bram puts Mila out, and lets her back.
  await o.page.locator('.rider', { hasText: 'Mila' }).click();
  await o.page.getByRole('button', { name: 'Uit de groep zetten' }).click();
  await o.page.getByRole('button', { name: 'Ja, zet Mila eruit' }).click();
  await until('Mila out', async () => (await m.page.evaluate(() => document.getElementById('note').textContent)) === 'Je bent uit deze groep gezet.');
  await o.page.keyboard.press('Escape');
  const back = o.page.getByRole('button', { name: 'Mila mag terug' });
  await back.waitFor();
  await shot(o, 'out-lobby');
  await back.click();
  await until('nobody out', async () => !(await o.page.textContent('.lobby')).includes('Uit de groep gezet'));
  await m.page.getByRole('button', { name: /^Meedoen/ }).click();
  await m.page.locator('dialog .club', { hasText: 'De groep van Bram' }).click();
  await until('Mila back with Bram', () => peek(o.page, '(app, net) => net.room.riders.length === 2'));
  console.log('ok  one put out by mistake is let back');

  // A race while Mila watches: she rides in none, her time is not taken,
  // and after it the group's numbers show her its result.
  const bc = await peek(o.page, '(app, net) => net.room.code');
  const lid = await bare(bc, 'Lid 5', 5);
  // Lid 6 stops at 500 m, and the packs leave him out; Lid 7 rides on, slowly, to 300 m.
  const quit = await bare(bc, 'Lid 6', 6);
  const slow = await bare(bc, 'Lid 7', 7);
  await m.page.getByRole('switch', { name: /Ik fiets niet mee/ }).click();
  await until('Mila watches', () => peek(o.page, '(app, net) => net.room.riders.find(r => r.name === "Mila")?.watch'));
  await demo(o.page); // Bram rides: who leads without a trainer would coach from the side
  await o.page.getByRole('button', { name: 'Finish: meer' }).click();
  await until('a race', () => peek(m.page, '(app, net) => !!net.room.plan.finish'));
  await o.page.getByRole('button', { name: /Start de rit/ }).click();
  await until('Mila looks on', () => peek(m.page, '(app) => app.session?.watching && app.session.elapsed > 1'));
  lid.send(JSON.stringify({ t: 'pos', p: [100, 8, 8, 200, 85, 130, 0] }));
  lid.send(JSON.stringify({ t: 'time', id: 'fin', x: 300 }));
  quit.send(JSON.stringify({ t: 'pos', p: [500, 8, 8, 200, 85, 130, 0] }));
  const slowly = setInterval(() => slow.send(JSON.stringify({ t: 'pos', p: [300, 3, 3, 90, 70, 110, 0] })), 400).unref();
  await peek(o.page, "(app, net) => net.send({ t: 'time', id: 'fin', x: 290 })");
  await peek(m.page, "(app, net) => net.send({ t: 'time', id: 'fin', x: 100 })");
  await until('the others in, not her', () => peek(m.page, `(app, net) => {
    const s = app.session;
    return net.room.riders.filter(r => r.times?.fin > 0).length === 2 && !net.room.riders.find(r => r.id === net.you).times
      && s.racers.length === 4 && !s.racers.some(o => o.me);
  }`));
  assert.match(await m.page.locator('.race strong').textContent(), /^Voorop: (Lid 6|Lid 7)$/, 'who is in front, no place of her own');
  // Lid 5, in, turns to watching the others finish: his time stays in the race.
  lid.send(JSON.stringify({ t: 'me', rider: { name: 'Lid 5', ftp: 250, maxhr: 185, watch: true } }));
  await until('Lid watches, in the race with his time', () => peek(o.page, `(app, net) => net.room.riders.find(r => r.name === 'Lid 5')?.watch
    && app.session.racers.find(x => x.name === 'Lid 5')?.fin === 300 && app.session.race().riders.find(x => x.name === 'Lid 5')?.times.fin === 300`));
  await until('Lid 6 in no pack, still in the race', () => peek(m.page, `async (app, net) => {
    const { where } = await import('/js/net.js');
    return where('${quit.me}') === undefined && app.session.racers.find(x => x.name === 'Lid 6')?.d === 500;
  }`), 25000);
  await until('Lid 7 in front, who rides still', async () => (await m.page.locator('.race strong').textContent()) === 'Voorop: Lid 7');
  await o.page.getByRole('button', { name: 'Stop', exact: true }).click();
  await o.page.getByRole('button', { name: /Stop de rit voor/ }).click();
  clearInterval(slowly);
  const after = m.page.getByRole('dialog', { name: 'De groep na de rit' });
  await after.getByRole('heading', { name: 'Uitslag' }).waitFor();
  // Who is not in, the furthest first: also who stopped before the line.
  assert.deepEqual((await after.locator('.places li').allInnerTexts()).map(x => x.replace(/\s+/g, ' ')),
    ['1 Bram 4:50', '2 Lid 5 +10 s', '– Lid 6 niet binnen', '– Lid 7 niet binnen']);
  await shot(m, 'watched-race');
  await m.page.keyboard.press('Escape');
  await m.page.getByRole('switch', { name: /Ik fiets niet mee/ }).click();
  await until('Mila rides again', () => peek(o.page, '(app, net) => !net.room.riders.find(r => r.name === "Mila")?.watch'));
  for (const x of [lid, quit, slow]) {
    x.send(JSON.stringify({ t: 'leave' }));
    x.close();
  }
  console.log('ok  a race while one watches: she rides in none, and sees its result after, who stopped by how far he got; who turns to watching keeps his time');

  // Two groups, one coach: Kees's rides along with Bram's.
  const oc = await peek(o.page, '(app, net) => net.room.code');
  const k = await rider(b, 'Kees', { ftp: 240, color: 2 }, { set, width: 390, height: 844 });
  all.push(k);
  await k.page.getByRole('button', { name: /Samen rijden/ }).click();
  await k.page.waitForSelector('.code');
  await k.page.getByRole('button', { name: 'Rij mee met een andere groep' }).click();
  await shot(k, 'follow-sheet');
  await k.page.getByRole('textbox', { name: 'Code van de andere groep' }).fill(oc.toLowerCase());
  await k.page.getByRole('button', { name: 'Rij mee', exact: true }).click();
  await until('riding along', async () => (await k.page.textContent('.lobby')).includes(`Jullie rijden mee met groep ${oc}`));
  await until('Bram sees them', async () => /De groep van Kees rijdt mee op jullie training en klok, met 1 op de fiets/.test(await o.page.textContent('.lobby')));
  assert.equal(await k.page.getByRole('button', { name: /Start de rit/ }).count(), 0);
  await o.page.getByRole('radio', { name: 'Training' }).click();
  await until('the same workout', async () => (await peek(k.page, '(app, net) => net.room.plan.workout?.name')) === (await peek(o.page, '(app, net) => net.room.plan.workout?.name')));
  await shot(k, 'follow-lobby');
  await shot(o, 'lead-lobby');
  // Mila rides without a trainer, in a browser without Bluetooth: she is
  // not sent to a button that is not there.
  for (const r of [o, k]) await demo(r.page);
  await o.page.getByRole('button', { name: /Start de rit/ }).click();
  await until('both ride', () => peek(k.page, '(app) => app.session?.elapsed > 1'));
  const noteOf = r => r.page.evaluate(() => document.getElementById('note').textContent);
  await until('Mila told', async () => /^Geen trainer verbonden: je staat stil op de weg\. Deze browser kan geen trainer verbinden; wat wel werkt/.test(await noteOf(m)));
  assert.equal(await m.page.getByRole('button', { name: 'Trainer verbinden' }).count(), 0, 'no button to connect one');
  await shot(m, 'no-trainer');
  assert.equal(await peek(k.page, '(app, net) => net.room.clock.at'), await peek(o.page, '(app, net) => net.room.clock.at'), 'one clock');
  assert.ok(!(await peek(k.page, '(app) => app.session.leads')), 'Bram leads');
  await o.page.getByRole('button', { name: 'Stop', exact: true }).click();
  await o.page.getByRole('button', { name: 'Stop de rit voor iedereen' }).click();
  await until('both stop', () => peek(k.page, '(app, net) => net.room.phase === "lobby" && !app.session'));
  console.log('ok  two groups, one coach: one workout, one start, one clock');

  // Kees's phone beside his laptop: his numbers, and his call.
  await k.page.getByRole('button', { name: 'Telefoon als tweede scherm' }).click();
  const link = k.page.locator('dialog .link-text');
  await link.waitFor();
  await shot(k, 'mate-sheet');
  const url = new URL(await link.textContent());
  assert.match(url.search, /^\?mate=[0-9a-f]{32}$/);
  await k.page.keyboard.press('Escape');
  // An iPhone: a second screen needs no Bluetooth either.
  const ph = await rider(b, 'Kees', { ftp: 240, color: 2 }, { set, path: url.pathname.slice(1) + url.search, width: 390, height: 844, iphone: true });
  all.push(ph);
  await ph.page.getByRole('heading', { name: 'Tweede scherm' }).waitFor();
  await ph.page.getByRole('button', { name: 'Bel mee op je laptop' }).click();
  await until('the call on the laptop', () => peek(k.page, '(app, net, call) => call.in'));
  await ph.page.getByRole('button', { name: 'Microfoon' }).waitFor();
  assert.equal(await peek(k.page, '(app, net) => net.room.riders.length'), 1, 'no place of its own');
  await o.page.getByRole('button', { name: /Start de rit/ }).click();
  await until('his numbers', async () => /Vermogen/.test(await ph.page.textContent('.mate')));
  assert.match(await ph.page.textContent('.mate-nums .big'), /^\d+W/);
  // The speed as Dutch writes it, with a comma.
  assert.match(await ph.page.locator('.mate-nums .num', { hasText: 'Snelheid' }).locator('b').textContent(), /^\d+,\d$/);
  await shot(ph, 'mate');
  await ph.page.getByRole('button', { name: 'Ophangen' }).click();
  await until('hung up', async () => !(await peek(k.page, '(app, net, call) => call.in')));
  await o.page.getByRole('button', { name: 'Stop', exact: true }).click();
  await o.page.getByRole('button', { name: 'Stop de rit voor iedereen' }).click();
  // The link worked once: the sheet shows a new one, the phone goes on, and
  // after a reload too, with a key of its own that is not in the address.
  await until('Kees in the lobby', () => k.page.evaluate(() => !!document.querySelector('.lobby')), 20000);
  assert.equal(await ph.page.evaluate(async () => (await (await import('/js/store.js')).rides.all()).length), 0, 'the phone rode nothing, and keeps nothing');
  await k.page.getByRole('button', { name: 'Telefoon als tweede scherm' }).click();
  await until('another link', async () => /\?mate=[0-9a-f]{32}$/.test((await link.textContent()) || '') && (await link.textContent()) !== url.href);
  const second = await link.textContent();
  assert.equal(await ph.page.evaluate(() => location.search), '', 'no key in the address');
  await ph.page.reload();
  await ph.page.getByRole('heading', { name: 'Tweede scherm' }).waitFor();
  await sleep(500);
  assert.equal(await ph.page.getByRole('heading', { name: 'Tweede scherm' }).count(), 1, 'the phone goes on');
  assert.equal(await link.textContent(), second, 'the new link unused');
  await k.page.getByRole('button', { name: 'Nieuwe link' }).click();
  await until('a new link', async () => /\?mate=[0-9a-f]{32}$/.test((await link.textContent()) || '') && (await link.textContent()) !== second);
  await until('the phone stops', async () => /^Je tweede scherm is gestopt/.test(await ph.page.evaluate(() => document.getElementById('note').textContent)));
  await k.page.keyboard.press('Escape');
  console.log('ok  a phone beside the laptop: the numbers, the call, no place; a link that works once, and a phone that comes back');

  // Bram lets Kees's group go: it rides on its own again.
  await o.page.getByRole('button', { name: 'Laat los: de groep van Kees' }).scrollIntoViewIfNeeded();
  await shot(o, 'lead-trail');
  await o.page.getByRole('button', { name: 'Laat los: de groep van Kees' }).click();
  await until('Kees hears it', async () => /^De groep waarmee jullie meereden, heeft jullie losgelaten/.test(await k.page.evaluate(() => document.getElementById('note').textContent)));
  await until('on their own', () => peek(k.page, '(app, net) => !net.room.follows'));
  await k.page.getByRole('button', { name: 'Rij mee met een andere groep' }).waitFor();
  await until('nobody rides along', async () => (await o.page.getByRole('button', { name: /^Laat los/ }).count()) === 0);
  console.log('ok  the group that leads lets one that rides along go');

  // A club whose host is away: who comes first stands in, for the ride,
  // but its time, the list and riding along are the club's own.
  const host = await bare('', 'Gerrit', 9);
  host.send(JSON.stringify({ t: 'club', code: 'proef-club' }));
  host.send(JSON.stringify({ t: 'leave' }));
  await sleep(300);
  const st = await rider(b, 'Joris', { ftp: 280, color: 4 }, { set, path: 'c/proef-club', width: 390, height: 844 });
  all.push(st);
  await until('Joris stands in', async () => /Je neemt het over tot de host van de club er is/.test(await st.page.textContent('.lobby')));
  // The button comes once the route's road is in.
  await st.page.getByRole('button', { name: /Start de rit/ }).waitFor({ timeout: 5000 });
  assert.equal(await st.page.getByRole('button', { name: /Start de rit/ }).count(), 1, 'he starts the ride');
  for (const name of ['Kies een vaste tijd', 'Rij mee met een andere groep']) assert.equal(await st.page.getByRole('button', { name }).count(), 0, name);
  assert.equal(await st.page.getByRole('switch', { name: /Open rit/ }).count(), 0, 'no open ride');
  await shot(st, 'club-stand-in');
  host.close();
  console.log('ok  a club\'s host away: one stands in, for the ride only');

  // A club of CLUBS: who comes first only stands in; its host comes with
  // the key of the link, which leaves the address bar and stays on her device.
  const first = await bare('dinsdag-team', 'Henk', 10);
  const own = await rider(b, 'Ria', { ftp: 220, color: 6 }, { set, width: 390, height: 844 });
  all.push(own);
  // The key after the #: the browser asks no server for it.
  const urls = [];
  own.page.on('request', r => urls.push(r.url()));
  await own.page.goto(`http://localhost:${PORT}/c/dinsdag-team#host=${KEY}`);
  await until('Ria hosts', () => peek(own.page, '(app, net) => net.room?.host === net.you && !net.room.stands?.length'));
  assert.equal(await own.page.evaluate(() => location.pathname + location.search + location.hash), '/c/dinsdag-team', 'no key in the address bar');
  assert.ok(urls.length > 0 && !urls.some(u => u.includes(KEY)), 'nor in any address asked of the server');
  await own.page.getByRole('button', { name: 'Kies een vaste tijd' }).waitFor();
  const kept = () => own.page.evaluate(() => JSON.parse(localStorage.getItem('waaier.owns') || '{}')['dinsdag-team'] ?? '');
  assert.equal(await kept(), KEY, 'the key kept, once right');
  // A link with a made-up key, from a member (an older one, with ?host=):
  // the kept key stays. One that the server says is wrong (the key in CLUBS
  // changed) is sent no more.
  await own.page.goto(`http://localhost:${PORT}/c/dinsdag-team?host=${'f'.repeat(20)}`);
  await until('Ria back as host', () => peek(own.page, '(app, net) => net.room?.host === net.you'));
  assert.equal(await kept(), KEY, 'a made-up key leaves the kept one');
  await own.page.evaluate(() => localStorage.setItem('waaier.owns', JSON.stringify({ 'dinsdag-team': 'e'.repeat(20) })));
  await own.page.reload();
  await until('a wrong key dropped', async () => (await kept()) === '');
  first.close();
  console.log('ok  a club of CLUBS: its host comes with the key of the link, kept only once right');
  // A coach on a laptop without a trainer: at the start she coaches from
  // the side, not on the road at 0 W; after the stop she sees the group.
  // With a trainer after all, she rides along during the next ride.
  // intervals.icu linked, each ride to it by itself: she rides none, so nothing goes.
  const sv = await rider(b, 'Sanne', { ftp: 200, color: 3 }, { set: { ...set, intervals: { id: 'i1', key: 'k'.repeat(24) }, auto: { intervals: true } }, width: 1180, height: 820 });
  all.push(sv);
  const asked = [];
  await sv.ctx.route('**/api/intervals/**', (route, req) => { asked.push(new URL(req.url()).pathname); route.fulfill({ contentType: 'application/json', body: '[]' }); });
  await sv.page.getByRole('button', { name: /Samen rijden/ }).click();
  await sv.page.waitForSelector('.code');
  const ruud = await bare(await sv.page.textContent('.code'), 'Ruud', 11);
  // Henk gave his age, when that was still asked, not his maximum heart rate: the group hears none.
  const henk = await rider(b, 'Henk', { kg: 82, age: 63, color: 1 }, { set, path: await sv.page.textContent('.code'), width: 390, height: 844 });
  all.push(henk);
  await demo(henk.page);
  const told = name => sv.page.locator('.rider', { hasText: name }).locator('.ftp').innerText();
  await until('Henk in the lobby', async () => / · hartslag max niet gegeven$/.test(await told('Henk')));
  assert.match(await told('Ruud'), / · hartslag max 191$/);
  await sv.page.getByText(/^Zonder trainer coach je vanaf de kant/).waitFor();
  await sv.page.getByRole('radio', { name: 'Training' }).click();
  await sv.page.getByRole('button', { name: /Start de rit/ }).click();
  await until('she coaches from the side', () => peek(sv.page, '(app, net) => net.room.riders.find(r => r.id === net.you)?.watch && app.session?.watching'));
  await until('and is told so', async () => /^Geen trainer, dus je coacht vanaf de kant: .* Deze browser kan geen trainer verbinden/.test(await noteOf(sv)));
  await sv.page.locator('.cboard').waitFor();
  assert.equal(await sv.page.locator('.dash').isVisible(), false, 'no numbers of her own');
  await until('the next step as a share of the FTP', async () => /daarna [\d:]+ op \d+%/.test(await sv.page.locator('.plan').innerText()));
  // Ruud's numbers stop a while, as on a lost connection, and come again:
  // his row says how long he is gone, and then what he does again.
  let d = 0;
  const pos = () => ruud.send(JSON.stringify({ t: 'pos', p: [(d += 2), 5, 5, 150, 85, 150, 0, 150] }));
  // Unref'd, so that a check that fails still ends.
  let beat = setInterval(pos, 400).unref();
  const said = async name => (await sv.page.locator('.cb-row', { hasText: name }).locator('.cb-state').innerText()).replace(/\s+/g, ' ');
  await until('Ruud on target', async () => (await said('Ruud')) === 'op doel doel 150 W');
  clearInterval(beat);
  await until('Ruud silent', async () => /^geen verbinding \d/.test(await said('Ruud')));
  beat = setInterval(pos, 400).unref();
  await until('Ruud on target again', async () => (await said('Ruud')) === 'op doel doel 150 W', 5000);
  // Henk's heart rate in beats only: no share of a guess, no verdict on a
  // ceiling of it. Ruud's maximum is his own.
  const hr = name => sv.page.locator('.cb-row', { hasText: name }).locator('.cb-hr').evaluate(e => [e.className, e.innerText.replace(/\s+/g, ' ')]);
  await until('Henk\'s heart rate', async () => /^\d+ bpm$/.test((await hr('Henk'))[1]));
  assert.deepEqual(await hr('Ruud'), ['cb-num cb-hr', '150 79% max']);
  await sv.page.getByRole('button', { name: 'Doelen' }).click();
  await sv.page.getByRole('radio', { name: 'Hartslag' }).click();
  await sv.page.keyboard.press('Escape');
  await until('a ceiling for Ruud', async () => (await hr('Ruud'))[0] === 'cb-num cb-hr t-good');
  assert.equal((await hr('Henk'))[0], 'cb-num cb-hr', 'none for Henk');
  await shot(sv, 'coach-side');
  // Her tab closed, and the link opened anew: back in her place as it was,
  // beside the road with her screen, not on it at 0 W.
  let seen = null;
  ruud.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.t === 'room') seen = m.room; });
  const [room, her] = await peek(sv.page, '(app, net) => [net.code, net.you]');
  await sv.page.close();
  await until('Sanne away', () => seen?.riders.find(r => r.id === her)?.on === false);
  sv.page = await sv.ctx.newPage();
  sv.page.on('pageerror', e => sv.errors.push(`Sanne: ${e.stack || e.message}`));
  await sv.page.goto(`http://localhost:${PORT}/${room}`);
  await until('back beside the road', () => peek(sv.page, `(app, net) => net.you === '${her}' && net.room?.riders.find(r => r.id === net.you)?.watch && app.session?.watching`));
  await sv.page.locator('.cboard').waitFor();
  await until('the others see her watch', () => { const x = seen.riders.find(r => r.id === her); return x?.on && x.watch; });
  await until('Henk rode enough to keep', () => peek(henk.page, '(app) => app.session?.rec.samples.length >= 30'), 40000);
  await sv.page.getByRole('button', { name: 'Stop', exact: true }).click();
  await sv.page.getByRole('button', { name: /Stop de rit voor iedereen/ }).click();
  // The group after the ride, and its file: Henk's heart rate in beats, no
  // share of a maximum, no zones of one, no maximum in the file.
  ruud.send(JSON.stringify({ t: 'sum', s: { secs: 60, dist: 300, power: 150, np: 150, hr: 150, on: 50, aimed: 60, zones: [0, 60], hrzones: [0, 0, 60] } }));
  const group = sv.page.getByRole('dialog', { name: 'De groep na de rit' });
  await until('both rides', async () => (await group.locator('.gsum').count()) === 2, 20000);
  const sum = async name => (await group.locator('.gsum', { hasText: name }).innerText()).replace(/\s+/g, ' ');
  assert.match(await sum('Henk'), / \d+ hartslag /);
  assert.doesNotMatch(await sum('Henk'), /van max|Hartslagzones/);
  assert.match(await sum('Ruud'), / 150 hartslag, 79% van max .*Hartslagzones: Z3 1:00/);
  const [file] = await Promise.all([sv.page.waitForEvent('download'), group.getByRole('button', { name: 'Bewaar als bestand voor een spreadsheet' }).click()]);
  const cells = Object.fromEntries(readFileSync(await file.path(), 'utf8').split('\r\n').slice(1, 3).map(r => r.split(',')).map(r => [r[0], r]));
  assert.deepEqual([cells.Henk[8], cells.Ruud[8]], ['', '191'], 'the maximum, only of who gave it');
  await sv.page.keyboard.press('Escape');
  // No ride of her own: none kept, none sent, no FTP from it.
  assert.equal(await sv.page.evaluate(async () => (await (await import('/js/store.js')).rides.all()).length), 0, 'nothing kept');
  assert.ok(!asked.some(p => p.endsWith('/upload')), 'nothing sent');
  await sv.page.getByRole('button', { name: /Start de rit/ }).click();
  await until('watching again', () => peek(sv.page, '(app) => app.session?.watching && app.session.elapsed > 0'));
  await demo(sv.page);
  await sv.page.getByRole('button', { name: 'Fiets mee' }).click();
  await until('she rides along', () => peek(sv.page, '(app, net) => !net.room.riders.find(r => r.id === net.you)?.watch && !app.session.watching && app.session.ride.v > 0'));
  clearInterval(beat);
  ruud.close();
  await henk.ctx.close();
  console.log('ok  a coach without a trainer coaches from the side, sees each row anew after a silence, a heart rate of no maximum in beats only, '
    + 'comes back so after a closed tab, sees the group after, and rides along with one');

  // The server restarted with a club in the lobby: it is there again, and
  // Nora its host, though Emma is there first. Restarted during a ride with a
  // file for it (ROOMS_FILE): they ride on together, in the same ride. Without:
  // that ride is gone, each rides on alone, and the club's link still works.
  const restart = async () => { stop(); await sleep(500); stop = await serve(env); };
  const nora = await rider(b, 'Nora', { ftp: 210, color: 2 }, { set });
  const emma = await rider(b, 'Emma', { ftp: 220, color: 6 }, { set, lang: 'en', path: '' });
  all.push(nora, emma);
  await nora.page.getByRole('button', { name: /Samen rijden/ }).click();
  await nora.page.getByRole('button', { name: 'Maak er een vaste clublink van' }).click();
  await nora.page.getByRole('textbox', { name: 'Naam van de club' }).fill('donderdagclub');
  await nora.page.getByRole('button', { name: 'Maak de link' }).click();
  await nora.page.getByRole('button', { name: 'Kies een vaste tijd' }).click();
  await nora.page.getByRole('button', { name: 'Bewaar' }).click();
  await nora.page.getByRole('radio', { name: 'Training' }).click();
  await until('her workout, on the server', () => peek(nora.page, '(app, net) => net.room.plan.mode === "workout" && !!net.room.when'));
  await nora.page.goto(`http://localhost:${PORT}/api/health`); // away
  await restart();
  await emma.page.goto(`http://localhost:${PORT}/c/donderdagclub`);
  await until('Emma in the club', async () => /Next ride: .*Every \w+, at /s.test(await emma.page.textContent('.lobby').catch(() => '')));
  assert.equal(await peek(emma.page, '(app, net) => net.room.plan.mode + net.room.stands'), 'workout' + await peek(emma.page, '(app, net) => net.you'), 'for now, she stands in');
  await shot(emma, 'club-restarted-guest');
  await nora.page.goto(`http://localhost:${PORT}/c/donderdagclub`);
  const hosts = '(app, net) => net.room?.riders.length === 2 && net.room.host === net.you && !net.room.stands';
  await until('Nora its host', () => peek(nora.page, hosts));
  await shot(nora, 'club-restarted-host');
  env.ROOMS_FILE = join(dir, 'rooms.json');
  await restart();
  await until('both back by themselves', async () => await peek(nora.page, hosts) && await peek(emma.page, '(app, net) => net.online && net.room.riders.length === 2'), 25000);
  for (const r of [nora, emma]) await demo(r.page);
  await nora.page.getByRole('button', { name: /Start de rit/ }).click();
  for (const r of [nora, emma]) await until(`${r.name} rides`, () => peek(r.page, '(app) => app.session?.ride.d > app.session.start + 5'), 25000);
  const ride = '(app, net) => [app.session.rideNo, net.you, net.room.clock.at].join()', were = [await peek(nora.page, ride), await peek(emma.page, ride)];
  await restart();
  for (const [i, r] of [nora, emma].entries()) {
    await until(`${r.name} back in the ride`, () => peek(r.page, '(app, net) => net.online && !app.session.solo && net.room.phase === "ride" && net.room.riders.every(p => p.on)'), 25000);
    assert.equal(await peek(r.page, ride), were[i], 'the same ride, place and clock');
    const d = await peek(r.page, '(app) => app.session.others[0].d');
    await until(`${r.name} sees the other ride on`, () => peek(r.page, `(app) => app.session.others[0].d > ${d} + 10`));
    await shot(r, 'club-ride-goes-on-' + r.name);
  }
  delete env.ROOMS_FILE;
  await restart();
  for (const [r, says] of [[nora, /^De server is opnieuw gestart en kent deze rit niet meer\. Je rijdt alleen verder/], [emma, /^The server restarted and no longer knows this ride\. You ride on alone/]]) {
    await until(`${r.name} alone`, () => peek(r.page, '(app, net) => app.screen === "ride" && app.session?.solo && !net.room'), 25000);
    assert.match(await r.page.textContent('#note'), says);
    const d = await peek(r.page, '(app) => app.session.ride.d');
    await until(`${r.name} rides on`, () => peek(r.page, `(app) => app.session.ride.d > ${d} + 10`));
    await shot(r, 'club-ride-restarted-' + r.name);
  }
  await emma.ctx.close();
  await nora.page.evaluate(() => { onbeforeunload = null; });
  nora.page.on('dialog', d => d.accept());
  await nora.page.goto(`http://localhost:${PORT}/c/donderdagclub`);
  await until('Nora back in her club', () => peek(nora.page, '(app, net) => net.room?.club === "donderdagclub" && net.room.host === net.you && !net.room.stands && net.room.phase === "lobby"'));
  console.log('ok  the server restarted: the club is there with its time, plan and host, also for who opens its link; who rode rides on together, or without a file for it alone');

  assert.deepEqual(all.flatMap(r => r.errors).filter(e => !/ERR_CONNECTION_(REFUSED|RESET)|closed before receiving a handshake response/.test(e)), [], 'but that the server was away');
  assert.deepEqual(all.flatMap(r => r.outside), [], 'nothing asked of other sites');
  console.log('ok  no errors in any browser, and nothing asked of another site');
} catch (e) {
  console.error('FAILED', e.message);
  console.error(all.flatMap(r => r.errors).join('\n'));
  for (const r of all) await shot(r, 'failed-' + r.name).catch(() => {}); // or the server is never stopped
  process.exitCode = 1;
}
await b.close();
stop();
rmSync(dir, { recursive: true, force: true, maxRetries: 9 }); // the server can still write its last
