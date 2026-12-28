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

const SIZE: OptionSpec = { id: "size", values: ["small", "medium", "large"], only: ["huge"] }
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
    { id: "season", values: ["summer", "summer", "autumn", "winter"] },
    { id: "setting", values: ["town", "country"] },
    { id: "cellar", values: ["no", "yes"] },
  ],
  village: [
    { id: "season", values: ["summer", "summer", "autumn", "winter", "desert"] },
    SIZE,
    TIME,
    { id: "water", values: ["river", "none"] },
    { id: "farms", values: ["some"], only: ["none", "many"], advanced: true },
    { id: "roofs", values: ["on", "off"] },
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

/** Every value an option takes, once each, in the order they're listed. */
export const valuesOf = (spec: OptionSpec): string[] => [
  ...new Set([...spec.values, ...(spec.only ?? [])]),
]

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
