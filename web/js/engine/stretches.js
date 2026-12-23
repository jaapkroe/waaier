// What stretches of our routes' roads have that the map does not say, and
// the rules of their country (looks.js's LANDS) do not either: the lines, the
// rail beside it, the red lanes, the banks of a sunken road, bare land. As photos and
// videos of them show; the metres to some 50.
const WHITE = '#dcdcd4', WORN = '#bdbcb2', YELLOW = '#d2a13d', END = Infinity;
const STEEL = '#8f918c', LOGS = '#6b563f';
const every = (on, all, more) => ({ dash: [on, all], ...more });
const NONE = { mid: null, edge: null }, RED = { red: true, mid: null, edge: null };

// Of a route's id: [from, to, what], in m along it, the later over the
// earlier. what, each only where it says so:
//   mid   the line down the middle, as LANDS has one, or null: none
//   edge  the lines along the edges, {c, dash, in: m in from the asphalt's edge, side: -1 only left, 1 only right}, or null;
//         both in the country's colour where they have no c
//   rail  what stands where the land falls away, {of: 'beam', 'double' (two of them), 'tubes', 'bars' (three round ones), 'logs' or
//         'wall' or 'stones' (guard stones in a row), c: its colour, side: -1, 1 or 0, both: there also where it does not fall}, or {}: nothing
//   posts a post each side, {c: its colour, band: that of the bands round it, high, every, m, wire: whether wires run along them}
//   roof  what hangs over it, {of: 'gallery' (concrete on columns) or 'rock' (half a tunnel), side: -1 or 1, where the cliff is}
//   kerb  false: no kerb and pavement, though houses stand there
//   path  the asphalt of the path beside it, where the map or its country has another
//   red   a red lane for cyclists down each side, a broken white line along it
//   banks how high the land stands over a sunken road, left and right, m: earth, or what it was cut into (cut)
//   cut   of what the slopes it was cut into are, where its region (looks.js) has another
//   open  no trees beside it, though the map has a wood there: -1 left, 1 right, 0 on both sides
//   bare  what the bare land round the route is of, where its region (looks.js) has another; of all of it
export const STRETCHES = {
  alpe: [[0, END, { edge: every(3, 6.5) }]],
  angliru: [[0, END, { edge: null, cut: { wall: 0.05, rock: 0.9 } }], [11800, END, { open: 0 }]],
  azami: [[0, END, { rail: { of: 'bars', c: '#4c443d' } }], ...[[1500, 3900], [5200, 7400], [9200, 10800]].map(([a, b]) => [a, b, { mid: every(5, 10, { c: WHITE }) }])],
  arenberg: [[80, 2360, { path: '#7d7873' }]],
  ballon: [[0, END, { edge: null }]],
  bled: [[0, END, { edge: null, rail: { of: 'logs', c: '#4a4036' } }]],
  calobra: [[0, END, { mid: null, rail: { of: 'logs', c: LOGS } }]],
  cauberg: [[300, 1080, RED], [550, 850, { banks: [0, 4] }]],
  chapman: [[6490, 6640, { roof: { of: 'gallery', side: -1 }, rail: {} }], [6640, 6890, { roof: { of: 'rock', side: -1 }, rail: {} }]],
  chinesa: [[2000, END, { mid: { c: YELLOW }, edge: null }]],
  crown: [[0, 2500, { rail: { of: 'logs', c: '#8a7355' } }]],
  furka: [[300, 2000, { rail: { of: 'stones' } }]],
  glockner: [[5500, 13000, { rail: { of: 'stones' } }], [13343, END, { rail: { of: 'beam', c: '#6f93b4' } }]],
  hawkhill: [[0, 2700, NONE]],
  japancup: [
    [1300, 2800, { rail: { of: 'beam', c: '#56765c', side: -1 }, banks: [0, 2.6], cut: { wall: 1, rock: 0 } }],
    [0, END, { mid: every(5, 10, { c: WORN }), edge: { c: WORN } }]],
  kigali: [[2980, 3380, { ...NONE, kerb: false }]],
  kitzhorn: [
    [0, END, { ...NONE, rail: { of: 'beam', c: STEEL }, cut: { wall: 0, rock: 0.15 } }],
    [3800, 7000, { rail: {}, posts: { c: '#7d6a50', high: 1.15, every: 5, wire: true } }]],
  kwaremont: [[1150, 1350, { banks: [1.8, 1.8] }], [2200, 2400, { banks: [1.8, 1.8] }], [5950, 6350, { open: 0 }]],
  lavaux: [[4260, 8880, { ...NONE, rail: { of: 'wall', side: 0 }, cut: { wall: 1, rock: 0 } }]],
  montroyal: [[1640, 1720, { banks: [7, 7], cut: { wall: 0, rock: 1 } }]],
  mosel: [[300, 12000, { rail: { of: 'beam', c: STEEL, side: -1 } }]],
  mook: [[6700, 8700, RED], [6650, 7000, { banks: [5.5, 5.5] }], [14300, 16200, RED]],
  nk2026: [[1900, 2300, { banks: [5, 5] }], [1970, 2040, { banks: [5, 0] }], [3810, 4640, RED], [5000, 5700, { ...NONE, banks: [5, 5] }]],
  posbank: [[800, 2700, RED], [2950, 4900, RED]],
  schauinsland: [[0, END, { rail: { of: 'double', c: STEEL }, cut: { wall: 0, rock: 0.6 } }]],
  stelvio: [[0, END, { mid: null }]],
  strade: [[0, END, { bare: 'grass', cut: { wall: 0, rock: 0 }, rail: {}, kerb: false }]],
  ventoux: [[0, END, { mid: null, edge: every(3, 6.5) }], [15500, END, { cut: { wall: 0.1, rock: 0.9 }, posts: { c: '#d3ae33', band: '#26262a', high: 2.4, every: 40 } }]],
  vrsic: [[0, END, { edge: every(3, 9) }], [4400, 4700, { rail: { of: 'logs', c: '#6a4a38', side: -1 } }], [8500, END, NONE]],
  willunga: [[0, 3000, { mid: {}, edge: every(3, 9) }]],
  zeeland: [[840, 2570, { mid: null, edge: every(3, 12, { in: 1.5 }) }], [7320, 8710, { mid: null, edge: every(3, 12, { in: 1.5 }) }]],
  zevenheuvelen: [[0, END, { path: '#9e9a97' }], [1200, 4700, { mid: {}, edge: every(3, 6) }], [5700, 6300, RED]],
};

// All of what d m along the route has: an object, the same one all along a stretch.
const made = new Map();
export function stretchAt(id, d) {
  const all = STRETCHES[id] || [], key = `${id}:${all.map(([a, b]) => (d >= a && d < b ? 1 : 0)).join('')}`;
  if (!made.has(key)) made.set(key, Object.freeze(Object.assign({}, ...all.filter(([a, b]) => d >= a && d < b).map(s => s[2]))));
  return made.get(key);
}
