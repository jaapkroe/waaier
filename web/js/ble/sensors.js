// The trainer, the heart rate strap and the cadence sensor, over Web
// Bluetooth, and a pretend trainer to look around without one.
import { CRR, RHO, cda } from '../engine/physics.js';
import { Crank, U, bikeData, cyclingPower, fecData, heartRate, speedCadence, tell } from './parse.js';

const FRESH = 3500; // ms: an older value is no value
const CONNECT_MS = 15000; // Android may leave a connection, or any step after it, without an answer
const STEP_MS = 8000;

// A promise that fails when it takes too long; `what` says which one.
function within(ms, what, promise) {
  let timer;
  return Promise.race([promise, new Promise((_, no) => { timer = setTimeout(() => no(new Error(`${what}: no answer`)), ms); })]).finally(() => clearTimeout(timer));
}
// Older browsers, and perhaps Bluefy on an iPhone, only know writeValue.
const send = (c, b) => (c.writeValueWithResponse ? c.writeValueWithResponse(b) : c.writeValue(b));
const SERVICES = [U.ftms, U.fec, U.power, U.csc, U.hr];
const FILTERS = {
  // A Tacx with FE-C may only announce its name, and a prefix minds capitals.
  trainer: [{ services: [U.ftms] }, { services: [U.fec] }, { services: [U.power] }, { services: [U.csc] }, ...['Tacx', 'TACX', 'tacx', 'Neo', 'NEO'].map(namePrefix => ({ namePrefix }))],
  hr: [{ services: [U.hr] }],
  cadence: [{ services: [U.csc] }, { services: [U.power] }],
};

export const supported = () => !!navigator.bluetooth?.requestDevice;

class Sensors {
  constructor() {
    this.slots = {};  // kind → {name, state: 'connecting' | 'on' | 'lost', control: 'ftms' | 'fec' | null, device}
    this.live = {};   // field → [value, when, from]
    this.want = null; // what the trainer should do: {watts} or {grade, cw}
    this.sent = '';
    this.watchers = new Set();
    this.demo = null;
    this.log = [];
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

  // A strap or cadence sensor of its own goes before what the trainer says.
  put(kind, values) {
    for (const [k, v] of Object.entries(values)) {
      const cur = this.live[k];
      if (cur && cur[2] !== kind && kind === 'trainer' && Date.now() - cur[1] < FRESH) continue;
      this.live[k] = [v, Date.now(), kind];
    }
  }

  get ready() { return this.slots.trainer?.state === 'on' || !!this.demo; }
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
      if (e.name === 'NotFoundError') return false;
      throw e;
    }
    this.forget(kind);
    if (kind === 'trainer') this.stopDemo();
    const slot = (this.slots[kind] = { name: device.name || '?', state: 'connecting', control: null, device });
    this.say(`${kind}: chose "${slot.name}"`);
    device.addEventListener('gattserverdisconnected', () => { this.say(`${kind}: disconnected`); this.#lost(kind, slot); });
    await this.#connect(kind, slot);
    return true;
  }

  forget(kind) {
    const slot = this.slots[kind];
    delete this.slots[kind];
    for (const [k, v] of Object.entries(this.live)) if (v[2] === kind) delete this.live[k];
    slot?.device?.gatt?.disconnect();
    this.changed();
  }

  async #connect(kind, slot) {
    slot.state = 'connecting';
    slot.busy = false;
    slot.control = slot.write = null;
    this.changed();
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
      }[kind].filter(([id]) => service(id));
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
      slot.error = '';
      this.sent = '';
      this.say(`${kind}: connected, control ${slot.control || 'none'}`);
      this.changed();
    } catch (e) {
      this.say(`${kind}: ${e.name} ${e.message}`);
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
    slot.state = 'lost';
    this.changed();
    slot.timer = setTimeout(() => {
      slot.timer = 0;
      if (this.slots[kind] === slot && slot.state === 'lost') this.#connect(kind, slot);
    }, 3000);
  }

  // What the trainer should do, called every second: a fixed power, or the
  // road under the wheels. cf is the share of the wind a wheel leaves.
  async drive(want) {
    this.want = want;
    if (this.demo) this.demo.target = want?.watts ?? null;
    const slot = this.slots.trainer;
    if (!want || !slot?.write || slot.state !== 'on' || slot.busy) return;
    const road = want.watts === undefined && { grade: want.grade, crr: CRR, cw: RHO * cda(want.kg) * want.cf };
    const orders = !road ? [slot.control === 'ftms' ? tell.watts(want.watts) : tell.fecWatts(want.watts)]
      : slot.control === 'ftms' ? [tell.road(road)] : [tell.fecWind(road.cw), tell.fecRoad(road)];
    const key = orders.join('|');
    if (key === this.sent) return;
    slot.busy = true;
    try {
      for (const o of orders) await within(STEP_MS, 'order', slot.write(o));
      this.sent = key;
    } catch (e) {
      this.say(`trainer: order failed: ${e.message}`);
      this.sent = ''; // the next second tries again
    }
    slot.busy = false;
  }

  startDemo(rider) { if (!this.demo) { this.demo = new Demo(this, rider); this.changed(); } }
  stopDemo() { if (this.demo) { this.demo.stop(); this.demo = null; this.live = {}; this.changed(); } }
}

// Legs that follow a target, or the slider on a free road.
class Demo {
  constructor(sensors, { ftp, maxhr }) {
    this.watts = Math.round(ftp * 0.7);
    this.target = null;
    this.power = 0;
    this.hr = 90;
    this.timer = setInterval(() => {
      const goal = this.target ?? this.watts;
      this.power += (goal - this.power) * 0.4;
      this.hr += (maxhr * (0.5 + 0.4 * Math.min(1.2, this.power / ftp)) - this.hr) * 0.02;
      const p = Math.max(0, this.power + (Math.random() - 0.5) * 12);
      sensors.put('trainer', { power: goal ? p : 0, cadence: goal ? 84 + 8 * (this.power / ftp) + Math.random() * 3 : 0, hr: Math.round(this.hr) });
    }, 1000);
  }

  stop() { clearInterval(this.timer); }
}

export const sensors = new Sensors();
