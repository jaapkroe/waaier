// The trainer, the heart rate strap and the cadence sensor, over Web
// Bluetooth, and a pretend trainer to look around without one.
import { CRR, RHO, cda } from '../engine/physics.js';
import { Crank, U, bikeData, cyclingPower, fecData, heartRate, speedCadence, tell } from './parse.js';

const FRESH = 3500; // ms: an older value is no value
const SERVICES = [U.ftms, U.fec, U.power, U.csc, U.hr];
const FILTERS = {
  // A Tacx with FE-C may only announce its name.
  trainer: [{ services: [U.ftms] }, { services: [U.fec] }, { services: [U.power] }, { namePrefix: 'Tacx' }],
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
  }

  watch(fn) { this.watchers.add(fn); return () => this.watchers.delete(fn); }
  changed() { for (const fn of this.watchers) fn(); }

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
  // person closed the list.
  async pair(kind) {
    let device;
    try {
      device = await navigator.bluetooth.requestDevice({ filters: FILTERS[kind], optionalServices: SERVICES });
    } catch (e) {
      if (e.name === 'NotFoundError') return false;
      throw e;
    }
    this.forget(kind);
    if (kind === 'trainer') this.stopDemo();
    const slot = (this.slots[kind] = { name: device.name || '?', state: 'connecting', control: null, device });
    device.addEventListener('gattserverdisconnected', () => this.#lost(kind, slot));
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
    this.changed();
    try {
      const gatt = await slot.device.gatt.connect();
      const found = new Map((await gatt.getPrimaryServices()).map(s => [s.uuid, s]));
      const service = id => found.get(typeof id === 'number' ? `0000${id.toString(16)}-0000-1000-8000-00805f9b34fb` : id);
      const on = async (svc, chr, parse) => {
        const c = await service(svc).getCharacteristic(chr);
        c.addEventListener('characteristicvaluechanged', e => this.put(kind, parse(e.target.value)));
        await c.startNotifications();
      };
      const crank = new Crank();
      slot.control = slot.write = null;
      if (kind === 'hr') {
        await on(U.hr, U.hrData, heartRate);
      } else if (kind === 'cadence') {
        if (service(U.csc)) await on(U.csc, U.cscData, v => speedCadence(v, crank));
        else await on(U.power, U.powerData, v => { const { cadence } = cyclingPower(v, crank); return cadence === undefined ? {} : { cadence }; });
      } else if (service(U.ftms)) {
        await on(U.ftms, U.bikeData, bikeData);
        const c = await service(U.ftms).getCharacteristic(U.control);
        // "Not permitted": another app had it; ask again before the next order.
        c.addEventListener('characteristicvaluechanged', e => { if (e.target.value.getUint8(2) === 5) { this.sent = ''; slot.ask = true; } });
        await c.startNotifications();
        slot.write = async b => {
          if (slot.ask) { slot.ask = false; await c.writeValueWithResponse(tell.request()); await c.writeValueWithResponse(tell.start()); }
          await c.writeValueWithResponse(b);
        };
        slot.ask = true;
        slot.control = 'ftms';
      } else if (service(U.fec)) {
        await on(U.fec, U.fecData, fecData);
        const c = await service(U.fec).getCharacteristic(U.fecWrite);
        slot.write = b => (c.properties.write ? c.writeValueWithResponse(b) : c.writeValueWithoutResponse(b));
        slot.control = 'fec';
      } else {
        await on(U.power, U.powerData, v => cyclingPower(v, crank));
      }
      slot.state = 'on';
      this.sent = '';
      this.changed();
    } catch (e) {
      slot.error = e.message;
      this.#lost(kind, slot);
    }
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
      for (const o of orders) await slot.write(o);
      this.sent = key;
    } catch {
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
