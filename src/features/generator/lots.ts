import { type Vec2 } from "../map/model/types"
import { type PropValues } from "../rooms/recipe"
import { type Rect } from "../rooms/shapes"
import { type Canvas, smooth } from "./canvas"
import { type Rng } from "./rng"

/** Buildings and fields put down one by one, each where there's room for it. */

/** A recipe that may be put somewhere, and how. */
export interface Plot {
  id: string
  size?: [number, number]
  /** One of these is picked. */
  props?: PropValues[]
  weight?: number
  /** Without its own ground, where that's a lawn and nothing else is green. */
  bare?: boolean
}

export interface Lot {
  at: Vec2
  w: number
  h: number
  rot: number
}

interface Placing {
  w?: number
  h?: number
  /** Which way its front looks: 0 down, 90 left, 180 up, 270 right. */
  rot?: number
  /** Ground kept free around it. */
  pad?: number
  props?: PropValues
}

/** Builds a plot there and takes its ground; null (and nothing done) if there's no room. */
export function settle(c: Canvas, plot: Plot, at: Vec2, rng: Rng, o: Placing = {}): Lot | null {
  const usual = c.recipeSize(plot.id)
  if (!usual) return null
  const w = o.w ?? plot.size?.[0] ?? usual.w
  const h = o.h ?? plot.size?.[1] ?? usual.h
  const rot = o.rot ?? 0
  const pad = o.pad ?? 0.6
  const box = { ...at, w: w + 2 * pad, h: h + 2 * pad, rot }
  if (!c.isFree(box)) return null
  c.building(
    plot.id,
    at,
    { w, h },
    {
      seed: rng.int(1, 99999),
      props: { ...(plot.props ? rng.pick(plot.props) : {}), ...o.props },
      rotation: rot,
      floor: plot.bare ? false : undefined,
    },
  )
  c.take(box)
  return { at, w, h, rot }
}

/** The plots the pack has a recipe for. */
export const known = <T extends { id: string }>(c: Canvas, plots: readonly T[]): T[] =>
  plots.filter((p) => c.recipeSize(p.id))

/** Of those, when roofs are on, the ones that have one. */
export const underRoof = (c: Canvas, plots: readonly Plot[], on: boolean): Plot[] =>
  known(c, plots).filter((p) => !on || c.hasProp(p.id, "roof"))

export const weightOf = (p: { weight?: number }): number => p.weight ?? 1

/** How far a spot is from a lot, 0 on it. */
export function distanceToLot(l: Lot, x: number, y: number): number {
  const a = (-l.rot * Math.PI) / 180
  const [dx, dy] = [x - l.at.x, y - l.at.y]
  const u = Math.abs(dx * Math.cos(a) - dy * Math.sin(a)) - l.w / 2
  const v = Math.abs(dx * Math.sin(a) + dy * Math.cos(a)) - l.h / 2
  return Math.hypot(Math.max(0, u), Math.max(0, v))
}

/** For what grows: 0 by the lots, 1 from `far` tiles on. */
export const awayFrom =
  (lots: readonly Lot[], near = 0.5, far = 3) =>
  (x: number, y: number): number =>
    lots.reduce((least, l) => Math.min(least, smooth(near, far, distanceToLot(l, x, y))), 1)

/** Cuts a rectangle in plots of about `size`, `gap` apart, none the same as the next. */
export function parcel(r: Rect, size: { w: number; h: number }, gap: number, rng: Rng): Rect[] {
  if (r.w < 5 || r.h < 5) return []
  const rows = split(r.h, size.h, gap, rng)
  return rows.flatMap((row) =>
    split(r.w, size.w, gap, rng).map((col) => ({
      x: r.x + col.at,
      y: r.y + row.at,
      w: col.size,
      h: row.size,
    })),
  )
}

/** Cuts a length in pieces of about `size`, `gap` apart, that fill it. */
export function split(
  length: number,
  size: number,
  gap: number,
  rng: Rng,
): { at: number; size: number }[] {
  const n = Math.max(1, Math.round((length + gap) / (size + gap)))
  const shares = Array.from({ length: n }, () => rng.range(0.82, 1.18))
  const sum = shares.reduce((a, b) => a + b, 0)
  const room = length - gap * (n - 1)
  let at = 0
  return shares.map((share) => {
    const piece = { at, size: (room * share) / sum }
    at += piece.size + gap
    return piece
  })
}

/** Scatters sprites over a rectangle, keeping off what's taken. */
export function strew(
  c: Canvas,
  names: readonly string[],
  r: Rect,
  tries: number,
  rng: Rng,
  pad = 0.15,
): void {
  for (let i = 0; i < tries; i++) {
    const at = { x: rng.range(r.x, r.x + r.w), y: rng.range(r.y, r.y + r.h) }
    c.stand(rng.pick(names), at, { rot: rng.pick([0, 90, 180, 270]) + rng.range(-8, 8) }, pad)
  }
}
