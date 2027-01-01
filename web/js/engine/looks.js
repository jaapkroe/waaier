// How a place looks, in two tables (docs/world3d.md, "Region and country"):
// REGIONS, by the world's style (routes/<id>.json names the one of its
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
import { LEFT, LIKE, SPOKEN } from './countries.js';

// Who grazes where, as a rider knows a region by it: the Posbank's Highland
// cattle and heath sheep graze there (Natuurmonumenten); the rest is general
// knowledge, not looked up place by place.
export const HERDS = {
  open: { cow: 0.42, sheep: 0.14, horse: 0.07, pig: 0.08 }, farm: { cow: 0.14, pig: 0.08, sheep: 0.08, horse: 0.03 }, heath: { highland: 0.32, sheep: 0.3 },
  orchard: { sheep: 0.35 }, wet: { cow: 0.25 }, park: { sheep: 0.16, deer: 0.14, horse: 0.08 }, forest: { deer: 0.12 }, water: { duck: 0.35, swan: 0.14 },
};
// In a great city nothing grazes: ducks and swans on its water.
const CITY_HERDS = { water: HERDS.water };
const ALMS = { ...HERDS, open: { brown: 0.42, goat: 0.08, sheep: 0.09, horse: 0.05 }, farm: { brown: 0.15, sheep: 0.08, horse: 0.04 },
  heath: { brown: 0.2, goat: 0.15, sheep: 0.12 }, wet: { brown: 0.2 }, scrub: { goat: 0.14, sheep: 0.1 }, rock: { goat: 0.1 },
  high: [1500, { sheep: 0.18, goat: 0.18, brown: 0.16, marmot: 0.03 }] };
const SOUTH = { ...HERDS, open: { sheep: 0.36, goat: 0.14, donkey: 0.08, horse: 0.04 }, farm: { sheep: 0.14, goat: 0.05, donkey: 0.05 }, heath: { sheep: 0.2, goat: 0.18 },
  wet: { sheep: 0.15 }, scrub: { goat: 0.16, sheep: 0.14 }, rock: { goat: 0.12 } };
export const TROPICAL = { open: { cow: 0.36, horse: 0.12, donkey: 0.07 }, farm: { cow: 0.15, donkey: 0.05 }, scrub: { cow: 0.15, goat: 0.12 }, forest: { monkey: 0.12 },
  park: { monkey: 0.12 }, town: { goat: 0.04 }, water: { duck: 0.35 } };

// What a region has unless it says otherwise.
export const BASE = {
  // Colours, as photos of the place show them in the sun by day
  // (docs/world3d.md, "The light"): of the asphalt, a cycle path (red in the
  // Low Countries), the verge, setts, gravel and a road of earth.
  road: '#7e7b71', path: '#8b8781', verge: '#6e6f45', cobble: '#87817a', gravel: '#bfa983', dirt: '#a8916d',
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
  floors: [2], shapes: ['gabled'], pitch: 40, eaves: 0.3, upper: null, uppers: 0.5,
  // How its houses are built (house.js). row: how wide its homes in a row
  // are, m, from and to, so that a longer house on the map is a few of them
  // (null: one long house); alike: the homes of a row are the same.
  row: null, alike: false,
  // Its roof: how far it hangs over its gables and how thick it is, m, the
  // colour of its boards (one of trim) and of what one sees from below
  // (under; null: trim's); its gutters; how high the wall round a flat one is,
  // and whether over the street that has a cornice.
  barge: 0.25, thick: 0.17, trim: ['#d8d2c4', '#5f4a38'], under: null, gutter: ['#8a9196'], parapet: 0.45, cornice: false,
  // The foot of its walls: colours, m high, of one of FRONTS.
  plinth: ['#6f6a63'], foot: 0.4, footOf: null,
  // On its walls: the share of its houses with courses of pale stone in them, and of what colour; and of those with a moulding under the eaves along the street.
  courses: 0, courseOf: '#cfc4a8', frieze: 0,
  // Its windows: one every bay m, [wide, high], or downstairs one so wide (wide);
  // what they are (fittings.js's OPENINGS), what lies round them (SURROUNDS)
  // and how wide that is, how deep they lie; the share of houses with their shutters.
  bay: 2.7, window: [1.05, 1.45], wide: 0, panes: ['pair'], round: ['plain'], band: 0, deep: 0.13, shuts: 0.75,
  // The share of houses with balconies (of balcony's colour, their railing one
  // of fittings.js's STUFFS), flowers at the windows, a lid over the door (a
  // small roof where porchOf says so), a light over it, a door of boards, a bay window.
  balconies: 0, railing: 'planks', flowers: 0, porch: 0.2, porchOf: 'lid', toplight: 0.4, boarded: 0, oriels: 0,
  // On its roof: the share with dormers (their cheeks' colour, or the
  // trim's), chimneys (of brick, or a colour), windows in it.
  dormers: 0.25, dormer: null, chimneys: 0.7, chimney: 'brick', skylights: 0.25,
  // In town the share of the fronts on the street that are shops; what they
  // are painted (null: as the houses); stalls: doors of iron, under a roof over the path.
  shops: 0.1, shopWalls: null, stalls: false,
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
  // garden: what stands round the one before a house, one of these: [hedge, wall, a fence of one of STUFFS or white pickets, how high, m], or null: open. yards:
  // whether in town the ground before the others is paved up to the street (earth, where not).
  garden: [['hedge', 1], ['wall', 0.8], ['planks', 1], null], yards: true, brickFarms: false, solar: 0, wall: '#b9b3a7', fence: '#4d5a52',
    church: { wall: 'brick', roof: '#4f5560', spire: 0.65, copper: 0.3 },
  // gables: the fronts its houses in a row have on the street, their ridges square to it, each one of house.js's GABLES (null: as their roofs end).
  gables: null,
  // old: up to so high, m, a building in its streets is an old house, however large and whatever the map calls it: rows of tall windows, shops along the
  // street, its region's roof all round; higher, and where this is 0, a block of flats or an office. Of a region itself, and not only of its inner,
  // it is a great city: its woods are parks (heights.js's settleTowns). balconyOn: the floors that have its balconies (null: all).
  old: 0, balconyOn: null,
  // inner: what is otherwise in the heart of its towns, where the houses stand wall to wall (heights.js's heartOf); null: nothing.
  inner: null,
  // towers: whether the height map of its land has the roofs of its cities in it, as hills (world/bared.js).
  towers: false,
  // bare: what its bare land is of, where the map has nothing growing: rock, sand, or what grew there and was cut.
  bare: 'rock',
  // ground: the colours of a class of land where they differ from
  // scenery.js's ([two colours mixed by noise, how much]); leaf: of a kind
  // of tree, kept all year. trees: what grows on a class of land, kinds and
  // their shares (`rest`: on any other; `map`: a tree the map has, `shore`: one of those by the sea; `high`: from
  // that height up, on all of it, [m, kinds, how many of the usual], the next
  // belt over the last; no kinds: over the tree line); rows: trees in a row
  // along a road through open land, so much of it, of these kinds, so far
  // apart (m); pollards: willows along the ditches; dry: summers too dry for
  // ferns along the road; thicket: its scrub and heath stand as close as a wood along the road, higher than a rider; dunes: its scrub is
  // dune grass, with few bushes. Which: the photos and films of the routes.
  ground: {}, leaf: {}, rows: null, pollards: false, dry: false, thicket: false, dunes: false,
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

// The Low Countries' trees: oak and beech in the woods and along the roads,
// pine and birch on the heath, willows by the water.
export const LOW = {
  heath: { birch: 0.4, pine: 0.3, oak: 0.3 }, orchard: { fruit: 1 }, wet: { willow: 0.5, birch: 0.3, broad: 0.2 }, scrub: { bush: 0.6, birch: 0.2, oak: 0.2 },
  forest: { oak: 0.33, beech: 0.3, birch: 0.16, broad: 0.13, pine: 0.05, larch: 0.03 }, open: { oak: 0.4, broad: 0.4, poplar: 0.08, willow: 0.12 },
  rest: { broad: 0.72, birch: 0.12, beech: 0.08, oak: 0.08 }, map: { broad: 0.65, oak: 0.35 },
};
// Of the woods on the sand of the Veluwe, Drenthe and by Groesbeek a third is pine (veluwe #1233 #11101 #23436 #25286, veluwezoom #21526, groesbeek #9512).
const PINEWOODS = { pine: 0.32, oak: 0.25, beech: 0.17, birch: 0.14, broad: 0.06, larch: 0.06 };
// Along half of the roads through open land there (drenthe #4884 #14653, heuvelland #4378, amstel #700 #1000, oosterschelde #35000).
const LANES = [0.5, { oak: 0.5, broad: 0.35, beech: 0.15 }, 9];
// The Alps' belts: broad trees in the valley, then spruce, larch among it up
// to the tree line, then dwarf pine as high as a man, then nothing.
const ALPINE = {
  forest: { spruce: 0.4, beech: 0.25, broad: 0.25, birch: 0.1 }, open: { broad: 0.6, fruit: 0.25, birch: 0.15 }, scrub: { bush: 0.85, birch: 0.15 },
  rest: { broad: 0.7, birch: 0.15, fir: 0.15 }, map: { broad: 0.8, birch: 0.2 },
  high: [[950, { spruce: 0.7, larch: 0.1, beech: 0.12, broad: 0.08 }], [1500, { spruce: 0.5, larch: 0.5 }], [1880, { dwarf: 0.75, larch: 0.25 }, 0.6], [2150, { dwarf: 1 }, 0.25],
    [2350, null]],
};
// The heart of an old Dutch town: homes of a few metres wide and three floors and more, tall windows with
// small panes in white frames, dark brick, high doors, under a gable or a cornice (Amsterdam #6117 #612).
const OLD_TOWN = { courses: 0,
  row: [5.2, 6.8], alike: false, floors: [3, 3, 2], shapes: ['gabled'], pitch: 50, gables: ['cornice', 'cornice', 'neck', 'bell', 'cornice', 'spout', 'step'],
  garden: [null, null], bay: 1.75, window: [1, 1.75], wide: 0, panes: ['bars', 'sash', 'bars', 'cross'], round: ['white sill', 'bricks', 'white sill'], band: 0.16, deep: 0.1,
  trim: ['#e4e0d4', '#dcd7ca'], frame: '#efece2', doors: ['#1f3328', '#23302c', '#2a2a2a', '#5a2a24', '#24395a'], plinth: ['#74777a', '#5c5f62'], foot: 0.8,
  footOf: 'stone', walls: ['#6d4a3d', '#7c5443', '#5d4238', '#86604c', '#c9c2b0'], cornice: true, porch: 0, oriels: 0, toplight: 1, old: 23,
  dormers: 0.35, chimneys: 0.9, skylights: 0.2, solar: 0.08, shops: 0.3 };
// The heart of a town of Flanders, the north of France or on the Meuse: houses of two and three floors wall to wall on the pavement, shops among
// them, and what is large there is as old (ronde #1659, depanne #6562, fleche #21426).
export const OLD_STREETS = { old: 17, floors: [2, 3, 3], garden: [null, null], shops: 0.3 };
// Of a town of Italy, Spain or Portugal, and of the lakes: a floor more (ghisallo #24837, siena #41290).
const OLD_HILL = { old: 20, floors: [3, 4, 3], garden: [null, null], shops: 0.3 };
// Walls of brick, but the pale fifth rendered.
const BRICKS = ['brick', 'brick', 'brick', 'brick', 'plaster'];
// A hill land's: scrub and heath are pasture (no heather in bloom).
export const PASTURE = { heath: ['#6a7a38', '#828b46', 1], scrub: ['#6a7a38', '#828b46', 1] };
const CHURCH_HILL = { wall: '#ece6d8', roof: '#4a4f57', spire: 1, copper: 0 };
// The south's: a low roof of tiles on its tower, no spire.
const CHURCH_SOUTH = { wall: '#e6dfd0', roof: '#9c6a50', roofOf: 'roof_tiles', spire: 0, copper: 0 };
// The tropics: green all year, dark woods, red earth.
const TROPIC = { grass: ['#6c8038', '#788a42', 0.6], meadow: ['#6c8038', '#788a42', 0.6], forest: ['#364a24', '#46552b', 1], sand: ['#b0714c', '#b29d7c', 1],
  scrub: ['#5b6b33', '#67753b', 1], heath: ['#5b6b33', '#67753b', 1] };
// The sea over white coral sand, within a reef.
const LAGOON = ['#1f7f8c', '#4aa7aa', 1];
export const TROPIC_LEAF = { broad: ['#4c6430', '#567037', '#435828', '#607639'], bush: ['#48602c', '#536a34', '#5b7239'] };
// The dry hills of the New World: golden grass, grey-green leaves.
const DRY = { grass: ['#847852', '#a08f64', 1], meadow: ['#847852', '#a08f64', 1], scrub: ['#6e6c49', '#86805a', 1], forest: ['#4e5331', '#5e6047', 1],
  heath: ['#8a7f56', '#988a61', 1] };
export const DRY_LEAF = { broad: ['#5d6146', '#676b4b', '#535740', '#6e7151'], pine: ['#3b482e', '#435135'], bush: ['#5b5f3a', '#656843', '#525635'] };

// The red of a cycle path where they are red, muted: not orange.
export const RED_PATH = '#80574f';

export const REGIONS = {
  // Brick houses of two floors under tiles, behind hedges (Zevenheuvelen #4
  // #9, Mook #5, Cauberg #3); as the style was. Some with courses of pale stone and a moulding under the eaves (Mapillary, Beek, by the church).
  // Pale shell grit and sand on its paths (Mapillary, the Veluwe).
  nl: { gravel: '#cbbda4', dirt: '#c0b29d', courses: 0.3, frieze: 0.5, inner: OLD_TOWN, garden: [['hedge', 0.9], ['hedge', 1.3], ['wall', 0.6], ['hedge', 0.6], null],
    ditches: 0.45,
    row: [5.2, 6.6], alike: true, trim: ['#dcd7ca', '#cfc9ba', '#46564a'], gutter: ['#d5d0c4', '#8a9196'], plinth: ['#5c554f', '#66574d'], footOf: 'brick',
    window: [1.2, 1.4], wide: 2.3, panes: ['cross', 'cross', 'pane', 'pair'], round: ['bricks', 'bricks', 'plain'], band: 0.2, toplight: 0.6, porch: 0.35, oriels: 0.35,
    dormers: 0.4, dormer: '#d5d0c4', chimneys: 0.75, skylights: 0.35, shops: 0.08,
    walls: ['#8f6a52', '#855e4b', '#a07d66', '#7a584a', '#cfc8b8'], roofs: ['#4f4f52', '#915343', '#6d4a3f', '#414245'], path: RED_PATH, cobble: '#75655c', paving: 'clinkers',
    waders: { goose: 0.1, stork: 0.03, heron: 0.05 },
    shapes: ['gabled', 'gabled', 'gabled', 'hipped'], doors: ['#2f4a3a', '#24395a', '#6b2b26', '#2a2a2a', '#f2f0ea', '#7a5a3a'], brickFarms: true, solar: 0.3,
    wall: 'brick', front: BRICKS, bare: 'sand', trees: { ...LOW, forest: PINEWOODS }, rows: LANES, pollards: true },
  // Zeeland: Dutch, by the sea; its scrub is dune grass and buckthorn, and
  // what the map has as bare is old sand grown over with it, but the beaches; pines on the dunes.
  coast: { dunes: true, inner: OLD_TOWN, garden: [['hedge', 0.9], ['hedge', 1.2], ['wall', 0.6], ['planks', 0.9], null],
    ditches: 0.45,
    row: [5.2, 6.6], alike: true, trim: ['#dcd7ca', '#cfc9ba', '#46564a'], gutter: ['#d5d0c4', '#8a9196'], plinth: ['#5c554f', '#66574d'], footOf: 'brick',
    window: [1.2, 1.4], wide: 2.3, panes: ['cross', 'cross', 'pane', 'pair'], round: ['bricks', 'bricks', 'plain'], band: 0.2, toplight: 0.6, porch: 0.35, oriels: 0.35,
    dormers: 0.4, dormer: '#d5d0c4', chimneys: 0.75, skylights: 0.35, shops: 0.08,
    walls: ['#8f6a52', '#855e4b', '#a07d66', '#7a584a', '#cfc8b8'], roofs: ['#4f4f52', '#915343', '#6d4a3f', '#414245'], path: RED_PATH,
    cobble: '#75655c', paving: 'clinkers',
    shapes: ['gabled', 'gabled', 'gabled', 'hipped'], doors: ['#2f4a3a', '#24395a', '#6b2b26', '#2a2a2a', '#f2f0ea', '#7a5a3a'], brickFarms: true, solar: 0.3,
    wall: 'brick', front: BRICKS, pollards: true,
    bare: 'scrub', ground: { heath: ['#656b3c', '#7f7c50', 1], scrub: ['#6f7142', '#8b8556', 1], sand: ['#beb08a', '#c8bc99', 1] },
    trees: { ...LOW, forest: { bush: 0.45, birch: 0.15, broad: 0.3, pine: 0.1 }, open: { bush: 1 }, scrub: { bush: 1 }, heath: { bush: 1 }, rest: { bush: 0.8, broad: 0.2 },
      map: { poplar: 0.2, broad: 0.8 } },
    waders: { goose: 0.14, heron: 0.05 },
    herds: { ...HERDS, open: { sheep: 0.4, cow: 0.2, horse: 0.06 }, heath: { highland: 0.22, sheep: 0.2, horse: 0.12 }, scrub: { sheep: 0.2, horse: 0.12 },
      sand: { gull: 0.4 }, water: { gull: 0.25, duck: 0.12, swan: 0.05 } } },
  // South Limburg: brick as elsewhere, darker, a house in five of yellow marl or rendered white, fruit trees in the fields (Cauberg #3; heuvelland
  // #1459 #10216 #18972 #21891).
  marl: { row: [6, 8], trim: ['#dcd7ca', '#4c5a50'], plinth: ['#4f5c53', '#6f6a63', '#8d8573'], foot: 0.6, window: [1.05, 1.5], panes: ['cross', 'pair', 'bars'],
    round: ['sandstone', 'sandstone', 'white sill'], band: 0.14, toplight: 0.6, dormers: 0.25, chimneys: 0.8, shops: 0.2,
    walls: ['#7a5145', '#6e473c', '#8a6252', '#e0cf9c', '#855a4c', '#e4dfd2', '#74503f', '#92705e'], road: '#85847f', roofs: ['#47494c', '#4f4f52', '#6b4f44'], path: RED_PATH,
    cobble: '#75655c', paving: 'clinkers',
    waders: { heron: 0.03 },
    doors: ['#2f4a3a', '#24395a', '#6b2b26', '#7a5a3a'], brickFarms: true, solar: 0.3, wall: '#d9c99a',
    front: ['brick', 'brick', 'brick', 'stone', 'brick', 'plaster', 'brick', 'brick'],
    church: { wall: '#e3d3a0', roof: '#4f5560', spire: 0.65, copper: 0.3 }, trees: { ...LOW, open: { fruit: 0.3, broad: 0.4, oak: 0.3 } }, rows: LANES, pollards: true },
  // Flanders and the north of France: dark red brick, red pantiles and grey
  // slate, setts of grey stone (velodrome #16102 #27812, ronde #21573); rows of poplars, limes and willows along near half of its roads
  // (depanne #11812 #19687 #22312 #24937, ronde #18254 #31530).
  flemish: { ditches: 0.3, inner: OLD_STREETS,
    row: [5.5, 7.5], trim: ['#d8d2c4', '#5b5f62', '#4a4038'], plinth: ['#5f5b58', '#4e4a48'], foot: 0.5, window: [1.0, 1.55], wide: 1.9, panes: ['pane', 'cross', 'pair'],
    round: ['bricks', 'bluestone', 'plain'], band: 0.18, toplight: 0.6, dormers: 0.2, chimneys: 0.85, shops: 0.12,
    walls: ['#7d5846', '#87664b', '#6e4a3e', '#93705a', '#d8d1c2'], roofs: ['#834737', '#4f4f52', '#713e32', '#414245'], path: RED_PATH, verge: '#6b6e42',
    waders: { goose: 0.08, heron: 0.04 },
    cobble: '#7f7a72', brickFarms: true, front: BRICKS, trees: { ...LOW, forest: { ...LOW.forest, oak: 0.45, pine: 0, larch: 0, beech: 0.26 }, open: { broad: 0.45,
      willow: 0.25, oak: 0.2, poplar: 0.1 } }, rows: [0.45, { broad: 0.4, poplar: 0.4, willow: 0.2 }, 9], pollards: true },
  // The Meuse: terraces of grey stone, red brick and cream render by turns, two and three floors, under
  // blue-grey slate (Huy #4 #5 #1 #2); some with courses of stone (Mapillary, Huy, 50.5185, 5.2390).
  meuse: { inner: OLD_STREETS, courses: 0.3, courseOf: '#a9a89f', frieze: 0.4, row: [5.4, 7.4],
    trim: ['#d8d2c4', '#6a6f73', '#4a4038'], plinth: ['#7d8287', '#73777b'], foot: 0.7, footOf: 'stone', window: [0.95, 1.65],
    panes: ['pair', 'pane', 'bars'],
    round: ['bluestone band', 'bluestone', 'bluestone'], band: 0.16, toplight: 0.95, porch: 0.05, dormers: 0.3, dormer: '#4a4d52', chimneys: 0.9, skylights: 0.2, shops: 0.25,
    walls: ['#a8a194', '#8a5343', '#e2dbcc', '#7c4b3e', '#b3ab9c'], road: '#726e6a', roofs: ['#434447', '#4c4d50', '#3c3d3f'], path: RED_PATH, verge: '#6b6e42',
    cobble: '#7f786c', floors: [2, 2, 3], doors: ['#4a3a2e', '#2f3a45', '#5a2e2a', '#3f4a3a'], frame: '#e8e4da', roofing: 'slate',
    front: ['stone', 'brick', 'plaster', 'brick', 'stone'],
    church: { wall: '#b3ab9c', roof: '#4f5560', spire: 0.65, copper: 0.3 }, trees: { ...LOW, forest: { ...LOW.forest, pine: 0.02, birch: 0.19 }, rest: { birch: 0.12,
      broad: 0.88 } } },
  // The Moselle: half-timbering, white between dark beams, under slate
  // (Mosel #0 #9: slate-and-stone villas).
  mosel: { garden: [['wall', 0.9], ['wall', 1.2], ['rails', 1.1], null],
    row: [7, 9.5], trim: ['#5a4434', '#d8d2c4'], under: '#6b523e', eaves: 0.4, plinth: ['#6a6660', '#7a7266'], foot: 0.7, footOf: 'stone', window: [0.95, 1.25],
    panes: ['bars', 'pair'], shutters: ['#5f3f2c', '#3f5f4a', '#6e3a30'], shuts: 0.35, flowers: 0.35, boarded: 0.5, dormers: 0.45, dormer: '#46494e', chimneys: 0.8, shops: 0.12,
    walls: ['#f0ebe0', '#e8dfcc', '#e3d6bf', '#d9c9ad', '#c8b8a0'], road: '#6a6b69', roofs: ['#393a3d', '#404144', '#343537'], path: RED_PATH, verge: '#6b6e42',
    cobble: '#7f786c', frame: '#ece8de', doors: ['#4a3a2e', '#2f4a3a', '#6b2b26'], timber: '#4a3426', roofing: 'slate',
    church: { wall: '#ece6d8', roof: '#4f5560', spire: 0.65, copper: 0.3 }, trees: { ...LOW, forest: { oak: 0.45, beech: 0.3, broad: 0.15, birch: 0.05, spruce: 0.05 },
      rest: { birch: 0.1, broad: 0.9 } },
    waders: { heron: 0.03, stork: 0.02 },
    herds: { ...HERDS, open: { brown: 0.3, sheep: 0.2, horse: 0.08, goat: 0.06 } } },
  // The Vosges and Vaud: pale render, red-brown tiles, shutters, firs up high
  // (Ballon #2, Lavaux #3 #6).
  vosges: { cut: { wall: 0.1, rock: 0.15 },
    row: [8, 10.5], floors: [2, 2, 3], eaves: 0.55, barge: 0.45, thick: 0.2, trim: ['#6b4f38', '#7a5f46'], under: '#7d654d', plinth: ['#8f8a80', '#7d7a74'], foot: 0.6,
    footOf: 'stone',
    window: [1.0, 1.45], panes: ['pair', 'bars'], round: ['granite', 'sandstone', 'plain'], band: 0.14, shuts: 0.85, balcony: '#6b4a32', balconies: 0.25, flowers: 0.25,
      boarded: 0.3,
    chimney: '#cfc7b6', shops: 0.15,
    walls: ['#eee5d3', '#e7d6bb', '#f3ecdc', '#dcc7a6', '#e6d3c3'], roofs: ['#7d493b', '#6f4036', '#6f5a51', '#525354'], road: '#7d7a76', verge: '#6e6f46',
    cobble: '#8f8b84', hill: true, shapes: ['gabled', 'gabled', 'hipped'], frame: '#ece8de', doors: ['#6b4a32', '#3f5f4a', '#5c6b7a'],
    shutters: ['#5f7f5a', '#7d8fa3', '#8a5a3c', '#b9b29d', '#6d8a99'], brickFarms: true, fence: '#7a5a3c', church: CHURCH_HILL, ground: PASTURE,
    trees: { forest: { beech: 0.45, broad: 0.35, oak: 0.2 }, open: { broad: 0.7, fruit: 0.3 }, orchard: { fruit: 1 }, scrub: { bush: 0.8, broad: 0.2 }, rest: { broad: 0.85,
      birch: 0.15 },
      map: { broad: 1 }, high: [[620, { spruce: 0.42, beech: 0.45, broad: 0.13 }], [1000, { spruce: 0.62, beech: 0.38 }]] },
    waders: { stork: 0.05 },
    herds: { ...ALMS, open: { cow: 0.34, brown: 0.14, goat: 0.08, sheep: 0.08 } } },
  // The French Alps: plain render and houses of grey stone by turns, grey roofs, a balcony or boards under the roof on one in three
  // (huez #1875 #5625 #39377); trees along the roads of the valley (#43127).
  alps: { garden: [['planks', 1], ['wall', 0.8], null, null],
    cut: { wall: 0.55, rock: 0.3 },
    eaves: 0.9, barge: 0.8, thick: 0.24, pitch: 32, trim: ['#6b4a32', '#5a3f2b'], under: '#7a5a40', upper: ['#7a5438', '#6e4a32', '#8a6345'], uppers: 0.2,
    plinth: ['#8c877c', '#7d786e'], foot: 0.6, footOf: 'stone', window: [1.05, 1.2], panes: ['pair', 'bars'], round: ['plain', 'wood'], band: 0.12, balconies: 0.3, flowers: 0.15,
    porch: 0.4, porchOf: 'roof', boarded: 0.6, dormers: 0.15, dormer: '#6b4a32', chimney: '#b9b1a1', shops: 0.12,
    walls: ['#e6dfd0', '#a8a297', '#dccfb6', '#ebe5d8', '#b3aa9b', '#cbb993'], front: ['plaster', 'stone', 'plaster', 'plaster', 'stone', 'plaster'],
    rows: [0.35, { broad: 0.8, poplar: 0.2 }, 10], roofs: ['#525354', '#5e5f61', '#6b6259'], road: '#9b9691', verge: '#706e48', cobble: '#8f8b84',
    hill: true, frame: '#e8e2d4', doors: ['#6b4a32', '#5a3d2a'], shutters: ['#7a5232', '#6f665a', '#8f877a', '#5f7f5a'], shuts: 0.6, balcony: '#7a5232', fence: '#7a5a3c',
    roofing: 'slate',
    church: CHURCH_HILL, ground: PASTURE, trees: { ...ALPINE, forest: { broad: 0.55, birch: 0.2, beech: 0.1, spruce: 0.15 },
      high: [[1250, { broad: 0.3, birch: 0.2, spruce: 0.3, larch: 0.2 }], [1550, { spruce: 0.5, larch: 0.5 }], [1800, { dwarf: 0.5, bush: 0.5 }, 0.3], [2150, { dwarf: 1 },
        0.2], [2350, null]] },
    raptor: 'eagle',
    herds: ALMS },
  // Tyrol, Switzerland, Slovenia, the Black Forest: white render below and
  // dark wood above, low wide roofs far out (Furka #6, Glockner #8,
  // Schauinsland #1 #5: the wood was the whole wall and read as brick);
  // walls of a metre or two hold the foot of the slope (prato #14714 #20065 #22741, sella #2331, edelweiss #13186 #17981).
  tyrol: { garden: [['planks', 1], ['planks', 0.9], ['hedge', 1], null],
    cut: { wall: 0.5, rock: 0.2 },
    barge: 0.95, thick: 0.24, trim: ['#6b4a30', '#5a3f2b'], under: '#7a5a40', plinth: ['#8c877c', '#a39d90'], foot: 0.7, footOf: 'stone', window: [1.05, 1.25],
    panes: ['bars', 'pair'],
    round: ['white', 'plain', 'wood'], band: 0.12, balconies: 0.6, flowers: 0.55, porch: 0.35, porchOf: 'roof', boarded: 0.5, dormers: 0.15, dormer: '#6b4a30',
      chimney: '#d8d1c2', shops: 0.12,
    walls: ['#f1ece2', '#e9e2d4', '#f4f0e8', '#ebe4d6'], roofs: ['#505153', '#6e5546', '#464649', '#685344'], road: '#94918b', verge: '#706e48',
    hill: true, shapes: ['gabled', 'gabled', 'hipped'], pitch: 28, eaves: 1, upper: ['#8a6448', '#7a5638', '#6b4a30'], frame: '#e8e2d4',
    doors: ['#6b4a32', '#5a3d2a'], shutters: ['#3f6a3f', '#8b3a2f', '#6b4a32'], balcony: '#6b4a30', church: CHURCH_HILL, ground: PASTURE,
    trees: ALPINE,
    raptor: 'eagle',
    herds: ALMS },
  // Provence and Tuscany: stone and render in ochre and cream under low
  // terracotta roofs, pale limestone, garrigue, holm oaks and pines,
  // cypresses (Ventoux #6 #0 #9 #1, #7; Strade: no photos); its grass is dry, under the olives too (bedoin #8077 #10385).
  med: { inner: OLD_HILL, garden: [['wall', 1.2], ['wall', 1.5], ['hedge', 1.4], ['rails', 1.3]],
    cut: { wall: 0.15, rock: 0.45 }, stone: '#b5ab92', soil: '#a08a66',
    row: [6, 9], eaves: 0.4, barge: 0.12, trim: ['#c2ab86', '#b59a76'], plinth: ['#a8977c', '#9a8b74'], foot: 0.3, window: [0.9, 1.35],
    round: ['plain', 'sandstone', 'white'], band: 0.13,
    deep: 0.2, shuts: 0.9, porch: 0.08, boarded: 0.4, dormers: 0, chimney: '#cdb48a', chimneys: 0.6, skylights: 0.05, shops: 0.15,
    dry: true, walls: ['#e8d9b8', '#d9c39a', '#cdb48a', '#efe4cc', '#c9a77c'], roofs: ['#966047', '#885640', '#a27256', '#7e4f3c'], road: '#8a827a', verge: '#857a5a',
    cobble: '#8c8478', gravel: '#ddd3bd', hill: true, shapes: ['gabled', 'gabled', 'hipped'], pitch: 22, frame: '#e9e2d3', doors: ['#6b4a32', '#5a3d2a', '#3f5f4a', '#4f6f86'],
    shutters: ['#5f7f5a', '#7a5232', '#6d8a99', '#8a9a7a', '#a8b6b0'], church: { ...CHURCH_HILL, wall: '#ddcfb0' },
    ground: { rock: ['#b0a998', '#c0b9a9', 1], scrub: ['#6f7748', '#8b8355', 1], heath: ['#6f7748', '#8b8355', 1], sand: ['#c6b78f', '#c6b78f', 0],
      grass: ['#7f7d4c', '#9a8f62', 1], meadow: ['#7f7d4c', '#9a8f62', 1], orchard: ['#7f7d4c', '#9a8f62', 1] },
    leaf: { broad: ['#42562b', '#4a5d30', '#3c4e27'], pine: ['#40512c', '#485a31'], poplar: ['#2b3c22', '#304226'], fruit: ['#6d7547', '#777f50'] },
    trees: { forest: { holm: 0.42, oak: 0.33, pine: 0.08, cypress: 0.05, broad: 0.12 }, orchard: { olive: 1 }, open: { oak: 0.35, olive: 0.35, cypress: 0.3 },
      scrub: { bush: 0.6, holm: 0.3, oak: 0.1 }, heath: { bush: 0.6, holm: 0.4 }, rest: { cypress: 0.35, broad: 0.35, olive: 0.3 }, map: { broad: 0.6, cypress: 0.4 },
      high: [[850, { beech: 0.35, pine: 0.35, oak: 0.3 }], [1200, { pine: 0.6, beech: 0.3, spruce: 0.1 }], [1430, { pine: 0.4, dwarf: 0.6 }, 0.25], [1620, null]] },
        rows: [0.1, { cypress: 0.6, oak: 0.4 }, 7],
    raptor: 'eagle', waders: { stork: 0.02 },
    herds: SOUTH },
  // Mallorca: grey karst everywhere, also between what grows (reis #10293 #24016 #26304), low grey-green garrigue with tussocks
  // and sparse pines, dry-stone walls (Calobra #2 #7 #0 #8 #1 #3, #9 #4 #6,
  // #5); houses of stone under low tiles (few by the road; not seen near).
  mallorca: { garden: [['wall', 1.1], ['wall', 1.4], null],
    cut: { wall: 0.1, rock: 0.9 }, stone: '#aaa794', soil: '#9a7c5c',
    row: [6, 9], eaves: 0.35, barge: 0.1, trim: ['#b3a284', '#a08d6f'], plinth: ['#9a8f7b'], foot: 0.3, window: [0.9, 1.3], round: ['sandstone', 'plain'], band: 0.14,
    deep: 0.22,
    shuts: 0.95, porch: 0.08, boarded: 0.5, dormers: 0, chimney: '#c9b79a', chimneys: 0.6, skylights: 0, shops: 0.12,
    dry: true, walls: ['#c9b79a', '#b8a78a', '#d9cbb2', '#e8dcc0'], roofs: ['#966047', '#885640', '#7e4f3c'], road: '#9f9b91', verge: '#827b58', cobble: '#8c8478',
    gravel: '#d6d0c2', hill: true, shapes: ['gabled', 'hipped', 'flat'], pitch: 20, frame: '#e9e2d3', doors: ['#6b4a32', '#3f5f4a', '#4f6f86'],
    shutters: ['#5f7f5a', '#7a5232', '#8a9a7a'], church: { ...CHURCH_HILL, wall: '#c9b79a' },
    ground: { rock: ['#a4a294', '#b7b8a9', 1], scrub: ['#74754f', '#aeab99', 1], heath: ['#74754f', '#aeab99', 1], grass: ['#8a8557', '#aeab99', 1],
      meadow: ['#8a8557', '#aeab99', 1], forest: ['#625f3a', '#98927b', 1] },
    leaf: { broad: ['#41502d', '#495731'], pine: ['#40512c', '#485a31'], bush: ['#585f3b', '#626744', '#6c724c'] },
    trees: { orchard: { olive: 1 }, forest: { pine: 0.72, holm: 0.16, olive: 0.12 }, scrub: { bush: 0.7, pine: 0.18, holm: 0.12 }, rest: { olive: 0.4, pine: 0.3, bush: 0.3 },
      map: { olive: 0.5, pine: 0.5 }, high: [[340, { bush: 0.75, holm: 0.25 }, 0.4]] },
    raptor: 'vulture',
    herds: { ...SOUTH, open: { sheep: 0.38, goat: 0.16, donkey: 0.08 }, scrub: { goat: 0.22, sheep: 0.1 }, forest: { goat: 0.08 } } },
  // Asturias, the green north of Spain: its one photo (#0, from the top)
  // shows green hills and woods, no cypresses. The houses as the
  // Mediterranean's, not seen.
  asturias: { garden: [['wall', 1.1], ['hedge', 1.2], ['wall', 0.8], null],
    cut: { wall: 0.1, rock: 0.45 },
    row: [6, 9], eaves: 0.6, trim: ['#6b523c', '#8a7050'], under: '#6b523c', plinth: ['#8f897c'], foot: 0.7, footOf: 'stone', window: [1.0, 1.35],
    round: ['sandstone', 'white', 'plain'],
    band: 0.15, balcony: '#6b4a32', balconies: 0.35, railing: 'rails', flowers: 0.2, porch: 0.15, dormers: 0, chimney: '#cdb48a', chimneys: 0.5, skylights: 0.1, shops: 0.12,
    walls: ['#e8d9b8', '#efe4cc', '#d9c39a', '#c9b79a'], roofs: ['#885640', '#7e4f3c', '#966047'], road: '#7d7c78', verge: '#727f46', cobble: '#8c8478',
    hill: true, shapes: ['hipped', 'gabled'], pitch: 25, frame: '#e9e2d3', doors: ['#6b4a32', '#3f5f4a'], church: { ...CHURCH_HILL, wall: '#c9b79a' },
    ground: { ...PASTURE, grass: ['#748a4b', '#7f9354', 0.6], meadow: ['#748a4b', '#7f9354', 0.6] },
    trees: { orchard: { fruit: 1 }, forest: { broad: 0.45, oak: 0.25, beech: 0.2, birch: 0.1 }, scrub: { bush: 1 }, heath: { bush: 1 }, rest: { broad: 0.85, birch: 0.15 },
      map: { broad: 1 },
      high: [[1000, { bush: 0.85, birch: 0.15 }, 0.3], [1250, { bush: 1 }, 0.08], [1450, null]] },
    raptor: 'vulture',
    herds: { ...ALMS, open: { brown: 0.42, horse: 0.14, sheep: 0.08 }, scrub: { horse: 0.12, goat: 0.14, brown: 0.08 } } },
  // The Cape: fynbos, low grey-green shrubs (Chapman #1 #4 #9 #7), stone
  // pines (#2), sandstone (#3 #8 #0); its woods of tall gum trees, oaks and pines (capetown #39230 #42967);
  // white houses under grey roofs (Hout Bay; not seen near).
  cape: { garden: [['wall', 1.3], ['pickets', 1], ['rails', 1.4], ['hedge', 1.1]],
    cut: { wall: 0.05, rock: 0.85 }, stone: '#b0a084', soil: '#a88058',
    trim: ['#dcd8cd', '#4a4d50'], plinth: ['#a39c8e'], foot: 0.3, window: [1.1, 1.35], panes: ['sash', 'pair', 'bars'], round: ['white', 'plain'], band: 0.1, porch: 0.55,
    porchOf: 'roof', dormers: 0.05, chimney: '#ddd6c6', chimneys: 0.45, skylights: 0.1, shops: 0.12,
    dry: true, walls: ['#f2eee4', '#ece5d4', '#e3d6b8', '#c9a77c'], road: '#72726d', roofs: ['#515355', '#616264', '#393a3d', '#885640'], verge: '#8a825b',
    hill: true, shapes: ['hipped', 'gabled', 'flat'], pitch: 25, eaves: 0.5, church: { wall: '#ece6d8', roof: '#4f5560', spire: 0.65, copper: 0 },
    ground: { scrub: ['#6e7049', '#99905d', 1], heath: ['#6e7049', '#99905d', 1], rock: ['#a98d67', '#bda478', 1] },
    leaf: { pine: ['#37462c', '#3f4f31'], bush: ['#585f38', '#616740', '#515834'] },
    trees: { forest: { bush: 0.35, gum: 0.25, broad: 0.22, pine: 0.18 }, scrub: { bush: 1 }, heath: { bush: 1 }, open: { bush: 0.8, pine: 0.2 }, rest: { pine: 0.3, broad: 0.4,
      bush: 0.3 },
      map: { pine: 0.4, broad: 0.6 } },
    raptor: 'eagle',
    herds: { ...HERDS, open: { cow: 0.25, horse: 0.14 }, scrub: { monkey: 0.2 }, heath: { monkey: 0.2 }, rock: { monkey: 0.18 }, forest: { monkey: 0.08 },
      sand: { gull: 0.4 }, water: { gull: 0.3 } } },
  // Bogotá's hills: orange-red brick terraces and walls (Patios #6), low shops
  // under flat and iron roofs (#8 #0 #4); pines and gum trees in the woods. Beside its hill road grown over banks,
  // hardly a wall (bogota #11192 #12684 #14549).
  andes: { garden: [['rails', 1.6], ['wall', 1.4], null],
    cut: { wall: 0.05, rock: 0.1 }, soil: '#a1704c',
    row: [5.5, 8], trim: ['#8a6a50', '#cfc6b4'], gutter: null, parapet: 0.55, plinth: ['#6a6560', '#7a5f50'], foot: 0.45, window: [1.2, 1.2], panes: ['bars', 'pair'],
    deep: 0.1, porch: 0.15,
    dormers: 0, chimneys: 0.08, skylights: 0.05, shops: 0.5, stalls: true, shopWalls: ['#4f8a84', '#a05a6c', '#c49a4a', '#b5694a', '#d9cdb2', '#5f8296', '#8f4a3a', '#7a8f5a'],
    walls: ['#a8573f', '#b5694a', '#9c4f3a', '#e8d3a8', '#efe6cf'], road: '#9c9891', roofs: ['#7d7f81', '#925c44', '#6f7173', '#84523f'], verge: '#6c7a3d',
    front: ['brick', 'brick', 'brick', 'plaster', 'plaster'], roofing: ['iron', 'roof_tiles', 'iron', 'roof_tiles'],
    cobble: '#7d776c', gravel: '#c49a78', hill: true, floors: [2, 2, 3, 1], shapes: ['flat', 'flat', 'gabled', 'skillion'], pitch: 20, eaves: 0.4,
    frame: '#ece8de', doors: ['#6b4a32', '#3f6a5a', '#4f6f86', '#8a3a2f'], church: { wall: '#ece6d8', roof: '#4f5560', spire: 0.65, copper: 0 },
    ground: TROPIC, leaf: TROPIC_LEAF, trees: { orchard: { fruit: 1 }, forest: { gum: 0.35, broad: 0.4, pine: 0.15, bush: 0.1 }, scrub: { bush: 0.9, broad: 0.1 },
      rest: { broad: 0.7, gum: 0.3 }, map: { broad: 0.8, gum: 0.2 } },
    raptor: 'vulture',
    herds: TROPICAL },
  // Rio: render in pale colours over two floors, flat and low tiled roofs
  // (Chinesa #9 #8), high walls along the street (#5 #3 #2 #0), giant
  // broadleaf trees over the road (#4 #3 #2 #7), coconut palms along the beach (rio #1379 #4137).
  rio: { garden: [['wall', 1.7], ['rails', 1.8], ['wall', 1.3]],
    cut: { wall: 0.45, rock: 0.25 }, soil: '#94603f',
    row: [6, 9], trim: ['#d8d2c4', '#8a6a50'], gutter: null, parapet: 0.5, plinth: ['#7a756c', '#8f8a80'], foot: 0.5, window: [1.15, 1.25],
    panes: ['pair', 'pane', 'bars'], round: ['plain', 'white'],
    band: 0.1, deep: 0.14, porch: 0.2, balcony: '#5b5f62', balconies: 0.3, railing: 'rails', dormers: 0, chimneys: 0.05, skylights: 0.05, shops: 0.25,
    shopWalls: ['#c99a34', '#4f7f9a', '#b5694a', '#d9cdb2', '#5f8f6a'],
    walls: ['#e8d3a8', '#f0d9c9', '#efe6cf', '#d9e2d4', '#c9c6be'], road: '#878a83', roofs: ['#925c44', '#84523f', '#9a9a94', '#7d7f81'], verge: '#6c7a3d',
    roofing: ['roof_tiles', 'roof_tiles', 'iron', 'iron'],
    cobble: '#7d776c', gravel: '#c49a78', hill: true, floors: [2, 2, 1, 3], shapes: ['hipped', 'flat', 'flat', 'gabled'], pitch: 20, eaves: 0.5, frame: '#ece8de',
    doors: ['#6b4a32', '#3f6a5a', '#4f6f86', '#8a3a2f'], wall: '#c9c6be', church: { wall: '#ece6d8', roof: '#4f5560', spire: 0.65, copper: 0 },
    ground: { ...TROPIC, sand: ['#d8cbae', '#e5dbc3', 1] }, leaf: TROPIC_LEAF,
    trees: { orchard: { fruit: 1 }, forest: { broad: 0.5, beech: 0.3, palm: 0.2 }, rest: { broad: 0.8, palm: 0.2 }, map: { broad: 0.8,
      palm: 0.2 }, shore: { palm: 0.9, broad: 0.1 } },
    raptor: 'vulture',
    herds: TROPICAL },
  // Kigali: rows of low shops and houses of one floor under hipped iron
  // roofs far out (#7 #2 #4), a few blocks of four or five (#0 #8); red earth
  // (#7 #4); casuarina and gum trees (#9 #6 #3), in rows along near every road; grey asphalt (kigali2025 #12991 #26909 #31549 #43612).
  rwanda: { garden: [['hedge', 1.3], ['wall', 1.4], ['hedge', 1], null], yards: false,
    cut: { wall: 0.3, rock: 0 }, soil: '#a5623f',
    row: [5, 7.5], trim: ['#6b5a4a', '#8f8a80'], under: '#6b5a4a', gutter: null, thick: 0.1, barge: 0.5, parapet: 0.35, plinth: ['#55534f', '#4b4a4a', '#6a4a3a'],
    foot: 0.75, footOf: 'stone',
    window: [1.15, 1.1], panes: ['bars', 'pair'], deep: 0.09, porch: 0.35, porchOf: 'roof', dormers: 0, chimneys: 0, skylights: 0, shops: 0.55, stalls: true,
    shopWalls: ['#2f6290', '#9a3a30', '#2f7d4f', '#c99a34', '#3f8f88', '#b98a6a', '#d9b98a', '#8f4a3a'],
    walls: ['#efe6cf', '#e8d3a8', '#d9b98a', '#9c5a48', '#c9c6be'], road: '#827d78', roofs: ['#7d7f81', '#6f7173', '#735446', '#80453e'], verge: '#927b5b',
    front: ['plaster', 'plaster', 'plaster', 'brick', 'plaster'], roofing: ['iron', 'iron', 'iron', 'roof_tiles'],
    cobble: '#7d776c', gravel: '#c49a78', hill: true, floors: [1, 1, 1, 1, 2], shapes: ['hipped', 'hipped', 'hipped', 'flat', 'skillion'], pitch: 17, eaves: 0.7,
    frame: '#ece8de', doors: ['#6b4a32', '#3f6a5a', '#4f6f86', '#8a3a2f'], wall: '#5e5a56',
    ground: { ...TROPIC, town: ['#6f7c3e', '#98855a', 1], sand: ['#a9694a', '#b29374', 1] }, leaf: TROPIC_LEAF,
    trees: { orchard: { fruit: 1 }, forest: { gum: 0.7, broad: 0.3 }, rest: { broad: 0.5, gum: 0.35, palm: 0.15 }, map: { broad: 0.6, gum: 0.4 } },
    rows: [0.85, { gum: 0.65, broad: 0.35 }, 9],
    raptor: 'eagle', waders: { stork: 0.04 },
    herds: { ...TROPICAL, open: { longhorn: 0.34, goat: 0.2 }, farm: { goat: 0.15, longhorn: 0.1 }, scrub: { goat: 0.2, longhorn: 0.1 }, town: { goat: 0.12 } } },
  // Japan: siding and dark wood over two floors under low hipped roofs of
  // grey-blue tile and iron, far out (Azami #8 #0: the brown walls read as
  // brick, gone); cedar woods; no churches.
  japan: { garden: [['wall', 1.2], ['hedge', 1.3], ['slats', 1.4], null],
    cut: { wall: 0.5, rock: 0.1 }, stone: '#a3a39a',
    barge: 0.45, thick: 0.15, trim: ['#5a4a3e', '#8d8f90'], under: '#8f8578', gutter: ['#6a5a4e', '#8a9196'], plinth: ['#8f8d86'], foot: 0.45, bay: 3.2,
    window: [1.7, 1.2], panes: ['pair', 'pane'],
    front: ['plaster', 'wood', 'plaster', 'wood'], deep: 0.05, porch: 0.85, porchOf: 'roof', toplight: 0, dormers: 0, chimneys: 0, skylights: 0.05, shops: 0.12,
    walls: ['#ece9e2', '#d2cec6', '#e4e0d6', '#c9c4ba'], road: '#74736a', roofs: ['#3e4652', '#4b5563', '#5a4a42', '#2f3640', '#5b453a'], verge: '#6f7746',
    hill: true, floors: [2, 2, 2, 1], shapes: ['hipped', 'hipped', 'gabled'], pitch: 24, eaves: 0.6, frame: '#a4a9ad', doors: ['#5a4a3a', '#3f4a52', '#7a6a55'],
    church: null, ground: { ...PASTURE, rock: ['#554d47', '#655c52', 1] },
    trees: { orchard: { fruit: 1 }, forest: { cedar: 0.68, broad: 0.24, pine: 0.08 }, scrub: { bush: 0.8, broad: 0.2 }, rest: { broad: 0.8, pine: 0.2 }, map: { broad: 0.8,
      pine: 0.2 },
      high: [[650, { broad: 0.45, beech: 0.3, pine: 0.15, birch: 0.1 }], [1350, { larch: 0.5, birch: 0.3, spruce: 0.2 }], [1950, { larch: 0.6, dwarf: 0.4 }, 0.5], [2300,
    null]] },
    waders: { heron: 0.05 },
    herds: { ...HERDS, open: { cow: 0.2, deer: 0.18, horse: 0.05 }, heath: { deer: 0.15 }, forest: { deer: 0.1, monkey: 0.06 }, scrub: { deer: 0.15 } } },
  // South Australia: weatherboard and sandstone under iron, golden grass,
  // grey-green gum trees (Willunga #4 #2 #9 #3 #8); as the style was.
  dry: { garden: [['pickets', 0.95], ['rails', 1.1], ['hedge', 0.9], null],
    church: { wall: '#b9a27c', of: 'stone', roof: '#6b6e70', roofOf: 'iron', spire: 0, copper: 0 },
    cut: { wall: 0.05, rock: 0.5 }, stone: '#b3a78c', soil: '#a3855c',
    pitch: 27, eaves: 0.45, trim: ['#dcd8cd', '#4a5a50', '#6a3a34'], plinth: ['#8f8778'], foot: 0.35, floors: [1, 1, 2], shapes: ['gabled', 'hipped', 'hipped'],
    window: [1.05, 1.5],
    panes: ['sash', 'sash', 'pair'], round: ['bricks', 'plain', 'white sill'], band: 0.16, porch: 0.9, porchOf: 'roof', dormers: 0, chimneys: 0.8, skylights: 0.1, shops: 0.15,
    dry: true, walls: ['#ece5d4', '#dccaa8', '#9d6a5a', '#f2eee4', '#c9b08a'], road: '#8a8983', roofs: ['#7e8082', '#8f9192', '#636664', '#643d36', '#515355'],
    front: ['plaster', 'stone', 'brick', 'plaster', 'stone'], roofing: ['iron', 'iron', 'iron', 'roof_tiles', 'iron'],
    verge: '#877c58', gravel: '#cdb98f', hill: true, ground: DRY, leaf: DRY_LEAF,
    trees: { orchard: { olive: 1 }, forest: { gum: 0.9, bush: 0.1 }, scrub: { bush: 0.75, gum: 0.25 }, open: { gum: 1 }, rest: { gum: 0.8, broad: 0.2 }, map: { gum: 0.75,
      broad: 0.25 } },
    raptor: 'eagle',
    herds: { ...HERDS, open: { kangaroo: 0.24, sheep: 0.24, cow: 0.08, horse: 0.05 }, farm: { kangaroo: 0.12, sheep: 0.14 }, scrub: { kangaroo: 0.25 },
      forest: { kangaroo: 0.12 } } },
  // Otago: tussock (Crown #2 #7 #4), schist (#6 #9 #0 #5 #8), no poplars on
  // the open slopes (#2 #7 #9 #3); houses of one floor under iron (few; not
  // seen near).
  otago: { garden: [['pickets', 0.9], ['hedge', 1.4], null, null],
    cut: { wall: 0, rock: 0.55 }, soil: '#9b8660',
    eaves: 0.4, trim: ['#dcd8cd', '#4a4d50'], plinth: ['#7d776a'], foot: 0.4, footOf: 'stone', window: [1.2, 1.3], panes: ['pane', 'sash', 'pair'], porch: 0.6,
    porchOf: 'roof',
    dormers: 0.05, chimneys: 0.7, chimney: '#8f887a', skylights: 0.1, shops: 0.1,
    dry: true, walls: ['#f2eee4', '#ece5d4', '#dccaa8', '#9a9184'], road: '#969690', roofs: ['#7e8082', '#636664', '#643d36', '#515355'], verge: '#877e5a',
    roofing: ['iron', 'iron', 'roof_tiles', 'iron'], gravel: '#c4b496', hill: true, floors: [1, 1, 2], shapes: ['gabled', 'gabled', 'hipped'], pitch: 25,
    ground: { ...DRY, grass: ['#978c62', '#ab9d74', 0.6], meadow: ['#978c62', '#ab9d74', 0.6], scrub: ['#857b55', '#958a61', 1], rock: ['#817b6e', '#90897c', 1] },
    leaf: DRY_LEAF, trees: { forest: { pine: 0.75, broad: 0.15, poplar: 0.1 }, scrub: { bush: 1 }, heath: { bush: 1 }, open: { poplar: 0.4, willow: 0.3, pine: 0.3 },
      rest: { broad: 0.6, poplar: 0.2, pine: 0.2 },
      map: { broad: 0.6, poplar: 0.4 }, high: [[640, { bush: 1 }, 0.3]] }, rows: [0.3, { poplar: 0.7, pine: 0.3 }, 6],
    herds: { ...HERDS, open: { sheep: 0.42, cow: 0.1, deer: 0.06 }, scrub: { sheep: 0.25 }, heath: { sheep: 0.25 }, rock: { sheep: 0.08 } } },
  // The Marin Headlands: golden grass and grey-green coastal scrub, groves of
  // pine, cypress and gum (Hawk Hill); white walls under tile and iron (the
  // forts; not seen near).
  california: { garden: [['pickets', 0.9], ['hedge', 1], null, null],
    cut: { wall: 0, rock: 0.6 }, soil: '#8f6a4e',
    eaves: 0.5, trim: ['#dcd8cd', '#6a5a4a'], plinth: ['#9a948a'], foot: 0.3, window: [1.1, 1.3], panes: ['sash', 'bars', 'pane'], round: ['white', 'plain'],
    band: 0.1, porch: 0.6,
    porchOf: 'roof', dormers: 0.1, chimneys: 0.5, skylights: 0.15, shops: 0.1,
    dry: true, walls: ['#f2eee4', '#ece5d4', '#e3d6b8', '#c9b08a'], road: '#848a84', roofs: ['#885241', '#7d493b', '#7e8082', '#515355'], verge: '#847a56',
    roofing: ['roof_tiles', 'roof_tiles', 'iron', 'iron'],
    gravel: '#cdb98f', hill: true, floors: [2, 1, 2], shapes: ['hipped', 'gabled', 'flat'], pitch: 25, ground: DRY, leaf: DRY_LEAF,
    trees: { forest: { pine: 0.55, gum: 0.35, cypress: 0.1 }, scrub: { bush: 1 }, heath: { bush: 1 }, open: { bush: 1 }, rest: { bush: 0.6, broad: 0.2, pine: 0.2 },
      map: { gum: 0.5, pine: 0.5 } },
    raptor: 'vulture',
    herds: { ...HERDS, open: { cow: 0.22, deer: 0.2, horse: 0.06 }, scrub: { deer: 0.2 }, heath: { deer: 0.18 }, sand: { gull: 0.4 }, water: { gull: 0.3 } } },
  // Montréal: walk-ups of brick and grey stone, two and three floors under
  // flat roofs (Mont Royal #8 #9 #3; the map's median is 3 floors);
  // maples, oaks, some birch and pine.
  america: { garden: [null, null, ['hedge', 0.8], ['pickets', 0.9]],
    row: [7, 9], trim: ['#5b5046', '#8f877a', '#3f4245'], gutter: null, parapet: 0.6, cornice: true, plinth: ['#8f8b82', '#9d978b'], foot: 0.95, footOf: 'stone',
    window: [1.05, 1.65],
    panes: ['sash', 'sash', 'pane'], round: ['sandstone', 'bluestone', 'granite'], band: 0.12, toplight: 0.8, porch: 0.35, balcony: '#34373a', balconies: 0.5, railing: 'rails',
      oriels: 0.3,
    dormers: 0.1, chimneys: 0.5, skylights: 0.05, shops: 0.12,
    walls: ['#815246', '#8e5e50', '#73493e', '#c8bfae', '#b8ad9c'], road: '#7d7d79', roofs: ['#414245', '#38393b', '#4f4f52', '#6b4f44'], path: '#8c8f94',
    verge: '#767c47', floors: [3, 2, 3], shapes: ['flat', 'flat', 'flat', 'gabled'], doors: ['#2a2a2a', '#6b2b26', '#24395a', '#2f4a3a'],
    front: ['brick', 'brick', 'brick', 'plaster', 'plaster'],
    trees: { ...LOW, forest: { broad: 0.6, oak: 0.22, birch: 0.1, fir: 0.08 }, scrub: { bush: 0.7, broad: 0.3 }, open: { broad: 1 }, rest: { broad: 0.85, fir: 0.15 },
      map: { broad: 0.85, fir: 0.15 } },
    herds: { ...HERDS, open: { cow: 0.2, horse: 0.12, deer: 0.12 }, park: { deer: 0.15 }, forest: { deer: 0.1 } } },
  // Paris: the houses of Haussmann, six floors of cream stone wall to wall
  // under a steep roof of zinc, balconies of black iron along them, shops below.
  paris: { garden: [null, null, ['rails', 1.3]], old: 31, balconyOn: [2, 5],
    row: [9, 12], alike: true, trim: ['#d9d0bb', '#cfc5ae'], gutter: ['#7c8186'], parapet: 0.5, cornice: true, plinth: ['#b9ad95', '#a99e88'], foot: 0.8, footOf: 'plaster',
    window: [1.1, 1.85], bay: 2.4, panes: ['pair'], round: ['sandstone'], band: 0.16, shuts: 0.25, toplight: 0.9, porch: 0, balcony: '#26282b', balconies: 0.7, railing: 'rails',
    dormers: 0.9, dormer: '#7d858c', chimneys: 0.95, chimney: '#b0755a', skylights: 0.4, shops: 0.6,
    walls: ['#ddd2b8', '#e4dac3', '#d3c7ab', '#e8e0cd', '#cdbf9f'], road: '#6f6f6e', roofs: ['#7a8289', '#6e757c', '#868d92', '#5d6369'], cobble: '#7e7a75', floors: [6, 6, 5, 7],
    shapes: ['mansard'], pitch: 45, frame: '#ece7da', doors: ['#23372d', '#1f2f4a', '#5a2a24', '#2a2a2a', '#6b4a32'], shutters: ['#d9d3c4', '#c9c4b6'],
    front: ['stone', 'stone', 'stone', 'plaster', 'stone'],
    roofing: null, church: { wall: '#ded4bd', roof: '#5f6e66', spire: 0.3, copper: 0.3 }, wall: '#cfc4a9', fence: '#26332b',
    trees: { ...LOW, forest: { broad: 0.8, oak: 0.2 }, scrub: { bush: 0.7, broad: 0.3 }, open: { broad: 1 }, rest: { broad: 1 }, map: { broad: 1 } },
    herds: CITY_HERDS },
  // London: the City's blocks and the terraces of the West End, brick of
  // yellow and red, cream stucco and Portland stone, sash windows, flat roofs behind a parapet.
  london: { garden: [['rails', 1.2], ['rails', 1.2], ['hedge', 1.1], null], old: 27, balconyOn: [1],
    row: [6, 9], alike: true, trim: ['#e6e2d6', '#d8d3c6'], gutter: null, parapet: 0.9, cornice: true, plinth: ['#d9d3c3', '#8f8a80'], foot: 0.9, footOf: 'plaster',
    window: [1.15, 1.85], bay: 2.5, panes: ['sash', 'sash', 'pane'], round: ['white', 'white', 'bricks'], band: 0.14, deep: 0.16, toplight: 0.95, porch: 0.15, balcony: '#26282b',
    balconies: 0.2, railing: 'rails', dormers: 0.3, dormer: '#53575c', chimneys: 0.9, skylights: 0.1, shops: 0.6,
    walls: ['#a88d68', '#8a5644', '#d9d4c6', '#cfc8b7', '#9a7c5a', '#e4dfd2'], road: '#6d6d6c', roofs: ['#4a4d52', '#54575b', '#3f4246'], floors: [5, 5, 4, 6],
    shapes: ['flat', 'flat', 'gabled'], pitch: 38, frame: '#f0eee8', doors: ['#1d1f22', '#1f2f4a', '#5a1f22', '#23372d'],
    front: ['brick', 'brick', 'stone', 'stone', 'brick', 'plaster'],
    roofing: 'slate', church: { wall: '#d6d0c0', roof: '#5b6167', spire: 0.7, copper: 0.1 }, wall: 'brick', fence: '#1f2326',
    trees: { ...LOW, forest: { broad: 0.75, oak: 0.25 }, open: { broad: 0.8, oak: 0.2 }, rest: { broad: 1 }, map: { broad: 1 } },
    herds: CITY_HERDS },
  // The Highlands of Scotland: rough grass, heather and bog between grey
  // sandstone and gneiss, hardly a tree or a bush (bealach #6496 #8353); low white houses under slate, roads of pink-grey chippings.
  highland: { garden: [['wall', 0.9], ['pickets', 0.9], null, null],
    cut: { wall: 0, rock: 0.75 }, stone: '#8a8078', soil: '#5a4a3a',
    row: [7, 9], trim: ['#e6e2d6', '#3f4a52'], plinth: ['#4a4d50', '#8f897c'], foot: 0.3, window: [0.95, 1.2], panes: ['sash', 'pair'], round: ['plain', 'plain', 'bluestone'],
    band: 0.12, porch: 0.35, porchOf: 'roof', dormers: 0.5, dormer: '#4a4d52', chimney: '#d9d4c8', chimneys: 0.95, skylights: 0.3, shops: 0.05,
    walls: ['#ece8dd', '#e4dfd2', '#f0ede4', '#a59c8e'], road: '#827a74', roofs: ['#474a4e', '#3f4245', '#54575a'], verge: '#6b7040', hill: true, floors: [1, 2, 1],
    shapes: ['gabled'], pitch: 42, eaves: 0.2, barge: 0.08, frame: '#f0eee8', doors: ['#24395a', '#6b2b26', '#2f4a3a', '#2a2a2a'],
    front: ['plaster', 'plaster', 'plaster', 'stone'],
    roofing: 'slate', church: { wall: '#a59c8e', roof: '#474a4e', spire: 0.3, copper: 0 }, wall: '#8f8a80',
    ground: { grass: ['#616c39', '#7d7b46', 1], meadow: ['#657a3c', '#788348', 0.8], heath: ['#5d6438', '#786f45', 1], scrub: ['#5d6438', '#786f45', 1],
      wet: ['#646838', '#7d7248', 1], rock: ['#837d76', '#989189', 1] },
    trees: { forest: { pine: 0.45, birch: 0.35, spruce: 0.2 }, open: { birch: 0.8, broad: 0.2 }, scrub: { bush: 0.9, birch: 0.1 }, heath: { bush: 1 },
      wet: { bush: 0.7, birch: 0.3 }, orchard: { fruit: 1 }, rest: { birch: 0.6, broad: 0.4 }, map: { birch: 0.6, broad: 0.4 },
      high: [[25, { bush: 0.8, birch: 0.2 }, 0.012], [300, null]] },
    raptor: 'eagle',
    herds: { ...HERDS, open: { sheep: 0.4, highland: 0.14 }, farm: { sheep: 0.3 }, heath: { sheep: 0.22, deer: 0.12, highland: 0.08 }, wet: { sheep: 0.15, deer: 0.05 },
      scrub: { sheep: 0.2, deer: 0.1 }, rock: { sheep: 0.1 }, sand: { gull: 0.4 }, water: { gull: 0.3 } } },
  // Hell's Gate in the Rift Valley, by its photos: dry olive and straw grass
  // on grey-brown earth, bushes and low trees with dull leaves along the road,
  // walls of orange basalt beyond them; dusty grey gravel, tracks of the same, a little pink (hellsgate #6280 #11662 #13457 #17045 #20634). No houses seen near.
  savanna: { garden: [['hedge', 1.3], null, null], yards: false,
    cut: { wall: 0, rock: 0.35 }, stone: '#a79a86', soil: '#9c8367', dry: true, thicket: true, hill: true,
    road: '#8d8b84', gravel: '#b7ab9a', dirt: '#b1a498', verge: '#8d8269',
    row: [5, 7.5], trim: ['#6b5a4a', '#8f8a80'], under: '#6b5a4a', gutter: null, thick: 0.1, barge: 0.5, parapet: 0.35, plinth: ['#7a6a5a'], foot: 0.4,
    window: [1.1, 1.1], panes: ['bars', 'pair'], deep: 0.09, porch: 0.4, porchOf: 'roof', dormers: 0, chimneys: 0, skylights: 0, shops: 0.3, stalls: true,
    walls: ['#efe6cf', '#e0d2b4', '#c9b08a', '#d9cdb8'], roofs: ['#7d7f81', '#6f7173', '#6f8573', '#80463e'], roofing: 'iron',
    floors: [1], shapes: ['gabled', 'hipped', 'skillion'], pitch: 18, eaves: 0.6, frame: '#ece8de', doors: ['#6b4a32', '#3f6a5a', '#4f6f86'], wall: '#8a7f72',
    church: { wall: '#ece6d8', roof: '#7d7f81', roofOf: 'iron', spire: 0, copper: 0 },
    ground: { grass: ['#8a8160', '#a09576', 1], meadow: ['#8a8160', '#a09576', 1], scrub: ['#6d6b50', '#878064', 1], forest: ['#575a3e', '#6b694c', 1],
      heath: ['#878064', '#9b8f72', 1], sand: ['#a58d70', '#b9a688', 1], rock: ['#9a6b4c', '#b58a62', 1] },
    leaf: { broad: ['#596044', '#656a4c', '#4f573f'], bush: ['#575d44', '#64684c', '#6c6e54'], olive: ['#666c52', '#70755a', '#5d634b'] },
    trees: { orchard: { fruit: 1 }, forest: { olive: 0.45, holm: 0.2, bush: 0.35 }, scrub: { bush: 0.7, olive: 0.3 }, heath: { bush: 0.8, olive: 0.2 },
      open: { olive: 0.35, bush: 0.65 }, rest: { olive: 0.4, broad: 0.3, bush: 0.3 }, map: { broad: 0.5, olive: 0.5 } },
    raptor: 'vulture', waders: { stork: 0.04 },
    herds: { open: { zebra: 0.3, deer: 0.24 }, farm: { goat: 0.15, cow: 0.1 }, scrub: { zebra: 0.22, deer: 0.24 }, heath: { zebra: 0.22, deer: 0.24 },
      forest: { deer: 0.1, monkey: 0.06 }, rock: { goat: 0.05 }, water: { duck: 0.35 } } },
  // Jebel Hafeet, by its photos: gravel plains and bare limestone, sand to
  // brown, pale and a little pink up the mountain, brown asphalt (hafeet #5329 #8374 #9897 #14465); clipped trees and palms where they are watered; a
  // barrier of pale concrete on both sides of the climb (stretches.js). Al Ain: low blocks with flat roofs behind walls.
  desert: { garden: [['wall', 1.9], ['wall', 1.6]], yards: false,
    cut: { wall: 0, rock: 1 }, stone: '#d3cdbf', soil: '#b89d78', dry: true, hill: true, bare: 'rock',
    road: '#6d635c', gravel: '#c7b18c', verge: '#b3a083',
    row: null, trim: ['#e2dac8', '#cfc4ad'], gutter: null, parapet: 0.9, plinth: ['#b5a68c', '#c9bda6'], foot: 0.4, window: [1, 1.5], panes: ['pane', 'pair'], deep: 0.2,
    porch: 0.2, dormers: 0, chimneys: 0, skylights: 0, shops: 0.15,
    walls: ['#e6d9bf', '#dccbab', '#efe8d8', '#cfb996'], roofs: ['#b9ab93', '#a89a83'], floors: [2, 1, 2, 3], shapes: ['flat'], frame: '#8a7a64',
    doors: ['#6b4a32', '#8a8f92', '#3f5a6a'], wall: '#d8c9ab', church: null,
    ground: { grass: ['#8c8a56', '#b39d73', 1], meadow: ['#b09a70', '#c0a982', 1], scrub: ['#b19a72', '#c3ad86', 1], heath: ['#b19a72', '#c3ad86', 1],
      forest: ['#8a8456', '#a5946a', 1], farm: ['#7f8450', '#a8986a', 1], sand: ['#b8a283', '#cbb799', 1], rock: ['#ae9a84', '#cbbca7', 1], town: ['#b7a27c', '#c7b38d', 1],
      wet: ['#8a8a58', '#a89a70', 1] },
    leaf: { broad: ['#52633a', '#5d6d42', '#485935'], bush: ['#6b7048', '#777a53', '#5f6641'], palm: ['#66743f', '#707d48', '#5c6a3a'] },
    trees: { orchard: { palm: 1 }, forest: { palm: 0.5, broad: 0.3, bush: 0.2 }, scrub: { bush: 1 }, heath: { bush: 1 }, open: { bush: 1 },
      rest: { palm: 0.5, broad: 0.5 }, map: { palm: 0.6, broad: 0.4 } },
    raptor: 'vulture',
    herds: { open: { goat: 0.2 }, farm: { goat: 0.12 }, scrub: { goat: 0.12, deer: 0.06 }, sand: { goat: 0.05 }, rock: { goat: 0.07 }, water: { duck: 0.2 } } },
  // Sun Moon Lake, by its photos: a wall of broad trees, bamboo and ferns, betel
  // palms in ranks for an orchard, retaining walls green with moss; blocks of
  // three and four floors, tiled or grey, shops below, sheds of iron on the roof.
  subtropic: { garden: [['wall', 1.2], ['rails', 1.4], null], yards: false,
    cut: { wall: 0.55, rock: 0.05 }, stone: '#6f744f', soil: '#8a6f50', hill: true,
    road: '#6f6e6b', gravel: '#b3a48a', verge: '#5f6a39', cobble: '#87807a',
    row: [4.5, 6], trim: ['#b9b5ac', '#8d8a84'], gutter: null, parapet: 0.9, plinth: ['#7a7772', '#8f8a80'], foot: 0.3, window: [1.6, 1.3], panes: ['pair', 'pane'],
      round: ['plain'],
    deep: 0.1, porch: 0.5, balconies: 0.35, railing: 'rails', dormers: 0, chimneys: 0, skylights: 0, shops: 0.5, stalls: true,
    shopWalls: ['#b8483a', '#3f7f6a', '#d9b04a', '#e4e0d6', '#4f7f9a', '#8f8a80'],
    walls: ['#cfcac0', '#c3bcae', '#d9cfbc', '#b3aea4', '#c7ab93'], roofs: ['#8f9290', '#6f8f84', '#9a5a48', '#7d7f81'], roofing: 'iron',
    floors: [3, 3, 4, 2], shapes: ['flat', 'flat', 'flat', 'gabled'], pitch: 16, eaves: 0.4, frame: '#a4a9ad', doors: ['#8a8f92', '#6b4a32', '#3f5a6a'], wall: '#a8a69c',
      church: null,
    ground: { ...TROPIC, forest: ['#33462a', '#425230', 1], sand: ['#a38a68', '#b39c7a', 1], farm: ['#6f8040', '#87904e', 1] },
    leaf: { ...TROPIC_LEAF, broad: ['#4a6034', '#546c38', '#415630', '#64793f'] },
    trees: { orchard: { palm: 1 }, forest: { broad: 0.62, beech: 0.12, bush: 0.16, palm: 0.1 }, scrub: { bush: 0.8, broad: 0.2 }, open: { broad: 0.5, palm: 0.5 },
      rest: { broad: 0.8, palm: 0.2 }, map: { broad: 0.85, palm: 0.15 } },
    raptor: 'eagle', waders: { heron: 0.08 },
    herds: { open: { goat: 0.15 }, scrub: { goat: 0.08 }, forest: { monkey: 0.06 }, water: { duck: 0.35 } } },
  // A volcano, Tenerife's by its photos: white and ochre blocks with flat roofs by the sea, dry terraces, then a wood of
  // Canary pines on brown needles, and above it bare lava, brown to black, with cushions of broom.
  lava: { garden: [['wall', 1], ['wall', 1.3], null], yards: false,
    cut: { wall: 0.1, rock: 0.9 }, stone: '#6d6157', soil: '#8a6a4c', dry: true, hill: true, bare: 'rock',
    road: '#5d5b59', gravel: '#7d7268', verge: '#8a7650', cobble: '#6f6b66',
    row: [6, 10], trim: ['#d9d0bf', '#b9a98f'], gutter: null, parapet: 0.8, plinth: ['#8f8475', '#a89b88'], foot: 0.3, window: [1, 1.3], panes: ['pair', 'pane'], deep: 0.18,
    shuts: 0.3, porch: 0.1, dormers: 0, chimneys: 0.1, skylights: 0, shops: 0.15,
    walls: ['#ece7dc', '#e3d8c2', '#d9b98c', '#efe9dd', '#cfa27c'], roofs: ['#9c6a50', '#8d5c44', '#a89a86'], floors: [2, 1, 2, 3], shapes: ['flat', 'flat', 'hipped'], pitch: 20,
    eaves: 0.3, frame: '#8a6f54', doors: ['#6b4a32', '#3f5f4a', '#4f6f86'], shutters: ['#5f7f5a', '#7a5232'], wall: '#7d7063', church: CHURCH_SOUTH,
    ground: { rock: ['#5d5148', '#85705c', 1], scrub: ['#716749', '#7f6d58', 1], heath: ['#716749', '#7f6d58', 1], grass: ['#837650', '#8c7a60', 1],
      meadow: ['#837650', '#8c7a60', 1], forest: ['#6a563b', '#806a4a', 1], sand: ['#8d7a63', '#a58f74', 1], farm: ['#8a7a55', '#9c8a65', 1] },
    leaf: { broad: ['#52633a', '#5d6d42'], pine: ['#4c5c34', '#58683c'], bush: ['#6c7349', '#7a7e55', '#5f6741'], palm: ['#66743f', '#707d48', '#5c6a3a'] },
    trees: { orchard: { fruit: 0.7, palm: 0.3 }, forest: { pine: 1 }, scrub: { bush: 0.95, palm: 0.05 }, heath: { bush: 1 }, open: { bush: 0.8, palm: 0.2 },
      rest: { palm: 0.65, bush: 0.3, broad: 0.05 }, map: { palm: 0.9, broad: 0.1 },
      high: [[700, { pine: 0.75, bush: 0.25 }], [1960, { bush: 1 }, 0.5]] },
    raptor: 'eagle',
    herds: SOUTH },
};
for (const k in REGIONS) REGIONS[k] = { ...BASE, ...REGIONS[k] };
// Where a country builds otherwise than the rest of its region: 'style LAND'.
export const OWN = {
  // Bled and the Vršič: white, cream and yolk-yellow render, white balconies
  // or a few of dark wood, grey and red-brown roofs (Bled 0.9, Mlino).
  'tyrol SI': { walls: ['#e6e1d4', '#e0d3b4', '#d2a858', '#e6e1d4', '#d9d3c6'], upper: ['#5f4632'], uppers: 0.12, pitch: 36, eaves: 0.75,
    roofs: ['#5a5653', '#7b4b3c', '#505153', '#6e5546'],
    shapes: ['gabled', 'half_hipped', 'hipped'], shutters: ['#4f6a4a', '#6b4a32'], shuts: 0.45, balcony: ['#dcd8cc', '#5b4532', '#dcd8cc'], balconies: 0.45, flowers: 0.6,
      front: 'plaster' },
  // Günterstal and the Black Forest: white villas under steep dark or red roofs with clipped gables; firs and spruces with
  // beech among them, all spruce at the top.
  'tyrol DE': { walls: ['#e6e1d4', '#e0d9c8', '#e9e4d8', '#d8c79f'], uppers: 0.18, pitch: 48, eaves: 0.65, roofs: ['#4c4643', '#7a4437', '#505153', '#6a4a3c'],
    roofing: 'roof_tiles',
    shapes: ['half_hipped', 'gabled', 'half_hipped', 'hipped'], round: ['sandstone', 'plain', 'white'], shutters: ['#3f6a4a', '#5f6f7a', '#7a4a34'], shuts: 0.7,
      balconies: 0.25, flowers: 0.35,
    dormers: 0.5, dormer: '#d8d2c4', skylights: 0.3,
    trees: { ...ALPINE, forest: { beech: 0.4, fir: 0.25, spruce: 0.2, broad: 0.15 },
      high: [[600, { spruce: 0.45, fir: 0.3, beech: 0.25 }], [1000, { spruce: 0.8, beech: 0.2 }]] } },
  // The Stelvio's hotels: cream and white blocks under low roofs.
  'tyrol IT': { walls: ['#d8c9a8', '#e6e1d4', '#dcc9a4', '#e0d9c8'], uppers: 0.25, balconies: 0.45 },
  // The Furka: granite rubble below or all the way up, green shutters (Belvédère, Gletsch).
  'tyrol CH': { walls: ['#a39d8e', '#e6e1d4', '#aaa394', '#dfd8c8'], front: ['stone', 'plaster', 'stone', 'plaster'], uppers: 0.35, shutters: ['#3f6a4a'], shuts: 0.9,
    frame: ['#8a3a30', '#e8e2d4'] },
  // Lavaux, its vineyards on walls (vevey #1114 #10024 #21161 #23388): three floors wall to wall, cream to yellow, wide eaves over a wooden gallery, green shutters.
  'vosges CH': { inner: OLD_HILL, cut: { wall: 0.75, rock: 0.15 },
    walls: ['#e2d8c0', '#d9c898', '#e6dfcc', '#cfc1a2', '#dccfb0'], floors: [3, 3, 2], eaves: 0.8, row: [6, 9], shutters: ['#4f6f52', '#5f7f6a', '#8a8f86'],
    balconies: 0.4 },
  // Copenhagen: blocks of five floors, red and yellow brick by turns with render in cream, white and grey, white windows,
  // steep roofs of red tiles or slate (photos of the lap at 0.6, 4.0, 9.8).
  'paris DK': { walls: ['#8f4f3d', '#e2dccb', '#a5654a', '#c9b283', '#d5d1c6', '#7f4a3c'], front: ['brick', 'plaster', 'brick', 'brick', 'plaster', 'brick'],
    roofs: ['#8a4a38', '#4f5357', '#7f4536', '#5d6369'], roofing: ['roof_tiles', 'slate', 'roof_tiles', 'slate'], shapes: ['gabled', 'mansard'], floors: [5, 5, 4, 6],
    frame: '#f2f0ea', shutters: null, balconies: 0.25, cornice: false, round: ['plain', 'bricks'], cobble: '#857d74', wall: 'brick',
    church: { wall: 'brick', roof: '#5f8f7a', spire: 0.65, copper: 0.8 } },
  // The Romsdal: houses of boards, white, red and ochre, on a foot of stone; birch and planted spruce in the valley, low birch up the
  // slopes, bare grey rock from some 500 m (Trollstigen 2.9, 7.9, 13.1, 18.4).
  'highland NO': { walls: ['#e6e2d6', '#8a4438', '#e2dcc8', '#c39a56', '#6f4638', '#dedad0'], front: 'wood', roofs: ['#4a4c50', '#6a4438', '#54575a'], roofing: 'roof_tiles',
    garden: [['hedge', 1], null, null, null], floors: [1, 2, 2], eaves: 0.5, barge: 0.4, chimneys: 0.6, chimney: 'brick', window: [1.1, 1.25], panes: ['pair', 'cross'],
    cut: { wall: 0.1, rock: 0.75 }, stone: '#77746f', road: '#83827e', church: { wall: '#e6e2d6', roof: '#474a4e', spire: 0.65, copper: 0 },
    ground: { grass: ['#626c3d', '#7d7a50', 1], meadow: ['#69773f', '#80804f', 0.9], forest: ['#4f5c33', '#65693f', 1], rock: ['#6f6d69', '#8b8882', 1],
      heath: ['#5f6a3a', '#777646', 1], scrub: ['#5a6838', '#737a45', 1],
      wet: ['#646838', '#7d7248', 1] },
    trees: { forest: { birch: 0.5, spruce: 0.3, broad: 0.2 }, open: { birch: 0.7, broad: 0.3 }, scrub: { birch: 0.5, bush: 0.5 }, heath: { birch: 0.3, bush: 0.7 },
      wet: { bush: 0.6, birch: 0.4 }, orchard: { fruit: 1 }, rest: { birch: 0.6, broad: 0.25, spruce: 0.15 }, map: { birch: 0.6, broad: 0.4 },
      high: [[260, { birch: 0.75, bush: 0.25 }, 0.6], [480, { bush: 0.8, birch: 0.2 }, 0.2], [700, null]] },
    herds: { ...HERDS, open: { sheep: 0.35, brown: 0.12, goat: 0.1 }, farm: { sheep: 0.2 }, heath: { sheep: 0.2 }, scrub: { sheep: 0.15 }, rock: { sheep: 0.08 },
      water: { gull: 0.2 } } },
  // The Curonian Spit: fishermen's houses of boards, brown-red with white and blue trim, under red tiles; tall pine woods with birch among it,
  // pale sand under thin grass (Neringa 4.0, 14.6, 25.2, 27.9).
  'coast LT': { ditches: 0, dry: true, garden: [['pickets', 0.9], ['hedge', 1], null], walls: ['#7a4436', '#8a4f3a', '#6b4a38', '#c7a86a', '#5f7f95'], front: 'wood', footOf: null,
    roofs: ['#8f4c3a', '#7f4536', '#9a5a44'], trim: ['#e6e2d6', '#4f7f9f'], frame: '#e8ece8', shutters: ['#4f7f9f', '#e2ded2'], shuts: 0.5, brickFarms: false,
      floors: [1, 1, 2],
    path: '#8f8d88', verge: '#8a8358', road: '#87868a', pollards: false,
    ground: { heath: ['#8a8a5a', '#a39a6e', 1], scrub: ['#7f8252', '#9a946a', 1], sand: ['#c9b98f', '#d6c8a2', 1], grass: ['#7f8450', '#99946a', 1], meadow: ['#7f8450',
      '#99946a', 1],
      forest: ['#5d6638', '#7d7a4c', 1] },
    trees: { ...LOW, forest: { pine: 0.8, birch: 0.15, broad: 0.05 }, open: { pine: 0.5, bush: 0.5 }, scrub: { pine: 0.55, bush: 0.45 }, heath: { pine: 0.5, bush: 0.5 },
      rest: { pine: 0.5, birch: 0.3, broad: 0.2 }, map: { pine: 0.5, birch: 0.5 } },
    herds: { ...HERDS, open: { deer: 0.06 }, heath: { deer: 0.05 }, forest: { deer: 0.05 }, scrub: {}, sand: { gull: 0.4 }, water: { gull: 0.25, duck: 0.12, swan: 0.05 } } },
  // The Vysočina, as it is known, no photo: woods of spruce, houses in render under red tiles.
  'tyrol CZ': { walls: ['#e6ddc4', '#dcc79a', '#e4d0b8', '#d5d3c8'], uppers: 0.1, pitch: 42, eaves: 0.45, roofs: ['#8a4a38', '#7a4437', '#5a5653'],
      roofing: 'roof_tiles', balconies: 0.1,
    flowers: 0.2, shutters: null, trees: { ...ALPINE, forest: { spruce: 0.85, pine: 0.08, birch: 0.07 }, high: [[2350, null]] } },
  // Podhale: steep high roofs of brown-red sheet or tiles, gables and upper floors of honey-brown wood over a foot of stone;
  // spruce, and broad trees by the streams (Tatra 4.3, 7.1, 21.3, 26.9).
  'tyrol PL': { cut: { wall: 0.1, rock: 0.2 },
    walls: ['#e2d9c4', '#b98a52', '#d9c9a8', '#a87445'], front: ['plaster', 'wood', 'plaster', 'wood'], upper: ['#9a6a3e', '#8a5a36', '#a87a4c'],
      uppers: 0.75, pitch: 50, eaves: 0.7,
    roofs: ['#6b3f38', '#5c4238', '#4c4a4c', '#7a4a3f'], roofing: 'iron', shapes: ['gabled', 'half_hipped', 'gabled'], shutters: null, balconies: 0.6, dormers: 0.5,
      dormer: '#8a5a36',
    trees: { ...ALPINE, forest: { spruce: 0.75, broad: 0.15, birch: 0.1 }, high: [[900, { spruce: 0.95, larch: 0.05 }]] } },
  // The bay of Kotor: houses of pale limestone and cream render under red tiles, green shutters; oak and hornbeam scrub with black pines, white rock
  // (Kotor 2.8, 12.1, 15.8, 19.5).
  'mallorca ME': { walls: ['#cdc4b0', '#e2d6bd', '#b9b09c', '#e6dcc8'], front: ['stone', 'plaster', 'stone', 'plaster'], roofs: ['#a0553a', '#944c36', '#a8644a'],
      floors: [2, 3, 2],
    stone: '#b9b6ab', cut: { wall: 0.1, rock: 0.55 }, road: '#77766f', verge: '#8a7f55', shutters: ['#4f6f52', '#5f7f5a'],
    ground: { rock: ['#aeaca2', '#c2c0b6', 1], scrub: ['#5c6a40', '#807f54', 1], heath: ['#5c6a40', '#807f54', 1], grass: ['#7c8048', '#958c58', 0.8],
      meadow: ['#7c8048', '#958c58', 0.8], forest: ['#4c5a30', '#6b6c42', 1] },
    trees: { orchard: { olive: 1 }, forest: { broad: 0.5, pine: 0.3, bush: 0.2 }, scrub: { bush: 0.7, broad: 0.2, pine: 0.1 }, open: { broad: 0.6, bush: 0.4 },
      rest: { cypress: 0.25, broad: 0.4, palm: 0.1, olive: 0.25 }, map: { broad: 0.5, palm: 0.2, cypress: 0.3 }, high: [[600, { broad: 0.35, pine: 0.35, bush: 0.3 }, 0.7]] },
    herds: { ...SOUTH, open: { goat: 0.2, sheep: 0.15 }, scrub: { goat: 0.12 }, forest: {}, water: { gull: 0.25 } } },
  // Asmara and its escarpment, from what is known of it, no photo: terraces of dry
  // brown earth, gum trees and juniper; the city's plain blocks of two to four floors
  // under flat roofs, cream, ochre and faded pastels.
  'savanna ER': { thicket: false,
    cut: { wall: 0.45, rock: 0.45 }, stone: '#9c8f7a', soil: '#8f7355', row: [9, 14], floors: [2, 2, 1, 3], shapes: ['flat', 'flat', 'flat', 'gabled'],
      parapet: 0.7,
    walls: ['#e3cfa3', '#d9b884', '#efe4cc', '#cf9f7a', '#c7c9b4', '#d8a68c'], roofs: ['#a59a88', '#8a5a48'], shutters: ['#5f7f5a', '#6d8a99', '#7a5a3c'], shuts: 0.6,
      balconies: 0.35,
    railing: 'rails', garden: [['wall', 1.5], ['wall', 1.2], null], shops: 0.45, stalls: false,
    ground: { grass: ['#857a55', '#9d8d68', 1], meadow: ['#857a55', '#9d8d68', 1], scrub: ['#776f4d', '#918262', 1], forest: ['#5f623f', '#77704f', 1],
      heath: ['#857a55', '#9d8d68', 1],
      farm: ['#94815d', '#a8926d', 1], sand: ['#a08a68', '#b39d7a', 1], rock: ['#857762', '#9a8a72', 1], town: ['#9c8d70', '#ad9d7f', 1] },
    trees: { orchard: { olive: 1 }, forest: { cypress: 0.35, gum: 0.35, bush: 0.3 }, scrub: { bush: 0.85, cypress: 0.15 }, open: { gum: 0.5, bush: 0.5 },
      rest: { gum: 0.5, palm: 0.25, broad: 0.25 }, map: { palm: 0.5, gum: 0.5 } },
    herds: { open: { goat: 0.3, donkey: 0.1, cow: 0.08 }, farm: { goat: 0.12, donkey: 0.1 }, scrub: { goat: 0.25 }, forest: { monkey: 0.06 }, rock: { goat: 0.12 } } },
  // The Padang and Marina Bay: pale stone and glass, how high the map says; rain
  // trees and palms over clipped grass (photos of the lap).
  'subtropic SG': { towers: true, hill: false, road: '#8b8a86', verge: '#66743f', garden: [['hedge', 0.8], null, null], yards: true, floors: [4, 3, 4], shapes: ['flat'], row: null,
    walls: ['#dcd8ce', '#c9c6be', '#b7bcbf', '#e6e1d4', '#a9b2b8'], window: [1.8, 1.7], balconies: 0, stalls: false, shops: 0.2, cornice: true, stone: '#b9b5a8', soil: '#8a6f50',
    trees: { forest: { oak: 0.6, broad: 0.25, palm: 0.15 }, rest: { oak: 0.55, palm: 0.25, broad: 0.2 }, map: { oak: 0.55, palm: 0.45 }, scrub: { bush: 1 } },
    herds: { open: { monkey: 0.02 }, water: { duck: 0.1 } } },
  // Yangshuo: grey limestone towers grown over (yangshuo #4060 #13640 #16140)
  // with scrub, rice in the fields between them, bamboo by the river; bare
  // concrete and white houses of three and four floors.
  'subtropic CN': { bare: 'farm', stone: '#9a998d', cut: { wall: 0.2, rock: 0.5 }, walls: ['#d9d5cb', '#c3bfb6', '#e4e0d6', '#b5aea3', '#cbb9a0'],
    roofs: ['#6f716f', '#5f6366', '#8a8a86'],
    roofing: 'roof_tiles', shapes: ['flat', 'flat', 'gabled'], pitch: 24,
    ground: { ...TROPIC, forest: ['#41552f', '#54633a', 1], farm: ['#748a3f', '#90994f', 1], rock: ['#83837a', '#9b9a8f', 1], scrub: ['#58693a', '#6f7a47', 1] },
    herds: { open: { brown: 0.15 }, farm: { brown: 0.06 }, water: { duck: 0.45 } } },
  // Chamarel and Le Morne, by a few photos: houses of concrete, one and two floors
  // under flat roofs; walls of dark basalt; filaos and palms by the lagoon, sugar cane.
  'rio MU': { floors: [1, 2, 2], shapes: ['flat', 'flat', 'flat', 'hipped'], stone: '#6d6a62', soil: '#8a5c42', garden: [['wall', 1.2], ['hedge', 1.4], ['wall', 1.5]],
      shops: 0.2,
    cut: { wall: 0.2, rock: 0.4 }, road: '#7d7a74',
    ground: { ...TROPIC, farm: ['#76893f', '#8d9a4b', 1], sand: ['#c6b58f', '#d6c8a6', 1] },
    trees: { orchard: { fruit: 1 }, forest: { broad: 0.62, bush: 0.2, palm: 0.1, pine: 0.08 }, open: { broad: 0.5, palm: 0.3, pine: 0.2 }, rest: { broad: 0.6, palm: 0.3,
      pine: 0.1 },
      map: { broad: 0.6, palm: 0.4 }, shore: { palm: 0.7, pine: 0.3 } },
    herds: { open: { deer: 0.15, goat: 0.1 }, forest: { monkey: 0.08 }, scrub: { deer: 0.1 }, water: { duck: 0.2 } } },
  // Rio itself: Copacabana and Ipanema lie level behind their beach.
  'rio BR': { towers: true },
  // Bogotá's own streets: blocks of four to eight floors wall to wall, shops below (bogota #3731), nearly all of bare brick, orange to
  // brown, the rest cream and grey.
  'andes CO': { shopWalls: ['#a8573f', '#b5694a', '#9c4f3a', '#d9cdb2', '#a9764f', '#b9b2a4'],
    inner: { old: 34, floors: [5, 7, 4, 8, 3], shapes: ['flat'], garden: [null, null], shops: 0.6 } },
  // Mexico City, by its photos: render in ochre, cream and red over two and three floors
  // under flat roofs, shops below all along the street, ash trees and palms along the avenues (mexico #14554 #17353).
  'andes MX': { old: 16, hill: false, garden: [['rails', 1.6], ['wall', 1.8], null], floors: [2, 3, 3, 2, 4], shapes: ['flat'],
    front: ['plaster', 'plaster', 'plaster', 'brick', 'plaster', 'plaster'], roofing: 'iron',
    walls: ['#d9a04f', '#e3d3b4', '#c9c0b0', '#b5634a', '#d8cfc0', '#cfa98a'], shops: 0.6,
    shopWalls: ['#d9cdb2', '#c9a06a', '#b5694a', '#a9b0ac', '#d8cfc0'], road: '#7e7d7a', window: [1.9, 1.6], bay: 2.9, balconies: 0.25, railing: 'rails',
    trees: { forest: { broad: 0.8, gum: 0.2 }, rest: { broad: 0.8, palm: 0.2 }, map: { broad: 0.85, palm: 0.15 } },
    herds: { open: { horse: 0.04 }, water: { duck: 0.3 } } },
  // Antigua and its villages, by their photos: one floor, wall to wall, white,
  // ochre and red over a darker foot, barred windows, wide eaves of old tiles;
  // coffee under shade trees between; no grass among the houses (antigua #5982 #8774 #18345).
  'andes GT': { garden: [['wall', 1.9], ['wall', 1.7], null], floors: [1],
    shopWalls: ['#efeae0', '#d9a94a', '#b5553f', '#c98a5a', '#dfd3bd'], shapes: ['gabled', 'gabled', 'flat'], pitch: 20, eaves: 0.7, row: [8, 13],
    front: 'plaster', walls: ['#efeae0', '#e0b04a', '#efeae0', '#b5553f', '#e3c79a', '#d98a5a'], roofs: ['#925c44', '#84523f', '#8f6a52'], roofing: 'roof_tiles',
    plinth: ['#8a3a2f', '#7a6a5a', '#b58a3a'], foot: 0.9, panes: ['bars'], window: [1.1, 1.5], doors: ['#5a3d2a', '#6b4a32'], shops: 0.3, wall: '#e6dfd0',
    cobble: '#6f6b64',
    ground: { ...TROPIC, orchard: ['#3f5429', '#4c6030', 1], town: ['#8d8474', '#a2977f', 1] },
    trees: { orchard: { fruit: 0.7, broad: 0.3 }, forest: { broad: 0.6, pine: 0.3, bush: 0.1 },
      scrub: { bush: 0.9, broad: 0.1 }, rest: { broad: 0.8, pine: 0.2 }, map: { broad: 0.8, palm: 0.2 } } },
  // The plateau of Maras, by two photos and what is known of it: houses and walls
  // of red adobe under tiles, red-brown fields, gum trees in rows, no woods.
  'andes PE': { garden: [['wall', 1.6], ['wall', 1.4], null], cut: { wall: 0.05, rock: 0.3 }, soil: '#9a6a4a', stone: '#a5765a', verge: '#8f7a4e', gravel: '#b9a089',
    floors: [1, 2, 1, 2], shapes: ['gabled', 'gabled', 'flat'], front: ['plaster', 'brick', 'plaster', 'plaster'],
    walls: ['#a87355', '#b07f60', '#9a6749', '#d9cdb8'],
    roofs: ['#8f5a42', '#9a6349', '#7d7f81'], roofing: ['roof_tiles', 'roof_tiles', 'iron'], shops: 0.15, wall: '#a5765a', dry: true,
    ground: { grass: ['#8d8052', '#a3925f', 1], meadow: ['#8d8052', '#a3925f', 1], scrub: ['#7f744c', '#96855a', 1], heath: ['#8d8052', '#a3925f', 1],
      farm: ['#a07a50', '#b09a5e', 1], forest: ['#56613a', '#6b6d45', 1], rock: ['#8f7360', '#a58a74', 1], sand: ['#a98467', '#bb9a7c', 1] },
    trees: { orchard: { fruit: 1 }, forest: { gum: 0.9, bush: 0.1 }, scrub: { bush: 1 }, heath: { bush: 1 }, open: { gum: 0.5, bush: 0.5 }, rest: { gum: 0.8, broad: 0.2 },
      map: { gum: 0.8, broad: 0.2 } },
    herds: { open: { sheep: 0.3, cow: 0.1, donkey: 0.08 }, farm: { sheep: 0.1, donkey: 0.06 }, scrub: { sheep: 0.15 }, water: { duck: 0.3 } } },
  // Bandabou, by its photos: a wall of thorn trees and scrub along the road (curacao #7965 #11152 #20710 #36641), straw
  // on the verges, low houses in bright colours behind walls and rails.
  'rio CW': { garden: [['wall', 1.2], ['rails', 1.3], null], floors: [1], shapes: ['hipped', 'flat', 'gabled'], shops: 0.1, road: '#8d8c87', verge: '#8a8350', gravel: '#c9b48e',
    walls: ['#e0b04a', '#5fa09a', '#e6dfcc', '#d98a5a', '#7fa3b5', '#c9705a'], cut: { wall: 0, rock: 0.5 }, stone: '#a59a80', soil: '#9a7f5c', dry: true, thicket: true,
    ground: { grass: ['#8a8350', '#9c9260', 1], meadow: ['#8a8350', '#9c9260', 1], scrub: ['#5d6b38', '#747847', 1], heath: ['#5d6b38', '#747847', 1],
      forest: ['#4b5c30', '#5f6b3c', 1], sand: ['#cfc0a0', '#ded2b6', 1], rock: ['#9a8f78', '#aea38b', 1], sea: LAGOON },
    trees: { orchard: { fruit: 1 }, forest: { bush: 0.55, holm: 0.45 }, scrub: { bush: 0.75, holm: 0.25 }, heath: { bush: 1 }, open: { bush: 0.7, holm: 0.3 },
      rest: { broad: 0.6, palm: 0.4 }, map: { palm: 0.5, broad: 0.5 } },
    herds: { open: { goat: 0.35, donkey: 0.08 }, scrub: { goat: 0.15 }, farm: { goat: 0.12 }, water: { duck: 0.1 } } },
  // Bora Bora, as it is known, no photo: low houses with iron roofs in gardens of
  // palms and fruit trees, white coral sand, a dark green mountain.
  'rio PF': { garden: [['hedge', 1.2], null, null], floors: [1], shapes: ['hipped', 'gabled'], roofing: 'iron', roofs: ['#7d8f7a', '#8a5a48', '#7d7f81', '#5f7f8a'], shops: 0.1,
    walls: ['#efe9dc', '#dfe6dc', '#e6d3b0', '#cfdde0'], cut: { wall: 0.05, rock: 0.3 }, stone: '#6d6a62', soil: '#8a5c42',
    ground: { ...TROPIC, sand: ['#dccfb0', '#e8dec5', 1], sea: LAGOON },
    trees: { orchard: { palm: 1 }, forest: { broad: 0.65, palm: 0.25, bush: 0.1 }, scrub: { bush: 0.7, palm: 0.3 }, open: { palm: 0.8, broad: 0.2 },
      rest: { palm: 0.6, broad: 0.4 }, map: { palm: 0.7, broad: 0.3 } }, herds: { open: { horse: 0.05 }, water: { duck: 0.05 } } },
  // The red south of New Caledonia: earth red of nickel and iron, low dark scrub close along the road with pines standing out of it, no tall
  // wood where the map has one, bare hills, few houses (netcha #11500 #14280 #15680 #17060).
  'rio NC': { garden: [null, null], floors: [1], roofing: 'iron', cut: { wall: 0, rock: 0.5 },
    stone: '#8f5038', soil: '#99502f', gravel: '#a85c38', dirt: '#93634b', verge: '#8a5a3a', road: '#7b7571', dry: true, thicket: true, bare: 'sand',
    ground: { grass: ['#7a6a3e', '#94613a', 1], meadow: ['#7a6a3e', '#94613a', 1], scrub: ['#5f6236', '#87603a', 1], heath: ['#5f6236', '#87603a', 1],
      forest: ['#47542c', '#5c5f36', 1], sand: ['#99502f', '#ad6841', 1], rock: ['#8a4b32', '#a26345', 1], wet: ['#6d6638', '#87603a', 1], farm: ['#7a6a3e', '#94613a', 1],
      sea: LAGOON },
    trees: { forest: { bush: 0.9, spruce: 0.06, pine: 0.04 }, scrub: { bush: 1 }, heath: { bush: 1 }, open: { bush: 1 }, rest: { bush: 0.7, pine: 0.3 },
      map: { broad: 0.6, pine: 0.4 } }, leaf: { bush: ['#4b5334', '#565b3a', '#434b2e'] }, herds: { open: { deer: 0.1 }, water: { duck: 0.25 } } },
  // Saipan, as it is known, no photo: green over pale limestone, concrete houses
  // under flat roofs, flame trees and palms.
  'rio MP': { floors: [1, 1, 2], shapes: ['flat', 'flat', 'hipped'], roofing: 'iron', garden: [['hedge', 1], null, null], cut: { wall: 0.05, rock: 0.6 },
    stone: '#cbc4b2', soil: '#94603f', walls: ['#e6e1d4', '#d9d5cb', '#e3cfa8', '#c9d3cf'], shops: 0.15,
    ground: { ...TROPIC, sand: ['#dccfb0', '#e8dec5', 1], rock: ['#b8b09d', '#cbc4b2', 1], sea: LAGOON },
    trees: { orchard: { palm: 1 }, forest: { broad: 0.75, bush: 0.15, palm: 0.1 }, scrub: { bush: 0.8, broad: 0.2 }, open: { palm: 0.5, broad: 0.5 },
      rest: { palm: 0.4, broad: 0.6 }, map: { palm: 0.5, broad: 0.5 } }, herds: { open: { cow: 0.12, deer: 0.06 }, water: { duck: 0.05 } } },
  // Round Llao Llao, by its photos: dark woods of coihue, cypress and planted pines up to the
  // road (scrub on the map), among the houses too, verges of red-brown earth, broom, grey rock above; cabins of wood and stone;
  // banks grown over, no walls (bariloche #5087 #15262 #17297 #21367 #23402).
  'tyrol AR': { cut: { wall: 0.05, rock: 0.08 }, garden: [['rails', 1.1], ['hedge', 1.2], null],
    road: '#807f7c', verge: '#8a6a4a', soil: '#8f6547', gravel: '#b59a7c', floors: [1, 2, 1],
    upper: ['#7a5638', '#6b4a30', '#8a5a3a'], roofs: ['#4f6153', '#6b3f34', '#5a5d60'], roofing: 'iron', flowers: 0, balconies: 0.2,
    ground: { ...PASTURE, forest: ['#3c4a2a', '#55512f', 1], scrub: ['#6a6a3c', '#857a4a', 1], heath: ['#857a4a', '#968a5a', 1], grass: ['#7a7a48', '#8f8858', 1] },
    trees: { ...ALPINE, forest: { pine: 0.4, beech: 0.25, spruce: 0.2, cypress: 0.15 }, scrub: { beech: 0.3, cypress: 0.2, pine: 0.25, bush: 0.25 },
      open: { pine: 0.4, beech: 0.2, bush: 0.4 }, rest: { pine: 0.5, spruce: 0.25, beech: 0.25 }, map: { pine: 0.6, beech: 0.4 }, high: [[1400, { bush: 1 }, 0.4], [1650, null]] },
    raptor: 'vulture', herds: { ...HERDS, open: { cow: 0.12, horse: 0.12, sheep: 0.1 }, forest: { deer: 0.06 } } },
  // Up to Farellones, by its photos: thorn trees and cactus on tan slopes, cuts of
  // brown rock along the road, poplars by the river and in rows along the road; the slopes brown and grey, not yellow (farellones #7261 #21782 #24687 #30495).
  'california CL': { cut: { wall: 0.05, rock: 0.75 }, stone: '#94806a', soil: '#8f7355', road: '#8b8a86', verge: '#8a7a58', walls: ['#efe8da', '#b5694a', '#d9c9ab', '#8a6448'],
    ground: { ...DRY, grass: ['#857a60', '#998b70', 1], meadow: ['#857a60', '#998b70', 1], scrub: ['#7a6e58', '#8f8069', 1], heath: ['#7a6e58', '#8f8069', 1],
      rock: ['#8f7f72', '#a59588', 1], forest: ['#62603f', '#757050', 1] },
    rows: [0.3, { poplar: 0.7, broad: 0.3 }, 9],
    trees: { forest: { holm: 0.5, bush: 0.4, poplar: 0.1 }, scrub: { bush: 0.75, holm: 0.25 }, heath: { bush: 1 }, open: { bush: 0.8, holm: 0.2 },
      rest: { poplar: 0.4, holm: 0.3, broad: 0.3 }, map: { broad: 0.6, poplar: 0.4 } },
    herds: { open: { goat: 0.15, horse: 0.1, cow: 0.06 }, scrub: { goat: 0.12 }, rock: { goat: 0.05 } } },
  // The forest of Rotorua, by its photos: planted pines, tall and dark, tree ferns and
  // bush under them, green verges; houses of one floor as in Otago.
  'subtropic NZ': { ...REGIONS.otago, dry: false, cut: { wall: 0, rock: 0.1 }, soil: '#7a5f45', stone: '#8a8172', verge: '#66753a', gravel: '#a08565', road: '#77767a',
    ground: { ...PASTURE, forest: ['#37452a', '#4b5230', 1], scrub: ['#55653a', '#6b7443', 1] }, leaf: { ...TROPIC_LEAF, pine: ['#37482a', '#40512f', '#304026'] },
    trees: { forest: { pine: 0.6, broad: 0.15, palm: 0.1, bush: 0.15 }, scrub: { bush: 0.8, palm: 0.2 }, open: { broad: 0.6, pine: 0.4 }, rest: { broad: 0.6, pine: 0.4 },
      map: { broad: 0.6, pine: 0.4 } }, rows: null, herds: { ...HERDS, open: { sheep: 0.4, cow: 0.2 } } },
  // Above Lake Como: tall rendered houses, ochre, cream and pink, under low tiles; woods of chestnut.
  'vosges IT': { inner: OLD_HILL, walls: ['#dcc08c', '#e8dcc0', '#d8a98a', '#cfb48a', '#e6d3b0'],
    roofs: ['#8a5a45', '#7e5040', '#96664f', '#6f5a51'], roofing: 'roof_tiles', pitch: 22,
    floors: [3, 2, 3, 4], row: [7, 10], shutters: ['#4f6b4a', '#5f7f5a', '#6b4a32'], balconies: 0.4, balcony: '#3a3a38', railing: 'rails', brickFarms: false,
    trees: { forest: { broad: 0.62, beech: 0.18, oak: 0.2 }, open: { broad: 0.8, fruit: 0.2 }, orchard: { olive: 0.5, fruit: 0.5 }, scrub: { bush: 0.8, broad: 0.2 },
      rest: { broad: 0.7, cypress: 0.2, pine: 0.1 }, map: { broad: 0.9, cypress: 0.1 }, high: [[900, { beech: 0.6, spruce: 0.25, broad: 0.15 }]] } },
  // Round Girona: farms and villages of honey-grey stone, hills of holm and cork oak with Aleppo pines.
  'med ES': { walls: ['#cdb58c', '#d8c7a4', '#bfa985', '#e6dcc4', '#d2b48c'], front: ['stone', 'plaster', 'stone', 'plaster', 'stone'],
    church: { ...CHURCH_SOUTH, wall: '#cdb58c' },
    trees: { ...REGIONS.med.trees, forest: { holm: 0.5, pine: 0.26, oak: 0.16, broad: 0.08 }, open: { oak: 0.5, olive: 0.2, cypress: 0.3 } } },
  // Sintra and Cascais: white walls under orange tiles; stone pines by the sea, a damp wood of pines, gum trees, broad trees and cypresses
  // in the hills (sintra #13024 #24188).
  'med PT': { gravel: '#b39f85', walls: ['#efece4', '#e9e4d8', '#f2efe8', '#e8d3a6', '#e6c4b0'],
    roofs: ['#a8583a', '#9b5236', '#b0654a', '#8f4c34'], trim: ['#d9d2c2', '#c9bca4'],
    shutters: ['#4f6f52', '#6b4a32', '#6d8a99'], stone: '#a19c90', church: { ...CHURCH_SOUTH, wall: '#eeeae0' },
    trees: { ...REGIONS.med.trees, forest: { pine: 0.32, gum: 0.25, broad: 0.25, oak: 0.1, cypress: 0.08 }, open: { pine: 0.6, broad: 0.4 },
      rest: { pine: 0.4, broad: 0.45, cypress: 0.15 }, map: { broad: 0.7, pine: 0.3 } } },
  // Madrid's boulevards: six to eight floors of pale stone, cream render and pink brick, flat behind a parapet or under tiles, rows of planes.
  'paris ES': { walls: ['#ddd2bc', '#e4dccb', '#b98c70', '#cdbfa5', '#e8dfca'], roofs: ['#9c6248', '#8d563f', '#7a8289'], shapes: ['flat', 'hipped', 'flat', 'mansard'], pitch: 24,
    floors: [6, 7, 5, 8], dormers: 0.2, front: ['stone', 'plaster', 'brick', 'stone', 'plaster'], church: { ...CHURCH_SOUTH, wall: '#d9c6a4' } },
  // Rome: ochre, orange and cream render with shutters under low tiles; umbrella pines, cypresses, planes along the Tiber.
  'paris IT': { walls: ['#d2a06c', '#dcb98a', '#c98a5e', '#e4d3b0', '#d9a987'], roofs: ['#9c6a50', '#8d5c44', '#a87860'], roofing: 'roof_tiles',
    shapes: ['hipped', 'flat', 'gabled'], pitch: 18, floors: [5, 4, 5, 3], shuts: 0.85, shutters: ['#6b5a44', '#5f6f5a', '#7a5a42'],
    balconies: 0.15, dormers: 0, front: ['plaster', 'plaster', 'plaster', 'stone', 'plaster'],
    dry: true, verge: '#7f7a52', stone: '#a08a70', wall: '#b08a66', church: { ...CHURCH_SOUTH, wall: '#dccfb4' },
    trees: { ...REGIONS.paris.trees, forest: { pine: 0.5, holm: 0.3, broad: 0.2 }, open: { pine: 0.6, cypress: 0.4 }, rest: { pine: 0.45, broad: 0.35, cypress: 0.2 },
      map: { pine: 0.5, broad: 0.4, cypress: 0.1 } } },
  // The Etna: black and rust-brown lava, tracks of grey ash, woods of Corsican pine, oak and beech with white birches.
  'lava IT': { walls: ['#dcc08c', '#e4d6b8', '#cf9f7a', '#8a7f74'], roofs: ['#8a5a45', '#7e5040', '#96664f'], roofing: 'roof_tiles', shapes: ['gabled', 'hipped'],
    cut: { wall: 0.05, rock: 0.75 }, stone: '#514a45', soil: '#5a4c42', gravel: '#77706a', dirt: '#766d66', verge: '#6d6748', dry: false,
    ground: { ...REGIONS.lava.ground, rock: ['#3f3a37', '#5f544c', 1], scrub: ['#6b6a48', '#7c7452', 1], heath: ['#6b6a48', '#7c7452', 1], grass: ['#76754c', '#8b8459', 1],
      meadow: ['#76754c', '#8b8459', 1], forest: ['#574a36', '#6d5c43', 1], sand: ['#4f4843', '#655a51', 1] },
    trees: { orchard: { fruit: 1 }, forest: { pine: 0.6, oak: 0.25, broad: 0.15 }, scrub: { bush: 0.9, oak: 0.1 }, heath: { bush: 1 }, open: { oak: 0.5, bush: 0.5 },
      rest: { pine: 0.6, broad: 0.4 }, map: { broad: 0.6, pine: 0.4 },
      high: [[1300, { pine: 0.55, oak: 0.2, beech: 0.15, birch: 0.1 }], [1650, { pine: 0.45, beech: 0.35, birch: 0.2 }], [1950, { bush: 0.9, birch: 0.1 }, 0.4]] } },
};
for (const k in OWN) OWN[k] = { ...REGIONS[k.split(' ')[0]], ...OWN[k] };
for (const R of [REGIONS, OWN].flatMap(t => Object.values(t))) if (R.inner) R.inner = { ...R, ...R.inner, inner: null };

// The rules of a country's roads. mid: the line down the middle of its
// roads, {c: its colour, dash: [m of line, in every m] or none (solid),
// double: two}; a path has PATH's in every country;
// lesser: what a road of the third class has of them (tertiary) where that is otherwise, as stretches.js has it: {mid, edge};
// edge: the colour of the lines along the edges, edgeIn: how far in from the asphalt's edge they lie, m; rail: where the land falls
// away beside a mountain road, 'wall' a low stone wall, else a steel rail of
// this colour (tubes: of two tubes); posts: a post at the edge every 50 m beside a road with
// edge lines, [colour, its band, m high], or none; lamp: 'arm' a grey mast
// with its head out over the road, 'lantern' an old-fashioned one; sign: the
// town sign [rim, field, letters, in capitals]; kerb: a kerb along our road
// in town, [colour] or [two colours by turns], or none; wires: poles with
// wires along our road in town, the poles' colour, or none; masts: a
// railway under wires; stop: the bus stop's sign; post: its letter boxes; plates: the number plates of its cars, before and behind; left: one keeps left.
// The rhythm of a dashed line is the country's rule as we know it, not
// measured from the photos; 3 in every 12 m where we know of none.
const WHITE = '#dcdcd4', YELLOW = '#d2a13d', STEEL = '#9d9f9d', WOOD = '#7a5a3c', CONCRETE = '#a8a6a0';
const SIGN = ['#111111', '#ffffff', '#111111'];
const LAND = { mid: { c: WHITE, dash: [3, 12] }, lesser: null, edge: WHITE, edgeIn: 0.18, rail: STEEL, tubes: false, posts: null, lamp: 'arm', sign: SIGN, kerb: null, wires: null,
  masts: true, stop: '#e3c23a', plates: ['#e8e7e1', '#e8e7e1'], post: '#d9b02c' };
// The line down a cycle or foot path: white dashes, whatever the roads
// have (the Golden Gate's footway has no double yellow, Hawk Hill #4 #5).
export const PATH = LAND.mid;
export const LANDS = {
  // White on blue town signs; no poles or wires. On its roads of 60 km/h a broken line along each edge and none between (drenthe #4884,
  // amstel #8900 #9937, amsterdam #23245), on its main roads two unbroken ones (bollenstreek #1430 #18590, amstel #700, heuvelland #22200, oosterschelde #41487).
  NL: { mid: { c: WHITE, double: true }, lesser: { mid: null, edge: { dash: [1, 5], in: 0.5 } }, sign: ['#ffffff', '#1d4f91', '#ffffff'], post: '#d9762c',
    plates: ['#dcc46a', '#dcc46a'] },
  // Concrete poles with wires along the roads (Huy #3 #0 #8; Kwaremont #7
  // #1 #3 out of town, where we draw no wires). Its lesser roads have dashes down the middle and nothing along the edges
  // (ronde #18254, depanne #17062 #22312 #24937).
  BE: { lesser: { edge: null }, sign: ['#c8102e', '#ffffff', '#111111'], wires: CONCRETE, post: '#b03a30' },
  // A wall of stone or concrete beside the pass roads (Alpe #0 #4 #3),
  // lanterns, blue bus stops; town signs in capitals with a red rim.
  FR: { mid: { c: WHITE, dash: [3, 13] }, edgeIn: 0.55, rail: 'wall', lamp: 'lantern', sign: ['#c8102e', '#ffffff', '#111111', true], stop: '#2d5d8a' },
  // A steel rail (Calobra #6 #7 #8 #9; a stone wall at #1).
  ES: {},
  // A steel rail (sella #6993 #30301 #34963 #44286 #50114, prato #9364 #12039, ghisallo #1656 #34772 #38083); the walls of the Stelvio's
  // upper half are in stretches.js.
  IT: { post: '#b03a30' },
  // White dashes, a steel rail; red letter boxes.
  PT: { post: '#b03a30' },
  // A steel rail (Schauinsland #4 #8 #7 #6, Mosel #8 #6), white posts with
  // a black band (Schauinsland #1 #9 #8), black on yellow town signs.
  DE: { mid: { c: WHITE, dash: [6, 18] }, posts: ['#f2f2ee', '#1e1e1e', 1], sign: ['#111111', '#f2c230', '#111111'] },
  // A steel rail (Furka #2 #8 #0 #7 #3 #5); white on blue town signs.
  CH: { sign: ['#ffffff', '#1d4f91', '#ffffff'] },
  // A steel rail (edelweiss #5994 #10789 #15584 #22776 #25174), white posts with a black band (#3596 #8391).
  AT: { posts: ['#f2f2ee', '#1e1e1e', 1] },
  // Limestone walls (Vršič #6 #8 #0).
  SI: { rail: 'wall' },
  // A double yellow line (Patios #6 #2 #4 #3), concrete poles with many
  // wires (#4 #8 #3).
  CO: { plates: ['#dcc46a', '#dcc46a'], mid: { c: YELLOW, double: true }, wires: CONCRETE, masts: false },
  // A double yellow line (Chinesa #6 #8), concrete poles with heavy bundles
  // of wires (#0 #8 #9 #6).
  BR: { mid: { c: YELLOW, double: true }, wires: CONCRETE, masts: false },
  // A yellow dashed line (#1), kerbs painted black and white (#9 #6 #2),
  // poles with wires; yellow plates behind (kigali2025 #43612).
  RW: { plates: ['#e8e7e1', '#d9b840'], mid: { c: YELLOW, dash: [3, 12] }, kerb: ['#2a2a2a', '#f0f0ea'], wires: CONCRETE, masts: false },
  // A yellow line along the edges (Chapman #7 #4 #6 #2 #0), stone walls on
  // the sea side (#8 #0 #4).
  ZA: { edge: YELLOW, rail: 'wall', post: '#b03a30' },
  // An orange line, white rails and poles with wires (Mikuni #3 #4 #5 #7 #15);
  // orange and white posts (Azami).
  JP: { mid: { c: '#c88148' }, rail: '#dfe1dd', posts: ['#f2f2ee', '#e8892e', 1], wires: '#8f8a80', post: '#b03a30' },
  // A yellow double line, white along the edges, poles of wood (Hell's Gate).
  KE: { plates: ['#e8e7e1', '#d9b840'], mid: { c: YELLOW, double: true }, wires: WOOD, masts: false },
  // White dashes, lamps over the middle of the street (Copenhagen 0.6, 5.2), red letter boxes.
  DK: { mid: { c: WHITE, dash: [5, 15] }, post: '#b03a30' },
  // Yellow down the middle where the road is wide enough; black posts for the snow (Trollstigen 7.9).
  NO: { mid: { c: YELLOW, dash: [3, 12] }, posts: ['#3a3a38', '#3a3a38', 1.6], masts: false, stop: '#2d5d8a', post: '#b03a30' },
  // White dashes and white edges on the main road (Neringa 19.9).
  LT: { masts: false },
  // As we know it, no photo.
  CZ: { mid: { c: WHITE, dash: [3, 9] }, post: '#d9762c' },
  // White dashes and edges, a steel rail, poles of wood with wires (Tatra 1.4, 7.1, 21.3); white on green town signs.
  PL: { mid: { c: WHITE, dash: [4, 12] }, sign: ['#ffffff', '#1f6b45', '#ffffff'], wires: WOOD, post: '#b03a30' },
  // White dashes, a steel rail (Kotor 6.5); black on yellow town signs.
  ME: { mid: { c: WHITE, dash: [3, 9] }, sign: ['#111111', '#f2c230', '#111111'], masts: false },
  // As we know it, no photo: walls of stone along the old Italian road.
  ER: { rail: 'wall', wires: WOOD, masts: false },
  // Broken white down the middle, a steel rail, poles of concrete (Chamarel).
  MU: { wires: CONCRETE, masts: false, post: '#b03a30' },
  // A yellow double line, a rail of tubes (Sun Moon Lake).
  TW: { mid: { c: YELLOW, double: true }, rail: '#87938c', tubes: true, wires: CONCRETE, post: '#3f7f5a' },
  // Up Jebel Hafeet a white double line, yellow along the edges, a wall of
  // concrete where the land falls away.
  AE: { mid: { c: WHITE, double: true }, edge: YELLOW, rail: 'wall', masts: false },
  // Yellow along the edges, kerbs painted black and white (Marina Bay).
  SG: { plates: ['#232326', '#232326'], edge: YELLOW, kerb: ['#2a2a2a', '#f0f0ea'], masts: false },
  // Dashes of yellow, kerbs (yangshuo #12420 #16140); blue plates.
  CN: { plates: ['#2d55a0', '#2d55a0'], mid: { c: YELLOW, dash: [4, 10] }, kerb: ['#c9c6be'], masts: false, post: '#3f7f5a' },
  // White dashes between the lanes, kerbs, yellow at the corners (Reforma #5 #8 #15).
  MX: { mid: { c: WHITE, dash: [5, 8] }, kerb: ['#c9c6be'], wires: CONCRETE, post: '#b03a30' },
  // White dashes far apart, white along the edges, poles with wires (Bandabou #2 #11 #31).
  CW: { mid: { c: WHITE, dash: [3, 9] }, wires: WOOD, masts: false, post: '#b03a30' },
  // One yellow line, white along the edges, poles with bundles of wires (Antigua #1 #6 #10).
  GT: { mid: { c: YELLOW }, wires: CONCRETE, masts: false },
  // A yellow double line, poles of wood (Circuito Chico #16 #19 #22).
  AR: { mid: { c: YELLOW, double: true }, wires: WOOD, masts: false },
  // As we know it: Maras has none, and one photo.
  PE: { mid: { c: YELLOW }, wires: CONCRETE, masts: false },
  // One yellow line, a steel rail in the bends (farellones #4356 #7261 #21782 #24687 #30495 #33400).
  CL: { mid: { c: YELLOW }, wires: CONCRETE, masts: false },
  // As we know them, no photo.
  PF: { wires: CONCRETE, masts: false, post: '#d9a92e' },
  NC: { masts: false, post: '#d9a92e' },
  MP: { mid: { c: YELLOW, double: true }, wires: CONCRETE, masts: false, post: '#35528a' },
  // White dashes down the middle, no posts along the edge (8 photos of the Bealach, 9 of London), red letter boxes.
  GB: { plates: ['#e8e7e1', '#d9b840'], mid: { c: WHITE, dash: [4, 6] }, masts: false, post: '#b3202a' },
  // White dashes down the middle (Willunga #1 #2 #3 #5 #8 #9; a double line
  // only in a bend, #4), white posts with red reflectors (#4 #2 #3).
  AU: { posts: ['#f2f2ee', '#c43c32', 1], masts: false, post: '#b03a30' },
  // White dashes down the middle (Crown #0 #2 #5 #7 #8 #9; a yellow line no
  // one may cross beside them only in a bend, #4), white posts with red tops
  // (#0 #4 #5 #9).
  NZ: { posts: ['#f2f2ee', '#c43c32', 1], masts: false, post: '#b03a30' },
  // A double yellow line (Hawk Hill #3 #0); wooden poles with wires.
  US: { mid: { c: YELLOW, double: true }, wires: WOOD, masts: false, post: '#35528a' },
  // A double yellow line (Mont Royal #6 #4 #9), high concrete kerbs (#3).
  CA: { mid: { c: YELLOW, double: true }, kerb: ['#c9c6be'], masts: false, post: '#b03a30' },
  // The rest as we know them, no photo. Broken yellow along the edges, white on green town signs, green letter boxes.
  IE: { edge: '#d2a13d', sign: ['#ffffff', '#1f6b45', '#ffffff'], mid: { c: WHITE, dash: [4, 8] }, wires: WOOD, masts: false, post: '#3f7f5a' },
  // Short dashes far apart, yellow letter boxes.
  SE: { mid: { c: WHITE, dash: [3, 12] }, sign: ['#ffffff', '#1d4f91', '#ffffff'], stop: '#2d5d8a' },
  FI: { wires: WOOD, post: '#d9762c' },
  // Yellow posts for the snow.
  IS: { posts: ['#d9b840', '#d9b840', 1], masts: false, post: '#b03a30' },
  LU: { sign: ['#c8102e', '#ffffff', '#111111'], plates: ['#dcc46a', '#dcc46a'], stop: '#2d5d8a' },
  HU: { posts: ['#f2f2ee', '#1e1e1e', 1], wires: WOOD, post: '#b03a30' },
  SK: { mid: { c: WHITE, dash: [3, 9] }, posts: ['#f2f2ee', '#1e1e1e', 1], wires: CONCRETE, post: '#d9762c' },
  RO: { wires: CONCRETE, post: '#b03a30' },
  BG: { wires: CONCRETE },
  GR: { sign: ['#ffffff', '#1d4f91', '#ffffff'], wires: WOOD, masts: false },
  // Black on yellow town signs, white posts.
  HR: { sign: ['#111111', '#f2c230', '#111111'], posts: ['#f2f2ee', '#1e1e1e', 1], wires: WOOD },
  UA: { wires: CONCRETE },
  RU: { posts: ['#f2f2ee', '#1e1e1e', 1], wires: CONCRETE, post: '#35528a' },
  TR: { sign: ['#ffffff', '#1d4f91', '#ffffff'], wires: CONCRETE, masts: false },
  // Yellow along the edges, kerbs in two colours, yellow plates.
  IL: { edge: YELLOW, kerb: ['#f0f0ea', '#35528a'], plates: ['#d9b840', '#d9b840'], masts: false, post: '#b03a30' },
  SA: { edge: YELLOW, kerb: ['#2a2a2a', '#d9b840'], rail: STEEL, masts: false },
  IR: { edge: YELLOW, kerb: ['#c9c6be'], wires: CONCRETE, masts: false },
  EG: { kerb: ['#2a2a2a', '#f0f0ea'], wires: CONCRETE, masts: false },
  MA: { kerb: ['#b03a30', '#f0f0ea'], wires: CONCRETE, masts: false },
  GH: { wires: WOOD, masts: false },
  // Kerbs painted black and white, or black and yellow; poles with bundles of wires.
  IN: { kerb: ['#2a2a2a', '#f0f0ea'], wires: CONCRETE, plates: ['#e8e7e1', '#e8e7e1'], post: '#b03a30' },
  TH: { mid: { c: YELLOW, dash: [3, 12] }, kerb: ['#f0f0ea', '#b03a30'], wires: CONCRETE, masts: false, post: '#b03a30' },
  VN: { mid: { c: YELLOW, dash: [3, 9] }, wires: CONCRETE, masts: false },
  ID: { kerb: ['#2a2a2a', '#f0f0ea'], wires: CONCRETE, masts: false, post: '#d9762c' },
  MY: { plates: ['#232326', '#232326'], mid: { c: WHITE, dash: [3, 8] }, wires: CONCRETE, masts: false, post: '#b03a30' },
  PH: { wires: CONCRETE, masts: false },
  HK: { plates: ['#e8e7e1', '#d9b840'], mid: { c: WHITE, double: true }, kerb: ['#c9c6be'], post: '#3f7f5a' },
  KR: { mid: { c: YELLOW, double: true }, kerb: ['#c9c6be'], wires: CONCRETE, post: '#b03a30' },
  JM: { wires: WOOD, masts: false, post: '#b03a30' },
  FJ: { wires: WOOD, masts: false, post: '#b03a30' },
};
for (const k in LANDS) LANDS[k] = { ...LAND, ...LANDS[k], left: LEFT.has(k) };

// From how high a road is one of the mountains, m: the Alps' and Tyrol's passes and Schauinsland, not the Ballon d'Alsace and Lavaux.
export const MOUNTAIN = 1200;
// Above it no trees grow at a latitude, m: some 2100 in the Alps.
export const treeline = lat => 3600 - 1500 * Math.min(1.8, (lat / 46) ** 2);

// What is written on its shops, by language, as there: their names are no
// words of the app's own; English where they write in letters we do not read. SIGNS.all of them, the first SIGNS.eat where one
// eats and drinks. A region's (words) else its country's.
export const SIGNS = { eat: 4, all: 16 };
const WORDS = {
  nl: ['CAFÉ', 'EETHUIS', 'BRASSERIE', 'SNACKBAR', 'BAKKER', 'SLAGERIJ', 'KAPPER', 'BLOEMEN', 'FIETSEN', 'BOEKEN', 'APOTHEEK', 'DROGIST', 'KAAS & WIJN', 'IJSSALON', 'OPTIEK',
    'WONEN'],
  fr: ['CAFÉ', 'BRASSERIE', 'RESTAURANT', 'BAR', 'BOULANGERIE', 'BOUCHERIE', 'COIFFURE', 'FLEURS', 'LIBRAIRIE', 'PHARMACIE', 'TABAC', 'ÉPICERIE', 'PÂTISSERIE', 'CYCLES',
    'OPTIQUE', 'VINS'],
  de: ['CAFÉ', 'GASTHAUS', 'WEINSTUBE', 'RESTAURANT', 'BÄCKEREI', 'METZGEREI', 'FRISEUR', 'BLUMEN', 'APOTHEKE', 'EISCAFÉ', 'WEINGUT', 'BUCHHANDLUNG', 'RADLADEN', 'GASTHOF',
    'SPORT', 'OPTIK'],
  it: ['BAR', 'TRATTORIA', 'PIZZERIA', 'RISTORANTE', 'PANIFICIO', 'MACELLERIA', 'PARRUCCHIERE', 'FIORI', 'ALIMENTARI', 'FARMACIA', 'GELATERIA', 'ENOTECA', 'CICLI', 'TABACCHI',
    'HOTEL', 'SPORT'],
  es: ['CAFÉ', 'RESTAURANTE', 'ASADERO', 'BAR', 'PANADERÍA', 'CARNICERÍA', 'PELUQUERÍA', 'FLORES', 'TIENDA', 'DROGUERÍA', 'FERRETERÍA', 'AREPAS', 'FRUTAS', 'BICICLETAS',
    'PAPELERÍA', 'JUGOS'],
  pt: ['CAFÉ', 'LANCHONETE', 'RESTAURANTE', 'PIZZARIA', 'PADARIA', 'AÇOUGUE', 'CABELEIREIRO', 'FLORES', 'MERCADO', 'FARMÁCIA', 'SORVETES', 'BAR', 'HORTIFRUTI', 'BICICLETAS',
    'PAPELARIA', 'SUCOS'],
  lu: ['CAFÉ', 'RESTAURANTE', 'PASTELARIA', 'SNACK-BAR', 'PADARIA', 'TALHO', 'CABELEIREIRO', 'FLORISTA', 'MERCEARIA', 'FARMÁCIA', 'GELADOS', 'GARRAFEIRA', 'LIVRARIA',
    'BICICLETAS', 'PAPELARIA', 'ÓPTICA'],
  sl: ['KAVARNA', 'GOSTILNA', 'PICERIJA', 'BAR', 'PEKARNA', 'MESNICA', 'FRIZER', 'CVETLIČARNA', 'TRGOVINA', 'LEKARNA', 'SLADOLED', 'HOTEL', 'SOBE', 'KOLESA', 'SPOMINKI',
    'SLAŠČIČARNA'],
  en: ['CAFÉ', 'RESTAURANT', 'TAKEAWAY', 'BAR', 'BAKERY', 'BUTCHER', 'BARBER', 'FLOWERS', 'GENERAL STORE', 'BOOKS', 'PHARMACY', 'ICE CREAM', 'WINE', 'CYCLES', 'HARDWARE',
    'SURF'],
  rw: ['RESTAURANT', 'BAR', 'COFFEE SHOP', 'AMATA', 'ALIMENTATION', 'BOUTIQUE', 'SALON', 'PHARMACY', 'MOBILE MONEY', 'HARDWARE', 'IMBUTO', 'QUINCAILLERIE', 'BUTCHERY',
    'TAILOR', 'AIRTIME', 'BAKERY'],
};
const builder = style => style.split('/')[0];
export const wordsOf = (style, land) => WORDS[(style === 'meuse' && 'fr') || (builder(style) === 'tyrol' && land === 'CH' && 'de') || SPOKEN[land] || 'en'];

// The country of LANDS whose roads those of `land` are like (countries.js); the Netherlands for one not known.
export const likeOf = land => (LANDS[land] ? land : LIKE[land] || 'NL');

// The region of a style, as that country has it where it has one of its own. Of a place no route of ours names one for: places.js.
export const region = (style, land = '') => OWN[`${style} ${likeOf(land)}`] || REGIONS[style] || REGIONS.nl;
// The rules of a country's roads: those of the one it is like where it has none here, but the side one keeps to is its own.
const ruled = new Map();
export function country(land) {
  if (LANDS[land]) return LANDS[land];
  if (!ruled.has(land)) ruled.set(land, { ...LANDS[likeOf(land)], left: LEFT.has(land) });
  return ruled.get(land);
}
