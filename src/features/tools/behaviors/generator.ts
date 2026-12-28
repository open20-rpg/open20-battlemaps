import { toaster } from "../../../ui/chakra/toaster-instance"
import i18n from "../../../i18n"
import { generateMap } from "../../generator/generate"
import { randomSeed } from "../../generator/options"
import { prepareKit } from "../../generator/prepare"
import { addEntities, beginGesture, endGesture, removeEntities } from "../../map/commands"
import { newId } from "../../map/model/geometry"
import { type Vec2 } from "../../map/model/types"
import { type ToolParamValues } from "../params"
import { shapeController } from "./shared"
import { type ToolBehavior, type ToolCtx } from "./types"

/**
 * A dungeon in the outline drawn: its rooms and corridors keep inside, on
 * whole tiles, over the ground that's there. "Another" swaps the last one
 * for a different one in the same outline.
 */
export function createGeneratorBehavior(): ToolBehavior {
  /** The last one placed, to swap: gone when the tool is left. */
  let last: { outline: Vec2[]; ids: Set<string> } | null = null

  const place = async (ctx: ToolCtx, outline: Vec2[]) => {
    const { width, height } = ctx.map
    const kit = await prepareKit("dungeon")
    const made = generateMap(
      {
        kind: "dungeon",
        seed: randomSeed(),
        picks: picksOf(ctx.params),
        custom: { width, height },
      },
      kit,
      // The generator's x grows to the right.
      outline.map((p) => ({ x: width - p.x, y: p.y })),
    )
    const entities = made.entities.map((e) => ({ ...e, id: newId(), level: ctx.level }))
    if (entities.length === 0) {
      toaster.create({ type: "info", title: i18n.t("generator.noRoom") })
      return
    }
    beginGesture()
    if (last?.outline === outline) removeEntities([...last.ids])
    addEntities(entities)
    endGesture()
    last = { outline, ids: new Set(entities.map((e) => e.id)) }
  }

  const run = (ctx: ToolCtx, outline: Vec2[]) => {
    place(ctx, outline).catch(() =>
      toaster.create({ type: "error", title: i18n.t("generator.failed") }),
    )
  }

  const outline = shapeController(run)
  return {
    ...outline,
    onActivate: () => void prepareKit("dungeon").catch(() => undefined),
    onAction: (ctx, action) => {
      if (action === "another" && last) run(ctx, last.outline)
    },
    isActionDisabled: (ctx) => !last || !ctx.map.entities.some((e) => last?.ids.has(e.id)),
    onParamsChange: (ctx, patch) => {
      if ("shape" in patch) outline.onDeactivate(ctx)
    },
    onDeactivate: (ctx) => {
      last = null
      outline.onDeactivate(ctx)
    },
  }
}

const picksOf = (params: ToolParamValues): Record<string, string> =>
  Object.fromEntries(
    Object.entries(params).filter((p): p is [string, string] => typeof p[1] === "string"),
  )
