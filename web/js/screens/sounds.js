// The settings of the sound: how loud the signals and the surroundings are,
// and the voice. One block, for the settings before a ride and in it (me.js).
import { hasVoice, mix, sample, surroundings, volume } from '../sound.js';
import { store } from '../store.js';
import { T, fmt, h, named, stepper, toggle } from '../ui.js';

const STEP = 20; // %

export function soundFields(draw) {
  const level = (label, what, key, now, heard) => h('div', { class: 'field' }, named(label, what),
    stepper(label, now ? fmt.pct(now / 100) : T('uit', 'off', 'aus', 'off'), x => {
      store.set(key, Math.min(100, Math.max(0, now + x * STEP)));
      mix();
      if (heard) sample(heard);
      draw();
    }));
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent);
  return [
    h('h3', {}, T('Geluid', 'Sound', 'Ton', 'Son')),
    level(T('Signalen', 'Signals', 'Signale', 'Signaux'),
      T('Aftellen naar elke stap, de start, klimmen, rondes en de finish.', 'Counting down to each step, the start, climbs, laps and the finish.',
        'Countdown zu jedem Schritt, der Start, Anstiege, Runden und das Ziel.',
        'Le compte à rebours de chaque étape, le départ, les montées, les tours et l’arrivée.'),
      'volume', volume(), 'up'),
    level(T('Omgeving', 'Surroundings', 'Umgebung', 'Ambiance'), T('Wind, banden, regen en wat langs de weg staat. In een gesprek vanzelf zachter.',
      'Wind, tyres, rain and what stands by the road. Softer by itself in a call.',
      'Wind, Reifen, Regen und was am Straßenrand steht. In einem Gespräch von selbst leiser.',
      'Le vent, les pneus, la pluie et ce qui borde la route. Plus bas automatiquement pendant un appel.'), 'ambience', surroundings()),
    // Only where the device has a voice of its own in this language (sound.js).
    hasVoice() && toggle(T('Stem', 'Voice', 'Stimme', 'Voix'), T('Zegt de volgende stap, een klim, de finish en de woorden van de coach. Niet in een gesprek.',
      'Says the next step, a climb, the finish and the coach’s words. Not in a call.',
      'Sagt den nächsten Schritt, einen Anstieg, das Ziel und die Worte des Coachs. Nicht in einem Gespräch.',
      'Annonce l’étape suivante, une montée, l’arrivée et les mots du coach. Pas pendant un appel.'), store.get('voice') === true, v => { store.set('voice', v); draw(); }),
    apple && h('p', { class: 'hint' }, T('Hoor je niets? Zet de stilteknop van je iPhone uit.', 'Hear nothing? Turn off the silent switch of your iPhone.',
      'Hörst du nichts? Schalte den Stummschalter deines iPhones aus.', 'Tu n’entends rien ? Désactive le bouton silencieux de ton iPhone.')),
  ];
}
