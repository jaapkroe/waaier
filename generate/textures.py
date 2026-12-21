"""The materials of the 3D world's ground and roads: for each of MATERIALS in web/js/engine/scenery.js a picture to lay
side by side, web/textures/NAME.webp (docs/generate.md; how the world draws them: docs/world3d.md, "Materials").

    python generate/textures.py [--only grass,asphalt] [--seeds 1,2,3 --out DIR]

From the repository's root, with node. Without --seeds each is made with the seed WORDS has for it, into web/textures/;
with them, each seed of each into DIR, to choose from.

A picture is of its material straight from above, its edges meeting the other side's, and holds only its detail: each
pixel's colour over that of the picture round it, at most some metres off, as 128 for the same. The world lays it over
the colour the ground or the road has there, so the season, the light and the place stay theirs, and far off, where
the picture is a blur, the colour is as it was.
"""
import argparse, json, os, subprocess, sys

import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(__file__))
from model import Model

# How big it is made, and kept (px).
MADE, KEPT = 1024, 512
LOOK = "A seamless texture: a photo shot straight down at {what}, filling the whole picture, the same all over, with no " \
       "single large thing in it. Evenly lit under a bright overcast sky, no perspective. No horizon, no sky, no shadows " \
       "of things, no people, no text, no markings."
# Of each: what it is, how strongly its detail shows (1: as in the photo), and the seed chosen.
WORDS = {
    "grass": ("a short mown lawn of green grass, blades and small clover leaves", 0.8, 3),
    "meadow": ("a meadow of long uneven grass with some clover and small wild flowers", 0.8, 1),
    "field": ("a farm field of dense young wheat, thin green blades close together", 0.7, 1),
    "forest": ("the floor of a forest: fallen leaves, pine needles, moss and small twigs", 0.8, 2),
    "heath": ("a dense even carpet of low heather", 0.8, 2),
    "sand": ("dry fine sand with small ripples", 0.6, 1),
    "rock": ("bare weathered grey rock with cracks and small loose stones", 0.8, 1),
    "snow": ("old snow, slightly uneven, with small wind ripples", 0.5, 3),
    "marsh": ("a marsh of wet grass, rushes and patches of mud", 0.8, 2),
    "soil": ("dry stony soil between vines, small stones and clods of earth", 0.8, 2),
    "slabs": ("square grey concrete paving slabs, 30 cm each, in a straight grid", 0.7, 2),
    "asphalt": ("a dry asphalt road surface, fine grey grit with small stones, no lines, no cracks", 0.7, 2),
    "setts": ("small square grey granite setts, each 10 cm across, laid in straight rows, sand in the joints", 0.8, 2),
    "gravel": ("a gravel path of loose small pale stones", 0.8, 2),
    "dirt": ("a dirt track of packed brown earth with small stones", 0.8, 2),
}


def materials():
    """MATERIALS of web/js/engine/scenery.js: [{name, size}]."""
    js = "import { MATERIALS } from './web/js/engine/scenery.js'; console.log(JSON.stringify(MATERIALS))"
    return json.loads(subprocess.run(["node", "--input-type=module", "-e", js], check=True, capture_output=True, text=True).stdout)


def blur(a, r):
    """a blurred by a Gaussian of r px, as laid side by side: by its Fourier transform, which goes round by itself."""
    fy, fx = np.fft.fftfreq(a.shape[0])[:, None], np.fft.fftfreq(a.shape[1])[None, :]
    g = np.exp(-2 * (np.pi * r) ** 2 * (fx ** 2 + fy ** 2))
    return np.real(np.fft.ifft2(np.fft.fft2(a, axes=(0, 1)) * g[..., None], axes=(0, 1)))


def finish(pic, strength):
    """Its detail: each pixel's colour over that of the picture round it, times strength, as 128 for the same."""
    a = np.asarray(pic.resize((KEPT, KEPT), Image.LANCZOS), np.float32)
    # What is round it: an eighth of the picture, so that light and dark patches as large do not repeat.
    ratio = (a + 4) / (blur(a, KEPT / 16) + 4)
    d = 1 + strength * (ratio - 1)
    return Image.fromarray((d * 128).clip(0, 255).astype(np.uint8))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", help="those named, as grass,asphalt")
    ap.add_argument("--seeds", help="instead of WORDS's: these, into --out")
    ap.add_argument("--out", default="web/textures")
    args = ap.parse_args()
    names = [m["name"] for m in materials()]
    missing = set(names) - set(WORDS)
    if missing:
        raise SystemExit(f"no words for {', '.join(sorted(missing))}")
    if args.only:
        names = [n for n in names if n in args.only.split(",")]
    m = Model()
    os.makedirs(args.out, exist_ok=True)
    for name in names:
        what, strength, chosen = WORDS[name]
        for seed in map(int, args.seeds.split(",")) if args.seeds else [chosen]:
            pic = m.make(LOOK.format(what=what), MADE, MADE, seed, wrap="tile")
            to = f"{args.out}/{name}" + (f"-{seed}" if args.seeds else "")
            if args.seeds:
                pic.save(to + "-raw.jpg", quality=90)
            finish(pic, strength).save(to + ".webp", quality=85, method=6)
            print(f"{to}.webp", flush=True)


if __name__ == "__main__":
    main()
