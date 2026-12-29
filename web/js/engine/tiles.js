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

// The box round points [[lat, lon]], in pixels at zoom 0: [x0, x1, y0, y1].
function bounds(points) {
  let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const p of points) {
    const [x, y] = pixel(p, 0);
    [x0, x1, y0, y1] = [Math.min(x0, x), Math.max(x1, x), Math.min(y0, y), Math.max(y1, y)];
  }
  return [x0, x1, y0, y1];
}

// The view of points [[lat, lon]] in a box of w × h, with room around the
// road of pad pixels: [top, right, bottom, left]. The road in the middle
// of that room; left and top are where the box begins in the world at
// zoom z, whole pixels, so that the tiles are sharp.
export function fit(points, w, h, pad = [16, 16, 16, 16]) {
  const [x0, x1, y0, y1] = bounds(points);
  const [iw, ih] = [w - pad[1] - pad[3], h - pad[0] - pad[2]];
  let z = ZOOMS[1];
  while (z > ZOOMS[0] && ((x1 - x0) * 2 ** z > iw || (y1 - y0) * 2 ** z > ih)) z--;
  const k = 2 ** z;
  return { z, w, h, left: Math.round(((x0 + x1) / 2) * k - pad[3] - iw / 2), top: Math.round(((y0 + y1) / 2) * k - pad[0] - ih / 2) };
}

// As fit, but as large as it goes: the points fill the box but for a share
// room of it on each side, so z has a fraction.
export function fill(points, w, h, room) {
  const [x0, x1, y0, y1] = bounds(points);
  const k = Math.min(2 ** ZOOMS[1], (w * (1 - 2 * room)) / (x1 - x0), (h * (1 - 2 * room)) / (y1 - y0));
  return { z: Math.log2(k), w, h, left: Math.round(((x0 + x1) / 2) * k - w / 2), top: Math.round(((y0 + y1) / 2) * k - h / 2) };
}

// Where a point is in the box of a view.
export function place(view, p) {
  const [x, y] = pixel(p, view.z);
  return [x - view.left, y - view.top];
}

// ... and which place lies at [x, y] in it, and the view with a place in its middle.
export function placeAt(view, [x, y]) {
  const n = TILE * 2 ** view.z, lon = ((view.left + x) / n) * 360 - 180, lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (view.top + y)) / n))) * 180) / Math.PI;
  return [lat, ((((lon + 180) % 360) + 360) % 360) - 180];
}
export function centred(p, z, w, h) {
  const [x, y] = pixel(p, z);
  return { z, w, h, left: Math.round(x - w / 2), top: Math.round(y - h / 2) };
}

// The tiles that cover the box: [{ z, x, y, left, top, w, h }], left and top
// where it goes in the box, w × h how large: TILE, or at a zoom with a
// fraction those of the next zoom, smaller, in whole pixels without a gap.
// Round the world east and west; nothing past the poles.
export function cover(view) {
  const z = Math.ceil(view.z), n = 2 ** z, size = TILE * 2 ** (view.z - z);
  const out = [];
  const [ty0, ty1] = [Math.max(0, Math.floor(view.top / size)), Math.min(n - 1, Math.floor((view.top + view.h - 1) / size))];
  const [tx0, tx1] = [Math.floor(view.left / size), Math.floor((view.left + view.w - 1) / size)];
  const x = t => Math.round(t * size - view.left), y = t => Math.round(t * size - view.top);
  for (let ty = ty0; ty <= ty1; ty++) {
    for (let tx = tx0; tx <= tx1; tx++) out.push({ z, x: ((tx % n) + n) % n, y: ty, left: x(tx), top: y(ty), w: x(tx + 1) - x(tx), h: y(ty + 1) - y(ty) });
  }
  return out;
}

// The view dz zooms closer (or further, below 0), within the zooms the
// server serves; the point at [x, y] in the box stays where it is.
export function zoomAt(view, dz, [x, y] = [view.w / 2, view.h / 2]) {
  const z = Math.min(ZOOMS[1], Math.max(ZOOMS[0], view.z + dz));
  const k = 2 ** (z - view.z);
  return { ...view, z, left: Math.round((view.left + x) * k - x), top: Math.round((view.top + y) * k - y) };
}

// A road [[lat, lon]] as a small drawing, north up as on the map: in a
// square from 0 to 99, its longer side across all of it and the road in
// the middle; only the points where it turns by about one of these,
// flat: [x0, y0, x1, y1 …].
export function sketch(points) {
  const [x0, x1, y0, y1] = bounds(points), at = points.map(p => pixel(p, 0));
  const k = 99 / Math.max(x1 - x0, y1 - y0, 1e-12);
  const xy = at.map(([x, y]) => [(x - (x0 + x1) / 2) * k + 49.5, (y - (y0 + y1) / 2) * k + 49.5]);
  // Douglas and Peucker: a piece is kept as a line while no point of it is
  // more than one away from that line, else split at the furthest.
  const keep = new Uint8Array(xy.length);
  keep[0] = keep[xy.length - 1] = 1;
  const todo = [[0, xy.length - 1]];
  while (todo.length) {
    const [a, b] = todo.pop();
    const [[ax, ay], [bx, by]] = [xy[a], xy[b]];
    const len = Math.hypot(bx - ax, by - ay);
    let [far, most] = [-1, 1];
    for (let i = a + 1; i < b; i++) {
      const [px, py] = xy[i];
      const d = len ? Math.abs((bx - ax) * (ay - py) - (ax - px) * (by - ay)) / len : Math.hypot(px - ax, py - ay);
      if (d > most) [far, most] = [i, d];
    }
    if (far > 0) { keep[far] = 1; todo.push([a, far], [far, b]); }
  }
  return xy.filter((_, i) => keep[i]).flatMap(([x, y]) => [Math.round(x), Math.round(y)]);
}
