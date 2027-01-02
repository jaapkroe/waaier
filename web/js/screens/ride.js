// On the bike. Big numbers, few buttons, nothing to aim at.
import { sensors, supported } from '../ble/sensors.js';
import { call } from '../call.js';
import { Mean, leaderOf } from '../engine/group.js';
import { ALONG } from '../engine/bunch.js';
import { hexOf, looksOf } from '../engine/kit.js';
import { keepsLeft } from '../engine/lands.js';
import { lines } from '../engine/lines.js';
import { nameAt, names } from '../engine/names.js';
import { pictures, since as sinceLast } from '../engine/pace.js';
import { BIKE_LEN } from '../engine/physics.js';
import { FELT, leads, wheels } from '../engine/race.js';
import { stats } from '../engine/recorder.js';
import { heading, spot } from '../engine/route.js';
import { BACK, dragged, wideBack } from '../engine/world/camera.js';
import { skyNow, skyOf } from '../engine/sky.js';
import { afterStairs, hrZone, intervalOf, judge, length, loose, nextStep, powerMargin, remaining, stairsOf, startOf, words, zoneOf }
  from '../engine/workout.js';
import { changeMe } from '../main.js';
import { KINDS } from './me.js';
import { moments, nth, secsOf, stretch } from './moments.js';
import { net } from '../net.js';
import { fetchRoad } from '../roads.js';
import { FIELDS, computer, hud, nameShows, nextField, nextStat, setField, settle, statOf, wear } from '../hud.js';
import { GEARS, myFtp, myMaxHr, myName } from '../session.js';
import { cue } from '../sound.js';
import { me, store } from '../store.js';
import { T, ZONES, btn, fill, fmt, h, icon, inkOn, note, placeNote, sheet, stepper } from '../ui.js';
import { World3D, detail3d, load3d, textures3d, worldFor } from '../view/choice3d.js';
import { Course, windMark } from '../view/course.js';
import { Loading, bakeBar } from '../view/loading.js';
import { Meter } from '../view/meter.js';
import { Google, Street } from '../view/street.js';
import { World } from '../view/world.js';
import { riding } from '../view/rider3d.js';
import { GoalPlot, goalSheet, goalsText, wattsNow } from './goals.js';
import { cornerMap } from './map.js';
import { mapillary, mayPhoto, picture, setPicture, source } from './picture.js';
import { ask } from '../words.js';
import { keyNow, stateNow } from '../worlds.js';
import { lockToggle, seatActs, watchMe } from './lobby.js';
import { Turns, roadsOn } from './explore.js';
import { ceiling, chatBtn, coachBoard, codesSheet, modeText, ownText, riderBits, riderPast, safetyBtn, toGo, unread } from './coach.js';

const HISTORY = 120; // s of power and heart rate behind their numbers
const LOST_AGAIN = 120_000; // ms: a 3D world that loses the GPU twice within this is too much for the device

// A short history behind a number: the last HISTORY seconds, quietly.
function spark(cls) {
  const NS = 'http://www.w3.org/2000/svg';
  const el = document.createElementNS(NS, 'svg');
  for (const [k, v] of Object.entries({ class: 'spark ' + cls, viewBox: `0 0 ${HISTORY} 40`, preserveAspectRatio: 'none', 'aria-hidden': 'true' })) el.setAttribute(k, v);
  const area = document.createElementNS(NS, 'path');
  const line = document.createElementNS(NS, 'path');
  area.setAttribute('class', 'area');
  line.setAttribute('class', 'line');
  el.append(area, line);
  return {
    el,
    // values: oldest first, 0 for none; lo and hi: the range drawn.
    draw(values, lo, hi) {
      const pts = values.map((v, i) => [HISTORY - values.length + i, v > 0 ? 39 - ((Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo || 1)) * 36 : null]).filter(p => p[1] !== null);
      el.style.visibility = pts.length > 1 ? '' : 'hidden';
      if (pts.length < 2) return;
      const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x} ${y.toFixed(1)}`).join('');
      line.setAttribute('d', d);
      area.setAttribute('d', `${d}L${pts.at(-1)[0]} 40L${pts[0][0]} 40Z`);
    },
  };
}

// Whom a ride waits for before its start: who is here to ride and cannot yet,
// and the rooms that ride along with one of those (docs/server.md, "The start").
function waitText(s) {
  const r = s.room;
  if (s.solo) return T('Je start zodra de weg er is', 'You start once the road is there', 'Du startest, sobald die Straße da ist', 'Tu pars dès que la route est là');
  const who = [...r.riders.filter(x => x.on && !x.watch && !x.there).map(x => (x.id === s.you ? T('jou', 'you', 'dich', 'toi') : x.name)),
    ...(r.trail || []).filter(t => t.riders && (t.ride !== r.ride || t.loads)).map(t => t.club || T(`de groep van ${t.host || '?'}`, `${t.host || '?'}’s group`,
      `die Gruppe von ${t.host || '?'}`, `le groupe de ${t.host || '?'}`))];
  if (!who.length) return r.follows ? T(`Wachten op groep ${r.follows}`, `Waiting for group ${r.follows}`,
    `Warten auf Gruppe ${r.follows}`, `En attente du groupe ${r.follows}`) : T('Iedereen is er', 'Everyone is here', 'Alle sind da', 'Tout le monde est là');
  const last = who.length > 3 ? T(`nog ${who.length - 2}`, `${who.length - 2} more`, `${who.length - 2} weitere`, `${who.length - 2} de plus`)
    : who.at(-1), first = who.slice(0, who.length > 3 ? 2 : -1).join(', ');
  return T('Wachten op ', 'Waiting for ', 'Warten auf ', 'En attente de ') + (first ? first + T(' en ', ' and ', ' und ', ' et ') : '') + last;
}

const SET_OFF = 5; // s after the start in which who stands still may still be setting off

export function rideScreen(app) {
  const s = app.session;
  const worldEl = h('canvas', { class: 'world', 'aria-hidden': 'true' });
  const streetEl = h('canvas', { class: 'street', 'aria-hidden': 'true' });
  const frame = h('iframe', { class: 'street', title: 'Street View', tabindex: '-1' });
  const by = h('small', { class: 'by' });
  const count = h('div', { class: 'count', 'aria-live': 'assertive' });
  // Before the start: whom the ride waits for, how long at most, and for who
  // may a button not to wait; under the bar of my own 3D world while it is
  // built, and on the coach's screen.
  const [waitsFor, waitsLong] = [h('b', { 'aria-live': 'polite' }), h('small')];
  const goNow = btn(T('Start nu', 'Start now', 'Jetzt starten', 'Partir maintenant'), () => s.go(), { cls: 'go' });
  const waits = h('div', { class: 'waits', hidden: true }, h('div', {}, waitsFor, waitsLong), goNow);
  const before = h('div', { class: 'before' }, waits);
  let began = s.wait === 0;
  // One line over the road. Beside how much out of the wind, or where in an
  // echelon, a ? for what that is; the words change in place, so a tap on it is not lost.
  const hintText = new Text();
  const hint = h('div', { class: 'shelter', 'aria-live': 'off' }, hintText);
  const asks = { draft: ask('draft'), echelon: ask('echelon') };
  // The race: my place, how far the line is, a climb or sprint under way.
  // How far each of the others is, is on their tile.
  const standing = h('strong');
  const raceList = h('div', { class: 'list' });
  const wind = s.wind && windMark(s.wind); // with my place, or in the workout's line, while there is no profile to see with one
  const race = h('div', { class: 'race' }, standing, raceList, !s.workout && wind?.el);
  const faces = h('div', { class: 'faces' });
  const aim = h('div', { class: 'aim' });
  const sparks = { power: spark('s-power'), hr: spark('s-hr') };
  // The cycle computer: the numbers as chosen in the settings (hud.js); a
  // tap on one gives the next of its kind.
  const dash = h('div', { class: 'dash' });
  let fields = [], cells = [], labels = {}, called = 'none'; // called: whose name is drawn over them
  // A number that is not plain says what it is, as it comes.
  const SAYS = { wkg: () => T('W/kg: je watts gedeeld door je gewicht.', 'W/kg: your watts divided by your weight.',
    'W/kg: deine Watt geteilt durch dein Gewicht.', 'W/kg : tes watts divisés par ton poids.'),
    vam: () => T('VAM: hoeveel meter je per uur klimt, over de laatste minuut.', 'VAM: how many metres an hour you climb, over the last minute.',
      'VAM: wie viele Meter du pro Stunde kletterst, über die letzte Minute.',
      'VAM : combien de mètres tu gravis par heure, sur la dernière minute.'),
    np: () => T('NP: je vermogen over de hele rit, waarin pieken zwaarder tellen.', 'NP: your power over the whole ride, in which peaks count for more.',
      'NP: deine Leistung über die ganze Fahrt, wobei Spitzen stärker zählen.',
      'NP : ta puissance sur toute la sortie, où les pics comptent davantage.') };
  const turn = i => {
    const f = nextField(i);
    setField(i, f);
    if (SAYS[f]) note(SAYS[f]());
    refresh();
    numbers();
    cells[i].el.focus();
  };
  const dress = () => {
    const o = wear(el, (s.room?.riders.length || 0) > 1);
    called = o.names;
    if (o.look !== el.look) { el.look = o.look; course?.recolour(); }
    if (o.fields.join() === fields.join()) return o;
    [fields, labels] = [o.fields, {}];
    const behind = { ...(FIELDS()[fields[0]][3] === 'power' && { [fields[0]]: sparks.power.el }), hr: sparks.hr.el };
    cells = computer(dash, fields, aim, { tap: turn, behind });
    return o;
  };
  // The box over the profile: the workout and the goals (the plan, below).
  const planEl = h('div', { class: 'plan' });
  const acts = h('div', { class: 'acts' });
  // Who explores: which way; on a route once past its end (beyond).
  const turnsOf = () => new Turns(s, () => street?.setRoute(s.route));
  let choose = s.roams ? turnsOf() : null;
  const callEl = h('div', { class: 'callbtns' });
  // In a group the road came from the room, without what stands round it for the drawn road: that is in its own file.
  if (s.home?.lat && !s.home.around && app.roads.some(r => r.id === s.plan?.route)) fetchRoad(s.plan.route).then(p => { if (p?.around) s.home.around = p.around; });
  // What the riders' tiles say, for all of them the next with a tap on my own.
  const turnStat = () => {
    const [, name, what] = nextStat(!!s.workout);
    note(`${name}: ${what[0].toLowerCase()}${what.slice(1)}.`);
    refresh();
    numbers();
  };
  const gear = btn(T('Instellingen', 'Settings', 'Einstellungen', 'Réglages'), app.me, { ic: 'tune', bare: true, cls: 'gear-btn' });
  // The road's heights, when it has them: where I am, and what comes.
  const land = s.explorer?.graph.land || app.roads.find(r => r.id === s.plan?.route)?.land;
  s.bunch.keep = keepsLeft(land) ? -1 : 1; // the side of the road we keep to, as its country drives: 1 right, -1 left
  // The profile and the map in the corner show as much, the road around me
  // or the whole route: a tap on either changes both. A ride begins with the
  // whole route; exploring there is none.
  let zoom = s.roams ? 'near' : 'all';
  // Alone: my dot on the profile let go somewhere else (Session.jump).
  function put(d) {
    const was = s.finish > 0;
    s.jump(d);
    if (was && !s.finish) note(T('Je bent langs de weg verzet: deze rit heeft geen finish meer.', 'You were put along the road: this ride has no finish any more.',
      'Du wurdest entlang der Straße versetzt: Diese Fahrt hat kein Ziel mehr.',
      'Tu as été déplacé le long de la route : cette sortie n’a plus d’arrivée.'));
  }
  const flipZoom = () => { zoom = zoom === 'all' ? 'near' : 'all'; course?.show(zoom); corner?.show(zoom); };
  // The road on the profile and the map: the route, and past its end that with the road beyond.
  let gone = false;
  const road = () => (gone ? s.route : s.home), onIt = d => (gone || s.roams || !s.explorer ? d : Math.min(d, s.explorer.since - 1));
  const courseOf = () => (!road() || road().flat ? null
    : new Course(road(), { zoom, tap: flipZoom, finish: s.finish, land, wind: s.wind, put: s.solo && !s.roams && !gone && put }));
  let course = courseOf();
  // Zen, a rider sitting cross-legged: only the picture and the riders; all
  // else over it goes (css), and the ride goes on under it. A tap again, or
  // Escape, brings it back. Kept on the device.
  let zen = store.get('zen') === true;
  const zenBtn = btn('Zen', () => setZen(!zen), { ic: 'lotus', bare: true, cls: 'zen-btn', 'aria-pressed': String(zen),
    title: T('Zen: alleen de weg en de fietsers, verder niets', 'Zen: only the road and the riders, nothing else',
      'Zen: nur die Straße und die Fahrer, sonst nichts', 'Zen : seulement la route et les cyclistes, rien d’autre') });
  const setZen = on => { zen = on; store.set('zen', on); zenBtn.setAttribute('aria-pressed', String(on)); refresh(); };
  const calm = e => { if (e.key === 'Escape' && zen && !document.querySelector('dialog[open]')) setZen(false); };
  addEventListener('keydown', calm);
  // Top right, beside the riders' tiles, two by two (refresh): always the settings, zen and stop.
  const stopBtn = () => btn('Stop', () => stop(), { ic: 'stop', bare: true, cls: 'stop-btn' });
  const tools = h('div', { class: 'tools' }, gear, zenBtn, stopBtn());
  // The picture fills the screen; all else lies over it. Its views, from
  // near to far: in the 3D world from my bike, over its bars; the usual one;
  // and the wide one, the camera further back and higher, over who rides
  // behind me. A tap on its left half, and only on the picture, goes one
  // further out, on its right half one nearer, and past the last begins
  // again; a key goes out. Kept on the device.
  let wide = store.get('wide') === true, bars = !wide && store.get('bars') === true;
  const over = () => T('Wijd beeld, ook wie achter je rijdt', 'Wide view, also who rides behind you',
    'Weites Bild, auch wer hinter dir fährt', 'Vue large, avec ceux qui roulent derrière toi');
  let in3d = false; // the picture is the 3D world's, and I ride in it (loop)
  const nextView = out => {
    const views = [...(in3d ? ['bars'] : []), 'usual', 'wide'], now = views.indexOf(wide ? 'wide' : bars && in3d ? 'bars' : 'usual');
    const next = views.at((now + (out ? 1 : -1)) % views.length);
    [wide, bars] = [next === 'wide', next === 'bars'];
    store.set('wide', wide);
    store.set('bars', bars);
    scene.setAttribute('aria-pressed', String(wide));
    scene.setAttribute('aria-label', bars ? T('Vanaf de fiets. Tik voor het gewone beeld', 'From the bike. Tap for the usual view',
      'Vom Rad aus. Tippe für das normale Bild', 'Depuis le vélo. Touche pour la vue habituelle') : over());
    el.classList.toggle('wide', wide);
  };
  // Dragged, the 3D world's camera goes round me, or from my bike my head turns (turned: engine/world/camera.js's dragged), and stays so
  // till a tap, which then brings it back and changes no view. The arrow keys do it too, but for who explores: there they choose the way.
  // grip: where the finger is, SLIP px it may go before it drags.
  const SLIP = 8, ARROWS = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
  let turned = { turn: 0, tilt: 0 }, straighten = false, drags = false, grip = null, pulled = false;
  const pull = (dx, dy) => { turned = dragged(turned, dx, dy, scene.clientWidth, bars && in3d); straighten = false; };
  const tap = out => { if (turned.turn || turned.tilt) straighten = true; else nextView(out); };
  const drop = () => { grip = null; setTimeout(() => { pulled = false; }); }; // after the click that ends a drag
  const scene = h('div', { class: 'scene', role: 'button', tabindex: '0', 'aria-pressed': String(wide),
    'aria-label': over(), onclick: e => { if (!pulled) tap(!e.detail || e.clientX < scene.getBoundingClientRect().left + scene.clientWidth / 2); },
    onpointerdown: e => {
      if (!drags || !e.isPrimary || e.button) return;
      grip = [e.clientX, e.clientY];
      scene.setPointerCapture(e.pointerId); // also over what lies on the picture
    },
    onpointermove: e => {
      if (!grip || !e.isPrimary) return;
      const [dx, dy] = [e.clientX - grip[0], e.clientY - grip[1]];
      if (!pulled && Math.hypot(dx, dy) < SLIP) return;
      pulled = true;
      pull(dx, dy);
      grip = [e.clientX, e.clientY];
    },
    onpointerup: drop, onpointercancel: drop,
    onkeydown: e => {
      const by = drags && !choose?.shown && ARROWS[e.key];
      if (by) pull(...by.map(v => (v * scene.clientWidth) / 18)); else if (e.key === 'Enter' || e.key === ' ') tap(true); else return;
      e.preventDefault();
    } }, streetEl, worldEl);
  // The demo trainer's legs: lighter or harder with a tap, by so many watts; how hard, the cycle computer says.
  const LEGS = 20, push = by => { sensors.demo.watts = Math.max(0, sensors.demo.watts + by * LEGS); };
  // At the foot of the picture, one over the other: the line over the road,
  // the workout and the goals, the profile, and whose map it is.
  const foot = h('div', { class: 'foot' }, hint, planEl, course?.el, by);
  const viewEl = h('div', { class: 'view' }, foot, count, before, callEl);
  const el = h('section', { class: 'ride' + (s.workout ? ' training' : '') + (wide ? ' wide' : '') },
    scene, viewEl, race, h('div', { class: 'top' }, faces, tools), dash,
    h('div', { class: 'controls' }, choose?.el, acts));

  // The coach's screen: everyone's numbers, instead of the road. Who leads
  // without a bike starts there (also when the start just made it so, and
  // the room has yet to say: net.watch); who rides opens it top right.
  let boardOn = (s.watching || net.watch) && s.leads;
  const board = s.solo ? null : coachBoard(s, { open: x => riderSheet(x), harder: (id, by) => harder(id, by), road: () => { boardOn = false; refresh(); } });
  if (board) el.append(board.el);
  // Who watches has no rider: the road follows the group.
  let look = null;

  // The season, the time of day and the weather the host chose, or as at
  // first, and the ride's wind: in the drawn world and the 3D one. Where the weather changes on
  // the way, it is that of the ride's clock (at: s), a second at a time;
  // when that jumps (a step skipped), the weather hurries after it.
  const chosen = { ...skyOf(s.plan?.sky, s.route?.lat?.[0] ?? 52), wind: s.wind }, turns = s.plan?.changing && s.plan.changing + s.rideNo;
  let at = s.elapsed;
  let sky = turns ? skyNow(chosen, turns, Math.floor(at)) : chosen;
  const weather = dt => {
    const was = Math.floor(at);
    at += Math.max(-60 * dt, Math.min(60 * dt, s.elapsed - at));
    if (Math.floor(at) !== was) sky = skyNow(chosen, turns, Math.floor(at));
  };
  const world = new World(worldEl);
  world.setSky(sky);
  // The start, the finish, the climbs, the sprint and the cobbles, as lines across the road.
  let across = s.roams ? [] : lines(s.home, s.finish, land);
  // The flags at them and at a workout's steps, and the sounds of the ride.
  const mo = moments(s, { land, sky: () => sky, scene, aimOf: x => aimOf(x), watts: w => inUnit(w) + unit(), near: d => (world3d?.ready ? world3d.near : world.beside(d)) });
  el.append(mo.el);

  // The 3D world where the route has one, in 3D and under street view; while
  // it is first built the view is dark, and where it cannot be, or while the
  // server still bakes it, the drawn one goes on. Built anew for another
  // detail or the textures turned, the one before is drawn until it is
  // ready (was). And the meter of what drawing costs, for who wants to see.
  let world3d = null;
  let was = null;
  let loads = false; // its code is on its way
  let broken = false; // the 3D world failed on this device: not again this ride
  let lost = -LOST_AGAIN; // when the device last took the GPU away from it
  let meter = null;
  let loading = null;
  const view = el.querySelector('.view');
  const unloaded = () => note(T('De 3D-wereld kon niet geladen worden; de getekende weg gaat door.', 'The 3D world could not be loaded; the drawn road goes on.',
    'Die 3D-Welt konnte nicht geladen werden; die gezeichnete Straße geht weiter.', 'Le monde 3D n’a pas pu être chargé ; la route dessinée continue.'));
  function pickWorld() {
    const id = picture() !== '2d' && !broken && s.route ? worldFor(s) : null;
    // Another level of detail, or the textures on or off: built anew.
    if (world3d && (world3d.detail !== detail3d() || world3d.textures !== textures3d())) {
      if (world3d.ready) { was?.close(); was = world3d; } else world3d.close();
      world3d = null;
    }
    // Back to what the one before was built for: that one again.
    if (!world3d && was?.detail === detail3d() && was.textures === textures3d()) { world3d = was; was = null; }
    // A phone takes the GPU from an app that is away, or when it is short of memory: built anew.
    if (world3d?.failed === 'lost' && performance.now() - lost >= LOST_AGAIN) {
      lost = performance.now();
      world3d.close();
      world3d = null;
    }
    loads = !!id && !World3D;
    if (loads) {
      load3d().then(ok => {
        if (ok || broken) return;
        broken = true;
        unloaded();
      });
    } else if (id && !world3d) world3d = new World3D(world, id, s.home, sky, across, s.explorer);
    if (world3d?.failed) {
      const away = world3d.failed === 'no answer';
      if (away) unloaded();
      else note(world3d.failed === 'no world' ? T('Deze server heeft geen 3D-wereld van deze route; de getekende weg gaat door.',
        'This server has no 3D world of this route; the drawn road goes on.',
        'Dieser Server hat keine 3D-Welt dieser Strecke; die gezeichnete Straße geht weiter.',
        'Ce serveur n’a pas de monde 3D de ce parcours ; la route dessinée continue.')
        : T('De 3D-wereld lukt hier niet; de getekende weg gaat door.', 'The 3D world does not work here; the drawn road goes on.',
          'Die 3D-Welt klappt hier nicht; die gezeichnete Straße geht weiter.', 'Le monde 3D ne marche pas ici ; la route dessinée continue.'));
      console.warn('3D:', world3d.failed);
      broken = true;
      // Not for good where the connection was away, or it failed beside the one before (two at once).
      if (picture() === '3d' && !was && !away) setPicture('2d');
    }
    if (world3d && (!id || world3d.failed)) { world3d.close(); world3d = null; }
    if (was && !world3d) { was.close(); was = null; }
    // While its code comes and it builds the piece here: how far it is, on
    // one bar. Not while the server still bakes that piece: its own bar says so.
    const builds = loads || (!!world3d && !world3d.waiting);
    if (loading && (!builds || (loading.of && loading.of !== world3d))) { loading.el.remove(); loading = null; }
    if (builds && !world3d?.ready && !loading) before.prepend((loading = new Loading()).el);
    if (loading) loading.of = world3d;
    pickBake();
    const wants = hud().meter;
    if (wants && !meter) view.append((meter = new Meter()).el);
    if (!wants && meter) { meter.el.remove(); meter = null; }
    pickStreet();
  }
  // Whether this picture can be ridden: the 3D world from the last at the
  // start to well past the line; any other, or none here, at once.
  const canRide = () => picture() !== '3d' || (!loads && (!world3d || world3d.failed || world3d.waiting || [world3d, was].some(w => w?.has(s.start - 30, s.start + 500))));
  // A route of one's own while the server still builds its world: a slim
  // bar of how far, as in the lobby, until it is done (worlds.js asks); its
  // place: measure.
  let bake = null;
  function pickBake() {
    const key = s.plan?.route === 'gpx' && app.config.worlds && s.home?.lat ? keyNow(s.home) : '';
    const st = key ? stateNow(key) : null, on = st?.state === 'queued' || st?.state === 'baking';
    if (on && !bake) view.append((bake = bakeBar('bake-bar')).el);
    if (!on && bake) { bake.el.remove(); bake = null; }
    bake?.set(st);
  }
  // Street view, for who chose it, where the server offers it, and only on
  // one of our routes (ours; one's own GPX tells where it starts, often at
  // home): open photos (with the server's Mapillary token, or
  // the rider's own) or Google's. Nothing is asked in 2D or 3D.
  const ours = mayPhoto(app, s);
  let street = null;
  function pickStreet() {
    const kind = ours && picture() === 'street' ? source(app.config) : '';
    const token = kind === 'open' ? mapillary(app.config) : '';
    if (street && (street.kind !== kind || (kind === 'open' && street.tokens.mapillary !== token))) { street.close(); street = null; }
    if (!kind || street) return;
    scene.firstChild.replaceWith(kind === 'google' ? frame : streetEl);
    street = kind === 'google' ? new Google(frame, app.config.google) : new Street(streetEl, { mapillary: token });
    street.kind = kind;
    street.setRoute(s.route);
  }
  // The part of the picture the numbers leave free, from the top of the
  // screen: the camera aims at it. In the wide view (between) it lies
  // under the tiles and over the profile and the line over it (hint, which
  // keeps its place while it has nothing to say: css), so that none of us is
  // drawn under them; in a low picture (a phone on its side) under the race
  // and the buttons over its top too, the race then in one line (low, css).
  // Where that leaves no picture (40 px, world.js and world3d.js), under less.
  // The bar of the bake (pickBake) goes in the first of these places where
  // it covers nothing over the picture: under the race and the buttons;
  // beside the race, under the buttons (a phone on its side); there, left of
  // the call's buttons (in a group, too).
  let free = null, between = null, tried = '';
  const measure = () => {
    // Its size (hud.js); the numbers beside the riders, not under them: tried again only when a size changes.
    const sizes = [scene, dash].map(x => x.offsetHeight).join() + scene.offsetWidth + [faces.children.length, faces.querySelectorAll('.seen').length];
    settle(el, sizes !== tried);
    tried = sizes;
    const a = scene.getBoundingClientRect(), v = view.getBoundingClientRect();
    const low = el.classList.contains('low');
    free = { x: Math.round(v.left - a.left), y: 0, w: Math.round(v.width), h: Math.round(v.bottom - a.top) };
    const boxes = xs => xs.map(x => x?.getBoundingClientRect()).filter(r => r?.height);
    const top = Math.round(v.top - a.top), end = Math.min(free.h, ...boxes([planEl, course?.el, hint]).map(r => Math.round(r.top - a.top - 4)));
    const over = !low ? top : Math.max(top, ...boxes([race, ...tools.children, meter?.el]).map(r => Math.round(r.bottom - a.top + 4)));
    between = [over, top, 0].map(y => ({ ...free, y, h: end - y })).find(f => f.h > 40) || free;
    if (!bake) return;
    const keep = boxes([race, ...tools.children, meter?.el, callEl, planEl, course?.el, hint]);
    const below = xs => Math.max(0, ...boxes(xs).map(r => r.bottom - v.top)) + 8;
    const left = Math.max(0, ...boxes([race]).map(r => r.right - v.left)) + 8;
    const call = Math.min(v.width, ...boxes([callEl]).map(r => r.left - v.left)) - 8;
    const places = [[below([race, ...tools.children, meter?.el])], [below([...tools.children, meter?.el]), left, v.width - 8], [below([...tools.children, meter?.el]), left, call]];
    const put = ([y, l, r]) => {
      bake.el.classList.toggle('beside', l !== undefined);
      Object.assign(bake.el.style, { top: `${Math.round(y)}px`, width: l === undefined ? '' : `${Math.round(Math.min(300, r - l))}px`,
        right: l === undefined ? '' : `${Math.round(v.width - r)}px` });
      const q = bake.el.getBoundingClientRect();
      return q.bottom <= v.bottom && !keep.some(k => Math.min(q.right, k.right) > Math.max(q.left, k.left) && Math.min(q.bottom, k.bottom) > Math.max(q.top, k.top));
    };
    if (!places.some(put)) put(places[1]);
  };

  // ---------- the plan: the workout and the goals; the road is in the profile under it ----------

  const plot = new GoalPlot(s);
  // This step: how long still, which interval, my average; which session; and
  // what comes, how long the whole still runs. Riding for a goal without a
  // workout: the time, and the goals.
  const now = h('div', { class: 'step' });
  const title = h('div', { class: 'mode' });
  const stepAim = h('div', { class: 'aim' }); // its target, where the numbers are off (css)
  const then = h('div', { class: 'then' });
  fill(planEl, h('div', { class: 'p-top' }, now, title, then), plot.el);

  // ---------- slow things: buttons, faces; when the room or the call changes ----------

  // The host and the coach: the roles, the places, the lock, during the ride too.
  const boss = () => !s.solo && !!s.room && (s.room.host === s.you || s.room.coach === s.you);
  // A rider's own level on top of the workout's, 5% a tap, from their sheet or the coach's screen.
  const harder = (id, by) => s.op('adj', Math.round(((s.clock.adj?.[id] || 1) + by * 0.05) * 100) / 100, id);
  // A rider's ride so far in their sheet is kept up each second, until it closes.
  let keepUp = 0;
  const past = draw => { clearInterval(keepUp); keepUp = setInterval(() => (document.querySelector('.tm-one') ? draw() : clearInterval(keepUp)), 1000); };
  const riderSheet = was => sheet(was.name, (_, close) => {
    const r = s.room?.riders.find(x => x.id === was.id) || was; // as it is now: away, asked for
    const adj = s.clock.adj?.[r.id] || 1;
    // Who asks for the place is answered first.
    const group = boss() && [h('h3', {}, T('In de groep', 'In the group', 'In der Gruppe', 'Dans le groupe')), seatActs(s.room, r, close), lockToggle(s.room)];
    return [!!r.ask && group, s.leads && s.workout && !r.watch && [
      h('p', {}, T('Maak het voor één rijder zwaarder of lichter.', 'Make it harder or easier for one rider.',
        'Mach es für einen Fahrer schwerer oder leichter.', 'Rends l’effort plus dur ou plus facile pour un cycliste.')),
      h('div', { class: 'field' }, h('b', {}, T(`Niveau van ${r.name}`, `Level of ${r.name}`, `Niveau von ${r.name}`, `Niveau de ${r.name}`)),
        stepper(r.name, fmt.pct(adj), x => harder(r.id, x))),
      // What the rider set themselves comes on top: the coach sees it.
      r.own && h('p', { class: 'hint' }, T(`Eigen niveau van ${r.name}: ${ownText(r.own)}, bovenop dit.`,
        `${r.name}’s own level: ${ownText(r.own)}, on top of this.`,
        `Eigenes Niveau von ${r.name}: ${ownText(r.own)}, zusätzlich hierzu.`,
        `Niveau personnel de ${r.name} : ${ownText(r.own)}, en plus de celui-ci.`)),
      // A guessed FTP is often off: the coach is the one to see it.
      r.est && h('p', { class: 'hint' }, T(`De FTP van ${r.name} is geschat: ${r.ftp} W. Te zwaar of te licht? Dan helpt dit.`,
        `${r.name}’s FTP is estimated: ${r.ftp} W. Too hard or too easy? This helps.`,
        `Die FTP von ${r.name} ist geschätzt: ${r.ftp} W. Zu schwer oder zu leicht? Dann hilft das hier.`,
        `La FTP de ${r.name} est estimée : ${r.ftp} W. Trop dur ou trop facile ? Ceci aide.`)),
      // And so is the maximum a ceiling of the heart rate is a share of.
      s.target().hr > 0 && !ceiling(s.clock, s.target().at, r) && h('p', { class: 'hint' },
        T(`${r.name} vulde geen maximale hartslag in: de grens rekent met een schatting. Zakt het doel te vroeg? Laat ${r.name} het maximum invullen bij Instellingen.`,
          `${r.name} gave no maximum heart rate: the limit uses an estimate. Does the target drop too early? Have ${r.name} fill in the maximum in Settings.`,
          `${r.name} hat keinen Maximalpuls angegeben: Die Grenze rechnet mit einer Schätzung. Sinkt das Ziel zu früh? Lass ${r.name} das Maximum in den `
            + 'Einstellungen eintragen.',
          `${r.name} n’a pas indiqué de fréquence cardiaque maximale : la limite s’appuie sur une estimation. La cible baisse trop tôt ? Demande à ${r.name} `
            + 'd’indiquer son maximum dans les Réglages.'))],
    riderBits(s, r, close), !r.watch && !r.bot && riderPast(s, r, past), !r.ask && group,
    !s.solo && !r.bot && r.id !== s.you && safetyBtn(r, close)];
  }, { live: () => JSON.stringify([s.clock.adj, s.room?.locked, s.room?.riders.find(x => x.id === was.id)]) });
  const goals = () => goalSheet(s, () => { refresh(); numbers(); });
  // Kept, or deleted after a second question that says what goes, and in a
  // group what the group has already.
  const stop = () => {
    let sure = false;
    sheet(T('Stoppen met rijden?', 'Stop riding?', 'Aufhören zu fahren?', 'Arrêter de rouler ?'), (draw, close) => (sure ? [
      h('p', {}, T('Deze rit wordt niet bewaard op dit apparaat, en gaat nergens heen: niet naar Strava, intervals.icu of Endurain. Terughalen kan niet.',
        'This ride is not kept on this device, and goes nowhere: not to Strava, intervals.icu or Endurain. It cannot be brought back.',
        'Diese Fahrt wird nicht auf diesem Gerät gespeichert und geht nirgendwohin: nicht an Strava, intervals.icu oder Endurain. Zurückholen geht nicht.',
        'Cette sortie n’est pas gardée sur cet appareil, et ne va nulle part : ni sur Strava, ni sur intervals.icu, ni sur Endurain. Impossible de la récupérer.')),
      !s.solo && h('p', {}, T('De groep krijgt je getallen na de rit niet. Wat hij al heeft, zoals je tijden, houdt hij tot de volgende rit.',
        'The group does not get your numbers after the ride. What it has already, such as your times, it keeps until the next ride.',
        'Die Gruppe bekommt deine Werte nach der Fahrt nicht. Was sie schon hat, wie deine Zeiten, behält sie bis zur nächsten Fahrt.',
        'Le groupe ne reçoit pas tes chiffres après la sortie. Ce qu’il a déjà, comme tes temps, il le garde jusqu’à la prochaine sortie.')
        + (app.config.games ? T(' Deze server houdt bij dat je meereed, en hoe ver.', ' This server keeps a note that you rode along, and how far.',
          ' Dieser Server hält fest, dass du mitgefahren bist, und wie weit.',
          ' Ce serveur note que tu as roulé avec eux, et sur quelle distance.') : '')),
      btn(T('Ja, verwijder de rit', 'Yes, delete the ride', 'Ja, Fahrt löschen', 'Oui, supprimer la sortie'),
        () => { close(); app.finish({ drop: true }); }, { cls: 'wide big danger' }),
      btn(T('Nee, terug', 'No, back', 'Nein, zurück', 'Non, retour'), () => { sure = false; draw(); }, { cls: 'wide' }),
    ] : [
      btn(T('Verder rijden', 'Keep riding', 'Weiterfahren', 'Continuer à rouler'), close, { cls: 'wide big' }),
      s.watching ? btn(T('Stop met kijken', 'Stop watching', 'Nicht mehr zusehen', 'Arrêter de regarder'), () => { close(); app.finish(); }, { cls: 'go wide big' })
        : [btn(T('Stop en bewaar mijn rit', 'Stop and save my ride', 'Beenden und meine Fahrt speichern', 'Arrêter et enregistrer ma sortie'),
        () => { close(); app.finish(); }, { cls: 'go wide big' }),
          btn(T('Stop en verwijder de rit', 'Stop and delete the ride', 'Beenden und die Fahrt löschen', 'Arrêter et supprimer la sortie'),
            () => { sure = true; draw(); }, { cls: 'wide' })],
      !s.solo && !net.room?.follows && (net.room?.host === s.you || net.room?.coach === s.you)
        && btn(T('Stop de rit voor iedereen', 'Stop the ride for everyone', 'Die Fahrt für alle beenden', 'Arrêter la sortie pour tous'),
          () => { close(); net.send({ t: 'stop' }); }, { cls: 'wide danger' }),
    ]));
  };

  // Next and back are two buttons, side by side, always there. Back just
  // after a skip takes it back as if it never was; else to the start of
  // this step, or within its first seconds to the one before. Next within a
  // second of Next is the same tap, as two on a bike that shakes: one step on.
  let undo = null;
  const next = () => {
    if (undo && Date.now() - undo.at < 1000) return;
    const u = (undo = { pos: s.elapsed, at: Date.now() });
    s.skip(1);
    note(T('Volgende stap. Per ongeluk? Tik op Terug.', 'Next step. By accident? Tap Back.',
      'Nächster Schritt. Aus Versehen? Tippe auf Zurück.', 'Étape suivante. Par erreur ? Touche Retour.'));
    refresh();
    setTimeout(() => { if (undo === u) { undo = null; refresh(); } }, 6000);
  };
  const back = () => {
    if (undo) s.op('seek', undo.pos + (Date.now() - undo.at) / 1000);
    else s.skip(-1);
    undo = null;
    refresh();
  };

  // ERG on and off with a tap: in a workout as in the settings, a sprint on
  // the route's resistance, and back; outside one the trainer holds the goal
  // of watts, or without one what I ride now, which then is it.
  const flipErg = () => {
    if (s.workout) {
      changeMe({ erg: !me.erg });
      note(me.erg ? T('ERG aan: de trainer zet je vermogen, je hoeft niet te schakelen.', 'ERG on: the trainer sets your power, no shifting.',
        'ERG an: Der Trainer regelt deine Leistung, du musst nicht schalten.',
        'ERG activé : le home-trainer règle ta puissance, inutile de changer de vitesse.')
        : T('ERG uit: je voelt de route en trapt je doel zelf.', 'ERG off: you feel the route and ride your target yourself.',
          'ERG aus: Du spürst die Strecke und trittst dein Ziel selbst.', 'ERG désactivé : tu sens le parcours et tu tiens ta cible toi-même.'));
      return;
    }
    s.hold = !s.erg;
    const first = s.goals[0];
    if (s.hold && !s.goals.some(g => g.k === 'w')) { s.setGoal(0, 'w', wattsNow(s)); if (first) s.setGoal(1, first.k, first.x); }
    note(s.hold ? T(`ERG aan: de trainer houdt ${s.target().watts} W vast. Een ander getal kies je bij Doelen.`,
      `ERG on: the trainer holds ${s.target().watts} W. Pick another number under Goals.`,
      `ERG an: Der Trainer hält ${s.target().watts} W. Einen anderen Wert wählst du bei Ziele.`,
      `ERG activé : le home-trainer maintient ${s.target().watts} W. Choisis une autre valeur sous Objectifs.`)
      : T('ERG uit: je voelt de route weer.', 'ERG off: you feel the route again.',
        'ERG aus: Du spürst die Strecke wieder.', 'ERG désactivé : tu sens de nouveau le parcours.'));
    refresh();
    numbers();
  };

  // To a gear, from -GEARS on, 0 the road as it is.
  const shift = g => { s.gear = Math.min(GEARS, Math.max(-GEARS, g)); cue('gear'); refresh(); return true; };
  // The buttons on my bars (ble/parse.js's buttons), each what fits now: they shift, and where the trainer sets the power, so that there
  // is nothing to shift, they make the workout harder or easier, for who leads it; to its next step or back; and which way to go.
  const leading = () => s.leads && !!s.workout && !s.test, level = by => {
    if (!leading()) return false;
    s.harder(by);
    note(T(`De training op ${fmt.pct(s.asked.x)}.`, `The workout at ${fmt.pct(s.asked.x)}.`,
      `Das Training bei ${fmt.pct(s.asked.x)}.`, `L’entraînement à ${fmt.pct(s.asked.x)}.`));
    return true;
  };
  const steer = to => { choose?.take(to); return !!choose?.shown; }, step = go => { if (leading()) go(); return leading(); };
  const PRESS = {
    up: () => (s.shifts ? shift(s.gear + 1) : level(2)), down: () => (s.shifts ? shift(s.gear - 1) : level(-2)), gear: n => s.shifts && shift(n - GEARS - 1),
    harder: () => level(2), easier: () => level(-2), next: () => step(next), back: () => step(back),
    left: () => steer('left'), right: () => steer('right'), on: () => steer('on'),
  };
  const press = said => { said.some(([name, n]) => PRESS[name](n)); };
  sensors.presses.add(press);

  // On the stairs of a ramp test, ridden until one cannot go on.
  const stairs = s.test && stairsOf(s.workout);
  const onStairs = () => !!stairs && s.elapsed >= startOf(s.workout, stairs.from) && s.elapsed < afterStairs(s.workout);

  // The roads beyond the end of the route (explore.js's onward), fetched some way before it: ends, where that is, for which they were asked.
  let asked = null;
  const SOON = 5000, PASSED = 20; // m before the end; and past it, when its line is out of the picture
  function beyond() {
    const at = Math.max(s.watching ? look ?? 0 : s.ride.d ?? 0, ...s.others.map(o => o.d)), { ends } = s;
    if (!s.roams && !s.explorer && asked !== ends && at > ends - SOON) {
      asked = ends;
      roadsOn(s, ends).then(x => { if (x && app.session === s) s.goOn(x); else if (x === undefined) asked = null; });
    }
    if (world3d && world3d.explorer !== s.explorer) world3d.goOn(s.explorer);
    // In a group from when the roads past the end are here: another may be there before me.
    if (!choose && s.explorer && (gone || !s.solo)) { choose = turnsOf(); acts.before(choose.el); }
    if (gone || s.roams || !s.beyond((s.watching ? look ?? 0 : s.ride.d ?? 0) - PASSED)) return;
    gone = true;
    [zoom, across] = ['near', []];
    const was = course;
    course = courseOf();
    if (was && course) was.el.replaceWith(course.el); else if (course) planEl.after(course.el);
    corner?.el.remove();
    corner = null;
    street?.setRoute(s.route);
  }

  let drawn = '';
  // The map in the corner, where the route is on the map and it is chosen
  // (settings): made as it is turned on.
  let corner = null;
  const pickCorner = () => {
    const on = !!s.route?.lat && hud().map;
    if (on && !corner) viewEl.append((corner = cornerMap(road(), app.config.tiles, { zoom, tap: flipZoom })).el);
    else if (!on && corner) { corner.el.remove(); corner = null; }
  };
  function refresh() {
    pickWorld();
    beyond();
    choose?.update();
    pickCorner();
    const { riders } = dress();
    el.classList.toggle('aimed', !s.workout && s.goals.length > 0);
    // Zen on the road only: the coach's screen is no picture.
    el.classList.toggle('zen', zen && !boardOn);
    measure();
    const room = s.room;
    if (!room) return;
    const c = s.clock;
    // A ramp test, alone: on its stairs, who cannot go on ends it.
    const climbing = s.solo && onStairs();
    // Who no longer leads leaves the coach's screen: the watts and the
    // word to everyone are the leader's.
    if (!s.leads || s.solo) boardOn = false;
    const key = JSON.stringify([room.riders.map(r => [r.id, r.name, r.on, r.color, !!call.video(r.id), call.lost(r.id), r.call?.mic, r.ask, r.watch, !!r.call, r.own]),
      s.you, riders, room.coach, room.host, room.follows, c.run, s.goals.length > (s.workout ? 1 : 0), s.erg, call.in, call.mic, call.cam, call.busy, call.up > 0, !!sensors.demo,
      KINDS().map(([k]) => sensors.slots[k]?.state), !!undo, s.workout && s.elapsed >= length(s.workout),
      climbing, me.erg, s.shifts, s.gear, began, boardOn, s.leads, s.watching, s.solo, unread()]);
    if (key === drawn) return;
    drawn = key;
    el.classList.toggle('boarded', !!board && boardOn);
    el.classList.toggle('watching', s.watching);
    if (boardOn) board.reset(); // the pictures go there
    if (boardOn) board.el.prepend(waits); else before.append(waits);
    if (boardOn) board.el.after(planEl); else hint.after(planEl);
    // Faces: the others first, me last. Who watches without a bike only
    // when in the call; not me then: I have no rider.
    const shown = room.riders.filter(r => !r.watch || (r.call && r.id !== s.you));
    const group = room.riders.length > 1;
    el.classList.toggle('many', shown.length > 2);
    const order = [...shown.filter(r => r.id !== s.you), ...shown.filter(r => r.id === s.you)];
    if (group && riders) {
      fill(faces, order.map(r => {
        const v = boardOn ? null : call.video(r.id);
        const mineTile = r.id === s.you;
        const level = s.leads && !!s.workout && !s.solo && !r.watch;
        // Someone asks for this place: the host and the coach say yes or no
        // here. Its border says so; a word more would squeeze the others.
        const asks = !!r.ask && boss();
        const label = mineTile ? T('Jij: toon iets anders bij de renners', 'You: show something else with the riders',
          'Du: etwas anderes bei den Fahrern zeigen', 'Toi : afficher autre chose pour les cyclistes')
          : asks ? T(`${r.ask} vraagt om de plek van ${r.name}`, `${r.ask} asks for ${r.name}’s place`,
            `${r.ask} bittet um den Platz von ${r.name}`, `${r.ask} demande la place de ${r.name}`)
            : level ? T(`Niveau van ${r.name} aanpassen`, `Change the level of ${r.name}`, `Niveau von ${r.name} ändern`, `Changer le niveau de ${r.name}`)
              : boss() ? T(`${r.name}: rol en plek`, `${r.name}: role and place`, `${r.name}: Rolle und Platz`, `${r.name} : rôle et place`)
                : T(`${r.name}: duim omhoog, beeld en meer`, `${r.name}: thumbs-up, picture and more`,
                  `${r.name}: Daumen hoch, Bild und mehr`, `${r.name} : pouce levé, image et plus`);
        const role = r.watch && h('span', { class: 'role' }, leaderOf(room) === r.id ? T('coacht', 'coaches', 'coacht', 'coache') : T('kijkt mee', 'watching',
          'sieht zu', 'regarde'));
        // Every tile is a button: the picture large, a thumbs-up, what its
        // share means; for the coach and the host more.
        const f = h('button', { type: 'button', class: 'tile' + (r.on ? '' : ' away') + (mineTile ? ' mine' : v ? ' seen' : '') + (asks ? ' asked' : ''), 'data-id': r.id,
          style: { '--c': s.hues.get(r.id), '--on': inkOn(s.hues.get(r.id)) }, 'aria-label': label, onclick: mineTile ? turnStat : () => riderSheet(r) },
          h('div', { class: 'shot' + (mineTile ? ' self' : '') },
            v || h('i', { class: 'jersey', 'aria-hidden': 'true' }, ([...(r.name || '').trim()][0] || '?').toUpperCase()),
            r.call && !r.call.mic && icon('micOff')),
          h('div', { class: 'cap' }, h('b', {}, h('span', {}, mineTile ? T('Jij', 'You', 'Du', 'Toi') : r.name),
            r.id === room.coach && h('em', {}, 'Coach'), mineTile && icon('swap')),
            h('span', { class: 'live' }, call.lost(r.id) ? T('Geen beeld', 'No video', 'Kein Bild', 'Pas d’image') : role || '')));
        v?.play().catch(() => {});
        return f;
      }));
    } else fill(faces);

    const leads = s.leads;
    // Top right two by two, the settings, zen and stop always in the same place. Who
    // leads the workout runs it: back (into a test too; yellow while it takes a
    // skip back) and next, pause and on. The goals: in a workout for who leads
    // it, else each one's own; ERG where the trainer can hold one. On the
    // coach's screen, which hides them, these are among its own buttons,
    // or under the workout.
    // Before the start only what is of use then, in little room: who waits has a word and a button there.
    const runs = leads && !!s.workout, pause = c.run ? T('Pauze', 'Pause', 'Pause', 'Pause') : T('Verder', 'Resume', 'Weiter', 'Reprendre'),
      ergOn = s.workout ? me.erg : s.erg;
    const tool = (label, tap, ic, o) => btn(label, tap, { ic, bare: true, ...o });
    const aimBtn = (runs || (!s.workout && !s.watching)) && tool(T('Doelen', 'Goals', 'Ziele', 'Objectifs'),
      goals, 'target', { cls: 'aim-btn' + (s.goals.length > (s.workout ? 1 : 0) ? ' on' : '') });
    const ergBtn = !s.watching && sensors.controls && h('button', { type: 'button', class: 'btn erg-btn' + (ergOn ? ' on' : ''),
      'aria-pressed': String(!!ergOn), onclick: flipErg }, h('span', {}, 'ERG', h('small', {}, ergOn ? T('aan', 'on', 'an', 'on') : T('uit', 'off', 'aus', 'off'))));
    const play = runs && [tool(T('Stap terug', 'Step back', 'Schritt zurück', 'Étape précédente'), back, 'prev', { cls: undo ? 'undo' : '' }),
      !climbing && tool(T('Volgende stap', 'Next step', 'Nächster Schritt', 'Étape suivante'), next, 'skip', { cls: 'next-btn' }),
      tool(pause, () => s.op(c.run ? 'pause' : 'run'), c.run ? 'pause' : 'play')];
    const legs = sensors.demo && !s.erg;
    const boardBtn = board && !s.solo && leads && !boardOn && tool(T('Coachscherm', 'Coach screen', 'Coach-Bildschirm', 'Écran du coach'),
      () => { boardOn = true; refresh(); board.update(); }, 'list', { cls: 'board-btn' });
    const chat = !s.solo && chatBtn({ bare: true });
    const pairs = !began ? [[boardBtn, gear], [chat, zenBtn], [null, stopBtn()]] : [[!boardOn && aimBtn, gear], [!boardOn && ergBtn, zenBtn],
      [!boardOn && play && play[2], stopBtn()], !boardOn && play && [play[0], play[1]], [boardBtn, chat],
      legs && [tool(T('Proefbenen: lichter', 'Demo legs: easier', 'Demo-Beine: leichter', 'Jambes démo : moins fort'),
        () => push(-1), 'minus'), tool(T('Proefbenen: harder', 'Demo legs: harder', 'Demo-Beine: härter', 'Jambes démo : plus fort'), () => push(1), 'plus')]];
    fill(tools, pairs.filter(Boolean).map(([l, r]) => { l?.classList?.add('l'); return [l, r]; }));
    if (board) fill(board.tools, boardOn && [aimBtn, ergBtn, gear, stopBtn()]);
    fill(callEl, !s.solo && call.supported() && (call.in
      ? [btn(call.mic ? T('Microfoon uit', 'Microphone off', 'Mikrofon aus', 'Couper le micro') : T('Microfoon aan', 'Microphone on',
        'Mikrofon an', 'Activer le micro'), () => call.toggle('mic'),
        { ic: call.mic ? 'mic' : 'micOff', bare: true, disabled: call.busy, cls: call.mic ? '' : 'off' }),
      btn(call.cam ? T('Camera uit', 'Camera off', 'Kamera aus', 'Couper la caméra') : T('Camera aan', 'Camera on', 'Kamera an', 'Activer la caméra'),
        () => call.toggle('cam'),
        { ic: call.cam ? 'cam' : 'camOff', bare: true, disabled: call.busy, cls: call.cam ? '' : 'off' }),
      // On the road new pairs are made: their codes are compared here.
      call.up > 0 && btn(T('Vergelijk de veiligheidscode', 'Compare the safety code', 'Sicherheitscode vergleichen', 'Comparer le code de sécurité'),
        codesSheet, { ic: 'check', bare: true })]
      : btn(T('Bel mee', 'Join call', 'Mitreden', 'Rejoindre l’appel'), () => call.join(), { ic: 'cam' })));
    // A device that dropped out is tried again by itself; meanwhile a tap
    // connects it again, or another, in the sheet, while the ride goes on.
    const gone = Object.values(sensors.slots).some(x => x.state === 'lost');
    fill(acts,
      boardOn && play, // under the workout there
      !sensors.ready && supported() && !sensors.has('trainer') && btn(T('Trainer verbinden', 'Connect trainer', 'Trainer verbinden', 'Connecter le home-trainer'),
        app.sensors, { cls: 'undo' }),
      gone && btn(T('Opnieuw verbinden', 'Reconnect', 'Neu verbinden', 'Reconnecter'), app.sensors, { cls: 'undo' }),
      // On a test's stairs, who cannot go on ends it.
      climbing && btn(T('Ik kan niet meer', 'I cannot go on', 'Ich kann nicht mehr', 'Je n’en peux plus'),
        () => { s.done(); note(T('De test is klaar. Rij rustig uit.', 'The test is over. Spin easy.',
          'Der Test ist vorbei. Fahr locker aus.', 'Le test est terminé. Termine en douceur.')); }, { cls: 'go' }),
      // Who leads without a trainer coaches from the side, and with one rides
      // along: either way, during the ride too.
      !s.solo && leads && !s.watching && !sensors.ready && !gone && btn(T('Coach zonder fiets', 'Coach without a bike', 'Coach ohne Rad', 'Coacher sans vélo'),
        () => watchMe(app, s.room, true)),
      !s.solo && s.watching && sensors.ready && btn(T('Fiets mee', 'Ride along', 'Mitfahren', 'Rouler aussi'), () => watchMe(app, s.room, false), { cls: 'go' }),
      // Virtual gears, for a trainer with one cog: lighter or heavier than the road.
      sensors.ready && s.shifts && stepper(T('Versnelling', 'Gear', 'Gang', 'Vitesse'), String(s.gear + GEARS + 1),
        x => shift(s.gear + x), { small: true, name: T('Versnelling', 'Gear', 'Gang', 'Vitesse') }));
  }

  // What the coach changes is said, big, to everyone else, long enough to
  // read on the bike; then it stays in the line over the road (said), until
  // the coach says something else.
  let heard = { ...s.clock };
  let said = '';
  function listen() {
    const c = s.clock;
    if (!s.leads) {
      const a = c.adj?.[s.you] || 1;
      const b = heard.adj?.[s.you] || 1;
      const say = c.level !== heard.level ? T(`Coach: iedereen ${fmt.pct(c.level)}`, `Coach: everyone ${fmt.pct(c.level)}`,
        `Coach: alle ${fmt.pct(c.level)}`, `Coach : tous à ${fmt.pct(c.level)}`)
        : a !== b ? T(`Coach: jij ${fmt.pct(a)}`, `Coach: you ${fmt.pct(a)}`, `Coach: du ${fmt.pct(a)}`, `Coach : toi à ${fmt.pct(a)}`)
          : c.run !== heard.run ? (c.run ? T('Coach: verder', 'Coach: resume', 'Coach: weiter', 'Coach : on reprend') : T('Coach: pauze', 'Coach: pause',
            'Coach: Pause', 'Coach : pause'))
            : c.rpm !== heard.rpm ? (c.rpm ? T(`Coach: trap ${c.rpm} rpm`, `Coach: pedal at ${c.rpm} rpm`,
              `Coach: tritt ${c.rpm} rpm`, `Coach : pédale à ${c.rpm} rpm`) : T('Coach: trapfrequentie vrij', 'Coach: any cadence',
                'Coach: Trittfrequenz frei', 'Coach : cadence libre'))
              : c.hr !== heard.hr || c.lt !== heard.lt
                ? (c.hr || c.lt ? T(`Coach: hartslag tot ${s.target().hr}`, `Coach: heart rate up to ${s.target().hr}`,
                  `Coach: Puls bis ${s.target().hr}`, `Coach : fréquence cardiaque jusqu’à ${s.target().hr}`)
                : T('Coach: hartslag vrij', 'Coach: no heart rate limit', 'Coach: Puls frei', 'Coach : fréquence cardiaque libre'))
                : c.own !== heard.own && s.workout && !s.test && !s.watching
                  ? (c.own ? T(`Coach: je mag je eigen niveau tot ${fmt.pct(c.own)} hoger of lager zetten, bij Instellingen onder Vorm`,
                    `Coach: you may set your own level up to ${fmt.pct(c.own)} higher or lower, in Settings under Fitness`,
                    `Coach: Du darfst dein eigenes Niveau bis zu ${fmt.pct(c.own)} höher oder niedriger stellen, in den Einstellungen unter Fitness`,
                    `Coach : tu peux régler ton propre niveau jusqu’à ${fmt.pct(c.own)} plus haut ou plus bas, dans les Réglages sous Forme`)
                  : T('Coach: geen eigen niveau meer', 'Coach: no own level any more', 'Coach: kein eigenes Niveau mehr', 'Coach : plus de niveau personnel'))
                  : '';
      if (say) { said = say; note(say, { ms: 8000 }); }
    }
    heard = { ...c, adj: { ...c.adj } };
  }

  // ---------- numbers, four times a second ----------

  // Each device's state as last seen, and those that dropped out.
  const seen = {};
  const dropped = new Set();
  const offFor = { power: 0, rpm: 0, hr: 0 }; // how long each target has been missed
  let told = '';    // the warning on screen
  let fixed = 0;    // when a warning was put right
  let tick = 0;
  let aimKey = '';
  const heights = []; // [second, height] over the last minute: the VAM
  let drawnSec = -1;  // the second the histories were drawn for
  let whole = null, wholeSec = -1; // the ride's numbers so far, and their second
  let planKey = ''; // the plan's lines as drawn
  let heardAt = null; // the workout's second up to which its words were said
  const way = j => icon(j.state === 'good' ? 'check' : j.way > 0 ? 'up' : 'down');
  const shares = new Mean();
  // Which workout it is, and its level where that is not as planned. On a
  // road the FTP % level too, as it changes the speed; the route's name where no profile carries it.
  const which = () => [s.workout.name, s.clock.level !== 1 && fmt.pct(s.clock.level), s.route && s.ride.even && T('FTP %-niveau', 'FTP % level',
    'FTP-%-Niveau', 'Niveau en % de FTP'),
    s.route && !course && s.route.name].filter(Boolean).join(' · ');
  const secs = x => `${Math.floor(x / 5) * 5} s`;

  // What to say about the targets, once one has been missed for a while.
  function coach({ jp, jr, jh, t, v }) {
    if (jh && offFor.hr >= 5) return t.watts && s.erg ? T(`Hartslag boven ${t.hr}. Rustiger: de watts zakken vanzelf mee.`,
      `Heart rate above ${t.hr}. Ease off: the watts come down by themselves.`,
      `Puls über ${t.hr}. Ruhiger: Die Watt sinken von selbst mit.`,
      `Fréquence cardiaque au-dessus de ${t.hr}. Plus doucement : les watts baissent d’eux-mêmes.`)
      : T(`Hartslag boven ${t.hr}. Doe wat rustiger.`, `Heart rate above ${t.hr}. Ease off a little.`,
        `Puls über ${t.hr}. Mach etwas ruhiger.`, `Fréquence cardiaque au-dessus de ${t.hr}. Lève un peu le pied.`);
    if (jp && offFor.power >= 8) {
      // Falling short is how a test ends: no word to push on, but that one may stop.
      if (jp.way > 0 && onStairs() && !(s.erg && v.cadence >= 60)) return s.solo
        ? T('Kun je niet meer? Dan mag je stoppen: tik op ‘Ik kan niet meer’.', 'Cannot go on? Then you may stop: tap ‘I cannot go on’.',
          'Kannst du nicht mehr? Dann darfst du aufhören: Tippe auf „Ich kann nicht mehr“.',
          'Tu n’en peux plus ? Alors tu peux arrêter : touche « Je n’en peux plus ».')
        : T('Kun je niet meer? Dan ben je klaar: trap rustig uit.', 'Cannot go on? Then you are done: spin easy.',
          'Kannst du nicht mehr? Dann bist du fertig: Fahr locker aus.', 'Tu n’en peux plus ? Alors c’est fini : termine en douceur.');
      if (s.erg) return (v.cadence || 0) < 60 ? T('De trainer haalt je doel niet: trap sneller.', 'The trainer cannot reach your target: pedal faster.',
        'Der Trainer erreicht dein Ziel nicht: Tritt schneller.', 'Le home-trainer n’atteint pas ta cible : pédale plus vite.') : '';
      const n = Math.max(5, Math.round(Math.abs(jp.off) / 5) * 5);
      return jp.way > 0 ? T(`Al ${secs(offFor.power)} onder je doel: trap ${n} W harder.`, `${secs(offFor.power)} under your target: push ${n} W more.`,
        `Schon ${secs(offFor.power)} unter deinem Ziel: Tritt ${n} W mehr.`, `Déjà ${secs(offFor.power)} sous ta cible : pousse ${n} W de plus.`)
        : T(`Al ${secs(offFor.power)} boven je doel: ${n} W rustiger, dan hou je het vol.`, `${secs(offFor.power)} over your target: ease off ${n} W, so it lasts.`,
          `Schon ${secs(offFor.power)} über deinem Ziel: ${n} W weniger, dann hältst du es durch.`,
          `Déjà ${secs(offFor.power)} au-dessus de ta cible : ${n} W de moins, pour tenir jusqu’au bout.`);
    }
    if (jr && offFor.rpm >= 8) return jr.way > 0 ? T(`Trap sneller, naar ${t.rpm} rpm: schakel lichter.`,
      `Pedal faster, to ${t.rpm} rpm: shift easier.`,
      `Tritt schneller, auf ${t.rpm} rpm: Schalte leichter.`,
      `Pédale plus vite, vers ${t.rpm} rpm : mets plus petit.`) : T(`Trap rustiger, naar ${t.rpm} rpm: schakel zwaarder.`,
      `Pedal slower, to ${t.rpm} rpm: shift harder.`,
      `Tritt langsamer, auf ${t.rpm} rpm: Schalte schwerer.`, `Pédale moins vite, vers ${t.rpm} rpm : mets plus gros.`);
    return '';
  }

  // ---------- the race ----------

  // The gap on a rider's tile (race.js, gaps): an arrow up for who is ahead
  // of me, down for who is behind, and the seconds; within a second the
  // metres, which say more there; who is in, their time.
  const gapOf = (o, stat) => (o.fin ? [icon('flag'), fmt.time(o.fin)] : o.m < BIKE_LEN ? T('naast je', 'beside you', 'neben dir', 'à côté')
    : [icon(o.up ? 'up' : 'down'), o.secs >= 1 && stat !== 'm' ? secsOf(o.secs) : o.m < 1000 ? `${Math.round(o.m)} m` : `${fmt.km(o.m, 1)} km`]);
  // Where I am, as I pass it: a village, a numbered bend (names.js).
  let along = null, alongOf;
  const placeName = () => {
    if (!s.route?.lat || s.beyond() || s.watching || s.ride.d == null || el.classList.contains('no-places')) return '';
    if (!along || alongOf !== s.home.around) [along, alongOf] = [names(s.home), s.home.around]; // what is round the road may come after it
    const x = nameAt(along, s.home, s.ride.d);
    return !x ? '' : x.name || T(`Bocht ${x.bend}`, `Bend ${x.bend}`, `Kehre ${x.bend}`, `Virage ${x.bend}`);
  };
  let raceKey = '';
  let toldLead = false; // what leading is, said once a ride

  // My place of how many, for the box and my tile: '' where I am the only one.
  const placeOf = ({ by }) => { const x = by.get(s.you), at = x && nth(x.place); return x && by.size > 1 ? T(`${at} van ${by.size}`, `${at} of ${by.size}`,
    `${at} von ${by.size}`, `${at} sur ${by.size}`) : ''; };

  // The box top left: my place of how many (for who watches, who is in
  // front), the line, a climb or sprint under way. What I do at the front,
  // for the line over the road: 'pass', 'lead' or '', by the shelter each one
  // gets where they ride (race.js, wheels), as the share out of the wind is.
  function racing(road) {
    const at = s.splits?.now(s.since)[0];
    const { from, by } = road || { by: new Map() }, place = road && placeOf(road);
    const head = !by.size ? '' : !from ? T('Niemand meer onderweg', 'Nobody on the way any more', 'Niemand mehr unterwegs', 'Plus personne en route')
      : s.watching ? T(`Voorop: ${from.name}`, `In front: ${from.name}`, `Vorn: ${from.name}`, `En tête : ${from.name}`)
      : !from.fin ? place : place ? T(`Binnen: ${place}`, `In: ${place}`, `Im Ziel: ${place}`, `Arrivé : ${place}`) : T('Binnen', 'In', 'Im Ziel', 'Arrivé');
    const lines = !from ? [] : from.fin ? [fmt.time(from.fin)] : [s.finish > 0 && toGo(s.finish - from.d), at && `${stretch(at)} · ${fmt.time(at.secs)}`].filter(Boolean);
    const key = [head, ...lines].join('|');
    // A note lies under the race: again when it changes (ui.js, placeNote).
    if (key !== raceKey) { raceKey = key; standing.textContent = head; fill(raceList, lines.map(x => h('span', {}, x))); placeNote(); }
    if (!from?.me || from.fin) return '';
    return s.ride.passing ? 'pass' : leads(from.id, wheels([...by.values()].filter(o => !o.fin).map(o => ({ id: o.id, d: o.d, v: o.speed })), s.lee)) ? 'lead' : '';
  }

  // Watts as the screen writes them: in W/kg where the cycle computer shows
  // that and no watts. A step's target: who watches has no watts of their
  // own, so a coach without a bike sees the share of the FTP, which means the
  // same to every rider.
  const perKg = () => fields.includes('wkg') && !fields.includes('w'), unit = () => (perKg() ? ' W/kg' : ' W');
  const inUnit = x => (perKg() ? fmt.num(x / s.ride.kg, 1) : String(Math.round(x)));
  const aimOf = x => (x.max ? T('alles wat je hebt', 'all you have', 'alles, was du hast', 'à fond') : x.free ? T('vrij', 'free', 'frei', 'libre')
    : s.watching ? [x.p].flat().map(p => fmt.pct(p)).join('–') : [x.p].flat().map(p => inUnit(s.wattsAt(p))).join('–') + unit());

  // All the ride says at one moment in one note, or each would put out the
  // one before at once. It is of the ride alone: gone with it (close), not
  // over the numbers after it.
  function say(list) {
    if (list.length) note(list.map(x => x[0]).join(' '), { ms: Math.max(...list.map(x => x[1])), kind: 'passing' });
  }

  function numbers() {
    if (!s.room) return;
    // A device that drops out, and comes back: said once each.
    for (const [k, name] of KINDS()) {
      const state = sensors.slots[k]?.state;
      if (state === seen[k]) continue;
      if (state === 'lost' && seen[k] === 'on') {
        dropped.add(k);
        cue('lost');
        note(k === 'trainer' ? T('Trainer weg. Trap door, we verbinden opnieuw.', 'Trainer lost. Keep pedalling, reconnecting.',
          'Trainer weg. Tritt weiter, wir verbinden neu.', 'Home-trainer perdu. Continue à pédaler, on se reconnecte.')
          : T(`${name} weg. We verbinden opnieuw.`, `${name} lost. Reconnecting.`, `${name} weg. Wir verbinden neu.`, `${name} : perdu. On se reconnecte.`),
            { ms: 6000, kind: 'bad' });
      }
      if (state === 'on' && dropped.delete(k)) { cue('back'); note(T(`${name} is er weer.`, `${name} is back.`, `${name} ist wieder da.`, `${name} : de retour.`)); }
      if (!state) dropped.delete(k);
      seen[k] = state;
    }
    listen();
    const says = []; // what the ride says now, in one note: say()
    if (s.wait > 0 && canRide()) s.there();
    const wait = s.wait; // once: the first words and the start's notes see the same countdown
    const v = sensors.now();
    const t = s.target();
    const r = s.ride;
    const w = Math.round(v.power || 0);
    const ms = performance.now();
    const dt = tick ? Math.min(1, (ms - tick) / 1000) : 0;
    tick = ms;

    // Each target judged: green on it, yellow near, red far off, with an
    // arrow the way to go.
    const a = t.at;
    const riding = wait === 0 && (w > 20 || (v.cadence || 0) > 20);
    const jp = (!s.workout || (!a.done && s.clock.run)) && riding && t.watts ? judge(w, t.watts, powerMargin(t.watts)) : null;
    const jr = t.rpm && v.cadence !== undefined && riding ? judge(v.cadence, t.rpm, 5) : null;
    const jh = t.hr && v.hr ? judge(v.hr, t.hr, 5, { ceiling: true }) : null;
    for (const [k, j] of [['power', jp], ['rpm', jr], ['hr', jh]]) offFor[k] = j && j.state !== 'good' ? offFor[k] + dt : 0;
    // The VAM: metres climbed an hour, over the last minute of the road.
    // The clock: the seconds ridden; in a race the race's, up to my finish; for
    // who watches, who rides none, those since the start.
    const sec = s.rec.samples.length, time = s.times.fin || (s.watching || s.finish > 0 ? Math.max(0, s.since) : sec);
    let vam = null;
    if (course) {
      const ele = spot(s.route, r.d || 0).ele;
      if (heights.at(-1)?.[0] !== sec) { heights.push([sec, ele]); if (heights.length > 61) heights.shift(); }
      const [s0, e0] = heights[0];
      vam = sec - s0 >= 20 ? Math.max(0, ((ele - e0) / (sec - s0)) * 3600) : 0;
    }
    // Over the whole ride, as after it (recorder.js), once a second and only for who has one of them on.
    if (sec !== wholeSec && fields.some(f => ['wavg', 'np', 'kj', 'vavg', 'up'].includes(f))) { wholeSec = sec; whole = stats(s.rec.samples, r.ftp); }
    const none = '–', all = FIELDS(), last3 = s.rec.samples.slice(-3);
    const togo = s.finish > 0 ? Math.max(0, s.finish - (r.d || 0)) : course?.outlook?.toGo;
    // Each number as it reads now, with the judgement of its target and the words under it where they are not its unit.
    const NOW = {
      w: () => [String(w)], wkg: () => [fmt.num(w / r.kg, 1)], w3: () => [String(Math.round(last3.reduce((a, x) => a + x[1], 0) / (last3.length || 1)))],
      wavg: () => [String(whole?.power ?? 0)], np: () => [String(whole?.np ?? 0)], kj: () => [String(whole?.kj ?? 0)],
      rpm: () => [v.cadence === undefined ? none : String(Math.round(v.cadence)), jr, t.rpm ? T(`doel ${t.rpm}`, `aim ${t.rpm}`, `Ziel ${t.rpm}`, `cible ${t.rpm}`)
        + (jr ? '' : ' rpm') : undefined],
      // Under a ceiling, the ceiling; else the zone, of the threshold when it is known.
      hr: () => [v.hr === undefined ? none : String(v.hr), jh, t.hr ? T(`tot ${t.hr}`, `max ${t.hr}`, `bis ${t.hr}`, `max. ${t.hr}`) + (jh ? '' : ' bpm')
        : v.hr && 'bpm · zone\u00a0' + hrZone(v.hr, { max: myMaxHr(), lthr: me.lthr, own: me.hzones })],
      kmh: () => [fmt.num(r.speed * 3.6, 1)], vam: () => [vam === null ? none : String(Math.round(vam))], vavg: () => [fmt.num((whole?.v || 0) * 3.6, 1)],
      slope: () => [course?.grade === undefined ? none : fmt.num(course.grade * 100, 1)],
      km: () => [fmt.km((r.d || 0) - (s.rec.samples[0]?.[5] ?? r.d ?? 0), 2)], time: () => [fmt.time(time)], clock: () => [fmt.clock(new Date())],
      togo: () => [togo === undefined ? none : fmt.km(togo, togo < 9950 ? 2 : 1)], up: () => [String(whole?.up ?? 0)],
    };
    for (const [i, f] of fields.entries()) {
      const { el: cell, num, unit } = cells[i], [text, j, said] = NOW[f]();
      if (num.textContent !== text) num.textContent = text;
      const cls = (i ? `metric m-${f}` : 'watts') + (j ? ' t-' + j.state : '') + (text.length > 5 ? ' long' : '');
      if (cell.className !== cls) cell.className = cls;
      // Beside the large one there is room for its unit, or its target.
      const label = ((i || t[f]) && said) || all[f][1], key = JSON.stringify([label, j?.state, j?.way]);
      if (labels[i] !== key) { labels[i] = key; fill(unit, j && way(j), label); }
    }

    // Power and heart rate over the last two minutes, behind their numbers.
    if (sec !== drawnSec) {
      drawnSec = sec;
      const last = s.rec.samples.slice(-HISTORY);
      const pw = last.map(x => x[1]);
      sparks.power.draw(pw, 0, Math.max(r.ftp * 1.3, ...pw));
      const hb = last.map(x => x[3]);
      const beats = hb.filter(x => x > 0);
      sparks.hr.draw(hb, Math.min(...beats) - 8, Math.max(...beats) + 8);
      if (sec) plot.add(last.at(-1), t);
    }
    plot.update(sec, t);

    el.style.setProperty('--zone', ZONES[zoneOf(t.watts || w, s.ride.ftp, s.map, me.pzones)]);
    if (s.workout || t.watts) {
      const free = a && !a.done && loose(a.step) && (a.step.max ? T('Alles wat je hebt!', 'All you have!', 'Alles, was du hast!', 'À fond !')
        : T('Vrij rijden', 'Ride free', 'Frei fahren', 'Allure libre'));
      const key = a?.done ? 'done' : JSON.stringify([t.watts, jp?.state, jp?.way, unit(), free]);
      if (key !== aimKey) {
        aimKey = key;
        const say = jp ? (jp.state === 'good' ? T('op doel', 'on target', 'auf Zielwert', 'dans la cible')
          : jp.way > 0 ? T('harder', 'push', 'härter', 'plus fort') : T('rustiger', 'ease off', 'ruhiger', 'moins fort')) : '';
        for (const to of [aim, stepAim]) fill(to, a?.done ? T('Klaar. Rijd rustig uit.', 'Done. Spin easy.',
          'Fertig. Fahr locker aus.', 'Terminé. Finis en douceur.') : free ? h('span', { class: 'goal' }, h('b', {}, free))
          : h('span', { class: 'goal' + (jp ? ' t-' + jp.state : ''), title: say }, jp && way(jp),
          h('span', {}, T('doel ', 'target ', 'Ziel ', 'cible '), h('b', {}, inUnit(t.watts) + unit())),
          say && h('span', { class: 'sr' }, ', ' + say)));
      }
    } else {
      aimKey = '';
      const other = !fields.includes('w') ? `${w} W` : `${fmt.num(w / r.kg, 1)} W/kg`;
      if (aim.textContent !== other) aim.textContent = other;
    }
    if (s.workout) {
      // This step: how long still, its last seconds counted down large, which
      // interval, my average so far, the workout's name. Then: what comes, in
      // my watts, and how long the whole still runs.
      const nx = nextStep(s.workout, s.elapsed);
      const soon = !a.done && s.clock.run && wait === 0 && a.left <= 3;
      const clock = a.done ? fmt.time(s.elapsed) : soon ? String(Math.ceil(a.left)) : fmt.time(a.left);
      planEl.classList.toggle('soon', soon);
      // Which interval: under way, or done and resting. My average: of the
      // step, or of the whole interval of over and under, once the session has
      // begun it (once a second); in the rest that of the interval done. Its
      // place is there all the time, so that nothing moves as it comes.
      const rep = !a.done && intervalOf(s.workout, a.i, s.reps);
      const mine = rep && s.part?.first === rep.first && (rep.n > 0 && !rep.on ? s.did : s.rec.current(s.part.at));
      const avg = rep && (mine?.secs >= 3 ? inUnit(mine.watts) + unit() : '–');
      const next = !s.clock.run ? T('Gepauzeerd', 'Paused', 'Pausiert', 'En pause') : nx ? (loose(nx.step) ? T(`daarna ${fmt.time(nx.step.s)} ${aimOf(nx.step)}`,
        `then ${fmt.time(nx.step.s)} ${aimOf(nx.step)}`,
        `danach ${fmt.time(nx.step.s)} ${aimOf(nx.step)}`,
        `puis ${fmt.time(nx.step.s)} ${aimOf(nx.step)}`) : T(`daarna ${fmt.time(nx.step.s)} op ${aimOf(nx.step)}`, `then ${fmt.time(nx.step.s)} at ${aimOf(nx.step)}`,
          `danach ${fmt.time(nx.step.s)} bei ${aimOf(nx.step)}`, `puis ${fmt.time(nx.step.s)} à ${aimOf(nx.step)}`))
        : a.done ? '' : T('laatste stap', 'last step', 'letzter Schritt', 'dernière étape');
      // A ramp test past where it ends for the FTP: as long as you can.
      const still = a.done ? null : remaining(s.workout, s.elapsed);
      const togo = still !== null && fmt.time(still);
      const lines = JSON.stringify([clock, rep?.n, rep?.on, avg, next, togo, which()]);
      if (lines !== planKey) {
        planKey = lines;
        fill(now, h('strong', {}, clock),
          rep?.n > 0 && h('b', { class: 'rep' + (rep.on ? '' : ' off') }, h('span', { class: 'sr' }, T('interval ', 'interval ', 'Intervall ', 'intervalle ')),
            `${rep.n}/${rep.of}`, !rep.on && h('span', { class: 'word' }, T(' klaar', ' done', ' fertig', ' terminé'))), stepAim,
          avg && h('span', { class: 'avg' }, T('gem. ', 'avg ', 'Ø ', 'moy. '), h('b', {}, avg)), wind?.el);
        fill(then, next && h('span', {}, next), togo && h('span', { class: 'togo' }, T(`nog ${togo}`, `${togo} to go`, `noch ${togo}`, `encore ${togo}`)));
        if (title.textContent !== which()) title.textContent = which();
        title.classList.toggle('cut', title.scrollWidth > title.clientWidth + 1);
      }
      // The workout's own words at their second, as it runs; not those skipped
      // over. After the countdown or a jump, from where the clock was just
      // set: the words at the very start of the workout, or of a step skipped
      // to, are said too.
      const tw = s.elapsed;
      const c = s.clock;
      const from = heardAt !== null && tw >= heardAt && tw - heardAt < 2 ? heardAt : tw - c.pos < 2 ? c.pos - 0.01 : null;
      if (from !== null && wait === 0) says.push(...words(s.workout, from, tw).map(x => [x, 10000]));
      heardAt = wait === 0 ? tw : null;
    } else if (s.watching) fill(now, h('strong', {}, fmt.time(time))); // who watches has no cycle computer to read it from
    else if (s.goals.length) {
      const lines = JSON.stringify([fmt.time(time), s.goals, t.hr]);
      if (lines !== planKey) {
        planKey = lines;
        fill(now, h('strong', {}, fmt.time(time)), stepAim);
        title.textContent = T('Doelen', 'Goals', 'Ziele', 'Objectifs');
        fill(then, h('span', {}, goalsText(s)));
      }
    }

    if (course) course.update({ d: onIt(s.watching ? look ?? 0 : r.d || 0) });
    if (wind) { wind.el.hidden = !!course?.seen; wind.at(heading(s.route, s.watching ? look ?? 0 : r.d || 0)); }

    // The one at the front, ringed yellow, as on the profile; who watches is not on the road.
    const places = [...(s.watching ? [] : [{ id: s.you, d: r.d ?? 0 }]), ...s.others];
    const furthest = s.others.length ? places.reduce((a, b) => (b.d > a.d ? b : a)).id : '';
    // What each tile says (hud.js, statOf): how far they are from me, by the
    // road's clock or in metres, and on my own my place; or how hard they push,
    // in a workout over 3 s, as the coach's screen has it, with the heart. In a
    // workout nobody has a place: my own says how hard. For who watches a ride
    // each one's place, and the gap to who is in front. Before the start none yet.
    const road = wait > 0 && s.watching ? null : s.field(), stat = statOf(!!s.workout), push = ['w', 'pct'].includes(stat);
    const gaps = s.workout ? (wait > 0 ? null : s.gaps()) : road;
    for (const tile of faces.children) {
      const id = tile.dataset.id, mine = id === s.you;
      tile.classList.toggle('first', id === furthest);
      const p = mine ? { power: v.power || 0, hr: v.hr } : s.others.find(o => o.id === id);
      const rider = s.room.riders.find(x => x.id === id);
      const live = tile.querySelector('.live');
      if (call.lost(id) || rider?.watch) continue;
      const rides = mine || p?.power > 0 || p?.speed > 0.5, idle = () => h('span', { class: 'idle' }, T('rijdt niet', 'not riding', 'fährt nicht', 'ne roule pas'));
      if (gaps && (!push || wait > 0) && !(mine && s.workout)) {
        const o = gaps.by.get(id);
        fill(live, mine ? placeOf(gaps) : o && (o.fin || rides)
          ? [s.watching && !s.workout && h('span', { class: 'gap' }, nth(o.place)), o.id !== gaps.from?.id && h('span', { class: 'gap' + (o.up ? ' up' : '') }, gapOf(o, stat))]
          : s.since > SET_OFF && idle());
        continue;
      }
      if ((!s.workout && !s.watching && !gaps) || (wait > 0 && !mine)) { fill(live); continue; }
      const ftp = mine ? r.ftp : p?.ftp || rider?.ftp || 200, x = !p ? 0 : s.workout ? shares.add(id, ms, p.power) : p.power || 0;
      fill(live, p && rides ? [h('span', { class: 'gap' }, stat === 'w' ? `${Math.round(x)} W` : fmt.pct(x / ftp) + (s.workout ? ' FTP' : '')),
        s.workout && p.hr > 0 && h('span', { class: 'beat' }, icon('heart'), p.hr)] : idle());
    }
    if (boardOn) board.update();

    // One line about the targets, only when one has been missed for a
    // while, and once more when it is put right. Riding free in a group: the
    // shelter of the wheel, or in a side wind of the echelon, or that it has no room left.
    let line = s.workout || t.watts || t.rpm || t.hr ? coach({ jp, jr, jh, t, v }) : '';
    if (line) { told = line; fixed = 0; } else if (told) { told = ''; fixed = ms; }
    if (!line && fixed && ms - fixed < 3000) line = T('Goed zo, weer op doel.', 'Good, on target again.',
      'Gut so, wieder auf Zielwert.', 'Bien, de nouveau dans la cible.');
    const saved = Math.round((1 - r.cf) * 100);
    const here = !line && placeName();
    if (here) line = here;
    line ||= choose?.line || '';
    const free = !line && !s.workout && s.others.length > 0, air = free && 1 - r.cf > FELT, among = free && s.lee?.among(s.you);
    if (air) line = (among === 'echelon' ? T('In de waaier: ', 'In the echelon: ', 'In der Windstaffel: ', 'Dans l’éventail : ')
      : '') + T(`${saved}% uit de wind`, `${saved}% less wind`, `${saved}% weniger Wind`, `${saved}% de vent en moins`);
    else if (among === 'gutter') line = T('Op de kant: de waaier is vol', 'In the gutter: the echelon is full',
      'An der Kante: Die Windstaffel ist voll', 'Au bord de la route : l’éventail est complet');
    // My best ride of this road beside me: how it stands.
    const best = !line && !s.watching && s.haunted();
    if (best) {
      const by = Math.abs(best.gap), x = by < 9.95 ? `${fmt.num(by, 1)} s` : secsOf(by);
      line = by < 0.05 ? T('Gelijk met je beste rit', 'Level with your best ride', 'Gleichauf mit deiner besten Fahrt', 'À égalité avec ta meilleure sortie')
        : best.gap > 0 ? T(`${x} voor op je beste rit`, `${x} ahead of your best ride`, `${x} vor deiner besten Fahrt`, `${x} d’avance sur ta meilleure sortie`)
        : T(`${x} achter op je beste rit`, `${x} behind your best ride`, `${x} hinter deiner besten Fahrt`, `${x} de retard sur ta meilleure sortie`);
    }
    // Passing, or at the front: the wind is yours. What that means, once.
    const front = racing(road);
    mo.tick(a, (v.cadence || 0) > 0 || w > 20);
    const lead = !line && front ? (front === 'lead' ? T('Op kop', 'On the front', 'Vorn im Wind', 'En tête') : T('Je haalt in', 'You are passing',
      'Du überholst', 'Tu doubles')) : '';
    if (lead) line = lead;
    // How to hand over, once on the way, and not over another note; not up a
    // climb, where the wheel saves little and the lead is no burden, nor in
    // the last kilometre of a race, where nobody hands it over.
    const busy = says.length || mo.on || document.getElementById('note').classList.contains('show');
    if (front === 'lead' && !toldLead && wait === 0 && !busy && s.grade < 0.04 && !(s.finish - r.d < 1000)) {
      toldLead = true;
      says.push([T('Op kop: er zit iemand in je wiel. Kop afgeven? Rij een poosje 10% rustiger, dan komt de volgende voorbij.',
        'On the front: someone sits on your wheel. Hand it over? Ride 10% easier for a while, and the next one comes past.',
        'Vorn im Wind: Jemand sitzt in deinem Windschatten. Führung abgeben? Fahr eine Weile 10% ruhiger, dann kommt der Nächste vorbei.',
        'En tête : quelqu’un est dans ta roue. Passer le relais ? Roule 10% moins fort un moment, et le suivant passe devant.'), 9000]);
    }
    say(says);
    // Else the coach's last word, once its note is gone.
    const quiet = !line && said && !document.getElementById('note').classList.contains('show');
    if (quiet) line = said;
    if (hintText.data !== line) hintText.data = line;
    const asked = among ? asks.echelon : air ? asks.draft : null;
    if (asked !== (hint.children[0] || null)) { hint.children[0]?.remove(); if (asked) hint.append(asked); }
    hint.classList.toggle('warn', !!told);
    hint.classList.toggle('said', !!quiet || !!here);
    hint.classList.toggle('lead', !!lead);

    const holds = s.holds, text = (el, x) => { if (el.textContent !== x) el.textContent = x; };
    text(count, wait > 0 && !holds ? String(Math.min(s.counts, Math.ceil(wait))) : '');
    waits.hidden = !holds;
    if (holds) {
      const secs = Math.ceil(wait - s.counts);
      text(waitsFor, waitText(s));
      text(waitsLong, T(`Nog hooguit ${secs} s`, `${secs} s at most`, `Noch höchstens ${secs} s`, `Encore ${secs} s au plus`));
      goNow.hidden = !s.starts;
    }
    if (wait === 0 && !began) {
      began = true;
      refresh();
      // Without a trainer: the button below connects one, when there is one
      // (acts); else a trainer is on its way, or the browser has no Bluetooth.
      const fix = !supported() ? T('Deze browser kan geen trainer verbinden; wat wel werkt, staat bij Trainer verbinden op het beginscherm.',
        'This browser cannot connect a trainer; what does work is under Connect your trainer on the home screen.',
        'Dieser Browser kann keinen Trainer verbinden; was geht, steht unter Trainer verbinden auf dem Startbildschirm.',
        'Ce navigateur ne peut pas connecter de home-trainer ; ce qui marche est indiqué sous Connecter le home-trainer sur l’accueil.')
        : sensors.slots.trainer ? T('Trap even, dan wordt je trainer wakker.', 'Pedal to wake your trainer up.',
          'Tritt kurz, dann wacht dein Trainer auf.', 'Pédale pour réveiller ton home-trainer.') : '';
      if (s.watching) {
        note(app.sideline ? T('Geen trainer, dus je coacht vanaf de kant: hier zie je ieders getallen. ',
          'No trainer, so you coach from the side: here you see everyone’s numbers. ',
          'Kein Trainer, also coachst du vom Rand aus: Hier siehst du die Werte aller. ',
          'Pas de home-trainer, tu coaches donc du bord de la route : tu vois ici les chiffres de tous. ')
          + (sensors.ready ? T('Fiets mee met de knop onderaan.', 'Ride along with the button below.',
            'Fahr mit dem Knopf unten mit.', 'Roule avec eux grâce au bouton du bas.')
            : fix || T('Verbind je trainer om toch mee te fietsen.', 'Connect your trainer to ride along after all.',
              'Verbinde deinen Trainer, um doch mitzufahren.', 'Connecte ton home-trainer pour rouler quand même.'))
          : s.leads ? T('Je leidt de training zonder fiets: hier zie je ieders getallen. Op De weg volg je de groep.',
            'You lead the workout without a bike: here you see everyone’s numbers. On The road you follow the group.',
            'Du leitest das Training ohne Rad: Hier siehst du die Werte aller. Unter Die Straße folgst du der Gruppe.',
            'Tu diriges l’entraînement sans vélo : tu vois ici les chiffres de tous. Sur La route, tu suis le groupe.')
            : T('Je kijkt mee zonder fiets: de weg volgt de groep.', 'You watch without a bike: the road follows the group.',
              'Du siehst ohne Rad zu: Die Straße folgt der Gruppe.', 'Tu regardes sans vélo : la route suit le groupe.'), { ms: 8000 });
      } else if (!sensors.ready) {
        // One that dropped out just now was told already.
        if (!dropped.size) note(T('Geen trainer verbonden: je staat stil op de weg. ', 'No trainer connected: you stand still on the road. ',
          'Kein Trainer verbunden: Du stehst still auf der Straße. ', 'Pas de home-trainer connecté : tu es à l’arrêt sur la route. ')
          + (fix || T('Verbind hem met de knop onderaan.', 'Connect it with the button below.',
            'Verbinde ihn mit dem Knopf unten.', 'Connecte-le avec le bouton du bas.')), { ms: 6000 });
      }
      // A guessed FTP, and what the trainer follows: one after the other.
      // A trainer that only measures follows nothing: you shift yourself.
      else {
        // A group's ride on a road: which ride it is, and when it is fair.
        const fair = !s.solo && s.route && !s.workout && modeText(s.plan);
        const guessed = s.workout && !me.ftp && T(`Je doelen rekenen met een geschatte FTP van ${myFtp()} W. Weet je hem? Zet hem bij Instellingen, rechtsboven.`,
          `Your targets use an estimated FTP of ${myFtp()} W. Know yours? Set it in Settings, top right.`,
          `Deine Ziele rechnen mit einer geschätzten FTP von ${myFtp()} W. Kennst du sie? Trag sie in den Einstellungen ein, oben rechts.`,
          `Tes cibles s’appuient sur une FTP estimée à ${myFtp()} W. Tu la connais ? Indique-la dans les Réglages, en haut à droite.`);
        const follows = !sensors.controls ? (s.workout
          ? T('Je trainer regelt zelf geen weerstand: schakel zelf, en trap je doel.',
            'Your trainer controls no resistance itself: shift yourself, and ride your target.',
            'Dein Trainer regelt selbst keinen Widerstand: Schalte selbst und tritt dein Ziel.',
            'Ton home-trainer ne règle pas lui-même la résistance : change de vitesse et tiens ta cible.')
          : course && T('Je trainer regelt zelf geen weerstand: je voelt de helling niet, je snelheid volgt hem wel. Schakel zelf.',
            'Your trainer controls no resistance itself: you do not feel the slope, your speed does follow it. Shift yourself.',
            'Dein Trainer regelt selbst keinen Widerstand: Du spürst die Steigung nicht, deine Geschwindigkeit folgt ihr aber. Schalte selbst.',
            'Ton home-trainer ne règle pas lui-même la résistance : tu ne sens pas la pente, mais ta vitesse la suit. Change de vitesse toi-même.'))
          : s.workout && course && (s.erg
            ? T('De trainer volgt de training; de helling bepaalt alleen je snelheid. Liever de helling voelen? Tik op ERG.',
              'The trainer follows the workout; the slope only sets your speed. Rather feel the slope? Tap ERG.',
              'Der Trainer folgt dem Training; die Steigung bestimmt nur deine Geschwindigkeit. Lieber die Steigung spüren? Tippe auf ERG.',
              'Le home-trainer suit l’entraînement ; la pente ne fixe que ta vitesse. Tu préfères sentir la pente ? Touche ERG.')
            : T('De trainer volgt de route: je voelt de helling en trapt je doel zelf.',
              'The trainer follows the route: you feel the slope and ride your target yourself.',
              'Der Trainer folgt der Strecke: Du spürst die Steigung und trittst dein Ziel selbst.',
              'Le home-trainer suit le parcours : tu sens la pente et tu tiens ta cible toi-même.'));
        // The time to beat, at the start: to this finish, or of a lap.
        const fin = s.finish && s.book[`${s.road}:fin:${s.long}`];
        const lapRec = !s.workout && !s.roams && s.home?.lat && s.book[s.road];
        const best = fin ? T(`Jouw record tot deze finish: ${fmt.time(fin.secs)}. Succes!`, `Your record to this finish: ${fmt.time(fin.secs)}. Good luck!`,
          `Dein Rekord bis zu diesem Ziel: ${fmt.time(fin.secs)}. Viel Erfolg!`,
          `Ton record jusqu’à cette arrivée : ${fmt.time(fin.secs)}. Bonne chance !`)
          : lapRec && T(`Jouw beste ${s.home.loop ? 'ronde' : 'tijd'} hier: ${fmt.time(lapRec.secs)}. Succes!`,
            `Your best ${s.home.loop ? 'lap' : 'time'} here: ${fmt.time(lapRec.secs)}. Good luck!`,
            `Deine beste ${s.home.loop ? 'Runde' : 'Zeit'} hier: ${fmt.time(lapRec.secs)}. Viel Erfolg!`,
            `Ton meilleur ${s.home.loop ? 'tour' : 'temps'} ici : ${fmt.time(lapRec.secs)}. Bonne chance !`);
        // The wide view, once: the first ride with others on the road.
        const wideTip = !store.get('wideSaid') && s.room.riders.length > 1 && store.set('wideSaid', true)
          && T('Tik links op het beeld voor een wijder beeld, ook van wie achter je rijdt. Tik rechts voor dichterbij, tot vanaf je fiets. Sleep om rond te kijken.',
            'Tap the left of the picture for a wider view, also of who rides behind you. Tap the right to come nearer, up to on your bike. Drag to look around.',
            'Tippe links auf das Bild für ein weiteres Bild, auch von denen hinter dir. Tippe rechts für näher heran, bis auf dein Rad. Zieh, um dich umzusehen.',
            'Touche la gauche de l’image pour une vue plus large, avec ceux derrière toi. Touche la droite pour te rapprocher, jusque sur ton vélo. '
              + 'Fais glisser pour regarder autour.');
        // Shifting on the screen, once, for a trainer that takes orders, as
        // long as nobody chose: it is off unless turned on (it was on).
        const gearsTip = sensors.controls && !s.erg && store.get('gears') == null && !store.get('gearsSaid') && store.set('gearsSaid', true)
          && T('Schakelen op het scherm (virtuele versnellingen) staat uit. '
            + 'Een trainer met één tandwiel, zoals een Zwift Cog? Zet ze aan bij Instellingen, onder Rijden.',
            'Shifting on the screen (virtual gears) is off. A trainer with one cog, such as a Zwift Cog? Turn them on in Settings, under Riding.',
            'Schalten auf dem Bildschirm (virtuelle Gänge) ist aus. Ein Trainer mit nur einem Ritzel, wie einem Zwift Cog? Schalte sie in den Einstellungen unter '
              + 'Fahren ein.',
            'Le changement de vitesse à l’écran (vitesses virtuelles) est désactivé. Un home-trainer à un seul pignon, comme un Zwift Cog ? Active-les dans les '
              + 'Réglages, sous Rouler.');
        // One after another, after what the workout itself says at its start, and none over a warning (a trainer lost).
        const tips = [fair, guessed, follows, best, wideTip, gearsTip].filter(Boolean), tell = () => {
          if (!el.isConnected || !tips.length) return;
          const warned = !!document.querySelector('#note.show.bad');
          if (!warned) note(tips.shift(), { ms: 8000 });
          setTimeout(tell, warned ? 1000 : 8000);
        };
        setTimeout(tell, Math.max(0, ...says.map(x => x[1])));
      }
    }
  }

  // ---------- every frame ----------

  let last = 0;
  let slow = 0;
  let wider = 0; // m further back than usual: the wide view
  let seat = bars ? 1 : 0; // how far the camera is from behind me onto my bike, 0 to 1, in GLIDE s
  const GLIDE = 1.1;
  const loop = t => {
    const t0 = performance.now();
    const past = last ? (t - last) / 1000 : 0, dt = Math.min(0.2, past);
    last = t;
    if (mo.due() || t - slow > 250) { slow = t; refresh(); numbers(); }
    // Positions move on 20 times a second; drawn more often, each is carried
    // on at its speed for the time since, so nothing stutters.
    const since = sinceLast(t, s.last);
    const d = s.watching ? follow(since, dt) : (s.ride.d ?? s.start) + (s.ride.d == null ? 0 : s.ride.speed * since);
    // Over a photo only the riders are drawn: the 3D world waits under it
    // (.photos hides it) for where there is none. A long route's is built a
    // piece at a time, where I ride (world3d.js's go).
    world3d?.go(d);
    if (was && world3d?.ready) { was.close(); was = null; }
    was?.go(d);
    const shown = world3d?.ready ? world3d : was, three = !!shown?.ready;
    // Not built here yet (at first, or after a jump): dark under its bar, not the drawn road.
    const dark = !three && (loads || (!!world3d && !world3d.waiting && !world3d.failed));
    if (dark !== el.classList.contains('dark3d')) { el.classList.toggle('dark3d', dark); world.clear(); }
    if (loading && world3d?.ready) { loading.done(); loading = null; }
    else if (loading) loading.update(world3d?.progress, t0);
    street?.update(d);
    const bare = !!street?.live;
    in3d = three && !bare && !s.watching;
    if (drags !== (three && !bare)) { drags = !drags; grip = null; scene.classList.toggle('drags', drags); }
    if (straighten) {
      const k = Math.exp(-6 * dt), { turn, tilt } = turned;
      straighten = Math.hypot(turn, tilt) * k > 0.004;
      turned = straighten ? { turn: turn * k, tilt: tilt * k } : { turn: 0, tilt: 0 };
    }
    if (bare && s.explorer) s.explorer.built = Infinity; // no world is waited for where a photo shows
    el.classList.toggle('photos', bare);
    // Whose photos, or whose map the 3D world or the drawn road is made from.
    const credit = bare ? street.by : three ? shown.by : dark ? '' : world.by;
    el.classList.toggle('credited', !!credit);
    if (by.textContent !== credit) by.textContent = credit;
    const v = sensors.now();
    // A trainer that gives no cadence still turns the legs while it gets power.
    const cad = v.cadence ?? ((v.power || 0) > 20 ? 85 : 0);
    // The camera: BACK m behind me, or in the wide view (not over photos)
    // back as far as who rides behind me, gliding there and back.
    const hue = s.hues;
    const moved = s.others.map(o => ({ ...o, d: o.d + (o.speed || 0) * since }));
    const view = three && !bare ? shown : world;
    if (turns) weather(past);
    view.setSky(sky);
    worldEl.sky = sky; // for the checks
    s.across = view.across && (d => view.across(d)); // the room the road in this picture has
    // The map in the corner: near me where I ride in its middle, or who watches where the group is.
    if (corner) {
      const here = spot(s.route, d);
      corner.update(!s.watching && { ...here, c: hue.get(s.you) }, here,
        moved.map(o => ({ ...spot(s.route, o.d), c: hue.get(o.id) || hexOf() })));
    }
    // From the wide view it comes behind me first, and then onto my bike; and so back.
    const to = wide && !bare ? wideBack(d, moved.map(o => o.d)) - BACK : 0, onto = !in3d ? +bars : bars && wider < 8 ? 1 : 0;
    seat += Math.max(-dt / GLIDE, Math.min(dt / GLIDE, onto - seat));
    if (!in3d) seat = onto;
    const glide = in3d ? seat * seat * (3 - 2 * seat) : 0;
    wider += (to - wider) * Math.min(1, dt * (bars ? 2.5 : 1.5)) * (to > wider ? 1 - glide : 1);
    // Each on its own line across the road, round who is beside (engine/bunch.js).
    // Everyone in front of the camera, so one coming up or seen as the camera
    // goes back is drawn as soon as it is in the picture, not only once it is
    // beside me.
    const line = moved.filter(o => o.d > d - BACK - wider - ALONG), ghost = !s.watching && s.haunted((t - performance.now()) / 1000);
    const front = s.bunch.order[0], mine = s.bunch.of(s.you, d, since);
    // The frame: between the tiles and the profile, as far as the camera has
    // gone back; from my bike all of it down to the profile, so that my hands are not under that. In zen nothing lies over the picture:
    // no frame, all of it.
    const k = Math.min(1, wider / 10), part = (a, b, c) => Math.round((a + (b - a) * k) * (1 - glide) + c * glide);
    const frame = zen ? null : !free || !between ? free
      : { ...free, y: part(free.y, between.y, free.y), h: part(free.h, between.h, between.y + between.h) };
    if (!dark || bare) view.draw({
      route: road()?.loop ? road() : s.route, lines: across,
      d, dt, past, clock: (s.now() + t - performance.now()) / 1000, bare, eye: mine.side, frame, wider, bars: glide, turned, riders: [
        // In zen no names over us either: no text at all. My weight, which only my device knows, for my build.
        !s.watching && { id: s.you, who: myName(), ...looksOf(me), kg: me.kg, d, me: true, color: hexOf(me.color), cadence: cad,
          ...mode(s.you, s.ride.power, s.ride.ftp, cad, dt), v: s.ride.v, ...mine,
          ...(wider > 5 && !zen && called !== 'none' ? { name: T('Jij', 'You', 'Du', 'Toi'), hue: hue.get(s.you) } : {}) },
        ...line.map(o => {
          const r = s.room?.riders.find(x => x.id === o.id);
          return { id: o.id, who: r?.name, ...looksOf(r), d: o.d, color: hexOf(r?.color), name: !zen && nameShows(called, r) ? r?.name : '', hue: hue.get(o.id),
            cadence: o.cadence,
            ...mode(o.id, o.power, o.ftp || r?.ftp, o.cadence, dt), lead: o.id === front,
            v: o.speed || 0, ...s.bunch.of(o.id, o.d, since) };
        }),
        // My best ride, on the other side of the lane, so that it does not ride through me.
        ghost && { id: 'ghost', ghost: true, who: myName(), ...looksOf(me), kg: me.kg, d: ghost.d, color: hexOf(me.color), cadence: 85, v: ghost.v,
          side: (mine.side || 0) + ((mine.side || 0) > 0 ? -0.9 : 0.9), name: zen || called === 'none' ? '' : T('Je beste', 'Your best', 'Deine beste',
            'Ton record'), hue: hue.get(s.you) },
      ].filter(Boolean),
    });
    // On the profile: all of us, a dot each; who watches has none. With the
    // speeds and where each was when, for the gaps between the groups.
    course?.draw(onIt(d), [!s.watching && { d: onIt(d), color: hue.get(s.you), name: me.name, me: true, speed: s.ride.speed, trail: s.trails.get(s.you) }, ...s.others.map(o => {
      const r = s.room?.riders.find(x => x.id === o.id);
      return { d: onIt(o.d + (o.speed || 0) * since), color: hue.get(o.id), name: r?.name, speed: o.speed, trail: s.trails.get(o.id) };
    })].filter(Boolean), s.since, ghost ? ghost.d : null);
    meter?.add(performance.now() - t0, three && !bare ? shown : null);
  };
  // Who watches: just behind the middle of the group, gliding along with it.
  const follow = (since, dt) => {
    const at = s.others.map(o => o.d + (o.speed || 0) * since).sort((a, b) => a - b);
    if (!at.length) return look ?? s.start;
    const to = at[Math.floor((at.length - 1) / 2)] - 6;
    look = look === null || Math.abs(to - look) > 200 ? to : look + (to - look) * Math.min(1, dt * 2);
    return look;
  };
  // How each rides, by its effort: relaxed, racing, sprinting or climbing (rider3d.js's riding).
  const modes = new Map();
  const mode = (id, watts, ftp, cadence, dt) => {
    const o = riding(modes.get(id) || {}, (watts || 0) / (ftp || 250), cadence, dt);
    modes.set(id, o);
    return { racing: o.racing, sprinting: o.sprinting, climbing: o.climbing };
  };
  refresh();
  numbers();
  const rest = pictures(loop);
  return { el, refresh, leave: stop, close: () => { rest(); mo.close(); document.querySelector('#note.passing')?.classList.remove('show');
    street?.close(); world3d?.close(); was?.close(); choose?.close(); removeEventListener('keydown', calm); sensors.presses.delete(press); } };
}
