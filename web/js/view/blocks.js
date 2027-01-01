// What stands on the drawn road's land (world.js), in flat colours and few
// shapes: trees, animals, birds, houses, a tractor, a train, a mill. Most
// stand up like boards that face you, at (x, y) on the screen, k px to a
// metre; houses and coaches have sides (poly).
//
// pen, what they are drawn with, in the light and the haze where each stands:
//   ctx; C(hex), a colour; leaf(hex, kind), of leaves, by the season; top(hex), of
//   what snow lies on; poly(p, colour), a flat shape of points [x, y, z, ...]
//   on the land, false where it draws none of it; look, the region's colours (flat.js); bare(kind), whether
//   it stands bare in this season; season, summer where the place has
//   none; eye, where the camera is.

const TAU = 2 * Math.PI;
const frac = v => v - Math.floor(v);

// Round shapes of one colour in one path: [x, y, half width, half height, ...].
function blobs(ctx, colour, ...e) {
  ctx.fillStyle = colour;
  ctx.beginPath();
  for (let i = 0; i < e.length; i += 4) { ctx.moveTo(e[i] + e[i + 2], e[i + 1]); ctx.ellipse(e[i], e[i + 1], e[i + 2], e[i + 3], 0, 0, TAU); }
  ctx.fill();
}
export function shape(ctx, colour, ...p) {
  ctx.fillStyle = colour;
  ctx.beginPath();
  for (let i = 0; i < p.length; i += 2) if (i) ctx.lineTo(p[i], p[i + 1]); else ctx.moveTo(p[i], p[i + 1]);
  ctx.fill();
}
const rect = (ctx, colour, x, y, w, h) => { ctx.fillStyle = colour; ctx.fillRect(x, y, w, h); };

// ---------- trees ----------

const TRUNK = '#7d6a52';
// Half as wide and as high as its crown is, of its height: far off, as a block, and nearer, round.
const BLOCK = { poplar: [0.13, 0.95], bush: [0.5, 0.55], birch: [0.2, 0.9], '': [0.32, 0.85] };
const ROUND = { poplar: [0.14, 0.4], birch: [0.2, 0.36], willow: [0.36, 0.33], '': [0.36, 0.3] };

// s: px tall; seed: 0..1, its own.
export function tree(pen, kind, x, y, s, seed) {
  const { ctx, C } = pen;
  if (kind === 'stone') {
    shape(ctx, pen.top('#a9a59c'), x - s * 0.8, y, x - s * 0.55, y - s * 0.7, x + s * 0.1, y - s, x + s * 0.7, y - s * 0.55, x + s * 0.85, y);
    if (s > 8) shape(ctx, pen.top('#c0bcb2'), x - s * 0.55, y - s * 0.7, x + s * 0.1, y - s, x + s * 0.2, y - s * 0.4, x - s * 0.4, y - s * 0.3);
    return;
  }
  if (kind === 'heather' || kind === 'flower' || kind === 'tuft' || kind === 'reed') {
    if (s < 3) return;
    if (kind === 'reed') { for (const [a, h] of [[-0.3, 0.8], [-0.1, 1], [0.12, 0.85], [0.3, 0.7]]) rect(ctx, pen.leaf('#93a562'), x + a * s, y - h * s,
      Math.max(1, s * 0.07), h * s); return; }
    if (kind === 'tuft') { for (const a of [-0.35, 0, 0.3]) rect(ctx, pen.leaf('#a9b06c'), x + a * s, y - s * (1 - Math.abs(a)), s * 0.2, s * (1 - Math.abs(a))); return; }
    if (kind === 'heather') { rect(ctx, pen.leaf('#8f9a6a'), x - s, y - s * 0.6, 2 * s, s * 0.6);
      rect(ctx, C(pen.season === 'summer' ? '#a05f9c' : '#8a6f6d'), x - s * 0.8, y - s * 0.9, 1.6 * s, s * 0.45); return; }
    const c = ['#f4d35e', '#ffffff', '#e8657a'][Math.floor(seed * 3)];
    if (['spring', 'summer'].includes(pen.season)) for (const [a, h] of [[-0.9, 0.5], [0, 0.8], [0.8, 0.45]]) rect(ctx, C(c), x + a * s, y - h * s, s * 0.3, s * 0.3);
    return;
  }
  const crown = pen.look.crowns[kind] || pen.look.crowns.broad, dark = pen.leaf(crown[0], kind);
  // Far off a tree is a block or two.
  if (s < 13) {
    if (kind === 'pine' || kind === 'fir') return shape(ctx, dark, x - s * 0.24, y - s * 0.08, x, y - s, x + s * 0.24, y - s * 0.08);
    const [w, h] = BLOCK[kind] || BLOCK[''];
    return rect(ctx, pen.bare(kind) ? C('#94897a') : dark, x - s * w, y - s * h, 2 * s * w, s * (h - (kind === 'bush' ? 0 : 0.2)));
  }
  if (pen.bare(kind)) return bareTree(pen, kind, x, y, s);
  // Nearer, still small: its trunk and its crown.
  if (s < 26 && kind !== 'bush' && kind !== 'pine' && kind !== 'fir') {
    const [w, h] = ROUND[kind] || ROUND[''];
    rect(ctx, C(kind === 'birch' ? '#ece8dd' : TRUNK), x - s * 0.03, y - s * 0.4, Math.max(1, s * 0.06), s * 0.4);
    return blobs(ctx, dark, x, y - s * (0.95 - h), s * w, s * h);
  }
  const lit = pen.leaf(crown[1], kind);
  if (kind === 'pine' || kind === 'fir') {
    rect(ctx, C(TRUNK), x - s * 0.025, y - s * 0.13, s * 0.05, s * 0.13);
    shape(ctx, dark, x - s * 0.24, y - s * 0.12, x, y - s * 0.7, x + s * 0.24, y - s * 0.12);
    shape(ctx, pen.top(lit, true), x - s * 0.18, y - s * 0.42, x, y - s, x + s * 0.18, y - s * 0.42);
    return undefined;
  }
  if (kind === 'poplar') {
    const w = pen.narrow ? 0.65 : 1;
    rect(ctx, C('#8f7a5f'), x - s * 0.02, y - s * 0.25, s * 0.04, s * 0.25);
    blobs(ctx, dark, x, y - s * 0.6, s * 0.14 * w, s * 0.42);
    blobs(ctx, lit, x - s * 0.03 * w, y - s * 0.64, s * 0.08 * w, s * 0.34);
    return undefined;
  }
  if (kind === 'bush') {
    blobs(ctx, dark, x - s * 0.25, y - s * 0.32, s * 0.42, s * 0.34, x + s * 0.28, y - s * 0.4, s * 0.42, s * 0.42);
    blobs(ctx, lit, x + s * 0.2, y - s * 0.52, s * 0.24, s * 0.2);
    return undefined;
  }
  if (kind === 'birch') {
    rect(ctx, C('#ece8dd'), x - s * 0.022, y - s * 0.45, s * 0.044, s * 0.45);
    rect(ctx, C('#5b564d'), x - s * 0.022, y - s * 0.2, s * 0.03, s * 0.02);
    rect(ctx, C('#5b564d'), x - s * 0.005, y - s * 0.3, s * 0.027, s * 0.02);
    blobs(ctx, dark, x, y - s * 0.65, s * 0.19, s * 0.34, x + s * 0.12, y - s * 0.5, s * 0.13, s * 0.18);
    blobs(ctx, lit, x - s * 0.05, y - s * 0.72, s * 0.1, s * 0.19);
    return undefined;
  }
  if (kind === 'willow') { // cut back to a knot each few years
    rect(ctx, C(TRUNK), x - s * 0.07, y - s * 0.42, s * 0.14, s * 0.42);
    blobs(ctx, dark, x, y - s * 0.66, s * 0.36, s * 0.33);
    blobs(ctx, lit, x - s * 0.08, y - s * 0.74, s * 0.2, s * 0.2);
    return undefined;
  }
  // A broad tree, and small a fruit tree with its apples.
  rect(ctx, C(TRUNK), x - s * 0.03, y - s * 0.35, s * 0.06, s * 0.35);
  blobs(ctx, dark, x, y - s * 0.62, s * 0.3, s * 0.3, x - s * 0.18, y - s * 0.5, s * 0.2, s * 0.18, x + s * 0.2, y - s * 0.52, s * 0.19, s * 0.17);
  blobs(ctx, lit, x - s * 0.06, y - s * 0.7, s * 0.16, s * 0.14);
  if (kind === 'fruit' && s > 26) {
    const c = C(pen.season === 'spring' ? '#fbe3ea' : '#d9493a');
    for (const [a, h] of [[-0.2, 0.52], [0.02, 0.5], [0.2, 0.58], [0.1, 0.78]]) rect(ctx, c, x + a * s, y - h * s, s * 0.05, s * 0.05);
  }
  return undefined;
}

// In winter: the trunk, its boughs, and a haze of twigs, fainter than they are.
function bareTree(pen, kind, x, y, s) {
  const { ctx, C } = pen, slim = kind === 'poplar' || kind === 'birch', a = ctx.globalAlpha;
  ctx.globalAlpha = a * 0.45;
  if (slim) blobs(ctx, C('#857565'), x, y - s * 0.6, s * 0.12, s * 0.42); else blobs(ctx, C('#8a7a6a'), x, y - s * 0.62, s * 0.3, s * 0.3);
  ctx.globalAlpha = a;
  const wood = C(kind === 'birch' ? '#dcd7ca' : '#6b5a4a');
  if (slim) return rect(ctx, wood, x - s * 0.018, y - s * 0.85, s * 0.036, s * 0.85);
  rect(ctx, wood, x - s * 0.025, y - s * 0.44, s * 0.05, s * 0.44);
  if (s < 30) return undefined;
  ctx.strokeStyle = wood;
  ctx.lineWidth = Math.max(1, s * 0.022);
  ctx.beginPath();
  for (const [u, v, p, q] of [[0, 0.4, -0.22, 0.78], [0, 0.42, 0.24, 0.8], [0, 0.42, 0.04, 0.9], [0, 0.36, -0.28, 0.58], [0, 0.38, 0.3, 0.6]]) {
    ctx.moveTo(x + u * s, y - v * s);
    ctx.lineTo(x + p * s, y - q * s);
  }
  ctx.stroke();
  return undefined;
}

// ---------- animals ----------

// Each a few blocks from the side, its head to the right: [colour, x, y, wide,
// high] in m from where it stands; `head` goes down to the grass by `down` m.
const DARK = '#3c4a52', HORN = '#efe6d2', EYE = '#26262a';
const legs = (c, h, ...x) => x.map(v => [c, v, 0, 0.13, h]);
const BEASTS = {
  cow: { down: 0.72, body: [...legs(DARK, 0.62, -0.88, -0.6, 0.5, 0.77), ['#f0b3ab', -0.5, 0.46, 0.34, 0.16], ['#ffffff', -0.95, 0.58, 1.9, 0.82],
    [DARK, -0.66, 0.9, 0.52, 0.5], [DARK, 0.14, 0.7, 0.44, 0.46], [DARK, -1.02, 0.72, 0.08, 0.6]],
    head: [['#ffffff', 0.86, 1.1, 0.46, 0.46], [DARK, 0.8, 1.38, 0.3, 0.2], ['#f0b3ab', 1.26, 1.1, 0.16, 0.24], [EYE, 1.14, 1.34, 0.08, 0.09]] },
  brown: { down: 0.7, body: [...legs('#80502f', 0.6, -0.86, -0.58, 0.5, 0.75), ['#a9714b', -0.95, 0.56, 1.9, 0.8], ['#8a5a3b', -0.7, 0.9, 0.55, 0.46],
    ['#8a5a3b', -1.02, 0.7, 0.08, 0.6]],
    head: [['#a9714b', 0.86, 1.08, 0.46, 0.44], ['#f1e4d2', 1.22, 1.06, 0.18, 0.26], [HORN, 0.94, 1.5, 0.08, 0.2], [EYE, 1.12, 1.32, 0.08, 0.09],
      ['#e2b03a', 0.84, 0.92, 0.17, 0.17]] },
  highland: { down: 0.55, body: [...legs('#8f4c20', 0.5, -0.82, -0.55, 0.48, 0.72), ['#b9682f', -0.95, 0.42, 1.85, 0.92], ['#a35725', -0.9, 0.34, 0.5, 0.3],
    ['#a35725', -0.2, 0.3, 0.42, 0.3], ['#a35725', 0.42, 0.34, 0.4, 0.3], ['#a35725', -1.03, 0.55, 0.1, 0.72]],
    head: [['#b9682f', 0.76, 0.98, 0.5, 0.5], ['#d58a48', 0.92, 1.18, 0.34, 0.34], ['#e6b48c', 1.22, 0.98, 0.14, 0.2],
      [HORN, 0.56, 1.46, 0.98, 0.09], [HORN, 0.5, 1.46, 0.1, 0.26], [HORN, 1.48, 1.46, 0.1, 0.26]] },
  longhorn: { down: 0.6, body: [...legs('#6f3823', 0.66, -0.84, -0.56, 0.5, 0.75), ['#93492d', -0.95, 0.62, 1.85, 0.74], ['#f1e4d2', -0.5, 0.62, 0.7, 0.24],
    ['#6f3823', -1.02, 0.7, 0.08, 0.6]],
    head: [['#93492d', 0.84, 1.12, 0.48, 0.42], ['#6f3823', 1.24, 1.1, 0.14, 0.22], [HORN, 0.78, 1.5, 0.12, 0.85], [HORN, 1.06, 1.5, 0.12, 0.85],
      [HORN, 0.7, 2.2, 0.1, 0.26], [HORN, 1.16, 2.2, 0.1, 0.26], [EYE, 1.1, 1.36, 0.08, 0.08]] },
  sheep: { down: 0.4, body: [...legs('#4a4440', 0.36, -0.44, -0.24, 0.2, 0.38), ['#f4f1e8', -0.58, 0.32, 1.16, 0.58], ['#f4f1e8', -0.46, 0.84, 0.9, 0.12],
    ['#ddd8ca', -0.58, 0.32, 1.16, 0.14]],
    head: [['#4a4440', 0.5, 0.6, 0.34, 0.3], ['#f4f1e8', 0.46, 0.82, 0.24, 0.14], ['#4a4440', 0.4, 0.74, 0.12, 0.08]] },
  goat: { down: 0.5, body: [...legs('#8a6a4c', 0.46, -0.42, -0.22, 0.2, 0.36), ['#ece4d4', -0.52, 0.42, 1.04, 0.46], ['#a57f5b', -0.52, 0.42, 0.46, 0.46],
    ['#a57f5b', -0.6, 0.8, 0.12, 0.16]],
    head: [['#ece4d4', 0.44, 0.76, 0.36, 0.28], ['#6d5a48', 0.4, 1.02, 0.08, 0.24], ['#6d5a48', 0.52, 1.02, 0.08, 0.2], ['#ece4d4', 0.62, 0.6, 0.08, 0.18],
      [EYE, 0.64, 0.92, 0.06, 0.06]] },
  pig: { down: 0.2, body: [...legs('#e08f8c', 0.3, -0.56, -0.34, 0.28, 0.5), ['#f2aeaa', -0.7, 0.24, 1.4, 0.6], ['#e08f8c', -0.78, 0.66, 0.1, 0.12]],
    head: [['#f2aeaa', 0.6, 0.36, 0.42, 0.42], ['#d97b79', 1.0, 0.42, 0.13, 0.2], ['#e08f8c', 0.62, 0.74, 0.16, 0.16], [EYE, 0.84, 0.62, 0.07, 0.07]] },
  horse: { down: 0.95, body: [...legs('#6d452d', 0.92, -0.84, -0.6, 0.46, 0.7), ['#8f5d3e', -0.9, 0.84, 1.72, 0.62], ['#3d2c22', -1.04, 0.55, 0.16, 0.85]],
    head: [['#8f5d3e', 0.56, 1.24, 0.36, 0.66], ['#8f5d3e', 0.6, 1.72, 0.66, 0.3], ['#3d2c22', 0.46, 1.3, 0.14, 0.78], ['#6d452d', 0.62, 2.0, 0.1, 0.14],
      ['#6d452d', 1.18, 1.72, 0.12, 0.2], [EYE, 0.92, 1.88, 0.07, 0.07]] },
  donkey: { down: 0.7, body: [...legs('#7d776f', 0.6, -0.6, -0.4, 0.34, 0.54), ['#9c968d', -0.68, 0.54, 1.34, 0.52], ['#5c564e', -0.76, 0.5, 0.08, 0.5]],
    head: [['#9c968d', 0.44, 0.86, 0.28, 0.46], ['#9c968d', 0.48, 1.16, 0.5, 0.26], ['#e9e4da', 0.88, 1.14, 0.14, 0.2], ['#7d776f', 0.48, 1.4, 0.09, 0.32],
      ['#7d776f', 0.62, 1.4, 0.09, 0.32], [EYE, 0.74, 1.3, 0.06, 0.06]] },
  zebra: { down: 0.8, body: [...legs('#ece6da', 0.78, -0.72, -0.5, 0.4, 0.6), ['#ece6da', -0.78, 0.72, 1.5, 0.54], ...[-0.66, -0.4, -0.14, 0.12, 0.38, 0.6].map(u =>
    ['#3a3532', u, 0.74, 0.1, 0.52])],
    head: [['#ece6da', 0.48, 1.06, 0.32, 0.56], ['#ece6da', 0.52, 1.48, 0.56, 0.26], ['#3a3532', 0.4, 1.12, 0.12, 0.68], ['#3a3532', 0.66, 1.48, 0.08, 0.26],
      ['#3a3532', 1.0, 1.48, 0.12, 0.18], ['#ece6da', 0.54, 1.72, 0.09, 0.13], [EYE, 0.8, 1.62, 0.06, 0.06]] },
  deer: { down: 0.65, body: [...legs('#8f6238', 0.6, -0.5, -0.32, 0.3, 0.46), ['#b98550', -0.58, 0.56, 1.14, 0.42], ['#f2e8d8', -0.64, 0.74, 0.12, 0.2]],
    head: [['#b98550', 0.4, 0.86, 0.22, 0.42], ['#b98550', 0.44, 1.2, 0.42, 0.22], ['#7a5636', 0.42, 1.42, 0.06, 0.42], ['#7a5636', 0.6, 1.42, 0.06, 0.42],
      ['#7a5636', 0.3, 1.62, 0.16, 0.06], ['#7a5636', 0.62, 1.68, 0.2, 0.06], [EYE, 0.66, 1.3, 0.06, 0.06]] },
  kangaroo: { down: 0.35, body: [['#a87a50', -0.95, 0.06, 0.75, 0.16], ['#a87a50', -0.26, 0, 0.56, 0.14], ['#c0946a', -0.38, 0.1, 0.58, 0.56],
    ['#c0946a', -0.12, 0.5, 0.36, 0.56], ['#e6cfae', 0.12, 0.5, 0.12, 0.46], ['#a87a50', 0.2, 0.72, 0.22, 0.1]],
    head: [['#c0946a', 0.02, 1.04, 0.44, 0.26], ['#a87a50', 0.04, 1.28, 0.09, 0.24], ['#a87a50', 0.18, 1.28, 0.09, 0.24], [EYE, 0.26, 1.16, 0.06, 0.06]] },
  monkey: { down: 0.2, body: [...legs('#75654e', 0.26, -0.28, 0.12), ['#8d7b62', -0.34, 0.2, 0.6, 0.34], ['#75654e', -0.44, 0.44, 0.1, 0.42],
    ['#75654e', -0.6, 0.78, 0.24, 0.09]],
    head: [['#8d7b62', 0.16, 0.44, 0.3, 0.3], ['#4e443a', 0.38, 0.44, 0.14, 0.18]] },
  marmot: { down: 0.16, body: [['#5a4838', -0.42, 0.02, 0.2, 0.07], ['#8d7656', -0.25, 0, 0.3, 0.2], ['#8d7656', -0.1, 0.1, 0.18, 0.24]],
    head: [['#5a4838', -0.06, 0.34, 0.17, 0.12], ['#b9a98c', 0.07, 0.35, 0.07, 0.07], [EYE, 0.02, 0.4, 0.03, 0.03]] },
  duck: { down: 0.06, body: [['#8a7358', -0.26, 0, 0.5, 0.18], ['#d9d2c4', -0.1, 0.02, 0.22, 0.12]],
    head: [['#2f7a52', 0.14, 0.16, 0.16, 0.16], ['#e8b53a', 0.3, 0.18, 0.1, 0.06]] },
  swan: { down: 0.2, body: [['#ffffff', -0.52, 0, 0.9, 0.32], ['#e9edee', -0.6, 0.14, 0.5, 0.22]],
    head: [['#ffffff', 0.3, 0.2, 0.11, 0.6], ['#ffffff', 0.3, 0.7, 0.24, 0.14], ['#e8833a', 0.54, 0.7, 0.12, 0.08]] },
  gull: { down: 0.04, body: [['#e8a63a', -0.04, 0, 0.05, 0.12], ['#ffffff', -0.24, 0.1, 0.44, 0.17], ['#aab4bb', -0.3, 0.16, 0.36, 0.11]],
    head: [['#ffffff', 0.12, 0.22, 0.16, 0.15], ['#e8b53a', 0.28, 0.25, 0.09, 0.05]] },
};

// side: −1..1, how far it is seen from the side, and which way it looks;
// t: s; still: it does not move.
export function animal(pen, kind, x, y, k, side, seed, t) {
  const { ctx, C } = pen, a = BEASTS[kind] || BEASTS[kind.split(' ')[0]] || BEASTS.cow, f = side < 0 ? -1 : 1, thin = Math.max(0.55, Math.abs(side));
  const part = ([c, u, v, w, h], dy = 0) => {
    const l = u * thin, b = w * (w > 0.2 ? thin : 1);
    rect(ctx, C(c), x + (f > 0 ? l : -l - b) * k, y - (v + h + dy) * k, b * k, h * k);
  };
  // Far off, a block with a head.
  if (k < 4.5) {
    const [c, u, v, w, h] = a.body.reduce((m, p) => (p[3] * p[4] > m[3] * m[4] ? p : m));
    part([c, u, 0.2, w, v + h - 0.2]);
    if (k > 2.2) part(a.head[0]);
    return;
  }
  // Most of the time its head is down in the grass; now and then it looks up.
  const u = frac(seed * 7 + t / (14 + seed * 9)), down = u < 0.6 ? 1 : u < 0.64 ? (0.64 - u) / 0.04 : u > 0.96 ? (u - 0.96) / 0.04 : 0;
  // Some of the big ones lie down.
  const lies = a.down > 0.5 && seed < 0.16 && !['horse', 'donkey', 'zebra'].includes(kind), low = lies ? a.body[0][4] - 0.08 : 0;
  for (const p of a.body) { if (lies && p[2] === 0) continue; part(p, -low); }
  for (const p of a.head) part(p, -low - (lies ? 0 : down * a.down));
}

// A bird in the air or on the ground, flap: −1..1, or 0 at rest.
export function bird(pen, x, y, k, flap, colour = '#46525a') {
  const { ctx, C } = pen, c = C(colour), s = Math.max(1, 0.1 * k);
  rect(ctx, c, x - 0.16 * k, y - s, 0.32 * k, s);
  if (!flap) return rect(ctx, c, x + 0.08 * k, y - s * 2, s, s);
  rect(ctx, c, x - 0.5 * k, y - s - flap * 0.2 * k, 0.36 * k, s);
  return rect(ctx, c, x + 0.14 * k, y - s - flap * 0.2 * k, 0.36 * k, s);
}

// ---------- what people made ----------

// A box l long along `turn` (rad, from the east), w wide, from z0 (one height,
// or its four corners') to z1: its corners on the ground, its sides, 0, 2
// along its length, 1, 3 its ends, and its top, as flat shapes.
function cube(x, y, l, w, turn, z0, z1) {
  const ux = Math.cos(turn), uy = Math.sin(turn), L = l / 2, W = w / 2, foot = n => (typeof z0 === 'number' ? z0 : z0[n]);
  const at = [[-L, -W], [L, -W], [L, W], [-L, W]].map(([u, v]) => [x + ux * u - uy * v, y + uy * u + ux * v]);
  const sides = at.map((a, n) => { const m = (n + 1) & 3, c = at[m]; return [a[0], a[1], foot(n), c[0], c[1], foot(m), c[0], c[1], z1, a[0], a[1], z1]; });
  return { x, y, ux, uy, L, W, z1, at, sides, top: at.flatMap(p => [p[0], p[1], z1]) };
}
// It, its sides that face you and then its top; seen(n): of a side that is in the picture. Returns which sides face you.
function box(pen, { x, y, ux, uy, L, W, z1, sides, top: over }, colour, top, seen) {
  const { eye, poly } = pen, dx = eye.x - x, dy = eye.y - y, su = dx * ux + dy * uy, sv = dy * ux - dx * uy;
  const faces = [sv < -W, su > L, sv > W, su < -L];
  for (let n = 0; n < 4; n++) if (faces[n] && poly(sides[n], colour(n)) !== false) seen?.(n);
  if (top && eye.z > z1) poly(over, top);
  return faces;
}

// A flat patch on a wall from a to b: u0..u1 of the way, from z0 to z1.
const patch = (a, b, u0, u1, z0, z1) => {
  const X = u => a[0] + (b[0] - a[0]) * u, Y = u => a[1] + (b[1] - a[1]) * u;
  return [X(u0), Y(u0), z0, X(u1), Y(u1), z0, X(u1), Y(u1), z1, X(u0), Y(u0), z1];
};

// The shapes of a house (engine/around.js's), on ground foot(x, y) m high, and its colours: worked out once, as it stands there.
function built(R, { walls, roofs }, { x, y, z, l, w, turn, high, kind }, foot) {
  const q = Math.floor(Math.abs(x * 3 + y * 7)) % 97, church = kind === 'church', farm = kind === 'farm', S = church && R.church;
  const wall = S ? (S.wall === 'brick' ? '#a8644e' : S.wall) : farm && R.brickFarms ? '#a95b45' : walls[q % walls.length];
  const roof = S ? S.roof : roofs[(q >> 2) % roofs.length], flat = kind === 'block' || (!church && !farm && R.shapes[q % R.shapes.length] === 'flat');
  const ux = Math.cos(turn), uy = Math.sin(turn), L = l / 2, W = w / 2;
  const z1 = z + (flat ? high : church ? high * 0.7 : Math.max(2.4, high * 0.6)), z2 = z1 + (flat ? 0 : Math.min(high * 0.7, W * 1.15));
  const at = (u, v) => [x + ux * u - uy * v, y + uy * u + ux * v], base = [[-L, -W], [L, -W], [L, W], [-L, W]].map(([u, v]) => Math.min(z, foot(...at(u, v))) - 0.05);
  const body = cube(x, y, l, w, turn, base, z1), spots = list => list.flatMap(([u, v, h]) => [...at(u, v), h]), E = 0.35;
  // What is in side n: [shape, colour].
  const openings = n => {
    const a = body.at[n], b = body.at[(n + 1) & 3], long = Math.hypot(b[0] - a[0], b[1] - a[1]), floors = Math.max(1, Math.floor((z1 - z) / 2.8)), all = [];
    if (church) {
      const m = Math.max(1, Math.round(long / 5));
      for (let i = 0; i < m; i++) all.push([patch(a, b, (i + 0.42) / m, (i + 0.58) / m, z + 1.6, z1 - 1), '#5b6b7a']);
      return all;
    }
    if (farm && long > 9) { // the barn's door
      return [[patch(a, b, 0.4, 0.4 + 3.4 / long, z, z + Math.min(3, z1 - z - 0.3)), '#f2f0ea'],
        [patch(a, b, 0.4 + 0.25 / long, 0.4 + 3.15 / long, z, z + Math.min(2.8, z1 - z - 0.5)), '#5a4032']];
    }
    const m = Math.min(9, Math.max(1, Math.round(long / 3.4)));
    for (let f = 0; f < Math.min(5, floors); f++) for (let i = 0; i < m; i++) {
      const u = (i + 0.5) / m, s = 0.55 / long, z0 = z + 0.9 + f * 2.8;
      if (z0 + 1.3 > z1) continue;
      if (!f && !(n & 1) && i === q % m) all.push([patch(a, b, u - s * 0.9, u + s * 0.9, z, z + 2.1), R.doors[q % R.doors.length]]);
      else all.push([patch(a, b, u - s, u + s, z0, z0 + 1.2), '#e8f1f4']);
    }
    return all;
  };
  const made = { wall, roof, flat, church, body, openings, inside: [] };
  if (flat) return made;
  const slope = v => spots([[-L - E, v, z1 - 0.2], [L + E, v, z1 - 0.2], [L + E, 0, z2], [-L - E, 0, z2]]), gable = u => spots([[u, -W, z1 - 0.05], [u, W, z1 - 0.05], [u, 0, z2]]);
  Object.assign(made, { gables: [null, gable(L), null, gable(-L)], slopes: [slope(W + E), slope(-W - E)] });
  if (!church) {
    if (!farm) { const c = at(L * 0.55, 0); made.chimney = cube(c[0], c[1], 0.7, 0.7, turn, z2 - 0.7, z2 + 0.8); }
    return made;
  }
  // Its tower at the west end, with a spire.
  const T = Math.max(3.4, Math.min(7, w * 0.62)), [cx, cy] = at(-L - T * 0.4, 0), up = z1 + high * 0.9 + 3, tip = up + T * 1.7, tower = cube(cx, cy, T, T, turn, z - 0.6, up);
  return Object.assign(made, { tower, spire: S?.roof || '#4f5560', bells: tower.at.map((a, n) => patch(a, tower.at[(n + 1) & 3], 0.36, 0.64, up - T * 0.75, up - T * 0.2)),
    spires: tower.at.map((a, n) => [...a, up, ...tower.at[(n + 1) & 3], up, cx, cy, tip]) });
}

// A house, far m off, on ground foot(x, y) m high.
export function house(pen, o, far, foot) {
  const { C, top, poly } = pen, it = (o.built ||= built(pen.region, pen.look, o, foot));
  const { wall, roof, flat, church, body, openings, inside, gables, slopes, chimney, tower, spire, spires, bells } = it;
  const shade = n => C(wall, n & 1 ? 0.88 : 1);
  const open = n => { if (far <= 110) for (const [p, colour] of inside[n] ||= openings(n)) poly(p, C(colour)); };
  if (flat) { box(pen, body, shade, top(roof), open); return; }
  // The gables, under the roof, then its far side and its near one, eaves out.
  const faces = box(pen, body, shade, null, open), e = (pen.eye.y - o.y) * body.ux - (pen.eye.x - o.x) * body.uy < 0 ? 0 : 1;
  for (const n of [1, 3]) if (faces[n]) poly(gables[n], shade(1));
  if (pen.eye.z > body.z1 || faces[1] || faces[3]) poly(slopes[e], top(roof, false, 0.86));
  poly(slopes[1 - e], top(roof));
  if (chimney && far < 70) box(pen, chimney, n => C('#8a5a4a', n & 1 ? 0.88 : 1), null);
  if (!church) return;
  const sides = box(pen, tower, shade, null, n => { if (far < 160) poly(bells[n], C('#4a5560')); });
  for (let n = 0; n < 4; n++) if (sides[n]) poly(spires[n], top(spire, false, n & 1 ? 0.88 : 1));
}

// A coach of the train, in its country's colours: `front` with its windscreen.
const TRAINS = { NL: ['#f4c430', '#24457c'], CH: ['#c62f2f', '#8d2226'], DE: ['#d8322c', '#a3241f'], AT: ['#d8322c', '#a3241f'], '': ['#dfe3e6', '#3a5f8a'] };
export function coach(pen, x, y, dir, z, front, land) {
  const [body, band] = TRAINS[land] || TRAINS[''], it = cube(x, y, 17, 2.8, Math.PI / 2 - dir, z + 0.9, z + 3.9), dark = pen.C('#2b3b44');
  box(pen, it, n => pen.C(body, n & 1 ? 0.92 : 1), pen.C('#d8dcde'), n => {
    const a = it.at[n], b = it.at[(n + 1) & 3];
    pen.poly(patch(a, b, 0, 1, z + 0.6, z + 1.5), pen.C(band));
    if (n & 1) pen.poly(patch(a, b, 0.15, 0.85, z + 2.3, z + 3.4), front ? dark : pen.C(band));
    else for (let i = 0; i < 6; i++) pen.poly(patch(a, b, (i + 0.2) / 6, (i + 0.8) / 6, z + 2.2, z + 3.2), dark);
  });
}

// From the side, going right (side > 0) or left.
export function tractor(pen, x, y, k, side, colour, t) {
  const { ctx, C } = pen, f = side < 0 ? -1 : 1, thin = Math.max(0.6, Math.abs(side));
  const part = (c, u, v, w, h) => rect(ctx, C(c), x + (f > 0 ? u * thin : (-u - w) * thin) * k, y - (v + h) * k, w * thin * k, h * k);
  part(colour, -0.3, 0.8, 2, 0.75);
  part(colour, -1.4, 0.9, 1.2, 0.5);
  part('#2b3b44', -1.2, 1.4, 1.15, 1.05);
  part('#cfe3ea', -1.05, 1.5, 0.85, 0.75);
  part(colour, -1.3, 2.4, 1.35, 0.14);
  part('#55606a', 1, 1.5, 0.1, 0.7);
  for (const [u, r] of [[-0.95, 0.78], [1.15, 0.5]]) {
    blobs(ctx, C('#2b2f33'), x + f * u * thin * k, y - r * k, r * thin * k, r * k);
    blobs(ctx, C('#e5b532'), x + f * u * thin * k, y - r * k, r * 0.45 * thin * k, r * 0.45 * k);
  }
  if (k < 9) return;
  // Its smoke, a puff at a time.
  const u = frac(t / 1.6);
  ctx.globalAlpha = 1 - u;
  rect(ctx, C('#8a9196'), x + (f * 1.05 * thin - 0.12) * k, y - (2.3 + u) * k, 0.24 * k, 0.24 * k);
  ctx.globalAlpha = 1;
}

// What stands high: a wind turbine, a mill, a lighthouse, a mast.
export function tower(pen, kind, x, y, k, high, t) {
  const { ctx, C } = pen;
  if (kind === 'windmill') return mill(ctx, x, y, 20 * k, C('#7a5f4a'), C('#5a4638'), t);
  if (kind === 'lighthouse') {
    const h = (high || 30) * k, w = Math.max(2, h * 0.09);
    for (let i = 0; i < 5; i++) {
      const [a, b, low, up] = [w * (1 - i * 0.07), w * (0.93 - i * 0.07), y - (h * i) / 5, y - (h * (i + 1)) / 5];
      shape(ctx, C(i & 1 ? '#ffffff' : '#c8402f'), x - a, low, x + a, low, x + b, up, x - b, up);
    }
    return rect(ctx, C('#f4d35e'), x - w * 0.5, y - h - w * 0.8, w, w * 0.8);
  }
  const h = (high || (kind === 'wind_turbine' ? 90 : 40)) * k;
  if (kind !== 'wind_turbine') return rect(ctx, C(kind === 'water_tower' ? '#b9b2a4' : '#a3aaae'), x - Math.max(0.5, h * 0.02), y - h, Math.max(1, h * 0.04), h);
  ctx.fillStyle = C('#f2f5f6');
  ctx.fillRect(x - Math.max(0.5, h * 0.012), y - h, Math.max(1, h * 0.024), h);
  ctx.beginPath();
  for (let i = 0; i < 3; i++) {
    const a = t * 0.7 + (i * TAU) / 3, [c, s, r] = [Math.cos(a), Math.sin(a), h * 0.42], b = Math.max(0.6, h * 0.013);
    ctx.moveTo(x - s * b, y - h + c * b); ctx.lineTo(x + c * r, y - h + s * r); ctx.lineTo(x + s * b, y - h - c * b);
  }
  return ctx.fill();
}

// A windmill, s px to its cap.
export function mill(ctx, x, y, s, colour, sails, t) {
  shape(ctx, colour, x - s * 0.33, y, x - s * 0.17, y - s, x + s * 0.17, y - s, x + s * 0.33, y);
  ctx.strokeStyle = sails;
  ctx.lineWidth = Math.max(1, s * 0.08);
  ctx.beginPath();
  for (const q of [0.4, 0.4 + Math.PI / 2]) {
    const c = Math.cos(q + t * 0.35) * s * 0.79, v = Math.sin(q + t * 0.35) * s * 0.79;
    ctx.moveTo(x - c, y - s * 1.04 - v);
    ctx.lineTo(x + c, y - s * 1.04 + v);
  }
  ctx.stroke();
}

// A cycling-node post, with its green ring.
export function post({ ctx }, x, y, k, n) {
  ctx.fillStyle = '#fff';
  ctx.fillRect(x - 0.05 * k, y - 1.5 * k, 0.1 * k, 1.5 * k);
  ctx.beginPath();
  ctx.arc(x, y - 1.6 * k, 0.28 * k, 0, 7);
  ctx.fill();
  ctx.strokeStyle = '#0b7a4b';
  ctx.lineWidth = 0.07 * k;
  ctx.stroke();
  if (k < 28) return;
  ctx.fillStyle = '#0b7a4b';
  ctx.font = `800 ${0.28 * k}px Overpass, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText(n, x, y - 1.5 * k);
}

// The town's name where the road comes into it: rim, field, letters, in capitals.
export function sign({ ctx, C }, x, y, k, name, [rim, field, letters, capitals]) {
  const text = capitals ? name.toUpperCase() : name, h = 0.62 * k, size = h * 0.62;
  ctx.font = `700 ${size}px Overpass, sans-serif`;
  const w = Math.max(1.3 * k, (size > 5 ? ctx.measureText(text).width : text.length * size * 0.55) + 0.4 * k), top = y - 2.1 * k;
  for (const e of [-0.36, 0.3]) rect(ctx, C('#8d9398'), x + e * w, top, 0.07 * k, 2.1 * k);
  rect(ctx, C(rim), x - w / 2 - 0.05 * k, top - 0.05 * k, w + 0.1 * k, h + 0.1 * k);
  rect(ctx, C(field), x - w / 2, top, w, h);
  if (size < 5) return;
  ctx.fillStyle = C(letters);
  ctx.textAlign = 'center';
  ctx.fillText(text, x, top + h * 0.72);
}
