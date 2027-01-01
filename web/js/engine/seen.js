// What drawing the 3D world needs of it, apart from what builds it
// (scenery.js, which the worker loads): the camera, the levels of detail, the
// kinds and materials, and what of a built world is in sight. The page loads
// this for a ride in 3D; the drawn road takes only world/camera.js, levels.js
// and line.js.
export { BACK, UP, LOOK, DOWN, NEAR, FAR, camera, ONBIKE, eyesAt, onBike, between, dragged, turnedBy, half, WIDE, wideBack, tailOf, upFor, liftAt, leewayOf, pathAt, acrossAt,
  riseAt, liftOf, lens, rays, room, hidden, sight, CLEAR, shownAt } from './world/camera.js';
export { FULL, OVER, STEP, THIN, TURN, grades, inSight, look, nearestFirst, reachOf, trianglesOf, within, woodsOf } from './world/drawn.js';
export { Grid, Ground } from './world/grids.js';
export { KIND, TREES, BARE, LOW, CROP, beltAt, likeOf, pickOf } from './world/kinds.js';
export { ORIGIN, MATERIALS, materialPicture, GROUND, WATER, WATERS, PAINT_MAT, WATER_MAT, CONCRETE_MAT, STEEL_MAT, RUN, PARCEL, CLASSES, PLANTS, SHEETS, sheetPicture,
  seasonColours } from './world/land.js';
export { EX, LAID, ALONG, EARTH, TILE, LEVELS, FAR_AT, KINDS, ROAD_STEP, startLevel } from './world/levels.js';
export { BLADES, BLADE_TRIS, COMES, GOES, ringsOf, tufts } from './world/lawn.js';
export { placer } from './world/line.js';
export { lookOf } from './world/classes.js';
export { firstTime, nearestD, Held, stretched } from './world/pieces.js';
