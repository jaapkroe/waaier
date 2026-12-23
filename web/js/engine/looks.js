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
  open: { cow: 0.42, sheep: 0.14, horse: 0.07, pig: 0.08 }, farm: { cow: 0.14, pig: 0.08, sheep: 0.08, horse: 0.03 }, heath: { highland: 0.32, sheep: 0.3 },
  orchard: { sheep: 0.35 }, wet: { cow: 0.25 }, park: { sheep: 0.16, deer: 0.14, horse: 0.08 }, forest: { deer: 0.12 }, water: { duck: 0.35, swan: 0.14 },
};
const ALMS = { ...HERDS, open: { brown: 0.42, goat: 0.08, sheep: 0.09, horse: 0.05 }, farm: { brown: 0.15, sheep: 0.08, horse: 0.04 },
  heath: { brown: 0.2, goat: 0.15, sheep: 0.12 }, wet: { brown: 0.2 }, scrub: { goat: 0.14, sheep: 0.1 }, rock: { goat: 0.1 },
  high: [1500, { sheep: 0.18, goat: 0.18, brown: 0.16 }] };
const SOUTH = { ...HERDS, open: { sheep: 0.36, goat: 0.14, donkey: 0.08, horse: 0.04 }, farm: { sheep: 0.14, goat: 0.05, donkey: 0.05 }, heath: { sheep: 0.2, goat: 0.18 },
  wet: { sheep: 0.15 }, scrub: { goat: 0.16, sheep: 0.14 }, rock: { goat: 0.12 } };
const TROPICAL = { open: { cow: 0.36, horse: 0.12, donkey: 0.07 }, farm: { cow: 0.15, donkey: 0.05 }, scrub: { cow: 0.15, goat: 0.12 }, forest: { monkey: 0.12 },
  park: { monkey: 0.12 }, town: { goat: 0.04 }, water: { duck: 0.35 } };

// What a region has unless it says otherwise.
export const BASE = {
  // Colours, as photos of the place show them in the sun by day
  // (docs/world3d.md, "The light"): of the asphalt, a cycle path (red in the
  // Low Countries), the verge, setts and gravel.
  road: '#7e7b71', path: '#8b8781', verge: '#6e6f45', cobble: '#87817a', gravel: '#bfa983',
  // What the map calls paving stones: setts of stone, or clinkers of baked brick.
  paving: 'setts',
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
  // bare: what its bare land is of, where the map has nothing growing: rock, or sand.
  bare: 'rock',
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
  // Beside its roads (world/sides.js): where a hill road is cut into the
  // slope the share of walls of stone and of rock, the rest banks of earth
  // (cut); the stone of its walls, its bare earth; the share of the fields
  // along a road with a ditch (ditches).
  cut: { wall: 0.2, rock: 0.4 }, stone: '#a2a092', soil: '#7c6a50', ditches: 0,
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
const PASTURE = { heath: ['#6a7a38', '#828b46', 1], scrub: ['#6a7a38', '#828b46', 1] };
const CHURCH_HILL = { wall: '#ece6d8', roof: '#4a4f57', spire: 1, copper: 0 };
// The tropics: green all year, dark woods, red earth.
const TROPIC = { grass: ['#6c8038', '#788a42', 0.6], meadow: ['#6c8038', '#788a42', 0.6], forest: ['#364a24', '#46552b', 1], sand: ['#b0714c', '#b29d7c', 1],
  scrub: ['#5b6b33', '#67753b', 1], heath: ['#5b6b33', '#67753b', 1] };
const TROPIC_LEAF = { broad: ['#4c6430', '#567037', '#435828', '#607639'], bush: ['#48602c', '#536a34', '#5b7239'] };
// The dry hills of the New World: golden grass, grey-green leaves.
const DRY = { grass: ['#847852', '#a08f64', 1], meadow: ['#847852', '#a08f64', 1], scrub: ['#6e6c49', '#86805a', 1], forest: ['#4e5331', '#5e6047', 1],
  heath: ['#8a7f56', '#988a61', 1] };
const DRY_LEAF = { broad: ['#5d6146', '#676b4b', '#535740', '#6e7151'], pine: ['#3b482e', '#435135'], bush: ['#5b5f3a', '#656843', '#525635'] };

// The red of a cycle path where they are red, muted: not orange.
export const RED_PATH = '#80574f';

export const REGIONS = {
  // Brick houses of two floors under tiles, behind hedges (Zevenheuvelen #4
  // #9, Mook #5, Cauberg #3); as the style was.
  nl: { ditches: 0.45,
    walls: ['#8f6a52', '#855e4b', '#a07d66', '#7a584a', '#cfc8b8'], roofs: ['#4f4f52', '#915343', '#6d4a3f', '#414245'], path: RED_PATH, cobble: '#75655c', paving: 'clinkers',
    waders: { goose: 0.1, stork: 0.03, heron: 0.05 },
    shapes: ['gabled', 'gabled', 'gabled', 'hipped'], doors: ['#2f4a3a', '#24395a', '#6b2b26', '#2a2a2a', '#f2f0ea', '#7a5a3a'], brickFarms: true, solar: 0.3,
    wall: 'brick', front: BRICKS, bare: 'sand', trees: LOW, pollards: true },
  // Zeeland: Dutch, by the sea; its scrub is dune grass and buckthorn, its
  // bare ground sand; pines on the dunes (as the style was; no photos).
  coast: { ditches: 0.45, walls: ['#8f6a52', '#855e4b', '#a07d66', '#7a584a', '#cfc8b8'], roofs: ['#4f4f52', '#915343', '#6d4a3f', '#414245'], path: RED_PATH,
    cobble: '#75655c', paving: 'clinkers',
    shapes: ['gabled', 'gabled', 'gabled', 'hipped'], doors: ['#2f4a3a', '#24395a', '#6b2b26', '#2a2a2a', '#f2f0ea', '#7a5a3a'], brickFarms: true, solar: 0.3,
    wall: 'brick', front: BRICKS, pollards: true,
    bare: 'sand', ground: { heath: ['#656b3c', '#7f7c50', 1], scrub: ['#5f6638', '#7a784c', 1], sand: ['#beb08a', '#c8bc99', 1] },
    trees: { ...LOW, forest: { pine: 0.5, birch: 0.1, broad: 0.4 }, map: { poplar: 0.35, broad: 0.65 } },
    waders: { goose: 0.14, heron: 0.05 },
    herds: { ...HERDS, open: { sheep: 0.4, cow: 0.2, horse: 0.06 }, heath: { highland: 0.22, sheep: 0.2, horse: 0.12 }, scrub: { sheep: 0.2, horse: 0.12 },
      sand: { gull: 0.4 }, water: { gull: 0.25, duck: 0.12, swan: 0.05 } } },
  // South Limburg: marl and brick, fruit trees in the fields (Cauberg #3).
  marl: { walls: ['#e6d5a2', '#dccb93', '#efe3bd', '#d9c48a', '#ae8573'], road: '#85847f', roofs: ['#47494c', '#4f4f52', '#6b4f44'], path: RED_PATH,
    cobble: '#75655c', paving: 'clinkers',
    waders: { heron: 0.03 },
    doors: ['#2f4a3a', '#24395a', '#6b2b26', '#7a5a3a'], brickFarms: true, solar: 0.3, wall: '#d9c99a',
    front: ['stone', 'stone', 'stone', 'stone', 'brick'],
    church: { wall: '#e3d3a0', roof: '#4f5560', spire: 0.65, copper: 0.3 }, trees: { ...LOW, open: { fruit: 0.3, broad: 0.7 } }, pollards: true },
  // Flanders and the north of France: dark red brick, red pantiles and grey
  // slate, setts of grey-brown stone (Kwaremont #8, Arenberg).
  flemish: { ditches: 0.5, walls: ['#7d5846', '#87664b', '#6e4a3e', '#93705a', '#d8d1c2'], roofs: ['#834737', '#4f4f52', '#713e32', '#414245'], path: RED_PATH, verge: '#6b6e42',
    waders: { goose: 0.08, heron: 0.04 },
    cobble: '#84766a', brickFarms: true, front: BRICKS, trees: LOW, pollards: true },
  // The Meuse: terraces of grey stone and brick, two and three floors, under
  // blue-grey slate (Huy #4 #5 #1 #2).
  meuse: { walls: ['#b9b2a4', '#a8a194', '#c7bfae', '#9d968a', '#e2dbcc'], road: '#726e6a', roofs: ['#434447', '#4c4d50', '#3c3d3f'], path: RED_PATH, verge: '#6b6e42',
    cobble: '#7f786c', floors: [2, 2, 3], doors: ['#4a3a2e', '#2f3a45', '#5a2e2a', '#3f4a3a'], frame: '#e8e4da', roofing: 'slate',
    front: ['stone', 'stone', 'stone', 'stone', 'plaster'],
    church: { wall: '#b3ab9c', roof: '#4f5560', spire: 0.65, copper: 0.3 }, trees: { ...LOW, rest: { birch: 0.1, broad: 0.9 } } },
  // The Moselle: half-timbering, white between dark beams, under slate
  // (Mosel #0 #9: slate-and-stone villas).
  mosel: { walls: ['#f0ebe0', '#e8dfcc', '#e3d6bf', '#d9c9ad', '#c8b8a0'], road: '#6a6b69', roofs: ['#393a3d', '#404144', '#343537'], path: RED_PATH, verge: '#6b6e42',
    cobble: '#7f786c', frame: '#ece8de', doors: ['#4a3a2e', '#2f4a3a', '#6b2b26'], timber: '#4a3426', roofing: 'slate',
    church: { wall: '#ece6d8', roof: '#4f5560', spire: 0.65, copper: 0.3 }, trees: { ...LOW, rest: { birch: 0.1, broad: 0.9 } },
    waders: { heron: 0.03, stork: 0.02 },
    herds: { ...HERDS, open: { brown: 0.3, sheep: 0.2, horse: 0.08, goat: 0.06 } } },
  // The Vosges and Vaud: pale render, red-brown tiles, shutters, firs up high
  // (Ballon #2, Lavaux #3 #6).
  vosges: { cut: { wall: 0.1, rock: 0.15 },
    walls: ['#eee5d3', '#e7d6bb', '#f3ecdc', '#dcc7a6', '#e6d3c3'], roofs: ['#7d493b', '#6f4036', '#6f5a51', '#525354'], road: '#7d7a76', verge: '#6e6f46',
    cobble: '#8f8b84', hill: true, shapes: ['gabled', 'gabled', 'hipped'], frame: '#ece8de', doors: ['#6b4a32', '#3f5f4a', '#5c6b7a'],
    shutters: ['#5f7f5a', '#7d8fa3', '#8a5a3c', '#b9b29d', '#6d8a99'], brickFarms: true, fence: '#7a5a3c', church: CHURCH_HILL, ground: PASTURE,
    trees: { high: [1050, { fir: 1 }], rest: { fir: 0.5, broad: 0.5 }, map: { fir: 0.3, broad: 0.7 } },
    waders: { stork: 0.05 },
    herds: { ...ALMS, open: { cow: 0.34, brown: 0.14, goat: 0.08, sheep: 0.08 } } },
  // The French Alps: render, grey roofs, shutters and wooden balconies (Alpe
  // #9 #7 #0); as the style was.
  alps: { cut: { wall: 0.55, rock: 0.3 },
    walls: ['#efe8da', '#e5dccb', '#d9cbb2', '#f4efe4', '#c9b79a'], roofs: ['#525354', '#5e5f61', '#80664f'], road: '#9b9691', verge: '#706e48', cobble: '#8f8b84',
    hill: true, frame: '#e8e2d4', doors: ['#6b4a32', '#5a3d2a'], shutters: ['#7a5232', '#5f7f5a', '#8b3a2f'], balcony: '#7a5232', fence: '#7a5a3c', roofing: 'slate',
    church: CHURCH_HILL, ground: PASTURE, trees: { high: [1500, { fir: 1 }], rest: { fir: 0.55, broad: 0.45 }, map: { fir: 0.3, broad: 0.7 } },
    raptor: 'eagle',
    herds: ALMS },
  // Tyrol, Switzerland, Slovenia, the Black Forest: white render below and
  // dark wood above, low wide roofs far out (Furka #6, Glockner #8,
  // Schauinsland #1 #5: the wood was the whole wall and read as brick).
  tyrol: { cut: { wall: 0.35, rock: 0.35 },
    walls: ['#f1ece2', '#e9e2d4', '#f4f0e8', '#ebe4d6'], roofs: ['#505153', '#6e5546', '#464649', '#685344'], road: '#94918b', verge: '#706e48',
    hill: true, shapes: ['gabled', 'gabled', 'hipped'], pitch: 28, eaves: 1, upper: ['#8a6448', '#7a5638', '#6b4a30'], frame: '#e8e2d4',
    doors: ['#6b4a32', '#5a3d2a'], shutters: ['#3f6a3f', '#8b3a2f', '#6b4a32'], balcony: '#6b4a30', church: CHURCH_HILL, ground: PASTURE,
    trees: { high: [1300, { fir: 1 }], rest: { fir: 0.65, broad: 0.35 }, map: { fir: 0.3, broad: 0.7 } },
    raptor: 'eagle',
    herds: ALMS },
  // Provence and Tuscany: stone and render in ochre and cream under low
  // terracotta roofs, pale limestone, garrigue, holm oaks and pines,
  // cypresses (Ventoux #6 #0 #9 #1, #7; Strade: no photos).
  med: { cut: { wall: 0.15, rock: 0.45 }, stone: '#b5ab92', soil: '#a08a66',
    dry: true, walls: ['#e8d9b8', '#d9c39a', '#cdb48a', '#efe4cc', '#c9a77c'], roofs: ['#966047', '#885640', '#a27256', '#7e4f3c'], road: '#8a827a', verge: '#857a5a',
    cobble: '#8c8478', gravel: '#ddd3bd', hill: true, shapes: ['gabled', 'gabled', 'hipped'], pitch: 22, frame: '#e9e2d3', doors: ['#6b4a32', '#5a3d2a', '#3f5f4a', '#4f6f86'],
    shutters: ['#5f7f5a', '#7a5232', '#6d8a99', '#8a9a7a', '#a8b6b0'], church: { ...CHURCH_HILL, wall: '#ddcfb0' },
    ground: { rock: ['#b0a998', '#c0b9a9', 1], scrub: ['#6f7748', '#8b8355', 1], heath: ['#6f7748', '#8b8355', 1], sand: ['#c6b78f', '#c6b78f', 0] },
    leaf: { broad: ['#42562b', '#4a5d30', '#3c4e27'], pine: ['#40512c', '#485a31'], poplar: ['#2b3c22', '#304226'], fruit: ['#6d7547', '#777f50'] },
    trees: { high: [1300, { fir: 0.6, broad: 0.4 }], orchard: { fruit: 1 }, forest: { pine: 0.45, broad: 0.55 }, rest: { poplar: 0.3, broad: 0.7 },
      map: { poplar: 0.3, broad: 0.7 } },
    raptor: 'eagle', waders: { stork: 0.02 },
    herds: SOUTH },
  // Mallorca: grey karst everywhere, low grey-green garrigue with tussocks
  // and sparse pines, dry-stone walls (Calobra #2 #7 #0 #8 #1 #3, #9 #4 #6,
  // #5); houses of stone under low tiles (few by the road; not seen near).
  mallorca: { cut: { wall: 0.1, rock: 0.85 }, stone: '#aaa794', soil: '#9a7c5c',
    dry: true, walls: ['#c9b79a', '#b8a78a', '#d9cbb2', '#e8dcc0'], roofs: ['#966047', '#885640', '#7e4f3c'], road: '#9f9b91', verge: '#827b58', cobble: '#8c8478',
    gravel: '#d6d0c2', hill: true, shapes: ['gabled', 'hipped', 'flat'], pitch: 20, frame: '#e9e2d3', doors: ['#6b4a32', '#3f5f4a', '#4f6f86'],
    shutters: ['#5f7f5a', '#7a5232', '#8a9a7a'], church: { ...CHURCH_HILL, wall: '#c9b79a' },
    ground: { rock: ['#a4a294', '#b7b8a9', 1], scrub: ['#69734a', '#988f60', 1], heath: ['#69734a', '#988f60', 1], grass: ['#8b8751', '#a1965f', 0.6],
      meadow: ['#8b8751', '#a1965f', 0.6], forest: ['#59592f', '#7c7647', 1] },
    leaf: { broad: ['#41502d', '#495731'], pine: ['#40512c', '#485a31'], bush: ['#585f3b', '#626744', '#6c724c'] },
    trees: { orchard: { fruit: 1 }, forest: { pine: 0.6, broad: 0.4 }, scrub: { bush: 0.6, pine: 0.25, broad: 0.15 }, rest: { pine: 0.3, broad: 0.4, bush: 0.3 },
      map: { pine: 0.4, broad: 0.6 } },
    raptor: 'vulture',
    herds: { ...SOUTH, open: { sheep: 0.38, goat: 0.16, donkey: 0.08 }, scrub: { goat: 0.22, sheep: 0.1 }, forest: { goat: 0.08 } } },
  // Asturias, the green north of Spain: its one photo (#0, from the top)
  // shows green hills and woods, no cypresses. The houses as the
  // Mediterranean's, not seen.
  asturias: { cut: { wall: 0.1, rock: 0.45 },
    walls: ['#e8d9b8', '#efe4cc', '#d9c39a', '#c9b79a'], roofs: ['#885640', '#7e4f3c', '#966047'], road: '#7d7c78', verge: '#727f46', cobble: '#8c8478',
    hill: true, shapes: ['hipped', 'gabled'], pitch: 25, frame: '#e9e2d3', doors: ['#6b4a32', '#3f5f4a'], church: { ...CHURCH_HILL, wall: '#c9b79a' },
    ground: { ...PASTURE, grass: ['#748a4b', '#7f9354', 0.6], meadow: ['#748a4b', '#7f9354', 0.6] },
    trees: { orchard: { fruit: 1 }, forest: { broad: 0.8, pine: 0.2 }, rest: { broad: 0.85, birch: 0.15 }, map: { broad: 1 } },
    raptor: 'vulture',
    herds: { ...ALMS, open: { brown: 0.42, horse: 0.14, sheep: 0.08 }, scrub: { horse: 0.12, goat: 0.14, brown: 0.08 } } },
  // The Cape: fynbos, low grey-green shrubs (Chapman #1 #4 #9 #7), stone
  // pines (#2), sandstone (#3 #8 #0); white houses under grey roofs (Hout
  // Bay; not seen near).
  cape: { cut: { wall: 0.05, rock: 0.85 }, stone: '#b0a084', soil: '#a88058',
    dry: true, walls: ['#f2eee4', '#ece5d4', '#e3d6b8', '#c9a77c'], road: '#72726d', roofs: ['#515355', '#616264', '#393a3d', '#885640'], verge: '#8a825b',
    hill: true, shapes: ['hipped', 'gabled', 'flat'], pitch: 25, eaves: 0.5, church: { wall: '#ece6d8', roof: '#4f5560', spire: 0.65, copper: 0 },
    ground: { scrub: ['#6e7049', '#99905d', 1], heath: ['#6e7049', '#99905d', 1], rock: ['#a98d67', '#bda478', 1] },
    leaf: { pine: ['#37462c', '#3f4f31'], bush: ['#585f38', '#616740', '#515834'] },
    trees: { forest: { pine: 0.7, broad: 0.3 }, scrub: { bush: 0.7, pine: 0.15, broad: 0.15 }, rest: { pine: 0.4, broad: 0.6 }, map: { pine: 0.4, broad: 0.6 } },
    raptor: 'eagle',
    herds: { ...HERDS, open: { cow: 0.25, horse: 0.14 }, scrub: { monkey: 0.2 }, heath: { monkey: 0.2 }, rock: { monkey: 0.18 }, forest: { monkey: 0.08 },
      sand: { gull: 0.4 }, water: { gull: 0.3 } } },
  // Bogotá's hills: orange-red brick terraces and walls (Patios #6), low shops
  // under flat and iron roofs (#8 #0 #4); pines and gum trees in the woods.
  andes: { cut: { wall: 0.25, rock: 0.1 }, soil: '#a1704c',
    walls: ['#a8573f', '#b5694a', '#9c4f3a', '#e8d3a8', '#efe6cf'], road: '#9c9891', roofs: ['#7d7f81', '#925c44', '#6f7173', '#84523f'], verge: '#6c7a3d',
    front: ['brick', 'brick', 'brick', 'plaster', 'plaster'], roofing: [null, 'roof_tiles', null, 'roof_tiles'],
    cobble: '#7d776c', gravel: '#c49a78', hill: true, floors: [2, 2, 3, 1], shapes: ['flat', 'flat', 'gabled', 'skillion'], pitch: 20, eaves: 0.4,
    frame: '#ece8de', doors: ['#6b4a32', '#3f6a5a', '#4f6f86', '#8a3a2f'], church: { wall: '#ece6d8', roof: '#4f5560', spire: 0.65, copper: 0 },
    ground: TROPIC, leaf: TROPIC_LEAF, trees: { orchard: { fruit: 1 }, forest: { pine: 0.4, broad: 0.6 }, rest: { broad: 1 }, map: { broad: 1 } },
    raptor: 'vulture',
    herds: TROPICAL },
  // Rio: render in pale colours over two floors, flat and low tiled roofs
  // (Chinesa #9 #8), high walls along the street (#5 #3 #2 #0), giant
  // broadleaf trees over the road (#4 #3 #2 #7).
  rio: { cut: { wall: 0.45, rock: 0.25 }, soil: '#94603f',
    walls: ['#e8d3a8', '#f0d9c9', '#efe6cf', '#d9e2d4', '#c9c6be'], road: '#878a83', roofs: ['#925c44', '#84523f', '#9a9a94', '#7d7f81'], verge: '#6c7a3d',
    roofing: ['roof_tiles', 'roof_tiles', null, null],
    cobble: '#7d776c', gravel: '#c49a78', hill: true, floors: [2, 2, 1, 3], shapes: ['hipped', 'flat', 'flat', 'gabled'], pitch: 20, eaves: 0.5, frame: '#ece8de',
    doors: ['#6b4a32', '#3f6a5a', '#4f6f86', '#8a3a2f'], wall: '#c9c6be', church: { wall: '#ece6d8', roof: '#4f5560', spire: 0.65, copper: 0 },
    ground: TROPIC, leaf: TROPIC_LEAF, trees: { orchard: { fruit: 1 }, rest: { broad: 1 }, map: { broad: 1 } },
    raptor: 'vulture',
    herds: TROPICAL },
  // Kigali: rows of low shops and houses of one floor under hipped iron
  // roofs far out (#7 #2 #4), a few blocks of four or five (#0 #8); red earth
  // (#7 #4); casuarina and gum trees (#9 #6 #3).
  rwanda: { cut: { wall: 0.3, rock: 0 }, soil: '#a5623f',
    walls: ['#efe6cf', '#e8d3a8', '#d9b98a', '#9c5a48', '#c9c6be'], road: '#96917f', roofs: ['#7d7f81', '#6f7173', '#735446', '#80453e'], verge: '#927b5b',
    front: ['plaster', 'plaster', 'plaster', 'brick', 'plaster'], roofing: [null, null, 'roof_tiles', 'roof_tiles'],
    cobble: '#7d776c', gravel: '#c49a78', hill: true, floors: [1, 1, 1, 1, 2], shapes: ['hipped', 'hipped', 'hipped', 'flat', 'skillion'], pitch: 17, eaves: 0.7,
    frame: '#ece8de', doors: ['#6b4a32', '#3f6a5a', '#4f6f86', '#8a3a2f'], wall: '#5e5a56',
    ground: { ...TROPIC, town: ['#8f8655', '#b09a78', 1], sand: ['#a9694a', '#b29374', 1] }, leaf: TROPIC_LEAF,
    trees: { orchard: { fruit: 1 }, rest: { broad: 0.75, poplar: 0.25 }, map: { broad: 0.75, poplar: 0.25 } },
    raptor: 'eagle', waders: { stork: 0.04 },
    herds: { ...TROPICAL, open: { longhorn: 0.34, goat: 0.2 }, farm: { goat: 0.15, longhorn: 0.1 }, scrub: { goat: 0.2, longhorn: 0.1 }, town: { goat: 0.12 } } },
  // Japan: siding and dark wood over two floors under low hipped roofs of
  // grey-blue tile and iron, far out (Azami #8 #0: the brown walls read as
  // brick, gone); cedar woods; no churches.
  japan: { cut: { wall: 0.5, rock: 0.1 }, stone: '#a3a39a',
    walls: ['#ece9e2', '#d2cec6', '#e4e0d6', '#c9c4ba'], road: '#74736a', roofs: ['#3e4652', '#4b5563', '#5a4a42', '#2f3640', '#5b453a'], verge: '#6f7746',
    hill: true, floors: [2, 2, 2, 1], shapes: ['hipped', 'hipped', 'gabled'], pitch: 24, eaves: 0.6, frame: '#a4a9ad', doors: ['#5a4a3a', '#3f4a52', '#7a6a55'],
    church: null, ground: { ...PASTURE, rock: ['#554d47', '#655c52', 1] },
    trees: { high: [1800, { fir: 1 }], orchard: { fruit: 1 }, forest: { fir: 0.55, broad: 0.45 }, rest: { broad: 1 }, map: { broad: 1 } },
    waders: { heron: 0.05 },
    herds: { ...HERDS, open: { cow: 0.2, deer: 0.18, horse: 0.05 }, heath: { deer: 0.15 }, forest: { deer: 0.1, monkey: 0.06 }, scrub: { deer: 0.15 } } },
  // South Australia: weatherboard and sandstone under iron, golden grass,
  // grey-green gum trees (Willunga #4 #2 #9 #3 #8); as the style was.
  dry: { cut: { wall: 0.05, rock: 0.5 }, stone: '#b3a78c', soil: '#a3855c',
    dry: true, walls: ['#ece5d4', '#dccaa8', '#9d6a5a', '#f2eee4', '#c9b08a'], road: '#8a8983', roofs: ['#7e8082', '#8f9192', '#636664', '#643d36', '#515355'],
    front: ['plaster', 'stone', 'brick', 'plaster', 'stone'], roofing: [null, null, null, 'roof_tiles', null],
    verge: '#877c58', gravel: '#cdb98f', hill: true, ground: DRY, leaf: DRY_LEAF,
    trees: { orchard: { fruit: 1 }, forest: { pine: 0.3, broad: 0.7 }, rest: { poplar: 0.2, broad: 0.8 }, map: { broad: 1 } },
    raptor: 'eagle',
    herds: { ...HERDS, open: { kangaroo: 0.24, sheep: 0.24, cow: 0.08, horse: 0.05 }, farm: { kangaroo: 0.12, sheep: 0.14 }, scrub: { kangaroo: 0.25 },
      forest: { kangaroo: 0.12 } } },
  // Otago: tussock (Crown #2 #7 #4), schist (#6 #9 #0 #5 #8), no poplars on
  // the open slopes (#2 #7 #9 #3); houses of one floor under iron (few; not
  // seen near).
  otago: { cut: { wall: 0, rock: 0.55 }, soil: '#9b8660',
    dry: true, walls: ['#f2eee4', '#ece5d4', '#dccaa8', '#9a9184'], road: '#989c9d', roofs: ['#7e8082', '#636664', '#643d36', '#515355'], verge: '#877e5a',
    roofing: [null, null, 'roof_tiles', null], gravel: '#c4b496', hill: true, floors: [1, 1, 2], shapes: ['gabled', 'gabled', 'hipped'], pitch: 25,
    ground: { ...DRY, grass: ['#978c62', '#ab9d74', 0.6], meadow: ['#978c62', '#ab9d74', 0.6], scrub: ['#857b55', '#958a61', 1], rock: ['#817b6e', '#90897c', 1] },
    leaf: DRY_LEAF, trees: { forest: { pine: 0.6, fir: 0.2, broad: 0.2 }, rest: { broad: 0.7, pine: 0.3 }, map: { broad: 0.7, poplar: 0.3 } },
    herds: { ...HERDS, open: { sheep: 0.42, cow: 0.1, deer: 0.06 }, scrub: { sheep: 0.25 }, heath: { sheep: 0.25 }, rock: { sheep: 0.08 } } },
  // The Marin Headlands: golden grass and grey-green coastal scrub, groves of
  // pine, cypress and gum (Hawk Hill); white walls under tile and iron (the
  // forts; not seen near).
  california: { cut: { wall: 0, rock: 0.6 }, soil: '#8f6a4e',
    dry: true, walls: ['#f2eee4', '#ece5d4', '#e3d6b8', '#c9b08a'], road: '#848a84', roofs: ['#885241', '#7d493b', '#7e8082', '#515355'], verge: '#847a56',
    roofing: ['roof_tiles', 'roof_tiles', null, null],
    gravel: '#cdb98f', hill: true, floors: [2, 1, 2], shapes: ['hipped', 'gabled', 'flat'], pitch: 25, ground: DRY, leaf: DRY_LEAF,
    trees: { forest: { pine: 0.5, broad: 0.5 }, rest: { broad: 0.8, pine: 0.2 }, map: { broad: 0.8, pine: 0.2 } },
    raptor: 'vulture',
    herds: { ...HERDS, open: { cow: 0.22, deer: 0.2, horse: 0.06 }, scrub: { deer: 0.2 }, heath: { deer: 0.18 }, sand: { gull: 0.4 }, water: { gull: 0.3 } } },
  // Montréal: walk-ups of brick and grey stone, two and three floors under
  // flat roofs (Mont Royal #8 #9 #3; the map's median is 3 floors);
  // maples, oaks, some birch and pine.
  america: { walls: ['#815246', '#8e5e50', '#73493e', '#c8bfae', '#b8ad9c'], road: '#7d7d79', roofs: ['#414245', '#38393b', '#4f4f52', '#6b4f44'], path: '#8c8f94',
    verge: '#767c47', floors: [3, 2, 3], shapes: ['flat', 'flat', 'flat', 'gabled'], doors: ['#2a2a2a', '#6b2b26', '#24395a', '#2f4a3a'],
    front: ['brick', 'brick', 'brick', 'plaster', 'plaster'],
    trees: { ...LOW, heath: { birch: 0.15, broad: 0.85 }, scrub: { birch: 0.15, broad: 0.85 }, orchard: { birch: 0.15, broad: 0.85 },
      open: { birch: 0.15, broad: 0.85 }, rest: { birch: 0.15, broad: 0.85 } },
    herds: { ...HERDS, open: { cow: 0.2, horse: 0.12, deer: 0.12 }, park: { deer: 0.15 }, forest: { deer: 0.1 } } },
};
for (const k in REGIONS) REGIONS[k] = { ...BASE, ...REGIONS[k] };

// The rules of a country's roads. mid: the line down the middle of its
// roads, {c: its colour, dash: [m of line, in every m] or none (solid),
// double: two}; a path has PATH's in every country;
// edge: the colour of the lines along the edges, edgeIn: how far in from the asphalt's edge they lie, m; rail: where the land falls
// away beside a mountain road, 'wall' a low stone wall, else a steel rail of
// this colour (tubes: of two tubes); posts: a post at the edge every 50 m beside a road with
// edge lines, [colour, its band, m high], or none; lamp: 'arm' a grey mast
// with its head out over the road, 'lantern' an old-fashioned one; sign: the
// town sign [rim, field, letters, in capitals]; kerb: a kerb along our road
// in town, [colour] or [two colours by turns], or none; wires: poles with
// wires along our road in town, the poles' colour, or none; masts: a
// railway under wires; stop: the bus stop's sign; left: one keeps left.
// The rhythm of a dashed line is the country's rule as we know it, not
// measured from the photos; 3 in every 12 m where we know of none.
const WHITE = '#dcdcd4', YELLOW = '#d2a13d', STEEL = '#9d9f9d', WOOD = '#7a5a3c', CONCRETE = '#a8a6a0';
const SIGN = ['#111111', '#ffffff', '#111111'];
const LAND = { mid: { c: WHITE, dash: [3, 12] }, edge: WHITE, edgeIn: 0.18, rail: STEEL, tubes: false, posts: null, lamp: 'arm', sign: SIGN, kerb: null, wires: null,
  masts: true, stop: '#e3c23a', left: false };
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
  FR: { mid: { c: WHITE, dash: [3, 13] }, edgeIn: 0.55, rail: 'wall', lamp: 'lantern', sign: ['#c8102e', '#ffffff', '#111111', true], stop: '#2d5d8a' },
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
  JP: { mid: { c: '#c88148' }, rail: '#e4e6e2', tubes: true, posts: ['#f2f2ee', '#e8892e', 1], wires: '#8f8a80', left: true },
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
