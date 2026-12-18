import { useEditorStore } from "../../../stores/editorStore"
import { ESSENTIALS_PACK_ID } from "../../packs/essentials"
import {
  addEntities,
  addInitialEntities,
  beginGesture,
  endGesture,
  updateEntity,
} from "../../map/commands"
import { useMapStore } from "../../../stores/mapStore"
import { newId } from "../../map/model/geometry"
import {
  TERRAIN_SLOTS,
  TERRAIN_TICK,
  blendTowards,
  brushMask,
  createTerrain,
  encodeWeights,
  filledWeights,
  resizeTerrain,
  stampOrigin,
  type TerrainData,
} from "../../map/model/terrain"
import {
  brushCursorRadius,
  brushRadius,
  materialBrushRadius,
  materialCursorRadius,
  STAMP_SPACING,
} from "../../map/render/cells"
import { beginLiveTerrain, endLiveTerrain, touchLiveTerrain } from "../../map/terrainLive"
import { type TexelRect } from "../../map/render/splat"
import { type MapEntity, type Vec2 } from "../../map/model/types"
import { type AssetSelection, type BiomeSelection, type Shape } from "../params"
import {
  builtinBiomeIds,
  hasUnseededBiomes,
  slotIds,
  withBuiltinBiomes,
  withSlotThumbnails,
} from "../controls/biome/biomes"
import { assetThumbnails } from "../../library/api"
import { usePacksStore } from "../../../stores/packsStore"
import { withLoading } from "../../../stores/loadingStore"
import { getToolParams, useToolsStore } from "../../../stores/toolsStore"
import i18n from "../../../i18n"
import { brushController, erasing, makeEntity, paramNum, shapeController } from "./shared"
import { type PointerInfo, type ToolBehavior, type ToolCtx } from "./types"

/** A brush erases while erasing (Alt, or its Erase control), or when dragged with the right button. */
const inverted = (ctx: ToolCtx, e: PointerInfo) => e.button === 2 || erasing(ctx)

/** The cell-stamp brush (cave, water): its size, cursor and stamp spacing. */
const stampBrush = {
  radius: (ctx: ToolCtx) => brushRadius(paramNum(ctx.params.brushSize, 1)),
  cursorRadius: (ctx: ToolCtx) => brushCursorRadius(paramNum(ctx.params.brushSize, 1)),
  spacing: STAMP_SPACING,
}

/**
 * Cave: dig cave floor (walls form around it), or Blast
 * Open — paint the blasted area, where the floor fades out and the walls
 * open; Alt (or right-drag) undoes either.
 */
export function createCaveBehavior(): ToolBehavior {
  return {
    ...brushController({
      ...stampBrush,
      erase: inverted,
      blast: (ctx) => ctx.params.brushMode === "blast",
      layer: () => -300,
      params: (ctx) => ({
        groundColor: ctx.params.groundColor,
        wallColor: ctx.params.wallColor,
        style: ctx.params.style,
      }),
    }),
    cursor: () => "crosshair",
  }
}

/**
 * Water: paint with the brush, or drag/click out rectangle, ellipse or
 * polygon bodies (with Alt, shapes that remove water).
 */
export function createWaterBehavior(): ToolBehavior {
  const params = (ctx: ToolCtx) => ({
    deepColor: ctx.params.deepColor,
    shallowColor: ctx.params.shallowColor,
    blendDistance: paramNum(ctx.params.blendDistance, 1.5),
    disableBorder: ctx.params.disableBorder === true,
  })
  const brush = brushController({
    ...stampBrush,
    erase: inverted,
    layer: () => 0,
    params,
  })
  // Alt (invert) draws a shape that cuts the water away instead.
  const shape = shapeController(
    (ctx, polygon: Vec2[]) =>
      addEntities([
        makeEntity(ctx, {
          layer: 0,
          points: polygon,
          closed: true,
          position: polygon[0],
          params: { ...params(ctx), ...(erasing(ctx) ? { erase: true } : {}) },
        }),
      ]),
    undefined,
    (ctx) => ctx.params.smooth === true,
  )
  const pick = (ctx: ToolCtx): ToolBehavior =>
    ((ctx.params.shape as Shape | null) ?? "brush") === "brush" ? brush : shape
  return {
    onPointerDown: (ctx, e) => pick(ctx).onPointerDown?.(ctx, e),
    onPointerMove: (ctx, e) => pick(ctx).onPointerMove?.(ctx, e),
    onPointerUp: (ctx, e) => pick(ctx).onPointerUp?.(ctx, e),
    onDoubleClick: (ctx, e) => pick(ctx).onDoubleClick?.(ctx, e),
    onKeyDown: (ctx, e) => pick(ctx).onKeyDown?.(ctx, e) ?? false,
    onWheel: (ctx, e) => pick(ctx).onWheel?.(ctx, e) ?? false,
    onDeactivate: (ctx) => {
      brush.onDeactivate(ctx)
      shape.onDeactivate(ctx)
    },
    onParamsChange: (ctx, patch) => {
      if ("shape" in patch) {
        brush.onDeactivate(ctx)
        shape.onDeactivate(ctx)
      }
    },
    cursor: () => "crosshair",
  }
}

/**
 * While Open20 Essentials is installed and enabled, every biome the
 * user hasn't set up yet starts with its 4 Essentials textures, so the brush
 * paints right away. Runs when the tool is picked: a pack enabled later seeds
 * then, and a biome the user changed or emptied is never touched. Every slot
 * shows its texture's library thumbnail (not the file: its alpha is blend
 * height), including slots seeded before that was looked up.
 */
async function seedBuiltinBiomes(): Promise<void> {
  const pending = getToolParams("terrainBrush").biome as BiomeSelection | undefined
  if (!pending) return
  const packs = usePacksStore.getState()
  if (!packs.loaded) await packs.refresh()
  const builtin = usePacksStore.getState().packs.find((p) => p.id === ESSENTIALS_PACK_ID)
  const seed = !!builtin?.enabled && hasUnseededBiomes(pending)
  const ids = [...new Set([...(seed ? builtinBiomeIds() : []), ...slotIds(pending)])]
  if (ids.length === 0) return
  const thumbs = await withLoading(i18n.t("loading.loadingAssets"), () => assetThumbnails(ids))
  const thumbOf = new Map(ids.map((id, i) => [id, thumbs[i] ?? null]))
  const lookup = (id: string) => thumbOf.get(id) ?? null
  // Read the params again: the user may have picked textures meanwhile.
  const current = getToolParams("terrainBrush").biome as BiomeSelection
  const next = withSlotThumbnails(seed ? withBuiltinBiomes(current, lookup) : current, lookup)
  if (next !== current) useToolsStore.getState().setToolParams("terrainBrush", { biome: next })
}

/**
 * A new map's ground: once the biomes have their Essentials textures, the
 * first level starts covered by the current biome's base slot (as when slot 1
 * is picked in the panel), instead of bare.
 */
export async function seedNewMapTerrain(): Promise<void> {
  const doc = useMapStore.getState().map
  if (!doc) return
  await seedBuiltinBiomes()
  const { ids } = brushSlots(getToolParams("terrainBrush"))
  const map = useMapStore.getState().map
  const level = doc.levels[0]?.id
  // Another map opened meanwhile (level ids are unique): leave it alone.
  if (!ids[0] || !map || !level || map.levels[0]?.id !== level) return
  if (terrainOf(map.entities.filter((e) => e.level === level))) return
  addInitialEntities(doc, [
    {
      id: newId(),
      toolId: "terrainBrush",
      level,
      position: { x: 0, y: 0 },
      rotation: 0,
      layer: -500,
      strokes: [],
      params: { terrain: createTerrain(map, ids) },
    },
  ])
}

/** The texture in the Terrain Brush's selected biome slot (and slot 0, the base). */
export function terrainSlots(value: unknown): { selected?: string; base?: string } {
  const biome = value as BiomeSelection | undefined
  if (!biome) return {}
  const slots = biome.slotsByBiome[biome.biome] ?? []
  return { selected: slots[biome.selectedSlot ?? 0]?.id, base: slots[0]?.id }
}

/** The brush's slot textures (asset ids, padded to every terrain slot) and the picked slot. */
function brushSlots(params: Record<string, unknown>): { ids: (string | null)[]; slot: number } {
  const biome = params.biome as BiomeSelection | undefined
  const list = biome ? (biome.slotsByBiome[biome.biome] ?? []) : []
  const ids = Array.from({ length: TERRAIN_SLOTS }, (_, i) => list[i]?.id ?? null)
  return { ids, slot: biome?.selectedSlot ?? 0 }
}

const terrainOf = (entities: readonly MapEntity[]) =>
  entities.find((e) => e.toolId === "terrainBrush" && e.params.terrain)

const sameSlots = (a: (string | null)[], b: (string | null)[]) =>
  a.length === b.length && a.every((v, i) => v === b[i])

/**
 * The level's terrain, created (all slot 1) if it has none, with the
 * brush's slot textures and the map's current size. Returns its latest state.
 */
function ensureTerrain(ctx: ToolCtx): MapEntity | undefined {
  const { ids } = brushSlots(ctx.params)
  const existing = terrainOf(ctx.entities)
  if (!existing) {
    const e = makeEntity(ctx, {
      toolId: "terrainBrush",
      layer: -500,
      strokes: [],
      params: { terrain: createTerrain(ctx.map, ids) },
    })
    addEntities([e])
    return e
  }
  const data = existing.params.terrain as TerrainData
  const sized = resizeTerrain(data, ctx.map)
  if (sized === data && sameSlots(data.slots, ids)) return existing
  const terrain = { ...sized, slots: ids }
  updateEntity(existing.id, { params: { ...existing.params, terrain } })
  return { ...existing, params: { ...existing.params, terrain } }
}

/** Painting runs this many ticks at most per frame (after a stall, don't flood). */
const MAX_TICKS_PER_FRAME = 10

const unionRect = (a: TexelRect, b: TexelRect): TexelRect => ({
  x0: Math.min(a.x0, b.x0),
  y0: Math.min(a.y0, b.y0),
  x1: Math.max(a.x1, b.x1),
  y1: Math.max(a.y1, b.y1),
})

/**
 * Terrain Brush: while the button is held, a stamp
 * lands at the pointer on every 60 Hz tick — even standing still, so lingering
 * paints more — each adding Intensity / 60 × the soft cone to the picked slot
 * (model/terrain.ts). The stroke paints a live buffer and lands in the
 * document on release, as one undo step. Fill sets the whole level to the
 * picked slot. Size is the brush's diameter in tiles.
 */
export function createTerrainBehavior(): ToolBehavior {
  let stroke: {
    entity: MapEntity
    data: TerrainData
    bytes: Uint8Array
    mask: ReturnType<typeof brushMask>
    size: number
    slot: number
    delta: number
    mapWidth: number
    pos: Vec2
    last: number
    acc: number
    frame: number
  } | null = null

  /** One stamp at the pointer; what it covered (a texel more each way: weights are filtered). */
  const stamp = (): TexelRect | undefined => {
    if (!stroke) return undefined
    const { bytes, data, mask, pos, size, mapWidth, slot, delta } = stroke
    const origin = stampOrigin(pos, size, mapWidth)
    blendTowards(bytes, data.width, data.height, mask, origin, slot, delta)
    return {
      x0: origin.x - 1,
      y0: origin.y - 1,
      x1: origin.x + mask.side + 1,
      y1: origin.y + mask.side + 1,
    }
  }
  const loop = (now: number) => {
    if (!stroke) return
    stroke.acc += Math.max(0, now - stroke.last) / 1000
    stroke.last = now
    let ticks = 0
    let painted: TexelRect | undefined
    while (stroke.acc >= TERRAIN_TICK && ticks < MAX_TICKS_PER_FRAME) {
      const r = stamp()
      if (r) painted = painted ? unionRect(painted, r) : r
      stroke.acc -= TERRAIN_TICK
      ticks++
    }
    if (ticks === MAX_TICKS_PER_FRAME) stroke.acc = 0
    if (painted) touchLiveTerrain(painted)
    stroke.frame = requestAnimationFrame(loop)
  }
  const finish = () => {
    if (!stroke) return
    if (stroke.frame) cancelAnimationFrame(stroke.frame)
    const { entity, data } = stroke
    stroke = null
    const terrain = endLiveTerrain(data)
    if (terrain) updateEntity(entity.id, { params: { ...entity.params, terrain } })
    endGesture()
  }
  const cursor = (ctx: ToolCtx, p: Vec2) =>
    useEditorStore
      .getState()
      .setDraft([{ kind: "circle", center: p, radius: paramNum(ctx.params.brushSize, 8) / 2 }])

  return {
    onPointerDown: (ctx, e) => {
      if (e.button !== 0 || ctx.params.enable === false || !terrainSlots(ctx.params.biome).selected)
        return
      beginGesture()
      const entity = ensureTerrain(ctx)
      if (!entity) return endGesture()
      const data = entity.params.terrain as TerrainData
      const size = paramNum(ctx.params.brushSize, 8)
      stroke = {
        entity,
        data,
        bytes: beginLiveTerrain(entity.id, data),
        mask: brushMask(size),
        size,
        slot: brushSlots(ctx.params).slot,
        delta: paramNum(ctx.params.intensity, 4) * TERRAIN_TICK,
        mapWidth: ctx.map.width,
        pos: { x: e.x, y: e.y },
        last: performance.now(),
        acc: 0,
        frame: 0,
      }
      // The first frame paints right away, without waiting for the first tick.
      touchLiveTerrain(stamp())
      if (typeof requestAnimationFrame === "function") stroke.frame = requestAnimationFrame(loop)
    },
    onPointerMove: (ctx, e) => {
      cursor(ctx, e)
      if (stroke) stroke.pos = { x: e.x, y: e.y }
    },
    onPointerUp: () => finish(),
    onActivate: () => {
      // Best effort: without them the slots just start empty, as before.
      void seedBuiltinBiomes().catch(() => undefined)
    },
    onDeactivate: () => {
      finish()
      useEditorStore.getState().setDraft([])
    },
    onAction: (ctx, action) => {
      if (action !== "fill" || !terrainSlots(ctx.params.biome).selected) return
      beginGesture()
      const entity = ensureTerrain(ctx)
      if (entity) {
        const data = entity.params.terrain as TerrainData
        const weights = filledWeights(data.width, data.height, brushSlots(ctx.params).slot)
        const terrain = { ...data, weights: encodeWeights(weights) }
        updateEntity(entity.id, { params: { ...entity.params, terrain } })
      }
      endGesture()
    },
    isActionDisabled: (ctx, action) =>
      action === "fill" && !terrainSlots(ctx.params.biome).selected,
    onParamsChange: (ctx, patch) => {
      // Slot textures belong to the level's terrain: changing one repaints
      // everything painted with it.
      if (!("biome" in patch) || stroke) return
      const existing = terrainOf(ctx.entities)
      // The level's first terrain: as soon as slot 1 has a texture, the whole
      // ground is filled with it (instead of waiting for the first stroke).
      if (!existing) {
        if (brushSlots(ctx.params).ids[0]) ensureTerrain(ctx)
        return
      }
      const data = existing.params.terrain as TerrainData
      const { ids } = brushSlots(ctx.params)
      if (sameSlots(data.slots, ids)) return
      updateEntity(existing.id, {
        params: { ...existing.params, terrain: { ...data, slots: ids } },
      })
    },
    cursor: () => "crosshair",
  }
}

/**
 * Material: paint a material (its tile texture, bordered
 * by its border texture) onto a layer with cell stamps on the material grid;
 * Alt (or right-drag) erases that material.
 */
export function createMaterialBehavior(): ToolBehavior {
  return {
    ...brushController({
      radius: (ctx) => materialBrushRadius(paramNum(ctx.params.brushSize, 1)),
      cursorRadius: (ctx) => materialCursorRadius(paramNum(ctx.params.brushSize, 1)),
      spacing: STAMP_SPACING,
      erase: inverted,
      layer: (ctx) => paramNum(ctx.params.layer, -400),
      params: (ctx) => ({
        material: ctx.params.material,
        smooth: ctx.params.smooth === true,
        ...(ctx.params.moveToFront === true ? { toFront: true } : {}),
      }),
      canPaint: (ctx) =>
        (ctx.params.material as AssetSelection | undefined)?.assets[0] !== undefined,
    }),
    cursor: () => "crosshair",
  }
}
