"""The photos of what the 3D world is made of that come with the app: scans of real roads, walls, roofs and ground, each made
small and even, web/photos/KIND/NAME.webp (docs/generate.md, "The scans"). They are of Poly Haven (polyhaven.com) and ambientCG
(ambientcg.com), all CC0: free for any use, without a credit.

    python generate/scans.py [--only asphalt,brick]

From the repository's root, with Pillow and numpy; no GPU. What it fetches is kept in build/scans/.

A picture is KEPT px wide and twice as high: above it the scan's colours, with the shade in its joints and cracks, below it how
high each spot lies, grey. Its edges meet, and patches of light, dark or height of a quarter of its width and more are evened
out, so that laid side by side it shows no pattern. web/js/view/paintings.js has how high the relief is (photo).
"""
import argparse, io, os, urllib.request, zipfile

import numpy as np
from PIL import Image

KEPT = 512
QUALITY = 78
CACHE = "build/scans"
HUES = 0.6
LUMA = np.array([0.3, 0.59, 0.11], np.float32)
# By kind (KINDS in web/js/view/pictures.js) and name: the scan, of ambientCG where it is written as there, Name001. How large it is laid stands with the material: MATERIALS in
# web/js/engine/world/land.js, FRONTS in web/js/engine/things.js.
SCANS = {
    "ground": {
        "asphalt": "asphalt_pit_lane",
        "setts": "cobblestone_floor_03",
        "clinkers": "PavingStones118",
        "slabs": "PavingStones112",
        "gravel": "stadium_limestone_gravel_floor",
        "dirt": "rocky_trail",
        "forest": "forest_leaves_03",
        "soil": "brown_mud_dry",
        "rock": "rock_face_03",
    },
    "fronts": {
        "brick": "brick_wall_006",
        "plaster": "painted_plaster_wall",
        "stone": "sandstone_blocks_05",
        "wood": "weathered_brown_planks",
        "roof_tiles": "clay_roof_tiles_03",
        "slate": "grey_roof_tiles_02",
        "iron": "corrugated_iron",
    },
}
# Of the fronts, whose joints are of pale mortar: how high these are at most (paintings.js's joint).
JOINT = {"brick": 0.3}


def fetched(url, name):
    """What is at url, kept as name."""
    path = f"{CACHE}/{name}"
    if not os.path.exists(path):
        os.makedirs(CACHE, exist_ok=True)
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "curl/8"})) as r:
            got = r.read()
        with open(path, "wb") as f:
            f.write(got)
    return path


def haven(scan, of):
    """A map of a scan of Poly Haven, 2048 px: diff, its colours; disp, its height; ao, how open each spot lies."""
    return Image.open(fetched(f"https://dl.polyhaven.org/file/ph-assets/Textures/jpg/2k/{scan}/{scan}_{of}_2k.jpg", f"{scan}_{of}_2k.jpg"))


def ambient(scan, of):
    """And of one of ambientCG: Color, Displacement, AmbientOcclusion."""
    with zipfile.ZipFile(fetched(f"https://ambientcg.com/get?file={scan}_2K-JPG.zip", f"{scan}.zip")) as z:
        return Image.open(io.BytesIO(z.read(f"{scan}_2K-JPG_{of}.jpg")))


def maps(scan):
    """Its colours, its height and how open each spot lies."""
    get, names = (ambient, ("Color", "Displacement", "AmbientOcclusion")) if scan[0].isupper() else (haven, ("diff", "disp", "ao"))
    return [small(get(scan, of), mode) for of, mode in zip(names, ("RGB", "L", "L"))]


def small(pic, mode):
    return np.asarray(pic.convert(mode).resize((KEPT, KEPT), Image.LANCZOS), np.float32) / 255


def blur(a, r):
    """a blurred by a Gaussian of r px, as laid side by side: by its Fourier transform, which goes round by itself."""
    fy, fx = np.fft.fftfreq(a.shape[0])[:, None], np.fft.fftfreq(a.shape[1])[None, :]
    g = np.exp(-2 * (np.pi * r) ** 2 * (fx ** 2 + fy ** 2))
    return np.real(np.fft.ifft2(np.fft.fft2(a, axes=(0, 1)) * (g if a.ndim == 2 else g[..., None]), axes=(0, 1))).astype(np.float32)


def make(kind, name, scan):
    colour, high, ao = maps(scan)
    colour *= ao[..., None] / ao.mean()
    colour *= (colour.mean((0, 1)) + 0.02) / (blur(colour, KEPT / 16) + 0.02)
    # How its spots differ in hue is held back: where the world gives it a colour of its own, a grey stone among red ones would turn green.
    mean, y = colour.mean((0, 1)), colour @ LUMA
    alike = y[..., None] * mean / (mean @ LUMA)
    colour = alike + HUES * (colour - alike)
    # Its height from its lowest to its highest, but for the odd spot, about a half on the whole.
    high = high - blur(high, KEPT / 12)
    lo, hi = np.percentile(high, [0.5, 99.5])
    high = ((high - lo) / (hi - lo)).clip(0, 1)
    if kind == "fronts":
        # Laid over a paint of any colour: grey on the whole; and mortar as light as the rest, as it gets a colour of its own.
        colour /= 2 * colour.mean((0, 1))
        if name in JOINT:
            on = ((JOINT[name] + 0.1 - high) / 0.2).clip(0, 1)
            y = colour @ LUMA
            colour *= (1 + on * (1.15 * (y * (1 - on)).sum() / (1 - on).sum() / ((y * on).sum() / on.sum()) - 1))[..., None]
    out = np.concatenate([colour, np.repeat(high[..., None], 3, 2)])
    return Image.fromarray((out * 255).clip(0, 255).round().astype(np.uint8))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", help="those named, as asphalt,brick")
    only = ap.parse_args().only
    for kind, scans in SCANS.items():
        os.makedirs(f"web/photos/{kind}", exist_ok=True)
        for name, scan in scans.items():
            if only and name not in only.split(","):
                continue
            to = f"web/photos/{kind}/{name}.webp"
            make(kind, name, scan).save(to, quality=QUALITY, method=6)
            print(f"{to}  {os.path.getsize(to) / 1000:.0f} kB", flush=True)


if __name__ == "__main__":
    main()
