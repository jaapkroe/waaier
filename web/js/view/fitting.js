// My own rider in the settings, as the 3D world has it (rider3d.js): on a
// small canvas of its own, turning slowly as it pedals, or by a swipe; for
// who asked for less motion only by a swipe. Without WebGL2 the flat rider of
// the drawn road (rider2d.js), from behind. It draws only while it is on the
// screen; stop() gives its GPU memory back.
import { T, fill, h } from '../ui.js';
import { cyclist } from './rider2d.js';
import { lookFor, pose } from './rider3d.js';

const TURN = (Math.PI * 2) / 18; // rad a second
const SWIPE = 0.012;             // rad a px
const REST = 2.5;                // s it stays as it was turned
const FROM = 0.75;               // at first: from behind, a little from the side
const RPM = 50;

export function fitting() {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const el = h('div', { class: 'fit', role: 'img',
    'aria-label': T('Je renner, zoals de anderen je zien. Veeg om te draaien.', 'Your rider, as the others see you. Swipe to turn.',
      'Dein Fahrer, wie die anderen dich sehen. Wische zum Drehen.', 'Ton cycliste, comme les autres te voient. Glisse pour le tourner.') });
  let canvas, gpu, flat, look, raf = 0, last = 0, turn = FROM, legs = 0.9, rest = 0, stale = true, grip = null;
  // What draws it in 3D comes when it is first shown; where there is no WebGL2, or it goes, the flat one takes its place, on a
  // canvas of its own: one that had a WebGL2 context gives no other.
  const open = async with3d => {
    const own = (canvas = h('canvas'));
    fill(el, own);
    const made = with3d ? (await Promise.all([import('./fitting3d.js'), import('./human.js').then(m => m.ready())]).catch(() => null))?.[0].three(own) : null;
    if (canvas !== own) { made?.stop(); return; }
    if (made) own.addEventListener('webglcontextlost', () => { if (gpu) { gpu = null; open(false); } });
    else if (with3d) { open(false); return; }
    else flat = own.getContext('2d');
    gpu = made;
    stale = true;
  };
  const frame = t => {
    raf = 0;
    if (!el.isConnected) return;
    raf = requestAnimationFrame(frame);
    if (t - last < 30 || !(gpu || flat)) return;
    const dt = last ? Math.min(0.1, (t - last) / 1000) : 0, ratio = Math.min(2, devicePixelRatio || 1);
    last = t;
    if (!still) {
      legs += dt * (RPM / 60) * Math.PI * 2;
      if (grip === null && (rest -= dt) <= 0) turn += TURN * dt;
    }
    const [w, hgt] = [Math.round(canvas.clientWidth * ratio), Math.round(canvas.clientHeight * ratio)];
    if (!w || !hgt || (still && !stale && canvas.width === w && canvas.height === hgt)) return;
    if (canvas.width !== w || canvas.height !== hgt) Object.assign(canvas, { width: w, height: hgt });
    stale = false;
    if (gpu) { gpu.draw(look, pose(legs, legs * 0.8, {}, look), turn); return; }
    flat.clearRect(0, 0, w, hgt);
    cyclist(flat, w / 2, hgt * 0.94, hgt / 1.95, look, legs);
  };
  el.addEventListener('pointerdown', e => { grip = e.clientX; el.setPointerCapture(e.pointerId); });
  el.addEventListener('pointermove', e => {
    if (grip === null) return;
    turn -= (e.clientX - grip) * SWIPE;
    [grip, rest, stale] = [e.clientX, REST, true];
  });
  for (const k of ['pointerup', 'pointercancel']) el.addEventListener(k, () => { grip = null; });
  return {
    el,
    // r: a rider as ride.js gives the picture.
    show(r) {
      if (!canvas) open(true);
      const now = lookFor(r);
      stale ||= now !== look;
      look = now;
      if (!raf) { last = 0; raf = requestAnimationFrame(frame); }
      return el;
    },
    // What it draws, and how, for the checks.
    get drawn() { return { look, three: !!gpu, turn }; },
    stop() { cancelAnimationFrame(raf); const g = gpu; gpu = canvas = null; g?.stop(); },
  };
}
