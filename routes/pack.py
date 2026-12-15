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
import gzip, json, os, sys
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
WEB = os.path.join(HERE, '..', 'web', 'worlds')
DATA = os.environ.get('ROUTES_DATA', os.path.join(HERE, 'data'))
# How a place looks (scenery.js's STYLE): its houses and roads, how far one
# sees, and which signs stand along it (the Alpe's numbered hairpins, a post
# every kilometre of a climb).
PLACES = {'alpe': ('alps', 14000, 'bends km'), 'ballon': ('vosges', 9000, 'km'), 'zeeland': ('coast', 4500, ''), 'posbank': ('nl', 3500, ''),
          'cauberg': ('marl', 3500, ''), 'zevenheuvelen': ('nl', 3500, ''), 'nk2026': ('nl', 3500, ''), 'mook': ('nl', 3500, ''),
          'nijmegen': ('nl', 3000, '')}


def terrarium(path):
    a = np.asarray(Image.open(path).convert('RGB')).astype(np.float64)
    return a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768


def heights(h):
    base = float(np.floor(h.min()) - 1)
    q = np.clip(np.round((h - base) * 10), 0, 65535).astype(np.int64)
    d = np.empty_like(q)
    d[:, 1:] = q[:, 1:] - q[:, :-1]
    d[0, 0] = q[0, 0]
    d[1:, 0] = q[1:, 0] - q[:-1, 0]
    return base, (d % 65536).astype('<u2').tobytes()


def pack(rid):
    src = os.path.join(DATA, rid)
    land = json.load(open(os.path.join(src, 'land.json')))
    dem = terrarium(os.path.join(src, 'dem.png'))
    cls = np.asarray(Image.open(os.path.join(src, 'class.png')), np.uint8)
    h, w = dem.shape
    # 5 m → 10 m: the mean of each 2 × 2, then once more a 3 × 3 mean for the
    # facets of the tiles.
    h2, w2 = h // 2, w // 2
    near = dem[:h2 * 2, :w2 * 2].reshape(h2, 2, w2, 2).mean((1, 3))
    p = np.pad(near, 1, mode='edge')
    near = sum(p[1 + a:1 + a + h2, 1 + b:1 + b + w2] for a in (-1, 0, 1) for b in (-1, 0, 1)) / 9
    base, near_bytes = heights(near)
    grids = [('near', near_bytes), ('cls', cls.tobytes())]
    head = {
        'v': 1, 'id': rid, 'lat0': land['lat0'], 'lon0': land['lon0'],
        'style': PLACES.get(rid, ('nl', 3500, ''))[0], 'fog': PLACES.get(rid, ('nl', 3500, ''))[1], 'signs': PLACES.get(rid, ('nl', 3500, ''))[2],
        # Shown under the world, as the sources ask.
        'by': '© OpenStreetMap, Overture Maps, ESA WorldCover, Mapzen',
        'near': {'x0': land['x0'], 'y1': land['y1'], 'cell': land['cell'] * 2, 'w': w2, 'h': h2, 'base': base},
        'cls': {'x0': land['x0'], 'y1': land['y1'], 'cell': land['cell'], 'w': w, 'h': h},
        'far': None,
        # [x, y, length, width, angle, height, roof, kind, more?]; [x, y]; [class, surface, [[x, y]…], bridge?]; per route point [class, surface]
        # more: {use (cafe, hotel, church, museum, shop, monument), n (its name), poly (its outline), f (floors),
        #        fc, rc (facade and roof colours), fm, rm (their materials), rh (roof height), min, h (the height is measured), s}
        'houses': [x[:8] + ([x[9]] if len(x) > 9 and x[9] else []) for x in land['houses']], 'trees': land['trees'], 'roads': land['roads'], 'own': land['own'],
        # [[[x, y]…], height, min, roof, roof height, facade colour, roof colour]; [x, y, kind, name]; [kind, x, y, height?];
        # [kind, [[x, y]…]] for hedges, walls, fences, power lines, lifts, streams and rails (bridge?);
        # [x, y, name, kind, class]
        'parts': land.get('parts', []), 'pois': land.get('pois', []), 'points': land.get('points', []),
        'lines': land.get('lines', []), 'streams': land.get('streams', []), 'rails': land.get('rails', []), 'towns': land.get('towns', []),
    }
    if land.get('far'):
        f = land['far']
        fh = terrarium(os.path.join(src, 'far.png'))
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
