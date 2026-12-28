import { type Vec2 } from "../map/model/types"
import { blobPoints } from "../rooms/shapes"
import { Canvas, LAYERS, smooth, type GeneratorKit } from "./canvas"
import { LEVEL, type MapDraft } from "./dungeon"
import { distanceField } from "./field"
import { type Resolved } from "./options"
import {
  ambientAt,
  BIOMES,
  crossing,
  grow,
  inOutline,
  landSize,
  layGround,
  roads,
  type Biome,
} from "./outdoors"
import { type Rng } from "./rng"
import { tread } from "./wilderness"

/** Beaches, bays and islands: land on one side, the sea on the other. */

interface Shore {
  biome: Biome
  sand: string
  wet: string
  sea: { deep: string; shallow: string }
  hut: string
}

const PALMS: Biome = {
  ...BIOMES.plains,
  ground: "Lush Grass",
  patches: [["Sandy Grass", 5, 0.24, 0.7]],
  trees: ["Trees/Palm Tree", "Trees/Palm Tree", "Trees/Forest Tree", "Trees/Wide Oak"],
  odd: ["Variants/Teal Tree"],
  bushes: ["Essentials/Bush", "Variants/Dark Fern", "Variants/Pink Flower Bush"],
  floor: "Jungle Floor",
  woods: 0.6,
}

export const SHORES: Record<string, Shore> = {
  temperate: {
    biome: { ...BIOMES.plains, woods: 0.45, trees: BIOMES.forest.trees },
    sand: "Sand",
    wet: "Wet Sand",
    sea: { deep: "#1f5f82", shallow: "#6fb3bd" },
    hut: "planks",
  },
  tropical: {
    biome: PALMS,
    sand: "White Beach Sand",
    wet: "Shell Sand",
    sea: { deep: "#137f9c", shallow: "#7fdccf" },
    hut: "planks",
  },
  snow: {
    biome: BIOMES.snow,
    sand: "Fine Gravel",
    wet: "Slush",
    sea: { deep: "#28566f", shallow: "#8fbccb" },
    hut: "planks",
  },
}

export const COAST_SPRITES = {
  /** Out in the water, away from the shore. */
  rocks: [
    "Farm and Harbor/Coast Rocks in Water",
    "Farm and Harbor/Coast Rock in Water",
    "Farm and Harbor/Rocks in Water",
  ],
  beach: [
    "Farm and Harbor/Seaweed",
    "Farm and Harbor/Crab",
    "Nature/Pebbles",
    "Cave and Ruins/Wood Debris",
    "Variants/Pebble Patch",
  ],
  boulders: [
    "Farm and Harbor/Coast Rock",
    "Farm and Harbor/Coast Rocks",
    "Farm and Harbor/Coast Rock (Long)",
  ],
  boats: [
    "Farm and Harbor/Rowboat",
    "Farm and Harbor/Green Rowboat",
    "Farm and Harbor/Sailboat",
    "Farm and Harbor/Small Boat",
  ],
  cargo: [
    "Essentials/Barrel",
    "Essentials/Crate",
    "Farm and Harbor/Fish Barrel",
    "Farm and Harbor/Net Pile",
    "Farm and Harbor/Lobster Trap",
    "Town/Rope Coil",
  ],
  posts: ["Farm and Harbor/Mooring Post", "Farm and Harbor/Bollard"],
  fishing: [
    "Farm and Harbor/Fishing Net",
    "Farm and Harbor/Beached Boat",
    "Farm and Harbor/Net Pile",
    "Farm and Harbor/Fish Pile",
    "Farm and Harbor/Lobster Trap",
    "Farm and Harbor/Fish Barrel",
    "Farm and Harbor/Oars",
  ],
  wreck: [
    "Essentials/Crate",
    "Essentials/Barrel",
    "Cave and Ruins/Wood Debris",
    "Dungeon/Broken Barrel",
    "Essentials/Chest",
    "Cave and Ruins/Torn Cloth",
    "Farm and Harbor/Rope Pile",
    "Farm and Harbor/Anchor",
  ],
  ship: ["SRD Mounts and Vehicles/Longship", "Farm and Harbor/Pier End"],
}
export const COAST_PLACES = [{ id: "camp" }, { id: "hovel" }, { id: "warehouse" }]

/** Farther than the map's edge, so the shallows of that side don't show. */
const BEYOND = 8

export function makeCoast(o: Resolved, kit: GeneratorKit, rng: Rng): MapDraft {
  const { picks } = o
  const shore = SHORES[picks.biome] ?? SHORES.temperate
  const b = shore.biome
  const { w, h } = landSize(o, rng.fork("size"))
  const c = new Canvas(w, h, rng, kit, LEVEL)
  const dice = rng.fork("layout")
  const island = picks.shape === "island"
  const bay = picks.shape === "bay"
  const coast = island
    ? null
    : crossing(
        { x: -BEYOND, y: h * (bay ? dice.range(0.7, 0.8) : dice.range(0.64, 0.73)) },
        { x: w + BEYOND, y: h * (bay ? dice.range(0.7, 0.8) : dice.range(0.64, 0.73)) },
        1.8,
        dice,
        bay
          ? [
              { x: w * 0.2, y: h * 0.7 },
              { x: w * 0.31, y: h * 0.56 },
              { x: w * 0.5, y: h * dice.range(0.46, 0.51) },
              { x: w * 0.69, y: h * 0.56 },
              { x: w * 0.8, y: h * 0.7 },
            ]
          : [{ x: w * 0.5, y: h * dice.range(0.64, 0.7) }],
      )
  const own = dice.fork("island")
  const land = island
    ? blobPoints({ x: w * 0.16, y: h * 0.15, w: w * 0.68, h: h * 0.7 }, 0.2, (...keys) =>
        own.fork(keys.join("/")).next(),
      )
    : [...(coast ?? []), { x: w + BEYOND, y: -BEYOND }, { x: -BEYOND, y: -BEYOND }]
  const isLand = (x: number, y: number) => inOutline(land, x, y)
  const toSea = distanceField(w, h, (x, y) => !isLand(x, y))
  const toLand = distanceField(w, h, isLand)
  const rough = c.noise("beach", 4)

  layGround(c, b)
  const beach = island ? 2.6 : 3.4
  c.paint(
    shore.sand,
    (x, y) => 1 - smooth(beach, beach + 1.3, toSea(x, y) + (rough(x, y) - 0.5) * 2.6),
  )
  c.paint(shore.wet, (x, y) => 1 - smooth(0.4, 1.1, toSea(x, y) + (rough(x, y) - 0.5) * 0.5))
  for (const part of seaAround(land, w, h, coast)) c.water(part, { ...shore.sea, blend: 4.5 })
  const edge = coast ?? [...land, land[0]]
  c.path(edge, "Sea Foam", 1.1, { layer: LAYERS.water + 10 })
  c.takeLine(edge, 0.5)
  waves(c, edge, isLand, dice)

  const spot = shoreSpot(edge, w, h, dice, island)
  let clear: (x: number, y: number) => number = () => 1
  if (picks.place === "dock") clear = dock(c, spot, dice)
  else if (picks.place === "shipwreck") wreck(c, spot, dice, toSea)
  else if (picks.place === "fishing") clear = fishing(c, spot, dice, shore, toSea)
  else if (picks.place === "camp") clear = camp(c, spot, dice, b.road)
  if (coast && picks.place !== "none") {
    const from = {
      x: spot.x,
      y: Math.max(1, spot.y - ({ dock: 0.5, camp: 9.4 }[picks.place] ?? 4)),
    }
    const line = crossing(from, { x: spot.x + dice.range(-7, 7), y: -2 }, 1.2, dice)
    roads(c, b, [{ line, width: 2 }], b.road)
  }

  for (let i = 0; i < w * h * 0.25; i++) {
    const at = { x: dice.range(0, w), y: dice.range(0, h) }
    const sea = toLand(at.x, at.y)
    const ashore = toSea(at.x, at.y)
    const look = { rot: dice.range(0, 360), scale: dice.range(0.7, 1.1) }
    if (sea > 1.4 && dice.chance(0.022)) {
      // Rocks come in reefs, never one here and one there.
      for (let k = dice.int(3, 8); k > 0; k--) {
        const p = { x: at.x + dice.range(-2, 2), y: at.y + dice.range(-1.3, 1.3) }
        const scale = dice.range(0.6, 1.5)
        if (toLand(p.x, p.y) > 0.8)
          c.stand(dice.pick(COAST_SPRITES.rocks), p, { rot: dice.range(0, 360), scale }, -0.05)
      }
    } else if (ashore > 0.3 && ashore < beach && dice.chance(0.42)) {
      c.stand(
        dice.pick(dice.chance(0.3) ? COAST_SPRITES.boulders : COAST_SPRITES.beach),
        at,
        look,
        0.3,
      )
    }
  }
  // Everything that grows keeps off the water and most of the sand.
  for (let x = 0; x < w; x++)
    for (let y = 0; y < h; y++) if (toLand(x + 0.5, y + 0.5) > 0) c.takeRect(x, y, 1, 1)
  grow(c, b, {
    woods: { open: 0.55, normal: 1, thick: 1.35 }[picks.density],
    where: (x, y) => Math.min(clear(x, y), smooth(beach - 0.6, beach + 1.6, toSea(x, y))),
  })
  return { canvas: c, ambient: ambientAt(picks.time, picks.biome === "snow") }
}

/** Waves on their way in: broken lines of foam that follow the shore. */
function waves(c: Canvas, edge: Vec2[], isLand: (x: number, y: number) => boolean, rng: Rng): void {
  for (const [off, width] of [
    [1.5, 0.7],
    [3.1, 0.55],
  ]) {
    let run: Vec2[] = []
    let left = rng.int(5, 11)
    const flush = () => {
      if (run.length > 3)
        c.path(run, "Sea Foam", width, { layer: LAYERS.water + 5, start: "fade", ends: "fade" })
      run = []
    }
    edge.forEach((p, i) => {
      const q = edge[Math.min(edge.length - 1, i + 1)]
      const o = edge[Math.max(0, i - 1)]
      const len = Math.hypot(q.x - o.x, q.y - o.y) || 1
      const n = { x: -(q.y - o.y) / len, y: (q.x - o.x) / len }
      const side = isLand(p.x + n.x * 0.4, p.y + n.y * 0.4) ? -1 : 1
      const at = { x: p.x + n.x * off * side, y: p.y + n.y * off * side }
      if (--left > 0 && !isLand(at.x, at.y)) run.push(at)
      else {
        flush()
        if (left < -rng.int(2, 6)) left = rng.int(5, 12)
      }
    })
    flush()
  }
}

/** The sea, as outlines with no holes: around an island, two halves that overlap. */
function seaAround(land: Vec2[], w: number, h: number, coast: Vec2[] | null): Vec2[][] {
  if (coast) return [[...coast, { x: w + BEYOND, y: h + BEYOND }, { x: -BEYOND, y: h + BEYOND }]]
  const west = extreme(land, (p) => p.x)
  const east = extreme(land, (p) => -p.x)
  const walk = (from: number, to: number) => {
    const out: Vec2[] = []
    for (let i = from; ; i = (i + 1) % land.length) {
      out.push(land[i])
      if (i === to) return out
    }
  }
  const one = walk(west, east)
  const two = walk(east, west)
  const mean = (l: Vec2[]) => l.reduce((s, p) => s + p.y, 0) / l.length
  const [top, bottom] = mean(one) < mean(two) ? [one, two] : [two, one]
  const half = (line: Vec2[], y: number, over: number): Vec2[] => {
    const l = line[0].x < line[line.length - 1].x ? line : [...line].reverse()
    const [a, z] = [l[0], l[l.length - 1]]
    // A little past the middle, so the two halves are one.
    return [
      { x: -BEYOND, y: a.y + over },
      { x: a.x - 0.6, y: a.y + over },
      ...l,
      { x: z.x + 0.6, y: z.y + over },
      { x: w + BEYOND, y: z.y + over },
      { x: w + BEYOND, y },
      { x: -BEYOND, y },
    ]
  }
  return [half(top, -BEYOND, 0.6), half(bottom, h + BEYOND, -0.6)]
}

const extreme = (points: Vec2[], by: (p: Vec2) => number) => {
  let best = 0
  points.forEach((p, i) => {
    if (by(p) < by(points[best])) best = i
  })
  return best
}

/** Where on the shore something is: by the middle, the sea below it. */
function shoreSpot(edge: Vec2[], w: number, h: number, rng: Rng, island: boolean): Vec2 {
  const x = w * rng.range(0.42, 0.58)
  const low = edge.filter((p) => (island ? p.y > h / 2 : true))
  return low.reduce((a, b) => (Math.abs(b.x - x) < Math.abs(a.x - x) ? b : a))
}

const around = (at: Vec2, w: number, h: number) => (x: number, y: number) =>
  smooth(
    0.6,
    3,
    Math.hypot(Math.max(0, Math.abs(x - at.x) - w / 2), Math.max(0, Math.abs(y - at.y) - h / 2)),
  )

/** A pier out to deep water, with boats moored on both sides. */
function dock(c: Canvas, spot: Vec2, rng: Rng) {
  const out = Math.min(c.height - spot.y - 1.2, rng.range(7.5, 9.5))
  const top = spot.y - 2.4
  const end = spot.y + out
  const arm = rng.range(3.2, 4.4)
  const plank = (a: Vec2, b: Vec2, width: number) =>
    c.path([a, b], "Boardwalk", width, { layer: 40, smooth: 0, shadow: true })
  plank({ x: spot.x - 5.5, y: top }, { x: spot.x + 5.5, y: top }, 2.4)
  plank({ x: spot.x, y: top + 1 }, { x: spot.x, y: end }, 2)
  plank({ x: spot.x - arm, y: end - 0.4 }, { x: spot.x + arm, y: end - 0.4 }, 1.8)
  for (let y = spot.y + 1.6; y < end - 1.6; y += 2.4) {
    for (const s of [-1, 1])
      c.object(COAST_SPRITES.posts[0], { x: spot.x + s * 0.95, y }, { scale: 0.8 })
  }
  c.takeRect(spot.x - 1.2, spot.y - 2, 2.4, out + 2)
  c.takeRect(spot.x - arm, end - 1.4, arm * 2, 2)
  for (const s of [-1, 1]) {
    const name = rng.pick(COAST_SPRITES.boats)
    const size = c.size(name)
    const at = { x: spot.x + s * (1.35 + size.w / 2), y: (spot.y + end) / 2 + rng.range(-0.3, 0.4) }
    c.object(name, at, { rot: rng.range(-6, 6) + (s > 0 ? 0 : 180) })
    c.take(c.boxAt(name, at, {}, 0.2))
  }
  for (let i = 0; i < 40; i++) {
    const at = { x: spot.x + rng.range(-5, 5), y: top + rng.range(-0.75, 0.75) }
    if (Math.abs(at.x - spot.x) > 1.4 && rng.chance(0.5)) {
      c.stand(rng.pick(COAST_SPRITES.cargo), at, { rot: rng.range(-12, 12), scale: 0.9 })
    }
  }
  c.takeRect(spot.x - 5.7, top - 1.3, 11.4, 2.6)
  return around({ x: spot.x, y: top }, 12, 3)
}

function wreck(c: Canvas, spot: Vec2, rng: Rng, toSea: (x: number, y: number) => number): void {
  const ship = COAST_SPRITES.ship[0]
  const { w, h } = c.size(ship)
  const scale = 9.5 / Math.max(w, h)
  const at = { x: spot.x, y: spot.y + 1.2 }
  const look = { rot: rng.range(52, 72) * (rng.chance(0.5) ? 1 : -1), scale, layer: LAYERS.mid }
  c.object(ship, at, look)
  c.take(c.boxAt(ship, at, look))
  for (let i = 0; i < 26; i++) {
    const p = { x: at.x + rng.range(-9, 9), y: at.y - rng.range(-1, 4) }
    if (toSea(p.x, p.y) < 0.9) continue
    c.stand(rng.pick(COAST_SPRITES.wreck), p, { rot: rng.range(0, 360) }, 0.2)
  }
}

function camp(c: Canvas, spot: Vec2, rng: Rng, ground: string) {
  const at = { x: spot.x, y: spot.y - 6.2 }
  const box = { w: 9, h: 8 }
  const put = c.building("camp", at, box, {
    seed: rng.int(1, 99999),
    props: { trees: false },
  })
  if (put) tread(c, put, at, box, ground)
  c.takeRect(at.x - 4.5, at.y - 4, 9, 8)
  return around(at, 9, 8)
}

function fishing(
  c: Canvas,
  spot: Vec2,
  rng: Rng,
  shore: Shore,
  toSea: (x: number, y: number) => number,
) {
  const clears: ((x: number, y: number) => number)[] = []
  for (const s of [-1, 0, 1]) {
    const at = { x: spot.x + s * rng.range(8, 9), y: spot.y - 7 - (s === 0 ? 1.4 : 0) }
    const [w, h] = [rng.int(5, 6), 5]
    if (toSea(at.x, at.y + h / 2) < 1.4) continue
    c.building("hovel", at, { w, h }, { seed: rng.int(1, 99999), props: { variant: shore.hut } })
    c.takeRect(at.x - w / 2 - 0.5, at.y - h / 2 - 0.5, w + 1, h + 1)
    clears.push(around(at, w, h))
  }
  for (let i = 0; i < 90; i++) {
    const p = { x: spot.x + rng.range(-11, 11), y: spot.y - rng.range(0.6, 4) }
    if (toSea(p.x, p.y) > 0.9 && rng.chance(0.4))
      c.stand(rng.pick(COAST_SPRITES.fishing), p, { rot: rng.range(-25, 25) }, 0.25)
  }
  return (x: number, y: number) => Math.min(1, ...clears.map((f) => f(x, y)))
}
