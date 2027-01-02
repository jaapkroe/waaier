// The group pass (docs/server.md, "The host's pass"): on a server that asks
// for one a group starts once someone in it has it; riding alone and joining
// are free. It is bought in the phone apps, at the phone's store, whose proof
// goes to the group; the server looks whether it is a real one.
import { net } from '../net.js';
import { T, btn, h, note, sheet } from '../ui.js';
import { APP } from '../where.js';
import { pages } from './help.js';

const link = (href, text) => h('a', { href, target: '_blank', rel: 'noopener' }, text);
const android = () => /Android/.test(navigator.userAgent);
const TERMS = 'https://www.apple.com/legal/internet-services/itunes/dev/stdeula/'; // Apple's own, for an app without others

// To the group I am in, if it has none yet.
const give = proof => { if (proof && net.room?.unpaid) net.send({ t: 'pass', pass: proof }); };

// At each state of the group: mine, by itself, once to each that has none.
let asked = '';
export function showPass(app, r) {
  if (!r.unpaid) { asked = ''; return; }
  const to = r.code + net.you;
  if (!APP?.pass || !app.config.pass || asked === to) return;
  asked = to;
  APP.pass('pass', app.config.pass).then(s => give(s.proof), () => {});
}

export function passSheet(app) {
  const product = app.config.pass;
  let shop = null, busy = true, failed = false;
  const d = sheet(T('De groepspas', 'The group pass', 'Der Gruppenpass', 'Le pass de groupe'), () => [
    h('p', {}, T('Alleen rijden is gratis, en meedoen met een groep ook. Alleen wie een groep begint, heeft een pas nodig. Met één pas rijdt de hele groep.',
      'Riding alone is free, and so is joining a group. Only who starts a group needs a pass. One pass lets the whole group ride.',
      'Allein fahren ist kostenlos, bei einer Gruppe mitmachen auch. Nur wer eine Gruppe startet, braucht einen Pass. Mit einem Pass fährt die ganze Gruppe.',
      'Rouler seul est gratuit, rejoindre un groupe aussi. Seul celui qui lance un groupe a besoin d’un pass. Un seul pass fait rouler tout le groupe.')),
    net.room && !net.room.unpaid && h('p', { role: 'status' }, h('b', {}, T('Deze groep kan starten.', 'This group can start.', 'Diese Gruppe kann starten.',
      'Ce groupe peut partir.'))),
    APP?.pass ? store() : elsewhere(app),
    pages(app),
  ], { live: () => `${net.room?.unpaid} ${busy} ${failed}` });
  const ask = async op => {
    busy = true;
    failed = false;
    d.relive();
    try {
      const s = await APP.pass(op, product);
      if (op !== 'buy') shop = s;
      else if (s.proof) shop = { ...shop, proof: s.proof };
      if (s.pending) note(T('De winkel wacht nog op de betaling. Daarna telt je pas vanzelf.',
        'The store is still waiting for the payment. After that your pass counts by itself.',
        'Der Store wartet noch auf die Zahlung. Danach gilt dein Pass von selbst.', 'Le paiement est en attente. Ton pass comptera ensuite tout seul.'), { ms: 8000 });
      if (op === 'restore' && !s.proof) note(T('De winkel kent geen pas van jou.', 'The store knows no pass of yours.', 'Der Store kennt keinen Pass von dir.',
        'Le store ne trouve aucun pass à toi.'));
      give(s.proof);
    } catch { failed = true; }
    busy = false;
    d.relive();
  };
  // Apple wants the price, the term, how it ends and the terms beside the button.
  function store() {
    if (busy) return h('p', { class: 'hint', role: 'status' }, T('De winkel wordt gevraagd…', 'Asking the store…', 'Der Store wird gefragt…',
      'On interroge le store…'));
    if (shop?.proof) {
      return [h('p', {}, h('b', {}, T('Je hebt de pas.', 'You have the pass.', 'Du hast den Pass.', 'Tu as le pass.')), ' ',
        T('Hij telt vanzelf in elke groep waar je met deze app in zit.', 'It counts by itself in every group you are in with this app.',
          'Er gilt von selbst in jeder Gruppe, in der du mit dieser App bist.', 'Il compte tout seul dans chaque groupe où tu es avec cette application.')), manage()];
    }
    if (failed || !shop?.price) {
      return [h('p', {}, T('De winkel geeft nu geen antwoord.', 'The store does not answer now.', 'Der Store antwortet gerade nicht.',
        'Le store ne répond pas pour l’instant.')),
        btn(T('Probeer het opnieuw', 'Try again', 'Noch einmal versuchen', 'Réessayer'), () => ask('pass'), { cls: 'wide' })];
    }
    const { price, trial } = shop;
    return [
      h('p', {}, h('b', {}, T(`${price} per maand`, `${price} a month`, `${price} im Monat`, `${price} par mois`)),
        trial ? T('. De eerste maand is gratis.', '. The first month is free.', '. Der erste Monat ist kostenlos.', '. Le premier mois est gratuit.') : '.', ' ',
        T('Hij loopt elke maand door, tot je hem opzegt bij de winkel van je telefoon.',
          'It renews every month, until you cancel it at your phone’s store.',
          'Er verlängert sich jeden Monat, bis du ihn im Store deines Handys kündigst.',
          'Il se renouvelle chaque mois, jusqu’à ce que tu le résilies dans le store de ton téléphone.')),
      btn(trial ? T('Begin de gratis maand', 'Start the free month', 'Gratismonat starten', 'Commencer le mois gratuit')
        : T('Neem de pas', 'Get the pass', 'Pass holen', 'Prendre le pass'), () => ask('buy'), { cls: 'go wide' }),
      btn(T('Ik heb de pas al', 'I have the pass already', 'Ich habe den Pass schon', 'J’ai déjà le pass'), () => ask('restore'), { cls: 'wide quiet' }),
      !android() && h('p', { class: 'hint' }, link(TERMS, T('Voorwaarden', 'Terms of use', 'Nutzungsbedingungen', 'Conditions d’utilisation')))];
  }
  if (APP?.pass) ask('pass');
  return d;
}

// Where one stops it: the store's own page.
const manage = () => h('p', { class: 'hint' }, link(android() ? 'https://play.google.com/store/account/subscriptions' : 'https://apps.apple.com/account/subscriptions',
  T('Bekijk of stop je abonnement', 'See or cancel your subscription', 'Abo ansehen oder kündigen', 'Voir ou résilier ton abonnement')));

// In a browser: which app sells it. A phone in the group is enough, this screen stays as it is.
function elsewhere(app) {
  const { ios, android: play } = app.config;
  return [h('p', {}, T('De pas koop je in de Indoor Tourist-app op een telefoon of tablet. Doe daarmee ook mee met je groep: dan telt hij voor iedereen, ook op dit scherm. '
    + 'In een vaste clublink blijft hij tellen, ook zonder die telefoon.',
  'You buy the pass in the Indoor Tourist app on a phone or tablet. Join your group with it too: then it counts for everyone, on this screen as well. '
    + 'In a fixed club link it goes on counting, also without that phone.',
  'Den Pass kaufst du in der App Indoor Tourist auf einem Handy oder Tablet. Mach damit auch bei deiner Gruppe mit: Dann gilt er für alle, auch auf diesem Bildschirm. '
    + 'In einem festen Clublink gilt er weiter, auch ohne das Handy.',
  'Le pass s’achète dans l’application Indoor Tourist, sur un téléphone ou une tablette. Rejoins aussi ton groupe avec elle : il compte alors pour tous, '
    + 'sur cet écran aussi. Avec un lien de club fixe, il reste valable, même sans ce téléphone.')),
  (ios || play) && h('p', { class: 'hint' }, ios && link(ios, T('De app voor iPhone en iPad', 'The app for iPhone and iPad', 'Die App für iPhone und iPad',
    'L’application pour iPhone et iPad')),
    ios && play && ' · ', play && link(play, T('De app voor Android', 'The app for Android', 'Die App für Android', 'L’application pour Android')))];
}
