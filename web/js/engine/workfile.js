// Workouts from files: Zwift's .zwo, and the .erg and .mrc of older trainer
// software (TrainerRoad, Golden Cheetah and the like).
import { ABOUT, SAYS, WORDS, valid } from './workout.js';

const NAME = 40; // as long as a name in the editor
const share = x => Math.round(Math.min(3, Math.max(0, x)) * 1e4) / 1e4;

const unxml = s => s.replace(/<!\[CDATA\[|\]\]>/g, '')
  .replace(/&#(x?)([0-9a-f]+);/gi, (_, x, n) => { const c = parseInt(n, x ? 16 : 10); return c > 0 && c < 0x110000 ? String.fromCodePoint(c) : ''; })
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
// Words from a file: on one line, and cut where the app stops.
const clean = (s, most) => unxml(s || '').replace(/\s+/g, ' ').trim().slice(0, most).replace(/[\ud800-\udbff]$/, '');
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
// have; the words (textevents) come at their time. name: if it has none.
export function fromZwo(xml, { name = '' } = {}) {
  const body = /<workout>([\s\S]*?)<\/workout>/i.exec(xml)?.[1];
  if (!body) return null;
  const steps = [];
  const EL = /<(Warmup|Cooldown|Ramp|SteadyState|SolidState|IntervalsT|FreeRide|MaxEffort)\b([^>]*?)(?:\/>|>([\s\S]*?)<\/\1\s*>)/gi;
  for (const [, kind, attrs, inner = ''] of body.matchAll(EL)) {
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
    place(part, [...inner.matchAll(/<textevent\b([^>]*)>/gi)].map(([, t]) => [Number(attr(t, 'timeoffset')), clean(attr(t, 'message'), WORDS)]));
    steps.push(...part);
  }
  const about = clean(/<description>([\s\S]*?)<\/description>/i.exec(xml)?.[1], ABOUT);
  const w = { name: clean(/<name>([\s\S]*?)<\/name>/i.exec(xml)?.[1], NAME) || clean(name.replace(/\.zwo\s*$/i, ''), NAME) || 'Workout', steps, ...(about ? { about } : {}) };
  return valid(w) ? w : null;
}

// The FTP an .erg file names, or 0.
export const ergFtp = text => { const v = Number(/^\s*FTP\s*=\s*([\d.]+)/im.exec(text)?.[1]); return v >= 50 && v <= 1000 ? v : 0; };
const part = (text, k) => new RegExp(`\\[${k}\\]([\\s\\S]*?)\\[END ${k}\\]`, 'i').exec(text)?.[1] || '';
const percent = (head, name) => /PERCENT/i.test(head) || (!/WATTS/i.test(head) && /\.mrc$/i.test(name));
// An .erg in watts that names no FTP: read as shares of the rider's.
export const needsFtp = (text, name = '') => /\[COURSE DATA\]/i.test(text) && !percent(part(text, 'COURSE HEADER'), name) && !ergFtp(text);

// An .erg or .mrc: points of minutes and watts, or of minutes and percent of
// FTP, with straight lines between them; words under [COURSE TEXT] at their
// second. Watts become shares of the FTP the file names, else of ftp (the
// rider's). name: the file's.
export function fromErg(text, { name = '', ftp = 0 } = {}) {
  const head = part(text, 'COURSE HEADER');
  const field = k => new RegExp(`^\\s*${k}\\s*=\\s*(.*)$`, 'im').exec(head)?.[1];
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
    const m = tab.length > 1 ? tab : /^\s*([\d.]+)\s+(.*?)\s*$/.exec(l)?.slice(1);
    return m ? [Number(m[0]), clean(m[1], WORDS)] : [NaN, ''];
  }));
  const about = clean(field('DESCRIPTION'), ABOUT);
  const w = { name: clean((field('FILE NAME') || name).replace(/\.(erg|mrc)\s*$/i, ''), NAME) || 'Workout', steps, ...(about ? { about } : {}) };
  return valid(w) ? w : null;
}

// Any of the three, by what is in it.
export function fromFile(text, o = {}) {
  return /<workout_file|<workout>/i.test(text) ? fromZwo(text, o) : /\[COURSE DATA\]/i.test(text) ? fromErg(text, o) : null;
}
