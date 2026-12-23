// The wardrobe, in the settings and in the first questions: my own rider,
// turning (view/fitting.js), a man or a woman, and what it wears
// (engine/kit.js), each tap at once on the rider and on the others' screens;
// or all of it by chance, at one tap.
import { COLOURS, DESIGNS, hexOf, looksOf, surprise } from '../engine/kit.js';
import { net } from '../net.js';
import { myName } from '../session.js';
import { me } from '../store.js';
import { T, btn, choice, h } from '../ui.js';
import { fitting } from '../view/fitting.js';
import { shirt } from '../view/rider2d.js';
import { HAIRS, SKINS, lookFor } from '../view/rider3d.js';

// The names, in the order of COLOURS, DESIGNS and HAIRS.
export const COLOUR = () => [T('Blauw', 'Blue'), T('Oranje', 'Orange'), T('Groen', 'Green'), T('Roze', 'Pink'), T('Paars', 'Purple'), T('Petrol', 'Teal'), T('Rood', 'Red'),
  T('Bruin', 'Brown'), T('Wit', 'White'), T('Zwart', 'Black'), T('Geel', 'Yellow'), T('Lichtblauw', 'Light blue'), T('Marineblauw', 'Navy'), T('Grijs', 'Grey'),
  T('Limoen', 'Lime'), T('Wijnrood', 'Wine red'), T('Lichtroze', 'Light pink'), T('Mint', 'Mint')];
export const DESIGN = () => [T('Effen', 'Plain'), T('Band', 'Band'), T('Ringen', 'Hoops'), T('Zijkanten', 'Sides'), T('Schouders', 'Shoulders'), T('Twee helften', 'Two halves'),
  T('Baan', 'Stripe'), T('Sjerp', 'Sash'), T('Punt', 'Chevron'), T('Borstvlak', 'Chest panel'), T('Strepen', 'Stripes'), T('Stippen', 'Dots'), T('Verloop', 'Fade')];
const HAIR = () => [T('Zwart', 'Black'), T('Donkerbruin', 'Dark brown'), T('Bruin', 'Brown'), T('Lichtbruin', 'Light brown'),
  T('Donkerblond', 'Dark blond'), T('Blond', 'Blond'), T('Rood', 'Red'), T('Grijs', 'Grey')];

// One of several, as a row of rounds to tap: which is i, its name named[i].
const rounds = (label, colours, named, i, pick) => h('div', { class: 'field tall' }, h('b', {}, label),
  h('div', { class: 'jerseys', role: 'radiogroup', 'aria-label': label }, colours.map((c, k) =>
    h('button', { type: 'button', role: 'radio', 'aria-checked': String(i === k), 'aria-label': named[k], title: named[k], style: { '--c': c }, onclick: () => pick(k) }))));

// A design as a small jersey in my own two colours.
function sample(name, main, second) {
  const px = 44, k = Math.min(3, devicePixelRatio || 1), c = h('canvas', { width: px * k, height: px * k, 'aria-hidden': 'true' });
  shirt(c.getContext('2d'), c.width, c.height, name, main, second);
  return c;
}

// first: in the first questions, where what to wear opens at a tap. →
// {view(set), show(), stop()}: its elements, drawn anew after each choice,
// which set(patch of me) keeps; the rider stays the same one, turning on.
// show: the rider alone anew, after another name, whose look it may have.
// stop: the sheet is closed.
export function wardrobe({ first = false } = {}) {
  const fit = fitting();
  let part = 'jersey', open = !first;
  const mine = () => ({ who: myName(), color: hexOf(me.color), ...looksOf(me) }), show = () => fit.show(mine());
  return {
    fit,
    show,
    stop: fit.stop,
    view(set) {
      const { wear, design, skin, hair, cut } = lookFor(mine());
      const kit = patch => set({ kit: { ...me.kit, ...patch } }), again = p => { part = p; set({}); };
      const colour = (label, k, on) => rounds(label, COLOURS, COLOUR(), COLOURS.indexOf(wear[on]), i => kit({ [k]: i + 1 }));
      const colours = T('Kleur', 'Colour');
      const parts = {
        jersey: () => [h('div', { class: 'field tall' }, h('b', {}, T('Ontwerp', 'Design')),
          h('div', { class: 'designs', role: 'radiogroup', 'aria-label': T('Ontwerp', 'Design') },
          DESIGNS.map((name, i) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(i === design), 'aria-label': DESIGN()[i], title: DESIGN()[i],
            onclick: () => kit({ design: i + 1 }) }, sample(name, wear.jersey, wear.accent))))),
        rounds(colours, COLOURS, COLOUR(), me.color, i => set({ color: i })), colour(T('Tweede kleur', 'Second colour'), 'second', 'accent')],
        shorts: () => colour(colours, 'shorts', 'shorts'),
        helmet: () => colour(colours, 'helmet', 'helmet'),
        socks: () => [choice(T('Hoe hoog', 'How high'), [[1, T('Kort', 'Short')], [2, T('Lang', 'Long')]], cut[1] > 0.65 ? 1 : 2, v => kit({ high: v })),
          colour(colours, 'socks', 'socks')],
        bike: () => colour(colours, 'bike', 'frame'),
        body: () => [rounds(T('Huid', 'Skin'), SKINS, SKINS.map((_, k) => T(`Huid ${k + 1}`, `Skin ${k + 1}`)), skin - 1, k => set({ skin: k + 1 })),
          rounds(T('Haar', 'Hair'), HAIRS, HAIR(), hair - 1, k => set({ hair: k + 1 }))],
      };
      const taken = () => (net.room?.riders || []).filter(r => r.id !== net.you).map(r => r.color);
      const chance = () => { const { color, kit: worn } = surprise([...taken(), me.color]); set({ color, kit: { ...me.kit, ...worn } }); };
      return h('div', { class: 'wardrobe' + (open ? ' open' : '') },
        h('div', { class: 'fit-box' }, show(),
          h('div', { class: 'fit-row' }, choice(T('Je renner', 'Your rider'), [[false, T('Man', 'Man')], [true, T('Vrouw', 'Woman')]], !!me.woman, v => set({ woman: v })),
            btn(T('Verras me', 'Surprise me'), chance, { ic: 'dice' }))),
        h('div', { class: 'closet' }, open ? [h('div', { class: 'thirds' }, choice(T('Wat je draagt', 'What you wear'),
          [['jersey', T('Trui', 'Jersey')], ['shorts', T('Broek', 'Shorts')], ['helmet', T('Helm', 'Helmet')],
            ['socks', T('Sokken', 'Socks')], ['bike', T('Fiets', 'Bike')], ['body', T('Huid, haar', 'Skin, hair')]], part, again)), parts[part]()]
          : btn(T('Kies zelf wat je draagt', 'Choose what you wear'), () => { open = true; set({}); }, { ic: 'edit', cls: 'wide' })));
    },
  };
}
