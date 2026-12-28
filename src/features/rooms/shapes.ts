import { pointInPolygon } from "../map/model/geometry"
import { type Vec2 } from "../map/model/types"
import { type Rand } from "./random"

/**
 * Plane geometry for laying a room out, in the room's own frame: tiles, x to
 * the right and y down as seen on screen, origin at the room's top-left
 * corner. Angles are clockwise degrees; an unrotated item faces down (+y).
 */

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

/** An oriented box: center, size and clockwise rotation. */
export interface Box extends Rect {
  /** Here `x`/`y` are the box's CENTER. */
  rot: number
}

/** `v` turned clockwise by `deg`. */
export function turn(v: Vec2, deg: number): Vec2 {
  const a = (deg * Math.PI) / 180
  const c = Math.cos(a)
  const s = Math.sin(a)
  return { x: v.x * c - v.y * s, y: v.x * s + v.y * c }
}

/** The rotation that makes an item face along `n`. */
export const facing = (n: Vec2): number => (Math.atan2(-n.x, n.y) * 180) / Math.PI

export function boxCorners(b: Box): Vec2[] {
  return [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([sx, sy]) => {
    const v = turn({ x: (sx * b.w) / 2, y: (sy * b.h) / 2 }, b.rot)
    return { x: b.x + v.x, y: b.y + v.y }
  })
}

export function rectOf(points: readonly Vec2[]): Rect {
  const xs = points.map((p) => p.x)
  const ys = points.map((p) => p.y)
  const x = Math.min(...xs)
  const y = Math.min(...ys)
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }
}

/** Overlap shallower than this doesn't count: items may touch. */
const TOUCH = 0.03

/** Whether two oriented boxes overlap (separating axis test). */
export function boxesOverlap(a: Box, b: Box): boolean {
  // Most pairs are nowhere near each other. (Math.hypot is many times slower, and this
  // runs millions of times in a big room.)
  const dx = a.x - b.x
  const dy = a.y - b.y
  const reach = (Math.sqrt(a.w * a.w + a.h * a.h) + Math.sqrt(b.w * b.w + b.h * b.h)) / 2
  if (dx * dx + dy * dy >= reach * reach) return false
  const ca = boxCorners(a)
  const cb = boxCorners(b)
  const axes = [a, b].flatMap((o) => [turn({ x: 1, y: 0 }, o.rot), turn({ x: 0, y: 1 }, o.rot)])
  return axes.every((axis) => {
    const span = (points: Vec2[]) => {
      const d = points.map((p) => p.x * axis.x + p.y * axis.y)
      return [Math.min(...d), Math.max(...d)]
    }
    const [a0, a1] = span(ca)
    const [b0, b1] = span(cb)
    return Math.min(a1, b1) - Math.max(a0, b0) > TOUCH
  })
}

export const rectPoints = (r: Rect): Vec2[] => [
  { x: r.x, y: r.y },
  { x: r.x + r.w, y: r.y },
  { x: r.x + r.w, y: r.y + r.h },
  { x: r.x, y: r.y + r.h },
]

/** A rectangle with its corners cut `c` tiles in. */
export function chamferPoints(r: Rect, c: number): Vec2[] {
  const k = Math.min(c, r.w / 2 - 0.1, r.h / 2 - 0.1)
  if (k <= 0) return rectPoints(r)
  const x1 = r.x + r.w
  const y1 = r.y + r.h
  return [
    { x: r.x + k, y: r.y },
    { x: x1 - k, y: r.y },
    { x: x1, y: r.y + k },
    { x: x1, y: y1 - k },
    { x: x1 - k, y: y1 },
    { x: r.x + k, y: y1 },
    { x: r.x, y: y1 - k },
    { x: r.x, y: r.y + k },
  ]
}

export function ellipsePoints(r: Rect, segments = 40): Vec2[] {
  return Array.from({ length: segments }, (_, i) => {
    const a = (i / segments) * 2 * Math.PI
    return {
      x: r.x + r.w / 2 + (Math.sin(a) * r.w) / 2,
      y: r.y + r.h / 2 - (Math.cos(a) * r.h) / 2,
    }
  })
}

/**
 * An irregular rounded outline inside `r` (caves, clearings, puddles of
 * ground): a superellipse whose radius wobbles smoothly by `roughness`.
 */
export function blobPoints(r: Rect, roughness: number, rand: Rand, segments = 36): Vec2[] {
  const waves = [2, 3, 5, 8].map((k, i) => ({
    k,
    phase: rand("blob", i) * 2 * Math.PI,
    amp: roughness / (1 + i * 0.7),
  }))
  return Array.from({ length: segments }, (_, i) => {
    const a = (i / segments) * 2 * Math.PI
    const wobble = waves.reduce((n, w) => n + (Math.sin(w.k * a + w.phase) * w.amp) / 2, 0)
    const s = Math.sin(a)
    const c = Math.cos(a)
    // Exponent 3: fuller than an ellipse, so the rectangle asked for is well used.
    const radius = (Math.abs(s) ** 3 + Math.abs(c) ** 3) ** (-1 / 3)
    const k = Math.min(1.06, 1 - roughness * 0.6 + wobble) * radius
    return { x: r.x + r.w / 2 + (s * k * r.w) / 2, y: r.y + r.h / 2 - (c * k * r.h) / 2 }
  })
}

/** Twice the signed area: positive for points going clockwise on screen. */
const winding = (points: readonly Vec2[]): number =>
  points.reduce((n, p, i) => {
    const q = points[(i + 1) % points.length]
    return n + p.x * q.y - q.x * p.y
  }, 0)

/** `points` going clockwise on screen, which is what the insets and sides below assume. */
export const clockwise = (points: Vec2[]): Vec2[] =>
  winding(points) < 0 ? [...points].reverse() : points

/** A clockwise polygon moved in by `by` tiles (out, when negative), mitered at its corners. */
export function insetPolygon(points: readonly Vec2[], by: number): Vec2[] {
  if (by === 0) return [...points]
  const n = points.length
  const normals = points.map((p, i) => {
    const q = points[(i + 1) % n]
    const len = Math.hypot(q.x - p.x, q.y - p.y) || 1
    return { x: -(q.y - p.y) / len, y: (q.x - p.x) / len }
  })
  return points.map((p, i) => {
    const a = normals[(i + n - 1) % n]
    const b = normals[i]
    // Miter: along the bisector, longer the sharper the corner (capped).
    const k = by / Math.max(0.35, 1 + a.x * b.x + a.y * b.y)
    return { x: p.x + (a.x + b.x) * k, y: p.y + (a.y + b.y) * k }
  })
}

export const inside = (points: readonly Vec2[], poly: readonly Vec2[]): boolean =>
  points.every((p) => pointInPolygon(p, poly))

export type SideName = "n" | "e" | "s" | "w"
export const SIDES: readonly SideName[] = ["n", "e", "s", "w"]

/** A stretch of outline things stand against, walked clockwise. */
export interface Side {
  name: SideName
  points: Vec2[]
  length: number
}

const lengthOf = (points: readonly Vec2[]) =>
  points.slice(1).reduce((n, p, i) => n + Math.hypot(p.x - points[i].x, p.y - points[i].y), 0)

/** Which way a clockwise edge faces, if it's straight enough to name. */
function edgeSide(a: Vec2, b: Vec2): SideName | null {
  const dx = b.x - a.x
  const dy = b.y - a.y
  if (Math.abs(dx) > 3 * Math.abs(dy)) return dx > 0 ? "n" : "s"
  if (Math.abs(dy) > 3 * Math.abs(dx)) return dy > 0 ? "e" : "w"
  return null
}

/** The sides of a straight-edged outline: its edges, by where they face. */
export function polygonSides(points: readonly Vec2[]): Side[] {
  return points.flatMap((a, i) => {
    const b = points[(i + 1) % points.length]
    const name = edgeSide(a, b)
    return name ? [{ name, points: [a, b], length: lengthOf([a, b]) }] : []
  })
}

/** The sides of a round outline: a quarter of it around each compass point. */
export function roundSides(points: readonly Vec2[]): Side[] {
  const n = points.length
  return SIDES.map((name, i) => {
    const from = Math.round((i / 4 - 1 / 8) * n)
    const arc = Array.from(
      { length: Math.round(n / 4) + 1 },
      (_, k) => points[(((from + k) % n) + n) % n],
    )
    return { name, points: arc, length: lengthOf(arc) }
  })
}

/** The point `s` tiles along a side. */
export function sidePoint(side: Side, s: number): Vec2 {
  let left = Math.min(side.length, Math.max(0, s))
  const last = side.points.length - 1
  for (let i = 0; i < last; i++) {
    const a = side.points[i]
    const b = side.points[i + 1]
    const len = Math.hypot(b.x - a.x, b.y - a.y)
    if (left <= len || i === last - 1) {
      const t = len > 0 ? Math.min(1, left / len) : 0
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }
    }
    left -= len
  }
  return side.points[0]
}

/** Inward unit normal around `s`, as something `width` wide leaning there sees it. */
export function sideNormal(side: Side, s: number, width: number): Vec2 {
  const half = Math.max(0.05, width / 2)
  const a = sidePoint(side, s - half)
  const b = sidePoint(side, s + half)
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1
  return { x: -(b.y - a.y) / len, y: (b.x - a.x) / len }
}
