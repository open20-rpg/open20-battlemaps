import { type Vec2 } from "../map/model/types"
import { Canvas, curve, LAYERS, smooth, type GeneratorKit } from "./canvas"
import { LEVEL, type MapDraft } from "./dungeon"
import { raise, windows, type Gap, type Unit } from "./floorplan"
import { type Resolved } from "./options"
import { ambientAt, BIOMES, grow, layGround, ribbon, roads } from "./outdoors"
import { type Rng } from "./rng"

/** A tavern: its hall and kitchen, rooms to sleep in, the street or the woods around, a cellar. */

interface Style {
  wall: string
  floor: string
  variant: string
  bedroom: string
  kitchen: string
  door: string
  single: string
  window: string
}

export const TAVERN_STYLES: Record<string, Style> = {
  timber: {
    wall: "Timber Frame Wall",
    floor: "Oak Planks",
    variant: "timber",
    bedroom: "rustic",
    kitchen: "rustic",
    door: "Oak Double Door",
    single: "Oak Plank Door",
    window: "Lattice Window",
  },
  stone: {
    wall: "Fieldstone Wall",
    floor: "Oak Planks",
    variant: "stone",
    bedroom: "cozy",
    kitchen: "stone",
    door: "Studded Double Door",
    single: "Studded Door",
    window: "Stone Frame Window",
  },
  log: {
    wall: "Log Wall",
    floor: "Pine Planks",
    variant: "timber",
    bedroom: "cozy",
    kitchen: "rustic",
    door: "Pine Double Door",
    single: "Pine Plank Door",
    window: "Two Pane Window",
  },
  harbor: {
    wall: "Weathered Plank Wall",
    floor: "Grey Weathered Planks",
    variant: "harbor",
    bedroom: "rustic",
    kitchen: "rustic",
    door: "Pine Double Door",
    single: "Weathered Plank Door",
    window: "Four Pane Window",
  },
}

export const TAVERN_ROOMS = [
  "tavern",
  "kitchen",
  "dungeon-storage",
  "bedroom",
  "gambling-den",
  "wine-cellar",
  "brewery",
  "stable",
  "cottage",
  "bakery",
  "general-store",
  "tailor",
].map((id) => ({ id }))

export const YARD_SPRITES = [
  "Essentials/Barrel",
  "Essentials/Crate",
  "Town/Hay Pile",
  "Town/Wheelbarrow",
  "Camp and Travel/Firewood Bundle",
  "Storage and Kitchen/Sack Pile",
  "Town/Hitching Post",
  "Town/Signpost",
  "Town/Street Lamp",
  "Town/Covered Wagon",
  "Town/Cart",
  "Essentials/Well",
  "Farm and Harbor/Horse",
  "Dungeon/Trapdoor",
  "Town/Ladder",
  "Town/Laundry Line",
  "Essentials/Bench",
]

export const seasonBiome = (season: string) =>
  season === "winter"
    ? BIOMES.snow
    : season === "autumn"
      ? BIOMES.autumn
      : season === "desert"
        ? BIOMES.desert
        : { ...BIOMES.plains, woods: 0.45, trees: BIOMES.forest.trees }

const SHAPES: Record<string, { hall: [number, number]; wing: number; beds: number; side: number }> =
  {
    small: { hall: [12, 9], wing: 6, beds: 0, side: 0 },
    medium: { hall: [14, 10], wing: 7, beds: 3, side: 0 },
    large: { hall: [16, 11], wing: 8, beds: 4, side: 8 },
    huge: { hall: [20, 13], wing: 9, beds: 5, side: 9 },
  }

export function makeTavern(o: Resolved, kit: GeneratorKit, rng: Rng): MapDraft {
  const { picks } = o
  const look = TAVERN_STYLES[picks.theme] ?? TAVERN_STYLES.timber
  const dice = rng.fork("layout")
  const shape = SHAPES[picks.size] ?? SHAPES.medium
  const [hw, hh] = [shape.hall[0] + dice.int(-1, 1), shape.hall[1] + dice.int(0, 1)]
  const { wing, side } = shape
  const town = picks.setting === "town"
  const bedDepth = 5
  const strip = shape.beds > 0 ? bedDepth + 2 : 0
  const size = { w: side + hw + wing, h: strip + hh }
  const margin = { x: town ? 8 : 10, top: town ? 6 : 7, bottom: town ? 12 : 10 }
  const w = o.custom?.width ?? size.w + 2 * margin.x
  const h = o.custom?.height ?? size.h + margin.top + margin.bottom
  const x0 = Math.round((w - size.w) / 2)
  const y0 = Math.max(1, Math.round((h - size.h) * (margin.top / (margin.top + margin.bottom))))
  const c = new Canvas(w, h, rng, kit, LEVEL)
  const b = seasonBiome(picks.season)

  const top = y0 + strip
  const hall: Unit = {
    x: x0 + side,
    y: top,
    w: hw,
    h: hh,
    recipe: "tavern",
    props: { variant: look.variant, windows: false },
    floor: look.floor,
  }
  const right = hall.x + hw
  const low = Math.max(4, Math.round(hh * 0.45))
  const kitchen: Unit = {
    x: right,
    y: top,
    w: wing,
    h: hh - low,
    recipe: "kitchen",
    props: { variant: look.kitchen, windows: false },
  }
  const store: Unit = {
    x: right,
    y: top + hh - low,
    w: wing,
    h: low,
    recipe: "dungeon-storage",
    props: { variant: "store" },
    floor: look.floor,
  }
  const units: Unit[] = [hall, kitchen, store]
  const front = { x: hall.x + Math.round(hw / 2), y: top + hh }
  const gaps: Gap[] = [
    { at: front, item: look.door, width: 2, clear: 1.5 },
    { at: { x: right, y: top + Math.round(kitchen.h / 2) + 0.5 }, item: look.single },
    { at: { x: right + 1.6, y: store.y }, item: look.single },
    { at: { x: right + wing, y: store.y + low / 2 }, item: look.single },
  ]
  const trap = { x: right + wing - 1.1, y: store.y + low - 0.95 }
  if (picks.cellar === "yes")
    gaps.push({ at: { x: trap.x, y: store.y + low }, clear: 1.6, width: 1.4 })
  const outer: [Vec2, Vec2][] = [
    [
      { x: hall.x, y: top + hh },
      { x: right, y: top + hh },
    ],
    [
      { x: right + wing, y: top },
      { x: right + wing, y: store.y },
    ],
    [
      { x: right, y: top + hh },
      { x: right + wing, y: top + hh },
    ],
  ]
  if (strip > 0) {
    // Upstairs, on the same floor: a passage with a row of rooms.
    const across = dice.chance(0.5) ? hw + wing : hw
    const n = Math.max(2, Math.round(across / 5.6))
    units.push({ x: hall.x, y: top - 2, w: across, h: 2, floor: look.floor })
    gaps.push({ at: { x: right - 1.5, y: top }, item: look.single })
    for (let i = 0; i < n; i++) {
      const from = hall.x + Math.round((across * i) / n)
      const to = hall.x + Math.round((across * (i + 1)) / n)
      units.push({
        x: from,
        y: y0,
        w: to - from,
        h: bedDepth,
        recipe: "bedroom",
        props: {
          variant: look.bedroom,
          beds: i % 2 === 0 ? 1 : 2,
          windows: false,
          fireplace: i % 2 === 0,
        },
        floor: look.floor,
      })
      gaps.push({ at: { x: from + 1.5, y: top - 2 }, item: look.single })
      outer.push([
        { x: from, y: y0 },
        { x: to, y: y0 },
      ])
    }
    if (across === hw)
      outer.push([
        { x: right, y: top },
        { x: right + wing, y: top },
      ])
  }
  if (side > 0) {
    const deep = Math.min(hh, 8)
    units.push({
      x: x0,
      y: top + hh - deep,
      w: side,
      h: deep,
      recipe: "gambling-den",
      props: { variant: dice.pick(["smoky", "lavish"]) },
      floor: look.floor,
    })
    gaps.push({ at: { x: hall.x, y: top + hh - deep / 2 }, item: look.single })
    outer.push([
      { x: x0, y: top + hh - deep },
      { x: x0, y: top + hh },
    ])
    outer.push([
      { x: x0, y: top + hh },
      { x: hall.x, y: top + hh },
    ])
  } else
    outer.push([
      { x: hall.x, y: top },
      { x: hall.x, y: top + hh },
    ])
  for (const [a, z] of outer) gaps.push(...windows(a, z, look.window, 3.4, gaps))

  layGround(c, b)
  const street = Math.min(h - 2.6, front.y + (town ? 5.4 : 5.8))
  const wide = town ? 5 : 3.4
  const ways = [
    {
      line: [
        { x: -3, y: street },
        { x: w * 0.3, y: street + 0.3 },
        { x: w * 0.7, y: street - 0.2 },
        { x: w + 3, y: street },
      ],
      width: wide,
    },
    {
      line: [
        { x: front.x, y: front.y + 0.6 },
        { x: front.x, y: street },
      ],
      width: 2.4,
    },
    {
      line: [
        { x: right + wing + 0.6, y: store.y + low / 2 },
        { x: right + wing + 2.4, y: store.y + low / 2 + 1.5 },
        { x: right + wing + 2.8, y: street },
      ],
      width: 1.8,
    },
  ]
  roads(c, b, ways, town ? "Packed Earth" : b.road)
  if (town) {
    const paved = ribbon(curve(ways[0].line, 10), () => wide)
    c.pattern(paved, "Cobblestone", { layer: LAYERS.belowGround, outline: true })
  }
  raise(c, units, gaps, look, rng.fork("rooms"))
  if (town) neighbors(c, { x: x0, y: y0, ...size }, street, dice)
  else stable(c, { x: x0, y: y0, ...size }, dice, look.variant)
  yard(c, { x: x0, y: y0, ...size }, front, street, wide, dice, picks.time !== "day", town)
  const near = (x: number, y: number) =>
    Math.hypot(Math.max(0, x0 - x, x - x0 - size.w), Math.max(0, y0 - y, y - y0 - size.h))
  grow(c, b, {
    woods: town ? 0.5 : 1.3,
    where: (x, y) => smooth(1.6, town ? 5 : 6, near(x, y)) * smooth(2.4, 4.5, Math.abs(y - street)),
  })
  const below =
    picks.cellar === "yes" ? cellar(c, { hall, store, trap }, rng.fork("cellar")) : undefined
  if (below) c.object("Dungeon/Trapdoor", trap)
  return { canvas: c, below, ambient: ambientAt(picks.time, picks.season === "winter") }
}

/** Houses on both sides and across the street, cut off by the map's edges. */
function neighbors(
  c: Canvas,
  r: { x: number; y: number; w: number; h: number },
  street: number,
  rng: Rng,
) {
  const ids = rng.shuffle(["cottage", "bakery", "general-store", "tailor", "cottage"])
  const put = (id: string, x: number, y: number, w: number, h: number, rotation: number) => {
    const box = rotation % 180 === 0 ? { w, h } : { w: h, h: w }
    if (!c.isFree({ x, y, w: box.w + 1, h: box.h + 1, rot: 0 })) return
    c.building(
      id,
      { x, y },
      { w, h },
      {
        seed: rng.int(1, 99999),
        props: {
          roof: true,
          ...(id === "cottage" && { variant: rng.pick(["timber", "stone", "log"]) }),
        },
        rotation,
      },
    )
    c.takeRect(x - box.w / 2 - 0.6, y - box.h / 2 - 0.6, box.w + 1.2, box.h + 1.2)
  }
  const line = street - 3.6
  put(ids[0], r.x - 6.6, line - 4.2, 9, 8, 0)
  put(ids[1], r.x + r.w + 9, line - 4.6, 10, 8, 0)
  const over = street + 2.5 + 1.2 + 4
  for (let x = rng.range(1, 5), i = 2; x < c.width + 4; x += 12, i++) {
    put(ids[i % ids.length], x, over, 10, 8, 180)
  }
}

function stable(
  c: Canvas,
  r: { x: number; y: number; w: number; h: number },
  rng: Rng,
  variant: string,
) {
  // Turned to the yard, at the side where there's room for it.
  const [w, h] = [9, 6]
  const spot = { x: r.x - 5.2, y: r.y + r.h - 5 }
  if (!c.isFree({ ...spot, w: h + 1, h: w + 1, rot: 0 }) || spot.x < h / 2 + 0.5) return
  c.building(
    "stable",
    spot,
    { w, h },
    {
      seed: rng.int(1, 99999),
      props: { variant: variant === "stone" ? "stone" : "timber", roof: false },
      rotation: 90,
    },
  )
  c.takeRect(spot.x - h / 2 - 0.5, spot.y - w / 2 - 0.5, h + 1, w + 1)
}

function yard(
  c: Canvas,
  r: { x: number; y: number; w: number; h: number },
  front: Vec2,
  street: number,
  wide: number,
  rng: Rng,
  dark: boolean,
  town: boolean,
) {
  const by = front.y + 0.75
  c.stand("Essentials/Bench", { x: front.x - 3.6, y: by }, {})
  c.stand("Essentials/Bench", { x: front.x + 3.6, y: by }, {})
  c.stand("Town/Signpost", { x: front.x + 2, y: front.y + 2.1 }, {})
  c.stand("Town/Hitching Post", { x: front.x - 5, y: front.y + 1.9 }, {})
  c.stand("Essentials/Well", { x: r.x + r.w + 4.2, y: r.y + r.h * 0.35 }, {}, 0.3)
  // Things piled up against the back walls.
  const stuff = YARD_SPRITES.slice(0, 6)
  for (let i = 0; i < 40; i++) {
    const t = rng.next()
    const spots = [
      { x: r.x + r.w + 0.9, y: r.y + r.h * t },
      { x: r.x + r.w * t, y: r.y - 0.9 },
      { x: r.x - 0.9, y: r.y + r.h * t },
    ]
    if (rng.chance(0.4))
      c.stand(rng.pick(stuff), rng.pick(spots), { rot: rng.pick([0, 90, 180, 270]) }, 0.1)
  }
  const wagon = rng.pick(["Town/Covered Wagon", "Town/Cart"])
  c.object(
    wagon,
    { x: c.width * rng.pick([0.2, 0.8]), y: street + rng.range(-0.6, 0.6) },
    { rot: rng.pick([0, 180]) + rng.range(-4, 4), layer: LAYERS.mid },
  )
  if (!dark && !town) return
  for (const x of [front.x - 7, front.x + 7, front.x - 19, front.x + 19]) {
    const at = { x, y: street - wide / 2 - 0.6 }
    if (!c.stand("Town/Street Lamp", at, {}, 0)) continue
    if (dark) c.light(at, { range: 6.5, intensity: 0.7, color: "#ffc37a" })
  }
}

/** Below the hall: barrels, stores and the ladder up. */
function cellar(up: Canvas, at: { hall: Unit; store: Unit; trap: Vec2 }, rng: Rng): Canvas {
  const c = new Canvas(up.width, up.height, rng, up.kit, "level-2")
  c.paint("Shadow Ground", 1)
  const { hall, store, trap } = at
  const wine: Unit = {
    x: hall.x + 2,
    y: store.y - 3,
    w: hall.w - 2,
    h: store.h + 3,
    recipe: "wine-cellar",
    props: { variant: "stone" },
    floor: "Rough Stone",
  }
  const stock: Unit = { ...store, props: { variant: "cellar" }, floor: "Rough Stone" }
  const gaps: Gap[] = [
    { at: { x: store.x, y: store.y + store.h / 2 }, item: "Stone Arch" },
    { at: { x: trap.x, y: store.y + store.h }, clear: 1.6, width: 1.4 },
  ]
  raise(c, [wine, stock], gaps, { wall: "Fieldstone Wall", floor: "Rough Stone" }, rng)
  c.object("Town/Ladder", trap)
  return c
}
