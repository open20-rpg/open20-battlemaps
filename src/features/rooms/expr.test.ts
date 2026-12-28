import { describe, expect, it } from "vitest"
import { evaluate, ExprError, type ExprValue } from "./expr"

const scope: Record<string, ExprValue> = { w: 8, h: 5, roof: true, variant: "dark", none: "none" }
const run = (source: string) => evaluate(source, (name) => scope[name])

describe("recipe expressions", () => {
  it.each<[string, ExprValue]>([
    ["1 + 2 * 3", 7],
    ["(1 + 2) * 3", 9],
    ["10 - 3 - 2", 5],
    ["-w + 10", 2],
    ["floor((w - 1) / 2)", 3],
    ["clamp(w, 1, 6)", 6],
    ["min(w, h) % 3", 2],
    ["w >= 8 && h < 6", true],
    ["w > 8 || h == 5", true],
    ["!roof", false],
    ["variant == 'dark' ? 2 : 1", 2],
    ["roof ? w > 9 ? 1 : 2 : 3", 2],
    ["none && true", "none"],
  ])("%s", (source, value) => {
    expect(run(source)).toBe(value)
  })

  it.each(["1 +", "(w", "w h", "nope", "eval(1)", "constructor(1)", "w; h", "'open"])(
    "refuses %s",
    (source) => {
      expect(() => run(source)).toThrow(ExprError)
    },
  )
})
