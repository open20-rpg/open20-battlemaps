/**
 * The little arithmetic language recipes write sizes, counts and conditions
 * in ("floor((w - 2) / 3)", "roof && w >= 8", "variant == 'noble'"). Parsed
 * by hand into closures instead of handed to `eval`: recipes come inside
 * packs, so their text must never run as code.
 */

export type ExprValue = number | string | boolean
export type ExprScope = (name: string) => ExprValue | undefined
type Compiled = (scope: ExprScope) => ExprValue

export class ExprError extends Error {}

const TOKEN = /\s*(?:(\d+\.?\d*|\.\d+)|([A-Za-z_]\w*)|'([^']*)'|(&&|\|\||[<>=!]=|[-+*/%()<>!?:,]))/y

interface Token {
  kind: "num" | "name" | "str" | "op"
  text: string
}

function tokenize(source: string): Token[] {
  const out: Token[] = []
  const text = source.trimEnd()
  TOKEN.lastIndex = 0
  while (TOKEN.lastIndex < text.length) {
    const at = TOKEN.lastIndex
    const m = TOKEN.exec(text)
    if (!m) throw new ExprError(`Unexpected "${text.slice(at).trim()}" in "${source}"`)
    if (m[1] !== undefined) out.push({ kind: "num", text: m[1] })
    else if (m[2] !== undefined) out.push({ kind: "name", text: m[2] })
    else if (m[3] !== undefined) out.push({ kind: "str", text: m[3] })
    else out.push({ kind: "op", text: m[4] })
  }
  return out
}

export const toNumber = (v: ExprValue): number =>
  typeof v === "number" ? v : typeof v === "boolean" ? Number(v) : Number(v) || 0

/** 0, "", "none" (a choice's "no" option) and false are false. */
export const toBool = (v: ExprValue): boolean =>
  typeof v === "string" ? v !== "" && v !== "none" : Boolean(v)

const FUNCTIONS: Record<string, (...args: number[]) => number> = {
  min: Math.min,
  max: Math.max,
  floor: Math.floor,
  ceil: Math.ceil,
  round: Math.round,
  abs: Math.abs,
  clamp: (v, lo, hi) => Math.min(hi, Math.max(lo, v)),
}

/** Binary operators by precedence, loosest first. */
const BINARY: Record<string, (a: ExprValue, b: ExprValue) => ExprValue>[] = [
  { "||": (a, b) => (toBool(a) ? a : b) },
  { "&&": (a, b) => (toBool(a) ? b : a) },
  { "==": (a, b) => a === b, "!=": (a, b) => a !== b },
  {
    "<": (a, b) => toNumber(a) < toNumber(b),
    "<=": (a, b) => toNumber(a) <= toNumber(b),
    ">": (a, b) => toNumber(a) > toNumber(b),
    ">=": (a, b) => toNumber(a) >= toNumber(b),
  },
  { "+": (a, b) => toNumber(a) + toNumber(b), "-": (a, b) => toNumber(a) - toNumber(b) },
  {
    "*": (a, b) => toNumber(a) * toNumber(b),
    "/": (a, b) => toNumber(a) / toNumber(b),
    "%": (a, b) => toNumber(a) % toNumber(b),
  },
]

function parse(source: string): Compiled {
  const tokens = tokenize(source)
  let i = 0
  const isOp = (text: string) => tokens[i]?.kind === "op" && tokens[i].text === text
  const expect = (text: string) => {
    if (!isOp(text)) throw new ExprError(`Expected "${text}" in "${source}"`)
    i++
  }
  const ternary = (): Compiled => {
    const test = binary(0)
    if (!isOp("?")) return test
    i++
    const yes = ternary()
    expect(":")
    const no = ternary()
    return (s) => (toBool(test(s)) ? yes(s) : no(s))
  }
  const binary = (level: number): Compiled => {
    if (level === BINARY.length) return unary()
    let left = binary(level + 1)
    for (let t = tokens[i]; t?.kind === "op" && t.text in BINARY[level]; t = tokens[i]) {
      const apply = BINARY[level][t.text]
      i++
      const a = left
      const b = binary(level + 1)
      left = (s) => apply(a(s), b(s))
    }
    return left
  }
  const unary = (): Compiled => {
    if (isOp("-")) {
      i++
      const v = unary()
      return (s) => -toNumber(v(s))
    }
    if (isOp("!")) {
      i++
      const v = unary()
      return (s) => !toBool(v(s))
    }
    return primary()
  }
  const primary = (): Compiled => {
    const t = tokens[i++]
    if (!t) throw new ExprError(`Unexpected end of "${source}"`)
    if (t.kind === "num") {
      const n = Number(t.text)
      return () => n
    }
    if (t.kind === "str") return () => t.text
    if (t.kind === "op") {
      if (t.text !== "(") throw new ExprError(`Unexpected "${t.text}" in "${source}"`)
      const inner = ternary()
      expect(")")
      return inner
    }
    if (isOp("(")) return call(t.text)
    if (t.text === "true") return () => true
    if (t.text === "false") return () => false
    return (s) => {
      const v = s(t.text)
      if (v === undefined) throw new ExprError(`Unknown name "${t.text}" in "${source}"`)
      return v
    }
  }
  const call = (name: string): Compiled => {
    const fn = Object.hasOwn(FUNCTIONS, name) ? FUNCTIONS[name] : undefined
    if (!fn) throw new ExprError(`Unknown function "${name}" in "${source}"`)
    expect("(")
    const args = [ternary()]
    while (isOp(",")) {
      i++
      args.push(ternary())
    }
    expect(")")
    return (s) => fn(...args.map((a) => toNumber(a(s))))
  }
  const root = ternary()
  if (i < tokens.length) throw new ExprError(`Unexpected "${tokens[i].text}" in "${source}"`)
  return root
}

/** Compiled expressions by source: a resize drag evaluates the same few hundred times a second. */
const cache = new Map<string, Compiled>()

export function evaluate(source: string, scope: ExprScope): ExprValue {
  let compiled = cache.get(source)
  if (!compiled) {
    compiled = parse(source)
    cache.set(source, compiled)
  }
  return compiled(scope)
}
