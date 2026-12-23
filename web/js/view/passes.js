// What the 3D world (world3d.js) draws in one picture: PASSES, one after the
// other. Who has something new to draw adds a pass of its own there: a
// function of the Frame, which knows what is seen and from where, uses the
// programs, and counts. docs/world3d.md, "A picture, pass by pass".
import { EX, FAR_AT, KINDS, LEVELS, ORIGIN, PLANTS, TREES, inSight, look, rays, reachOf } from '../engine/scenery.js';
import { hex } from '../engine/things.js';

export class Frame {
  // world: the World3D, ready; view: scenery.js's lens, from its cam, W by H pixels; riders: world3d.js's #riders.
  constructor(world, view, W, H, riders) {
    const { gl, cam, detail, plain, light, shadows } = world;
    Object.assign(this, { world, gl, view, cam, W, H, riders, plain, made: world.made, level: LEVELS[detail] });
    this.parts = [...world.parts.values()];
    // The shadows while the sun is out, and there is time for them; as it comes out they are drawn before they show (cast).
    this.cast = shadows && !plain && light.L.shine > 0;
    this.shaded = this.cast && light.L.shine > 0.02 ? 1 : 0;
    // The camera as drawn: heights EX times as big, above the sea.
    this.eye = [cam.x, cam.y, cam.z - cam.ground * (1 - EX)];
    this.from = { view, cam }; // who looks: in the sun's maps the sun
    this.sun = false;
    // Triangles and draws: of the picture (tris), and into the sun's maps (shade).
    this.tris = this.shade = this.draws = 0;
    for (const p of this.parts) look(p, view, cam);
  }

  // Counted: so many triangles in so many draws, of a kind.
  count([tris, draws = 1], kind) {
    if (this.sun) this.shade += tris; else this.tris += tris;
    this.draws += draws;
    if (kind && !this.sun) this.world.frame[kind] = (this.world.frame[kind] || 0) + tris;
  }

  // A program ({p, u}: world3d.js's) for use, as who looks sees.
  use({ p, u }) {
    const { gl, made, plain, world, level, from: { view, cam } } = this;
    gl.useProgram(p);
    gl.uniformMatrix4fv(u.uM, false, view.m);
    gl.uniform3f(u.uCam, cam.x, cam.y, cam.z);
    gl.uniform1f(u.uBase, cam.ground);
    if (u.uShade) world.shadows.tell(u);
    if (u.uMats) {
      gl.uniform1f(u.uPhotos, made.has('ground') && !plain ? 1 : 0);
      gl.uniform1f(u.uFronted, made.has('fronts') && !plain ? 1 : 0);
      gl.uniform2f(u.uOrigin, Math.floor(cam.x / ORIGIN) * ORIGIN, Math.floor(cam.y / ORIGIN) * ORIGIN);
    }
    if (u.uKit) gl.uniform1f(u.uKits, made.has('kit') && !plain ? 1 : 0);
    if (u.uFar) {
      gl.uniform2f(u.uEye, this.cam.x, this.cam.y);
      gl.uniform1f(u.uNear, plain || !made.has('sheets') ? 0 : level.leaves);
      if (u.uSheets) gl.uniform1f(u.uSheets, made.has('sheets') && !plain ? 1 : 0);
    }
  }

  // As the sun sees it from cam: what draws in there is of its maps. Then as before.
  asSun(view, cam, draw) {
    this.from = { view, cam };
    this.sun = true;
    for (const p of this.parts) look(p, view, cam);
    draw();
    this.from = { view: this.view, cam: this.cam };
    this.sun = false;
    for (const p of this.parts) look(p, this.view, this.cam);
  }

  // The blocks in sight of a kind of mesh, from lo to hi m ahead. The far
  // ground of the piece under the rider alone: each piece's is all of it round
  // it (engine/scenery.js's build).
  meshes(kind, lo = 0, hi = Infinity) {
    const { gl, world } = this;
    for (const p of kind === 'far' ? [world.parts.get(world.at)] : this.parts) {
      gl.bindVertexArray(p.vao);
      for (const [first, count] of inSight(p, kind, lo, hi)) {
        gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, first * 4);
        this.count([count / 3], kind);
      }
    }
  }

  // The trees of these kinds, from lo to hi m off, in full (0) or plain (1): [[0 or 1, lo, hi]]; bare: uBare of a kind.
  trees({ u }, kinds, bare, ways) {
    const { gl } = this;
    for (const kind of kinds) for (const p of this.parts) for (const [plain, lo, hi] of ways) {
      const t = p.vaos[kind][plain];
      gl.uniform1f(u.uBare, bare(kind));
      gl.bindVertexArray(t.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, t.inst);
      for (const [first, count] of inSight(p, kind, lo, hi)) {
        gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 32, first * 32);
        gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 32, first * 32 + 16);
        gl.drawElementsInstanced(gl.TRIANGLES, t.n, t.type, 0, count);
        this.count([(count * t.n) / 3], kind);
      }
    }
  }

  // The leaves near, and the plants: of those kinds (world3d.js's #leafy).
  leaves({ u }, kinds) {
    const { gl, world, plain, made } = this;
    if (plain || !made.has('sheets')) return;
    for (const kind of kinds) {
      const l = world.leaf[kind];
      if (!l?.trees) continue;
      gl.uniform1f(u.uBare, 0);
      gl.uniform1f(u.uNear, l.near);
      gl.bindVertexArray(l.vao);
      gl.drawElementsInstanced(gl.TRIANGLES, l.n, l.type, 0, l.trees);
      this.count([(l.trees * l.n) / 3], kind);
    }
  }

  // The riders, from `eye`; coarse: as the sun sees them, whose map has no room for more.
  cyclists({ u }, eye, coarse) {
    const { gl, world } = this;
    for (const r of this.riders) {
      const body = world.riderVaos[r.look.woman ? 1 : 0][r.fine && !coarse ? 1 : 0];
      gl.bindVertexArray(body);
      gl.uniform3f(u.uAt, ...r.at.map((v, i) => v - eye[i]));
      gl.uniformMatrix4fv(u['uBone[0]'], false, r.bones);
      gl.uniform1f(u.uGirth, r.look.girth);
      gl.uniform1f(u.uGlasses, r.look.glasses ? 1 : 0);
      if (u['uPaint[0]']) {
        gl.uniform3fv(u['uPaint[0]'], r.look.paint);
        gl.uniform1f(u.uDesign, r.look.design);
        gl.uniform4fv(u.uCut, r.look.cut);
      }
      gl.drawElements(gl.TRIANGLES, body.n, body.type, 0);
      this.count([body.n / 3], 'riders');
    }
  }

  // A board (shaders/boards.js) at p, from its middle below to `side` and `up`.
  board({ u }, p, side, up) {
    const { gl } = this;
    gl.uniform3f(u.uAt, ...p.map((v, i) => v - this.eye[i]));
    gl.uniform3f(u.uSide, ...side);
    gl.uniform3f(u.uUp, ...up);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    this.count([2]);
  }

  // What is drawn from now on lies over what is there, by its alpha (on), and hides what comes later (write); off: as it is.
  over(on, write) {
    const { gl } = this;
    (on ? gl.enable : gl.disable).call(gl, gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(!on || write);
  }

  // Drawn a little nearer than it is, so it shows on what it lies on; none: as it is.
  nearer(a, b) {
    const { gl } = this;
    if (!a) { gl.disable(gl.POLYGON_OFFSET_FILL); return; }
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(-a, -b);
  }
}

// Of a kind of tree: 1 where it is bare, of which first the wood is drawn, and its twigs last (shaders/trees.js).
const boughs = f => kind => (f.world.bare.has(kind) ? 1 : 0);

// What the sun sees, into its maps (shadows.js): the riders and who moves in
// the first, what stands still in the others (bridges and walls too), its
// trees in full in the nearer, in as many parts as LAYERS says.
function sunMaps(f) {
  const { gl, world } = f, { mesh, tree, leaves, rider } = world.casts || {};
  if (!f.cast) return;
  world.shadows.aim(world.light.L.sun);
  world.shadows.frame(f.cam, [...world.parts.keys()].join(), (k, v, c, part) => f.asSun(v, c, () => {
    const actors = what => f.count(world.actors.draw(p => f.use(p), what));
    if (!k) { f.use(rider); f.cyclists(rider, [c.x, c.y, c.z], true); actors('moving'); return; }
    if (part < 2) {
      f.use(mesh);
      for (const kind of part ? ['near', 'close'] : ['road', 'far', ...(k === 1 ? ['deco'] : [])]) f.meshes(kind);
      if (part && k === 1) world.fittings.draw(f, 'sun');
      return;
    }
    f.use(tree);
    gl.uniform1f(tree.u.uFar, 1e6);
    if (k > 1) { f.trees(tree, TREES.filter((_, i) => i % 2 === part - 2), boughs(f), [[1, 0, Infinity]]); return; }
    f.trees(tree, TREES, boughs(f), [[0, 0, Infinity]]);
    f.use(leaves);
    gl.uniform1f(leaves.u.uFar, 1e6);
    f.leaves(leaves, TREES);
    actors('near');
  }), !f.shaded);
}

function clear({ gl, W, H, world }) {
  gl.viewport(0, 0, W, H);
  gl.clearColor(...world.light.haze, 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
}

// The ground, the roads and the houses: near by with their pictures and in
// the sun's shadow, from FAR_AT on without.
function land(f) {
  const { gl, world, shaded } = f, { detail } = world;
  for (const [prog, lo, hi] of [[world.mesh[shaded], 0, FAR_AT], [world.far, FAR_AT, Infinity]]) {
    f.use(prog);
    for (const kind of [...KINDS, 'deco']) {
      const [from, to] = reachOf(kind, detail), least = Math.max(lo, from), most = Math.min(hi, to);
      if (most <= least) continue;
      // The road over the ground and its lines over the road, the more the further off (liftOf); the lines are paint, that
      // the road shows through where it is worn; what is small a little in front of what it lies on (windows on their walls).
      const lift = kind === 'road' || kind === 'plain' ? 1 : kind === 'mark' ? 2 : 0;
      gl.uniform1f(prog.u.uLift, lift ? 0.07 + lift * 0.03 : 0);
      if (kind === 'deco') f.nearer(1, 3); else f.nearer(lift && lift + 1, 3 * lift);
      if (kind === 'mark') f.over(true, false);
      f.meshes(kind, least, most);
      if (kind === 'mark') f.over(false);
    }
  }
  f.nearer(0);
}

// The houses' windows and doors, and what else there is much of.
function fittings(f) { f.world.fittings.draw(f, f.shaded); }

// What is flat on the road: names and cheers, the patches under who stands there and under the riders.
function onRoad(f) {
  const { gl, world, plain, shaded } = f, use = p => f.use(p);
  f.over(true, false);
  f.nearer(3, 6);
  f.count(world.letters.draw(use, shaded, false));
  if (!plain) f.count([0, world.actors.feet(use)]);
  f.use(world.patch);
  gl.bindVertexArray(world.boardVao);
  for (const { at: [x, y, z], ahead: [a, b, c] } of f.riders) {
    f.board(world.patch, [x - a * 1.1, y - b * 1.1, z - c * 1.1 + 0.035], [b * 0.8, -a * 0.8, 0], [a * 2.3, b * 2.3, c * 2.3]);
  }
  f.nearer(0);
  f.over(false);
}

function riders(f) {
  const prog = f.world.rider[f.shaded];
  f.use(prog);
  f.cyclists(prog, f.eye);
}

function life(f) { f.count(f.world.actors.draw(p => f.use(p), f.shaded), 'life'); }

// The word over the finish.
function banners(f) {
  f.over(true, false);
  f.count(f.world.letters.draw(p => f.use(p), f.shaded, true));
  f.over(false);
}

// The trees' wood and lumps: those of a bare kind in a program of their own, that leaves their twigs out.
function trees(f) {
  const { gl, world, level, shaded } = f;
  for (const [prog, kinds] of [[world.tree[shaded], TREES.filter(k => !world.bare.has(k))], [world.bareTree?.[shaded], TREES.filter(k => world.bare.has(k))]]) {
    if (!prog || !kinds.length) continue;
    f.use(prog);
    gl.uniform1f(prog.u.uFar, level.trees);
    f.trees(prog, kinds, boughs(f), [[0, 0, level.full], [1, level.full, level.trees]]);
  }
}

// Only where nothing is in front of it.
function sky(f) {
  const { gl, world: { skyP: { p, u }, skyVao }, view, cam } = f;
  gl.useProgram(p);
  gl.bindVertexArray(skyVao);
  gl.uniform1f(u.uHorizon, 1 - (2 * view.horizon) / f.world.c.clientHeight);
  gl.uniformMatrix3fv(u.uRay, false, rays(view.m));
  gl.uniform2f(u.uEye, cam.x, cam.y);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  f.count([1]);
}

// The leaves and the plants, after all that is whole: a pixel they cover in part shows what is behind.
function leaves(f) {
  const { gl, world, level, shaded } = f, prog = world.leaves[shaded];
  f.use(prog);
  gl.uniform1f(prog.u.uFar, level.trees);
  gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
  f.leaves(prog, [...TREES, ...PLANTS]);
  gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
}

// The signs, each standing across the road towards the riders as they come, lit as it faces; their edges over what is behind.
function signs(f) {
  const { gl, world, cam, view } = f, prog = world.sign;
  f.use(prog);
  f.over(true, true);
  gl.bindVertexArray(world.boardVao);
  for (const g of f.parts.flatMap(p => p.signs)) {
    if (Math.abs(g.x - cam.x) > 400 || Math.abs(g.y - cam.y) > 400 || !view.project(g.x, g.y, g.z)) continue;
    if (!g.map) world.picture(g); else gl.bindTexture(gl.TEXTURE_2D, g.map);
    const ahead = [Math.sin(g.dir), Math.cos(g.dir)];
    gl.uniform3f(prog.u.uFace, -ahead[0], -ahead[1], 0);
    gl.uniform3f(prog.u.uBack, ...hex(g.board.back).map(v => v / 255));
    f.board(prog, [g.x, g.y, g.z * EX + g.size[2]], [ahead[1] * g.board.w, -ahead[0] * g.board.w, 0], [0, 0, g.board.h]);
  }
  f.over(false);
}

// The twigs of the bare crowns, over all of it.
function twigs(f) {
  const { gl, world, level, shaded } = f, prog = world.bareTree?.[shaded];
  if (!prog) return;
  f.use(prog);
  gl.uniform1f(prog.u.uFar, level.trees);
  f.over(true, false);
  f.trees(prog, TREES.filter(kind => world.bare.has(kind)), () => 2, [[0, 0, level.full], [1, level.full, level.trees]]);
  f.over(false);
}

// In this order: what is whole from near to far, then the sky where nothing is, then what one sees through.
export const PASSES = [sunMaps, clear, land, fittings, onRoad, riders, life, banners, trees, sky, leaves, signs, twigs];
