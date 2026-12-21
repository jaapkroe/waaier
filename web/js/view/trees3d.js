// The trees of the 3D world (world3d.js): a model of each kind, 1 m tall,
// that every tree of that kind is drawn with, and the leaves of those near
// the camera: cards with a picture of some sprays of leaves each, stuck all
// over the crown's lumps. From NEAR_AT on towards the camera the cards grow
// out of the lumps, which shrink behind them, so nothing pops up.

// m: from where to how near the leaves grow, by level of detail (0: none).
export const NEAR_AT = [0, 120, 180];
export const CORNER = 12; // numbers to a corner: model()'s

// What a corner is of: leaves (light by the crown), or bark of its colour.
const LEAF = 0, BARK = 1, BIRCH = 2, PINE = 3;
// The pictures on the cards, side by side: broad leaves, a fir's bough, bare twigs, a pine's tufts.
const CELLS = 4, BROAD = 0, BOUGH = 1, TWIG = 2, TUFT = 3, PIXELS = 256;

// The boughs of a bare tree: where they start, how thick, where each ends.
const BOUGHS = {
  broad: [[0, 0, 0.38], 0.014, [0.24, 0.06, 0.74], [-0.2, 0.14, 0.78], [0.06, -0.24, 0.72], [-0.1, -0.1, 0.92], [0.12, 0.16, 0.9], [-0.26, -0.06, 0.6]],
  birch: [[0, 0, 0.5], 0.008, [0.14, 0.04, 0.8], [-0.12, 0.08, 0.86], [0.02, -0.14, 0.75]],
  fruit: [[0, 0, 0.36], 0.016, [0.32, 0.1, 0.66], [-0.3, 0.12, 0.62], [0.06, -0.34, 0.64], [-0.08, -0.2, 0.78]],
  willow: [[0, 0, 0.5], 0.008, [0.2, 0.05, 0.95], [-0.18, 0.1, 0.92], [0.05, -0.2, 0.9], [0, 0.02, 1]],
  poplar: [[0, 0, 0.3], 0.006, [0.07, 0.02, 0.75], [-0.06, 0.04, 0.8], [0.02, -0.06, 0.7]],
  bush: [[0, 0, 0.05], 0.012, [0.3, 0.1, 0.6], [-0.3, 0.1, 0.55], [0.05, -0.3, 0.5]],
};

// The vertex shader's part: where a corner is (q, in the tree's height),
// which way it faces (n), how light its spot of the crown is (tone), what
// colour it has (col) and where on its card (vLeaf: x, y, and 1 for a card,
// 0 for a lump, −1 for bark). grow: how far the leaves are out, 0..1.
export const TREE_IN = `
layout(location = 0) in vec4 aPos;  // the place, and what it is of
layout(location = 1) in vec4 aN;    // the way it faces, and its tone
layout(location = 2) in vec4 aAt;   // the tree: its foot and its height
layout(location = 3) in vec4 aLeaf; // the colour of its leaves, and its turn
layout(location = 4) in vec4 aCard; // how it goes as the leaves grow: a card's corner from its middle, a lump inward; which corner, −1: no card
`;
export const TREE_PART = `
  bool leaf = aPos.w < 0.5, card = aCard.w >= 0.0;
  float c = cos(aLeaf.w), s = sin(aLeaf.w);
  vec3 q = aPos.xyz + aCard.xyz * grow, n = aN.xyz;
  q = vec3(c * q.x - s * q.y, s * q.x + c * q.y, q.z);
  n = vec3(c * n.x - s * n.y, s * n.x + c * n.y, n.z);
  float tone = leaf && !card ? aN.w * mix(1.0, 0.72, grow) : aN.w;
  vec3 col = leaf ? aLeaf.rgb : aPos.w > 2.5 ? vec3(0.6, 0.38, 0.25) : aPos.w > 1.5 ? vec3(0.86, 0.85, 0.8) : vec3(0.36, 0.29, 0.23);
  float k = mod(aCard.w, 4.0), cell = floor(aCard.w / 4.0);
  vLeaf = card ? vec3((cell + (k == 1.0 || k == 2.0 ? 0.996 : 0.004)) / ${CELLS}.0, k > 1.5 ? 1.0 : 0.0, 1.0) : vec3(0.0, 0.0, leaf ? 0.0 : -1.0);
`;

// Pseudo-random, 0..1, the same each time.
const dice = seed => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const unit = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

// A tree 1 m tall: {core, cards}, CORNER numbers a corner of each triangle:
// its place and what it is of, the way it faces and its tone, and what a
// card has besides (TREE_IN). core: the trunk and the lumps of its crown, in
// full, or plain for far off; at low detail the plain cones of old. cards:
// its leaves near by. bare: in winter, its boughs to be seen through its
// twigs (world3d.js's TREE_FS), and twigs on its cards.
export function model(kind, far, detail = 1, bare = false) {
  const core = [], cards = [], rnd = dice(kind.length * 977 + kind.charCodeAt(0) * 31 + 7);
  const put = (p, w, n, tone) => core.push(...p, w, ...n, tone, ...(w === LEAF ? n.map((c, i) => (kind === 'fir' ? -0.6 * p[i] * (i < 2) : -0.045 * c)) : [0, 0, 0]), -1);
  // A flat face; n: the way it faces, for each corner its own or one for all.
  const face = (pts, w, n, tone = 1) => { for (let i = 1; i + 1 < pts.length; i++) for (const k of [0, i, i + 1]) put(pts[k], w, typeof n[0] === 'number' ? n : n[k], tone); };
  const jit = i => 0.9 + 0.2 * (((Math.sin(i * 12.9898 + kind.length * 78.233) * 43758.5453) % 1 + 1) % 1);
  // A cone from a ring of n at z to a point at tip.
  const cone = (z, r, tip, n, tone = 1, turn0 = 0) => {
    const hh = tip - z, at = a => [Math.cos(a) * r, Math.sin(a) * r, z], out = a => unit([Math.cos(a) * Math.abs(hh), Math.sin(a) * Math.abs(hh), Math.sign(hh) * r]);
    for (let i = 0; i < n; i++) {
      const a = ((i + turn0) / n) * Math.PI * 2, b = ((i + 1 + turn0) / n) * Math.PI * 2;
      face([at(a), at(b), [0, 0, tip]], LEAF, detail ? [out(a), out(b), out((a + b) / 2)] : out((a + b) / 2), tone * jit(i));
    }
  };
  // A trunk from z0 to z1.
  const trunk = (z0, z1, r0, r1, bark = BARK, n = 5) => {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + 0.4, b = ((i + 1) / n) * Math.PI * 2 + 0.4, way = w => [Math.cos(w), Math.sin(w), 0.1];
      face([[Math.cos(a) * r0, Math.sin(a) * r0, z0], [Math.cos(b) * r0, Math.sin(b) * r0, z0], [Math.cos(b) * r1, Math.sin(b) * r1, z1],
        [Math.cos(a) * r1, Math.sin(a) * r1, z1]], bark, [way(a), way(b), way(b), way(a)]);
    }
  };
  // A branch from a to b, square.
  const branch = (a, b, r, bark = BARK) => {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], u = unit([-d[1], d[0], 0]), v = unit(cross(d, u));
    const sq = [[1, 0], [0, 1], [-1, 0], [0, -1]].map(([s, t]) => u.map((c, i) => (c * s + v[i] * t) * r));
    const to = (p, o) => p.map((c, i) => c + o[i]);
    for (let i = 0; i < 4; i++) { const o = sq[i], o2 = sq[(i + 1) % 4]; face([to(a, o), to(a, o2), to(b, o2), to(b, o)], bark, unit(to(o, o2))); }
  };
  // A card of leaves: its middle, the way its spot of the crown faces (the
  // light on it), which way along it is up, half its width and height.
  const card = (at, out, flat, up, w, h, cell, tone) => {
    const v = unit(up.map((c, i) => c - flat[i] * (up[0] * flat[0] + up[1] * flat[1] + up[2] * flat[2]))), u = cross(v, flat);
    const corner = k => { const [s, t] = [[-1, -1], [1, -1], [1, 1], [-1, 1]][k], o = u.map((c, i) => c * s * w + v[i] * t * h);
      cards.push(...at, LEAF, ...unit(out.map((c, i) => c + (o[i] / Math.max(w, h)) * 0.45)), tone, ...o, k + 4 * cell); };
    for (const k of [0, 1, 2, 0, 2, 3]) corner(k);
  };
  // A lump of leaves: an icosahedron near (20 faces), an octahedron far off
  // (8), each corner pushed in or out a little so no two look alike; and n
  // cards all over it, `size` wide, but not deep in a lump there is already.
  const ICO = (() => {
    const t = (1 + Math.sqrt(5)) / 2;
    const v = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(unit);
    const f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4],
      [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
    return { v, f };
  })();
  const OCTA = { v: [[1, 0, 0], [0, 1, 0], [-1, 0, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]],
    f: [[0, 1, 4], [1, 2, 4], [2, 3, 4], [3, 0, 4], [1, 0, 5], [2, 1, 5], [3, 2, 5], [0, 3, 5]] };
  const lumps = [];
  const blob = (x, y, z, rx, ry, rz, n, size, tone = 1, seed = 0, cell = BROAD) => {
    const { v, f } = far ? OCTA : ICO, R = [rx, ry, rz], mid = [x, y, z];
    const push = i => 0.88 + 0.24 * (((Math.sin((i + 1) * 91.7 + seed * 13.3 + x * 57 + z * 23) * 43758.5453) % 1 + 1) % 1);
    const p = v.map((c, i) => { const k = push(i); return c.map((o, j) => mid[j] + o * R[j] * k); }), out = c => unit(c.map((o, j) => o / R[j]));
    f.forEach((t, i) => face(t.map(k => p[k]), LEAF, t.map(k => out(v[k])), tone * jit(i + seed * 7) * (bare ? 0.75 : 1)));
    if (!far && !detail) return;
    if (!far) for (let i = 0; i < n; i++) {
      const up = 1 - (2 * (i + 0.5)) / n, a = i * 2.39996 + seed, r = Math.sqrt(1 - up * up), o = [Math.cos(a) * r, Math.sin(a) * r, up], k = 0.86 + rnd() * 0.2;
      const at = o.map((c, j) => mid[j] + c * R[j] * k);
      if (lumps.some(l => Math.hypot(...at.map((c, j) => (c - l.mid[j]) / l.R[j])) < 0.75)) continue;
      const flat = unit(out(o).map(c => c + (rnd() - 0.5) * 1.7)), big = size * (0.8 + rnd() * 0.45);
      // Darker low down and in the folds between the lumps.
      card(at, out(o), flat, [rnd() - 0.5, rnd() - 0.5, 1], big, big, bare ? TWIG : cell, tone * (0.8 + 0.2 * Math.min(1, up + 0.9)) * (0.92 + rnd() * 0.16));
    }
    lumps.push({ mid, R });
  };
  const done = () => ({ core: new Float32Array(core), cards: new Float32Array(cards) });
  if (detail === 0) {
    // As of old: two cones, four sides far off and six near.
    const sides = far ? 4 : 6;
    const old = (z, r, tip, t0) => cone(z, r, tip, sides, 1, t0);
    if (kind === 'pine' || kind === 'fir') { if (far) old(0.05, 0.32, 1, 0); else { trunk(0, 0.25, 0.05, 0.05, BARK, 4); old(0.12, 0.34, 0.72, 0); old(0.45, 0.24, 1, 0.5); } }
    else if (kind === 'poplar') { if (!far) trunk(0, 0.2, 0.04, 0.04, BARK, 4); old(0.45, 0.16, 1, 0); old(0.45, 0.16, 0.1, 0); }
    else if (kind === 'bush') { old(0.5, 0.5, 1, 0); old(0.5, 0.5, 0, 0); }
    else { if (!far) trunk(0, 0.4, 0.06, 0.06, kind === 'birch' ? BIRCH : BARK, 4); old(0.6, 0.42, 1, 0); old(0.6, 0.42, far ? 0.15 : 0.3, 0); }
    return done();
  }
  switch (kind) {
    case 'broad': // oak, beech, lime: a round crown of lumps on a short trunk
      if (!far) { trunk(0, 0.5, 0.034, 0.022, BARK, 7); branch([0, 0, 0.36], [0.15, 0.05, 0.58], 0.014); branch([0, 0, 0.4], [-0.1, -0.12, 0.6], 0.012); }
      else trunk(0, 0.42, 0.035, 0.03, BARK, 3);
      blob(0, 0, 0.66, 0.34, 0.34, 0.3, 70, 0.105);
      if (!far) { blob(0.2, 0.08, 0.6, 0.21, 0.21, 0.19, 34, 0.095, 1.04, 1); blob(-0.16, -0.12, 0.62, 0.2, 0.2, 0.18, 34, 0.095, 0.97, 2); }
      break;
    case 'pine': // Scots pine: a tall bare trunk, a flat crown at the top
      trunk(0, 0.84, 0.026, 0.014, PINE, far ? 3 : 7);
      blob(0.02, 0, 0.84, 0.24, 0.22, 0.11, 44, 0.085, 0.95, 0, TUFT);
      if (far) break;
      blob(0.15, 0.06, 0.75, 0.14, 0.13, 0.07, 22, 0.07, 0.9, 1, TUFT);
      blob(-0.12, -0.08, 0.93, 0.13, 0.12, 0.07, 20, 0.07, 1, 2, TUFT);
      branch([0, 0, 0.62], [0.14, 0.05, 0.74], 0.01, PINE);
      break;
    case 'fir': { // spruce and fir: dark tiers to a point
      if (far) { cone(0.05, 0.3, 1, 5, 0.95); break; }
      trunk(0, 0.12, 0.03, 0.026);
      for (let i = 0; i < 5; i++) cone(0.08 + i * 0.17, 0.33 * (1 - i * 0.18), 0.08 + i * 0.17 + 0.34, 7, 0.95, i * 0.5);
      // Its boughs: out from the trunk and drooping, in more rows than the cones.
      for (let z = 0.07, row = 0; z < 0.93; z += 0.075 - z * 0.025, row++) {
        const r = 0.36 * (1 - z) ** 0.85 + 0.015, n = Math.max(5, Math.round(r * 42));
        for (let i = 0; i < n; i++) {
          const a = ((i + row * 0.5 + rnd() * 0.4) / n) * Math.PI * 2, l = r * (0.85 + rnd() * 0.3), o = [Math.cos(a), Math.sin(a), 0];
          const along = unit([o[0], o[1], -0.42 + rnd() * 0.2]);
          const side = [-o[1], o[0], 0], flat = unit(cross(side, along).map((c, j) => c + side[j] * (rnd() - 0.5) * 1.3));
          card([o[0] * l * 0.56, o[1] * l * 0.56, z + l * 0.24], unit([o[0], o[1], 0.45]), flat, along, Math.max(0.04, l * 0.42), l * 0.5, BOUGH, 0.95 + rnd() * 0.25);
        }
      }
      break;
    }
    case 'poplar': // a Lombardy poplar: a tall narrow column
      trunk(0, 0.2, 0.024, 0.02, BARK, far ? 3 : 6);
      blob(0, 0, 0.56, 0.13, 0.13, 0.45, 80, 0.06);
      if (!far) blob(0.03, 0.02, 0.84, 0.08, 0.08, 0.15, 16, 0.05, 1.05, 1);
      break;
    case 'birch': // a slender white trunk, a light thin crown
      trunk(0, 0.8, 0.018, 0.008, BIRCH, far ? 3 : 6);
      blob(0.04, 0, 0.7, 0.19, 0.19, 0.22, 48, 0.075, 1.03);
      if (!far) { blob(-0.08, 0.06, 0.87, 0.13, 0.13, 0.12, 22, 0.065, 1.06, 1); blob(0.02, -0.1, 0.55, 0.13, 0.13, 0.11, 22, 0.065, 1, 2); }
      break;
    case 'willow': // a pollard willow: a thick stump, a mop of thin twigs
      trunk(0, 0.5, 0.09, 0.08, BARK, far ? 4 : 7);
      blob(0, 0, 0.74, 0.42, 0.42, 0.3, 80, 0.13, 1.05);
      break;
    case 'fruit': // an apple or pear: a short trunk, a wide low crown
      trunk(0, 0.38, 0.04, 0.032, BARK, far ? 3 : 6);
      blob(0, 0, 0.64, 0.47, 0.47, 0.3, 84, 0.14);
      break;
    case 'bush':
      blob(0, 0, 0.42, 0.58, 0.52, 0.45, 56, 0.2);
      break;
  }
  // Bare: its boughs, out into the crown of twigs; further off fewer.
  if (bare && BOUGHS[kind]) {
    const [from, r, ...ends] = BOUGHS[kind];
    if (kind === 'poplar') trunk(0.16, 0.95, 0.025, 0.006, BARK, far ? 3 : 5);
    for (const e of far ? ends.slice(0, 3) : ends) branch(from, e, far ? r * 1.4 : r);
  }
  return done();
}

// The pictures on the cards, on a canvas: each leaf a grey (its tone) on
// nothing.
export function leaves() {
  const c = document.createElement('canvas'), ctx = c.getContext('2d'), rnd = dice(4711), P = PIXELS;
  c.width = P * CELLS;
  c.height = P;
  const grey = () => { const v = Math.round(255 * (0.72 + rnd() * 0.28)); return `rgb(${v},${v},${v})`; };
  // Each in its own square, round its middle.
  const cell = (k, draw) => { ctx.save(); ctx.beginPath(); ctx.rect(k * P, 0, P, P); ctx.clip(); ctx.translate((k + 0.5) * P, P / 2); draw(); ctx.restore(); };
  const line = (x0, y0, x1, y1, w, colour) => { ctx.strokeStyle = colour; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); };
  ctx.lineCap = 'round';
  cell(BROAD, () => {
    for (let i = 0; i < 190; i++) {
      const a = i * 2.39996 + rnd(), r = Math.sqrt((i + 0.5) / 190) * P * 0.45, s = P * (0.034 + rnd() * 0.02);
      ctx.save();
      ctx.translate(Math.cos(a) * r, Math.sin(a) * r);
      ctx.rotate(a + (rnd() - 0.5) * 2.4);
      ctx.fillStyle = grey();
      ctx.beginPath();
      ctx.moveTo(-s, 0);
      ctx.quadraticCurveTo(0, -s * 0.95, s * 1.15, 0);
      ctx.quadraticCurveTo(0, s * 0.95, -s, 0);
      ctx.fill();
      ctx.restore();
    }
  });
  // A bough of needles, from its foot (below) up and out.
  cell(BOUGH, () => {
    const spray = (x, y, a, l, depth) => {
      const X = x + Math.sin(a) * l, Y = y - Math.cos(a) * l;
      for (let t = 0; t <= 1; t += 0.035) for (const s of [-1, 1]) {
        const px = x + (X - x) * t, py = y + (Y - y) * t, b = a + s * (0.75 + rnd() * 0.35), n = P * (0.045 + rnd() * 0.02) * (1.1 - t * 0.4);
        line(px, py, px + Math.sin(b) * n, py - Math.cos(b) * n, P * 0.011, grey());
      }
      if (depth) for (let t = 0.12; t < 0.95; t += 0.13) for (const s of [-1, 1]) {
        spray(x + (X - x) * t, y + (Y - y) * t, a + s * (0.75 + rnd() * 0.2), l * 0.44 * (1.15 - t * 0.75), depth - 1);
      }
    };
    spray(0, P * 0.46, 0, P * 0.86, 1);
  });
  // Bunches of needles, each a star.
  cell(TUFT, () => {
    for (let i = 0; i < 34; i++) {
      const a = i * 2.39996 + rnd(), r = Math.sqrt((i + 0.5) / 34) * P * 0.4, x = Math.cos(a) * r, y = Math.sin(a) * r;
      for (let k = 0; k < 26; k++) { const b = rnd() * Math.PI * 2, n = P * (0.05 + rnd() * 0.045); line(x, y, x + Math.cos(b) * n, y + Math.sin(b) * n, P * 0.011, grey()); }
    }
  });
  cell(TWIG, () => {
    const twig = (x, y, a, l, w) => {
      const X = x + Math.sin(a) * l, Y = y - Math.cos(a) * l;
      line(x, y, X, Y, w, grey());
      if (w > 1.3) for (let k = 0; k < 3; k++) {
        const t = 0.35 + 0.3 * k;
        twig(x + (X - x) * t, y + (Y - y) * t, a + (k % 2 ? 1 : -1) * (0.45 + rnd() * 0.5), l * (0.72 - k * 0.1), w * 0.72);
      }
    };
    for (const a of [-0.5, 0.1, 0.6]) twig(a * 12, P * 0.47, a, P * 0.5, 4);
  });
  return c;
}
