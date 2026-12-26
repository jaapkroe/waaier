// What the ride's graph of the goals draws (screens/graphs.js, GoalGraph):
// what each goal asked, as [[from, to, x at from, x at to]] in seconds, and
// what was ridden of it, as runs of [second, x].

// A workout's, step by step: of(step) is what it asks, one number or [from, to]; 0 or none: nothing.
export function asked(w, of) {
  let t = 0;
  return w.steps.flatMap(step => {
    const from = t, x = of(step), [a, b] = Array.isArray(x) ? x : [x, x];
    t += step.s;
    return x ? [[from, t, a, b]] : [];
  });
}

// One set on the way: changes, [[second, x]] in the order they were made, each until the next, the last on to the end.
export const held = (changes, end) => changes.map(([t, x], i) => [t, changes[i + 1]?.[0] ?? end, x, x]).filter(([a, b, x]) => x && b > a);

// Of the ride's samples (recorder.js) column k from second `from` on, the average of each `every` s; broken where it was not measured, or 0 where zero does not count.
export function rode(samples, k, from, { every = 5, zero = false } = {}) {
  const runs = [];
  let last = -2;
  for (let i = Math.floor(from / every); i * every < samples.length; i++) {
    const part = samples.slice(i * every, (i + 1) * every).map(x => x[k]).filter(x => zero ? x >= 0 : x > 0);
    if (!part.length) continue;
    if (i !== last + 1) runs.push([]);
    runs.at(-1).push([(i + 0.5) * every, part.reduce((a, b) => a + b, 0) / part.length]);
    last = i;
  }
  return runs;
}

// How low and high its plot reaches: watts from nothing, with room for who rides over them, up to
// twice as high (of a workout that asks none, by the FTP); the cadence and the heart rate round
// what is asked, the heart's ceiling near the top.
const ROUND = { rpm: [25, 25], hr: [50, 15] };
export function reach(k, ask, runs = []) {
  const xs = ask.flatMap(([, , a, b]) => [a, b]), top = xs.length ? Math.max(...xs) : 1, low = Math.min(...xs);
  if (ROUND[k]) return [low - ROUND[k][0], top + ROUND[k][1]];
  const most = Math.max(0, ...runs.flat().map(([, x]) => x)) / top;
  return [0, top * 1.1 * Math.min(2, Math.max(1, Math.ceil((most / 1.1) * 10) / 10))];
}
