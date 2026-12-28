import { type Vec2 } from "../map/model/types"
import { type PropValues } from "../rooms/recipe"
import { Canvas, distanceTo, LAYERS, smooth, type GeneratorKit } from "./canvas"
import { bareRoom, LEVEL, type MapDraft } from "./dungeon"
import { distanceField } from "./field"
import { known } from "./lots"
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

/** A wizard's tower: a round hall with turrets around it, each given over to a study of its own. */

interface School {
  wall: string
  floor: string
  door: string
  window: string
  glow: string
  props: Record<string, PropValues>
}

export const SCHOOLS: Record<string, School> = {
  blue: {
    wall: "Blue Stone Wall",
    floor: "Slate Slabs",
    door: "Studded Door",
    window: "Lattice Window",
    glow: "#7fb4ff",
    props: {
      "portal-chamber": { variant: "blue", pillars: 8 },
      "wizard-lab": { variant: "blue" },
      "alchemy-lab": { variant: "blue" },
      observatory: { variant: "night" },
      library: { variant: "pale" },
    },
  },
  violet: {
    wall: "Dark Stone Wall",
    floor: "Slate Flagstones",
    door: "Iron Rivet Door",
    window: "Lattice Window",
    glow: "#b48cff",
    props: {
      "portal-chamber": { variant: "purple", pillars: 8 },
      "wizard-lab": { variant: "violet" },
      "alchemy-lab": { variant: "crimson" },
      "noble-bedroom": { variant: "violet" },
      library: { variant: "dark" },
    },
  },
  green: {
    wall: "Mossy Stone Wall",
    floor: "Grey Flagstones",
    door: "Oak Plank Door",
    window: "Lattice Window",
    glow: "#8fe3a0",
    props: {
      "portal-chamber": { variant: "green", pillars: 8 },
      "wizard-lab": { variant: "green" },
      "alchemy-lab": { variant: "green" },
      library: { variant: "oak" },
    },
  },
  gold: {
    wall: "White Stone Wall",
    floor: "Limestone Slabs",
    door: "Bronze Rivet Door",
    window: "Lattice Window",
    glow: "#ffd98a",
    props: {
      "portal-chamber": { variant: "blue", pillars: 8 },
      observatory: { variant: "gold" },
      "noble-bedroom": { variant: "royal" },
      library: { variant: "pale" },
    },
  },
}

export const HEARTS = [
  { id: "portal-chamber" },
  { id: "planetarium" },
  { id: "summoning-room" },
  { id: "ritual-chamber" },
]
export const STUDIES = [
  "wizard-lab",
  "library",
  "alchemy-lab",
  "observatory",
  "noble-bedroom",
  "treasury",
  "scrying-pool",
  "herbarium",
  "enchanters-forge",
  "menagerie",
  "artifact-vault",
  "study",
].map((id) => ({ id }))
export const VAULTS = [{ id: "golem-workshop" }, { id: "rune-vault" }, { id: "alchemy-lab" }]
export const TOWER_SPRITES = [
  "Magic and Alchemy/Blue Crystals",
  "Magic and Alchemy/Purple Crystals",
  "Dungeon/Trapdoor",
  "Town/Ladder",
]

const SIZES: Record<string, { hall: number; turret: number; arms: number[] }> = {
  small: { hall: 4.6, turret: 3.4, arms: [180, 0] },
  medium: { hall: 5.2, turret: 3.9, arms: [180, 0] },
  large: { hall: 6.2, turret: 4.3, arms: [180, 270, 0] },
  huge: { hall: 7.6, turret: 4.8, arms: [180, 225, 270, 315, 0] },
}

/** A round room whose walls have the middle of a stretch at every multiple of 360/n. */
const round = (at: Vec2, r: number, n: number): Vec2[] =>
  Array.from({ length: n }, (_, i) => {
    const a = ((i + 0.5) / n) * 2 * Math.PI
    return { x: at.x + r * Math.cos(a), y: at.y + r * Math.sin(a) }
  })
const away = (p: Vec2, deg: number, d: number): Vec2 => ({
  x: p.x + Math.cos((deg * Math.PI) / 180) * d,
  y: p.y + Math.sin((deg * Math.PI) / 180) * d,
})

export function makeTower(o: Resolved, kit: GeneratorKit, rng: Rng): MapDraft {
  const { picks } = o
  const t = SCHOOLS[picks.theme] ?? SCHOOLS.blue
  const b = BIOMES[picks.biome] ?? BIOMES.forest
  const usual = SIZES[picks.size] ?? SIZES.medium
  const dice = rng.fork("layout")
  const land = landSize({ ...o, custom: null }, dice)
  // Smaller where the map asked for has no room for all of it.
  const reach = (s: typeof usual) => s.hall + 2.6 + 2 * s.turret
  // How far up it goes: only its hall, with no turret on that side.
  const above = (s: typeof usual) =>
    s.arms.some((a) => a > 180 && a < 360) ? reach(s) : s.hall + 2
  const least = Math.ceil(2 * reach(usual) + 8)
  const w = o.custom?.width ?? Math.max(land.w, least + 4)
  const h = o.custom?.height ?? Math.max(land.h, Math.ceil(above(usual) + usual.hall + 15))
  const k = Math.min(1, (w - 3) / (2 * reach(usual)), (h - 7) / (above(usual) + usual.hall))
  const s = { ...usual, hall: usual.hall * k, turret: usual.turret * k }
  const c = new Canvas(w, h, rng, kit, LEVEL)
  const lake = picks.water === "lake"
  const mid = { x: w / 2, y: (h + above(s) - s.hall) / 2 - (lake ? 0.5 : 1.8) }

  layGround(c, b)
  const front = { x: mid.x, y: mid.y + s.hall }
  const way = crossing(front, { x: mid.x + dice.range(-4, 4), y: h + 3 }, 0.8, dice, [
    { x: front.x, y: Math.min(h - 1, front.y + 6) },
  ])
  const towers = [
    { at: mid, r: s.hall },
    ...s.arms.map((a) => ({
      at: away(mid, a, s.hall * COS24 + LINK + s.turret * COS16),
      r: s.turret,
    })),
  ]
  const near = (x: number, y: number) =>
    Math.min(...towers.map((p) => Math.hypot(x - p.at.x, y - p.at.y) - p.r))
  const rough = c.noise("yard", 3)
  c.paint(b.roadEdge, (x, y) => (1 - smooth(0.4, 2.6, near(x, y) + (rough(x, y) - 0.5) * 2)) * 0.75)
  if (lake) moor(c, towers, way, b)
  roads(c, b, [{ line: way, width: 2.4 }])
  build(c, t, mid, s, dice, picks.cellar === "yes")

  const glow = [TOWER_SPRITES[0], TOWER_SPRITES[1]]
  for (let i = 0; i < 18; i++) {
    const p = away(mid, dice.range(0, 360), dice.range(s.hall + 1, reach(s) + 2))
    if (near(p.x, p.y) < 0.8 || near(p.x, p.y) > 2.6) continue
    const look = { rot: dice.range(0, 360), scale: dice.range(0.6, 1) }
    if (dice.chance(0.6) && c.stand(dice.pick(glow), p, look, 0.5))
      c.light(p, { range: 3.6, intensity: 0.45, color: t.glow })
  }
  for (const p of towers) c.take({ ...p.at, w: 2 * p.r + 1, h: 2 * p.r + 1, rot: 0 })
  grow(c, b, {
    where: (x, y) =>
      Math.min(smooth(1.2, 4.5, near(x, y)), smooth(1.4, 3, distanceTo({ x, y }, way))),
  })
  const below = picks.cellar === "yes" ? vault(c, t, mid, s, rng.fork("vault")) : undefined
  return { canvas: c, below, ambient: ambientAt(picks.time, picks.biome === "snow") }
}

const COS24 = Math.cos(Math.PI / 24)
const COS16 = Math.cos(Math.PI / 16)
/** How long the passages to the turrets are. */
const LINK = 2.2

function build(
  c: Canvas,
  t: School,
  mid: Vec2,
  s: { hall: number; turret: number; arms: number[] },
  rng: Rng,
  cellar: boolean,
): void {
  const side = s.hall * COS24
  const far = side + LINK + s.turret * COS16
  const entry = away(mid, 90, side)
  const openings = [
    { at: entry, item: "Studded Double Door", width: 1.6, clear: 1.6 },
    ...s.arms.map((a) => ({ at: away(mid, a, side), item: t.door, width: 1, clear: 1.4 })),
  ]
  const hatch = away(mid, 45, side - 1.1)
  if (cellar) openings.push({ at: away(mid, 45, side), item: "", width: 1, clear: 2 })
  // Passages first: their ends go under the walls of the towers.
  for (const a of s.arms) {
    const u = { x: Math.cos((a * Math.PI) / 180), y: Math.sin((a * Math.PI) / 180) }
    const v = { x: -u.y * 0.85, y: u.x * 0.85 }
    const [p, q] = [away(mid, a, side), away(mid, a, side + LINK)]
    const box = [p, q].map((e) => [
      { x: e.x + v.x, y: e.y + v.y },
      { x: e.x - v.x, y: e.y - v.y },
    ])
    bareRoom(c, [box[0][0], box[1][0], box[1][1], box[0][1]], t.floor, t.wall, [])
  }
  const own = (list: { id: string }[]) => known(c, list).map((p) => p.id)
  const fit = (id: string, at: Vec2, r: number, n: number, open: typeof openings, rot: number) =>
    c.room(id, round(at, r, n), {
      seed: rng.int(1, 99999),
      props: { ...t.props[id], windows: false, roof: false },
      openings: open.map((p) => ({ ...p, item: p.item || undefined })),
      wall: t.wall,
      floor: t.floor,
      rotation: rot,
    }) || bareRoom(c, round(at, r, n), t.floor, t.wall, open)
  const heart = rng.pick([HEARTS[0].id, ...own(HEARTS)])
  fit(heart, mid, s.hall, 24, openings, 0)
  const studies = [...own(STUDIES.slice(0, 2)), ...rng.shuffle(own(STUDIES.slice(2)))]
  rng.shuffle(s.arms).forEach((a, i) => {
    const at = away(mid, a, far)
    const inner = s.turret * COS16
    const open = [
      { at: away(at, a + 180, inner), item: "", width: 1, clear: 1.4 },
      ...[-90, 0, 90].map((d) => ({
        at: away(at, a + d, inner),
        item: t.window,
        width: 1,
        clear: 0,
      })),
    ]
    fit(studies[i % Math.max(1, studies.length)] ?? "", at, s.turret, 16, open, 0)
  })
  if (cellar) c.object("Dungeon/Trapdoor", hatch)
}

/** Still water all around, but for the way in. */
function moor(
  c: Canvas,
  towers: { at: Vec2; r: number }[],
  way: Vec2[],
  b: { shore: string; water: { deep: string; shallow: string } },
): void {
  const near = (x: number, y: number) =>
    Math.min(...towers.map((p) => Math.hypot(x - p.at.x, y - p.at.y) - p.r))
  const n = 72
  const mid = towers[0].at
  const low = c.rng.fork("lake")
  const ring = (gap: number, rough: number) =>
    Array.from({ length: n }, (_, i) => {
      // From just past the causeway around to its other side.
      const deg = 90 + 16 + (i / (n - 1)) * (360 - 32)
      let d = 0
      while (d < 60 && near(...at(mid, deg, d)) < gap) d += 0.2
      return { deg, d }
    })
      // The shore rounds off the corners between towers.
      .map(({ deg }, i, all) => {
        const by = all.slice(Math.max(0, i - 4), i + 5)
        const d = by.reduce((sum, p) => sum + p.d, 0) / by.length
        // Both shores close in at the way across.
        const end = Math.min(i, n - 1 - i)
        const pinch = end < 5 ? ((5 - end) / 5) ** 2 * (gap > 4 ? -1.9 : 1.9) : 0
        const [x, y] = at(
          mid,
          deg,
          Math.max(d, gap > 4 ? 0 : all[i].d - 0.5) + pinch + low.range(-rough, rough),
        )
        return { x, y }
      })
  const inner = ring(1.9, 0.14)
  const outer = ring(6.2, 0.4)
  const lake = [...outer, ...inner.reverse()]
  const wet = (x: number, y: number) => inOutline(lake, x, y)
  const off = distanceField(c.width, c.height, wet)
  c.paint(b.shore, (x, y) => 1 - smooth(0.3, 1.3, off(x, y)))
  c.water(lake, { ...b.water, blend: 1.8 })
  for (let x = 0; x < c.width; x++)
    for (let y = 0; y < c.height; y++)
      if (wet(x + 0.5, y + 0.5) && distanceTo({ x: x + 0.5, y: y + 0.5 }, way) > 1)
        c.takeRect(x, y, 1, 1)
}
const at = (p: Vec2, deg: number, d: number): [number, number] => {
  const q = away(p, deg, d)
  return [q.x, q.y]
}

/** Under the hall, what the wizard keeps to themself. */
function vault(
  up: Canvas,
  t: School,
  mid: Vec2,
  s: { hall: number; turret: number },
  rng: Rng,
): Canvas {
  const c = new Canvas(up.width, up.height, rng, up.kit, "level-2")
  c.paint("Shadow Ground", 1)
  const side = s.hall * COS24
  const id = rng.pick(known(c, VAULTS))?.id ?? VAULTS[0].id
  const done = c.room(id, round(mid, s.hall, 24), {
    seed: rng.int(1, 99999),
    props: t.props[id],
    openings: [{ at: away(mid, 45, side), width: 1, clear: 2 }],
    wall: "Dark Rubble Wall",
    floor: "Rough Stone",
  })
  if (!done) bareRoom(c, round(mid, s.hall, 24), "Rough Stone", "Dark Rubble Wall", [])
  c.object("Town/Ladder", away(mid, 45, side - 1.1), { layer: LAYERS.mid })
  return c
}
