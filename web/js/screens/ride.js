// On the bike. Big numbers, few buttons, nothing to aim at.
import { sensors, supported } from '../ble/sensors.js';
import { call } from '../call.js';
import { DRAFT_ZONE, BIKE_LEN } from '../engine/physics.js';
import { place } from '../engine/route.js';
import { length, zone } from '../engine/workout.js';
import { changeMe } from '../main.js';
import { net } from '../net.js';
import { me } from '../store.js';
import { JERSEYS, T, ZONES, btn, fill, fmt, h, icon, note, sheet, stepper } from '../ui.js';
import { Google, Street } from '../view/street.js';
import { World } from '../view/world.js';
import { bars, profileLine } from './graphs.js';

const MINE = 0.75; // m right of the middle: where I ride on the path

export function rideScreen(app) {
  const s = app.session;
  const worldEl = h('canvas', { class: 'world', 'aria-hidden': 'true' });
  const streetEl = h('canvas', { class: 'street', 'aria-hidden': 'true' });
  const frame = h('iframe', { class: 'street', title: 'Street View', tabindex: '-1' });
  const by = h('small', { class: 'by' });
  const count = h('div', { class: 'count', 'aria-live': 'assertive' });
  const hint = h('div', { class: 'shelter', 'aria-live': 'off' });
  const faces = h('div', { class: 'faces' });
  const packEl = h('div', { class: 'pack', 'aria-hidden': 'true' });
  const power = h('strong', { class: 'power' }, '0');
  const aim = h('div', { class: 'aim' });
  const small = {};
  const metric = (k, unit) => h('div', { class: 'metric m-' + k }, (small[k] = h('b', {}, '–')), h('span', {}, unit));
  const planEl = h('div', { class: 'plan' });
  const coachEl = h('div', { class: 'coachbar', role: 'group', 'aria-label': T('Coach', 'Coach') });
  const acts = h('div', { class: 'acts' });
  const callEl = h('div', { class: 'callbtns' });
  const google = me.street === 'google' && app.config.google && s.route;
  const el = h('section', { class: 'ride' + (s.workout ? ' training' : '') },
    h('div', { class: 'view' }, google ? frame : streetEl, worldEl, by, hint, count, callEl),
    faces, h('div', { class: 'dash' }, h('div', { class: 'main' }, h('div', { class: 'watts' }, power, h('span', {}, 'W')), aim), h('div', { class: 'metrics' }, metric('rpm', 'rpm'), metric('hr', 'bpm'), metric('kmh', 'km/h'), metric('km', 'km'))),
    packEl, planEl, h('div', { class: 'controls' }, coachEl, acts));

  const world = new World(worldEl);
  const street = google ? new Google(frame, app.config.google) : s.route ? new Street(streetEl, app.config) : null;
  street?.setRoute(s.route);

  // ---------- the plan: the workout, or the road ----------

  const graph = s.workout ? bars(s.workout) : s.route && !s.route.flat ? profileLine(s.route) : null;
  const head = h('i', { class: 'playhead' });
  const now = h('div', { class: 'step' });
  fill(planEl, now, graph && h('div', { class: 'graph-box' }, graph, head));

  // ---------- slow things: buttons, faces; when the room or the call changes ----------

  const mine = x => changeMe({ effort: Math.min(1.3, Math.max(0.5, Math.round((me.effort + x * 0.05) * 100) / 100)) });
  const riderSheet = r => sheet(r.name, draw => {
    if (r.id === s.you) return [h('p', {}, T('Jouw eigen niveau vandaag. De anderen merken er niets van.', 'Your own level today. The others are not affected.')), h('div', { class: 'field' }, h('b', {}, T('Mijn niveau', 'My level')), stepper(T('Mijn eigen niveau', 'My own level'), fmt.pct(me.effort), x => { mine(x); draw(); }))];
    const adj = s.clock.adj?.[r.id] || 1;
    return [h('p', {}, T('Maak het voor één rijder zwaarder of lichter. Iedereen ziet alleen zijn eigen watts.', 'Make it harder or easier for one rider. Everyone sees only their own watts.')),
      h('div', { class: 'field' }, h('b', {}, T(`Niveau van ${r.name}`, `Level of ${r.name}`)), stepper(r.name, fmt.pct(adj), x => { s.op('adj', Math.round((adj + x * 0.05) * 100) / 100, r.id); setTimeout(draw, 150); }))];
  });
  const targetSheet = () => sheet(T('Extra doelen', 'Extra targets'), draw => {
    const c = s.clock;
    const put = (op, x) => { s.op(op, x); setTimeout(draw, 150); };
    const rpm = c.rpm || 0;
    const hr = c.hr || 0;
    return [
      h('div', { class: 'field' }, h('span', {}, h('b', {}, T('Trapfrequentie', 'Cadence')), h('small', {}, T('Voor iedereen gelijk', 'The same for everyone'))), stepper(T('Trapfrequentie', 'Cadence'), rpm ? rpm + ' rpm' : T('uit', 'off'), x => put('rpm', rpm ? (rpm + x * 5 < 60 ? 0 : Math.min(120, rpm + x * 5)) : 90))),
      h('div', { class: 'field' }, h('span', {}, h('b', {}, T('Hartslag hooguit', 'Heart rate at most')), h('small', {}, s.workout ? T('Van ieders eigen maximum. Wie erboven komt, krijgt vanzelf minder watt.', 'Of each rider’s own maximum. Above it, the watts ease off by themselves.') : T('Van ieders eigen maximum', 'Of each rider’s own maximum'))), stepper(T('Hartslag', 'Heart rate'), hr ? fmt.pct(hr) : T('uit', 'off'), x => put('hr', hr ? (hr + x * 0.05 > 1.001 ? 0 : Math.max(0.6, Math.round((hr + x * 0.05) * 100) / 100)) : 0.85))),
      (rpm > 0 || hr > 0) && btn(T('Beide uit', 'Both off'), () => { s.op('rpm', 0); put('hr', 0); }, { cls: 'wide' }),
    ];
  });
  const stop = () => sheet(T('Stoppen met rijden?', 'Stop riding?'), (_, close) => [
    btn(T('Verder rijden', 'Keep riding'), close, { cls: 'wide big' }),
    btn(T('Stop en bewaar mijn rit', 'Stop and save my ride'), () => { close(); app.finish(); }, { cls: 'go wide big' }),
    !s.solo && (net.room?.host === s.you || net.room?.coach === s.you) && btn(T('Stop de rit voor iedereen', 'Stop the ride for everyone'), () => { close(); net.send({ t: 'stop' }); }, { cls: 'wide danger' }),
  ]);

  // A step skipped by accident can be taken back for a few seconds.
  let undo = null;
  const next = () => {
    const u = (undo = { pos: s.elapsed, at: Date.now() });
    s.skip(1);
    refresh();
    setTimeout(() => { if (undo === u) { undo = null; refresh(); } }, 6000);
  };

  let drawn = '';
  function refresh() {
    const room = s.room;
    if (!room) return;
    const c = s.clock;
    const key = JSON.stringify([room.riders.map(r => [r.id, r.name, r.on, r.color, !!call.video(r.id), call.lost(r.id), r.call?.mic]), room.coach, room.host, c.run, c.level, c.rpm, c.hr, me.effort, call.in, call.mic, call.cam, call.busy, !!sensors.demo, sensors.slots.trainer?.state, !!undo, s.workout && s.elapsed >= length(s.workout)]);
    if (key === drawn) return;
    drawn = key;
    // Faces: the others first, me last.
    const group = room.riders.length > 1;
    el.classList.toggle('alone', !group);
    el.classList.toggle('many', room.riders.length > 4);
    const order = [...room.riders.filter(r => r.id !== s.you), ...room.riders.filter(r => r.id === s.you)];
    if (group) {
      fill(faces, order.map(r => {
        const v = call.video(r.id);
        const tap = s.leads && !!s.workout && !s.solo;
        const f = h(tap ? 'button' : 'div', { type: tap ? 'button' : null, class: 'tile' + (r.on ? '' : ' away'), 'data-id': r.id, style: { '--c': JERSEYS[r.color] }, 'aria-label': tap ? T(`Niveau van ${r.name} aanpassen`, `Change the level of ${r.name}`) : null, onclick: tap ? () => riderSheet(r) : null },
          h('div', { class: 'shot' + (r.id === s.you ? ' self' : '') }, v || h('i', { class: 'jersey' }), r.call && !r.call.mic && icon('micOff')),
          h('div', { class: 'cap' }, h('b', {}, h('span', {}, r.id === s.you ? T('Jij', 'You') : r.name), r.id === room.coach && h('em', {}, 'Coach')), h('span', { class: 'live' }, call.lost(r.id) ? T('Geen beeld', 'No video') : '')));
        v?.play().catch(() => {});
        return f;
      }));
    } else fill(faces);

    const leads = s.leads;
    el.classList.toggle('coaching', leads && (!s.solo || !!s.workout));
    fill(coachEl, leads && (!s.solo || s.workout) && [
      s.workout && btn(c.run ? T('Pauze', 'Pause') : T('Verder', 'Resume'), () => s.op(c.run ? 'pause' : 'run'), { ic: c.run ? 'pause' : 'play', bare: true }),
      s.workout && stepper(T('Niveau voor iedereen', 'Level for everyone'), fmt.pct(c.level), x => s.op('level', Math.round((c.level + x * 0.05) * 100) / 100), { name: s.solo ? T('Zwaarte', 'Level') : T('Allemaal', 'Everyone') }),
      s.workout && (undo ? btn(T('Toch terug', 'Undo'), () => { s.op('seek', undo.pos + (Date.now() - undo.at) / 1000); undo = null; refresh(); }, { ic: 'back', cls: 'undo' })
        : btn(T('Volgende', 'Next step'), next, { ic: 'next', cls: 'go next-btn', 'aria-label': T('Volgende stap', 'Next step') })),
      btn(T('Doelen', 'Targets'), targetSheet, { ic: 'target', cls: 'aim-btn' + (c.rpm || c.hr ? ' on' : ''), 'aria-label': T('Extra doelen', 'Extra targets') }),
    ]);
    fill(callEl, !s.solo && call.supported() && (call.in ? [btn(call.mic ? T('Microfoon uit', 'Microphone off') : T('Microfoon aan', 'Microphone on'), () => call.toggle('mic'), { ic: call.mic ? 'mic' : 'micOff', bare: true, disabled: call.busy, cls: call.mic ? '' : 'off' }), btn(call.cam ? T('Camera uit', 'Camera off') : T('Camera aan', 'Camera on'), () => call.toggle('cam'), { ic: call.cam ? 'cam' : 'camOff', bare: true, disabled: call.busy, cls: call.cam ? '' : 'off' })] : btn(T('Bel mee', 'Join call'), () => call.join(), { ic: 'cam' })));
    fill(acts,
      s.workout && !leads && stepper(T('Mijn eigen niveau', 'My own level'), fmt.pct(me.effort), mine, { name: T('Ik', 'Me') }),
      !sensors.ready && supported() && !sensors.slots.trainer && btn(T('Trainer verbinden', 'Connect trainer'), app.sensors, { cls: 'undo' }),
      group && sensors.ready && h('button', { type: 'button', class: 'btn lead-btn', onclick: lead }),
      sensors.demo && !s.erg && h('label', { class: 'legs' }, h('small', {}, T('Proefbenen', 'Demo legs')), h('input', { type: 'range', min: 0, max: Math.round(me.kg * 7), value: sensors.demo.watts, oninput: e => { sensors.demo.watts = +e.target.value; } })),
      btn(T('Stop', 'Stop'), stop, { cls: 'stop' }));
    leadText();
  }

  const first = () => s.others.length > 0 && s.others.every(o => o.d < s.ride.d);
  function lead() {
    if (s.ride.off || s.ride.passing) { s.ride.off = s.ride.passing = s.ride.lead = false; } else if (first()) s.ride.dropBack();
    else {
      s.ride.takeLead();
      if (!s.ride.together) note(T('Nu doortrappen: je zit in de wind.', 'Push now: you are in the wind.'), { ms: 2500 });
    }
    leadText();
  }
  function leadText() {
    const b = acts.querySelector('.lead-btn');
    if (!b) return;
    const t = s.ride.off ? T('Je zakt terug', 'Dropping back') : s.ride.passing ? T('Naar voren…', 'Moving up…') : first() ? T('Laat je zakken', 'Drop back') : T('Pak de kop', 'Take the lead');
    if (b.textContent !== t) b.textContent = t;
    b.classList.toggle('busy', s.ride.off || s.ride.passing);
  }

  // What the coach changes is said, big, to everyone else.
  let heard = { ...s.clock };
  function listen() {
    const c = s.clock;
    if (!s.leads) {
      const a = c.adj?.[s.you] || 1;
      const b = heard.adj?.[s.you] || 1;
      if (c.level !== heard.level) note(T(`Coach: iedereen ${fmt.pct(c.level)}`, `Coach: everyone ${fmt.pct(c.level)}`));
      else if (a !== b) note(T(`Coach: jij ${fmt.pct(a)}`, `Coach: you ${fmt.pct(a)}`));
      else if (c.run !== heard.run) note(c.run ? T('Coach: verder', 'Coach: resume') : T('Coach: pauze', 'Coach: pause'));
      else if (c.rpm !== heard.rpm) note(c.rpm ? T(`Coach: trap ${c.rpm} rpm`, `Coach: pedal at ${c.rpm} rpm`) : T('Coach: trapfrequentie vrij', 'Coach: any cadence'));
      else if (c.hr !== heard.hr) note(c.hr ? T(`Coach: hartslag tot ${Math.round(c.hr * me.maxhr)}`, `Coach: heart rate up to ${Math.round(c.hr * me.maxhr)}`) : T('Coach: hartslag vrij', 'Coach: no heart rate limit'));
    }
    heard = { ...c, adj: { ...c.adj } };
  }

  // ---------- numbers, four times a second ----------

  let trainer = sensors.slots.trainer?.state;
  function numbers() {
    if (!s.room) return;
    const state = sensors.slots.trainer?.state;
    if (state !== trainer) {
      if (state === 'lost' && trainer === 'on') note(T('Trainer weg. Trap door, we verbinden opnieuw.', 'Trainer lost. Keep pedalling, reconnecting.'), { ms: 6000, kind: 'bad' });
      if (state === 'on' && trainer) note(T('Trainer is er weer.', 'Trainer is back.'));
      trainer = state;
    }
    listen();
    const v = sensors.now();
    const t = s.target();
    const r = s.ride;
    const w = Math.round(r.power * 0.5 + (v.power || 0) * 0.5);
    power.textContent = w;
    const set = (k, text, bad) => { if (small[k].textContent !== text) small[k].textContent = text; small[k].parentNode.className = `metric m-${k} ${bad || ''}`; };
    set('rpm', v.cadence === undefined ? '–' : String(Math.round(v.cadence)), t.rpm && v.cadence !== undefined ? (v.cadence < t.rpm - 5 ? 'low' : v.cadence > t.rpm + 5 ? 'high' : 'good') : '');
    set('hr', v.hr === undefined ? '–' : String(v.hr), t.hr && v.hr ? (v.hr > t.hr ? 'high' : 'good') : '');
    small.rpm.nextSibling.textContent = t.rpm ? T(`doel ${t.rpm} rpm`, `aim ${t.rpm} rpm`) : 'rpm';
    small.hr.nextSibling.textContent = t.hr ? T(`tot ${t.hr} bpm`, `max ${t.hr} bpm`) : 'bpm';
    set('kmh', fmt.num(r.speed * 3.6, 1));
    set('km', fmt.km((r.d || 0) - (s.rec.samples[0]?.[5] ?? r.d ?? 0), 2));

    el.style.setProperty('--zone', ZONES[zone((s.workout ? t.watts : w) / s.ride.ftp)]);
    if (s.workout) {
      const a = t.at;
      const off = w - t.watts;
      const busy = w > 20 && Math.abs(off) > Math.max(12, t.watts * 0.08);
      fill(aim, a.done ? T('Klaar. Rijd rustig uit.', 'Done. Spin easy.') : [T('doel ', 'target '), h('b', {}, t.watts + ' W'), busy && !s.erg && h('em', {}, off < 0 ? T('harder', 'push') : T('rustiger', 'ease off'))]);
      const next = s.workout.steps[a.i + 1];
      const share = x => (Array.isArray(x.p) ? `${fmt.pct(x.p[0])}–${fmt.pct(x.p[1])}` : fmt.pct(x.p));
      fill(now, h('strong', {}, a.done ? fmt.time(s.elapsed) : fmt.time(a.left)), h('span', {}, !s.clock.run ? T('Gepauzeerd', 'Paused') : next ? T(`daarna ${fmt.time(next.s)} op ${share(next)}`, `then ${fmt.time(next.s)} at ${share(next)}`) : a.done ? '' : T('laatste stap', 'last step')));
      head.style.left = `${Math.min(100, (s.elapsed / length(s.workout)) * 100)}%`;
    } else {
      const g = s.grade;
      fill(aim, T(`${fmt.num((w / r.kg), 1)} W/kg`, `${fmt.num((w / r.kg), 1)} W/kg`));
      fill(now, h('strong', {}, s.route && !s.route.flat ? fmt.num(g * 100, 1) + '%' : fmt.time(s.rec.samples.length)), h('span', {}, s.route ? s.route.name : T('Open weg', 'Open road')), s.route && !s.route.flat && h('span', {}, fmt.time(s.rec.samples.length)));
      if (graph) head.style.left = `${(place(s.route, r.d || 0).x / s.route.total) * 100}%`;
    }

    const lead = [{ id: s.you, d: r.d }, ...s.others].sort((a, b) => b.d - a.d)[0];
    for (const tile of faces.children) {
      const id = tile.dataset.id;
      const p = id === s.you ? { power: w, hr: v.hr } : s.others.find(o => o.id === id);
      const rider = s.room.riders.find(x => x.id === id);
      tile.classList.toggle('first', lead.id === id && s.others.length > 0);
      const live = tile.querySelector('.live');
      if (call.lost(id)) continue;
      fill(live, p && (p.power > 0 || p.speed > 0.5 || id === s.you) ? [h('span', { class: 'w' }, Math.round(p.power) + ' W'), h('span', {}, fmt.pct(p.power / (rider?.ftp || 200))), p.hr > 0 && h('span', { class: 'beat' }, icon('heart'), p.hr)] : T('rijdt niet', 'not riding'));
    }
    const saved = Math.round((1 - r.cf) * 100);
    hint.textContent = s.others.length ? (saved > 4 ? T(`${saved}% uit de wind`, `${saved}% less wind`) : r.passing ? T('In de wind, naar voren', 'In the wind, moving up') : lead.id === s.you ? T('Jij rijdt op kop', 'You are in the lead') : '') : '';
    leadText();
    if (s.wait > 0) count.textContent = Math.ceil(s.wait);
    else if (count.textContent) { count.textContent = ''; if (!sensors.ready) note(T('Geen trainer: je kijkt en coacht mee.', 'No trainer: you watch and coach.')); }
  }

  // ---------- the group from above, front on the right ----------

  function drawPack() {
    const all = [{ id: s.you, d: s.ride.d || 0, off: s.ride.off, pass: s.ride.passing, me: true }, ...s.others].sort((a, b) => b.d - a.d);
    packEl.hidden = all.length < 2;
    if (all.length < 2) return;
    const wide = packEl.clientWidth;
    const head = all[0].d;
    const tail = Math.max(all[all.length - 1].d, head - 60);
    const k = Math.min(30, (wide - 84) / Math.max(12, head - tail));
    while (packEl.children.length > all.length) packEl.lastChild.remove();
    while (packEl.children.length < all.length) packEl.append(h('div', { class: 'dot' }, h('u', {}), h('i', {}), h('b', {})));
    all.forEach((o, i) => {
      const e = packEl.children[i];
      const r = s.room?.riders.find(x => x.id === o.id);
      if (!r) return;
      const x = wide - 42 - Math.min(wide - 84, (head - o.d) * k);
      e.style.transform = `translate(${x}px, ${o.pass ? -9 : o.off ? 9 : 0}px)`;
      e.className = 'dot' + (o.me ? ' me' : '') + (i === 0 ? ' first' : '');
      e.style.setProperty('--c', JERSEYS[r.color]);
      e.style.setProperty('--wake', `${Math.round((BIKE_LEN + DRAFT_ZONE * 0.7) * k)}px`);
      const far = head - o.d > 60;
      const name = (o.me ? T('Jij', 'You') : r.name) + (far ? ` ${Math.round(head - o.d)} m` : '');
      if (e.lastChild.textContent !== name) e.lastChild.textContent = name;
    });
  }

  // ---------- every frame ----------

  let raf = 0;
  let last = 0;
  let slow = 0;
  const loop = t => {
    raf = requestAnimationFrame(loop);
    if (t - last < 30) return;
    const dt = last ? Math.min(0.2, (t - last) / 1000) : 0;
    last = t;
    if (t - slow > 250) { slow = t; numbers(); refresh(); }
    const d = s.ride.d ?? 8;
    street?.update(d);
    const bare = !!street?.live;
    el.classList.toggle('photos', bare);
    if (by.textContent !== (bare ? street.by : '')) by.textContent = bare ? street.by : '';
    const cad = sensors.now().cadence || 0;
    // Those ahead fan out to the left, as in an echelon, so each is seen; who
    // rides behind me is in the strip below.
    const line = s.others.filter(o => o.d > d - 0.6).sort((a, b) => a.d - b.d);
    const mine = side('me', MINE + (s.ride.passing ? -0.5 : s.ride.off ? 0.5 : 0), dt);
    world.draw({
      route: s.route, d, dt, bare, eye: mine, riders: [
        { id: s.you, d, me: true, color: JERSEYS[me.color], cadence: cad, side: mine },
        ...line.map((o, i) => { const r = s.room?.riders.find(x => x.id === o.id); return { id: o.id, d: o.d, color: JERSEYS[r?.color || 0], name: r?.name, cadence: o.cadence, lead: i === line.length - 1, side: side(o.id, o.off ? 1.6 : MINE - 0.78 * ((i % 3) + 1), dt) }; }),
      ],
    });
    drawPack();
  };
  // Moves a rider across the path without a jump.
  const sides = new Map();
  const side = (id, to, dt) => { const x = sides.get(id) ?? to; const n = x + (to - x) * Math.min(1, dt * 1.8); sides.set(id, n); return n; };
  refresh();
  numbers();
  raf = requestAnimationFrame(loop);
  return { el, refresh, leave: stop, close: () => { cancelAnimationFrame(raf); street?.close?.(); } };
}
