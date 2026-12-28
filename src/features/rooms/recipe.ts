import { type ExprValue } from "./expr"

/**
 * Room recipes: JSON files inside a pack (`data/recipes/*.json`) that say how
 * to build and furnish a kind of room at any size. Dungeondraft ignores them.
 * The format is documented, field by field, in the JSON Schema that Open20
 * Essentials publishes next to its recipes (`recipes/schema.json`).
 */

/** A number, or an expression that gives one ("w / 2", "floor(area / 9)"). */
export type Num = number | string
/** A condition: a flag or an expression ("roof && w >= 8"). */
export type Cond = boolean | string
/** `[min, max]` picks at random between them, for each item. */
export type NumRange = Num | [Num, Num]
export type Point = [Num, Num]
export type RectSpec = [Num, Num, Num, Num]
export type LocalText = string | Partial<Record<string, string>>
export type OneOrMany<T> = T | T[]
export type SideSpec = OneOrMany<"n" | "e" | "s" | "w"> | "any"

export type RecipeProp = { id: string; name: LocalText } & (
  | { type: "toggle"; default: boolean }
  | { type: "number"; min: number; max: number; step?: number; default: number }
  | { type: "choice"; options: { id: string; name: LocalText }[]; default: string }
)

export interface LightSpec {
  range: NumRange
  intensity?: Num
  color?: string
  /** Where it sits from the item's center, in the item's own frame. */
  at?: Point
  style?: string
  /** Shines outside: stays on when the roof covers the room. */
  outdoor?: boolean
}

/** How any drawn thing looks. */
export interface Look {
  asset: OneOrMany<string>
  color?: string
}

export interface ShapeSpec {
  type: "rect" | "chamfer" | "ellipse" | "blob" | "poly"
  /** The part of the room's rectangle it takes (all of it by default). */
  rect?: RectSpec
  /** Chamfer: how much of each corner is cut. */
  corner?: Num
  /** Blob: 0 smooth … 0.3 very irregular. */
  roughness?: Num
  /** Poly: its vertices, clockwise. */
  points?: Point[]
}

export interface GroundSpec {
  when?: Cond
  /** A zone's id, or a shape of its own. Default: the room. */
  area?: string | ShapeSpec
  asset: string
  color?: string
  layer?: Num
  inset?: Num
  outline?: boolean
  shadow?: boolean
  rotation?: Num
}

export interface OpeningSpec {
  when?: Cond
  item: OneOrMany<string>
  side?: "n" | "e" | "s" | "w"
  /** A partition's id, instead of a side. */
  on?: string
  /** Tiles from the side's left/top end; centered by default. */
  at?: Num
  count?: Num
  /** One opening for each `every` tiles, evenly spread. */
  every?: Num
  /** How deep to keep the floor free behind it (0 for windows). */
  clear?: Num
  scale?: Num
  shadow?: boolean
}

export interface PartitionSpec {
  id?: string
  when?: Cond
  points: Point[]
  wall?: string
  color?: string
}

export interface ZoneSpec {
  id: string
  when?: Cond
  rect: RectSpec
  floor?: string | Look
}

export interface RoofSpec {
  when?: Cond
  style: string
  type?: "gable" | "hip"
  rect?: RectSpec
  overhang?: Num
}

export interface PathSpec {
  when?: Cond
  asset: string
  points: Point[]
  width?: Num
  smoothness?: Num
  closed?: boolean
  layer?: Num
  shadow?: boolean
  transitionIn?: string
  transitionOut?: string
}

/** What can be said of any item, whether it's placed by a rule or goes along with another. */
export interface ItemSpec {
  when?: Cond
  /** Several: one is picked at random for each. */
  item?: OneOrMany<string>
  scale?: NumRange
  /** Turned this much from how it would stand (its back to the wall). */
  turn?: NumRange
  /** Random turn, up to this many degrees either way. */
  jitter?: Num
  /** Mirrored: always, or at random. */
  flip?: boolean | "random"
  color?: string
  layer?: Num
  shadow?: boolean
  blockLight?: boolean
  chance?: Num
  light?: LightSpec
}

/** An item that comes with another, placed in its frame. */
export interface CompanionSpec extends ItemSpec {
  /** From the main item's center (x to its right, y to its front). */
  at?: Point
  /** On one of its sides, facing it, instead. */
  side?: OneOrMany<"front" | "back" | "left" | "right">
  gap?: Num
  /** How many on each side ("fill": as many as fit), or around a round one. */
  count?: Num | "fill"
  /** Spread in a circle around it. */
  ring?: boolean
  /** Scattered over its surface, this far from its edge. */
  top?: Num
  /** Doesn't widen the room the whole set takes. */
  loose?: boolean
}

export interface PlaceRule extends ItemSpec {
  id?: string
  /** Zone id, or several in order of preference, or a rectangle. Default: the room. */
  in?: OneOrMany<string> | RectSpec
  where: "at" | "wall" | "corner" | "grid" | "ring" | "scatter" | "near"
  with?: CompanionSpec[]
  count?: Num | "fill"
  /** Free space kept around it. */
  pad?: Num
  /** Free space kept in front of it (to stand, to open a drawer). */
  front?: Num
  /** Takes up floor: nothing else overlaps it. Default: true, unless `flat`. */
  solid?: boolean
  /** Lies on the floor (rugs, stains): under everything, no shadow, takes no space. */
  flat?: boolean
  /** Doesn't go in front of windows. */
  tall?: boolean

  at?: Point
  side?: SideSpec
  /** Wall: where along it. A number is a fraction (0 left/top, 1 right/bottom). */
  align?: "start" | "center" | "end" | "spread" | "random" | Num
  gap?: Num
  corner?: OneOrMany<"nw" | "ne" | "se" | "sw"> | "any"
  /** Grid: size of a cell (the item's own, plus `gap`, by default) and how many at most. */
  cell?: Point
  cols?: Num
  rows?: Num
  aisle?: Num
  margin?: Num
  pack?: boolean
  /** Ring: around `at` (the zone's center), this far. */
  radius?: Num
  from?: Num
  face?: "in" | "out" | "none"
  /** Scatter: items for each tile of area, instead of `count`. */
  density?: Num
  /** Scatter: only this close to the walls. */
  edge?: Num
  /** Near: the id of the rule to stand by, on which side of it. */
  to?: string
  by?: OneOrMany<"front" | "back" | "left" | "right">
  each?: boolean
}

export interface Recipe {
  format: 1
  id: string
  name: LocalText
  category?: LocalText
  tags?: string[]
  size: { default: [number, number]; min: [number, number]; max: [number, number] }
  props?: RecipeProp[]
  /** Named numbers and conditions, each able to use the ones before. */
  let?: Record<string, Num | Cond>
  /** Named values, by property: "$wood" anywhere stands for them. */
  vars?: Record<string, unknown>
  /** No shape: an open-air place, without walls or floor. */
  shape?: ShapeSpec
  floor?: string | Look
  wall?: string | (Look & { shadow?: boolean })
  /** How far inside its line a wall's face is. */
  wallInset?: Num
  zones?: ZoneSpec[]
  partitions?: PartitionSpec[]
  openings?: OpeningSpec[]
  ground?: GroundSpec[]
  paths?: PathSpec[]
  roof?: OneOrMany<RoofSpec>
  place?: PlaceRule[]
}

export const RECIPE_FORMAT = 1

/** A recipe as the app knows it: whose pack it's in, and where its preview is. */
export interface LoadedRecipe {
  /** "{packId}|{recipe id}". */
  key: string
  packId: string
  recipe: Recipe
  /** Absolute path of its picture, if it ships one. */
  preview: string | null
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v)

const isSize = (v: unknown): v is [number, number] =>
  Array.isArray(v) && v.length === 2 && v.every((n) => typeof n === "number" && n > 0)

const LISTS = ["props", "zones", "partitions", "openings", "ground", "paths", "place"] as const

/**
 * A recipe out of a pack's JSON, or null when it isn't one this version can
 * read (a newer format, a broken file): one bad recipe mustn't hide the rest.
 */
export function parseRecipe(json: unknown): Recipe | null {
  if (!isObject(json) || json.format !== RECIPE_FORMAT) return null
  if (typeof json.id !== "string" || !/^[a-z0-9-]+$/.test(json.id)) return null
  if (typeof json.name !== "string" && !isObject(json.name)) return null
  const { size } = json
  if (!isObject(size) || !isSize(size.default) || !isSize(size.min) || !isSize(size.max))
    return null
  if (LISTS.some((k) => json[k] !== undefined && !Array.isArray(json[k]))) return null
  return json as unknown as Recipe
}

export function localText(text: LocalText | undefined, language: string): string {
  if (!text) return ""
  if (typeof text === "string") return text
  return text[language.slice(0, 2)] ?? text.en ?? Object.values(text)[0] ?? ""
}

export type PropValues = Record<string, ExprValue>

/** Every property of the recipe with a valid value: what's stored, or its default. */
export function resolveProps(recipe: Recipe, stored: PropValues = {}): PropValues {
  const out: PropValues = {}
  for (const p of recipe.props ?? []) {
    const v = stored[p.id]
    if (p.type === "toggle") out[p.id] = typeof v === "boolean" ? v : p.default
    else if (p.type === "number") {
      out[p.id] = typeof v === "number" ? Math.min(p.max, Math.max(p.min, v)) : p.default
    } else out[p.id] = p.options.some((o) => o.id === v) ? (v as string) : p.default
  }
  return out
}

/** The nearest size the recipe allows. */
export function clampSize(recipe: Recipe, w: number, h: number): { w: number; h: number } {
  const { min, max } = recipe.size
  return {
    w: Math.min(max[0], Math.max(min[0], w)),
    h: Math.min(max[1], Math.max(min[1], h)),
  }
}

/**
 * Asset names in recipes are short: "Furniture/Desk" is an object, and
 * floors, walls, doors, paths and roofs just say their file's name. A name
 * that starts with its category folder is taken as written.
 */
const FOLDERS = {
  object: "objects/",
  portal: "portals/",
  floor: "tilesets/simple/",
  wall: "walls/",
  path: "paths/",
  roof: "roofs/",
  light: "lights/",
}
export type AssetKind = keyof typeof FOLDERS

const CATEGORY = /^(objects|portals|tilesets|walls|paths|roofs|lights)\//

/** The asset id ("{packId}|textures/…") of a name in a recipe. */
export function assetIdOf(packId: string, kind: AssetKind, name: string): string {
  const path = CATEGORY.test(name) ? name : FOLDERS[kind] + name
  const file = kind === "roof" && !path.endsWith("/tiles") ? `${path}/tiles` : path
  return `${packId}|textures/${/\.(webp|png|jpe?g)$/.test(file) ? file : `${file}.webp`}`
}

/**
 * Ids of every sprite the recipe could place, whatever its properties say:
 * what has to be measured before laying it out. Names are only told apart by
 * where they end up being used, so a few of these may not exist.
 */
export function recipeSpriteIds(recipe: Recipe, packId: string): string[] {
  const names = new Set<string>()
  const walk = (v: unknown): void => {
    if (typeof v === "string") names.add(v)
    else if (Array.isArray(v)) v.forEach(walk)
    else if (isObject(v)) Object.values(v).forEach(walk)
  }
  walk(recipe.vars)
  walk(recipe.place)
  const objects = [...names].filter((n) => /^[^/]+\/[^/]/.test(n) && !/[<>=&|]/.test(n))
  names.clear()
  walk(recipe.vars)
  walk(recipe.openings?.map((o) => o.item))
  const portals = [...names].filter((n) => /^[A-Z][^/]*$/.test(n))
  return [
    ...objects.map((n) => assetIdOf(packId, "object", n)),
    ...portals.map((n) => assetIdOf(packId, "portal", n)),
  ]
}
