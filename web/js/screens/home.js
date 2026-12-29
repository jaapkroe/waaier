// Home: a signpost on the cycle path.
import { sensors } from '../ble/sensors.js';
import { saveUnfinished, unfinished } from '../main.js';
import { net } from '../net.js';
import { myName } from '../session.js';
import { me, store } from '../store.js';
import { LANGS, T, btn, fill, fmt, h, icon, lang, sheet } from '../ui.js';
import { World } from '../view/world.js';
import { validClub } from '../engine/club.js';
import { RIDERS } from '../engine/company.js';
import { COLOURS, hexOf, looksOf, outfit, seeded } from '../engine/kit.js';
import { Beat } from '../engine/pace.js';
import { helpSheet } from './help.js';
import { linkAgain, linkSheet, linkedNames } from './links.js';
import { clubs, nextText, soloSheet, workoutSheet } from './lobby.js';
import { profileSheet } from './me.js';
import { APP, api } from '../where.js';

export function home(app) {
  const canvas = h('canvas', { class: 'scene', 'aria-hidden': 'true' });
  const foot = h('div', { class: 'home-foot' });
  const sign = (text, sub, fn, cls = '') => h('button', { type: 'button', class: 'sign ' + cls, onclick: fn }, h('b', {}, text), h('small', {}, sub));
  const el = h('section', { class: 'home' }, canvas,
    h('header', { class: 'home-head' }, h('h1', {}, mark(), 'Velovous'), h('div', { class: 'me-slot' }),
      h('p', { class: 'tagline' }, h('span', {}, T('Samen fietsen op je trainer', 'Ride your trainer together',
        'Zusammen fahren auf dem Trainer', 'Pédaler ensemble, chez soi')))),
    h('nav', { class: 'post', 'aria-label': 'Menu' },
      sign(T('Samen rijden', 'Ride together', 'Zusammen fahren', 'Rouler ensemble'),
        T('Begin een groep en deel de code', 'Start a group and share the code', 'Starte eine Gruppe und teile den Code', 'Crée et partage un groupe'),
          () => app.open(''), 'go'),
      sign(T('Meedoen', 'Join in', 'Mitmachen', 'Rejoindre'),
        T('Met de code van je groep', 'With your group’s code', 'Mit dem Code deiner Gruppe', 'Avec le code de ton groupe'),
          () => joinSheet(app, () => open, f => { relist = f; }), 'left'),
      sign(T('Alleen rijden', 'Ride alone', 'Allein fahren', 'Rouler seul'),
        T('Training of route, met computerrijders', 'Workout or route, with computer riders',
          'Training oder Strecke, mit Computerfahrern', 'Entraînement ou parcours, avec des cyclistes virtuels'), alone())),
    foot);
  // A ride alone: first the questions about you, the first time; then the
  // route or workout.
  function alone(workout) {
    const go = () => soloSheet(app, workout);
    return () => (me.name ? go() : profileSheet(app, { first: true, then: go }));
  }

  // The open rides on this server: to join without a code. They and the
  // clubs ridden with are under Meedoen: the signpost fits on the screen.
  // As they come they change only Meedoen's line, so that what has the
  // focus keeps it.
  let open = [];
  let looked = false;
  let relist = null; // the open sheet's list, filled anew as they come
  const signLine = () => {
    el.querySelector('.sign.left small').textContent = clubs.all().length || open.length ? T('Club, open rit of code', 'Club, open ride or code',
      'Club, offene Fahrt oder Code', 'Club, sortie ouverte ou code')
      : T('Met de code van je groep', 'With your group’s code', 'Mit dem Code deiner Gruppe', 'Avec le code de ton groupe');
  };
  const peek = () => fetch(api('/api/open')).then(r => (r.ok ? r.json() : [])).then(x => { open = x; signLine(); relist?.(); }).catch(() => {});
  let group = ''; // the group whose tab was closed
  const look = () => net.left().then(x => { if (x !== group) { group = x; refresh(); } });
  const every = setInterval(() => { look(); if (app.config.open) peek(); }, 20000);

  const refresh = () => {
    if (app.config.open && !looked) { looked = true; peek(); }
    // Help, the language, and the settings, behind my jersey.
    fill(el.querySelector('.me-slot'),
      btn(T('Hulp en uitleg', 'Help', 'Hilfe und Erklärung', 'Aide'), () => helpSheet(app), { ic: 'ask', bare: true, cls: 'round help' }),
      speak(),
      h('button', { type: 'button', class: 'me-btn' + (me.name ? ' named' : ''), onclick: app.me,
        'aria-label': me.name ? T(`${me.name}: instellingen`, `${me.name}: settings`, `${me.name}: Einstellungen`, `${me.name} : réglages`)
          : T('Instellingen', 'Settings', 'Einstellungen', 'Réglages') },
      me.name ? h('i', { class: 'jersey', style: { '--c': hexOf(me.color) } }) : icon('tune'), h('span', {}, me.name || T('Instellingen', 'Settings',
        'Einstellungen', 'Réglages'))));
    signLine();
    const left = unfinished();
    const t = sensors.slots.trainer || sensors.slots.meter; // pedals that measure ride too
    const linked = linkedNames();
    fill(foot,
      app.config.old && updateBoard(app),
      group && h('div', { class: 'board alert' }, h('p', {}, T(`Je zit nog in groep ${group}: je ging er niet uit. Je plek wacht nog even.`,
        `You are still in group ${group}: you did not leave it. Your place waits a while.`,
        `Du bist noch in Gruppe ${group}: Du hast sie nicht verlassen. Dein Platz wartet noch etwas.`,
        `Tu es toujours dans le groupe ${group} : tu ne l’as pas quitté. Ta place t’attend encore un peu.`)),
        h('div', { class: 'row' }, btn(T('Terug naar de groep', 'Back to the group', 'Zurück zur Gruppe', 'Retour au groupe'), () => app.open(group), { cls: 'go' }),
          btn(T('Laat maar', 'Never mind', 'Schon gut', 'Laisse tomber'), () => { net.forget(); look(); }))),
      left && h('div', { class: 'board alert' }, h('p', {},
        T(`Er staat nog een rit van ${fmt.time(left.rec.samples.length)} open.`,
        `There is an unfinished ride of ${fmt.time(left.rec.samples.length)}.`,
        `Es ist noch eine Fahrt von ${fmt.time(left.rec.samples.length)} offen.`,
        `Il reste une sortie inachevée de ${fmt.time(left.rec.samples.length)}.`)),
        h('div', { class: 'row' }, btn(T('Bewaren', 'Save', 'Speichern', 'Enregistrer'), () => saveUnfinished(left), { cls: 'go' }),
          btn(T('Weggooien', 'Discard', 'Verwerfen', 'Jeter'), () => { store.set('live', undefined); refresh(); }))),
      h('button', { type: 'button', class: 'board line trainer', onclick: app.sensors }, h('i', { class: 'lamp ' + (t?.state || (sensors.demo ? 'on' : '')) }),
        h('span', {}, t ? t.name : sensors.demo ? T('Proeftrainer', 'Demo trainer', 'Demo-Trainer', 'Home-trainer démo')
          : T('Trainer verbinden', 'Connect your trainer', 'Trainer verbinden', 'Connecter le home-trainer'))),
      // Where rides go: what is linked, or what asks to be linked again.
      h('button', { type: 'button', class: 'board line links', onclick: () => linkSheet(app, refresh) }, icon('link'),
        h('span', {}, h('b', {}, T('Apps koppelen', 'Link accounts', 'Konten verknüpfen', 'Lier des comptes')),
          linkAgain() ? h('small', {}, T('Opnieuw koppelen', 'Link again', 'Neu verknüpfen', 'Lier à nouveau'))
          : linked.length > 0 && h('small', {}, linked.length > 1 ? T(`${linked.length} gekoppeld`, `${linked.length} linked`,
            `${linked.length} verknüpft`, `${linked.length} liés`) : linked[0]))),
      h('button', { type: 'button', class: 'board line', onclick: () => workoutSheet(app, w => alone(w)()) }, icon('bars'), h('span', {},
        T('Trainingen', 'Workouts', 'Trainings', 'Entraînements'))),
      h('button', { type: 'button', class: 'board line', onclick: () => app.go('rides') }, icon('list'), h('span', {},
        T('Mijn ritten', 'My rides', 'Meine Fahrten', 'Mes sorties'))),
      // Which version this is: the server's build, or the app's, as help says it too.
      (APP || app.config).version && h('p', { class: 'version' }, `Velovous ${(APP || app.config).version}`));
  };
  // The language, NL, and at a tap a menu under it of all of them, each by
  // its own name: this screen anew, not the page, so that a trainer, the demo
  // one too, a group and a call stay as they are.
  const speak = () => {
    const name = T('Taal', 'Language', 'Sprache', 'Langue'), say = `${lang().toUpperCase()}, ${name}`;
    const pick = l => {
      store.set('lang', l);
      document.documentElement.lang = l;
      app.go(app.screen, app.arg, { push: false });
    };
    const tap = e => {
      const at = e.currentTarget.getBoundingClientRect(), now = lang();
      const d = h('dialog', { class: 'menu langs', 'aria-label': name, style: { top: `${at.bottom + 6}px`, right: `${document.documentElement.clientWidth - at.right}px` },
        onclick: x => { if (x.target === d) d.close(); }, onclose: () => { d.remove(); document.querySelector('.home .lang')?.focus(); } },
      h('div', { role: 'radiogroup', 'aria-label': name }, Object.entries(LANGS).sort(([, x], [, y]) => x.localeCompare(y)).map(([l, own]) =>
        h('button', { type: 'button', role: 'radio', lang: l, autofocus: l === now, 'aria-checked': String(l === now),
          onclick: () => { d.close(); if (l !== now) pick(l); } }, own))));
      document.body.append(d);
      d.showModal();
    };
    return h('button', { type: 'button', class: 'round lang', 'aria-label': say, title: say, 'aria-haspopup': 'dialog', onclick: tap }, lang().toUpperCase());
  };
  refresh();
  look();

  // A small group rides by, unless the person asked for less motion.
  const world = new World(canvas);
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Three of the company before me, each in a jersey of another colour.
  const friends = ['Kasia', 'Wout', 'Demi'].map((who, i) => {
    const color = (me.color + [1, 6, 4][i]) % COLOURS.length;
    return { ...RIDERS[who], who, color, kit: outfit(color, seeded(who)) };
  });
  let d = 240;
  let last = 0;
  let raf = 0;
  const beat = new Beat();
  const frame = t => {
    raf = requestAnimationFrame(frame);
    if (!beat.due(t)) return;
    const dt = last ? Math.min(0.1, (t - last) / 1000) : 0;
    last = t;
    if (!still) d += dt * 6;
    const tall = canvas.clientHeight > canvas.clientWidth;
    // The echelon: each a little behind and beside the next.
    world.draw({ route: null, d, dt: still ? 0 : dt, horizon: tall ? 0.3 : 0.36, center: tall ? 0.5 : 0.72,
      riders: [...friends, { ...looksOf(me), who: myName(), color: me.color }].map((r, i) => ({ ...r, id: i, d: d + 13 - i * 2.1, side: -0.85 + i * 0.62, color: hexOf(r.color),
        cadence: 84 + i })) });
    if (still) cancelAnimationFrame(raf);
  };
  raf = requestAnimationFrame(frame);
  return { el, refresh, close: () => { cancelAnimationFrame(raf); clearInterval(every); } };
}

// The app is older than this server works with (reach in main.js): where the new one is.
function updateBoard(app) {
  const at = /Android/.test(navigator.userAgent) ? app.config.android : app.config.ios;
  return h('div', { class: 'board alert' }, h('p', {}, T('Deze app is te oud voor de server: samen rijden kan pas met de nieuwe. Alleen rijden kan wel.',
    'This app is too old for the server: riding together takes the new one. Riding alone does work.',
    'Diese App ist zu alt für den Server: Zusammen fahren geht erst mit der neuen. Allein fahren geht.',
    'Cette application est trop ancienne pour le serveur : rouler ensemble demande la nouvelle. Rouler seul marche toujours.')),
  at && h('a', { class: 'btn go', href: at, target: '_blank', rel: 'noopener' },
    T('Haal de nieuwe app', 'Get the new app', 'Neue App holen', 'Obtenir la nouvelle application')));
}

// An open ride, said: "Sweetspot 3×10 · 3 van 16 · rijdt nu".
const openText = o => [o.workout || o.route || T('Vrij rijden', 'Free ride', 'Freies Fahren', 'Sortie libre'),
  T(`${o.riders} van ${o.max}`, `${o.riders} of ${o.max}`, `${o.riders} von ${o.max}`, `${o.riders} sur ${o.max}`),
  o.ride ? T('rijdt nu', 'riding now', 'fährt gerade', 'en route') : o.when ? nextText(o.when) : T('in de lobby', 'in the lobby',
    'in der Lobby', 'dans le salon')].join(' · ');

// The mark: four riders in an echelon.
export function mark() {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 40 32');
  s.setAttribute('class', 'mark');
  s.setAttribute('aria-hidden', 'true');
  s.innerHTML = '<path d="M5 27l5-9M13 24l5-9M21 21l5-9M29 18l5-9" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round"/>';
  return s;
}

// Join: the clubs ridden with, and when they ride next; the open rides on
// this server (rides(), filled anew by relisted); or a code.
function joinSheet(app, rides, relisted) {
  const d = sheet(T('Meedoen', 'Join in', 'Mitmachen', 'Rejoindre'), (_, close) => {
    const to = code => { close(); app.open(code); };
    const line = (ic, name, sub, code) => h('button', { type: 'button', class: 'board line club', onclick: () => to(code) }, icon(ic),
      h('span', { class: 'grow' }, h('b', {}, name), h('small', {}, sub)));
    const list = h('div', { class: 'col' });
    const relist = () => fill(list,
      clubs.all().map(c => line('flag', c.name,
        c.gone ? T('Is er niet meer op deze server', 'No longer on this server', 'Nicht mehr auf diesem Server', 'N’est plus sur ce serveur')
          : c.when ? nextText(c.when) : T('Naar de clubrit', 'To the club ride', 'Zur Clubfahrt', 'Vers la sortie du club'), c.name)),
      rides().length > 0 && h('h3', {}, T('Open ritten', 'Open rides', 'Offene Fahrten', 'Sorties ouvertes')),
      rides().map(o => line('play', o.club || (o.host ? T(`De groep van ${o.host}`, `${o.host}’s group`, `Die Gruppe von ${o.host}`, `Le groupe de ${o.host}`)
        : T('Een groep', 'A group', 'Eine Gruppe', 'Un groupe')), openText(o), o.code)));
    relist();
    relisted(relist);
    // A code of four letters, or a club's name: small letters, as it is.
    const input = h('input', { class: 'code-in', maxlength: 24, autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false',
      'aria-label': T('Code van 4 letters, of de naam van je club', '4-letter code, or your club’s name',
        'Code aus 4 Buchstaben oder der Name deines Clubs', 'Code de 4 lettres, ou le nom de ton club'), placeholder: 'ABCD',
      oninput: () => {
        const v = input.value.replace(/[^A-Za-z0-9-]/g, '');
        input.value = /^[A-Za-z]{0,4}$/.test(v) ? v.toUpperCase() : v.toLowerCase();
        input.classList.toggle('club', input.value.length > 4);
        go.disabled = !/^[A-Z]{4}$/.test(input.value) && !validClub(input.value);
      } });
    const go = h('button', { type: 'submit', class: 'btn go wide', disabled: true }, T('Naar de groep', 'To the group', 'Zur Gruppe', 'Vers le groupe'));
    const form = h('form', { onsubmit: e => { e.preventDefault(); to(input.value); } },
      h('p', {}, T('Typ de code die je van je groep kreeg, of de naam van je club.', 'Type the code your group gave you, or your club’s name.',
        'Gib den Code ein, den du von deiner Gruppe hast, oder den Namen deines Clubs.',
        'Saisis le code donné par ton groupe, ou le nom de ton club.')), input, go);
    // The keyboard would hide the list.
    if (!clubs.all().length && !rides().length) setTimeout(() => input.focus(), 50);
    return [list, form];
  });
  d.addEventListener('close', () => relisted(null));
}
