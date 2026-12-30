// Aircraft and part catalogue. Figures are loosely based on public specs of real
// aircraft classes, scaled for arcade play. Names, liveries and art are original.
import { traitsOf } from './traits.js?v=134';
import { airframeOf } from './airframes.js?v=134';
import { COMBAT } from './combat.js?v=134';

// Every upgradeable subsystem, per era. Each has three variants (Mk I-III) with
// a real-world-style name, a visible model change and a gameplay effect.
export const SLOT_DEFS = {
  prop: [
    { id: 'engine', name: 'Engine', group: 'Propulsion', fx: 'Top speed, acceleration',
      opts: ['V12 inline · 1,200 hp', 'V12, two-stage supercharger · 1,600 hp', 'V12, water-methanol boost · 2,000 hp'] },
    { id: 'propeller', name: 'Propeller', group: 'Propulsion', fx: 'Acceleration, low-speed turning',
      opts: ['3-blade constant-speed', '4-blade wide-chord', '5-blade paddle'] },
    { id: 'wings', name: 'Wings', group: 'Airframe', fx: 'Turn rate, roll rate',
      opts: ['Standard wing', 'Clipped tips, landing light', 'Wing fences, leading-edge cuffs'] },
    { id: 'airframe', name: 'Tail and frame', group: 'Airframe', fx: 'Hull strength, stability',
      opts: ['Standard tail', 'Reinforced fin leading edges', 'Stressed-skin frame, tail plates'] },
    { id: 'armor', name: 'Armour', group: 'Airframe', fx: 'Damage taken',
      opts: ['No armour', 'Pilot plate, dorsal fillet', 'Armoured cowl, self-sealing tanks'] },
    { id: 'fuel', name: 'Fuel tanks', group: 'Airframe', fx: 'Boost (WEP) duration',
      opts: ['Internal tanks only', '1 × centreline drop tank', '2 × underwing drop tanks'] },
    { id: 'guns', name: 'Guns', group: 'Weapons', fx: 'Gun damage, rate of fire',
      opts: ['4 × 12.7 mm MG', '6 × 12.7 mm MG', '2 × 20 mm cannon + 6 × 12.7 mm'] },
    { id: 'ordnance', name: 'Rockets', group: 'Weapons', fx: 'Rocket count',
      opts: ['2 × unguided rockets', '4 × rockets on rails', '6 × rockets, zero-length rails'] },
    { id: 'sight', name: 'Gunsight', group: 'Sensors', fx: 'Lead indicator range, accuracy',
      opts: ['Fixed ring-and-bead sight', 'Reflector gunsight', 'Gyro lead-computing sight'] },
    { id: 'radar', name: 'Radar', group: 'Sensors', fx: 'Detection range',
      opts: ['Visual spotting only', 'Tail-warning receiver', 'Airborne intercept radar pod'] },
    { id: 'cm', name: 'Countermeasures', group: 'Defence', fx: 'Break enemy pursuit (V)',
      opts: ['None fitted', 'Window chaff bundles × 2', 'Chaff × 3 + smoke canisters'] },
  ],
  jet: [
    { id: 'engine', name: 'Engine', group: 'Propulsion', fx: 'Top speed, acceleration, burner colour',
      opts: ['Low-bypass turbofan · 105 kN', 'Uprated turbofan · 129 kN', 'Supercruise turbofan · 156 kN'] },
    { id: 'nozzle', name: 'Nozzle', group: 'Propulsion', fx: 'Turn rate, burner thrust',
      opts: ['Fixed convergent nozzle', 'Variable petal nozzle', 'Thrust-vectoring nozzle'] },
    { id: 'wings', name: 'Wings', group: 'Airframe', fx: 'Turn rate, roll rate',
      opts: ['Standard wing and LERX', 'Leading-edge flaps, painted tips', 'Vortex fences, high-AoA strakes'] },
    { id: 'airframe', name: 'Airframe', group: 'Airframe', fx: 'Hull strength',
      opts: ['Standard airframe', 'Reinforced tails', 'Composite dorsal armour'] },
    { id: 'fuel', name: 'Fuel', group: 'Airframe', fx: 'Afterburner duration',
      opts: ['Internal fuel', 'Conformal fuel tanks', 'CFTs + centreline tank'] },
    { id: 'radar', name: 'Radar', group: 'Sensors', fx: 'Detection range, lock time',
      opts: ['Pulse-Doppler, mechanical scan', 'Passive ESA (PESA)', 'Active ESA (AESA)'] },
    { id: 'sensors', name: 'IR sensors', group: 'Sensors', fx: 'Lock cone width',
      opts: ['Radar warning receiver only', 'IRST sensor ball', 'IRST + targeting pod'] },
    { id: 'missiles', name: 'Missile stack', group: 'Weapons', fx: 'Missile count and reach',
      opts: ['2 × short-range IR', '2 × SR IR + 2 × medium-range radar', '2 × SR IR + 4 × medium-range radar'] },
    { id: 'gun', name: 'Gun', group: 'Weapons', fx: 'Gun damage, rate of fire',
      opts: ['20 mm rotary cannon', '25 mm five-barrel rotary', '30 mm high-velocity cannon'] },
    { id: 'cm', name: 'Countermeasures', group: 'Defence', fx: 'Decoys and enemy lock time',
      opts: ['Flares × 3', 'Flares + chaff × 5', 'Flares, chaff + ECM jammer pod'] },
  ],
};
// Radial-engine airframes get their own engine names
const RADIAL = ['14-cyl radial · 950 hp', '14-cyl radial, two-speed blower · 1,130 hp', '18-cyl radial · 1,900 hp'];

export function slotsFor(ac) {
  return SLOT_DEFS[ac.era].map(sl => sl.id === 'engine' && ac.id === 'reisen' ? { ...sl, opts: RADIAL } : sl);
}
export function defaultParts(ac) { const o = {}; for (const sl of SLOT_DEFS[ac.era]) o[sl.id] = 0; return o; }
export const SLOTS = SLOT_DEFS.prop; // legacy

export const TIERS = ['Mk I', 'Mk II', 'Mk III'];

// Base stats are at Mk I; every part tier adds a fixed share.
export const AIRCRAFT = [
  {
    id: 'kestrel', gen: 'props', name: 'Kestrel P-1', era: 'prop', price: 0,
    inspired: 'Late-war long-range escort fighter (P-51 class): laminar-flow wing, belly radiator scoop, bubble canopy.',
    real: { speed: '703 km/h', ceiling: '12,800 m', guns: '6 × 12.7 mm' },
    stats: { speed: 175, accel: 30, turn: 1.15, roll: 3.2, hp: 100, gun: 9, ordnance: 'rockets', lock: 0, radar: 2200 },
    paint: { base: 0xb9c2c9, trim: 0x1f6fd6, accent: 0xf2c230, metal: 0.75, rough: 0.35 },
  },
  {
    id: 'gale', gen: 'props', name: 'Spitfire Mk IX', era: 'prop', price: 3200,
    inspired: 'Elliptical-wing interceptor (Spitfire class): thin elliptical wing, inline V12, tight turning circle.',
    real: { speed: '650 km/h', ceiling: '13,100 m', guns: '2 × 20 mm, 2 × 12.7 mm' },
    stats: { speed: 168, accel: 32, turn: 1.4, roll: 3.0, hp: 90, gun: 11, ordnance: 'rockets', lock: 0, radar: 2200 },
    paint: { base: 0x5d6b4a, trim: 0x8c7a5b, accent: 0xd8423a, metal: 0.2, rough: 0.6 },
  },
  {
    id: 'p400', gen: 'props', name: 'P-400 Airacobra', era: 'prop', price: 2400,
    inspired: 'Mid-engined fighter (P-39 type): engine behind the pilot, car-door cockpit, cannon firing through the prop hub, tricycle gear.',
    real: { speed: '579 km/h', ceiling: '9,800 m', guns: '1 × 20 mm, 2 × 12.7 mm, 4 × 7.62 mm' },
    stats: { speed: 165, accel: 34, turn: 1.45, roll: 3.6, hp: 85, gun: 13, ordnance: 'rockets', lock: 0, radar: 2200 },
    paint: { base: 0x7d8159, trim: 0x9aa3a8, accent: 0xffffff, metal: 0.15, rough: 0.6 },
  },
  {
    id: 'reisen', gen: 'props', name: 'A6M2 Zero', era: 'prop', price: 2600,
    inspired: 'Carrier-based lightweight fighter (A6M class): radial engine, long greenhouse canopy, very light airframe.',
    real: { speed: '533 km/h', ceiling: '10,000 m', guns: '2 × 20 mm, 2 × 7.7 mm' },
    stats: { speed: 158, accel: 34, turn: 1.6, roll: 3.4, hp: 75, gun: 10, ordnance: 'rockets', lock: 0, radar: 2200 },
    paint: { base: 0xd9d4c0, trim: 0x2b2b2b, accent: 0xc0392b, metal: 0.15, rough: 0.55 },
  },
  {
    id: 'f86', gen: 'g1', name: 'F-86F Sabre', era: 'jet', price: 4200,
    inspired: 'Swept-wing day fighter of the Korean War (F-86F type): round nose intake, bubble canopy, slatted 35-degree wing, six .50 calibre guns.',
    real: { speed: '1,106 km/h', ceiling: '15,100 m', guns: '6 × 12.7 mm' },
    stats: { speed: 262, accel: 50, turn: 1.5, roll: 4.0, hp: 115, gun: 16, ordnance: 'rockets', lock: 0, radar: 2400 },
    paint: { base: 0xc5cbd0, trim: 0x2b2f33, accent: 0xf2c418, metal: 0.75, rough: 0.32 },
  },
  {
    id: 'mig21', gen: 'g2', name: 'MiG-21F-13 Fishbed', era: 'jet', price: 5200,
    inspired: 'Light Mach 2 delta day fighter (MiG-21F-13 type): round nose intake with a shock cone, tailed delta wing, one 30 mm cannon and early R-3S heat-seekers.',
    real: { speed: 'Mach 2.05', ceiling: '19,000 m', guns: '1 × 30 mm' },
    stats: { speed: 305, accel: 58, turn: 1.32, roll: 4.4, hp: 105, gun: 15, ordnance: 'missiles', lock: 2.4, radar: 2600 },
    paint: { base: 0xb9c0c6, trim: 0x6b747c, accent: 0xd8312b, metal: 0.7, rough: 0.35 },
  },
  {
    id: 'mig21b', gen: 'g35', name: 'MiG-21 Bison', era: 'jet', price: 7600,
    inspired: 'Indian upgrade of the MiG-21bis (Bison type): Kopyo radar, glass cockpit, helmet sight, R-73 and R-77 missiles on a big fuel-spine Fishbed.',
    real: { speed: 'Mach 2.05', ceiling: '17,800 m', guns: '1 × 23 mm twin-barrel' },
    stats: { speed: 318, accel: 64, turn: 1.4, roll: 4.5, hp: 115, gun: 15, ordnance: 'missiles', lock: 1.7, radar: 3800 },
    paint: { base: 0x8f9aa3, trim: 0x5d6873, accent: 0xff9933, metal: 0.3, rough: 0.5 },
  },  {
    id: 'mf1', gen: 'g35', name: 'Mirage F1C', era: 'jet', price: 7400,
    inspired: 'Dassault\'s swept-wing successor to the Mirage III (Mirage F1C type): high wing, half-moon intakes, Cyrano IV radar, Magic and Super 530 missiles. Short take-offs and a good turn for its day.',
    real: { speed: 'Mach 2.2', ceiling: '20,000 m', guns: '2 × 30 mm DEFA' },
    stats: { speed: 322, accel: 62, turn: 1.4, roll: 4.4, hp: 115, gun: 18, ordnance: 'missiles', lock: 1.9, radar: 3800 },
    paint: { base: 0xb4bbc1, trim: 0x6b747c, accent: 0x2a5fb0, metal: 0.5, rough: 0.45 },
  },
  {
    id: 'f5e', gen: 'g35', name: 'F-5E Tiger II', era: 'jet', price: 6900,
    inspired: 'Small, cheap and nimble (F-5E type): shark nose, two little J85s, Sidewinders on the wingtips and two 20 mm cannon. Light and quick to roll, short on range and radar.',
    real: { speed: 'Mach 1.6', ceiling: '15,800 m', guns: '2 × 20 mm M39' },
    stats: { speed: 290, accel: 62, turn: 1.5, roll: 5.0, hp: 100, gun: 17, ordnance: 'missiles', lock: 1.8, radar: 2600 },
    paint: { base: 0xa99a7c, trim: 0x6b5a40, accent: 0xe8b923, metal: 0.3, rough: 0.55 },
  },
  {
    id: 'ja37', gen: 'g35', name: 'JA 37 Viggen', era: 'jet', price: 8200,
    inspired: 'Swedish canard delta (JA 37 Viggen type): big canards with flaps, double-delta wing, a thrust reverser and a 30 mm cannon pod. Very fast, strong climb, Skyflash and Sidewinder missiles.',
    real: { speed: 'Mach 2.1', ceiling: '18,000 m', guns: '1 × 30 mm Oerlikon KCA' },
    stats: { speed: 335, accel: 68, turn: 1.35, roll: 4.2, hp: 125, gun: 19, ordnance: 'missiles', lock: 1.7, radar: 4200 },
    paint: { base: 0x7c8a78, trim: 0x4b5a48, accent: 0xe8b923, metal: 0.25, rough: 0.6 },
  },
  {
    id: 'tornado', gen: 'g35', name: 'Tornado IDS', era: 'jet', price: 8600,
    inspired: 'Swing-wing strike jet (Tornado IDS type): two seats, two RB199s, wings that sweep back as it speeds up and a huge bomb load. Fast and stable down low, not a dogfighter.',
    real: { speed: 'Mach 2.2', ceiling: '15,240 m', guns: '2 × 27 mm Mauser BK-27' },
    stats: { speed: 328, accel: 64, turn: 1.15, roll: 3.9, hp: 150, gun: 18, ordnance: 'missiles', lock: 2.0, radar: 4000 },
    paint: { base: 0x6e7660, trim: 0x3e4538, accent: 0xd8312b, metal: 0.25, rough: 0.6 },
  },
  {
    id: 'jaguar', gen: 'g35', name: 'Jaguar GR.1', era: 'jet', price: 7000,
    inspired: 'Anglo-French low-level striker (Jaguar type): laser nose, shoulder wing with anhedral, twin Adours and overwing Sidewinders. Rugged and fast at treetop height, slow to turn.',
    real: { speed: 'Mach 1.6', ceiling: '14,000 m', guns: '2 × 30 mm ADEN' },
    stats: { speed: 300, accel: 58, turn: 1.15, roll: 4.0, hp: 135, gun: 18, ordnance: 'missiles', lock: 2.1, radar: 2600 },
    paint: { base: 0x6b7660, trim: 0x3e4538, accent: 0xd8312b, metal: 0.25, rough: 0.6 },
  },
  {
    id: 'j8', gen: 'g35', name: 'J-8II Finback', era: 'jet', price: 8000,
    inspired: 'Chinese high-altitude interceptor (J-8II type): long radar nose, side intakes, twin WP-13s and a 60-degree delta. Huge speed and climb, PL-12 and PL-5 missiles, heavy in a turn.',
    real: { speed: 'Mach 2.2', ceiling: '20,000 m', guns: '1 × 23 mm twin-barrel' },
    stats: { speed: 350, accel: 70, turn: 1.1, roll: 3.8, hp: 150, gun: 15, ordnance: 'missiles', lock: 1.8, radar: 4800 },
    paint: { base: 0x9aa3ab, trim: 0x5d6873, accent: 0xd8312b, metal: 0.45, rough: 0.45 },
  },

  {
    id: 'f104', gen: 'g2', name: 'F-104G Starfighter', era: 'jet', price: 5800,
    inspired: 'The missile with a man in it (F-104G type): needle nose, razor-thin stub wings with anhedral, T-tail, a 20 mm Vulcan and Sidewinders. Blistering speed and climb, wide turns.',
    real: { speed: 'Mach 2.0', ceiling: '15,000 m', guns: '1 × 20 mm M61 Vulcan' },
    stats: { speed: 332, accel: 68, turn: 1.12, roll: 4.7, hp: 110, gun: 17, ordnance: 'missiles', lock: 2.3, radar: 3000 },
    paint: { base: 0xbfc5ca, trim: 0x3d4247, accent: 0xe8b923, metal: 0.8, rough: 0.3 },
  },
  {
    id: 'mirage3', gen: 'g2', name: 'Mirage IIIC', era: 'jet', price: 5600,
    inspired: 'First of the Mirage deltas (Mirage IIIC type): tailless 60-degree delta, Cyrano radar nose, two 30 mm DEFA cannon and a Matra radar missile under the belly.',
    real: { speed: 'Mach 2.2', ceiling: '17,000 m', guns: '2 × 30 mm' },
    stats: { speed: 318, accel: 60, turn: 1.3, roll: 4.4, hp: 105, gun: 18, ordnance: 'missiles', lock: 2.2, radar: 3000 },
    paint: { base: 0xb4bbc1, trim: 0x6b747c, accent: 0x2a5fb0, metal: 0.6, rough: 0.4 },
  },
  {
    id: 'f4e', gen: 'g3', name: 'F-4E Phantom II', era: 'jet', price: 8400,
    inspired: 'The big two-seat brawler (F-4E type): a 20 mm Vulcan in the nose, Sparrows in the belly, Sidewinders and a huge bomb load, cranked wingtips and a drooping tail. Powerful and fast, heavy in a turn.',
    real: { speed: 'Mach 2.23', ceiling: '18,300 m', guns: '1 × 20 mm M61 Vulcan' },
    stats: { speed: 345, accel: 66, turn: 1.15, roll: 3.9, hp: 165, gun: 18, ordnance: 'missiles', lock: 1.9, radar: 4200 },
    paint: { base: 0x6e7660, trim: 0x4b5240, accent: 0xd8b45a, metal: 0.25, rough: 0.6 },
  },
  {
    id: 'mig23', gen: 'g3', name: 'MiG-23MLD Flogger', era: 'jet', price: 8200,
    inspired: 'Soviet swing-wing fighter (MiG-23MLD type): wings that sweep in three steps, side intakes, a big fin and folding ventral fin. Very fast in a straight line, R-27 and R-73 missiles.',
    real: { speed: 'Mach 2.35', ceiling: '18,500 m', guns: '1 × 23 mm GSh-23L' },
    stats: { speed: 348, accel: 70, turn: 1.2, roll: 4.0, hp: 135, gun: 15, ordnance: 'missiles', lock: 1.8, radar: 4000 },
    paint: { base: 0x8f9aa3, trim: 0x5d6873, accent: 0xd8312b, metal: 0.35, rough: 0.5 },
  },
  {
    id: 'mig25', gen: 'g3', name: 'MiG-25PD Foxbat', era: 'jet', price: 8800,
    inspired: 'Mach 2.8 interceptor (MiG-25PD type): stainless-steel airframe, huge box intakes, twin fins, giant R-40 missiles. Unmatched straight-line speed, turns like a train.',
    real: { speed: 'Mach 2.83', ceiling: '20,700 m', guns: 'none' },
    stats: { speed: 385, accel: 72, turn: 1.0, roll: 3.3, hp: 175, gun: 8, ordnance: 'missiles', lock: 1.9, radar: 5200 },
    paint: { base: 0xa9b0b5, trim: 0x6b747c, accent: 0xd8312b, metal: 0.55, rough: 0.4 },
  },
  {
    id: 'me262', gen: 'g1', name: 'Me 262 Schwalbe', era: 'jet', price: 3600,
    inspired: 'The first operational jet fighter (Me 262A-1a type): two Jumo 004 turbojets under a gently swept wing, four 30 mm cannon in the nose and R4M rockets. Fast, but slow to spool up.',
    real: { speed: '900 km/h', ceiling: '11,450 m', guns: '4 × 30 mm' },
    stats: { speed: 238, accel: 40, turn: 1.3, roll: 3.4, hp: 120, gun: 22, ordnance: 'rockets', lock: 0, radar: 2200 },
    paint: { base: 0x7d8a6a, trim: 0x4d5a44, accent: 0xe8b923, metal: 0.2, rough: 0.6 },
  },
  {
    id: 'bf109', gen: 'props', name: 'Bf 109G', era: 'prop', price: 2800,
    inspired: 'The most-built fighter of the war (Bf 109G type): slim inline-engined airframe, cannon firing through the propeller hub, slatted wing. Great climb and speed, heavy controls when fast.',
    real: { speed: '640 km/h', ceiling: '12,000 m', guns: '1 × 20 mm, 2 × 13 mm' },
    stats: { speed: 170, accel: 35, turn: 1.35, roll: 3.0, hp: 85, gun: 12, ordnance: 'rockets', lock: 0, radar: 2200 },
    paint: { base: 0x8b9294, trim: 0x5a6266, accent: 0xe8b923, metal: 0.15, rough: 0.6 },
  },
  {
    id: 'mig15', gen: 'g1', name: 'MiG-15bis Fagot', era: 'jet', price: 3900,
    inspired: 'Swept-wing jet that shocked the West over Korea (MiG-15bis type): barrel fuselage, nose intake, high cruciform tail, a 37 mm and two 23 mm cannon. Climbs and turns high up.',
    real: { speed: '1,076 km/h', ceiling: '15,500 m', guns: '1 × 37 mm, 2 × 23 mm' },
    stats: { speed: 255, accel: 52, turn: 1.52, roll: 3.6, hp: 110, gun: 21, ordnance: 'rockets', lock: 0, radar: 2400 },
    paint: { base: 0xbcc2c7, trim: 0x6b747c, accent: 0xd8312b, metal: 0.75, rough: 0.32 },
  },
  {
    id: 'mig17', gen: 'g1', name: 'MiG-17F Fresco', era: 'jet', price: 4600,
    inspired: 'The MiG-15 refined (MiG-17F type): longer, a thinner 45-degree wing with three fences, an afterburner and very nimble at low speed.',
    real: { speed: '1,145 km/h', ceiling: '16,600 m', guns: '1 × 37 mm, 2 × 23 mm' },
    stats: { speed: 268, accel: 54, turn: 1.58, roll: 3.9, hp: 112, gun: 21, ordnance: 'rockets', lock: 0, radar: 2400 },
    paint: { base: 0xb4bbc1, trim: 0x5d6873, accent: 0xd8312b, metal: 0.7, rough: 0.35 },
  },
  {
    id: 'meteor', gen: 'g1', name: 'Gloster Meteor F.8', era: 'jet', price: 3400,
    inspired: 'Britain\'s first jet fighter (Meteor F.8 type): two Derwent engines in straight-wing nacelles, high cruciform tail, four 20 mm Hispano cannon.',
    real: { speed: '965 km/h', ceiling: '13,100 m', guns: '4 × 20 mm' },
    stats: { speed: 232, accel: 44, turn: 1.42, roll: 3.3, hp: 125, gun: 19, ordnance: 'rockets', lock: 0, radar: 2400 },
    paint: { base: 0xa8aea4, trim: 0x5e665a, accent: 0xd8312b, metal: 0.3, rough: 0.5 },
  },
  {
    id: 'hunter', gen: 'g1', name: 'Hawker Hunter F.6', era: 'jet', price: 4800,
    inspired: 'Graceful British transonic fighter (Hunter F.6 type): wing-root intakes, swept wing and tail, four 30 mm Aden cannon in a quick-change gun pack.',
    real: { speed: '1,150 km/h', ceiling: '15,700 m', guns: '4 × 30 mm' },
    stats: { speed: 270, accel: 54, turn: 1.5, roll: 4.1, hp: 118, gun: 22, ordnance: 'rockets', lock: 0, radar: 2600 },
    paint: { base: 0x8c9488, trim: 0x55604f, accent: 0xd8312b, metal: 0.3, rough: 0.5 },
  },
  {
    id: 'fw190', gen: 'props', name: 'Fw 190A-8', era: 'prop', price: 3000,
    inspired: 'The Butcher Bird (Fw 190A-8 type): BMW 801 radial under a tight cowling, wide-track gear, four 20 mm cannon. Superb roll rate and firepower.',
    real: { speed: '656 km/h', ceiling: '10,300 m', guns: '4 × 20 mm, 2 × 13 mm' },
    stats: { speed: 172, accel: 33, turn: 1.3, roll: 3.9, hp: 105, gun: 15, ordnance: 'rockets', lock: 0, radar: 2200 },
    paint: { base: 0x8b9294, trim: 0x5a6266, accent: 0xe8b923, metal: 0.15, rough: 0.6 },
  },
  {
    id: 'yak3', gen: 'props', name: 'Yak-3', era: 'prop', price: 2700,
    inspired: 'The lightest and most agile fighter of the Eastern Front (Yak-3 type): small wing, belly radiator, one 20 mm cannon through the hub and two 12.7 mm guns.',
    real: { speed: '655 km/h', ceiling: '10,700 m', guns: '1 × 20 mm, 2 × 12.7 mm' },
    stats: { speed: 168, accel: 36, turn: 1.6, roll: 3.6, hp: 78, gun: 11, ordnance: 'rockets', lock: 0, radar: 2200 },
    paint: { base: 0x8f9a9c, trim: 0x5d6873, accent: 0xd8312b, metal: 0.15, rough: 0.6 },
  },
  {
    id: 'mystere', gen: 'g1', name: 'Mystère IVA', era: 'jet', price: 4400,
    inspired: 'France\'s first transonic fighter (Mystère IVA type): round nose intake, thin 41-degree mid wing, two 30 mm DEFA cannon and SNEB rocket pods.',
    real: { speed: '1,120 km/h', ceiling: '15,000 m', guns: '2 × 30 mm' },
    stats: { speed: 264, accel: 50, turn: 1.48, roll: 4.0, hp: 112, gun: 19, ordnance: 'rockets', lock: 0, radar: 2400 },
    paint: { base: 0xbfc5ca, trim: 0x5d6873, accent: 0x2a5fb0, metal: 0.7, rough: 0.35 },
  },
  {
    id: 'f100', gen: 'g2', name: 'F-100D Super Sabre', era: 'jet', price: 5000,
    inspired: 'The first supersonic Century Series fighter (F-100D type): oval nose intake, 45-degree wing, four 20 mm cannon, Sidewinders and a heavy bomb load.',
    real: { speed: '1,390 km/h', ceiling: '15,000 m', guns: '4 × 20 mm' },
    stats: { speed: 292, accel: 56, turn: 1.3, roll: 4.0, hp: 125, gun: 19, ordnance: 'missiles', lock: 2.5, radar: 2600 },
    paint: { base: 0xc2c8cd, trim: 0x3d4247, accent: 0xe8b923, metal: 0.75, rough: 0.32 },
  },
  {
    id: 'su7', gen: 'g2', name: 'Su-7BMK Fitter', era: 'jet', price: 5200,
    inspired: 'Brutish supersonic fighter-bomber (Su-7BMK type): huge AL-7 engine behind a shock-cone nose intake, 60-degree swept wing, two 30 mm cannon and rocket pods. Fast and tough, thirsty and wide-turning.',
    real: { speed: 'Mach 1.6', ceiling: '15,100 m', guns: '2 × 30 mm' },
    stats: { speed: 300, accel: 58, turn: 1.2, roll: 4.0, hp: 140, gun: 19, ordnance: 'missiles', lock: 2.5, radar: 2600 },
    paint: { base: 0xb9c0c6, trim: 0x6b747c, accent: 0xd8312b, metal: 0.7, rough: 0.35 },
  },
  {
    id: 'lightning', gen: 'g2', name: 'Lightning F.1A', era: 'jet', price: 6000,
    inspired: 'Britain\'s Mach 2 point interceptor (Lightning type): two engines stacked one above the other, 60-degree notched wing, a climb rate nothing else could match, Firestreak heat-seekers.',
    real: { speed: 'Mach 2.0', ceiling: '18,000 m', guns: '2 × 30 mm' },
    stats: { speed: 325, accel: 72, turn: 1.34, roll: 4.4, hp: 120, gun: 17, ordnance: 'missiles', lock: 2.2, radar: 3200 },
    paint: { base: 0xc3c9cc, trim: 0x5d6873, accent: 0x2a5fb0, metal: 0.8, rough: 0.3 },
  },
  {
    id: 'draken', gen: 'g2', name: 'Saab 35 Draken', era: 'jet', price: 5600,
    inspired: 'Swedish double-delta interceptor (J 35 Draken type): an 80-degree inner wing with the intakes in its root, a 57-degree outer wing, no tailplane, built to fly from roads.',
    real: { speed: 'Mach 2.0', ceiling: '20,000 m', guns: '1 × 30 mm' },
    stats: { speed: 315, accel: 62, turn: 1.38, roll: 4.5, hp: 110, gun: 15, ordnance: 'missiles', lock: 2.3, radar: 3000 },
    paint: { base: 0x8c9488, trim: 0x55604f, accent: 0xe8b923, metal: 0.3, rough: 0.5 },
  },
  {
    id: 'mirage5', gen: 'g3', name: 'Mirage 5', era: 'jet', price: 6000,
    inspired: 'Tailless delta fighter-bomber (Mirage 5 type): the Mirage III with a long slim radar-less nose, simple and fast, guns and heat-seekers.',
    real: { speed: 'Mach 2.2', ceiling: '17,000 m', guns: '2 × 30 mm' },
    stats: { speed: 320, accel: 60, turn: 1.3, roll: 4.2, hp: 110, gun: 17, ordnance: 'missiles', lock: 2.0, radar: 3000 },
    paint: { base: 0xa89a7a, trim: 0x6b7a4e, accent: 0xf1c40f, metal: 0.3, rough: 0.55 },
  },
  {
    id: 'a10', gen: 'g3', name: 'A-10C Warthog', era: 'jet', price: 7000,
    inspired: 'Armoured close-support jet (A-10 type): straight wing, twin fans high on the tail, twin fins, built around a huge 30 mm rotary cannon.',
    real: { speed: '706 km/h', ceiling: '13,700 m', guns: '1 × 30 mm GAU-8 rotary' },
    stats: { speed: 230, accel: 44, turn: 1.62, roll: 3.4, hp: 240, gun: 28, ordnance: 'missiles', lock: 2.2, radar: 2600 },
    paint: { base: 0x6f7770, trim: 0x515a54, accent: 0xf9a825, metal: 0.25, rough: 0.6 },
  },
  {
    id: 'su25', gen: 'g3', name: 'Su-25 Frogfoot', era: 'jet', price: 7500,
    inspired: 'Armoured ground-attack jet (Su-25 type): titanium-tub cockpit, twin engines in long side nacelles, shoulder wing with airbrake pods on the tips.',
    real: { speed: '975 km/h', ceiling: '7,000 m', guns: '1 × 30 mm twin-barrel' },
    stats: { speed: 255, accel: 48, turn: 1.58, roll: 3.8, hp: 215, gun: 22, ordnance: 'missiles', lock: 2.0, radar: 2600 },
    paint: { base: 0x9a8f6c, trim: 0x5f6b45, accent: 0xe53935, metal: 0.25, rough: 0.6 },
  },
  {
    id: 'harrier', gen: 'g3', name: 'Harrier GR.3', era: 'jet', price: 8000,
    inspired: 'Jump jet (Harrier type): one vectored-thrust engine with four swivelling nozzles, anhedral shoulder wing, outrigger wheels, a dogfighter that can stop in mid-air.',
    real: { speed: '1,176 km/h', ceiling: '15,600 m', guns: '2 × 30 mm ADEN pods' },
    stats: { speed: 270, accel: 58, turn: 1.72, roll: 4.0, hp: 150, gun: 16, ordnance: 'missiles', lock: 1.9, radar: 2800 },
    paint: { base: 0x6d7563, trim: 0x4c5446, accent: 0x29b6f6, metal: 0.25, rough: 0.55 },
  },
  {
    id: 'lance', gen: 'g4', name: 'F-16C Viper', era: 'jet', price: 9000,
    inspired: 'Lightweight multirole jet (F-16 type): chin intake, blended wing-body, frameless bubble canopy, fly-by-wire.',
    real: { speed: 'Mach 2.0', ceiling: '15,240 m', guns: '1 × 20 mm rotary' },
    stats: { speed: 330, accel: 70, turn: 1.55, roll: 4.6, hp: 140, gun: 14, ordnance: 'missiles', lock: 1.6, radar: 4200 },
    paint: { base: 0x8d98a3, trim: 0x5b6670, accent: 0x29b6f6, metal: 0.35, rough: 0.45 },
  },
  {
    id: 'tejas', gen: 'g45', name: 'HAL Tejas Mk1A', era: 'jet', price: 15500,
    inspired: 'India\'s light combat aircraft (Tejas Mk1A type): small tailless cranked delta with an AESA radar, Astra and R-73 missiles. Very agile and quick to roll, light on fuel and payload.',
    real: { speed: 'Mach 1.6', ceiling: '15,240 m', guns: '1 × 23 mm GSh-23' },
    stats: { speed: 330, accel: 72, turn: 1.72, roll: 5.1, hp: 140, gun: 15, ordnance: 'missiles', lock: 1.3, radar: 5200 },
    paint: { base: 0x9aa3ab, trim: 0x5d6873, accent: 0xff9933, metal: 0.25, rough: 0.5 },
  },
  {
    id: 'thunder', gen: 'g45', name: 'JF-17 Thunder', era: 'jet', price: 7000,
    inspired: 'Light multirole jet (JF-17 type): diverterless side intakes, LERX, single tall fin, nimble and cheap to run.',
    real: { speed: 'Mach 1.6', ceiling: '16,900 m', guns: '1 × 23 mm twin-barrel' },
    stats: { speed: 320, accel: 66, turn: 1.52, roll: 4.5, hp: 130, gun: 15, ordnance: 'missiles', lock: 1.6, radar: 4000 },
    paint: { base: 0x9aa6a8, trim: 0x6e7b6a, accent: 0x2ecc71, metal: 0.3, rough: 0.5 },
  },
  {
    id: 'borei', gen: 'g4', name: 'Su-27 Flanker', era: 'jet', price: 15000,
    inspired: 'Heavy air-superiority jet (Su-27 class): twin engines in widely spaced nacelles, twin tails, large LERX.',
    real: { speed: 'Mach 2.35', ceiling: '19,000 m', guns: '1 × 30 mm' },
    stats: { speed: 350, accel: 72, turn: 1.6, roll: 4.0, hp: 180, gun: 18, ordnance: 'missiles', lock: 1.4, radar: 4800 },
    paint: { base: 0x9fb8c8, trim: 0x3f6b8a, accent: 0xe0e6ea, metal: 0.3, rough: 0.5 },
  },
  {
    id: 'rafale', gen: 'g45', name: 'Rafale C', era: 'jet', price: 18000,
    inspired: 'Omnirole delta-canard jet (Rafale type): close-coupled canards, cranked delta wing, twin engines side by side.',
    real: { speed: 'Mach 1.8', ceiling: '15,800 m', guns: '1 × 30 mm' },
    stats: { speed: 345, accel: 76, turn: 1.72, roll: 4.9, hp: 155, gun: 17, ordnance: 'missiles', lock: 1.35, radar: 5000 },
    paint: { base: 0x6f7a85, trim: 0x3c4652, accent: 0x4fc3f7, metal: 0.35, rough: 0.45 },
  },
  {
    id: 'f35', gen: 'g5', name: 'F-35A Lightning', era: 'jet', price: 22000,
    inspired: 'Stealth multirole jet (F-35 type): one large engine, diverterless intakes, canted twin tails, internal weapon bays.',
    real: { speed: 'Mach 1.6', ceiling: '15,240 m', guns: '1 × 25 mm four-barrel' },
    stats: { speed: 335, accel: 74, turn: 1.6, roll: 4.5, hp: 165, gun: 16, ordnance: 'missiles', lock: 1.15, radar: 5800 },
    paint: { base: 0x6d7378, trim: 0x50565b, accent: 0xff9800, metal: 0.4, rough: 0.55 },
  },
  {
    id: 'j35', gen: 'g5', name: 'J-35', era: 'jet', price: 23000,
    inspired: 'Twin-engine medium stealth fighter (J-35 type): diverterless intakes, canted tails, internal bays. Figures are public estimates.',
    real: { speed: 'Mach 1.8 (est.)', ceiling: '16,000 m (est.)', guns: '1 × 30 mm (est.)' },
    stats: { speed: 355, accel: 78, turn: 1.66, roll: 4.6, hp: 165, gun: 17, ordnance: 'missiles', lock: 1.15, radar: 5600 },
    paint: { base: 0x7b858c, trim: 0x4a545b, accent: 0xffd54f, metal: 0.4, rough: 0.5 },
  },
  {
    id: 'wraith', gen: 'g5', name: 'F-22A Raptor', era: 'jet', price: 24000,
    inspired: 'Stealth air-dominance jet (F-22 type): diamond wing, canted twin tails, 2D thrust-vectoring nozzles, supercruise.',
    real: { speed: 'Mach 2.25', ceiling: '19,800 m', guns: '1 × 20 mm rotary' },
    stats: { speed: 370, accel: 80, turn: 1.75, roll: 4.8, hp: 170, gun: 15, ordnance: 'missiles', lock: 1.1, radar: 5600 },
    paint: { base: 0x5c6268, trim: 0x474c52, accent: 0xffb300, metal: 0.4, rough: 0.5 },
  },
  {
    id: 'f15', gen: 'g4', name: 'F-15C Eagle', era: 'jet', price: 17000,
    inspired: 'Heavy air-superiority jet (F-15 type): big raked box intakes, tall bubble canopy, broad flat body, twin fins on tail booms, huge thrust.',
    real: { speed: 'Mach 2.5', ceiling: '20,000 m', guns: '1 × 20 mm rotary' },
    stats: { speed: 365, accel: 80, turn: 1.56, roll: 4.3, hp: 185, gun: 14, ordnance: 'missiles', lock: 1.35, radar: 5400 },
    paint: { base: 0x8f9aa6, trim: 0x6f7c8a, accent: 0xe53935, metal: 0.3, rough: 0.5 },
  },
  {
    id: 'mig29', gen: 'g4', name: 'MiG-29 Fulcrum', era: 'jet', price: 12000,
    inspired: 'Light twin-engine fighter (MiG-29 type): drooped nose, ogival LERX, underslung wedge intakes, nacelles apart on a lifting body, twin fins.',
    real: { speed: 'Mach 2.25', ceiling: '18,000 m', guns: '1 × 30 mm' },
    stats: { speed: 340, accel: 74, turn: 1.68, roll: 4.6, hp: 150, gun: 18, ordnance: 'missiles', lock: 1.45, radar: 4400 },
    paint: { base: 0xa3adb3, trim: 0x77898a, accent: 0xd84a3a, metal: 0.25, rough: 0.55 },
  },
  {
    id: 'typhoon', gen: 'g45', name: 'Eurofighter Typhoon', era: 'jet', price: 21000,
    inspired: 'Agile delta-canard fighter (Typhoon type): canards on the nose, chin "smiling" intake, cropped delta wing, single fin, twin engines.',
    real: { speed: 'Mach 2.0', ceiling: '16,765 m', guns: '1 × 27 mm' },
    stats: { speed: 360, accel: 82, turn: 1.74, roll: 5.0, hp: 160, gun: 16, ordnance: 'missiles', lock: 1.2, radar: 5400 },
    paint: { base: 0x9aa2a9, trim: 0x7c848b, accent: 0x29b6f6, metal: 0.3, rough: 0.5 },
  },
  {
    id: 'f14', gen: 'g4', name: 'F-14B Tomcat', era: 'jet', price: 16000,
    inspired: 'Carrier fleet-defence fighter (F-14 type): wings that spread for slow flight and sweep back at speed, two-seat cockpit, wide-set engines with a flat "pancake" between them, twin fins, long-range radar.',
    real: { speed: 'Mach 2.34', ceiling: '16,150 m', guns: '1 × 20 mm rotary' },
    stats: { speed: 360, accel: 76, turn: 1.52, roll: 4.0, hp: 190, gun: 14, ordnance: 'missiles', lock: 1.4, radar: 6200 },
    paint: { base: 0x9aa3ab, trim: 0x78828c, accent: 0xffc107, metal: 0.3, rough: 0.5 },
  },
  {
    id: 'j20', gen: 'g5', name: 'J-20 Mighty Dragon', era: 'jet', price: 23500,
    inspired: 'Long-range heavy stealth fighter (J-20 type): long chined nose, canards over side DSI intakes, delta wing with LERX, canted all-moving fins and ventral fins, internal bays. Figures are public estimates.',
    real: { speed: 'Mach 2.0 (est.)', ceiling: '20,000 m (est.)', guns: 'none (game fits one)' },
    stats: { speed: 365, accel: 78, turn: 1.66, roll: 4.5, hp: 175, gun: 14, ordnance: 'missiles', lock: 1.1, radar: 6000 },
    paint: { base: 0x5f676e, trim: 0x454c53, accent: 0xffca28, metal: 0.4, rough: 0.5 },
  },
  {
    id: 'm2k', gen: 'g4', name: 'Mirage 2000-5', era: 'jet', price: 13000,
    inspired: 'Light delta-wing interceptor (Mirage 2000 type): big tailless delta, half-cone side intakes, fixed refuelling probe, single engine, superb roll rate.',
    real: { speed: 'Mach 2.2', ceiling: '17,060 m', guns: '2 × 30 mm' },
    stats: { speed: 350, accel: 76, turn: 1.64, roll: 5.3, hp: 140, gun: 18, ordnance: 'missiles', lock: 1.3, radar: 4800 },
    paint: { base: 0x8c9cad, trim: 0x6e7f91, accent: 0x1e88e5, metal: 0.3, rough: 0.5 },
  },
  {
    id: 'f18', gen: 'g4', name: 'F/A-18C Hornet', era: 'jet', price: 14500,
    inspired: 'Carrier multirole fighter (F/A-18 type): long leading-edge extensions, intakes tucked under them, twin outward-canted fins, very high angle-of-attack handling.',
    real: { speed: 'Mach 1.8', ceiling: '15,240 m', guns: '1 × 20 mm rotary' },
    stats: { speed: 340, accel: 76, turn: 1.7, roll: 4.4, hp: 165, gun: 15, ordnance: 'missiles', lock: 1.3, radar: 5000 },
    paint: { base: 0x8e98a3, trim: 0x6f7a86, accent: 0xff7043, metal: 0.3, rough: 0.5 },
  },
  {
    id: 'gripen', gen: 'g45', name: 'JAS 39 Gripen', era: 'jet', price: 18000,
    inspired: 'Light delta-canard fighter (Gripen type): small and nimble, close-coupled canards over side intakes, cropped delta wing, single engine, side airbrakes.',
    real: { speed: 'Mach 2.0', ceiling: '15,240 m', guns: '1 × 27 mm' },
    stats: { speed: 345, accel: 80, turn: 1.78, roll: 5.0, hp: 135, gun: 17, ordnance: 'missiles', lock: 1.15, radar: 5000 },
    paint: { base: 0x8d969d, trim: 0x6c757c, accent: 0xfdd835, metal: 0.3, rough: 0.5 },
  },
  {
    id: 'su30', gen: 'g45', name: 'Su-30MKI', era: 'jet', price: 20000,
    inspired: 'Two-seat heavy multirole Flanker (Su-30MKI type): canards on the LERX, 3-D thrust-vectoring nozzles, long range and a heavy load.',
    real: { speed: 'Mach 2.0', ceiling: '17,300 m', guns: '1 × 30 mm' },
    stats: { speed: 350, accel: 74, turn: 1.7, roll: 4.2, hp: 190, gun: 18, ordnance: 'missiles', lock: 1.3, radar: 5200 },
    paint: { base: 0x8d9a86, trim: 0x55644a, accent: 0xff9f43, metal: 0.3, rough: 0.5 },
  },
  {
    id: 'j10', gen: 'g45', name: 'J-10C Firebird', era: 'jet', price: 16000,
    inspired: 'Single-engine canard delta (J-10C type): chin DSI intake, close-coupled canards behind the cockpit, cropped delta wing, very agile at low speed.',
    real: { speed: 'Mach 1.8', ceiling: '18,000 m', guns: '1 × 23 mm twin-barrel' },
    stats: { speed: 345, accel: 79, turn: 1.76, roll: 4.9, hp: 145, gun: 16, ordnance: 'missiles', lock: 1.2, radar: 5200 },
    paint: { base: 0x9aa3a8, trim: 0x6f7a80, accent: 0xffca28, metal: 0.3, rough: 0.5 },
  },
  {
    id: 'su35', gen: 'g45', name: 'Su-35S Flanker-E', era: 'jet', price: 22000,
    inspired: 'Heavy single-seat super-manoeuvrable Flanker (Su-35S type): no canards, Irbis radar, 3-D thrust-vectoring nozzles, huge fuel load and twelve hardpoints.',
    real: { speed: 'Mach 2.25', ceiling: '18,000 m', guns: '1 × 30 mm' },
    stats: { speed: 360, accel: 77, turn: 1.74, roll: 4.4, hp: 195, gun: 18, ordnance: 'missiles', lock: 1.25, radar: 5600 },
    paint: { base: 0x9fb4c8, trim: 0x5f7d9c, accent: 0x4fc3f7, metal: 0.3, rough: 0.5 },
  },
  {
    id: 'kaan', gen: 'g5', name: 'KAAN', era: 'jet', price: 23500,
    inspired: 'Turkish twin-engine stealth fighter (TAI KAAN type): Raptor-like layout with internal bays, caret intakes and canted fins. Long legs and a big missile load in the bays.',
    real: { speed: 'Mach 1.8', ceiling: '16,700 m', guns: '1 × 20 mm' },
    stats: { speed: 345, accel: 72, turn: 1.55, roll: 4.4, hp: 175, gun: 18, ordnance: 'missiles', lock: 1.3, radar: 6000 },
    paint: { base: 0x8a929a, trim: 0x5d656d, accent: 0xe30a17, metal: 0.15, rough: 0.6 },
  },
  {
    id: 'su75', gen: 'g5', name: 'Su-75 Checkmate', era: 'jet', price: 21500,
    inspired: 'Russian single-engine light stealth fighter (Su-75 Checkmate type): chin intake, V-tail with no stabilisers, internal bays. Light and quick, cheaper than the big stealth jets.',
    real: { speed: 'Mach 1.8', ceiling: '16,500 m', guns: '1 × 30 mm' },
    stats: { speed: 340, accel: 74, turn: 1.6, roll: 4.8, hp: 150, gun: 18, ordnance: 'missiles', lock: 1.3, radar: 5600 },
    paint: { base: 0x8d959c, trim: 0x4f575f, accent: 0x2a5fb0, metal: 0.15, rough: 0.6 },
  },
  {
    id: 'amca', gen: 'g5', name: 'HAL AMCA', era: 'jet', price: 22500,
    inspired: 'India\'s planned stealth fighter (AMCA type): twin engines, caret intakes, diamond wing, canted fins and an internal bay for Astra missiles. Figures are design estimates.',
    real: { speed: 'Mach 1.8', ceiling: '16,000 m', guns: '1 × 23 mm' },
    stats: { speed: 350, accel: 76, turn: 1.66, roll: 4.6, hp: 170, gun: 16, ordnance: 'missiles', lock: 1.25, radar: 5800 },
    paint: { base: 0x868e96, trim: 0x565e66, accent: 0xff9933, metal: 0.15, rough: 0.6 },
  },
  {
    id: 'pfx', gen: 'g5', name: 'PFX (Project AZM)', era: 'jet', price: 22000,
    inspired: 'Pakistan\'s planned stealth fighter (Project AZM, once called PFX): twin engines, chined nose, DSI intakes, canted fins and internal bays, shown so far only as concept models. Figures are guesses.',
    real: { speed: 'Mach 1.8 (planned)', ceiling: '16,000 m (planned)', guns: 'internal cannon (planned)' },
    stats: { speed: 348, accel: 75, turn: 1.64, roll: 4.6, hp: 170, gun: 16, ordnance: 'missiles', lock: 1.25, radar: 5800 },
    paint: { base: 0x8a929a, trim: 0x4f575f, accent: 0x01411c, metal: 0.15, rough: 0.6 },
  },
  {
    id: 'su57', gen: 'g5', name: 'Su-57 Felon', era: 'jet', price: 23000,
    inspired: 'Heavy stealth fighter (Su-57 type): wide lifting body, engines far apart, all-moving canted fins, leading-edge vortex controllers, 3-D thrust vectoring, internal bays between the nacelles.',
    real: { speed: 'Mach 2.0', ceiling: '20,000 m', guns: '1 × 30 mm' },
    stats: { speed: 365, accel: 80, turn: 1.78, roll: 4.7, hp: 175, gun: 16, ordnance: 'missiles', lock: 1.15, radar: 5800 },
    paint: { base: 0x7d8a96, trim: 0x5b6875, accent: 0x4fc3f7, metal: 0.4, rough: 0.5 },
  },
];

// Variants: an operator's or a later block of a type in the fleet, listed under its parent. Each keeps the
// parent's airframe (models.js builds it from the parent's, with its own changes) and differs in country,
// markings, weapons, systems and performance. Plain data: { variantOf, ...overrides } merged onto the parent.
const VARIANTS = [
  { id: 'fw190d', variantOf: 'fw190', name: 'Fw 190D-9 Dora', price: 3400,
    inspired: 'Long-nose Focke-Wulf (Fw 190D-9 type): the Jumo 213 inline engine behind an annular radiator stretches the nose; faster and better high up than the radial A-8, two 20 mm cannon and two 13 mm guns.',
    real: { speed: '685 km/h', ceiling: '12,000 m', guns: '2 × 20 mm MG 151 + 2 × 13 mm MG 131' }, paint: { base: 0x6a7273, trim: 0x4c5a3e, accent: 0xf2c200 }, stats: { speed: 196, accel: 36, turn: 1.3, hp: 105, gun: 14 } },
  { id: 'zero52', variantOf: 'reisen', name: 'A6M5 Zero Model 52', price: 2900,
    inspired: 'Late-war Zero (A6M5 type): shorter rounded wingtips, thicker wing skin and ejector exhausts. Faster in a dive than the early Zero, still the best turning fighter in the sky.',
    real: { speed: '565 km/h', ceiling: '11,740 m', guns: '2 × 20 mm Type 99-2 + 2 × 7.7 mm' }, paint: { base: 0x3f4a2e, trim: 0x23281c, accent: 0xc8102e }, stats: { speed: 172, turn: 1.75, roll: 3.6, hp: 80 } },
  { id: 'f86pk', variantOf: 'f86', name: 'F-86F Sabre (PAF)', price: 4300,
    inspired: 'Pakistan Air Force Sabre (F-86F-40 type), the jet of the 1965 air battles: slatted 6-3 wing, six .50 guns and Sidewinders. Agile and tough in a dogfight.',
    real: { speed: '1,106 km/h', ceiling: '15,100 m', guns: '6 × 12.7 mm M3' }, paint: { base: 0xc8ccd0, trim: 0x01411c, accent: 0xffffff }, stats: { turn: 1.62, roll: 4.4 } },
  { id: 'mig15cn', variantOf: 'mig15', name: 'MiG-15bis (PLAAF)', price: 4100,
    inspired: 'Chinese People\'s Volunteer Air Force MiG-15bis over Korea: the barrel-bodied swept-wing fighter with a 37 mm and two 23 mm cannon, in natural metal with red tail bands.',
    real: { speed: '1,076 km/h', ceiling: '15,500 m', guns: '1 × 37 mm N-37 + 2 × 23 mm NR-23' }, paint: { base: 0xc3c6c9, trim: 0xc8102e, accent: 0xffd400 }, stats: { hp: 125 } },
  { id: 'f7pg', variantOf: 'mig21', name: 'F-7PG Airguard (PAF)', price: 5600,
    inspired: 'Chengdu F-7PG for Pakistan: the MiG-21 lineage with a double-delta wing, a Grifo-7 radar, four pylons and Magic and PL-5 heat-seekers. Light, quick and cheap.',
    real: { speed: 'Mach 2.0', ceiling: '17,500 m', guns: '2 × 30 mm Type 30-1' }, paint: { base: 0x9aa3a9, trim: 0x6e777e, accent: 0x01411c }, stats: { turn: 1.4, radar: 3200, lock: 1.9 } },
  { id: 'j7g', variantOf: 'mig21', name: 'Chengdu J-7G', price: 5700,
    inspired: 'Last Chinese MiG-21 development (J-7G type): double-delta wing, KLJ-6E radar and PL-8 heat-seekers. Climbs hard and turns well for a 1950s design.',
    real: { speed: 'Mach 2.0', ceiling: '17,500 m', guns: '1 × 30 mm Type 30-1' }, paint: { base: 0xa4adb4, trim: 0x6e777e, accent: 0xde2910 }, stats: { turn: 1.42, radar: 3400 } },
  { id: 'f4tr', variantOf: 'f4e', name: 'F-4E 2020 Terminator (TuAF)', price: 8600,
    inspired: 'Turkish Air Force upgraded Phantom (F-4E 2020 Terminator, by IAI): new radar, glass cockpit, Popeye standoff missiles and a strengthened airframe. Still a fast, heavy brawler.',
    real: { speed: 'Mach 2.2', ceiling: '18,000 m', guns: '1 × 20 mm M61A1' }, paint: { base: 0x7f8a8f, trim: 0x5d666b, accent: 0xe30a17 }, stats: { radar: 4600, lock: 1.6 } },
  { id: 'm5pa', variantOf: 'mirage5', name: 'Mirage 5PA ROSE (PAF)', price: 7400,
    inspired: 'Pakistan\'s rebuilt Mirage (ROSE upgrade): Grifo radar, a refuelling probe, new nav-attack system and night strike kit. The PAF\'s long-serving delta.',
    real: { speed: 'Mach 2.2', ceiling: '18,000 m', guns: '2 × 30 mm DEFA 552' }, paint: { base: 0x8d9677, trim: 0x5c6649, accent: 0x01411c }, stats: { radar: 3900, lock: 1.8 } },
  { id: 'nf5', variantOf: 'f5e', name: 'NF-5A Freedom Fighter (TuAF)', price: 6400,
    inspired: 'The Turkish Stars\' jet (NF-5A type): the slim twin-J85 Freedom Fighter built in Canada for the Netherlands and flown by Turkey\'s aerobatic team. Rolls like nothing else, little radar.',
    real: { speed: 'Mach 1.4', ceiling: '15,000 m', guns: '2 × 20 mm M39' }, paint: { base: 0xf2f2f0, trim: 0xc8102e, accent: 0xc8102e }, stats: { roll: 5.0, radar: 2600, speed: 300 } },
  { id: 'gr4', variantOf: 'tornado', name: 'Tornado GR4 (RAF)', price: 8900,
    inspired: 'RAF strike Tornado (GR4 type): swing wing, terrain-following radar, the Litening pod and Brimstone, Paveway IV and Storm Shadow. Fast and low, not a dogfighter.',
    real: { speed: 'Mach 1.3 (low level)', ceiling: '15,240 m', guns: '1 × 27 mm Mauser BK-27' }, paint: { base: 0x5f666c, trim: 0x474d52, accent: 0xc8102e }, stats: { radar: 4200 } },
  { id: 'mig27', variantOf: 'mig23', name: 'MiG-27K Flogger-J', price: 8400, paint: { base: 0x7d8a6a, trim: 0x55604a, accent: 0xd8312b },
    inspired: 'Strike Flogger (MiG-27 type): the MiG-23 with a sloping "duck" nose full of laser rangefinder and attack sensors instead of radar, armoured cockpit, fixed intakes and a six-barrel 30 mm gun. Built to hit the ground hard and low.',
    real: { speed: 'Mach 1.7', ceiling: '14,000 m', guns: '1 × 30 mm GSh-6-30 six-barrel' }, stats: { speed: 318, turn: 1.15, hp: 160, gun: 24, radar: 2600, lock: 2.0 } },
  { id: 'mig31', variantOf: 'mig25', gen: 'g4', name: 'MiG-31BM Foxhound', price: 12800, paint: { base: 0x8f989f, trim: 0x5d6670, accent: 0x1d3f9a },
    inspired: 'Long-range interceptor (MiG-31BM type): the Foxbat stretched into a two-seater with the first fighter phased-array radar, R-37M missiles that reach 200 km, a GSh-6-23 rotary cannon and Mach 2.83 dash. Kills from far away, never dogfights.',
    real: { speed: 'Mach 2.83', ceiling: '20,600 m', guns: '1 × 23 mm GSh-6-23 six-barrel' }, stats: { speed: 390, accel: 78, turn: 1.02, hp: 190, gun: 12, radar: 6800, lock: 1.6 } },
  { id: 'mig35', variantOf: 'mig29', gen: 'g45', name: 'MiG-35 Fulcrum-F', price: 14800, paint: { base: 0x9aa7b4, trim: 0x5f6f80, accent: 0x1d3f9a },
    inspired: 'Deepest Fulcrum development (MiG-35 type): the MiG-29M airframe with a bigger dorsal hump of fuel, a Zhuk-AE AESA radar, OLS-K targeting, nine pylons and a retractable refuelling probe. Agile, with real multirole reach.',
    real: { speed: 'Mach 2.23', ceiling: '17,500 m', guns: '1 × 30 mm GSh-30-1' }, stats: { speed: 342, accel: 76, turn: 1.72, hp: 160, radar: 5600, lock: 1.35 } },
  { id: 'f16tr', variantOf: 'lance', name: 'F-16C Block 50+ (TuAF)', price: 9300,
    inspired: 'Turkish Air Force Viper (F-16C Block 50+ type), built by TAI in Ankara: GE F110 engine, dorsal avionics spine, conformal fuel tanks, AIM-120 and AIM-9X, and SOM cruise missiles.',
    real: { speed: 'Mach 2.0', ceiling: '15,240 m', guns: '1 × 20 mm M61A1' }, paint: { base: 0x8f99a3, trim: 0x6d7884, accent: 0xe30a17 }, stats: { accel: 72, hp: 145 } },
  { id: 'f16pk', variantOf: 'lance', name: 'F-16C Block 52+ (PAF)', price: 9400,
    inspired: 'Pakistan Air Force Viper (F-16C Block 52+ type): conformal fuel tanks along the spine, dorsal avionics hump, APG-68(V)9 radar, AIM-120C-5 and AIM-9M. Long legs, the PAF\'s premier fighter.',
    real: { speed: 'Mach 2.0', ceiling: '15,240 m', guns: '1 × 20 mm M61A1' }, paint: { base: 0x8b9590, trim: 0x67716c, accent: 0x01411c }, stats: { accel: 66, hp: 150, radar: 4400 } },
  { id: 'j11b', variantOf: 'borei', name: 'Shenyang J-11B', price: 10200,
    inspired: 'China\'s own Flanker (J-11B type): Su-27 airframe with Chinese radar, glass cockpit, WS-10 engines and PL-12 missiles, lighter thanks to composites.',
    real: { speed: 'Mach 2.35', ceiling: '19,000 m', guns: '1 × 30 mm GSh-30-1' }, paint: { base: 0xa9bfd4, trim: 0x6f8fb0, accent: 0xde2910 }, stats: { radar: 5000, accel: 74 } },
  { id: 'jf17b2', variantOf: 'thunder', name: 'JF-17 Block II', price: 7400,
    inspired: 'Second JF-17 batch (Block II type): air-to-air refuelling probe, better avionics and data link, heavier load. The same nimble light fighter with longer reach.',
    real: { speed: 'Mach 1.6', ceiling: '16,900 m', guns: '1 × 23 mm GSh-23-2' }, paint: { base: 0x8f9aa0, trim: 0x67727a, accent: 0x01411c }, stats: { radar: 4200, hp: 135 } },
  { id: 'jf17b3', variantOf: 'thunder', name: 'JF-17 Block III', price: 8200,
    inspired: 'Latest JF-17 (Block III type): KLJ-7A AESA radar, holographic wide-angle HUD, helmet sight, IRST, and long-range PL-15 missiles. The most capable Thunder.',
    real: { speed: 'Mach 1.6', ceiling: '16,900 m', guns: '1 × 23 mm GSh-23-2' }, paint: { base: 0x7f8a93, trim: 0x5c666e, accent: 0x01411c }, stats: { radar: 5200, lock: 1.4, hp: 135, accel: 68 } },
  { id: 'jf17b', variantOf: 'thunder', name: 'JF-17B two-seat', price: 7800,
    inspired: 'Two-seat JF-17B: a stretched canopy over the instructor\'s cockpit, a bigger dorsal spine and a taller fin. Trainer and strike jet with full combat capability, a little heavier.',
    real: { speed: 'Mach 1.6', ceiling: '16,900 m', guns: '1 × 23 mm GSh-23-2' }, paint: { base: 0x949ea4, trim: 0x6e7b6a, accent: 0x01411c }, stats: { turn: 1.46, hp: 140, radar: 4300 } },
  { id: 'f15ex', variantOf: 'f15', name: 'F-15EX Eagle II', price: 19500,
    inspired: 'The newest Eagle (F-15EX type), flown by the Oregon Air National Guard\'s 142nd Wing since 2024: two-seat Advanced Eagle airframe, fly-by-wire, APG-82 AESA radar, EPAWSS electronic warfare, F110 engines and up to twelve air-to-air missiles.',
    real: { speed: 'Mach 2.5', ceiling: '18,000 m', guns: '1 × 20 mm M61A1' }, paint: { base: 0x8a9199, trim: 0x5d646b, accent: 0xb22234 }, stats: { radar: 6600, lock: 1.15, hp: 205, accel: 84, turn: 1.58 } },
  { id: 'f14ir', variantOf: 'f14', name: 'F-14A Tomcat (IRIAF)', price: 15200,
    inspired: 'Iran\'s Tomcats (F-14A type), the only ones ever exported: 79 delivered before 1979, flown through the Iran-Iraq War with the AIM-54A Phoenix and kept flying since from Hor and Isfahan. TF30 engines, desert "Asia Minor" camouflage.',
    real: { speed: 'Mach 2.34', ceiling: '15,200 m', guns: '1 × 20 mm M61A1' }, paint: { base: 0xb59b6e, trim: 0x6e5236, accent: 0x239f40 }, stats: { accel: 70, turn: 1.48, radar: 6200, lock: 1.45 } },
  { id: 'f5ir', variantOf: 'f5e', name: 'F-5E Tiger II (IRIAF)', price: 6700,
    inspired: 'Iranian Tiger II (F-5E type), the IRIAF\'s numerous light fighter since the 1970s, kept in service with local parts and upgrades. Desert camouflage, Sidewinders on the wingtips and two 20 mm cannon.',
    real: { speed: 'Mach 1.6', ceiling: '15,800 m', guns: '2 × 20 mm M39' }, paint: { base: 0xb39a70, trim: 0x6a5538, accent: 0x239f40 } },
  { id: 'f5fir', variantOf: 'f5e', name: 'F-5F Tiger II two-seat (IRIAF)', price: 6500,
    inspired: 'Two-seat Tiger II (F-5F type) in IRIAF service: a stretched nose for the second cockpit, one cannon instead of two, trainer and fighter in one.',
    real: { speed: 'Mach 1.55', ceiling: '15,500 m', guns: '1 × 20 mm M39' }, paint: { base: 0xb39a70, trim: 0x6a5538, accent: 0x239f40 }, stats: { turn: 1.45, hp: 105, gun: 11 } },
  { id: 'j10pk', variantOf: 'j10', name: 'J-10CE (PAF)', price: 16800,
    inspired: 'Pakistan Air Force J-10C (J-10CE export type), flown by No. 15 Squadron "Cobras" from Minhas, Kamra since 2022: AESA radar, helmet sight, PL-15E long-range and PL-10E dogfight missiles. Serials from 22-101.',
    real: { speed: 'Mach 1.8', ceiling: '18,000 m', guns: '1 × 23 mm twin-barrel' }, paint: { base: 0x939da3, trim: 0x6c767d, accent: 0x01411c }, stats: { radar: 5400, lock: 1.15 } },
  { id: 'f35b', variantOf: 'f35', name: 'F-35B Lightning II (UK)', price: 13200,
    inspired: 'Short take-off and vertical landing F-35 (F-35B type) flown by the RAF and Royal Navy: lift fan behind the cockpit, swivelling rear nozzle, smaller bays and less fuel. No internal gun.',
    real: { speed: 'Mach 1.6', ceiling: '15,240 m', guns: 'none internal (25 mm pod)' }, paint: { base: 0x5f6468, trim: 0x4a4f53, accent: 0x1d3f9a }, stats: { turn: 1.4, accel: 64, hp: 150 } },
  { id: 'j20s', variantOf: 'j20', name: 'J-20S two-seat', price: 15200,
    inspired: 'The world\'s first two-seat stealth fighter (J-20S type), shown at Zhuhai in 2024: a stretched canopy and raised spine for a weapons officer who directs drones and long-range PL-15 shots.',
    real: { speed: 'Mach 2.0', ceiling: '20,000 m', guns: 'none' }, paint: { base: 0x3e444a, trim: 0x2a2f34, accent: 0xde2910 }, stats: { turn: 1.36, radar: 6200, hp: 175 } },
];
for (const v of VARIANTS) {
  const i = AIRCRAFT.findIndex(a => a.id === v.variantOf), b = AIRCRAFT[i];
  let at = i + 1; while (AIRCRAFT[at]?.variantOf === v.variantOf) at++; // after the parent and its earlier variants
  AIRCRAFT.splice(at, 0, { ...b, ...v, real: { ...b.real, ...v.real }, stats: { ...b.stats, ...v.stats }, paint: { ...b.paint, ...v.paint } });
}
// factory paint: each type's real combat scheme (combat.js)
// Jets: leading-edge strips and tip caps in a darker shade of the skin (not a bright accent colour);
// the old accent colour stays as the formation-light glow.
const shadeHex = (h, k) => ((((h >> 16) & 255) * k) << 16) | ((((h >> 8) & 255) * k) << 8) | ((h & 255) * k);
for (const a of AIRCRAFT) {
  const c = COMBAT[a.id] ?? COMBAT[a.variantOf]; if (!c) continue;
  a.paint = { ...a.paint, ...c, glow: a.paint.glow ?? a.paint.accent };
  if (a.era === 'jet') { a.paint.accent = c.accent ?? shadeHex(c.base, .78); a.paint.trim = c.trim ?? shadeHex(c.base, .7); }
}
export const baseOf = ac => ac?.variantOf ?? ac?.id;

// Aircraft that only a game mode flies (not in the hangar or the bot pools).
export const NPC_AIRCRAFT = [
  {
    id: 'bomber', gen: 'npc', name: 'Bomber', era: 'jet', price: 0, npc: true,
    inspired: 'The escort mission\'s heavy bomber: four engines, a crew of five and one special weapon.',
    real: { speed: '1,000 km/h', ceiling: '15,000 m', guns: 'none' },
    stats: { speed: 235, accel: 30, turn: .55, roll: 1.2, hp: 2600, gun: 0, ordnance: 'missiles', lock: 3, radar: 3000 },
    paint: { base: 0x9ea6ad, trim: 0x5d656d, accent: 0xd8312b, metal: 0.35, rough: 0.5 },
  },
];
export const byId = id => AIRCRAFT.find(a => a.id === id) ?? NPC_AIRCRAFT.find(a => a.id === id);

// ---------- Generation ladder ----------
// Owning UNLOCK_N aircraft in a tier opens the next tier that has aircraft in it (empty tiers are
// skipped until their roster is built). A tier you already own an aircraft in always stays open.
export const GENS = [
  { id: 'props', name: 'Props', blurb: 'Piston fighters of the 1940s' },
  { id: 'g1', name: 'Gen 1', blurb: 'First jets, guns only' },
  { id: 'g2', name: 'Gen 2', blurb: 'Supersonic, first missiles' },
  { id: 'g3', name: 'Gen 3', blurb: 'Radar missiles, multirole' },
  { id: 'g35', name: 'Gen 3.5', blurb: 'Upgraded third generation' },
  { id: 'g4', name: 'Gen 4', blurb: 'Agile fly-by-wire fighters' },
  { id: 'g45', name: 'Gen 4.5', blurb: 'Modern avionics, low observability' },
  { id: 'g5', name: 'Gen 5', blurb: 'Stealth, internal weapons bays' },
];
export const UNLOCK_N = 3;
export const genIdx = id => GENS.findIndex(g => g.id === id);
export const genOf = ac => GENS[genIdx(ac.gen)];
// Plain-data view of the ladder for a fleet ({ id: kit }): open flag, owned count and what opens it.
export function tierState(fleet) {
  const out = []; let prev = null, prevOpen = true;
  for (const g of GENS) {
    const acs = AIRCRAFT.filter(a => a.gen === g.id && !a.custom); // custom jets sit outside the ladder
    if (!acs.length) continue;
    const owned = acs.filter(a => fleet[a.id]).length;
    const req = prev ? Math.min(UNLOCK_N, prev.acs.length) : 0; // a tier with fewer aircraft than UNLOCK_N asks for all of them
    const open = true; // temporary: every tier open to buy from. Was: !prev || owned > 0 || (prevOpen && prev.owned >= req)
    const st = { ...g, acs, owned, open, req, need: prev ? Math.max(0, req - prev.owned) : 0, from: prev?.name ?? null };
    out.push(st); prev = st; prevOpen = open;
  }
  return out;
}
// Opponent pool for matchmaking: your tier and the populated tiers next to it on the ladder.
export function matchPool(ac) {
  const gi = genIdx(ac.gen);
  return AIRCRAFT.filter(a => a.era === ac.era && !a.custom && Math.abs(genIdx(a.gen) - gi) <= 1);
}

// ---------- Missile parts ----------
// Every missile is built from parts. `gen` is the earliest tier (index into GENS) that can fit the part.
// Numbers are multipliers on the missile family's base figures (battle.js MSL_BASE).
export const MSL_PARTS = {
  seeker: {
    SR: [
      { id: 'rear', name: 'Rear-aspect IR', gen: 2, note: 'Locks only from behind the target. Cheap and quick.', lockK: .85, aspect: 60 },
      { id: 'all', name: 'All-aspect IR', gen: 3, note: 'Locks from any angle inside the cone.' },
      { id: 'hobs', name: 'High off-boresight IR', gen: 6, note: 'Very wide cone and gimbal, a little slower to lock.', coneK: 1.6, gimbal: 1.4, lockK: 1.2, range: .9 },
      { id: 'img', name: 'Imaging IR', gen: 7, note: 'Hard to fool with flares, narrower cone.', coneK: .85, lockK: 1.15, flareK: .45 },
    ],
    MR: [
      { id: 'sarh', name: 'Semi-active radar', gen: 3, note: 'Your radar guides it: keep the lock until it hits. Resists chaff, longer reach.', sarh: true, range: 1.15, chaffK: .6 },
      { id: 'arh', name: 'Active radar', gen: 5, note: 'Fire and forget once it is on its way.' },
      { id: 'dual', name: 'Dual-mode radar + IR', gen: 6, note: 'Hard to decoy with chaff or flares, slow to lock, one fewer carried.', lockK: 1.3, chaffK: .45, carry: -1 },
    ],
  },
  motor: [
    { id: 'short', name: 'Short burn', gen: 2, note: 'Hard kick off the rail, short reach.', thrust: 1.45, burn: .55, range: .8 },
    { id: 'long', name: 'Long burn', gen: 2, note: 'Balanced speed and reach.' },
    { id: 'pulse', name: 'Dual-pulse', gen: 6, note: 'A second burn near the target keeps it fast at the end.', pulse: true, range: 1.1 },
    { id: 'ramjet', name: 'Ramjet', gen: 6, cls: 'MR', note: 'Keeps pushing the whole flight: huge reach, slow off the rail, one fewer carried.', ramjet: true, thrust: .45, burn: 3.2, range: 1.5, carry: -1 },
  ],
  warhead: [
    { id: 'frag', name: 'Blast-fragmentation', gen: 2, note: 'Wide hit radius, normal damage.' },
    { id: 'rod', name: 'Continuous rod', gen: 3, note: 'Smaller radius, more damage.', fuse: .8, dmg: 1.2 },
    { id: 'htk', name: 'Hit-to-kill', gen: 6, note: 'Must almost touch the target, huge damage.', fuse: .45, dmg: 1.6 },
  ],
  profile: [
    { id: 'direct', name: 'Direct', gen: 2, note: 'Flies straight at the target.' },
    { id: 'loft', name: 'Lofted', gen: 5, cls: 'MR', note: 'Climbs first for thinner air: more reach, longer minimum range.', loft: true, range: 1.2, rMin: 2 },
  ],
  smoke: [
    { id: 'smoky', name: 'Smoky motor', gen: 2, note: 'Normal thrust, thick trail.' },
    { id: 'low', name: 'Low-smoke motor', gen: 5, note: 'Faint trail: enemies notice it later. Slightly less thrust.', low: true, thrust: .92 },
  ],
};
export const MSL_SLOTS = [['seeker', 'Seeker'], ['motor', 'Motor'], ['warhead', 'Warhead'], ['profile', 'Flight profile'], ['smoke', 'Motor smoke']];
// Options for one slot of one missile class on an aircraft (with an `ok` flag for its generation).
export function mslOpts(ac, cls, slot) {
  const list = slot === 'seeker' ? MSL_PARTS.seeker[cls] : MSL_PARTS[slot];
  const gi = genIdx(ac.gen);
  return list.filter(o => !o.cls || o.cls === cls).map(o => ({ ...o, ok: gi >= o.gen }));
}
// Default fit: the best-rounded option the generation allows.
const MSL_DEF = { seeker: { SR: ['all', 'rear'], MR: ['arh', 'sarh'] }, motor: ['long'], warhead: ['frag'], profile: ['direct'], smoke: ['smoky'] };
export function mslFit(ac, fit = {}) {
  const out = {};
  for (const cls of ['SR', 'MR']) {
    out[cls] = {};
    for (const [slot] of MSL_SLOTS) {
      const opts = mslOpts(ac, cls, slot), want = fit?.[cls]?.[slot];
      const def = (slot === 'seeker' ? MSL_DEF.seeker[cls] : MSL_DEF[slot]).find(id => opts.find(o => o.id === id && o.ok)) ?? opts.find(o => o.ok)?.id;
      out[cls][slot] = opts.find(o => o.id === want && o.ok) ? want : def;
    }
  }
  return out;
}
// A random legal fit for AI pilots.
export function mslRandom(ac) {
  const f = { SR: {}, MR: {} };
  for (const cls of ['SR', 'MR']) for (const [slot] of MSL_SLOTS) {
    let ok = mslOpts(ac, cls, slot).filter(o => o.ok);
    if (ok.length > 2) ok = ok.filter(o => o.id !== 'rear'); // bots in all-aspect eras skip the rear-aspect seeker
    f[cls][slot] = ok[Math.floor(Math.random() * ok.length)].id;
  }
  return mslFit(ac, f);
}
// Combined part modifiers for one missile class (plain data, used by battle.js to build the weapon).
export function mslMods(ac, fit, cls) {
  const F = mslFit(ac, fit)[cls], m = { thrust: 1, burn: 1, range: 1, lockK: 1, coneK: 1, gimbal: 1, fuse: 1, dmg: 1, flareK: 1, chaffK: 1, rMin: 1, carry: 0 };
  const flags = {};
  for (const [slot] of MSL_SLOTS) {
    const o = mslOpts(ac, cls, slot).find(x => x.id === F[slot]);
    for (const [k, v] of Object.entries(o)) {
      if (['id', 'name', 'gen', 'note', 'ok', 'cls'].includes(k)) continue;
      if (typeof v === 'number' && k in m) m[k] = k === 'carry' ? m[k] + v : m[k] * v; else flags[k] = v;
    }
  }
  return { ...m, ...flags, fit: F };
}

// Internal weapons-bay launch sequence (stealth jets), seconds after the trigger. Shared by the game
// logic (when the missile is released) and the render side (doors, ejector, trapeze rail), so both stay
// in step from plain data. main: doors open -> missile shown in the bay -> ejector stroke -> release
// (falls clear, motor lights after the weapon's drop time). side (F-22 SRM): door opens -> trapeze swings
// the missile out -> motor lights on the rail and it leaves -> rail retracts -> door closes.
// (While the doors are open the jet would show a short burst of extra radar signature; not modelled.)
export const BAY_T = {
  open: .28,      // main-bay doors fully open
  show: .14,      // missile visible in the open bay
  stroke: .07,    // ejector stroke, ends at release
  ejSpawn: .32,   // main-bay release (logic missile spawned)
  sideOpen: .2,   // side-bay door fully open
  trap: .12,      // trapeze swing-out after the door is open
  sideSpawn: .34, // SRM leaves the rail (motor lit)
  railHold: .1,   // rail stays out after the missile left
  railIn: .25,    // rail retract time
  close: .4,      // doors start closing this long after the missile is clear
  closeT: .45,    // door closing time
};

// Price of upgrading a slot to a tier (tier index 1 or 2), scales with the airframe and slot weight.
const SLOT_WEIGHT = { engine: 1.3, nozzle: 1, propeller: .8, wings: 1.1, airframe: .9, armor: .8, fuel: .6, guns: 1, gun: .9, ordnance: .8, missiles: 1.3, sight: .6, radar: 1.1, sensors: .9, cm: .8 };
export function partPrice(ac, tier, slot = 'engine') {
  const scale = ac.era === 'jet' ? 2.5 : 1;
  const mult = 1 + AIRCRAFT.indexOf(ac.custom ? byId(ac.body) : ac) * 0.15;
  return Math.round((tier === 1 ? 600 : 1600) * scale * mult * (SLOT_WEIGHT[slot] ?? 1) / 50) * 50;
}

// Effective stats from airframe and part tiers.
export function effectiveStats(ac, parts) {
  const s = { ...ac.stats };
  const t = k => parts?.[k] ?? 0;
  const jet = ac.era === 'jet';
  s.speed *= 1 + 0.07 * t('engine');
  s.accel *= 1 + 0.14 * t('engine') + (jet ? 0.06 * t('nozzle') : 0.12 * t('propeller'));
  s.turn *= 1 + 0.08 * t('wings') + (jet ? 0.06 * t('nozzle') : 0.03 * t('propeller'));
  s.roll *= 1 + 0.1 * t('wings');
  s.hp *= 1 + 0.12 * t('airframe') + (jet ? 0 : 0.15 * t('armor'));
  s.armor = jet ? 1 - 0.06 * t('airframe') : 1 - 0.1 * t('armor'); // damage multiplier
  s.boostTime = (ac.era === 'jet' ? 150 : 7) * (1 + 0.4 * t('fuel')); // (afterburner tank, s: jets need the time to reach their real top speed)
  if (jet) {
    s.gun *= 1 + 0.2 * t('gun');
    s.gunRate = [22, 26, 17][t('gun')];
    if (t('gun') === 2) s.gun *= 1.5;
    s.ordnanceCount = 2 + 2 * t('missiles');
    s.mrCount = 2 * t('missiles');
    s.radar *= 1 + 0.2 * t('radar');
    s.lock *= 1 - 0.15 * t('radar');
    s.lockCone = 26 + 7 * t('sensors');
    s.cmCount = [3, 5, 5][t('cm')];
    s.decoy = [.6, .75, .8][t('cm')];
    s.ecm = t('cm') >= 2;
    s.pipRange = 1500;
    s.spread = .012;
  } else {
    s.gun *= 1 + 0.2 * t('guns');
    s.gunRate = 16 + 2 * t('guns');
    s.ordnanceCount = 2 + 2 * t('ordnance');
    s.radar *= 1 + 0.3 * t('radar');
    s.lock = 0; s.lockCone = 0; s.mrCount = 0;
    s.cmCount = [0, 2, 3][t('cm')];
    s.decoy = 0; s.ecm = false;
    s.pipRange = [700, 1100, 1500][t('sight')];
    s.spread = [.016, .011, .007][t('sight')];
  }
  s.fm = flightModel(ac, s);
  return s;
}

// Flight-model constants derived from the stats (used by Battle.fly). Accelerations are per unit mass (m/s²),
// densities are relative to the reference combat altitude FM_HREF.
//   lift  a_L = rho·v²·Lk·CL,   CL = CLa·alpha (falls off past alphaS = CLmax/CLa)
//   drag  a_D = rho·v²·Lk·(CD0 + Ki·CL²)  (+ speedbrake)
//   thrust a_T = T0·shape(v)·rho^0.7 (× ab when boosting)
// Lk is the airframe's wing loading (from base stats, so upgrades don't move it): corner speed of the
// unmodified airframe = cornerF·base speed. CD0 is solved so 1-G level top speed at FM_HREF is dryF·speed and
// ab so it is abF·speed with the burner. speed → drag/thrust calibration, accel → thrust-to-weight,
// turn → G limit and CLmax, roll → roll authority.
export const FM_G = 9.81, FM_H = 8500, FM_HREF = 1500;
export function flightModel(ac, s) {
  const jet = ac.era === 'jet', b = ac.stats;
  const tRef = jet ? 1.6 : 1.4;
  const CLa = jet ? 4.2 : 5.0;
  const real = jet && airframeOf(ac);
  if (real) return realFlightModel(ac, s, real);
  const cl0 = jet ? 1.25 : 1.45, n0 = jet ? 9 : 7.5;
  const gmax = Math.min(jet ? 9.9 : 8.2, n0 * Math.pow(s.turn / tRef, .3));
  const CLmax = cl0 * Math.pow(s.turn / tRef, .55);
  const vc0 = (jet ? .6 : .7) * b.speed * Math.pow(tRef / b.turn, .25);
  const Lk = n0 * FM_G / (cl0 * Math.pow(b.turn / tRef, .55) * vc0 * vc0);
  const Ki = jet ? .15 : .085;
  const dryF = jet ? .9 : .92, abF = jet ? 1.2 : 1.12;
  const T0 = FM_G * s.accel / (jet ? 110 : 80);
  const shape = jet ? v => 1 + .15 * v / s.speed : v => Math.max(.35, 1.3 - .6 * v / s.speed);
  const drag = (v, cd0) => { const qq = v * v * Lk, cl = FM_G / qq; return qq * (cd0 + Ki * cl * cl); };
  const vd = dryF * s.speed, va = abF * s.speed;
  const qd = vd * vd * Lk, cld = FM_G / qd;
  const CD0 = T0 * shape(vd) / qd - Ki * cld * cld;
  const ab = drag(va, CD0) / (T0 * shape(va));
  // the type's character (traits.js): deltas pull harder for a moment and pay for it in induced drag,
  // thrust vectoring flies past the stall, fly-by-wire answers the stick quicker, heavies are slower to start
  const T = traitsOf(ac), CLm = CLmax * (T.delta ? 1.06 : 1);
  return { jet, CLa, CLmax: CLm, alphaS: CLm / CLa * (T.tvc ? 1.35 : 1), gmax, gmin: jet ? -3 : -2.5, Lk, Ki: Ki * (T.delta ? 1.2 : 1), CD0, T0, ab, shape, rollMax: s.roll, vRoll: (jet ? .55 : .6) * b.speed, g: FM_G, H: FM_H, href: FM_HREF,
    tvc: !!T.tvc, cobra: !!(T.tvc || T.cobra), swing: !!T.swing, vtol: !!T.vtol, resp: (T.fbw ? 1.4 : 1) * (T.heavy ? .8 : 1) };
}

// Jets with real airframe numbers (airframes.js): physics from mass, wing area, span, thrust and limits.
//   lift accel = Lk·ρ·v²·CL with Lk = ½·ρ₀·S/m (so wing loading sets the speed a jet can pull its G at),
//   induced drag K = 1/(π·e·AR) (stubby deltas bleed energy in a turn, long wings don't), thrust = T/m (dry, and
//   ×ab with afterburner). Zero-lift drag is solved so the afterburner top speed is the game's top speed. Upgrades
//   scale thrust (accel), lift (turn) and roll as before. Heavier jets answer the stick more slowly.
const RHO0 = 1.06; // kg/m³ at the reference combat altitude
const FM_TOP = 7000; // m: the top of the game's airspace
const FM_MARGIN = 1.25; // Mach-rated jets: solve a little past the real figure, since speed creeps up near the top (subsonic ones use theirs as is)
export const machA = y => 20.05 * Math.sqrt(Math.max(216.65, 288.15 - .0065 * y)); // speed of sound, m/s
// zero-lift drag multiplier against Mach: flat subsonic, a rise through the sound barrier (enough that dry thrust stalls
// near Mach 1 and only the afterburner goes through), then easing so a jet keeps accelerating toward Mach 2
export const waveDrag = M => M < .8 ? 1 : M < 1.1 ? 1 + 1.8 * ((M - .8) / .3) ** 2 : Math.max(1.7, 2.8 - .9 * (M - 1.1));
// top speed from the real figure in ac.real.speed: 'Mach 2.05' (at altitude) or '1,106 km/h'
function realTopSpeed(ac) {
  const t = ac.real?.speed ?? ''; let m = t.match(/Mach\s*([\d.]+)/i);
  if (m) return +m[1] * machA(FM_TOP);
  m = t.match(/([\d,]+)\s*km\/h/); return m ? +m[1].replace(/,/g, '') / 3.6 : null;
}
function realFlightModel(ac, s, R) {
  const b = ac.stats, T = traitsOf(ac);
  const up = { t: s.accel / b.accel, l: Math.pow(s.turn / b.turn, .5), r: s.roll / b.roll };
  const Lk = .5 * RHO0 * R.S / R.m;
  const AR = R.b * R.b / R.S, Ki = 1 / (Math.PI * .8 * AR);
  const CLmax = R.cl * up.l, alphaS = R.aoa * Math.PI / 180, CLa = CLmax / alphaS;
  const gmax = Math.min(R.g + 1, R.g * Math.pow(up.l, .6));
  const T0 = R.Td * 1000 / R.m * up.t, ab = Math.max(1.1, R.T / R.Td); // (no afterburner: boost is a short over-rev)
  const shape = () => 1, abRam = M => 1 + .6 * Math.max(0, M - .5); // dry thrust flat with speed; the afterburner gains from ram air past Mach .5 (so turning fights use the real static thrust)
  // real top speed: 'Mach 2.05' is reached on afterburner at the top of the game's airspace (7,000 m), where
  // the air is thin; lower down the same jet is slower, as in reality. Past Mach ~0.85 wave drag climbs steeply
  // (the transonic drag rise), so a jet needs its afterburner to go supersonic and the last tenths come slowly.
  const v7 = (realTopSpeed(ac) ?? 1.2 * s.speed) * (/Mach/i.test(ac.real?.speed ?? '') ? FM_MARGIN : 1), rho7 = Math.exp(-(FM_TOP - FM_HREF) / FM_H), a7 = machA(FM_TOP);
  const q7 = Lk * rho7 * v7 * v7, cl7 = FM_G / q7;
  const CD0 = Math.max(.003, (T0 * ab * abRam(v7 / a7) * Math.pow(rho7, .7) / q7 - Ki * cl7 * cl7) / waveDrag(v7 / a7));
  const mass = Math.min(1.2, Math.max(.72, Math.pow(12000 / R.m, .25)));
  return { jet: true, real: R, wave: true, abRam, CLa, CLmax, alphaS, gmax, gmin: -3, Lk, Ki, CD0, T0, ab, shape,
    rollMax: R.roll * Math.PI / 180 * up.r, vRoll: .55 * b.speed, g: FM_G, H: FM_H, href: FM_HREF,
    tvc: !!T.tvc, cobra: !!(T.tvc || T.cobra), swing: !!T.swing, vtol: !!T.vtol, resp: (T.fbw ? 1.35 : 1) * (T.heavy ? .85 : 1) * mass };
}

// Rewards, as specified.
export const XP_RULES = { complete: 100, kill: 100, assist: 25 };
export const MONEY_BASE = { win: 200, loss: 100 };

export const SQUAD_NAMES = ['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo'];
export const SECTOR_NAMES = ['Sector 1 Reef', 'Sector 2 Strait', 'Sector 3 Atoll', 'Sector 4 Cape', 'Sector 5 Shoal'];

export const CALLSIGNS = ['Talon', 'Ember', 'Nimbus', 'Rook', 'Vesper', 'Kite', 'Halo', 'Ronin', 'Flint', 'Sable',
  'Comet', 'Wisp', 'Brass', 'Jolt', 'Mako', 'Orca', 'Pike', 'Quill', 'Raze', 'Sora', 'Tempest', 'Umbra', 'Vane', 'Wren',
  'Yuki', 'Zephyr', 'Ash', 'Bolt', 'Cinder', 'Drift', 'Echo', 'Fang', 'Gust', 'Hex', 'Iris', 'Jinx', 'Koi', 'Lark', 'Moth', 'Nova'];
