// What my last rides say of me: the numbers of engine/numbers.js, and how my heart usually beats (engine/stamina.js). Worked out on this
// device; fetched after the home page. Of each ride a gist is kept, so that only a new one is read again.
import { LAST, gist, numbers } from './engine/numbers.js';
import { ownLine } from './engine/stamina.js';
import { me, rides, store } from './store.js';

// {mine: the numbers or null, beat: the threshold heart rate my rides speak for, 0 without or when I do not tell}. ftp: () => the FTP once
// the numbers are known, as the beat goes by it.
export async function learn(ftp) {
  const had = new Map((store.get('gists') || []).map(g => [g.t, g])), own = [], read = [];
  for (const id of (await rides.ids()).sort((a, b) => b - a)) {
    if (own.filter(g => !g.demo).length === LAST) break;
    // One of the demo trainer is nobody's: known as such, and left out.
    if (!had.has(id)) { const r = await rides.get(id); if (r) { had.set(id, r.meta?.demo ? { t: id, demo: true } : gist(id, r.samples)); read.push(r); } }
    if (had.has(id)) own.push(had.get(id));
  }
  store.set('gists', own.length ? own : undefined);
  const real = own.filter(g => !g.demo);
  const mine = numbers(real, { maxhr: me.maxhr, lthr: me.lthr || me.hzones?.[3] });
  if (!me.tells) return { mine, beat: 0 };
  const full = await Promise.all(real.map(async g => read.find(r => r.id === g.t) || rides.get(g.t)));
  return { mine, beat: ownLine(full.filter(Boolean).map(r => r.samples.map(x => [x[1], x[3]])), ftp(mine)) };
}
