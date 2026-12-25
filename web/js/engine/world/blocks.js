// The blocks of the 3D world (scenery.js) and the pens that draw into them.
import { Fits, Fitter } from '../fittings.js';
import { Pen } from '../things.js';
import { BLOCK, DECO, EX, GROVE, TILE } from './levels.js';
import { Many, Mesh } from './mesh.js';

// Where the triangles go.
export function cutBlocks(W) {
  const { near } = W;
  // Blocks: what is left out, or drawn, at once. Each has a mesh per kind:
  // road (and paths, and walls), mark (the lines on it), near (the ground
  // round the road, and houses), far (the ground beyond).
  const blocks = new Map();
  const blockSize = BLOCK * TILE * near.cell;
  const blockAt = (x, y, size = blockSize, far = 0) => {
    const bx = Math.floor(x / size), by = Math.floor(y / size), key = `${far}:${size}:${bx},${by}`;
    let b = blocks.get(key);
    if (!b) blocks.set(key, (b = { far, bx, by, box: [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], m: {}, trees: {}, fits: {} }));
    return b;
  };
  const meshOf = (b, kind) => b.m[kind] || (b.m[kind] = new Mesh());
  const grow = (b, x, y, z) => {
    const o = b.box;
    o[0] = Math.min(o[0], x); o[1] = Math.min(o[1], y); o[2] = Math.min(o[2], z);
    o[3] = Math.max(o[3], x); o[4] = Math.max(o[4], y); o[5] = Math.max(o[5], z);
  };
  // Pens for what stands about: 'near' in the blocks (seen from afar),
  // 'deco' in small blocks drawn only near (windows, lamps, hedges), 'road'
  // and 'mark' on the ground. foot: as Pen has it, until it is next asked for.
  const pens = new Map();
  const penAt = (x, y, kind, foot = null) => {
    const b = kind === 'deco' ? blockAt(x, y, DECO, 3) : blockAt(x, y);
    const key = `${b.far}:${b.bx},${b.by}:${kind}`;
    let pen = pens.get(key);
    if (!pen) pens.set(key, (pen = new Pen(meshOf(b, kind), (px, py, pz) => grow(b, px, py, pz), EX)));
    pen.foot = foot;
    return pen;
  };
  // The same for what there is much of (engine/fittings.js), in the small blocks.
  const fitters = new Map();
  const fitAt = (x, y, foot = null) => {
    const b = blockAt(x, y, DECO, 3);
    let fit = fitters.get(b);
    if (!fit) fitters.set(b, (fit = new Fitter(kind => (b.fits[kind] ||= new Fits()), (px, py, pz) => grow(b, px, py, pz), EX)));
    fit.foot = foot;
    return fit;
  };
  // One of a kind of tree or plant (TREES, PLANTS), its foot at (x, y, z), size m high and reaching `wide` of that out from
  // its middle; c: its colour, turn: which way it is turned, rad.
  const plantAt = (kind, x, y, z, size, c, turn, wide = 1) => {
    const b = blockAt(x, y, GROVE, 2);
    (b.trees[kind] ||= new Many()).add(x, y, z, size, ...c, turn);
    grow(b, x - size * wide, y - size * wide, z);
    grow(b, x + size * wide, y + size * wide, z + size);
  };
  // A line of points in pieces that each lie in one block, so that a long one
  // is not drawn as a whole wherever its first point is.
  const cut = (pts, size = blockSize) => {
    const at = i => `${Math.floor((pts[i][0] + pts[i + 1][0]) / 2 / size)},${Math.floor((pts[i][1] + pts[i + 1][1]) / 2 / size)}`, out = [];
    for (let i = 0, a = 0; i + 1 < pts.length; i++) if (i + 2 === pts.length || at(i + 1) !== at(i)) { out.push(pts.slice(a, i + 2)); a = i + 1; }
    return out;
  };
  Object.assign(W, { cut, blocks, blockAt, meshOf, grow, penAt, fitAt, plantAt });
}
