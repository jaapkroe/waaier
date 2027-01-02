// The group as the coach sees it: each rider's numbers over the last few
// seconds, time on target, who leads and why that changed, and each one's
// ride in a few numbers for the overview after it. No DOM.
import { hrZone, judge, powerMargin, zoneOf } from './workout.js';

export const SPAN = 3000; // ms: a share of the FTP over this long, not each pedal stroke

// The mean of what each rider did over the last span.
export class Mean {
  constructor(span = SPAN) { this.span = span; this.seen = new Map(); }
  // id did x at time t (ms): the mean over the span up to t.
  add(id, t, x) {
    const a = this.seen.get(id) || [];
    a.push([t, x || 0]);
    while (t - a[0][0] > this.span) a.shift();
    this.seen.set(id, a);
    return a.reduce((s, p) => s + p[1], 0) / a.length;
  }
}

// Seconds on target, of the seconds with one, as the ride screen judges
// the watts: over the last three seconds. Once a second; aim 0 is none
// (no workout, paused, done).
export class OnTarget {
  constructor(on = 0, aimed = 0) { Object.assign(this, { on, aimed, last: [] }); }
  tick(power, aim) {
    this.last = [...this.last.slice(-2), power || 0];
    if (!(aim > 0)) return;
    this.aimed++;
    if (judge(this.last.reduce((a, b) => a + b, 0) / this.last.length, aim, powerMargin(aim)).state === 'good') this.on++;
  }
}

// A ride in the numbers of the group's overview (sum, docs/server.md): from
// the recorder's samples, [t, power, cadence, hr, v, d, ...], and its stats.
// Heart rate zones only of a maximum or threshold that is known (not 0), or of one's own; pzones, hzones: those (me, store.js).
export function sumOf(samples, stats, { ftp, map = 0, maxhr = 0, lthr = 0, pzones = null, hzones = null, on = 0, aimed = 0 }) {
  const zones = Array(7).fill(0);
  const hrzones = Array(5).fill(0);
  for (const s of samples) {
    zones[zoneOf(s[1], ftp, map, pzones) - 1]++;
    if (s[3] > 0 && (maxhr || lthr || hzones)) hrzones[hrZone(s[3], { max: maxhr, lthr, own: hzones }) - 1]++;
  }
  return { secs: stats.secs, dist: Math.round(stats.dist), power: stats.power, np: stats.np, hr: stats.hr, on, aimed, zones, hrzones };
}

// The overview as a file for a spreadsheet, a row a rider. labels: the
// column names in the reader's language. A maximum heart rate not given is
// left empty. more: columns after these, [[name, sum => its value or null]].
export function csv(sums, labels, more = []) {
  const L = labels;
  const head = [L.name, L.secs, L.km, L.power, L.np, L.ftp, L.pct, L.hr, L.maxhr, L.on, L.aimed,
    ...[1, 2, 3, 4, 5, 6, 7].map(z => `${L.zone} ${z}`), ...[1, 2, 3, 4, 5].map(z => `${L.hrzone} ${z}`), ...more.map(([name]) => name)];
  const rows = sums.map(s => [s.name, s.secs, (s.dist / 1000).toFixed(2), s.power, s.np, s.ftp, Math.round((100 * s.np) / s.ftp), s.hr, s.maxhr || '',
    s.on, s.aimed, ...s.zones, ...s.hrzones, ...more.map(([, of]) => of(s) ?? '')]);
  // A name is as typed: quoted where it must be, and never a formula.
  const cell = v => {
    if (typeof v !== 'string') return String(v);
    const t = /^[=+\-@\t\r]/.test(v) ? "'" + v : v;
    return /[",;\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  return [head, ...rows].map(r => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

// Who leads the workout: the coach, else the host; nobody here in a room
// that rides along with another (that one's coach leads).
export const leaderOf = r => (r.follows ? '' : r.coach || r.host || '');

// What changed about who leads, from one state of the room to the next:
// null when nothing did; else {who, was, why}. why: 'back' (who leads now
// was away, or just came), 'away' (who led is away, and has it back on
// return), 'left' (who led is gone), 'given' (who led is still here: the
// role was handed over, or a coach came or went).
export function leadChange(before, now) {
  if (!before || !now) return null;
  const was = leaderOf(before);
  const who = leaderOf(now);
  if (!was || !who || was === who) return null;
  const then = before.riders.find(x => x.id === who);
  const old = now.riders.find(x => x.id === was);
  return { who, was, why: !then?.on ? 'back' : !old ? 'left' : !old.on ? 'away' : 'given' };
}
