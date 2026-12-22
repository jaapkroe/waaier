// Sizes and limits of the 3D world (scenery.js): how it is cut into blocks,
// how far off what is drawn, and how much each level of detail draws.

export const M = 111195.08;  // m to a degree of latitude, as the bake has it
export const EX = 1.25; // heights are drawn this much bigger: slopes look flat on a screen
export const EARTH = 6371000 / (1 - 0.13); // m: the earth's radius as light bends round it; d m off lies d² / 2·EARTH lower
export const TILE = 16; // cells of the height grid to a tile's side
export const BLOCK = 2;      // tiles to a block's side: what is left out, or drawn, at once
export const FAR_AT = 900;   // m: blocks further off are drawn without pictures and shadows, which end before (view/passes.js)
export const FAR_BLOCK = 6400; // m: the far ground's blocks
export const VIEW_BLOCK = 25600; // m: the far view's
export const ROAD_STEP = 2.5;  // m between the road's cross-sections
export const MIN_PIECE = 20;  // m: a scrap of a side road left between cuts is not drawn
export const LINES = 150;     // m from ours: further, another road's lines and a railway's rails are thinner than a pixel, and not drawn
export const RAIL_CLEAR = 4;  // m a railway's bridge over our road stands clear of it
export const RAIL_GRADE = 30; // the railway beside it climbs 1 m in this many
export const RAIL_DECK = [4.4, 1.2]; // m wide and deep, a railway's bridge: a girder of steel
export const JOIN = 8;        // m at most between a road on a bridge and its deck so far, at the map's widths: on the same deck
export const DECO = 320;     // m: the side of the blocks of what is drawn only near
// How far a thing on the map reaches from its point, m: kept that far off the road.
export const REACH = { aerialway_station: 7.5, water_tower: 5, wind_turbine: 3, lighthouse: 3, communication_tower: 3, bus_stop: 1.5, fountain: 2.5 };
// What each level of detail (things.js's DETAIL) builds and draws; no other
// place has a number of it. tris: the most triangles in a picture, whatever
// is added (test/budget.test.mjs), the riders and the sun's maps apart.
//
// Built: the houses nearest the route, so many (houses); out to how far from
// the route, in m, the map's other roads and its streams (roads), windows and
// doors (glass), chimneys and dormers (fine), street furniture, hedges and
// walls (lines), bushes, rows of vines, and what grows on the land (woods);
// life: how much of who is along the road; cells: up to how far from the
// route the near ground has cells of 10, 20 and 40 m, and 80 beyond; rough: the far
// ground in cells twice as big, but by its edge.
//
// Drawn, m from the camera: what is small (deco), the lines on the roads
// (marks), the trees in full (full), and all of them (trees); a tree's leaves
// come out within `leaves`, plants within `plants` (view/trees3d.js).
export const LEVELS = [
  { tris: 300e3, houses: 2500, roads: 300, glass: 0, fine: 0, furniture: 0, lines: 0, bushes: 0, vines: 0, woods: 800, life: 0.35,
    cells: [100, 350, 1000], rough: true, deco: 0, marks: 400, full: 60, trees: 800, leaves: 0, plants: 0 },
  { tris: 1e6, houses: 6000, roads: 600, glass: 220, fine: 120, furniture: 150, lines: 320, bushes: 120, vines: 80, woods: 900, life: 0.8,
    cells: [200, 700, 1800], deco: 450, marks: 700, full: 200, trees: 1000, leaves: 140, plants: 60 },
  { tris: 2e6, houses: 12000, roads: 1200, glass: 450, fine: 300, furniture: 280, lines: 600, bushes: 220, vines: 150, woods: 1300, life: 1,
    cells: [200, 700, 1800], deco: 800, marks: 1000, full: 330, trees: 1300, leaves: 200, plants: 80 },
];
// The level a device starts at, until the rider chooses: low on a phone or
// tablet with little memory or few cores, high where a graphics card of its
// own or one of Apple's large ones draws (gpu: what the browser calls it),
// else normal. cores, memory (GB): the browser's, undefined where it does not say.
export function startLevel({ touch = false, cores = 8, memory = 8, gpu = '' } = {}) {
  if (touch) return cores < 4 || memory < 4 ? 0 : 1;
  return /nvidia|geforce|quadro|rtx|radeon (rx|pro)|arc\W+(tm\W+)?[ab]\d|apple m\d+ (pro|max|ultra)/i.test(gpu) ? 2 : 1;
}
export const KINDS = ['road', 'mark', 'near', 'far']; // the meshes of a block, in the order drawn
export const GROVE = 400;

// The stages of build, in order, each with its share of the time it takes
// (about: a world of water takes longer over it, one of houses over those).
// build calls its step(stage) as each begins; a bar of how far it is goes by
// the shares.
export const STAGES = [['water', 0.28], ['land', 0.25], ['ground', 0.08], ['road', 0.03], ['roads', 0.09], ['houses', 0.14], ['things', 0.03],
  ['trees', 0.06], ['signs', 0.01], ['pack', 0.03]];
