// Choosing a route (screens/routes.js): how hard one is, how long it takes
// this rider, which ones fit what is asked for and in what order, and three
// for tonight. The routes as routes.json has them. No DOM.
import { landOf, partOf } from './lands.js';
import { speedAt } from './physics.js';

// How hard a route is, 0 to 4, the same for everyone: by its climbing and
// its length, and by how much of the one comes in the other.
const STEPS = [3, 5.5, 9, 14.5];
export const HARD = [0, 1, 2, 3, 4];
export const hardness = ({ total, gain }) => STEPS.filter(x => gain / 110 + total / 18000 + gain / (total / 1000) / 12 >= x).length;

// About how long a route takes someone who rides it alone at EASY of their
// FTP, in minutes, to 5: by the forces of docs/physics.md, over the heights
// of its small profile. What that misses of the climbing, between its
// points, is a hump in each piece of it: up in its first half, down in the other.
const EASY = 0.75;
export function minutes(r, { ftp, kg }) {
  const e = r.shape || [0, 0], n = e.length - 1, half = r.total / n / 2, up = e.slice(1).map((z, i) => z - e[i]);
  const hump = Math.max(0, r.gain - up.reduce((t, z) => t + Math.max(0, z), 0)) / n, secs = z => half / speedAt(EASY * ftp, z / half, kg);
  const min = up.reduce((t, z) => t + secs(z / 2 + hump) + secs(z / 2 - hump), 0) / 60;
  return min < 12 ? Math.max(1, Math.round(min)) : Math.round(min / 5) * 5;
}

// The routes with what a rider wants to know of each: {r, id, part, hard,
// min, like, best, fresh}. likes: the ids liked; book: the record book (of
// race.js), for the best time (s, else 0); rode: the names of the roads
// ridden; fresh: neither ridden nor timed.
export const known = (routes, rider, { likes = [], book = {}, rode = new Set() } = {}) => routes.map(r => {
  const best = book[r.id]?.secs || 0;
  return { r, id: r.id, part: partOf(landOf(r)), hard: hardness(r), min: minutes(r, rider), like: likes.includes(r.id), best, fresh: !best && !rode.has(r.name) };
});

// What can be asked of a route, each with a value or left out: like, fresh:
// true; time: at most so many minutes, or MORE than the most of TIMES; hard,
// kind, mood: that one; here: one of these ids.
export const TIMES = [45, 60, 90, 120];
export const MORE = 'more';
const ASKS = {
  like: x => x.like, fresh: x => x.fresh, hard: (x, v) => x.hard === v, kind: (x, v) => x.r.kind === v, mood: (x, v) => !!x.r.mood?.includes(v),
  time: (x, v) => (v === MORE ? x.min > TIMES.at(-1) : x.min <= v), here: (x, v) => v.includes(x.id),
};
export const fitting = (list, ask) => list.filter(x => Object.entries(ask).every(([k, v]) => v == null || ASKS[k](x, v)));

// The orders, each from the lowest of its number up; near: what one is
// likely to ride, about an hour, those liked first.
const ORDERS = {
  near: x => Math.abs(x.min - 60) - (x.like ? 1000 : 0), time: x => x.min, easy: x => x.hard * 1e5 + x.r.gain, tough: x => -(x.hard * 1e5 + x.r.gain),
  long: x => -x.r.total, up: x => -x.r.gain, steep: x => -(x.r.steep || 0), name: () => 0,
};
export const SORTS = Object.keys(ORDERS);
export const sorted = (list, by) => { const n = ORDERS[by] || ORDERS.near; return [...list].sort((a, b) => n(a) - n(b) || a.r.name.localeCompare(b.r.name)); };

// Three for who has so many minutes (or MORE): one liked or ridden before,
// one new in Europe, one far away; another turn, three others. A lap that is
// much shorter counts as well: laps, how many fit. [{x, why, laps}]; where
// there is none of a sort, one that is new or any that fits is in its place.
const SHORT = 15; // minutes
export function tonight(list, time, turn = 0) {
  const lap = x => x.r.loop && x.min <= SHORT, long = time === MORE, off = x => (lap(x) ? 10 : Math.abs(x.min - time));
  const fit = sorted(list, 'name').filter(x => (long ? x.min >= TIMES.at(-1) : lap(x) || (x.min <= time + 5 && x.min >= time * 0.6)))
    .sort((a, b) => (long ? a.min - b.min : off(a) - off(b)));
  const out = [], free = () => fit.filter(x => !out.some(o => o.x === x));
  for (const [why, ok] of [['known', x => x.like || !x.fresh], ['new', x => x.fresh && !x.like && x.part === 'europe'], ['far', x => x.part !== 'europe']]) {
    const mine = free().filter(ok), all = mine.length ? mine : free();
    if (!all.length) break;
    const x = all[turn % all.length];
    out.push({ x, why: mine.length ? why : x.fresh ? 'new' : 'known', laps: lap(x) && !long ? Math.max(1, Math.round(time / x.min)) : 0 });
  }
  return out;
}
