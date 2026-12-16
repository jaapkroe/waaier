# Bakes a route's world for pack.py: the ground's height, what covers it
# (forest, heath, water, houses...), the buildings, trees, hedges and walls,
# the other roads near the route, and the class and surface of the route's
# own road at each of its points. In Python because Overture Maps comes as
# GeoParquet. The routes as web/roads/<id>.json has them (routes.mjs makes it).
#
#   python routes/bake.py [route ...]       → data/<id>/ (ROUTES_DATA)
#
# Data: Overture Maps 2026-11-18 (from OpenStreetMap, ODbL; land cover from
# ESA WorldCover, CC BY 4.0) and Terrarium elevation tiles (Mapzen/AWS
# open data: SRTM, GMTED, EU-DEM and others; see their attribution).
import io, json, math, os, sys, urllib.request
import numpy as np
from PIL import Image, ImageDraw
import pyarrow.dataset as ds
import pyarrow.compute as pc
from pyarrow import fs
import shapely
import shapely.ops
from shapely.geometry import LineString, Point, box

HERE = os.path.dirname(os.path.abspath(__file__))
# What is baked, and the tiles of heights, outside git.
DATA = os.environ.get('ROUTES_DATA', os.path.join(HERE, 'data'))
OVERTURE = 'overturemaps-us-west-2/release/2026-11-18.0/'
TILES = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'
M = 111195.08  # m per degree of latitude, as route.js
CELL = 5.0     # m per cell of the ground grids

# What covers the ground; the renderer has the colours.
GRASS, FARM, MEADOW, FOREST, HEATH, SAND, ROCK, TOWN, WATER, SEA, SNOW, WET, ORCHARD, PAVED, PARK, SCRUB, CEMETERY, PITCH, VINEYARD = range(19)
HOUSES = 450   # m from the route: buildings (a route's `houses` in a dense town)
THINGS = 300   # m: street furniture, fences, hedges, ditches, places
TALL = 1500    # m: what is seen from afar (towers, pylons and their lines, lifts)
ROADS = 600    # m: other roads and railways

# Places (Overture's basic_category) → what a building is used as, or what
# stands there: a terrace, a shop window, a hotel, a church, a monument.
def poi_kind(cat):
    if not cat:
        return None
    if cat in ('cafe', 'coffee_shop', 'bar', 'pub', 'casual_eatery', 'restaurant', 'fast_food_restaurant', 'ice_cream_shop', 'brewery', 'beer_garden', 'wine_bar', 'bakery', 'tea_room', 'food_truck_stand'):
        return 'cafe'
    if cat in ('hotel', 'lodging', 'bed_and_breakfast', 'resort', 'motel', 'hostel', 'inn', 'private_lodging'):
        return 'hotel'
    if cat in ('christian_place_of_worship', 'religious_organization', 'place_of_worship', 'church_cathedral'):
        return 'church'
    if cat in ('monument', 'memorial_site', 'historic_site', 'landmark_and_historical_building', 'castle'):
        return 'monument'
    if cat in ('museum', 'art_gallery'):
        return 'museum'
    if cat.endswith('_store') or cat in ('shopping', 'supermarket', 'convenience_store', 'pharmacy_and_drug_store', 'bicycle_shop'):
        return 'shop'
    return None


def num(v):
    try:
        return float(str(v).split()[0].replace(',', '.'))
    except (TypeError, ValueError, IndexError):
        return None


# Infrastructure kept as points (street furniture, towers) and as lines.
POINTS = {'street_lamp', 'bollard', 'bench', 'bus_stop', 'traffic_signals', 'crossing', 'waste_basket', 'artwork', 'viewpoint',
          'information', 'communication_tower', 'mobile_phone_tower', 'bell_tower', 'defensive', 'lighting', 'water_tower', 'lighthouse',
          'observation', 'cooling', 'power_tower', 'power_pole', 'generator', 'pylon', 'aerialway_station', 'cattle_grid', 'gate',
          'lift_gate', 'cycle_barrier', 'flagpole', 'cross', 'wayside_cross', 'wayside_shrine', 'fountain', 'bicycle_parking'}
LINES = {'hedge', 'wall', 'fence', 'guard_rail', 'retaining_wall', 'city_wall', 'jersey_barrier', 'power_line', 'minor_line',
         'gondola', 'chair_lift', 'cable_car', 'drag_lift', 'platter', 't-bar', 'rope_tow', 'mixed_lift', 'goods'}
TALLS = {'communication_tower', 'mobile_phone_tower', 'bell_tower', 'water_tower', 'lighthouse', 'observation', 'cooling', 'power_tower',
         'generator', 'pylon', 'power_line', 'gondola', 'chair_lift', 'cable_car', 'drag_lift', 'platter', 't-bar', 'mixed_lift', 'goods', 'defensive'}

ROUTES = {
    'alpe': dict(margin=3000, zoom=13, far=True),
    'zeeland': dict(margin=900, zoom=14, far=False),
    'posbank': dict(margin=900, zoom=14, far=False),
    'cauberg': dict(margin=900, zoom=14, far=False),
    'zevenheuvelen': dict(margin=900, zoom=14, far=False),
    'nk2026': dict(margin=900, zoom=14, far=False),
    'ballon': dict(margin=3000, zoom=14, far=True),
    'nijmegen': dict(margin=900, zoom=15, far=False),
    'mook': dict(margin=900, zoom=15, far=False),
    'kwaremont': dict(margin=900, zoom=15, far=False),
    'huy': dict(margin=900, zoom=15, far=False),
    'ventoux': dict(margin=2500, zoom=13, far=True),
    'arenberg': dict(margin=900, zoom=15, far=False),
    'angliru': dict(margin=2500, zoom=14, far=True),
    'calobra': dict(margin=2000, zoom=14, far=True),
    'stelvio': dict(margin=2500, zoom=13, far=True),
    'strade': dict(margin=1200, zoom=14, far=False),
    'furka': dict(margin=2500, zoom=13, far=True),
    'lavaux': dict(margin=1500, zoom=15, far=True),
    'schauinsland': dict(margin=2000, zoom=14, far=True),
    'mosel': dict(margin=1200, zoom=15, far=False),
    'vrsic': dict(margin=2500, zoom=13, far=True),
    'bled': dict(margin=1000, zoom=15, far=True),
    'glockner': dict(margin=2500, zoom=13, far=True),
    'kitzhorn': dict(margin=2000, zoom=14, far=True),
    'patios': dict(margin=2000, zoom=14, far=True),
    'chinesa': dict(margin=1500, zoom=15, far=True),
    'chapman': dict(margin=1500, zoom=15, far=True),
    'kigali': dict(margin=1000, zoom=15, far=True, houses=110),
    'azami': dict(margin=2500, zoom=14, far=True),
    'japancup': dict(margin=1200, zoom=15, far=True),
    'willunga': dict(margin=1500, zoom=15, far=True),
    'crown': dict(margin=2500, zoom=13, far=True),
    'hawkhill': dict(margin=1500, zoom=15, far=True),
    'montroyal': dict(margin=900, zoom=15, far=False),
}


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


def terrarium(h):
    v = np.clip(h + 32768, 0, 65535.99)
    r = np.floor(v / 256)
    g = np.floor(v - r * 256)
    b = np.floor((v - r * 256 - g) * 256)
    return Image.fromarray(np.stack([r, g, b], -1).astype(np.uint8), 'RGB')


def read(theme, bbox, cols):
    s3 = fs.S3FileSystem(anonymous=True, region='us-west-2')
    d = ds.dataset(OVERTURE + theme, filesystem=s3, format='parquet')
    w, s, e, n = bbox
    f = (pc.field('bbox', 'xmin') < e) & (pc.field('bbox', 'xmax') > w) & (pc.field('bbox', 'ymin') < n) & (pc.field('bbox', 'ymax') > s)
    t = d.to_table(columns=[c for c in cols if c in d.schema.names], filter=f)
    rows = t.to_pylist()
    for r in rows:
        r['geom'] = shapely.from_wkb(r.pop('geometry'))
    return rows


def land_class(theme, sub, cls, row):
    if theme == 'cover':
        # Shrubs seen from space are hedges, scrub and young wood: heather is
        # only where the map says heath.
        return {'forest': FOREST, 'grass': MEADOW, 'crop': FARM, 'shrub': SCRUB, 'urban': TOWN, 'barren': ROCK,
                'snow': SNOW, 'wetland': WET, 'moss': MEADOW, 'mangrove': WET}.get(sub)
    if theme == 'use':
        if sub == 'agriculture':
            return {'farmland': FARM, 'meadow': MEADOW, 'orchard': ORCHARD, 'vineyard': VINEYARD, 'farmyard': TOWN}.get(cls, FARM)
        if sub in ('residential',):
            return TOWN
        if sub in ('developed', 'transportation', 'military', 'construction', 'education', 'medical', 'religious'):
            return PAVED if cls in ('industrial', 'retail', 'commercial', 'parking', 'railway') else TOWN
        if sub == 'cemetery':
            return CEMETERY
        if sub == 'recreation' and cls == 'pitch':
            return PITCH
        if sub in ('managed', 'recreation', 'park', 'golf', 'campground', 'entertainment'):
            return PARK
        if sub == 'horticulture':
            return VINEYARD if cls == 'vineyard' else ORCHARD
        return None
    if theme == 'land':
        if sub in ('forest', 'tree') and row['geom'].geom_type.endswith('Polygon'):
            return FOREST
        if sub == 'shrub':
            return HEATH if cls in ('heath', 'heathland') else SCRUB
        if sub in ('sand',) or cls in ('beach', 'dune', 'sand'):
            return SAND
        if cls in ('bare_rock', 'scree', 'stone', 'cliff', 'shingle', 'rock', 'rocks'):
            return ROCK
        if sub == 'glacier' or cls == 'glacier':
            return SNOW
        if sub == 'wetland':
            return WET
        if sub == 'grass':
            return MEADOW
        return None
    if theme == 'water':
        if not row['geom'].geom_type.endswith('Polygon'):
            return None
        return SEA if (row.get('is_salt') or sub in ('ocean', 'physical') or cls in ('sea', 'ocean', 'bay', 'strait')) else WATER
    return None


def route_points(p):
    """A route's points as the app unpacks them (route.js): its latitudes and longitudes."""
    return {'lat': (np.cumsum(p['lat']) / 1e5).tolist(), 'lon': (np.cumsum(p['lon']) / 1e5).tolist()}


def surface_at(rules, f):
    """The surface at f (0 to 1) along a segment: Overture's road_surface, each over its stretch (between) or all of it."""
    for r in rules or []:
        a, b = r['between'] or (0, 1)
        if a - 1e-6 <= f <= b + 1e-6:
            return r['value']
    return None


def ways(bbox, wide, line, local, xs, ys):
    """The other roads and railways within ROADS m, and the route's own road at each of its points: [class, surface]."""
    roads = []
    mine = []
    rails = []
    every = []
    for s in read('theme=transportation/type=segment', bbox, ['subtype', 'class', 'subclass', 'geometry', 'road_surface', 'road_flags', 'rail_flags']):
        if s['subtype'] not in ('road', 'rail') or not s['geom'].intersects(wide):
            continue
        g = local(s['geom'])
        if s['subtype'] == 'rail':
            flags = s.get('rail_flags') or s.get('road_flags') or []
            if s['class'] in ('subway',) or any('is_tunnel' in f['values'] and not f['between'] for f in flags):
                continue
            br = any('is_bridge' in f['values'] for f in flags)
            rails.append([s['class'] or '', [[round(x, 1), round(y, 1)] for x, y in g.coords]] + ([1] if br else []))
            continue
        surf = (s['road_surface'] or [{}])[0].get('value') if s['road_surface'] else None
        every.append((g, s['road_surface']))
        # Along the route for most of its length: the road the route is.
        pts = [g.interpolate(k) for k in np.linspace(0, g.length, max(2, int(g.length / 10)))]
        on = sum(line.distance(p) < 4 for p in pts) / len(pts)
        if on > 0.6:
            mine.append((g, s['class'], s['road_surface']))
            continue
        # A bridge's stretch apart, marked: it is not on the ground under it;
        # a tunnel's left out.
        flags = s['road_flags'] or []
        spans = sorted(tuple(f['between'] or (0, 1)) for f in flags if 'is_bridge' in f['values'])
        tunnels = [tuple(f['between'] or (0, 1)) for f in flags if 'is_tunnel' in f['values']]
        cuts, at = [], 0
        for a, b in spans:
            if a > at:
                cuts.append((at, a, False))
            cuts.append((max(a, at), b, True))
            at = max(at, b)
        if at < 1:
            cuts.append((at, 1, False))
        for a, b, bridge in cuts:
            if b - a < 1e-6 or any(ta <= a + 1e-6 and tb >= b - 1e-6 for ta, tb in tunnels):
                continue
            part = shapely.ops.substring(g, a, b, normalized=True)
            if part.geom_type != 'LineString' or part.length < 1:
                continue
            roads.append([s['class'], surf, [[round(x, 1), round(y, 1)] for x, y in part.coords]] + ([1] if bridge else ([0] if s.get('subclass') == 'sidewalk' else [])) + (['sidewalk'] if s.get('subclass') == 'sidewalk' else []))
    # The route's own road at each of its points (10 m apart): the class of
    # the road it is, and the surface there, which can change along a road.
    # Where the route rides only a part of a road, its class is not known,
    # its surface is: of the nearest road within 5 m that runs the same way.
    own = []
    tree = shapely.STRtree([g for g, _ in every]) if every else None
    for i, (x, y) in enumerate(zip(xs, ys)):
        p = Point(x, y)
        best = min(mine, key=lambda m: m[0].distance(p), default=None)
        if best is not None and best[0].distance(p) < 8:
            own.append([best[1], surface_at(best[2], best[0].project(p, normalized=True))])
            continue
        a, b = max(0, i - 1), min(len(xs) - 1, i + 1)
        dx, dy = xs[b] - xs[a], ys[b] - ys[a]
        surf, near = None, 5
        for k in tree.query(p.buffer(5)) if tree is not None else []:
            g, rules = every[k]
            d = g.distance(p)
            if d >= near:
                continue
            t = g.project(p)
            q, r = g.interpolate(max(0, t - 3)), g.interpolate(min(g.length, t + 3))
            ex, ey = r.x - q.x, r.y - q.y
            if abs(dx * ex + dy * ey) > 0.9 * math.hypot(dx, dy) * math.hypot(ex, ey):
                surf, near = surface_at(rules, t / g.length if g.length else 0), d
        own.append([None, surf])
    return roads, rails, own


def main():
    web = os.path.join(HERE, '..', 'web')
    routes = {p['id']: route_points(json.load(open(os.path.join(web, 'roads', p['id'] + '.json'))))
              for p in json.load(open(os.path.join(web, 'routes.json')))}
    want = sys.argv[1:] or list(ROUTES)
    out_root = DATA
    for rid in want:
        cfg = ROUTES[rid]
        r = routes[rid]
        lat0, lon0 = r['lat'][0], r['lon'][0]
        kx = M * math.cos(math.radians(lat0))
        to_xy = lambda lon, lat: ((lon - lon0) * kx, (lat - lat0) * M)
        xs = [(lo - lon0) * kx for lo in r['lon']]
        ys = [(la - lat0) * M for la in r['lat']]
        mg = cfg['margin']
        x0, x1 = math.floor((min(xs) - mg) / CELL) * CELL, math.ceil((max(xs) + mg) / CELL) * CELL
        y0, y1 = math.floor((min(ys) - mg) / CELL) * CELL, math.ceil((max(ys) + mg) / CELL) * CELL
        W, H = int((x1 - x0) / CELL), int((y1 - y0) / CELL)
        bbox = (lon0 + x0 / kx, lat0 + y0 / M, lon0 + x1 / kx, lat0 + y1 / M)
        print(rid, f'{W}x{H} cells', bbox, flush=True)
        line_ll = LineString(list(zip(r['lon'], r['lat'])))
        line = LineString(list(zip(xs, ys)))
        local = lambda g: shapely.transform(g, lambda c: np.column_stack(((c[:, 0] - lon0) * kx, (c[:, 1] - lat0) * M)))
        clip = box(*bbox)

        # The ground: row 0 is the north edge.
        gx = x0 + (np.arange(W) + 0.5) * CELL
        gy = y1 - (np.arange(H) + 0.5) * CELL
        GX, GY = np.meshgrid(gx, gy)
        dem = heights(lat0 + GY / M, lon0 + GX / kx, cfg['zoom'])

        cls = np.full((H, W), GRASS, np.uint8)

        def paint(geom, c):
            if geom.is_empty:
                return
            polys = [geom] if geom.geom_type == 'Polygon' else [g for g in getattr(geom, 'geoms', []) if g.geom_type == 'Polygon']
            for p in polys:
                minx, miny, maxx, maxy = p.bounds
                i0, i1 = max(0, int((minx - x0) / CELL)), min(W, int((maxx - x0) / CELL) + 1)
                j0, j1 = max(0, int((y1 - maxy) / CELL)), min(H, int((y1 - miny) / CELL) + 1)
                if i1 <= i0 or j1 <= j0:
                    continue
                m = Image.new('1', (i1 - i0, j1 - j0), 0)
                dr = ImageDraw.Draw(m)
                ring = lambda cs: [((x - x0) / CELL - i0, (y1 - y) / CELL - j0) for x, y in cs]
                dr.polygon(ring(p.exterior.coords), fill=1)
                for h in p.interiors:
                    dr.polygon(ring(h.coords), fill=0)
                a = np.asarray(m, bool)
                cls[j0:j1, i0:i1][a] = c

        # Sea where no land is: the coast's land polygons, when there are any.
        landpolys = []
        layers = []
        for theme, path in (('cover', 'theme=base/type=land_cover'), ('use', 'theme=base/type=land_use'), ('land', 'theme=base/type=land'), ('water', 'theme=base/type=water')):
            rows = read(path, bbox, ['subtype', 'class', 'geometry', 'is_salt'])
            print(' ', theme, len(rows), flush=True)
            for row in rows:
                if theme == 'land' and row['subtype'] == 'land':
                    landpolys.append(row['geom'])
                    continue
                c = land_class(theme, row['subtype'], row.get('class'), row)
                if c is not None:
                    layers.append((theme, c, row['geom']))
        if landpolys:
            cls[:] = SEA
            for g in landpolys:
                paint(local(g.intersection(clip)), GRASS)
        order = {'cover': 0, 'use': 1, 'land': 2, 'water': 3}
        # Big areas first, so that a wood inside farmland stays a wood.
        layers.sort(key=lambda t: (order[t[0]], -t[2].area))
        for theme, c, g in layers:
            paint(local(g.intersection(clip)), c)

        buf = lambda m: line_ll.buffer(m / M)
        near, things, tall = buf(cfg.get('houses', HOUSES)), buf(THINGS), buf(TALL)
        # Places: what a building is used as, or what stands on its own.
        pois = []
        for pl in read('theme=places/type=place', bbox, ['basic_category', 'confidence', 'names', 'geometry']):
            k = poi_kind(pl.get('basic_category'))
            if not k or (pl['confidence'] or 0) < 0.5 or not pl['geom'].intersects(near):
                continue
            g = local(pl['geom'])
            pois.append([round(g.x, 1), round(g.y, 1), k, ((pl['names'] or {}).get('primary') or '')[:40]])
        print('  places', len(pois), flush=True)
        RANK = {'church': 5, 'hotel': 4, 'cafe': 3, 'museum': 2, 'shop': 1, 'monument': 0}
        # Buildings within HOUSES m, as rectangles with a height and a roof;
        # with their own outline where they are not rectangles.
        houses, shapes = [], []
        for b in read('theme=buildings/type=building', bbox, ['subtype', 'class', 'height', 'min_height', 'num_floors', 'roof_shape', 'roof_height', 'geometry',
                                                              'facade_color', 'roof_color', 'facade_material', 'roof_material', 'names', 'is_underground']):
            g = b['geom']
            # The piers, towers and anchorages of a bridge are no house: the app draws the bridge.
            if b.get('is_underground') or b['class'] == 'bridge_structure' or not g.intersects(near):
                continue
            g = local(g)
            if g.geom_type == 'MultiPolygon':
                g = max(g.geoms, key=lambda q: q.area)
            if g.area < 12:
                continue
            rect = g.minimum_rotated_rectangle
            cs = list(rect.exterior.coords)[:4]
            e1 = (cs[1][0] - cs[0][0], cs[1][1] - cs[0][1])
            e2 = (cs[2][0] - cs[1][0], cs[2][1] - cs[1][1])
            l1, l2 = math.hypot(*e1), math.hypot(*e2)
            ang = math.atan2(e1[1], e1[0]) if l1 >= l2 else math.atan2(e2[1], e2[0])
            ht = b['height'] or ((b['num_floors'] or 0) * 3 + 1.5 if b['num_floors'] else None)
            kind = b['class'] or ''
            if not ht:
                ht = {'garage': 2.6, 'garages': 2.6, 'shed': 2.6, 'hut': 3, 'roof': 3, 'church': 14, 'apartments': 12}.get(kind, 6.5 if g.area < 400 else 8)
            roof = b['roof_shape'] or ('gabled' if g.area < 300 and kind not in ('garage', 'garages', 'roof') else 'flat')
            c = rect.centroid
            extra = {k: v for k, v in (('s', b['subtype']), ('f', b['num_floors']), ('min', b['min_height']), ('fc', b['facade_color']), ('rc', b['roof_color']),
                                         ('fm', b['facade_material']), ('rm', b['roof_material']), ('rh', b['roof_height'])) if v}
            if b['height']:
                extra['h'] = 1
            name = (b['names'] or {}).get('primary')
            if name and kind in ('church', 'chapel', 'cathedral', 'windmill', 'castle', 'tower', 'water_tower'):
                extra['n'] = name[:40]
            if g.area / max(rect.area, 1e-6) < 0.85:
                q = g.simplify(0.4)
                ring = list(q.exterior.coords)[:-1]
                if 4 <= len(ring) <= 24:
                    extra['poly'] = [[round(x, 1), round(y, 1)] for x, y in ring]
            houses.append([round(c.x, 1), round(c.y, 1), round(max(l1, l2), 1), round(min(l1, l2), 1), round(ang, 3), round(ht, 1), roof, kind, round(float(line.distance(c)), 1), extra])
            shapes.append(g)
        # Each place in (or by) its building: the building is a café, a shop...
        tree = shapely.STRtree(shapes) if shapes else None
        free = []
        for x, y, k, name in pois:
            hit = tree.query(Point(x, y).buffer(6), predicate='intersects') if tree is not None else []
            best = min(hit, key=lambda i: shapes[i].distance(Point(x, y)), default=None)
            if best is None:
                free.append([x, y, k, name])
                continue
            ex = houses[best][9]
            if RANK[k] > RANK.get(ex.get('use'), -1):
                ex['use'] = k
                if name and k in ('cafe', 'hotel', 'church', 'museum'):
                    ex['n'] = name
        pois = free
        # Parts of buildings: towers and spires (a church's tower, mapped apart).
        parts = []
        for b in read('theme=buildings/type=building_part', bbox, ['height', 'min_height', 'roof_shape', 'roof_height', 'geometry', 'facade_color', 'roof_color']):
            g = b['geom']
            if not g.intersects(near) or not b['height']:
                continue
            g = local(g)
            if g.geom_type == 'MultiPolygon':
                g = max(g.geoms, key=lambda q: q.area)
            ring = list(g.simplify(0.3).exterior.coords)[:-1]
            if len(ring) > 24:
                continue
            parts.append([[[round(x, 1), round(y, 1)] for x, y in ring], b['height'], b['min_height'] or 0, b['roof_shape'] or '', b['roof_height'] or 0, b['facade_color'] or '', b['roof_color'] or ''])
        print('  parts', len(parts), 'free places', len(pois), flush=True)
        print('  houses', len(houses), flush=True)

        # Single trees, tree rows; street furniture, towers and pylons; hedges,
        # walls, fences, guard rails, power lines and lifts; ditches and streams.
        trees, lines, points, streams = [], [], [], []
        for row in read('theme=base/type=land', bbox, ['subtype', 'class', 'geometry']):
            if row['subtype'] != 'tree' or not row['geom'].intersects(near):
                continue
            g = local(row['geom'])
            if g.geom_type == 'Point':
                trees.append([round(g.x, 1), round(g.y, 1)])
            elif g.geom_type == 'LineString':
                for k in np.arange(0, g.length, 7):
                    p = g.interpolate(k)
                    trees.append([round(p.x, 1), round(p.y, 1)])
        for row in read('theme=base/type=infrastructure', bbox, ['subtype', 'class', 'geometry', 'height', 'source_tags']):
            g, k = row['geom'], row['class']
            if not g.intersects(tall if k in TALLS else things):
                continue
            if row['subtype'] == 'tower' and k not in POINTS:
                k = 'tower'
            tags = dict(row.get('source_tags') or [])
            more = []
            # A generator is a wind turbine (with its hub's height), or solar
            # panels on a roof: those are left out.
            if k == 'generator':
                if tags.get('generator:source') != 'wind':
                    continue
                k = 'wind_turbine'
                hub = num(tags.get('height:hub'))
                more = [round(hub, 1)] if hub else []
            if k == 'artwork' and tags.get('artwork_type') in ('statue', 'bust'):
                k = 'statue'
            if k == 'tower' and tags.get('tower:type') in ('bell_tower', 'communication', 'observation', 'cooling', 'lighting', 'defensive', 'watchtower'):
                k = {'communication': 'communication_tower', 'watchtower': 'observation'}.get(tags['tower:type'], tags['tower:type'])
            if g.geom_type == 'Point' and (k in POINTS or k in ('tower', 'wind_turbine', 'statue')):
                p = local(g)
                h = row.get('height') or num(tags.get('height'))
                points.append([k, round(p.x, 1), round(p.y, 1)] + ([round(h, 1)] if h else [0] if more else []) + more)
            elif g.geom_type == 'LineString' and k in LINES:
                lines.append([k, [[round(x, 1), round(y, 1)] for x, y in local(g).coords]])
            elif g.geom_type.endswith('Polygon') and (k in POINTS or k == 'tower'):
                p = local(g).centroid
                points.append([k, round(p.x, 1), round(p.y, 1)] + ([round(row['height'], 1)] if row.get('height') else []))
        for row in read('theme=base/type=water', bbox, ['subtype', 'class', 'geometry']):
            g = row['geom']
            if g.geom_type != 'LineString' or not g.intersects(things):
                continue
            streams.append([row['class'] or row['subtype'] or '', [[round(x, 1), round(y, 1)] for x, y in local(g).coords]])
        # Towns and villages: their names, for the sign where the road comes in.
        towns = []
        for row in read('theme=divisions/type=division', bbox, ['subtype', 'class', 'names', 'geometry']):
            if row['subtype'] not in ('locality', 'neighborhood', 'macrohood') or row['geom'].geom_type != 'Point':
                continue
            name = (row['names'] or {}).get('primary')
            if name:
                p = local(row['geom'])
                towns.append([round(p.x, 1), round(p.y, 1), name[:40], row['subtype'], row.get('class') or ''])
        print('  points', len(points), 'streams', len(streams), 'towns', len(towns), flush=True)
        print('  trees', len(trees), 'lines', len(lines), flush=True)

        roads, rails, own = ways(bbox, buf(ROADS), line, local, xs, ys)
        print('  roads', len(roads), 'rails', len(rails), flush=True)

        far = None
        if cfg['far']:
            R = 25000
            n = 250
            fx = np.linspace(-R, R, n) + (min(xs) + max(xs)) / 2
            fy = np.linspace(R, -R, n) + (min(ys) + max(ys)) / 2
            FX, FY = np.meshgrid(fx, fy)
            fh = heights(lat0 + FY / M, lon0 + FX / kx, 10)
            far = {'x0': float(fx[0]), 'y1': float(fy[0]), 'cell': float(fx[1] - fx[0]), 'w': n, 'h': n}

        out = os.path.join(out_root, rid)
        os.makedirs(out, exist_ok=True)
        terrarium(dem).save(os.path.join(out, 'dem.png'))
        Image.fromarray(cls, 'L').save(os.path.join(out, 'class.png'))
        if far:
            terrarium(fh).save(os.path.join(out, 'far.png'))
        json.dump({'id': rid, 'lat0': lat0, 'lon0': lon0, 'cell': CELL, 'x0': x0, 'y1': y1, 'w': W, 'h': H, 'far': far,
                   'houses': houses, 'parts': parts, 'pois': pois, 'points': points, 'trees': trees, 'lines': lines, 'streams': streams, 'rails': rails,
                   'towns': towns, 'roads': roads, 'own': own}, open(os.path.join(out, 'land.json'), 'w'))
        # A look at the classes, for checking.
        pal = np.array([[178, 214, 140], [222, 205, 140], [160, 205, 120], [70, 130, 80], [170, 120, 160], [235, 220, 170], [150, 145, 140],
                        [215, 190, 175], [120, 180, 220], [70, 130, 190], [250, 250, 250], [120, 170, 150], [190, 210, 110], [180, 180, 180], [140, 200, 130], [140, 165, 105], [120, 140, 120], [90, 200, 90],
                        [150, 90, 130]], np.uint8)
        prev = pal[cls]
        pim = Image.fromarray(prev, 'RGB')
        d = ImageDraw.Draw(pim)
        d.line([((x - x0) / CELL, (y1 - y) / CELL) for x, y in zip(xs, ys)], fill=(200, 30, 30), width=3)
        pim.thumbnail((1200, 1200))
        pim.save(os.path.join(out_root, f'{rid}-preview.png'))


if __name__ == '__main__':
    main()
