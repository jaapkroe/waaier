// My own rider in the settings, as the 3D world has it (rider3d.js): on a
// small canvas of its own, turning slowly as it pedals, or by a swipe; for
// who asked for less motion only by a swipe. Without WebGL2 the flat rider of
// the drawn road (rider2d.js), from behind. It draws only while it is on the
// screen; stop() gives its GPU memory back.
import { T, fill, h } from '../ui.js';
import { indexed } from './indexed.js';
import { cyclist } from './rider2d.js';
import { BONES_N, BUILT, DRESS, LOOKS, PARTS, RIDER_CORNER, lookFor, pose, riderModel } from './rider3d.js';

const TURN = (Math.PI * 2) / 18; // rad a second
const SWIPE = 0.012;             // rad a px
const REST = 2.5;                // s it stays as it was turned
const FROM = 0.75;               // at first: from behind, a little from the side
const RPM = 50;
const MIDDLE = [0, 0.085, 0.77], FAR = 6, UP = 0.16, TALL = 2.04, WIDE = 1.95; // m: what it turns about; the camera, and how much it sees

const VS = `#version 300 es
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aN;
layout(location = 2) in vec2 aOf; // the bone and the part
uniform mat4 uBone[${BONES_N}];
uniform vec2 uTurn; // the cosine and the sine
uniform vec2 uZoom;
uniform float uGirth;
uniform float uGlasses;
out vec3 vOn;
out vec3 vOnN;
out vec3 vN;
flat out int vPart;
const float BUILT[${BONES_N}] = float[](${BUILT.map(b => (b ? '1.0' : '0.0'))});
vec3 turned(vec3 p) { return vec3(p.x * uTurn.x + p.y * uTurn.y, p.y * uTurn.x - p.x * uTurn.y, p.z); }
void main() {
  int bone = int(aOf.x + 0.5);
  vPart = int(aOf.y + 0.5);
  vOn = aPos;
  vOnN = aN;
  mat4 b = uBone[bone];
  vec3 p = turned((b * vec4(aPos.xy * mix(1.0, uGirth, BUILT[bone]), aPos.z, 1.0)).xyz - vec3(${MIDDLE.map(v => v.toFixed(3))}));
  vN = turned(normalize(mat3(b) * aN));
  const float c = ${Math.cos(UP).toFixed(5)}, s = ${Math.sin(UP).toFixed(5)};
  float far = ${FAR.toFixed(1)} + p.y * c - p.z * s;
  gl_Position = vec4(p.x * uZoom.x, (p.z * c + p.y * s) * uZoom.y, (far - ${FAR.toFixed(1)}) * 0.3, far / ${FAR.toFixed(1)});
  if (vPart == ${PARTS.findIndex(p => p.name === 'lens')} && uGlasses < 0.5) gl_Position = vec4(0.0, 0.0, -2.0, 1.0);
}`;
// Lit by the sky, and a sun over the shoulder of who looks; the last part is its shadow on the ground.
const FS = `#version 300 es
precision mediump float;
in highp vec3 vOn;
in vec3 vOnN;
in vec3 vN;
flat in int vPart;
uniform vec3 uPaint[${LOOKS.length}];
out vec4 o;
${DRESS}
void main() {
  if (vPart == ${PARTS.length}) {
    highp vec2 p = (vOn.xy - vec2(0.0, 0.085)) / vec2(0.26, 0.92);
    float a = 0.32 * smoothstep(1.0, 0.25, dot(p, p));
    o = vec4(vec3(0.08, 0.15, 0.2) * a, a);
    return;
  }
  int kit;
  float two, dim;
  int c = dress(vPart, vOn, normalize(vOnN), kit, two, dim);
  vec3 n = normalize(vN), col = pow(mix(uPaint[c], uPaint[L_ACCENT], two) * dim, vec3(2.2)), toSun = vec3(-0.46, -0.6, 0.65);
  float sun = max(0.0, dot(n, toSun));
  col *= 0.42 + 0.2 * n.z + 0.72 * sun + 0.12 * max(0.0, n.x);
  col += shine(c, n, vec3(0.0, -${Math.cos(UP).toFixed(5)}, ${Math.sin(UP).toFixed(5)}), toSun, vec3(0.8), vec3(0.6, 0.68, 0.75)) * min(dim, 1.0);
  o = vec4(pow(min(col, 1.0), vec3(1.0 / 2.2)), 1.0);
}`;

// The GPU's part: draw(look, bones, turn) on a canvas, or null where there is no WebGL2.
function three(canvas) {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, powerPreference: 'low-power' });
  if (!gl) return null;
  const p = gl.createProgram();
  for (const [kind, text] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) {
    const s = gl.createShader(kind);
    gl.shaderSource(s, text);
    gl.compileShader(s);
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.warn('fitting', gl.getProgramInfoLog(p)); return null; }
  gl.useProgram(p);
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const u = Object.fromEntries(['uBone[0]', 'uTurn', 'uZoom', 'uGirth', 'uGlasses', 'uPaint[0]', 'uDesign', 'uCut'].map(k => [k, gl.getUniformLocation(p, k)]));
  const ground = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]].flatMap(([x, y]) => [x * 0.3, 0.085 + y, 0, 0, 0, 1, 0, PARTS.length]);
  const bodies = [];
  const body = woman => {
    const { data, idx } = indexed(Float32Array.from([...riderModel(woman, true), ...ground]), RIDER_CORNER), vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    [[3, 0], [3, 12], [2, 24]].forEach(([n, at], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, RIDER_CORNER * 4, at); });
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    return { vao, n: idx.length, type: idx.BYTES_PER_ELEMENT > 2 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT };
  };
  return {
    draw(look, bones, turn) {
      const { width: w, height: hgt } = canvas, k = Math.min(hgt / TALL, w / WIDE) * 2, b = (bodies[look.woman ? 1 : 0] ||= body(look.woman));
      gl.viewport(0, 0, w, hgt);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.bindVertexArray(b.vao);
      gl.uniformMatrix4fv(u['uBone[0]'], false, bones);
      gl.uniform2f(u.uTurn, Math.cos(turn), Math.sin(turn));
      gl.uniform2f(u.uZoom, k / w, k / hgt);
      gl.uniform1f(u.uGirth, look.girth);
      gl.uniform1f(u.uGlasses, look.glasses ? 1 : 0);
      gl.uniform3fv(u['uPaint[0]'], look.paint);
      gl.uniform1f(u.uDesign, look.design);
      gl.uniform4fv(u.uCut, look.cut);
      gl.drawElements(gl.TRIANGLES, b.n, b.type, 0);
    },
    stop() { gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
}

export function fitting() {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const el = h('div', { class: 'fit', role: 'img',
    'aria-label': T('Je renner, zoals de anderen je zien. Veeg om te draaien.', 'Your rider, as the others see you. Swipe to turn.') });
  let canvas, gpu, flat, look, raf = 0, last = 0, turn = FROM, legs = 0.9, rest = 0, stale = true, grip = null;
  const open = with3d => {
    canvas = h('canvas');
    gpu = with3d ? three(canvas) : null;
    // A canvas that had a WebGL2 context gives no other.
    if (!gpu) { if (with3d) canvas = h('canvas'); flat = canvas.getContext('2d'); }
    canvas.addEventListener('webglcontextlost', () => { if (gpu) { gpu = null; open(false); stale = true; } });
    fill(el, canvas);
  };
  const frame = t => {
    raf = 0;
    if (!el.isConnected) return;
    raf = requestAnimationFrame(frame);
    if (t - last < 30) return;
    const dt = last ? Math.min(0.1, (t - last) / 1000) : 0, ratio = Math.min(2, devicePixelRatio || 1);
    last = t;
    if (!still) {
      legs += dt * (RPM / 60) * Math.PI * 2;
      if (grip === null && (rest -= dt) <= 0) turn += TURN * dt;
    }
    const [w, hgt] = [Math.round(canvas.clientWidth * ratio), Math.round(canvas.clientHeight * ratio)];
    if (!w || !hgt || (still && !stale && canvas.width === w && canvas.height === hgt)) return;
    if (canvas.width !== w || canvas.height !== hgt) Object.assign(canvas, { width: w, height: hgt });
    stale = false;
    if (gpu) { gpu.draw(look, pose(legs, legs * 0.8, {}, look), turn); return; }
    flat.clearRect(0, 0, w, hgt);
    cyclist(flat, w / 2, hgt * 0.94, hgt / 1.95, look, legs);
  };
  el.addEventListener('pointerdown', e => { grip = e.clientX; el.setPointerCapture(e.pointerId); });
  el.addEventListener('pointermove', e => {
    if (grip === null) return;
    turn -= (e.clientX - grip) * SWIPE;
    [grip, rest, stale] = [e.clientX, REST, true];
  });
  for (const k of ['pointerup', 'pointercancel']) el.addEventListener(k, () => { grip = null; });
  return {
    el,
    // r: a rider as ride.js gives the picture.
    show(r) {
      if (!canvas) open(true);
      const now = lookFor(r);
      stale ||= now !== look;
      look = now;
      if (!raf) { last = 0; raf = requestAnimationFrame(frame); }
      return el;
    },
    // What it draws, and how, for the checks.
    get drawn() { return { look, three: !!gpu, turn }; },
    stop() { cancelAnimationFrame(raf); const g = gpu; gpu = null; g?.stop(); },
  };
}
