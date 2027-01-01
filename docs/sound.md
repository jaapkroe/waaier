# Sound and flags

What a ride tells your ears, and the flag that comes up when something happens.
The app makes all of it itself: there is no sound file, and nothing goes to a
server.

| | |
|---|---|
| `web/js/engine/sounds.js` | the numbers: the notes, what sounds when, how loud the wind is |
| `web/js/sound.js` | makes the sound, with the browser's Web Audio |
| `web/js/screens/moments.js` | what happens in the ride, and the flag, the cue and the voice that go with it |
| `web/js/screens/sounds.js` | the settings |
| `web/js/screens/review.js` | every sound to play by itself, at `#review` ([3D world](world3d.md), "Checking it") |
| `web/js/view/confetti.js` | the confetti |

## Cues

A cue is a few notes (`CUES`): a harder step, an easier one, a rest, a climb,
the top, a sprint, a lap, a record, the finish, the coach's word, a connection
lost or back. They are high enough to hear over a fan and low enough for older
ears. When two things happen at once, you hear the more important one
(`loudest`).

## The countdown

Three ticks lead up to the start and to each step of a workout. In steps under
30 s only the last tick sounds, or it would tick all the time. The ticks are
planned a few seconds ahead on the browser's audio clock, so they fall on the
second, also when the screen is busy or you wear headphones that lag. A pause or
a skip takes back what was still to come (`Countdown`).

A browser holds all sound until you first tap the page. Nothing piles up
meanwhile.

## Flags

A flag comes up at every line across the road, in the colour of that line: a
climb with its length and slope, its top with your time against your record and
the others, a sprint, cobbles, a lap, the finish with your place. The flags and
the painted lines come from one list (`marks` in `engine/lines.js`).

In a workout a flag announces the next step with its watts. After an interval it
says what you made of it, and at the end how long you rode and how much of that
on target. The last three seconds of a step count down large.

There is one flag at a time. A weightier one takes its place, and what happens
within three seconds shares one (`WEIGHT`). The coach's word goes first.

Confetti falls at the finish, and after a workout of which you rode more than
half. Not in Zen, and not for who asked their device for less motion.

## The surroundings

The wind is as loud as the air goes past you: it grows with your speed, more in
a [headwind](physics.md#wind) and less with one behind you, and drops when you
get on a wheel. Tyres hiss on asphalt, rattle on setts and crackle on gravel.
Stop pedalling and the freewheel ticks. Rain falls as hard as it looks
(`ambience`), and birds sing by the season, the hour and the height, but not in
the rain (`birds`).

What stands beside the road is heard from its own side, louder as you come near
(`heard`): cows, with bells in the mountains, sheep, gulls, a marmot's whistle, a
stream, people. Now and then an animal calls (`CALL`), the first you come near
enough to hear over the wind (`callers`); you pass most of them in silence.
A crowd (`cheering`) is a roar of many voices that run together, and before it a
few people near by of whom you hear each clap, shout and whistle. From afar
there is only the roar, dull; the rest comes as you get there. How loud it is
at which pitch was set beside a film of the Amstel Gold Race. At the finish the
same people burst out.
Both the 3D world and the drawn road give a list of what they show there
(`nearby`).

## In a call, and with your own music

In a call the surroundings are 12 dB softer, and gone while someone speaks. Cues
are at half then. Outside a call everything mixes with your own music, and on an
iPhone the silent switch works.

## The voice

Off until you turn it on. It says the next step with its cadence, a climb, the
finish and the coach's words, but not during a call. Only voices of the device
itself are used, since others send the text to a server. A device without one
does not offer it.

## Settings

On the device: `volume` and `ambience`, 0 to 100, and `voice`. Whoever had
turned off the beeps of before (`sound: false`) hears nothing until they choose
again.
