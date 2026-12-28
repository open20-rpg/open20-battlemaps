import { type Vec2 } from "../map/model/types"
import { type PropValues } from "../rooms/recipe"
import { blobPoints, insetPolygon, rectOf, type Rect } from "../rooms/shapes"
import { Canvas, curve, distanceTo, LAYERS, smooth, type GeneratorKit } from "./canvas"
import { LEVEL, type MapDraft } from "./dungeon"
import { distanceField } from "./field"
import { type Resolved } from "./options"
import { type Rng } from "./rng"

/** Caverns: chambers of no particular shape joined by winding tunnels, dug with the cave tool. */

interface ChamberChoice {
  id: string
  props?: PropValues[]
}

interface CavernTheme {
  style: string
  ground: string
  wall: string
  rock: { far: string; near: string }
  ambient: string
  /** What stands by the walls. */
  growth: string[]
  /** What lies about. */
  litter: string[]
  /** Things that glow, and how. */
  glow: { items: string[]; color: string }
  pool: { deep: string; shallow: string }
  chambers: ChamberChoice[]
  lair: ChamberChoice[]
}

export const STONES = [
  "Cave and Ruins/Stalagmite Cluster",
  "Cave and Ruins/Stalagmite",
  "Cave and Ruins/Small Stalagmites",
  "Cave and Ruins/Rock Formation",
  "Cave and Ruins/Large Rock Formation",
  "Stone and Fountains/Boulder",
]
const LITTER = [
  "Cave and Ruins/Rubble Small",
  "Nature/Pebbles",
  "Cave and Ruins/Cave Bones",
  "Cave and Ruins/Broken Stalagmite",
  "Variants/Pebble Patch",
  "Shading and Foliage/Ground Cracks 2",
]
export const SHADES = [
  "Shading and Foliage/Shade Wash",
  "Shading and Foliage/Shade Wash 2",
  "Shading and Foliage/Shade Wash 3",
]
export const SLABS = [
  "Shading and Foliage/Loose Slabs",
  "Shading and Foliage/Loose Slabs 2",
  "Shading and Foliage/Loose Slabs 3",
]
const BLUE_POOL = { deep: "#1f5a68", shallow: "#4d94a0" }

const variant = (...ids: string[]): PropValues[] => ids.map((id) => ({ variant: id }))

export const CAVERN_THEMES: Record<string, CavernTheme> = {
  natural: {
    style: "Smooth Bedrock Cave",
    ground: "#8d8b7d",
    wall: "#7d7a6e",
    rock: { far: "Shadow Ground", near: "Cave Dirt" },
    ambient: "#a3a1ab",
    growth: STONES,
    litter: [...LITTER, "Nature/Brown Mushrooms", "Cave and Ruins/Bat Roost"],
    glow: {
      items: ["Cave and Ruins/Blue Glowing Moss", "Magic and Alchemy/Glowing Mushrooms"],
      color: "#8fd0ff",
    },
    pool: BLUE_POOL,
    chambers: [
      { id: "mushroom-cave", props: variant("grey") },
      { id: "bandit-hideout", props: variant("cave") },
      { id: "crystal-cave", props: variant("grey") },
      { id: "hermit-cave", props: variant("sage", "herbalist") },
      { id: "bat-cave", props: variant("grey") },
      { id: "bear-den", props: variant("grey") },
    ],
    lair: [
      { id: "dragon-lair", props: variant("grey") },
      { id: "spider-nest", props: variant("grey") },
      { id: "troll-den", props: variant("grey") },
    ],
  },
  mine: {
    style: "Dusty Cave",
    ground: "#9c8a6c",
    wall: "#8a7556",
    rock: { far: "Dark Soil", near: "Cave Dirt" },
    ambient: "#a89c90",
    growth: [
      "Cave and Ruins/Large Rock Formation",
      "Cave and Ruins/Iron Ore Pile",
      "Cave and Ruins/Copper Ore Pile",
      "Cave and Ruins/Timber Props",
      "Essentials/Crate",
      "Essentials/Barrel",
      "Workshop/Lumber Stack",
    ],
    litter: [
      ...LITTER,
      "Cave and Ruins/Mining Tools",
      "Workshop/Pickaxe",
      "Workshop/Shovel",
      "Cave and Ruins/Wood Debris",
    ],
    glow: { items: ["Cave and Ruins/Hook Lantern"], color: "#ffb863" },
    pool: BLUE_POOL,
    chambers: [
      {
        id: "mine",
        props: [
          { variant: "sandy", ore: "gold" },
          { variant: "sandy", ore: "iron" },
        ],
      },
      { id: "mine", props: [{ variant: "sandy", ore: "copper" }] },
      { id: "bandit-hideout", props: variant("cave") },
      { id: "bat-cave", props: variant("grey") },
    ],
    lair: [{ id: "spider-nest", props: variant("sandy") }],
  },
  crystal: {
    style: "Smooth Stone Cave",
    ground: "#8f93ad",
    wall: "#7c80a0",
    rock: { far: "Shadow Ground", near: "Slate Shards" },
    ambient: "#9a9cb8",
    growth: [
      "Cave and Ruins/Blue Crystal Formation",
      "Cave and Ruins/Purple Crystal Formation",
      "Cave and Ruins/White Crystal Formation",
      "Magic and Alchemy/Blue Crystals",
      "Magic and Alchemy/Purple Crystals",
      ...STONES.slice(0, 3),
    ],
    litter: LITTER,
    glow: {
      items: ["Cave and Ruins/Blue Light Crystal", "Cave and Ruins/Pink Light Crystal"],
      color: "#a9b4ff",
    },
    pool: { deep: "#2c4f8f", shallow: "#6f9fd8" },
    chambers: [
      { id: "crystal-cave", props: [{ variant: "grey", color: "blue" }] },
      { id: "crystal-cave", props: [{ variant: "grey", color: "purple" }] },
      { id: "mushroom-cave", props: variant("grey") },
      { id: "bat-cave", props: variant("grey") },
    ],
    lair: [{ id: "dragon-lair", props: variant("grey") }],
  },
  fungal: {
    style: "Fungal Cave",
    ground: "#8a9079",
    wall: "#6f7a62",
    rock: { far: "Dark Soil", near: "Mushroom Floor" },
    ambient: "#9ba39c",
    growth: [
      "Cave and Ruins/Purple Giant Mushroom",
      "Cave and Ruins/Brown Giant Mushroom",
      "Cave and Ruins/Giant Mushroom Cluster",
      "Cave and Ruins/Glowing Giant Mushroom",
      "Cave and Ruins/Red Giant Mushroom",
      ...STONES.slice(0, 2),
    ],
    litter: [
      "Variants/Purple Mushrooms",
      "Variants/Blue Mushrooms",
      "Variants/White Mushrooms",
      "Nature/Fern",
      "Nature/Brown Mushrooms",
      ...LITTER.slice(0, 2),
    ],
    glow: {
      items: ["Magic and Alchemy/Glowing Mushrooms", "Cave and Ruins/Glowing Moss"],
      color: "#9ff0b8",
    },
    pool: { deep: "#23614f", shallow: "#63b08a" },
    chambers: [
      { id: "mushroom-cave", props: variant("mossy") },
      { id: "mushroom-cave", props: variant("mossy") },
      { id: "goblin-den", props: variant("mossy") },
      { id: "troll-den", props: variant("mossy") },
      { id: "bat-cave", props: variant("mossy") },
    ],
    lair: [
      { id: "spider-nest", props: variant("mossy") },
      { id: "insect-hive", props: variant("acid") },
    ],
  },
  lava: {
    style: "Volcanic Cave",
    ground: "#7a6c69",
    wall: "#64524e",
    rock: { far: "Obsidian Field", near: "Cooled Lava" },
    ambient: "#b09a98",
    growth: [
      "Variants/Basalt Boulder",
      "Variants/Jagged Basalt",
      "Variants/Basalt Cluster",
      "Cave and Ruins/Red Crystal Formation",
      "Cave and Ruins/Stalagmite Cluster",
    ],
    litter: [
      "Cave and Ruins/Ash Pile",
      "Cave and Ruins/Scorch Mark",
      "Cave and Ruins/Rubble Small",
      "Cave and Ruins/Cave Bones",
      "Shading and Foliage/Ground Cracks 2",
    ],
    glow: { items: ["Cave and Ruins/Fire Pit"], color: "#ff8b45" },
    pool: { deep: "#d9480f", shallow: "#ffb02e" },
    chambers: [
      { id: "goblin-den", props: variant("grey") },
      { id: "crystal-cave", props: [{ variant: "grey", color: "amber" }] },
      { id: "troll-den", props: variant("grey") },
    ],
    lair: [{ id: "dragon-lair", props: variant("grey") }],
  },
  ice: {
    style: "Icy Cave",
    ground: "#c3d4e4",
    wall: "#a9c0d6",
    rock: { far: "Blue Ice", near: "Snow" },
    ambient: "#a3b0cc",
    growth: [
      "Cave and Ruins/White Crystal Formation",
      "Cave and Ruins/Blue Crystal Formation",
      "Variants/Rock (Pale)",
      ...STONES.slice(0, 3),
    ],
    litter: ["Nature/Pebbles", "Cave and Ruins/Cave Bones", "Shading and Foliage/Ground Cracks 2"],
    glow: { items: ["Cave and Ruins/Blue Light Crystal"], color: "#a8d8ff" },
    pool: { deep: "#2f6f9c", shallow: "#9fd0ea" },
    chambers: [
      { id: "crystal-cave", props: [{ variant: "ice", color: "blue" }] },
      { id: "mushroom-cave", props: variant("ice") },
      { id: "bandit-hideout", props: variant("cave") },
      { id: "troll-den", props: variant("ice") },
    ],
    lair: [{ id: "dragon-lair", props: variant("ice") }],
  },
  spiders: {
    style: "Dripping Cave",
    ground: "#807c78",
    wall: "#66615e",
    rock: { far: "Shadow Ground", near: "Cave Dirt" },
    ambient: "#96939f",
    growth: [...STONES, "Shops and Graveyard/Spider Egg Sacs", "Cave and Ruins/Large Spider Web"],
    litter: [
      "Dungeon/Skull Pile",
      "Cave and Ruins/Cave Bones",
      "Dungeon/Skeleton",
      "Cave and Ruins/Rubble Small",
    ],
    glow: { items: ["Cave and Ruins/Blue Glowing Moss"], color: "#b8a8ff" },
    pool: { deep: "#38593f", shallow: "#6f9468" },
    chambers: [
      { id: "spider-nest", props: variant("grey") },
      { id: "spider-nest", props: variant("grey") },
      { id: "mushroom-cave", props: variant("grey") },
      { id: "bat-cave", props: variant("dark") },
    ],
    lair: [{ id: "spider-nest", props: variant("grey") }],
  },
  goblins: {
    style: "Muddy Cave",
    ground: "#94836a",
    wall: "#7c6a52",
    rock: { far: "Dark Soil", near: "Cave Dirt" },
    ambient: "#a69c92",
    growth: [
      ...STONES.slice(0, 4),
      "Essentials/Barrel",
      "Essentials/Crate",
      "Storage and Kitchen/Sack Pile",
    ],
    litter: [
      "Magic and Alchemy/Bones",
      "Dungeon/Straw Pile",
      "Cave and Ruins/Wood Debris",
      "Cave and Ruins/Broken Pottery",
      "Cave and Ruins/Rubble Small",
    ],
    glow: { items: ["Cave and Ruins/Standing Torch"], color: "#ffad5c" },
    pool: BLUE_POOL,
    chambers: [
      { id: "goblin-den", props: variant("sandy") },
      { id: "goblin-den", props: variant("sandy") },
      { id: "bandit-hideout", props: variant("cave") },
      { id: "mine", props: [{ variant: "sandy", ore: "iron" }] },
      { id: "kobold-warren", props: variant("sandy") },
    ],
    lair: [
      { id: "goblin-den", props: variant("sandy") },
      { id: "dragon-lair", props: variant("sandy") },
    ],
  },
}

const SIZES: Record<string, { chambers: [number, number]; w: number; h: number }> = {
  small: { chambers: [5, 6], w: 36, h: 28 },
  medium: { chambers: [9, 11], w: 50, h: 36 },
  large: { chambers: [15, 18], w: 66, h: 48 },
  huge: { chambers: [26, 32], w: 88, h: 64 },
}
const MARGIN = 2.5

interface Chamber {
  box: Rect
  outline: Vec2[]
  choice: ChamberChoice | null
  gates: { at: Vec2; width: number }[]
}

const middle = (r: Rect): Vec2 => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 })
const apart = (a: Rect, b: Rect) =>
  Math.hypot(
    Math.max(0, Math.max(a.x, b.x) - Math.min(a.x + a.w, b.x + b.w)),
    Math.max(0, Math.max(a.y, b.y) - Math.min(a.y + a.h, b.y + b.h)),
  )

/** The strokes that dig out all of an outline. */
export function digOut(outline: readonly Vec2[]): { points: Vec2[]; radius: number }[] {
  const strokes: { points: Vec2[]; radius: number }[] = []
  const box = rectOf(outline)
  const c = middle(box)
  const least = Math.min(box.w, box.h) / 2
  for (let r = 0.9; r < least; r += 1) {
    const k = r / least
    // Rings toward the middle, the outermost right by the edge.
    const ring =
      r < 1
        ? insetPolygon(outline, 0.9)
        : outline.map((p) => ({ x: p.x + (c.x - p.x) * k, y: p.y + (c.y - p.y) * k }))
    strokes.push({ points: [...ring, ring[0]], radius: 0.95 })
  }
  strokes.push({ points: [c], radius: 1.4 })
  return strokes
}

function placeChambers(
  o: Resolved,
  theme: CavernTheme,
  count: number,
  size: { w: number; h: number },
  kit: GeneratorKit,
  rng: Rng,
): Chamber[] {
  const known = (list: ChamberChoice[]) => list.filter((c) => kit.recipe(c.id))
  const lairs = known(theme.lair)
  let left = known(theme.chambers)
  const wishes: (ChamberChoice | null)[] = []
  if (o.picks.furniture !== "empty" && lairs.length > 0) wishes.push(rng.pick(lairs))
  while (wishes.length < count) {
    if (o.picks.furniture === "empty" || rng.chance(o.picks.furniture === "sparse" ? 0.75 : 0.48)) {
      wishes.push(null)
      continue
    }
    if (left.length === 0) left = known(theme.chambers)
    const choice = left.length > 0 ? rng.pick(left) : null
    left = left.filter((c) => c !== choice)
    wishes.push(choice)
  }
  const chambers: Chamber[] = []
  wishes.forEach((choice, i) => {
    const usual = (choice && kit.recipe(choice.id)?.loaded.recipe.size.default) ?? [
      rng.range(7, 11),
      rng.range(6, 9),
    ]
    const k = rng.range(0.9, 1.1)
    const [w, h] = [Math.max(6.5, usual[0] * k), Math.max(6, usual[1] * k)]
    let best: { box: Rect; score: number } | null = null
    for (let t = 0; t < 420; t++) {
      const box = {
        x: rng.range(MARGIN, size.w - MARGIN - w),
        y: rng.range(MARGIN, size.h - MARGIN - h),
        w,
        h,
      }
      const near = chambers.map((c) => apart(c.box, box))
      if (near.some((d) => d < 2.2)) continue
      const all = [box, ...chambers.map((c) => c.box)]
      const x = Math.min(...all.map((r) => r.x))
      const y = Math.min(...all.map((r) => r.y))
      const bw = Math.max(...all.map((r) => r.x + r.w)) - x
      const bh = Math.max(...all.map((r) => r.y + r.h)) - y
      const crowd = near.filter((d) => d < 4.5).length
      // Close together, with some rock between, and wide like the map.
      const score =
        (-bw * bh * 4) / (size.w * size.h) -
        Math.abs(Math.log(bw / bh / (size.w / size.h))) * 0.4 +
        Math.min(3, crowd) * 0.12 +
        rng.next() * 0.45
      if (!best || score > best.score) best = { box, score }
    }
    if (!best) return
    const own = rng.fork(`blob ${i}`)
    const outline = blobPoints(best.box, own.range(0.16, 0.27), (...keys) => {
      return own.fork(keys.join("/")).next()
    })
    chambers.push({ box: best.box, outline, choice, gates: [] })
  })
  return chambers
}

/** Moves the chambers to a map just large enough for them. */
function crop(chambers: Chamber[]): { w: number; h: number } {
  const all = rectOf(chambers.flatMap((c) => c.outline))
  const d = { x: MARGIN - all.x, y: MARGIN - all.y }
  for (const c of chambers) {
    c.outline = c.outline.map((p) => ({ x: p.x + d.x, y: p.y + d.y }))
    c.box = { ...c.box, x: c.box.x + d.x, y: c.box.y + d.y }
  }
  return { w: Math.ceil(all.w + 2 * MARGIN), h: Math.ceil(all.h + 2 * MARGIN) }
}

/** Pairs of chambers to join: all of them, by the shortest ways, and some more. */
function links(chambers: Chamber[], loops: number, rng: Rng): [number, number][] {
  const n = chambers.length
  const d = (a: number, b: number) => {
    const [p, q] = [middle(chambers[a].box), middle(chambers[b].box)]
    return Math.hypot(p.x - q.x, p.y - q.y)
  }
  const out: [number, number][] = []
  const joined = new Set([0])
  while (joined.size < n) {
    let best: [number, number] | null = null
    for (const a of joined)
      for (let b = 0; b < n; b++)
        if (!joined.has(b) && (!best || d(a, b) < d(...best))) best = [a, b]
    if (!best) break
    out.push(best)
    joined.add(best[1])
  }
  for (let a = 0; a < n; a++) {
    for (let b = a + 1; b < n; b++) {
      const known = out.some(([p, q]) => (p === a && q === b) || (p === b && q === a))
      const between = chambers.some(
        (_, k) => k !== a && k !== b && d(a, k) + d(k, b) < d(a, b) * 1.18,
      )
      if (!known && !between && d(a, b) < 19 && rng.chance(loops)) out.push([a, b])
    }
  }
  return out
}

/** Where a line from inside an outline leaves it. */
function gateOf(outline: readonly Vec2[], line: readonly Vec2[]): Vec2 | null {
  for (const p of line) if (distanceTo(p, outline, true) < 0.45) return p
  return null
}

const ENTRANCES: Record<string, number> = { none: 0, one: 1, two: 2, three: 3, four: 4, six: 6 }

interface Exit {
  ch: Chamber
  to: Vec2
}

/** Ways out of the map: by the shortest tunnels, far from each other and through no other chamber. */
function exits(chambers: Chamber[], size: { w: number; h: number }, count: number): Exit[] {
  const every = chambers.flatMap((ch, i) => {
    const m = middle(ch.box)
    const { x, y, w, h } = ch.box
    return [
      { d: x, to: { x: -3, y: m.y } },
      { d: size.w - x - w, to: { x: size.w + 3, y: m.y } },
      { d: y, to: { x: m.x, y: -3 } },
      { d: size.h - y - h, to: { x: m.x, y: size.h + 3 } },
    ].map((e) => {
      const crossed = chambers.some((o) => o !== ch && distanceTo(middle(o.box), [m, e.to]) < 4)
      // The lair is the last place to come in by.
      return { ch, to: e.to, cost: e.d + (crossed ? 40 : 0) + (i === 0 ? 25 : 0) }
    })
  })
  const out: Exit[] = []
  while (out.length < count) {
    const cost = (e: (typeof every)[number]) => {
      const near = Math.min(...out.map((p) => Math.hypot(p.to.x - e.to.x, p.to.y - e.to.y)), 1e3)
      return e.cost + (near < 5 ? 1e3 : 0) - Math.min(near, size.w * 0.6) * 0.8
    }
    const best = every.reduce((a, b) => (cost(b) < cost(a) ? b : a))
    // No edge left with room for another.
    if (cost(best) > 500) break
    out.push(best)
  }
  return out
}

export function makeCavern(o: Resolved, kit: GeneratorKit, rng: Rng): MapDraft {
  const theme = CAVERN_THEMES[o.picks.theme] ?? CAVERN_THEMES.natural
  const usual = SIZES[o.picks.size] ?? SIZES.medium
  let size = o.custom ? { w: o.custom.width, h: o.custom.height } : usual
  const count = o.custom
    ? Math.max(3, Math.round((size.w * size.h) / 235))
    : rng.int(usual.chambers[0], usual.chambers[1])
  // Room to spare, where the map is cut to fit after: all of them find a place.
  const room = o.custom ? size : { w: size.w * 1.3, h: size.h * 1.3 }
  const chambers = placeChambers(o, theme, count, room, kit, rng.fork("chambers"))
  if (!o.custom) size = crop(chambers)
  const c = new Canvas(size.w, size.h, rng, kit, LEVEL)
  const strokes = chambers.flatMap((ch) => digOut(ch.outline))
  const tunnels: { line: Vec2[]; radius: number }[] = []
  const dice = rng.fork("tunnels")
  const loops = { none: 0, some: 0.3, many: 0.9 }[o.picks.loops] ?? 0.3
  const dig = (a: Vec2, b: Vec2, ends: Chamber[], radius: number) => {
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1
    const n = { x: -(b.y - a.y) / len, y: (b.x - a.x) / len }
    const bend = Math.min(3, len * 0.2)
    const via = [0.35, 0.65].map((t, i) => {
      const off = dice.range(0.3, 1) * bend * (i === 0 ? 1 : -1) * (dice.chance(0.5) ? 1 : -1)
      return { x: a.x + (b.x - a.x) * t + n.x * off, y: a.y + (b.y - a.y) * t + n.y * off }
    })
    const line = curve([a, ...via, b], 14)
    tunnels.push({ line, radius })
    for (const ch of ends) {
      const from = ch === ends[0] ? line : [...line].reverse()
      const at = gateOf(ch.outline, from)
      if (at) ch.gates.push({ at, width: radius * 2 })
    }
  }
  for (const [a, b] of links(chambers, loops, dice)) {
    dig(
      middle(chambers[a].box),
      middle(chambers[b].box),
      [chambers[a], chambers[b]],
      dice.range(0.95, 1.4),
    )
  }
  for (const way of exits(chambers, size, ENTRANCES[o.picks.entrances] ?? 1))
    dig(middle(way.ch.box), way.to, [way.ch], dice.range(1.2, 1.5))
  // Tunnels are never as wide twice, and their walls bulge.
  for (const t of tunnels) {
    strokes.push({ points: t.line, radius: t.radius * 0.8 })
    for (let i = 1; i < t.line.length; i += 2) {
      const off = t.radius * 0.35
      const p = t.line[i]
      strokes.push({
        points: [{ x: p.x + dice.range(-off, off), y: p.y + dice.range(-off, off) }],
        radius: t.radius * dice.range(0.7, 1.3),
      })
    }
  }
  // So do the chambers', with a nook here and there.
  for (const ch of chambers) {
    for (const p of ch.outline) {
      if (!dice.chance(0.3)) continue
      const m = middle(ch.box)
      const k = dice.range(0.02, 0.14)
      strokes.push({
        points: [{ x: p.x + (m.x - p.x) * k, y: p.y + (m.y - p.y) * k }],
        radius: dice.range(0.6, 1.15),
      })
    }
  }
  const dug = clearSlivers(strokes, size)
  c.cave(strokes, theme.style, theme.ground, theme.wall)

  const inside = (x: number, y: number) => dug[cellAt(size, x, y)] === 1
  const walls = distanceField(size.w, size.h, (x, y) => !inside(x, y))
  const rock = distanceField(size.w, size.h, inside)
  const rough = c.noise("rock", 5)
  c.paint(theme.rock.far, 1)
  c.paint(theme.rock.near, (x, y) => 1 - smooth(0.6, 2.6, rock(x, y) + (rough(x, y) - 0.5) * 2.2))

  const water = { none: 0, some: 0.5, lots: 1 }[o.picks.water] ?? 0.5
  const fill = rng.fork("fill")
  for (const ch of chambers) {
    for (const g of ch.gates) c.take({ x: g.at.x, y: g.at.y, w: 2.2, h: 2.2, rot: 0 })
    if (ch.choice) {
      c.room(ch.choice.id, insetPolygon(ch.outline, 0.35), {
        seed: fill.int(1, 99999),
        props: ch.choice.props ? fill.pick(ch.choice.props) : undefined,
        openings: ch.gates.map((g) => ({ ...g, clear: 1.6 })),
        wall: false,
        floor: false,
        dim: GLARING.test(ch.choice.id) ? 0.55 : 0.8,
      })
      c.takePolygon(ch.outline)
    } else if (fill.chance(water)) pool(c, ch, theme, fill)
  }
  dress(c, theme, walls, tunnels, fill)
  const light = o.picks.light
  const ambient = light === "bright" ? "#ffffff" : light === "dark" ? "#62606e" : theme.ambient
  return { canvas: c, ambient }
}

/** Chambers full of small lights. */
const GLARING = /crystal|mushroom|dragon/

const FINE = 4
const cellAt = (size: { w: number; h: number }, x: number, y: number) =>
  Math.min(size.h * FINE - 1, Math.max(0, Math.floor(y * FINE))) * size.w * FINE +
  Math.min(size.w * FINE - 1, Math.max(0, Math.floor(x * FINE)))

/**
 * What the strokes dig, as a fine grid of ones. Crumbs of rock left between
 * them, too small to be a pillar, are dug out too (which adds strokes).
 */
function clearSlivers(
  strokes: { points: Vec2[]; radius: number }[],
  size: { w: number; h: number },
): Uint8Array {
  const [w, h] = [size.w * FINE, size.h * FINE]
  const dug = new Uint8Array(w * h)
  for (const s of strokes) {
    s.points.forEach((a, k) => {
      const b = s.points[Math.min(k + 1, s.points.length - 1)]
      const r = s.radius
      const span = (p: number, q: number, most: number): [number, number] => [
        Math.max(0, Math.floor((Math.min(p, q) - r) * FINE)),
        Math.min(most - 1, Math.ceil((Math.max(p, q) + r) * FINE)),
      ]
      const [x0, x1] = span(a.x, b.x, w)
      const [y0, y1] = span(a.y, b.y, h)
      for (let j = y0; j <= y1; j++)
        for (let i = x0; i <= x1; i++)
          if (distanceTo({ x: (i + 0.5) / FINE, y: (j + 0.5) / FINE }, [a, b]) < r)
            dug[j * w + i] = 1
    })
  }
  const seen = new Uint8Array(dug)
  for (let start = 0; start < seen.length; start++) {
    if (seen[start]) continue
    const cells = [start]
    seen[start] = 1
    for (let k = 0; k < cells.length; k++) {
      const [i, j] = [cells[k] % w, Math.floor(cells[k] / w)]
      for (const [x, y] of [
        [i + 1, j],
        [i - 1, j],
        [i, j + 1],
        [i, j - 1],
      ]) {
        if (x < 0 || y < 0 || x >= w || y >= h || seen[y * w + x]) continue
        seen[y * w + x] = 1
        cells.push(y * w + x)
      }
    }
    if (cells.length > 4 * FINE * FINE) continue
    for (const at of cells) {
      dug[at] = 1
      const p = { x: ((at % w) + 0.5) / FINE, y: (Math.floor(at / w) + 0.5) / FINE }
      strokes.push({ points: [p], radius: 0.4 })
    }
  }
  return dug
}

/** A pool that takes one side of the chamber, along its wall. */
function pool(c: Canvas, ch: Chamber, theme: CavernTheme, rng: Rng): void {
  const { box } = ch
  const m = middle(box)
  // Against the wall furthest from any tunnel.
  const wall = [...ch.outline].sort((a, b) => {
    const from = (p: Vec2) =>
      Math.min(...ch.gates.map((g) => Math.hypot(p.x - g.at.x, p.y - g.at.y)))
    return from(b) - from(a)
  })[0]
  const at = { x: wall.x + (m.x - wall.x) * 0.12, y: wall.y + (m.y - wall.y) * 0.12 }
  const k = rng.range(0.55, 0.68)
  const outline = ch.outline.map((p) => ({
    x: at.x + (p.x - at.x) * k + rng.range(-0.12, 0.12),
    y: at.y + (p.y - at.y) * k + rng.range(-0.12, 0.12),
  }))
  const shore = curve([...outline, outline[0]], 5)
  const center = middle(rectOf(outline))
  // Damp rock around it.
  c.path(shore, "Soft Shadow", 1.7, { layer: LAYERS.ground - 20, smooth: 0 })
  c.water(shore, { ...theme.pool, blend: 1.6 })
  c.takePolygon(outline, 0.1)
  for (const p of shore) {
    if (!rng.chance(0.26)) continue
    const look = { rot: rng.range(0, 360), scale: rng.range(0.4, 1), layer: LAYERS.mid }
    c.object(rng.pick(STONES.slice(3)), p, look)
  }
  const lava = theme.pool.deep.startsWith("#d")
  c.light(center, {
    range: Math.max(box.w, box.h) * (lava ? 0.75 : 0.5),
    intensity: lava ? 0.75 : 0.45,
    color: lava ? "#ff7a35" : theme.glow.color,
  })
}

/** Rocks by the walls, things on the floor and what lights the place. */
function dress(
  c: Canvas,
  theme: CavernTheme,
  walls: (x: number, y: number) => number,
  tunnels: { line: Vec2[]; radius: number }[],
  rng: Rng,
): void {
  // Darker the closer to the rock, so the middle of each chamber stands out.
  for (let i = 0; i < c.width * c.height * 0.22; i++) {
    const at = { x: rng.range(0, c.width), y: rng.range(0, c.height) }
    const off = walls(at.x, at.y)
    if (off < 0.05 || off > 0.9) continue
    c.object(rng.pick(SHADES), at, {
      rot: rng.range(0, 360),
      scale: rng.range(0.35, 0.6),
      layer: LAYERS.ground,
      shadow: false,
    })
  }
  const lit: Vec2[] = []
  const middleOf = (p: Vec2) => tunnels.some((t) => distanceTo(p, t.line) < 0.7)
  const tries = c.width * c.height * 2
  for (let i = 0; i < tries; i++) {
    const at = { x: rng.range(0.5, c.width - 0.5), y: rng.range(0.5, c.height - 0.5) }
    const off = walls(at.x, at.y)
    if (off < 0.4 || off > 1.25 || middleOf(at)) continue
    if (rng.chance(0.55)) {
      const scale = rng.range(0.7, 1.15)
      c.stand(rng.pick(theme.growth), at, { rot: rng.range(0, 360), scale }, 0.08)
    } else if (!lit.some((p) => Math.hypot(p.x - at.x, p.y - at.y) < 6.5)) {
      if (!c.stand(rng.pick(theme.glow.items), at, { rot: rng.range(0, 360) }, 0.05)) continue
      c.light(at, { range: 4.2, intensity: 0.6, color: theme.glow.color })
      lit.push(at)
    }
  }
  // Slabs that came off the rock, of its own color.
  for (let i = 0; i < c.width * c.height * 0.04; i++) {
    const at = { x: rng.range(1, c.width - 1), y: rng.range(1, c.height - 1) }
    if (walls(at.x, at.y) < 1.3) continue
    const look = {
      rot: rng.range(0, 360),
      scale: rng.range(0.4, 0.75),
      color: theme.wall,
      layer: LAYERS.ground + 5,
      shadow: false,
    }
    c.stand(rng.pick(SLABS), at, look, -0.2)
  }
  for (let i = 0; i < tries * 0.4; i++) {
    const at = { x: rng.range(0.5, c.width - 0.5), y: rng.range(0.5, c.height - 0.5) }
    if (walls(at.x, at.y) < 0.6 || !rng.chance(0.28)) continue
    c.stand(
      rng.pick(theme.litter),
      at,
      { rot: rng.range(0, 360), scale: rng.range(0.8, 1.05), layer: LAYERS.low },
      0.5,
    )
  }
}
