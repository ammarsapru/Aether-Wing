import { view, pt, local } from './view.js?v=119';
// On-screen flight controls for touch screens: floating stick on the left,
// action buttons on the right. Exposes a plain state object the battle reads.
// Touch mode follows the input the player actually used last (a tap vs a mouse click), so a PC with a
// touchscreen and a mouse plays with the mouse. Before any input, fall back to the primary pointer type.
let lastTouch = null;
addEventListener('pointerdown', e => { lastTouch = e.pointerType !== 'mouse'; }, { capture: true, passive: true });
export const isTouch = () => lastTouch ?? (matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches);

export class TouchControls {
  constructor(root, actions) {
    this.state = { x: 0, y: 0, fire: false, boost: false, brake: false, yaw: 0, lookX: 0, lookY: 0 };
    this.actions = actions;
    const el = this.el = document.createElement('div');
    el.id = 'touch';
    el.innerHTML = `
      <div class="tz" id="tzStick"><div class="tbase"><div class="tknob"></div></div><div class="tlab">Drag to fly</div></div>
      <div class="tlook" id="tzLook"><div class="tlab">Drag to look</div></div>
      <div class="tbtns">
        <button class="tb big fire" data-hold="fire" aria-label="Guns">GUN</button>
        <button class="tb msl" data-tap="missile" aria-label="Missile or rocket">MSL</button>
        <button class="tb boost" data-hold="boost" aria-label="Boost">BOOST</button>
        <button class="tb brake" data-hold="brake" aria-label="Air brake">BRAKE</button>
        <button class="tb cm" data-tap="cm" aria-label="Countermeasures">CM</button>
        <button class="tb yl" data-yaw="-1" aria-label="Rudder left">◀</button>
        <button class="tb yr" data-yaw="1" aria-label="Rudder right">▶</button>
      </div>
      <div class="ttop">
        <button class="tb sm" data-tap="target">TGT</button>
        <button class="tb sm" data-tap="wswitch">WPN</button>
        <button class="tb sm" data-tap="camera">CAM</button>
        <button class="tb sm" data-tap="map">MAP</button>
        <button class="tb sm" data-tap="gear">GEAR</button>
        <button class="tb sm" data-tap="full">⤢</button>
        <button class="tb sm" data-tap="menu">☰</button>
      </div>`;
    root.appendChild(el);
    const zone = el.querySelector('#tzStick'), base = zone.querySelector('.tbase'), knob = zone.querySelector('.tknob');
    let id = null, ox = 0, oy = 0;
    const R = 62;
    zone.addEventListener('pointerdown', e => {
      if (id !== null) return;
      id = e.pointerId; zone.setPointerCapture(id);
      const l = local(e, zone), q = pt(e);
      ox = q.x; oy = q.y;
      base.style.left = l.x + 'px'; base.style.top = l.y + 'px'; base.classList.add('on');
      knob.style.transform = 'translate(-50%,-50%)';
      e.preventDefault();
    });
    zone.addEventListener('pointermove', e => {
      if (e.pointerId !== id) return;
      const q = pt(e); let dx = q.x - ox, dy = q.y - oy;
      const d = Math.hypot(dx, dy);
      if (d > R) { dx *= R / d; dy *= R / d; }
      knob.style.transform = `translate(calc(-50% + ${dx}px),calc(-50% + ${dy}px))`;
      // small dead zone, then a soft curve for fine aiming
      const curve = v => { const a = Math.max(0, Math.abs(v) - .08) / .92; return Math.sign(v) * a ** 1.4; };
      this.state.x = curve(dx / R); this.state.y = curve(dy / R);
    });
    const end = e => {
      if (e.pointerId !== id) return;
      id = null; this.state.x = this.state.y = 0; base.classList.remove('on');
    };
    zone.addEventListener('pointerup', end); zone.addEventListener('pointercancel', end);

    // Free look: drag on the empty right side of the screen to turn the view around the jet
    // (does not steer); the camera springs back behind the jet on release.
    const look = el.querySelector('#tzLook');
    let lid = null, lx0 = 0, ly0 = 0;
    const LR = 110;
    look.addEventListener('pointerdown', e => {
      if (lid !== null) return;
      lid = e.pointerId; look.setPointerCapture(lid);
      const q = pt(e); lx0 = q.x; ly0 = q.y; e.preventDefault();
    });
    look.addEventListener('pointermove', e => {
      if (e.pointerId !== lid) return;
      const q = pt(e);
      this.state.lookX = Math.max(-1, Math.min(1, (q.x - lx0) / LR));
      this.state.lookY = Math.max(-1, Math.min(1, -(q.y - ly0) / LR));
    });
    const lend = e => { if (e.pointerId !== lid) return; lid = null; this.state.lookX = this.state.lookY = 0; };
    look.addEventListener('pointerup', lend); look.addEventListener('pointercancel', lend);

    for (const b of el.querySelectorAll('.tb')) {
      const hold = b.dataset.hold, tap = b.dataset.tap, yaw = b.dataset.yaw;
      b.addEventListener('pointerdown', e => {
        e.preventDefault(); b.setPointerCapture(e.pointerId); b.classList.add('dn');
        if (hold) this.state[hold] = true;
        if (yaw) this.state.yaw = +yaw;
        if (tap) this.actions[tap]?.();
        navigator.vibrate?.(8);
      });
      const up = () => { b.classList.remove('dn'); if (hold) this.state[hold] = false; if (yaw) this.state.yaw = 0; };
      b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up);
      b.addEventListener('contextmenu', e => e.preventDefault());
    }
  }
  dispose() { this.el.remove(); }
}
