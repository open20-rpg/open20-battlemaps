import { closestOnSegment, dist, pointInPolygon, segmentsOf } from "../map/model/geometry"
import { quickboxRoof } from "../map/render/roofGeometry"
import { type MapEntity, type Vec2 } from "../map/model/types"
import {
  assetIdOf,
  resolveProps,
  type AssetKind,
  type GroundSpec,
  type OpeningSpec,
  type PropValues,
  type Recipe,
  type RectSpec,
  type ShapeSpec,
} from "./recipe"
import { clipTo, coverRects, isRectangle, mainRect, outlineSides, reachFrom } from "./outline"
import { rectZone, runRule, type Floor, type Placed, type Zone } from "./place"
import { seededRandom } from "./random"
import { createScope, type Scope } from "./scope"
import {
  blobPoints,
  chamferPoints,
  clockwise,
  ellipsePoints,
  facing,
  insetPolygon,
  polygonSides,
  rectOf,
  rectPoints,
  roundSides,
  sideNormal,
  sidePoint,
  turn,
  type Rect,
  type Side,
} from "./shapes"
import { asList, type BoxOf, type Part } from "./sprites"

/**
 * Lays a room out from its recipe: the same recipe, size, properties and seed
 * always give the same room. The result is plain map entities in the room's
 * own frame (see shapes.ts); room.ts puts them on the map.
 */

const LAYER = { floor: -200, ground: -100, portal: 500, wall: 600, light: 700, roof: 800 } as const
const WHITE = "#ffffff"
/** How far a wall's face is from its line: half of a usual wall texture, less a hair. */
const WALL_INSET = 0.11
/** How much floor doors keep free by default, and windows for tall things. */
const DOOR_CLEAR = 1
const WINDOW_DEPTH = 0.8

export interface LayoutInput {
  recipe: Recipe
  packId: string
  w: number
  h: number
  /**
   * A drawn outline (in the frame of its w×h box) to use instead of the
   * recipe's own shape: its walls follow it, and what the recipe puts at
   * given spots goes by the largest rectangle inside.
   */
  outline?: Vec2[]
  seed: number
  props?: PropValues
  fit?: RoomFit
  /** Measures a sprite by its asset id. */
  boxOf: BoxOf
}

/** A door or window a room is given, in place of its recipe's own. */
export interface FitOpening {
  /** Where, as fractions of the room's box: it goes on the wall nearest to there. */
  u: number
  v: number
  width: number
  /** The portal's name; without one the wall is left to whoever is on the other side. */
  item?: string
  /** How deep to keep the floor free behind it (0 for windows). */
  clear: number
}

/**
 * What a room gives up to be part of a building or a dungeon: its doors are
 * where its neighbours' are, and its walls and floor, the place's.
 */
export interface RoomFit {
  openings?: FitOpening[]
  /** A wall's name, or false for none (a cave's chamber). */
  wall?: string | false
  floor?: string | false
}

type NewEntity = Partial<MapEntity> & Pick<MapEntity, "id" | "toolId" | "layer" | "params">

class RoomBuilder {
  readonly entities: MapEntity[] = []
  constructor(
    readonly input: LayoutInput,
    readonly recipe: Recipe,
    readonly s: Scope,
  ) {}

  id(kind: AssetKind, name: string): string {
    return assetIdOf(this.input.packId, kind, name)
  }

  selection(kind: AssetKind, name: string, color = WHITE) {
    return { assets: [this.id(kind, name)], color }
  }

  /** One of the names in `item`, always the same for `key`. */
  choose(item: string | string[], key: string): string {
    const names = asList(item)
    return names[Math.floor(this.s.rand(key, "item") * names.length)] ?? ""
  }

  add(e: NewEntity): void {
    this.entities.push({
      position: e.points?.[0] ? { ...e.points[0] } : { x: 0, y: 0 },
      rotation: 0,
      ...e,
    })
  }

  floor(id: string, points: Vec2[], look: string | { asset: string | string[]; color?: string }) {
    const { asset, color } = typeof look === "string" ? { asset: look, color: undefined } : look
    this.add({
      id,
      toolId: "build",
      layer: LAYER.floor,
      points,
      closed: true,
      params: {
        floor: this.selection("floor", this.choose(asset, id), color),
        bevelCorners: true,
        shadow: true,
      },
    })
  }

  wall(id: string, points: Vec2[], closed: boolean, asset: string, color?: string, shadow = true) {
    this.add({
      id,
      toolId: "wall",
      layer: LAYER.wall,
      points,
      closed,
      params: { wall: this.selection("wall", asset, color), shadow, bevelCorners: true },
    })
  }

  light(id: string, at: Vec2, light: NonNullable<Part["light"]>) {
    this.add({
      id,
      toolId: "light",
      layer: LAYER.light,
      position: at,
      params: {
        range: light.range,
        intensity: light.intensity,
        color: light.color,
        shadow: true,
        style: light.style ? this.selection("light", light.style) : { assets: [], color: WHITE },
      },
    })
  }

  /** The sprites and lights of a placed set. */
  place({ set, at, rot }: Placed, roofed: boolean) {
    for (const p of set.parts) {
      const angle = rot + p.rot
      const c = turn(p.at, rot)
      const center = { x: at.x + c.x, y: at.y + c.y }
      // Sprites are positioned by their texture's center, not by what's drawn in it.
      const off = turn({ x: p.flip ? -p.offset.x : p.offset.x, y: p.offset.y }, angle)
      this.add({
        id: p.key,
        toolId: "object",
        layer: p.layer,
        position: { x: center.x - off.x, y: center.y - off.y },
        rotation: angle,
        scale: p.scale,
        flipX: p.flip || undefined,
        params: {
          asset: this.id("object", p.name),
          color: p.color ?? "",
          shadow: p.shadow,
          blockLight: p.blockLight,
        },
      })
      // Lights are drawn over everything: indoor ones would shine through the roof.
      if (p.light && (!roofed || p.light.outdoor)) {
        const v = turn(p.light.at, angle)
        this.light(`${p.key}-l`, { x: center.x + v.x, y: center.y + v.y }, p.light)
      }
    }
  }
}

const rectFrom = ([x, y, w, h]: RectSpec, s: Scope): Rect => ({
  x: s.num(x, 0),
  y: s.num(y, 0),
  w: s.num(w, 0),
  h: s.num(h, 0),
})

/** A shape's clockwise outline and the sides things can stand against. */
function shapeZone(spec: ShapeSpec, whole: Rect, s: Scope, key: string, inset: number): Zone {
  const r = spec.rect ? rectFrom(spec.rect, s) : whole
  switch (spec.type) {
    case "rect":
      return rectZone(r, inset)
    case "chamfer": {
      const outline = chamferPoints(r, s.num(spec.corner, 1))
      return { outline, sides: polygonSides(outline), inset, main: r }
    }
    case "poly": {
      const points = (spec.points ?? []).map(([x, y]) => ({ x: s.num(x, 0), y: s.num(y, 0) }))
      const outline = clockwise(points)
      return { outline, sides: polygonSides(outline), inset, main: rectOf(outline) }
    }
    case "ellipse": {
      const outline = ellipsePoints(r)
      return { outline, sides: roundSides(outline), inset, main: r }
    }
    case "blob": {
      const rand = (...k: (string | number)[]) => s.rand(key, ...k)
      const outline = blobPoints(r, s.num(spec.roughness, 0.12), rand)
      return { outline, sides: roundSides(outline), inset, main: r }
    }
  }
}

/** What two rectangles share (of negative size when they don't meet). */
function overlap(a: Rect, b: Rect): Rect {
  const x = Math.max(a.x, b.x)
  const y = Math.max(a.y, b.y)
  return { x, y, w: Math.min(a.x + a.w, b.x + b.w) - x, h: Math.min(a.y + a.h, b.y + b.h) - y }
}

/** A zone as wide as a drawn outline. */
function freeZone(outline: Vec2[], main: Rect, inset: number): Zone {
  return { outline, sides: outlineSides(outline), inset, main, free: true }
}

/**
 * A recipe's zone in a drawn outline: the sides it has on the edge of the
 * main rectangle go on to the walls there.
 */
function zoneWithin(r: Rect, whole: Rect, outline: Vec2[], inset: number): Zone | null {
  const far = rectOf(outline)
  const x0 = r.x <= 0.05 ? far.x : r.x
  const y0 = r.y <= 0.05 ? far.y : r.y
  const x1 = r.x + r.w >= whole.w - 0.05 ? far.x + far.w : r.x + r.w
  const y1 = r.y + r.h >= whole.h - 0.05 ? far.y + far.h : r.y + r.h
  const points = clipTo(rectPoints({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 }), outline)
  if (!points) return null
  const shape = clockwise(points)
  return isRectangle(shape) ? rectZone(rectOf(shape), inset) : freeZone(shape, r, inset)
}

/** A partition whose ends on the edge of the main rectangle go on to the walls there. */
function reachWalls(points: Vec2[], whole: Rect, outline: Vec2[]): Vec2[] {
  const onEdge = (p: Vec2) =>
    p.x <= 0.05 || p.y <= 0.05 || p.x >= whole.w - 0.05 || p.y >= whole.h - 0.05
  const extend = (end: Vec2, before: Vec2): Vec2 => {
    const len = Math.hypot(end.x - before.x, end.y - before.y)
    if (!onEdge(end) || len < 1e-6) return end
    const dir = { x: (end.x - before.x) / len, y: (end.y - before.y) / len }
    const by = reachFrom(end, dir, outline)
    return { x: end.x + dir.x * by, y: end.y + dir.y * by }
  }
  return points.map((p, i) =>
    i === 0
      ? extend(p, points[1])
      : i === points.length - 1
        ? extend(p, points[points.length - 2])
        : p,
  )
}

/** The two faces of a partition, as sides (its doors go on the first). */
const lengthOf = (points: readonly Vec2[]) =>
  points.slice(1).reduce((n, p, i) => n + Math.hypot(p.x - points[i].x, p.y - points[i].y), 0)

/** A partition as built, and how far along it the one in the recipe begins. */
interface Partition {
  side: Side
  from: number
  /** The recipe's own length. */
  length: number
}

function partitionSide(points: Vec2[]): Side {
  return { name: "n", points, length: lengthOf(points) }
}

/** The side that's furthest toward `name`, as a list. */
function furthest(sides: readonly Side[], name: Side["name"]): Side[] {
  const toward = (side: Side) => {
    const p = sidePoint(side, side.length / 2)
    return name === "n" ? -p.y : name === "s" ? p.y : name === "e" ? p.x : -p.x
  }
  return [...sides].sort((a, b) => toward(b) - toward(a)).slice(0, 1)
}

/** Cuts doors and windows, and keeps the floor by them free. */
function addOpenings(
  b: RoomBuilder,
  floor: Floor,
  room: Zone | null,
  partitions: Map<string, Partition>,
) {
  const { s } = b
  /** What's already cut in each side, along it. */
  const cut = new Map<Side, [number, number][]>()
  const open = (spec: OpeningSpec, id: string) => {
    if (!s.test(spec.when)) return
    if (spec.on) {
      const wall = partitions.get(spec.on)
      if (wall) cutInto(wall.side, spec, id, wall)
      return
    }
    if (!room) return
    const name = spec.side ?? "s"
    const facing = room.sides.filter((o) => o.name === name).sort((p, q) => q.length - p.length)
    // A drawn outline may have no wall facing there: the one furthest that way, then.
    const walls = facing.length > 0 ? facing : furthest(room.sides, name)
    // Windows go in every wall on that side, a door in the main one.
    const chosen = spec.every && room.free ? walls : walls.slice(0, 1)
    chosen.forEach((side, k) => {
      const whole = name === "n" || name === "s" ? room.main.w : room.main.h
      const length = room.free ? whole : side.length
      cutInto(side, spec, k === 0 ? id : `${id}.${k}`, { from: 0, length, scale: room.free })
    })
  }
  const cutInto = (
    side: Side,
    spec: OpeningSpec,
    id: string,
    own: { from: number; length: number; scale?: boolean },
  ) => {
    const scale = s.num(spec.scale, 1)
    const backwards = !spec.on && (side.name === "s" || side.name === "w")
    const n = spec.every
      ? Math.floor(side.length / s.num(spec.every, 3))
      : Math.round(s.num(spec.count, 1))
    for (let i = 0; i < n; i++) {
      const key = `${id}.${i}`
      const asset = b.id("portal", b.choose(spec.item, key))
      const size = b.input.boxOf(asset)
      if (!size) continue
      const width = size.w * scale
      const at0 = s.num(spec.at, 0)
      const along =
        spec.at === undefined
          ? ((i + 0.5) / n) * side.length
          : own.from + (own.scale ? (at0 / own.length) * side.length : at0)
      const at = backwards ? side.length - along : along
      const taken = cut.get(side) ?? []
      const [lo, hi] = [at - width / 2, at + width / 2]
      const room4it = lo >= 0.2 && hi <= side.length - 0.2
      if (!room4it || taken.some(([p, q]) => lo < q + 0.15 && hi > p - 0.15)) continue
      cut.set(side, [...taken, [lo, hi]])
      const p = sidePoint(side, at)
      const normal = sideNormal(side, at, width)
      const rot = facing(normal)
      b.add({
        id: key,
        toolId: "portal",
        layer: LAYER.portal,
        position: p,
        rotation: rot,
        scale,
        params: { asset, blockLight: false, anchored: true, shadow: spec.shadow !== false },
      })
      const clear = s.num(spec.clear, DOOR_CLEAR)
      const depth = clear > 0 ? clear : WINDOW_DEPTH
      for (const dir of spec.on ? [1, -1] : [1]) {
        floor.blockers.push({
          kind: clear > 0 ? "clear" : "window",
          box: {
            x: p.x + (normal.x * dir * depth) / 2,
            y: p.y + (normal.y * dir * depth) / 2,
            w: width * 0.95,
            h: depth,
            rot,
          },
        })
      }
    }
  }
  b.recipe.openings?.forEach((o, i) => {
    // A room fitted among others has its doors given; only its own partitions' are left.
    if (b.input.fit?.openings && !o.on) return
    open(s.settle(o), `o${i}`)
  })
}

/** The doors and windows given to a room, on the walls nearest to them. */
function addFitted(b: RoomBuilder, floor: Floor, outline: Vec2[], openings: FitOpening[]) {
  const { w, h } = b.input
  openings.forEach((o, i) => {
    const wanted = { x: o.u * w, y: o.v * h }
    let best = { d: Infinity, p: wanted, n: { x: 0, y: 1 } }
    for (const [from, to] of segmentsOf(outline, true)) {
      const len = dist(from, to)
      if (len < 1e-6) continue
      const { point } = closestOnSegment(wanted, from, to)
      const d = dist(point, wanted)
      if (d < best.d - 1e-9) {
        best = { d, p: point, n: { x: -(to.y - from.y) / len, y: (to.x - from.x) / len } }
      }
    }
    const { p, n } = best
    const rot = facing(n)
    if (o.item) {
      const asset = b.id("portal", o.item)
      b.add({
        id: `fit${i}`,
        toolId: "portal",
        layer: LAYER.portal,
        position: p,
        rotation: rot,
        scale: 1,
        params: { asset, blockLight: false, anchored: true, shadow: true },
      })
    }
    const depth = o.clear > 0 ? o.clear : WINDOW_DEPTH
    floor.blockers.push({
      kind: o.clear > 0 ? "clear" : "window",
      door: o.clear > 0,
      box: { x: p.x + (n.x * depth) / 2, y: p.y + (n.y * depth) / 2, w: o.width, h: depth, rot },
    })
  })
}

function addGround(b: RoomBuilder, floor: Floor, whole: Rect, raw: GroundSpec, id: string) {
  const { s } = b
  const spec = s.settle(raw)
  if (!s.test(spec.when)) return
  const area = spec.area ?? "room"
  const zone = typeof area === "string" ? floor.zones.get(area) : shapeZone(area, whole, s, id, 0)
  if (!zone) return
  const inner = insetPolygon(zone.outline, s.num(spec.inset, 0))
  const around = floor.zones.get("bounds")
  // At small sizes the recipe's own rectangles may not fit in the room.
  const fits = !around || inner.every((p) => pointInPolygon(p, insetPolygon(around.outline, -0.05)))
  const points = fits ? inner : clockwise(clipTo(inner, around.outline) ?? [])
  const box = rectOf(points)
  // An inset deeper than the zone turns its outline inside out.
  if (points.length < 3 || box.w < 0.3 || box.h < 0.3) return
  b.add({
    id,
    toolId: "pattern",
    layer: s.num(spec.layer, LAYER.ground),
    points,
    closed: true,
    params: {
      pattern: b.selection("floor", spec.asset),
      customColor: spec.color ?? WHITE,
      rotation: s.num(spec.rotation, 0),
      outline: spec.outline === true,
      shadow: spec.shadow === true,
    },
  })
}

function addRoofs(b: RoomBuilder, room: Zone | null, whole: Rect) {
  const { s } = b
  const roofs = asList(s.settle(b.recipe.roof)).flatMap((roof) => {
    if (!s.test(roof.when)) return []
    // A drawn outline takes one gable a wing, the main one over the rest.
    const rects = roof.rect
      ? [rectFrom(roof.rect, s)]
      : room?.free
        ? coverRects(room.outline).reverse()
        : [room ? rectOf(room.outline) : whole]
    return rects.map((r) => ({ roof, r }))
  })
  roofs.forEach(({ roof, r }, i) => {
    const over = s.num(roof.overhang, 0.35)
    const { ridge, width } = quickboxRoof(
      { x: r.x - over, y: r.y - over },
      { x: r.x + r.w + over, y: r.y + r.h + over },
    )
    b.add({
      id: `roof${i}`,
      toolId: "roof",
      layer: LAYER.roof,
      points: ridge,
      closed: false,
      params: {
        width,
        style: b.selection("roof", roof.style),
        type: roof.type ?? "gable",
        shade: true,
        sunDirection: 45,
        shadeContrast: 0.3,
        shadow: true,
      },
    })
  })
}

const shifted = (d: Vec2) => (p: Vec2) => ({ x: p.x + d.x, y: p.y + d.y })

/** Lays a room out in the frame of its w×h box. */
export function layoutRoom(input: LayoutInput): MapEntity[] {
  const drawn = input.outline && clockwise(input.outline)
  if (!drawn || drawn.length < 3) return layout(input)
  // A rectangle is what recipes are for: nothing to work around.
  if (isRectangle(drawn) && fillsShape(input.recipe)) return layout(input)
  const main = mainRect(drawn)
  const outline = drawn.map(shifted({ x: -main.x, y: -main.y }))
  const back = shifted(main)
  const openings = input.fit?.openings?.map((o) => ({
    ...o,
    u: (o.u * input.w - main.x) / main.w,
    v: (o.v * input.h - main.y) / main.h,
  }))
  const fit = input.fit && { ...input.fit, openings }
  return layout({ ...input, w: main.w, h: main.h, outline, fit }).map((e) => ({
    ...e,
    position: back(e.position),
    points: e.points?.map(back),
  }))
}

/** Whether the room as its recipe has it takes all of its rectangle. */
export const fillsShape = ({ shape }: Recipe): boolean =>
  !shape || (shape.type === "rect" && !shape.rect)

/** The same, in the frame of the rectangle the recipe works with. */
function layout(input: LayoutInput): MapEntity[] {
  const { recipe, w, h, outline, fit } = input
  const props = resolveProps(recipe, input.props)
  const s = createScope(recipe, { w, h }, props, seededRandom(input.seed))
  const b = new RoomBuilder(input, recipe, s)
  const whole: Rect = { x: 0, y: 0, w, h }
  const floor: Floor = { zones: new Map(), blockers: [], placed: new Map() }

  const wallSpec = fit?.wall ?? s.settle(recipe.wall)
  const inset = wallSpec ? s.num(recipe.wallInset, WALL_INSET) : 0
  const shape = s.settle(recipe.shape)
  // A building on grounds of its own keeps its shape: the outline is the grounds'.
  const room = !shape
    ? null
    : outline && !shape.rect
      ? freeZone(outline, whole, inset)
      : shapeZone(shape, whole, s, "room", inset)
  const site = outline ? freeZone(outline, whole, 0) : rectZone(whole, 0)
  floor.zones.set("site", site)
  floor.zones.set("room", room ?? site)
  // What nothing may leave: the walls or, for a building on grounds of its own, the grounds.
  floor.zones.set("bounds", room && !shape?.rect ? room : site)

  const floorSpec = fit?.floor ?? s.settle(recipe.floor)
  if (room && floorSpec) b.floor("floor", room.outline, floorSpec)
  for (const raw of recipe.zones ?? []) {
    const zone = s.settle(raw)
    if (!s.test(zone.when)) continue
    const r = overlap(rectFrom(zone.rect, s), whole)
    if (r.w <= 0 || r.h <= 0) continue
    const part = outline ? zoneWithin(r, whole, outline, inset) : rectZone(r, inset)
    if (!part) continue
    floor.zones.set(zone.id, part)
    if (zone.floor) b.floor(`floor-${zone.id}`, part.outline, zone.floor)
  }
  recipe.ground?.forEach((g, i) => addGround(b, floor, whole, g, `g${i}`))
  recipe.paths?.forEach((raw, i) => {
    const p = s.settle(raw)
    if (!s.test(p.when)) return
    b.add({
      id: `path${i}`,
      toolId: "path",
      layer: s.num(p.layer, LAYER.ground),
      points: p.points.map(([x, y]) => ({ x: s.num(x, 0), y: s.num(y, 0) })),
      closed: p.closed === true || undefined,
      params: {
        asset: b.id("path", p.asset),
        width: s.num(p.width, 1),
        smoothness: s.num(p.smoothness, 1),
        blockLight: false,
        transitionIn: p.transitionIn ?? "none",
        transitionOut: p.transitionOut ?? "none",
        shadow: p.shadow === true,
      },
    })
  })

  const partitions = new Map<string, Partition>()
  const wallName =
    wallSpec && (typeof wallSpec === "string" ? wallSpec : b.choose(wallSpec.asset, "wall"))
  const wallColor = typeof wallSpec === "object" ? wallSpec.color : undefined
  if (room && wallName) {
    const shadow = typeof wallSpec !== "object" || wallSpec.shadow !== false
    b.wall("wall", room.outline, true, wallName, wallColor, shadow)
  }
  recipe.partitions?.forEach((raw, i) => {
    const p = s.settle(raw)
    const asset = p.wall ?? wallName
    if (!asset || !s.test(p.when)) return
    const own = p.points.map(([x, y]) => ({ x: s.num(x, 0), y: s.num(y, 0) }))
    const points = outline ? reachWalls(own, whole, outline) : own
    partitions.set(p.id ?? `p${i}`, {
      side: partitionSide(points),
      from: lengthOf([points[0], own[0]]),
      length: lengthOf(own),
    })
    b.wall(`p${i}`, points, false, asset, p.color ?? wallColor)
  })
  if (fit?.openings) addFitted(b, floor, (room ?? site).outline, fit.openings)
  addOpenings(b, floor, room, partitions)
  addRoofs(b, room, whole)

  const roofed = b.entities.some((e) => e.toolId === "roof")
  const boxOf: BoxOf = (name) => input.boxOf(b.id("object", name))
  recipe.place?.forEach((raw, i) => {
    const rule = s.settle(raw)
    for (const p of runRule(floor, rule, rule.id ?? `r${i}`, s, boxOf)) b.place(p, roofed)
  })
  return b.entities
}
