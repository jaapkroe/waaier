# Generated pictures

The 3D world paints everything itself, down to the grass and the sky. A model
can paint some of it better: the skies, what the ground, roads, houses and
riders are made of, and the leaves, bark and plants. That happens once, on a
computer with a GPU, not in the app. The [riders' bodies](#the-riders) and the
[people along the road](#the-crowd) are made beforehand too, and need no GPU.

And of roads, walls, roofs, ground, leaves and bark there are photos to be had,
for which no GPU is needed ([the scans](#the-scans), [real leaves and
bark](#real-leaves-and-bark)).

The pictures are not in git. `make skies`, `make textures`, `make plants` and
`make photos` put them in `web/skies/`, `web/textures/`, `web/plants/` and
`web/photos/`, and `make image` takes along what is there. The app asks for each
one. If it is there, it replaces the app's own painting; if not, nobody notices.
So making only a few is fine.

The image that GitHub builds ([hosting.md](hosting.md#from-github)) takes them
from a release named `pictures`, where anyone can fetch them:

    tar -cf pictures.tar web/skies web/textures web/plants web/photos    # those there are
    gh release create pictures pictures.tar --prerelease --title "Generated pictures" --notes ""
    gh release upload pictures pictures.tar --clobber    # later ones, in place of those
    gh workflow run image                                # an image with them, at once

## The model

`generate/model.py` runs FLUX.2 klein 4B of Black Forest Labs (Apache 2.0)
through diffusers: words in, a picture out, in four steps. The part that reads
and the part that paints do not fit a GPU of 16 GB together, so first all the
words are read, and then the painting starts.

A sky has to meet itself all the way round, and a square of grass on all four
sides. For that (`wrap`) the model paints a strip more at each edge, and after
every step that strip is replaced by what is at the other end. So it sees across
the seam, and you do not see one.

You need Python with torch for your GPU, diffusers (0.43 was used),
transformers, Pillow and numpy, and node. The first run downloads some 16 GB
from Hugging Face.

Each script keeps the words and the seed of every picture that was chosen, so it
makes the same one again. To choose a new one, let it paint a few and look:

    make skies [ONLY=day-fog] [PYTHON=…]
    python generate/skies.py --only day-fog --seeds 1,2,3 --out /tmp/skies

`make textures` with `textures.py` and `make plants` with `plants.py` work the
same way.

## The skies

Six, in `generate/skies.py`: one for each time of day with fog and with rain
(`PICTURED` in `web/js/engine/sky.js`). Where clouds go by and throw shadows,
the app's own sky stays. A sky is painted 4096 × 1024, cut off at
its horizon, turned until its brightest part is in the middle, and brought to
the colour of the world's haze just above the horizon. Half a minute each on an
RTX 5070 Ti.

## The materials

In `generate/textures.py`: photos straight from above, or straight at a wall,
that go on in every direction. The lists of what there is are in the app:
`MATERIALS` in `engine/scenery.js` (ground and roads), `KIT` in
`view/body3d.js` (skin, hair, tyres), `SURFACES` in `view/signs3d.js` and
`FRONTS` in `engine/things.js` (walls and roofs). Large patches of light and
dark are evened out, or a field of them shows a pattern. Ten seconds each.

## The scans

`make photos` makes photos of the real thing for what roads, pavements, walls,
roofs, rock and bare ground are made of: asphalt, cobbles, clinkers, brick, hewn
stone, a wood's floor. The app shows them before a model's picture of the same.
They are scans of [Poly Haven](https://polyhaven.com) and
[ambientCG](https://ambientcg.com), which are CC0: free for any use, without a
credit. A scan also has how high each spot lies, so that the light finds the
joints and the stones as they are.

    make photos [ONLY=asphalt,brick] [PYTHON=…]

`generate/scans.py` has the list of which scan each is of, fetches them, and
makes each small and even: 16, some 1.6 MB in all. It needs Python with Pillow
and numpy. `photo` at a painting in `web/js/view/paintings.js` says that there
can be one, and how high its relief is.

## The trees and plants

In `generate/plants.py`: `SHEETS` in `engine/scenery.js`. Leaves and plants are
photographed on white and cut out, without the studio's shadows and without a
light rim. Bark is made like a material. Each is brought to its plain colour,
with its lights and darks kept, so that the world's own colour for each kind
still counts. Five seconds each.

## Real leaves and bark

Most trees can do without the model: `generate/leaves.py` makes their pictures
from photos of real leaves, needles and bark, and needs no GPU, only Python with
Pillow and numpy, and node:

    make photos [ONLY=oak,bark]

The photos are scans of the same two sites as [those of the roads and
walls](#the-scans). The script cuts out each leaf and lays a spray of them on
twigs, the way `web/js/view/leaves.js` paints one, but each leaf with its
shadow on the next. The bark is a part of a scan, so that its furrows show from
the bike. A minute and a half in all.

They go into `web/plants/` under the same names as the model's, so whichever is
made last is what you see: `make photos` after `make plants`. The plants, the
bare twigs, the palm and the birch's bark have no scan and stay as they are.

## The riders

Not a picture but a shape, and in git: `web/riders/body.bin`, some 260 kB, made
by `generate/riders.py` in a minute, the same each time. It starts from the
people of [MakeHuman](http://www.makehumancommunity.org), whose data is in the
public domain (CC0) and comes in the Python package `anny`; none of that
package's code is used. The script makes a lean man and woman of it, and a
heavier one of each, bends them over the bars with their hands round the hoods,
draws cloth over what is hollow, leaves out what a shoe or the helmet hides, and
takes away corners until there are three left: one for near by, one for far off,
and my own arms as I see them from the bike, and legs the app leaves out. It needs node, numpy and scipy:

    pip download --no-deps anny==0.6.2 && unzip anny-0.6.2-py3-none-any.whl 'anny/data/mpfb2/*' -d /tmp/anny
    make riders DATA=/tmp/anny/anny/data/mpfb2 [PYTHON=…]

It takes the lengths of the bones from `web/js/view/rider3d.js`: after a change
there, make it again.

## The crowd

Who stands along the road is made the same way and is in git too:
`web/riders/crowd.bin`, some 200 kB, by `generate/crowd.py`, in a minute, from
the same data. A man, an older one, a woman and a child, each in clothes that
hang round the body at the width of a jacket, a sleeve or a trouser leg: a shape
of their own, not paint on skin. Hair, caps, hoods and rucksacks are pieces
apart, so that the app dresses each who stands there differently. Of each there
are three, for near by, further on and far off. Beside what the riders need it
takes scikit-image and fast-simplification:

    make crowd DATA=/tmp/anny/anny/data/mpfb2 [PYTHON=…]

## The grade

A few numbers instead of a picture, and in git: `CONTRAST` and `GRADE` in
`web/js/engine/sky.js`. They do what a photographer does afterwards, for each
time of day and weather. How light and how colourful a time of day is, is set by
hand, so that the greens are nearly as colourful as on street photos of the same
spots. The third number, of the sky, comes from this script:

    node generate/grade.mjs CLIPS

It compares the world, drawn without a grade, with photos FLUX.2 klein once
painted over the same views (`painter/teach.py` on the branch `neural-frames`),
and finds the numbers that make all the pixels together look alike. Not pixel by
pixel: the model likes to add a tree. It needs the worlds and the pictures
above, and those photos, which are not in git. Run it again after a large change
of colours or skies.
