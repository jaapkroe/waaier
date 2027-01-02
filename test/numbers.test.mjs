// A rider's own numbers from their last rides (engine/numbers.js).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FEWEST, LAST, gist, numbers } from '../web/js/engine/numbers.js';
import { usual } from '../web/js/engine/stamina.js';

// A ride of someone whose threshold heart rate is 170 and who rides these shares of an FTP of 250 on a usual day: 10 minutes easy, 20 at it.
const ride = (share, { hr = true, ftp = 250, secs = 1200 } = {}) => Array.from({ length: 600 + secs }, (_, i) => {
  const s = i < 600 ? 0.5 : share;
  return [i, ftp * s, 90, hr ? Math.round(usual(Math.min(1.05, s), 170)) : 0];
});
const gists = (shares, o) => shares.map((s, i) => gist(i * 864e5, ride(s, o)));

test('the gist of a ride: its best 20 and 5 minutes with the heart rate of them, its sprint, and a heart rate that was held', () => {
  const samples = ride(0.8);
  for (let i = 100; i < 105; i++) samples[i][1] = 800;
  for (let i = 300; i < 310; i++) samples[i][3] = 230; // a strap that slipped
  const g = gist(5, samples);
  assert.deepEqual(g.long, { w: 200, hr: Math.round(usual(0.8, 170)) });
  assert.equal(g.five, 200);
  assert.equal(g.sprint, 800);
  assert.equal(g.top, Math.round(usual(0.8, 170)));
  assert.deepEqual(gist(5, ride(0.8, { hr: false })).long, { w: 200, hr: 0 }, 'no heart rate measured');
  assert.equal(gist(5, samples.slice(0, 900)).long.w, 0, 'under 20 minutes');
});

test('the FTP comes out of rides that were none of them all out, and the harder ones tell more', () => {
  const easy = numbers(gists([0.6, 0.65, 0.7, 0.75, 0.7, 0.6]), { lthr: 170 });
  // A usual ride is a little under what one does on the day one goes for it.
  assert.ok(Math.abs(easy.ftp - 260) <= 3, `${easy.ftp}`);
  assert.equal(easy.hard, false);
  const hard = numbers(gists([0.6, 0.65, 0.7, 0.75, 0.7, 1]), { lthr: 170 });
  assert.ok(hard.hard && hard.give < easy.give, 'surer with one that was');
  // One strong day at a low heart rate moves it less than a hard one: the easy ride here stands for 300 W, the hard one for 250.
  const mix = [...gists([0.95, 0.95, 0.95, 0.95]), gist(9, ride(0.6, { ftp: 300 }).map(([t, w, c, b]) => [t, w, c, b]))];
  assert.ok(numbers(mix, { lthr: 170 }).ftp < 264);
});

test('never under what the best 20 minutes show, whatever the heart rate', () => {
  const all = gists([0.6, 0.6, 0.6, 0.6, 0.6]);
  all.push({ ...gist(9e9, ride(1.2)), long: { w: 300, hr: 168 } });
  assert.ok(numbers(all, { lthr: 170 }).ftp >= 285);
});

test('only the last rides count, and of too few with heart rate there is nothing to say', () => {
  assert.equal(numbers(gists(Array(FEWEST - 1).fill(0.8)), { lthr: 170 }).ftp, 0);
  assert.equal(numbers([...gists(Array(FEWEST - 1).fill(0.8)), ...gists([0.8, 0.8], { hr: false })], { lthr: 170 }).ftp, 0);
  assert.equal(numbers([]), null);
  const was = gists(Array(LAST).fill(0.8), { ftp: 150 }), now = gists(Array(LAST).fill(0.8)).map(g => ({ ...g, t: g.t + 1e12 }));
  assert.equal(numbers([...was, ...now], { lthr: 170 }).ftp, numbers(now, { lthr: 170 }).ftp, 'a year ago does not');
});

test('without a maximum or a threshold given there is no FTP, only the best powers and the highest heart rate', () => {
  const x = numbers(gists([0.7, 0.8, 0.9, 1, 0.8]));
  assert.deepEqual([x.ftp, x.sprint, x.five, x.top], [0, 250, 250, Math.round(usual(1, 170))]);
  const y = numbers(gists([0.7, 0.8, 0.9, 1, 0.8]), { maxhr: 189 });
  assert.ok(y.lthr === 170 && y.ftp > 245 && y.hard);
});

// The workouts go by the FTP, so a ride to one that is too low is an easy ride: the heart tells, and it does not sink with it.
test('who rides to an FTP that is too low comes out at their own', () => {
  assert.ok(numbers(gists(Array(20).fill(0.9 * 0.8)), { maxhr: 189 }).ftp > 250);
});
