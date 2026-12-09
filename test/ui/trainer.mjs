// Connecting a trainer as a person does it, in the sheet, with a pretend
// Bluetooth in the browser: one that works, one whose FTMS fails but that has
// FE-C, and one that never answers. About half a minute.
import assert from 'node:assert/strict';
import { launch, rider, serve, sleep } from './lib.mjs';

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
  const device = Object.assign(new EventTarget(), { name: 'Tacx Neo 2T' });
  device.gatt = { connected: false, disconnect() { this.connected = false; }, connect: async () => { if (kind === 'deaf') await new Promise(() => {}); device.gatt.connected = true; return { getPrimaryServices: async () => [ftms, fec] }; } };
  Object.defineProperty(navigator, 'bluetooth', { value: { requestDevice: async o => { window.asked = o; return device; } } });
};

const stop = await serve();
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
      else assert.ok(wrote.length && wrote.every(w => w[4] === 49), 'sets watts');
      console.log(`ok  ${kind}: connected in the sheet, ${power} W on the screen, the trainer gets its target`);
      if (kind === 'ftms') {
        // On the way: settings, and the trainer follows the route instead.
        await page.getByRole('button', { name: 'Instellingen' }).click();
        await page.getByRole('radio', { name: 'de route' }).click();
        await page.keyboard.press('Escape');
        const from = await page.evaluate(() => window.wrote.length);
        await page.waitForFunction(n => window.wrote.slice(n).some(w => w[0] === 0x11), from, { timeout: 5000 });
        assert.ok(await page.evaluate(n => window.wrote.slice(n).every(w => w[0] !== 5), from + 1), 'no more watts set');
        console.log('ok  settings on the way: the trainer follows the route instead of the workout');
      }
    }
    assert.deepEqual(r.errors, []);
    await r.ctx.close();
  }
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
} catch (e) {
  console.error('FAILED', e.message);
  process.exitCode = 1;
}
await Promise.race([b.close(), sleep(4000)]);
stop();
process.exit();
