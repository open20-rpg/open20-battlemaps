import { type MapEntity, type MapLevel, type Vec2 } from "../map/model/types"
import { type GeneratorKit } from "./canvas"
import { CAVERN_THEMES, makeCavern, SHADES } from "./cavern"
import { LEVEL, makeDungeon, type MapDraft } from "./dungeon"
import { DUNGEON_THEMES } from "./dungeonThemes"
import { resolveOptions, type GeneratorOptions, type MapKind, type Resolved } from "./options"
import { Rng } from "./rng"

/** Maps from a handful of options and a seed: the same ones always give the same map. */

export interface GeneratedMap {
  width: number
  height: number
  entities: MapEntity[]
  levels: MapLevel[]
  ambient: string
  options: Resolved
}

type Maker = (o: Resolved, kit: GeneratorKit, rng: Rng, within?: Vec2[]) => MapDraft

const MAKERS: Partial<Record<MapKind, Maker>> = {
  dungeon: makeDungeon,
  cavern: makeCavern,
}

/** What each kind of map draws from: every name in there may be a sprite or a recipe. */
const SOURCES: Partial<Record<MapKind, unknown[]>> = {
  dungeon: [DUNGEON_THEMES],
  cavern: [CAVERN_THEMES, SHADES],
}

export function generateMap(
  options: GeneratorOptions,
  kit: GeneratorKit,
  within?: Vec2[],
): GeneratedMap {
  const o = resolveOptions(options)
  const make = MAKERS[o.kind] ?? makeDungeon
  const { canvas, ambient } = make(o, kit, new Rng(o.seed).fork(o.kind), within)
  return {
    width: canvas.width,
    height: canvas.height,
    entities: canvas.finish(),
    levels: [{ id: LEVEL, name: "" }],
    ambient,
    options: o,
  }
}

/** The sprites and recipes a kind of map may use, to have them ready beforehand. */
export function needsOf(kind: MapKind): { sprites: string[]; recipes: string[] } {
  const sprites = new Set<string>()
  const recipes = new Set<string>()
  const walk = (v: unknown): void => {
    if (typeof v === "string") {
      if (/^[A-Z][^/]*\/[^/]+$/.test(v)) sprites.add(v)
    } else if (Array.isArray(v)) v.forEach(walk)
    else if (v && typeof v === "object") {
      const { id } = v as { id?: unknown }
      if (typeof id === "string") recipes.add(id)
      Object.values(v).forEach(walk)
    }
  }
  SOURCES[kind]?.forEach(walk)
  return { sprites: [...sprites], recipes: [...recipes] }
}
