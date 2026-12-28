import { type Vec2 } from "../map/model/types"
import { blobPoints } from "../rooms/shapes"
import { Canvas, curve, distanceTo, smooth, type GeneratorKit } from "./canvas"
import { LEVEL, type MapDraft } from "./dungeon"
import { distanceField } from "./field"
import { awayFrom, known, settle, type Lot, type Plot } from "./lots"
import { type Resolved } from "./options"
import { BIOMES, cliff, grow, inOutline, layGround, type Biome } from "./outdoors"
import { type Rng } from "./rng"

/** Islands adrift over nothing, with bridges from one to the next. */

interface Realm {
  biome: Biome
  void: string
  haze: string
  /** What goes by in the dark. */
  drift: string[]
  glow: string
  bridge: string
  /** The first is for the largest island. */
  places: Plot[]
  ambient: string
}

const STARRY = "Shadow Ground"
export const REALMS: Record<string, Realm> = {
  astral: {
    biome: {
      ...BIOMES.fey,
      ground: "Crystal Ground",
      patches: [
        ["Blue-Green Grass", 6, 0.5, 0.85],
        ["Amethyst Bed", 4, 0.2, 0.7],
      ],
      woods: 0.3,
      crag: "#8d88b0",
    },
    void: STARRY,
    haze: "Amethyst Bed",
    drift: ["Magic and Alchemy/Purple Crystals", "Magic and Alchemy/Blue Crystals"],
    glow: "#a68cff",
    bridge: "Rope Bridge",
    places: [
      { id: "portal-chamber", props: [{ variant: "purple" }, { variant: "blue" }] },
      { id: "observatory" },
      { id: "scrying-pool" },
      { id: "wizard-lab", props: [{ variant: "violet" }] },
      { id: "stone-circle", props: [{ variant: "fey", trees: false }] },
      { id: "ruins", props: [{ variant: "forest" }] },
    ],
    ambient: "#b3aedb",
  },
  verdant: {
    biome: BIOMES.forest,
    void: STARRY,
    haze: "Slate Shards",
    drift: ["Essentials/Rock", "Variants/Boulder (Small)"],
    glow: "#9fe0b0",
    bridge: "Old Rope Bridge",
    places: [
      { id: "ruins", props: [{ variant: "forest" }] },
      { id: "forest-shrine", props: [{ variant: "green", trees: 0 }] },
      { id: "cottage", props: [{ variant: "log", roof: false }] },
      { id: "stone-circle", props: [{ variant: "druid", trees: false }] },
      { id: "clearing", props: [{ variant: "summer", density: 25 }] },
      { id: "meditation-garden" },
    ],
    ambient: "#f2f0ff",
  },
  ember: {
    biome: BIOMES.volcanic,
    void: "Glowing Lava Crust",
    haze: "Lava Crust",
    drift: ["Cave and Ruins/Red Crystal Formation", "Essentials/Rock"],
    glow: "#ff7a35",
    bridge: "Plank Bridge",
    places: [
      { id: "ritual-chamber", props: [{ variant: "blood", cultists: 4 }] },
      { id: "fire-temple" },
      { id: "ancient-forge" },
      { id: "ruins", props: [{ variant: "desert" }] },
      { id: "necromancer-lair", props: [{ variant: "blood" }] },
      { id: "battlefield" },
    ],
    ambient: "#e6b8a0",
  },
  frozen: {
    biome: BIOMES.snow,
    void: STARRY,
    haze: "Slate Shards",
    drift: ["Magic and Alchemy/Blue Crystals", "Essentials/Rock"],
    glow: "#9fd4ff",
    bridge: "Rope Bridge",
    places: [
      { id: "stone-circle", props: [{ variant: "snow", trees: false }] },
      { id: "ruins", props: [{ variant: "snow" }] },
      { id: "snow-camp" },
      { id: "observatory", props: [{ variant: "night" }] },
      { id: "igloo" },
      { id: "forest-shrine", props: [{ variant: "snow", trees: 0 }] },
    ],
    ambient: "#cfdcf5",
  },
}

/** Larger than land: a good part of it is nothing. */
const SIZES: Record<string, { w: number; h: number }> = {
  small: { w: 42, h: 30 },
  medium: { w: 56, h: 40 },
  large: { w: 72, h: 52 },
  huge: { w: 94, h: 68 },
}

interface Island {
  at: Vec2
  r: number
  outline: Vec2[]
}

export function makeIslands(o: Resolved, kit: GeneratorKit, rng: Rng): MapDraft {
  const { picks } = o
  const t = REALMS[picks.theme] ?? REALMS.astral
  const b = t.biome
  const usual = SIZES[picks.size] ?? SIZES.medium
  const { w, h } = o.custom ? { w: o.custom.width, h: o.custom.height } : usual
  const c = new Canvas(w, h, rng, kit, LEVEL)
  const dice = rng.fork("layout")
  const all = scatter(w, h, dice)
  const land = (x: number, y: number) => all.some((i) => inOutline(i.outline, x, y))
  const off = distanceField(w, h, land)
  const deep = distanceField(w, h, (x, y) => !land(x, y))

  layGround(c, b)
  c.paint(b.shore, (x, y) => (1 - smooth(0.5, 1.6, deep(x, y))) * 0.8)
  c.paint(t.void, (x, y) => smooth(0, 0.35, off(x, y)))
  const haze = c.noise("haze", 9)
  c.paint(t.haze, (x, y) => (off(x, y) > 1 ? smooth(0.5, 0.75, haze(x, y)) * 0.55 : 0))
  if (b.hot) for (const i of all) c.light(i.at, { range: i.r + 4, intensity: 0.3, color: t.glow })

  const links = connect(all, picks.links === "many" ? 0.5 : 0.2, dice)
  const spans = links.map(([p, q]) => span(p, q, dice))
  for (const line of spans) c.takeLine(line, 1.8)

  const lots: Lot[] = []
  const plots = known(c, t.places)
  const order = [...plots.slice(0, 1), ...dice.shuffle(plots.slice(1))]
  all.forEach((island, i) => {
    const plot = order[i % Math.max(1, order.length)]
    const size = plot && c.recipeSize(plot.id)
    if (!plot || !size || island.r < 4.6) return
    // The largest it fits in the middle of the island.
    const most = Math.min(1.15, (island.r * 1.62) / Math.hypot(size.w, size.h))
    for (const k of [most, most * 0.85, most * 0.72]) {
      if (Math.min(size.w, size.h) * k < 3.8) return
      const lot = settle(c, plot, island.at, dice, { w: size.w * k, h: size.h * k, pad: 0.1 })
      if (!lot) continue
      lots.push(lot)
      return
    }
  })
  for (const { outline } of all) rim(c, b, outline, spans, dice)
  for (const line of spans) c.path(line, t.bridge, 1.7, { layer: 150, smooth: 1, shadow: true })

  // Glows far below, between the islands.
  for (let i = 0; i < (w * h) / 90; i++) {
    const at = { x: dice.range(0, w), y: dice.range(0, h) }
    if (off(at.x, at.y) > 1.5)
      c.light(at, { range: dice.range(5, 9), intensity: 0.3, color: t.glow, shadow: false })
  }
  for (let i = 0; i < w * h * 0.03; i++) {
    const at = { x: dice.range(1, w - 1), y: dice.range(1, h - 1) }
    if (off(at.x, at.y) < 2.4 || !dice.chance(0.6)) continue
    const lit = dice.chance(0.4)
    const name = lit ? t.drift[0] : dice.pick(t.drift)
    const look = { rot: dice.range(0, 360), scale: dice.range(0.5, 1), layer: 10 }
    if (c.stand(name, at, look, 0.8) && lit)
      c.light(at, { range: 3.4, intensity: 0.45, color: t.glow, shadow: false })
  }
  for (let x = 0; x < w; x++)
    for (let y = 0; y < h; y++) if (off(x + 0.5, y + 0.5) > 0) c.takeRect(x, y, 1, 1)
  grow(c, b, {
    where: (x, y) => Math.min(awayFrom(lots, 0.3, 1.6)(x, y), smooth(0.6, 1.8, deep(x, y))),
  })
  return { canvas: c, ambient: t.ambient }
}

/** One large island near the middle, and smaller ones wherever they fit. */
function scatter(w: number, h: number, rng: Rng): Island[] {
  const least = Math.min(w, h)
  const make = (at: Vec2, r: number, n: number): Island => ({
    at,
    r,
    outline: blobPoints(
      { x: at.x - r, y: at.y - r * 0.9, w: 2 * r, h: 1.8 * r },
      0.13,
      (...keys) => rng.fork(`${n}/${keys.join("/")}`).next(),
      40,
    ),
  })
  const first = Math.min(11.5, least * 0.27)
  const all = [make({ x: w * rng.range(0.42, 0.58), y: h * rng.range(0.44, 0.56) }, first, 0)]
  for (let i = 0; i < 700; i++) {
    const r = Math.min(rng.range(5.2, 8.5), least * 0.2) * (i > 450 ? 0.62 : 1)
    const at = { x: rng.range(r + 1.4, w - r - 1.4), y: rng.range(r + 1.4, h - r - 1.4) }
    if (all.every((p) => Math.hypot(p.at.x - at.x, p.at.y - at.y) > p.r + r + 3.2))
      all.push(make(at, r, all.length))
  }
  return all
}

/** Every island joined to the nearest of those already joined, and a few more bridges. */
function connect(all: Island[], extra: number, rng: Rng): [Island, Island][] {
  const far = (p: Island, q: Island) => Math.hypot(p.at.x - q.at.x, p.at.y - q.at.y) - p.r - q.r
  const pairs = all
    .flatMap((p, i) => all.slice(i + 1).map((q): [Island, Island] => [p, q]))
    .sort((a, z) => far(...a) - far(...z))
  const clear = ([p, q]: [Island, Island]) =>
    all.every((i) => i === p || i === q || distanceTo(i.at, [p.at, q.at]) > i.r + 1)
  const group = new Map(all.map((island, i) => [island, i]))
  const links: [Island, Island][] = []
  const crosses = ([p, q]: [Island, Island]) =>
    links.some(([a, z]) => a !== p && a !== q && z !== p && z !== q && cut(p.at, q.at, a.at, z.at))
  for (const pair of pairs) {
    const [g, k] = pair.map((i) => group.get(i))
    const apart = g !== k
    if (!clear(pair) || crosses(pair)) continue
    if (!apart && !(far(...pair) < 8 && rng.chance(extra))) continue
    links.push(pair)
    if (!apart || g === undefined) continue
    for (const [island, of] of group) if (of === k) group.set(island, g)
  }
  return links
}

function cut(a: Vec2, b: Vec2, p: Vec2, q: Vec2): boolean {
  const side = (u: Vec2, v: Vec2, t: Vec2) =>
    Math.sign((v.x - u.x) * (t.y - u.y) - (v.y - u.y) * (t.x - u.x))
  return side(a, b, p) !== side(a, b, q) && side(p, q, a) !== side(p, q, b)
}

/** From one shore to the other, sagging a little to a side. */
function span(p: Island, q: Island, rng: Rng): Vec2[] {
  const d = { x: q.at.x - p.at.x, y: q.at.y - p.at.y }
  const len = Math.hypot(d.x, d.y)
  const u = { x: d.x / len, y: d.y / len }
  const shore = (i: Island, s: number) => {
    let k = 0
    while (k < i.r * 1.6 && inOutline(i.outline, i.at.x + u.x * k * s, i.at.y + u.y * k * s))
      k += 0.2
    return { x: i.at.x + u.x * s * (k - 1.1), y: i.at.y + u.y * s * (k - 1.1) }
  }
  const [a, z] = [shore(p, 1), shore(q, -1)]
  const sag = rng.range(-0.5, 0.5)
  const mid = { x: (a.x + z.x) / 2 - u.y * sag, y: (a.y + z.y) / 2 + u.x * sag }
  return curve([a, mid, z], 6)
}

/** Rock all around, but where the bridges come in. */
function rim(c: Canvas, b: Biome, outline: Vec2[], spans: Vec2[][], rng: Rng): void {
  // The other way around: the drop is on the outside.
  const line = [...outline].reverse()
  const open = (p: Vec2) => spans.every((s) => distanceTo(p, s) > 1.35)
  const start = line.findIndex((p) => !open(p))
  const from = Math.max(0, start)
  const loop = [...line.slice(from), ...line.slice(0, from), line[from]]
  let run: Vec2[] = []
  const flush = () => {
    if (run.length > 2) cliff(c, b, run, rng)
    run = []
  }
  for (const p of loop) {
    if (open(p)) run.push(p)
    else flush()
  }
  flush()
}
