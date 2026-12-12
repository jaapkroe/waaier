// The world along a route in 3D, as a trial: the ground, the road, houses
// and trees as triangles on the GPU (WebGL2), built once by a worker at the
// start (engine/scenery.js) and from then on only drawn; the riders, the
// signs and the names over it on the drawn world's own canvas. While it
// builds, and where it cannot (no WebGL2, the GPU gone), the drawn world
// goes on: `ready` and `failed` say which.
//
// Cheap on purpose, for a phone on a trainer for an hour: a few dozen draws
// a frame, no light worked out per frame (it is in the colours), what is out
// of sight left out by the block, and nothing drawn at all while nothing moves.
import { turn } from '../engine/route.js';
import { EX, Grid, KINDS, TREES, camera, hidden, lens, light, placer, room, sight } from '../engine/scenery.js';
import { store } from '../store.js';
import { cyclist, tag } from './world.js';

// The routes of routes.json that have a world (web/worlds/<id>.bin).
const WORLDS = new Set(['alpe', 'ballon', 'mook', 'nijmegen', 'zeeland', 'zevenheuvelen', 'nk2026', 'cauberg', 'posbank']);
export const worldOf = id => (WORLDS.has(id) ? id : null);

// How sharp: pixels to a CSS pixel, at most the screen's own.
export const SCALES = [1, 1.5, 2, 3];
const TREE_FAR = 900; // m: no trees beyond; they shrink away before
const TREE_FULL = 150; // m: groves nearer than this have their trees in full
const SKY = { top: [0.56, 0.77, 0.91], low: [0.86, 0.93, 0.96], haze: [0.87, 0.91, 0.93] };

const MESH_VS = `#version 300 es
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec4 aCol;
uniform mat4 uM;
uniform vec3 uCam;
uniform float uBase;
uniform float uLift;
uniform vec3 uHaze;
uniform float uFog;
out vec3 vCol;
void main() {
  vec3 p = vec3(aPos.xy - uCam.xy, uBase + (aPos.z - uBase) * ${EX.toFixed(3)} - uCam.z);
  float d = length(p);
  p.z += uLift * (1.0 + d * 0.004);
  gl_Position = uM * vec4(p, 1.0);
  vCol = mix(aCol.rgb, uHaze, 1.0 - exp(-d / uFog));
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
out vec3 vCol;
void main() {
  vec3 b = vec3(aAt.xy - uCam.xy, uBase + (aAt.z - uBase) * ${EX.toFixed(3)} - uCam.z);
  float d = length(b);
  float s = aAt.w * smoothstep(uFar, uFar * 0.7, d);
  gl_Position = s > 0.05 ? uM * vec4(b + aPos.xyz * s, 1.0) : vec4(0.0, 0.0, -2.0, 1.0);
  vec3 c = aPos.w < 0.0 ? vec3(0.36, 0.29, 0.23) * -aPos.w : aLeaf.rgb * aPos.w;
  vCol = mix(c, uHaze, 1.0 - exp(-d / uFog));
}`;

const FLAT_FS = `#version 300 es
precision mediump float;
in vec3 vCol;
out vec4 o;
void main() { o = vec4(vCol, 1.0); }`;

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
  // overlay: the drawn World, whose canvas the riders go on.
  constructor(overlay, id, route) {
    this.ov = overlay;
    this.route = route;
    this.ready = false;
    this.failed = '';
    this.cam = null;
    this.pedal = new Map();
    this.drawn = '';
    this.frame = { tris: 0, draws: 0, gpu: null, drew: false };
    this.built = null;
    this.c = document.createElement('canvas');
    this.c.className = 'world3d';
    this.c.setAttribute('aria-hidden', 'true');
    this.c.hidden = true;
    overlay.c.before(this.c);
    const gl = (this.gl = this.c.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'low-power', preserveDrawingBuffer: false }));
    if (!gl) { this.failed = 'webgl2'; return; }
    this.c.addEventListener('webglcontextlost', () => { this.failed = 'lost'; this.ready = false; });
    this.worker = new Worker(new URL('./scenery-worker.js', import.meta.url), { type: 'module' });
    this.worker.onmessage = e => this.#take(e.data);
    this.worker.onerror = e => { this.failed = e.message || 'worker'; };
    this.worker.postMessage({ url: new URL(`../../worlds/${id}.bin`, import.meta.url).href, route });
  }

  get scale() {
    const most = Math.max(1, devicePixelRatio || 1);
    return Math.min(most, store.get('scale3d') || 1.5);
  }

  // The next sharpness, round: the meter's tap.
  sharper() {
    const most = Math.max(1, devicePixelRatio || 1);
    const steps = [...new Set([...SCALES.filter(s => s < most), most])];
    const now = steps.findIndex(s => s >= this.scale - 0.01);
    store.set('scale3d', steps[(now + 1) % steps.length]);
    this.drawn = '';
  }

  close() {
    this.worker?.terminate();
    const gl = this.gl;
    if (gl && !gl.isContextLost()) {
      for (const b of this.buffers || []) gl.deleteBuffer(b);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
    this.c.remove();
    this.ready = false;
  }

  #take(m) {
    this.worker.terminate();
    this.worker = null;
    if (m.error) { this.failed = m.error; return; }
    if (this.failed) return;
    try {
      this.#upload(m);
    } catch (e) {
      this.failed = String(e?.message || e);
      return;
    }
    this.place = placer(this.route, m.lat0, m.lon0);
    this.ground = new Grid(m.ground, m.ground.data);
    this.signs = m.signs;
    this.lane = m.lane;
    this.fog = m.fog;
    this.by = m.by;
    this.built = m.stats;
    this.c.hidden = false;
    this.ready = true;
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

  #upload(m) {
    const gl = this.gl;
    const buffers = (this.buffers = []);
    const buffer = (target, data) => { const b = gl.createBuffer(); gl.bindBuffer(target, b); gl.bufferData(target, data, gl.STATIC_DRAW); buffers.push(b); return b; };
    this.mesh = this.#program(MESH_VS, FLAT_FS);
    this.tree = this.#program(TREE_VS, FLAT_FS);
    this.sky = this.#program(SKY_VS, SKY_FS);
    // The ground, the road, the houses: all in one.
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    buffer(gl.ARRAY_BUFFER, m.pos);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    buffer(gl.ARRAY_BUFFER, m.col);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.UNSIGNED_BYTE, true, 0, 0);
    buffer(gl.ELEMENT_ARRAY_BUFFER, m.idx);
    // Trees: one model each, as many times as there are trees.
    this.trees = {};
    for (const kind of TREES) {
      const inst = buffer(gl.ARRAY_BUFFER, m.trees[kind].length ? m.trees[kind] : new Float32Array(8));
      // In full, and plain: the same trees, each with its own model.
      this.trees[kind] = [false, true].map(far => {
        const shape = model(kind, far);
        const vao = gl.createVertexArray();
        gl.bindVertexArray(vao);
        buffer(gl.ARRAY_BUFFER, shape);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, inst);
        for (const a of [2, 3]) { gl.enableVertexAttribArray(a); gl.vertexAttribDivisor(a, 1); }
        return { vao, inst, n: shape.length / 4, far };
      });
    }
    this.skyVao = gl.createVertexArray();
    gl.bindVertexArray(this.skyVao);
    buffer(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]));
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    this.runs = m.runs;
    this.boxes = m.boxes;
    this.near = new Float32Array(m.boxes.length / 6);
    this.groves = m.groves;
    this.groveNear = new Float32Array(m.groves.length / 6);
    this.timer = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    this.queries = [];
  }

  // s: as World's: {route, d, dt, eye, riders}
  draw(s) {
    if (!this.ready) return;
    const t0 = performance.now();
    const w = this.c.clientWidth, h = this.c.clientHeight;
    if (!w || !h) return;
    this.cam = camera(this.place, s.d, (s.eye || 0) + this.lane, this.cam, s.dt || 0.03, room(w, h));
    const view = lens(this.cam, w, h);
    const cam = this.cam;
    const scale = this.scale;
    const key = [cam.x.toFixed(2), cam.y.toFixed(2), cam.z.toFixed(2), cam.yaw.toFixed(4), cam.pitch.toFixed(4), w, h, scale].join();
    this.frame.drew = key !== this.drawn;
    if (this.frame.drew) { this.drawn = key; this.#render(view, w, h, scale); }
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
    gl.clearColor(...SKY.haze, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    for (let n = 0; n < this.near.length; n++) this.near[n] = sight(view, cam, this.boxes, n * 6);
    for (let n = 0; n < this.groveNear.length; n++) this.groveNear[n] = sight(view, cam, this.groves, n * 6);
    let tris = 0, draws = 0;
    for (const k of [...KINDS, ...TREES]) this.frame[k] = 0;
    const common = ({ u }) => {
      gl.uniformMatrix4fv(u.uM, false, view.m);
      gl.uniform3f(u.uCam, cam.x, cam.y, cam.z);
      gl.uniform1f(u.uBase, cam.ground);
      gl.uniform3f(u.uHaze, ...SKY.haze);
      gl.uniform1f(u.uFog, this.fog);
    };
    // Blocks in sight, from lo to hi m ahead, that lie next to each other are one draw.
    const each = (runs, lo, hi, draw, near = this.near) => {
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
    gl.useProgram(this.mesh.p);
    common(this.mesh);
    gl.bindVertexArray(this.vao);
    for (const kind of KINDS) {
      // The road lies on the ground: 10 cm over it, and more further off,
      // where the depth buffer is coarser; the lines over the road.
      const lift = kind === 'road' ? 1 : kind === 'mark' ? 2 : 0;
      gl.uniform1f(this.mesh.u.uLift, lift ? 0.07 + lift * 0.03 : 0);
      if (lift) { gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-lift, -2 * lift); } else gl.disable(gl.POLYGON_OFFSET_FILL);
      each(this.runs[kind], 0, Infinity, (first, count) => {
        gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, first * 4);
        tris += count / 3;
        draws++;
        this.frame[kind] += count / 3;
      });
    }
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.useProgram(this.tree.p);
    common(this.tree);
    gl.uniform1f(this.tree.u.uFar, TREE_FAR);
    for (const kind of TREES) for (const t of this.trees[kind]) {
      gl.bindVertexArray(t.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, t.inst);
      each(this.runs[kind], t.far ? TREE_FULL : 0, t.far ? TREE_FAR : TREE_FULL, (first, count) => {
        gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 32, first * 32);
        gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 32, first * 32 + 16);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, t.n, count);
        tris += (count * t.n) / 3;
        draws++;
        this.frame[kind] += (count * t.n) / 3;
      }, this.groveNear);
    }
    gl.useProgram(this.sky.p);
    gl.bindVertexArray(this.skyVao);
    gl.uniform1f(this.sky.u.uHorizon, 1 - (2 * view.horizon) / h);
    gl.uniform3f(this.sky.u.uTop, ...SKY.top);
    gl.uniform3f(this.sky.u.uLow, ...SKY.low);
    gl.uniform3f(this.sky.u.uHaze, ...SKY.haze);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    draws++;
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
    const { cam, ground } = this;
    const items = [];
    for (const g of this.signs) {
      if (Math.abs(g.x - cam.x) > 400 || Math.abs(g.y - cam.y) > 400) continue;
      const q = view.project(g.x, g.y, g.z);
      if (!q || q[3] < 2 || q[0] < -100 || q[0] > w + 100 || hidden(ground, cam, g.x, g.y, g.z + 2)) continue;
      items.push({ depth: q[2], fn: () => (g.kind === 'bend' ? bendSign(ctx, q, g.n, g.ele, w) : kmPost(ctx, q, g.left, g.grade)) });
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
      items.push({ depth: q[2], fn: () => (Math.abs(rel) < 42 || Math.abs(rel) > 150 ? cyclist(ctx, q[0], q[1], q[3], r, turned) : sideways(ctx, q[0], q[1], q[3], r, turned, rel > 0 ? 1 : -1, Math.min(1, Math.abs(Math.sin((rel * Math.PI) / 180))))) });
    }
    items.sort((a, b) => b.depth - a.depth);
    for (const it of items) it.fn();
    // Names: the front rider's first, then from near to far, where there is room.
    const taken = [];
    for (const { r, q } of shown.sort((a, b) => !!b.r.lead - !!a.r.lead || a.q[2] - b.q[2])) if (!r.me && r.name && q[3] >= 9) tag(ctx, q[0], q[1], q[3], r, taken);
  }
}

// A tree 1 m tall, as [x, y, z, light] for each corner of each face; the
// light below 0 for the trunk. In full six sides and a trunk; further off
// four sides, and no trunk.
function model(kind, far) {
  const out = [];
  const sides = far ? 4 : 6;
  const ring = (z, r, turn0) => Array.from({ length: sides }, (_, i) => { const a = ((i + turn0) / sides) * Math.PI * 2; return [Math.cos(a) * r, Math.sin(a) * r, z]; });
  // A cone from a ring to a point above (or below) it.
  const cone = (z, r, tip, turn0 = 0) => {
    const p = ring(z, r, turn0);
    for (let i = 0; i < sides; i++) {
      const a = p[i], b = p[(i + 1) % sides], mid = ((i + 0.5 + turn0) / sides) * Math.PI * 2;
      const hh = tip - z;
      const n = [Math.cos(mid) * Math.abs(hh), Math.sin(mid) * Math.abs(hh), Math.sign(hh) * r];
      const l = Math.hypot(...n);
      const shade = light(n[0] / l, n[1] / l, n[2] / l);
      out.push(...a, shade, ...b, shade, 0, 0, tip, shade);
    }
  };
  const trunk = (top, r) => {
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4, b = ((i + 1) / 4) * Math.PI * 2 + Math.PI / 4, mid = (a + b) / 2;
      const shade = -light(Math.cos(mid), Math.sin(mid), 0);
      const A = [Math.cos(a) * r, Math.sin(a) * r], B = [Math.cos(b) * r, Math.sin(b) * r];
      out.push(...A, 0, shade, ...B, 0, shade, ...B, top, shade, ...A, 0, shade, ...B, top, shade, ...A, top, shade);
    }
  };
  if (kind === 'pine') {
    if (far) cone(0.05, 0.32, 1);
    else { trunk(0.25, 0.05); cone(0.12, 0.34, 0.72); cone(0.45, 0.24, 1, 0.5); }
  } else {
    if (!far) trunk(0.4, 0.06);
    cone(0.6, 0.42, 1);
    cone(0.6, 0.42, far ? 0.15 : 0.3);
  }
  return new Float32Array(out);
}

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
