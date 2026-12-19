// The world along a route in 3D: the ground, the road, houses
// and trees as triangles on the GPU (WebGL2), built once by a worker at the
// start (engine/scenery.js), or a long route's a piece at a time as the
// rider goes, and from then on only drawn; the riders, the
// signs and the names over it on the drawn world's own canvas. While it
// builds, and where it cannot (no WebGL2, the GPU gone), the drawn world
// goes on: `ready` and `failed` say which, and `progress` how far it is.
//
// Cheap on purpose, for a phone on a trainer for an hour: a few dozen draws
// a frame, no light worked out per frame (it is in the colours), what is out
// of sight left out by the block, and nothing drawn at all while nothing moves.
// The season, the time of day and the weather (engine/sky.js) are in the
// colours too, and in a few numbers set once: the sky, the haze, how far
// one sees, the colour of the light.
import { country } from '../engine/looks.js';
import { turn } from '../engine/route.js';
import { BACK, EX, Grid, KINDS, Pace, TREES, camera, drawnWith, firstTime, half, heldAt, hidden, lens, placer, room, sight } from '../engine/scenery.js';
import { lightOf, shade } from '../engine/sky.js';
import { store } from '../store.js';
import { pieces, served } from '../worlds.js';
import { cyclist, rain, tag } from './world.js';

// The routes of routes.json that have a world (web/worlds/<id>.bin).
const WORLDS = new Set(['alpe', 'ballon', 'mook', 'nijmegen', 'zeeland', 'zevenheuvelen', 'nk2026', 'cauberg', 'posbank', 'kwaremont', 'huy', 'ventoux',
  'arenberg', 'angliru', 'calobra', 'stelvio', 'strade', 'furka', 'lavaux', 'schauinsland', 'mosel', 'vrsic', 'bled', 'glockner', 'kitzhorn',
  'patios', 'chinesa', 'chapman', 'kigali', 'azami', 'japancup', 'willunga', 'crown', 'hawkhill', 'montroyal']);
// A route of one's own has the world the server baked for it, once it is
// there (worlds.js): 'gpx:' and its key.
export const worldOf = (id, route) => (WORLDS.has(id) ? id : id === 'gpx' ? served(route) : null);
// The pieces of a world, [{from, to, url}]: one of ours is one; of one the
// server still bakes, those not baked yet have no url.
const piecesOf = (id, route) => (id.startsWith('gpx:') ? pieces(id.slice(4), route)
  : [{ from: 0, to: Infinity, url: new URL(`../../worlds/${id}.bin`, import.meta.url).href }]);

// How sharp: pixels to a CSS pixel, at most the screen's own. Below 1 for a
// weak GPU; while frames are slow it goes coarser by itself (Pace).
export const SCALES = [0.5, 0.75, 1, 1.5, 2, 3];
const SHARP = 2; // unless chosen: the screen's own, up to this many
// How much is drawn (engine/things.js's DETAIL): 0 low, 1 normal, 2 high.
export const detail3d = () => { const d = store.get('detail3d'); return d === 0 || d === 2 ? d : 1; };
// m: groves nearer than FULL have their trees in full; none beyond FAR, they shrink away before.
const TREES_AT = [{ full: 150, far: 900 }, { full: 200, far: 1000 }, { full: 330, far: 1300 }];
const SUMMER = { season: 'summer', time: 'day', weather: 'clear', lat: 52 };

// The colour of the light, and less colour under a grey sky.
const LIT = 'vec3 lit(vec3 c) { float y = dot(c, vec3(0.3, 0.59, 0.11)); return (vec3(y) + (c - y) * uSat) * uTint; }';

const MESH_VS = `#version 300 es
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec4 aCol;
uniform mat4 uM;
uniform vec3 uCam;
uniform float uBase;
uniform float uLift;
uniform vec3 uHaze;
uniform float uFog;
uniform vec3 uTint;
uniform float uSat;
out vec3 vCol;
${LIT}
void main() {
  vec3 p = vec3(aPos.xy - uCam.xy, uBase + (aPos.z - uBase) * ${EX.toFixed(3)} - uCam.z);
  float d = length(p);
  p.z += uLift * (1.0 + d * 0.004);
  gl_Position = uM * vec4(p, 1.0);
  vCol = mix(lit(aCol.rgb), uHaze, 1.0 - exp(-d / uFog));
}`;

const TREE_VS = `#version 300 es
layout(location = 0) in vec4 aPos;
layout(location = 2) in vec4 aAt;
layout(location = 3) in vec4 aLeaf;
uniform mat4 uM;
uniform vec3 uCam;
uniform float uBase;
uniform vec3 uHaze;
uniform float uFog;
uniform float uFar;
uniform vec3 uTint;
uniform float uSat;
uniform mediump float uBare; // as TREE_FS has it
out vec3 vCol;
out float vLeaf;
${LIT}
void main() {
  vec3 b = vec3(aAt.xy - uCam.xy, uBase + (aAt.z - uBase) * ${EX.toFixed(3)} - uCam.z);
  float d = length(b);
  float s = aAt.w * smoothstep(uFar, uFar * 0.7, d);
  // Each tree turned its own way.
  float c = cos(aLeaf.w), n = sin(aLeaf.w);
  vec3 q = vec3(c * aPos.x - n * aPos.y, n * aPos.x + c * aPos.y, aPos.z);
  gl_Position = s > 0.05 ? uM * vec4(b + q * s, 1.0) : vec4(0.0, 0.0, -2.0, 1.0);
  // The leaves (light over 0), or the bark: brown, a birch's white, a pine's orange.
  float t = -aPos.w;
  // A bare crown's twigs (uBare 2, TREE_FS) of one light all over: no faces to be seen in the haze.
  vec3 col = aPos.w > 0.0 ? aLeaf.rgb * (uBare > 1.5 ? 0.75 : aPos.w)
    : t > 4.0 ? vec3(0.6, 0.38, 0.25) * (t - 4.0) : t > 2.0 ? vec3(0.86, 0.85, 0.8) * (t - 2.0) : vec3(0.36, 0.29, 0.23) * t;
  vCol = mix(lit(col), uHaze, 1.0 - exp(-d / uFog));
  vLeaf = aPos.w > 0.0 ? 1.0 : 0.0;
}`;

const FLAT_FS = `#version 300 es
precision mediump float;
in vec3 vCol;
out vec4 o;
void main() { o = vec4(vCol, 1.0); }`;

// A bare tree's crown, in winter, is a haze of twigs that what lies behind
// shows through: drawn last, over the sky, a little of its colour over what
// is there (TWIGS), as often as the crown's faces lie over each other, so
// thicker where its lumps meet. Not a pattern of the screen's pixels, which
// lines up from crown to crown, the more so at a lower sharpness. uBare: 0
// the whole tree; 1 but its twigs; 2 only those.
const TWIGS = 0.35;
const TREE_FS = `#version 300 es
precision mediump float;
in vec3 vCol;
in float vLeaf;
uniform float uBare;
out vec4 o;
void main() {
  if (uBare > 0.5 && (vLeaf > 0.5) == (uBare < 1.5)) discard;
  o = vec4(vCol, uBare > 1.5 ? ${TWIGS.toFixed(2)} : 1.0);
}`;

// The sky: one triangle over the whole screen, behind all else, drawn last
// so only what nothing covers is coloured.
const SKY_VS = `#version 300 es
layout(location = 0) in vec2 aXY;
out float vY;
void main() { gl_Position = vec4(aXY, 1.0, 1.0); vY = aXY.y; }`;
const SKY_FS = `#version 300 es
precision mediump float;
in float vY;
uniform float uHorizon;
uniform vec3 uTop;
uniform vec3 uLow;
uniform vec3 uHaze;
out vec4 o;
void main() {
  float t = clamp((vY - uHorizon) / max(0.05, 1.0 - uHorizon), 0.0, 1.0);
  o = vec4(vY < uHorizon ? uHaze : mix(uLow, uTop, sqrt(t)), 1.0);
}`;

export class World3D {
  // overlay: the drawn World, whose canvas the riders go on. id: worldOf's.
  // sky: the season, time and weather (engine/sky.js's skyOf); none: a
  // summer's day. lines: those across the road (engine/lines.js). Nothing is
  // built until go(d) says where the rider is.
  constructor(overlay, id, route, sky = null, lines = []) {
    this.ov = overlay;
    this.route = route;
    this.lines = lines;
    this.sky = sky || { ...SUMMER, lat: route?.lat?.[0] ?? 52 };
    this.L = lightOf(this.sky);
    this.time = 0;
    this.ready = false;
    this.failed = '';
    this.cam = null;
    this.pedal = new Map();
    this.drawn = '';
    this.went = 0; // when the last picture was drawn, while it moves
    this.pace = null;
    this.frame = { tris: 0, draws: 0, gpu: null, drew: false };
    this.built = null;
    // Its pieces, [{from, to, url}] in m along the route (one of ours is one
    // piece), and those built, by number, each its meshes on the GPU: those
    // under the rider, the next and the one before at most (engine/scenery.js's
    // heldAt), so a long route's world takes no more memory than four pieces.
    // One is built at a time (job: {i, worker}); at: the piece under the
    // rider, whose world is drawn there. Of a world the server still bakes
    // they come as it bakes them; waiting: one under the rider is not baked
    // yet. first: of a world in pieces, where the route first came by each
    // of its points (firstTime).
    this.id = id;
    this.pieces = piecesOf(id, route);
    this.first = null;
    this.waiting = !this.pieces[0]?.url;
    this.parts = new Map();
    this.job = null;
    this.at = -1;
    this.shared = []; // the buffers all pieces draw with: the trees' models, the sky
    this.detail = detail3d();
    // How far the build is: its stage, and how far of all as it began (at)
    // and once it is done (to), 0..1; since when (t).
    this.progress = { stage: 'fetch', at: 0, to: 0.22, t: performance.now() };
    this.c = document.createElement('canvas');
    this.c.className = 'world3d';
    this.c.setAttribute('aria-hidden', 'true');
    this.c.hidden = true;
    overlay.c.before(this.c);
    const gl = (this.gl = this.c.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'low-power', preserveDrawingBuffer: false }));
    if (!gl) { this.failed = 'webgl2'; return; }
    if (!this.pieces.length) this.failed = 'no world';
    this.c.addEventListener('webglcontextlost', () => { this.failed = 'lost'; this.ready = false; });
  }

  // Where the rider is, d m along as ridden (route.js's place): the pieces
  // heldAt says are built, those under the rider first, then the next one
  // ahead, then the one behind, if it is not there (a loop's start, a
  // jump): its far ground lies under theirs. The rest is let go. A piece not
  // baked yet waits. Ready while those under the rider are built. Each
  // frame, built or not.
  go(d) {
    if (this.failed || !this.gl) return;
    const more = this.id.startsWith('gpx:') && piecesOf(this.id, this.route);
    if (more?.length) this.pieces = more;
    if (this.pieces.length > 1) this.first ||= firstTime(this.route);
    const { at, own, want } = heldAt(this.pieces, this.route, d, this.first);
    for (const k of [...this.parts.keys()]) if (!want.includes(k)) this.#drop(k);
    if (this.job && !want.includes(this.job.i)) { this.job.worker.terminate(); this.job = null; }
    const next = want.find(k => !this.parts.has(k) && this.pieces[k].url);
    if (!this.job && next !== undefined) this.#build(next);
    this.at = at;
    this.waiting = !this.pieces[at].url || !this.pieces[own].url;
    this.ready = this.parts.has(at) && this.parts.has(own);
    this.c.hidden = !this.ready;
  }

  #build(k) {
    const p = this.pieces[k], worker = new Worker(new URL('./scenery-worker.js', import.meta.url), { type: 'module' });
    const job = (this.job = { i: k, worker });
    this.progress = { stage: 'fetch', at: 0, to: 0.22, t: performance.now() };
    worker.onmessage = e => {
      if (this.job !== job) return;
      if (e.data.progress) { this.progress = { ...e.data.progress, t: performance.now() }; return; }
      worker.terminate();
      this.job = null;
      this.#take(k, e.data);
    };
    worker.onerror = e => { if (this.job === job) this.failed = e.message || 'worker'; };
    // A piece of many draws its own stretch (engine/scenery.js's nearestD), its far ground under the
    // near ground of those drawn with it (drawnWith).
    const many = this.pieces.length > 1, held = many && drawnWith(this.pieces, this.route, k, this.first).map(j => [this.pieces[j].from, this.pieces[j].to]);
    const { route, detail, sky, lines } = this;
    worker.postMessage({ url: p.url, route, detail, sky, lines, span: many ? [p.from, p.to] : undefined, held: many ? held : undefined });
  }

  // The sharpness chosen, and the one drawn: that, or coarser while the
  // frames are slow.
  get chosen() {
    const most = Math.max(1, devicePixelRatio || 1);
    return Math.min(most, store.get('scale3d') || SHARP);
  }

  get scale() {
    const c = this.chosen;
    if (this.pace?.top !== c) this.pace = new Pace([...SCALES.filter(s => s < c), c]);
    return this.pace.scale;
  }

  get coarser() { return this.scale < this.chosen; }

  // The next sharpness, round: the meter's tap.
  sharper() {
    const most = Math.max(1, devicePixelRatio || 1);
    const steps = [...new Set([...SCALES.filter(s => s < most), most])];
    const now = steps.findIndex(s => s >= this.chosen - 0.01);
    store.set('scale3d', steps[(now + 1) % steps.length]);
    this.drawn = '';
  }

  close() {
    this.job?.worker.terminate();
    this.job = null;
    const gl = this.gl;
    if (gl && !gl.isContextLost()) {
      for (const k of [...this.parts.keys()]) this.#drop(k);
      for (const b of this.shared) gl.deleteBuffer(b);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
    this.parts.clear();
    this.c.remove();
    this.ready = false;
  }

  #take(k, m) {
    if (m.error) { this.failed = m.error; return; }
    if (this.failed) return;
    try {
      this.parts.set(k, this.#upload(m));
    } catch (e) {
      this.failed = String(e?.message || e);
      return;
    }
    // All pieces in one frame: the route's first point (docs/world3d.md, "A world in pieces").
    if (!this.place) {
      this.place = placer(this.route, m.lat0, m.lon0);
      Object.assign(this, { lane: m.lane, fog: m.fog, land: m.land, by: m.by, bare: new Set(m.bare) });
    }
    this.built = m.stats;
  }

  // A piece let go: its meshes off the GPU.
  #drop(k) {
    const p = this.parts.get(k), gl = this.gl;
    this.parts.delete(k);
    if (!p || gl.isContextLost()) return;
    for (const b of p.buffers) gl.deleteBuffer(b);
    for (const v of p.vaos) gl.deleteVertexArray(v);
  }

  #program(vs, fs) {
    const gl = this.gl;
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {};
    for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i--;) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); }
    return { p, u };
  }

  // What every piece draws with, once: the programs, the sky, each kind of
  // tree's models (in full, and plain), as the light and the season have them.
  #setup(m) {
    const gl = this.gl;
    const buffer = data => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); this.shared.push(b); return b; };
    this.mesh = this.#program(MESH_VS, FLAT_FS);
    this.tree = this.#program(TREE_VS, TREE_FS);
    this.skyP = this.#program(SKY_VS, SKY_FS);
    const lit = shade(this.L), bare = new Set(m.bare);
    this.models = Object.fromEntries(TREES.map(kind => [kind, [false, true].map(far => {
      const shape = model(kind, far, this.detail, lit, bare.has(kind));
      return { shape: buffer(shape), n: shape.length / 4, far };
    })]));
    this.skyVao = gl.createVertexArray();
    gl.bindVertexArray(this.skyVao);
    buffer(new Float32Array([-1, -1, 3, -1, -1, 3]));
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    this.timer = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    this.queries = [];
  }

  // A piece's meshes onto the GPU: {vao, buffers, vaos, runs, boxes, ...}.
  #upload(m) {
    const gl = this.gl;
    if (!this.mesh) this.#setup(m);
    const buffers = [], vaos = [];
    const buffer = (target, data) => { const b = gl.createBuffer(); gl.bindBuffer(target, b); gl.bufferData(target, data, gl.STATIC_DRAW); buffers.push(b); return b; };
    const array = () => { const v = gl.createVertexArray(); vaos.push(v); gl.bindVertexArray(v); return v; };
    // The ground, the road, the houses: all in one.
    const vao = array();
    buffer(gl.ARRAY_BUFFER, m.pos);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    buffer(gl.ARRAY_BUFFER, m.col);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.UNSIGNED_BYTE, true, 0, 0);
    buffer(gl.ELEMENT_ARRAY_BUFFER, m.idx);
    // Trees: one model each, as many times as there are trees.
    const trees = {};
    for (const kind of TREES) {
      const inst = buffer(gl.ARRAY_BUFFER, m.trees[kind].length ? m.trees[kind] : new Float32Array(8));
      // In full, and plain: the same trees, each with its own model.
      trees[kind] = this.models[kind].map(({ shape, n, far }) => {
        const v = array();
        gl.bindBuffer(gl.ARRAY_BUFFER, shape);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, inst);
        for (const a of [2, 3]) { gl.enableVertexAttribArray(a); gl.vertexAttribDivisor(a, 1); }
        return { vao: v, inst, n, far };
      });
    }
    gl.bindVertexArray(null);
    return {
      vao, buffers, vaos, trees, runs: m.runs, boxes: m.boxes, near: new Float32Array(m.boxes.length / 6), groves: m.groves,
      groveNear: new Float32Array(m.groves.length / 6), decos: m.decos, decoNear: new Float32Array(m.decos.length / 6), decoFar: m.decoFar,
      ground: new Grid(m.ground, m.ground.data), signs: m.signs,
    };
  }

  // s: as World's: {route, d, dt, eye, riders, wider}
  draw(s) {
    if (!this.ready) return;
    const t0 = performance.now();
    const w = this.c.clientWidth, h = this.c.clientHeight;
    if (!w || !h) return;
    // The part of the screen the numbers leave free: the picture is made
    // for that, and goes on under them.
    const fr = s.frame && s.frame.w > 40 && s.frame.h > 40 ? s.frame : { x: 0, y: 0, w, h };
    this.cam = camera(this.place, s.d, (s.eye || 0) + this.lane, this.cam, s.dt || 0.03, room(fr.w, fr.h), BACK + (s.wider || 0), half(fr));
    const view = lens(this.cam, w, h, fr);
    const cam = this.cam;
    const scale = this.scale;
    // A piece more or less, or another under the rider (its far ground), is another picture.
    const key = [cam.x.toFixed(2), cam.y.toFixed(2), cam.z.toFixed(2), cam.yaw.toFixed(4), cam.pitch.toFixed(4), w, h, scale, fr.x, fr.y, fr.w, fr.h,
      this.at, ...this.parts.keys()].join();
    this.frame.drew = key !== this.drawn;
    if (this.frame.drew) { this.drawn = key; this.#render(view, w, h, scale); }
    // The time from one picture to the next, while it moves, sets the pace.
    if (this.frame.drew && this.went) this.pace.frame(t0 - this.went, t0);
    this.went = this.frame.drew ? t0 : 0;
    this.#readTimer();
    this.#overlay(view, w, h, s);
    this.frame.js = performance.now() - t0;
  }

  #render(view, w, h, scale) {
    const { gl, cam } = this;
    const W = Math.round(w * scale), H = Math.round(h * scale);
    if (this.c.width !== W) this.c.width = W;
    if (this.c.height !== H) this.c.height = H;
    const timing = this.timer && this.queries.length < 4 ? gl.createQuery() : null;
    if (timing) gl.beginQuery(this.timer.TIME_ELAPSED_EXT, timing);
    gl.viewport(0, 0, W, H);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    const L = this.L;
    gl.clearColor(...L.haze, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const parts = [...this.parts.values()];
    for (const p of parts) {
      for (let n = 0; n < p.near.length; n++) p.near[n] = sight(view, cam, p.boxes, n * 6);
      for (let n = 0; n < p.groveNear.length; n++) p.groveNear[n] = sight(view, cam, p.groves, n * 6);
      for (let n = 0; n < p.decoNear.length; n++) p.decoNear[n] = sight(view, cam, p.decos, n * 6);
    }
    let tris = 0, draws = 0;
    for (const k of [...KINDS, 'deco', ...TREES]) this.frame[k] = 0;
    const common = ({ u }) => {
      gl.uniformMatrix4fv(u.uM, false, view.m);
      gl.uniform3f(u.uCam, cam.x, cam.y, cam.z);
      gl.uniform1f(u.uBase, cam.ground);
      gl.uniform3f(u.uHaze, ...L.haze);
      gl.uniform1f(u.uFog, this.fog);
      gl.uniform3f(u.uTint, ...L.tint);
      gl.uniform1f(u.uSat, L.sat);
    };
    // Blocks in sight, from lo to hi m ahead, that lie next to each other are one draw.
    const each = (runs, lo, hi, draw, near) => {
      let first = -1, count = 0;
      for (let i = 0; i < runs.length; i += 3) {
        if (near[runs[i]] >= hi || near[runs[i]] < lo) continue;
        if (first >= 0 && runs[i + 1] === first + count) { count += runs[i + 2]; continue; }
        if (first >= 0) draw(first, count);
        first = runs[i + 1];
        count = runs[i + 2];
      }
      if (first >= 0) draw(first, count);
    };
    // The far ground of the piece under the rider alone: each piece's is all of it round it (engine/scenery.js's build).
    const meshes = (kind, lo, hi, near) => {
      for (const p of kind === 'far' ? [this.parts.get(this.at)] : parts) {
        gl.bindVertexArray(p.vao);
        each(p.runs[kind], lo, hi ?? p.decoFar, (first, count) => {
          gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, first * 4);
          tris += count / 3;
          draws++;
          this.frame[kind] += count / 3;
        }, p[near]);
      }
    };
    gl.useProgram(this.mesh.p);
    common(this.mesh);
    for (const kind of KINDS) {
      // The road lies on the ground: 10 cm over it, and more further off,
      // where the depth buffer is coarser; the lines over the road.
      const lift = kind === 'road' ? 1 : kind === 'mark' ? 2 : 0;
      gl.uniform1f(this.mesh.u.uLift, lift ? 0.07 + lift * 0.03 : 0);
      if (lift) { gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-lift, -2 * lift); } else gl.disable(gl.POLYGON_OFFSET_FILL);
      meshes(kind, 0, Infinity, 'near');
    }
    // What is drawn only near: windows on their walls, lamps, hedges; a
    // little in front of what they lie on.
    gl.uniform1f(this.mesh.u.uLift, 0);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(-1, -3);
    meshes('deco', 0, null, 'decoNear');
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.useProgram(this.tree.p);
    common(this.tree);
    const at = TREES_AT[this.detail];
    gl.uniform1f(this.tree.u.uFar, at.far);
    const trees = (kinds, bare) => {
      for (const kind of kinds) for (const p of parts) for (const t of p.trees[kind]) {
        gl.uniform1f(this.tree.u.uBare, bare(kind));
        gl.bindVertexArray(t.vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, t.inst);
        each(p.runs[kind], t.far ? at.full : 0, t.far ? at.far : at.full, (first, count) => {
          gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 32, first * 32);
          gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 32, first * 32 + 16);
          gl.drawArraysInstanced(gl.TRIANGLES, 0, t.n, count);
          tris += (count * t.n) / 3;
          draws++;
          this.frame[kind] += (count * t.n) / 3;
        }, p.groveNear);
      }
    };
    trees(TREES, kind => (this.bare.has(kind) ? 1 : 0));
    gl.useProgram(this.skyP.p);
    gl.bindVertexArray(this.skyVao);
    gl.uniform1f(this.skyP.u.uHorizon, 1 - (2 * view.horizon) / h);
    gl.uniform3f(this.skyP.u.uTop, ...L.top);
    gl.uniform3f(this.skyP.u.uLow, ...L.low);
    gl.uniform3f(this.skyP.u.uHaze, ...L.haze);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    draws++;
    // The twigs of the bare crowns, over all of it (TREE_FS).
    const bare = TREES.filter(kind => this.bare.has(kind));
    if (bare.length) {
      gl.useProgram(this.tree.p);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      trees(bare, () => 2);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }
    gl.bindVertexArray(null);
    if (timing) { gl.endQuery(this.timer.TIME_ELAPSED_EXT); this.queries.push(timing); }
    this.frame.tris = Math.round(tris);
    this.frame.draws = draws;
  }

  // What the GPU took for a frame some frames ago, where it says.
  #readTimer() {
    const { gl, timer } = this;
    const q = this.queries[0];
    if (!q || !gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) return;
    if (!gl.getParameter(timer.GPU_DISJOINT_EXT)) this.frame.gpu = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6;
    gl.deleteQuery(q);
    this.queries.shift();
  }

  // Riders, signs and names, on the 2D canvas over the GPU's.
  #overlay(view, w, h, s) {
    const { c, ctx } = this.ov;
    const ratio = Math.min(2, devicePixelRatio || 1);
    if (c.width !== Math.round(w * ratio)) c.width = Math.round(w * ratio);
    if (c.height !== Math.round(h * ratio)) c.height = Math.round(h * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const { cam } = this, ground = this.parts.get(this.at).ground;
    const items = [];
    for (const g of [...this.parts.values()].flatMap(p => p.signs)) {
      if (Math.abs(g.x - cam.x) > 400 || Math.abs(g.y - cam.y) > 400) continue;
      const q = view.project(g.x, g.y, g.z);
      if (!q || q[3] < 2 || q[0] < -100 || q[0] > w + 100 || hidden(ground, cam, g.x, g.y, g.z + 2)) continue;
      items.push({ depth: q[2], fn: () => (g.kind === 'bend' ? bendSign(ctx, q, g.n, g.ele, w) : g.kind === 'town'
        ? townSign(ctx, q, g.name, this.land) : kmPost(ctx, q, g.left, g.grade)) });
    }
    const yaw = (cam.yaw * 180) / Math.PI;
    const shown = [];
    for (const r of s.riders) {
      const p = this.place(r.d);
      const off = (r.side || 0) + this.lane;
      const x = p.x + Math.cos(p.dir) * off, y = p.y - Math.sin(p.dir) * off;
      const q = view.project(x, y, p.z + 0.04);
      if (!q || q[2] > 300 || (!r.me && hidden(ground, cam, x, y, p.z + 1))) continue;
      const turned = (this.pedal.get(r.id) || 0) + ((r.cadence || 0) / 60) * Math.PI * 2 * (s.dt || 0);
      this.pedal.set(r.id, turned);
      const rel = turn(yaw, (p.dir * 180) / Math.PI);
      shown.push({ r, q });
      items.push({ depth: q[2], fn: () => (Math.abs(rel) < 42 || Math.abs(rel) > 150 ? cyclist(ctx, q[0], q[1], q[3], r, turned)
        : sideways(ctx, q[0], q[1], q[3], r, turned, rel > 0 ? 1 : -1, Math.min(1, Math.abs(Math.sin((rel * Math.PI) / 180))))) });
    }
    items.sort((a, b) => b.depth - a.depth);
    for (const it of items) it.fn();
    c.riders = shown.map(({ r, q }) => ({ id: r.id, x: q[0], y: q[1], k: q[3] })); // who was drawn where, for the checks
    // Names: mine first (only the wide view gives me one), the front
    // rider's, then from near to far, where there is room; in the wide view
    // also of who is small.
    const taken = [], least = (s.wider || 0) > 5 ? 4 : 9;
    for (const { r, q } of shown.sort((a, b) => !!b.r.me - !!a.r.me || !!b.r.lead - !!a.r.lead || a.q[2] - b.q[2])) {
      if (r.name && (r.me || q[3] >= least)) tag(ctx, q[0], q[1], q[3], r, taken);
    }
    this.time += s.dt || 0;
    rain(ctx, w, h, this.L, this.time);
  }
}

// A tree 1 m tall, as [x, y, z, light] for each corner of each face. The
// light over 0 for the leaves; under it the bark: −light brown, −(2 +
// light) a birch's white, −(4 + light) a pine's orange. In full, and plainer
// further off; at low detail the plain cones of old. light: of the sky;
// bare: in winter, with its boughs to be seen through its twigs (TREE_FS).
function model(kind, far, detail = 1, light = shade(lightOf(SUMMER)), bare = false) {
  const out = [];
  const face = (pts, w) => { for (let i = 1; i + 1 < pts.length; i++) out.push(...pts[0], w, ...pts[i], w, ...pts[i + 1], w); };
  const shade = (n, tone = 1, i = 0) => {
    const l = Math.hypot(...n) || 1;
    const j = 0.9 + 0.2 * (((Math.sin(i * 12.9898 + tone * 78.233) * 43758.5453) % 1 + 1) % 1);
    return light(n[0] / l, n[1] / l, n[2] / l) * tone * j;
  };
  // A cone from a ring of n at z to a point at tip.
  const cone = (z, r, tip, n, tone = 1, turn0 = 0) => {
    for (let i = 0; i < n; i++) {
      const a = ((i + turn0) / n) * Math.PI * 2, b = ((i + 1 + turn0) / n) * Math.PI * 2, m = (a + b) / 2, hh = tip - z;
      face([[Math.cos(a) * r, Math.sin(a) * r, z], [Math.cos(b) * r, Math.sin(b) * r, z], [0, 0, tip]],
        shade([Math.cos(m) * Math.abs(hh), Math.sin(m) * Math.abs(hh), Math.sign(hh) * r], tone, i));
    }
  };
  // A trunk from z0 to z1, its bark `bark` (0 brown, 2 birch, 4 pine).
  const trunk = (z0, z1, r0, r1, bark = 0, n = 5) => {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + 0.4, b = ((i + 1) / n) * Math.PI * 2 + 0.4, m = (a + b) / 2;
      const w = -(bark + light(Math.cos(m), Math.sin(m), 0.1));
      face([[Math.cos(a) * r0, Math.sin(a) * r0, z0], [Math.cos(b) * r0, Math.sin(b) * r0, z0], [Math.cos(b) * r1, Math.sin(b) * r1, z1],
        [Math.cos(a) * r1, Math.sin(a) * r1, z1]], w);
    }
  };
  // A branch from a to b, square.
  const branch = (a, b, r, bark = 0) => {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], u = [-d[1], d[0], 0], ul = Math.hypot(...u) || 1;
    const p = [u[0] / ul * r, u[1] / ul * r, 0], q = [0, 0, r];
    const sq = [[1, 0], [0, 1], [-1, 0], [0, -1]].map(([s, t]) => [p[0] * s + q[0] * t, p[1] * s + q[1] * t, p[2] * s + q[2] * t]);
    for (let i = 0; i < 4; i++) {
      const o = sq[i], o2 = sq[(i + 1) % 4];
      face([[a[0] + o[0], a[1] + o[1], a[2] + o[2]], [a[0] + o2[0], a[1] + o2[1], a[2] + o2[2]],
        [b[0] + o2[0], b[1] + o2[1], b[2] + o2[2]], [b[0] + o[0], b[1] + o[1], b[2] + o[2]]], -(bark + 0.8));
    }
  };
  // A lump of leaves: an icosahedron near (20 faces), an octahedron far off
  // (8), each corner pushed in or out a little so no two look alike.
  const ICO = (() => {
    const t = (1 + Math.sqrt(5)) / 2;
    const v = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1],
      [-t, 0, 1]].map(p => { const l = Math.hypot(...p); return p.map(c => c / l); });
    const f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4],
      [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
    return { v, f };
  })();
  const OCTA = { v: [[1, 0, 0], [0, 1, 0], [-1, 0, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]],
    f: [[0, 1, 4], [1, 2, 4], [2, 3, 4], [3, 0, 4], [1, 0, 5], [2, 1, 5], [3, 2, 5], [0, 3, 5]] };
  const blob = (x, y, z, rx, ry, rz, n, tone = 1, seed = 0) => {
    const { v, f } = n > 6 ? ICO : OCTA;
    const jit = i => 0.88 + 0.24 * (((Math.sin((i + 1) * 91.7 + seed * 13.3 + x * 57 + z * 23) * 43758.5453) % 1 + 1) % 1);
    const p = v.map((c, i) => { const k = jit(i); return [x + c[0] * rx * k, y + c[1] * ry * k, z + c[2] * rz * k]; });
    f.forEach(([a, b, c], i) => {
      const A = p[a], B = p[b], C = p[c];
      let nn = [(B[1] - A[1]) * (C[2] - A[2]) - (B[2] - A[2]) * (C[1] - A[1]), (B[2] - A[2]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[2] - A[2]),
        (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0])];
      // Outward: away from the lump's middle.
      const m = [(A[0] + B[0] + C[0]) / 3 - x, (A[1] + B[1] + C[1]) / 3 - y, (A[2] + B[2] + C[2]) / 3 - z];
      if (nn[0] * m[0] + nn[1] * m[1] + nn[2] * m[2] < 0) nn = nn.map(q => -q);
      face([A, B, C], shade(nn, tone, i + seed * 7));
    });
  };
  if (detail === 0) {
    // As of old: two cones, four sides far off and six near.
    const sides = far ? 4 : 6;
    const old = (z, r, tip, t0) => cone(z, r, tip, sides, 1, t0);
    if (kind === 'pine' || kind === 'fir') { if (far) old(0.05, 0.32, 1, 0); else { trunk(0, 0.25, 0.05, 0.05, 0, 4); old(0.12, 0.34, 0.72, 0); old(0.45, 0.24, 1, 0.5); } }
    else if (kind === 'poplar') { if (!far) trunk(0, 0.2, 0.04, 0.04, 0, 4); old(0.45, 0.16, 1, 0); old(0.45, 0.16, 0.1, 0); }
    else if (kind === 'bush') { old(0.5, 0.5, 1, 0); old(0.5, 0.5, 0, 0); }
    else { if (!far) trunk(0, 0.4, 0.06, 0.06, kind === 'birch' ? 2 : 0, 4); old(0.6, 0.42, 1, 0); old(0.6, 0.42, far ? 0.15 : 0.3, 0); }
    return new Float32Array(out);
  }
  const n = far ? 5 : 7;
  switch (kind) {
    case 'broad': // oak, beech, lime: a round crown of lumps on a short trunk
      if (!far) { trunk(0, 0.45, 0.04, 0.026); branch([0, 0, 0.36], [0.15, 0.05, 0.58], 0.014); branch([0, 0, 0.4], [-0.1, -0.12, 0.6], 0.012); }
      else trunk(0, 0.42, 0.04, 0.03, 0, 3);
      blob(0, 0, 0.66, 0.34, 0.34, 0.3, n);
      if (!far) { blob(0.2, 0.08, 0.6, 0.21, 0.21, 0.19, 7, 1.04, 1); blob(-0.16, -0.12, 0.62, 0.2, 0.2, 0.18, 7, 0.97, 2); }
      break;
    case 'pine': // Scots pine: a tall bare trunk, a flat crown at the top
      trunk(0, 0.8, 0.03, 0.018, 4, far ? 3 : 5);
      blob(0.02, 0, 0.84, 0.24, 0.22, 0.11, n, 0.95);
      if (!far) { blob(0.15, 0.06, 0.75, 0.14, 0.13, 0.07, 7, 0.9, 1); blob(-0.12, -0.08, 0.93, 0.13, 0.12, 0.07, 7, 1, 2); branch([0, 0, 0.62], [0.14, 0.05, 0.74], 0.01, 4); }
      break;
    case 'fir': // spruce and fir: dark tiers to a point
      if (far) { cone(0.05, 0.3, 1, 5, 0.95); break; }
      trunk(0, 0.12, 0.035, 0.03);
      for (let i = 0; i < 5; i++) cone(0.08 + i * 0.17, 0.33 * (1 - i * 0.18), 0.08 + i * 0.17 + 0.34, 7, 0.95, i * 0.5);
      break;
    case 'poplar': // a Lombardy poplar: a tall narrow column
      trunk(0, 0.16, 0.03, 0.025, 0, far ? 3 : 5);
      blob(0, 0, 0.56, 0.13, 0.13, 0.45, n);
      if (!far) blob(0.03, 0.02, 0.84, 0.08, 0.08, 0.15, 7, 1.05, 1);
      break;
    case 'birch': // a slender white trunk, a light thin crown
      trunk(0, 0.8, 0.022, 0.01, 2, far ? 3 : 5);
      blob(0.04, 0, 0.7, 0.19, 0.19, 0.22, n, 1.03);
      if (!far) { blob(-0.08, 0.06, 0.87, 0.13, 0.13, 0.12, 7, 1.06, 1); blob(0.02, -0.1, 0.55, 0.13, 0.13, 0.11, 7, 1, 2); }
      break;
    case 'willow': // a pollard willow: a thick stump, a mop of thin twigs
      trunk(0, 0.5, 0.09, 0.08, 0, far ? 4 : 6);
      blob(0, 0, 0.74, 0.42, 0.42, 0.3, n, 1.05);
      break;
    case 'fruit': // an apple or pear: a short trunk, a wide low crown
      trunk(0, 0.38, 0.05, 0.04, 0, far ? 3 : 5);
      blob(0, 0, 0.64, 0.47, 0.47, 0.3, n);
      break;
    case 'bush':
      blob(0, 0, 0.42, 0.58, 0.52, 0.45, n);
      break;
  }
  // Bare: its boughs, out into the crown of twigs; further off fewer.
  if (bare && BOUGHS[kind]) {
    const [from, r, ...ends] = BOUGHS[kind];
    if (kind === 'poplar') trunk(0.16, 0.95, 0.025, 0.006, 0, far ? 3 : 5);
    for (const e of far ? ends.slice(0, 3) : ends) branch(from, e, far ? r * 1.4 : r);
  }
  return new Float32Array(out);
}

// The boughs of a bare tree: where they start, how thick, where each ends.
const BOUGHS = {
  broad: [[0, 0, 0.38], 0.014, [0.24, 0.06, 0.74], [-0.2, 0.14, 0.78], [0.06, -0.24, 0.72], [-0.1, -0.1, 0.92], [0.12, 0.16, 0.9], [-0.26, -0.06, 0.6]],
  birch: [[0, 0, 0.5], 0.008, [0.14, 0.04, 0.8], [-0.12, 0.08, 0.86], [0.02, -0.14, 0.75]],
  fruit: [[0, 0, 0.36], 0.016, [0.32, 0.1, 0.66], [-0.3, 0.12, 0.62], [0.06, -0.34, 0.64], [-0.08, -0.2, 0.78]],
  willow: [[0, 0, 0.5], 0.008, [0.2, 0.05, 0.95], [-0.18, 0.1, 0.92], [0.05, -0.2, 0.9], [0, 0.02, 1]],
  poplar: [[0, 0, 0.3], 0.006, [0.07, 0.02, 0.75], [-0.06, 0.04, 0.8], [0.02, -0.06, 0.7]],
  bush: [[0, 0, 0.05], 0.012, [0.3, 0.1, 0.6], [-0.3, 0.1, 0.55], [0.05, -0.3, 0.5]],
};

// A rider from the side, in a bend: dir 1 riding to the right; sq how
// much from the side (1 wholly).
function sideways(ctx, x, y, k, r, a, dir, sq) {
  const W = 0.34;
  const X = u => x + dir * u * k * sq;
  const Y = v => y - v * k;
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.fillStyle = 'rgba(40,50,50,.18)';
  ctx.beginPath();
  ctx.ellipse(x, y, (0.6 * sq + 0.25) * k, 0.07 * k, 0, 0, 7);
  ctx.fill();
  ctx.strokeStyle = '#22333b';
  ctx.lineWidth = 0.045 * k;
  for (const u of [-0.5, 0.5]) {
    ctx.beginPath();
    ctx.ellipse(X(u), Y(W), Math.max(0.5, W * k * sq), W * k, 0, 0, 7);
    ctx.stroke();
  }
  const line = (pts, width, color) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width * k;
    ctx.beginPath();
    pts.forEach(([u, v], i) => (i ? ctx.lineTo(X(u), Y(v)) : ctx.moveTo(X(u), Y(v))));
    ctx.stroke();
  };
  line([[-0.5, W], [-0.05, W], [0.4, 0.8], [-0.1, 0.78], [-0.05, W]], 0.04, r.color);
  line([[0.5, W], [0.4, 0.8], [0.46, 0.9]], 0.04, '#22333b');
  const hip = [-0.12, 0.98 + (r.stand || 0) * 0.15];
  for (const s of [0, Math.PI]) {
    const fx = -0.05 + Math.cos(a + s) * 0.17, fy = W + Math.sin(a + s) * 0.17;
    const knee = [(hip[0] + fx) / 2 + 0.18, (hip[1] + fy) / 2 + 0.12];
    line([hip, knee], 0.12, '#2b3b44');
    line([knee, [fx, fy]], 0.085, '#e0b394');
  }
  line([hip, [0.28, 1.32]], 0.26, r.color);
  line([[0.24, 1.3], [0.4, 1.05], [0.46, 0.92]], 0.075, r.color);
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.ellipse(X(0.36), Y(1.5), 0.13 * k * Math.max(0.6, sq), 0.12 * k, 0, 0, 7);
  ctx.fill();
}

// The sign at each hairpin of the Alpe: its number, counted down to the
// top, and how high it is (as on the real ones).
function bendSign(ctx, [x, y, , k], n, ele, w) {
  // The board wholly in the picture, and still on its post: else none.
  const bw = 1.5 * k;
  const lo = Math.max(4 + bw / 2, x - bw / 2 + 0.08 * k), hi = Math.min(w - 4 - bw / 2, x + bw / 2 - 0.08 * k);
  if (lo > hi) return;
  const bx = Math.min(hi, Math.max(lo, x));
  ctx.fillStyle = '#d8d8d8';
  ctx.fillRect(x - 0.05 * k, y - 2.3 * k, 0.1 * k, 2.3 * k);
  ctx.fillStyle = '#1f4e8c';
  ctx.beginPath();
  ctx.roundRect(bx - bw / 2, y - 2.95 * k, bw, 0.8 * k, 0.07 * k);
  ctx.fill();
  if (k < 4) return; // Text from afar too: small, but there, so it never pops up late.
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  fit(ctx, `Virage ${n}`, 800, 0.33 * k, bw * 0.86, bx, y - 2.58 * k);
  fit(ctx, `alt. ${ele} m`, 600, 0.19 * k, bw * 0.86, bx, y - 2.31 * k);
}

// The name of a town where the road comes in, as the country signs it
// (looks.js's sign: its rim, its field, its letters).
function townSign(ctx, [x, y, , k], name, land) {
  const [rim, field, ink, upper] = country(land).sign;
  const bw = Math.min(2.4, 0.5 + name.length * 0.13) * k, bh = 0.75 * k, top = y - 2.6 * k;
  ctx.fillStyle = '#9aa0a6';
  for (const e of [-0.3, 0.3]) ctx.fillRect(x + e * bw - 0.03 * k, top + bh, 0.06 * k, 2.6 * k - bh);
  ctx.fillStyle = rim;
  ctx.beginPath();
  ctx.roundRect(x - bw / 2, top, bw, bh, 0.06 * k);
  ctx.fill();
  ctx.fillStyle = field;
  ctx.beginPath();
  ctx.roundRect(x - bw / 2 + 0.05 * k, top + 0.05 * k, bw - 0.1 * k, bh - 0.1 * k, 0.04 * k);
  ctx.fill();
  if (k < 3) return;
  ctx.fillStyle = ink;
  ctx.textAlign = 'center';
  fit(ctx, upper ? name.toUpperCase() : name, 700, 0.36 * k, bw - 0.25 * k, x, top + 0.5 * k);
}

// A line of text no wider than room: smaller where it has to be.
function fit(ctx, text, weight, size, room, x, y) {
  ctx.font = `${weight} ${size}px Overpass, sans-serif`;
  const tw = ctx.measureText(text).width;
  if (tw > room) ctx.font = `${weight} ${(size * room) / tw}px Overpass, sans-serif`;
  ctx.fillText(text, x, y);
}

// A kilometre post: how far to the top, and how steep the next kilometre.
function kmPost(ctx, [x, y, , k], left, grade) {
  ctx.fillStyle = '#f4f2ec';
  ctx.beginPath();
  ctx.roundRect(x - 0.22 * k, y - k, 0.44 * k, k, 0.05 * k);
  ctx.fill();
  ctx.fillStyle = '#f2c94c';
  ctx.fillRect(x - 0.22 * k, y - k, 0.44 * k, 0.22 * k);
  if (k < 5) return;
  ctx.fillStyle = '#14303d';
  ctx.textAlign = 'center';
  fit(ctx, `${left} km`, 800, 0.2 * k, 0.38 * k, x, y - 0.55 * k);
  fit(ctx, `${grade.toFixed(1).replace('.', ',')}%`, 600, 0.13 * k, 0.38 * k, x, y - 0.32 * k);
}
