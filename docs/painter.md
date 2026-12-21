# The painter

A small network that paints the 3D world's picture as a photo, on the device
itself. What is here: the network in the browser, a page that tests whether a
device is fast enough, the photo look of a ride, a trial, and the scripts
that teach it.

A large model that makes photos is far too slow for a phone. So it works
beforehand, on a computer: the *teacher* paints pictures of our world as
photos, and the small network learns to do the same. On the device only the
small one runs, and nothing leaves it.

## What it sees

For each pixel (`SEES` in `web/js/view/painter.js`): the 3D picture, how far
it is, how level its face is, how much of it is a road, leaves or a rider,
how much light the shadow there leaves, what kind of land it is, and

- **grain that sticks to the world**: noise fixed to the place in the world,
  always some pixels big. From it the network makes grass and asphalt, which
  so move with the ground and do not swim. It has no other way to make any:
  where it enlarges, a pixel becomes four alike (`up`), as else it draws a
  pattern that stays on the screen;
- **its own last picture, moved along by the camera.** The app knows where
  the camera is and how far each pixel, so where a pixel was in the last
  picture is reckoned, not guessed: some 99% of a picture was in the last
  one. Of a rider it is reckoned from how each part of the rider moved.
  Given the last picture where it was, a model copies it, and the road
  stands still. It gets none of the sky, nor of what is right beside
  something nearer (`carry` in `clips.py`): there leaves would stay behind;
  nor where a rider was and is not, or right round one, or where the sun
  changed (`flow`): what it painted over a rider's edge, and a rider's
  shadow, ride along, and the road under them would carry them off as a
  trail.
  Far away hardly anything moves, and what is new in each picture flickers:
  there it gets nearly all of it;
- **notes of its own**: some numbers for each 2 × 2 pixels that it writes
  down at each picture (`MEMORY`) and gets back at the next, moved along like
  the picture.

The 3D picture is drawn twice as big and averaged, two by two pixels to one,
with what goes with it: a hard edge jumps from pixel to pixel as it moves.

It is told the season, the hour and the weather of the ride (`told` in
`clips.py`): these move the biases of its layers. They are the same a whole
ride, so a device reckons them in once, at its start (`weights` in `net.py`),
and a picture takes no longer for it.

It gives the colour of each pixel, and how much of the last picture stays.
It paints the riders, up to eight of them, as the rest. The names the app
draws over it, so that their letters stay letters; the signs it leaves out.

## In the browser (`web/js/view/painter.js`)

A U-Net of 3 × 3 convolutions, in three sizes (`SIZES`), as WebGPU shaders of
our own: the app's policy (the [server](server.md)) allows no WebAssembly,
which the usual runtimes need. It reckons in 16 bits where the GPU can.
`test/ui/painter.mjs` compares it with PyTorch, on a machine whose GPU WebGPU
reaches.

## In a ride (`web/js/view/photo.js`)

The *Photo look* under *Your view*, off unless chosen, where the browser has
WebGPU. The 3D world then draws besides its colours what the network sees
(`PAINT` in [`world3d.js`](world3d.md)), into four pictures twice as big each
way as the painted one; two by two of their pixels go into one of five tiles
in the world's own canvas (`PACK`, as `capture.mjs` packs a clip), and so to
WebGPU. There the last picture is moved along with the camera and each part
of each rider as `clips.py` does it (`GATHER`), the network paints, and its
picture, 384 pixels high as those it learned from, takes the place of the
3D one.

What it learned is in `web/painter/<size>.bin`, which `painter/export.py`
writes from what `train.py` taught; not in git, like the worlds, and
`make image` takes it when it is there. Without it a ride says that this
server has no photo look, and where it fails, that it does not work here;
both go on in 3D.

`test/ui/painter.mjs` compares each step with what `capture.mjs` and PyTorch
make (`painter/check.py`), and rides with it.

## Is a device fast enough

`speed.html` (*Settings → View*, with the resource meter on: *Speed test of
this device*) runs the three sizes as fast as they go, and one of them for
20 minutes at the rate of a ride, as a device slows down when it gets warm;
then some seconds flat out, as a GPU with time to spare also runs slower.
It keeps nothing and sends nothing; its report is there to copy. WebGPU needs
https (or localhost), on an iPhone or iPad iOS 26, and on Android a recent
Chrome on Android 12 or newer.

## Teaching it

In `painter/`, in Python with PyTorch, on an AMD or an NVIDIA GPU:

    node painter/capture.mjs clips     short pieces of rides, as the network sees them
    node painter/capture.mjs film      a ride of 30 s where no clip is of
    python painter/teach.py            the teacher paints a picture of each clip
    python painter/train.py            the network learns from them
    python painter/film.py             the film, the 3D world beside the painted one

All of it in `PAINTER_DATA` (`painter/data/` unless set), outside git. Each
goes on where it stopped, also on another computer with the same folder. They
need the packages `torch`, `torchvision`, `diffusers`, `transformers`,
`accelerate`, `imageio` and `imageio-ffmpeg`. An AMD GPU that ROCm does not
know by name takes `HSA_OVERRIDE_GFX_VERSION` (a Radeon 780M: 11.0.2).

- **The clips** are of every route, each under several skies: every season,
  hour and weather, the usual more often (`OFTEN` in `capture.mjs`), with none
  to eight riders round us (`company`), men and women. A route that is no loop
  is ridden back too, as in the app, and there some riders come towards us.
  None is of where the films are (`FILMS`), and none at all of one whole
  route: there we see what the network makes of what it does not know.
- **The teacher** is FLUX.2 klein 4B, under Apache 2.0. It is to change the
  surfaces and leave every outline. It is told only of what is in the picture
  (`surfaces` in `teach.py`): told of water, snow or mountains, it paints them
  where there are none, and told of a sky that is not in the picture it makes
  room for one and moves the slopes down. Each kind of land has words of its
  own (`GROWS`), and it is told which by its colour. Of the riders it is told
  nothing: it paints those there are, and told of cyclists it adds some. In
  the sun it gets a second picture, black where our shadows lie (`shadows`):
  in words alone it forgets many. Where its skyline or the colour of its road
  is not ours (`like` in `clips.py`) it tries once more; a picture that still
  went its own way is left out of the lessons. Buildings, riders and the lines
  on the road get our colours back (`coloured`), as it gives them others; a
  shadow on the road or the land near by that it still thinks up or forgets, a
  rider's too, is left out, and so is much sky where we have a mountain
  (`says` in `clips.py`). The twigs of bare trees, a see-through shell with
  us, are left out of the colours for both; the network is told that a tree is
  there.
- **The network learns rides**, not pictures: each step it rides a clip to
  and fro, gets its own last picture moved along, and is to look like the
  teacher's one picture, moved along too: each thing in its place (`Eye` in
  `train.py`), but of grass and leaves it counts whether they look alike,
  not whether each blade is where the teacher has it. Where the teacher's
  picture says nothing, round what has moved and where it thought up a
  shadow, a place is to stay about as the teacher made the same thing close
  by, in the same light (`beside`): with no lesson at all it draws noise
  there, that lives on in its last picture. Each season comes as often as
  the others. A second network, the critic, tells the teacher's pictures
  from its own by what a third, that knows pictures (VGG16), sees in them,
  so that it does not settle for a blur.
- **Steady, but not stuck.** A network that leans on its last picture smears
  a little more with each; one that does not flickers. So it rides a while
  before it learns, at times gets a spoiled last picture to mend (`spoil` in
  `train.py`), may not add more colour than takes black to white (`WILD`),
  as past that it feeds on its own noise, and flicker counts (`--steady`),
  but for what moving a sharp picture along does to it by itself. Its ride
  comes back to where it was, and is to paint the same there as on the way
  out (`--pingpong`); and at times its last picture has fading copies of a
  rider below it (`ghosts`), the trail it would leave, to paint over.
- **The film** says both: how much a picture differs from the last one moved
  along (a photo that is quite steady some 4 of 255), and how far one after a
  long ride is from the same one just after a start.
