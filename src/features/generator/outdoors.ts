import { type Vec2 } from "../map/model/types"
import { blobPoints, rectOf, type Rect } from "../rooms/shapes"
import { type Canvas, type GeneratorKit, curve, distanceTo, LAYERS, smooth } from "./canvas"
import { distanceField } from "./field"
import { type Rng } from "./rng"
import { dataOf, entryOf } from "./data"

/** A land as a kind of map has it: one of the usual ones, with what's different about it. */
export type LandLook = { from: string } & Partial<Biome>

export function landOf(kit: GeneratorKit, { from, ...own }: LandLook): Biome {
  return { ...entryOf(dataOf<LandData>(kit).biomes, from), ...own }
}

/** What the pack says about this kind of map. */
export interface LandData {
  biomes: Record<string, Biome>
  landSprites: { stream: string[]; pads: string[]; crags: string[]; chips: string[] }
  landSizes: Record<string, { w: number; h: number }>
  landThings: Record<"lava" | "bridge" | "castShadow", string>
}

/** Land under the sky: ground, roads, rivers, cliffs and what grows. Shared by every map outdoors. */

export interface Biome {
  ground: string
  /** What the ground is under the trees. */
  floor: string
  /** Patches of other ground: texture, how large, how much of it and how strong. */
  patches: [string, number, number, number][]
  trees: string[]
  /** Now and then, among the others. */
  odd: string[]
  bushes: string[]
  tufts: string[]
  rocks: string[]
  litter: string[]
  /** How wooded it usually is, 0 to 1. */
  woods: number
  road: string
  roadEdge: string
  shore: string
  water: { deep: string; shallow: string }
  reeds: string[]
  crag: string
  /** Lava instead of water. */
  hot?: boolean
  /** Frozen over most of the year: nothing floats on its ponds. */
  cold?: boolean
}

const AMBIENT: Record<string, string> = { day: "#ffffff", dusk: "#eccab6", night: "#6f79a6" }
/** Over snow a dusk as warm as elsewhere would turn everything pink. */
/** On snow, which glares. */
const SNOWY: Record<string, string> = { day: "#dfe5f0", dusk: "#ccc6d6" }

export const ambientAt = (time: string, snow = false): string =>
  (snow ? SNOWY[time] : undefined) ?? AMBIENT[time] ?? AMBIENT.day

export function landSize(
  o: { picks: Record<string, string>; custom: { width: number; height: number } | null },
  kit: GeneratorKit,
  rng: Rng,
): { w: number; h: number } {
  const nature = dataOf<LandData>(kit)
  if (o.custom) return { w: o.custom.width, h: o.custom.height }
  const { w, h } = nature.landSizes[o.picks.size] ?? nature.landSizes.medium
  return { w: w + rng.int(-2, 3), h: h + rng.int(-2, 3) }
}

export function layGround(c: Canvas, b: Biome): void {
  c.paint(b.ground, 1)
  b.patches.forEach(([texture, scale, share, strength], i) => {
    c.patches(texture, `ground ${i}`, scale, share, strength)
  })
}

/** A line across the map from edge to edge, winding `sway` tiles to either side. */
export function crossing(from: Vec2, to: Vec2, sway: number, rng: Rng, via: Vec2[] = []): Vec2[] {
  const stops = [from, ...via, to]
  const out: Vec2[] = [from]
  stops.slice(1).forEach((b, i) => {
    const a = stops[i]
    const len = Math.hypot(b.x - a.x, b.y - a.y)
    const n = Math.max(1, Math.round(len / 9))
    const side = { x: -(b.y - a.y) / len, y: (b.x - a.x) / len }
    for (let k = 1; k < n; k++) {
      const off = rng.range(-sway, sway)
      const t = k / n
      out.push({ x: a.x + (b.x - a.x) * t + side.x * off, y: a.y + (b.y - a.y) * t + side.y * off })
    }
    out.push(b)
  })
  return curve(out, 8)
}

export interface Way {
  line: Vec2[]
  width: number
}

/** Roads worn into the ground, with ragged edges, all one where they meet. */
export function roads(c: Canvas, b: Biome, ways: readonly Way[], texture = b.road): void {
  const rough = c.noise("road edge", 1.3)
  const wide = c.noise("road width", 5)
  /** How far past the edge of the nearest road. */
  const past = (x: number, y: number) =>
    Math.min(...ways.map((w) => distanceTo({ x, y }, w.line) - w.width / 2)) +
    (rough(x, y) - 0.5) * 0.7 +
    (wide(x, y) - 0.5) * 0.6
  c.paint(b.roadEdge, (x, y) => (1 - smooth(0, 1.1, past(x, y))) * 0.85)
  c.paint(texture, (x, y) => 1 - smooth(-0.45, 0.25, past(x, y)))
  for (const w of ways) c.takeLine(w.line, w.width - 0.3)
}

/** Both sides of a line `width` wide, as a closed outline. */
export function ribbon(line: readonly Vec2[], width: (i: number) => number): Vec2[] {
  const left: Vec2[] = []
  const right: Vec2[] = []
  line.forEach((p, i) => {
    const a = line[Math.max(0, i - 1)]
    const b = line[Math.min(line.length - 1, i + 1)]
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1
    const n = { x: -(b.y - a.y) / len, y: (b.x - a.x) / len }
    const h = width(i) / 2
    left.push({ x: p.x + n.x * h, y: p.y + n.y * h })
    right.push({ x: p.x - n.x * h, y: p.y - n.y * h })
  })
  return [...left, ...right.reverse()]
}

export interface Waters {
  /** How far (tiles) from the water, 0 in it. */
  off: (x: number, y: number) => number
}

/** What grows by the water, and in it. */
function dressWater(
  c: Canvas,
  b: Biome,
  line: Vec2[],
  width: number,
  closed: boolean,
  ways: readonly Vec2[][] = [],
): void {
  const rng = c.rng.fork("banks")
  const inside = (p: Vec2) => distanceTo(p, line, closed)
  const box = rectOf(line)
  const pad = width / 2 + 1.5
  const tries = (box.w + 2 * pad) * (box.h + 2 * pad) * 1.6
  for (let i = 0; i < tries; i++) {
    const at = {
      x: rng.range(box.x - pad, box.x + box.w + pad),
      y: rng.range(box.y - pad, box.y + box.h + pad),
    }
    const off = inside(at) - width / 2
    if (closed ? Math.abs(off) > 0.75 : off < -0.25 || off > 0.8) continue
    // Where a road comes to it there'll be a bridge.
    if (ways.some((way) => distanceTo(at, way) < 3)) continue
    const look = { rot: rng.range(0, 360), scale: rng.range(0.7, 1.05), layer: LAYERS.mid }
    if (rng.chance(0.4)) c.stand(rng.pick(b.reeds), at, look, -0.05)
    else if (rng.chance(0.35)) c.stand(rng.pick(b.rocks), at, look, 0.05)
  }
}

/** A river; `ways` are the roads that'll go over it. */
export function river(
  c: Canvas,
  b: Biome,
  line: Vec2[],
  width: number,
  ways: readonly Vec2[][] = [],
): Waters {
  const nature = dataOf<LandData>(c.kit)
  const swell = c.noise("river width", 4)
  const outline = ribbon(line, (i) => width * (0.8 + swell(line[i].x, line[i].y) * 0.4))
  const rough = c.noise("river bank", 1.6)
  c.paint(b.shore, (x, y) => {
    const off = distanceTo({ x, y }, line) - width / 2 + (rough(x, y) - 0.5) * 0.9
    return 1 - smooth(0.35, 1.3, off)
  })
  if (b.hot) c.path(line, nature.landThings.lava, width * 1.05, { layer: LAYERS.water })
  else c.water(outline, { ...b.water, blend: width * 0.42 })
  dressWater(c, b, line, width, false, ways)
  c.takeLine(line, width + 0.3)
  const rng = c.rng.fork("stream")
  for (const p of line) {
    if (b.hot || !rng.chance(0.1) || ways.some((way) => distanceTo(p, way) < 3)) continue
    const at = { x: p.x + rng.range(-0.25, 0.25) * width, y: p.y + rng.range(-0.25, 0.25) * width }
    c.object(rng.pick(nature.landSprites.stream), at, { rot: rng.range(0, 360), scale: 0.8 })
  }
  glow(c, b, line)
  return { off: (x, y) => Math.max(0, distanceTo({ x, y }, line) - width / 2) }
}

/** Lava lights what's around it. */
function glow(c: Canvas, b: Biome, line: readonly Vec2[]): void {
  if (!b.hot) return
  let last: Vec2 | null = null
  for (const p of line) {
    if (last && Math.hypot(p.x - last.x, p.y - last.y) < 5) continue
    c.light(p, { range: 6, intensity: 0.6, color: "#ff7a35", shadow: false })
    last = p
  }
}

export function pond(c: Canvas, b: Biome, box: Rect, rng: Rng): Waters {
  const nature = dataOf<LandData>(c.kit)
  const blob = blobPoints(box, 0.2, (...keys) => rng.fork(keys.join("/")).next())
  const outline = curve([...blob, blob[0]], 4).slice(0, -1)
  const field = distanceField(c.width, c.height, (x, y) => {
    if (x < box.x - 1 || y < box.y - 1 || x > box.x + box.w + 1 || y > box.y + box.h + 1)
      return false
    return inOutline(outline, x, y)
  })
  const rough = c.noise("pond bank", 1.6)
  c.paint(b.shore, (x, y) => 1 - smooth(0.3, 1.3, field(x, y) + (rough(x, y) - 0.5) * 0.9))
  c.water(outline, { ...b.water, blend: 1.6 })
  dressWater(c, b, outline, 0, true)
  c.takePolygon(outline, 0.2)
  if (!b.hot && !b.cold) {
    for (let i = 0; i < (box.w * box.h) / 14; i++) {
      const at = {
        x: box.x + box.w * rng.range(0.22, 0.78),
        y: box.y + box.h * rng.range(0.22, 0.78),
      }
      c.object(rng.pick(nature.landSprites.pads), at, {
        rot: rng.range(0, 360),
        scale: 0.75,
        shadow: false,
      })
    }
  }
  glow(c, b, [{ x: box.x + box.w / 2, y: box.y + box.h / 2 }])
  return { off: field }
}

export function inOutline(outline: readonly Vec2[], x: number, y: number): boolean {
  let odd = false
  outline.forEach((a, i) => {
    const b = outline[(i + 1) % outline.length]
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) odd = !odd
  })
  return odd
}

/** A plank bridge over water, along the piece of `line` that's near `at`. */
export function bridge(
  c: Canvas,
  line: readonly Vec2[],
  at: Vec2,
  length: number,
  width: number,
): void {
  const nature = dataOf<LandData>(c.kit)
  let best = 0
  line.forEach((p, i) => {
    if (Math.hypot(p.x - at.x, p.y - at.y) < Math.hypot(line[best].x - at.x, line[best].y - at.y))
      best = i
  })
  const a = line[Math.max(0, best - 1)]
  const b = line[Math.min(line.length - 1, best + 1)]
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1
  const d = { x: ((b.x - a.x) / len) * (length / 2), y: ((b.y - a.y) / len) * (length / 2) }
  const p = line[best]
  const rot = (Math.atan2(d.y, d.x) * 180) / Math.PI
  c.take({ x: p.x, y: p.y, w: length + 0.6, h: width + 0.4, rot })
  c.path(
    [
      { x: p.x - d.x, y: p.y - d.y },
      { x: p.x + d.x, y: p.y + d.y },
    ],
    nature.landThings.bridge,
    width,
    {
      layer: 150,
      smooth: 0,
      shadow: true,
    },
  )
}

/** A rock face along a line: the ground to its right is lower. */
export function cliff(c: Canvas, b: Biome, line: Vec2[], rng: Rng): void {
  const nature = dataOf<LandData>(c.kit)
  const shade = ribbonSide(line, 0.9)
  c.path(shade, nature.landThings.castShadow, 2.4, { layer: -90, start: "fade", ends: "fade" })
  let walked = 0
  line.slice(1).forEach((p, i) => {
    const a = line[i]
    const len = Math.hypot(p.x - a.x, p.y - a.y)
    walked -= len
    if (walked > 0) return
    const name = rng.pick(nature.landSprites.crags)
    const scale = rng.range(0.85, 1.15)
    const rot = (Math.atan2(p.y - a.y, p.x - a.x) * 180) / Math.PI + rng.range(-9, 9)
    c.object(name, p, { rot, scale, color: b.crag, layer: LAYERS.mid })
    walked = c.size(name).w * scale * 0.62
    if (rng.chance(0.45)) {
      const [low] = ribbonSide([a, p], rng.range(1.3, 2.2))
      c.object(rng.pick(nature.landSprites.chips), low, {
        rot: rng.range(0, 360),
        scale: 0.6,
        color: b.crag,
      })
    }
  })
  c.takeLine(line, 1.9)
}

/** The line moved `off` tiles to its right. */
function ribbonSide(line: readonly Vec2[], off: number): Vec2[] {
  return ribbon(line, () => off * 2).slice(0, line.length)
}

export interface Growth {
  /** Multiplies how wooded the biome is. */
  woods?: number
  /** From 0 (nothing tall) to 1, by spot. */
  where?: (x: number, y: number) => number
}

/**
 * Trees in groves whose crowns run into each other, with leaves on the ground
 * beneath and bushes around, then grass, flowers and stones in the open.
 */
/** With fewer trees than this, rock is what gives the land its shape. */
const BARE = 0.2

/** Ridges of broken rock: large in the middle, smaller toward the ends, on ground of their own. */
function outcrops(c: Canvas, b: Biome, where: (x: number, y: number) => number, rng: Rng): void {
  const ridges: Vec2[][] = []
  const wanted = Math.round((c.width * c.height) / 150)
  for (let i = 0; i < wanted * 6 && ridges.length < wanted; i++) {
    const at = { x: rng.range(0, c.width), y: rng.range(0, c.height) }
    if (where(at.x, at.y) < 0.8 || !c.isFree({ ...at, w: 4, h: 4, rot: 0 })) continue
    if (ridges.some((r) => distanceTo(at, r) < 7)) continue
    const long = rng.range(2.5, 6)
    let turn = rng.range(0, 2 * Math.PI)
    const line = [at]
    for (let d = 0; d < long; d += 0.8) {
      const p = line[line.length - 1]
      turn += rng.range(-0.5, 0.5)
      line.push({ x: p.x + Math.cos(turn) * 0.8, y: p.y + Math.sin(turn) * 0.8 })
    }
    ridges.push(line)
  }
  const rough = c.noise("outcrops", 1.6)
  c.paint(b.floor, (x, y) => {
    const d = Math.min(...ridges.map((r) => distanceTo({ x, y }, r)), 9)
    const free = c.isFree({ x, y, w: 0.4, h: 0.4, rot: 0 }) ? 0.75 : 0
    return free * (1 - smooth(0.9, 2.3, d + (rough(x, y) - 0.5) * 1.6))
  })
  for (const line of ridges) {
    line.forEach((p, i) => {
      const middle = 1 - Math.abs((2 * i) / (line.length - 1) - 1)
      const look = {
        rot: rng.range(0, 360),
        scale: rng.range(0.9, 1.2) + middle * rng.range(0.4, 1),
        layer: LAYERS.mid,
      }
      c.stand(rng.pick(b.rocks), p, look, -0.45)
      for (let k = 0; k < 3; k++) {
        const near = { x: p.x + rng.range(-1.8, 1.8), y: p.y + rng.range(-1.8, 1.8) }
        c.stand(
          rng.pick(b.rocks),
          near,
          { rot: rng.range(0, 360), scale: rng.range(0.35, 0.75), layer: LAYERS.mid },
          -0.12,
        )
      }
    })
  }
}

export function grow(c: Canvas, b: Biome, o: Growth = {}): void {
  const rng = c.rng.fork("growth")
  const groves = c.noise("groves", 9)
  const ragged = c.noise("grove edges", 2.2)
  const kinds = c.noise("grove kinds", 6)
  const where = o.where ?? (() => 1)
  const area = c.width * c.height
  const woods = Math.min(0.9, b.woods * (o.woods ?? 1) * 0.92)
  // Woods close in toward the edges of the map, and what matters is left in the open.
  const rim = (x: number, y: number) =>
    1 - smooth(0, Math.min(c.width, c.height) * 0.24, Math.min(x, y, c.width - x, c.height - y))
  const glades = c.noise("glades", 5)
  const thick = (x: number, y: number) =>
    smooth(0.24, 0.36, glades(x, y)) *
    smooth(
      1 - woods - 0.08,
      1 - woods + 0.12,
      groves(x, y) * 0.86 + ragged(x, y) * 0.14 + rim(x, y) * 0.16 * woods,
    ) *
    where(x, y)
  const spot = (out: number) => ({
    x: rng.range(-out, c.width + out),
    y: rng.range(-out, c.height + out),
  })
  // Roads, water and floors keep their edges.
  const built = distanceField(
    c.width,
    c.height,
    (x, y) => !c.isFree({ x, y, w: 0.2, h: 0.2, rot: 0 }),
  )
  c.paint(b.floor, (x, y) => {
    const open = smooth(0.1, 1.4, built(x, y))
    return open === 0 ? 0 : smooth(0.2, 0.75, thick(x, y)) * 0.85 * open
  })
  if (b.woods < BARE) outcrops(c, b, where, rng.fork("outcrops"))
  // Trees of a kind grow together, but never all the same.
  const kind = (list: string[], at: Vec2) =>
    list[Math.min(list.length - 1, Math.floor(kinds(at.x, at.y) * list.length * 0.98))]
  for (const [scale, tries, pad] of [
    [1.3, 0.3, -0.42],
    [1, 0.7, -0.3],
    [0.7, 0.7, -0.16],
  ]) {
    for (let i = 0; i < area * tries; i++) {
      const at = spot(1.4)
      if (!rng.chance(thick(at.x, at.y) ** 1.5 + 0.008 * where(at.x, at.y))) continue
      const tree = rng.chance(0.06)
        ? rng.pick(b.odd)
        : rng.chance(0.55)
          ? kind(b.trees, at)
          : rng.pick(b.trees)
      const look = {
        rot: rng.range(0, 360),
        scale: scale * rng.range(0.86, 1.14),
        layer: LAYERS.high,
      }
      c.stand(tree, at, look, pad)
    }
  }
  for (let i = 0; i < area * 0.75; i++) {
    const at = spot(0)
    const t = thick(at.x, at.y)
    // Most of them where a grove ends.
    const near = t > 0.04 && t < 0.8 ? 0.62 : 0.05
    if (!rng.chance(near * (0.3 + 0.7 * where(at.x, at.y)))) continue
    const look = { rot: rng.range(0, 360), scale: rng.range(0.6, 1.1), layer: 300 }
    c.stand(rng.pick(b.bushes), at, look, -0.04)
  }
  // Stones lie in heaps: a large one, and what broke off it.
  for (let i = 0; i < area * 0.018; i++) {
    const at = spot(0)
    for (let k = rng.int(1, 5); k > 0; k--) {
      const p = { x: at.x + rng.range(-1.5, 1.5), y: at.y + rng.range(-1.5, 1.5) }
      const scale = k === 1 ? rng.range(0.4, 0.7) : rng.range(0.6, 1.25)
      c.stand(rng.pick(b.rocks), p, { rot: rng.range(0, 360), scale, layer: LAYERS.mid }, -0.04)
    }
  }
  for (let i = 0; i < area * 0.05; i++) {
    c.stand(
      rng.pick(b.litter),
      spot(0),
      { rot: rng.range(0, 360), scale: rng.range(0.75, 1.05) },
      0.1,
    )
  }
  // Grass comes in clumps, never one tuft every so often.
  for (let i = 0; i < area * 0.07; i++) {
    const at = spot(0)
    const name = rng.pick(b.tufts)
    for (let k = rng.int(3, 8); k > 0; k--) {
      const p = { x: at.x + rng.range(-1.4, 1.4), y: at.y + rng.range(-1.4, 1.4) }
      c.stand(name, p, { rot: rng.range(0, 360), scale: rng.range(0.5, 0.95), shadow: false }, 0)
    }
  }
}
