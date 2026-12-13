// Who calls whom. A call is a connection between every two devices, and a
// phone keeps up only so many: past that, each picks the coach first, then
// the riders nearest to it on the road, else the first in the room. Two
// connect when each picks the other; the coach picks twice as many, to be
// heard by most.

export const PEERS = 8;
const FAR = 1e9; // no place on the road: after all who have one

// The ones `from` picks among ids (in the room's order). at(id): metres on
// the road, or undefined.
export function pick(ids, from, { coach = '', at = () => undefined, max = PEERS } = {}) {
  const here = at(from);
  const far = id => (id === coach ? -1 : here == null || at(id) == null ? FAR : Math.abs(at(id) - here));
  const n = from === coach ? 2 * max : max;
  return new Set(ids.filter(id => id !== from).map((id, i) => [id, far(id), i]).sort((a, b) => a[1] - b[1] || a[2] - b[2]).slice(0, n).map(x => x[0]));
}

// The ones `me` connects to: who pick each other. Both ends work it out alike.
export function peers(ids, me, o = {}) {
  const mine = pick(ids, me, o);
  return new Set([...mine].filter(id => pick(ids, id, o).has(me)));
}
