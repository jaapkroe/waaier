// The packed world (bake.js), unpacked, and its grids of heights and land.
import { readable } from '../latin.js';
import { region } from '../places.js';
import { bare } from './bared.js';

// The file, gunzipped: a u32 with the header's length, the header as JSON,
// and the grids at their offsets.
export function decode(buf) {
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, new DataView(buf).getUint32(0, true))));
  // Heights: decimetres above base, each the step from the one to its left
  // (the first of a row: from the first of the row above), wrapping round.
  const heights = g => {
    const raw = new Uint16Array(buf, g.at, g.w * g.h);
    const out = new Float32Array(g.w * g.h);
    let row = 0;
    for (let j = 0; j < g.h; j++) {
      const k0 = j * g.w;
      row = (row + raw[k0]) & 0xffff;
      let q = row;
      out[k0] = g.base + q / 10;
      for (let i = 1; i < g.w; i++) { q = (q + raw[k0 + i]) & 0xffff; out[k0 + i] = g.base + q / 10; }
    }
    return out;
  };
  const kinds = g => new Grid(g, new Uint8Array(buf, g.at, g.w * g.h));
  // The far ground, and the far view: their heights, and what covers them (cls; a world baked before that was asked has none, and is
  // of meadows there).
  const round = name => (head[name] ? Object.assign(new Grid(head[name], heights(head[name])), { cls: head[name + 'Cls'] ? kinds(head[name + 'Cls']) : null }) : null);
  const near = new Grid(head.near, heights(head.near));
  if (region(head.style, head.land).towers) bare(near, head.houses || []);
  return {
    ...head,
    towns: (head.towns || []).map(([x, y, name, ...kind]) => [x, y, readable(name), ...kind]),
    near,
    cls: kinds(head.cls),
    far: round('far'), view: round('view'),
  };
}

// Sample (i, j) of a grid lies at x0 + (i + 0.5)·cell east, y1 − (j + 0.5)·cell north.
export class Grid {
  constructor(g, data) { Object.assign(this, { x0: g.x0, y1: g.y1, cell: g.cell, w: g.w, h: g.h, data }); }
  x(i) { return this.x0 + (i + 0.5) * this.cell; }
  y(j) { return this.y1 - (j + 0.5) * this.cell; }
  inside(x, y) { return x >= this.x0 && x <= this.x0 + this.w * this.cell && y <= this.y1 && y >= this.y1 - this.h * this.cell; }
  // Bilinear, held at the edge.
  at(x, y) {
    const fi = Math.min(this.w - 1.001, Math.max(0, (x - this.x0) / this.cell - 0.5));
    const fj = Math.min(this.h - 1.001, Math.max(0, (this.y1 - y) / this.cell - 0.5));
    const i = Math.floor(fi), j = Math.floor(fj), u = fi - i, v = fj - j, k = j * this.w + i, g = this.data;
    return g[k] * (1 - u) * (1 - v) + g[k + 1] * u * (1 - v) + g[k + this.w] * (1 - u) * v + g[k + this.w + 1] * u * v;
  }
  // The nearest sample, or -1 outside.
  nearest(x, y) {
    const i = Math.floor((x - this.x0) / this.cell), j = Math.floor((this.y1 - y) / this.cell);
    return i < 0 || j < 0 || i >= this.w || j >= this.h ? -1 : this.data[j * this.w + i];
  }
}

// The ground, as high as it is drawn: between its samples flat, in the two
// triangles of each square (Mesh's quad), so that all stands on it.
export class Ground extends Grid {
  // The three samples round (x, y), and what share each has in the height there.
  round(x, y) {
    const fi = Math.min(this.w - 1.001, Math.max(0, (x - this.x0) / this.cell - 0.5));
    const fj = Math.min(this.h - 1.001, Math.max(0, (this.y1 - y) / this.cell - 0.5));
    const i = Math.floor(fi), j = Math.floor(fj), u = fi - i, v = fj - j, k = j * this.w + i, c = k + this.w + 1;
    return u >= v ? [k, 1 - u, k + 1, u - v, c, v] : [k, 1 - v, c - 1, v - u, c, u];
  }
  // Its height there: by the same three, without a list of them, as it is asked some millions of times.
  at(x, y) {
    const fi = Math.min(this.w - 1.001, Math.max(0, (x - this.x0) / this.cell - 0.5)), fj = Math.min(this.h - 1.001, Math.max(0, (this.y1 - y) / this.cell - 0.5));
    const i = Math.floor(fi), j = Math.floor(fj), u = fi - i, v = fj - j, g = this.data, k = j * this.w + i, c = k + this.w + 1;
    return u >= v ? g[k] * (1 - u) + g[k + 1] * (u - v) + g[c] * v : g[k] * (1 - v) + g[c - 1] * (v - u) + g[c] * u;
  }
}
