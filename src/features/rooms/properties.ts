import { roomKit, useRoomsStore } from "../../stores/roomsStore"
import { normalizeDegrees, transformEntity } from "../map/model/geometry"
import { type MapEntity } from "../map/model/types"
import { type ToolParamSpec } from "../tools/params"
import { type EntityProperty } from "../tools/properties"
import { recipeLabel } from "./labels"
import { resolveProps, type PropValues, type Recipe, type RecipeProp } from "./recipe"
import { propsOf, recipeKeyOf, reworkRoom, seedOf } from "./room"

/** Layouts to choose from: the seed, as something to slide through. */
export const SEEDS = { min: 1, max: 99 } as const

/** The control of one of a recipe's own properties. */
function specOf(prop: RecipeProp): ToolParamSpec {
  const base = { paramKey: prop.id, labelKey: recipeLabel(prop.name) }
  switch (prop.type) {
    case "toggle":
      return { ...base, kind: "switch", default: prop.default }
    case "number": {
      const { min, max, step = 1 } = prop
      return { ...base, kind: "slider", min, max, step, default: prop.default }
    }
    case "choice": {
      const options = prop.options.map((o) => ({ value: o.id, labelKey: recipeLabel(o.name) }))
      return { ...base, kind: "choice", options, default: prop.default }
    }
  }
}

const specs = new WeakMap<Recipe, ToolParamSpec[]>()

/** The controls of a recipe's own properties, in its order. */
export function recipeSpecs(recipe: Recipe): ToolParamSpec[] {
  const known = specs.get(recipe)
  if (known) return known
  const list = (recipe.props ?? []).map(specOf)
  specs.set(recipe, list)
  return list
}

const recipeOf = (e: MapEntity) => useRoomsStore.getState().recipes.get(recipeKeyOf(e))?.recipe

/** `room` with `change` made and laid out again, as a patch; none while its recipe isn't there. */
function rework(room: MapEntity, change: { seed?: number; props?: PropValues }) {
  const kit = roomKit(recipeKeyOf(room))
  return kit ? reworkRoom(room, change, kit) : {}
}

const seed: EntityProperty = {
  spec: {
    kind: "slider",
    paramKey: "seed",
    labelKey: "tools.roomLayout",
    ...SEEDS,
    step: 1,
    default: 1,
  },
  read: seedOf,
  write: (e, value) => rework(e, { seed: Number(value) }),
}

const rotation: EntityProperty = {
  spec: {
    kind: "slider",
    paramKey: "rotation",
    labelKey: "tools.rotation",
    min: -180,
    max: 180,
    step: 1,
    default: 0,
  },
  read: (e) => Math.round(normalizeDegrees(e.rotation)),
  // All of it turns, about its center.
  write: (e, value) => transformEntity(e, e.position, Number(value) - e.rotation, 1),
}

/** Prefix of a recipe's properties among an entity's, so none passes for a field of its own. */
const PREFIX = "prop."

/** The Select tool's properties for a room: its recipe's own, and which layout it has. */
export function roomProperties(room: MapEntity): EntityProperty[] {
  const recipe = recipeOf(room)
  if (!recipe) return [rotation]
  const own = recipeSpecs(recipe).map((spec): EntityProperty => {
    const id = spec.paramKey
    return {
      spec: { ...spec, paramKey: PREFIX + id },
      read: (e) => resolveProps(recipe, propsOf(e))[id],
      write: (e, value) => rework(e, { props: { ...propsOf(e), [id]: value as string } }),
    }
  })
  return [...own, seed, rotation]
}
