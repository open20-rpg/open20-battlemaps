import { useEditorStore } from "../../../stores/editorStore"
import { roomKit, useRoomsStore } from "../../../stores/roomsStore"
import { useToolsStore } from "../../../stores/toolsStore"
import { addEntity } from "../../map/commands"
import { newId, rectFromCorners, transformEntity, translateEntity } from "../../map/model/geometry"
import { drawnEntities } from "../../map/model/rooms"
import { type MapEntity, type Vec2 } from "../../map/model/types"
import { SEEDS } from "../../rooms/properties"
import { clampSize, type PropValues } from "../../rooms/recipe"
import { createRoom, createRoomIn, type RoomKit } from "../../rooms/room"
import { shapeController, wheelDegrees } from "./shared"
import { type PointerInfo, type ToolBehavior, type ToolCtx } from "./types"

/** Rooms and their sides land on whole tiles. */
const SNAP = 1
/** A press that moves less than this (tiles) places a room of its usual size. */
const DRAG_MIN = 0.6

const kitOf = (ctx: ToolCtx): RoomKit | undefined =>
  typeof ctx.params.recipe === "string" ? roomKit(ctx.params.recipe) : undefined

const seedParam = (ctx: ToolCtx) => (typeof ctx.params.seed === "number" ? ctx.params.seed : 1)

const randomSeed = () => SEEDS.min + Math.floor(Math.random() * (SEEDS.max - SEEDS.min + 1))

/** What's laid out while drawing an outline, so a still pointer doesn't do it again. */
let drawn: { key: string; room: MapEntity } | null = null

/** The room with the outline `points`, as the panel has it set up. */
function roomIn(ctx: ToolCtx, points: Vec2[]): MapEntity[] {
  const kit = kitOf(ctx)
  if (!kit || points.length < 3) return []
  const { recipe, seed, props } = ctx.params
  const key = JSON.stringify([recipe, seed, props, ctx.level, points])
  if (drawn?.key !== key) {
    const room = createRoomIn(kit, points, {
      level: ctx.level,
      seed: seedParam(ctx),
      props: props as PropValues | undefined,
    })
    drawn = { key, room }
  }
  return [drawn.room]
}

function place(ctx: ToolCtx, room: MapEntity): void {
  // One laid out while hovering may be placed many times.
  const placed = { ...room, id: newId("room") }
  addEntity(placed)
  useEditorStore.getState().select([placed.id])
  useToolsStore.getState().setToolParams(ctx.toolId, { seed: randomSeed() })
}

/**
 * Rooms: with the rectangle, whole rooms (see {@link boxController}); with
 * the ellipse or the polygon, the room takes the outline drawn, however
 * small, large or crooked.
 */
export function createRoomBehavior(): ToolBehavior {
  const box = boxController()
  const outline = shapeController(
    (ctx, points) => roomIn(ctx, points).forEach((room) => place(ctx, room)),
    (ctx, points) => drawnEntities(roomIn(ctx, points)),
  )
  const pick = (ctx: ToolCtx): ToolBehavior =>
    ctx.params.shape === "ellipse" || ctx.params.shape === "path" ? outline : box
  return {
    onActivate: (ctx) => {
      const { recipe } = ctx.params
      if (typeof recipe === "string") void useRoomsStore.getState().prepare(recipe)
    },
    onPointerDown: (ctx, e) => pick(ctx).onPointerDown?.(ctx, e),
    onPointerMove: (ctx, e) => pick(ctx).onPointerMove?.(ctx, e),
    onPointerUp: (ctx, e) => pick(ctx).onPointerUp?.(ctx, e),
    onDoubleClick: (ctx, e) => pick(ctx).onDoubleClick?.(ctx, e),
    onWheel: (ctx, e) => pick(ctx).onWheel?.(ctx, e) ?? false,
    onKeyDown: (ctx, e) => pick(ctx).onKeyDown?.(ctx, e) ?? false,
    onAction: (ctx, action) => {
      if (action !== "shuffle") return
      useToolsStore.getState().setToolParams(ctx.toolId, { seed: randomSeed() })
    },
    isActionDisabled: (ctx) => !kitOf(ctx),
    onParamsChange: (ctx, patch) => {
      if (!("shape" in patch)) return
      box.onDeactivate?.(ctx)
      outline.onDeactivate(ctx)
    },
    onDeactivate: (ctx) => {
      box.onDeactivate?.(ctx)
      outline.onDeactivate(ctx)
    },
  }
}

/**
 * A click places the picked recipe at its usual size, a drag sets its
 * size; either way it's shown furnished, as it will be, before it's placed.
 * The wheel turns it by quarters (Z: finer). The next one is laid out
 * differently, so two of the same kind don't come out as copies.
 */
function boxController(): ToolBehavior {
  let from: Vec2 | null = null
  let turned = 0
  /** The room under the pointer, laid out once and moved along. */
  let hover: { key: string; room: MapEntity } | null = null

  const setDraft = useEditorStore.getState().setDraft
  const show = (room: MapEntity | null) =>
    setDraft(
      room ? drawnEntities([room]).map((entity) => ({ kind: "ghost" as const, entity })) : [],
    )

  /** A room of `size` centered at `center`, as the panel has it set up. */
  const build = (ctx: ToolCtx, kit: RoomKit, center: Vec2, size: { w: number; h: number }) =>
    createRoom(kit, {
      center,
      size,
      level: ctx.level,
      seed: seedParam(ctx),
      props: ctx.params.props as PropValues | undefined,
    })

  const roomAt = (ctx: ToolCtx, e: Vec2): MapEntity | null => {
    const kit = kitOf(ctx)
    if (!kit) return null
    const [w, h] = kit.loaded.recipe.size.default
    const { recipe, seed, props } = ctx.params
    const key = JSON.stringify([recipe, seed, props, turned, ctx.level])
    if (hover?.key !== key) {
      const room = build(ctx, kit, { x: 0, y: 0 }, { w, h })
      hover = { key, room: transformEntity(room, room.position, turned, 1) }
    }
    // Centered on the pointer, its corner on the grid.
    const onSide = Math.abs(turned % 180) === 90
    const half = onSide ? { x: h / 2, y: w / 2 } : { x: w / 2, y: h / 2 }
    const corner = ctx.snap({ x: e.x - half.x, y: e.y - half.y }, SNAP)
    return translateEntity(hover.room, { x: corner.x + half.x, y: corner.y + half.y })
  }

  /** The room dragged from `a` to `b`, growing from `a` within what its recipe allows. */
  const roomFrom = (ctx: ToolCtx, a: Vec2, b: Vec2): MapEntity | null => {
    const kit = kitOf(ctx)
    if (!kit) return null
    const r = rectFromCorners(a, b)
    const { w, h } = clampSize(kit.loaded.recipe, r.w, r.h)
    const center = {
      x: a.x + (b.x < a.x ? -w / 2 : w / 2),
      y: a.y + (b.y < a.y ? -h / 2 : h / 2),
    }
    return build(ctx, kit, center, { w, h })
  }

  const current = (ctx: ToolCtx, e: PointerInfo): MapEntity | null => {
    if (!from || Math.max(Math.abs(e.x - from.x), Math.abs(e.y - from.y)) < DRAG_MIN) {
      return roomAt(ctx, e)
    }
    return roomFrom(ctx, ctx.snap(from, SNAP), ctx.snap(e, SNAP))
  }

  const reset = () => {
    from = null
    setDraft([])
  }

  return {
    onPointerDown: (ctx, e) => {
      if (e.button !== 0) return
      from = { x: e.x, y: e.y }
      show(current(ctx, e))
    },
    onPointerMove: (ctx, e) => show(current(ctx, e)),
    onPointerUp: (ctx, e) => {
      if (!from) return
      const room = current(ctx, e)
      reset()
      if (!room) return
      place(ctx, room)
    },
    onWheel: (ctx, e) => {
      if (!kitOf(ctx) || from) return false
      const step = wheelDegrees()
      turned = (turned + e.dir * (step < 15 ? step : 90)) % 360
      show(roomAt(ctx, e))
      return true
    },
    onKeyDown: (_ctx, e) => {
      if (e.key !== "Escape" || !from) return false
      reset()
      return true
    },
    onDeactivate: reset,
  }
}
