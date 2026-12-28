import { closestOnSegment, pointInPolygon } from "../map/model/geometry"
import { encodeWeights, TERRAIN_SLOTS, TEXELS_PER_TILE } from "../map/model/terrain"
import { type BrushStroke, type MapEntity, type Vec2 } from "../map/model/types"
import { type PropValues } from "../rooms/recipe"
import {
  createFittedRoom,
  createRoom,
  createRoomIn,
  type MapOpening,
  type RoomKit,
} from "../rooms/room"
import { boxesOverlap, rectOf, rectPoints, turn, type Box } from "../rooms/shapes"
import { type SpriteBox } from "../rooms/sprites"
import { noise2d, type Rng } from "./rng"
import { dataOf } from "./data"

/** What the pack says about this kind of map. */
export interface BaseData {
  baseThings: Record<"softShadow" | "chimney", string>
}

/**
 * The sheet a map is generated on: tiles, x to the right and y down as seen
 * on screen (the map's own x grows to the left: it's turned around here, and
 * nowhere else). It collects entities, the terrain and what's taken.
 */

export const LAYERS = {
  terrain: -500,
  belowGround: -400,
  cave: -300,
  floor: -200,
  ground: -100,
  water: 0,
  low: 100,
  mid: 200,
  high: 400,
  portal: 500,
  wall: 600,
  light: 700,
  roof: 800,
} as const

const WHITE = "#ffffff"

/** What a map is generated with: the pack, its recipes and its sprites' sizes. */
export interface GeneratorKit {
  packId: string
  /** What its file says about this kind of map: see {@link dataOf}. */
  data: unknown
  /** By the recipe's id; undefined when it isn't there (or isn't measured). */
  recipe: (id: string) => RoomKit | undefined
  /** By name ("Trees/Oak Tree"). */
  box: (name: string) => SpriteBox | undefined
}

export interface Look {
  scale?: number
  rot?: number
  layer?: number
  flip?: boolean
  color?: string
  shadow?: boolean
}

export interface LightOptions {
  range: number
  intensity?: number
  color?: string
  shadow?: boolean
}

export interface RoomOptions {
  seed: number
  props?: PropValues
  rotation?: number
  openings: { at: Vec2; width: number; item?: string; clear: number }[]
  wall?: string | false
  floor?: string | false
  /** Dims its lights (0 to 1): many close together burn the floor out. */
  dim?: number
}

type Shade = (x: number, y: number) => number

export const smooth = (from: number, to: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - from) / (to - from)))
  return t * t * (3 - 2 * t)
}

export const distanceTo = (p: Vec2, line: readonly Vec2[], closed = false): number => {
  let best = Infinity
  const n = closed ? line.length : line.length - 1
  for (let i = 0; i < n; i++) {
    const { point } = closestOnSegment(p, line[i], line[(i + 1) % line.length])
    best = Math.min(best, Math.hypot(point.x - p.x, point.y - p.y))
  }
  return best
}

/** Points along a smooth curve through `points`. */
export function curve(points: readonly Vec2[], steps = 6): Vec2[] {
  if (points.length < 3) return [...points]
  const out: Vec2[] = []
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)]
    const p1 = points[i]
    const p2 = points[i + 1]
    const p3 = points[Math.min(points.length - 1, i + 2)]
    for (let k = 0; k < steps; k++) {
      const t = k / steps
      const at = (a: number, b: number, c: number, d: number) =>
        0.5 *
        (2 * b +
          (c - a) * t +
          (2 * a - 5 * b + 4 * c - d) * t * t +
          (3 * b - a - 3 * c + d) * t * t * t)
      out.push({ x: at(p0.x, p1.x, p2.x, p3.x), y: at(p0.y, p1.y, p2.y, p3.y) })
    }
  }
  return [...out, points[points.length - 1]]
}

export class Canvas {
  readonly entities: MapEntity[] = []
  private readonly slots: string[] = []
  private readonly weights: Float32Array
  private readonly cols: number
  private readonly rows: number
  /** What's taken, as boxes sorted in buckets of BUCKET tiles. */
  private readonly taken = new Map<string, Box[]>()
  private ids = 0

  constructor(
    readonly width: number,
    readonly height: number,
    readonly rng: Rng,
    readonly kit: GeneratorKit,
    readonly level: string,
  ) {
    this.cols = width * TEXELS_PER_TILE
    this.rows = height * TEXELS_PER_TILE
    this.weights = new Float32Array(this.cols * this.rows * TERRAIN_SLOTS)
  }

  // -- terrain ---------------------------------------------------------------

  /** Covers with `texture` as much as `shade` says (0 to 1) of each spot. */
  paint(texture: string, shade: Shade | number): void {
    let slot = this.slots.indexOf(texture)
    if (slot < 0) {
      // No room for another texture: what's there already will do.
      if (this.slots.length >= TERRAIN_SLOTS) return
      slot = this.slots.push(texture) - 1
    }
    for (let j = 0; j < this.rows; j++) {
      for (let i = 0; i < this.cols; i++) {
        const v =
          typeof shade === "number"
            ? shade
            : shade((i + 0.5) / TEXELS_PER_TILE, (j + 0.5) / TEXELS_PER_TILE)
        if (v <= 0.004) continue
        const at = (j * this.cols + i) * TERRAIN_SLOTS
        const keep = 1 - Math.min(1, v)
        for (let k = 0; k < TERRAIN_SLOTS; k++) this.weights[at + k] *= keep
        this.weights[at + slot] += 1 - keep
      }
    }
  }

  noise(name: string, scale: number): Shade {
    return noise2d(this.rng.fork(name).seed, scale)
  }

  /** Covers patches of the map with `texture`: the more `share`, the more of it. */
  patches(texture: string, name: string, scale: number, share: number, strength = 1): void {
    const n = this.noise(name, scale)
    this.paint(texture, (x, y) => smooth(1 - share - 0.08, 1 - share + 0.14, n(x, y)) * strength)
  }

  // -- things ----------------------------------------------------------------

  private asset(path: string): string {
    return `${this.kit.packId}|textures/${path}.webp`
  }

  private toMap = (p: Vec2): Vec2 => ({
    x: Math.round((this.width - p.x) * 1e4) / 1e4,
    y: Math.round(p.y * 1e4) / 1e4,
  })

  private add(e: Pick<MapEntity, "toolId" | "layer" | "params"> & Partial<MapEntity>): MapEntity {
    const points = e.points?.map(this.toMap)
    const entity: MapEntity = {
      rotation: 0,
      ...e,
      id: `g${this.level}-${this.rng.seed.toString(36)}-${this.ids++}`,
      level: this.level,
      position: e.position ? this.toMap(e.position) : (points?.[0] ?? { x: 0, y: 0 }),
      points,
    }
    this.entities.push(entity)
    return entity
  }

  /** A sprite's size as drawn, in tiles. */
  size(name: string): { w: number; h: number } {
    const b = this.kit.box(name)
    return b ? { w: b.bw, h: b.bh } : { w: 1, h: 1 }
  }

  has(name: string): boolean {
    return !!this.kit.box(name)
  }

  /** The box a sprite would take up. */
  boxAt(name: string, at: Vec2, look: Look = {}, pad = 0): Box {
    const { w, h } = this.size(name)
    const k = look.scale ?? 1
    return { x: at.x, y: at.y, w: w * k + 2 * pad, h: h * k + 2 * pad, rot: look.rot ?? 0 }
  }

  object(name: string, at: Vec2, look: Look = {}): void {
    const b = this.kit.box(name)
    if (!b) return
    const scale = look.scale ?? 1
    const rot = look.rot ?? 0
    // Sprites go by their texture's center, not by what's drawn in it.
    const off = {
      x: (b.x + b.bw / 2 - b.w / 2) * scale * (look.flip ? -1 : 1),
      y: (b.y + b.bh / 2 - b.h / 2) * scale,
    }
    const d = turn(off, rot)
    this.add({
      toolId: "object",
      layer: look.layer ?? LAYERS.low,
      position: { x: at.x - d.x, y: at.y - d.y },
      rotation: Math.round((((rot % 360) + 360) % 360) * 100) / 100,
      scale: Math.round(scale * 1e3) / 1e3,
      flipX: look.flip || undefined,
      params: {
        asset: this.asset(`objects/${name}`),
        color: look.color ?? "",
        shadow: look.shadow !== false,
        blockLight: false,
      },
    })
  }

  /** Puts a sprite down if there's room for it, and takes the room. */
  stand(name: string, at: Vec2, look: Look = {}, pad = 0.05): boolean {
    if (!this.kit.box(name)) return false
    const box = this.boxAt(name, at, look, pad)
    if (!this.isFree(box)) return false
    this.object(name, at, look)
    this.take(box)
    return true
  }

  light(at: Vec2, o: LightOptions): void {
    this.add({
      toolId: "light",
      layer: LAYERS.light,
      position: at,
      params: {
        range: o.range,
        intensity: o.intensity ?? 0.8,
        color: o.color ?? "#ffb45c",
        shadow: o.shadow !== false,
        style: { assets: [], color: WHITE },
      },
    })
  }

  floor(points: Vec2[], name: string, o: { layer?: number; color?: string; link?: string } = {}) {
    this.add({
      toolId: "build",
      layer: o.layer ?? LAYERS.floor,
      points,
      // Every floor's texture is laid from the same corner: they join without a seam.
      position: { x: 0, y: 0 },
      closed: true,
      link: o.link,
      params: {
        floor: { assets: [this.asset(`tilesets/simple/${name}`)], color: o.color ?? WHITE },
        bevelCorners: true,
        shadow: true,
      },
    })
  }

  /** A flat patch over the floor: of a texture, or of plain color. */
  pattern(
    points: Vec2[],
    name: string | null,
    o: { color?: string; layer?: number; rotation?: number; outline?: boolean } = {},
  ): void {
    this.add({
      toolId: "pattern",
      layer: o.layer ?? LAYERS.ground,
      points,
      closed: true,
      params: {
        pattern: {
          assets: name ? [this.asset(`tilesets/simple/${name}`)] : [],
          color: WHITE,
        },
        customColor: o.color ?? WHITE,
        rotation: o.rotation ?? 0,
        outline: o.outline === true,
        shadow: false,
      },
    })
  }

  wall(points: Vec2[], name: string, closed = false, o: { link?: string; shadow?: boolean } = {}) {
    this.add({
      toolId: "wall",
      layer: LAYERS.wall,
      points,
      closed,
      link: o.link,
      params: {
        wall: { assets: [this.asset(`walls/${name}`)], color: WHITE },
        shadow: o.shadow !== false,
        bevelCorners: true,
      },
    })
  }

  /** A door, window or arch, on a wall that runs through `at`; `rot` 0 or 180 across, 90 down. */
  portal(name: string, at: Vec2, rot: number): void {
    this.add({
      toolId: "portal",
      layer: LAYERS.portal,
      position: at,
      rotation: rot,
      scale: 1,
      params: {
        asset: this.asset(`portals/${name}`),
        blockLight: false,
        anchored: true,
        shadow: true,
      },
    })
  }

  path(
    points: Vec2[],
    name: string,
    width: number,
    o: { ends?: string; start?: string; layer?: number; smooth?: number; shadow?: boolean } = {},
  ): void {
    this.add({
      toolId: "path",
      layer: o.layer ?? LAYERS.belowGround,
      points,
      params: {
        asset: this.asset(`paths/${name}`),
        width,
        smoothness: o.smooth ?? 1,
        blockLight: false,
        transitionIn: o.start ?? "none",
        transitionOut: o.ends ?? "none",
        shadow: o.shadow === true,
      },
    })
  }

  water(points: Vec2[], look: { deep: string; shallow: string; blend: number; border?: boolean }) {
    this.add({
      toolId: "water",
      layer: LAYERS.water,
      points,
      closed: true,
      params: {
        deepColor: look.deep,
        shallowColor: look.shallow,
        blendDistance: look.blend,
        disableBorder: look.border === false,
      },
    })
  }

  material(strokes: BrushStroke[], name: string): void {
    this.add({
      toolId: "material",
      layer: LAYERS.belowGround,
      params: {
        material: { assets: [this.asset(`materials/${name}_tile`)], color: WHITE },
        smooth: true,
      },
      strokes: strokes.map((s) => ({ ...s, points: s.points.map(this.toMap) })),
    })
  }

  cave(strokes: BrushStroke[], style: string, ground: string, wall: string): void {
    this.add({
      toolId: "cave",
      layer: LAYERS.cave,
      params: {
        groundColor: ground,
        wallColor: wall,
        style: { assets: [this.asset(`caves/${style}/floor`)], color: WHITE },
      },
      strokes: strokes.map((s) => ({ ...s, points: s.points.map(this.toMap) })),
    })
  }

  // -- rooms -----------------------------------------------------------------

  private push(room: MapEntity): MapEntity {
    const placed = {
      ...room,
      id: `g${this.level}-${this.rng.seed.toString(36)}-${this.ids++}`,
      level: this.level,
    }
    this.entities.push(placed)
    return placed
  }

  /**
   * What makes a roof stand out from the ground: the shadow the building casts
   * down and to the right, and a chimney where there's a hearth under it. They
   * belong to the building, so they move with it.
   */
  private raiseRoof(room: MapEntity, outline: Vec2[], hearth: Vec2 | null): void {
    const base = dataOf<BaseData>(this.kit)
    const roofs = room.children?.filter((e) => e.toolId === "roof")
    if (!room.children || !roofs?.length) return
    const extras = (draw: () => void) => {
      const from = this.entities.length
      draw()
      return this.entities.splice(from)
    }
    const cast = (points: Vec2[], by: number, width: number, layer: number) => {
      const line = points.map((p) => ({ x: p.x + by, y: p.y + by * 1.2 }))
      this.path([...line, line[0]], base.baseThings.softShadow, width, { layer, smooth: 0 })
    }
    const added = extras(() => {
      cast(outline, 0.2, 1.9, LAYERS.ground + 10)
      if (!hearth) return
      const square = (r: number) =>
        rectPoints({ x: hearth.x - r, y: hearth.y - r, w: 2 * r, h: 2 * r })
      cast(square(0.3), 0.24, 0.7, LAYERS.roof + 10)
      this.pattern(square(0.42), base.baseThings.chimney, {
        layer: LAYERS.roof + 20,
        outline: true,
      })
      this.pattern(square(0.22), null, { color: "#1d1a19", layer: LAYERS.roof + 30, outline: true })
    })
    room.children = [...room.children, ...added]
  }

  /** A room that's part of a building: with its outline, and the doors it's given. */
  room(id: string, outline: Vec2[], o: RoomOptions): boolean {
    const kit = this.kit.recipe(id)
    if (!kit) return false
    const openings: MapOpening[] = o.openings.map((p) => ({ ...p, at: this.toMap(p.at) }))
    const points = outline.map(this.toMap)
    const room = this.push(createFittedRoom(kit, points, { ...o, openings }))
    const { dim } = o
    if (dim !== undefined)
      room.children = room.children?.map((e) =>
        e.toolId === "light"
          ? { ...e, params: { ...e.params, intensity: Number(e.params.intensity) * dim } }
          : e,
      )
    return true
  }

  /** A building or a place of its own, just as its recipe has it, facing down unless turned. */
  building(
    id: string,
    at: Vec2,
    size: { w: number; h: number },
    o: { seed: number; props?: PropValues; rotation?: number; floor?: string | false },
  ): MapEntity | null {
    const kit = this.kit.recipe(id)
    if (!kit) return null
    const room = this.push(createRoom(kit, { center: this.toMap(at), size, ...o }))
    if (o.props?.roof === true) {
      const rot = o.rotation ?? 0
      const spot = (x: number, y: number) => {
        const d = turn({ x: x * size.w, y: y * size.h }, rot)
        return { x: at.x + d.x, y: at.y + d.y }
      }
      const side = o.seed % 2 === 0 ? 1 : -1
      this.raiseRoof(
        room,
        [spot(-0.5, -0.5), spot(0.5, -0.5), spot(0.5, 0.5), spot(-0.5, 0.5)],
        COLD.test(id) ? null : spot(side * (0.22 + (o.seed % 7) * 0.018), -0.2),
      )
    }
    return room
  }

  /** What a recipe places, over ground that's already there. */
  furniture(
    id: string,
    outline: Vec2[],
    o: { seed: number; props?: PropValues; rotation?: number },
  ): boolean {
    const kit = this.kit.recipe(id)
    if (!kit) return false
    const room = this.push(createRoomIn(kit, outline.map(this.toMap), o))
    if (o.props?.roof === true) this.raiseRoof(room, outline, null)
    return true
  }

  /** Whether a recipe has a setting of that name. */
  hasProp(id: string, prop: string): boolean {
    return !!this.kit.recipe(id)?.loaded.recipe.props?.some((p) => p.id === prop)
  }

  recipeSize(id: string): { w: number; h: number } | null {
    const size = this.kit.recipe(id)?.loaded.recipe.size.default
    return size ? { w: size[0], h: size[1] } : null
  }

  // -- what's taken ----------------------------------------------------------

  private *buckets(b: Box): Generator<string> {
    const r = Math.hypot(b.w, b.h) / 2
    for (let i = Math.floor((b.x - r) / BUCKET); i <= Math.floor((b.x + r) / BUCKET); i++) {
      for (let j = Math.floor((b.y - r) / BUCKET); j <= Math.floor((b.y + r) / BUCKET); j++) {
        yield `${i},${j}`
      }
    }
  }

  take(b: Box): void {
    for (const key of this.buckets(b)) {
      const list = this.taken.get(key)
      if (list) list.push(b)
      else this.taken.set(key, [b])
    }
  }

  takeRect(x: number, y: number, w: number, h: number): void {
    this.take({ x: x + w / 2, y: y + h / 2, w, h, rot: 0 })
  }

  /** Takes a strip `width` wide along a line. */
  takeLine(points: readonly Vec2[], width: number): void {
    points.slice(1).forEach((b, i) => {
      const a = points[i]
      const len = Math.hypot(b.x - a.x, b.y - a.y)
      if (len < 1e-6) return
      const rot = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI
      this.take({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, w: len + width / 2, h: width, rot })
    })
  }

  takePolygon(points: readonly Vec2[], grow = 0): void {
    const r = rectOf(points)
    for (let x = Math.floor(r.x - grow); x < r.x + r.w + grow; x += 0.5) {
      for (let y = Math.floor(r.y - grow); y < r.y + r.h + grow; y += 0.5) {
        const p = { x: x + 0.25, y: y + 0.25 }
        if (pointInPolygon(p, points) || (grow > 0 && distanceTo(p, points, true) < grow))
          this.take({ ...p, w: 0.5, h: 0.5, rot: 0 })
      }
    }
  }

  isFree(b: Box): boolean {
    for (const key of this.buckets(b)) {
      if (this.taken.get(key)?.some((o) => boxesOverlap(o, b))) return false
    }
    return true
  }

  // --------------------------------------------------------------------------

  /** The entities, in the order they're drawn: the terrain first. */
  finish(): MapEntity[] {
    if (this.slots.length === 0) return this.entities
    const bytes = new Uint8Array(this.weights.length)
    for (let t = 0; t < this.cols * this.rows; t++) {
      const at = t * TERRAIN_SLOTS
      let sum = 0
      for (let k = 1; k < TERRAIN_SLOTS; k++) {
        bytes[at + k] = Math.round(this.weights[at + k] * 255)
        sum += bytes[at + k]
      }
      bytes[at] = Math.max(0, 255 - sum)
    }
    const slots = Array.from({ length: TERRAIN_SLOTS }, (_, i) =>
      this.slots[i] ? this.asset(`terrain/${this.slots[i]}`) : null,
    )
    this.add({
      toolId: "terrainBrush",
      layer: LAYERS.terrain,
      position: { x: this.width, y: 0 },
      params: {
        terrain: { width: this.cols, height: this.rows, slots, weights: encodeWeights(bytes) },
      },
    })
    const terrain = this.entities.pop()
    return terrain ? [terrain, ...this.entities] : this.entities
  }
}

/** Buildings nobody lights a fire in. */
const COLD = /barn|stable|warehouse|granary|shed|chapel|temple|coop|stall|market|theater|mill/

/** Tiles per bucket of what's taken. */
const BUCKET = 4
