/* =====================================================================
   Deterministic randomness — one shared stream for the whole project.
   No Math.random anywhere. Same seed => same world on every reload.
   ===================================================================== */

/* Fast 32-bit PRNG (mulberry32) — returns floats in [0, 1) */
export function mulberry32(seed) {
  let a = seed | 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* Shared stream — module import order in main.js is fixed, so the
   sequence of rand()/pick()/jitterRGB() calls is stable. */
export const rng = mulberry32(20261206);

/* rand(n) -> [0,n) ; rand(a,b) -> [a,b) */
export function rand(a, b) {
  return b === undefined ? rng() * a : a + rng() * (b - a);
}

/* Inclusive integer range */
export function randInt(a, b) {
  return Math.floor(a + rng() * (b - a + 1));
}

/* Uniform element */
export function pick(arr) {
  return arr[Math.floor(rng() * arr.length)];
}

/* Fresh independent stream (same shape as the module-level helpers) */
export function makeRandom(seed) {
  const r = mulberry32(seed);
  const rnd = (a, b) => (b === undefined ? r() * a : a + r() * (b - a));
  const rndInt = (a, b) => Math.floor(a + r() * (b - a + 1));
  const rndPick = (arr) => arr[Math.floor(r() * arr.length)];
  return { rng: r, rand: rnd, randInt: rndInt, pick: rndPick };
}

/* Smooth deterministic 2D value noise in [-1, 1].
   Hash-based integer lattice + quintic smoothstep interpolation.
   Used for biome border perturbation and organic terrain detail. */
export function makeValueNoise2D(seed) {
  const s = (seed | 0) >>> 0;

  const hash = (ix, iy) => {
    let h = Math.imul(ix | 0, 374761393) + Math.imul(iy | 0, 668265263) + Math.imul(s, 1442695041);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return ((h >>> 0) / 4294967296) * 2 - 1;
  };

  // Quintic fade: 6t^5 - 15t^4 + 10t^3
  const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);

  return function valueNoise2D(x, y) {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = x - x0;
    const fy = y - y0;
    const u = fade(fx);
    const v = fade(fy);

    const a = hash(x0, y0);
    const b = hash(x0 + 1, y0);
    const c = hash(x0, y0 + 1);
    const d = hash(x0 + 1, y0 + 1);

    const top = a + (b - a) * u;
    const bot = c + (d - c) * u;
    return top + (bot - top) * v;
  };
}
