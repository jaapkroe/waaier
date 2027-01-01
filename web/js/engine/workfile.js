// Workouts as files, in and out. In: Zwift's .zwo, and the .erg and .mrc of
// older trainer software (TrainerRoad, Golden Cheetah and the like). Out:
// .zwo, which Zwift and intervals.icu read. A FIT workout, for a Garmin, is
// made in fit.js.
import { ABOUT, SAYS, WORDS, blocksOf, talk, valid } from './workout.js';
import { between, elements, tags } from './xml.js';

const NAME = 40; // as long as a name in the editor
const r4 = x => Math.round(x * 1e4) / 1e4;
const share = x => r4(Math.min(3, Math.max(0, x)));

const unxml = s => s.replace(/<!\[CDATA\[|\]\]>/g, '')
  .replace(/&#(x?)([0-9a-f]+);/gi, (_, x, n) => { const c = parseInt(n, x ? 16 : 10); return c > 0 && c < 0x110000 ? String.fromCodePoint(c) : ''; })
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
// Words from a file: on one line, without control characters, and cut where the app stops.
const clean = (s, most) => unxml(s || '').replace(/[\s\0-\x1f\x7f]+/g, ' ').trim().slice(0, most).replace(/[\ud800-\udbff]$/, '');
const attr = (s, k) => {
  const m = new RegExp(`\\b${k}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i').exec(s);
  return m ? unxml(m[1] ?? m[2]) : undefined;
};

// Words at second t of a run of steps go to the step they fall in.
function place(steps, words) {
  for (const [t, text] of words) {
    let i = 0;
    let from = 0;
    while (i < steps.length - 1 && t >= from + steps[i].s) from += steps[i++].s;
    const st = steps[i];
    if (!st || !text || !(t >= 0) || st.say?.length >= SAYS) continue;
    (st.say ||= []).push([Math.min(st.s, Math.round(t - from)), text]);
  }
}

// A Zwift workout. Ramps stay ramps; a warm-up goes up and a cool-down down,
// however the file has them. FreeRide has no target, MaxEffort is all you
// have; the words (textevents) come at their time, as many as a workout
// may hold. name: if it has none.
export function fromZwo(xml, { name = '' } = {}) {
  const body = between(xml, '<workout>', '</workout>');
  if (!body) return null;
  // A run is no ride, at any % of FTP.
  const sport = clean(between(xml, '<sportType>', '</sportType>'), 20).toLowerCase();
  if (sport && sport !== 'bike') return null;
  const steps = [];
  for (const [kind, attrs, inner] of elements(body, 'Warmup|Cooldown|Ramp|SteadyState|SolidState|IntervalsT|FreeRide|MaxEffort')) {
    const a = k => { const v = Number(attr(attrs, k) ?? NaN); return Number.isFinite(v) ? v : undefined; };
    const part = [];
    const add = (s, p, more = {}) => { if (s >= 1) part.push({ s: Math.round(Math.min(14400, s)), p, ...more }); };
    const rpm = x => (x >= 30 && x <= 200 ? { rpm: Math.round(x) } : {});
    const ramp = (lo, hi, or) => (lo === undefined ? or : hi === undefined || share(lo) === share(hi) ? share(lo) : [share(lo), share(hi)]);
    const [lo, hi] = [a('PowerLow'), a('PowerHigh')];
    const [x, y] = [lo ?? 0.25, hi ?? lo ?? 0.75];
    switch (kind.toLowerCase()) {
      case 'warmup': add(a('Duration'), ramp(Math.min(x, y), Math.max(x, y)), rpm(a('Cadence'))); break;
      case 'cooldown': add(a('Duration'), ramp(Math.max(x, y), Math.min(x, y)), rpm(a('Cadence'))); break;
      case 'ramp': add(a('Duration'), ramp(x, y), rpm(a('Cadence'))); break;
      case 'intervalst': {
        const on = a('OnPower') !== undefined ? share(a('OnPower')) : ramp(a('PowerOnLow'), a('PowerOnHigh'), 1);
        const off = a('OffPower') !== undefined ? share(a('OffPower')) : ramp(a('PowerOffLow'), a('PowerOffHigh'), 0.5);
        for (let i = 0; i < Math.min(60, Math.max(1, a('Repeat') || 1)); i++) {
          add(a('OnDuration'), on, rpm(a('Cadence')));
          add(a('OffDuration'), off, rpm(a('CadenceResting')));
        }
        break;
      }
      case 'freeride': add(a('Duration'), 0.6, { free: true, ...rpm(a('Cadence')) }); break;
      case 'maxeffort': add(a('Duration'), 1.5, { max: true }); break;
      default: add(a('Duration'), share(a('Power') ?? (x + y) / 2), rpm(a('Cadence')));
    }
    place(part, [...tags(inner, 'textevent')].map(([, t]) => [Number(attr(t, 'timeoffset')), clean(attr(t, 'message'), WORDS)]));
    steps.push(...part);
  }
  const about = clean(between(xml, '<description>', '</description>'), ABOUT);
  const w = { name: clean(between(xml, '<name>', '</name>'), NAME) || clean(name.replace(/\.zwo\s*$/i, ''), NAME) || 'Workout',
    steps: talk(steps), ...(about ? { about } : {}) };
  return valid(w) ? w : null;
}

// The FTP an .erg file names, or 0. Spaces at the start of a line are [ \t]:
// \s takes line breaks too, and so from each line on over every empty line
// after it (quadratic, on a file of empty lines).
export const ergFtp = text => { const v = Number(/^[ \t]*FTP[ \t]*=[ \t]*([\d.]+)/im.exec(text)?.[1]); return v >= 50 && v <= 1000 ? v : 0; };
const part = (text, k) => between(text, `\\[${k}\\]`, `\\[END ${k}\\]`) || '';
// The units are those of the line over the columns, not a word in the
// description; without that line, an .mrc is in percent.
const cols = (head, k) => new RegExp(`^[ \\t]*MINUTES[ \\t]+${k}\\b`, 'im').test(head);
const percent = (head, name) => cols(head, 'PERCENT') || (!cols(head, 'WATTS') && /\.mrc$/i.test(name));
// An .erg in watts that names no FTP: read as shares of the rider's.
export const needsFtp = (text, name = '') => /\[COURSE DATA\]/i.test(text) && !percent(part(text, 'COURSE HEADER'), name) && !ergFtp(text);

// An .erg or .mrc: points of minutes and watts, or of minutes and percent of
// FTP, with straight lines between them; words under [COURSE TEXT] at their
// second. Watts become shares of the FTP the file names, else of ftp (the
// rider's). name: the file's.
export function fromErg(text, { name = '', ftp = 0 } = {}) {
  const head = part(text, 'COURSE HEADER');
  const field = k => new RegExp(`^[ \\t]*${k}[ \\t]*=[ \\t]*(.*)$`, 'im').exec(head)?.[1];
  const of = percent(head, name) ? 100 : ergFtp(head) || ftp;
  if (!of) return null;
  const pts = part(text, 'COURSE DATA').split('\n').map(l => l.trim().split(/\s+/).slice(0, 2).map(Number)).filter(p => p.length === 2 && p.every(Number.isFinite));
  const steps = [];
  for (let i = 1; i < pts.length; i++) {
    const s = Math.round(pts[i][0] * 60) - Math.round(pts[i - 1][0] * 60);
    if (s <= 0) continue;
    const [a, b] = [pts[i - 1][1], pts[i][1]].map(v => share(v / of));
    const p = a === b ? a : [a, b];
    // One steady stretch over many points is one step.
    if (steps.at(-1)?.p === p) steps.at(-1).s += s;
    else steps.push({ s, p });
  }
  place(steps, part(text, 'COURSE TEXT').split('\n').map(l => {
    const tab = l.split('\t');
    // Trimmed first: a lazy group before a last \s* went over a run of
    // spaces again at each step (quadratic, on a crafted line).
    const m = tab.length > 1 ? tab : /^([\d.]+)\s+([\s\S]*)$/.exec(l.trim())?.slice(1);
    return m ? [Number(m[0]), clean(m[1], WORDS)] : [NaN, ''];
  }));
  const about = clean(field('DESCRIPTION'), ABOUT);
  const w = { name: clean((field('FILE NAME') || name).replace(/\.(erg|mrc)\s*$/i, ''), NAME) || 'Workout', steps: talk(steps), ...(about ? { about } : {}) };
  return valid(w) ? w : null;
}

// Any of the three, by what is in it.
export function fromFile(text, o = {}) {
  return /<workout_file|<workout>/i.test(text) ? fromZwo(text, o) : /\[COURSE DATA\]/i.test(text) ? fromErg(text, o) : null;
}

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// A workout as .zwo, its name and about in words already. A block of on and
// off ridden over again is an IntervalsT. A ceiling of the heart rate has no
// place in a .zwo: it stays out.
export function toZwo(w) {
  const els = [];
  let i = 0;
  for (const b of blocksOf(w.steps)) {
    const [on, off] = b.steps;
    if (b.n > 1 && b.steps.length === 2 && b.steps.every(st => !Array.isArray(st.p) && !st.free && !st.max && !st.say)) {
      els.push(`<IntervalsT Repeat="${b.n}" OnDuration="${on.s}" OffDuration="${off.s}" OnPower="${r4(on.p)}" OffPower="${r4(off.p)}"`
        + `${on.rpm ? ` Cadence="${on.rpm}"` : ''}${off.rpm ? ` CadenceResting="${off.rpm}"` : ''}/>`);
      i += 2 * b.n;
    } else for (const end = i + b.n * b.steps.length; i < end; i++) els.push(element(w.steps[i], i, w.steps.length));
  }
  return ['<workout_file>', '  <author>Indoor Tourist</author>', `  <name>${esc(w.name)}</name>`, `  <description>${esc(w.about || '')}</description>`,
    '  <sportType>bike</sportType>', '  <workout>', ...els.map(e => '    ' + e), '  </workout>', '</workout_file>', ''].join('\n');
}

// One step: the first going up is the warm-up, the last going down the cool-down.
function element(st, i, n) {
  const cad = st.rpm ? ` Cadence="${st.rpm}"` : '';
  const [tag, attrs] = st.free ? ['FreeRide', `Duration="${st.s}"${cad}`] : st.max ? ['MaxEffort', `Duration="${st.s}"`]
    : Array.isArray(st.p) ? [i === 0 && st.p[1] > st.p[0] ? 'Warmup' : i === n - 1 && st.p[1] < st.p[0] ? 'Cooldown' : 'Ramp',
      `Duration="${st.s}" PowerLow="${r4(st.p[0])}" PowerHigh="${r4(st.p[1])}"${cad}`]
      : ['SteadyState', `Duration="${st.s}" Power="${r4(st.p)}"${cad}`];
  const kids = (st.say || []).map(([t, m]) => `<textevent timeoffset="${t}" message="${esc(m)}"/>`);
  return kids.length ? `<${tag} ${attrs}>${kids.join('')}</${tag}>` : `<${tag} ${attrs}/>`;
}
