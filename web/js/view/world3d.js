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
// a frame, what is out of sight left out by the block, and nothing drawn at
// all while nothing moves. The season (engine/sky.js) is in the build's
// colours; the time of day and the weather are light.js's, a few numbers the
// shaders (shaders/) have, and may change while one rides (setSky).
import { leaning } from '../engine/bunch.js';
import { BACK, EX, Ground, KINDS, ORIGIN, PLANTS, Pace, TREES, camera, drawnWith, firstTime, half, heldAt, hidden, lens, materialPicture,
  acrossAt, pathAt, placer, rays, room, sight } from '../engine/scenery.js';
import { hex } from '../engine/things.js';
import { store } from '../store.js';
import { heat } from '../where.js';
import { pieces, served } from '../worlds.js';
import { Actors } from './actors3d.js';
import { Letters } from './letters3d.js';
import { Light } from './light.js';
import { Pictures, UNITS } from './pictures.js';
import { RIDER_CORNER, lookOf, pose, riderModel } from './rider3d.js';
import { BOARD_VS, PATCH_FS, SIGN_FS } from './shaders/boards.js';
import { DEPTH_FS, GROUND_FS, MESH_VS } from './shaders/ground.js';
import { RIDER_FS, RIDER_VS } from './shaders/riders.js';
import { SKY_FS, SKY_VS } from './shaders/sky.js';
import { TREE_DEPTH_FS, TREE_FS, TREE_VS } from './shaders/trees.js';
import { OPEN, SUNLIT, Shadows } from './shadows.js';
import { PX, SURFACES, boardOf, surfaceOf, weathered } from './signs3d.js';
import { CORNER, NEAR_AT, PLANT_AT, model } from './trees3d.js';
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

// How sharp: pixels to a CSS pixel. Unless chosen the screen's own, 1 to 2; a
// choice goes above the screen's too, and is then drawn finer than it shows
// (smoother edges). Below 1 for a weak GPU; while frames are slow it goes
// coarser by itself (Pace).
export const SCALES = [0.5, 0.75, 1, 1.5, 2];
export const screenScale = () => Math.min(SCALES.at(-1), Math.max(1, devicePixelRatio || 1));
// The one chosen (the nearest of SCALES, as an older app kept others too), or 0: by the screen.
export function scale3d() {
  const v = store.get('scale3d');
  return v > 0 ? SCALES.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a)) : 0;
}
// How much is drawn (engine/things.js's DETAIL): 0 low, 1 normal, 2 high.
export const detail3d = () => { const d = store.get('detail3d'); return d === 0 || d === 2 ? d : 1; };
// Whether the pictures of what the world is made of (generate/textures.py's) are drawn: unless turned off.
export const textures3d = () => store.get('textures3d') !== false;
// CSS px a metre: a rider drawn larger than this (some 60 px tall) is drawn
// fine (rider3d.js), except at the low detail and while frames are slow.
const FINE = 35;
// m: groves nearer than FULL have their trees in full; none beyond FAR, they shrink away before.
const TREES_AT = [{ full: 150, far: 900 }, { full: 200, far: 1000 }, { full: 330, far: 1300 }];
// The texture units of the shaders' samplers of pictures.js.
const SAMPLERS = { uLeaves: UNITS.sheets, uMats: UNITS.ground, uMatSlopes: UNITS.groundSlopes, uKit: UNITS.kit, uFronts: UNITS.fronts,
  uFrontSlopes: UNITS.frontsSlopes, uWide: UNITS.wide };
const ALIVE = 15; // pictures a second of who is along the road, while nothing else moves
const SUMMER = { season: 'summer', time: 'day', weather: 'clear', lat: 52 };

export class World3D {
  // overlay: the drawn World, whose canvas the names go on. id: worldOf's.
  // sky: the season, time and weather (engine/sky.js's skyOf); none: a
  // summer's day. lines: those across the road (engine/lines.js). Nothing is
  // built until go(d) says where the rider is.
  constructor(overlay, id, route, sky = null, lines = []) {
    this.ov = overlay;
    this.route = route;
    this.lines = lines;
    this.sky = sky || { ...SUMMER, lat: route?.lat?.[0] ?? 52 };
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
    this.textures = textures3d();
    this.looks = new Map();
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
    this.light = new Light(gl, this.sky, () => { this.drawn = null; });
    if (!this.pieces.length) this.failed = 'no world';
    this.c.addEventListener('webglcontextlost', () => { this.failed = 'lost'; this.ready = false; });
  }

  // Whether its season is one for a coat.
  get #cold() { return this.sky.season === 'winter' || this.sky.season === 'autumn'; }

  // What makes a sound near the road, for the sound of the ride (engine/actors.js's nearby).
  get near() { return (this.nears ||= [...this.parts.values()].flatMap(p => p.heard).sort((a, b) => a.d - b.d)); }

  // The light over it now (engine/sky.js's lightOf).
  get L() { return this.light.L; }

  // From now on the sky is k of the way from sky a to sky b (skyOf's): the
  // light, the weather and how far one sees, with nothing built again. The
  // season stays the one it was made in.
  setSky(a, b = a, k = 0) {
    if (!this.light?.set(a, b, k)) return;
    this.drawn = null;
    if (this.mesh) this.light.ask();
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
    this.ready = this.parts.has(at) && this.parts.has(own) && this.made.done;
    this.c.hidden = !this.ready;
  }

  #build(k) {
    const p = this.pieces[k], worker = new Worker(new URL('./scenery-worker.js', import.meta.url), { type: 'module' });
    const job = (this.job = { i: k, worker });
    this.progress = { stage: 'fetch', at: 0, to: 0.22, t: performance.now() };
    worker.onmessage = e => {
      if (this.job !== job) return;
      if (e.data.progress?.at > 0) this.#paint(); // there is a world: while it builds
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

  // The sharpness chosen, but no more than 1 on a phone too hot for it (in
  // the app), and the one drawn: that, or coarser while the frames are slow.
  get chosen() { return Math.min(scale3d() || screenScale(), heat() > 1 ? 1 : Infinity); }

  get scale() {
    const c = this.chosen;
    if (this.pace?.top !== c) this.pace = new Pace([...SCALES.filter(s => s < c), c]);
    return this.pace.scale;
  }

  get coarser() { return this.scale < this.chosen; }

  // Too slow for a sharpness of 1: then without shadows and loose leaves too.
  get plain() { return this.scale < 1 && this.coarser; }

  close() {
    this.job?.worker.terminate();
    this.job = null;
    const gl = this.gl;
    if (gl && !gl.isContextLost()) {
      for (const k of [...this.parts.keys()]) this.#drop(k);
      for (const b of this.shared) gl.deleteBuffer(b);
      this.actors?.close();
      this.letters?.close();
      this.light.close();
      this.made?.close();
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
    this.parts.clear();
    this.surfaces = null;
    this.c.remove();
    this.ready = false;
  }

  #take(k, m) {
    if (m.error) { this.failed = m.error; return; }
    if (this.failed) return;
    try {
      this.parts.set(k, this.#upload(m));
      this.actors.add(k, m.life, this.parts.get(k).ground);
      this.nears = null;
    } catch (e) {
      this.failed = String(e?.message || e);
      return;
    }
    // All pieces in one frame: the route's first point (docs/world3d.md, "A world in pieces").
    if (!this.place) {
      this.place = placer(this.route, m.lat0, m.lon0);
      this.place.keep = m.lane < 0 ? -1 : 1;
      Object.assign(this, { path: { lane: m.lane, leeway: m.leeway }, land: m.land, by: m.by, bare: new Set(m.bare) });
    }
    this.letters.add(k, m.life, this.place);
    this.light.far = m.fog;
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
    this.actors.drop(k);
    this.nears = null;
    this.letters.drop(k);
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
    this.light.bind(p, u);
    gl.useProgram(p);
    for (const [name, unit] of Object.entries(SAMPLERS)) if (u[name]) gl.uniform1i(u[name], unit);
    return { p, u };
  }

  // What every piece draws with, once: the programs, the sky, each kind of
  // tree's models (in full, and plain), as the light and the season have them.
  #setup(m) {
    const gl = this.gl;
    const buffer = data => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); this.shared.push(b); return b; };
    // Shadows where the sun is seen, and not at the lowest detail.
    if (this.detail > 0) this.shadows = new Shadows(gl);
    // Of what takes shadows two: in the open, and with them.
    const both = (vs, fs) => [this.#program(vs, fs.replace(SUNLIT, OPEN)), ...(this.shadows ? [this.#program(vs, fs)] : [])];
    this.mesh = both(MESH_VS, GROUND_FS);
    this.tree = both(TREE_VS, TREE_FS);
    this.rider = both(RIDER_VS, RIDER_FS);
    if (this.shadows) this.casts = { mesh: this.#program(MESH_VS, DEPTH_FS), tree: this.#program(TREE_VS, TREE_DEPTH_FS), rider: this.#program(RIDER_VS, DEPTH_FS) };
    this.patch = this.#program(BOARD_VS, PATCH_FS);
    this.sign = this.#program(BOARD_VS, SIGN_FS);
    this.skyP = this.#program(SKY_VS, SKY_FS);
    // Who is along the road, and what they painted on it.
    this.actors = new Actors(gl, (vs, fs) => this.#program(vs, fs), !!this.shadows, m.land, this.#cold);
    this.letters = new Letters(gl, (vs, fs) => this.#program(vs, fs), !!this.shadows, target => this.#sharp(target));
    const vao = (data, ...sizes) => {
      const v = gl.createVertexArray(), all = sizes.reduce((a, b) => a + b, 0);
      gl.bindVertexArray(v);
      buffer(data);
      let at = 0;
      sizes.forEach((n, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, all * 4, at * 4); at += n; });
      return Object.assign(v, { n: data.length / all });
    };
    // A man and a woman, each coarse and, but at the low detail, fine.
    this.riderVaos = [false, true].map(woman => [false, ...(this.detail ? [true] : [])].map(fine => vao(riderModel(woman, fine), 3, 3, RIDER_CORNER - 6)));
    this.boardVao = vao(new Float32Array([-0.5, 0, 0.5, 0, 0.5, 1, -0.5, 0, 0.5, 1, -0.5, 1]), 2);
    this.skyVao = vao(new Float32Array([-1, -1, 3, -1, -1, 3]), 2);
    this.#paint();
    // Those a model made, as they come (make views waits for them).
    this.pictures = Promise.all([this.letters.come, this.light.ask(), this.made.all, ...(this.textures ? [this.#surfaces()] : [])]);
    // Of each kind of tree its models (in full, and plain), and the leaves of those near (#leafy); of each plant its cards.
    const bare = new Set(m.bare);
    this.models = {};
    this.leaf = {};
    for (const kind of [...TREES, ...PLANTS]) {
      const [full, plain] = [false, true].map(far => model(kind, far, this.detail, bare.has(kind)));
      if (TREES.includes(kind)) this.models[kind] = [full, plain].map(({ core }) => ({ shape: buffer(core), n: core.length / CORNER }));
      if (!full.cards.length) continue;
      const shape = buffer(full.cards), inst = buffer(new Float32Array(8)), v = gl.createVertexArray();
      gl.bindVertexArray(v);
      this.#tree(shape, inst);
      this.leaf[kind] = { vao: v, inst, n: full.cards.length / CORNER, trees: 0, near: (PLANTS.includes(kind) ? PLANT_AT : NEAR_AT)[this.detail] };
    }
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

  // The pictures of what the world is made of (pictures.js), painted from now on.
  #paint() {
    if (this.textures) this.surfaces ||= weathered();
    this.made ||= new Pictures(this.gl, { textures: this.textures, most: this.detail ? 512 : 256, come: () => {
      this.drawn = this.leafAt = null;
      // The shadows of the crowns again, now with their leaves.
      this.shadows?.layers.forEach(l => { l.key = null; });
    } });
  }

  // What the signs are made of (signs3d.js's SURFACES), for their pictures;
  // those already drawn are drawn again with them.
  async #surfaces() {
    const got = await Promise.all(SURFACES.map(s => fetch(materialPicture(s)).then(r => (r.ok ? r.blob() : null)).then(b => b && surfaceOf(b, s))
      .catch(() => null)));
    if (this.gl.isContextLost() || !got.some(i => i)) return;
    SURFACES.forEach((s, i) => { if (got[i]) this.surfaces[s.name] = got[i]; });
    for (const p of this.parts.values()) for (const g of p.signs) if (g.map) { this.gl.deleteTexture(g.map); g.map = null; }
    this.drawn = null;
  }

  // The trees near enough for leaves, and the plants near enough to be
  // drawn, by kind, onto the GPU: again each STEP m the camera goes, or when
  // a piece comes or goes.
  #leafy() {
    const { gl, cam } = this, STEP = 8, key = [...this.parts.keys()].join(), was = this.leafAt;
    if (this.plain || !this.made.has('sheets') || (was?.key === key && Math.hypot(cam.x - was.x, cam.y - was.y) < STEP)) return;
    this.leafAt = { key, x: cam.x, y: cam.y };
    for (const [kind, l] of Object.entries(this.leaf)) {
      const out = [], { near } = l;
      if (!near) { l.trees = 0; continue; }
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
    buffer(gl.ARRAY_BUFFER, m.nrm);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.INT_2_10_10_10_REV, true, 0, 0);
    buffer(gl.ARRAY_BUFFER, m.mat);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribIPointer(3, 4, gl.UNSIGNED_BYTE, 0, 0);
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
      ground: new Ground(m.ground, m.ground.data), signs: m.signs, heard: m.life.near,
    };
  }

  // The room across the road at d, for engine/bunch.js.
  across(d) { return acrossAt(this.path, this.route, d); }

  // s: as World's: {route, d, dt, eye, riders, wider}, and clock: the ride's, s, the same for all in it (engine/actors.js's driving).
  draw(s) {
    if (!this.ready) return;
    const t0 = performance.now();
    const w = this.c.clientWidth, h = this.c.clientHeight;
    if (!w || !h) return;
    // The part of the screen the numbers leave free: the picture is made
    // for that, and goes on under them.
    const fr = s.frame && s.frame.w > 40 && s.frame.h > 40 ? s.frame : { x: 0, y: 0, w, h };
    this.cam = camera(this.place, s.d, pathAt(this.path, this.route, s.d, s.eye || 0), this.cam, s.dt || 0.03, room(fr.w, fr.h), BACK + (s.wider || 0), half(fr));
    const view = lens(this.cam, w, h, fr);
    const cam = this.cam;
    const scale = this.scale;
    const riders = this.#riders(view, w, s);
    // Who is along the road moves on also while the riders stand still: some pictures a second for that, but at the low detail.
    this.clock = s.clock ?? this.time;
    this.letters.riders(s.riders.map(r => r.who || r.name));
    const alive = this.detail ? Math.floor(this.clock * ALIVE) : 0;
    // A piece more or less, or another under the rider (its far ground), is another picture.
    const key = [cam.x.toFixed(2), cam.y.toFixed(2), cam.z.toFixed(2), cam.yaw.toFixed(4), cam.pitch.toFixed(4), w, h, scale, fr.x, fr.y, fr.w, fr.h,
      this.at, ...this.parts.keys(), alive, ...riders.flatMap(r => [...r.at, r.turned].map(v => v.toFixed(2)))].join();
    this.frame.drew = key !== this.drawn;
    if (this.frame.drew) { this.drawn = key; this.#render(view, w, h, scale, riders); }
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
      const off = pathAt(this.path, this.route, r.d, r.side || 0), by = more => this.place.ride(Math.max(0, r.d + more), off), p = by(0), { x, y } = p;
      const q = view.project(x, y, p.z + 0.04);
      const turned = (this.pedal.get(r.id) || 0) + ((r.cadence || 0) / 60) * Math.PI * 2 * (s.dt || 0);
      this.pedal.set(r.id, turned);
      // Nor one the camera would ride through: the picture would be from inside it.
      if (!q || q[2] > 300 || (!r.me && (Math.hypot(x - cam.x, y - cam.y) < 1.4 || hidden(ground, cam, x, y, p.z + 1)))) continue;
      // On the road as it is drawn: over the ground (the mesh's uLift), its slope between the wheels.
      const at = [x, y, p.z * EX + 0.1 * (1 + q[2] * 0.004)], up = Math.atan((by(0.6).z - by(-0.4).z) * EX);
      // Its wheels where it goes: aside too; and leaning into the bend.
      const dir = p.dir + Math.atan2(r.vy || 0, Math.max(2, r.v || 0)), bend = by(4).dir - by(-4).dir;
      const roll = leaning(r.v || 0, Math.atan2(Math.sin(bend), Math.cos(bend)) / 8, r.ay);
      const ahead = [Math.sin(dir) * Math.cos(up), Math.cos(dir) * Math.cos(up), Math.sin(up)];
      const look = this.#look(r);
      out.push({ r, q, at, turned, ahead, look, fine: this.detail > 0 && !this.plain && q[3] > FINE, bones: standing(pose(turned, r.d, r, look), dir, up, roll) });
    }
    return out;
  }

  // A rider's looks (rider3d.js's lookOf), kept: by who it is, else its id, and as it is or chose.
  #look(r) {
    const who = r.who || r.id, own = { woman: !!r.woman, kg: r.kg || 0, skin: r.skin || 0, hair: r.hair || 0 }, key = `${who} ${r.color} ${Object.values(own)}`;
    if (!this.looks.has(key)) this.looks.set(key, lookOf(who, r.color, own));
    return this.looks.get(key);
  }

  // A canvas into the texture bound, for use at every size; its colours times its alpha.
  #image(c) {
    const { gl } = this;
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    this.#sharp(gl.TEXTURE_2D);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
  }

  // A texture with mipmaps, sharp also where it is seen at a slant.
  #sharp(target) {
    const { gl } = this, an = gl.getExtension('EXT_texture_filter_anisotropic');
    gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    if (an) gl.texParameterf(target, an.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(an.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
  }

  // A sign's picture on the GPU, made when it first comes in sight.
  #picture(g) {
    const { gl } = this;
    const { w, h, draw } = (g.board = boardOf(g, this.land, this.surfaces)), c = document.createElement('canvas'), ctx = c.getContext('2d');
    c.width = w * PX;
    c.height = h * PX;
    ctx.setTransform(PX, 0, 0, PX, c.width / 2, c.height);
    draw(ctx);
    g.map = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, g.map);
    this.#image(c);
  }

  #render(view, w, h, scale, riders) {
    const { gl, cam } = this;
    const W = Math.round(w * scale), H = Math.round(h * scale);
    if (this.c.width !== W) this.c.width = W;
    if (this.c.height !== H) this.c.height = H;
    const timing = this.timer && this.queries.length < 4 ? gl.createQuery() : null;
    if (timing) gl.beginQuery(this.timer.TIME_ELAPSED_EXT, timing);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    const { plain, light, made } = this, parts = [...this.parts.values()];
    light.write(this.time, made.has('wide'));
    // The shadows while the sun is out, and there is time for them.
    const shaded = this.shadows && !plain && light.L.shine > 0.02 ? 1 : 0, [mesh, tree, rider] = [this.mesh, this.tree, this.rider].map(p => p[shaded]);
    if (shaded) this.shadows.aim(light.L.sun);
    // How far off each block is, seen by `v` from `c`.
    const look = (v, c) => {
      for (const p of parts) for (const [boxes, near] of [[p.boxes, p.near], [p.groves, p.groveNear], [p.decos, p.decoNear]]) {
        for (let n = 0; n < near.length; n++) near[n] = sight(v, c, boxes, n * 6);
      }
    };
    let tris = 0, draws = 0;
    for (const k of [...KINDS, 'deco', ...TREES, ...PLANTS, 'life']) this.frame[k] = 0;
    const count = ([t, d]) => { tris += t; draws += d; this.frame.life += t; };
    this.actors.frame(cam, { clock: this.clock, time: this.time, riders: riders.map(r => r.at), detail: plain ? 0 : this.detail, half: Math.atan2(w, 2 * view.F), shaded,
      rains: light.L.rain > 0.3 });
    // A program of those above for use: seen by `v` from `c`.
    const use = ({ p, u }, v = view, c = cam) => {
      gl.useProgram(p);
      gl.uniformMatrix4fv(u.uM, false, v.m);
      gl.uniform3f(u.uCam, c.x, c.y, c.z);
      gl.uniform1f(u.uBase, c.ground);
      if (u.uShade) this.shadows.tell(u);
      if (u.uMats) {
        gl.uniform1f(u.uPhotos, made.has('ground') && !plain ? 1 : 0);
        gl.uniform1f(u.uFronted, made.has('fronts') && !plain ? 1 : 0);
        gl.uniform2f(u.uOrigin, Math.floor(c.x / ORIGIN) * ORIGIN, Math.floor(c.y / ORIGIN) * ORIGIN);
      }
      if (u.uKit) gl.uniform1f(u.uKits, made.has('kit') && !plain ? 1 : 0);
      if (u.uLeaves) {
        gl.uniform2f(u.uEye, cam.x, cam.y);
        gl.uniform1f(u.uNear, plain || !made.has('sheets') ? 0 : NEAR_AT[this.detail]);
        if (u.uSheets) gl.uniform1f(u.uSheets, made.has('sheets') && !plain ? 1 : 0);
      }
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
    // The leaves near, and the plants: of those kinds.
    const leafy = (prog, kinds = Object.keys(this.leaf)) => {
      if (plain || !made.has('sheets')) return;
      for (const kind of kinds) {
        const l = this.leaf[kind];
        if (!l?.trees) continue;
        gl.uniform1f(prog.u.uBare, boughs(kind));
        gl.uniform1f(prog.u.uNear, l.near);
        gl.bindVertexArray(l.vao);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, l.n, l.trees);
        tris += (l.trees * l.n) / 3;
        draws++;
        this.frame[kind] += (l.trees * l.n) / 3;
      }
    };
    this.#leafy();
    // coarse: as the sun sees them, whose map has no room for more.
    const cyclists = (prog, eye, coarse) => {
      for (const r of riders) {
        const body = this.riderVaos[r.look.woman ? 1 : 0][r.fine && !coarse ? 1 : 0], { u } = prog;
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
        gl.drawArrays(gl.TRIANGLES, 0, body.n);
        tris += body.n / 3;
        draws++;
      }
    };
    // What the sun sees: the riders in the first layer, what stands still in
    // the others (bridges and walls too), its trees in full in the nearer.
    if (shaded) this.shadows.frame(cam, [...this.parts.keys()].join(), (k, v, c) => {
      const { mesh, tree, rider } = this.casts;
      if (!k) { use(rider, v, c); cyclists(rider, [c.x, c.y, c.z], true); count(this.actors.draw(p => use(p, v, c), 'moving')); return; }
      look(v, c);
      use(mesh, v, c);
      gl.uniform1f(mesh.u.uLift, 0);
      for (const kind of ['road', 'near', 'far']) meshes(kind, 0, Infinity, 'near');
      if (k === 1) meshes('deco', 0, Infinity, 'decoNear');
      use(tree, v, c);
      gl.uniform1f(tree.u.uFar, 1e6);
      trees(tree, TREES, boughs, [[k - 1, 0, Infinity]]);
      if (k === 1) { leafy(tree, TREES); count(this.actors.draw(p => use(p, v, c), 'near')); }
    });
    look(view, cam);
    gl.viewport(0, 0, W, H);
    gl.clearColor(...light.haze, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    use(mesh);
    for (const kind of KINDS) {
      // The road lies on the ground: 10 cm over it, and more further off,
      // where the depth buffer is coarser; the lines over the road.
      const lift = kind === 'road' ? 1 : kind === 'mark' ? 2 : 0;
      gl.uniform1f(mesh.u.uLift, lift ? 0.07 + lift * 0.03 : 0);
      if (lift) { gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-lift, -2 * lift); } else gl.disable(gl.POLYGON_OFFSET_FILL);
      meshes(kind, 0, Infinity, 'near');
    }
    // What is drawn only near: windows on their walls, lamps, hedges; a
    // little in front of what they lie on.
    gl.uniform1f(mesh.u.uLift, 0);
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
    over(true, false);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(-3, -6);
    count(this.letters.draw(use, shaded, false));
    if (!plain) draws += this.actors.feet(use);
    use(this.patch);
    gl.bindVertexArray(this.boardVao);
    for (const { at: [x, y, z], ahead: [a, b, c] } of riders) {
      board(this.patch, [x - a * 1.1, y - b * 1.1, z - c * 1.1 + 0.035], [b * 0.8, -a * 0.8, 0], [a * 2.3, b * 2.3, c * 2.3]);
    }
    gl.disable(gl.POLYGON_OFFSET_FILL);
    over(false);
    use(rider);
    cyclists(rider, eye);
    count(this.actors.draw(use, shaded));
    over(true, false);
    count(this.letters.draw(use, shaded, true));
    over(false);
    use(tree);
    gl.uniform1f(tree.u.uFar, at.far);
    trees(tree, TREES, boughs, [[0, 0, at.full], [1, at.full, at.far]]);
    gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    leafy(tree);
    gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    gl.useProgram(this.skyP.p);
    gl.bindVertexArray(this.skyVao);
    gl.uniform1f(this.skyP.u.uHorizon, 1 - (2 * view.horizon) / h);
    gl.uniformMatrix3fv(this.skyP.u.uRay, false, rays(view.m));
    gl.uniform2f(this.skyP.u.uEye, cam.x, cam.y);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    draws++;
    // The signs, each standing across the road towards the riders as they
    // come, lit as it faces; their edges over what is behind.
    use(this.sign);
    over(true, true);
    gl.bindVertexArray(this.boardVao);
    for (const g of parts.flatMap(p => p.signs)) {
      if (Math.abs(g.x - cam.x) > 400 || Math.abs(g.y - cam.y) > 400 || !view.project(g.x, g.y, g.z)) continue;
      if (!g.map) this.#picture(g); else gl.bindTexture(gl.TEXTURE_2D, g.map);
      const ahead = [Math.sin(g.dir), Math.cos(g.dir)];
      gl.uniform3f(this.sign.u.uFace, -ahead[0], -ahead[1], 0);
      gl.uniform3f(this.sign.u.uBack, ...hex(g.board.back).map(v => v / 255));
      board(this.sign, [g.x, g.y, g.z * EX], [ahead[1] * g.board.w, -ahead[0] * g.board.w, 0], [0, 0, g.board.h]);
    }
    // The twigs of the bare crowns, over all of it (TREE_FS).
    const bare = TREES.filter(kind => this.bare.has(kind));
    if (bare.length) {
      use(tree);
      over(true, false);
      trees(tree, bare, () => 2, [[0, 0, at.full], [1, at.full, at.far]]);
    }
    over(false);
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
function standing(bones, dir, up, roll = 0) {
  const s = Math.sin(dir), c = Math.cos(dir), su = Math.sin(up), cu = Math.cos(up), sr = Math.sin(roll), cr = Math.cos(roll);
  for (let i = 0; i < bones.length; i += 4) {
    const h = bones[i + 2] * cr - bones[i] * sr, x = bones[i] * cr + bones[i + 2] * sr, y = bones[i + 1] * cu - h * su, z = bones[i + 1] * su + h * cu;
    bones[i] = c * x + s * y;
    bones[i + 1] = c * y - s * x;
    bones[i + 2] = z;
  }
  return bones;
}
