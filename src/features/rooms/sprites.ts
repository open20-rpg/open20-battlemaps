import { type Vec2 } from "../map/model/types"
import {
  type CompanionSpec,
  type ItemSpec,
  type LightSpec,
  type OneOrMany,
  type PlaceRule,
} from "./recipe"
import { type Scope } from "./scope"
import { facing, turn, type Box } from "./shapes"

/** A texture's size and where its opaque pixels are, in tiles, from its top-left corner. */
export interface SpriteBox {
  w: number
  h: number
  /** The drawn part: tighter than the texture, which has room for soft edges. */
  x: number
  y: number
  bw: number
  bh: number
}
/** Measurement of an object by its name in the recipe; undefined when it doesn't exist. */
export type BoxOf = (name: string) => SpriteBox | undefined

export interface PlacedLight {
  range: number
  intensity: number
  color: string
  style?: string
  outdoor: boolean
}

/** One sprite of a set, in the set's frame (origin: the main item's center, facing down). */
export interface Part {
  key: string
  name: string
  /** Center of its drawn part. */
  at: Vec2
  rot: number
  scale: number
  flip: boolean
  size: { w: number; h: number }
  /** From the texture's center to its drawn part's center, unrotated and unflipped. */
  offset: Vec2
  color?: string
  layer: number
  shadow: boolean
  blockLight: boolean
  light?: PlacedLight & { at: Vec2 }
  loose: boolean
}

/** An item with whatever comes with it. */
export interface ItemSet {
  parts: Part[]
  main: Part
  /** Around everything that takes up floor. */
  bounds: { x0: number; y0: number; x1: number; y1: number }
}

export const asList = <T>(v: OneOrMany<T> | undefined): T[] =>
  v === undefined ? [] : Array.isArray(v) ? v : [v]

export const DEFAULT_LIGHT_COLOR = "#ffb45c"

function lightOf(
  spec: LightSpec | undefined,
  s: Scope,
  key: string,
): (PlacedLight & { at: Vec2 }) | undefined {
  if (!spec) return undefined
  return {
    range: s.pick(spec.range, 3, key, "range"),
    intensity: s.num(spec.intensity, 0.9),
    color: spec.color ?? DEFAULT_LIGHT_COLOR,
    style: spec.style,
    outdoor: spec.outdoor === true,
    at: spec.at ? { x: s.num(spec.at[0], 0), y: s.num(spec.at[1], 0) } : { x: 0, y: 0 },
  }
}

interface PartOptions {
  layer: number
  shadow: boolean
  loose: boolean
}

/** The sprite `spec` asks for, centered on its set's origin; null when there's none to draw. */
function partOf(
  spec: ItemSpec,
  s: Scope,
  boxOf: BoxOf,
  key: string,
  defaults: PartOptions,
): Part | null {
  const names = asList(spec.item)
  if (names.length === 0) return null
  const name = names[Math.floor(s.rand(key, "item") * names.length)]
  const box = boxOf(name)
  if (!box) return null
  const scale = s.pick(spec.scale, 1, key, "scale")
  const jitter = s.num(spec.jitter, 0)
  const flip = spec.flip === "random" ? s.rand(key, "flip") < 0.5 : spec.flip === true
  return {
    key,
    name,
    at: { x: 0, y: 0 },
    rot: s.pick(spec.turn, 0, key, "turn") + (s.rand(key, "jitter") * 2 - 1) * jitter,
    scale,
    flip,
    size: { w: box.bw * scale, h: box.bh * scale },
    offset: {
      x: (box.x + box.bw / 2 - box.w / 2) * scale,
      y: (box.y + box.bh / 2 - box.h / 2) * scale,
    },
    color: spec.color,
    layer: s.num(spec.layer, defaults.layer),
    shadow: spec.shadow ?? defaults.shadow,
    blockLight: spec.blockLight === true,
    light: lightOf(spec.light, s, key),
    loose: defaults.loose,
  }
}

/** Bounds of parts, each with its own turn, in the set's frame. */
function boundsOfParts(parts: readonly Part[]): ItemSet["bounds"] {
  const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity }
  for (const p of parts) {
    const a = (p.rot * Math.PI) / 180
    const c = Math.abs(Math.cos(a))
    const d = Math.abs(Math.sin(a))
    const hw = (p.size.w * c + p.size.h * d) / 2
    const hh = (p.size.w * d + p.size.h * c) / 2
    b.x0 = Math.min(b.x0, p.at.x - hw)
    b.x1 = Math.max(b.x1, p.at.x + hw)
    b.y0 = Math.min(b.y0, p.at.y - hh)
    b.y1 = Math.max(b.y1, p.at.y + hh)
  }
  return b
}

const OUTWARD = {
  front: { x: 0, y: 1 },
  back: { x: 0, y: -1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
}

/** Spots for the companions of `spec` around (or on top of) the main item. */
function companionSpots(
  spec: CompanionSpec,
  main: Part,
  sample: Part,
  s: Scope,
  key: string,
): { at: Vec2; rot: number }[] {
  const { w, h } = main.size
  const gap = s.num(spec.gap, 0)
  const fixed = spec.count === "fill" ? 0 : Math.round(s.num(spec.count, 1))
  if (spec.top !== undefined) {
    return topSpots(main, sample, s.num(spec.top, 0.15), fixed || 1, s, key)
  }
  if (spec.ring) {
    const pitch = sample.size.w + 0.2
    const n = fixed || Math.max(3, Math.floor((Math.PI * (Math.max(w, h) + sample.size.h)) / pitch))
    return Array.from({ length: n }, (_, i) => {
      const a = ((i + 0.5) / n) * 360
      const out = turn({ x: 0, y: -1 }, a)
      const r = Math.max(w, h) / 2 + gap + sample.size.h / 2
      return { at: { x: out.x * r, y: out.y * r }, rot: a }
    })
  }
  if (spec.side) {
    return asList(spec.side).flatMap((side) => {
      const out = OUTWARD[side]
      const along = side === "front" || side === "back" ? w : h
      const n = fixed || Math.max(1, Math.floor(along / (sample.size.w + 0.12)))
      const reach = (side === "front" || side === "back" ? h : w) / 2 + gap + sample.size.h / 2
      return Array.from({ length: n }, (_, i) => {
        const t = ((i + 0.5) / n - 0.5) * along
        return {
          at: { x: out.x * reach + Math.abs(out.y) * t, y: out.y * reach + Math.abs(out.x) * t },
          rot: facing({ x: -out.x, y: -out.y }),
        }
      })
    })
  }
  const at = spec.at ? { x: s.num(spec.at[0], 0), y: s.num(spec.at[1], 0) } : { x: 0, y: 0 }
  return [{ at, rot: 0 }]
}

/** Up to `n` spots on the main item's surface that don't pile up. */
function topSpots(main: Part, sample: Part, margin: number, n: number, s: Scope, key: string) {
  const reach = Math.max(sample.size.w, sample.size.h)
  const w = Math.max(0, main.size.w - reach - 2 * margin)
  const h = Math.max(0, main.size.h - reach - 2 * margin)
  const spots: { at: Vec2; rot: number }[] = []
  for (let k = 0; k < n * 12 && spots.length < n; k++) {
    const at = { x: (s.rand(key, "x", k) - 0.5) * w, y: (s.rand(key, "y", k) - 0.5) * h }
    if (spots.every((o) => Math.hypot(o.at.x - at.x, o.at.y - at.y) >= reach * 0.9)) {
      spots.push({ at, rot: 0 })
    }
  }
  return spots
}

/** Builds one instance (`key`) of a rule's item with its companions. */
export function buildSet(rule: PlaceRule, s: Scope, boxOf: BoxOf, key: string): ItemSet | null {
  const flat = rule.flat === true
  const main = partOf(rule, s, boxOf, key, {
    layer: flat ? -100 : 100,
    shadow: !flat,
    loose: false,
  })
  if (!main) return null
  // The set is turned as a whole: its companions go around the item as it stands.
  const { rot } = main
  main.rot = 0
  const parts = [main]
  rule.with?.forEach((spec, c) => {
    if (!s.test(spec.when)) return
    const base = `${key}.${c}`
    const defaults = { layer: main.layer, shadow: spec.top === undefined, loose: false }
    const sample = partOf(spec, s, boxOf, base, defaults)
    if (!sample) return
    companionSpots(spec, main, sample, s, base).forEach((spot, i) => {
      const id = `${base}-${i}`
      if (spec.chance !== undefined && s.rand(id, "chance") >= s.num(spec.chance, 1)) return
      const part = partOf(spec, s, boxOf, id, {
        ...defaults,
        loose: spec.loose === true || spec.top !== undefined,
      })
      if (part) parts.push({ ...part, at: spot.at, rot: spot.rot + part.rot })
    })
  })
  const turned = parts.map((p) => ({ ...p, at: turn(p.at, rot), rot: p.rot + rot }))
  return { parts: turned, main: turned[0], bounds: boundsOfParts(turned.filter((p) => !p.loose)) }
}

/** The floor a set takes with its origin at `at`, turned `rot`, grown by `pad`. */
export function setBox(set: ItemSet, at: Vec2, rot: number, pad = 0): Box {
  const { x0, y0, x1, y1 } = set.bounds
  const c = turn({ x: (x0 + x1) / 2, y: (y0 + y1) / 2 }, rot)
  return { x: at.x + c.x, y: at.y + c.y, w: x1 - x0 + 2 * pad, h: y1 - y0 + 2 * pad, rot }
}
