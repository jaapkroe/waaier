// Builds the world of a route (engine/scenery.js) away from the ride, which
// keeps going meanwhile. Once, at the start: then it is only drawn.
// In: {url, route, detail}. Out: the meshes, their buffers handed over, or {error}.
import { build, decode } from '../engine/scenery.js';

self.onmessage = async ({ data: { url, route, detail } }) => {
  try {
    const t0 = performance.now();
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url}: ${res.status}`);
    const packed = await res.arrayBuffer();
    const raw = await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    const t1 = performance.now();
    const world = decode(raw);
    // A route of the same name elsewhere is not this one.
    const kx = 111195.08 * Math.cos((world.lat0 * Math.PI) / 180);
    const x = (route.lon[0] - world.lon0) * kx, y = (route.lat[0] - world.lat0) * 111195.08;
    if (!world.near.inside(x, y)) throw new Error('the route is not in this world');
    const out = build(world, route, { detail });
    out.stats.load = Math.round(t1 - t0);
    out.stats.ms = Math.round(performance.now() - t1);
    out.stats.kb = Math.round(packed.byteLength / 1024);
    postMessage(out, [out.pos.buffer, out.col.buffer, out.idx.buffer, ...Object.values(out.trees).map(t => t.buffer), out.ground.data.buffer]);
  } catch (e) {
    postMessage({ error: String(e?.message || e) });
  }
};
