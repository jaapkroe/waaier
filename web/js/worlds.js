// The 3D worlds of routes of one's own, baked on this device by
// bake-worker.js: a prototype (docs/world3d.md, "Baking on the device").
// The world itself is in IndexedDB (store.js's worlds) by the route's key;
// which routes have one, with the numbers of its bake, in localStorage
// ('worlds'), so that a screen knows at once.
import { roadKey } from './engine/race.js';
import { store, worlds } from './store.js';

export const worldKey = route => roadKey('gpx', route);
const kept = () => store.get('worlds') || {};
// The numbers of the world of route baked here, or none: {kb, ms, busy, mb,
// heap, cores, ram} (bake-worker.js's stats; the device's cores and GB of
// memory as the browser says them; 0: not known).
export const bakedOf = route => (route?.lat ? kept()[worldKey(route)] : undefined);

// The bake under way, one at a time: {key, stage, bytes, t0, show} (show:
// what to call as it goes).
let job = null;
export const baking = route => (job && route?.lat && job.key === worldKey(route) ? job : null);

// Bakes the world of route; done(error) once it is kept (''), stopped
// ('stopped') or failed, which keep nothing. Gives the job; null while
// another is under way.
export function bakeWorld(route, done) {
  if (job) return null;
  const key = worldKey(route), worker = new Worker(new URL('./bake-worker.js', import.meta.url), { type: 'module' });
  const mine = (job = { key, stage: '', bytes: 0, t0: performance.now(), show: null, worker, done });
  const end = error => {
    worker.terminate();
    if (job !== mine) return;
    job = null;
    done(error);
  };
  worker.onmessage = async ({ data }) => {
    if (data.progress) { Object.assign(mine, data.progress); mine.show?.(); return; }
    worker.terminate();
    if (data.error) { end(data.error); return; }
    const s = data.stats;
    const numbers = { kb: Math.round(data.world.byteLength / 1024), ms: Math.round(performance.now() - mine.t0), busy: s.busy,
      mb: Math.round(s.bytes / 1e5) / 10, heap: Math.round(s.heap / 1e6), cores: navigator.hardwareConcurrency || 0, ram: navigator.deviceMemory || 0 };
    try {
      await worlds.put(key, data.world);
      // Stopped meanwhile, or no room for its line: not kept.
      const ok = job === mine && store.set('worlds', { ...kept(), [key]: numbers });
      if (!ok) await worlds.drop(key);
      end(ok ? '' : 'full');
    } catch (e) {
      end(String(e?.message || e));
    }
  };
  worker.onerror = e => end(e.message || 'worker');
  worker.postMessage({ route: { lat: route.lat, lon: route.lon, ele: route.ele } });
  return mine;
}

export function stopBake() {
  if (!job) return;
  const { worker, done } = job;
  job = null;
  worker.terminate();
  done('stopped');
}

export async function dropWorld(route) {
  if (!route?.lat) return;
  const key = worldKey(route), all = kept();
  delete all[key];
  store.set('worlds', Object.keys(all).length ? all : undefined);
  await worlds.drop(key).catch(() => {});
}

// The world of a route of one's own, as fetched from web/worlds/; null: gone.
export const worldBytes = key => worlds.get(key).catch(() => null).then(b => b ?? null);
