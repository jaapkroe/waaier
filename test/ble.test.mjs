import test from 'node:test';
import assert from 'node:assert/strict';
import { BUTTONS, Crank, FEEL, U, bikeData, buttons, cyclingPower, fecData, heartRate, speedCadence, tell } from '../web/js/ble/parse.js';
import { ROLLING } from '../web/js/engine/physics.js';
import { ErgEase } from '../web/js/engine/workout.js';

const view = (...b) => new DataView(Uint8Array.from(b).buffer);

test('FTMS indoor bike data', () => {
  // speed, cadence and power: 30.00 km/h, 90 rpm, 215 W
  assert.deepEqual(bikeData(view(0x44, 0x00, 0xb8, 0x0b, 180, 0, 215, 0)), { speed: 3000 / 360, cadence: 90, power: 215 });
  // every field up to the heart rate, no speed: the offsets add up
  const all = [0xff, 0x03, 1, 1, 180, 0, 1, 1, 1, 1, 1, 1, 1, 44, 1, 1, 1, 1, 1, 1, 1, 1, 141];
  assert.deepEqual(bikeData(view(...all)), { cadence: 90, power: 300, hr: 141 });
});

test('heart rate in one and two bytes', () => {
  assert.equal(heartRate(view(0, 148)).hr, 148);
  assert.equal(heartRate(view(1, 4, 1)).hr, 260);
});

test('cadence from crank turns, over the roll-over', () => {
  const c = new Crank();
  assert.equal(c.next(65535, 65000), undefined);
  assert.equal(c.next(1, (65000 + 1365) & 0xffff), 90);
  assert.deepEqual(cyclingPower(view(0x20, 0, 200, 0, 2, 0, 100, 0), new Crank()), { power: 200 });
  const s = new Crank();
  speedCadence(view(3, 0, 0, 0, 0, 0, 0, 10, 0, 0, 4), s);
  assert.deepEqual(speedCadence(view(3, 0, 0, 0, 0, 0, 0, 12, 0, 0, 10), s), { cadence: 80 });
});

test('Tacx FE-C: data in, orders out', () => {
  assert.deepEqual(fecData(view(0xa4, 9, 0x4e, 5, 25, 7, 88, 0, 0, 0xfa, 0x60, 0x30, 0)), { cadence: 88, power: 250 });
  assert.deepEqual(fecData(view(0xa4, 9, 0x4e, 5, 16, 25, 0, 0, 0x28, 0x23, 255, 0x30, 0)), { speed: 9 });
  const w = tell.fecWatts(250);
  assert.deepEqual([...w.slice(0, 12)], [0xa4, 9, 0x4f, 5, 49, 255, 255, 255, 255, 255, 0xe8, 0x03]);
  assert.equal(w.reduce((a, b) => a ^ b), 0, 'the checksum closes the message');
  const r = tell.fecRoad({ grade: -0.05, crr: 0.005 });
  assert.equal(r[9] + r[10] * 256, 19500);
  assert.equal(r[11], 100);
  assert.deepEqual([...tell.fecWind(0.38).slice(9, 12)], [38, 127, 100]);
  // Page 55: 72.5 kg of rider in 0.01 kg, 9 kg of bike in 0.05 kg (180: a
  // nibble 4, a byte 11), a wheel of 0.70 m, no gear ratio.
  const u = tell.fecUser(72.5, 9);
  assert.deepEqual([...u.slice(0, 12)], [0xa4, 9, 0x4f, 5, 55, 0x52, 0x1c, 255, 0x40, 0x0b, 70, 0]);
  assert.equal(u.reduce((a, b) => a ^ b), 0);
});

test('FTMS orders', () => {
  assert.deepEqual([...tell.watts(300)], [5, 44, 1]);
  assert.deepEqual([...tell.road({ grade: 0.065, crr: 0.005, cw: 0.38 })], [0x11, 0, 0, 0x8a, 0x02, 50, 38]);
  assert.deepEqual([...tell.road({ grade: -0.01, crr: 0.005, cw: 0.24 })], [0x11, 0, 0, 0x9c, 0xff, 50, 24]);
});

test('the surface of the road: its rolling resistance in FTMS and FE-C, and what a Tacx NEO makes you feel', () => {
  // Gravel, 0.0075: 75 in 0.0001 (FTMS), 150 in 5·10⁻⁵ (FE-C page 51).
  assert.deepEqual([...tell.road({ grade: 0.02, crr: ROLLING.gravel, cw: 0.38 })], [0x11, 0, 0, 200, 0, 75, 38]);
  assert.deepEqual([...tell.fecRoad({ grade: 0.02, crr: ROLLING.gravel }).slice(4, 12)], [51, 255, 255, 255, 255, 0xe8, 0x4e, 150]);
  // Dirt in the heaviest virtual gear (1.12⁵): FE-C goes up to 0.0127 (255 is
  // no value), FTMS to 0.0255.
  const heavy = ROLLING.dirt * 1.12 ** 5;
  assert.equal(tell.fecRoad({ grade: 0, crr: heavy })[11], 254);
  assert.equal(tell.road({ grade: 0, crr: heavy, cw: 0.38 })[5], 159);
  assert.equal(tell.road({ grade: 0, crr: 0.04, cw: 0.38 })[5], 255);
  const r = tell.fecRoad({ grade: 0, crr: heavy });
  assert.equal(r.reduce((a, b) => a ^ b), 0, 'the checksum closes the message');
  // Page 252 (0xFC): no isokinetic mode, the pattern, its strength in %.
  assert.deepEqual(FEEL, { paving_stones: 5, gravel: 7, dirt: 6, unpaved: 6 });
  const g = tell.fecFeel(FEEL.gravel);
  assert.deepEqual([...g], [0xa4, 9, 0x4f, 5, 0xfc, 0, 0, 0, 0, 7, 40, 0, 0xa4 ^ 9 ^ 0x4f ^ 5 ^ 0xfc ^ 7 ^ 40]);
  assert.equal(g.reduce((a, b) => a ^ b), 0);
  assert.deepEqual([...tell.fecFeel(FEEL.paving_stones, 25).slice(4, 12)], [0xfc, 0, 0, 0, 0, 5, 25, 0]);
  assert.deepEqual([...tell.fecFeel(0).slice(4, 12)], [0xfc, 0, 0, 0, 0, 0, 0, 0], 'a smooth road');
  assert.equal(tell.fecFeel(6, 150)[10], 100, 'never more than all of it');
});

// OpenBikeControl, by the examples of its specification: a press counts once, as it goes down; a button of ours says all it stands for in one
// message; a gear chosen at once is its number + 1; and what is no message of buttons, or a button we do not know, does nothing.
test('buttons to shift with say what is pressed, once', () => {
  const down = new Set(), say = (...b) => buttons(view(...b), down);
  assert.deepEqual(say(1, 1, 1), [['up']]);
  assert.deepEqual(say(1, 1, 1), [], 'held');
  assert.deepEqual(say(1, 1, 0, 2, 1), [['down']], 'the one let go, the other pressed');
  assert.deepEqual(say(1, 1, 1, 0x30, 1, 0x14, 1), [['up'], ['harder']]);
  assert.deepEqual([say(1, 3, 0), say(1, 3, 1), say(1, 3, 2), say(1, 3, 12)], [[], [], [['gear', 1]], [['gear', 11]]]);
  assert.deepEqual([say(4, 0x30, 1), say(1), say(1, 0x51)], [[], [], []]);
  const app = [...tell.app('indoor-tourist', '1.2')];
  assert.deepEqual([app.slice(0, 3), String.fromCharCode(...app.slice(3, 17)), app[17], String.fromCharCode(...app.slice(18, 21)), app[21], app.slice(22)],
    [[4, 1, 14], 'indoor-tourist', 3, '1.2', Object.keys(BUTTONS).length, Object.keys(BUTTONS).map(Number)]);
});

test('stalled legs get an easier target', () => {
  const e = new ErgEase();
  for (const c of [88, 45, 40]) assert.equal(e.tick(c), 1);
  assert.equal(e.tick(35), 0.5);
  for (let i = 0; i < 5; i++) e.tick(75);
  assert.ok(Math.abs(e.x - 1) < 1e-9);
  assert.equal(e.tick(undefined), 1);
});

// A trainer that speaks FTMS, behind the browser's Bluetooth API.
test('a trainer is paired, read, driven, lost and found again', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const long = n => `0000${n.toString(16)}-0000-1000-8000-00805f9b34fb`;
  const wrote = [];
  const char = uuid => Object.assign(new EventTarget(), {
    uuid, properties: { write: true },
    startNotifications: async () => {},
    writeValueWithResponse: async b => { wrote.push([...b]); },
    say(...b) { this.value = view(...b); this.dispatchEvent(new Event('characteristicvaluechanged')); },
  });
  const data = char(U.bikeData);
  const control = char(U.control);
  const ftms = { uuid: long(U.ftms), getCharacteristic: async id => (id === U.bikeData ? data : control) };
  let connects = 0;
  const device = Object.assign(new EventTarget(), { name: 'Tacx Neo 2T', gatt: { connect: async () => { connects++; return { getPrimaryServices: async () => [ftms] }; }, disconnect() {} } });
  Object.defineProperty(globalThis, 'navigator', { value: { bluetooth: { requestDevice: async () => device } }, configurable: true });
  const { sensors } = await import('../web/js/ble/sensors.js');
  assert.equal(await sensors.pair('trainer'), true);
  assert.equal(sensors.slots.trainer.state, 'on');
  assert.equal(sensors.controls, true);
  data.say(0x44, 0, 0xb8, 0x0b, 180, 0, 215, 0);
  assert.equal(sensors.now().power, 215);
  sensors.put('hr', { hr: 150 });
  sensors.put('trainer', { hr: 99 });
  assert.equal(sensors.now().hr, 150, 'the strap goes before the trainer');
  await sensors.drive({ watts: 200 });
  await sensors.drive({ watts: 200 });
  assert.deepEqual(wrote, [[0], [7], [5, 200, 0]], 'takes control once, and says a thing once');
  control.say(0x80, 5, 5);
  await sensors.drive({ watts: 200 });
  assert.deepEqual(wrote.slice(3), [[0], [7], [5, 200, 0]], 'takes control back');
  device.dispatchEvent(new Event('gattserverdisconnected'));
  assert.equal(sensors.slots.trainer.state, 'lost');
  t.mock.timers.tick(3001);
  await new Promise(r => setImmediate(r));
  assert.equal(connects, 2);
  assert.equal(sensors.slots.trainer.state, 'on');
});

// The next time the app opens it finds the trainer of last time by itself, where the browser still knows it: asleep it is 'away', which
// counts for no trainer, and tried again until it is pedalled. One that was let go is not looked for, nor any without getDevices.
test('the trainer of last time comes back by itself', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const kept = new Map();
  Object.defineProperty(globalThis, 'localStorage', { value: { getItem: k => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: k => kept.delete(k) }, configurable: true });
  const char = () => Object.assign(new EventTarget(), { properties: { write: true }, startNotifications: async () => {}, writeValueWithResponse: async () => {} });
  const chars = { [U.bikeData]: char(), [U.control]: char() }, ftms = { uuid: '00001826-0000-1000-8000-00805f9b34fb', getCharacteristic: async id => chars[id] };
  let asleep = false, tries = 0;
  const device = Object.assign(new EventTarget(), { id: 'T1', name: 'KICKR', gatt: { disconnect() {}, connect: async () => {
    tries++;
    if (asleep) throw new DOMException('out of range', 'NetworkError');
    return { getPrimaryServices: async () => [ftms] };
  } } });
  const bluetooth = { requestDevice: async () => device };
  Object.defineProperty(globalThis, 'navigator', { value: { bluetooth }, configurable: true });
  const settle = async () => { for (let i = 0; i < 5; i++) await new Promise(r => setImmediate(r)); };
  // Each time the app opens is a module of its own.
  const { sensors: first } = await import('../web/js/ble/sensors.js?resume=1');
  await first.pair('trainer');
  assert.deepEqual(JSON.parse(kept.get('waaier.sensors')), { trainer: 'T1' });

  const { sensors: none } = await import('../web/js/ble/sensors.js?resume=2');
  await none.resume();
  assert.deepEqual(none.slots, {}, 'a browser that remembers none');

  bluetooth.getDevices = async () => [device];
  asleep = true;
  const { sensors } = await import('../web/js/ble/sensors.js?resume=3');
  await sensors.resume();
  await settle();
  assert.deepEqual([sensors.slots.trainer.state, sensors.paired, sensors.ready], ['away', false, false]);
  const was = tries;
  t.mock.timers.tick(3001);
  await settle();
  assert.deepEqual([tries, sensors.slots.trainer.state], [was + 1, 'away'], 'tried again');
  asleep = false;
  t.mock.timers.tick(3001);
  await settle();
  assert.deepEqual([sensors.slots.trainer.state, sensors.controls, sensors.paired], ['on', true, true]);
  device.dispatchEvent(new Event('gattserverdisconnected'));
  assert.equal(sensors.slots.trainer.state, 'lost', 'from then on as any other');

  sensors.forget('trainer');
  const { sensors: last } = await import('../web/js/ble/sensors.js?resume=4');
  await last.resume();
  assert.deepEqual([kept.get('waaier.sensors'), last.slots], ['{}', {}], 'let go is let go');
  delete globalThis.localStorage;
});

// A Tacx with only FE-C: it is told the rider's weight once, and again when
// it changes; a virtual gear makes the road lighter. Then a power meter of
// one's own beside it: its watts count, the trainer's are kept apart.
test('FE-C hears the weight; a power meter goes before the trainer', async () => {
  const wrote = [];
  const char = () => Object.assign(new EventTarget(), {
    properties: { write: true },
    startNotifications: async () => {},
    writeValueWithResponse: async b => { wrote.push([...b]); },
    say(...b) { this.value = view(...b); this.dispatchEvent(new Event('characteristicvaluechanged')); },
  });
  const data = char();
  const fec = { uuid: U.fec, getCharacteristic: async id => (id === U.fecData ? data : char()) };
  const device = (name, services) => Object.assign(new EventTarget(), { name, gatt: { connected: true, connect: async () => ({ getPrimaryServices: async () => services }), disconnect() {} } });
  const choose = d => Object.defineProperty(globalThis, 'navigator', { value: { bluetooth: { requestDevice: async () => d } }, configurable: true });
  choose(device('Tacx Flux', [fec]));
  const { sensors } = await import('../web/js/ble/sensors.js');
  await sensors.pair('trainer');
  assert.equal(sensors.slots.trainer.control, 'fec');
  const pages = () => wrote.splice(0).map(w => w[4]);
  await sensors.drive({ grade: 0.05, kg: 72, cf: 1 });
  assert.deepEqual(pages(), [55, 50, 51], 'the weight first');
  await sensors.drive({ grade: 0.05, kg: 72, cf: 1 });
  await sensors.drive({ grade: 0.05, kg: 72, cf: 1 });
  assert.ok(pages().every(p => p !== 55), 'and not again');
  await sensors.drive({ grade: 0.05, kg: 73, cf: 1, gear: 0.5 });
  const sent = wrote.splice(0);
  assert.deepEqual(sent.map(w => w[4]), [55, 50, 51], 'a new weight');
  assert.equal(sent[2][9] + sent[2][10] * 256, (2.5 + 200) * 100, 'half the slope in a light gear');
  await sensors.drive({ grade: -0.04, kg: 73, cf: 1, gear: 0.5 });
  const down = wrote.splice(0)[1];
  assert.equal(down[9] + down[10] * 256, (-8 + 200) * 100, 'down a hill, a light gear makes it steeper');
  await sensors.drive({ watts: 200, kg: 73 });
  assert.deepEqual(pages(), [49]);

  const pdata = char();
  const power = { uuid: '00001818-0000-1000-8000-00805f9b34fb', getCharacteristic: async () => pdata };
  choose(device('Assioma', [power]));
  await sensors.pair('meter');
  assert.equal(sensors.slots.meter.state, 'on');
  data.say(0xa4, 9, 0x4e, 5, 25, 7, 88, 0, 0, 0xfa, 0x60, 0x30, 0); // the trainer: 250 W
  pdata.say(0, 0, 238, 0);
  data.say(0xa4, 9, 0x4e, 5, 25, 7, 88, 0, 0, 0xfa, 0x60, 0x30, 0);
  assert.equal(sensors.now().power, 238, 'the meter counts');
  assert.equal(sensors.own('trainer', 'power'), 250, 'the trainer’s own, beside it');
  assert.ok(sensors.atCrank);
  sensors.forget('meter');
  assert.ok(!sensors.atCrank);
  sensors.forget('trainer');
});

// A Tacx NEO that also has FTMS is driven over FE-C, as only that makes
// it feel the road: gravel while the road is gravel, smooth again in ERG.
// Its rolling resistance is the road's. Another trainer feels nothing.
test('a NEO feels the road under it; others get only its rolling resistance', async () => {
  const wrote = [];
  const char = () => Object.assign(new EventTarget(), {
    properties: { write: true },
    startNotifications: async () => {},
    writeValueWithResponse: async b => { wrote.push([...b]); },
  });
  const long = n => `0000${n.toString(16)}-0000-1000-8000-00805f9b34fb`;
  const fec = { uuid: U.fec, getCharacteristic: async () => char() };
  const ftms = { uuid: long(U.ftms), getCharacteristic: async () => char() };
  const device = (name, services) => Object.assign(new EventTarget(), { name, gatt: { connected: true, connect: async () => ({ getPrimaryServices: async () => services }), disconnect() {} } });
  const choose = d => Object.defineProperty(globalThis, 'navigator', { value: { bluetooth: { requestDevice: async () => d } }, configurable: true });
  const { sensors } = await import('../web/js/ble/sensors.js');
  const sent = () => wrote.splice(0);
  const road = { grade: 0.02, kg: 72, cf: 1 };

  choose(device('Tacx Neo 2T 12345', [ftms, fec]));
  await sensors.pair('trainer');
  assert.equal(sensors.slots.trainer.control, 'fec', 'FE-C before FTMS');
  sent();
  await sensors.drive({ ...road, crr: ROLLING.gravel, surface: 'gravel' });
  let w = sent();
  assert.deepEqual(w.map(x => x[4]), [55, 50, 51, 252]);
  assert.equal(w[2][11], 150, 'the rolling resistance of gravel');
  assert.deepEqual(w[3].slice(9, 11), [7, 40], 'gravel, at 40%');
  await sensors.drive({ ...road, crr: ROLLING.gravel, surface: 'gravel' });
  assert.deepEqual(sent(), [], 'said once');
  await sensors.drive({ ...road, crr: ROLLING.paving_stones, surface: 'paving_stones' });
  w = sent();
  assert.deepEqual(w.map(x => [x[4], x[11]]), [[50, 100], [51, 140], [252, 0]]);
  assert.equal(w[2][9], 5, 'a brick road');
  await sensors.drive({ watts: 200, kg: 72 });
  assert.deepEqual(sent().map(x => [x[4], x[9]]), [[49, 255], [252, 0]], 'ERG: a smooth road');
  await sensors.drive({ ...road, surface: 'metal' });
  assert.deepEqual(sent().map(x => [x[4], x[11]]), [[50, 100], [51, 100]], 'asphalt’s, and nothing to feel on a steel deck');
  await sensors.drive({ ...road, crr: ROLLING.dirt, surface: 'dirt' });
  assert.equal(sent().at(-1)[9], 6);
  await sensors.drive({ grade: 0, kg: 72, cf: 1 });
  assert.deepEqual(sent().map(x => [x[4], x[9]]), [[50, 38], [51, 0x20], [252, 0]], 'the end of the ride: smooth again');
  sensors.forget('trainer');

  choose(device('Tacx Flux 2', [ftms, fec]));
  await sensors.pair('trainer');
  assert.equal(sensors.slots.trainer.control, 'ftms', 'another trainer keeps FTMS');
  sent();
  await sensors.drive({ ...road, crr: ROLLING.gravel, surface: 'gravel' });
  assert.deepEqual(sent().filter(x => x[0] === 0x11).map(x => x[5]), [75], 'only the rolling resistance of gravel');
  sensors.forget('trainer');

  choose(device('Tacx Flux S', [fec]));
  await sensors.pair('trainer');
  sent();
  await sensors.drive({ ...road, crr: ROLLING.gravel, surface: 'gravel' });
  assert.deepEqual(sent().map(x => x[4]), [55, 50, 51], 'no page 252 to a trainer that has no road feel');
  sensors.forget('trainer');
});

// Chrome refuses in one kind of error; its message says why. Closing the
// list says nothing; no Bluetooth to use is said once, and what to do.
test('why the browser chose no device', async () => {
  const { refusal, sensors } = await import('../web/js/ble/sensors.js');
  const no = (msg, name = 'NotFoundError') => Object.assign(new Error(msg), { name });
  assert.equal(refusal(no('User cancelled the requestDevice() chooser.')), '');
  assert.equal(refusal(no('Bluetooth adapter not available.')), 'radio');
  assert.equal(refusal(no('Bluetooth Low Energy not available.')), 'radio');
  assert.equal(refusal(no('Web Bluetooth API globally disabled.')), 'flag');
  assert.equal(refusal(no('Web Bluetooth is not supported on this platform.', 'NotSupportedError')), 'flag');
  assert.equal(refusal(no('User or their enterprise policy has disabled Web Bluetooth.')), 'denied');
  assert.equal(refusal(no('User denied the browser permission to scan for Bluetooth devices.')), 'denied');
  assert.equal(refusal(no('Bluetooth is off.', 'NotAllowedError')), 'other');
  let available = true;
  let why = no('Bluetooth adapter not available.');
  Object.defineProperty(globalThis, 'navigator', { value: { bluetooth: { requestDevice: async () => { throw why; }, getAvailability: async () => available } }, configurable: true });
  let told = 0;
  const off = sensors.watch(() => told++);
  assert.equal(await sensors.pair('trainer'), false, 'no device, no error to show');
  assert.equal(sensors.none, 'radio');
  assert.equal(told, 1);
  why = no('User cancelled the requestDevice() chooser.');
  assert.equal(await sensors.pair('trainer'), false);
  assert.equal(sensors.none, 'radio', 'closing the list changes nothing');
  why = no('Bluetooth is off.', 'NotAllowedError');
  await assert.rejects(sensors.pair('trainer'), /off/, 'the sheet says it in a note');
  assert.equal(sensors.none, '', 'and asks again: Bluetooth is there after all, a dongle in, say');
  // No when asked: no Bluetooth LE, or not allowed (Chrome says no for a
  // blocked site too, the app when iOS holds it back). A refusal says which.
  available = false;
  await sensors.check();
  assert.equal(sensors.none, 'unavailable', 'not a missing radio: it may only be not allowed');
  why = no('User or their enterprise policy has disabled Web Bluetooth.');
  await sensors.pair('trainer');
  assert.equal(sensors.none, 'denied');
  await sensors.check();
  assert.equal(sensors.none, 'denied', 'asking again keeps what the refusal said');
  available = true;
  await sensors.check();
  assert.equal(sensors.none, 'denied', 'there may still mean not allowed: Android may not let it scan');
  why = no('Bluetooth adapter not available.');
  await sensors.pair('trainer');
  assert.equal(sensors.none, 'radio');
  await sensors.check();
  assert.equal(sensors.none, '', 'a radio after all');
  // The app: iOS asks at the first tap; a no comes as an error, and from
  // then on Bluetooth is not available.
  why = no('Indoor Tourist may not use Bluetooth. Allow it in Settings, Indoor Tourist.', 'NotAllowedError');
  navigator.bluetooth.requestDevice = async () => { available = false; throw why; };
  await assert.rejects(sensors.pair('trainer'), /Settings/);
  assert.equal(sensors.none, 'unavailable', 'the sheet says where to allow it, along with the note');
  available = undefined;
  await sensors.check();
  assert.equal(sensors.none, 'unavailable', 'no answer changes nothing');
  off();
  sensors.none = '';
});
