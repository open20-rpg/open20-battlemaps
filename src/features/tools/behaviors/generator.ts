import { toaster } from "../../../ui/chakra/toaster-instance"
import i18n from "../../../i18n"
import { generateMap } from "../../generator/generate"
import { randomSeed, resolveOptions } from "../../generator/options"
import { prepareKit } from "../../generator/prepare"
import { addEntities, beginGesture, endGesture, removeEntities } from "../../map/commands"
import { dungeonKind, useMapKindsStore } from "../../../stores/mapKindsStore"
import { newId } from "../../map/model/geometry"
import { type Vec2 } from "../../map/model/types"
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
    const kind = await loadKind()
    const picks = ctx.params.picks as Record<string, string>
    const asked = { kind: kind?.key ?? "", seed: randomSeed(), picks, custom: { width, height } }
    const options = kind && resolveOptions(asked, [kind])
    if (!options) {
      toaster.create({ type: "info", title: i18n.t("generator.needsUpdate") })
      return
    }
    const made = generateMap(
      options,
      await prepareKit(options.kind),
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
    onActivate: () =>
      void loadKind()
        .then((kind) => kind && prepareKit(kind))
        .catch(() => undefined),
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

async function loadKind() {
  await useMapKindsStore.getState().ensureLoaded()
  return dungeonKind(useMapKindsStore.getState())
}
