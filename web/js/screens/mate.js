// A second screen: a phone beside the laptop, of the rider on it. Their
// numbers, large, and the call on the laptop; no place in the group.
import { elapsed } from '../engine/workout.js';
import { net, spotOf } from '../net.js';
import { T, btn, fill, fmt, h } from '../ui.js';

export function mateScreen(app) {
  const el = h('section', { class: 'mate' });
  const stop = () => { net.drop(); app.go('home'); };
  const refresh = () => {
    const r = net.room;
    if (!r) return;
    const p = r.riders.find(x => x.id === net.you);
    const s = spotOf(net.you);
    const live = r.phase === 'ride' && s && performance.now() - s.at < 5000;
    fill(el,
      h('header', { class: 'bar' }, btn(T('Stoppen', 'Stop'), stop, { ic: 'back', cls: 'quiet tool', 'aria-label': T('Tweede scherm stoppen', 'Stop the second screen') }),
        h('h1', {}, T('Tweede scherm', 'Second screen'))),
      p && h('p', { class: 'hint' }, T(`Van ${p.name}, op de laptop.`, `Of ${p.name}, on the laptop.`)),
      !p ? h('p', { class: 'wait' }, T('Je laptop is niet meer in de groep.', 'Your laptop is no longer in the group.'))
        : live ? h('div', { class: 'mate-nums' },
          num(T('Vermogen', 'Power'), s.power, 'W', 'big'),
          num(T('Doel', 'Target'), s.aim > 0 ? s.aim : '–', 'W'),
          num(T('Van je FTP', 'Of your FTP'), Math.round((100 * s.power) / p.ftp), '%'),
          num(T('Cadans', 'Cadence'), s.cadence || '–', 'rpm'),
          num(T('Hartslag', 'Heart rate'), s.hr || '–', T('slagen', 'bpm')),
          num(T('Snelheid', 'Speed'), (s.speed * 3.6).toFixed(1), 'km/h'),
          num(T('Tijd', 'Time'), fmt.time(Math.max(0, elapsed(r.clock, net.now()))), ''))
          : h('p', { class: 'wait' }, r.phase === 'ride' ? T('Wachten op je laptop…', 'Waiting for your laptop…')
            : T('Klaar. Je getallen komen hier zodra de rit begint.', 'Ready. Your numbers show here once the ride starts.')),
      p && remote(p));
  };
  const timer = setInterval(refresh, 500);
  refresh();
  return { el, refresh, close: () => clearInterval(timer) };
}

const num = (label, value, unit, cls = '') => h('div', { class: 'num ' + cls }, h('b', {}, String(value)), unit && h('small', {}, unit), h('span', {}, label));

// The call is on the laptop; from here it is switched on and off there.
function remote(p) {
  const say = op => net.send({ t: 'remote', op });
  if (!p.call) return btn(T('Bel mee op je laptop', 'Join the call on your laptop'), () => say('call'), { ic: 'cam', cls: 'wide' });
  return h('div', { class: 'row three' },
    btn(T('Microfoon', 'Microphone'), () => say('mic'), { ic: p.call.mic ? 'mic' : 'micOff', 'aria-pressed': String(!!p.call.mic) }),
    btn(T('Camera', 'Camera'), () => say('cam'), { ic: p.call.cam ? 'cam' : 'camOff', 'aria-pressed': String(!!p.call.cam) }),
    btn(T('Ophangen', 'Hang up'), () => say('hangup')));
}
