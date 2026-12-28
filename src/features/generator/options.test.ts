import { describe, expect, it } from "vitest"
import { MAX_SIDE, MIN_SIDE, resolveOptions } from "./options"
import { askFor, KIND_IDS, kindOf, testKinds } from "./testKinds"

const seeds = Array.from({ length: 40 }, (_, i) => i + 1)

describe("resolveOptions", () => {
  it("leaves nothing to chance, and always comes to the same", () => {
    for (const seed of seeds) {
      const ask = () => resolveOptions({ kind: "random", seed, picks: {} }, testKinds)
      const o = ask()
      expect(testKinds).toContain(o?.kind)
      expect(Object.keys(o?.picks ?? {})).toEqual(o?.kind.kind.options.map((s) => s.id))
      expect(ask()).toEqual(o)
    }
  })

  it("keeps what's picked without changing the rest", () => {
    const free = askFor("dungeon", { seed: 7 })
    const set = askFor("dungeon", { seed: 7, picks: { theme: "tomb", size: "huge" } })
    expect(set.picks).toEqual({ ...free.picks, theme: "tomb", size: "huge" })
  })

  it("takes a size in every kind, and before one is picked", () => {
    for (const id of KIND_IDS) expect(kindOf(id).kind.options.map((o) => o.id)).toContain("size")
    for (const seed of seeds) {
      const o = resolveOptions({ kind: "random", seed, picks: { size: "small" } }, testKinds)
      expect(o?.picks.size).toBe("small")
    }
  })

  it("comes only when asked to what weighs nothing", () => {
    const rolled = seeds.map((seed) => askFor("cavern", { seed }).picks.entrances)
    expect(rolled).not.toContain("none")
    expect(askFor("cavern", { picks: { entrances: "none" } }).picks.entrances).toBe("none")
  })

  it("ignores values it doesn't know", () => {
    const o = askFor("dungeon", { seed: 7, picks: { theme: "nope" } })
    expect(o.picks).toEqual(askFor("dungeon", { seed: 7 }).picks)
  })

  it("keeps a size of its own within bounds", () => {
    const o = askFor("coast", { custom: { width: 3, height: 999 } })
    expect(o.custom).toEqual({ width: MIN_SIDE, height: MAX_SIDE })
  })

  it("has nothing to say about a kind that isn't there", () => {
    expect(resolveOptions({ kind: "nope", seed: 1, picks: {} }, testKinds)).toBeNull()
    expect(resolveOptions({ kind: "random", seed: 1, picks: {} }, [])).toBeNull()
  })
})
