// Ember Circuit — a tiny seeded random generator so a screenshot scene (or a
// race against the AI) can be replayed exactly from one seed.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A random number in [min, max). */
export function range(rng, min, max) {
  return min + rng() * (max - min);
}

/** Pick one item from an array. */
export function pick(rng, items) {
  return items[Math.floor(rng() * items.length)];
}
