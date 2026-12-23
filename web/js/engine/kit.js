// What a rider wears, as small numbers: chosen in the wardrobe
// (screens/wardrobe.js), kept with the rider's own settings, sent to the
// group with the profile (server/room.go checks them) and worn in every
// picture (view/rider3d.js, view/world.js); and the colours the riders of a
// group are told apart by. No DOM.

// What cloth and paint come in, named in screens/wardrobe.js. A number of
// it is kept and sent: a new colour goes at the end, and server/room.go has
// how many there are.
export const COLOURS = ['#1f6feb', '#f08a24', '#1e9e6a', '#d6408a', '#7a4fd0', '#0f93a3', '#d9372c', '#8a5a2b', '#f4f4f2', '#2b2f34', '#f2c230', '#8fd3e8',
  '#1d2a44', '#98a1aa', '#b4d92a', '#7b1e3a', '#f8a5bd', '#5fdcae'];
const [BLUE, , , , , , , BROWN, WHITE, BLACK, , , NAVY, GREY, , WINE, ROSE] = COLOURS.map((_, i) => i);
export const hexOf = color => COLOURS[color] || COLOURS[BLUE];

// The jerseys' designs, each of a second colour on the first: none, a band,
// hoops, sides, a yoke, a lower half, a stripe, a sash, a chevron, a panel
// on the chest, stripes, dots, and bands from the one colour to the other.
// A rider who chose none has one of the first NAMED, by their name.
export const DESIGNS = ['plain', 'band', 'hoops', 'sides', 'yoke', 'halves', 'stripe', 'sash', 'chevron', 'panel', 'stripes', 'dots', 'fade'];
export const NAMED = 9;

// A kit's numbers, and how many there are of each: the design, its second
// colour, the colour of the shorts, the helmet and the socks, how high the
// socks are (1 short, 2 long) and the bike's colour; from 1, 0 or left out
// as the rider's name has it (lookOf in view/rider3d.js), or in place of
// the name its seed: a number drawn once for a rider (store.js), so that a
// name typed later changes nothing. The jersey's own colour is the rider's
// (`color`, from 0).
export const CHOICES = { design: DESIGNS.length, second: COLOURS.length, shorts: COLOURS.length, helmet: COLOURS.length, socks: COLOURS.length, high: 2,
  bike: COLOURS.length, seed: 9999 };
// A kit from a file or from another's app: what is known of it.
export const kitOf = x => Object.fromEntries(Object.entries(CHOICES).filter(([k, n]) => Number.isInteger(x?.[k]) && x[k] >= 1 && x[k] <= n).map(([k]) => [k, x[k]]));
// How a rider looks, of its settings or its profile: what goes to the group and to the pictures.
export const looksOf = x => ({ woman: !!x?.woman, skin: x?.skin || 0, hair: x?.hair || 0, kit: kitOf(x?.kit) });

// ---------- colours ----------

export const rgb = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16) / 255);
// A colour as far toward white (t > 0) or black (t < 0).
export const toward = (c, t) => '#' + rgb(c).map(v => Math.round(255 * (t > 0 ? v + (1 - v) * t : v * (1 + t))).toString(16).padStart(2, '0')).join('');
// How far apart two colours look: their distance in Oklab, 1 from black to white.
const lab = s => {
  const [r, g, b] = rgb(s).map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  const [l, m, k] = [0.4122 * r + 0.5363 * g + 0.0515 * b, 0.2119 * r + 0.6807 * g + 0.1074 * b, 0.0883 * r + 0.2817 * g + 0.63 * b].map(Math.cbrt);
  return [0.2105 * l + 0.7936 * m - 0.0041 * k, 1.978 * l - 2.4286 * m + 0.4506 * k, 0.0259 * l + 0.7828 * m - 0.8087 * k];
};
export const gap = (a, b) => { const [p, q] = [lab(a), lab(b)]; return Math.hypot(...p.map((v, i) => v - q[i])); };

// The colours of a group's dots, tiles and lists, in the order it is in:
// each its jersey's, but one whose jersey looks like that of one before it
// (nearer than NEAR) has its own lighter or darker, so they are told apart.
// Only there: on the road each wears what it chose.
const NEAR = 0.09;
export function apart(colors) {
  const all = [], out = colors.map(c => {
    const own = hexOf(c);
    return all.every(o => gap(o, own) > NEAR) && all.push(own) ? own : null;
  });
  return out.map((x, i) => {
    if (x) return x;
    const tints = [0.45, -0.4, 0.68, -0.62, 0.25, -0.2].map(t => toward(hexOf(colors[i]), t)), room = c => Math.min(...all.map(o => gap(o, c)));
    const best = tints.find(c => room(c) > NEAR) || tints.reduce((a, b) => (room(b) > room(a) ? b : a));
    all.push(best);
    return best;
  });
}
// ... of its riders, by their id, who only watches after all who ride, as no
// dot or place is theirs; kept while they are the same, as the ride asks every frame.
let last = {};
export function hues(riders) {
  const key = riders.map(r => `${r.id} ${r.color} ${!!r.watch}`).join();
  if (key !== last.key) {
    const all = [...riders].sort((a, b) => !!a.watch - !!b.watch), c = apart(all.map(r => r.color));
    last = { key, of: new Map(all.map((r, i) => [r.id, c[i]])) };
  }
  return last.of;
}

// ---------- a kit by chance ----------

// 0..1 over and over, the same each time for the same text.
export function seeded(text) {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ ch.codePointAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

// A kit that goes with a jersey of a colour, as riders dress: a second
// colour that stands out on it, dark shorts, or now and then the second
// colour's where it is no pale nor a skin's; the helmet, the socks and the
// bike white, black or of the jersey's two.
export function outfit(color, random = Math.random) {
  const pick = list => list[Math.floor(random() * list.length)], all = COLOURS.map((_, i) => i);
  const second = pick(all.filter(c => gap(COLOURS[c], hexOf(color)) > 0.22 && ![BROWN, ROSE, GREY].includes(c)));
  const own = [color, second].filter(c => ![BROWN, ROSE].includes(c));
  const bold = random() < 0.3 && lab(COLOURS[second])[0] < 0.62 ? second : pick([BLACK, BLACK, BLACK, NAVY]);
  const kit = { design: Math.floor(random() * DESIGNS.length), second, shorts: bold, helmet: pick([WHITE, BLACK, ...own, ...own]),
    socks: pick([WHITE, WHITE, BLACK, ...own]), high: Math.floor(random() * 2), bike: pick([BLACK, WHITE, GREY, ...own, WINE]) };
  return Object.fromEntries(Object.entries(kit).map(([k, v]) => [k, v + 1]));
}
// ... with a jersey too: none that is taken in the group, while there are others.
export function surprise(taken = [], random = Math.random) {
  const free = COLOURS.map((_, i) => i).filter(i => !taken.includes(i)), color = free[Math.floor(random() * free.length)] ?? 0;
  return { color, kit: outfit(color, random) };
}
