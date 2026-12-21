"""The trees' and the plants' pictures of the 3D world: for each of SHEETS in web/js/engine/scenery.js a picture,
web/plants/NAME.webp (docs/generate.md; how the world draws them: docs/world3d.md, "Trees").

    python generate/plants.py [--only broad,grass] [--seeds 1,2,3,4 --out DIR]

From the repository's root, with node. Without --seeds each is made with the seed WORDS has for it, into web/plants/;
with them, each seed of each into DIR, to choose from.

Leaves, needles, twigs and plants are photographed on white and cut out: what is white goes, and the colour of what is
kept is spread into what went, so that further off, smaller, the picture has no white rim. Bark is a photo straight at
it, its edges meeting the other side's, like the materials (textures.py). Each is then brought to its plain colour on
the whole, its lights and darks kept, so that the world's colours for it hold.
"""
import argparse, json, os, subprocess, sys

import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(__file__))
from model import Model
from textures import blur, finish

# How big it is made, and kept (px); how light each colour is.
MADE, KEPT = 1024, 512
LUMA = np.float32([0.3, 0.59, 0.11])
CUT = "A high-resolution botanical studio photograph of {what}, isolated on a pure white background. Soft even " \
      "daylight, sharp focus everywhere, natural colours. Nothing else: no pot, no soil, no shadow, no text."
LAID = "A high-resolution, photorealistic photograph taken straight at {what}, filling the whole frame evenly, the " \
       "same all over. Soft overcast daylight, sharp focus everywhere, natural colours. No text, no markings."
# Of each: what it is, how it is made (CUT or LAID), and the seed chosen.
WORDS = {
    "broad": ("an irregular spray of fresh green beech and oak leaves on thin branching twigs, spreading out "
              "unevenly to the edges of the frame, with gaps between the leaves", CUT, 1),
    "pine": ("a cluster of Scots pine twigs, each ending in a tuft of long blue-green needles, filling the frame",
             CUT, 4),
    "fir": ("one flat spruce bough growing up from the bottom of the frame: dense short dark green needles on many side "
            "twigs, filling the frame", CUT, 4),
    "poplar": ("an irregular spray of small heart-shaped poplar leaves on thin branching twigs, spreading out "
               "unevenly to the edges of the frame, with gaps between the leaves", CUT, 1),
    "birch": ("an irregular spray of small light green birch leaves on thin hanging twigs, spreading out "
              "unevenly to the edges of the frame, with gaps between the leaves", CUT, 4),
    "willow": ("an irregular spray of narrow silvery green willow leaves on thin twigs, spreading out unevenly "
               "to the edges of the frame, with gaps between the leaves", CUT, 3),
    "fruit": ("an irregular spray of green apple tree leaves on short twigs, spreading out unevenly to the "
              "edges of the frame, with gaps between the leaves", CUT, 2),
    "bush": ("an irregular spray of small green hawthorn and hazel leaves on thin twigs, spreading out "
             "unevenly to the edges of the frame, with gaps between the leaves", CUT, 1),
    "twigs": ("bare thin brown and grey twigs of a deciduous tree in winter, branching out from the bottom of the frame "
              "and filling it, no leaves", CUT, 1),
    "bark": ("the bark of an old oak: deep rough furrows and ridges of grey-brown bark with a little green moss",
             LAID, 2),
    "birch-bark": ("the bark of a birch: smooth white bark with black horizontal marks and rough dark patches", LAID, 2),
    "pine-bark": ("the bark of a Scots pine: orange-brown bark in thin flaking plates", LAID, 2),
    "grass": ("one dense clump of long wild grass growing up from the bottom edge of the frame: many thin green blades, "
              "some bending over, no flowers, no seed heads, its tips near the top", CUT, 4),
    "flowers": ("one clump of tall meadow grass with wild flowers growing up from the bottom edge of the frame: "
                "buttercups, red clover and a few blue cornflowers among the blades", CUT, 4),
    "fern": ("one clump of green bracken ferns growing up from the bottom edge of the frame, its fronds spreading out",
             CUT, 3),
    "reed": ("one clump of tall common reeds growing up from the bottom edge of the frame: green stems and leaves and "
             "a few brown plumes at the top", CUT, 2),
}


def sheets():
    """SHEETS of web/js/engine/scenery.js: [{name, plain}]."""
    js = "import { SHEETS } from './web/js/engine/scenery.js'; console.log(JSON.stringify(SHEETS))"
    return json.loads(subprocess.run(["node", "--input-type=module", "-e", js], check=True, capture_output=True, text=True).stdout)


def plain(pic, colour):
    """pic, where it is not open, of colour on the whole: as much lighter or darker as colour is than its mean, and the
    rest added, as the world does with it (docs/world3d.md, "Materials")."""
    a = np.asarray(pic.convert("RGBA"), np.float32)
    rgb, alpha, want = a[..., :3], a[..., 3:] / 255, np.float32(colour)
    mean = (rgb * alpha).sum((0, 1)) / max(alpha.sum(), 1)
    s = (want @ LUMA) / max(mean @ LUMA, 1)
    a[..., :3] = (s * rgb + want - s * mean).clip(0, 255)
    return Image.fromarray(a.round().astype(np.uint8), "RGBA").convert(pic.mode)


def cut(pic):
    """The picture at KEPT, with alpha: what is as white as its background open, a margin round it too; the colour of
    what is kept spread into the open parts."""
    a = np.asarray(pic.resize((KEPT, KEPT), Image.LANCZOS), np.float32)
    rim = np.concatenate([a[:4].reshape(-1, 3), a[-4:].reshape(-1, 3), a[:, :4].reshape(-1, 3), a[:, -4:].reshape(-1, 3)])
    bg = np.median(rim, 0)
    # How far each pixel is from the background, as alpha; the colour without the background in it.
    d = np.abs(a - bg).max(2)
    alpha = np.clip((d - 14) / 36, 0, 1)
    m = KEPT // 64
    alpha[:m], alpha[-m:], alpha[:, :m], alpha[:, -m:] = 0, 0, 0, 0
    keep = alpha > 0.02
    rgb = np.where(keep[..., None], (a - bg * (1 - alpha[..., None])) / np.maximum(alpha[..., None], 0.02), 0)
    # Into the open parts the mean of what is kept round them, ever wider.
    w, c = keep.astype(np.float32), rgb * keep[..., None]
    out = rgb.copy()
    filled = keep.copy()
    for r in (2, 6, 18, 54, 160):
        cw, cc = blur(w[..., None], r)[..., 0], blur(c, r)
        k = ~filled & (cw > 1e-3)
        out[k] = cc[k] / cw[k, None]
        filled |= k
    out[~filled] = (c.sum((0, 1)) / max(w.sum(), 1))
    rgba = np.concatenate([out.clip(0, 255), alpha[..., None] * 255], 2)
    return Image.fromarray(rgba.round().astype(np.uint8), "RGBA")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", help="those named, as broad,grass")
    ap.add_argument("--seeds", help="instead of WORDS's: these, into --out")
    ap.add_argument("--out", default="web/plants")
    args = ap.parse_args()
    plains = {s["name"]: s["plain"] for s in sheets()}
    names = list(plains)
    missing = set(names) - set(WORDS)
    if missing:
        raise SystemExit(f"no words for {', '.join(sorted(missing))}")
    if args.only:
        names = [n for n in names if n in args.only.split(",")]
    m = Model([WORDS[n][1].format(what=WORDS[n][0]) for n in names])
    os.makedirs(args.out, exist_ok=True)
    for name in names:
        what, look, chosen = WORDS[name]
        for seed in map(int, args.seeds.split(",")) if args.seeds else [chosen]:
            pic = m.make(look.format(what=what), MADE, MADE, seed, wrap="tile" if look == LAID else False)
            to = f"{args.out}/{name}" + (f"-{seed}" if args.seeds else "")
            plain(finish(pic, KEPT) if look == LAID else cut(pic), plains[name]).save(to + ".webp", quality=90, method=6, exact=True)
            print(f"{to}.webp", flush=True)


if __name__ == "__main__":
    main()
