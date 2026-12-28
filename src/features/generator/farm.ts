import { Canvas, distanceTo, LAYERS, smooth, type GeneratorKit } from "./canvas"
import { LEVEL, type MapDraft } from "./dungeon"
import { awayFrom, known, parcel, settle, weightOf, type Lot, type Plot } from "./lots"
import { type Resolved } from "./options"
import { ambientAt, crossing, grow, layGround, pond, roads, type Way } from "./outdoors"
import { type Rng } from "./rng"
import { seasonBiome } from "./tavern"

/** Farms: a house and its barns around a yard, and fields as far as the map goes. */

const SIZES: Record<string, { w: number; h: number }> = {
  small: { w: 46, h: 36 },
  medium: { w: 60, h: 46 },
  large: { w: 78, h: 58 },
  huge: { w: 100, h: 74 },
}

/** North of the yard, in a row, looking onto it. */
export const FARM_HOUSES: Plot[] = [
  { id: "cottage", size: [11, 8], props: [{ variant: "timber" }, { variant: "stone" }] },
]
export const FARM_BARNS: Plot[] = [
  { id: "barn", props: [{ variant: "red" }, { variant: "grey" }, { variant: "stone" }], weight: 3 },
  { id: "stable", props: [{ variant: "timber" }, { variant: "thatch" }], weight: 2 },
  { id: "granary" },
  { id: "dairy" },
  { id: "shearing-shed" },
]
/** South of it. */
export const FARM_SHEDS: Plot[] = [
  { id: "chicken-coop" },
  { id: "mill", props: [{ variant: "wood" }, { variant: "stone" }] },
  { id: "hovel", props: [{ variant: "planks" }] },
  { id: "vegetable-garden" },
  { id: "apiary" },
]

const CROPS = ["wheat", "corn", "cabbage", "mixed"].map((crop) => ({ crop }))
const HERDS = ["cows", "sheep", "pigs", "horses", "mixed"].map((animals) => ({ animals }))
export const FARM_FIELDS: Record<string, Plot[]> = {
  mixed: [
    { id: "crop-field", props: CROPS, weight: 4 },
    { id: "animal-pen", props: HERDS, weight: 2 },
    { id: "orchard" },
    { id: "pumpkin-patch" },
    { id: "hay-field" },
  ],
  grain: [
    { id: "crop-field", props: [{ crop: "wheat" }, { crop: "corn" }], weight: 5 },
    { id: "hay-field", weight: 2 },
    { id: "animal-pen", props: [{ animals: "cows" }] },
  ],
  ranch: [
    { id: "animal-pen", props: HERDS, weight: 4 },
    { id: "horse-paddock", weight: 2 },
    { id: "hay-field" },
    { id: "crop-field", props: [{ crop: "corn" }] },
  ],
  orchard: [
    {
      id: "orchard",
      props: [{ variant: "apple" }, { variant: "blossom" }, { variant: "olive" }],
      weight: 4,
    },
    { id: "apiary" },
    { id: "lavender-field" },
    { id: "pumpkin-patch" },
  ],
  vineyard: [
    { id: "vineyard", weight: 5 },
    { id: "orchard", props: [{ variant: "olive" }] },
    { id: "lavender-field" },
    { id: "crop-field", props: [{ crop: "wheat" }] },
  ],
}

/** Plots that are bare earth: what a farm still has under the snow or in the sand. */
const BARE_SHEDS = new Set(["chicken-coop", "mill", "hovel"])
const BARE_FIELDS: Plot[] = [
  { id: "crop-field", props: CROPS, weight: 3 },
  { id: "animal-pen", props: [{ animals: "pigs" }, { animals: "horses" }] },
]

/** A farm's fields in a season. Trees and vines stay, whatever the weather. */
export function farmFields(theme: string, season: string): Plot[] {
  const all = FARM_FIELDS[theme] ?? FARM_FIELDS.mixed
  if (season !== "winter" && season !== "desert") return all
  return theme === "orchard" || theme === "vineyard" ? all.slice(0, 1) : BARE_FIELDS
}

export const YARD_STUFF = [
  "Town/Hay Pile",
  "Town/Round Hay Bale",
  "Town/Square Hay Bale",
  "Town/Wheelbarrow",
  "Essentials/Barrel",
  "Farm and Harbor/Feed Trough",
  "Farm and Harbor/Chicken",
  "Farm and Harbor/Brown Hen",
  "Farm and Harbor/Dog",
  "Farm and Harbor/Milk Churn",
  "Camp and Travel/Firewood Bundle",
  "Farm and Harbor/Compost Heap",
]
export const FARM_SPRITES = ["Essentials/Well", "Town/Cart", "Town/Street Lamp"]

const YARD = 8.5

export function makeFarm(o: Resolved, kit: GeneratorKit, rng: Rng): MapDraft {
  const { picks } = o
  const b = { ...seasonBiome(picks.season), road: "Dirt" }
  const usual = SIZES[picks.size] ?? SIZES.medium
  const { w, h } = o.custom ? { w: o.custom.width, h: o.custom.height } : usual
  const c = new Canvas(w, h, rng, kit, LEVEL)
  const dice = rng.fork("layout")
  layGround(c, b)
  const roof = picks.roofs === "on"
  const at = { x: w * dice.range(0.42, 0.58), y: h * dice.range(0.47, 0.54) }
  const reach = Math.min(w * 0.36, 17)
  const lane = crossing(
    { x: -3, y: at.y + dice.range(-1.5, 1.5) },
    { x: w + 3, y: at.y + dice.range(-1.5, 1.5) },
    0.5,
    dice,
    [at],
  )
  const drive = crossing(at, { x: at.x + dice.range(-4, 4), y: h + 3 }, 0.5, dice)
  const yard: Way = {
    line: [
      { x: at.x - reach + YARD / 2, y: at.y },
      { x: at.x + reach - YARD / 2, y: at.y },
    ],
    width: YARD,
  }
  const ways: Way[] = [
    { line: lane, width: 2.4 },
    { line: drive, width: 2.4 },
  ]
  for (const way of [...ways, yard]) c.takeLine(way.line, way.width + 0.4)

  const lots: Lot[] = []
  const keep = (lot: Lot | null) => {
    if (lot) lots.push(lot)
    return lot
  }
  // The house in the middle of the north side, barns by it.
  const north = at.y - YARD / 2 - 1
  const [home] = known(c, FARM_HOUSES)
  const house = home && keep(settle(c, home, { x: at.x, y: north - 4 }, dice, { props: { roof } }))
  const barns = dice.shuffle(known(c, FARM_BARNS)).sort((p, q) => weightOf(q) - weightOf(p))
  for (const s of dice.shuffle([-1, 1])) {
    let x = at.x + s * ((house ? house.w / 2 : 0) + 2)
    for (let n = 0; n < 2; n++) {
      const barn = barns.shift()
      const size = barn && c.recipeSize(barn.id)
      if (!barn || !size || Math.abs(x - at.x) + size.w > reach + 4) break
      const spot = { x: x + (s * size.w) / 2, y: north - size.h / 2 }
      const lot = keep(settle(c, barn, spot, dice, { props: { roof } }))
      if (lot) x += s * (size.w + 2)
    }
  }
  const south = at.y + YARD / 2 + 1
  const harsh = picks.season === "winter" || picks.season === "desert"
  const sheds = dice.shuffle(
    known(c, harsh ? FARM_SHEDS.filter((p) => BARE_SHEDS.has(p.id)) : FARM_SHEDS),
  )
  for (const s of [-1, 1]) {
    const shed = sheds.shift()
    const size = shed && c.recipeSize(shed.id)
    if (!shed || !size) continue
    const spot = { x: at.x + s * (size.w / 2 + 3.4), y: south + size.h / 2 }
    keep(settle(c, shed, spot, dice, { rot: 180, props: { roof } }))
  }
  if (picks.water === "pond") {
    const size = { w: Math.min(11, w * 0.2), h: Math.min(8, h * 0.18) }
    // Where no shed is standing: farther out or smaller if need be.
    const spots = [1, 0.8, 0.65].flatMap((k) =>
      dice.shuffle([-1, 1]).flatMap((side) =>
        [0.33, 0.38].map((out) => ({
          x: at.x + side * w * out,
          y: at.y + h * 0.25,
          w: size.w * k,
          h: size.h * k,
          rot: 0,
        })),
      ),
    )
    const spot = spots.find((s) => c.isFree({ ...s, w: s.w + 1.6, h: s.h + 1.6 }))
    if (spot) pond(c, b, { ...spot, x: spot.x - spot.w / 2, y: spot.y - spot.h / 2 }, dice)
  }

  // Fields in rows on both sides of the lane, with a strip of grass between them.
  const fields = known(c, farmFields(picks.theme, picks.season))
  const margin = 1.6
  const field = { w: 14, h: 10.5 }
  const bands = [
    { x: margin, y: margin, w: w - 2 * margin, h: at.y - 4.6 - margin },
    { x: margin, y: at.y + 4.6, w: w - 2 * margin, h: h - margin - at.y - 4.6 },
  ]
  for (const r of bands.flatMap((band) => parcel(band, field, 1.7, dice))) {
    if (fields.length === 0) break
    // Smaller where a building or the drive are in the way, towards the edge they leave free.
    const fits = [1, 0.82, 0.66].flatMap((k) =>
      [0, -1, 1].map((s) => ({
        at: {
          x: r.x + r.w / 2 + (s * r.w * (1 - k)) / 2,
          y: r.y + r.h / 2 + ((r.y < at.y ? -1 : 1) * r.h * (1 - k)) / 2,
        },
        w: r.w * k,
        h: r.h * k,
      })),
    )
    const plot = dice.weighted(fields, weightOf)
    fits.some((f) => keep(settle(c, plot, f.at, dice, { w: f.w, h: f.h, pad: 0.5 })))
  }
  const winding = c.noise("yard edge", 2.2)
  roads(c, b, ways)
  c.paint(
    b.road,
    (x, y) =>
      1 -
      smooth(-0.7, 0.5, distanceTo({ x, y }, yard.line) - YARD / 2 + (winding(x, y) - 0.5) * 1.8),
  )
  const dark = picks.time !== "day"
  c.object("Essentials/Well", { x: at.x + 3.4, y: at.y + 1.2 }, { scale: 1.1 })
  c.object(
    "Town/Cart",
    { x: at.x - 4.5, y: at.y - 0.6 },
    { rot: dice.range(-20, 20), layer: LAYERS.mid },
  )
  furnish(c, { x: at.x - reach, y: at.y - YARD / 2, w: 2 * reach, h: YARD }, at.x, dice)
  for (const s of [-1, 1]) {
    const lamp = { x: at.x + s * (reach * 0.55), y: north + 1 }
    c.object("Town/Street Lamp", lamp)
    if (dark) c.light(lamp, { range: 7, intensity: 0.65, color: "#ffc37a" })
  }
  grow(c, b, {
    woods: 1.25,
    where: (x, y) =>
      Math.min(awayFrom(lots, 0.2, 2)(x, y), smooth(1, 3, distanceTo({ x, y }, yard.line) - 5)),
  })
  return { canvas: c, ambient: ambientAt(picks.time, picks.season === "winter") }
}

/** What's left lying about the yard: along its sides, its middle clear. */
function furnish(
  c: Canvas,
  r: { x: number; y: number; w: number; h: number },
  middle: number,
  rng: Rng,
): void {
  for (const y of [r.y + 0.8, r.y + r.h - 1.2]) {
    let x = r.x + 1.5
    while (x < r.x + r.w - 1.5) {
      const name = rng.pick(YARD_STUFF)
      const { w, h } = c.size(name)
      const reach = Math.hypot(w, h) / 2
      const at = { x: x + reach, y: y + rng.range(-0.2, 0.4) }
      if (Math.abs(at.x - middle) > 2.6 + reach)
        c.object(name, at, { rot: rng.pick([0, 90, 180, 270]) + rng.range(-10, 10) })
      x += 2 * reach + rng.range(0.3, 2.2)
    }
  }
}
