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
import { at, place } from '../engine/route.js';
import { BACK, EX, Grid, Ground, Held, KINDS, MATERIALS, NEAR, ONBIKE, PLANTS, ROAD_STEP, TREES, between, camera, eyesAt, half, hidden, lens, onBike, materialPicture,
  acrossAt, LEVELS, liftOf, pathAt, riseAt, liftAt, placer, room, lookOf, stretched, turnedBy } from '../engine/seen.js';
import { smooth } from '../engine/world/maths.js';
import { FITS } from '../engine/fittings.js';
import { FRONT_AT } from '../engine/things.js';
import { wordsOf } from '../engine/looks.js';
import { region } from '../engine/places.js';
import { Pace, ladder } from '../engine/pace.js';
import { me } from '../store.js';
import { heat } from '../where.js';
import { pieces } from '../worlds.js';
import { Actors } from './actors3d.js';
import { SCALES, detail3d, most3d, scale3d, screenScale, textures3d, worldUrl } from './choice3d.js';
import { Fittings } from './fittings3d.js';
import { Film } from './film.js';
import { FOREST_UNITS, Forest } from './forest.js';
import { Guide } from './guide3d.js';
import { LAWN_UNITS, Lawn } from './lawn.js';
import { Letters } from './letters3d.js';
import { Light } from './light.js';
import { CLOUD_UNITS, Clouds } from './clouds.js';
import { indexed } from './indexed.js';
import { Frame, PASSES } from './passes.js';
import { MIRROR_UNIT, Mirror } from './mirror.js';
import { Pictures, UNITS } from './pictures.js';
import { linked, pause, program } from './programs.js';
import { COVER_UNIT, RELIEF_UNIT, Relief } from './relief.js';
import { RIDER_CORNER, laidOut, packed, riderModel } from './body3d.js';
import { ready as folk } from './folk.js';
import { bound, ready as body } from './human.js';
import { lookFor, lowOf, pose, swing } from './rider3d.js';
import { BOARD_VS, PATCH_FS, SIGN_FS } from './shaders/boards.js';
import { CAST_VS, DEPTH_FS, FAR_FS, GROUND_FS, MESH_VS } from './shaders/ground.js';
import { RIDER_FS, RIDER_VS } from './shaders/riders.js';
import { SKY_FS, SKY_VS } from './shaders/sky.js';
import { OPEN, SUNLIT, Shadows } from './shadows.js';
import { PX, SURFACES, boardOf, surfaceOf, weathered } from './signs3d.js';
import { Upscale } from './upscale.js';
import { aslant, names, rain, spray } from './world.js';

// The pieces of a world, [{from, to, url}], a long one of one file in
// stretches of it; of one the server still bakes, those not baked yet have no
// url.
const piecesOf = (id, route) => stretched(id.startsWith('gpx:') ? pieces(id.slice(4), route)
  : [{ from: 0, to: Infinity, url: worldUrl(id) }], route.total, route.loop);

// CSS px a metre: a rider drawn larger than this (some 60 px tall) is drawn
// fine (rider3d.js), except at the low detail and while frames are slow.
const FINE = 35;
const NEED = 400; // m: the next window of who explores (engine/explore.js) is built once less than this of the way ahead is finished in this one
// ms: how long a world that is built waits at most for its pictures (pictures.js), which are mostly there before it: then it shows in plain
// colours till they come.
const PAINT_WAIT = 3000;
// The texture units of the shaders' samplers of pictures.js.
const SAMPLERS = { uLeaves: UNITS.sheets, uMats: UNITS.ground, uMatSlopes: UNITS.groundSlopes, uKit: UNITS.kit, uFronts: UNITS.fronts,
  uFrontSlopes: UNITS.frontsSlopes, uWide: UNITS.wide, uMirror: MIRROR_UNIT, uRelief: RELIEF_UNIT, uLand: COVER_UNIT, ...CLOUD_UNITS, ...FOREST_UNITS, ...LAWN_UNITS };
const ALIVE = 15; // pictures a second of who is along the road, while nothing else moves
const SUMMER = { season: 'summer', time: 'day', weather: 'clear', lat: 52 };

export class World3D {
  // overlay: the drawn World, whose canvas the names go on. id: worldFor's.
  // sky: the season, time and weather (engine/sky.js's skyOf), and the ride's wind; none: a
  // summer's day. lines: those across the road (engine/lines.js). explorer: whose
  // road grows as one rides it (engine/explore.js); else none (goOn). Nothing is
  // built until go(d) says where the rider is.
  constructor(overlay, id, route, sky = null, lines = [], explorer = null) {
    this.ov = overlay;
    this.route = this.home = route; // as drawn now (#course); and as the world is built along it
    // Exploring, the world is built a window of the roads at a time (#wander): the one drawn, how many there were, and the way over it
    // (Explorer's course), and where that begins.
    this.explorer = explorer;
    this.win = this.on = null;
    this.windows = this.from = 0;
    this.lines = lines;
    this.sky = sky || { ...SUMMER, lat: route?.lat?.[0] ?? 52 };
    this.time = 0;
    this.ready = false;
    this.failed = '';
    this.cam = null;
    this.pedal = new Map();
    this.drawn = '';
    this.went = false; // whether the picture before was drawn anew: while it moves
    this.pace = null;
    this.frame = { tris: 0, shade: 0, draws: 0, gpu: null, drew: false };
    this.built = null;
    // Its pieces, [{from, to, url}] in m along the route, and those built, by
    // number, each its meshes on the GPU: those round the rider (held:
    // engine/world/pieces.js), so a long route's world takes no more memory
    // than a few pieces. One is built at a time (job: {i, worker}), by a worker
    // of its own: what it held goes with it. file: what came of the network,
    // packed, for the next stretch of it ({url, packed}); at: the piece under
    // the rider, whose world is drawn there. Of a world the server still bakes
    // they come as it bakes them; waiting: one under the rider is not baked
    // yet.
    this.id = id;
    this.pieces = explorer && !explorer.since ? [{ from: 0, to: Infinity, url: id }] : piecesOf(id, route);
    this.held = this.file = null;
    this.waiting = !this.pieces[0]?.url;
    this.since = 0; // when the first was built
    this.parts = new Map();
    this.job = null;
    this.at = -1;
    this.shared = []; // the buffers all pieces draw with: the trees' models, the sky
    this.detail = detail3d();
    this.textures = textures3d();
    // How far the build is: its stage, and how far of all as it began (at)
    // and once it is done (to), 0..1; since when (t).
    this.progress = { stage: 'fetch', at: 0, to: 0.22, t: performance.now() };
    this.c = document.createElement('canvas');
    this.c.className = 'world3d';
    this.c.setAttribute('aria-hidden', 'true');
    this.c.hidden = true;
    overlay.c.before(this.c);
    const gl = (this.gl = this.c.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'low-power', preserveDrawingBuffer: false }));
    if (!gl) { this.failed = 'webgl2'; return; }
    this.most = most3d(gl);
    this.light = new Light(gl, this.sky, () => { this.drawn = null; });
    if (!this.pieces.length) this.failed = 'no world';
    this.c.addEventListener('webglcontextlost', () => { this.failed = 'lost'; this.ready = false; });
  }

  // What its season asks one to wear (folk.js's wears).
  get #warm() { return { summer: 2, spring: 1 }[this.sky.season] ?? 0; }

  // What makes a sound near the road, for the sound of the ride (engine/sounds.js's nearby).
  get near() {
    return (this.nears ||= [...this.parts.values()].flatMap(p => (this.on ? this.explorer.heard(this.on, this.win.roads, p.heard) : p.heard)).sort((a, b) => a.d - b.d));
  }

  // The light over it now (engine/sky.js's lightOf).
  get L() { return this.light.L; }

  // From now on it is this sky (skyOf's or skyNow's): the light, the weather
  // and how far one sees, with nothing built again. The season stays the one
  // it was made in.
  setSky(sky) {
    if (!this.light?.set(sky)) return;
    this.drawn = null;
    if (this.pictures) this.light.ask();
  }

  // Where the rider is, d m along as ridden (route.js's place): the pieces
  // Held says are built, those under the rider first, then the next one
  // ahead, then the one behind, if it is not there (a loop's start, a
  // jump): its far ground lies under theirs. The rest is let go. A piece not
  // baked yet waits. Ready while those under the rider are built. Each
  // frame, built or not.
  go(d) {
    if (this.failed || !this.gl) return;
    if ((this.win && !this.win.route) || d > this.explorer?.since) { this.#wander(d); return; }
    const more = this.id.startsWith('gpx:') && piecesOf(this.id, this.home);
    if (more?.length) this.pieces = more;
    const { at, own, want } = (this.held ||= new Held(this.pieces, this.home)).at(d);
    for (const k of [...this.parts.keys()]) if (!want.includes(k)) this.#drop(k);
    if (this.job && !want.includes(this.job.i)) { this.job.worker.terminate(); this.job = null; }
    const next = want.find(k => !this.parts.has(k) && this.pieces[k].url);
    if (!this.job && next !== undefined) this.#build(next);
    this.at = at;
    this.waiting = !this.pieces[at].url || !this.pieces[own].url;
    this.#show(this.parts.has(at) && this.parts.has(own));
  }

  #show(there) {
    if (there) this.since ||= performance.now();
    this.ready = there && (this.made.done || performance.now() - this.since > PAINT_WAIT);
    this.c.hidden = !this.ready;
  }

  // The road beyond the route's end, as soon as it is known (explore.js's onward); or null, where the ride no longer ends there.
  goOn(explorer) {
    if (this.win && !this.win.route) return;
    if (this.win) Object.assign(this, this.laid, { win: null, on: null, from: 0, nears: null });
    this.explorer = explorer;
    if (!explorer || !this.made || this.guide) return;
    const all = [], guide = this.#guide((vs, fs) => { const q = program(this.gl, vs, fs); all.push(q); return q; });
    this.linked.then(() => this.#link(all)).then(ok => { if (ok) this.guide = guide; }, () => {});
  }

  #guide(make) { return new Guide(this.gl, make, getComputedStyle(document.documentElement).getPropertyValue('--go').trim()); }

  // Past the end of the route what is built along it is the first window: of its own road, with the other roads as they lie in its land.
  #last() {
    const { place, path: { leeway, falls, lane }, route } = this.laid, n = leeway.length, roads = new Float32Array(n * 4).fill(NaN);
    for (let k = 0; k * ROAD_STEP < route.total; k++) { const { x, y, z, dir } = place(k * ROAD_STEP); roads.set([x, y, z, dir], k * 4); }
    this.win = { ...this.origin, roads, leeway, falls, lane, route, has: new Set() };
  }

  // Exploring: a window of the roads round the rider, built as a small world of its own. The next is built when the way ahead leaves what is
  // finished in this one, by a turn or by riding on; until it is there this one is drawn, and ridden as far as it is finished.
  #wander(d) {
    if (this.job && !this.job.win) { this.job.worker.terminate(); this.job = null; }
    if (!this.win && this.laid) this.#last();
    const { explorer, win, detail } = this, until = win ? explorer.until(win, d) : 0;
    if (!this.job && until < d + NEED) this.#build(0, explorer.window(d, LEVELS[detail].roam * 1000));
    explorer.built = win && !win.route && this.job ? until : Infinity;
    this.#show(!!win);
  }

  // The way the riders are on, d m along: anew as another turn is chosen or another window is drawn, and before it ends. From one to
  // the other it goes smoothly, in dt s at a time.
  #course(d, dt) {
    const { win, on, explorer } = this, slip = on?.place.slip.map(v => v * Math.exp(-2 * dt)) || [0, 0, 0];
    if (on?.win !== win || on.parted !== explorer.parted || on.from + on.route.total < d + NEED) {
      const S = region(win.style, this.land, win.lat0), c = explorer.course(d, win, this.parts.get(this.at).ground, r => lookOf(r, S).w / 2 - 1.5);
      Object.assign(c, { win, parted: explorer.parted }, laid(c.route, { ...win, ...c.path }, c.place));
      if (on) {
        const p = on.place(d - on.from), q = c.place(d - c.from);
        [p.x - q.x, p.y - q.y, p.z - q.z].forEach((v, i) => { slip[i] = v; });
        if (Math.hypot(...slip) > 20) slip.fill(0); // no road runs so far beside itself: a jump along it
      }
      Object.assign(this, { on: c, from: c.from, route: c.route, place: c.place, path: c.path, nears: null });
    }
    this.on.place.slip = slip;
  }

  // Whether the road from a to b, m as ridden, is there to ride on; what the server still bakes is not waited for.
  has(a, b) {
    if (this.win && !this.win.route) return this.ready && this.explorer.until(this.win, a) >= b;
    for (let d = a; this.ready && d <= b; d += 50) {
      const { at, own } = this.held.at(d);
      if ([at, own].some(k => !this.parts.has(k) && this.pieces[k].url)) return false;
    }
    return this.ready;
  }

  // What builds a piece (stage.js has one of its own).
  worker() { return new Worker(new URL('./scenery-worker.js', import.meta.url), { type: 'module' }); }

  // Builds piece k; or, exploring, a window of the roads (engine/explore.js's).
  #build(k, win = null) {
    const p = win ? { url: this.explorer.graph.url } : this.pieces[k], worker = this.worker();
    const job = (this.job = { i: win ? ++this.windows : k, worker, win });
    this.progress = { stage: 'fetch', at: 0, to: 0.22, t: performance.now() };
    worker.onmessage = e => {
      if (this.job !== job) return;
      if (e.data.progress?.at > 0) this.begin(); // there is a world
      if (e.data.uses) this.#need(e.data.uses).catch(() => {}); // #take waits for it, and says so
      if (e.data.progress) { this.progress = { ...e.data.progress, t: performance.now() }; return; }
      worker.terminate();
      if (e.data.error) { this.failed = e.data.error; return; }
      if (p.cut || win) this.file = { url: p.url, packed: e.data.packed };
      this.#take(job, e.data).catch(err => { if (this.job === job) this.failed = this.gl.isContextLost() ? 'lost' : String(err?.message || err); })
        .finally(() => { if (this.job === job) this.job = null; });
    };
    worker.onerror = e => { if (this.job === job) this.failed = e.message || 'worker'; };
    const { home: route, detail, sky, lines } = this;
    const packed = this.file?.url === p.url ? this.file.packed : null;
    worker.postMessage(win ? { url: p.url, packed, rides: win.rides, land: win.land, box: win.box, detail, sky }
      : { url: p.url, packed, cut: p.cut, route, detail, sky, lines, ...this.held.share(k) });
  }

  // The sharpness chosen; and the one drawn, and what is left out (engine/pace.js's
  // ladder): less while frames are slow or the phone is hot.
  get chosen() { return scale3d() || screenScale(this.detail); }

  get step() {
    const { chosen } = this, hot = heat();
    if (!this.pace || this.pace.of !== chosen || this.pace.hot !== hot) this.pace = Object.assign(new Pace(ladder(SCALES, chosen, hot)), { of: chosen, hot });
    return this.pace.step;
  }

  get scale() { return this.step[0]; }

  get coarser() { return this.scale < this.chosen || this.step[1] > 0; }

  // Without the grass and some of the people; and without shadows, the leaves near by and the water's mirror too.
  get fewer() { return this.step[1] > 0; }

  get plain() { return this.step[1] > 1; }

  close() {
    this.job?.worker.terminate();
    this.job = null;
    if (this.explorer) this.explorer.built = Infinity;
    const gl = this.gl;
    if (gl && !gl.isContextLost()) {
      for (const k of [...this.parts.keys()]) this.#drop(k);
      for (const b of this.shared) gl.deleteBuffer(b);
      this.actors?.close();
      this.fittings?.close();
      this.forest?.close();
      this.lawn?.close();
      this.letters?.close();
      this.guide?.close();
      this.mirror?.close();
      this.film?.close();
      this.relief?.close();
      this.upscale?.close();
      this.clouds?.close();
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
    await this.#need(m.uses);
    if (!(await (this.set ||= this.#setup(m)))) return;
    for (const step of this.#steps(m, part)) {
      step();
      this.gl.bindVertexArray(null);
      await pause();
      if (this.job !== job) { this.#free(part); return; }
    }
    // One that comes later shows with all its pictures, as those before it do.
    if (this.since) await this.made.painted;
    if (this.job !== job) { this.#free(part); return; }
    const { win } = job;
    // All pieces in one frame: the route's first point (docs/world3d.md, "A world in pieces"). Of windows the one before goes as this
    // one comes, in one picture.
    if (win) {
      for (const old of [...this.parts.keys()]) this.#drop(old);
      const { lat0, lon0, style, roads, leeway, falls } = m;
      Object.assign(win, { lat0, lon0, style, roads, leeway, falls, lane: this.win?.lane ?? m.lane });
      Object.assign(this, { win, at: k, land: m.land, by: m.by });
    } else if (!this.place) {
      this.laid = laid(this.home, m);
      Object.assign(this, this.laid, { origin: { lat0: m.lat0, lon0: m.lon0, style: m.style }, land: m.land, by: m.by });
    } else for (const of of ['leeway', 'falls', 'lifts']) {
      // How the road lies in this piece, which the first knew only by its place.
      const per = m[of].length / m.leeway.length, at = d => Math.ceil(d / ROAD_STEP) * per, { from, to } = this.pieces[k], { total } = this.home, { path } = this.laid;
      for (const [a, b] of from < 0 ? [[total + from, total], [0, to]] : [[from, Math.min(to, total)]]) path[of].set(m[of].subarray(at(a), at(b + ROAD_STEP)), at(a));
    }
    this.parts.set(k, part);
    this.forest.add(k, part);
    this.actors.add(k, m.life);
    this.letters.add(k, m.life);
    this.nears = null;
    this.fields = m.fields; // the colours of the crops now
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
    this.forest.drop(k);
    this.nears = null;
    this.letters.drop(k);
  }

  #free({ buffers, arrays, signs = [] }) {
    const { gl } = this;
    for (const b of buffers) gl.deleteBuffer(b);
    for (const v of arrays) gl.deleteVertexArray(v);
    for (const g of signs) if (g.map) gl.deleteTexture(g.map);
  }

  // What a piece has, as far as it is known (engine/world/pack.js's usesOf): the pictures of its materials, its trees' models and
  // the pictures of their leaves and barks, those there are not yet. Those first: a slow device shows a world before all of them are
  // painted (PAINT_WAIT), and a tree needs its leaves more than a road its stones.
  async #need({ mats, trees, bare }) {
    await this.forest.grow(trees, bare);
    this.made.want('sheets', this.forest.sheets);
    this.made.want('ground', mats.filter(m => m <= MATERIALS.length).map(m => m - 1));
    this.made.want('fronts', mats.filter(m => m >= FRONT_AT).map(m => m - FRONT_AT));
  }

  // What every piece draws with is begun while the first is built, so that it
  // is there when that is: the pictures of what the world is made of
  // (pictures.js), painted from now on, and the programs, side by side
  // (linked: once they are all done; false when the GPU is gone).
  begin() {
    if (this.made) return;
    const { gl } = this;
    if (this.textures) this.surfaces = weathered();
    this.made = new Pictures(gl, { textures: this.textures, most: this.detail ? 512 : 256, come: kind => {
      this.drawn = null;
      if (kind === 'ground' || kind === 'wide') this.lawn?.come();
      if (kind !== 'sheets') return;
      this.forest.come();
      // The shadows of the crowns again, now with their leaves.
      this.shadows?.layers.forEach(l => { l.key = null; });
    } });
    const all = [], make = (vs, fs) => { const q = program(gl, vs, fs); all.push(q); return q; };
    // Shadows where the sun is seen, and not at the lowest detail.
    if (this.detail > 0) this.shadows = new Shadows(gl);
    // Of what takes shadows two: in the open, and with them.
    const both = (vs, fs) => [make(vs, fs.replace(SUNLIT, OPEN)), ...(this.shadows ? [make(vs, fs)] : [])];
    if (LEVELS[this.detail].mirror) this.mirror = new Mirror(gl);
    if (this.detail) this.film = new Film(gl, make, { shade: LEVELS[this.detail].shade });
    this.mesh = both(MESH_VS, GROUND_FS);
    this.far = make(MESH_VS, FAR_FS);
    if (LEVELS[this.detail].relief) this.relief = new Relief(gl, make, LEVELS[this.detail].relief);
    this.rider = both(RIDER_VS, RIDER_FS);
    if (this.shadows) {
      const cast = vs => make(vs, DEPTH_FS);
      this.casts = { mesh: cast(CAST_VS), rider: cast(RIDER_VS) };
    }
    this.upscale = new Upscale(gl, make);
    this.patch = make(BOARD_VS, PATCH_FS);
    this.sign = make(BOARD_VS, SIGN_FS);
    this.skyP = make(SKY_VS, SKY_FS);
    this.clouds = new Clouds(gl, make, LEVELS[this.detail].sky);
    // Who is along the road, and the word over the finish.
    this.actors = new Actors(gl, make, !!this.shadows, this.#warm);
    this.fittings = new Fittings(gl, make, !!this.shadows);
    if (this.explorer) this.guide = this.#guide(make);
    this.letters = new Letters(gl, make, !!this.shadows, target => this.#sharp(target));
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.forest = new Forest(gl, make, { detail: this.detail, shadows: !!this.shadows, still });
    if (LEVELS[this.detail].lawn) this.lawn = new Lawn(gl, make, { detail: this.detail, still, season: this.sky.season });
    for (const come of [body, folk]) come().catch(() => {}); // the riders' own, and who stands along the road; #setup hears of it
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

  // And their shapes: the riders, and the trees as the season has them.
  async #setup(m) {
    if (!(await this.linked)) return false;
    await Promise.all([body(), folk()]);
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
    // A man's and a woman's model, each as fine as it is asked for (riderModel's level): coarse, but at the low detail fine too, and my own as
    // I see myself from my bike, all before the ride, as one made on the way holds it up; else once it is asked for.
    const bodies = [[], []];
    this.body = (woman, level) => (bodies[woman ? 1 : 0][level] ||= (() => {
      const { data, idx } = indexed(riderModel(woman, level), RIDER_CORNER), v = gl.createVertexArray();
      gl.bindVertexArray(v);
      buffer(packed(data));
      laidOut(gl);
      numbers(idx);
      gl.bindVertexArray(null);
      return Object.assign(v, { n: idx.length, type: type(idx) });
    })());
    for (const woman of [false, true]) for (const level of [0, ...(this.detail ? [1] : []), ...(woman === !!me.woman ? [2] : [])]) { this.body(woman, level); await pause(); }
    this.boardVao = vao(new Float32Array([-0.5, 0, 0.5, 0, 0.5, 1, -0.5, 0, 0.5, 1, -0.5, 1]), 2);
    this.skyVao = vao(new Float32Array([-1, -1, 3, -1, -1, 3]), 2);
    // Those a model made, as they come (make views waits for them).
    this.pictures = Promise.all([this.letters.come, this.fittings.come, this.light.ask(), this.made.all, ...(this.textures ? [this.#surfaces()] : [])]);
    gl.bindVertexArray(null);
    this.timer = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    this.queries = [];
    return !gl.isContextLost();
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

  // What brings a piece's meshes onto the GPU, step by step, into part: {vao, buffers, arrays, runs, boxes, ...}.
  #steps(m, part) {
    const { gl } = this, { buffers, arrays } = part;
    const buffer = (target, data) => { const b = gl.createBuffer(); gl.bindBuffer(target, b); gl.bufferData(target, data, gl.STATIC_DRAW); buffers.push(b); return b; };
    const array = () => { const v = gl.createVertexArray(); arrays.push(v); gl.bindVertexArray(v); return v; };
    Object.assign(part, { vao: array(), trees: m.trees, runs: m.runs, waters: m.waters, relief: m.relief, boxes: m.boxes, groves: m.groves, decos: m.decos,
      ground: new Ground(m.ground, m.ground.data), signs: m.signs, heard: m.life.near,
      open: m.open && new Grid(m.open, m.open.data) });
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
      // The houses' windows and what else there is much of.
      ...FITS.map(kind => () => { (part.fits ||= {})[kind] = this.fittings.upload(kind, m.fits[kind], part); }),
    ];
  }

  // The room across the road at d, for engine/bunch.js: less where a car comes.
  across(d) { d -= this.from; return makeWay(acrossAt(this.path, this.route, d), at(this.route, d).x, this.actors.coming); }

  // s: as World's: {route, d, dt, past, eye, riders, wider}, bars (how far the camera is onto my bike, 0 behind me to 1 over its bars), turned (engine/world/camera.js's dragged),
  // clock: the ride's, s, the same for all in it (engine/actors.js's driving), and cam: the camera, where it does not go by the rider (stage.js).
  draw(s) {
    if (!this.ready) return;
    const t0 = performance.now();
    const w = this.c.clientWidth, h = this.c.clientHeight;
    if (!w || !h) return;
    // Also before the end of the route, while another rides beyond it.
    if (this.win || s.riders.some(r => r.d > this.explorer?.since)) {
      if (!this.win) this.#last();
      this.#course(s.d, s.dt || 0.03);
      if (this.guide?.at(this.explorer, s.d, this.on)) this.drawn = null;
      s = { ...s, d: s.d - this.from, riders: s.riders.map(r => ({ ...r, d: r.d - this.from })) };
    }
    // The part of the screen the numbers leave free: the picture is made
    // for that, and goes on under them.
    const fr = s.frame && s.frame.w > 40 && s.frame.h > 40 ? s.frame : { x: 0, y: 0, w, h };
    // Behind me (aim), over my bars (eyes), or on its way between the two. Which way each looks as the rider dragged it (turned) comes over that.
    const me = s.bars && s.riders.find(r => r.me), dt = s.dt || 0.03, side = pathAt(this.path, this.route, s.d, s.eye || 0);
    const k = this.bars = me ? +s.bars : 0;
    const mine = k > 0 && this.#stance(me);
    if (mine) mine.roll += swing(this.pedal.get(me.id) || 0, me.sprinting) / 2; // I go half as far aside as the bike under me
    this.eyes = mine ? onBike(this.place, s.d, side, mine, lowOf(me), this.eyes, dt, half(fr, h)) : null;
    this.aim = k < 1 ? camera(this.place, s.d, side, this.aim, dt, room(fr.w, fr.h), BACK + (s.wider || 0), half(fr)) : null;
    const across = acrossAt(this.path, this.route, s.d), free = 1.9, ground = this.parts.get(this.at).ground, i = this.place.ride(s.d, side);
    const turn = (cam, me) => cam && turnedBy(cam, s.turned || STRAIGHT, me, { left: (s.eye || 0) - across.lo + free, right: across.hi - (s.eye || 0) + free },
      (x, y) => (ground.inside(x, y) ? ground.at(x, y) : -Infinity)), [behind, over] = [turn(this.aim, i), turn(this.eyes, null)];
    this.cam = s.cam || (behind && over ? between(behind, over, k) : behind || over);
    const view = lens(this.cam, w, h, fr, k ? ONBIKE.near : NEAR);
    this.nearView = lens(this.cam, w, h, fr, 0.08, 30);
    const cam = this.cam;
    const scale = this.scale;
    const riders = this.#riders(view, w, s);
    // Who is along the road moves on also while the riders stand still: some pictures a second for that, but at the low detail.
    this.clock = s.clock ?? this.time;
    const alive = this.detail ? Math.floor(this.clock * ALIVE) : 0;
    // A piece more or less, or another under the rider (its far ground), is another picture.
    const key = [cam.x.toFixed(2), cam.y.toFixed(2), cam.z.toFixed(2), cam.yaw.toFixed(4), cam.pitch.toFixed(4), w, h, scale, fr.x, fr.y, fr.w, fr.h,
      this.at, ...this.parts.keys(), alive, ...riders.flatMap(r => [...r.at, r.turned].map(v => v.toFixed(2)))].join();
    this.frame.drew = key !== this.drawn;
    if (this.frame.drew) { this.drawn = key; this.#render(view, w, h, scale, riders); }
    // The time from one picture to the next, while it moves, sets the pace: the screen's (past), as the page's own shakes with its work.
    if (this.frame.drew && this.went) this.pace.frame((s.past ?? s.dt ?? 0) * 1000, t0);
    this.went = this.frame.drew;
    this.#readTimer();
    this.#overlay(riders, w, h, s);
    this.frame.js = performance.now() - t0;
  }

  // How a rider's bike stands on the road: where, m right of its middle (off), its slope between the wheels, which way they go,
  // aside too, and how it leans into the bend.
  #stance(r) {
    const off = pathAt(this.path, this.route, r.d, r.side || 0), by = more => this.place.ride(r.d + more, off), p = by(0);
    return { p, off, dir: p.dir + Math.atan2(r.vy || 0, Math.max(2, r.v || 0)), up: Math.atan((by(0.6).z - by(-0.4).z) * EX),
      roll: leaning(r.v || 0, bending(m => by(m).dir), r.ay) };
  }

  // The riders in sight: where each is on the picture (q), and in the world
  // (at: x, y and the height as drawn), and its bones there.
  #riders(view, w, s) {
    const { cam } = this, ground = this.parts.get(this.at).ground, out = [];
    // From the bike, as my head turns aside, my bars and arms go down out of the picture: one hand alone at its edge is nobody's.
    const sunk = 0.6 * smooth(0.4, 0.75, Math.abs(s.turned?.turn || 0)), sink = m => { for (let i = 14; i < m.length; i += 16) m[i] -= sunk; return m; };
    for (const r of s.riders) {
      const { p, off, dir, up, roll } = this.#stance(r), { x, y } = p;
      const mine = r.me && this.bars > 0, q = mine ? [w / 2, 0, 1, 1e3] : view.project(x, y, p.z + 0.04) || (this.bars ? this.nearView.project(x, y, p.z + 1) : null);
      const turned = (this.pedal.get(r.id) || 0) + ((r.cadence || 0) / 60) * Math.PI * 2 * (s.dt || 0);
      this.pedal.set(r.id, turned);
      // Nor one the camera would ride through: the picture would be from inside it.
      const away = Math.hypot(x - cam.x, y - cam.y);
      if (!q || q[2] > 300 || (!r.me && (away < (this.bars ? 0.4 : 1.4) || hidden(ground, cam, x, y, p.z + 1)))) continue;
      // On the road as it is drawn (the mesh's uLift).
      const at = [x, y, p.z * EX + 0.1 * liftOf(q[2])], look = lookFor(r), stand = eyes => bound(standing(pose(turned, r.d, r, look, eyes), dir, up, roll), look.woman);
      const ahead = [Math.sin(dir) * Math.cos(up), Math.cos(dir) * Math.cos(up), Math.sin(up)];
      out.push({ r, q, at, off, turned, ahead, look, close: !r.ghost && (mine || q[2] < view.near + LONG), fine: this.detail > 0 && !this.plain && q[3] > FINE,
        // As the camera comes onto my bike the rest of me fades (whole) right before it is where I am, and my arms go to where I see them from there.
        bones: stand(null), own: mine && sink(stand([...eyesAt(lowOf(r)), smooth(0.85, 1, this.bars)])), whole: mine ? 1 - smooth(0.8, 0.95, this.bars) : 0 });
    }
    return out;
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
    const sharp = Math.min(scale, this.most / Math.max(w, h)), W = Math.round(w * sharp), H = Math.round(h * sharp);
    // The canvas has the screen's pixels, or those drawn where they are more (upscale.js).
    const full = Math.max(sharp, Math.min(devicePixelRatio || 1, this.most / Math.max(w, h))), over = [Math.round(w * full), Math.round(h * full)];
    if (this.c.width !== over[0]) this.c.width = over[0];
    if (this.c.height !== over[1]) this.c.height = over[1];
    const timing = this.timer && this.queries.length < 4 ? gl.createQuery() : null;
    if (timing) gl.beginQuery(this.timer.TIME_ELAPSED_EXT, timing);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    const { plain, light } = this;
    light.write(this.time, !!this.made.maps.wide);
    for (const k of [...KINDS, 'deco', 'trees', ...TREES, ...PLANTS, 'lawn', 'riders', 'life', 'fittings']) this.frame[k] = 0;
    const f = new Frame(this, view, W, H, riders);
    // (d: along the road that is built, for the cars on it.)
    const own = this.win?.route, rides = riders.filter(o => !o.r.ghost)
      .map(({ at: [x, y], r, off, ahead }) => ({ x, y, ahead, d: own ? place(own, r.d + this.from).x : place(this.route, r.d).x, off }));
    this.actors.frame(cam, { clock: this.clock, time: this.time, riders: rides, detail: this.fewer ? 0 : this.detail, half: Math.atan2(w, 2 * view.F), shaded: f.cast,
      rains: light.L.rain > 0.3 });
    this.forest.frame(cam, Math.atan2(w, 2 * view.F), this.made.at.sheets);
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
  // How near the sea lies, which the wind takes the spray from, 0..1: by where it blows from, and how high the road is.
  #bySea() {
    const { cam } = this, [x, y] = this.light.blow, l = Math.hypot(x, y) || 1, open = this.parts.get(this.at)?.open;
    if (!open || cam.ground > HIGH) return 0;
    for (const m of [25, 55, 90]) for (const a of [0, -0.6, 0.6]) {
      const k = open.nearest(cam.x - (x * Math.cos(a) - y * Math.sin(a)) * (m / l), cam.y - (x * Math.sin(a) + y * Math.cos(a)) * (m / l));
      if (k > 0) return (k / 2) * (1 - m / 140) * Math.min(1, (HIGH - cam.ground) / 8);
    }
    return 0;
  }

  #overlay(riders, w, h, s) {
    const { c, ctx } = this.ov;
    const ratio = Math.min(2, devicePixelRatio || 1);
    if (c.width !== Math.round(w * ratio)) c.width = Math.round(w * ratio);
    if (c.height !== Math.round(h * ratio)) c.height = Math.round(h * ratio);
    // Left alone while there is nothing on it: the page then has one layer less to put over the picture anew.
    const some = !!this.L.rain || !!this.light.gale || riders.some(({ r }) => r.name);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    if (some || this.written) ctx.clearRect(0, 0, w, h);
    this.written = some;
    c.riders = riders.map(({ r, q }) => ({ id: r.id, x: q[0], y: q[1], k: q[3] })); // who was drawn where, for the checks
    names(ctx, riders, w, (s.wider || 0) > 5);
    this.time += s.dt || 0;
    const slant = aslant(this.sky.wind, this.cam.yaw);
    rain(ctx, w, h, this.L, this.time, slant);
    // By the sea, no more than some metres over it, its spray comes over the road.
    if (this.light.gale) spray(ctx, w, h, this.light.gale * this.#bySea(), this.time, slant);
  }
}

const STRAIGHT = { turn: 0, tilt: 0 }; // the picture as no one dragged it
const LONG = 1.1; // m: from the middle of a bike to its end, and a little
const HIGH = 14; // m over the sea: no spray comes higher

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

// The road of a world that is built, m along the route: where one is on it (there), and how far aside one may ride and how it falls to its
// sides (m: the worker's).
function laid(route, { lat0, lon0, lane, leeway, falls, lifts }, there = placer(route, lat0, lon0)) {
  const path = { lane, leeway, falls, lifts };
  there.keep = lane < 0 ? -1 : 1;
  there.rise = (d, off) => riseAt(path, route, d, off);
  there.lift = x => liftAt(path, x);
  return { route, path, place: there };
}
