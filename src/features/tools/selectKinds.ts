import { type IconType } from "react-icons"
import {
  LuBox,
  LuBrickWall,
  LuDoorOpen,
  LuGrid3X3,
  LuHouse,
  LuLightbulb,
  LuMountainSnow,
  LuPaintbrush,
  LuRoute,
  LuSofa,
  LuTriangle,
  LuType,
} from "react-icons/lu"
import { isSelectable } from "../map/model/geometry"
import { expandGroups } from "../map/model/groups"
import { type MapEntity } from "../map/model/types"

/**
 * Kinds of map elements, as data, for the Select tool: its element filter
 * (which kinds clicks and rubber bands can pick) and the "Select all …"
 * buttons it offers while nothing is selected. The terrain isn't one: it's
 * a per-level blend map, with no shapes to pick —
 * it's repainted or erased with its own brush.
 */
export interface SelectKind {
  id: string
  /** Name (the filter button's tooltip). */
  nameKey: string
  /** "Select all …" button label. */
  labelKey: string
  icon: IconType
  toolIds: readonly string[]
  /** Brush paint: selectable by its strokes, only when the filter allows it. */
  paint?: boolean
  /** Whether the element filter lets it be picked by default. */
  filterDefault: boolean
}

const kind = (
  id: string,
  icon: IconType,
  toolIds: readonly string[],
  filterDefault = true,
  paint = false,
): SelectKind => ({
  id,
  nameKey: `tools.kind_${id}`,
  labelKey: `tools.selectAll_${id}`,
  icon,
  toolIds,
  filterDefault,
  paint,
})

export const SELECT_KINDS: SelectKind[] = [
  kind("objects", LuBox, ["object", "scatter"]),
  kind("rooms", LuSofa, ["room"]),
  kind("walls", LuBrickWall, ["wall"]),
  kind("portals", LuDoorOpen, ["portal"]),
  // Floors are big and under everything else: off by default.
  kind("floors", LuHouse, ["build"], false),
  kind("paths", LuRoute, ["path"]),
  kind("patterns", LuGrid3X3, ["pattern"]),
  kind("roofs", LuTriangle, ["roof"]),
  kind("lights", LuLightbulb, ["light"], false),
  kind("texts", LuType, ["text"]),
  kind("caves", LuMountainSnow, ["cave"], true, true),
  kind("materials", LuPaintbrush, ["material"], true, true),
]

/** The element filter's default: the kinds pickable out of the box. */
export const SELECT_FILTER_DEFAULT = SELECT_KINDS.filter((k) => k.filterDefault).map((k) => k.id)

/**
 * Tools whose elements the Select tool never picks: water is one merged body
 * (its shapes and strokes are only added to or cut from it), so it's edited
 * by painting, not by selecting pieces.
 */
const NEVER_SELECTED = new Set(["water"])

const KIND_OF_TOOL = new Map(SELECT_KINDS.flatMap((k) => k.toolIds.map((t) => [t, k] as const)))

/**
 * Whether the Select tool may pick `e` with the element filter `enabled`
 * (kind ids). Entities of no listed kind are always pickable, and so are
 * floors left without their wall. Locked entities are skipped — or, with
 * `locked`, are the only ones picked; with "any", they're picked like the rest.
 */
export function selectableBy(
  enabled: readonly string[],
  locked: boolean | "any" = false,
  /** The level's entities: a floor whose wall is gone is pickable like a pattern. */
  entities: readonly MapEntity[] = [],
): (e: MapEntity) => boolean {
  const on = new Set(enabled)
  // Floors are filtered out by default because the wall around them stands
  // for the room; one left without its wall has nothing else to pick it by.
  const walled = new Set(entities.flatMap((w) => (w.toolId === "wall" && w.link ? [w.link] : [])))
  const wallless = (e: MapEntity) => e.toolId === "build" && !(e.link && walled.has(e.link))
  return (e) => {
    if ((locked !== "any" && !!e.locked !== locked) || NEVER_SELECTED.has(e.toolId)) return false
    const k = KIND_OF_TOOL.get(e.toolId)
    if (!k) return isSelectable(e)
    return (on.has(k.id) || wallless(e)) && isSelectable(e, k.paint === true)
  }
}

/** The element filter stored in the Select tool's params (its default if unset). */
export function elementFilter(params: Record<string, unknown>): string[] {
  const v = params.filter
  return Array.isArray(v)
    ? v.filter((x): x is string => typeof x === "string")
    : SELECT_FILTER_DEFAULT
}

/** Ids of the selectable entities of `kind` (whole groups of those it picks). */
export function idsOfKind(kind: SelectKind, entities: readonly MapEntity[]): string[] {
  const tools = new Set(kind.toolIds)
  const picked = entities
    .filter((e) => tools.has(e.toolId) && isSelectable(e, kind.paint === true))
    .map((e) => e.id)
  return picked.length > 0 ? expandGroups(picked, entities) : []
}

/**
 * Locked entities are only selected by themselves: once the selection has
 * any unlocked entity, the locked ones are dropped from it.
 */
export function lockedAlone(ids: readonly string[], entities: readonly MapEntity[]): string[] {
  const locked = new Set(entities.flatMap((e) => (e.locked ? [e.id] : [])))
  const unlocked = ids.filter((id) => !locked.has(id))
  return unlocked.length > 0 ? unlocked : [...ids]
}

/** Whether the selection is locked entities (what it can do is unlock them). */
export const isLockedSelection = (selected: readonly MapEntity[]): boolean =>
  selected.length > 0 && selected.every((e) => e.locked)
