// The region of any place on earth (docs/world3d.md, "Region and country"): of what no
// route of ours names one for. How one builds there comes from the country, what grows
// there from the place. Here and not in looks.js, which the home page loads. No DOM.
import { of } from './countries.js';
import { DRY_LEAF, HERDS, LOW, MOUNTAIN, OLD_STREETS, OWN, PASTURE, REGIONS, TROPICAL, TROPIC_LEAF, region as named, treeline } from './looks.js';

// Regions of what no route of ours goes through: the land as it is known, no photo; the houses, where the country is not known, of
// a region we have. A house of its country's own stands on the same land (region).
const SNOW_HERDS = { open: { deer: 0.15 }, heath: { deer: 0.12 }, scrub: { deer: 0.1 }, forest: { deer: 0.1 }, wet: { deer: 0.06 }, water: { duck: 0.3, swan: 0.08 },
  sand: { gull: 0.3 } };
const RANGE = { ...HERDS, open: { cow: 0.24, horse: 0.1, deer: 0.06 }, scrub: { cow: 0.08, deer: 0.1 }, heath: { cow: 0.08, deer: 0.1 }, wet: { cow: 0.1 } };
// Lowland woods and pasture, as over most of Europe: oak, beech and ash, a pine or birch here and there.
const PASTURES = { ...LOW, forest: { oak: 0.33, broad: 0.27, beech: 0.2, birch: 0.12, pine: 0.08 }, open: { oak: 0.45, broad: 0.55 } };
export const WILD = {
  // England and Wales: brick, stone and render by turns, two floors under tiles or slate, chimneys, sash windows; green fields behind
  // hedges, with oaks and ashes in them.
  england: { ...REGIONS.nl, garden: [['hedge', 1.1], ['wall', 0.8], ['hedge', 0.8], null], row: [5, 6.5], wide: 1.7,
    walls: ['#8a5644', '#94644c', '#b3a287', '#dcd6c6', '#7d5244'], front: ['brick', 'brick', 'stone', 'plaster', 'brick'], footOf: null,
    roofs: ['#4f5155', '#6d4a3f', '#7d4d3d', '#46484c'], roofing: ['slate', 'roof_tiles', 'roof_tiles', 'slate'], shapes: ['gabled', 'gabled', 'hipped'],
    panes: ['sash', 'pair', 'bars'], round: ['white sill', 'bricks', 'plain'], oriels: 0.45, chimneys: 0.95, dormers: 0.12, dormer: null, solar: 0.12,
    path: '#8b8781', paving: 'setts', cobble: '#87817a', brickFarms: true, wall: '#a39a86', church: { wall: '#b5ab97', roof: '#5b6167', spire: 0.4, copper: 0 },
    ground: { grass: ['#6f8743', '#7f9450', 0.6], meadow: ['#6f8743', '#7f9450', 0.6] }, trees: PASTURES, rows: [0.2, { oak: 0.5, broad: 0.5 }, 14],
    pollards: false, bare: 'rock', ditches: 0.1, verge: '#6c7742', waders: { heron: 0.03 },
    herds: { ...HERDS, open: { sheep: 0.34, cow: 0.28, horse: 0.07 }, heath: { sheep: 0.25, horse: 0.06 } } },
  // North America outside its old cities: houses of boards with a porch, one or two floors under dark shingles, open lawns.
  homestead: { ...REGIONS.america, garden: [null, null, null, ['pickets', 0.9], ['hedge', 0.8]], row: null, trim: ['#e8e4d8', '#dcd8cd'], gutter: ['#e2ded2', '#8a9196'],
    parapet: 0.45,
    cornice: false, plinth: ['#8f8b82', '#7d7a74'], foot: 0.4, footOf: null, walls: ['#e8e4d8', '#c9c4b4', '#a9b0a8', '#d9cba8', '#8f9ca3', '#94594a'], front: 'wood',
    roofs: ['#4f4f52', '#5a5653', '#414245', '#6b5f55'], roofing: null, floors: [1, 2, 2, 1], shapes: ['gabled', 'gabled', 'hipped'], pitch: 32, eaves: 0.4, barge: 0.3,
    window: [1.05, 1.4], round: ['white', 'white', 'plain'], porch: 0.65, porchOf: 'roof', balconies: 0, oriels: 0.1, dormers: 0.25, shutters: ['#3f4a52', '#4f5f50',
      '#5a3a34'],
    shuts: 0.35, shops: 0.08, solar: 0.05, church: { wall: '#ebe7dc', roof: '#4f5155', spire: 0.8, copper: 0 }, wall: '#a39d90', fence: '#8a7a64' },
  // The northern woods of Europe, Asia and America: spruce and pine with birch, moss and bog under and between them, low birch at the tree line.
  taiga: { ...OWN['coast LT'], ditches: 0.25, dry: false, bare: 'rock', stone: '#85827c', soil: '#6f5f4a', gravel: '#a39a89', verge: '#74743f', cut: { wall: 0, rock: 0.5 },
    leaf: {}, ground: { grass: ['#737d45', '#878550', 0.8], meadow: ['#737d45', '#878550', 0.8], forest: ['#4d5a32', '#64643e', 1], heath: ['#64673f', '#77704a', 1],
      scrub: ['#5e6a3b', '#747547', 1], wet: ['#6b6a3c', '#83774a', 1], rock: ['#7a7873', '#94918a', 1] },
    trees: { forest: { spruce: 0.42, pine: 0.3, birch: 0.24, larch: 0.04 }, open: { birch: 0.6, spruce: 0.2, pine: 0.2 }, scrub: { bush: 0.5, birch: 0.35, pine: 0.15 },
      heath: { bush: 0.5, pine: 0.3, birch: 0.2 }, wet: { birch: 0.4, pine: 0.3, bush: 0.3 }, orchard: { fruit: 1 }, rest: { birch: 0.5, pine: 0.25, spruce: 0.25 },
      map: { birch: 0.6, spruce: 0.2, broad: 0.2 }, high: [[650, { spruce: 0.5, birch: 0.5 }, 0.7], [800, { birch: 0.5, dwarf: 0.5 }, 0.4], [950, { dwarf: 1 }, 0.1], [1100,
        null]] },
    raptor: 'eagle', waders: { heron: 0.02 }, herds: { ...SNOW_HERDS, open: { cow: 0.12, horse: 0.04, deer: 0.06 }, farm: { cow: 0.06 } } },
  // Past the last trees: moss, lichen, dwarf birch and willow on grey stone, pools and bog.
  tundra: { ...OWN['highland NO'], ditches: 0, dry: true, bare: 'rock', stone: '#7d7a75', soil: '#6b5d4b', gravel: '#9a948a', verge: '#77734a', cut: { wall: 0, rock: 0.5 },
    ground: { grass: ['#74754a', '#8b815a', 1], meadow: ['#74754a', '#8b815a', 1], heath: ['#6d6a45', '#857552', 1], scrub: ['#666a42', '#80764d', 1], forest: ['#5f6740',
      '#77704a', 1],
      wet: ['#6d6d43', '#857a50', 1], rock: ['#787570', '#94908a', 1], sand: ['#8f887b', '#a39b8c', 1] },
    trees: { forest: { birch: 0.5, bush: 0.5 }, open: { dwarf: 1 }, scrub: { dwarf: 0.8, bush: 0.2 }, heath: { dwarf: 1 }, wet: { dwarf: 0.7, bush: 0.3 }, orchard: { bush: 1 },
      rest: { bush: 0.6, birch: 0.4 }, map: { birch: 0.7, bush: 0.3 }, high: [[350, { dwarf: 1 }, 0.15], [650, null]] },
    raptor: 'eagle', waders: { goose: 0.06 }, herds: { ...SNOW_HERDS, open: { deer: 0.18, sheep: 0.05 } } },
  // Steppe, prairie and pampas: grass, straw-green by summer, and great fields; trees only by water, by farms and in belts along the road, and
  // hardly a bush high up, as in Mongolia.
  steppe: { ...OWN['tyrol CZ'], ditches: 0.15, dry: true, bare: 'sand', stone: '#a39a86', soil: '#75624a', gravel: '#b8a88a', verge: '#868052', cut: { wall: 0, rock: 0.1 },
    ground: { grass: ['#85854f', '#a0955f', 1], meadow: ['#85854f', '#a0955f', 1], scrub: ['#7d7c4c', '#968a5a', 1], heath: ['#85814f', '#9c905e', 1], forest: ['#59663a',
      '#747246', 1],
      rock: ['#99907f', '#aea592', 1], sand: ['#b8a57f', '#c8b792', 1] },
    trees: { forest: { broad: 0.55, poplar: 0.05, birch: 0.2, oak: 0.2 }, open: { broad: 0.5, willow: 0.2, bush: 0.3 }, scrub: { bush: 0.95, broad: 0.05 }, heath: { bush: 1 },
      wet: { willow: 0.6, bush: 0.4 }, orchard: { fruit: 1 }, rest: { broad: 0.75, poplar: 0.05, bush: 0.2 }, map: { broad: 0.85, poplar: 0.15 },
      high: [[900, { bush: 0.6, larch: 0.4 }, 0.2]] },
    rows: [0.15, { poplar: 0.2, broad: 0.8 }, 8], raptor: 'eagle', waders: { stork: 0.01 }, herds: { ...RANGE, open: { cow: 0.24, horse: 0.14, sheep: 0.12 } } },
  // The high dry grass of Tibet, the Pamir and the Tien Shan: short turf over brown earth and scree, poplars and willows by the villages.
  plateau: { ...REGIONS.desert, bare: 'rock', stone: '#93897a', soil: '#8a7358', gravel: '#a89b85', verge: '#8a7f57', cut: { wall: 0.05, rock: 0.45 }, leaf: {},
    ground: { grass: ['#837f50', '#9a8d61', 1], meadow: ['#7a7f49', '#928b58', 1], scrub: ['#7f7852', '#938565', 1], heath: ['#857d54', '#998b64', 1], forest: ['#5d653f',
      '#78724e', 1],
      farm: ['#93855a', '#a8976a', 1], rock: ['#877c6e', '#a09483', 1], sand: ['#a59577', '#b8a88a', 1], town: ['#9a8b70', '#ab9c80', 1] },
    trees: { forest: { poplar: 0.4, willow: 0.2, spruce: 0.2, bush: 0.2 }, open: { bush: 1 }, scrub: { dwarf: 0.6, bush: 0.4 }, heath: { dwarf: 1 }, orchard: { fruit: 1 },
      wet: { bush: 0.7, willow: 0.3 }, rest: { poplar: 0.5, willow: 0.3, bush: 0.2 }, map: { poplar: 0.7, willow: 0.3 } },
    raptor: 'vulture', herds: { open: { sheep: 0.3, goat: 0.14, horse: 0.1, longhorn: 0.1 }, farm: { sheep: 0.1, donkey: 0.05 }, scrub: { sheep: 0.12, goat: 0.12 },
      rock: { goat: 0.08 },
      water: { duck: 0.2 } } },
  // The mountains of the west of North America: pine on dry grass below, spruce and fir above, aspens pale among them, trees up to some
  // 3400 m in Colorado.
  rockies: { ...REGIONS.tyrol, ditches: 0, dry: true, bare: 'rock', stone: '#948a7d', soil: '#8a7154', gravel: '#ab9c85', verge: '#837c50', cut: { wall: 0.02, rock: 0.6 },
    ground: { ...PASTURE, grass: ['#7f8150', '#958c5c', 1], meadow: ['#7a8349', '#8f8c55', 0.9], forest: ['#55603a', '#706d47', 1], scrub: ['#737550', '#8a835f', 1],
      heath: ['#777650', '#8d855e', 1], rock: ['#857d73', '#a0978a', 1] },
    trees: { forest: { pine: 0.45, spruce: 0.33, fir: 0.1, birch: 0.12 }, open: { pine: 0.7, birch: 0.3 }, scrub: { bush: 0.8, pine: 0.2 }, heath: { bush: 1 },
      wet: { willow: 0.5, bush: 0.5 },
      orchard: { fruit: 1 }, rest: { pine: 0.6, birch: 0.2, broad: 0.2 }, map: { pine: 0.5, broad: 0.5 },
      high: [[2600, { spruce: 0.6, pine: 0.2, birch: 0.2 }], [3200, { spruce: 0.7, dwarf: 0.3 }, 0.6], [3400, { dwarf: 1 }, 0.25], [3600, null]] },
    raptor: 'eagle', herds: { ...RANGE, open: { deer: 0.18, cow: 0.14, horse: 0.08 }, forest: { deer: 0.12 } } },
  // The dry basins of the Americas, the Karoo and the Horn of Africa: grey-green brush, each bush by itself on pale brown earth, a thorn
  // tree by a dry stream.
  sagebrush: { ...REGIONS.california, ditches: 0, dry: true, bare: 'rock', stone: '#a8866a', soil: '#a07c5a', gravel: '#bda585', verge: '#978761', cut: { wall: 0,
    rock: 0.7 }, leaf: DRY_LEAF,
    ground: { grass: ['#918760', '#ab9a72', 1], meadow: ['#8a8557', '#a2966a', 1], scrub: ['#8b8262', '#a89474', 1], heath: ['#8b8262', '#a89474', 1], forest: ['#6d6c4a',
      '#8a805d', 1],
      farm: ['#8a8a55', '#a89a6a', 1], sand: ['#b59c78', '#c7b08c', 1], rock: ['#a08168', '#b99b80', 1], town: ['#a89474', '#b8a484', 1] },
    trees: { forest: { holm: 0.4, bush: 0.4, pine: 0.2 }, open: { bush: 0.95, holm: 0.05 }, scrub: { bush: 0.95, holm: 0.05 }, heath: { bush: 1 }, orchard: { fruit: 1 },
      rest: { bush: 0.5, holm: 0.3, broad: 0.2 }, map: { broad: 0.6, holm: 0.4 } },
    raptor: 'vulture', herds: { open: { cow: 0.1, goat: 0.1, horse: 0.04 }, scrub: { goat: 0.08, deer: 0.06 }, farm: { cow: 0.08 }, rock: { goat: 0.04 },
      water: { duck: 0.15 } } },
  // Where the rain comes in one season, from India and Indochina to the Cerrado and West Africa: straw-green grass, small fields with great
  // trees left standing in them, palms by the villages.
  monsoon: { ...OWN['andes MX'], ditches: 0.1, dry: true, bare: 'farm', stone: '#9c8f7d', soil: '#a06f4a', gravel: '#bf9f7a', verge: '#86804f', cut: { wall: 0.05, rock: 0.2 },
    leaf: TROPIC_LEAF,
    ground: { grass: ['#7f8048', '#998e58', 1], meadow: ['#7a8245', '#928c53', 1], scrub: ['#6d7341', '#89814f', 1], heath: ['#75743f', '#8f8450', 1], forest: ['#4c5c30',
      '#686a3e', 1],
      farm: ['#7f8745', '#a6965c', 1], orchard: ['#66743a', '#7f8048', 1], sand: ['#b59a72', '#c7ae88', 1], rock: ['#8a7a68', '#a39280', 1], town: ['#a0906e', '#b3a27e', 1] },
    trees: { forest: { broad: 0.75, bush: 0.2, palm: 0.05 }, open: { broad: 0.7, palm: 0.15, bush: 0.15 }, scrub: { bush: 0.8, broad: 0.2 }, heath: { bush: 0.9, broad: 0.1 },
      orchard: { fruit: 0.7, palm: 0.3 }, rest: { broad: 0.8, palm: 0.2 }, map: { broad: 0.75, palm: 0.25 }, shore: { palm: 0.8, broad: 0.2 } },
    rows: [0.3, { broad: 0.8, palm: 0.2 }, 11], raptor: 'vulture', waders: { stork: 0.02, heron: 0.04 },
    herds: { open: { longhorn: 0.24, goat: 0.18 }, farm: { longhorn: 0.1, goat: 0.08 }, scrub: { goat: 0.14 }, forest: { monkey: 0.06 }, town: { goat: 0.05 },
      water: { duck: 0.35 } } },
  // The pine woods of warm mountains, from Mexico to Honduras, the Himalaya's foot and Luzon: open pine and oak over yellow grass and red earth.
  pinewood: { ...OWN['andes GT'], ditches: 0, dry: true, bare: 'rock', stone: '#9a8b78', soil: '#a06a48', gravel: '#ba9874', verge: '#807c4a', cut: { wall: 0.05,
    rock: 0.35 }, leaf: TROPIC_LEAF,
    ground: { grass: ['#7c7d48', '#938a55', 1], meadow: ['#788046', '#8e8a52', 1], scrub: ['#6e7142', '#878050', 1], heath: ['#757444', '#8d8352', 1], forest: ['#56603a',
      '#77704a', 1],
      farm: ['#8a8a4e', '#a5955f', 1], rock: ['#8d7d6b', '#a59482', 1], sand: ['#a98a66', '#bca07c', 1], town: ['#98896c', '#aa9b7e', 1] },
    trees: { forest: { pine: 0.6, oak: 0.25, broad: 0.15 }, open: { broad: 0.5, pine: 0.5 }, scrub: { bush: 0.8, pine: 0.2 }, heath: { bush: 0.9, pine: 0.1 },
      orchard: { fruit: 1 },
      rest: { broad: 0.6, pine: 0.4 }, map: { broad: 0.7, pine: 0.3 } },
    raptor: 'vulture', herds: { ...TROPICAL, forest: { deer: 0.03 }, park: {} } },
  // The green south-east of Australia and Tasmania: tall gum trees over ferns and brush, paddocks between.
  gumwood: { ...REGIONS.dry, ditches: 0.05, dry: false, bare: 'rock', stone: '#a89878', soil: '#8f6d4c', verge: '#7a7a4a', cut: { wall: 0.05, rock: 0.35 },
    leaf: { broad: ['#5a6a3e', '#647446', '#506037'], bush: ['#54633a', '#5e6c42', '#4b5933'] },
    ground: { grass: ['#75804a', '#8a8a56', 0.8], meadow: ['#75804a', '#8a8a56', 0.8], scrub: ['#62693f', '#7a7650', 1], heath: ['#676c42', '#7d7a50', 1], forest: ['#505a36',
      '#6b6846', 1],
      rock: ['#95866f', '#ada089', 1] },
    trees: { forest: { gum: 0.8, bush: 0.12, broad: 0.08 }, open: { gum: 0.8, broad: 0.2 }, scrub: { bush: 0.75, gum: 0.25 }, heath: { bush: 1 }, orchard: { fruit: 1 },
      rest: { gum: 0.6, broad: 0.4 }, map: { gum: 0.6, broad: 0.4 }, shore: { pine: 0.6, bush: 0.4 } } },
  // The red middle of Australia: red sand and stone, spinifex in pale tufts, thin gum trees and mulga.
  outback: { ...REGIONS.dry, ditches: 0, dry: true, bare: 'sand', stone: '#a5613f', soil: '#a8552f', gravel: '#b8683f', dirt: '#ad6038', verge: '#a27048', cut: { wall: 0,
    rock: 0.4 },
    ground: { grass: ['#a0804e', '#b0764a', 1], meadow: ['#968050', '#a8794c', 1], scrub: ['#8a7a4c', '#a8683f', 1], heath: ['#8a7a4c', '#a8683f', 1], forest: ['#77703f',
      '#9a6a40', 1],
      sand: ['#ad5c35', '#bd6f45', 1], rock: ['#9c5638', '#b36d4b', 1], farm: ['#a08050', '#b08a5c', 1], town: ['#a87850', '#b98a62', 1] },
    trees: { forest: { gum: 0.5, bush: 0.5 }, open: { bush: 0.8, gum: 0.2 }, scrub: { bush: 0.9, gum: 0.1 }, heath: { bush: 1 }, orchard: { fruit: 1 }, rest: { gum: 0.6,
      bush: 0.4 },
      map: { gum: 0.9, bush: 0.1 } },
    herds: { open: { kangaroo: 0.18, cow: 0.06 }, scrub: { kangaroo: 0.14, cow: 0.03 }, forest: { kangaroo: 0.1 }, water: { duck: 0.1 } } },
};

// What of a region is its land, and not how one builds there.
const LAND_OF = ['ground', 'leaf', 'trees', 'rows', 'pollards', 'dry', 'thicket', 'bare', 'herds', 'raptor', 'waders', 'soil', 'stone', 'verge', 'gravel', 'dirt', 'cut',
  'ditches'];
// Of each kind of land (biomes.js's codes) the regions that are of it: a region here keeps its own land there, any other has the first's.
const NATURE = Object.fromEntries(Object.entries({
  PA1: 'subtropic|subtropic CN', PA4: 'mosel|nl|coast|marl|flemish|meuse|vosges|alps|tyrol|asturias|england|japan',
    PA5: 'tyrol|japan|tyrol PL|vosges|alps|highland|highland NO|asturias',
  PA6: 'taiga', PA8: 'steppe', PA9: 'steppe', PA10: 'plateau', PA11: 'tundra|highland NO', PA12: 'med|mallorca|mallorca ME', PA13: 'desert',
  NA2: 'monsoon', NA3: 'pinewood', NA4: 'america|homestead', NA5: 'rockies', NA6: 'taiga', NA7: 'steppe', NA8: 'steppe', NA11: 'tundra', NA12: 'california', NA13: 'sagebrush',
  NT1: 'rio|andes', NT2: 'monsoon', NT3: 'pinewood|andes GT', NT4: 'tyrol AR', NT7: 'monsoon', NT8: 'steppe', NT9: 'monsoon', NT10: 'andes PE', NT12: 'california CL',
    NT13: 'sagebrush|rio CW',
  NT14: 'rio',
  AT1: 'rio|rwanda|rio MU', AT2: 'monsoon', AT7: 'savanna|rwanda', AT8: 'savanna', AT9: 'savanna', AT10: 'savanna ER|rwanda', AT12: 'cape', AT13: 'sagebrush|savanna ER',
    AT14: 'rio',
  IM1: 'subtropic|subtropic CN|subtropic SG', IM2: 'monsoon', IM3: 'pinewood', IM4: 'mosel', IM5: 'tyrol', IM7: 'monsoon', IM9: 'monsoon', IM10: 'plateau', IM13: 'sagebrush',
    IM14: 'subtropic',
  AA1: 'rio MP|rio NC', AA2: 'monsoon|rio NC', AA4: 'gumwood|subtropic NZ', AA7: 'dry', AA8: 'dry|otago', AA10: 'gumwood|otago', AA11: 'tundra', AA12: 'dry', AA13: 'outback',
    AA14: 'rio MP',
  OC1: 'rio PF|rio MP', OC2: 'rio PF|rio MP', OC7: 'rio PF|rio MP', AN11: 'tundra',
}).map(([code, of]) => [code, of.split('|')]));
// At which latitude the belts of a region (its trees' high) lie as high as it says, where that is not the Alps'.
const BELTS = { med: 44, steppe: 46, mallorca: 40, japan: 35, taiga: 61, tundra: 65, rockies: 40, highland: 57, 'highland NO': 62.5, 'tyrol AR': 41, otago: 45, asturias: 43 };
WILD.england.inner = { ...WILD.england, ...OLD_STREETS, shops: 0.4, inner: null };
const regionOf = name => WILD[name] || OWN[name] || REGIONS[name];

// How one builds in a country: a region of looks.js, or two with a bar between, the second where the route comes MOUNTAIN m up; or
// one for each kind of land it has (biomes.js), '' for the rest. A name after a slash is the region whose land it is;
// without one that comes from the kind of land (styleOf). '' is a place we know no country of.
export const BUILDS = {
  ...of({
    nl: 'NL', flemish: 'BE DK', meuse: 'LU', 'vosges|tyrol': 'CH LI', 'mosel|tyrol': 'DE', tyrol: 'AT SI', 'tyrol CZ|tyrol PL': 'PL SK', 'tyrol CZ': 'CZ HU RO MD UA AM AZ GE',
    'highland/england': 'IE', 'england/england': 'GG IM JE', 'england/highland': 'FK SH', 'highland NO/highland': 'IS FO', 'highland NO/tundra': 'SJ GL',
      'highland NO': 'NO SE FI AX',
    'coast LT/taiga': 'LT LV EE BY', 'coast LT': 'KZ KG MN', med: 'PT GI MC SM VA', 'mallorca ME': 'GR CY', mallorca: 'MT', asturias: 'AD',
    desert: 'MA DZ TN LY EG EH ML MR NE TD SD DJ AE AF BH IQ IR JO KW OM QA SA SY LB IL PS YE TJ TM UZ',
    cape: 'ZA', rwanda: 'RW BI UG', 'savanna ER': 'ER ET', savanna: 'AO BW CD CG GA GQ KE LS MG MW MZ NA SO SS SZ TZ ZM ZW', 'rio MU': 'MU RE SC YT KM',
    japan: 'JP', subtropic: 'TW VN', 'subtropic CN': 'CN KP KR', 'subtropic SG': 'SG', 'subtropic SG/subtropic': 'HK MO', 'andes MX': 'MX LK BT',
    rio: 'BR GF GY PY SR UY BN ID KH LA MM MY TH TL', 'rio MP': 'GU MP PH', 'rio NC': 'NC', 'rio PF': 'MV AS CK FJ FM KI MH NF NR NU PF PG PN PW SB TK TO TV UM VU WF WS',
    dry: 'AU', homestead: 'CA PM', 'rio|andes': 'CO EC VE', 'rio|andes PE': 'PE BO', 'andes GT': 'GT CR HN NI PA SV',
    'rio CW': 'AW BQ CW AG AI BB BL BM BS BZ CU DM DO GD GP HT JM KN KY LC MF MQ MS PR SX TC TT VC VG VI', 'rio CW/rio CW': 'CV',
  }),
  '': { PA4: 'nl|alps', PA5: 'vosges|alps' },
  FR: { PA12: 'med', '': 'vosges|alps' }, ES: { PA4: 'asturias', '': 'med' }, IT: { PA5: 'vosges|tyrol', '': 'med' },
  GB: { PA5: 'highland', '': 'england/england' }, RU: { PA4: 'coast LT/taiga', '': 'coast LT' },
  ...Object.fromEntries('ME HR AL BA RS MK XK BG TR'.split(' ').map(k => [k, { PA12: 'mallorca ME', '': 'tyrol CZ' }])),
  ...Object.fromEntries('BF BJ CF CI CM GH GM GN GW LR NG SL SN ST TG'.split(' ').map(k => [k, { AT7: 'savanna/monsoon', '': 'savanna' }])),
  ...Object.fromEntries('IN BD NP PK'.split(' ').map(k => [k, { IM1: 'andes MX/monsoon', '': 'andes MX' }])),
  NZ: { AA4: 'subtropic NZ', '': 'otago' }, US: { NA12: 'california', NA13: 'california', '': 'homestead' },
  AR: { NT4: 'tyrol AR', '': 'rio' }, CL: { NT4: 'tyrol AR|california CL', '': 'california CL' },
};

// The region of a world none is given by hand (routes/<id>.json gives our own routes'), from its country, its route's highest
// point, m, and what grows there (biomes.js's code of the place): how that country builds (BUILDS), the second way from
// MOUNTAIN m up, and, where that region is of another land than the place, a slash and the region whose land it has (region).
export function styleOf(land, top, code = '') {
  const by = BUILDS[land] ?? BUILDS[''], own = NATURE[code] || [], how = typeof by === 'string' ? by : by[code] ?? by[''];
  if (!how) return own[0] || 'nl';
  const s = how.split('|'), style = s[top >= MOUNTAIN && s.length > 1 ? 1 : 0];
  return style.includes('/') || !own.length || own.includes(style) ? style : `${style}/${own[0]}`;
}

// The region of a style in a country: 'tyrol', as that country has it where it has one of its own (OWN); 'andes MX', as that one
// has it anywhere; 'desert/med': built as in the first, on the land (LAND_OF) of the second. Of such a land the belts of trees lie
// as much higher or lower at latitude lat as its tree line does.
const mixed = new Map();
export function region(style, land = '', lat = NaN) {
  const [name, on] = (style || '').split('/'), built = WILD[name] || OWN[name] || named(name, land), from = on && regionOf(on);
  if (!from) return built;
  const up = from.trees.high && Number.isFinite(lat) ? Math.round((20 * treeline(lat)) / treeline(BELTS[on] ?? 47)) / 20 : 1, key = `${name} ${land}/${on} ${up}`;
  if (!mixed.has(key)) {
    const own = Object.fromEntries(LAND_OF.map(k => [k, from[k]]));
    if (up !== 1) own.trees = { ...from.trees, high: from.trees.high.map(([z, ...belt]) => [Math.round(z * up), ...belt]) };
    mixed.set(key, { ...built, ...own, inner: built.inner && { ...built.inner, ...own } });
  }
  return mixed.get(key);
}

