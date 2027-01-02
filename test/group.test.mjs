import test from 'node:test';
import assert from 'node:assert/strict';
import { PEERS, SLACK, peers, pick } from '../web/js/engine/mesh.js';
import { ics, linkOf, nextRide, validClub } from '../web/js/engine/club.js';
import { Mean, OnTarget, csv, leadChange, leaderOf, sumOf } from '../web/js/engine/group.js';
import { stats } from '../web/js/engine/recorder.js';

const ids = n => Array.from({ length: n }, (_, i) => 'r' + i);
// Each two agree: a connects to b when b connects to a.
const agreed = (all, o) => {
  const of = Object.fromEntries(all.map(id => [id, peers(all, id, o)]));
  for (const a of all) for (const b of of[a]) assert.ok(of[b].has(a), `${a} calls ${b}, not back`);
  return of;
};

test('up to nine in a call, everyone calls everyone', () => {
  const all = ids(PEERS + 1);
  const of = agreed(all, { coach: 'r4' });
  for (const id of all) assert.equal(of[id].size, PEERS);
});

test('more: the coach first, then the first in the room; nobody past eight but the coach', () => {
  const all = ids(14);
  const of = agreed(all, { coach: 'r3' });
  assert.equal(of.r3.size, 13, 'the coach is heard by all');
  for (const id of all.filter(x => x !== 'r3')) {
    assert.ok(of[id].has('r3'), `${id} has the coach`);
    assert.ok(of[id].size <= PEERS, `${id}: ${of[id].size}`);
  }
  assert.deepEqual([...of.r0].sort(), ['r1', 'r2', 'r3', 'r4', 'r5', 'r6', 'r7', 'r8']);
  assert.deepEqual([...of.r13], ['r3'], 'the last in: only the coach');
});

test('on the road, those nearest each other', () => {
  const all = ids(2 * PEERS + 1);
  // Two bunches, 500 m apart, and the coach who does not ride.
  const at = id => (id === 'r0' ? undefined : (+id.slice(1) % 2) * 500 + +id.slice(1));
  const of = agreed(all, { coach: 'r0', at });
  for (const id of all.slice(1)) {
    assert.ok(of[id].has('r0'));
    for (const o of of[id]) if (o !== 'r0') assert.equal(+o.slice(1) % 2, +id.slice(1) % 2, `${id} and ${o} ride in one bunch`);
  }
  assert.equal(pick(all, 'r5', { coach: 'r0', at }).size, PEERS);
  // More than the coach picks: the last in miss the coach too.
  const more = ids(20);
  assert.equal(peers(more, 'r0', { coach: 'r0', at }).size, 2 * PEERS);
  assert.ok(!peers(more, 'r19', { coach: 'r0', at }).has('r0'));
});

test('a phone a pack behind: a connection that is up stays, at both ends', () => {
  // A bunch of 9 to 24, 0.5 to 3.5 m apart, now and then a gap; a quarter
  // of a second later all are some 2 to 3.5 m on, each a bit more or less.
  // The connections that came up, one phone (a) works out again from the
  // new pack, the other (b) from the old.
  let seed = 7;
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  let kept = 0, gone = 0;
  for (let t = 0; t < 100; t++) {
    const all = ids(9 + Math.floor(rnd() * 16));
    const coach = rnd() < 0.5 ? all[Math.floor(rnd() * all.length)] : '';
    const was = {};
    let d = 1000;
    for (const id of all) was[id] = d += 0.5 + rnd() * (rnd() < 0.2 ? 15 : 3);
    if (coach && rnd() < 0.5) delete was[coach]; // a coach who does not ride
    const on = 2 + rnd() * 1.5;
    const now = Object.fromEntries(Object.entries(was).map(([id, x]) => [id, x + on + (rnd() - 0.5) * 0.5]));
    const up = agreed(all, { coach, at: id => was[id] });
    for (const a of all) {
      for (const b of up[a]) {
        const ka = peers(all, a, { coach, at: id => now[id], up: id => up[a].has(id) }).has(b);
        const kb = peers(all, b, { coach, at: id => was[id], up: id => up[b].has(id) }).has(a);
        assert.equal(ka, kb, `${a} and ${b}, a pack apart`);
        if (ka) kept++; else gone++;
      }
    }
    for (const a of all) assert.ok(peers(all, a, { coach, at: id => now[id], up: id => up[a].has(id) }).size <= (a === coach ? 2 * PEERS : PEERS) + SLACK);
  }
  assert.ok(kept > 20 * gone, `kept ${kept}, gone ${gone}`);
});

test('the same pack on every phone: past a rider, those nearest; a connection that is up, a little longer', () => {
  // Twelve in a line, 1.5 m apart; r0 rides up past the others.
  const all = ids(12);
  for (let x = -3; x <= 20; x += 0.5) {
    const at = id => (id === 'r0' ? x : +id.slice(1) * 1.5);
    const of = agreed(all, { at });
    const up = agreed(all, { at, up: id => true }); // all were up: who is kept, both ends agree
    for (const id of all) assert.ok(up[id].size <= PEERS + SLACK && [...of[id]].every(o => up[id].has(o)));
  }
});

test('a club rides each week: the next ride, and its calendar entry', () => {
  const thu = { day: 4, min: 19 * 60 + 30 };
  const at = (...a) => new Date(2026, 11, ...a);
  assert.deepEqual(nextRide(thu, at(13, 12)), at(17, 19, 30), 'Sunday: this Thursday');
  assert.deepEqual(nextRide(thu, at(17, 20, 15)), at(17, 19, 30), 'under way: today');
  assert.deepEqual(nextRide(thu, at(17, 20, 45)), at(24, 19, 30), 'over: next week');
  assert.deepEqual(nextRide({ day: 0, min: 9 * 60 }, at(13, 8)), at(13, 9));
  const url = 'https://indoor-tourist.example.org/c/wtc-de-waaier';
  const cal = ics({ name: 'wtc-de-waaier', url, when: thu, title: 'Indoor Tourist: wtc-de-waaier', text: 'Samen fietsen, met de link:', now: at(13, 12) });
  assert.ok(cal.startsWith('BEGIN:VCALENDAR\r\n') && cal.endsWith('END:VCALENDAR\r\n'));
  for (const line of cal.split('\r\n')) assert.ok(line.length <= 75, line);
  const unfolded = cal.replace(/\r\n /g, '');
  assert.match(unfolded, /\r\nDTSTART:20261217T193000\r\n/, 'in floating time');
  assert.match(unfolded, /\r\nRRULE:FREQ=WEEKLY\r\n/);
  assert.match(unfolded, /\r\nUID:wtc-de-waaier@indoor-tourist\.example\.org\r\n/);
  assert.ok(unfolded.includes(`DESCRIPTION:Samen fietsen\\, met de link:\\n${url}\r\n`));
});

test('a club name, and the address of a room', () => {
  for (const ok of ['wtc-de-waaier', 'abc123', 'a'.repeat(24)]) assert.ok(validClub(ok), ok);
  for (const no of ['ABCD', 'abcde', 'Wtc-waaier', 'wtc_waaier', 'a'.repeat(25), 'wtc waaier']) assert.ok(!validClub(no), no);
  assert.equal(linkOf('ABCD'), '/ABCD');
  assert.equal(linkOf('wtc-de-waaier'), '/c/wtc-de-waaier');
  assert.equal(linkOf(''), '/');
});

test('a share of the FTP over three seconds, not each pedal stroke', () => {
  const m = new Mean();
  assert.equal(m.add('a', 0, 200), 200);
  assert.equal(m.add('a', 1000, 400), 300);
  assert.equal(m.add('b', 1000, 100), 100, 'each rider their own');
  assert.equal(m.add('a', 3000, 300), 300);
  assert.equal(m.add('a', 3500, 100), (400 + 300 + 100) / 3, 'the first is over three seconds old');
  assert.equal(m.add('a', 9000, 0), 0, 'a long gap: only now');
});

test('time on target: of the seconds with one, over the last three seconds', () => {
  const o = new OnTarget();
  for (const w of [200, 200, 200]) o.tick(w, 0);
  assert.deepEqual([o.on, o.aimed], [0, 0], 'no target, nothing counted');
  for (const w of [200, 200, 200]) o.tick(w, 205);
  for (const w of [260, 0]) o.tick(w, 205); // (200 + 200 + 260) / 3 is 15 W over, more than 5%
  assert.deepEqual([o.on, o.aimed], [3, 5]);
  const again = new OnTarget(3, 5);
  again.tick(153, 160);
  assert.deepEqual([again.on, again.aimed], [4, 6], 'carried on after a reload; 7 W under 160 is on it');
});

test('a ride in the numbers of the overview: time in each power and heart rate zone', () => {
  // [t, power, cadence, hr, v, d, lat, lon, ele]: 10 s easy, 10 s at FTP, 5 s flat out.
  const samples = [...Array(10).fill(100), ...Array(10).fill(250), ...Array(5).fill(500)].map((w, i) => [i, w, 90, i < 5 ? 0 : 120 + i * 2, 9, 100 + i * 9, null, null, 0]);
  const s = sumOf(samples, stats(samples, 250), { ftp: 250, maxhr: 200, on: 12, aimed: 20 });
  assert.deepEqual(s.zones, [10, 0, 0, 10, 0, 0, 5]);
  assert.deepEqual(s.hrzones, [0, 5, 10, 5, 0], 'from 60% of 200: zone 2 is 120 to 140; none without a heart rate');
  assert.deepEqual([s.secs, s.dist, s.power, s.on, s.aimed], [25, 216, 240, 12, 20]);
  const t = sumOf(samples, stats(samples, 250), { ftp: 250, maxhr: 200, lthr: 160 });
  assert.deepEqual(t.hrzones, [0, 7, 4, 4, 5], 'of the threshold heart rate, when it is known');
  // Of one who gave neither, none: the group hears no guess of a maximum.
  assert.deepEqual(sumOf(samples, stats(samples, 250), { ftp: 250, maxhr: 0 }).hrzones, [0, 0, 0, 0, 0]);
  assert.deepEqual(sumOf(samples, stats(samples, 250), { ftp: 250, maxhr: 0, lthr: 160 }).hrzones, [0, 7, 4, 4, 5], 'a threshold alone will do');
  assert.equal(sumOf(samples, stats(samples, 250), { ftp: 250, hzones: [40, 41, 42, 43] }).hrzones[4], 20, 'or zones of one’s own');
  // Above FTP leaning on MAP as the targets do: 335 W of 265 W and a best minute of 400 W is zone 5.
  const vo2 = Array(20).fill(335).map((w, i) => [i, w, 90, 0, 10, i * 10, null, null, 0]);
  assert.deepEqual(sumOf(vo2, stats(vo2, 265), { ftp: 265, map: 400, maxhr: 200 }).zones, [0, 0, 0, 0, 20, 0, 0]);
});

test('the overview as a file for a spreadsheet: quoted, and never a formula', () => {
  const labels = { name: 'Naam', secs: 'Tijd (s)', km: 'km', power: 'Gem. W', np: 'NP', ftp: 'FTP', pct: '% FTP', hr: 'Hartslag', maxhr: 'Max', on: 'Op doel (s)', aimed: 'Met doel (s)', zone: 'Zone', hrzone: 'Hartslagzone' };
  const one = { name: 'Jaap', secs: 600, dist: 5123, power: 200, np: 210, ftp: 250, hr: 140, maxhr: 190, on: 300, aimed: 400, zones: [1, 2, 3, 4, 5, 6, 7], hrzones: [1, 2, 3, 4, 5] };
  const text = csv([one, { ...one, name: '=1+1, "ja"' }], labels);
  const lines = text.split('\r\n');
  assert.equal(lines.length, 4, 'a head, two riders, and the end of the last line');
  assert.equal(lines[0].split(',').length, 23);
  assert.equal(lines[1], 'Jaap,600,5.12,200,210,250,84,140,190,300,400,1,2,3,4,5,6,7,1,2,3,4,5');
  assert.ok(lines[2].startsWith(`"'=1+1, ""ja""",600,`), lines[2]);
  // A maximum not given is no number.
  assert.equal(csv([{ ...one, maxhr: 0 }], labels).split('\r\n')[1], 'Jaap,600,5.12,200,210,250,84,140,,300,400,1,2,3,4,5,6,7,1,2,3,4,5');
  // What the coach's device kept besides, in columns after them; empty where it has none.
  const more = csv([one], labels, [['Interval 1 (W)', x => x.power + 30], ['Interval 2 (W)', () => null]]).split('\r\n');
  assert.ok(more[0].endsWith(',Hartslagzone 5,Interval 1 (W),Interval 2 (W)') && more[1].endsWith(',5,230,'), more.join());
});

test('who leads, and why that changed', () => {
  const room = (coach, host, riders, follows = '') => ({ coach, host, follows, riders: riders.map(([id, on]) => ({ id, on })) });
  assert.equal(leaderOf(room('', 'h', [])), 'h');
  assert.equal(leaderOf(room('c', 'h', [])), 'c');
  assert.equal(leaderOf(room('c', 'h', [], 'ABCD')), '', 'riding along: their coach leads');
  const both = [['s', true], ['j', true]];
  assert.equal(leadChange(null, room('s', 's', both)), null, 'the first state says nothing');
  assert.equal(leadChange(room('s', 's', both), room('s', 'j', both)), null, 'the host changed, the coach still leads');
  assert.deepEqual(leadChange(room('s', 's', both), room('j', 's', both)), { who: 'j', was: 's', why: 'given' });
  assert.deepEqual(leadChange(room('s', 's', [['s', false], ['j', true]]), room('', 'j', [['s', false], ['j', true]])), { who: 'j', was: 's', why: 'away' });
  assert.deepEqual(leadChange(room('', 'j', [['s', false], ['j', true]]), room('s', 's', both)), { who: 's', was: 'j', why: 'back' });
  assert.deepEqual(leadChange(room('', 'j', [['j', true]]), room('n', 'n', [['n', true], ['j', true]])), { who: 'n', was: 'j', why: 'back' }, 'back in a new place');
  assert.deepEqual(leadChange(room('s', 's', both), room('', 'j', [['j', true]])), { who: 'j', was: 's', why: 'left' });
});
