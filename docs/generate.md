# Generated pictures

The 3D world paints everything it shows itself, also what it is made of
and its sky ([pictures](world3d.md#pictures)). A model can make better ones of
those beforehand, from words: its skies ([the 3D
world](world3d.md#the-sky)), what the ground, the roads, the houses, the
riders' skin, hair and tyres and the signs are made of, and the trees' leaves
and bark and the plants. They are made on a computer with a
GPU, not in the app, and, like the worlds, they are not in git: `make
skies`, `make textures` and `make plants` make them into `web/skies/`,
`web/textures/` and `web/plants/`, and `make image` takes what is there. The
app asks for each: the one that is there takes the place of its own painting
as it comes, and any other stays painted, so some may be made and others not.
From photos the model made of the world comes its colour grade too,
a few numbers that are in git ([below](#the-grade)).

## The model (`generate/model.py`)

FLUX.2 klein 4B of Black Forest Labs (Apache 2.0), through diffusers. It
turns words into a picture of the size asked, in four steps. Its model of
the words and its painter are too big for a GPU of 16 GB together: the one
reads all the words first, then the other paints, each alone on the GPU.

For a picture all the way round (`wrap`), its left and right edges have to
meet, and for one laid side by side its top and bottom too. So it paints a
strip more on each such side, and after each step those strips are made the
other end's again; each step then sees across the seam.

To run it: Python with torch for the GPU, diffusers (0.43 was used),
transformers, Pillow and numpy, and node. The first run fetches the model
from Hugging Face, some 16 GB.

## The skies (`generate/skies.py`)

There are nine, one for each time of day of a clear sky, of fog and of rain
(`PICTURED` in `engine/sky.js`); where clouds go by and throw their shadows the
app's own sky stays. Each is 4096 px wide and from the horizon up. Each is made in five steps:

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
picture again. A sky in the rain is pale and bright, as photos show one.
A whole sky does not fit beside the painter to be turned back into a
picture at once, so that is done in tiles that overlap and are blended.

## The materials (`generate/textures.py`)

One for each of `MATERIALS` in `engine/scenery.js` (the ground and the
roads), `KIT` in `view/rider3d.js` (the riders' skin and hair, their
tyres), `SURFACES` in `view/signs3d.js` (the signs' faces and posts) and
`FRONTS` in `engine/things.js` (the houses' walls and roofs), from
the words `WORDS` has for it: a photo straight from above, or of a wall or
roof straight on, in its own colours, wrapped both ways, kept smaller for what is seen small (`LISTS`).
Its patches of light, dark or colour, of a quarter of its width and more,
are evened out, so that laid side by side it shows no pattern. Each takes
some ten seconds.

    make textures [ONLY=grass,asphalt] [PYTHON=…]
    python generate/textures.py --only grass --seeds 1,2,3,4 --out /tmp/textures   # to choose from

`WORDS` holds the seed of each one chosen.

## The trees and the plants (`generate/plants.py`)

One for each of `SHEETS` in `engine/scenery.js`, from the words `WORDS` has
for it. Leaves, needles and plants are photographed on white and cut out:
what is clearly of the subject, of some colour or dark, is kept whole, and
round it each pixel covers as much as its own colour says, in the colour of
the subject near it, so that the studio's grey shadows go and nothing has a
light rim, also further off, smaller. Bark is a photo straight at it,
wrapped both ways, evened out as the materials are. Each is then brought to
its plain colour on the whole, its lights and darks kept, so that the
world's colours for each kind of tree and plant hold. Each takes some five
seconds.

    make plants [ONLY=broad,grass] [PYTHON=…]
    python generate/plants.py --only broad --seeds 1,2,3,4 --out /tmp/plants   # to choose from

`WORDS` holds the seed of each one chosen.

## The grade (`generate/grade.mjs`)

Not a picture but a few numbers, `CONTRAST` and three for each time of day
and weather, `GRADE` in `engine/sky.js`, in git. That of the sky (the third)
is fitted by this script. The contrast and the other two, of the world's own
colours, were too, until those colours were taken from photos of the places
themselves and the light worked out as it is drawn: now they are set by hand,
near to none, and what the script prints for them is what photos would still
change. They are fitted on photos
FLUX.2 klein made of the 3D world for an earlier trial (`painter/teach.py`
on the branch `neural-frames`): it painted them over the world's own
pictures, of the routes in every season, time and weather, and each clip
keeps the cameras it was taken from. The script draws the world as it is
now, without a grade, from those cameras, and finds for each time of day and
weather what makes its pixels, all together, like the photos' (`fit`). Of
the world's own, with hardly any haze in them: the lightness by its
percentiles along an S, whose contrast, the camera's, is one for all, and
the colour by its spread. Of the sky's: its lightness alone. What the photos
have more of in one weather (the spread of a wet road that shines) is in
their world, not in their camera, and the grade does not stretch ours to it.
Not pixel by pixel: where the photo has something other than ours (a rider,
a tree it thought up), such a fit flattens the picture. It needs the worlds
and the pictures above; the photos are kept where they were made, not in
git. Run it again when the world's colours or the skies change much.

    node generate/grade.mjs CLIPS
