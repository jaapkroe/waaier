// The trees and the plants of the 3D world (world3d.js) on the GPU: which of
// them are drawn how (LEVELS). Near the camera each in all its leaves, further
// on the more of them left out the further off, the rest larger (grades), all looked
// for again as the camera goes; from `mid` on a picture of its kind, made here of those same models once their
// leaves are painted, two triangles each, the light on it as on them. All of it goes by
// how far off a tree is, over many metres, so nothing pops.
// docs/world3d.md, "Trees and plants".
import { FULL, LEVELS, PLANTS, STEP, THIN, TREES, TURN, grades, inSight, nearestFirst, within, woodsOf } from '../engine/seen.js';
import { indexed } from './indexed.js';
import { pause } from './programs.js';
import { FAR_DEPTH_FS, FAR_FS, FAR_VS, SHOT_FS, SHOT_VS, TREE_DEPTH_FS, TREE_FS, TREE_VS, VIEWS } from './shaders/trees.js';
import { OPEN, SUNLIT } from './shadows.js';
import { CORNER, boxOf, layersOf, leafLayer, model, ownOf } from './trees3d.js';

const CAST = 112; // m: so far off a tree still throws a shadow into the nearer of the sun's maps (shadows.js's LAYERS)
const SHOT = 192; // px: the picture of a kind far off, from one side
const [SHOTS, WAYS] = [12, 13]; // the texture units of those pictures: their colours, and which way they face
export const FOREST_UNITS = { uShots: SHOTS, uShotWays: WAYS };

export class Forest {
  // program(vs, fs): world3d.js's. shadows: whether there are any. still: the wind does not blow.
  constructor(gl, program, { detail, shadows, still }) {
    Object.assign(this, { gl, detail, shadows, level: LEVELS[detail], still, buffers: [], parts: new Map(), at: null, shots: null });
    this.found = { a: new Float32Array(0), n: 0 }; // for within, over and over
    const both = (vs, fs) => [program(vs, fs.replace(SUNLIT, OPEN)), ...(shadows ? [program(vs, fs)] : [])];
    this.tree = both(TREE_VS, TREE_FS);
    this.far = both(FAR_VS(TREES.length), FAR_FS);
    if (shadows) this.casts = { tree: program(TREE_VS, TREE_DEPTH_FS), far: program(FAR_VS(TREES.length), FAR_DEPTH_FS) };
    this.shot = program(SHOT_VS, SHOT_FS);
    // The trees near by, those with a model of each of THIN, and the plants: whichever are in reach and in sight now, all kinds in one
    // buffer; and all round, those that throw a shadow (cast). of: the kinds that have grown; reach: from how far off to how far, m.
    const list = (kinds, i, reach) => { const inst = gl.createBuffer(); this.buffers.push(inst); return { inst, kinds, i, reach, of: {} }; };
    this.trees = grades(this.level).map((reach, i) => list(TREES, i, reach));
    this.plants = list(PLANTS, 0, [0, this.level.plants]);
    this.casters = shadows ? list(TREES, 1, [0, CAST]) : null;
    this.near = [...this.trees, this.plants, ...(shadows ? [this.casters] : [])];
    this.quad = this.#upload(gl.ARRAY_BUFFER, new Float32Array([-1, 0, 1, 0, -1, 1, 1, 1]));
    this.boxes = {}; // of each kind of tree that has grown its box (boxOf)
    this.sheets = new Set(); // the layers of the pictures of their leaves and barks
    this.grown = Promise.resolve();
  }

  #upload(target, data) {
    const { gl } = this, b = gl.createBuffer();
    gl.bindBuffer(target, b);
    gl.bufferData(target, data, gl.STATIC_DRAW);
    this.buffers.push(b);
    return b;
  }

  // The models of these kinds, those there are not yet, the page free in between. bare: the kinds without leaves now.
  grow(kinds, bare) {
    this.bare = new Set(bare);
    return (this.grown = this.grown.then(async () => {
      for (const kind of kinds) if (!this.boxes[kind]) {
        await pause();
        this.#model(kind);
      }
    }));
  }

  // A kind's, of each of THIN, or a plant's one, for each of those near it is in.
  #model(kind) {
    const { gl } = this;
    gl.bindVertexArray(null);
    const models = (PLANTS.includes(kind) ? [0] : [...THIN.keys()]).map(level => {
      const corners = model(kind, level, this.detail, this.bare.has(kind)), { data, idx } = indexed(corners, CORNER);
      if (!level) this.boxes[kind] = boxOf(corners);
      layersOf(corners, this.sheets);
      return { shape: this.#upload(gl.ARRAY_BUFFER, data), numbers: this.#upload(gl.ELEMENT_ARRAY_BUFFER, idx), n: idx.length,
        type: idx.BYTES_PER_ELEMENT > 2 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT };
    });
    for (const l of this.near) if (l.kinds.includes(kind)) l.of[kind] = { vao: this.#array(models[l.i], l.inst), first: 0, count: 0 };
    gl.bindVertexArray(null);
  }

  // What a tree's vertex array reads: its model's corners (TREE_VS), and the trees.
  #array({ shape, numbers, n, type }, inst) {
    const { gl } = this, vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, numbers);
    gl.bindBuffer(gl.ARRAY_BUFFER, shape);
    [0, 1, 4, 5, 6].forEach((a, i) => { gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 4, gl.FLOAT, false, CORNER * 4, i * 16); });
    this.#each(inst, 0);
    for (const a of [2, 3]) { gl.enableVertexAttribArray(a); gl.vertexAttribDivisor(a, 1); }
    return Object.assign(vao, { n, type });
  }

  // From the first of the trees in `inst` on.
  #each(inst, first) {
    const { gl } = this;
    gl.bindBuffer(gl.ARRAY_BUFFER, inst);
    for (const a of [2, 3]) gl.vertexAttribPointer(a, 4, gl.FLOAT, false, 32, first * 32 + (a - 2) * 16);
  }

  // A piece of the world, by its number: {trees, runs, groves, ...} (scenery.js's build); and gone again.
  add(k, p) {
    const { gl } = this, inst = gl.createBuffer(), vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, inst);
    gl.bufferData(gl.ARRAY_BUFFER, woodsOf(p), gl.STATIC_DRAW);
    for (const a of [2, 3]) { gl.enableVertexAttribArray(a); gl.vertexAttribDivisor(a, 1); }
    gl.bindVertexArray(null);
    this.parts.set(k, { p, inst, vao });
    this.at = null;
    const kinds = TREES.filter(kind => p.trees[kind].length);
    if (this.shots && kinds.some(kind => !this.shots.kinds.includes(kind))) this.#forget();
  }

  drop(k) {
    const { gl } = this, { inst, vao } = this.parts.get(k) || {};
    if (inst) { gl.deleteBuffer(inst); gl.deleteVertexArray(vao); }
    this.parts.delete(k);
    this.at = null;
  }

  #forget() {
    for (const t of this.shots?.maps || []) this.gl.deleteTexture(t);
    this.shots = null;
  }

  // The leaves have come, or others: their pictures again.
  come() { this.#forget(); this.at = null; }

  // Before a picture: from cam, which sees `half` rad to each side; layers: of the leaves' pictures (pictures.js's at). Who is
  // near, again as the camera goes or turns; and the pictures of the kinds far off.
  frame(cam, half, layers) {
    const { at } = this;
    if (!this.shots) this.#shoot(layers);
    const turned = at ? Math.abs(((cam.yaw - at.yaw + 3 * Math.PI) % (2 * Math.PI)) - Math.PI) : 9;
    if (at && at.half >= half && turned < TURN && Math.hypot(cam.x - at.x, cam.y - at.y) < STEP) return;
    this.at = { x: cam.x, y: cam.y, yaw: cam.yaw, half: half + 0.05 };
    for (const l of [...this.trees, this.plants]) this.#find(l, cam);
  }

  // Who is in reach of cam in one level (this.near's): in sight, the nearest first; of those that throw a shadow all round.
  #find(l, cam) {
    const { gl } = this, all = l === this.casters, [from, to] = l.reach, out = this.found;
    out.n = 0;
    for (const kind of l.kinds) {
      const o = l.of[kind];
      if (!o) continue;
      o.first = out.n / 8;
      if (to > from) for (const { p } of this.parts.values()) within(p, kind, cam, to + STEP, out, all ? Math.PI : this.at.half, from - STEP);
      if (!all) nearestFirst(out, o.first * 8, cam);
      o.count = out.n / 8 - o.first;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, l.inst);
    gl.bufferData(gl.ARRAY_BUFFER, out.a.subarray(0, out.n), gl.DYNAMIC_DRAW);
  }

  // The picture of each kind there is, from VIEWS sides, of as much of its model as shows where that picture takes over.
  #shoot(layers) {
    const { gl } = this, kinds = TREES.filter(kind => [...this.parts.values()].some(({ p }) => p.trees[kind].length));
    this.uKind = new Float32Array(TREES.length * 4).fill(-1);
    this.uPlain = new Float32Array(TREES.length * 2);
    TREES.forEach((kind, k) => {
      if (this.boxes[kind]) this.uKind.set([...this.boxes[kind], kinds.indexOf(kind)], k * 4);
      this.uPlain.set([leafLayer(kind, this.bare.has(kind)), ownOf(kind)], k * 2);
    });
    const W = SHOT * 4, H = (SHOT * VIEWS) / 4, maps = [SHOTS, WAYS].map(unit => {
      const t = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
      gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 5, gl.RGBA8, W, H, Math.max(1, kinds.length));
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      for (const wrap of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, wrap, gl.CLAMP_TO_EDGE);
      return t;
    });
    this.shots = { kinds, maps };
    const to = gl.createFramebuffer(), deep = gl.createRenderbuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, to);
    gl.bindRenderbuffer(gl.RENDERBUFFER, deep);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, W, H);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, deep);
    const { p, u } = this.shot, { near, mid } = this.level, much = Math.max(THIN.at(-1), Math.min(1, (FULL * near) / mid));
    gl.useProgram(p);
    gl.uniform1fv(u['uSheetAt[0]'], layers);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    kinds.forEach((kind, layer) => {
      maps.forEach((map, i) => gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, map, 0, layer));
      gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
      gl.viewport(0, 0, W, H);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniform3f(u.uBox, ...this.boxes[kind]);
      gl.uniform1f(u.uTall, 14);
      gl.uniform3f(u.uMany, much, much, much);
      const v = this.trees[0].of[kind].vao;
      gl.bindVertexArray(v);
      // Its trees are not read, but must be there.
      this.#each(this.quad, 0);
      for (let k = 0; k < VIEWS; k++) {
        const a = (k / VIEWS) * 2 * Math.PI;
        gl.viewport((k % 4) * SHOT, Math.floor(k / 4) * SHOT, SHOT, SHOT);
        gl.uniform2f(u.uSide, Math.cos(a), Math.sin(a));
        gl.drawElements(gl.TRIANGLES, v.n, v.type, 0);
      }
    });
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    maps.forEach((map, i) => { gl.activeTexture(gl.TEXTURE0 + [SHOTS, WAYS][i]); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); });
    gl.activeTexture(gl.TEXTURE0);
    gl.deleteRenderbuffer(deep);
    gl.deleteFramebuffer(to);
  }

  // Of those near one level (this.near's), with the program in use: each kind's one draw.
  #some(f, l, { u }) {
    const { gl } = this;
    for (const kind of l.kinds) {
      const { vao, first, count } = l.of[kind] || {};
      const [from, n] = f.share(count || 0);
      if (!n) continue;
      gl.bindVertexArray(vao);
      this.#each(l.inst, first + from);
      gl.uniform1f(u.uOwn, ownOf(kind));
      gl.drawElementsInstanced(gl.TRIANGLES, vao.n, vao.type, 0, n);
      f.count([(n * vao.n) / 3], kind);
    }
  }

  #all(f, { u }, hi) {
    const { gl } = this;
    gl.uniform4fv(u['uKind[0]'], this.uKind);
    if (u['uPlain[0]']) gl.uniform2fv(u['uPlain[0]'], this.uPlain);
    for (const { p, inst, vao } of this.parts.values()) {
      gl.bindVertexArray(vao);
      for (const [first, count] of inSight(p, 'trees', 0, hi)) {
        const [from, n] = f.share(count);
        if (!n) continue;
        this.#each(inst, first + from);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
        f.count([2 * n], 'trees');
      }
    }
  }

  // How far the trees near by go, before their pictures: less while pictures come late, but not all at once.
  #less(f) {
    const to = f.plain ? Math.min(30, this.level.mid) : this.level.mid, now = performance.now(), dt = Math.min(0.1, (now - (this.then ?? now)) / 1000);
    this.then = now;
    this.goes = this.goes === undefined ? to : Math.max(to, this.goes - 40 * dt, Math.min(this.goes + 40 * dt, to));
    return this.goes;
  }

  // Into the picture: those near by and the plants, the nearest first. f: passes.js's Frame.
  draw(f) {
    const { gl, level, plants } = this, tree = this.tree[f.shaded], me = f.riders.find(r => r.r.me)?.at, M = this.#less(f);
    f.use(tree);
    // My middle, from the camera; not seen: a little ahead of it.
    const at = me ? [me[0], me[1], me[2] + 1.1].map((v, i) => v - f.eye[i]) : [Math.sin(f.cam.yaw) * 7, Math.cos(f.cam.yaw) * 7, -1.4];
    gl.uniform3f(tree.u.uMe, ...at);
    gl.uniform2f(tree.u.uWind, ...(this.still || f.plain ? [0, 0] : f.world.light.blow));
    gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    gl.uniform1f(tree.u.uGrow, 0);
    gl.uniform4f(tree.u.uToward, 0, 0, 0, 0);
    for (const l of this.trees) {
      const [from, to] = l.reach, end = l === this.trees.at(-1) ? M * 1.2 : to;
      if (from >= Math.min(M, to)) continue;
      gl.uniform3f(tree.u.uReach, from, end, M);
      gl.uniform3f(tree.u.uMany, FULL * level.near, THIN.at(-1), THIN[l.i]);
      this.#some(f, l, tree);
    }
    if (level.plants && !f.fewer) {
      gl.uniform1f(tree.u.uGrow, 1);
      gl.uniform3f(tree.u.uReach, 0, level.plants, level.plants);
      gl.uniform3f(tree.u.uMany, 1, 1, 1);
      this.#some(f, plants, tree);
    }
    gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
  }

  // And the pictures of those further off, after draw.
  pictures(f) {
    const { gl, level } = this, far = this.far[f.shaded];
    f.use(far);
    gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    gl.uniform2f(far.u.uReach, this.goes, 0);
    gl.uniform1f(far.u.uFar, level.trees);
    gl.uniform4f(far.u.uToward, 0, 0, 0, 0);
    this.#all(f, far, level.trees);
    gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
  }

  // Upside down in the water: all of them as their pictures, that need no more there.
  mirrored(f) {
    const { gl, level } = this, far = this.far[0];
    f.use(far);
    gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    gl.uniform2f(far.u.uReach, 0, 0);
    gl.uniform1f(far.u.uFar, level.trees);
    gl.uniform4f(far.u.uToward, 0, 0, 0, 0);
    this.#all(f, far, level.trees);
    gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
  }

  // Into the sun's maps, layer k: those near by, or all of them as their pictures, turned to the sun. Who is near by is looked for with
  // the first part (passes.js's cut) and stays so for the others, so that none is missed or drawn twice.
  cast(f, k, sun) {
    const { gl } = this, prog = k === 1 ? this.casts.tree : this.casts.far;
    f.use(prog);
    if (k === 1) {
      if (!f.cut[0]) this.#find(this.casters, f.world.cam);
      gl.uniform3f(prog.u.uReach, 0, 1e6, 1e9);
      gl.uniform3f(prog.u.uMany, 1, THIN[1], THIN[1]);
      gl.uniform4f(prog.u.uToward, ...sun, 1);
      gl.uniform1f(prog.u.uGrow, 0);
      gl.uniform2f(prog.u.uWind, 0, 0);
      gl.uniform3f(prog.u.uMe, 0, 0, 0);
      this.#some(f, this.casters, prog);
      return;
    }
    gl.uniform2f(prog.u.uReach, 0, 0);
    gl.uniform1f(prog.u.uFar, 1e6);
    gl.uniform4f(prog.u.uToward, ...sun, 1);
    this.#all(f, prog, Infinity);
  }

  close() {
    const { gl } = this;
    for (const k of [...this.parts.keys()]) this.drop(k);
    for (const b of this.buffers) gl.deleteBuffer(b);
    this.#forget();
  }
}
