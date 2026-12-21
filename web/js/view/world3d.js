// The world along a route in 3D: the ground, the road, houses
// and trees as triangles on the GPU (WebGL2), built once by a worker at the
// start (engine/scenery.js), or a long route's a piece at a time as the
// rider goes, and from then on only drawn, with the riders (rider3d.js), the
// signs and the sun's shadows (shadows.js); the names and the rain go over it
// on the drawn world's own canvas. While it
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
import { BACK, EX, Ground, KINDS, Pace, TREES, camera, drawnWith, firstTime, half, heldAt, hidden, lens, pathAt, placer, room, sight } from '../engine/scenery.js';
import { lightOf } from '../engine/sky.js';
import { hex } from '../engine/things.js';
import { store } from '../store.js';
import { pieces, served } from '../worlds.js';
import { KIND, Photo, photo3d } from './photo.js';
import { BONES_N, PAINTS, pose, riderModel } from './rider3d.js';
import { SHADED, Shadows } from './shadows.js';
import { CORNER, NEAR_AT, TREE_IN, TREE_PART, leaves, model } from './trees3d.js';
import { rain, tag } from './world.js';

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
// The light on what faces n, for what turns: as sky.js's shade (uLight: its amb and norm).
const BRIGHT = `uniform vec3 uSunAt;
uniform vec2 uLight;
float bright(vec3 n) { return (uLight.x + (1.0 - uLight.x) * 1.25 * max(0.0, dot(n, uSunAt))) * uLight.y; }`;

// For the photo look (photo.js), with PAINT defined: each program that
// draws the world also writes, in three more pictures, the kind of thing
// (uKind), how level its face is, the grain of the world where it is, how
// far it is, and how much light its shadow leaves. The vertex shaders give
// what the grain is of (vAt), the kind of land, which part of which rider
// (vPart: 1 + 16 × uWho + its bone), and where on that part it is (vOwn).
const SEEN_VS = `#ifdef PAINT
out highp vec3 vAt;
flat out float vLand;
flat out float vPart;
out highp vec3 vOwn;
#endif`;
const SEEN_FS = `#ifdef PAINT
precision highp float;
precision highp int;
in highp vec3 vAt;
flat in float vLand;
flat in float vPart;
in highp vec3 vOwn;
uniform float uKind;
layout(location = 1) out vec4 oG;
layout(location = 2) out vec4 oD;
layout(location = 3) out vec4 oS;
uint mixed(uvec3 v) { v = v * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; return v.x; }
float lattice(ivec3 c) { return float(mixed(uvec3(c + 1000000)) >> 8) / 16777216.0; }
float smoothed(vec3 p) {
  ivec3 c = ivec3(floor(p)); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  vec4 a = vec4(lattice(c), lattice(c + ivec3(1, 0, 0)), lattice(c + ivec3(0, 1, 0)), lattice(c + ivec3(1, 1, 0)));
  vec4 b = vec4(lattice(c + ivec3(0, 0, 1)), lattice(c + ivec3(1, 0, 1)), lattice(c + ivec3(0, 1, 1)), lattice(c + ivec3(1, 1, 1)));
  vec4 m = mix(a, b, f.z); vec2 n = mix(m.xy, m.zw, f.y); return mix(n.x, n.y, f.x);
}
// Grain of the world, as big as some pixels: of the two sizes nearest that, as far as each is.
float grain(vec3 p, float pixels) {
  float s = log2(max(1e-4, pixels * sqrt(length(dFdx(p)) * length(dFdy(p))))), l = floor(s);
  return mix(smoothed(p / exp2(l)), smoothed(p / exp2(l + 1.0) + 17.0), s - l);
}
#else
precision mediump float;
#endif`;
// The end of such a fragment shader: lit, the colour before its shadow.
const seenEnd = lit => `#ifdef PAINT
  vec3 face = normalize(cross(dFdx(vP), dFdy(vP)));
  oG = vec4(uKind / 255.0, abs(face.z), grain(vAt, 2.5), grain(vAt, 14.0));
  oD = vec4(length(vP), vOwn);
  oS = vec4(clamp(dot(o.rgb, vec3(1.0)) / max(dot(${lit}, vec3(1.0)), 0.01), 0.0, 1.0), vLand / 255.0, vPart / 255.0, 1.0);
#endif`;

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
out vec3 vP; // for SHADED
${SEEN_VS}
${LIT}
void main() {
  vec3 p = vec3(aPos.xy - uCam.xy, uBase + (aPos.z - uBase) * ${EX.toFixed(3)} - uCam.z);
  float d = length(p);
  p.z += uLift * (1.0 + d * 0.004);
  gl_Position = uM * vec4(p, 1.0);
  vP = p;
  vCol = mix(lit(aCol.rgb), uHaze, 1.0 - exp(-d / uFog));
#ifdef PAINT
  vAt = aPos; vLand = aCol.a * 255.0; vPart = 0.0; vOwn = vec3(0.0);
#endif
}`;

const TREE_VS = `#version 300 es
${TREE_IN}
uniform mat4 uM;
uniform vec3 uCam;
uniform vec2 uEye; // where the camera is
uniform float uBase;
uniform vec3 uHaze;
uniform float uFog;
uniform float uFar;
uniform float uNear; // NEAR_AT
uniform vec3 uTint;
uniform float uSat;
uniform mediump float uBare; // as TREE_FS has it
out vec3 vCol;
out vec3 vP;
out vec3 vN;
out vec3 vLeaf;
${SEEN_VS}
${LIT}
${BRIGHT}
void main() {
  vec3 b = vec3(aAt.xy - uCam.xy, uBase + (aAt.z - uBase) * ${EX.toFixed(3)} - uCam.z);
  float d = length(b), size = aAt.w * smoothstep(uFar, uFar * 0.7, d);
  float grow = uNear > 0.0 ? 1.0 - smoothstep(uNear * 0.7, uNear, distance(aAt.xy, uEye)) : 0.0;
${TREE_PART}
  vP = b + q * size;
  vN = n;
  gl_Position = size > 0.05 ? uM * vec4(vP, 1.0) : vec4(0.0, 0.0, -2.0, 1.0);
  // A bare crown's twigs (uBare 2, TREE_FS) of one light all over: no faces to be seen in the haze.
  col *= uBare > 1.5 ? 0.75 : bright(n) * tone;
  vCol = mix(lit(col), uHaze, 1.0 - exp(-d / uFog));
#ifdef PAINT
  vAt = aAt.xyz + q * size; vLand = 0.0; vPart = 0.0; vOwn = vec3(0.0);
#endif
}`;

const FLAT_FS = `#version 300 es
${SEEN_FS}
in vec3 vCol;
layout(location = 0) out vec4 o;
${SHADED}
void main() {
  o = vec4(shaded(vCol), 1.0);
${seenEnd('vCol')}
}`;

// A bare tree's crown, in winter, is a haze of twigs that what lies behind
// shows through: drawn last, over the sky, a little of its colour over what
// is there (TWIGS), as often as the crown's faces lie over each other, so
// thicker where its lumps meet. Not a pattern of the screen's pixels, which
// lines up from crown to crown, the more so at a lower sharpness. uBare: 0
// the whole tree; 1 but that haze; 2 only it.
// Of a card (vLeaf) what its picture leaves open is open: alpha says how
// much of the pixel a leaf covers, the more of it kept the smaller it is.
const TWIGS = 0.35;
const TREE_FS = `#version 300 es
${SEEN_FS}
in vec3 vCol;
in vec3 vN;
in highp vec3 vLeaf;
uniform mediump float uBare;
uniform sampler2D uLeaves;
layout(location = 0) out vec4 o;
${SHADED}
void main() {
  bool crown = abs(vLeaf.z) < 0.5;
  if (uBare > 0.5 && crown == (uBare < 1.5)) discard;
  vec3 c = vCol;
  float a = 1.0;
  if (vLeaf.z > 0.5) {
    vec4 t = texture(uLeaves, vLeaf.xy);
    highp vec2 at = vLeaf.xy * vec2(textureSize(uLeaves, 0)), x = dFdx(at), y = dFdy(at);
    a = t.a * (1.0 + 0.25 * max(0.0, 0.5 * log2(max(dot(x, x), dot(y, y)))));
    a = clamp((a - 0.5) / max(fwidth(a), 0.0001) + 0.5, 0.0, 1.0);
    // A card seen from its side is but a spike: it goes.
    a *= smoothstep(0.08, 0.3, abs(dot(normalize(cross(dFdx(vP), dFdy(vP))), normalize(vP))));
#ifdef PAINT
    // Not smoothed over more samples a pixel: a leaf is there or not.
    if (a < 0.5) discard;
#else
    if (a < 0.1) discard;
#endif
    c *= t.rgb / max(t.a, 0.01);
  }
  o = uBare > 1.5 ? vec4(c, ${TWIGS.toFixed(2)}) : vec4(shaded(c, normalize(vN), vLeaf.z < -0.5 ? 1.0 : 4.0), a);
${seenEnd('c')}
}`;

// For the sun's maps (shadows.js), which keep only how far it sees: of a
// bare tree the boughs.
const PLAIN = 'in highp vec3 vP;\nvec3 shaded(vec3 c) { return c; }\nvec3 shaded(vec3 c, vec3 n, float k) { return c; }'; // for SHADED where there are no shadows
const DEPTH_FS = `#version 300 es
precision mediump float;
void main() {}`;
const TREE_DEPTH_FS = `#version 300 es
precision mediump float;
in highp vec3 vLeaf;
uniform float uBare;
uniform sampler2D uLeaves;
void main() { if ((uBare > 0.5 && abs(vLeaf.z) < 0.5) || (vLeaf.z > 0.5 && texture(uLeaves, vLeaf.xy).a < 0.5)) discard; }`;

// A rider (rider3d.js): its bones from uAt, the road under the bike; the
// light is worked out here, as it moves.
const RIDER_VS = `#version 300 es
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aN;
layout(location = 2) in vec2 aOf; // the bone and the paint
uniform mat4 uM;
uniform vec3 uAt;
uniform mat4 uBone[${BONES_N}];
uniform vec3 uPaint[${PAINTS.length}];
uniform vec3 uHaze;
uniform highp float uFog;
uniform vec3 uTint;
uniform float uSat;
out vec3 vCol;
out vec3 vP;
${SEEN_VS}
#ifdef PAINT
uniform float uWho;
#endif
${LIT}
${BRIGHT}
void main() {
  mat4 b = uBone[int(aOf.x + 0.5)];
  vec3 p = uAt + (b * vec4(aPos, 1.0)).xyz, n = normalize(mat3(b) * aN);
  gl_Position = uM * vec4(p, 1.0);
  vP = p;
  vCol = mix(lit(min(uPaint[int(aOf.y + 0.5)] * bright(n), 1.0)), uHaze, 1.0 - exp(-length(p) / uFog));
#ifdef PAINT
  vAt = aPos + aOf.x * 3.0; vLand = 0.0; vPart = 1.0 + uWho * 16.0 + floor(aOf.x + 0.5); vOwn = aPos;
#endif
}`;

// A dim patch on the road under a rider, under any sky; and a sign, a
// picture on a board that faces the camera.
const BOARD_VS = `#version 300 es
layout(location = 0) in vec2 aXY; // -0.5..0.5 across, 0..1 up
uniform mat4 uM;
uniform vec3 uAt;
uniform vec3 uSide;
uniform vec3 uUp;
out vec2 vXY;
out highp float vFar;
void main() {
  vec3 p = uAt + uSide * aXY.x + uUp * aXY.y;
  gl_Position = uM * vec4(p, 1.0);
  vXY = aXY;
  vFar = length(p);
}`;
const PATCH_FS = `#version 300 es
precision mediump float;
in vec2 vXY;
out vec4 o;
void main() { o = vec4(0.0, 0.0, 0.0, 0.35 * smoothstep(0.5, 0.1, length(vXY - vec2(0.0, 0.5)))); }`;
const SIGN_FS = `#version 300 es
precision mediump float;
in vec2 vXY;
in highp float vFar;
uniform sampler2D uPicture;
uniform vec3 uHaze;
uniform highp float uFog;
uniform vec3 uTint;
out vec4 o;
void main() {
  vec4 c = texture(uPicture, vec2(vXY.x + 0.5, 1.0 - vXY.y));
  if (c.a < 0.02) discard;
  o = vec4(mix(c.rgb / c.a * uTint, uHaze, 1.0 - exp(-vFar / uFog)), c.a);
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
layout(location = 0) out vec4 o;
#ifdef PAINT
layout(location = 1) out vec4 oG;
layout(location = 2) out vec4 oD;
layout(location = 3) out vec4 oS;
#endif
void main() {
  float t = clamp((vY - uHorizon) / max(0.05, 1.0 - uHorizon), 0.0, 1.0);
  o = vec4(vY < uHorizon ? uHaze : mix(uLow, uTop, sqrt(t)), 1.0);
#ifdef PAINT
  oG = vec4(0.0); oD = vec4(0.0); oS = vec4(1.0, 0.0, 0.0, 1.0);
#endif
}`;

export class World3D {
  // overlay: the drawn World, whose canvas the names go on. id: worldOf's.
  // sky: the season, time and weather (engine/sky.js's skyOf); none: a
  // summer's day. lines: those across the road (engine/lines.js). inputs:
  // its programs also write what the painter sees (PAINT), as in the photo
  // look. Nothing is built until go(d) says where the rider is.
  constructor(overlay, id, route, sky = null, lines = [], { inputs = false } = {}) {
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
    // The photo look, where chosen (asked) and WebGPU is: until it paints, the world as it is.
    this.asked = photo3d();
    this.photo = this.asked && navigator.gpu && !this.failed ? new Photo(this) : null;
    this.inputs = inputs || !!this.photo;
    this.target = null; // where it draws instead of its canvas: {f, w, h, twigs} (photo.js's targetOf)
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
    this.c.hidden = !this.ready || !!this.photo?.shown;
    if (this.photo) this.photo.c.hidden = !this.ready || !this.photo.shown;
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

  // Too slow for a sharpness of 1: then without shadows and loose leaves too;
  // not for the painter, that learned with them.
  get plain() { return this.scale < 1 && this.coarser && !this.photo?.shown; }

  // The next sharpness, round: the meter's tap.
  sharper() {
    const most = Math.max(1, devicePixelRatio || 1);
    const steps = [...new Set([...SCALES.filter(s => s < most), most])];
    const now = steps.findIndex(s => s >= this.chosen - 0.01);
    store.set('scale3d', steps[(now + 1) % steps.length]);
    this.drawn = '';
  }

  close() {
    this.photo?.close();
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
      Object.assign(this, { path: { lane: m.lane, leeway: m.leeway }, fog: m.fog, land: m.land, by: m.by, bare: new Set(m.bare) });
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
    for (const g of p.signs) if (g.map) gl.deleteTexture(g.map);
  }

  // paint: with what the painter sees, where the world has its inputs.
  #program(vs, fs, paint = false) {
    const gl = this.gl;
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, paint && this.inputs ? src.replace('#version 300 es\n', '#version 300 es\n#define PAINT\n') : src);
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
    // Shadows where the sun is seen, and not at the lowest detail.
    if (this.detail > 0 && this.L.clouds.grey < 0.5) this.shadows = new Shadows(gl, this.L.sun);
    const seen = fs => (this.shadows ? fs : fs.replace(SHADED, PLAIN));
    this.mesh = this.#program(MESH_VS, seen(FLAT_FS), true);
    this.tree = this.#program(TREE_VS, seen(TREE_FS), true);
    this.rider = this.#program(RIDER_VS, seen(FLAT_FS), true);
    if (this.shadows) this.casts = { mesh: this.#program(MESH_VS, DEPTH_FS), tree: this.#program(TREE_VS, TREE_DEPTH_FS), rider: this.#program(RIDER_VS, DEPTH_FS) };
    this.patch = this.#program(BOARD_VS, PATCH_FS);
    this.sign = this.#program(BOARD_VS, SIGN_FS);
    this.skyP = this.#program(SKY_VS, SKY_FS, true);
    const vao = (data, ...sizes) => {
      const v = gl.createVertexArray(), all = sizes.reduce((a, b) => a + b, 0);
      gl.bindVertexArray(v);
      buffer(data);
      let at = 0;
      sizes.forEach((n, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, all * 4, at * 4); at += n; });
      return Object.assign(v, { n: data.length / all });
    };
    this.riderVaos = [false, true].map(woman => vao(riderModel(woman), 3, 3, 2));
    this.boardVao = vao(new Float32Array([-0.5, 0, 0.5, 0, 0.5, 1, -0.5, 0, 0.5, 1, -0.5, 1]), 2);
    this.skyVao = vao(new Float32Array([-1, -1, 3, -1, -1, 3]), 2);
    // Of each kind of tree its models (in full, and plain), and the leaves of those near (#leafy).
    const bare = new Set(m.bare);
    this.models = {};
    this.leaf = {};
    for (const kind of TREES) {
      const [full, plain] = [false, true].map(far => model(kind, far, this.detail, bare.has(kind)));
      this.models[kind] = [full, plain].map(({ core }) => ({ shape: buffer(core), n: core.length / CORNER }));
      if (!full.cards.length) continue;
      const shape = buffer(full.cards), inst = buffer(new Float32Array(8)), v = gl.createVertexArray();
      gl.bindVertexArray(v);
      this.#tree(shape, inst);
      this.leaf[kind] = { vao: v, inst, n: full.cards.length / CORNER, trees: 0 };
    }
    this.leaves = gl.createTexture();
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.leaves);
    this.#image(leaves());
    gl.activeTexture(gl.TEXTURE0);
    gl.bindVertexArray(null);
    this.timer = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    this.queries = [];
  }

  // What a tree's vertex array reads: its model's corners (trees3d.js's TREE_IN), and the trees.
  #tree(shape, inst) {
    const { gl } = this;
    gl.bindBuffer(gl.ARRAY_BUFFER, shape);
    [0, 1, 4].forEach((a, i) => { gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 4, gl.FLOAT, false, CORNER * 4, i * 16); });
    gl.bindBuffer(gl.ARRAY_BUFFER, inst);
    for (const a of [2, 3]) { gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 4, gl.FLOAT, false, 32, (a - 2) * 16); gl.vertexAttribDivisor(a, 1); }
  }

  // A canvas into the texture bound, for use at every size; its colours times its alpha.
  #image(c) {
    const { gl } = this;
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
  }

  // The trees near enough for leaves, by kind, onto the GPU: again each
  // STEP m the camera goes, or when a piece comes or goes.
  #leafy() {
    const { gl, cam } = this, STEP = 8, near = this.plain ? 0 : NEAR_AT[this.detail], key = [...this.parts.keys()].join(), was = this.leafAt;
    if (!near || (was?.key === key && Math.hypot(cam.x - was.x, cam.y - was.y) < STEP)) return;
    this.leafAt = { key, x: cam.x, y: cam.y };
    for (const [kind, l] of Object.entries(this.leaf)) {
      const out = [];
      for (const { runs, groves: g, all } of this.parts.values()) for (let i = 0; i < runs[kind].length; i += 3) {
        const [b, first, n] = [runs[kind][i] * 6, runs[kind][i + 1], runs[kind][i + 2]], a = all[kind];
        if (Math.hypot(Math.max(0, g[b] - cam.x, cam.x - g[b + 3]), Math.max(0, g[b + 1] - cam.y, cam.y - g[b + 4])) > near + STEP) continue;
        for (let o = first * 8; o < (first + n) * 8; o += 8) if (Math.hypot(a[o] - cam.x, a[o + 1] - cam.y) < near + STEP) out.push(...a.subarray(o, o + 8));
      }
      l.trees = out.length / 8;
      gl.bindBuffer(gl.ARRAY_BUFFER, l.inst);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(out), gl.DYNAMIC_DRAW);
    }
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
      trees[kind] = this.models[kind].map(({ shape, n }) => { const v = array(); this.#tree(shape, inst); return { vao: v, inst, n }; });
    }
    gl.bindVertexArray(null);
    return {
      vao, buffers, vaos, trees, all: m.trees, runs: m.runs, boxes: m.boxes, near: new Float32Array(m.boxes.length / 6), groves: m.groves,
      groveNear: new Float32Array(m.groves.length / 6), decos: m.decos, decoNear: new Float32Array(m.decos.length / 6), decoFar: m.decoFar,
      ground: new Ground(m.ground, m.ground.data), signs: m.signs,
    };
  }

  // s: as World's: {route, d, dt, eye, riders, wider}
  draw(s) {
    if (!this.ready) return;
    const t0 = performance.now();
    const shown = this.photo?.shown ? this.photo.c : this.c, w = shown.clientWidth, h = shown.clientHeight;
    if (!w || !h) return;
    // The part of the screen the numbers leave free: the picture is made
    // for that, and goes on under them.
    const fr = s.frame && s.frame.w > 40 && s.frame.h > 40 ? s.frame : { x: 0, y: 0, w, h };
    this.cam = camera(this.place, s.d, pathAt(this.path, this.route, s.d, s.eye || 0), this.cam, s.dt || 0.03, room(fr.w, fr.h), BACK + (s.wider || 0), half(fr));
    const view = (this.view = lens(this.cam, w, h, fr)); // view and shown: for photo.js and painter/capture.mjs too
    const cam = this.cam;
    const scale = this.scale;
    const riders = (this.shown = this.#riders(view, w, s));
    const photo = this.photo?.fits(w, h) ? this.photo : null;
    // A piece more or less, or another under the rider (its far ground), is another picture.
    const key = [cam.x.toFixed(2), cam.y.toFixed(2), cam.z.toFixed(2), cam.yaw.toFixed(4), cam.pitch.toFixed(4), w, h, scale, fr.x, fr.y, fr.w, fr.h,
      this.at, !!photo, ...this.parts.keys(), ...riders.flatMap(r => [...r.at, r.turned].map(v => v.toFixed(2)))].join();
    this.frame.drew = key !== this.drawn;
    if (this.frame.drew) {
      this.drawn = key;
      this.#render(view, w, h, scale, riders, photo?.target);
      photo?.paint(view, cam, riders);
    }
    // The time from one picture to the next, while it moves, sets the pace.
    if (this.frame.drew && this.went) this.pace.frame(t0 - this.went, t0);
    this.went = this.frame.drew ? t0 : 0;
    this.#readTimer();
    this.#overlay(riders, w, h, s);
    this.frame.js = performance.now() - t0;
  }

  // The riders in sight: where each is on the picture (q), and in the world
  // (at: x, y and the height as drawn), and its bones there.
  #riders(view, w, s) {
    const { cam } = this, ground = this.parts.get(this.at).ground, out = [];
    for (const r of s.riders) {
      const p = this.place(r.d), off = pathAt(this.path, this.route, r.d, r.side || 0);
      const x = p.x + Math.cos(p.dir) * off, y = p.y - Math.sin(p.dir) * off;
      const q = view.project(x, y, p.z + 0.04);
      const turned = (this.pedal.get(r.id) || 0) + ((r.cadence || 0) / 60) * Math.PI * 2 * (s.dt || 0);
      this.pedal.set(r.id, turned);
      if (!q || q[2] > 300 || (!r.me && hidden(ground, cam, x, y, p.z + 1))) continue;
      // On the road as it is drawn: over the ground (the mesh's uLift), its slope between the wheels.
      const at = [x, y, p.z * EX + 0.1 * (1 + q[2] * 0.004)], up = Math.atan((this.place(r.d + 0.6).z - this.place(r.d - 0.4).z) * EX);
      const ahead = [Math.sin(p.dir) * Math.cos(up), Math.cos(p.dir) * Math.cos(up), Math.sin(up)];
      out.push({ r, q, at, turned, ahead, bones: standing(pose(turned, r.d, r.stand || 0, r.woman), p.dir, up) });
    }
    return out;
  }

  // A sign's picture on the GPU, made when it first comes in sight.
  #picture(g) {
    const { gl } = this, K = 160; // pixels to a metre
    const { w, h, draw } = (g.board = boardOf(g, this.land)), c = document.createElement('canvas'), ctx = c.getContext('2d');
    c.width = w * K;
    c.height = h * K;
    ctx.setTransform(K, 0, 0, K, c.width / 2, c.height);
    draw(ctx);
    g.map = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, g.map);
    this.#image(c);
  }

  // target: where to draw instead of the canvas, what the painter sees too.
  #render(view, w, h, scale, riders, target = this.target) {
    const { gl, cam } = this;
    const W = target ? target.w : Math.round(w * scale), H = target ? target.h : Math.round(h * scale);
    if (!target && this.c.width !== W) this.c.width = W;
    if (!target && this.c.height !== H) this.c.height = H;
    // What the painter is told is drawn; of a rider also which it is.
    const tell = ({ u }, kind, who) => { if (u.uKind) gl.uniform1f(u.uKind, kind); if (u.uWho) gl.uniform1f(u.uWho, who); };
    const ALL = [0, 1, 2, 3].map(i => gl.COLOR_ATTACHMENT0 + i), only = (...k) => target && gl.drawBuffers(ALL.map((b, i) => (k.includes(i) ? b : gl.NONE)));
    const timing = this.timer && this.queries.length < 4 ? gl.createQuery() : null;
    if (timing) gl.beginQuery(this.timer.TIME_ELAPSED_EXT, timing);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    const { L, plain } = this, parts = [...this.parts.values()];
    // How far off each block is, seen by `v` from `c`.
    const look = (v, c) => {
      for (const p of parts) for (const [boxes, near] of [[p.boxes, p.near], [p.groves, p.groveNear], [p.decos, p.decoNear]]) {
        for (let n = 0; n < near.length; n++) near[n] = sight(v, c, boxes, n * 6);
      }
    };
    let tris = 0, draws = 0;
    for (const k of [...KINDS, 'deco', ...TREES]) this.frame[k] = 0;
    // A program of those above for use: seen by `v` from `c`.
    const use = ({ p, u }, v = view, c = cam) => {
      gl.useProgram(p);
      gl.uniformMatrix4fv(u.uM, false, v.m);
      gl.uniform3f(u.uCam, c.x, c.y, c.z);
      gl.uniform1f(u.uBase, c.ground);
      gl.uniform3f(u.uHaze, ...L.haze);
      gl.uniform1f(u.uFog, this.fog);
      gl.uniform3f(u.uTint, ...L.tint);
      gl.uniform1f(u.uSat, L.sat);
      if (u.uShade) this.shadows.tell(u, !plain);
      if (u.uSunAt) { gl.uniform3f(u.uSunAt, ...L.sun); gl.uniform2f(u.uLight, L.amb, L.norm); }
      if (u.uLeaves) { gl.uniform1i(u.uLeaves, 2); gl.uniform2f(u.uEye, cam.x, cam.y); gl.uniform1f(u.uNear, plain ? 0 : NEAR_AT[this.detail]); }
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
    const at = TREES_AT[this.detail];
    // The trees of these kinds, from lo to hi m off, in full or plain; bare: uBare of a kind.
    const trees = (prog, kinds, bare, ways) => {
      for (const kind of kinds) for (const p of parts) for (const [far, lo, hi] of ways) {
        const t = p.trees[kind][far];
        gl.uniform1f(prog.u.uBare, bare(kind));
        tell(prog, KIND.trees + TREES.indexOf(kind));
        gl.bindVertexArray(t.vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, t.inst);
        each(p.runs[kind], lo, hi, (first, count) => {
          gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 32, first * 32);
          gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 32, first * 32 + 16);
          gl.drawArraysInstanced(gl.TRIANGLES, 0, t.n, count);
          tris += (count * t.n) / 3;
          draws++;
          this.frame[kind] += (count * t.n) / 3;
        }, p.groveNear);
      }
    };
    const boughs = kind => (this.bare.has(kind) ? 1 : 0);
    const leafy = prog => {
      if (plain) return;
      for (const [kind, l] of Object.entries(this.leaf)) {
        gl.uniform1f(prog.u.uBare, boughs(kind));
        tell(prog, KIND.trees + TREES.indexOf(kind));
        gl.bindVertexArray(l.vao);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, l.n, l.trees);
        tris += (l.trees * l.n) / 3;
        draws++;
        this.frame[kind] += (l.trees * l.n) / 3;
      }
    };
    this.#leafy();
    const cyclists = (prog, eye) => {
      for (const [j, r] of riders.entries()) {
        const body = this.riderVaos[r.r.woman ? 1 : 0];
        gl.bindVertexArray(body);
        tell(prog, KIND.rider, j);
        gl.uniform3f(prog.u.uAt, ...r.at.map((v, i) => v - eye[i]));
        gl.uniformMatrix4fv(prog.u['uBone[0]'], false, r.bones);
        if (prog.u['uPaint[0]']) gl.uniform3fv(prog.u['uPaint[0]'], PAINTS.flatMap(c => hex(c || r.r.color).map(v => v / 255)));
        gl.drawArrays(gl.TRIANGLES, 0, body.n);
        tris += body.n / 3;
        draws++;
      }
    };
    // What the sun sees: the riders in the first layer, what stands still in
    // the others, its trees in full in the nearer.
    if (!plain) this.shadows?.frame(cam, [...this.parts.keys()].join(), (k, v, c) => {
      const { mesh, tree, rider } = this.casts;
      if (!k) { use(rider, v, c); cyclists(rider, [c.x, c.y, c.z]); return; }
      look(v, c);
      use(mesh, v, c);
      gl.uniform1f(mesh.u.uLift, 0);
      for (const kind of ['near', 'far']) meshes(kind, 0, Infinity, 'near');
      if (k === 1) meshes('deco', 0, Infinity, 'decoNear');
      use(tree, v, c);
      gl.uniform1f(tree.u.uFar, 1e6);
      trees(tree, TREES, boughs, [[k - 1, 0, Infinity]]);
      if (k === 1) leafy(tree);
    });
    look(view, cam);
    if (target) { gl.bindFramebuffer(gl.FRAMEBUFFER, target.f); gl.drawBuffers(ALL); }
    gl.viewport(0, 0, W, H);
    gl.clearColor(...L.haze, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    use(this.mesh);
    for (const kind of KINDS) {
      // The road lies on the ground: 10 cm over it, and more further off,
      // where the depth buffer is coarser; the lines over the road.
      const lift = kind === 'road' ? 1 : kind === 'mark' ? 2 : 0;
      gl.uniform1f(this.mesh.u.uLift, lift ? 0.07 + lift * 0.03 : 0);
      tell(this.mesh, [KIND.land, KIND.road, KIND.lines][lift]);
      if (lift) { gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-lift, -2 * lift); } else gl.disable(gl.POLYGON_OFFSET_FILL);
      meshes(kind, 0, Infinity, 'near');
    }
    // What is drawn only near: windows on their walls, lamps, hedges; a
    // little in front of what they lie on.
    gl.uniform1f(this.mesh.u.uLift, 0);
    tell(this.mesh, KIND.small);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(-1, -3);
    meshes('deco', 0, null, 'decoNear');
    gl.disable(gl.POLYGON_OFFSET_FILL);
    // The riders, each over its patch on the road; as far as its bones know, from the camera.
    const eye = [cam.x, cam.y, cam.z - cam.ground * (1 - EX)], over = (on, write) => { (on ? gl.enable : gl.disable).call(gl, gl.BLEND); gl.depthMask(!on || write); };
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    const board = ({ u }, p, side, up) => {
      gl.uniform3f(u.uAt, ...p.map((v, i) => v - eye[i]));
      gl.uniform3f(u.uSide, ...side);
      gl.uniform3f(u.uUp, ...up);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      draws++;
    };
    use(this.patch);
    over(true, false);
    only(0); // it dims the colour, no more
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(-3, -6);
    gl.bindVertexArray(this.boardVao);
    for (const { at: [x, y, z], ahead: [a, b, c] } of riders) {
      board(this.patch, [x - a * 1.1, y - b * 1.1, z - c * 1.1 + 0.035], [b * 0.8, -a * 0.8, 0], [a * 2.3, b * 2.3, c * 2.3]);
    }
    gl.disable(gl.POLYGON_OFFSET_FILL);
    only(0, 1, 2, 3);
    over(false);
    use(this.rider);
    cyclists(this.rider, eye);
    use(this.tree);
    gl.uniform1f(this.tree.u.uFar, at.far);
    trees(this.tree, TREES, boughs, [[0, 0, at.full], [1, at.full, at.far]]);
    gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    leafy(this.tree);
    gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    gl.useProgram(this.skyP.p);
    gl.bindVertexArray(this.skyVao);
    gl.uniform1f(this.skyP.u.uHorizon, 1 - (2 * view.horizon) / h);
    gl.uniform3f(this.skyP.u.uTop, ...L.top);
    gl.uniform3f(this.skyP.u.uLow, ...L.low);
    gl.uniform3f(this.skyP.u.uHaze, ...L.haze);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    draws++;
    // The signs, each facing the camera; their edges over what is behind. Not
    // for the painter, that would paint their letters.
    use(this.sign);
    over(true, true);
    gl.bindVertexArray(this.boardVao);
    for (const g of target ? [] : parts.flatMap(p => p.signs)) {
      if (Math.abs(g.x - cam.x) > 400 || Math.abs(g.y - cam.y) > 400 || !view.project(g.x, g.y, g.z)) continue;
      if (!g.map) this.#picture(g); else gl.bindTexture(gl.TEXTURE_2D, g.map);
      board(this.sign, [g.x, g.y, g.z * EX], [Math.cos(cam.yaw) * g.board.w, -Math.sin(cam.yaw) * g.board.w, 0], [0, 0, g.board.h]);
    }
    // The twigs of the bare crowns, over all of it (TREE_FS). The painter
    // would paint a shell of glass: to it they only say that a tree is there.
    const bare = TREES.filter(kind => this.bare.has(kind));
    if (bare.length && target?.twigs !== false) {
      use(this.tree);
      over(true, false);
      if (target) gl.disable(gl.BLEND);
      only(1, 2, 3);
      trees(this.tree, bare, () => 2, [[0, 0, at.full], [1, at.full, at.far]]);
      only(0, 1, 2, 3);
    }
    over(false);
    gl.bindVertexArray(null);
    if (target) gl.bindFramebuffer(gl.FRAMEBUFFER, null);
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

  // The names and the rain, on the 2D canvas over the GPU's.
  #overlay(riders, w, h, s) {
    const { c, ctx } = this.ov;
    const ratio = Math.min(2, devicePixelRatio || 1);
    if (c.width !== Math.round(w * ratio)) c.width = Math.round(w * ratio);
    if (c.height !== Math.round(h * ratio)) c.height = Math.round(h * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, w, h);
    c.riders = riders.map(({ r, q }) => ({ id: r.id, x: q[0], y: q[1], k: q[3] })); // who was drawn where, for the checks
    // Names: mine first (only the wide view gives me one), the front
    // rider's, then from near to far, where there is room; in the wide view
    // also of who is small.
    const taken = [], least = (s.wider || 0) > 5 ? 4 : 9;
    for (const { r, q } of [...riders].sort((a, b) => !!b.r.me - !!a.r.me || !!b.r.lead - !!a.r.lead || a.q[2] - b.q[2])) {
      if (r.name && (r.me || q[3] >= least)) tag(ctx, q[0], q[1], q[3], r, taken);
    }
    this.time += s.dt || 0;
    rain(ctx, w, h, this.L, this.time);
  }
}

// A rider's bones (pose()), as it rides in direction dir (rad from the
// north), up a slope (rad).
function standing(bones, dir, up) {
  const s = Math.sin(dir), c = Math.cos(dir), su = Math.sin(up), cu = Math.cos(up);
  for (let i = 0; i < bones.length; i += 4) {
    const [x, y, z] = [bones[i], bones[i + 1] * cu - bones[i + 2] * su, bones[i + 1] * su + bones[i + 2] * cu];
    bones[i] = c * x + s * y;
    bones[i + 1] = c * y - s * x;
    bones[i + 2] = z;
  }
  return bones;
}

// The signs along the road, each a picture on a board: how wide and high it
// is, m, and what draws it, its foot in the middle at (0, 0), y down, m.
const boardOf = (g, land) => (g.kind === 'bend' ? { w: 1.6, h: 3, draw: ctx => bendSign(ctx, g.n, g.ele) }
  : g.kind === 'town' ? { w: 2.5, h: 2.7, draw: ctx => townSign(ctx, g.name, land) } : { w: 0.5, h: 1.05, draw: ctx => kmPost(ctx, g.left, g.grade) });

// The sign at each hairpin of the Alpe: its number, counted down to the
// top, and how high it is (as on the real ones).
function bendSign(ctx, n, ele) {
  ctx.fillStyle = '#d8d8d8';
  ctx.fillRect(-0.05, -2.3, 0.1, 2.3);
  ctx.fillStyle = '#1f4e8c';
  ctx.beginPath();
  ctx.roundRect(-0.75, -2.95, 1.5, 0.8, 0.07);
  ctx.fill();
  ctx.fillStyle = '#fff';
  fit(ctx, `Virage ${n}`, 800, 0.33, 1.29, -2.58);
  fit(ctx, `alt. ${ele} m`, 600, 0.19, 1.29, -2.31);
}

// The name of a town where the road comes in, as the country signs it
// (looks.js's sign: its rim, its field, its letters).
function townSign(ctx, name, land) {
  const [rim, field, ink, upper] = country(land).sign;
  const bw = Math.min(2.4, 0.5 + name.length * 0.13), bh = 0.75, top = -2.6;
  ctx.fillStyle = '#9aa0a6';
  for (const e of [-0.3, 0.3]) ctx.fillRect(e * bw - 0.03, top + bh, 0.06, 2.6 - bh);
  ctx.fillStyle = rim;
  ctx.beginPath();
  ctx.roundRect(-bw / 2, top, bw, bh, 0.06);
  ctx.fill();
  ctx.fillStyle = field;
  ctx.beginPath();
  ctx.roundRect(-bw / 2 + 0.05, top + 0.05, bw - 0.1, bh - 0.1, 0.04);
  ctx.fill();
  ctx.fillStyle = ink;
  fit(ctx, upper ? name.toUpperCase() : name, 800, 0.36, bw - 0.25, top + 0.5);
}

// A kilometre post: how far to the top, and how steep the next kilometre.
function kmPost(ctx, left, grade) {
  ctx.fillStyle = '#f4f2ec';
  ctx.beginPath();
  ctx.roundRect(-0.22, -1, 0.44, 1, 0.05);
  ctx.fill();
  ctx.fillStyle = '#f2c94c';
  ctx.fillRect(-0.22, -1, 0.44, 0.22);
  ctx.fillStyle = '#14303d';
  fit(ctx, `${left} km`, 800, 0.2, 0.38, -0.55);
  fit(ctx, `${grade.toFixed(1).replace('.', ',')}%`, 600, 0.13, 0.38, -0.32);
}

// A line of text in the middle, its foot at y, `size` high and no wider than
// room (m): smaller where it has to be. Set at 100 times its size: a browser
// has no letters of less than a pixel.
function fit(ctx, text, weight, size, room, y) {
  ctx.save();
  ctx.translate(0, y);
  ctx.font = `${weight} 100px Overpass, sans-serif`;
  ctx.textAlign = 'center';
  const k = Math.min(size / 100, room / ctx.measureText(text).width);
  ctx.scale(k, k);
  ctx.fillText(text, 0, 0);
  ctx.restore();
}
