import { newId } from "./geometry"
import { type MapEntity } from "./types"

/** The tool id of furnished rooms (see MapEntity.children). */
export const ROOM_TOOL = "room"

export const isRoom = (e: MapEntity): boolean => e.toolId === ROOM_TOOL && !!e.children

/** A child as it's drawn, by child: the same object while neither it nor its room's place changes. */
const drawn = new WeakMap<MapEntity, MapEntity>()

function drawnChild(child: MapEntity, room: MapEntity): MapEntity {
  const id = `${room.id}/${child.id}`
  const cached = drawn.get(child)
  if (cached?.id === id && cached.level === room.level) return cached
  const next = { ...child, id, level: room.level }
  drawn.set(child, next)
  return next
}

/**
 * What the renderer draws for `entities`: each room replaced by its children,
 * in its place. Untouched children keep their identity, so moving one thing
 * in a room doesn't redraw the rest.
 */
export function drawnEntities(entities: readonly MapEntity[]): MapEntity[] {
  return entities.flatMap((e) =>
    isRoom(e) ? (e.children ?? []).map((c) => drawnChild(c, e)) : [e],
  )
}

/**
 * A room taken apart (Ungroup): its children as entities of their own. A
 * floor and the wall around it become a linked pair, as Build makes them.
 */
export function explodeRoom(room: MapEntity): MapEntity[] {
  const link = newId()
  const hasBoth = ["floor", "wall"].every((id) => room.children?.some((c) => c.id === id))
  return (room.children ?? []).map((c) => ({
    ...c,
    id: newId(),
    level: room.level,
    link: hasBoth && (c.id === "floor" || c.id === "wall") ? link : undefined,
  }))
}
