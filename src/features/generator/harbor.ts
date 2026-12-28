import { type Vec2 } from "../map/model/types"
import { rectPoints } from "../rooms/shapes"
import { COAST_SPRITES, SHORES } from "./coast"
import { Canvas, LAYERS, smooth, type GeneratorKit } from "./canvas"
import { LEVEL, type MapDraft } from "./dungeon"
import { awayFrom, settle, split, strew, underRoof, weightOf, type Lot, type Plot } from "./lots"
import { type Resolved } from "./options"
import { ambientAt, grow, layGround, roads } from "./outdoors"
import { type Rng } from "./rng"
import { outlineOf, seaAround, vessel } from "./ship"

/** Harbors: a stone quay with its piers, ships moored to them, warehouses and taverns behind. */

const SIZES: Record<string, { w: number; h: number }> = {
  small: { w: 46, h: 46 },
  medium: { w: 62, h: 54 },
  large: { w: 82, h: 62 },
  huge: { w: 108, h: 72 },
}

/** Facing the quay. */
export const QUAY_HOUSES: Plot[] = [
  { id: "warehouse", props: [{ variant: "wood" }, { variant: "brick" }], weight: 4 },
  { id: "tavern", props: [{ variant: "harbor" }], weight: 2 },
  { id: "general-store", props: [{ variant: "port" }], weight: 2 },
  { id: "fishmonger", weight: 2 },
  { id: "pirate-tavern" },
  { id: "carpentry", props: [{ variant: "open" }] },
]
/** On the street behind it. */
export const BACK_HOUSES: Plot[] = [
  { id: "cottage", props: [{ variant: "timber" }, { variant: "log" }], weight: 5 },
  { id: "hovel", size: [8, 7], props: [{ variant: "planks" }], weight: 2 },
  { id: "inn" },
  { id: "bakery" },
  { id: "smithy" },
  { id: "cartographer" },
]
export const HARBOR_DECK = [{ id: "ship-deck" }, { id: "ship-cabin" }]
/** The large ones are moored to the piers; the rest go about. */
export const SHIPS = [
  "SRD Mounts and Vehicles/Sailing Ship",
  "SRD Mounts and Vehicles/Keelboat",
  "SRD Mounts and Vehicles/Galley",
  "SRD Mounts and Vehicles/Longship",
  "SRD Mounts and Vehicles/Warship",
]
export const QUAY_SPRITES = ["Town/Street Lamp", "Farm and Harbor/Buoy", "Town/Cart"]

const QUAY = 6.4
const PIER = 2.6

export function makeHarbor(o: Resolved, kit: GeneratorKit, rng: Rng): MapDraft {
  const { picks } = o
  const shore = SHORES[picks.biome] ?? SHORES.temperate
  const b = shore.biome
  const usual = SIZES[picks.size] ?? SIZES.medium
  const { w, h } = o.custom ? { w: o.custom.width, h: o.custom.height } : usual
  const c = new Canvas(w, h, rng, kit, LEVEL)
  const dice = rng.fork("layout")
  layGround(c, b)
  const dark = picks.time !== "day"
  // Sea enough for a ship at its pier.
  const edge = Math.round(h - Math.max(20, h * 0.42))
  c.paint(shore.sand, (_, y) => smooth(edge - 1, edge, y))
  const quay = { x: -1, y: edge - QUAY, w: w + 2, h: QUAY }
  c.pattern(rectPoints(quay), "Large Flagstones", { layer: 20, outline: true })
  c.path(
    [
      { x: -2, y: edge - 0.1 },
      { x: w + 2, y: edge - 0.1 },
    ],
    "Stone Curb",
    0.7,
    { layer: 45, smooth: 0, shadow: true },
  )
  c.takeRect(-8, edge - 0.6, w + 16, h)

  const busy = { few: 0.35, some: 0.75, many: 1 }[picks.ships] ?? 0.75
  const hulls = piers(c, edge, busy, dark, dice)
  for (const part of seaAround(w, h, edge, hulls)) c.water(part, { ...shore.sea, blend: 2.4 })

  const lots: Lot[] = []
  const props = { roof: picks.roofs === "on" }
  const row = (plots: Plot[], front: number, size: number) => {
    const list = underRoof(c, plots, props.roof)
    if (list.length === 0) return
    for (const p of split(w + 8, size, 1.5, dice)) {
      const plot = dice.weighted(list, weightOf)
      const deep = Math.min(c.recipeSize(plot.id)?.h ?? 8, 9.5)
      const at = { x: p.at - 4 + p.size / 2, y: front - deep / 2 }
      const wide = Math.min(p.size, (c.recipeSize(plot.id)?.w ?? 10) * 1.2)
      const lot = settle(c, plot, at, dice, { w: wide, h: deep, pad: 0.3, props })
      if (lot) lots.push(lot)
    }
  }
  const first = edge - QUAY - 0.9
  row(QUAY_HOUSES, first, 12)
  const street = first - 12.2
  if (street > 2) {
    const line = [
      { x: -3, y: street },
      { x: w * 0.4, y: street + 0.3 },
      { x: w + 3, y: street },
    ]
    roads(c, b, [{ line, width: 3 }])
    c.takeLine(line, 3.2)
    row(BACK_HOUSES, street - 2.4, 11)
  }
  strew(c, COAST_SPRITES.cargo, { x: 1, y: edge - 2.4, w: w - 2, h: 1.6 }, w * 1.1, dice, 0.1)
  strew(
    c,
    COAST_SPRITES.cargo,
    { x: 1, y: edge - QUAY + 0.4, w: w - 2, h: 0.8 },
    w * 0.35,
    dice,
    0.1,
  )
  for (let x = 4; x < w; x += dice.range(8, 10)) {
    const at = { x, y: edge - QUAY + 1.6 }
    if (!c.stand("Town/Street Lamp", at, {}, 0)) continue
    if (dark) c.light(at, { range: 7, intensity: 0.62, color: "#ffc37a" })
  }
  c.stand("Town/Cart", { x: w * dice.range(0.3, 0.7), y: edge - 3.8 }, { rot: 90 }, 0.2)
  c.takeRect(quay.x, quay.y, quay.w, quay.h)
  grow(c, b, {
    woods: 1.1,
    where: (x, y) => Math.min(awayFrom(lots, 0.4, 2.5)(x, y), smooth(0.5, 2, quay.y - y)),
  })
  return { canvas: c, ambient: ambientAt(picks.time, picks.biome === "snow") }
}

/** Piers every so often, with something moored on each side while there's room; gives back the hulls the sea goes around. */
function piers(c: Canvas, edge: number, busy: number, dark: boolean, rng: Rng): Vec2[][] {
  const w = c.width
  const hulls: Vec2[][] = []
  const n = Math.max(1, Math.round(w / 23))
  const long = c.height - edge - 3
  let decks = 1
  for (let i = 0; i < n; i++) {
    const x = (w * (i + 0.5)) / n + rng.range(-1.2, 1.2)
    const end = edge + long * rng.range(0.82, 0.98)
    c.path(
      [
        { x, y: edge - 0.6 },
        { x, y: end },
      ],
      "Boardwalk",
      PIER,
      { layer: 40, smooth: 0, shadow: true },
    )
    for (let y = edge + 1.4; y < end; y += 3)
      for (const s of [-1, 1])
        c.object(COAST_SPRITES.posts[0], { x: x + (s * PIER) / 2, y }, { scale: 0.8 })
    const lamp = { x: x + 0.8, y: end - 0.7 }
    c.object("Town/Street Lamp", lamp)
    if (dark) c.light(lamp, { range: 6.5, intensity: 0.62, color: "#ffc37a" })
    for (const s of [-1, 1]) {
      if (!rng.chance(busy)) continue
      if (decks > 0 && c.recipeSize("ship-deck")) {
        // One to go aboard of: a deck with everything on it.
        const size = { w: 7, h: Math.min(20, long - 1.4) }
        const hull = {
          x: x + s * (PIER / 2 + size.w / 2 + 0.6) - size.w / 2,
          y: edge + 1.2,
          ...size,
        }
        vessel(c, hull, rng.chance(0.5), "merchant", rng)
        hulls.push(outlineOf(hull))
        gangway(c, x, hull.y + hull.h * 0.5, s)
        decks--
        continue
      }
      const name = rng.pick(SHIPS)
      const size = c.size(name)
      if (size.h > long - 0.5) continue
      const at = { x: x + s * (PIER / 2 + size.w / 2 + 0.3), y: edge + 1 + size.h / 2 }
      c.object(name, at, { rot: 180, layer: 60 })
    }
  }
  for (let i = 0; i < n; i++) {
    const at = { x: (w * i) / n + rng.range(1, 3), y: edge + rng.range(2, long) }
    c.object("Farm and Harbor/Buoy", at, { rot: rng.range(0, 360) })
  }
  return hulls
}

function gangway(c: Canvas, x: number, y: number, s: number): void {
  c.path(
    [
      { x: x + s * (PIER / 2 - 0.5), y },
      { x: x + s * (PIER / 2 + 1.3), y },
    ],
    "Plank Bridge",
    1.1,
    { layer: LAYERS.wall + 5, smooth: 0, shadow: true },
  )
}
