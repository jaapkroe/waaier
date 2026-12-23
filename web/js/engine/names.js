// The names along a route, said on the ride where one passes them: each
// village at its sign, as web/roads/<id>.json has them, and each hairpin of
// a climb whose bends have a number on a board (docs/world3d.md, "Signs").
import { bendsAt } from './landmarks.js';
import { place } from './route.js';
import { numbered } from './world/line.js';

const SHOWN = 60; // m past its sign a name is said

// [{at, name} or {at, bend}], at in m along the route, in the order they come.
export function names(route) {
  if (!route?.lat) return [];
  const board = bendsAt(route.lat[0], route.lon[0]);
  return [...(route.around?.signs || []).map(([at, name]) => ({ at, name })), ...(board ? numbered(route, board.up) : []).map(b => ({ at: b.d, bend: b.n }))]
    .sort((a, b) => a.at - b.at);
}

// The one passed at d, m as ridden, or undefined: not on the way back down a
// road that is no loop, where the signs are of the other side.
export function nameAt(list, route, d) {
  const { x, back } = place(route, d);
  return back ? undefined : list.findLast(n => x >= n.at && x < n.at + SHOWN);
}
