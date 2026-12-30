// The globe of the route choice (view/globe.js): the earth as seen from far
// above a place. No DOM.
const RAD = Math.PI / 180;

// The eye far above [lat, lon]: gives of a place [x, y, near], x to the
// right of the middle and y above it in radii of the earth, near above 0 on
// the side that is seen.
export function eye([lat0, lon0]) {
  const [s0, c0] = [Math.sin(lat0 * RAD), Math.cos(lat0 * RAD)];
  return (lat, lon) => {
    const l = (lon - lon0) * RAD, s = Math.sin(lat * RAD), c = Math.cos(lat * RAD), cl = Math.cos(l);
    return [c * Math.sin(l), c0 * s - s0 * c * cl, s0 * s + c0 * c * cl];
  };
}

// Dots this close on the screen are one, in px; and the radius of the earth,
// in px, where one is as close as it goes: there the two nearest of our
// routes, 3.6 km from each other in London, are still two.
export const NEAR = 28, CLOSEST = 56000;

// The dots {x, y, ...} of a screen in groups: those within `near` of the
// first of a group with it. on(dot): the chosen one, alone and first.
export function groups(dots, near, on = () => false) {
  const out = [];
  for (const d of [...dots].sort((a, b) => on(b) - on(a))) {
    const g = !on(d) && out.find(o => !on(o.all[0]) && Math.hypot(o.x - d.x, o.y - d.y) < near);
    if (g) g.all.push(d);
    else out.push({ x: d.x, y: d.y, all: [d] });
  }
  return out;
}

// Where to look for these places [lat, lon], and how close: {at, zoom},
// zoom 1 the whole earth in sight, at most `most`. All of them are in sight;
// of more than ten the furthest tenth need not be, as one far island would
// keep the others small.
export function over(places, most = Infinity) {
  const sum = [0, 0, 0];
  for (const [lat, lon] of places) {
    const c = Math.cos(lat * RAD);
    sum[0] += c * Math.cos(lon * RAD); sum[1] += c * Math.sin(lon * RAD); sum[2] += Math.sin(lat * RAD);
  }
  const at = [Math.atan2(sum[2], Math.hypot(sum[0], sum[1])) / RAD, Math.atan2(sum[1], sum[0]) / RAD], see = eye(at);
  const off = places.map(p => { const [x, y, near] = see(...p); return near > 0 ? Math.hypot(x, y) : 1; }).sort((a, b) => a - b);
  const far = off[Math.ceil(0.9 * (off.length - 1))] || 0;
  return { at, zoom: Math.min(most, Math.max(1, 0.6 / Math.max(far, 1e-6))) };
}

// The outlines of the countries as countries.json has them (routes/countries.mjs),
// [[code, numbers]]: hundredths of a degree, east and north, each after the
// first as the step from the one before. Gives [[code, [lon, lat, …]]].
export const outlines = list => list.map(([code, n]) => {
  const out = new Float32Array(n.length);
  for (let i = 0, x = 0, y = 0; i < n.length; i += 2) { out[i] = (x += n[i]) / 100; out[i + 1] = (y += n[i + 1]) / 100; }
  return [code, out];
});
