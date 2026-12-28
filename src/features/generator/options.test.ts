import { describe, expect, it } from "vitest"
import en from "../../locales/en/translation.json"
import es from "../../locales/es/translation.json"
import {
  SIZE,
  KIND_OPTIONS,
  MAP_KINDS,
  MAX_SIDE,
  MIN_SIDE,
  resolveOptions,
  valuesOf,
} from "./options"

const seeds = Array.from({ length: 40 }, (_, i) => i + 1)

describe("resolveOptions", () => {
  it("leaves nothing to chance, and always comes to the same", () => {
    for (const seed of seeds) {
      const o = resolveOptions({ kind: "random", seed, picks: {} })
      expect(MAP_KINDS).toContain(o.kind)
      expect(Object.keys(o.picks)).toEqual(KIND_OPTIONS[o.kind].map((s) => s.id))
      expect(resolveOptions({ kind: "random", seed, picks: {} })).toEqual(o)
    }
  })

  it("keeps what's picked without changing the rest", () => {
    const free = resolveOptions({ kind: "dungeon", seed: 7, picks: {} })
    const set = resolveOptions({ kind: "dungeon", seed: 7, picks: { theme: "tomb", size: "huge" } })
    expect(set.picks).toEqual({ ...free.picks, theme: "tomb", size: "huge" })
  })

  it("takes a size in every kind, and before one is picked", () => {
    for (const kind of MAP_KINDS) expect(KIND_OPTIONS[kind]).toContain(SIZE)
    for (const seed of seeds) {
      const o = resolveOptions({ kind: "random", seed, picks: { size: "small" } })
      expect(o.picks.size).toBe("small")
    }
  })

  it("lists amounts from less to more", () => {
    const spec = { id: "entrances", values: ["one", "one", "two"], only: ["none", "four"] }
    expect(valuesOf(spec)).toEqual(["none", "one", "two", "four"])
    expect(valuesOf(SIZE)).toEqual(["small", "medium", "large", "huge"])
  })

  it("ignores values it doesn't know", () => {
    const o = resolveOptions({ kind: "dungeon", seed: 7, picks: { theme: "nope" } })
    expect(o.picks).toEqual(resolveOptions({ kind: "dungeon", seed: 7, picks: {} }).picks)
  })

  it("keeps a size of its own within bounds", () => {
    const custom = { width: 3, height: 999 }
    const o = resolveOptions({ kind: "coast", seed: 1, picks: {}, custom })
    expect(o.custom).toEqual({ width: MIN_SIDE, height: MAX_SIDE })
  })
})

describe("the options' names", () => {
  it("are all there, in both languages", () => {
    for (const { generator } of [en, es]) {
      const options: Record<string, string> = generator.options
      const values: Record<string, Record<string, string>> = generator.values
      const kinds: Record<string, string> = generator.kinds
      for (const kind of MAP_KINDS) {
        expect(kinds[kind]).toBeTruthy()
        for (const spec of KIND_OPTIONS[kind]) {
          expect(options[spec.id]).toBeTruthy()
          for (const v of valuesOf(spec)) expect(values[spec.id][v], `${spec.id}.${v}`).toBeTruthy()
        }
      }
    }
  })
})
