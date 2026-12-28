import { describe, expect, it } from "vitest"
import { matchTags } from "./matchTags"

const tags = [
  { tag: "Trees", label: "Árboles" },
  { tag: "Storage and Kitchen", label: "Almacén y cocina" },
]
const found = (query: string) => matchTags(tags, query).map((x) => x.tag)

describe("tag filter", () => {
  it("looks in the interface's language, whatever the accents and order", () => {
    expect(found("arbol")).toEqual(["Trees"])
    expect(found("cocina almacen")).toEqual(["Storage and Kitchen"])
  })

  it("looks in the pack's own names too", () => {
    expect(found("kitchen")).toEqual(["Storage and Kitchen"])
    expect(found("")).toHaveLength(2)
    expect(found("mesa")).toEqual([])
  })
})
