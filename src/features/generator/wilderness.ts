import { type MapEntity, type Vec2 } from "../map/model/types"
import { type PropValues } from "../rooms/recipe"
import { Canvas, smooth, type GeneratorKit } from "./canvas"
import { LEVEL, type MapDraft } from "./dungeon"
import { type Resolved } from "./options"
import {
  ambientAt,
  BIOMES,
  bridge,
  cliff,
  crossing,
  grow,
  landSize,
  layGround,
  pond,
  river,
  roads,
  ruts,
  type Waters,
} from "./outdoors"
import { type Rng } from "./rng"

/** Wild places, and roads through them. */

const DENSITY: Record<string, number> = { open: 0.55, normal: 1, thick: 1.35 }

const season = (biome: string) =>
  biome === "snow" ? "winter" : biome === "autumn" ? "autumn" : "summer"

interface Place {
  id: string
  props?: (biome: string) => PropValues
  /** Its floor is a lawn, which only some places have. */
  lawn?: boolean
  /** The lands it suits; any, if not said. */
  suits?: (biome: string) => boolean
}

/** Where nothing green grows, and what a place would bring of it. */
const BARREN = ["desert", "volcanic"]
const GREENERY = /bush|flower|clover|grass|fern|moss|shrub/i
const green = (biome: string) => !BARREN.includes(biome)
const wooded = (biome: string) => green(biome) && biome !== "snow"

const ruinsFor = (biome: string) =>
  biome === "desert" || biome === "volcanic" ? "desert" : biome === "snow" ? "snow" : "forest"

/** What may be found out there: recipes with no walls around them. */
export const PLACES: Record<string, Place[]> = {
  clearing: [
    { id: "clearing", props: (b) => ({ variant: season(b), density: 25 }), suits: green },
    {
      id: "giant-tree",
      props: (b) => ({ variant: b === "autumn" ? "autumn" : "green", forest: 0 }),
      suits: wooded,
    },
    {
      id: "quarry",
      props: (b) => ({ variant: b === "desert" ? "sandstone" : "granite" }),
      suits: (b) => !green(b),
    },
    { id: "giant-nest", props: () => ({ variant: "dragon" }), suits: (b) => !green(b) },
  ],
  camp: [
    { id: "camp", props: () => ({ trees: false }) },
    { id: "war-camp", props: () => ({ palisade: true }) },
  ],
  ruins: [{ id: "ruins", props: (b) => ({ variant: ruinsFor(b) }) }],
  stones: [
    {
      id: "stone-circle",
      props: (b) => ({
        variant: b === "snow" ? "snow" : b === "fey" ? "fey" : "druid",
        trees: false,
      }),
    },
  ],
  shrine: [
    {
      id: "forest-shrine",
      props: (b) => ({
        variant: b === "snow" ? "snow" : b === "autumn" ? "autumn" : "green",
        trees: 0,
      }),
    },
  ],
  graveyard: [
    {
      id: "graveyard",
      props: (b) => ({ variant: b === "autumn" ? "autumn" : "haunted" }),
      lawn: true,
    },
  ],
  battlefield: [{ id: "battlefield" }],
}

/** How large a place comes: near its usual size, and never most of the map. */
function placeSize(c: Canvas, place: Place | undefined, rng: Rng) {
  const size = place && c.recipeSize(place.id)
  if (!size) return null
  const k = Math.min(rng.range(1.1, 1.4), (c.width * 0.42) / size.w, (c.height * 0.5) / size.h)
  return { w: Math.round(size.w * k), h: Math.round(size.h * k) }
}

/** Places where people have worn the grass off. */
const TRODDEN = new Set(["battlefield", "camp", "war-camp"])

/** Puts a place down, and says how far (0 to 1) from it things may grow. */
/** Bare ground that fades into what's around, instead of the patch with an edge a place comes with. */
export function tread(
  c: Canvas,
  put: MapEntity,
  at: Vec2,
  box: { w: number; h: number },
  texture: string,
): void {
  put.children = put.children?.filter((e) => e.toolId !== "pattern")
  const rough = c.noise("trodden", 1.8)
  const wide = c.noise("trodden shape", 5)
  c.paint(texture, (x, y) => {
    const r = Math.hypot((x - at.x) / (box.w / 2), (y - at.y) / (box.h / 2))
    return 1 - smooth(0.72, 1.08, r + (rough(x, y) - 0.5) * 0.3 + (wide(x, y) - 0.5) * 0.35)
  })
}

export function putPlace(
  c: Canvas,
  place: Place | undefined,
  at: Vec2,
  biome: string,
  rng: Rng,
  box: { w: number; h: number } | null,
): (x: number, y: number) => number {
  if (!place || !box) return () => 1
  const put = c.building(place.id, at, box, {
    seed: rng.int(1, 99999),
    props: place.props?.(biome),
    floor: place.lawn && (BARREN.includes(biome) || biome === "snow") ? false : undefined,
  })
  if (put && BARREN.includes(biome))
    put.children = put.children?.filter((e) => !GREENERY.test(String(e.params.asset)))
  if (put && TRODDEN.has(place.id)) {
    const land = BIOMES[biome] ?? BIOMES.forest
    tread(c, put, at, box, land.hot ? land.floor : land.road)
  }
  c.takeRect(at.x - box.w / 2, at.y - box.h / 2, box.w, box.h)
  return (x, y) => {
    const d = Math.hypot(
      Math.max(0, Math.abs(x - at.x) - box.w / 2),
      Math.max(0, Math.abs(y - at.y) - box.h / 2),
    )
    return smooth(0.6, 3.2, d)
  }
}

export function makeWilderness(o: Resolved, kit: GeneratorKit, rng: Rng): MapDraft {
  const { picks } = o
  const b = BIOMES[picks.biome] ?? BIOMES.forest
  const { w, h } = landSize(o, rng.fork("size"))
  const c = new Canvas(w, h, rng, kit, LEVEL)
  layGround(c, b)
  const dice = rng.fork("layout")
  const places = PLACES[picks.place]?.filter(
    (p) => c.recipeSize(p.id) && (p.suits?.(picks.biome) ?? true),
  )
  const place = places?.length ? dice.pick(places) : undefined
  const box = placeSize(c, place, dice)
  const wet = picks.water !== "none"
  const lean = dice.chance(0.5) ? 1 : -1
  const spot = places
    ? {
        x: w / 2 + lean * w * (wet ? dice.range(0.15, 0.19) : dice.range(0.04, 0.12)),
        y: h * dice.range(0.46, 0.54),
      }
    : { x: w * dice.range(0.35, 0.65), y: h * dice.range(0.4, 0.6) }

  // Past the place, below it.
  const under = box ? spot.y + box.h / 2 + 1.8 : spot.y
  const reach = box ? box.w / 2 + 1 : 0
  const past = [
    { x: spot.x + lean * reach, y: under },
    { x: spot.x - lean * reach, y: under + dice.range(0, 0.8) },
  ]
  const crosses = picks.water === "river"
  const trail = crossing(
    { x: lean > 0 ? w + 2 : -2, y: Math.max(under - 3, h * dice.range(0.4, 0.8)) },
    crosses
      ? { x: lean > 0 ? -2 : w + 2, y: h * dice.range(0.4, 0.75) }
      : { x: spot.x - lean * (reach + 2), y: h + 2 },
    box ? 0.7 : 1.6,
    dice,
    box ? (crosses ? past : [past[0], { x: spot.x, y: under + 0.4 }]) : [spot],
  )

  let waters: Waters | null = null
  let stream: Vec2[] | null = null
  if (picks.water === "river") {
    // Along the side the place isn't on.
    const x = spot.x - lean * Math.max((box?.w ?? 0) / 2 + 5.5, Math.min(w * 0.34, 13))
    stream = crossing(
      { x: x - lean * dice.range(0, 3), y: -3 },
      { x: x - lean * dice.range(0, 3), y: h + 3 },
      1.6,
      dice,
    )
    waters = river(c, b, stream, dice.range(2.6, 3.8), [trail])
  } else if (picks.water === "pond") {
    const pw = Math.min(11, w * dice.range(0.2, 0.28))
    const ph = pw * dice.range(0.6, 0.85)
    const off = Math.max((box?.w ?? 0) / 2 + pw / 2 + 2.4, Math.min(w * 0.33, 14))
    const x = spot.x - lean * off - pw / 2
    waters = pond(
      c,
      b,
      {
        x: Math.min(w - pw - 1.5, Math.max(1.5, x)),
        y: h * dice.range(0.3, 0.6) - ph / 2,
        w: pw,
        h: ph,
      },
      dice,
    )
  }

  roads(c, b, [{ line: trail, width: 1.5 }])
  if (stream) crossRiver(c, trail, stream, 5.6, 1.9)

  if (picks.cliffs === "yes") {
    const y = spot.y > h / 2 ? 0.12 : 0.86
    const line = crossing(
      { x: -2, y: h * (y + dice.range(-0.04, 0.04)) },
      { x: w + 2, y: h * (y + dice.range(-0.04, 0.04)) },
      1.6,
      dice,
    )
    // Broken where the trail and the water go through.
    let run: Vec2[] = []
    const flush = () => {
      if (run.length > 5) cliff(c, b, run, dice)
      run = []
    }
    for (const p of line) {
      const blocked =
        trail.some((q) => Math.hypot(p.x - q.x, p.y - q.y) < 2.2) ||
        (waters !== null && waters.off(p.x, p.y) < 1.8)
      if (blocked) flush()
      else run.push(p)
    }
    flush()
  }
  const clear = putPlace(c, place, spot, picks.biome, dice, box)
  const glade = (x: number, y: number) =>
    places ? 1 : smooth(3, 8, Math.hypot((x - spot.x) * 0.8, y - spot.y))
  grow(c, b, {
    woods: DENSITY[picks.density],
    where: (x, y) => Math.min(clear(x, y), glade(x, y)),
  })
  return { canvas: c, ambient: ambientAt(picks.time, picks.biome === "snow") }
}

/** A bridge wherever a road goes over a river. */
export function crossRiver(
  c: Canvas,
  way: Vec2[],
  stream: Vec2[],
  length: number,
  width: number,
): Vec2 | null {
  let best: { p: Vec2; d: number } | null = null
  for (const p of way) {
    for (const q of stream) {
      const d = Math.hypot(p.x - q.x, p.y - q.y)
      if (!best || d < best.d) best = { p, d }
    }
  }
  if (!best || best.d > 1.5) return null
  bridge(c, way, best.p, length, width)
  return best.p
}

const RUTS: Record<string, string> = {
  desert: "Sandy Cart Track",
}

const TRAVELERS = [
  "Town/Covered Wagon",
  "SRD Mounts and Vehicles/Carriage",
  "SRD Mounts and Vehicles/Wagon",
]
/** What's left on the road after an ambush. */
const WRECKAGE = [
  "Essentials/Crate",
  "Essentials/Barrel",
  "Weapons and War/Arrows",
  "Cave and Ruins/Blood Splatter",
  "Cave and Ruins/Wood Debris",
  "Essentials/Sack",
  "Weapons and War/Longsword",
  "Weapons and War/Round Shield",
  "Cave and Ruins/Broken Wheel",
]
const ROADSIDE = [
  "Town/Broken Cart",
  "Nature/Fallen Log",
  "Town/Signpost",
  "SRD Mounts and Vehicles/Draft Horse",
  "Weapons and War/Cheval de Frise",
  "Cave and Ruins/Standing Torch",
]
export const ROAD_SPRITES = [TRAVELERS, WRECKAGE, ROADSIDE]
export const ROAD_PLACES = [
  { id: "camp" },
  { id: "forest-shrine" },
  { id: "ruins" },
  { id: "inn" },
  { id: "tavern" },
]

export function makeRoad(o: Resolved, kit: GeneratorKit, rng: Rng): MapDraft {
  const { picks } = o
  const b = BIOMES[picks.biome] ?? BIOMES.forest
  const { w, h } = landSize(o, rng.fork("size"))
  const c = new Canvas(w, h, rng, kit, LEVEL)
  layGround(c, b)
  const dice = rng.fork("layout")
  const event = picks.event
  const inn = event === "tavern"
  const beside = ["camp", "shrine", "ruins"].includes(event) || inn
  // The road runs lower when there's something above it.
  const y = h * (inn ? 0.74 : beside ? 0.7 : dice.range(0.44, 0.56))
  const sway = inn ? 0.5 : 2
  const width = dice.range(3.4, 4.2)
  const way = crossing(
    { x: -2, y: y + dice.range(-2, 2) },
    { x: w + 2, y: y + dice.range(-2, 2) },
    sway,
    dice,
    [{ x: w / 2, y }],
  )
  let stream: Vec2[] | null = null
  if (event === "bridge") {
    const x = w * dice.range(0.42, 0.58)
    stream = crossing(
      { x: x + dice.range(-5, 5), y: -3 },
      { x: x + dice.range(-5, 5), y: h + 3 },
      1.6,
      dice,
      [{ x, y }],
    )
    river(c, b, stream, 4.4, [way])
  }
  const ways = [{ line: way, width }]
  if (event === "crossroads") {
    const x = w * dice.range(0.4, 0.6)
    const other = crossing(
      { x: x + dice.range(-6, 6), y: -2 },
      { x: x + dice.range(-6, 6), y: h + 2 },
      1.8,
      dice,
      [{ x, y: at(way, x) }],
    )
    ways.push({ line: other, width: width * 0.85 })
  }
  const middle = w * dice.range(0.42, 0.58)
  const front = y - width / 2 - 2.2
  if (inn) {
    const door = [
      { x: middle, y: front },
      { x: middle, y },
    ]
    ways.push({ line: door, width: 2.4 })
  }
  roads(c, b, ways)
  // Snow covers them up.
  for (const v of b.cold ? [] : ways)
    if (v.line.length > 2) ruts(c, v.line, RUTS[picks.biome] ?? "Cart Track", stream)
  if (stream) crossRiver(c, way, stream, 7.2, width + 0.3)

  let clear: (x: number, y: number) => number = () => 1
  if (inn) {
    const id = dice.pick(["tavern", "inn"])
    const size = kit.recipe(id) ? (c.recipeSize(id) ?? { w: 14, h: 10 }) : { w: 14, h: 10 }
    const spot = { x: middle, y: front - size.h / 2 }
    const door = { x: middle, y: spot.y + size.h / 2 }
    c.building(id, spot, size, {
      seed: dice.int(1, 99999),
      props: { variant: dice.pick(["timber", "stone"]), roof: false },
    })
    c.takeRect(spot.x - size.w / 2 - 0.6, spot.y - size.h / 2 - 0.6, size.w + 1.2, size.h + 1.2)
    c.stand("Town/Signpost", { x: door.x + 2.6, y: door.y + 1.4 })
    c.stand("Town/Hitching Post", { x: door.x - 4.2, y: door.y + 1.2 })
    clear = (px, py) =>
      smooth(
        1,
        3.5,
        Math.hypot(
          Math.max(0, Math.abs(px - spot.x) - size.w / 2),
          Math.max(0, Math.abs(py - spot.y) - size.h / 2),
        ),
      )
  } else if (beside) {
    const place = (PLACES[event] ?? [])[0]
    const size = placeSize(c, place, dice) ?? { w: 10, h: 9 }
    clear = putPlace(
      c,
      place,
      { x: middle, y: y - width / 2 - 1.8 - size.h / 2 },
      picks.biome,
      dice,
      size,
    )
  }
  if (event === "ambush") ambush(c, way, width, dice)
  if (event === "crossroads") c.stand("Town/Signpost", nextTo(way, w * 0.62, width / 2 + 0.9))
  if (event === "none" || event === "bridge" || event === "crossroads") travelers(c, way, dice, w)
  grow(c, b, { woods: DENSITY[picks.density] * 1.05, where: clear })
  if (picks.time === "night" && event !== "ambush") {
    for (const x of [w * 0.2, w * 0.8]) {
      const p = nextTo(way, x, width / 2 + 0.7)
      c.object("Cave and Ruins/Standing Torch", p)
      c.light(p, { range: 5.5, intensity: 0.7, color: "#ffb668" })
    }
  }
  return { canvas: c, ambient: ambientAt(picks.time, picks.biome === "snow") }
}

const nearest = (line: Vec2[], x: number) => {
  let best = 0
  line.forEach((p, i) => {
    if (Math.abs(p.x - x) < Math.abs(line[best].x - x)) best = i
  })
  return best
}
const at = (line: Vec2[], x: number) => line[nearest(line, x)].y
const nextTo = (line: Vec2[], x: number, off: number): Vec2 => {
  const p = line[nearest(line, x)]
  return { x: p.x, y: p.y - off }
}
const heading = (line: Vec2[], x: number) => {
  const i = nearest(line, x)
  const [a, b] = [line[Math.max(0, i - 1)], line[Math.min(line.length - 1, i + 1)]]
  return (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI
}

function travelers(c: Canvas, way: Vec2[], rng: Rng, w: number): void {
  const x = w * (rng.chance(0.5) ? rng.range(0.16, 0.3) : rng.range(0.7, 0.84))
  const name = rng.pick(TRAVELERS)
  const rot = heading(way, x)
  const p = { x, y: at(way, x) }
  c.object(name, p, { rot, layer: LAYERS_ON_ROAD })
  const ahead = c.size(name).w / 2 + c.size("SRD Mounts and Vehicles/Draft Horse").h / 2 + 0.05
  const r = (rot * Math.PI) / 180
  c.object(
    "SRD Mounts and Vehicles/Draft Horse",
    { x: p.x + Math.cos(r) * ahead, y: p.y + Math.sin(r) * ahead },
    {
      rot: rot + 90,
      layer: LAYERS_ON_ROAD,
    },
  )
}

const LAYERS_ON_ROAD = 200

function ambush(c: Canvas, way: Vec2[], width: number, rng: Rng): void {
  const x = c.width * rng.range(0.44, 0.56)
  const y = at(way, x)
  const rot = heading(way, x)
  c.object("Cave and Ruins/Blood Splatter Large", { x: x + 2.6, y: y + 0.7 }, { shadow: false })
  c.object("Town/Broken Cart", { x, y }, { rot: rot + rng.range(24, 40), layer: LAYERS_ON_ROAD })
  c.take({ x, y, w: 0.1, h: 0.1, rot: 0 })
  const log = x + rng.range(6, 7.5)
  c.object(
    "Nature/Fallen Log",
    { x: log, y: at(way, log) },
    { rot: 78, scale: 1.5, layer: LAYERS_ON_ROAD },
  )
  // Still burning, so there's something to see at night.
  for (const off of [-3.4, 3.8]) {
    const p = nextTo(way, x + off, width / 2 + 0.4)
    c.object("Cave and Ruins/Standing Torch", p)
    c.light(p, { range: 7, intensity: 0.75, color: "#ffb668" })
  }
  const used = [{ x, y, r: 1.7 }]
  for (let i = 0; i < 60 && used.length < 14; i++) {
    const px = x + rng.range(-4.5, 5)
    const p = { x: px, y: at(way, px) + rng.range(-0.55, 0.55) * width, r: 0.75 }
    if (used.some((u) => Math.hypot(u.x - p.x, u.y - p.y) < u.r + 0.45)) continue
    c.object(WRECKAGE[(used.length - 1) % WRECKAGE.length], p, { rot: rng.range(0, 360) })
    used.push(p)
  }
}
