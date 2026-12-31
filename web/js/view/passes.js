// What the 3D world (world3d.js) draws in one picture: PASSES, one after the
// other. Who has something new to draw adds a pass of its own there: a
// function of the Frame, which knows what is seen and from where, uses the
// programs, and counts. docs/world3d.md, "A picture, pass by pass".
import { EX, FAR_AT, KINDS, LEVELS, ORIGIN, inSight, look, rays, reachOf } from '../engine/seen.js';
import { hex } from '../engine/things.js';
import { ROCK_AT } from './shaders/ground.js';
import { NEARBY } from './film.js';
import { LAYERS } from './shadows.js';

export class Frame {
  // world: the World3D, ready; view: scenery.js's lens, from its cam, W by H pixels; riders: world3d.js's #riders.
  constructor(world, view, W, H, riders) {
    const { gl, cam, detail, plain, fewer, light, shadows } = world;
    Object.assign(this, { world, gl, view, cam, W, H, riders, plain, fewer, made: world.made, level: LEVELS[detail] });
    this.parts = [...world.parts.values()];
    // The shadows while the sun is out, and there is time for them; as it comes out they are drawn before they show (cast).
    this.cast = shadows && !plain && light.L.shine > 0;
    this.shaded = this.cast && light.L.shine > 0.02 ? 1 : 0;
    // The camera as drawn: heights EX times as big, above the sea.
    this.eye = [cam.x, cam.y, cam.z - cam.ground * (1 - EX)];
    this.from = { view, cam }; // who looks: in the sun's maps the sun
    // The pictures of the ground and the houses are read finer than the pixels drawn, as the screen's are finer: half way, as they would sparkle.
    this.fine = Math.min(1, Math.sqrt(W / world.c.width));
    this.sun = false;
    this.cut = null; // of what is drawn into the sun's maps only a part: [which, of how many, how many draws were cut so far]
    this.glass = null; // what the water mirrors, once it is drawn: uGlass (shaders/ground.js)
    // Triangles and draws: of the picture (tris), and into the sun's maps and the water's mirror (shade).
    this.tris = this.shade = this.draws = 0;
    for (const p of this.parts) look(p, view, cam);
  }

  // Counted: so many triangles in so many draws, of a kind.
  count([tris, draws = 1], kind) {
    if (this.sun) this.shade += tris; else this.tris += tris;
    this.draws += draws;
    if (kind && !this.sun) this.world.frame[kind] = (this.world.frame[kind] || 0) + tris;
  }

  // Of `n` things that are one draw those that go in this picture, [from, how many]: of all of them, but in the sun's maps the part of it
  // (cut). What does not divide goes in another part for each draw, so that no part gets it all.
  share(n) {
    if (!this.cut) return [0, n];
    const [i, of] = this.cut, k = this.cut[2]++ % of, from = Math.floor((n * i + k) / of);
    return [from, Math.floor((n * (i + 1) + k) / of) - from];
  }

  // A program ({p, u}: world3d.js's) for use, as who looks sees.
  use({ p, u }) {
    const { gl, made, world, from: { view, cam } } = this;
    gl.useProgram(p);
    gl.uniformMatrix4fv(u.uM, false, view.m);
    gl.uniform3f(u.uCam, cam.x, cam.y, cam.z);
    gl.uniform1f(u.uBase, cam.ground);
    if (u.uShade) world.shadows.tell(u);
    if (u.uMats) {
      gl.uniform1f(u.uPhotos, made.maps.ground ? 1 : 0);
      gl.uniform1f(u.uFine, this.fine);
      gl.uniform1fv(u['uMatAt[0]'], made.at.ground);
      gl.uniform1f(u.uRockAt, made.at.ground[ROCK_AT]);
      gl.uniform1fv(u['uFrontAt[0]'], made.at.fronts);
      gl.uniform3fv(u['uFields[0]'], world.fields);
      gl.uniform2f(u.uOrigin, Math.floor(cam.x / ORIGIN) * ORIGIN, Math.floor(cam.y / ORIGIN) * ORIGIN);
    }
    if (u.uGlass) gl.uniform4f(u.uGlass, ...(this.glass || [0, 0, 0, 0]));
    if (u.uKit) gl.uniform1f(u.uKits, made.maps.kit ? 1 : 0);
    if (u.uEye) gl.uniform2f(u.uEye, this.cam.x, this.cam.y);
    if (u.uLeaves) gl.uniform1fv(u['uSheetAt[0]'], made.at.sheets);
  }

  // As the sun sees it from cam, or the water (who: 'mirror'): what draws in there is of its maps; still: also what stands still.
  // Then as before.
  asSun(view, cam, still, draw, who = 'sun') {
    this.from = { view, cam };
    this.sun = true;
    if (still) for (const p of this.parts) look(p, view, cam, who);
    draw();
    this.from = { view: this.view, cam: this.cam };
    this.sun = false;
    for (const p of this.parts) p.far = p.seen.eye;
  }

  // The blocks in sight of a kind of mesh, from lo to hi m ahead. The far
  // ground of the piece under the rider alone: each piece's is all of it round
  // it (engine/scenery.js's build).
  meshes(kind, lo = 0, hi = Infinity, prog = null) {
    const { gl, world } = this;
    const relief = kind !== 'mark' && kind !== 'deco' && prog && world.parts.get(world.at)?.relief && world.relief;
    if (relief) relief.tell(prog, kind);
    for (const p of kind === 'far' ? [world.parts.get(world.at)] : this.parts) {
      gl.bindVertexArray(p.vao);
      for (const [first, count] of inSight(p, kind, lo, hi)) {
        const [from, n] = this.share(count / 3);
        if (!n) continue;
        gl.drawElements(gl.TRIANGLES, n * 3, gl.UNSIGNED_INT, (first + from * 3) * 4);
        this.count([n], kind);
      }
    }
    if (relief) relief.tell(prog, null);
  }

  // The riders, from `eye`; coarse: as the sun sees them, whose map has no room for more.
  // ghost: my best ride (session.js's haunted), else all others.
  // close: those so near the camera that they have a lens of their own (nearBy), and I as I see myself from the bike; else all others.
  // whole: of those only I as others see me, as far as I still show (world3d.js's #riders).
  cyclists({ u }, eye, coarse, ghost = false, close = false, whole = false) {
    const { gl, world } = this;
    for (const r of this.riders.filter(o => !!o.r.ghost === ghost && (coarse || o.close === close) && (!whole || o.whole > 0))) {
      const own = r.own && !coarse, body = world.body(r.look.woman, own && !whole ? 2 : r.fine && !coarse ? 1 : 0);
      gl.bindVertexArray(body);
      gl.uniform3f(u.uAt, ...r.at.map((v, i) => v - eye[i]));
      gl.uniformMatrix4fv(u['uBone[0]'], false, own ? r.own : r.bones);
      gl.uniform1f(u.uHeavy, r.look.heavy);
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

// Some more of the next picture of the clouds, which the sky and all that mirrors it look up; where the server has a photo of this sky, none.
function clouds({ world }) { if (world.made.maps.wide && !world.light.span) world.clouds.tick(world); }

// What the sun sees, into its maps (shadows.js): the riders and who moves in
// the first, what stands still in the others (bridges and walls too), its
// trees near by in the nearer. That goes over as many pictures as LAYERS says,
// a part of every draw in each (share), so that none has much more to do than the next.
function sunMaps(f) {
  const { world } = f, { mesh, rider } = world.casts || {};
  if (!f.cast) return;
  world.shadows.aim(world.light.L.sun);
  world.shadows.frame(f.cam, [...world.parts.keys()].join(), (k, v, c, part) => f.asSun(v, c, k > 0, () => {
    const actors = what => f.count(world.actors.draw(p => f.use(p), what));
    if (!k) { f.use(rider); f.cyclists(rider, [c.x, c.y, c.z], true); actors('moving'); return; }
    f.cut = [part, LAYERS[k].parts, 0];
    f.use(mesh);
    for (const kind of ['road', 'far', 'near', 'close', ...(k === 1 ? ['deco'] : [])]) f.meshes(kind);
    if (k === 1) world.fittings.draw(f, 'sun');
    world.forest.cast(f, k, world.light.L.sun);
    f.cut = null;
    if (k === 1 && !part) actors('near');
  }), !f.shaded, [...f.riders.filter(r => !r.r.ghost).map(r => r.at), ...world.actors.movers]);
}

// What the water mirrors, where one sees some and there is time for it: the land without its pictures, the trees and the sky.
function mirror(f) {
  const { gl, world, plain, level, view, cam, W, H } = f, { mirror: m, far } = world, z = m && !plain ? m.height(f.parts, view, cam) : null;
  if (z === null || !m.seen) return;
  const under = m.view(view, z);
  m.draw(Math.round(W * level.mirror), Math.round(H * level.mirror), () => f.asSun(under, cam, true, () => {
    f.use(far);
    gl.uniform1f(far.u.uLift, 0);
    gl.uniform1f(far.u.uSink, 4);
    // The houses as they are far off, and no roads, which lie flat.
    for (const kind of ['plain', 'near', 'far']) f.meshes(kind, 0, Infinity, far);
    gl.uniform1f(far.u.uSink, 0);
    world.forest.mirrored(f);
    sky(f);
  }, 'mirror'));
  f.glass = [1 / W, 1 / H, under.h, view.F / world.c.clientHeight];
}

// The relief of the mountains, of the piece whose far ground is drawn.
function relief({ world }) {
  const of = world.parts.get(world.at)?.relief;
  if (of && world.relief) world.relief.paint(of, world.light.L.sun, world.skyVao);
}

// The map of the ground the lawn stands on; and the lawn.
const grassy = ({ world, fewer }) => world.lawn && !fewer;
function lawnMap(f) { if (grassy(f)) f.world.lawn.draw(f); }
function lawn(f) { if (grassy(f)) f.world.lawn.grow(f); }

// What is drawn from now on is the picture, on the camera's film where there is one; and it comes to the screen (screen). Before NEARBY of
// its depth lies only what nearBy draws.
function clear({ gl, W, H, world }) {
  (world.film || world.upscale).begin(W, H);
  gl.depthRange(NEARBY, 1);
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
      // The far ground, which begins beyond the near, always as what is far off.
      const [from, to] = reachOf(kind, detail), least = kind === 'far' && lo ? 0 : Math.max(lo, from), most = kind === 'far' && !lo ? 0 : Math.min(hi, to);
      if (most <= least) continue;
      // The road over the ground and its lines over the road, the more the further off (liftOf); the lines are paint, that
      // the road shows through where it is worn; what is small a little in front of what it lies on (windows on their walls).
      const lift = kind === 'road' || kind === 'plain' ? 1 : kind === 'mark' ? 2 : 0;
      gl.uniform1f(prog.u.uLift, lift ? 0.07 + lift * 0.03 : 0);
      if (kind === 'deco') f.nearer(1, 3); else f.nearer(lift && lift + 1, 3 * lift);
      if (kind === 'mark') f.over(true, false);
      f.meshes(kind, least, most, prog);
      if (kind === 'mark') f.over(false);
    }
  }
  f.nearer(0);
}

// The houses' windows and doors, and what else there is much of.
function fittings(f) { f.world.fittings.draw(f, f.shaded); }

// What is flat on the road: the way of who explores, the patches under who stands there and under the riders.
function onRoad(f) {
  const { gl, world, plain } = f, use = p => f.use(p);
  f.over(true, false);
  f.nearer(3, 6);
  world.guide?.draw(f);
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

// Riders one sees the road through, there for so much: first how near they are, so that only their outside shows, then their colours over what is there.
function faint(f, there, ...which) {
  const { gl } = f, prog = f.world.rider[f.shaded];
  f.use(prog);
  gl.colorMask(false, false, false, false);
  f.cyclists(prog, f.eye, false, ...which);
  gl.colorMask(true, true, true, true);
  f.over(true, false);
  gl.blendColor(0, 0, 0, there);
  gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA);
  f.cyclists(prog, f.eye, false, ...which);
  f.over(false);
}

// My best ride.
function ghost(f) { if (f.riders.some(o => o.r.ghost)) faint(f, 0.42, true); }

// Who is so near the camera that the usual lens would cut a hole in them: before all else, through the same lens beginning nearer.
// Seen from my bike that is also I, with my arms and its bars, and the rest of me while the camera is on its way there.
function nearBy(f) {
  const { gl, world } = f, prog = world.rider[f.shaded];
  if (!f.riders.some(o => o.close)) return;
  gl.depthRange(0, NEARBY);
  f.from = { ...f.from, view: world.nearView };
  f.use(prog);
  f.cyclists(prog, f.eye, false, false, true);
  const me = f.riders.find(o => o.whole > 0);
  if (me) faint(f, me.whole, false, true, true);
}

// All of it to the screen: from the film, where there is one, and of more pixels where the screen has more (upscale.js).
function screen({ gl, W, H, world, view, fewer }) {
  gl.depthRange(0, 1);
  world.film?.end(view, world.light.L.sun, world.light.L.shine, fewer, world.upscale.under(W, H));
  world.upscale.end();
}

function life(f) { f.count(f.world.actors.draw(p => f.use(p), f.shaded), 'life'); }

// The word over the finish.
function banners(f) {
  f.over(true, false);
  f.count(f.world.letters.draw(p => f.use(p), f.shaded));
  f.over(false);
}

// Only where nothing is in front of it.
function sky(f) {
  const { gl, sun, world: { skyP: { p, u }, skyVao }, from: { view } } = f;
  gl.useProgram(p);
  gl.bindVertexArray(skyVao);
  // In the water there is nothing but sky where no land is.
  gl.uniform1f(u.uHorizon, sun ? -2 : 1 - (2 * view.horizon) / f.world.c.clientHeight);
  gl.uniformMatrix3fv(u.uRay, false, rays(view.m));
  gl.uniform2f(u.uGone, ...(f.world.clouds.gone || [0, 0]));
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  f.count([1]);
}

// The trees near by and the plants: before the ground, which is then not worked out where they hide it. A pixel their leaves cover in part
// is so in some of its samples, and what is behind comes in the others. Further off their pictures, after all that may hide them.
function trees(f) { f.world.forest.draw(f); }
function forest(f) { f.world.forest.pictures(f); }

// Whether any of the water the mirror is of shows, for the next pictures (view/mirror.js).
function water(f) { if (f.world.mirror && !f.plain) f.world.mirror.ask(f); }

// The signs, each standing across the road towards the riders as they come, lit as it faces; their edges over what is behind.
function signs(f) {
  const { gl, world, cam, view } = f, prog = world.sign;
  f.use(prog);
  f.over(true, true);
  gl.bindVertexArray(world.boardVao);
  for (const g of [...f.parts, ...(world.guide ? [world.guide] : [])].flatMap(p => p.signs)) {
    if (Math.abs(g.x - cam.x) > 400 || Math.abs(g.y - cam.y) > 400 || !view.project(g.x, g.y, g.z)) continue;
    if (!g.map) world.picture(g); else gl.bindTexture(gl.TEXTURE_2D, g.map);
    const ahead = [Math.sin(g.dir), Math.cos(g.dir)];
    gl.uniform3f(prog.u.uFace, -ahead[0], -ahead[1], 0);
    gl.uniform3f(prog.u.uBack, ...hex(g.board.back).map(v => v / 255));
    f.board(prog, [g.x, g.y, g.z * EX + g.size[2]], [ahead[1] * g.board.w, -ahead[0] * g.board.w, 0], [0, 0, g.board.h]);
  }
  f.over(false);
}

// In this order: what is whole and hides most first, so that nothing is drawn that it hides; then the sky where nothing is, what one
// sees through or has soft edges (the forest's pictures), who is near by, and all of it to the screen.
export const PASSES = [
  clouds, sunMaps, relief, mirror, lawnMap, clear, riders, life, trees, land, fittings, onRoad, lawn, water, banners,
  sky, forest, ghost, signs, nearBy, screen,
];
