// The app: which screen shows, and what the room changes about it.
import { sensors } from './ble/sensors.js';
import { call } from './call.js';
import { net } from './net.js';
import { validClub } from './engine/club.js';
import { leaderOf } from './engine/group.js';
import { cheered, groupSheet, heard, hush, leadNote, shout } from './screens/coach.js';
import { home } from './screens/home.js';
import { linkSheet } from './screens/links.js';
import { askers, awaySheet, clubs, lobby, waitSheet } from './screens/lobby.js';
import { profileSheet, sensorSheet } from './screens/me.js';
import { mateScreen } from './screens/mate.js';
import { passSheet, showPass } from './screens/pass.js';
import { rideScreen } from './screens/ride.js';
import { list, summary } from './screens/rides.js';
import { Session, keep, learn, myFtp, profile, unbook } from './session.js';
import { Recorder } from './engine/recorder.js';
import { me, saveMe, store } from './store.js';
import { cue } from './sound.js';
import { claim } from './strava.js';
import { T, btn, h, lang, note, placeNote, relive, sheet } from './ui.js';
import { APP, HOME, api, outdated } from './where.js';

export const app = { screen: '', session: null, config: { offline: true }, roads: [], go, start, ride, finish, open, refresh: () => shown?.refresh?.() };
const root = document.getElementById('app');
const SCREENS = { home, lobby, ride: rideScreen, summary, rides: list, mate: mateScreen };
let shown = null;

// Every screen is made afresh: {el, refresh?, close?}.
function go(name, arg, { push = true } = {}) {
  shown?.close?.();
  document.querySelectorAll('dialog').forEach(d => d.close());
  app.screen = name;
  app.arg = arg;
  document.body.dataset.screen = name;
  shown = SCREENS[name](app, arg);
  root.replaceChildren(shown.el);
  root.scrollTop = 0;
  placeNote();
  const url = net.path();
  const path = app.config.offline ? location.href : url; // a second screen's key not in the address (net.paired)
  if (push && (history.state?.screen !== name || location.pathname !== url)) history.pushState({ screen: name }, '', path);
}

addEventListener('popstate', () => {
  if (document.querySelector('dialog[open]')) {
    document.querySelectorAll('dialog').forEach(d => d.close());
    history.pushState({ screen: app.screen }, '');
  } else if (app.screen === 'ride') {
    history.pushState({ screen: 'ride' }, '');
    shown.leave();
  } else if (app.screen === 'lobby') {
    if (call.in) history.pushState({ screen: 'lobby' }, '', net.path()); // asked first: still here
    leaveRoom();
  } else if (app.screen === 'summary' && app.arg?.fresh && net.room) {
    go('lobby', null, { push: false }); // as its Back: to the group and the call, not home with them unseen
  } else if (app.screen === 'mate') {
    net.drop();
    go('home', null, { push: false });
  } else {
    go('home', null, { push: false });
  }
});

// Out of the group. In the call, asked first: that ends with it.
export function leaveRoom() {
  const out = () => { call.hangup(false); net.leave(); go('home'); };
  if (!call.in) { out(); return; }
  sheet(T('Groep verlaten?', 'Leave the group?', 'Gruppe verlassen?', 'Quitter le groupe ?'), (_, close) => [
    h('p', {}, T('Je gaat dan ook uit het gesprek.', 'You then leave the call too.', 'Du verlässt dann auch das Gespräch.', 'Tu quittes alors aussi l’appel.')),
    btn(T('Blijf in de groep en het gesprek', 'Stay in the group and the call', 'In der Gruppe und im Gespräch bleiben', 'Rester dans le groupe et l’appel'),
      close, { cls: 'wide big' }),
    btn(T('Verlaat de groep en het gesprek', 'Leave the group and the call', 'Gruppe und Gespräch verlassen', 'Quitter le groupe et l’appel'),
      () => { close(); out(); }, { cls: 'go wide big' }),
  ]);
}

// The house rules, block and report: at first tap.
export const safety = then => import('./screens/safety.js').then(then,
  () => note(T('Geen verbinding.', 'No connection.', 'Keine Verbindung.', 'Pas de connexion.'), { kind: 'bad' }));

// Into a room ('' makes one), after the first questions about the rider.
async function open(code) {
  if (app.config.offline && !(await reach())) {
    note(app.config.old ? T('Deze app is te oud voor de server. Zet de nieuwe erop; alleen rijden kan wel.',
      'This app is too old for the server. Install the new one; riding alone does work.',
      'Diese App ist zu alt für den Server. Installiere die neue; allein fahren geht.',
      'Cette application est trop ancienne pour le serveur. Installe la nouvelle ; rouler seul marche toujours.')
      : HOME ? T('De server is niet bereikbaar. Alleen rijden kan wel.', 'The server cannot be reached. Riding alone does work.',
        'Der Server ist nicht erreichbar. Allein fahren geht.', 'Le serveur est injoignable. Rouler seul marche toujours.')
        : T('Deze versie van de app heeft geen server: alleen rijden kan wel.', 'This version of the app has no server: riding alone does work.',
          'Diese Version der App hat keinen Server: Allein fahren geht.',
          'Cette version de l’application n’a pas de serveur : rouler seul marche.'), { ms: 5000, kind: 'bad' });
    return;
  }
  if (!me.name) { profileSheet(app, { first: true, then: () => open(code) }); return; }
  if (!store.get('rules')) { safety(m => m.agreeSheet(() => open(code))); return; }
  note(T('Verbinden…', 'Connecting…', 'Verbinden…', 'Connexion…'), { ms: 8000 });
  net.join(code, profile());
}

// A ride alone, or the one the room has started. Who leads it without a
// trainer coaches from the side (app.sideline): no place on the road at
// 0 W, but everyone's numbers. Only as it starts from the lobby: back after
// a reload the trainer has yet to come back. A trainer in the lobby puts
// them on the road again (onRoad); on the bike a button does (ride.js).
// One still connecting, or asleep until pedalled, is a trainer: who leads
// with it rides, and the game log has them from the start (docs/server.md,
// "Game log").
// explorer: of who explores (engine/explore.js), whose road the route then is.
function start(solo, plan, route, explorer) {
  const r = net.room;
  if (!solo && r && was?.phase === 'lobby' && !sensors.paired && leaderOf(r) === net.you && !r.riders.find(x => x.id === net.you)?.watch
    && r.riders.filter(x => x.watch).length < (app.config.watchers || 4)) {
    app.sideline = true;
    net.look(true);
    net.profile(profile());
  }
  app.session?.end();
  app.session = new Session({ solo, plan, route, explorer });
  go('ride');
  wake();
}

// The ride the room has started. Where the group explores its roads come first: until then the lobby says so (app.loads), and the
// others wait for me; where they do not come its button asks again.
let asked = 0; // for which ride they were
async function ride(again = false) {
  const r = net.room, { plan, ride: n } = r;
  if (plan.mode !== 'explore') { start(false, plan, net.road(plan)); return; }
  if (app.loads || (asked === n && !again)) return;
  asked = n;
  app.loads = true;
  const list = () => (net.room?.ride === n ? net.room.way : null), here = () => net.room?.ride === n && net.room.phase === 'ride' && !app.session;
  try {
    const { together } = await import('./screens/start.js'), { from, explorer } = await together(app, plan, list);
    app.loads = false;
    if (!here()) return;
    start(false, { ...plan, route: from, finish: undefined }, explorer.route, explorer);
    was = { ride: n, phase: 'ride' };
  } catch (e) {
    console.warn('explore:', e);
    app.loads = false;
    if (here()) {
      note(T('De wegen laden nu niet. Probeer het zo nog eens.', 'The roads do not load now. Try again in a moment.',
        'Die Straßen laden gerade nicht. Versuch es gleich noch einmal.', 'Les routes ne se chargent pas pour l’instant. Réessaie dans un moment.'), { kind: 'bad' });
    }
  }
  shown?.refresh?.();
}

// why: what ended it, when that was not me: the results say it, where a
// note would lie over them; else a note says it. drop: the rider deleted the
// ride; it goes where one too short to keep goes.
async function finish({ why = '', drop = false } = {}) {
  const s = app.session;
  const watched = s.watching; // as in the ride, before onRoad changes the room's state
  app.session = null;
  if (onRoad() && net.room) net.profile(profile()); // a trainer came during the ride: the next one they ride
  lock?.release().catch(() => {});
  lock = null;
  const ride = await s.end(drop).catch(() => null);
  if (ride) await relearn();
  hush();
  // My ride in a few numbers, for the group's overview after it.
  if (ride && s.sum && net.room) net.send({ t: 'sum', s: s.sum });
  if (ride && s.solo && app.config.games) s.logSolo(ride);
  if (ride) go('summary', { ride, fresh: true, why, undo: () => s.unbook() });
  else if (watched) {
    // Who watched has nothing to save: the group after the ride instead, if it is still there.
    if (why) note(why);
    go(net.room ? 'lobby' : 'home');
    if (net.room && net.room.phase !== 'ride') groupSheet(true);
  } else {
    note(drop ? T('De rit is verwijderd.', 'The ride is deleted.', 'Die Fahrt ist gelöscht.', 'La sortie est supprimée.')
      : T('Te kort om te bewaren.', 'Too short to save.', 'Zu kurz zum Speichern.', 'Trop court pour être enregistré.'));
    go(net.room ? 'lobby' : 'home');
  }
}

// ---------- the room ----------

let rejoined = false; // the first state after a join says which ride runs
net.on('joined', () => {
  document.getElementById('note').classList.remove('show');
  if (net.mate) { go('mate'); return; }
  call.joined();
  net.profile(profile()); // a trainer may have come on meanwhile
  rejoined = true;
  if (app.session && !app.session.solo) cue('back');
  if (app.screen !== 'ride' && app.screen !== 'summary') go('lobby');
});
// My name, away: perhaps me, on a screen that is gone. Asked before I am in.
net.on('away', m => { document.getElementById('note').classList.remove('show'); awaySheet('', m.away, ''); });
net.on('wait', m => waitSheet(m.name));
let was = null;
net.on('room', () => {
  // Whom I blocked has a name on their own sheet alone.
  for (const p of net.room.riders) if (p.blocked) Object.assign(p, { real: p.name, name: T('Geblokkeerd', 'Blocked', 'Blockiert', 'Bloqué') });
  if (net.mate) { shown?.refresh?.(); return; } // a second screen rides nothing itself
  const r = net.room;
  call.state(r);
  if (rejoined) {
    rejoined = false;
    const s = app.session;
    // A server that started anew has our club again, but not our ride (it
    // counts them from 1): who rides goes on alone.
    if (s && !s.solo && !net.watch && r.ride < s.rideNo) {
      s.alone();
      net.leave();
      call.hangup(false);
      note(T('De server is opnieuw gestart en kent deze rit niet meer. Je rijdt alleen verder, je rit loopt door.',
        'The server restarted and no longer knows this ride. You ride on alone, and your ride goes on.',
        'Der Server wurde neu gestartet und kennt diese Fahrt nicht mehr. Du fährst allein weiter, deine Fahrt läuft weiter.',
        'Le serveur a redémarré et ne connaît plus cette sortie. Tu continues seul, et ta sortie se poursuit.'), { ms: 10000, kind: 'bad' });
      shown?.refresh?.();
      return;
    }
    // Back in another place: mine was freed meanwhile, or taken up on
    // another screen. My roles come along, from the server.
    if (s && !s.solo && s.you !== net.you) {
      s.you = net.you;
      note(T('Je plek was intussen vrijgegeven. Je rijdt verder als nieuwe rijder.', 'Your place was freed meanwhile. You ride on as a new rider.',
        'Dein Platz wurde inzwischen freigegeben. Du fährst als neuer Fahrer weiter.',
        'Ta place a été libérée entre-temps. Tu continues comme nouveau cycliste.'), { ms: 8000 });
    }
    s?.resend();
  }
  const riding = r.phase === 'ride';
  if (riding && !app.session && (was?.ride !== r.ride || was?.phase !== 'ride') && sameRoute(r)) {
    ride();
  } else if (!riding && app.session && !app.session.solo) {
    finish({ why: T('De rit is gestopt.', 'The ride has ended.', 'Die Fahrt ist beendet.', 'La sortie est terminée.') });
  }
  if (!riding || app.session) was = { ride: r.ride, phase: r.phase };
  // A club's room: its own address, and on the home screen next time.
  if (r.club) {
    if (location.pathname !== net.path() && !app.config.offline) history.replaceState(history.state, '', net.path());
    clubs.keep(r);
  }
  showPass(app, r);
  askers(r, app.screen === 'ride');
  leadNote(r);
  shown?.refresh?.();
  relive();
});
// The route comes in a message of its own, before or after the state.
const sameRoute = r => !r.routeV || r.routeV === net.routeV;
net.on('route', () => {
  if (!net.mate && net.room?.phase === 'ride' && !app.session && was?.ride !== net.room.ride) {
    ride();
    if (app.session) was = { ride: net.room.ride, phase: 'ride' };
  }
  shown?.refresh?.();
});
net.on('rtc', m => call.rtc(m));
// On the road the nearest change: who calls whom is looked at again.
net.on('pack', () => { if (!net.mate && net.room?.phase === 'ride') call.state(net.room); });
// Words: the coach's big on the screen, the riders' small; a thumbs-up.
net.on('say', shout);
net.on('chat', heard);
net.on('cheer', cheered);
// From my second screen: the call, here.
net.on('remote', ({ op }) => {
  if (op === 'call') {
    if (!call.in && call.supported()) call.join();
  } else if (op === 'hangup') call.hangup();
  else if (call.in && !call.busy) call.toggle(op);
  shown?.refresh?.();
});
// No, from the room, for one who stays in it.
net.on('no', m => (m.code === 'unpaid' ? passSheet(app) : note({
  pass: T('Deze groepspas telt hier niet (meer).', 'This group pass does not count here (any more).',
    'Dieser Gruppenpass gilt hier nicht (mehr).', 'Ce pass de groupe n’est pas (ou plus) valable ici.'),
  taken: T('Die naam is al in gebruik, of kan niet. Kies een andere.', 'That name is taken, or cannot be. Pick another.',
    'Dieser Name ist schon vergeben oder geht nicht. Wähle einen anderen.', 'Ce nom est déjà pris, ou impossible. Choisis-en un autre.'),
  clubs: T('Er kan nu geen clublink meer bij: deze server heeft er genoeg, of er zijn er al veel van jouw netwerk.',
    'No more club links can be made now: this server has enough, or many came from your network already.',
    'Es passt gerade kein Clublink mehr dazu: Dieser Server hat genug, oder es kommen schon viele aus deinem Netzwerk.',
    'Impossible de créer un lien de club de plus : ce serveur en a assez, ou beaucoup viennent déjà de ton réseau.'),
  unknown: T('Die groep bestaat niet (meer). Kijk de code na.', 'That group does not exist (any more). Check the code.',
    'Diese Gruppe gibt es nicht (mehr). Prüfe den Code.', 'Ce groupe n’existe pas (ou plus). Vérifie le code.'),
  chain: T('Dat kan niet: die groep rijdt zelf al mee met een andere, of er rijdt een groep met jullie mee.',
    'That cannot be: that group already rides along with another, or a group rides along with yours.',
    'Das geht nicht: Diese Gruppe fährt selbst schon mit einer anderen mit, oder eine Gruppe fährt mit euch mit.',
    'Impossible : ce groupe roule déjà avec un autre, ou un groupe roule avec le vôtre.'),
  slow: T('Te veel verkeerde codes. Wacht even.', 'Too many wrong codes. Wait a while.',
    'Zu viele falsche Codes. Warte etwas.', 'Trop de mauvais codes. Attends un peu.'),
  locked: T('Die groep is op slot: er kan geen groep meer meerijden.', 'That group is locked: no more groups can ride along.',
    'Diese Gruppe ist gesperrt: Es kann keine Gruppe mehr mitfahren.', 'Ce groupe est verrouillé : plus aucun groupe ne peut s’y joindre.'),
  full: T('Met die groep rijden al vier groepen mee: meer kan niet.', 'Four groups already ride along with that group: no more can.',
    'Mit dieser Gruppe fahren schon vier Gruppen mit: Mehr geht nicht.', 'Quatre groupes roulent déjà avec ce groupe : pas un de plus.'),
  refused: T('Die groep heeft jullie losgelaten: meerijden kan pas een volgende keer weer.', 'That group let you go: you can ride along again another time.',
    'Diese Gruppe hat euch losgelassen: Mitfahren geht erst ein andermal wieder.',
    'Ce groupe vous a lâchés : vous pourrez rouler avec lui une autre fois.'),
  dropped: T('De groep waarmee jullie meereden, heeft jullie losgelaten: jullie rijden weer op jezelf.', 'The group you rode along with let you go: you ride on your own again.',
    'Die Gruppe, mit der ihr mitgefahren seid, hat euch losgelassen: Ihr fahrt wieder für euch.',
    'Le groupe avec lequel vous rouliez vous a lâchés : vous roulez de nouveau de votre côté.'),
  talk: T('Even rustig: je stuurt veel berichten achter elkaar. Over een paar tellen kan het weer.', 'Easy: you send many messages in a row. In a few seconds you can again.',
    'Ruhig Blut: Du schickst viele Nachrichten hintereinander. In ein paar Sekunden geht es wieder.',
    'Doucement : tu envoies beaucoup de messages à la suite. Réessaie dans quelques secondes.'),
}[m.code] || m.code, { ms: 6000, kind: 'bad' })));
net.on('lost', () => {
  if (app.session) cue('lost');
  note(T('Verbinding weg. Fiets door, we verbinden opnieuw.', 'Connection lost. Keep riding, reconnecting.',
    'Verbindung weg. Fahr weiter, wir verbinden neu.', 'Connexion perdue. Continue à rouler, on se reconnecte.'), { ms: 6000, kind: 'bad' });
});
net.on('error', ({ code, was: inRoom, away, room, max, watch }) => {
  document.querySelectorAll('dialog').forEach(d => d.close()); // waiting for a yes, too
  // The group we were in is no more, as after a restart of the server: who
  // rides goes on alone.
  const s = app.session, on = code === 'unknown' && s && !s.solo && !s.watching;
  if (on) s.alone();
  note({
    unknown: on ? T('De groep is er niet meer op de server. Je rijdt alleen verder, je rit loopt door.',
      'The group is no longer on the server. You ride on alone, and your ride goes on.',
      'Die Gruppe gibt es auf dem Server nicht mehr. Du fährst allein weiter, deine Fahrt läuft weiter.',
      'Le groupe n’est plus sur le serveur. Tu continues seul, et ta sortie se poursuit.')
      : inRoom ? T('De groep is er niet meer op de server. Begin een nieuwe.', 'The group is no longer on the server. Start a new one.',
        'Die Gruppe gibt es auf dem Server nicht mehr. Starte eine neue.', 'Le groupe n’est plus sur le serveur. Commences-en un nouveau.')
      : validClub(room) ? T(`De club ${room} is er niet (meer) op deze server. Wie hem maakte, kan hem opnieuw maken.`,
        `The club ${room} is not on this server (any more). Whoever made it can make it again.`,
        `Den Club ${room} gibt es auf diesem Server nicht (mehr). Wer ihn angelegt hat, kann ihn neu anlegen.`,
        `Le club ${room} n’est pas (ou plus) sur ce serveur. Son créateur peut le refaire.`)
      : T('Deze code bestaat niet (meer). Vraag je groep om een nieuwe.', 'That code does not exist (any more). Ask your group for a new one.',
        'Diesen Code gibt es nicht (mehr). Bitte deine Gruppe um einen neuen.',
        'Ce code n’existe pas (ou plus). Demande un nouveau code à ton groupe.'),
    full: room ? T(`De groep is vol: ${max || 16} rijders is het maximum.`, `The group is full: ${max || 16} riders is the maximum.`,
      `Die Gruppe ist voll: ${max || 16} Fahrer sind das Maximum.`, `Le groupe est complet : ${max || 16} cyclistes au maximum.`)
      : T('Er rijden nu te veel groepen op deze server. Probeer het straks weer.', 'There are too many groups on this server now. Try again later.',
        'Auf diesem Server fahren gerade zu viele Gruppen. Versuch es später noch einmal.',
        'Il y a trop de groupes sur ce serveur en ce moment. Réessaie plus tard.'),
    rooms: T('Je opende al een paar groepen die er nog zijn. Doe mee met een daarvan, of probeer het over een kwartier weer.',
      'You opened a few groups that are still there. Join one of them, or try again in a quarter of an hour.',
      'Du hast schon ein paar Gruppen eröffnet, die es noch gibt. Mach bei einer davon mit, oder versuch es in einer Viertelstunde noch einmal.',
      'Tu as déjà ouvert quelques groupes qui existent encore. Rejoins l’un d’eux, ou réessaie dans un quart d’heure.'),
    locked: T('De groep is op slot: er kan niemand nieuw bij.', 'The group is locked: nobody new can join.',
      'Die Gruppe ist gesperrt: Neue können nicht dazu.', 'Le groupe est verrouillé : personne de nouveau ne peut entrer.'),
    slow: T('Te vaak een verkeerde code. Probeer het over 10 minuten weer.', 'Too many wrong codes. Try again in 10 minutes.',
      'Zu oft ein falscher Code. Versuch es in 10 Minuten noch einmal.', 'Trop de mauvais codes. Réessaie dans 10 minutes.'),
    elsewhere: T('Je rijdt nu mee op een ander scherm.', 'You joined on another screen.',
      'Du fährst jetzt auf einem anderen Bildschirm mit.', 'Tu participes maintenant sur un autre écran.'),
    out: T('Je bent uit deze groep gezet.', 'You were removed from this group.', 'Du wurdest aus dieser Gruppe entfernt.', 'Tu as été retiré de ce groupe.'),
    banned: T('Je bent hier geweerd. Alleen rijden kan wel.', 'You are banned here. Riding alone does work.',
      'Du bist hier ausgeschlossen. Allein fahren geht weiterhin.', 'Tu es exclu d’ici. Rouler seul reste possible.'),
    name: T('Die naam kan hier niet.', 'That name cannot be used here.', 'Dieser Name geht hier nicht.', 'Ce nom n’est pas possible ici.'),
    refused: T('Dat mocht niet: de host of coach zei nee, of de plek is er niet meer.', 'Not this time: the host or coach said no, or the place is gone.',
      'Diesmal nicht: Der Host oder Coach hat Nein gesagt, oder den Platz gibt es nicht mehr.',
      'Pas cette fois : l’hôte ou le coach a dit non, ou la place n’existe plus.'),
    mate: T('Die link voor je tweede scherm werkt niet meer. Vraag een nieuwe op je laptop.',
      'That link for your second screen no longer works. Ask for a new one on your laptop.',
      'Dieser Link für deinen zweiten Bildschirm funktioniert nicht mehr. Hol dir einen neuen auf deinem Laptop.',
      'Ce lien pour ton second écran ne marche plus. Demandes-en un nouveau sur ton ordinateur.'),
    gone: T('Je tweede scherm is gestopt: je ging de groep uit, of vroeg een nieuwe link.',
      'Your second screen has stopped: you left the group, or asked for a new link.',
      'Dein zweiter Bildschirm ist beendet: Du hast die Gruppe verlassen oder einen neuen Link geholt.',
      'Ton second écran s’est arrêté : tu as quitté le groupe, ou demandé un nouveau lien.'),
  }[code] || code, { ms: on ? 10000 : 6000, kind: 'bad' });
  if (inRoom) call.hangup(false);
  if (code === 'unknown') clubs.gone(room);
  if (on) shown?.refresh?.();
  else if (s && !s.solo) finish();
  else if (app.screen !== 'home') go('home');
  // Full or locked: one of those away may be me, on another screen; or
  // there is room to watch.
  if ((away.length || watch) && app.screen === 'home') awaySheet(room, away, code, watch);
});

// Who coached from the side since the start (app.sideline) is on the road
// again off the bike, in the lobby, once a trainer or power meter is
// chosen here: as at the start, one on its way counts. True when so.
function onRoad() {
  if (!app.sideline || app.session || !sensors.paired) return false;
  app.sideline = false;
  net.look(false);
  return true;
}

// What the others see of my kit: ready, and whether it is a power meter only.
let kit = '[false,false]';
sensors.resume();
sensors.watch(() => {
  const now = JSON.stringify([sensors.ready, !!profile().meter]);
  if (onRoad() || now !== kit) {
    kit = now;
    net.profile(profile()); // not only once net.room is there: that comes a moment after I am in
  }
  shown?.refresh?.();
});
call.onchange(() => shown?.refresh?.());
relearn();

export function changeMe(patch) {
  saveMe(patch);
  if (net.room) net.profile(profile());
  app.session?.renew();
  shown?.refresh?.();
  if (['ftp', 'maxhr', 'lthr', 'hzones', 'tells'].some(k => k in patch)) return relearn(); // what my rides say goes by these
}
// What my last rides say, and the FTP with it, anew.
export async function relearn() {
  const was = myFtp();
  await learn();
  if (myFtp() === was) return;
  app.session?.renew();
  shown?.refresh?.();
}

// ---------- the device ----------

let lock = null;
async function wake() {
  try { lock = await navigator.wakeLock?.request('screen'); } catch { /* the screen may sleep */ }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && app.session) wake(); });

// A new version of the server: the app is loaded again, as soon as it is
// neither in a ride nor in a room, when it comes back on the screen and every
// ten minutes. Else a tab or a home-screen app left open keeps the old one.
// Not in the apps, whose pages do not come from the server.
// mixed: the code that comes later (choice3d.js's) does not fit what is here, so this page is of before a deploy, whatever version it heard of.
// Then also from a room without a call, where a reload keeps my place; once for each version, as another load may not help.
const MIXED = 'waaier.mixed'; // in the tab: the version it was loaded again for
async function newer(mixed = false) {
  const busy = () => document.hidden || app.session || (mixed ? call.in : net.room);
  if (APP || busy() || (!mixed && !app.config.version)) return;
  try {
    const { version } = await (await fetch('/api/config', { cache: 'no-store' })).json();
    if (!version || busy() || version === (mixed ? sessionStorage.getItem(MIXED) : app.config.version)) return;
    if (mixed) sessionStorage.setItem(MIXED, version);
    location.reload();
  } catch { /* offline: the next time */ }
}
app.mixed = () => newer(true);
document.addEventListener('visibilitychange', () => newer());
setInterval(newer, 10 * 60e3);
addEventListener('beforeunload', e => { if (app.session) e.preventDefault(); });

// ---------- start ----------

document.documentElement.lang = lang();
app.sensors = () => sensorSheet(app);
app.me = () => profileSheet(app);
// Back from Strava, with its code after the #: out of the address bar at
// once, and into tokens if this device sent its state.
const strava = new URLSearchParams(location.hash.slice(1));
if (strava.has('strava')) history.replaceState(null, '', '/');
go('home', null, { push: false });
history.replaceState({ screen: 'home' }, '');
if (strava.has('strava')) {
  claim(strava).then(ok => {
    note(ok ? T('Strava is gekoppeld.', 'Strava is connected.', 'Strava ist verknüpft.', 'Strava est connecté.')
      : T('Koppelen met Strava is niet gelukt.', 'Connecting to Strava did not work.',
        'Das Verknüpfen mit Strava hat nicht geklappt.', 'La connexion à Strava n’a pas marché.'), { kind: ok ? '' : 'bad' });
    linkSheet(app, () => shown?.refresh?.());
  });
}
// #review: the dashboard of who makes the app (screens/review.js), whose code comes only then.
const review = () => {
  if (location.hash !== '#review' || app.session || net.room) return;
  import('./screens/review.js').then(m => { SCREENS.review = m.review; go('review', null, { push: false }); });
};
addEventListener('hashchange', review);
review();
fetch('routes.json').then(r => r.json()).then(list => { app.roads = list; shown?.refresh?.(); }).catch(() => {});
// What the server is and has (GET /api/config). Without an answer the app
// goes on alone, and it is asked again when the network is back, on coming
// back on the screen, and at a tap that needs the server (open). True once
// it answered. A server that no longer works with this app counts as away.
let reaching = null, arrived = false;
function reach() {
  if (!HOME) return Promise.resolve(false);
  return (reaching ??= fetch(api('/api/config'), { cache: 'no-store', signal: AbortSignal.timeout?.(10000) }).then(r => (r.ok ? r.json() : Promise.reject())).then(c => {
    const old = outdated(c.app);
    app.config = old ? { offline: true, old, ios: c.ios, android: c.android } : c;
    if (APP) delete c.google; // its street view is a page of the site (streetview.html)
    if (!old) arrive();
    shown?.refresh?.();
    return !old;
  }).catch(() => { shown?.refresh?.(); return false; }).finally(() => { reaching = null; }));
}
const again = () => { if (app.config.offline && !document.hidden) reach(); };
addEventListener('online', again);
document.addEventListener('visibilitychange', again);
reach();

// Where the address leads, once the server answers for the first time; not
// out of a ride alone, begun before it did.
function arrive() {
  if (arrived) return;
  arrived = true;
  if (app.session) return;
  // /ABCD is a room, /c/<name> a club's.
  const code = location.pathname.slice(1).toUpperCase();
  const club = /^\/c\/([a-z0-9-]{6,24})\/?$/.exec(location.pathname)?.[1];
  // #host=: the key CLUBS gives a club's host, out of the address bar. After
  // the #, so that the browser sends it to no server or proxy log; ?host= of
  // an older link works too. The next join there tries it; this device keeps
  // it for that club only once the server says it is right, so a link with a
  // made-up key changes nothing.
  const own = new URLSearchParams(location.hash.slice(1)).get('host') || new URLSearchParams(location.search).get('host');
  if (club && /^[a-z0-9]{16,64}$/i.test(own)) {
    net.own(club, own.toLowerCase());
    history.replaceState(history.state, '', location.pathname);
  }
  // The link opened where the club is open already: only the # changed.
  addEventListener('hashchange', () => { if (/[#&]host=/.test(location.hash)) location.reload(); });
  // ?mate=: this phone is the second screen of a rider on a laptop; or was,
  // in this tab, before a reload.
  const mate = new URLSearchParams(location.search).get('mate') || net.paired(club || code);
  if (/^[0-9a-f]{32}$/.test(mate) && (club || /^[A-Z]{4}$/.test(code))) { note(T('Verbinden…', 'Connecting…', 'Verbinden…', 'Connexion…'),
    { ms: 8000 }); net.pair(club || code, mate); }
  else if (club) open(club);
  else if (/^[A-Z]{4}$/.test(code)) open(code);
}
// The site stays on the device by its service worker; the apps have it in
// them, and ask to keep the rides when space runs short.
if (APP) navigator.storage?.persist?.().catch(() => {});
else if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('/sw.js').catch(() => {});

// A ride that ended with the app, not with the finish.
export function unfinished() {
  const l = store.get('live');
  return l?.rec.samples.length >= 60 && !app.session ? l : null;
}
export async function saveUnfinished(l) {
  const ride = await keep(Recorder.from(l.rec), { lead: l.lead || 0, partners: [] });
  await relearn();
  if (ride) go('summary', { ride, fresh: true, undo: () => unbook(l.booked) });
}
