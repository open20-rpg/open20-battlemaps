import { type Vec2 } from "../map/model/types"
import { rectPoints, type Rect } from "../rooms/shapes"
import { Canvas, LAYERS, type GeneratorKit } from "./canvas"
import { LEVEL, type MapDraft } from "./dungeon"
import { known, settle, split, strew, underRoof, weightOf, type Lot, type Plot } from "./lots"
import { type Resolved } from "./options"
import { ambientAt, bridge, layGround, type Biome } from "./outdoors"
import { type Rng } from "./rng"
import { seasonBiome } from "./tavern"

/** City quarters: blocks of houses wall to wall, cobbled streets between them, a square. */

interface Quarter {
  /** In rows along the streets. */
  houses: Plot[]
  /** One of each at most, standing out among them; these take a block's whole depth. */
  landmarks: Plot[]
  square: Plot[]
  courtyard: string[]
  ground: string
  street: string
  /** Room left between houses. */
  gap: number
  trees: boolean
}

const HOME: Plot = { id: "cottage", props: [{ variant: "timber" }, { variant: "stone" }] }

export const QUARTERS: Record<string, Quarter> = {
  market: {
    houses: [
      { ...HOME, weight: 5 },
      { id: "general-store", props: [{ variant: "city" }] },
      { id: "bakery" },
      { id: "tailor" },
      { id: "butcher" },
      { id: "apothecary" },
      { id: "bookshop" },
      { id: "jeweler" },
      { id: "florist" },
      { id: "smithy" },
      { id: "tavern" },
      { id: "cheese-shop" },
      { id: "toy-shop" },
      { id: "shoemaker" },
      { id: "weapon-shop" },
    ],
    landmarks: [{ id: "inn" }, { id: "bank" }, { id: "guild-hall" }, { id: "auction-house" }],
    square: [{ id: "market", props: [{ variant: "town" }] }],
    courtyard: [
      "Essentials/Crate",
      "Essentials/Barrel",
      "Town/Laundry Line",
      "Town/Produce Crates",
      "Camp and Travel/Firewood Bundle",
      "Decor and Castle/Vegetable Bed",
    ],
    ground: "Packed Earth",
    street: "Cobblestone",
    gap: 0.35,
    trees: false,
  },
  noble: {
    houses: [
      { ...HOME, props: [{ variant: "stone" }], weight: 3 },
      { id: "jeweler", props: [{ variant: "elegant" }] },
      { id: "tea-house", props: [{ variant: "garden" }] },
      { id: "bookshop", props: [{ variant: "blue" }] },
      { id: "florist" },
      { id: "tailor", props: [{ variant: "blue" }, { variant: "rose" }] },
      { id: "coffee-house" },
    ],
    landmarks: [{ id: "manor" }, { id: "theater" }, { id: "courtroom" }, { id: "bank" }],
    square: [
      { id: "fountain-square" },
      { id: "garden", props: [{ variant: "formal", center: "fountain" }] },
    ],
    courtyard: [
      "Decor and Castle/Topiary Ball",
      "Decor and Castle/Garden Bench",
      "Decor and Castle/Flower Bed",
      "Decor and Castle/White Flower Bed",
      "Stone and Fountains/Birdbath",
      "Decor and Castle/Small Topiary",
    ],
    ground: "Mowed Lawn",
    street: "Cobblestone",
    gap: 1.6,
    trees: true,
  },
  poor: {
    houses: [
      {
        id: "hovel",
        size: [7, 7],
        props: [{ variant: "planks" }, { variant: "mud" }, { variant: "ruined" }],
        weight: 5,
      },
      { ...HOME, props: [{ variant: "log" }, { variant: "timber" }], weight: 3 },
      { id: "tavern", props: [{ variant: "timber" }] },
      { id: "butcher", props: [{ variant: "grim" }] },
      { id: "tannery" },
      { id: "carpentry" },
      { id: "pawnshop" },
    ],
    landmarks: [{ id: "warehouse" }, { id: "fight-pit" }, { id: "stable" }],
    square: [{ id: "execution-square", props: [{ variant: "dirt" }] }, { id: "market" }],
    courtyard: [
      "Cave and Ruins/Wood Debris",
      "Dungeon/Broken Barrel",
      "Essentials/Crate",
      "Town/Outhouse",
      "Town/Broken Cart",
      "Town/Laundry Line",
      "Farm and Harbor/Compost Heap",
    ],
    ground: "Mud",
    street: "Dark Cobblestone",
    gap: 0.8,
    trees: false,
  },
  sacred: {
    houses: [
      { ...HOME, props: [{ variant: "stone" }], weight: 5 },
      { id: "bookshop" },
      { id: "apothecary" },
      { id: "candle-maker" },
      { id: "bakery", props: [{ variant: "white" }] },
      { id: "pottery" },
    ],
    landmarks: [
      { id: "chapel", props: [{ variant: "light" }] },
      { id: "sun-temple" },
      { id: "chapel", props: [{ variant: "dark" }] },
      { id: "monastery-cells" },
    ],
    square: [
      { id: "cloister", props: [{ center: "fountain" }, { center: "tree" }] },
      { id: "fountain-square" },
    ],
    courtyard: [
      "Decor and Castle/Vegetable Bed",
      "Stone and Fountains/Stone Bench",
      "Decor and Castle/Flower Bed",
      "Essentials/Barrel",
      "Stone and Fountains/Statue",
    ],
    ground: "Short Grass",
    street: "Cobblestone",
    gap: 0.7,
    trees: true,
  },
}
export const CITY_SPRITES = [
  "Town/Street Lamp",
  "Town/Cart",
  "Town/Covered Wagon",
  "Essentials/Barrel",
  "Essentials/Crate",
  "Essentials/Bench",
  "Town/Market Stall",
  "Town/Fruit Stall",
  "Town/Flower Cart",
]

const SIZES: Record<string, { w: number; h: number }> = {
  small: { w: 54, h: 42 },
  medium: { w: 72, h: 54 },
  large: { w: 94, h: 70 },
  huge: { w: 118, h: 90 },
}
const STREET = 4.4
/** From the street to the back of a house. */
const DEPTH = 8

export function makeCity(o: Resolved, kit: GeneratorKit, rng: Rng): MapDraft {
  const { picks } = o
  const q = QUARTERS[picks.theme] ?? QUARTERS.market
  const b = seasonBiome(picks.season)
  const usual = SIZES[picks.size] ?? SIZES.medium
  const { w, h } = o.custom ? { w: o.custom.width, h: o.custom.height } : usual
  const c = new Canvas(w, h, rng, kit, LEVEL)
  const dice = rng.fork("layout")
  const cold = picks.season === "winter"
  layGround(c, b)
  if (!cold) c.patches(q.ground, "yards", 6, 0.8, 0.9)

  // Streets run on past the edges: the map is a piece of a larger city.
  const across = () => split(w + 18, 25, STREET, dice).map((s) => ({ at: s.at - 9, size: s.size }))
  const wide = across()
  const deep = split(h + 14, 19.5, STREET, dice).map((s) => ({ at: s.at - 7, size: s.size }))
  const canal = picks.water === "river" ? Math.max(0, Math.floor(wide.length / 2) - 1) : -1
  // Streets that go down don't line up from one row to the next, unless there's a canal.
  const cols = deep.map(() => (canal >= 0 ? wide : across()))
  const blocks = deep.flatMap((row, j) =>
    cols[j].map((col) => ({ x: col.at, y: row.at, w: col.size, h: row.size })),
  )
  const middle = (r: Rect) => Math.hypot(r.x + r.w / 2 - w / 2, (r.y + r.h / 2 - h / 2) * 1.4)
  const plaza = blocks.reduce((best, r) => (middle(r) < middle(best) ? r : best))

  c.pattern(rectPoints({ x: -1, y: -1, w: w + 2, h: h + 2 }), q.street, {
    layer: LAYERS.belowGround,
    color: cold ? "#dfe6f0" : undefined,
  })
  for (const r of blocks) {
    if (r === plaza) continue
    c.pattern(rectPoints(r), cold ? "Limestone Slabs" : PAVING[picks.theme], {
      layer: LAYERS.belowGround + 5,
      outline: true,
    })
  }
  if (canal >= 0) waterway(c, b, wide[canal].at + wide[canal].size, deep, dice)

  const lots: Lot[] = []
  const landmarks = dice.shuffle(underRoof(c, q.landmarks, picks.roofs === "on"))
  const props = { roof: picks.roofs === "on", windows: true }
  for (const r of dice.shuffle(blocks)) {
    if (r === plaza) continue
    const seen = Math.min(r.x + r.w, w) - Math.max(r.x, 0)
    if (seen < 3 || Math.min(r.y + r.h, h) - Math.max(r.y, 0) < 2) continue
    lots.push(...build(c, q, r, seen > 15 ? landmarks : [], props, dice))
    const court = { x: r.x + 1, y: r.y + DEPTH, w: r.w - 2, h: r.h - 2 * DEPTH }
    strew(c, q.courtyard, court, court.w * 0.8, dice, 0.2)
  }
  // Under the snow a garden is gone, and a cloister's lawn is bare earth.
  const squares = cold
    ? q.square
        .filter((p) => p.id !== "garden")
        .map((p) => (p.id === "cloister" ? { ...p, props: [{ garth: "earth" }] } : p))
    : q.square
  square(c, squares, plaza, dice)
  const dark = picks.time !== "day"
  furnish(c, cols, deep, dark, dice)
  if (q.trees && !cold) avenue(c, b, cols, deep, dice)
  return { canvas: c, ambient: ambientAt(picks.time, cold) }
}

const PAVING: Record<string, string> = {
  market: "Packed Earth",
  noble: "Lawn",
  poor: "Mud Floor",
  sacred: "Lawn",
}

/** Two rows of houses back to back, or one landmark and houses by it. */
function build(
  c: Canvas,
  q: Quarter,
  r: Rect,
  landmarks: Plot[],
  props: { roof: boolean; windows: boolean },
  rng: Rng,
): Lot[] {
  const lots: Lot[] = []
  const houses = underRoof(c, q.houses, props.roof)
  if (houses.length === 0) return lots
  let from = r.x + 0.3
  let to = r.x + r.w - 0.3
  const big = rng.chance(0.75) ? landmarks.pop() : undefined
  const size = big && c.recipeSize(big.id)
  if (big && size) {
    const [bw, bh] = [Math.min(size.w, r.w * 0.6), Math.min(size.h, r.h - 1.6)]
    const left = rng.chance(0.5)
    const at = { x: left ? from + bw / 2 + 0.5 : to - bw / 2 - 0.5, y: r.y + r.h - bh / 2 - 0.7 }
    const lot = settle(c, big, at, rng, { w: bw, h: bh, pad: 0.1, props })
    if (lot) {
      lots.push(lot)
      if (left) from += bw + 1.4
      else to -= bw + 1.4
    }
  }
  for (const up of [false, true]) {
    const pieces = split(to - from, 9.6, q.gap, rng)
    pieces.forEach((p, i) => {
      const x = from + p.at + p.size / 2
      const deep = Math.min(DEPTH, (r.h - 1.2) / 2) - rng.pick([0, 0, 0.6, 1.1])
      const y = up ? r.y + deep / 2 + 0.35 : r.y + r.h - deep / 2 - 0.35
      const plot = rng.weighted(houses, weightOf)
      const corner = i === 0 || i === pieces.length - 1
      // Corner houses turn into the block, now and then.
      const spare = r.h - 2 * DEPTH - 0.8
      if (corner && spare > 1.6 && rng.chance(0.55)) {
        const wing = { width: p.size * 0.52, more: spare * (up ? 0.42 : 0.5), left: i === 0 }
        const lot = turned(c, plot, { x, y }, { w: p.size, h: deep }, wing, up, props, rng)
        if (lot) {
          lots.push(lot)
          return
        }
      }
      const rot = up ? 180 : 0
      const lot = settle(c, plot, { x, y }, rng, { w: p.size, h: deep, rot, pad: 0.02, props })
      if (lot) lots.push(lot)
    })
  }
  return lots
}

/** A house in an L: along the street, and a wing back from it. */
function turned(
  c: Canvas,
  plot: Plot,
  at: Vec2,
  { w, h }: { w: number; h: number },
  wing: { width: number; more: number; left: boolean },
  up: boolean,
  props: { roof: boolean; windows: boolean },
  rng: Rng,
): Lot | null {
  const k = up ? -1 : 1
  const s = wing.left ? -1 : 1
  const [back, front] = [-h / 2, h / 2]
  const inner = s * (w / 2 - wing.width)
  const shape = [
    { x: (-s * w) / 2, y: front },
    { x: (-s * w) / 2, y: back },
    { x: inner, y: back },
    { x: inner, y: back - wing.more },
    { x: (s * w) / 2, y: back - wing.more },
    { x: (s * w) / 2, y: front },
  ].map((p) => ({ x: at.x + p.x, y: at.y + p.y * k }))
  const box = { ...at, y: at.y - (k * wing.more) / 2, w, h: h + wing.more, rot: 0 }
  if (!c.isFree({ ...box, w: w - 0.05, h: box.h - 0.05 })) return null
  const outline = up === wing.left ? shape : [...shape].reverse()
  const done = c.furniture(plot.id, outline, {
    seed: rng.int(1, 99999),
    props: { ...(plot.props ? rng.pick(plot.props) : {}), ...props },
    rotation: up ? 180 : 0,
  })
  if (done) c.take(box)
  return done ? { at: box, w, h: box.h, rot: 0 } : null
}

/** A canal in place of a street, and a bridge where the others go over it. */
function waterway(
  c: Canvas,
  b: Biome,
  x: number,
  rows: { at: number; size: number }[],
  rng: Rng,
): void {
  const side = 0.7
  const [from, to] = [x + side, x + STREET - side]
  c.water(rectPoints({ x: from, y: -4, w: to - from, h: c.height + 8 }), {
    ...b.water,
    blend: 0.9,
  })
  for (const edge of [from, to])
    c.path(
      [
        { x: edge, y: -2 },
        { x: edge, y: c.height + 2 },
      ],
      "Stone Curb",
      0.5,
      { layer: 30, smooth: 0 },
    )
  c.takeRect(x, -4, STREET, c.height + 8)
  for (const row of rows.slice(0, -1)) {
    const y = row.at + row.size + STREET / 2
    const line = [-4, 0, 4].map((d) => ({ x: x + STREET / 2 + d, y }))
    bridge(c, line, line[1], STREET + 1, 3.2)
  }
  const boats = ["Farm and Harbor/Rowboat", "Farm and Harbor/Canoe"]
  for (const row of rows) {
    if (rng.chance(0.6))
      c.object(
        rng.pick(boats),
        { x: x + STREET / 2, y: row.at + row.size * rng.range(0.3, 0.7) },
        { rot: rng.pick([0, 180]), scale: 0.8, layer: 60 },
      )
  }
}
export const CANAL_SPRITES = ["Farm and Harbor/Rowboat", "Farm and Harbor/Canoe"]

function square(c: Canvas, plots: Plot[], r: Rect, rng: Rng): void {
  const mid = { x: r.x + r.w / 2, y: r.y + r.h / 2 }
  const [plot] = rng.shuffle(known(c, plots))
  const size = plot && c.recipeSize(plot.id)
  if (plot && size) {
    const k = Math.min(1.25, (r.w - 4) / size.w, (r.h - 3) / size.h)
    settle(c, plot, mid, rng, { w: size.w * k, h: size.h * k, pad: 0.5 })
  }
  for (const s of [-1, 1]) {
    for (const v of [-1, 1]) {
      const at = { x: mid.x + s * (r.w / 2 - 1.6), y: mid.y + v * (r.h / 2 - 2) }
      c.stand("Essentials/Bench", at, { rot: s * 90 }, 0.2)
    }
  }
  strew(c, CITY_SPRITES.slice(6), { ...r, w: r.w }, 8, rng, 0.4)
}

function furnish(
  c: Canvas,
  cols: { at: number; size: number }[][],
  rows: { at: number; size: number }[],
  dark: boolean,
  rng: Rng,
): void {
  for (const [j, row] of rows.entries()) {
    for (const col of cols[j]) {
      for (const u of [0.02, 0.35, 0.68]) {
        const at = { x: col.at + col.size * u, y: row.at + row.size + 0.7 }
        if (at.x < 0.5 || at.x > c.width - 0.5 || at.y < 0.5 || at.y > c.height - 0.5) continue
        if (!c.stand("Town/Street Lamp", at, {}, 0)) continue
        if (dark) c.light(at, { range: 8, intensity: 0.8, color: "#ffc37a" })
      }
      const y = row.at + row.size + STREET / 2
      if (rng.chance(0.45))
        c.stand(
          rng.pick(CITY_SPRITES.slice(1, 3)),
          { x: col.at + col.size * rng.range(0.2, 0.8), y: y + rng.range(-0.4, 0.6) },
          { rot: rng.pick([0, 180]) + rng.range(-5, 5), layer: LAYERS.mid },
          0.2,
        )
      // Things by the doors, against the walls.
      for (let i = 0; i < 3; i++) {
        const x = col.at + col.size * rng.next()
        const v = rng.pick([row.at + row.size + 0.45, row.at - 0.45])
        c.stand(rng.pick(CITY_SPRITES.slice(3, 5)), { x, y: v }, { rot: rng.pick([0, 90]) }, 0.05)
      }
    }
  }
}

/** Trees on both sides of the streets that go across. */
function avenue(
  c: Canvas,
  b: Biome,
  cols: { at: number; size: number }[][],
  rows: { at: number; size: number }[],
  rng: Rng,
): void {
  for (const [j, row] of rows.entries()) {
    for (const col of cols[j]) {
      for (let x = col.at + 3; x < col.at + col.size - 1; x += 5.2) {
        const y = row.at + row.size + STREET - 0.7
        c.stand(b.trees[0], { x, y }, { scale: 0.55, rot: rng.range(0, 360), layer: LAYERS.high })
      }
    }
  }
}
