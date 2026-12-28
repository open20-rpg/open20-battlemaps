import { evaluate, toBool, toNumber, type ExprScope, type ExprValue } from "./expr"
import { type Rand } from "./random"
import { type Cond, type Num, type NumRange, type PropValues, type Recipe } from "./recipe"

/** Reads a recipe's values for one size and set of properties. */
export interface Scope {
  num: (v: Num | undefined, fallback: number) => number
  /** A number or a pick from a `[min, max]` range, told apart by `keys`. */
  pick: (v: NumRange | undefined, fallback: number, ...keys: (string | number)[]) => number
  test: (v: Cond | undefined, fallback?: boolean) => boolean
  /** `value` with every "$name" and choice by property inside it settled. */
  settle: <T>(value: T) => T
  rand: Rand
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v)

/** How deep names may refer to each other: past this they go in circles. */
const MAX_DEPTH = 12

export function createScope(
  recipe: Recipe,
  size: { w: number; h: number },
  props: PropValues,
  rand: Rand,
): Scope {
  const names = new Map<string, ExprValue>(Object.entries(props))
  names.set("w", size.w)
  names.set("h", size.h)
  names.set("area", size.w * size.h)
  const lookup: ExprScope = (name) => names.get(name)
  for (const [name, value] of Object.entries(recipe.let ?? {})) {
    names.set(name, typeof value === "string" ? evaluate(value, lookup) : value)
  }
  const vars = recipe.vars ?? {}

  const settle = (value: unknown, depth: number): unknown => {
    if (depth > MAX_DEPTH) return undefined
    if (typeof value === "string" && value.startsWith("$")) {
      return settle(vars[value.slice(1)], depth + 1)
    }
    if (Array.isArray(value)) return value.map((v) => settle(v, depth))
    if (!isObject(value)) return value
    // { by: "variant", cases: { … }, else: … }: whichever the property says.
    if (typeof value.by === "string" && isObject(value.cases)) {
      const chosen = value.cases[String(names.get(value.by))]
      return settle(chosen === undefined ? value.else : chosen, depth + 1)
    }
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, settle(v, depth)]))
  }

  const num = (v: Num | undefined, fallback: number): number =>
    v === undefined ? fallback : typeof v === "number" ? v : toNumber(evaluate(v, lookup))
  return {
    num,
    pick: (v, fallback, ...keys) => {
      if (!Array.isArray(v)) return num(v, fallback)
      const [a, b] = [num(v[0], 0), num(v[1], 0)]
      return a + (b - a) * rand(...keys)
    },
    test: (v, fallback = true) =>
      v === undefined ? fallback : typeof v === "boolean" ? v : toBool(evaluate(v, lookup)),
    settle: <T>(value: T) => settle(value, 0) as T,
    rand,
  }
}
