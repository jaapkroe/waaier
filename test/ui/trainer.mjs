// Connecting a trainer as a person does it, in the sheet, with a pretend
// Bluetooth in the browser: one that works, one whose FTMS fails but that has
// FE-C, and one that never answers; a Tacx NEO that feels the road; one that
// drops out during a ride (window.down: out of reach until chosen again);
// one asleep as who leads starts a group's ride, and one connected while
// they coach from the side; and that of last time, back without a tap. And
// buttons on the bars beside it: they shift, and in a workout make it harder.
// About a minute.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { unpack } from '../../web/js/engine/route.js';
import { ROADS, metreAt } from '../roads.mjs';
import { URL, demo, launch, peek, rider, serve, settings, skip, sleep, world } from './lib.mjs';

// ms: a 3D world is there by then, and what a tap in one does, without a GPU and beside other work too.
const BUILT = 240000, SLOW = 120000;
const fake = kind => {
  const long = n => (typeof n === 'number' ? `0000${n.toString(16)}-0000-1000-8000-00805f9b34fb` : n);
  window.wrote = [];
  const char = (id, data, every) => Object.assign(new EventTarget(), {
    properties: { write: true },
    async startNotifications() { if (data) setInterval(() => { if (!window.device.gatt.connected) return; this.value = new DataView(Uint8Array.from(data).buffer); this.dispatchEvent(new Event('characteristicvaluechanged')); }, every); },
    async writeValueWithResponse(b) { window.wrote.push([...b]); },
  });
  const service = (id, chars) => ({ uuid: long(id), getCharacteristic: async c => { if (!chars[c]) throw new DOMException('No Characteristics matching', 'NotFoundError'); return chars[c]; } });
  const ftms = service(0x1826, kind === 'fec' ? {} : { [0x2ad2]: char(0, [0x44, 0, 0xb8, 0x0b, 180, 0, 215, 0], 250), [0x2ad9]: char(0) });
  const fec = service('6e40fec1-b5a3-f393-e0a9-e50e24dcca9e', { '6e40fec2-b5a3-f393-e0a9-e50e24dcca9e': char(0, [0xa4, 9, 0x4e, 5, 25, 7, 88, 0, 0, 0xfa, 0x60, 0x30, 0], 250), '6e40fec3-b5a3-f393-e0a9-e50e24dcca9e': char(0) });
  // Power pedals: Cycling Power only, 230 W.
  const power = service(0x1818, { [0x2a63]: char(0, [0, 0, 230, 0], 250) });
  // A trainer that only sends its power: it controls nothing.
  const device = Object.assign(new EventTarget(), { id: 'T1', name: { meter: 'Assioma', power: 'Elite Qubo Power', ftms: 'KICKR CORE 5A1B' }[kind] || 'Tacx Neo 2T' });
  const obc = service('d273f680-d548-419d-b9d1-fa0472345229', { 'd273f681-d548-419d-b9d1-fa0472345229': char(0), 'd273f683-d548-419d-b9d1-fa0472345229': char(0) });
  const services = kind === 'buttons' ? [obc] : kind === 'meter' || kind === 'power' ? [power] : kind === 'ftms' ? [ftms] : [ftms, fec];
  device.gatt = { connected: false, disconnect() { this.connected = false; },
    connect: async () => {
      if (kind === 'deaf') await new Promise(() => {});
      if (window.down) throw new DOMException('Connection attempt failed.', 'NetworkError');
      device.gatt.connected = true;
      return { getPrimaryServices: async () => services };
    } };
  window.device = device;
  Object.defineProperty(navigator, 'bluetooth', { value: { requestDevice: async o => { window.asked = o; window.down = false; return device; }, getDevices: async () => [device] }, configurable: true });
};

const APP = 'https://testflight.apple.com/join/Tourist1';
// The game log, for who rides a group's ride from its start.
const games = mkdtempSync(join(tmpdir(), 'indoor-tourist-games-'));
const stop = await serve({ IOS_APP_URL: APP }, ['-games', games]);
const logged = () => readdirSync(games).flatMap(f => readFileSync(join(games, f), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)));
// The records of the rides of one room, in the order written.
const rides = code => {
  const all = logged();
  const ids = new Set(all.filter(l => l.t === 'match' && l.room === code).map(l => l.match));
  return all.filter(l => ids.has(l.match));
};
const until = async (what, fn, ms = 10000) => { for (const t0 = Date.now(); Date.now() - t0 < ms; await sleep(100)) if (await fn()) return; throw new Error('never: ' + what); };
const b = await launch();
const answers = (page, what) => Promise.race([page.evaluate(() => true), sleep(5000).then(() => { throw new Error('the page hangs: ' + what); })]);
// The race box lies under the resource meter, also with a notch: a top inset
// of 47 px, which a browser here does not have.
async function underMeter(page) {
  const under = () => page.evaluate(() => {
    const [m, r] = ['.meter', '.race'].map(x => document.querySelector(x).getBoundingClientRect());
    return r.height > 0 && r.top >= m.bottom;
  });
  await page.waitForFunction(() => document.querySelector('.race')?.getBoundingClientRect().height > 0 && document.querySelector('.meter'), null, { timeout: 10000 });
  assert.ok(await under(), 'the race box under the meter');
  await page.evaluate(() => document.documentElement.style.setProperty('--t', '47px'));
  assert.ok(await under(), 'and with a notch');
  await page.evaluate(() => document.documentElement.style.removeProperty('--t'));
}
try {
  for (const kind of ['ftms', 'fec', 'power', 'deaf']) {
    // On the Veluwezoom, of asphalt where it starts.
    const solo = { plan: { mode: 'ride', route: 'veluwezoom', even: true, bots: 0 }, road: null, v: 2 };
    const r = await rider(b, 'Jaap', { ftp: 260 }, { set: { world3d: false, solo } });
    await r.page.evaluate(fake, kind);
    const { page } = r;
    await page.evaluate(async () => { (await import('/js/main.js')).app.sensors(); });
    // What cannot work in a browser here, and what to do instead: in the
    // help, a tap from where a rider with such a device looks.
    if (kind === 'ftms') {
      await page.getByRole('button', { name: 'Hulp bij verbinden' }).click();
      await page.getByRole('dialog', { name: 'Je trainer verbinden' })
        .getByText(/^Schakelen kan met knoppen die OpenBikeControl spreken.*zet Virtuele versnellingen aan.*Een stuurplaat werkt niet/).waitFor({ timeout: 4000 });
      await page.keyboard.press('Escape');
      console.log('ok  the trainer sheet has its help a tap away: which buttons shift, and how to without');
    }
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
      await page.getByText(kind === 'power' ? 'Verbonden. Hij regelt geen weerstand: je schakelt zelf' : 'Verbonden', { exact: true }).waitFor({ timeout: 5000 });
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: /Alleen rijden/ }).click();
      await page.getByRole('radio', { name: 'Training' }).click();
      await page.getByRole('button', { name: 'Start', exact: true }).click();
      const power = { ftms: '215', fec: '250', power: '230' }[kind];
      await page.waitForFunction(p => document.querySelector('.power')?.textContent === p, power, { timeout: 15000 });
      // The trainer is told what to do from the start on.
      await until('the ride', () => peek(page, `app => app.session.wait === 0 && (${kind === 'power'} || window.wrote.length > 2)`));
      const wrote = await page.evaluate(() => window.wrote);
      if (kind === 'ftms') assert.deepEqual(wrote.slice(0, 3).map(w => w[0]), [0, 7, 5], 'takes control, starts, sets watts');
      else if (kind === 'fec') assert.ok(wrote[0][4] === 55 && wrote.length > 1 && wrote.slice(1).every(w => w[4] === 49), 'tells the weight once, then sets watts');
      else {
        // It follows neither the workout nor the route, and is not said to.
        assert.deepEqual(wrote, []);
        await page.waitForFunction(() => /^Je trainer regelt zelf geen weerstand: schakel zelf/.test(document.getElementById('note').textContent), null, { timeout: 8000 });
        assert.equal(await page.getByText(/volgt de (route|training)/).count(), 0);
      }
      console.log(`ok  ${kind}: connected in the sheet, ${power} W on the screen, ${kind === 'power' ? 'and you shift yourself' : 'the trainer gets its target'}`);
      if (kind === 'ftms') {
        // On the way: settings, and the trainer follows the route instead.
        await settings(page, 'Rijden');
        await page.getByRole('radio', { name: 'de route' }).click();
        await page.keyboard.press('Escape');
        const from = await page.evaluate(() => window.wrote.length);
        await page.waitForFunction(n => window.wrote.slice(n).some(w => w[0] === 0x11), from, { timeout: 5000 });
        assert.ok(await page.evaluate(n => window.wrote.slice(n).every(w => w[0] !== 5), from + 1), 'no more watts set');
        // Virtual gears are off unless chosen: no stepper until they are on.
        assert.equal(await page.getByRole('button', { name: 'Versnelling: meer' }).count(), 0, 'no gears by default');
        await settings(page, 'Rijden');
        const gears = page.getByRole('switch', { name: /Virtuele versnellingen/ });
        assert.equal(await gears.getAttribute('aria-checked'), 'false');
        await gears.click();
        await page.keyboard.press('Escape');
        // A virtual gear up: the road weighs 12% more, in its rolling resistance too.
        const crr = () => page.evaluate(() => window.wrote.filter(w => w[0] === 0x11).at(-1)[5]);
        assert.equal(await crr(), 50, '0.005');
        await page.getByRole('button', { name: 'Versnelling: meer' }).click();
        await page.waitForFunction(() => window.wrote.filter(w => w[0] === 0x11).at(-1)[5] === 56, null, { timeout: 5000 });
        console.log('ok  settings on the way: the trainer follows the route instead of the workout, with a virtual gear');
        // ERG on the ride screen: on, the trainer gets watts again; off, the road.
        const erg = page.locator('.erg-btn');
        assert.equal(await erg.getAttribute('aria-pressed'), 'false');
        let n = await page.evaluate(() => window.wrote.length);
        await erg.click();
        await page.waitForFunction(n => window.wrote.slice(n).some(w => w[0] === 5), n, { timeout: 5000 });
        await page.getByRole('button', { name: 'Versnelling: meer' }).waitFor({ state: 'detached', timeout: 3000 });
        n = await page.evaluate(() => window.wrote.length);
        await erg.click();
        await page.waitForFunction(n => window.wrote.slice(n).some(w => w[0] === 0x11), n, { timeout: 5000 });
        assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('waaier.me')).erg), false);
        console.log('ok  ERG on and off on the ride screen: watts for the trainer, then the road again');
        // Paused, the seconds ridden are no part of a step: they count for no interval.
        const tags = from => page.evaluate(async x => (await import('/js/main.js')).app.session.rec.samples.slice(x).map(y => y.length), from);
        await page.getByRole('button', { name: 'Pauze', exact: true }).click();
        const paused = await page.evaluate(async () => (await import('/js/main.js')).app.session.rec.samples.length);
        await sleep(2500);
        const still = await tags(paused);
        assert.ok(still.length >= 2 && still.every(x => x === 9), `no step while paused: ${still}`);
        await page.getByRole('button', { name: 'Verder', exact: true }).click();
        await sleep(1500);
        assert.equal((await tags(paused)).at(-1), 11, 'its step again once it runs');
        console.log('ok  paused, the seconds ridden count for no step of the workout');
      }
    }
    assert.deepEqual(r.errors, []);
    await r.ctx.close();
  }
  // A Tacx NEO, with FTMS and FE-C, on the clinkers of Nijmegen from 90 m:
  // driven over FE-C, it is told their rolling resistance and makes one
  // feel them (page 252, a brick road); the profile says so beside the slope.
  const n = await rider(b, 'Jaap', { ftp: 260 }, { set: { world3d: false } });
  await n.page.evaluate(fake, 'neo');
  await n.page.evaluate(() => localStorage.setItem('waaier.solo', JSON.stringify({ plan: { mode: 'ride', route: 'groesbeek', even: true, together: false, bots: 0 }, road: null, v: 2 })));
  await n.page.evaluate(async () => { (await import('/js/main.js')).app.sensors(); });
  await n.page.getByRole('button', { name: /^Verbinden$/ }).first().click({ noWaitAfter: true, timeout: 4000 });
  await n.page.getByText('Verbonden', { exact: true }).waitFor({ timeout: 5000 });
  await n.page.keyboard.press('Escape');
  await n.page.getByRole('button', { name: /Alleen rijden/ }).click();
  await n.page.getByRole('button', { name: 'Start', exact: true }).click();
  await n.page.waitForFunction(() => window.wrote.some(w => w[4] === 252 && w[9] === 5), null, { timeout: 40000 });
  const told = await n.page.evaluate(() => window.wrote);
  assert.ok(told.every(w => w[0] === 0xa4), 'nothing over FTMS');
  assert.equal(told.filter(w => w[4] === 51).at(-1)[11], 140, 'the rolling resistance of clinkers, 0.007');
  assert.equal(told.find(w => w[4] === 252)[10], 40, 'at 40%');
  await n.page.locator('.c-surface', { hasText: 'klinkers' }).waitFor({ timeout: 3000 });
  // No bar under a ride without a workout; the street with the profile, for who hears it too where there is no room for it.
  assert.equal(await n.page.locator('.plan').isVisible(), false);
  await n.page.locator('.course').click(); // from the whole route to the road around me
  assert.match(await n.page.locator('.course').getAttribute('aria-label'), /^(Voerweg|Ubbergseweg): /);
  // In a browser whose own rule puts what is in a button at its left (Chrome 113) that line still fills the profile's width, so what does not fit is seen.
  assert.ok(await n.page.evaluate(() => {
    const s = new CSSStyleSheet();
    s.replaceSync('@layer browser { button { align-items: flex-start; } }');
    document.adoptedStyleSheets = [s];
    return document.querySelector('.c-top').offsetWidth === document.querySelector('.course canvas').offsetWidth;
  }), 'as wide as the profile');
  assert.deepEqual(n.errors, []);
  await n.ctx.close();
  // The same paving stones on the Kwaremont are setts: kasseien, in Dutch.
  // A lap of it alone, to the line: against the clock.
  const kw = await rider(b, 'Jaap', { ftp: 260 }, { set: { view: '2d', solo: { plan: { mode: 'ride', route: 'ronde', even: true, bots: 0, finish: { laps: 1 } },
    road: null, v: 2 } } });
  await demo(kw.page);
  await kw.page.getByRole('button', { name: /Alleen rijden/ }).click();
  await kw.page.getByRole('button', { name: 'Start', exact: true }).click();
  await kw.page.locator('.course').waitFor();
  const setts = metreAt(unpack(ROADS.find(r => r.id === 'ronde')), [50.77753, 3.5252]);
  await peek(kw.page, `app => { clearInterval(app.session.timer); Object.assign(app.session.ride, { d: ${setts}, v: 0 }); }`);
  await kw.page.locator('.c-surface', { hasText: 'kasseien' }).waitFor({ timeout: 5000 });
  assert.deepEqual(kw.errors, []);
  await kw.ctx.close();
  console.log('ok  a Tacx NEO over FE-C feels the clinkers of Nijmegen, and the profile says them; on the Kwaremont kasseien, a lap against the clock; the ride and the route are named');
  // A trainer that drops out during a workout: the ride says so, offers to
  // connect again, and goes on recording; it is tried again by itself and,
  // back, gets the workout's watts again. In the ride's settings it is let go
  // and connected again; dropped once more and not back by itself, a tap on
  // Opnieuw chooses it again in the browser's list.
  const x = await rider(b, 'Jaap', { ftp: 260 }, { set: { world3d: false } });
  await x.page.evaluate(fake, 'ftms');
  await x.page.evaluate(async () => { (await import('/js/main.js')).app.sensors(); });
  await x.page.getByRole('button', { name: /^Verbinden$/ }).first().click({ noWaitAfter: true, timeout: 4000 });
  await x.page.getByText('Verbonden', { exact: true }).waitFor({ timeout: 5000 });
  await x.page.keyboard.press('Escape');
  await x.page.getByRole('button', { name: /Alleen rijden/ }).click();
  await x.page.getByRole('radio', { name: 'Training' }).click();
  await x.page.getByRole('button', { name: 'Start', exact: true }).click();
  await x.page.waitForFunction(() => document.querySelector('.power')?.textContent === '215', null, { timeout: 15000 });
  await until('the ride', () => peek(x.page, 'app => app.session.wait === 0'));
  // Beside the step, the workout's name.
  assert.equal(await x.page.locator('.plan .mode').textContent(), await x.page.evaluate(async () => (await import('/js/main.js')).app.session.workout.name));
  const samples = () => x.page.evaluate(async () => (await import('/js/main.js')).app.session.rec.samples.length);
  const drop = () => x.page.evaluate(() => { window.down = true; window.device.gatt.connected = false; window.device.dispatchEvent(new Event('gattserverdisconnected')); });
  const wattsAgain = n => x.page.waitForFunction(k => { const w = window.wrote.slice(k).map(o => o[0]); return w.includes(0) && w.indexOf(5) > w.indexOf(0); }, n, { timeout: 8000 });
  const noted = text => x.page.waitForFunction(t => document.getElementById('note').textContent.startsWith(t), text, { timeout: 6000 });
  const again = x.page.getByRole('button', { name: 'Opnieuw verbinden', exact: true });
  // Right at the start, where the ride tells its tips one after another: none of them takes the warning's place.
  await drop();
  await noted('Trainer weg. Trap door');
  await sleep(1000);
  assert.match(await x.page.evaluate(() => document.querySelector('#note.show')?.textContent || 'Trainer weg'), /^Trainer weg/);
  await again.waitFor({ timeout: 3000 });
  const was = await samples();
  await sleep(2500);
  assert.ok(await samples() > was, 'the recording goes on');
  let at = await x.page.evaluate(() => window.wrote.length);
  await x.page.evaluate(() => { window.down = false; });
  await noted('Trainer is er weer');
  await wattsAgain(at);
  await again.waitFor({ state: 'detached', timeout: 3000 });
  console.log('ok  a trainer drops out: said, a button to connect again, the ride records on; back by itself, it takes control and gets its watts again');
  await settings(x.page, 'Rijden');
  const kit = x.page.locator('dialog .kit');
  await kit.getByText('Verbonden', { exact: true }).waitFor({ timeout: 3000 });
  await kit.getByRole('button', { name: 'Loskoppelen' }).first().click();
  at = await x.page.evaluate(() => window.wrote.length);
  await kit.getByRole('button', { name: 'Verbinden', exact: true }).first().click();
  await kit.getByText('Verbonden', { exact: true }).waitFor({ timeout: 5000 });
  await wattsAgain(at);
  await x.page.keyboard.press('Escape');
  await drop();
  await again.click({ timeout: 6000 });
  const sheetOf = x.page.getByRole('dialog', { name: 'Trainer en sensoren' });
  await sheetOf.getByText(/^Geen verbinding/).waitFor({ timeout: 3000 });
  at = await x.page.evaluate(() => window.wrote.length);
  await sheetOf.getByRole('button', { name: 'Trainer: opnieuw' }).click();
  await sheetOf.getByText('Verbonden', { exact: true }).waitFor({ timeout: 5000 });
  await wattsAgain(at);
  await x.page.keyboard.press('Escape');
  await again.waitFor({ state: 'detached', timeout: 3000 });
  assert.equal(await x.page.evaluate(async () => !!(await import('/js/main.js')).app.session), true, 'still riding');
  assert.deepEqual(x.errors, []);
  await x.ctx.close();
  console.log('ok  on the way, in the settings: the trainer let go and connected again; dropped and not back, chosen again with Opnieuw');
  // Who leads a group with a trainer that fell asleep in the lobby, tried
  // again until it is pedalled, rides from the start: on the road, not
  // coaching from the side, and in the game log's match record, not a
  // newcomer later. Awake, it rides, and writes no seat record: the ride's
  // end, written after whatever its waking wrote, is the next record.
  const y = await rider(b, 'Jaap', { ftp: 260 }, { set: { world3d: false } });
  await y.page.evaluate(fake, 'ftms');
  await y.page.evaluate(async () => { (await import('/js/main.js')).app.sensors(); });
  await y.page.getByRole('button', { name: /^Verbinden$/ }).first().click({ noWaitAfter: true, timeout: 4000 });
  await y.page.getByText('Verbonden', { exact: true }).waitFor({ timeout: 5000 });
  await y.page.keyboard.press('Escape');
  await y.page.getByRole('button', { name: /Samen rijden/ }).click();
  const yc = await (await y.page.waitForSelector('.code')).textContent();
  await y.page.evaluate(() => { window.down = true; window.device.gatt.connected = false; window.device.dispatchEvent(new Event('gattserverdisconnected')); });
  await y.page.getByRole('button', { name: /Trainer verbinden/ }).waitFor({ timeout: 3000 });
  const aside = await y.page.getByText(/^Zonder trainer coach je vanaf de kant/).count();
  await y.page.getByRole('button', { name: /Start de rit/ }).click();
  await until('the match record', () => rides(yc).length);
  assert.deepEqual(rides(yc)[0].players.map(p => p.name), ['Jaap'], 'in the match record');
  assert.deepEqual(await peek(y.page, '(app, net) => [app.session.watching, !!app.sideline]'), [false, false], 'on the road');
  assert.equal(aside, 0, 'the lobby did not say otherwise');
  await y.page.evaluate(() => { window.down = false; });
  await y.page.waitForFunction(() => document.querySelector('.power')?.textContent === '215', null, { timeout: 15000 });
  await until('the server heard it is ready', () => peek(y.page, '(app, net) => net.room.riders.find(r => r.id === net.you).ready'));
  await y.page.getByRole('button', { name: 'Stop', exact: true }).click();
  await y.page.getByRole('button', { name: /Stop de rit voor iedereen/ }).click();
  await until('the ride over', () => rides(yc).length > 1);
  assert.deepEqual(rides(yc).map(l => l.t === 'close' ? 'end' : l.t), ['match', 'end'], 'no seat record');
  assert.deepEqual(y.errors, []);
  await y.ctx.close();
  console.log('ok  who leads with a trainer asleep in the lobby rides from the start: on the road and in the match record of the game log, and rides once it wakes');
  // Who leads without a trainer coaches from the side, and is no player of
  // that ride. One connected during it, without Fiets mee, puts them on the
  // road again as it ends: the next ride's match record has them, and
  // neither ride a seat record.
  const z = await rider(b, 'Jaap', { ftp: 260 }, { set: { world3d: false } });
  await z.page.evaluate(fake, 'ftms');
  await z.page.getByRole('button', { name: /Samen rijden/ }).click();
  const zc = await (await z.page.waitForSelector('.code')).textContent();
  await z.page.getByText(/^Zonder trainer coach je vanaf de kant/).waitFor({ timeout: 3000 });
  await z.page.getByRole('button', { name: /Start de rit/ }).click();
  await until('the first match record', () => rides(zc).length);
  assert.deepEqual(rides(zc)[0].players, [], 'beside the road, no player');
  await z.page.evaluate(async () => { (await import('/js/main.js')).app.sensors(); });
  await z.page.getByRole('button', { name: /^Verbinden$/ }).first().click({ noWaitAfter: true, timeout: 4000 });
  await z.page.getByText('Verbonden', { exact: true }).waitFor({ timeout: 5000 });
  await z.page.keyboard.press('Escape');
  assert.equal(await peek(z.page, '(app) => app.session.watching'), true, 'still beside it');
  await z.page.getByRole('button', { name: 'Stop', exact: true }).click();
  await z.page.getByRole('button', { name: /Stop de rit voor iedereen/ }).click();
  await z.page.getByRole('dialog', { name: 'De groep na de rit' }).waitFor({ timeout: 5000 });
  await z.page.keyboard.press('Escape');
  await z.page.getByRole('button', { name: /Start de rit/ }).click();
  await until('the second match record', () => rides(zc).filter(l => l.t === 'match').length === 2);
  assert.deepEqual(rides(zc).filter(l => l.t === 'match')[1].players.map(p => p.name), ['Jaap'], 'on the road in the next ride');
  await z.page.getByRole('button', { name: 'Stop', exact: true }).click();
  await z.page.getByRole('button', { name: /Stop de rit voor iedereen/ }).click();
  await until('the second ride over', () => rides(zc).length === 4);
  assert.deepEqual(rides(zc).map(l => l.t === 'close' ? 'end' : l.t), ['match', 'end', 'match', 'end'], 'no seat record');
  assert.deepEqual(z.errors, []);
  await z.ctx.close();
  console.log('ok  who leads without a trainer coaches from the side, no player; with one connected during that ride, on the road and in the next ride\'s match record');
  // The app opened again, the trainer of last time asleep: the sheet says so, one leads as without a trainer, and as it is pedalled it is there.
  const v = await rider(b, 'Jaap', { ftp: 260 }, { set: { world3d: false, sensors: { trainer: 'T1' } } });
  await v.page.addInitScript(fake, 'ftms');
  await v.page.addInitScript(() => { window.down = true; });
  await v.page.reload();
  await v.page.getByRole('button', { name: /Samen rijden/ }).click();
  await v.page.getByText(/^Zonder trainer coach je vanaf de kant/).waitFor({ timeout: 5000 });
  await v.page.evaluate(async () => { (await import('/js/main.js')).app.sensors(); });
  await v.page.getByText(/^Van de vorige keer/).waitFor({ timeout: 3000 });
  await v.page.evaluate(() => { window.down = false; });
  await v.page.getByRole('dialog', { name: 'Trainer en sensoren' }).getByText('Verbonden', { exact: true }).waitFor({ timeout: 6000 });
  await v.page.getByRole('button', { name: 'Loskoppelen' }).click();
  assert.deepEqual(await v.page.evaluate(() => localStorage.getItem('waaier.sensors')), '{}', 'let go: not looked for again');
  assert.deepEqual(v.errors, []);
  await v.ctx.close();
  console.log('ok  the trainer of last time comes back without a tap once it is pedalled; until then it is no trainer');
  // Buttons beside a trainer: virtual gears without turning them on. In a workout that sets the watts, plus makes it harder.
  const u = await rider(b, 'Jaap', { ftp: 260 }, { set: { world3d: false } });
  const connect = async (kind, name) => {
    await u.page.evaluate(fake, kind);
    await u.page.evaluate(async () => { (await import('/js/main.js')).app.sensors(); });
    await u.page.locator('.field', { has: u.page.getByText(name, { exact: true }) }).getByRole('button', { name: 'Verbinden' }).click({ noWaitAfter: true, timeout: 4000 });
    await u.page.locator('.field', { hasText: name === 'Trainer' ? 'KICKR' : 'Tacx' }).getByText(/^Verbonden/).waitFor({ timeout: 5000 });
    await u.page.keyboard.press('Escape');
  };
  await connect('ftms', 'Trainer');
  await connect('buttons', 'Schakelknoppen');
  assert.deepEqual(await u.page.evaluate(() => window.wrote[0].slice(0, 3)), [4, 1, 'indoor-tourist'.length], 'the device hears who listens');
  const push = (...ids) => u.page.evaluate(async list => {
    const c = await (await window.device.gatt.connect()).getPrimaryServices().then(([x]) => x.getCharacteristic('d273f681-d548-419d-b9d1-fa0472345229'));
    for (const on of [1, 0]) { c.value = new DataView(Uint8Array.from([1, ...list.flatMap(id => [id, on])]).buffer); c.dispatchEvent(new Event('characteristicvaluechanged')); }
  }, ids);
  await u.page.getByRole('button', { name: /Alleen rijden/ }).click();
  await u.page.getByRole('radio', { name: 'Training' }).click();
  await u.page.getByRole('button', { name: 'Start', exact: true }).click();
  await until('the ride', () => peek(u.page, 'app => app.session?.wait === 0'));
  await push(1, 0x30);
  await until('harder', () => peek(u.page, 'app => app.session.clock.level === 1.02 && app.session.gear === 0'));
  await push(0x31);
  await until('easier', () => peek(u.page, 'app => app.session.clock.level === 1'));
  await u.page.getByRole('button', { name: /^ERG/ }).click();
  await push(1, 0x30);
  await push(1, 0x30);
  await push(2);
  await until('a gear up', () => peek(u.page, 'app => app.session.gear === 1 && app.session.clock.level === 1'));
  await u.page.getByRole('group', { name: 'Versnelling' }).getByText(/7$/).waitFor({ timeout: 3000 });
  assert.deepEqual(u.errors, []);
  await u.ctx.close();
  console.log('ok  buttons on the bars shift, with no setting for it; where the trainer sets the watts they make the workout harder and easier');
  // Power pedals on a bike without a smart trainer: enough to ride.
  const m = await rider(b, 'Jaap', { ftp: 260 }, { set: { world3d: false } });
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
  await d.page.getByRole('button', { name: 'Proeftrainer: gebruik' }).click({ noWaitAfter: true, timeout: 4000 });
  await answers(d.page, 'demo trainer');
  assert.equal(await d.page.locator('dialog[open]').count(), 0, 'one tap: on, and back where one was');
  await d.page.getByRole('button', { name: 'Proeftrainer' }).click();
  await d.page.getByRole('button', { name: 'Proeftrainer: zet uit' }).click();
  await d.page.getByRole('button', { name: 'Proeftrainer: gebruik' }).waitFor();
  console.log('ok  the demo trainer goes on with one tap in the sheet, and off again');
  // Alone: one tap, and Start is there.
  const e = await rider(b, 'Jaap', { ftp: 260 });
  await e.page.getByRole('button', { name: /^Alleen rijden/ }).click();
  const solo = e.page.getByRole('dialog', { name: 'Alleen rijden' });
  await solo.getByRole('button', { name: 'Zonder fiets: proeftrainer' }).click({ noWaitAfter: true, timeout: 4000 });
  await solo.getByRole('button', { name: 'Start', exact: true }).waitFor({ timeout: 3000 });
  assert.deepEqual(e.errors, []);
  console.log('ok  ride alone: Start shows once the demo trainer is on, without going back');
  // The code of the 3D world comes as a ride in it is planned (view/choice3d.js), not with the home page. Where it does not
  // come, the ride says so and goes on on the drawn road; until then it is dark under the bar, as while the world is built.
  // Without the service worker, that may have it.
  let asked = 0, given;
  const up = new Promise(ok => { given = ok; });
  const plan = { plan: { mode: 'ride', route: 'bedoin', even: true, together: false, bots: 1 }, road: null, v: 2 };
  const g = await rider(b, 'Jaap', { ftp: 260 }, { set: { solo: plan }, before: async ctx => {
    await ctx.addInitScript(() => { delete Navigator.prototype.serviceWorker; });
    await ctx.route('**/js/view/world3d.js', async r => { asked++; await up; await r.abort(); });
  } });
  await demo(g.page);
  await g.page.getByRole('button', { name: /^Alleen rijden/ }).waitFor();
  assert.equal(asked, 0, 'not with the home page');
  await g.page.getByRole('button', { name: /^Alleen rijden/ }).click();
  const start = g.page.getByRole('button', { name: 'Start', exact: true });
  await start.waitFor();
  assert.ok(asked > 0, 'as the ride is planned');
  await start.click();
  await g.page.waitForFunction(() => document.querySelector('.ride.dark3d .loading'), null, { timeout: 8000 });
  given();
  await g.page.waitForFunction(() => /^De 3D-wereld kon niet geladen worden/.test(document.querySelector('#note')?.textContent), null, { timeout: 8000 });
  await g.page.waitForFunction(() => document.querySelector('.ride') && !document.querySelector('.ride.dark3d, .loading'), null, { timeout: 5000 });
  assert.equal(await g.page.evaluate(() => localStorage.getItem('waaier.view')), null, 'the picture chosen stays 3D');
  await g.ctx.close();
  console.log('ok  the code of the 3D world comes with a ride in it, and where it does not, the drawn road goes on');
  if (!world('huez')) skip('huez', 'the 3D world on the Alpe, its detail and the meter');
  else {
    // The 3D world on the Alpe, on by default: built meanwhile, then drawn; the
    // meter, switched on in the settings on the way, says what it costs; 2D
    // there too, and street view, and back. Photos asked for in street view alone.
    // At the low detail first and with a quarter of the pixels, as there is no GPU here.
    const f = await rider(b, 'Jaap', { ftp: 260, street: 'open' }, { set: { detail3d: 0, scale3d: 0.5 } });
    f.page.setDefaultTimeout(SLOW);
    const photos = () => f.outside.filter(u => /panoramax|mapillary/.test(u)).length;
    // The pictures of what the world is made of that a page asks for (web/textures).
    const textured = page => { const asked = []; page.on('request', r => /\/textures\//.test(r.url()) && asked.push(r.url())); return asked; };
    const fTextures = textured(f.page);
    await f.page.evaluate(() => localStorage.setItem('waaier.solo', JSON.stringify({ plan: { mode: 'ride', route: 'huez', even: true, together: false, bots: 1 }, road: null })));
    await f.page.reload();
    await f.page.getByRole('button', { name: /^Alleen rijden/ }).click();
    await f.page.getByRole('dialog', { name: 'Alleen rijden' }).getByRole('button', { name: 'Zonder fiets: proeftrainer' }).click({ noWaitAfter: true, timeout: SLOW });
    await f.page.getByRole('button', { name: 'Start', exact: true }).click();
    // While it is first built: dark under its bar, not the drawn road (docs/world3d.md, "While it builds").
    await f.page.waitForFunction(() => document.querySelector('.ride.dark3d') && document.querySelector('.loading'), null, { timeout: SLOW });
    const [bg, ink] = await f.page.evaluate(() => {
      const probe = document.body.appendChild(Object.assign(document.createElement('i'), { style: 'color: var(--ink)' }));
      const out = [getComputedStyle(document.querySelector('.ride > .scene')).backgroundColor, getComputedStyle(probe).color];
      probe.remove();
      return out;
    });
    assert.equal(bg, ink, 'dark: the ink');
    const view = () => settings(f.page, 'Beeld');
    await view();
    assert.equal(await f.page.getByRole('radio', { name: '3D' }).getAttribute('aria-checked'), 'true', '3D by default');
    await settings(f.page, 'Scherm');
    await f.page.getByRole('switch', { name: /^Resourcemeter/ }).click();
    await f.page.keyboard.press('Escape');
    await f.page.waitForSelector('canvas.world3d:not([hidden])', { timeout: BUILT });
    await f.page.waitForFunction(() => /^3D · \d+ fps/.test(document.querySelector('.meter')?.textContent), null, { timeout: SLOW });
    assert.equal(await f.page.evaluate(() => document.querySelector('.ride').classList.contains('photos')), false, 'no photos meanwhile');
    assert.equal(photos(), 0, 'none asked for while the 3D world was built or shown');
    assert.ok(fTextures.length > 0, 'its textures asked for');
    // Another detail: the world before is drawn until the new one is ready, never the drawn road nor dark,
    // under one bar of how far the new one is, done only when it is ready.
    await view();
    await f.page.getByRole('radio', { name: 'Normaal' }).click();
    await f.page.keyboard.press('Escape');
    for (let t0 = Date.now(), two = false; ; await sleep(50)) {
      const now = await f.page.evaluate(() => ({ all: document.querySelectorAll('canvas.world3d').length, shown: document.querySelectorAll('canvas.world3d:not([hidden])').length,
        dark: document.querySelector('.ride').classList.contains('dark3d'), bars: document.querySelectorAll('.loading').length,
        done: document.querySelectorAll('.loading.done').length }));
      assert.ok(now.shown === 1 && !now.dark, `one 3D world drawn all along: ${JSON.stringify(now)}`);
      assert.ok(now.bars <= 1 && (now.all < 2 || now.done === 0), `one bar, not done while it builds: ${JSON.stringify(now)}`);
      two ||= now.all === 2;
      if (two && now.all === 1) break;
      assert.ok(Date.now() - t0 < BUILT, 'the new one ready');
    }
    // Back to the detail before, and to this one again while that builds: this one is drawn on, and none built anew.
    for (const name of ['Laag', 'Normaal']) {
      await view();
      await f.page.getByRole('radio', { name }).click();
      await f.page.keyboard.press('Escape');
      if (name === 'Laag') await f.page.waitForFunction(() => document.querySelectorAll('canvas.world3d').length === 2, null, { timeout: SLOW });
    }
    await f.page.waitForFunction(() => document.querySelectorAll('canvas.world3d').length === 1, null, { timeout: SLOW });
    for (let t0 = Date.now(); Date.now() - t0 < 1500; await sleep(50)) {
      const now = await f.page.evaluate(() => ({ all: document.querySelectorAll('canvas.world3d').length, building: document.querySelectorAll('.loading:not(.done)').length }));
      assert.ok(now.all === 1 && now.building === 0, `the one before taken again: ${JSON.stringify(now)}`);
    }
    await view();
    await f.page.getByRole('radio', { name: '2D' }).click();
    await f.page.keyboard.press('Escape');
    await f.page.waitForFunction(() => !document.querySelector('canvas.world3d') && /^2D/.test(document.querySelector('.meter')?.textContent), null, { timeout: SLOW });
    await sleep(1500);
    assert.equal(photos(), 0, 'none in 2D');
    await view();
    await f.page.getByRole('radio', { name: 'Straatbeeld' }).click();
    // The first time, what it sends where: none asked for until it is on.
    await sleep(1500);
    assert.equal(photos(), 0, 'none before it is switched on');
    await f.page.getByRole('dialog', { name: 'Straatbeeld' }).getByRole('button', { name: 'Zet het aan' }).click();
    await f.page.keyboard.press('Escape');
    for (const t0 = Date.now(); !photos() && Date.now() - t0 < 5000;) await sleep(100);
    assert.ok(photos() > 0, 'in street view the photos are asked for');
    await view();
    await f.page.getByRole('radio', { name: '3D' }).click();
    await f.page.keyboard.press('Escape');
    const asked = photos(), t3d = Date.now();
    await f.page.waitForFunction(() => /^3D · \d+ fps/.test(document.querySelector('.meter')?.textContent), null, { timeout: BUILT });
    // The photos asked for in street view failed here; a street left open asks again
    // within 5 s (after 5, 10 and 15 s), so that long is waited for.
    await sleep(Math.max(1500, t3d + 6000 - Date.now()));
    assert.equal(photos(), asked, 'none asked for in 3D again');
    assert.deepEqual(f.errors, []);
    console.log('ok  the 3D world on the Alpe: on by default, dark while first built, drawn with its textures; at another detail the one before until the new is ready, and taken again on going back; the meter on in the settings says 3D; 2D there, street view with its photos, and back without them');
    // Before the ride, in the settings: the world, its detail and the meter.
    // On a phone with a rider along, the meter says all it measures.
    const g = await rider(b, 'Jaap', { ftp: 260 });
    g.page.setDefaultTimeout(SLOW);
    await g.page.evaluate(() => localStorage.setItem('waaier.solo', JSON.stringify({ plan: { mode: 'ride', route: 'huez', even: true, together: false, bots: 1 }, road: null })));
    await g.page.reload();
    await g.page.getByRole('button', { name: /^Jaap/ }).click();
    await g.page.getByRole('radio', { name: 'Beeld', exact: true }).click();
    assert.equal(await g.page.getByRole('radio', { name: '3D' }).getAttribute('aria-checked'), 'true', '3D by default');
    assert.equal(await g.page.getByRole('radio', { name: 'Normaal' }).getAttribute('aria-checked'), 'true', 'normal detail by default');
    await g.page.getByRole('radio', { name: '2D' }).click();
    await g.page.getByRole('radio', { name: 'Hoog' }).waitFor({ state: 'detached', timeout: SLOW });
    await g.page.getByRole('radio', { name: '3D' }).click();
    await g.page.getByRole('radio', { name: 'Hoog' }).click();
    // The textures on by default; off, the 3D world asks for none of its pictures.
    const textures = g.page.getByRole('switch', { name: /^Texturen/ }), pictures = textured(g.page);
    assert.equal(await textures.getAttribute('aria-checked'), 'true', 'textures on by default');
    await textures.click();
    assert.equal(await textures.getAttribute('aria-checked'), 'false');
    await settings(g.page, 'Scherm');
    await g.page.getByRole('switch', { name: /^Resourcemeter/ }).click();
    await g.page.keyboard.press('Escape');
    await demo(g.page);
    await g.page.getByRole('button', { name: /^Alleen rijden/ }).click();
    await g.page.getByRole('button', { name: 'Start', exact: true }).click();
    await g.page.waitForFunction(() => /^3D · \d+ fps/.test(document.querySelector('.meter')?.textContent), null, { timeout: BUILT });
    assert.deepEqual(pictures, [], 'no textures asked for');
    // In one go: $$eval finds the lines before it reads them, and a slow frame may replace them between.
    const lines = await g.page.evaluate(() => [...document.querySelectorAll('.meter span')].filter(e => e.offsetHeight).map(e => e.textContent));
    assert.equal(lines.length, 4, lines.join(' | '));
    assert.match(lines[2], /k △ .* hoog · bouw/);
    // What each figure is: the time from frame to frame, the page's own share.
    assert.match(lines[0], /^3D · \d+ fps · per beeld \d+ ms$/);
    assert.match(lines[1], /^JS \d+,\d ms · max \d+,\d · \d+% van de tijd/);
    assert.match(lines[2], /· ×(0,5|0,75|1)( auto)? ·/, 'a screen of 1 pixel a CSS pixel: 1 at most, unless chosen');
    assert.match(lines[3], /^stukken [1-9](\+[1-9])* van 9$/, 'the Alpe is longer than 10 km: which of its stretches are there');
    // The race box, the rider along ahead or behind, under the meter; on a
    // phone with a notch (the top inset) too.
    await underMeter(g.page);
    // The meter is to read: a tap on it is one on the picture. The sharpness
    // is a choice in the settings, by the screen until one is taken; not
    // coarser by itself than the coarsest, and above 1 finer than this screen.
    assert.equal(await g.page.locator('button.meter').count(), 0);
    await settings(g.page, 'Beeld');
    const sharp = g.page.getByRole('radiogroup', { name: 'Scherpte' });
    assert.deepEqual(await sharp.getByRole('radio').allInnerTexts(), ['Automatisch', '0,5×', '0,75×', '1×', '1,5×', '2×']);
    assert.equal(await sharp.getByRole('radio', { name: 'Automatisch' }).getAttribute('aria-checked'), 'true', 'by the screen at first');
    const wide = () => g.page.evaluate(() => { const c = document.querySelector('canvas.world3d'); return c.width / c.clientWidth; });
    for (const [name, x] of [['2×', 2], ['0,5×', 0.5]]) {
      await sharp.getByRole('radio', { name, exact: true }).click();
      assert.equal(await g.page.evaluate(() => localStorage.getItem('waaier.scale3d')), String(x));
      if (x < 1) await g.page.waitForFunction(() => document.querySelector('.meter span:nth-child(3)')?.textContent.includes('· ×0,5 ·'), null, { timeout: SLOW });
      else for (const t0 = Date.now(); Math.abs(await wide() - x) > 0.01; await sleep(50)) assert.ok(Date.now() - t0 < SLOW, `drawn ${name}: ${await wide()}`);
    }
    // On again in the ride: the world is built anew, with them.
    await g.page.getByRole('switch', { name: /^Texturen/ }).click();
    await g.page.keyboard.press('Escape');
    for (const t0 = Date.now(); !pictures.length; await sleep(200)) assert.ok(Date.now() - t0 < SLOW, 'textures asked for once on');
    assert.deepEqual(g.errors, []);
    console.log('ok  the world, its detail, its textures (off: none asked for; on in the ride: built anew with them) and the meter chosen before the ride; the meter says all it measures, the race box under it; the sharpness chosen in the settings, above the screen too');
  }
  // Alone, without company, to a finish: the race box under the meter too.
  const k = await rider(b, 'Jaap', { ftp: 260 }, { set: { world3d: false, resources: true, solo: { plan: { mode: 'ride', route: 'bedoin', bots: 0, finish: { laps: 1 } }, road: null } } });
  await demo(k.page);
  await k.page.getByRole('button', { name: /^Alleen rijden/ }).click();
  await k.page.getByRole('button', { name: 'Start', exact: true }).click();
  await underMeter(k.page);
  assert.equal(await k.page.evaluate(() => document.querySelector('.ride').classList.contains('alone')), true);
  assert.deepEqual(k.errors, []);
  console.log('ok  alone to a finish with the meter: the race box under it, on a phone with a notch too');
  // The drawn road round the Oosterschelde: water beside the barrier, the land
  // of Neeltje Jans between, water by the Zeelandbrug; on a second lap as well.
  const by = await k.page.evaluate(async () => {
    const [{ World }, { unpack }, { app }] = await Promise.all([import('/js/view/world.js'), import('/js/engine/route.js'), import('/js/main.js')]);
    const route = unpack(await (await fetch('/roads/oosterschelde.json')).json());
    const c = document.body.appendChild(document.createElement('canvas'));
    c.style.cssText = 'position: fixed; left: 0; top: 0; width: 400px; height: 250px';
    const w = new World(c);
    const side = d => {
      // All of it made at once; the busy road lies beside the path on one side.
      Object.assign(w, { cam: null, patience: Infinity }).draw({ route, d, riders: [], dt: 0.03 });
      const blue = (x, y) => { const [r, , b] = c.getContext('2d').getImageData(x, Math.round(c.height * y), 1, 1).data; return b > r + 40; };
      return [5, c.width - 5].some(x => [0.54, 0.58, 0.62].some(y => blue(x, y))) ? 'water' : 'land'; // at one height it may be the handrail
    };
    const out = [4200, 8840, 11800, 31000, route.total + 4200, route.total + 8840].map(side);
    c.remove();
    return out;
  });
  assert.deepEqual(by, ['water', 'land', 'water', 'water', 'water', 'land']);
  await k.ctx.close();
  console.log('ok  the drawn road round the Oosterschelde: water by the barrier, land between, water by the Zeelandbrug, and so on the next lap');
  // An iPhone without Bluetooth: Safari, Chrome there and the web app on
  // the home screen point to the app, with the way there step by step; the
  // app itself, should its Bluetooth be missing, says so. A server without
  // a link to the app says that honestly, and what to do; one with a link
  // to the App Store offers that, without TestFlight; an iPad is called one.
  const SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
  const CHROME = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1';
  const IPAD = 'Mozilla/5.0 (iPad; CPU OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
  const STORE = 'https://apps.apple.com/app/id123';
  for (const [what, ua, standalone, says, link, ios = APP] of [
    ['Safari', SAFARI, false, /Zelf fietsen kan met de Indoor Tourist-app voor iPhone/, true],
    ['Chrome on an iPhone', CHROME, false, /^Op een iPhone of iPad kan geen browser een trainer verbinden, ook Chrome niet/, true],
    ['the web app', SAFARI, true, /Dit is Indoor Tourist als webapp op je beginscherm/, true],
    ['the app', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 IndoorTourist/1.0', false, /De Indoor Tourist-app kon Bluetooth niet klaarzetten/, false],
    ['Safari on a server without the app', SAFARI, false, /Deze server biedt de app niet aan/, false, ''],
    ['Safari on an iPad', IPAD, false, /Zelf fietsen kan met de Indoor Tourist-app voor iPhone en iPad/, true],
    ['Safari with the app in the App Store', SAFARI, false, /Zelf fietsen kan met de Indoor Tourist-app voor iPhone/, true, STORE],
  ]) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, locale: 'nl', hasTouch: true, userAgent: ua });
    await ctx.addInitScript(s => { Object.defineProperty(navigator, 'bluetooth', { value: undefined }); if (s) Object.defineProperty(navigator, 'standalone', { value: true }); }, standalone);
    const phone = await ctx.newPage();
    await phone.goto(URL);
    await phone.waitForFunction(async () => (await import('/js/main.js')).app.config.version !== undefined);
    if (ios !== APP) await phone.evaluate(async x => { (await import('/js/main.js')).app.config.ios = x; }, ios);
    await phone.getByRole('button', { name: /Trainer verbinden/ }).click();
    await phone.getByText(says).waitFor({ timeout: 4000 });
    const flight = ios === APP;
    const to = phone.getByRole('link', { name: flight ? 'Indoor Tourist-app via TestFlight' : 'Indoor Tourist in de App Store' });
    assert.equal(link ? await to.getAttribute('href') : await to.count(), link ? ios : 0, what);
    if (!ios) {
      await phone.getByText(/Of verbind je trainer met Chrome op een laptop of een Android-telefoon. Je iPhone kan dan meedoen/).waitFor();
      assert.equal(await phone.getByRole('button', { name: /Stap voor stap/ }).count(), 0, what);
    }
    if (link) {
      const device = ua === IPAD ? 'iPad' : 'iPhone';
      await phone.getByRole('button', { name: /Stap voor stap/ }).click();
      const steps = phone.getByRole('dialog', { name: `De Indoor Tourist-app op je ${device}` });
      const firsts = (await steps.locator('ol li').allInnerTexts()).map(x => x.split(/[ :.]/)[0]);
      if (flight) {
        assert.deepEqual(firsts, ['Installeer', 'Open', 'Open', 'Tik'], what);
        await steps.getByText(`Open de uitnodiging hieronder, op deze ${device}.`, { exact: false }).waitFor();
        assert.equal(await steps.getByRole('link', { name: 'Open de uitnodiging' }).getAttribute('href'), APP, what);
        assert.match(await steps.getByRole('link', { name: 'TestFlight in de App Store' }).getAttribute('href'), /^https:\/\/apps\.apple\.com\//);
      } else {
        // The store: install it there, and no word of TestFlight.
        assert.deepEqual(firsts, ['Installeer', 'Open', 'Tik'], what);
        await steps.getByText('Installeer Indoor Tourist met de knop hieronder.').waitFor();
        assert.equal(await steps.getByRole('link', { name: 'Indoor Tourist in de App Store' }).getAttribute('href'), STORE, what);
        assert.equal(await steps.getByText(/TestFlight/).count(), 0, what);
      }
    }
    await ctx.close();
  }
  console.log('ok  an iPhone or iPad without Bluetooth: Safari, Chrome there and the home-screen web app point to the app, step by step through TestFlight '
    + 'or from the App Store; a server without the app says so and what to do; the app says what is wrong');
  // A computer without Bluetooth to use: why, what to do about it, and what
  // works meanwhile. Chrome on Linux has it behind a switch, Firefox has none,
  // a laptop may have no Bluetooth LE or the site may not use it; Chrome says
  // no when asked to both, and a refusal says which. The app, when iOS holds
  // Bluetooth back, points to its Settings.
  const LINUX = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
  const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
  const DONGLE = /Windows 10 of nieuwer, met een Bluetooth-dongle .* Een trainer met alleen ANT\+ kan niet/;
  for (const [what, ua, bt, says, also] of [
    ['Chrome on Linux without the switch', LINUX, null, /Chrome op Linux heeft Bluetooth voor websites achter een schakelaar/],
    ['Chrome on Linux that refuses', LINUX, { error: 'Web Bluetooth API globally disabled.' }, /Chrome op Linux heeft Bluetooth voor websites achter een schakelaar/],
    ['Firefox', 'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0', null, /Firefox kan geen trainer verbinden/],
    ['a laptop that says no', WINDOWS, { available: false }, /de browser mag het niet gebruiken, of dit apparaat heeft geen Bluetooth LE/, /Mag de browser het niet\? Sta het toe/],
    ['a laptop whose adapter is not there', WINDOWS, { error: 'Bluetooth adapter not available.' }, /Dit apparaat heeft geen Bluetooth LE, dus/, DONGLE],
    ['a laptop that says no and has no adapter', WINDOWS, { available: false, error: 'Bluetooth adapter not available.' }, /Dit apparaat heeft geen Bluetooth LE, dus/, DONGLE],
    ['a site that may not', WINDOWS, { available: false, error: 'User or their enterprise policy has disabled Web Bluetooth.' }, /Deze browser mag Bluetooth niet gebruiken/],
    ['the app, not allowed', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 IndoorTourist/1.0',
      { available: false }, /Indoor Tourist mag Bluetooth niet gebruiken. Open Instellingen, kies Indoor Tourist en zet Bluetooth aan/],
  ]) {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, locale: 'nl', userAgent: ua, permissions: ['clipboard-read', 'clipboard-write'] });
    await ctx.addInitScript(o => Object.defineProperty(navigator, 'bluetooth', { value: o && { getAvailability: async () => o.available !== false, requestDevice: async () => { throw new DOMException(o.error, 'NotFoundError'); } } }), bt);
    const pc = await ctx.newPage();
    const errors = [];
    pc.on('pageerror', e => errors.push(e.message));
    await pc.goto(URL);
    await pc.getByRole('button', { name: /Trainer verbinden/ }).click();
    if (bt?.available === false) await pc.getByText(/de browser mag het niet gebruiken|Indoor Tourist mag Bluetooth niet/).waitFor({ timeout: 4000 });
    if (bt?.error) await pc.getByRole('button', { name: 'Verbinden', exact: true }).first().click();
    await pc.getByText(says).waitFor({ timeout: 4000 });
    await pc.getByText(/Meedoen met een groep, bellen en coachen kan hier wel/).waitFor();
    if (ua === LINUX) {
      await pc.getByText('chrome://flags/#enable-experimental-web-platform-features', { exact: true }).waitFor();
      await pc.getByRole('button', { name: 'Kopieer het adres' }).click();
      await pc.waitForFunction(() => /Gekopieerd|Kopiëren lukt niet/.test(document.getElementById('note').textContent));
    }
    if (also) await pc.getByText(also).waitFor();
    assert.equal(await pc.locator('dialog .board.alert').count(), 1, `${what}: one box`);
    assert.equal(await pc.getByText(/klaarzetten/).count(), 0, `${what}: not a restart`);
    assert.equal(await pc.getByRole('button', { name: 'Proeftrainer: gebruik' }).count(), 1, `${what}: the demo trainer still`);
    assert.deepEqual(errors, [], what);
    await ctx.close();
  }
  console.log('ok  without Bluetooth to use the sheet says why: the switch in Chrome on Linux, Firefox, no Bluetooth LE (a dongle, not ANT+) '
    + 'or not allowed, and narrows it on a tap; the app points to its Settings');
} catch (e) {
  console.error('FAILED', e.stack || e.message);
  process.exitCode = 1;
}
await Promise.race([b.close(), sleep(4000)]);
stop();
rmSync(games, { recursive: true, force: true });
process.exit();
