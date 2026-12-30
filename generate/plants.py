"""The trees' and the plants' pictures of the 3D world: for each of SHEETS in web/js/engine/scenery.js a picture,
web/plants/NAME.webp (docs/generate.md; how the world draws them: docs/world3d.md, "Trees and plants").

    python generate/plants.py [--only broad,grass] [--seeds 1,2,3,4 --out DIR]

From the repository's root, with node. Without --seeds each is made with the seed WORDS has for it, into web/plants/;
with them, each seed of each into DIR, to choose from.

Leaves, needles and plants are photographed on white and cut out (cut). Bark is a photo straight at it, its edges
meeting the other side's, like the materials (textures.py). Each is then brought to its plain colour on the whole, its
lights and darks kept, so that the world's colours for it hold.
"""
import argparse, json, os, subprocess, sys

import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(__file__))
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
    "twigs": ("a dense spray of bare leafless winter twigs of a beech, forking ever thinner up from the bottom edge of "
              "the frame and filling it", CUT, 1),
    "sward": ("a dense strip of long wild roadside grass seen from the side, from the left edge of the frame to the right, "
              "green and some dry blades with seed heads, growing up from the bottom edge", CUT, 1),
    "heather": ("one low bush of heather growing up from the bottom edge of the frame, dull purple bells on woody stems", CUT, 1),
    "umbels": ("one clump of cow parsley growing up from the bottom edge of the frame: white umbels over green stems and "
               "ferny leaves", CUT, 1),
    "poppies": ("one clump of red field poppies among green grass growing up from the bottom edge of the frame", CUT, 1),
    "wheat": ("a dense strip of ripe wheat seen from the side, from the left edge of the frame to the right, its ears near "
              "the top", CUT, 1),
    "maize": ("a dense row of tall green maize plants seen from the side, from the left edge of the frame to the right, "
              "with plumes at the top", CUT, 1),
    "weeds": ("one clump of tall nettles and dock growing up from the bottom edge of the frame, dark toothed leaves in pairs "
              "up the stems and a rust-brown spike of dock seeds", CUT, 1),
    "brush": ("one wide low mound of bilberry and bramble undergrowth growing up from the bottom edge of the frame, full of "
              "small green leaves on thin twigs", CUT, 1),
    "oak": ("an irregular spray of green oak leaves with rounded lobes on short twigs, spreading out unevenly to the edges "
            "of the frame, with gaps between the leaves", CUT, 1),
    "maple": ("an irregular spray of green sycamore maple leaves with five pointed lobes on thin twigs, spreading out unevenly "
              "to the edges of the frame, with gaps between the leaves", CUT, 1),
    "ash": ("an irregular spray of green ash tree leaves, each of narrow leaflets in pairs along a stalk, spreading out unevenly "
            "to the edges of the frame, with gaps between the leaves", CUT, 1),
    "smooth-bark": ("the bark of an old beech: smooth silver-grey bark with fine wrinkles across and pale patches of lichen",
                    LAID, 1),
    "tussock": ("one tussock of fine dry mountain grass growing up from the bottom edge of the frame, its thin straw-coloured "
                "and green blades arching over all round", CUT, 1),
    "daisies": ("one clump of white oxeye daisies on thin stalks over low grass, growing up from the bottom edge of the frame",
                CUT, 1),
    "spires": ("one clump of rosebay willowherb growing up from the bottom edge of the frame: leafy stems that end in tall "
               "spires of purple-pink flowers", CUT, 1),
    "thistle": ("one clump of thistles growing up from the bottom edge of the frame: spiny grey-green leaves and purple flower "
                "heads", CUT, 1),
    # Red: the world gives each tub its own colour (view/shaders/trees.js).
    "blooms": ("a dense low spray of bright red geraniums in full bloom among round green leaves, spreading out unevenly to "
               "the edges of the frame", CUT, 1),
    "frond": ("one palm frond standing straight up from the bottom edge of the frame, its leaflets on both sides", CUT, 1),
}


def sheets():
    """SHEETS and PLANTS of web/js/engine/scenery.js: [{name, plain}], [name]."""
    js = "import { SHEETS, PLANTS } from './web/js/engine/scenery.js'; console.log(JSON.stringify([SHEETS, PLANTS]))"
    return json.loads(subprocess.run(["node", "--input-type=module", "-e", js], check=True, capture_output=True, text=True).stdout)


def plain(pic, colour):
    """pic, where it is not open, of colour on the whole: as much lighter or darker as colour is than its mean, and the
    rest added, as the world does with it (docs/world3d.md, "Materials"). What is open is then changed so that the
    picture's mean as a whole, as its smallest mip has it, is that colour too."""
    a = np.asarray(pic.convert("RGBA"), np.float32)
    rgb, alpha, want = a[..., :3], a[..., 3:] / 255, np.float32(colour)
    mean = (rgb * alpha).sum((0, 1)) / max(alpha.sum(), 1)
    s = (want @ LUMA) / max(mean @ LUMA, 1)
    rgb[:] = s * rgb + want - s * mean
    open_ = alpha[..., 0] < 0.02
    if open_.any():
        rgb[open_] += (want - rgb.reshape(-1, 3).mean(0)) * rgb[..., 0].size / open_.sum()
    a[..., :3] = rgb.clip(0, 255)
    return Image.fromarray(a.round().astype(np.uint8), "RGBA").convert(pic.mode)


def cut(pic, foot=False):
    """The picture at KEPT, with alpha, cut from its background, the white of its border. Inside the subject, where a
    pixel and those beside it are clearly of it (of some colour, or dark), it is kept whole; elsewhere each pixel takes
    the subject's colour near it, covering as much as it lies from the background towards that colour, and no more
    than its own colour says, so that the studio's grey shadows go and nothing has a light rim. Towards the edges it
    fades out, but at a plant's foot, where it stands on the ground."""
    a = np.asarray(pic.resize((KEPT, KEPT), Image.LANCZOS), np.float32)
    rim = np.concatenate([a[:4].reshape(-1, 3), a[-4:].reshape(-1, 3), a[:, :4].reshape(-1, 3), a[:, -4:].reshape(-1, 3)])
    light = rim @ LUMA
    bg = np.median(rim[light >= np.median(light)], 0)
    chroma = a.max(2) - a.min(2)
    solid = (chroma >= 40) | (a @ LUMA <= bg @ LUMA - 150)
    inside = solid.copy()
    inside[1:] &= solid[:-1]
    inside[:-1] &= solid[1:]
    inside[:, 1:] &= solid[:, :-1]
    inside[:, :-1] &= solid[:, 1:]
    # The subject's colour near each pixel: the mean of what is inside round it, ever wider.
    w, c = inside.astype(np.float32), a * inside[..., None]
    near, filled = a.copy(), inside.copy()
    for r in (2, 6, 18, 54, 160):
        cw, cc = blur(w[..., None], r)[..., 0], blur(c, r)
        k = ~filled & (cw > 1e-3)
        near[k] = cc[k] / cw[k, None]
        filled |= k
    near[~filled] = c.sum((0, 1)) / max(w.sum(), 1)
    f = near - bg
    cover = ((a - bg) * f).sum(2) / np.maximum((f * f).sum(2), 1)
    own = near.max(2) - near.min(2)
    cover = np.where(own >= 40, np.minimum(cover, chroma / np.maximum(own, 1)), cover)
    alpha = np.where(inside, 1, np.clip(cover, 0, 1))
    # Out towards the edges, over a sixteenth of it: rows from the top (and the bottom), columns from either side.
    i = np.arange(KEPT, dtype=np.float32)
    side = np.minimum(i, KEPT - 1 - i) / (KEPT / 16)
    alpha *= np.minimum.outer(i / (KEPT / 16) if foot else side, side).clip(0, 1)
    rgb = np.where(inside[..., None], a, near)
    rgba = np.concatenate([rgb.clip(0, 255), alpha[..., None] * 255], 2)
    return Image.fromarray(rgba.round().astype(np.uint8), "RGBA")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", help="those named, as broad,grass")
    ap.add_argument("--seeds", help="instead of WORDS's: these, into --out")
    ap.add_argument("--out", default="web/plants")
    args = ap.parse_args()
    all, plants = sheets()
    plains = {s["name"]: s["plain"] for s in all}
    names = list(plains)
    missing = set(names) - set(WORDS)
    if missing:
        raise SystemExit(f"no words for {', '.join(sorted(missing))}")
    if args.only:
        names = [n for n in names if n in args.only.split(",")]
    from model import Model  # here, for leaves.py uses the rest without a GPU
    m = Model([WORDS[n][1].format(what=WORDS[n][0]) for n in names])
    os.makedirs(args.out, exist_ok=True)
    for name in names:
        what, look, chosen = WORDS[name]
        for seed in map(int, args.seeds.split(",")) if args.seeds else [chosen]:
            pic = m.make(look.format(what=what), MADE, MADE, seed, wrap="tile" if look == LAID else False)
            to = f"{args.out}/{name}" + (f"-{seed}" if args.seeds else "")
            pic = finish(pic, KEPT) if look == LAID else cut(pic, foot=name in plants)
            plain(pic, plains[name]).save(to + ".webp", quality=90, method=6, exact=True)
            print(f"{to}.webp", flush=True)


if __name__ == "__main__":
    main()
