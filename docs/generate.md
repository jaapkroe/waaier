# Generated pictures

The 3D world draws everything it shows itself, except for some pictures a
model makes beforehand from words: its skies ([the 3D
world](world3d.md#the-sky)) and the pictures of what the ground and the
roads are of ([materials](world3d.md#materials)). They are made on a computer
with a GPU, not in the app, and, like the worlds, they are not in git:
`make skies` and `make textures` make them into `web/skies/` and
`web/textures/`, and `make image` takes what is there. Without them the sky
is drawn in plain colours, and the ground in its colours alone.

## The model (`generate/model.py`)

FLUX.2 klein 4B of Black Forest Labs (Apache 2.0), through diffusers. It
turns words into a picture of the size asked, in four steps. On a GPU of
16 GB it has each part on the GPU only while that part works.

For a picture all the way round (`wrap`), its left and right edges have to
meet, and for one laid side by side its top and bottom too. So it paints a
strip more on each such side, and after each step those strips are made the
other end's again; each step then sees across the seam.

To run it: Python with torch for the GPU, diffusers (0.43 was used),
transformers, Pillow and numpy, and node. The first run fetches the model
from Hugging Face, some 16 GB.

## The skies (`generate/skies.py`)

There are twelve, one for each time of day and weather of `engine/sky.js`,
each 4096 px wide and from the horizon up. Each is made in five steps:

1. It is made 4096 × 1024 from the words for its time and weather, wrapped.
2. It is cut off at its horizon, above anything dark standing on it.
3. It is turned so that its brightest part is in the middle.
4. Just over the horizon it is brought to the colour of the world's haze
   (`lightOf`).
5. It is saved as WebP.

Each takes some half a minute on an RTX 5070 Ti.

    make skies [ONLY=day-clear] [PYTHON=…]                                   # the chosen ones (SKIES)
    python generate/skies.py --only day-clear --seeds 1,2,3 --out /tmp/skies   # three of each, to choose from

`SKIES` holds the seed of each one chosen, so that the model makes the same
picture again.

## The materials (`generate/textures.py`)

One for each of `MATERIALS` in `engine/scenery.js`, from the words `WORDS`
has for it: a photo straight from above, 1024 px and wrapped both ways. It
is made 512 px and kept as its detail alone: each pixel's colour over a
blur of the picture round it (an eighth of it across), as 128 for the same,
times how strongly that material's detail shows. Each takes some ten
seconds.

    make textures [ONLY=grass,asphalt] [PYTHON=…]
    python generate/textures.py --only grass --seeds 1,2,3 --out /tmp/textures   # also each as made, to choose from

`WORDS` holds the seed of each one chosen.
