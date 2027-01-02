// A number to change: − and +, typed after a tap, or swiped sideways.
import { T, btn, fill, h, note } from './ui.js';

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

// get() and set(v) are the number; show(v) gives [text, smaller text].
// free: this number may also be 0, for none; it then starts from `free`.
// next(v, dir): the next one, when that is not simply v + step. text(v) is
// what the typing starts with, mask(text) tidies it on the way, read(text)
// makes it a number; inputmode: 'decimal' for a keyboard with a comma.
// named: the label shows inside.
export function dial({ label, get, set, lo, hi, step = 1, px = 8, free = 0, named = true, show, next, text = v => String(Math.round(v)), mask,
  read = s => parseFloat(s.replace(',', '.')), inputmode = 'numeric' }) {
  const el = h('div', { class: 'dial', role: 'group', 'aria-label': label });
  // What − and + passed, so that the other one goes back the same way.
  let trail = [];
  const num = h('button', { type: 'button', class: 'num', title: T('Tik om te typen, of veeg opzij', 'Tap to type, or swipe sideways',
    'Tippe zum Eingeben oder wische zur Seite', 'Touche pour saisir, ou glisse sur le côté') });
  const draw = () => {
    const v = get();
    const [main, sub] = show(v);
    num.setAttribute('aria-label', `${label} ${main}`);
    // None of it yet: plain words, not a number to read.
    num.classList.toggle('none', !!free && !v);
    fill(num, named && h('small', {}, label), h('b', {}, main), sub && h('span', { class: 'own' }, sub));
  };
  const put = v => { if (v !== get()) set(v); draw(); };

  const by = (v, dir, n) => {
    if (free && !v) return free;
    if (free && (v + dir * step < lo || v + dir * step > hi)) return 0;
    for (; n > 0; n--) v = next ? next(v, dir) : v + dir * step;
    return clamp(v, lo, hi);
  };
  const press = (dir, n) => {
    if (trail.length && trail.at(-1).dir === -dir) { put(trail.pop().v); return; }
    const v = get();
    const to = by(v, dir, n);
    if (to !== v) trail.push({ v, dir });
    put(to);
  };
  // Held, it runs on, and faster after a while.
  const key = (dir, ic, word) => {
    let timer = 0;
    let held = 0;
    const stop = () => clearTimeout(timer);
    const run = () => { if (!b.isConnected) return; held++; press(dir, held > 12 ? 5 : 1); timer = setTimeout(run, 110); };
    const b = btn(`${label}: ${word}`, () => { if (!held) press(dir, 1); held = 0; }, { ic, bare: true, oncontextmenu: e => e.preventDefault(),
      onpointerdown: () => { held = 0; stop(); timer = setTimeout(run, 450); }, onpointerup: stop, onpointercancel: stop, onpointerleave: stop });
    return b;
  };

  // Sideways over the number. Up and down still scrolls the page.
  let drag = null;
  let dragged = false;
  num.addEventListener('pointerdown', e => { drag = { x: e.clientX, v: get() || free || lo, on: false }; dragged = false; });
  num.addEventListener('pointermove', e => {
    if (!drag) return;
    const dx = e.clientX - drag.x;
    if (!drag.on) {
      if (Math.abs(dx) < 8) return;
      drag = { ...drag, x: e.clientX, on: true };
      dragged = true;
      trail = [];
      num.setPointerCapture(e.pointerId);
      el.classList.add('drag');
      return;
    }
    let v = drag.v;
    for (let n = Math.round(Math.abs(dx) / px); n > 0; n--) v = next ? next(v, Math.sign(dx)) : v + Math.sign(dx) * step;
    put(clamp(v, lo, hi));
  });
  for (const end of ['pointerup', 'pointercancel']) num.addEventListener(end, () => { drag = null; el.classList.remove('drag'); });

  num.addEventListener('click', () => {
    if (dragged) { dragged = false; return; }
    const was = get() ? text(get()) : '';
    const input = h('input', { value: was, inputmode, autocomplete: 'off', enterkeyhint: 'done', 'aria-label': label, placeholder: free ? T('vrij', 'any',
      'frei', 'libre') : '' });
    const box = h('label', { class: 'num' }, named && h('small', {}, label), input);
    let open = true;
    const close = keep => {
      if (!open) return;
      open = false;
      const v = input.value.trim() ? read(input.value) : free ? 0 : NaN;
      if (box.isConnected) box.replaceWith(num);
      if (!keep || input.value === was || Number.isNaN(v)) return;
      trail = [];
      put(free && !v ? 0 : clamp(v, lo, hi));
      // Another number than was typed: say why.
      if (!(free && !v) && v !== clamp(v, lo, hi)) note(T(`Dit gaat van ${text(lo)} tot ${text(hi)}.`, `This goes from ${text(lo)} to ${text(hi)}.`,
        `Das geht von ${text(lo)} bis ${text(hi)}.`, `Cela va de ${text(lo)} à ${text(hi)}.`));
    };
    if (mask) input.addEventListener('input', () => { input.value = mask(input.value); });
    input.addEventListener('blur', () => close(true));
    input.addEventListener('keydown', e => {
      if (e.key !== 'Enter' && e.key !== 'Escape') return;
      e.preventDefault(); // Escape would close the sheet
      e.stopPropagation();
      close(e.key === 'Enter');
      num.focus();
    });
    num.replaceWith(box);
    input.focus();
    input.select();
  });

  draw();
  el.append(key(-1, 'minus', T('minder', 'less', 'weniger', 'moins')), num, key(1, 'plus', T('meer', 'more', 'mehr', 'plus')));
  el.update = draw; // when what get() gives changed elsewhere
  return el;
}
