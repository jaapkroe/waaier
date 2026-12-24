// The signs along the road in the 3D world (world3d.js), each drawn on a
// board: the bends and the kilometres of a climb, the names of the towns as
// their country signs them, and the barrier where who explores turns round. Their faces are worn as pictures of
// what they are made of show (docs/world3d.md, "Drawing it").
import { LUMA } from '../engine/sky.js';
import { country } from '../engine/looks.js';

// What signs are made of, size m to a side, laid over the paint of the
// faces and the stones: the app's own (weather), or a model's
// picture (generate/textures.py makes them, engine/scenery.js's
// materialPicture names it). grain: how much each spot differs; runs: how
// much the rain has run down it; spots: how much larger ones do.
export const SURFACES = [{ name: 'enamel', size: 0.8, grain: 0.02, runs: 0.05, spots: 0.03 },
  { name: 'whitewash', size: 0.6, grain: 0.07, runs: 0.08, spots: 0.1 }];
export const PX = 160; // pixels to a metre of a sign's picture

// A sign's board: how wide and high it is, m (engine/world/signs.js, where
// also what it hangs on stands), the colour of its back, and what draws it on
// a 2D context, its foot in the middle at (0, 0), y down, m; with the pictures of SURFACES by name (weathered, surfaceOf), if any.
export function boardOf(g, land, pictures = {}) {
  const [w, h] = g.size, draw = g.kind === 'bend' ? BENDS[g.look] : { town: townSign, end: barrier }[g.kind] || kmPost;
  return { w, h, back: g.kind === 'km' ? STONE : METAL, draw: ctx => draw(ctx, g, new Worn(ctx, pictures), land) };
}
const METAL = '#999999', STONE = '#e6e3d8'; // the back of a board, of a stone

// The picture of surface s as a sign wears it: as many pixels as it is drawn
// with, and of only its light and dark, its mean 1 (as the riders' kit,
// world3d.js's worn), so over the paint it keeps the paint's colour.
export async function surfaceOf(blob, s) {
  const n = Math.round(PX * s.size), b = await createImageBitmap(blob, { resizeWidth: n, resizeHeight: n, resizeQuality: 'high' });
  const ctx = new OffscreenCanvas(n, n).getContext('2d');
  ctx.drawImage(b, 0, 0);
  b.close();
  const { data: d } = ctx.getImageData(0, 0, n, n);
  return grey(Float32Array.from({ length: n * n }, (_, i) => LUMA[0] * d[4 * i] + LUMA[1] * d[4 * i + 1] + LUMA[2] * d[4 * i + 2]), n);
}
// How light each of n × n pixels is, as such a picture.
function grey(y, n) {
  const c = new OffscreenCanvas(n, n), ctx = c.getContext('2d'), im = ctx.createImageData(n, n), mean = y.reduce((a, v) => a + v, 0) / y.length;
  for (let i = 0; i < y.length; i++) { im.data.fill(Math.min(255, (255 * y[i]) / mean), 4 * i, 4 * i + 3); im.data[4 * i + 3] = 255; }
  ctx.putImageData(im, 0, 0);
  return c;
}
// The app's own of surface s: how light each of its n × n pixels is, about 1; its edges meet.
export function weather({ grain, runs, spots }, n) {
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
  // Noise of a × b cells, smooth between them.
  const noise = (a, b) => {
    const at = Array.from({ length: a * b }, rnd), ease = t => t * t * (3 - 2 * t);
    return (x, y) => {
      const u = (x / n) * a, v = (y / n) * b, i = Math.floor(u), j = Math.floor(v), s = ease(u - i), t = ease(v - j), g = (p, q) => at[((q % b) * a) + (p % a)];
      return (g(i, j) * (1 - s) + g(i + 1, j) * s) * (1 - t) + (g(i, j + 1) * (1 - s) + g(i + 1, j + 1) * s) * t;
    };
  };
  const run = noise(Math.round(n / 5), 3), spot = noise(9, 9), fleck = noise(23, 23);
  return Float32Array.from({ length: n * n }, (_, i) => {
    const x = i % n, y = Math.floor(i / n);
    return 1 + 2 * (grain * rnd() + runs * run(x, y) + spots * (0.6 * spot(x, y) + 0.4 * fleck(x, y)));
  });
}
// Those of all SURFACES, by name.
export const weathered = () => Object.fromEntries(SURFACES.map(s => { const n = Math.round(PX * s.size); return [s.name, grey(weather(s, n), n)]; }));

// The surfaces on ctx.
class Worn {
  constructor(ctx, pictures) {
    Object.assign(this, { ctx, pictures });
  }

  // What shape() outlines, worn as the picture of surface `name` shows:
  // its light and dark over the paint drawn there.
  over(name, shape) {
    const { ctx } = this, pic = this.pictures[name];
    if (!pic) return;
    const f = ctx.createPattern(pic, 'repeat');
    f.setTransform(new DOMMatrix().scale(1 / PX));
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = f;
    ctx.beginPath();
    shape();
    ctx.fill();
    ctx.restore();
  }
}

// A plate w × h of colour c, its edge rim ('' none), worn as enamel.
function plate(ctx, w, h, c, rim, worn, name = 'enamel') {
  const face = m => ctx.roundRect(-w / 2 + m, -h + m, w - 2 * m, h - 2 * m, 0.05);
  for (const [colour, m] of rim ? [[rim, 0], [c, 0.035]] : [[c, 0]]) { ctx.fillStyle = colour; ctx.beginPath(); face(m); ctx.fill(); }
  return () => worn.over(name, () => face(0));
}
// The board at each hairpin, as on the real ones: its number and how high it is.
const BENDS = {
  alpe(ctx, { n, ele, size: [w, h] }, worn) {
    const wear = plate(ctx, w, h, '#1f4e8c', '#e8e6de', worn);
    ctx.fillStyle = '#fff';
    fit(ctx, `Virage ${n}`, 800, 0.33, w - 0.21, -h * 0.51);
    fit(ctx, `alt. ${ele} m`, 600, 0.19, w - 0.21, -h * 0.18);
    wear();
  },
  // White over a black field with the arrow of the bend.
  stelvio(ctx, { n, ele, turn, size: [w, h] }, worn) {
    const wear = plate(ctx, w, h, '#eceae2', '#2b2b2b', worn);
    ctx.fillStyle = '#1c1c1c';
    fit(ctx, String(n), 800, 0.42, w - 0.14, -h * 0.55);
    fit(ctx, `${ele} m`, 600, 0.12, w - 0.14, -h * 0.42);
    ctx.fillRect(-w / 2 + 0.05, -h * 0.36, w - 0.1, h * 0.31);
    ctx.fillStyle = '#eceae2';
    fit(ctx, turn > 0 ? '»' : '«', 800, 0.42, w - 0.2, -h * 0.1);
    wear();
  },
  vrsic(ctx, { n, ele, size: [w, h] }, worn) {
    const wear = plate(ctx, w, h, '#2a5f9e', '#eceae2', worn);
    ctx.fillStyle = '#fff';
    fit(ctx, String(n), 800, 0.36, w - 0.14, -h * 0.4);
    fit(ctx, `${ele} m`, 600, 0.13, w - 0.14, -h * 0.13);
    wear();
  },
  glockner(ctx, { n, ele, size: [w, h] }, worn) {
    const wear = plate(ctx, w, h, '#4a3728', '#d9cfb8', worn);
    ctx.fillStyle = '#efe6d2';
    fit(ctx, `Kehre ${n}`, 700, 0.27, w - 0.18, -h * 0.47);
    fit(ctx, `${ele} m`, 600, 0.15, w - 0.18, -h * 0.17);
    wear();
  },
  kitzhorn(ctx, { n, ele, size: [w, h] }, worn) {
    const wear = plate(ctx, w, h, '#cdb58c', '', worn);
    ctx.fillStyle = '#2f5a3a';
    fit(ctx, `Kehre ${n}`, 700, 0.23, w - 0.14, -h * 0.45);
    fit(ctx, `${ele} m`, 600, 0.13, w - 0.14, -h * 0.15);
    wear();
  },
};

// Two planks across the road on their feet, red and white, with the sign over them that one turns round: to the left, or, where one
// keeps left, to the right.
function barrier(ctx, { size: [w, h], left }, worn) {
  ctx.fillStyle = '#8d9196';
  for (const x of [-w * 0.32, 0, w * 0.32]) ctx.fillRect(x - 0.04, -1.1, 0.08, 1.1);
  const planks = () => [0.4, 0.82].forEach(z => ctx.rect(-w / 2, -z - 0.26, w, 0.26));
  ctx.fillStyle = '#f4f2ec';
  ctx.beginPath();
  planks();
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.fillStyle = '#c4261d';
  ctx.beginPath();
  for (let x = -w / 2 - 1.2; x < w / 2; x += 0.6) { ctx.moveTo(x, 0); ctx.lineTo(x + 0.3, 0); ctx.lineTo(x + 1.5, -1.2); ctx.lineTo(x + 1.2, -1.2); }
  ctx.fill();
  ctx.restore();
  const r = 0.46, disc = m => ctx.arc(0, -h + r, r - m, 0, 2 * Math.PI);
  for (const [colour, m] of [['#f4f2ec', 0], ['#1f55a5', 0.03]]) { ctx.fillStyle = colour; ctx.beginPath(); disc(m); ctx.fill(); }
  ctx.save();
  ctx.translate(0, -h + r);
  if (left) ctx.scale(-1, 1);
  ctx.strokeStyle = ctx.fillStyle = '#fff';
  ctx.lineWidth = 0.1;
  ctx.beginPath();
  ctx.moveTo(0.15, 0.27);
  ctx.lineTo(0.15, -0.08);
  ctx.arc(0, -0.08, 0.15, 0, Math.PI, true);
  ctx.lineTo(-0.15, 0.06);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-0.3, 0.04);
  ctx.lineTo(0, 0.04);
  ctx.lineTo(-0.15, 0.25);
  ctx.fill();
  ctx.restore();
  worn.over('enamel', () => { planks(); ctx.moveTo(r, -h + r); disc(0); });
}

// The name of a town where the road comes in, as the country signs it
// (looks.js's sign: its rim, its field, its letters).
function townSign(ctx, { name, size: [w, h] }, worn, land) {
  const [rim, field, ink, upper] = country(land).sign, wear = plate(ctx, w, h, field, rim, worn);
  ctx.fillStyle = ink;
  fit(ctx, upper ? name.toUpperCase() : name, 800, 0.36, w - 0.25, -h * 0.33);
  wear();
}

// A kilometre stone: how far to the top, and how steep the next kilometre.
function kmPost(ctx, { left, grade, size: [w, h] }, worn) {
  const wear = plate(ctx, w, h, STONE, '', worn, 'whitewash');
  ctx.fillStyle = '#f2c94c';
  ctx.fillRect(-w / 2, -h, w, 0.22);
  ctx.fillStyle = '#14303d';
  fit(ctx, `${left} km`, 800, 0.2, w - 0.06, -0.55);
  fit(ctx, `${grade.toFixed(1).replace('.', ',')}%`, 600, 0.13, w - 0.06, -0.32);
  wear();
}

// A line of text in the middle, its foot at y, `size` high and no wider than
// room (m): smaller where it has to be. Set at 100 times its size: a browser
// has no letters of less than a pixel.
function fit(ctx, text, weight, size, room, y) {
  ctx.save();
  ctx.translate(0, y);
  ctx.font = `${weight} 100px Overpass, sans-serif`;
  ctx.textAlign = 'center';
  const k = Math.min(size / 100, room / ctx.measureText(text).width);
  ctx.scale(k, k);
  ctx.fillText(text, 0, 0);
  ctx.restore();
}
