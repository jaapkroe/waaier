// After the ride: the numbers, and where they go. And the rides before it.
import { encode } from '../engine/fit.js';
import { rampFtp } from '../engine/workout.js';
import { changeMe } from '../main.js';
import { net } from '../net.js';
import { rides } from '../store.js';
import { connect, linked, upload } from '../strava.js';
import { T, btn, fill, fmt, h, note } from '../ui.js';
import { powerBars } from './graphs.js';

const GARMIN = 'https://connect.garmin.com/app/import-data';

export function summary(app, { ride, fresh }) {
  const el = h('section', { class: 'page' });
  const s = ride.stats;
  const m = ride.meta;
  let sending = '';
  const stat = (v, unit, label) => h('div', { class: 'stat' }, h('strong', {}, v, unit && h('small', {}, unit)), h('span', {}, label));
  const ftp = m.test && s.best60 ? rampFtp(s.best60) : 0;

  const strava = async () => {
    if (!linked()) { connect(); return; }
    sending = T('Bezig met versturen…', 'Sending…');
    refresh();
    try {
      ride.strava = String(await upload(ride));
      note(T('Staat op Strava.', 'It is on Strava.'));
    } catch (e) {
      if (e.message === 'duplicate') { ride.strava = 'yes'; note(T('Deze rit stond al op Strava.', 'This ride was on Strava already.')); }
      else note(e.message === 'link' ? T('Koppel Strava opnieuw en verstuur dan nog eens.', 'Connect Strava again, then send once more.') : e.message === 'busy' ? T('Strava is nog bezig. Kijk daar over een minuut.', 'Strava is still working. Look there in a minute.') : T('Versturen lukt niet. De rit blijft hier bewaard.', 'Sending failed. The ride stays saved here.') + ` (${e.message})`, { ms: 6000, kind: 'bad' });
    }
    if (ride.strava) await rides.put(ride);
    sending = '';
    refresh();
  };
  const save = () => {
    const a = h('a', { href: URL.createObjectURL(new Blob([encode(ride)], { type: 'application/octet-stream' })), download: `waaier-${new Date(ride.id).toISOString().slice(0, 16).replace(/[T:]/g, '-')}.fit` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  };

  function refresh() {
    fill(el,
      h('header', { class: 'bar' }, btn(T('Terug', 'Back'), () => app.go(fresh ? (net.room ? 'lobby' : 'home') : 'rides'), { ic: 'back', bare: true, cls: 'quiet' }), h('h1', {}, m.name)),
      h('p', { class: 'when' }, fmt.date(ride.id), m.partners?.length ? T(', met ', ', with ') + m.partners.join(', ') : '', '. ', fresh && T('Bewaard op dit apparaat.', 'Saved on this device.')),
      h('div', { class: 'stats main' }, stat(fmt.time(s.secs), '', T('gereden', 'ridden')), stat(fmt.km(s.dist), 'km', T('afstand', 'distance')), stat(s.power, 'W', T('gemiddeld', 'average'))),
      h('div', { class: 'board' }, powerBars(ride.samples.map(x => x[1]), m.ftp || 200), h('p', { class: 'hint' }, T(`Vermogen. De lijn is je FTP, ${m.ftp} W.`, `Power. The line is your FTP, ${m.ftp} W.`))),
      ftp > 0 && h('div', { class: 'board alert' }, h('p', {}, h('b', {}, T(`Je FTP volgens deze test: ${ftp} W. `, `Your FTP by this test: ${ftp} W. `)), T('Dat is 75% van je beste minuut.', 'That is 75% of your best minute.')), btn(T(`Reken voortaan met ${ftp} W`, `Use ${ftp} W from now on`), () => { changeMe({ ftp }); note(T('Aangepast.', 'Changed.')); }, { cls: 'go' })),
      h('div', { class: 'stats' },
        stat(s.np, 'W', T('genormaliseerd', 'normalized')), stat(fmt.pct(s.if), '', T('van je FTP', 'of your FTP')), stat(s.tss, '', T('trainingsbelasting (TSS)', 'training load (TSS)')), stat(s.kj, 'kJ', T('arbeid', 'work')),
        s.hr > 0 && stat(s.hr, 'bpm', T('hartslag', 'heart rate')), s.cadence > 0 && stat(s.cadence, 'rpm', T('trapfrequentie', 'cadence')), s.up > 5 && stat(s.up, 'm', T('geklommen', 'climbed')), m.lead > 0 && stat(fmt.time(m.lead), '', T('op kop', 'in the lead'))),
      h('div', { class: 'send' },
        app.config.strava && (ride.strava ? h('p', { class: 'done' }, T('Op Strava gezet', 'On Strava')) : btn(sending || (linked() ? T('Zet op Strava', 'Send to Strava') : T('Koppel Strava', 'Connect Strava')), strava, { cls: 'go wide', disabled: !!sending })),
        btn(T('Bewaar als FIT-bestand', 'Save as FIT file'), save, { ic: 'download', cls: 'wide' }),
        h('p', { class: 'hint' }, T('Garmin neemt ritten alleen als bestand aan. Bewaar het FIT-bestand en kies het op ', 'Garmin only takes rides as a file. Save the FIT file and pick it at '), h('a', { href: GARMIN, target: '_blank', rel: 'noopener' }, T('Garmin Connect, gegevens importeren', 'Garmin Connect, import data')), '.')));
  }
  refresh();
  return { el, refresh };
}

export function list(app) {
  const el = h('section', { class: 'page' });
  const refresh = async () => {
    const all = await rides.all().catch(() => []);
    fill(el, h('header', { class: 'bar' }, btn(T('Terug', 'Back'), () => app.go('home'), { ic: 'back', bare: true, cls: 'quiet' }), h('h1', {}, T('Mijn ritten', 'My rides'))),
      !all.length && h('p', { class: 'empty' }, T('Nog geen ritten. Na je eerste rit staat hij hier.', 'No rides yet. Your first one will be here.')),
      all.map(r => h('div', { class: 'list-row board' }, h('button', { type: 'button', class: 'pick', onclick: () => app.go('summary', { ride: r }) }, h('span', { class: 'grow' }, h('b', {}, r.meta.name), h('small', {}, fmt.date(r.id))), h('span', { class: 'nums' }, fmt.time(r.stats.secs)), h('span', { class: 'nums' }, r.stats.power + ' W')),
        btn(T('Verwijder rit', 'Delete ride'), async () => { if (confirm(T('Deze rit voorgoed verwijderen?', 'Delete this ride for good?'))) { await rides.drop(r.id); refresh(); } }, { ic: 'trash', bare: true, cls: 'quiet' }))));
  };
  refresh();
  return { el };
}
