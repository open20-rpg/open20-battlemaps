import { pointInPolygon } from "../map/model/geometry"
import { type Vec2 } from "../map/model/types"
import { type Rect, turn } from "../rooms/shapes"
import { Canvas, curve, distanceTo, LAYERS, type GeneratorKit } from "./canvas"
import { LEVEL, type MapDraft } from "./dungeon"
import { known, settle, split, underRoof, weightOf, type Lot, type Plot } from "./lots"
import { type Resolved } from "./options"
import { ambientAt, bridge, crossing, layGround, ribbon, type Biome } from "./outdoors"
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
  /** Along the houses, and what the square is paved with. */
  sidewalk: string
  paving: string
  /** In rows, in the yards. */
  beds: string[]
  doorstep: string[]
  seats: string[]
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
    sidewalk: "Flagstone Path",
    paving: "Small Paving Stones",
    beds: ["Decor and Castle/Vegetable Bed"],
    doorstep: ["Essentials/Barrel", "Essentials/Crate", "Town/Produce Crates"],
    seats: ["Essentials/Bench"],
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
    sidewalk: "Marble Flagstones",
    paving: "Limestone Slabs",
    beds: [
      "Decor and Castle/Flower Bed",
      "Decor and Castle/White Flower Bed",
      "Decor and Castle/Purple Flower Bed",
    ],
    doorstep: ["Decor and Castle/Small Topiary", "Decor and Castle/Topiary Ball"],
    seats: ["Decor and Castle/Garden Bench", "Stone and Fountains/Stone Bench"],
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
    sidewalk: "Worn Cobbles",
    paving: "Dirt Floor",
    beds: ["Decor and Castle/Vegetable Bed"],
    doorstep: [
      "Essentials/Barrel",
      "Essentials/Crate",
      "Dungeon/Broken Barrel",
      "Cave and Ruins/Wood Debris",
    ],
    seats: ["Essentials/Bench", "Town/Broken Cart"],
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
    sidewalk: "Large Grey Flagstones",
    paving: "Limestone Slabs",
    beds: ["Decor and Castle/Vegetable Bed", "Decor and Castle/Flower Bed"],
    doorstep: ["Decor and Castle/Small Topiary", "Essentials/Barrel"],
    seats: ["Stone and Fountains/Stone Bench", "Stone and Fountains/Statue"],
    gap: 0.7,
    trees: true,
  },
}
export const CITY_SPRITES = {
  lamp: ["Town/Street Lamp"],
  carts: ["Town/Cart", "Town/Covered Wagon"],
  stalls: ["Town/Market Stall", "Town/Fruit Stall", "Town/Flower Cart", "Town/Produce Crates"],
}

const SIZES: Record<string, { w: number; h: number }> = {
  small: { w: 34, h: 26 },
  medium: { w: 48, h: 36 },
  large: { w: 66, h: 50 },
  huge: { w: 90, h: 68 },
}
const STREET = 4
/** From the street to the back of a house. */
const DEPTH = 7.4

/** A line that goes across the map, by one of its coordinates. */
type Line = (at: number) => number

/** The land between four streets, that bend and lean. */
interface Block {
  top: Line
  bottom: Line
  left: Line
  right: Line
  /** Where it's at, more or less. */
  box: Rect
  outline: Vec2[]
}

/** Where a line that goes across meets one that goes down. */
function meet(across: Line, down: Line, from: number): Vec2 {
  let y = across(from)
  let x = down(y)
  for (let i = 0; i < 6; i++) {
    y = across(x)
    x = down(y)
  }
  return { x, y }
}

const SIDE_STEPS = 8
export function blockOf(top: Line, bottom: Line, left: Line, right: Line, near: number): Block {
  const a = meet(top, left, near)
  const b = meet(top, right, near)
  const d = meet(bottom, right, near)
  const e = meet(bottom, left, near)
  const side = (from: Vec2, to: Vec2, line: Line, down: boolean): Vec2[] =>
    Array.from({ length: SIDE_STEPS }, (_, i) => {
      const t = i / SIDE_STEPS
      const x = from.x + (to.x - from.x) * t
      const y = from.y + (to.y - from.y) * t
      return down ? { x: line(y), y } : { x, y: line(x) }
    })
  const outline = [
    ...side(a, b, top, false),
    ...side(b, d, right, true),
    ...side(d, e, bottom, false),
    ...side(e, a, left, true),
  ]
  const xs = outline.map((p) => p.x)
  const ys = outline.map((p) => p.y)
  const [x, y] = [Math.min(...xs), Math.min(...ys)]
  const box = { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }
  return { top, bottom, left, right, box, outline }
}

/** From two streets on to both ends, one every `size` or so. */
function outward(ends: number[], length: number, size: number, rng: Rng): number[] {
  const out = [...ends]
  while (out[0] > -6) out.unshift(out[0] - size * rng.range(0.88, 1.12))
  while (out[out.length - 1] < length) out.push(out[out.length - 1] + size * rng.range(0.88, 1.12))
  return out
}

/** The way down a canal takes. */
interface Canal {
  line: Vec2[]
  at: Line
  width: number
}

/**
 * Streets that go across wind their way over the whole map; those that go
 * down lean, each row's on its own, so they hardly ever meet in a cross.
 */
function layStreets(w: number, h: number, canal: Canal | null, rng: Rng) {
  const bend = rng.range(1, 1.8)
  const [phase, wave] = [rng.range(0, 6), rng.range(26, 38)]
  const tilt = rng.range(-0.05, 0.05)
  // The square is by the middle of the map, and the rest goes around it.
  const [pw, ph] = [Math.min(23, w * 0.42) + STREET, Math.min(18, h * 0.42) + STREET]
  const ends = [h / 2 - ph / 2 + rng.range(-1, 1), h / 2 + ph / 2 + rng.range(-1, 1)]
  const rows = outward(ends, h + 6, 22, rng)
  const across = rows.map((y, i) => {
    const own = rng.range(0, 1.4)
    const line: Line = (x) =>
      y + Math.sin(x / (wave / Math.PI) + phase + i * own) * bend + (x - w / 2) * tilt
    return { line, width: STREET + (i % 2 === 0 ? 1 : 0) }
  })
  const edge = (y: number): { line: Line; width: number } => ({ line: () => y, width: 0 })
  const lines = [edge(rows[0] - 22), ...across, edge(rows[rows.length - 1] + 22)]
  // Off the canal's way.
  const x0 = canal
    ? canal.at(h / 2) < w / 2
      ? canal.at(h / 2) + QUAY + 2 + pw / 2
      : canal.at(h / 2) - QUAY - 2 - pw / 2
    : w / 2 + rng.range(-3, 3)
  const blocks: Block[] = []
  // Room for a block between the canal and the next street.
  const shore = canal ? 15 : 6
  const leftover: Block[] = []
  const lanes: { from: Vec2; to: Vec2; width: number }[] = []
  for (let j = 0; j < lines.length - 1; j++) {
    const [over, under] = [lines[j], lines[j + 1]]
    const top: Line = (x) => over.line(x) + over.width / 2
    const bottom: Line = (x) => under.line(x) - under.width / 2
    const [y0, y1] = [over.line(w / 2), under.line(w / 2)]
    const cuts = (from: number, to: number) =>
      [
        ...(main
          ? outward([x0 - pw / 2, x0 + pw / 2], w + 10, 25, rng)
          : split(w + 30, 26, 0, rng).map((s) => s.at - 15 + rng.range(-2, 2))),
      ]
        .filter((at) => at > from + shore && at < to - shore)
        .map((at) => {
          const lean = rng.range(-0.16, 0.16)
          const line: Line = (y) => at + (y - (y0 + y1) / 2) * lean
          return { line, width: rng.pick([STREET, STREET, 3]) }
        })
    const main = lines[j] === lines[rows.indexOf(ends[0]) + 1]
    const middle = canal?.at((y0 + y1) / 2) ?? 0
    const downs = canal
      ? [
          { line: () => -10, width: 0 },
          ...cuts(-10, middle),
          { line: canal.at, width: canal.width + 2 * QUAY },
          ...cuts(middle, w + 10),
          { line: () => w + 10, width: 0 },
        ]
      : [{ line: () => -10, width: 0 }, ...cuts(-10, w + 10), { line: () => w + 10, width: 0 }]
    downs.slice(1).forEach((right, i) => {
      const left = downs[i]
      const [l, r]: [Line, Line] = [
        (y) => left.line(y) + left.width / 2,
        (y) => right.line(y) - right.width / 2,
      ]
      const near = (left.line(y0) + right.line(y0)) / 2
      // What's left between the canal and a street may be too thin to build on.
      const thin = Math.min(r(y0) - l(y0), r(y1) - l(y1)) < 9
      ;(thin ? leftover : blocks).push(blockOf(top, bottom, l, r, near))
    })
    for (const d of downs.slice(1, -1)) {
      if (d.line === canal?.at) continue
      lanes.push({ from: { x: d.line(y0), y: y0 }, to: { x: d.line(y1), y: y1 }, width: d.width })
    }
  }
  return { blocks, leftover, across, lanes }
}
const QUAY = 1.5

export function makeCity(o: Resolved, kit: GeneratorKit, rng: Rng): MapDraft {
  const { picks } = o
  const q = QUARTERS[picks.theme] ?? QUARTERS.market
  const b = seasonBiome(picks.season)
  const usual = SIZES[picks.size] ?? SIZES.medium
  const { w, h } = o.custom ? { w: o.custom.width, h: o.custom.height } : usual
  const c = new Canvas(w, h, rng, kit, LEVEL)
  const dice = rng.fork("layout")
  const cold = picks.season === "winter"
  const canal = picks.water === "river" ? canalDown(w, h, dice) : null
  const { blocks, leftover, across, lanes } = layStreets(w, h, canal, dice)
  const middle = ({ box: r }: Block) =>
    Math.hypot(r.x + r.w / 2 - w / 2, (r.y + r.h / 2 - h / 2) * 1.2)
  const plaza = blocks.reduce((best, r) => (middle(r) < middle(best) ? r : best))
  const built = blocks.filter((r) => r !== plaza)
  const heart = center(plaza)

  layGround(c, b)
  // Trodden here and there, with the season's ground around it.
  c.patches(cold ? b.road : q.ground, "yards", 5, 0.42, 0.9)

  // Only the streets are paved: behind the houses there's ground, and what grows on it.
  const tint = cold ? "#dfe6f0" : undefined
  const pave = (points: Vec2[]) =>
    c.pattern(points, q.street, { layer: LAYERS.belowGround, color: tint })
  for (const s of across) pave(ribbon(alongX(s.line, w), () => s.width))
  for (const { from, to, width: lane } of lanes) pave(ribbon([from, to], () => lane))
  if (canal) pave(ribbon(canal.line, () => canal.width + 2 * QUAY))
  for (const p of [...leftover, plaza]) pave(p.outline)
  for (const r of built) {
    const rim = [...r.outline, r.outline[0]]
    c.path(rim, q.sidewalk, 1.3, { smooth: 0, layer: -390 })
  }
  if (canal) waterway(c, b, canal, across, dice)

  const lots: Lot[] = []
  const props = { roof: picks.roofs === "on", windows: true }
  // What stands out is by the square.
  const landmarks = dice.shuffle(underRoof(c, q.landmarks, props.roof))
  const byHeart = [...built].sort((r, s) => gap(center(r), heart) - gap(center(s), heart))
  for (const r of byHeart) lots.push(...build(c, q, r, landmarks, props, dice))
  const dark = picks.time === "day" ? null : picks.time
  square(c, b, q, plaza, cold, dark, dice)
  for (const r of built) yard(c, b, q, r, cold, rng.fork(`yard ${Math.round(r.box.x)}`))
  furnish(c, b, q, across, lanes, dark, dice)
  return { canvas: c, ambient: ambientAt(picks.time, cold) }
}

const gap = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.y - b.y)
const center = ({ outline }: Block): Vec2 => ({
  x: outline.reduce((sum, p) => sum + p.x, 0) / outline.length,
  y: outline.reduce((sum, p) => sum + p.y, 0) / outline.length,
})

const alongX = (line: Line, w: number): Vec2[] =>
  Array.from({ length: Math.ceil(w / 3) + 5 }, (_, i) => ({ x: i * 3 - 6, y: line(i * 3 - 6) }))

/** A canal that winds down the map, off to a side of its middle. */
function canalDown(w: number, h: number, rng: Rng): Canal {
  const x = w * rng.pick([rng.range(0.24, 0.32), rng.range(0.68, 0.76)])
  const line = crossing({ x, y: -14 }, { x: x + rng.range(-5, 5), y: h + 14 }, 1.6, rng)
  const at: Line = (y) => {
    const i = Math.max(
      1,
      line.findIndex((p) => p.y >= y),
    )
    const [a, b] = [line[i - 1], line[i]]
    return a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y || 1)
  }
  return { line, at, width: 4 }
}

/** The water, its stone banks, and a bridge where each street goes over it. */
function waterway(
  c: Canvas,
  b: Biome,
  { line, at, width }: Canal,
  across: { line: Line; width: number }[],
  rng: Rng,
): void {
  const outline = ribbon(line, () => width)
  c.water(outline, { ...b.water, blend: 0.9 })
  for (const bank of [outline.slice(0, line.length), outline.slice(line.length)])
    c.path(bank, "Stone Curb", 0.55, { layer: 30, smooth: 0 })
  c.takeLine(line, width + 0.8)
  for (const s of across) {
    const mid = meet(s.line, at, line[0].x)
    const way = [-3, 0, 3].map((d) => ({ x: mid.x + d, y: s.line(mid.x + d) }))
    bridge(c, way, mid, width + 1.6, s.width - 0.6)
  }
  for (const p of line) {
    if (!rng.chance(0.16) || across.some((s) => Math.abs(s.line(p.x) - p.y) < 5)) continue
    const side = { x: p.x + rng.pick([-1, 1]) * width * 0.22, y: p.y }
    const name = rng.pick(CANAL_SPRITES)
    c.object(name, side, { rot: rng.pick([0, 180]) + rng.range(-6, 6), scale: 0.8, layer: 60 })
  }
}
export const CANAL_SPRITES = ["Farm and Harbor/Rowboat", "Farm and Harbor/Canoe"]

/** Somewhere along a block's edge: how the street runs there, and which way is in. */
interface Front {
  at: Vec2
  along: Vec2
  inward: Vec2
}

/** Walks a block's side: `at(s)` is the spot `s` tiles along it. */
function sideOf(r: Block, i: number): { length: number; at: (s: number) => Front } {
  const points = Array.from(
    { length: SIDE_STEPS + 1 },
    (_, k) => r.outline[(i * SIDE_STEPS + k) % r.outline.length],
  )
  const steps = points.slice(1).map((p, k) => gap(points[k], p))
  const length = steps.reduce((sum, d) => sum + d, 0)
  const at = (s: number): Front => {
    let k = 0
    let left = s
    while (k < steps.length - 1 && left > steps[k]) left -= steps[k++]
    const [a, b] = [points[k], points[k + 1]]
    const along = { x: (b.x - a.x) / steps[k], y: (b.y - a.y) / steps[k] }
    return {
      at: { x: a.x + along.x * left, y: a.y + along.y * left },
      along,
      inward: { x: -along.y, y: along.x },
    }
  }
  return { length, at }
}

/** Which way something looks (0 is down) that has `inward` at its back. */
const facing = (inward: Vec2) => (Math.atan2(inward.x, -inward.y) * 180) / Math.PI

/** What a house stands back from its street, at least. */
const STEP = 0.55

/** Where a front `w` wide and `h` deep fits, by the street at `f`, inside its block. */
function plotAt(r: Block, f: Front, w: number, h: number): Vec2 | null {
  const spot = (u: number, v: number) => ({
    x: f.at.x + f.along.x * u + f.inward.x * v,
    y: f.at.y + f.along.y * u + f.inward.y * v,
  })
  const within = (p: Vec2) =>
    pointInPolygon(p, r.outline) && distanceTo(p, r.outline, true) > STEP - 0.05
  for (let back = STEP; back < STEP + 1; back += 0.2) {
    const corners = [spot(-w / 2, back), spot(w / 2, back)]
    const rear = [spot(-w / 2, back + h), spot(w / 2, back + h)]
    if ([...corners, ...rear].every(within)) return spot(0, back + h / 2)
  }
  return null
}

/** Houses along a block's four sides, shoulder to shoulder, each looking at its street. */
function build(
  c: Canvas,
  q: Quarter,
  r: Block,
  landmarks: Plot[],
  props: { roof: boolean; windows: boolean },
  rng: Rng,
): Lot[] {
  const lots: Lot[] = []
  const houses = underRoof(c, q.houses, props.roof)
  if (houses.length === 0) return lots
  const seen = (p: Vec2, reach: number) =>
    p.x > -reach && p.y > -reach && p.x < c.width + reach && p.y < c.height + reach
  const middle = center(r)
  const whole = middle.x > 6 && middle.y > 6 && middle.x < c.width - 6 && middle.y < c.height - 6
  const big = whole ? landmarks.pop() : undefined
  if (big) {
    const usual = c.recipeSize(big.id)
    const heart = { x: c.width / 2, y: c.height / 2 }
    const sides = [0, 1, 2, 3].map((i) => sideOf(r, i))
    const near = (s: (typeof sides)[number]) => gap(s.at(s.length / 2).at, heart)
    const [side] = sides.sort((a, b) => near(a) - near(b))
    if (usual) {
      const w = Math.min(usual.w, side.length * 0.66)
      const f = side.at(side.length / 2)
      for (const h of [usual.h, usual.h * 0.85, usual.h * 0.7]) {
        const at = plotAt(r, f, w, h)
        const lot = at && settle(c, big, at, rng, { w, h, rot: facing(f.inward), pad: 0.3, props })
        if (!lot) continue
        lots.push(lot)
        break
      }
    }
  }
  // Those that go across first: the rows on the side streets fill in between.
  for (const i of [2, 0, 1, 3]) {
    const side = sideOf(r, i)
    let from = STEP
    let row = 0
    while (from < side.length - 5) {
      const room = side.length - STEP - from
      const w = Math.min(room, rng.range(6.4, 10))
      const h = rng.range(DEPTH - 1.2, DEPTH + 0.6)
      const f = side.at(from + w / 2)
      const at = plotAt(r, f, w, h)
      if (!at || !seen(at, 6)) {
        from += 0.8
        continue
      }
      const lot = house(c, r, rng.weighted(houses, weightOf), at, { w, h }, f, props, rng)
      if (!lot) {
        from += 0.8
        continue
      }
      lots.push(lot)
      row++
      // Now and then there's a way in to the yard.
      const passage = row % 3 === 0 && rng.chance(0.4)
      from += w + (passage ? rng.range(1.8, 2.6) : rng.range(0.1, 0.1 + q.gap))
    }
  }
  return lots
}

/** A house by its street; some have a wing that goes back into the yard. */
function house(
  c: Canvas,
  r: Block,
  plot: Plot,
  at: Vec2,
  { w, h }: { w: number; h: number },
  f: Front,
  props: { roof: boolean; windows: boolean },
  rng: Rng,
): Lot | null {
  const rot = facing(f.inward)
  const winged = rng.chance(0.4)
  const [more, width, s] = [rng.range(2.6, 4.2), w * rng.range(0.42, 0.55), rng.pick([-1, 1])]
  const plain = () => settle(c, plot, at, rng, { w, h, rot, pad: 0.02, props })
  if (!winged) return plain()
  // Seen with its front down.
  const [back, front, inner] = [-h / 2, h / 2, s * (w / 2 - width)]
  const shape = [
    { x: (-s * w) / 2, y: front },
    { x: (-s * w) / 2, y: back },
    { x: inner, y: back },
    { x: inner, y: back - more },
    { x: (s * w) / 2, y: back - more },
    { x: (s * w) / 2, y: front },
  ].map((p) => {
    const d = turn(p, rot)
    return { x: at.x + d.x, y: at.y + d.y }
  })
  const d = turn({ x: (s * (w - width)) / 2, y: back - more / 2 }, rot)
  const wing = { x: at.x + d.x, y: at.y + d.y, w: width, h: more, rot }
  const main = { ...at, w, h, rot }
  const inside = shape.every((p) => pointInPolygon(p, r.outline))
  if (!inside || !c.isFree(main) || !c.isFree({ ...wing, h: more + 0.6 })) return plain()
  const done = c.furniture(plot.id, s > 0 ? shape : [...shape].reverse(), {
    seed: rng.int(1, 99999),
    props: { ...(plot.props ? rng.pick(plot.props) : {}), ...props },
    rotation: rot,
  })
  if (!done) return null
  c.take(main)
  c.take(wing)
  return { at, w, h, rot }
}

/** A block without houses: paved, with something in the middle, and trees and stalls around it. */
function square(
  c: Canvas,
  b: Biome,
  q: Quarter,
  r: Block,
  cold: boolean,
  dark: string | null,
  rng: Rng,
): void {
  const mid = center(r)
  const ring = (k: number) =>
    curve(
      [...r.outline, r.outline[0]].map((p) => ({
        x: mid.x + (p.x - mid.x) * k,
        y: mid.y + (p.y - mid.y) * k,
      })),
      2,
    )
  c.pattern(ring(0.94), q.paving, {
    layer: LAYERS.belowGround + 10,
    color: cold ? "#dfe6f0" : undefined,
  })
  c.path(ring(0.94), "Stone Curb", 0.4, { smooth: 0, layer: -380 })
  // Under the snow a garden is gone, and a cloister's lawn is bare earth.
  const plots = cold
    ? q.square
        .filter((p) => p.id !== "garden")
        .map((p) => (p.id === "cloister" ? { ...p, props: [{ garth: "earth" }] } : p))
    : q.square
  const [plot] = rng.shuffle(known(c, plots))
  const size = plot && c.recipeSize(plot.id)
  if (plot && size) {
    const k = Math.min(1.2, (r.box.w * 0.68) / size.w, (r.box.h * 0.62) / size.h)
    settle(c, plot, mid, rng, { w: size.w * k, h: size.h * k, pad: 0.5 })
  }
  const around = ring(0.82)
  const total = around.slice(1).reduce((sum, p, i) => sum + gap(p, around[i]), 0)
  const n = Math.round(total / 2.7)
  let walked = 0
  let next = 0
  around.slice(1).forEach((p, i) => {
    walked += gap(p, around[i])
    if (walked < (next * total) / n) return
    const out = { x: p.x - mid.x, y: p.y - mid.y }
    const rot = (Math.atan2(-out.x, out.y) * 180) / Math.PI
    const kind = next++ % 4
    if (kind === 0 || kind === 2) {
      const tree = { scale: rng.range(0.6, 0.8), rot: rng.range(0, 360), layer: LAYERS.high }
      if (q.trees || kind === 0) c.stand(rng.pick(b.trees), p, tree, -0.2)
      else c.stand(rng.pick(CITY_SPRITES.stalls), p, { rot }, 0.15)
    } else if (kind === 1) {
      if (c.stand("Town/Street Lamp", p, {}, 0) && dark)
        c.light(p, { range: 7, intensity: dark === "night" ? 0.65 : 0.42, color: "#ffc37a" })
    } else c.stand(rng.pick(q.seats), p, { rot }, 0.15)
  })
}

/** Behind the houses: beds in rows, sheds, what's left there, and trees over it. */
function yard(c: Canvas, b: Biome, q: Quarter, r: Block, cold: boolean, rng: Rng): void {
  const { box } = r
  const spot = () => ({
    x: rng.range(box.x + 1, box.x + box.w - 1),
    y: rng.range(box.y + 1, box.y + box.h - 1),
  })
  const inside = (p: Vec2) => pointInPolygon(p, r.outline) && distanceTo(p, r.outline, true) > 1.2
  if (!cold)
    for (let i = 0; i < 5; i++) {
      const at = spot()
      const bed = rng.pick(q.beds)
      const { h } = c.size(bed)
      for (let k = 0; k < 4; k++) {
        const p = { x: at.x, y: at.y + k * (h + 0.35) }
        if (inside(p) && !c.stand(bed, p, {}, 0.15)) break
      }
    }
  const tries = (box.w * box.h) / 1.8
  for (let i = 0; i < tries; i++) {
    const at = spot()
    if (!inside(at)) continue
    const kind = rng.next()
    const rot = rng.range(0, 360)
    if (kind < 0.34)
      c.stand(rng.pick(b.trees), at, { rot, scale: rng.range(0.9, 1.45), layer: LAYERS.high }, -0.1)
    else if (kind < 0.52)
      c.stand(
        rng.pick(q.courtyard),
        at,
        { rot: rng.pick([0, 90, 180, 270]) + rng.range(-6, 6) },
        0.2,
      )
    else if (kind < 0.72) c.stand(rng.pick(b.bushes), at, { rot, scale: rng.range(0.7, 1) })
    else c.stand(rng.pick(b.tufts), at, { rot, scale: rng.range(0.7, 1) })
  }
}

function furnish(
  c: Canvas,
  b: Biome,
  q: Quarter,
  across: { line: Line; width: number }[],
  lanes: { from: Vec2; to: Vec2; width: number }[],
  dark: string | null,
  rng: Rng,
): void {
  const ways = [
    ...across.map((s) => ({ line: alongX(s.line, c.width), width: s.width, wide: true })),
    ...lanes.map((l) => {
      const at = (t: number) => ({
        x: l.from.x + (l.to.x - l.from.x) * t,
        y: l.from.y + (l.to.y - l.from.y) * t,
      })
      return { line: [0.18, 0.34, 0.5, 0.66, 0.82].map(at), width: l.width, wide: false }
    }),
  ]
  const lamp = (at: Vec2) => {
    if (!c.stand("Town/Street Lamp", at, {}, 0) || !dark) return
    c.light(at, { range: 7, intensity: dark === "night" ? 0.75 : 0.5, color: "#ffc37a" })
  }
  for (const { line, width, wide } of ways) {
    line.slice(1).forEach((p, i) => {
      const a = line[i]
      const len = gap(a, p) || 1
      const along = { x: (p.x - a.x) / len, y: (p.y - a.y) / len }
      const rot = (Math.atan2(along.y, along.x) * 180) / Math.PI
      const aside = (d: number) => ({ x: p.x - along.y * d, y: p.y + along.x * d })
      const edge = width / 2 - 0.35
      const side = i % 2 === 0 ? 1 : -1
      if (i % 3 === 0) lamp(aside(side * edge))
      else if (wide && q.trees && i % 3 === 1) {
        const tree = { scale: 0.55, rot: rng.range(0, 360), layer: LAYERS.high }
        for (const s of [-1, 1]) c.stand(b.trees[0], aside(s * edge), tree, -0.15)
      }
      if (wide && rng.chance(0.2)) {
        const look = { rot: rot + 90 + rng.pick([0, 180]) + rng.range(-6, 6), layer: LAYERS.mid }
        c.stand(rng.pick(CITY_SPRITES.carts), aside(rng.range(-0.7, 0.7)), look, 0.2)
      }
      // Things left against the walls.
      if (rng.chance(0.6)) {
        const by = aside(rng.pick([-1, 1]) * (width / 2 + 0.05))
        for (let k = 0; k < rng.int(1, 3); k++) {
          const at = { x: by.x + along.x * k * 0.9, y: by.y + along.y * k * 0.9 }
          c.stand(rng.pick(q.doorstep), at, { rot: rot + rng.range(-8, 8) }, 0.02)
        }
      }
      if (rng.chance(0.5)) {
        const at = aside(rng.pick([-1, 1]) * (width / 2 - rng.range(0, 0.3)))
        c.stand(rng.pick(b.tufts), at, { rot: rng.range(0, 360), scale: 0.6 })
      }
    })
  }
}
