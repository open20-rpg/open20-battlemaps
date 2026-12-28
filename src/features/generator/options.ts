import { type LoadedKind, type MapOption } from "./kinds"
import { Rng } from "./rng"

/** What a map can be asked for: everything's random until it's picked, and the seed says to what it comes. */

export const RANDOM = "random"
/** The option that's the same in every kind of map. */
export const SIZE = "size"

export interface GeneratorOptions {
  /** A kind's key, or random. */
  kind: string
  seed: number
  /** What was picked, by option; anything missing or "random" is up to the seed. */
  picks: Record<string, string>
  /** A size of its own, in tiles, instead of one of the usual ones. */
  custom?: { width: number; height: number } | null
}

/** Options with nothing left to chance. */
export interface Resolved {
  kind: LoadedKind
  seed: number
  picks: Record<string, string>
  custom: { width: number; height: number } | null
}

/** The largest of `sizes` from the one picked down that fits in the tiles asked for, or the least. */
export function sizeWithin<T>(
  sizes: Record<string, T>,
  o: Pick<Resolved, "picks" | "custom">,
  fits: (size: T, custom: { width: number; height: number }) => boolean,
): T {
  const all = ["huge", "large", "medium", "small"].map((id) => sizes[id])
  const from = Math.max(0, all.indexOf(sizes[o.picks.size] ?? sizes.medium))
  const { custom } = o
  if (!custom) return all[from]
  return all.slice(from).find((size) => fits(size, custom)) ?? sizes.small
}

export const randomSeed = (): number => 1 + Math.floor(Math.random() * 999999)

export const MIN_SIDE = 16
export const MAX_SIDE = 120

/** The values the dice pick from, each as many times as it weighs. */
const chances = (option: MapOption): string[] =>
  option.values.flatMap((v) => Array.from({ length: v.weight ?? 1 }, () => v.id))

/** Null when there's no such kind of map (or none at all). */
export function resolveOptions(o: GeneratorOptions, kinds: readonly LoadedKind[]): Resolved | null {
  const kind =
    o.kind === RANDOM && kinds.length > 0
      ? new Rng(o.seed).fork("kind").pick(kinds)
      : kinds.find((k) => k.key === o.kind)
  if (!kind) return null
  const { id, options } = kind.kind
  const picks = Object.fromEntries(
    options.map((option) => {
      const own = o.picks[option.id]
      // Each option has its own dice: setting one leaves what the others came to.
      const rolled = new Rng(o.seed).fork(`option ${id} ${option.id}`).pick(chances(option))
      return [option.id, option.values.some((v) => v.id === own) ? own : rolled]
    }),
  )
  const side = (n: number) => Math.min(MAX_SIDE, Math.max(MIN_SIDE, Math.round(n)))
  const custom = o.custom ? { width: side(o.custom.width), height: side(o.custom.height) } : null
  return { kind, seed: o.seed, picks, custom }
}
