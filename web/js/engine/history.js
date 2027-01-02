// What rides tell afterwards. Of one: the time in each zone, the best
// efforts and the intervals against their target, and the FTP it speaks for.
// Of all on this device: the weeks and months, fitness and fatigue over the
// weeks, the FTP over time and the best powers. docs/physics.md, "After the ride".
import { monday } from './race.js';
import { best, stats } from './recorder.js';
import { hrZone, judge, powerMargin, rampFtp, zoneOf } from './workout.js';

const avg = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);

// The efforts that count: a sprint, a minute, five, twenty, in seconds.
export const EFFORTS = [5, 60, 300, 1200];

// Seconds in each power zone, 1 to 7 (Coggan), of the FTP ridden with and
// above it the MAP the targets leaned on, or in zones of one's own (zoneOf).
export function zoneTimes(samples, ftp, map = 0, own = null) {
  const out = Array(7).fill(0);
  if (ftp > 0) for (const s of samples) out[zoneOf(s[1], ftp, map, own) - 1]++;
  return out;
}

// Seconds in each heart rate zone, 1 to 5, where it was measured.
export function hrTimes(samples, heart) {
  const out = Array(5).fill(0);
  for (const s of samples) if (s[3] > 0) out[hrZone(s[3], heart) - 1]++;
  return out;
}

// The best average power over each of EFFORTS: {5: W, 60: W, …}, 0 where the
// ride was shorter. Kept with the ride since it has them; an older one has
// its samples.
export function efforts(ride) {
  const s = ride.stats || {};
  let power = null;
  return Object.fromEntries(EFFORTS.map(d => [d, s['best' + d] ?? best((power ||= ride.samples.map(x => x[1])), d)]));
}

// The intervals of a workout against their targets. reps: [[first, end]]
// of steps, as the rider counted them (workout.js intervals()); a sample
// carries its target and step. [{n, secs, watts, aim, hr, cadence, state}]
// for each one ridden, state as judge() gives it ('' with no target: all
// you have).
export function against(samples, reps = []) {
  return reps.map(([a, b], i) => {
    const xs = samples.filter(s => s[10] >= a && s[10] < b);
    const aims = xs.filter(s => s[9] > 0).map(s => s[9]);
    const watts = Math.round(avg(xs.map(s => s[1])));
    const aim = Math.round(avg(aims));
    return xs.length && {
      n: i + 1, secs: xs.length, watts, aim, hr: Math.round(avg(xs.map(s => s[3]).filter(Boolean))),
      cadence: Math.round(avg(xs.map(s => s[2]).filter(Boolean))), state: aim ? judge(watts, aim, powerMargin(aim)).state : '',
    };
  }).filter(Boolean);
}

// The best minute of a ramp test: each minute for no more than its stairs
// asked, as ERG holds you to them. Without ERG a minute harder than the
// stairs counts as the stairs: the test is how far up them you got. A
// second without a target (paused) asks nothing.
export function rampMinute(samples = []) {
  let [p, a, top] = [0, 0, 0];
  samples.forEach((x, i) => {
    const y = samples[i - 60];
    p += x[1] - (y ? y[1] : 0);
    a += (x[9] || 0) - (y?.[9] || 0);
    if (i >= 59) top = Math.max(top, Math.min(p, a));
  });
  return Math.round(top / 60);
}

// The FTP a ride speaks for: a ramp test ridden as one, 75% of its best
// minute (rampMinute); a test that was not gives none (meta.off says why).
// Any other ride: 95% of its best 20 minutes, when that is more than `ftp`
// (the one it was ridden with); a ride can show you are stronger, not that
// you are weaker. Null: nothing new.
export function ftpFrom(ride, ftp) {
  const { meta: m = {}, stats: s = {} } = ride;
  if (m.test) {
    const best = m.off ? 0 : rampMinute(ride.samples);
    return best ? { ftp: rampFtp(best), by: 'ramp', best } : null;
  }
  const x = Math.round(0.95 * (s.best1200 || 0));
  return x > ftp ? { ftp: x, by: 'twenty', best: s.best1200 } : null;
}

// A ramp test whose FTP is taken counts with that FTP from then on: its IF,
// load and zones. It measured the FTP of that day; the one it was ridden by,
// a guess perhaps, would make it count for more or less than it was.
// Changes the ride.
export function countWith(ride, ftp) {
  Object.assign(ride.meta, { ftp, est: false });
  Object.assign(ride.stats, stats(ride.samples, ftp));
  return ride;
}

// The highest heart rate held for 5 s: one odd beat of a strap is no maximum.
export const topHeart = samples => samples.reduce((top, _, i) => (i < 4 ? top : Math.max(top, Math.min(...samples.slice(i - 4, i + 1).map(x => x[3] || 0)))), 0);

// ---------- all rides ----------

const day = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const nextDay = t => { const d = new Date(t); d.setDate(d.getDate() + 1); return d.getTime(); };
const month = t => { const d = new Date(day(t)); d.setDate(1); return d.getTime(); };
const back = (t, by) => { const d = new Date(t); if (by === 'week') d.setDate(d.getDate() - 7); else d.setMonth(d.getMonth() - 1); return d.getTime(); };

// The rides by week (from Monday) or by month, on this device's clock:
// [{from, n, secs, dist, kj, tss}], the newest first, `count` of them up to
// now, the empty ones too.
export function totals(rides, { by = 'week', count = 8, now = Date.now() } = {}) {
  const start = by === 'week' ? monday : month;
  const out = [];
  for (let t = start(now); out.length < count; t = start(back(t, by))) out.push({ from: t, n: 0, secs: 0, dist: 0, kj: 0, tss: 0 });
  for (const r of rides) {
    const x = out.find(o => o.from === start(r.id));
    if (!x) continue;
    x.n++;
    for (const k of ['secs', 'dist', 'kj', 'tss']) x[k] += r.stats?.[k] || 0;
  }
  return out;
}

// Fitness, fatigue and form (CTL, ATL and TSB, as in Coggan's Performance
// Manager): each day's TSS, averaged over 42 days and over 7, each day
// taking a 42nd or a 7th of the difference; form is fitness less fatigue,
// at the end of the day. [{t, tss, ctl, atl, tsb}] a day, from the first
// ride, the last `days` up to today.
export function load(rides, { days = 84, now = Date.now() } = {}) {
  const tss = new Map();
  for (const r of rides) tss.set(day(r.id), (tss.get(day(r.id)) || 0) + (r.stats?.tss || 0));
  const out = [];
  let [ctl, atl] = [0, 0];
  for (let t = Math.min(day(now), ...tss.keys()); t <= day(now); t = nextDay(t)) {
    const x = tss.get(t) || 0;
    ctl += (x - ctl) / 42;
    atl += (x - atl) / 7;
    out.push({ t, tss: x, ctl, atl, tsb: ctl - atl });
  }
  return out.slice(-days);
}

// The FTP each ride counts with (ridden with, or a test's own once taken),
// where it changed: [{t, ftp, est}], the oldest first, and the one now
// ({t, ftp, est}) at the end when it is new.
export function ftpTrend(rides, now) {
  const out = [];
  for (const r of [...rides].sort((a, b) => a.id - b.id)) {
    const x = { t: r.id, ftp: r.meta?.ftp || 0, est: !!r.meta?.est };
    if (x.ftp && (out.at(-1)?.ftp !== x.ftp || out.at(-1).est !== x.est)) out.push(x);
  }
  if (now?.ftp && (out.at(-1)?.ftp !== now.ftp || out.at(-1).est !== !!now.est)) out.push({ t: now.t, ftp: now.ftp, est: !!now.est });
  return out;
}

// The best power of each effort over the rides before `until` (all of them
// without): {5: {watts, id}, …}, id the ride it was in; none for an effort
// no ride was long enough for. The demo trainer's watts are nobody's.
export function powerRecords(rides, until = Infinity) {
  const out = {};
  for (const r of rides) {
    if (r.id >= until || r.meta?.demo) continue;
    const e = efforts(r);
    for (const d of EFFORTS) if (e[d] > (out[d]?.watts || 0)) out[d] = { watts: e[d], id: r.id };
  }
  return out;
}

// A few lines about a ride, for where it is sent, in the languages of T. The
// route or workout, how many rode along but not who (anyone may read them
// there), the place in a race, and the numbers.
export function describe({ meta: m, stats: s }) {
  const road = m.road && m.road !== m.name ? m.road : '';
  const n = m.partners?.length || 0;
  const race = m.race?.place > 0 && m.race.of > 1 ? m.race : null;
  const est = m.est ? [' (FTP geschat)', ' (FTP estimated)', ' (FTP geschätzt)', ' (FTP estimée)'] : ['', '', '', ''];
  const th = x => (Math.floor(x / 10) % 10 === 1 ? 'th' : ['th', 'st', 'nd', 'rd'][x % 10] || 'th');
  return [
    [`${m.name}${road ? ` op de route ${road}` : ''}${n ? `, met ${n === 1 ? 'één ander' : `${n} anderen`}` : ''}.`,
      race && `${race.place}e van ${race.of}.`, `Gemiddeld ${s.power} W, NP ${s.np} W, TSS ${s.tss}${est[0]}.`, 'Gereden met Indoor Tourist.'],
    [`${m.name}${road ? ` on the ${road} route` : ''}${n ? `, with ${n === 1 ? 'one other' : `${n} others`}` : ''}.`,
      race && `${race.place}${th(race.place)} of ${race.of}.`, `Average ${s.power} W, NP ${s.np} W, TSS ${s.tss}${est[1]}.`, 'Ridden with Indoor Tourist.'],
    [`${m.name}${road ? ` auf der Strecke ${road}` : ''}${n ? `, mit ${n === 1 ? 'einem anderen' : `${n} anderen`}` : ''}.`,
      race && `${race.place}. von ${race.of}.`, `Im Schnitt ${s.power} W, NP ${s.np} W, TSS ${s.tss}${est[2]}.`, 'Gefahren mit Indoor Tourist.'],
    [`${m.name}${road ? ` sur le parcours ${road}` : ''}${n ? `, avec ${n === 1 ? 'une autre personne' : `${n} autres`}` : ''}.`,
      race && `${race.place}${race.place === 1 ? 'er' : 'e'} sur ${race.of}.`, `Moyenne ${s.power} W, NP ${s.np} W, TSS ${s.tss}${est[3]}.`, 'Roulé avec Indoor Tourist.'],
  ].map(x => x.filter(Boolean).join(' '));
}
