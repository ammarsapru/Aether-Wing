// Cockpit voice warning system ("Betty"): short spoken callouts through the browser's speech engine.
// Presentation only, so nothing here touches game state. Higher-priority calls cut off lower ones and
// each phrase has its own cooldown so the cockpit never chatters.
import { muted } from './audio.js?v=105';

const SAY = {
  //            English                    Russian (eastern jets, when a Russian voice exists)   priority  cooldown s
  missile:    ['Missile. Missile.',        'Ракета. Ракета.',                  6, 2.5],
  pullUp:     ['Pull up. Pull up.',        'Выведи. Выведи.',                  7, 2.2],
  altitude:   ['Altitude. Altitude.',      'Высота. Высота.',                  5, 4],
  stall:      ['Stall.',                   'Сваливание.',                      5, 3],
  spike:      ['Warning. Radar lock.',     'Внимание. Облучение.',             4, 4],
  flare:      ['Flare.',                   'Ловушки.',                         2, 1.6],
  flareChaff: ['Flare. Chaff.',            'Ловушки. Диполи.',                 2, 1.6],
  chaff:      ['Chaff.',                   'Диполи.',                          2, 1.6],
  cmEmpty:    ['Countermeasures empty.',   'Ловушки израсходованы.',          3, 6],
  cmLow:      ['Flares low.',              'Мало ловушек.',                    1, 30],
  damage:     ['Warning. Damage.',         'Внимание. Повреждение.',           4, 8],
  critical:   ['Warning. Critical damage.', 'Внимание. Критическое повреждение.', 5, 10],
  locked:     ['Target locked.',           'Захват.',                          1, 3],
  mach1:      ['Mach one.',                'Мах один.',                        1, 5],
  mach2:      ['Mach two.',                'Мах два.',                         1, 5],
  splash:     ['Splash.',                  'Цель поражена.',                   1, 2],
  ammo:       ['Missiles empty.',          'Ракеты израсходованы.',            1, 15],
  area:       ['Return to combat area.',   'Вернитесь в зону боя.',            2, 12],
};

let on = true, voices = [], en = null, ru = null, curPri = -1, curEnd = 0;
const last = {};
let syn = null; try { syn = typeof speechSynthesis !== 'undefined' ? speechSynthesis : null; } catch { syn = null; }

function pick() {
  try { voices = syn?.getVoices() ?? []; } catch { voices = []; }
  const of = l => voices.filter(v => v.lang?.toLowerCase().startsWith(l));
  // a clear female voice reads most like a real warning system; fall back to any voice of the language
  const fem = /female|zira|samantha|susan|hazel|karen|moira|tessa|serena|aria|jenny|libby|sonia|victoria|google us english|google uk english female|milena|irina|katya/i;
  const enV = of('en'); en = enV.find(v => fem.test(v.name)) ?? enV.find(v => /en-us/i.test(v.lang)) ?? enV[0] ?? null;
  const ruV = of('ru'); ru = ruV.find(v => fem.test(v.name)) ?? ruV[0] ?? null;
}
try { if (syn) { pick(); syn.onvoiceschanged = pick; } } catch { syn = null; }

export function setVoice(v) { on = v !== false; if (!on) syn?.cancel(); }
export const voiceOn = () => on;

// say a callout; eastern = the jet uses a Russian cockpit (switches language when a Russian voice is installed)
export function callout(key, eastern = false) {
  if (!syn || !on || muted) return;
  const s = SAY[key]; if (!s) return;
  const [txtEn, txtRu, pri, cd] = s, now = performance.now() / 1000;
  if (now - (last[key] ?? -99) < cd) return;
  const busy = syn.speaking && now < curEnd;
  if (busy && pri <= curPri) return; // something as important is still talking
  if (busy) syn.cancel();
  last[key] = now;
  const useRu = eastern && ru, u = new SpeechSynthesisUtterance(useRu ? txtRu : txtEn);
  u.voice = useRu ? ru : en; u.lang = useRu ? 'ru-RU' : 'en-US';
  u.rate = 1.18; u.pitch = 1.05; u.volume = .9;
  curPri = pri; curEnd = now + .25 + u.text.length * .065;
  u.onend = () => { curPri = -1; };
  try { syn.speak(u); } catch { }
}
export function hush() { syn?.cancel(); curPri = -1; }
