// The apps' bridge (app/bridge.js, docs/apps.md) against a pretend shell:
// what a page asks reaches the shell in its form, what the shell answers
// comes back as a browser would give it, and the app's own Bluetooth code
// (sensors.js) connects and drives a trainer through it. The shell is an
// iPhone's, or with INDOOR_TOURIST_SHELL=android (bridge-android.test.mjs) Android's.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const ANDROID = process.env.INDOOR_TOURIST_SHELL === 'android';
const B = '-0000-1000-8000-00805f9b34fb';
const full = n => n.toString(16).padStart(8, '0') + B;
const b64 = a => Buffer.from(a).toString('base64');
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function until(fn, ms = 3000) {
  for (const t0 = Date.now(); !fn(); await sleep(10)) if (Date.now() - t0 > ms) throw new Error('waited in vain');
}

// A trainer with FTMS behind the shell: indoor bike data four times a
// second once asked, and an answer to each order on the control point.
const st = { connected: false, notifying: new Set(), timer: 0, awake: false, refuse: '', shared: null, cancel: false };
const sent = [];
const wrote = [];
const SERVICES = {
  [full(0x1826)]: { [full(0x2ad2)]: { notify: true }, [full(0x2ad9)]: { write: true, indicate: true } },
  [full(0x180a)]: { [full(0x2a29)]: { read: true } },
};
const emit = e => queueMicrotask(() => (ANDROID ? indoorTouristPort.onmessage({ data: JSON.stringify({ event: e }) }) : globalThis.__indoorTourist(e)));
const need = () => { if (!st.connected) throw new Error('NetworkError: GATT Server is disconnected.'); };
const drop = () => { st.connected = false; st.notifying.clear(); clearInterval(st.timer); };
const ops = {
  available: () => true,
  request: () => { if (st.refuse) throw new Error(st.refuse); return { id: 'T1', name: 'Tacx Neo 2T' }; },
  devices: () => [{ id: 'T1', name: 'Tacx Neo 2T' }, { id: 'H2', name: 'HRM' }],
  forget: m => { st.forgot = m.id; },
  connect: () => { st.connected = true; },
  disconnect: m => { if (m.id === 'T1') drop(); },
  services: () => { need(); return Object.keys(SERVICES); },
  characteristics: m => {
    need();
    return Object.entries(SERVICES[m.service] || {}).map(([uuid, p]) => ({ uuid, properties: { read: false, write: false, writeWithoutResponse: false, notify: false, indicate: false, ...p } }));
  },
  notify: m => {
    need();
    st.notifying.add(m.char);
    if (m.char === full(0x2ad2)) st.timer = setInterval(() => emit({ type: 'value', id: 'T1', service: m.service, char: m.char, value: b64([0x44, 0, 0xb8, 0x0b, 180, 0, 215, 0]) }), 250);
  },
  write: m => {
    need();
    const b = [...Buffer.from(m.value, 'base64')];
    wrote.push({ b, response: m.response });
    if (st.notifying.has(m.char)) emit({ type: 'value', id: 'T1', service: m.service, char: m.char, value: b64([0x80, b[0], 1]) });
  },
  read: () => { need(); return b64([...'Tacx'].map(c => c.charCodeAt(0))); },
  awake: m => { st.awake = m.on; },
  share: m => { st.shared = m; if (st.cancel) throw new Error('AbortError: Share canceled'); },
  save: m => { st.saved = m; },
  settings: () => { st.settings = true; },
  pass: m => ({ proof: null, price: '€ 2,00', trial: true, of: m.product }),
  buy: () => { throw new Error('NetworkError: no store'); },
  hello: () => ({ platform: 'test', news: [{ type: 'heat', level: 1 }, { type: 'insets', t: 24.5, b: 16 }] }),
};
const answer = async m => { sent.push(structuredClone(m)); return (await ops[m.op]?.(m)) ?? null; };

// The page's world as the web view in the app gives it, then the bridge, as
// the page of the bundle (app/bundle.mjs) runs it before its own scripts.
globalThis.window = globalThis;
if (ANDROID) {
  globalThis.indoorTouristPort = { postMessage: text => {
    assert.equal(typeof text, 'string');
    const { n, ...m } = JSON.parse(text);
    answer(m).then(value => ({ n, value }), e => ({ n, error: e.message })).then(data => indoorTouristPort.onmessage({ data: JSON.stringify(data) }));
  } };
} else globalThis.webkit = { messageHandlers: { indoorTourist: { postMessage: answer } } };
const edges = {};
globalThis.document = Object.assign(new EventTarget(), { hidden: false, documentElement: { style: { setProperty: (k, v) => { edges[k] = v; } } } });
globalThis.location = { href: 'https://indoor-tourist.example.org/ABCD' };
globalThis.indoorTouristApp = { server: 'https://indoor-tourist.example.org', version: '1.1' };
Object.defineProperty(globalThis, 'navigator', { value: {}, configurable: true, writable: true });
vm.runInThisContext(readFileSync(new URL('../app/bridge.js', import.meta.url), 'utf8'));
const { sensors, supported } = await import('../web/js/ble/sensors.js');
const last = op => sent.findLast(m => m.op === op);

test('the page sees Web Bluetooth, a wake lock and sharing', () => {
  assert.ok(supported());
  assert.equal(typeof navigator.wakeLock.request, 'function');
  assert.ok(navigator.canShare({ files: [new File(['x'], 'a.fit')] }));
  assert.ok(!navigator.canShare({}));
});

test('a trainer is chosen, connected and driven through the shell', async () => {
  assert.equal(await sensors.pair('trainer'), true);
  const asked = last('request');
  assert.deepEqual(asked.filters[0], { services: [full(0x1826)] }, 'a number becomes the full UUID');
  assert.deepEqual(asked.filters.at(-1), { services: [], namePrefix: 'NEO' });
  assert.ok(asked.optional.includes('6e40fec1-b5a3-f393-e0a9-e50e24dcca9e'));
  assert.equal(asked.all, false);
  const slot = sensors.slots.trainer;
  assert.equal(slot.state, 'on');
  assert.equal(slot.control, 'ftms');
  assert.equal(slot.name, 'Tacx Neo 2T');
  await until(() => sensors.live.power?.[0] === 215);
  assert.equal(sensors.live.cadence[0], 90);
  await sensors.drive({ watts: 200 });
  assert.deepEqual(wrote.map(w => w.b[0]), [0, 7, 5], 'takes control, starts, sets watts');
  assert.deepEqual(wrote[2].b, [5, 200, 0]);
  assert.ok(wrote.every(w => w.response), 'with a response, as the control point has write');
});

test('a trainer that drops off is lost, and found again with fresh characteristics', async () => {
  const before = sensors.slots.trainer;
  drop();
  emit({ type: 'disconnected', id: 'T1' });
  await until(() => before.state === 'lost');
  await until(() => before.state === 'on', 6000);
  const notes = sent.filter(m => m.op === 'notify');
  assert.equal(notes.length, 4, 'both characteristics asked again after the reconnect');
  sensors.live = {};
  await until(() => sensors.live.power?.[0] === 215);
});

test('the devices of before the app was closed are there without a tap; one is the same object as the one chosen', async () => {
  const [d, h] = await navigator.bluetooth.getDevices();
  assert.deepEqual([d.id, d.name, h.id, h.name], ['T1', 'Tacx Neo 2T', 'H2', 'HRM']);
  assert.equal(d, await navigator.bluetooth.requestDevice({ acceptAllDevices: true }));
  await h.forget();
  assert.equal(st.forgot, 'H2');
  // A shell from before it kept them says it does not know the question.
  const { devices } = ops;
  ops.devices = () => { throw new Error('NotSupportedError: devices'); };
  assert.deepEqual((await navigator.bluetooth.getDevices()).map(x => x.id), ['T1']);
  ops.devices = devices;
});

test('one object per characteristic while connected, a new one after', async () => {
  const d = await navigator.bluetooth.requestDevice({ acceptAllDevices: true });
  assert.equal(last('request').all, true);
  assert.equal(d, sensors.slots.trainer.device, 'the same device again');
  const s = await d.gatt.getPrimaryService('fitness_machine');
  const a = await s.getCharacteristic(0x2ad2);
  assert.equal(await s.getCharacteristic(0x2ad2), a);
  let gone = 0;
  d.addEventListener('gattserverdisconnected', () => gone++);
  d.gatt.disconnect();
  d.gatt.disconnect();
  assert.equal(gone, 1, 'said once');
  assert.equal(d.gatt.connected, false);
  await assert.rejects(d.gatt.getPrimaryServices(), { name: 'NetworkError' });
  await d.gatt.connect();
  const b = await (await d.gatt.getPrimaryService(0x1826)).getCharacteristic(0x2ad2);
  assert.notEqual(b, a);
  const info = await (await d.gatt.getPrimaryService(0x180a)).getCharacteristic(0x2a29);
  let heard = null;
  info.addEventListener('characteristicvaluechanged', e => { heard = e.target.value; });
  const v = await info.readValue();
  assert.equal(new TextDecoder().decode(v), 'Tacx');
  assert.equal(heard, v);
  await assert.rejects(s.getCharacteristic(0x2a00), { name: 'NotFoundError' });
  await assert.rejects(navigator.bluetooth.requestDevice({}), TypeError);
  await assert.rejects(navigator.bluetooth.requestDevice({ filters: [{ services: ['nonsense'] }] }), TypeError);
});

test('a connect given up halfway does not count', async () => {
  const d = sensors.slots.trainer.device;
  const p = d.gatt.connect();
  d.gatt.disconnect();
  await assert.rejects(p, { name: 'AbortError' });
  assert.equal(d.gatt.connected, false);
});

test('the shell\'s errors are DOMExceptions with their names', async () => {
  st.refuse = 'NotFoundError: User cancelled the requestDevice() chooser.';
  assert.equal(await sensors.pair('hr'), false, 'a closed list is no error');
  st.refuse = 'NotAllowedError: Bluetooth is off.';
  await assert.rejects(sensors.pair('hr'), e => e instanceof DOMException && e.name === 'NotAllowedError' && e.message === 'Bluetooth is off.');
  st.refuse = '';
  sensors.forget('trainer');
  assert.equal(st.connected, false);
});

test('the screen stays on until released or hidden', async () => {
  const a = await navigator.wakeLock.request('screen');
  const b = await navigator.wakeLock.request();
  assert.equal(st.awake, true);
  await a.release();
  assert.equal(st.awake, true, 'one lock still held');
  let released = false;
  b.addEventListener('release', () => { released = true; });
  document.hidden = true;
  document.dispatchEvent(new Event('visibilitychange'));
  await until(() => released);
  assert.equal(st.awake, false);
  assert.equal(b.released, true);
  await assert.rejects(navigator.wakeLock.request(), { name: 'NotAllowedError' });
  document.hidden = false;
});

test('a ride is shared as a file, and closing the sheet is an AbortError', async () => {
  await navigator.share({ files: [new File([Uint8Array.of(14, 16, 0, 255)], 'indoor-tourist-2026-12-10-0930.fit')] });
  assert.deepEqual(st.shared.files, [{ name: 'indoor-tourist-2026-12-10-0930.fit', type: '', data: b64([14, 16, 0, 255]) }]);
  await navigator.share({ title: 'Indoor Tourist', text: 'Fiets je mee?', url: '/ABCD' });
  assert.deepEqual(st.shared, { op: 'share', files: [], title: 'Indoor Tourist', text: 'Fiets je mee?', url: 'https://indoor-tourist.example.org/ABCD' });
  st.cancel = true;
  await assert.rejects(navigator.share({ text: 'x' }), { name: 'AbortError' });
  await assert.rejects(navigator.share({}), TypeError);
});

test('the phone says how hot it is and what its bars take, and its settings open', async () => {
  const { heat } = await import('../web/js/where.js');
  await until(() => edges['--t']);
  assert.equal(heat(), 1, 'said at once, with the first answer');
  assert.deepEqual(edges, { '--l': '0px', '--r': '0px', '--t': '24.5px', '--b': '16px' });
  emit({ type: 'heat', level: 3 });
  await until(() => heat() === 3);
  await indoorTouristApp.settings();
  assert.equal(st.settings, true);
});

// The page names the pass, and hears what the phone's store says (web/js/screens/pass.js).
test('the host\'s pass is asked of the phone\'s store', async () => {
  assert.deepEqual(await indoorTouristApp.pass('pass', 'a.pass'), { proof: null, price: '€ 2,00', trial: true, of: 'a.pass' });
  await assert.rejects(indoorTouristApp.pass('buy', 'a.pass'), { name: 'NetworkError' });
});

// Android's back button: main.js's popstate closes the sheet or goes back.
test('back closes a sheet or leaves a screen, and leaves the app only at home', () => {
  let gone = 0, open = false, closed = 0;
  globalThis.dispatchEvent = e => { if (e.type === 'popstate') closed++; }; // main.js closes its sheets on it
  globalThis.history = { state: { screen: 'ride' }, back: () => gone++ };
  document.querySelector = s => (s === 'dialog[open]' && open ? {} : null);
  assert.equal(__indoorTourist({ type: 'back' }), true);
  history.state = { screen: 'home' };
  assert.equal(__indoorTourist({ type: 'back' }), false);
  open = true;
  assert.equal(__indoorTourist({ type: 'back' }), true);
  assert.deepEqual([gone, closed], [1, 1], 'a sheet closes without going back: at the start there is nothing before home');
});

test('a file the page saves goes to the shell on Android, and is the web view\'s own on an iPhone', async () => {
  const bytes = new Uint8Array(20000).map((_, i) => i);
  const a = { href: URL.createObjectURL(new Blob([bytes], { type: 'application/zip' })), download: 'waaier.zip' };
  document.closest = s => (s === 'a[download][href^="blob:"]' ? a : null); // an event here has the document as its target
  const click = new Event('click', { cancelable: true });
  document.dispatchEvent(click);
  assert.equal(click.defaultPrevented, ANDROID);
  await sleep(50);
  assert.deepEqual(st.saved, ANDROID ? { op: 'save', files: [{ name: 'waaier.zip', type: 'application/zip', data: b64(bytes) }] } : undefined);
  URL.revokeObjectURL(a.href);
});
