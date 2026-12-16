import test from 'node:test';
import assert from 'node:assert/strict';
import * as H from '../web/js/engine/history.js';
import { finishLine, roadRecords } from '../web/js/engine/race.js';
import { Recorder, stats } from '../web/js/engine/recorder.js';
import * as W from '../web/js/engine/workout.js';

const near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what || ''} ${a} is not within ${by} of ${b}`);
// A ride of these watts a second, with a heart rate and a cadence.
const sample = (w, hr = 0, rpm = 90) => [0, w, rpm, hr, 10, 0, null, null, 0];
const ride = (id, watts, extra = {}) => {
  const samples = watts.map(w => sample(w));
  return { id, meta: { ftp: 250, ...extra.meta }, samples, stats: stats(samples, extra.meta?.ftp ?? 250), ...extra };
};
const DAY = 864e5;
const at = (y, m, d, h = 12) => new Date(y, m - 1, d, h).getTime();

test('a workout keeps its target and its step a second; a ride without one does not', () => {
  const rec = new Recorder({ ftp: 200 });
  rec.add({ power: 210, cadence: 90, hr: 140, v: 10, d: 5, aim: 200.4, step: 3 });
  rec.add({ power: 210, v: 10, d: 15 });
  assert.deepEqual(rec.samples[0].slice(9), [200, 3]);
  assert.equal(rec.samples[1].length, 9);
  const s = stats([...Array(10).fill(100), ...Array(5).fill(600)].map(w => sample(w)), 200);
  assert.equal(s.best5, 600, 'the best 5 s, kept with the ride');
});

test('the time in each zone: of power, of the FTP ridden with; of the heart, where it was measured', () => {
  const samples = [...Array(600).fill(100), ...Array(300).fill(250), ...Array(60).fill(350), ...Array(5).fill(900)].map(w => sample(w));
  assert.deepEqual(H.zoneTimes(samples, 250), [600, 0, 0, 300, 0, 60, 5], 'recovery, threshold, anaerobic, sprint');
  assert.deepEqual(H.zoneTimes(samples, 0), [0, 0, 0, 0, 0, 0, 0], 'no FTP, no zones');
  // VO2max on MAP: 335 W with an FTP of 265 W and a best minute of 400 W is
  // a step of 115%, and counts in zone 5 as its bar shows; of the FTP alone
  // it would be anaerobic.
  const vo2 = Array(180).fill(335).map(w => sample(w));
  assert.deepEqual(H.zoneTimes(vo2, 265, 400), [0, 0, 0, 0, 180, 0, 0]);
  assert.deepEqual(H.zoneTimes(vo2, 265), [0, 0, 0, 0, 0, 180, 0]);
  const hearts = [100, 125, 140, 160, 175, 0].map(b => sample(200, b));
  assert.deepEqual(H.hrTimes(hearts, { max: 190 }), [1, 1, 1, 1, 1], 'of the maximum; 0 is not measured');
  assert.deepEqual(H.hrTimes(hearts, { max: 190, lthr: 160 }), [2, 1, 0, 0, 2], 'of the threshold heart rate');
});

test('the best efforts: 5 s, a minute, 5 and 20, also of a ride kept before it had them', () => {
  const r = ride(1, [...Array(1200).fill(200), ...Array(60).fill(400), ...Array(5).fill(800)]);
  assert.deepEqual(H.efforts(r), { 5: 800, 60: 433, 300: 250, 1200: 213 });
  const old = { ...r, stats: { ...r.stats, best5: undefined } };
  assert.equal(H.efforts(old)[5], 800, 'from its samples');
  assert.equal(H.efforts(ride(2, Array(100).fill(200)))[1200], 0, 'too short for 20 minutes');
});

test('the intervals against their target, as the rider counted them', () => {
  const w = W.WORKOUTS.find(x => x.id === 'vo2');
  const reps = W.intervals(w);
  assert.equal(reps.length, 5);
  const rec = new Recorder({ ftp: 200 });
  // On target three times, under it the fourth, ridden to the end; the last one skipped.
  w.steps.forEach((st, i) => {
    const n = reps.findIndex(([a]) => a === i);
    if (n === 4) return;
    for (let k = 0; k < st.s; k++) {
      const aim = W.watts(200, Array.isArray(st.p) ? st.p[0] : st.p);
      rec.add({ power: n === 3 ? aim - 30 : aim + 2, hr: 170, cadence: 95, aim, step: i });
    }
  });
  const got = H.against(rec.samples, reps);
  assert.deepEqual(got.map(x => [x.n, x.secs, x.aim, x.watts, x.state]),
    [[1, 180, 230, 232, 'good'], [2, 180, 230, 232, 'good'], [3, 180, 230, 232, 'good'], [4, 180, 230, 200, 'far']]);
  assert.deepEqual([got[0].hr, got[0].cadence], [170, 95]);
  assert.deepEqual(H.against(rec.samples, []), [], 'no intervals counted, none to show');
  // All you have: no target to hold it against.
  const max = new Recorder();
  for (let k = 0; k < 10; k++) max.add({ power: 700, aim: 0, step: 1 });
  assert.deepEqual(H.against(max.samples, [[1, 2]]).map(x => [x.aim, x.state]), [[0, '']]);
});

test('the FTP a ride speaks for: a ramp ridden as one, or 95% of a hard 20 minutes; never after a skipped ramp', () => {
  const ramp = { meta: { test: true }, stats: { best60: 360, best1200: 0 } };
  assert.deepEqual(H.ftpFrom(ramp, 250), { ftp: 270, by: 'ramp' });
  for (const off of ['skip', 'level', 'hr', 'short', 'changed']) assert.equal(H.ftpFrom({ ...ramp, meta: { test: true, off } }, 250), null, off);
  // A ramp that gives none has no 20 minutes to fall back on either.
  assert.equal(H.ftpFrom({ meta: { test: true, off: 'skip' }, stats: { best60: 360, best1200: 300 } }, 200), null);
  const hard = { meta: {}, stats: { best1200: 280 } };
  assert.deepEqual(H.ftpFrom(hard, 250), { ftp: 266, by: 'twenty', best: 280 });
  assert.equal(H.ftpFrom(hard, 266), null, 'taken: nothing new');
  assert.equal(H.ftpFrom({ meta: {}, stats: { best1200: 180 } }, 250), null, 'an easy ride says nothing about a lower FTP');
  assert.equal(H.ftpFrom({ meta: {}, stats: { best1200: 0 } }, 0), null, 'shorter than 20 minutes');
});

test('the weeks and months: time, distance, work, also the empty ones', () => {
  const now = at(2026, 12, 16); // a Wednesday
  const rides = [at(2026, 12, 14, 7), at(2026, 12, 13, 20), at(2026, 12, 2), at(2026, 11, 3)]
    .map(id => ({ id, stats: { secs: 3600, dist: 30000, kj: 700, tss: 60 } }));
  const weeks = H.totals(rides, { now, count: 4 });
  assert.deepEqual(weeks.map(w => new Date(w.from).getDate()), [14, 7, 30, 23], 'from Monday, the newest first');
  assert.deepEqual(weeks.map(w => w.n), [1, 1, 1, 0], 'Sunday evening is the week before');
  assert.deepEqual(weeks[0], { from: at(2026, 12, 14, 0), n: 1, secs: 3600, dist: 30000, kj: 700, tss: 60 });
  const months = H.totals(rides, { by: 'month', now, count: 3 });
  assert.deepEqual(months.map(m => [new Date(m.from).getMonth() + 1, m.n, m.dist]), [[12, 3, 90000], [11, 1, 30000], [10, 0, 0]]);
});

test('fitness, fatigue and form over the weeks', () => {
  const now = at(2026, 12, 14);
  // 100 TSS every day for six weeks: fatigue is near 100, fitness on its way.
  const every = Array.from({ length: 42 }, (_, i) => ({ id: now - i * DAY, stats: { tss: 100 } }));
  const days = H.load(every, { now });
  assert.equal(days.length, 42);
  near(days.at(-1).atl, 100 * (1 - (6 / 7) ** 42), 1e-9, 'fatigue');
  near(days.at(-1).ctl, 100 * (1 - (41 / 42) ** 42), 1e-9, 'fitness');
  assert.ok(days.at(-1).tsb < -30, 'tired');
  // A week off after it: the fatigue goes, the fitness mostly stays.
  const rest = H.load(every.map(r => ({ ...r, id: r.id - 7 * DAY })), { now });
  assert.ok(rest.at(-1).tsb > 0 && rest.at(-1).ctl > 40, 'fresh, and still fit');
  assert.equal(H.load(every, { now, days: 84 }).length, 42, 'from the first ride');
  assert.deepEqual(H.load([], { now }).map(d => d.ctl), [0], 'nothing ridden: today, at 0');
  // Two rides on a day count together.
  assert.equal(H.load([{ id: now, stats: { tss: 50 } }, { id: now + 1000, stats: { tss: 30 } }], { now }).at(-1).tss, 80);
});

test('the FTP over time: where it changed, and now', () => {
  const rides = [ride(5, [200], { meta: { ftp: 250 } }), ride(1, [200], { meta: { ftp: 180, est: true } }), ride(2, [200], { meta: { ftp: 180, est: true } }),
    ride(3, [200], { meta: { ftp: 215 } }), ride(4, [200], { meta: { ftp: 215 } })];
  assert.deepEqual(H.ftpTrend(rides).map(x => [x.t, x.ftp, x.est]), [[1, 180, true], [3, 215, false], [5, 250, false]]);
  assert.deepEqual(H.ftpTrend(rides, { t: 9, ftp: 266 }).at(-1), { t: 9, ftp: 266, est: false }, 'taken after the last ride');
  assert.equal(H.ftpTrend(rides, { t: 9, ftp: 250 }).length, 3, 'the same as the last ride');
});

test('the best powers over the rides, with the ride each was in', () => {
  const rides = [ride(1, [...Array(300).fill(300), ...Array(5).fill(900)]), ride(2, Array(1300).fill(260)), ride(3, Array(60).fill(500))];
  const all = H.powerRecords(rides);
  assert.deepEqual(Object.fromEntries(H.EFFORTS.map(d => [d, [all[d].watts, all[d].id]])), { 5: [900, 1], 60: [500, 3], 300: [310, 1], 1200: [260, 2] });
  const before = H.powerRecords(rides, 3);
  assert.equal(before[60].id, 1, 'only rides before the third');
  assert.equal(H.powerRecords([])[5], undefined);
});

test('the record book as a list by road: laps, climbs, the sprint and finishes', () => {
  const list = roadRecords({
    alpe: { secs: 3500, at: 5 }, 'alpe:k2': { secs: 300, at: 5 }, 'alpe:k10': { secs: 90, at: 5 }, 'alpe:k1': { secs: 400, at: 5 },
    'alpe:fin:13800': { secs: 3600, at: 6 }, 'gpx:Rondje: Ooij:12345': { secs: 900, at: 9 }, 'gpx:Rondje: Ooij:12345:s': { secs: 60, at: 9 },
    'open:fin:10000': { secs: 1000, at: 1 },
  });
  assert.deepEqual(list.map(r => [r.road, r.gpx]), [['gpx:Rondje: Ooij:12345', 'Rondje: Ooij'], ['alpe', null], ['open', null]], 'the newest first');
  assert.deepEqual(list[1].times.map(x => [x.id, x.line, x.secs]), [['lap', 0, 3500], ['k1', 0, 400], ['k2', 0, 300], ['k10', 0, 90], ['fin', 13800, 3600]]);
  assert.deepEqual(list[0].times.map(x => x.id), ['lap', 's'], 'a colon in the name of a GPX');
  assert.deepEqual(roadRecords(undefined), []);
  // Laps of a loop end at metres with a fraction: the finish of that road.
  const line = finishLine({ laps: 2 }, { lat: [0], total: 14762.553076457354 });
  const laps = roadRecords({ zevenheuvelen: { secs: 2000, at: 4 }, [`zevenheuvelen:fin:${line}`]: { secs: 3600, at: 5 },
    [`gpx:Ooij:6730:fin:${line / 4}`]: { secs: 900, at: 3 } });
  assert.deepEqual(laps.map(r => [r.road, r.times.map(x => [x.id, x.line])]),
    [['zevenheuvelen', [['lap', 0], ['fin', line]]], ['gpx:Ooij:6730', [['fin', line / 4]]]]);
});

test('a few lines about a ride, for where it is sent: how many rode along, not who', () => {
  const r = ride(1, Array(600).fill(200), { meta: { name: 'Sweetspot 3×10', road: 'Posbank', partners: ['Sem', 'Fenna'], race: { place: 2, of: 3 } } });
  const [nl, en] = H.describe(r);
  assert.equal(nl, `Sweetspot 3×10 op de route Posbank, met 2 anderen. 2e van 3. Gemiddeld 200 W, NP 200 W, TSS ${r.stats.tss}. Gereden met Waaier.`);
  assert.equal(en, `Sweetspot 3×10 on the Posbank route, with 2 others. 2nd of 3. Average 200 W, NP 200 W, TSS ${r.stats.tss}. Ridden with Waaier.`);
  assert.ok(!/Sem|Fenna/.test(nl + en));
  const alone = H.describe(ride(1, Array(60).fill(100), { meta: { name: 'Posbank', road: 'Posbank', est: true, partners: [] } }));
  assert.deepEqual(alone, ['Posbank. Gemiddeld 100 W, NP 100 W, TSS 0 (FTP geschat). Gereden met Waaier.',
    'Posbank. Average 100 W, NP 100 W, TSS 0 (FTP estimated). Ridden with Waaier.']);
  assert.match(H.describe(ride(1, [100], { meta: { name: 'X', partners: ['a'], race: { place: 11, of: 12 } } }))[1], /, with one other\. 11th of 12\./);
});
