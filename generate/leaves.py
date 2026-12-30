"""The trees' pictures from photos of real leaves, needles and bark, in place of those plants.py paints with a model:
web/plants/NAME.webp for each of SPRAYS and BARKS (docs/generate.md).

    make photos [ONLY=oak,bark]

From the repository's root, with node; it needs no GPU. The photos are scans of ambientCG and Poly Haven, CC0: free for
any use. Each is fetched once (scans.py).

A scan has a few leaves, flat and apart. Each is cut out, and a spray is laid of them on twigs as web/js/view/leaves.js
does: turned and tipped each its own way, the deeper the darker, and throwing a shadow on what is under it. Bark is
evened out like the materials (textures.py). Each picture is brought to its plain colour on the whole (plants.py).
"""
import argparse, io, math, os, random, sys, zipfile

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter

sys.path.insert(0, os.path.dirname(__file__))
from plants import KEPT, plain, sheets
from scans import fetched
from textures import finish

AMBIENT = "https://ambientcg.com/get?file={0}_1K-JPG.zip"
HAVEN = "https://dl.polyhaven.org/file/ph-assets/"
# How large a spray is laid (px), before it is made KEPT.
LAID = 2 * KEPT
WOOD = (84, 80, 62)

# The scans of ambientCG: which way the tips of their leaves point, and those left out, counted from the top left: too
# eaten or too brown for a tree in summer. Of Poly Haven's, where each twig is on the sheet (of 1024 px), all tip up.
LEAVES = {
    "LeafSet003": ("up", ()), "LeafSet004": ("up", ()),
    "LeafSet010": ("up", ()), "LeafSet013": ("up", (1, 3, 4, 5)), "LeafSet014": ("up", ()), "LeafSet016": ("up", (3,)),
    "LeafSet022": ("up", (1, 4)), "LeafSet023": ("right", ()), "LeafSet024": ("up", (7, 8, 9)),
}
TWIGS = {
    "fir": ("fir_tree_01", [(195, 35, 440, 325), (665, 35, 965, 380), (310, 400, 660, 800), (645, 455, 990, 855)]),
    "pine": ("pine_tree_01", [(30, 20, 225, 440)]),
}


def ambient(name, what):
    """The picture `what` (Color, Opacity) of ambientCG's scan of that name."""
    with zipfile.ZipFile(fetched(AMBIENT.format(name), name + "_1K.zip")) as z:
        return Image.open(io.BytesIO(z.read(f"{name}_1K-JPG_{what}.jpg")))


def haven(path):
    return Image.open(fetched(HAVEN + path, path.split("/")[-1]))


def apart(pic):
    """Each thing apart in a picture (RGBA), alone and cut to its box, from the top left on: found at a quarter of its size."""
    mask = pic.getchannel("A")
    small = np.asarray(mask.resize((mask.width // 4, mask.height // 4), Image.BOX)) > 40
    seen, out, at = np.zeros_like(small), [], []
    for y, x in zip(*np.nonzero(small)):
        if seen[y, x]:
            continue
        seen[y, x], todo, of = True, [(y, x)], []
        while todo:
            p = todo.pop()
            of.append(p)
            for q in ((p[0] + j, p[1] + i) for j in (-1, 0, 1) for i in (-1, 0, 1)):
                if 0 <= q[0] < small.shape[0] and 0 <= q[1] < small.shape[1] and small[q] and not seen[q]:
                    seen[q] = True
                    todo.append(q)
        if len(of) > 60:
            its = np.zeros(small.shape, np.uint8)
            its[tuple(np.transpose(of))] = 255
            its = Image.fromarray(its).filter(ImageFilter.MaxFilter(3)).resize(mask.size, Image.NEAREST)
            one = pic.copy()
            one.putalpha(ImageChops.darker(mask, its))
            out.append(one.crop(its.getbbox()))
            at.append(its.getbbox())
    return [out[i] for i in sorted(range(len(out)), key=lambda i: (round(at[i][1] / 150), at[i][0]))]


def upright(pic):
    """A leaf (RGBA) whose tip points up, turned so that the way from the foot of its stalk to its tip runs along the
    middle, from the left edge to the right."""
    pic = pic.rotate(-90, expand=True)
    a = np.asarray(pic)[..., 3] > 128
    xs = np.nonzero(a.any(0))[0]
    x0, x1, end = xs[0], xs[-1], max(2, len(xs) // 40)
    foot, tip = np.nonzero(a[:, x0:x0 + end])[0].mean(), np.nonzero(a[:, x1 - end:x1 + 1])[0].mean()
    way, side = math.atan2(tip - foot, x1 - x0), int(1.4 * pic.height) + 8
    w, c, s = int(math.hypot(tip - foot, x1 - x0)), math.cos(way), math.sin(way)
    return pic.transform((w, side), Image.AFFINE, (c, -s, x0 + s * side / 2, s, c, foot - c * side / 2), Image.BICUBIC)


def leaves(name, colour):
    """The leaves of a scan, or the twigs of TWIGS, each upright(); together of that colour."""
    if name in TWIGS:
        of, at = TWIGS[name]
        pic, mask = (haven(f"Models/png/1k/{of}/{of}_twig_{k}_1k.png").convert("RGB") for k in ("diff", "alpha"))
        pic.putalpha(mask.convert("L"))
        # The largest thing in each box: scraps of others lie in its corners.
        out = [max(apart(pic.crop(b)), key=lambda p: p.width * p.height) for b in at]
    else:
        way, not_ = LEAVES[name]
        pic = ambient(name, "Color").convert("RGB")
        pic.putalpha(ambient(name, "Opacity").convert("L"))
        out = [p.rotate(90 if way == "right" else 0, expand=True) for i, p in enumerate(apart(pic)) if i + 1 not in not_]
    out = [upright(p) for p in out]
    a = np.concatenate([np.asarray(p, np.float32).reshape(-1, 4) for p in out])
    k = np.float32(colour) / np.maximum((a[:, :3] * a[:, 3:]).sum(0) / a[:, 3:].sum(), 1)
    return [Image.merge("RGBA", [c.point(lambda v, f=f: v * f) for c, f in zip(p.split(), (*k.tolist(), 1))]) for p in out]


class Spray:
    """A picture of leaves over each other, laid one by one."""

    def __init__(self, seed):
        self.rgb, self.a = np.zeros((LAID, LAID, 3), np.float32), np.zeros((LAID, LAID), np.float32)
        self.rnd = random.Random(seed)

    def lay(self, pic, x, y, way, long, squash, light, shade=0.4):
        """A leaf, its foot at (x, y), along `way` (rad), long (all parts of the picture); squash: how much narrower for
        it is seen aslant; light: of the half above its midrib and the one below; shade: of the shadow it throws."""
        long *= LAID
        small = pic.resize((max(2, round(long)), max(2, round(pic.height * long / pic.width * squash))), Image.LANCZOS)
        r, pad = math.hypot(small.width, small.height / 2), 10
        px, py = x * LAID, y * LAID
        x0, y0, n = int(px - r) - pad, int(py - r) - pad, int(2 * r) + 2 * pad
        c, s = math.cos(way), math.sin(way)
        dx, dy = x0 - px, y0 - py
        up = small.transform((n, n), Image.AFFINE, (c, s, c * dx + s * dy, -s, c, -s * dx + c * dy + small.height / 2), Image.BICUBIC)
        shadow = up.getchannel("A").filter(ImageFilter.GaussianBlur(5))
        a = np.asarray(up, np.float32)
        # What is of it on the picture.
        u0, v0, u1, v1 = max(0, x0), max(0, y0), min(LAID, x0 + n), min(LAID, y0 + n)
        if u0 >= u1 or v0 >= v1:
            return
        here, part = np.s_[v0:v1, u0:u1], np.s_[v0 - y0:v1 - y0, u0 - x0:u1 - x0]
        dark = np.roll(np.asarray(shadow, np.float32) / 255, (5, 2), (0, 1))[part][..., None]
        cover = a[part][..., 3:] / 255
        # How far each pixel is off the midrib, -1 .. 1, up to which the one half goes over in the other.
        yy, xx = np.mgrid[v0:v1, u0:u1]
        off = (-s * (xx - px) + c * (yy - py)) * (-1 if c > 0 else 1)
        k = light[1] + (light[0] - light[1]) * np.clip(off / (long * 0.04) + 0.5, 0, 1)[..., None]
        rgb = a[part][..., :3] * k
        # A leaf in the light is a little yellower, one in the shade bluer.
        rgb *= 1 + (k - 1) * np.float32([0.12, 0, -0.25])
        self.rgb[here] = self.rgb[here] * (1 - shade * dark) * (1 - cover) + rgb * cover
        self.a[here] = self.a[here] * (1 - cover[..., 0]) + cover[..., 0]

    def twig(self, points, wide):
        """A twig along a curve of three points, wide at its foot and half that at its end, lit from above."""
        p, t = np.float32(points) * LAID, np.linspace(0, 1, 24)[:, None]
        at = p[0] * (1 - t) ** 2 + p[1] * 2 * t * (1 - t) + p[2] * t * t
        way = np.gradient(at, axis=0)
        side = np.stack([-way[:, 1], way[:, 0]], 1) / np.maximum(np.hypot(*way.T), 1e-3)[:, None]
        side *= np.where(side[:, 1:] + side[:, :1] > 0, -1, 1) * wide * LAID * (1 - t / 2) / 2
        for a, b, k in ((side, -side, 0.7), (side, side * 0.1, 1.2)):
            mask = Image.new("L", (LAID, LAID))
            ImageDraw.Draw(mask).polygon([tuple(q) for q in np.concatenate([at + a, (at + b)[::-1]]).tolist()], fill=255)
            cover = np.asarray(mask.filter(ImageFilter.GaussianBlur(0.8)), np.float32)[..., None] / 255
            self.rgb = self.rgb * (1 - cover) + np.float32(WOOD) * k * cover
            self.a = self.a * (1 - cover[..., 0]) + cover[..., 0]

    def dress(self, all):
        """All that is to be laid, dicts of lay()'s with their depth z (0 behind, 1 in front), the deepest first."""
        r = self.rnd
        for one in sorted(all, key=lambda o: o["z"]):
            k, bend = (0.3 + 0.85 * one.pop("z")) * r.uniform(0.86, 1.14), r.uniform(0, 0.12)
            self.lay(**one, light=(k * (1 + bend), k * (1 - bend)))

    def done(self):
        """The spray at KEPT, faded out over a sixteenth of it at its edges (plants.py)."""
        i = np.arange(LAID, dtype=np.float32)
        side = (np.minimum(i, LAID - 1 - i) / (LAID / 16)).clip(0, 1)
        a = self.a * np.minimum.outer(side, side)
        # Shrunk with its colour as much as it covers, so that no edge takes the dark of what is open.
        full = np.concatenate([self.rgb * (a / np.maximum(self.a, 1e-3))[..., None], a[..., None] * 255], 2)
        small = np.stack([np.asarray(Image.fromarray(full[..., k]).resize((KEPT, KEPT), Image.BOX)) for k in range(4)], 2)
        small[..., :3] /= np.maximum(small[..., 3:] / 255, 1e-3)
        # Where nothing is, the mean of what is, for the smaller sizes it is drawn at.
        w = small[..., 3:]
        small[..., :3] = np.where(w > 1, small[..., :3], (small[..., :3] * w).sum((0, 1)) / w.sum())
        return Image.fromarray(small.clip(0, 255).round().astype(np.uint8), "RGBA")


def tufts(seed, of, tips, many, long, squash=1.0):
    """A tree's spray: `tips` twigs from the foot, spread over a rounded card, each ending in `many` leaves."""
    s, all = Spray(seed), []
    r, pics = s.rnd, of
    for i in range(tips):
        a, far = i * 2.39996 + seed, (0.5 - long * 0.95) * math.sqrt((i + 0.5) / tips) * r.uniform(0.85, 1.12)
        x, y, z = 0.5 + math.cos(a) * far, 0.5 + math.sin(a) * far, r.random()
        way = math.atan2(y - 0.95, x - 0.5) + r.uniform(-0.5, 0.5)
        if i % 3 == 0:
            s.twig([(0.5 + (x - 0.5) * 0.3, 0.8 + (y - 0.8) * 0.3), (0.5 + (x - 0.5) * 0.6, 0.7 + (y - 0.7) * 0.6), (x, y)], 0.007)
        for k in range(many):
            off = ((k + 0.5) / many - 0.5) * 3.6 + r.uniform(-0.3, 0.3)
            back = long * 0.55 * abs(off) * r.uniform(0.3, 0.7)
            all.append(dict(pic=r.choice(pics), x=x - math.cos(way) * back, y=y - math.sin(way) * back, way=way + off,
                            long=long * r.uniform(0.72, 1.15), squash=squash * r.uniform(0.6, 1), z=z * 0.7 + 0.3 * r.random()))
    s.dress(all)
    return s.done()


def feathers(seed, of, many, pairs, reach, long, squash=1.0):
    """One of leaves that are feathers, as an ash's: leaflets in pairs along a stalk, one at its end."""
    s, all = Spray(seed), []
    r = s.rnd
    for i in range(many):
        a, far = i * 2.39996 + seed, 0.3 * math.sqrt((i + 0.5) / many)
        x, y, z, way = 0.5 + math.cos(a) * far, 0.5 + math.sin(a) * far, r.random(), a + r.uniform(-0.5, 0.5)
        bend, l = r.uniform(-0.35, 0.35), reach * r.uniform(0.8, 1.1)
        at = lambda t: (x + math.cos(way + bend * t) * l * (t - 0.4), y + math.sin(way + bend * t) * l * (t - 0.4))
        if i % 3 == 0:
            s.twig([(0.5 + (x - 0.5) * 0.35, 0.72), (0.5 + (x - 0.5) * 0.7, y + (0.72 - y) * 0.4), at(0)], 0.007)
        s.twig([at(0), at(0.5), at(1)], 0.005)
        for k in range(pairs * 2 + 1):
            end = k == pairs * 2
            t = 1 if end else 0.2 + 0.75 * (k // 2) / (pairs - 1)
            all.append(dict(pic=r.choice(of), x=at(t)[0], y=at(t)[1], long=long * r.uniform(0.82, 1.1),
                            way=way + bend * t + (0 if end else (1 if k % 2 else -1) * r.uniform(0.75, 1.05)),
                            squash=squash * r.uniform(0.75, 1), z=z * 0.75 + 0.25 * r.random()))
    s.dress(all)
    return s.done()


def strands(seed, of, many, step, long, out, squash=1.0):
    """One that hangs, as a birch's: `many` strands from above, a leaf every `step`, on both sides in turn."""
    s, all = Spray(seed), []
    r = s.rnd
    for i in range(many):
        x, way, z, points = 0.09 + 0.82 * (i + r.uniform(0.2, 0.8)) / many, math.pi / 2 + r.uniform(-0.12, 0.12), r.random(), []
        reach = math.sqrt(max(0.02, 0.235 - (x - 0.5) ** 2))
        y, low, k = 0.5 - reach * r.uniform(0.8, 1), 0.5 + reach * r.uniform(0.55, 1) - long * 0.7, 0
        while y < low:
            way += r.uniform(-0.07, 0.07)
            x += math.cos(way) * step
            points.append((x, y))
            all.append(dict(pic=r.choice(of), x=x, y=y, way=way + (1 if k % 2 else -1) * out * r.uniform(0.6, 1.3),
                            long=long * r.uniform(0.75, 1.15), squash=squash * r.uniform(0.6, 1), z=z * 0.6 + 0.4 * r.random()))
            y += step
            k += 1
        if len(points) > 3:
            s.twig([points[0], points[len(points) // 2], points[-1]], 0.006)
    s.dress(all)
    return s.done()


def meeting(pic, part):
    """That part of a scan of bark, each way, from its top left: larger, and its edges made to meet the other side's, by
    going over there into what comes next on the scan."""
    a, n = np.asarray(pic.convert("RGB"), np.float32), int(min(pic.size) * part)
    over = min(n // 6, min(pic.size) - n)
    t = np.linspace(0, 1, over)
    out = a[:n + over, :n + over].copy()
    out[:over] = out[:over] * t[:, None, None] + out[n:] * (1 - t[:, None, None])
    out[:, :over] = out[:, :over] * t[:, None] + out[:, n:] * (1 - t[:, None])
    return Image.fromarray(out[:n, :n].round().astype(np.uint8))


def bough(seed, of, many, long):
    """A spruce's or fir's: one flat bough up from the foot, of `many` twigs on either side, the longest the lowest."""
    s, all = Spray(seed), []
    r = s.rnd
    s.twig([(0.5, 0.99), (0.51, 0.6), (0.5, 0.2)], 0.01)
    for i in range(many * 2):
        e, t = 1 if i % 2 else -1, i / (many * 2)
        far = long * (1 - 0.72 * t) * r.uniform(0.8, 1.05)
        way = -math.pi / 2 + e * (1.05 - 0.45 * t) + r.uniform(-0.1, 0.1)
        x, y, z = 0.5, 0.96 - 0.8 * t, 0.35 + 0.5 * r.random()
        at = lambda f: (x + math.cos(way) * far * f, y + math.sin(way) * far * f)
        s.twig([at(0), at(0.4), at(0.7)], 0.006)
        for f, turn, size in ((0.05, 0.4, 0.55), (0.1, -0.4, 0.55), (0.3, 0.3, 0.5), (0.35, -0.3, 0.5), (0.35, 0, 0.72)):
            all.append(dict(pic=r.choice(of), x=at(f)[0], y=at(f)[1], way=way + turn * r.uniform(0.6, 1.3),
                            long=far * size * r.uniform(0.95, 1.15), squash=r.uniform(0.8, 1), z=z + 0.15 * (turn == 0)))
    all.append(dict(pic=of[2], x=0.5, y=0.33, way=-math.pi / 2, long=0.3, squash=0.9, z=0.8))
    s.dress(all)
    return s.done()


# Each tree's spray, of leaves of its plain colour c. No scan is of a birch's, so it takes the small toothed ones of a
# hornbeam, and an ash's leaflets are those of the narrowest leaves there are.
SPRAYS = {
    "broad": lambda c: tufts(11, leaves("LeafSet024", c) + leaves("LeafSet014", c), 48, 6, 0.105),
    "oak": lambda c: tufts(13, leaves("LeafSet016", c), 44, 6, 0.12),
    "maple": lambda c: tufts(17, leaves("LeafSet010", c), 40, 4, 0.165),
    "ash": lambda c: feathers(19, leaves("LeafSet003", c), 34, 5, 0.27, 0.1, 0.8),
    "poplar": lambda c: tufts(23, leaves("LeafSet004", c) + leaves("LeafSet023", c), 60, 5, 0.09),
    "birch": lambda c: strands(37, leaves("LeafSet014", c), 17, 0.026, 0.066, 0.75),
    "willow": lambda c: strands(41, leaves("LeafSet013", c), 20, 0.027, 0.115, 0.42, 0.8),
    "fruit": lambda c: tufts(53, leaves("LeafSet022", c) + leaves("LeafSet003", c), 46, 6, 0.1),
    "bush": lambda c: tufts(67, leaves("LeafSet014", c) + leaves("LeafSet024", c), 66, 7, 0.078),
    "pine": lambda c: tufts(71, leaves("pine", c), 30, 3, 0.27),
    "fir": lambda c: bough(83, leaves("fir", c), 9, 0.5),
}
BARKS = {
    "bark": lambda c: meeting(ambient("Bark002", "Color"), 0.5),
    "pine-bark": lambda c: meeting(haven("Textures/jpg/1k/pine_bark/pine_bark_diff_1k.jpg"), 0.55),
    "smooth-bark": lambda c: meeting(ambient("Bark005", "Color"), 0.7),
}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", help="those named, as oak,bark")
    ap.add_argument("--out", default="web/plants")
    args = ap.parse_args()
    plains = {s["name"]: s["plain"] for s in sheets()[0]}
    os.makedirs(args.out, exist_ok=True)
    for name, make in {**SPRAYS, **BARKS}.items():
        if args.only and name not in args.only.split(","):
            continue
        pic = make(plains[name])
        if name in BARKS:
            pic = finish(pic.convert("RGB"), KEPT)
        plain(pic, plains[name]).save(f"{args.out}/{name}.webp", quality=90, method=6, exact=True)
        print(f"{args.out}/{name}.webp", flush=True)


if __name__ == "__main__":
    main()
