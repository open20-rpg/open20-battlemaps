import { describe, expect, it, vi } from "vitest"
import {
  boundsOf,
  draggablePointsOf,
  flipEntity,
  transformEntity,
  translateEntity,
} from "../map/model/geometry"
import { explodeRoom, drawnEntities } from "../map/model/rooms"
import { type MapEntity, type Vec2 } from "../map/model/types"
import { createRoom, createRoomIn, furnish, reshapeRoom, resizeRoom, reworkRoom } from "./room"
import { kitWith } from "./testRecipe"

const kit = kitWith()
const make = (rotation = 0) =>
  createRoom(kit, { center: { x: 10, y: 10 }, size: { w: 6, h: 4 }, seed: 3, rotation })

const wallOf = (room: MapEntity): Vec2[] =>
  room.children?.find((c) => c.id === "wall")?.points ?? []
const boxOfWall = (room: MapEntity) => {
  const { x, y, w, h } = boundsOf(wallOf(room))
  return [x, y, w, h].map((n) => Math.round(n * 1000) / 1000)
}
const near = (a: Vec2 | undefined, b: Vec2 | undefined) => {
  expect(a?.x).toBeCloseTo(b?.x ?? NaN, 2)
  expect(a?.y).toBeCloseTo(b?.y ?? NaN, 2)
}

describe("furnished rooms", () => {
  it("come out where and as large as asked, within the recipe's sizes", () => {
    expect(boxOfWall(make())).toEqual([7, 8, 6, 4])
    const tiny = createRoom(kit, { center: { x: 0, y: 0 }, size: { w: 1, h: 99 }, seed: 1 })
    expect(tiny.size).toEqual({ w: 3, h: 20 })
  })

  it("resize from a side, furnished again instead of stretched", () => {
    const room = make()
    const wide = resizeRoom(room, { x: 7, y: 8 }, 2, 1, kit)
    expect(boxOfWall(wide)).toEqual([7, 8, 12, 4])
    expect(wide.children?.every((c) => c.scale === undefined || c.scale === 1)).toBe(true)
    // It stops at what the recipe allows, and without the recipe it stays as it is.
    expect(resizeRoom(room, { x: 7, y: 8 }, 10, 0.1, kit).size).toEqual({ w: 20, h: 3 })
    expect(resizeRoom(room, { x: 7, y: 8 }, 2, 1, undefined)).toBe(room)
  })

  it("are resized by their corners while rectangular, and reshaped by them once drawn", () => {
    const room = make()
    expect(draggablePointsOf(room)).toHaveLength(0)
    expect(draggablePointsOf(make(90))).toHaveLength(0)
    expect(draggablePointsOf(make(30))).toHaveLength(4)
    const [a, b, ...rest] = room.points ?? []
    const more = reshapeRoom(room, [a, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, b, ...rest], kit)
    expect(draggablePointsOf(more)).toHaveLength(5)
  })

  it("resize along the map's axes when turned on their side", () => {
    const side = make(90)
    expect(boxOfWall(side)).toEqual([8, 7, 4, 6])
    expect(boxOfWall(resizeRoom(side, { x: 8, y: 7 }, 2, 1, kit))).toEqual([8, 7, 8, 6])
  })

  it.each<[string, (room: MapEntity) => MapEntity]>([
    ["turned", (r) => transformEntity(r, r.position, 30, 1)],
    ["moved", (r) => translateEntity(r, { x: 3, y: -2 })],
    ["mirrored", (r) => flipEntity(r, r.position, "x")],
    [
      "mirrored and turned",
      (r) => transformEntity(flipEntity(r, r.position, "y"), r.position, 90, 1),
    ],
  ])("furnish the same once %s", (_name, change) => {
    const changed = change(make())
    const again = furnish(changed, kit)
    again.children?.forEach((c, i) => {
      near(c.position, changed.children?.[i].position)
      c.points?.forEach((p, k) => near(p, changed.children?.[i].points?.[k]))
    })
  })

  it("take any outline, and new ones as their vertices move", () => {
    const outline = [
      { x: 0, y: 0 },
      { x: 9, y: 0 },
      { x: 9, y: 4 },
      { x: 4, y: 9 },
      { x: 0, y: 9 },
    ]
    const room = createRoomIn(kit, outline, { seed: 1 })
    expect(boxOfWall(room)).toEqual([0, 0, 9, 9])
    expect(wallOf(room)).toHaveLength(5)
    const moved = reshapeRoom(room, [{ x: -2, y: 0 }, ...outline.slice(1)], kit)
    expect(boxOfWall(moved)).toEqual([-2, 0, 11, 9])
    // Not enough of an outline: it stays as it was.
    expect(reshapeRoom(room, outline.slice(0, 2), kit)).toBe(room)
  })

  it("keep what didn't change, so it isn't redrawn", () => {
    const room = make()
    const more = reworkRoom(room, { props: { shelves: 4 } }, kit)
    expect(more.children?.length).toBeGreaterThan(room.children?.length ?? 0)
    expect(more.children?.find((c) => c.id === "wall")).toBe(
      room.children?.find((c) => c.id === "wall"),
    )
    expect(drawnEntities([room])[0]).toBe(drawnEntities([{ ...room }])[0])
  })

  it("come apart into things of their own, floor and wall still a pair", () => {
    const room = { ...make(), level: "ground" }
    const parts = explodeRoom(room)
    expect(parts).toHaveLength(room.children?.length ?? 0)
    expect(parts.every((p) => p.level === "ground" && !p.children)).toBe(true)
    expect(new Set(parts.map((p) => p.id)).size).toBe(parts.length)
    const links = parts.filter((p) => p.link)
    expect(links.map((p) => p.toolId).sort()).toEqual(["build", "wall"])
    expect(links[0].link).toBe(links[1].link)
  })

  it("stay, empty, when their recipe has a mistake", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined)
    const broken = kitWith({ place: [{ where: "wall", item: "Furniture/Bed", count: "nope(1)" }] })
    expect(furnish(make(), broken).children).toEqual([])
    expect(warn).toHaveBeenCalledOnce()
    warn.mockRestore()
  })
})
