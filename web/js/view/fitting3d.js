// The GPU's part of my own rider in the settings (fitting.js), fetched when that is first shown.
import { LOOKS } from './rider3d.js';
import { ATTRIBUTES, DRESS, PARTS, RIDER_CORNER, laidOut, packed, riderModel } from './body3d.js';
import { bound } from './human.js';
import { indexed } from './indexed.js';

const MIDDLE = [0, 0.085, 0.77], FAR = 6, UP = 0.16, TALL = 2.04, WIDE = 1.95; // m: what it turns about; the camera, and how much it sees

const VS = `#version 300 es
${ATTRIBUTES}
uniform vec2 uTurn; // the cosine and the sine
uniform vec2 uZoom;
out vec3 vOn;
out vec3 vOnN;
out vec3 vN;
out vec3 vAt;
flat out int vPart;
out float vSees;
vec3 turned(vec3 p) { return vec3(p.x * uTurn.x + p.y * uTurn.y, p.y * uTurn.x - p.x * uTurn.y, p.z); }
void main() {
  vPart = int(aOf.x + 0.5);
  vSees = aOf.y;
  vOn = aOn;
  vOnN = aFaces;
  vec3 p, n;
  stands(p, n);
  p = turned(p - vec3(${MIDDLE.map(v => v.toFixed(3))}));
  vN = turned(n);
  vAt = p;
  const float c = ${Math.cos(UP).toFixed(5)}, s = ${Math.sin(UP).toFixed(5)};
  float far = ${FAR.toFixed(1)} + p.y * c - p.z * s;
  gl_Position = vec4(p.x * uZoom.x, (p.z * c + p.y * s) * uZoom.y, (far - ${FAR.toFixed(1)}) * 0.3, far / ${FAR.toFixed(1)});
  if (!worn()) gl_Position = vec4(0.0, 0.0, -2.0, 1.0);
}`;
// Lit by the sky, and a sun over the shoulder of who looks; the last part is its shadow on the ground.
const FS = `#version 300 es
precision mediump float;
in highp vec3 vOn;
in vec3 vOnN;
in vec3 vN;
in highp vec3 vAt;
flat in int vPart;
in float vSees;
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
  float two, dim, high;
  int c = dress(vPart, vOn, normalize(vOnN), kit, two, dim, high);
  vec3 n = raised(normalize(vN), vAt, high), col = pow(mix(uPaint[c], uPaint[L_ACCENT], two) * dim, vec3(2.2)), toSun = vec3(-0.46, -0.6, 0.65);
  vec3 sun = through(c, dot(n, toSun));
  col *= (0.42 + 0.2 * n.z) * openTo(c, vSees) + 0.72 * sun + 0.12 * max(0.0, n.x);
  col += shine(c, n, vec3(0.0, -${Math.cos(UP).toFixed(5)}, ${Math.sin(UP).toFixed(5)}), toSun, vec3(0.8), vec3(0.6, 0.68, 0.75)) * min(dim, 1.0);
  o = vec4(pow(min(col, 1.0), vec3(1.0 / 2.2)), 1.0);
}`;

// The GPU's part: draw(look, bones, turn) on a canvas, or null where there is no WebGL2.
export function three(canvas) {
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
  const u = Object.fromEntries(['uBone[0]', 'uTurn', 'uZoom', 'uHeavy', 'uGlasses', 'uPaint[0]', 'uDesign', 'uCut'].map(k => [k, gl.getUniformLocation(p, k)]));
  const ground = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]
    .flatMap(([x, y]) => [x * 0.3, 0.085 + y, 0, 0, 0, 1, PARTS.length, 1, 0, 0, 0, 0, 1, 0, 0, 0, x * 0.3, 0.085 + y, 0, 0, 0, 1, 0, 0, 0]);
  const bodies = [];
  const body = woman => {
    const { data, idx } = indexed(Float32Array.from([...riderModel(woman, true), ...ground]), RIDER_CORNER), vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, packed(data), gl.STATIC_DRAW);
    laidOut(gl);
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
      gl.uniformMatrix4fv(u['uBone[0]'], false, bound(bones, look.woman));
      gl.uniform2f(u.uTurn, Math.cos(turn), Math.sin(turn));
      gl.uniform2f(u.uZoom, k / w, k / hgt);
      gl.uniform1f(u.uHeavy, look.heavy);
      gl.uniform1f(u.uGlasses, look.glasses ? 1 : 0);
      gl.uniform3fv(u['uPaint[0]'], look.paint);
      gl.uniform1f(u.uDesign, look.design);
      gl.uniform4fv(u.uCut, look.cut);
      gl.drawElements(gl.TRIANGLES, b.n, b.type, 0);
    },
    stop() { gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
}
