import { type Vec2 } from "../map/model/types"
import { type PropValues } from "../rooms/recipe"
import { rectPoints, type Rect } from "../rooms/shapes"
import { Canvas, smooth, type GeneratorKit } from "./canvas"
import { LEVEL, type MapDraft } from "./dungeon"
import { distanceField } from "./field"
import { raise, windows, type Gap, type Unit } from "./floorplan"
import { type Resolved } from "./options"
import { ambientAt, BIOMES, bridge, grow, layGround, roads, type Biome } from "./outdoors"
import { type Rng } from "./rng"

/** Castles: a curtain wall with towers and a gatehouse, a keep, and a yard that's lived in. */

interface CastleTheme {
  biome: Biome
  wall: string
  battlements: string
  walk: string
  yard: string
  paving: string
  keep: string
  variant: string
  door: string
  gate: string
  slit: string
}

export const CASTLE_THEMES: Record<string, CastleTheme> = {
  grey: {
    biome: { ...BIOMES.plains, woods: 0.45, trees: BIOMES.forest.trees },
    wall: "Castle Ashlar Wall",
    battlements: "Grey Battlements",
    walk: "Large Flagstones",
    yard: "Trampled Grass",
    paving: "Cobble Rubble",
    keep: "Grey Flagstones",
    variant: "grey",
    door: "Studded Door",
    gate: "Studded Double Door",
    slit: "Cross Arrow Slit",
  },
  dark: {
    biome: { ...BIOMES.forest, woods: 0.55 },
    wall: "Dark Ashlar Wall",
    battlements: "Dark Battlements",
    walk: "Granite Slabs",
    yard: "Packed Earth",
    paving: "Gravel",
    keep: "Granite Slabs",
    variant: "dark",
    door: "Iron Rivet Door",
    gate: "Iron Double Door",
    slit: "Dark Arrow Slit",
  },
  sand: {
    biome: BIOMES.desert,
    wall: "Sandstone Ashlar Wall",
    battlements: "Sandstone Battlements",
    walk: "Sandstone Flagstones",
    yard: "Yellow Earth",
    paving: "Sandstone Ground",
    keep: "Sandstone Blocks",
    variant: "sand",
    door: "Bronze Rivet Door",
    gate: "Bronze Double Door",
    slit: "Arrow Slit",
  },
  snow: {
    biome: BIOMES.snow,
    wall: "Castle Ashlar Wall",
    battlements: "Grey Battlements",
    walk: "Large Flagstones",
    yard: "Dirty Snow",
    paving: "Gravel",
    keep: "Grey Flagstones",
    variant: "grey",
    door: "Studded Door",
    gate: "Studded Double Door",
    slit: "Cross Arrow Slit",
  },
}

interface Yard {
  id: string
  size?: [number, number]
  props?: PropValues[]
}

/** Buildings that lean on the curtain wall, by how much they're needed. */
export const YARD: Yard[] = [
  { id: "stable", size: [11, 7], props: [{ variant: "timber" }, { variant: "stone" }] },
  { id: "smithy", size: [9, 7], props: [{ variant: "stone" }] },
  { id: "barracks", size: [10, 7], props: [{ variant: "red", windows: false }] },
  { id: "chapel", size: [8, 11], props: [{ variant: "light" }] },
  { id: "warehouse", size: [9, 7], props: [{ variant: "stone" }] },
  { id: "carpentry", size: [9, 7], props: [{ variant: "stone" }] },
  { id: "brewery", size: [9, 7], props: [{ variant: "brick" }] },
]
export const OPEN_YARD: Yard[] = [
  { id: "training-yard", size: [10, 8] },
  { id: "garden", size: [9, 8], props: [{ variant: "formal", center: "fountain" }] },
  { id: "animal-pen", size: [7, 6], props: [{ animals: "horses" }, { animals: "mixed" }] },
]
export const KEEP_ROOMS = [
  "throne-room",
  "castle-kitchen",
  "noble-bedroom",
  "war-room",
  "library",
  "armory",
  "treasury",
  "banquet-hall",
  "watchtower",
  "gatehouse",
].map((id) => ({ id }))
export const CASTLE_SPRITES = [
  "Essentials/Well",
  "Weapons and War/Ballista",
  "Weapons and War/Arrows",
  "Essentials/Barrel",
  "Essentials/Crate",
  "Town/Hay Pile",
  "Town/Cart",
  "Weapons and War/Weapon Rack",
  "Cave and Ruins/Brazier",
]

const SIZES: Record<string, { yard: [number, number]; keep: [number, number]; wings: 1 | 2 }> = {
  small: { yard: [29, 33], keep: [10, 11], wings: 1 },
  medium: { yard: [36, 40], keep: [11, 12], wings: 2 },
  large: { yard: [48, 46], keep: [13, 14], wings: 2 },
  huge: { yard: [60, 54], keep: [14, 16], wings: 2 },
}
const WALK = 2.4
const TOWER = 8

export function makeCastle(o: Resolved, kit: GeneratorKit, rng: Rng): MapDraft {
  const { picks } = o
  const t = CASTLE_THEMES[picks.theme] ?? CASTLE_THEMES.grey
  const b = t.biome
  const s = SIZES[picks.size] ?? SIZES.medium
  const dice = rng.fork("layout")
  const moat = picks.moat === "yes"
  const rim = moat ? 11 : 7
  const outer = { w: s.yard[0] + 2 * WALK, h: s.yard[1] + 2 * WALK }
  const w = Math.max(o.custom?.width ?? 0, Math.ceil(outer.w + 2 * rim))
  const h = Math.max(o.custom?.height ?? 0, Math.ceil(outer.h + 2 * rim))
  const c = new Canvas(w, h, rng, kit, LEVEL)
  // The middle line of the walk, where towers stand at its corners.
  const ring: Rect = {
    x: (w - s.yard[0]) / 2 - WALK / 2,
    y: (h - s.yard[1]) / 2 - WALK / 2,
    w: s.yard[0] + WALK,
    h: s.yard[1] + WALK,
  }
  const yard: Rect = { x: (w - s.yard[0]) / 2, y: (h - s.yard[1]) / 2, w: s.yard[0], h: s.yard[1] }
  const gate = { x: w / 2, y: ring.y + ring.h }
  const inYard = (x: number, y: number) =>
    x > yard.x - 1 && y > yard.y - 1 && x < yard.x + yard.w + 1 && y < yard.y + yard.h + 1
  layGround(c, b)
  const patchy = c.noise("yard", 3)
  c.paint(t.yard, (x, y) => (inYard(x, y) ? 1 : 0))
  const keepBox = {
    w: s.keep[0] + s.wings * 8,
    h: s.keep[1],
  }
  const keepAt = {
    x: Math.round(w / 2 - keepBox.w / 2),
    y: yard.y + 1.6,
  }
  const door = { x: keepAt.x + (s.wings === 2 ? 8 : 0) + s.keep[0] / 2, y: keepAt.y + s.keep[1] }
  const way = [
    { x: gate.x, y: h + 3 },
    { x: gate.x, y: gate.y - 5 },
    { x: door.x, y: door.y + 0.4 },
  ]
  if (moat) dig(c, b, ring, gate, dice)
  c.paint(t.paving, (x, y) => (inYard(x, y) ? smooth(0.5, 0.66, patchy(x, y)) * 0.8 : 0))
  roads(c, { ...b, roadEdge: t.yard }, [{ line: way, width: 3 }], t.paving)
  curtain(c, t, ring, gate, dice)
  if (moat)
    bridge(c, way.slice(0, 2).reverse().flatMap(split), { x: gate.x, y: gate.y + 8.1 }, 5.6, 3)
  keep(c, t, keepAt, s, door, dice)
  c.takeRect(keepAt.x - 0.8, keepAt.y - 1.8, keepBox.w + 1.6, keepBox.h + 2.8)
  furnishYard(c, yard, keepAt.y + keepBox.h, dice)

  const dark = picks.time !== "day"
  const stuff = CASTLE_SPRITES.slice(3, 8)
  for (let i = 0; i < yard.w * yard.h * 0.12; i++) {
    const at = {
      x: dice.range(yard.x + 0.7, yard.x + yard.w - 0.7),
      y: dice.range(yard.y + 0.7, yard.y + yard.h - 0.7),
    }
    if (dice.chance(0.4)) c.stand(dice.pick(stuff), at, { rot: dice.pick([0, 90, 180, 270]) }, 0.35)
  }
  for (const sx of [-1, 1]) {
    for (const y of [door.y + 1.5, gate.y - 6]) {
      const at = { x: (y < h / 2 ? door.x : gate.x) + sx * 2.4, y }
      if (!c.stand("Cave and Ruins/Brazier", at)) continue
      if (dark) c.light(at, { range: 7, intensity: 0.7, color: "#ffb668" })
    }
  }
  const off = distanceField(
    w,
    h,
    (x, y) =>
      x > ring.x - 1 && y > ring.y - 1 && x < ring.x + ring.w + 1 && y < ring.y + ring.h + 1,
  )
  c.takeRect(ring.x - 1.4, ring.y - 1.4, ring.w + 2.8, ring.h + 2.8)
  grow(c, b, { where: (x, y) => smooth(moat ? 6.5 : 3.2, moat ? 8.5 : 5.5, off(x, y)) })
  return { canvas: c, ambient: ambientAt(picks.time, picks.theme === "snow") }
}

const split = (p: Vec2, i: number, all: Vec2[]): Vec2[] => {
  const q = all[i + 1]
  if (!q) return [p]
  return Array.from({ length: 24 }, (_, k) => ({
    x: p.x + ((q.x - p.x) * k) / 24,
    y: p.y + ((q.y - p.y) * k) / 24,
  }))
}

/** Four overlapping stretches of water around the walls. */
function dig(c: Canvas, b: Biome, ring: Rect, gate: Vec2, rng: Rng): void {
  const near = 4.6
  const wide = 3.4
  const [x0, y0, x1, y1] = [
    ring.x - near,
    ring.y - near,
    ring.x + ring.w + near,
    ring.y + ring.h + near + 1.4,
  ]
  const wobble = () => rng.range(-0.28, 0.28)
  const stretch = (r: Rect) => {
    const out: Vec2[] = []
    rectPoints(r).forEach((p, i, all) => {
      const q = all[(i + 1) % 4]
      const n = Math.max(2, Math.round(Math.hypot(q.x - p.x, q.y - p.y) / 3))
      for (let k = 0; k < n; k++) {
        out.push({
          x: p.x + ((q.x - p.x) * k) / n + wobble(),
          y: p.y + ((q.y - p.y) * k) / n + wobble(),
        })
      }
    })
    return out
  }
  const parts: Rect[] = [
    { x: x0 - wide, y: y0 - wide, w: x1 - x0 + 2 * wide, h: wide },
    { x: x0 - wide, y: y1, w: x1 - x0 + 2 * wide, h: wide },
    { x: x0 - wide, y: y0 - wide, w: wide, h: y1 - y0 + 2 * wide },
    { x: x1, y: y0 - wide, w: wide, h: y1 - y0 + 2 * wide },
  ]
  const rough = c.noise("moat", 1.6)
  const wet = distanceField(c.width, c.height, (x, y) =>
    parts.some((r) => x > r.x && y > r.y && x < r.x + r.w && y < r.y + r.h),
  )
  c.paint(b.shore, (x, y) => 1 - smooth(0.3, 1.2, wet(x, y) + (rough(x, y) - 0.5) * 0.7))
  for (const r of parts) {
    c.water(stretch(r), { ...b.water, blend: 1.3 })
    c.takeRect(r.x - 0.3, r.y - 0.3, r.w + 0.6, r.h + 0.6)
  }
  c.takeRect(gate.x - 2, gate.y, 4, 12)
}

const octagon = (at: Vec2, size: number): Vec2[] => {
  const r = size / 2
  const k = size * 0.29
  return [
    { x: at.x - r + k, y: at.y - r },
    { x: at.x + r - k, y: at.y - r },
    { x: at.x + r, y: at.y - r + k },
    { x: at.x + r, y: at.y + r - k },
    { x: at.x + r - k, y: at.y + r },
    { x: at.x - r + k, y: at.y + r },
    { x: at.x - r, y: at.y + r - k },
    { x: at.x - r, y: at.y - r + k },
  ]
}

const GATE = { w: 12, h: 8 }

function curtain(c: Canvas, t: CastleTheme, ring: Rect, gate: Vec2, rng: Rng): void {
  const [x0, y0, x1, y1] = [ring.x, ring.y, ring.x + ring.w, ring.y + ring.h]
  const r = TOWER / 2
  const half = WALK / 2
  const run = (a: Vec2, b: Vec2, out: Vec2) => {
    const outer = [a, b].map((p) => ({ x: p.x + out.x * half, y: p.y + out.y * half }))
    const inner = [a, b].map((p) => ({ x: p.x - out.x * half, y: p.y - out.y * half }))
    c.floor([...outer, inner[1], inner[0]], t.walk)
    // Merlons are on the left of a wall as it's drawn: that's the outer side.
    const left = (b.x - a.x) * out.y - (b.y - a.y) * out.x < 0
    c.wall(left ? outer : [...outer].reverse(), t.battlements)
    c.wall(inner, t.wall)
    const len = Math.hypot(b.x - a.x, b.y - a.y)
    for (let d = 3.5; d < len - 3; d += rng.range(5, 8)) {
      const at = { x: a.x + ((b.x - a.x) * d) / len, y: a.y + ((b.y - a.y) * d) / len }
      const rot = (Math.atan2(out.x, -out.y) * 180) / Math.PI
      const name = rng.pick([
        "Weapons and War/Ballista",
        "Weapons and War/Arrows",
        "Essentials/Barrel",
        "Essentials/Crate",
      ])
      const scale = Math.min(1, 1.5 / Math.max(c.size(name).w, c.size(name).h))
      c.object(name, at, { rot, scale })
    }
  }
  run({ x: x0 + r, y: y0 }, { x: x1 - r, y: y0 }, { x: 0, y: -1 })
  run({ x: x0, y: y0 + r }, { x: x0, y: y1 - r }, { x: -1, y: 0 })
  run({ x: x1, y: y0 + r }, { x: x1, y: y1 - r }, { x: 1, y: 0 })
  run({ x: x0 + r, y: y1 }, { x: gate.x - GATE.w / 2, y: y1 }, { x: 0, y: 1 })
  run({ x: gate.x + GATE.w / 2, y: y1 }, { x: x1 - r, y: y1 }, { x: 0, y: 1 })
  const tops = rng.shuffle(["fire", "ballista", "bell", "ballista"])
  const corners: [number, number, number, number][] = [
    [x0, y0, 1, 1],
    [x1, y0, -1, 1],
    [x1, y1, -1, -1],
    [x0, y1, 1, -1],
  ]
  corners.forEach(([x, y, dx, dy], i) => {
    c.room("watchtower", octagon({ x, y }, TOWER), {
      seed: rng.int(1, 99999),
      props: { variant: t.variant, top: tops[i] },
      openings: [
        { at: { x: x + dx * r, y }, item: t.door, width: 1, clear: 1.2 },
        { at: { x, y: y + dy * r }, item: t.door, width: 1, clear: 1.2 },
      ],
      wall: t.battlements,
      floor: t.walk,
    })
    c.take({ x, y, w: TOWER + 0.6, h: TOWER + 0.6, rot: 0 })
  })
  c.building("gatehouse", { x: gate.x, y: gate.y }, GATE, {
    seed: rng.int(1, 99999),
    props: { variant: t.variant, roof: false },
  })
  c.takeRect(gate.x - GATE.w / 2 - 0.6, gate.y - GATE.h / 2 - 1.5, GATE.w + 1.2, GATE.h + 3)
}

function keep(
  c: Canvas,
  t: CastleTheme,
  at: Vec2,
  s: { keep: [number, number]; wings: 1 | 2 },
  door: Vec2,
  rng: Rng,
): void {
  const [kw, kh] = s.keep
  const wing = 8
  const x = at.x + (s.wings === 2 ? wing : 0)
  const half = Math.round(kh / 2)
  const faction = rng.pick(["red", "blue", "green"])
  const units: Unit[] = [
    {
      x,
      y: at.y,
      w: kw,
      h: kh,
      recipe: "throne-room",
      props: { variant: faction, windows: false },
      floor: t.keep,
    },
    {
      x: x + kw,
      y: at.y,
      w: wing,
      h: half,
      recipe: "noble-bedroom",
      props: { variant: rng.pick(["crimson", "royal", "violet"]), windows: false, bath: false },
    },
    {
      x: x + kw,
      y: at.y + half,
      w: wing,
      h: kh - half,
      recipe: "castle-kitchen",
      props: { variant: "stone" },
      floor: t.keep,
    },
  ]
  if (s.wings === 2) {
    units.push(
      {
        x: at.x,
        y: at.y,
        w: wing,
        h: half,
        recipe: rng.pick(["library", "war-room"]),
        props: { windows: false },
      },
      {
        x: at.x,
        y: at.y + half,
        w: wing,
        h: kh - half,
        recipe: rng.pick(["armory", "treasury"]),
        floor: t.keep,
      },
    )
  }
  const gaps: Gap[] = [{ at: door, item: t.gate, width: 2, clear: 1.6 }]
  for (const u of units.slice(1))
    gaps.push({ at: { x: u.x < x ? x : x + kw, y: u.y + u.h / 2 }, item: t.door })
  const right = x + kw + wing
  gaps.push(...windows({ x: right, y: at.y }, { x: right, y: at.y + kh }, t.slit, 3, gaps))
  gaps.push(...windows({ x: at.x, y: at.y }, { x: at.x, y: at.y + kh }, t.slit, 3, gaps))
  raise(c, units, gaps, { wall: t.wall, floor: t.keep }, rng)
}

/** Workshops against the walls, their fronts to the yard, and the rest where there's room. */
function furnishYard(c: Canvas, yard: Rect, below: number, rng: Rng): void {
  const put = (y: Yard, at: Vec2, rotation: number, pad: number, roof: boolean) => {
    const [w, h] = y.size ?? [9, 7]
    const box = rotation % 180 === 0 ? { w, h } : { w: h, h: w }
    if (at.x - box.w / 2 < yard.x + 0.2 || at.x + box.w / 2 > yard.x + yard.w - 0.2) return false
    if (at.y - box.h / 2 < yard.y + 0.2 || at.y + box.h / 2 > yard.y + yard.h - 0.2) return false
    if (!c.isFree({ ...at, w: box.w + pad, h: box.h + pad, rot: 0 })) return false
    const props = { ...(y.props ? rng.pick(y.props) : {}), ...(roof ? { roof: false } : {}) }
    c.building(y.id, at, { w, h }, { seed: rng.int(1, 99999), props, rotation })
    c.takeRect(at.x - box.w / 2 - 0.6, at.y - box.h / 2 - 0.6, box.w + 1.2, box.h + 1.2)
    return true
  }
  for (const y of rng.shuffle(YARD)) {
    const [w, h] = y.size ?? [9, 7]
    const spots: { at: Vec2; rot: number }[] = []
    for (let v = yard.y + 0.8 + w / 2; v < yard.y + yard.h - 0.8 - w / 2; v += 0.5) {
      spots.push({ at: { x: yard.x + 0.8 + h / 2, y: v }, rot: 270 })
      spots.push({ at: { x: yard.x + yard.w - 0.8 - h / 2, y: v }, rot: 90 })
    }
    const fit = rng.shuffle(spots)
    fit.some((p) => put(y, p.at, p.rot, 0.8, true))
  }
  for (const y of rng.shuffle(OPEN_YARD)) {
    const [w, h] = y.size ?? [9, 8]
    for (let i = 0; i < 80; i++) {
      const at = {
        x: rng.range(yard.x + w / 2, yard.x + yard.w - w / 2),
        y: rng.range(below + h / 2, yard.y + yard.h - h / 2),
      }
      if (put(y, at, 0, 1, false)) break
    }
  }
  for (let i = 0; i < 60; i++) {
    const at = {
      x: rng.range(yard.x + 2, yard.x + yard.w - 2),
      y: rng.range(below + 1, yard.y + yard.h - 2),
    }
    if (c.stand("Essentials/Well", at, {}, 0.5)) break
  }
}
