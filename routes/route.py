# A route over the roads of Overture Maps (from OpenStreetMap), as a GPX file
# next to this one, for routes.mjs: through the given points, the way a
# cyclist would: cycle paths first, big roads last, no motorways, no tunnels.
#
#   python routes/route.py ballon nijmegen
#
# Heights from Terrarium tiles (as bake.py). A bridge's heights are drawn
# straight from one end to the other, with a gentle rise over a long one:
# the height map has the river under it, not the deck.
import json, math, os, sys, heapq
import numpy as np
import pyarrow.dataset as ds
import pyarrow.compute as pc
from pyarrow import fs
import shapely

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bake import OVERTURE, heights  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
M = 111195.08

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
    # A climb ends at its top: the col, not the road down beyond it.
    if cfg.get('top'):
        k = int(np.argmax(ele)) + 1
        pts, br, lat, lon, ele = pts[:k], br[:k], lat[:k], lon[:k], ele[:k]
    d = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(np.array(pts), axis=0).T))])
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
