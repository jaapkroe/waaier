// The sprays of leaves and needles and the plants of the 3D world, drawn on a
// canvas (paint.js takes them for its layers; docs/world3d.md, "Pictures"):
// one for each of SHEETS (engine/scenery.js) but the barks, by name, each the same
// every time. A tree's fills its card unevenly, with gaps, for many cards lie
// over each other; a plant stands on the lower edge. Drawn round their plain
// colour, `c` below; what lies deeper is darker.

// Pseudo-random, 0..1, the same each time.
const dice = seed => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const css = c => `rgb(${c.map(v => Math.max(0, Math.min(255, Math.round(v)))).join()})`;
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const WOOD = [92, 72, 54], HAY = [196, 176, 112];
// The colour in more or less light: lit it turns to yellow, in the shade to blue.
const lit = (c, k) => [c[0] * k * (k > 1 ? 1.05 : 0.97), c[1] * k, c[2] * k * (k > 1 ? 0.86 : 1.06)];

// The outlines of a leaf 1 long from (0, 0) to (1, 0), one side of it, y 0..1 of its half width.
const SHAPES = {
  oval: [[0.12, 0.75, 0.36, 1.15, 0.58, 0.98], [0.8, 0.8, 0.92, 0.32, 1, 0]],      // beech, apple
  heart: [[0.02, 1.0, 0.22, 1.25, 0.42, 1.0], [0.66, 0.7, 0.84, 0.18, 1, 0]],       // poplar, lime
  drop: [[0.06, 0.9, 0.3, 1.2, 0.48, 1.0], [0.72, 0.72, 0.86, 0.2, 1, 0]],          // birch, hawthorn
  lance: [[0.2, 0.8, 0.4, 1.05, 0.56, 0.95], [0.75, 0.8, 0.9, 0.35, 1, 0]],         // willow, olive
  lobed: [[0.04, 0.12, 0.12, 0.62, 0.22, 0.5], [0.28, 0.44, 0.24, 0.24, 0.32, 0.26], [0.34, 0.75, 0.47, 1.05, 0.54, 0.78], [0.58, 0.62, 0.52, 0.36, 0.6, 0.36],
    [0.62, 0.8, 0.75, 0.98, 0.81, 0.62], [0.84, 0.42, 0.8, 0.3, 0.85, 0.28], [0.9, 0.42, 1, 0.3, 1, 0]],                                                  // oak
  hand: [[0.02, 0.2, -0.04, 0.5, -0.06, 0.72], [0.06, 0.62, 0.18, 0.5, 0.24, 0.42], [0.32, 0.6, 0.48, 0.92, 0.62, 1.05], [0.62, 0.8, 0.54, 0.5, 0.56, 0.36],
    [0.68, 0.4, 0.76, 0.34, 0.8, 0.3], [0.86, 0.18, 0.94, 0.06, 1, 0]],                                                                                  // maple, vine
};

class Sheet {
  constructor(n, c, seed) {
    this.canvas = new OffscreenCanvas(n, n);
    this.n = n;
    this.c = c;
    this.g = this.canvas.getContext('2d');
    this.g.scale(n, n);
    this.g.lineCap = this.g.lineJoin = 'round';
    this.rnd = dice(seed);
  }
  span(a, b) { return a + (b - a) * this.rnd(); }

  // A line through points, w wide (a part of the sheet).
  line(pts, w, colour) {
    const { g } = this;
    g.strokeStyle = css(colour);
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(...pts[0]);
    if (pts.length === 3) g.quadraticCurveTo(...pts[1], ...pts[2]); else for (const p of pts.slice(1)) g.lineTo(...p);
    g.stroke();
  }

  // A leaf at (x, y) along `way` (rad), long and wide; k: how light.
  leaf(x, y, way, long, wide, shape, k, c = this.c) {
    const { g } = this, side = s => {
      g.beginPath();
      g.moveTo(0, 0);
      for (const [a, b, d, e, p, q] of SHAPES[shape]) g.bezierCurveTo(a, b * s, d, e * s, p, q * s);
      g.closePath();
    };
    g.save();
    g.translate(x, y);
    g.rotate(way);
    g.scale(long, wide / 2);
    // The half towards the light (from above, in the picture) lighter than the other.
    const up = Math.cos(way) > 0 ? -1 : 1;
    for (const s of [1, -1]) { side(s); g.fillStyle = css(lit(c, k * (s === up ? 1.1 : 0.88))); g.fill(); }
    if (long * this.n > 16) {
      g.strokeStyle = css(mix(lit(c, k * 1.3), HAY, 0.25));
      g.lineWidth = 0.09;
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(0.9, 0);
      g.stroke();
    }
    g.restore();
  }

  // A leaf of what is kept, on its place by its depth z (0 behind, 1 in front), darker the deeper.
  dress(all) {
    all.sort((a, b) => a.z - b.z);
    for (const { x, y, way, long, wide, shape, z } of all) {
      this.leaf(x, y, way, long, long * wide * this.span(0.8, 1.1), shape, (0.5 + 0.6 * z) * this.span(0.9, 1.1), this.rnd() > 0.94 ? mix(this.c, HAY, 0.35) : this.c);
    }
    return this.canvas;
  }
}

// A tree's spray: `tips` twigs from the foot, spread evenly over a rounded card, each ending in a
// tuft of `many` leaves, long and wide.
const spray = (seed, { tips, many, long, wide, shape }) => (n, c) => {
  const s = new Sheet(n, c, seed), all = [], twig = mix(WOOD, c, 0.25);
  for (let i = 0; i < tips; i++) {
    const a = i * 2.39996 + seed, r = (0.5 - long * 0.95) * Math.sqrt((i + 0.5) / tips) * s.span(0.85, 1.12), x = 0.5 + Math.cos(a) * r, y = 0.5 + Math.sin(a) * r;
    const way = Math.atan2(y - 0.95, x - 0.5) + s.span(-0.5, 0.5), z = s.rnd();
    if (i % 3 === 0) s.line([[0.5, 0.97], [0.5 + (x - 0.5) * 0.35, 0.72], [x, y]], 0.0065, twig);
    for (let k = 0; k < many; k++) {
      const off = ((k + 0.5) / many - 0.5) * 3.6 + s.span(-0.3, 0.3), back = long * 0.55 * Math.abs(off) * s.span(0.3, 0.7);
      const at = [x - Math.cos(way) * back, y - Math.sin(way) * back];
      all.push({ x: at[0], y: at[1], way: way + off, long: long * s.span(0.72, 1.12), wide, shape, z: Math.min(1, Math.max(0, z * 0.7 + 0.3 * s.rnd())) });
    }
  }
  return s.dress(all);
};
// One of leaves that are feathers: leaflets in pairs along a stalk, one at its end, as an ash's.
const feathers = (seed, { many, pairs, reach, long, wide }) => (n, c) => {
  const s = new Sheet(n, c, seed), all = [], twig = mix(WOOD, c, 0.45);
  for (let i = 0; i < many; i++) {
    const a = i * 2.39996 + seed, r = 0.3 * Math.sqrt((i + 0.5) / many), way = a + s.span(-0.5, 0.5), z = s.rnd();
    const x = 0.5 + Math.cos(a) * r, y = 0.5 + Math.sin(a) * r, bend = s.span(-0.35, 0.35), l = reach * s.span(0.8, 1.1);
    const at = t => [x + Math.cos(way + bend * t) * l * (t - 0.4), y + Math.sin(way + bend * t) * l * (t - 0.4)];
    if (i % 3 === 0) s.line([[0.5, 0.95], [0.5 + (x - 0.5) * 0.35, 0.72], at(0)], 0.0065, twig);
    s.line([at(0), at(0.5), at(1)], 0.004, twig);
    for (let k = 0; k <= pairs * 2; k++) {
      const end = k === pairs * 2, t = end ? 1 : 0.2 + (0.75 * Math.floor(k / 2)) / (pairs - 1), [px, py] = at(t);
      all.push({ x: px, y: py, way: way + bend * t + (end ? 0 : (k % 2 ? 1 : -1) * s.span(0.75, 1.05)), long: long * s.span(0.82, 1.1), wide, shape: 'oval',
        z: Math.min(1, z * 0.75 + 0.25 * s.rnd()) });
    }
  }
  return s.dress(all);
};
// One that hangs: `many` strands from above, leaves on both sides.
const strands = (seed, { many, step, long, wide, shape, out }) => (n, c) => {
  const s = new Sheet(n, c, seed), all = [], twig = mix(WOOD, c, 0.35);
  for (let i = 0; i < many; i++) {
    let x = 0.09 + (0.82 * (i + s.span(0.2, 0.8))) / many, way = Math.PI / 2 + s.span(-0.12, 0.12);
    const reach = Math.sqrt(Math.max(0.02, 0.235 - (x - 0.5) ** 2)), z = s.rnd(), pts = [];
    for (let y = 0.5 - reach * s.span(0.8, 1), k = 0; y < 0.5 + reach * s.span(0.55, 1) - long * 0.7; y += step, k++) {
      way += s.span(-0.07, 0.07);
      x += Math.cos(way) * step;
      pts.push([x, y]);
      all.push({ x, y, way: way + (k % 2 ? 1 : -1) * out * s.span(0.6, 1.3), long: long * s.span(0.75, 1.12), wide, shape, z: z * 0.6 + s.rnd() * 0.4 });
    }
    if (pts.length > 3) s.line(pts, 0.005, twig);
  }
  return s.dress(all);
};
const UP = -Math.PI / 2;

// A blade of grass or reed from (x, y): how far its tip leans, how tall, how wide; k: how light at its tip.
function blade(s, x, y, lean, tall, w, k, c) {
  const { g } = s, tip = [x + lean, y - tall], mid = [x + lean * 0.22, y - tall * 0.62], f = g.createLinearGradient(0, y, 0, y - tall);
  f.addColorStop(0, css(lit(c, k * 0.5)));
  f.addColorStop(0.6, css(lit(c, k * 0.95)));
  f.addColorStop(1, css(mix(lit(c, k * 1.12), HAY, 0.15)));
  g.fillStyle = f;
  g.beginPath();
  g.moveTo(x - w / 2, y);
  g.quadraticCurveTo(mid[0] - w * 0.5, mid[1], ...tip);
  g.quadraticCurveTo(mid[0] + w * 0.5, mid[1], x + w / 2, y);
  g.fill();
}
const clump = (s, n, c = s.c, [low, high] = [0.45, 0.98], wide = [0.011, 0.02], over = 0.3) => {
  for (let i = 0; i < n; i++) {
    const at = s.span(-1, 1), x = 0.5 + at * 0.3, out = s.rnd() < 0.2 ? 1.6 : 1;
    blade(s, x, 1.01, (at * 0.55 + s.span(-0.35, 0.35)) * over * out, s.span(low, high) * (1 - 0.3 * at * at) / (out > 1 ? 1.3 : 1), s.span(...wide),
      0.6 + (0.55 * i) / n, s.rnd() < 0.14 ? mix(c, HAY, 0.65) : c);
  }
};

export const LEAVES = {
  broad: { draw: spray(11, { tips: 48, many: 7, long: 0.08, wide: 0.58, shape: 'oval' }) },
  oak: { draw: spray(13, { tips: 44, many: 6, long: 0.098, wide: 0.62, shape: 'lobed' }) },
  maple: { draw: spray(17, { tips: 40, many: 4, long: 0.112, wide: 1.15, shape: 'hand' }) },
  ash: { draw: feathers(19, { many: 34, pairs: 5, reach: 0.27, long: 0.088, wide: 0.36 }) },
  poplar: { draw: spray(23, { tips: 62, many: 6, long: 0.066, wide: 0.92, shape: 'heart' }) },
  birch: { draw: strands(37, { many: 17, step: 0.027, long: 0.056, wide: 0.7, shape: 'drop', out: 0.75 }) },
  willow: { draw: strands(41, { many: 20, step: 0.028, long: 0.115, wide: 0.16, shape: 'lance', out: 0.42 }) },
  fruit: { draw: spray(53, { tips: 46, many: 6, long: 0.082, wide: 0.52, shape: 'oval' }) },
  bush: { draw: spray(67, { tips: 66, many: 7, long: 0.056, wide: 0.66, shape: 'drop' }) },
  // Scots pine: twigs that end in tufts of long needles.
  pine: { draw: (n, c) => {
    const s = new Sheet(n, c, 71), tufts = [];
    for (let i = 0; i < 26; i++) {
      const a = i * 2.39996, r = 0.36 * Math.sqrt((i + 0.5) / 26), x = 0.5 + Math.cos(a) * r, y = 0.5 + Math.sin(a) * r;
      s.line([[0.5, 0.98], [0.5 + (x - 0.5) * 0.4, 0.75], [x, y]], 0.008, WOOD);
      tufts.push([x, y, Math.atan2(y - 0.85, x - 0.5) + s.span(-0.4, 0.4)]);
    }
    tufts.forEach(([x, y, way], t) => {
      for (let i = 0; i < 46; i++) {
        const back = s.rnd() * 0.07, a = way + s.span(-1.25, 1.25), l = s.span(0.075, 0.125), x0 = x - Math.cos(way) * back, y0 = y - Math.sin(way) * back;
        s.line([[x0, y0], [x0 + Math.cos(a) * l * 0.6, y0 + Math.sin(a) * l * 0.6 - 0.004], [x0 + Math.cos(a) * l, y0 + Math.sin(a) * l]], 0.0052,
          lit(c, (0.5 + 0.55 * (t / 26)) * (0.75 + (0.5 * i) / 46) * s.span(0.85, 1.2)));
      }
    });
    return s.canvas;
  } },
  // Spruce and fir: one flat bough up from the foot, side twigs full of short needles, no two as long, one sees through between their ends.
  fir: { draw: (n, c) => {
    const s = new Sheet(n, c, 83);
    const needles = (x, y, way, length, k) => {
      const m = Math.round(length / 0.0085);
      for (let i = 0; i <= m; i++) {
        const t = i / m, px = x + Math.cos(way) * length * t, py = y + Math.sin(way) * length * t, l = 0.036 * (1 - 0.55 * t * t) * s.span(0.8, 1.15);
        for (const e of [-1, 1]) {
          const a = way + e * s.span(0.6, 1.0);
          const light = k * (e * Math.cos(way) > 0 ? 0.85 : 1.15) * s.span(0.8, 1.2);
          s.line([[px, py], [px + Math.cos(a) * l, py + Math.sin(a) * l]], 0.0062, lit(mix(c, [150, 190, 110], 0.18 * t), light));
        }
      }
      s.line([[x, y], [x + Math.cos(way) * length, y + Math.sin(way) * length]], 0.004, mix(WOOD, c, 0.4));
    };
    // The twigs behind first, then the bough and those over it.
    for (const over of [0, 1]) {
      for (let i = 0; i < 10; i++) for (const e of [-1, 1]) {
        const t = (i + (e > 0 ? 0.5 : 0)) / 10, l = 0.46 * (1 - t) ** 0.75 * s.span(0.62, 1.06) + 0.03, way = UP + e * (0.92 - 0.35 * t) + s.span(-0.12, 0.12);
        const x = 0.5, y = 0.97 - 0.9 * t;
        if ((i + (e > 0 ? 1 : 0)) % 2 !== over) continue;
        for (const [f, b] of [[0.45, 0.5], [0.62, -0.5]]) if (l > 0.14) needles(x + Math.cos(way) * l * f, y + Math.sin(way) * l * f, way + b, l * 0.36, 0.72 + 0.25 * over);
        needles(x, y, way, l, 0.75 + 0.3 * over);
      }
      if (!over) needles(0.5, 0.98, UP, 0.95, 0.9);
    }
    return s.canvas;
  } },
  // What a tree is in winter: twigs that fork, ever thinner.
  twigs: { draw: (n, c) => {
    const s = new Sheet(n, c, 139);
    const grow = (x, y, way, long, w, depth) => {
      const bend = s.span(-0.25, 0.25), x1 = x + Math.cos(way) * long * 0.5, y1 = y + Math.sin(way) * long * 0.5, x2 = x1 + Math.cos(way + bend) * long * 0.5,
        y2 = y1 + Math.sin(way + bend) * long * 0.5;
      s.line([[x, y], [x1, y1], [x2, y2]], w, lit(c, s.span(0.75, 1.2)));
      if (depth) for (const e of [-1, 1, s.span(-0.4, 0.4)]) grow(x2, y2, way + bend + e * s.span(0.35, 0.75), long * s.span(0.6, 0.85), w * 0.68, depth - 1);
      if (depth) for (const t of [0.35, 0.7]) grow(x + (x2 - x) * t, y + (y2 - y) * t, way + (s.rnd() < 0.5 ? -1 : 1) * s.span(0.5, 1), long * 0.5, w * 0.6, depth - 1);
    };
    for (const [x, way] of [[0.5, UP], [0.42, UP - 0.6], [0.58, UP + 0.6]]) grow(x, 0.98, way, 0.3, 0.012, 3);
    return s.canvas;
  } },
  // A palm's frond, up from the foot.
  frond: { draw: (n, c) => {
    const s = new Sheet(n, c, 149);
    for (let i = 0; i < 46; i++) for (const e of [-1, 1]) {
      const t = (i + (e > 0 ? 0.5 : 0)) / 46, l = 0.46 * Math.sin(Math.PI * (0.12 + 0.86 * t)) ** 0.6 * s.span(0.85, 1.05);
      s.leaf(0.5, 0.94 - 0.86 * t, UP + e * (1.25 - 0.75 * t) + s.span(-0.07, 0.07), l, 0.034, 'lance', s.span(0.75, 1.15) * (e > 0 ? 1.06 : 0.9));
    }
    s.line([[0.5, 0.99], [0.5, 0.05]], 0.011, mix(c, HAY, 0.55));
    return s.canvas;
  } },
  // Wild grass, some of it dry, a few stalks in seed.
  grass: { draw: (n, c) => {
    const s = new Sheet(n, c, 97);
    clump(s, 115);
    for (let i = 0; i < 7; i++) {
      const x = s.span(0.3, 0.7), lean = s.span(-0.16, 0.16), tall = s.span(0.78, 0.96);
      s.line([[x, 1], [x + lean * 0.3, 1 - tall * 0.6], [x + lean, 1 - tall]], 0.0055, mix(c, HAY, 0.6));
      for (let k = 0; k < 16; k++) { const t = 1 - k * 0.012; s.leaf(x + lean * t, 1 - tall * t, UP + (k % 2 ? 0.5 : -0.5) + lean, 0.03, 0.009, 'lance', s.span(0.85, 1.15), HAY); }
    }
    return s.canvas;
  } },
  // Fine grass in a tussock, that hangs over all round, straw at its tips.
  tussock: { draw: (n, c) => {
    const s = new Sheet(n, c, 199);
    for (let i = 0; i < 230; i++) {
      const at = s.span(-1, 1), k = i / 230, dry = s.rnd();
      blade(s, 0.5 + at * 0.17, 1.01, (at * 0.75 + s.span(-0.3, 0.3)) * 0.42, s.span(0.4, 0.9) * (1 - 0.35 * at * at) * (1 - 0.3 * k), s.span(0.006, 0.011), 0.62 + 0.55 * k,
        dry < 0.45 ? mix(c, HAY, 0.6) : dry > 0.8 ? mix(c, [96, 118, 58], 0.6) : c);
    }
    for (let i = 0; i < 16; i++) {
      const lean = s.span(-0.3, 0.3), tall = s.span(0.75, 0.97) - 0.5 * Math.abs(lean), x = 0.5 + lean * 0.3;
      s.line([[x, 1], [x + lean * 0.25, 1 - tall * 0.7], [x + lean, 1 - tall]], 0.004, mix(c, HAY, 0.7));
      for (let k = 0; k < 14; k++) {
        const t = 1 - k * 0.012;
        s.leaf(x + lean * t, 1 - tall * t, UP + (k % 2 ? 0.4 : -0.4) + lean * 1.5, 0.028, 0.007, 'lance', s.span(0.85, 1.15), HAY);
      }
    }
    return s.canvas;
  } },
  // Oxeye daisies, on thin stalks over low leaves.
  daisies: { draw: (n, c) => {
    const s = new Sheet(n, c, 211), { g } = s;
    clump(s, 80, [104, 124, 66], [0.25, 0.62]);
    for (let i = 0; i < 24; i++) {
      const x = 0.5 + s.span(-0.26, 0.26), hx = 0.5 + ((i * 0.618) % 1 - 0.5) * 0.84, tall = s.span(0.5, 0.92) * (1 - 0.5 * (hx - 0.5) ** 2), hy = 1 - tall;
      const r = s.span(0.036, 0.048);
      const flat = s.span(0.45, 1), tilt = s.span(-0.4, 0.4); // each turned another way, so that some show as ovals
      s.line([[x, 1], [x + (hx - x) * 0.3, 1 - tall * 0.6], [hx, hy]], 0.0048, lit([104, 124, 66], 0.95));
      g.save(); g.translate(hx, hy); g.rotate(tilt); g.scale(1, flat);
      for (let k = 0; k < 15; k++) s.leaf(0, 0, (k / 15) * Math.PI * 2 + i, r, r * 0.4, 'oval', s.span(0.88, 1.04), [248, 247, 240]);
      g.fillStyle = css([234, 184, 44]); g.beginPath(); g.arc(0, 0, r * 0.36, 0, 7); g.fill();
      g.restore();
    }
    return s.canvas;
  } },
  // Willowherb and foxglove: leafy stems that end in a spire of purple bloom.
  spires: { draw: (n, c) => {
    const s = new Sheet(n, c, 223), GREEN = [94, 118, 66], blooms = [[176, 88, 144], [158, 82, 146], [186, 110, 152]];
    clump(s, 34, GREEN, [0.2, 0.42]);
    for (let i = 0; i < 12; i++) {
      const x = 0.5 + s.span(-0.24, 0.24), lean = (x - 0.5) * s.span(0.2, 0.7), tall = s.span(0.62, 0.98) * (1 - 1.2 * (x - 0.5) ** 2), k = 0.68 + (0.4 * i) / 12;
      const at = t => [x + lean * t * t, 1 - tall * t], from = s.span(0.56, 0.68), bloom = blooms[i % 3];
      s.line([at(0), at(0.5), at(1)], 0.0075, mix(lit(GREEN, k), [130, 70, 70], 0.3));
      for (let j = 0; j < 26; j++) {
        const t = j / 26;
        s.leaf(...at(0.1 + (from - 0.1) * t), UP + (j % 2 ? 1 : -1) * s.span(0.7, 1.35), 0.105 * (1.1 - 0.6 * t), 0.021, 'lance', k * s.span(0.8, 1.2), GREEN);
      }
      for (let j = 0; j < 48; j++) {
        const t = j / 48, [px, py] = at(from + (1 - from) * t), w = 0.036 * (1 - 0.8 * t);
        s.leaf(px, py, UP + (j % 2 ? 1 : -1) * s.span(0.35, 1.7), w, w * 0.75, 'drop', k * s.span(0.85, 1.25), t > 0.85 ? mix(bloom, GREEN, 0.5) : bloom);
      }
    }
    return s.canvas;
  } },
  // Thistles: stiff stems that part, grey spiny leaves, a purple brush on each head.
  thistle: { draw: (n, c) => {
    const s = new Sheet(n, c, 227), GREEN = [106, 122, 88];
    clump(s, 30, GREEN, [0.15, 0.4]);
    for (let i = 0; i < 6; i++) {
      const x = 0.5 + ((i * 0.618) % 1 - 0.5) * 0.4, lean = (x - 0.5) * s.span(0.2, 0.8), tall = s.span(0.62, 0.92), k = 0.72 + (0.35 * i) / 6;
      const at = t => [x + lean * t * t, 1 - tall * t];
      s.line([at(0), at(0.5), at(1)], 0.0105, lit(GREEN, k * 0.9));
      const heads = [[...at(1), 1]];
      for (let j = 0; j < 4; j++) {
        const p = at(0.52 + 0.11 * j), a = UP + (j % 2 ? 1 : -1) * s.span(0.45, 0.75), l = s.span(0.12, 0.2), q = [p[0] + Math.cos(a) * l, p[1] + Math.sin(a) * l];
        s.line([p, q], 0.007, lit(GREEN, k * 0.9));
        heads.push([...q, s.span(0.7, 0.95)]);
      }
      for (let j = 0; j < 12; j++) {
        const [px, py] = at(0.04 + 0.07 * j), way = UP + (j % 2 ? 1 : -1) * s.span(0.7, 1.25), l = 0.2 * (1.05 - 0.06 * j), light = k * s.span(0.85, 1.15);
        // A leaf of spines: lobes that point out along its rib.
        for (let q = 0; q < 6; q++) for (const e of [-1, 1]) {
          const u = 0.12 + q * 0.15;
          s.leaf(px + Math.cos(way) * l * u, py + Math.sin(way) * l * u, way + e * 0.75, l * 0.34 * (1.1 - u), l * 0.1, 'lance', light * (e > 0 ? 1.08 : 0.9), GREEN);
        }
        s.line([[px, py], [px + Math.cos(way) * l, py + Math.sin(way) * l]], 0.004, lit(GREEN, light * 1.2));
      }
      for (const [hx, hy, big] of heads) {
        const r = 0.03 * big;
        for (let j = 0; j < 26; j++) {
          const a = UP + (j - 12.5) * 0.075;
          s.line([[hx, hy], [hx + Math.cos(a) * r * 2.1, hy + Math.sin(a) * r * 2.1]], 0.004, lit([176, 84, 168], s.span(0.8, 1.2)));
        }
        for (let j = 0; j < 22; j++) s.leaf(hx, hy + r * 0.3, s.span(-3.1, 3.1), r * 0.9, r * 0.35, 'lance', s.span(0.75, 1.1) * k, GREEN);
      }
    }
    return s.canvas;
  } },
  // The long grass along a road, thick but for the ends of its card, where the next one goes on.
  sward: { draw: (n, c) => {
    const s = new Sheet(n, c, 151);
    for (let i = 0; i < 190; i++) {
      // Nothing of it at its ends, and its foot uneven: it stands before the edge of a road, that would show where it is cut off.
      const x = (i * 0.618) % 1, k = i / 190, end = 1 - Math.abs(2 * x - 1) ** 2.4, tall = s.span(0.35, 0.9) * (1 - 0.25 * k) * end;
      const foot = 1.01 - s.span(0, 0.13) * (1 - 0.5 * end) - 0.1 * (1 - end);
      if (tall > 0.05) blade(s, x, foot, s.span(-0.2, 0.2), tall, s.span(0.01, 0.019), 0.64 + 0.7 * k, s.rnd() < 0.2 ? mix(c, HAY, 0.6) : c);
    }
    for (let i = 0; i < 11; i++) {
      const x = 0.12 + (0.76 * (i + s.rnd())) / 11, lean = s.span(-0.1, 0.1), tall = s.span(0.72, 0.97) * (1 - 0.5 * Math.abs(2 * x - 1) ** 3);
      s.line([[x, 1], [x + lean * 0.3, 1 - tall * 0.6], [x + lean, 1 - tall]], 0.005, mix(c, HAY, 0.65));
      for (let k = 0; k < 14; k++) { const t = 1 - k * 0.013; s.leaf(x + lean * t, 1 - tall * t, UP + (k % 2 ? 0.5 : -0.5) + lean, 0.03, 0.009, 'lance', s.span(0.85, 1.15), HAY); }
    }
    return s.canvas;
  } },
  // Heather: woody stems full of small bells, brown between them.
  heather: { draw: (n, c) => {
    const s = new Sheet(n, c, 157), stem = [104, 84, 62], many = 150;
    for (let i = 0; i < many; i++) {
      // The ones behind stand high in the middle, those in front lower and further out: a cushion, not a sheaf.
      const front = i / many, x = 0.5 + s.span(-0.44, 0.44), lean = (x - 0.5) * s.span(0.05, 0.4) + s.span(-0.05, 0.05), k = 0.62 + 0.5 * front;
      const tall = s.span(0.72, 1) * (0.95 - 0.5 * front) * (1 - 2.6 * (x - 0.5) ** 2), at = t => [x + lean * t * t, 1 - tall * t];
      s.line([at(0), at(0.5), at(1)], 0.005, mix(stem, c, 0.2).map(v => v * k));
      for (let j = 0; j < 17; j++) {
        const t = 0.3 + (0.7 * j) / 17, bloom = t > 0.62 && i % 4;
        s.leaf(...at(t), UP + (j % 2 ? 1 : -1) * s.span(0.3, 1.2), s.span(0.014, 0.024), 0.012, 'drop', k * s.span(0.8, 1.2) * (bloom ? 1.08 : 1), bloom ? c : [98, 106, 62]);
      }
    }
    return s.canvas;
  } },
  // Cow parsley: white umbels over ferny leaves.
  umbels: { draw: (n, c) => {
    const s = new Sheet(n, c, 163), { g } = s;
    clump(s, 60, c, [0.3, 0.7]);
    for (let i = 0; i < 9; i++) {
      const x = 0.5 + s.span(-0.22, 0.22), tall = s.span(0.6, 0.9), hx = 0.5 + ((i * 0.618) % 1 - 0.5) * 0.76, hy = 1 - tall;
      s.line([[x, 1], [x + (hx - x) * 0.3, 1 - tall * 0.6], [hx, hy + 0.06]], 0.0075, lit(c, 0.85));
      for (let j = 0; j < 3; j++) s.leaf(x + (hx - x) * 0.12 * j, 1 - tall * (0.2 + 0.13 * j), UP + (j % 2 ? 0.9 : -0.9), 0.15, 0.05, 'drop', s.span(0.75, 1.05));
      for (let j = 0; j < 11; j++) {
        const a = UP + ((j - 5) / 5) * 1.15, l = 0.085, px = hx + Math.cos(a) * l, py = hy + 0.06 + Math.sin(a) * l * 0.72;
        s.line([[hx, hy + 0.06], [px, py]], 0.003, lit(c, 0.95));
        for (let k = 0; k < 9; k++) { g.fillStyle = css([246, 246, 236].map(v => v * s.span(0.84, 1))); g.beginPath(); g.arc(px + s.span(-0.015, 0.015), py + s.span(-0.009,
          0.009), s.span(0.004, 0.0075), 0, 7); g.fill(); }
      }
    }
    return s.canvas;
  } },
  // Poppies at the edge of the corn.
  poppies: { draw: (n, c) => {
    const s = new Sheet(n, c, 167), { g } = s;
    clump(s, 75, c, [0.35, 0.8]);
    for (let i = 0; i < 12; i++) {
      const x = 0.5 + s.span(-0.3, 0.3), lean = s.span(-0.14, 0.14), tall = s.span(0.5, 0.92), hx = x + lean, hy = 1 - tall, r = s.span(0.036, 0.05);
      s.line([[x, 1], [x + lean * 0.3, 1 - tall * 0.6], [hx, hy]], 0.0048, lit(c, 0.9));
      for (let k = 0; k < 5; k++) s.leaf(hx, hy + r * 0.3, UP + (k - 2) * 0.62 + s.span(-0.1, 0.1), r * 1.25, r * 1.1, 'drop', s.span(0.8, 1.12), [214, 52, 30]);
      g.fillStyle = css([44, 32, 34]); g.beginPath(); g.arc(hx, hy + r * 0.12, r * 0.2, 0, 7); g.fill();
    }
    return s.canvas;
  } },
  // What stands up out of the grass where nobody mows: nettles, their leaves in pairs up the stem, and dock, with its large
  // leaves at the foot and a brown spike of seed.
  weeds: { draw: (n, c) => {
    const s = new Sheet(n, c, 191), RUST = [86, 68, 48];
    clump(s, 46, c, [0.25, 0.55]);
    for (let i = 0; i < 13; i++) {
      const x = 0.5 + s.span(-0.3, 0.3), lean = (x - 0.5) * s.span(0.1, 0.6), tall = s.span(0.55, 0.95) * (1 - 0.9 * (x - 0.5) ** 2), k = 0.58 + (0.5 * i) / 13, dock = i % 4 === 1;
      const at = t => [x + lean * t * t, 1 - tall * t];
      s.line([at(0), at(0.5), at(1)], 0.0085, dock ? mix(lit(c, k), RUST, 0.45) : lit(c, k * 0.85));
      if (dock) {
        for (let j = 0; j < 5; j++) s.leaf(...at(0.04 + 0.07 * j), UP + (j % 2 ? 1 : -1) * s.span(0.5, 1.05), 0.27 - 0.03 * j, 0.075, 'drop', k * s.span(0.9, 1.2));
        for (let j = 0; j < 60; j++) {
          const t = 0.5 + (0.5 * j) / 60;
          s.leaf(...at(t), UP + (j % 2 ? 1 : -1) * s.span(0.3, 1.2), 0.03 * (1.25 - t), 0.014, 'oval', s.span(0.7, 1.15), RUST);
        }
        continue;
      }
      for (let j = 0; j < 11; j++) {
        const t = 0.2 + (0.8 * j) / 11, [px, py] = at(t), l = 0.12 * (1.15 - 0.75 * t) * s.span(0.9, 1.1);
        for (const e of [-1, 1]) s.leaf(px, py, UP + e * (1.35 - 0.45 * t) + s.span(-0.12, 0.12), l, l * 0.42, 'drop', k * s.span(0.85, 1.18) * (e > 0 ? 1.08 : 0.92));
      }
    }
    return s.canvas;
  } },
  // Low undergrowth, as bilberry and bramble: a wide mound of twigs full of small leaves.
  brush: { draw: (n, c) => {
    const s = new Sheet(n, c, 197), stem = [96, 76, 52];
    for (let i = 0; i < 88; i++) {
      const x = 0.5 + s.span(-0.42, 0.42), lean = (x - 0.5) * s.span(0.1, 0.45) + s.span(-0.05, 0.05), k = 0.5 + (0.6 * i) / 88;
      const tall = s.span(0.35, 0.95) * (1 - 2.4 * (x - 0.5) ** 2);
      const at = t => [x + lean * t * t, 1 - tall * t];
      s.line([at(0), at(0.5), at(1)], 0.005, stem.map(v => v * k));
      for (let j = 0; j < 15; j++) {
        const t = 0.2 + (0.8 * j) / 15, l = s.span(0.034, 0.052);
        s.leaf(...at(t), UP + (j % 2 ? 1 : -1) * s.span(0.3, 1.4), l, l * 0.6, 'oval', k * s.span(0.8, 1.25), s.rnd() < 0.06 ? mix(c, [150, 96, 52], 0.6) : c);
      }
    }
    return s.canvas;
  } },
  // A tub's flowers: round leaves, and blooms of five petals over them. The petals are red here, and in the world of
  // the tub's own colour (shaders/trees.js, BLOOMS).
  blooms: { draw: n => {
    const GREEN = [84, 122, 58], s = new Sheet(n, GREEN, 181), { g } = s, all = [];
    const spot = (i, m, r) => { const a = i * 2.39996, q = r * Math.sqrt((i + 0.5) / m) * s.span(0.86, 1.1); return [0.5 + Math.cos(a) * q, 0.5 + Math.sin(a) * q]; };
    for (let i = 0; i < 110; i++) {
      const [x, y] = spot(i, 110, 0.4);
      all.push({ x, y, way: s.span(-3.1, 3.1), long: s.span(0.08, 0.12), wide: 0.85, shape: 'heart', z: s.rnd() });
    }
    s.dress(all);
    for (let i = 0; i < 27; i++) {
      const [x, y] = spot(i, 27, 0.42), r = s.span(0.045, 0.062), turn = s.rnd() * 7, k = s.span(0.78, 1.08);
      for (let j = 0; j < 5; j++) s.leaf(x, y, turn + (j / 5) * Math.PI * 2, r, r * 1.05, 'drop', k * s.span(0.9, 1.08), [212, 44, 48]);
      g.fillStyle = css([232, 196, 70]); g.beginPath(); g.arc(x, y, r * 0.2, 0, 7); g.fill();
    }
    return s.canvas;
  } },
  // Wheat, its ears over the straw; barley with it.
  wheat: { draw: (n, c) => {
    const s = new Sheet(n, c, 173);
    for (let i = 0; i < 120; i++) {
      const x = (i * 0.618) % 1, k = 0.55 + (0.55 * i) / 120, tall = s.span(0.72, 0.93) - 0.1 * (i / 120), lean = s.span(-0.05, 0.05), hx = x + lean, hy = 1 - tall;
      s.line([[x, 1], [x + lean * 0.4, 1 - tall * 0.6], [hx, hy]], 0.0062, lit(c, k * 0.88));
      if (i % 3 === 0) s.leaf(x + lean * 0.3, 1 - tall * s.span(0.35, 0.6), UP + s.span(-0.9, 0.9), 0.17, 0.014, 'lance', k * 0.85);
      const way = UP + lean * 5 + s.span(-0.3, 0.3);
      for (let j = 0; j < 9; j++) for (const e of [-1, 1]) s.leaf(hx + Math.cos(way) * j * 0.0095, hy + Math.sin(way) * j * 0.0095, way + e * 0.42, 0.03, 0.013, 'oval',
        k * s.span(0.95, 1.2));
      for (let j = 0; j < 4; j++) s.line([[hx, hy], [hx + Math.cos(way + (j - 1.5) * 0.13) * 0.12, hy + Math.sin(way + (j - 1.5) * 0.13) * 0.12]], 0.002, lit(c, k * 1.1));
    }
    return s.canvas;
  } },
  // Maize: stalks with long arched leaves, a plume on each.
  maize: { draw: (n, c) => {
    const s = new Sheet(n, c, 179), { g } = s;
    for (let i = 0; i < 11; i++) {
      const x = (i * 0.618 + 0.05) % 1, k = 0.6 + (0.5 * i) / 11, tall = s.span(0.82, 0.93);
      s.line([[x, 1], [x, 1 - tall]], 0.019, lit(c, k * 0.9));
      for (let j = 0; j < 11; j++) {
        const y = 1 - tall * (0.12 + j * 0.078), e = (i + j) % 2 ? 1 : -1, l = s.span(0.2, 0.3) * (1 - 0.03 * j), light = k * s.span(0.82, 1.2), top = [x + e * l * 0.45,
          y - 0.09], tip = [x + e * l, y + s.span(-0.01, 0.07)];
        g.fillStyle = css(lit(c, light));
        g.beginPath();
        g.moveTo(x, y + 0.013);
        g.quadraticCurveTo(top[0], top[1] + 0.012, ...tip);
        g.quadraticCurveTo(top[0], top[1] - 0.026, x, y - 0.015);
        g.fill();
        s.line([[x, y], top.map((v, q) => v - (q ? 0.004 : 0)), tip], 0.0026, mix(lit(c, light * 1.3), HAY, 0.3));
      }
      for (let j = 0; j < 9; j++) { const a = UP + (j - 4) * 0.16; s.line([[x, 1 - tall], [x + Math.cos(a) * 0.075, 1 - tall + Math.sin(a) * 0.065]], 0.0042, mix(HAY, c, 0.15)); }
    }
    return s.canvas;
  } },
  // The same with what flowers in a meadow: buttercups, daisies, clover, cornflowers.
  flowers: { draw: (n, c) => {
    const s = new Sheet(n, c, 101), { g } = s;
    clump(s, 85, c, [0.4, 0.85]);
    for (let i = 0; i < 17; i++) {
      const x = 0.5 + s.span(-0.3, 0.3), lean = s.span(-0.12, 0.12), tall = s.span(0.55, 0.93), kind = i % 4, hx = x + lean, hy = 1 - tall, r = [0.021, 0.029, 0.023, 0.024][kind];
      s.line([[x, 1], [x + lean * 0.3, 1 - tall * 0.6], [hx, hy]], 0.0055, lit(c, 0.9));
      s.leaf(x + lean * 0.4, 1 - tall * 0.5, UP + (i % 2 ? 0.7 : -0.7), 0.075, 0.022, 'lance', 0.95);
      const petals = (m, colour, long, wide) => { for (let k = 0; k < m; k++) s.leaf(hx, hy, (k / m) * Math.PI * 2 + i, long, wide, 'oval', s.span(0.9, 1.08), colour); };
      const dot = (colour, q) => { g.fillStyle = css(colour); g.beginPath(); g.arc(hx, hy, q, 0, 7); g.fill(); };
      if (kind === 0) { petals(5, [246, 208, 38], r, r * 1.1); dot([214, 160, 20], r * 0.35); }
      if (kind === 1) { petals(13, [250, 249, 243], r, r * 0.36); dot([236, 184, 40], r * 0.38); }
      if (kind === 2) for (let k = 0; k < 40; k++) s.leaf(hx, hy, s.span(-3.1, 3.1), r * s.span(0.6, 1.1), 0.006, 'lance', s.span(0.75, 1.2), [196, 96, 150]);
      if (kind === 3) { petals(9, [82, 110, 208], r, r * 0.5); dot([70, 60, 140], r * 0.35); }
    }
    return s.canvas;
  } },
  // Bracken: fronds that arch out from the foot, each leaflet cut again.
  fern: { draw: (n, c) => {
    const s = new Sheet(n, c, 113);
    // Of each how far out it goes, how high and how light.
    const fronds = [[-0.45, 0.5, 0.6], [0.46, 0.46, 0.62], [-0.33, 0.76, 0.76], [0.3, 0.8, 0.8], [-0.05, 0.93, 0.92], [0.42, 0.24, 1.0], [-0.4, 0.27, 1.04]];
    for (const [out, tall, k] of fronds) {
      // Up, then over: how far along it, 0..1.
      const at = t => [0.5 + out * t * (0.5 + 0.5 * t), 1.0 - tall * (1.5 * t - 0.55 * t * t)], m = 19;
      s.line(Array.from({ length: 13 }, (_, i) => at(i / 12)), 0.007, mix(lit(c, k * 0.8), HAY, 0.3));
      for (let i = 3; i <= m; i++) {
        const t = i / m, [x, y] = at(t), [x2, y2] = at(t + 0.02), way = Math.atan2(y2 - y, x2 - x), l = 0.2 * (1 - t) ** 0.7 * Math.min(1, t * 3.2) * s.span(0.9, 1.08) + 0.012;
        for (const e of [-1, 1]) {
          const a = way + e * (1.25 - 0.35 * t), parts = Math.max(3, Math.round(l / 0.0125));
          s.line([[x, y], [x + Math.cos(a) * l, y + Math.sin(a) * l]], 0.004, lit(c, k * 0.95));
          for (let j = 1; j <= parts; j++) {
            const q = j / (parts + 0.6), px = x + Math.cos(a) * l * q, py = y + Math.sin(a) * l * q, w = 0.026 * (1 - 0.72 * q) * (0.35 + l / 0.2);
            for (const f of [-1, 1]) s.leaf(px, py, a + f * 1.0, w, w * 0.55, 'oval', k * s.span(0.85, 1.12) * (f * e > 0 ? 1.1 : 0.88));
          }
        }
      }
    }
    return s.canvas;
  } },
  // Reeds: stiff stems with long leaves, and plumes.
  reed: { draw: (n, c) => {
    const s = new Sheet(n, c, 127);
    clump(s, 40, c, [0.3, 0.75], [0.012, 0.02], 0.25);
    for (let i = 0; i < 19; i++) {
      const x = 0.12 + (0.76 * (i + s.rnd())) / 19, lean = s.span(-0.05, 0.05), tall = s.span(0.68, 0.97), k = 0.75 + (0.4 * i) / 19, at = t => [x + lean * t * t, 1 - tall * t];
      s.line([at(0), at(0.5), at(1)], 0.0085, mix(lit(c, k), HAY, 0.35));
      for (let j = 0; j < 4; j++) {
        const t = 0.25 + j * 0.17, [lx, ly] = at(t), e = (i + j) % 2 ? 1 : -1, l = s.span(0.16, 0.26);
        s.leaf(lx, ly, UP + e * s.span(0.3, 0.75), l, 0.021, 'lance', k * s.span(0.9, 1.15));
      }
      if (i % 5 < 3) for (let j = 0; j < 60; j++) {
        const t = 1.02 - (0.2 * j) / 60, [px, py] = at(t), l = 0.05 * Math.sin((Math.PI * (j + 8)) / 80) * s.span(0.5, 1.1), a = UP + s.span(-0.75, 0.95) + lean * 3;
        s.line([[px, py], [px + Math.cos(a) * l, py + Math.sin(a) * l]], 0.0045, mix([128, 98, 78], HAY, s.rnd() * 0.6).map(v => v * k));
      }
    }
    return s.canvas;
  } },
};
