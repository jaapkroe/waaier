// The trainer, the heart rate strap, the cadence sensor, a power meter and
// buttons to shift with, over Web Bluetooth, and a pretend trainer to look around without one.
import { BIKE_KG, CRR, RHO, cda } from '../engine/physics.js';
import { store } from '../store.js';
import { Crank, FEEL, U, bikeData, buttons, cyclingPower, fecData, heartRate, speedCadence, tell } from './parse.js';

const FRESH = 3500; // ms: an older value is no value
const CONNECT_MS = 15000; // Android may leave a connection, or any step after it, without an answer
const STEP_MS = 8000;

// A promise that fails when it takes too long; `what` says which one.
function within(ms, what, promise) {
  let timer;
  return Promise.race([promise, new Promise((_, no) => { timer = setTimeout(() => no(new Error(`${what}: no answer`)), ms); })]).finally(() => clearTimeout(timer));
}
// Older browsers only know writeValue.
const send = (c, b) => (c.writeValueWithResponse ? c.writeValueWithResponse(b) : c.writeValue(b));
const SERVICES = [U.ftms, U.fec, U.power, U.csc, U.hr, U.obc];
const FILTERS = {
  // A Tacx with FE-C may only announce its name, and a prefix minds capitals.
  trainer: [{ services: [U.ftms] }, { services: [U.fec] }, { services: [U.power] }, { services: [U.csc] },
    ...['Tacx', 'TACX', 'tacx', 'Neo', 'NEO'].map(namePrefix => ({ namePrefix }))],
  hr: [{ services: [U.hr] }],
  cadence: [{ services: [U.csc] }, { services: [U.power] }],
  meter: [{ services: [U.power] }],
  buttons: [{ services: [U.obc] }],
};

export const supported = () => !!navigator.bluetooth?.requestDevice;

// Why the browser gave no device: '' when the person closed its list, else
// why there is no Bluetooth to use here. Chrome says each as a NotFoundError;
// its message tells which. 'flag': off in Chrome itself (on Linux, until a
// switch in chrome://flags); 'radio': no Bluetooth LE in this device;
// 'denied': the browser may not use it. (A fourth, 'unavailable', is not a
// refusal: see check.)
export function refusal(e) {
  const m = `${e?.name} ${e?.message}`;
  if (/cancel/i.test(m)) return '';
  if (/globally disabled|NotSupportedError/i.test(m)) return 'flag';
  if (/adapter|low energy/i.test(m)) return 'radio';
  if (/denied|disabled|policy|permission/i.test(m)) return 'denied';
  return e?.name === 'NotFoundError' ? '' : 'other';
}

class Sensors {
  constructor() {
    this.slots = {};  // kind → {name, state: 'connecting' | 'on' | 'lost' | 'away', control: 'ftms' | 'fec' | null, device}; away: resume()
    this.live = {};   // field → [value, when, from]
    this.by = {};     // kind → its latest values and when, a trainer's watts beside a meter's
    this.want = null; // what the trainer should do: {watts} or {grade, crr, cw, surface}
    this.sent = '';
    this.watchers = new Set();
    this.presses = new Set(); // told which buttons are pressed (parse.js's buttons)
    this.demo = null;
    this.log = [];
    this.none = ''; // why Bluetooth cannot be used here, as refusal() and check() say
  }

  watch(fn) { this.watchers.add(fn); return () => this.watchers.delete(fn); }
  // Over a copy: a watcher may stop watching, or start again, as it is told.
  changed() { for (const fn of [...this.watchers]) fn(); }

  // What happened with the devices, to copy when something does not work.
  say(text) { this.log.push(`${new Date().toTimeString().slice(0, 8)} ${text}`); if (this.log.length > 80) this.log.shift(); }

  // The latest values; what is too old is undefined.
  now() {
    const out = {};
    for (const [k, [v, at]] of Object.entries(this.live)) if (Date.now() - at < FRESH) out[k] = v;
    return out;
  }

  // A strap, cadence sensor or power meter of its own goes before what the
  // trainer says.
  put(kind, values) {
    this.by[kind] = { ...this.by[kind], ...values, at: Date.now() };
    for (const [k, v] of Object.entries(values)) {
      const cur = this.live[k];
      if (cur && cur[2] !== kind && kind === 'trainer' && Date.now() - cur[1] < FRESH) continue;
      this.live[k] = [v, Date.now(), kind];
    }
  }

  // What one device said, fresh, as a trainer's own watts next to a meter.
  own(kind, k) { const o = this.by[kind]; return o && Date.now() - o.at < FRESH ? o[k] : undefined; }
  // The watts come from a power meter at the crank or pedals: before the chain.
  get atCrank() { return this.own('meter', 'power') !== undefined; }

  // Ready to ride: a trainer, or a power meter on a bike without a smart trainer.
  get ready() { return this.slots.trainer?.state === 'on' || this.slots.meter?.state === 'on' || !!this.demo; }
  // A trainer or power meter chosen here, ready or on its way: still
  // connecting, or tried again after it dropped out, as one asleep is until
  // pedalled.
  get paired() { return this.ready || this.has('trainer') || this.has('meter'); }
  has(kind) { return !!this.slots[kind] && this.slots[kind].state !== 'away'; }
  get controls() { return !!this.demo || !!this.slots.trainer?.control; }

  // Asks the browser for a device; must follow a tap. False when the
  // person closed the list. all: every device in reach, for one that does
  // not announce what it is.
  async pair(kind, { all = false } = {}) {
    let device;
    try {
      device = await navigator.bluetooth.requestDevice({ ...(all ? { acceptAllDevices: true } : { filters: FILTERS[kind] }), optionalServices: SERVICES });
    } catch (e) {
      this.say(`${kind}: choosing: ${e.name} ${e.message}`);
      const why = refusal(e);
      // In the app iOS asks at the first tap, and a no comes as an error:
      // then Bluetooth is no longer available, and the sheet says where to allow it.
      if (why === 'other') { await this.check(); throw e; }
      // No Bluetooth to use: the sheet says why, and what works instead.
      if (why && why !== this.none) { this.none = why; this.changed(); }
      return false;
    }
    this.none = '';
    this.forget(kind);
    if (kind === 'trainer') this.stopDemo();
    store.set('sensors', { ...store.get('sensors'), [kind]: device.id });
    this.say(`${kind}: chose "${device.name || '?'}"`);
    await this.#take(kind, device);
    return true;
  }

  // The devices of last time, where the browser still knows them (in the phone apps; in Chrome behind a switch): each is tried until it
  // answers, as one that dropped out is. Until it has it is 'away' and counts for nothing: who coaches today has no trainer on.
  async resume() {
    const was = Object.entries(store.get('sensors') || {}), known = (was.length && await navigator.bluetooth?.getDevices?.().catch(() => [])) || [];
    for (const [kind, id] of was) {
      const device = known.find(d => d.id === id);
      if (!device || !FILTERS[kind] || this.slots[kind]) continue;
      this.say(`${kind}: "${device.name || '?'}" of last time`);
      // Chrome connects to a device only once it has heard it.
      device.watchAdvertisements?.().catch(() => {});
      this.#take(kind, device, true);
    }
  }

  #take(kind, device, away = false) {
    const slot = (this.slots[kind] = { name: device.name || '?', state: away ? 'away' : 'connecting', away, control: null, device });
    device.addEventListener('gattserverdisconnected', () => { this.say(`${kind}: disconnected`); this.#lost(kind, slot); });
    if (away) this.changed();
    return this.#connect(kind, slot);
  }

  // Whether Bluetooth can be used here; off counts as yes. A no says too
  // little: no Bluetooth LE in this device, or the browser (in the app: iOS)
  // may not use it. That is 'unavailable', until a refusal says which. A yes
  // again takes back what a no says: a dongle went in, say.
  async check() {
    const there = await navigator.bluetooth?.getAvailability?.().catch(() => undefined);
    const none = there === false ? this.none || 'unavailable'
      : there && (this.none === 'unavailable' || this.none === 'radio') ? '' : this.none;
    if (none === this.none) return;
    this.none = none;
    this.say(none ? 'Bluetooth cannot be used here' : 'Bluetooth can be used again');
    this.changed();
  }

  // Let go, also for the next time.
  forget(kind) {
    const slot = this.slots[kind], { [kind]: gone, ...rest } = store.get('sensors') || {};
    if (gone) store.set('sensors', rest);
    delete this.slots[kind];
    for (const [k, v] of Object.entries(this.live)) if (v[2] === kind) delete this.live[k];
    delete this.by[kind];
    slot?.device?.gatt?.disconnect();
    this.changed();
  }

  async #connect(kind, slot) {
    if (!slot.away) slot.state = 'connecting';
    slot.busy = false;
    slot.control = slot.write = null;
    slot.kg = 0;
    slot.feel = 0; // the road a NEO makes one feel: a smooth one, at first
    if (!slot.away) this.changed();
    try {
      const gatt = await within(CONNECT_MS, 'connect', slot.device.gatt.connect());
      const found = new Map((await within(CONNECT_MS, 'services', gatt.getPrimaryServices())).map(s => [s.uuid, s]));
      const service = id => found.get(typeof id === 'number' ? `0000${id.toString(16)}-0000-1000-8000-00805f9b34fb` : id);
      this.say(`${kind}: services ${[...found.keys()].map(u => u.slice(0, 8)).join(' ')}`);
      const listen = async (svc, chr, hear) => {
        const name = typeof chr === 'number' ? chr.toString(16) : chr.slice(0, 8);
        const c = await within(STEP_MS, name, service(svc).getCharacteristic(chr));
        c.addEventListener('characteristicvaluechanged', e => hear(e.target.value));
        await within(STEP_MS, `${name} notify`, c.startNotifications());
        return c;
      };
      let first = true;
      const on = (svc, chr, parse) => listen(svc, chr, v => {
        const values = parse(v);
        if (first) { first = false; this.say(`${kind}: first data ${JSON.stringify(values)}`); }
        this.put(kind, values);
      });
      const crank = new Crank();
      // The ways to talk to it, the best first; one that fails leaves the next.
      const ways = {
        hr: [[U.hr, () => on(U.hr, U.hrData, heartRate)]],
        cadence: [
          [U.csc, () => on(U.csc, U.cscData, v => speedCadence(v, crank))],
          [U.power, () => on(U.power, U.powerData, v => { const { cadence } = cyclingPower(v, crank); return cadence === undefined ? {} : { cadence }; })],
        ],
        trainer: [
          [U.ftms, () => this.#ftms(slot, on, listen)],
          [U.fec, async () => {
            await on(U.fec, U.fecData, fecData);
            const c = await within(STEP_MS, 'fec write', service(U.fec).getCharacteristic(U.fecWrite));
            slot.write = b => (c.properties.write ? send(c, b) : c.writeValueWithoutResponse(b));
            slot.control = 'fec';
          }],
          [U.power, () => on(U.power, U.powerData, v => cyclingPower(v, crank))],
        ],
        meter: [[U.power, () => on(U.power, U.powerData, v => cyclingPower(v, crank))]],
        buttons: [[U.obc, async () => {
          const down = new Set();
          await listen(U.obc, U.obcButtons, v => {
            const now = buttons(v, down);
            if (now.length) for (const fn of [...this.presses]) fn(now);
          });
          // Which of them do something here, for one that shows it; a device need not want to know.
          const us = tell.app('indoor-tourist', globalThis.indoorTouristApp?.version || '1');
          await within(STEP_MS, 'app', service(U.obc).getCharacteristic(U.obcApp).then(c => send(c, us))).catch(() => {});
        }]],
      }[kind].filter(([id]) => service(id));
      // A Tacx NEO makes one feel the road only over FE-C (page 252): that
      // before FTMS.
      if (kind === 'trainer' && feels(slot.name)) ways.sort(([a], [b]) => (b === U.fec) - (a === U.fec));
      if (!ways.length) throw new Error('no service we know');
      for (const [i, [, open]] of ways.entries()) {
        try {
          await open();
          break;
        } catch (e) {
          this.say(`${kind}: way ${i + 1} of ${ways.length}: ${e.message}`);
          if (i === ways.length - 1 || !slot.device.gatt.connected) throw e;
        }
      }
      if (this.slots[kind] !== slot) return;
      slot.state = 'on';
      slot.away = false;
      slot.error = '';
      if (kind === 'trainer') this.stopDemo();
      this.sent = '';
      this.say(`${kind}: connected, control ${slot.control || 'none'}`);
      this.changed();
    } catch (e) {
      if (!slot.away) this.say(`${kind}: ${e.name} ${e.message}`);
      slot.error = e.message;
      slot.device.gatt.disconnect(); // what hangs is let go, or the next try hangs too
      this.#lost(kind, slot);
    }
  }

  async #ftms(slot, on, listen) {
    await on(U.ftms, U.bikeData, bikeData);
    // Answers to our orders: [0x80, order, result]. "Not permitted" (5): another
    // app had control; ask again before the next order.
    const c = await listen(U.ftms, U.control, v => {
      if (v.getUint8(2) !== 1) this.say(`trainer: order ${v.getUint8(1)} answered ${v.getUint8(2)}`);
      if (v.getUint8(2) === 5) { this.sent = ''; slot.ask = true; }
    });
    slot.write = async b => {
      if (slot.ask) { slot.ask = false; await send(c, tell.request()); await send(c, tell.start()); }
      await send(c, b);
    };
    slot.ask = true;
    slot.control = 'ftms';
  }

  // Out of reach or asleep: try again for as long as the app is open.
  #lost(kind, slot) {
    if (this.slots[kind] !== slot || slot.timer) return;
    if (!slot.away) { slot.state = 'lost'; this.changed(); }
    slot.timer = setTimeout(() => {
      slot.timer = 0;
      if (this.slots[kind] === slot && (slot.away || slot.state === 'lost')) this.#connect(kind, slot);
    }, 3000);
  }

  // What the trainer should do, called every second: a fixed power, or the
  // road under the wheels. crr is the road's rolling resistance (asphalt's
  // when not given), surface its kind (route.js); cf is the share of the
  // wind a wheel leaves; gear, a virtual gear for a trainer with one cog,
  // makes all of the road's pull lighter (< 1) or heavier: down a hill too,
  // so there less steep.
  async drive(want) {
    this.want = want;
    if (this.demo) Object.assign(this.demo, { target: want?.watts ?? null, gear: want?.gear || 1 });
    const slot = this.slots.trainer;
    if (!want || !slot?.write || slot.state !== 'on' || slot.busy) return;
    const k = want.gear || 1;
    const road = want.watts === undefined && { grade: want.grade * (want.grade > 0 ? k : 1 / k), crr: (want.crr ?? CRR) * k, cw: RHO * cda(want.kg) * want.cf * k };
    const orders = !road ? [slot.control === 'ftms' ? tell.watts(want.watts) : tell.fecWatts(want.watts)]
      : slot.control === 'ftms' ? [tell.road(road)] : [tell.fecWind(road.cw), tell.fecRoad(road)];
    // A Tacx climbs with the weight it was told: once, and when it changes.
    const kg = slot.control === 'fec' && want.kg && slot.kg !== want.kg ? want.kg : 0;
    // A NEO makes one feel the road it follows; in ERG, or at the end, a smooth one.
    const shake = road && Object.hasOwn(FEEL, want.surface || '') ? FEEL[want.surface] : 0;
    const feel = slot.control === 'fec' && feels(slot.name) ? shake : slot.feel;
    const key = orders.join('|');
    const all = [...(kg ? [tell.fecUser(kg, BIKE_KG)] : []), ...(key !== this.sent || kg ? orders : []), ...(feel !== slot.feel ? [tell.fecFeel(feel)] : [])];
    if (!all.length) return;
    slot.busy = true;
    try {
      for (const o of all) await within(STEP_MS, 'order', slot.write(o));
      this.sent = key;
      if (kg) slot.kg = kg;
      slot.feel = feel;
    } catch (e) {
      this.say(`trainer: order failed: ${e.message}`);
      this.sent = ''; // the next second tries again
    }
    slot.busy = false;
  }

  startDemo(rider) { if (!this.demo) { this.demo = new Demo(this, rider); this.changed(); } }
  stopDemo() { if (this.demo) { this.demo.stop(); this.demo = null; this.live = {}; this.changed(); } }
}

// Which trainers make one feel the road: the Tacx NEO (2, 2T, 3M, Bike), by
// its name.
const feels = name => /\bneo/i.test(name || '');

// Legs that follow a target, or the slider on a free road.
class Demo {
  constructor(sensors, { ftp, maxhr }) {
    this.pushes = Math.round(ftp * 0.7);
    this.target = null;
    this.gear = 1;
    this.hr = 90;
    this.turn = () => {
      const goal = this.target ?? this.watts * this.gear, p = Math.max(0, goal + (Math.random() - 0.5) * 12);
      this.hr += (maxhr * (0.5 + 0.4 * Math.min(1.2, goal / ftp)) - this.hr) * 0.02;
      sensors.put('trainer', { power: goal ? p : 0, cadence: goal ? 84 + 8 * (goal / ftp) + Math.random() * 3 : 0, hr: Math.round(this.hr) });
    };
    this.timer = setInterval(this.turn, 1000);
  }

  // What its legs push: at once, as it is slid.
  get watts() { return this.pushes; }
  set watts(w) { this.pushes = w; this.turn(); }

  stop() { clearInterval(this.timer); }
}

export const sensors = new Sensors();
