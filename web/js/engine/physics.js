// The forces on a rider, in SI units. docs/physics.md has the formulas and
// where the numbers come from.

export const G = 9.80665;      // m/s²
export const RHO = 1.2;        // air density, kg/m³
export const CRR = 0.005;      // rolling resistance on asphalt
export const BIKE_KG = 9;
export const BIKE_LEN = 1.7;   // m, one rider's place on the road
export const ZONE = 6;         // m from one's front wheel to the back wheel ahead: no shelter further back
export const HOLD = 0.5;       // ... sitting on a wheel
export const MAX_V = 22;       // m/s, 79 km/h: nobody gets faster downhill

// A trainer measures at the hub, after the chain: its watts move the bike as
// they are. A power meter at the crank or pedals measures before it, and the
// chain takes this much (ride.js).
export const DRIVE = 0.97;

// Rolling resistance by the road's surface, the kinds of roads/<id>.json's
// `surface`; what has none there is asphalt or concrete: CRR.
export const ROLLING = { paving_stones: 0.007, gravel: 0.0075, dirt: 0.009, unpaved: 0.009, metal: CRR };
export const crrOf = kind => (Object.hasOwn(ROLLING, kind) ? ROLLING[kind] : CRR);

// Everyone is this rider in a ride on the FTP % level: 100% of your own FTP
// moves you as fast as 100% of a friend's.
export const EVEN = { ftp: 240, kg: 75 };

// Frontal area grows with the body's surface (Du Bois: weight^0.425).
export const cda = kg => 0.32 * (kg / 75) ** 0.425;

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

// The share of the air drag that one wheel takes away, c m from one's front
// wheel to its back wheel. Olds (1998), fitted to Kyle's (1979) roll-downs,
// up to 2 m; then a straight line to nothing at ZONE.
export function shelter(c) {
  if (c < 0 || c > ZONE) return 0;
  if (c <= 2) return 0.38 + 0.0104 * c - 0.0452 * c * c;
  return shelter(2) * (ZONE - c) / (ZONE - 2);
}

export const LINE = 0.1; // a tenth more of it for each rider more in the line ahead ...
export const LINE_N = 3; // ... up to three
const ROUND_V = 0.5; // m/s: going round a slower rider one overlaps, the shelter is gone at this much faster
// The one in front: one up to LEAD_C m behind its back wheel takes LEAD off
// its air drag, a line of two or three more (Blocken 2013, Barry 2015).
export const LEAD = [0, 0.02, 0.035, 0.05];
const LEAD_C = 1;

// The room from back's front wheel to front's back wheel.
const room = (back, front) => front.d - BIKE_LEN - back.d;
// The nearest one ahead that one does not overlap, within the zone.
function wheelOf(r, others) {
  let w = null;
  for (const o of others) if (o !== r && room(r, o) >= 0 && room(r, o) <= ZONE && (!w || o.d < w.d)) w = o;
  return w;
}
// How many ride in the line from o forward, each within the zone of the next.
function line(o, others) {
  let n = 1;
  for (let at = wheelOf(o, others); at && n <= LINE_N; at = wheelOf(at, others)) n++;
  return n;
}

// What the others save me of the air drag, me and they {d, v}: S of the best
// wheel ahead (wheel, c m ahead), less closer than HOLD, where one comes
// beside it, none overlapping; more in a line; less going round a slower
// rider. The one in front gets the little that a line close behind gives:
// cf = 1 − max(S, lead).
export function saving(me, others) {
  let S = 0, wheel = null, c = Infinity;
  for (const o of others) {
    const x = room(me, o);
    if (o === me || x < 0 || x > ZONE) continue;
    const s = shelter(x) * Math.min(1, x / HOLD) * (1 + LINE * (line(o, others) - 1));
    if (s > S) [S, wheel, c] = [s, o, x];
  }
  for (const o of others) if (S > 0 && o !== me && o.d > me.d && room(me, o) < 0) S *= clamp(1 - (me.v - o.v) / ROUND_V, 0, 1);
  let n = 0;
  for (let at = me, b; n < LEAD.length - 1 && (b = others.find(o => o !== me && room(o, at) >= 0 && room(o, at) <= LEAD_C)); at = b) n++;
  return { S, wheel, c, lead: LEAD[n], cf: 1 - Math.max(S, LEAD[n]) };
}

// The air over the road, m/s at a rider's height: head, against who rides
// there (a tailwind is under 0), and side, from the left (from the right:
// under 0). STILL: none, as every ride without wind.
export const STILL = { head: 0, side: 0 };

// What holds a rider back, in newton. grade is a fraction (0.05 = 5%); crr
// that of the road there; air the wind there. The air drags by its speed past
// the rider, along the way he goes; a tailwind faster than he rides pushes.
export function drag(v, grade, kg, cf = 1, crr = CRR, air = STILL) {
  const m = kg + BIKE_KG;
  const cos = 1 / Math.sqrt(1 + grade * grade);
  return m * G * (grade * cos + crr * cos) + 0.5 * RHO * cda(kg) * cf * (v + air.head) * Math.hypot(v + air.head, air.side);
}
// The wind as a slope: how much steeper the road is that holds one back at v
// as much as the wind does over still air; under 0 a wind that pushes. So a
// trainer is told it, as how much air drag one can be told of has an end.
export const slopeOf = (v, kg, cf, air) => (0.5 * RHO * cda(kg) * cf * ((v + air.head) * Math.hypot(v + air.head, air.side) - v * v)) / ((kg + BIKE_KG) * G);

// The power it takes to hold v.
export const powerAt = (v, grade, kg, cf = 1, crr = CRR, air = STILL) => Math.max(0, drag(v, grade, kg, cf, crr, air) * v);

// The speed that a power holds: bisection, as the power grows with v
// wherever it is above zero.
export function speedAt(power, grade, kg, cf = 1, crr = CRR, air = STILL) {
  let lo = 0;
  let hi = MAX_V;
  for (let i = 0; i < 22; i++) {
    const v = (lo + hi) / 2;
    if (drag(v, grade, kg, cf, crr, air) * v < power) lo = v;
    else hi = v;
  }
  return lo;
}

// One step of dt seconds. force: more in newton, the band of a group
// (ride.js).
const START = 0.5; // m/s: below it the push is that of this speed: watts on a wheel that stands would be a push without end
export function step(v, power, grade, kg, cf, dt, crr = CRR, force = 0, air = STILL) {
  const push = power / Math.max(START, v);
  const a = (push - drag(v, grade, kg, cf, crr, air) + force) / (kg + BIKE_KG);
  return Math.min(MAX_V, Math.max(0, v + a * dt));
}
