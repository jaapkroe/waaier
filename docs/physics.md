# How fast you go

Every phone moves its own rider, ten times a second; `web/js/engine/physics.js`
and `ride.js`, the company `company.js`.

## Alone

    m·a = η·P/v − m·g·(sin θ + Crr·cos θ) − ½·ρ·CdA·CF·v²

| | |
|---|---|
| m | rider + 9 kg of bike |
| η | 1: a trainer measures at the hub, after the chain. 0.97 for the watts of a power meter at the crank or pedals, before it |
| Crr | 0.005 on asphalt and concrete; more on other roads (below) |
| ρ | 1.2 kg/m³ |
| CdA | 0.32 m² at 75 kg, × (kg/75)^0.425 (Du Bois body surface) |
| CF | the share of the air drag that is left, 1 in the wind |

200 W and 75 kg: 34.0 km/h on the flat. Nobody goes faster than 79 km/h.
Below 0.5 m/s P/v is P/0.5, so that a wheel that stands is not pushed without
end: 100 W up a wall of 23% still rides, at 1.9 km/h.

### The road's surface

Where a route's road is no asphalt or concrete, its `roads/<id>.json` says so
(`surface`, from the map: [docs/world3d.md](world3d.md#the-roads-surface)),
and there it rolls harder, for everyone where each one rides: you, each of
the company (on its own slope too, not yours), and each phone's own rider in
a group (`crrOf` in `physics.js`, `surfaceAt` in `route.js`).

| Surface | Crr | 200 W, 75 kg, flat |
|---|---|---|
| asphalt, concrete, a steel deck (`metal`) | 0.005 | 34.0 km/h |
| `paving_stones`: clinkers, setts | 0.007 | 33.0 km/h |
| `gravel` | 0.0075 | 32.7 km/h |
| `dirt`, `unpaved` | 0.009 | 32.0 km/h |

Rounded choices within what was measured:

- **Asphalt**: Grappe et al. (1999), *Influence of tyre pressure and vertical
  load on coefficient of rolling resistance and simulated cycling
  performance*, Ergonomics 42(10): from 0.0101 at 1.5 bar down to 0.0038 at
  12 bar, as Crr = 0.1071 · p^−0.477 (p in kPa), so 0.0047 at 7 bar.
- **Gravel**, 1.5 times asphalt: at 30 km/h and 90 kg, 23–43 W on asphalt
  and 35–59 W on gravel, so Crr 0.0048–0.0080 there (Wikipedia (de),
  *Rollwiderstand*); one e-bike on three roads, fine gravel 1.2 and coarse
  gravel 1.5 times its asphalt (Procedia Engineering 147, 2016).
- **Clinkers and setts**, 1.4 times asphalt: their joints shake you and hold
  you back (Fietsberaad, publicaties 2 and 10; the Fietsersbond's measuring
  bike: 1.5 m/s² of shaking on clinkers, 0.4 on new asphalt), and car tyres
  roll up to twice as hard on setts as on asphalt (the same Wikipedia
  table). Dutch clinkers are smoother than setts, and the map does not tell
  them apart: the low end.
- **Dirt** and what the map calls unpaved, 1.8 times: a little more than
  gravel. Mountain bike tyres coasting on bitumen, gravel, grass and sand
  (Steyn and Warnich, 2014, South African Journal for Research in Sport,
  Physical Education and Recreation 36(2)) had gravel and grass close to
  bitumen and sand 4.5 to 15 times it: firm ground rolls as gravel, soft
  ground harder.

A trainer that follows the route is told the Crr where you are, with the
slope, times the virtual gear: over FTMS (*Set Indoor Bike Simulation
Parameters*) in steps of 0.0001, at most 0.0255; over FE-C (page 51) in
steps of 0.00005, at most 0.0127, so dirt in the two heaviest gears is
0.0127 there.

**Road feel.** A Tacx NEO (the NEO, 2, 2T, 3M and the NEO Bike) shakes on
cobbles and gravel by itself, as its app tells it: over FE-C, page 252
(0xFC), Tacx's own, as pycycling documents it (`set_neo_modes`): bytes 1 to
7 are 0, the isokinetic mode (0: off), its speed (0), 0, the pattern, its
strength in %, 0. Of its patterns (0 none, 1 concrete plates, 2 a cattle
grid, 3 and 4 hard and soft cobblestones, 5 a brick road, 6 off road, 7
gravel, 8 ice, 9 wooden boards) clinkers and setts get 5, gravel 7, dirt and
unpaved 6, at 40%: pycycling's author finds half of it strong already, and
all of it untried, perhaps harmful. Elsewhere, in ERG, and at the end of a
ride, 0. It is sent when it changes; a trainer just connected has 0. A NEO
that speaks FTMS too is driven over FE-C, as only there does it hear page
252: what Garmin's newer Tacx Trainer Service does is not public. A NEO
without FE-C over Bluetooth gets only the rolling resistance. No other
trainer has a road feel an app can reach over Bluetooth: FTMS has no
message for it, Wahoo and Elite trainers have none.

## With others

    m·a = η·P/v − m·g·(sin θ + Crr·cos θ) − ½·ρ·CdA·CF·v² + F_band

The road is the same sum as alone; a wheel ahead only makes CF less than 1.
The last term is ours, a rule of the game (*Together*, below): a band that
keeps a group together, only when chosen. One rule more is ours, a light
brake where the road is full (*No room, no pass*). Nothing else changes a
speed: no passing mode and no hold. Riders are placed only along the road:
who overlaps another rides beside it, and the screen gives each a place
across the road (*Across the road*).

**Shelter.** CF = 1 − S, where S is the best of the wheels ahead:

    S = s(c) · min(1, c / 0.5) · (1 + 0.1 · (n − 1))

| | |
|---|---|
| c | the room from your front wheel to the back wheel ahead, 0 to 6 m |
| s(c) | Olds (1998), fitted to Kyle's (1979) roll-downs on the road, up to 2 m: 0.38 + 0.0104·c − 0.0452·c², so 37% at half a metre, 35% at 1 m, 22% at 2 m. Then a straight line to nothing at 6 m (ours): 17, 11 and 6% at 3, 4 and 5 m |
| min(1, c / 0.5) | closer than half a metre you come partly beside the wheel, and overlapping it fully beside: no shelter (ours) |
| n | the riders in the line from that wheel forward, each 0 to 6 m behind the next, at most four: 37, 41, 45 and 49% (ours; in a team pursuit 45, 55 and 57% are measured) |

Going round a slower rider you overlap, you are out of the line: the shelter
fades, from all of it at his speed to none at 0.5 m/s (1.8 km/h) faster. One
who comes past you takes none of yours away.

**The one in front** has the full wind, less the little that a line close
behind him takes away: one whose front wheel is up to 1 m behind his back
wheel 2%, two such in a line 3.5%, three or more 5%; so CF = 1 − max(S, that)
for everyone, and only the one in front, with no shelter of his own, feels
it. The numbers come from the measurements: Blocken et al. (2013) computed 1
to 3% for the first of two, the most at the closest, and Barry et al. (2015)
measured some 5% for the first of four in a team pursuit; 2% is the middle
of Blocken's for one at half a metre, and the steps between are ours.

On one wheel at 35 km/h, its rider on 213 W (2% less wind with you behind);
151 W holds it at half a metre:

| your watts | |
|---|---|
| 150 or less | dropped: nothing pulls you back to the wheel |
| 151 | on the wheel, half a metre behind it |
| 155 to 210 | closer, 0.46 to 0.05 m, partly beside it: the wind takes the rest |
| 215 | past in 49 s |
| 230 | past in 18 s |
| 300 | past in 9 s |

So who rides harder than the wheel needs comes closer and partly beside it,
into the wind; harder than the one in front, past him; too little, and the
gap grows. Coming up faster you never slow down: the shelter grows as you
come closer and goes as you come beside. On the watts that hold 1 m/s more
in the wind you pass three riders in 31 s, never slower than you came.

**No room, no pass** (`mostSpeed` in `web/js/engine/ride.js`). Where four
ride side by side at a wheel ahead, there is no room for a fifth. Your speed
is then at most

    v_wheel + (c − 0.3 m) / 0.8 s

with c the room to that wheel, the foremost of the four, so you wait 0.3 m
behind it until one of them has gone on or dropped back. It only brakes, by
at most 2.5 m/s², and never pulls you to a wheel. Only who is ahead of you
counts: of five beside each other the last gives way (c counts as −0.4 m at
the least, so by 0.9 m/s, and by half the wheel's speed at the most), and
there is always one whom nothing holds.
Behind one, two or three side by side nothing changes, nor in the table
above. The numbers are ours, and the same on every phone, whatever the width
of the road there: so all phones agree. The company rides by it too. Ten on
the same watts ride four, four and two.

**Across the road** (`web/js/engine/bunch.js`). Each rider has a line of its
own, you out toward the verge, and leaves it only to go round one it comes up
to: out in time, at most 0.6 m/s sideways, with 0.8 m between them where
there is room and never less than 0.55, and back once past. The one behind
goes round, and stays the one behind until it is 0.8 m ahead: two side by
side do not change about. This changes no speed, gap or shelter. Who has not
found room beside yet is drawn up to a metre from where it is, behind the
wheel ahead. Where the road narrows, those by its edge move in, and those
beside them make room. On every phone the others keep the same lines; how
they go round each other is each phone's own.

**On the trainer.** One that follows the road is told the slope and
ρ·CdA·CF (below), not the band or the brake: they move your rider, not your
legs, and felt they would only be ridden through. On a wheel the pedals get lighter, in
the wind heavier; at a steady cadence your speed is the flywheel's (as far
as the trainer knows your weight). Behind three riders on 150 W (30.4 km/h
alone), steady legs some 0.1 km/h faster than that stay on the wheel; as
fast, they slowly drop back; 0.3 km/h faster come past in 3.5 minutes,
1.1 km/h faster in one. At a steady power
(ERG, the demo legs, a meter on a plain trainer) nothing answers the wheel,
and nobody takes turns: two at 300 W ride side by side at 39.6 km/h, as
alone; twelve at the same watts ride in one bunch, four wide.

## The company

When you ride alone: up to nine, picked at random from twelve known riders,
each with a first letter of its own and none with yours. They have your FTP
and your weight and ride as you do (on the FTP % level or not), each on the
slope where it is.

Each rides its own **aim**:

- in a workout, its step as written, not times the level of the workout
  (*Training* in %, on the screen), which is yours to change;
- on the open road **like you**: your watts over the last minute you rode in
  the wind (CF 0.9 or more; 60% of FTP until you have ridden 10 s so; in the
  first minute the mean of all so far), from 35% to 120% of FTP. The seconds on a
  wheel do not count, so sitting on theirs neither slows nor speeds them;
- or **a fixed level** you choose, anywhere from 1.5 to 5 W/kg of your
  weight, or its watts (in a workout it rides the step), in watts whatever
  your FTP: 5 W/kg is 375 W at 75 kg, also when your FTP is 150 W.

Each has a mood of its own, up to 2.5% either way, that changes every 25 to
60 s. Like you, or in a workout, a bot more than 15 m ahead of you rides 2%
of FTP easier for each metre more, and without keep together one more than
20 m behind you 0.5% harder for each metre more, at most 15% (20% to 250% of
FTP in all); at a fixed level they do neither. Waiting or easing up a climb
they go no slower than 1.6 m/s while their aim holds that: slower, nobody
stays upright. Their legs turn at 78 + 12 × effort rpm, ± 5.

They ride as a rider does (ours). Each looks at the nearest rider ahead
within 30 m, or past one that lets more than 2 m open to the next. When that
one's effort in the wind (its watts and what a wheel ahead saves it) is 6% or
more below the bot's aim, more than two moods differ, the bot comes past on
its aim, and keeps going while it stays below. Otherwise it rides to half a metre behind that one, on
what it takes: up to 20% over its aim to close a gap to a wheel it can hold,
else up to its aim; and when it comes up too fast, down to 80% of what
holding that wheel takes, no less: as a rider eases off in a wheel rather
than stop pedalling, and coming closer, partly beside it, the wind does the
rest. Its watts change by at most 40% of FTP a second. So ride 10% easier in
front and the next one comes past in some 15 s; ride harder and they sit on
your wheel while their aim holds it.

**In a race** (a finish chosen) they race a little, by their strength: their
FTP, which is yours, or the level you set. Above it a rider has some 80 s of
it in the legs (W′ of the critical power model: 20 kJ at 250 W), each 25%
more or less; what is ridden over that strength comes out of them, and under
it they fill again, the slower the fuller they are (the W′ balance of
Froncioni and Clarke). To stay on a wheel that goes too hard for their aim,
yours in an attack too, they give up to 175% of their strength, until a
third of their legs is left; then they let go, until they have two thirds
again. From some 14 s before the line each sprints, at two to three times
its strength, on a wheel or not. So a steady ride to the line is beaten
there, and a long hard climb or a sprint of your own wins.

By their effort a rider rides relaxed, racing or sprinting out of the
saddle ([the 3D world](world3d.md), "The riders"): how they look, not how
fast they go. A trainer that gives no cadence turns the legs at 85 rpm
while it gives power.

A trainer that takes orders feels it too: it gets the slope (× your own
setting, 100% at first) and the wind drag ρ·CdA·CF. A road's slope counts up
to 20% either way, for the speed too; a trainer is told at most 20% up and
10% down; the setting goes from 0 to 100% in steps of 10. A Tacx over FE-C also gets
your weight and 9 kg of bike (page 55), when it connects and when the weight
changes, so it climbs with your kilos; FTMS has no field for it.

**Virtual gears**, for a trainer with one cog: off unless chosen in
Settings (off, the gear is neutral at once, factor 1). On, where the trainer
follows the road, − and + on the screen make all it is told (slope, rolling,
wind) 1.12 times lighter or heavier a gear, five either way; down a hill, a
heavier gear makes the slope less steep. Your speed still comes from your watts.

**A power meter of your own** (Bluetooth Cycling Power) goes before the
trainer's watts: it is recorded and moves you (η 0.97). In a workout the
trainer is told the target less the meter's lead over the trainer (PowerMatch),
averaged while pedalling over 20 s, at most a quarter of the target. On a
bike without a smart trainer the meter alone is enough to ride.

## Together

One of three ways, chosen before the start and kept for the whole ride,
alone and in a group, on a route and in a workout (the plan's `even` and
`together`, one of them on or neither):

- **FTP %-niveau** (FTP % level, `even`): every rider counts as one of 75 kg
  with an FTP of 240 W, so 80% of your FTP goes as fast as 80% of a
  friend's. Fair only when everyone's FTP is right. A group rides so on a
  route unless the host chooses another way; alone it is not chosen at
  first. The ride screen says when you ride on it.
- **Bij elkaar blijven** (keep together, `together`), a rule of the game, on
  real watts and kilos: chosen at first in a group's workout (the coach can
  choose another way). The trainer does not feel it. It holds those who
  pedalled in the last 3 s within

      1 m + (n − 1) · 1.1 m

  of their middle (the mean of where they are): as far as a line of all n,
  half a metre apart, reaches before and behind its middle, and a metre more.
  Inside, no band pulls you. Further out, one pulls you towards at most
  2 m/s (7 km/h) faster or slower than the middle, critically damped near
  the edge (ω = 0.5 /s). What it pulls on one it pulls the other way on all
  who pedal, inside too, in equal shares, so the forces add up to 0: who
  rides hardest pulls the group along, and for who falls behind the group
  eases a little. When those ahead are pulled back as well, their share
  comes on top: one alone far behind three comes back at nearly 3 m/s over
  the middle. In the band everyone weighs 75 kg, as a group hears nobody's
  weight, so every phone works out the same forces; a lighter rider feels
  them more. None is harder than a 10% slope for a rider of 75 kg (84 N
  with his bike, 1 m/s²; the numbers are ours): when one would be, all are
  made smaller together. Who stops pedalling is let go, and brought back
  once he pedals again. 520 W and 150 W ride 42.0 km/h together, 5.6 m
  apart; without it, 48.3 and 30.4.
- **Ieder voor zich** (each on their own, neither): real watts and kilos, as
  outside, so up the Alpe at 95% of FTP a climber of 58 kg (4.5 W/kg) goes
  far faster than a beginner of 110 kg (2.1 W/kg). Alone, the way at first.

**Sources.** Olds T. (1998), Eur J Appl Physiol 77:492-497, fitted to Kyle
C.R. (1979), Ergonomics 22:387-397: roll-downs on the road, some 44% less
drag right behind, 0 to 30% overlapping. Barry N. et al. (2015), Sports
Engineering 18:93-103: 45, 55 and 57% in places 2 to 4 of a team pursuit,
some 5% for the leader; Blocken B. et al. (2013), Computers & Fluids 71:
435-445, two riders computed: 1 to 3% for the first. Spoelstra A. et al.
(2021), TU Delft, on an outdoor circuit: some shelter still beyond 3 m.
Zdravkovich M. et al. (1996), as cited: a third of the saving gone 10 cm
aside, 6% more drag side by side (left out).

## Racing

`web/js/engine/race.js`.

- **Gaps** in seconds, as a race gives them: how long ago the one ahead was
  where the one behind is now, so a hill between them does not stretch the
  gap. The screen keeps where each one was, a point a second for ten
  minutes; further back, or just joined: the metres at the speed of the one
  behind (1.5 m/s at least). 30 m at 36 km/h is 3 s. On a route each
  rider's tile has it, with an arrow up for who is ahead of you and down for
  who is behind: in seconds, within a second in metres, *beside you* of one
  who overlaps you, and the time of who has finished; yours has your place.
  In a workout the tiles have the share of the FTP. The height profile has
  the same gap between each two groups apart (a stack of dots, or one
  alone): from the last of the one ahead to the first of the one behind; on
  the whole route none where the road between them is not the room between
  them, as beside one a lap ahead.
- **Place**: who has finished, by time, then who is furthest on. Who
  stopped before the line counts too, where the last position of them was:
  so every phone, and the coach's, counts as many. Who does not ride, as a
  coach without a trainer, is not counted.
- **Leading**: someone in your wheel, and you in nobody's, as each phone
  sees the places (`wheels` in `race.js`). In a wheel is who gets more than
  10% less air drag from it (*Shelter*, above: behind one rider alone, up to
  4.2 m from the front wheel to the back wheel ahead), the share from which
  the screen says how much you are out of the wind. To give
  up the lead, ride easier: who is behind you and rides harder than you need
  in the wind comes past; the company does when you ride 10% easier (*With
  others*, *The company*).
- **A finish**, chosen before the ride: after a number of laps of a loop, at
  the end of a road that is no loop (or back at the start), or after a number
  of kilometres. It lies that far from the start line; the grid is a few
  metres behind it. A race rides on real watts and kilos unless the FTP %
  level is chosen again, and the result then says so, and whose FTP is a
  guess: on the FTP % level, an FTP set too low rides faster.
- **Times**: of each lap (the first from the start, when you start on the
  line), each climb of 20 m or more over the whole route (as in *The road
  ahead*, below), the sprint (the last 500 m to the line or the end of the
  road, unless they rise 15 m or more) and the finish. A stretch counts when
  it is ridden whole and forward, in one lap; down a road that is no loop it
  is not a climb. The moment is found between two positions, ten a second.
- **Records** stay on the device: the best lap of each road (one of ours by
  name, a GPX by its name and length), each climb and sprint of it, and each
  finish. A time that beats an earlier one is a PR. What the demo trainer
  pedalled sets no record and earns no badge; put along the road with its
  slider, there is no time over what was jumped, nor at the finish.
- **Streak**: weeks in a row, from Monday, with a ride, up to this week, or
  up to the last one while this week has none yet.
- **Badges**, from the rides on the device: the first ride, the first with
  others, the first race to the line, a win (of two or more), a PR, 100 and
  1000 km in all, 4 and 12 weeks in a row.
- **After the ride**: the result kept with it is brought up to date from the
  room as the others come in, until the next start. Who is not in yet comes
  after who is, the furthest first: as far as they had got when you stopped,
  or as the last position of them since, also of who stopped riding and is
  in the packs no more.

## Workouts

In a workout the trainer follows the workout (ERG): the slope of the route
then only sets your speed. Or, as each rider chooses in the settings or with
a tap on the bike, it follows the route as on a free ride, and you ride your
target yourself. Everyone's level (*Training* in %, alone; *Allemaal*, for
the coach) goes by 1%, from 50% to 150%: the watts of every target, not the
trainer's resistance.

`web/js/engine/workout.js`, on the bike:

- **Intervals**: the hard steps, those above the middle between the lowest
  and the highest steady step (a ramp by its middle), counted as runs of
  such steps. Less than 5% between lowest and highest, or fewer than two
  runs, and there is nothing to count. Sweet spot 3×10 has 3, VO2max 5×3
  has 5, 30/15s 20; Rustig samen and the ramp test none. The count shows
  the one under way (2/5), or in the rest after it those done (2/5 klaar).
- **Next**: the next step in your own watts, as the level makes them, and
  the time of the whole workout still to go. A ramp test goes on until you
  cannot: its time is as long as it lasts at the FTP it is ridden by (*The
  ramp test*), and past that none until the cool-down.
- **Your average** of the step under way: the mean power since it began,
  shown from 3 s on. In an interval of several steps (over and under) it is
  of the whole interval, from its first step.
- **What you rode**, as a line over the bars: per 5 s your power as a share
  of your target, times the step's share of FTP. So on target is on the bar,
  whatever the level. Back to an earlier step, what lay ahead of it goes.

Targets are judged with a margin: power ± max(8 W, 5%), cadence ± 5 rpm,
heart rate up to the ceiling. Within it is green, within twice it yellow,
further red. A line about it comes after 8 s off target (5 s over the heart
rate ceiling), and once more when it is put right.

A step of free riding or of all you have has no target: ERG lets go and the
trainer follows the route. Its bar is drawn at 60% and 150% of FTP, and its
load counts that way too.

**Files** (`web/js/engine/workfile.js`). A `.zwo` is in shares of FTP; an
`.mrc` in percent; an `.erg` in watts, divided by the FTP in its head, or else
yours. The line over the columns says which (`MINUTES PERCENT` or `MINUTES
WATTS`), whatever the description says. Out as a FIT workout, a step's power
is a range of its share ± 5% of that share (115% becomes 109–121%), a ramp
from its start to its end, so the device fills in its own FTP; cadence ± 5
rpm.

**Plans** (`web/js/engine/schedule.js`): the next workout of a plan comes
when the one it put on top is ridden for 80% of its length or more. The FTP
test counts once it gave an FTP: nobody rides all its stairs, so a test of
fifteen of them is less than half its length.

## The road ahead

A climb is a rise of 10 m or more at 2% or more on average; a dip of less
than 5 m does not end it, 300 m without getting higher does. It starts where
the road begins to rise (1%). The profile looks 5 km ahead for the next one,
and names it from 3 km out.
A climb that still rises where that look ends is followed further, up to
40 km, so "top in" is the real top of a long climb (13.7 km at the foot of
the Alpe), not the end of the look.
VAM is the height gained over the last minute of riding, per hour.

    watts = base · step · everyone's level · your level by the coach · your own level · heart rate guard

- **Base**: your FTP. With the best minute of a ramp test (MAP), work above
  FTP leans on that, as 4DP aims VO2max work at MAP: from a step of 100% to
  120% the base goes from the FTP to 0.75 · MAP, the FTP that minute stands
  for, and stays there above. A typed FTP and a ramp of a while ago may differ,
  but only so far: when 0.75 · MAP is under 90% or over 120% of the FTP, the
  minute is of another time and the base stays the FTP. So a step above FTP
  never gets fewer watts than one at FTP. Picking a level again drops MAP.
- **Your own level**: in a group's workout, a step of 1% up or down, as far
  as the coach allows: 5% either way unless the coach sets 0 to 10%. The
  server holds it to that; the coach sees it. Not in a ramp test.
- **Heart rate guard**: 10 s above the ceiling takes off 3%, again every 10 s,
  down to 55%; 20 s at 4 beats below it gives back 2%.
- **Stalled legs**: under 50 rpm for 3 s halves the target; above 60 rpm it
  comes back by a tenth a second.
- **FTP until you set it**: a guess from your level, weight and age, said so
  everywhere it shows. W/kg at 75 kg (1.7 just started, 2.4 now and then, 3.1
  trained, 3.9 racing), times (kg/75)^(2/3), to 25 W: power grows less than
  weight does (allometric), so a heavy beginner is not asked too much; and a
  guess is no finer than that, so the watts it is ridden by (ERG, in a group)
  do not give the weight back. 2.4 W/kg: 150 W at 58 kg, 175 W at 75, 225 W
  at 110. From 35 on 7% less for each ten years, as the power of cyclists of
  25 to 63 over an indoor time trial falls (Balmer, Bird and Davison, J Sports
  Sci 2008): 191 W at 82 kg is 156 W at 63, so 150 W.

## The ramp test

5 minutes at 45%, then a minute at 50% of FTP and 6% more every minute, up to
296%, so a guess far too low still finds your end. At the FTP it is ridden
by, that end is where the minute before it is the best minute of that FTP
(4/3 of it, below): 14.9 stairs, some 25 minutes with the warm-up and the
5 minutes of cool-down, as the list and the bike say. Alone, legs under
50 rpm for 3 s end it from the fourth stair on, ‘I cannot go on’ on any: the
cool-down. In a group the clock is the coach's; who is done stops.

    FTP = 0.75 · the best minute on the stairs

each minute counted for no more than its stairs asked (their targets in
watts, as ERG holds you to them; a second paused asks nothing). Without ERG
a minute harder than the stairs counts as the stairs: the test is how far up
them you got, not one minute all out on the fifth.

It gives no FTP, and says why, when stairs or the warm-up were skipped, the
level was not 100% on the stairs, a heart rate ceiling held the watts back,
or it ended before the fourth stair (the best minute is then the warm-up's).
A skip is the clock set forward by hand in the warm-up or on the stairs (from
the stairs to the cool-down is the end), not a phone that stalled and catches
up. Set back to 10 s or less after where a skip began (the undo), or before
it, that skip is ridden after all; each skip counts on its own. The FTP % level changes the speed only, not the watts:
it does not count. An own version keeps its result while its stairs stay as
they are (10 or more in a row); changed, it says so. Ridden to the last
stair, the FTP is at least that. Taken, that best minute is kept too, as MAP.

## Heart rate

Your maximum, or else 208 − 0.7 · age (Tanaka, 2001), or else 185, said to be
a guess. The threshold heart rate (LTHR), when you know it, or else 90% of the
maximum. A ceiling, in a step or by the coach, is a share of each rider's
maximum or of their threshold heart rate. A guess stays on your phone (it
would give your age away): the group hears a maximum only when you gave it.
Of a rider who gave none, the coach's screen and the group's overview after
the ride show the heart rate in beats only, with no share of a maximum; a
ceiling and zones only of a threshold heart rate they gave.

| Zone | of the maximum | of the threshold (Friel) |
|---|---|---|
| 1 | under 60% | under 81% |
| 2 | 60–70% | 81–89% |
| 3 | 70–80% | 90–93% |
| 4 | 80–90% | 94–99% |
| 5 | 90% and up | 100% and up |

With a threshold heart rate the zones are of that. On the bike the zone shows
under the heart rate, unless a ceiling is set: then the ceiling does.

## After the ride

`web/js/engine/history.js`, from what was kept of each second ridden (a pause
keeps nothing): the power, cadence, heart rate, speed, where on the road
and, in a workout, the target and the step.

- **NP** (normalized power, Coggan): the fourth-power mean of the 30 s rolling
  average. **IF** = NP / FTP. **TSS** = seconds · NP² / (FTP² · 36): an hour
  at FTP is 100. Of the FTP ridden with; a guess is said to be one. A ramp
  test whose FTP you take counts with that one from then on, its zones too:
  it measured the FTP of that day, and a guess it was ridden by would make
  its load far more or less than it was.
- **Zones**: the seconds in each power zone, and in each heart rate zone
  (above), of the maximum or threshold heart rate known when riding.

  | Zone | of FTP |
  |---|---|
  | 1 Recovery | under 55% |
  | 2 Endurance | 55–75% |
  | 3 Tempo | 75–90% |
  | 4 Threshold | 90–105% |
  | 5 VO2max | 105–120% |
  | 6 Anaerobic | 120–150% |
  | 7 Sprint | over 150% |

  These are the shares of a workout's steps, and the colours of its bars.
  Of watts ridden, a bound is the watts a step of that share gets (Base,
  above): with MAP, the bounds from 105% up lean on it as the targets do, so
  a step ridden on target counts in the zone of its colour, on the bike and
  after it. FTP 265 W and a best minute of 400 W: a step of 115% is 335 W,
  and zone 5 runs from 287 to 360 W, where of the FTP alone it would be 278
  to 318 W. The ride keeps the MAP it was ridden with; a ramp test, ridden
  on FTP alone, has none.

- **Best efforts**: the highest average power over 5 s, 1, 5 and 20 minutes.
  More than in any ride before it on the device is a PR.
- **Intervals**, as counted on the bike (*Workouts*): the average power of
  each against the average of its targets, second by second, so a level the
  coach changed counts as it was. The seconds the workout's clock stands
  (paused, or alone when you stop pedalling) count for no interval. On
  target within max(8 W, 5%), as on the bike. All you have has no target.
- **An FTP to take**: after a ramp test ridden as one, 0.75 · the best minute
  on its stairs (*The ramp test*); a test that gives none gives none here
  either. After any other ride, 0.95 · the best 20 minutes, when that is
  more than the FTP it was ridden with: a ride can show you are stronger,
  not that you are weaker. Either is offered to take only by the newest
  ride, while the FTP is still the one it was ridden with; an older ride
  says what it showed then.
- **How it felt**: 1 to 10, as Borg's CR10 for a whole session (RPE), kept
  with the ride.
- **By week** (from Monday) **and by month**, on the device's clock: time,
  distance and work.
- **Fitness, fatigue and form** (CTL, ATL and TSB, as Coggan's Performance
  Manager): from the first ride on the device, every day

      CTL += (TSS − CTL) / 42    ATL += (TSS − ATL) / 7    TSB = CTL − ATL

  with the TSS of that day's rides (0 on a day without), at the end of the
  day. Shown for the last 12 weeks, or since the first ride when that is
  less than two weeks ago.
- **FTP over time**: the FTP each ride counts with, where it changed,
  and the one now.
- **The road**: the points of the ride on the map, north up, and its height
  over the distance ridden. On the map's tiles (docs/server.md) a point
  (φ, λ) is where every web map puts it, Web Mercator in pixels at zoom z:

      x = (λ + 180) / 360 · 256 · 2^z
      y = (1/2 − ln((1 + sin φ) / (1 − sin φ)) / 4π) · 256 · 2^z

  at the highest z from 3 to 17 at which the whole road fits in the box,
  with 20 px around it and 42 below, for the credit; the middle of the road
  in the middle of that room. Without tiles the road fills the box, east
  scaled by cos φ of the start.

## The group, as the coach sees it

A rider's share of the FTP, on the tiles of a workout and the coach's screen,
and the watts there, are the mean over the last 3 s, not each pedal stroke. On target
is within max(8 W, 5%) of one's own target, as on the bike, judged once a
second on the mean of the last three seconds; time on target counts the
seconds with a target (a workout, not paused, not done). After the ride each
phone sends its own numbers: time, distance, average and normalized watts,
heart rate, time on target, and the seconds in each power zone (of the FTP,
as the plan's colours: 55, 75, 90, 105, 120 and 150%, leaning on MAP as
after the ride) and heart rate zone (the table above). The share of the FTP
there is the normalized watts over the FTP.
