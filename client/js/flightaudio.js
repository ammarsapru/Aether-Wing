// What the player hears of flying: their engine, the sound barrier, and other jets passing close.
// Reads the battle every frame and changes nothing in it except the plane's own audio markers.
import { sfx, engineSound, engineUpdate, gunVoiceOf } from './audio.js?v=106';
import { airframeOf } from './airframes.js?v=106';

// Mach number from true airspeed and the standard atmosphere, the same figure the HUD shows
export const machOf = p => p.speed / (20.05 * Math.sqrt(Math.max(216.65, 288.15 - .0065 * p.pos.y)));

export function startEngine(ac) {
  const R = ac.era === 'jet' ? airframeOf(ac) : null;
  engineSound(true, { era: ac.era, burner: !R || R.T > R.Td * 1.02, thrust: R?.Td, gun: gunVoiceOf(ac.id, ac.era) });
}

export function flightAudio(b) {
  const P = b.player, jet = P.ac.era === 'jet', M = machOf(P), quiet = !P.alive || (b.paused && !b.net);
  engineUpdate(quiet ? 0 : P.ctl.brake ? .35 : P.boosting ? 1 : .7, P.speed / P.stats.speed, P.boosting, M);
  if (quiet) { if (!P.alive) P._machN = null; return; }
  // each whole Mach number sounds once on the way up, and is armed again after slowing well below it
  if (jet) {
    const n = Math.min(2, Math.floor(M));
    if (P._machN == null) P._machN = n; // spawned at speed: nothing to announce
    else if (n > P._machN) { P._machN = n; sfx('mach' + n); b.say('mach' + n); }
    else if (M < P._machN - .05) P._machN = n;
  }
  // a jet sweeping past the camera: sound it just before its closest point
  for (const p of b.planes) {
    if (p === P || !p.alive || p.ac.era !== 'jet') { p._fbD = null; continue; }
    const d = b.camDist(p.pos), was = p._fbD; p._fbD = d;
    if (was == null || !(b.rawDt > 0) || b.time - (p._fbT ?? -9) < 4) continue;
    const closing = (was - d) / b.rawDt;
    if (closing > 90 && d < 420 && d / closing < .7) { p._fbT = b.time; sfx('flyby', Math.min(1, .35 + closing / 700) * (1 - d / 600)); }
  }
}
