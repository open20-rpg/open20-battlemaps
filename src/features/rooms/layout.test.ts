import { describe, expect, it } from "vitest"
import { pointInPolygon } from "../map/model/geometry"
import { type MapEntity, type Vec2 } from "../map/model/types"
import { layoutRoom, type LayoutInput } from "./layout"
import { parseRecipe, type PlaceRule, type Recipe } from "./recipe"
import { boxesOverlap, type Box } from "./shapes"
import { boxOf, recipeWith } from "./testRecipe"

const lay = (patch: Partial<Recipe> = {}, input: Partial<LayoutInput> = {}) =>
  layoutRoom({ recipe: recipeWith(patch), packId: "pack", w: 6, h: 5, seed: 1, boxOf, ...input })

const objects = (list: MapEntity[]) => list.filter((e) => e.toolId === "object")
const byRule = (list: MapEntity[], rule: string) =>
  objects(list).filter((e) => e.id.startsWith(`${rule}.`))

/** The floor each object takes, from its sprite's size. */
const boxesOf = (list: MapEntity[]): Box[] =>
  objects(list).flatMap((e) => {
    const size = boxOf(String(e.params.asset))
    return size ? [{ ...e.position, w: size.w, h: size.h, rot: e.rotation }] : []
  })

const L: Vec2[] = [
  { x: 0, y: 0 },
  { x: 10, y: 0 },
  { x: 10, y: 4 },
  { x: 4, y: 4 },
  { x: 4, y: 10 },
  { x: 0, y: 10 },
]

describe("room layout", () => {
  it("builds the room and furnishes it, always the same for a seed", () => {
    const room = lay()
    expect(room.map((e) => e.toolId)).toEqual(
      expect.arrayContaining(["build", "wall", "portal", "object", "light"]),
    )
    expect(lay()).toEqual(room)
    expect(new Set(room.map((e) => e.id)).size).toBe(room.length)
  })

  it("follows the recipe's properties", () => {
    const floorOf = (list: MapEntity[]) => list.find((e) => e.id === "floor")?.params.floor
    expect(floorOf(lay({}, { props: { variant: "dark" } }))).toEqual({
      assets: ["pack|textures/tilesets/simple/Slate.webp"],
      color: "#ffffff",
    })
    expect(byRule(lay({}, { props: { shelves: 5 } }), "shelf")).toHaveLength(5)
    // Out of its limits, or of the wrong kind: as near as it goes, or the default.
    expect(byRule(lay({}, { props: { shelves: -3 } }), "shelf")).toHaveLength(0)
    expect(byRule(lay({}, { props: { shelves: "x" } }), "shelf")).toHaveLength(2)
  })

  it("puts lights out under a roof, but not the outdoor ones", () => {
    const roofed = lay({}, { props: { roof: true } })
    expect(roofed.some((e) => e.toolId === "roof")).toBe(true)
    expect(roofed.some((e) => e.toolId === "light")).toBe(false)
    const place = [
      { where: "wall" as const, item: "Furniture/Shelf", light: { range: 3, outdoor: true } },
    ]
    const lamp = lay({ place }, { props: { roof: true } })
    expect(lamp.some((e) => e.toolId === "light")).toBe(true)
  })

  it.each<[string, Partial<LayoutInput>]>([
    ["small", { w: 3, h: 3 }],
    ["large", { w: 16, h: 12 }],
    ["an L", { w: 10, h: 10, outline: L }],
  ])("keeps things apart and inside: %s", (_name, input) => {
    const place: Recipe["place"] = [
      {
        where: "grid",
        item: "Furniture/Table",
        with: [{ item: "Furniture/Chair", side: "front" }],
      },
      { where: "wall", item: "Furniture/Shelf", count: "fill" },
      { where: "corner", item: "Furniture/Bed", count: 4 },
      { where: "scatter", item: "Furniture/Chair", count: 12 },
    ]
    const room = lay({ place }, input)
    const boxes = boxesOf(room)
    expect(boxes.length).toBeGreaterThan(2)
    boxes.forEach((a, i) => {
      boxes.slice(i + 1).forEach((b) => expect(boxesOverlap(a, b)).toBe(false))
    })
    const walls = room.find((e) => e.id === "wall")?.points ?? []
    expect(boxes.every((b) => pointInPolygon(b, walls))).toBe(true)
  })

  it("keeps doors clear", () => {
    const place: Recipe["place"] = [
      { where: "wall", side: "s", item: "Furniture/Shelf", count: "fill" },
    ]
    const room = lay({ place })
    const door = room.find((e) => e.toolId === "portal")
    expect(door?.position.x).toBeCloseTo(3)
    expect(byRule(room, "r0").every((e) => Math.abs(e.position.x - 3) > 0.9)).toBe(true)
  })

  it("keeps a zone's things and floor inside a drawn outline", () => {
    const room = lay(
      {
        ground: [{ area: { type: "rect", rect: [0, 0, "w", "h"] }, asset: "floors/Rug" }],
        place: [{ where: "scatter", item: "Furniture/Chair", in: [0, 0, "w", "h"], count: 30 }],
      },
      { w: 10, h: 10, outline: L },
    )
    const things = objects(room)
    expect(things.length).toBeGreaterThan(5)
    for (const e of things) expect(pointInPolygon(e.position, L)).toBe(true)
  })

  it("tucks corner pieces into square corners, and only there", () => {
    const place: PlaceRule[] = [
      {
        where: "corner",
        item: "Furniture/Candle",
        corner: "any",
        count: 4,
        face: "in",
        gap: -0.05,
      },
    ]
    const webs = objects(lay({ place }))
    expect(webs).toHaveLength(4)
    for (const { position: p } of webs) {
      expect(Math.min(p.x, 6 - p.x)).toBeLessThan(0.2)
      expect(Math.min(p.y, 5 - p.y)).toBeLessThan(0.2)
    }
    expect(objects(lay({ place, shape: { type: "chamfer", corner: 1 } }))).toHaveLength(0)
  })

  it("leaves gaps, not an empty wall, where chance skips a thing", () => {
    const place: Recipe["place"] = [
      { where: "wall", side: "n", item: "Furniture/Chair", count: "fill", chance: 0.5 },
    ]
    const counts = [1, 2, 3, 4, 5, 6].map((seed) => objects(lay({ place }, { w: 16, seed })).length)
    expect(Math.min(...counts)).toBeGreaterThan(5)
    expect(Math.max(...counts)).toBeLessThan(24)
  })

  it("puts windows on each wall of a drawn outline, and walls all around", () => {
    const openings = [{ item: "Window", side: "s" as const, every: 3, clear: 0 }]
    const room = lay({ openings }, { w: 10, h: 10, outline: L })
    const ys = new Set(room.filter((e) => e.toolId === "portal").map((e) => e.position.y))
    expect(ys).toEqual(new Set([4, 10]))
    expect(room.find((e) => e.id === "wall")?.points).toHaveLength(6)
  })
})

describe("reading recipes", () => {
  it("refuses what this version can't read", () => {
    const recipe = recipeWith()
    expect(parseRecipe(recipe)).toBe(recipe)
    expect(parseRecipe({ ...recipe, format: 2 })).toBeNull()
    expect(parseRecipe({ ...recipe, id: "../x" })).toBeNull()
    expect(parseRecipe({ ...recipe, size: { default: [0, 1] } })).toBeNull()
    expect(parseRecipe({ ...recipe, place: {} })).toBeNull()
    expect(parseRecipe(null)).toBeNull()
  })
})
