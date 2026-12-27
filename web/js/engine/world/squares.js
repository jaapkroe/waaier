// The squares of land the server makes for who explores past the edge of a route's world (docs/world3d.md, "Exploring"), on a grid in the
// frame of that world (its lat0 and lon0): [i, j] is the one from i to i + 1 times SQUARE m east, and j to j + 1 times north of there.
// Its file has BEYOND m more on every side: so the ground and the roads of two beside each other run on into one another.
export const SQUARE = 4000; // m, whole tiles of the ground (levels.js's TILE cells of 10 m), as BEYOND
export const BEYOND = 320;
// What it covers, and with `more` m round that: [x0, x1, y0, y1] in m.
export const boxOf = ([i, j], more = 0) => [i * SQUARE - more, (i + 1) * SQUARE + more, j * SQUARE - more, (j + 1) * SQUARE + more];
