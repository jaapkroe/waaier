// The kinds of tree of the 3D world (scenery.js): of each what the build has
// to know of it, and its colours; its shape is in view/trees3d.js. No DOM.
// tall: m, a grown one; low: how far up its height its crown begins, wide: how
// far out that reaches, in its heights, so that none hangs in the road
// (world/trees.js; test/drawn.test.mjs holds the shape to it); like: the kind
// it is on the drawn road; leaf: its colours in summer, and in the seasons that
// change them; winter's are those of its twigs where it is bare.
const [FIR, HOLM] = [['#445331', '#4b5a36', '#3f4d2d'], ['#4a5835', '#53613b', '#435030']];
export const KIND = {
  // Any broad tree: an even round crown.
  broad: { tall: 12.5, low: 0.25, wide: 0.4, bare: true, leaf: { summer: ['#647a3e', '#6c8044', '#597038', '#536834', '#68793c'],
    spring: ['#7c8e3f', '#879646', '#72863b', '#8c984a'], autumn: ['#ab7c3c', '#9a803e', '#b48a44', '#83803e', '#99633a', '#7b7c3c'], winter: ['#706253', '#79695b', '#695c4d'] } },
  // A tall egg, full down to its low boughs.
  lime: { tall: 14.5, low: 0.16, wide: 0.31, like: 'broad', bare: true, leaf: { summer: ['#7b9349', '#69803b'], spring: ['#9db154', '#889d43'],
    autumn: ['#c2a043', '#cbad50', '#9a9044'], winter: ['#6b5c50', '#756658'] } },
  // A wide dome of large leaves, the first to turn, and the reddest.
  maple: { tall: 11.5, low: 0.2, wide: 0.45, like: 'broad', bare: true, leaf: { summer: ['#5b7539', '#647e3e'], spring: ['#8f9a46', '#a09a4c'],
    autumn: ['#b8652f', '#c4843a', '#a84f2e', '#c99a3e', '#b0743a'], winter: ['#706355', '#7a6c5d'] } },
  // Open and airy, with sky between its leaves.
  ash: { tall: 16, low: 0.3, wide: 0.34, like: 'broad', bare: true, leaf: { summer: ['#6b8146', '#748a4d', '#61773f'], spring: ['#8b9650', '#7f8c49'],
    autumn: ['#a59a4a', '#c0ad55'], winter: ['#7d7366', '#878070'] } },
  // A fig or a rain tree: a low flat dome on boughs that reach far out.
  fig: { tall: 11, low: 0.38, wide: 0.72, like: 'broad', leaf: { summer: ['#4f6735', '#59723b', '#465d2f'] } },
  // A wide crown on heavy boughs.
  oak: { tall: 13.5, low: 0.31, wide: 0.52, like: 'broad', bare: true, leaf: { summer: ['#5f7339', '#677a3e', '#566a35', '#6d7a41'],
    spring: ['#8a9145', '#7d8a3e', '#94974e'], autumn: ['#9a7535', '#8a6a33', '#a7803a', '#807236'], winter: ['#6c5d4d', '#746453', '#655848'] } },
  // A tall grey trunk under leaves in layers.
  beech: { tall: 18, low: 0.33, wide: 0.37, like: 'broad', bare: true, leaf: { summer: ['#61783a', '#6a8140', '#587034', '#718745'],
    spring: ['#8aa046', '#94a84e', '#7e963f'], autumn: ['#a76c37', '#b27c3e', '#936038', '#b3893f'], winter: ['#766a60', '#7f7369', '#6d6258'] } },
  birch: { tall: 12, low: 0.34, wide: 0.26, bare: true, leaf: { summer: ['#7f9149', '#88994f', '#788a45'], spring: ['#92a250', '#9aa756'],
    autumn: ['#c29d40', '#caa849', '#b59036'], winter: ['#847768', '#8d8071'] } },
  // The Lombardy poplar.
  poplar: { tall: 21, low: 0.05, wide: 0.12, bare: true, leaf: { summer: ['#667d3e', '#6e8544'], spring: ['#819848', '#889d50'], autumn: ['#bf9e41', '#b59440'],
    winter: ['#726558', '#7a6d5f'] } },
  // A pollard: cut back to a knot each few years.
  willow: { tall: 6.5, low: 0.3, wide: 0.55, bare: true, leaf: { summer: ['#7b8a55', '#84935d', '#72814e'], spring: ['#8e9d58', '#97a45e'], autumn: ['#a6a05b', '#989651'],
    winter: ['#847552', '#8c7d58'] } },
  fruit: { tall: 5, low: 0.25, wide: 0.55, bare: true, leaf: { summer: ['#667f3e', '#708846', '#5f7638'], spring: ['#ebe3e5', '#eddde2', '#e6e8de'],
    autumn: ['#b58940', '#a37835', '#978e40'], winter: ['#6e5f50', '#77685b'] } },
  // Leaves down to the ground.
  bush: { tall: 2, low: 0, wide: 0.76, bare: true, leaf: { summer: ['#54642f', '#5e6e36', '#657238', '#4c5a2a'], spring: ['#687a37', '#71833c', '#607132'],
    autumn: ['#8b6d34', '#7a6935', '#935d32', '#726d37'], winter: ['#70604c', '#796752', '#645945'] } },
  // Many stems from one foot, that rise and hang over: hazel, elder.
  hazel: { tall: 2.9, low: 0.08, wide: 0.63, like: 'bush', bare: true, leaf: { summer: ['#66793b', '#5c6f35'], spring: ['#869846', '#7b8d3f'],
    autumn: ['#b0963f', '#a08a3c', '#8d8440'], winter: ['#74634f', '#7e6d59'] } },
  // Hawthorn: close and dark, white in spring, red in autumn.
  thorn: { tall: 2.5, low: 0.04, wide: 0.6, like: 'bush', bare: true, leaf: { summer: ['#4c5e2f', '#556735', '#44552a'], spring: ['#dfe0d2', '#8a9a55', '#e6e4da'],
    autumn: ['#9a5c34', '#7a4a30', '#6f6334'], winter: ['#665a50', '#706358'] } },
  // Scots, black and Aleppo pine: a bare trunk, tufts at the ends of its boughs.
  pine: { tall: 15, low: 0.45, wide: 0.33, leaf: { summer: ['#4f6139', '#58693f', '#495a35'] } },
  // The stone pine of the south: an umbrella on a bare trunk.
  stone: { tall: 13, low: 0.6, wide: 0.5, like: 'pine', leaf: { summer: ['#4a5c33', '#536639', '#425430'] } },
  // A spruce or fir that stands alone, its boughs to the ground, and one of a
  // wood, bare as far up as the others shade it.
  fir: { tall: 17, low: 0, wide: 0.24, leaf: { summer: FIR } },
  spruce: { tall: 23, low: 0.31, wide: 0.14, like: 'fir', leaf: { summer: FIR } },
  larch: { tall: 18, low: 0.22, wide: 0.19, like: 'fir', bare: true, leaf: { summer: ['#7b8c47', '#84944e', '#728341'], spring: ['#93a452', '#9bab5a'],
    autumn: ['#c59b3b', '#cfa945', '#b98b35'], winter: ['#7c6b57', '#867460'] } },
  // The cedar of Japan, in ranks: a straight bare trunk, a dark top.
  cedar: { tall: 24, low: 0.5, wide: 0.14, like: 'fir', leaf: { summer: ['#3f4c2d', '#465432', '#3a472a'] } },
  cypress: { tall: 13, low: 0.02, wide: 0.08, like: 'poplar', leaf: { summer: ['#33432a', '#3a4b2e', '#2f3d26'] } },
  olive: { tall: 5, low: 0.24, wide: 0.56, like: 'fruit', leaf: { summer: ['#7c855d', '#858e65', '#737c55'] } },
  // The oak that keeps its leaves, small and dark on stony ground.
  holm: { tall: 7, low: 0.2, wide: 0.57, like: 'broad', leaf: { summer: HOLM } },
  // Eucalyptus: pale trunks that fork low, leaves in loose tufts at their ends.
  gum: { tall: 17, low: 0.49, wide: 0.41, like: 'broad', leaf: { summer: ['#6c7350', '#757b57', '#626a49'] } },
  palm: { tall: 11, low: 0.66, wide: 0.37, like: 'broad', leaf: { summer: ['#5f7638', '#688040', '#566c33'] } },
  // Dwarf pine and juniper, as high as a man, where no tree stands any more.
  dwarf: { tall: 2.1, low: 0, wide: 0.85, like: 'bush', leaf: { summer: ['#46552e', '#4d5c33', '#3f4d29'] } },
  // What is grown in fields by the road: one vine; and so much wheat, young (blades) and ripe, maize, rape and beet as stands on a square of CROP m.
  vine: { tall: 1.6, low: 0.1, wide: 0.52, like: 'bush', leaf: { summer: ['#5f7230', '#687b36', '#56692b'], spring: ['#7f9343', '#889c4b'],
    autumn: ['#b08a36', '#a0702f', '#8f7a35'], winter: ['#6a5c4d', '#74644f'] }, bare: true },
  wheat: { tall: 0.9, low: 0, wide: 1.78, like: 'bush', leaf: { summer: ['#a98c5c', '#b29562', '#9f8355'] } },
  blades: { tall: 0.45, low: 0, wide: 3.56, like: 'bush', leaf: { summer: ['#77893f', '#7f9146', '#6f823a'] } },
  maize: { tall: 2.3, low: 0, wide: 0.73, like: 'bush', leaf: { summer: ['#5a7034', '#62783a', '#52672f'], autumn: ['#a08a58', '#94804f'] } },
  rape: { tall: 1.25, low: 0, wide: 1.28, like: 'bush', leaf: { summer: ['#c9b93c', '#d4c448', '#bdb038'] } },
  beet: { tall: 0.42, low: 0, wide: 3.55, like: 'bush', leaf: { summer: ['#5f7a3a', '#688342', '#587236'], autumn: ['#6f7c40', '#667539'] } },
};
export const CROP = 2.4;
export const TREES = Object.keys(KIND);
export const BARE = TREES.filter(k => KIND[k].bare);
// What stands low: no trunk one could ride into.
export const CROPS = ['vine', 'wheat', 'maize', 'rape', 'beet', 'blades'], LOW = ['bush', 'hazel', 'thorn', 'dwarf', ...CROPS];
// The kind of tree of the drawn road that is like it.
export const likeOf = kind => KIND[kind]?.like || kind;

// What of a region's trees (looks.js) grows at height z, m, instead of what its
// land has: [its height, kinds and their shares or null, how many of the
// usual]; undefined: below its belts.
export const beltAt = (trees, z) => trees.high?.findLast(b => z >= b[0]);
// One of a mix of kinds, {kind: share}, by r, 0..1.
export function pickOf(mix, r) {
  const kinds = Object.keys(mix).filter(k => mix[k] > 0);
  for (const kind of kinds) if ((r -= mix[kind]) < 0) return kind;
  return kinds.at(-1);
}
