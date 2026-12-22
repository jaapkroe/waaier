// The signs along the road in the 3D world (world3d.js), each drawn on a
// board: the bends and the kilometres of a climb, and the names of the towns
// as their country signs them. Their faces and posts are worn as pictures of
// what they are made of show (docs/world3d.md, "Signs").
import { country } from '../engine/looks.js';

// What signs are made of: a picture of each (generate/textures.py makes
// them), laid on m by m. The faces' enamel and the stones' whitewash over
// their paint, the posts of zinc as it is.
export const SURFACES = [{ name: 'enamel', size: 0.8 }, { name: 'zinc', size: 1 }, { name: 'whitewash', size: 0.6 }];
export const surfacePicture = s => `textures/${s.name}.webp`;
const SIZE = Object.fromEntries(SURFACES.map(s => [s.name, s.size]));

// A sign: how wide and high it is, m, and what draws it on a 2D context,
// its foot in the middle at (0, 0), y down, m; with the pictures of
// SURFACES by name, of those that have come.
export function boardOf(g, land, pictures = {}) {
  const [w, h, draw] = g.kind === 'bend' ? [1.6, 3, bendSign] : g.kind === 'town' ? [2.5, 2.7, townSign] : [0.5, 1.05, kmPost];
  return { w, h, draw: ctx => draw(ctx, g, new Worn(ctx, pictures), land) };
}

// The surfaces on ctx.
class Worn {
  constructor(ctx, pictures) {
    Object.assign(this, { ctx, pictures });
  }

  // A fill of the picture of surface `name`, else `colour`.
  fill(name, colour) {
    const pic = this.pictures[name];
    if (!pic) return colour;
    const f = this.ctx.createPattern(pic, 'repeat');
    f.setTransform(new DOMMatrix().scale(SIZE[name] / pic.width));
    return f;
  }

  // What shape() outlines, worn as the picture of surface `name` shows:
  // its light and dark over the paint drawn there.
  over(name, shape) {
    const { ctx } = this;
    if (!this.pictures[name]) return;
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = this.fill(name);
    ctx.beginPath();
    shape();
    ctx.fill();
    ctx.restore();
  }
}

// The sign at each hairpin of the Alpe: its number, counted down to the
// top, and how high it is (as on the real ones).
function bendSign(ctx, { n, ele }, worn) {
  ctx.fillStyle = worn.fill('zinc', '#d8d8d8');
  ctx.fillRect(-0.05, -2.3, 0.1, 2.3);
  ctx.fillStyle = '#1f4e8c';
  const face = () => ctx.roundRect(-0.75, -2.95, 1.5, 0.8, 0.07);
  ctx.beginPath();
  face();
  ctx.fill();
  ctx.fillStyle = '#fff';
  fit(ctx, `Virage ${n}`, 800, 0.33, 1.29, -2.58);
  fit(ctx, `alt. ${ele} m`, 600, 0.19, 1.29, -2.31);
  worn.over('enamel', face);
}

// The name of a town where the road comes in, as the country signs it
// (looks.js's sign: its rim, its field, its letters).
function townSign(ctx, { name }, worn, land) {
  const [rim, field, ink, upper] = country(land).sign;
  const bw = Math.min(2.4, 0.5 + name.length * 0.13), bh = 0.75, top = -2.6;
  ctx.fillStyle = worn.fill('zinc', '#9aa0a6');
  for (const e of [-0.3, 0.3]) ctx.fillRect(e * bw - 0.03, top + bh, 0.06, 2.6 - bh);
  const face = () => ctx.roundRect(-bw / 2, top, bw, bh, 0.06);
  ctx.fillStyle = rim;
  ctx.beginPath();
  face();
  ctx.fill();
  ctx.fillStyle = field;
  ctx.beginPath();
  ctx.roundRect(-bw / 2 + 0.05, top + 0.05, bw - 0.1, bh - 0.1, 0.04);
  ctx.fill();
  ctx.fillStyle = ink;
  fit(ctx, upper ? name.toUpperCase() : name, 800, 0.36, bw - 0.25, top + 0.5);
  worn.over('enamel', face);
}

// A kilometre post: how far to the top, and how steep the next kilometre.
function kmPost(ctx, { left, grade }, worn) {
  const stone = () => ctx.roundRect(-0.22, -1, 0.44, 1, 0.05);
  ctx.fillStyle = '#f4f2ec';
  ctx.beginPath();
  stone();
  ctx.fill();
  ctx.fillStyle = '#f2c94c';
  ctx.fillRect(-0.22, -1, 0.44, 0.22);
  ctx.fillStyle = '#14303d';
  fit(ctx, `${left} km`, 800, 0.2, 0.38, -0.55);
  fit(ctx, `${grade.toFixed(1).replace('.', ',')}%`, 600, 0.13, 0.38, -0.32);
  worn.over('whitewash', stone);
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
