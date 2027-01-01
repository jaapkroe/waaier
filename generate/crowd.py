"""The people along the road of the 3D world (docs/generate.md, "The crowd"): a man, an older man, a woman and a child of MakeHuman's model, whose
data is CC0, standing with their arms half out, in clothes cut round them here, in web/riders/crowd.bin (what is in it: pack, at the foot; how the
app draws it: web/js/view/folk.js).

    python generate/crowd.py --data /tmp/anny/anny/data/mpfb2

From the repository's root, with numpy, scipy, scikit-image and fast-simplification; no GPU, a minute. The data as for riders.py. Deterministic.

In m: x to the right, y ahead, z up from the ground. What someone wears is the surface at some distance round the body (Field), so that cloth hangs
loose over it, spans what is hollow and has folds. Each is in pieces (PIECES), and who stands there wears some of them.
"""
import argparse, gzip, json, os
from multiprocessing import Pool

import fast_simplification
import numpy as np
from scipy.ndimage import gaussian_filter, map_coordinates
from scipy.spatial import cKDTree
from skimage.measure import marching_cubes

from riders import Model, fewer, normals, unit

OUT = 'web/riders/crowd.bin'
UNIT = {'place': 16000, 'normal': 127, 'share': 127}  # what of 1 or m one of the file's numbers is: 1 / this
# Of each: its height, m; MakeHuman's sex, ages, how muscular and how heavy; how thick the hair is and how far up its line lies on
# the forehead; and how far from the waist the clothes hang, m.
WHO = {
    'person': {'tall': 1.78, 'sex': 'male', 'ages': (('young', 0.75), ('old', 0.25)), 'fit': (0.2, 0.1), 'ideal': 0.35, 'hair': 0.02, 'line': 0.6, 'waist': 0.032, 'more': []},
    'elder': {'tall': 1.74, 'sex': 'male', 'ages': (('young', 0.35), ('old', 0.65)), 'fit': (-0.35, 0.62), 'hair': 0.011, 'line': 0.84,
              'more': [('stomach/stomach-tone-decr', 0.5)]},
    'woman': {'tall': 1.67, 'sex': 'female', 'ages': (('young', 0.75), ('old', 0.25)), 'fit': (-0.2, 0.1), 'hair': 0.02, 'line': 0.72, 'more': []},
    'child': {'tall': 1.24, 'sex': 'male', 'ages': (('child', 1),), 'fit': (-0.2, 0.05), 'hair': 0.02, 'line': 0.55, 'more': []},
}
ALL = [('expression/units/caucasian/mouth-corner-puller', 0.5), *((f'hands/{q}-hand-fingers-distance-decr', 0.8) for q in 'lr')]  # a smile, and the fingers together
LEGS = 5.5  # degrees: how far MakeHuman's legs, which stand wide, are brought in
# The pieces: what there is always (body), and what someone may have or not; and of each how many triangles near by and further on.
PIECES = {'body': (1, 1), 'longsleeve': (0, 0), 'baresleeve': (110, 30), 'longleg': (0, 0), 'bareleg': (130, 36), 'trunks': (0, 0), 'skirt': (0, 0), 'short': (170, 46),
          'long': (200, 60), 'tail': (50, 16), 'cap': (110, 34), 'visor': (0, 0), 'brim': (0, 0), 'collar': (70, 20), 'hood': (80, 22), 'pack': (80, 28), 'phone': (0, 0)}
HEAD, HAND, TOP, TROUSERS, SHOE = (560, 130), (110, 20), (700, 200), (460, 130), (64, 20)
FAR = {'head': 34, 'top': 60, 'trousers': 44, 'hand': 8}
PAINTS = ['a', 'b', 'c', 'd', 'sleeve', 'shin', 'hat', 'pack', 'shoe', 'sole', 'eye', 'phone']
SIDES = (-1, 1)


def moved(at, by, about, turn):
    """Points turned about a place, each as much as it follows (by, 0 to 1): turn: the axis times the angle, rad."""
    a = np.linalg.norm(turn)
    k, t, p = turn / a, by[:, None] * a, at - about
    return about + p * np.cos(t) + np.cross(k, p) * np.sin(t) + k * (p @ k)[:, None] * (1 - np.cos(t))


class Field:
    """Round some points of a surface: at each place of a grid (h m apart) how far off that lies, under 0 inside it; and the nearest of them."""

    def __init__(self, at, facing, h, lo, hi):
        self.h, self.lo = h, np.array(lo, float)
        self.size = tuple(np.ceil((np.array(hi) - lo) / h).astype(int) + 1)
        self.p = np.stack(np.meshgrid(*(l + h * np.arange(n) for l, n in zip(lo, self.size)), indexing='ij'), -1)
        d, i = cKDTree(at).query(self.p.reshape(-1, 3), k=3, workers=-1)
        off = ((self.p.reshape(-1, 1, 3) - at[i]) * facing[i]).sum(2)
        side = np.where(off.sum(1) < 0, -1.0, 1.0)
        # Near the surface the plane there says it better than the nearest point.
        flat = np.abs(off).min(1)
        self.d = (side * np.where(d[:, 0] < 2.5 * h, np.maximum(flat, d[:, 0] - h), d[:, 0])).reshape(self.size)
        self.near = i[:, 0].reshape(self.size)

    def of(self, values): return values[self.near]
    def soft(self, a, by): return gaussian_filter(a, by / self.h)

    def surface(self, d):
        """The mesh where d is 0, (places, triangles) with its faces outward, closed at the edge of the grid."""
        d = np.pad(d, 1, constant_values=1.0)
        at, t, _, _ = marching_cubes(d.astype(np.float32), 0.0)
        at = (at - 1) * self.h + self.lo
        n = np.cross(at[t[:, 1]] - at[t[:, 0]], at[t[:, 2]] - at[t[:, 0]])
        return at, t if (n * at[t[:, 0]]).sum() > 0 else t[:, ::-1]


def biggest(at, t, n=1):
    """Of a mesh its n largest parts that hang together."""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    _, of = connected_components(coo_matrix((np.ones(len(t) * 2), (np.r_[t[:, 0], t[:, 1]], np.r_[t[:, 1], t[:, 2]])), (len(at),) * 2), directed=False)
    sizes = np.bincount(of[t[:, 0]])
    return at, t[np.isin(of[t[:, 0]], np.argsort(-sizes)[:n])]


def reduced(at, t, many, matters=None):
    """A mesh in as few triangles as each of `many` says, the most first: [(places, triangles), ...]. First roughly, to some three times the most,
    then with care (riders.py's fewer); at once with care where some corners matter more (a number a corner)."""
    used, t = np.unique(t, return_inverse=True)
    at, t = at[used], t.reshape(-1, 3)
    if matters is None and len(t) > 3 * many[0]:
        p, t = fast_simplification.simplify(at.astype(np.float32), t.astype(np.int32), target_count=int(3 * many[0]), agg=5)
        at = p.astype(float)
        _, first, to = np.unique(np.round(at, 6), axis=0, return_index=True, return_inverse=True)  # a seam of two corners in one place would tear
        at, t = at[first], to.ravel()[t]
        t = t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 2] != t[:, 0])]
    by = np.ones(len(at)) if matters is None else np.asarray(matters, float)[used]
    return [(at, x) for x in fewer([at], t, by, many)]


def cut(at, t, f, lid=True):
    """What of a mesh has f (a number a corner) over 0, and the rest: both closed where they are cut."""
    at, f, out, added = list(at), list(f), ([], []), {}
    rims = ([], [])
    def between(i, j):
        k = (min(i, j), max(i, j))
        if k not in added:
            u = f[i] / (f[i] - f[j])
            added[k] = len(at)
            at.append(at[i] + (at[j] - at[i]) * u)
            f.append(0.0)
        return added[k]
    for x in t:
        up = [f[i] > 0 for i in x]
        if all(up) or not any(up): out[0 if up[0] else 1].append(tuple(x)); continue
        k = next(k for k in range(3) if up[k] != up[(k + 1) % 3] and up[k] != up[(k + 2) % 3])
        a, b, c = x[k], x[(k + 1) % 3], x[(k + 2) % 3]
        p, q, one = between(a, b), between(a, c), 0 if up[k] else 1
        out[one].append((a, p, q))
        out[1 - one].extend([(p, b, c), (p, c, q)])
        rims[one].append((q, p))
        rims[1 - one].append((p, q))
    at = np.array(at)
    if lid:
        for part, rim in zip(out, rims):
            nexts = dict(rim)
            while nexts:
                start, ring = next(iter(nexts)), []
                v = start
                while v in nexts: ring.append(v); v = nexts.pop(v)
                # Corners of its own, as it faces another way.
                part += [(len(at), len(at) + i, len(at) + i + 1) for i in range(1, len(ring) - 1)]
                at = np.vstack([at, at[ring]])
    return at, np.array(out[0]).reshape(-1, 3).astype(int), np.array(out[1]).reshape(-1, 3).astype(int)


def tube(rows, n, ends=(True, True), wave=0.0):
    """A mesh round rows of [x, y, z, half wide, half deep], n round, its rows going up."""
    a = (np.arange(n) + 0.5) / n * 2 * np.pi
    at = np.vstack([np.stack([x + np.cos(a) * u * (1 + wave * np.cos(a * n / 2) * (k == 0)), y + np.sin(a) * v, np.full(n, z)], 1) for k, (x, y, z, u, v) in enumerate(rows)])
    t = [q for i in range(len(rows) - 1) for k in range(n) for l in [(k + 1) % n]
         for q in ((i * n + k, i * n + l, i * n + n + l), (i * n + k, i * n + n + l, i * n + n + k))]
    last = (len(rows) - 1) * n
    if ends[0]: t += [(0, k + 1, k) for k in range(1, n - 1)]
    if ends[1]: t += [(last, last + k, last + k + 1) for k in range(1, n - 1)]
    return at, np.array(t)


def box(middle, axes, half):
    """A box round a place, its edges along axes' rows."""
    at = np.array([[i, j, k] for k in (-1, 1) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]) * half @ axes + middle
    t = [(0, 2, 1), (0, 3, 2), (4, 5, 6), (4, 6, 7)] + [q for i in range(4) for j in [(i + 1) % 4] for q in ((i, j, j + 4), (i, j + 4, i + 4))]
    t = np.array(t)
    return at, t if np.linalg.det(axes) > 0 else t[:, ::-1]


class Someone:
    """One of WHO: its parts at each level, each (piece, paint, places, triangles, normals, shade, follows: how much of arm, forearm and head)."""

    def __init__(self, M, name):
        self.w, self.M = WHO[name], M
        self.levels = [[], [], []]
        self.stand()
        self.grids()
        self.dress()
        self.top_of_the_head()

    # ---------- the body, as it stands ----------

    def stand(self):
        M, w = self.M, self.w
        at = M.shape(w['sex'], *w['fit'], w['more'] + ALL, w['ages'], w.get('ideal', 0))
        rig = lambda *ks: M.weights[:, [i for i, k in enumerate(M.rig) if k.startswith(ks)]].sum(1)
        fingers = ('hand', 'index', 'middle', 'ring', 'pinky', 'thumb')
        self.arm, self.fore, self.hand = rig('upperarm', 'lowerarm', *fingers), rig('lowerarm', *fingers), rig(*fingers)
        self.head = np.clip(rig('head') + 0.5 * rig('neck'), 0, 1)
        leg, foot = rig('thigh', 'calf', 'foot', 'ball'), rig('foot', 'ball')
        skin = np.unique(M.skin)
        size = (w['tall'] - 0.022) / np.ptp(at[skin, 2])
        at = at * size
        J = lambda k: at[M.joints[k]].mean(0)
        for s, q in ((-1, 'l'), (1, 'r')):  # MakeHuman's left is at -x here
            mine = (at[:, 0] * s > 0)
            turn = np.array([0, s * np.radians(LEGS), 0])
            hip, ankle = J(f'{q}-upper-leg'), J(f'{q}-ankle')
            at = moved(at, leg * mine, hip, turn)
            at = moved(at, foot * mine, J(f'{q}-ankle'), -turn)
        # The fingers a little bent, as of a hand that does nothing.
        for s, q in ((-1, 'l'), (1, 'r')):
            for i, f in enumerate(('index', 'middle', 'ring', 'pinky')):
                for n, deg in ((1, 16 + 5 * i), (2, 24 + 4 * i), (3, 16)):
                    a, b = J(f'{q}-finger-{i + 2}-{n}'), J(f'{q}-finger-{i + 2}-{n + 1}')
                    across = J(f'{q}-finger-2-1') - J(f'{q}-finger-5-1')
                    palm = np.cross(b - a, across)
                    palm *= np.sign(palm @ [-s, 0, -0.4])
                    at = moved(at, rig(*(f'{f}_0{m}_{q}' for m in range(n, 4))), a, unit(np.cross(b - a, palm)) * np.radians(deg))
        at[:, 2] += 0.022 - at[skin, 2].min()
        at[:, 1] -= J('r-ankle')[1] + 0.03
        self.at, self.leg, self.foot = at, leg, foot
        self.facing = normals(at, M.skin)
        self.j = {k: J(k) for k in M.joints}
        of = lambda f: self.j[f'r-{f}']
        self.shoulder, self.elbow, self.wrist, self.knee, self.ankle, self.crotch = of('shoulder'), of('elbow'), of('hand'), of('knee'), of('ankle'), at[skin][(leg[skin] > 0.3) & (np.abs(at[skin, 0]) < 0.02), 2].min()
        # What MakeHuman moves with the ear is the ear, which the hair goes round; with the corners of the mouth, those.
        def told(name, least):
            rows = [line.split() for line in gzip.open(f'{M.data}/targets/{name}.target.gz', 'rt') if line.strip() and line[0] != '#']
            far = {int(p[0]): np.abs([float(x) for x in p[1:4]]).sum() for p in rows}
            return [v for v, d in far.items() if d > least * max(far.values())]
        self.ear = np.zeros(len(at), bool)
        for q in 'lr': self.ear[told(f'ears/{q}-ear-scale-incr', 1e-4)] = True
        self.lips = at[told('mouth/mouth-scale-horiz-incr', 0.8)].mean(0)
        self.eyes = [at[np.unique(e)] for e in M.eyes]
        self.eye = next(e for e in self.eyes if e[:, 0].mean() > 0)
        self.neck = self.j['neck'] + [0, 0, 0]
        self.skull = at[skin, 2].max()

    def grids(self):
        M, k = self.M, self.w['tall'] / 1.75
        self.k = k
        t = M.skin
        used = np.unique(t)
        mid, face = self.at[t].mean(1), unit_rows(self.facing[t].sum(1))
        first = t[:, 0]
        self.src, self.srcn, self.srci = np.vstack([self.at[used], mid]), np.vstack([self.facing[used], face]), np.r_[used, first]
        half = np.abs(self.at[used, 0]).max() + 0.06
        ok = self.hand[self.srci] < 0.5  # a hand beside the hip is no part of what is worn there
        self.src, self.srcn, self.srci = self.src[ok], self.srcn[ok], self.srci[ok]
        self.F = Field(self.src, self.srcn, 0.0085 * k, [-half, self.src[:, 1].min() - 0.07, -0.01], [half, self.src[:, 1].max() + 0.07, self.w['tall'] + 0.05])
        ear = cKDTree(self.at[self.ear]).query(self.src)[0] < 0.004 * k
        no = ~ear & (self.src[:, 2] > self.neck[2] - 0.08) & (self.head[self.srci] > 0.01)
        e = self.eye.mean(0)
        self.H = Field(self.src[no], self.srcn[no], 0.005 * k, [-0.15 * k, e[1] - 0.31 * k, self.neck[2] - 0.14 * k], [0.15 * k, e[1] + 0.14 * k, self.skull + 0.05])
        self.folds = gaussian_filter(np.random.default_rng(3).standard_normal(self.F.size), np.array([3.4, 3.4, 1.5]))
        self.folds /= self.folds.std()

    # ---------- what it wears ----------

    def dress(self):
        F, k, i = self.F, self.k, self.srci
        p, x, y, z = F.p, np.abs(F.p[..., 0]), F.p[..., 1], F.p[..., 2]
        arm, fore, leg = (F.soft(F.of(a[i]), 0.02) for a in (self.arm, self.fore, self.leg))
        hem = self.hem = self.crotch + 0.075 * k
        bones = p * [1, 1, 1]
        bones[..., 0] = x
        along = unit(self.wrist - self.elbow)
        past = (bones - self.wrist) @ along  # m past the wrist
        # The cloth spans the hollows of the back and the chest, and lies closer round the arms.
        near, wide = F.soft(F.d, 0.007 * k), F.soft(F.d, 0.045 * k)
        d = near * arm + np.minimum(near, wide) * (1 - arm)
        bend = np.exp(-((bones - self.elbow) ** 2).sum(-1) / 0.09 ** 2)
        waist = (self.shoulder[2] + 2 * hem) / 3  # where it hangs free of who wears it
        loose = k * (0.018 - 0.007 * np.clip((waist - 0.06 * k - z) / (0.12 * k), 0, 1) * (1 - arm) - 0.004 * arm + 0.004 * fore)
        loose = loose + self.w.get('waist', 0.014) * k * np.exp(-((z - waist) / (0.11 * k)) ** 2) * (1 - arm) + self.folds * k * (0.0022 + 0.0026 * bend + 0.0012 * arm)
        collar = (z - self.neck[2] - 0.004 * k) + 0.5 * (y - self.neck[1])
        d = F.soft(d, 0.004) - loose
        top = np.max([d, hem - z, collar, np.where(x > self.elbow[0], past + 0.004, -1)], 0)
        self.top = biggest(*F.surface(F.soft(top, 0.0045 * k)))
        # Trousers, straight from the knee down, with folds on the shoe.
        shin = self.ankle + (self.knee - self.ankle) * np.clip((z - self.ankle[2]) / (self.knee[2] - self.ankle[2]), 0, 1)[..., None]
        shaft = np.hypot(x - shin[..., 0], y - shin[..., 1] + 0.008) - 0.066 * k  # without the foot, as wide below as it was
        d = np.where(F.of(self.arm[i]) > 0.3, 0.2, np.where((F.of(self.foot[i]) > 0.3) | (z < 0.1 * k), shaft + 0.02 * k, F.d))
        d = F.soft(d, 0.012 * k)
        loose = k * (0.005 + 0.017 * np.clip((hem - 0.01 - z) / (0.1 * k), 0, 1) + 0.006 * np.clip((hem - z) / (hem - self.knee[2]), 0, 1)) + self.folds * k * (0.0016 + 0.003 * np.exp(-((z - 0.13) / 0.06) ** 2) + 0.0022 * np.exp(-((z - self.knee[2]) / 0.07) ** 2))
        legs = np.max([d - loose, z - hem - 0.05, 0.05 * k - z], 0)
        self.trousers = biggest(*F.surface(F.soft(legs, 0.004)))
        # Shoes: the foot, without its toes, on a sole.
        foot = np.where((F.of(self.foot[i]) > 0.35) | (z < 0.05), F.d, 0.2)
        foot = F.soft(foot, 0.011 * k)
        up = int(round(0.045 * k / F.h)) + 1
        foot[..., :up] = foot[..., up:up + 1]
        shoe = np.max([foot - 0.011 * k, z - 0.115 * k, 0.001 - z], 0)
        self.shoes = biggest(*F.surface(shoe), 2)
        self.solid = np.min([top, legs, shoe, F.d], 0)  # all of it, for what light comes where

        tops, legs, shoes = reduced(*self.top, [*TOP, FAR['top']]), reduced(*self.trousers, [*TROUSERS, FAR['trousers']]), reduced(*self.shoes, [2 * n for n in SHOE])
        for level in (0, 1):
            at, t = tops[level]
            out = at * [1, 1, 1]
            out[:, 0] = np.abs(out[:, 0])
            upper = unit(self.elbow - self.shoulder)
            f = np.where(at[:, 0] != 0, (out - self.shoulder) @ upper - 0.62 * np.linalg.norm(self.elbow - self.shoulder), -1)
            f = np.where(out[:, 0] < self.shoulder[0] - 0.02, -1, f)
            at, sleeves, rest = cut(at, t, f)
            self.put(level, 'body', 'a', at, rest, self.top)
            self.put(level, 'longsleeve', 'a', at, sleeves, self.top)
            at, t = legs[level]
            at, short, long_ = cut(at, t, at[:, 2] - self.knee[2] - 0.045 * k)
            self.put(level, 'trunks', 'b', at, short, self.trousers)
            self.put(level, 'longleg', 'b', at, long_, self.trousers)
            at, t = shoes[level]
            at, shoe, sole = cut(at, t, at[:, 2] - 0.021, lid=False)
            self.put(level, 'body', 'shoe', at, shoe, self.shoes)
            self.put(level, 'body', 'sole', at, sole, self.shoes)
            self.skirt(level)
            self.carried(level)
        self.bare()
        # From far off: one skin a part.
        at, t = tops[2]
        past = np.abs(at[t][:, :, 0]).mean(1) > (self.shoulder[0] + self.elbow[0]) / 2 + 0.02
        self.put(2, 'body', 'a', at, t[~past], self.top)
        self.put(2, 'body', 'sleeve', at, t[past], self.top)
        at, t = legs[2]
        low = at[t][:, :, 2].mean(1) < self.knee[2] - 0.02
        self.put(2, 'body', 'b', at, t[~low], self.trousers)
        self.put(2, 'body', 'shin', at, t[low], self.trousers)

    def skin_of(self, which):
        """The body's own triangles of the corners `which`, as a mesh."""
        t = self.M.skin
        return self.at, t[which[t].all(1)]

    def bare(self):
        at, k = self.at, self.k
        side = at[:, 0] > 0
        upper = np.where(side[:, None], self.shoulder, self.shoulder * [-1, 1, 1])
        way = np.where(side[:, None], unit(self.elbow - self.shoulder), unit((self.elbow - self.shoulder) * [-1, 1, 1]))
        down = ((at - upper) * way).sum(1) / np.linalg.norm(self.elbow - self.shoulder)
        for s in SIDES:
            mine = at[:, 0] * s > 0
            hand = mine & (self.hand > 0.25)
            palm = self.skin_of(hand)
            for level, (p, t) in enumerate(reduced(*palm, [*HAND, FAR['hand']], np.ones(len(at)))): self.put(level, 'body', 'c', p, t, palm)
            for piece, which in (('baresleeve', mine & (self.arm > 0.9) & (down > 0.5) & (self.hand < 0.75)),
                                 ('bareleg', mine & (self.leg > 0.9) & (at[:, 2] < self.knee[2] + 0.12 * k) & (at[:, 2] > 0.085 * k))):
                whole = self.skin_of(which)
                for level, (p, t) in enumerate(reduced(*whole, [n // 2 for n in PIECES[piece]])): self.put(level, piece, 'c', p, t, whole)

    def skirt(self, level):
        """From the waist to the knee; the woman's alone is worn."""
        if self.w['sex'] != 'female': return
        at = self.at[np.unique(self.M.skin)]
        at, k = at[np.abs(at[:, 0]) < self.shoulder[0]], self.k
        hips = at[np.abs(at[:, 2] - self.crotch - 0.05) < 0.03]
        u, v, y = np.abs(hips[:, 0]).max() + 0.016, np.ptp(hips[:, 1]) / 2 + 0.014, (hips[:, 1].max() + hips[:, 1].min()) / 2
        rows = [(0, y, self.knee[2] + 0.02, u * 1.22, v * 1.45), (0, y, self.crotch - 0.12, u * 1.1, v * 1.2), (0, y, self.crotch + 0.05, u, v), (0, y, self.crotch + 0.12, u * 0.85, v * 0.85)]
        p, t = tube(rows if not level else [rows[0], rows[2], rows[3]], 20 if not level else 10, wave=0.05)
        self.put(level, 'skirt', 'b', p, t, (p, t), sharp=True)

    def carried(self, level):
        """A rucksack on the back, and a phone in the right hand."""
        k, F = self.k, self.F
        back = self.at[np.abs(self.at[:, 0]) < 0.08]
        chest = self.shoulder[2] - 0.17 * k
        y = back[np.abs(back[:, 2] - chest) < 0.05, 1].min() - 0.082 * k
        n, r = (10, 7)[level], np.array([0.145, 0.09, 0.24]) * k
        rows = [(-1, 0.55), (-0.88, 0.92), (-0.1, 1), (0.6, 0.92), (0.92, 0.66), (1, 0.3)]
        p, t = tube([(0, 0, u * r[2], v * r[0], v * r[1]) for u, v in (rows if not level else rows[1:-1:2] + rows[-1:])], n)
        q = p[:, :2] / r[:2]
        p[:, :2] *= (1 / np.maximum(0.72, np.abs(q).max(1) / (np.linalg.norm(q, axis=1) + 1e-9)) ** 0.7)[:, None]  # squarer than round
        p += [0, y, chest]
        self.put(level, 'pack', 'pack', p, t, (p, t), follow=(0, 0, 0))
        # The phone lies about nothing: shaders/folk.js holds it before the eyes.
        p, t = box(np.zeros(3), np.eye(3), np.array([0.037, 0.0045, 0.075]))
        self.put(level, 'phone', 'phone', p, t, (p, t), follow=(0, 0, 0), sharp=True)

    # ---------- the head ----------

    def top_of_the_head(self):
        H, k, w, at = self.H, self.k, self.w, self.at
        p, z = H.p, H.p[..., 2]
        e, skin = self.eye.mean(0), np.unique(self.M.skin)
        high = self.skull - e[2]
        mid = self.ear_y = at[self.ear & (at[:, 0] > 0), 1].max() - 0.02 * k
        round_ = np.degrees(np.arctan2(np.abs(p[..., 0]), p[..., 1] - mid))  # 0 ahead, 180 behind
        line = lambda *by: e[2] + high * np.interp(round_, [0, 38, 62, 78, 92, 108, 125, 180], by)
        up = z - line(w['line'], w['line'] * 0.96, w['line'] * 0.72, -0.12, -0.16, 0.05, -0.42, -0.78)
        near, bald = H.soft(H.d, 0.004), w['line'] > 0.8
        strands = gaussian_filter(np.random.default_rng(5).standard_normal(H.size), [2, 2, 7])
        strands /= strands.std()
        full = w['hair'] * k * np.clip(0.18 + up / (0.045 * k), 0.1, 1) + strands * 0.0016 * (not bald)
        if not bald: full = full + 0.008 * k * np.clip((z - e[2] - 0.5 * high) / (0.5 * high), 0, 1)
        if w['sex'] == 'female': full = full * (1 - 0.45 * np.exp(-(p[..., 0] / 0.007) ** 2))  # a parting
        short = np.maximum(near - full, -up)
        self.hairs = {'short': biggest(*H.surface(H.soft(short, 0.0022)))}
        if w['sex'] == 'female' or self.w['tall'] < 1.3:
            # Down to the shoulders, behind the ears; and a tail.
            x, y = p[..., 0], p[..., 1]
            skull = at[skin][(at[skin, 2] > e[2]) & ~self.ear[skin]]
            wide, behind = np.abs(skull[:, 0]).max() + 0.011 * k, skull[:, 1].min() - 0.018 * k
            low = self.neck[2] - 0.05 * k
            u = np.clip((e[2] - z) / (e[2] - low), 0, 1)
            a, b = wide * (1 + 0.06 * u), (mid + 0.012 * k - behind) * (1 - 0.2 * u)
            cy = mid - 0.014 * k - 0.035 * k * u
            fall = (np.sqrt((x / a) ** 2 + ((y - cy) / b) ** 2) - 1) * b
            fall = np.max([fall + strands * 0.002, y - cy, low - z + 0.25 * (np.abs(x)), z - e[2] - 0.55 * high], 0)
            self.hairs['long'] = biggest(*H.surface(H.soft(np.minimum(short, fall), 0.004)))
            knots = [(0, behind + 0.012, e[2] + 0.35 * high, 0.022), (0, behind - 0.022, e[2] + 0.3 * high, 0.03), (0, behind - 0.035, e[2] - 0.1 * high, 0.03),
                     (0, behind - 0.02, e[2] - 0.6 * high, 0.024), (0, behind - 0.012, e[2] - 0.95 * high, 0.008)]
            self.hairs['tail'] = tube([(x, y, z, r * k, r * 0.9 * k) for x, y, z, r in knots[::-1]], 7)
        # A cap over it, its edge lower behind.
        edge = line(0.5, 0.48, 0.42, 0.36, 0.33, 0.3, 0.2, 0.08)
        cap = np.maximum(H.soft(H.d, 0.012) - 0.027 * k, edge - z)
        self.hairs['cap'] = biggest(*H.surface(H.soft(cap, 0.002)))
        brow = e[2] + 0.5 * high
        rim = self.hairs['cap'][0]
        rim = rim[np.abs(rim[:, 2] - brow) < 0.02]
        front, wide, cy = rim[:, 1].max(), np.abs(rim[:, 0]).max(), rim[:, 1].mean()
        # The collar of a jacket, and a hood that hangs behind the neck.
        tilt = z + 0.5 * (p[..., 1] - self.neck[1]) - self.neck[2]
        collar = np.max([H.soft(H.d, 0.008) - 0.019 * k, tilt - 0.05 * k, -0.035 * k - tilt], 0)
        self.hairs['collar'] = biggest(*H.surface(H.soft(collar, 0.002)))
        a = np.radians(np.linspace(38, 322, 40))
        r = k * (0.02 + 0.027 * np.sin(np.linspace(0, np.pi, 40)) ** 1.5)
        n = self.neck + [0, 0.0, 0.02 * k]
        arc = np.stack([np.sin(a) * 0.082 * k, n[1] + np.cos(a) * 0.088 * k - 0.012 * k, n[2] - 0.05 * k * np.cos(a) - 0.012 * k * np.sin(np.linspace(0, np.pi, 40))], 1)
        d, i = cKDTree(arc).query(p.reshape(-1, 3))
        self.hairs['hood'] = biggest(*H.surface((d - r[i]).reshape(H.size)))

        face = self.skin_of((self.head > 0.02) & (at[:, 2] + 0.5 * (at[:, 1] - self.neck[1]) > self.neck[2] - 0.05 * k))
        # Without what lies in the mouth and the nose, which no one sees.
        open_ = self.opens(face)
        face = (at, face[1][open_[face[1]].max(1) > 0.06])
        looked = 1 + 5 * ((at[:, 1] > mid + 0.03 * k) & (at[:, 2] > e[2] - 1.1 * high) & (at[:, 2] < e[2] + 0.4 * high))
        faces, over = reduced(*face, HEAD, looked), {name: reduced(*mesh, PIECES[name]) for name, mesh in self.hairs.items()}
        for level in (0, 1):
            self.put(level, 'body', 'c', *faces[level], face)
            for name, mesh in self.hairs.items():
                q, t = over[name][level]
                follow = (0, 0, 0) if name == 'hood' else (0, 0, 0.35) if name == 'collar' else (0, 0, 1)
                self.put(level, name, {'cap': 'hat', 'collar': 'a', 'hood': 'a'}.get(name, 'd'), q, t, mesh, follow=follow)
            # The cap's peak; and a brim all round in its place.
            n = (7, 4)[level]
            a = np.linspace(-1.05, 1.05, n)
            rows = [np.stack([np.sin(a) * wide * m, cy + np.cos(a) * (front - cy) * m + o, brow - h - 0.02 * k * np.sin(a) ** 2 * (1 + o * 9)], 1)
                    for m, o, h in ((0.9, 0, -0.002), (0.97, 0.072 * k, 0.018 * k))]
            self.put(level, 'visor', 'hat', *slab(rows[0], rows[1], 0.005), None, follow=(0, 0, 1), sharp=True)
            n = (16, 8)[level]
            a = np.arange(n + 1) / n * 2 * np.pi
            rows = [np.stack([np.sin(a) * (wide + o), cy + np.cos(a) * (front - cy + o), brow - 0.02 * k * (1 - np.cos(a)) / 2 * 2 - h], 1) for o, h in ((-0.008, -0.004), (0.055 * k, 0.03 * k))]
            self.put(level, 'brim', 'hat', *slab(rows[0], rows[1], 0.004), None, follow=(0, 0, 1), sharp=True)
        for ball in self.eyes:
            c, r = ball.mean(0), np.ptp(ball[:, 0]) / 2
            a = (np.arange(8) + 0.5) / 8 * 2 * np.pi
            at_ = np.vstack([[c + [0, r, 0]]] + [np.stack([c[0] + np.cos(a) * r * np.sin(u), np.full(8, c[1] + r * np.cos(u)), c[2] + np.sin(a) * r * np.sin(u)], 1) for u in (0.6, 1.3)])
            t = np.array([(0, 1 + (k + 1) % 8, 1 + k) for k in range(8)] + [q for k in range(8) for l in [(k + 1) % 8] for q in ((1 + k, 1 + l, 9 + l), (1 + k, 9 + l, 9 + k))])
            self.put(0, 'body', 'eye', at_, t, (at_, t), follow=(0, 0, 1))
        # From far off one lump, its hair where that lies over the skin.
        whole = biggest(*H.surface(np.maximum(np.minimum(H.soft(H.d, 0.006), short), self.neck[2] - 0.03 * k - z)))
        (q, t), = reduced(*whole, [FAR['head']])
        at_ = lambda a: map_coordinates(a, ((q[t].mean(1) - H.lo) / H.h).T, order=1, mode='nearest')
        hairy = at_(short) < at_(H.d)
        self.put(2, 'body', 'c', q, t[~hairy], whole, follow=(0, 0, 1))
        self.put(2, 'body', 'd', q, t[hairy], whole, follow=(0, 0, 1))

    # ---------- all of them ----------

    def opens(self, mesh):
        """Of each corner of the body how much of what is round it is open, of the 10 cm before it: in the mouth nothing."""
        tree, used, out = cKDTree(self.at[np.unique(mesh[1])]), np.unique(mesh[1]), np.ones(len(self.at))
        f = self.F
        n = self.facing[used]
        rays = ball(24)
        seen = np.zeros(len(used))
        for r in rays:
            way = np.where((n @ r)[:, None] < 0, -r, r)
            hit = np.zeros(len(used), bool)
            for m in np.linspace(0.016, 0.1, 9):
                d, i = tree.query(self.at[used] + way * m)
                hit |= (d < 0.007) | (((self.at[used] + way * m - self.at[used][i]) * self.facing[used][i]).sum(1) < -0.002) & (d < 0.02)
            seen += ~hit
        out[used] = seen / len(rays)
        return out

    def light(self, at, n):
        """How much of the sky's half over each place, as it faces, is open past the rest of someone, 0 to 1."""
        f, out = self.F, np.zeros(len(at))
        rays = ball(64)
        total = np.zeros(len(at))
        for r in rays:
            by = np.maximum(n @ r, 0)
            free = np.ones(len(at), bool)
            for m in (0.03, 0.05, 0.08, 0.12, 0.17, 0.23, 0.3):
                q = (at + r * m + n * 0.012 - f.lo) / f.h
                free &= map_coordinates(self.solid, q.T, order=1, mode='constant', cval=1.0) > 0
            out += by * free
            total += by
        return out / np.maximum(total, 1e-9)

    def put(self, level, piece, paint, at, t, fine, follow=None, sharp=False):
        """Adds a part: fine: the mesh it was drawn from, whose light it takes."""
        if not len(t): return
        used, t = np.unique(t, return_inverse=True)
        at, t = at[used], t.reshape(-1, 3)
        if sharp:  # each triangle faces its own way
            at, t = at[t].reshape(-1, 3), np.arange(3 * len(t)).reshape(-1, 3)
            n = normals(at, t)
        else:
            fn = normals(*fine)
            which = np.unique(fine[1])
            d, i = cKDTree(fine[0][which]).query(at, k=6)
            by = 1 / (d + 0.004)
            n = unit_rows((fn[which][i] * by[..., None]).sum(1))
            own = normals(at, t)
            n = unit_rows(np.where(((n * own).sum(1) > 0.3)[:, None], n, own))
            n[np.linalg.norm(n, axis=1) < 0.5] = [0, 0, 1]  # where two faces back to back leave none
        if follow is None:
            body = np.unique(self.M.skin)
            if paint != 'c': body = body[self.hand[body] < 0.5]
            d, i = cKDTree(self.at[body]).query(at, k=10)
            by = 1 / (d + 0.01)
            by /= by.sum(1)[:, None]
            follow = np.stack([(w[body][i] * by).sum(1) for w in (self.arm, self.fore, self.head)], 1)
        follow = np.broadcast_to(np.asarray(follow, float), (len(at), 3))
        self.levels[level].append((piece, paint, at, t, n, self.light(at, n), follow))

    def numbers(self):
        """What the app must know of it: where its joints, its eyes and its clothes' edges are, m."""
        e = self.eye.mean(0)
        r = lambda v: [round(float(x), 4) for x in np.atleast_1d(v)]
        front = self.at[(np.abs(self.at[:, 0]) < 0.01) & (self.at[:, 2] > self.neck[2]), 1].max()
        return {'shoulder': r(self.shoulder), 'elbow': r(self.elbow), 'wrist': r(self.wrist), 'neck': r(self.neck), 'eye': r([e[0], self.eye[:, 1].max(), e[2]]), 'mouth': r(self.lips),
                'skull': r(self.skull)[0], 'hem': r(self.hem)[0], 'knee': r(self.knee[2])[0], 'nose': r(front)[0]}


unit_rows = lambda n: n / (np.linalg.norm(n, axis=1)[:, None] + 1e-12)


def ball(n):
    """n ways, evenly round."""
    i = np.arange(n) + 0.5
    z, a = 1 - 2 * i / n, np.pi * (1 + 5 ** 0.5) * i
    return np.stack([np.sqrt(1 - z * z) * np.cos(a), np.sqrt(1 - z * z) * np.sin(a), z], 1)


def slab(a, b, thick):
    """A sheet between two rows of points, as thick as it says."""
    n, off = len(a), np.array([0, 0, thick])
    at = np.vstack([a, b, a - off, b - off])
    t = []
    for i in range(n - 1):
        t += [(i, n + i, n + i + 1), (i, n + i + 1, i + 1), (2 * n + i, 3 * n + i + 1, 3 * n + i), (2 * n + i, 2 * n + i + 1, 3 * n + i + 1)]
        t += [(n + i, 3 * n + i, 3 * n + i + 1), (n + i, 3 * n + i + 1, n + i + 1)]
    t = np.array(t)
    up = np.cross(at[t[0, 1]] - at[t[0, 0]], at[t[0, 2]] - at[t[0, 0]])[2]
    return at, t if up > 0 else t[:, ::-1]


def made(job):
    data, name = job
    one = Someone(Model(data), name)
    print(name, [sum(len(p[3]) for p in l) for l in one.levels], 'triangles', flush=True)
    return name, one.levels, one.numbers()


def pack(people):
    """The file, gzipped: the length of the head (4 bytes), the head (JSON: the names of the pieces and the paints, UNIT, and of each of them its
    numbers and of each level its parts: [piece, paint, corners, triangles]) and then, part after part: places (3 int16 a corner), how much it follows
    the arm, the forearm and the head, its light and the way it faces (4 and 3 int8, and one more), and the triangles (3 uint16)."""
    head, body = {'pieces': list(PIECES), 'paints': PAINTS, 'unit': UNIT, 'who': {}}, b''
    for name, levels, numbers in people:
        head['who'][name] = {**numbers, 'levels': []}
        for parts in levels:
            rows = []
            for piece, paint, at, t, n, light, follow in parts:
                rows.append([list(PIECES).index(piece), PAINTS.index(paint), len(at), len(t)])
                share = np.round(np.clip(np.c_[follow, light], 0, 1) * UNIT['share'])
                body += np.round(at * UNIT['place']).astype('<i2').tobytes() + share.astype('i1').tobytes()
                body += np.round(np.c_[n, np.zeros(len(n))] * UNIT['normal']).astype('i1').tobytes() + t.astype('<u2').tobytes()
            head['who'][name]['levels'].append(rows)
    head = json.dumps(head, separators=(',', ':')).encode()
    head += b' ' * (-len(head) % 4)
    with open(OUT, 'wb') as f: f.write(gzip.compress(len(head).to_bytes(4, 'little') + head + body, 9, mtime=0))
    print(OUT, os.path.getsize(OUT), 'bytes')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--data', required=True, help="MakeHuman's data: MPFB2's folder with 3dobjs, targets and rigs")
    data = ap.parse_args().data
    with Pool(4) as pool: pack(pool.map(made, [(data, name) for name in WHO], 1))


if __name__ == '__main__': main()
