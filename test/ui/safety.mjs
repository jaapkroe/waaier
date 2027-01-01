// Riding with others safely, in three browsers: the house rules agreed to
// once before a name reaches others; a rider blocked in the group, whose
// words and picture go, both ways, and back; one reported in the ride, with
// the words, in the game log; one reported by a line after they left; and
// who is in the ban file, or has a rude name, comes in no more. About half
// a minute: node test/ui/safety.mjs [folder for screenshots]
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { demo, launch, peek, rider, serve, sleep } from './lib.mjs';

const out = process.argv[2];
if (out) mkdirSync(out, { recursive: true });
const shot = async (r, name) => { if (out) await r.page.screenshot({ path: `${out}/${name}.png` }); };
const until = async (what, fn, ms = 20000) => { for (const t0 = Date.now(); Date.now() - t0 < ms; await sleep(100)) if (await fn()) return; throw new Error('never: ' + what); };
const dir = mkdtempSync(join(tmpdir(), 'indoor-tourist-games-'));
const log = t => readdirSync(dir).filter(f => f.endsWith('.jsonl')).flatMap(f => readFileSync(join(dir, f), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l))).filter(r => r.t === t);
const stop = await serve({}, ['-games', dir]);
const b = await launch();
const open = r => r.page.locator('dialog[open]').last();
const tap = (r, name) => open(r).getByRole('button', { name, exact: true }).click();
const all = [];
try {
  const set = { world3d: false };
  const a = await rider(b, 'Jaap', { ftp: 260, color: 0 }, { set: { ...set, rules: 0 }, scale: 2 });
  all.push(a);
  // The house rules: Back leaves it, Agree goes on; the next time they are not asked.
  await a.page.getByRole('button', { name: /Samen rijden/ }).click();
  await open(a).getByText('Last van iemand?').waitFor();
  await shot(a, 'rules-agree');
  await tap(a, 'Lees de huisregels'); await open(a).getByText('Wat hier niet hoort').waitFor(); await shot(a, 'rules');
  await a.page.keyboard.press('Escape');
  await tap(a, 'Terug');
  assert.equal(await peek(a.page, '(app, net) => net.code'), '', 'not in a group');
  await a.page.getByRole('button', { name: /Samen rijden/ }).click(); await tap(a, 'Akkoord');
  const code = (await a.page.textContent('.code')).trim();
  await a.page.reload(); await a.page.waitForSelector('.code');
  console.log('ok  the house rules are agreed to once, before a name reaches others');

  const s = await rider(b, 'Sanne', { ftp: 190, color: 3 }, { path: code, set });
  const c = await rider(b, 'Bram', { ftp: 310, color: 1 }, { path: code, set });
  all.push(s, c);
  await until('three', () => peek(a.page, '(app, net) => net.room.riders.length === 3'));
  for (const r of all) await r.page.getByRole('button', { name: /Bel mee/ }).first().click();
  const sees = (r, name) => peek(r.page, `(app, net, call) => { const x = net.room.riders.find(x => (x.real || x.name) === '${name}'); return call.video(x?.id)?.videoWidth > 0; }`);
  const pairs = [[a, 'Sanne'], [a, 'Bram'], [s, 'Jaap'], [s, 'Bram'], [c, 'Jaap'], [c, 'Sanne']];
  for (const [r, n] of pairs) await until(`${r.name} sees ${n}`, () => sees(r, n), 30000);

  // Not the host's: a tap on a rider in the group. Sanne blocks Bram.
  await s.page.locator('.rider', { hasText: 'Bram' }).click();
  await open(s).getByRole('button', { name: 'Blokkeren', exact: true }).waitFor(); await shot(s, 'person');
  await tap(s, 'Blokkeren');
  await s.page.locator('.rider', { hasText: 'Geblokkeerd' }).waitFor(); await shot(s, 'blocked');
  await until('no picture of Bram', async () => !(await sees(s, 'Bram')) && !(await sees(c, 'Sanne')));
  assert.ok(await sees(a, 'Bram') && await sees(a, 'Sanne') && await sees(s, 'Jaap'), 'Jaap sees both');
  assert.equal(await c.page.getByText('Geblokkeerd').count(), 0, 'Bram is not told');
  await s.page.locator('.rider', { hasText: 'Geblokkeerd' }).click();
  await open(s).getByRole('heading', { name: 'Bram' }).waitFor(); await tap(s, 'Opheffen');
  await until('Bram’s picture again', async () => (await sees(s, 'Bram')) && (await sees(c, 'Sanne')), 30000);
  console.log('ok  a block takes the picture and the name, for the two alone, and it can be lifted');

  // In the ride, Jaap on the road too: what Bram typed, then a report from his tile, by the host.
  await demo(a.page);
  await a.page.getByRole('button', { name: /Start de rit/ }).click();
  for (const r of all) await r.page.waitForSelector('.ride .faces .tile');
  const type = async (r, text) => {
    await r.page.getByRole('button', { name: 'Berichten' }).click();
    await open(r).getByRole('textbox').fill(text); await tap(r, 'Stuur');
    await open(r).getByText(text).waitFor(); await r.page.keyboard.press('Escape');
  };
  await type(c, 'iets lelijks'); await type(s, 'hoi allemaal');
  await a.page.getByRole('button', { name: 'Berichten' }).click(); await open(a).getByText('iets lelijks').waitFor(); await shot(a, 'messages');
  await a.page.keyboard.press('Escape');
  await a.page.locator('.faces .tile', { hasText: 'Bram' }).click(); await tap(a, 'Blokkeren of melden'); await tap(a, 'Melden…');
  assert.ok(await open(a).getByRole('button', { name: 'Melden', exact: true }).isDisabled(), 'first a reason');
  await open(a).getByRole('radio', { name: 'Grof of beledigend' }).click(); await open(a).getByRole('textbox').fill('Hij scheldt');
  await shot(a, 'report'); await tap(a, 'Melden');
  await a.page.getByText('De melding is ontvangen.').waitFor();
  await until('the report in the game log', () => log('report').length === 1, 3000);
  const [x] = log('report');
  assert.deepEqual([x.reason, x.text, x.by.name, x.of.name, x.lines.map(l => l.text)], ['grof', 'Hij scheldt', 'Jaap', 'Bram', ['iets lelijks']]);
  assert.match(x.of.key, /^[0-9a-f]{32}$/);
  await a.page.getByRole('button', { name: 'Berichten' }).click(); await open(a).getByText('hoi allemaal').waitFor();
  assert.equal(await open(a).getByText('iets lelijks').count(), 0, 'his words are gone');
  await a.page.keyboard.press('Escape');
  console.log('ok  a report from the ride is in the game log, with the last words, and blocks');

  // Sanne leaves: her line stays, and a tap on her name there still reports her.
  await peek(s.page, '(app, net) => net.leave()');
  await until('she left', () => peek(a.page, '(app, net) => net.room.riders.length === 2'));
  await a.page.getByRole('button', { name: 'Berichten' }).click(); await tap(a, 'Sanne');
  assert.equal(await open(a).getByRole('button', { name: 'Blokkeren', exact: true }).count(), 0);
  await tap(a, 'Melden…'); await open(a).getByRole('radio', { name: 'Iets anders' }).click(); await tap(a, 'Melden');
  await until('the second report', () => log('report').length === 2, 5000);
  assert.deepEqual([log('report')[1].of.name, log('report')[1].left], ['Sanne', true]);
  console.log('ok  who has left can be reported by their line');

  // Bram in the ban file: his connection back is refused; and a rude name comes in nowhere.
  writeFileSync(join(dir, 'bans.txt'), `key:${x.of.key}  # test\n`);
  await sleep(10500); // the server looks at the file at most once in 10 s
  await c.page.goto(new URL('/', c.page.url()).href);
  await c.page.getByRole('button', { name: /Samen rijden/ }).click();
  await c.page.getByText('Je bent hier geweerd.').waitFor(); await shot(c, 'banned');
  const k = await rider(b, 'K4nker', {}, { path: code, set });
  await k.page.getByText('Die naam kan hier niet.').waitFor();
  for (const r of all) assert.deepEqual(r.errors, []);
  console.log('ok  who is banned, or has a rude name, comes in no more');
} catch (e) {
  for (const r of all) { if (out) await r.page.screenshot({ path: `${out}/FAIL-${r.name}.png` }).catch(() => {}); console.log(r.name, r.errors); }
  throw e;
} finally { await b.close(); stop(); rmSync(dir, { recursive: true, force: true }); }
