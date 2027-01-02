// The room on the server: who is there, the plan, the coach's clock, and
// where everyone rides.
import { linkOf } from './engine/club.js';
import { Heard } from './engine/heard.js';
import { unpack } from './engine/route.js';
import { store } from './store.js';
import { socket } from './where.js';

const handlers = {};
let ws = null;
let want = null;   // {code, rider, as, fresh}: the room to be in, and the place asked for there, or none
let tries = 0;
let offset = null; // the server's clock minus ours, ms
let trip = Infinity;
// The host's key of a club of CLUBS: kept on this device for that club
// (owns) once the server says it is right, sent no more once it says it is
// wrong (own). One from the club's link is tried first, and makes its
// holder the host again (take); a wrong one leaves the kept key as it was.
let tried = null; // {code, key}: from the link
let sent = null;  // {code, key, take}: what the last join sent

// Who I am: a random key of this browser, the same in every tab, never
// shown to the others. The host's and the coach's roles are the person's.
const hex = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => b.toString(16).padStart(2, '0')).join('');
const person = store.get('person') || hex(16);
store.set('person', person);

// My place in the room, {code, key, watch}: the tab's own, so two tabs are
// two riders, and a reload keeps its place. It was the browser's before.
const seat = {
  get() { try { return JSON.parse(sessionStorage.getItem('waaier.seat')) ?? undefined; } catch { return undefined; } },
  set(v) { try { if (v) sessionStorage.setItem('waaier.seat', JSON.stringify(v)); else sessionStorage.removeItem('waaier.seat'); } catch { /* not kept */ } },
};
if (store.get('room')) { if (!seat.get()) seat.set(store.get('room')); store.set('room', undefined); }

// The group I am in, {code, at: when last}: for the home screen, once its tab
// or app is closed without leaving the group. A place waits for BACK
// (forgetRide in room.go).
const BACK = 30 * 60e3;
const group = () => net.room?.club || net.code;
const still = () => { if (net.online && !net.mate) store.set('last', { code: group(), at: Date.now() }); };

// As a second screen, {code, key}: the key this phone came in with, its own
// to come back with (the link's works once), in the tab, not the address.
const paired = {
  get() { try { return JSON.parse(sessionStorage.getItem('waaier.mate')) ?? undefined; } catch { return undefined; } },
  set(v) { try { if (v) sessionStorage.setItem('waaier.mate', JSON.stringify(v)); else sessionStorage.removeItem('waaier.mate'); } catch { /* not kept */ } },
};

export const net = {
  room: null, you: '', code: '', ice: [], route: null, routeV: 0, online: false,
  from: 0, // where on the road a place taken over on another screen was
  watch: false, // I watch or coach: no place on the road, a place in the call
  mate: '', // the key I am a rider's second screen with, a phone beside the laptop: you is theirs
  on(t, fn) { handlers[t] = fn; },
  now: () => Date.now() + (offset || 0),
  // The road a plan rides: none on the open road, nor for who explore, while
  // the route chosen before it stays in the room.
  road(plan = this.room?.plan) { return plan?.route === 'open' || plan?.mode === 'explore' ? null : unpack(this.route); },

  // The road for the room (packed), but not what stands round one of ours:
  // that is most of it, and each app has it itself (ride.js).
  give({ around, ...road }) { send({ t: 'route', route: road }); },

  // code '' opens a new room. as: the place of a rider who is away, to ride
  // on in from this screen, once the host or coach says yes. watch: to watch
  // or coach, as this tab did there before a reload.
  join(code, rider, as = '', watch = !!code && seat.get()?.code === code && !!seat.get()?.watch) {
    this.drop(); this.watch = watch; want = { code, rider: { ...rider, watch }, as }; tries = 0; connect();
  },
  // To watch or ride, from now on; the server says whether there was room.
  look(watch) { this.watch = watch; const s = seat.get(); if (s) seat.set({ ...s, watch }); },
  // Riders who are away have my name (away): one of them (as), or someone new ('').
  ask(as) { if (!want) return; Object.assign(want, { as, fresh: !as }); if (ws?.readyState === 1) hello(ws); },
  leave() { send({ t: 'leave' }); seat.set(undefined); this.drop(); },
  // As the second screen of the rider whose key this is: no place of my own.
  pair(code, key) { this.drop(); this.mate = key; want = { code, mate: key }; tries = 0; connect(); },
  // The key this tab came in with as a second screen there, after a reload.
  paired(code) { const p = paired.get(); return p?.code === code ? p.key : ''; },
  // The host's key of a club of CLUBS, from its link: for the next join there.
  own(code, key) { tried = { code, key }; },
  drop() {
    if (want) this.forget();
    want = null;
    ws?.close();
    ws = null;
    Object.assign(this, { room: null, code: '', route: null, routeV: 0, online: false, from: 0, watch: false, mate: '' });
    paired.set(undefined);
    heard.clear();
  },
  send,
  profile(rider) { if (want) want.rider = rider; send({ t: 'me', rider }); },
  // The group I was in when its page closed, '' for none: not one another tab
  // is in now, which says so when asked. forget: not any more.
  async left() {
    const x = store.get('last');
    if (!x || this.code || Date.now() - x.at > BACK) return '';
    tabs?.postMessage({ group: x.code });
    return (await new Promise(ok => { there = ok; setTimeout(ok, 500, false); })) ? '' : x.code;
  },
  forget() { store.set('last', undefined); },
  // The room's address: /ABCD, or a club's /c/<name>.
  path() { return linkOf(this.room?.club || this.code); },
};

// A duplicated tab has a copy of the other's place: the one that had it
// keeps it, this one comes in as a rider of its own.
const tabs = globalThis.BroadcastChannel ? new BroadcastChannel('waaier.seat') : null;
let there = null; // another tab is in the group asked for (left)
if (tabs) {
  tabs.onmessage = ({ data }) => {
    if (data.there) there?.(true);
    if (data.group && data.group === group() && net.online && !net.mate) tabs.postMessage({ there: true });
    const k = seat.get()?.key;
    if (k && data.ask === k) tabs.postMessage({ mine: k });
    else if (k && data.mine === k && !net.online) seat.set(undefined);
  };
  if (seat.get()) tabs.postMessage({ ask: seat.get().key });
}

function send(m) {
  if (ws?.readyState !== 1) return;
  ws.send(JSON.stringify(m));
  if (m.t === 'pos') sentAt = [...sentAt.slice(-15), [m.p[0], performance.now()]];
}
const emit = (t, m) => handlers[t]?.(m);

// One that is not open within OPENS ms is given up for another: the first of
// an app just started may hang, and its phone waits a minute or more to say so.
const OPENS = 10000;
function connect() {
  const s = (ws = new WebSocket(socket()));
  setTimeout(() => { if (s === ws && want && s.readyState === 0) { connect(); s.close(); } }, OPENS);
  s.onopen = () => {
    hello(s);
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

// Into the room: with my place's key when I have one there.
function hello(s) {
  if (want.mate) { sent = null; s.send(JSON.stringify({ t: 'join', code: net.code || want.code, mate: want.mate })); return; }
  const mine = seat.get();
  const code = net.code || want.code;
  const key = mine?.code === code ? mine.key : '';
  const take = tried?.code === code;
  const own = take ? tried.key : store.get('owns')?.[code];
  sent = own ? { code, key: own, take } : null;
  s.send(JSON.stringify({ t: 'join', code, key, person, rider: want.rider, ...(own ? { own } : {}), ...(take ? { take } : {}),
    ...(want.as ? { as: want.as } : {}), ...(want.fresh ? { new: true } : {}) }));
}

function ping(s) {
  if (s !== ws || s.readyState !== 1) return;
  send({ t: 'ping', c: performance.now() });
  still();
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
    case 'own': { // was the host's key right?
      if (!sent) return;
      const owns = { ...store.get('owns') };
      if (m.ok) owns[sent.code] = sent.key;
      else if (!sent.take && owns[sent.code] === sent.key) delete owns[sent.code]; // not one another tab kept since
      store.set('owns', owns);
      if (sent.take && !m.ok) tried = null;
      return;
    }
    case 'joined':
      tries = 0;
      if (sent?.take) tried = null; // the link's key did its work
      if (m.mate) {
        if (m.key) { want.mate = m.key; paired.set({ code: m.code, key: m.key }); }
        Object.assign(net, { you: m.you, code: m.code, online: true, mate: want.mate });
        emit('joined', m);
        return;
      }
      // Whether the place watches, as the server found it: a new tab back in
      // its person's place, which watched, watches again.
      Object.assign(net, { you: m.you, code: m.code, ice: m.ice, online: true, watch: !!m.watch });
      seat.set({ code: m.code, key: m.key, ...(net.watch ? { watch: true } : {}) });
      emit('joined', m);
      return;
    case 'seat': // yes: the place asked for is mine, from where it was on the road
      seat.set({ code: m.code, key: m.key });
      want.as = '';
      net.from = m.d || 0;
      hello(ws);
      return;
    case 'room':
      offset ??= m.now - Date.now();
      if (net.room && net.room.ride !== m.room.ride) heard.far.clear();
      net.room = m.room;
      for (const id of heard.spots.keys()) if (!m.room.riders.some(r => r.id === id)) heard.spots.delete(id);
      emit('room');
      return;
    case 'route': net.route = m.route; net.routeV = m.v; emit('route'); return;
    case 'pack': pack(m.r); emit('pack'); return;
    case 'error': {
      const was = net.online || !!net.room; // in it, also when the connection was away
      const room = net.room?.club || want?.code || net.code;
      net.drop();
      seat.set(undefined);
      emit('error', { code: m.code, was, away: m.away || [], room, max: m.max, watch: !!m.watch });
      return;
    }
    default: emit(m.t, m);
  }
}

// ---------- where the others are ----------

const heard = new Heard();
let sentAt = []; // my last places sent, [d, when on my clock], to time the packs by

// When each place was true, on my clock: their age before the moment the
// pack left the server. That moment is when my own place in it left me, as
// I timed it (sentAt), and its age. So a busy phone that gets to the pack
// late does not show the others behind where they are. Without a place of
// mine in it (who watches, a second screen, just after a reload): from when
// it came, less half the way back.
function pack(list) {
  const now = performance.now();
  const own = list.find(([id]) => id === net.you);
  const left = own && sentAt.findLast(([d]) => d === own[2][0]);
  const base = left ? Math.min(now, left[1] + own[1]) : now - Math.min(150, trip / 2 || 0);
  heard.pack(list, base, now, net.mate ? '' : net.you);
}

// The others at this moment, riding on from what they last said.
export const others = dt => heard.others(performance.now(), dt);
// What a rider last said: on a second screen, the rider's own numbers.
export const spotOf = id => heard.spots.get(id);
export const forgetSpots = () => heard.spots.clear();
// Where a rider is on the road, me too, as the last pack said: metres. Not
// as fresh as my own, but every phone had that pack, and so picks whom to
// call alike (call.js).
export const where = id => heard.road.get(id);
// How far a rider got this ride, as the last pack that had them said: also
// of who stopped before the line, whom the packs leave out after 15 s.
export const got = id => heard.far.get(id);
