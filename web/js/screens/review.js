// The dashboard at #review, for who makes the app (docs/world3d.md, "Checking
// it"): every sound, every object of the 3D world and every texture, to
// hear and to see from all sides, and to say of each whether it is good. What
// there is comes from the app's own tables (engine/sounds.js, view/exhibits.js,
// view/swatches.js), under the names it has there. What one says of them stays
// on this device, to copy as text.
import { LIKE } from '../engine/countries.js';
import { LANDS, OWN, REGIONS } from '../engine/looks.js';
import { WILD, styleOf } from '../engine/places.js';
import { SEASONS, TIMES, WEATHERS } from '../engine/sky.js';
import { CALLS, CUES, NEAR, TYRE, ambience } from '../engine/sounds.js';
import { cue, ride, surround, surroundings, volume } from '../sound.js';
import { store } from '../store.js';
import { T, btn, choice, fill, h, icon, landNames, lang, note, sheet } from '../ui.js';
import { detail3d } from '../view/choice3d.js';
import { exhibits } from '../view/exhibits.js';
import { Stage } from '../view/stage.js';
import { Swatches, swatches } from '../view/swatches.js';

const MANY = 5;                      // so many of one beside each other
const KMH = [10, 25, 40, 60];        // the speeds one hears the surroundings at
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// The parts, each with its groups; a group of a new table shows under its own name.
const PARTS = () => [['objects', T('Objecten', 'Objects', 'Objekte', 'Objets')], ['textures', T('Texturen', 'Textures', 'Texturen', 'Textures')], ['sounds', T('Geluiden',
  'Sounds', 'Geräusche', 'Sons')]];
const NAMES = () => ({
  trees: T('Bomen', 'Trees', 'Bäume', 'Arbres'), plants: T('Planten en gewassen', 'Plants and crops', 'Pflanzen und Feldfrüchte', 'Plantes et cultures'),
    life: T('Dieren, mensen en voertuigen', 'Animals, people and vehicles', 'Tiere, Menschen und Fahrzeuge', 'Animaux, gens et véhicules'),
  street: T('Langs de weg', 'Beside the road', 'Am Straßenrand', 'Au bord de la route'), lines: T('Hagen, muren en draden', 'Hedges, walls and wires',
    'Hecken, Mauern und Leitungen', 'Haies, murs et fils'), houses: T('Huizen en gebouwen', 'Houses and buildings', 'Häuser und Gebäude', 'Maisons et bâtiments'),
  roofs: T('Daken', 'Roofs', 'Dächer', 'Toits'), landmarks: T('Bekende plekken', 'Landmarks', 'Bekannte Orte', 'Lieux connus'), signs: T('Borden', 'Signs', 'Schilder',
    'Panneaux'), openings: T('Ramen en deuren', 'Windows and doors', 'Fenster und Türen', 'Fenêtres et portes'),
  stuffs: T('Wat kleine dingen van gemaakt zijn', 'What small things are made of', 'Woraus Kleines gemacht ist', 'La matière des petites choses'),
    riders: T('Renners: tenue en houding', 'Riders: kit and stance', 'Fahrer: Trikot und Haltung', 'Coureurs : tenue et position'),
  wide: T('Slijtage en wolken: elke kleur een masker', 'Wear and clouds: each colour a mask', 'Abnutzung und Wolken: jede Farbe eine Maske',
    'Usure et nuages : chaque couleur est un masque'),
  ground: T('Grond en wegen', 'Ground and roads', 'Boden und Straßen', 'Sol et routes'), sheets: T('Bladeren, schors en planten', 'Leaves, bark and plants',
    'Blätter, Rinde und Pflanzen', 'Feuilles, écorce et plantes'),
  fronts: T('Muren en daken', 'Walls and roofs', 'Wände und Dächer', 'Murs et toits'), kit: T('Renners', 'Riders', 'Fahrer', 'Coureurs'),
  cues: T('Signalen', 'Signals', 'Signale', 'Signaux'), calls: T('Wat nu en dan klinkt langs de weg', 'What calls beside the road now and then',
    'Was ab und zu am Straßenrand ruft', 'Ce qui se fait entendre parfois au bord de la route'),
  around: T('Omgeving: klinkt door', 'Surroundings: sound on and on', 'Umgebung: klingt weiter', 'Alentours : en continu'),
});
const SKY = () => ({ spring: T('lente', 'spring', 'Frühling', 'printemps'), summer: T('zomer', 'summer', 'Sommer', 'été'), autumn: T('herfst', 'autumn', 'Herbst', 'automne'),
  winter: T('winter', 'winter', 'Winter', 'hiver'),
  morning: T('ochtend', 'morning', 'Morgen', 'matin'), day: T('overdag', 'day', 'Tag', 'journée'), evening: T('avond', 'evening', 'Abend', 'soir'),
  clear: T('helder', 'clear', 'klar', 'dégagé'), clouds: T('wolken', 'clouds', 'Wolken', 'nuages'), fog: T('mist', 'fog', 'Nebel', 'brouillard'), rain: T('regen', 'rain',
    'Regen', 'pluie') });
const MARKS = () => [['good', T('Goed', 'Good', 'Gut', 'Bien'), 'check'], ['change', T('Moet anders', 'Needs work', 'Zu ändern', 'À revoir'), 'edit']];

// ---------- the sounds ----------

// The layers of the surroundings (ambience's levels), the tyres on each surface, and what stands near and sounds on and on.
const layers = Object.keys(ambience()).filter(k => !/Hz$|^rough$|^stones$|^tyre$/.test(k));
const sounds = () => [...Object.keys(CUES).map(name => ({ group: 'cues', name })), ...Object.keys(CALLS).map(name => ({ group: 'calls', name })),
  ...[...layers, ...Object.keys(TYRE).map(s => `tyre, ${s || 'asphalt'}`), ...Object.keys(NEAR).filter(k => !NEAR[k].length)].map(name => ({ group: 'around', name }))];
// What of the surroundings is heard of one of those, at so many km/h (surround's).
function around(name, kmh) {
  if (NEAR[name]) return { near: [{ kind: name, n: 8, gain: 1, pan: 0 }] };
  const [layer, surface = ''] = name.split(', '), all = ambience({ v: kmh / 3.6, surface: surface in TYRE ? surface : '', coasting: true, rain: 1 });
  return Object.fromEntries(Object.entries(all).filter(([k]) => k.startsWith(layer) || (layer === 'tyre' && (k === 'rough' || k === 'stones'))));
}

// Plays one at a time; ended() as it stops by itself.
class Player {
  constructor() { this.kmh = KMH[1]; this.on = null; ride(true); }

  async play(item, ended = () => {}) {
    this.stop();
    const on = (this.on = { item, ended }), notes = CUES[item.name] || CALLS[item.name];
    if (item.group === 'around') {
      if (!surroundings()) { this.stop(); note(T('De omgeving staat uit in de instellingen.', 'The surroundings are off in the settings.',
        'Die Umgebung ist in den Einstellungen aus.', 'Les alentours sont coupés dans les réglages.')); return; }
      const now = () => surround(around(item.name, this.kmh));
      now();
      on.timer = setInterval(now, 250);
      return;
    }
    if (!volume()) { this.stop(); note(T('De signalen staan uit in de instellingen.', 'The signals are off in the settings.', 'Die Signale sind in den Einstellungen aus.',
      'Les signaux sont coupés dans les réglages.')); return; }
    // Each is rendered at the first tap: the crowds take a moment.
    for (let i = 0; i < 200 && this.on === on && !(on.cue = cue(item.name)); i++) await new Promise(r => setTimeout(r, 50));
    if (this.on === on) on.timer = setTimeout(() => this.stop(), 1000 * Math.max(...notes.map(([t, , l]) => t + l)) + 300);
  }

  stop() {
    const { on } = this;
    if (!on) return;
    this.on = null;
    clearInterval(on.timer);
    try { on.cue?.stop(); } catch { /* it had ended */ }
    surround(null);
    on.ended();
  }

  close() { this.stop(); ride(false); }
}

// The notes of one: from left to right in time, higher as they sound higher, darker as they are louder.
function score(c, notes, colour) {
  const ctx = c.getContext('2d'), w = (c.width = 464), ht = (c.height = 200), secs = Math.max(...notes.map(([t, , l]) => t + l)), top = Math.log(4600 / 120);
  ctx.fillStyle = colour;
  for (const [t, hz, l, level] of notes) {
    ctx.globalAlpha = hz ? Math.min(1, 0.25 + level) : 0.3; // no height: a noise, over all of them
    const x = 12 + (t / secs) * (w - 24), wide = Math.max(3, (l / secs) * (w - 24));
    if (hz) ctx.fillRect(x, ht - 24 - (Math.log(hz / 120) / top) * (ht - 40), wide, 10); else ctx.fillRect(x, 20, wide, ht - 40);
  }
}

// How large it is, m: across, along and up.
const sizeOf = ({ half: [x, y, z] }) => [2 * x, 2 * y, 2 * z].map(v => v.toLocaleString(lang(), { minimumFractionDigits: 1, maximumFractionDigits: 1 })).join(' × ') + ' m';

// ---------- the screen ----------

export function review(app) {
  const el = h('section', { class: 'review' }), kept = store.get('review') || {}, marks = (kept.marks ||= {});
  const place = { land: 'NL', style: 'nl', season: SEASONS[1], time: TIMES[1], weather: WEATHERS[0], detail: detail3d(), ...kept.place };
  const lists = { objects: exhibits(), textures: swatches(), sounds: sounds() }, keyOf = (part, { group, name }) => `${part}/${group}/${name}`;
  let part = kept.part in lists ? kept.part : 'objects', find = '', only = 'all', stage = null, drawer = null, player = null, open = null, gone = false, turn = 0;
  const save = () => {
    Object.assign(kept, { place, part });
    if (!store.set('review', kept)) note(T('Niet bewaard: er is geen ruimte.', 'Not kept: there is no room.', 'Nicht gespeichert: Es ist kein Platz.',
      'Non enregistré : il n’y a plus de place.'), { kind: 'bad' });
  };
  const colour = name => getComputedStyle(el).getPropertyValue(name).trim();

  // ---------- the pictures of the cards, one after the other as they come in sight ----------

  const box = h('div', { class: 'stage' }), shelf = h('div', { class: 'shelf', 'aria-hidden': 'true' }, box); // where the stage stands while no one looks at one
  const wanted = new Map(); // canvas → {part, item}
  const pics = new Map();   // keyOf → its canvas, which stays while one looks for another
  const eye = new IntersectionObserver(seen => {
    for (const { target: c, isIntersecting: on } of seen) if (on && c.todo) wanted.set(c, c.todo); else wanted.delete(c);
    work();
  }, { rootMargin: '300px' });
  const staged = () => (stage ||= new Stage(box, place));
  // Another place: the objects anew; whole: the stage too.
  const fresh = whole => {
    turn++;
    for (const k of [...pics.keys()]) if (k.startsWith('objects/')) pics.delete(k);
    if (whole) { stage?.close(); stage = null; }
  };
  let working = false;
  async function work() {
    if (working) return;
    working = true;
    while (wanted.size && !open && !gone) {
      const [c, { part: of, item }] = wanted.entries().next().value, now = turn;
      wanted.delete(c);
      try {
        const there = of === 'textures' ? await swatch(c, item) : await staged().show(item) && !open && now === turn && snap(c);
        if (now !== turn || (open && !there)) { if (c.isConnected) wanted.set(c, c.todo); continue; }
        if (!there) c.dataset.none = !stage || stage.failed ? T('Kan hier niet getekend worden.', 'Cannot be drawn here.', 'Kann hier nicht gezeichnet werden.',
          'Ne peut pas être dessiné ici.')
          : T('Wordt alleen samen met iets anders getekend.', 'Only drawn with something else.', 'Wird nur mit etwas anderem gezeichnet.', 'N’est dessiné qu’avec autre chose.');
        if (!there) c.after(h('small', { class: 'none' }, c.dataset.none));
        c.todo = null;
        eye.unobserve(c);
        c.dataset.done = there ? 'yes' : 'no';
      } catch (e) { console.error(e); }
    }
    working = false;
  }
  function snap(c) {
    if (!stage.paint()) return false;
    c.width = stage.c.width;
    c.height = stage.c.height;
    c.getContext('2d').drawImage(stage.c, 0, 0);
    return true;
  }
  async function swatch(c, item, { slopes = false, times = 1, side = 256 } = {}) {
    const px = await (drawer ||= new Swatches()).of(item, slopes);
    if (!px) return false;
    const b = await createImageBitmap(px), ctx = c.getContext('2d'), each = side / times;
    c.width = c.height = side;
    for (let i = 0; i < times * times; i++) ctx.drawImage(b, (i % times) * each, Math.floor(i / times) * each, each, each);
    b.close();
    return true;
  }

  // ---------- one of them ----------

  const badge = k => { const m = MARKS().find(([v]) => v === marks[k]?.mark); return m && h('span', { class: `mark ${m[0]}` }, icon(m[2]), h('span', { class: 'sr' }, m[1])); };
  const put = (k, patch) => {
    const o = { ...marks[k], ...patch };
    if (o.mark || o.note) marks[k] = { ...o, ...(k.startsWith('objects') ? { at: [place.land, place.style, place.season].join(' ') } : {}) }; else delete marks[k];
    save();
  };
  function card(item) {
    const k = keyOf(part, item), had = pics.get(k), c = had || h('canvas', { 'aria-hidden': 'true' });
    const notes = part === 'sounds' && (CUES[item.name] || CALLS[item.name]);
    pics.set(k, c);
    const pic = h('button', { type: 'button', class: 'pic',
      'aria-label': part === 'sounds' ? T(`Speel ${item.name}`, `Play ${item.name}`, `${item.name} abspielen`, `Écouter ${item.name}`)
        : T(`Bekijk ${item.name}`, `Look at ${item.name}`, `${item.name} ansehen`, `Regarder ${item.name}`),
      onclick: () => {
        if (part !== 'sounds') { look(item); return; }
        const was = player.on?.item === item;
        player.stop();
        if (!was) { pic.classList.add('on'); player.play(item, () => pic.classList.remove('on')); }
      } }, c, c.dataset.none && h('small', { class: 'none' }, c.dataset.none), part === 'sounds' && icon('play'));
    if (part === 'sounds') { if (notes && !had) score(c, notes, colour('--go')); } else if (!c.dataset.done) { c.todo = { part, item }; eye.observe(c); }
    return h('div', { class: 'exhibit', 'data-key': k }, pic, h('button', { type: 'button', class: 'name', onclick: () => look(item) }, h('b', {}, item.name), badge(k)));
  }

  // A sheet with one of them: large, and what there is to say of it. The next and the one before are of those that show.
  function look(item) {
    const all = shown(), [w, size, d] = [h('div', { class: 'view' }), h('small', {}), { turned: 0, tilt: 0.16, near: 1 }];
    let i = all.indexOf(item), many = 1, slopes = false, times = 1, frame = 0, was = 0, clock = 0;
    const of = part, now = () => all[i], key = () => keyOf(of, now());
    player?.stop();
    open = w;
    // The picture, and how it is moved: dragged round, nearer and further with the wheel, two fingers, the keys or the buttons.
    const paint = () => { if (stage?.paint({ ...d, clock, dt: 0 })) w.dataset.done = 'yes'; };
    const move = (x, y, by = 1) => {
      Object.assign(d, { turned: d.turned + x, tilt: Math.max(-0.1, Math.min(1.45, d.tilt + y)), near: Math.max(0.3, Math.min(8, d.near * by)) });
      if (still()) paint();
    };
    const run = t => {
      if (open !== w) return;
      const dt = Math.min(0.1, (t - (was || t)) / 1000);
      was = t;
      clock += dt;
      if (stage?.paint({ ...d, clock, dt })) w.dataset.done = 'yes';
      frame = requestAnimationFrame(run);
    };
    const show = async () => {
      const one = now();
      delete w.dataset.done;
      cancelAnimationFrame(frame);
      if (of === 'objects') {
        if (!w.contains(box)) w.replaceChildren(box);
        const there = await staged().show(one, many);
        if (one !== now() || open !== w) return;
        w.classList.toggle('empty', !there);
        size.textContent = there ? sizeOf(stage.look) : T('Wordt alleen samen met iets anders getekend.', 'Only drawn with something else.',
          'Wird nur mit etwas anderem gezeichnet.', 'N’est dessiné qu’avec autre chose.');
        if (there && still()) paint(); else if (there) frame = requestAnimationFrame(run);
      } else if (of === 'textures') {
        const c = h('canvas', {});
        if (await swatch(c, one, { slopes, times, side: 1024 }) && one === now() && open === w) { w.replaceChildren(c); w.dataset.done = 'yes'; }
      } else {
        const c = h('canvas', {}), notes = CUES[one.name] || CALLS[one.name];
        w.hidden = !notes; // what sounds on and on has none
        if (notes) score(c, notes, colour('--go'));
        w.replaceChildren(c);
        w.dataset.done = 'yes';
      }
    };
    const fingers = new Map();
    const spread = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
    if (of === 'objects') {
      w.tabIndex = 0;
      w.setAttribute('role', 'application');
      w.setAttribute('aria-label', T('Sleep of gebruik de pijltjes om eromheen te draaien, scroll of + en − voor dichterbij',
        'Drag or use the arrows to go round it, scroll or + and − to come nearer',
        'Zieh oder nimm die Pfeiltasten, um herumzugehen, scrolle oder nimm + und − für näher',
        'Fais glisser ou prends les flèches pour tourner autour, défile ou prends + et − pour approcher'));
      const drop = e => fingers.delete(e.pointerId);
      for (const [name, does] of Object.entries({
        pointerdown: e => { w.setPointerCapture(e.pointerId); fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); },
        pointermove: e => {
          const f = fingers.get(e.pointerId);
          if (!f) return;
          const two = fingers.size === 2 && spread(), [x, y] = [e.clientX - f.x, e.clientY - f.y];
          Object.assign(f, { x: e.clientX, y: e.clientY });
          if (two) move(0, 0, spread() / two); else if (fingers.size === 1) move(x * 0.01, y * 0.006);
        },
        pointerup: drop, pointercancel: drop,
        wheel: e => { e.preventDefault(); move(0, 0, Math.exp(-e.deltaY * 0.0015)); },
        keydown: e => {
          const by = { ArrowLeft: [-0.15, 0], ArrowRight: [0.15, 0], ArrowUp: [0, 0.08], ArrowDown: [0, -0.08], '+': [0, 0, 1.2], '=': [0, 0, 1.2], '-': [0, 0, 1 / 1.2] }[e.key];
          if (by) { e.preventDefault(); move(...by); }
        },
      })) w.addEventListener(name, does);
    }
    const dialog = sheet(PARTS().find(([v]) => v === of)[1], draw => {
      const one = now(), k = key(), playing = player?.on?.item === one, ended = () => { if (open === w) draw(); };
      const go = by => {
        i = (i + by + all.length) % all.length;
        player?.stop();
        Object.assign(d, { turned: 0, tilt: 0.16, near: 1 });
        draw();
        show();
      };
      const many2 = [[1, T('Eén', 'One', 'Eins', 'Un seul')], [0, T('Naast elkaar', 'Side by side', 'Nebeneinander', 'Côte à côte')]], several = T('Hoeveel', 'How many',
        'Wie viele', 'Combien');
      return [
        h('div', { class: 'headed' }, h('h3', {}, one.name), h('small', {}, NAMES()[one.group] || one.group, one.size && ` · ${one.size} m`)), size, w,
        h('div', { class: 'row' },
          btn(T('Vorige', 'Previous', 'Zurück', 'Précédent'), () => go(-1), { ic: 'prev', bare: true }), btn(T('Volgende', 'Next', 'Weiter', 'Suivant'), () => go(1),
            { ic: 'skip', bare: true }),
          of === 'objects' && [btn(T('Verder weg', 'Further', 'Weiter weg', 'Plus loin'), () => move(0, 0, 1 / 1.3), { ic: 'minus', bare: true }),
            btn(T('Dichterbij', 'Nearer', 'Näher', 'Plus près'), () => move(0, 0, 1.3), { ic: 'plus', bare: true }),
            choice(several, many2, many === 1 ? 1 : 0, x => { many = x || MANY; draw(); show(); })],
          of === 'textures' && [choice(several, many2, times === 1 ? 1 : 0, x => { times = x || 3; draw(); show(); }),
            one.slopes && choice(T('Wat', 'What', 'Was', 'Quoi'), [[false, T('Kleur', 'Colour', 'Farbe', 'Couleur')], [true, T('Reliëf', 'Relief', 'Relief', 'Relief')]],
              slopes, x => { slopes = x; draw(); show(); })],
          of === 'sounds' && [btn(playing ? T('Stop', 'Stop', 'Stopp', 'Arrêter') : T('Speel', 'Play', 'Abspielen', 'Écouter'),
            () => { if (playing) player.stop(); else { player.play(one, ended); draw(); } },
            { ic: playing ? 'stop' : 'play', cls: 'go' }),
            one.group === 'around' && !NEAR[one.name] && choice(T('Snelheid', 'Speed', 'Tempo', 'Vitesse'), KMH.map(v => [v, `${v} km/h`]),
              player.kmh, v => { player.kmh = v; draw(); })]),
        h('div', { class: 'row' }, choice(T('Oordeel', 'Verdict', 'Urteil', 'Avis'), MARKS().map(m => m.slice(0, 2)), marks[k]?.mark,
          v => { put(k, { mark: marks[k]?.mark === v ? undefined : v }); draw(); })),
        h('textarea', { class: 'remark', rows: 3, 'aria-label': T('Opmerking', 'Remark', 'Bemerkung', 'Remarque'), placeholder: T('Opmerking', 'Remark', 'Bemerkung', 'Remarque'),
          value: marks[k]?.note || '', oninput: e => put(k, { note: e.target.value.trim() || undefined }) }),
      ];
    });
    dialog.classList.add('look');
    dialog.addEventListener('close', () => {
      cancelAnimationFrame(frame);
      player?.stop();
      shelf.append(box);
      open = null;
      if (!gone) { draw(); work(); }
    });
    show();
  }

  // All that was said, as text.
  function report() {
    const said = ({ mark, note: words, at: where }) => [MARKS().find(([v]) => v === mark)?.[1], words].filter(Boolean).join(', ') + (where ? ` (${where})` : '');
    const lines = Object.entries(marks).sort().map(([k, m]) => `${k}: ${said(m)}`);
    sheet(T('Opmerkingen', 'Remarks', 'Bemerkungen', 'Remarques'), () => [lines.length ? h('pre', { class: 'log' }, lines.join('\n')) : h('p', {}, T('Nog niets beoordeeld.',
      'Nothing judged yet.', 'Noch nichts beurteilt.', 'Rien n’est encore jugé.')),
      lines.length > 0 && btn(T('Kopieer', 'Copy', 'Kopieren', 'Copier'), () => navigator.clipboard.writeText(lines.join('\n')).then(() => note(T('Gekopieerd.', 'Copied.',
        'Kopiert.', 'Copié.')),
        () => note(T('Kopiëren mag hier niet: selecteer de tekst.', 'Copying is not allowed here: select the text.', 'Kopieren geht hier nicht: Markiere den Text.',
          'La copie n’est pas permise ici : sélectionne le texte.'), { kind: 'bad' })), { cls: 'go wide' })]);
  }

  // ---------- the lists ----------

  const shown = () => lists[part].filter(o => `${o.group} ${NAMES()[o.group] || ''} ${o.name}`.toLowerCase().includes(find.toLowerCase())
    && (only === 'all' || (marks[keyOf(part, o)]?.mark || 'none') === only));
  const pick = (label, options, value, change) => h('label', { class: 'pick-one' }, h('small', {}, label), h('select', { onchange: e => change(e.target.value) },
    options.map(([v, text]) => h('option', { value: String(v), selected: v === value }, text))));
  const at = (k, v) => {
    place[k] = v;
    if (k === 'land') place.style = styleOf(v, 0);
    save();
    const sky = k === 'time' || k === 'weather';
    fresh(!sky);
    if (sky) stage?.setSky({ ...place, lat: 45 });
    draw();
  };
  const cards = h('div', { class: 'exhibits' });
  function draw() {
    eye.disconnect();
    wanted.clear();
    const sky = SKY(), names = landNames(), said = lists[part].filter(o => marks[keyOf(part, o)]?.mark).length, all = shown(), of = lists[part].length;
    fill(head, h('header', { class: 'bar' }, btn(T('Terug', 'Back', 'Zurück', 'Retour'), () => { location.hash = ''; app.go('home'); }, { ic: 'back', bare: true, cls: 'quiet' }),
      h('h1', {}, 'Dashboard'), h('small', {}, T(`${said} van ${of} beoordeeld`, `${said} of ${of} judged`, `${said} von ${of} beurteilt`, `${said} sur ${of} jugés`)),
      btn(T('Opmerkingen', 'Remarks', 'Bemerkungen', 'Remarques'), report, { ic: 'list' })),
    h('div', { class: 'row' }, choice(T('Wat wil je zien?', 'What would you like to see?', 'Was möchtest du sehen?', 'Que veux-tu voir ?'), PARTS(),
      part, x => { part = x; player?.stop(); save(); draw(); }),
      choice(T('Welke', 'Which', 'Welche', 'Lesquels'), [['all', T('Alle', 'All', 'Alle', 'Tous')], ['none', T('Nieuw', 'New', 'Neu', 'Nouveau')],
        ...MARKS().map(m => m.slice(0, 2))], only, x => { only = x; draw(); })),
    part === 'objects' && h('div', { class: 'row' },
      pick(T('Land', 'Country', 'Land', 'Pays'), [...Object.keys(LANDS), ...Object.keys(LIKE)].map(k => [k, names(k)]).sort((a, b) => a[1].localeCompare(b[1])),
        place.land, v => at('land', v)),
      pick(T('Streek', 'Region', 'Region', 'Région'), [...new Set([...Object.keys({ ...REGIONS, ...OWN, ...WILD }), place.style])].sort().map(k => [k, k]),
        place.style, v => at('style', v)),
      pick(T('Seizoen', 'Season', 'Jahreszeit', 'Saison'), SEASONS.map(k => [k, sky[k]]), place.season, v => at('season', v)),
      pick(T('Tijd', 'Time', 'Tageszeit', 'Heure'), TIMES.map(k => [k, sky[k]]), place.time, v => at('time', v)),
      pick(T('Weer', 'Weather', 'Wetter', 'Météo'), WEATHERS.map(k => [k, sky[k]]), place.weather, v => at('weather', v)),
      pick(T('Detail', 'Detail', 'Details', 'Détails'), [[0, T('laag', 'low', 'niedrig', 'faible')], [1, T('normaal', 'normal', 'normal', 'normal')], [2, T('hoog', 'high',
        'hoch', 'élevé')]], place.detail, v => at('detail', +v))));
    if (part === 'sounds') player ||= new Player();
    const section = g => h('section', { 'aria-label': NAMES()[g] || g }, h('h2', {}, NAMES()[g] || g), h('div', { class: 'cards' }, all.filter(o => o.group === g).map(card)));
    fill(cards, [...new Set(all.map(o => o.group))].map(section),
      !all.length && h('p', { class: 'empty' }, T('Niets gevonden.', 'Nothing found.', 'Nichts gefunden.', 'Rien trouvé.')));
  }
  const head = h('div', { class: 'review-head' });
  const search = h('input', { type: 'search', class: 'find', placeholder: T('Zoek op naam', 'Find by name', 'Nach Namen suchen', 'Chercher par nom'),
    'aria-label': T('Zoek op naam', 'Find by name', 'Nach Namen suchen', 'Chercher par nom'),
    oninput: e => { find = e.target.value; draw(); } });
  el.append(head, search, cards, shelf);
  draw();
  return { el, close() { gone = true; eye.disconnect(); wanted.clear(); stage?.close(); drawer?.close(); player?.close(); } };
}
