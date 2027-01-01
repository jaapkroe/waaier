// Which rides are in 3D, how that is drawn on this device, and the code of it.
// Apart from world3d.js, which a page without a ride in 3D does not load.
import { startLevel } from '../engine/world/levels.js';
import { app } from '../main.js';
import { store } from '../store.js';
import { served } from '../worlds.js';

// World3D, null until its code is here: load3d fetches it, as a ride in 3D is
// planned or begins. False where it did not come (no network): the next one
// asks again. Or where it does not fit the page, one from before a deploy,
// which stays so until the app is loaded again (main.js's newer).
export let World3D = null;
let coming = null;
export const load3d = () => (coming ||= import('./world3d.js').then(m => { World3D = m.World3D; return true; },
  err => { console.warn('3D:', err); coming = null; app.mixed(); return false; }));

// The world of a route: its id for one of ours that has one (`world` in
// routes.json; web/worlds/<id>.bin); for one of one's own that the server
// baked, once it is there (worlds.js), 'gpx:' and its key.
export const worldOf = (id, route) => (id === 'gpx' ? served(route) : app.roads.find(r => r.id === id)?.world ? id : null);

// ... and that of a ride (session.js): of who explores from the start the file of the land they began in.
export const worldFor = s => (s.roams ? s.explorer.graph.url : worldOf(s.plan?.route, s.home));

// Where the world of one of ours is.
export const worldUrl = id => new URL(`../../worlds/${id}.bin`, import.meta.url).href;

// How many pixels are drawn to a CSS pixel; upscale.js brings them to those of
// the screen. Unless chosen the screen's own, but FINE on a finer one, a phone's,
// a tablet's or a laptop's: brought to that it shows edges as sharp as 2 that is only
// stretched, for some half the work; at the low detail fewer still, as the pixels are most of the work. A choice goes above the screen's too, and
// is then drawn finer than it shows (smoother edges). Below 1 for a weak GPU;
// while frames are slow it goes coarser by itself (engine/pace.js).
export const SCALES = [0.5, 0.75, 1, 1.5, 2];
const FINE = [1, 1.5, 1.5]; // at each detail
export const screenScale = (detail = detail3d()) => Math.min(FINE[detail], Math.max(1, devicePixelRatio || 1));
// The one chosen (the nearest of SCALES, as an older app kept others too), or 0: by the screen.
export function scale3d() {
  const v = store.get('scale3d');
  return v > 0 ? SCALES.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a)) : 0;
}
// How many pixels wide or high at most, with this GPU. From the 2048th on an Adreno (a phone's; seen on a screen of 2268) works out
// wrongly where on a surface a pixel lies: joints, shadows and what is painted jump there, along a line from top to bottom.
export function most3d(gl) {
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  return /Adreno/i.test(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) ? 2048 : Infinity;
}
// How much is drawn (LEVELS, engine/things.js's DETAIL): 0 low, 1 normal, 2
// high. Unless the rider chose, as the device can (startLevel).
let start = null;
export function detail3d() {
  const d = store.get('detail3d');
  if ([0, 1, 2].includes(d)) return d;
  const { hardwareConcurrency: cores, deviceMemory: memory } = navigator, touch = matchMedia('(pointer: coarse)').matches;
  return (start ??= startLevel({ touch, cores, memory, gpu: touch ? '' : gpuName() }));
}
// What the browser calls its GPU; '' where it does not say.
function gpuName() {
  const gl = document.createElement('canvas').getContext('webgl2'), ext = gl?.getExtension('WEBGL_debug_renderer_info');
  const name = (gl && String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER))) || '';
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return name;
}
// Whether the pictures of what the world is made of (generate/textures.py's) are drawn: unless turned off.
export const textures3d = () => store.get('textures3d') !== false;
