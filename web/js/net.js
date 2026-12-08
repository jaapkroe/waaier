// The room on the server: who is there, the plan, the coach's clock, and
// where everyone rides.
import { store } from './store.js';

const handlers = {};
let ws = null;
let want = null;   // {code, rider}: the room to be in
let tries = 0;
let offset = null; // the server's clock minus ours, ms
let trip = Infinity;

export const net = {
  room: null, you: '', code: '', ice: [], route: null, routeV: 0, online: false,
  on(t, fn) { handlers[t] = fn; },
  now: () => Date.now() + (offset || 0),

  // code '' opens a new room.
  join(code, rider) { this.drop(); want = { code, rider }; tries = 0; connect(); },
  leave() { send({ t: 'leave' }); store.set('room', undefined); this.drop(); },
  drop() { want = null; ws?.close(); ws = null; this.room = null; this.code = ''; this.route = null; this.routeV = 0; this.online = false; spots.clear(); },
  send,
  profile(rider) { if (want) want.rider = rider; send({ t: 'me', rider }); },
};

function send(m) { if (ws?.readyState === 1) ws.send(JSON.stringify(m)); }
const emit = (t, m) => handlers[t]?.(m);

function connect() {
  const s = (ws = new WebSocket(location.origin.replace(/^http/, 'ws') + '/ws'));
  s.onopen = () => {
    const mine = store.get('room');
    const code = net.code || want.code;
    s.send(JSON.stringify({ t: 'join', code, key: mine?.code === code ? mine.key : '', rider: want.rider }));
    trip = Infinity;
    ping(s);
  };
  s.onmessage = e => { if (s === ws) hear(JSON.parse(e.data)); };
  s.onclose = () => {
    if (s !== ws || !want) return;
    if (net.online) { net.online = false; emit('lost'); }
    setTimeout(() => { if (s === ws && want) connect(); }, Math.min(8000, 500 * 2 ** tries++));
  };
}

function ping(s) {
  if (s !== ws || s.readyState !== 1) return;
  send({ t: 'ping', c: performance.now() });
  setTimeout(ping, trip === Infinity ? 1000 : 15000, s);
}

function hear(m) {
  switch (m.t) {
    case 'pong': {
      // The quickest answer says best what time it is there.
      const rtt = performance.now() - m.c;
      if (rtt < trip * 1.2) { trip = Math.min(trip, rtt); offset = m.now + rtt / 2 - Date.now(); }
      return;
    }
    case 'joined':
      tries = 0;
      Object.assign(net, { you: m.you, code: m.code, ice: m.ice, online: true });
      store.set('room', { code: m.code, key: m.key });
      emit('joined');
      return;
    case 'room':
      offset ??= m.now - Date.now();
      net.room = m.room;
      for (const id of spots.keys()) if (!m.room.riders.some(r => r.id === id)) spots.delete(id);
      emit('room');
      return;
    case 'route': net.route = m.route; net.routeV = m.v; emit('route'); return;
    case 'pack': pack(m.r); return;
    case 'error': {
      const was = net.online;
      net.drop();
      emit('error', { code: m.code, was });
      return;
    }
    default: emit(m.t, m);
  }
}

// ---------- where the others are ----------

const spots = new Map(); // rider id → what it last said, when, and where we show it

function pack(list) {
  for (const [id, age, p] of list) {
    if (id === net.you) continue;
    const [d, v, speed, power, cadence, hr, flags] = p;
    const s = spots.get(id) || { id, show: d + (speed * age) / 1000 };
    spots.set(id, Object.assign(s, { d, v, speed, power, cadence, hr, off: !!(flags & 1), pass: !!(flags & 2), at: performance.now() - age - Math.min(150, trip / 2 || 0) }));
  }
}

// The others at this moment. A message is up to half a second old, so they
// ride on at their speed; a correction is spread over a second.
export function others(dt) {
  const now = performance.now();
  const out = [];
  for (const s of spots.values()) {
    const age = (now - s.at) / 1000;
    if (age > 8) continue;
    const real = s.d + s.speed * Math.min(3, age);
    s.show = Math.abs(real - s.show) > 25 ? real : s.show + s.speed * dt + (real - s.show - s.speed * dt) * Math.min(1, dt * 1.5);
    out.push({ ...s, d: s.show });
  }
  return out;
}
export const forgetSpots = () => spots.clear();
