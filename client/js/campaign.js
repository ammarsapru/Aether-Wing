// Offline campaign: scripted missions (plain data; MissionMode in modes.js runs them).
//
// Coordinates are world metres: your side (team 0) starts at -z and flies +z, the enemy the mirror.
// ground: units placed for the mission. at = [x, z] centre, n units spread round it, tag 'obj' marks
// mission targets (or units to protect in a defend mission), path = waypoints for trucks.
// goal: destroy (tagged enemy units, need = how many), kills (aircraft shot down by your side),
// defend (keep `need` tagged friendly units alive until the clock runs out), convoy (trucks home).
// wing / enemy: aircraft per side, you included. strikers: enemy bots flying ground-attack loadouts.
export const MISSIONS = [
  { id: 'm1', title: 'First Sortie', stage: 'valley', time: 360, lives: 3, wing: 4, enemy: 4, skill: .45, reward: 1500,
    brief: 'An enemy supply convoy is crossing the valley. Destroy all four trucks before they reach the hills.',
    ground: [{ type: 'truck', team: 1, at: [-5000, 2600], n: 4, tag: 'obj', path: [[5500, 2600]] }, { type: 'aaa', team: 1, at: [0, 3400], n: 2 }],
    goal: { type: 'destroy' } },
  { id: 'm2', title: 'Flak Alley', stage: 'giza', time: 420, lives: 3, wing: 4, enemy: 6, skill: .55, reward: 2000,
    brief: 'Two search radars guide the enemy flak belt. Knock out both radars. Expect heavy anti-aircraft fire.',
    ground: [{ type: 'radar', team: 1, at: [-2500, 4200], n: 1, tag: 'obj' }, { type: 'radar', team: 1, at: [2800, 4600], n: 1, tag: 'obj' },
      { type: 'aaa', team: 1, at: [-2500, 4200], n: 3, spread: 500 }, { type: 'aaa', team: 1, at: [2800, 4600], n: 3, spread: 500 }],
    goal: { type: 'destroy' } },
  { id: 'm3', title: 'Armour Column', stage: 'rome', time: 420, lives: 3, wing: 6, enemy: 8, skill: .55, reward: 2400,
    brief: 'A tank column is massing for an attack. Destroy at least 6 of the 8 tanks. Bring bombs or rockets.',
    ground: [{ type: 'tank', team: 1, at: [-1500, 2200], n: 4, tag: 'obj', spread: 300 }, { type: 'tank', team: 1, at: [1800, 3000], n: 4, tag: 'obj', spread: 300 },
      { type: 'aaa', team: 1, at: [0, 2700], n: 2, spread: 800 }],
    goal: { type: 'destroy', need: 6 } },
  { id: 'm4', title: 'Hold the Line', stage: 'wall', time: 300, lives: 3, wing: 8, enemy: 10, strikers: 6, skill: .6, reward: 2800,
    brief: 'Enemy strike flights are coming for our forward radar sites. Keep at least 2 of the 4 radars standing for five minutes.',
    ground: [{ type: 'radar', team: 0, at: [-3000, -2500], n: 2, tag: 'obj', spread: 700 }, { type: 'radar', team: 0, at: [3000, -2800], n: 2, tag: 'obj', spread: 700 },
      { type: 'aaa', team: 0, at: [0, -2700], n: 3, spread: 2500 }],
    goal: { type: 'defend', need: 2 } },
  { id: 'm5', title: 'SAM Hunt', stage: 'harbor', time: 480, lives: 3, wing: 6, enemy: 8, skill: .6, reward: 3200,
    brief: 'Three SAM sites cover the harbour. Destroy all three. Fly low under their radar, or use stand-off weapons.',
    ground: [{ type: 'sam', team: 1, at: [-4000, 3500], n: 1, tag: 'obj' }, { type: 'sam', team: 1, at: [0, 5200], n: 1, tag: 'obj' }, { type: 'sam', team: 1, at: [4200, 3800], n: 1, tag: 'obj' },
      { type: 'radar', team: 1, at: [0, 4300], n: 1 }, { type: 'aaa', team: 1, at: [0, 4300], n: 4, spread: 3500 }],
    goal: { type: 'destroy' } },
  { id: 'm6', title: 'Air Superiority', stage: 'petra', time: 480, lives: 3, wing: 8, enemy: 12, skill: .7, reward: 3500,
    brief: 'Enemy aces have taken the canyons. Your flight must shoot down 15 aircraft to clear the sky.',
    ground: [], goal: { type: 'kills', n: 15 } },
  { id: 'm7', title: 'Supply Run', stage: 'valley', time: 520, lives: 3, wing: 8, enemy: 10, strikers: 5, skill: .65, reward: 3800,
    brief: 'Our convoy must cross the valley. Escort the five trucks and get at least 3 of them to the far side.',
    ground: [{ type: 'truck', team: 0, at: [-4800, -1500], n: 5, tag: 'obj', path: [[4800, 1300]] },
      { type: 'aaa', team: 1, at: [-1500, 0], n: 2, spread: 900 }, { type: 'sam', team: 1, at: [2000, 1800], n: 1 }],
    goal: { type: 'convoy', need: 3 } },
  { id: 'm8', title: 'Final Strike', stage: 'giza', time: 600, lives: 3, wing: 12, enemy: 16, strikers: 4, skill: .8, reward: 6000,
    brief: 'Take the fight to the enemy airbase. Destroy its SAM, flak and radar defences. Their best pilots will be waiting.',
    ground: [], base: true, goal: { type: 'destroy', baseDefence: true } },
  { id: 'm9', title: 'Fjord Patrol', stage: 'fjord', time: 520, lives: 3, wing: 8, enemy: 12, skill: .75, reward: 4200,
    brief: 'Raiders are using the fjords to slip under our radar. Hunt them between the cliffs and shoot down 16 aircraft.',
    ground: [], goal: { type: 'kills', n: 16 } },
  { id: 'm10', title: 'Ring of Fire', stage: 'volcano', time: 540, lives: 3, wing: 10, enemy: 14, skill: .8, reward: 5000,
    brief: 'The enemy wing is based in the ash clouds over the islands. Break it: 20 kills before the clock runs out.',
    ground: [], goal: { type: 'kills', n: 20 } },
  { id: 'm11', title: 'City Lights', stage: 'neon', time: 600, lives: 3, wing: 12, enemy: 16, skill: .85, reward: 7000,
    brief: 'A night battle over the megacity. Their best pilots fly the tower canyons. Bring down 24 of them.',
    ground: [], goal: { type: 'kills', n: 24 } },
];
export const missionById = id => MISSIONS.find(m => m.id === id) ?? MISSIONS[0];
// A mission unlocks when the one before it is done.
export const missionOpen = (save, i) => i === 0 || !!save.campaign?.[MISSIONS[i - 1].id];
