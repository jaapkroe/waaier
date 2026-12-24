// What I wear (screens/wardrobe.js), on two phones: a new rider dresses in
// the first questions, sees their own rider turn, and the other one sees the
// same kit, in the lobby and on the road; two in the same jersey are told
// apart; and a kit changed on the way changes on both. About a minute.
// node test/ui/outfit.mjs [folder for screenshots]
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { demo, launch, peek, rider, serve, settings, sleep } from './lib.mjs';

const out = process.argv[2];
if (out) mkdirSync(out, { recursive: true });
const shot = (r, name) => out && r.page.screenshot({ path: `${out}/${name}.png` });
const stop = await serve();
const b = await launch();
const all = [];
const until = async (what, fn, ms = 30000) => { for (const t0 = Date.now(); Date.now() - t0 < ms; await sleep(150)) if (await fn().catch(() => false)) return; throw new Error('never: ' + what); };
// How much of a colour is in a picture of the page: the share of the dots near it, 0..1.
const share = async (page, shot, hex) => page.evaluate(async ([png, want]) => {
  const img = await createImageBitmap(new Blob([Uint8Array.from(atob(png), x => x.charCodeAt(0))])), c = new OffscreenCanvas(img.width, img.height), g = c.getContext('2d');
  g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, img.width, img.height).data, [r, y, u] = [1, 3, 5].map(i => parseInt(want.slice(i, i + 2), 16));
  let n = 0;
  // By its hue, in the sun and in the shade: the same colour, darker or lighter.
  for (let i = 0; i < d.length; i += 4) {
    const k = (d[i] * r + d[i + 1] * y + d[i + 2] * u) / (r * r + y * y + u * u);
    if (k > 0.45 && k < 1.35 && Math.hypot(d[i] - k * r, d[i + 1] - k * y, d[i + 2] - k * u) < 26) n++;
  }
  return n / (d.length / 4);
}, [shot.toString('base64'), hex]);
try {
  const set = { world3d: false };
  const a = await rider(b, '', { ftp: 0, color: 0 }, { set });
  all.push(a);
  const pick = (r, group, name) => r.page.getByRole('radiogroup', { name: group, exact: true }).getByRole('radio', { name, exact: true }).click();
  const mine = r => r.page.evaluate(() => JSON.parse(localStorage.getItem('waaier.me')));
  const fit = a.page.locator('dialog .fit');
  await a.page.getByRole('button', { name: /Samen rijden/ }).click();
  await a.page.getByPlaceholder('Je naam').fill('Lotte');
  await pick(a, 'Je renner', 'Vrouw');
  const { seed } = (await mine(a)).kit;
  assert.ok(seed >= 1, 'drawn by a number of her own');
  assert.equal(await a.page.getByRole('radiogroup', { name: 'Ontwerp' }).count(), 0, 'what to wear opens at a tap');
  await a.page.getByRole('button', { name: 'Verras me' }).click();
  const by = await mine(a);
  assert.ok(by.woman && by.color !== 0 && Object.keys(by.kit).length === 8 && by.kit.seed === seed, `a whole kit by chance: ${JSON.stringify(by)}`);
  await a.page.getByRole('button', { name: 'Kies zelf wat je draagt' }).click();
  await pick(a, 'Ontwerp', 'Stippen');
  await pick(a, 'Kleur', 'Geel');
  await pick(a, 'Tweede kleur', 'Rood');
  assert.ok(await fit.evaluate(e => { const q = e.getBoundingClientRect(); return e.contains(document.elementFromPoint(q.x + q.width / 2, q.y + 8)); }), 'my rider in sight of the last row of colours');
  await pick(a, 'Wat je draagt', 'Sokken');
  await pick(a, 'Hoe hoog', 'Lang');
  await pick(a, 'Kleur', 'Mint');
  await pick(a, 'Wat je draagt', 'Fiets');
  await pick(a, 'Kleur', 'Limoen');
  const now = await mine(a), kit = { design: 12, second: 7, high: 2, socks: 18, bike: 15, seed };
  assert.deepEqual([now.color, { ...now.kit, shorts: 0, helmet: 0 }], [10, { ...kit, shorts: 0, helmet: 0 }]);
  assert.deepEqual([now.kit.shorts, now.kit.helmet], [by.kit.shorts, by.kit.helmet], 'the rest as it was');
  // The rider in the sheet wears it, and turns.
  const seen = async hex => share(a.page, await fit.screenshot(), hex);
  await until('my rider in yellow', async () => (await seen('#f2c230')) > 0.006);
  assert.ok((await seen('#d9372c')) > 0.002, 'with red dots');
  const first = await fit.screenshot();
  await until('it turns', async () => !first.equals(await fit.screenshot()));
  await shot(a, 'first-questions');
  await a.page.getByRole('button', { name: 'Verder' }).click();
  const code = (await a.page.textContent('.code')).trim();
  console.log('ok  the first questions ask a man or a woman and dress the rider, by surprise or piece by piece, on a rider that turns');

  // Henk, in the same yellow: on both screens each knows the other's kit, and the dots differ.
  const h = await rider(b, 'Henk', { ftp: 200, color: 10 }, { path: code, set, width: 844, height: 390 });
  all.push(h);
  await until('Henk sees her kit', () => peek(h.page, `(app, net) => { const x = net.room.riders.find(r => r.name === 'Lotte'); return x.woman && x.color === 10 && x.kit.design === 12 && x.kit.bike === 15 && x.kit.seed === ${seed}; }`));
  const colours = r => r.page.evaluate(() => [...document.querySelectorAll('.echelon .rider')].map(e => e.style.getPropertyValue('--c')));
  const [c1, c2] = [await colours(a), await colours(h)];
  assert.deepEqual(c1, c2, 'the same on both');
  assert.ok(c1.length === 2 && c1[0] === '#f2c230' && c1[1] !== '#f2c230', `the later one another tint: ${c1}`);
  console.log('ok  the other one hears it, and two in the same yellow have each a colour of their own on the lists');

  // On the road: he sees her in yellow with red dots, on the drawn road too.
  for (const r of all) await demo(r.page);
  await a.page.getByRole('button', { name: /Start de rit/ }).click();
  await until('both on the road', () => peek(h.page, '(app) => app.session?.others.length === 1 && app.session.ride.d > app.session.start + 5'), 45000);
  const worn = r => r.page.evaluate(async () => {
    const { lookFor } = await import('/js/view/rider3d.js'), { hexOf, looksOf } = await import('/js/engine/kit.js'), { net } = await import('/js/net.js');
    const x = net.room.riders.find(q => q.name === 'Lotte'), l = lookFor({ who: x.name, color: hexOf(x.color), ...looksOf(x) });
    return [l.woman, l.design, l.wear.jersey, l.wear.accent, l.wear.socks, l.wear.frame];
  });
  assert.deepEqual(await worn(h), [true, 11, '#f2c230', '#d9372c', '#5fdcae', '#b4d92a']);
  assert.deepEqual(await worn(h), await worn(a));
  const tile = (r, name) => r.page.evaluate(n => [...document.querySelectorAll('.tile')].find(t => t.textContent.includes(n))?.style.getPropertyValue('--c'), name);
  assert.deepEqual([await tile(h, 'Lotte'), await tile(h, 'Jij')], c1);
  await shot(h, 'road');
  // The race kept with the ride has them in the room's order on both phones, not me first: on the results each has the colour of the way.
  const kept = r => peek(r.page, '(app) => app.session.race().riders.map(x => x.name)');
  for (const r of all) await until('both in the race', async () => (await kept(r)).length === 2);
  assert.deepEqual([await kept(a), await kept(h)], [['Lotte', 'Henk'], ['Lotte', 'Henk']]);
  // Dressed anew on the way: on her own tile and on his.
  await settings(a.page, 'Renner');
  await until('her rider in the settings', async () => (await seen('#f2c230')) > 0.006);
  await shot(a, 'settings');
  await pick(a, 'Wat je draagt', 'Trui');
  await pick(a, 'Kleur', 'Paars');
  await a.page.keyboard.press('Escape');
  await until('his Lotte in purple', async () => (await tile(h, 'Lotte')) === '#7a4fd0' && (await worn(h))[2] === '#7a4fd0');
  await until('hers too', async () => (await tile(a, 'Jij')) === '#7a4fd0');
  await until('and he in his own yellow', async () => (await tile(h, 'Jij')) === '#f2c230');
  console.log('ok  on the road each wears what they chose, and a kit changed on the way changes on both screens');

  // Without WebGL2 the rider is the flat one, dressed alike; and for who
  // asked for less motion it stands still until it is turned.
  const f = await rider(b, 'Vlak', { ftp: 200, color: 0, kit: { design: 2, second: 11 } }, { width: 360, height: 640, before: ctx => ctx.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (k, ...x) { return k === 'webgl2' ? null : get.call(this, k, ...x); };
  }) });
  all.push(f);
  await settings(f.page, 'Renner');
  const flat = f.page.locator('dialog .fit');
  await until('flat, in blue', async () => (await share(f.page, await flat.screenshot(), '#1f6feb')) > 0.006);
  assert.ok((await share(f.page, await flat.screenshot(), '#f2c230')) > 0.002, 'with a yellow band');
  await shot(f, 'flat');
  // On a small phone the colours are in rows close together.
  const rows = await f.page.locator('.jerseys').first().evaluate(e => [...new Set([...e.children].map(x => Math.round(x.getBoundingClientRect().y)))]);
  assert.ok(rows.length > 1 && rows.length < 6 && rows.every((y, i) => !i || y - rows[i - 1] < 60), `the rows of colours at ${rows}`);
  const s = await rider(b, 'Stil', { ftp: 200, color: 0 }, { before: ctx => ctx.addInitScript(() => {
    const ask = window.matchMedia;
    window.matchMedia = q => (/reduced-motion/.test(q) ? { matches: true, addEventListener() {} } : ask.call(window, q));
  }) });
  all.push(s);
  await settings(s.page, 'Renner');
  const calm = s.page.locator('dialog .fit');
  await until('drawn', async () => (await share(s.page, await calm.screenshot(), '#1f6feb')) > 0.006);
  const [x, y] = [await calm.screenshot(), (await sleep(900), await calm.screenshot())];
  assert.ok(x.equals(y), 'it stands still');
  const box = await calm.boundingBox();
  await s.page.mouse.move(box.x + 100, box.y + 90);
  await s.page.mouse.down();
  await s.page.mouse.move(box.x + 200, box.y + 90, { steps: 5 });
  await s.page.mouse.up();
  await until('turned by a swipe', async () => !x.equals(await calm.screenshot()));
  console.log('ok  the flat rider where there is no WebGL2, and one that stands still for who asked for less motion');
  const errors = all.flatMap(r => r.errors);
  assert.deepEqual(errors, []);
} catch (e) {
  if (out) for (const r of all) await r.page.screenshot({ path: `${out}/failed-${r.name || 'Lotte'}.png` }).catch(() => {});
  throw e;
} finally { await b.close(); stop(); }
