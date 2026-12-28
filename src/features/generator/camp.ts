import { type Vec2 } from "../map/model/types"
import { blobPoints, facing } from "../rooms/shapes"
import { Canvas, distanceTo, LAYERS, smooth, type GeneratorKit } from "./canvas"
import { LEVEL, type MapDraft } from "./dungeon"
import { known, settle, type Lot, type Plot } from "./lots"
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
} from "./outdoors"
import { type Rng } from "./rng"

/** Camps: tents around a fire, behind a palisade or out in the open. */

interface CampTheme {
  /** The one that stands out, across from the way in. */
  lead: { name: string; scale: number }
  tents: string[]
  color: string[]
  /** Larger things, one of each at most. */
  yards: Plot[]
  stuff: string[]
  fence: string
  /** How neatly the tents stand: 0 in rows, 1 any way. */
  loose: number
}

const COMMON = [
  "Essentials/Crate",
  "Essentials/Barrel",
  "Camp and Travel/Firewood Bundle",
  "Storage and Kitchen/Sack Pile",
  "Camp and Travel/Blanket Roll",
  "Camp and Travel/Backpack",
]

export const CAMP_THEMES: Record<string, CampTheme> = {
  military: {
    lead: { name: "Weapons and War/Military Tent", scale: 1.9 },
    tents: ["Weapons and War/Military Tent", "Camp and Travel/Ridge Tent"],
    color: ["#8f2a2a", "#2b4f8a", "#3f6b35"],
    yards: [
      { id: "training-yard", size: [10, 8] },
      { id: "animal-pen", size: [8, 6], props: [{ animals: "horses" }] },
    ],
    stuff: [
      ...COMMON,
      "Weapons and War/Weapon Rack",
      "Weapons and War/Spear Stand",
      "Weapons and War/Arrows",
      "Weapons and War/Armor Stand",
      "Weapons and War/War Drum",
    ],
    fence: "Palisade Wall",
    loose: 0,
  },
  bandits: {
    lead: { name: "Camp and Travel/Round Tent", scale: 1.5 },
    tents: [
      "Camp and Travel/Tarp Shelter",
      "Camp and Travel/Lean-to",
      "Camp and Travel/Ridge Tent",
      "Camp and Travel/Tarp Shelter",
    ],
    color: ["#5a4632", "#4d5a38", "#6b3a30"],
    yards: [{ id: "animal-pen", size: [7, 6], props: [{ animals: "horses" }] }],
    stuff: [
      ...COMMON,
      "Essentials/Chest",
      "Town/Broken Cart",
      "Weapons and War/Longsword",
      "Tavern and Treasure/Ale Mug",
      "Cave and Ruins/Wood Debris",
    ],
    fence: "Dark Palisade",
    loose: 1,
  },
  nomads: {
    lead: { name: "Camp and Travel/Round Tent", scale: 1.9 },
    tents: ["Camp and Travel/Round Tent", "Town/Covered Wagon", "Camp and Travel/Ridge Tent"],
    color: ["#a2542c", "#2f6f78", "#7a3a6a"],
    yards: [
      { id: "yurt" },
      { id: "yurt" },
      {
        id: "animal-pen",
        size: [9, 7],
        props: [{ animals: "sheep" }, { animals: "horses" }, { animals: "mixed" }],
      },
    ],
    stuff: [
      ...COMMON,
      "Decor and Castle/Floor Cushion",
      "Storage and Kitchen/Basket",
      "Town/Cart",
      "Town/Laundry Line",
      "Camp and Travel/Saddle",
    ],
    fence: "Wattle Fence",
    loose: 0.6,
  },
  hunters: {
    lead: { name: "Weapons and War/Military Tent", scale: 1.4 },
    tents: ["Camp and Travel/Ridge Tent", "Camp and Travel/Lean-to"],
    color: ["#5b4a30", "#4a5a3a", "#6a5238"],
    yards: [
      { id: "archery-range" },
      { id: "animal-pen", size: [7, 6], props: [{ animals: "horses" }] },
    ],
    stuff: [
      ...COMMON,
      "Weapons and War/Bow",
      "Weapons and War/Quiver",
      "Camp and Travel/Sleeping Fur",
      "Farm and Harbor/Hound",
      "Essentials/Bench",
    ],
    fence: "Thin Palisade",
    loose: 0.5,
  },
}
export const CAMP_SPRITES = [
  "Camp and Travel/Cooking Fire",
  "Camp and Travel/Log Seat",
  "Cave and Ruins/Standing Torch",
]

export function makeCamp(o: Resolved, kit: GeneratorKit, rng: Rng): MapDraft {
  const { picks } = o
  const t = CAMP_THEMES[picks.theme] ?? CAMP_THEMES.military
  const b = BIOMES[picks.biome] ?? BIOMES.forest
  const land = landSize(o, rng.fork("size"))
  // Any smaller there's no room for the tents.
  const { w, h } = o.custom ? land : { w: Math.max(land.w, 29), h: Math.max(land.h, 23) }
  const c = new Canvas(w, h, rng, kit, LEVEL)
  const dice = rng.fork("layout")
  layGround(c, b)
  const mid = { x: w / 2, y: h * 0.47 }
  const [rx, ry] = [Math.min(w * 0.38, 24), h * 0.38]
  const ring = blobPoints(
    { x: mid.x - rx, y: mid.y - ry, w: 2 * rx, h: 2 * ry },
    0.05,
    (...keys) => dice.fork(keys.join("/")).next(),
    26,
  )
  // The way in is the lowest of its points.
  const low = ring.reduce((best, p, i) => (p.y > ring[best].y ? i : best), 0)
  const gate = ring[low]
  const inside = (x: number, y: number) => inOutline(ring, x, y)
  const rough = c.noise("camp ground", 2)
  const deep = (x: number, y: number) =>
    (inside(x, y) ? -1 : 1) * distanceTo({ x, y }, ring, true) + (rough(x, y) - 0.5) * 1.6
  c.paint(b.roadEdge, (x, y) => (1 - smooth(-1.6, 1.2, deep(x, y))) * 0.8)
  const way = crossing(
    { x: (mid.x + gate.x) / 2, y: mid.y + 3.6 },
    { x: gate.x + dice.range(-5, 5), y: h + 3 },
    0.6,
    dice,
    [gate],
  )
  roads(c, b, [{ line: way, width: 2.4 }])

  const worn = c.noise("worn", 5)
  c.paint(b.road, (x, y) =>
    deep(x, y) > -0.8
      ? 0
      : 0.8 *
        smooth(
          0.36,
          0.62,
          worn(x, y) + 0.45 * (1 - smooth(2, 7, Math.hypot(x - mid.x, y - mid.y))),
        ),
  )
  const fenced = picks.fence === "yes"
  if (fenced) {
    const open = [...ring.slice(low + 1), ...ring.slice(0, low)]
    const near = (p: Vec2) => ({
      x: gate.x + (p.x - gate.x) * 0.45,
      y: gate.y + (p.y - gate.y) * 0.45,
    })
    const line = [near(open[0]), ...open, near(open[open.length - 1])]
    c.wall(line, t.fence)
    c.takeLine(line, 1)
    for (const p of [line[0], line[line.length - 1]]) torch(c, { x: p.x, y: p.y + 0.9 })
  }

  // The fire, and seats around it.
  c.object("Camp and Travel/Cooking Fire", mid, { scale: 1.5 })
  c.light(mid, { range: 9, intensity: picks.biome === "snow" ? 0.4 : 0.7, color: "#ff9a48" })
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * 2 * Math.PI + 0.5
    const at = { x: mid.x + Math.cos(a) * 2.6, y: mid.y + Math.sin(a) * 2.6 }
    c.object("Camp and Travel/Log Seat", at, { rot: (a * 180) / Math.PI + 90 })
  }
  c.take({ ...mid, w: 7, h: 7, rot: 45 })

  const color = dice.pick(t.color)
  const lead = { x: mid.x + dice.range(-1, 1), y: mid.y - ry * 0.66 }
  c.stand(t.lead.name, lead, { scale: t.lead.scale * 1.25, color, layer: LAYERS.high }, 0.4)
  const lots: Lot[] = []
  const fits = (at: Vec2, half: number) => {
    const d = facing({ x: mid.x - at.x, y: mid.y - at.y })
    const a = (d * Math.PI) / 180
    return [-1, 1].every((s) =>
      [-1, 1].every((q) => {
        const [u, v] = [s * half, q * half]
        const p = {
          x: at.x + u * Math.cos(a) - v * Math.sin(a),
          y: at.y + u * Math.sin(a) + v * Math.cos(a),
        }
        return inside(p.x, p.y) && distanceTo(p, ring, true) > 0.7
      }),
    )
  }
  const squares = [-1, 1].flatMap((s) => [
    { x: mid.x + s * rx * 0.58, y: mid.y + ry * 0.1 },
    { x: mid.x + s * rx * 0.48, y: mid.y + ry * 0.45 },
    { x: mid.x + s * rx * 0.5, y: mid.y - ry * 0.4 },
  ])
  const most = Math.min(rx, ry) > 14 ? 3 : Math.min(rx, ry) > 9.5 ? 2 : 0
  for (const plot of known(c, t.yards)) {
    if (lots.length >= most) break
    const size = c.recipeSize(plot.id)
    const k = Math.min(1, ry / 14)
    const [pw, ph] = [(plot.size?.[0] ?? size?.w ?? 8) * k, (plot.size?.[1] ?? size?.h ?? 8) * k]
    const half = (pw + ph) / 4
    dice.shuffle(squares).some((at) => {
      const lot = fits(at, half * 0.92) ? settle(c, plot, at, dice, { w: pw, h: ph }) : null
      if (lot) lots.push(lot)
      return lot
    })
  }
  pitch(c, t, mid, { rx, ry }, color, fits, dice)
  for (let i = 0; i < rx * ry * 0.9; i++) {
    const a = dice.range(0, 2 * Math.PI)
    const k = dice.range(0.3, 0.92)
    const at = { x: mid.x + Math.cos(a) * rx * k, y: mid.y + Math.sin(a) * ry * k }
    if (fits(at, 0.5) && dice.chance(0.5))
      c.stand(dice.pick(t.stuff), at, { rot: dice.range(0, 360), color: undefined }, 0.25)
  }
  for (const s of [-1, 1]) torch(c, { x: lead.x + s * 3.6, y: lead.y + 2.2 })
  c.takePolygon(ring, 0.4)
  grow(c, b, {
    woods: { open: 0.55, normal: 1.1, thick: 1.45 }[picks.density],
    where: (x, y) => smooth(0.8, 3, distanceTo({ x, y }, ring, true)),
  })
  return { canvas: c, ambient: ambientAt(picks.time, picks.biome === "snow") }
}

function torch(c: Canvas, at: Vec2): void {
  if (c.stand("Cave and Ruins/Standing Torch", at, {}, 0))
    c.light(at, { range: 5, intensity: 0.6, color: "#ffb668" })
}

/** Tents in rings, each looking at the fire. */
function pitch(
  c: Canvas,
  t: CampTheme,
  mid: Vec2,
  { rx, ry }: { rx: number; ry: number },
  color: string,
  fits: (at: Vec2, half: number) => boolean,
  rng: Rng,
): void {
  for (const k of [0.78, 0.46]) {
    const [ax, ay] = [rx * k, ry * k]
    if (Math.min(ax, ay) < 4.5) continue
    const around = Math.PI * (ax + ay)
    const n = Math.floor(around / 4.6)
    for (let i = 0; i < n; i++) {
      const a = ((i + t.loose * rng.range(-0.25, 0.25)) / n) * 2 * Math.PI
      const at = { x: mid.x + Math.cos(a) * ax, y: mid.y + Math.sin(a) * ay }
      const name = rng.pick(t.tents)
      const rot = facing({ x: mid.x - at.x, y: mid.y - at.y }) + t.loose * rng.range(-18, 18)
      if (rng.chance(0.9) && fits(at, 1.5))
        c.stand(name, at, { rot, color, scale: 1.55, layer: LAYERS.high }, 0.25)
    }
  }
}
