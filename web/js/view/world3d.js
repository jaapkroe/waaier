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
import { makeWay } from '../engine/actors.js';
import { bending, leaning } from '../engine/bunch.js';
import { at } from '../engine/route.js';
import { BACK, EX, Ground, KINDS, LEVELS, PLANTS, Pace, TREES, camera, drawnWith, firstTime, half, heldAt, hidden, lens, materialPicture,
  acrossAt, liftOf, pathAt, riseAt, placer, room, startLevel, within } from '../engine/scenery.js';
import { FITS } from '../engine/fittings.js';
import { wordsOf } from '../engine/looks.js';
import { store } from '../store.js';
import { heat } from '../where.js';
import { pieces, served } from '../worlds.js';
import { Actors } from './actors3d.js';
import { Fittings } from './fittings3d.js';
import { Letters } from './letters3d.js';
import { Light } from './light.js';
import { indexed } from './indexed.js';
import { Frame, PASSES } from './passes.js';
import { Pictures, UNITS } from './pictures.js';
import { linked, pause, program } from './programs.js';
import { RIDER_CORNER, lookOf, pose, riderModel } from './rider3d.js';
import { BOARD_VS, PATCH_FS, SIGN_FS } from './shaders/boards.js';
import { CAST_VS, DEPTH_FS, FAR_FS, GROUND_FS, MESH_VS } from './shaders/ground.js';
import { RIDER_FS, RIDER_VS } from './shaders/riders.js';
import { SKY_FS, SKY_VS } from './shaders/sky.js';
import { TREE_DEPTH_FS, TREE_VS, treeFs } from './shaders/trees.js';
import { OPEN, SUNLIT, Shadows } from './shadows.js';
import { PX, SURFACES, boardOf, surfaceOf, weathered } from './signs3d.js';
import { CORNER, model } from './trees3d.js';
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
// How much is drawn (LEVELS, engine/things.js's DETAIL): 0 low, 1 normal, 2
// high. Unless the rider chose, as the device can (startLevel).
let start = null;
export function detail3d() {
  const d = store.get('detail3d');
  if ([0, 1, 2].includes(d)) return d;
  const { hardwareConcurrency: cores, deviceMemory: memory } = navigator, touch = matchMedia('(pointer: coarse)').matches;
  return (start ??= startLevel({ touch, cores, memory, gpu: touch ? '' : gpuName() }));
}
// What the browser calls its GPU; '' where it does not say.
function gpuName() {
  const gl = document.createElement('canvas').getContext('webgl2'), ext = gl?.getExtension('WEBGL_debug_renderer_info');
  const name = (gl && String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER))) || '';
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return name;
}
// Whether the pictures of what the world is made of (generate/textures.py's) are drawn: unless turned off.
export const textures3d = () => store.get('textures3d') !== false;
// CSS px a metre: a rider drawn larger than this (some 60 px tall) is drawn
// fine (rider3d.js), except at the low detail and while frames are slow.
const FINE = 35;
// ms: how long a world that is built waits at most for its pictures (pictures.js), which are mostly there before it: then it shows in plain
// colours till they come.
const PAINT_WAIT = 3000;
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
    this.frame = { tris: 0, shade: 0, draws: 0, gpu: null, drew: false };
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
    this.since = 0; // when the first was built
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

  // From now on it is this sky (skyOf's or skyNow's): the light, the weather
  // and how far one sees, with nothing built again. The season stays the one
  // it was made in.
  setSky(sky) {
    if (!this.light?.set(sky)) return;
    this.drawn = null;
    if (this.models) this.light.ask();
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
    const there = this.parts.has(at) && this.parts.has(own);
    if (there) this.since ||= performance.now();
    this.ready = there && (this.made.done || performance.now() - this.since > PAINT_WAIT);
    this.c.hidden = !this.ready;
  }

  #build(k) {
    const p = this.pieces[k], worker = new Worker(new URL('./scenery-worker.js', import.meta.url), { type: 'module' });
    const job = (this.job = { i: k, worker });
    this.progress = { stage: 'fetch', at: 0, to: 0.22, t: performance.now() };
    worker.onmessage = e => {
      if (this.job !== job) return;
      if (e.data.progress?.at > 0) this.begin(); // there is a world
      if (e.data.progress) { this.progress = { ...e.data.progress, t: performance.now() }; return; }
      worker.terminate();
      if (e.data.error) { this.failed = e.data.error; return; }
      this.#take(job, e.data).catch(err => { if (this.job === job) this.failed = this.gl.isContextLost() ? 'lost' : String(err?.message || err); })
        .finally(() => { if (this.job === job) this.job = null; });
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
      this.fittings?.close();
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

  // A piece that is built, onto the GPU, the page free in between: a ride
  // goes on, and records, meanwhile. Not kept when it is no longer wanted.
  async #take(job, m) {
    const k = job.i, part = { buffers: [], arrays: [] };
    this.begin();
    if (!(await (this.set ||= this.#setup(m)))) return;
    for (const step of this.#steps(m, part)) {
      step();
      this.gl.bindVertexArray(null);
      await pause();
      if (this.job !== job) { this.#free(part); return; }
    }
    // All pieces in one frame: the route's first point (docs/world3d.md, "A world in pieces").
    if (!this.place) {
      this.place = placer(this.route, m.lat0, m.lon0);
      this.place.keep = m.lane < 0 ? -1 : 1;
      this.place.rise = (d, off) => riseAt(this.path, this.route, d, off);
      Object.assign(this, { path: { lane: m.lane, leeway: m.leeway, falls: m.falls }, land: m.land, by: m.by, bare: new Set(m.bare) });
    }
    this.parts.set(k, part);
    this.actors.add(k, m.life);
    this.letters.add(k, m.life, this.place);
    this.nears = null;
    this.light.far = m.fog;
    this.built = m.stats;
  }

  // A piece let go: its meshes off the GPU.
  #drop(k) {
    const p = this.parts.get(k);
    this.parts.delete(k);
    if (!p || this.gl.isContextLost()) return;
    this.#free(p);
    this.actors.drop(k);
    this.nears = null;
    this.letters.drop(k);
  }

  #free({ buffers, arrays, signs = [] }) {
    const { gl } = this;
    for (const b of buffers) gl.deleteBuffer(b);
    for (const v of arrays) gl.deleteVertexArray(v);
    for (const g of signs) if (g.map) gl.deleteTexture(g.map);
  }

  // What every piece draws with is begun while the first is built, so that it
  // is there when that is: the pictures of what the world is made of
  // (pictures.js), painted from now on, and the programs, side by side
  // (linked: once they are all done; false when the GPU is gone).
  begin() {
    if (this.made) return;
    const { gl } = this;
    if (this.textures) this.surfaces = weathered();
    this.made = new Pictures(gl, { textures: this.textures, most: this.detail ? 512 : 256, come: () => {
      this.drawn = this.leafAt = null;
      // The shadows of the crowns again, now with their leaves.
      this.shadows?.layers.forEach(l => { l.key = null; });
    } });
    const all = [], make = (vs, fs) => { const q = program(gl, vs, fs); all.push(q); return q; };
    // Shadows where the sun is seen, and not at the lowest detail.
    if (this.detail > 0) this.shadows = new Shadows(gl);
    // Of what takes shadows two: in the open, and with them.
    const both = (vs, fs) => [make(vs, fs.replace(SUNLIT, OPEN)), ...(this.shadows ? [make(vs, fs)] : [])];
    this.mesh = both(MESH_VS, GROUND_FS);
    this.far = make(MESH_VS, FAR_FS);
    this.tree = both(TREE_VS, treeFs('wood'));
    this.leaves = both(TREE_VS, treeFs('leaves'));
    // Only in winter are trees bare.
    const winter = this.sky.season === 'winter';
    if (winter) this.bareTree = both(TREE_VS, treeFs('bare'));
    this.rider = both(RIDER_VS, RIDER_FS);
    if (this.shadows) {
      const cast = (vs, fs = DEPTH_FS) => make(vs, fs), leaves = cast(TREE_VS, TREE_DEPTH_FS);
      this.casts = { mesh: cast(CAST_VS), tree: winter ? leaves : cast(TREE_VS), leaves, rider: cast(RIDER_VS) };
    }
    this.patch = make(BOARD_VS, PATCH_FS);
    this.sign = make(BOARD_VS, SIGN_FS);
    this.skyP = make(SKY_VS, SKY_FS);
    // Who is along the road, and what they painted on it.
    this.actors = new Actors(gl, make, !!this.shadows, this.#cold);
    this.fittings = new Fittings(gl, make, !!this.shadows);
    this.letters = new Letters(gl, make, !!this.shadows, target => this.#sharp(target));
    this.linked = this.#link(all);
    this.linked.catch(() => {}); // who waits for it hears of it
  }

  // Each program once it is done, with its block of the light and its samplers' units.
  async #link(all) {
    const { gl } = this;
    for (const q of all) {
      if (!(await linked(gl, q))) return false;
      this.light.bind(q.p, q.u);
      gl.useProgram(q.p);
      for (const [name, unit] of Object.entries(SAMPLERS)) if (q.u[name]) gl.uniform1i(q.u[name], unit);
    }
    return true;
  }

  // And their shapes: the riders, each kind of tree's models (in full, and plain), as the season has them.
  async #setup(m) {
    if (!(await this.linked)) return false;
    const gl = this.gl;
    this.actors.land = m.land;
    this.fittings.say(wordsOf(m.style, m.land), target => this.#sharp(target));
    const buffer = data => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); this.shared.push(b); return b; };
    const numbers = idx => {
      const b = gl.createBuffer();
      this.shared.push(b);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
      return b;
    };
    const type = idx => (idx.BYTES_PER_ELEMENT > 2 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT);
    const vao = (data, ...sizes) => {
      const v = gl.createVertexArray(), all = sizes.reduce((a, b) => a + b, 0);
      gl.bindVertexArray(v);
      buffer(data);
      let at = 0;
      sizes.forEach((n, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, all * 4, at * 4); at += n; });
      return Object.assign(v, { n: data.length / all });
    };
    // A man and a woman, each coarse and, but at the low detail, fine.
    this.riderVaos = [[], []];
    for (const woman of [false, true]) {
      for (const fine of [false, ...(this.detail ? [true] : [])]) {
        const { data, idx } = indexed(riderModel(woman, fine), RIDER_CORNER), v = vao(data, 3, 3, RIDER_CORNER - 6);
        numbers(idx);
        this.riderVaos[+woman].push(Object.assign(v, { n: idx.length, type: type(idx) }));
        gl.bindVertexArray(null);
        await pause();
      }
    }
    this.boardVao = vao(new Float32Array([-0.5, 0, 0.5, 0, 0.5, 1, -0.5, 0, 0.5, 1, -0.5, 1]), 2);
    this.skyVao = vao(new Float32Array([-1, -1, 3, -1, -1, 3]), 2);
    // Those a model made, as they come (make views waits for them).
    this.pictures = Promise.all([this.letters.come, this.fittings.come, this.light.ask(), this.made.all, ...(this.textures ? [this.#surfaces()] : [])]);
    // Of each kind of tree its models (in full, and plain), and the leaves of those near (#leafy); of each plant its cards.
    const bare = new Set(m.bare);
    this.models = {};
    this.leaf = {};
    for (const kind of [...TREES, ...PLANTS]) {
      await pause();
      const [full, plain] = [false, true].map(far => model(kind, far, this.detail, bare.has(kind)));
      const made = corners => {
        const { data, idx } = indexed(corners, CORNER);
        gl.bindVertexArray(null);
        return { shape: buffer(data), numbers: numbers(idx), n: idx.length, type: type(idx) };
      };
      if (TREES.includes(kind)) this.models[kind] = [full, plain].map(({ core }) => made(core));
      if (!full.cards.length) continue;
      const card = made(full.cards), inst = buffer(new Float32Array(8)), v = gl.createVertexArray();
      gl.bindVertexArray(v);
      this.#tree(card, inst);
      this.leaf[kind] = { ...card, vao: v, inst, trees: 0, near: LEVELS[this.detail][PLANTS.includes(kind) ? 'plants' : 'leaves'] };
    }
    gl.bindVertexArray(null);
    this.timer = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    this.queries = [];
    return !gl.isContextLost();
  }

  // What a tree's vertex array reads: its model's corners (trees3d.js's TREE_IN), and the trees.
  #tree({ shape, numbers }, inst) {
    const { gl } = this;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, numbers);
    gl.bindBuffer(gl.ARRAY_BUFFER, shape);
    [0, 1, 4].forEach((a, i) => { gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 4, gl.FLOAT, false, CORNER * 4, i * 16); });
    gl.bindBuffer(gl.ARRAY_BUFFER, inst);
    for (const a of [2, 3]) { gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 4, gl.FLOAT, false, 32, (a - 2) * 16); gl.vertexAttribDivisor(a, 1); }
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
      if (near) for (const p of this.parts.values()) within(p, kind, cam, near + STEP, out);
      l.trees = out.length / 8;
      gl.bindBuffer(gl.ARRAY_BUFFER, l.inst);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(out), gl.DYNAMIC_DRAW);
    }
  }

  // What brings a piece's meshes onto the GPU, step by step, into part: {vao, buffers, arrays, vaos, runs, boxes, ...}.
  #steps(m, part) {
    const { gl } = this, { buffers, arrays } = part;
    const buffer = (target, data) => { const b = gl.createBuffer(); gl.bindBuffer(target, b); gl.bufferData(target, data, gl.STATIC_DRAW); buffers.push(b); return b; };
    const array = () => { const v = gl.createVertexArray(); arrays.push(v); gl.bindVertexArray(v); return v; };
    Object.assign(part, { vao: array(), vaos: {}, trees: m.trees, runs: m.runs, boxes: m.boxes, groves: m.groves, decos: m.decos,
      ground: new Ground(m.ground, m.ground.data), signs: m.signs, heard: m.life.near });
    // The ground, the road, the houses: all in one, a corner's numbers each in a buffer of its own.
    const corners = (at, data, n, type, whole = false) => () => {
      gl.bindVertexArray(part.vao);
      buffer(gl.ARRAY_BUFFER, data);
      gl.enableVertexAttribArray(at);
      if (whole) gl.vertexAttribIPointer(at, n, type, 0, 0); else gl.vertexAttribPointer(at, n, type, true, 0, 0);
    };
    return [
      corners(0, m.pos, 3, gl.FLOAT), corners(1, m.col, 4, gl.UNSIGNED_BYTE), corners(2, m.nrm, 4, gl.INT_2_10_10_10_REV), corners(3, m.mat, 4, gl.UNSIGNED_BYTE, true),
      () => { gl.bindVertexArray(part.vao); buffer(gl.ELEMENT_ARRAY_BUFFER, m.idx); },
      // Trees: one model each, as many times as there are trees; in full, and plain: the same trees, each with its own model.
      ...TREES.map(kind => () => {
        const inst = buffer(gl.ARRAY_BUFFER, m.trees[kind].length ? m.trees[kind] : new Float32Array(8));
        part.vaos[kind] = this.models[kind].map(x => { const v = array(); this.#tree(x, inst); return { vao: v, inst, n: x.n, type: x.type }; });
      }),
      // The houses' windows and what else there is much of.
      ...FITS.map(kind => () => { (part.fits ||= {})[kind] = this.fittings.upload(kind, m.fits[kind], part); }),
    ];
  }

  // The room across the road at d, for engine/bunch.js: less where a car comes.
  across(d) { return makeWay(acrossAt(this.path, this.route, d), at(this.route, d).x, this.actors.coming); }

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
    // Of the company (session.js's bots) nobody's name is on the road: they have those of known riders.
    this.letters.riders(s.riders.filter(r => !/^bot\d/.test(r.id)).map(r => r.who || r.name));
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
      // On the road as it is drawn (the mesh's uLift), its slope between the wheels.
      const at = [x, y, p.z * EX + 0.1 * liftOf(q[2])], up = Math.atan((by(0.6).z - by(-0.4).z) * EX);
      // Its wheels where it goes: aside too; and leaning into the bend.
      const dir = p.dir + Math.atan2(r.vy || 0, Math.max(2, r.v || 0));
      const roll = leaning(r.v || 0, bending(m => by(m).dir), r.ay);
      const ahead = [Math.sin(dir) * Math.cos(up), Math.cos(dir) * Math.cos(up), Math.sin(up)];
      const look = this.#look(r);
      out.push({ r, q, at, off, turned, ahead, look, fine: this.detail > 0 && !this.plain && q[3] > FINE, bones: standing(pose(turned, r.d, r, look), dir, up, roll) });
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
  picture(g) {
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
    const { plain, light } = this;
    light.write(this.time, this.made.has('wide'));
    for (const k of [...KINDS, 'deco', ...TREES, ...PLANTS, 'riders', 'life', 'fittings']) this.frame[k] = 0;
    const f = new Frame(this, view, W, H, riders);
    const rides = riders.map(({ at: [x, y], r, off }) => ({ x, y, d: at(this.route, r.d).x, off }));
    this.actors.frame(cam, { clock: this.clock, time: this.time, riders: rides, detail: plain ? 0 : this.detail, half: Math.atan2(w, 2 * view.F), shaded: f.cast,
      rains: light.L.rain > 0.3 });
    this.#leafy();
    for (const pass of PASSES) pass(f);
    gl.bindVertexArray(null);
    if (timing) { gl.endQuery(this.timer.TIME_ELAPSED_EXT); this.queries.push(timing); }
    this.frame.tris = Math.round(f.tris);
    this.frame.shade = Math.round(f.shade);
    this.frame.draws = f.draws;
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
