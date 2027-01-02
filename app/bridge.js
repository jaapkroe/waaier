// What the iPhone and the Android app add to the page (docs/apps.md): Web
// Bluetooth, sharing, saving and the screen's wake lock, which a web view in
// an app does not have, over calls to the app's shell. app/bundle.mjs puts
// this before the page's own scripts. A call is {op, ...}; an error comes
// back as "NameError: message" and is made the DOMException a browser would
// throw. What the devices and the phone say comes in through window.__indoorTourist.
(() => {
  'use strict';
  // On an iPhone the answer is the promise of the message handler `indoorTourist`.
  // Android's `indoorTouristPort` takes and gives text: each call has a number, n,
  // which its answer {n, value} or {n, error} has too; {event} is news.
  const ios = window.webkit?.messageHandlers?.indoorTourist, android = window.indoorTouristPort;
  if (!ios && !android) return;
  const asked = new Map();
  let n = 0;
  const post = ios ? m => ios.postMessage(m) : m => new Promise((ok, no) => {
    asked.set(++n, { ok, no });
    android.postMessage(JSON.stringify({ n, ...m }));
  });
  if (!ios) {
    android.onmessage = ({ data }) => {
      const m = JSON.parse(data), p = asked.get(m.n);
      if (m.event) window.__indoorTourist(m.event);
      if (!p) return;
      asked.delete(m.n);
      if (m.error) p.no(new Error(m.error));
      else p.ok(m.value ?? null);
    };
  }

  const call = async (op, args = {}) => {
    try {
      return await post({ op, ...args });
    } catch (e) {
      const m = /^([A-Za-z]*Error): ?([\s\S]*)$/.exec(e?.message ?? String(e));
      if (!m) throw e;
      throw m[1] === 'TypeError' ? new TypeError(m[2]) : new DOMException(m[2], m[1]);
    }
  };

  // ---------- bytes and names ----------

  const b64 = v => {
    const u = v instanceof ArrayBuffer ? new Uint8Array(v) : new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
    const s = [];
    for (let i = 0; i < u.length; i += 8192) s.push(String.fromCharCode(...u.subarray(i, i + 8192)));
    return btoa(s.join(''));
  };
  const view = s => {
    const b = atob(s || '');
    const u = new Uint8Array(b.length);
    for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
    return new DataView(u.buffer);
  };

  // A UUID as Web Bluetooth gives it: 128 bits, small letters. A page may
  // name one by number, by its full form, or by a few of its names.
  const BASE = '-0000-1000-8000-00805f9b34fb';
  const NAMES = {
    heart_rate: 0x180d, cycling_power: 0x1818, cycling_speed_and_cadence: 0x1816, fitness_machine: 0x1826,
    battery_service: 0x180f, device_information: 0x180a, heart_rate_measurement: 0x2a37,
    cycling_power_measurement: 0x2a63, csc_measurement: 0x2a5b, indoor_bike_data: 0x2ad2,
    fitness_machine_control_point: 0x2ad9, battery_level: 0x2a19,
  };
  const uuid = u => {
    if (typeof u === 'string' && Object.hasOwn(NAMES, u)) u = NAMES[u];
    if (typeof u === 'number' && Number.isInteger(u) && u >= 0) return u.toString(16).padStart(8, '0') + BASE;
    const s = String(u).toLowerCase();
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(s)) return s;
    throw new TypeError(`Invalid UUID or name: '${u}'.`);
  };

  // ---------- Web Bluetooth ----------

  const devices = new Map(); // id → BluetoothDevice
  const chars = new Map(); // 'device|service|characteristic' → its object, while connected

  class Characteristic extends EventTarget {
    constructor(service, id, properties) {
      super();
      this.service = service;
      this.uuid = id;
      this.properties = Object.freeze({ ...properties });
      this.value = null;
    }
    get #at() { return { id: this.service.device.id, service: this.service.uuid, char: this.uuid }; }
    async startNotifications() { await call('notify', { ...this.#at, on: true }); return this; }
    async stopNotifications() { await call('notify', { ...this.#at, on: false }); return this; }
    async readValue() {
      this.value = view(await call('read', this.#at));
      this.dispatchEvent(new Event('characteristicvaluechanged'));
      return this.value;
    }
    async writeValueWithResponse(v) { await call('write', { ...this.#at, value: b64(v), response: true }); }
    async writeValueWithoutResponse(v) { await call('write', { ...this.#at, value: b64(v), response: false }); }
    writeValue(v) { return this.properties.write ? this.writeValueWithResponse(v) : this.writeValueWithoutResponse(v); }
  }

  class Service {
    constructor(device, id) {
      this.device = device;
      this.uuid = id;
      this.isPrimary = true;
    }
    async getCharacteristics(u) {
      const want = u === undefined ? null : uuid(u);
      const list = (await call('characteristics', { id: this.device.id, service: this.uuid })).filter(c => !want || c.uuid === want);
      if (!list.length) throw new DOMException(`No Characteristics matching UUID ${want} found in Service with UUID ${this.uuid}.`, 'NotFoundError');
      // While connected, one object for one characteristic, as in a browser.
      return list.map(c => {
        const k = `${this.device.id}|${this.uuid}|${c.uuid}`;
        if (!chars.has(k)) chars.set(k, new Characteristic(this, c.uuid, c.properties));
        return chars.get(k);
      });
    }
    async getCharacteristic(u) { return (await this.getCharacteristics(u))[0]; }
  }

  class Server {
    #tries = 0;
    constructor(device) {
      this.device = device;
      this.connected = false;
    }
    async connect() {
      const n = ++this.#tries;
      await call('connect', { id: this.device.id });
      if (n !== this.#tries) throw new DOMException('Connection attempt was aborted.', 'AbortError');
      this.connected = true;
      return this;
    }
    // Also gives up a connection still under way.
    disconnect() {
      this.#tries++;
      call('disconnect', { id: this.device.id }).catch(() => {});
      lost(this.device);
    }
    async getPrimaryServices(u) {
      if (!this.connected) throw new DOMException('GATT Server is disconnected. Cannot retrieve services.', 'NetworkError');
      const want = u === undefined ? null : uuid(u);
      const list = (await call('services', { id: this.device.id })).filter(s => !want || s === want);
      if (!list.length) throw new DOMException(`No Services matching UUID ${want} found in Device.`, 'NotFoundError');
      return list.map(s => new Service(this.device, s));
    }
    async getPrimaryService(u) { return (await this.getPrimaryServices(u))[0]; }
  }

  class Device extends EventTarget {
    constructor(id, name) {
      super();
      this.id = id;
      this.name = name || undefined;
      this.gatt = new Server(this);
    }
    async forget() {
      this.gatt.disconnect();
      devices.delete(this.id);
      await call('forget', { id: this.id });
    }
  }

  // Gone, by the page's hand or the device's: said once, as a browser does,
  // and its characteristics are new ones after the next connect.
  function lost(device) {
    for (const k of chars.keys()) if (k.startsWith(device.id + '|')) chars.delete(k);
    if (!device.gatt.connected) return;
    device.gatt.connected = false;
    device.dispatchEvent(new Event('gattserverdisconnected'));
  }

  Object.defineProperty(window, '__indoorTourist', {
    value: e => {
      if (e?.type === 'value') {
        const c = chars.get(`${e.id}|${e.service}|${e.char}`);
        if (!c) return;
        c.value = view(e.value);
        c.dispatchEvent(new Event('characteristicvaluechanged'));
      } else if (e?.type === 'disconnected') {
        const d = devices.get(e.id);
        if (d) lost(d);
      } else if (e?.type === 'heat') {
        if (window.indoorTouristApp) window.indoorTouristApp.heat = e.level;
      } else if (e?.type === 'insets') {
        // What of the screen's edges the system's bars and the camera take, in CSS pixels
        // (Android): in the place of env(safe-area-inset-*) in css/app.css.
        for (const k of ['l', 'r', 't', 'b']) document.documentElement.style.setProperty('--' + k, (e[k] || 0) + 'px');
      } else if (e?.type === 'back') {
        // Android's back: a sheet closes, a screen goes back (popstate in main.js);
        // false at home, where the app goes away.
        if (document.querySelector('dialog[open]')) window.dispatchEvent(new Event('popstate')); // there may be nothing to go back to yet
        else if (history.state?.screen === 'home') return false;
        else history.back();
        return true;
      }
    },
  });

  const bluetooth = new EventTarget();
  Object.assign(bluetooth, {
    getAvailability: () => call('available'),
    // Those chosen before, also before the app was closed: the shell keeps them. A shell from before it did knows only this page's.
    getDevices: async () => {
      for (const d of await call('devices').catch(() => [])) if (!devices.has(d.id)) devices.set(d.id, new Device(d.id, d.name));
      return [...devices.values()];
    },
    // The shell shows the devices in reach that fit, and the person picks one.
    async requestDevice(o = {}) {
      if (!!o.acceptAllDevices === !!o.filters) throw new TypeError("Either 'filters' should be present or 'acceptAllDevices' should be true, but not both.");
      const filters = (o.filters || []).map(f => {
        const g = { services: (f.services || []).map(uuid) };
        if (typeof f.name === 'string') g.name = f.name;
        if (typeof f.namePrefix === 'string') g.namePrefix = f.namePrefix;
        return g;
      });
      const d = await call('request', { filters, all: !!o.acceptAllDevices, optional: (o.optionalServices || []).map(uuid) });
      let device = devices.get(d.id);
      if (!device) devices.set(d.id, (device = new Device(d.id, d.name)));
      return device;
    },
  });
  Object.defineProperty(navigator, 'bluetooth', { value: bluetooth, configurable: true, enumerable: true });

  // ---------- the screen stays on ----------

  // Released when the page is hidden, as in a browser; the page asks again.
  const locks = new Set();
  const wakeLock = {
    async request(type = 'screen') {
      if (type !== 'screen') throw new TypeError(`'${type}' is not a valid wake lock type.`);
      if (document.hidden) throw new DOMException('The document is hidden.', 'NotAllowedError');
      const s = new EventTarget();
      Object.assign(s, {
        type: 'screen',
        released: false,
        async release() {
          if (s.released) return;
          s.released = true;
          locks.delete(s);
          if (!locks.size) await call('awake', { on: false });
          s.dispatchEvent(new Event('release'));
        },
      });
      locks.add(s);
      await call('awake', { on: true });
      return s;
    },
  };
  document.addEventListener('visibilitychange', () => { if (document.hidden) for (const s of [...locks]) s.release(); });
  Object.defineProperty(navigator, 'wakeLock', { value: wakeLock, configurable: true, enumerable: true });

  // ---------- sharing ----------

  // The phone's share sheet, with the files written out as files: a ride
  // goes to Files, AirDrop or another app. Closed without a choice is an
  // AbortError on an iPhone, as in Safari; Android does not say.
  const written = async (name, f) => ({ name: String(name || 'file'), type: f.type || '', data: b64(await f.arrayBuffer()) });
  const canShare = (d = {}) => !!(d.files?.length || d.url || d.text || d.title);
  const share = async (d = {}) => {
    if (!canShare(d)) throw new TypeError('No known share data fields supplied.');
    const files = await Promise.all([...(d.files || [])].map(f => written(f.name, f)));
    const m = { files };
    for (const k of ['title', 'text', 'url']) if (d[k]) m[k] = String(d[k]);
    if (m.url) m.url = new URL(m.url, location.href).href;
    await call('share', m);
  };
  Object.defineProperty(navigator, 'canShare', { value: canShare, configurable: true, writable: true });
  Object.defineProperty(navigator, 'share', { value: share, configurable: true, writable: true });

  // A file the page made and saves (a[download]): iOS downloads it, Android's
  // web view does nothing with it, so there the shell puts it in Downloads.
  if (!ios) {
    document.addEventListener('click', e => {
      const a = e.target?.closest?.('a[download][href^="blob:"]');
      if (!a) return;
      e.preventDefault();
      fetch(a.href).then(r => r.blob()).then(f => written(a.download, f)).then(f => call('save', { files: [f] })).catch(() => {});
    }, true);
  }

  // ---------- the phone ----------

  // The app's page in the phone's settings, where Bluetooth is allowed.
  // And the host's pass at the phone's store (web/js/screens/pass.js): `pass` says what there is,
  // {proof, price, trial}; `buy` opens the store's own window, {proof, pending}; `restore` asks the store once more, as `pass`.
  if (window.indoorTouristApp) Object.assign(window.indoorTouristApp, { settings: () => call('settings'), pass: (op, product) => call(op, { product }) });
  // The shell knows the page is there, and says how the phone is.
  call('hello').then(h => { for (const e of h?.news || []) window.__indoorTourist(e); }, () => {});
})();
