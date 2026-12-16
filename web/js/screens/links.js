// Koppelen: where rides may go from here, each linked by the rider with keys
// of their own, kept on this device. And what does work for Garmin.
import { rides, store } from '../store.js';
import * as endurain from '../endurain.js';
import * as icu from '../intervals.js';
import * as strava from '../strava.js';
import { T, btn, h, note, sheet, toggle } from '../ui.js';

// Each ride to it by itself, once linked: chosen for each way out.
export const auto = x => store.get('auto')?.[x] === true;
const setAuto = (x, v) => store.set('auto', { ...store.get('auto'), [x]: v });
const byItself = (name, on, set) => toggle(T(`Elke rit vanzelf naar ${name}`, `Each ride to ${name} by itself`),
  T('Zodra je stopt, maar niet van de proeftrainer. Uit: alleen als je hem zelf verstuurt.',
    'As soon as you stop, but not from the demo trainer. Off: only when you send it yourself.'), on, set);

// What is linked, by name; and whether one asks to be linked again.
export const linkedNames = () => [strava.linked() && 'Strava', icu.linked() && 'intervals.icu', endurain.linked() && 'Endurain'].filter(Boolean);
export const linkAgain = () => strava.again() || endurain.again();

const link = (href, text) => h('a', { href, target: '_blank', rel: 'noopener' }, text);

// The one screen of them all: what each does, linked or not, and each ride
// by itself. changed(): something was linked or unlinked.
export function linkSheet(app, changed) {
  return sheet(T('Koppelen', 'Link accounts'), draw => {
    const redraw = () => { draw(); changed?.(); };
    const service = ({ name, x, what, on, again, connect, off }) => [
      h('h3', {}, name),
      h('p', { class: 'hint' }, what),
      h('div', { class: 'field' }, h('span', { class: 'state' }, h('i', { class: 'lamp' + (on ? ' on' : '') }),
        h('span', {}, on ? T('Gekoppeld', 'Linked') : again || T('Niet gekoppeld', 'Not linked'))),
      on ? btn(T('Ontkoppelen', 'Disconnect'), () => { off(); redraw(); }, { 'aria-label': T(`${name} ontkoppelen`, `Disconnect ${name}`) })
        : btn(T('Koppelen', 'Connect'), connect, { cls: again ? 'go' : '', 'aria-label': T(`${name} koppelen`, `Connect ${name}`) })),
      on && byItself(name, auto(x), v => { setAuto(x, v); draw(); }),
    ];
    return [
      h('p', {}, T('Stuur je ritten naar waar je ze bijhoudt: met een tik na de rit, of vanzelf. Wat je hier koppelt, blijft op dit apparaat.',
        'Send your rides to where you keep them: with a tap after the ride, or by themselves. What you link here stays on this device.')),
      service({ name: 'Strava', x: 'strava', on: strava.linked(), off: strava.unlink, connect: () => stravaSheet(app),
        what: T('Je ritten op Strava, met een paar regels erbij. Met een Strava-app van jezelf, die je één keer aanmaakt.',
          'Your rides on Strava, with a few lines about each. With a Strava app of your own, which you make once.'),
        again: strava.again() && T('Koppel opnieuw, nu met je eigen Strava-app', 'Link again, now with your own Strava app') }),
      service({ name: 'intervals.icu', x: 'intervals', on: icu.linked(), off: icu.unlink, connect: () => intervalsSheet(redraw),
        what: T('Je ritten naar intervals.icu. En de training die daar vandaag op je kalender staat, klaar om te rijden bij Trainingen.',
          'Your rides to intervals.icu. And the workout on your calendar there today, ready to ride in Workouts.') }),
      service({ name: 'Endurain', x: 'endurain', on: endurain.linked(), off: endurain.unlink, connect: () => endurainSheet(redraw),
        what: T('Je ritten naar je eigen Endurain, op internet.', 'Your rides to your own Endurain, on the internet.'),
        again: endurain.again() && T('Vul het adres van je Endurain in; je sleutel is bewaard', 'Fill in the address of your Endurain; your key is kept') }),
      h('h3', {}, 'Garmin'), garmin(),
    ];
  });
}

// Garmin Connect takes no rides from an app like this one: what does work.
function garmin() {
  return h('ul', { class: 'how hint' },
    h('li', {}, T('Garmin Connect neemt geen ritten aan van andere apps, alleen van partners die Garmin zelf kiest.',
      'Garmin Connect takes no rides from other apps, only from partners Garmin picks itself.')),
    h('li', {}, T('Wil je dat een rit meetelt voor je trainingsbelasting en trainingsstatus? Neem hem dan ook op met je Garmin-horloge of -fietscomputer, als binnenrit.',
      'Should a ride count for your training load and training status? Then record it on your Garmin watch or bike computer as well, as an indoor ride.')),
    h('li', {}, T('Zelf kan ook: na de rit zet Zet op Garmin het FIT-bestand klaar en opent het importeren bij Garmin Connect. Daar staat de rit dan, '
      + 'maar voor je belasting telt hij meestal niet.',
    'Or yourself: after the ride, Send to Garmin saves the FIT file and opens the import at Garmin Connect. The ride is there then, '
      + 'but it usually does not count for your load.')),
    h('li', {}, T('Van Strava of intervals.icu gaat een rit niet verder naar Garmin. Wel zet intervals.icu de trainingen van je kalender op je Garmin.',
      'From Strava or intervals.icu a ride goes no further to Garmin. intervals.icu does put the workouts on your calendar on your Garmin.')));
}

// Once, before the first ride, when nothing is linked: what Koppelen can
// do, and Garmin, which counts only what its own devices record. then():
// on to the ride when the note closes, or after Koppelen when that closes.
export function firstNote(app, then) {
  if (store.get('told.links') || linkedNames().length) { then(); return; }
  const show = () => {
    store.set('told.links', true);
    let on = true;
    const d = sheet(T('Voor je eerste rit', 'Before your first ride'), (_, close) => [
      h('p', {}, T('Je ritten blijven op dit apparaat. Ze kunnen ook naar Strava, intervals.icu of je eigen Endurain, met een tik of vanzelf: '
        + 'dat koppel je één keer, bij Koppelen op het beginscherm.',
      'Your rides stay on this device. They can also go to Strava, intervals.icu or your own Endurain, with a tap or by themselves: '
        + 'you link that once, in Link accounts on the home screen.')),
      h('p', {}, T('Gebruik je Garmin? Neem de rit dan ook op met je horloge of fietscomputer. Een rit die je later zelf op Garmin Connect zet, '
        + 'telt daar niet mee voor je trainingsbelasting.',
      'Using Garmin? Then record the ride on your watch or bike computer as well. A ride you put on Garmin Connect yourself later '
        + 'does not count for your training load there.')),
      h('div', { class: 'row two' },
        btn(T('Koppelen', 'Link accounts'), () => { on = false; close(); linkSheet(app).addEventListener('close', then); }, { ic: 'link' }),
        btn(T('Gewoon rijden', 'Just ride'), close, { cls: 'go' })),
    ]);
    d.addEventListener('close', () => { if (on) then(); });
  };
  // Who rode before has seen what goes where.
  rides.all().then(all => { if (all.length) { store.set('told.links', true); then(); } else show(); }, then);
}

// Strava: the rider's own Strava app, made once; then to Strava to let it in.
export function stravaSheet() {
  const mine = strava.app();
  let [id, secret, want] = [mine?.id || '', mine?.secret || '', auto('strava')];
  const host = location.hostname;
  sheet(T('Strava koppelen', 'Connect Strava'), draw => {
    const field = (label, o) => h('input', { class: 'text wide', autocomplete: 'off', autocapitalize: 'off', spellcheck: false, 'aria-label': label, ...o });
    const who = field('Client ID', { value: id, inputmode: 'numeric', placeholder: '12345', oninput: () => { id = who.value; } });
    const key = field('Client Secret', { type: 'password', value: secret, oninput: () => { secret = key.value; } });
    const why = h('p', { class: 'hint', role: 'status' });
    const copy = async () => {
      try { await navigator.clipboard.writeText(host); note(T('Gekopieerd.', 'Copied.')); }
      catch { note(T('Kopiëren lukt niet: selecteer het.', 'Copying does not work: select it.'), { kind: 'bad' }); }
    };
    const go = () => {
      const [i, s] = [strava.tidy(id), strava.tidy(secret)];
      if (!strava.looksRight(i, s)) {
        why.textContent = T('Dit lijken geen Client ID en Client Secret van Strava. Het ID is een getal, het secret een lange reeks letters en cijfers.',
          'These do not look like a Client ID and Client Secret of Strava. The ID is a number, the secret a long string of letters and digits.');
        (/^\d+$/.test(i) ? key : who).focus();
        return;
      }
      setAuto('strava', want);
      strava.connect(i, s);
    };
    key.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
    return [
      h('p', {}, T('Waaier zet je ritten op Strava met een Strava-app van jezelf. Die maak je één keer aan; Strava vraagt daarvoor een abonnement.',
        'Waaier puts your rides on Strava with a Strava app of your own. You make it once; Strava asks for a subscription for it.')),
      h('ol', { class: 'how' },
        h('li', {}, T('Open ', 'Open '), link('https://www.strava.com/settings/api', T('je API-instellingen bij Strava', 'your API settings at Strava')), '.'),
        h('li', {}, T('Maak een app. Naam, categorie en website kies je zelf. Bij Authorization Callback Domain vul je in:',
          'Create an app. Name, category and website are yours to choose. Under Authorization Callback Domain fill in:'),
        h('span', { class: 'copy' }, h('b', { class: 'flag' }, host), btn(T('Kopieer', 'Copy'), copy, { cls: 'quiet', 'aria-label': T(`Kopieer ${host}`, `Copy ${host}`) }))),
        h('li', {}, T('Neem de Client ID en het Client Secret over (tik bij het secret op Show).', 'Copy the Client ID and the Client Secret here (tap Show by the secret).'))),
      h('label', { class: 'field tall' }, h('b', {}, 'Client ID'), who),
      h('label', { class: 'field tall' }, h('b', {}, 'Client Secret'), key),
      byItself('Strava', want, v => { want = v; draw(); }),
      why,
      btn(T('Naar Strava', 'To Strava'), go, { cls: 'go wide' }),
      h('p', { class: 'hint' }, T('Daar laat je je app toe, en dan kom je hier terug. ID, secret en de sleutels van Strava blijven op dit apparaat: '
        + 'Waaier geeft ze alleen mee om te koppelen en als je een rit verstuurt.',
      'There you let your app in, and then you come back here. The ID, the secret and Strava’s keys stay on this device: '
        + 'Waaier only passes them along to link, and when you send a ride.')),
    ];
  });
}

// intervals.icu: the rider copies their athlete id and API key from its
// settings. done() after it worked.
export function intervalsSheet(done) {
  let [id, key, want] = ['', '', false];
  sheet(T('intervals.icu koppelen', 'Connect intervals.icu'), (draw, close) => {
    const field = (label, o) => h('input', { class: 'text wide', autocomplete: 'off', autocapitalize: 'off', spellcheck: false, 'aria-label': label, ...o });
    const who = field(T('Atleet-ID', 'Athlete ID'), { value: id, placeholder: 'i12345', oninput: () => { id = who.value; } });
    const secret = field(T('API-sleutel', 'API key'), { type: 'password', value: key, oninput: () => { key = secret.value; } });
    const why = h('p', { class: 'hint', role: 'status' });
    const go = async () => {
      const [i, k] = [icu.tidyId(id), icu.tidyKey(key)];
      if (!icu.looksRight(i, k)) {
        why.textContent = T('Dit lijken geen atleet-ID en sleutel van intervals.icu. Het ID is een i met cijfers, zoals i12345.',
          'These do not look like an athlete ID and key of intervals.icu. The ID is an i with digits, such as i12345.');
        (/^i\d+$/.test(i) ? secret : who).focus();
        return;
      }
      why.textContent = T('Even kijken bij intervals.icu…', 'Checking with intervals.icu…');
      const r = await icu.link(i, k);
      if (r === 'ok') { setAuto('intervals', want); close(); note(T('intervals.icu is gekoppeld.', 'intervals.icu is connected.')); done?.(); return; }
      why.textContent = r === 'key' ? T('intervals.icu kent deze twee niet samen. Kijk of je het ID en de hele sleutel hebt.',
        'intervals.icu does not know these two together. Check that you have the ID and the whole key.')
        : T('intervals.icu is nu niet bereikbaar. Probeer het straks nog eens.', 'intervals.icu cannot be reached now. Try again later.');
    };
    secret.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
    return [
      h('ol', { class: 'how' },
        h('li', {}, T('Open je ', 'Open your '), link('https://intervals.icu/settings', T('instellingen bij intervals.icu', 'settings at intervals.icu')), '.'),
        h('li', {}, T('Onder Developer Settings staan je Athlete ID en je API Key. Tik bij de sleutel op View.',
          'Under Developer Settings are your Athlete ID and your API Key. Tap View by the key.')),
        h('li', {}, T('Neem ze hier over.', 'Copy them here.'))),
      h('label', { class: 'field tall' }, h('b', {}, T('Atleet-ID', 'Athlete ID')), who),
      h('label', { class: 'field tall' }, h('b', {}, T('API-sleutel', 'API key')), secret),
      byItself('intervals.icu', want, v => { want = v; draw(); }),
      why,
      btn(T('Koppel intervals.icu', 'Connect intervals.icu'), go, { cls: 'go wide' }),
      h('p', { class: 'hint' }, T('ID en sleutel blijven op dit apparaat. Waaier geeft ze alleen mee als je een rit verstuurt of je trainingen van vandaag ophaalt. '
        + 'De sleutel opent je hele intervals.icu: geef je dit apparaat weg, ontkoppel dan en maak er daar een nieuwe.',
      'The ID and key stay on this device. Waaier only passes them along when you send a ride or fetch your workouts of today. '
        + 'The key opens all of your intervals.icu: if you give this device away, disconnect and make a new one there.')),
    ];
  });
}

// The rider's own Endurain, on the internet: its address, and an API key
// made there. done() after it worked.
export function endurainSheet(done) {
  let [at, typed, want] = [endurain.own(), endurain.kept(), auto('endurain')];
  sheet(T('Endurain koppelen', 'Connect Endurain'), (draw, close) => {
    // The link to its settings follows the address as it is typed.
    const security = h('a', { target: '_blank', rel: 'noopener' }, T('Beveiliging in je Endurain', 'Security in your Endurain'));
    const aim = () => {
      const b = endurain.where(at);
      if (b) security.href = b + '/settings/security';
      else security.removeAttribute('href');
    };
    aim();
    const address = h('input', { class: 'text wide', type: 'url', inputmode: 'url', autocomplete: 'off', autocapitalize: 'off', spellcheck: false,
      value: at, placeholder: 'https://endurain.example.org', 'aria-label': T('Adres van je Endurain', 'Address of your Endurain'),
      oninput: () => { at = address.value; aim(); } });
    const key = h('input', { class: 'text wide', type: 'password', autocomplete: 'off', autocapitalize: 'off', spellcheck: false,
      value: typed, placeholder: 'endurain_…', 'aria-label': T('API-sleutel', 'API key'), oninput: () => { typed = key.value; } });
    const why = h('p', { class: 'hint', role: 'status' });
    const go = async () => {
      const k = endurain.tidy(key.value);
      const mine = endurain.where(at);
      if (!mine) {
        why.textContent = at.trim() ? T('Dit adres kan Waaier niet gebruiken. Het begint met https:// en heeft geen poort of pad, zoals https://endurain.example.org.',
          'Waaier cannot use this address. It starts with https:// and has no port or path, such as https://endurain.example.org.')
          : T('Vul het adres van je Endurain in.', 'Fill in the address of your Endurain.');
        address.focus();
        return;
      }
      if (!endurain.looksRight(k)) {
        why.textContent = T('Dit lijkt geen Endurain-sleutel. Die begint met endurain_ en is 52 tekens lang.',
          'This does not look like an Endurain key. It starts with endurain_ and is 52 characters long.');
        key.focus();
        return;
      }
      why.textContent = T('Even kijken bij Endurain…', 'Checking with Endurain…');
      const r = await endurain.link(k, mine);
      if (r === 'ok') { setAuto('endurain', want); close(); note(T('Endurain is gekoppeld.', 'Endurain is connected.')); done?.(); return; }
      why.textContent = r === 'key' ? T('Endurain kent deze sleutel niet. Is hij verlopen of ingetrokken? Maak dan een nieuwe.',
        'Endurain does not know this key. Has it expired or been revoked? Then make a new one.')
        : r === 'address' ? T('Dit adres kan Waaier niet bereiken. Je Endurain moet op internet staan, met https op poort 443.',
          'Waaier cannot reach this address. Your Endurain must be on the internet, with https on port 443.')
          : T('Endurain is nu niet bereikbaar. Probeer het straks nog eens.', 'Endurain cannot be reached now. Try again later.');
    };
    key.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
    return [
      h('label', { class: 'field tall' }, h('b', {}, T('Adres van je Endurain', 'Address of your Endurain')), address,
        h('small', {}, T('Op internet, met https: Waaier komt niet bij een adres in je eigen netwerk.',
          'On the internet, with https: Waaier does not reach an address in your own network.'))),
      h('ol', { class: 'how' },
        h('li', {}, T('Open ', 'Open '), security, '.'),
        h('li', {}, T('Kies Sessies en toegang, en dan ‘API-sleutel aanmaken’.', 'Choose Sessions & access, then ‘Create API key’.')),
        h('li', {}, T('Zet bij Machtigingen alleen ', 'Under Permissions, turn on only '),
          h('b', {}, T('Activiteitsbestanden uploaden', 'Upload activity files')),
          T(' aan. Dan kan Waaier ritten toevoegen, en verder niets.', '. Then Waaier can add rides, and nothing else.')),
        h('li', {}, T('Kopieer de sleutel en plak hem hier.', 'Copy the key and paste it here.'))),
      h('label', { class: 'field tall' }, h('b', {}, T('API-sleutel', 'API key')), key),
      byItself('Endurain', want, v => { want = v; draw(); }),
      why,
      btn(T('Koppel Endurain', 'Connect Endurain'), go, { cls: 'go wide' }),
      h('p', { class: 'hint' }, T('Adres en sleutel blijven op dit apparaat. Waaier geeft ze alleen mee als je een rit verstuurt.',
        'The address and key stay on this device. Waaier only passes them along when you send a ride.')),
    ];
  });
}
