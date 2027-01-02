// What the ride says of itself: a flag over the picture at each line, with
// its times and what they are against, before each step of a workout and
// after each interval, and at the end; the cues with them, the voice, and
// the sound of the surroundings. docs/sound.md.
import { sensors } from '../ble/sensors.js';
import { call } from '../call.js';
import { against } from '../engine/history.js';
import { COLOUR, marks } from '../engine/lines.js';
import { spot } from '../engine/route.js';
import { ranking, standings, stretchKey } from '../engine/race.js';
import { rainOf } from '../engine/sky.js';
import { ambience, birds, heard, loudest, stepCue } from '../engine/sounds.js';
import { at, length, loose, zone } from '../engine/workout.js';
import { cue, duck, ride, say, surround } from '../sound.js';
import { me } from '../store.js';
import { T, ZONES, fill, fmt, h, icon } from '../ui.js';
import { confetti } from '../view/confetti.js';
import { stretch } from '../view/course.js';
export { stretch };

export const nth = n => T(`${n}e`, n + (Math.floor(n / 10) % 10 === 1 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'), `${n}.`, n === 1 ? '1er' : `${n}e`);
export const secsOf = x => (x < 60 ? `${Math.round(x)} s` : fmt.time(x));
const gapOf = x => (x < 9.95 ? `${fmt.num(x, 1)} s` : secsOf(x));
const far = m => (m < 950 ? `${Math.round(m / 10) * 10} m` : `${fmt.km(m, 1)} km`);
// As a voice reads it: 1:30 is a minute and a half, not one to thirty.
const spoken = s => {
  const [m, r] = [Math.floor(s / 60), Math.round(s % 60)];
  return [m && (m === 1 ? T('1 minuut', '1 minute', '1 Minute', '1 minute')
    : T(`${m} minuten`, `${m} minutes`, `${m} Minuten`, `${m} minutes`)), r && T(`${r} seconden`, `${r} seconds`,
      `${r} Sekunden`, `${r} secondes`)].filter(Boolean).join(T(' en ', ' and ', ' und ', ' et '));
};

const SHORT = 30;  // s: before or after a shorter step its flag is up for less long
const LEAD = 3;    // s before a step its flag comes
const MOMENT = 3000; // ms: what the lines give within it, as a climb that begins just past the start's line, is on one flag
const WEIGHT = { sky: 0, line: 1, step: 2, end: 3 }; // a flag that is up gives way only to one as weighty

// The flag itself: a sign with a mark in the colour of the line or the zone,
// at its foot the line as it is painted: a band where something begins,
// chequers where it ends (view/world.js paints the same).
function sign() {
  const el = h('div', { class: 'moment', role: 'status' });
  let left = 0;     // ms it is still up
  let weight = 0;
  let last = 0;
  // Under what lies over the top of the picture there, and the note; on the
  // coach's screen, which has no picture, at its foot.
  const put = () => {
    const ride = el.parentNode, box = ride.getBoundingClientRect(), view = ride.querySelector('.view').getBoundingClientRect();
    const mid = view.width ? view.left + view.width / 2 : box.left + box.width / 2, half = el.offsetWidth / 2;
    const heads = [...ride.querySelectorAll('.faces, .race, .meter, .tools > *'), ...document.querySelectorAll('#note.show')].map(e => e.getBoundingClientRect())
      .filter(r => r.height && r.right > mid - half && r.left < mid + half);
    const top = view.width ? Math.max(view.top, ...heads.map(r => r.bottom)) + 8 : ride.querySelector('.plan').getBoundingClientRect().top - el.offsetHeight - 8;
    Object.assign(el.style, { top: `${Math.round(top - box.top)}px`, left: `${Math.round(mid - box.left)}px` });
  };
  return {
    el,
    get on() { return left > 0; },
    // ic: an icon; more: up to three lines under the title; end: chequers;
    // ink: of the icon on the colour; w: how weighty. Whether it came up.
    show({ ic, title, more = [], colour, ink = 'var(--paper)', end = false, ms = 4000, w = WEIGHT.line }) {
      if (left > 0 && w < weight) return false;
      [left, weight, last] = [ms, w, performance.now()];
      el.className = 'moment show' + (end ? ' end' : '');
      el.style.setProperty('--c', colour);
      el.style.setProperty('--on', ink);
      fill(el, h('i', { 'aria-hidden': 'true' }, icon(ic)), h('div', {}, h('strong', {}, title), more.filter(Boolean).slice(0, 3).map(x => h('small', {}, x))));
      put();
      return true;
    },
    // Some four times a second. The coach's word goes before it: it waits.
    keep() {
      const now = performance.now(), waits = !!document.querySelector('.shout.show');
      el.classList.toggle('waits', waits);
      if (left > 0 && !waits) { left -= now - last; if (left > 0) put(); else el.classList.remove('show'); }
      last = now;
    },
  };
}

// s: the session; land: the route's country; sky(): the one over the ride now (engine/sky.js); scene: where the
// confetti falls; aimOf(step): its target in my watts, watts(w): so many watts
// as the screen writes them; near(d): what stands by the road (heard).
export function moments(s, { land, sky, scene, aimOf, watts, near = () => [] }) {
  const flag = sign();
  s.marks = s.roams ? [] : marks(s.home, land);
  ride(true);
  const book = m => s.book[stretchKey(s.road, m)]?.secs;

  // ---------- the lines ----------

  // A time against my record: {secs, was, pr}, as race.js's record gives it.
  const mine = n => (n.pr ? T(`Record! ${gapOf(n.was - n.secs)} sneller`, `Record! ${gapOf(n.was - n.secs)} faster`,
    `Rekord! ${gapOf(n.was - n.secs)} schneller`, `Record ! ${gapOf(n.was - n.secs)} plus vite`)
    : !n.was ? '' : n.secs - n.was < 0.05 ? T('Precies je record', 'Exactly your record', 'Genau dein Rekord', 'Exactement ton record')
      : T(`${gapOf(n.secs - n.was)} boven je record van ${fmt.time(n.was)}`, `${gapOf(n.secs - n.was)} over your record of ${fmt.time(n.was)}`,
        `${gapOf(n.secs - n.was)} über deinem Rekord von ${fmt.time(n.was)}`,
        `${gapOf(n.secs - n.was)} au-dessus de ton record de ${fmt.time(n.was)}`));
  const than = (secs, was, what) => (Math.abs(secs - was) < 0.05 ? T(`Even snel als ${what}`, `As fast as ${what}`,
    `Genauso schnell wie ${what}`, `Aussi vite que ${what}`)
    : secs < was ? T(`${gapOf(was - secs)} sneller dan ${what}`, `${gapOf(was - secs)} faster than ${what}`,
      `${gapOf(was - secs)} schneller als ${what}`, `${gapOf(was - secs)} plus vite que ${what}`)
      : T(`${gapOf(secs - was)} langzamer dan ${what}`, `${gapOf(secs - was)} slower than ${what}`,
        `${gapOf(secs - was)} langsamer als ${what}`, `${gapOf(secs - was)} moins vite que ${what}`));
  // ... and against the quickest of the others over it so far.
  const theirs = n => { const x = ranking(s.racers.filter(o => !o.me), n.id)[0]; return x && than(n.secs, x.secs, x.name); };

  // What each line gives: a flag (sign.show), its cue, what the voice says,
  // `line`, it in short, for under a weightier one of the same moment, and `then`, for under all those where there is room.
  const goes = () => s.beyond() && (s.solo ? T('De weg gaat door: kies zelf waarheen', 'The road goes on: choose your own way',
    'Die Straße geht weiter: Wähle selbst, wohin', 'La route continue : choisis où aller')
    : T('De weg gaat door', 'The road goes on', 'Die Straße geht weiter', 'La route continue'));
  const there = () => T('Finish!', 'Finish!', 'Im Ziel!', 'Arrivée !');
  function finish(n) {
    const all = s.racers, order = standings(all), i = order.findIndex(o => o.me), first = order[0], time = fmt.time(n.secs);
    const behind = i > 0 && first.fin && T(`${gapOf(n.secs - first.fin)} achter ${first.name}`, `${gapOf(n.secs - first.fin)} behind ${first.name}`,
      `${gapOf(n.secs - first.fin)} hinter ${first.name}`, `${gapOf(n.secs - first.fin)} derrière ${first.name}`);
    return { ic: 'flag', end: true, colour: COLOUR.line, w: WEIGHT.end, ms: 9000, cue: 'fin', party: true,
      title: all.length > 1 ? T(`Finish! ${nth(i + 1)} van ${all.length}`, `Finish! ${nth(i + 1)} of ${all.length}`,
        `Im Ziel! ${nth(i + 1)} von ${all.length}`, `Arrivée ! ${nth(i + 1)} sur ${all.length}`) : `${there()} ${time}`,
      more: [[all.length > 1 && time, behind].filter(Boolean).join(' · '), mine(n)], then: goes(),
      say: `${there()} ${spoken(n.secs)}.${n.pr ? T(' Een record!', ' A record!', ' Ein Rekord!', ' Un record !') : ''}` };
  }
  // The line of the start again. n: the lap's time, where it was timed; round:
  // how many are ridden. A road that is no loop is ridden back from its end, where it does not go on.
  function lap(n, round) {
    const { loop, total } = s.home, left = round && s.finish > s.ride.d ? Math.ceil((s.finish - s.ride.d) / total - 0.001) : 0;
    const back = !!round && !loop && round.n % 2 === 1, last = loop && left === 1;
    const name = !loop ? T('De hele route', 'The whole route', 'Die ganze Strecke', 'Tout le parcours') : T('Ronde', 'Lap', 'Runde', 'Tour')
      + (round ? ` ${round.n}` : '');
    const whole = n ? `${name}: ${fmt.time(n.secs)}` : '';
    const before = s.records.filter(r => r.id === 'lap').slice(0, -1);
    const versus = !n ? '' : n.pr || !loop || !before.length ? mine(n) : than(n.secs, before.at(-1).secs,
      T(`ronde ${before.length}`, `lap ${before.length}`, `Runde ${before.length}`, `tour ${before.length}`));
    const on = goes() || (back ? (left ? T('Nu terug naar de finish', 'Now back to the finish', 'Jetzt zurück ins Ziel', 'Maintenant, retour vers l’arrivée')
      : T('Je rijdt hem nu terug, tot je stopt', 'You now ride it back, until you stop',
        'Du fährst sie jetzt zurück, bis du aufhörst', 'Tu le refais maintenant dans l’autre sens, jusqu’à ce que tu t’arrêtes'))
      : left > 1 ? T(`Nog ${left} te gaan`, `${left} to go`, `Noch ${left}`, `Encore ${left}`) : !round || s.finish ? ''
        : !loop ? T('Je rijdt hem weer heen', 'You ride it out again', 'Du fährst sie wieder hin', 'Tu repars dans le premier sens')
        : round.n === 1 ? T('De route gaat rond tot je stopt', 'The route goes round until you stop',
          'Die Strecke geht im Kreis, bis du aufhörst', 'Le parcours tourne en boucle jusqu’à ce que tu t’arrêtes') : '');
    const title = last ? T('Laatste ronde!', 'Last lap!', 'Letzte Runde!', 'Dernier tour !')
      : back ? T('Eind van de route', 'End of the route', 'Ende der Strecke', 'Fin du parcours') : round && !loop ? T('Terug bij de start', 'Back at the start',
        'Zurück am Start', 'De retour au départ') : '';
    return { ic: loop ? 'lap' : 'flag', end: true, colour: COLOUR.line, ms: 5000, cue: last ? 'bell' : n?.pr ? 'pr' : 'lap', say: last ? title : '',
      title: title || whole || T(`${name} klaar`, `${name} done`, `${name} geschafft`, `${name} : terminé`),
        more: [title && whole, versus, on], line: whole && [whole, n.pr && mine(n)].filter(Boolean).join(' · ') };
  }
  const sprint = () => T('Sprint!', 'Sprint!', 'Sprint!', 'Sprint !');
  // A climb, a sprint or cobbles begin.
  function begins(m) {
    const len = far(m.to - m.from), best = !s.workout && book(m), rec = best ? `${T('Record', 'Record', 'Rekord', 'Record')} ${fmt.time(best)}` : '';
    if (m.kind === 'cobbles') return { ic: 'stones', colour: COLOUR.cobbles, ink: COLOUR.line, ms: 3000, cue: 'same', title: T('Kasseien!', 'Cobbles!',
      'Kopfsteinpflaster!', 'Pavés !'), more: [len] };
    if (m.kind === 'sprint') return { ic: 'bolt', colour: COLOUR.sprint, ms: 3000, cue: 'sprint', title: `${sprint()} ${len}`, more: [rec], line: sprint() };
    const how = `${len} · ${fmt.num(m.grade * 100, 1)}%`;
    return { ic: 'peak', colour: COLOUR.kom, ms: 4000, cue: 'climb', title: stretch(m), more: [how, rec], line: `${stretch(m)}: ${how}`, say: `${stretch(m)}: ${how}` };
  }
  // A climb or a sprint is done; n: my time over it, where it was timed.
  function ends(m, n) {
    const kom = m.kind === 'kom', time = n && fmt.time(n.secs), name = stretch(m);
    if (!n && !kom) return null; // cobbles, or a sprint that was not timed
    return { ic: kom ? 'peak' : 'bolt', end: true, colour: COLOUR[m.kind], ms: 5000, cue: n?.pr ? 'pr' : kom ? 'top' : 'same',
      title: !kom ? `Sprint: ${time}` : T('Boven!', 'Top!', 'Oben!', 'Au sommet !') + (time ? ` ${time}` : ''), more: [kom && name, n && mine(n), n && theirs(n)],
      line: time ? `${name}: ${time}${n.pr ? T(', een record!', ', a record!', ', ein Rekord!', ', un record !') : ''}` : '' };
  }

  // What the news gives, the weightiest first.
  function told(news) {
    const timed = id => news.find(n => n.id === id && n.secs);
    const round = news.find(n => n.id === 'round'), done = s.finish > 0 && s.finish <= s.ride.d;
    return [timed('fin') && finish(timed('fin')), (timed('lap') || (round && !done)) && lap(timed('lap'), done ? null : round),
      ...s.segs.filter(x => timed(x.id)).map(x => ends(x, timed(x.id))),
      ...news.filter(n => n.mark && !(n.mark.end && timed(n.id))).map(({ mark: m }) => (m.end ? ends(m) : begins(m)))].filter(Boolean);
  }
  // All of one moment: one flag with the rest under it in short, and one
  // sound; none where a weightier flag is up.
  let just = { at: -MOMENT, news: [] };
  function lines(news) {
    const now = performance.now(), before = now - just.at < MOMENT ? just : { news: [] };
    const all = [...before.news, ...news], list = news.length ? told(all) : [];
    if (!list.length) return;
    const [top, ...rest] = list, cues = loudest(list.map(x => x.cue));
    if (!flag.show({ ...top, more: [...top.more.filter(Boolean), ...rest.map(x => x.line), top.then] })) return;
    just = { at: now, news: all, cue: cues[0] };
    if (cues[0] === before.cue) return; // it sounded just now
    cues.forEach(c => cue(c));
    say(top.say);
    if (top.party) party();
  }
  const party = () => { if (!scene.closest('.zen, .boarded')) confetti(scene); };

  // ---------- a workout ----------

  let step;       // the one under way, as last seen
  let shown = -1; // the one whose flag was shown
  // A step without a target: the trainer that held the watts lets go.
  const lets = x => loose(x) && me.erg && sensors.controls && T('De trainer laat je even los', 'The trainer lets go for now',
    'Der Trainer lässt dich kurz los', 'Le home-trainer te laisse faire un moment');
  const what = x => (loose(x) ? (x.max ? T('Alles wat je hebt!', 'All you have!', 'Alles, was du hast!', 'À fond !') : T('Vrij rijden', 'Ride free',
    'Frei fahren', 'Allure libre')) : aimOf(x));
  function announce(i, ms) {
    const x = s.workout.steps[i];
    shown = i;
    const n = s.reps.findIndex(([a, b]) => i >= a && i < b);
    const z = zone(Math.max(...[x.p].flat()), me.pzones), ic = { go: 'up', up: 'up', same: 'target' }[stepCue(s.workout, i, s.reps)] || 'down';
    flag.show({ ic, title: x.max ? what(x) : `${what(x)} · ${fmt.time(x.s)}`, colour: ZONES[z], ink: z < 6 ? 'var(--ink)' : undefined, ms, w: WEIGHT.step,
      more: [[x.max && fmt.time(x.s), n >= 0 && T(`Interval ${n + 1} van ${s.reps.length}`, `Interval ${n + 1} of ${s.reps.length}`,
        `Intervall ${n + 1} von ${s.reps.length}`, `Intervalle ${n + 1} sur ${s.reps.length}`),
        x.rpm && `${x.rpm} rpm`].filter(Boolean).join(' · '), lets(x)] });
  }
  const tell = x => {
    if (x.s < SHORT) return;
    say((loose(x) ? `${what(x)} ${spoken(x.s)}` : `${spoken(x.s)} ${T('op', 'at', 'bei', 'à')} ${aimOf(x).replace(/ W$/, ' watt')}`)
      + (x.rpm ? T(`, cadans ${x.rpm}`, `, cadence ${x.rpm}`, `, Trittfrequenz ${x.rpm}`, `, cadence ${x.rpm}`) : ''));
  };
  // The interval that ended at step i, held against its target; false when
  // it was no interval, or hardly ridden.
  function verdict(i) {
    const n = s.reps.findIndex(([, b]) => b === i), rep = s.reps[n];
    const planned = rep ? s.workout.steps.slice(...rep).reduce((a, x) => a + x.s, 0) : 0;
    const x = rep && against(s.rec.samples, [rep])[0];
    if (!x || x.secs < planned / 2) return false;
    const next = s.workout.steps[i], off = Math.abs(x.watts - x.aim);
    flag.show({ ic: x.state === 'good' || !x.aim ? 'check' : x.watts > x.aim ? 'up' : 'down', title: `${n + 1}/${s.reps.length} · ${watts(x.watts)}`,
      colour: `var(--${x.state || 'good'})`, ms: planned < SHORT ? 2000 : 4000, w: WEIGHT.step,
      more: [!x.aim ? '' : x.state === 'good' ? T(`Op doel (${watts(x.aim)})`, `On target (${watts(x.aim)})`,
        `Auf Zielwert (${watts(x.aim)})`, `Dans la cible (${watts(x.aim)})`)
        : x.watts > x.aim ? T(`${watts(off)} boven je doel van ${watts(x.aim)}`, `${watts(off)} over your target of ${watts(x.aim)}`,
          `${watts(off)} über deinem Ziel von ${watts(x.aim)}`, `${watts(off)} au-dessus de ta cible de ${watts(x.aim)}`)
          : T(`${watts(off)} onder je doel van ${watts(x.aim)}`, `${watts(off)} under your target of ${watts(x.aim)}`,
            `${watts(off)} unter deinem Ziel von ${watts(x.aim)}`, `${watts(off)} sous ta cible de ${watts(x.aim)}`),
      T(`Nu ${fmt.time(next.s)} ${loose(next) ? '' : 'op '}${aimOf(next)}`, `Now ${fmt.time(next.s)} ${loose(next) ? '' : 'at '}${aimOf(next)}`,
        `Jetzt ${fmt.time(next.s)} ${loose(next) ? '' : 'bei '}${aimOf(next)}`,
        `Maintenant ${fmt.time(next.s)} ${loose(next) ? '' : 'à '}${aimOf(next)}`), lets(next)] });
    return true;
  }
  function over() {
    const secs = s.rec.samples.length, { on, aimed } = s.hit, reps = against(s.rec.samples, s.reps).filter(x => x.aim);
    const good = reps.filter(x => x.state === 'good').length, share = aimed > 0 && fmt.pct(on / aimed);
    flag.show({ ic: 'check', end: true, title: T('Klaar! Goed gedaan', 'Done! Well ridden', 'Fertig! Gut gemacht', 'Terminé ! Bien roulé'),
      colour: 'var(--go)', ms: 10000, w: WEIGHT.end,
      more: [!s.watching && [secs < 60 ? secsOf(secs) : `${Math.round(secs / 60)} min`, share && T(`${share} op doel`, `${share} on target`,
        `${share} auf Zielwert`, `${share} dans la cible`)].filter(Boolean).join(' · '),
        reps.length > 1 && T(`${good} van de ${reps.length} intervallen op doel`, `${good} of ${reps.length} intervals on target`,
          `${good} der ${reps.length} Intervalle auf Zielwert`, `${good} intervalles sur ${reps.length} dans la cible`)] });
    say(T('Klaar! Goed gedaan.', 'Done! Well ridden.', 'Fertig! Gut gemacht.', 'Terminé ! Bien roulé.'));
    if (secs > length(s.workout) / 2) party();
  }
  function steps(a) {
    const { steps: all } = s.workout, next = all[a.i + 1];
    // The first one as the workout starts, not after a reload in it.
    if (step === undefined && a.i === 0 && s.elapsed < 1) { announce(0, 2500); tell(all[0]); }
    if (step !== undefined && a.i !== step) {
      if (a.done) over();
      else {
        const ended = a.i === step + 1 && !s.watching && verdict(a.i);
        if (!ended && shown !== a.i) announce(a.i, 2500);
        tell(all[a.i]);
      }
      shown = a.i;
    }
    step = a.i;
    const lead = Math.min(a.step.s, next?.s) < SHORT ? 1 : LEAD;
    if (a.left > lead && shown > a.i) shown = a.i; // the clock was set back
    if (next && !a.done && s.clock.run && shown <= a.i && a.left <= lead) announce(a.i + 1, (a.left + (lead > 1 ? 2 : 1)) * 1000);
  }

  // ---------- the weather, where it changes ----------

  // A word as a shower comes, and one as it clears; once each, where no other flag is up.
  let turn = '';
  function turns() {
    const { weather, to, k } = sky(), now = !(k > 0) ? '' : to === 'rain' ? 'rain' : weather === 'rain' ? 'sun' : '';
    if (now && now !== turn && flag.on) return;
    if (now && now !== turn) flag.show({ ic: now, w: WEIGHT.sky, ms: 4000, colour: now === 'rain' ? 'var(--z2)' : 'var(--sun)', ink: 'var(--ink)',
      title: now === 'rain' ? T('Er komt een bui aan', 'A shower is coming', 'Ein Schauer kommt', 'Une averse arrive') : T('Het klaart op', 'It is clearing up',
        'Es klart auf', 'Le ciel se dégage') });
    turn = now;
  }

  // ---------- each look ----------

  // Whether something is to be said or counted now, to be asked each frame:
  // then the screen does not wait for its next quarter of a second.
  let beat = '';
  const due = () => {
    const a = s.workout && s.room && s.wait === 0 && at(s.workout, s.elapsed);
    const now = `${s.room ? Math.ceil(s.wait) : ''} ${a ? a.i : ''} ${a && a.left <= LEAD ? Math.ceil(a.left) : ''}`;
    const is = s.news.length > 0 || now !== beat;
    beat = now;
    return is;
  };
  // a: where the workout is; pedalling: whether the legs turn. Of what was
  // passed while the picture stood still, behind another tab, only the finish.
  let looked = performance.now();
  function tick(a, pedalling) {
    const now = performance.now(), slept = now - looked > MOMENT;
    looked = now;
    lines(s.news.splice(0).filter(n => !slept || n.id === 'fin'));
    if (a && s.wait === 0) steps(a);
    if (s.wait === 0) turns();
    flag.keep();
    const r = s.ride, d = r.d || 0;
    duck(call.in, call.level);
    surround(s.watching || s.wait > 0 || r.d == null ? null : {
      ...ambience({ v: r.speed, blows: r.air, cf: r.cf, surface: s.surface, coasting: !pedalling, rain: rainOf(sky()) }),
      birds: birds(sky(), spot(s.route, d).ele), near: heard(near(d), s.route, d, s.finish) });
  }
  return { el: flag.el, tick, due, get on() { return flag.on; }, close: () => ride(false) };
}
