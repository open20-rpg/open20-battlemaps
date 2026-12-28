import { Rng } from "./rng"

/**
 * What can be asked of a map, as data: each kind of map lists its options and
 * their values, and the dialog shows them. Anything left alone is random: the
 * seed picks it.
 */

export const MAP_KINDS = [
  "dungeon",
  "cavern",
  "sewer",
  "maze",
  "castle",
  "tavern",
  "village",
  "road",
  "wilderness",
  "coast",
  "farm",
  "city",
  "harbor",
  "ship",
  "arena",
  "monastery",
  "mansion",
  "tower",
  "camp",
  "islands",
] as const
export type MapKind = (typeof MAP_KINDS)[number]

export const RANDOM = "random"

export interface OptionSpec {
  id: string
  /** The values the seed picks from; some may be listed more than once, to come up more. */
  values: readonly string[]
  /** Values that only come up when asked for. */
  only?: readonly string[]
  /** Hidden among the advanced ones. */
  advanced?: boolean
}

/** Every kind has it, so it can be set before one is picked. */
export const SIZE: OptionSpec = {
  id: "size",
  values: ["small", "medium", "medium", "large"],
  only: ["huge"],
}
const FURNITURE: OptionSpec = {
  id: "furniture",
  values: ["full"],
  only: ["sparse", "empty"],
  advanced: true,
}
const TIME: OptionSpec = { id: "time", values: ["day", "day", "dusk", "night"] }
const GLOOM: OptionSpec = {
  id: "light",
  values: ["torchlit"],
  only: ["bright", "dark"],
  advanced: true,
}
const LAYOUT: OptionSpec = {
  id: "layout",
  values: [
    "scattered",
    "cross",
    "clustered",
    "linear",
    "branching",
    "continuous",
    "deadEnds",
    "ring",
  ],
}
const SHAPES: OptionSpec = {
  id: "shapes",
  values: ["mixed"],
  only: ["square", "varied"],
  advanced: true,
}
const LOOPS: OptionSpec = {
  id: "loops",
  values: ["some"],
  only: ["none", "many"],
  advanced: true,
}
const ROOFS: OptionSpec = { id: "roofs", values: ["on", "off"] }
const SEASON: OptionSpec = { id: "season", values: ["summer", "summer", "autumn", "winter"] }
const GROUND_ONLY = { id: "density", values: ["normal"], only: ["open", "thick"], advanced: true }

export const KIND_OPTIONS: Record<MapKind, readonly OptionSpec[]> = {
  dungeon: [
    {
      id: "theme",
      values: [
        "classic",
        "tomb",
        "ruins",
        "prison",
        "temple",
        "dwarven",
        "arcane",
        "infernal",
        "frozen",
      ],
    },
    SIZE,
    LAYOUT,
    { id: "stairs", values: ["one", "one", "none", "many"], advanced: true },
    LOOPS,
    SHAPES,
    FURNITURE,
    GLOOM,
  ],
  cavern: [
    {
      id: "theme",
      values: ["natural", "mine", "crystal", "fungal", "lava", "ice", "spiders", "goblins"],
    },
    SIZE,
    { id: "entrances", values: ["one", "one", "two", "three"], only: ["none", "four", "six"] },
    { id: "water", values: ["some", "none"], only: ["lots"] },
    LOOPS,
    FURNITURE,
    GLOOM,
  ],
  sewer: [
    { id: "theme", values: ["clean", "toxic", "flooded"] },
    SIZE,
    { id: "rooms", values: ["some"], only: ["none", "many"], advanced: true },
    FURNITURE,
    GLOOM,
  ],
  maze: [
    { id: "theme", values: ["stone", "hedge", "ice", "crypt"] },
    SIZE,
    { id: "chambers", values: ["some"], only: ["none", "many"], advanced: true },
    { id: "traps", values: ["some"], only: ["none", "many"], advanced: true },
    GLOOM,
  ],
  castle: [
    { id: "theme", values: ["grey", "dark", "sand", "snow"] },
    SIZE,
    TIME,
    { id: "shape", values: ["square", "angled"] },
    { id: "moat", values: ["yes", "no"] },
  ],
  tavern: [
    { id: "theme", values: ["timber", "stone", "log", "harbor"] },
    SIZE,
    TIME,
    SEASON,
    { id: "setting", values: ["town", "country"] },
    { id: "cellar", values: ["no", "yes"] },
  ],
  village: [
    { id: "season", values: ["summer", "summer", "autumn", "winter", "desert"] },
    SIZE,
    TIME,
    { id: "water", values: ["river", "none"] },
    { id: "farms", values: ["some"], only: ["none", "many"], advanced: true },
    ROOFS,
  ],
  road: [
    { id: "biome", values: ["forest", "autumn", "snow", "plains", "desert", "swamp"] },
    SIZE,
    TIME,
    {
      id: "event",
      values: ["ambush", "camp", "crossroads", "bridge", "shrine", "tavern", "ruins"],
      only: ["none"],
    },
    GROUND_ONLY,
  ],
  wilderness: [
    {
      id: "biome",
      values: ["forest", "autumn", "snow", "plains", "desert", "swamp", "volcanic", "fey"],
    },
    SIZE,
    TIME,
    {
      id: "place",
      values: ["clearing", "camp", "ruins", "stones", "shrine", "graveyard", "battlefield"],
      only: ["none"],
    },
    { id: "water", values: ["none", "river", "pond"] },
    { id: "cliffs", values: ["no", "yes"] },
    GROUND_ONLY,
  ],
  coast: [
    { id: "biome", values: ["temperate", "tropical", "snow"] },
    SIZE,
    TIME,
    { id: "place", values: ["dock", "shipwreck", "camp", "fishing"], only: ["none"] },
    { id: "shape", values: ["beach", "bay", "island"] },
    GROUND_ONLY,
  ],
  farm: [
    { id: "theme", values: ["mixed", "grain", "ranch", "orchard", "vineyard"] },
    SIZE,
    TIME,
    SEASON,
    { id: "water", values: ["none", "pond"] },
    ROOFS,
  ],
  city: [
    { id: "theme", values: ["market", "noble", "poor", "sacred"] },
    SIZE,
    TIME,
    SEASON,
    { id: "water", values: ["none", "river"] },
    ROOFS,
  ],
  harbor: [
    { id: "biome", values: ["temperate", "tropical", "snow"] },
    SIZE,
    TIME,
    { id: "ships", values: ["some"], only: ["few", "many"], advanced: true },
    ROOFS,
  ],
  ship: [
    { id: "theme", values: ["oak", "pale", "pirate"] },
    SIZE,
    TIME,
    { id: "event", values: ["open", "boarding", "reef", "storm"] },
    { id: "hold", values: ["no", "yes"] },
  ],
  arena: [
    { id: "theme", values: ["sand", "marble", "blood", "wood"] },
    SIZE,
    TIME,
    { id: "rooms", values: ["yes", "none"] },
    { id: "traps", values: ["some"], only: ["none", "many"], advanced: true },
    { id: "crowd", values: ["full"], only: ["empty"], advanced: true },
  ],
  monastery: [
    { id: "theme", values: ["stone", "brick", "sand", "snow"] },
    SIZE,
    TIME,
    { id: "crypt", values: ["no", "yes"] },
  ],
  mansion: [
    { id: "theme", values: ["stone", "brick", "timber", "haunted"] },
    SIZE,
    TIME,
    { id: "shape", values: ["bar", "angled", "u", "h"] },
    { id: "cellar", values: ["no", "yes"] },
  ],
  tower: [
    { id: "theme", values: ["blue", "violet", "green", "gold"] },
    {
      id: "biome",
      values: ["forest", "autumn", "snow", "plains", "swamp", "fey"],
      only: ["desert", "volcanic"],
    },
    SIZE,
    TIME,
    { id: "water", values: ["none", "lake"] },
    { id: "cellar", values: ["no", "yes"] },
  ],
  camp: [
    { id: "theme", values: ["military", "bandits", "nomads", "hunters"] },
    {
      id: "biome",
      values: ["forest", "autumn", "snow", "plains", "desert"],
      only: ["swamp", "volcanic"],
    },
    SIZE,
    TIME,
    { id: "fence", values: ["yes", "yes", "no"] },
    GROUND_ONLY,
  ],
  islands: [
    { id: "theme", values: ["astral", "verdant", "ember", "frozen"] },
    SIZE,
    { id: "links", values: ["some"], only: ["many"], advanced: true },
  ],
}

export interface GeneratorOptions {
  kind: MapKind | typeof RANDOM
  seed: number
  /** What was picked, by option; anything missing or "random" is up to the seed. */
  picks: Record<string, string>
  /** A size of its own, in tiles, instead of one of the usual ones. */
  custom?: { width: number; height: number } | null
}

/** Options with nothing left to chance. */
export interface Resolved {
  kind: MapKind
  seed: number
  picks: Record<string, string>
  custom: { width: number; height: number } | null
}

/** From less to more, however often each comes up. */
const AMOUNTS = ["none", "few", "one", "some", "two", "three", "four", "six", "many", "lots"]

/** Every value an option takes, once each: amounts go up, the rest as they're listed. */
export function valuesOf(spec: OptionSpec): string[] {
  const all = [...new Set([...spec.values, ...(spec.only ?? [])])]
  const rank = (v: string) => AMOUNTS.indexOf(v)
  return all.every((v) => rank(v) >= 0) ? all.sort((a, b) => rank(a) - rank(b)) : all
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

export function resolveOptions(o: GeneratorOptions): Resolved {
  const kind = o.kind === RANDOM ? new Rng(o.seed).fork("kind").pick(MAP_KINDS) : o.kind
  const picks = Object.fromEntries(
    KIND_OPTIONS[kind].map((spec) => {
      const own = o.picks[spec.id]
      const known = [...spec.values, ...(spec.only ?? [])]
      // Each option has its own dice: setting one leaves what the others came to.
      const rolled = new Rng(o.seed).fork(`option ${kind} ${spec.id}`).pick(spec.values)
      return [spec.id, own !== undefined && known.includes(own) ? own : rolled]
    }),
  )
  const side = (n: number) => Math.min(MAX_SIDE, Math.max(MIN_SIDE, Math.round(n)))
  const custom = o.custom ? { width: side(o.custom.width), height: side(o.custom.height) } : null
  return { kind, seed: o.seed, picks, custom }
}
