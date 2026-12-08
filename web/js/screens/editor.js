// Make a workout out of blocks: one step, or a few, ridden once or more.
import { blocksOf, expand, length, load, valid, zone } from '../engine/workout.js';
import { myFtp } from '../session.js';
import { T, ZONES, btn, fill, fmt, h, note, sheet } from '../ui.js';
import { bars } from './graphs.js';

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const round = (x, by) => Math.round(x / by) * by;
const KINDS = {
  warm: () => ({ n: 1, steps: [{ s: 600, p: [0.45, 0.75] }] }),
  block: () => ({ n: 1, steps: [{ s: 600, p: 0.75 }] }),
  interval: () => ({ n: 4, steps: [{ s: 180, p: 1.1 }, { s: 180, p: 0.5 }] }),
  cool: () => ({ n: 1, steps: [{ s: 300, p: [0.6, 0.4] }] }),
};
const isCool = b => b && b.n === 1 && b.steps.length === 1 && Array.isArray(b.steps[0].p) && b.steps[0].p[1] < b.steps[0].p[0];

// The next duration up or down: by 5 s, 15 s, 30 s, 1 or 5 minutes as it grows.
export function nextTime(s, dir) {
  const at = dir > 0 ? s : s - 1;
  const by = at < 60 ? 5 : at < 180 ? 15 : at < 600 ? 30 : at < 1800 ? 60 : 300;
  return clamp(dir > 0 ? Math.floor(s / by) * by + by : Math.ceil(s / by) * by - by, 5, 14400);
}

const share = p => (Array.isArray(p) ? `${fmt.pct(p[0])} ${T('naar', 'to')} ${fmt.pct(p[1])}` : fmt.pct(p));
const colour = p => ZONES[zone(Array.isArray(p) ? (p[0] + p[1]) / 2 : p)];

// workout: what to start from, or null. done(workout), or done(null) to
// delete it, when `old` says it is one's own already.
export function editor(workout, done, old = false) {
  const ftp = myFtp();
  const w = { name: workout?.name || T('Mijn training', 'My workout'), blocks: structuredClone(workout?.blocks || (workout ? blocksOf(workout.steps) : [KINDS.warm(), KINDS.interval(), KINDS.cool()])) };
  let open = workout ? -1 : 1;
  const more = new WeakSet(); // the steps that show cadence and heart rate
  const top = h('div', { class: 'edit-top' });
  const list = h('ol', { class: 'blocks' });

  // Above: the whole workout, with the open block standing out. A tap on the
  // picture opens the block under it.
  function overview() {
    const steps = expand(w.blocks);
    const owner = w.blocks.flatMap((b, i) => Array(b.n * b.steps.length).fill(i));
    const all = { steps };
    const peak = Math.max(...steps.map(s => Math.max(...[s.p].flat())));
    const graph = bars(all, { hot: open >= 0 ? i => owner[i] === open : null });
    graph.addEventListener('click', e => {
      const r = graph.getBoundingClientRect();
      let t = ((e.clientX - r.left) / r.width) * length(all);
      const i = steps.findIndex(s => (t -= s.s) < 0);
      if (i >= 0) { open = owner[i]; render(); list.children[open]?.scrollIntoView({ block: 'nearest' }); }
    });
    fill(top, graph, h('p', { class: 'hint' }, T(`${fmt.time(length(all))}, ${load(all)} TSS, voor jou tot ${Math.round(peak * ftp)} W`, `${fmt.time(length(all))}, ${load(all)} TSS, up to ${Math.round(peak * ftp)} W for you`)));
  }

  // − value +, that also runs on while held. It changes in place: nothing
  // moves under the finger.
  function dial(label, read, turn, touched) {
    const out = h('output', {});
    const show = () => fill(out, h('small', {}, label), read());
    const key = (dir, ic, word) => {
      let timer = 0;
      let held = false;
      const go = fast => { turn(dir, fast); show(); touched(); overview(); };
      const stop = () => clearTimeout(timer);
      const run = () => { if (!b.isConnected) return; held = true; go(true); timer = setTimeout(run, 110); };
      const b = btn(`${label}: ${word}`, () => { if (!held) go(false); held = false; }, { ic, bare: true, oncontextmenu: e => e.preventDefault(),
        onpointerdown: () => { held = false; stop(); timer = setTimeout(run, 450); }, onpointerup: stop, onpointercancel: stop, onpointerleave: stop });
      return b;
    };
    show();
    return h('div', { class: 'dial', role: 'group', 'aria-label': label }, key(-1, 'minus', T('minder', 'less')), out, key(1, 'plus', T('meer', 'more')));
  }

  const watts = p => [fmt.pct(p), h('span', { class: 'own' }, Math.round(p * ftp) + ' W')];
  // A tap is 1%, held it goes by 5%.
  const turned = (p, dir, fast) => clamp(fast ? round(p + dir * 0.05, 0.05) : round(p + dir * 0.01, 0.01), 0.3, 2);

  // Time and power; cadence and heart rate only when asked for.
  function stepRow(b, st, j, touched) {
    const ramp = Array.isArray(st.p);
    const extra = st.rpm || st.hr || more.has(st);
    return h('li', { class: 'edit-step' + (ramp ? ' ramp' : '') },
      dial(T('Duur', 'Time'), () => fmt.time(st.s), dir => { st.s = nextTime(st.s, dir); }, touched),
      ramp ? [0, 1].map(k => dial(k ? T('Tot', 'To') : T('Van', 'From'), () => watts(st.p[k]), (dir, fast) => { st.p[k] = turned(st.p[k], dir, fast); }, touched))
        : dial(T('Vermogen', 'Power'), () => watts(st.p), (dir, fast) => { st.p = turned(st.p, dir, fast); }, touched),
      extra && [
        dial(T('Trappen', 'Cadence'), () => (st.rpm ? st.rpm + ' rpm' : T('vrij', 'any')), dir => { const v = st.rpm ? st.rpm + dir * 5 : 90; if (v < 50 || v > 130) delete st.rpm; else st.rpm = v; }, touched),
        dial(T('Hartslag', 'Heart rate'), () => (st.hr ? T('tot ', 'to ') + fmt.pct(st.hr) : T('vrij', 'any')), dir => { const v = st.hr ? round(st.hr + dir * 0.05, 0.05) : 0.85; if (v < 0.59 || v > 1.001) delete st.hr; else st.hr = round(v, 0.01); }, touched)],
      (!extra || b.steps.length > 1) && h('div', { class: 'row' },
        !extra && btn(T('Trappen en hartslag', 'Cadence and heart rate'), () => { more.add(st); render(); }, { ic: 'plus', cls: 'quiet' }),
        b.steps.length > 1 && btn(T('Stap weg', 'Remove step'), () => { b.steps.splice(j, 1); render(); }, { ic: 'trash', bare: true, cls: 'quiet' })));
  }

  function blockRow(b, i) {
    const title = h('span', { class: 'grow' });
    const chip = h('i', { class: 'chip' });
    const name = () => {
      const line = s => T(`${fmt.time(s.s)} op ${share(s.p)}`, `${fmt.time(s.s)} at ${share(s.p)}`);
      fill(title, h('b', {}, (b.n > 1 ? `${b.n} × ` : '') + line(b.steps[0])), b.steps.length > 1 && h('small', {}, T('en ', 'and ') + b.steps.slice(1).map(line).join(', ')));
      chip.style.background = colour(b.steps[0].p);
    };
    name();
    const move = to => { w.blocks.splice(to, 0, ...w.blocks.splice(i, 1)); open = to; render(); };
    return h('li', { class: 'block' + (open === i ? ' open' : '') },
      h('button', { type: 'button', class: 'pick', 'aria-expanded': String(open === i), onclick: () => { open = open === i ? -1 : i; render(); } }, chip, title, h('em', {}, open === i ? T('Klaar', 'Done') : T('Wijzig', 'Change'))),
      open === i && h('div', { class: 'block-edit' },
        dial(T('Herhaal', 'Repeat'), () => b.n + '×', dir => { b.n = clamp(b.n + dir, 1, 30); }, name),
        h('ol', { class: 'edit-steps' }, b.steps.map((s, j) => stepRow(b, s, j, name))),
        h('div', { class: 'row' },
          b.steps.length < 4 && btn(T('Stap erbij', 'Add a step'), () => { b.steps.push({ s: 120, p: 0.55 }); render(); }, { ic: 'plus' }),
          i > 0 && btn(T('Eerder', 'Earlier'), () => move(i - 1)),
          i < w.blocks.length - 1 && btn(T('Later', 'Later'), () => move(i + 1)),
          btn(T('Kopie', 'Copy'), () => { w.blocks.splice(i + 1, 0, structuredClone(b)); open = i + 1; render(); }),
          w.blocks.length > 1 && btn(T('Blok weg', 'Remove block'), () => { w.blocks.splice(i, 1); open = -1; render(); }, { cls: 'danger' }))));
  }

  function render() { overview(); fill(list, w.blocks.map(blockRow)); }

  // Before the cool-down, when there is one: that stays last.
  const add = kind => {
    const end = kind === 'warm' ? 0 : kind !== 'cool' && isCool(w.blocks.at(-1)) ? w.blocks.length - 1 : w.blocks.length;
    w.blocks.splice(end, 0, KINDS[kind]());
    open = end;
    render();
    list.children[open].scrollIntoView({ block: 'center' });
  };

  sheet(old ? T('Training aanpassen', 'Edit workout') : T('Training maken', 'Make a workout'), (_, close) => {
    const name = h('input', { class: 'text', value: w.name, maxlength: 40, 'aria-label': T('Naam', 'Name'), oninput: () => { w.name = name.value; } });
    const save = () => {
      const out = { name: w.name.trim() || T('Mijn training', 'My workout'), blocks: w.blocks, steps: expand(w.blocks) };
      if (!valid(out)) { note(T('Te lang: een training heeft hooguit 300 stappen.', 'Too long: a workout has at most 300 steps.'), { kind: 'bad' }); return; }
      close();
      done(out);
    };
    render();
    return [
      h('label', { class: 'field' }, h('b', {}, T('Naam', 'Name')), name),
      top, list,
      h('p', { class: 'hint' }, T('De percentages zijn van ieders eigen FTP. Houd − of + ingedrukt om sneller te gaan.', 'The percentages are of each rider’s own FTP. Hold − or + to go faster.')),
      h('div', { class: 'adds', role: 'group', 'aria-label': T('Toevoegen', 'Add') }, [['warm', T('Warming-up', 'Warm-up')], ['block', T('Blok', 'Block')], ['interval', T('Interval', 'Intervals')], ['cool', T('Uitrijden', 'Cool-down')]].map(([k, text]) => btn(text, () => add(k), { ic: 'plus' }))),
      btn(T('Bewaar training', 'Save workout'), save, { cls: 'go wide big' }),
      old && btn(T('Verwijder training', 'Delete workout'), () => { if (confirm(T('Deze training verwijderen?', 'Delete this workout?'))) { close(); done(null); } }, { cls: 'wide danger' }),
    ];
  });
}
