// Exploring on the screen (engine/explore.js): fetching the roads of a
// route's world as a ride alone begins, and the three buttons, or keys, one
// chooses one's turns with.
import { at, startOf } from '../engine/route.js';
import { T, btn, fmt, h, icon } from '../ui.js';
import { worldUrl } from '../view/choice3d.js';

// Who explores the world of our route id, from its start on. Rejects where that world does not come.
export async function explorerOf(id, route) {
  const graph = await new Promise((done, fail) => {
    const worker = new Worker(new URL('../view/scenery-worker.js', import.meta.url), { type: 'module' });
    const end = fn => x => { worker.terminate(); fn(x); };
    worker.onmessage = ({ data }) => {
      if (data.graph) end(done)(data.graph);
      else if (data.error) end(fail)(new Error(data.error));
    };
    worker.onerror = e => end(fail)(new Error(e.message || 'worker'));
    worker.postMessage({ url: worldUrl(id), roads: true });
  });
  const { Explorer } = await import('../engine/explore.js');
  return new Explorer(graph, { ...at(route, startOf(route)), name: route.name });
}

const KEYS = { ArrowLeft: 'left', ArrowUp: 'on', ArrowRight: 'right' };
const far = m => (m < 195 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : m < 975 ? `${Math.round(m / 50) * 50} m` : `${fmt.km(m, 1)} km`);

// Left, straight on and right: always there, each turn with how far it is, and which of them where the junction has more on that side
// (pressed again: the next); the one that is taken is lit. session: that of who explores; turned(): another road lies ahead.
export class Turns {
  constructor(session, turned) {
    this.s = session;
    this.turned = turned;
    this.parted = session.explorer.parted;
    const make = (to, name) => {
      const small = h('small', {}), el = btn('', () => this.take(to), { cls: to === 'on' ? 'ahead' : to, 'aria-pressed': 'false' });
      el.append(icon('up'), h('span', {}, name, small));
      return { to, name, el, small };
    };
    this.all = [make('left', T('Links', 'Left')), make('on', T('Rechtdoor', 'Straight on')), make('right', T('Rechts', 'Right'))];
    this.el = h('div', { class: 'turns', role: 'group', 'aria-label': T('Kies je weg', 'Choose your way') }, this.all.map(x => x.el));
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
    for (const { to, name, el, small } of this.all) {
      const x = o[to], text = !x ? '' : x.of > 1 ? `${far(x.in)} · ${x.nth + 1}/${x.of}` : far(x.in);
      if (small.textContent !== text) small.textContent = text;
      el.disabled = to !== 'on' && !x;
      el.setAttribute('aria-pressed', String((o.chosen || 'on') === to));
      el.setAttribute('aria-label', !text ? name : T(`${name} over ${text}`, `${name} in ${text}`));
    }
  }

  // What comes, for the line over the road.
  get line() {
    const { chosen, back, [chosen]: x } = this.now || {};
    if (x && !(back < x.in)) return chosen === 'left' ? T(`Over ${far(x.in)} linksaf`, `Left in ${far(x.in)}`) : T(`Over ${far(x.in)} rechtsaf`, `Right in ${far(x.in)}`);
    return back < 300 ? T(`De weg houdt op: over ${far(back)} keer je om`, `The road ends: you turn round in ${far(back)}`) : '';
  }

  close() { removeEventListener('keydown', this.key); }
}
