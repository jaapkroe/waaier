// Which rides are in 3D, how that is drawn on this device, and the code of it.
// Apart from world3d.js, which a page without a ride in 3D does not load.
import { startLevel } from '../engine/world/levels.js';
import { store } from '../store.js';
import { served } from '../worlds.js';

// World3D, null until its code is here: load3d fetches it, as a ride in 3D is
// planned or begins. False where it did not come (no network): the next one
// asks again.
export let World3D = null;
let coming = null;
export const load3d = () => (coming ||= import('./world3d.js').then(m => { World3D = m.World3D; return true; }, err => { console.warn('3D:', err); coming = null; return false; }));

// The routes of routes.json that have a world (web/worlds/<id>.bin).
const WORLDS = new Set(['alpe', 'ballon', 'mook', 'nijmegen', 'zeeland', 'zevenheuvelen', 'nk2026', 'cauberg', 'posbank', 'kwaremont', 'huy', 'ventoux',
  'arenberg', 'angliru', 'calobra', 'stelvio', 'strade', 'furka', 'lavaux', 'schauinsland', 'mosel', 'vrsic', 'bled', 'glockner', 'kitzhorn',
  'patios', 'chinesa', 'chapman', 'kigali', 'azami', 'japancup', 'willunga', 'crown', 'hawkhill', 'montroyal']);
// A route of one's own has the world the server baked for it, once it is
// there (worlds.js): 'gpx:' and its key.
export const worldOf = (id, route) => (WORLDS.has(id) ? id : id === 'gpx' ? served(route) : null);

// How sharp: pixels to a CSS pixel. Unless chosen the screen's own, 1 to 2; a
// choice goes above the screen's too, and is then drawn finer than it shows
// (smoother edges). Below 1 for a weak GPU; while frames are slow it goes
// coarser by itself (engine/world/camera.js's Pace).
export const SCALES = [0.5, 0.75, 1, 1.5, 2];
export const screenScale = () => Math.min(SCALES.at(-1), Math.max(1, devicePixelRatio || 1));
// The one chosen (the nearest of SCALES, as an older app kept others too), or 0: by the screen.
export function scale3d() {
  const v = store.get('scale3d');
  return v > 0 ? SCALES.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a)) : 0;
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
