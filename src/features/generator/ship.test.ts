import { describe, expect, it } from "vitest"
import { pointInPolygon } from "../map/model/geometry"
import { outlineOf, seaAround } from "./ship"

const hulls = [outlineOf({ x: 10, y: 4, w: 24, h: 7 }), outlineOf({ x: 8, y: 14, w: 28, h: 8 })]

describe("ship", () => {
  it("has the sea all around the hulls, and none over their decks", () => {
    const sea = seaAround(44, 28, -8, hulls)
    const wet = (x: number, y: number) => sea.some((part) => pointInPolygon({ x, y }, part))
    for (const [x, y] of [
      [22, 7.5],
      [12, 7.5],
      [30, 18],
      [9.5, 18],
    ])
      expect(wet(x, y)).toBe(false)
    for (const [x, y] of [
      [2, 2],
      [22, 12.5],
      [2, 7.5],
      [42, 7.5],
      [3, 18],
      [40, 18],
      [22, 25],
    ])
      expect(wet(x, y)).toBe(true)
  })

  it("is all sea with no ship on it", () => {
    const [only, ...rest] = seaAround(20, 20, -8, [])
    expect(rest).toEqual([])
    expect(pointInPolygon({ x: 10, y: 10 }, only)).toBe(true)
  })

  it("points its bow right, or down when it's taller than wide", () => {
    const right = outlineOf({ x: 0, y: 0, w: 20, h: 6 })
    expect(Math.max(...right.map((p) => p.x))).toBeCloseTo(20)
    expect(right.filter((p) => p.x > 19.9)).toHaveLength(1)
    const down = outlineOf({ x: 0, y: 0, w: 6, h: 20 })
    expect(down.filter((p) => p.y > 19.9)).toHaveLength(1)
  })
})
