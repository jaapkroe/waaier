# Sound and flags

What the ride tells you by ear, and by a sign over the picture. All of it is
made in the browser: no sound file, and nothing goes to a server.

| | |
|---|---|
| `web/js/engine/sounds.js` | the numbers, without a DOM: the notes, what sounds when, how loud the wind is |
| `web/js/sound.js` | makes the sound of them, with the browser's Web Audio |
| `web/js/screens/moments.js` | what happens in the ride: the flag, the cue and the voice that go with it |
| `web/js/screens/sounds.js` | the settings |
| `web/js/view/confetti.js` | the confetti |

## Cues

A cue is a few notes (`CUES`): one for a harder step, one for an easier one,
one for rest, for a climb, the top, a sprint, a lap, the last lap, a record,
the finish, the coach's word, and a connection lost or back. They are high
enough to hear over a fan, and low enough for older ears. Each is made once
into a buffer, and played from there.

Of what happens at one moment one thing sounds (`loudest`): the finish goes
before a record, a record before a lap.

## The countdown

Three ticks lead up to the start of a ride and to each step of a workout; in
steps shorter than 30 s only the last one, as those change all the time.
They are put on the browser's audio clock a few seconds ahead (`coming`), so
they fall on the second of the workout's own clock, however busy the screen
is, and a headphone's delay is taken off where the browser tells it. A pause,
a skip or the coach's hand on the clock takes back what was still to come and
plans it anew (`Countdown`). Browsers hold all sound until the first tap of a
visit: until then nothing is planned, so nothing piles up. Where a device
holds it later, as for a phone call, what was planned is dropped.

## Flags

At each line painted across the road ([the 3D world](world3d.md)) a flag
comes up in the colour of that line: a climb with its length and slope, its
top with your time against your record and against the quickest of the
others, a sprint, cobbles, a lap against the one before, and the finish with
your place. The lines and the flags come from one list (`marks` in
`engine/lines.js`), and `crossed` says which were passed.

In a workout a flag shows the next step, its watts and its length in the
colour of its zone, just before it begins, and that the trainer lets go for
a step without a target; after an interval your average against its target;
and at the end how long you rode and how much of it on target. The last three
seconds of a step count down large in the place of its time.

One flag is up at a time, and only one at least as weighty takes its place
(`WEIGHT`): the finish stays up, and what comes meanwhile is not heard
either. What happens at one moment, within three seconds, is on one flag,
the weightiest large and the rest under it in short, as a climb that begins
just past the start's line. The coach's word goes before a flag, which then
waits.

Confetti falls at the finish and after a workout of which you rode more than
half. Zen shows neither flags nor confetti, and there is no confetti for who
asked their device for less motion.

## The surroundings

The wind grows with your speed and is calmer in a wheel, as it is on the
road. The tyres hiss on asphalt, rattle over setts and crackle on gravel; the
freewheel ticks when you stop pedalling; rain falls as hard as the sky has it
(`ambience`). Birds call by the season, the time of day and the height, and
not in the rain (`birds`). Behind another tab the surroundings are quiet, and
only the countdown goes on.

What stands beside the road is heard from its own side, the nearer the
louder (`heard`): cows, with bells up in the mountains, sheep, gulls, ducks,
a stream, and people. The 3D world and the drawn road each give a list of what
they show there: `[{d, side, kind, n}]`, in metres along the route and to the
right of it, what it is and how many (`nearby` in `engine/actors.js`). At the
finish there are always some people.

## In a call, and beside your music

In a call the surroundings are 12 dB softer; while someone speaks they are
gone, and the cues at half. How loud the others are comes from the call
itself (`call.level`); a browser that does not say keeps the surroundings
soft. Outside a call the sounds mix with your own music, and on an iPhone
they obey the silent switch.

## The voice

Off until you turn it on. It says the next step, a climb, the finish and the
coach's words, and not during a call. Only a voice of the device itself is used, in
the language of the app: others send the text to a server. A device without
one does not offer it.

## Settings

Kept on the device: `volume` and `ambience`, 0 to 100, and `voice`. Who had
turned off the beeps of before (`sound: false`) hears nothing until they
choose anew.
