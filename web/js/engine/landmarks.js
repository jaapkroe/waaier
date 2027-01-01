// The buildings one knows a road by: those of which the map has a bare
// outline, or nothing. Each has its place on the earth (LANDMARKS), so it
// stands beside any road that comes by, ours or a rider's own; the map's
// buildings make room for it (clear) or are dressed as they are (dress).
// The piers of the Oosterschelde's barrier are found by how they stand
// (piersOf). Drawn as house.js draws. No DOM. docs/world3d.md, "Landmarks".
import { hash, hex, made } from './things.js';
import { CONCRETE_MAT, MAT, STEEL_MAT } from './world/land.js';

const WHITE = hex('#e6e4dc'), RUBBLE = hex('#a89d8a'), OCHRE = hex('#b08f62'), CONCRETE = hex('#a29a8a'), PALE = hex('#ccd3d7'), TUBE = hex('#eceeee'), DARK = hex('#3b3f44');
const RED = hex('#b23a30'), IRON = hex('#4d4a46'), TILES = hex('#8f4a38'), GREEN = hex('#2f5a3e'), CREAM = hex('#e9e2cf'), FIRS = ['#33482a', '#3d5430', '#2c4027'].map(hex);
const PUDDLED = hex('#7d6a52'), GRANITE = hex('#b08a74'), GOLD = hex('#d9b13c'), BENCH = hex('#8c6f52');

// Siena's houses: brick, bare or under ochre render, high and close together.
const SIENA = { walls: ['#bd8a66', '#c6966f', '#b07e5c', '#d3b180', '#b98662', '#9f8d76'], front: ['brick', 'brick', 'brick', 'plaster', 'brick', 'stone'], wall: '#b98662',
  old: 45, floors: [4, 5, 4], garden: [null, null], shops: 0.35, shuts: 0.35, shutters: ['#6b5a45', '#5f6b55'], balconies: 0, band: 0.12, round: ['sandstone', 'plain'] };

// at: [latitude, longitude] of its middle; ang: how far its length is turned, degrees anticlockwise from east;
// clear: what the map itself has within so many m of it is left out; bare: no tree stands within so many m; draw: one of DRAW, below, in their place;
// dress: how those within r m look, over what the map and their region say (look: of looks.js's REGIONS; solid: a monument, without windows;
// the rest of house.js's h; crown: of a building in parts, what those from so high up have; through: [half its width, its height] in m of a
// passage that the road goes through it by).
export const LANDMARKS = [
  // The tower on the Ventoux, and the weather station at its foot.
  { at: [44.173763, 5.277765], ang: 17, clear: 14, draw: 'mast',
    dress: { r: 80, look: { front: 'plaster', walls: ['#dedbd1'], shuts: 0, balconies: 0, porch: 0, window: [0.9, 1.1] },
    roof: 'flat' } },
  // The Belvédère in the hairpin over the Rhone glacier: rubble, green shutters, a roof of zinc, and a round room in red boards.
  { at: [46.57668, 8.388365], dress: { r: 12, ht: 9.6, roof: 'mansard', more: { fm: 'stone', fc: '#a79f8e', rc: '#858c90', rm: 'metal' },
    look: { shutters: ['#4a6b4c'], shuts: 1, frame: '#8e4038', panes: ['cross'], uppers: 0, balconies: 0, porch: 0, wide: 2.1, round: ['granite'], band: 0.16, chimneys: 1 } } },
  { at: [46.576819, 8.388213], clear: 5, draw: 'bay' },
  // The memorial on the Fuscher Törl.
  { at: [47.118455, 12.82893], ang: 30, clear: 6, draw: 'cairn' },
  // The church on the island of Bled, and the castle on its cliff.
  { at: [46.36240, 14.09012], ang: 13, clear: 95, draw: 'isle' },
  { at: [46.36985, 14.10060], ang: -36, bare: 74, draw: 'keep', dress: { r: 75, roof: 'hipped', more: { fc: '#ddd2bd', rc: '#8a4a3a', rm: 'roof_tiles' },
    look: { uppers: 0, balconies: 0, porch: 0, shuts: 0, flowers: 0, pitch: 44, window: [0.8, 1.2], eaves: 0.4 } } },
  // The chapel on top of the Muur of Geraardsbergen.
  { at: [50.772386, 3.890254], ang: 54, clear: 8, bare: 14, draw: 'chapel' },
  // The cyclists' chapel on top of the Madonna del Ghisallo, and the monument to them on the terrace beside it.
  { at: [45.924253, 9.267777], ang: 73, clear: 6, bare: 12, draw: 'ghisallo' },
  { at: [45.924273, 9.268010], ang: 73, bare: 8, draw: 'cyclist' },
  // The winding towers of the mine of Arenberg.
  { at: [50.38511, 3.42670], ang: 33, clear: 9, draw: 'winding' },
  { at: [50.38462, 3.42606], ang: 33, clear: 9, draw: 'winding' },
  // The covered stand of concrete by the finish on the track of Roubaix.
  { at: [50.677648, 3.205926], ang: 45, clear: 8, draw: 'stand' },
  // The inn below the Ballon d'Alsace: long, cream under dark slate.
  { at: [47.832772, 6.840592], dress: { r: 12, wid: 15, ht: 9.4, roof: 'hipped', more: { fc: '#e9e0cc', rc: '#5f5750' },
    look: { uppers: 1, upper: ['#565a5e'], balconies: 0, shuts: 0.3, row: null } } },
  // Saint-Ferréol at Huez: a square tower of stone under a pyramid of it.
  { at: [45.077423, 6.053269], dress: { r: 6, len: 21, wid: 9, kind: 'church',
    look: { church: { wall: '#b1a793', of: 'stone', roof: '#5b5a57', roofOf: 'slate', spire: 1, copper: 0 } } } },
  // Monte Sante Marie, all of brick.
  { at: [43.28150, 11.54834], dress: { r: 260, look: { walls: ['#a5694c', '#9a6048', '#ad7354'], front: 'brick', wall: '#a5694c' } } },
  // The Piazza del Campo: its shell of brick; the Torre del Mangia, of brick under a crown of travertine; the chapel of marble at its
  // foot; and the Palazzo Pubblico.
  { at: [43.3184, 11.3317], bare: 72, draw: 'shell' },
  { at: [43.318289, 11.332198],
    dress: { r: 5.8, solid: true, look: { ...SIENA, walls: ['#bd8460'], front: 'brick' }, crown: { from: 70, more: { fc: '#d6cebd', rc: '#b9b2a4' } } } },
  { at: [43.318335, 11.332155], dress: { r: 7.5, look: { ...SIENA, walls: ['#e2dccd'], front: 'plaster' } } },
  { at: [43.31800, 11.33205], dress: { r: 42, look: { ...SIENA, walls: ['#bf8a68'], front: 'brick', frame: '#d6cebd', round: ['sandstone'], band: 0.2 } } },
  // A house on the square that the map has as a roof alone, and a palace it has as high as from the foot of the hill behind.
  { at: [43.318947, 11.331156], dress: { r: 3, ht: 18, kind: 'apartments', look: SIENA } },
  { at: [43.31867, 11.33085], dress: { r: 4, ht: 21, look: SIENA } },
  // And the town round it.
  { at: [43.3192, 11.3308], dress: { r: 620, look: SIENA } },
  // The name of the slope of the sundial, in white letters among the vines over the Moselle.
  { at: [49.947023, 7.040172], ang: -25, draw: 'letters', text: 'WEHLENER SONNENUHR' },
  // The Eiffel Tower; the Arc de Triomphe, the obelisk of the Concorde, and the Sacré-Coeur, white to the top of its domes.
  { at: [48.85837, 2.29448], ang: 45, clear: 75, draw: 'eiffel' },
  { at: [48.87379, 2.29503], dress: { r: 30, solid: true, more: { fc: '#cfc4ab', rc: '#bdb39c' } } },
  { at: [48.86547, 2.32114], ang: 28, clear: 12, draw: 'obelisk' },
  { at: [48.88674, 2.34300], dress: { r: 55, more: { fc: '#ebe6da', rc: '#e2dccd' } } },
  // Nelson's column, and the clock tower of the Houses of Parliament.
  { at: [51.50773, -0.12795], dress: { r: 10, solid: true, more: { fc: '#b9b3a6' } } },
  { at: [51.50070, -0.12457], dress: { r: 9, solid: true } },
  // The gate of Tower Bridge on the north bank, of which the map has the roof alone, of the stone of the others.
  { at: [51.50666, -0.07459], dress: { r: 14, solid: true, more: { fc: '#b3ab9c', fm: 'stone' } } },
  // Rome: the Colosseum; Saint Peter's under its dome, in travertine; the white monument on the Piazza Venezia.
  { at: [41.8902, 12.4923], ang: -20, clear: 62, draw: 'arena' },
  { at: [41.9022, 12.4533], draw: 'dome', dress: { r: 60, len: 190, wid: 115, ht: 45, roof: 'flat', solid: true, more: { fc: '#d3c4a6', rc: '#a9a497' } } },
  { at: [41.8947, 12.4831], dress: { r: 60, solid: true, more: { fc: '#e9e6dd', rc: '#d6d2c8' } } },
  // The Rijksmuseum, of brick with bands of stone under slate, and the passage for bicycles through its middle.
  { at: [52.35998, 4.88518], dress: { r: 82, through: [8.8, 8.7], more: { rc: '#59606b' },
    look: { walls: ['#a05a48'], front: 'brick', frame: '#cfc8b8', panes: ['cross'], window: [1.5, 3.1], bay: 3.6, round: ['sandstone'], band: 0.25, deep: 0.3,
      storey: 6.2, old: 60 } } },
  { at: [52.3602275, 4.8855465], ang: 50.8, bare: 45, draw: 'passage' },
  // The cross on Mount Royal.
  { at: [45.5086, -73.5874], ang: 35, bare: 18, draw: 'cross' },
];

// Bridges as they are, within r m of a place. ours: a bridge of our road with an arch over the river, how it goes ('truss': two ribs of
// lattice; 'rib': one, on splayed legs), of colour c. over: one of the map's over ours, hung from cables between two gates of colour over. girder: the steel of a
// railway's, of that colour. chains: a suspension bridge of ours whose chains, of that colour, run from its towers to the banks, not between
// them: there two walks high over the road.
// dark: no lamps there. rail: at the edge of its deck bars or tubes one looks through, of that colour; without, what is there is as its region's (world/bridges.js).
const BRIDGES = [
  { at: [51.8525, 5.8712], r: 700, ours: 'truss', c: '#c9bea6', rail: ['bars', '#d2c8b2'] }, // the Waalbrug
  { at: [51.8566, 5.8395], r: 700, ours: 'rib', c: '#e3e5e2', rail: ['bars', '#b9bdbc'] }, // De Oversteek
  { at: [49.9437, 7.0461], r: 300, over: '#56705a' }, // at Wehlen, over the Moselle
  { at: [50.38986, 3.42236], r: 150, girder: '#7d4b3a' }, // the mine's, over the Trouée d'Arenberg
  { at: [51.5055, -0.0754], r: 250, chains: '#8fbdd3', rail: ['bars', '#7fb0c8'] }, // Tower Bridge
  { at: [51.50087, -0.12190], r: 180, rail: ['bars', '#5f8a70'] }, // Westminster Bridge, on its piers
  { at: [37.8199, -122.4786], r: 1500, rail: ['bars', '#a14744'] }, // the Golden Gate
  { at: [51.62, 3.69], r: 9000, dark: true, rail: ['tubes', '#e9ebea'] }, // the barrier in the Oosterschelde
];
export const bridgeAt = (lat, lon) => BRIDGES.find(b => Math.hypot(lat - b.at[0], (lon - b.at[1]) * Math.cos((lat * Math.PI) / 180)) * 111195 < b.r) || null;

// Those a world has: with x, y (m) of its grids, where these reach (inside(x, y)).
export const landmarks = (world, kx, m, inside) => LANDMARKS.map(l => ({ ...l, x: (l.at[1] - world.lon0) * kx, y: (l.at[0] - world.lat0) * m })).filter(l => inside(l.x, l.y));

// ---------- the storm barrier ----------

// Of the map's buildings in the water ([x, y, , , half length, half width], as world/houses.js stands them) those that are piers of a
// barrier: some 10 m each way, three or more in a row at most STEP m apart. Gives Map(one -> the next in its row, or null).
const STEP = 52;
export function piersOf(wet) {
  const some = wet.filter(o => Math.min(o[4], o[5]) > 3 && Math.max(o[4], o[5]) < 6), out = new Map();
  const near = (o, but = []) => some.filter(p => p !== o && !but.includes(p) && Math.hypot(p[0] - o[0], p[1] - o[1]) < STEP);
  for (const o of some) {
    const by = near(o);
    if (by.length > 1 || (by.length && near(by[0], [o]).length)) out.set(o, null);
  }
  // Each gate once: toward the neighbour that lies more to the north.
  for (const o of out.keys()) out.set(o, near(o).filter(p => out.has(p) && (p[1] > o[1] || (p[1] === o[1] && p[0] > o[0])))[0] || null);
  return out;
}

// A pier, of l along the road and w across it, turned ang: on the bed of the sea (z0) two pillars one looks through between, up to 6 m over the
// road (zr), a steel box on them, and the two cylinders that lift its gates, up to 19 m; from it to the next ([x, y]) the gate, a frame of
// white tubes over a wall, over the water. side: 1 where the road lies to the left of ang, -1 to the right.
export function pier({ P, F }, { x, y, l, w, ang, z0, zr, side, next }) {
  const ca = Math.cos(ang), sa = Math.sin(ang), at = (u, v, z) => [x + u * ca - v * sa, y + u * sa + v * ca, z], b2 = v => at(0, v, 0).slice(0, 2);
  const box = (D, u, v, z, a, b, h, side2, top, o) => { const [px, py] = at(u, v, 0); D.box(px, py, z, a, b, h, ang, side2, top, o); };
  const deep = 2.9, v0 = w / 2 - deep / 2 + 0.2;
  // Its foot, wider, to just over the water: there the stairs begin.
  const foot = z0 + Math.max(0.7, Math.min(1.6, zr - z0 - 1.8));
  box(P, 0, 0, z0 - 5, l + 0.6, w + 3, 5 + foot - z0, CONCRETE.map(c => c * 0.8), CONCRETE.map(c => c * 0.9), CONCRETE_MAT);
  for (const s of [-1, 1]) {
    const [px, py] = b2(s * v0);
    P.box(px, py, z0 + 0.4, l * 0.82, deep, zr + 6 - z0 - 0.4, ang, CONCRETE, CONCRETE, CONCRETE_MAT);
    // A collar round its head, and where the road passes.
    P.box(px, py, zr + 5.5, l * 0.88, deep + 0.4, 0.5, ang, CONCRETE.map(c => c * 1.12), null, CONCRETE_MAT, true);
  }
  // Between them, what carries the machines.
  box(P, 0, 0, zr - 1.6, l * 0.7, w - 2 * deep + 0.6, 1.2, PALE, PALE, STEEL_MAT);
  // The steel box, with a ledge under its lid.
  const [bx, by] = b2(0);
  P.box(bx, by, zr + 6, l, w + 0.5, 2.7, ang, PALE, PALE.map(c => c * 0.94), STEEL_MAT, true);
  P.box(bx, by, zr + 8.5, l + 0.5, w + 1, 0.22, ang, TUBE, TUBE, 0, true);
  const lift = l * 0.27;
  for (const s of [-1, 1]) {
    const [cx, cy] = at(s * lift, 0, 0);
    P.cyl(cx, cy, zr - 0.6, zr + 19, 0.62, 0.62, 10, TUBE, TUBE);
    for (const z of [9, 18.6]) P.cyl(cx, cy, zr + z, zr + z + 0.45, 0.85, 0.85, 10, PALE, PALE);
  }
  if (F) {
    for (const s of [-1, 1]) {
      const [cx, cy] = at(s * lift, 0, 0);
      F.cyl(cx, cy, zr + 13.5, zr + 13.75, 0.76, 0.76, 10, PALE, PALE);
      F.cyl(cx, cy, zr + 19.05, zr + 19.9, 0.12, 0.06, 6, DARK);
      // Railings: round the lid, and of a landing halfway up between the pillars.
      const [rx, ry] = b2(s * (w / 2 + 0.4)), [qx, qy] = at(s * (l / 2 + 0.2), 0, 0);
      F.box(rx, ry, zr + 8.72, l + 0.4, 0.05, 1, ang, TUBE, TUBE, { of: 'rails', small: false });
      F.box(qx, qy, zr + 8.72, w + 0.8, 0.05, 1, ang + Math.PI / 2, TUBE, TUBE, { of: 'rails', small: false });
      const [ux, uy] = at(s * (l * 0.41), 0, 0);
      F.box(ux, uy, zr + 2.6, 0.9, w - 2 * deep + 0.4, 0.12, ang, TUBE, TUBE, { of: 'metal' });
      F.box(ux + s * ca * 0.42, uy + s * sa * 0.42, zr + 2.7, w - 2 * deep + 0.4, 0.05, 1, ang + Math.PI / 2, TUBE, TUBE, { of: 'rails' });
      F.beam(at(s * l * 0.36, -w / 2 + deep, zr + 2.7), at(s * l * 0.36, w / 2 - deep, zr + 5.9), 0.07, TUBE);
      F.beam(at(s * l * 0.36, w / 2 - deep, zr + 2.7), at(s * l * 0.36, -w / 2 + deep, zr + 5.9), 0.07, TUBE);
    }
    // On the road's side the stairs up, in a cage of white tubes; on the box its mark.
    const v = side * (w / 2 + 0.95), u0 = -l * 0.3, u1 = l * 0.12, flights = Math.ceil((zr + 8.55 - foot) / 3), up = (zr + 8.55 - foot) / flights;
    for (let k = 0; k < flights; k++) {
      const [a, b] = k % 2 ? [u1, u0] : [u0, u1], z = foot + up * k;
      F.plank(at(a, v, z + 0.1), at(b, v, z + up), 0.8, 0.16, TUBE, TUBE, { of: 'metal', small: false });
      // A rail each side, on to the tubes at both its ends.
      const s = Math.sign(b - a), rail = o => [at(a - s * 0.9, v + o, z + 1.1), at(a, v + o, z + 1.1), at(b, v + o, z + up + 1), at(b + s * 0.9, v + o, z + up + 1)];
      for (const pts of [-0.46, 0.46].map(rail)) for (let i = 0; i < 3; i++) F.beam(pts[i], pts[i + 1], 0.03, TUBE);
      const [lx, ly] = at(b + s * 0.5, v, 0);
      F.box(lx, ly, z + up - 0.05, 1, 1, 0.1, ang, TUBE, TUBE, { of: 'metal', small: false });
    }
    for (const u of [u0 - 0.9, u1 + 0.9]) for (const o of [-0.5, 0.5]) { const [px, py] = at(u, v + o, 0); F.cyl(px, py, foot - 0.1, zr + 9.5, 0.05, 0.05, 6, TUBE); }
    const s = l / 2 + 0.04;
    for (const e of [-1, 1]) F.pipe(at(e * (s - 0.02), 0, zr + 7.4), at(e * (s + 0.05), 0, zr + 7.4), 0.55, PALE.map(c => c * 0.8), { small: false });
  }
  if (!next) return;
  // The gate, along the line to the next: its head under the road, its foot in the water where that is near.
  const L = Math.hypot(next[0] - x, next[1] - y), ux = (next[0] - x) / L, uy = (next[1] - y) / L, a = l / 2 - 0.6, b = L - l / 2 + 0.6, on = (t, z, o = 0) =>
    [x + ux * t - uy * o, y + uy * t + ux * o, z], hi = zr - 0.9, lo = Math.min(z0 + 1.3, hi - 2.6), turn = Math.atan2(uy, ux), [mx, my] = on((a + b) / 2, 0);
  P.box(mx, my, lo, b - a, 0.3, hi - lo, turn, PALE.map(c => c * 0.72), PALE.map(c => c * 0.8), STEEL_MAT);
  if (!F) return;
  for (const o of [-1.1, 1.1]) {
    for (const z of [lo + 0.2, hi]) F.pipe(on(a, z, o), on(b, z, o), 0.24, TUBE, { small: false });
    const n = Math.max(2, Math.round((b - a) / (1.6 * (hi - lo)))), d = (b - a) / n;
    for (let k = 0; k < n; k++) F.beam(on(a + d * k, k % 2 ? hi : lo + 0.2, o), on(a + d * (k + 1), k % 2 ? lo + 0.2 : hi, o), 0.11, TUBE, { small: false });
  }
}

// ---------- the others ----------

// Each: D: {P, F (null far from the route)}, l: {x, y, ang (rad), z0 (the lowest ground round it), rise(x, y): the ground's height there}.
const place = ({ x, y, ang }) => { const ca = Math.cos(ang), sa = Math.sin(ang); return (u, v, z = 0) => [x + u * ca - v * sa, y + u * sa + v * ca, z]; };
const PLASTER = made('plaster'), STONE = made('stone'), ROOF = made('roof_tiles'), BRICK = made('brick'), SLATES = made('slate');

// Letters of straight strokes: each line x, y, x, y ..., 0..1.
const STROKES = { W: [[0, 1, 0.25, 0, 0.5, 0.7, 0.75, 0, 1, 1]], E: [[1, 0, 0, 0, 0, 1, 1, 1], [0, 0.5, 0.8, 0.5]], H: [[0, 0, 0, 1], [1, 0, 1, 1], [0, 0.5, 1, 0.5]],
  L: [[0, 1, 0, 0, 0.9, 0]],
  N: [[0, 0, 0, 1, 1, 0, 1, 1]], R: [[0, 0, 0, 1, 0.8, 1, 1, 0.85, 1, 0.62, 0.8, 0.48, 0, 0.48], [0.45, 0.48, 1, 0]],
    O: [[0.2, 0, 0, 0.2, 0, 0.8, 0.2, 1, 0.8, 1, 1, 0.8, 1, 0.2, 0.8, 0, 0.2, 0]],
  S: [[1, 0.85, 0.8, 1, 0.2, 1, 0, 0.85, 0, 0.62, 0.2, 0.5, 0.8, 0.5, 1, 0.38, 1, 0.15, 0.8, 0, 0.2, 0, 0, 0.15]], U: [[0, 1, 0, 0.2, 0.2, 0, 0.8, 0, 1, 0.2, 1, 1]] };

// A round dome h high on a drum, r wide at its foot.
const cupola = (P, x, y, foot, r, h, n, c) => {
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * 1.42, b = ((k + 1) / 6) * 1.42;
    P.cyl(x, y, foot + h * Math.sin(a), foot + h * Math.sin(b), r * Math.cos(a), r * Math.cos(b), n, c, null);
  }
};

export const DRAW = {
  // A stand 91 m long and 12 deep, its rows up from its left side to a wall at its back, under a roof on pillars.
  stand({ P, F }, l) {
    const { z0, ang } = l, at = place(l), grey = CONCRETE.map(c => c * 1.12);
    const L = 91, back = -6, ROWS = 9, deep = 0.95, up = 0.45, foot = 1.5, top = foot + ROWS * up, head = top + 3;
    const row = (o, z, d, h, c) => { const [x, y] = at(0, o); P.box(x, y, z0 + z, L, d, h, ang, c, c.map(v => v * 1.08), CONCRETE_MAT); };
    for (let k = 0; k < ROWS; k++) row(6 - deep * (k + 0.5), 0, deep, foot + k * up, grey);
    row((6 - ROWS * deep + back) / 2, 0, 6 - ROWS * deep - back, top, grey);
    row(back + 0.12, top, 0.24, head - top, CREAM);
    // The roof, a little lower at its back, out over the first rows.
    for (let k = 0; k < 7; k++) {
      const u = (k - 3) * 15 - Math.sign(k - 3) * 0.3, [x, y] = at(u, 0.2);
      P.box(x, y, z0 + foot, 0.4, 0.4, head + 0.45 - foot, ang, grey, null, CONCRETE_MAT);
      P.beam(at(u, back, z0 + head - 0.1), at(u, 6, z0 + head + 0.75), 0.18, grey);
    }
    const [a, b] = [-L / 2 - 0.4, L / 2 + 0.4], [lo, hi] = [z0 + head, z0 + head + 0.9];
    const rim = [[a, back - 0.4, lo], [b, back - 0.4, lo], [b, 6.6, hi], [a, 6.6, hi]].map(p => at(...p));
    P.flat(rim.map(([x, y, z]) => [x, y, z + 0.28]), PALE);
    P.flat([...rim].reverse(), CREAM);
    rim.forEach((p, i) => { const q = rim[(i + 1) % 4]; P.flat([p, q, [q[0], q[1], q[2] + 0.28], [p[0], p[1], p[2] + 0.28]], WHITE); });
    if (!F) return;
    // A bench along each row, and the stairs between them.
    for (let k = 1; k < ROWS; k++) { const [x, y] = at(0, 6 - deep * (k + 0.7)); F.box(x, y, z0 + foot + k * up, L, 0.3, 0.38, ang, BENCH, BENCH, { of: 'boards', small: false }); }
    for (const u of [-30, -15, 0, 15, 30]) for (let k = 0; k < ROWS; k++) {
      const [x, y] = at(u + 1, 6 - deep * (k + 0.5));
      F.box(x, y, z0 + foot + k * up, 1.2, deep, 0.42, ang, PALE, PALE, { small: false });
    }
    const [x, y] = at(0, 6 - 0.06);
    F.box(x, y, z0 + foot, L, 0.05, 1, ang, WHITE, WHITE, { of: 'rails', small: false });
  },
  // The square of Siena: a shell of brick, which falls to a drain before the palace, in nine fields between lines of travertine; and the basin of
  // the Fonte Gaia at its top. RIM: its outline, m east and north of its middle.
  shell({ P, F }, l) {
    const RIM = [[52, 23], [33, 5], [13, -14], [-9, -30], [-28, -34], [-40, -16], [-51, 7], [-46, 20], [-36, 32], [-22, 43], [-6, 53], [10, 54], [24, 50], [40, 38]];
    const HUB = [4, -14], UP = 0.1, STEP = 3.5, brick = hex('#c49a7c'), line = hex('#cfc8ba');
    const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], far = p => Math.hypot(p[0] - HUB[0], p[1] - HUB[1]);
    const lay = (pts, c, mat, up) => P.flat(pts.map(([x, y]) => [l.x + x, l.y + y, l.rise(l.x + x, l.y + y) + UP + up]), c, mat);
    const rim = RIM.flatMap((a, i) => {
      const b = RIM[(i + 1) % RIM.length], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / STEP);
      return Array.from({ length: n }, (_, k) => mix(a, b, k / n));
    });
    rim.forEach((a, i) => {
      const b = rim[(i + 1) % rim.length], n = Math.ceil(far(a) / STEP), [u, v] = [a, b].map(p => mix(p, HUB, -0.7 / far(p)));
      for (let k = 0; k < n; k++) {
        const [t, e] = [k / n, (k + 1) / n];
        lay([mix(HUB, a, t), mix(HUB, a, e), mix(HUB, b, e), mix(HUB, b, t)].slice(k ? 0 : 1), brick, MAT.clinkers, 0);
      }
      lay([a, u, v, b], line, MAT.slabs, 0.02); // its edge, of stone
    });
    for (let k = 0; k < 8; k++) {
      // From the one corner by the palace round to the other, each to the edge.
      const a = Math.PI * (0.023 + k * 0.147), dx = Math.cos(a), dy = Math.sin(a), along = p => ((p[0] - HUB[0]) * dx + (p[1] - HUB[1]) * dy) / far(p);
      const to = far(rim.reduce((m, p) => (along(p) > along(m) ? p : m))), at = (m, o) => [HUB[0] + dx * m - dy * o, HUB[1] + dy * m + dx * o];
      for (let m = 2; m < to; m += STEP) { const e = Math.min(to, m + STEP); lay([at(m, -0.3), at(e, -0.3), at(e, 0.3), at(m, 0.3)], line, MAT.slabs, 0.03); }
    }
    if (!F) return;
    const x = l.x - 13, y = l.y + 32, z = l.rise(x, y) - 1, turn = 0.35, c = Math.cos(turn), s = Math.sin(turn);
    for (const [u, v, a, b, h] of [[0, 2.6, 10, 0.4, 2.5], [-4.8, 0, 0.4, 5.2, 2.5], [4.8, 0, 0.4, 5.2, 2.5], [0, -2.4, 10, 0.3, 1.6]]) {
      P.box(x + u * c - v * s, y + u * s + v * c, z, a, b, h, turn, WHITE, WHITE, STONE);
    }
  },
  // The Ventoux's: square, on a flared foot, a wider head, and a mast in red and white.
  mast({ P, F }, l) {
    const { x, y, z0, ang } = l, at = place(l), q = ang + Math.PI / 4, r2 = Math.SQRT2 / 2;
    P.cone(x, y, z0, z0 + 11, 13.5 * r2, 4, WHITE, q, PLASTER, 8.8 * r2);
    P.cone(x, y, z0 + 11, z0 + 36, 8.8 * r2, 4, WHITE, q, PLASTER, 8 * r2);
    P.box(x, y, z0 + 36, 10, 10, 1, ang, WHITE, WHITE, 0, true);
    P.box(x, y, z0 + 37, 7, 7, 4.5, ang, WHITE, WHITE, PLASTER);
    P.box(x, y, z0 + 41.5, 7.8, 7.8, 0.5, ang, PALE, PALE, 0, true);
    for (let k = 0; k < 8; k++) P.cyl(x, y, z0 + 42 + k * 4.4, z0 + 46.4 + k * 4.4, 1.25 - k * 0.11, 1.14 - k * 0.11, 8, k % 2 ? WHITE : RED, null);
    if (!F) return;
    for (let i = 0; i < 4; i++) {
      const a = ang + (i * Math.PI) / 2, u = [Math.cos(a), Math.sin(a)], n = [u[1], -u[0]];
      for (let k = 0; k < 6; k++) {
        const z = z0 + 13 + k * 3.8, out = (8.8 - (0.8 * (z - z0 - 11)) / 25) / 2 - 0.02;
        for (const s of [-1.6, 1.6]) F.open(x + n[0] * out + u[0] * s, y + n[1] * out + u[1] * s, z, u, 1.15, 1.7,
          { what: 'pane', frame: PALE, wall: WHITE, deep: 0.12, seed: hash(k + s) });
      }
      const [lx, ly] = [x + n[0] * 5, y + n[1] * 5];
      F.box(lx, ly, z0 + 37, 10, 0.05, 1.1, a, PALE, PALE, { of: 'rails', small: false });
      if (i % 2) F.cyl(x + n[0] * 3.6, y + n[1] * 3.6, z0 + 38.4, z0 + 40.6, 1.1, 1.1, 10, WHITE, WHITE);
    }
    const [ex, ey] = at(0, -6.6);
    F.open(ex, ey, z0 + 0.2, [Math.cos(ang), Math.sin(ang)], 1.6, 2.3, { what: 'door', frame: PALE, leaf: DARK, wall: WHITE });
  },
  // The Belvédère's round room: windows below, red boards round more windows over them, the name on a green band, a terrace on its roof.
  bay({ P, F }, l) {
    const { x, y, z0 } = l, r = 6.2, n = 14, red = hex('#7c332b'), ring = (rr, a) => [x + rr * Math.cos(a), y + rr * Math.sin(a)];
    P.cyl(x, y, z0, z0 + 3.9, r, r, n, RUBBLE, null);
    P.cyl(x, y, z0 + 3.9, z0 + 7.4, r + 0.35, r + 0.35, n, red, GREEN);
    P.cyl(x, y, z0 + 7.4, z0 + 8.1, r + 0.45, r + 0.45, n, GREEN, hex('#8c8a82'));
    if (!F) return;
    for (let i = 0; i < n; i++) {
      const a = ((i + 0.5) / n) * 2 * Math.PI, u = [-Math.sin(a), Math.cos(a)], cut = Math.cos(Math.PI / n);
      F.open(...ring(r * cut, a), z0 + 0.9, u, 1.9, 2.1, { what: 'pair', frame: WHITE, wall: RUBBLE, deep: 0.16, seed: hash(i) });
      F.open(...ring((r + 0.35) * cut, a), z0 + 4.9, u, 1.9, 1.7, { what: 'cross', frame: WHITE, wall: red, deep: 0.08, seed: hash(i + 9) });
      F.box(...ring((r + 0.4) * cut, a), z0 + 8.1, 2.9, 0.05, 0.95, a + Math.PI / 2, PALE, PALE, { of: 'rails', small: false });
    }
  },
  // The Törl's: a steep pyramid of ochre rubble on a square room, an arch through each side; flags beside it.
  cairn({ P, F }, l) {
    const { x, y, z0, ang } = l, at = place(l), half = 3.6, h = 3.4, q = ang + Math.PI / 4;
    P.box(x, y, z0, 2 * half + 1.6, 2 * half + 1.6, 0.5, ang, RUBBLE, RUBBLE, STONE);
    P.box(x, y, z0 + 0.4, 2 * half, 2 * half, h, ang, OCHRE, null, STONE);
    P.cone(x, y, z0 + h + 0.4, z0 + 11.5, half * Math.SQRT2, 4, OCHRE.map(c => c * 0.94), q, STONE, 0.4);
    if (!F) return;
    for (let i = 0; i < 4; i++) {
      const a = ang + (i * Math.PI) / 2, u = [Math.cos(a), Math.sin(a)];
      F.open(x + u[1] * half, y - u[0] * half, z0 + 0.5, u, 2.3, 2.7, { what: 'louvre', frame: DARK, leaf: DARK, wall: OCHRE, deep: 0.7, round: 'sandstone', band: 0.35 });
    }
    for (const [k, v] of [[-1, 7], [1, 7.5]]) {
      const [px, py] = at(k * 3, v), zf = l.rise(px, py);
      F.cyl(px, py, zf, zf + 8, 0.06, 0.04, 6, TUBE);
      for (const [j, c] of (k < 0 ? [RED, WHITE, RED] : [RED, WHITE]).entries()) { const [fx, fy] = at(k * 3 + 0.85, v);
        F.box(fx, fy, zf + 7.4 - 0.42 * j, 1.6, 0.03, 0.42, ang, c); }
    }
  },
  // 330 m of iron, seen from a kilometre and more: four legs that lean in to two floors, arches under the first, and the shaft they become.
  eiffel({ P }, l) {
    const at = place(l), { z0 } = l, [px, py] = at(0, 0), floor = (z, w, h) => P.box(px, py, z0 + z, w, w, h, l.ang, PUDDLED, PUDDLED, 0, true);
    const legs = [[0, 62.5, 25], [28, 45, 19], [57, 33, 14.5], [86, 25, 12], [115, 19, 10]]; // [height, half the width of all four, the width of one]
    for (let k = 1; k < legs.length; k++) for (const [e, f] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const ring = ([z, half, wide]) => [[half, half], [half - wide, half], [half - wide, half - wide], [half, half - wide]].map(([u, v]) => at(e * u, f * v, z0 + z));
      const a = ring(legs[k - 1]), b = ring(legs[k]);
      for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; P.flat(e * f > 0 ? [a[i], a[j], b[j], b[i]] : [a[j], a[i], b[i], b[j]], PUDDLED); }
    }
    for (const [u, v] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) for (let k = 0, N = 10; k < N; k++) {
      const on = i => {
        const q = Math.PI * (i / N), s = 37 * Math.cos(q), z = 12 + 38 * Math.sin(q), out = 60 - 0.47 * z;
        return at(u * out - v * s, v * out + u * s, z0 + z);
      };
      P.beam(on(k), on(k + 1), 1.4, PUDDLED);
    }
    floor(55, 70, 5); floor(114, 41, 4);
    for (const [a, b, w0, w1] of [[118, 150, 27, 19], [150, 196, 19, 13], [196, 276, 13, 9]]) {
      P.cone(px, py, z0 + a, z0 + b, w0 * Math.SQRT1_2, 4, PUDDLED, l.ang + Math.PI / 4, 0, w1 * Math.SQRT1_2);
    }
    floor(276, 16, 6);
    P.cone(px, py, z0 + 282, z0 + 300, 5, 8, PUDDLED, 0, 0, 1.6);
    P.cyl(px, py, z0 + 300, z0 + 330, 1.2, 0.5, 6, PUDDLED);
  },
  // The obelisk of Luxor: 23 m of red granite on its foot, gold at the top.
  obelisk({ P }, l) {
    const { x, y, z0, ang } = l, q = ang + Math.PI / 4;
    P.box(x, y, z0, 8, 8, 1, ang, RUBBLE, RUBBLE, STONE);
    P.box(x, y, z0 + 1, 3.4, 3.4, 5.5, ang, GRANITE, GRANITE, STONE);
    P.cone(x, y, z0 + 6.5, z0 + 27.3, 2.4 * Math.SQRT1_2, 4, GRANITE, q, STONE, 1.6 * Math.SQRT1_2);
    P.cone(x, y, z0 + 27.3, z0 + 29.4, 1.6 * Math.SQRT1_2, 4, GOLD, q);
  },
  // A winding tower of a mine: four legs drawn together, braced, two great wheels in its head, and two struts back to the engine's house.
  winding({ P }, l) {
    const at = place(l), { z0 } = l, H = 27, half = z => 4.2 - (2.6 * z) / H, leg = (i, z) => at((i & 1 ? 1 : -1) * half(z), (i & 2 ? 1 : -1) * half(z), z0 + z);
    const beam = (a, b, r) => P.beam(a, b, r, IRON), levels = [0, 7, 13.5, 19.5, 25, H], next = [1, 3, 0, 2];
    for (let i = 0; i < 4; i++) beam(leg(i, 0), leg(i, H), 0.26);
    levels.forEach((z, k) => { for (let i = 0; i < 4; i++) {
      if (k) beam(leg(i, z), leg(next[i], z), 0.14);
      if (levels[k + 1]) { beam(leg(i, z), leg(next[i], levels[k + 1]), 0.1); beam(leg(next[i], z), leg(i, levels[k + 1]), 0.1); }
    } });
    const [px, py] = at(0, 0);
    P.box(px, py, z0 + H, 5.4, 5, 0.3, l.ang, IRON, IRON, 0, true);
    for (const v of [-1, 1]) {
      beam(at(1.5, v * 1.6, z0 + H), at(18, v * 3.4, l.rise(...at(18, v * 3.4).slice(0, 2))), 0.32);
      // Its wheel: a ring, and spokes.
      const o = v * 1.05, w = a => at(2.6 * Math.cos(a), o, z0 + H + 3 + 2.6 * Math.sin(a)), N = 12;
      for (let k = 0; k < N; k++) { beam(w((k / N) * 2 * Math.PI), w(((k + 1) / N) * 2 * Math.PI), 0.12); if (k % 2) beam(at(0, o, z0 + H + 3), w((k / N) * 2 * Math.PI), 0.05); }
      for (const u of [-1, 1]) beam(at(u * 2, o * 1.6, z0 + H), at(0, o * 1.3, z0 + H + 3), 0.13);
    }
    for (const u of [-2.4, 2.4]) for (const v of [-2.2, 2.2]) beam(at(u, v, z0 + H), at(u, v, z0 + H + 6.4), 0.12);
    P.box(px, py, z0 + H + 6.4, 6, 5.6, 0.25, l.ang, IRON, IRON, 0, true);
  },
  // Bled's island: a wooded mound, a flight of steps up from the water, the white church with its tower apart from it, and two houses.
  isle({ P, F }, l) {
    const { x, y, z0, ang } = l, at = place(l), top = z0 + 12, N = 14, R = k => 50 + 9 * hash(k + 0.3), white = hex('#ece8dc'), rock = hex('#8d8b74');
    const low = k => { const a = (k / N) * 2 * Math.PI; return at(Math.cos(a) * R(k % N) * 1.15, Math.sin(a) * R(k % N) * 0.8, z0 - 1); },
      mid = k => { const a = (k / N) * 2 * Math.PI;
      return at(Math.cos(a) * 27, Math.sin(a) * 19, top); };
    for (let k = 0; k < N; k++) P.flat([low(k), low(k + 1), mid(k + 1), mid(k)], k % 5 ? hex('#5f6a3a') : rock);
    P.flat(Array.from({ length: N }, (_, k) => mid(k)), hex('#a89f8c'));
    // The trees on its slopes, not before the steps.
    for (let k = 0; k < 34; k++) {
      const a = (k / 34) * 2 * Math.PI + hash(k) * 0.12, t = 0.25 + 0.65 * hash(k * 3.1);
      if (Math.abs(Math.sin(a) + 1) < 0.06) continue;
      const [px, py] = at(Math.cos(a) * (27 + 31 * t), Math.sin(a) * (19 + 21 * t)), r = 4 + 2.4 * hash(k * 7), z = top - 12 * t;
      P.cone(px, py, z + 1, z + 7 + 2 * r, r * 0.55, 8, FIRS[k % 3], k);
    }
    for (let k = 0; k < 10; k++) { const [px, py] = at(0, -20 - k * 2.6); P.box(px, py, z0 - 1, 5.5, 2.8, 12.6 - k * 1.2, ang, hex('#b3aa97'), hex('#c2baa8')); }
    const roofed = (u, v, a, b, h, rh, wall) => {
      const c = [[-a, -b], [a, -b], [a, b], [-a, b]].map(([p, q]) => at(u + p, v + q)), e = 0.6, o = [[-a - e, -b - e], [a + e, -b - e], [a + e, b + e], [-a - e, b + e]]
        .map(([p, q]) => at(u + p, v + q, top + h - 0.3)), r0 = at(u - Math.max(0, a - b), v, top + h + rh), r1 = at(u + Math.max(0, a - b), v, top + h + rh);
      for (let i = 0; i < 4; i++) P.wall(c[i], c[(i + 1) % 4], top - 0.5, top + h, wall, PLASTER);
      P.flat([o[0], o[1], r1, r0], TILES, ROOF); P.flat([o[1], o[2], r1], TILES, ROOF); P.flat([o[2], o[3], r0, r1], TILES, ROOF); P.flat([o[3], o[0], r0], TILES, ROOF);
      return c;
    };
    const nave = roofed(3, 2, 12, 5.5, 9, 6, white);
    roofed(-17, 7, 6.5, 4.5, 6, 3.6, white);
    roofed(17, -9, 5.5, 4, 5.5, 3.4, CREAM);
    // The bell tower, its roof a bulb and a needle.
    const [tx, ty] = at(-7, -8.5), slate = hex('#6a5a4c');
    P.box(tx, ty, top - 0.5, 6.4, 6.4, 27.5, ang, white, null, PLASTER);
    for (const z of [9, 18, 26.6]) P.box(tx, ty, top + z, 7, 7, 0.45, ang, WHITE, WHITE, 0, true);
    P.cone(tx, ty, top + 27, top + 30.5, 4.9, 8, slate, ang, 0, 2);
    P.cyl(tx, ty, top + 30.5, top + 32.6, 1.7, 2, 8, slate, null);
    P.cone(tx, ty, top + 32.6, top + 44, 2.1, 8, slate, ang);
    if (!F) return;
    for (let i = 0; i < 4; i++) {
      const a = ang + (i * Math.PI) / 2, u = [Math.cos(a), Math.sin(a)], px = tx + u[1] * 3.2, py = ty - u[0] * 3.2;
      F.open(px, py, top + 20, u, 1.7, 4, { what: 'louvre', frame: IRON, wall: white, deep: 0.3 });
      F.open(px, py, top + 13.4, u, 2.6, 2.6, { what: 'clock', frame: WHITE, wall: white, deep: 0.04 });
    }
    const u = [Math.cos(ang), Math.sin(ang)];
    for (let k = 0; k < 4; k++) { const [px, py] = [nave[0][0] + u[0] * (3 + 5.8 * k), nave[0][1] + u[1] * (3 + 5.8 * k)];
      F.open(px, py, top + 2.6, u, 1.4, 4.4, { what: 'arch', frame: WHITE,
      wall: white, deep: 0.3 }); }
  },
  // Bled's castle: the wall round it along the edge of the cliff, a tower at each end and the square one over them.
  keep({ P, F }, l) {
    const at = place(l), wall = hex('#d3c8b2'), ring = [[-46, -14], [-30, -27], [2, -27], [34, -20], [44, -4], [38, 14], [8, 24], [-24, 20], [-44, 6]].map(([u, v]) => at(u, v));
    const high = ring.map(([x, y]) => l.rise(x, y)), up = Math.max(...high.map(z => z)) - 6;
    ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length], top = Math.max(up, Math.max(high[i], high[(i + 1) % ring.length]) + 3.5), L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], z = Math.min(high[i], high[(i + 1) % ring.length], l.rise(...m)) - 4;
      P.box(m[0], m[1], z, L + 0.9, 0.9, top - z, Math.atan2(b[1] - a[1], b[0] - a[0]), wall, wall.map(c => c * 0.92), STONE);
    });
    const tower = (u, v, r, h, roof, n) => {
      const [x, y] = at(u, v), z = l.rise(x, y);
      if (n > 4) P.cyl(x, y, z - 5, z + h, r, r, n, wall, null); else P.box(x, y, z - 5, 2 * r, 2 * r, h + 5, l.ang, wall, null, STONE);
      P.cone(x, y, z + h - 0.2, z + h + roof, (n > 4 ? 1.12 : 1.5) * r, n, TILES, l.ang + (n > 4 ? 0 : Math.PI / 4), ROOF);
      if (F) for (let i = 0; i < 4; i++) { const a = l.ang + (i * Math.PI) / 2, w = [Math.cos(a), Math.sin(a)]; F.open(x + w[1] * r, y - w[0] * r, z + h - 3.4, w, 0.9, 1.5,
        { what: 'louvre', frame: IRON, wall, deep: 0.3 }); }
    };
    tower(-6, 9, 4.6, 17, 7, 4);
    tower(38, -10, 4, 10, 6, 10);
    tower(-41, -8, 3.6, 9, 5.5, 10);
  },
  // White letters 3.4 m high, each on the ground where it stands, read from the side the y axis comes from (their back to ang + 90 degrees).
  letters({ P }, l) {
    const at = place(l), high = 3.4, wide = 2.3, step = 3.1, c = hex('#eeece2'), n = l.text.length;
    [...l.text].forEach((ch, i) => {
      const u = (i - (n - 1) / 2) * step - wide / 2, z = Math.max(l.rise(...at(u, 0).slice(0, 2)), l.rise(...at(u + wide, 0).slice(0, 2))) + 0.5;
      if (STROKES[ch]) for (const t of [0.15, 0.85]) P.beam(at(u + t * wide, 0.1, z - 1.5), at(u + t * wide, 0.1, z + high * 0.6), 0.07, DARK);
      for (const line of STROKES[ch] || []) for (let k = 0; k + 3 < line.length; k += 2) P.beam(at(u + line[k] * wide, 0, z + line[k + 1] * high),
        at(u + line[k + 2] * wide, 0, z + line[k + 3] * high), 0.2, c);
    });
  },
  // The Colosseum: an oval ring, its outer wall whole on the north side alone, storeys of arches, the seats down to the arena inside.
  arena({ P }, l) {
    const at = place(l), z0 = l.z0, N = 64, wall = hex('#c4ae8b'), dark = hex('#4b4136'), seats = hex('#a8957a'), T = k => (k / N) * 2 * Math.PI;
    const on = (k, by, z, f = 0) => {
      const p = t => at(Math.cos(t) * (94 - by), Math.sin(t) * (78 - by), z), a = p(T(k)), b = p(T(k + 1));
      return a.map((v, i) => v + (b[i] - v) * f);
    };
    for (let k = 0; k < N; k++) {
      const whole = k < N / 2, by = whole ? 0 : 10, top = z0 + (whole ? 48 : 31);
      P.wall(on(k, by, 0), on(k, by, 0, 1), z0 - 2, top, wall, STONE);
      P.flat([on(k, by, top), on(k, by, top, 1), on(k, by + 7, top, 1), on(k, by + 7, top)], wall);
      P.wall(on(k, by + 7, 0, 1), on(k, by + 7, 0), z0 + 16, top, wall, STONE);
      P.flat([on(k, by + 7, z0 + 18), on(k, by + 7, z0 + 18, 1), on(k, 50, z0 + 1, 1), on(k, 50, z0 + 1)], seats);
      for (let s = 0; s < (whole ? 3 : 2); s++) {
        const z = z0 + 1 + s * 11.6, arch = [[0.22, 0], [0.78, 0], [0.78, 5.6], [0.66, 7.2], [0.5, 7.8], [0.34, 7.2], [0.22, 5.6]];
        P.flat(arch.map(([f, h]) => on(k, by - 0.12, z + h, f)), dark);
      }
      if (whole && k % 2) P.flat([[0.36, 0], [0.64, 0], [0.64, 2.6], [0.36, 2.6]].map(([f, h]) => on(k, -0.12, z0 + 40 + h, f)), dark);
    }
    // Where the outer wall ends: a face each side.
    for (const k of [0, N / 2]) {
      const end = [on(k, 0, z0 - 2), on(k, 10, z0 - 2), on(k, 10, z0 + 48), on(k, 0, z0 + 48)];
      P.flat(end, wall, STONE); P.flat([...end].reverse(), wall, STONE);
    }
  },
  // Saint Peter's dome, on its drum up through the roof of the church, a small one each side before it.
  dome({ P }, l) {
    const at = place(l), z = l.z0 + 44, stone = hex('#d3c4a6'), lead = hex('#8d989a');
    const round = (u, v, r, foot, drum) => {
      const [x, y] = at(u, v), n = r > 12 ? 24 : 12, h = r * 1.35;
      P.cyl(x, y, l.z0, foot + drum, r * 1.06, r * 1.06, n, stone, stone);
      cupola(P, x, y, foot + drum, r, h, n, lead);
      const top = foot + drum + h * 0.98;
      P.cyl(x, y, top, top + r * 0.5, r * 0.18, r * 0.16, 8, stone, stone);
      P.cone(x, y, top + r * 0.5, top + r * 0.95, r * 0.16, 8, lead);
    };
    round(0, 0, 21, z, 26);
    for (const v of [-34, 34]) round(34, v, 8, z, 7);
  },
  // The chapel on the Muur: a nave of brick and white stone, and behind it a round choir under a dome of slate. At the middle of that.
  chapel({ P, F }, l) {
    const { x, y, ang } = l, at = place(l), brick = hex('#a8644c'), stone = hex('#cbc1aa'), slate = hex('#59626c'), R = 6.7, HALF = 3.1, LONG = 13.8, WALL = 6.2;
    const z = l.rise(x, y), low = Math.min(z, l.rise(...at(-LONG, 0))) - 1.5, top = z + WALL;
    // A round wall between two heights; with a foot and a ledge of stone.
    const round = (r, z0, z1, c, of = 0, r1 = r) => P.cone(x, y, z0, z1, r, 20, c, 0, of, r1);
    const [nx, ny] = at(-LONG / 2, 0);
    P.box(nx, ny, low, LONG, 2 * HALF, top - low, ang, brick, null, BRICK);
    P.box(nx, ny, low, LONG + 0.25, 2 * HALF + 0.25, z + 1.1 - low, ang, stone, stone, STONE);
    P.box(nx, ny, top - 0.1, LONG + 0.5, 2 * HALF + 0.5, 0.4, ang, stone, stone, STONE);
    for (const v of [-1, 1]) for (const u of [0.3, 4.4, 8.4]) { const [a, b] = at(u - LONG, v * HALF); P.box(a, b, low, 0.7, 0.3, top - low, ang, stone, stone, STONE); }
    // Its roof, and the gable of stone over its door.
    const ridge = z + 9, ends = [-LONG - 0.2, -2], eave = v => ends.map(u => at(u, v * (HALF + 0.3), top + 0.25)), [r0, r1] = ends.map(u => at(u, 0, ridge));
    for (const v of [-1, 1]) { const [a, b] = eave(v); P.flat(v < 0 ? [a, b, r1, r0] : [b, a, r0, r1], slate, SLATES); }
    P.flat([at(-LONG - 0.22, HALF + 0.3, top + 0.2), at(-LONG - 0.22, -HALF - 0.3, top + 0.2), at(-LONG - 0.22, 0, ridge + 0.4)], stone, STONE);
    // The choir, a low roof round its drum, the dome, and the lantern with its cross.
    round(R, low, top, brick, BRICK);
    round(R + 0.13, low, z + 1.1, stone, STONE);
    round(R + 0.3, top - 0.1, top + 0.3, stone, STONE);
    round(R + 0.3, top + 0.3, top + 1.6, slate, SLATES, 4);
    round(4, top + 0.8, top + 4.1, brick, BRICK);
    round(4.25, top + 4, top + 4.35, stone, STONE);
    cupola(P, x, y, top + 4.35, 4.25, 3.6, 20, slate);
    P.cyl(x, y, top + 7.7, top + 9.4, 0.75, 0.75, 8, stone, stone);
    P.cone(x, y, top + 9.4, top + 10.7, 0.95, 8, slate);
    P.beam([x, y, top + 10.5], [x, y, top + 12.1], 0.06, GOLD);
    P.beam(at(0, -0.4, top + 11.6), at(0, 0.4, top + 11.6), 0.06, GOLD);
    if (!F) return;
    const open = (u, v, up, a, w, h, o) => F.open(...at(u, v, z + up), [Math.cos(ang + a), Math.sin(ang + a)], w, h,
      { frame: stone, wall: brick, deep: 0.25, round: 'sandstone', band: 0.25, ...o });
    for (const u of [2.4, 6.4]) { open(u - LONG, -HALF, 2.3, 0, 0.9, 2.3, { what: 'arch' }); open(u - LONG, HALF, 2.3, Math.PI, 0.9, 2.3, { what: 'arch' }); }
    open(-LONG, 0, 0.1, -Math.PI / 2, 1.5, 3, { what: 'boarded', leaf: hex('#4d3626') });
    for (let k = -2; k <= 2; k++) { const a = k * 0.72; open(R * Math.cos(a), R * Math.sin(a), 2.3, a + Math.PI / 2, 0.9, 2.3, { what: 'arch' }); }
    for (let k = 0; k < 8; k++) { const a = (k * Math.PI) / 4; open(4 * Math.cos(a), 4 * Math.sin(a), WALL + 1.95, a + Math.PI / 2, 1, 1, { what: 'leaded' }); }
  },
  // The chapel of the Madonna del Ghisallo: white, a porch of arches with three pictures over it under a wide roof, a bell tower of rubble
  // at its side. Its front looks the way ang comes from.
  ghisallo({ P, F }, l) {
    const { x, y, ang } = l, at = place(l), white = hex('#ece9e1'), rubble = hex('#8b877e'), tiles = hex('#77604f'), beams = hex('#3a322b');
    const z = l.rise(x, y), low = Math.min(z, l.rise(...at(-10, 0))) - 1.5, [B, E, H, IN] = [-9.5, 4.5, 4.15, -6.9], top = z + 6.1, sill = z + 0.35;
    const box = (u, v, z0, a, b, h, c, of = 0, lid = c) => P.box(...at(u, v).slice(0, 2), z0, a, b, h, ang, c, lid, of);
    // A wall from a to b ([u, v], outward to its right) on n round arches, from the floor to z1.
    const arches = (a, b, n, z1) => {
      const on = (m, up) => at(a[0] + (b[0] - a[0]) * m, a[1] + (b[1] - a[1]) * m, up);
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]), pier = 0.5 / L, bay = (1 - pier) / n, r = (bay - pier) / 2;
      for (let k = 0; k <= n; k++) P.flat([on(k * bay, sill), on(k * bay + pier, sill), on(k * bay + pier, z1), on(k * bay, z1)], white, PLASTER);
      for (let k = 0; k < n; k++) for (let i = 0; i < 8; i++) {
        const mid = k * bay + pier + r, [p, q] = [i, i + 1].map(j => Math.PI - (j / 8) * Math.PI), arc = w => on(mid + Math.cos(w) * r, sill + 1.9 + Math.sin(w) * r * L);
        P.flat([arc(p), arc(q), on(mid + Math.cos(q) * r, z1), on(mid + Math.cos(p) * r, z1)], white, PLASTER);
      }
    };
    // A roof over u0 to u1, its eaves at `eaves`, seen from below too.
    const roof = (u0, u1, half, eaves, ridge) => {
      for (const v of [-1, 1]) {
        const q = [at(u0, v * half, eaves), at(u1, v * half, eaves), at(u1, 0, ridge), at(u0, 0, ridge)], under = q.map(([a, b, c]) => [a, b, c - 0.18]);
        P.flat(v < 0 ? q : [...q].reverse(), tiles, ROOF);
        P.flat(v < 0 ? under.reverse() : under, beams);
        P.beam(at(u0, v * half, eaves - 0.09), at(u0, 0, ridge - 0.09), 0.13, beams);
      }
    };
    // A gable at u, to the front (way 1) or to the back (-1).
    const gable = (u, way, half, z0, up) => P.flat([at(u, way * half, z0), at(u, -way * half, z0), at(u, 0, z0 + up)], white, PLASTER);
    // The nave behind its porch, the lower choir, and the foot of stone under all of it.
    box((IN + E) / 2, 0, low, E - IN, 2 * H, top - low, white, PLASTER);
    box(7, 0, low, 5, 7, z + 4.4 - low, white, PLASTER);
    box(0, 0, low, 19.2, 2 * H + 0.2, sill - low, rubble, STONE);
    arches([B, H], [B, -H], 3, top);
    arches([B, -H], [IN, -H], 1, top);
    arches([IN, H], [B, H], 1, top);
    gable(B, 1, H, top, 1.75);
    gable(E, -1, H, top, 1.75);
    gable(9.5, -1, 3.5, z + 4.4, 1.2);
    roof(B - 1.3, E + 0.3, H + 1.1, top - 0.35, top + 2);
    roof(E, 9.9, 4, z + 4.2, z + 5.8);
    for (const v of [-2.6, 0, 2.6]) {
      const pane = (h, z0, z1, out, c) => P.flat([at(B - out, v + h, z0), at(B - out, v - h, z0), at(B - out, v - h, z1), at(B - out, v + h, z1)], c);
      pane(1.1, z + 3.95, z + 5.9, 0.03, hex('#6e5a49'));
      pane(0.55, z + 4.15, z + 5.7, 0.05, hex('#c3ae8f'));
    }
    P.beam(at(B - 1, 0, top + 2), at(B - 1, 0, top + 3.1), 0.05, DARK);
    P.beam(at(B - 1, -0.35, top + 2.75), at(B - 1, 0.35, top + 2.75), 0.05, DARK);
    // The side chapel and the tower.
    box(3.7, 6.3, low, 8, 4.3, z + 3.5 - low, rubble, STONE, tiles);
    box(0.9, 5.7, low, 2.4, 2.4, z + 11 - low, rubble, STONE);
    box(0.9, 5.7, z + 11, 2.9, 2.9, 0.2, beams);
    const [tx, ty] = at(0.9, 5.7);
    P.cone(tx, ty, z + 11.2, z + 12, 2, 4, tiles, ang + Math.PI / 4, ROOF);
    if (!F) return;
    const open = (u, v, up, a, w, h, o) => F.open(...at(u, v, z + up), [Math.cos(ang + a), Math.sin(ang + a)], w, h, { frame: beams, wall: white, deep: 0.2, ...o });
    open(IN, 0, 0.35, -Math.PI / 2, 1.5, 2.5, { what: 'boarded', leaf: hex('#4d3626') });
    for (const v of [-2.6, 2.6]) open(IN, v, 1.3, -Math.PI / 2, 0.8, 0.9, { what: 'bars' });
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 2, [c, d] = [Math.cos(a), Math.sin(a)];
      open(0.9 + d * 1.2, 5.7 - c * 1.2, 8.6, a, 1, 1.7, { what: 'louvre', wall: rubble, deep: 0.4, round: 'sandstone', band: 0.15 });
    }
  },
  // The monument to the cyclist, of bronze on a block of granite: one rider up with an arm in the air, one fallen behind.
  cyclist({ P }, l) {
    const { x, y, ang } = l, at = place(l), z = l.rise(x, y), stone = hex('#a5a49e'), bronze = hex('#4a4a44');
    for (let k = 0; k < 3; k++) P.box(x, y, z - 1 + 0.18 * k, 6.2 - k, 6.2 - k, 1.18, ang, stone, stone, STONE);
    P.box(x, y, z + 0.5, 1.5, 1.5, 0.6, ang, stone, stone, STONE);
    P.box(x, y, z + 1, 2.3, 2.3, 2, ang, stone, stone, STONE);
    const top = z + 3, line = (a, b, r) => P.beam(at(...a.slice(0, 2), top + a[2]), at(...b.slice(0, 2), top + b[2]), r, bronze);
    const wheel = (v, up) => {
      const on = k => [0, v + 0.34 * Math.cos((k / 5) * Math.PI), up + 0.34 * Math.sin((k / 5) * Math.PI)];
      for (let k = 0; k < 10; k++) line(on(k), on(k + 1), 0.025);
    };
    wheel(0.8, 0.5); wheel(-0.2, 0.36);
    // His bicycle, legs, back, head, one hand on the bars and the other up.
    for (const [a, b, r] of [
      [[0, 0.8, 0.5], [0, 0.6, 1.05], 0.03], [[0, 0.6, 1], [0, 0.1, 0.95], 0.03], [[0, 0.1, 0.95], [0, -0.2, 0.36], 0.03], [[0, 0.1, 0.95], [0, 0.25, 0.4], 0.03],
      [[0.1, 0.25, 0.4], [0.1, 0.45, 0.85], 0.08], [[0.1, 0.45, 0.85], [0, 0.05, 1.15], 0.09], [[0, 0.05, 1.1], [0, 0.3, 1.75], 0.16], [[0, 0.33, 1.8], [0, 0.38, 2.05], 0.11],
      [[0.15, 0.3, 1.65], [0.1, 0.65, 1.15], 0.05], [[-0.15, 0.3, 1.7], [-0.15, 0.4, 2.6], 0.05],
      [[0, -0.45, 0.25], [0, -0.85, 0.6], 0.17], [[0, -0.85, 0.65], [0, -0.95, 0.85], 0.1], [[0.1, -0.45, 0.2], [0.35, -0.95, 0.1], 0.08],
    ]) line(a, b, r);
  },
  // The passage under the Rijksmuseum: three aisles of vaults on pillars of stone, the road in the middle one, with windows on the courts.
  passage({ P, F }, l) {
    const { ang } = l, at = place(l), [A, B] = [-62.9, 6.5], W = 8.6, H = 8.6, FOOT = 4.1, N = 11, stone = hex('#c9c1b1'), vault = hex('#c6a67c'), rib = hex('#e0d6c2');
    const z = l.rise(l.x, l.y), AISLES = [[0, 3.9], [-6.45, 1.95], [6.45, 1.95]], STEPS = 8; // [its middle, half its width], m
    const arc = (v, r, k) => { const a = Math.PI * (k / STEPS); return [v + r * Math.cos(a), z + FOOT + r * Math.sin(a)]; };
    // From u0 to u1, seen from below.
    const under = (u0, u1, [v, h], [w, g], c, of = 0) => P.flat([at(u0, v, h), at(u0, w, g), at(u1, w, g), at(u1, v, h)], c, of);
    for (const [v, r] of AISLES) for (let k = 0; k < STEPS; k++) {
      under(A, B, arc(v, r, k), arc(v, r, k + 1), vault, BRICK);
      if (F) for (let n = 0; n <= N; n++) { const u = A + 0.4 + ((B - A - 0.8) * n) / N; under(u - 0.3, u + 0.3, arc(v, r - 0.1, k), arc(v, r - 0.1, k + 1), rib); }
      // Both its ends, of stone over the arch.
      for (const [u, e] of [[A - 0.05, -1], [B + 0.05, 1]]) {
        const [p, q] = e > 0 ? [k + 1, k] : [k, k + 1], [pv, pz] = arc(v, r, p), [qv, qz] = arc(v, r, q);
        P.flat([at(u, pv, pz), at(u, qv, qz), at(u, qv, z + H), at(u, pv, z + H)], stone, STONE);
      }
    }
    for (const v of [-4.2, 4.2]) {
      const e = Math.sign(v), edge = [[A, e * W], [A, e * 1.4], [B, e * 1.4], [B, e * W]].map(([u, w]) => at(u, w, z + 0.07));
      P.flat(e > 0 ? edge.reverse() : edge, hex('#a98a78'), MAT.clinkers); // the floor beside the road
      P.box(...at((A + B) / 2, v, z + FOOT - 0.05), B - A, 0.62, 0.06, ang, stone, stone, 0, true);
      for (const u of [A, B]) P.box(...at(u, v, z + FOOT), 0.14, 0.62, H - FOOT, ang, stone, stone, STONE);
      for (let n = 0; n <= N; n++) {
        const [x, y] = at(A + 0.4 + ((B - A - 0.8) * n) / N, v);
        P.cyl(x, y, z - 0.3, z + 0.7, 0.5, 0.45, 8, stone, null);
        P.cyl(x, y, z + 0.7, z + FOOT - 0.5, 0.34, 0.32, 8, stone, null);
        P.cyl(x, y, z + FOOT - 0.5, z + FOOT, 0.32, 0.5, 8, rib, null);
      }
    }
    if (!F) return;
    const turned = a => [Math.cos(ang + a), Math.sin(ang + a)];
    const open = (u, v, up, a, w, h, o) => F.open(...at(u, v, z + up), turned(a), w, h,
      { what: 'arch', frame: hex('#3c4a46'), wall: stone, deep: 0.3, round: 'sandstone', band: 0.3, ...o });
    for (let n = 0; n < N; n++) {
      const u = A + 0.4 + ((B - A - 0.8) * (n + 0.5)) / N;
      F.cyl(...at(u, 0, 0).slice(0, 2), z + 5.9, z + 6.2, 0.35, 0.3, 8, hex('#f2dfae'), DARK, { of: 'lamp' });
      F.box(...at(u, 0, z + 6.2), 0.05, 0.05, 1.8, ang, DARK);
      // On the courts on both sides, in and out.
      if (u > -47 && u < -5) for (const e of [-1, 1]) {
        open(u, e * (W - 0.02), 0.5, e > 0 ? 0 : Math.PI, 3.2, 5);
        open(u, e * 9.98, 0.5, e > 0 ? Math.PI : 0, 3.2, 5);
      }
    }
    // The three tall windows of the hall over its north end.
    for (const v of [-3.4, 0, 3.4]) open(B - 0.05, v, 11, Math.PI / 2, 2.4, v ? 6.5 : 8);
  },
  // A cross of iron lattice, 31 m high.
  cross({ P }, l) {
    const at = place(l), { z0 } = l, c = hex('#8b9094'), H = 31, r = 1.1, beam = (a, b, t) => P.beam(a, b, t, c);
    for (const u of [-r, r]) for (const v of [-r, r]) beam(at(u, v, z0), at(u, v, z0 + H), 0.13);
    for (const z of [z0 + 21, z0 + 23.2]) for (const v of [-r, r]) beam(at(-9, v, z), at(9, v, z), 0.13);
    for (let k = 0; k < 14; k++) { const [a, b] = [z0 + k * 2.2, z0 + (k + 1) * 2.2], s = k % 2 ? 1 : -1; for (const v of [-r, r]) beam(at(-r * s, v, a), at(r * s, v, b), 0.07);
      for (const u of [-r, r]) beam(at(u, -r * s, a), at(u, r * s, b), 0.07); }
    for (let k = 0; k < 8; k++) { const a = -9 + k * 2.25, up = k % 2; for (const v of [-r, r]) beam(at(a, v, z0 + (up ? 23.2 : 21)), at(a + 2.25, v, z0 + (up ? 21 : 23.2)),
      0.07); }
  },
};
