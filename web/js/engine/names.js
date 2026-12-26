// The names along a route, said on the ride where one passes them: each
// village at its sign, as web/roads/<id>.json has them, and each hairpin of
// a climb whose bends have a number on a board (docs/world3d.md, "Signs").
// And where one is all the while, for the title over the profile: the climb,
// the sprint or the cobbles one is on, and the street.
import { place, startOf } from './route.js';
import { boardsOf, numbered } from './world/line.js';

const SHOWN = 60; // m past its sign a name is said

// [{at, name} or {at, bend}], at in m along the route, in the order they come.
export function names(route) {
  if (!route?.lat) return [];
  const board = boardsOf(route);
  return [...(route.around?.signs || []).map(([at, name]) => ({ at, name })), ...(board ? numbered(route, board.up) : []).map(b => ({ at: b.d, bend: b.n }))]
    .sort((a, b) => a.at - b.at);
}

// The one passed at d, m as ridden, or undefined: not on the way back down a
// road that is no loop, where the signs are of the other side.
export function nameAt(list, route, d) {
  const { x, back } = place(route, d);
  return back ? undefined : list.findLast(n => x >= n.at && x < n.at + SHOWN);
}

// The street at d, m as ridden, as routes/streets.mjs found it on the map: '' where it has no name, or none is known.
export function streetAt(route, d) {
  if (route.grows) return ''; // who explores is not on the road these are of
  const { x } = place(route, d);
  return route.around?.streets?.findLast(([from]) => x >= from)?.[1] || '';
}

// Of the stretches of a route (lines.js, marks) the one under way at d, or undefined: not on the way back down it, nor before the start. That of
// a loop may run on past the start of the next lap.
export function markAt(list, route, d) {
  const { x, back } = place(route, d), on = at => list.find(o => at >= o.from && at < o.to);
  return back || d < startOf(route) ? undefined : on(x) || (route.loop ? on(x + route.total) : undefined);
}
