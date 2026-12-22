// On the bike. Big numbers, few buttons, nothing to aim at.
import { sensors, supported } from '../ble/sensors.js';
import { call } from '../call.js';
import { Mean, leaderOf } from '../engine/group.js';
import { keepsLeft } from '../engine/lands.js';
import { lines } from '../engine/lines.js';
import { BIKE_LEN } from '../engine/physics.js';
import { FELT, gaps, leads, standings, wheels } from '../engine/race.js';
import { place, spot } from '../engine/route.js';
import { BACK, abreast, wideBack } from '../engine/scenery.js';
import { skyOf } from '../engine/sky.js';
import { Trace, afterStairs, hrZone, intervalOf, judge, length, loose, nextStep, powerMargin, remaining, stairsOf, startOf, words, zoneOf }
  from '../engine/workout.js';
import { changeMe } from '../main.js';
import { KINDS, profileSheet } from './me.js';
import { net } from '../net.js';
import { GEARS, myFtp, myMaxHr, myName, setOwn } from '../session.js';
import { me, store } from '../store.js';
import { JERSEYS, T, ZONES, beep, btn, choice, fill, fmt, h, icon, inkOn, note, placeNote, relive, sheet, stepper } from '../ui.js';
import { Course } from '../view/course.js';
import { Loading, bakeBar } from '../view/loading.js';
import { Meter } from '../view/meter.js';
import { Google, Street } from '../view/street.js';
import { World } from '../view/world.js';
import { riding } from '../view/rider3d.js';
import { World3D, detail3d, textures3d, worldOf } from '../view/world3d.js';
import { bars, ridden } from './graphs.js';
import { cornerMap } from './map.js';
import { mapillary, picture, setPicture, source } from './picture.js';
import { ask, meaning } from '../words.js';
import { keyNow, stateNow } from '../worlds.js';
import { lockToggle, seatActs, watchMe } from './lobby.js';
import { chatSheet, coachBoard, codesSheet, modeText, ownText, riderBits } from './coach.js';

const HISTORY = 120; // s of power and heart rate behind their numbers
const LOW = 400;     // px: a picture lower than this, a phone on its side, is low
// What a tile shows; a tap gives the next.
const FIELDS = { power: ['w', 'wkg'], speed: ['kmh', 'vam'], dist: ['km', 'time', 'clock'] };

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

export function rideScreen(app) {
  const s = app.session;
  const worldEl = h('canvas', { class: 'world', 'aria-hidden': 'true' });
  const streetEl = h('canvas', { class: 'street', 'aria-hidden': 'true' });
  const frame = h('iframe', { class: 'street', title: 'Street View', tabindex: '-1' });
  const by = h('small', { class: 'by' });
  const count = h('div', { class: 'count', 'aria-live': 'assertive' });
  // One line over the road. Beside how much out of the wind, a ? for what
  // that is; the words change in place, so a tap on it is not lost.
  const hintText = new Text();
  const hint = h('div', { class: 'shelter', 'aria-live': 'off' }, hintText);
  const windAsk = ask('draft');
  // The race: my place, who is just ahead and behind and how far in seconds
  // and metres, the line. A few others: all of them; more: all on a tap.
  // The button beside the place, not under it: no row more over the road.
  let everyone = false;
  const standing = h('strong');
  const raceAll = h('button', { type: 'button', class: 'all', hidden: true, onclick: () => { everyone = !everyone; } });
  const raceList = h('div', { class: 'list' });
  const race = h('div', { class: 'race' }, h('div', { class: 'head' }, standing, raceAll), raceList);
  const faces = h('div', { class: 'faces' });
  const power = h('strong', { class: 'power' }, '0');
  const powerUnit = h('span', {}, 'W');
  const aim = h('div', { class: 'aim' });
  const small = {};
  const sparks = { power: spark('s-power'), hr: spark('s-hr') };
  const shows = { power: 'w', speed: 'kmh', dist: 'km' };
  for (const [k, v] of Object.entries(store.get('fields') || {})) if (FIELDS[k]?.includes(v)) shows[k] = v;
  // A number that is not plain says what it is, as it comes.
  const SAYS = { wkg: () => T('W/kg: je watts gedeeld door je gewicht.', 'W/kg: your watts divided by your weight.'),
    vam: () => T('VAM: hoeveel meter je per uur klimt, over de laatste minuut.', 'VAM: how many metres an hour you climb, over the last minute.') };
  const flip = k => {
    shows[k] = FIELDS[k][(FIELDS[k].indexOf(shows[k]) + 1) % FIELDS[k].length];
    store.set('fields', { ...shows });
    if (SAYS[shows[k]]) note(SAYS[shows[k]]());
    numbers();
  };
  const tapHint = () => h('span', { class: 'sr' }, T(', tik om te wisselen', ', tap to switch'));
  const metric = (k, unit, flips) => h(flips ? 'button' : 'div', { type: flips ? 'button' : null, class: 'metric m-' + k, onclick: flips ? () => flip(flips) : null },
    (small[k] = h('b', {}, '–')), h('span', {}, unit), flips && tapHint(), k === 'hr' && sparks.hr.el);
  const watts = h('button', { type: 'button', class: 'watts', onclick: () => flip('power') }, sparks.power.el, power, powerUnit, tapHint());
  const planEl = h('div', { class: 'plan' });
  const coachEl = h('div', { class: 'coachbar', role: 'group', 'aria-label': T('Coach', 'Coach') });
  const acts = h('div', { class: 'acts' });
  const callEl = h('div', { class: 'callbtns' });
  // Settings: tap your own name, or the button top right. ours: a route of
  // routes.json, which may have street photos; one's own GPX tells where it
  // starts, often at home.
  const ours = !!s.route?.lat && app.roads.some(r => r.id === s.plan?.route);
  const settings = () => profileSheet(app, { riding: true, world: !!worldOf(s.plan?.route, s.route), street: ours, onMap: !!s.route?.lat });
  const gear = btn(T('Instellingen', 'Settings'), settings, { ic: 'tune', bare: true, cls: 'gear-btn' });
  // The road's heights, when it has them: where I am, and what comes.
  const land = app.roads.find(r => r.id === s.plan?.route)?.land;
  const keep = keepsLeft(land) ? -1 : 1; // the side of the road we keep to, as its country drives: 1 right, -1 left
  // The profile and the map in the corner show as much, the road around me
  // or the whole route: a tap on either changes both. Kept on the device
  // (an older app kept 'close' too: near).
  let zoom = store.get('zoom') === 'all' ? 'all' : 'near';
  const flipZoom = () => { zoom = zoom === 'all' ? 'near' : 'all'; store.set('zoom', zoom); course?.show(zoom); corner?.show(zoom); };
  const course = s.route && !s.route.flat ? new Course(s.route, { zoom, tap: flipZoom, finish: s.finish, land }) : null;
  // Zen, a rider sitting cross-legged: only the picture and the riders; all
  // else over it goes (css), and the ride goes on under it. A tap again, or
  // Escape, brings it back. Kept on the device.
  let zen = store.get('zen') === true;
  const zenBtn = btn('Zen', () => setZen(!zen), { ic: 'lotus', bare: true, cls: 'zen-btn', 'aria-pressed': String(zen),
    title: T('Zen: alleen de weg en de fietsers, verder niets', 'Zen: only the road and the riders, nothing else') });
  const setZen = on => { zen = on; store.set('zen', on); zenBtn.setAttribute('aria-pressed', String(on)); refresh(); };
  const calm = e => { if (e.key === 'Escape' && zen && !document.querySelector('dialog[open]')) setZen(false); };
  addEventListener('keydown', calm);
  // Top right, beside the riders' tiles, two rows high: the settings (3D or
  // 2D, big numbers and the meter are there), and zen last, where it stays
  // alone in zen.
  const tools = h('div', { class: 'tools' }, gear, zenBtn);
  // The picture fills the screen; all else lies over it. A tap on it, and
  // only on it, gives the wide view and back: the camera further back and
  // higher, over who rides behind me. Kept on the device.
  let wide = store.get('wide') === true;
  const flipWide = () => { wide = !wide; store.set('wide', wide); scene.setAttribute('aria-pressed', String(wide)); el.classList.toggle('wide', wide); };
  const scene = h('div', { class: 'scene', role: 'button', tabindex: '0', 'aria-pressed': String(wide),
    'aria-label': T('Wijd beeld, ook wie achter je rijdt', 'Wide view, also who rides behind you'), onclick: flipWide,
    onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flipWide(); } } }, streetEl, worldEl);
  const viewEl = h('div', { class: 'view' + (course ? ' has-course' : '') }, by, hint, count, race, course?.el, callEl);
  const el = h('section', { class: 'ride' + (s.workout ? ' training' : '') + (wide ? ' wide' : '') },
    scene, viewEl,
    h('div', { class: 'top' }, faces, tools), h('div', { class: 'dash' }, h('div', { class: 'main' }, watts, aim),
      h('div', { class: 'metrics' }, metric('rpm', 'rpm'), metric('hr', 'bpm'), metric('kmh', 'km/h', 'speed'), metric('km', 'km', 'dist'))),
    planEl, h('div', { class: 'controls' }, coachEl, acts));

  // The coach's screen: everyone's numbers, instead of the road. Who leads
  // without a bike starts there (also when the start just made it so, and
  // the room has yet to say: net.watch); who rides opens it top right.
  let boardOn = (s.watching || net.watch) && s.leads;
  const board = s.solo ? null : coachBoard(s, { open: x => riderSheet(x), road: () => { boardOn = false; refresh(); } });
  if (board) el.append(board.el);
  // Who watches has no rider: the road follows the group.
  let look = null;

  // The season, the time of day and the weather the host chose, or as now
  // where the route lies: in the drawn world and the 3D one.
  const sky = skyOf(s.plan?.sky, s.route?.lat?.[0] ?? 52);
  const world = new World(worldEl);
  world.setSky(sky);
  // The start, the finish, the climbs, the sprint and the cobbles, as lines across the road.
  const across = lines(s.route, s.finish, land);

  // The 3D world where the route has one, in 3D and under street view; while
  // it is first built the view is dark, and where it cannot be, or while the
  // server still bakes it, the drawn one goes on. Built anew for another
  // detail or the textures turned, the one before is drawn until it is
  // ready (was). And the meter of what drawing costs, for who wants to see.
  let world3d = null;
  let was = null;
  let broken = false; // the 3D world failed on this device: not again this ride
  let meter = null;
  let loading = null;
  const view = el.querySelector('.view');
  function pickWorld() {
    const id = picture() !== '2d' && !broken && s.route ? worldOf(s.plan?.route, s.route) : null;
    // Another level of detail, or the textures on or off: built anew.
    if (world3d && (world3d.detail !== detail3d() || world3d.textures !== textures3d())) {
      if (world3d.ready) { was?.close(); was = world3d; } else world3d.close();
      world3d = null;
    }
    // Back to what the one before was built for: that one again.
    if (!world3d && was?.detail === detail3d() && was.textures === textures3d()) { world3d = was; was = null; }
    if (id && !world3d) world3d = new World3D(world, id, s.route, sky, across);
    if (world3d?.failed) {
      note(world3d.failed === 'no world' ? T('Deze server heeft geen 3D-wereld van deze route; de getekende weg gaat door.',
        'This server has no 3D world of this route; the drawn road goes on.')
        : T('De 3D-wereld lukt hier niet; de getekende weg gaat door.', 'The 3D world does not work here; the drawn road goes on.'));
      console.warn('3D:', world3d.failed);
      broken = true;
      // Not for good where it failed beside the one before (two at once).
      if (picture() === '3d' && !was) setPicture('2d');
    }
    if (world3d && (!id || world3d.failed)) { world3d.close(); world3d = null; }
    if (was && !world3d) { was.close(); was = null; }
    // While it builds the piece here: how far it is. Not while the server
    // still bakes that piece: its own bar says so.
    if (loading && (loading.of !== world3d || world3d.waiting)) { loading.el.remove(); loading = null; }
    if (world3d && !world3d.ready && !world3d.waiting && !loading) { count.before((loading = new Loading()).el); loading.of = world3d; }
    pickBake();
    const wants = store.get('resources') === true;
    if (wants && !meter) view.append((meter = new Meter()).el);
    if (!wants && meter) { meter.el.remove(); meter = null; }
    pickStreet();
  }
  // A route of one's own while the server still builds its world: a slim
  // bar of how far, as in the lobby, until it is done (worlds.js asks); its
  // place: measure.
  let bake = null;
  function pickBake() {
    const key = s.plan?.route === 'gpx' && app.config.worlds && s.route?.lat ? keyNow(s.route) : '';
    const st = key ? stateNow(key) : null, on = st?.state === 'queued' || st?.state === 'baking';
    if (on && !bake) view.append((bake = bakeBar('bake-bar')).el);
    if (!on && bake) { bake.el.remove(); bake = null; }
    bake?.set(st);
  }
  // Street view, for who chose it, where the server offers it, and only on
  // one of our routes: open photos (with the server's Mapillary token, or
  // the rider's own) or Google's. Nothing is asked in 2D or 3D.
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
  let free = null, between = null;
  const measure = () => {
    const a = scene.getBoundingClientRect(), v = view.getBoundingClientRect();
    const low = v.height < LOW;
    el.classList.toggle('low', low);
    free = { x: Math.round(v.left - a.left), y: 0, w: Math.round(v.width), h: Math.round(v.bottom - a.top) };
    const boxes = xs => xs.map(x => x?.getBoundingClientRect()).filter(r => r?.height);
    const top = Math.round(v.top - a.top), end = Math.min(free.h, ...boxes([course?.el, hint]).map(r => Math.round(r.top - a.top - 4)));
    const over = !low ? top : Math.max(top, ...boxes([race, ...tools.children, meter?.el]).map(r => Math.round(r.bottom - a.top + 4)));
    between = [over, top, 0].map(y => ({ ...free, y, h: end - y })).find(f => f.h > 40) || free;
    if (!bake) return;
    const keep = boxes([race, ...tools.children, meter?.el, callEl, course?.el, hint]);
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

  // ---------- the plan: the workout; the road is in the profile above ----------

  const graph = s.workout ? bars(s.workout) : null;
  const head = h('i', { class: 'playhead' });
  // This step: how long still, which interval, my average, which session.
  // Then: what comes, how long the whole still runs.
  const now = h('div', { class: 'step' });
  const then = h('div', { class: 'then' });
  // What I rode, over the bars.
  const trace = s.workout ? new Trace() : null;
  fill(planEl, now, then, graph && h('div', { class: 'graph-box' }, graph, head));

  // ---------- slow things: buttons, faces; when the room or the call changes ----------

  // The host and the coach: the roles, the places, the lock, during the ride too.
  const boss = () => !s.solo && !!s.room && (s.room.host === s.you || s.room.coach === s.you);
  const riderSheet = was => sheet(was.name, (_, close) => {
    const r = s.room?.riders.find(x => x.id === was.id) || was; // as it is now: away, asked for
    const adj = s.clock.adj?.[r.id] || 1;
    // Who asks for the place is answered first.
    const group = boss() && [h('h3', {}, T('In de groep', 'In the group')), seatActs(s.room, r, close), lockToggle(s.room)];
    return [riderBits(s, r, close), !!r.ask && group, s.leads && s.workout && !r.watch && [
      h('p', {}, T('Maak het voor één rijder zwaarder of lichter. Iedereen ziet alleen zijn eigen watts.',
        'Make it harder or easier for one rider. Everyone sees only their own watts.')),
      h('div', { class: 'field' }, h('b', {}, T(`Niveau van ${r.name}`, `Level of ${r.name}`)),
        stepper(r.name, fmt.pct(adj), x => s.op('adj', Math.round((adj + x * 0.05) * 100) / 100, r.id))),
      // What the rider set themselves comes on top: the coach sees it.
      r.own && h('p', { class: 'hint' }, T(`Eigen niveau van ${r.name}: ${ownText(r.own)}, bovenop dit.`,
        `${r.name}’s own level: ${ownText(r.own)}, on top of this.`)),
      // A guessed FTP is often off: the coach is the one to see it.
      r.est && h('p', { class: 'hint' }, T(`De FTP van ${r.name} is geschat: ${r.ftp} W. Te zwaar of te licht? Dan helpt dit.`,
        `${r.name}’s FTP is estimated: ${r.ftp} W. Too hard or too easy? This helps.`))],
    !r.ask && group];
  }, { live: () => JSON.stringify([s.clock.adj, s.room?.locked, s.room?.riders.find(x => x.id === was.id)]) });
  // A ceiling of the heart rate is a share of each rider's maximum (hr), or
  // of their threshold heart rate (lt), which may go a little over it. Which
  // one can be chosen before there is a ceiling: kept here until then.
  let kind = 'hr';
  const targetSheet = () => sheet(T('Extra doelen', 'Extra targets'), draw => {
    const c = s.clock;
    const put = (op, x) => { s.op(op, x); relive(); }; // alone it is so at once, in a group when the room says it
    const rpm = c.rpm || 0;
    const by = (kind = c.lt ? 'lt' : c.hr ? 'hr' : kind);
    const hr = c[by] || 0;
    const top = by === 'lt' ? 1.1 : 1;
    const of = by === 'lt' ? T('Van ieders eigen drempelhartslag', 'Of each rider’s own threshold heart rate') : T('Van ieders eigen maximum', 'Of each rider’s own maximum');
    return [
      h('div', { class: 'field' }, h('span', {}, h('b', {}, T('Trapfrequentie', 'Cadence'), ask('cadence')),
        h('small', {}, T('Voor iedereen gelijk', 'The same for everyone'))),
        stepper(T('Trapfrequentie', 'Cadence'), rpm ? rpm + ' rpm' : T('uit', 'off'),
        x => put('rpm', rpm ? (rpm + x * 5 < 60 ? 0 : Math.min(120, rpm + x * 5)) : 90))),
      h('div', { class: 'field' }, h('span', {}, h('b', {}, T('Hartslag hooguit', 'Heart rate at most'), ask(by === 'lt' ? 'lthr' : 'heart')),
        h('small', {}, s.workout ? of + T('. Wie erboven komt, krijgt vanzelf minder watt.', '. Above it, the watts ease off by themselves.') : of)),
        stepper(T('Hartslag', 'Heart rate'), hr ? fmt.pct(hr) : T('uit', 'off'),
        x => put(by, hr ? (hr + x * 0.05 > top + 0.001 ? 0 : Math.max(0.6, Math.round((hr + x * 0.05) * 100) / 100)) : by === 'lt' ? 0.95 : 0.85))),
      h('div', { class: 'field' }, h('b', {}, T('Hartslag in % van', 'Heart rate as % of')),
        choice(T('Hartslag in % van', 'Heart rate as % of'), [['hr', T('maximum', 'maximum')], ['lt', T('drempel', 'threshold')]], by,
        v => { kind = v; if (v === by) return; if (hr) { s.op(by, 0); put(v, Math.min(v === 'lt' ? 1.1 : 1, hr)); } else draw(); })),
      (rpm > 0 || hr > 0) && btn(T('Beide uit', 'Both off'), () => { s.op('rpm', 0); put(by, 0); }, { cls: 'wide' }),
      // How far each rider may make the workout harder or easier themselves.
      !s.solo && s.workout && !s.test && h('div', { class: 'field' }, h('span', {}, h('b', {}, T('Eigen niveau', 'Own level'), ask('own')),
        h('small', {}, T('Zo ver mag ieder het zelf zwaarder of lichter zetten', 'How far each rider may make it harder or easier themselves'))),
        stepper(T('Eigen niveau', 'Own level'), c.own ? '±' + fmt.pct(c.own) : T('uit', 'off'),
          x => put('own', Math.min(0.1, Math.max(0, Math.round(((c.own || 0) + x * 0.01) * 100) / 100))))),
    ];
  }, { live: () => JSON.stringify([s.clock.rpm, s.clock.hr, s.clock.lt, s.clock.own]) });
  // Kept, or deleted after a second question that says what goes, and in a
  // group what the group has already.
  const stop = () => {
    let sure = false;
    sheet(T('Stoppen met rijden?', 'Stop riding?'), (draw, close) => (sure ? [
      h('p', {}, T('Deze rit wordt niet bewaard op dit apparaat, en gaat nergens heen: niet naar Strava, intervals.icu of Endurain. Terughalen kan niet.',
        'This ride is not kept on this device, and goes nowhere: not to Strava, intervals.icu or Endurain. It cannot be brought back.')),
      !s.solo && h('p', {}, T('De groep krijgt je getallen na de rit niet. Wat hij al heeft, zoals je tijden, houdt hij tot de volgende rit.',
        'The group does not get your numbers after the ride. What it has already, such as your times, it keeps until the next ride.')
        + (app.config.games ? T(' Deze server houdt bij dat je meereed, en hoe ver.', ' This server keeps a note that you rode along, and how far.') : '')),
      btn(T('Ja, verwijder de rit', 'Yes, delete the ride'), () => { close(); app.finish({ drop: true }); }, { cls: 'wide big danger' }),
      btn(T('Nee, terug', 'No, back'), () => { sure = false; draw(); }, { cls: 'wide' }),
    ] : [
      btn(T('Verder rijden', 'Keep riding'), close, { cls: 'wide big' }),
      s.watching ? btn(T('Stop met kijken', 'Stop watching'), () => { close(); app.finish(); }, { cls: 'go wide big' })
        : [btn(T('Stop en bewaar mijn rit', 'Stop and save my ride'), () => { close(); app.finish(); }, { cls: 'go wide big' }),
          btn(T('Stop en verwijder de rit', 'Stop and delete the ride'), () => { sure = true; draw(); }, { cls: 'wide' })],
      !s.solo && !net.room?.follows && (net.room?.host === s.you || net.room?.coach === s.you)
        && btn(T('Stop de rit voor iedereen', 'Stop the ride for everyone'), () => { close(); net.send({ t: 'stop' }); }, { cls: 'wide danger' }),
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
    note(T('Volgende stap. Per ongeluk? Tik op Terug.', 'Next step. By accident? Tap Back.'));
    refresh();
    setTimeout(() => { if (undo === u) { undo = null; refresh(); } }, 6000);
  };
  const back = () => {
    if (undo) s.op('seek', undo.pos + (Date.now() - undo.at) / 1000);
    else s.skip(-1);
    undo = null;
    refresh();
  };

  // The level by 1%. Taps quicker than the room answers add up: the level
  // asked for counts for a moment.
  let asked = null;
  const level = x => {
    const was = asked && performance.now() - asked.at < 1500 ? asked.x : s.clock.level;
    asked = { x: Math.min(1.5, Math.max(0.5, Math.round((was + x * 0.01) * 100) / 100)), at: performance.now() };
    s.op('level', asked.x);
    refresh();
  };
  // The demo trainer, alone on a route: anywhere on it at a slide, to see a
  // climb or a stretch without riding there (Session.jump). While it is not
  // moved it shows where I ride (numbers).
  let moving = false;
  const whereText = new Text();
  const kmOf = x => `km ${fmt.km(x, 1)}`;
  const where = s.solo && s.route?.lat && h('input', { type: 'range', min: 0, max: Math.round(s.route.total), step: 10, value: 0,
    oninput: e => { moving = true; showWhere(+e.target.value); }, onchange: e => { moving = false; s.jump(+e.target.value); } });
  const showWhere = x => {
    const text = T(`Plek: ${kmOf(x)}`, `Place: ${kmOf(x)}`);
    if (whereText.data !== text) { whereText.data = text; where.setAttribute('aria-valuetext', kmOf(x)); }
  };
  const whereField = where && h('label', { class: 'slide' }, h('small', {}, whereText), where);
  if (where) showWhere(0);

  // ERG on and off with a tap, as in the settings: a sprint on the route's
  // resistance, and back.
  const flipErg = () => {
    changeMe({ erg: !me.erg });
    note(me.erg ? T('ERG aan: de trainer zet je vermogen, je hoeft niet te schakelen.', 'ERG on: the trainer sets your power, no shifting.')
      : T('ERG uit: je voelt de route en trapt je doel zelf.', 'ERG off: you feel the route and ride your target yourself.'));
  };

  // The coach's bar on one line: the tools with their names where those
  // fit, the bar and each name in its button, else their icons alone (css).
  // Again when the bar or its width changes.
  let fitted = '';
  const fit = () => {
    const key = `${drawn}|${coachEl.clientWidth}`;
    if (key === fitted) return;
    fitted = key;
    coachEl.classList.remove('icons');
    coachEl.classList.toggle('icons', [coachEl, ...coachEl.querySelectorAll('.btn')].some(e => e.scrollWidth > e.clientWidth + 1));
  };

  let drawn = '';
  // The map in the corner, where the route is on the map and it is chosen
  // (settings): made as it is turned on.
  let corner = null;
  const pickCorner = () => {
    const on = !!s.route?.lat && store.get('corner') === true;
    if (on && !corner) viewEl.append((corner = cornerMap(s.route, app.config.tiles, { zoom, tap: flipZoom })).el);
    else if (!on && corner) { corner.el.remove(); corner = null; }
  };
  function refresh() {
    pickWorld();
    pickCorner();
    el.classList.toggle('big', store.get('big') === true);
    // Zen on the road only: the coach's screen is no picture.
    el.classList.toggle('zen', zen && !boardOn);
    fit();
    measure();
    const room = s.room;
    if (!room) return;
    const c = s.clock;
    // A ramp test, alone: on its stairs, who cannot go on ends it.
    const st = s.test && s.solo && stairsOf(s.workout);
    const climbing = !!st && s.elapsed >= startOf(s.workout, st.from) && s.elapsed < afterStairs(s.workout);
    // Who no longer leads leaves the coach's screen: the watts and the
    // word to everyone are the leader's.
    if (!s.leads) boardOn = false;
    const key = JSON.stringify([room.riders.map(r => [r.id, r.name, r.on, r.color, !!call.video(r.id), call.lost(r.id), r.call?.mic, r.ask, r.watch, !!r.call, r.own]),
      s.you, room.coach, room.host, room.follows, c.run, c.level, c.rpm, c.hr, c.lt, c.own, call.in, call.mic, call.cam, call.busy, call.up > 0, !!sensors.demo,
      KINDS().map(([k]) => sensors.slots[k]?.state), !!undo, s.workout && s.elapsed >= length(s.workout), climbing, me.erg, s.shifts, s.gear, boardOn, s.leads, s.watching]);
    if (key === drawn) return;
    drawn = key;
    el.classList.toggle('boarded', !!board && boardOn);
    el.classList.toggle('watching', s.watching);
    if (boardOn) board.reset(); // the pictures go there
    // Faces: the others first, me last. Who watches without a bike only
    // when in the call; not me then: I have no rider.
    const shown = room.riders.filter(r => !r.watch || (r.call && r.id !== s.you));
    const group = room.riders.length > 1;
    el.classList.toggle('alone', !group);
    el.classList.toggle('many', shown.length > 2);
    const order = [...shown.filter(r => r.id !== s.you), ...shown.filter(r => r.id === s.you)];
    if (group) {
      fill(faces, order.map(r => {
        const v = boardOn ? null : call.video(r.id);
        const mineTile = r.id === s.you;
        const level = s.leads && !!s.workout && !s.solo && !r.watch;
        // Someone asks for this place: the host and the coach say yes or no
        // here. Its border says so; a word more would squeeze the others.
        const asks = !!r.ask && boss();
        const label = mineTile ? T('Jij: instellingen', 'You: settings')
          : asks ? T(`${r.ask} vraagt om de plek van ${r.name}`, `${r.ask} asks for ${r.name}’s place`)
            : level ? T(`Niveau van ${r.name} aanpassen`, `Change the level of ${r.name}`)
              : boss() ? T(`${r.name}: rol en plek`, `${r.name}: role and place`)
                : T(`${r.name}: duim omhoog, beeld en uitleg`, `${r.name}: thumbs-up, picture and what it means`);
        const role = r.watch && h('span', { class: 'role' }, leaderOf(room) === r.id ? T('coacht', 'coaches') : T('kijkt mee', 'watching'));
        // Every tile is a button: the picture large, a thumbs-up, what its
        // share means; for the coach and the host more.
        const f = h('button', { type: 'button', class: 'tile' + (r.on ? '' : ' away') + (mineTile ? ' mine' : '') + (asks ? ' asked' : ''), 'data-id': r.id,
          style: { '--c': JERSEYS[r.color], '--on': inkOn(JERSEYS[r.color]) }, 'aria-label': label, onclick: mineTile ? settings : () => riderSheet(r) },
          h('div', { class: 'shot' + (mineTile ? ' self' : '') },
            v || h('i', { class: 'jersey', 'aria-hidden': 'true' }, ([...(r.name || '').trim()][0] || '?').toUpperCase()),
            r.call && !r.call.mic && icon('micOff')),
          h('div', { class: 'cap' }, h('b', {}, h('span', {}, mineTile ? T('Jij', 'You') : r.name),
            r.id === room.coach && h('em', {}, 'Coach'), mineTile && icon('tune')),
            h('span', { class: 'live' }, call.lost(r.id) ? T('Geen beeld', 'No video') : role || '')));
        v?.play().catch(() => {});
        return f;
      }));
    } else fill(faces);

    const leads = s.leads;
    // The coach's bar, in a workout, has Stop at its end; without it, the row
    // below does. A ride without a workout has no targets to set.
    const bar = leads && !!s.workout;
    el.classList.toggle('coaching', bar);
    // Top right: the coach's screen for who leads, the messages, the extra
    // targets for who leads a workout, ERG where the trainer can follow the
    // workout, the settings, zen. On the coach's screen, which hides them,
    // the targets and ERG are top right with its own buttons.
    const mine = [bar && btn(T('Extra doelen', 'Extra targets'), targetSheet, { ic: 'target', bare: true, cls: 'aim-btn' + (c.rpm || c.hr || c.lt ? ' on' : '') }),
      s.workout && sensors.controls && h('button', { type: 'button', class: 'btn erg-btn' + (me.erg ? ' on' : ''), 'aria-pressed': String(!!me.erg), onclick: flipErg },
        h('span', {}, 'ERG', h('small', {}, me.erg ? T('aan', 'on') : T('uit', 'off'))))];
    fill(tools, board && s.leads && !boardOn && btn(T('Coachscherm', 'Coach screen'), () => { boardOn = true; refresh(); board.update(); },
      { ic: 'list', bare: true, cls: 'board-btn' }), !s.solo && btn(T('Berichten', 'Messages'), chatSheet, { ic: 'chat', bare: true }),
      !boardOn && mine, gear, zenBtn);
    if (board) fill(board.tools, boardOn && mine);
    // Each tool with its name, so that what it does is read; where the names
    // do not fit on one line, the icons alone (fit). Named as they read, then too.
    const pause = c.run ? T('Pauze', 'Pause') : T('Verder', 'Resume');
    fill(coachEl, bar && [
      s.workout && btn(pause, () => s.op(c.run ? 'pause' : 'run'), { ic: c.run ? 'pause' : 'play', cls: 'tool', 'aria-label': pause }),
      // A test is ridden as it is: no level to change. Named what it changes,
      // the workout, not the resistance; a tap on it says so.
      s.workout && !s.test && stepper(T('Niveau voor iedereen', 'Level for everyone'), fmt.pct(c.level), level,
        { name: s.solo ? T('Training', 'Workout') : T('Allemaal', 'Everyone'), about: meaning('level') }),
      // Back, into a test too; yellow while it takes a skip back.
      s.workout && btn(T('Terug', 'Back'), back, { ic: 'prev', cls: 'tool' + (undo ? ' undo' : ''), 'aria-label': T('Stap terug', 'Step back') }),
      // On a test's stairs, who cannot go on ends it.
      s.workout && (climbing ? btn(T('Ik kan niet meer', 'I cannot go on'),
        () => { s.done(); note(T('De test is klaar. Rij rustig uit.', 'The test is over. Spin easy.')); }, { cls: 'go' })
        : btn(T('Volgende', 'Next'), next, { ic: 'skip', cls: 'go tool next-btn', 'aria-label': T('Volgende stap', 'Next step') })),
      btn('Stop', stop, { ic: 'stop', cls: 'stop', 'aria-label': 'Stop' }),
    ]);
    fit();
    fill(callEl, !s.solo && call.supported() && (call.in
      ? [btn(call.mic ? T('Microfoon uit', 'Microphone off') : T('Microfoon aan', 'Microphone on'), () => call.toggle('mic'),
        { ic: call.mic ? 'mic' : 'micOff', bare: true, disabled: call.busy, cls: call.mic ? '' : 'off' }),
      btn(call.cam ? T('Camera uit', 'Camera off') : T('Camera aan', 'Camera on'), () => call.toggle('cam'),
        { ic: call.cam ? 'cam' : 'camOff', bare: true, disabled: call.busy, cls: call.cam ? '' : 'off' }),
      // On the road new pairs are made: their codes are compared here.
      call.up > 0 && btn(T('Vergelijk de veiligheidscode', 'Compare the safety code'), codesSheet, { ic: 'check', bare: true })]
      : btn(T('Bel mee', 'Join call'), () => call.join(), { ic: 'cam' })));
    // A device that dropped out is tried again by itself; meanwhile a tap
    // connects it again, or another, in the sheet, while the ride goes on.
    const gone = Object.values(sensors.slots).some(x => x.state === 'lost');
    fill(acts,
      !sensors.ready && supported() && !sensors.slots.trainer && btn(T('Trainer verbinden', 'Connect trainer'), app.sensors, { cls: 'undo' }),
      gone && btn(T('Opnieuw verbinden', 'Reconnect'), app.sensors, { cls: 'undo' }),
      // Who leads without a trainer coaches from the side, and with one rides
      // along: either way, during the ride too.
      !s.solo && leads && !s.watching && !sensors.ready && !gone && btn(T('Coach zonder fiets', 'Coach without a bike'), () => watchMe(app, s.room, true)),
      !s.solo && s.watching && sensors.ready && btn(T('Fiets mee', 'Ride along'), () => watchMe(app, s.room, false), { cls: 'go' }),
      // Virtual gears, for a trainer with one cog: lighter or heavier than the road.
      sensors.ready && s.shifts && stepper(T('Versnelling', 'Gear'), String(s.gear + GEARS + 1),
        x => { s.gear = Math.min(GEARS, Math.max(-GEARS, s.gear + x)); refresh(); }, { small: true, name: T('Versnelling', 'Gear') }),
      // A little harder or easier than the coach's, as far as allowed.
      !s.solo && s.workout && !s.test && !leads && !s.watching && c.own > 0 && stepper(T('Mijn eigen niveau', 'My own level'), ownText(s.own),
        x => { setOwn(Math.min(1 + c.own, Math.max(1 - c.own, Math.round((s.own + x * 0.01) * 100) / 100))); setTimeout(refresh, 150); },
        { small: true, name: T('Eigen', 'Own'), about: meaning('own') }),
      sensors.demo && !s.erg && h('label', { class: 'slide' }, h('small', {}, T('Proefbenen', 'Demo legs')),
        h('input', { type: 'range', min: 0, max: Math.round(me.kg * 7), value: sensors.demo.watts,
          oninput: e => { sensors.demo.watts = +e.target.value; } })),
      sensors.demo && whereField,
      !bar && btn(T('Stop', 'Stop'), stop, { cls: 'stop' }));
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
      const say = c.level !== heard.level ? T(`Coach: iedereen ${fmt.pct(c.level)}`, `Coach: everyone ${fmt.pct(c.level)}`)
        : a !== b ? T(`Coach: jij ${fmt.pct(a)}`, `Coach: you ${fmt.pct(a)}`)
          : c.run !== heard.run ? (c.run ? T('Coach: verder', 'Coach: resume') : T('Coach: pauze', 'Coach: pause'))
            : c.rpm !== heard.rpm ? (c.rpm ? T(`Coach: trap ${c.rpm} rpm`, `Coach: pedal at ${c.rpm} rpm`) : T('Coach: trapfrequentie vrij', 'Coach: any cadence'))
              : c.hr !== heard.hr || c.lt !== heard.lt
                ? (c.hr || c.lt ? T(`Coach: hartslag tot ${s.target().hr}`, `Coach: heart rate up to ${s.target().hr}`)
                : T('Coach: hartslag vrij', 'Coach: no heart rate limit'))
                : c.own !== heard.own && s.workout && !s.test && !s.watching
                  ? (c.own ? T(`Coach: je mag je eigen niveau tot ${fmt.pct(c.own)} hoger of lager zetten, onderaan`,
                    `Coach: you may set your own level up to ${fmt.pct(c.own)} higher or lower, at the bottom`)
                  : T('Coach: geen eigen niveau meer', 'Coach: no own level any more'))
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
  const labels = {};
  let aimKey = '';
  const heights = []; // [second, height] over the last minute: the VAM
  let drawnSec = -1;  // the second the histories were drawn for
  let lap = '';
  let planKey = ''; // the plan's lines as drawn
  let heardAt = null; // the workout's second up to which its words were said
  let stepNow;        // the step, to say once that it has no target; -1 before the start and after the end
  const way = j => icon(j.state === 'good' ? 'check' : j.way > 0 ? 'up' : 'down');
  const shares = new Mean();
  // Which session it is: the workout's name, or what kind of ride (to a
  // finish alone, against the clock). On a road the FTP % level too, as it
  // changes the speed; the route's name where no profile carries it.
  const which = () => [s.workout ? s.workout.name
    : s.finish > 0 ? (s.solo && !s.company ? T('Tegen de klok', 'Against the clock') : T('Wedstrijd', 'Race'))
      : !s.solo ? T('Groepsrit', 'Group ride') : s.company ? T('Met rijmaatjes', 'With company') : T('Vrije rit', 'Free ride'),
  s.route && s.ride.even && T('FTP %-niveau', 'FTP % level'), s.route && !course && s.route.name].filter(Boolean).join(' · ');
  const secs = x => `${Math.floor(x / 5) * 5} s`;

  // What to say about the targets, once one has been missed for a while.
  function coach({ jp, jr, jh, t, v }) {
    if (jh && offFor.hr >= 5) return s.workout ? T(`Hartslag boven ${t.hr}. Rustiger: de watts zakken vanzelf mee.`,
      `Heart rate above ${t.hr}. Ease off: the watts come down by themselves.`)
      : T(`Hartslag boven ${t.hr}. Doe wat rustiger.`, `Heart rate above ${t.hr}. Ease off a little.`);
    if (jp && offFor.power >= 8) {
      if (s.erg) return (v.cadence || 0) < 60 ? T('De trainer haalt je doel niet: trap sneller.', 'The trainer cannot reach your target: pedal faster.') : '';
      const n = Math.max(5, Math.round(Math.abs(jp.off) / 5) * 5);
      return jp.way > 0 ? T(`Al ${secs(offFor.power)} onder je doel: trap ${n} W harder.`, `${secs(offFor.power)} under your target: push ${n} W more.`)
        : T(`Al ${secs(offFor.power)} boven je doel: ${n} W rustiger, dan hou je het vol.`, `${secs(offFor.power)} over your target: ease off ${n} W, so it lasts.`);
    }
    if (jr && offFor.rpm >= 8) return jr.way > 0 ? T(`Trap sneller, naar ${t.rpm} rpm: schakel lichter.`,
      `Pedal faster, to ${t.rpm} rpm: shift easier.`) : T(`Trap rustiger, naar ${t.rpm} rpm: schakel zwaarder.`,
      `Pedal slower, to ${t.rpm} rpm: shift harder.`);
    return '';
  }

  // ---------- the race ----------

  const nth = n => T(`${n}e`, n + (Math.floor(n / 10) % 10 === 1 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'));
  const secsOf = x => (x < 60 ? `${Math.round(x)} s` : fmt.time(x));
  const far = m => (m < 950 ? `${Math.max(50, Math.round(m / 50) * 50)} m` : fmt.km(m, 1) + ' km');
  // How far apart: by 5 m up to 100 m, then by 10 m, from 950 m in km.
  const apart = m => (m < 950 ? `${Math.round(m / (m < 100 ? 5 : 10)) * (m < 100 ? 5 : 10)} m` : fmt.km(m, 1) + ' km');
  const stretch = x => (x.kind === 'sprint' ? T('Sprint', 'Sprint') : T(`Klim ${x.id.slice(1)}`, `Climb ${x.id.slice(1)}`));
  let raceKey = '';
  let toldLead = false; // what leading is, said once a ride

  // The box top left: my place of how many, the gaps to the others (to
  // the riders just ahead and behind, of many), the line, a climb or sprint
  // under way. Who sits in whose wheel goes by the shelter each one gets
  // where they ride (race.js, wheels), as the share out of the wind does.
  // What I do at the front, for the line over the road: 'pass', 'lead' or ''.
  function racing() {
    const all = s.racers;
    const mine = all.find(o => o.me);
    const rest = all.filter(o => !o.me);
    const at = s.splits?.now(s.since)[0];
    // A workout is no race. Who watches rides in none.
    if (s.workout || s.watching || s.ride.d == null || (!rest.length && !s.finish && !at)) {
      fill(raceList);
      standing.textContent = '';
      raceAll.hidden = true;
      raceKey = '';
      return '';
    }
    const place = standings(all).indexOf(mine) + 1;
    const others = gaps(mine, rest, s.since);
    const w = wheels(all.filter(o => !o.fin).map(o => ({ id: o.id, d: o.d, v: o.speed })));
    const many = others.length > 3;
    const shown = many && !everyone ? [others.filter(o => o.up).at(-1), others.find(o => !o.up)] : others;
    const gapOf = o => o && h('span', { class: 'gap' }, icon(o.up ? 'up' : 'down'), h('b', {}, o.name),
      o.up && w.get(mine.id) === o.id ? T('in het wiel', 'on the wheel') : !o.up && w.get(o.id) === mine.id ? T('in je wiel', 'on your wheel')
        : o.m < BIKE_LEN ? T('naast je', 'beside you') : secsOf(o.secs) + (o.m >= 5 ? ` · ${apart(o.m)}` : ''));
    const head = mine.fin ? (rest.length ? T(`Binnen: ${nth(place)} van ${all.length}`, `In: ${nth(place)} of ${all.length}`) : T('Binnen', 'In'))
      : rest.length ? T(`${nth(place)} van ${all.length}`, `${nth(place)} of ${all.length}`) : '';
    const lines = mine.fin ? [h('span', {}, fmt.time(mine.fin))]
      : [shown.map(gapOf),
        s.finish > 0 && h('span', {}, T(`finish over ${far(s.finish - mine.d)}`, `finish in ${far(s.finish - mine.d)}`)),
        at && h('span', {}, `${stretch(at)} · ${fmt.time(at.secs)}`)];
    const key = [head, ...lines.flat().map(x => x?.textContent || '')].join('|');
    // A note lies under the race: again when it changes (ui.js, placeNote).
    if (key !== raceKey) { raceKey = key; standing.textContent = head; fill(raceList, lines); placeNote(); }
    // The button stays the same one: a tap is not lost to a gap that changed.
    raceAll.hidden = !many || !!mine.fin;
    const word = everyone ? T('Minder', 'Fewer') : T(`Alle ${others.length}`, `All ${others.length}`);
    if (raceAll.textContent !== word) { fill(raceAll, h('span', {}, word)); raceAll.setAttribute('aria-expanded', String(everyone)); }
    if (mine.fin) return '';
    return s.ride.passing ? 'pass' : leads(mine.id, w) ? 'lead' : '';
  }

  // What the ride says of itself: the finish, a record, a climb or sprint
  // done; [text, ms] each, for say().
  function news() {
    const out = [];
    for (const n of s.news.splice(0)) {
      const was = n.pr ? T(`, ${secsOf(n.was - n.secs)} sneller dan je record.`, `, ${secsOf(n.was - n.secs)} faster than your record.`)
        : n.was ? T(`. Je record: ${fmt.time(n.was)}.`, `. Your record: ${fmt.time(n.was)}.`) : '.';
      if (n.id === 'fin') {
        const all = s.racers;
        const place = standings(all).findIndex(o => o.me) + 1;
        const time = fmt.time(n.secs);
        // The finish first: at the line a lap and the sprint end with it.
        out.unshift([(all.length > 1 ? T(`Finish! Je bent ${nth(place)} van ${all.length}, in ${time}`, `Finish! You are ${nth(place)} of ${all.length}, in ${time}`)
          : T(`Finish! In ${time}`, `Finish! In ${time}`)) + was, 9000]);
        beep(true);
      } else if (n.id === 'lap') {
        const time = fmt.time(n.secs);
        const what = s.route.loop ? T(`Een ronde in ${time}`, `A lap in ${time}`) : T(`De hele route in ${time}`, `The whole route in ${time}`);
        if (n.pr) out.push([T('Record! ', 'Record! ') + what + was, 8000]);
      } else {
        const x = s.segs.find(o => o.id === n.id);
        if (x) out.push([`${n.pr ? T('Record! ', 'Record! ') : ''}${stretch(x)}: ${fmt.time(n.secs)}${was}`, 8000]);
      }
    }
    return out;
  }

  // All the ride says at one moment in one note: at the line the finish, the
  // lap, a record and the sprint come together, and a note of each would put
  // out the one before at once.
  function say(list) {
    if (list.length) note(list.map(x => x[0]).join(' '), { ms: Math.max(...list.map(x => x[1])) });
  }

  function numbers() {
    if (!s.room) return;
    // A device that drops out, and comes back: said once each.
    for (const [k, name] of KINDS()) {
      const state = sensors.slots[k]?.state;
      if (state === seen[k]) continue;
      if (state === 'lost' && seen[k] === 'on') {
        dropped.add(k);
        note(k === 'trainer' ? T('Trainer weg. Trap door, we verbinden opnieuw.', 'Trainer lost. Keep pedalling, reconnecting.')
          : T(`${name} weg. We verbinden opnieuw.`, `${name} lost. Reconnecting.`), { ms: 6000, kind: 'bad' });
      }
      if (state === 'on' && dropped.delete(k)) note(T(`${name} is er weer.`, `${name} is back.`));
      if (!state) dropped.delete(k);
      seen[k] = state;
    }
    listen();
    const says = []; // what the ride says now, in one note: say()
    const wait = s.wait; // once: the first words and the start's notes see the same countdown
    const v = sensors.now();
    const t = s.target();
    const r = s.ride;
    const w = Math.round(r.power * 0.5 + (v.power || 0) * 0.5);
    const ms = performance.now();
    const dt = tick ? Math.min(1, (ms - tick) / 1000) : 0;
    tick = ms;
    const perKg = shows.power === 'wkg';
    const inUnit = x => (perKg ? fmt.num(x / r.kg, 1) : String(Math.round(x)));
    const text = inUnit(w);
    if (power.textContent !== text) power.textContent = text;
    if (powerUnit.textContent !== (perKg ? 'W/kg' : 'W')) powerUnit.textContent = perKg ? 'W/kg' : 'W';

    // Each target judged: green on it, yellow near, red far off, with an
    // arrow the way to go.
    const a = t.at;
    const riding = w > 20 || (v.cadence || 0) > 20;
    const jp = s.workout && a && !a.done && s.clock.run && riding && t.watts ? judge(w, t.watts, powerMargin(t.watts)) : null;
    const jr = t.rpm && v.cadence !== undefined && riding ? judge(v.cadence, t.rpm, 5) : null;
    const jh = t.hr && v.hr ? judge(v.hr, t.hr, 5, { ceiling: true }) : null;
    for (const [k, j] of [['power', jp], ['rpm', jr], ['hr', jh]]) offFor[k] = j && j.state !== 'good' ? offFor[k] + dt : 0;
    const put = (k, text, j, label) => {
      if (small[k].textContent !== text) small[k].textContent = text;
      const cls = `metric m-${k}` + (j ? ' t-' + j.state : '') + (text.length > 5 ? ' long' : '');
      if (small[k].parentNode.className !== cls) small[k].parentNode.className = cls;
      const key = JSON.stringify([label, j?.state, j?.way]);
      if (labels[k] !== key) { labels[k] = key; fill(small[k].nextSibling, j && way(j), label); }
    };
    put('rpm', v.cadence === undefined ? '–' : String(Math.round(v.cadence)), jr, t.rpm ? T(`doel ${t.rpm}`, `aim ${t.rpm}`) + (jr ? '' : ' rpm') : 'rpm');
    // Under a ceiling, the ceiling; else the zone, of the threshold when it is known.
    put('hr', v.hr === undefined ? '–' : String(v.hr), jh,
      t.hr ? T(`tot ${t.hr}`, `max ${t.hr}`) + (jh ? '' : ' bpm') : v.hr ? 'bpm · zone ' + hrZone(v.hr, { max: myMaxHr(), lthr: me.lthr }) : 'bpm');
    // The VAM: metres climbed an hour, over the last minute of the road.
    const sec = s.rec.samples.length;
    let vam = null;
    if (course) {
      const ele = spot(s.route, r.d || 0).ele;
      if (heights.at(-1)?.[0] !== sec) { heights.push([sec, ele]); if (heights.length > 61) heights.shift(); }
      const [s0, e0] = heights[0];
      vam = sec - s0 >= 20 ? Math.max(0, ((ele - e0) / (sec - s0)) * 3600) : 0;
    }
    if (shows.speed === 'vam') put('kmh', vam === null ? '–' : String(Math.round(vam)), null, T('VAM m/u', 'VAM m/h'));
    else put('kmh', fmt.num(r.speed * 3.6, 1), null, 'km/h');
    if (shows.dist === 'time') put('km', fmt.time(sec), null, T('tijd', 'time'));
    else if (shows.dist === 'clock') put('km', fmt.clock(new Date()), null, T('klok', 'clock'));
    else put('km', fmt.km((r.d || 0) - (s.rec.samples[0]?.[5] ?? r.d ?? 0), 2), null, 'km');

    // Power and heart rate over the last two minutes, behind their numbers.
    if (sec !== drawnSec) {
      drawnSec = sec;
      const last = s.rec.samples.slice(-HISTORY);
      const pw = last.map(x => x[1]);
      sparks.power.draw(pw, 0, Math.max(r.ftp * 1.3, ...pw));
      const hb = last.map(x => x[3]);
      const beats = hb.filter(x => x > 0);
      sparks.hr.draw(hb, Math.min(...beats) - 8, Math.max(...beats) + 8);
      // Over the workout's bars, what I rode: my power as a share of the
      // plan, so on target is on the bar, whatever the level.
      // Without a target, of FTP.
      if (trace && sec && s.clock.run && !a.done && (t.watts || loose(a.step))) {
        trace.add(s.elapsed, t.watts ? (last.at(-1)[1] / t.watts) * a.p : last.at(-1)[1] / s.ride.ftp);
        ridden(graph, s.workout, trace.runs());
      }
    }

    el.style.setProperty('--zone', ZONES[zoneOf(t.watts || w, s.ride.ftp, s.map)]);
    if (s.workout) {
      const free = !a.done && loose(a.step) && (a.step.max ? T('Alles wat je hebt!', 'All you have!') : T('Vrij rijden', 'Ride free'));
      const key = a.done ? 'done' : JSON.stringify([t.watts, jp?.state, jp?.way, perKg, free]);
      if (key !== aimKey) {
        aimKey = key;
        const say = jp ? (jp.state === 'good' ? T('op doel', 'on target') : jp.way > 0 ? T('harder', 'push') : T('rustiger', 'ease off')) : '';
        fill(aim, a.done ? T('Klaar. Rijd rustig uit.', 'Done. Spin easy.') : free ? h('span', { class: 'goal' }, h('b', {}, free))
          : h('span', { class: 'goal' + (jp ? ' t-' + jp.state : ''), title: say }, jp && way(jp),
          h('span', {}, T('doel ', 'target '), h('b', {}, inUnit(t.watts) + (perKg ? ' W/kg' : ' W'))),
          say && h('span', { class: 'sr' }, ', ' + say)));
      }
      // This step: how long still, which interval, my average so far, the
      // workout's name. Then: what comes, in my watts, and how long the
      // whole still runs. Who watches has no
      // watts of their own: a coach without a bike sees the share of the
      // FTP, which means the same to every rider.
      const nx = nextStep(s.workout, s.elapsed);
      const aimOf = x => (x.max ? T('alles wat je hebt', 'all you have') : x.free ? T('vrij', 'free')
        : s.watching ? [x.p].flat().map(p => fmt.pct(p)).join('–') : [x.p].flat().map(p => inUnit(s.wattsAt(p))).join('–') + (perKg ? ' W/kg' : ' W'));
      // Which interval: under way, or done and resting. My average: of the
      // step, or of the whole interval of over and under; shown once the
      // session has begun it (once a second), so never the one before's.
      const rep = !a.done && intervalOf(s.workout, a.i, s.reps);
      const mine = rep && s.part?.first === rep.first && s.rec.current(s.part.at);
      const avg = mine?.secs >= 3 && inUnit(mine.watts) + (perKg ? ' W/kg' : ' W');
      const next = !s.clock.run ? T('Gepauzeerd', 'Paused') : nx ? (loose(nx.step) ? T(`daarna ${fmt.time(nx.step.s)} ${aimOf(nx.step)}`,
        `then ${fmt.time(nx.step.s)} ${aimOf(nx.step)}`) : T(`daarna ${fmt.time(nx.step.s)} op ${aimOf(nx.step)}`, `then ${fmt.time(nx.step.s)} at ${aimOf(nx.step)}`))
        : a.done ? '' : T('laatste stap', 'last step');
      // A ramp test past where it ends for the FTP: as long as you can.
      const still = a.done ? null : remaining(s.workout, s.elapsed);
      const togo = still !== null && fmt.time(still);
      const lines = JSON.stringify([a.done ? fmt.time(s.elapsed) : fmt.time(a.left), rep?.n, rep?.on, avg, next, togo]);
      if (lines !== planKey) {
        planKey = lines;
        fill(now, h('strong', {}, a.done ? fmt.time(s.elapsed) : fmt.time(a.left)),
          rep?.n > 0 && h('b', { class: 'rep' + (rep.on ? '' : ' off') }, h('span', { class: 'sr' }, T('interval ', 'interval ')),
            rep.on ? `${rep.n}/${rep.of}` : T(`${rep.n}/${rep.of} klaar`, `${rep.n}/${rep.of} done`)),
          avg && h('span', { class: 'avg' }, T('gem. ', 'avg '), h('b', {}, avg)), h('small', { class: 'mode' }, which()));
        fill(then, next && h('span', {}, next), togo && h('span', { class: 'togo' }, T(`nog ${togo}`, `${togo} to go`)));
      }
      head.style.left = `${Math.min(100, (s.elapsed / length(s.workout)) * 100)}%`;
      // The workout's own words at their second, as it runs; not those skipped
      // over. After the countdown or a jump, from where the clock was just
      // set: the words at the very start of the workout, or of a step skipped
      // to, are said too. A step without a target says so as it starts, the
      // first one too.
      const tw = s.elapsed;
      const c = s.clock;
      const from = heardAt !== null && tw >= heardAt && tw - heardAt < 2 ? heardAt : tw - c.pos < 2 ? c.pos - 0.01 : null;
      if (from !== null && wait === 0) says.push(...words(s.workout, from, tw).map(x => [x, 10000]));
      heardAt = wait === 0 ? tw : null;
      if (!a.done && a.i !== stepNow && stepNow !== undefined && free && s.clock.run && wait === 0) {
        says.push([(a.step.max ? T('Alles wat je hebt!', 'All you have!') : T('Vrij rijden: geen doel, rij zoals je wilt.', 'Ride free: no target, ride as you like.'))
          + (me.erg && sensors.controls ? T(' De trainer laat je even los.', ' The trainer lets go for now.') : ''), 6000]);
      }
      stepNow = a.done || wait > 0 ? -1 : a.i;
    } else {
      const other = perKg ? `${w} W` : `${fmt.num(w / r.kg, 1)} W/kg`;
      if (aim.textContent !== other) aim.textContent = other;
      fill(now, h('strong', {}, fmt.time(s.rec.samples.length)), h('span', {}, which()));
    }

    // The demo trainer's slide: where I ride, while it is not moved.
    if (where && !moving && r.d != null) {
      const x = place(s.route, Math.max(0, r.d)).x;
      where.value = Math.round(x);
      showWhere(x);
    }

    // The road: the profile, a new lap.
    if (course) {
      course.update({ d: s.watching ? look ?? 0 : r.d || 0 });
      const o = course.outlook;
      const here = `${o.lap} ${o.back}`;
      // To a finish: how many laps to go, the last one said.
      const left = s.finish > (r.d || 0) ? Math.ceil((s.finish - r.d) / s.route.total - 0.001) : 0;
      // At the end of a road that is no loop, the last leg is the way back.
      if (lap && here !== lap && r.speed > 0.5 && left) {
        says.push([o.back ? T('Eind van de route: nu terug naar de finish.', 'End of the route: now back to the finish.') : left === 1 ? T('Laatste ronde!', 'Last lap!')
          : T(`Ronde ${o.lap - 1} klaar. Nog ${left} te gaan.`, `Lap ${o.lap - 1} done. ${left} to go.`), 5000]);
      } else if (lap && here !== lap && r.speed > 0.5 && !s.finish) {
        says.push([o.back ? T('Eind van de route: je rijdt hem nu terug, tot je stopt.', 'End of the route: you now ride it back, until you stop.')
          : s.route.loop ? T(`Ronde ${o.lap - 1} klaar. De route gaat rond tot je stopt.`, `Lap ${o.lap - 1} done. The route goes round until you stop.`)
            : T('Terug bij de start: je rijdt hem weer heen.', 'Back at the start: you ride it out again.'), 5000]);
      }
      lap = here;
    }

    // The one at the front, ringed yellow, as on the profile; who watches is not on the road.
    const road = [...(s.watching ? [] : [{ id: s.you, d: r.d ?? 0 }]), ...s.others];
    const furthest = s.others.length ? road.reduce((a, b) => (b.d > a.d ? b : a)).id : '';
    // Each one's share of their FTP, over 3 s, as the coach's screen has it.
    for (const tile of faces.children) {
      const id = tile.dataset.id;
      tile.classList.toggle('first', id === furthest);
      const p = id === s.you ? { power: v.power || 0, hr: v.hr } : s.others.find(o => o.id === id);
      const rider = s.room.riders.find(x => x.id === id);
      const live = tile.querySelector('.live');
      if (call.lost(id) || rider?.watch) continue;
      const x = p ? shares.add(id, ms, p.power) : 0;
      fill(live, p && (p.power > 0 || p.speed > 0.5 || id === s.you)
        ? [h('span', { class: 'w' }, Math.round(x) + ' W'), h('span', { class: 'pct' }, fmt.pct(x / (rider?.ftp || 200)) + ' FTP'),
          p.hr > 0 && h('span', { class: 'beat' }, icon('heart'), p.hr)]
        : h('span', { class: 'idle' }, T('rijdt niet', 'not riding')));
    }
    if (boardOn) board.update();

    // One line about the targets, only when one has been missed for a
    // while, and once more when it is put right. Riding free in a group: the
    // shelter of the wheel.
    let line = s.workout || t.rpm || t.hr ? coach({ jp, jr, jh, t, v }) : '';
    if (line) { told = line; fixed = 0; } else if (told) { told = ''; fixed = ms; }
    if (!line && fixed && ms - fixed < 3000) line = T('Goed zo, weer op doel.', 'Good, on target again.');
    const saved = Math.round((1 - r.cf) * 100);
    const air = !line && !s.workout && s.others.length > 0 && 1 - r.cf > FELT;
    if (air) line = T(`${saved}% uit de wind`, `${saved}% less wind`);
    // On the way to the front, or at it: the wind is yours. What that means, once.
    const front = racing();
    says.push(...news());
    const lead = !line && front ? (front === 'lead' ? T('Jij trekt', 'You lead') : T('Je gaat naar voren', 'You go to the front')) : '';
    if (lead) line = lead;
    // How to hand over, once on the way, and not over another note.
    const busy = says.length || document.getElementById('note').classList.contains('show');
    if (front === 'lead' && !toldLead && wait === 0 && !busy) {
      toldLead = true;
      says.push([T('Jij trekt: er zit iemand in je wiel. Kop afgeven? Rij een poosje 10% rustiger, dan komt de volgende voorbij.',
        'You lead: someone sits on your wheel. Hand it over? Ride 10% easier for a while, and the next one comes past.'), 9000]);
    }
    say(says);
    // Else the coach's last word, once its note is gone.
    const quiet = !line && said && !document.getElementById('note').classList.contains('show');
    if (quiet) line = said;
    if (hintText.data !== line) hintText.data = line;
    if ((windAsk.parentNode === hint) !== air) { if (air) hint.append(windAsk); else windAsk.remove(); }
    hint.classList.toggle('warn', !!told);
    hint.classList.toggle('said', !!quiet);
    hint.classList.toggle('lead', !!lead);

    if (wait > 0) count.textContent = Math.ceil(wait);
    else if (count.textContent) {
      count.textContent = '';
      // Without a trainer: the button below connects one, when there is one
      // (acts); else a trainer is on its way, or the browser has no Bluetooth.
      const fix = !supported() ? T('Deze browser kan geen trainer verbinden; wat wel werkt, staat bij Trainer verbinden op het beginscherm.',
        'This browser cannot connect a trainer; what does work is under Connect your trainer on the home screen.')
        : sensors.slots.trainer ? T('Trap even, dan wordt je trainer wakker.', 'Pedal to wake your trainer up.') : '';
      if (s.watching) {
        note(app.sideline ? T('Geen trainer, dus je coacht vanaf de kant: hier zie je ieders getallen. ',
          'No trainer, so you coach from the side: here you see everyone’s numbers. ')
          + (sensors.ready ? T('Fiets mee met de knop onderaan.', 'Ride along with the button below.')
            : fix || T('Verbind je trainer om toch mee te fietsen.', 'Connect your trainer to ride along after all.'))
          : s.leads ? T('Je leidt de training zonder fiets: hier zie je ieders getallen. Op De weg volg je de groep.',
            'You lead the workout without a bike: here you see everyone’s numbers. On The road you follow the group.')
            : T('Je kijkt mee zonder fiets: de weg volgt de groep.', 'You watch without a bike: the road follows the group.'), { ms: 8000 });
      } else if (!sensors.ready) {
        note(T('Geen trainer verbonden: je staat stil op de weg. ', 'No trainer connected: you stand still on the road. ')
          + (fix || T('Verbind hem met de knop onderaan.', 'Connect it with the button below.')), { ms: 6000 });
      }
      // A guessed FTP, and what the trainer follows: one after the other.
      // A trainer that only measures follows nothing: you shift yourself.
      else {
        // A group's ride on a road: which ride it is, and when it is fair.
        const fair = !s.solo && s.route && !s.workout && modeText(s.plan);
        const guessed = s.workout && !me.ftp && T(`Je doelen rekenen met een geschatte FTP van ${myFtp()} W. Weet je hem? Zet hem bij Instellingen, rechtsboven.`,
          `Your targets use an estimated FTP of ${myFtp()} W. Know yours? Set it in Settings, top right.`);
        const follows = !sensors.controls ? (s.workout
          ? T('Je trainer regelt zelf geen weerstand: schakel zelf, en trap je doel.',
            'Your trainer controls no resistance itself: shift yourself, and ride your target.')
          : course && T('Je trainer regelt zelf geen weerstand: je voelt de helling niet, je snelheid volgt hem wel. Schakel zelf.',
            'Your trainer controls no resistance itself: you do not feel the slope, your speed does follow it. Shift yourself.'))
          : s.workout && course && (s.erg
            ? T('De trainer volgt de training; de helling bepaalt alleen je snelheid. Liever de helling voelen? Tik op ERG.',
              'The trainer follows the workout; the slope only sets your speed. Rather feel the slope? Tap ERG.')
            : T('De trainer volgt de route: je voelt de helling en trapt je doel zelf.',
              'The trainer follows the route: you feel the slope and ride your target yourself.'));
        // The time to beat, at the start: to this finish, or of a lap.
        const book = store.get('records') || {};
        const fin = s.finish && book[`${s.road}:fin:${s.finish}`];
        const lapRec = !s.workout && s.route?.lat && book[s.road];
        const best = fin ? T(`Jouw record tot deze finish: ${fmt.time(fin.secs)}. Succes!`, `Your record to this finish: ${fmt.time(fin.secs)}. Good luck!`)
          : lapRec && T(`Jouw beste ${s.route.loop ? 'ronde' : 'tijd'} hier: ${fmt.time(lapRec.secs)}. Succes!`,
            `Your best ${s.route.loop ? 'lap' : 'time'} here: ${fmt.time(lapRec.secs)}. Good luck!`);
        // The wide view, once: the first ride with others on the road.
        const wideTip = !store.get('wideSaid') && s.room.riders.length > 1 && store.set('wideSaid', true)
          && T('Tik op het beeld voor een wijd beeld, ook van wie achter je rijdt. Nog eens tikken: terug.',
            'Tap the picture for a wide view, also of who rides behind you. Tap again: back.');
        // Shifting on the screen, once, for a trainer that takes orders, as
        // long as nobody chose: it is off unless turned on (it was on).
        const gearsTip = sensors.controls && !s.erg && store.get('gears') == null && !store.get('gearsSaid') && store.set('gearsSaid', true)
          && T('Schakelen op het scherm (virtuele versnellingen) staat uit. '
            + 'Een trainer met één tandwiel, zoals een Zwift Cog? Zet ze aan bij Instellingen, onder De trainer.',
            'Shifting on the screen (virtual gears) is off. A trainer with one cog, such as a Zwift Cog? Turn them on in Settings, under The trainer.');
        // After what the workout itself says at its start.
        const first = Math.max(0, ...says.map(x => x[1]));
        [fair, guessed, follows, best, wideTip, gearsTip].filter(Boolean)
          .forEach((text, i) => setTimeout(() => { if (el.isConnected) note(text, { ms: 8000 }); }, first + i * 8000));
      }
    }
  }

  // ---------- every frame ----------

  let raf = 0;
  let last = 0;
  let slow = 0;
  let wider = 0; // m further back than usual: the wide view
  const loop = t => {
    raf = requestAnimationFrame(loop);
    if (t - last < 30) return;
    const t0 = performance.now();
    const dt = last ? Math.min(0.2, (t - last) / 1000) : 0;
    last = t;
    if (t - slow > 250) { slow = t; numbers(); refresh(); }
    // Positions move on 20 times a second; drawn more often, each is carried
    // on at its speed for the time since, so nothing stutters.
    const since = Math.max(0, Math.min(0.12, (performance.now() - s.last) / 1000));
    const d = s.watching ? follow(since, dt) : (s.ride.d ?? 8) + (s.ride.d == null ? 0 : s.ride.speed * since);
    // Over a photo only the riders are drawn: the 3D world waits under it
    // (.photos hides it) for where there is none. A long route's is built a
    // piece at a time, where I ride (world3d.js's go).
    world3d?.go(d);
    if (was && world3d?.ready) { was.close(); was = null; }
    was?.go(d);
    const shown = world3d?.ready ? world3d : was, three = !!shown?.ready;
    // Not built here yet (at first, or after a jump): dark under its bar, not the drawn road.
    const dark = !three && !!world3d && !world3d.waiting && !world3d.failed;
    if (dark !== el.classList.contains('dark3d')) { el.classList.toggle('dark3d', dark); world.clear(); }
    if (loading && world3d?.ready) { loading.done(); loading = null; }
    else if (loading) loading.update(world3d.progress, t0);
    street?.update(d);
    const bare = !!street?.live;
    el.classList.toggle('photos', bare);
    // Whose photos, or whose map the 3D world is made from.
    const credit = bare ? street.by : three ? shown.by : '';
    el.classList.toggle('credited', !!credit);
    if (by.textContent !== credit) by.textContent = credit;
    const v = sensors.now();
    // A trainer that gives no cadence still turns the legs while it gets power.
    const cad = v.cadence ?? ((v.power || 0) > 20 ? 85 : 0);
    // The camera: BACK m behind me, or in the wide view (not over photos)
    // back as far as who rides behind me, gliding there and back.
    const moved = s.others.map(o => ({ ...o, d: o.d + (o.speed || 0) * since }));
    // The map in the corner: near me where I ride in its middle, or who watches where the group is.
    if (corner) {
      const here = spot(s.route, d);
      corner.update(!s.watching && { ...here, c: JERSEYS[me.color] }, here,
        moved.map(o => ({ ...spot(s.route, o.d), c: JERSEYS[s.room?.riders.find(x => x.id === o.id)?.color || 0] })));
    }
    const to = wide && !bare ? wideBack(d, moved.map(o => o.d)) - BACK : 0;
    wider += (to - wider) * Math.min(1, dt * 1.5);
    // Those ahead fan out toward the middle of the road (abreast), so each is
    // seen; who rides behind me fans out on their own: who comes into sight
    // there moves no one ahead. Everyone in front of the camera, so one coming
    // up or seen as the camera goes back is drawn as soon as it is in the
    // picture, not only once it is beside me.
    const line = moved.filter(o => o.d > d - BACK - wider).sort((a, b) => a.d - b.d);
    const ahead = line.filter(o => o.d > d - 0.6), behind = line.filter(o => o.d <= d - 0.6).reverse();
    const lane = o => { const i = ahead.indexOf(o); return abreast(keep, i < 0 ? behind.indexOf(o) : i); };
    const mine = side('me', abreast(keep, -1, s.ride.passing), dt);
    // The frame: between the tiles and the profile, as far as the camera has
    // gone back. In zen nothing lies over the picture: no frame, all of it.
    const k = Math.min(1, wider / 10), part = (a, b) => Math.round(a + (b - a) * k);
    const frame = zen ? null : free && between && k ? { ...free, y: part(free.y, between.y), h: part(free.h, between.h) } : free;
    if (!dark || bare) (three && !bare ? shown : world).draw({
      route: s.route, lines: across, d, dt, bare, eye: mine, frame, wider, riders: [
        // In zen no names over us either: no text at all. My weight, which only my device knows, for my build.
        !s.watching && { id: s.you, who: myName(), woman: me.woman, skin: me.skin, hair: me.hair, kg: me.kg, d, me: true, color: JERSEYS[me.color], cadence: cad,
          ...mode(s.you, s.ride.power, s.ride.ftp, cad, dt), side: mine,
          ...(wider > 5 && !zen ? { name: T('Jij', 'You') } : {}) },
        ...line.map((o, i) => {
          const r = s.room?.riders.find(x => x.id === o.id);
          return { id: o.id, who: r?.name, woman: r?.woman, skin: r?.skin, hair: r?.hair, d: o.d, color: JERSEYS[r?.color || 0], name: zen ? '' : r?.name,
            cadence: o.cadence,
            ...mode(o.id, o.power, o.ftp || r?.ftp, o.cadence, dt), lead: i === line.length - 1,
            side: side(o.id, lane(o), dt) };
        }),
      ].filter(Boolean),
    });
    // On the profile: all of us, a dot each; who watches has none. With the
    // speeds and where each was when, for the gaps between the groups.
    course?.draw(d, [!s.watching && { d, color: me.color, name: me.name, me: true, speed: s.ride.speed, trail: s.trails.get(s.you) }, ...s.others.map(o => {
      const r = s.room?.riders.find(x => x.id === o.id);
      return { d: o.d + (o.speed || 0) * since, color: r?.color, name: r?.name, speed: o.speed, trail: s.trails.get(o.id) };
    })].filter(Boolean), s.since);
    meter?.add(performance.now() - t0, three && !bare ? shown : null);
  };
  // Who watches: just behind the middle of the group, gliding along with it.
  const follow = (since, dt) => {
    const at = s.others.map(o => o.d + (o.speed || 0) * since).sort((a, b) => a - b);
    if (!at.length) return look ?? 8;
    const to = at[Math.floor((at.length - 1) / 2)] - 6;
    look = look === null || Math.abs(to - look) > 200 ? to : look + (to - look) * Math.min(1, dt * 2);
    return look;
  };
  // Moves a rider across the path without a jump.
  const sides = new Map();
  const side = (id, to, dt) => { const x = sides.get(id) ?? to; const n = x + (to - x) * Math.min(1, dt * 1.8); sides.set(id, n); return n; };
  // How each rides, by its effort: relaxed, racing or sprinting (rider3d.js's riding).
  const modes = new Map();
  const mode = (id, watts, ftp, cadence, dt) => {
    const o = riding(modes.get(id) || {}, (watts || 0) / (ftp || 250), cadence, dt);
    modes.set(id, o);
    return { racing: o.racing, sprinting: o.sprinting };
  };
  refresh();
  numbers();
  raf = requestAnimationFrame(loop);
  return { el, refresh, leave: stop, close: () => { cancelAnimationFrame(raf); street?.close(); world3d?.close(); was?.close(); removeEventListener('keydown', calm); } };
}
