// Builds the world of a route (engine/scenery.js) away from the ride, which
// keeps going meanwhile: once, at the start, or a piece of a long route's
// at a time (world3d.js), each then only drawn. One build a worker.
// In: {url, packed, cut, route, detail, sky, span, beside, held, lines}
// (packed: what the file has, where it was fetched before; cut: whether it is
// of a longer stretch than span; what the others are, build says). For who
// explores a window of the road that grows: its route, with own, the class and
// surface of each of its points, and from, m along the ride where it begins;
// and at first {url, roads: true} for the roads of that world: {graph}
// (engine/explore.js's graphOf).
// Out: {progress: {stage, at, to}, uses} as it goes (at and to: how far of
// all, 0..1, as the stage begins and once it is done; uses: what is built
// needs a picture of, engine/world/pack.js's usesOf), then the meshes, their
// buffers handed over (and packed, for the next stretch), or {error}.
import { graphOf } from '../engine/explore.js';
import { STAGES, build, crop, decode } from '../engine/scenery.js';

// How far of all: the download up to FETCH, unpacking it up to BUILD, the
// build by the shares of its stages up to UPLOAD, then onto the GPU.
const FETCH = 0.22, BUILD = 0.28, UPLOAD = 0.97;
const tell = (stage, at, to, uses) => postMessage({ progress: { stage, at, to }, uses });
const SPANS = {};
let c = BUILD;
for (const [k, share] of STAGES) SPANS[k] = [c, (c += share * (UPLOAD - BUILD))];

// The file, telling how much of it is in, when the server says its size.
async function download(url) {
  tell('fetch', 0, FETCH);
  const res = await fetch(url);
  // A server without the worlds of our routes (make worlds) has none.
  if (!res.ok) throw new Error(res.status === 404 ? 'no world' : `${url}: ${res.status}`);
  const size = +res.headers.get('content-length') || 0;
  if (!size || !res.body) return res.arrayBuffer();
  const parts = [], reader = res.body.getReader();
  let got = 0, told = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    got += value.length;
    const f = Math.min(1, got / size);
    if (f - told >= 0.05) { told = f; tell('fetch', FETCH * f, FETCH); }
  }
  const all = new Uint8Array(got);
  let at = 0;
  for (const p of parts) { all.set(p, at); at += p.length; }
  return all.buffer;
}

self.onmessage = async ({ data: { url, packed, cut, route, own, from, roads, detail, sky, span, beside, held, lines } }) => {
  try {
    const t0 = performance.now();
    packed ||= await download(url);
    tell('unpack', FETCH, BUILD);
    const raw = await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    const t1 = performance.now();
    let world = decode(raw);
    if (roads) { postMessage({ graph: graphOf(world) }); return; }
    // A route of the same name elsewhere is not this one.
    const kx = 111195.08 * Math.cos((world.lat0 * Math.PI) / 180), i = Math.min(route.n - 1, Math.round(Math.max(0, span?.[0] || 0) / route.step));
    const x = (route.lon[i] - world.lon0) * kx, y = (route.lat[i] - world.lat0) * 111195.08;
    if (!world.near.inside(x, y)) throw new Error('the route is not in this world');
    if (cut) world = crop(world, route, span || [0, route.total]);
    if (own) world = { ...world, own, signs: '' }; // the numbers of its hairpins and its posts go by the whole route
    const out = build(world, route, { detail, sky, span, beside, held, lines, from, step: (k, uses) => tell(k, ...SPANS[k], uses) });
    tell('upload', UPLOAD, 1);
    out.stats.load = Math.round(t1 - t0);
    out.stats.ms = Math.round(performance.now() - t1);
    out.stats.kb = Math.round(packed.byteLength / 1024);
    postMessage({ ...out, packed }, [packed, out.pos.buffer, out.nrm.buffer, out.col.buffer, out.mat.buffer, out.idx.buffer, ...Object.values(out.trees).map(t => t.buffer),
      ...Object.values(out.fits).map(t => t.buffer), out.ground.data.buffer]);
  } catch (e) {
    postMessage({ error: String(e?.message || e) });
  }
};
