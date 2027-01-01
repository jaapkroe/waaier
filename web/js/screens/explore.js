// Exploring on the screen (engine/explore.js): fetching the roads of the
// land one starts in and, on the way, those of the land beside it, and the
// three buttons, or keys, one chooses one's turns with.
import { at, place, startOf } from '../engine/route.js';
import { BEYOND, boxOf } from '../engine/world/squares.js';
import { app } from '../main.js';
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

// Who explores the world of our route id, from its start on. Rejects where that world does not come.
export async function explorerOf(id, route) {
  const graph = await roadsIn(worldUrl(id)), { Explorer } = await import('../engine/explore.js');
  return new Explorer(graph, { ...at(route, startOf(route)), name: route.name });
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

// Fetches the land beside that world while one explores, the nearest first, a square at a time: the server makes it. So the road goes on;
// where the server makes no worlds, or not in time, it ends at the edge of what there is. One that does not come, whyever, waits AGAIN ms
// while the next is fetched. session: that of who explores. Returns how to stop.
const LOOK = 4000, AGAIN = 60000; // ms: until it is looked again whether more is wanted
function fetchLand(session) {
  let on = !!app.config.worlds, timer = 0;
  const { explorer } = session, { graph } = explorer, d = () => session.ride.d || 0, off = new Map(); // [i, j] as text → until when it waits
  const next = async () => {
    const at = explorer.wanted(d(), q => off.get(q.join()) > Date.now());
    if (at) try {
      const url = await square(graph, at, () => on), box = boxOf(at, BEYOND);
      const roads = url && await roadsIn(graph.url, { land: [...explorer.files(box), url], box, roads: { box: boxOf(at), hole: graph.box, rides: graph.rides } });
      if (on && roads) explorer.add(at, roads, url, d());
    } catch { /* not now */ }
    if (at && !explorer.land.has(at.join())) off.set(at.join(), Date.now() + AGAIN);
    if (on) timer = setTimeout(next, at ? 0 : LOOK);
  };
  if (on) next();
  return () => { on = false; clearTimeout(timer); };
}

const KEYS = { ArrowLeft: 'left', ArrowUp: 'on', ArrowRight: 'right' };
const far = m => (m < 195 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : m < 975 ? `${Math.round(m / 50) * 50} m` : `${fmt.km(m, 1)} km`);

// Left, straight on and right: always there, each turn with how far it is, and which of them where the junction has more on that side
// (pressed again: the next); the one that is taken is lit. While they are there, the land beside is fetched. session: that of who explores; turned(): another road lies ahead.
export class Turns {
  constructor(session, turned) {
    this.s = session;
    this.turned = turned;
    this.parted = session.explorer.parted;
    this.stop = fetchLand(session);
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
      if (!to || e.altKey || e.ctrlKey || e.metaKey || e.target.closest?.('input, textarea, select') || document.querySelector('dialog[open]')) return;
      e.preventDefault();
      this.take(to);
      if (this.el.contains(document.activeElement)) this.all.find(x => x.to === to).el.focus(); // the ring goes with it
    };
    addEventListener('keydown', this.key);
  }

  take(to) { this.s.explorer.turn(to, this.s.ride.d || 0); this.update(); }

  // A few times a second: the turns from where I ride now.
  update() {
    const { explorer } = this.s, o = (this.now = explorer.turns(this.s.ride.d || 0));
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
    const { chosen, back, [chosen]: x } = this.now || {};
    if (x && !(back < x.in)) return chosen === 'left' ? T(`Over ${far(x.in)} linksaf`, `Left in ${far(x.in)}`,
      `In ${far(x.in)} links`, `À gauche dans ${far(x.in)}`) : T(`Over ${far(x.in)} rechtsaf`, `Right in ${far(x.in)}`,
        `In ${far(x.in)} rechts`, `À droite dans ${far(x.in)}`);
    return back < 300 ? T(`De weg houdt op: over ${far(back)} keer je om`, `The road ends: you turn round in ${far(back)}`,
      `Die Straße endet: In ${far(back)} drehst du um`, `La route s’arrête : demi-tour dans ${far(back)}`) : '';
  }

  close() { this.stop(); removeEventListener('keydown', this.key); }
}
