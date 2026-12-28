import { describe, expect, it } from "vitest"
import { pointInPolygon } from "../map/model/geometry"
import { type Vec2 } from "../map/model/types"
import { hallWalls, makePlan, type PlanLayout, type PlanOptions, type RoomWish } from "./plan"
import { Rng } from "./rng"

const LAYOUTS: PlanLayout[] = [
  "scattered",
  "cross",
  "clustered",
  "linear",
  "branching",
  "continuous",
  "deadEnds",
  "ring",
]
const wish = (recipe: string, role: RoomWish["role"], w: number, h: number): RoomWish => ({
  recipe,
  role,
  w,
  h,
  shape: "rect",
})
const WISHES = [
  wish("way-in", "entrance", 6, 5),
  ...Array.from({ length: 6 }, (_, i) => wish(`room-${i}`, "common", 6 + (i % 3), 6)),
  wish("hoard", "treasure", 5, 5),
  wish("lair", "boss", 10, 9),
]
const options = (layout: PlanLayout, more: Partial<PlanOptions> = {}): PlanOptions => ({
  layout,
  max: { w: 52, h: 40 },
  exact: false,
  margin: 3,
  stairs: "one",
  loops: 0.5,
  ...more,
})
const plan = (layout: PlanLayout, seed: number, more?: Partial<PlanOptions>) =>
  makePlan(WISHES, options(layout, more), new Rng(seed))

const cells = (rects: { x: number; y: number; w: number; h: number }[]) =>
  rects.flatMap((r) =>
    Array.from({ length: r.w * r.h }, (_, i) => `${r.x + (i % r.w)},${r.y + Math.floor(i / r.w)}`),
  )
const cases = LAYOUTS.flatMap((layout) => [1, 2, 3, 4, 5, 6].map((seed) => ({ layout, seed })))

describe("makePlan", () => {
  it.each(cases)("$layout $seed: nothing overlaps nor leaves the map", ({ layout, seed }) => {
    const p = plan(layout, seed)
    expect(p.rooms.length).toBeGreaterThan(3)
    const taken = [...cells(p.rooms), ...cells(p.halls.flatMap((h) => h.rects))]
    expect(new Set(taken).size).toBe(taken.length)
    for (const r of p.rooms) {
      expect(Math.min(r.x, r.y)).toBeGreaterThanOrEqual(0)
      expect(r.x + r.w).toBeLessThanOrEqual(p.width)
      expect(r.y + r.h).toBeLessThanOrEqual(p.height)
    }
  })

  it.each(cases)("$layout $seed: every room can be reached", ({ layout, seed }) => {
    const p = plan(layout, seed)
    const reached = new Set<string>()
    const halls = cells(p.halls.flatMap((h) => h.rects))
    const open = new Set(halls)
    const roomAt = (x: number, y: number) =>
      p.rooms.findIndex((r) => x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h)
    // From each side of a door, one is a room or a corridor, and so's the other.
    const side = (x: number, y: number) => {
      const room = roomAt(x, y)
      return room >= 0 ? `room ${room}` : open.has(`${x},${y}`) ? `hall ${x},${y}` : null
    }
    const links = new Map<string, string[]>()
    const join = (a: string | null, b: string | null) => {
      if (!a || !b) return
      links.set(a, [...(links.get(a) ?? []), b])
      links.set(b, [...(links.get(b) ?? []), a])
    }
    for (const h of halls) {
      const [x, y] = h.split(",").map(Number)
      if (open.has(`${x + 1},${y}`)) join(`hall ${h}`, `hall ${x + 1},${y}`)
      if (open.has(`${x},${y + 1}`)) join(`hall ${h}`, `hall ${x},${y + 1}`)
    }
    for (const { at } of p.doors) {
      const [x, y] = [Math.floor(at.x - 0.01), Math.floor(at.y - 0.01)]
      if (Number.isInteger(at.x)) join(side(at.x - 1, y), side(at.x, y))
      if (Number.isInteger(at.y)) join(side(x, at.y - 1), side(x, at.y))
    }
    const next = ["room 0"]
    for (let k = next.pop(); k !== undefined; k = next.pop()) {
      if (reached.has(k)) continue
      reached.add(k)
      next.push(...(links.get(k) ?? []))
    }
    p.rooms.forEach((_, i) => expect(reached.has(`room ${i}`), `room ${i}`).toBe(true))
  })

  it("is the same again with the same seed", () => {
    expect(plan("branching", 9)).toEqual(plan("branching", 9))
    expect(plan("branching", 9)).not.toEqual(plan("branching", 10))
  })

  it("keeps within an outline", () => {
    const within: Vec2[] = [
      { x: 10, y: 10 },
      { x: 60, y: 10 },
      { x: 60, y: 30 },
      { x: 35, y: 30 },
      { x: 35, y: 55 },
      { x: 10, y: 55 },
    ]
    for (const layout of LAYOUTS) {
      const p = plan(layout, 3, { within, max: { w: 80, h: 70 } })
      expect(p.rooms.length, layout).toBeGreaterThan(1)
      for (const r of [...p.rooms, ...p.halls.flatMap((h) => h.rects)])
        expect(pointInPolygon({ x: r.x + r.w / 2, y: r.y + r.h / 2 }, within), layout).toBe(true)
    }
  })

  it("comes out empty when an outline has no room for anything", () => {
    const within = [
      { x: 1, y: 1 },
      { x: 3, y: 1 },
      { x: 3, y: 3 },
    ]
    expect(plan("ring", 1, { within }).rooms).toEqual([])
  })
})

describe("hallWalls", () => {
  it("goes around a corridor, but for where it meets a room", () => {
    const rooms = plan("linear", 1).rooms.slice(0, 1)
    const { x, y, w } = rooms[0]
    const hall = { rects: [{ x: x + w, y: y + 1, w: 4, h: 1 }] }
    const lines = hallWalls({ width: 50, height: 50, rooms, doors: [], halls: [hall] })
    expect(lines).toEqual([
      [
        { x: x + w, y: y + 1 },
        { x: x + w + 4, y: y + 1 },
        { x: x + w + 4, y: y + 2 },
        { x: x + w, y: y + 2 },
      ],
    ])
  })
})
