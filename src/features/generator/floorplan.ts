import { type Vec2 } from "../map/model/types"
import { type PropValues } from "../rooms/recipe"
import { rectPoints, type Rect } from "../rooms/shapes"
import { type Canvas } from "./canvas"
import { bareRoom } from "./dungeon"
import { type Rng } from "./rng"

/** Buildings of several rooms, wall to wall, drawn by hand as a few rectangles. */

export interface Unit extends Rect {
  /** Undefined: a passage, with a floor and nothing else. */
  recipe?: string
  props?: PropValues
  floor?: string
}

export interface Gap {
  at: Vec2
  item?: string
  width?: number
  clear?: number
}

export interface BuildingLook {
  wall: string
  /** For passages, and rooms that don't keep their recipe's floor. */
  floor: string
}

const onBorder = (r: Rect, p: Vec2) => {
  const inX = p.x >= r.x - 0.01 && p.x <= r.x + r.w + 0.01
  const inY = p.y >= r.y - 0.01 && p.y <= r.y + r.h + 0.01
  const edgeX = Math.abs(p.x - r.x) < 0.01 || Math.abs(p.x - r.x - r.w) < 0.01
  const edgeY = Math.abs(p.y - r.y) < 0.01 || Math.abs(p.y - r.y - r.h) < 0.01
  return inX && inY && (edgeX || edgeY)
}

/** Builds the units, with their doors and windows (`gaps`), each cut in every wall it's on. */
export function raise(c: Canvas, units: Unit[], gaps: Gap[], look: BuildingLook, rng: Rng): void {
  const hung = new Set<Gap>()
  // Rooms first: they hang their own doors, and passages the ones that are left.
  for (const u of [...units].sort((a, b) => Number(!a.recipe) - Number(!b.recipe))) {
    const openings = gaps
      .filter((g) => onBorder(u, g.at))
      .map((g) => {
        const item = hung.has(g) ? undefined : g.item
        hung.add(g)
        return { at: g.at, item, width: g.width ?? 1, clear: g.clear ?? 1.2 }
      })
    const outline = rectPoints(u)
    if (u.recipe && c.kit.recipe(u.recipe)) {
      c.room(u.recipe, outline, {
        seed: rng.int(1, 99999),
        props: u.props,
        openings,
        wall: look.wall,
        floor: u.floor,
      })
    } else bareRoom(c, outline, u.floor ?? look.floor, look.wall, openings)
    c.takeRect(u.x - 0.3, u.y - 0.3, u.w + 0.6, u.h + 0.6)
  }
}

/** A window every `every` tiles along a side of a room, clear of its doors. */
export function windows(
  a: Vec2,
  b: Vec2,
  item: string,
  every: number,
  gaps: readonly Gap[],
): Gap[] {
  const len = Math.hypot(b.x - a.x, b.y - a.y)
  const n = Math.max(1, Math.round(len / every))
  const out: Gap[] = []
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n
    const at = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }
    if (gaps.some((g) => Math.hypot(g.at.x - at.x, g.at.y - at.y) < 1.7)) continue
    out.push({ at, item, clear: 0 })
  }
  return out
}
