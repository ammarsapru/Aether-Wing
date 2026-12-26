// Each aircraft's standing and character (plain data, no rendering):
//  ratingOf(ac): a combat rating from 1.0 to 10.0 worked out from the type's stock performance (speed,
//    climb, turn, roll, toughness, gun, radar, lock time) and its traits, so stock jets rank against each other
//    the way the real ones compare. Upgrades raise what a jet can do, not its rating.
//  rankOf(ac): its place by rating in its own generation.
//  notesOf(ac): what real pilots and analysts say it is good and bad at, plus strengths and weaknesses read off
//    its numbers against the rest of its generation.
import { AIRCRAFT } from './data.js?v=118';
import { traitsOf } from './traits.js?v=118';

const W = { speed: .2, accel: .14, turn: .2, roll: .07, hp: .11, gun: .05, radar: .11, lock: .12 };
const TRAIT_BONUS = { tvc: .025, fbw: .015, vtol: .01, stealth: .06, heavy: -.01 };
const GEN_STEALTH = new Set(['g5']);
let _r = null;
function raw(ac) {
  const s = ac.stats, t = traitsOf(ac);
  let v = W.speed * s.speed / 390 + W.accel * s.accel / 82 + W.turn * s.turn / 1.78 + W.roll * s.roll / 5.3 + W.hp * s.hp / 240 + W.gun * s.gun / 28
    + W.radar * s.radar / 6800 + W.lock * (s.lock ? 1.1 / s.lock : 0);
  for (const k of ['tvc', 'fbw', 'vtol', 'heavy']) if (t[k]) v += TRAIT_BONUS[k];
  if (GEN_STEALTH.has(ac.gen)) v += TRAIT_BONUS.stealth;
  if (s.ordnance === 'missiles') v += .03;
  return v;
}
function table() {
  if (_r) return _r;
  const list = AIRCRAFT.filter(a => !a.custom), vals = list.map(raw), lo = Math.min(...vals), hi = Math.max(...vals);
  _r = new Map(list.map((a, i) => [a.id, 1 + 9 * (vals[i] - lo) / (hi - lo)]));
  return _r;
}
export function ratingOf(ac) {
  if (!ac) return 1;
  const T = table();
  if (T.has(ac.id)) return Math.round(T.get(ac.id) * 10) / 10;
  const all = AIRCRAFT.filter(a => !a.custom).map(raw), lo = Math.min(...all), hi = Math.max(...all); // custom builds: same scale
  return Math.round(Math.max(1, Math.min(10, 1 + 9 * (raw(ac) - lo) / (hi - lo))) * 10) / 10;
}
export function rankOf(ac) {
  const peers = AIRCRAFT.filter(a => !a.custom && a.gen === ac.gen).sort((a, b) => ratingOf(b) - ratingOf(a));
  return { n: peers.findIndex(a => a.id === ac.id) + 1, of: peers.length };
}

// What each type is known for. Variants use their parent's notes unless they have their own.
const NOTES = {
  kestrel: { pros: ['Long legs and a fast cruise for a piston fighter', 'Stable gun platform'], cons: ['Liquid-cooled engine: one hit in the radiator can end the flight'] },
  gale: { pros: ['Elliptical wing: one of the tightest turning fighters of its day', 'Light, crisp ailerons at low speed'], cons: ['Ailerons stiffen badly at high speed', 'Short range'] },
  p400: { pros: ['Heavy nose cannon hits hard', 'Good roll rate down low'], cons: ['No high-altitude supercharger: weak up high', 'Tricky spin behaviour'] },
  reisen: { pros: ['Extraordinary low-speed turn', 'Very light and nimble'], cons: ['No armour and no self-sealing tanks: catches fire easily', 'Controls go heavy in a fast dive'] },
  bf109: { pros: ['Strong climb', 'Engine-mounted cannon fires straight down the nose'], cons: ['Cramped cockpit with poor rear view', 'Heavy controls at speed'] },
  fw190: { pros: ['Superb roll rate', 'Tough radial engine and heavy firepower'], cons: ['Abrupt, unforgiving stall', 'Loses power up high'] },
  yak3: { pros: ['Lightest, nimblest fighter at low level', 'Very fast climb down low'], cons: ['Light armament', 'Fragile and short-ranged'] },
  me262: { pros: ['Far faster than any piston fighter', 'Four 30 mm cannon: few hits needed'], cons: ['Slow, fragile engines: careful with the throttle', 'Wide turns'] },
  f86: { pros: ['Excellent all-round handling', 'Radar-ranging gunsight'], cons: ['Light .50 calibre guns need many hits'] },
  mig15: { pros: ['Climbs and turns hard up high', 'Heavy cannon'], cons: ['Slow-firing guns with mismatched ballistics', 'Prone to snap into a spin'] },
  mig17: { pros: ['Very tight turns at low speed', 'Afterburner in the later models'], cons: ['Guns only', 'Stiff controls at high speed'] },
  meteor: { pros: ['Rugged twin-engined airframe'], cons: ['Slow for a jet', 'Compressibility buffet near its top speed'] },
  hunter: { pros: ['Smooth handling and four 30 mm Adens', 'Easy to fly'], cons: ['Short endurance'] },
  mystere: { pros: ['Agile swept-wing fighter'], cons: ['Guns and rockets only'] },
  mig21: { pros: ['Small and hard to see', 'Fast climb and high top speed'], cons: ['Delta wing bleeds speed in a turn', 'Very little fuel and a poor rear view'] },
  f104: { pros: ['Extreme speed and climb: a missile with a man in it', 'Superb acceleration'], cons: ['Tiny wings: turns very wide', 'Unforgiving at low speed'] },
  mirage3: { pros: ['Fast with a strong instantaneous turn', 'Simple and robust'], cons: ['Delta wing loses energy fast in a sustained turn', 'High landing speed'] },
  f100: { pros: ['First fighter supersonic in level flight', 'Tough'], cons: ['Dangerous adverse yaw and pitch-up at low speed'] },
  su7: { pros: ['Very fast and sturdy at low level'], cons: ['Thirsty engine, short range', 'Poor turning'] },
  lightning: { pros: ['Phenomenal climb rate', 'High top speed'], cons: ['Tiny fuel load', 'Only two missiles'] },
  draken: { pros: ['Double delta: fast and agile', 'Built to fly from roads'], cons: ['Super-stall trap at very high alpha'] },
  f4e: { pros: ['Big missile load and a powerful radar', 'Very fast for its size'], cons: ['Turns poorly and bleeds energy', 'Smoky J79s give it away'] },
  mig23: { pros: ['Swing wing: fast when swept, slow-speed lift when spread', 'Good acceleration'], cons: ['Mediocre turning', 'Heavy controls'] },
  mig25: { pros: ['Fastest interceptor ever built', 'Powerful radar'], cons: ['Barely turns', 'Built for straight lines, not dogfights'] },
  mf1: { pros: ['Good low-speed handling for its era', 'Effective radar'], cons: ['Average top-end performance'] },
  f5e: { pros: ['Small, agile and hard to spot', 'Superb roll rate'], cons: ['Short-range radar', 'Only two Sidewinders'] },
  ja37: { pros: ['Strong radar and fast climb', 'Thrust reverser for short landings'], cons: ['Heavy, average turn'] },
  tornado: { pros: ['Swing wing: very fast down low', 'Tough airframe'], cons: ['Poor dogfighter', 'Large target'] },
  jaguar: { pros: ['Rugged and fast at low level'], cons: ['Underpowered', 'Weak radar'] },
  j8: { pros: ['High top speed and climb', 'Big radar in the later models'], cons: ['Turns wide', 'Old airframe design'] },
  mirage5: { pros: ['Fast delta with a strong first turn'], cons: ['Basic avionics', 'Bleeds energy'] },
  a10: { pros: ['Armoured cockpit and redundant controls: takes huge punishment', 'The 30 mm GAU-8 shreds ground targets', 'Tight turns at low speed'], cons: ['Very slow', 'Easy prey for fighters'] },
  su25: { pros: ['Heavily armoured', 'Turns tightly down low'], cons: ['Slow', 'Weak air-to-air sensors'] },
  harrier: { pros: ['Vertical takeoff and landing: hover, then land anywhere flat (J)', 'Can stop dead in the air to make attackers overshoot'], cons: ['Subsonic', 'Short endurance in the hover'] },
  lance: { pros: ['Fly-by-wire: quick, precise response', 'Superb sustained turn and roll'], cons: ['Single engine', 'Small radar compared with heavy fighters'] },
  tejas: { pros: ['Small delta with excellent agility', 'Modern AESA radar'], cons: ['Single engine with modest thrust', 'Limited payload'] },
  thunder: { pros: ['Affordable, agile and easy to fly', 'Good modern avionics'], cons: ['Smoky RD-93 engine is easy to see', 'Modest top speed'] },
  borei: { pros: ['Long range and a big missile load', 'High alpha and excellent turn'], cons: ['Large and easy to spot', 'Older radar'] },
  rafale: { pros: ['Close-coupled canards: superb agility at any speed', 'Excellent sensor fusion'], cons: ['Smaller radar than the heavy fighters'] },
  f35: { pros: ['Stealth: harder to lock on to', 'Best-in-class sensors and fast lock'], cons: ['Not a dogfighter at heart: modest top speed and turn', 'Single engine'] },
  wraith: { pros: ['Stealth and supercruise', 'Thrust vectoring: points its nose at low speed', 'Top of the class in almost everything'], cons: ['Only a few weapons inside the bays'] },
  f15: { pros: ['Never lost in air-to-air combat', 'Powerful radar, huge thrust and a big missile load'], cons: ['Large target', 'Heavier to throw around than lighter fighters'] },
  mig29: { pros: ['Excellent low-speed agility and high alpha', 'Helmet sight for off-bore shots'], cons: ['Short range', 'Smoky engines'] },
  typhoon: { pros: ['Exceptional climb and acceleration', 'Unstable canard-delta: very agile'], cons: ['Bleeds energy in a long turning fight'] },
  f14: { pros: ['Long-range radar and missiles', 'Swing wing: good slow-speed turn'], cons: ['Heavy', 'Older airframe'] },
  j20: { pros: ['Stealthy with long range', 'Strong radar and missiles'], cons: ['Long, heavy airframe: not a close-in dogfighter'] },
  m2k: { pros: ['Delta with fly-by-wire: superb instant turn and roll', 'Good high-altitude performance'], cons: ['Delta wing bleeds energy in a sustained turn'] },
  f18: { pros: ['Excellent high-alpha handling', 'Tough carrier airframe'], cons: ['Slower than most of its peers', 'Loses energy quickly'] },
  gripen: { pros: ['Small, agile and quick to turn around', 'Modern sensors and datalink'], cons: ['Single engine', 'Modest payload'] },
  su30: { pros: ['Thrust vectoring: extreme agility at low speed', 'Big radar and heavy load'], cons: ['Large and heavy'] },
  j10: { pros: ['Canard-delta: very agile', 'Modern AESA radar'], cons: ['Single engine'] },
  su35: { pros: ['Thrust vectoring and super-manoeuvrability', 'Powerful radar and big payload'], cons: ['Large radar cross-section: easy to detect'] },
  kaan: { pros: ['Stealth design with twin engines', 'Modern sensors'], cons: ['Still a prototype: less proven than its rivals'] },
  su75: { pros: ['Light single-engine stealth fighter', 'Agile'], cons: ['Prototype: unproven'] },
  amca: { pros: ['Stealth design with internal bays'], cons: ['Prototype: unproven'] },
  pfx: { pros: ['Stealth design with internal bays'], cons: ['Project: unproven'] },
  su57: { pros: ['Thrust vectoring and super-manoeuvrability', 'Stealthier than earlier Sukhois'], cons: ['Less stealthy than the F-22 or F-35 from some angles'] },
  j35: { pros: ['Stealth with twin engines', 'Agile'], cons: ['Newer, less proven'] },
  mig31: { pros: ['Huge speed and the longest-range radar in the game', 'Long-range missiles'], cons: ['Barely turns: keep it fast and straight'] },
  mig35: { pros: ['Thrust vectoring and an AESA radar', 'Excellent agility'], cons: ['Short range'] },
  f35b: { pros: ['Vertical takeoff and landing: hover, then land anywhere flat (J)', 'Stealth and top-class sensors'], cons: ['Lift fan adds weight: slower and less agile than the F-35A'] },
  j20s: { pros: ['Two-seat stealth: strong sensors'], cons: ['Heavier than the J-20: turns wider'] },
};
const STAT_NOTES = [
  ['speed', 'Fast for its generation', 'Slow for its generation'],
  ['accel', 'Strong acceleration', 'Sluggish acceleration'],
  ['turn', 'Turns tighter than most peers', 'Turns wider than most peers'],
  ['roll', 'Quick roll rate', 'Slow roll rate'],
  ['hp', 'Takes a lot of damage', 'Fragile'],
  ['radar', 'Long radar range', 'Short radar range'],
];
export function notesOf(ac) {
  const base = NOTES[ac.id] ?? NOTES[ac.variantOf] ?? { pros: [], cons: [] };
  const pros = [...base.pros], cons = [...base.cons];
  if (!ac.custom) { // strengths and weaknesses from the numbers: top or bottom quarter of its generation
    const peers = AIRCRAFT.filter(a => !a.custom && a.gen === ac.gen);
    if (peers.length >= 4) for (const [k, good, bad] of STAT_NOTES) {
      const vals = peers.map(a => a.stats[k]).sort((a, b) => a - b), v = ac.stats[k];
      const q1 = vals[Math.floor(vals.length * .25)], q3 = vals[Math.ceil(vals.length * .75) - 1];
      if (v >= q3 && v > q1 && pros.length < 5) pros.push(good); else if (v <= q1 && v < q3 && cons.length < 4) cons.push(bad);
    }
  }
  return { pros, cons };
}
