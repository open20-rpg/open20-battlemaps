import { describe, expect, it } from "vitest"
import { recipeWith, boxOf } from "../rooms/testRecipe"
import { type GeneratorKit } from "./canvas"
import { pointInPolygon } from "../map/model/geometry"
import { bent, blockOf } from "./city"
import { farmFields, type FarmData } from "./farm"
import { generateMap, needsOf } from "./generate"
import { inOutline } from "./outdoors"
import { Rng } from "./rng"
import { askFor, KIND_IDS, kindOf } from "./testKinds"

/** A pack where every recipe is the same small room and every sprite a tile. */
const sprite = { w: 1, h: 1, x: 0, y: 0, bw: 1, bh: 1 }
const kitFor = (id: string): GeneratorKit => ({
  packId: "test",
  data: kindOf(id).kind.data,
  recipe: (id) => ({
    loaded: { key: `test|${id}`, packId: "test", recipe: recipeWith({ id }), preview: null },
    boxOf,
  }),
  box: () => sprite,
})
/** A pack with nothing the generator looks for. */
const bareFor = (id: string): GeneratorKit => ({
  ...kitFor(id),
  recipe: () => undefined,
  box: () => undefined,
})
const small = (id: string, seed: number) => askFor(id, { seed, picks: { size: "small" } })

describe("generateMap", () => {
  it.each(KIND_IDS)("%s: the same seed gives the same map", (kind) => {
    const a = generateMap(small(kind, 5), kitFor(kind))
    const b = generateMap(small(kind, 5), kitFor(kind))
    expect(a.entities.length).toBeGreaterThan(1)
    expect(JSON.stringify(a)).toBe(JSON.stringify(b))
    expect(JSON.stringify(generateMap(small(kind, 6), kitFor(kind)))).not.toBe(JSON.stringify(a))
  })

  it.each(KIND_IDS)("%s: every thing has an id of its own, and a level the map has", (kind) => {
    const { entities, levels } = generateMap(small(kind, 8), kitFor(kind))
    expect(new Set(entities.map((e) => e.id)).size).toBe(entities.length)
    const known = levels.map((l) => l.id)
    for (const e of entities) expect(known).toContain(e.level)
  })

  it.each(KIND_IDS)("%s: takes the size it's asked for", (kind) => {
    const custom = { width: 34, height: 28 }
    const map = generateMap(
      askFor(kind, { seed: 3, picks: { size: "huge" }, custom }),
      kitFor(kind),
    )
    // But for a castle: there's a least one takes.
    if (kind === "castle") expect(map.width * map.height).toBeGreaterThan(34 * 28)
    else expect([map.width, map.height]).toEqual([34, 28])
  })

  it.each(KIND_IDS)("%s: does without what the pack lacks", (kind) => {
    expect(() => generateMap(small(kind, 2), bareFor(kind))).not.toThrow()
  })

  it.each([
    ["none", 0],
    ["one", 1],
    ["three", 3],
    ["six", 6],
  ])("a cave with %s ways in has as many tunnels off the map", (entrances, count) => {
    const map = generateMap(askFor("cavern", { seed: 9, picks: { entrances } }), kitFor("cavern"))
    const off = (p: { x: number; y: number }) =>
      p.x < 0 || p.y < 0 || p.x > map.width || p.y > map.height
    const strokes = map.entities.find((e) => e.toolId === "cave")?.strokes ?? []
    const out = strokes.filter((s) => s.points.length > 1 && s.points.some(off))
    expect(out).toHaveLength(count)
  })

  it.each([
    ["wilderness", { water: "river", biome: "forest" }],
    ["wilderness", { water: "pond", biome: "forest" }],
    ["village", { water: "river" }],
    ["farm", { water: "pond", size: "medium" }],
  ] as const)("%s: nothing ends up under the water (%o)", (kind, picks) => {
    const { entities } = generateMap(
      askFor(kind, { seed: 2, picks: { size: "small", ...picks } }),
      kitFor(kind),
    )
    const waters = entities.filter((e) => e.toolId === "water").map((e) => e.points ?? [])
    expect(waters.length).toBeGreaterThan(0)
    const sunk = entities.filter(
      (e) =>
        (e.toolId === "room" || (e.toolId === "object" && e.layer < 0)) &&
        waters.some((w) => inOutline(w, e.position.x, e.position.y)),
    )
    expect(sunk).toEqual([])
  })

  it("a dungeon in an outline brings no ground of its own", () => {
    const within = [
      { x: 5, y: 5 },
      { x: 35, y: 5 },
      { x: 35, y: 30 },
      { x: 5, y: 30 },
    ]
    const custom = { width: 60, height: 50 }
    const map = generateMap(
      askFor("dungeon", { seed: 4, picks: {}, custom }),
      kitFor("dungeon"),
      within,
    )
    expect(map.entities.some((e) => e.toolId === "room")).toBe(true)
    expect(map.entities.some((e) => e.toolId === "terrainBrush")).toBe(false)
  })
})

describe("needsOf", () => {
  it.each(KIND_IDS)("%s: lists sprites", (kind) => {
    const { sprites } = needsOf(kindOf(kind).kind.data)
    expect(sprites.length).toBeGreaterThan(0)
    for (const name of sprites) expect(name).toMatch(/^[^/]+\/[^/]+$/)
  })
})

describe("a sewer's bridges", () => {
  it.each([137, 138, 139])("each has water under it (seed %i)", (seed) => {
    const { entities } = generateMap(askFor("sewer", { seed, picks: {} }), kitFor("sewer"))
    const wet = entities.filter((e) => e.toolId === "water").map((e) => e.points ?? [])
    const planks = entities.filter(
      (e) => e.toolId === "pattern" && e.points?.length === 4 && e.layer > 0,
    )
    expect(planks.length).toBeGreaterThan(0)
    for (const { points = [] } of planks) {
      const mid = {
        x: points.reduce((sum, p) => sum + p.x, 0) / 4,
        y: points.reduce((sum, p) => sum + p.y, 0) / 4,
      }
      expect(wet.some((outline) => pointInPolygon(mid, outline))).toBe(true)
    }
  })
})

describe("farmFields", () => {
  it("has nothing green growing in the snow", () => {
    const data = kindOf("farm").kind.data as unknown as FarmData
    expect(farmFields(data, "mixed", "summer").map((p) => p.id)).toContain("pumpkin-patch")
    expect(farmFields(data, "mixed", "winter").map((p) => p.id)).toEqual([
      "crop-field",
      "animal-pen",
    ])
    expect(farmFields(data, "vineyard", "winter").map((p) => p.id)).toEqual(["vineyard"])
  })
})

describe("a city's block", () => {
  it("lies within its four streets, however they bend and lean", () => {
    const top = (x: number) => 5 + Math.sin(x / 6)
    const bottom = (x: number) => 25 + Math.cos(x / 5)
    const left = (y: number) => 4 + y * 0.15
    const right = (y: number) => 30 - y * 0.1
    const { outline, box } = blockOf(top, bottom, left, right, 15)
    for (const p of outline) {
      expect(p.y).toBeGreaterThan(top(p.x) - 0.01)
      expect(p.y).toBeLessThan(bottom(p.x) + 0.01)
      expect(p.x).toBeGreaterThan(left(p.y) - 0.01)
      expect(p.x).toBeLessThan(right(p.y) + 0.01)
    }
    expect(box.w).toBeGreaterThan(20)
    expect(box.h).toBeGreaterThan(18)
  })
})

describe("a city's street", () => {
  it("bends little, in straight stretches, and never the same twice", () => {
    const street = bent(20, -20, 80, 1.5, new Rng(3))
    const other = bent(20, -20, 80, 1.5, new Rng(4))
    const at = Array.from({ length: 61 }, (_, x) => street(x))
    for (const y of at) expect(Math.abs(y - 20)).toBeLessThanOrEqual(1.5)
    const straight = at.slice(1, -1).filter((y, i) => Math.abs(at[i] + at[i + 2] - 2 * y) < 1e-6)
    expect(straight.length).toBeGreaterThan(at.length / 2)
    expect(at.some((y, x) => Math.abs(y - other(x)) > 0.3)).toBe(true)
  })
})
