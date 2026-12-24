// What stretches of road have that the map does not say, and the rules of
// their country (looks.js's LANDS) do not either: the lines, the rail beside
// it, the red lanes, the banks of a sunken road, bare land. As photos and
// videos of them show; the places to some 50 m. By place on earth, so that
// every route that rides there has it, ours or a rider's own.
const WHITE = '#dcdcd4', WORN = '#bdbcb2', YELLOW = '#d2a13d';
const STEEL = '#8f918c', LOGS = '#6b563f';
const every = (on, all, more) => ({ dash: [on, all], ...more });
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
//         'wall' or 'stones' (guard stones in a row), c: its colour, side: -1, 1 or 0, both: there also where it does not fall}, or {}: nothing
//   posts a post each side, {c: its colour, band: that of the bands round it, high, every, m, wire: whether wires run along them}
//   roof  what hangs over it, {of: 'gallery' (concrete on columns) or 'rock' (half a tunnel), side: -1 or 1, where the cliff is}
//   kerb  false: no kerb and pavement, though houses stand there
//   path  the asphalt of the path beside it, or of ours where we ride one, where its country has another
//   red   a red lane for cyclists down each side, a broken white line along it
//   banks how high the land stands over a sunken road, left and right, m: earth, or what it was cut into (cut)
//   cut   of what the slopes it was cut into are, where its region (looks.js) has another
//   open  no trees beside it, though the map has a wood there: -1 left, 1 right, 0 on both sides
//   bare  what the bare land round the route is of, where its region (looks.js) has another; of all the land of who rides there
export const STRETCHES = {
  alpe: [{ at: [45.078, 6.053], r: 2200, has: { edge: every(3, 6.5) } }],
  amstel: [
    { from: [50.86241, 5.8293], to: [50.85814, 5.82178], has: RED, via: [[50.8613, 5.82555], [50.86123, 5.82428], [50.86103, 5.82366]] },
    { from: [50.86149, 5.82607], to: [50.86007, 5.82294], has: { banks: [0, 4] }, via: [[50.8613, 5.82555], [50.86109, 5.82377]] },
    { from: [50.84775, 5.76644], to: [50.84876, 5.7697], has: { banks: [1.5, 4] }, via: [
      [50.84806, 5.76729], [50.84777, 5.768], [50.84781, 5.76855], [50.84799, 5.76883], [50.84843, 5.76886]] },
    { from: [50.85336, 5.82257], to: [50.85706, 5.82636], has: { banks: [3, 4] }, via: [[50.8544, 5.82434], [50.85656, 5.82575]] },
  ],
  amsterdam: [
    { from: [52.3004, 4.8983], to: [52.32365, 4.89459], has: { mid: null, edge: every(1.5, 4, { in: 1.2 }) }, via: [
      [52.30161, 4.89981], [52.3023, 4.90116], [52.3046, 4.90468], [52.30585, 4.90636], [52.30663, 4.90709], [52.30751, 4.90713], [52.30936, 4.90534],
      [52.31055, 4.90468], [52.31181, 4.90456], [52.31406, 4.90549], [52.31606, 4.90476], [52.31678, 4.90531], [52.3178, 4.90806], [52.31845, 4.90848],
      [52.31876, 4.90822], [52.31914, 4.9074], [52.32, 4.90433], [52.32085, 4.90208], [52.32119, 4.89816], [52.32154, 4.89666], [52.32247, 4.89527]] },
  ],
  angliru: [
    { at: [43.237, -5.912], r: 2700, has: { edge: null, cut: { wall: 0.05, rock: 0.9 } } },
    { at: [43.2269, -5.9412], r: 408, has: { open: 0 } },
  ],
  azami: [
    { at: [35.363, 138.824], r: 4400, has: { rail: { of: 'bars', c: '#4c443d' } } },
    { from: [35.362, 138.85884], to: [35.36184, 138.83241], has: { mid: every(5, 10, { c: WHITE }) }, via: [
      [35.36205, 138.85144], [35.36185, 138.84208], [35.36164, 138.83879]] },
    { at: [35.3636, 138.8137], r: 670, has: { mid: every(5, 10, { c: WHITE }) } },
    { from: [35.36465, 138.79191], to: [35.36568, 138.78473], has: { mid: every(5, 10, { c: WHITE }) }, via: [
      [35.3647, 138.79153], [35.36585, 138.79135], [35.36623, 138.79091], [35.36608, 138.7907], [35.36453, 138.79011], [35.36448, 138.78986], [35.36549, 138.78918],
      [35.36637, 138.78907], [35.36666, 138.78868], [35.36662, 138.78848], [35.36555, 138.78748], [35.36446, 138.78724], [35.36455, 138.78709], [35.36553, 138.78705],
      [35.36647, 138.78673], [35.36641, 138.78636], [35.3651, 138.78523], [35.36518, 138.78494]] },
  ],
  ballon: [{ at: [47.839, 6.832], r: 2200, has: { edge: null } }],
  bealach: [
    { at: [57.425, -5.715], r: 6250, has: { ...NONE, rail: { of: 'beam', c: STEEL } } },
    { at: [57.4165, -5.7005], r: 1500, has: { edge: { c: WHITE } } },
  ],
  bled: [{ at: [46.363, 14.095], r: 1400, has: { edge: null, rail: { of: 'logs', c: '#4a4036' } } }],
  bollenstreek: [
    { at: [52.3258, 4.4975], r: 4300, has: { path: '#9e9a97' } },
    { from: [52.28707, 4.56113], to: [52.27106, 4.54335], has: RED, via: [
      [52.28668, 4.56031], [52.28608, 4.55868], [52.28493, 4.55727], [52.28417, 4.55546], [52.28369, 4.55481], [52.28322, 4.55437], [52.28201, 4.5538],
      [52.27931, 4.55178], [52.2783, 4.55032], [52.27751, 4.54963], [52.27642, 4.54895], [52.27579, 4.54792]] },
  ],
  boxmeer: [
    { from: [51.64877, 5.94505], to: [51.64737, 5.94065], has: RED, via: [[51.64842, 5.94392], [51.64834, 5.94366]] },
  ],
  calobra: [{ at: [39.838, 2.806], r: 1700, has: { mid: null, rail: { of: 'logs', c: LOGS } } }],
  chapman: [
    { from: [-34.08679, 18.35567], to: [-34.08793, 18.35592], has: { roof: { of: 'gallery', side: -1 }, rail: {} }, via: [[-34.08727, 18.35616]] },
    { from: [-34.08793, 18.35592], to: [-34.08915, 18.35384], has: { roof: { of: 'rock', side: -1 }, rail: {} }, via: [
      [-34.0883, 18.35581], [-34.08855, 18.35551]] },
  ],
  chinesa: [{ at: [-22.9684, -43.2469], r: 1002, has: { mid: { c: YELLOW }, edge: null } }],
  crown: [{ at: [-44.9782, 168.8596], r: 537, has: { rail: { of: 'logs', c: '#8a7355' } } }],
  drenthe: [{ at: [52.79, 6.56], r: 6000, has: { path: '#9e9a97' } }],
  furka: [
    { from: [46.56117, 8.36204], to: [46.56097, 8.36504], has: { rail: { of: 'stones' } }, via: [
      [46.56074, 8.36136], [46.5603, 8.35924], [46.56006, 8.35839], [46.55991, 8.35831], [46.56021, 8.35945], [46.56027, 8.36152], [46.56137, 8.36376],
      [46.56182, 8.36628], [46.56273, 8.36822], [46.56275, 8.36857], [46.56259, 8.36858], [46.56241, 8.368], [46.56135, 8.36622], [46.56099, 8.36418]] },
  ],
  glockner: [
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
  hawkhill: [
    { from: [37.80675, -122.47562], to: [37.82959, -122.47985], has: NONE, via: [
      [37.80659, -122.47545], [37.80647, -122.47557], [37.80738, -122.47649], [37.80759, -122.47638], [37.80876, -122.47722], [37.80954, -122.4775]] },
  ],
  heuvelland: [
    { from: [50.85432, 5.85554], to: [50.85189, 5.87242], has: RED, via: [
      [50.85238, 5.85906], [50.85218, 5.86145], [50.85174, 5.86316], [50.85153, 5.86526], [50.85078, 5.86784], [50.85082, 5.86868], [50.85134, 5.87001]] },
    { from: [50.84383, 5.8847], to: [50.83961, 5.88862], has: RED, via: [[50.84286, 5.88543], [50.84141, 5.88731]] },
    { from: [50.81213, 5.90126], to: [50.81125, 5.906], has: { banks: [2.5, 2.5] }, via: [[50.81196, 5.90308]] },
    { from: [50.8204, 5.9399], to: [50.82241, 5.93737], has: { banks: [2, 2] }, via: [[50.82107, 5.93921], [50.82182, 5.93762]] },
  ],
  japancup: [
    { from: [36.62335, 139.7838], to: [36.61952, 139.77357], has: { rail: { of: 'beam', c: '#56765c', side: -1 }, banks: [0, 2.6], cut: { wall: 1, rock: 0 } }, via: [
      [36.62359, 139.78287], [36.6233, 139.78161], [36.6236, 139.78098], [36.62337, 139.78063], [36.62304, 139.7805], [36.62287, 139.77976], [36.62221, 139.77952],
      [36.62198, 139.7791], [36.62181, 139.77934], [36.62166, 139.77925], [36.62179, 139.77831], [36.62169, 139.77815], [36.62146, 139.77827], [36.62139, 139.77869],
      [36.62079, 139.77874], [36.62059, 139.77895], [36.61988, 139.77885], [36.62042, 139.77772], [36.62049, 139.77717], [36.6202, 139.77602], [36.6198, 139.77528],
      [36.61974, 139.77386]] },
    { at: [36.611, 139.782], r: 2300, has: { mid: every(5, 10, { c: WORN }), edge: { c: WORN } } },
  ],
  kigali: [
    { from: [-1.9641, 30.05611], to: [-1.9661, 30.0588], has: { ...NONE, kerb: false }, via: [[-1.96467, 30.05734], [-1.96542, 30.05763], [-1.96583, 30.05798]] },
  ],
  kitzhorn: [
    { at: [47.47, 12.411], r: 1700, has: { ...NONE, rail: { of: 'beam', c: STEEL }, cut: { wall: 0, rock: 0.15 } } },
    { from: [47.47023, 12.41192], to: [47.46635, 12.42944], has: { rail: {}, posts: { c: '#7d6a50', high: 1.15, every: 5, wire: true } }, via: [
      [47.47202, 12.41113], [47.47221, 12.41057], [47.47246, 12.41043], [47.47258, 12.41127], [47.47173, 12.41253], [47.47153, 12.41311], [47.47117, 12.41348],
      [47.47118, 12.41379], [47.47191, 12.41332], [47.47357, 12.41279], [47.4741, 12.41234], [47.47418, 12.4125], [47.47371, 12.41347], [47.4728, 12.41455],
      [47.47265, 12.41501], [47.47136, 12.41681], [47.47085, 12.4179], [47.47081, 12.41824], [47.47173, 12.41753], [47.47184, 12.41768], [47.47182, 12.41807],
      [47.47148, 12.41868], [47.47125, 12.41953], [47.47093, 12.42002], [47.47014, 12.4206], [47.46917, 12.42077], [47.46886, 12.42102], [47.46803, 12.42274],
      [47.46782, 12.42481], [47.46714, 12.4251], [47.46668, 12.42606], [47.46619, 12.42638], [47.46573, 12.42702], [47.46552, 12.42781], [47.46607, 12.42784],
      [47.46574, 12.42872], [47.46597, 12.42882], [47.4664, 12.42842]] },
  ],
  kwaremont: [
    { from: [50.78062, 3.5257], to: [50.77886, 3.52545], has: { banks: [1.8, 1.8] }, via: [[50.7799, 3.5258]] },
    { from: [50.77169, 3.52846], to: [50.77013, 3.5298], has: { banks: [1.8, 1.8] } },
    { from: [50.7825, 3.54402], to: [50.78221, 3.54894], has: { open: 0 }, via: [
      [50.78265, 3.54405], [50.78272, 3.54474], [50.78211, 3.54801], [50.78207, 3.54899]] },
  ],
  lavaux: [
    { from: [46.48986, 6.72924], to: [46.50051, 6.69387], has: { ...NONE, rail: { of: 'wall', side: 0 }, cut: { wall: 1, rock: 0 } }, via: [
      [46.49117, 6.73039], [46.49156, 6.73168], [46.49266, 6.73341], [46.49372, 6.73416], [46.49373, 6.73382], [46.49318, 6.73318], [46.49273, 6.73161],
      [46.49272, 6.73007], [46.49237, 6.72845], [46.49253, 6.728], [46.49445, 6.72657], [46.49466, 6.72601], [46.49429, 6.72477], [46.4941, 6.72073],
      [46.49415, 6.71749], [46.49426, 6.71713], [46.49466, 6.71791], [46.49523, 6.71592], [46.49529, 6.71528], [46.49509, 6.71336], [46.49519, 6.71261],
      [46.49553, 6.71218], [46.49665, 6.71187], [46.49846, 6.70972], [46.4988, 6.70827], [46.4986, 6.70741], [46.49794, 6.70636], [46.49794, 6.70572],
      [46.49873, 6.70468], [46.49971, 6.70141], [46.50032, 6.70066], [46.50092, 6.7005], [46.50189, 6.69862], [46.50182, 6.69803], [46.50205, 6.69736],
      [46.5021, 6.69647]] },
  ],
  montroyal: [{ from: [45.50992, -73.59198], to: [45.50945, -73.59122], has: { banks: [7, 7], cut: { wall: 0, rock: 1 } } }],
  mosel: [
    { from: [49.9183, 7.0738], to: [49.92965, 7.05832], has: { rail: { of: 'beam', c: STEEL, side: -1 } }, via: [
      [49.92193, 7.07043], [49.92888, 7.06704], [49.93028, 7.06608], [49.93614, 7.06012], [49.93894, 7.05639], [49.94139, 7.0525], [49.94246, 7.04992],
      [49.94382, 7.04567], [49.9459, 7.0406], [49.94872, 7.03108], [49.95146, 7.02387], [49.95177, 7.02255], [49.95187, 7.01921], [49.95248, 7.01585],
      [49.9554, 7.00833], [49.95538, 7.0081], [49.95324, 7.00581], [49.95206, 7.00689], [49.94841, 7.02041], [49.94795, 7.0231], [49.94662, 7.02642],
      [49.94471, 7.03027], [49.94487, 7.03105], [49.94458, 7.03309], [49.94339, 7.03554], [49.94253, 7.03798], [49.94221, 7.03957], [49.94131, 7.04112],
      [49.94052, 7.04419], [49.93893, 7.04684], [49.93658, 7.04961], [49.93505, 7.05079], [49.93429, 7.05092], [49.93094, 7.0562], [49.93027, 7.05733],
      [49.93027, 7.05759]] },
  ],
  oosterschelde: [
    { from: [51.66264, 3.72255], to: [51.64766, 3.71846], has: { mid: null, edge: every(3, 12, { in: 1.5 }) }, via: [
      [51.65589, 3.72298], [51.65428, 3.72282], [51.65219, 3.72193]] },
    { from: [51.61423, 3.684], to: [51.60177, 3.6823], has: { mid: null, edge: every(3, 12, { in: 1.5 }) } },
    { from: [51.69202, 3.78761], to: [51.67865, 3.7632], has: { open: 0 }, via: [
      [51.68914, 3.78596], [51.68782, 3.78554], [51.6871, 3.78471], [51.68476, 3.77851], [51.68059, 3.76925]] },
  ],
  schauinsland: [{ at: [47.935, 7.877], r: 3600, has: { rail: { of: 'double', c: STEEL }, cut: { wall: 0, rock: 0.6 } } }],
  stelvio: [{ at: [46.541, 10.482], r: 2800, has: { mid: null } }],
  strade: [{ at: [43.275, 11.539], r: 4300, has: { bare: 'grass', cut: { wall: 0, rock: 0 }, rail: {}, kerb: false } }],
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
  vrsic: [
    { at: [46.46, 13.765], r: 3400, has: { edge: every(3, 9) } },
    { from: [46.45516, 13.77989], to: [46.45293, 13.7784], has: { rail: { of: 'logs', c: '#6a4a38', side: -1 } }, via: [[46.45407, 13.77986], [46.45382, 13.7792]] },
    { at: [46.4409, 13.7497], r: 889, has: NONE },
  ],
  willunga: [
    { from: [-35.27479, 138.55956], to: [-35.29164, 138.57966], has: { mid: {}, edge: every(3, 9) }, via: [
      [-35.27584, 138.56139], [-35.27691, 138.56196], [-35.27761, 138.56264], [-35.27857, 138.56286], [-35.27997, 138.56359], [-35.28103, 138.56382],
      [-35.28173, 138.56432], [-35.28182, 138.56539], [-35.28216, 138.56603], [-35.2822, 138.56657], [-35.28242, 138.56705], [-35.28312, 138.56754],
      [-35.2844, 138.56804], [-35.28518, 138.56878], [-35.28533, 138.56963], [-35.28522, 138.56993], [-35.28466, 138.57048], [-35.2846, 138.5708],
      [-35.28475, 138.57119], [-35.28626, 138.57213], [-35.28672, 138.5728], [-35.28711, 138.57308], [-35.28758, 138.57401], [-35.28813, 138.57455],
      [-35.28855, 138.57587], [-35.28907, 138.57585], [-35.28966, 138.57612], [-35.28977, 138.57641], [-35.28963, 138.57704], [-35.28995, 138.57753],
      [-35.29, 138.57818], [-35.29121, 138.57911]] },
  ],
};

const M = 111195; // m in a degree of latitude
const NEAR = 15;  // m from the line of a stretch: whose road runs nearer is on it
const BACK = 40;  // m back along that line: the road has turned round on it

// What one has of it who rides the other way: left is right.
function turned(what) {
  const out = { ...what }, flip = k => { if (what[k]?.side) out[k] = { ...what[k], side: -what[k].side }; };
  ['edge', 'rail', 'roof'].forEach(flip);
  if (what.open) out.open = -what.open;
  if (what.banks) out.banks = [...what.banks].reverse();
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
  const kx = M * Math.cos((route.lat[0] * Math.PI) / 180), px = v => (v - route.lon[0]) * kx, py = v => (v - route.lat[0]) * M;
  // The route every metre, and the box it lies in.
  const n = Math.floor(route.total) + 1, X = new Float64Array(n), Y = new Float64Array(n), box = [Infinity, Infinity, -Infinity, -Infinity];
  for (let k = 0; k < n; k++) {
    const f = k / route.step, i = Math.min(route.n - 2, Math.floor(f)), t = f - i, of = a => a[i] + (a[i + 1] - a[i]) * t;
    X[k] = px(of(route.lon));
    Y[k] = py(of(route.lat));
    box[0] = Math.min(box[0], X[k]); box[1] = Math.min(box[1], Y[k]); box[2] = Math.max(box[2], X[k]); box[3] = Math.max(box[3], Y[k]);
  }
  const out = [], apart = (b, r) => b[0] - r > box[2] || b[2] + r < box[0] || b[1] - r > box[3] || b[3] + r < box[1];
  for (const { at, r, from, via = [], to, has } of Object.values(STRETCHES).flat()) {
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
      const s = k < n && X[k] > b[0] - NEAR && X[k] < b[2] + NEAR && Y[k] > b[1] - NEAR && Y[k] < b[3] + NEAR ? along(L, X[k], Y[k], run && run.was) : null;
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
