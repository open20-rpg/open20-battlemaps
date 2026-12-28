import { describe, expect, it } from "vitest"
import { awayFrom, distanceToLot, parcel, split } from "./lots"
import { Rng } from "./rng"

describe("lots", () => {
  it("cuts a length in pieces that fill it, a gap between them", () => {
    const pieces = split(60, 12, 2, new Rng(3))
    expect(pieces[0].at).toBe(0)
    pieces.slice(1).forEach((p, i) => {
      expect(p.at).toBeCloseTo(pieces[i].at + pieces[i].size + 2)
    })
    const last = pieces[pieces.length - 1]
    expect(last.at + last.size).toBeCloseTo(60)
  })

  it("cuts a field in plots that stay inside and apart", () => {
    const field = { x: 5, y: 3, w: 50, h: 24 }
    const plots = parcel(field, { w: 12, h: 9 }, 1.5, new Rng(8))
    expect(plots.length).toBeGreaterThan(5)
    for (const p of plots) {
      expect(p.x).toBeGreaterThanOrEqual(field.x)
      expect(p.x + p.w).toBeLessThanOrEqual(field.x + field.w + 1e-6)
      expect(p.y + p.h).toBeLessThanOrEqual(field.y + field.h + 1e-6)
      const over = plots.filter(
        (q) => q !== p && q.x < p.x + p.w && p.x < q.x + q.w && q.y < p.y + p.h && p.y < q.y + q.h,
      )
      expect(over).toEqual([])
    }
    expect(parcel({ ...field, h: 3 }, { w: 12, h: 9 }, 1, new Rng(8))).toEqual([])
  })

  it("measures from the sides of a lot, turned or not", () => {
    const lot = { at: { x: 10, y: 10 }, w: 8, h: 2, rot: 0 }
    expect(distanceToLot(lot, 12, 10.5)).toBe(0)
    expect(distanceToLot(lot, 17, 10)).toBeCloseTo(3)
    expect(distanceToLot({ ...lot, rot: 90 }, 10, 17)).toBeCloseTo(3)
    const clear = awayFrom([lot], 1, 2)
    expect(clear(10, 10)).toBe(0)
    expect(clear(30, 30)).toBe(1)
  })
})
