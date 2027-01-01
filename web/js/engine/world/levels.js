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
export const STREAMS = { stream: 2.2, ditch: 1.6, drain: 1.3, canal: 5 }; // m wide, as the map has them
export const MOUTH = 2.5;     // m: how far our road's own ground goes where another road leaves it (sides.js)
export const OVER_SELF = 4;    // m: our road this much higher than where it lies itself is on a bridge over it, else on the same road
export const LAID = 10;        // m along a road after which what it is laid of begins anew
export const ALONG = 20.4;     // m along it that Mesh.v's b goes: LAID a whole number of its 255 steps
export const MIN_PIECE = 20;  // m: a scrap of a side road left between cuts is not drawn
export const LINES = 150;     // m from ours: further, another road's lines and a railway's rails are thinner than a pixel, and not drawn
export const RAIL_CLEAR = 4;  // m a railway's bridge over our road stands clear of it
export const RAIL_GRADE = 30; // the railway beside it climbs 1 m in this many
export const RAIL_DECK = [4.4, 1.2]; // m wide and deep, a railway's bridge: a girder of steel
export const OVER_CLEAR = 4.6, DECK = 0.7, OVER_GRADE = 14; // m the map's road on a bridge over ours stands clear of it, and its deck is deep; it climbs 1 m in so many
export const PATH_CLEAR = 3.2, PATH_WIDE = 3.2; // m clear of ours where that is a path, and how wide a path is at most
export const JOIN = 8;        // m at most between a road on a bridge and its deck so far, at the map's widths: on the same deck
export const DECO = 320;     // m: the side of the blocks of what is drawn only near
// How far a thing on the map reaches from its point, m: kept that far off the road.
export const REACH = { aerialway_station: 7.5, water_tower: 5, wind_turbine: 3, lighthouse: 3, communication_tower: 3, bus_stop: 1.5, fountain: 2.5, pylon: 2.6 };
// What each level of detail (things.js's DETAIL) builds and draws; no other
// place has a number of it. tris: the most triangles in a picture, whatever
// is added (test/budget.test.mjs), the riders, the sun's maps and the water's mirror apart.
//
// Built: the houses nearest the route, so many (houses; half of a piece); out to how far from
// the route, in m, the map's other roads and its streams (roads), windows and
// doors (glass), chimneys and dormers (fine), street furniture, hedges and
// walls (lines), bushes, vines, corn (crops), and what grows on the land (woods);
// life: how much of who is along the road; small, cells: up to how far from the
// route the near ground has cells of 2.5 m, and of 10, 20 and 40 m, and 80
// beyond; rough: no small cells, and the far ground in cells twice as big, but by its edge.
//
// roam: for who explores (explore.js), how many km of the roads round the rider are finished, their sides and all, as a route's.
//
// whole: up to how far from the route a house is built with all it has, the
// thickness of its roof, its foot, gutters and steps.
//
// Drawn, m from the camera: what is small (deco), windows, doors, chimneys and
// balconies (fits; far off only a window's face), what is smaller still (bits),
// the lines on the roads (marks), a tree in its leaves, the fewer and the larger the further off (near: at a part of that, drawn.js's
// FULL, it still has all), up to where a picture of it takes over (mid), and all of them (trees); the plants (plants;
// view/forest.js) and blades of grass (lawn; thin: how many times as wide, and as far apart, as at the best;
// view/lawn.js); from `plain` on our road and what lies beside it is plain (KINDS). mirror: how large the picture of what water
// mirrors is, as a part of the screen's (view/mirror.js); 0: it mirrors the sky alone. relief: how many pixels to a side the
// relief of the mountains far off has (view/relief.js); 0: none, they are as smooth as their mesh. sky:
// how many pixels round the picture of the clouds has (view/clouds.js). shade: with the shade where things meet (view/film.js).
export const LEVELS = [
  { tris: 300e3, houses: 1800, roam: 4, roads: 300, glass: 60, fine: 60, whole: 18, furniture: 0, lines: 0, bushes: 25, vines: 45, crops: 45, woods: 550, life: 0.35,
    small: 18, cells: [75, 190, 700], rough: true, deco: 0, fits: 160, bits: 0, plain: 30, marks: 320, near: 25, mid: 34, trees: 550, plants: 0, lawn: 0, mirror: 0,
    relief: 0, sky: 2048 },
  { tris: 1e6, houses: 6000, roam: 8, roads: 600, glass: 220, fine: 120, whole: 70, furniture: 150, lines: 320, bushes: 120, vines: 130, crops: 130, woods: 900, life: 0.8,
    small: 26, cells: [150, 520, 1500], deco: 450, fits: 450, bits: 130, plain: 90, marks: 600, near: 48, mid: 130, trees: 1000, plants: 75,
    lawn: 22, thin: 1.4, mirror: 0.35, relief: 1024, sky: 3072 },
  { tris: 2e6, houses: 12000, roam: 12, roads: 1200, glass: 450, fine: 300, whole: 140, furniture: 280, lines: 600, bushes: 220, vines: 200, crops: 220, woods: 1300, life: 1,
    small: 40, cells: [200, 700, 1800], deco: 800, fits: 800, bits: 220, plain: 360, marks: 1000, near: 72, mid: 210, trees: 1500, plants: 110,
    lawn: 48, thin: 1, mirror: 0.5, relief: 1536, sky: 4096, shade: true },
];
// The level a device starts at, until the rider chooses: low on a phone or
// tablet with little memory or few cores, high where a graphics card of its
// own or one of Apple's large ones draws (gpu: what the browser calls it),
// else normal. cores, memory (GB): the browser's, undefined where it does not say.
export function startLevel({ touch = false, cores = 8, memory = 8, gpu = '' } = {}) {
  if (touch) return cores < 4 || memory < 4 ? 0 : 1;
  return /nvidia|geforce|quadro|rtx|radeon (rx|pro)|arc\W+(tm\W+)?[ab]\d|apple m\d+ (pro|max|ultra)/i.test(gpu) ? 2 : 1;
}
// The meshes of a block, in the order drawn. Our road, its sides and the
// ground and the roads beside them are there twice: close by in all their
// shape (close), and plain, as LEVELS' plain has it from how far.
export const KINDS = ['close', 'plain', 'road', 'mark', 'near', 'far'];
export const GROVE = 400;

// The stages of build, in order, each with its share of the time it takes
// (about: a world of water takes longer over it, one of houses over those).
// build calls its step(stage) as each begins; a bar of how far it is goes by
// the shares.
export const STAGES = [['water', 0.18], ['land', 0.25], ['ground', 0.11], ['road', 0.09], ['roads', 0.11], ['houses', 0.07], ['things', 0.02],
  ['trees', 0.12], ['signs', 0.01], ['pack', 0.04]];
