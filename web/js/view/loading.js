// While the 3D world is built: a bar over the picture, how far it is, and
// what is being done. The ride goes on meanwhile, under a dark picture.
import { T, h } from '../ui.js';

// What each stage of the build is doing (engine/scenery.js STAGES, and the
// worker's own: fetch, unpack, upload).
const SAYS = {
  fetch: () => T('Kaart van de streek ophalen…', 'Fetching the map of the area…', 'Karte der Gegend holen…', 'Récupération de la carte du coin…'),
  unpack: () => T('Kaart openvouwen…', 'Unfolding the map…', 'Karte auffalten…', 'Dépliage de la carte…'),
  water: () => T('Sloten en rivieren vullen…', 'Filling the ditches and rivers…', 'Gräben und Flüsse füllen…', 'Remplissage des fossés et des rivières…'),
  land: () => T('Heuvels boetseren…', 'Shaping the hills…', 'Hügel modellieren…', 'Modelage des collines…'),
  ground: () => T('Gras inzaaien…', 'Sowing the grass…', 'Gras säen…', 'Semis de l’herbe…'),
  road: () => T('Asfalt leggen, strepen trekken…', 'Laying the tarmac, painting the lines…', 'Asphalt legen, Linien ziehen…', 'Pose du bitume, tracé des lignes…'),
  roads: () => T('Fietspaden en zijwegen aanleggen…', 'Building cycle paths and side roads…',
    'Radwege und Nebenstraßen anlegen…', 'Construction des pistes cyclables et des petites routes…'),
  houses: () => T('Huizen bouwen, dakpannen erop…', 'Building houses, tiling the roofs…', 'Häuser bauen, Dächer decken…', 'Construction des maisons, pose des tuiles…'),
  things: () => T('Lantaarnpalen en bankjes neerzetten…', 'Putting up lamps and benches…',
    'Laternen und Bänke aufstellen…', 'Installation des lampadaires et des bancs…'),
  trees: () => T('Bomen planten…', 'Planting trees…', 'Bäume pflanzen…', 'Plantation des arbres…'),
  signs: () => T('Bordjes ophangen…', 'Putting up the signs…', 'Schilder aufhängen…', 'Accrochage des panneaux…'),
  pack: () => T('Alles in de volgauto laden…', 'Loading it all into the team car…', 'Alles ins Begleitfahrzeug laden…', 'Chargement de la voiture d’équipe…'),
  upload: () => T('Dranghekken plaatsen…', 'Setting up the crowd barriers…', 'Absperrgitter aufstellen…', 'Mise en place des barrières…'),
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
      'aria-label': T('De 3D-wereld wordt gebouwd', 'Building the 3D world', 'Die 3D-Welt wird gebaut', 'Construction du monde 3D') },
      h('div', { class: 'l-top' }, h('b', {}, T('De wereld wordt gebouwd', 'Building the world', 'Die Welt wird gebaut', 'Construction du monde')), this.pct),
      h('div', { class: 'l-track' }, this.bar),
      this.say,
      h('small', {}, T('Je rit gaat intussen gewoon door.', 'Your ride goes on meanwhile.',
        'Deine Fahrt geht inzwischen einfach weiter.', 'Ta sortie continue pendant ce temps.')));
    this.shown = 0;
    this.pc = -1;
    this.stage = '';
    this.code = { stage: 'fetch', at: 0, to: 0.1, t: performance.now() };
  }

  // p: World3D's progress, or none while its code comes; now: performance.now().
  update(p = this.code, now) {
    const t = Math.max(0, now - p.t) / 1000;
    this.shown = Math.min(1, Math.max(this.shown, p.at + (p.to - p.at) * 0.9 * (1 - Math.exp(-t / CREEP))));
    this.#show(Math.floor(this.shown * 100), p.stage);
  }

  // Built: full, a word, and gone a moment later.
  done() {
    if (this.stage === 'done') return;
    this.say.textContent = T('Klaar. Goede rit!', 'Done. Have a good ride!', 'Fertig. Gute Fahrt!', 'Terminé. Bonne route !');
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

// While the server builds the world of a route of one's own (worlds.js;
// docs/world3d.md, "Worlds from the server"): what it is at, and how much
// of it is done, 0..1. s: worlds.js's state of it.
const nth = n => T(`${n}e`, `${n}${(n % 100 < 11 || n % 100 > 13) && ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`, `${n}.`, n === 1 ? '1er' : `${n}e`);
export function baking(s) {
  const n = s?.pieces || 0, k = Math.min(n, Math.max(1, s?.piece || 1)), place = nth(Math.max(1, s?.queue || 1));
  if (s?.state === 'queued') return { say: T(`Bezig met de route bouwen: wacht als ${place} in de rij`, `Building the route: waiting, ${place} in line`,
    `Die Strecke wird gebaut: Du wartest als ${place} in der Reihe`, `Construction du parcours : en attente, ${place} dans la file`), part: 0 };
  if (!n) return { say: T('Bezig met de route bouwen', 'Building the route', 'Die Strecke wird gebaut', 'Construction du parcours'), part: 0 };
  const done = s.index ? s.index.filter(p => p.file).length : k - 1;
  return { say: T(`Bezig met de route bouwen: deel ${k}/${n}`, `Building the route: part ${k}/${n}`,
    `Die Strecke wird gebaut: Teil ${k}/${n}`, `Construction du parcours : partie ${k}/${n}`), part: Math.min(1, done / n) };
}

// A bar of it, its words over it: in the lobby under the route, slim over
// the ride. el; set(s) shows s.
export function bakeBar(cls) {
  const bar = h('i'), say = h('span', { class: 'b-say' });
  const el = h('div', { class: cls, role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100' }, say, h('div', { class: 'l-track' }, bar));
  const set = s => {
    const { say: text, part } = baking(s), pc = Math.round(part * 100);
    if (say.textContent !== text) say.textContent = text;
    bar.style.width = pc + '%';
    el.setAttribute('aria-valuenow', String(pc));
    el.setAttribute('aria-valuetext', text);
  };
  return { el, set };
}
