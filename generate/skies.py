"""The skies of the 3D world: for each time of day and weather a picture of the sky all the way round, in
web/skies/TIME-WEATHER.webp (docs/generate.md; how the world draws it: docs/world3d.md, "The sky").

    python generate/skies.py [--only day-clear,evening-rain] [--seeds 1,2,3 --out DIR]

From the repository's root, with node (for the colours of web/js/engine/sky.js). Without --seeds each is made with the
seed SKIES has for it, into web/skies/; with them, each seed of each into DIR, to choose from.

A picture is as wide as all the way round and from the horizon up, at the same pixels per degree both ways; turned so
that its sun, or the light where it is behind the clouds, is in the middle; and at the horizon of the colour of the
world's haze (lightOf), into which the land fades far off.
"""
import argparse, json, os, subprocess, sys

import numpy as np
from PIL import Image, ImageFilter

sys.path.insert(0, os.path.dirname(__file__))
from model import Model

TIMES = ["morning", "day", "evening"]
WEATHERS = ["clear", "clouds", "fog", "rain"]
# The seed of each, chosen from three made (--seeds 1,2,3): not two suns, no tree left on the horizon, and as little
# alike as may be.
SKIES = {
    "morning-clear": 1, "morning-clouds": 2, "morning-fog": 1, "morning-rain": 2,
    "day-clear": 1, "day-clouds": 3, "day-fog": 2, "day-rain": 3,
    "evening-clear": 2, "evening-clouds": 3, "evening-fog": 1, "evening-rain": 3,
}
# How wide and high it is made: all the way round, and the upper half and more.
WIDE, HIGH = 4096, 1024

LOOK = "A photo of the whole sky all the way round, a 360 degree panorama, over wide flat open country seen from the ground, " \
       "the horizon low and level along the bottom. No trees, no buildings, no people, no text."
TIME = {
    "morning": "Early morning, the sun low in the sky, a little above the horizon, soft warm light.",
    "day": "Early afternoon in summer, the sun high above, out of the picture.",
    "evening": "Evening, the sun low in the sky, a little above the horizon, golden light.",
}
WEATHER = {
    "clear": "A clear blue sky with a few thin wisps of high cloud.",
    "clouds": "A mostly overcast sky of grey and white clouds, with some patches of pale blue between them. The sun hidden behind them.",
    "fog": "Thick fog: a pale grey misty sky without any shape, everything soft and white-grey. The sun not to be seen.",
    "rain": "A rainy sky as a photo shows it: one even sheet of low pale grey cloud, bright, with veils of rain. "
            "The sun not to be seen.",
}


def words(name):
    t, w = name.split("-")
    return " ".join([LOOK, TIME[t] if w == "clear" else TIME[t].split(",")[0] + ".", WEATHER[w]])


def haze(name):
    """The world's haze, as 0..255."""
    t, w = name.split("-")
    js = f"import {{ lightOf }} from './web/js/engine/sky.js'; console.log(JSON.stringify(lightOf({{ time: '{t}', weather: '{w}', lat: 52 }})))"
    L = json.loads(subprocess.run(["node", "--input-type=module", "-e", js], check=True, capture_output=True, text=True).stdout)
    return np.array(L["haze"]) * 255


def horizon(a):
    """The row of the horizon: where it is darkest under brighter above, in the lower half; then up past what stands
    on it darker than the sky over it (far trees, a roof), and a few rows to spare."""
    y = a.mean(2)
    row = y.mean(1)
    k = 6
    drop = [row[r - k:r].mean() - row[r:r + k].mean() for r in range(len(row) // 2, len(row) - k)]
    r = len(row) // 2 + int(np.argmax(drop))
    sky = y[r - 60:r - 40].mean(0)
    while r > len(row) // 2 and (y[r - 1] < 0.7 * sky).mean() > 0.002:
        r -= 1
    return r - 3


def finish(pic, name):
    a = np.asarray(pic, np.float32)
    a = a[:horizon(a)]
    # Turned: the brightest of it, in the middle.
    glow = np.asarray(Image.fromarray(a.mean(2).astype(np.uint8)).filter(ImageFilter.BoxBlur(40)), np.float32)
    a = np.roll(a, a.shape[1] // 2 - int(np.argmax(glow.mean(0))), axis=1)
    # At the horizon the haze's colour: the rows just over it (by their middle colour, not the sun's) times what makes
    # them so, less higher up, and nothing from a fifth of the way up.
    n = max(3, len(a) // 50)
    gain = haze(name) / np.median(a[-n:].reshape(-1, 3), 0)
    up = np.clip(np.linspace(5, 0, len(a)), 0, 1)[:, None, None]
    a = a * (1 + (gain - 1) * (1 - up) ** 2)
    return Image.fromarray(a.clip(0, 255).astype(np.uint8))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", help="those named, as day-clear,evening-rain")
    ap.add_argument("--seeds", help="instead of SKIES's: these, into --out")
    ap.add_argument("--out", default="web/skies")
    ap.add_argument("--raw", action="store_true", help="also the picture as it was made, into --out")
    args = ap.parse_args()
    names = args.only.split(",") if args.only else list(SKIES)
    m = Model([words(n) for n in names])
    # Back from the painter's numbers to a picture in tiles that overlap and are blended: a whole sky at once does
    # not fit beside the painter on a GPU of 16 GB.
    m.pipe.vae.enable_tiling()
    os.makedirs(args.out, exist_ok=True)
    for name in names:
        for seed in map(int, args.seeds.split(",")) if args.seeds else [SKIES[name]]:
            pic = m.make(words(name), WIDE, HIGH, seed, wrap="round")
            to = f"{args.out}/{name}" + (f"-{seed}" if args.seeds else "")
            if args.raw:
                pic.save(to + "-raw.png")
            done = finish(pic, name)
            done.save(to + ".webp", quality=82, method=6)
            print(f"{to}.webp {done.width} × {done.height}", flush=True)


if __name__ == "__main__":
    main()
