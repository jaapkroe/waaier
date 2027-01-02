// Where who explores starts (docs/world3d.md, "Exploring"): a sheet with a
// map to tap, on it a dot where each of our routes with a world begins and
// those as a list beside it. A tap beside the dots takes that place itself,
// where the server makes land; without the map's tiles there is the list alone.
// And for the plan of the ride: which start it has, and the land round one of
// one's own. Fetched once one explores (lobby.js).
import { groups, over } from '../engine/globe.js';
import { landOf } from '../engine/lands.js';
import { ZOOMS, centred, place, placeAt } from '../engine/tiles.js';
import { MOST_LAT, Explorer, frameAt, startIn } from '../engine/explore.js';
import { anew } from '../engine/sky.js';
import { boxOf } from '../engine/world/squares.js';
import { unpack } from '../engine/route.js';
import { FIRST, fetchRoad, nowOf, skyWith } from '../roads.js';
import { square } from '../worlds.js';
import { T, btn, fill, h, icon, landNames, note, sheet } from '../ui.js';
import { explorerOf, heed, roadsIn } from './explore.js';
import { svg } from './graphs.js';
import { lookMap } from './map.js';

const NEAR = 26, FINGER = 24; // px: dots this close are one; how far from a dot a tap may be
const AROUND = 8, CLOSE = 13; // the zoom that shows the chosen start among others; and the least to see which road one tapped

// Our routes one can start at, and whether a place of one's own will do.
export const starts = app => app.roads.filter(r => r.world);
export const anywhere = app => !!app.config.worlds;

// A place in words: 51.985° N, 5.899° E.
const num = x => Math.abs(x).toFixed(3).replace('.', T(',', '.', ',', ','));
export const whereText = ({ lat, lon }) => `${num(lat)}° ${lat < 0 ? T('Z', 'S', 'S', 'S') : 'N'}, ${num(lon)}° ${lon < 0 ? T('W', 'W', 'W', 'O') : T('O', 'E', 'O', 'E')}`;

// Who starts at a place of their own, {lat, lon}: the land round it, which the server makes as soon as that is chosen, one place at a time.
// {place, state: 'queued' (queue: its turn) or 'baking'; 'ready', with its explorer; 'bare': no road there; 'refused' or 'failed'}.
// changed(): it is another. The same for the same place, until again.
let round = null;
export function landRound(place, changed, again = false) {
  if (!again && round?.place.lat === place.lat && round.place.lon === place.lon) return round;
  const it = (round = { place, state: 'baking', queue: 0, explorer: null }), still = () => round === it;
  const say = s => { if (still() && (s.state !== it.state || s.queue !== it.queue)) { Object.assign(it, s); changed(); } };
  const come = async () => {
    const explorer = await explorerAt(place, false, still, ({ state, queue = 0 }) => { if (state !== 'done') say({ state, queue }); });
    if (explorer !== undefined) say(explorer ? { state: 'ready', explorer } : { state: 'bare' });
  };
  come().catch(e => { console.warn('explore:', e); say({ state: 'failed' }); });
  return it;
}
// Who explores from there, as a group (shared) or alone; null: no road there; undefined: the server makes no land there now. still, told: square's.
async function explorerAt(place, shared, still, told) {
  const url = await square(frameAt(place), [0, 0], still, told);
  if (!url) return undefined;
  const graph = await roadsIn(url, { roads: { box: boxOf([0, 0]) } }), at = startIn(graph, place);
  return at && new Explorer(graph, { ...at, name: at.town || T('Eigen startplek', 'My own start', 'Eigener Startort', 'Mon point de départ') }, { shared });
}

// For a group that explores by a plan: where it begins, as a ride's plan names it, and its roads, as they are by now (list: explore.js's heed).
// Rejects where they do not come.
export async function together(app, plan, list) {
  const from = beginOf(app, plan), place = from.lat !== undefined, route = place ? null : unpack(await fetchRoad(from, true));
  const explorer = place ? await explorerAt(from, true, () => true) : route && await explorerOf(from, route, true);
  if (!explorer || !await heed(explorer, list)) throw new Error('no roads');
  return { from: place ? 'place' : from, explorer };
}

export const again = land => ['refused', 'failed'].includes(land?.state);

// Off: from one of our routes (id) once the roads of its world are here (coming: they are on their way), from a place of one's own (land:
// landRound's) at once, or its land is asked for again. plan: the lobby's; still(): whether that is still what is asked for.
let coming = false;
export async function explore(app, { plan, id, route, land, close, changed, still }) {
  if (again(land)) { landRound(land.place, changed, true); changed(); return; }
  const { sky, wind, changing } = anew(plan);
  const begin = (from, explorer) => { close(); app.start(true, { mode: 'explore', route: from, sky, wind, changing }, explorer.route, explorer); };
  if (land) { round = null; begin('place', land.explorer); return; } // the next ride begins on roads of its own
  coming = true;
  changed();
  try {
    const explorer = await explorerOf(id, route);
    if (still()) begin(id, explorer); // not closed, nor something else chosen meanwhile
  } catch (e) {
    console.warn('explore:', e);
    note(T('De wegen van deze wereld laden nu niet.', 'The roads of this world do not load now.',
      'Die Straßen dieser Welt laden gerade nicht.', 'Les routes de ce monde ne se chargent pas pour l’instant.'), { kind: 'bad' });
  } finally { coming = false; changed(); }
}
// What the button that starts says, if not that, and whether it may be pressed. world: whether the route one starts at has one.
export const goText = land => (coming ? T('De wegen laden…', 'Loading the roads…', 'Straßen laden…', 'Chargement des routes…')
  : again(land) ? T('Probeer opnieuw', 'Try again', 'Erneut versuchen', 'Réessayer') : '');
export const mayGo = (land, world) => !coming && (land ? !!land.explorer || again(land) : !!world);

// Where one starts exploring: as chosen (plan.from), the id of one of ours or a place {lat, lon}, where the server makes land there; else
// where the route of the plan does, or our first.
export function beginOf(app, { from, route }) {
  if (from?.lat !== undefined && anywhere(app)) return from;
  const is = id => starts(app).some(r => r.id === id);
  return [nowOf(from), route].find(is) || FIRST;
}
const spotText = () => T('Plek op de kaart', 'Place on the map', 'Ort auf der Karte', 'Lieu sur la carte');
export function startPick(app, { plan, from, land, set }, pick) {
  const r = app.roads.find(x => x.id === from), change = () => startSheet(app, x => set({ ...plan, from: x, ...skyWith(app.roads, x) }), from);
  if (!r) return pick(land?.explorer?.route.name || spotText(), from.lat === undefined ? '' : whereText(from), null, change);
  const where = landNames()(landOf(r));
  return pick(r.name, T(`${where}, waar deze route begint`, `${where}, where this route starts`, `${where}, wo diese Strecke beginnt`,
    `${where}, là où commence ce parcours`), null, change);
}
// How the land is round a start of one's own (landRound); none: of ours, there already. group: who leads chooses the way, for all.
export const landText = (land, group) => ({
  queued: () => T(`De server maakt het land rond je start: wacht als nummer ${land.queue || 1} in de rij.`,
    `The server makes the land round your start: waiting, number ${land.queue || 1} in line.`,
    `Der Server erstellt das Land um deinen Start: Du wartest als Nummer ${land.queue || 1} in der Schlange.`,
    `Le serveur crée le terrain autour de ton départ : tu attends, numéro ${land.queue || 1} dans la file.`),
  baking: () => T('De server maakt het land rond je start. Dat duurt meestal minder dan een minuut.',
    'The server is making the land round your start. That mostly takes less than a minute.',
    'Der Server erstellt das Land um deinen Start. Das dauert meist weniger als eine Minute.',
    'Le serveur crée le terrain autour de ton départ. Cela prend le plus souvent moins d’une minute.'),
  bare: () => T('Hier is geen weg om op te rijden. Kies een andere plek.', 'There is no road to ride here. Pick another place.',
    'Hier gibt es keine Straße zum Fahren. Wähle einen anderen Ort.', 'Il n’y a pas de route où rouler ici. Choisis un autre lieu.'),
  refused: () => T('De server kan dit land nu niet maken: hij heeft het druk. Probeer het zo opnieuw.',
    'The server cannot make this land now: it is busy. Try again shortly.',
    'Der Server kann dieses Land gerade nicht erstellen: Er ist ausgelastet. Versuche es gleich noch einmal.',
    'Le serveur ne peut pas créer ce terrain pour l’instant : il est occupé. Réessaie dans un moment.'),
  failed: () => T('Het land rond je start maken lukte niet. Probeer het opnieuw of kies een andere plek.',
    'Making the land round your start did not work out. Try again or pick another place.',
    'Das Land um deinen Start ließ sich nicht erstellen. Versuche es noch einmal oder wähle einen anderen Ort.',
    'La création du terrain autour de ton départ a échoué. Réessaie ou choisis un autre lieu.'),
})[land?.state]?.() || (group ? T('Wie leidt, de coach of anders de host, kiest onderweg de afslagen voor iedereen. De hele groep ziet waar jullie beginnen.',
  'Who leads, the coach or else the host, chooses the turns for everyone on the way. The whole group sees where you start.',
  'Wer leitet, der Coach oder sonst der Host, wählt unterwegs die Abzweigungen für alle. Die ganze Gruppe sieht, wo ihr startet.',
  'Celui qui dirige, le coach ou sinon l’hôte, choisit en route les virages pour tous. Tout le groupe voit d’où vous partez.')
  : T('Vanaf de start kies je zelf je weg: links, rechtdoor of rechts.', 'From the start you choose your own way: left, straight on or right.',
  'Ab dem Start wählst du deinen Weg selbst: links, geradeaus oder rechts.', 'Dès le départ, tu choisis ta route : à gauche, tout droit ou à droite.'));

// from: where one starts now, the id of a route or {lat, lon}; done(from): called with the one chosen.
export function startSheet(app, done, from) {
  const land = landNames(), free = anywhere(app), all = starts(app).sort((a, b) => a.name.localeCompare(b.name)), ours = id => all.find(r => r.id === id);
  if (!ours(from) && from.lat === undefined) from = { lat: 52.1, lon: 5.3 }; // no route at all: the middle of the Netherlands
  let shut;
  const at = () => ours(from)?.at || [from.lat, from.lon];

  // The dots, those close together one with their number; the chosen one last, over all.
  let hits = [];
  const draw = v => {
    // The nearest of the worlds beside each other that the map shows.
    const wide = 256 * 2 ** v.z, spot = p => { const [x, y] = place(v, p); return { x: x - wide * Math.round((x - v.w / 2) / wide), y }; };
    const on = d => d.id === from, dots = all.map(r => ({ ...spot(r.at), id: r.id }));
    hits = groups(dots.filter(d => d.x > -NEAR && d.x < v.w + NEAR && d.y > -NEAR && d.y < v.h + NEAR), NEAR, on);
    const put = ({ x, y }) => `translate(${x.toFixed(1)} ${y.toFixed(1)})`;
    const out = [...hits].reverse().map(({ x, y, all: { length: n, 0: d } }) => svg('g', { class: 'dot' + (on(d) ? ' on' : ''), transform: put({ x, y }) },
      svg('circle', { r: n > 1 ? 15 : on(d) ? 13 : 10 }), ...(n > 1 ? [svg('text', { y: 6 }, n)] : [])));
    if (!ours(from)) out.push(svg('path', { class: 'pin', d: 'M0 0C-4 -9 -12 -14 -12 -23a12 12 0 0 1 24 0C12 -14 4 -9 0 0Z', transform: put(spot(at())) }));
    return out;
  };
  const tap = ([x, y], v) => {
    const off = d => Math.hypot(d.x - x, d.y - y), hit = hits.filter(d => off(d) < FINGER).sort((a, b) => off(a) - off(b))[0];
    if (hit?.all.length > 1 && v.z < ZOOMS[1]) { map.look(placeAt(v, [hit.x, hit.y]), Math.min(ZOOMS[1], v.z + 2)); return; }
    if (hit) { pick(hit.all[0].id); return; }
    const [lat, lon] = placeAt(v, [x, y]).map(c => Math.round(c * 1e5) / 1e5);
    if (!free || Math.abs(lat) > MOST_LAT) return;
    pick({ lat, lon });
    if (v.z < CLOSE) map.look([lat, lon], CLOSE);
  };
  const map = app.config.tiles && lookMap({ tiles: app.config.tiles, draw, tap,
    name: T('Alle startpunten', 'All starting points', 'Alle Startpunkte', 'Tous les points de départ'),
    whole: (w, ht) => centred(over([...all.map(r => r.at), at()]).at, ZOOMS[0], w, ht) });

  // The chosen one, with the button that takes it.
  const one = h('div', { class: 'start-one' }), list = h('div', { class: 'routes-list' });
  const show = () => {
    const r = ours(from);
    fill(one, h('div', { class: 'grow', role: 'status' }, h('b', {}, r ? r.name : spotText()),
      h('small', {}, r ? land(landOf(r)) : whereText(from))),
      btn(T('Begin hier', 'Start here', 'Hier starten', 'Partir d’ici'), () => { shut(); done(from); }, { cls: 'go' }));
    for (const e of list.children) { const on = e.dataset.id === from; e.classList.toggle('on', on); e.setAttribute('aria-pressed', String(on)); }
    map?.draw();
  };
  const pick = to => { from = to; show(); };
  fill(list, all.map(r => h('button', { type: 'button', class: 'route-line', 'data-id': r.id, onclick: () => { pick(r.id); map?.look(r.at, Math.max(AROUND, CLOSE - 1)); } },
    h('img', { src: `previews/${r.id}.webp`, alt: '', loading: 'lazy', decoding: 'async', draggable: 'false', onerror: e => { e.target.style.visibility = 'hidden'; } }),
    h('span', { class: 'grow' }, h('b', {}, r.name), h('span', {}, land(landOf(r)))))));
  show();
  map?.look(at(), ours(from) ? AROUND : CLOSE);

  const d = sheet(T('Waar begin je?', 'Where do you start?', 'Wo startest du?', 'D’où pars-tu ?'), (_, close) => {
    shut = close;
    return h('div', { class: 'routes-main' }, map && h('div', { class: 'start-map' }, h('p', { class: 'hint' }, icon('target'), h('span', {}, free
      ? T('Tik op een stip, of op elke andere plek op de kaart.', 'Tap a dot, or any other place on the map.',
        'Tippe auf einen Punkt oder auf einen anderen Ort der Karte.', 'Touche un point, ou n’importe quel autre lieu sur la carte.')
      : T('Tik op een stip om daar te beginnen.', 'Tap a dot to start there.',
        'Tippe auf einen Punkt, um dort zu starten.', 'Touche un point pour partir de là.'))), map.el),
    h('div', { class: 'world-side' }, one, list));
  });
  d.classList.add('routes', 'starts');
  requestAnimationFrame(() => list.querySelector('.on')?.scrollIntoView({ block: 'nearest' }));
}
