// How a place looks, in two tables (docs/world3d.md, "Region and country"):
// REGIONS, by the world's style (routes/worlds.mjs chooses one per
// route), for what the land and its builders make: houses and roofs, trees,
// the ground; LANDS, by the route's country (routes.json's land), for what
// the rules of its roads make: the lines, the rail, posts, lamps, the town
// sign, kerbs, poles with wires, and which side one keeps. Both here, so that
// scenery.js, things.js and world3d.js read the same and no code asks which
// place it is in. No DOM.
//
// The map says little of a house (docs/world3d.md): what it does not say
// comes from here. Each entry says what it rests on: "#n" is photo n of the
// route in the comparison with Mapillary's (not in git); what no photo
// shows is said so.

// Who grazes where, as a rider knows a region by it: the Posbank's Highland
// cattle and heath sheep graze there (Natuurmonumenten); the rest is general
// knowledge, not looked up place by place.
const HERDS = {
  open: { cow: 0.26, sheep: 0.1, horse: 0.05, pig: 0.05 }, farm: { pig: 0.05, sheep: 0.04 }, heath: { highland: 0.25, sheep: 0.25 }, orchard: { sheep: 0.25 },
  wet: { cow: 0.15 }, park: { sheep: 0.08, deer: 0.08 }, forest: { deer: 0.05 }, water: { duck: 0.3, swan: 0.12 },
};
const ALMS = { ...HERDS, open: { brown: 0.3, goat: 0.06, sheep: 0.06, horse: 0.04 }, heath: { brown: 0.15, goat: 0.12, sheep: 0.1 },
  scrub: { goat: 0.1, sheep: 0.08 }, rock: { goat: 0.08 }, high: [1500, { sheep: 0.14, goat: 0.14, brown: 0.12 }] };
const SOUTH = { ...HERDS, open: { sheep: 0.26, goat: 0.1, donkey: 0.05, horse: 0.03 }, farm: { sheep: 0.05, donkey: 0.02 }, heath: { sheep: 0.15, goat: 0.15 },
  scrub: { goat: 0.12, sheep: 0.1 }, rock: { goat: 0.1 } };
const TROPICAL = { open: { cow: 0.24, horse: 0.1, donkey: 0.05 }, scrub: { cow: 0.08, goat: 0.08 }, forest: { monkey: 0.06 }, park: { monkey: 0.08 }, water: { duck: 0.3 } };

// What a region has unless it says otherwise.
export const BASE = {
  // Colours of the asphalt, a cycle path (red in the Low Countries), the
  // verge, setts and gravel.
  road: '#7d8188', path: '#8a8d93', verge: '#d9dfcf', cobble: '#88847c', gravel: '#bfa983',
  // A mountain land: grey paths and lanes, a wall or a rail where the land
  // falls away beside the road (LANDS' rail), the road's own cuts and banks.
  hill: false,
  // A house of which the map has no height: its floors, one of the list
  // (+1 on a footprint of 400 m² or more); a roof the map does not give: one
  // of `shapes` (flat on 300 m² or more). Every pitched roof at `pitch`
  // degrees, its eaves `eaves` m out. upper: the upper floors of some houses
  // in these colours (wood over render), else the walls' own.
  floors: [2], shapes: ['gabled'], pitch: 40, eaves: 0.3, upper: null,
  // What the walls and roofs are made of where the map does not say: of
  // things.js's FRONTS a wall's and a roof's, or null: plain; one for all,
  // or a list, one for each of walls (roofs).
  front: 'plaster', roofing: 'roof_tiles',
  // Window frames, doors, shutters (or none); a wooden balcony along the
  // first floor; half-timbering in this colour.
  frame: '#f2f0ea', doors: ['#2f4a3a', '#24395a', '#6b2b26', '#2a2a2a', '#7a5a3a'], shutters: null, balcony: null, timber: null,
  // Farms of brick; the share of houses with solar panels; garden and city
  // walls ('brick', or their colour); fences. church: its walls ('brick' or
  // a colour), its roof, the share of towers with a tall spire (else a saddle
  // roof), the share of spires of copper; null: no churches.
  brickFarms: false, solar: 0, wall: '#b9b3a7', fence: '#4d5a52', church: { wall: 'brick', roof: '#4f5560', spire: 0.65, copper: 0.3 },
  // ground: the colours of a class of land where they differ from
  // scenery.js's ([two colours mixed by noise, how much]); leaf: of a kind
  // of tree, kept all year. trees: what grows on a class of land, kinds and
  // their shares (`rest`: on any other; `map`: a tree the map has; `high`:
  // above that height, on all); pollards: willows along the ditches; dry:
  // summers too dry for ferns along the road.
  ground: {}, leaf: {}, pollards: false, dry: false,
  // herds: who lives on a class of land, kinds (herds.js's KINDS) and how
  // often a field of it has some (`open`: grass and meadow; `water`: the sea
  // too; `high`: above that height, over the land's own).
  herds: HERDS,
  // Which bird of prey circles over its hills, and which birds stand in its
  // meadows (actors.js), a share of every 100 m of road and side.
  raptor: 'buzzard', waders: {},
};

// The Low Countries' trees: pine and birch on the heath, willows by the
// water, poplars and willows along the fields.
const LOW = {
  heath: { birch: 0.45, pine: 0.55 }, orchard: { fruit: 1 }, wet: { willow: 0.55, birch: 0.25, broad: 0.2 }, scrub: { birch: 0.3, broad: 0.7 },
  forest: { pine: 0.25, birch: 0.1, broad: 0.65 }, open: { poplar: 0.3, willow: 0.15, broad: 0.55 }, rest: { birch: 0.1, poplar: 0.08, broad: 0.82 },
  map: { broad: 1 },
};
// Walls of brick, but the pale fifth rendered.
const BRICKS = ['brick', 'brick', 'brick', 'brick', 'plaster'];
// A hill land's: scrub and heath are pasture (no heather in bloom).
const PASTURE = { heath: ['#a8cf86', '#bcd99b', 0.6], scrub: ['#a8cf86', '#bcd99b', 0.6] };
const CHURCH_HILL = { wall: '#ece6d8', roof: '#4a4f57', spire: 1, copper: 0 };
// The tropics: green all year, dark woods, red earth.
const TROPIC = { grass: ['#8fc06a', '#a2cc78', 0.6], meadow: ['#8fc06a', '#a2cc78', 0.6], forest: ['#3e7a42', '#4b884a', 1], sand: ['#c89c7e', '#d2aa8c', 1],
  scrub: ['#76a05a', '#88ad66', 1], heath: ['#76a05a', '#88ad66', 1] };
const TROPIC_LEAF = { broad: ['#3f7a3c', '#4a8743', '#36703a', '#55904a'], bush: ['#3f733b', '#4b8043', '#56894a'] };
// The dry hills of the New World: golden grass, grey-green leaves.
const DRY = { grass: ['#c4b57a', '#d3c48c', 0.6], meadow: ['#c4b57a', '#d3c48c', 0.6], scrub: ['#8f9466', '#a5a274', 1], forest: ['#5c7a50', '#6c8657', 1],
  heath: ['#a99c6c', '#b8aa7a', 1] };
const DRY_LEAF = { broad: ['#6f8460', '#7a8c68', '#66795a', '#839270'], pine: ['#3f5f45', '#4a6a4c'], bush: ['#6f7d55', '#7b8760', '#66744f'] };

// The red of a cycle path where they are red, muted: not orange.
export const RED_PATH = '#9e584e';

export const REGIONS = {
  // Brick houses of two floors under tiles, behind hedges (Zevenheuvelen #4
  // #9, Mook #5, Cauberg #3); as the style was.
  nl: { walls: ['#b8674c', '#a95b45', '#c7876a', '#9c5a48', '#d8d2c4'], roofs: ['#5a5c66', '#b5553c', '#6d4a3f', '#4a4d57'], path: RED_PATH, cobble: '#9a6552',
    waders: { goose: 0.1, stork: 0.03, heron: 0.05 },
    shapes: ['gabled', 'gabled', 'gabled', 'hipped'], doors: ['#2f4a3a', '#24395a', '#6b2b26', '#2a2a2a', '#f2f0ea', '#7a5a3a'], brickFarms: true, solar: 0.3,
    wall: 'brick', front: BRICKS, trees: LOW, pollards: true },
  // Zeeland: Dutch, by the sea; its scrub is dune grass and buckthorn, its
  // bare ground sand; pines on the dunes (as the style was; no photos).
  coast: { walls: ['#b8674c', '#a95b45', '#c7876a', '#9c5a48', '#d8d2c4'], roofs: ['#5a5c66', '#b5553c', '#6d4a3f', '#4a4d57'], path: RED_PATH, cobble: '#9a6552',
    shapes: ['gabled', 'gabled', 'gabled', 'hipped'], doors: ['#2f4a3a', '#24395a', '#6b2b26', '#2a2a2a', '#f2f0ea', '#7a5a3a'], brickFarms: true, solar: 0.3,
    wall: 'brick', front: BRICKS, pollards: true,
    ground: { heath: ['#a9b489', '#bcc095', 1], scrub: ['#a3ad80', '#b4b98e', 1], rock: ['#d3caa9', '#ddd5b8', 1] },
    trees: { ...LOW, forest: { pine: 0.5, birch: 0.1, broad: 0.4 }, map: { poplar: 0.35, broad: 0.65 } },
    waders: { goose: 0.14, heron: 0.05 },
    herds: { ...HERDS, open: { sheep: 0.28, cow: 0.12, horse: 0.04 }, heath: { highland: 0.15, sheep: 0.15, horse: 0.1 }, scrub: { sheep: 0.1, horse: 0.08 },
      sand: { gull: 0.4 }, water: { gull: 0.25, duck: 0.12, swan: 0.05 } } },
  // South Limburg: marl and brick, fruit trees in the fields (Cauberg #3).
  marl: { walls: ['#e6d5a2', '#dccb93', '#efe3bd', '#d9c48a', '#c7876a'], roofs: ['#4f5560', '#5a5c66', '#6b4f44'], road: '#7a7e86', path: RED_PATH, cobble: '#9a6552',
    waders: { heron: 0.03 },
    doors: ['#2f4a3a', '#24395a', '#6b2b26', '#7a5a3a'], brickFarms: true, solar: 0.3, wall: '#d9c99a',
    front: ['stone', 'stone', 'stone', 'stone', 'brick'],
    church: { wall: '#e3d3a0', roof: '#4f5560', spire: 0.65, copper: 0.3 }, trees: { ...LOW, open: { fruit: 0.3, broad: 0.7 } }, pollards: true },
  // Flanders and the north of France: dark red brick, red pantiles and grey
  // slate, setts of grey-brown stone (Kwaremont #8, Arenberg).
  flemish: { walls: ['#8f4a3a', '#9c5442', '#7d4235', '#a8614c', '#e4ddcf'], roofs: ['#a4482f', '#5a5c66', '#8d3f2c', '#4a4d57'], path: RED_PATH, verge: '#d6dccb',
    waders: { goose: 0.08, heron: 0.04 },
    cobble: '#7f786c', brickFarms: true, front: BRICKS, trees: LOW, pollards: true },
  // The Meuse: terraces of grey stone and brick, two and three floors, under
  // blue-grey slate (Huy #4 #5 #1 #2).
  meuse: { walls: ['#b9b2a4', '#a8a194', '#c7bfae', '#9d968a', '#e2dbcc'], roofs: ['#4b5058', '#555a63', '#43474f'], road: '#7a7e86', path: RED_PATH, verge: '#d3d9c8',
    cobble: '#7f786c', floors: [2, 2, 3], doors: ['#4a3a2e', '#2f3a45', '#5a2e2a', '#3f4a3a'], frame: '#e8e4da', roofing: 'slate',
    front: ['stone', 'stone', 'stone', 'stone', 'plaster'],
    church: { wall: '#b3ab9c', roof: '#4f5560', spire: 0.65, copper: 0.3 }, trees: { ...LOW, rest: { birch: 0.1, broad: 0.9 } } },
  // The Moselle: half-timbering, white between dark beams, under slate
  // (Mosel #0 #9: slate-and-stone villas).
  mosel: { walls: ['#f0ebe0', '#e8dfcc', '#e3d6bf', '#d9c9ad', '#c8b8a0'], roofs: ['#3f444c', '#474c55', '#3a3e45'], path: RED_PATH, verge: '#d3d9c8', cobble: '#7f786c',
    frame: '#ece8de', doors: ['#4a3a2e', '#2f4a3a', '#6b2b26'], timber: '#4a3426', roofing: 'slate',
    church: { wall: '#ece6d8', roof: '#4f5560', spire: 0.65, copper: 0.3 }, trees: { ...LOW, rest: { birch: 0.1, broad: 0.9 } },
    waders: { heron: 0.03, stork: 0.02 },
    herds: { ...HERDS, open: { brown: 0.2, sheep: 0.14, horse: 0.06, goat: 0.04 } } },
  // The Vosges and Vaud: pale render, red-brown tiles, shutters, firs up high
  // (Ballon #2, Lavaux #3 #6).
  vosges: { walls: ['#eee5d3', '#e7d6bb', '#f3ecdc', '#dcc7a6', '#e6d3c3'], roofs: ['#9b4b36', '#8a4232', '#6f5a51', '#5e6066'], road: '#7c7f86', verge: '#b9b2a2',
    cobble: '#8f8b84', hill: true, shapes: ['gabled', 'gabled', 'hipped'], frame: '#ece8de', doors: ['#6b4a32', '#3f5f4a', '#5c6b7a'],
    shutters: ['#5f7f5a', '#7d8fa3', '#8a5a3c', '#b9b29d', '#6d8a99'], brickFarms: true, fence: '#7a5a3c', church: CHURCH_HILL, ground: PASTURE,
    trees: { high: [1050, { fir: 1 }], rest: { fir: 0.5, broad: 0.5 }, map: { fir: 0.3, broad: 0.7 } },
    waders: { stork: 0.05 },
    herds: { ...ALMS, open: { cow: 0.22, brown: 0.1, goat: 0.06, sheep: 0.05 } } },
  // The French Alps: render, grey roofs, shutters and wooden balconies (Alpe
  // #9 #7 #0); as the style was.
  alps: { walls: ['#efe8da', '#e5dccb', '#d9cbb2', '#f4efe4', '#c9b79a'], roofs: ['#5e6066', '#6c6e75', '#80664f'], road: '#7c7f86', verge: '#b9b2a2', cobble: '#8f8b84',
    hill: true, frame: '#e8e2d4', doors: ['#6b4a32', '#5a3d2a'], shutters: ['#7a5232', '#5f7f5a', '#8b3a2f'], balcony: '#7a5232', fence: '#7a5a3c', roofing: 'slate',
    church: CHURCH_HILL, ground: PASTURE, trees: { high: [1500, { fir: 1 }], rest: { fir: 0.55, broad: 0.45 }, map: { fir: 0.3, broad: 0.7 } },
    raptor: 'eagle',
    herds: ALMS },
  // Tyrol, Switzerland, Slovenia, the Black Forest: white render below and
  // dark wood above, low wide roofs far out (Furka #6, Glockner #8,
  // Schauinsland #1 #5: the wood was the whole wall and read as brick).
  tyrol: { walls: ['#f1ece2', '#e9e2d4', '#f4f0e8', '#ebe4d6'], roofs: ['#5b5e66', '#6e5546', '#4f5259', '#7b5a43'], road: '#7c7f86', verge: '#b7b3a0',
    hill: true, shapes: ['gabled', 'gabled', 'hipped'], pitch: 28, eaves: 1, upper: ['#8a6448', '#7a5638', '#6b4a30'], frame: '#e8e2d4',
    doors: ['#6b4a32', '#5a3d2a'], shutters: ['#3f6a3f', '#8b3a2f', '#6b4a32'], balcony: '#6b4a30', church: CHURCH_HILL, ground: PASTURE,
    trees: { high: [1300, { fir: 1 }], rest: { fir: 0.65, broad: 0.35 }, map: { fir: 0.3, broad: 0.7 } },
    raptor: 'eagle',
    herds: ALMS },
  // Provence and Tuscany: stone and render in ochre and cream under low
  // terracotta roofs, pale limestone, garrigue, holm oaks and pines,
  // cypresses (Ventoux #6 #0 #9 #1, #7; Strade: no photos).
  med: { dry: true, walls: ['#e8d9b8', '#d9c39a', '#cdb48a', '#efe4cc', '#c9a77c'], roofs: ['#b8653f', '#a85a38', '#c47a4f', '#9b5236'], road: '#7c7f86', verge: '#cfc7a9',
    cobble: '#8c8478', gravel: '#ddd3bd', hill: true, shapes: ['gabled', 'gabled', 'hipped'], pitch: 22, frame: '#e9e2d3', doors: ['#6b4a32', '#5a3d2a', '#3f5f4a', '#4f6f86'],
    shutters: ['#5f7f5a', '#7a5232', '#6d8a99', '#8a9a7a', '#a8b6b0'], church: { ...CHURCH_HILL, wall: '#ddcfb0' },
    ground: { rock: ['#d8d2c4', '#e6e1d5', 1], scrub: ['#9da36c', '#b0ad80', 1], heath: ['#9da36c', '#b0ad80', 1], sand: ['#e6d9b4', '#e6d9b4', 0] },
    leaf: { broad: ['#4d7443', '#577d4b', '#46693d'], pine: ['#4a6e45', '#557a4c'], poplar: ['#2f5236', '#365a3c'], fruit: ['#8a9a6c', '#97a678'] },
    trees: { high: [1300, { fir: 0.6, broad: 0.4 }], orchard: { fruit: 1 }, forest: { pine: 0.45, broad: 0.55 }, rest: { poplar: 0.3, broad: 0.7 },
      map: { poplar: 0.3, broad: 0.7 } },
    raptor: 'eagle', waders: { stork: 0.02 },
    herds: SOUTH },
  // Mallorca: grey karst everywhere, low grey-green garrigue with tussocks
  // and sparse pines, dry-stone walls (Calobra #2 #7 #0 #8 #1 #3, #9 #4 #6,
  // #5); houses of stone under low tiles (few by the road; not seen near).
  mallorca: { dry: true, walls: ['#c9b79a', '#b8a78a', '#d9cbb2', '#e8dcc0'], roofs: ['#b8653f', '#a85a38', '#9b5236'], road: '#7c7f86', verge: '#c4c0b4', cobble: '#8c8478',
    gravel: '#d6d0c2', hill: true, shapes: ['gabled', 'hipped', 'flat'], pitch: 20, frame: '#e9e2d3', doors: ['#6b4a32', '#3f5f4a', '#4f6f86'],
    shutters: ['#5f7f5a', '#7a5232', '#8a9a7a'], church: { ...CHURCH_HILL, wall: '#c9b79a' },
    ground: { rock: ['#b4b1aa', '#c6c3bc', 1], scrub: ['#8f9a72', '#a3a684', 1], heath: ['#8f9a72', '#a3a684', 1], grass: ['#a9ad84', '#b8b78f', 0.6],
      meadow: ['#a9ad84', '#b8b78f', 0.6], forest: ['#7a8660', '#8f9676', 1] },
    leaf: { broad: ['#4d6b45', '#58744c'], pine: ['#4a6e45', '#557a4c'], bush: ['#6f7d5a', '#7b8664', '#86906c'] },
    trees: { orchard: { fruit: 1 }, forest: { pine: 0.6, broad: 0.4 }, scrub: { bush: 0.6, pine: 0.25, broad: 0.15 }, rest: { pine: 0.3, broad: 0.4, bush: 0.3 },
      map: { pine: 0.4, broad: 0.6 } },
    raptor: 'vulture',
    herds: { ...SOUTH, open: { sheep: 0.3, goat: 0.12, donkey: 0.05 }, scrub: { goat: 0.18, sheep: 0.08 }, forest: { goat: 0.06 } } },
  // Asturias, the green north of Spain: its one photo (#0, from the top)
  // shows green hills and woods, no cypresses. The houses as the
  // Mediterranean's, not seen.
  asturias: { walls: ['#e8d9b8', '#efe4cc', '#d9c39a', '#c9b79a'], roofs: ['#a85a38', '#9b5236', '#b8653f'], road: '#7c7f86', verge: '#c9c9ab', cobble: '#8c8478',
    hill: true, shapes: ['hipped', 'gabled'], pitch: 25, frame: '#e9e2d3', doors: ['#6b4a32', '#3f5f4a'], church: { ...CHURCH_HILL, wall: '#c9b79a' },
    ground: { ...PASTURE, grass: ['#93c46f', '#a7cf84', 0.6], meadow: ['#93c46f', '#a7cf84', 0.6] },
    trees: { orchard: { fruit: 1 }, forest: { broad: 0.8, pine: 0.2 }, rest: { broad: 0.85, birch: 0.15 }, map: { broad: 1 } },
    raptor: 'vulture',
    herds: { ...ALMS, open: { brown: 0.3, horse: 0.1, sheep: 0.05 }, scrub: { horse: 0.08, goat: 0.1 } } },
  // The Cape: fynbos, low grey-green shrubs (Chapman #1 #4 #9 #7), stone
  // pines (#2), sandstone (#3 #8 #0); white houses under grey roofs (Hout
  // Bay; not seen near).
  cape: { dry: true, walls: ['#f2eee4', '#ece5d4', '#e3d6b8', '#c9a77c'], roofs: ['#5b6266', '#6e7377', '#3f444c', '#a85a38'], road: '#7a7d83', verge: '#c4bf9e',
    hill: true, shapes: ['hipped', 'gabled', 'flat'], pitch: 25, eaves: 0.5, church: { wall: '#ece6d8', roof: '#4f5560', spire: 0.65, copper: 0 },
    ground: { scrub: ['#8c9470', '#9ea07e', 1], heath: ['#8c9470', '#9ea07e', 1], rock: ['#b8a48a', '#c9b79c', 1] },
    leaf: { pine: ['#3f5f45', '#4a6a4c'], bush: ['#6f7d55', '#7b8760', '#66744f'] },
    trees: { forest: { pine: 0.7, broad: 0.3 }, scrub: { bush: 0.7, pine: 0.15, broad: 0.15 }, rest: { pine: 0.4, broad: 0.6 }, map: { pine: 0.4, broad: 0.6 } },
    raptor: 'eagle',
    herds: { ...HERDS, open: { cow: 0.15, horse: 0.1 }, scrub: { monkey: 0.12 }, heath: { monkey: 0.12 }, rock: { monkey: 0.12 }, forest: { monkey: 0.05 },
      sand: { gull: 0.4 }, water: { gull: 0.3 } } },
  // Bogotá's hills: orange-red brick terraces and walls (Patios #6), low shops
  // under flat and iron roofs (#8 #0 #4); pines and gum trees in the woods.
  andes: { walls: ['#a8573f', '#b5694a', '#9c4f3a', '#e8d3a8', '#efe6cf'], roofs: ['#8e959a', '#b4603c', '#7d858b', '#a35538'], road: '#7a7d84', verge: '#b8c49a',
    front: ['brick', 'brick', 'brick', 'plaster', 'plaster'], roofing: [null, 'roof_tiles', null, 'roof_tiles'],
    cobble: '#7d776c', gravel: '#c49a78', hill: true, floors: [2, 2, 3, 1], shapes: ['flat', 'flat', 'gabled', 'skillion'], pitch: 20, eaves: 0.4,
    frame: '#ece8de', doors: ['#6b4a32', '#3f6a5a', '#4f6f86', '#8a3a2f'], church: { wall: '#ece6d8', roof: '#4f5560', spire: 0.65, copper: 0 },
    ground: TROPIC, leaf: TROPIC_LEAF, trees: { orchard: { fruit: 1 }, forest: { pine: 0.4, broad: 0.6 }, rest: { broad: 1 }, map: { broad: 1 } },
    raptor: 'vulture',
    herds: TROPICAL },
  // Rio: render in pale colours over two floors, flat and low tiled roofs
  // (Chinesa #9 #8), high walls along the street (#5 #3 #2 #0), giant
  // broadleaf trees over the road (#4 #3 #2 #7).
  rio: { walls: ['#e8d3a8', '#f0d9c9', '#efe6cf', '#d9e2d4', '#c9c6be'], roofs: ['#b4603c', '#a35538', '#9a9a94', '#8e959a'], road: '#7a7d84', verge: '#b8c49a',
    roofing: ['roof_tiles', 'roof_tiles', null, null],
    cobble: '#7d776c', gravel: '#c49a78', hill: true, floors: [2, 2, 1, 3], shapes: ['hipped', 'flat', 'flat', 'gabled'], pitch: 20, eaves: 0.5, frame: '#ece8de',
    doors: ['#6b4a32', '#3f6a5a', '#4f6f86', '#8a3a2f'], wall: '#c9c6be', church: { wall: '#ece6d8', roof: '#4f5560', spire: 0.65, copper: 0 },
    ground: TROPIC, leaf: TROPIC_LEAF, trees: { orchard: { fruit: 1 }, rest: { broad: 1 }, map: { broad: 1 } },
    raptor: 'vulture',
    herds: TROPICAL },
  // Kigali: rows of low shops and houses of one floor under hipped iron
  // roofs far out (#7 #2 #4), a few blocks of four or five (#0 #8); red earth
  // (#7 #4); casuarina and gum trees (#9 #6 #3).
  rwanda: { walls: ['#efe6cf', '#e8d3a8', '#d9b98a', '#9c5a48', '#c9c6be'], roofs: ['#8e959a', '#7d858b', '#8a5a44', '#a0463a'], road: '#7a7d84', verge: '#b8a88a',
    front: ['plaster', 'plaster', 'plaster', 'brick', 'plaster'], roofing: [null, null, 'roof_tiles', 'roof_tiles'],
    cobble: '#7d776c', gravel: '#c49a78', hill: true, floors: [1, 1, 1, 1, 2], shapes: ['hipped', 'hipped', 'hipped', 'flat', 'skillion'], pitch: 17, eaves: 0.7,
    frame: '#ece8de', doors: ['#6b4a32', '#3f6a5a', '#4f6f86', '#8a3a2f'], wall: '#5e5a56',
    ground: { ...TROPIC, town: ['#a9b88c', '#c4b39c', 1], sand: ['#b9805f', '#c48f70', 1] }, leaf: TROPIC_LEAF,
    trees: { orchard: { fruit: 1 }, rest: { broad: 0.75, poplar: 0.25 }, map: { broad: 0.75, poplar: 0.25 } },
    raptor: 'eagle', waders: { stork: 0.04 },
    herds: { ...TROPICAL, open: { longhorn: 0.24, goat: 0.14 }, farm: { goat: 0.1 }, scrub: { goat: 0.15, longhorn: 0.05 } } },
  // Japan: siding and dark wood over two floors under low hipped roofs of
  // grey-blue tile and iron, far out (Azami #8 #0: the brown walls read as
  // brick, gone); cedar woods; no churches.
  japan: { walls: ['#ece9e2', '#d2cec6', '#e4e0d6', '#c9c4ba'], roofs: ['#3e4652', '#4b5563', '#5a4a42', '#2f3640', '#6d4a3a'], road: '#7a7d84', verge: '#bfc4a8',
    hill: true, floors: [2, 2, 2, 1], shapes: ['hipped', 'hipped', 'gabled'], pitch: 24, eaves: 0.6, frame: '#a4a9ad', doors: ['#5a4a3a', '#3f4a52', '#7a6a55'],
    church: null, ground: { ...PASTURE, rock: ['#5e5752', '#70675f', 1] },
    trees: { high: [1800, { fir: 1 }], orchard: { fruit: 1 }, forest: { fir: 0.55, broad: 0.45 }, rest: { broad: 1 }, map: { broad: 1 } },
    waders: { heron: 0.05 },
    herds: { ...HERDS, open: { cow: 0.12, deer: 0.12, horse: 0.03 }, heath: { deer: 0.1 }, forest: { deer: 0.08, monkey: 0.04 }, scrub: { deer: 0.1 } } },
  // South Australia: weatherboard and sandstone under iron, golden grass,
  // grey-green gum trees (Willunga #4 #2 #9 #3 #8); as the style was.
  dry: { dry: true, walls: ['#ece5d4', '#dccaa8', '#b9684f', '#f2eee4', '#c9b08a'], roofs: ['#8f969c', '#a3aaae', '#6e7a72', '#7b3f34', '#5b6266'], road: '#7a7d83',
    front: ['plaster', 'stone', 'brick', 'plaster', 'stone'], roofing: [null, null, null, 'roof_tiles', null],
    verge: '#cdbf94', gravel: '#cdb98f', hill: true, ground: DRY, leaf: DRY_LEAF,
    trees: { orchard: { fruit: 1 }, forest: { pine: 0.3, broad: 0.7 }, rest: { poplar: 0.2, broad: 0.8 }, map: { broad: 1 } },
    raptor: 'eagle',
    herds: { ...HERDS, open: { kangaroo: 0.16, sheep: 0.18, cow: 0.05, horse: 0.04 }, farm: { kangaroo: 0.06, sheep: 0.08 }, scrub: { kangaroo: 0.2 },
      forest: { kangaroo: 0.08 } } },
  // Otago: tussock (Crown #2 #7 #4), schist (#6 #9 #0 #5 #8), no poplars on
  // the open slopes (#2 #7 #9 #3); houses of one floor under iron (few; not
  // seen near).
  otago: { dry: true, walls: ['#f2eee4', '#ece5d4', '#dccaa8', '#9a9184'], roofs: ['#8f969c', '#6e7a72', '#7b3f34', '#5b6266'], road: '#7a7d83', verge: '#c9bb92',
    roofing: [null, null, 'roof_tiles', null], gravel: '#c4b496', hill: true, floors: [1, 1, 2], shapes: ['gabled', 'gabled', 'hipped'], pitch: 25,
    ground: { ...DRY, grass: ['#bcaa76', '#cbbb88', 0.6], meadow: ['#bcaa76', '#cbbb88', 0.6], scrub: ['#a99a68', '#b8a878', 1], rock: ['#8f8a80', '#a09a90', 1] },
    leaf: DRY_LEAF, trees: { forest: { pine: 0.6, fir: 0.2, broad: 0.2 }, rest: { broad: 0.7, pine: 0.3 }, map: { broad: 0.7, poplar: 0.3 } },
    herds: { ...HERDS, open: { sheep: 0.34, cow: 0.06, deer: 0.05 }, scrub: { sheep: 0.25 }, heath: { sheep: 0.25 }, rock: { sheep: 0.08 } } },
  // The Marin Headlands: golden grass and grey-green coastal scrub, groves of
  // pine, cypress and gum (Hawk Hill); white walls under tile and iron (the
  // forts; not seen near).
  california: { dry: true, walls: ['#f2eee4', '#ece5d4', '#e3d6b8', '#c9b08a'], roofs: ['#a8553a', '#9b4b36', '#8f969c', '#5b6266'], road: '#7a7d83', verge: '#cdbf94',
    roofing: ['roof_tiles', 'roof_tiles', null, null],
    gravel: '#cdb98f', hill: true, floors: [2, 1, 2], shapes: ['hipped', 'gabled', 'flat'], pitch: 25, ground: DRY, leaf: DRY_LEAF,
    trees: { forest: { pine: 0.5, broad: 0.5 }, rest: { broad: 0.8, pine: 0.2 }, map: { broad: 0.8, pine: 0.2 } },
    raptor: 'vulture',
    herds: { ...HERDS, open: { cow: 0.12, deer: 0.14, horse: 0.04 }, scrub: { deer: 0.15 }, heath: { deer: 0.12 }, sand: { gull: 0.4 }, water: { gull: 0.3 } } },
  // Montréal: walk-ups of brick and grey stone, two and three floors under
  // flat roofs (Mont Royal #8 #9 #3; the map's median is 3 floors);
  // maples, oaks, some birch and pine.
  america: { walls: ['#9a4f3c', '#a85c45', '#8a4636', '#c8bfae', '#b8ad9c'], roofs: ['#4a4d55', '#3f4249', '#5a5c66', '#6b4f44'], road: '#7b7e85', path: '#8c8f94',
    verge: '#d2d8c6', floors: [3, 2, 3], shapes: ['flat', 'flat', 'flat', 'gabled'], doors: ['#2a2a2a', '#6b2b26', '#24395a', '#2f4a3a'],
    front: ['brick', 'brick', 'brick', 'plaster', 'plaster'],
    trees: { ...LOW, heath: { birch: 0.15, broad: 0.85 }, scrub: { birch: 0.15, broad: 0.85 }, orchard: { birch: 0.15, broad: 0.85 },
      open: { birch: 0.15, broad: 0.85 }, rest: { birch: 0.15, broad: 0.85 } },
    herds: { ...HERDS, open: { cow: 0.1, horse: 0.08, deer: 0.08 }, park: { deer: 0.1 } } },
};
for (const k in REGIONS) REGIONS[k] = { ...BASE, ...REGIONS[k] };

// The rules of a country's roads. mid: the line down the middle of its
// roads, {c: its colour, dash: [m of line, in every m] or none (solid),
// double: two}; a path has PATH's in every country;
// edge: the colour of the lines along the edges; rail: where the land falls
// away beside a mountain road, 'wall' a low stone wall, else a steel rail of
// this colour; posts: a post at the edge every 50 m beside a road with
// edge lines, [colour, its band, m high], or none; lamp: 'arm' a grey mast
// with its head out over the road, 'lantern' an old-fashioned one; sign: the
// town sign [rim, field, letters, in capitals]; kerb: a kerb along our road
// in town, [colour] or [two colours by turns], or none; wires: poles with
// wires along our road in town, the poles' colour, or none; masts: a
// railway under wires; stop: the bus stop's sign; left: one keeps left.
// The rhythm of a dashed line is the country's rule as we know it, not
// measured from the photos; 3 in every 12 m where we know of none.
const WHITE = '#ffffff', YELLOW = '#e5b532', STEEL = '#a3aaae', WOOD = '#7a5a3c', CONCRETE = '#a8a6a0';
const SIGN = ['#111111', '#ffffff', '#111111'];
const LAND = { mid: { c: WHITE, dash: [3, 12] }, edge: WHITE, rail: STEEL, posts: null, lamp: 'arm', sign: SIGN, kerb: null, wires: null, masts: true,
  stop: '#e3c23a', left: false };
// The line down a cycle or foot path: white dashes, whatever the roads
// have (the Golden Gate's footway has no double yellow, Hawk Hill #4 #5).
export const PATH = LAND.mid;
export const LANDS = {
  // White on blue town signs; no poles or wires.
  NL: { sign: ['#ffffff', '#1d4f91', '#ffffff'] },
  // Concrete poles with wires along the roads (Huy #3 #0 #8; Kwaremont #7
  // #1 #3 out of town, where we draw no wires).
  BE: { sign: ['#c8102e', '#ffffff', '#111111'], wires: CONCRETE },
  // A wall of stone or concrete beside the pass roads (Alpe #0 #4 #3),
  // lanterns, blue bus stops; town signs in capitals with a red rim.
  FR: { mid: { c: WHITE, dash: [3, 13] }, rail: 'wall', lamp: 'lantern', sign: ['#c8102e', '#ffffff', '#111111', true], stop: '#2d5d8a' },
  // A steel rail (Calobra #6 #7 #8 #9; a stone wall at #1).
  ES: {},
  // Low stone walls and parapets beside the pass road (Stelvio #0 #1 #2 #3
  // #4 #9; a steel rail at #5 #6).
  IT: { rail: 'wall' },
  // A steel rail (Schauinsland #4 #8 #7 #6, Mosel #8 #6), white posts with
  // a black band (Schauinsland #1 #9 #8), black on yellow town signs.
  DE: { mid: { c: WHITE, dash: [6, 18] }, posts: ['#f2f2ee', '#1e1e1e', 1], sign: ['#111111', '#f2c230', '#111111'] },
  // A steel rail (Furka #2 #8 #0 #7 #3 #5); white on blue town signs.
  CH: { sign: ['#ffffff', '#1d4f91', '#ffffff'] },
  // A granite parapet (Glockner #2 #0 #7 #9), orange snow poles (Kitzhorn #6
  // #3 #2 #8, by its lane, where we draw no posts: it has no edge lines).
  AT: { rail: 'wall', posts: ['#e8742c', '#f2f2ee', 2] },
  // Limestone walls (Vršič #6 #8 #0).
  SI: { rail: 'wall' },
  // A double yellow line (Patios #6 #2 #4 #3), concrete poles with many
  // wires (#4 #8 #3).
  CO: { mid: { c: YELLOW, double: true }, wires: CONCRETE, masts: false },
  // A double yellow line (Chinesa #6 #8), concrete poles with heavy bundles
  // of wires (#0 #8 #9 #6).
  BR: { mid: { c: YELLOW, double: true }, wires: CONCRETE, masts: false },
  // A yellow dashed line (#1), kerbs painted black and white (#9 #6 #2),
  // poles with wires.
  RW: { mid: { c: YELLOW, dash: [3, 12] }, kerb: ['#2a2a2a', '#f0f0ea'], wires: CONCRETE, masts: false },
  // A yellow line along the edges (Chapman #7 #4 #6 #2 #0), stone walls on
  // the sea side (#8 #0 #4).
  ZA: { edge: YELLOW, rail: 'wall', left: true },
  // An orange line, white tube railings (Azami #3 #8 #0 #6, #7 #5 #9),
  // orange and white posts (#9 #1), poles with wires (#6 #5).
  JP: { mid: { c: '#e8892e' }, rail: '#e4e6e2', posts: ['#f2f2ee', '#e8892e', 1], wires: '#8f8a80', left: true },
  // White dashes down the middle (Willunga #1 #2 #3 #5 #8 #9; a double line
  // only in a bend, #4), white posts with red reflectors (#4 #2 #3).
  AU: { posts: ['#f2f2ee', '#c43c32', 1], masts: false, left: true },
  // White dashes down the middle (Crown #0 #2 #5 #7 #8 #9; a yellow line no
  // one may cross beside them only in a bend, #4), white posts with red tops
  // (#0 #4 #5 #9).
  NZ: { posts: ['#f2f2ee', '#c43c32', 1], masts: false, left: true },
  // A double yellow line (Hawk Hill #3 #0); wooden poles with wires.
  US: { mid: { c: YELLOW, double: true }, wires: WOOD, masts: false },
  // A double yellow line (Mont Royal #6 #4 #9), high concrete kerbs (#3).
  CA: { mid: { c: YELLOW, double: true }, kerb: ['#c9c6be'], masts: false },
};
for (const k in LANDS) LANDS[k] = { ...LAND, ...LANDS[k] };

// The region of a world the server bakes (bake.js, a prototype), from
// its country and its route's highest point: the region routes/worlds.mjs
// gives a route of that country by hand, the second from MOUNTAIN m
// up (the Alps' and Tyrol's passes and Schauinsland lie above it, the Ballon
// d'Alsace and Lavaux below). A country not here: the Netherlands'.
export const MOUNTAIN = 1200;
const STYLES = { NL: 'nl', BE: 'flemish', LU: 'meuse', FR: ['vosges', 'alps'], CH: ['vosges', 'tyrol'], DE: ['mosel', 'tyrol'], AT: 'tyrol',
  SI: 'tyrol', IT: ['med', 'tyrol'], ES: 'med', CO: 'andes', BR: 'rio', ZA: 'cape', RW: 'rwanda', JP: 'japan', AU: 'dry', NZ: 'otago',
  US: 'california', CA: 'america' };
export function styleOf(land, top) {
  const s = [STYLES[land] ?? 'nl'].flat();
  return s[top >= MOUNTAIN && s.length > 1 ? 1 : 0];
}

// The region of a style, the rules of a country: the Netherlands' where
// it is not known.
export const region = style => REGIONS[style] || REGIONS.nl;
export const country = land => LANDS[land] || LANDS.NL;
