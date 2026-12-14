// Who calls whom. A call is a connection between every two devices, and a
// phone keeps up only so many: past that, each picks the coach first, then
// the riders nearest to it on the road, else the first in the room. Two
// connect when each picks the other; the coach picks twice as many, to be
// heard by most.

export const PEERS = 8;
export const SLACK = 2; // a connection that is up stays while each is among the other's first PEERS + this
const FAR = 1e9; // no place on the road: after all who have one

// The ones `from` picks among ids (in the room's order). at(id): metres on
// the road, or undefined. more: that many past max.
export function pick(ids, from, { coach = '', at = () => undefined, max = PEERS, more = 0 } = {}) {
  const here = at(from);
  const far = id => (id === coach ? -1 : here == null || at(id) == null ? FAR : Math.abs(at(id) - here));
  const n = (from === coach ? 2 * max : max) + more;
  return new Set(ids.filter(id => id !== from).map((id, i) => [id, far(id), i]).sort((a, b) => a[1] - b[1] || a[2] - b[2]).slice(0, n).map(x => x[0]));
}

// The ones `me` connects to: who pick each other. One that is up already
// (up(id)) stays while each is among the other's first SLACK more, so that
// riding past each other, or a phone a pack behind, does not close it.
// Both ends work it out alike: from the same places (the last pack, which
// every phone had), and a connection is up at both ends.
export function peers(ids, me, { up = () => false, ...o } = {}) {
  const mine = pick(ids, me, o);
  const near = pick(ids, me, { ...o, more: SLACK });
  return new Set(ids.filter(id => (mine.has(id) && pick(ids, id, o).has(me)) || (up(id) && near.has(id) && pick(ids, id, { ...o, more: SLACK }).has(me))));
}
