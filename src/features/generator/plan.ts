import { pointInPolygon } from "../map/model/geometry"
import { type Vec2 } from "../map/model/types"
import { rectOf, type Rect, type SideName } from "../rooms/shapes"
import { type Rng } from "./rng"

/**
 * Plans of rooms joined by doors and corridors, on whole tiles. A plan grows
 * from its entrance: each room is tried in many spots against those already
 * there, always door to door, and the best one stays. Nothing overlaps and
 * everything can be walked to, whatever the seed.
 */

export const LAYOUTS = [
  "scattered",
  "cross",
  "clustered",
  "linear",
  "branching",
  "continuous",
  "deadEnds",
  "ring",
] as const
export type PlanLayout = (typeof LAYOUTS)[number]

export type RoomShape = "rect" | "chamfer" | "round" | "ell" | "apse"
export type RoomRole = "entrance" | "common" | "treasure" | "boss"

/** A room to find a place for: its size facing down. */
export interface RoomWish {
  recipe: string
  w: number
  h: number
  shape: RoomShape
  role: RoomRole
}

export interface PlanRoom extends RoomWish, Rect {
  /** Clockwise degrees its front (down, in its recipe) is turned. */
  turn: number
  outline: Vec2[]
  parent: number
  depth: number
}

export interface PlanDoor {
  at: Vec2
  /** The wall it's in runs across (n, s) or down (e, w); it's this side of the first room. */
  side: SideName
  width: number
  /** The rooms it opens to (one when the other side is a corridor). */
  rooms: number[]
  kind: "door" | "arch" | "secret" | "entrance"
}

export interface PlanHall {
  rects: Rect[]
  /** A dead end's far end, where something may be found. */
  end?: { at: Vec2; side: SideName }
  stairs?: { rect: Rect; side: SideName; up: boolean }
}

export interface Plan {
  width: number
  height: number
  rooms: PlanRoom[]
  doors: PlanDoor[]
  halls: PlanHall[]
}

export interface PlanOptions {
  layout: PlanLayout
  /** Most tiles it may take, its margin of rock included. */
  max: { w: number; h: number }
  /** Take exactly that much, instead of just enough. */
  exact?: boolean
  margin: number
  stairs: "none" | "one" | "many"
  /** How likely two rooms next to each other are joined, besides the way in. */
  loops: number
  /** Only within here (in tiles). */
  within?: Vec2[]
}

const DIR: Record<SideName, Vec2> = {
  n: { x: 0, y: -1 },
  e: { x: 1, y: 0 },
  s: { x: 0, y: 1 },
  w: { x: -1, y: 0 },
}
const OPPOSITE: Record<SideName, SideName> = { n: "s", s: "n", e: "w", w: "e" }
const ACROSS: Record<SideName, SideName[]> = {
  n: ["e", "w"],
  s: ["e", "w"],
  e: ["n", "s"],
  w: ["n", "s"],
}
/** How much a room's front is turned to face each side. */
export const TURN: Record<SideName, number> = { s: 0, w: 90, n: 180, e: 270 }
const ALL_SIDES: readonly SideName[] = ["n", "e", "s", "w"]

const HALL = 1000
const ROW = 4096
const key = (x: number, y: number) => (y + 2000) * ROW + x + 2000

interface Style {
  /** How likely a room goes wall to wall with its parent. */
  touching: number
  gap: [number, number]
  bend: number
  /** How much taking little space matters. */
  compact: number
  /** Rock kept between rooms that aren't joined. */
  apart: number
  children: number
  loops: number
  stubs: number
}

const STYLES: Record<PlanLayout, Style> = {
  scattered: {
    touching: 0.3,
    gap: [2, 5],
    bend: 0.3,
    compact: 0.7,
    apart: 1,
    children: 3,
    loops: 0.4,
    stubs: 1,
  },
  cross: {
    touching: 0.25,
    gap: [2, 4],
    bend: 0,
    compact: 0.4,
    apart: 1,
    children: 4,
    loops: 0.1,
    stubs: 0,
  },
  clustered: {
    touching: 0.92,
    gap: [2, 3],
    bend: 0.05,
    compact: 1,
    apart: 0,
    children: 4,
    loops: 0.45,
    stubs: 0,
  },
  linear: {
    touching: 0.35,
    gap: [2, 5],
    bend: 0.35,
    compact: 0.6,
    apart: 1,
    children: 1,
    loops: 0,
    stubs: 0,
  },
  branching: {
    touching: 0.15,
    gap: [2, 5],
    bend: 0.35,
    compact: 0.6,
    apart: 1,
    children: 2,
    loops: 0,
    stubs: 0,
  },
  continuous: {
    touching: 0.55,
    gap: [2, 4],
    bend: 0.15,
    compact: 1,
    apart: 0,
    children: 3,
    loops: 1,
    stubs: 0,
  },
  deadEnds: {
    touching: 0.2,
    gap: [2, 5],
    bend: 0.4,
    compact: 0.7,
    apart: 1,
    children: 3,
    loops: 0.1,
    stubs: 6,
  },
  ring: {
    touching: 0.1,
    gap: [2, 3],
    bend: 0,
    compact: 0.8,
    apart: 1,
    children: 3,
    loops: 0.1,
    stubs: 0,
  },
}

/** A room's outline in its box, turned so that its back is away from `front`. */
export function outlineOf(shape: RoomShape, r: Rect, front: SideName, rng: Rng): Vec2[] {
  const { x, y, w, h } = r
  const [x1, y1] = [x + w, y + h]
  const square = [
    { x, y },
    { x: x1, y },
    { x: x1, y: y1 },
    { x, y: y1 },
  ]
  const least = Math.min(w, h)
  if (shape === "chamfer" && least >= 6) {
    const c = least >= 9 ? 2 : 1
    return [
      { x: x + c, y },
      { x: x1 - c, y },
      { x: x1, y: y + c },
      { x: x1, y: y1 - c },
      { x: x1 - c, y: y1 },
      { x: x + c, y: y1 },
      { x, y: y1 - c },
      { x, y: y + c },
    ]
  }
  if ((shape === "round" && least >= 7) || (shape === "apse" && least >= 6)) {
    const flat = (n: number) => (n % 2 === 0 ? 4 : 3)
    const rx = (w - flat(w)) / 2
    const ry = (h - flat(h)) / 2
    const back = OPPOSITE[front]
    const corners: { at: Vec2; from: number; sides: SideName[] }[] = [
      { at: { x: x + rx, y: y + ry }, from: 180, sides: ["w", "n"] },
      { at: { x: x1 - rx, y: y + ry }, from: 270, sides: ["n", "e"] },
      { at: { x: x1 - rx, y: y1 - ry }, from: 0, sides: ["e", "s"] },
      { at: { x: x + rx, y: y1 - ry }, from: 90, sides: ["s", "w"] },
    ]
    return corners.flatMap(({ at, from, sides }, i) => {
      if (shape === "apse" && !sides.includes(back)) return [square[i]]
      return Array.from({ length: 7 }, (_, k) => {
        const a = ((from + k * 15) * Math.PI) / 180
        return { x: at.x + Math.cos(a) * rx, y: at.y + Math.sin(a) * ry }
      })
    })
  }
  if (shape === "ell" && least >= 7) {
    const cx = Math.round(w * rng.range(0.35, 0.45))
    const cy = Math.round(h * rng.range(0.35, 0.45))
    const left = rng.chance(0.5)
    // The corner taken off is at the back, so the door has all of its wall.
    const cut = { n: left ? 3 : 2, e: left ? 0 : 3, s: left ? 0 : 1, w: left ? 1 : 2 }[front]
    const notch = [
      [
        { x, y: y + cy },
        { x: x + cx, y: y + cy },
        { x: x + cx, y },
      ],
      [
        { x: x1 - cx, y },
        { x: x1 - cx, y: y + cy },
        { x: x1, y: y + cy },
      ],
      [
        { x: x1, y: y1 - cy },
        { x: x1 - cx, y: y1 - cy },
        { x: x1 - cx, y: y1 },
      ],
      [
        { x: x + cx, y: y1 },
        { x: x + cx, y: y1 - cy },
        { x, y: y1 - cy },
      ],
    ][cut]
    return square.flatMap((p, i) => (i === cut ? notch : [p]))
  }
  return square
}

/** The straight stretch of wall an outline has on a side of its box, along it. */
export function flatOn(
  outline: readonly Vec2[],
  side: SideName,
): { from: number; to: number } | null {
  const r = rectOf(outline)
  const across = side === "n" || side === "s"
  const line = side === "n" ? r.y : side === "s" ? r.y + r.h : side === "w" ? r.x : r.x + r.w
  let best: { from: number; to: number } | null = null
  outline.forEach((a, i) => {
    const b = outline[(i + 1) % outline.length]
    const [da, db, pa, pb] = across ? [a.y, b.y, a.x, b.x] : [a.x, b.x, a.y, b.y]
    if (Math.abs(da - line) > 1e-6 || Math.abs(db - line) > 1e-6) return
    const from = Math.min(pa, pb)
    const to = Math.max(pa, pb)
    if (!best || to - from > best.to - best.from) best = { from, to }
  })
  return best
}

/** First tiles along a side a door `width` wide can take. */
function spotsOn(outline: readonly Vec2[], side: SideName, width: number): number[] {
  const flat = flatOn(outline, side)
  if (!flat) return []
  const r = rectOf(outline)
  const [lo, hi] = side === "n" || side === "s" ? [r.x, r.x + r.w] : [r.y, r.y + r.h]
  const margin = flat.from > lo + 0.01 || flat.to < hi - 0.01 ? 0.5 : 1
  const out: number[] = []
  for (let t = Math.ceil(flat.from + margin); t + width <= flat.to - margin + 1e-6; t++) out.push(t)
  return out
}

const cellsOf = (r: Rect): Vec2[] => {
  const out: Vec2[] = []
  for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) out.push({ x, y })
  return out
}

/** The tiles a strip `width` wide and `length` long takes, going `side` from a line. */
function strip(side: SideName, line: number, from: number, width: number, length: number): Rect {
  switch (side) {
    case "n":
      return { x: from, y: line - length, w: width, h: length }
    case "s":
      return { x: from, y: line, w: width, h: length }
    case "w":
      return { x: line - length, y: from, w: length, h: width }
    case "e":
      return { x: line, y: from, w: length, h: width }
  }
}

const lineOf = (r: Rect, side: SideName) =>
  side === "n" ? r.y : side === "s" ? r.y + r.h : side === "w" ? r.x : r.x + r.w

const doorAt = (side: SideName, line: number, from: number, width: number): Vec2 =>
  side === "n" || side === "s" ? { x: from + width / 2, y: line } : { x: line, y: from + width / 2 }

interface Spot {
  parent: number
  /** The corridor it starts from, instead of a room. */
  hall: number
  side: SideName
  entry: SideName
  outline: Vec2[]
  box: Rect
  width: number
  rects: Rect[]
  from: number
  line: number
  entryFrom: number
}

class Planner {
  readonly rooms: PlanRoom[] = []
  readonly doors: PlanDoor[] = []
  readonly halls: PlanHall[] = []
  /** What's in each tile: a room's index, or HALL + a corridor's. */
  readonly grid = new Map<number, number>()
  bounds: Rect = { x: 0, y: 0, w: 0, h: 0 }
  readonly style: Style

  constructor(
    readonly o: PlanOptions,
    readonly rng: Rng,
  ) {
    this.style = STYLES[o.layout]
  }

  at(x: number, y: number): number | undefined {
    return this.grid.get(key(x, y))
  }

  /** The bounds with `rects` in them, or null when that's more than there's room for. */
  grown(rects: readonly Rect[]): Rect | null {
    const all = this.bounds.w > 0 ? [this.bounds, ...rects] : rects
    const x = Math.min(...all.map((r) => r.x))
    const y = Math.min(...all.map((r) => r.y))
    const w = Math.max(...all.map((r) => r.x + r.w)) - x
    const h = Math.max(...all.map((r) => r.y + r.h)) - y
    const { max, margin, within } = this.o
    if (w > max.w - 2 * margin || h > max.h - 2 * margin) return null
    if (within && !rects.every((r) => cornersIn(r, within))) return null
    return { x, y, w, h }
  }

  roomFits(box: Rect, outline: readonly Vec2[], apart: number, joined: Set<number>): boolean {
    for (let y = box.y - apart; y < box.y + box.h + apart; y++) {
      for (let x = box.x - apart; x < box.x + box.w + apart; x++) {
        const id = this.at(x, y)
        if (id === undefined) continue
        const own = x >= box.x && y >= box.y && x < box.x + box.w && y < box.y + box.h
        if (own && covers(outline, x, y)) return false
        if (!own && !joined.has(id)) return false
      }
    }
    return true
  }

  hallFits(rects: readonly Rect[], joined: Set<number>): boolean {
    const own = new Set(rects.flatMap((r) => cellsOf(r).map((c) => key(c.x, c.y))))
    for (const r of rects) {
      for (const c of cellsOf(r)) {
        if (this.at(c.x, c.y) !== undefined) return false
        for (const s of ALL_SIDES) {
          const [x, y] = [c.x + DIR[s].x, c.y + DIR[s].y]
          const id = this.at(x, y)
          if (id === undefined || own.has(key(x, y)) || joined.has(id)) continue
          if (id >= HALL || this.style.apart > 0) return false
        }
      }
    }
    return true
  }

  mark(outline: readonly Vec2[], box: Rect, id: number): void {
    for (const c of cellsOf(box)) if (covers(outline, c.x, c.y)) this.grid.set(key(c.x, c.y), id)
  }

  addHall(hall: PlanHall): number {
    const id = this.halls.push(hall) - 1
    for (const r of hall.rects) for (const c of cellsOf(r)) this.grid.set(key(c.x, c.y), HALL + id)
    this.bounds = this.grown(hall.rects) ?? this.bounds
    return id
  }

  addRoom(wish: RoomWish, box: Rect, entry: SideName, outline: Vec2[], parent: number): number {
    const id = this.rooms.length
    const depth = parent < 0 ? 0 : this.rooms[parent].depth + 1
    this.rooms.push({ ...wish, ...box, turn: TURN[entry], outline, parent, depth })
    this.mark(outline, box, id)
    this.bounds = this.grown([box]) ?? this.bounds
    return id
  }

  /** Somewhere for `wish`, off one of `parents`, or null if this try found none. */
  tryRoom(wish: RoomWish, parents: readonly number[], halls: readonly number[], dir?: SideName) {
    const { rng, style } = this
    const width = wish.role === "treasure" ? rng.pick([1, 1, 2]) : rng.pick([1, 2, 2, 2])
    const fromHall = halls.length > 0 && rng.chance(parents.length === 0 ? 1 : 0.55)
    const parent = fromHall ? -1 : rng.pick(parents)
    const hall = fromHall ? rng.pick(halls) : -1
    const origin = fromHall ? rng.pick(this.halls[hall].rects) : this.rooms[parent]
    if (!origin) return null
    const side = dir ?? rng.pick(ALL_SIDES)
    const line = lineOf(origin, side)
    const spots = fromHall
      ? hallSpots(origin, side, width)
      : spotsOn(this.rooms[parent].outline, side, width)
    if (spots.length === 0) return null
    // Doors in the middle of a wall look planned; the odd one doesn't.
    const from = rng.chance(0.45) ? spots[spots.length >> 1] : rng.pick(spots)
    const rects: Rect[] = []
    let heading = side
    let [endLine, endFrom] = [line, from]
    if (!rng.chance(style.touching)) {
      const gap = rng.int(style.gap[0], style.gap[1])
      if (rng.chance(style.bend)) {
        const turned = rng.pick(ACROSS[side])
        const first = strip(side, line, from, width, gap + width)
        const corner = side === "n" || side === "w" ? line * 1 - gap - width : line + gap
        const across = lineOf(first, turned)
        const second = strip(turned, across, corner, width, rng.int(1, style.gap[1]))
        rects.push(first, second)
        heading = turned
        ;[endLine, endFrom] = [lineOf(second, turned), corner]
      } else {
        rects.push(strip(side, line, from, width, gap))
        endLine = lineOf(rects[0], side)
      }
    }
    const entry = OPPOSITE[heading]
    const upright = entry === "n" || entry === "s"
    const [w, h] = upright ? [wish.w, wish.h] : [wish.h, wish.w]
    const at0 = outlineOf(wish.shape, { x: 0, y: 0, w, h }, entry, rng)
    const own = spotsOn(at0, entry, width)
    if (own.length === 0) return null
    const important = wish.role === "boss" || wish.role === "treasure" || rng.chance(0.5)
    const entryAt = important ? own[own.length >> 1] : rng.pick(own)
    const box = upright
      ? { x: endFrom - entryAt, y: heading === "s" ? endLine : endLine - h, w, h }
      : { x: heading === "e" ? endLine : endLine - w, y: endFrom - entryAt, w, h }
    const outline = at0.map((p) => ({ x: p.x + box.x, y: p.y + box.y }))
    const joined = new Set([fromHall ? HALL + hall : parent])
    if (!this.roomFits(box, outline, style.apart, joined)) return null
    if (rects.length > 0) {
      if (!this.hallFits(rects, joined)) return null
      if (rects.some((r) => rectsMeet(r, box))) return null
    }
    const grown = this.grown([box, ...rects])
    if (!grown) return null
    const spot: Spot = {
      parent: fromHall ? this.nearestRoom(hall) : parent,
      hall,
      side,
      entry,
      outline,
      box,
      width,
      rects,
      from,
      line,
      entryFrom: endFrom,
    }
    return { spot, score: this.scoreOf(grown) + rng.range(0, 1 - style.compact * 0.7) }
  }

  /** A corridor's room, for how deep in something off that corridor is. */
  nearestRoom(hall: number): number {
    const door = this.doors.find((d) =>
      this.halls[hall].rects.some(
        (r) =>
          d.at.x >= r.x - 0.1 &&
          d.at.x <= r.x + r.w + 0.1 &&
          d.at.y >= r.y - 0.1 &&
          d.at.y <= r.y + r.h + 0.1,
      ),
    )
    return door?.rooms[0] ?? (this.rooms.length > 0 ? 0 : -1)
  }

  /** Better the less it takes and the closer to the shape of the map. */
  scoreOf(b: Rect): number {
    const { max } = this.o
    const area = (b.w * b.h) / (max.w * max.h)
    const aspect = Math.abs(Math.log(b.w / b.h / (max.w / max.h)))
    return -area * 3 - aspect * 0.35
  }

  place(wish: RoomWish, parents: readonly number[], halls: readonly number[], dir?: SideName) {
    let best: { spot: Spot; score: number } | null = null
    let found = 0
    for (let i = 0; i < 500 && found < 26; i++) {
      const at = this.tryRoom(wish, parents, halls, dir)
      if (!at) continue
      found++
      if (!best || at.score > best.score) best = at
    }
    return best ? this.settle(wish, best.spot) : -1
  }

  settle(wish: RoomWish, s: Spot): number {
    const id = this.addRoom(wish, s.box, s.entry, s.outline, s.parent)
    const secret = wish.role === "treasure" && s.width === 1 && this.rng.chance(0.35)
    if (s.rects.length > 0) {
      this.addHall({ rects: s.rects })
      if (s.hall < 0) {
        this.doors.push({
          at: doorAt(s.side, s.line, s.from, s.width),
          side: s.side,
          width: s.width,
          rooms: [s.parent],
          kind: this.rng.chance(0.65) ? "arch" : "door",
        })
      }
    }
    const direct = s.rects.length === 0 && s.hall < 0
    this.doors.push({
      at: doorAt(s.entry, lineOf(s.box, s.entry), s.entryFrom, s.width),
      side: s.entry,
      width: s.width,
      rooms: direct ? [id, s.parent] : [id],
      kind: secret ? "secret" : "door",
    })
    return id
  }

  /** Joins rooms that face each other with nothing between them. */
  addLoops(chance: number): void {
    for (let a = 0; a < this.rooms.length; a++) {
      for (let b = a + 1; b < this.rooms.length; b++) {
        const roles = [this.rooms[a].role, this.rooms[b].role]
        if (
          roles.includes("treasure") ||
          (roles.includes("boss") && this.o.layout !== "continuous")
        )
          continue
        if (this.doors.some((d) => d.rooms.includes(a) && d.rooms.includes(b))) continue
        if (this.rooms[a].parent === b || this.rooms[b].parent === a) continue
        if (!this.rng.chance(chance)) continue
        this.join(a, b)
      }
    }
  }

  join(a: number, b: number): void {
    const [ra, rb] = [this.rooms[a], this.rooms[b]]
    for (const side of ALL_SIDES) {
      const from = lineOf(ra, side)
      const to = lineOf(rb, OPPOSITE[side])
      const gap = side === "n" || side === "w" ? from - to : to - from
      if (gap !== 0 && (gap < 2 || gap > 7)) continue
      for (const width of this.rng.shuffle([1, 2])) {
        const theirs = new Set(spotsOn(rb.outline, OPPOSITE[side], width))
        const both = spotsOn(ra.outline, side, width).filter((t) => theirs.has(t))
        if (both.length === 0) continue
        const t = both[both.length >> 1]
        if (this.doors.some((d) => near(d, doorAt(side, from, t, width), 2.5))) continue
        if (gap === 0) {
          this.doors.push({
            at: doorAt(side, from, t, width),
            side,
            width,
            rooms: [a, b],
            kind: "door",
          })
          return
        }
        const rect = strip(side, from, t, width, gap)
        if (!this.hallFits([rect], new Set([a, b]))) continue
        this.addHall({ rects: [rect] })
        this.doors.push(
          { at: doorAt(side, from, t, width), side, width, rooms: [a], kind: "door" },
          {
            at: doorAt(OPPOSITE[side], to, t, width),
            side: OPPOSITE[side],
            width,
            rooms: [b],
            kind: "arch",
          },
        )
        return
      }
    }
  }

  /** A corridor that goes nowhere, `length` tiles off a room. */
  stub(rooms: readonly number[], length: number, width: number, last: Partial<PlanHall>): boolean {
    for (let i = 0; i < 120; i++) {
      const a = this.rng.pick(rooms)
      const side = this.rng.pick(ALL_SIDES)
      const spots = spotsOn(this.rooms[a].outline, side, width)
      if (spots.length === 0) continue
      const t = this.rng.chance(0.6) ? spots[spots.length >> 1] : this.rng.pick(spots)
      const line = lineOf(this.rooms[a], side)
      const at = doorAt(side, line, t, width)
      if (this.doors.some((d) => near(d, at, 2.5))) continue
      const rect = strip(side, line, t, width, length)
      // A tile of rock all around, so it's plain that it ends there.
      if (!this.hallFits([rect], new Set([a])) || !this.grown([rect])) continue
      if (!this.clearAhead(rect, side)) continue
      const end = doorAt(side, lineOf(rect, side), t, width)
      this.addHall({
        rects: [rect],
        end: { at: end, side },
        ...(last.stairs ? { stairs: { ...last.stairs, rect, side } } : {}),
      })
      this.doors.push({
        at,
        side,
        width,
        rooms: [a],
        kind: last.stairs ? "arch" : this.rng.chance(0.5) ? "arch" : "door",
      })
      return true
    }
    return false
  }

  clearAhead(r: Rect, side: SideName): boolean {
    const ahead = strip(
      side,
      lineOf(r, side),
      side === "n" || side === "s" ? r.x : r.y,
      side === "n" || side === "s" ? r.w : r.h,
      1,
    )
    return cellsOf(ahead).every((c) => this.at(c.x, c.y) === undefined)
  }

  /** A way out through the edge of the map from the first room; false when none is clear. */
  wayOut(width: number): boolean {
    const first = this.rooms[0]
    const { bounds } = this
    for (const side of this.rng.shuffle(ALL_SIDES)) {
      const line = lineOf(first, side)
      const edge = lineOf(bounds, side)
      const length = Math.abs(edge - line) + this.o.margin + 1
      for (const t of this.rng.shuffle(spotsOn(first.outline, side, width))) {
        const at = doorAt(side, line, t, width)
        if (this.doors.some((d) => near(d, at, 2.5))) continue
        const rect = strip(side, line, t, width, length)
        const inside = strip(side, line, t, width, Math.max(1, length - this.o.margin - 1))
        if (!this.hallFits([rect], new Set([0]))) continue
        this.halls.push({ rects: [rect] })
        for (const c of cellsOf(rect)) this.grid.set(key(c.x, c.y), HALL + this.halls.length - 1)
        if (length > this.o.margin + 1) this.bounds = this.grown([inside]) ?? this.bounds
        this.doors.push({ at, side, width, rooms: [0], kind: "entrance" })
        return true
      }
    }
    return false
  }
}

const near = (d: PlanDoor, at: Vec2, by: number) => Math.hypot(d.at.x - at.x, d.at.y - at.y) < by

const rectsMeet = (a: Rect, b: Rect) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

const cornersIn = (r: Rect, poly: readonly Vec2[]) =>
  [0.05, 0.5, 0.95].every((u) =>
    [0.05, 0.5, 0.95].every((v) => pointInPolygon({ x: r.x + u * r.w, y: r.y + v * r.h }, poly)),
  )

/** Whether any of a tile is inside an outline. */
const covers = (outline: readonly Vec2[], x: number, y: number) =>
  [0.2, 0.5, 0.8].some((u) =>
    [0.2, 0.5, 0.8].some((v) => pointInPolygon({ x: x + u, y: y + v }, outline)),
  )

/** Where another corridor or a room can leave a corridor: not from its very ends. */
function hallSpots(r: Rect, side: SideName, width: number): number[] {
  const across = side === "n" || side === "s"
  const [from, length] = across ? [r.x, r.w] : [r.y, r.h]
  const thick = across ? r.h : r.w
  // Only off its long sides.
  if (length <= thick) return []
  const out: number[] = []
  for (let t = from; t + width <= from + length; t++) out.push(t)
  return out
}

/** A plan with as many of the rooms wished for as there's room for; the first is the way in. */
export function makePlan(wishes: readonly RoomWish[], o: PlanOptions, rng: Rng): Plan {
  const p = new Planner(o, rng)
  const { layout } = o
  const start = o.within ? rectOf(o.within) : { x: 0, y: 0, w: 0, h: 0 }
  const main = wishes.filter((w) => w.role === "common")
  const last = wishes.filter((w) => w.role === "treasure" || w.role === "boss")
  const entrance = wishes.find((w) => w.role === "entrance") ?? wishes[0]
  if (!entrance) return framed(p, o)

  const ring = layout === "ring" && buildRing(p, start)
  let first = -1
  if (ring) first = p.place(entrance, [], [0])
  if (first < 0) {
    // The hub of a cross is its largest room; anywhere else, the way in.
    const hub = layout === "cross" ? [...main].sort((a, b) => b.w * b.h - a.w * a.h)[0] : undefined
    const wish = hub ?? entrance
    if (hub) main.splice(main.indexOf(hub), 1)
    const at = firstSpot(wish, start, o.within, rng)
    if (!at) return framed(p, o)
    const outline = outlineOf(wish.shape, at, "s", rng)
    p.addRoom(wish, at, "s", outline, -1)
    if (hub) {
      const way = p.place(entrance, [0], [], "s")
      if (way < 0) p.place(entrance, [0], [])
    }
  }

  const arms: SideName[] = ["n", "e", "w", "s"]
  const tips = new Map<SideName, number>(arms.map((a) => [a, 0]))
  if (layout === "cross" && p.rooms.length > 1) tips.set("s", 1)
  main.forEach((wish, i) => {
    if (layout === "cross") {
      const arm = arms[i % 4]
      const tip = tips.get(arm) ?? 0
      let id = p.place(wish, [tip], [], arm)
      if (id < 0) id = p.place(wish, [tip], [])
      if (id >= 0) tips.set(arm, id)
      return
    }
    const open = p.rooms.map((_, k) => k).filter((k) => childrenOf(p, k) < p.style.children)
    const ends = layout === "linear" ? [p.rooms.length - 1] : open.length > 0 ? open : [0]
    const halls = layout === "linear" ? [] : p.halls.map((_, k) => k)
    if (p.place(wish, ends, halls) < 0)
      p.place(
        wish,
        p.rooms.map((_, k) => k),
        halls,
      )
  })
  for (const wish of last) {
    const deep = p.rooms
      .map((r, k) => ({ k, depth: r.depth, role: r.role }))
      .filter((r) => r.role !== "treasure" && r.role !== "boss" && (r.k > 0 || p.rooms.length < 3))
      .sort((a, b) => b.depth - a.depth)
      .map((r) => r.k)
    const ends =
      layout === "linear"
        ? [p.rooms.length - 1]
        : wish.role === "boss"
          ? deep.slice(0, 3)
          : rng.shuffle(deep).slice(0, 5)
    if (p.place(wish, ends.length > 0 ? ends : [0], []) < 0) p.place(wish, deep, [])
  }

  p.addLoops(Math.min(1, p.style.loops * (o.loops * 2)))
  const all = p.rooms.map((_, k) => k)
  const plain = all.filter((k) => p.rooms[k].role === "common" || k === 0)
  for (let i = 0; i < p.style.stubs; i++) p.stub(plain, rng.int(2, 5), 1, {})
  const entranceRoom = Math.max(
    0,
    p.rooms.findIndex((r) => r.role === "entrance"),
  )
  const stairs = (up: boolean, rooms: number[]) =>
    p.stub(rooms, 3, 2, { stairs: { rect: { x: 0, y: 0, w: 0, h: 0 }, side: "n", up } })
  if (o.stairs === "none") {
    if (entranceRoom !== 0 || !p.wayOut(2)) p.wayOut(1)
  } else {
    stairs(true, [entranceRoom])
    const more = o.stairs === "many" ? 1 + Math.floor(p.rooms.length / 8) : 0
    const far = all.filter((k) => p.rooms[k].depth > 1)
    for (let i = 0; i < more; i++) stairs(false, far.length > 0 ? far : all)
  }
  return framed(p, o)
}

const childrenOf = (p: Planner, k: number) => p.rooms.filter((r) => r.parent === k).length

/** The least a room's side may be, in tiles. */
const SMALLEST = 4

/** Where the first room goes; in a cramped outline, as small as it takes. Null if there's no room at all. */
function firstSpot(wish: RoomWish, start: Rect, within: Vec2[] | undefined, rng: Rng): Rect | null {
  const box = { x: 0, y: 0, w: wish.w, h: wish.h }
  if (!within) return box
  for (let less = 0; Math.max(wish.w, wish.h) - less >= SMALLEST; less++) {
    const w = Math.max(SMALLEST, wish.w - less)
    const h = Math.max(SMALLEST, wish.h - less)
    for (let i = 0; i < 120; i++) {
      const x = Math.round(start.x + rng.next() * (start.w - w))
      const y = Math.round(start.y + rng.next() * (start.h - h))
      if (cornersIn({ x, y, w, h }, within)) return { x, y, w, h }
    }
  }
  return null
}

/** The corridor a ring's rooms are around (and inside of); false if an outline has no room for it. */
function buildRing(p: Planner, start: Rect): boolean {
  const { max, margin, within } = p.o
  const all = within ? start : { w: max.w - 2 * margin, h: max.h - 2 * margin }
  const w = Math.round(all.w * p.rng.range(0.42, 0.5))
  const h = Math.round(all.h * p.rng.range(0.38, 0.46))
  const x = Math.round(start.x + (start.w - w) / 2)
  const y = Math.round(start.y + (start.h - h) / 2)
  if (within && (Math.min(w, h) < 6 || !cornersIn({ x, y, w, h }, within))) return false
  p.addHall({
    rects: [
      { x, y, w, h: 2 },
      { x, y: y + h - 2, w, h: 2 },
      { x, y: y + 2, w: 2, h: h - 4 },
      { x: x + w - 2, y: y + 2, w: 2, h: h - 4 },
    ],
  })
  return true
}

/** The plan moved to its place on the map, with its margin of rock. */
function framed(p: Planner, o: PlanOptions): Plan {
  const b = p.bounds
  const width = o.exact || o.within ? o.max.w : b.w + 2 * o.margin
  const height = o.exact || o.within ? o.max.h : b.h + 2 * o.margin
  const d = o.within
    ? { x: 0, y: 0 }
    : { x: Math.floor((width - b.w) / 2) - b.x, y: Math.floor((height - b.h) / 2) - b.y }
  const move = <T extends Vec2>(v: T): T => ({ ...v, x: v.x + d.x, y: v.y + d.y })
  return {
    width,
    height,
    rooms: p.rooms.map((r) => ({ ...move(r), outline: r.outline.map(move) })),
    doors: p.doors.map((door) => ({ ...door, at: move(door.at) })),
    halls: p.halls.map((h) => ({
      rects: h.rects.map(move),
      end: h.end && { ...h.end, at: move(h.end.at) },
      stairs: h.stairs && { ...h.stairs, rect: move(h.stairs.rect) },
    })),
  }
}

/** The tiles taken by corridors, joined into as few lines of wall as possible. */
export function hallWalls(plan: Plan): Vec2[][] {
  const halls = new Set<number>()
  for (const hall of plan.halls)
    for (const r of hall.rects) for (const c of cellsOf(r)) halls.add(key(c.x, c.y))
  const inRoom = (x: number, y: number) =>
    plan.rooms.some(
      (r) => x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h && covers(r.outline, x, y),
    )
  /** Unit edges by the point they start at, with the corridor on their right. */
  const edges = new Map<string, Vec2[]>()
  const name = (p: Vec2) => `${p.x},${p.y}`
  const add = (a: Vec2, b: Vec2) => {
    const list = edges.get(name(a))
    if (list) list.push(b)
    else edges.set(name(a), [b])
  }
  const cells = plan.halls.flatMap((h) => h.rects.flatMap(cellsOf))
  const seen = new Set<number>()
  for (const { x, y } of cells) {
    if (seen.has(key(x, y))) continue
    seen.add(key(x, y))
    const open = (dx: number, dy: number) =>
      halls.has(key(x + dx, y + dy)) || inRoom(x + dx, y + dy)
    if (!open(0, -1)) add({ x, y }, { x: x + 1, y })
    if (!open(1, 0)) add({ x: x + 1, y }, { x: x + 1, y: y + 1 })
    if (!open(0, 1)) add({ x: x + 1, y: y + 1 }, { x, y: y + 1 })
    if (!open(-1, 0)) add({ x, y: y + 1 }, { x, y })
  }
  const ends = new Set([...edges.values()].flat().map(name))
  const starts = [...edges.keys()].filter((k) => !ends.has(k))
  const lines: Vec2[][] = []
  const walk = (from: string) => {
    const [x, y] = from.split(",").map(Number)
    const line: Vec2[] = [{ x, y }]
    for (;;) {
      const here = line[line.length - 1]
      const next = edges.get(name(here))?.shift()
      if (!next) break
      const before = line[line.length - 2]
      const straight =
        before &&
        (before.x === here.x) === (here.x === next.x) &&
        (before.y === here.y) === (here.y === next.y)
      if (straight) line[line.length - 1] = next
      else line.push(next)
    }
    if (line.length > 1) lines.push(line)
  }
  for (const s of starts) while ((edges.get(s)?.length ?? 0) > 0) walk(s)
  for (const s of edges.keys()) while ((edges.get(s)?.length ?? 0) > 0) walk(s)
  return lines
}
