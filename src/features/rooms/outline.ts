import { intersectPolygon } from "../map/model/clip"
import { pointInPolygon } from "../map/model/geometry"
import { type Vec2 } from "../map/model/types"
import { boxCorners, rectOf, SIDES, type Box, type Rect, type Side, type SideName } from "./shapes"

/**
 * Rooms of any outline. Recipes are written for a rectangle, so an outline is
 * given one to work with — the largest that fits in it, where the centerpiece
 * goes — while what stands against the walls follows the real ones.
 * Outlines are clockwise on screen, as everywhere in shapes.ts.
 */

const EPS = 1e-6

export const areaOf = (points: readonly Vec2[]): number =>
  Math.abs(
    points.reduce((n, p, i) => {
      const q = points[(i + 1) % points.length]
      return n + p.x * q.y - q.x * p.y
    }, 0),
  ) / 2

/** Whether the outline is just an upright rectangle. */
export function isRectangle(points: readonly Vec2[]): boolean {
  if (points.length !== 4) return false
  const r = rectOf(points)
  return Math.abs(areaOf(points) - r.w * r.h) < 1e-3
}

const cross = (a: Vec2, b: Vec2, c: Vec2) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)

const crosses = (a: Vec2, b: Vec2, c: Vec2, d: Vec2) =>
  cross(c, d, a) * cross(c, d, b) < -EPS && cross(a, b, c) * cross(a, b, d) < -EPS

/** Whether all of `box` is inside `poly`: in an L, its corners may be while its middle isn't. */
export function boxInside(box: Box, poly: readonly Vec2[]): boolean {
  const corners = boxCorners(box)
  if (!corners.every((p) => pointInPolygon(p, poly))) return false
  return poly.every((a, i) => {
    const b = poly[(i + 1) % poly.length]
    return !corners.some((c, k) => crosses(a, b, c, corners[(k + 1) % 4]))
  })
}

/** How finely (tiles) an outline is looked over for rectangles. */
const CELL = 0.5
/** Cells per axis at most: huge rooms are looked over more coarsely. */
const MAX_CELLS = 64
/** Outlines with more vertices than this are round: their vertices aren't walls' ends. */
const MANY_POINTS = 24

/** Grid lines through the outline: evenly spaced, and through its vertices. */
function gridLines(from: number, length: number, vertices: number[]): number[] {
  const n = Math.max(1, Math.min(MAX_CELLS, Math.round(length / CELL)))
  const even = Array.from({ length: n + 1 }, (_, i) => from + (i / n) * length)
  const all = vertices.length > MANY_POINTS ? even : [...even, ...vertices]
  return all.sort((a, b) => a - b).filter((v, i, list) => i === 0 || v - list[i - 1] > 1e-3)
}

interface Raster {
  xs: number[]
  ys: number[]
  /** Row by row, whether each cell counts. */
  cells: boolean[][]
}

function rasterOf(points: readonly Vec2[], counts: (cell: Rect) => boolean): Raster {
  const r = rectOf(points)
  const xs = gridLines(
    r.x,
    r.w,
    points.map((p) => p.x),
  )
  const ys = gridLines(
    r.y,
    r.h,
    points.map((p) => p.y),
  )
  const cells = ys
    .slice(1)
    .map((y1, j) =>
      xs.slice(1).map((x1, i) => counts({ x: xs[i], y: ys[j], w: x1 - xs[i], h: y1 - ys[j] })),
    )
  return { xs, ys, cells }
}

/**
 * The rectangle of counted cells that scores best, by growing one down from
 * every cell of every row while its columns stay full.
 */
function bestRect({ xs, ys, cells }: Raster, score: (r: Rect) => number): Rect | null {
  let best: { rect: Rect; score: number } | null = null
  /** For each column, the row its run of counted cells ending here began at. */
  const top = xs.slice(1).map(() => 0)
  cells.forEach((row, j) => {
    row.forEach((full, i) => {
      if (!full) top[i] = j + 1
    })
    for (let i = 0; i < row.length; i++) {
      let from = 0
      for (let k = i; k < row.length && top[k] <= j; k++) {
        from = Math.max(from, top[k])
        const rect = {
          x: xs[i],
          y: ys[from],
          w: xs[k + 1] - xs[i],
          h: ys[j + 1] - ys[from],
        }
        const value = score(rect)
        if (!best || value > best.score + EPS) best = { rect, score: value }
      }
    }
  })
  return (best as { rect: Rect } | null)?.rect ?? null
}

/** Area, preferring the squarer of two alike: a room's middle is where there's room both ways. */
const roominess = (r: Rect) => r.w * r.h * (Math.min(r.w, r.h) / Math.max(r.w, r.h)) ** 0.25

/** The largest upright rectangle inside an outline (its bounds, if it's too thin for any). */
export function mainRect(points: readonly Vec2[]): Rect {
  const raster = rasterOf(points, (c) =>
    boxInside({ x: c.x + c.w / 2, y: c.y + c.h / 2, w: c.w * 0.98, h: c.h * 0.98, rot: 0 }, points),
  )
  return bestRect(raster, roominess) ?? rectOf(points)
}

/** Rectangles a roof is made of at most: what's left after them is a sliver. */
const MAX_ROOFS = 6

/**
 * Rectangles that together cover an outline, the largest first: the gables a
 * roof over it is made of. They overlap where one wing runs into another.
 */
export function coverRects(points: readonly Vec2[]): Rect[] {
  const bounds = rectOf(points)
  const square = points.every((a, i) => {
    const b = points[(i + 1) % points.length]
    return Math.abs(a.x - b.x) < 0.05 || Math.abs(a.y - b.y) < 0.05
  })
  // Slanted and round walls: one roof over all of it, unless that covers a lot of nothing.
  if (!square && areaOf(points) > 0.7 * bounds.w * bounds.h) return [bounds]
  const probes = [
    [0.5, 0.5],
    [0.1, 0.1],
    [0.9, 0.1],
    [0.1, 0.9],
    [0.9, 0.9],
  ]
  const raster = rasterOf(points, (c) =>
    probes.some(([u, v]) => pointInPolygon({ x: c.x + u * c.w, y: c.y + v * c.h }, points)),
  )
  const covered = raster.cells.map((row) => row.map((full) => !full))
  const eachCell = (r: Rect, visit: (i: number, j: number, area: number) => void) => {
    raster.cells.forEach((row, j) => {
      if (raster.ys[j] < r.y - EPS || raster.ys[j + 1] > r.y + r.h + EPS) return
      row.forEach((_, i) => {
        if (raster.xs[i] < r.x - EPS || raster.xs[i + 1] > r.x + r.w + EPS) return
        visit(i, j, (raster.xs[i + 1] - raster.xs[i]) * (raster.ys[j + 1] - raster.ys[j]))
      })
    })
  }
  const out: Rect[] = []
  while (out.length < MAX_ROOFS) {
    // Only cells not covered yet make a rectangle worth it…
    const next = bestRect(
      { ...raster, cells: raster.cells.map((row, j) => row.map((_, i) => !covered[j][i])) },
      roominess,
    )
    if (!next || next.w * next.h < 0.5) break
    // …which then runs under the ones it meets, for the roofs to join.
    const wing = out.reduce((r, main) => runUnder(r, main), next)
    out.push(wing)
    eachCell(next, (i, j) => {
      covered[j][i] = true
    })
  }
  return out.length > 0 ? out : [bounds]
}

/** `wing` stretched to the middle of `main` when it ends against one of its sides. */
function runUnder(wing: Rect, main: Rect): Rect {
  const touches = (a: number, b: number) => Math.abs(a - b) < 0.05
  const within = (a: number, al: number, b: number, bl: number) =>
    a > b - 0.05 && a + al < b + bl + 0.05
  if (within(wing.y, wing.h, main.y, main.h)) {
    const mid = main.w / 2
    if (touches(wing.x, main.x + main.w)) return { ...wing, x: wing.x - mid, w: wing.w + mid }
    if (touches(wing.x + wing.w, main.x)) return { ...wing, w: wing.w + mid }
  }
  if (within(wing.x, wing.w, main.x, main.w)) {
    const mid = main.h / 2
    if (touches(wing.y, main.y + main.h)) return { ...wing, y: wing.y - mid, h: wing.h + mid }
    if (touches(wing.y + wing.h, main.y)) return { ...wing, h: wing.h + mid }
  }
  return wing
}

/** Which way an edge of a clockwise outline faces, whatever its slant. */
function facingSide(a: Vec2, b: Vec2): SideName {
  const dx = b.x - a.x
  const dy = b.y - a.y
  if (Math.abs(dx) >= Math.abs(dy) - EPS) return dx > 0 ? "n" : "s"
  return dy > 0 ? "e" : "w"
}

/** Edges that turn less than this (cosine) into the next are one curved wall. */
const CURVE = Math.cos((32 * Math.PI) / 180)

/**
 * Every wall of an outline by where it faces: slanted ones go with the
 * nearest compass point, and the pieces of a curve make a single side.
 */
export function outlineSides(points: readonly Vec2[]): Side[] {
  const edges = points
    .map((a, i) => ({ a, b: points[(i + 1) % points.length] }))
    .map((e) => ({ ...e, length: Math.hypot(e.b.x - e.a.x, e.b.y - e.a.y) }))
    .filter((e) => e.length > EPS)
    .map((e) => ({
      ...e,
      name: facingSide(e.a, e.b),
      dir: { x: (e.b.x - e.a.x) / e.length, y: (e.b.y - e.a.y) / e.length },
    }))
  const joins = (i: number) => {
    const p = edges[(i + edges.length - 1) % edges.length]
    const q = edges[i]
    return p.name === q.name && p.dir.x * q.dir.x + p.dir.y * q.dir.y > CURVE
  }
  // Start at the beginning of a wall, not halfway along one.
  const from = Math.max(
    0,
    edges.findIndex((_, i) => !joins(i)),
  )
  const sides: Side[] = []
  edges.forEach((_, k) => {
    const i = (from + k) % edges.length
    const e = edges[i]
    const last = sides.at(-1)
    if (k > 0 && last && joins(i)) {
      last.points.push(e.b)
      last.length += e.length
    } else sides.push({ name: e.name, points: [e.a, e.b], length: e.length })
  })
  // As a rectangle's: from the north, clockwise.
  return SIDES.flatMap((n) => sides.filter((s) => s.name === n))
}

export type CornerName = "nw" | "ne" | "se" | "sw"

/** The outline's corners something can be pushed into, the outermost of each name first. */
export function cornersOf(points: readonly Vec2[]): { name: CornerName; at: Vec2 }[] {
  const n = points.length
  const reach = (c: { name: CornerName; at: Vec2 }) =>
    (c.name.endsWith("e") ? c.at.x : -c.at.x) + (c.name.startsWith("s") ? c.at.y : -c.at.y)
  return points
    .flatMap((at, i) => {
      const p = points[(i + n - 1) % n]
      const q = points[(i + 1) % n]
      const la = Math.hypot(p.x - at.x, p.y - at.y)
      const lb = Math.hypot(q.x - at.x, q.y - at.y)
      if (la < 0.4 || lb < 0.4) return []
      const a = { x: (p.x - at.x) / la, y: (p.y - at.y) / la }
      const b = { x: (q.x - at.x) / lb, y: (q.y - at.y) / lb }
      const open = (Math.acos(Math.max(-1, Math.min(1, a.x * b.x + a.y * b.y))) * 180) / Math.PI
      // Turning left on a clockwise outline: a corner that sticks into the room.
      if (cross(p, at, q) <= 0 || open < 50 || open > 130) return []
      const [x, y] = [a.x + b.x, a.y + b.y]
      const name = `${y >= 0 ? "n" : "s"}${x >= 0 ? "w" : "e"}` as CornerName
      return [{ name, at }]
    })
    .sort((a, b) => reach(b) - reach(a))
}

/** How far from `p` along unit `dir` the outline is. */
export function reachFrom(p: Vec2, dir: Vec2, outline: readonly Vec2[]): number {
  let best = Infinity
  outline.forEach((a, i) => {
    const b = outline[(i + 1) % outline.length]
    const e = { x: b.x - a.x, y: b.y - a.y }
    const det = dir.x * e.y - dir.y * e.x
    if (Math.abs(det) < 1e-9) return
    const d = { x: a.x - p.x, y: a.y - p.y }
    const t = (d.x * e.y - d.y * e.x) / det
    const u = (d.x * dir.y - d.y * dir.x) / det
    if (t > -EPS && t < best && u > -EPS && u < 1 + EPS) best = Math.max(0, t)
  })
  return Number.isFinite(best) ? best : 0
}

/** The largest piece `points` shares with the outline, clockwise; null if they don't meet. */
export function clipTo(points: readonly Vec2[], outline: readonly Vec2[]): Vec2[] | null {
  const pieces = intersectPolygon(points, outline)
  if (pieces.length === 0) return null
  return pieces.reduce((a, b) => (areaOf(b) > areaOf(a) + EPS ? b : a))
}
