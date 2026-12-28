import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { readKinds } from "./kinds"

const file = (json: unknown, packId = "pk") => ({
  packId,
  name: "file",
  json: typeof json === "string" ? json : JSON.stringify(json),
  preview: null,
})
const cave = {
  format: 1,
  id: "cave",
  engine: "cavern",
  order: 2,
  name: { en: "Cave", es: "Cueva" },
  uses: ["common"],
  options: [{ id: "size", name: "Size", values: [{ id: "small", name: "Small" }] }],
  data: { own: 1, both: "cave" },
}
const common = { format: 1, id: "common", data: { shared: 2, both: "common" } }

describe("readKinds", () => {
  beforeEach(() => void vi.spyOn(console, "warn").mockImplementation(() => undefined))
  afterEach(() => vi.restoreAllMocks())

  it("gives each kind what it shares, under what's its own", () => {
    const [kind, ...rest] = readKinds([file(cave), file(common)], ["cavern"])
    expect(rest).toEqual([])
    expect(kind.key).toBe("pk|cave")
    expect(kind.kind.data).toEqual({ own: 1, both: "cave", shared: 2 })
  })

  it("shares nothing between packs", () => {
    const [kind] = readKinds([file(cave), file(common, "other")], ["cavern"])
    expect(kind.kind.data).toEqual(cave.data)
  })

  it("puts them in their order", () => {
    const first = { ...cave, id: "first", order: 1 }
    const kinds = readKinds([file(cave), file(first)], ["cavern"])
    expect(kinds.map((k) => k.kind.id)).toEqual(["first", "cave"])
  })

  it("leaves out what it can't make or read", () => {
    const sizeless = [{ id: "size", name: "Size", values: [] }]
    const bad = [
      { ...cave, engine: "volcano" },
      { ...cave, format: 2 },
      { ...cave, options: sizeless },
      { ...cave, name: 3 },
      "{ nope",
    ]
    expect(
      readKinds(
        bad.map((b) => file(b)),
        ["cavern"],
      ),
    ).toEqual([])
  })
})
