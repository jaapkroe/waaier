// Connecting a trainer as a person does it, in the sheet, with a pretend
// Bluetooth in the browser: one that works, one whose FTMS fails but that has
// FE-C, and one that never answers. About half a minute.
import assert from 'node:assert/strict';
import { URL, demo, launch, rider, serve, sleep } from './lib.mjs';

const fake = kind => {
  const long = n => (typeof n === 'number' ? `0000${n.toString(16)}-0000-1000-8000-00805f9b34fb` : n);
  window.wrote = [];
  const char = (id, data, every) => Object.assign(new EventTarget(), {
    properties: { write: true },
    async startNotifications() { if (data) setInterval(() => { this.value = new DataView(Uint8Array.from(data).buffer); this.dispatchEvent(new Event('characteristicvaluechanged')); }, every); },
    async writeValueWithResponse(b) { window.wrote.push([...b]); },
  });
  const service = (id, chars) => ({ uuid: long(id), getCharacteristic: async c => { if (!chars[c]) throw new DOMException('No Characteristics matching', 'NotFoundError'); return chars[c]; } });
  const ftms = service(0x1826, kind === 'fec' ? {} : { [0x2ad2]: char(0, [0x44, 0, 0xb8, 0x0b, 180, 0, 215, 0], 250), [0x2ad9]: char(0) });
  const fec = service('6e40fec1-b5a3-f393-e0a9-e50e24dcca9e', { '6e40fec2-b5a3-f393-e0a9-e50e24dcca9e': char(0, [0xa4, 9, 0x4e, 5, 25, 7, 88, 0, 0, 0xfa, 0x60, 0x30, 0], 250), '6e40fec3-b5a3-f393-e0a9-e50e24dcca9e': char(0) });
  // Power pedals: Cycling Power only, 230 W.
  const power = service(0x1818, { [0x2a63]: char(0, [0, 0, 230, 0], 250) });
  const device = Object.assign(new EventTarget(), { name: kind === 'meter' ? 'Assioma' : 'Tacx Neo 2T' });
  device.gatt = { connected: false, disconnect() { this.connected = false; }, connect: async () => { if (kind === 'deaf') await new Promise(() => {}); device.gatt.connected = true; return { getPrimaryServices: async () => (kind === 'meter' ? [power] : [ftms, fec]) }; } };
  Object.defineProperty(navigator, 'bluetooth', { value: { requestDevice: async o => { window.asked = o; return device; } } });
};

const APP = 'https://testflight.apple.com/join/Waaier01';
const stop = await serve({ IOS_APP_URL: APP });
const b = await launch();
const answers = (page, what) => Promise.race([page.evaluate(() => true), sleep(5000).then(() => { throw new Error('the page hangs: ' + what); })]);
try {
  for (const kind of ['ftms', 'fec', 'deaf']) {
    const r = await rider(b, 'Jaap', { ftp: 260 });
    await r.page.evaluate(fake, kind);
    const { page } = r;
    await page.evaluate(async () => { (await import('/js/main.js')).app.sensors(); });
    // The FE-C one is found among all devices, the others by what they announce.
    await page.getByRole('button', { name: kind === 'fec' ? /Toon alles/ : /^Verbinden$/ }).first().click({ noWaitAfter: true, timeout: 4000 });
    await answers(page, kind);
    const asked = await page.evaluate(() => window.asked);
    assert.equal(!!asked.acceptAllDevices, kind === 'fec');
    assert.equal(!!asked.filters, kind !== 'fec', 'the browser refuses both at once');
    if (kind === 'deaf') {
      await page.getByText('Verbinden…').waitFor();
      await page.getByText('Geen verbinding').waitFor({ timeout: 18000 });
      console.log('ok  a trainer that never answers is given up and tried again');
    } else {
      await page.getByText('Verbonden', { exact: true }).waitFor({ timeout: 5000 });
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: /Alleen rijden/ }).click();
      await page.getByRole('radio', { name: 'Training' }).click();
      await page.getByRole('button', { name: 'Start', exact: true }).click();
      const power = kind === 'ftms' ? '215' : '250';
      await page.waitForFunction(p => document.querySelector('.power')?.textContent === p, power, { timeout: 15000 });
      const wrote = await page.evaluate(() => window.wrote);
      if (kind === 'ftms') assert.deepEqual(wrote.slice(0, 3).map(w => w[0]), [0, 7, 5], 'takes control, starts, sets watts');
      else assert.ok(wrote[0][4] === 55 && wrote.length > 1 && wrote.slice(1).every(w => w[4] === 49), 'tells the weight once, then sets watts');
      console.log(`ok  ${kind}: connected in the sheet, ${power} W on the screen, the trainer gets its target`);
      if (kind === 'ftms') {
        // On the way: settings, and the trainer follows the route instead.
        await page.getByRole('button', { name: 'Instellingen', exact: true }).click();
        await page.getByRole('radio', { name: 'de route' }).click();
        await page.keyboard.press('Escape');
        const from = await page.evaluate(() => window.wrote.length);
        await page.waitForFunction(n => window.wrote.slice(n).some(w => w[0] === 0x11), from, { timeout: 5000 });
        assert.ok(await page.evaluate(n => window.wrote.slice(n).every(w => w[0] !== 5), from + 1), 'no more watts set');
        // A virtual gear up: the road weighs 12% more, in its rolling resistance too.
        const crr = () => page.evaluate(() => window.wrote.filter(w => w[0] === 0x11).at(-1)[5]);
        assert.equal(await crr(), 50, '0.005');
        await page.getByRole('button', { name: 'Versnelling: meer' }).click();
        await page.waitForFunction(() => window.wrote.filter(w => w[0] === 0x11).at(-1)[5] === 56, null, { timeout: 5000 });
        console.log('ok  settings on the way: the trainer follows the route instead of the workout, with a virtual gear');
      }
    }
    assert.deepEqual(r.errors, []);
    await r.ctx.close();
  }
  // Power pedals on a bike without a smart trainer: enough to ride.
  const m = await rider(b, 'Jaap', { ftp: 260 });
  await m.page.evaluate(fake, 'meter');
  await m.page.evaluate(async () => { (await import('/js/main.js')).app.sensors(); });
  await m.page.locator('.field', { hasText: 'Vermogensmeter' }).getByRole('button', { name: 'Verbinden' }).click({ noWaitAfter: true, timeout: 4000 });
  await answers(m.page, 'meter');
  await m.page.getByText('Verbonden: zijn watts tellen', { exact: true }).waitFor({ timeout: 5000 });
  await m.page.keyboard.press('Escape');
  await m.page.getByRole('button', { name: /Assioma/ }).waitFor({ timeout: 3000 });
  await m.page.getByRole('button', { name: /Alleen rijden/ }).click();
  await m.page.getByRole('button', { name: 'Start', exact: true }).click();
  await m.page.waitForFunction(() => document.querySelector('.power')?.textContent === '230', null, { timeout: 15000 });
  assert.equal(await m.page.getByText(/^Geen trainer/).count(), 0);
  assert.deepEqual(m.errors, []);
  await m.ctx.close();
  console.log('ok  power pedals alone: connected as a meter, Start, and their watts on the screen');
  const d = await rider(b, 'Jaap', { ftp: 260 });
  await d.page.getByRole('button', { name: /Trainer verbinden/ }).click();
  await d.page.getByRole('switch', { name: /Proeftrainer/ }).click({ noWaitAfter: true, timeout: 4000 });
  await answers(d.page, 'demo trainer');
  console.log('ok  the demo trainer switches on in the sheet');
  // From the sheet to ride alone: Start is there as soon as the sheet over it closes.
  const e = await rider(b, 'Jaap', { ftp: 260 });
  await e.page.getByRole('button', { name: /^Alleen rijden/ }).click();
  const solo = e.page.getByRole('dialog', { name: 'Alleen rijden' });
  await solo.getByRole('button', { name: 'Trainer verbinden' }).click();
  await e.page.getByRole('switch', { name: /Proeftrainer/ }).click({ noWaitAfter: true, timeout: 4000 });
  await e.page.keyboard.press('Escape');
  await solo.getByRole('button', { name: 'Start', exact: true }).waitFor({ timeout: 3000 });
  assert.deepEqual(e.errors, []);
  console.log('ok  ride alone: Start shows once the demo trainer is on, without going back');
  // The 3D world on the Alpe, on by default: built meanwhile, then drawn; the
  // meter, switched on in the settings on the way, says what it costs; 2D
  // there too, and back. Open photos chosen: asked for in 2D alone.
  const f = await rider(b, 'Jaap', { ftp: 260, street: 'open' });
  const photos = () => f.outside.filter(u => /panoramax|mapillary/.test(u)).length;
  await f.page.evaluate(() => localStorage.setItem('waaier.solo', JSON.stringify({ plan: { mode: 'ride', route: 'alpe', even: true, together: false, bots: 1 }, road: null })));
  await f.page.reload();
  await f.page.getByRole('button', { name: /^Alleen rijden/ }).click();
  await f.page.getByRole('dialog', { name: 'Alleen rijden' }).getByRole('button', { name: 'Trainer verbinden' }).click();
  await f.page.getByRole('switch', { name: /Proeftrainer/ }).click({ noWaitAfter: true, timeout: 4000 });
  await f.page.keyboard.press('Escape');
  await f.page.getByRole('button', { name: 'Start', exact: true }).click();
  const settings = f.page.getByRole('button', { name: 'Instellingen', exact: true });
  await settings.click();
  assert.equal(await f.page.getByRole('radio', { name: '3D' }).getAttribute('aria-checked'), 'true', '3D by default');
  await f.page.getByRole('switch', { name: /^Resourcemeter/ }).click();
  await f.page.keyboard.press('Escape');
  await f.page.waitForSelector('canvas.world3d:not([hidden])', { timeout: 20000 });
  await f.page.waitForFunction(() => /^3D · \d+ fps/.test(document.querySelector('.meter')?.textContent), null, { timeout: 5000 });
  assert.equal(await f.page.evaluate(() => document.querySelector('.ride').classList.contains('photos')), false, 'no photos meanwhile');
  assert.equal(photos(), 0, 'none asked for while the 3D world was built or shown');
  await settings.click();
  await f.page.getByRole('radio', { name: '2D' }).click();
  await f.page.keyboard.press('Escape');
  await f.page.waitForFunction(() => !document.querySelector('canvas.world3d') && /^2D/.test(document.querySelector('.meter')?.textContent), null, { timeout: 5000 });
  for (const t0 = Date.now(); !photos() && Date.now() - t0 < 5000;) await sleep(100);
  assert.ok(photos() > 0, 'in 2D the photos are asked for');
  await settings.click();
  await f.page.getByRole('radio', { name: '3D' }).click();
  await f.page.keyboard.press('Escape');
  const asked = photos();
  await f.page.waitForFunction(() => /^3D · \d+ fps/.test(document.querySelector('.meter')?.textContent), null, { timeout: 20000 });
  await sleep(1500);
  assert.equal(photos(), asked, 'none asked for in 3D again');
  assert.deepEqual(f.errors, []);
  console.log('ok  the 3D world on the Alpe: on by default, built, drawn; the meter on in the settings says 3D; 2D there, the drawn road and the chosen photos, and back without them');
  // Before the ride, in the settings: the world, its detail and the meter.
  // On a phone with a rider along, the meter says all it measures.
  const g = await rider(b, 'Jaap', { ftp: 260 });
  await g.page.evaluate(() => localStorage.setItem('waaier.solo', JSON.stringify({ plan: { mode: 'ride', route: 'alpe', even: true, together: false, bots: 1 }, road: null })));
  await g.page.reload();
  await g.page.getByRole('button', { name: /^Jaap/ }).click();
  assert.equal(await g.page.getByRole('radio', { name: '3D' }).getAttribute('aria-checked'), 'true', '3D by default');
  assert.equal(await g.page.getByRole('radio', { name: 'Normaal' }).getAttribute('aria-checked'), 'true', 'normal detail by default');
  await g.page.getByRole('radio', { name: '2D' }).click();
  await g.page.getByRole('radio', { name: 'Hoog' }).waitFor({ state: 'detached', timeout: 2000 });
  await g.page.getByRole('radio', { name: '3D' }).click();
  await g.page.getByRole('radio', { name: 'Hoog' }).click();
  await g.page.getByRole('switch', { name: /^Resourcemeter/ }).click();
  await g.page.keyboard.press('Escape');
  await demo(g.page);
  await g.page.getByRole('button', { name: /^Alleen rijden/ }).click();
  await g.page.getByRole('button', { name: 'Start', exact: true }).click();
  await g.page.waitForFunction(() => /^3D · \d+ fps/.test(document.querySelector('.meter')?.textContent), null, { timeout: 25000 });
  const lines = await g.page.$$eval('.meter span', s => s.filter(e => e.offsetHeight).map(e => e.textContent));
  assert.equal(lines.length, 3, lines.join(' | '));
  assert.match(lines[2], /k △ .* hoog · bouw/);
  assert.deepEqual(g.errors, []);
  console.log('ok  the world, its detail and the meter chosen before the ride; the meter says all it measures');
  // An iPhone without Bluetooth: Safari and the web app on the home screen
  // point to the app; the app itself, should its Bluetooth be missing, says so.
  const SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
  for (const [what, ua, standalone, says, link] of [
    ['Safari', SAFARI, false, /Zelf fietsen kan met de Waaier-app voor iPhone/, true],
    ['the web app', SAFARI, true, /Dit is Waaier als webapp op je beginscherm/, true],
    ['the app', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Waaier/1.0', false, /De Waaier-app kon Bluetooth niet klaarzetten/, false],
  ]) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, locale: 'nl', hasTouch: true, userAgent: ua });
    await ctx.addInitScript(s => { Object.defineProperty(navigator, 'bluetooth', { value: undefined }); if (s) Object.defineProperty(navigator, 'standalone', { value: true }); }, standalone);
    const phone = await ctx.newPage();
    await phone.goto(URL);
    await phone.getByRole('button', { name: /Trainer verbinden/ }).click();
    await phone.getByText(says).waitFor({ timeout: 4000 });
    const to = phone.getByRole('link', { name: 'Waaier-app via TestFlight' });
    assert.equal(link ? await to.getAttribute('href') : await to.count(), link ? APP : 0, what);
    await ctx.close();
  }
  console.log('ok  an iPhone without Bluetooth: Safari and the home-screen web app point to the app; the app says what is wrong');
} catch (e) {
  console.error('FAILED', e.message);
  process.exitCode = 1;
}
await Promise.race([b.close(), sleep(4000)]);
stop();
process.exit();
