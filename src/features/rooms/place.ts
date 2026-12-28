import { type Vec2 } from "../map/model/types"
import { areaOf, boxInside, cornersOf, type CornerName } from "./outline"
import { type PlaceRule } from "./recipe"
import { type Scope } from "./scope"
import {
  boxCorners,
  boxesOverlap,
  facing,
  insetPolygon,
  rectOf,
  SIDES,
  sideNormal,
  sidePoint,
  turn,
  type Box,
  type Rect,
  type Side,
  type SideName,
} from "./shapes"
import { asList, buildSet, setBox, type BoxOf, type ItemSet } from "./sprites"

/** A part of the room things are placed in. */
export interface Zone {
  /** Clockwise outline, on the walls' lines. */
  outline: Vec2[]
  sides: Side[]
  /** How far inside the outline the walls' faces are (0: no walls). */
  inset: number
  /** The part of it a recipe's centerpieces and rows go in; all of it, unless its outline is odd. */
  main: Rect
  /** Its outline isn't the recipe's but drawn: its corners are wherever they are. */
  free?: boolean
}

export interface Placed {
  set: ItemSet
  at: Vec2
  rot: number
}

/** Floor already spoken for. */
export interface Blocker {
  box: Box
  /**
   * solid: something stands there. clear: must stay free (in front of a door
   * or a drawer), though two clear areas may share it. window: only tall
   * things mind.
   */
  kind: "solid" | "clear" | "window"
  /** The floor by a door the room was given: not even what a recipe puts at a set spot takes it. */
  door?: boolean
  /** Whose it is: what's placed near it on purpose may use the room it keeps around. */
  of?: ItemSet
}

/** Everything the placing rules share while a room is being furnished. */
export interface Floor {
  zones: Map<string, Zone>
  blockers: Blocker[]
  placed: Map<string, Placed[]>
}

/** How far apart (tiles) the spots tried along a wall are. */
const STEP = 0.25
/** How deep into a round room a wide item may have to stand to clear the wall. */
const MAX_PUSH = 1.5
const MAX_ITEMS = 120

interface Attempt {
  rule: PlaceRule
  set: ItemSet
  zone: Zone
  pad: number
  front: number
  /** What it's being placed by, if anything. */
  host?: ItemSet
  /** What was in the way at the last spot tried. */
  blockedBy?: Blocker
}

const isSolid = (rule: PlaceRule) => rule.solid ?? rule.flat !== true

/** What an item standing at `at` takes: its box, and the free area in front of it. */
function footprint(a: Attempt, at: Vec2, rot: number): { body: Box; front: Box | null } {
  const body = setBox(a.set, at, rot, a.pad)
  if (a.front <= 0) return { body, front: null }
  const { x0, x1, y1 } = a.set.bounds
  const c = turn({ x: (x0 + x1) / 2, y: y1 + a.front / 2 }, rot)
  return { body, front: { x: at.x + c.x, y: at.y + c.y, w: (x1 - x0) * 0.9, h: a.front, rot } }
}

/** Where things may be, by zone. */
const usable = new WeakMap<Zone, Vec2[]>()

function contains(zone: Zone, box: Box): boolean {
  let area = usable.get(zone)
  if (!area) {
    // Some tolerance: things against a wall touch its face, and cobwebs tuck under it.
    area = insetPolygon(zone.outline, zone.inset - 0.06)
    usable.set(zone, area)
  }
  return boxInside(box, area)
}

/**
 * Whether a set stands within its zone. What comes with an item may stick out
 * of it, as stools do from behind a bar, but never out of the room.
 */
function within(floor: Floor, a: Attempt, at: Vec2, rot: number): boolean {
  const whole = setBox(a.set, at, rot)
  // A zone is a rectangle that a round or drawn room may cut across.
  const bounds = floor.zones.get("bounds")
  if (bounds && !contains(bounds, whole)) return false
  if (contains(a.zone, whole)) return true
  const room = floor.zones.get("room")
  if (!room || room === a.zone || a.set.parts.length === 1) return false
  const { size, rot: own } = a.set.main
  return contains(a.zone, { ...at, ...size, rot: rot + own }) && contains(room, whole)
}

function fits(floor: Floor, a: Attempt, at: Vec2, rot: number): boolean {
  if (!isSolid(a.rule)) return within(floor, a, at, rot)
  const { body, front } = footprint(a, at, rot)
  // What's in the way is quicker to tell than being inside the walls, so it goes first.
  const blocks = ({ box, kind, of }: Blocker) => {
    if (of && of === a.host) return false
    if (kind === "window" && a.rule.tall !== true) return false
    if (boxesOverlap(body, box)) return true
    return !!front && kind === "solid" && boxesOverlap(front, box)
  }
  // The next spot tried is usually a step away, behind the same thing.
  if (a.blockedBy && blocks(a.blockedBy)) return false
  a.blockedBy = floor.blockers.find(blocks)
  if (a.blockedBy || !within(floor, a, at, rot)) return false
  return !front || contains(floor.zones.get("room") ?? a.zone, front)
}

function put(floor: Floor, a: Attempt, at: Vec2, rot: number): Placed {
  if (isSolid(a.rule)) {
    const { body, front } = footprint(a, at, rot)
    floor.blockers.push({ box: body, kind: "solid", of: a.set })
    if (front) floor.blockers.push({ box: front, kind: "clear", of: a.set })
  }
  return { set: a.set, at, rot }
}

/** Where a set stands with its back `gap` from the wall, centered on `s` along the side. */
function againstWall(a: Attempt, side: Side, s: number, gap: number): { at: Vec2; rot: number } {
  const { x0, x1, y0 } = a.set.bounds
  const n = sideNormal(side, s, x1 - x0)
  const rot = facing(n)
  const p = sidePoint(side, s)
  const along = turn({ x: -(x0 + x1) / 2, y: 0 }, rot)
  const depth = a.zone.inset + gap - y0
  return { at: { x: p.x + along.x + n.x * depth, y: p.y + along.y + n.y * depth }, rot }
}

/** The free spot against `side` nearest to `wanted` (tiles along it), or null. */
function wallSpot(floor: Floor, a: Attempt, side: Side, wanted: number, gap: number) {
  const half = (a.set.bounds.x1 - a.set.bounds.x0) / 2
  const straight = side.points.length === 2
  const lo = half + (straight ? a.zone.inset : 0)
  const hi = side.length - lo
  if (hi < lo - 0.05) return null
  const start = Math.min(hi, Math.max(lo, wanted))
  for (let d = 0; start - d >= lo - 1e-6 || start + d <= hi + 1e-6; d += STEP) {
    for (const s of d === 0 ? [start] : [start - d, start + d]) {
      if (s < lo - 1e-6 || s > hi + 1e-6) continue
      for (let push = 0; push <= (straight ? 0 : MAX_PUSH); push += 0.1) {
        const spot = againstWall(a, side, s, gap + push)
        if (fits(floor, a, spot.at, spot.rot)) return spot
        // Blocked by something rather than by the curve: deeper won't help.
        if (within(floor, a, spot.at, spot.rot)) break
      }
    }
  }
  return null
}

const sidesOf = (zone: Zone, spec: PlaceRule["side"]): Side[] => {
  const names: readonly SideName[] = spec === undefined || spec === "any" ? SIDES : asList(spec)
  return names.flatMap((n) => zone.sides.filter((s) => s.name === n))
}

/** Sides are walked clockwise, but "start" is always their left or top end. */
const reversed = (side: Side) => side.name === "s" || side.name === "w"

type Builder = (i: number) => Attempt | null

/** One of a rule's items, to know how much room they take: the first that chance lets through. */
function sampleOf(make: Builder): Attempt | null {
  for (let i = 0; i < 40; i++) {
    const a = make(i)
    if (a) return a
  }
  return null
}

function placeOnWalls(
  floor: Floor,
  zone: Zone,
  rule: PlaceRule,
  s: Scope,
  make: Builder,
  id: string,
) {
  const sides = sidesOf(zone, rule.side)
  const gap = s.num(rule.gap, 0)
  const out: Placed[] = []
  const tryAt = (a: Attempt, side: Side, wanted: number) => {
    const spot = wallSpot(floor, a, side, wanted, gap)
    if (spot) out.push(put(floor, a, spot.at, spot.rot))
    return !!spot
  }
  if (rule.count === "fill") {
    const space = s.num(rule.pad, 0) * 2 + 0.1
    // Counts the ones chance leaves out too: each place along the wall has its own.
    let made = 0
    for (const side of sides) {
      const first = sampleOf(make)
      if (!first) return out
      const w = first.set.bounds.x1 - first.set.bounds.x0
      const usable = side.length - 2 * zone.inset
      const n = Math.min(MAX_ITEMS, Math.floor((usable + space) / (w + space)))
      for (let i = 0; i < n; i++) {
        const a = make(made++)
        const wanted = zone.inset + ((i + 0.5) / n) * usable
        if (a) tryAt(a, side, wanted)
      }
    }
    return out
  }
  const n = Math.min(MAX_ITEMS, Math.round(s.num(rule.count, 1)))
  const align = rule.align ?? (sides.length === 1 ? "center" : "random")
  const total = sides.reduce((t, side) => t + side.length, 0)
  /** The narrowest that found no room along any wall: wider ones won't either. */
  let full = Infinity
  for (let i = 0; i < n; i++) {
    const a = make(i)
    if (!a) continue
    if (align === "random") {
      const width = a.set.bounds.x1 - a.set.bounds.x0
      if (width >= full) continue
      // Spread around the walls from a random start, then wherever there's room.
      let at = ((s.rand(id, "wall") + i / n) % 1) * total
      let k = sides.findIndex((side) => {
        if (at <= side.length) return true
        at -= side.length
        return false
      })
      k = Math.max(0, k)
      const order = sides.map((_, j) => sides[(k + j) % sides.length])
      if (!order.some((side, j) => tryAt(a, side, j === 0 ? at : side.length / 2))) full = width
      continue
    }
    for (const side of sides) {
      const t =
        align === "spread"
          ? (i + 0.5) / n
          : align === "start"
            ? 0
            : align === "end"
              ? 1
              : align === "center"
                ? 0.5
                : s.num(align, 0.5)
      if (tryAt(a, side, (reversed(side) ? 1 - t : t) * side.length)) break
    }
  }
  return out
}

const CORNERS: readonly CornerName[] = ["nw", "ne", "se", "sw"]

/** The corners of a zone by name: a drawn outline's own ones, or those of its box. */
function zoneCorners(zone: Zone): { name: CornerName; at: Vec2 }[] {
  const box = rectOf(zone.outline)
  const ofBox = CORNERS.map((name) => ({
    name,
    at: {
      x: name.endsWith("w") ? box.x : box.x + box.w,
      y: name.startsWith("n") ? box.y : box.y + box.h,
    },
  }))
  if (!zone.free) return ofBox
  const own = cornersOf(zone.outline)
  // Where the outline has none that way (it's round there), its box's: pushed in till it fits.
  return CORNERS.flatMap((name) => {
    const named = own.filter((c) => c.name === name)
    return named.length > 0 ? named : ofBox.filter((c) => c.name === name)
  })
}

function placeInCorners(
  floor: Floor,
  zone: Zone,
  rule: PlaceRule,
  s: Scope,
  make: Builder,
  id: string,
) {
  const corners = zoneCorners(zone)
  const all = rule.corner === undefined || rule.corner === "any"
  const names = all ? [...CORNERS] : asList(rule.corner as CornerName)
  // "any": start from a random one. Each name's outermost corner comes before second ones.
  const from = all ? Math.floor(s.rand(id, "corner") * names.length) : 0
  const queues = names.map((_, k) => {
    const name = names[(from + k) % names.length]
    return corners.filter((c) => c.name === name)
  })
  const order = Array.from({ length: Math.max(0, ...queues.map((q) => q.length)) }, (_, i) =>
    queues.flatMap((q) => q.slice(i, i + 1)),
  ).flat()
  const n = Math.round(
    s.num(rule.count === "fill" ? undefined : rule.count, all ? 1 : names.length),
  )
  const gap = s.num(rule.gap, 0) + zone.inset
  const out: Placed[] = []
  for (let k = 0; k < order.length && out.length < n; k++) {
    const corner = order[k]
    const a = make(k)
    if (!a) continue
    const top = corner.name.startsWith("n")
    const left = corner.name.endsWith("w")
    // A corner piece turns with its corner; the rest stand against the n or s wall.
    const rot = rule.face === "in" ? CORNERS.indexOf(corner.name) * 90 : top ? 0 : 180
    const b = setBox(a.set, { x: 0, y: 0 }, rot)
    const flat = rectOf(boxCorners(b))
    const at = {
      x: left ? corner.at.x + gap - flat.x : corner.at.x - gap - flat.x - flat.w,
      y: top ? corner.at.y + gap - flat.y : corner.at.y - gap - flat.y - flat.h,
    }
    // Cut or round corners push it in; something in the way, along either wall.
    // A corner piece (a cobweb) spans two walls, so it only goes where they meet.
    const steps = rule.face === "in" ? 1 : 9
    const tries = Array.from({ length: steps }, (_, i) => i * STEP * 0.8).flatMap((d) => [
      { x: d, y: d },
      { x: d, y: 0 },
      { x: 0, y: d },
    ])
    const spot = tries
      .map((d) => ({ x: at.x + (left ? d.x : -d.x), y: at.y + (top ? d.y : -d.y) }))
      .find((p) => fits(floor, a, p, rot))
    if (spot) out.push(put(floor, a, spot, rot))
  }
  return out
}

/** Centers of `n` cells of `size` in a run of `length`, split in two by an aisle if there's one. */
function cellCenters(
  from: number,
  length: number,
  size: number,
  most: number,
  aisle: number,
  pack: boolean,
): number[] {
  const runs: [number, number][] =
    aisle > 0
      ? [
          [from, (length - aisle) / 2],
          [from + (length + aisle) / 2, (length - aisle) / 2],
        ]
      : [[from, length]]
  const cap = aisle > 0 ? Math.ceil(most / 2) : most
  return runs.flatMap(([start, len], r) => {
    const n = Math.min(cap, Math.floor((len + 1e-6) / size))
    // Packed runs hug the aisle, or the middle when there's none.
    const pitch = pack ? size : len / Math.max(1, n)
    const slack = len - pitch * n
    const lead = aisle > 0 ? (r === 0 ? slack : 0) : slack / 2
    return Array.from({ length: n }, (_, i) => start + lead + (i + 0.5) * pitch)
  })
}

function placeInGrid(floor: Floor, zone: Zone, rule: PlaceRule, s: Scope, make: Builder) {
  const first = sampleOf(make)
  if (!first) return []
  const margin = zone.inset + s.num(rule.margin, 0)
  // Rows with an aisle or a set number of them line up with the centerpiece;
  // the rest go on into every wing.
  const lined = [rule.aisle, rule.cols, rule.rows].some((v) => v !== undefined)
  const area = lined ? zone.main : rectOf(zone.outline)
  const gap = s.num(rule.gap, 0.3)
  const { x0, x1, y0, y1 } = first.set.bounds
  const cw = rule.cell ? s.num(rule.cell[0], 1) : x1 - x0 + gap
  const ch = rule.cell ? s.num(rule.cell[1], 1) : y1 - y0 + gap
  const pack = rule.pack === true
  const xs = cellCenters(
    area.x + margin,
    area.w - 2 * margin,
    cw,
    s.num(rule.cols, 99),
    s.num(rule.aisle, 0),
    pack,
  )
  const ys = cellCenters(area.y + margin, area.h - 2 * margin, ch, s.num(rule.rows, 99), 0, pack)
  const most = Math.min(MAX_ITEMS, s.num(rule.count === "fill" ? undefined : rule.count, MAX_ITEMS))
  const out: Placed[] = []
  let i = 0
  for (const y of ys) {
    for (const x of xs) {
      const a = make(i++)
      if (!a || out.length >= most) continue
      // The item itself is what lines up; chairs on one side don't push it off.
      const at = { x, y }
      if (fits(floor, a, at, 0)) out.push(put(floor, a, at, 0))
    }
  }
  return out
}

function placeInRing(floor: Floor, zone: Zone, rule: PlaceRule, s: Scope, make: Builder) {
  const area = zone.main
  const center = rule.at
    ? { x: s.num(rule.at[0], 0), y: s.num(rule.at[1], 0) }
    : { x: area.x + area.w / 2, y: area.y + area.h / 2 }
  const radius = s.num(rule.radius, Math.min(area.w, area.h) / 3)
  const first = sampleOf(make)
  if (!first) return []
  const w = first.set.bounds.x1 - first.set.bounds.x0
  const n =
    rule.count === "fill" || rule.count === undefined
      ? Math.max(1, Math.floor((2 * Math.PI * radius) / (w + s.num(rule.gap, 0.4))))
      : Math.round(s.num(rule.count, 1))
  const from = s.num(rule.from, 0)
  const radii = Array.from({ length: Math.ceil(radius / STEP) }, (_, i) => i * STEP)
    .flatMap((d) => [radius - d, radius + d])
    .filter((v) => v >= radius * 0.55 && v <= radius * 1.6)
  const out: Placed[] = []
  for (let i = 0; i < Math.min(n, MAX_ITEMS); i++) {
    const a = make(i)
    if (!a) continue
    const angle = from + (i / n) * 360
    const rot = rule.face === "none" ? 0 : rule.face === "out" ? angle + 180 : angle
    // Where the circle doesn't fit, as near to it as possible.
    for (const near of radii) {
      const v = turn({ x: 0, y: -near }, angle)
      const at = { x: center.x + v.x, y: center.y + v.y }
      if (!fits(floor, a, at, rot)) continue
      out.push(put(floor, a, at, rot))
      break
    }
  }
  return out
}

/** Tries for each scattered item before giving it up. */
const SCATTER_TRIES = 24

function scatter(floor: Floor, zone: Zone, rule: PlaceRule, s: Scope, make: Builder, id: string) {
  const area = rectOf(zone.outline)
  const n =
    rule.density !== undefined
      ? Math.round(s.num(rule.density, 0) * (zone.free ? areaOf(zone.outline) : area.w * area.h))
      : Math.round(s.num(rule.count === "fill" ? undefined : rule.count, 1))
  const edge = rule.edge === undefined ? null : s.num(rule.edge, 1)
  const total = zone.sides.reduce((t, side) => t + side.length, 0)
  const out: Placed[] = []
  for (let i = 0; i < Math.min(n, MAX_ITEMS); i++) {
    const a = make(i)
    if (!a) continue
    const depth = a.set.bounds.y1 - a.set.bounds.y0
    for (let k = 0; k < SCATTER_TRIES; k++) {
      let at: Vec2
      if (edge === null) {
        at = {
          x: area.x + s.rand(id, i, k, "x") * area.w,
          y: area.y + s.rand(id, i, k, "y") * area.h,
        }
      } else {
        let t = s.rand(id, i, k, "x") * total
        const side = zone.sides.find((o) => t <= o.length || ((t -= o.length), false))
        if (!side) break
        const p = sidePoint(side, t)
        const normal = sideNormal(side, t, 0.5)
        const d = zone.inset + depth / 2 + s.rand(id, i, k, "y") * edge
        at = { x: p.x + normal.x * d, y: p.y + normal.y * d }
      }
      if (fits(floor, a, at, 0)) {
        out.push(put(floor, a, at, 0))
        break
      }
    }
  }
  return out
}

/** Beside, before or behind something placed before, in its own frame. */
function placeNear(floor: Floor, rule: PlaceRule, s: Scope, make: Builder) {
  const hosts = floor.placed.get(rule.to ?? "") ?? []
  const each = rule.each === true
  const n = Math.round(s.num(rule.count === "fill" ? undefined : rule.count, 1))
  const gap = s.num(rule.gap, 0.05)
  const bySides = asList(rule.by ?? ["right", "left"])
  const out: Placed[] = []
  let made = 0
  for (const host of each ? hosts : hosts.slice(0, 1)) {
    let left = n
    for (const by of bySides) {
      if (left <= 0) break
      const item = make(made++)
      if (!item) continue
      const a = { ...item, host: host.set }
      const m = host.set.main
      const b = a.set.bounds
      const lateral = by === "left" || by === "right"
      const sign = by === "right" || by === "front" ? 1 : -1
      // In the host's frame, which is where the main item is unturned.
      const rot = host.rot + m.rot
      const reach = lateral
        ? { x: sign * (m.size.w / 2 + gap + (sign > 0 ? -b.x0 : b.x1)), y: 0 }
        : { x: 0, y: sign * (m.size.h / 2 + gap + (sign > 0 ? -b.y0 : b.y1)) }
      // Beside: backs lined up (a nightstand by the head of the bed), unless centered.
      const back = lateral ? -m.size.h / 2 - b.y0 : 0
      const slots =
        rule.align === "center" || !lateral ? [0] : rule.align === "end" ? [-back] : [back, 0]
      const turnBy = rule.face === "in" && !lateral && sign > 0 ? 180 : 0
      const spot = slots
        .map((y) => {
          const v = turn({ x: reach.x, y: reach.y + y }, rot)
          return { x: host.at.x + v.x, y: host.at.y + v.y }
        })
        .find((p) => fits(floor, a, p, rot + turnBy))
      if (!spot) continue
      out.push(put(floor, a, spot, rot + turnBy))
      left--
    }
  }
  return out
}

/** The zone a rule works in; null when none of those it names exists at this size. */
function zoneOf(floor: Floor, rule: PlaceRule, s: Scope): Zone | null {
  const spec = rule.in ?? "room"
  if (Array.isArray(spec) && spec.length === 4 && spec.some((v) => !floor.zones.has(String(v)))) {
    const [x, y, w, h] = spec.map((v) => s.num(v, 0))
    return rectZone({ x, y, w, h }, 0)
  }
  for (const name of asList(spec as string | string[])) {
    const zone = floor.zones.get(name)
    if (zone) return zone
  }
  return null
}

export function rectZone(r: Rect, inset: number): Zone {
  const at = (x: number, y: number) => ({ x: r.x + x * r.w, y: r.y + y * r.h })
  const outline = [at(0, 0), at(1, 0), at(1, 1), at(0, 1)]
  const sides = SIDES.map((name, i) => ({
    name,
    points: [outline[i], outline[(i + 1) % 4]],
    length: i % 2 === 0 ? r.w : r.h,
  }))
  return { outline, sides, inset, main: r }
}

/** Runs one placing rule, leaving what it placed (and the floor it took) in `floor`. */
export function runRule(
  floor: Floor,
  rule: PlaceRule,
  id: string,
  s: Scope,
  boxOf: BoxOf,
): Placed[] {
  if (!s.test(rule.when)) return []
  const zone = zoneOf(floor, rule, s)
  if (!zone || zone.outline.length < 3) return []
  const pad = rule.pad === undefined ? 0 : s.num(rule.pad, 0)
  const front = rule.front === undefined ? 0 : s.num(rule.front, 0)
  const make: Builder = (i) => {
    const key = `${id}.${i}`
    if (rule.chance !== undefined && s.rand(key, "chance") >= s.num(rule.chance, 1)) return null
    const set = buildSet(rule, s, boxOf, key)
    return set && { rule, set, zone, pad, front }
  }
  let placed: Placed[] = []
  switch (rule.where) {
    case "wall":
      placed = placeOnWalls(floor, zone, rule, s, make, id)
      break
    case "corner":
      placed = placeInCorners(floor, zone, rule, s, make, id)
      break
    case "grid":
      placed = placeInGrid(floor, zone, rule, s, make)
      break
    case "ring":
      placed = placeInRing(floor, zone, rule, s, make)
      break
    case "scatter":
      placed = scatter(floor, zone, rule, s, make, id)
      break
    case "near":
      placed = placeNear(floor, rule, s, make)
      break
    case "at": {
      const a = make(0)
      if (!a) break
      const area = zone.main
      const center = { x: area.x + area.w / 2, y: area.y + area.h / 2 }
      const at = rule.at ? { x: s.num(rule.at[0], 0), y: s.num(rule.at[1], 0) } : center
      // A spot written down is taken as is, if it's in the room at all at this
      // size; the middle of a zone, only if there's nothing in the way.
      const site = floor.zones.get("bounds") ?? zone
      const box = setBox(a.set, at, 0)
      const inTheWay = () =>
        isSolid(rule) && floor.blockers.some((b) => b.door && boxesOverlap(box, b.box))
      const ok = rule.at ? contains(site, box) && !inTheWay() : fits(floor, a, at, 0)
      if (ok) placed = [put(floor, a, at, 0)]
      break
    }
  }
  floor.placed.set(id, placed)
  return placed
}
