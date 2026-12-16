// The forces on a rider, in SI units. docs/physics.md has the formulas and
// where the numbers come from.

export const G = 9.80665;      // m/s²
export const RHO = 1.2;        // air density, kg/m³
export const CRR = 0.005;      // rolling resistance on asphalt
export const BIKE_KG = 9;
export const BIKE_LEN = 1.7;   // m, one rider's place on the road
export const DRAFT_ZONE = 6;   // m of wheel gap in which a wheel shelters
export const MAX_V = 22;       // m/s, 79 km/h: nobody gets faster downhill

// A trainer measures at the hub, after the chain: its watts move the bike as
// they are. A power meter at the crank or pedals measures before it, and the
// chain takes this much (ride.js).
export const DRIVE = 0.97;
const STRETCH = 2;             // the measured 3 m of shelter, stretched to DRAFT_ZONE

// Rolling resistance by the road's surface, the kinds of roads/<id>.json's
// `surface`; what has none there is asphalt or concrete: CRR.
export const ROLLING = { paving_stones: 0.007, gravel: 0.0075, dirt: 0.009, unpaved: 0.009, metal: CRR };
export const crrOf = kind => (Object.hasOwn(ROLLING, kind) ? ROLLING[kind] : CRR);

// Everyone is this rider in a ride of equal effort: 100% of your own FTP
// moves you as fast as 100% of a friend's.
export const EVEN = { ftp: 240, kg: 75 };

// Frontal area grows with the body's surface (Du Bois: weight^0.425).
export const cda = kg => 0.32 * (kg / 75) ** 0.425;

// The share of the air drag that is left behind a wheel `gap` metres ahead,
// with `ahead` riders in the line in front. Olds (1998) for the first wheel:
// 0.62 − 0.0104·d + 0.0452·d², d up to 3 m; every rider more in front takes
// another tenth of the saving on top, up to three.
export function draft(gap, ahead = 1) {
  if (ahead < 1 || gap > DRAFT_ZONE || gap < -BIKE_LEN) return 1;
  const d = Math.max(0, gap) / STRETCH;
  const cf = Math.min(1, 0.62 - 0.0104 * d + 0.0452 * d * d);
  return 1 - (1 - cf) * (1 + 0.1 * Math.min(3, ahead - 1));
}

// What holds a rider back, in newton. grade is a fraction (0.05 = 5%); crr
// that of the road there.
export function drag(v, grade, kg, cf = 1, crr = CRR) {
  const m = kg + BIKE_KG;
  const cos = 1 / Math.sqrt(1 + grade * grade);
  return m * G * (grade * cos + crr * cos) + 0.5 * RHO * cda(kg) * cf * v * v;
}

// The power it takes to hold v.
export const powerAt = (v, grade, kg, cf = 1, crr = CRR) => Math.max(0, drag(v, grade, kg, cf, crr) * v);

// The speed that a power holds: bisection, as the power grows with v
// wherever it is above zero.
export function speedAt(power, grade, kg, cf = 1, crr = CRR) {
  let lo = 0;
  let hi = MAX_V;
  for (let i = 0; i < 22; i++) {
    const v = (lo + hi) / 2;
    if (drag(v, grade, kg, cf, crr) * v < power) lo = v;
    else hi = v;
  }
  return lo;
}

// One step of dt seconds. Below walking pace the push is that of 1.5 m/s,
// so a standing start does not divide by zero.
export function step(v, power, grade, kg, cf, dt, crr = CRR) {
  const push = power / Math.max(1.5, v);
  const a = (push - drag(v, grade, kg, cf, crr)) / (kg + BIKE_KG);
  return Math.min(MAX_V, Math.max(0, v + a * dt));
}
