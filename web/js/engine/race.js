// Racing: where each one rides, how far apart in seconds, a finish line,
// times over stretches of the road (a lap, a climb, the sprint), records,
// and what riding earns. docs/physics.md, "Racing".
import { saving } from './physics.js';
import { at, climbs, startOf } from './route.js';

// In a wheel: more than a tenth less air drag from the wheel ahead. Less is
// riding in the wind, on the screen too: the share out of the wind is said
// from this on, and so is who leads (ride.js).
export const FELT = 0.1;

// Where a rider was when, a point a second for the last ten minutes: for
// the gap as a race gives it, at one spot on the road.
export class Trail {
  constructor(keep = 600) { this.keep = keep; this.d = []; this.t = []; }

  add(d, t) {
    const n = this.d.length;
    if (n && d < this.d[n - 1] - 50) this.d = this.t = []; // back at the start
    else if (n && (d <= this.d[n - 1] || t - this.t[n - 1] < 1)) return;
    this.d = [...this.d.slice(-this.keep + 1), d];
    this.t = [...this.t.slice(-this.keep + 1), t];
  }

  // When it was at d; null where it has not been, as far as it knows.
  when(d) {
    const { d: ds, t: ts } = this;
    const n = ds.length;
    if (!n || d < ds[0] || d > ds[n - 1]) return null;
    let [lo, hi] = [0, n - 1];
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (ds[m] <= d) lo = m; else hi = m; }
    return ds[hi] === ds[lo] ? ts[lo] : ts[lo] + ((d - ds[lo]) / (ds[hi] - ds[lo])) * (ts[hi] - ts[lo]);
  }
}

// Seconds between two riders at now: how long ago the one ahead was where
// the one behind is (its trail), which a hill does not stretch. Without
// that: how long the one behind takes to where the one ahead is, at its
// own speed, and no slower than walking pace.
export function gap(ahead, behind, now) {
  const t = now == null ? null : ahead.trail?.when(behind.d);
  return t == null ? (ahead.d - behind.d) / Math.max(1.5, behind.speed || 0) : Math.max(0, now - t);
}

// Who is ahead of whom: who is furthest on; or, where order has both (the ids
// from the front, bunch.js), as that says, so two side by side do not change about.
const from = order => (a, b) => (order?.includes(a.id) && order.includes(b.id) ? order.indexOf(a.id) - order.indexOf(b.id) : b.d - a.d);

// The order: who finished first, by time, then who is ahead.
// riders: [{id, d, fin}], fin the time at the finish or 0.
export const standings = (riders, order) => [...riders].sort((a, b) => (a.fin && b.fin ? a.fin - b.fin : (b.fin ? 1 : 0) - (a.fin ? 1 : 0) || from(order)(a, b)));

// The ones just ahead of me and just behind on the road, each with the gap
// in seconds at now; null where there is none. Who has finished rides no more.
export function around(me, others, now) {
  const on = others.filter(o => !o.fin);
  const ahead = on.filter(o => o.d > me.d).sort((a, b) => a.d - b.d)[0];
  const behind = on.filter(o => o.d <= me.d).sort((a, b) => b.d - a.d)[0];
  return { ahead: ahead ? { ...ahead, secs: gap(ahead, me, now) } : null, behind: behind ? { ...behind, secs: gap(me, behind, now) } : null };
}

// Every other one on the road, from the front to the back: ahead of me
// (up) or not, how far in metres, and the gap in seconds at now.
export function gaps(me, others, now, order) {
  return others.filter(o => !o.fin).sort(from(order))
    .map(o => ({ ...o, up: from(order)(o, me) < 0, m: Math.abs(o.d - me.d), secs: o.d > me.d ? gap(o, me, now) : gap(me, o, now) }));
}

// Where everyone in a ride is, as one screen shows it: from, whom the gaps
// are to (me; for who watches and on the coach's screen, front, the first
// still on the road, or null: not who has gone before the line), and of each by id the place, the time of who is in, and
// the gap (gaps) of who is not. all: as Session.racers.
export function field(all, now, order, front = false) {
  const list = standings(all, order), from = (!front && all.find(o => o.me)) || list.find(o => !o.fin && !o.gone) || null;
  const far = new Map(from ? gaps(from, all.filter(o => o !== from), now, order).map(o => [o.id, o]) : []);
  return { from, by: new Map(list.map((o, i) => [o.id, { ...o, ...far.get(o.id), place: i + 1 }])) };
}

// Who sits in whose wheel, by the shelter the physics gives each one where
// it rides (saving; in a wind lee, wind.js): riders [{id, d, v}] → Map of id → the id of the wheel
// that takes more than FELT of its air drag, or null. Who stands still
// shelters nobody, as on the road (ride.js).
export function wheels(riders, lee = null) {
  const on = riders.filter(o => o.v > 0.3);
  return new Map(riders.map(r => { const { S, wheel } = lee ? lee.of(r.id) : saving(r, on); return [r.id, S > FELT ? wheel.id : null]; }));
}

// Leading: someone in my wheel, and I in nobody's. w: wheels().
export const leads = (id, w) => !w.get(id) && [...w.values()].includes(id);

// Where rider i of a ride stands at the start, m as ridden: rows of two behind
// the line (start: route.js's startOf), the first i in the front one.
export const grid = (start, i) => start - 5 - 2.5 * Math.floor(i / 2);

// The laps of a loop to choose from: as many as come to 100 km at most, and
// always one. A road that is no loop has its end as the first, back at the
// line as the second.
const LAPS = [1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30];
const lapsOn = route => LAPS.filter(n => n === 1 || (route.loop ? n * route.total <= 100e3 : n === 2));
// The laps a race has on a route: those asked for ({laps}), or the most it has
// to choose from, where they were asked for on a shorter one. 0: none.
export const lapsOf = (finish, route) => (route?.lat && finish?.laps > 0 ? Math.min(Math.round(finish.laps), lapsOn(route).pop()) : 0);

// How long a race is, in metres from the line: laps of the route or
// kilometres ({km}). 0: it does not end.
export function raceLength(finish, route) {
  if (finish?.km > 0) return Math.min(500, finish.km) * 1000;
  const n = lapsOf(finish, route);
  return n && n * route.total - (route.loop ? 0 : startOf(route) * (n % 2 ? 1 : 2));
}
// Where it ends, in metres as ridden (route.js's place).
export const finishLine = (finish, route) => { const m = raceLength(finish, route); return m && startOf(route) + m; };

// How many rounds are ridden at d: past the line of a loop again; of any
// other road at its end, at the line again, and so on.
export function rounds(route, d) {
  if (!route?.lat) return 0;
  const { total, loop } = route, start = startOf(route);
  return Math.max(0, loop ? Math.floor((d - start) / total) : Math.floor((d + total) / (2 * total)) + Math.floor((d + start) / (2 * total)));
}

// The ends to choose from: none, laps of a loop, the end of a road (or there
// and back), kilometres on the open road.
export function finishes(route) {
  if (!route?.lat) return [null, ...[5, 10, 15, 20, 25, 30, 40, 50, 60, 80, 100].map(km => ({ km }))];
  return [null, ...lapsOn(route).map(laps => ({ laps }))];
}

// Where a ride leaves the route, m as ridden, and goes on over the roads beyond (explore.js's onward): at its finish, or at the end of a
// road that is no loop. Infinity: it goes round.
export const endOf = (finish, route) => (!route?.lat ? Infinity : finish || (route.loop ? Infinity : route.total));

// The stretches of a route that are timed, in metres along it as it is
// ridden: each climb of 20 m or more (k1, k2, …; of more than CLIMBS the
// highest ones, as the server keeps 16 times of a rider), of one before the
// line the part after it; and, where the last 500 m to the line or to the end
// of the road rise less than 15 m, the sprint (s): on a lap whose line is not
// at 0 m that runs on into the next. [{id, kind, from, to, gain, grade}]
const CLIMBS = 10;
export function segments(route) {
  if (!route?.lat) return [];
  const s = route.step, start = startOf(route), high = d => at(route, d).ele;
  const cut = c => {
    const from = Math.max(start, c.from * s), to = c.to * s, gain = from > c.from * s ? high(to) - high(from) : c.gain;
    return { from, to, gain, grade: gain / (to - from) };
  };
  const all = route.flat ? [] : climbs(route.ele, s).filter(c => c.to * s > start).map(cut).filter(c => c.gain >= 20)
    .map((c, i) => ({ id: 'k' + (i + 1), kind: 'kom', ...c, gain: Math.round(c.gain) }));
  const most = new Set([...all].sort((a, b) => b.gain - a.gain).slice(0, CLIMBS)), out = all.filter(c => most.has(c));
  const to = route.total + (route.loop ? start : 0), from = to - s * Math.round(500 / s);
  if (route.total >= 2000 && high(to) - high(from) < 15) out.push({ id: 's', kind: 'sprint', from, to, gain: 0, grade: 0 });
  return out;
}

// Times over stretches, as one rides. Each is timed from where it begins
// to where it ends in the same lap, ridden forward (a road that is no loop
// is ridden back from its end: not that way); each lap too ('lap', from
// the line), and the finish ('fin') once. from: where the timing begins.
export class Splits {
  constructor(route, { finish = 0, from = 0, segs = segments(route) } = {}) {
    this.route = route?.lat ? route : null;
    this.finish = finish;
    this.done = from >= finish && finish > 0;
    const start = startOf(route);
    this.all = this.route ? [{ id: 'lap', kind: 'lap', from: start, to: route.total + (route.loop ? start : 0) }, ...segs] : [];
    this.open = new Map(); // id: {base, t}
  }

  // From d0 to d1 in the time t0 to t1, seconds since the start: what was
  // finished on the way, [{id, secs}].
  step(d0, d1, t0, t1) {
    const out = [];
    if (!(d1 > d0)) return out;
    const when = x => t0 + ((x - d0) / (d1 - d0)) * (t1 - t0);
    if (this.finish && !this.done && d0 < this.finish && d1 >= this.finish) {
      this.done = true;
      out.push({ id: 'fin', secs: when(this.finish) });
    }
    const r = this.route;
    if (!r) return out;
    // The laps ridden forward that d0 to d1 touches, by where each begins:
    // from the one before, whose line may lie past its end.
    const every = r.loop ? r.total : 2 * r.total;
    for (let k = Math.max(0, Math.floor(d0 / every) - 1); k * every <= d1; k++) {
      const base = k * every;
      for (const x of this.all) {
        const [a, b] = [base + x.from, base + x.to];
        const was = this.open.get(x.id);
        if (d0 < b && b <= d1 && was?.base === base) {
          out.push({ id: x.id, secs: when(b) - was.t });
          this.open.delete(x.id);
        }
        if (d0 < a && a <= d1) this.open.set(x.id, { base, t: when(a) });
      }
    }
    return out;
  }

  // The stretches under way at t: [{id, kind, secs}], the lap not among them.
  now(t) { return this.all.filter(x => x.kind !== 'lap' && this.open.has(x.id)).map(x => ({ ...x, secs: t - this.open.get(x.id).t })); }
}

// The result of a race: riders [{times: {fin}, d}], who finished first by
// time, then who is not in yet by how far they got (d, metres, as last
// known; who has none last); each with its place (0: not in) and time
// behind the winner.
export function result(riders) {
  const fin = riders.filter(r => r.times?.fin > 0).sort((a, b) => a.times.fin - b.times.fin);
  const win = fin[0]?.times.fin;
  const out = riders.filter(r => !(r.times?.fin > 0)).sort((a, b) => (b.d ?? -1) - (a.d ?? -1));
  return [...fin.map((r, i) => ({ ...r, place: i + 1, secs: r.times.fin, behind: r.times.fin - win })), ...out.map(r => ({ ...r, place: 0, secs: 0, behind: 0 }))];
}

// A race kept with a ride, brought up to date from the room as the others
// come in after me: their times, so the places, and how far who is not in
// has got (d). Null when nothing is new. One whose place went, and who rode
// on in a new one, has a new id: theirs by the name, when one rider of the
// race alone is missing with it and one new in the room alone has it.
export function update(race, riders) {
  let news = false;
  const lost = race.riders.filter(r => !r.me && !riders.some(y => y.id === r.id));
  const fresh = riders.filter(y => !race.riders.some(r => r.id === y.id));
  const one = (a, name) => (name && a.filter(x => x.name === name).length === 1 ? a.find(x => x.name === name) : null);
  const list = race.riders.map(r => {
    const x = !r.me && (riders.find(y => y.id === r.id) || (one(lost, r.name) && one(fresh, r.name)));
    if (!x || (!x.times && x.id !== r.id)) return r;
    const times = { ...r.times, ...x.times };
    const d = Number.isFinite(x.d) ? Math.round(x.d) : r.d;
    if (x.id === r.id && d === r.d && Object.keys(times).every(k => times[k] === r.times?.[k])) return r;
    news = true;
    return { ...r, id: x.id, times, ...(d === undefined ? {} : { d }) };
  });
  return news ? { ...race, riders: list, place: result(list).find(r => r.me)?.place || 0 } : null;
}

// Who was quickest over a stretch: [{times: {id: secs}}] → those with a
// time for it, quickest first, each with its secs.
export const ranking = (riders, id) => riders.filter(r => r.times?.[id] > 0).map(r => ({ ...r, secs: r.times[id] })).sort((a, b) => a.secs - b.secs);

// Which road a record is of: one of ours by its id, one's own GPX by its
// name and length (of a road that is no loop from the line on, as it is timed), or the open road.
export const roadKey = (id, route) => (!route?.lat ? 'open' : id && id !== 'gpx' ? id : `gpx:${route.name}:${Math.round(raceLength({ laps: 1 }, route))}`);

// Where in the record book the time over a stretch of that road is kept: a climb's with its length, so that a time over the climb as it
// started or was numbered before is not held against it.
export const stretchKey = (road, { id, kind, from, to }) => `${road}:${id}${kind === 'kom' ? '-' + Math.round(to - from) : ''}`;

// A record book, {key: {secs, at}}: puts a time in it, when it is the best.
// was: the best before it, 0 when there was none; pr: it beat that.
export function record(book, key, secs, at = Date.now()) {
  const was = book[key]?.secs || 0;
  if (!was || secs < was) book[key] = { secs: Math.round(secs * 10) / 10, at };
  return { was, pr: !!was && secs < was };
}

// The record book as a list, by road, the road of the newest record first:
// [{road, gpx, times: [{id, line, secs, at}]}]. The keys are the road's (a
// lap, or the whole of a road that is no loop: 'lap'), a stretch of it
// ('road:k1-860', 'road:s': stretchKey) or a finish ('road:fin:metres'; laps of a road
// are metres with a fraction); gpx: the name of one's own GPX, else null.
// A climb's time without its length ('road:k1') is an old one: left out.
export function roadRecords(book) {
  const roads = new Map();
  for (const [key, { secs, at }] of Object.entries(book || {})) {
    if (/:k\d+$/.test(key)) continue;
    const [, road, seg, line] = /^(.*?)(?::(k\d+|s)(?:-\d+)?|:fin:(\d+(?:\.\d+)?))?$/.exec(key);
    if (!roads.has(road)) roads.set(road, []);
    roads.get(road).push({ id: seg || (line ? 'fin' : 'lap'), line: +line || 0, secs, at: at || 0 });
  }
  const order = x => ({ lap: 0, s: 2, fin: 3 })[x.id] ?? 1;
  return [...roads].map(([road, times]) => ({
    road, gpx: /^gpx:(.*):\d+$/.exec(road)?.[1] ?? null,
    times: times.sort((a, b) => order(a) - order(b) || a.line - b.line || a.id.localeCompare(b.id, 'en', { numeric: true })),
  })).sort((a, b) => Math.max(...b.times.map(x => x.at)) - Math.max(...a.times.map(x => x.at)));
}

// The Monday a time falls in, at midnight, on this device's clock.
export const monday = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.getTime(); };
const before = w => { const d = new Date(w); d.setDate(d.getDate() - 7); return d.getTime(); };

// Weeks in a row with a ride, up to this one, or to the last while this
// one has none yet. times: when the rides began, ms.
export function streak(times, now = Date.now()) {
  const weeks = new Set(times.map(monday));
  let w = monday(now);
  if (!weeks.has(w)) w = before(w);
  let n = 0;
  for (; weeks.has(w); w = before(w)) n++;
  return n;
}

// What riding earns, in this order. A few, kept calm.
export const BADGES = ['first', 'group', 'finish', 'win', 'pr', 'km100', 'km1000', 'weeks4', 'weeks12'];

// What the rides on this device have earned: {badge: the ride that did it}.
// What the demo trainer rode earns nothing.
export function earned(rides) {
  const out = {};
  const give = (id, r) => { out[id] ??= r.id; };
  const seen = [];
  let km = 0;
  for (const r of rides.filter(x => !x.meta?.demo).sort((a, b) => a.id - b.id)) {
    const m = r.meta || {};
    seen.push(r.id);
    km += (r.stats?.dist || 0) / 1000;
    give('first', r);
    if (m.partners?.length) give('group', r);
    if (m.race?.place) give('finish', r);
    if (m.race?.place === 1 && m.race.of > 1) give('win', r);
    if (m.records?.some(p => p.pr)) give('pr', r);
    if (km >= 100) give('km100', r);
    if (km >= 1000) give('km1000', r);
    const weeks = streak(seen, r.id);
    if (weeks >= 4) give('weeks4', r);
    if (weeks >= 12) give('weeks12', r);
  }
  return out;
}
