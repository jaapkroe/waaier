# A route over the roads of Overture Maps (from OpenStreetMap), as a GPX file
# next to this one, for routes.mjs: through the points of its entry (`way` in
# <id>.json, README.md), the way a cyclist would: cycle paths first, big roads
# last, no motorways, no tunnels.
#
#   python routes/route.py freiburg groesbeek
#
# Heights from Terrarium tiles, as the worlds have. A bridge's heights are
# drawn straight from one end to the other, with a gentle rise over a long
# one: the height map has the river under it, not the deck. A tunnel's are
# straight too: there it has the hill on top.
import json, math, os, subprocess, sys, heapq, urllib.request
import numpy as np
import pyarrow.dataset as ds
import pyarrow.compute as pc
from pyarrow import fs
from PIL import Image
from xml.sax.saxutils import escape
import shapely

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.environ.get('ROUTES_DATA', os.path.join(HERE, 'data'))
# Overture's release and the height tiles: routes/bake.mjs's RELEASE and TERRARIUM.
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
# Against a one-way street a metre costs so many times as much, unless a way's
# costs say otherwise (`against`): of a road in two halves the route takes the
# one that goes its way. Whether cyclists may ride it the other way Overture
# does not say.
AGAINST = 3
# What a way's `roads` names; its `costs` go over them, or stand alone.
ROADS = {None: {}, 'bike': BIKE, 'road': ROAD, 'pass': PASS}


def entry(rid):
    # entry.mjs reads it and says what is wrong with it.
    out = subprocess.run(['node', os.path.join(HERE, 'entry.mjs'), rid], stdout=subprocess.PIPE)
    if out.returncode:
        sys.exit(1)
    return json.loads(out.stdout)


def against(rules, way, a, b):
    """Whether one may not ride a segment `way` ('forward', 'backward') between fractions a and b."""
    return any(f['access_type'] == 'denied' and (f['when'] or {}).get('heading') == way and not f['when'].get('mode') and
               (f['between'] is None or (f['between'][0] < b and f['between'][1] > a)) for f in rules or [])


def segments(bbox):
    s3 = fs.S3FileSystem(anonymous=True, region='us-west-2')
    d = ds.dataset(OVERTURE + 'theme=transportation/type=segment', filesystem=s3, format='parquet')
    w, s, e, n = bbox
    f = ((pc.field('bbox', 'xmin') < e) & (pc.field('bbox', 'xmax') > w) & (pc.field('bbox', 'ymin') < n) &
         (pc.field('bbox', 'ymax') > s) & (pc.field('subtype') == 'road'))
    return d.to_table(columns=['id', 'class', 'names', 'connectors', 'road_flags', 'access_restrictions', 'geometry'], filter=f).to_pylist()


def main(rid):
    route = entry(rid)
    if 'way' not in route:
        sys.exit(f'routes/{rid}.json: way is missing: its road is not over the roads of Overture Maps')
    cfg = route['way']
    roads = {**ROADS[cfg.get('roads')], **cfg.get('costs', {})}
    dearer = roads.pop('against', AGAINST)
    lat0 = (cfg['bbox'][1] + cfg['bbox'][3]) / 2
    kx = M * math.cos(math.radians(lat0))
    xy = lambda lon, lat: (lon * kx, lat * M)
    # The graph: connectors, joined by the bits of road between them.
    edges, at = {}, {}
    for r in segments(cfg['bbox']):
        cost = roads.get(r['class'])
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
        spans = [(f['between'] or [0, 1], kind) for f in flags for kind in ('is_bridge', 'is_tunnel') if kind in f['values']]
        # How long the tunnels are between fractions a and b: a short one
        # (under the road itself, in a knot) may be ridden where asked.
        def tunnel(flags, a, b):
            return sum(max(0, min(b, (f['between'] or [0, 1])[1]) - max(a, (f['between'] or [0, 1])[0])) * L for f in flags if 'is_tunnel' in f['values'])
        def piece(a, b):
            # The points from fraction a to fraction b of the way along, each
            # with whether it is on a bridge or in a tunnel.
            da, db = a * L, b * L
            ds_ = [da] + [d for d in run if da < d < db] + [db]
            return [(np.interp(d, run, p[:, 0]), np.interp(d, run, p[:, 1]), next((kind for (lo, hi), kind in spans if lo <= d / L <= hi), None)) for d in ds_]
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
            for u, v, line, way in ((c0['connector_id'], c1['connector_id'], pts, 'forward'), (c1['connector_id'], c0['connector_id'], pts[::-1], 'backward')):
                old, wrong = edges.setdefault(u, {}).get(v), against(r['access_restrictions'], way, c0['at'], c1['at'])
                weight = length * cost * (dearer if wrong else 1)
                if old is None or old[0] > weight:
                    edges[u][v] = (weight, line, f"{(r['names'] or {}).get('primary') or '-'} ({r['class']})", length, wrong)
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
    good = [c for c in big if min(w / max(1e-9, length) for w, _, _, length, _ in edges[c].values()) <= 2.5]
    near = lambda lat, lon: min(good, key=lambda c: (at[c][0] - lon * kx) ** 2 + (at[c][1] - lat * M) ** 2)
    stops = [near(*v) for v in cfg['via']]
    line, bridges, names, wrong, gone = [], [], [], [], 0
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
            name, length, back = edges[u][v][2:]
            if back and wrong and wrong[-1][1] == gone:
                wrong[-1][1] += length
            elif back:
                wrong.append([gone, gone + length])
            gone += length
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
    # The point of the road nearest to a place.
    nearest = lambda a, o: int(np.argmin((lat - a) ** 2 + ((lon - o) * kx / M) ** 2))
    # On a road cut into a cliff the heights of the slope above and the sea
    # below get in: the median over `median` m keeps the road's, all along it
    # or, [m, place, place], between two places.
    if cfg.get('median'):
        over, *part = cfg['median'] if isinstance(cfg['median'], list) else [cfg['median']]
        k = max(1, int(over / 10))
        p = np.pad(ele, k, mode='edge')
        ka, kb = sorted(nearest(*q) for q in part) if part else (0, len(ele))
        ele[ka:kb] = np.median(np.lib.stride_tricks.sliding_window_view(p, 2 * k + 1), axis=1)[ka:kb]
    # A climb ends at its top: the col, not the road down beyond it.
    if cfg.get('top'):
        k = int(np.argmax(ele)) + 1
        pts, br, lat, lon, ele = pts[:k], br[:k], lat[:k], lon[:k], ele[:k]
    d = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(np.array(pts), axis=0).T))])
    # Where the map has a bridge only in part (the Golden Gate's sidewalk):
    # from the point nearest one end to the one nearest the other, and how far
    # it rises in the middle, m, where that is not the slight rise of the others.
    rises = {}
    # From point ka of the road to kb, and wherever else it rides there, one way
    # or the other: over a bridge there and back.
    def passes(ka, kb):
        ka, kb = sorted((ka, kb))
        by = lambda k: np.hypot((lat - lat[k]) * M, (lon - lon[k]) * kx) < 20
        ends = [[i for i in range(1, len(d)) if on[i] and not on[i - 1]] for on in (by(ka), by(kb))]
        long = d[kb] - d[ka]
        more = [(min(i, j), max(i, j)) for i in ends[0] for j in ends[1]]
        return [(ka, kb)] + [(i, j) for i, j in more if (i > kb or j < ka) and abs(d[j] - d[i] - long) < 40]
    for (a0, o0), (a1, o1), *up in cfg.get('over', []):
        for ka, kb in passes(nearest(a0, o0), nearest(a1, o1)):
            br[ka:kb + 1] = ['is_bridge'] * (kb + 1 - ka)
            if up:
                rises[ka] = up[0]
    i = 0
    while i < len(br):
        if not br[i]:
            i += 1
            continue
        j = i
        while j < len(br) and br[j] == br[i]:
            j += 1
        a, b = max(0, i - 1), min(len(br) - 1, j)
        span = d[b] - d[a]
        if span > 0:
            t = (d[a:b + 1] - d[a]) / span
            slight = min(6, span * 0.008) if br[i] == 'is_bridge' else 0
            rise = next((rises[k] for k in range(i, j) if k in rises), slight)
            ele[a:b + 1] = ele[a] + (ele[b] - ele[a]) * t + rise * np.sin(np.pi * t)
        i = j
    out = os.path.join(HERE, rid + '.gpx')
    with open(out, 'w', encoding='utf-8') as f:
        f.write("<?xml version='1.0' encoding='UTF-8'?>\n")
        f.write('<gpx version="1.1" creator="routes/route.py, from Overture Maps (© OpenStreetMap) and Terrarium heights" xmlns="http://www.topografix.com/GPX/1/1">\n')
        f.write(f'  <trk>\n    <name>{escape(route["name"])}</name>\n    <trkseg>\n')
        for a, o, e in zip(lat, lon, ele):
            f.write(f'      <trkpt lat="{a:.6f}" lon="{o:.6f}"><ele>{e:.1f}</ele></trkpt>\n')
        f.write('    </trkseg>\n  </trk>\n</gpx>\n')
    print(out, f'{d[-1] / 1000:.2f} km', f'{ele.min():.0f}–{ele.max():.0f} m', f'bridges {sum(map(bool, br))} of {len(br)} points')
    print('  ', ' → '.join(f'{n} {l:.0f} m' for n, l in names if l > 60))
    if wrong:
        print('   against the traffic:', ', '.join(f'{a:.0f}–{b:.0f} m' for a, b in wrong))


if __name__ == '__main__':
    for rid in sys.argv[1:]:
        main(rid)
