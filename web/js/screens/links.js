// Apps koppelen: where rides may go from here, each linked by the rider with keys
// of their own, kept on this device. And what does work for Garmin.
import { store } from '../store.js';
import * as endurain from '../endurain.js';
import * as icu from '../intervals.js';
import * as strava from '../strava.js';
import { T, btn, h, headed, info, note, sheet, toggle } from '../ui.js';
import { HOME } from '../where.js';

// Each ride to it by itself, once linked: chosen for each way out.
export const auto = x => store.get('auto')?.[x] === true;
const setAuto = (x, v) => store.set('auto', { ...store.get('auto'), [x]: v });
const byItself = (name, on, set) => toggle(T(`Elke rit vanzelf naar ${name}`, `Each ride to ${name} by itself`,
  `Jede Fahrt von selbst an ${name}`, `Chaque sortie vers ${name}, automatiquement`),
  T('Zodra je stopt, maar niet van de proeftrainer. Uit: alleen als je hem zelf verstuurt.',
    'As soon as you stop, but not from the demo trainer. Off: only when you send it yourself.',
    'Sobald du aufhörst, aber nicht vom Demo-Trainer. Aus: nur wenn du sie selbst sendest.',
    'Dès que tu t’arrêtes, mais pas avec le home-trainer démo. Désactivé : seulement quand tu l’envoies toi-même.'), on, set);

// What is linked, by name; and whether one asks to be linked again.
export const linkedNames = () => [strava.linked() && 'Strava', icu.linked() && 'intervals.icu', endurain.linked() && 'Endurain'].filter(Boolean);
export const linkAgain = () => strava.again() || endurain.again();

const link = (href, text) => h('a', { href, target: '_blank', rel: 'noopener' }, text);

// The one screen of them all: what each does, linked or not, and each ride
// by itself. changed(): something was linked or unlinked.
export function linkSheet(app, changed) {
  return sheet(T('Apps koppelen', 'Link accounts', 'Konten verknüpfen', 'Lier des comptes'), draw => {
    const redraw = () => { draw(); changed?.(); };
    const service = ({ name, x, what, on, again, connect, off }) => [
      headed('h3', name, info(name, what)),
      h('div', { class: 'field' }, h('span', { class: 'state' }, h('i', { class: 'lamp' + (on ? ' on' : '') }),
        h('span', {}, on ? T('Gekoppeld', 'Linked', 'Verknüpft', 'Lié') : again || T('Niet gekoppeld', 'Not linked', 'Nicht verknüpft', 'Non lié'))),
      on ? btn(T('Ontkoppelen', 'Disconnect', 'Trennen', 'Déconnecter'), () => { off(); redraw(); }, { 'aria-label': T(`${name} ontkoppelen`, `Disconnect ${name}`,
        `${name} trennen`, `Déconnecter ${name}`) })
        : btn(T('Koppelen', 'Connect', 'Verknüpfen', 'Connecter'), connect, { cls: again ? 'go' : '', 'aria-label': T(`${name} koppelen`, `Connect ${name}`,
          `${name} verknüpfen`, `Connecter ${name}`) })),
      on && byItself(name, auto(x), v => { setAuto(x, v); draw(); }),
    ];
    // An app without a server (docs/apps.md): nothing passes a ride on.
    if (!HOME) {
      return [h('p', {}, T('Deze versie van de app heeft geen server, en koppelen gaat via een server. Bewaar na een rit het FIT-bestand: dat leest elke app.',
        'This version of the app has no server, and linking goes through one. Save the FIT file after a ride: any app reads it.',
        'Diese Version der App hat keinen Server, und Verknüpfen geht über einen Server. Speichere nach einer Fahrt die FIT-Datei: Die liest jede App.',
        'Cette version de l’application n’a pas de serveur, et il en faut un pour lier un compte. Enregistre le fichier FIT après une sortie : toute application '
          + 'le lit.'))];
    }
    return [
      h('p', {}, T('Stuur je ritten naar waar je ze bijhoudt: met een tik na de rit, of vanzelf. Wat je hier koppelt, blijft op dit apparaat.',
        'Send your rides to where you keep them: with a tap after the ride, or by themselves. What you link here stays on this device.',
        'Sende deine Fahrten dorthin, wo du sie sammelst: mit einem Tipp nach der Fahrt, oder von selbst. Was du hier verknüpfst, bleibt auf diesem Gerät.',
        'Envoie tes sorties là où tu les suis : d’une touche après la sortie, ou automatiquement. Ce que tu lies ici reste sur cet appareil.')),
      service({ name: 'Strava', x: 'strava', on: strava.linked(), off: strava.unlink, connect: () => stravaSheet(app),
        what: T('Je ritten op Strava, met een paar regels erbij. Met een Strava-app van jezelf, die je één keer aanmaakt.',
          'Your rides on Strava, with a few lines about each. With a Strava app of your own, which you make once.',
          'Deine Fahrten auf Strava, mit ein paar Zeilen dazu. Mit einer eigenen Strava-App, die du einmal anlegst.',
          'Tes sorties sur Strava, avec quelques lignes pour chacune. Avec ta propre application Strava, que tu crées une fois.'),
        again: strava.again() && T('Koppel opnieuw, nu met je eigen Strava-app', 'Link again, now with your own Strava app',
          'Verknüpfe neu, jetzt mit deiner eigenen Strava-App', 'Lie à nouveau, cette fois avec ta propre application Strava') }),
      service({ name: 'intervals.icu', x: 'intervals', on: icu.linked(), off: icu.unlink, connect: () => intervalsSheet(redraw),
        what: T('Je ritten naar intervals.icu. En de training die daar vandaag op je kalender staat, klaar om te rijden bij Trainingen.',
          'Your rides to intervals.icu. And the workout on your calendar there today, ready to ride in Workouts.',
          'Deine Fahrten an intervals.icu. Und das Training, das dort heute in deinem Kalender steht, fahrbereit bei Trainings.',
          'Tes sorties vers intervals.icu. Et l’entraînement du jour de ton calendrier là-bas, prêt à rouler dans Entraînements.') }),
      service({ name: 'Endurain', x: 'endurain', on: endurain.linked(), off: endurain.unlink, connect: () => endurainSheet(redraw),
        what: T('Je ritten naar je eigen Endurain, op internet.', 'Your rides to your own Endurain, on the internet.',
          'Deine Fahrten an dein eigenes Endurain, im Internet.', 'Tes sorties vers ton propre Endurain, sur internet.'),
        again: endurain.again() && T('Vul het adres van je Endurain in; je sleutel is bewaard', 'Fill in the address of your Endurain; your key is kept',
          'Gib die Adresse deines Endurain ein; dein Schlüssel ist gespeichert', 'Indique l’adresse de ton Endurain ; ta clé est conservée') }),
      h('h3', {}, 'Garmin'), garmin(),
    ];
  });
}

// Garmin Connect takes no rides from an app like this one: what does work.
function garmin() {
  return h('ul', { class: 'how hint' },
    h('li', {}, T('Garmin Connect neemt geen ritten aan van andere apps, alleen van partners die Garmin zelf kiest.',
      'Garmin Connect takes no rides from other apps, only from partners Garmin picks itself.',
      'Garmin Connect nimmt keine Fahrten von anderen Apps an, nur von Partnern, die Garmin selbst aussucht.',
      'Garmin Connect n’accepte pas les sorties d’autres applications, seulement de partenaires que Garmin choisit.')),
    h('li', {}, T('Wil je dat een rit meetelt voor je trainingsbelasting en trainingsstatus? Neem hem dan ook op met je Garmin-horloge of -fietscomputer, als binnenrit.',
      'Should a ride count for your training load and training status? Then record it on your Garmin watch or bike computer as well, as an indoor ride.',
      'Soll eine Fahrt für deine Trainingsbelastung und deinen Trainingszustand zählen? Zeichne sie dann auch mit deiner Garmin-Uhr oder deinem Garmin-Radcomputer '
        + 'auf, als Indoor-Fahrt.',
      'Tu veux qu’une sortie compte pour ta charge et ton statut d’entraînement ? Enregistre-la aussi avec ta montre ou ton compteur Garmin, comme sortie en '
        + 'intérieur.')),
    h('li', {}, T('Zelf kan ook: na de rit zet Zet op Garmin het FIT-bestand klaar en opent het importeren bij Garmin Connect. Daar staat de rit dan, '
      + 'maar voor je belasting telt hij meestal niet.',
    'Or yourself: after the ride, Send to Garmin saves the FIT file and opens the import at Garmin Connect. The ride is there then, '
      + 'but it usually does not count for your load.',
    'Selbst geht auch: Nach der Fahrt legt An Garmin senden die FIT-Datei bereit und öffnet den Import bei Garmin Connect. Dort steht die Fahrt dann, aber für deine '
      + 'Belastung zählt sie meist nicht.',
    'Ou toi-même : après la sortie, Envoyer à Garmin enregistre le fichier FIT et ouvre l’import de Garmin Connect. La sortie y est alors, mais en général elle ne '
      + 'compte pas dans ta charge.')),
    h('li', {}, T('Van Strava of intervals.icu gaat een rit niet verder naar Garmin. Wel zet intervals.icu de trainingen van je kalender op je Garmin.',
      'From Strava or intervals.icu a ride goes no further to Garmin. intervals.icu does put the workouts on your calendar on your Garmin.',
      'Von Strava oder intervals.icu geht eine Fahrt nicht weiter an Garmin. intervals.icu bringt aber die Trainings aus deinem Kalender auf deinen Garmin.',
      'De Strava ou intervals.icu, une sortie ne va pas plus loin vers Garmin. En revanche, intervals.icu met les entraînements de ton calendrier sur ton Garmin.')));
}

// Strava: the rider's own Strava app, made once; then to Strava to let it in.
export function stravaSheet() {
  const mine = strava.app();
  let [id, secret, want] = [mine?.id || '', mine?.secret || '', auto('strava')];
  const host = new URL(HOME).hostname;
  sheet(T('Strava koppelen', 'Connect Strava', 'Strava verknüpfen', 'Connecter Strava'), draw => {
    const field = (label, o) => h('input', { class: 'text wide', autocomplete: 'off', autocapitalize: 'off', spellcheck: false, 'aria-label': label, ...o });
    const who = field('Client ID', { value: id, inputmode: 'numeric', placeholder: '12345', oninput: () => { id = who.value; } });
    const key = field('Client Secret', { type: 'password', value: secret, oninput: () => { secret = key.value; } });
    const why = h('p', { class: 'hint', role: 'status' });
    const copy = async () => {
      try { await navigator.clipboard.writeText(host); note(T('Gekopieerd.', 'Copied.', 'Kopiert.', 'Copié.')); }
      catch { note(T('Kopiëren lukt niet: selecteer het.', 'Copying does not work: select it.',
        'Kopieren klappt nicht: Markiere es.', 'Impossible de copier : sélectionne-le.'), { kind: 'bad' }); }
    };
    const go = () => {
      const [i, s] = [strava.tidy(id), strava.tidy(secret)];
      if (!strava.looksRight(i, s)) {
        why.textContent = T('Dit lijken geen Client ID en Client Secret van Strava. Het ID is een getal, het secret een lange reeks letters en cijfers.',
          'These do not look like a Client ID and Client Secret of Strava. The ID is a number, the secret a long string of letters and digits.',
          'Das sieht nicht nach Client ID und Client Secret von Strava aus. Die ID ist eine Zahl, das Secret eine lange Reihe aus Buchstaben und Ziffern.',
          'Cela ne ressemble pas à un Client ID et un Client Secret de Strava. L’ID est un nombre, le secret une longue suite de lettres et de chiffres.');
        (/^\d+$/.test(i) ? key : who).focus();
        return;
      }
      setAuto('strava', want);
      strava.connect(i, s);
    };
    key.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
    return [
      h('p', {}, T('Indoor Tourist zet je ritten op Strava met een Strava-app van jezelf. Die maak je één keer aan; Strava vraagt daarvoor een abonnement.',
        'Indoor Tourist puts your rides on Strava with a Strava app of your own. You make it once; Strava asks for a subscription for it.',
        'Indoor Tourist bringt deine Fahrten mit einer eigenen Strava-App auf Strava. Die legst du einmal an; Strava verlangt dafür ein Abo.',
        'Indoor Tourist met tes sorties sur Strava avec ta propre application Strava. Tu la crées une fois ; Strava demande pour cela un abonnement.')),
      h('ol', { class: 'how' },
        h('li', {}, T('Open ', 'Open ', 'Öffne ', 'Ouvre '),
          link('https://www.strava.com/settings/api', T('je API-instellingen bij Strava', 'your API settings at Strava',
            'deine API-Einstellungen bei Strava', 'tes réglages API chez Strava')), '.'),
        h('li', {}, T('Maak een app. Naam, categorie en website kies je zelf. Bij Authorization Callback Domain vul je in:',
          'Create an app. Name, category and website are yours to choose. Under Authorization Callback Domain fill in:',
          'Lege eine App an. Name, Kategorie und Website wählst du selbst. Bei Authorization Callback Domain trägst du ein:',
          'Crée une application. Nom, catégorie et site web sont libres. Sous Authorization Callback Domain, indique :'),
        h('span', { class: 'copy' }, h('b', { class: 'literal' }, host), btn(T('Kopieer', 'Copy', 'Kopieren', 'Copier'),
          copy, { cls: 'quiet', 'aria-label': T(`Kopieer ${host}`, `Copy ${host}`, `${host} kopieren`, `Copier ${host}`) }))),
        h('li', {}, T('Neem de Client ID en het Client Secret over (tik bij het secret op Show).', 'Copy the Client ID and the Client Secret here (tap Show by the secret).',
          'Übernimm die Client ID und das Client Secret (tippe beim Secret auf Show).',
          'Recopie le Client ID et le Client Secret (touche Show à côté du secret).'))),
      h('label', { class: 'field tall' }, h('b', {}, 'Client ID'), who),
      h('label', { class: 'field tall' }, h('b', {}, 'Client Secret'), key),
      byItself('Strava', want, v => { want = v; draw(); }),
      why,
      btn(T('Naar Strava', 'To Strava', 'Zu Strava', 'Vers Strava'), go, { cls: 'go wide' }),
      h('p', { class: 'hint' }, T('Daar laat je je app toe, en dan kom je hier terug. ID, secret en de sleutels van Strava blijven op dit apparaat: '
        + 'Indoor Tourist geeft ze alleen mee om te koppelen en als je een rit verstuurt.',
      'There you let your app in, and then you come back here. The ID, the secret and Strava’s keys stay on this device: '
        + 'Indoor Tourist only passes them along to link, and when you send a ride.',
      'Dort lässt du deine App zu, und dann kommst du hierher zurück. ID, Secret und die Schlüssel von Strava bleiben auf diesem Gerät: Indoor Tourist gibt sie nur zum '
        + 'Verknüpfen mit und wenn du eine Fahrt sendest.',
      'Là, tu autorises ton application, puis tu reviens ici. L’ID, le secret et les clés de Strava restent sur cet appareil : Indoor Tourist ne les transmet que pour '
        + 'lier le compte et quand tu envoies une sortie.')),
    ];
  });
}

// intervals.icu: the rider copies their athlete id and API key from its
// settings. done() after it worked.
export function intervalsSheet(done) {
  let [id, key, want] = ['', '', false];
  sheet(T('intervals.icu koppelen', 'Connect intervals.icu', 'intervals.icu verknüpfen', 'Connecter intervals.icu'), (draw, close) => {
    const field = (label, o) => h('input', { class: 'text wide', autocomplete: 'off', autocapitalize: 'off', spellcheck: false, 'aria-label': label, ...o });
    const who = field(T('Atleet-ID', 'Athlete ID', 'Athleten-ID', 'ID d’athlète'), { value: id, placeholder: 'i12345', oninput: () => { id = who.value; } });
    const secret = field(T('API-sleutel', 'API key', 'API-Schlüssel', 'Clé API'), { type: 'password', value: key, oninput: () => { key = secret.value; } });
    const why = h('p', { class: 'hint', role: 'status' });
    const go = async () => {
      const [i, k] = [icu.tidyId(id), icu.tidyKey(key)];
      if (!icu.looksRight(i, k)) {
        why.textContent = T('Dit lijken geen atleet-ID en sleutel van intervals.icu. Het ID is een i met cijfers, zoals i12345.',
          'These do not look like an athlete ID and key of intervals.icu. The ID is an i with digits, such as i12345.',
          'Das sieht nicht nach Athleten-ID und Schlüssel von intervals.icu aus. Die ID ist ein i mit Ziffern, wie i12345.',
          'Cela ne ressemble pas à un ID d’athlète et une clé d’intervals.icu. L’ID est un i suivi de chiffres, comme i12345.');
        (/^i\d+$/.test(i) ? secret : who).focus();
        return;
      }
      why.textContent = T('Even kijken bij intervals.icu…', 'Checking with intervals.icu…', 'Frage bei intervals.icu nach…', 'Vérification chez intervals.icu…');
      const r = await icu.link(i, k);
      if (r === 'ok') { setAuto('intervals', want); close(); note(T('intervals.icu is gekoppeld.', 'intervals.icu is connected.',
        'intervals.icu ist verknüpft.', 'intervals.icu est connecté.')); done?.(); return; }
      why.textContent = r === 'key' ? T('intervals.icu kent deze twee niet samen. Kijk of je het ID en de hele sleutel hebt.',
        'intervals.icu does not know these two together. Check that you have the ID and the whole key.',
        'intervals.icu kennt diese beiden nicht zusammen. Prüfe, ob du die ID und den ganzen Schlüssel hast.',
        'intervals.icu ne connaît pas ces deux-là ensemble. Vérifie que tu as l’ID et la clé entière.')
        : T('intervals.icu is nu niet bereikbaar. Probeer het straks nog eens.', 'intervals.icu cannot be reached now. Try again later.',
          'intervals.icu ist gerade nicht erreichbar. Versuch es später noch einmal.',
          'intervals.icu est injoignable pour le moment. Réessaie plus tard.');
    };
    secret.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
    return [
      h('ol', { class: 'how' },
        h('li', {}, T('Open je ', 'Open your ', 'Öffne deine ', 'Ouvre tes '),
          link('https://intervals.icu/settings', T('instellingen bij intervals.icu', 'settings at intervals.icu',
            'Einstellungen bei intervals.icu', 'réglages chez intervals.icu')), '.'),
        h('li', {}, T('Onder Developer Settings staan je Athlete ID en je API Key. Tik bij de sleutel op View.',
          'Under Developer Settings are your Athlete ID and your API Key. Tap View by the key.',
          'Unter Developer Settings stehen deine Athlete ID und dein API Key. Tippe beim Schlüssel auf View.',
          'Sous Developer Settings se trouvent ton Athlete ID et ton API Key. Touche View à côté de la clé.')),
        h('li', {}, T('Neem ze hier over.', 'Copy them here.', 'Übernimm sie hier.', 'Recopie-les ici.'))),
      h('label', { class: 'field tall' }, h('b', {}, T('Atleet-ID', 'Athlete ID', 'Athleten-ID', 'ID d’athlète')), who),
      h('label', { class: 'field tall' }, h('b', {}, T('API-sleutel', 'API key', 'API-Schlüssel', 'Clé API')), secret),
      byItself('intervals.icu', want, v => { want = v; draw(); }),
      why,
      btn(T('Koppel intervals.icu', 'Connect intervals.icu', 'intervals.icu verknüpfen', 'Connecter intervals.icu'), go, { cls: 'go wide' }),
      h('p', { class: 'hint' }, T('ID en sleutel blijven op dit apparaat. Indoor Tourist geeft ze alleen mee als je een rit verstuurt of je trainingen van vandaag ophaalt. '
        + 'De sleutel opent je hele intervals.icu: geef je dit apparaat weg, ontkoppel dan en maak er daar een nieuwe.',
      'The ID and key stay on this device. Indoor Tourist only passes them along when you send a ride or fetch your workouts of today. '
        + 'The key opens all of your intervals.icu: if you give this device away, disconnect and make a new one there.',
      'ID und Schlüssel bleiben auf diesem Gerät. Indoor Tourist gibt sie nur mit, wenn du eine Fahrt sendest oder deine Trainings von heute holst. Der Schlüssel öffnet dein '
        + 'ganzes intervals.icu: Gibst du dieses Gerät weg, trenne die Verknüpfung und erstelle dort einen neuen.',
      'L’ID et la clé restent sur cet appareil. Indoor Tourist ne les transmet que quand tu envoies une sortie ou récupères tes entraînements du jour. La clé ouvre tout '
        + 'ton intervals.icu : si tu donnes cet appareil, déconnecte et crée une nouvelle clé là-bas.')),
    ];
  });
}

// The rider's own Endurain, on the internet: its address, and an API key
// made there. done() after it worked.
export function endurainSheet(done) {
  let [at, typed, want] = [endurain.own(), endurain.kept(), auto('endurain')];
  sheet(T('Endurain koppelen', 'Connect Endurain', 'Endurain verknüpfen', 'Connecter Endurain'), (draw, close) => {
    // The link to its settings follows the address as it is typed.
    const security = h('a', { target: '_blank', rel: 'noopener' },
      T('Beveiliging in je Endurain', 'Security in your Endurain', 'die Sicherheit in deinem Endurain', 'la sécurité dans ton Endurain'));
    const aim = () => {
      const b = endurain.where(at);
      if (b) security.href = b + '/settings/security';
      else security.removeAttribute('href');
    };
    aim();
    const address = h('input', { class: 'text wide', type: 'url', inputmode: 'url', autocomplete: 'off', autocapitalize: 'off', spellcheck: false,
      value: at, placeholder: 'https://endurain.example.org', 'aria-label': T('Adres van je Endurain', 'Address of your Endurain',
        'Adresse deines Endurain', 'Adresse de ton Endurain'),
      oninput: () => { at = address.value; aim(); } });
    const key = h('input', { class: 'text wide', type: 'password', autocomplete: 'off', autocapitalize: 'off', spellcheck: false,
      value: typed, placeholder: 'endurain_…', 'aria-label': T('API-sleutel', 'API key', 'API-Schlüssel', 'Clé API'), oninput: () => { typed = key.value; } });
    const why = h('p', { class: 'hint', role: 'status' });
    const go = async () => {
      const k = endurain.tidy(key.value);
      const mine = endurain.where(at);
      if (!mine) {
        why.textContent = at.trim() ? T('Dit adres kan Indoor Tourist niet gebruiken. Het begint met https:// en heeft geen poort of pad, zoals https://endurain.example.org.',
          'Indoor Tourist cannot use this address. It starts with https:// and has no port or path, such as https://endurain.example.org.',
          'Diese Adresse kann Indoor Tourist nicht benutzen. Sie beginnt mit https:// und hat keinen Port oder Pfad, wie https://endurain.example.org.',
          'Indoor Tourist ne peut pas utiliser cette adresse. Elle commence par https:// et n’a ni port ni chemin, comme https://endurain.example.org.')
          : T('Vul het adres van je Endurain in.', 'Fill in the address of your Endurain.', 'Gib die Adresse deines Endurain ein.', 'Indique l’adresse de ton Endurain.');
        address.focus();
        return;
      }
      if (!endurain.looksRight(k)) {
        why.textContent = T('Dit lijkt geen Endurain-sleutel. Die begint met endurain_ en is 52 tekens lang.',
          'This does not look like an Endurain key. It starts with endurain_ and is 52 characters long.',
          'Das sieht nicht nach einem Endurain-Schlüssel aus. Der beginnt mit endurain_ und ist 52 Zeichen lang.',
          'Cela ne ressemble pas à une clé Endurain. Elle commence par endurain_ et compte 52 caractères.');
        key.focus();
        return;
      }
      why.textContent = T('Even kijken bij Endurain…', 'Checking with Endurain…', 'Frage bei Endurain nach…', 'Vérification chez Endurain…');
      const r = await endurain.link(k, mine);
      if (r === 'ok') { setAuto('endurain', want); close(); note(T('Endurain is gekoppeld.', 'Endurain is connected.',
        'Endurain ist verknüpft.', 'Endurain est connecté.')); done?.(); return; }
      why.textContent = r === 'key' ? T('Endurain kent deze sleutel niet. Is hij verlopen of ingetrokken? Maak dan een nieuwe.',
        'Endurain does not know this key. Has it expired or been revoked? Then make a new one.',
        'Endurain kennt diesen Schlüssel nicht. Ist er abgelaufen oder widerrufen? Erstelle dann einen neuen.',
        'Endurain ne connaît pas cette clé. A-t-elle expiré ou été révoquée ? Alors crée-en une nouvelle.')
        : r === 'address' ? T('Dit adres kan Indoor Tourist niet bereiken. Je Endurain moet op internet staan, met https op poort 443.',
          'Indoor Tourist cannot reach this address. Your Endurain must be on the internet, with https on port 443.',
          'Diese Adresse kann Indoor Tourist nicht erreichen. Dein Endurain muss im Internet stehen, mit https auf Port 443.',
          'Indoor Tourist ne peut pas joindre cette adresse. Ton Endurain doit être sur internet, en https sur le port 443.')
          : T('Endurain is nu niet bereikbaar. Probeer het straks nog eens.', 'Endurain cannot be reached now. Try again later.',
            'Endurain ist gerade nicht erreichbar. Versuch es später noch einmal.', 'Endurain est injoignable pour le moment. Réessaie plus tard.');
    };
    key.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
    return [
      h('label', { class: 'field tall' }, h('b', {}, T('Adres van je Endurain', 'Address of your Endurain',
        'Adresse deines Endurain', 'Adresse de ton Endurain')), address,
        h('small', {}, T('Op internet, met https: Indoor Tourist komt niet bij een adres in je eigen netwerk.',
          'On the internet, with https: Indoor Tourist does not reach an address in your own network.',
          'Im Internet, mit https: Eine Adresse in deinem eigenen Netzwerk erreicht Indoor Tourist nicht.',
          'Sur internet, en https : Indoor Tourist n’atteint pas une adresse de ton propre réseau.'))),
      h('ol', { class: 'how' },
        h('li', {}, T('Open ', 'Open ', 'Öffne ', 'Ouvre '), security, '.'),
        h('li', {}, T('Kies Sessies en toegang, en dan ‘API-sleutel aanmaken’.', 'Choose Sessions & access, then ‘Create API key’.',
          'Wähle „Sessions & access“ und dann „Create API key“.', 'Choisis « Sessions & access », puis « Create API key ».')),
        h('li', {}, T('Zet bij Machtigingen alleen ', 'Under Permissions, turn on only ', 'Schalte bei den Berechtigungen nur ', 'Dans les autorisations, n’active que '),
          h('b', {}, T('Activiteitsbestanden uploaden', 'Upload activity files', 'Upload activity files', 'Upload activity files')),
          T(' aan. Dan kan Indoor Tourist ritten toevoegen, en verder niets.', '. Then Indoor Tourist can add rides, and nothing else.',
            ' ein. Dann kann Indoor Tourist Fahrten hinzufügen, und sonst nichts.', '. Indoor Tourist peut alors ajouter des sorties, et rien d’autre.')),
        h('li', {}, T('Kopieer de sleutel en plak hem hier.', 'Copy the key and paste it here.',
          'Kopiere den Schlüssel und füge ihn hier ein.', 'Copie la clé et colle-la ici.'))),
      h('label', { class: 'field tall' }, h('b', {}, T('API-sleutel', 'API key', 'API-Schlüssel', 'Clé API')), key),
      byItself('Endurain', want, v => { want = v; draw(); }),
      why,
      btn(T('Koppel Endurain', 'Connect Endurain', 'Endurain verknüpfen', 'Connecter Endurain'), go, { cls: 'go wide' }),
      h('p', { class: 'hint' }, T('Adres en sleutel blijven op dit apparaat. Indoor Tourist geeft ze alleen mee als je een rit verstuurt.',
        'The address and key stay on this device. Indoor Tourist only passes them along when you send a ride.',
        'Adresse und Schlüssel bleiben auf diesem Gerät. Indoor Tourist gibt sie nur mit, wenn du eine Fahrt sendest.',
        'L’adresse et la clé restent sur cet appareil. Indoor Tourist ne les transmet que quand tu envoies une sortie.')),
    ];
  });
}
