import { type Vec2 } from "../map/model/types"
import { type PropValues } from "../rooms/recipe"
import { type Rect } from "../rooms/shapes"
import { Canvas, distanceTo, LAYERS, smooth, type GeneratorKit } from "./canvas"
import { LEVEL, type MapDraft } from "./dungeon"
import { raise, windows, type BuildingLook, type Gap, type Unit } from "./floorplan"
import { awayFrom, known, settle, type Lot, type Plot } from "./lots"
import { outside } from "./monastery"
import { type Resolved, sizeWithin } from "./options"
import { ambientAt, BIOMES, grow, layGround, roads, type Biome } from "./outdoors"
import { type Rng } from "./rng"

/** Mansions: rooms on both sides of a long hall, with wings, and gardens in front. */

interface Style extends BuildingLook {
  biome: Biome
  drive: string
  door: string
  gate: string
  window: string
  fence: string
  garden: string
  /** Which look its rooms take, by recipe. */
  variants: Record<string, string>
  /** Webs in the corners, dead trees, and nobody to light the lamps. */
  haunted?: boolean
}

const GREEN: Biome = { ...BIOMES.plains, woods: 0.4, trees: BIOMES.forest.trees }

export const MANSION_STYLES: Record<string, Style> = {
  stone: {
    biome: GREEN,
    wall: "Limestone Wall",
    floor: "Oak Planks",
    drive: "Fine Gravel",
    door: "Oak Plank Door",
    gate: "Oak Double Door",
    window: "Four Pane Window",
    fence: "Wrought Iron Fence",
    garden: "formal",
    variants: { "dining-room": "noble", "living-room": "blue", kitchen: "manor" },
  },
  brick: {
    biome: GREEN,
    wall: "Red Brick Wall",
    floor: "Oak Planks",
    drive: "Gravel",
    door: "Oak Plank Door",
    gate: "Oak Double Door",
    window: "Four Pane Window",
    fence: "Hedge",
    garden: "rose",
    variants: { "dining-room": "noble", "living-room": "burgundy", kitchen: "manor" },
  },
  timber: {
    biome: { ...BIOMES.autumn, woods: 0.5 },
    wall: "Half-Timber, Dark Posts",
    floor: "Oak Planks",
    drive: "Packed Earth",
    door: "Oak Plank Door",
    gate: "Oak Double Door",
    window: "Lattice Window",
    fence: "Hedge",
    garden: "green",
    variants: { "dining-room": "family", "living-room": "forest", kitchen: "rustic" },
  },
  haunted: {
    biome: { ...BIOMES.swamp, woods: 0.4 },
    wall: "Black Brick Wall",
    floor: "Dark Planks",
    drive: "Gravel",
    door: "Studded Door",
    gate: "Studded Double Door",
    window: "Lattice Window",
    fence: "Wrought Iron Fence",
    garden: "green",
    variants: {
      "dining-room": "dark",
      "living-room": "burgundy",
      bedroom: "dark",
      library: "dark",
      kitchen: "stone",
      "noble-bedroom": "violet",
    },
    haunted: true,
  },
}

/** On the garden side, where guests go; the rest are at the back and in the wings. */
export const FRONT_ROOMS = ["living-room", "study", "music-room", "portrait-gallery"].map((id) => ({
  id,
}))
export const FOYER = [{ id: "grand-foyer" }]
export const BACK_ROOMS = ["dining-room", "kitchen", "ballroom", "library"].map((id) => ({ id }))
export const WING_ROOMS = [
  "noble-bedroom",
  "bedroom",
  "bathroom",
  "kids-room",
  "trophy-room",
  "dressing-room",
  "library",
  "servants-quarters",
  "nursery",
  "painter-studio",
  "greenhouse",
].map((id) => ({ id }))
export const CELLAR_ROOMS = [
  { id: "wine-cellar" },
  { id: "dungeon-storage" },
  { id: "ritual-chamber" },
  { id: "vampire-crypt" },
  { id: "crypt" },
]
export const GARDENS: Plot[] = [{ id: "garden" }, { id: "greenhouse" }, { id: "graveyard" }]
export const MANSION_SPRITES = [
  "Stone and Fountains/Tiered Fountain",
  "Stone and Fountains/Dry Fountain",
  "Stone and Fountains/Statue",
  "Decor and Castle/Topiary Ball",
  "Decor and Castle/Garden Bench",
  "Dungeon/Cobweb",
  "Essentials/Potted Plant",
  "Town/Street Lamp",
  "Dungeon/Trapdoor",
  "Town/Ladder",
]
const RUNNER = "#6b2030"

const SIZES: Record<
  string,
  { side: number; foyer: number; deep: number; wing: number; rooms: number }
> = {
  small: { side: 8, foyer: 6, deep: 6, wing: 6, rooms: 1 },
  medium: { side: 9, foyer: 7, deep: 7, wing: 7, rooms: 1 },
  large: { side: 16, foyer: 9, deep: 7, wing: 8, rooms: 2 },
  huge: { side: 24, foyer: 10, deep: 8, wing: 9, rooms: 3 },
}
const HALL = 2
const wingsOf = (shape: string) => (shape === "bar" ? 0 : shape === "angled" ? 1 : 2)

export function makeMansion(o: Resolved, kit: GeneratorKit, rng: Rng): MapDraft {
  const { picks } = o
  const t = MANSION_STYLES[picks.theme] ?? MANSION_STYLES.stone
  const b = t.biome
  const s = sizeWithin(SIZES, o, (size, at) => {
    const asked = 2 * size.side + size.foyer + wingsOf(picks.shape) * size.wing
    return asked + 3 <= at.width && 2 * size.deep + HALL + 11 <= at.height
  })
  const dice = rng.fork("layout")
  // As many of its wings as there's room for.
  const spare = (o.custom?.width ?? Infinity) - 2 * s.side - s.foyer - 3
  const wings = Math.max(0, Math.min(wingsOf(picks.shape), Math.floor(spare / s.wing)))
  // Wings come forward around the court, or also back.
  const fore = wings > 0 ? 6 : 0
  const main = { w: 2 * s.side + s.foyer, h: 2 * s.deep + HALL }
  const tall = (o.custom?.height ?? Infinity) - main.h - fore - 5
  const back = picks.shape === "h" && wings > 0 && tall >= 5 ? 5 : 0
  const whole = { w: main.w + wings * s.wing, h: main.h + fore + back }
  const rim = { x: 7, top: 6, bottom: 13 }
  const w = Math.max(o.custom?.width ?? whole.w + 2 * rim.x, whole.w + 3)
  const h = Math.max(o.custom?.height ?? whole.h + rim.top + rim.bottom, whole.h + 5)
  const c = new Canvas(w, h, rng, kit, LEVEL)
  const x0 = Math.round((w - whole.w) / 2)
  const y0 = Math.max(1, Math.round((h - whole.h) * (rim.top / (rim.top + rim.bottom))))
  const left = wings === 2 || (wings === 1 && dice.chance(0.5))
  const at = { x: x0 + (left ? s.wing : 0), y: y0 + back }
  layGround(c, b)

  const { units, gaps } = plan(c, t, s, { ...at, ...main }, { left, wings, fore, back }, dice)
  const front = { x: at.x + main.w / 2, y: at.y + main.h }
  const stair = { x: at.x + s.side + 1.1, y: front.y - 1.4 }
  const cellar = picks.cellar === "yes"
  if (cellar) gaps.push({ at: { x: at.x + s.side, y: stair.y }, clear: 1.6, width: 1.4 })
  for (const [a, z] of outside(units)) gaps.push(...windows(a, z, t.window, 3, gaps))

  const drive = [
    { x: front.x, y: front.y + 0.5 },
    { x: front.x, y: h + 3 },
  ]
  const round = { x: front.x, y: Math.min(front.y + fore + 4.6, (front.y + h) / 2 + 1) }
  const open = h - front.y > 8
  roads(c, { ...b, roadEdge: b.ground }, [{ line: drive, width: 2.6 }], t.drive)
  c.paint(t.drive, (x, y) =>
    open ? 1 - smooth(2.6, 3.2, Math.hypot(x - round.x, y - round.y)) : 0,
  )
  raise(c, units, gaps, t, rng.fork("rooms"))
  dress(c, t, units, dice)

  const lots: Lot[] = [
    {
      at: { x: x0 + whole.w / 2, y: y0 + whole.h / 2 },
      w: whole.w,
      h: whole.h,
      rot: 0,
    },
  ]
  if (open) {
    const fountain = MANSION_SPRITES[t.haunted ? 1 : 0]
    c.object(fountain, round, { scale: 2.6 / Math.max(1, c.size(fountain).w) })
    c.take({ ...round, w: 3, h: 3, rot: 0 })
  }
  gardens(c, t, { x: x0, y: y0, ...whole }, front, lots, dice)
  const dark = picks.time !== "day"
  for (const sx of [-1, 1]) {
    for (const y of [front.y + 1.1, h - 2.4]) {
      const lamp = { x: front.x + sx * 2.1, y }
      if (c.stand("Town/Street Lamp", lamp, {}, 0) && dark && !t.haunted)
        c.light(lamp, { range: 6.5, intensity: 0.65, color: "#ffc37a" })
    }
    for (let y = front.y + 2.6; y < h - 3; y += 2.2)
      c.stand(
        t.haunted ? b.bushes[0] : "Decor and Castle/Topiary Ball",
        { x: front.x + sx * 3.7, y },
        { scale: 0.8 },
        0.1,
      )
  }
  grow(c, b, {
    woods: t.haunted ? 1.3 : 0.9,
    where: (x, y) =>
      Math.min(awayFrom(lots, 0.8, 3.4)(x, y), smooth(2.5, 5, distanceTo({ x, y }, drive))),
  })
  const below = cellar
    ? basement(c, t, { ...at, ...main }, s, stair, rng.fork("basement"))
    : undefined
  if (below) c.object("Dungeon/Trapdoor", stair)
  return { canvas: c, below, ambient: ambientAt(picks.time) }
}

function plan(
  c: Canvas,
  t: Style,
  s: { side: number; foyer: number; deep: number; wing: number; rooms: number },
  r: Rect,
  { left, wings, fore, back }: { left: boolean; wings: number; fore: number; back: number },
  rng: Rng,
) {
  const units: Unit[] = []
  const gaps: Gap[] = []
  /** Goes around its list, so the same room doesn't come up again until all have. */
  const deck = (list: { id: string }[]) => {
    const ids = known(c, list).map((p) => p.id)
    let i = 0
    return () => (ids.length > 0 ? ids[i++ % ids.length] : undefined)
  }
  const room = (id: string | undefined, box: Rect): Unit => {
    const props: PropValues = { windows: false, roof: false }
    if (id && t.variants[id]) props.variant = t.variants[id]
    // Tiles and boards of its own only where they suit: the rest is of a piece.
    return { ...box, recipe: id, props, floor: OWN_FLOOR.has(id ?? "") ? undefined : t.floor }
  }
  const north = deck([...BACK_ROOMS.slice(0, 2), ...rng.shuffle(BACK_ROOMS.slice(2))])
  const south = deck(rng.shuffle(FRONT_ROOMS))
  const far = deck([...WING_ROOMS.slice(0, 3), ...rng.shuffle(WING_ROOMS.slice(3))])
  const [hall, low] = [r.y + s.deep, r.y + s.deep + HALL]
  const middle = r.x + s.side
  const wide = s.side / s.rooms

  for (let i = 0; i < 2 * s.rooms; i++) {
    const x = i < s.rooms ? r.x + i * wide : middle + s.foyer + (i - s.rooms) * wide
    units.push(room(south(), { x, y: low, w: wide, h: s.deep }))
    gaps.push({ at: { x: x + (i % 2 ? 1.6 : wide - 1.6), y: low }, item: t.door })
  }
  // The foyer, open to the hall, a carpet from the door.
  units.push(room(known(c, FOYER)[0]?.id, { x: middle, y: low, w: s.foyer, h: s.deep }))
  gaps.push({ at: { x: middle + s.foyer / 2, y: r.y + r.h }, item: t.gate, width: 2, clear: 1.6 })
  gaps.push({ at: { x: middle + s.foyer / 2, y: low }, item: t.gate, width: 2, clear: 1.6 })
  const n = Math.max(2, Math.round(r.w / (s.side > 12 ? 9.5 : 8.5)))
  let from = r.x
  for (let i = 0; i < n; i++) {
    const to = i === n - 1 ? r.x + r.w : Math.round(r.x + (r.w * (i + 1)) / n + rng.int(-1, 1))
    units.push(room(north(), { x: from, y: r.y, w: to - from, h: s.deep }))
    gaps.push({ at: { x: (from + to) / 2 + rng.int(-1, 1), y: hall }, item: t.door })
    from = to
  }
  const sides = [...(left ? [-1] : []), ...(wings === 2 || !left ? [1] : [])].slice(0, wings)
  const [x1, x2] = [
    r.x - (sides.includes(-1) ? s.wing : 0),
    r.x + r.w + (sides.includes(1) ? s.wing : 0),
  ]
  units.push({ x: r.x, y: hall, w: r.w, h: HALL, floor: t.floor })
  for (const side of sides) {
    const x = side < 0 ? x1 : x2 - s.wing
    const inner = side < 0 ? r.x : r.x + r.w
    // The hall ends at the wing, whose two rooms open onto its last stretch.
    units.push({ x, y: hall, w: s.wing, h: HALL, floor: t.floor })
    gaps.push({ at: { x: inner, y: hall + HALL / 2 }, item: undefined, clear: 0 })
    const up = { x, y: r.y - back, w: s.wing, h: s.deep + back }
    const down = { x, y: low, w: s.wing, h: s.deep + fore }
    const doorAt = x + s.wing / 2
    if (back > 0) {
      const cut = Math.round(up.h / 2)
      units.push(
        room(far(), { ...up, h: cut }),
        room(far(), { ...up, y: up.y + cut, h: up.h - cut }),
      )
      gaps.push({ at: { x: x + 1.8, y: up.y + cut }, item: t.door })
    } else units.push(room(far(), up))
    gaps.push({ at: { x: doorAt, y: hall }, item: t.door })
    const cut = Math.round(down.h / 2)
    units.push(
      room(far(), { ...down, h: cut }),
      room(far(), { ...down, y: down.y + cut, h: down.h - cut }),
    )
    gaps.push({ at: { x: doorAt, y: low }, item: t.door })
    gaps.push({ at: { x: x + s.wing - 1.8, y: down.y + cut }, item: t.door })
  }
  return { units, gaps }
}
const OWN_FLOOR = new Set(["kitchen", "bathroom", "greenhouse"])

/** Carpets and plants along the halls, and what the years have left. */
function dress(c: Canvas, t: Style, units: readonly Unit[], rng: Rng): void {
  const color = t.haunted ? "#43343f" : RUNNER
  for (const u of units) {
    if (!u.recipe) {
      const across = u.w > u.h
      const [mx, my] = across ? [0.5, u.h * 0.27] : [u.w * 0.31, 0.6]
      const rug = { x: u.x + mx, y: u.y + my, w: u.w - 2 * mx, h: u.h - 2 * my }
      c.pattern(
        [
          { x: rug.x, y: rug.y },
          { x: rug.x + rug.w, y: rug.y },
          { x: rug.x + rug.w, y: rug.y + rug.h },
          { x: rug.x, y: rug.y + rug.h },
        ],
        null,
        { color, outline: true },
      )
      if (!across) {
        for (const x of [u.x + 0.75, u.x + u.w - 0.75])
          c.object("Essentials/Potted Plant", { x, y: u.y + 0.75 })
        c.light(
          { x: u.x + u.w / 2, y: u.y + u.h / 2 },
          { range: 6, intensity: 0.45, color: "#ffcf90" },
        )
      } else if (u.w > 12) {
        for (let x = u.x + 4; x < u.x + u.w - 2; x += 8)
          c.light({ x, y: u.y + u.h / 2 }, { range: 4.5, intensity: 0.4, color: "#ffcf90" })
      }
    }
    if (!t.haunted) continue
    const web = c.size("Dungeon/Cobweb")
    const [px, py] = [web.w / 2 + 0.1, web.h / 2 + 0.1]
    const corners: [number, number, number][] = [
      [u.x + px, u.y + py, 0],
      [u.x + u.w - px, u.y + py, 90],
      [u.x + u.w - px, u.y + u.h - py, 180],
      [u.x + px, u.y + u.h - py, 270],
    ]
    for (const [x, y, rot] of corners)
      if (rng.chance(0.45)) c.object("Dungeon/Cobweb", { x, y }, { rot, layer: LAYERS.high })
  }
}

function gardens(c: Canvas, t: Style, r: Rect, front: Vec2, lots: Lot[], rng: Rng): void {
  const top = r.y + r.h
  const deep = c.height - top - 2.6
  const list = known(c, GARDENS)
  const own = (id: string) => list.find((p) => p.id === id)
  for (const s of [-1, 1]) {
    const from = front.x + s * 5
    const to = s < 0 ? 2 : c.width - 2
    const w = Math.min(15, Math.abs(to - from))
    const plot = own(t.haunted && s < 0 ? "graveyard" : "garden")
    if (!plot || w < 6 || deep < 5) continue
    const props: PropValues =
      plot.id === "garden"
        ? { variant: t.garden, center: s < 0 ? "statue" : "gazebo" }
        : { variant: "haunted", mausoleum: false }
    const at = { x: from + (s * w) / 2, y: top + 1.2 + deep / 2 }
    const lot = settle(c, plot, at, rng, { w, h: Math.min(11, deep), pad: 0.2, props })
    if (lot) lots.push(lot)
  }
  const m = 0.9
  if (r.x < 3 || r.y < 3 || c.height - top < 5) return
  c.wall(
    [
      { x: front.x + 1.9, y: c.height - m },
      { x: c.width - m, y: c.height - m },
      { x: c.width - m, y: m },
      { x: m, y: m },
      { x: m, y: c.height - m },
      { x: front.x - 1.9, y: c.height - m },
    ],
    t.fence,
  )
  c.takeRect(0, 0, c.width, m + 0.4)
  c.takeRect(0, 0, m + 0.4, c.height)
  c.takeRect(c.width - m - 0.4, 0, m + 0.4, c.height)
  c.takeRect(0, c.height - m - 0.4, c.width, m + 0.4)
}

/** Under the foyer: wine and stores, and in some houses something else. */
function basement(
  up: Canvas,
  t: Style,
  r: Rect,
  s: { side: number; foyer: number; deep: number },
  stair: Vec2,
  rng: Rng,
): Canvas {
  const c = new Canvas(up.width, up.height, rng, up.kit, "level-2")
  c.paint("Shadow Ground", 1)
  const look = { wall: "Dark Rubble Wall", floor: "Rough Stone" }
  const x = r.x + s.side
  const y = r.y + r.h - s.deep
  const w = Math.min(s.side, 11)
  const third = t.haunted
    ? (known(c, CELLAR_ROOMS.slice(3))[0]?.id ?? "crypt")
    : rng.pick(["wine-cellar", "dungeon-storage"])
  const units: Unit[] = [
    { x, y, w: s.foyer, h: s.deep, recipe: "dungeon-storage", props: { variant: "cellar" } },
    { x: x - w, y, w, h: s.deep, recipe: "wine-cellar", props: { variant: "stone" } },
    {
      x: x + s.foyer,
      y: y - 2,
      w: w + 1,
      h: s.deep + 2,
      recipe: t.haunted ? "ritual-chamber" : "dungeon-storage",
      props: { variant: t.haunted ? "blood" : "store" },
    },
    { x: x - 1, y: y - s.deep - 2, w: s.foyer + 2, h: s.deep + 2, recipe: third },
  ].map((u) => ({ ...u, floor: look.floor }))
  const gaps: Gap[] = [
    { at: { x, y: y + 2 }, item: "Studded Door" },
    { at: { x: x + s.foyer, y: y + s.deep / 2 }, item: "Studded Door" },
    { at: { x: x + s.foyer / 2, y }, item: "Studded Door" },
    { at: { x, y: stair.y }, clear: 1.6, width: 1.4 },
  ]
  raise(c, units, gaps, look, rng)
  c.object("Town/Ladder", stair)
  return c
}
