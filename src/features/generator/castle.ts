import { pointInPolygon } from "../map/model/geometry"
import { type Vec2 } from "../map/model/types"
import { type PropValues } from "../rooms/recipe"
import { type Rect } from "../rooms/shapes"
import { Canvas, distanceTo, smooth, type GeneratorKit } from "./canvas"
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
const WING = 8
const TOWER = 8

export function makeCastle(o: Resolved, kit: GeneratorKit, rng: Rng): MapDraft {
  const { picks } = o
  const t = CASTLE_THEMES[picks.theme] ?? CASTLE_THEMES.grey
  const b = t.biome
  const s = SIZES[picks.size] ?? SIZES.medium
  const dice = rng.fork("layout")
  const moat = picks.moat === "yes"
  const rim = moat ? 11 : 7
  const keepBox = { w: s.keep[0] + s.wings * WING, h: s.keep[1] }
  // The back corners cut: the keep stands further in, where it fits between them.
  const cut = picks.shape === "angled" ? Math.round(s.yard[0] * dice.range(0.24, 0.31)) : 0
  const set = Math.max(1.6, (keepBox.w + 3 - (s.yard[0] - 2 * cut)) / 2)
  const size = { w: s.yard[0], h: s.yard[1] + Math.round(set - 1.6) }
  const outer = { w: size.w + 2 * WALK, h: size.h + 2 * WALK }
  const w = Math.max(o.custom?.width ?? 0, Math.ceil(outer.w + 2 * rim))
  const h = Math.max(o.custom?.height ?? 0, Math.ceil(outer.h + 2 * rim))
  const c = new Canvas(w, h, rng, kit, LEVEL)
  // The middle line of the walk, where towers stand at its corners.
  const ring: Rect = {
    x: (w - size.w) / 2 - WALK / 2,
    y: (h - size.h) / 2 - WALK / 2,
    w: size.w + WALK,
    h: size.h + WALK,
  }
  const yard: Rect = { x: (w - size.w) / 2, y: (h - size.h) / 2, ...size }
  const walls = cutCorners(ring, cut)
  const gate = { x: w / 2, y: ring.y + ring.h }
  const inYard = (x: number, y: number) => pointInPolygon({ x, y }, walls)
  layGround(c, b)
  c.paint(t.yard, (x, y) => (inYard(x, y) ? 1 : 0))
  const keepAt = {
    x: Math.round(w / 2 - keepBox.w / 2),
    y: yard.y + set,
  }
  const door = { x: keepAt.x + (s.wings === 2 ? WING : 0) + s.keep[0] / 2, y: keepAt.y + s.keep[1] }
  const way = [
    { x: gate.x, y: h + 3 },
    { x: gate.x, y: gate.y - 5 },
    { x: door.x, y: door.y + 0.4 },
  ]
  if (moat) dig(c, b, walls, gate, dice)
  roads(c, { ...b, roadEdge: t.yard }, [{ line: way, width: 3 }], t.paving)
  curtain(c, t, walls, gate, dice)
  if (cut > 0) {
    const { x, y } = ring
    for (const [from, side] of [
      [x, 1],
      [x + ring.w, -1],
    ]) {
      const corner = [
        { x: from, y },
        { x: from + side * (cut + 2), y },
        { x: from, y: y + cut + 2 },
      ]
      c.takePolygon(corner)
    }
  }
  if (moat)
    bridge(c, way.slice(0, 2).reverse().flatMap(split), { x: gate.x, y: gate.y + 8.1 }, 5.6, 3)
  keep(c, t, keepAt, s, door, dice)
  c.takeRect(keepAt.x - 0.8, keepAt.y - 1.8, keepBox.w + 1.6, keepBox.h + 2.8)
  // Nothing green in the snow or the sand: no garden, and a pen of trodden earth.
  const open =
    picks.theme === "snow" || picks.theme === "sand"
      ? OPEN_YARD.filter((y) => y.id !== "garden").map((y) =>
          y.id === "animal-pen" ? { ...y, props: [{ animals: "horses" }] } : y,
        )
      : OPEN_YARD
  const fronts = furnishYard(c, yard, keepAt.y + keepBox.h, open, dice)
  // Paved from door to door, where people go, and worn earth along the walls.
  const rough = c.noise("paving", 1.4)
  const trails = fronts.map((p) => [
    p,
    { x: gate.x, y: Math.min(gate.y - 6, Math.max(door.y + 2, p.y)) },
  ])
  const apron = { x: door.x, y: door.y + 2.4 }
  c.paint(t.paving, (x, y) => {
    if (!inYard(x, y)) return 0
    const near = Math.min(
      ...trails.map((line) => distanceTo({ x, y }, line) - 0.75),
      Math.hypot((x - apron.x) * 0.55, y - apron.y) - 2.6,
      Math.hypot((x - gate.x) * 0.7, y - gate.y + 6) - 2.6,
    )
    return 1 - smooth(-0.3, 0.45, near + (rough(x, y) - 0.5) * 1.1)
  })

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
  const off = distanceField(w, h, inYard)
  c.takePolygon(walls, 1.4)
  grow(c, b, { where: (x, y) => smooth(moat ? 7.5 : 4.2, moat ? 9.5 : 6.5, off(x, y)) })
  return { canvas: c, ambient: ambientAt(picks.time, picks.theme === "snow") }
}

/** A rectangle, clockwise from its top left, with `cut` tiles off each of its two top corners. */
function cutCorners({ x, y, w, h }: Rect, cut: number): Vec2[] {
  const low = [
    { x: x + w, y: y + h },
    { x, y: y + h },
  ]
  if (cut === 0) return [{ x, y }, { x: x + w, y }, ...low]
  return [
    { x: x + cut, y },
    { x: x + w - cut, y },
    { x: x + w, y: y + cut },
    ...low,
    { x, y: y + cut },
  ]
}

const split = (p: Vec2, i: number, all: Vec2[]): Vec2[] => {
  const q = all[i + 1]
  if (!q) return [p]
  return Array.from({ length: 24 }, (_, k) => ({
    x: p.x + ((q.x - p.x) * k) / 24,
    y: p.y + ((q.y - p.y) * k) / 24,
  }))
}

/** A side of the walls: where it goes, and which way's out. */
interface Side {
  a: Vec2
  b: Vec2
  along: Vec2
  out: Vec2
  length: number
}

/** The sides of an outline that goes clockwise. */
const sidesOf = (outline: readonly Vec2[]): Side[] =>
  outline.map((a, i) => {
    const b = outline[(i + 1) % outline.length]
    const length = Math.hypot(b.x - a.x, b.y - a.y)
    const along = { x: (b.x - a.x) / length, y: (b.y - a.y) / length }
    return { a, b, along, out: { x: along.y, y: -along.x }, length }
  })

const move = (p: Vec2, d: Vec2, by: number): Vec2 => ({ x: p.x + d.x * by, y: p.y + d.y * by })

/** Where two sides' lines meet, each moved out by so much. */
function meet(s: Side, outS: number, t: Side, outT: number): Vec2 {
  const p = move(s.a, s.out, outS)
  const q = move(t.a, t.out, outT)
  const cross = s.along.x * t.along.y - s.along.y * t.along.x
  const by = ((q.x - p.x) * t.along.y - (q.y - p.y) * t.along.x) / cross
  return move(p, s.along, by)
}

/** Overlapping stretches of water around the walls, one per side. */
function dig(c: Canvas, b: Biome, walls: Vec2[], gate: Vec2, rng: Rng): void {
  const sides = sidesOf(walls)
  // Further from the gate: its house stands out.
  const near = (s: Side) => (s.out.y > 0.9 ? 6 : 4.6)
  const far = (s: Side) => near(s) + 3.4
  // A stretch ends within the next one, short of its bank: the two banks would cross.
  const tuck = (s: Side) => far(s) - 1.2
  const parts = sides.map((s, i) => {
    const before = sides[(i + sides.length - 1) % sides.length]
    const after = sides[(i + 1) % sides.length]
    return [
      meet(s, far(s), before, far(before)),
      meet(s, far(s), after, far(after)),
      meet(s, near(s), after, tuck(after)),
      meet(s, near(s), before, tuck(before)),
    ]
  })
  const wobble = () => rng.range(-0.28, 0.28)
  const banks = (part: Vec2[]) =>
    sidesOf(part).flatMap(({ a, along, length }) => {
      const n = Math.max(2, Math.round(length / 3))
      return Array.from({ length: n }, (_, k) => {
        const p = move(a, along, (length * k) / n)
        // Two stretches share their corners: they stay put.
        if (k === 0) return p
        return { x: p.x + wobble(), y: p.y + wobble() }
      })
    })
  const rough = c.noise("moat", 1.6)
  const wet = distanceField(c.width, c.height, (x, y) =>
    parts.some((part) => pointInPolygon({ x, y }, part)),
  )
  c.paint(b.shore, (x, y) => 1 - smooth(0.3, 1.2, wet(x, y) + (rough(x, y) - 0.5) * 0.7))
  for (const part of parts) {
    c.water(banks(part), { ...b.water, blend: 1.3 })
    c.takePolygon(part, 0.3)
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

/** Sides longer than this have a tower halfway, too. */
const LONG = 44

function curtain(c: Canvas, t: CastleTheme, walls: Vec2[], gate: Vec2, rng: Rng): void {
  const r = TOWER / 2
  const half = WALK / 2
  const isFront = (s: Side) => s.out.y > 0.9
  const corners = sidesOf(walls).flatMap((s) =>
    s.length > LONG && Math.abs(s.out.x) > 0.9 ? [s.a, move(s.a, s.along, s.length / 2)] : [s.a],
  )
  const sides = sidesOf(corners)
  const run = (a: Vec2, b: Vec2, { along, out }: Side) => {
    const outer = [a, b].map((p) => move(p, out, half))
    const inner = [a, b].map((p) => move(p, out, -half))
    c.floor([...outer, inner[1], inner[0]], t.walk)
    // Merlons are on the left of a wall as it's drawn: that's the outer side.
    c.wall(outer, t.battlements)
    c.wall(inner, t.wall)
    const len = Math.hypot(b.x - a.x, b.y - a.y)
    for (let d = 3.5; d < len - 3; d += rng.range(5, 8)) {
      const rot = (Math.atan2(out.x, -out.y) * 180) / Math.PI
      const name = rng.pick([
        "Weapons and War/Ballista",
        "Weapons and War/Arrows",
        "Essentials/Barrel",
        "Essentials/Crate",
      ])
      const scale = Math.min(1, 1.5 / Math.max(c.size(name).w, c.size(name).h))
      c.object(name, move(a, along, d), { rot, scale })
    }
  }
  for (const s of sides) {
    const [a, b] = [move(s.a, s.along, r), move(s.b, s.along, -r)]
    if (isFront(s)) {
      run(a, { x: gate.x + GATE.w / 2, y: gate.y }, s)
      run({ x: gate.x - GATE.w / 2, y: gate.y }, b, s)
    } else run(a, b, s)
  }
  const tops = rng.shuffle(["fire", "ballista", "bell", "ballista"])
  sides.forEach((s, i) => {
    const before = sides[(i + sides.length - 1) % sides.length]
    c.room("watchtower", octagon(s.a, TOWER), {
      seed: rng.int(1, 99999),
      props: { variant: t.variant, top: tops[i % tops.length] },
      openings: [move(s.a, s.along, r), move(s.a, before.along, -r)].map((at) => ({
        at,
        item: t.door,
        width: 1,
        clear: 1.2,
      })),
      wall: t.battlements,
      floor: t.walk,
    })
    c.take({ ...s.a, w: TOWER + 0.6, h: TOWER + 0.6, rot: 0 })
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
  const wing = WING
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
function furnishYard(c: Canvas, yard: Rect, below: number, open: Yard[], rng: Rng): Vec2[] {
  const fronts: Vec2[] = []
  const put = (y: Yard, at: Vec2, rotation: number, pad: number, roof: boolean) => {
    const [w, h] = y.size ?? [9, 7]
    const box = rotation % 180 === 0 ? { w, h } : { w: h, h: w }
    if (at.x - box.w / 2 < yard.x + 0.2 || at.x + box.w / 2 > yard.x + yard.w - 0.2) return false
    if (at.y - box.h / 2 < yard.y + 0.2 || at.y + box.h / 2 > yard.y + yard.h - 0.2) return false
    if (!c.isFree({ ...at, w: box.w + pad, h: box.h + pad, rot: 0 })) return false
    const props = { ...(y.props ? rng.pick(y.props) : {}), ...(roof ? { roof: false } : {}) }
    c.building(y.id, at, { w, h }, { seed: rng.int(1, 99999), props, rotation })
    c.takeRect(at.x - box.w / 2 - 0.6, at.y - box.h / 2 - 0.6, box.w + 1.2, box.h + 1.2)
    const side = rotation === 270 ? 1 : rotation === 90 ? -1 : 0
    fronts.push({ x: at.x + side * (h / 2 + 0.2), y: at.y + (side === 0 ? h / 2 + 0.2 : 0) })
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
  for (const y of rng.shuffle(open)) {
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
  return fronts
}
