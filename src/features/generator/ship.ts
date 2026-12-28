import { type Vec2 } from "../map/model/types"
import { type PropValues } from "../rooms/recipe"
import { type Rect } from "../rooms/shapes"
import { Canvas, distanceTo, LAYERS, type GeneratorKit } from "./canvas"
import { COAST_SPRITES, SHORES } from "./coast"
import { LEVEL, type MapDraft } from "./dungeon"
import { type Gap, raise, type Unit } from "./floorplan"
import { known } from "./lots"
import { type Resolved } from "./options"
import { type Rng } from "./rng"

/** Ships at sea: the deck, what's below it, and whatever they've run into. */

const SEAS: Record<string, { deep: string; shallow: string; ambient: string }> = {
  day: { ...SHORES.temperate.sea, ambient: "#ffffff" },
  dusk: { ...SHORES.temperate.sea, ambient: "#eccab6" },
  night: { ...SHORES.temperate.sea, ambient: "#7983ae" },
}
const STORM = { deep: "#22424f", shallow: "#3f6673", ambient: "#a3b0c0" }

const SIZES: Record<string, { map: [number, number]; ship: [number, number] }> = {
  small: { map: [32, 20], ship: [22, 7] },
  medium: { map: [44, 28], ship: [31, 9] },
  large: { map: [56, 36], ship: [40, 11] },
  huge: { map: [72, 46], ship: [52, 14] },
}

export const SHIP_ROOMS = ["ship-deck", "ship-cabin"].map((id) => ({ id }))
export const HOLD_ROOMS = [
  { id: "dungeon-storage" },
  { id: "kitchen" },
  { id: "barracks" },
  { id: "prison" },
  { id: "treasury" },
]
export const SEA_SPRITES = [
  "Farm and Harbor/Rowboat",
  "Farm and Harbor/Small Boat",
  "SRD Mounts and Vehicles/Longship",
  "Weapons and War/Longsword",
  "Cave and Ruins/Blood Splatter Large",
  "Dungeon/Trapdoor",
  "Town/Ladder",
  "Dungeon/Broken Barrel",
  "Cave and Ruins/Wood Debris",
  "Essentials/Crate",
]

export function makeShip(o: Resolved, kit: GeneratorKit, rng: Rng): MapDraft {
  const { picks } = o
  const s = SIZES[picks.size] ?? SIZES.medium
  const boarded = picks.event === "boarding"
  const w = o.custom?.width ?? s.map[0]
  const h = o.custom?.height ?? s.map[1] + (boarded ? Math.round(s.ship[1] * 0.7) : 0)
  const c = new Canvas(w, h, rng, kit, LEVEL)
  const dice = rng.fork("layout")
  const sea = picks.event === "storm" ? STORM : (SEAS[picks.time] ?? SEAS.day)
  c.paint("Sand", 1)
  const k = Math.min(1, (w - 4) / s.ship[0], (h - 4) / (s.ship[1] * (boarded ? 2.2 : 1)))
  const [long, wide] = [s.ship[0] * k, s.ship[1] * k]
  const hull: Rect = {
    x: (w - long) / 2,
    y: boarded ? h / 2 - wide * 0.08 : (h - wide) / 2,
    w: long,
    h: wide,
  }
  const pale = picks.theme === "pale"
  const hatch = vessel(c, hull, pale, picks.theme, dice)
  let other: Rect | undefined
  if (boarded) {
    const size = { w: long * 0.86, h: wide * 0.88 }
    other = {
      x: hull.x + long * dice.range(0.02, 0.12),
      y: hull.y - 1.9 - size.h,
      ...size,
    }
    vessel(c, other, !pale, "pirate", dice)
    boarding(c, other, hull, dice)
  }
  const hulls = [...(other ? [other] : []), hull].map((r) => outlineOf(r))
  for (const part of seaAround(w, h, -BEYOND, hulls))
    c.water(part, { deep: sea.deep, shallow: sea.shallow, blend: 1.2, border: false })
  waves(c, [hull, ...(other ? [other] : [])], picks.event, dice)
  const below = picks.hold === "yes" ? hold(c, hull, pale, hatch, rng.fork("hold")) : undefined
  if (below) c.object("Dungeon/Trapdoor", hatch, { layer: LAYERS.mid })
  return { canvas: c, below, ambient: sea.ambient }
}

/** Farther than the map's edge, so no shore shows there. */
const BEYOND = 8

/**
 * The sea from `top` down with room for the hulls (one below the other): water
 * is drawn over every floor, so it can't go under them. In stretches, from the
 * low side of a hull to the high side of the next.
 */
export function seaAround(w: number, h: number, top: number, hulls: readonly Vec2[][]): Vec2[][] {
  /** One side of a hull from west to east, and on to the edges, `over` past its ends. */
  const side = (hull: Vec2[], low: boolean, over: number): Vec2[] => {
    const at = (by: (p: Vec2) => number) =>
      hull.reduce((best, p, i) => (by(p) < by(hull[best]) ? i : best), 0)
    const walk = (from: number, to: number) => {
      const n = (to - from + hull.length) % hull.length
      return Array.from({ length: n + 1 }, (_, k) => hull[(from + k) % hull.length])
    }
    const [west, east] = [at((p) => p.x), at((p) => -p.x)]
    const mean = (l: Vec2[]) => l.reduce((sum, p) => sum + p.y, 0) / l.length
    const ways = [walk(west, east), walk(east, west).reverse()].sort((a, z) => mean(a) - mean(z))
    const line = ways[low ? 1 : 0]
    const [a, z] = [line[0], line[line.length - 1]]
    return [
      { x: -BEYOND, y: a.y + over },
      { x: a.x - 0.6, y: a.y + over },
      ...line,
      { x: z.x + 0.6, y: z.y + over },
      { x: w + BEYOND, y: z.y + over },
    ]
  }
  const flat = (y: number) => [
    { x: -BEYOND, y },
    { x: w + BEYOND, y },
  ]
  const lines = [
    [flat(top), hulls[0] ? side(hulls[0], false, 0.6) : flat(h + BEYOND)],
    ...hulls.map((hull, i) => [
      side(hull, true, -0.6),
      hulls[i + 1] ? side(hulls[i + 1], false, 0.6) : flat(h + BEYOND),
    ]),
  ]
  return lines.map(([from, to]) => [...from, ...[...to].reverse()])
}

/** The hull's outline between two spots of its length (0 the stern, 1 the bow), bow to the right or down. */
export function outlineOf(r: Rect, from = 0, to = 1): Vec2[] {
  const down = r.h > r.w
  const half = (t: number) => {
    if (t < 0.1) return 0.36 + 1.4 * t
    if (t <= 0.62) return 0.5
    // Rounded off to the bow.
    const u = (t - 0.62) / 0.38
    return 0.5 * Math.sqrt(Math.max(0, 1 - u ** 2.2))
  }
  const marks = [0, 0.1, 0.62, 0.7, 0.77, 0.83, 0.88, 0.92, 0.955, 0.98, 1]
  const cuts = [from, ...marks.filter((m) => m > from && m < to), to]
  const at = (t: number, s: number) =>
    down
      ? { x: r.x + r.w * (0.5 - s * half(t)), y: r.y + r.h * t }
      : { x: r.x + r.w * t, y: r.y + r.h * (0.5 + s * half(t)) }
  const top = cuts.map((t) => at(t, -1))
  const bottom = cuts.map((t) => at(t, 1)).reverse()
  return [...top, ...bottom].filter((p, i, all) => {
    const q = all[(i + 1) % all.length]
    return Math.hypot(p.x - q.x, p.y - q.y) > 0.05
  })
}

const STERN = 0.24

/** A ship seen from above; gives back where its hatch is. */
export function vessel(c: Canvas, r: Rect, pale: boolean, theme: string, rng: Rng): Vec2 {
  const wall = pale ? "Light Plank Wall" : "Dark Plank Wall"
  const down = r.h > r.w
  const along = (t: number) =>
    down ? { x: r.x + r.w / 2, y: r.y + r.h * t } : { x: r.x + r.w * t, y: r.y + r.h / 2 }
  const door = along(STERN)
  // By the rail, out of the way of the mast and of what's stowed below.
  const hatch = { x: r.x + r.w * 0.47, y: r.y + 1.5 }
  const cabin = outlineOf(r, 0, STERN)
  const deck = outlineOf(r, STERN)
  // Wood under both, so nothing shows between them.
  c.floor(outlineOf(r), pale ? "Pale Ship Deck" : "Ship Deck")
  const common = { wall, rotation: down ? 180 : 90 }
  c.room("ship-deck", deck, {
    ...common,
    seed: rng.int(1, 99999),
    props: { variant: pale ? "pale" : "oak", water: false, guns: Math.max(r.w, r.h) > 28 ? 6 : 4 },
    openings: [
      { at: door, item: "Oak Plank Door", width: 1, clear: 1.6 },
      ...(down ? [] : [{ at: { x: hatch.x, y: r.y }, width: 1.4, clear: 2.4 }]),
    ],
  })
  c.room("ship-cabin", cabin, {
    ...common,
    seed: rng.int(1, 99999),
    props: { variant: theme === "pirate" ? "pirate" : pale ? "merchant" : "navy" },
    openings: [{ at: door, width: 1, clear: 1.4 }],
  })
  c.takePolygon(outlineOf(r), 0.6)
  return hatch
}

/** Planks from one rail to the other, and those who fell on the way. */
function boarding(c: Canvas, a: Rect, b: Rect, rng: Rng): void {
  const from = Math.max(a.x, b.x) + a.w * 0.3
  const span = a.w * 0.34
  const [top, low] = [a.y + a.h, b.y]
  for (let i = 0; i < 3; i++) {
    const x = from + (span * (i + 0.5)) / 3 + rng.range(-0.6, 0.6)
    c.path(
      [
        { x, y: top - 0.8 },
        { x: x + rng.range(-0.4, 0.4), y: low + 0.8 },
      ],
      "Plank Bridge",
      1,
      { layer: LAYERS.wall + 10, smooth: 0, shadow: true },
    )
  }
  for (let i = 0; i < 8; i++) {
    const at = { x: from + rng.next() * span, y: rng.pick([top - 1.8, low + 1.8]) }
    c.object(SEA_SPRITES[rng.chance(0.3) ? 4 : 3], at, { rot: rng.range(0, 360) })
  }
}

/** What's in the water: foam along the hulls and behind them, and whatever the day brings. */
function waves(c: Canvas, hulls: Rect[], event: string, rng: Rng): void {
  const foam = (line: Vec2[], width: number) =>
    c.path(line, "Sea Foam", width, { layer: 30, ends: "fade", start: "fade" })
  for (const r of hulls) {
    const grown = { x: r.x - 0.2, y: r.y - 0.3, w: r.w + 0.7, h: r.h + 0.6 }
    const all = outlineOf(grown)
    foam([...all, all[0]], 0.9)
    // The wake, wider the further behind.
    for (const s of [-1, 1]) {
      const y = r.y + r.h / 2
      foam(
        [0, 0.3, 0.65, 1].map((t) => ({
          x: r.x - 0.2 - t * (r.x + 3),
          y: y + s * (r.h * 0.34 + t * 2.6) + rng.range(-0.2, 0.2),
        })),
        0.8,
      )
    }
  }
  const [w, h] = [c.width, c.height]
  const rough = event === "storm" ? 0.05 : 0.012
  const clear = (p: Vec2, d: number) =>
    hulls.every((r) => distanceTo(p, outlineOf(r), true) > d && !within(r, p))
  for (let i = 0; i < w * h * rough; i++) {
    const at = { x: rng.range(-2, w), y: rng.range(1, h - 1) }
    const long = rng.range(2.5, event === "storm" ? 7 : 4)
    if (!clear(at, 2) || !clear({ x: at.x + long, y: at.y }, 2)) continue
    const lift = rng.range(0.3, 0.8)
    foam(
      [0, 0.33, 0.66, 1].map((t) => ({
        x: at.x + long * t,
        y: at.y - Math.sin(t * Math.PI) * lift,
      })),
      event === "storm" ? 0.9 : 0.5,
    )
  }
  if (event === "reef") {
    for (let i = 0; i < w * h * 0.22; i++) {
      const at = { x: rng.range(0, w), y: rng.range(0, h) }
      // Thicker ahead, where the ship is going.
      const thick =
        0.12 + 0.5 * Math.max(0, at.x / w - 0.35) + (at.y < 3 || at.y > h - 3 ? 0.25 : 0)
      if (!rng.chance(thick) || !clear(at, 1)) continue
      const look = { rot: rng.range(0, 360), scale: rng.range(0.7, 1.3) }
      c.stand(rng.pick(COAST_SPRITES.rocks), at, look, 0.3)
    }
  }
  const adrift = event === "open" ? SEA_SPRITES.slice(0, 2) : SEA_SPRITES.slice(7)
  const n = event === "open" ? 2 : 9
  for (let i = 0; i < 60; i++) {
    const at = { x: rng.range(2, w - 2), y: rng.range(2, h - 2) }
    if (c.entities.length > 0 && i < n * 3 && clear(at, 2.4) && rng.chance(0.4))
      c.stand(rng.pick(adrift), at, { rot: rng.range(0, 360), scale: 0.9 }, 0.5)
  }
}

const within = (r: Rect, p: Vec2) => p.x > r.x && p.x < r.x + r.w && p.y > r.y && p.y < r.y + r.h

/** Below deck: stores, hammocks, and whoever travels against their will. */
function hold(up: Canvas, r: Rect, pale: boolean, hatch: Vec2, rng: Rng): Canvas {
  const c = new Canvas(up.width, up.height, rng, up.kit, "level-2")
  c.paint("Shadow Ground", 1)
  const look = {
    wall: pale ? "Light Plank Wall" : "Dark Plank Wall",
    floor: pale ? "Pine Planks" : "Worn Dark Planks",
  }
  c.floor(outlineOf(r), look.floor)
  c.wall(outlineOf(r), look.wall, true)
  // Straight rooms inside the curved hull: what's between is its ribs.
  const [x, y] = [r.x + r.w * 0.1, r.y + 0.35]
  const [len, h] = [r.w * 0.6, r.h - 0.7]
  const cuts = r.w > 26 ? [0, 0.24, 0.72, 1] : [0, 0.34, 1]
  const last = known(c, HOLD_ROOMS.slice(3))
  const ids = [
    "kitchen",
    "dungeon-storage",
    ...(cuts.length > 3 ? [rng.pick(last)?.id ?? "barracks"] : []),
  ]
  const props: PropValues[] = [{ variant: "rustic", windows: false }, { variant: "store" }, {}]
  const units: Unit[] = ids.map((id, i) => ({
    x: x + len * cuts[i],
    y,
    w: len * (cuts[i + 1] - cuts[i]),
    h,
    recipe: id,
    props: props[i],
    floor: look.floor,
  }))
  const gaps: Gap[] = [...units.slice(1).map((u) => u.x), x + len].map((at) => ({
    at: { x: at, y: y + h / 2 },
    item: "Oak Plank Door",
  }))
  gaps.push({ at: { x: hatch.x, y }, clear: 2.4, width: 1.4 })
  gaps.push({ at: { x, y: y + h / 2 }, item: "Oak Plank Door" })
  raise(c, units, gaps, look, rng)
  for (const [from, to, door] of [
    [0.02, 0.1, x],
    [0.7, 0.98, x + len],
  ])
    c.room("dungeon-storage", outlineOf(r, from, to), {
      seed: rng.int(1, 99999),
      props: { variant: "store" },
      openings: [{ at: { x: door, y: y + h / 2 }, width: 1, clear: 1.2 }],
      rotation: 90,
      // The hull has its floor and its sides already.
      wall: false,
      floor: false,
    })
  c.object("Town/Ladder", hatch, { layer: LAYERS.mid })
  return c
}
