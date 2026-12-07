// Logical viewport. On touch devices the game always runs in landscape: when the browser viewport is
// taller than wide, the whole page is turned 90° with CSS and everything sizes itself from these
// logical dimensions instead of innerWidth / innerHeight.
const coarse = () => matchMedia('(pointer: coarse)').matches;
export const view = { rot: false, w: innerWidth, h: innerHeight };

// Client (screen) coordinates → logical page coordinates.
export function pt(e) {
  return view.rot ? { x: e.clientY, y: innerWidth - e.clientX } : { x: e.clientX, y: e.clientY };
}
// Pointer position relative to an element's logical top-left corner.
export function local(e, el) {
  const r = el.getBoundingClientRect();
  return view.rot ? { x: e.clientY - r.top, y: r.right - e.clientX } : { x: e.clientX - r.left, y: e.clientY - r.top };
}

export function updateView() {
  const W = innerWidth, H = innerHeight;
  const rot = coarse() && H > W;
  view.rot = rot; view.w = rot ? H : W; view.h = rot ? W : H;
  const de = document.documentElement, b = document.body, st = de.style;
  de.classList.toggle('rot', rot);
  de.classList.toggle('w900', view.w <= 900);
  de.classList.toggle('w760', view.w <= 760);
  de.classList.toggle('land', view.h <= 500 && view.w > view.h);
  st.setProperty('--vw', view.w / 100 + 'px'); st.setProperty('--vh', view.h / 100 + 'px');
  if (b) {
    if (rot) { b.style.width = view.w + 'px'; b.style.height = view.h + 'px'; b.style.transform = `translate(${W}px,0) rotate(90deg)`; }
    else { b.style.width = b.style.height = b.style.transform = ''; }
  }
  return view;
}
updateView();
