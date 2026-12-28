/**
 * The generator's randomness: a stream drawn from in order, always the same
 * for a seed. Each part of a map forks its own, so changing how one is made
 * doesn't reshuffle the others.
 */
export class Rng {
  private state: number

  constructor(readonly seed: number) {
    this.state = seed >>> 0
  }

  /** 0 (included) to 1 (not). */
  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0
    let t = this.state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32
  }

  range(min: number, max: number): number {
    return min + this.next() * (max - min)
  }

  /** A whole number from `min` to `max`, both included. */
  int(min: number, max: number): number {
    return min + Math.floor(this.next() * (max - min + 1))
  }

  chance(p: number): boolean {
    return this.next() < p
  }

  pick<T>(list: readonly T[]): T {
    return list[Math.floor(this.next() * list.length)]
  }

  /** One of the list, the likelier the more it weighs. */
  weighted<T>(list: readonly T[], weight: (item: T) => number): T {
    let at = this.next() * list.reduce((n, item) => n + weight(item), 0)
    return list.find((item) => (at -= weight(item)) < 0) ?? list[list.length - 1]
  }

  shuffle<T>(list: readonly T[]): T[] {
    const out = [...list]
    for (let i = out.length - 1; i > 0; i--) {
      const j = this.int(0, i)
      ;[out[i], out[j]] = [out[j], out[i]]
    }
    return out
  }

  fork(name: string): Rng {
    let h = 0x811c9dc5 ^ this.seed
    for (const c of name) h = Math.imul(h ^ (c.codePointAt(0) ?? 0), 0x01000193)
    h = Math.imul(h ^ (h >>> 16), 0x45d9f3b)
    return new Rng((h ^ (h >>> 16)) >>> 0)
  }
}

/** Smooth noise over the plane, 0 to 1, with bumps about `scale` tiles wide. */
export function noise2d(seed: number, scale: number): (x: number, y: number) => number {
  const at = (i: number, j: number) => {
    let h = Math.imul(i, 0x27d4eb2d) ^ Math.imul(j, 0x165667b1) ^ Math.imul(seed | 0, 0x9e3779b1)
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b)
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
    return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32
  }
  const ease = (t: number) => t * t * (3 - 2 * t)
  const layer = (x: number, y: number) => {
    const i = Math.floor(x)
    const j = Math.floor(y)
    const u = ease(x - i)
    const v = ease(y - j)
    const top = at(i, j) * (1 - u) + at(i + 1, j) * u
    const low = at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u
    return top * (1 - v) + low * v
  }
  return (x, y) =>
    (layer(x / scale, y / scale) * 2 + layer((x / scale) * 2.1 + 17, (y / scale) * 2.1 + 5)) / 3
}
