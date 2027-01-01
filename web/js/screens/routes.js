// Choosing a route: a sheet with three for tonight, all of them as pictures,
// all of them on a globe, and one's own. What is asked for (favourites, the
// time, how hard …) holds for the pictures and the globe alike. A tap shows
// a route, its button chooses it. The numbers are engine/choose.js's.
import { HARD, MORE, SORTS, TIMES, fitting, known, sorted, tonight } from '../engine/choose.js';
import { KINDS, MOODS, PARTS, landOf } from '../engine/lands.js';
import { isFit, parseFit } from '../engine/fitroute.js';
import { build, pack, parseGpx, unpack, withMapHeights } from '../engine/route.js';
import { myFtp } from '../session.js';
import { me, rides, store } from '../store.js';
import { T, btn, choice, fill, fmt, h, icon, landNames, note, sheet } from '../ui.js';
import { Globe } from '../view/globe.js';
import { make } from '../worlds.js';
import { profileLine, shapeOf, slopeLine } from './graphs.js';
import { routeMap, sketchOf, traceOf } from './map.js';

const VIEWS = () => [['tonight', T('Vanavond', 'Tonight', 'Heute Abend', 'Ce soir')],
  ['photos', T('Foto’s', 'Photos', 'Fotos', 'Photos')], ['world', T('Wereld', 'World', 'Welt', 'Monde')], ['own', T('Eigen', 'Own', 'Eigene', 'À moi')]];
const PART_NAMES = () => ({ europe: T('Europa', 'Europe', 'Europa', 'Europe'), africa: T('Afrika', 'Africa', 'Afrika', 'Afrique'),
  asia: T('Azië', 'Asia', 'Asien', 'Asie'), america: T('Amerika', 'America', 'Amerika', 'Amérique'),
  oceania: T('Oceanië', 'Oceania', 'Ozeanien', 'Océanie') });
const KIND_NAMES = () => ({ climb: T('Klim', 'Climb', 'Anstieg', 'Montée'), flat: T('Vlak', 'Flat', 'Flach', 'Plat'),
  hills: T('Heuvels', 'Hills', 'Hügel', 'Collines'), cobbles: T('Kasseien', 'Cobbles', 'Kopfsteinpflaster', 'Pavés'),
  gravel: T('Gravel en mtb', 'Gravel and mtb', 'Gravel und MTB', 'Gravel et VTT'), city: T('Stad', 'City', 'Stadt', 'Ville'), short: T('Kort rondje', 'Short lap',
    'Kurze Runde', 'Petit tour') });
const MOOD_NAMES = () => ({ sea: T('Aan zee', 'By the sea', 'Am Meer', 'En bord de mer'),
  high: T('Hooggebergte', 'High mountains', 'Hochgebirge', 'Haute montagne'), race: T('Uit de koers', 'From the races', 'Aus den Rennen', 'Des grandes courses'),
    warm: T('Warm', 'Warm', 'Warm', 'Au chaud') });
const HARD_NAMES = () => [T('Rustig', 'Easy', 'Leicht', 'Tranquille'), T('Glooiend', 'Rolling', 'Hügelig', 'Vallonné'),
  T('Pittig', 'Lively', 'Knackig', 'Tonique'), T('Zwaar', 'Hard', 'Schwer', 'Dur'), T('Loodzwaar', 'Brutal', 'Brutal', 'Très dur')];
const SORT_NAMES = () => ({ near: T('Aanbevolen', 'Suggested', 'Empfohlen', 'Conseillés'),
  time: T('Tijd', 'Time', 'Zeit', 'Temps'), easy: T('Licht naar zwaar', 'Easy to hard', 'Leicht nach schwer', 'Du facile au dur'),
    tough: T('Zwaar naar licht', 'Hard to easy', 'Schwer nach leicht', 'Du dur au facile'),
  long: T('Kilometers', 'Distance', 'Kilometer', 'Kilomètres'), up: T('Hoogtemeters', 'Climbing', 'Höhenmeter', 'Dénivelé'),
    steep: T('Steilste stuk', 'Steepest part', 'Steilstes Stück', 'Passage le plus raide'), name: T('Naam', 'Name', 'Name', 'Nom') });
const WHY = () => ({ known: T('Vertrouwd', 'Familiar', 'Vertraut', 'Familier'), new: T('Nieuw voor jou', 'New for you', 'Neu für dich', 'Nouveau pour toi'),
  far: T('Ver weg', 'Far away', 'Weit weg', 'Lointain') });

// Minutes, as one says them.
const about = m => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} ${T('u', 'h', 'Std.', 'h')} ${String(m % 60).padStart(2, '0')}`);
const hours = m => (m < 60 ? `${m} min` : fmt.num(m / 60, m % 60 ? 1 : 0) + T(' uur', m > 60 ? ' hours' : ' hour',
  m > 60 ? ' Stunden' : ' Stunde', m >= 120 ? ' heures' : ' heure'));
const upTo = m => (m === MORE ? T('Langer dan 2 uur', 'Over 2 hours', 'Länger als 2 Stunden', 'Plus de 2 heures') : T(`Tot ${hours(m)}`, `Up to ${hours(m)}`,
  `Bis ${hours(m)}`, `Jusqu’à ${hours(m)}`));
const metres = m => `${fmt.num(m)} m`;
const hintOf = r => T(...r.hint);

// A route of one's own without heights gets those of the height map, where
// the server builds worlds; it is chosen only once it has them, so nobody
// starts on it flat while they come. Without them within HEIGHTS_MS (or
// from a server that builds no worlds) it is ridden flat, and said so.
const HEIGHTS_MS = 20000;
async function heightsOf(app, p) {
  if (!p.flat) return p;
  const kept = unpack(p);
  let s = null, shown = false;
  if (app.config.worlds) {
    const slow = setTimeout(() => { shown = true; note(T('Hoogteprofiel ophalen…', 'Fetching the height profile…',
      'Höhenprofil wird geholt…', 'Récupération du profil d’altitude…'), { ms: HEIGHTS_MS }); }, 500);
    s = await Promise.race([make(kept).catch(() => null), new Promise(ok => setTimeout(ok, HEIGHTS_MS))]);
    clearTimeout(slow);
  }
  if (s?.ele?.length === kept.n) {
    const r = withMapHeights(kept, s.ele);
    if (shown) note(T(`Hoogteprofiel klaar: ${r.gain} hoogtemeters.`, `Height profile ready: ${r.gain} m of climbing.`,
      `Höhenprofil fertig: ${r.gain} Höhenmeter.`, `Profil d’altitude prêt : ${r.gain} m de dénivelé.`), { ms: 2500 });
    return pack(r);
  }
  note(T('Deze route heeft geen hoogtes: je rijdt hem vlak.', 'This route has no heights: you ride it flat.',
    'Diese Strecke hat keine Höhen: Du fährst sie flach.', 'Ce parcours n’a pas d’altitudes : tu le roules à plat.'), { ms: 6000 });
  return p;
}

// chosen: the plan's route; done(id, p): called with the one chosen, p as the
// light list has it, or one's own packed whole. Kept on the device: the
// favourites ('likes'), and the view and the order ('choice'); not what was
// asked for, which would hide routes the next time.
export function routeSheet(app, done, chosen) {
  const names = { part: PART_NAMES(), kind: KIND_NAMES(), mood: MOOD_NAMES(), hard: HARD_NAMES(), sort: SORT_NAMES() };
  const last = store.get('choice') || {}, land = landNames();
  const ours = app.roads.find(r => r.id === chosen);
  const s = { ask: {}, by: SORTS.includes(last.by) ? last.by : 'near', on: ours?.id, open: false, menu: '', time: 60, turn: 0,
    view: !app.roads.length || (!ours && ['open', 'gpx'].includes(chosen)) ? 'own' : ['tonight', 'world'].includes(last.view) ? last.view : 'photos' };
  let rode = new Set(), list = [], globe = null, shut = null;
  const learn = () => {
    list = known(app.roads, { ftp: myFtp(), kg: me.kg }, { likes: store.get('likes'), book: store.get('records'), rode });
  };
  const find = id => list.find(x => x.id === id), shown = () => sorted(fitting(list, s.ask), s.by), asks = () => Object.values(s.ask).some(v => v != null);
  const take = x => { shut(); done(x.id, x.r); };
  const keep = () => store.set('choice', { view: s.view, by: s.by });

  // ---------- the parts ----------

  const photo = x => h('img', { src: `previews/${x.id}.webp`, alt: '', loading: 'lazy', decoding: 'async', draggable: 'false',
    onerror: e => { e.target.style.visibility = 'hidden'; } });
  const level = x => h('span', { class: `level hard-${x.hard}` },
    h('span', { 'aria-hidden': 'true' }, HARD.map(k => h('i', { class: k <= x.hard ? 'on' : null }))), names.hard[x.hard]);
  // A heart: the list stays as it is under the finger, its order follows the next time.
  const like = x => h('button', { type: 'button', class: 'like', 'data-like': x.id, 'aria-pressed': String(x.like),
    'aria-label': T(`Favoriet: ${x.r.name}`, `Favourite: ${x.r.name}`, `Favorit: ${x.r.name}`, `Favori : ${x.r.name}`), onclick: () => {
      const was = store.get('likes') || [], on = !was.includes(x.id);
      store.set('likes', on ? [...was, x.id] : was.filter(id => id !== x.id));
      learn();
      if (s.ask.like) { draw(); return; }
      for (const e of main.querySelectorAll(`[data-like=${x.id}]`)) e.matches('button') ? e.setAttribute('aria-pressed', String(on)) : (e.hidden = !on);
      drawAsks();
      globe?.show({ list });
    } }, icon('heart'));
  const ridden = x => (x.best ? `✓ ${fmt.time(x.best)}` : x.fresh ? '' : T('✓ Gereden', '✓ Ridden', '✓ Gefahren', '✓ Roulé'));
  // Its picture, with its heights over it in the colour of how hard it is.
  const scene = (x, ...more) => h('div', { class: `scene-pic hard-${x.hard}` }, photo(x), !x.r.flat && profileLine(shapeOf(x.r), { small: true }), like(x), more);

  const card = x => h('article', { class: 'route-card' + (x.id === s.on ? ' on' : ''), 'data-id': x.id, onclick: e => { if (!e.target.closest('button')) show(x.id); } },
    scene(x, ridden(x) && h('span', { class: 'tag' }, ridden(x))),
    h('button', { type: 'button', class: 'about', 'aria-current': x.id === chosen ? 'true' : null, onclick: () => show(x.id) },
      h('b', {}, x.r.name), h('span', { class: 'nums' }, h('strong', {}, about(x.min)), h('span', {}, metres(x.r.gain)), h('span', { class: 'km' }, `${fmt.km(x.r.total)} km`)),
      h('span', { class: 'route-foot' }, level(x), x.id === chosen && h('small', {}, T('Gekozen', 'Chosen', 'Gewählt', 'Choisi')))));

  const line = x => h('button', { type: 'button', class: 'route-line' + (x.id === s.on ? ' on' : ''), 'data-id': x.id,
    'aria-current': x.id === chosen ? 'true' : null, onclick: () => show(x.id) },
    photo(x), h('span', { class: 'grow' }, h('b', {}, x.r.name), h('span', {}, `${about(x.min)} · ${metres(x.r.gain)}`), level(x)),
    h('span', { class: 'liked', 'data-like': x.id, hidden: !x.like, role: 'img', 'aria-label': T('Favoriet', 'Favourite', 'Favorit', 'Favori') }, icon('heart')));

  // Its road from above, small; a tap shows it on the map.
  const mapOf = (p, trace) => h('button', { type: 'button', class: 'sketch-btn', 'aria-label': T(`Kaart van ${p.name}`, `Map of ${p.name}`,
    `Karte von ${p.name}`, `Carte de ${p.name}`), title: T('Op de kaart', 'On the map', 'Auf der Karte', 'Sur la carte'),
    onclick: () => routeMap(p, app.config.tiles) }, sketchOf(trace));
  // The one shown: all there is to know of it, and the button that chooses it.
  const side = h('aside', { class: 'route-one' });
  const drawSide = () => {
    const x = find(s.on);
    side.classList.toggle('open', s.open && !!x);
    side.hidden = !x;
    if (x) fill(side, scene(x), h('div', { class: 'body' },
      h('div', {}, h('h3', {}, x.r.name), h('p', {}, `${land(landOf(x.r))}. ${hintOf(x.r)}.`)),
      h('div', { class: 'three' }, h('span', {}, h('strong', {}, about(x.min)), h('small', {},
        T('voor jou, ongeveer', 'for you, roughly', 'für dich, ungefähr', 'pour toi, environ'))),
        h('span', {}, h('strong', {}, metres(x.r.gain)), h('small', {}, T('omhoog', 'up', 'bergauf', 'de montée'))),
        h('span', {}, h('strong', {}, `${fmt.km(x.r.total)} km`), h('small', {}, x.r.loop ? T('een ronde', 'a lap', 'eine Runde', 'un tour') : T('heen', 'one way',
          'hin', 'aller simple')))),
      h('div', { class: 'row' }, level(x), x.r.steep > 0 && h('span', {}, T(`steilste stuk ${Math.round(x.r.steep)}%`, `steepest part ${Math.round(x.r.steep)}%`,
        `steilstes Stück ${Math.round(x.r.steep)}%`, `passage le plus raide ${Math.round(x.r.steep)}%`))),
      h('div', { class: 'way' }, !x.r.flat && slopeLine(shapeOf(x.r), x.r.total), mapOf(x.r, x.r.trace)),
      !x.fresh && h('p', {}, x.best ? T(`✓ Gereden, je beste ${x.r.loop ? 'ronde' : 'tijd'}: ${fmt.time(x.best)}`,
        `✓ Ridden, your best ${x.r.loop ? 'lap' : 'time'}: ${fmt.time(x.best)}`,
        `✓ Gefahren, deine beste ${x.r.loop ? 'Runde' : 'Zeit'}: ${fmt.time(x.best)}`,
        `✓ Roulé, ton meilleur ${x.r.loop ? 'tour' : 'temps'} : ${fmt.time(x.best)}`) : ridden(x)),
      btn(T('Kies deze route', 'Pick this route', 'Diese Strecke wählen', 'Choisir ce parcours'), () => take(x), { cls: 'go wide big' })));
  };
  function show(id) {
    Object.assign(s, { on: id, open: true, menu: '' });
    mark();
    if (s.view === 'world') globe.show({ on: id });
  }
  const mark = () => {
    for (const e of main.querySelectorAll('[data-id]')) e.classList.toggle('on', e.dataset.id === s.on);
    drawSide();
    cover();
  };
  // What lies under the choices of the bar, or on a small screen under the route shown, is out of reach until they are gone.
  const wide = matchMedia('(min-width: 900px)'), over = () => (s.menu ? 'menu' : s.open && !wide.matches && ['photos', 'world'].includes(s.view) ? 'one' : '');
  const cover = () => {
    const what = over(), under = { menu: [tabs, main], one: [tabs, bar, scroll, main.querySelector('.globe')] }[what] || [];
    for (const e of [tabs, bar, main, scroll, main.querySelector('.globe')]) if (e) e.inert = under.includes(e);
    veil.hidden = !what;
    veil.classList.toggle('clear', what === 'menu');
  };
  const veil = h('div', { class: 'veil', hidden: true, onclick: () => { Object.assign(s, { open: false, menu: '' }); drawAsks(); mark(); } });

  // ---------- what is asked for ----------

  const count = more => fitting(list, { ...s.ask, ...more }).length;
  const MENUS = {
    time: [T('Tijd', 'Time', 'Zeit', 'Temps'), [...TIMES, MORE].map(m => [m, upTo(m)])], hard: [T('Zwaarte', 'How hard', 'Schwierigkeit', 'Difficulté'),
      HARD.map(k => [k, names.hard[k], `hard-${k}`])],
    kind: [T('Soort', 'Kind', 'Art', 'Genre'), KINDS.map(k => [k, names.kind[k]])], mood: [T('Sfeer', 'Mood', 'Stimmung', 'Ambiance'),
      MOODS.map(k => [k, names.mood[k]])],
  };
  const bar = h('div', { class: 'asks' });
  const ask = more => { Object.assign(s.ask, more); s.menu = ''; draw(true); bar.firstChild.scrollLeft = 0; };
  const open = (key, e) => {
    s.menu = s.menu === key ? '' : key;
    const at = e.currentTarget.getBoundingClientRect(), box = bar.getBoundingClientRect();
    drawAsks(Math.max(8, Math.min(at.left - box.left, box.width - 262)));
    if (e.detail === 0) bar.querySelector('.menu button:not(:disabled)')?.focus(); // by keyboard
  };
  const opens = (key, text, on, ic = 'open') => h('button', { type: 'button', class: 'ask-for' + (on ? ' on' : ''), 'aria-haspopup': 'true',
    'aria-expanded': String(s.menu === key), onclick: e => open(key, e) },
    ic !== 'open' && icon(ic), text, ic === 'open' && icon(ic));
  const flag = (key, text, ic) => h('button', { type: 'button', class: 'ask-for', 'aria-pressed': String(!!s.ask[key]), onclick: () => ask({ [key]: s.ask[key] ? null : true }) },
    ic && icon(ic), text, h('small', {}, list.filter(x => fitting([x], { [key]: true }).length).length));
  function drawAsks(left = 0) {
    const n = shown().length, menu = MENUS[s.menu];
    const row = bar.firstChild?.scrollLeft || 0;
    bar.classList.toggle('some', asks());
    fill(bar, h('div', { class: 'ask-row' }, flag('like', T('Favorieten', 'Favourites', 'Favoriten', 'Favoris'),
      'heart'), flag('fresh', T('Nog niet gereden', 'Not ridden yet', 'Noch nicht gefahren', 'Pas encore roulé')),
      Object.entries(MENUS).map(([k, [text, all]]) => opens(k, all.find(o => o[0] === s.ask[k])?.[1] || text, s.ask[k] != null)),
      h('span', { class: 'fits', role: 'status' }, T(`${n} van ${list.length}`, `${n} of ${list.length}`, `${n} von ${list.length}`, `${n} sur ${list.length}`)),
      asks() && h('button', { type: 'button', class: 'ask-for clear', onclick: () => { s.ask = {}; ask({}); } },
        T('Wis alles', 'Clear all', 'Alles zurücksetzen', 'Tout effacer')),
      opens('sort', names.sort[s.by], false, 'sort')),
    s.menu && h('div', { class: 'menu', role: 'radiogroup', 'aria-label': s.menu === 'sort' ? T('Volgorde', 'Order', 'Reihenfolge', 'Ordre')
      : menu[0], style: { left: `${left}px` } },
      s.menu === 'sort' ? SORTS.map(k => option(names.sort[k], s.by === k, () => { s.by = k; keep(); ask({}); }))
        : [option(T('Alles', 'All', 'Alle', 'Tout'), s.ask[s.menu] == null, () => ask({ [s.menu]: null }), count({ [s.menu]: null })),
          ...menu[1].map(([v, text, tone]) => option(text, s.ask[s.menu] === v, () => ask({ [s.menu]: v }), count({ [s.menu]: v }), tone))]));
    bar.firstChild.scrollLeft = row;
    cover();
  }
  const option = (text, on, pick, n, tone) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(on), disabled: n === 0, onclick: pick },
    tone && h('i', { class: tone }), h('span', { class: 'grow' }, text), n != null && h('small', {}, n));

  // Nothing fits: the one thing asked for without which most do.
  const none = () => {
    const [k, n] = Object.keys(s.ask).filter(q => s.ask[q] != null).map(q => [q, count({ [q]: null })]).sort((a, b) => b[1] - a[1])[0];
    const text = { like: T('Favorieten', 'Favourites', 'Favoriten', 'Favoris'), fresh: T('Nog niet gereden', 'Not ridden yet',
      'Noch nicht gefahren', 'Pas encore roulé') }[k]
      || MENUS[k][1].find(o => o[0] === s.ask[k])[1];
    return h('div', { class: 'none' }, h('p', {}, h('b', {}, T('Geen route past bij deze keuze.', 'No route fits this choice.',
      'Keine Strecke passt zu dieser Auswahl.', 'Aucun parcours ne correspond à ce choix.'))),
      btn(T(`Zonder ‘${text}’: ${n} routes`, `Without ‘${text}’: ${n} routes`, `Ohne „${text}“: ${n} Strecken`, `Sans « ${text} » : ${n} parcours`),
        () => ask({ [k]: null })));
  };

  // ---------- the views ----------

  const main = h('div', { class: 'routes-main' }), scroll = h('div', { class: 'routes-list' });
  const credit = text => h('p', { class: 'hint credits' }, text);
  function drawTonight() {
    const why = WHY();
    fill(main, h('div', { class: 'tonight' },
      h('div', { class: 'ask-time' }, h('h3', {}, T('Hoeveel tijd heb je?', 'How much time do you have?', 'Wie viel Zeit hast du?', 'Combien de temps as-tu ?')),
        choice(T('Hoeveel tijd heb je?', 'How much time do you have?', 'Wie viel Zeit hast du?', 'Combien de temps as-tu ?'),
          [30, 45, 60, 90, MORE].map(m => [m, m === MORE ? T('2 uur of meer', '2 hours or more', '2 Stunden oder mehr', '2 heures ou plus') : hours(m)]),
          s.time, m => { Object.assign(s, { time: m, turn: 0 }); draw(); })),
      h('div', { class: 'three-cards' }, tonight(list, s.time, s.turn).map(({ x, why: w, laps }) => h('article', { class: 'route-card large' },
        scene(x, h('span', { class: 'tag' }, why[w])),
        h('div', { class: 'body' }, h('h3', {}, x.r.name), h('p', {}, `${land(landOf(x.r))}. ${hintOf(x.r)}.`),
          h('div', { class: 'row nums' }, h('strong', {}, laps > 1 ? T(`${laps} ronden, ${about(laps * x.min)}`, `${laps} laps, ${about(laps * x.min)}`,
            `${laps} Runden, ${about(laps * x.min)}`, `${laps} tours, ${about(laps * x.min)}`) : about(x.min)),
            h('strong', {}, metres(x.r.gain)), level(x)),
          btn(T('Kies deze route', 'Pick this route', 'Diese Strecke wählen', 'Choisir ce parcours'),
            () => take(x), { cls: 'go wide', 'aria-label': T(`Kies ${x.r.name}`, `Pick ${x.r.name}`, `${x.r.name} wählen`, `Choisir ${x.r.name}`) }))))),
      h('div', { class: 'row' }, btn(T('Drie andere', 'Three others', 'Drei andere', 'Trois autres'), () => { s.turn++; draw(); }, { ic: 'dice' }),
        btn(T(`Alle ${list.length} routes`, `All ${list.length} routes`, `Alle ${list.length} Strecken`, `Les ${list.length} parcours`),
          () => { s.view = 'photos'; s.ask = {}; keep(); draw(true); }))));
  }
  function drawPhotos() {
    const all = shown();
    fill(scroll, all.length ? all.map(card) : none(), credit('Routes: © OpenStreetMap'));
    fill(main, scroll, side);
  }
  function drawWorld() {
    const all = shown(), lit = asks() ? new Set(all.map(x => x.id)) : null, been = new Set(list.filter(x => !x.fresh).map(x => landOf(x.r)));
    // A dot of more than one brings the globe there; where it is as close as it goes for those, the next of them shows.
    // It begins at the chosen route, and turns to a part of the world no closer than its countries still show round one.
    const first = !globe;
    globe ||= new Globe(ids => {
      if (ids.length > 1 && globe.turnTo(ids.map(find))) return;
      show(ids[(ids.indexOf(s.on) + 1) % ids.length]);
    }, () => { if (s.view === 'world' && inSight().map(x => x.id).join() !== lines) { drawLines(); mark(); scroll.scrollTop = 0; } });
    if (first) globe.at = find(s.on).r.at;
    const zoom = (text, ic, k) => btn(text, () => globe.turn(globe.at, globe.zoom * k), { ic, bare: true }), part = p => all.filter(x => x.part === p);
    fill(main, h('div', { class: 'globe' }, globe.c, been.size > 0 && h('p', { class: 'been' }, h('i'), T(`Al gereden in ${been.size} ${been.size === 1 ? 'land' : 'landen'}`,
      `Ridden in ${been.size} ${been.size === 1 ? 'country' : 'countries'}`,
      `Schon gefahren in ${been.size} ${been.size === 1 ? 'Land' : 'Ländern'}`, `Déjà roulé dans ${been.size} pays`)),
    h('div', { class: 'zoom' }, zoom(T('Dichterbij', 'Closer', 'Näher', 'Plus près'), 'plus', 1.8), zoom(T('Verder weg', 'Further away', 'Weiter weg', 'Plus loin'),
      'minus', 1 / 1.8)),
    h('div', { class: 'ask-row' }, PARTS.filter(p => part(p).length).map(p => h('button', { type: 'button', class: 'ask-for',
      onclick: () => globe.turnTo(part(p), 60) }, names.part[p], h('small', {}, part(p).length))))),
    h('div', { class: 'world-side' }, side, scroll));
    globe.show({ list, lit, on: s.on, rode: been });
    drawLines();
  }
  // The list beside the globe: the routes in sight on it, new once the globe rests.
  let lines = '';
  const inSight = () => { const seen = new Set(globe.seen); return shown().filter(x => seen.has(x.id)); };
  function drawLines() {
    const all = inSight();
    lines = all.map(x => x.id).join();
    fill(scroll, all.length ? all.map(line) : !shown().length ? none() : h('div', { class: 'none' },
      h('p', {}, h('b', {}, T('Geen route op dit stuk van de kaart.', 'No route on this part of the map.',
        'Keine Strecke in diesem Teil der Karte.', 'Aucun parcours sur cette partie de la carte.'))),
      btn(T('Hele wereld', 'Whole world', 'Ganze Welt', 'Monde entier'), () => globe.turn(globe.at, 1))),
    credit(T('Routes: © OpenStreetMap. Landen: Natural Earth', 'Routes: © OpenStreetMap. Countries: Natural Earth',
      'Strecken: © OpenStreetMap. Länder: Natural Earth', 'Parcours : © OpenStreetMap. Pays : Natural Earth')));
  }

  // One's own: a GPX or FIT file, those opened before, and the open road.
  function drawOwn() {
    const mine = store.get('routes') || [];
    const row = (p, i) => {
      const r = unpack(p), trace = traceOf(p);
      return r && h('div', { class: 'list-row' }, h('button', { type: 'button', class: 'pick', onclick: async e => {
        const b = e.currentTarget, q = await heightsOf(app, p);
        if (!b.isConnected) return;
        if (q !== p) store.set('routes', mine.map(x => (x === p ? q : x)));
        shut();
        done('gpx', q);
      } }, h('span', { class: 'grow' }, h('b', { class: 'own' }, r.name), h('small', {}, `${fmt.km(r.total)} km, ${r.gain} m`)), !r.flat && profileLine(r, { small: true })),
      trace?.length >= 4 && mapOf(p, trace),
      btn(T('Verwijderen', 'Delete', 'Löschen', 'Supprimer'),
        () => { store.set('routes', mine.filter((_, k) => k !== i)); draw(); }, { ic: 'trash', bare: true, cls: 'quiet' }));
    };
    const file = h('input', { type: 'file', accept: '.gpx,.fit,application/gpx+xml,application/octet-stream', hidden: true, onchange: async () => {
      const f = file.files[0];
      // A ride of hours, each second a point, is a few MB.
      if (f.size > 20 << 20) { note(T('Dit bestand is te groot voor een route: meer dan 20 MB.', 'This file is too large for a route: over 20 MB.',
        'Diese Datei ist zu groß für eine Strecke: mehr als 20 MB.',
        'Ce fichier est trop gros pour un parcours : plus de 20 Mo.'), { kind: 'bad' }); return; }
      const bytes = new Uint8Array(await f.arrayBuffer()), g = isFit(bytes) ? parseFit(bytes) : parseGpx(new TextDecoder().decode(bytes));
      const r = build(g.name || f.name.replace(/\.(gpx|fit)$/i, ''), g.points);
      if (!r) { note(T('In dit bestand staat geen route.', 'There is no route in this file.',
        'In dieser Datei ist keine Strecke.', 'Il n’y a pas de parcours dans ce fichier.'), { kind: 'bad' }); return; }
      // Where the server builds worlds it starts at once, on the route as it
      // is kept and sent (its key is everyone's).
      const p = await heightsOf(app, pack(r));
      if (!file.isConnected) return;
      if (!p.flat && app.config.worlds) make(unpack(p)).catch(() => {});
      if (!store.set('routes', [p, ...mine].slice(0, 12))) store.set('routes', [p]);
      shut();
      done('gpx', p);
    } });
    const now = chosen === 'open';
    fill(main, h('div', { class: 'own-routes' }, file, btn(T('Open een GPX- of FIT-bestand', 'Open a GPX or FIT file',
      'GPX- oder FIT-Datei öffnen', 'Ouvrir un fichier GPX ou FIT'), () => file.click(), { ic: 'plus', cls: 'go wide' }),
      h('p', { class: 'hint' }, T('In een groep zien de anderen ook waar je route begint. Laat hem niet bij je voordeur starten. '
        + 'Hun ritten bewaren hem zonder plaatsen en zonder naam, en sturen hem zo nergens heen.',
      'In a group the others see where your route starts. Do not start it at your front door. '
        + 'Their rides keep it without places and without its name, and so send it nowhere.',
      'In einer Gruppe sehen die anderen auch, wo deine Strecke beginnt. Lass sie nicht vor deiner Haustür starten. Ihre Fahrten speichern sie ohne Orte und ohne '
        + 'Namen und senden sie so nirgendwohin.',
      'Dans un groupe, les autres voient aussi où commence ton parcours. Ne le fais pas partir de ta porte. Leurs sorties le gardent sans lieux et sans nom, et ne '
        + 'l’envoient donc nulle part.')),
      mine.map(row),
      h('div', { class: 'list-row' + (now ? ' chosen' : '') }, h('button',
        { type: 'button', class: 'pick', 'aria-current': now ? 'true' : null, onclick: () => { shut(); done('open', null); } },
        h('span', { class: 'grow' }, h('b', {}, T('Open weg', 'Open road', 'Offene Straße', 'Route ouverte')),
          h('small', {}, (now ? T('Gekozen. ', 'Chosen. ', 'Gewählt. ', 'Choisi. ')
            : '') + T('Vlak door de polder, zonder einde', 'Flat through the polder, no end',
              'Flach durch den Polder, ohne Ende', 'À plat dans le polder, sans fin')))))));
  }

  const tabs = h('div', { class: 'tabs views' });
  // top: what is shown changed, so the list begins at its top again.
  function draw(top = false) {
    const at = scroll.scrollTop;
    d.dataset.view = s.view;
    fill(tabs, choice(T('Laat zien', 'Show', 'Zeigen', 'Afficher'), VIEWS().filter(([v]) => v === 'own' || list.length), s.view, v => {
      Object.assign(s, { view: v, open: false, menu: '' });
      keep();
      draw(true);
    }));
    bar.hidden = !['photos', 'world'].includes(s.view);
    if (!bar.hidden) {
      if (!find(s.on) || (asks() && !fitting([find(s.on)], s.ask).length)) s.on = shown()[0]?.id || s.on;
      drawAsks();
    }
    ({ tonight: drawTonight, photos: drawPhotos, world: drawWorld, own: drawOwn })[s.view]();
    if (bar.hidden) cover();
    else { mark(); scroll.scrollTop = top ? 0 : at; }
  }

  // Escape and the button first close what lies over the list.
  const back = () => { if (!over()) return true; veil.click(); return false; };
  const d = sheet(T('Kies een route', 'Pick a route', 'Strecke wählen', 'Choisir un parcours'),
    (_, close) => { shut = close; return [tabs, bar, main, veil]; }, { ask: back });
  d.classList.add('routes');
  wide.addEventListener('change', cover);
  d.addEventListener('close', () => { globe?.close(); wide.removeEventListener('change', cover); });
  learn();
  draw(true);
  // The chosen one in sight, as the sheet opens.
  requestAnimationFrame(() => scroll.querySelector('[data-id].on')?.scrollIntoView({ block: 'nearest' }));
  rides.all().then(all => { rode = new Set(all.map(r => r.meta?.road).filter(Boolean)); if (rode.size && d.isConnected) { learn(); draw(); } }).catch(() => {});
}
