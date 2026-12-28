// What trainers and sensors say over Bluetooth, and what a trainer is told.
// Bytes in, numbers out: no Bluetooth here, so it is all tested.

export const U = {
  ftms: 0x1826, bikeData: 0x2ad2, control: 0x2ad9,
  power: 0x1818, powerData: 0x2a63,
  csc: 0x1816, cscData: 0x2a5b,
  hr: 0x180d, hrData: 0x2a37,
  // Tacx: ANT+ FE-C carried over Bluetooth, for trainers without FTMS.
  fec: '6e40fec1-b5a3-f393-e0a9-e50e24dcca9e',
  fecData: '6e40fec2-b5a3-f393-e0a9-e50e24dcca9e',
  fecWrite: '6e40fec3-b5a3-f393-e0a9-e50e24dcca9e',
  // OpenBikeControl (github.com/OpenBikeControl/openbikecontrol-protocol): buttons on the bars, of makers that speak it and, through the
  // app BikeControl on another device, those of Zwift and others.
  obc: 'd273f680-d548-419d-b9d1-fa0472345229',
  obcButtons: 'd273f681-d548-419d-b9d1-fa0472345229',
  obcApp: 'd273f683-d548-419d-b9d1-fa0472345229',
};

// FTMS Indoor Bike Data: a field for every flag, in this order.
export function bikeData(v) {
  const flags = v.getUint16(0, true);
  let i = 2;
  const out = {};
  const has = bit => flags & (1 << bit);
  if (!has(0)) { out.speed = v.getUint16(i, true) / 360; i += 2; } // 0.01 km/h to m/s
  if (has(1)) i += 2;
  if (has(2)) { out.cadence = v.getUint16(i, true) / 2; i += 2; }
  if (has(3)) i += 2;
  if (has(4)) i += 3;
  if (has(5)) i += 2;
  if (has(6)) { out.power = v.getInt16(i, true); i += 2; }
  if (has(7)) i += 2;
  if (has(8)) i += 5;
  if (has(9)) { const hr = v.getUint8(i); if (hr) out.hr = hr; i += 1; }
  return out;
}

export function heartRate(v) {
  return { hr: v.getUint8(0) & 1 ? v.getUint16(1, true) : v.getUint8(1) };
}

// Cadence from a crank's turns: [turns, time in 1/1024 s], both 16 bits and
// rolling over. A crank that stands still sends the same again.
export class Crank {
  next(turns, time) {
    const p = this.prev;
    if (p && p[1] === time) return Date.now() - this.at > 2500 ? 0 : undefined;
    this.prev = [turns, time];
    this.at = Date.now();
    if (!p) return undefined;
    const rpm = (((turns - p[0]) & 0xffff) * 1024 * 60) / ((time - p[1]) & 0xffff);
    return rpm < 250 ? Math.round(rpm) : undefined;
  }
}

export function cyclingPower(v, crank) {
  const flags = v.getUint16(0, true);
  const out = { power: v.getInt16(2, true) };
  let i = 4;
  if (flags & 1) i += 1;
  if (flags & 4) i += 2;
  if (flags & 16) i += 6;
  if (flags & 32) {
    const c = crank.next(v.getUint16(i, true), v.getUint16(i + 2, true));
    if (c !== undefined) out.cadence = c;
  }
  return out;
}

export function speedCadence(v, crank) {
  const flags = v.getUint8(0);
  if (!(flags & 2)) return {};
  const i = flags & 1 ? 7 : 1;
  const c = crank.next(v.getUint16(i, true), v.getUint16(i + 2, true));
  return c === undefined ? {} : { cadence: c };
}

// OpenBikeControl's buttons that do something here, by their number.
export const BUTTONS = { 0x01: 'up', 0x02: 'down', 0x03: 'gear', 0x10: 'on', 0x12: 'left', 0x13: 'right', 0x18: 'left', 0x19: 'right',
  0x30: 'harder', 0x31: 'easier', 0x32: 'next', 0x36: 'back' };

// Which of them a message says are pressed now and were not (down: those that were, a Set it keeps): [name] of each, or for a gear chosen
// at once ['gear', which, from 1]. One button may say more than one: up and harder, for the app to take what fits.
export function buttons(v, down) {
  const out = [];
  for (let i = 1; v.getUint8(0) === 1 && i + 1 < v.byteLength; i += 2) {
    const id = v.getUint8(i), state = v.getUint8(i + 1), name = BUTTONS[id];
    if (name === 'gear') { if (state > 1) out.push([name, state - 1]); continue; }
    if (!state) down.delete(id);
    else if (!down.has(id)) { down.add(id); if (name) out.push([name]); }
  }
  return out;
}

// An ANT+ FE-C message: A4, length, type, channel, 8 bytes of page, checksum.
export function fecData(v) {
  if (v.byteLength < 12 || v.getUint8(0) !== 0xa4) return {};
  const page = v.getUint8(4);
  if (page === 16) {
    const s = v.getUint16(8, true);
    return s === 0xffff ? {} : { speed: s / 1000 };
  }
  if (page !== 25) return {};
  const out = {};
  const cadence = v.getUint8(6);
  const power = v.getUint16(9, true) & 0x0fff;
  if (cadence !== 0xff) out.cadence = cadence;
  if (power !== 0xfff) out.power = power;
  return out;
}

function fec(...page) {
  const m = [0xa4, 9, 0x4f, 5, ...page];
  return Uint8Array.from([...m, m.reduce((a, b) => a ^ b)]);
}
const lo = x => x & 255;
const hi = x => (x >> 8) & 255;
const byte = (x, most = 255) => Math.max(0, Math.min(most, Math.round(x)));

// The road a Tacx NEO makes you feel (page 252), as pycycling has its
// patterns: 5 a brick road, 6 off road (compact dirt), 7 gravel; 0 none. At
// 40% of its strength: pycycling's author finds half of it strong already.
export const FEEL = { paving_stones: 5, gravel: 7, dirt: 6, unpaved: 6 };
export const FEEL_PCT = 40;

export const tell = {
  // OpenBikeControl: who listens, and to which buttons.
  app: (name, version) => {
    const text = t => { const b = new TextEncoder().encode(t).slice(0, 32); return [b.length, ...b]; }, ids = Object.keys(BUTTONS).map(Number);
    return Uint8Array.from([4, 1, ...text(name), ...text(version), ids.length, ...ids]);
  },
  // FTMS Fitness Machine Control Point.
  request: () => Uint8Array.of(0),
  start: () => Uint8Array.of(7),
  watts: w => { const x = Math.round(w); return Uint8Array.of(5, lo(x), hi(x)); },
  // The road: grade as a fraction, Crr in 0.0001 (at most 0.0255), and the
  // wind's drag (cw = ρ·CdA, kg/m, the definition FTMS and FE-C share).
  road: ({ grade, crr, cw }) => {
    const g = Math.round(grade * 10000);
    return Uint8Array.of(0x11, 0, 0, lo(g), hi(g), byte(crr * 10000), byte(cw * 100));
  },
  // The same three in FE-C: pages 49 (target power), 50 (wind), 51 (track).
  fecWatts: w => { const x = Math.round(w * 4); return fec(49, 255, 255, 255, 255, 255, lo(x), hi(x)); },
  fecWind: cw => fec(50, 255, 255, 255, 255, Math.min(186, Math.round(cw * 100)), 127, 100),
  // Crr in 5·10⁻⁵, at most 0.0127 (255 is no value).
  fecRoad: ({ grade, crr }) => { const g = Math.round((grade * 100 + 200) * 100); return fec(51, 255, 255, 255, 255, lo(g), hi(g), byte(crr / 5e-5, 254)); },
  // Page 55, the user: the rider in 0.01 kg, the bike in 0.05 kg over a
  // nibble and a byte, a wheel of 0.70 m, no gear ratio. The trainer climbs
  // with this weight. FTMS has no such field: it is told the slope only.
  fecUser: (kg, bike) => {
    const w = Math.round(kg * 100);
    const b = Math.round(bike / 0.05);
    return fec(55, lo(w), hi(w), 255, (b & 15) << 4, b >> 4, 70, 0);
  },
  // Page 252, of the Tacx NEO only: no isokinetic mode, and the road's
  // pattern (FEEL) and its strength in %; pattern 0 is a smooth road.
  fecFeel: (pattern, pct = FEEL_PCT) => fec(252, 0, 0, 0, 0, pattern, pattern ? byte(pct, 100) : 0, 0),
};
