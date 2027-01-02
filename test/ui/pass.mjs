// The group pass (docs/server.md, "The host's pass"): on a server with
// HOST_PASS a host without one hears it in the lobby and at Start, a guest
// takes one in her phone app with a pretend Google Play, and the whole group
// rides, the host in a browser too; the next group gets it by itself. Under
// half a minute: node test/ui/pass.mjs [folder for screenshots]
import assert from 'node:assert/strict';
import { createSign, generateKeyPairSync } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { PORT, launch, peek, rider, serve } from './lib.mjs';

const out = process.argv[2];
if (out) mkdirSync(out, { recursive: true });
const shot = async (r, name) => { if (out) await r.page.screenshot({ path: `${out}/${name}.png` }); };
const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const stop = await serve({ HOST_PASS: 'on', PLAY_KEY: publicKey.export({ type: 'spki', format: 'der' }).toString('base64'), ANDROID_APP_URL: 'https://example.org/app' });
const b = await launch(), all = [];
try {
  const { pass } = await (await fetch(`http://localhost:${PORT}/api/config`)).json();
  assert.match(pass, /^nl\.yannie\./, 'the server names the product');
  const text = JSON.stringify({ orderId: 'GPA.1', packageName: 'nl.yannie.waaier', productId: pass, purchaseState: 0, purchaseToken: 't' });
  const proof = { store: 'google', text, sig: createSign('RSA-SHA1').update(text).sign(privateKey, 'base64') };

  // At home: riding alone asks for nothing.
  const h = await rider(b, 'Sanne', { ftp: 190 }, { set: { world3d: false }, width: 1280, height: 800 });
  all.push(h);
  await h.page.getByRole('button', { name: /Samen rijden/ }).click();
  await h.page.getByRole('button', { name: /Voor de start is één groepspas nodig/ }).waitFor();
  const code = await h.page.textContent('.code');
  await shot(h, 'lobby');
  await h.page.getByRole('button', { name: 'Start de rit' }).click();
  const told = h.page.getByRole('dialog', { name: 'De groepspas' });
  await told.getByText(/De pas koop je in de Indoor Tourist-app op een telefoon/).waitFor();
  await told.getByRole('link', { name: 'De app voor Android' }).waitFor();
  await shot(h, 'browser');
  assert.equal(await peek(h.page, '(app, net) => net.room.phase'), 'lobby');
  console.log('ok  without a pass the group waits, and its host hears why');

  // A guest in the app: her lobby asks her for nothing; she takes the pass from the help.
  const app = ctx => ctx.addInitScript(({ proof, url }) => {
    const has = () => localStorage.getItem('has') === '1';
    window.asked = [];
    window.indoorTouristApp = { server: url, version: '9', pass: async op => {
      window.asked.push(op);
      if (op === 'buy') { if (window.no) return {}; localStorage.setItem('has', '1'); return { proof }; }
      return has() ? { proof } : { price: '€ 2,00', trial: true };
    } };
  }, { proof, url: `http://localhost:${PORT}` });
  const g = await rider(b, 'Lotte', { ftp: 230, color: 5 }, { set: { world3d: false }, width: 320, height: 640, path: code, before: app });
  all.push(g);
  await g.page.waitForSelector('.lobby');
  await g.page.waitForFunction(() => window.asked.length === 1);
  assert.equal(await g.page.getByText(/groepspas nodig/).count(), 0, 'nothing for a guest');
  await peek(g.page, `async app => { (await import('/js/screens/help.js')).helpSheet(app, 'pass'); }`);
  const sells = g.page.getByRole('dialog', { name: 'De groepspas' });
  await sells.getByText('€ 2,00 per maand. De eerste maand is gratis.').waitFor();
  await shot(g, 'store');
  assert.ok(await sells.evaluate(d => d.scrollWidth <= d.clientWidth), 'it fits a small phone');
  await g.page.evaluate(() => { window.no = true; });
  await sells.getByRole('button', { name: 'Begin de gratis maand' }).click();
  await sells.getByRole('button', { name: 'Begin de gratis maand' }).waitFor(); // the store's window closed: as it was
  await g.page.evaluate(() => { window.no = false; });
  await sells.getByRole('button', { name: 'Begin de gratis maand' }).click();
  await sells.getByText('Je hebt de pas.').waitFor();
  await sells.getByText('Deze groep kan starten.').waitFor();
  await shot(g, 'bought');
  await told.getByText('Deze groep kan starten.').waitFor();
  await told.getByRole('button', { name: 'Sluiten' }).click();
  assert.equal(await h.page.getByText(/groepspas nodig/).count(), 0);
  await h.page.getByRole('button', { name: 'Start de rit' }).click();
  for (const r of [h, g]) await r.page.waitForFunction(() => document.body.dataset.screen === 'ride');
  console.log('ok  a guest takes it in the app, and the whole group rides, the host in a browser too');

  // The next group: her app shows the pass by itself.
  const n = await rider(b, 'Lotte', { ftp: 230 }, { set: { world3d: false }, before: async ctx => { await app(ctx); await ctx.addInitScript(() => localStorage.setItem('has', '1')); } });
  all.push(n);
  await n.page.getByRole('button', { name: /Samen rijden/ }).click();
  await n.page.waitForSelector('.code');
  await n.page.waitForFunction(async () => (await import('/js/net.js')).net.room?.unpaid === false);
  await n.page.getByRole('button', { name: 'Start de rit' }).click();
  await n.page.waitForFunction(() => document.body.dataset.screen === 'ride');
  console.log('ok  who has the pass starts a group as before');
  assert.deepEqual(all.flatMap(r => r.errors), []);
} catch (e) {
  console.error('FAILED', e.message);
  for (const r of all) await shot(r, 'failed-' + r.name).catch(() => {}); // or the server is never stopped
  process.exitCode = 1;
}
await b.close();
stop();
