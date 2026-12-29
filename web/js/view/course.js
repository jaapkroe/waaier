// The road as a height profile, with who rides there: the 1.5 km around me,
// me at a third of it, or the whole route, a tap from one to the other (the
// ride's map with it, ride.js). Above it the slope, the height where I ride,
// and what comes: the top, the next climb, or how far round; between them,
// where it fits, the route's name, or around me where that is: the climb, the
// sprint or the cobbles, and the street. A scale bar says how far is how wide; between groups apart, how many
// seconds. The climbs, the sprint and the cobbles stand out, each in the colour of its lines on the road. Beside the slope, the road's
// surface where it is no plain road, and in a wind which way it blows as I ride.
import { COLOUR, marks, spans } from '../engine/lines.js';
import { markAt, streetAt } from '../engine/names.js';
import { gap } from '../engine/race.js';
import { ahead, heading, outlook, place, setts, startOf, surfaceAt } from '../engine/route.js';
import { airAt } from '../engine/wind.js';
import { T, fmt, h, icon, inkOn } from '../ui.js';

// The one that follows the road: metres behind me, ahead, and a height every
// so many metres. Me at a third, to see who comes behind as well as ahead.
export const NEAR = { back: 500, len: 1000, step: 10 };
const GRIP = 28;  // px: so near my dot a finger takes it up
const STEP = 250; // m: what an arrow key moves it
// Slope colours, as on the signs of a climb: steeper is warmer.
export const SLOPE = [[0.08, '#d64532'], [0.05, '#f0883e'], [0.02, '#f2c94c'], [-0.02, '#b7d8a4'], [-1, '#b9d8ea']];
const colour = g => SLOPE.find(([from]) => g >= from)[1];
const LEAD = '#ffd23f';
const INK = '#14303d';
const MORE = '800 12px Overpass, system-ui, sans-serif';
const TAG = '700 12px Overpass, system-ui, sans-serif';
// How far the dot above mine in a stack stays up, in radii: my letter reads under it.
const CLEAR = 1.4;

const far = m => (m < 950 ? `${Math.max(50, Math.round(m / 50) * 50)} m` : fmt.km(m, 1) + ' km');
// A gap as the race box says it: 12 s, from a minute 1:05; under a second none.
export const secs = t => { const s = Math.round(t); return s < 1 ? '' : s < 60 ? `${s} s` : fmt.time(s); };
// A round length for the scale bar, at most a quarter of the width: 10 m, 20, 50,
// 100, … 50 km.
export function scale(metres) {
  const want = metres / 4;
  const round = [1, 2, 5].flatMap(k => [10, 100, 1000, 10000].map(p => k * p)).sort((a, b) => a - b);
  return round.filter(m => m <= want).pop() || round[0];
}
const length = m => (m < 1000 ? `${m} m` : `${m / 1000} km`);
// The surfaces one feels (route.js); a steel deck rides as asphalt. land:
// the route's country.
const SURFACE = { paving_stones: land => (setts(land) ? T('kasseien', 'cobbles', 'Kopfsteinpflaster', 'pavés')
  : T('klinkers', 'cobbles', 'Klinker', 'pavés')), gravel: () => T('grind', 'gravel', 'Schotter', 'gravier'),
  dirt: () => T('onverhard', 'dirt', 'unbefestigt', 'terre'), unpaved: () => T('onverhard', 'unpaved', 'unbefestigt', 'non revêtu') };
// What a stretch of the road (lines.js, marks) is called.
export const stretch = x => (x.kind === 'sprint' ? T('Sprint', 'Sprint', 'Sprint', 'Sprint')
  : x.kind === 'cobbles' ? T('Kasseien', 'Cobbles', 'Kopfsteinpflaster', 'Pavés') : T(`Klim ${x.id.slice(1)}`, `Climb ${x.id.slice(1)}`,
    `Anstieg ${x.id.slice(1)}`, `Montée ${x.id.slice(1)}`));

// Where the air comes from as I ride, by eighths of the way round to the right.
const SIDES = () => [T('tegen', 'against you', 'von vorn', 'de face'),
  T('schuin tegen, van rechts', 'from ahead on the right', 'schräg von vorn, von rechts', 'de trois quarts face, par la droite'),
    T('van rechts', 'from the right', 'von rechts', 'de la droite'),
  T('schuin mee, van rechts', 'from behind on the right', 'schräg von hinten, von rechts', 'de trois quarts dos, par la droite'),
    T('mee', 'behind you', 'von hinten', 'de dos'), T('schuin mee, van links', 'from behind on the left',
      'schräg von hinten, von links', 'de trois quarts dos, par la gauche'),
  T('van links', 'from the left', 'von links', 'de la gauche'),
    T('schuin tegen, van links', 'from ahead on the left', 'schräg von vorn, von links', 'de trois quarts face, par la gauche')];
// Air (wind.js's airAt) as an arrow the way it goes, up the way I ride: degrees
// round to the right, by 15, so that it does not tremble; and which of SIDES.
export const blowing = ({ head, side }) => ({ turn: Math.round((Math.atan2(side, -head) * 12) / Math.PI) * 15,
  from: (Math.round((Math.atan2(-side, head) * 4) / Math.PI) + 8) % 8 });

// The wind on the ride's screen: that arrow with its force, in words for who
// cannot see it. at(dir): I ride `dir` degrees now.
export function windMark(wind) {
  const arrow = icon('up'), words = h('small', { class: 'sr' });
  let last;
  return { el: h('i', { class: 'c-wind' }, arrow, h('span', { class: 'sr' }, T(' windkracht ', ' wind force ', ' Windstärke ', ' vent de force ')),
    String(wind.bft), words),
    at(dir) {
      const { turn, from } = blowing(airAt(wind, dir));
      if (last === (last = `${turn} ${from}`)) return;
      arrow.style.transform = `rotate(${turn}deg)`;
      words.textContent = `, ${SIDES()[from]}, `;
    } };
}

export class Course {
  // route: with heights. zoom: 'near' or 'all', changed by show(); tap: what a tap does.
  // finish: where the ride ends, in metres from the start; 0 for no end.
  // land: the route's country (routes.json), for what its paving stones are called.
  // wind: the ride's (wind.js's windOf), or none. put: my dot can be dragged
  // along the road, and is let go at so many metres as ridden (the arrow keys: STEP further or back).
  constructor(route, { zoom = 'near', tap, finish = 0, land, wind, put } = {}) {
    this.route = route;
    this.land = land;
    this.finish = finish;
    this.zoom = zoom;
    this.marks = route.grows ? [] : marks(route, land);
    this.canvas = h('canvas', { 'aria-hidden': 'true' });
    this.slope = h('span');
    this.ele = h('span', { class: 'c-ele' });
    this.wind = wind && windMark(wind);
    this.left = h('span', { class: 'c-left' }, this.slope, this.wind?.el, this.ele);
    this.right = h('span', { class: 'c-right' });
    this.name = h('span', { class: 'c-name' }, route.name || '');
    this.top = h('span', { class: 'c-top' }, this.left, this.name, this.right);
    this.el = h('button', { type: 'button', class: 'course', 'aria-label': '', onclick: tap }, this.top, this.canvas);
    this.outlook = null;
    this.drawn = '';
    this.tags = []; // the gaps drawn: [{x, y, w, text}]
    this.pull = null; // my dot held: {from (the road at the left edge), d (where it is held)}
    if (put) this.#drags(put);
  }

  // My dot taken up within GRIP px of it and moved: it follows the finger
  // over the road as it stands still; a tap that moves nothing is a tap.
  #drags(set) {
    const { el, canvas } = this, put = d => { set(d); this.update({ ...this.last, d }); };
    let down = null;
    el.classList.add('drags');
    const at = e => Math.min(1, Math.max(0, (e.clientX - canvas.getBoundingClientRect().left) / canvas.clientWidth));
    const over = e => !!this.view && Math.abs(at(e) * this.view.w - this.view.mine) <= GRIP;
    // A hand over it, where a click takes it up, and not the glass of a tap that zooms.
    const hand = e => { el.classList.toggle('grab', !down && over(e)); el.classList.toggle('grabbing', !!down); };
    el.addEventListener('pointerdown', e => {
      const v = this.view;
      if (!over(e)) return;
      down = { x: e.clientX, view: v, d: this.last.d };
      el.setPointerCapture(e.pointerId);
      hand(e);
    });
    el.addEventListener('pointermove', e => {
      hand(e);
      if (!down || (!this.pull && Math.abs(e.clientX - down.x) < 6)) return;
      this.pull = { from: down.view.from, d: this.#there(at(e), down) };
      this.update(this.last);
    });
    const drop = e => {
      const to = e.type === 'pointerup' && this.pull?.d;
      down = null;
      hand(e);
      if (!this.pull) return;
      this.pull = null;
      el.addEventListener('click', stop, { capture: true, once: true });
      setTimeout(() => el.removeEventListener('click', stop, { capture: true }), 50);
      if (to !== false) put(to);
    };
    const stop = e => { e.stopPropagation(); e.preventDefault(); };
    el.addEventListener('pointerup', drop);
    el.addEventListener('pointercancel', drop);
    el.addEventListener('keydown', e => {
      const way = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (way && this.last) { e.preventDefault(); put(Math.max(0, this.last.d + way * STEP)); }
    });
  }

  // Where on the road, as ridden, share x of the way across is: in the whole route on this lap, the same way round.
  #there(x, { view, d }) {
    if (view.from !== null) return Math.max(0, view.from + x * (NEAR.back + NEAR.len));
    const { laps, back } = place(this.route, Math.max(0, d)), m = x * this.route.total;
    return laps * this.route.total + (back ? this.route.total - m : m);
  }

  show(zoom) {
    this.zoom = zoom;
    this.drawn = '';
    if (this.last) this.update(this.last);
  }

  // In another look: its colours read again.
  recolour() { this.ink = ''; this.drawn = ''; }

  // Not where the rider turned it off, nor in a view too low for it (app.css).
  get seen() { return this.canvas.clientWidth > 0; }

  // The words, a few times a second. d: where I am.
  update(now) {
    this.last = now;
    const { d } = now;
    const r = this.route;
    const o = (this.outlook = outlook(r, d));
    // The slope over 20 m, and the height in the middle of it: here.
    const [e0, here, e1] = ahead(r, d, { back: 10, len: 10, step: 10 });
    const grade = (this.grade = (e1 - e0) / 20);
    this.el.classList.toggle('all', this.zoom === 'all');
    const surface = SURFACE[surfaceAt(r, d)]?.(this.land);
    fill2(this.slope, h('b', {}, fmt.num(grade * 100, 1) + '%'), surface && h('span', { class: 'c-surface' }, ` ${surface}`));
    this.wind?.at(heading(r, d));
    fill2(this.ele, icon('peak'), h('span', { class: 'sr' }, T(' hoogte ', ' height ', ' Höhe ', ' altitude ')), `${fmt.num(Math.round(here))} m`);
    let what;
    if (this.zoom === 'all' && r.grows) what = T(`${fmt.km(d - startOf(r), 1)} km verkend`, `${fmt.km(d - startOf(r), 1)} km explored`,
      `${fmt.km(d - startOf(r), 1)} km erkundet`, `${fmt.km(d - startOf(r), 1)} km explorés`);
    else if (this.zoom === 'all') {
      const long = r.loop ? r.total : r.total - startOf(r), done = Math.max(0, o.back ? r.total - o.x : long - o.toGo);
      what = (r.loop ? T(`ronde ${o.lap} · `, `lap ${o.lap} · `, `Runde ${o.lap} · `, `tour ${o.lap} · `)
        : '') + `${fmt.km(done, 1)} / ${fmt.km(long, 1)} km` + (o.back ? T(' terug', ' back', ' zurück', ' retour') : '');
    } else if (o.top) what = T(`top over ${far(o.top.in)} · ${Math.round(o.top.gain)} m`, `top in ${far(o.top.in)} · ${Math.round(o.top.gain)} m`,
      `Gipfel in ${far(o.top.in)} · ${Math.round(o.top.gain)} m`, `sommet dans ${far(o.top.in)} · ${Math.round(o.top.gain)} m`);
    else if (o.climb && o.climb.in < 3000) what = T(`klim over ${far(o.climb.in)} · ${fmt.num(o.climb.grade * 100, 1)}%`,
      `climb in ${far(o.climb.in)} · ${fmt.num(o.climb.grade * 100, 1)}%`,
      `Anstieg in ${far(o.climb.in)} · ${fmt.num(o.climb.grade * 100, 1)}%`, `côte dans ${far(o.climb.in)} · ${fmt.num(o.climb.grade * 100, 1)}%`);
    else if (r.grows) what = '';
    else if (r.loop) what = T(`ronde ${o.lap} · nog ${far(o.toGo)}`, `lap ${o.lap} · ${far(o.toGo)} to go`,
      `Runde ${o.lap} · noch ${far(o.toGo)}`, `tour ${o.lap} · encore ${far(o.toGo)}`);
    else what = o.back ? T(`terug · nog ${far(o.toGo)}`, `back · ${far(o.toGo)} to go`, `zurück · noch ${far(o.toGo)}`, `retour · encore ${far(o.toGo)}`)
      : T(`nog ${far(o.toGo)} tot het eind`, `${far(o.toGo)} to the end`, `Ende in ${far(o.toGo)}`, `fin dans ${far(o.toGo)}`);
    fill2(this.right, what);
    if (this.pull) fill2(this.right, T('naar ', 'to ', 'nach ', 'vers '), h('b', {}, `km ${fmt.km(place(r, this.pull.d).x, 1)}`));
    // The slope and what comes always, whole: where there is no room for all
    // of it, of the title the street goes, then all of it, then the height.
    const near = this.zoom !== 'all', on = near && markAt(this.marks, r, d), part = on ? stretch(on) : '', full = () => this.top.scrollWidth > this.top.clientWidth;
    const title = [part, near && streetAt(r, d)].filter(Boolean).join(' · ') || r.name || '';
    this.ele.hidden = false;
    for (const t of new Set([title, part, ''])) {
      fill2(this.name, t);
      this.name.hidden = !t;
      if (!full()) break;
    }
    if (full()) this.ele.hidden = true;
    const tap = this.zoom === 'all' ? T('Tik voor de 1,5 km om je heen.', 'Tap for the 1.5 km around you.',
      'Tippe für die 1,5 km um dich herum.', 'Touche pour voir 1,5 km autour de toi.') : T('Tik voor de hele route.', 'Tap for the whole route.',
        'Tippe für die ganze Strecke.', 'Touche pour voir tout le parcours.');
    const move = this.el.classList.contains('drags') ? T(' Sleep je bolletje om ergens anders te rijden.', ' Drag your dot to ride somewhere else.',
      ' Zieh deinen Punkt, um woanders zu fahren.', ' Fais glisser ton point pour rouler ailleurs.') : '';
    this.el.setAttribute('aria-label', `${title ? title + ': ' : ''}${this.left.textContent}, ${what}. ${tap}${move}`);
    this.el.dataset.zoom = this.zoom;
  }

  // The picture, every frame, only when something in it moved.
  // riders: [{d, color, name, me, speed, trail}], me among them; now: the
  // seconds since the start, for the gaps (race.js).
  // ghost: where my best ride is, an open dot; null without one.
  draw(d, riders = [], now = null, ghost = null) {
    const c = this.canvas;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = c.clientWidth;
    const hgt = c.clientHeight;
    if (!w || !hgt) return;
    const r = this.route;
    const z = this.zoom === 'all' ? null : NEAR;
    const wide = z ? z.back + z.len : r.total;
    // Where on the canvas: on the road around me, a third of it behind me (of a
    // road that is no loop from its first metre while I am not so far yet), or
    // on the route as a whole, on a loop before the line at its beginning.
    const from = this.pull ? this.pull.from ?? 0 : z ? Math.max(r.loop ? -Infinity : 0, d - z.back) : 0;
    const xOf = z ? dd => ((dd - from) / wide) * w : dd => (place(r, Math.max(0, dd)).x / r.total) * w;
    // The ink, paper and leader's yellow of the look (app.css).
    if (!this.ink) {
      const css = getComputedStyle(this.el);
      this.ink = css.getPropertyValue('--ink').trim() || INK;
      this.paper = css.getPropertyValue('--paper').trim() || '#fff';
      this.lead = css.getPropertyValue('--lead').trim() || LEAD;
    }
    // The gaps count on while nobody moves: with any drawn, anew each second.
    const key = [this.zoom, w, hgt, dpr, Math.round(xOf(d) * 2), Math.round((from * w * 2) / wide), this.tags.length && Math.floor(now), r.grows,
      ...riders.map(o => Math.round(xOf(o.d) * 2)), this.pull && Math.round(xOf(this.pull.d) * 2), ghost !== null && Math.round(xOf(ghost) * 2)].join();
    if (key === this.drawn) return;
    this.drawn = key;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(hgt * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(hgt * dpr); }
    const g = c.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, hgt);
    let e;
    if (z) e = ahead(r, from + z.back, z);
    else {
      const n = Math.max(2, Math.min(r.n, Math.round(w / 2)));
      e = Array.from({ length: n }, (_, i) => r.ele[Math.round((i / (n - 1)) * (r.n - 1))]);
    }
    const lo = Math.min(...e);
    const span = Math.max(30, Math.max(...e) - lo);
    const yOf = v => hgt - 3 - ((v - lo) / span) * (hgt - 8);
    const px = i => (i / (e.length - 1)) * w;
    const run = z ? z.step : r.total / (e.length - 1);
    // The slope over some 40 m, so that the colours do not flicker.
    const k = Math.max(1, Math.round(20 / run));
    for (let i = 0; i + 1 < e.length; i++) {
      const a = Math.max(0, i - k);
      const b = Math.min(e.length - 1, i + k + 1);
      g.fillStyle = colour((e[b] - e[a]) / ((b - a) * run));
      g.beginPath();
      g.moveTo(px(i), hgt);
      g.lineTo(px(i), yOf(e[i]));
      g.lineTo(px(i + 1) + 0.5, yOf(e[i + 1]));
      g.lineTo(px(i + 1) + 0.5, hgt);
      g.fill();
    }
    const height = x => { const f = (x / w) * (e.length - 1); const i = Math.max(0, Math.min(e.length - 2, Math.floor(f))); return yOf(e[i] + (e[i + 1] - e[i]) * (f - i)); };
    this.#stretches(g, z ? [from, from + wide] : [0, r.total], w, hgt, height);
    g.strokeStyle = this.ink;
    g.lineWidth = 2;
    g.beginPath();
    e.forEach((v, i) => (i ? g.lineTo(px(i), yOf(v)) : g.moveTo(px(i), yOf(v))));
    g.stroke();
    // The finish: a chequered post across the road, where it is in view.
    const fx = this.finish > 0 && (z ? xOf(this.finish) : (place(r, this.finish).x / r.total) * w);
    const post = fx !== false && fx >= 0 && fx <= w ? Math.min(w - 4, Math.max(4, fx)) : null;
    if (post !== null) flag(g, post, hgt, this.ink, this.paper);
    // The riders, a dot each with the first letter of the name, where they
    // ride, the first ringed yellow and me in the ink. Too close together
    // to tell apart, they are one stack there: up to three dots, the
    // front-most on top, me always among them, and +n for the rest. A thin
    // line down from where I ride.
    const R = Math.max(6, Math.min(9, hgt / 3.6));
    const front = Math.max(...riders.map(o => o.d));
    this.view = { w, from: z ? from : null, mine: xOf(d) };
    const dots = riders.map(o => ({ ...o, x: xOf(o.me && this.pull ? this.pull.d : o.d), lead: riders.length > 1 && o.d === front })).filter(o => o.x >= -R && o.x <= w + R);
    const gx = ghost === null ? -1 : xOf(ghost);
    if (gx >= 0 && gx <= w) {
      g.strokeStyle = this.ink;
      g.lineWidth = 2;
      g.beginPath();
      g.arc(gx, Math.max(R + 1, height(gx) - R - 1), R - 2, 0, 7);
      g.stroke();
    }
    const mine = dots.find(o => o.me);
    if (mine) {
      g.strokeStyle = this.ink;
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(mine.x, 0);
      g.lineTo(mine.x, hgt);
      g.stroke();
    }
    // Each stack as a pile on the road, its +n beside the top (to the left
    // at the right edge), and from where to where it takes room: its dots,
    // the +n, my line.
    g.font = MORE;
    const piles = stacks(dots, R * 1.8).map(st => {
      const x = Math.max(R, Math.min(w - R, st.x));
      const p = pile(st, Math.max(R + 1, height(x) - R - 1), R, hgt);
      const tw = p.more ? g.measureText(`+${p.more}`).width + 8 : 0;
      const right = x + R + 2 + tw <= w;
      const at = right ? x + R + 2 : x - R - 2 - tw;
      const line = st.all.includes(mine) ? mine.x : x;
      return { ...st, ...p, x, tw, at, l: Math.min(x - R, tw ? at : x, line - 1), r: Math.max(x + R, tw ? at + tw : x, line + 1) };
    });
    // The scale bar low at the right, or at the top where riders are there.
    const bar = this.#scale(g, w, hgt, wide, piles);
    // Between each two groups apart, the gap in seconds as the race box has
    // it, in the room between them, clear of the post and the scale bar.
    g.font = TAG;
    const texts = apart(piles, wide / w, now).map(t => (t === null ? '' : secs(t)));
    const rooms = texts.map((t, i) => ({ from: piles[i + 1].r + 3, to: piles[i].l - 3, w: t ? Math.ceil(g.measureText(t).width) + 10 : Infinity }));
    const road = (x0, x1) => { let y = hgt; for (let x = x0; x < x1 + 4; x += 4) y = Math.min(y, height(Math.min(x, x1))); return y; };
    const boxes = [bar, post !== null && { x0: post - 6, y0: 0, x1: post + 6, y1: hgt }].filter(Boolean);
    this.tags = tags(rooms, boxes, road, hgt).flatMap((p, i) => (p ? [{ ...p, w: rooms[i].w, text: texts[i] }] : []));
    for (const t of this.tags) tag(g, t, this.ink, this.paper);
    for (const st of [...piles.filter(st => !st.all.includes(mine)), ...piles.filter(st => st.all.includes(mine))]) {
      for (let i = st.shown.length - 1; i >= 0; i--) {
        const o = st.shown[i];
        dot(g, st.x, st.ys[i], R, o.color || '#888888', o.me ? this.ink : o.lead ? this.lead : this.paper, ([...(o.name || '').trim()][0] || '').toUpperCase(), o.me);
      }
      if (st.more) more(g, st.at, st.ys[0], st.tw, `+${st.more}`, this.ink, this.paper);
    }
  }

  // The stretches from a to b, m as ridden: the air over each in its colour, a bar on top from where it begins to where it ends, and its
  // name where there is room for that.
  #stretches(g, [a, b], w, hgt, height) {
    const x = d => ((d - a) / (b - a)) * w;
    g.font = TAG;
    g.textAlign = 'left';
    g.textBaseline = 'alphabetic';
    for (const m of this.marks) for (const [p, q] of spans(this.route, m, a, b)) {
      const [x0, x1] = [x(p), Math.max(x(q), x(p) + 2)], name = stretch(m), wide = g.measureText(name).width;
      g.fillStyle = COLOUR[m.kind];
      g.globalAlpha = 0.2;
      g.beginPath();
      g.moveTo(x0, 0);
      for (let i = x0; i < x1; i += 4) g.lineTo(i, height(i));
      g.lineTo(x1, height(x1));
      g.lineTo(x1, 0);
      g.fill();
      g.globalAlpha = 1;
      g.fillRect(x0, 0, x1 - x0, 4);
      if (x1 - x0 < wide + 12) continue;
      g.fillStyle = this.ink;
      g.fillText(name, x0 + 5, 16);
    }
  }

  // How far is how wide: a bar of a round length, bottom right, or top right
  // where one of the piles is there. → the room it takes, a little more: {x0, y0, x1, y1}.
  #scale(g, w, hgt, metres, piles) {
    const m = scale(metres);
    const len = (m / metres) * w;
    const text = length(m);
    g.font = '700 11px Overpass, system-ui, sans-serif';
    const tw = g.measureText(text).width;
    const x1 = w - 6;
    const x0 = x1 - len;
    const y = scaleAt(piles, x0 - tw - 12, hgt);
    g.fillStyle = this.paper;
    g.globalAlpha = 0.85;
    g.beginPath();
    g.roundRect(x0 - tw - 10, y - 13, len + tw + 14, 16, 4);
    g.fill();
    g.globalAlpha = 1;
    g.fillStyle = this.ink;
    g.textBaseline = 'alphabetic';
    g.textAlign = 'right';
    g.fillText(text, x0 - 4, y);
    g.strokeStyle = this.ink;
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(x0, y - 7);
    g.lineTo(x0, y - 2);
    g.lineTo(x1, y - 2);
    g.lineTo(x1, y - 7);
    g.stroke();
    return { x0: x0 - tw - 12, y0: y - 15, x1: w, y1: y + 5 };
  }
}

// Where the scale bar's words stand, from x0 to the right edge: low, or at the top where a pile
// ({r: its right, ys: its dots}) reaches down into it there, but not as high as the top.
export const scaleAt = (piles, x0, hgt) => (piles.some(p => p.r > x0 && Math.max(...p.ys) > hgt - 30 && Math.min(...p.ys) > 30) ? 15 : hgt - 5);

// Riders at x (on the canvas) and d (on the road) as stacks: those less
// than gap apart are one, at the x of the one most to the right, with all of
// them front first, up to most of them shown (me always, when there), and
// how many more.
export function stacks(dots, gap, most = 3) {
  const out = [];
  for (const o of [...dots].sort((a, b) => b.x - a.x)) {
    const last = out.at(-1);
    if (last && last.x - o.x < gap) last.all.push(o);
    else out.push({ x: o.x, all: [o] });
  }
  return out.map(({ x, all }) => {
    all.sort((a, b) => b.d - a.d);
    const shown = all.slice(0, most);
    const me = all.find(o => o.me);
    if (me && !shown.includes(me)) shown[most - 1] = me;
    return { x, all, shown, more: all.length - shown.length };
  });
}

// A stack as a pile on the road: the middle of its bottom dot at low (px),
// the top one whole in a canvas hgt high, each R/2 to 1.6R above the next as
// there is room, the front-most on top, and the one just above me so far up
// that my letter reads. No room for that with three: the front one and me,
// +n the rest. → {shown, ys: the middle of each, more}
export function pile(st, low, R, hgt) {
  const fit = step => Math.max(R * 0.5, Math.min(R * 1.6, step));
  const lay = shown => {
    const k = shown.length;
    const m = shown.findIndex(o => o.me);
    let step = k > 1 ? fit((low - R - 1) / (k - 1)) : 0;
    let mine = step;
    if (m > 0 && step < CLEAR * R) {
      mine = CLEAR * R;
      if (k > 2) step = fit((low - R - 1 - mine) / (k - 2));
    }
    const steps = Array.from({ length: k - 1 }, (_, i) => (i + 1 === m ? mine : step));
    let y = Math.max(low, R + 1 + steps.reduce((a, b) => a + b, 0));
    const ys = [y];
    for (let i = k - 2; i >= 0; i--) ys.unshift((y -= steps[i]));
    return { shown, ys, more: st.all.length - k };
  };
  const p = lay(st.shown);
  const m = st.shown.findIndex(o => o.me);
  return m > 0 && st.shown.length > 2 && p.ys.at(-1) + R > hgt + 1 ? lay([st.shown[0], st.shown[m]]) : p;
}

// The seconds between each two stacks side by side (right to left, as
// stacks gives them): from the last of the one ahead to the first of the
// one behind, as the race box has them (race.js gap: who rides where when,
// else metres and speed). Null where the road between them is not the room
// between them on the canvas (per: metres a pixel), as with one a lap
// ahead on the whole route.
export function apart(sts, per, now = null) {
  return sts.slice(1).map((b, i) => {
    const p = sts[i].all.reduce((m, o) => (o.x < m.x ? o : m));
    const q = b.all.reduce((m, o) => (o.x > m.x ? o : m));
    if (Math.abs(Math.abs(p.d - q.d) - (p.x - q.x) * per) > per) return null;
    return p.d >= q.d ? gap(p, q, now) : gap(q, p, now);
  });
}

// Where each gap goes: in the room between two stacks ({from, to}, px), a
// label w wide and 16 high, on the road (road(x0, x1): the highest y of it
// there), as near the middle of the room as it can be without touching what
// is in the way (boxes, [{x0, y0, x1, y1}]: the finish post, the scale bar),
// else lifted over it; where neither is free, none. → [{x, y} or null], the
// middle of each.
export function tags(rooms, boxes, road, hgt) {
  const half = 8;
  const hits = (x, y, w) => boxes.some(b => x - w / 2 < b.x1 && x + w / 2 > b.x0 && y - half < b.y1 && y + half > b.y0);
  return rooms.map(({ from, to, w }) => {
    const mid = (from + to) / 2;
    const xs = [mid, ...boxes.flatMap(b => [b.x0 - w / 2, b.x1 + w / 2])]
      .filter(x => x - w / 2 >= from && x + w / 2 <= to).sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid));
    for (const x of xs) {
      const on = Math.max(half + 1, Math.min(hgt - half - 1, road(x - w / 2, x + w / 2) - half - 2));
      for (const y of [on, ...boxes.map(b => b.y0 - half - 1).filter(y => y >= half + 1 && y < on)]) if (!hits(x, y, w)) return { x, y };
    }
    return null;
  });
}

// A gap: in the look's ink on its paper, as the scale bar.
function tag(g, { x, y, w, text }, ink, paper) {
  g.font = TAG;
  g.fillStyle = paper;
  g.globalAlpha = 0.9;
  g.beginPath();
  g.roundRect(x - w / 2, y - 8, w, 16, 4);
  g.fill();
  g.globalAlpha = 1;
  g.fillStyle = ink;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, x, y + 1);
}

// How many more in a stack: beside its top dot, from left, tw wide, in the
// look's ink on its paper.
function more(g, left, y, tw, text, ink, paper) {
  g.font = MORE;
  g.fillStyle = paper;
  g.beginPath();
  g.roundRect(left, y - 8, tw, 16, 8);
  g.fill();
  g.fillStyle = ink;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, left + tw / 2, y + 1);
}

// A finish post: squares of the look's ink and paper from the road to the top.
function flag(g, x, hgt, ink, paper) {
  const sq = 4;
  for (let y = 0, i = 0; y < hgt; y += sq, i++) {
    g.fillStyle = i % 2 ? paper : ink;
    g.fillRect(x - sq, y, sq, sq);
    g.fillStyle = i % 2 ? ink : paper;
    g.fillRect(x, y, sq, sq);
  }
}

function dot(g, x, y, r, fill, ring, letter, me) {
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fillStyle = fill;
  g.fill();
  g.lineWidth = me ? 3 : 2;
  g.strokeStyle = ring;
  g.stroke();
  // A light one has a thin line round it, or it is lost on the look's paper.
  if (inkOn(fill) === '#000' && !me) { g.lineWidth = 1; g.strokeStyle = 'rgba(20,48,61,.55)'; g.beginPath(); g.arc(x, y, r + 1, 0, Math.PI * 2); g.stroke(); }
  if (!letter) return;
  g.fillStyle = inkOn(fill);
  g.font = `800 ${Math.round(r * 1.25)}px Overpass, system-ui, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(letter, x, y + 1);
}
// Only when the text changes, so that a screen reader is not kept busy.
function fill2(el, ...kids) {
  const probe = h('span', {}, ...kids);
  if (probe.innerHTML === el.innerHTML) return;
  el.replaceChildren(...probe.childNodes);
}
