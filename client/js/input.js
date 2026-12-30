// Rebindable controls for keyboard and mouse. Each action has up to two bindings. Codes are KeyboardEvent.code
// values ('KeyW', 'Space', 'ShiftLeft'…), mouse buttons 'Mouse0'…'Mouse4' (0 left, 1 middle, 2 right,
// 3 back side button, 4 forward side button) and the wheel ('WheelUp', 'WheelDown', tap actions only).
export const ACTIONS = [
  // id, label, default bindings, kind (hold = while pressed, tap = once per press)
  ['pull', 'Pitch up (pull)', ['KeyS', 'ArrowDown'], 'hold'],
  ['push', 'Pitch down (push)', ['KeyW', 'ArrowUp'], 'hold'],
  ['rollL', 'Roll left', ['KeyA', 'ArrowLeft'], 'hold'],
  ['rollR', 'Roll right', ['KeyD', 'ArrowRight'], 'hold'],
  ['yawL', 'Rudder left', ['Comma', ''], 'hold'],
  ['yawR', 'Rudder right', ['Period', ''], 'hold'],
  ['fire', 'Fire guns', ['Mouse0', 'Space'], 'hold'],
  ['missile', 'Fire selected weapon (missiles, rockets, bombs)', ['Mouse2', 'KeyG'], 'tap'],
  ['wswitch', 'Switch weapon', ['KeyT', ''], 'tap'],
  ...[1, 2, 3, 4, 5, 6, 7].map(n => ['w' + n, `Select weapon ${n} (as listed on the HUD)`, ['Digit' + n, 'Numpad' + n], 'tap']),
  ['boost', 'Boost (afterburner)', ['ShiftLeft', 'Mouse4'], 'hold'],
  ['brake', 'Air brake', ['KeyB', 'Mouse3'], 'hold'],
  ['radar', 'Radar on / off (off: harder to lock, but no radar missiles)', ['KeyN', ''], 'tap'],
  ['flares', 'Flares / countermeasures', ['KeyV', ''], 'tap'],
  ['target', 'Next target', ['KeyR', 'WheelDown'], 'tap'],
  ['camera', 'Cockpit / chase view', ['KeyC', ''], 'tap'],
  ['freelook', 'Free look (hold; double-tap to lock the view) · classic: swap mouse role', ['KeyF', ''], 'hold'],
  ['zoom', 'Zoom (hold)', ['', ''], 'hold'],
  ['recenter', 'Put camera back behind jet', ['KeyH', 'Mouse1'], 'tap'],
  ['lookL', 'Look left', ['KeyQ', ''], 'hold'],
  ['lookR', 'Look right', ['KeyE', ''], 'hold'],
  ['lookU', 'Look up', ['KeyZ', ''], 'hold'],
  ['lookD', 'Look down', ['KeyX', ''], 'hold'],
  ['lookBack', 'Look back (hold)', ['KeyY', ''], 'hold'],
  ['map', 'Full map (open / close)', ['KeyM', ''], 'tap'],
  ['board', 'Scoreboard and your statistics (hold)', ['Tab', ''], 'hold'],
  ['tracer', 'Tracer rounds (off / every 4th / every round)', ['KeyU', ''], 'tap'],
  ['gear', 'Landing gear (up / down)', ['KeyL', ''], 'tap'],
  ['hover', 'Hover mode on / off (VTOL jets: F-35B, Harrier)', ['KeyJ', ''], 'tap'],
  ['pause', 'Pause menu (Esc always works)', ['KeyP', ''], 'tap'],
];

// Mouse aim: the mouse points, the jet flies to the point. W/S pitch, A/D roll and Q/E rudder take over
// from the mouse while held; Shift afterburner, Ctrl/B air brake, C free look, X lock target, Z or right click zoom.
export const WT_BINDS = {
  pull: ['KeyS', 'ArrowDown'], push: ['KeyW', 'ArrowUp'], rollL: ['KeyA', 'ArrowLeft'], rollR: ['KeyD', 'ArrowRight'], yawL: ['KeyQ', ''], yawR: ['KeyE', ''],
  fire: ['Mouse0', ''], missile: ['Space', 'Mouse4'], boost: ['ShiftLeft', ''], brake: ['ControlLeft', 'KeyB'], flares: ['KeyF', 'Mouse3'],
  target: ['KeyX', 'Mouse1'], wswitch: ['KeyT', ''], camera: ['KeyV', ''], freelook: ['KeyC', ''], zoom: ['KeyZ', 'Mouse2'], recenter: ['KeyH', ''],
  lookL: ['', ''], lookR: ['', ''], lookU: ['', ''], lookD: ['', ''], lookBack: ['KeyY', ''], pause: ['KeyP', ''], radar: ['KeyN', ''], map: ['KeyM', ''], tracer: ['KeyU', ''], board: ['Tab', ''], gear: ['KeyL', ''], hover: ['KeyJ', ''],
  ...Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map(n => ['w' + n, ['Digit' + n, 'Numpad' + n]])),
};
export function defaultBinds(style = 'classic') {
  const b = {};
  for (const [id, , d] of ACTIONS) b[id] = (style === 'aim' ? WT_BINDS[id] ?? ['', ''] : d).slice();
  return b;
}
// Saved bindings merged over the defaults, so new actions get their default keys.
export function bindsFrom(saved) {
  const b = defaultBinds();
  if (saved) for (const id in b) if (Array.isArray(saved[id])) b[id] = [saved[id][0] ?? '', saved[id][1] ?? ''];
  // older saves: F used to fire missiles and middle click dropped flares; those now belong to free look / recentre
  if (saved && !saved.freelook) {
    b.missile = b.missile.map(c => c === 'KeyF' ? 'KeyG' : c);
    b.flares = b.flares.map(c => c === 'Mouse1' ? '' : c);
    for (const id in b) if (id !== 'missile' && b[id].includes('KeyG')) b.missile = b.missile.map(c => c === 'KeyG' ? '' : c);
  }
  return b;
}

const NAMES = {
  Mouse0: 'Left click', Mouse1: 'Middle click', Mouse2: 'Right click', Mouse3: 'Mouse back', Mouse4: 'Mouse forward',
  WheelUp: 'Wheel up', WheelDown: 'Wheel down', Space: 'Space', ShiftLeft: 'L Shift', ShiftRight: 'R Shift',
  ControlLeft: 'L Ctrl', ControlRight: 'R Ctrl', AltLeft: 'L Alt', AltRight: 'R Alt', ArrowUp: '↑', ArrowDown: '↓',
  ArrowLeft: '←', ArrowRight: '→', Comma: ',', Period: '.', Slash: '/', Semicolon: ';', Quote: "'", BracketLeft: '[',
  BracketRight: ']', Backquote: '`', Minus: '-', Equal: '=', Backslash: '\\', Enter: 'Enter', Tab: 'Tab', CapsLock: 'Caps',
};
export function codeLabel(code) {
  if (!code) return '—';
  if (NAMES[code]) return NAMES[code];
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return 'Num ' + code.slice(6);
  return code;
}
export const mouseCode = e => 'Mouse' + e.button;
