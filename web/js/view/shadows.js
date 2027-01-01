// The shadows the sun throws in the 3D world (world3d.js; docs/world3d.md,
// "Shadows"): what it sees, as depths, in LAYERS round the camera. What
// stands still is drawn in them once and again only when the camera has come
// some way, a part each picture; the riders every picture, in a layer of
// their own.
import { EX } from '../engine/seen.js';

const SIZE = 2048; // pixels to a side of each layer
const DEEP = 700;  // m towards the sun and away from it
// r: m from the middle to each side, the first's at most (closest); ahead: m from the camera to the middle;
// parts: over how many pictures what stands still is drawn in it, as much in each; slope: how much
// further off than it is that is kept, times how steep it lies to the sun.
export const LAYERS = [{ r: 26, ahead: 24, slope: 1.5 }, { r: 60, ahead: 48, parts: 10, slope: 1.5 }, { r: 360, ahead: 300, parts: 10, slope: 3 }];
const MOVES = 0.12; // of r: how far the middle goes before what stands still is drawn again
const LEAPS = 0.5;  // of r: how far it is before that is drawn at once, not in parts
// The map of the riders and who moves (LAYERS' first) is the smallest of these, r in m, that has all of them in it that the
// first would have: so the shadow of who rides alone has spokes. who: [x, y] of each.
const CLOSE = [9, 15];
export function closest(cam, who) {
  const has = r => { const a = r - 2, x = cam.x + Math.sin(cam.yaw) * a, y = cam.y + Math.cos(cam.yaw) * a; return ([u, v]) => Math.hypot(u - x, v - y) < r - 0.8; };
  const all = who.filter(has(LAYERS[0].r));
  return CLOSE.find(r => all.every(has(r))) ?? LAYERS[0].r;
}

// For the shaders (after shaders/scene.js's SCENE). In the vertex shader vP
// is the place from the camera, m, as drawn. sunlit(n, k): how much of the
// sun reaches what faces n, 0 where something stands between, 1 in the open;
// k: how rough it is, so that it does not shade itself. An edge is soft over
// some three of a map's pixels, in the widest some five: a tent, by four and
// by nine looks (Castaño, "Shadow Mapping Summary", 2013), so that it has no
// stairs; and where a map ends it goes over into the next. The haze takes the
// shadows with it.
const px = (1 / SIZE).toFixed(9), n1 = v => v.toFixed(1);
export const SUNLIT = `
in highp vec3 vP;
uniform highp sampler2DArrayShadow uShade;
uniform highp mat4 uSunM[${LAYERS.length}];
uniform highp float uSlot[${LAYERS.length}]; // which of the array each layer is now
float soft(highp float slot, highp vec3 q) {
  highp vec2 uv = q.xy * ${n1(SIZE)} + 0.5, b = floor(uv), s = uv - b, v = 3.0 - 2.0 * s, w = 1.0 + 2.0 * s;
  highp vec2 l = (b - 1.5 + (2.0 - s) / v) * ${px}, r = (b + 0.5 + s / w) * ${px};
  return (v.x * v.y * texture(uShade, vec4(l, slot, q.z)) + w.x * v.y * texture(uShade, vec4(r.x, l.y, slot, q.z))
    + v.x * w.y * texture(uShade, vec4(l.x, r.y, slot, q.z)) + w.x * w.y * texture(uShade, vec4(r, slot, q.z))) / 16.0;
}
float softer(highp float slot, highp vec3 q) {
  highp vec2 uv = q.xy * ${n1(SIZE)} + 0.5, b = floor(uv), s = uv - b;
  highp vec2 w[3] = vec2[](4.0 - 3.0 * s, vec2(7.0), 1.0 + 3.0 * s), at[3] = vec2[]((3.0 - 2.0 * s) / w[0] - 2.5, (3.0 + s) / 7.0 - 0.5, s / w[2] + 1.5);
  float all = 0.0;
  for (int i = 0; i < 9; i++) all += w[i % 3].x * w[i / 3].y * texture(uShade, vec4((b + vec2(at[i % 3].x, at[i / 3].y)) * ${px}, slot, q.z));
  return all / 144.0;
}
// How far within a map: 1, and from \`from\` of the way to its edge down to 0.
float within(highp vec3 q, float from) {
  highp vec2 e = abs(q.xy - 0.5) * 2.0;
  return q.z > 0.001 && q.z < 0.999 ? 1.0 - smoothstep(from, 0.99, max(e.x, e.y)) : 0.0;
}
float sunlit(highp vec3 n, float k) {
  if (dot(n, uToSun) <= 0.0) return 1.0;
  highp vec3 q0 = (uSunM[0] * vec4(vP + n * 0.04 * k, 1.0)).xyz, q1 = (uSunM[1] * vec4(vP + n * 0.1 * k, 1.0)).xyz, q2 = (uSunM[2] * vec4(vP + n * 0.8 * k, 1.0)).xyz;
  float l = 1.0, near = within(q1, 0.86), far = near < 1.0 ? within(q2, 0.8) : 0.0;
  if (far > 0.0) l = mix(1.0, softer(uSlot[2], q2), far);
  if (near > 0.0) l = mix(l, soft(uSlot[1], q1), near);
  if (within(q0, 0.95) > 0.0) l = min(l, soft(uSlot[0], q0));
  return mix(1.0, l, exp(-length(vP) / uFog));
}`;
// In place of it where there are none.
export const OPEN = 'in highp vec3 vP;\nfloat sunlit(highp vec3 n, float k) { return 1.0; }';

export class Shadows {
  constructor(gl) {
    this.gl = gl;
    this.map = gl.createTexture();
    // One more than there are layers: what stands still is drawn there in
    // parts, one a picture, so that no picture waits for all of it, and then
    // takes the place of the one it is of.
    const slots = LAYERS.length + 1;
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.map);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.DEPTH_COMPONENT16, SIZE, SIZE, slots);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, k, gl.LINEAR);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, k, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.activeTexture(gl.TEXTURE0);
    this.targets = Array.from({ length: slots }, (_, k) => {
      const f = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, this.map, 0, k);
      gl.drawBuffers([gl.NONE]);
      return f;
    });
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.layers = LAYERS.map((l, k) => ({ ...l, slot: k, at: null, key: null }));
    this.spare = LAYERS.length;
    this.job = null; // the layer being drawn anew: {k, at, key, part}
    this.matrices = new Float32Array(16 * LAYERS.length);
  }

  // Towards the sun (engine/sky.js's lightOf). As it goes round, what stands
  // still is drawn again each quarter of a degree.
  aim(sun) {
    if (this.sun && Math.hypot(...sun.map((v, i) => v - this.sun[i])) < 0.004) return;
    this.sun = sun;
    const [x, y] = sun, h = Math.hypot(x, y) || 1;
    this.right = [y / h, -x / h, 0];
    this.up = [-this.right[1] * -sun[2], -sun[2] * this.right[0], -(sun[0] * this.right[1] - sun[1] * this.right[0])];
    for (const l of this.layers) l.at = null;
  }

  // The layers for this camera. key: what stands still is another when this
  // is; draw(k, view, at, part): draws that part of what throws shadows in
  // layer k, as seen by view (scenery.js's lens, as far as its `sight` reads
  // it) from `at`. late: no hurry: also a first time in parts, as no shadow
  // shows yet. who: [x, y] of the riders and who else moves. True: every layer has been drawn.
  frame(cam, key, draw, late = false, who = []) {
    const r = closest(cam, who);
    Object.assign(this.layers[0], { r, ahead: r - 2 });
    // The camera as drawn: heights EX times as big, above the sea.
    const eye = [cam.x, cam.y, cam.z - cam.ground * (1 - EX)], foot = cam.ground * EX;
    let most = 1; // of those to draw again in parts the one that lags most, so that at speed the nearer does not keep the further waiting
    this.layers.forEach((l, k) => {
      const want = [cam.x + Math.sin(cam.yaw) * l.ahead, cam.y + Math.cos(cam.yaw) * l.ahead, foot], off = l.at ? Math.hypot(...want.map((v, i) => v - l.at[i])) / l.r : Infinity;
      if (!k || (off > LEAPS && !late)) {
        l.at = this.#middle(l, want);
        l.key = key;
        if (this.job?.k === k) this.job = null;
        for (let part = 0; part < (l.parts || 1); part++) this.#draw(k, l.slot, l.at, part, draw);
      } else if (!this.job?.part && (l.key !== key ? Infinity : off / MOVES) > most) {
        most = l.key !== key ? Infinity : off / MOVES;
        this.job = { k, at: this.#middle(l, want), key, part: 0 };
      }
    });
    const { job } = this, l = this.layers[job?.k];
    if (job) {
      this.#draw(job.k, this.spare, job.at, job.part++, draw);
      if (job.part === l.parts) {
        [l.slot, this.spare] = [this.spare, l.slot];
        Object.assign(l, { at: job.at, key: job.key });
        this.job = null;
      }
    }
    this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, null);
    this.layers.forEach((l, k) => { if (l.at) this.matrices.set(this.#matrix(l, eye.map((v, i) => v - l.at[i]), 0.5, 0.5), k * 16); });
    return this.layers.every(l => l.at);
  }

  // The middle of a layer nearest to `want` on whole pixels: what stands still throws the same shadow each time.
  #middle({ r }, want) {
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], p = (2 * r) / SIZE;
    const a = Math.round(dot(this.right, want) / p) * p, b = Math.round(dot(this.up, want) / p) * p, c = dot(this.sun, want);
    return [0, 1, 2].map(i => this.right[i] * a + this.up[i] * b + this.sun[i] * c);
  }

  #draw(k, slot, at, part, draw) {
    const { gl } = this, l = this.layers[k];
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.targets[slot]);
    gl.viewport(0, 0, SIZE, SIZE);
    if (!part) gl.clear(gl.DEPTH_BUFFER_BIT);
    // Twice all of it: the same place on the map, and 2 m ahead for `sight`, not behind.
    const m = this.#matrix(l, [0, 0, 0], 2, 0);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(l.slope, 3);
    draw(k, { m, low: -at[2], curve: 0 }, { x: at[0], y: at[1], z: at[2], ground: 0 }, part);
    gl.disable(gl.POLYGON_OFFSET_FILL);
  }

  // From a place (from `off` m beside the layer's middle) to where it lies on its map, times k plus `plus`.
  #matrix({ r }, off, k, plus) {
    const rows = [this.right.map(v => v / r), this.up.map(v => v / r), this.sun.map(v => -v / DEEP)], m = new Float32Array(16);
    rows.forEach((row, i) => {
      for (let c = 0; c < 3; c++) m[c * 4 + i] = row[c] * k;
      m[12 + i] = (row[0] * off[0] + row[1] * off[1] + row[2] * off[2]) * k + plus;
    });
    m[15] = plus ? 1 : k;
    return m;
  }

  // For a program that has SUNLIT.
  tell(u) {
    this.gl.uniform1i(u.uShade, 1);
    this.gl.uniformMatrix4fv(u['uSunM[0]'], false, this.matrices);
    this.gl.uniform1fv(u['uSlot[0]'], this.layers.map(l => l.slot));
  }

  close() {
    for (const f of this.targets) this.gl.deleteFramebuffer(f);
    this.gl.deleteTexture(this.map);
  }
}
