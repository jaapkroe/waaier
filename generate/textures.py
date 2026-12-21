"""The materials of the 3D world's ground and roads: for each of MATERIALS in web/js/engine/scenery.js a picture to lay
side by side, web/textures/NAME.webp (docs/generate.md; how the world draws them: docs/world3d.md, "Materials").

    python generate/textures.py [--only grass,asphalt] [--seeds 1,2,3,4 --out DIR]

From the repository's root, with node. Without --seeds each is made with the seed WORDS has for it, into web/textures/;
with them, each seed of each into DIR, to choose from.

A picture is a photo of its material straight from above, in its own colours, its edges meeting the other side's. Its
light and dark patches wider than an eighth of it are evened out, so that laid side by side it shows no pattern.
"""
import argparse, json, os, subprocess, sys

import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(__file__))
from model import Model

# How big it is made, and kept (px).
MADE, KEPT = 1280, 1024
LOOK = "A high-resolution, photorealistic photograph taken straight down from directly above at {what}. Soft overcast " \
       "daylight, sharp focus everywhere, natural colours. The surface fills the whole frame evenly, the same all over, " \
       "with no single large object. No perspective, no horizon, no sky, no shadows of people or things, no text, " \
       "no markings."
# Of each: what it is, and the seed chosen.
WORDS = {
    "grass": ("a real garden lawn of short mown grass: dense thin blades in slightly different greens, a few clover "
              "leaves and small weeds, bits of brown soil and dry blades between them", 3),
    "meadow": ("a real unmown meadow: long uneven grass blades bending every way, clover, dandelion leaves, a few small "
               "wild flowers and some dry yellow stalks", 3),
    "field": ("a real field of ripening wheat: dense yellow-green leaves and ears close together, glimpses of soil "
              "between them", 1),
    "forest": ("the real floor of a deciduous forest in summer: moss, short grass, small ferns and ivy among fallen "
               "leaves and twigs", 2),
    "heath": ("a real heathland: dense low heather with small purple flowers and brown woody stems, some dry grass", 4),
    "sand": ("real dry fine sand with small wind ripples and a few tiny shell fragments", 3),
    "rock": ("real bare grey mountain rock: rough weathered limestone with cracks, lichen and small loose stones", 2),
    "snow": ("real old snow on the ground: slightly uneven and granular, with small wind ripples", 1),
    "marsh": ("a real marsh: wet dark soil and shallow puddles between clumps of rushes and green grass", 3),
    "soil": ("the real dry stony soil of a vineyard: brown earth with small stones, pebbles and dry clods", 4),
    "slabs": ("a real pavement of square grey concrete paving slabs, 30 cm each, a little weathered and stained, in a "
              "straight grid with narrow joints", 2),
    "asphalt": ("a real asphalt road surface: dark grey bitumen with the small light grey and brown stones of its "
                "aggregate showing, a little worn, a few fine cracks and stains", 2),
    "setts": ("real old Belgian cobblestones: rough rounded blocks of grey and blue-grey sandstone, each about 15 cm, "
              "uneven in size and height, worn smooth on top, in irregular rows with dark gaps of sand and earth "
              "between them", 2),
    "gravel": ("a real white gravel road: compacted pale limestone gravel and dust with small loose stones", 4),
    "dirt": ("a real dirt track: compacted brown earth with small stones and fine dry cracks", 3),
    "verge": ("the real gravel shoulder of a country road: fine grey gravel, sand and dust with a few small tufts of "
              "grass and weeds", 2),
}


def materials():
    """MATERIALS of web/js/engine/scenery.js: [{name, size, ...}]."""
    js = "import { MATERIALS } from './web/js/engine/scenery.js'; console.log(JSON.stringify(MATERIALS))"
    return json.loads(subprocess.run(["node", "--input-type=module", "-e", js], check=True, capture_output=True, text=True).stdout)


def blur(a, r):
    """a blurred by a Gaussian of r px, as laid side by side: by its Fourier transform, which goes round by itself."""
    fy, fx = np.fft.fftfreq(a.shape[0])[:, None], np.fft.fftfreq(a.shape[1])[None, :]
    g = np.exp(-2 * (np.pi * r) ** 2 * (fx ** 2 + fy ** 2))
    return np.real(np.fft.ifft2(np.fft.fft2(a, axes=(0, 1)) * g[..., None], axes=(0, 1)))


def finish(pic):
    """The picture at KEPT, its patches wider than an eighth of it brought to its mean colour."""
    a = np.asarray(pic.resize((KEPT, KEPT), Image.LANCZOS), np.float32)
    even = a * (a.mean((0, 1)) + 4) / (blur(a, KEPT / 8) + 4)
    return Image.fromarray(even.clip(0, 255).round().astype(np.uint8))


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
        what, chosen = WORDS[name]
        for seed in map(int, args.seeds.split(",")) if args.seeds else [chosen]:
            pic = m.make(LOOK.format(what=what), MADE, MADE, seed, wrap="tile")
            to = f"{args.out}/{name}" + (f"-{seed}" if args.seeds else "")
            finish(pic).save(to + ".webp", quality=90, method=6)
            print(f"{to}.webp", flush=True)


if __name__ == "__main__":
    main()
