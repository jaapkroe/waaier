// Exploring on the screen (engine/explore.js): fetching the roads of the
// land one starts in and, on the way, those of the land beside it, and the
// three buttons, or keys, one chooses one's turns with. In a group who leads
// chooses, for all: the server keeps the list, and every phone goes through it (Way).
import { at, place, startOf } from '../engine/route.js';
import { BEYOND, boxOf } from '../engine/world/squares.js';
import { app } from '../main.js';
import { net } from '../net.js';
import { T, btn, fmt, h, icon } from '../ui.js';
import { worldFor, worldUrl } from '../view/choice3d.js';
import { pieces, square } from '../worlds.js';

// The roads of the world in a file (url: that file); of a square of land beside it with land, box and roads (view/scenery-worker.js). Rejects
// where a file does not come.
export const roadsIn = (url, of = { roads: {} }) => new Promise((done, fail) => {
  const worker = new Worker(new URL('../view/scenery-worker.js', import.meta.url), { type: 'module' });
  const end = fn => x => { worker.terminate(); fn(x); };
  worker.onmessage = ({ data }) => {
    if (data.graph) end(done)(Object.assign(data.graph, { url }));
    else if (data.error) end(fail)(new Error(data.error));
  };
  worker.onerror = e => end(fail)(new Error(e.message || 'worker'));
  worker.postMessage({ url, ...of });
});

// Who explores the world of our route id, from its start on; shared: as a group. Rejects where that world does not come.
export async function explorerOf(id, route, shared = false) {
  const graph = await roadsIn(worldUrl(id)), { Explorer } = await import('../engine/explore.js');
  return new Explorer(graph, { ...at(route, startOf(route)), name: route.name }, { shared });
}

// The roads past the end of the route that s rides, for a ride that leaves it at `ends` m: an Explorer that begins with it; null where none goes
// on there, or the route has no world, or it does not come; undefined where the server still bakes it.
export async function roadsOn(s, ends) {
  const id = worldFor(s), own = id?.startsWith('gpx:'), { x } = place(s.home, ends - 1);
  const url = !id ? null : own ? pieces(id.slice(4), s.home).find(p => x < p.to)?.url : worldUrl(id);
  if (!url) return own ? undefined : null;
  try {
    const graph = await roadsIn(url), { onward } = await import('../engine/explore.js');
    return onward(graph, s.home, ends, !s.solo);
  } catch { return null; }
}

// What changes on the road ahead of who explores: the turns chosen, and the land beside, which the server makes. One thing after the other: on the
// next phone of a group the same things in the same order (Explorer's shared) make the same road.
// The land is fetched while one explores, the nearest square first, one at a time. So the road goes on; where the server makes no worlds, or not
// in time, it ends at the edge of what there is. One that does not come, whyever, waits AGAIN ms while the next is fetched.
const LOOK = 4000, AGAIN = 60000; // ms: until it is looked again whether more is wanted
const LEAD = 40; // m before the first of a group what changes the road begins: by the time every phone knows, nobody is there yet
export class Way {
  // session: of who explores, or of a group that will.
  constructor(session) {
    Object.assign(this, { s: session, on: true, heeds: false, lands: false, late: [], again: 0, next: 0, off: new Map() }); // off: [i, j] as text → until when it waits
  }

  // From how many m along a turn can be chosen.
  get from() { const { s } = this; return s.solo ? s.ride.d || 0 : Math.round(Math.max(0, s.front)) + LEAD; }

  // In a group it waits while land is laid here, as the other phones do that too, and is then from where the first is by that time.
  turn(to) {
    const { s } = this;
    if (s.solo) s.explorer.turn(to, this.from); else if (this.heeds) this.late.push(to); else if (s.leads) this.#tell({ to });
  }
  #tell(x) { net.send({ t: 'way', ride: this.s.rideNo, way: { d: this.from, ...x } }); }

  // A few times a second: what the server's list has more, and the land that is wanted.
  look() {
    const { s } = this, now = performance.now();
    if (!s.solo && !this.heeds && now > this.again && net.room?.ride === s.rideNo && net.room.way?.length > (s.explorer.heeded || 0)) this.#heed();
    if (app.config.worlds && !this.lands && now > this.next && (s.solo || s.leads) && s.beyond(this.from)) this.#land();
  }

  async #heed() {
    this.heeds = true;
    if (!await heed(this.s.explorer, () => net.room?.way, () => this.on)) this.again = performance.now() + LOOK;
    this.heeds = false;
    for (const to of this.late.splice(0)) this.turn(to);
  }

  async #land() {
    const { explorer } = this.s, still = () => this.on, at = explorer.wanted(this.from, q => this.off.get(q.join()) > Date.now());
    if (!at) { this.next = performance.now() + LOOK; return; }
    this.lands = true;
    try {
      const url = await square(explorer.graph, at, still);
      if (url && !this.s.solo) this.#tell({ land: at }); // it is there: every phone may fetch it
      else if (url) await lay(explorer, at, url, () => this.from, still);
    } catch { /* not now */ }
    if (!explorer.land.has(at.join())) this.off.set(at.join(), Date.now() + AGAIN);
    this.lands = false;
  }

  close() { this.on = false; }
}

// Lays the roads of a square of land whose file is at url, for who is d() m along.
async function lay(explorer, at, url, d, still) {
  const box = boxOf(at, BEYOND), { graph } = explorer;
  const roads = await roadsIn(graph.url, { land: [...explorer.files(box), url], box, roads: { box: boxOf(at), hole: graph.box, rides: graph.rides } });
  if (still()) explorer.add(at, roads, url, d());
}

// Goes through what the server's list (list(): room.go's way) has more than this explorer did. Whether it came to its end: not where land
// does not come, which is then asked for again the next time.
export async function heed(explorer, list, still = () => true) {
  explorer.heeded ??= 0;
  for (let x; still() && (x = list()?.[explorer.heeded]); explorer.heeded++) {
    explorer.go(x.d);
    if (x.to) explorer.turn(x.to, x.d);
    else if (!explorer.land.has(x.land.join())) try {
      const url = await square(explorer.graph, x.land, still);
      if (!url) return false;
      await lay(explorer, x.land, url, () => x.d, still);
    } catch { return false; }
  }
  return still();
}

const KEYS = { ArrowLeft: 'left', ArrowUp: 'on', ArrowRight: 'right' };
const far = m => (m < 195 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : m < 975 ? `${Math.round(m / 50) * 50} m` : `${fmt.km(m, 1)} km`);

// Left, straight on and right: always there, each turn with how far it is, and which of them where the junction has more on that side
// (pressed again: the next); the one that is taken is lit. In a group only who leads has them. session: that of who explores; turned():
// another road lies ahead.
export class Turns {
  constructor(session, turned) {
    this.s = session;
    this.turned = turned;
    this.parted = session.explorer.parted;
    this.way = new Way(session);
    const make = (to, name) => {
      const small = h('small', {}), el = btn('', () => this.take(to), { cls: to === 'on' ? 'ahead' : to, 'aria-pressed': 'false' });
      el.append(icon('up'), h('span', {}, name, small));
      return { to, name, el, small, arrow: el.querySelector('.icon') };
    };
    this.all = [make('left', T('Links', 'Left', 'Links', 'Gauche')), make('on', T('Rechtdoor', 'Straight on', 'Geradeaus', 'Tout droit')),
      make('right', T('Rechts', 'Right', 'Rechts', 'Droite'))];
    this.el = h('div', { class: 'turns', role: 'group', 'aria-label': T('Kies je weg', 'Choose your way',
      'Wähle deinen Weg', 'Choisis ta route') }, this.all.map(x => x.el));
    this.key = e => {
      const to = KEYS[e.key];
      if (!to || !this.shown || e.altKey || e.ctrlKey || e.metaKey || e.target.closest?.('input, textarea, select') || document.querySelector('dialog[open]')) return;
      e.preventDefault();
      this.take(to);
      if (this.el.contains(document.activeElement)) this.all.find(x => x.to === to).el.focus(); // the ring goes with it
    };
    addEventListener('keydown', this.key);
  }

  // Whether I choose now.
  get shown() { return !this.el.hidden; }
  take(to) { if (this.shown) { this.way.turn(to); this.update(); } }

  // A few times a second: the turns from where I ride now, or the first of us, and how far they are from me.
  update() {
    const { s, way: { from } } = this, { explorer } = s, here = (s.watching ? s.front : s.ride.d) || 0, ahead = from - here, o = (this.now = explorer.turns(from));
    this.way.look();
    for (const k of ['left', 'right']) if (o[k]) o[k].in += ahead;
    o.back += ahead;
    this.there = s.beyond(here);
    this.el.hidden = !this.there || !(s.solo || s.leads);
    if (explorer.parted !== this.parted) { this.parted = explorer.parted; this.turned(); }
    for (const { to, name, el, small, arrow } of this.all) {
      // Its arrow the way that turn goes, by 15°.
      if (o[to]) arrow.style.transform = `rotate(${Math.round(o[to].turn / 15) * 15}deg)`;
      const x = o[to], text = !x ? '' : x.of > 1 ? `${far(x.in)} · ${x.nth + 1}/${x.of}` : far(x.in);
      if (small.textContent !== text) small.textContent = text;
      el.disabled = to !== 'on' && !x;
      el.setAttribute('aria-pressed', String((o.chosen || 'on') === to));
      el.setAttribute('aria-label', !text ? name : T(`${name} over ${text}`, `${name} in ${text}`, `${name} in ${text}`, `${name} dans ${text}`));
    }
  }

  // What comes, for the line over the road.
  get line() {
    if (!this.there) return '';
    const { chosen, back, [chosen]: x } = this.now || {};
    if (x && !(back < x.in)) return chosen === 'left' ? T(`Over ${far(x.in)} linksaf`, `Left in ${far(x.in)}`,
      `In ${far(x.in)} links`, `À gauche dans ${far(x.in)}`) : T(`Over ${far(x.in)} rechtsaf`, `Right in ${far(x.in)}`,
        `In ${far(x.in)} rechts`, `À droite dans ${far(x.in)}`);
    return back < 300 ? T(`De weg houdt op: over ${far(back)} keer je om`, `The road ends: you turn round in ${far(back)}`,
      `Die Straße endet: In ${far(back)} drehst du um`, `La route s’arrête : demi-tour dans ${far(back)}`) : '';
  }

  close() { this.way.close(); removeEventListener('keydown', this.key); }
}
