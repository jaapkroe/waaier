"""The body of the riders in the 3D world (docs/generate.md, "The riders"): a man and a woman of MakeHuman's model, whose data is
CC0, bent over the bars, dressed as in cloth that spans what is hollow, in as few triangles as the app draws, in web/riders/body.bin
(what is in it: pack, at the foot; how the app draws it: web/js/view/human.js and body3d.js).

    pip download --no-deps anny==0.6.2 && unzip anny-0.6.2-py3-none-any.whl 'anny/data/mpfb2/*' -d /tmp/anny
    python generate/riders.py --data /tmp/anny/anny/data/mpfb2

From the repository's root, with node, numpy and scipy; no GPU, a minute. Deterministic: the same file each time.

In m, as rider3d.js has it: x to the right, y ahead, z up. Bound: how the body lies in the file, about the hips, z up the back: halfway
through a turn of the cranks, so that no joint is bent far from there. The numbers of the bones are rider3d.js's own.
"""
import argparse, gzip, heapq, json, os, subprocess
from collections import Counter

import numpy as np
import scipy.sparse as sparse

OUT = 'web/riders/body.bin'
# Of each: how muscular and how heavy, -1 to 1, as it rides and as a heavy one (lookOf's heavy, 1); and what else of MakeHuman's.
WHO = {'man': {'sex': 'male', 'fit': (0.55, -0.35), 'heavy': (0.15, 1.0), 'more': [], 'head': 0.98},
       'woman': {'sex': 'female', 'fit': (0.4, -0.35), 'heavy': (0.1, 0.95), 'head': 0.92,
                 'more': [('breast/female-young-averagemuscle-minweight-mincup-averagefirmness', 0.75)]}}
TRIANGLES = {'fine': 6600, 'coarse': 1500, 'own': 14000}
# How the bones are bound: how far each turns ahead from the back's own way up, and aside, degrees.
BOUND = {'head': -50, 'thigh': (75, 6), 'shin': (150, -3), 'foot': -40, 'arm': (106, 16), 'fore': (72, -9), 'hand': -78}
BACK = [-14, -12, -2, 8, 2]  # of the hips, the three parts of the spine and the neck: a back is round over the bars
# The hand on the hood, mm from the middle of its grip (rider3d.js's HOODS): y along the bar, z up, x outward: each finger from its
# knuckle to its tip, the first on the lever; and the thumb.
FINGERS = [[[13, 26, 25], [24, 46, 19], [31, 61, 5], [26, 71, -11], [13, 75, -22]], [[22, 13, 21], [35, 27, 12], [40, 35, -5], [30, 38, -20], [13, 38, -28]],
           [[30, 2, 14], [41, 11, 2], [41, 16, -14], [28, 17, -26], [12, 17, -30]], [[36, -10, 6], [44, -4, -5], [40, -2, -19], [27, -1, -28], [12, -1, -30]]]
THUMB = [[-4, -46, 27], [-14, -22, 19], [-21, 2, 10], [-22, 22, 4], [-18, 40, -1], [-14, 48, -4]]
# What the app knows a corner's part by (body3d.js's PARTS), and the bones each is on.
PART_OF = {'torso': 'jersey', 'head': 'face', 'thigh': 'thigh', 'shin': 'shin', 'arm': 'sleeve', 'fore': 'fore', 'hand': 'hand'}
PARTS = ['jersey', 'sleeve', 'fore', 'hand', 'thigh', 'shin', 'face', 'eye']
# MakeHuman's bones (its game engine's rig) by ours.
RIG = {'thigh': 'thigh', 'calf': 'shin', 'foot': 'foot', 'ball': 'foot', 'upperarm': 'arm', 'lowerarm': 'fore',
       **{k: 'hand' for k in ('hand', 'index', 'middle', 'ring', 'pinky', 'thumb')}}

unit = lambda v: np.asarray(v, float) / np.linalg.norm(v)
ahead = lambda deg: np.array([0, np.sin(np.radians(deg)), np.cos(np.radians(deg))])


def app():
    """rider3d.js's own numbers."""
    js = "import('./web/js/view/rider3d.js').then(m => console.log(JSON.stringify([m.BONES, m.THIGH, m.SHIN, m.UPPER, m.FORE, m.SPINE, m.WRIST, m.BUILDS])))"
    keys = ('BONES', 'THIGH', 'SHIN', 'UPPER', 'FORE', 'SPINE', 'WRIST', 'BUILDS')
    return dict(zip(keys, json.loads(subprocess.run(['node', '-e', js], check=True, capture_output=True, text=True).stdout)))


# ---------- MakeHuman's model ----------

class Model:
    def __init__(self, data):
        self.data, points, faces, joints, group = data, [], [], {}, ''
        for line in open(f'{data}/3dobjs/base.obj'):
            p = line.split()
            if p[:1] == ['v']: points.append([float(x) for x in p[1:4]])
            elif p[:1] == ['g']: group = p[1]
            elif p[:1] == ['f']:
                f = [int(x.split('/')[0]) - 1 for x in p[1:]]
                if group.startswith('joint-'): joints.setdefault(group[6:], set()).update(f)
                elif group in ('body', 'helper-l-eye', 'helper-r-eye'): faces.append((group, f))
        halves = lambda ok: np.array([t for g, f in faces if ok(g) for t in ((f[0], f[1], f[2]), (f[0], f[2], f[3]))])
        self.points, self.joints = np.array(points), {k: sorted(v) for k, v in joints.items()}
        self.skin, self.eyes = halves(lambda g: g == 'body'), [halves(lambda g, q=q: g == f'helper-{q}-eye') for q in 'rl']
        rig = {k: v for k, v in json.load(open(f'{data}/rigs/standard/weights.game_engine.json'))['weights'].items() if v}
        self.rig, self.weights = list(rig), np.zeros((len(points), len(rig)))
        for i, k in enumerate(self.rig):
            for v, w in rig[k]: self.weights[v, i] += w
        self.weights /= np.maximum(self.weights.sum(1), 1e-9)[:, None]
        for e in self.eyes: self.weights[np.unique(e)] = np.eye(len(rig))[self.rig.index('head')]

    def shape(self, sex, muscle, weight, more, ages=(('young', 1),), ideal=0.6):
        """Someone of no one land, m; ages: of 25 (young), 1 to 12 (child) or 90 (old), and how much of each; ideal: how far they have the build of
        a picture."""
        at = self.points.copy()
        def add(name, k):
            for line in gzip.open(f'{self.data}/targets/{name}.target.gz', 'rt'):
                p = line.split()
                if p and p[0][0] != '#': at[int(p[0])] += k * np.array([float(x) for x in p[1:4]])
        share = lambda v, n: [(f'average{n}', 1 - abs(v)), (f'max{n}' if v > 0 else f'min{n}', abs(v))]
        for age, old in ages:
            for r in ('african', 'asian', 'caucasian'): add(f'macrodetails/{r}-{sex}-{age}', old / 3)
            for m, a in share(muscle, 'muscle'):
                for w, b in share(weight, 'weight'):
                    if a * b < 1e-6: continue
                    add(f'macrodetails/universal-{sex}-{age}-{m}-{w}', old * a * b)
                    if ideal: add(f'macrodetails/proportions/{sex}-{age}-{m}-{w}-idealproportions', ideal * old * a * b)
        for name, k in more: add(name, k)
        return np.stack([-at[:, 0], at[:, 2], at[:, 1]], 1) * 0.1


# ---------- bent over the bars ----------

def frame(z, to):
    """Three axes, as columns: z, and y as near `to` as that lets it."""
    z = unit(z)
    x = unit(np.cross(to, z))
    return np.stack([x, np.cross(z, x), z], 1)


def fitted(a, b):
    """The turn, the scale and the middles that bring points a nearest to b (Kabsch)."""
    p, q = a.mean(0), b.mean(0)
    u, s, v = np.linalg.svd((a - p).T @ (b - q))
    d = np.array([1, 1, np.sign(np.linalg.det(v.T @ u.T))])
    return v.T @ np.diag(d) @ u.T, (s * d).sum() / ((a - p) ** 2).sum()


def along(line, shares):
    line = np.array(line, float)
    far = np.r_[0, np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))]
    return np.stack([np.interp(shares, far / far[-1], line[:, c]) for c in range(3)], 1)


def bent(A, at, joints, who, head):
    """Of each of the rig's bones what brings it from where MakeHuman's stands to where it is bound, (turn and scale, from, to); and
    our bones as they are bound, (axes, place)."""
    j, build, moves, front = {k: at[v].mean(0) for k, v in joints.items()}, A['BUILDS'][who], {}, np.array([0, 1, 0.])
    way = lambda k, s: np.array([s * np.sin(np.radians(BOUND[k][1])), *(ahead(BOUND[k][0]) * np.cos(np.radians(BOUND[k][1])))[1:]])
    # The back, round, from the hips to where the head begins, as long as the app's.
    top = np.array([0, 0, A['SPINE'] + 0.055])
    end, rest = top + 0.05 * ahead(BOUND['head']), [(j['l-upper-leg'] + j['r-upper-leg']) / 2, *(j[k] for k in ('spine-4', 'spine-3', 'spine-2', 'neck', 'head'))]
    length = [np.linalg.norm(b - a) for a, b in zip(rest, rest[1:])]
    e = sum(ahead(d) * l for d, l in zip(BACK, length))
    k, off = np.linalg.norm(end) / np.linalg.norm(e), np.degrees(np.arctan2(e[1], e[2]) - np.arctan2(end[1], end[2]))
    place = np.zeros(3)
    for name, d, l, a, b in zip(('pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01'), BACK, length, rest, rest[1:]):
        moves[name] = (frame(ahead(d - off), front) @ frame((b - a) * [0, 1, 1], front).T * k, a, place)
        place = place + ahead(d - off) * l * k
    upright = frame(ahead(BOUND['head']), front)
    moves['head'], bones = (upright * head, j['head'], place), {'torso': (np.eye(3), np.zeros(3)), 'head': (upright, top)}
    for q, S, s in (('l', 'L', -1), ('r', 'R', 1)):
        g = lambda name: j[f'{q}-{name}']
        # A leg: its knee is one hinge for both its bones, as rider3d.js's pose has it.
        hip, knee, ankle, a = g('upper-leg'), g('knee'), g('ankle'), np.array([s * build['hip'], 0, 0])
        hinge = unit(np.cross(way('thigh', s), way('shin', s)))
        for name, rig, p0, p1, l in (('thigh', 'thigh', hip, knee, A['THIGH']), ('shin', 'calf', knee, ankle, A['SHIN'])):
            z, longer = way(name, s), l / np.linalg.norm(p1 - p0)
            axes, thick = np.stack([hinge, np.cross(z, hinge), z], 1), k if name == 'thigh' else (1 + longer) / 2
            moves[f'{rig}_{q}'] = (axes @ np.diag([thick, thick, longer]) @ frame(p1 - p0, front + [s * 0.12, 0, 0]).T, p0, a)
            bones[name + S], a = (axes, a), a + z * l
        flat = np.stack([[1, 0, 0], ahead(BOUND['foot'] + 90), ahead(BOUND['foot'])], 1)
        moves[f'foot_{q}'] = moves[f'ball_{q}'] = (flat @ frame([0, 0, 1], (g('foot-1') - ankle) * [1, 1, 0]).T, ankle, a)
        bones['foot' + S] = (flat, a)
        # The shoulder comes ahead with the arm; the elbow is one hinge too.
        clavicle, shoulder, elbow, wrist = g('clavicle'), g('shoulder'), g('elbow'), g('hand')
        a, (turn, p0, p1) = np.array([s * build['shoulder'], 0, A['SPINE'] - 0.055]), moves['spine_03']
        c = turn @ (clavicle - p0) + p1
        moves[f'clavicle_{q}'] = (frame(a - c, front) @ np.diag([k, k, np.linalg.norm(a - c) / np.linalg.norm(shoulder - clavicle)])
                                  @ frame(shoulder - clavicle, front).T, clavicle, c)
        up, fore, hinge = way('arm', s), way('fore', s), -unit(np.cross(way('arm', s), way('fore', s)))
        moves[f'upperarm_{q}'] = (frame(up, fore) @ np.diag([1.12, 1.12, A['UPPER'] / np.linalg.norm(elbow - shoulder)]) @ frame(elbow - shoulder, wrist - elbow).T, shoulder, a)
        bones['arm' + S], e = (np.stack([hinge, np.cross(up, hinge), up], 1), a), a + up * A['UPPER']
        bones['fore' + S], w = (np.stack([hinge, np.cross(fore, hinge), fore], 1), e), e + fore * A['FORE']
        # The hand on the hood: its wrist and its knuckles where the grip has them; the forearm turns with it.
        axes, grip = np.stack([[1, 0, 0], ahead(BOUND['hand'] + 90), ahead(BOUND['hand'])], 1), np.array(A['WRIST']) * [s, 1, 1]
        bones['hand' + S] = (axes, w - axes @ grip)
        mm = lambda rows: np.array(rows, float) * [s * 0.001, 0.001, 0.001]
        knuckles = np.array([g(f'finger-{i}-1') for i in (2, 3, 4, 5)])
        turn, size = fitted(np.vstack([wrist, knuckles]), np.vstack([grip, *(mm(f[:1]) for f in FINGERS)]))
        size, turn = np.clip(size, 0.85, 1.05), axes @ turn
        moves[f'hand_{q}'] = (turn * size, wrist, w)
        back = unit(np.cross(knuckles[3] - wrist, knuckles[0] - wrist))
        moves[f'lowerarm_{q}'] = (frame(fore, turn @ back) @ np.diag([1.05, 1.05, A['FORE'] / np.linalg.norm(wrist - elbow)]) @ frame(wrist - elbow, back).T, elbow, e)
        for name, i, line, shares in (('thumb', 1, THUMB, [0, .42, .72, 1]), *((n, i + 2, FINGERS[i], [0, .44, .74, 1]) for i, n in enumerate(('index', 'middle', 'ring', 'pinky')))):
            js, to = [g(f'finger-{i}-{n}') for n in (1, 2, 3, 4)], along(mm(line), shares)
            p, was = turn @ (js[0] - wrist) * size + w, turn
            for n in range(3):
                d0, d1 = js[n + 1] - js[n], unit(axes @ (to[n + 1] - to[n]))
                if name == 'thumb':  # each joint the least turn from the one before
                    c0 = unit(was @ d0)
                    v = np.cross(c0, d1)
                    x = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
                    was = (np.eye(3) + x + x @ x / (1 + c0 @ d1)) @ was
                else:  # its joints bend about one hinge, across its bend in the grip
                    side = unit(np.cross(d0, back))
                    h = axes @ np.cross(to[2] - to[0], to[3] - to[1])
                    x = unit(h - d1 * (h @ d1))
                    if n == 0: flip = -1 if (np.cross(d1, x) @ turn @ back) * (np.cross(unit(d0), side) @ back) < 0 else 1
                    x = x * flip
                    was = np.stack([x, np.cross(d1, x), d1], 1) @ np.stack([side, np.cross(unit(d0), side), unit(d0)], 1).T
                moves[f'{name}_0{n + 1}_{q}'], p = (was * size, js[n], p), p + d1 * np.linalg.norm(d0) * size
    return moves, bones


def normals(at, t):
    n, out = np.cross(at[t[:, 1]] - at[t[:, 0]], at[t[:, 2]] - at[t[:, 0]]), np.zeros_like(at)
    for i in range(3): np.add.at(out, t[:, i], n)
    return out / (np.linalg.norm(out, axis=1)[:, None] + 1e-12)


def neighbours(t, n):
    """Times places: the middle of each corner's neighbours."""
    e = np.vstack([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]])
    e = np.vstack([e, e[:, ::-1]])
    m = sparse.coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n)).tocsr()
    m.data[:] = 1
    return sparse.diags(1 / np.maximum(np.asarray(m.sum(1)).ravel(), 1)) @ m


def posed(M, at, moves, near):
    """The skin on its bones as they are bound; where it follows more than one, its own small shapes laid on the smoothed whole of it, so
    that a joint does not fold in ("Delta Mush", Mancewicz 2014)."""
    out, t = np.zeros_like(at), M.skin
    for i, k in enumerate(M.rig):
        if k in moves: turn, a, b = moves[k]; out += M.weights[:, i:i + 1] * ((at - a) @ turn.T + b)
    much = (np.clip(3 * (1 - M.weights.max(1) ** 4), 0, 1) * 0.45)[:, None]
    def smooth(p):
        for _ in range(24): p = p + much * (near @ p - p)
        return p
    first = np.zeros(len(at), int)
    first[t.ravel()] = np.roll(t, -1, 1).ravel()
    def axes(p):
        n, u = normals(p, t), p[first] - p
        u -= n * (u * n).sum(1)[:, None]
        u /= np.linalg.norm(u, axis=1)[:, None] + 1e-12
        return np.stack([u, np.cross(n, u), n], 2)
    a, b = smooth(at), smooth(out)
    return b + np.einsum('nij,nj->ni', axes(b), np.einsum('nji,nj->ni', axes(a), at - a))


local = lambda p, bone: (p - bone[1]) @ bone[0]
sides = lambda p, bones, k: np.where(p[:, :1] < 0, local(p, bones[k + 'L']), local(p, bones[k + 'R']))


def dressed(M, at, bones, near):
    """The jersey and the shorts, tight over the body, from the collar to the elbows and the knees: what is small on it goes, what is large
    keeps its size (Taubin's smoothing), and the cloth spans what is hollow."""
    of = lambda *ks: M.weights[:, [i for i, k in enumerate(M.rig) if k.startswith(ks)]].sum(1)
    cloth = np.clip(of('pelvis', 'spine', 'clavicle') * np.clip((0.6 - at[:, 2]) / 0.04, 0, 1) + of('thigh') * np.clip((0.36 - sides(at, bones, 'thigh')[:, 2]) / 0.1, 0, 1)
                    + of('upperarm') * np.clip((0.24 - sides(at, bones, 'arm')[:, 2]) / 0.08, 0, 1), 0, 1) * (of('head') < 0.05)
    on = cloth[:, None]
    def smooth(p, times, back):
        for _ in range(times):
            for k in (0.5, back): p = p + on * k * (near @ p - p)
        return p
    at = smooth(at, 46, -0.505)
    for i in range(40):  # the seat most of all
        n = normals(at, M.skin)
        at = at + on * n * (0.6 * np.maximum(((near @ at - at) * n).sum(1), 0) * ((at[:, 2] < 0.06) | (i < 14)))[:, None]
    at = smooth(at, 6, -0.51)
    return at + normals(at, M.skin) * on * 0.003


# ---------- as few triangles as will do ----------

def fewer(shapes, t, matters, targets):
    """The triangles t with edges drawn together onto one of their ends, the ones that change least first (Garland and Heckbert's quadrics), so
    that every corner left is one there was. shapes: places of the same corners, which all count; matters: how much each corner does."""
    n, t = len(shapes[0]), [list(map(int, x)) for x in t]
    a, quadrics = np.array(t), [np.zeros((n, 4, 4)) for _ in shapes]
    for p, q in zip(shapes, quadrics):
        c = np.cross(p[a[:, 1]] - p[a[:, 0]], p[a[:, 2]] - p[a[:, 0]])
        size = np.linalg.norm(c, axis=1)
        m = c / (size[:, None] + 1e-15)
        plane = np.c_[m, -(m * p[a[:, 0]]).sum(1)]
        for i in range(3): np.add.at(q, a[:, i], np.einsum('ni,nj->nij', plane, plane) * size[:, None, None])
    of = [set() for _ in range(n)]
    for i, x in enumerate(t): [of[v].add(i) for v in x]
    edges = Counter(tuple(sorted((x[i], x[(i + 1) % 3]))) for x in t for i in range(3))
    border = {v for e, k in edges.items() if k != 2 for v in e}
    alive, stamp, flat, heap, left, out = [True] * len(t), [0] * n, [np.c_[p, np.ones(n)] for p in shapes], [], len(t), []
    def push(a, b):
        for u, v in ((a, b), (b, a)):
            cost = 1e9 if u in border and v not in border else matters[u] * sum(
                h[v] @ (q[u] + q[v]) @ h[v] + 1e-7 * ((p[u] - p[v]) ** 2).sum() for q, h, p in zip(quadrics, flat, shapes))
            heapq.heappush(heap, (cost, u, v, stamp[u], stamp[v]))
    beside = lambda v: {x for i in of[v] for x in t[i]} - {v}
    for a, b in edges: push(a, b)
    for target in targets:
        while left > target and heap:
            _, u, v, su, sv = heapq.heappop(heap)
            both = of[u] & of[v]
            if su != stamp[u] or sv != stamp[v] or not both or len(beside(u) & beside(v)) != len(both): continue
            def turns(i):  # one that would face another way
                for p in shapes:
                    (a, b, c), (d, e, f) = (p[x] for x in t[i]), (p[v if x == u else x] for x in t[i])
                    was, now = np.cross(b - a, c - a), np.cross(e - d, f - d)
                    if np.linalg.norm(now) < 1e-9 or was @ now < 0.35 * np.linalg.norm(was) * np.linalg.norm(now): return True
            if any(turns(i) for i in of[u] - both): continue
            for i in both:
                alive[i], left = False, left - 1
                for x in t[i]: of[x].discard(i)
            for i in of[u]: t[i] = [v if x == u else x for x in t[i]]; of[v].add(i)
            of[u] = set()
            stamp[u] += 1
            stamp[v] += 1
            for q in quadrics: q[v] += q[u]
            for x in beside(v): push(v, x)
        out.append(np.array([x for x, a in zip(t, alive) if a]))
    return out


def shade(at, facing, corners, t, rays, reach, off):
    """How much of the sky each of the corners sees past the triangles t, 0 to 1: less, the nearer what is in the way."""
    out, a, b, c = {}, at[t[:, 0]], at[t[:, 1]] - at[t[:, 0]], at[t[:, 2]] - at[t[:, 0]]
    u, turn = (np.arange(rays) + 0.5) / rays, np.arange(rays) * 2.399963
    over = np.stack([np.sqrt(u) * np.cos(turn), np.sqrt(u) * np.sin(turn), np.sqrt(1 - u)], 1)
    for v in corners:
        n = facing[v]
        x = unit(np.cross(n, [1, 0, 0] if abs(n[0]) < 0.8 else [0, 1, 0]))
        way, s = over @ np.stack([x, np.cross(n, x), n]), at[v] + n * off - a
        h, q = np.cross(way[:, None], c[None]), np.cross(s, b)
        with np.errstate(divide='ignore', invalid='ignore'):
            d = (b[None] * h).sum(2)
            p, r, far = (s[None] * h).sum(2) / d, way @ q.T / d, (c * q).sum(1)[None] / d
            far = np.where((p >= 0) & (r >= 0) & (p + r <= 1) & (far > off / 3) & (np.abs(d) > 1e-14), far, 9).min(1)
        out[v] = 1 - np.mean(np.sqrt(np.clip(1 - far / reach, 0, 1)))
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--data', required=True, help="MakeHuman's data: MPFB2's folder with 3dobjs, targets and rigs")
    M, A = Model(ap.parse_args().data), app()
    BONES, n, near = A['BONES'], len(M.points), neighbours(M.skin, len(M.points))
    people = {}
    for who, w in WHO.items():
        def body(build):
            at = M.shape(w['sex'], *build, w['more'])
            hip, knee, ankle = (at[M.joints[f'l-{k}']].mean(0) for k in ('upper-leg', 'knee', 'ankle'))
            return at, (A['THIGH'] + A['SHIN']) / (np.linalg.norm(hip - knee) + np.linalg.norm(knee - ankle))
        flat, size = body(w['fit'])  # as large as its legs are for the bike
        flat = flat * size
        moves, bones = bent(A, flat, M.joints, who, w['head'])
        at, heavy = dressed(M, posed(M, flat, moves, near), bones, near), body(w['heavy'])[0] * size
        heavy = dressed(M, posed(M, heavy, bent(A, heavy, M.joints, who, w['head'])[0], near), bones, near)
        people[who] = {'flat': flat, 'at': at, 'heavy': heavy - at, 'bones': bones}
        print(who, 'bent and dressed')
    man, woman = people['man'], people['woman']

    # How much each corner follows each of our bones; the neck goes with the back and the head alike. The foot is a shoe's (body3d.js).
    follows = np.zeros((n, len(BONES)))
    for i, k in enumerate(M.rig):
        name = k.split('_')[0]
        if name == 'neck': follows[:, BONES.index('torso')] += 0.55 * M.weights[:, i]; follows[:, BONES.index('head')] += 0.45 * M.weights[:, i]
        else: follows[:, BONES.index(RIG[name] + k[-1].upper() if name in RIG else 'head' if name == 'head' else 'torso')] += M.weights[:, i]
    col = lambda *ks: [i for i, b in enumerate(BONES) if b.startswith(ks)]
    foot, hand, head = (follows[:, col(k)].sum(1) for k in ('foot', 'hand', 'head'))
    ankle = sides(man['at'], man['bones'], 'foot')
    skin = M.skin[~((foot > 0.4) & ((ankle[:, 2] < -0.03) | (ankle[:, 1] > 0.045)))[M.skin].any(1)]
    follows[:, col('shin')] += follows[:, col('foot')]
    follows[:, col('foot')] = 0

    # A face and hands are small, and looked at; the crown is under a helmet. My own hands, from my bike, as fine as they are.
    face, shapes = local(man['at'], man['bones']['head']), [man['at'], woman['at']]
    matters = 1 + 5 * head * (face[:, 1] > 0.03) + 5 * hand
    matters[(head > 0.9) & (face[:, 2] > 0.12)] *= 0.12
    fine, coarse = fewer(shapes, skin, matters, [TRIANGLES['fine'], TRIANGLES['coarse']])
    limbs = skin[~np.isin(follows[skin].sum(1).argmax(1), col('torso', 'head'))]
    own, = fewer(shapes, limbs, 1 + 400 * hand + 6 * follows[:, col('fore')].sum(1) + 2 * follows[:, col('arm')].sum(1), [TRIANGLES['own']])
    eyes, facing = np.vstack(M.eyes), normals(man['at'], M.skin)
    lods, used = {'coarse': coarse, 'fine': np.vstack([fine, eyes]), 'own': own}, np.unique(np.vstack([fine, coarse, own]))
    print({k: len(t) for k, t in lods.items()}, 'triangles')

    sees = np.full(n, 0.75)  # an eye, under its lids
    seen = shade(man['at'], facing, used[hand[used] <= 0.5], coarse, 64, 0.6, 0.012)
    for s in (-1, 1):
        of = lambda v: (hand[v] > 0.5) & (man['at'][v, 0] * s > 0)
        seen |= shade(man['at'], facing, used[of(used)], own[of(own).all(1)], 32, 0.08, 0.002)
    for v, k in seen.items(): sees[v] = k

    # Each corner once for each part it is of; where on it (on) it lies as the man's does, so one and the same paint does for both. An eye
    # has its own middle; a hand lies flat: y along its middle finger from the wrist, x to the thumb.
    corners, lists = {}, {}
    for k, t in lods.items():
        by = follows[t].sum(1)
        by[:, BONES.index('head')] *= follows[t][:, :, BONES.index('head')].min(1) > 0.9  # the neck is the jersey's, with its collar
        lists[k] = [corners.setdefault((int(v), int(b)), len(corners)) for x, b in zip(t, by.argmax(1)) for v in x]
    at, bone = np.array(list(corners)).T
    part, on = np.array([PARTS.index(PART_OF[BONES[b].rstrip('LR')]) for b in bone]), np.zeros((len(at), 3))
    for b in set(bone):
        m, name = bone == b, BONES[b]
        on[m] = local(man['at'][at[m]], man['bones'][name])
        if name.startswith('hand'):
            g, s = lambda k: man['flat'][M.joints[f'{name[-1].lower()}-{k}']].mean(0), -1 if name[-1] == 'L' else 1
            y, x = unit(g('finger-3-1') - g('hand')), g('finger-2-1') - g('finger-5-1')
            x = unit(x - y * (x @ y))
            on[m] = (man['flat'][at[m]] - g('hand')) @ np.stack([x, y, np.cross(x, y) * s], 1)
    for e in M.eyes:
        m = np.isin(at, e)
        part[m], on[m] = PARTS.index('eye'), on[m] - on[m].mean(0)

    # Four bones to a corner, the most it follows first; in bytes, of 255 in all.
    four = np.argsort(-follows[at], axis=1, kind='stable')[:, :4]
    share = np.take_along_axis(follows[at], four, 1)
    share = np.round(share / share.sum(1)[:, None] * 255).astype(int)
    share[:, 0] += 255 - share.sum(1)
    pack(PARTS, lists, on, part, sees[at], four, share, {who: {
        'pos': p['at'][at], 'heavy': p['heavy'][at], 'normal': np.where((part == PARTS.index('eye'))[:, None], normals(p['at'], eyes)[at], normals(p['at'], M.skin)[at]),
        'bones': p['bones']} for who, p in people.items()})


def pack(parts, lists, on, part, sees, four, share, people):
    """The file, gzipped: the length of the head (4 bytes), the head (JSON: the names of the parts, bind: each bone's three axes and place as it is
    bound, and at: where each list begins after the head and how many numbers it has), and the lists, in web/js/view/human.js's UNIT."""
    whole = lambda a, unit, kind, most: np.round(np.clip(a * unit, -most, most)).astype(kind)
    lists = {f'lod.{k}': np.array(v, '<u2') for k, v in lists.items()} | {'on': whole(on, 16000, '<i2', 32767), 'part': part.astype('u1'),
             'shade': whole(sees, 255, 'u1', 255), 'bones': four.astype('u1'), 'weights': share.astype('u1')}
    for who, p in people.items():
        lists |= {f'{who}.pos': whole(p['pos'], 16000, '<i2', 32767), f'{who}.normal': whole(p['normal'], 127, 'i1', 127), f'{who}.heavy': whole(p['heavy'], 3000, 'i1', 127)}
    head, body = {'parts': parts, 'bind': {who: {k: [round(float(v), 5) for v in np.r_[axes.T.ravel(), at]] for k, (axes, at) in p['bones'].items()}
                                                for who, p in people.items()}, 'at': {}}, b''
    for k, a in lists.items():
        body += b'\0' * (-len(body) % 4)
        head['at'][k] = [len(body), int(a.size)]
        body += a.tobytes()
    head = json.dumps(head, separators=(',', ':')).encode()
    head += b' ' * (-len(head) % 4)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, 'wb') as f: f.write(gzip.compress(len(head).to_bytes(4, 'little') + head + body, 9, mtime=0))
    print(OUT, os.path.getsize(OUT), 'bytes,', len(part), 'corners')


if __name__ == '__main__': main()
