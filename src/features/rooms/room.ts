import { flipEntity, newId, normalizeDegrees, transformEntity } from "../map/model/geometry"
import { ROOM_TOOL } from "../map/model/rooms"
import { type MapEntity, type Vec2 } from "../map/model/types"
import { fillsShape, layoutRoom, type FitOpening, type RoomFit } from "./layout"
import { isRectangle } from "./outline"
import { rectOf } from "./shapes"
import { clampSize, type LoadedRecipe, type PropValues } from "./recipe"
import { type BoxOf } from "./sprites"

/**
 * Furnished rooms as map entities. A room keeps what it was made from (recipe,
 * seed and properties, in its params) along with what it's made of (its
 * children, already on the map), and any change to the former lays it out again.
 */

/** Rooms are picked as floors are: under whatever stands on them. */
const ROOM_LAYER = -200

/** What a room can be laid out with: its recipe and its sprites' sizes. */
export interface RoomKit {
  loaded: LoadedRecipe
  boxOf: BoxOf
}

export const recipeKeyOf = (room: MapEntity): string =>
  typeof room.params.recipe === "string" ? room.params.recipe : ""

export const seedOf = (room: MapEntity): number =>
  typeof room.params.seed === "number" ? room.params.seed : 1

export const propsOf = (room: MapEntity): PropValues => (room.params.props as PropValues) ?? {}

const fitOf = (room: MapEntity): RoomFit | undefined => room.params.fit as RoomFit | undefined

const round = (n: number) => Math.round(n * 1e4) / 1e4
const roundPoint = (p: Vec2): Vec2 => ({ x: round(p.x), y: round(p.y) })

const isTextured = (e: MapEntity) => e.toolId === "build" || e.toolId === "pattern"

/**
 * From the room's own frame to the map and back. Map x grows to the left of
 * the screen; the layout's, to the right.
 */
const toMap = (room: MapEntity, p: Vec2): Vec2 => {
  const { w, h } = room.size ?? { w: 1, h: 1 }
  const c = room.position
  let at: MapEntity = {
    id: "",
    toolId: "",
    layer: 0,
    params: {},
    rotation: 0,
    position: { x: c.x - (p.x - w / 2), y: c.y + (p.y - h / 2) },
  }
  if (room.flipX) at = flipEntity(at, c, "x")
  if (room.flipY) at = flipEntity(at, c, "y")
  return (room.rotation ? transformEntity(at, c, room.rotation, 1) : at).position
}

const fromMap = (room: MapEntity, p: Vec2): Vec2 => {
  const { w, h } = room.size ?? { w: 1, h: 1 }
  const c = room.position
  const a = (room.rotation * Math.PI) / 180
  // Screen offsets from the center, turned back.
  const dx = c.x - p.x
  const dy = p.y - c.y
  const x = dx * Math.cos(a) + dy * Math.sin(a)
  const y = -dx * Math.sin(a) + dy * Math.cos(a)
  return { x: (room.flipX ? -x : x) + w / 2, y: (room.flipY ? -y : y) + h / 2 }
}

/** The room's children for its size, seed and properties, on the map. */
function childrenOf(room: MapEntity, { loaded, boxOf }: RoomKit): MapEntity[] {
  const { w, h } = room.size ?? { w: 1, h: 1 }
  const c = room.position
  // Map x grows to the left of the screen; the layout's grows to the right.
  const unturned = (p: Vec2): Vec2 => ({ x: c.x - (p.x - w / 2), y: c.y + (p.y - h / 2) })
  let laid: MapEntity[]
  try {
    laid = layoutRoom({
      recipe: loaded.recipe,
      packId: loaded.packId,
      w,
      h,
      outline: room.points?.map((p) => fromMap(room, p)),
      seed: seedOf(room),
      props: propsOf(room),
      fit: fitOf(room),
      boxOf,
    })
  } catch (error) {
    // A mistake in a pack's recipe: the room stays, empty, rather than taking the app down.
    console.warn(`Recipe ${loaded.key}:`, error)
    return []
  }
  return laid.map((e) => {
    let child: MapEntity = {
      ...e,
      // Floors' textures are laid from the room's corner, so they don't crawl as it grows.
      position: unturned(isTextured(e) ? { x: 0, y: 0 } : e.position),
      rotation: normalizeDegrees(e.rotation),
      points: e.points?.map(unturned),
    }
    if (room.flipX) child = flipEntity(child, c, "x")
    if (room.flipY) child = flipEntity(child, c, "y")
    if (room.rotation) child = transformEntity(child, c, room.rotation, 1)
    return {
      ...child,
      position: roundPoint(child.position),
      rotation: round(child.rotation),
      scale: child.scale === undefined ? undefined : round(child.scale),
      points: child.points?.map(roundPoint),
    }
  })
}

const same = (a: MapEntity, b: MapEntity) => JSON.stringify(a) === JSON.stringify(b)

/** `room` laid out again. Children that come out as they were are kept, so they aren't redrawn. */
export function furnish(room: MapEntity, kit: RoomKit): MapEntity {
  const before = new Map(room.children?.map((c) => [c.id, c]))
  const children = childrenOf(room, kit).map((c) => {
    const old = before.get(c.id)
    return old && same(old, c) ? old : c
  })
  return { ...room, children }
}

/** The outline a room starts with: its rectangle's corners, for those that take all of it. */
function withCorners(room: MapEntity, { loaded }: RoomKit): MapEntity {
  if (!room.size || !fillsShape(loaded.recipe)) return room
  const { w, h } = room.size
  const corners = [
    { x: 0, y: 0 },
    { x: w, y: 0 },
    { x: w, y: h },
    { x: 0, y: h },
  ]
  return { ...room, closed: true, points: corners.map((p) => roundPoint(toMap(room, p))) }
}

/** `room` with its walls along `points` (on the map), laid out again in its new shape. */
export function reshapeRoom(room: MapEntity, points: Vec2[], kit: RoomKit): MapEntity {
  const box = rectOf(points.map((p) => fromMap(room, p)))
  if (points.length < 3 || box.w < 0.5 || box.h < 0.5) return room
  const center = toMap(room, { x: box.x + box.w / 2, y: box.y + box.h / 2 })
  return furnish(
    {
      ...room,
      position: roundPoint(center),
      size: { w: round(box.w), h: round(box.h) },
      closed: true,
      points: points.map(roundPoint),
    },
    kit,
  )
}

export function createRoom(
  kit: RoomKit,
  at: {
    center: Vec2
    size: { w: number; h: number }
    level?: string
    seed: number
    props?: PropValues
    rotation?: number
    /** Its floor, if not the recipe's: false leaves the ground that's there. */
    floor?: string | false
  },
): MapEntity {
  return furnish(
    withCorners(
      {
        id: newId("room"),
        toolId: ROOM_TOOL,
        layer: ROOM_LAYER,
        level: at.level,
        position: at.center,
        rotation: at.rotation ?? 0,
        size: clampSize(kit.loaded.recipe, at.size.w, at.size.h),
        params: {
          recipe: kit.loaded.key,
          seed: at.seed,
          props: at.props ?? {},
          ...(at.floor === undefined ? {} : { fit: { floor: at.floor } }),
        },
        children: [],
      },
      kit,
    ),
    kit,
  )
}

/** A room with the drawn outline `points`, of any size. */
export function createRoomIn(
  kit: RoomKit,
  points: Vec2[],
  at: Omit<Parameters<typeof createRoom>[1], "center" | "size">,
): MapEntity {
  const start: MapEntity = {
    id: newId("room"),
    toolId: ROOM_TOOL,
    layer: ROOM_LAYER,
    level: at.level,
    position: { x: 0, y: 0 },
    rotation: at.rotation ?? 0,
    size: { w: 1, h: 1 },
    params: { recipe: kit.loaded.key, seed: at.seed, props: at.props ?? {} },
    children: [],
  }
  return reshapeRoom(start, points, kit)
}

/** A door or window for {@link createFittedRoom}, by its place on the map. */
export type MapOpening = Omit<FitOpening, "u" | "v"> & { at: Vec2 }

/**
 * A room that's part of something larger (a dungeon, a tavern): with the
 * outline `points`, its back turned `rotation` degrees, the doors it's given
 * and the walls and floor of the place.
 */
export function createFittedRoom(
  kit: RoomKit,
  points: Vec2[],
  at: Omit<Parameters<typeof createRoomIn>[2], "rotation"> & {
    rotation?: number
    openings: readonly MapOpening[]
    wall?: string | false
    floor?: string | false
  },
): MapEntity {
  const empty: RoomKit = {
    ...kit,
    loaded: { ...kit.loaded, recipe: { ...kit.loaded.recipe, place: [] } },
  }
  const room = createRoomIn(empty, points, at)
  const { w, h } = room.size ?? { w: 1, h: 1 }
  const openings = at.openings.map(({ at: p, ...rest }) => {
    const own = fromMap(room, p)
    return { ...rest, u: round(own.x / w), v: round(own.y / h) }
  })
  const fit: RoomFit = { openings, wall: at.wall, floor: at.floor }
  return furnish({ ...room, params: { ...room.params, fit } }, kit)
}

/**
 * A room stretched by `sx`, `sy` along the map's axes with `anchor` staying
 * put: its walls move, its furniture is laid out again (never stretched), and
 * it stops at the sizes its recipe allows.
 */
export function resizeRoom(
  room: MapEntity,
  anchor: Vec2,
  sx: number,
  sy: number,
  kit: RoomKit | undefined,
): MapEntity {
  if (!room.size || !kit) return room
  const a = (room.rotation * Math.PI) / 180
  const c = Math.abs(Math.cos(a))
  const s = Math.abs(Math.sin(a))
  const upright = Math.min(c, s) < 0.01
  // A rectangle at an angle stays one, growing along its own sides; any other
  // outline stretches as drawn.
  const drawn = room.points?.map((p) => fromMap(room, p))
  if (room.points && drawn && (upright || !isRectangle(drawn))) {
    const { min, max } = kit.loaded.recipe.size
    const box = rectOf(room.points)
    const limit = (k: number, length: number, axis: 0 | 1) => {
      // Drawn ones may be past the recipe's limits already.
      const lo = Math.min(min[axis], length)
      const hi = Math.max(max[axis], length)
      return Math.min(hi, Math.max(lo, length * k)) / length
    }
    const onSide = s > c
    const kx = limit(sx, box.w, onSide ? 1 : 0)
    const ky = limit(sy, box.h, onSide ? 0 : 1)
    const stretched = room.points.map((p) => ({
      x: anchor.x + (p.x - anchor.x) * kx,
      y: anchor.y + (p.y - anchor.y) * ky,
    }))
    return reshapeRoom(room, stretched, kit)
  }
  // The map's axes seen from the room's own (swapped when it's on its side).
  const kw = Math.hypot(c * sx, s * sy)
  const kh = Math.hypot(s * sx, c * sy)
  const size = clampSize(kit.loaded.recipe, room.size.w * kw, room.size.h * kh)
  const rw = size.w / room.size.w
  const rh = size.h / room.size.h
  const fx = Math.hypot(c * rw, s * rh)
  const fy = Math.hypot(s * rw, c * rh)
  const position = {
    x: anchor.x + (room.position.x - anchor.x) * fx,
    y: anchor.y + (room.position.y - anchor.y) * fy,
  }
  return furnish(
    withCorners({ ...room, size: { w: round(size.w), h: round(size.h) }, position }, kit),
    kit,
  )
}

/** The same room with other params: its seed or its properties. */
export function reworkRoom(
  room: MapEntity,
  params: { seed?: number; props?: PropValues },
  kit: RoomKit,
): MapEntity {
  return furnish({ ...room, params: { ...room.params, ...params } }, kit)
}
