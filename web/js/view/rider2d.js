// A rider in flat colours on a 2D canvas, from behind: on the drawn road
// (world.js), in the wardrobe where there is no 3D (fitting.js); and the
// jersey alone, for the choice of its design (screens/wardrobe.js). Dressed
// as the 3D world's rider is (rider3d.js's lookFor).
import { DESIGNS } from '../engine/kit.js';

// A design (of DESIGNS) in its second colour over a jersey from the hem to
// the collar, in the box (x, y, w, h); as DRESS in rider3d.js has it on the
// torso, where the box is 0.34 m wide and 0.505 m high.
function design(ctx, name, second, x, y, w, h) {
  const box = (x0, z0, x1, z1) => ctx.fillRect(x + x0 * w, y + (1 - z1) * h, (x1 - x0) * w, (z1 - z0) * h);
  const shape = (...pts) => { ctx.beginPath(); pts.forEach(([u, v]) => ctx.lineTo(x + u * w, y + (1 - v) * h)); ctx.fill(); };
  const was = ctx.globalAlpha;
  ctx.fillStyle = second;
  switch (name) {
    case 'band': box(0, 0.47, 1, 0.62); break;
    case 'hoops': for (let i = 0; i < 4; i++) box(0, 0.1 + i * 0.22, 1, 0.2 + i * 0.22); break;
    case 'sides': box(0, 0, 0.17, 1); box(0.83, 0, 1, 1); break;
    case 'yoke': box(0, 0.7, 1, 1); break;
    case 'halves': box(0, 0, 1, 0.38); break;
    case 'stripe': box(0.39, 0, 0.61, 1); break;
    case 'sash': shape([0, 0.98], [0, 0.7], [1, 0], [1, 0.28]); break;
    case 'chevron': shape([0, 0.4], [0, 0.55], [0.5, 0.75], [1, 0.55], [1, 0.4], [0.5, 0.6]); break;
    case 'panel': box(0, 0.33, 1, 0.36); box(0, 0.385, 1, 0.675); box(0, 0.7, 1, 0.73); break;
    case 'stripes': for (let i = 0; i < 5; i++) box(0.05 + i * 0.2, 0, 0.15 + i * 0.2, 1); break;
    case 'dots': for (let row = 0; row < 7; row++) for (let at = row % 2 ? 0.02 : 0.18; at < 1; at += 0.32) {
      ctx.beginPath();
      ctx.arc(x + at * w, y + (0.08 + row * 0.155) * h, 0.095 * w, 0, 7);
      ctx.fill();
    } break;
    case 'fade': for (let i = 0; i < 5; i++) {
      ctx.globalAlpha = was * [0.2, 0.25, 0.33, 0.5, 1][i];
      box(0, 0.16 + i * 0.15, 1, 1);
    } ctx.globalAlpha = was;
  }
}
// Its sleeves are of the second colour.
const SLEEVES = ['sides', 'yoke', 'fade'];

// The jersey alone, spread out, in a canvas: a design in two colours, with
// a line round it, so that a white one is seen on a light ground.
export function shirt(ctx, w, h, name, main, second) {
  const at = pts => { ctx.beginPath(); pts.forEach(([u, v]) => ctx.lineTo(u * w, v * h)); ctx.closePath(); };
  const sleeve = s => [[0.5 + s * 0.2, 0.06], [0.5 + s * 0.48, 0.34], [0.5 + s * 0.35, 0.48], [0.5 + s * 0.22, 0.34]];
  const body = [[0.38, 0.04], [0.62, 0.04], [0.74, 0.1], [0.74, 0.96], [0.26, 0.96], [0.26, 0.1]];
  ctx.strokeStyle = 'rgba(20,48,61,.55)';
  ctx.lineWidth = w / 44;
  ctx.fillStyle = SLEEVES.includes(name) ? second : main;
  for (const s of [-1, 1]) { at(sleeve(s)); ctx.fill(); ctx.stroke(); }
  ctx.fillStyle = main;
  at(body);
  ctx.fill();
  ctx.save();
  ctx.clip();
  design(ctx, name, second, 0.26 * w, 0.04 * h, 0.48 * w, 0.92 * h);
  ctx.restore();
  at(body);
  ctx.stroke();
}

// A rider from behind, standing on the road at (x, y), k px to a metre; look:
// rider3d.js's; a: the cranks' angle. Sprinting, out of the saddle (up, 0 to
// 1, rider3d.js's riding), the rider is higher and the bike rocks from side
// to side under them with each stroke.
export function cyclist(ctx, x, y, k, look, a, up = 0) {
  const { wear } = look, name = DESIGNS[look.design];
  const limb = (pts, width, color) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width * k;
    ctx.beginPath();
    pts.forEach(([px, py], i) => (i ? ctx.lineTo(x + px * k, y - py * k) : ctx.moveTo(x + px * k, y - py * k)));
    ctx.stroke();
  };
  const lift = up * 0.2;
  const rock = Math.sin(a) * up * 0.12; // how far the bike leans, per metre of height
  const sway = Math.sin(a) * (0.015 + up * 0.02);
  const between = (p, q, t) => p.map((v, i) => v + (q[i] - v) * t);
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.fillStyle = 'rgba(40,50,50,.18)';
  ctx.beginPath();
  ctx.ellipse(x, y, 0.34 * k, 0.07 * k, 0, 0, 7);
  ctx.fill();
  limb([[rock * 0.62, 0.62], [rock * 0.9, 0.9]], 0.045, wear.frame);
  limb([[0, 0.03], [rock * 0.66, 0.66]], 0.05, '#22333b'); // the wheel
  if (up > 0.3) limb([[rock * 0.92 - 0.06, 0.93], [rock * 0.92 + 0.06, 0.93]], 0.08, '#22333b'); // the saddle, in sight
  for (const s of [-1, 1]) {
    const foot = 0.3 + 0.16 * Math.sin(a + (s > 0 ? Math.PI : 0));
    const knee = [s * 0.14 + rock * 0.5, 0.42 + foot * 0.55 + lift * 0.7];
    const ankle = [s * 0.12 + rock * foot, foot];
    limb([[s * 0.1 + sway, 0.92 + lift], knee], 0.14, wear.shorts);
    limb([knee, ankle], 0.095, wear.skin);
    limb([between(knee, ankle, look.cut[1]), ankle], 0.1, wear.socks);
    limb([ankle, [ankle[0], foot - 0.04]], 0.1, wear.shoes);
  }
  const sleeve = SLEEVES.includes(name) ? wear.accent : wear.jersey;
  for (const s of [-1, 1]) {
    const elbow = [s * 0.25 + rock * 1.1, 1.1 + lift * 0.4];
    limb([elbow, [s * 0.2 + rock, 0.98]], 0.075, wear.skin);
    limb([[s * 0.17 + sway, 1.34 + lift], between([s * 0.17 + sway, 1.34 + lift], elbow, 0.85)], 0.085, sleeve);
  }
  limb([[sway, 0.97 + lift], [0, 1.0 + lift]], 0.3, wear.shorts);
  const top = (dy, dx = 0) => [x + (sway + dx) * k, y - (dy + lift) * k];
  // The back, with the jersey's design on it where it is large enough to see.
  ctx.fillStyle = wear.jersey;
  ctx.beginPath();
  ctx.moveTo(...top(0.98, -0.14));
  ctx.quadraticCurveTo(...top(1.3, -0.26), ...top(1.43, -0.16));
  ctx.lineTo(...top(1.43, 0.16));
  ctx.quadraticCurveTo(...top(1.3, 0.26), ...top(0.98, 0.14));
  ctx.fill();
  if (name !== 'plain' && k > 6) {
    ctx.save();
    ctx.clip();
    design(ctx, name, wear.accent, ...top(1.44, -0.22), 0.44 * k, 0.46 * k);
    ctx.restore();
  }
  // A woman's ponytail, under the helmet with its stripe.
  if (look.woman) limb([[sway, 1.5 + lift], [sway * 1.6, 1.33 + lift]], 0.06, wear.hair);
  ctx.fillStyle = wear.helmet;
  ctx.beginPath();
  ctx.ellipse(...top(1.56), 0.12 * k, 0.14 * k, 0, 0, 7);
  ctx.fill();
  ctx.fillStyle = wear.accent;
  ctx.fillRect(...top(1.7, -0.025), 0.05 * k, 0.24 * k);
}
