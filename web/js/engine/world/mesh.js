// The triangles of the 3D world as they grow, and packed for the GPU.

// Its corners, each: its place (p); the way it faces (n), three times ten bits
// and two; its colour in white light and how open it lies (c); its material
// and two numbers of its own (m). docs/world3d.md, "A corner".
export class Mesh {
  constructor() {
    // Most stay small: they grow as they fill.
    this.p = new Float32Array(3 * 128); this.n = new Int32Array(128); this.c = new Uint8ClampedArray(4 * 128); this.m = new Uint8Array(4 * 128);
    this.i = new Uint32Array(3 * 128); this.nv = 0; this.ni = 0;
  }
  #more() {
    for (const k of ['p', 'n', 'c', 'm']) { const a = new this[k].constructor(this[k].length * 2); a.set(this[k]); this[k] = a; }
  }
  // A corner at (x, y, z). n: the way it faces, [x, y, z] of any length, as
  // it is drawn (heights EX as big), so for smooth land the mean of what is
  // round it; a fourth, 1: it is a sheet, seen (and lit) from both sides.
  // c: its colour [r, g, b], 0..255, in white light: the season's, with its
  // snow, but no light nor rain in it (world3d.js does those). mat: its
  // material: MATERIALS' number + 1, one of FRONTS' `at`, PAINT_MAT,
  // WATER_MAT, or 0. ao: how much of the sky it sees, 0..1. a, b: 0..1, for
  // what its material makes of them, where all three corners are of one (of
  // paint a: across the line). laid 4: they are its place on its road: a, m
  // right of its middle, over 16, and half; b, m along it, over ALONG (levels.js).
  v(x, y, z, n, c, mat = 0, ao = 1, a = 0, b = 0, laid = 3) {
    if (this.nv === this.n.length) this.#more();
    const o = this.nv * 3, q = this.nv * 4, { p, c: col, m } = this;
    p[o] = x; p[o + 1] = y; p[o + 2] = z;
    this.n[this.nv] = packed(n);
    col[q] = c[0]; col[q + 1] = c[1]; col[q + 2] = c[2]; col[q + 3] = ao * 255;
    m[q] = mat; m[q + 1] = Math.round(a * 255); m[q + 2] = Math.round(b * 255); m[q + 3] = laid;
    return this.nv++;
  }
  // One as corner i, dz m higher.
  again(i, dz) {
    if (this.nv === this.n.length) this.#more();
    this.p.copyWithin(this.nv * 3, i * 3, i * 3 + 3);
    this.p[this.nv * 3 + 2] += dz;
    this.n[this.nv] = this.n[i];
    for (const k of ['c', 'm']) this[k].copyWithin(this.nv * 4, i * 4, i * 4 + 4);
    return this.nv++;
  }
  // Corner i of mesh m, here too.
  copy(m, i) {
    if (this.nv === this.n.length) this.#more();
    this.p.set(m.p.subarray(i * 3, i * 3 + 3), this.nv * 3);
    this.n[this.nv] = m.n[i];
    for (const k of ['c', 'm']) this[k].set(m[k].subarray(i * 4, i * 4 + 4), this.nv * 4);
    return this.nv++;
  }
  tri(a, b, c) {
    if (this.ni + 3 > this.i.length) { const i = new Uint32Array(this.i.length * 2); i.set(this.i); this.i = i; }
    this.i[this.ni++] = a; this.i[this.ni++] = b; this.i[this.ni++] = c;
  }
  quad(a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); }
}

// A way [x, y, z, both sides] as WebGL's INT_2_10_10_10_REV.
export const packed = n => {
  const l = 511 / (Math.sqrt(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]) || 1);
  return (Math.round(n[0] * l) & 1023) | ((Math.round(n[1] * l) & 1023) << 10) | ((Math.round(n[2] * l) & 1023) << 20) | ((n[3] || 0) << 30);
};
// And back.
export const unpacked = n => [0, 10, 20].map(k => ((n << (22 - k)) >> 22) / 511);
export const LEVEL = [0, 0, 1];
// How far the level top of a wall leans to a side of it: too little to see, but it tells the shader which way its stones lie (ground.js's front).
export const TOP_LEANS = 0.05;

// The corners of meshes one after another, as the GPU has them (pack), of nv
// corners and ni indices at most. A triangle whose corners are of more than
// one material has corners of its own, that know all three (mat: the three,
// and which of them is this one's; else its own, its a and b, and 3), as a
// pixel between them has a part of each.
export class Packed {
  constructor(meshes) {
    let nv = 0, ni = 0;
    for (const m of meshes) { nv += m.nv + 3 * mixed(m); ni += m.ni; }
    Object.assign(this, { pos: new Float32Array(nv * 3), nrm: new Int32Array(nv), col: new Uint8Array(nv * 4), mat: new Uint8Array(nv * 4), idx: new Uint32Array(ni), v: 0, i: 0 });
  }
  add(m) {
    const v0 = this.v, { pos, nrm, col, mat, idx } = this;
    pos.set(m.p.subarray(0, m.nv * 3), v0 * 3);
    nrm.set(m.n.subarray(0, m.nv), v0);
    col.set(m.c.subarray(0, m.nv * 4), v0 * 4);
    mat.set(m.m.subarray(0, m.nv * 4), v0 * 4);
    this.v += m.nv;
    for (let i = 0; i < m.ni; i += 3) {
      const a = m.i[i], b = m.i[i + 1], c = m.i[i + 2], ma = m.m[a * 4], mb = m.m[b * 4], mc = m.m[c * 4];
      if (ma === mb && mb === mc) { idx[this.i++] = v0 + a; idx[this.i++] = v0 + b; idx[this.i++] = v0 + c; continue; }
      for (let k = 0; k < 3; k++) {
        const v = m.i[i + k], n = this.v++;
        pos.copyWithin(n * 3, (v0 + v) * 3, (v0 + v) * 3 + 3);
        nrm[n] = m.n[v];
        col.copyWithin(n * 4, (v0 + v) * 4, (v0 + v) * 4 + 4);
        mat[n * 4] = ma; mat[n * 4 + 1] = mb; mat[n * 4 + 2] = mc; mat[n * 4 + 3] = k;
        idx[this.i++] = n;
      }
    }
    return m.ni;
  }
}
export const mixed = m => {
  let n = 0;
  for (let i = 0; i < m.ni; i += 3) { const a = m.m[m.i[i] * 4]; if (m.m[m.i[i + 1] * 4] !== a || m.m[m.i[i + 2] * 4] !== a) n++; }
  return n;
};

// Instances: 8 floats each (x, y, z, size, r, g, b, turn).
export class Many {
  constructor() { this.a = new Float32Array(8 * 256); this.n = 0; }
  add(x, y, z, s, r, g, b, turn = 0) {
    if (this.n * 8 + 8 > this.a.length) { const a = new Float32Array(this.a.length * 2); a.set(this.a); this.a = a; }
    this.a.set([x, y, z, s, r / 255, g / 255, b / 255, turn], this.n * 8);
    this.n++;
  }
}
