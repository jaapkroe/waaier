// Bakes the world of a route of one's own on this device (engine/bake.js),
// away from the screen: a prototype (docs/world3d.md, "Baking on the
// device"). Overture's parts and the heights come through this server
// (docs/server.md), a few requests at once, and are not kept: only the
// world is, by worlds.js, once it is whole.
// In: {route: {lat, lon, ele}}. Out: {progress: {stage, bytes}} as it goes,
// then {world, stats} (the world handed over) or {error}.
// stats: ms in all; busy, about the ms it computed (not waiting for bytes):
// how late a timer every TICK ms came, past LATE; bytes fetched; heap, the
// most of the worker's JavaScript memory in bytes where the browser says it.
import { bake } from './engine/bake.js';

const TICK = 4, LATE = 1;
let bytes = 0, stage = '', told = 0, heap = 0;
const tell = () => { told = performance.now(); postMessage({ progress: { stage, bytes } }); };
const memory = () => { heap = Math.max(heap, performance.memory?.usedJSHeapSize || 0); };
const sleep = ms => new Promise(ok => setTimeout(ok, ms));

// A request to this server, again a few times when it fails or is busy:
// a plan waits while the server reads Overture's index (503, the first
// bake of a type there), the bytes while this address asks much (429).
async function get(path) {
  const was = stage;
  for (let k = 0; ; k++) {
    let r = null;
    try {
      r = await fetch(path, { cache: 'no-store' });
    } catch (e) {
      if (k >= 4) throw e;
    }
    if (r?.ok) {
      if (stage === 'index' && was !== 'index') { stage = was; tell(); }
      return r;
    }
    if (r && r.status !== 503 && r.status !== 429) throw new Error(`${path.split('?')[0]}: ${r.status}`);
    if (r?.status === 503 && stage !== 'index') { stage = 'index'; tell(); }
    if (k >= 60) throw new Error(`${path.split('?')[0]}: ${r?.status ?? 'no answer'}`);
    await sleep(1000 * (+r?.headers.get('retry-after') || 2 + k));
  }
}
const counted = async path => {
  const b = new Uint8Array(await (await get(path)).arrayBuffer());
  bytes += b.length;
  memory();
  if (performance.now() - told > 500) tell();
  return b;
};
const sources = {
  plan: async (type, [w, s, e, n]) => (await get(`/api/overture/plan?theme=${type}&bbox=${w},${s},${e},${n}`)).json(),
  bytes: async (file, start, length) => {
    const b = await counted(`/api/overture/bytes?file=${encodeURIComponent(file)}&start=${start}&length=${length}`);
    if (b.length !== length) throw new Error(`${file}: ${b.length} bytes, not ${length}`);
    return b;
  },
  dem: (z, x, y) => counted(`/api/dem/${z}/${x}/${y}.png`),
};

self.onmessage = async ({ data: { route } }) => {
  const t0 = performance.now();
  // How long the worker computed: a timer that comes late came after work.
  let busy = 0, last = t0, timer = 0;
  const tick = () => {
    const now = performance.now();
    const late = now - last - TICK;
    if (late > LATE) busy += late;
    last = now;
    memory();
    timer = setTimeout(tick, TICK);
  };
  timer = setTimeout(tick, TICK);
  try {
    const world = await bake(route, { id: 'gpx' }, sources, p => { stage = p.stage; tell(); });
    clearTimeout(timer);
    busy += Math.max(0, performance.now() - last - TICK);
    memory();
    postMessage({ world, stats: { ms: Math.round(performance.now() - t0), busy: Math.round(busy), bytes, heap } }, [world]);
  } catch (e) {
    clearTimeout(timer);
    postMessage({ error: String(e?.message || e) });
  }
};
