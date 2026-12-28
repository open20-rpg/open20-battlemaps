import { describe, expect, it } from "vitest"
import { recipeWith, boxOf } from "../rooms/testRecipe"
import { type GeneratorKit } from "./canvas"
import { generateMap, needsOf } from "./generate"
import { MAP_KINDS, type MapKind } from "./options"

/** A pack where every recipe is the same small room and every sprite a tile. */
const sprite = { w: 1, h: 1, x: 0, y: 0, bw: 1, bh: 1 }
const kit: GeneratorKit = {
  packId: "test",
  recipe: (id) => ({
    loaded: { key: `test|${id}`, packId: "test", recipe: recipeWith({ id }), preview: null },
    boxOf,
  }),
  box: () => sprite,
}
/** A pack with nothing the generator looks for. */
const bare: GeneratorKit = { packId: "bare", recipe: () => undefined, box: () => undefined }
const small = (kind: MapKind, seed: number) => ({ kind, seed, picks: { size: "small" } })

describe("generateMap", () => {
  it.each(MAP_KINDS)("%s: the same seed gives the same map", (kind) => {
    const a = generateMap(small(kind, 5), kit)
    const b = generateMap(small(kind, 5), kit)
    expect(a.entities.length).toBeGreaterThan(1)
    expect(JSON.stringify(a)).toBe(JSON.stringify(b))
    expect(JSON.stringify(generateMap(small(kind, 6), kit))).not.toBe(JSON.stringify(a))
  })

  it.each(MAP_KINDS)("%s: every thing has an id of its own, and a level the map has", (kind) => {
    const { entities, levels } = generateMap(small(kind, 8), kit)
    expect(new Set(entities.map((e) => e.id)).size).toBe(entities.length)
    const known = levels.map((l) => l.id)
    for (const e of entities) expect(known).toContain(e.level)
  })

  it.each(MAP_KINDS)("%s: takes the size it's asked for", (kind) => {
    const custom = { width: 34, height: 28 }
    const map = generateMap({ kind, seed: 3, picks: {}, custom }, kit)
    // But for a castle: there's a least one takes.
    if (kind === "castle") expect(map.width * map.height).toBeGreaterThan(34 * 28)
    else expect([map.width, map.height]).toEqual([34, 28])
  })

  it.each(MAP_KINDS)("%s: does without what the pack lacks", (kind) => {
    expect(() => generateMap(small(kind, 2), bare)).not.toThrow()
  })

  it("a dungeon in an outline brings no ground of its own", () => {
    const within = [
      { x: 5, y: 5 },
      { x: 35, y: 5 },
      { x: 35, y: 30 },
      { x: 5, y: 30 },
    ]
    const custom = { width: 60, height: 50 }
    const map = generateMap({ kind: "dungeon", seed: 4, picks: {}, custom }, kit, within)
    expect(map.entities.some((e) => e.toolId === "room")).toBe(true)
    expect(map.entities.some((e) => e.toolId === "terrainBrush")).toBe(false)
  })
})

describe("needsOf", () => {
  it.each(MAP_KINDS)("%s: lists sprites", (kind) => {
    const { sprites } = needsOf(kind)
    expect(sprites.length).toBeGreaterThan(0)
    for (const name of sprites) expect(name).toMatch(/^[^/]+\/[^/]+$/)
  })
})
