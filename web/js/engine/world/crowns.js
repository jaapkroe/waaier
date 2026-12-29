// The colour of a wood seen from afar, or from above: that of its crowns, of the kinds of tree the place has at that height.
import { hex } from './maths.js';
import { kinOf } from './kin.js';
import { LOW, beltAt } from './kinds.js';

const SHADED = 0.74; // of a leaf's colour, as crowns shade each other
const BARE = hex('#7d6c5e'); // twigs without leaves

// S: the region's look, now: the colours of the season. → z (m) → [r, g, b], or null where no trees grow so high.
export function crowns(S, now) {
  const known = new Map(), T = S.trees;
  return z => {
    const belt = beltAt(T, z), mix = belt ? belt[1] : T.forest || T.rest;
    if (!known.has(mix)) known.set(mix, mix && of(Object.entries(kinOf(mix, S.leaf)), now));
    return known.get(mix);
  };
}

function of(mix, now) {
  const tall = mix.filter(([kind]) => !LOW.includes(kind)), out = [0, 0, 0];
  let all = 0;
  for (const [kind, share] of tall.length ? tall : mix) {
    const leaves = now.bare.has(kind) ? [BARE] : now.leaf[kind];
    for (const c of leaves) for (let i = 0; i < 3; i++) out[i] += (c[i] * share) / leaves.length;
    all += share;
  }
  return all ? out.map(v => (v / all) * SHADED) : null;
}
