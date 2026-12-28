// The lines painted across the road: the start, the finish, and where each
// climb, sprint and stretch of cobbles begins and ends (docs/world3d.md,
// "The road's surface"). Both pictures paint them alike: world.js and
// scenery.js.
import { segments } from './race.js';
import { place, setts, startOf } from './route.js';

const COBBLES = 150; // m: a shorter stretch of them, as a paved hairpin, gets no lines
const WHITE = '#f2f2ee';
// What each is painted in, on white: a start as a band, an end in chequers.
export const COLOUR = { line: '#1d1d1f', kom: '#d62f2f', sprint: '#1f9d45', cobbles: '#f5c518' };

// The stretches that have a line at both ends: the timed ones (segments) and
// each stretch of cobbles, in m along the route: [{id, kind, from, to, ...}].
// What is painted here is what the ride says and sounds (sounds.js, crossed).
export function marks(route, land) {
  if (!route?.lat) return [];
  const cobbles = setts(land) ? (route.surface || []).filter(([a, b, k]) => k === 'paving_stones' && b - a >= COBBLES) : [];
  return [...segments(route), ...cobbles.map(([from, to], i) => ({ id: 'c' + (i + 1), kind: 'cobbles', from, to }))];
}

// Where such a stretch lies on the way from a to b, m as ridden: each lap of a loop, and of another road only on the way there, as it is
// timed: [[from, to], ...].
export function spans(route, { from, to }, a, b) {
  const every = route.loop ? route.total : 2 * route.total, out = [];
  for (let k = Math.max(route.loop ? -Infinity : 0, Math.floor((a - to) / every)); k * every + from < b; k++) {
    if (k * every + to > a) out.push([Math.max(a, k * every + from), Math.min(b, k * every + to)]);
  }
  return out;
}

// Where they lie, m along the route (as route.js's place), and which:
// [{at, kind, end}]. The finish is where the ride ends (finish, m as
// ridden, 0: it does not; race: there is one, so this is a race), else the
// end of the route; of a loop that is the start (startOf), then the one line
// is the finish. Of two on one spot the first here is painted. land: the route's country. Without a route on the map,
// m as ridden.
export function lines(route, finish = 0, land) {
  if (!route?.lat) return [{ at: 0, kind: 'line', end: false }, ...(finish > 0 ? [{ at: finish, kind: 'line', end: true }] : [])];
  const { loop, total } = route, start = startOf(route);
  const all = [{ at: finish > 0 ? place(route, finish).x : loop ? start : total, kind: 'line', end: true, race: finish > 0 }, { at: start, kind: 'line', end: false }];
  for (const { kind, from, to } of marks(route, land)) all.push({ at: from, kind, end: false }, { at: place(route, to).x, kind, end: true });
  const out = [];
  for (const l of all) {
    const at = loop && total - l.at < 0.01 ? 0 : l.at; // a loop's end is its start
    const apart = o => { const d = Math.abs(o.at - at); return loop ? Math.min(d, total - d) : d; };
    if (!out.some(o => apart(o) < 3)) out.push({ ...l, at });
  }
  return out;
}

// How one is painted on a road hw m to each side: rectangles [o0, o1, f0,
// f1, colour], o m to the right of the middle and f m past `at`.
export function pattern({ kind, end }, hw) {
  const c = COLOUR[kind], line = kind === 'line';
  if (line && !end) return [[-hw, hw, -0.5, 0.5, WHITE]];
  const deep = line ? 1 : 0.5, out = [[-hw, hw, -deep - 0.2, -deep, WHITE], [-hw, hw, deep, deep + 0.2, WHITE]];
  if (!end) return [...out, [-hw, hw, -deep, deep, c]];
  // Squares of about half a metre, as many as fit across.
  const n = Math.max(2, Math.round(hw * 4)), w = (2 * hw) / n;
  for (let j = 0; j < deep * 4; j++) {
    for (let i = 0; i < n; i++) out.push([-hw + i * w, -hw + (i + 1) * w, -deep + j / 2, -deep + (j + 1) / 2, (i + j) % 2 ? WHITE : c]);
  }
  return out;
}

// Where a line at `at` on the route is passed between a and b, m as ridden:
// each lap of a loop, the end of one before its start too; of another road there and back.
export function passes(route, at, a, b) {
  if (!route?.lat) return at >= a && at <= b ? [at] : [];
  const every = route.loop ? route.total : 2 * route.total, out = new Set();
  for (let k = Math.max(route.loop ? -Infinity : 0, Math.floor(a / every)); k * every <= b; k++) {
    for (const x of route.loop ? [at] : [at, every - at]) if (k * every + x >= a && k * every + x <= b) out.add(k * every + x);
  }
  return [...out];
}
