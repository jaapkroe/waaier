// Sizes and limits of the 3D world (scenery.js): how it is cut into blocks,
// how far off what is drawn, and how much each level of detail draws.

export const M = 111195.08;  // m to a degree of latitude, as the bake has it
export const EX = 1.25; // heights are drawn this much bigger: slopes look flat on a screen
export const EARTH = 6371000 / (1 - 0.13); // m: the earth's radius as light bends round it; d m off lies d² / 2·EARTH lower
export const TILE = 16; // cells of the height grid to a tile's side
export const BLOCK = 8;      // tiles to a block's side: what is left out, or drawn, at once
export const FAR_BLOCK = 6400; // m: the far ground's blocks
export const VIEW_BLOCK = 25600; // m: the far view's
export const ROAD_STEP = 2.5;  // m between the road's cross-sections
export const MIN_PIECE = 20;  // m: a scrap of a side road left between cuts is not drawn
export const LINES = 150;     // m from ours: further, another road's lines and a railway's rails are thinner than a pixel, and not drawn
export const RAIL_CLEAR = 4;  // m a railway's bridge over our road stands clear of it
export const RAIL_GRADE = 30; // the railway beside it climbs 1 m in this many
export const RAIL_DECK = [4.4, 1.2]; // m wide and deep, a railway's bridge: a girder of steel
export const JOIN = 8;        // m at most between a road on a bridge and its deck so far, at the map's widths: on the same deck
export const DECO = 320;     // m: the side of the small blocks of what is drawn only near
// How far a thing on the map reaches from its point, m: kept that far off the road.
export const REACH = { aerialway_station: 7.5, water_tower: 5, wind_turbine: 3, lighthouse: 3, communication_tower: 3, bus_stop: 1.5, fountain: 2.5 };
// What each level of detail (things.js's DETAIL) draws: the houses nearest
// the route, so many; out to how far from the route the map's other roads
// and its streams, windows and doors, chimneys and dormers, street
// furniture, and what is drawn only near (deco).
export const DETAILS = [
  { houses: 3000, roads: 400, glass: 0, fine: 0, furniture: 0, deco: 0, life: 0.35 },
  { houses: 6000, roads: 600, glass: 220, fine: 120, furniture: 150, deco: 450, life: 0.8 },
  { houses: 12000, roads: 1200, glass: 450, fine: 300, furniture: 280, deco: 800, life: 1 },
];
export const KINDS = ['road', 'mark', 'near', 'far']; // the meshes of a block, in the order drawn
export const GROVE = 400;

// The stages of build, in order, each with its share of the time it takes
// (about: a world of water takes longer over it, one of houses over those).
// build calls its step(stage) as each begins; a bar of how far it is goes by
// the shares.
export const STAGES = [['water', 0.28], ['land', 0.25], ['ground', 0.08], ['road', 0.03], ['roads', 0.09], ['houses', 0.14], ['things', 0.03],
  ['trees', 0.06], ['signs', 0.01], ['pack', 0.03]];
