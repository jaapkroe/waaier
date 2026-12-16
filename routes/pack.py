# The world of a route for the app: data/<id> (from bake.py) → web/worlds/<id>.bin.
#   python routes/pack.py alpe
# One gzip file: a little-endian u32 with the header's length, the header as
# JSON, and the grids after it, each at its offset (4-byte aligned).
#   heights: 10 m (the tiles are some 13 m in the Alps; the bake's 5 m adds nothing)
#   classes: 5 m, one byte each (the numbers of bake.py)
#   far:     the heights round it, when there are any
# Heights are decimetres above `base`, each the difference from the one to
# its left (the first of a row: from the first of the row above), as u16 that
# wraps round: smooth ground becomes small numbers, and gzip likes those.
# Every grid's sample (i, j) lies at x0 + (i + 0.5)·cell east, y1 − (j + 0.5)·cell north,
# in metres from (lat0, lon0).
# Away from the route the ground is drawn in cells of 20, 40 and 80 m
# (scenery.js): there only the heights it draws are kept, and straight
# between them, and far away the classes by squares. The same picture, and
# gzip makes little of it.
import gzip, json, math, os, sys
import numpy as np
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
WEB = os.path.join(HERE, '..', 'web', 'worlds')
DATA = os.environ.get('ROUTES_DATA', os.path.join(HERE, 'data'))
# How a place looks: its region (web/js/engine/looks.js's REGIONS: its houses,
# trees and ground; the country's road rules come from routes.json's land), how
# far one sees, and which signs stand along it (the Alpe's numbered hairpins,
# a post every kilometre of a climb).
PLACES = {'alpe': ('alps', 14000, 'bends km'), 'ballon': ('vosges', 9000, 'km'), 'zeeland': ('coast', 4500, ''), 'posbank': ('nl', 3500, ''),
          'cauberg': ('marl', 3500, ''), 'zevenheuvelen': ('nl', 3500, ''), 'nk2026': ('nl', 3500, ''), 'mook': ('nl', 3500, ''),
          'nijmegen': ('nl', 3000, ''),
          'kwaremont': ('flemish', 3500, ''), 'huy': ('meuse', 3000, ''), 'ventoux': ('med', 14000, 'km'), 'arenberg': ('flemish', 3500, ''),
          'angliru': ('asturias', 9000, 'km'), 'calobra': ('mallorca', 9000, 'km'), 'stelvio': ('tyrol', 14000, 'km'), 'strade': ('med', 6000, ''),
          'furka': ('tyrol', 14000, 'km'), 'lavaux': ('vosges', 12000, ''), 'schauinsland': ('tyrol', 6000, 'km'), 'mosel': ('mosel', 4000, ''),
          'vrsic': ('tyrol', 9000, 'km'), 'bled': ('tyrol', 8000, ''), 'glockner': ('tyrol', 14000, 'km'), 'kitzhorn': ('tyrol', 9000, 'km'),
          'patios': ('andes', 9000, 'km'), 'chinesa': ('rio', 6000, 'km'), 'chapman': ('cape', 9000, ''), 'kigali': ('rwanda', 4000, ''),
          'azami': ('japan', 12000, 'km'), 'japancup': ('japan', 5000, ''), 'willunga': ('dry', 9000, ''), 'crown': ('otago', 14000, 'km'),
          'hawkhill': ('california', 9000, ''), 'montroyal': ('america', 4000, '')}
# From how far off the route every tile is drawn in cells of 20, 40 and 80 m
# (2, 4 and 8 samples): a tile, 160 m across, beyond scenery.js's 200, 700
# and 1800 m.
FAR = ((450, 2), (950, 4), (2050, 8))
# The classes in squares of 40 and 80 m (in samples of 5 m): beyond the trees
# (1300 m) and where the cells are 80 m.
SQUARES = ((1350, 8), (2050, 16))
# The worlds whose grids are kept coarse away from the route: those packed since.
COARSE = ('kwaremont', 'huy', 'ventoux', 'arenberg', 'angliru', 'calobra', 'stelvio', 'strade', 'furka', 'lavaux', 'schauinsland',
          'mosel', 'vrsic', 'bled', 'glockner', 'kitzhorn', 'patios', 'chinesa', 'chapman', 'kigali', 'azami', 'japancup', 'willunga', 'crown',
          'hawkhill', 'montroyal')
M = 111195.08
SEA = 9  # bake.py's class of the sea


def terrarium(path):
    a = np.asarray(Image.open(path).convert('RGB')).astype(np.float64)
    return a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768


def heights(h, base=None):
    base = float(np.floor(h.min()) - 1) if base is None else base
    q = np.clip(np.round((h - base) * 10), 0, 65535).astype(np.int64)
    d = np.empty_like(q)
    d[:, 1:] = q[:, 1:] - q[:, :-1]
    d[0, 0] = q[0, 0]
    d[1:, 0] = q[1:, 0] - q[:-1, 0]
    return base, (d % 65536).astype('<u2').tobytes()


def route(rid, lat0, lon0):
    """The route's points in metres from (lat0, lon0), as web/roads/<id>.json has them, and its country (routes.json)."""
    web = os.path.join(HERE, '..', 'web')
    for p in json.load(open(os.path.join(web, 'routes.json'))):
        if p['id'] == rid:
            road = json.load(open(os.path.join(web, 'roads', rid + '.json')))
            lat, lon = np.cumsum(road['lat']) / 1e5, np.cumsum(road['lon']) / 1e5
            return (lon - lon0) * M * math.cos(math.radians(lat0)), (lat - lat0) * M, p.get('land')
    return None, None, None


def near_route(xs, ys, x0, y1, cell, w, h, far):
    """Which cells of a grid lie within `far` m of the route."""
    m = Image.new('L', (w, h), 0)
    d, r = ImageDraw.Draw(m), far / cell
    pts = [((x - x0) / cell, (y1 - y) / cell) for x, y in zip(xs, ys)]
    d.line(pts, fill=1, width=int(2 * r), joint='curve')
    for x, y in (pts[0], pts[-1]):
        d.ellipse((x - r, y - r, x + r, y + r), fill=1)
    return np.asarray(m, bool)


def coarse(a, k, base):
    """Every k-th height of a (and the last), to k² dm above base, and straight between them:
    then each step between two of them is whole decimetres, the same all the way."""
    def axis(n):
        keep = np.unique(np.r_[np.arange(0, n, k), n - 1])
        i1 = np.clip(np.searchsorted(keep, np.arange(n), side='right'), 1, len(keep) - 1)
        return keep, i1 - 1, i1, (np.arange(n) - keep[i1 - 1]) / (keep[i1] - keep[i1 - 1])
    (jk, j0, j1, fy), (ik, i0, i1, fx) = axis(a.shape[0]), axis(a.shape[1])
    q = k * k / 10
    small = base + np.round((a[jk][:, ik] - base) / q) * q
    fy, fx = fy[:, None], fx[None, :]
    return (small[j0][:, i0] * (1 - fx) * (1 - fy) + small[j0][:, i1] * fx * (1 - fy) + small[j1][:, i0] * (1 - fx) * fy + small[j1][:, i1] * fx * fy)


def ashore(h, country, sea):
    """Below 0 m the tiles give the floor of the sea, or an error of theirs: nothing lies lower. Only in the
    Netherlands does land, behind the dikes: there only the sea (where `sea` is true) is lifted to 0 m."""
    return np.where(sea if country == 'NL' else True, np.maximum(h, 0), h)


def pack(rid):
    src = os.path.join(DATA, rid)
    land = json.load(open(os.path.join(src, 'land.json')))
    xs, ys, country = route(rid, land['lat0'], land['lon0'])
    cls = np.asarray(Image.open(os.path.join(src, 'class.png')), np.uint8)
    dem = ashore(terrarium(os.path.join(src, 'dem.png')), country, cls == SEA)
    h, w = dem.shape
    # 5 m → 10 m: the mean of each 2 × 2, then once more a 3 × 3 mean for the
    # facets of the tiles.
    h2, w2 = h // 2, w // 2
    near = dem[:h2 * 2, :w2 * 2].reshape(h2, 2, w2, 2).mean((1, 3))
    p = np.pad(near, 1, mode='edge')
    near = sum(p[1 + a:1 + a + h2, 1 + b:1 + b + w2] for a in (-1, 0, 1) for b in (-1, 0, 1)) / 9
    base = float(np.floor(near.min()) - 1)
    if rid in COARSE and xs is not None:
        out = near.copy()
        for far, k in FAR:
            away = ~near_route(xs, ys, land['x0'], land['y1'], land['cell'] * 2, w2, h2, far)
            out[away] = coarse(near, k, base)[away]
        near = out
        out = cls.copy()
        for far, k in SQUARES:
            away = ~near_route(xs, ys, land['x0'], land['y1'], land['cell'], w, h, far)
            blocks = np.repeat(np.repeat(cls[k // 2::k, k // 2::k], k, 0), k, 1)[:h, :w]
            out[away] = np.pad(blocks, ((0, h - blocks.shape[0]), (0, w - blocks.shape[1])), mode='edge')[away]
        cls = out
    base, near_bytes = heights(near, base)
    grids = [('near', near_bytes), ('cls', cls.tobytes())]
    head = {
        'v': 1, 'id': rid, 'lat0': land['lat0'], 'lon0': land['lon0'], 'land': country or '',
        'style': PLACES.get(rid, ('nl', 3500, ''))[0], 'fog': PLACES.get(rid, ('nl', 3500, ''))[1], 'signs': PLACES.get(rid, ('nl', 3500, ''))[2],
        # Shown under the world, as the sources ask.
        'by': '© OpenStreetMap, Overture Maps, ESA WorldCover, Mapzen',
        'near': {'x0': land['x0'], 'y1': land['y1'], 'cell': land['cell'] * 2, 'w': w2, 'h': h2, 'base': base},
        'cls': {'x0': land['x0'], 'y1': land['y1'], 'cell': land['cell'], 'w': w, 'h': h},
        'far': None,
        # [x, y, length, width, angle, height, roof ('' where the map has none), kind, more?]; [x, y]; [class, surface, [[x, y]…], bridge?];
        # per route point [class, surface]
        # more: {use (cafe, hotel, church, museum, shop, monument), n (its name), poly (its outline), f (floors),
        #        fc, rc (facade and roof colours), fm, rm (their materials), rh (roof height), min, h (the height is measured), s}
        'houses': [x[:8] + ([x[9]] if len(x) > 9 and x[9] else []) for x in land['houses']], 'trees': land['trees'], 'roads': land['roads'], 'own': land['own'],
        # parts (bake.py's with_parts): [[[x, y]…], height, min, roof, roof height, facade colour, roof colour];
        # [x, y, kind, name]; [kind, x, y, height?];
        # [kind, [[x, y]…]] for hedges, walls, fences, power lines, lifts, streams and rails (bridge?);
        # [x, y, name, kind, class]
        'parts': land.get('parts', []), 'pois': land.get('pois', []), 'points': land.get('points', []),
        'lines': land.get('lines', []), 'streams': land.get('streams', []), 'rails': land.get('rails', []), 'towns': land.get('towns', []),
    }
    if land.get('far'):
        f = land['far']
        fh = ashore(terrarium(os.path.join(src, 'far.png')), country, False)
        fbase, far_bytes = heights(fh)
        # bake.py puts the far samples on the corners; here they are centres.
        head['far'] = {'x0': f['x0'] - f['cell'] / 2, 'y1': f['y1'] + f['cell'] / 2, 'cell': f['cell'], 'w': f['w'], 'h': f['h'], 'base': fbase}
        grids.append(('far', far_bytes))
    # The offsets go into the header, whose length moves them: until they stay.
    while True:
        text = json.dumps(head, separators=(',', ':')).encode()
        at, moved = (4 + len(text) + 3) // 4 * 4, False
        for name, b in grids:
            moved |= head[name].get('at') != at
            head[name]['at'] = at
            at = (at + len(b) + 3) // 4 * 4
        if not moved:
            break
    body = bytearray(len(text).to_bytes(4, 'little') + text)
    for name, b in grids:
        body += b'\0' * (head[name]['at'] - len(body))
        body += b
    os.makedirs(WEB, exist_ok=True)
    out = os.path.join(WEB, rid + '.bin')
    with open(out, 'wb') as f:
        f.write(gzip.compress(bytes(body), 9, mtime=0))
    print(out, f'{len(body) / 1e6:.1f} MB → {os.path.getsize(out) / 1e6:.2f} MB', f'near {w2}×{h2}', f'classes {w}×{h}', *(f'{k} {len(head[k])}' for k in ('houses', 'trees', 'points', 'lines', 'pois', 'towns')))


for rid in sys.argv[1:] or list(PLACES):
    pack(rid)
