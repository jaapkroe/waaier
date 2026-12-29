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
export const COLOUR = () => [T('Blauw', 'Blue', 'Blau', 'Bleu'),
  T('Oranje', 'Orange', 'Orange', 'Orange'), T('Groen', 'Green', 'Grün', 'Vert'), T('Roze', 'Pink', 'Rosa', 'Rose'),
    T('Paars', 'Purple', 'Lila', 'Violet'), T('Petrol', 'Teal', 'Petrol', 'Bleu pétrole'), T('Rood', 'Red', 'Rot', 'Rouge'),
  T('Bruin', 'Brown', 'Braun', 'Marron'),
    T('Wit', 'White', 'Weiß', 'Blanc'), T('Zwart', 'Black', 'Schwarz', 'Noir'),
      T('Geel', 'Yellow', 'Gelb', 'Jaune'), T('Lichtblauw', 'Light blue', 'Hellblau', 'Bleu clair'), T('Marineblauw', 'Navy', 'Marineblau', 'Bleu marine'),
        T('Grijs', 'Grey', 'Grau', 'Gris'),
  T('Limoen', 'Lime', 'Limette', 'Citron vert'), T('Wijnrood', 'Wine red', 'Weinrot', 'Bordeaux'), T('Lichtroze', 'Light pink', 'Hellrosa', 'Rose clair'),
    T('Mint', 'Mint', 'Mint', 'Menthe')];
export const DESIGN = () => [T('Effen', 'Plain', 'Einfarbig', 'Uni'),
  T('Band', 'Band', 'Band', 'Bande'), T('Ringen', 'Hoops', 'Ringe', 'Anneaux'), T('Zijkanten', 'Sides', 'Seiten', 'Côtés'),
    T('Schouders', 'Shoulders', 'Schultern', 'Épaules'), T('Twee helften', 'Two halves', 'Zwei Hälften', 'Deux moitiés'),
  T('Baan', 'Stripe', 'Bahn', 'Rayure'),
    T('Sjerp', 'Sash', 'Schärpe', 'Écharpe'), T('Punt', 'Chevron', 'Winkel', 'Chevron'),
      T('Borstvlak', 'Chest panel', 'Brustfeld', 'Plastron'), T('Strepen', 'Stripes', 'Streifen', 'Rayures'), T('Stippen', 'Dots', 'Punkte', 'Pois'),
        T('Verloop', 'Fade', 'Verlauf', 'Dégradé')];
const HAIR = () => [T('Zwart', 'Black', 'Schwarz', 'Noir'), T('Donkerbruin', 'Dark brown', 'Dunkelbraun', 'Brun foncé'),
  T('Bruin', 'Brown', 'Braun', 'Marron'), T('Lichtbruin', 'Light brown', 'Hellbraun', 'Châtain clair'),
  T('Donkerblond', 'Dark blond', 'Dunkelblond', 'Blond foncé'), T('Blond', 'Blond', 'Blond', 'Blond'), T('Rood', 'Red', 'Rot', 'Rouge'),
    T('Grijs', 'Grey', 'Grau', 'Gris')];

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
      const colours = T('Kleur', 'Colour', 'Farbe', 'Couleur');
      const parts = {
        jersey: () => [h('div', { class: 'field tall' }, h('b', {}, T('Ontwerp', 'Design', 'Muster', 'Motif')),
          h('div', { class: 'designs', role: 'radiogroup', 'aria-label': T('Ontwerp', 'Design', 'Muster', 'Motif') },
          DESIGNS.map((name, i) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(i === design), 'aria-label': DESIGN()[i], title: DESIGN()[i],
            onclick: () => kit({ design: i + 1 }) }, sample(name, wear.jersey, wear.accent))))),
        rounds(colours, COLOURS, COLOUR(), me.color, i => set({ color: i })), colour(T('Tweede kleur', 'Second colour', 'Zweite Farbe', 'Deuxième couleur'),
          'second', 'accent')],
        shorts: () => colour(colours, 'shorts', 'shorts'),
        helmet: () => colour(colours, 'helmet', 'helmet'),
        socks: () => [choice(T('Hoe hoog', 'How high', 'Wie hoch', 'Hauteur'),
          [[1, T('Kort', 'Short', 'Kurz', 'Courtes')], [2, T('Lang', 'Long', 'Lang', 'Longues')]], cut[1] > 0.65 ? 1 : 2, v => kit({ high: v })),
          colour(colours, 'socks', 'socks')],
        bike: () => colour(colours, 'bike', 'frame'),
        body: () => [rounds(T('Huid', 'Skin', 'Haut', 'Peau'), SKINS, SKINS.map((_, k) => T(`Huid ${k + 1}`, `Skin ${k + 1}`, `Haut ${k + 1}`, `Peau ${k + 1}`)),
          skin - 1, k => set({ skin: k + 1 })),
          rounds(T('Haar', 'Hair', 'Haare', 'Cheveux'), HAIRS, HAIR(), hair - 1, k => set({ hair: k + 1 }))],
      };
      const taken = () => (net.room?.riders || []).filter(r => r.id !== net.you).map(r => r.color);
      const chance = () => { const { color, kit: worn } = surprise([...taken(), me.color]); set({ color, kit: { ...me.kit, ...worn } }); };
      return h('div', { class: 'wardrobe' + (open ? ' open' : '') },
        h('div', { class: 'fit-box' }, show(),
          h('div', { class: 'fit-row' }, choice(T('Je renner', 'Your rider', 'Dein Fahrer', 'Ton cycliste'),
            [[false, T('Man', 'Man', 'Mann', 'Homme')], [true, T('Vrouw', 'Woman', 'Frau', 'Femme')]], !!me.woman, v => set({ woman: v })),
            btn(T('Verras me', 'Surprise me', 'Überrasch mich', 'Surprends-moi'), chance, { ic: 'dice' }))),
        h('div', { class: 'closet' }, open ? [h('div', { class: 'thirds' }, choice(T('Wat je draagt', 'What you wear', 'Was du trägst', 'Ce que tu portes'),
          [['jersey', T('Trui', 'Jersey', 'Trikot', 'Maillot')], ['shorts', T('Broek', 'Shorts', 'Hose', 'Cuissard')], ['helmet', T('Helm', 'Helmet', 'Helm', 'Casque')],
            ['socks', T('Sokken', 'Socks', 'Socken', 'Chaussettes')],
              ['bike', T('Fiets', 'Bike', 'Rad', 'Vélo')], ['body', T('Huid, haar', 'Skin, hair', 'Haut, Haare', 'Peau, cheveux')]], part, again)), parts[part]()]
          : btn(T('Kies zelf wat je draagt', 'Choose what you wear', 'Wähle selbst, was du trägst', 'Choisis ce que tu portes'),
          () => { open = true; set({}); }, { ic: 'edit', cls: 'wide' })));
    },
  };
}
