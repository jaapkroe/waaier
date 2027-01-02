# How fast you go

Your watts go in, a speed comes out. In between is the same sum as outside:
gravity, rolling resistance and air. Every phone works it out for its own rider,
ten times a second, in `web/js/engine/physics.js` and `ride.js`.

## Alone

    m·a = η·P/v − m·g·(sin θ + Crr·cos θ) − ½·ρ·CdA·CF·v²

(Without a wind; [with one](#wind) the air comes at another speed than yours.)

| | |
|---|---|
| m | you and 9 kg of bike |
| η | 1 for a trainer, which measures after the chain; 0.97 for a power meter at the crank or pedals, before it |
| Crr | the rolling resistance: 0.005 on asphalt, more on other roads (below) |
| ρ | 1.2 kg/m³, the air |
| CdA | 0.32 m² at 75 kg, × (kg/75)^0.425, as the skin of a body grows (Du Bois) |
| CF | the share of the air drag that is left: 1 in the wind, less on a wheel |

So 75 kg and 200 W make 34.0 km/h on the flat. The top speed is 79 km/h,
downhill too. Close to standing still the push has a limit, so 100 W up a wall
of 23% still moves, at 1.9 km/h.

### The road's surface

Cobbles, gravel and dirt roll harder, for each rider where that rider is. Which
road has what comes from the map ([the 3D world](world3d.md#the-roads-surface)).

| Surface | Crr | 200 W, 75 kg, flat |
|---|---|---|
| asphalt, concrete, a steel deck | 0.005 | 34.0 km/h |
| `paving_stones`: clinkers, setts | 0.007 | 33.0 km/h |
| `gravel` | 0.0075 | 32.7 km/h |
| `dirt`, `unpaved` | 0.009 | 31.9 km/h |

These are round numbers within what was measured:

- **Asphalt**: Grappe et al. (1999), Ergonomics 42(10): 0.0101 at 1.5 bar down
  to 0.0038 at 12 bar, 0.0047 at 7.
- **Gravel**, 1.5 times asphalt: 0.0048 to 0.0080 on a bike at 30 km/h
  (Wikipedia (de), *Rollwiderstand*); fine gravel 1.2 and coarse gravel 1.5
  times asphalt on an e-bike (Procedia Engineering 147, 2016).
- **Clinkers and setts**, 1.4 times: car tyres roll up to twice as hard on setts
  (the same Wikipedia table), and Dutch clinkers are smoother (Fietsberaad,
  publicaties 2 and 10). The map does not tell the two apart, so this is the low
  end.
- **Dirt**, 1.8 times: firm ground rolls like gravel, soft ground harder (Steyn
  and Warnich, 2014, South African Journal for Research in Sport, Physical
  Education and Recreation 36(2)).

## With others

A wheel ahead makes CF smaller, and that is nearly all of it. Nobody is put in a
"draft mode" and nothing pulls you to a wheel. You steer with your legs.

**Shelter.** CF = 1 − S, with S from the best wheel ahead of you:

    S = s(c) · min(1, c / 0.5) · (1 + 0.1 · (n − 1))

| | |
|---|---|
| c | the metres from your front wheel to the back wheel ahead, 0 to 6 |
| s(c) | up to 2 m the curve Olds (1998) fitted to Kyle's roll-downs (1979): 0.38 + 0.0104·c − 0.0452·c². So 37% at half a metre, 35% at 1 m, 22% at 2 m. From there a straight line to nothing at 6 m, which is ours |
| min(1, c / 0.5) | closer than half a metre you come out beside the wheel, into the wind (ours) |
| n | the riders in line from that wheel forward, four at most: 37, 41, 45 and 49% (ours; a team pursuit measured 45, 55 and 57%) |

Going round a slower rider, you leave the line and the shelter fades. Whoever
comes past you takes none of yours away.

**In front** you have the full wind, less a little that a line close behind
takes off: 2% with one rider, 3.5% with two, 5% with more. Blocken et al. (2013)
computed 1 to 3% for the first of two, Barry et al. (2015) measured some 5% for
the first of four.

What that comes to, behind one rider on 213 W at 35 km/h:

| your watts | |
|---|---|
| 150 or less | dropped: nothing pulls you back |
| 151 | on the wheel, half a metre behind it |
| 155 to 210 | closer, partly beside it: the wind takes the rest |
| 215 | past in 49 s |
| 230 | past in 18 s |
| 300 | past in 9 s |

**No room, no pass.** Where four already ride side by side at the wheel ahead,
there is no room for a fifth who is about as fast. Your speed is then at most

    v_wheel + (c − 0.3 m) / 0.8 s

so you wait right behind until one of the four moves on or drops back
(`mostSpeed` in `ride.js`). It holds less the more your own watts take you past
them, and from 5% faster than the fastest of the four not at all: then they make
room for you. This is a light brake, never a pull, and the numbers are ours.
Where the road is narrower fewer have room beside each other, three on 2.6 m and
on a trail one: there you wait behind a single wheel. How wide it is comes with
the route, as it will be 25 m on (`roomAt` in `route.js`), so it is the same on
every phone. (In a wind they ride closer, as many side by side as fit.)

**Across the road** each rider has a line of its own, and leaves it only to go
round someone (`bunch.js`). They move out in time, make room for each other and
for a car, and come back once past. On a trail all keep to the verge, and who
comes past has the other side. In a group your own phone picks your place and
tells the others, so that everyone sees the same rider on the left and on the
right. This is only how it looks: it changes no speed and no gap.

**Sources.** Olds (1998), Eur J Appl Physiol 77:492-497, on Kyle (1979),
Ergonomics 22:387-397. Barry et al. (2015), Sports Engineering 18:93-103.
Blocken et al. (2013), Computers & Fluids 71:435-445. Spoelstra et al. (2021),
TU Delft, found some shelter still beyond 3 m, outdoors. Zdravkovich et al.
(1996), as cited: a third of the saving is gone 10 cm aside, which we leave out.

## Wind

A ride may have a wind, `wind` in its plan: a force from 1 to 9 Beaufort and
where it blows from, the same everywhere and for everyone, all ride long.
Without one everything is as above, to the digit. The code is `wind.js`; the
forces are in `physics.js`.

**Its force.** The air drags by its own speed past you, h m/s against you and s
from the side:

    ½·ρ·CdA·CF·(v + h)·√((v + h)² + s²)

That is the wind at your height, 0.64 of the 10 m wind a forecast gives: 6 m/s
at 5 Beaufort, 8 at 6, 14 at 9. A tailwind faster than you ride pushes. CdA stays the
same whatever side the air comes from, which is a simplification. So 200 W and
75 kg on the flat:

| the wind | |
|---|---|
| none | 34.0 km/h |
| 4 m/s against | 25.7 km/h |
| 14 m/s against, 9 Beaufort | 11.3 km/h |
| 4 m/s with you | 43.4 km/h |
| 6 m/s from the side | 32.0 km/h |

**The lee** of a rider runs back along the air's own way: straight behind the
wheel in a headwind, aside of it in a side wind. A place in it is worth the s(c)
of above, c along the air's way, more in a line as above, and less aside of its
middle, down to nothing at 0.55 m (ours).

**The echelon** (Dutch: *waaier*) follows from that. Two that overlap ride 0.55
m aside of each other at the least, elbow to elbow, so in a side wind the best
place is beside and a little behind the one ahead, to the lee. Who leads rides
at the windward edge, and each next one further across, until 0.4 m from the
other edge:

| the road | in one echelon at the most |
|---|---|
| 3.2 m, a cycle path | 5 |
| 5 m | 8 |
| 6 m | 10 |

There is no lee left for who comes after: at 35 km/h and 8 m/s from the side
that is 269 W alone, against some 180 in the lee. Who does not fit is in the
gutter, as the ride's screen says (`among`): dropped at the same watts, or the
first of a second echelon at the windward edge.

**Nobody steers.** Your place across follows from who rides where along the
road, those in front first. Your own phone picks it and tells the others, so
that you ride in the same place on every phone. You move there at 0.6 m/s
at the most, never through somebody beside you, and your shelter is that of
where you are. Who holds a place keeps it until another leads by 0.8 m. The
picture draws those places (`bunch.js`). How wide the road is comes with the
route (`width` in `web/roads/<id>.json`, by the class of the road on the map); 5
m where nothing says.

**The computer's riders** sit where the lee is, go round nobody to where no
place is left, and come up to a wheel more calmly than in still air: rather than
ride past it they stop pedalling.

**Records.** A ride with a wind sets none.

**Sources.** The force of wind on a rider in this form: Martin et al. (1998), J
Appl Biomech 14:276-291. Echelons in a wind tunnel, on models of 1:32: an
article in SN Applied Sciences (2021, doi 10.1007/s42452-021-04233-z), by which
an echelon of four pays from some 30° between the air and the road, and a
sheltered rider at 50° has less than 30% of the drag of the one in the gutter:
more shelter than here. Shelter lost aside: Zdravkovich et al. (1996) and Barry
et al. (2014), Procedia Engineering 72:774-779. Of these four we read abstracts
and what others cite of them, not the papers.

## On the trainer

A trainer that follows the road gets three things: the slope (times how steep
you want it to feel), the Crr of the surface, and the wind drag ρ·CdA·CF. So on
a wheel the pedals get lighter, and on gravel heavier. The drag is that of still
air. A wind goes with the slope, as so much steeper or less steep as gives the
same force at your speed (`slopeOf`): straight against 6 Beaufort some 3.5%,
against 9 some 7%. The drag a trainer can be told of ends at what 6 Beaufort
asks, and every trainer follows a slope. The limits of each protocol are in
`web/js/ble/`. What the trainer does not get is the band of
*Together* or the brake above: those move your rider, not your legs.

A Tacx is driven over its own FE-C, also when it speaks FTMS. It then hears your
weight, and a NEO shakes on clinkers, gravel and dirt: page 252, as pycycling
documents it, at 40% strength, as its author found half of it strong already. No
other trainer has a road feel an app can reach.

At a steady power, as with ERG, the demo trainer or a plain trainer with a
meter, nothing in the pedals answers the wheel, and nobody takes turns. Two at
300 W simply ride side by side.

**Virtual gears** are for a trainer with one cog, and off until you turn them
on. A gear makes all the trainer is told 1.12 times lighter or heavier, five
either way. Your speed still comes from your watts.

**A power meter of your own** goes before the trainer's watts. In a workout the
trainer is told your target less what the meter reads more than the trainer,
averaged over 20 s, so that the meter ends up on target.

## The company

The computer's riders who come along when you ride alone: up to nine, with your
FTP and your weight, each on the slope where it is (`company.js`). Each has an
**aim**:

- in a workout, the step as it is written;
- on the road, your own watts over the last minute you rode in the wind. Sitting
  on a wheel that saves you more than a tenth does not count, so it makes them
  neither slower nor faster. Up a climb it saves next to nothing, so there every
  second counts;
- or a level you set, in W/kg or watts. Then they do not wait for you.

Like you, they ease off when you fall behind and work a little harder when they
do; behind you up a wall they do not crawl on after an easy minute of yours, but
keep to 5.8 km/h while their strength holds it. At a level of their own they do
neither. A mood that changes now and then, up to 2.5%, keeps them from riding
like clockwork.

They sit on a wheel while their aim holds it. They come past when the one ahead
goes 6% or more easier than they want to: ride 10% easier in front, and the next
one passes in some 15 s.

**In a race** they have legs that run empty: some 80 s of their strength on top
of it (W′ of the critical power model), which fills again when they ease off
(the W′ balance of Froncioni and Clarke). They spend it to stay on your wheel
when you attack, let go at a third, and sprint from some 14 s before the line.
So a steady ride to the finish gets beaten there. A long hard climb wins, or a
better sprint.

## Together

Three ways to share a road, chosen before the start:

- **FTP % level** (`even`): everyone counts as 75 kg with an FTP of 240 W. At
  80% of your FTP you go as fast as a friend at 80%. A group on a route starts
  with this one. It is as fair as the FTPs are right.
- **Keep together** (`together`): real watts and kilos, with a band round the
  group. A group's workout starts with this one.
- **Each on their own**: real watts and kilos, and good luck. Riding alone
  starts with this one.

The band holds those who pedalled in the last 3 s within

    1 m + (n − 1) · 1.1 m

of their middle: as far as a line of all n reaches, and a metre more. Inside it
nothing pulls. Outside, it pulls you towards at most 2 m/s faster or slower than
the middle, and pulls the others the other way in equal shares, so the forces
add up to nothing. The strongest tows the group, the group waits a bit for the
last. No pull is harder than a 10% slope. In the band all weigh 75 kg, as a
group never hears your weight. Stop pedalling and it lets you go.

520 W and 150 W ride 42.0 km/h together this way, 5.6 m apart. Without the band
it would be 48.3 and 30.4.

## Racing

In `web/js/engine/race.js`.

- **The start**: everyone stands behind the line, in rows of two (`grid`), who
  opened the room in front, or the computer riders. The line (`startOf`,
  `route.js`) lies at the first metre of a lap that runs on into its own start,
  so behind it is the end of the lap. On any other road it lies 150 m along it,
  or a tenth of a road shorter than 1.5 km: there too one stands on the road
  itself. A lap, the finish and what is left to ride count from the line, and a
  climb that begins before it is timed from there.
- **Gaps** are in seconds, as in a real race: how long ago the one ahead was
  where you are now. A hill between you does not stretch them. Within a second
  it says metres, and of someone who overlaps you *beside you*.
- **Place**: who has finished, by time, and then who is furthest on. Whoever
  stopped before the line counts at the place where they stopped.
- **Leading**: someone is in your wheel, and you are in nobody's. In a wheel
  means more than 10% less wind.
- **The finish** lies a number of laps from the start line: of a loop as many as
  come to 100 km at most, up to 30 of a short one, of any other road one or there
  and back. On the open road it is a number of kilometres. Past it, as past the
  end of a road, you [ride on](world3d.md#exploring) over the roads there. A race
  rides on real watts and kilos, unless the host picks the FTP % level again.
  The result then says so, and whose FTP is a guess.
- **Times** are kept of each lap, each climb of 20 m or more, the sprint (the
  last 500 m, unless it is uphill) and the finish. A stretch counts when you
  rode it whole, forward, in one lap.
- **Records** stay on your device, a climb's with its length: when a climb
  starts elsewhere, its times start afresh (`stretchKey`). What the demo trainer
  pedalled, or what you jumped over, sets none, nor does a ride with a
  [wind](#wind).
- **Badges** and the **streak** come from the rides on the device: firsts, a
  win, a record, 100 and 1000 km, weeks in a row.

Those who come in after you stopped still get their place in your result, until
the next start.

## Workouts

In a workout the trainer holds your target (ERG) and the slope only sets your
speed. Or it follows the route, and you find the target yourself. The rider
chooses. Without a workout the trainer follows the route, until you turn ERG on:
then it holds a goal of watts of your own.

    watts = FTP · step · everyone's level · your level by the coach · your own level · heart rate guard

- **Above your FTP** the best minute of a ramp test counts too (MAP): from 100%
  to 120% the base goes from your FTP to 0.75 · MAP, as in 4DP. When the two are
  too far apart, one of them is old, and only the FTP counts.
- **Your own level**, in a group: as far as the coach allows, which the server
  checks.
- **The heart rate guard**: 10 s above the ceiling takes 3% off, and again every
  10 s. Below it the watts come back.
- **Stalled legs**: under 50 rpm for 3 s halves the target, so that ERG does not
  grind you to a halt.

An FTP you did not fill in is the one your last rides speak for (below). Of too
few rides it is a guess: W/kg for your level, times (kg/75)^(2/3), to 25 W. That
coarse, it does not give your weight away.

### The FTP from your rides

Training rides are seldom all out, and then the best powers alone come out low:
Spragg et al. found the critical power in races, not in training. So the app
goes by what the watts cost the heart (`web/js/engine/numbers.js`). Of each of
the last 20 rides it takes the best 20 minutes, P, and the heart rate over them:

    share = (heart rate / threshold heart rate − 0.273) / 0.74
    FTP   = mean of P / share, a harder ride counting for more, / 0.963

The share is the line that stamina uses too (below). 5% of the threshold heart
rate harder counts 2.7 times as much. The 0.963 is measured: on a usual ride one does a little
less at the same heart rate than on the day one goes for it. The FTP is never under
0.95 · the best 20 minutes of these rides. The threshold heart rate is the one
given, else 90% of the maximum given; without either there is no FTP, as the highest
heart rate of easy rides is no maximum, and an FTP taken from it would sink on. It
takes 5 rides with heart rate. Without an FTP of your own you ride by it, to 5 W,
and it follows your rides; one you fill in stays until you change it.

It was made on the rides of 95 riders and then tried on 52 others, of the public
GCclean set (GoldenCheetah OpenData, CC0), against 95% of the best 20 minutes
within 45 days that were all out by the heart rate. Off by, of those 52:

| | on average | nine in ten within |
|---|---|---|
| the last 20 rides | 4% | 10% |
| only 5 rides | 6% | 12% |
| 20 rides, none over 82% of the maximum | 7% | 15% |
| one FTP for everyone | 15% | 30% |

From ride to ride it stayed the same three times in four, and moved by less than
3% in 97 of 100. Those were mostly rides outside, by riders who train a lot.

Tried on the same rides and left out, as they would say more than they know:

- **VO2max**: the heart rate says nothing of it that the FTP does not, and the
  formula from the best 5 minutes was up to 17 ml/kg/min off in others' hands.
- **Endurance**, how much faster the heart beats after an hour at the same watts:
  one period of 20 rides says too little of the next (r = 0.5).
- **A reserve of one's own** for stamina, from the best 5 minutes: one period
  says next to nothing of the next (r = 0.2). The middle one was 76 s, near the
  70 s used for everyone.

The best 5 s and 5 minutes of these rides are shown as they were ridden.

On the bike (`web/js/engine/workout.js`) you see which interval of how many, the
next step, your average of this one or, in the rest, of the interval before it,
and a line of what you rode over the bars.
On target is within 5%, or 8 W. An interval is a step above the middle between
the easiest and the hardest one.

Files: `.zwo`, `.erg` and `.mrc` in, `.zwo` and a FIT workout out
(`workfile.js`). Plans of a few weeks are in `schedule.js`: the next workout
comes once you rode 80% of the last.

## The road ahead

A climb is a rise of 10 m or more. It starts at its foot, where the road gets
steep: from there it is at 2% or more on average up to every point of it, so the
flat road before it is not of it (`climbs` in `route.js`). A dip of less than 5
m does not end it; 300 m without getting higher does. The profile looks 5 km
ahead, names the next climb from 3 km out, and follows a long one to its real
top. VAM is the height gained over the last minute, per hour.

## The ramp test

Five minutes of warming up, then a minute at 50% of your FTP and 6% more every
minute until you cannot. Then you roll out for five minutes.

    FTP = 0.75 · the best minute on the stairs

A minute counts for no more than its stairs asked, so one mad sprint on the
fifth step does not help. If you skipped a part, changed the level or stopped
before the fourth stair, it gives no FTP and says why. In a group the clock is
the coach's, and whoever is done just stops.

## Heart rate

Your maximum, or else 185; who does not know theirs reads 208 − 0.7 · age
(Tanaka, 2001) behind its *?*. The threshold heart rate is yours if you know it,
or else 90% of the maximum. A guess stays on your phone.

| Zone | of the maximum | of the threshold (Friel) |
|---|---|---|
| 1 | under 60% | under 81% |
| 2 | 60–70% | 81–89% |
| 3 | 70–80% | 90–93% |
| 4 | 80–90% | 94–99% |
| 5 | 90% and up | 100% and up |

With a threshold filled in, the zones are of that. You can also set the edges
of your own zones, of the heart and of the power (`web/js/screens/zones.js`);
without a threshold of its own, the start of your zone 5 is it.

## After the ride

From what was kept of each second you rode (`web/js/engine/history.js`):

- **NP**: the fourth-power mean of the 30 s rolling average (Coggan). **IF** =
  NP / FTP. **TSS** = seconds · NP² / (FTP² · 36), so an hour at FTP is 100.
- **Zones**: the seconds in each. Of the FTP: recovery to 55%, endurance to 75%,
  tempo to 90%, threshold to 105%, VO2max to 120%, anaerobic to 150%, and
  sprint. From 105% up they lean on MAP as the targets do, so a step on target
  counts in the zone of its colour.
- **Best efforts**: the most watts over 5 s, 1, 5 and 20 minutes.
- **Intervals**: the average of each against its target.
- **An FTP to take**: from a ramp test, or 0.95 · the best 20 minutes of a ride
  when that is more than you had. A ride can show that you are stronger, not
  that you are weaker.
- **A maximum heart rate to take**: from a ramp test, the highest beats held for
  5 s, when that is over the maximum the app counted with.
- **Fitness, fatigue and form** (Coggan's CTL, ATL and TSB), every day with a
  ride or without:

      CTL += (TSS − CTL) / 42    ATL += (TSS − ATL) / 7    TSB = CTL − ATL

- **The road** on the map, in Web Mercator, at the highest zoom on which all of
  it fits.

## The group, as the coach sees it

Everyone's watts and share of the FTP are the mean of the last 3 s, not of each
pedal stroke. On target is as on the bike, and the target the one on the rider's
own screen: lowered too where a ceiling of the heart rate holds it back, and the
screen says so. Without a workout it has each one's place, the gap to who is in
front, and the time at the finish. After the ride each phone sends its
own numbers: time, distance, average and normalized watts, heart rate, time on
target and the seconds in each zone. Not the ride itself.

Of what each phone says every moment, the device of who leads keeps a second at
a time, in memory, as long as it leads and has the app open (`Team`,
`web/js/engine/team.js`). Of that it makes the graphs, the table of numbers and
that of the intervals, during the ride and after it (`Study`,
`web/js/engine/study.js`). Three of them:

- **Drift** is how much more heart rate the same watts cost in the second half
  of the ride than in the first, without the first two minutes: the watts a beat
  then against now. Only from 20 minutes on.
- **An interval** is judged as a second is, by its average against the rider's
  own average target in it.
- **The power curve** is the best average watts over every length of time, from
  5 s to the whole ride, beside what the FTP says one can hold: FTP · (1 + 70/t)
  for 2 minutes to an hour. Who comes above that has a higher FTP than they gave.

## Stamina

What a rider has left, for the coach (`web/js/engine/stamina.js`). The workout
sets the watts, the heart rate says what they cost today. With p = watts / the
FTP of today it is two stores, multiplied, each 1 at the start:

- **The reserve** is what one can do above the FTP before it is gone (W′, with
  the FTP for the critical power): 70 s · FTP, or 17 kJ at 240 W. Above the FTP
  it loses (p − 1) / 70 a second; under it, it gets back (1 − p) / 70 of what is
  missing (the differential form of W′ balance, of Froncioni, Clarke and Skiba).
- **The legs** lose p⁴ / 3600 a second, p over 30 s, so NP's own weight of hard
  riding: an hour at FTP empties them, 75% takes a good three hours. They do not
  come back during the ride.

**The FTP of today** is the FTP times the share of it ridden / the share that
goes with the heart rate, both over some 5 minutes. That share comes from **the
heart rate to expect**: threshold heart rate · (0.273 + 0.74 · p), the line
through the edges of Coggan's zones, which give both the power and the heart
rate. A heart that beats above it pays more for the same watts: tired, hot, short
of water, or a lesser day. Over a long ride or in heat it drifts up, and what one
can do falls with it: Stevenson et al. (2022, Eur J Appl Physiol) measured 8%
more beats and 10% less power at the first threshold after two hours, and this
gives 11% less. Wingo et al. (2005, Med Sci Sports Exerc) measured 12% more beats
and 19% less VO2max after 45 minutes at 35 °C; this gives 13%.

- The heart rate tells only after the first 5 minutes, from 50 to 105% of the
  FTP, and once the watts of 30 s and of 3 minutes have been within 10% of the
  FTP for a minute: after a hard effort it stays up for minutes, and it is too slow for a sprint.
- The FTP of today is never more than the FTP: a low heart rate can also be the
  mark of too much training (Bosquet et al., 2008, Br J Sports Med). A few per
  cent either way is the difference between one day and another.
- Without a heart rate only the watts count.

The line needs a threshold heart rate. Who shares it has one from their own
rides: the phone finds the one that fits the start of each of the last 20 rides,
at the FTP of now, and sends the middle one, from three rides on
(`ownLine`; the setting is off at first). Else it is the one they gave; else the
one that fits the first 5 minutes of this ride that tell, which shows what the
ride does, but not what kind of day it is.

Garmin's Stamina too is made of the heart rate, VO2max and the power, in the
same two parts, but how is not published. VO2max is not in this one: the FTP is
what one can hold of it, in the watts that the workout sets, and needs no weight,
which the group does not hear.

The 70 s are near the 17.0 kJ beside an FTP of 249 W that Karsten et al. (2021),
Frontiers in Physiology 11: 613151, measured of 17 riders. They also fit the app
itself: the ramp test empties the reserve in about the minute that gives the
FTP, and each of our workouts leaves something (`test/stamina.test.mjs`). In
that study the critical power lay from 19 W under to 33 W over the FTP, so one
rider's stamina can be well off. Who rides on at 0% has an FTP set too low.
Measured recovery is often slower than this one; with the slower one of Skiba
(2012) our own VO2max workout could not be finished.

The mean distance from the line, in beats, and the FTP of today are in the
coach's table too, the first from five minutes that tell on.
