import { type Vec2 } from "../map/model/types"
import { ellipsePoints, facing, rectOf, rectPoints } from "../rooms/shapes"
import { Canvas, distanceTo, LAYERS, smooth, type GeneratorKit } from "./canvas"
import { bareRoom, LEVEL, type MapDraft } from "./dungeon"
import { raise, windows, type Gap, type Unit } from "./floorplan"
import { awayFrom, known, settle, strew, type Lot, type Plot } from "./lots"
import { outside } from "./monastery"
import { type Resolved } from "./options"
import { ambientAt, BIOMES, grow, layGround, ribbon, roads, type Biome } from "./outdoors"
import { type Rng } from "./rng"

/** Arenas: the sand, the stands around it, and the rooms where those who fight wait. */

interface Ring {
  biome: Biome
  wall: string
  /** Steps, from the sand up. */
  steps: string
  floor: string
  curb: string
  plaza: string
  /** Of the ring, and what stands in the middle of it. */
  sand: string
  center: string
  bench: string
  door: string
  gate: string
  tint: [string, string]
}

export const RINGS: Record<string, Ring> = {
  sand: {
    biome: BIOMES.desert,
    wall: "Sandstone Ashlar Wall",
    steps: "Sandstone Flagstones",
    floor: "Sandstone Flagstones",
    curb: "Stone Curb",
    plaza: "Sandstone Cobbles",
    sand: "Sand Floor",
    center: "Stone and Fountains/Obelisk",
    bench: "Stone and Fountains/Stone Bench",
    door: "Bronze Rivet Door",
    gate: "Spear Gate",
    tint: ["#e9d9b8", "#ffffff"],
  },
  marble: {
    biome: { ...BIOMES.plains, woods: 0.35 },
    wall: "White Ashlar Wall",
    steps: "Limestone Slabs",
    floor: "Limestone Slabs",
    curb: "Stone Curb",
    plaza: "Large Flagstones",
    sand: "Sand Floor",
    center: "Stone and Fountains/Statue",
    bench: "Stone and Fountains/Stone Bench",
    door: "Bronze Rivet Door",
    gate: "Gilded Spear Gate",
    tint: ["#e4e0d8", "#ffffff"],
  },
  blood: {
    biome: BIOMES.volcanic,
    wall: "Dark Ashlar Wall",
    steps: "Granite Slabs",
    floor: "Granite Slabs",
    curb: "Stone Curb",
    plaza: "Granite Slabs",
    sand: "Packed Earth",
    center: "Dungeon/Execution Block",
    bench: "Stone and Fountains/Stone Bench",
    door: "Iron Rivet Door",
    gate: "Portcullis",
    tint: ["#b9aeb0", "#e6dcdc"],
  },
  wood: {
    biome: BIOMES.forest,
    wall: "Three-Log Wall",
    steps: "Oak Planks",
    floor: "Oak Planks",
    curb: "Log Edging",
    plaza: "Packed Earth",
    sand: "Dark Earth",
    center: "Cave and Ruins/Deep Pit",
    bench: "Essentials/Bench",
    door: "Oak Plank Door",
    gate: "Wooden Portcullis",
    tint: ["#d8c4a4", "#ffffff"],
  },
}

export const PIT_ROOMS = [
  "barracks",
  "armory",
  "infirmary",
  "prison",
  "monster-cages",
  "training-yard",
].map((id) => ({ id }))
export const ARENA_LAND: Plot[] = [
  { id: "market", props: [{ variant: "town" }] },
  { id: "tavern", props: [{ variant: "timber", roof: true }] },
  { id: "stable", props: [{ variant: "timber", roof: true }] },
  { id: "camp", props: [{ trees: false }] },
]
export const ARENA_SPRITES = [
  "Cave and Ruins/Brazier",
  "Town/Market Stall",
  "Town/Fruit Stall",
  "Essentials/Barrel",
  "Essentials/Crate",
  "Decor and Castle/Floor Cushion",
  "Town/Cart",
  "Essentials/Bench",
  "Stone and Fountains/Stone Bench",
]

const COVER = [
  "Stone and Fountains/Broken Pillar",
  "Stone and Fountains/Square Pillar",
  "Cave and Ruins/Column Drums",
  "Weapons and War/Cheval de Frise",
  "Stone and Fountains/Boulder",
]
const TRAPS = ["Dungeon/Spike Trap", "Dungeon/Pit Trap"]
const STAINS = [
  "Cave and Ruins/Blood Splatter",
  "Cave and Ruins/Blood Splatter Small",
  "Shops and Graveyard/Bone Scatter",
]
const FALLEN = [
  "Weapons and War/Longsword",
  "Weapons and War/Round Shield (Flat)",
  "Weapons and War/Helmet",
  "Weapons and War/Spear",
  "Weapons and War/Mace",
  "Nature/Pebbles",
  "Dungeon/Skeleton",
]
const RACKS = ["Weapons and War/Weapon Rack", "Weapons and War/Spear Stand"]
export const SAND_SPRITES = [COVER, TRAPS, STAINS, FALLEN, RACKS]

const SIZES: Record<string, { sand: [number, number]; rows: number; rim: number }> = {
  small: { sand: [16, 13], rows: 2, rim: 6 },
  medium: { sand: [22, 17], rows: 3, rim: 8 },
  large: { sand: [28, 21], rows: 4, rim: 11 },
  huge: { sand: [36, 27], rows: 5, rim: 15 },
}
const ROW = 1.6
const AISLE = 1.7
const DEEP = 8

export function makeArena(o: Resolved, kit: GeneratorKit, rng: Rng): MapDraft {
  const { picks } = o
  const t = RINGS[picks.theme] ?? RINGS.sand
  const b = t.biome
  const s = SIZES[picks.size] ?? SIZES.medium
  const dice = rng.fork("layout")
  const annex = picks.rooms === "yes"
  const stands = s.rows * ROW + AISLE
  const extra = annex ? DEEP + 1.2 : 0
  const full = { w: s.sand[0] + 2 * stands, h: s.sand[1] + 2 * stands }
  const w = o.custom?.width ?? Math.ceil(full.w + 2 * s.rim)
  const h = o.custom?.height ?? Math.ceil(full.h + extra + 2 * s.rim)
  const k = Math.min(1, (w - 3) / full.w, (h - extra - 3) / full.h)
  const mid = { x: w / 2, y: (h - extra) / 2 + 0.2 }
  const c = new Canvas(w, h, rng, kit, LEVEL)
  layGround(c, b)
  const oval = (grow: number) => ({
    x: mid.x - (s.sand[0] / 2 + grow) * k,
    y: mid.y - (s.sand[1] / 2 + grow) * k,
    w: (s.sand[0] + 2 * grow) * k,
    h: (s.sand[1] + 2 * grow) * k,
  })
  const outer = oval(stands)
  const [rx, ry] = [outer.w / 2, outer.h / 2]
  const past = (x: number, y: number) =>
    (Math.hypot((x - mid.x) / rx, (y - mid.y) / ry) - 1) * Math.min(rx, ry)
  const rough = c.noise("plaza", 3)
  c.paint(b.road, (x, y) => (1 - smooth(1.6, 4, past(x, y) + (rough(x, y) - 0.5) * 2)) * 0.6)
  // In from the sides, where the public comes from.
  const ways = [-1, 1].map((d) => ({
    line: [
      { x: mid.x + d * rx, y: mid.y },
      { x: mid.x + d * (rx + 3), y: mid.y + 0.4 },
      { x: mid.x + d * (w / 2 + 3), y: mid.y + dice.range(-1.5, 1.5) },
    ],
    width: 3.4,
  }))
  roads(c, b, ways)

  seats(c, t, oval, s.rows, picks.crowd, dice)
  const inner = oval(0)
  const gates = [
    { at: { x: mid.x, y: inner.y }, item: t.gate },
    { at: { x: mid.x, y: inner.y + inner.h }, item: t.gate },
  ]
  tunnel(c, t, { x: mid.x, y: inner.y }, outer.y, true)
  tunnel(c, t, { x: mid.x, y: inner.y + inner.h }, outer.y + outer.h, true)
  sand(c, t, ellipsePoints(inner, 48), gates, picks.traps, dice)
  shell(c, t, outer, mid)
  const dark = picks.time !== "day"
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * 2 * Math.PI
    const at = { x: mid.x + Math.cos(a) * (rx - 0.85), y: mid.y + Math.sin(a) * (ry - 0.85) }
    c.object("Cave and Ruins/Brazier", at, { scale: 0.8 })
    if (dark) c.light(at, { range: 7, intensity: 0.6, color: "#ffb668" })
  }
  c.takePolygon(ellipsePoints(outer, 40), 0.8)
  const lots: Lot[] = []
  if (annex) lots.push(quarters(c, t, { x: mid.x, y: outer.y + outer.h }, rx, dice))
  around(c, { x: mid.x, y: mid.y }, { rx, ry }, lots, dice)
  grow(c, b, {
    where: (x, y) =>
      Math.min(
        awayFrom(lots, 0.8, 3)(x, y),
        smooth(2.5, 6, past(x, y)),
        smooth(2, 4, Math.min(...ways.map((v) => distanceTo({ x, y }, v.line)))),
      ),
  })
  return { canvas: c, ambient: ambientAt(picks.time) }
}

/** Where they fight: open ground, with something to hide behind and something to fear. */
function sand(
  c: Canvas,
  t: Ring,
  outline: Vec2[],
  gates: { at: Vec2; item: string }[],
  traps: string,
  rng: Rng,
): void {
  bareRoom(c, outline, t.sand, t.wall, gates)
  // Over the stands, which are drawn as one piece under it.
  c.pattern(outline, t.sand, { layer: 20, outline: true })
  const r = rectOf(outline)
  const mid = { x: r.x + r.w / 2, y: r.y + r.h / 2 }
  const [a, b] = [r.w / 2, r.h / 2]
  const scale = Math.min(1.6, Math.min(a, b) / 6)
  // Nothing in the way of the four gates.
  for (const g of gates) c.take({ ...g.at, w: 3, h: 6, rot: 0 })
  c.stand(t.center, mid, { scale: scale * 1.1 }, 0.5)
  const n = Math.min(a, b) > 8 ? 8 : 6
  const cover = rng.pick(COVER)
  for (let i = 0; i < n; i++) {
    const q = ((i + 0.5) / n) * 2 * Math.PI
    const at = { x: mid.x + Math.cos(q) * a * 0.55, y: mid.y + Math.sin(q) * b * 0.55 }
    const look = { scale: 1.1, rot: rng.range(-12, 12), layer: LAYERS.mid }
    c.stand(i % 3 === 0 ? rng.pick(COVER) : cover, at, look, 0.3)
  }
  const spot = (reach: number) => {
    const q = rng.range(0, 2 * Math.PI)
    const d = Math.sqrt(rng.next()) * reach
    return { x: mid.x + Math.cos(q) * a * d, y: mid.y + Math.sin(q) * b * d }
  }
  const some = { none: 0, some: 3, many: 7 }[traps] ?? 3
  for (let i = 0, left = some; i < 60 && left > 0; i++)
    if (c.stand(rng.pick(TRAPS), spot(0.8), {}, 0.6)) left--
  const area = a * b * Math.PI
  for (let i = 0; i < area / 26; i++)
    c.object(rng.pick(STAINS), spot(0.88), { rot: rng.range(0, 360), layer: 60, shadow: false })
  for (let i = 0; i < area / 20; i++)
    c.stand(rng.pick(FALLEN), spot(0.92), { rot: rng.range(0, 360) }, 0.2)
  // Racks against the wall, each turned to the sand.
  for (let i = 0; i < 12; i++) {
    const q = ((i + 0.5) / 12) * 2 * Math.PI
    const at = { x: mid.x + Math.cos(q) * (a - 0.75), y: mid.y + Math.sin(q) * (b - 0.75) }
    const rot = facing({ x: -Math.cos(q) / a, y: -Math.sin(q) / b })
    if (rng.chance(0.6)) c.stand(rng.pick(RACKS), at, { rot }, 0.1)
  }
}

/** Steps up from the sand, each lighter than the last, with benches along them. */
function seats(
  c: Canvas,
  t: Ring,
  oval: (grow: number) => { x: number; y: number; w: number; h: number },
  rows: number,
  crowd: string,
  rng: Rng,
): void {
  const all = oval(rows * ROW + AISLE)
  c.floor(ellipsePoints(all, 56), t.steps)
  const n = rows
  for (let i = n - 1; i >= 0; i--) {
    const r = oval((i + 1) * ROW)
    c.pattern(ellipsePoints(r, 56), t.steps, {
      color: mix(t.tint[0], t.tint[1], (i + 0.5) / n),
      outline: true,
    })
  }
  const mid = { x: all.x + all.w / 2, y: all.y + all.h / 2 }
  const bench = c.size(t.bench)
  const long = Math.max(bench.w, bench.h)
  for (let i = 0; i < n; i++) {
    const r = oval((i + 0.55) * ROW)
    const [a, b] = [r.w / 2, r.h / 2]
    const around = Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)))
    const count = Math.floor(around / (long + 0.35))
    let angle = 0
    for (let j = 0; j < count; j++) {
      const at = { x: mid.x + Math.cos(angle) * a, y: mid.y + Math.sin(angle) * b }
      const speed = Math.hypot(a * Math.sin(angle), b * Math.cos(angle))
      const lean = (Math.atan2(b * Math.cos(angle), -a * Math.sin(angle)) * 180) / Math.PI
      const now = angle
      angle += around / count / speed
      // Aisles up to the way in at each side, and over the tunnels.
      const gap = Math.min(Math.abs(at.x - mid.x), Math.abs(at.y - mid.y))
      if (gap < 1.9 || now > 2 * Math.PI - 0.02) continue
      c.object(t.bench, at, { rot: lean + (bench.h > bench.w ? 90 : 0) })
      if (crowd === "full" && rng.chance(0.4))
        c.object(
          "Decor and Castle/Floor Cushion",
          { x: at.x + rng.range(-0.4, 0.4), y: at.y + rng.range(-0.15, 0.15) },
          { scale: 0.6, rot: rng.range(0, 360), layer: LAYERS.mid },
        )
    }
  }
  for (const s of [-1, 1]) {
    const from = mid.x + s * (oval(0).w / 2 + 0.3)
    const to = mid.x + (s * all.w) / 2
    const line = [
      { x: from, y: mid.y },
      { x: to, y: mid.y },
    ]
    c.pattern(
      ribbon(line, () => 2.2),
      t.floor,
      { outline: true },
    )
  }
}

/** From the sand to the outside, under the stands. */
function tunnel(c: Canvas, t: Ring, at: Vec2, out: number, walls: boolean): void {
  const half = 1.3
  const [top, low] = [Math.min(at.y, out), Math.max(at.y, out)]
  c.pattern(rectPoints({ x: at.x - half, y: top, w: 2 * half, h: low - top }), t.floor, {
    color: "#b3aba0",
    outline: true,
  })
  if (!walls) return
  for (const s of [-1, 1])
    c.wall(
      [
        { x: at.x + s * half, y: top },
        { x: at.x + s * half, y: low },
      ],
      t.wall,
    )
}

/** The outer wall, open at the four ways in. */
function shell(c: Canvas, t: Ring, r: { x: number; y: number; w: number; h: number }, mid: Vec2) {
  const n = 120
  const [a, b] = [r.w / 2, r.h / 2]
  const at = (i: number) => {
    const q = (i / n) * 2 * Math.PI
    return { x: mid.x + Math.cos(q) * a, y: mid.y + Math.sin(q) * b }
  }
  let run: Vec2[] = []
  for (let i = 0; i <= n; i++) {
    const p = at(i)
    const open = Math.min(Math.abs(p.x - mid.x), Math.abs(p.y - mid.y)) < 1.3
    if (!open) run.push(p)
    if ((open || i === n) && run.length > 1) c.wall(run, t.wall)
    if (open) run = []
  }
}

/** South of it: where fighters sleep, arm themselves and are patched up. */
function quarters(c: Canvas, t: Ring, at: Vec2, rx: number, rng: Rng): Lot {
  const y = at.y + 0.6
  const wide = Math.min(2 * rx, c.width - 3)
  const pass = 3
  const each = (wide - pass) / 2
  const split = each > 12
  const cages = c.recipeSize("monster-cages") ? "monster-cages" : "prison"
  const west = split ? ["barracks", "armory"] : ["armory"]
  const east = split ? [rng.pick([cages, "prison"]), "infirmary"] : [cages]
  const faction = rng.pick(["red", "blue", "green"])
  const look: Record<string, string> = { barracks: faction, armory: faction, infirmary: "field" }
  const units: Unit[] = [
    { x: at.x - pass / 2, y, w: pass, h: DEEP, floor: t.floor },
    ...[west.reverse(), east].flatMap((ids, k) =>
      ids.map((id, i) => {
        const w = each / ids.length
        const x = k === 0 ? at.x - pass / 2 - w * (i + 1) : at.x + pass / 2 + w * i
        const props = { windows: false, roof: false, ...(look[id] ? { variant: look[id] } : {}) }
        return { x, y, w, h: DEEP, recipe: id, props, floor: t.floor }
      }),
    ),
  ]
  const gaps: Gap[] = [
    { at: { x: at.x, y }, item: t.gate, width: 2, clear: 1.5 },
    { at: { x: at.x, y: y + DEEP }, item: t.gate, width: 2, clear: 1.5 },
    ...units.slice(1).map((u) => ({
      at: { x: u.x < at.x ? u.x + u.w : u.x, y: y + DEEP / 2 },
      item: t.door,
    })),
  ]
  for (const [a, z] of outside(units)) gaps.push(...windows(a, z, "Barred Window", 4, gaps))
  raise(c, units, gaps, { wall: t.wall, floor: t.floor }, rng)
  return { at: { x: at.x, y: y + DEEP / 2 }, w: wide, h: DEEP, rot: 0 }
}

/** Stalls by the ways in, and what grows around a place that draws crowds. */
function around(
  c: Canvas,
  mid: Vec2,
  { rx, ry }: { rx: number; ry: number },
  lots: Lot[],
  rng: Rng,
): void {
  const plots = rng.shuffle(known(c, ARENA_LAND))
  const corners = [-1, 1].flatMap((s) =>
    [-1, 1].map((v) => ({
      x: mid.x + s * (rx * 0.82 + (c.width / 2 - rx * 0.82) * 0.5),
      y: mid.y + v * (ry * 0.82 + (c.height / 2 - ry * 0.82) * 0.5),
    })),
  )
  for (const at of rng.shuffle(corners)) {
    const plot = plots[0]
    const lot = plot && settle(c, plot, at, rng)
    if (!lot) continue
    lots.push(lot)
    plots.shift()
  }
  for (const s of [-1, 1]) {
    for (const v of [-1, 1]) {
      const at = { x: mid.x + s * (rx + 3.4), y: mid.y + v * 3.4 }
      c.stand(rng.pick(ARENA_SPRITES.slice(1, 3)), at, { rot: v < 0 ? 0 : 180 }, 0.3)
    }
    const box = { x: s < 0 ? 0.5 : mid.x + rx + 1, y: mid.y - 6, w: c.width / 2 - rx - 1.5, h: 12 }
    strew(c, ARENA_SPRITES.slice(3, 5), box, 10, rng, 0.3)
  }
}

/** Between two #rrggbb colors. */
function mix(a: string, b: string, t: number): string {
  const part = (hex: string, i: number) => Number.parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16)
  const at = (i: number) => Math.round(part(a, i) + (part(b, i) - part(a, i)) * t)
  return `#${[0, 1, 2].map((i) => at(i).toString(16).padStart(2, "0")).join("")}`
}
