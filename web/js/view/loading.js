// While the 3D world is built: a bar over the picture, how far it is, and
// what is being done. The ride goes on meanwhile, on the drawn road.
import { T, h } from '../ui.js';

// What each stage of the build is doing (engine/scenery.js STAGES, and the
// worker's own: fetch, unpack, upload).
const SAYS = {
  fetch: () => T('Kaart van de streek ophalen…', 'Fetching the map of the area…'),
  unpack: () => T('Kaart openvouwen…', 'Unfolding the map…'),
  water: () => T('Sloten en rivieren vullen…', 'Filling the ditches and rivers…'),
  land: () => T('Heuvels boetseren…', 'Shaping the hills…'),
  ground: () => T('Gras inzaaien…', 'Sowing the grass…'),
  road: () => T('Asfalt leggen, strepen trekken…', 'Laying the tarmac, painting the lines…'),
  roads: () => T('Fietspaden en zijwegen aanleggen…', 'Building cycle paths and side roads…'),
  houses: () => T('Huizen bouwen, dakpannen erop…', 'Building houses, tiling the roofs…'),
  things: () => T('Lantaarnpalen en bankjes neerzetten…', 'Putting up lamps and benches…'),
  trees: () => T('Bomen planten…', 'Planting trees…'),
  signs: () => T('Bordjes ophangen…', 'Putting up the signs…'),
  pack: () => T('Alles in de volgauto laden…', 'Loading it all into the team car…'),
  upload: () => T('Dranghekken plaatsen…', 'Setting up the crowd barriers…'),
};
// Between two words of the worker the bar creeps on towards the end of the
// stage, slower and slower (CREEP s to get most of the way), never to it.
const CREEP = 1.5;

export class Loading {
  constructor() {
    this.bar = h('i');
    this.pct = h('b', { class: 'l-pct' }, '0%');
    this.say = h('span', { class: 'l-say' });
    this.el = h('div', { class: 'loading', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': '0',
      'aria-label': T('De 3D-wereld wordt gebouwd', 'Building the 3D world') },
      h('div', { class: 'l-top' }, h('b', {}, T('De wereld wordt gebouwd', 'Building the world')), this.pct),
      h('div', { class: 'l-track' }, this.bar),
      this.say,
      h('small', {}, T('Tot dan rij je over de getekende weg.', 'Until then you ride the drawn road.')));
    this.shown = 0;
    this.pc = -1;
    this.stage = '';
  }

  // p: World3D's progress; now: performance.now().
  update(p, now) {
    const t = Math.max(0, now - p.t) / 1000;
    this.shown = Math.min(1, Math.max(this.shown, p.at + (p.to - p.at) * 0.9 * (1 - Math.exp(-t / CREEP))));
    this.#show(Math.floor(this.shown * 100), p.stage);
  }

  // Built: full, a word, and gone a moment later.
  done() {
    if (this.stage === 'done') return;
    this.say.textContent = T('Klaar. Goede rit!', 'Done. Have a good ride!');
    this.#show(100, 'done');
    this.el.classList.add('done');
    setTimeout(() => this.el.remove(), 1200);
  }

  #show(pc, stage) {
    if (pc === this.pc && stage === this.stage) return;
    if (stage !== this.stage && SAYS[stage]) this.say.textContent = SAYS[stage]();
    this.pc = pc;
    this.stage = stage;
    this.bar.style.width = pc + '%';
    this.pct.textContent = pc + '%';
    this.el.setAttribute('aria-valuenow', String(pc));
    this.el.setAttribute('aria-valuetext', `${pc}%, ${this.say.textContent}`);
  }
}
