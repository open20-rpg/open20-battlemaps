import { describe, expect, it } from "vitest"
import { type Vec2 } from "../map/model/types"
import {
  areaOf,
  boxInside,
  clipTo,
  cornersOf,
  coverRects,
  isRectangle,
  mainRect,
  reachFrom,
} from "./outline"
import { rectPoints } from "./shapes"

const points = (...list: [number, number][]): Vec2[] => list.map(([x, y]) => ({ x, y }))
/** 8×8 without its lower right quarter. */
const L = points([0, 0], [8, 0], [8, 4], [4, 4], [4, 8], [0, 8])
const square = rectPoints({ x: 0, y: 0, w: 4, h: 4 })

describe("drawn outlines", () => {
  it("measures them and tells rectangles apart", () => {
    expect(areaOf(L)).toBeCloseTo(48)
    expect(isRectangle(square)).toBe(true)
    expect(isRectangle(L)).toBe(false)
  })

  it("finds the largest rectangle inside", () => {
    const r = mainRect(L)
    expect(r.w * r.h).toBeCloseTo(32)
  })

  it("covers every wing with rectangles", () => {
    const rects = coverRects(L)
    const covered = (p: Vec2) =>
      rects.some((r) => p.x >= r.x && p.y >= r.y && p.x <= r.x + r.w && p.y <= r.y + r.h)
    expect(points([1, 1], [7, 1], [1, 7]).every(covered)).toBe(true)
  })

  it("knows a box across a notch isn't inside, though its corners are", () => {
    const U = points([0, 0], [9, 0], [9, 6], [6, 6], [6, 2], [3, 2], [3, 6], [0, 6])
    expect(boxInside({ x: 4.5, y: 4, w: 8, h: 1, rot: 0 }, U)).toBe(false)
    expect(boxInside({ x: 1.5, y: 4, w: 2, h: 1, rot: 0 }, U)).toBe(true)
  })

  it("names its corners, several of a kind in an L", () => {
    const names = cornersOf(L).map((c) => c.name)
    expect(names.filter((n) => n === "se")).toHaveLength(2)
    expect(names).toContain("nw")
  })

  it("reaches for the wall ahead and clips to it", () => {
    expect(reachFrom({ x: 1, y: 6 }, { x: 1, y: 0 }, L)).toBeCloseTo(3)
    const clipped = clipTo(rectPoints({ x: 2, y: 2, w: 10, h: 1 }), square)
    expect(areaOf(clipped ?? [])).toBeCloseTo(2)
    expect(clipTo(rectPoints({ x: 9, y: 9, w: 1, h: 1 }), square)).toBeNull()
  })
})
