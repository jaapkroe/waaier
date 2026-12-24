// The colours of the drawn road (world.js): flat and cheerful, and its own.
// The 3D world's (engine/looks.js) are a photo's, dark and muted, and made
// for its light; of those this takes only the rules of a country, its lines
// and signs.
const rgb = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16));
const mix = (a, b, t) => `#${rgb(a).map((v, i) => Math.round(v + (rgb(b)[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
const lighter = c => mix(c, '#ffffff', 0.07);

// The land, two shades of each class by turns; a field of corn is one of CROPS.
const GROUND = {
  grass: ['#b4d692', '#aed28c'], meadow: ['#aed48b', '#a8cf85'], farm: ['#d8cf8e', '#cfc784'], forest: ['#8db878', '#87b273'], heath: ['#b9a3a6', '#ad979f'],
  sand: ['#e6d9b4', '#dfd1a9'], rock: ['#c3beb4', '#bcb7ad'], town: ['#c3d6a4', '#bcd09c'], water: ['#8fc3de', '#89bfdc'], snow: ['#f2f5f7', '#e9eef1'],
  wet: ['#a5c98f', '#9dc288'], orchard: ['#b0d18b', '#a6c982'], paved: ['#cfccc4', '#c7c4bc'], park: ['#a9d98a', '#a3d484'], scrub: ['#a3b47e', '#9aac76'],
  vineyard: ['#cdd29a', '#c4ca90'],
};
export const CROPS = [['#dccf86', '#d3c67c'], ['#dccf86', '#d3c67c'], ['#c2cf82', '#bac878'], ['#cdb68e', '#c4ad85'], ['#a4c878', '#9cc170']];
// The leaves of each kind of tree: in the shade, and in the light.
export const CROWNS = {
  broad: ['#5f9a5c', '#74ad68'], poplar: ['#6fae6b', '#83bd78'], pine: ['#4f8f6b', '#5f9f78'], fir: ['#47856a', '#579577'], birch: ['#86b86a', '#9ccb7e'],
  willow: ['#8bb270', '#a1c585'], fruit: ['#6da85a', '#84bb6e'], bush: ['#7fa05f', '#92b271'],
};

// The regions (looks.js's REGIONS): the walls and roofs of their houses, and
// where they are not as above: the land (ground), the leaves (leaf), cobbles,
// gravel; red: the cycle paths are.
const BRICK = ['#b8674c', '#a95b45', '#c7876a', '#9c5a48', '#d8d2c4'], TILES = ['#5a5c66', '#b5553c', '#6d4a3f', '#4a4d57'], SLATE = ['#4b5058', '#555a63', '#43474f'];
const PANTILES = ['#b8653f', '#a85a38', '#c47a4f', '#9b5236'], IRON = ['#8e959a', '#b4603c', '#7d858b', '#a35538'], PALE = ['#f2eee4', '#ece5d4', '#e3d6b8', '#c9a77c'];
const PASTURE = { heath: '#a8cf86', scrub: '#a8cf86' };
const TROPIC = { grass: '#93c46d', meadow: '#8fc06a', forest: '#669a5d', sand: '#c89c7e', scrub: '#76a05a', heath: '#76a05a' };
const JUNGLE = { broad: '#4b8a48', bush: '#4b8043' };
const GOLD = { grass: '#cbbd82', meadow: '#c6b77c', scrub: '#9a9f70', forest: '#7c9a68', heath: '#ada070' };
const GUM = { broad: '#6d8a60', pine: '#467154', bush: '#748559' };
export const REGIONS = {
  nl: { walls: BRICK, roofs: TILES, red: true, cobble: '#a97a69' },
  coast: { walls: BRICK, roofs: TILES, red: true, cobble: '#a97a69', ground: { heath: '#a9b489', scrub: '#a3ad80', rock: '#d3caa9' } },
  marl: { walls: ['#e6d5a2', '#dccb93', '#efe3bd', '#d9c48a', '#c7876a'], roofs: ['#4f5560', '#5a5c66', '#6b4f44'], red: true, cobble: '#a97a69' },
  flemish: { walls: ['#a3523f', '#9c5442', '#8f4a3a', '#b0674f', '#e4ddcf'], roofs: ['#a4482f', '#5a5c66', '#8d3f2c', '#4a4d57'], red: true },
  meuse: { walls: ['#b9b2a4', '#a8a194', '#c7bfae', '#9d968a', '#e2dbcc'], roofs: SLATE, red: true },
  mosel: { walls: ['#f0ebe0', '#e8dfcc', '#e3d6bf', '#d9c9ad', '#c8b8a0'], roofs: SLATE, red: true },
  vosges: { walls: ['#eee5d3', '#e7d6bb', '#f3ecdc', '#dcc7a6', '#e6d3c3'], roofs: ['#9b4b36', '#8a4232', '#6f5a51', '#5e6066'], ground: PASTURE },
  alps: { walls: ['#efe8da', '#e5dccb', '#d9cbb2', '#f4efe4', '#c9b79a'], roofs: ['#5e6066', '#6c6e75', '#80664f'], ground: PASTURE },
  tyrol: { walls: ['#f1ece2', '#e9e2d4', '#f4f0e8', '#ebe4d6'], roofs: ['#5b5e66', '#6e5546', '#4f5259', '#7b5a43'], ground: PASTURE },
  med: { walls: ['#e8d9b8', '#d9c39a', '#cdb48a', '#efe4cc', '#c9a77c'], roofs: PANTILES, gravel: '#e2d9c6',
    ground: { rock: '#d8d2c4', scrub: '#9da36c', heath: '#9da36c' }, leaf: { broad: '#568149', pine: '#4a7550', poplar: '#3b6340', fruit: '#8a9a6c' } },
  mallorca: { walls: ['#c9b79a', '#b8a78a', '#d9cbb2', '#e8dcc0'], roofs: PANTILES,
    ground: { rock: '#b9b6ae', scrub: '#939e75', heath: '#939e75', grass: '#adb187', meadow: '#a9ad84', forest: '#879f70' },
    leaf: { broad: '#547a4b', pine: '#4a7550', bush: '#748560' } },
  asturias: { walls: ['#e8d9b8', '#efe4cc', '#d9c39a', '#c9b79a'], roofs: PANTILES, ground: { ...PASTURE, grass: '#97c873', meadow: '#93c46f' } },
  cape: { walls: PALE, roofs: ['#5b6266', '#6e7377', '#3f444c', '#a85a38'],
    ground: { scrub: '#8f9873', heath: '#8f9873', rock: '#c1ad90' }, leaf: { pine: '#467154', bush: '#748559' } },
  andes: { walls: ['#a8573f', '#b5694a', '#9c4f3a', '#e8d3a8', '#efe6cf'], roofs: IRON, ground: TROPIC, leaf: JUNGLE },
  rio: { walls: ['#e8d3a8', '#f0d9c9', '#efe6cf', '#d9e2d4', '#c9c6be'], roofs: IRON, ground: TROPIC, leaf: JUNGLE },
  rwanda: { walls: ['#efe6cf', '#e8d3a8', '#d9b98a', '#a96450', '#c9c6be'], roofs: ['#8e959a', '#7d858b', '#8a5a44', '#a0463a'],
    ground: { ...TROPIC, town: '#b4b690', sand: '#c08a69' }, leaf: JUNGLE },
  savanna: { walls: ['#efe6cf', '#e0d2b4', '#c9b08a', '#d9cdb8'], roofs: ['#8e959a', '#7d858b', '#8f9a86', '#a0563f'], gravel: '#d3c5ae',
    ground: { ...GOLD, grass: '#c5b985', meadow: '#c0b480', scrub: '#a3a071', forest: '#8a9a65', sand: '#d0b491', rock: '#c98f63' },
    leaf: { broad: '#7a8a55', bush: '#7f8b58' } },
  desert: { walls: ['#efe4cb', '#e6d6b4', '#f4ecdc', '#dcc7a2'], roofs: ['#cbbd9f', '#bcae92'], gravel: '#dfcca4',
    ground: { grass: '#d2c08f', meadow: '#dac79a', scrub: '#dcc79a', heath: '#dcc79a', forest: '#b5b07a', farm: '#b0b577', sand: '#e6d3a8', rock: '#cdb085', town: '#ddcba4',
      wet: '#bfb988' }, leaf: { broad: '#6d8a52', bush: '#93986a' } },
  subtropic: { walls: ['#e2ddd2', '#d6cfc0', '#ece4d4', '#c9c4ba', '#dcc0a6'], roofs: ['#a3a8a6', '#7fa396', '#b06a55', '#8e959a'],
    ground: { ...TROPIC, farm: '#a3bd66' }, leaf: JUNGLE },
  lava: { walls: ['#f4efe4', '#ece0c8', '#e3c498', '#d9b08c'], roofs: ['#b8653f', '#a85a38', '#bdb09a'], gravel: '#a89c90',
    ground: { grass: '#c3b483', meadow: '#c0b07f', scrub: '#b0a474', heath: '#b0a474', forest: '#a0905f', farm: '#c3b27e', sand: '#b39e84', rock: '#94806f' },
    leaf: { broad: '#6d8a52', pine: '#55794c', bush: '#93986a' } },
  japan: { walls: ['#ece9e2', '#d2cec6', '#e4e0d6', '#c9c4ba'], roofs: ['#3e4652', '#4b5563', '#5a4a42', '#2f3640', '#6d4a3a'], ground: { ...PASTURE, rock: '#8a827b' } },
  dry: { walls: ['#ece5d4', '#dccaa8', '#b9684f', '#f2eee4', '#c9b08a'], roofs: ['#8f969c', '#a3aaae', '#6e7a72', '#7b3f34', '#5b6266'], ground: GOLD, leaf: GUM },
  otago: { walls: PALE, roofs: ['#8f969c', '#6e7a72', '#7b3f34', '#5b6266'], ground: { ...GOLD, scrub: '#b0a171', rock: '#a29d93' }, leaf: GUM },
  california: { walls: PALE, roofs: ['#a8553a', '#9b4b36', '#8f969c', '#5b6266'], ground: GOLD, leaf: GUM },
  america: { walls: ['#9a4f3c', '#a85c45', '#8a4636', '#c8bfae', '#b8ad9c'], roofs: ['#4a4d55', '#3f4249', '#5a5c66', '#6b4f44'] },
  paris: { walls: ['#e6dcc4', '#ddd2b8', '#ece4d2', '#d6c9ab'], roofs: ['#7f8a94', '#8d97a0', '#6d7780'] },
  london: { walls: ['#c3a67c', '#a9614b', '#e2ddd0', '#d6cfbf', '#b08d64'], roofs: SLATE },
  highland: { walls: ['#f2eee4', '#ece8dd', '#b0a798'], roofs: SLATE,
    ground: { grass: '#a6b36f', meadow: '#a9c077', heath: '#a2a36c', scrub: '#a2a36c', wet: '#9da46b', rock: '#a9a49c' } },
};
// A country's line: white, however worn, or its colour.
const line = c => { const v = rgb(c); return Math.max(...v) - Math.min(...v) < 40 ? '#ffffff' : mix(c, '#ffb52e', 0.25); };

// All of them for a region and the rules of a country (looks.js's LANDS):
// paint, by the names around.js gives what lies on the land; ground; crowns;
// near and off: of the hills all round, and of those far behind them.
export function colours(style, rules, hill) {
  const R = REGIONS[style] || REGIONS.nl, cobble = R.cobble || '#958f84', gravel = R.gravel || '#d3bf9c';
  const ground = { ...GROUND, ...Object.fromEntries(Object.entries(R.ground || {}).map(([k, c]) => [k, [c, lighter(c)]])) };
  const crowns = { ...CROWNS, ...Object.fromEntries(Object.entries(R.leaf || {}).map(([k, c]) => [k, [c, mix(c, '#ffffff', 0.13)]])) };
  const paint = {
    path: R.red ? '#c65d49' : '#9fa1a7', road: '#8e9097', cobble, joint: mix(cobble, '#000000', 0.2), 'cobble dark': mix(cobble, '#000000', 0.09),
    'cobble light': lighter(cobble), gravel, track: mix(gravel, '#ffffff', 0.22), 'gravel dark': mix(gravel, '#000000', 0.2),
    white: '#ffffff', 'line edge': line(rules.edge || '#ffffff'), 'line mid': line(rules.mid.c),
    verge: mix(ground.grass[1], '#6d6440', 0.38), pavement: '#bdb9ae', kerb: '#a19d93', deck: '#cfccc4', beam: '#a9a7a0', pier: '#9a978f', 'deck rail': '#eef1f2',
    rail: mix(rules.rail === 'wall' ? '#9d9f9d' : rules.rail, '#ffffff', 0.15), logs: '#8a7355', wall: '#b3ac9e', 'wall top': '#d6d1c5',
    fence: '#937c5f', post: rules.posts?.[0], band: rules.posts?.[1],
    stream: '#9fd0e6', ballast: '#b3aca1', steel: '#6b6661', r: '#a9abb0', t: mix(gravel, '#ffffff', 0.12), p: R.red ? '#d08a78' : '#b4b6ba',
  };
  const near = mix(ground.grass[0], '#84adb0', hill ? 0.42 : 0.5);
  return { ground, crowns, paint, walls: R.walls, roofs: R.roofs, near, down: mix(near, ground.meadow[0], 0.7), off: mix(ground.grass[0], '#a8c3da', 0.82) };
}
