/**
 * Seeded randomness addressed by name instead of drawn from one stream:
 * `rand("chairs", 3, "flip")` is always the same number for a seed. Adding
 * or dropping an item while a room is resized then doesn't reshuffle every
 * item placed after it.
 */
export type Rand = (...keys: (string | number)[]) => number

export function seededRandom(seed: number): Rand {
  return (...keys) => {
    // FNV-1a over the keys, then a finalizer that spreads close hashes apart.
    let h = 0x811c9dc5 ^ Math.imul(seed | 0, 0x9e3779b1)
    for (const c of keys.join("/")) h = Math.imul(h ^ (c.codePointAt(0) ?? 0), 0x01000193)
    h = Math.imul(h ^ (h >>> 16), 0x45d9f3b)
    h = Math.imul(h ^ (h >>> 16), 0x45d9f3b)
    return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32
  }
}
