// Small deterministic noise helpers shared by the world engine and stage builders.
export function hash(x, y) { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); }
export function vnoise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  return (hash(ix, iy) * (1 - u) + hash(ix + 1, iy) * u) * (1 - v) + (hash(ix, iy + 1) * (1 - u) + hash(ix + 1, iy + 1) * u) * v;
}
export function fbm(x, y, o = 5) { let a = 0, f = 1, amp = .5; for (let i = 0; i < o; i++) { a += vnoise(x * f, y * f) * amp; f *= 2.03; amp *= .5; } return a; }
export function ridged(x, y, o = 5) { let a = 0, f = 1, amp = .5, w = 1; for (let i = 0; i < o; i++) { let n = 1 - Math.abs(vnoise(x * f, y * f) * 2 - 1); n *= n * w; w = Math.min(1, n * 2); a += n * amp; f *= 2.1; amp *= .5; } return a; }
export const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const lerp = (a, b, t) => a + (b - a) * t;
export function rng(seed) { let s = seed >>> 0 || 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; }

