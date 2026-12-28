import { type Vec2 } from "../map/model/types"
import { type Rect } from "../rooms/shapes"
import { Canvas, distanceTo, smooth, type GeneratorKit } from "./canvas"
import { LEVEL, type MapDraft } from "./dungeon"
import { raise, windows, type BuildingLook, type Gap, type Unit } from "./floorplan"
import { awayFrom, known, settle, type Lot, type Plot } from "./lots"
import { type Resolved, sizeWithin } from "./options"
import { ambientAt, BIOMES, grow, layGround, roads, type Biome } from "./outdoors"
import { type Rng } from "./rng"

/** Monasteries: a church and ranges of rooms around a cloister, and the monks' land about it. */

interface Order extends BuildingLook {
  biome: Biome
  door: string
  gate: string
  window: string
  chapel: string
  cells: string
  cloister: string
  /** What the cloister goes around: grass, or earth where none grows. */
  garth: "grass" | "earth"
  fence: string
}

export const ORDERS: Record<string, Order> = {
  stone: {
    biome: { ...BIOMES.plains, woods: 0.45, trees: BIOMES.forest.trees },
    wall: "Abbey Stone Wall",
    floor: "Grey Flagstones",
    door: "Oak Plank Door",
    gate: "Oak Double Door",
    window: "Lattice Window",
    chapel: "light",
    cells: "stone",
    cloister: "stone",
    garth: "grass",
    fence: "Fieldstone Wall",
  },
  brick: {
    biome: { ...BIOMES.autumn, woods: 0.5 },
    wall: "Brown Brick Wall",
    floor: "Grey Flagstones",
    door: "Oak Plank Door",
    gate: "Oak Double Door",
    window: "Four Pane Window",
    chapel: "village",
    cells: "white",
    cloister: "stone",
    garth: "grass",
    fence: "Brown Brick Wall",
  },
  sand: {
    biome: BIOMES.desert,
    wall: "Sandstone Ashlar Wall",
    floor: "Sandstone Flagstones",
    door: "Pine Plank Door",
    gate: "Pine Double Door",
    window: "Lattice Window",
    chapel: "light",
    cells: "white",
    cloister: "sand",
    garth: "earth",
    fence: "Sandstone Rubble",
  },
  snow: {
    biome: { ...BIOMES.snow, woods: 0.5 },
    wall: "Three-Course Stone Wall",
    floor: "Grey Flagstones",
    door: "Studded Door",
    gate: "Studded Double Door",
    window: "Stone Frame Window",
    chapel: "dark",
    cells: "stone",
    cloister: "stone",
    garth: "earth",
    fence: "Weathered Stone Wall",
  },
}

export const ABBEY_ROOMS = [
  "chapel",
  "cloister",
  "library",
  "scriptorium",
  "monastery-cells",
  "kitchen",
  "dining-room",
  "infirmary",
  "study",
  "dungeon-storage",
  "crypt",
  "ossuary",
].map((id) => ({ id }))

/** What the monks live on, around the walls. */
export const ABBEY_LAND: Plot[] = [
  { id: "graveyard", size: [11, 9], props: [{ variant: "kept", mausoleum: false }] },
  { id: "vegetable-garden" },
  { id: "orchard", props: [{ variant: "apple" }] },
  { id: "apiary" },
  { id: "vineyard" },
  { id: "meditation-garden" },
  { id: "crop-field", size: [11, 8], props: [{ crop: "cabbage" }, { crop: "mixed" }] },
]
/** Of those, what does without a green season. */
export const HARSH_LAND: Plot[] = [
  {
    id: "graveyard",
    size: [11, 9],
    props: [{ variant: "haunted", mausoleum: true }],
    bare: true,
  },
  { id: "stable", size: [10, 7], props: [{ variant: "stone", roof: false }] },
  { id: "bell-tower" },
]
export const ABBEY_SPRITES = ["Dungeon/Trapdoor", "Town/Ladder", "Town/Street Lamp"]

const SIZES: Record<
  string,
  { church: number; court: [number, number]; range: number; rim: [number, number] }
> = {
  small: { church: 9, court: [12, 11], range: 6, rim: [8, 7] },
  medium: { church: 9, court: [14, 13], range: 7, rim: [14, 11] },
  large: { church: 11, court: [18, 15], range: 8, rim: [18, 14] },
  huge: { church: 12, court: [22, 18], range: 9, rim: [24, 19] },
}

export function makeMonastery(o: Resolved, kit: GeneratorKit, rng: Rng): MapDraft {
  const { picks } = o
  const t = ORDERS[picks.theme] ?? ORDERS.stone
  const b = t.biome
  const s = sizeWithin(
    SIZES,
    o,
    (size, at) =>
      size.church + size.court[0] + size.range + 5 <= at.width &&
      2 * size.range + size.court[1] + 4 <= at.height,
  )
  const dice = rng.fork("layout")
  const [gw, gh] = s.court
  const whole = { w: s.church + gw + s.range + 1, h: 2 * s.range + gh }
  const nave = whole.h - 2 + dice.int(0, 2)
  const w = Math.max(o.custom?.width ?? whole.w + 2 * s.rim[0], whole.w + 4)
  const h = Math.max(o.custom?.height ?? whole.h + 2 * s.rim[1], whole.h + 4)
  const c = new Canvas(w, h, rng, kit, LEVEL)
  const x0 = Math.round((w - whole.w) / 2)
  const y0 = Math.max(1, Math.round((h - whole.h) * 0.42))
  layGround(c, b)

  const { units, gaps, gate, church, trap } = plan(t, picks, s, { x: x0, y: y0, ...whole }, nave)
  for (const [a, z] of outside(units)) gaps.push(...windows(a, z, t.window, 3.6, gaps))
  const door = { x: church.x + church.w / 2, y: church.y + church.h }
  const cross = Math.min(h - 2, Math.max(gate.y, door.y) + 3.4)
  const ways = [
    {
      line: [
        { x: gate.x, y: gate.y + 0.5 },
        { x: gate.x, y: cross },
        { x: gate.x + dice.range(-2, 2), y: h + 3 },
      ],
      width: 2.8,
    },
    {
      line: [
        { x: door.x, y: door.y + 0.5 },
        { x: door.x, y: cross },
        { x: gate.x, y: cross },
      ],
      width: 2.2,
    },
  ]
  roads(c, b, ways)
  raise(c, units, gaps, t, rng.fork("rooms"))

  const lots: Lot[] = [
    {
      at: { x: x0 + whole.w / 2, y: y0 + whole.h / 2 },
      w: whole.w,
      h: Math.max(whole.h, nave),
      rot: 0,
    },
  ]
  land(c, b, t, { x: x0, y: y0, ...whole }, ways[0].line, lots, dice)
  const dark = picks.time !== "day"
  for (const at of [
    { x: gate.x - 2.4, y: gate.y + 1.6 },
    { x: gate.x + 2.4, y: gate.y + 1.6 },
    { x: door.x + 2.2, y: door.y + 1.4 },
  ]) {
    if (c.stand("Town/Street Lamp", at, {}, 0) && dark)
      c.light(at, { range: 6.5, intensity: 0.65, color: "#ffc37a" })
  }
  grow(c, b, {
    woods: 1.2,
    where: (x, y) =>
      Math.min(awayFrom(lots, 0.8, 4)(x, y), smooth(1.6, 3.4, distanceTo({ x, y }, ways[0].line))),
  })
  let below: Canvas | undefined
  if (trap) {
    c.object("Dungeon/Trapdoor", trap)
    below = vaults(c, church, trap, rng.fork("vaults"))
  }
  return { canvas: c, below, ambient: ambientAt(picks.time, picks.theme === "snow") }
}

function plan(
  t: Order,
  picks: Record<string, string>,
  s: { church: number; court: [number, number]; range: number },
  r: Rect,
  nave: number,
) {
  const [gw, gh] = s.court
  const d = s.range
  const x = r.x + s.church
  const east = x + gw
  const south = r.y + d + gh
  const range = d + 1
  const church: Unit = {
    x: r.x,
    y: r.y,
    w: s.church,
    h: nave,
    recipe: "chapel",
    props: { variant: t.chapel, windows: false, roof: false },
  }
  const court: Unit = {
    x,
    y: r.y + d,
    w: gw,
    h: gh,
    recipe: "cloister",
    props: { variant: t.cloister, garth: t.garth },
  }
  const half = Math.round(gw * 0.55)
  // The way in goes through the south range, between the kitchen and the table.
  const pass = 3
  const west = Math.round((gw - pass) / 2)
  const gate = { x: x + west + pass / 2, y: r.y + r.h }
  const plain = { windows: false, roof: false }
  const upper = Math.round(gh * 0.5) + d
  const units: Unit[] = [
    church,
    court,
    {
      x,
      y: r.y,
      w: half,
      h: d,
      recipe: "library",
      props: { variant: "oak", ...plain },
      floor: t.floor,
    },
    {
      x: x + half,
      y: r.y,
      w: gw - half,
      h: d,
      recipe: "scriptorium",
      props: { variant: "monastic", ...plain },
      floor: t.floor,
    },
    {
      x: east,
      y: r.y,
      w: range,
      h: upper,
      recipe: "monastery-cells",
      props: { variant: t.cells, ...plain },
    },
    {
      x: east,
      y: r.y + upper,
      w: range,
      h: r.h - upper,
      recipe: "infirmary",
      props: { variant: "temple", ...plain },
      floor: t.floor,
    },
    {
      x,
      y: south,
      w: west,
      h: d,
      recipe: "kitchen",
      props: { variant: "stone", ...plain },
      floor: t.floor,
    },
    { x: x + west, y: south, w: pass, h: d, floor: t.floor },
    {
      x: x + west + pass,
      y: south,
      w: gw - west - pass,
      h: d,
      recipe: "dining-room",
      props: { variant: "family", ...plain },
      floor: t.floor,
    },
  ]
  const gaps: Gap[] = [
    { at: { x: r.x + s.church / 2, y: r.y + nave }, item: t.gate, width: 2, clear: 1.6 },
    { at: { x, y: r.y + d + 2 }, item: t.door },
    { at: { x: x + 2, y: r.y + d }, item: t.door },
    { at: { x: x + gw - 2, y: r.y + d }, item: t.door },
    { at: { x: x + half, y: r.y + d / 2 }, item: t.door },
    { at: { x: east, y: r.y + upper - 2 }, item: t.door },
    { at: { x: east, y: r.y + upper + 2 }, item: t.door },
    { at: { x: gate.x, y: south }, item: t.gate, width: 2, clear: 1.6 },
    { at: { x: x + west, y: south + d / 2 }, item: t.door },
    { at: { x: x + west + pass, y: south + d / 2 }, item: t.door },
    { at: gate, item: t.gate, width: 2, clear: 1.6 },
  ]
  const trap = picks.crypt === "yes" ? { x: r.x + s.church - 1.1, y: r.y + nave * 0.24 } : undefined
  if (trap) gaps.push({ at: { x: r.x + s.church, y: trap.y }, clear: 1.6, width: 1.4 })
  return { units, gaps, gate, church, trap }
}

/** The stretches of the units' sides that no other unit is against. */
export function outside(units: readonly Unit[]): [Vec2, Vec2][] {
  const out: [Vec2, Vec2][] = []
  const free = (x: number, y: number) =>
    !units.some((u) => x > u.x && x < u.x + u.w && y > u.y && y < u.y + u.h)
  for (const u of units) {
    if (!u.recipe) continue
    const sides: [Vec2, Vec2, Vec2][] = [
      [
        { x: u.x, y: u.y },
        { x: u.x + u.w, y: u.y },
        { x: 0, y: -0.3 },
      ],
      [
        { x: u.x, y: u.y + u.h },
        { x: u.x + u.w, y: u.y + u.h },
        { x: 0, y: 0.3 },
      ],
      [
        { x: u.x, y: u.y },
        { x: u.x, y: u.y + u.h },
        { x: -0.3, y: 0 },
      ],
      [
        { x: u.x + u.w, y: u.y },
        { x: u.x + u.w, y: u.y + u.h },
        { x: 0.3, y: 0 },
      ],
    ]
    for (const [a, z, d] of sides) {
      const n = Math.max(1, Math.round(Math.hypot(z.x - a.x, z.y - a.y)))
      const at = (k: number) => ({
        x: a.x + ((z.x - a.x) * k) / n,
        y: a.y + ((z.y - a.y) * k) / n,
      })
      let from = -1
      for (let k = 0; k <= n; k++) {
        const p = at(k + 0.5)
        const open = k < n && free(p.x + d.x, p.y + d.y)
        if (open && from < 0) from = k
        if (open || from < 0) continue
        if (k - from >= 3) out.push([at(from), at(k)])
        from = -1
      }
    }
  }
  return out
}

/** Gardens, graves and fields on what's left of the map, inside a low wall. */
function land(c: Canvas, b: Biome, t: Order, r: Rect, way: Vec2[], lots: Lot[], rng: Rng): void {
  const harsh = b.cold || b === BIOMES.desert
  const plots = known(c, harsh ? HARSH_LAND : ABBEY_LAND)
  const [first, ...rest] = plots
  const order = first ? [first, ...rng.shuffle(rest)] : []
  const [left, right] = [r.x, c.width - r.x - r.w]
  const spots: Vec2[] = [
    { x: left / 2, y: r.y + r.h * 0.24 },
    { x: c.width - right / 2, y: r.y + r.h * 0.24 },
    { x: left / 2, y: r.y + r.h * 0.76 },
    { x: c.width - right / 2, y: r.y + r.h * 0.76 },
    { x: r.x + r.w * 0.86, y: (r.y + r.h + c.height) / 2 + 0.6 },
    { x: r.x + r.w * 0.14, y: (r.y + r.h + c.height) / 2 + 1.6 },
  ]
  for (const at of spots) {
    const plot = order[0]
    const size = plot && (plot.size ? { w: plot.size[0], h: plot.size[1] } : c.recipeSize(plot.id))
    if (!plot || !size) break
    // As large as it goes between the building and the map's edge.
    const wide = at.x < r.x || at.x > r.x + r.w ? (at.x < r.x ? left : right) - 3 : r.w * 0.4
    const tall = at.y > r.y + r.h ? c.height - r.y - r.h - 3 : r.h * 0.46
    const k = Math.min(1.2, wide / size.w, tall / size.h)
    if (Math.min(size.w, size.h) * k < 4.5) continue
    const props = harsh ? { roof: false } : undefined
    const lot = settle(c, plot, at, rng, { w: size.w * k, h: size.h * k, props, pad: 0.4 })
    if (!lot) continue
    lots.push(lot)
    order.shift()
  }
  // The outer wall, with room for the road.
  const m = 1.1
  if (Math.min(left, right) < 7 || c.height - r.y - r.h < 6 || r.y < 3) return
  const gate = way.reduce((best, p) =>
    Math.abs(p.y - c.height) < Math.abs(best.y - c.height) ? p : best,
  )
  c.wall(
    [
      { x: gate.x + 2, y: c.height - m },
      { x: c.width - m, y: c.height - m },
      { x: c.width - m, y: m },
      { x: m, y: m },
      { x: m, y: c.height - m },
      { x: gate.x - 2, y: c.height - m },
    ],
    t.fence,
  )
  c.takeRect(0, 0, c.width, m + 0.6)
  c.takeRect(0, 0, m + 0.6, c.height)
  c.takeRect(c.width - m - 0.6, 0, m + 0.6, c.height)
  c.takeRect(0, c.height - m - 0.6, c.width, m + 0.6)
}

/** Under the church: the tombs of those who came before. */
function vaults(up: Canvas, church: Unit, trap: Vec2, rng: Rng): Canvas {
  const c = new Canvas(up.width, up.height, rng, up.kit, "level-2")
  c.paint("Shadow Ground", 1)
  const cut = Math.round(church.h * 0.52)
  const look = { wall: "Dark Rubble Wall", floor: "Rough Stone" }
  const side = Math.min(10, church.w + 1)
  const units: Unit[] = [
    { ...church, h: cut, recipe: "crypt", props: { variant: "noble" }, floor: look.floor },
    {
      x: church.x,
      y: church.y + cut,
      w: church.w,
      h: church.h - cut,
      recipe: "crypt",
      props: { variant: "ruined" },
      floor: look.floor,
    },
    {
      x: church.x + church.w,
      y: church.y + cut - 3,
      w: side,
      h: side,
      recipe: "ossuary",
      props: { variant: "old" },
      floor: look.floor,
    },
  ]
  const gaps: Gap[] = [
    { at: { x: church.x + church.w / 2, y: church.y + cut }, item: "Stone Arch", clear: 1.4 },
    { at: { x: church.x + church.w, y: church.y + cut + 2 }, item: "Stone Arch", clear: 1.4 },
    { at: { x: church.x + church.w, y: trap.y }, clear: 1.6, width: 1.4 },
  ]
  raise(c, units, gaps, look, rng)
  c.object("Town/Ladder", trap)
  return c
}
