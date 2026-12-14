// The map under the road of a ride: which tiles of the usual web map (Web
// Mercator, squares of 256 pixels) show the whole road in a box of w × h
// pixels, at the highest zoom at which it fits, and where each goes.
export const TILE = 256;
// The zooms the server serves (server/tiles.go): a long day out to a lap
// round the block.
export const ZOOMS = [3, 17];

// A point [lat, lon] at zoom z: pixels from the top left of the world.
export function pixel([lat, lon], z) {
  const n = TILE * 2 ** z;
  const s = Math.min(0.9999, Math.max(-0.9999, Math.sin((lat * Math.PI) / 180)));
  return [((lon + 180) / 360) * n, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n];
}

// The view of points [[lat, lon]] in a box of w × h, with room around the
// road of pad pixels: [top, right, bottom, left]. The road in the middle
// of that room; left and top are where the box begins in the world at
// zoom z, whole pixels, so that the tiles are sharp.
export function fit(points, w, h, pad = [16, 16, 16, 16]) {
  const at = points.map(p => pixel(p, 0));
  const [xs, ys] = [at.map(p => p[0]), at.map(p => p[1])];
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const [iw, ih] = [w - pad[1] - pad[3], h - pad[0] - pad[2]];
  let z = ZOOMS[1];
  while (z > ZOOMS[0] && ((x1 - x0) * 2 ** z > iw || (y1 - y0) * 2 ** z > ih)) z--;
  const k = 2 ** z;
  return { z, w, h, left: Math.round(((x0 + x1) / 2) * k - pad[3] - iw / 2), top: Math.round(((y0 + y1) / 2) * k - pad[0] - ih / 2) };
}

// Where a point is in the box of a view.
export function place(view, p) {
  const [x, y] = pixel(p, view.z);
  return [x - view.left, y - view.top];
}

// The tiles that cover the box: [{ z, x, y, left, top }], left and top where
// it goes in the box. Round the world east and west; nothing past the poles.
export function cover(view) {
  const n = 2 ** view.z;
  const out = [];
  const [ty0, ty1] = [Math.max(0, Math.floor(view.top / TILE)), Math.min(n - 1, Math.floor((view.top + view.h - 1) / TILE))];
  const [tx0, tx1] = [Math.floor(view.left / TILE), Math.floor((view.left + view.w - 1) / TILE)];
  for (let ty = ty0; ty <= ty1; ty++) {
    for (let tx = tx0; tx <= tx1; tx++) out.push({ z: view.z, x: ((tx % n) + n) % n, y: ty, left: tx * TILE - view.left, top: ty * TILE - view.top });
  }
  return out;
}
