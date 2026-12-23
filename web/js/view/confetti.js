// Confetti over the picture, for a finish and the end of a workout: a few
// seconds, out of both lower corners, in the colours of the jerseys. None
// for who asked their device for less motion.
import { COLOURS } from '../engine/kit.js';
import { h } from '../ui.js';

const N = 130;      // pieces
const LAST = 4.5;   // s
const DRAG = 1.6;   // a second: how soon the air stops one
const FALL = 0.34;  // of the height a second, once it falls

export function confetti(host) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const el = h('canvas', { class: 'confetti', 'aria-hidden': 'true' });
  host.append(el);
  const ctx = el.getContext('2d');
  const [w, y0] = [(el.width = el.clientWidth), (el.height = el.clientHeight)];
  const any = (a, b) => a + Math.random() * (b - a);
  const pieces = Array.from({ length: N }, (_, i) => {
    const left = i % 2 === 0;
    return { x: left ? -10 : w + 10, vx: (left ? 1 : -1) * any(0.15, 1.15) * Math.max(w, y0 * 0.7), vy: any(1, 2.3) * y0, at: any(0, 0.35),
      size: any(6, 12) * Math.min(1.6, Math.max(1, w / 900)), spin: any(4, 11), turn: any(0, 7), sway: any(6, 22), c: COLOURS[i % 8] };
  });
  const t0 = performance.now();
  const draw = () => {
    const now = (performance.now() - t0) / 1000;
    if (now > LAST || !el.isConnected) { el.remove(); return; }
    requestAnimationFrame(draw);
    ctx.clearRect(0, 0, w, y0);
    ctx.globalAlpha = Math.min(1, (LAST - now) / 0.8);
    for (const p of pieces) {
      const t = now - p.at;
      if (t < 0) continue;
      // Shot out, slowed by the air, and falling at last at one speed.
      const go = (1 - Math.exp(-DRAG * t)) / DRAG;
      const x = p.x + p.vx * go + Math.sin(t * 3 + p.turn) * p.sway * Math.min(1, t);
      const y = y0 * 0.85 - p.vy * go + FALL * y0 * DRAG * (t - go);
      const flat = Math.cos(p.spin * t + p.turn);
      ctx.setTransform(Math.cos(p.turn + t), Math.sin(p.turn + t), -Math.sin(p.turn + t) * flat, Math.cos(p.turn + t) * flat, x, y);
      ctx.fillStyle = p.c;
      ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.66);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  };
  requestAnimationFrame(draw);
}
