# How fast you go

Every phone moves its own rider, ten times a second; `web/js/engine/physics.js`
and `ride.js`.

## Alone

    m·a = η·P/v − m·g·(sin θ + Crr·cos θ) − ½·ρ·CdA·CF·v²

| | |
|---|---|
| m | rider + 9 kg of bike |
| η | 0.97 |
| Crr | 0.005 |
| ρ | 1.2 kg/m³ |
| CdA | 0.32 m² at 75 kg, × (kg/75)^0.425 (Du Bois body surface) |
| CF | the share of the air drag that is left, 1 in the wind |

200 W and 75 kg: 33.5 km/h on the flat. Nobody goes faster than 79 km/h.

## In the wheel

Olds (1998), *The mathematics of breaking away and chasing in cycling*, for a
wheel gap d of 0 to 3 m:

    CF = 0.62 − 0.0104·d + 0.0452·d²

So 38% less drag right behind a wheel. Two choices of ours:

- **The zone is twice as long**: 6 m for the 3 m measured. Positions arrive
  four times a second, and nobody can steer.
- **A longer line shelters more**: a tenth of the saving for every further
  rider in front, at most three: 38%, 42%, 46%, 49%.

On the wheel you ride at its speed, half a metre behind it. You come past
when your power, alone in the wind, is 0.4 m/s faster than the wheel for 2 s.
There is no button: ride harder and you take the lead.

The company you ride with alone take turns: a turn at the front needs the
legs (5 s without gaining ends it), and after it they drop back at 95% of the
group's speed until they are last.

A trainer that takes orders feels it too: it gets the slope (× your own
setting, 50% at first) and the wind drag ρ·CdA·CF.

## Together

- **Gelijke inzet** (equal effort): every rider counts as one of 75 kg with an
  FTP of 240 W, so 80% of your FTP goes as fast as 80% of a friend's.
- **Bij elkaar blijven** (keep together), always on in a workout and in the
  first 45 s: everyone rides at the average of all legs, so speed tells
  nothing. Who rides harder than the wheel ahead goes past it, one rider at a
  time:

      your effort > 1.05 · the wheel's effort + 1% FTP (equal effort) or + 3 W, for 2 s

  The effort is a share of your own FTP with equal effort, watts otherwise;
  the wheel's is smoothed over 2 s. Not in the first 40 s, when everyone
  pushes off.

## Workouts

In a workout the trainer follows the workout (ERG): the slope of the route
then only sets your speed. Or, as each rider chooses in the settings, it
follows the route as on a free ride, and you ride your target yourself.

Targets are judged with a margin: power ± max(8 W, 5%), cadence ± 5 rpm,
heart rate up to the ceiling. Within it is green, within twice it yellow,
further red. A line about it comes after 8 s off target (5 s over the heart
rate ceiling), and once more when it is put right.

## The road ahead

A climb is a rise of 10 m or more at 2% or more on average; a dip of less
than 5 m does not end it, 300 m without getting higher does. It starts where
the road begins to rise (1%). The profile looks 5 km ahead for the next one.
VAM is the height gained over the last minute of riding, per hour.

    watts = FTP · step · everyone's level · your level by the coach · your own level · heart rate guard

- **Heart rate guard**: 10 s above the ceiling takes off 3%, again every 10 s,
  down to 55%; 20 s at 4 beats below it gives back 2%.
- **Stalled legs**: under 50 rpm for 3 s halves the target; above 60 rpm it
  comes back by a tenth a second.
- **FTP without a test**: weight × 1.7, 2.4, 3.1 or 3.9 W/kg by level.
  The ramp test gives 75% of the best minute.
