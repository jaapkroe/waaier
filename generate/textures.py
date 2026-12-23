"""The materials of the 3D world: for each of MATERIALS in web/js/engine/scenery.js, the ground's and the roads', KIT in
web/js/view/rider3d.js, the riders', SURFACES in web/js/view/signs3d.js, the signs', and FRONTS in
web/js/engine/things.js, the houses', a picture to lay side by side, web/textures/NAME.webp (docs/generate.md; how the
world draws them: docs/world3d.md, "Materials", "Drawing it").

    python generate/textures.py [--only grass,asphalt] [--seeds 1,2,3,4 --out DIR]

From the repository's root, with node. Without --seeds each is made with the seed WORDS has for it, into web/textures/;
with them, each seed of each into DIR, to choose from.

A picture is a photo of its material straight from above, or of a wall or roof straight on, in its own colours, its
edges meeting the other side's. Its patches of light, dark or colour, of a quarter of its width and more, are evened
out, so that laid side by side it shows no pattern.
"""
import argparse, json, os, subprocess, sys

import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(__file__))
from model import Model

# How big each picture is made (px); and of each list, where it is and how big its pictures are kept (px), smaller for
# the riders and signs, which are seen small.
MADE = 1280
LISTS = [("engine/scenery.js", "MATERIALS", 1024), ("view/rider3d.js", "KIT", 256), ("view/signs3d.js", "SURFACES", 256),
         ("engine/things.js", "FRONTS", 512)]
# The words for each: what it is, in LOOK.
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
    "field": ("a field of young green crop like an even carpet, its short shoots all alike and close together, "
              "the same all over, no rows, no tracks, no centre", 3),
    "forest": ("the real floor of a beech forest in summer: dark brown fallen leaves, small twigs, beech nuts and "
               "soil, with a few small patches of moss", 2),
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
    "setts": ("the real old cobblestones of a Flemish farm road: tightly laid courses of dark grey-brown granite "
              "setts, each about 15 cm, their tops worn smooth and a little polished, uneven in height, with dark "
              "muddy joints, the same all over", 1),
    "clinkers": ("the real street of a Dutch town: red-brown baked clinker bricks, 20 by 10 cm, laid tightly in a neat "
                 "herringbone pattern, each brick a little different in colour, sand in the narrow joints", 1),
    "gravel": ("a real strade bianche road in Tuscany: compacted pale beige limestone gravel and dust with faint "
               "tyre ruts and a few small loose stones", 1),
    "dirt": ("a real path of packed earth through a wood: dark brown compacted soil with small stones, a few fallen "
             "leaves and thin roots, no cracks", 2),
    "verge": ("the real worn edge of a country road: trampled short grass and bare brown earth with a little fine "
              "gravel", 3),
    "skin": ("a flat stretch of smooth bare fair human skin, filling the whole frame edge to edge: an even tone with "
             "very fine pores and the faintest lines, soft light, no freckles, no spots, no outline of a body, no hairs", 5),
    "hair": ("a flat lock of straight brown human hair seen close, filling the whole frame edge to edge: its fine "
             "strands all lying side by side from top to bottom, no parting, no crown, no skin", 5),
    "tyre": ("black rubber filling the whole frame edge to edge, seen straight on: the fine diamond file pattern of "
             "a road tyre's tread all over it, evenly, a little grey road dust, no edges, no stripes", 2),
    "enamel": ("the flat face of an old white enamelled road sign seen close, filling the whole frame edge to edge: "
               "smooth white enamel with fine hairline scratches, faint grey streaks of dried rain and a little dust, "
               "all even", 15),
    "zinc": ("the flat galvanised steel of a road sign's post filling the whole frame edge to edge: dull grey zinc "
             "with spangles, streaks and a little rust", 1),
    "whitewash": ("the flat face of a roadside kilometre stone filling the whole frame edge to edge: white painted "
                  "concrete, slightly rough, a few small chips, faint grey grime running down and small spots of "
                  "lichen", 2),
    "brick": ("a flat stretch of an old brick wall seen straight on, filling the whole frame edge to edge: level "
              "courses of red-brown bricks in stretcher bond, each brick a little different, thin pale grey mortar "
              "joints, slightly weathered", 3),
    "plaster": ("a flat stretch of a rendered house wall seen straight on, filling the whole frame edge to edge: "
                "lime plaster painted off-white with a fine sandy grain, faint patches of weathering and a few "
                "hairline cracks", 1),
    "stone": ("a flat stretch of a wall of pale cream limestone ashlar seen straight on, filling the whole frame edge "
              "to edge: smooth squared blocks in level courses, fine light mortar joints, clean even stone with a soft "
              "grain", 3),
    "wood": ("a flat stretch of the wooden wall of an alpine chalet seen straight on, filling the whole frame edge to "
             "edge: weathered brown larch boards lying level one above another, their grain and the dark joints "
             "between them", 3),
    "roof_tiles": ("a flat stretch of a roof of red clay pantiles seen straight on, filling the whole frame edge to "
                   "edge: level rows of curved interlocking tiles one above another, each tile a little different in "
                   "colour, slightly weathered", 2),
    "slate": ("a flat stretch of a roof of natural slate seen straight on, filling the whole frame edge to edge: "
              "level courses of overlapping rectangular dark grey slates one above another, slightly uneven, "
              "weathered", 3),
    "iron": ("a flat stretch of a roof of corrugated iron sheets seen straight on, filling the whole frame edge to "
             "edge: even waves running from top to bottom, sheet lapped over sheet, rows of nails, dull grey with a "
             "little rust running down from the nails", 1),
}


def materials():
    """Of each of LISTS, each of its names: {name: kept}."""
    out = {}
    for path, name, kept in LISTS:
        js = f"import {{ {name} }} from './web/js/{path}'; console.log(JSON.stringify({name}))"
        made = subprocess.run(["node", "--input-type=module", "-e", js], check=True, capture_output=True, text=True).stdout
        out.update({m["name"]: kept for m in json.loads(made)})
    return out


def blur(a, r):
    """a blurred by a Gaussian of r px, as laid side by side: by its Fourier transform, which goes round by itself."""
    fy, fx = np.fft.fftfreq(a.shape[0])[:, None], np.fft.fftfreq(a.shape[1])[None, :]
    g = np.exp(-2 * (np.pi * r) ** 2 * (fx ** 2 + fy ** 2))
    return np.real(np.fft.ifft2(np.fft.fft2(a, axes=(0, 1)) * g[..., None], axes=(0, 1)))


def finish(pic, kept):
    """The picture at kept px, each of its colours over that of a blur a thirty-second of it wide brought to its mean:
    what is a sixteenth of it or smaller stays, a patch of a quarter of it or larger goes."""
    a = np.asarray(pic.resize((kept, kept), Image.LANCZOS), np.float32)
    even = a * ((a.mean((0, 1)) + 4) / (blur(a, kept / 32) + 4))
    return Image.fromarray(even.clip(0, 255).round().astype(np.uint8))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", help="those named, as grass,asphalt")
    ap.add_argument("--seeds", help="instead of WORDS's: these, into --out")
    ap.add_argument("--out", default="web/textures")
    args = ap.parse_args()
    kept = materials()
    names = list(kept)
    missing = set(names) - set(WORDS)
    if missing:
        raise SystemExit(f"no words for {', '.join(sorted(missing))}")
    if args.only:
        names = [n for n in names if n in args.only.split(",")]
    m = Model([LOOK.format(what=WORDS[n][0]) for n in names])
    os.makedirs(args.out, exist_ok=True)
    for name in names:
        what, chosen = WORDS[name]
        for seed in map(int, args.seeds.split(",")) if args.seeds else [chosen]:
            pic = m.make(LOOK.format(what=what), MADE, MADE, seed, wrap="tile")
            to = f"{args.out}/{name}" + (f"-{seed}" if args.seeds else "")
            finish(pic, kept[name]).save(to + ".webp", quality=90, method=6)
            print(f"{to}.webp", flush=True)


if __name__ == "__main__":
    main()
