// Of the kinds of tree (kinds.js) those a region's mix (looks.js) stands for, and the colours of their leaves in a season. No DOM.
import { hex } from './maths.js';
import { KIND, TREES } from './kinds.js';

// What a region means by a kind in its mix, kinds and their shares; and what one does that has leaves of its own for it,
// which stay all year: the warm ones (SOUTH). HEAD: of each such kind the one it is kin of.
const KIN = { broad: { broad: 0.25, lime: 0.25, maple: 0.27, ash: 0.23 }, bush: { bush: 0.42, hazel: 0.33, thorn: 0.25 } };
const SOUTH = { broad: { broad: 0.65, fig: 0.35 }, pine: { pine: 0.5, stone: 0.5 } };
const HEAD = Object.fromEntries([KIN, SOUTH].flatMap(t => Object.entries(t).flatMap(([k, kin]) => Object.keys(kin).filter(x => x !== k).map(x => [x, k]))));
// A region's own colours of a kind's leaves, or of the kind it is kin of; own: its leaf (looks.js).
export const ownLeaf = (own, kind) => own?.[kind] || own?.[HEAD[kind]];
// A region's mix of kinds with each parted into its kin: {kind: share}.
export function kinOf(mix, own) {
  const out = {};
  for (const kind in mix) {
    const kin = (own?.[kind] ? SOUTH : KIN)[kind] || { [kind]: 1 };
    for (const k in kin) out[k] = (out[k] || 0) + mix[kind] * kin[k];
  }
  return out;
}

// The colours of each kind's leaves in a season: turned where the place has
// seasons (turns); own: the region's own colours of some kinds (looks.js), which
// keep them all year.
export function leavesOf(season, turns, own = {}) {
  return Object.fromEntries(TREES.map(k => [k, (ownLeaf(own, k) || (turns && KIND[k].leaf[season]) || KIND[k].leaf.summer).map(hex)]));
}
