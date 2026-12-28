import { describe, expect, it } from "vitest"
import { lightGain, lightRgb, overbrightPasses } from "./lighting"

describe("lights", () => {
  it("counts intensity twice, like Dungeondraft", () => {
    expect(lightGain(1, 0.4, 1)).toBeCloseTo(0.4)
    expect(lightGain(1, 0.4, 0.5)).toBeCloseTo(0.1)
    expect(lightGain(1, 0.4, 2)).toBeCloseTo(1.6)
  })

  it("adds with no more than full alpha", () => {
    expect(lightGain(1, 1, 2)).toBe(2)
    expect(lightGain(0.5, 0.9, 3)).toBe(1.5)
  })

  it("brightens only as far as the lights can reach", () => {
    const white = lightRgb("#ffffff")
    expect(overbrightPasses(white, [])).toBe(0)
    expect(overbrightPasses(white, [{ intensity: 1 }])).toBe(1)
    expect(overbrightPasses(white, [{ intensity: 3 }])).toBe(2)
    expect(overbrightPasses(lightRgb("#000000"), [{ intensity: 1 }])).toBe(0)
    // However many overlap, the passes stop at MAX_LIGHT.
    expect(overbrightPasses(white, Array(50).fill({ intensity: 3 }))).toBe(3)
  })
})
