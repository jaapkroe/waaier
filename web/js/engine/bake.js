// A route's world from Overture Maps and Mapterhorn's heights: the worlds of
// the app's own routes (make worlds), and of a rider's own, which the
// server bakes in pieces along the route, as a Node process (routes/bake.mjs;
// a prototype: docs/world3d.md, "A route of one's own"). No DOM.
//
// bake(route, options, sources, progress) gives a Promise of the world as
// web/worlds/<id>.bin has it (gzipped), for scenery.js as it is.
//   route: { lat, lon }, in degrees, a point every 10 m or so (route.js's);
//     ele where known, for defaults.
//   options: defaults(route)'s (margin, far, coarse), and id, land
//     (the country), style, fog and signs, as routes/<id>.json has them
//     for the app's routes; else the country from Overture's divisions,
//     the style from looks.js.
//     A piece of a longer route also has origin, [lat0, lon0], the frame of
//     all its pieces (the route's first point), and piece, { from, to, at },
//     which its header keeps, with the margin: the metres along the route it
//     covers, and the number of its first point in the route (own's first).
//     A square of land beside a route's world (world/squares.js) has no
//     route: null, and options has square, [i, j], origin, the frame of
//     that world, and far, whether that has mountains round it; without far
//     it is the first one, where one starts, and its own heights say so.
//   sources: plan(type, box) → a Promise of the plan of GET
//     /api/overture/plan (docs/server.md) of one of Overture's types (THEMES)
//     for box ([w, s, e, n], degrees); bytes(file, start, length) → a
//     Promise of those bytes of a file of a plan; dem(z, x, y) → a Promise
//     of that tile of heights, or null (heights.js); cover(file, start,
//     length) → a Promise of those bytes of a file of what covers the land
//     far off, or null (cover.js).
//   progress({ stage, bytes }): as each stage begins, and the bytes fetched
//     (Overture's and the tiles').
// Of Overture it reads each theme once, a row group at a time, some fetched
// ahead (AHEAD, BUDGET), FETCHES requests at most at once; of a row its box
// first, the rest only of the rows in the route's box. The ground it paints
// as the rows come; of the rest, all of it in the box: a world, not a road
// with what stands beside it. What it holds is bounded by the box, MOST
// cells.

import { fromPlan, readRows } from './parquet.js';
import { wkb } from './wkb.js';
import { cover as coverOf } from './cover.js';
import { follow, NEAR } from './follow.js';
import { Lines, local, polygonal, area, areaOf, largest, centroid, inPolygon, polygonDist, rectangle, simplify, length, along, substring, fill } from './geom.js';
import { DETAIL, grid as heights, tileOf } from './heights.js';
import { readable } from './latin.js';
import { biomeAt } from './biomes.js';
import { styleOf } from './places.js';
import { TILE } from './scenery.js';
import { BEYOND, boxOf as squareBox } from './world/squares.js';

const M = 111195.08; // m per degree of latitude, as route.js
const RAD = Math.PI / 180;
const CELL = 5; // m per cell of the ground grids
export const SIDE = 4000; // cells: 20 km (the Alpe's world is 8 × 9 km)
const MOST = SIDE * SIDE; // cells at most: 20 × 20 km, or longer and as much narrower
// What covers the ground (the renderer has the colours).
const [GRASS, FARM, MEADOW, FOREST, HEATH, SAND, ROCK, TOWN, WATER, SEA, SNOW, WET, ORCHARD, PAVED, PARK, SCRUB, CEMETERY, PITCH, VINEYARD] =
  Array.from({ length: 19 }, (_, i) => i);
const LANDS = 25000; // m: how far from the box a place still says which country it is
// Round a route in the mountains: the far ground, and beyond it the far view; samples to a side, m apart,
// and the zoom of their heights (50 and 200 km a side; 9 the least the server's heights have). What covers them
// (cover.js) is there in COVERED cells to a side; WorldCover's classes as ours.
export const COVERED = 500;
const OURS = { 10: FOREST, 20: SCRUB, 30: MEADOW, 40: FARM, 50: TOWN, 60: ROCK, 70: SNOW, 80: WATER, 90: WET, 95: FOREST, 100: HEATH };
const ROUND = { far: { n: 250, cell: 200, zoom: 9 }, view: { n: 400, cell: 500, zoom: 9 } };
// Row groups read ahead: AHEAD at most, BUDGET bytes of them at most (a
// group's chunks, compressed; once decoded some three times that). Requests
// at once, for Overture's bytes and the heights.
const AHEAD = 8, BUDGET = 24 << 20, FETCHES = 16;

// Overture's types, each read once, and the columns of each it reads (of
// names only the primary; of divisions those by language too, and the
// country), for a plan made without the server (routes/bake.mjs) and as the
// server's overtureThemes.
const COVER = ['subtype', 'class', 'geometry', 'is_salt'];
const BUILT = ['height', 'min_height', 'num_floors', 'roof_shape', 'roof_height', 'geometry', 'facade_color', 'roof_color'];
export const THEMES = {
  land: ['theme=base/type=land', COVER], land_cover: ['theme=base/type=land_cover', COVER], land_use: ['theme=base/type=land_use', COVER],
  water: ['theme=base/type=water', COVER], place: ['theme=places/type=place', ['basic_category', 'confidence', 'names.primary', 'geometry']],
  building: ['theme=buildings/type=building', [...BUILT, 'id', 'subtype', 'class', 'facade_material', 'roof_material', 'names.primary',
    'is_underground']],
  building_part: ['theme=buildings/type=building_part', [...BUILT, 'building_id']],
  infrastructure: ['theme=base/type=infrastructure', ['subtype', 'class', 'geometry', 'height', 'source_tags']],
  segment: ['theme=transportation/type=segment', ['subtype', 'class', 'subclass', 'geometry', 'road_surface', 'road_flags', 'rail_flags']],
  division: ['theme=divisions/type=division', ['subtype', 'class', 'names.primary', 'names.common', 'geometry', 'country']],
};

// Infrastructure kept as points and as lines; the kinds of building named.
const words = s => new Set(s.split(' '));
const POINTS = words('street_lamp bollard bench bus_stop traffic_signals crossing waste_basket artwork viewpoint information communication_tower '
  + 'mobile_phone_tower bell_tower defensive lighting water_tower lighthouse observation cooling power_tower power_pole generator pylon '
  + 'aerialway_station cattle_grid gate lift_gate cycle_barrier flagpole cross wayside_cross wayside_shrine fountain bicycle_parking');
const LINES = words('hedge wall fence guard_rail retaining_wall city_wall jersey_barrier power_line minor_line gondola chair_lift cable_car '
  + 'drag_lift platter t-bar rope_tow mixed_lift goods');
const NAMED = words('church chapel cathedral windmill castle tower water_tower');
const RANK = { church: 5, hotel: 4, cafe: 3, museum: 2, shop: 1, monument: 0 };

// The settings for a route of one's own: 1 km round it, so that its start
// and end, and each road and street it crosses, lie in a town or a land and
// not at the edge of one; one whose highest point (its ele) lies 300 m or
// more above its lowest also gets the mountains round it (far: ROUND), and
// then 1500 m round it, as Calobra and Lavaux have.
// The grids coarse away from the route, as every world's; a square of land,
// which has none, in full, with the mountains of the world it lies beside.
const HILLY = 300; // m between the lowest and the highest
export function defaults(route, { square, far } = {}) {
  let lo = Infinity, hi = -Infinity;
  for (const e of route?.ele ?? []) if (Number.isFinite(e)) { lo = Math.min(lo, e); hi = Math.max(hi, e); }
  if (!square) far = hi - lo >= HILLY;
  return { margin: far ? 1500 : 1000, far, coarse: !square };
}

const r1 = x => Math.round(x * 10) / 10;
const pts = l => Array.from({ length: l.length / 2 }, (_, k) => [r1(l[2 * k]), r1(l[2 * k + 1])]);
const cut = (s, n) => Array.from(s).slice(0, n).join('');

const lo = a => a.reduce((m, v) => Math.min(m, v), Infinity), hi = a => a.reduce((m, v) => Math.max(m, v), -Infinity);

// The box of a route's world, options as bake's: the route in metres in the
// frame of origin (else its first point), xs, ys and xy; its box round it
// with the margin, x0 to x1 and y0 to y1; W × H cells of CELL m. Of a square
// of land its own box, and for a route the one point in its middle.
export function worldBox(route, o) {
  const [lat0, lon0] = o.origin ?? [route.lat[0], route.lon[0]], kx = M * Math.cos(lat0 * RAD);
  if (o.square) {
    const [x0, x1, y0, y1] = squareBox(o.square, BEYOND), xy = [(x0 + x1) / 2, (y0 + y1) / 2];
    return { lat0, lon0, kx, xs: [xy[0]], ys: [xy[1]], xy, x0, x1, y0, y1, W: (x1 - x0) / CELL, H: (y1 - y0) / CELL };
  }
  const N = route.lat.length;
  const xs = new Float64Array(N), ys = new Float64Array(N), xy = new Float64Array(2 * N);
  for (let i = 0; i < N; i++) {
    xs[i] = xy[2 * i] = (route.lon[i] - lon0) * kx;
    ys[i] = xy[2 * i + 1] = (route.lat[i] - lat0) * M;
  }
  // A piece's edges on the app's tiles (scenery.js's TILE cells of 10 m), as every piece's: where two
  // meet, their samples, coarse bands and tiles are the same, and so is their ground.
  const snap = o.origin ? TILE * 2 * CELL : CELL;
  const x0 = Math.floor((lo(xs) - o.margin) / snap) * snap, x1 = Math.ceil((hi(xs) + o.margin) / snap) * snap;
  const y0 = Math.floor((lo(ys) - o.margin) / snap) * snap, y1 = Math.ceil((hi(ys) + o.margin) / snap) * snap;
  return { lat0, lon0, kx, xs, ys, xy, x0, x1, y0, y1, W: Math.trunc((x1 - x0) / CELL), H: Math.trunc((y1 - y0) / CELL) };
}

export async function bake(route, options, sources, progress = () => {}) {
  const o = { ...defaults(route, options), ...options };
  const { lat0, lon0, kx, xs, ys, xy, x0, x1, y0, y1, W, H } = worldBox(route, o), N = xs.length;
  if (W * H > MOST) throw new Error(`bake: ${W} × ${H} cells, more than ${MOST / 1e6} million: the route lies too far apart`);
  const [w, s, e, n] = [lon0 + x0 / kx, lat0 + y0 / M, lon0 + x1 / kx, lat0 + y1 / M];
  const line = new Lines([xy]);

  // Fetching: FETCHES at once, counted.
  let fetched = 0;
  const tell = stage => progress({ stage, bytes: fetched });
  const queue = limiter(FETCHES);
  const counted = async p => {
    const b = await p;
    fetched += b?.length || 0;
    return b;
  };
  const bytes = (file, start, len) => queue(() => counted(sources.bytes(file, start, len)));
  const dem = (z, x, y) => counted(sources.dem(z, x, y));
  // The rows of a theme in the box (or another), each with its geometry in
  // metres (g), a row group at a time, the next ones fetched meanwhile.
  async function* rows(type, [bw, bs, be, bn] = [w, s, e, n]) {
    tell(type);
    const inBox = b => b && b.xmin < be && b.xmax > bw && b.ymin < bn && b.ymax > bs;
    const plan = await sources.plan(type, [bw, bs, be, bn]);
    const groups = fromPlan(plan, bytes).flatMap(f => f.rowGroups.map((g, k) => [f, k, g.columns.reduce((a, c) => a + c.length, 0)]));
    if (!groups.length) return;
    const names = groups[0][0].schema.children.map(c => c.name), reading = [];
    let next = 0, ahead = 0;
    const more = () => {
      while (next < groups.length && reading.length < AHEAD && (!reading.length || ahead + groups[next][2] <= BUDGET)) {
        const [f, g, size] = groups[next++], p = readRows(f, g, names, { where: ['bbox', inBox] });
        p.catch(() => {});
        reading.push([p, size]);
        ahead += size;
      }
    };
    for (more(); reading.length; more()) {
      const [p, size] = reading.shift(), now = await p;
      ahead -= size;
      more();
      for (const row of now) {
        if (!row.geometry) continue;
        row.g = local(wkb(row.geometry), lat0, lon0);
        row.geometry = row.bbox = null;
        yield row;
      }
    }
  }

  // What covers the ground, a byte a cell, row 0 the north edge: the
  // themes in this order, each its biggest areas first, so that a wood
  // inside farmland stays a wood; first the sea where no land is, when the
  // map has the coast's land. Painted as the rows come: a cell takes an area
  // of a theme where it is no bigger than the one it has of that theme
  // (least), as painting them biggest first leaves it. The land's own come
  // after land_cover and land_use: held apart (mine, mineLeast) till then.
  const cls = new Uint8Array(W * H), scratch = new Uint8Array(W * H), least = new Float64Array(W * H);
  // An area's corners cut to whole cells: towards 0, as Pillow has it (geom.js's
  // fill); in a square of land down, so that a corner off its edge lies where
  // the square beside it has it.
  const whole = o.square ? Math.floor : Math.trunc;
  const cover = (g, fn) => {
    for (const rings of g.polys) {
      let a = Infinity, b = Infinity, cx = -Infinity, cy = -Infinity;
      const r = rings[0];
      for (let k = 0; k < r.length; k += 2) { a = Math.min(a, r[k]); b = Math.min(b, r[k + 1]); cx = Math.max(cx, r[k]); cy = Math.max(cy, r[k + 1]); }
      const i0 = Math.max(0, Math.trunc((a - x0) / CELL)), i1 = Math.min(W, Math.trunc((cx - x0) / CELL) + 1);
      const j0 = Math.max(0, Math.trunc((y1 - cy) / CELL)), j1 = Math.min(H, Math.trunc((y1 - b) / CELL) + 1);
      if (i1 <= i0 || j1 <= j0) continue;
      const sw = i1 - i0, sh = j1 - j0, mask = scratch.subarray(0, sw * sh).fill(0);
      const px = q => q.map((v, k) => whole(k % 2 ? (y1 - v) / CELL - j0 : (v - x0) / CELL - i0));
      rings.forEach((q, k) => fill(mask, sw, sh, px(q), k ? 0 : 1));
      for (let j = 0; j < sh; j++) for (let i = 0; i < sw; i++) if (mask[j * sw + i]) fn((j0 + j) * W + i0 + i);
    }
  };
  const layer = (into, at, c, g) => {
    const a = areaOf(g);
    cover(g, k => { if (a <= at[k]) { into[k] = c; at[k] = a; } });
  };
  const trees = [], streams = [];
  const mine = new Uint8Array(W * H).fill(255), mineLeast = new Float64Array(W * H).fill(Infinity);
  let coast = o.square ? new Uint8Array(W * H) : null; // a square without land is sea, as that of the one beside it
  for await (const row of rows('land')) {
    const g = row.g;
    if (row.subtype === 'land') {
      if (polygonal(g)) cover(g, k => { (coast ??= new Uint8Array(W * H))[k] = 1; });
      continue;
    }
    const c = landClass('land', row, g);
    if (c !== null) layer(mine, mineLeast, c, g);
    // Single trees, and rows of them a tree every 7 m.
    if (row.subtype === 'tree' && (g.type === 'Point' || g.type === 'LineString')) {
      if (g.type === 'Point') trees.push([r1(g.points[0]), r1(g.points[1])]);
      else for (let d = 0, L = length(g.lines[0]); d < L; d += 7) trees.push(along(g.lines[0], d).map(r1));
    }
  }
  if (coast) for (let k = 0; k < cls.length; k++) cls[k] = coast[k] ? GRASS : SEA;
  for (const key of ['land_cover', 'land_use']) {
    least.fill(Infinity);
    for await (const row of rows(key)) {
      const c = landClass(key, row, row.g);
      if (c !== null) layer(cls, least, c, row.g);
    }
  }
  for (let k = 0; k < cls.length; k++) if (mine[k] !== 255) cls[k] = mine[k];
  least.fill(Infinity);
  for await (const row of rows('water')) {
    const c = landClass('water', row, row.g);
    if (c !== null) layer(cls, least, c, row.g);
    // Ditches and streams.
    if (row.g.type === 'LineString') streams.push([row.class || row.subtype || '', pts(row.g.lines[0])]);
  }
  // The map has a bay of a lake as it has one of the sea: on land it is the lake's.
  for (let k = 0; k < cls.length; k++) if (cls[k] === SEA && coast?.[k] !== 0) cls[k] = WATER;
  coast = null;

  // Places: what a building is used as, or what stands on its own.
  let pois = [];
  for await (const row of rows('place')) {
    const k = poiKind(row.basic_category);
    if (!k || (row.confidence || 0) < 0.5 || row.g.type !== 'Point') continue;
    pois.push([r1(row.g.points[0]), r1(row.g.points[1]), k, cut(row.names?.primary || '', 40)]);
  }
  // Buildings, and their parts.
  let buildings = [], parts = [];
  for await (const row of rows('building')) if (polygonal(row.g)) buildings.push(row);
  for await (const row of rows('building_part')) if (polygonal(row.g)) parts.push(row);
  // The piers, towers and anchorages of a bridge are no house: the app draws the bridge.
  buildings = buildings.filter(b => !b.is_underground && b.class !== 'bridge_structure');
  [buildings, parts] = withParts(buildings, parts);
  const houses = [], shapes = [];
  for (const b of buildings) {
    const g = largest(b.g);
    if (area(g) < 12) continue;
    houses.push(house(b, g));
    shapes.push(g);
  }
  buildings = null;
  // Each place in (or by) its building: the building is a café, a shop...
  const byBox = new Boxes(shapes.map(g => boxOf(g[0])));
  pois = pois.filter(([x, y, k, name]) => {
    let best = -1, bd = Infinity;
    byBox.near(x, y, 6, i => {
      const d = polygonDist(shapes[i], x, y);
      if (d <= 6 && d < bd) { bd = d; best = i; }
    });
    if (best < 0) return true;
    const ex = houses[best][8];
    if (RANK[k] > (RANK[ex.use] ?? -1)) {
      ex.use = k;
      if (name && ['cafe', 'hotel', 'church', 'museum'].includes(k)) ex.n = name;
    }
    return false;
  });

  // Street furniture, towers and pylons; hedges, walls, fences, guard
  // rails, power lines and lifts.
  const points = [], lines = [];
  for await (const row of rows('infrastructure')) {
    const g = row.g;
    let k = row.class;
    if (row.subtype === 'tower' && !POINTS.has(k)) k = 'tower';
    const tags = Object.fromEntries(row.source_tags ?? []);
    let more = [];
    // A generator is a wind turbine (with its hub's height), or solar
    // panels on a roof: those are left out.
    if (k === 'generator') {
      if (tags['generator:source'] !== 'wind') continue;
      k = 'wind_turbine';
      const hub = num(tags['height:hub']);
      more = hub ? [r1(hub)] : [];
    }
    if (k === 'artwork' && ['statue', 'bust'].includes(tags.artwork_type)) k = 'statue';
    const tt = tags['tower:type'];
    if (k === 'tower' && ['bell_tower', 'communication', 'observation', 'cooling', 'lighting', 'defensive', 'watchtower'].includes(tt)) {
      k = { communication: 'communication_tower', watchtower: 'observation' }[tt] ?? tt;
    }
    if (g.type === 'Point' && (POINTS.has(k) || ['tower', 'wind_turbine', 'statue'].includes(k))) {
      const h = row.height || num(tags.height);
      points.push([k, r1(g.points[0]), r1(g.points[1]), ...(h ? [r1(h)] : more.length ? [0] : []), ...more]);
    } else if (g.type === 'LineString' && LINES.has(k)) lines.push([k, pts(g.lines[0])]);
    else if (polygonal(g) && (POINTS.has(k) || k === 'tower')) {
      const [cx, cy] = centroid(g.polys);
      points.push([k, r1(cx), r1(cy), ...(row.height ? [r1(row.height)] : [])]);
    }
  }

  const { roads, rails, own } = await ways(rows, line, xs, ys);

  // Towns and villages in the box, for the sign where the road comes in;
  // and the country, where the most of the route's points have their
  // nearest place within LANDS m (a stretch over a mountain has none).
  const towns = [], lands = [], dy = LANDS / M, dx = LANDS / kx;
  for await (const row of rows('division', [w - dx, s - dy, e + dx, n + dy])) {
    const g = row.g;
    if (g.type !== 'Point') continue;
    if (row.country) lands.push([g.points[0], g.points[1], row.country]);
    const name = row.names?.primary;
    if (name && ['locality', 'neighborhood', 'macrohood'].includes(row.subtype) && g.points[0] >= x0 && g.points[0] <= x1
      && g.points[1] >= y0 && g.points[1] <= y1) {
      towns.push([r1(g.points[0]), r1(g.points[1]), cut(readable(name, row.names.common), 40), row.subtype, row.class || '']);
    }
  }
  const land = o.land ?? countryOf(lands, xs, ys);

  // The heights, then the world packed.
  tell('heights');
  const lons = Float64Array.from({ length: W }, (_, i) => lon0 + (x0 + (i + 0.5) * CELL) / kx);
  const lats = Float64Array.from({ length: H }, (_, j) => lat0 + (y1 - (j + 0.5) * CELL) / M);
  const close = new Set();
  const grid = await heights(lats, lons, DETAIL, async (z, x, y) => { const tile = await dem(z, x, y); if (tile && z === DETAIL) close.add(`${x}/${y}`); return tile; }, queue);
  // Whether they are closely measured all along the road: the open sea beside it never is.
  const measured = xs.every((x, i) => close.has(tileOf(lat0 + ys[i] / M, lon0 + x / kx, DETAIL)));
  o.far ??= hi(grid) - lo(grid) >= HILLY;
  const round = {};
  if (o.far) {
    tell('far');
    // Round the middle of the route (of a piece, of its stretch), on the frame's lattice of its cell:
    // so where those of two pieces overlap, their samples and heights are the same. To the metre:
    // finer is not seen from kilometres off, and packs worse.
    for (const [name, { n: F, cell: c, zoom }] of Object.entries(ROUND)) {
      const i0 = Math.round((lo(xs) + hi(xs)) / 2 / c) - F / 2, j0 = Math.round((lo(ys) + hi(ys)) / 2 / c) + F / 2;
      const fx = Float64Array.from({ length: F }, (_, i) => (i0 + i) * c), fy = Float64Array.from({ length: F }, (_, j) => (j0 - j) * c);
      round[name] = { x0: fx[0], y1: fy[0], cell: c, w: F, h: F,
        data: (await heights(Float64Array.from(fy, y => lat0 + y / M), Float64Array.from(fx, x => lon0 + x / kx), zoom, dem, queue)).map(Math.round) };
      const side = F * c / COVERED, left = fx[0] - c / 2, top = fy[0] + c / 2;
      round[name].cls = covering(await coverOf(Float64Array.from({ length: COVERED }, (_, j) => lat0 + (top - (j + 0.5) * side) / M),
        Float64Array.from({ length: COVERED }, (_, i) => lon0 + (left + (i + 0.5) * side) / kx),
        (file, at, len) => queue(() => counted(sources.cover(file, at, len)))), round[name]);
    }
  }
  tell('pack');
  let top = -Infinity;
  for (let i = 0; i < N; i++) {
    const c = Math.min(W - 1, Math.max(0, Math.floor((xs[i] - x0) / CELL))), r = Math.min(H - 1, Math.max(0, Math.floor((y1 - ys[i]) / CELL)));
    top = Math.max(top, grid[r * W + c]);
  }
  const grows = biomeAt(lat0 + (y0 + y1) / 2 / M, lon0 + (x0 + x1) / 2 / kx);
  const world = { id: o.id ?? '', lat0, lon0, land, style: o.style ?? styleOf(land, top, grows), fog: o.fog ?? (o.far ? 9000 : 3500), signs: o.signs ?? (o.far ? 'km' : ''),
    measured, x0, y1, W, H, dem: grid, cls, far: round.far ?? null, view: round.view ?? null, coarse: o.coarse, line, piece: o.piece ? { ...o.piece, margin: o.margin } : null,
    houses, trees, roads, own: o.square ? [] : own, parts, pois, points, lines, streams, rails, towns };
  return gzip(pack(world));
}

// WorldCover's classes of the far ground or the far view g as ours. A river is narrower than a cell, and would lie in it as pools: of
// water is only what has it on most sides, the rest is of what lies beside it; and at the height of the sea it is sea.
function covering(raw, g) {
  const n = COVERED, wet = k => k === 80 || k === 0, by = g.w / n;
  return Uint8Array.from(raw, (k, at) => {
    const i = at % n, j = (at - i) / n;
    let few = 0, land = 30;
    if (wet(k)) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const q = raw[Math.min(n - 1, Math.max(0, j + b)) * n + Math.min(n - 1, Math.max(0, i + a))];
      if (!wet(q)) { few++; land = q; }
    }
    if (few > 4) k = land;
    if (!wet(k)) return OURS[k] ?? MEADOW;
    return g.data[Math.floor(j * by) * g.w + Math.floor(i * by)] < 2 ? SEA : k ? WATER : MEADOW;
  });
}

// ---------- the map's rules ----------

function landClass(theme, row, g) {
  const sub = row.subtype, c = row.class;
  if (theme === 'land_cover') {
    // Shrubs seen from space are hedges, scrub and young wood: heather is
    // only where the map says heath.
    return { forest: FOREST, grass: MEADOW, crop: FARM, shrub: SCRUB, urban: TOWN, barren: ROCK, snow: SNOW, wetland: WET, moss: MEADOW,
      mangrove: WET }[sub] ?? null;
  }
  if (theme === 'land_use') {
    if (sub === 'agriculture') return { farmland: FARM, meadow: MEADOW, orchard: ORCHARD, vineyard: VINEYARD, farmyard: TOWN }[c] ?? FARM;
    if (sub === 'residential') return TOWN;
    if (['developed', 'transportation', 'military', 'construction', 'education', 'medical', 'religious'].includes(sub)) {
      return ['industrial', 'retail', 'commercial', 'parking', 'railway'].includes(c) ? PAVED : TOWN;
    }
    if (sub === 'cemetery') return CEMETERY;
    if (sub === 'recreation' && c === 'pitch') return PITCH;
    if (['managed', 'recreation', 'park', 'golf', 'campground', 'entertainment'].includes(sub)) return PARK;
    if (sub === 'horticulture') return c === 'vineyard' ? VINEYARD : ORCHARD;
    return null;
  }
  if (theme === 'land') {
    if ((sub === 'forest' || sub === 'tree') && polygonal(g)) return FOREST;
    if (sub === 'shrub') return c === 'heath' || c === 'heathland' ? HEATH : SCRUB;
    if (sub === 'sand' || ['beach', 'dune', 'sand'].includes(c)) return SAND;
    if (['bare_rock', 'scree', 'stone', 'cliff', 'shingle', 'rock', 'rocks'].includes(c)) return ROCK;
    if (sub === 'glacier' || c === 'glacier') return SNOW;
    if (sub === 'wetland') return WET;
    if (sub === 'grass') return MEADOW;
    return null;
  }
  if (!polygonal(g)) return null;
  return row.is_salt || sub === 'ocean' || sub === 'physical' || ['sea', 'ocean', 'bay', 'strait'].includes(c) ? SEA : WATER;
}

// Places (Overture's basic_category) → what a building is used as, or what
// stands there.
function poiKind(cat) {
  if (!cat) return null;
  if (words('cafe coffee_shop bar pub casual_eatery restaurant fast_food_restaurant ice_cream_shop brewery beer_garden wine_bar bakery tea_room '
    + 'food_truck_stand').has(cat)) return 'cafe';
  if (words('hotel lodging bed_and_breakfast resort motel hostel inn private_lodging').has(cat)) return 'hotel';
  if (words('christian_place_of_worship religious_organization place_of_worship church_cathedral').has(cat)) return 'church';
  if (words('monument memorial_site historic_site landmark_and_historical_building castle').has(cat)) return 'monument';
  if (cat === 'museum' || cat === 'art_gallery') return 'museum';
  if (cat.endsWith('_store') || words('shopping supermarket convenience_store pharmacy_and_drug_store bicycle_shop').has(cat)) return 'shop';
  return null;
}

// A number at the start of a tag ('12 m', '3,5').
function num(v) {
  const t = String(v ?? '').trim().split(/\s+/)[0].replaceAll(',', '.');
  const x = t ? Number(t) : NaN;
  return Number.isNaN(x) ? null : x;
}

// The height the map gives a building or a part: measured, else from its
// floors (3 m each, and the roof); else none.
const mappedHeight = b => b.height || (b.num_floors ? b.num_floors * 3 + 1.5 : null);

// The walls of a building the map gives no height: two floors, a shed one, a church or flats more.
const guessedHeight = (kind, a) => ({ garage: 2.6, garages: 2.6, shed: 2.6, hut: 3, roof: 3, church: 14, apartments: 12 })[kind] ?? (a < 400 ? 6.5 : 8);

// A polygon's outline in at most `most` points, as little simplified as that takes; null if it will not go.
function outline(g, most = 24) {
  for (const tol of [0.3, 0.6, 1.2, 2.4]) {
    const ring = simplify(g[0], tol), k = ring.length / 2 - 1;
    if (k >= 3 && k <= most) return pts(ring.subarray(0, 2 * k));
  }
  return null;
}

// Overture's building parts (OSM's Simple 3D Buildings): a building's parts
// are kept when one of them has a height or floors; a building is left out
// where kept parts cover more than half of it (measured on a grid of points
// over it).
export function withParts(buildings, parts) {
  const byId = new Map(buildings.map(b => [b.id, b])), groups = new Map();
  for (const p of parts) {
    const k = p.building_id ?? null;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(p);
  }
  const kept = [], out = [];
  for (const [id, ps] of groups) {
    if (!ps.some(mappedHeight)) continue;
    const b = byId.get(id);
    for (const p of ps) {
      const g = largest(p.g), ring = outline(g);
      const ht = mappedHeight(p) || (b && mappedHeight(b)) || guessedHeight(b ? b.class : null, area(g)), low = p.min_height || 0;
      if (!ring || ht <= low) continue;
      kept.push([g, boxOf(g[0])]);
      out.push([ring, r1(ht), r1(low), p.roof_shape || '', r1(p.roof_height || 0), p.facade_color || '', p.roof_color || '']);
    }
  }
  const left = buildings.filter(b => {
    const g = largest(b.g), box = boxOf(g[0]), hit = kept.filter(([, k]) => k[0] <= box[2] && k[2] >= box[0] && k[1] <= box[3] && k[3] >= box[1]);
    if (!hit.length) return true;
    const step = Math.max(0.25, (box[2] - box[0]) / 64, (box[3] - box[1]) / 64);
    let inside = 0, covered = 0;
    for (let x = box[0] + step / 2; x < box[2]; x += step) {
      for (let y = box[1] + step / 2; y < box[3]; y += step) {
        if (!inPolygon(g, x, y)) continue;
        inside++;
        if (hit.some(([h]) => inPolygon(h, x, y))) covered++;
      }
    }
    return !(covered > inside / 2);
  });
  return [left, out];
}

// A building as a house: [x, y, length, width, angle, height, roof, kind,
// more]. Its roof as the map has it, or '' for the app to choose. h in
// more: the height is measured.
export function house(b, g) {
  const rect = rectangle(g[0]), kind = b.class || '', more = {};
  const ht = mappedHeight(b) || guessedHeight(kind, area(g));
  for (const [k, v] of [['s', b.subtype], ['f', b.num_floors], ['min', b.min_height], ['fc', b.facade_color], ['rc', b.roof_color],
    ['fm', b.facade_material], ['rm', b.roof_material], ['rh', b.roof_height]]) if (v) more[k] = v;
  if (b.height) more.h = 1;
  const name = b.names?.primary;
  if (name && NAMED.has(kind)) more.n = cut(name, 40);
  if (area(g) / Math.max(rect.area, 1e-6) < 0.85) {
    const q = simplify(g[0], 0.4), k = q.length / 2 - 1;
    if (k >= 4 && k <= 24) more.poly = pts(q.subarray(0, 2 * k));
  }
  return [r1(rect.x), r1(rect.y), r1(rect.long), r1(rect.short), Math.round(rect.angle * 1000) / 1000, r1(ht), b.roof_shape || '', kind, more];
}

// The surface at f (0 to 1) along a segment: Overture's road_surface, each over its stretch (between) or all of it.
function surfaceAt(rules, f) {
  for (const r of rules ?? []) {
    const [a, b] = r.between?.length ? r.between : [0, 1];
    if (a - 1e-6 <= f && f <= b + 1e-6) return r.value;
  }
  return null;
}
// And its stretches from a to b by that: [from, to, surface], cut where it changes; one shorter than `least` goes with the one before it.
export function surfacesOf(rules, a, b, least = 0) {
  const cuts = (rules ?? []).flatMap(r => (r.between?.length ? r.between : [])).filter(t => t > a + least && t < b - least).sort((s, t) => s - t), at = [a, ...cuts, b], out = [];
  for (let i = 0; i + 1 < at.length; i++) {
    if (at[i + 1] - at[i] < 1e-6) continue;
    const surface = surfaceAt(rules, (at[i] + at[i + 1]) / 2), last = out.at(-1);
    if (last && (last[2] === surface || at[i + 1] - at[i] < least)) last[1] = at[i + 1];
    else out.push([at[i], at[i + 1], surface]);
  }
  return out;
}

// Of a road or railway with Overture's flags: its stretches, [a, b, bridge]
// from 0 to 1 along it, cut where a bridge begins or ends; a bridge's marked
// (it is not on the ground under it), one all in a tunnel left out.
export function stretches(flags) {
  const of = v => (flags || []).filter(f => (f.values ?? []).includes(v)).map(f => (f.between?.length ? f.between : [0, 1]));
  const bridges = of('is_bridge'), tunnels = of('is_tunnel'), within = (spans, a, b) => spans.some(([s, e]) => s <= a + 1e-6 && e >= b - 1e-6);
  const at = [...new Set([0, 1, ...bridges.flat()])].filter(t => t >= 0 && t <= 1).sort((a, b) => a - b), out = [];
  for (let i = 0; i + 1 < at.length; i++) {
    const a = at[i], b = at[i + 1], bridge = within(bridges, a, b), last = out.at(-1);
    if (b - a < 1e-6 || within(tunnels, a, b)) continue;
    if (last && last[1] === a && last[2] === bridge) last[1] = b;
    else out.push([a, b, bridge]);
  }
  return out;
}

// The roads and railways in the box, and the route's own road at each of
// its points (follow.js): [class, surface]. The roads the route rides
// are among the roads too: the app builds each junction from all that meet
// there (scenery.js).
async function ways(rows, line, xs, ys) {
  const roads = [], rails = [], near = [];
  for await (const s of rows('segment')) {
    if ((s.subtype !== 'road' && s.subtype !== 'rail') || s.g.type !== 'LineString') continue;
    const g = s.g.lines[0], L = length(g);
    // Its stretches as lines, those of a metre or more.
    const parts = cuts => cuts.map(([a, b, ...of]) => [a * L === b * L ? [] : substring(g, a * L, b * L), ...of]).filter(([p]) => p.length >= 4 && length(p) >= 1);
    if (s.subtype === 'rail') {
      if (s.class === 'subway') continue;
      for (const [part, bridge] of parts(stretches(s.rail_flags?.length ? s.rail_flags : s.road_flags))) rails.push([s.class || '', pts(part), ...(bridge ? [1] : [])]);
      continue;
    }
    if (line.within(s.g, NEAR)) near.push({ line: g, foot: /footway|steps|pedestrian/.test(s.class), k: s.class, rules: s.road_surface, L });
    const walk = s.subclass === 'sidewalk';
    // Of one surface each: one of a few metres is not worth a road of its own.
    const of = stretches(s.road_flags).flatMap(([a, b, bridge]) => surfacesOf(s.road_surface, a, b, 5 / L).map(([c, d, surf]) => [c, d, bridge, surf]));
    for (const [part, bridge, surf] of parts(of)) roads.push([s.class, surf, pts(part), ...(bridge ? [1] : walk ? [0] : []), ...(walk ? ['sidewalk'] : [])]);
  }
  const own = follow(near, xs, ys).map(p => (p ? [near[p[0]].k, surfaceAt(near[p[0]].rules, p[1] / near[p[0]].L)] : [null, null]));
  return { roads, rails, own };
}

// The country most of the route's points (every tenth) lie nearest to a
// place of: Overture's divisions as points, each with its country.
function countryOf(places, xs, ys) {
  if (!places.length) return '';
  const votes = new Map();
  for (let i = 0; i < xs.length; i += 10) {
    let best = null, bd = Infinity;
    for (const [x, y, c] of places) {
      const d = (x - xs[i]) ** 2 + (y - ys[i]) ** 2;
      if (d < bd) { bd = d; best = c; }
    }
    votes.set(best, (votes.get(best) ?? 0) + 1);
  }
  return [...votes].sort((a, b) => b[1] - a[1])[0][0];
}

// ---------- packing ----------

// From how far off the route the heights are kept every 20, 40 and 80 m
// (2, 4 and 8 samples), and the classes in squares of 40 and 80 m.
const FAR = [[450, 2], [950, 4], [2050, 8]];
const SQUARES = [[1350, 8], [2050, 16]];
const roundEven = x => {
  const r = Math.round(x);
  return Math.abs(x % 1) === 0.5 && r % 2 ? r - 1 : r;
};

// Heights as decimetres above base, each the step from the one to its left
// (the first of a row: from the first of the row above), as u16 that wraps.
function steps(h, w, rows, base) {
  const out = new Uint16Array(w * rows);
  let prev = 0, first = 0;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < w; i++) {
      const q = Math.min(Math.max(roundEven((h[j * w + i] - base) * 10), 0), 65535);
      out[j * w + i] = (((i ? q - prev : j ? q - first : q) % 65536) + 65536) % 65536;
      if (!i) first = q;
      prev = q;
    }
  }
  return out;
}

const floorMin = a => Math.floor(a.reduce((m, v) => Math.min(m, v), Infinity)) - 1;

// Every k-th height (and the last), to a multiple of k² dm, and straight between them
// (counted from 0 m, so that every piece of a route keeps the same).
function coarse(a, w, h, k) {
  const axis = n => {
    const keep = [];
    for (let i = 0; i < n; i += k) keep.push(i);
    if (keep.at(-1) !== n - 1) keep.push(n - 1);
    const i0 = new Int32Array(n), f = new Float64Array(n);
    for (let i = 0, p = 1; i < n; i++) {
      while (p < keep.length - 1 && keep[p] <= i) p++;
      i0[i] = p - 1;
      f[i] = (i - keep[p - 1]) / (keep[p] - keep[p - 1]);
    }
    return [keep, i0, f];
  };
  const [jk, j0, fy] = axis(h), [ik, i0, fx] = axis(w), q = (k * k) / 10, sw = ik.length;
  const small = new Float64Array(jk.length * sw);
  for (let j = 0; j < jk.length; j++) for (let i = 0; i < sw; i++) small[j * sw + i] = roundEven(a[jk[j] * w + ik[i]] / q) * q;
  const out = new Float64Array(w * h);
  for (let j = 0; j < h; j++) {
    const v = fy[j], b = j0[j] * sw;
    for (let i = 0; i < w; i++) {
      const u = fx[i], c = b + i0[i];
      out[j * w + i] = small[c] * (1 - u) * (1 - v) + small[c + 1] * u * (1 - v) + small[c + sw] * (1 - u) * v + small[c + sw + 1] * u * v;
    }
  }
  return out;
}

// Which band of distance from the route each sample (i, j) of a grid lies
// in (0: nearer than the first of limits, ...), its point where Pillow has
// a pixel: (x0 + i·cell, y1 − j·cell). On a lattice of 80 m first: a
// sample whose band its lattice point decides (the distance changes by no
// more than the way to it) is not measured.
function bands(line, x0, y1, cell, w, h, limits) {
  const L = 80, lw = Math.ceil((w * cell) / L) + 1, lh = Math.ceil((h * cell) / L) + 1, lattice = new Float64Array(lw * lh);
  for (let j = 0; j < lh; j++) for (let i = 0; i < lw; i++) lattice[j * lw + i] = line.dist(x0 + i * L, y1 - j * L);
  const band = d => {
    const k = limits.findIndex(m => d <= m);
    return k < 0 ? limits.length : k;
  };
  const out = new Uint8Array(w * h);
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const x = i * cell, y = j * cell, li = Math.round(x / L), lj = Math.round(y / L), d = lattice[lj * lw + li], slack = Math.hypot(x - li * L, y - lj * L);
      const a = band(d - slack), b = band(d + slack);
      out[j * w + i] = a === b ? a : band(line.dist(x0 + x, y1 - y));
    }
  }
  return out;
}

// The countries with land below the sea behind their dikes; Belgium for De Moeren.
export const BELOW = new Set(['NL', 'BE']);
// The heights of the tiles, in place, as they can be. The sea lies at 0 m: they have its floor, and hills of up to 100 m in a lagoon or a
// bay, where what measured the floor and what measured the land do not meet. Nor does land lie lower, but behind the dikes: an error.
export function level(heights, sea, below) {
  for (let k = 0; k < heights.length; k++) if (sea(k) || (!below && heights[k] < 0)) heights[k] = 0;
}

// The needles of the tiles, of a sample or two, and their pits: one that stands more than `cell` m over all but two of the eight round it,
// cell m off, or as deep under them, is made as high as the third of those, in place, till there is none. No mountain of our routes is so
// steep, its ridge has neighbours; at Netcha one of 1300 m stood on the horizon as a spire.
export function blunt(heights, w, cell) {
  for (let more = 4; more--;) {
    let none = true;
    for (let k = w + 1; k < heights.length - w - 1; k++) if (k % w && k % w < w - 1) {
      const round = [-w - 1, -w, -w + 1, -1, 1, w - 1, w, w + 1].map(q => heights[k + q]).sort((a, b) => a - b), z = heights[k];
      if (z > round[5] + cell) heights[k] = round[5]; else if (z < round[2] - cell) heights[k] = round[2];
      none &&= heights[k] === z;
    }
    if (none) return;
  }
}

// The tiles have the canals of a town as high as its streets, where they were measured from above. Each water of which a third of the
// shore or more is of a town, and that does not lie LOW m under it already, is lowered, in place, till most of that shore is a quay's
// height over it (quays.js); a harbour no lower than the sea it opens to, and nothing lower than `floor`. Not one from which the land
// falls away: that lies on a slope, or by one (LEVEL). near: the heights, w by h; kind: the kind of land of each.
const LOW = 0.9, QUAY = 1.4, LEVEL = -1, SHORE = 40; // SHORE: cells of it at least
export function dig(near, w, h, floor, kind) {
  const wet = k => kind[k] === WATER || kind[k] === SEA, seen = new Uint8Array(near.length);
  for (let first = 0; first < near.length; first++) if (kind[first] === WATER && !seen[first]) {
    const its = [first], under = [];
    let shore = 0, sea = false;
    seen[first] = 1;
    for (const k of its) {
      sea ||= kind[k] === SEA;
      for (const [q, ok] of [[-1, k % w > 1], [1, k % w < w - 2], [-w, k >= 2 * w], [w, k < near.length - 2 * w]]) if (ok) {
        const p = k + q;
        if (wet(p)) { if (!seen[p]) { seen[p] = 1; its.push(p); } } else if (kind[k] === WATER) {
          shore++;
          if (kind[p] === TOWN || kind[p] === PAVED) under.push(near[p + q] - near[k]);
        }
      }
    }
    under.sort((a, b) => a - b);
    const quarter = under[under.length >> 2], least = sea ? 0 : floor;
    if (under.length < Math.max(SHORE, shore / 3) || quarter < LEVEL || under[under.length >> 1] >= LOW) continue;
    for (const k of its) if (kind[k] === WATER) near[k] = Math.min(near[k], Math.max(least, near[k] - QUAY + quarter));
  }
}
function pack(o) {
  const { W, H, cls, x0, y1 } = o;
  const dem = o.dem;
  level(dem, k => cls[k] === SEA, BELOW.has(o.land));
  // 5 m → 10 m: the mean of each 2 × 2, then once more a 3 × 3 mean.
  const w2 = W >> 1, h2 = H >> 1, mean = new Float64Array(w2 * h2), near = new Float64Array(w2 * h2);
  for (let j = 0; j < h2; j++) {
    for (let i = 0; i < w2; i++) {
      const k = 2 * j * W + 2 * i;
      mean[j * w2 + i] = (dem[k] + dem[k + 1] + dem[k + W] + dem[k + W + 1]) / 4;
    }
  }
  o.dem = null;
  for (let j = 0; j < h2; j++) {
    for (let i = 0; i < w2; i++) {
      let sum = 0;
      for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) sum += mean[Math.min(h2 - 1, Math.max(0, j + a)) * w2 + Math.min(w2 - 1, Math.max(0, i + b))];
      near[j * w2 + i] = sum / 9;
    }
  }
  dig(near, w2, h2, BELOW.has(o.land) ? -Infinity : 0, Uint8Array.from(near, (_, k) => cls[(2 * Math.floor(k / w2) + 1) * W + 2 * (k % w2) + 1]));
  let grid = cls;
  if (o.coarse) {
    // Away from the route only the heights the app draws there, and the classes by squares.
    const line = o.line;
    const nb = bands(line, x0, y1, 2 * CELL, w2, h2, FAR.map(([f]) => (Math.trunc((2 * f) / (2 * CELL)) / 2) * 2 * CELL));
    const out = Float64Array.from(near);
    for (const [b, [, k]] of FAR.entries()) {
      const c = coarse(near, w2, h2, k);
      for (let i = 0; i < out.length; i++) if (nb[i] > b) out[i] = c[i];
    }
    near.set(out);
    const cb = bands(line, x0, y1, CELL, W, H, SQUARES.map(([f]) => (Math.trunc((2 * f) / CELL) / 2) * CELL));
    grid = Uint8Array.from(cls);
    for (const [b, [, k]] of SQUARES.entries()) {
      // The class at the middle of each square of k, the last ones held at the edge.
      const at = (v, size) => (k >> 1) + Math.min(Math.floor(v / k), Math.ceil((size - (k >> 1)) / k) - 1) * k;
      for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) if (cb[j * W + i] > b) grid[j * W + i] = cls[at(j, H) * W + at(i, W)];
    }
  }
  const base = floorMin(near);
  const grids = [['near', new Uint8Array(steps(near, w2, h2, base).buffer)], ['cls', grid]];
  const head = {
    v: 1, id: o.id, lat0: o.lat0, lon0: o.lon0, land: o.land || '', style: o.style, fog: o.fog, signs: o.signs,
    by: '© OpenStreetMap, Overture Maps, ESA WorldCover, Mapterhorn',
    near: { x0, y1, cell: 2 * CELL, w: w2, h: h2, base },
    cls: { x0, y1, cell: CELL, w: W, h: H },
    far: null,
    view: null,
    houses: o.houses.map(x => [...x.slice(0, 8), ...(Object.keys(x[8]).length ? [x[8]] : [])]), trees: o.trees, roads: o.roads, own: o.own,
    parts: o.parts, pois: o.pois, points: o.points, lines: o.lines, streams: o.streams, rails: o.rails, towns: o.towns,
  };
  if (o.measured) head.measured = true;
  if (o.piece) head.piece = o.piece;
  for (const name of Object.keys(ROUND)) {
    const f = o[name];
    if (!f) continue;
    const fh = f.data;
    level(fh, k => {
      const i = Math.floor((f.x0 + (k % f.w) * f.cell - x0) / CELL), j = Math.floor((y1 - f.y1 + Math.floor(k / f.w) * f.cell) / CELL);
      return i >= 0 && j >= 0 && i < W && j < H && cls[j * W + i] === SEA;
    }, BELOW.has(o.land));
    blunt(fh, f.w, f.cell);
    const fbase = floorMin(fh);
    // The samples are centres: the grid's edge lies half a cell out.
    head[name] = { x0: f.x0 - f.cell / 2, y1: f.y1 + f.cell / 2, cell: f.cell, w: f.w, h: f.h, base: fbase };
    grids.push([name, new Uint8Array(steps(fh, f.w, f.h, fbase).buffer)]);
    head[name + 'Cls'] = { ...head[name], cell: (f.w * f.cell) / COVERED, w: COVERED, h: COVERED };
    grids.push([name + 'Cls', f.cls]);
  }
  // The offsets go into the header, whose length moves them: until they stay.
  let text;
  for (;;) {
    text = new TextEncoder().encode(JSON.stringify(head));
    let at = Math.ceil((4 + text.length) / 4) * 4, moved = false;
    for (const [name, b] of grids) {
      moved ||= head[name].at !== at;
      head[name].at = at;
      at = Math.ceil((at + b.length) / 4) * 4;
    }
    if (!moved) break;
  }
  const [lastName, last] = grids.at(-1), body = new Uint8Array(head[lastName].at + last.length);
  new DataView(body.buffer).setUint32(0, text.length, true);
  body.set(text, 4);
  for (const [name, b] of grids) body.set(b, head[name].at);
  return body;
}

function gzip(bytes) {
  return new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
}

// ---------- small things ----------

// At most n of fn at once: queue(fn) → a Promise of fn's.
function limiter(n) {
  let busy = 0;
  const waiting = [];
  const next = () => {
    if (busy >= n || !waiting.length) return;
    busy++;
    const [fn, ok, no] = waiting.shift();
    fn().then(ok, no).finally(() => { busy--; next(); });
  };
  return fn => new Promise((ok, no) => { waiting.push([fn, ok, no]); next(); });
}

const boxOf = r => {
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  for (let k = 0; k < r.length; k += 2) { b[0] = Math.min(b[0], r[k]); b[1] = Math.min(b[1], r[k + 1]); b[2] = Math.max(b[2], r[k]); b[3] = Math.max(b[3], r[k + 1]); }
  return b;
};

// Boxes in squares of 32 m: near(x, y, r, fn) calls fn(i) for each box
// within r of (x, y), in order.
class Boxes {
  constructor(boxes) {
    this.boxes = boxes;
    this.squares = new Map();
    boxes.forEach((b, k) => {
      for (let i = Math.floor(b[0] / 32); i <= Math.floor(b[2] / 32); i++) {
        for (let j = Math.floor(b[1] / 32); j <= Math.floor(b[3] / 32); j++) {
          const key = i * 1e6 + j;
          if (!this.squares.has(key)) this.squares.set(key, []);
          this.squares.get(key).push(k);
        }
      }
    });
  }

  near(x, y, r, fn) {
    const found = new Set();
    for (let i = Math.floor((x - r) / 32); i <= Math.floor((x + r) / 32); i++) {
      for (let j = Math.floor((y - r) / 32); j <= Math.floor((y + r) / 32); j++) {
        for (const k of this.squares.get(i * 1e6 + j) ?? []) {
          const b = this.boxes[k];
          if (b[0] - r <= x && x <= b[2] + r && b[1] - r <= y && y <= b[3] + r) found.add(k);
        }
      }
    }
    for (const k of [...found].sort((a, b) => a - b)) fn(k);
  }
}
