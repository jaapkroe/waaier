# A route over the roads of Overture Maps (from OpenStreetMap), as a GPX file
# next to this one, for routes.mjs: through the given points, the way a
# cyclist would: cycle paths first, big roads last, no motorways, no tunnels.
#
#   python routes/route.py ballon nijmegen
#
# Heights from Terrarium tiles, as the worlds have. A bridge's heights are
# drawn straight from one end to the other, with a gentle rise over a long
# one: the height map has the river under it, not the deck.
import json, math, os, sys, heapq, urllib.request
import numpy as np
import pyarrow.dataset as ds
import pyarrow.compute as pc
from pyarrow import fs
from PIL import Image
import shapely

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.environ.get('ROUTES_DATA', os.path.join(HERE, 'data'))
# Overture's release and the height tiles: routes/worlds.mjs's RELEASE and TERRARIUM.
OVERTURE = 'overturemaps-us-west-2/release/2026-11-18.0/'
TILES = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'
M = 111195.08


def tile_xy(lat, lon, z):
    n = 2 ** z
    x = (lon + 180) / 360 * n
    y = (1 - np.arcsinh(np.tan(np.radians(lat))) / np.pi) / 2 * n
    return x, y


def fetch_tile(z, x, y, cache=os.environ.get('TILE_CACHE', os.path.join(DATA, 'tiles'))):
    os.makedirs(cache, exist_ok=True)
    p = f'{cache}/{z}-{x}-{y}.png'
    if not os.path.exists(p):
        # Read all of it first: a download cut off leaves no tile behind.
        with urllib.request.urlopen(TILES.format(z=z, x=x, y=y), timeout=60) as r:
            data = r.read()
        open(p + '.part', 'wb').write(data)
        os.replace(p + '.part', p)
    a = np.asarray(Image.open(p).convert('RGB')).astype(np.float64)
    return a[:, :, 0] * 256 + a[:, :, 1] + a[:, :, 2] / 256 - 32768


def heights(lat, lon, z):
    """Heights at arrays of lat/lon, bilinear from Terrarium tiles at zoom z."""
    x, y = tile_xy(lat, lon, z)
    x0, y0 = int(np.floor(x.min())), int(np.floor(y.min()))
    x1, y1 = int(np.floor(x.max())), int(np.floor(y.max()))
    big = np.zeros(((y1 - y0 + 1) * 256, (x1 - x0 + 1) * 256))
    for ty in range(y0, y1 + 1):
        for tx in range(x0, x1 + 1):
            big[(ty - y0) * 256:(ty - y0 + 1) * 256, (tx - x0) * 256:(tx - x0 + 1) * 256] = fetch_tile(z, tx, ty)
    px = (x - x0) * 256 - 0.5
    py = (y - y0) * 256 - 0.5
    i = np.clip(np.floor(px).astype(int), 0, big.shape[1] - 2)
    j = np.clip(np.floor(py).astype(int), 0, big.shape[0] - 2)
    fx = np.clip(px - i, 0, 1)
    fy = np.clip(py - j, 0, 1)
    return (big[j, i] * (1 - fx) * (1 - fy) + big[j, i + 1] * fx * (1 - fy) + big[j + 1, i] * (1 - fx) * fy + big[j + 1, i + 1] * fx * fy)

# How much a metre of each class of road costs a cyclist; missing: not taken.
BIKE = {'cycleway': 1.0, 'residential': 1.15, 'living_street': 1.2, 'unclassified': 1.2, 'tertiary': 1.3, 'service': 1.6,
        'secondary': 1.6, 'primary': 2.5, 'path': 2.0, 'track': 2.5, 'pedestrian': 3.0, 'footway': 3.5}
# On a road bike: paved only.
ROAD = {k: v for k, v in BIKE.items() if k not in ('path', 'track', 'pedestrian', 'footway')}
# Up a pass: the road over it, before the lanes beside it.
PASS = {'primary': 1.0, 'secondary': 1.0, 'tertiary': 1.0, 'trunk': 1.2, 'unclassified': 1.5, 'residential': 1.5}

ROUTES = {
    # Mook: along the Maas to Plasmolen, over the Sint Jansberg, back down
    # the Groesbeekseweg: a lap.
    'mook': dict(name='Sint Jansberg', bbox=(5.86, 51.72, 5.97, 51.775), zoom=15, roads=ROAD,
                 via=[(51.7532, 5.8852), (51.7383, 5.9196), (51.7487, 5.9348), (51.7610, 5.9006), (51.7532, 5.8852)]),
    # Valkenburg: up the Cauberg, a loop through Sibbe (in and out by
    # different roads, not there and back), down past the Geul: a lap.
    'cauberg': dict(name='Cauberg en Sibbe', bbox=(5.80, 50.838, 5.842, 50.870), zoom=15, roads=ROAD,
                    via=[(50.8649, 5.83045), (50.86221, 5.82877), (50.86121, 5.82413), (50.85845, 5.82198), (50.8566, 5.8189),
                         (50.8569, 5.81616), (50.8573, 5.81124), (50.85491, 5.81252), (50.85211, 5.81406), (50.84913, 5.81538),
                         (50.84782, 5.81765), (50.84504, 5.82602), (50.8455, 5.8200), (50.84894, 5.8189), (50.8517, 5.8212),
                         (50.85418, 5.82404), (50.85697, 5.82624), (50.85938, 5.8294), (50.86226, 5.82977), (50.8649, 5.83045)]),
    # The D465 from Saint-Maurice-sur-Moselle up to the col of the Ballon d'Alsace.
    'ballon': dict(name="Ballon d'Alsace", bbox=(6.78, 47.79, 6.90, 47.875), zoom=14, roads={'secondary': 1.0}, top=True,
                   via=[(47.8567, 6.8252), (47.8101, 6.8464)]),
    # Nijmegen: along the Waal, over the Waalbrug, through Lent, back over De
    # Oversteek, along the Waalkade: a lap.
    'nijmegen': dict(name='Nijmegen', bbox=(5.80, 51.835, 5.90, 51.866), zoom=15, roads={**ROAD, 'primary': 6},
                     via=[(51.8497, 5.8641), (51.8461, 5.8747), (51.8571, 5.8683), (51.8604, 5.8430),
                          (51.8580, 5.8415), (51.8537, 5.8374), (51.8512, 5.8485), (51.8506, 5.8575), (51.8497, 5.8641)]),
    # The Kwaremont and the Paterberg: up the cobbles of the Ronde van
    # Vlaanderenstraat, over the Paterberg, back by the Driesstraat: a lap.
    'kwaremont': dict(name='Oude Kwaremont en Paterberg', bbox=(3.50, 50.762, 3.56, 50.798), zoom=15, roads=ROAD,
                      via=[(50.7905, 3.5245), (50.7765, 3.5250), (50.7697, 3.5313), (50.7720, 3.5445), (50.7823, 3.5436),
                           (50.7826, 3.5490), (50.7895, 3.5380), (50.7905, 3.5245)]),
    # Huy: up the Chemin des Chapelles (the Mur), down the Long Thier, round
    # by the Meuse and the old town: a lap.
    'huy': dict(name='Mur de Huy', bbox=(5.233, 50.505, 5.27, 50.526), zoom=15, roads={**ROAD, 'primary': 1.0, 'service': 9},
                via=[(50.5192, 5.2470), (50.5170, 5.2492), (50.5128, 5.2543), (50.5104, 5.2633), (50.5165, 5.2593), (50.5192, 5.2470),
                     (50.5168, 5.2420), (50.5180, 5.2375), (50.5215, 5.2425), (50.5192, 5.2470)]),
    # Mont Ventoux from Bédoin, by Saint-Estève and Chalet Reynard, to the top.
    'ventoux': dict(name='Mont Ventoux', bbox=(5.17, 44.115, 5.335, 44.185), zoom=14, roads=PASS, top=True,
                    via=[(44.1245, 5.1800), (44.1200, 5.2450), (44.1520, 5.3180), (44.1742, 5.2789), (44.1770, 5.2700)]),
    # Arenberg: the Drève des Boules d'Hérin (the Trouée, 2.3 km of cobbles),
    # back through Wallers: a lap.
    'arenberg': dict(name="Trouée d'Arenberg", bbox=(3.39, 50.372, 3.44, 50.41), zoom=15,
                     roads={**ROAD, 'track': 1.0, 'primary': 1.0, 'tertiary': 1.0, 'residential': 1.5},
                     via=[(50.3888, 3.4245), (50.4054, 3.4040), (50.3950, 3.4006), (50.3853, 3.3978), (50.3840, 3.4050), (50.3797, 3.4095),
                          (50.3778, 3.4150), (50.3800, 3.4280), (50.3888, 3.4245)]),
    # The Angliru from the valley road to the top.
    'angliru': dict(name='Angliru', bbox=(-5.955, 43.215, -5.875, 43.25), zoom=14, roads=PASS, top=True,
                    via=[(43.2310, -5.8840), (43.2440, -5.9200), (43.2215, -5.9445)]),
    # Sa Calobra: from the harbour up to the Coll dels Reis, through the knot
    # where the road passes under itself.
    'calobra': dict(name='Sa Calobra', bbox=(2.79, 39.81, 2.835, 39.856), zoom=15, roads=PASS, top=True, tunnels=30,
                    via=[(39.8495, 2.7985), (39.8395, 2.7978), (39.8320, 2.8160), (39.8150, 2.8250)]),
    # The Stelvio from Trafoi, hairpin after hairpin, to the pass.
    'stelvio': dict(name='Passo dello Stelvio', bbox=(10.445, 46.522, 10.52, 46.56), zoom=13, roads=PASS, top=True,
                    via=[(46.5540, 10.5100), (46.5287, 10.4535), (46.5300, 10.4480)]),
    # Monte Sante Marie: the white gravel of the Strade Bianche to Torre a Castello.
    'strade': dict(name='Monte Sante Marie', bbox=(11.50, 43.235, 11.565, 43.32), zoom=14, roads={**ROAD, 'track': 1.5},
                   via=[(43.2420, 11.5525), (43.2900, 11.5370), (43.3100, 11.5215)]),
    # The Furka from Gletsch, past the Rhône Glacier, to the pass.
    'furka': dict(name='Furkapass', bbox=(8.355, 46.555, 8.425, 46.58), zoom=14, roads=PASS, top=True,
                  via=[(46.5612, 8.3620), (46.5765, 8.3840), (46.5728, 8.4150), (46.5760, 8.4200)]),
    # Lavaux: along the lake from Lutry to Cully, up the Corniche to Riex,
    # back along the Petite Corniche (under the railway, 50 m) to Lutry: a lap.
    'lavaux': dict(name='Lavaux', bbox=(6.68, 46.48, 6.76, 46.51), zoom=15, roads={**ROAD, 'primary': 1.0}, tunnels=60,
                   via=[(46.50376, 6.68615), (46.4967, 6.7043), (46.4911, 6.7150), (46.4873, 6.7240), (46.4895, 6.7275), (46.4930, 6.7330),
                        (46.4945, 6.7255), (46.4942, 6.7180), (46.4980, 6.7090), (46.5010, 6.7005), (46.50376, 6.68615)]),
    # The Schauinsland from Freiburg up the Schauinslandstraße, its hairpins
    # near the top included.
    'schauinsland': dict(name='Schauinsland', bbox=(7.845, 47.89, 7.90, 47.97), zoom=14, roads=PASS, top=True,
                         via=[(47.9630, 7.8585), (47.9300, 7.8700), (47.9092, 7.8833), (47.9180, 7.8895), (47.9030, 7.8862)]),
    # The Moselle: from Bernkastel-Kues along the river to Zeltingen, over the
    # bridge, and back along the other bank: a lap.
    'mosel': dict(name='Mosel', bbox=(6.99, 49.905, 7.085, 49.965), zoom=15, roads={**ROAD, 'primary': 1.0, 'secondary': 1.0, 'trunk': 1.5},
                  via=[(49.9157, 7.0745), (49.9300, 7.0690), (49.94404, 7.04511), (49.95158, 7.02344), (49.95543, 7.00816), (49.95281, 7.00621),
                       (49.9470, 7.0280), (49.9380, 7.0500), (49.9240, 7.0640), (49.9155, 7.0715), (49.9157, 7.0745)]),
    # The Vršič from Kranjska Gora, by its cobbled hairpins, to the pass.
    'vrsic': dict(name='Vršič', bbox=(13.735, 46.425, 13.795, 46.49), zoom=14, roads=PASS, top=True,
                  via=[(46.4855, 13.7850), (46.4440, 13.7600), (46.4330, 13.7430), (46.4280, 13.7440)]),
    # Bled: round the lake, under the castle: a lap.
    'bled': dict(name='Blejsko jezero', bbox=(14.075, 46.352, 14.11, 46.372), zoom=15, roads={**ROAD, 'pedestrian': 2.0}, tunnels=90,
                 via=[(46.3598, 14.0992), (46.3650, 14.1030), (46.3695, 14.1030), (46.3685, 14.0920), (46.3632, 14.0810), (46.3585, 14.0870),
                      (46.3598, 14.0992)]),
    # The Großglockner from Ferleiten up the Hochalpenstraße to the
    # Edelweißspitze (its last hairpins cobbled).
    'glockner': dict(name='Großglockner', bbox=(12.80, 47.11, 12.845, 47.18), zoom=13, roads=PASS,
                     via=[(47.1712, 12.8143), (47.1560, 12.8140), (47.1180, 12.8190), (47.1237, 12.8300)]),
    # The Kitzbüheler Horn from Kitzbühel to the Alpenhaus: short and very steep.
    'kitzhorn': dict(name='Kitzbüheler Horn', bbox=(12.375, 47.44, 12.44, 47.485), zoom=15, roads={**PASS, 'service': 3},
                     via=[(47.46757, 12.39209), (47.4740, 12.3960), (47.4730, 12.4050), (47.46735, 12.42911)]),
    # South America: the Alto de Patios from Bogotá, on the road to La Calera.
    'patios': dict(name='Alto de Patios', bbox=(-74.05, 4.655, -73.995, 4.68), zoom=14, roads=PASS, top=True,
                   via=[(4.6680, -74.0442), (4.6601, -74.0062)]),
    # Rio de Janeiro: from the Jardim Botânico up the Estrada Dona Castorina,
    # through the Tijuca forest, to the Vista Chinesa.
    'chinesa': dict(name='Vista Chinesa', bbox=(-43.255, -22.977, -43.215, -22.962), zoom=15, roads=PASS, top=True,
                    via=[(-22.9655, -43.2196), (-22.9672, -43.2368), (-22.9731, -43.2496)]),
    # Africa: Chapman's Peak Drive, from Hout Bay along the cliffs to Noordhoek.
    'chapman': dict(name="Chapman's Peak Drive", bbox=(18.35, -34.10, 18.38, -34.04), zoom=15, roads={'primary': 1.0, 'secondary': 1.2, 'tertiary': 1.3},
                    tunnels=300, median=700, via=[(-34.0468, 18.3618), (-34.0964, 18.3729)]),
    # Kigali: up the cobbles of KN 20 Avenue in Nyamirambo (the Mur, 600 m at
    # 11%), along the ridge of KN 2 Avenue, back by the cobbles of KN 112 Street: a lap.
    'kigali': dict(name='Mur de Kigali', bbox=(30.045, -1.975, 30.065, -1.94), zoom=15,
                   roads={'secondary': 1.0, 'tertiary': 1.0, 'primary': 1.2, 'residential': 2.5, 'unclassified': 2.0, 'living_street': 3, 'service': 4},
                   via=[(-1.96049, 30.05519), (-1.96328, 30.05057), (-1.96985, 30.04959), (-1.97047, 30.05693), (-1.95625, 30.05834), (-1.94649, 30.05470),
                        (-1.94897, 30.05396), (-1.95984, 30.05653), (-1.96049, 30.05519)]),
    # Asia: the Fuji Azami Line from Subashiri to the fifth station.
    'azami': dict(name='Fuji Azami Line', bbox=(138.77, 35.345, 138.88, 35.375), zoom=14, roads=PASS, top=True,
                  via=[(35.3566, 138.8704), (35.3660, 138.7790)]),
    # The Japan Cup's lap in Utsunomiya: from the forest park up to the
    # Kogashi forest road and over it, down to the west, back by the valley road.
    'japancup': dict(name='Japan Cup', bbox=(139.755, 36.592, 139.805, 36.625), zoom=15, roads={**ROAD, 'primary': 1.0},
                     via=[(36.6175, 139.7949), (36.6199, 139.7789), (36.6106, 139.7641), (36.6067, 139.7638),
                          (36.5977, 139.7998), (36.6109, 139.7996), (36.6175, 139.7949)]),
    # Oceania: Willunga Hill (the Tour Down Under's), along Brookman Road,
    # back down Victor Harbor Road into Willunga: a lap.
    'willunga': dict(name='Willunga Hill', bbox=(138.535, -35.30, 138.59, -35.265), zoom=15, roads={**ROAD, 'primary': 1.0, 'secondary': 1.0, 'trunk': 1.2},
                     via=[(-35.2748, 138.5596), (-35.2918, 138.5799), (-35.2968, 138.5818), (-35.2941, 138.5792), (-35.2769, 138.5446),
                          (-35.2748, 138.5596)]),
    # The Crown Range Road from Arrow Junction, by its zigzag, to the summit.
    'crown': dict(name='Crown Range', bbox=(168.85, -44.99, 169.01, -44.88), zoom=14, roads=PASS, top=True,
                  via=[(-44.9818, 168.8553), (-44.8840, 169.0028)]),
    # North America: over the Golden Gate Bridge (its west side, a bridge on
    # the map only in part) and up Conzelman Road to Hawk Hill.
    'hawkhill': dict(name='Hawk Hill', bbox=(-122.51, 37.805, -122.47, 37.84), zoom=15, roads={**ROAD, 'cycleway': 1.0, 'secondary': 1.2}, top=True,
                     over=[((37.8073, -122.4763), (37.8290, -122.4797))], via=[(37.8068, -122.4755), (37.8200, -122.4790), (37.8324, -122.4812), (37.8336, -122.4840), (37.8280, -122.5080)]),
    # Montreal: the lap of its Grand Prix, up the Camillien-Houde, along
    # Remembrance, up through the university, down Vincent-d'Indy, back by
    # the Côte-Sainte-Catherine to the Avenue du Parc.
    'montroyal': dict(name='Mont Royal', bbox=(-73.625, 45.49, -73.575, 45.525), zoom=15,
                      roads={'primary': 1.0, 'secondary': 1.0, 'tertiary': 1.0, 'residential': 1.3, 'unclassified': 1.3, 'service': 1.5},
                      via=[(45.5163, -73.5882), (45.5150, -73.5908), (45.5036, -73.5938), (45.4951, -73.6051), (45.4990, -73.6163),
                           (45.5025, -73.6127), (45.5092, -73.6100), (45.5117, -73.6155), (45.5163, -73.5882)]),
}


def segments(bbox):
    s3 = fs.S3FileSystem(anonymous=True, region='us-west-2')
    d = ds.dataset(OVERTURE + 'theme=transportation/type=segment', filesystem=s3, format='parquet')
    w, s, e, n = bbox
    f = ((pc.field('bbox', 'xmin') < e) & (pc.field('bbox', 'xmax') > w) & (pc.field('bbox', 'ymin') < n) &
         (pc.field('bbox', 'ymax') > s) & (pc.field('subtype') == 'road'))
    return d.to_table(columns=['id', 'class', 'names', 'connectors', 'road_flags', 'geometry'], filter=f).to_pylist()


def main(rid):
    cfg = ROUTES[rid]
    lat0 = (cfg['bbox'][1] + cfg['bbox'][3]) / 2
    kx = M * math.cos(math.radians(lat0))
    xy = lambda lon, lat: (lon * kx, lat * M)
    # The graph: connectors, joined by the bits of road between them.
    edges, at = {}, {}
    for r in segments(cfg['bbox']):
        cost = cfg['roads'].get(r['class'])
        if cost is None or not r['connectors']:
            continue
        g = shapely.from_wkb(r['geometry']).coords[:]
        p = np.array([xy(*c) for c in g])
        run = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(p, axis=0).T))])
        L = run[-1]
        if L <= 0:
            continue
        flags = r['road_flags'] or []
        def flagged(name, a, b):
            return any(name in f['values'] and (f['between'] is None or (f['between'][0] < b and f['between'][1] > a)) for f in flags)
        bridged = [f['between'] or [0, 1] for f in flags if 'is_bridge' in f['values']]
        # How long the tunnels are between fractions a and b: a short one
        # (under the road itself, in a knot) may be ridden where asked.
        def tunnel(flags, a, b):
            return sum(max(0, min(b, (f['between'] or [0, 1])[1]) - max(a, (f['between'] or [0, 1])[0])) * L for f in flags if 'is_tunnel' in f['values'])
        def piece(a, b):
            # The points from fraction a to fraction b of the way along, each
            # with whether it is on a bridge.
            da, db = a * L, b * L
            ds_ = [da] + [d for d in run if da < d < db] + [db]
            return [(np.interp(d, run, p[:, 0]), np.interp(d, run, p[:, 1]), any(lo <= d / L <= hi for lo, hi in bridged)) for d in ds_]
        cs = sorted(r['connectors'], key=lambda c: c['at'])
        for c in cs:
            at[c['connector_id']] = tuple(np.interp(c['at'] * L, run, p[:, k]) for k in (0, 1))
        for c0, c1 in zip(cs, cs[1:]):
            if c1['at'] <= c0['at']:
                continue
            if flagged('is_tunnel', c0['at'], c1['at']) and tunnel(flags, c0['at'], c1['at']) > cfg.get('tunnels', 0):
                continue
            pts = piece(c0['at'], c1['at'])
            length = (c1['at'] - c0['at']) * L
            for u, v, line in ((c0['connector_id'], c1['connector_id'], pts), (c1['connector_id'], c0['connector_id'], pts[::-1])):
                old = edges.setdefault(u, {}).get(v)
                if old is None or old[0] > length * cost:
                    edges[u][v] = (length * cost, line, f"{(r['names'] or {}).get('primary') or '-'} ({r['class']})", length)
    # Each point to the nearest crossing of the biggest network of roads
    # (not to a lane that only joins tracks the bike does not take),
    seen, big = set(), set()
    for c0 in edges:
        if c0 in seen:
            continue
        part, todo = {c0}, [c0]
        while todo:
            for v in edges.get(todo.pop(), {}):
                if v not in part:
                    part.add(v)
                    todo.append(v)
        seen |= part
        big = max(big, part, key=len)
    # and on a road, not on a track or path the route may cross to.
    good = [c for c in big if min(w / max(1e-9, length) for w, _, _, length in edges[c].values()) <= 2.5]
    near = lambda lat, lon: min(good, key=lambda c: (at[c][0] - lon * kx) ** 2 + (at[c][1] - lat * M) ** 2)
    stops = [near(*v) for v in cfg['via']]
    line, bridges, names = [], [], []
    for a, b in zip(stops, stops[1:]):
        best, prev, todo = {a: 0}, {}, [(0, a)]
        while todo:
            c, u = heapq.heappop(todo)
            if u == b:
                break
            if c > best[u]:
                continue
            for v, (w, *_) in edges.get(u, {}).items():
                if c + w < best.get(v, 1e18):
                    best[v], prev[v] = c + w, u
                    heapq.heappush(todo, (c + w, v))
        if b not in best:
            sys.exit(f'{rid}: no way from {at[a]} to {at[b]}')
        path = [b]
        while path[-1] != a:
            path.append(prev[path[-1]])
        path.reverse()
        for u, v in zip(path, path[1:]):
            name, length = edges[u][v][2:]
            if names and names[-1][0] == name:
                names[-1][1] += length
            else:
                names.append([name, length])
            for x, y, bridge in edges[u][v][1] if not line else edges[u][v][1][1:]:
                line.append((x, y))
                bridges.append(bridge)
    # Every 5 m at most, then the heights.
    pts, br = [line[0]], [bridges[0]]
    for q, b in zip(line[1:], bridges[1:]):
        l = pts[-1]
        n = max(1, math.ceil(math.hypot(q[0] - l[0], q[1] - l[1]) / 5))
        for k in range(1, n + 1):
            pts.append((l[0] + (q[0] - l[0]) * k / n, l[1] + (q[1] - l[1]) * k / n))
            br.append(b)
    lon = np.array([p[0] / kx for p in pts])
    lat = np.array([p[1] / M for p in pts])
    ele = heights(lat, lon, cfg['zoom'])
    # On a road cut into a cliff the heights of the slope above and the sea
    # below get in: the median over `median` m keeps the road's.
    if cfg.get('median'):
        k = max(1, int(cfg['median'] / 10))
        p = np.pad(ele, k, mode='edge')
        ele = np.median(np.lib.stride_tricks.sliding_window_view(p, 2 * k + 1), axis=1)
    # A climb ends at its top: the col, not the road down beyond it.
    if cfg.get('top'):
        k = int(np.argmax(ele)) + 1
        pts, br, lat, lon, ele = pts[:k], br[:k], lat[:k], lon[:k], ele[:k]
    d = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(np.array(pts), axis=0).T))])
    # Where the map has a bridge only in part (the Golden Gate's sidewalk):
    # from the point nearest one end to the one nearest the other.
    for (a0, o0), (a1, o1) in cfg.get('over', []):
        ka, kb = sorted(int(np.argmin((lat - a) ** 2 + ((lon - o) * kx / M) ** 2)) for a, o in ((a0, o0), (a1, o1)))
        br[ka:kb + 1] = [True] * (kb + 1 - ka)
    i = 0
    while i < len(br):
        if not br[i]:
            i += 1
            continue
        j = i
        while j < len(br) and br[j]:
            j += 1
        a, b = max(0, i - 1), min(len(br) - 1, j)
        span = d[b] - d[a]
        if span > 0:
            t = (d[a:b + 1] - d[a]) / span
            ele[a:b + 1] = ele[a] + (ele[b] - ele[a]) * t + min(6, span * 0.008) * np.sin(np.pi * t)
        i = j
    out = os.path.join(HERE, rid + '.gpx')
    with open(out, 'w') as f:
        f.write("<?xml version='1.0' encoding='UTF-8'?>\n")
        f.write('<gpx version="1.1" creator="routes/route.py, from Overture Maps (© OpenStreetMap) and Terrarium heights" xmlns="http://www.topografix.com/GPX/1/1">\n')
        f.write(f'  <trk>\n    <name>{cfg["name"]}</name>\n    <trkseg>\n')
        for a, o, e in zip(lat, lon, ele):
            f.write(f'      <trkpt lat="{a:.6f}" lon="{o:.6f}"><ele>{e:.1f}</ele></trkpt>\n')
        f.write('    </trkseg>\n  </trk>\n</gpx>\n')
    print(out, f'{d[-1] / 1000:.2f} km', f'{ele.min():.0f}–{ele.max():.0f} m', f'bridges {sum(br)} of {len(br)} points')
    print('  ', ' → '.join(f'{n} {l:.0f} m' for n, l in names if l > 60))


if __name__ == '__main__':
    for rid in sys.argv[1:] or list(ROUTES):
        main(rid)
