// What stretches of road have that the map does not say, and the rules of
// their country (looks.js's LANDS) do not either: the lines, the rail beside
// it, the red lanes, the banks of a sunken road, bare land. As photos and
// videos of them show; the places to some 50 m. By place on earth, so that
// every route that rides there has it, ours or a rider's own.
const WHITE = '#dcdcd4', WORN = '#bdbcb2', YELLOW = '#d2a13d';
const STEEL = '#8f918c', LOGS = '#6b563f';
const every = (on, all, more) => ({ dash: [on, all], ...more });
const VELODROME = { track: -1, surface: '', kerb: false, rail: {}, open: 0 };
const NONE = { mid: null, edge: null }, RED = { red: true, mid: null, edge: null };

// By area, each a list, the later over the earlier. Where:
//   at, r           our road within r m of a place [lat, lon]: what a whole mountain has
//   from, to, via   our road along a line from one place to another, over those of via where it bends away from straight; left and
//                   right are of who rides it that way (node routes/stretch.mjs <id> <from> <to> gives the line, by the metres of a route)
// has: what it has there, each only where it says so:
//   mid   the line down the middle, as LANDS has one, or null: none
//   edge  the lines along the edges, {c, dash, in: m in from the asphalt's edge, side: -1 only left, 1 only right}, or null;
//         both in the country's colour where they have no c
//   rail  what stands where the land falls away, {of: 'beam', 'double' (two of them), 'tubes', 'bars' (three round ones), 'logs' or
//         'wall', 'stones' (guard stones in a row) or 'barrier' (of concrete), c: its colour, side: -1, 1 or 0, both: there also where it does not fall}, or {}: nothing
//   posts a post each side, {c: its colour, band: that of the bands round it, high, every, m, wire: whether wires run along them}
//   roof  what hangs over it, {of: 'gallery' (concrete on columns) or 'rock' (half a tunnel), side: -1 or 1, where the cliff is}
//   kerb  false: no kerb and pavement, though houses stand there
//   path  the asphalt of the path beside it, or of ours where we ride one, where its country has another
//   surface what our road is of, where the map does not know it or is wrong: one of SURFACES (world/classes.js), or '': asphalt
//   paving what its setts are instead: 'slabs', as wide as the street
//   red   a red lane for cyclists down each side, a broken white line along it
//   banks how high the land stands over a sunken road, left and right, m: earth, or what it was cut into (cut)
//   dike  how high a dike along it stands over it, left and right, m: with a slope of grass on each side
//   cut   of what the slopes it was cut into are, where its region (looks.js) has another
//   rows  trees in a row on both sides, also in a town: [their kinds and shares, m apart]
//   open  no trees beside it, though the map has a wood there: -1 left, 1 right, 0 on both sides
//   track ours is the track of a velodrome: -1 where its middle lies left of it, 1 right (world/track.js)
//   lamps whether there are lamps along it out of a town too
//   bare  what the bare land round the route is of, where its region (looks.js) has another; of all the land of who rides there
export const STRETCHES = {
  alpe: [{ at: [45.078, 6.053], r: 2200, has: { edge: every(3, 6.5) } }],
  amstel: [
    { from: [50.85706, 5.81273], to: [50.85876, 5.79601], has: { edge: null }, via: [[50.85785, 5.80631]] },
    { from: [50.86826, 5.78663], to: [50.86389, 5.7798], has: RED, via: [[50.86876, 5.78419], [50.86869, 5.78354], [50.86605, 5.78281]] },
    { from: [50.8608, 5.77366], to: [50.86046, 5.76783], has: { edge: null }, via: [[50.86063, 5.77342], [50.86049, 5.77245]] },
    { from: [50.84803, 5.76743], to: [50.84545, 5.77371], has: { mid: null, edge: every(1, 3, { in: 1.2 }) }, via: [
      [50.84777, 5.768], [50.84781, 5.76855], [50.84799, 5.76883], [50.84849, 5.76895], [50.84882, 5.77023], [50.84843, 5.77042], [50.8479, 5.76973],
      [50.84693, 5.76987], [50.84626, 5.77201]] },
    { from: [50.84545, 5.77371], to: [50.84308, 5.78988], has: RED, via: [[50.84488, 5.7761], [50.84398, 5.78265], [50.84384, 5.78506]] },
    { from: [50.84436, 5.78], to: [50.84395, 5.78307], has: { banks: [2.5, 3] } },
    { from: [50.85309, 5.81306], to: [50.84796, 5.81779], has: { mid: { double: true }, edge: every(3, 6) }, via: [
      [50.85145, 5.81452], [50.84933, 5.81513], [50.84796, 5.81756]] },
    { from: [50.86241, 5.8293], to: [50.85814, 5.82178], has: RED, via: [[50.8613, 5.82555], [50.86123, 5.82428], [50.86103, 5.82366]] },
    { from: [50.86149, 5.82607], to: [50.86007, 5.82294], has: { banks: [0, 4] }, via: [[50.8613, 5.82555], [50.86109, 5.82377]] },
    { from: [50.84775, 5.76644], to: [50.84876, 5.7697], has: { banks: [1.5, 4] }, via: [
      [50.84806, 5.76729], [50.84777, 5.768], [50.84781, 5.76855], [50.84799, 5.76883], [50.84843, 5.76886]] },
    { from: [50.85336, 5.82257], to: [50.85706, 5.82636], has: { banks: [3, 4] }, via: [[50.8544, 5.82434], [50.85656, 5.82575]] },
  ],
  amsterdam: [
    { from: [52.33289, 4.90479], to: [52.30731, 4.90823], has: { mid: null, edge: every(1, 6, { in: 0.6 }) }, via: [
      [52.33279, 4.90318], [52.33296, 4.90115], [52.3324, 4.89952], [52.33186, 4.89941], [52.33073, 4.89984], [52.32984, 4.89967], [52.32917, 4.89926],
      [52.32779, 4.89789], [52.32465, 4.89609], [52.32385, 4.89592], [52.32291, 4.89638], [52.32197, 4.89834], [52.3219, 4.9008], [52.32165, 4.90252],
      [52.32049, 4.90548], [52.31946, 4.90891], [52.31865, 4.91025], [52.31774, 4.90972], [52.31719, 4.90876], [52.3165, 4.90671], [52.3158, 4.90606],
      [52.31397, 4.90673], [52.31207, 4.90583], [52.31065, 4.9058], [52.30912, 4.90665], [52.30791, 4.90792]] },
    { from: [52.3004, 4.8983], to: [52.32365, 4.89459], has: { mid: null, edge: every(1.5, 4, { in: 1.2 }) }, via: [
      [52.30161, 4.89981], [52.3023, 4.90116], [52.3046, 4.90468], [52.30585, 4.90636], [52.30663, 4.90709], [52.30751, 4.90713], [52.30936, 4.90534],
      [52.31055, 4.90468], [52.31181, 4.90456], [52.31406, 4.90549], [52.31606, 4.90476], [52.31678, 4.90531], [52.3178, 4.90806], [52.31845, 4.90848],
      [52.31876, 4.90822], [52.31914, 4.9074], [52.32, 4.90433], [52.32085, 4.90208], [52.32119, 4.89816], [52.32154, 4.89666], [52.32247, 4.89527]] },
  ],
  riosa: [
    { at: [43.237, -5.912], r: 2700, has: { edge: null, cut: { wall: 0.05, rock: 0.9 } } },
    { at: [43.2269, -5.9412], r: 408, has: { open: 0 } },
  ],
  antigua: [
    { at: [14.5565, -90.7325], r: 520, has: { surface: 'paving_stones' } },
    { from: [14.54857, -90.73017], to: [14.55243, -90.73028], has: { surface: 'paving_stones' } },
  ],
  bariloche: [{ at: [-41.07, -71.525], r: 6000, has: { mid: every(4.5, 12, { c: YELLOW }), edge: null, kerb: false, rows: [{ pine: 0.5, spruce: 0.3, cypress: 0.2 }, 8] } }],
  bealach: [
    { at: [57.4035, -5.603], r: 2000, has: NONE },
    { at: [57.425, -5.715], r: 6250, has: { ...NONE, rail: { of: 'beam', c: STEEL } } },
    { at: [57.4165, -5.7005], r: 1500, has: { edge: { c: WHITE } } },
  ],
  bollenstreek: [
    { at: [52.3258, 4.4975], r: 4300, has: { path: '#9e9a97' } },
    { from: [52.28707, 4.56113], to: [52.27106, 4.54335], has: RED, via: [
      [52.28668, 4.56031], [52.28608, 4.55868], [52.28493, 4.55727], [52.28417, 4.55546], [52.28369, 4.55481], [52.28322, 4.55437], [52.28201, 4.5538],
      [52.27931, 4.55178], [52.2783, 4.55032], [52.27751, 4.54963], [52.27642, 4.54895], [52.27579, 4.54792]] },
  ],
  boxmeer: [
    { from: [51.64877, 5.94505], to: [51.64737, 5.94065], has: { red: true, edge: null }, via: [[51.64842, 5.94392], [51.64834, 5.94366]] },
  ],
  reis: [
    { at: [39.838, 2.806], r: 1700, has: { mid: null } },
    { at: [39.8345, 2.8047], r: 200, has: { rail: { of: 'logs', c: LOGS } } },
  ],
  capetown: [
    { from: [-34.08679, 18.35567], to: [-34.08793, 18.35592], has: { roof: { of: 'gallery', side: -1 }, rail: {} }, via: [[-34.08727, 18.35616]] },
    { from: [-34.08793, 18.35592], to: [-34.08915, 18.35384], has: { roof: { of: 'rock', side: -1 }, rail: {} }, via: [
      [-34.0883, 18.35581], [-34.08855, 18.35551]] },
  ],
  depanne: [
    { at: [51.0316, 2.6083], r: 400, has: { rows: [{ poplar: 1 }, 9] } },
    { at: [51.0534, 2.5938], r: 400, has: { rows: [{ poplar: 1 }, 9] } },
  ],
  drenthe: [{ at: [52.79, 6.56], r: 6000, has: { path: '#9e9a97' } }],
  edelweiss: [
    { from: [47.14141, 12.81159], to: [47.11805, 12.8282], has: { rail: { of: 'stones' } }, via: [
      [47.1408, 12.8108], [47.13827, 12.8088], [47.13716, 12.80825], [47.13591, 12.80808], [47.13357, 12.80728], [47.13345, 12.80744], [47.13352, 12.80766],
      [47.13417, 12.80812], [47.13471, 12.80882], [47.13513, 12.80902], [47.13514, 12.80933], [47.13431, 12.80892], [47.13333, 12.80875], [47.13225, 12.80781],
      [47.13137, 12.80755], [47.1309, 12.80718], [47.13028, 12.80709], [47.12761, 12.80769], [47.12547, 12.80786], [47.12469, 12.80847], [47.12373, 12.8082],
      [47.12372, 12.80852], [47.1241, 12.80885], [47.12505, 12.80883], [47.12499, 12.80915], [47.12412, 12.80945], [47.12318, 12.80875], [47.12267, 12.8089],
      [47.12198, 12.80951], [47.12191, 12.81001], [47.12211, 12.81042], [47.12246, 12.81048], [47.12321, 12.81007], [47.12388, 12.81071], [47.12489, 12.81125],
      [47.12691, 12.81093], [47.12857, 12.81192], [47.12895, 12.81264], [47.12893, 12.813], [47.12831, 12.81241], [47.12795, 12.81236], [47.12738, 12.81271],
      [47.12676, 12.81272], [47.12531, 12.81351], [47.12755, 12.81413], [47.1288, 12.81515], [47.12887, 12.81548], [47.12797, 12.81509], [47.12608, 12.81592],
      [47.12582, 12.81628], [47.12545, 12.81804], [47.12488, 12.81921], [47.12397, 12.81973], [47.12151, 12.82034], [47.12128, 12.82088], [47.12129, 12.82128],
      [47.12185, 12.82229], [47.12181, 12.82291], [47.12151, 12.82317], [47.12045, 12.82304], [47.12042, 12.82338], [47.12081, 12.82387], [47.12058, 12.82421],
      [47.11981, 12.82454], [47.11884, 12.82453], [47.11884, 12.82476], [47.11958, 12.82517], [47.11992, 12.82569], [47.11888, 12.82533], [47.11857, 12.82577],
      [47.11862, 12.8264], [47.11897, 12.82678], [47.11975, 12.82701], [47.11977, 12.82723]] },
    { at: [47.1212, 12.8308], r: 295, has: { rail: { of: 'beam', c: '#6f93b4' } } },
  ],
  farellones: [{ at: [-33.361, -70.4], r: 12000, has: { edge: null } }],
  freiburg: [{ at: [47.935, 7.877], r: 3600, has: { rail: { of: 'double', c: STEEL }, cut: { wall: 0, rock: 0.6 } } }],
  fuji: [
    { from: [35.36529, 138.91801], to: [35.37174, 138.9474], has: { mid: every(5, 10, { c: WHITE }) }, via: [
      [35.36265, 138.92574], [35.36225, 138.92721], [35.36185, 138.92969], [35.36195, 138.92997], [35.36295, 138.93089], [35.36349, 138.93163], [35.36655, 138.93708],
      [35.3692, 138.94125], [35.36992, 138.94374], [35.37096, 138.94554]] },
    { at: [35.4115, 138.915], r: 1750, has: { mid: every(5, 10, { c: WHITE }) } },
    { from: [35.38023, 138.85863], to: [35.37162, 138.86018], has: { mid: every(5, 10, { c: WHITE }) }, via: [
      [35.37853, 138.85836], [35.37647, 138.85846], [35.37525, 138.8588], [35.37369, 138.86008]] },
  ],
  groesbeek: [
    { from: [51.83357, 5.90495], to: [51.83423, 5.90853], has: { banks: [5, 5] }, via: [[51.83436, 5.90432], [51.83401, 5.90701]] },
    { from: [51.83411, 5.90445], to: [51.83428, 5.90485], has: { banks: [5, 0] }, via: [[51.83436, 5.90432]] },
    { from: [51.82586, 5.92245], to: [51.82475, 5.91496], has: { ...NONE, banks: [5, 5] }, via: [
      [51.82664, 5.92254], [51.82635, 5.92149], [51.82668, 5.92005], [51.82534, 5.91752]] },
    { from: [51.82263, 5.92234], to: [51.82615, 5.92756], has: { ...RED, path: '#9e9a97' }, via: [
      [51.82258, 5.92319], [51.82283, 5.92474], [51.8231, 5.92547], [51.82405, 5.92629]] },
    { from: [51.81782, 5.92205], to: [51.78464, 5.93191], has: { mid: {}, edge: every(3, 6), path: '#9e9a97' }, via: [
      [51.81598, 5.92253], [51.81549, 5.92236], [51.81518, 5.92288], [51.8144, 5.92322], [51.81303, 5.9235], [51.81073, 5.92463], [51.79801, 5.92949],
      [51.79347, 5.93009], [51.79317, 5.9304], [51.7922, 5.93297], [51.78889, 5.93277], [51.78851, 5.93242], [51.78678, 5.93173], [51.78528, 5.93171]] },
    { from: [51.77598, 5.93258], to: [51.77076, 5.93307], has: RED, via: [[51.77384, 5.933], [51.77207, 5.93281]] },
    { from: [51.7618, 5.941], to: [51.73831, 5.95497], has: RED, via: [
      [51.75888, 5.9429], [51.75844, 5.94298], [51.7542, 5.93694], [51.75385, 5.93687], [51.75364, 5.93712], [51.7526, 5.94034], [51.74961, 5.95009],
      [51.74877, 5.95215], [51.74819, 5.95305], [51.74775, 5.95317], [51.74691, 5.9527], [51.74557, 5.95245], [51.74252, 5.95224], [51.74208, 5.95242],
      [51.74157, 5.953], [51.74096, 5.95304], [51.7392, 5.95475]] },
    { from: [51.73809, 5.95506], to: [51.74092, 5.95308], has: { banks: [5.5, 5.5] }, via: [[51.73925, 5.95471]] },
    { from: [51.76427, 5.90686], to: [51.75342, 5.88566], has: RED, via: [[51.76234, 5.90379], [51.75869, 5.89536], [51.75465, 5.88756]] },
    { from: [51.75602, 5.89011], to: [51.75802, 5.89403], has: { banks: [3, 2] } },
    { from: [51.76471, 5.90694], to: [51.80935, 5.87925], has: { path: '#b0a797' }, via: [
      [51.76578, 5.90539], [51.77197, 5.89977], [51.78279, 5.88806], [51.78534, 5.88723], [51.79532, 5.88747], [51.79705, 5.88595], [51.80153, 5.88109]] },
  ],
  hafeet: [
    { at: [24.1255, 55.745], r: 1900, has: { mid: every(3, 12, { c: WHITE }), edge: { c: WHITE } } },
    // From the foot of the mountain up: barriers and lamps on both sides.
    { at: [24.085, 55.766], r: 3150, has: { rail: { of: 'barrier', c: '#f2efe7', side: 0 }, lamps: true } },
  ],
  heuvelland: [
    { from: [50.81882, 5.89139], to: [50.81565, 5.89149], has: RED, via: [[50.81691, 5.89018], [50.81657, 5.89035]] },
    { from: [50.83385, 5.8937], to: [50.84383, 5.8847], has: { red: true, edge: null }, via: [
      [50.83809, 5.89031], [50.8393, 5.88887], [50.83961, 5.88862], [50.84141, 5.88731], [50.84286, 5.88543]] },
    { from: [50.85102, 5.88033], to: [50.85185, 5.8724], has: { edge: null }, via: [
      [50.85196, 5.87827], [50.8522, 5.87706], [50.85232, 5.87451]] },
    { from: [50.8189, 5.85534], to: [50.83282, 5.83634], has: NONE, via: [
      [50.82194, 5.85204], [50.82653, 5.84878], [50.82732, 5.84854], [50.82777, 5.847], [50.8293, 5.84333], [50.83038, 5.83882], [50.83132, 5.83731]] },
    { from: [50.83917, 5.83174], to: [50.84162, 5.8279], has: NONE, via: [[50.83977, 5.83032], [50.84095, 5.829]] },
    { from: [50.85432, 5.85554], to: [50.85189, 5.87242], has: RED, via: [
      [50.85238, 5.85906], [50.85218, 5.86145], [50.85174, 5.86316], [50.85153, 5.86526], [50.85078, 5.86784], [50.85082, 5.86868], [50.85134, 5.87001]] },
    { from: [50.81213, 5.90126], to: [50.81125, 5.906], has: { banks: [2.5, 2.5] }, via: [[50.81196, 5.90308]] },
    { from: [50.8204, 5.9399], to: [50.82241, 5.93737], has: { banks: [2, 2] }, via: [[50.82107, 5.93921], [50.82182, 5.93762]] },
  ],
  kigali2025: [
    { from: [-1.9641, 30.05611], to: [-1.9661, 30.0588], has: { ...NONE, kerb: false }, via: [[-1.96467, 30.05734], [-1.96542, 30.05763], [-1.96583, 30.05798]] },
  ],
  // The Koppenberg: no pavement before the houses at its foot, and then down between two banks with trees on them.
  koppenberg: [
    { from: [50.81307, 3.57156], to: [50.81225, 3.57408], has: { kerb: false } },
    { from: [50.81209, 3.57467], to: [50.8118, 3.5757], has: { banks: [2.5, 2.5] } },
    { from: [50.8118, 3.5757], to: [50.81147, 3.57682], has: { banks: [1.8, 1.4] } },
  ],
  kotor: [{ at: [42.401, 18.776], r: 1650, has: { ...NONE, rail: { of: 'wall' } } }, { at: [42.4125, 18.7905], r: 1300, has: { ...NONE, rail: { of: 'wall' } } }],
  kwaremont: [
    { from: [50.78062, 3.5257], to: [50.77886, 3.52545], has: { banks: [1.8, 1.8] }, via: [[50.7799, 3.5258]] },
    { from: [50.77169, 3.52846], to: [50.77013, 3.5298], has: { banks: [1.8, 1.8] } },
    { from: [50.7825, 3.54402], to: [50.78221, 3.54894], has: { open: 0 }, via: [
      [50.78265, 3.54405], [50.78272, 3.54474], [50.78211, 3.54801], [50.78207, 3.54899]] },
  ],
  maras: [{ at: [-13.333, -72.183], r: 2700, has: { surface: 'unpaved' } }],
  // The planes of the Paseo del Prado and Recoletos.
  madrid: [
    { at: [40.4125, -3.6932], r: 700, has: { rows: [{ broad: 1 }, 9] } },
    { at: [40.4235, -3.6915], r: 500, has: { rows: [{ broad: 1 }, 9] } },
  ],
  marin: [
    // The Headlands' own roads have the lines of a larger one (marin #15474 #17854 #20235).
    { at: [37.83, -122.503], r: 2500, has: { mid: { double: true }, edge: {} } },
    { from: [37.80675, -122.47562], to: [37.82959, -122.47985], has: NONE, via: [
      [37.80659, -122.47545], [37.80647, -122.47557], [37.80738, -122.47649], [37.80759, -122.47638], [37.80876, -122.47722], [37.80954, -122.4775]] },
  ],
  mclaren: [
    { from: [-35.27479, 138.55956], to: [-35.29164, 138.57966], has: { mid: {}, edge: every(3, 9) }, via: [
      [-35.27584, 138.56139], [-35.27691, 138.56196], [-35.27761, 138.56264], [-35.27857, 138.56286], [-35.27997, 138.56359], [-35.28103, 138.56382],
      [-35.28173, 138.56432], [-35.28182, 138.56539], [-35.28216, 138.56603], [-35.2822, 138.56657], [-35.28242, 138.56705], [-35.28312, 138.56754],
      [-35.2844, 138.56804], [-35.28518, 138.56878], [-35.28533, 138.56963], [-35.28522, 138.56993], [-35.28466, 138.57048], [-35.2846, 138.5708],
      [-35.28475, 138.57119], [-35.28626, 138.57213], [-35.28672, 138.5728], [-35.28711, 138.57308], [-35.28758, 138.57401], [-35.28813, 138.57455],
      [-35.28855, 138.57587], [-35.28907, 138.57585], [-35.28966, 138.57612], [-35.28977, 138.57641], [-35.28963, 138.57704], [-35.28995, 138.57753],
      [-35.29, 138.57818], [-35.29121, 138.57911]] },
  ],
  // The trees along the Reforma and the avenues north of it.
  mexico: [{ at: [19.447, -99.155], r: 6000, has: { rows: [{ broad: 0.85, palm: 0.15 }, 10] } }],
  montreal: [{ from: [45.50992, -73.59198], to: [45.50945, -73.59122], has: { banks: [7, 7], cut: { wall: 0, rock: 1 } } }],
  neringa: [{ at: [55.42, 21.07], r: 12000, has: { mid: null, path: '#8f8d88' } }],
  // Its trails are cycle paths on the map, of earth, but for the road down and along the river.
  netcha: [
    { at: [-22.203, 166.857], r: 3500, has: { surface: 'dirt' } },
    { from: [-22.18085, 166.84277], to: [-22.20707, 166.84828], has: { surface: '' }, via: [
      [-22.18051, 166.84269], [-22.18041, 166.84234], [-22.18145, 166.84103], [-22.18198, 166.83898], [-22.18809, 166.84003], [-22.18886, 166.84029],
      [-22.18965, 166.84075], [-22.19093, 166.84182], [-22.19226, 166.8424], [-22.19284, 166.84286], [-22.19473, 166.84466], [-22.19589, 166.84601],
      [-22.19731, 166.84703], [-22.19769, 166.84818], [-22.19837, 166.84864], [-22.19963, 166.84914], [-22.20084, 166.84998], [-22.20199, 166.85194],
      [-22.20237, 166.85218], [-22.2028, 166.85208], [-22.20667, 166.84892]] },
    { from: [-22.21251, 166.84311], to: [-22.21295, 166.84295], has: { surface: 'unpaved' } },
    { from: [-22.21293, 166.84297], to: [-22.22541, 166.84929], has: { surface: '' }, via: [
      [-22.21397, 166.84263], [-22.22216, 166.84144], [-22.2235, 166.84147], [-22.22374, 166.84185], [-22.22448, 166.84475], [-22.22486, 166.84514],
      [-22.22567, 166.84556], [-22.22585, 166.84589], [-22.22592, 166.84811]] },
  ],
  oosterschelde: [
    { from: [51.59423, 3.7507], to: [51.60145, 3.798], has: { dike: [6, 0] }, via: [
      [51.59613, 3.74939], [51.59641, 3.74962], [51.59654, 3.75944], [51.59678, 3.76112], [51.59693, 3.77153], [51.59686, 3.77354], [51.59664, 3.77522],
      [51.59711, 3.77658], [51.59823, 3.77748], [51.59839, 3.7778], [51.59933, 3.7834], [51.59938, 3.78716], [51.59981, 3.79129], [51.60061, 3.79542],
      [51.60083, 3.79547]] },
    { from: [51.60155, 3.8431], to: [51.59377, 3.86584], has: { dike: [7, 0] }, via: [
      [51.60143, 3.85034], [51.59979, 3.86114], [51.59907, 3.86297], [51.59699, 3.86615], [51.59553, 3.86804]] },
    { from: [51.68441, 3.83536], to: [51.68875, 3.82614], has: { dike: [6, 0] }, via: [[51.68692, 3.82622]] },
    { from: [51.66264, 3.72255], to: [51.64766, 3.71846], has: { mid: null, edge: every(3, 12, { in: 1.5 }) }, via: [
      [51.65589, 3.72298], [51.65428, 3.72282], [51.65219, 3.72193]] },
    { from: [51.61654, 3.68373], to: [51.60177, 3.6823], has: { mid: null, edge: every(3, 12, { in: 1.5 }) }, via: [[51.61531, 3.68412], [51.61423, 3.684]] },
    { from: [51.69202, 3.78761], to: [51.67865, 3.7632], has: { open: 0 }, via: [
      [51.68914, 3.78596], [51.68782, 3.78554], [51.6871, 3.78471], [51.68476, 3.77851], [51.68059, 3.76925]] },
  ],
  // The planes of the Boulevard Malesherbes.
  paris: [{ at: [48.8725, 2.3215], r: 300, has: { rows: [{ broad: 1 }, 9] } }],
  prato: [
    { at: [46.541, 10.482], r: 2800, has: { mid: null, rail: { of: 'wall' }, cut: { wall: 0.85, rock: 0.1 } } },
  ],
  rio: [{ at: [-22.9684, -43.2469], r: 1002, has: { mid: { c: YELLOW }, edge: null } }],
  rotorua: [{ at: [-38.195, 176.29], r: 6000, has: { surface: 'dirt' } }],
  sanremo: [
    { at: [43.8172, 7.8286], r: 250, has: { rows: [{ palm: 1 }, 7] } },
    { at: [43.8215, 7.7868], r: 900, has: { rows: [{ palm: 0.7, broad: 0.3 }, 11] } },
  ],
  siena: [
    { at: [43.275, 11.539], r: 4300, has: { bare: 'grass', cut: { wall: 0, rock: 0 }, rail: {}, kerb: false } },
    { at: [43.3192, 11.3302], r: 290, has: { paving: 'slabs', kerb: false } },
  ],
  // Big trees close together along its avenues.
  singapore: [{ at: [1.2905, 103.856], r: 1500, has: { rows: [{ broad: 1 }, 9] } }],
  sintra: [{ at: [38.71, -9.46], r: 3000, has: { path: '#8a5548' } }],
  teide: [
    { at: [28.2, -16.655], r: 4600, has: { rail: { of: 'logs', c: LOGS } } },
    { at: [28.0587, -16.7232], r: 700, has: { rows: [{ palm: 1 }, 9] } },
  ],
  trollstigen: [
    { at: [62.481, 7.675], r: 5000, has: { mid: null, edge: every(3, 9) } },
    { at: [62.4585, 7.6705], r: 480, has: { rail: { of: 'wall' } } },
    { at: [62.4605, 7.678], r: 230, has: { rail: { of: 'stones' } } },
  ],
  // The velodrome where Paris-Roubaix ends, half a lap each.
  velodrome: [
    { from: [50.678239, 3.204853], to: [50.67773, 3.2058], has: VELODROME, via: [[50.67781, 3.20423], [50.67732, 3.20443], [50.6773, 3.2051]] },
    { from: [50.67773, 3.2058], to: [50.678239, 3.204853], has: VELODROME, via: [[50.67828, 3.20652], [50.67868, 3.20628], [50.67874, 3.20574]] },
  ],
  veluwe: [{ at: [52.185, 5.805], r: 6500, has: { path: '#9e9a97' } }],
  veluwezoom: [
    { at: [52.0395, 6.0145], r: 3300, has: { path: '#a29b90' } },
    { from: [52.011077, 6.030576], to: [52.026433, 6.022611], has: RED, via: [
      [52.01125, 6.03046], [52.01143, 6.03042], [52.01178, 6.03051], [52.01196, 6.03046], [52.01436, 6.02924], [52.01562, 6.02908], [52.01592, 6.02878],
      [52.01627, 6.02811], [52.01633, 6.02816], [52.01677, 6.028], [52.01748, 6.02786], [52.01838, 6.02797], [52.01946, 6.02796], [52.0197, 6.02778],
      [52.02004, 6.0271], [52.02048, 6.0266], [52.02082, 6.02641], [52.02126, 6.0264], [52.02196, 6.02572], [52.02229, 6.02551], [52.02273, 6.02544],
      [52.02368, 6.0259], [52.02386, 6.02591], [52.02403, 6.02583], [52.0251, 6.02476], [52.02577, 6.02358], [52.0263, 6.02279]] },
  ],
  ventoux: [
    { at: [44.144, 5.249], r: 6100, has: { mid: null, edge: every(3, 6.5) } },
    { at: [44.1635, 5.2975], r: 1996, has: { cut: { wall: 0.1, rock: 0.9 }, posts: { c: '#d3ae33', band: '#26262a', high: 2.4, every: 40 } } },
  ],
  vevey: [
    { from: [46.50035, 6.69482], to: [46.48726, 6.72191], has: { edge: every(2, 6, { c: YELLOW, in: 1.4 }) }, via: [
      [46.50014, 6.69582], [46.49902, 6.69881], [46.49854, 6.70063], [46.49768, 6.70213], [46.49503, 6.70802], [46.4916, 6.71301], [46.48774, 6.72039]] },
    { from: [46.4895, 6.7357], to: [46.46882, 6.82303], has: { edge: every(2, 6, { c: YELLOW, in: 1.4 }) }, via: [
      [46.49014, 6.73825], [46.48977, 6.74038], [46.4898, 6.74416], [46.48949, 6.74538], [46.48882, 6.74677], [46.48818, 6.74864], [46.48735, 6.74983],
      [46.4862, 6.75278], [46.48461, 6.75468], [46.48388, 6.75632], [46.48314, 6.75746], [46.48144, 6.75915], [46.48048, 6.76088], [46.47775, 6.76778],
      [46.4749, 6.77636], [46.47475, 6.7783], [46.47423, 6.7801], [46.47435, 6.78152], [46.47409, 6.7829], [46.47451, 6.7853], [46.4747, 6.78841],
      [46.47464, 6.78944], [46.47335, 6.7952], [46.47306, 6.79732], [46.47196, 6.801], [46.47163, 6.80449], [46.471, 6.80762], [46.47022, 6.82101],
      [46.46969, 6.82235]] },
    { from: [46.48173, 6.77953], to: [46.49338, 6.73571], has: { edge: null, rail: { of: 'wall', side: 0 }, cut: { wall: 1, rock: 0 } }, via: [
      [46.48154, 6.77723], [46.48238, 6.77596], [46.48113, 6.77375], [46.48037, 6.7739], [46.48011, 6.77357], [46.48053, 6.76844], [46.48027, 6.76761],
      [46.48033, 6.7671], [46.4806, 6.76613], [46.48236, 6.76222], [46.48332, 6.76066], [46.48474, 6.75887], [46.48666, 6.75558], [46.48767, 6.7543],
      [46.48855, 6.75264], [46.48928, 6.75188], [46.48943, 6.75087], [46.49003, 6.74992], [46.49034, 6.74885], [46.49113, 6.74828], [46.49169, 6.74726],
      [46.49195, 6.74574], [46.49252, 6.74493], [46.49229, 6.74371], [46.4926, 6.74278], [46.49252, 6.74201], [46.49282, 6.74037], [46.49279, 6.73881],
      [46.49329, 6.73714]] },
    { from: [46.49338, 6.73571], to: [46.50099, 6.70039], has: { ...NONE, rail: { of: 'wall', side: 0 }, cut: { wall: 1, rock: 0 } }, via: [
      [46.49336, 6.73493], [46.49373, 6.73424], [46.49375, 6.73387], [46.4932, 6.73323], [46.49272, 6.73154], [46.49273, 6.73012], [46.49238, 6.72839],
      [46.49256, 6.72796], [46.49441, 6.72661], [46.49468, 6.72595], [46.4943, 6.72497], [46.49409, 6.7178], [46.49423, 6.71718], [46.49521, 6.71501],
      [46.49511, 6.71283], [46.49553, 6.71218], [46.49658, 6.71193], [46.49846, 6.70971], [46.4988, 6.70826], [46.4986, 6.70739], [46.49794, 6.70635],
      [46.49794, 6.70571], [46.49868, 6.70477], [46.49976, 6.7013], [46.50024, 6.70071]] },
  ],
};

const listed = () => Object.values(STRETCHES).flat();
const M = 111195; // m in a degree of latitude
const NEAR = 15;  // m from the line of a stretch: whose road runs nearer is on it
const BACK = 40;  // m back along that line: the road has turned round on it

// What one has of it who rides the other way: left is right.
function turned(what) {
  const out = { ...what }, flip = k => { if (what[k]?.side) out[k] = { ...what[k], side: -what[k].side }; };
  ['edge', 'rail', 'roof'].forEach(flip);
  for (const k of ['open', 'track']) if (what[k]) out[k] = -what[k];
  for (const k of ['banks', 'dike']) if (what[k]) out[k] = [...what[k]].reverse();
  return out;
}

// Where along the line L (points with s, m from its first) the place (x, y) is, m, or null where that is more than NEAR m off it or
// beyond its ends: on the nearest piece of it, but of two legs of a hairpin rather on the one it was on (was).
function along(L, x, y, was) {
  let best = null, least = Infinity;
  for (let i = 1; i < L.length; i++) {
    const a = L[i - 1], b = L[i], l = b.s - a.s, ux = (b.x - a.x) / l, uy = (b.y - a.y) / l, t = (x - a.x) * ux + (y - a.y) * uy;
    if ((i === 1 && t < 0) || (i === L.length - 1 && t > l)) continue;
    const u = Math.min(l, Math.max(0, t)), off = Math.hypot(x - a.x - ux * u, y - a.y - uy * u), far = off + (was === null ? 0 : Math.abs(a.s + u - was) / 10);
    if (off <= NEAR && far < least) { least = far; best = a.s + u; }
  }
  return best;
}

// The stretches a route rides: [from, to, what] in m along it, each as it is ridden there, in the order of STRETCHES.
export function stretchesOn(route) {
  const kx = M * Math.cos((route.lat[0] * Math.PI) / 180);
  return stretchesBy(listed(), Math.floor(route.total) + 1, (k, X, Y) => {
    const f = k / route.step, i = Math.min(route.n - 2, Math.floor(f)), t = f - i, of = a => a[i] + (a[i + 1] - a[i]) * t;
    X[k] = (of(route.lon) - route.lon[0]) * kx; Y[k] = (of(route.lat) - route.lat[0]) * M;
  }, route.lat[0], route.lon[0]);
}

// And those of any line [[x, y]] in m east and north of a place, as who goes along it has them: by(line).
export function stretchesFrom(lat, lon) {
  const kx = M * Math.cos((lat * Math.PI) / 180), within = (v, a, b) => {
    let least = Infinity, most = -Infinity;
    for (const p of v) { least = Math.min(least, p[a]); most = Math.max(most, p[a]); }
    return [least - b, most + b];
  };
  const boxes = listed().map(one => {
    const { at, r = NEAR, from, via = [], to } = one, all = (at ? [at] : [from, ...via, to]).map(([a, o]) => [(o - lon) * kx, (a - lat) * M]);
    return { one, u: within(all, 0, r), v: within(all, 1, r) };
  });
  return pts => {
    const x = within(pts, 0, 0), y = within(pts, 1, 0), those = boxes.filter(({ u, v }) => x[0] < u[1] && x[1] > u[0] && y[0] < v[1] && y[1] > v[0]), m = [0];
    if (!those.length) return [];
    for (let i = 1; i < pts.length; i++) m.push(m[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    let i = 1;
    return stretchesBy(those.map(b => b.one), Math.floor(m.at(-1)) + 1, (k, X, Y) => {
      while (i < pts.length - 1 && m[i] < k) i++;
      const t = Math.min(1, (k - m[i - 1]) / (m[i] - m[i - 1] || 1)), a = pts[i - 1], b = pts[i];
      X[k] = a[0] + (b[0] - a[0]) * t; Y[k] = a[1] + (b[1] - a[1]) * t;
    }, lat, lon);
  };
}

// Those of `all` of who goes along n places a metre apart, put(k, X, Y) each in m east and north of lat, lon.
function stretchesBy(all, n, put, lat, lon) {
  const kx = M * Math.cos((lat * Math.PI) / 180), px = v => (v - lon) * kx, py = v => (v - lat) * M;
  const X = new Float64Array(n), Y = new Float64Array(n), box = [Infinity, Infinity, -Infinity, -Infinity];
  for (let k = 0; k < n; k++) {
    put(k, X, Y);
    box[0] = Math.min(box[0], X[k]); box[1] = Math.min(box[1], Y[k]); box[2] = Math.max(box[2], X[k]); box[3] = Math.max(box[3], Y[k]);
  }
  const out = [], apart = (b, r) => b[0] - r > box[2] || b[2] + r < box[0] || b[1] - r > box[3] || b[3] + r < box[1];
  for (const { at, r, from, via = [], to, has } of all) {
    if (at) {
      const x = px(at[1]), y = py(at[0]);
      if (apart([x, y, x, y], r)) continue;
      for (let k = 0, a = -1; k <= n; k++) {
        const on = k < n && Math.hypot(X[k] - x, Y[k] - y) < r;
        if (on && a < 0) a = k;
        if (!on && a >= 0) { out.push([a, k < n ? k : Infinity, has]); a = -1; }
      }
      continue;
    }
    const L = [from, ...via, to].map(([lat, lon]) => ({ x: px(lon), y: py(lat), s: 0 }));
    for (let i = 1; i < L.length; i++) L[i].s = L[i - 1].s + Math.hypot(L[i].x - L[i - 1].x, L[i].y - L[i - 1].y);
    const xs = L.map(p => p.x), ys = L.map(p => p.y), b = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    if (apart(b, NEAR)) continue;
    // Along it as far as the road follows it, one way or the other: the metre it came on (a) and where on the line that is (s0),
    // the furthest from there along the line it has been (s), and at which metre (at).
    let run = null;
    for (let k = 0; k <= n; k++) {
      const far = k < n ? Math.max(b[0] - X[k], X[k] - b[2], b[1] - Y[k], Y[k] - b[3]) : Infinity, s = far < NEAR ? along(L, X[k], Y[k], run && run.was) : null;
      // From a place far off it none is on it for as many metres; half of that, to be sure.
      if (!run && far > 4 * NEAR) { k += Math.floor(far / 2); continue; }
      const gone = run && (s === null || Math.abs(s - run.s0) < Math.abs(run.s - run.s0) - BACK);
      if (gone) {
        const end = s === null ? k : run.at + 1;
        // A road that only crosses it, or comes by it, gets nowhere along it.
        if (Math.abs(run.s - run.s0) > Math.max(NEAR, (end - run.a) / 2)) out.push([run.a, end < n ? end : Infinity, run.s > run.s0 ? has : turned(has)]);
        run = s === null ? null : { a: end, s0: run.s, s: run.s, at: k };
      }
      if (s === null) continue;
      run ||= { a: k, s0: s, s, at: k };
      run.was = s;
      if (Math.abs(s - run.s0) >= Math.abs(run.s - run.s0)) { run.s = s; run.at = k; }
    }
  }
  return out;
}

// What d m along the route has, of its stretches (stretchesOn's): an object, the same one wherever it has the same.
export function hintsOf(on) {
  const made = new Map(), same = new Map();
  return d => {
    const key = on.map(([a, b]) => (d >= a && d < b ? 1 : 0)).join('');
    if (!made.has(key)) {
      const has = Object.freeze(Object.assign({}, ...on.filter(([a, b]) => d >= a && d < b).map(s => s[2]))), text = JSON.stringify(Object.entries(has).sort());
      if (!same.has(text)) same.set(text, has);
      made.set(key, same.get(text));
    }
    return made.get(key);
  };
}
