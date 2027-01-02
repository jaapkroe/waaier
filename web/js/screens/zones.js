// Zones of one's own, for who has them from a test or a trainer: of the power (pzones in store.js) or of the heart (hzones).
// Fetched as the sheet opens: the home page goes without.
import { dial } from '../dial.js';
import { hrBounds, powerBounds } from '../engine/workout.js';
import { changeMe } from '../main.js';
import { myFtp, myMaxHr } from '../session.js';
import { me } from '../store.js';
import { T, ZONES, btn, h, sheet } from '../ui.js';
import { HEART_ZONES, POWER_ZONES } from './rides.js';

const LIMITS = { pzones: [20, 400], hzones: [60, 225] }; // % of the FTP, beats: what the edges lie between

// key: pzones or hzones. done(): after it closes.
export function zonesSheet(key, name, done) {
  const power = key === 'pzones', [lo, hi] = LIMITS[key];
  const now = () => me[key] || (power ? powerBounds().map(x => 100 * x) : hrBounds({ max: myMaxHr(), lthr: me.lthr })).map(Math.round);
  const d = sheet(name, draw => {
    const zones = power ? POWER_ZONES() : HEART_ZONES(), n = zones.length - 1, dials = [];
    // An edge goes no further than leaves room for the others, and takes those along that it meets.
    const put = (i, v) => {
      const had = !!me[key], all = now();
      all[i] = Math.round(v);
      for (let k = i + 1; k < n; k++) all[k] = Math.max(all[k], all[k - 1] + 1);
      for (let k = i - 1; k >= 0; k--) all[k] = Math.min(all[k], all[k + 1] - 1);
      changeMe({ [key]: all });
      for (const x of dials) x.update();
      if (!had) back.hidden = false;
    };
    const back = btn(T('Terug naar standaard', 'Back to standard', 'Zurück zum Standard', 'Revenir au standard'), () => { changeMe({ [key]: null }); draw(); }, { ic: 'undo' });
    back.hidden = !me[key];
    return [
      h('p', { class: 'hint' }, power ? T('Tot hoeveel procent van je FTP elke zone gaat. Trainingen blijven even zwaar.',
        'Up to what share of your FTP each zone goes. Workouts stay as hard.',
        'Bis zu wie viel Prozent deiner FTP jede Zone geht. Trainings bleiben gleich schwer.',
        'Jusqu’à quel pourcentage de ta FTP va chaque zone. Les entraînements restent aussi durs.')
        : T('Zone 5 begint bij je drempelhartslag. Vul je die niet apart in, dan rekenen stamina en plafonds met de grens hier.',
          'Zone 5 starts at your threshold heart rate. If you do not fill that in, stamina and ceilings count with the edge here.',
          'Zone 5 beginnt bei deinem Schwellenpuls. Trägst du ihn nicht ein, rechnen Stamina und Obergrenzen mit der Grenze hier.',
          'La zone 5 commence à ta fréquence au seuil. Si tu ne l’indiques pas, la réserve et les plafonds se règlent sur la limite d’ici.')),
      zones.map((zone, i) => h('div', { class: 'field' }, h('b', { class: 'zone-name' }, h('i', { style: { background: ZONES[i + 1] } }), zone),
        i === n ? h('span', { class: 'hint' }, T('alles daarboven', 'all above', 'alles darüber', 'au-dessus'))
          : dials[i] = dial({ label: zone, named: false, lo: lo + i, hi: hi - n + 1 + i, get: () => now()[i], set: v => put(i, v),
            
            show: v => (power ? [`≤ ${v}%`, `${Math.round((v / 100) * myFtp())} W`] : [`< ${v}`, 'bpm']) }))),
      back,
    ];
  });
  d.addEventListener('close', done);
}
