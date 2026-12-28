import { type Vec2 } from "../map/model/types"
import { type PropValues } from "../rooms/recipe"
import { Canvas, distanceTo, LAYERS, smooth, type GeneratorKit } from "./canvas"
import { LEVEL, type MapDraft } from "./dungeon"
import { type Resolved } from "./options"
import {
  ambientAt,
  crossing,
  grow,
  layGround,
  river,
  roads,
  type Way,
  type LandData,
} from "./outdoors"
import { type Rng } from "./rng"
import { seasonBiome } from "./tavern"
import { crossRiver } from "./wilderness"
import { dataOf } from "./data"

/** What the pack says about this kind of map. */
export interface VillageData {
  sizes: Record<string, { w: number; h: number }>
  houses: House[]
  trades: House[]
  fields: House[]
  props: string[]
  stalls: string[]
  things: Record<"well" | "lamp", string>
}

interface House {
  id: string
  size?: [number, number]
  props?: PropValues[]
  weight?: number
}

const turnTo = (d: Vec2) => (Math.atan2(-d.x, d.y) * 180) / Math.PI

export function makeVillage(o: Resolved, kit: GeneratorKit, rng: Rng): MapDraft {
  const data = dataOf<VillageData>(kit)
  const { picks } = o
  const b = seasonBiome(dataOf<LandData>(kit), picks.season)
  const usual = data.sizes[picks.size] ?? data.sizes.medium
  const { w, h } = o.custom ? { w: o.custom.width, h: o.custom.height } : usual
  const c = new Canvas(w, h, rng, kit, LEVEL)
  const dice = rng.fork("layout")
  layGround(c, b)
  const wet = picks.water === "river"
  const side = dice.chance(0.5) ? 1 : -1
  const hub = {
    x: w / 2 - (wet ? side * w * 0.1 : 0) + dice.range(-2, 2),
    y: h * dice.range(0.46, 0.54),
  }
  const main = crossing(
    { x: -3, y: hub.y + dice.range(-6, 6) },
    { x: w + 3, y: hub.y + dice.range(-6, 6) },
    1.6,
    dice,
    [hub],
  )
  const ways: Way[] = [{ line: main, width: 3.2 }]
  const up = crossing(hub, { x: hub.x + dice.range(-7, 7), y: -3 }, 1.4, dice)
  const down = crossing(hub, { x: hub.x + dice.range(-7, 7), y: h + 3 }, 1.4, dice)
  ways.push({ line: up, width: 2.6 }, { line: down, width: 2.6 })

  let stream: Vec2[] | null = null
  if (wet) {
    const x = hub.x + side * w * 0.3
    stream = crossing(
      { x: x + dice.range(-4, 4), y: -3 },
      { x: x + dice.range(-4, 4), y: h + 3 },
      2,
      dice,
    )
    river(c, b, stream, STREAM, [main])
  }
  // The square is a bulge of road where they all meet.
  const plaza = { w: 12, h: 9 }
  const square: Way = {
    line: [
      { x: hub.x - 3.2, y: hub.y },
      { x: hub.x + 3.2, y: hub.y },
    ],
    width: 9.5,
  }

  const paths: Way[] = []
  const lots: { at: Vec2; w: number; h: number; rot: number }[] = []
  c.takeRect(hub.x - plaza.w / 2 - 1, hub.y - plaza.h / 2 - 1, plaza.w + 2, plaza.h + 2)
  for (const way of ways) c.takeLine(way.line, way.width + 0.8)
  const known = (list: House[]) => list.filter((x) => c.recipeSize(x.id))
  const trades = dice.shuffle(known(data.trades))
  const homes = known(data.houses)
  const front = (x: House, line: Vec2[], i: number, s: number, set: number): boolean => {
    const size = c.recipeSize(x.id)
    if (!size) return false
    const k = dice.range(0.92, 1.12)
    const hw = Math.round((x.size?.[0] ?? size.w) * k)
    const hh = Math.round((x.size?.[1] ?? size.h) * k)
    const [p, q] = [line[Math.max(0, i - 2)], line[Math.min(line.length - 1, i + 2)]]
    const len = Math.hypot(q.x - p.x, q.y - p.y) || 1
    const n = { x: (-(q.y - p.y) / len) * s, y: ((q.x - p.x) / len) * s }
    const off = set + hh / 2
    const at = { x: line[i].x + n.x * off, y: line[i].y + n.y * off }
    const rot = turnTo({ x: -n.x, y: -n.y })
    if (at.x < -1 || at.y < -1 || at.x > w + 1 || at.y > h + 1) return false
    if (!c.isFree({ ...at, w: hw + 1.8, h: hh + 1.8, rot })) return false
    c.building(
      x.id,
      at,
      { w: hw, h: hh },
      {
        seed: dice.int(1, 99999),
        props: { ...(x.props ? dice.pick(x.props) : {}), roof: picks.roofs === "on" },
        rotation: rot,
      },
    )
    c.take({ ...at, w: hw + 1.4, h: hh + 1.4, rot })
    lots.push({ at, w: hw, h: hh, rot })
    paths.push({
      line: [{ x: at.x - n.x * (hh / 2 + 0.4), y: at.y - n.y * (hh / 2 + 0.4) }, line[i]],
      width: 1.3,
    })
    return true
  }
  // From the square outward: trades by it, homes further off.
  const spots = ways.flatMap((way) =>
    way.line.flatMap((p, i) =>
      [1, -1].map((s) => ({ way, i, s, d: Math.hypot(p.x - hub.x, p.y - hub.y) })),
    ),
  )
  spots.sort((p, q) => p.d - q.d)
  for (const { way, i, s, d } of spots) {
    if (d < 5) continue
    const set = way.width / 2 + dice.range(1.1, 2.2)
    const nearHub = d < Math.min(w, h) * 0.42
    const trade = nearHub ? trades.find((t) => front(t, way.line, i, s, set)) : undefined
    if (trade) trades.splice(trades.indexOf(trade), 1)
    else if (homes.length > 0)
      front(
        dice.weighted(homes, (x) => x.weight ?? 1),
        way.line,
        i,
        s,
        set,
      )
  }
  roads(c, b, [...ways, square, ...paths])
  if (stream) crossRiver(c, main, stream, 6.6, 3.4)

  // Fields where there's room left.
  const share = { none: 0, some: 5, many: 12 }[picks.farms] ?? 5
  // Nothing green grows in the snow, nor in the sand.
  const bare = picks.season === "winter" || picks.season === "desert"
  const fields = known(bare ? data.fields.slice(0, 1) : data.fields)
  let left = Math.round((share * w * h) / (66 * 48))
  for (let t = 0; t < 260 && left > 0 && fields.length > 0; t++) {
    const f = dice.weighted(fields, (x) => x.weight ?? 1)
    const size = c.recipeSize(f.id) ?? { w: 10, h: 8 }
    const at = { x: dice.range(3, w - 3), y: dice.range(3, h - 3) }
    const rot = dice.range(-7, 7)
    if (!c.isFree({ ...at, w: size.w + 1.6, h: size.h + 1.6, rot })) continue
    c.building(f.id, at, size, {
      seed: dice.int(1, 99999),
      props: f.props && dice.pick(f.props),
      rotation: rot,
    })
    c.take({ ...at, w: size.w + 1, h: size.h + 1, rot })
    left--
  }
  const dark = picks.time !== "day"
  center(c, hub, dice)
  street(c, ways, stream, lots, dice, dark)
  grow(c, b, {
    woods: picks.season === "desert" ? 1 : 1.25,
    where: (x, y) =>
      Math.min(
        ...lots.map((l) =>
          smooth(0.4, 3, Math.hypot(x - l.at.x, y - l.at.y) - Math.max(l.w, l.h) / 2),
        ),
        ...ways.map((v) => smooth(0.8, 2.6, distanceTo({ x, y }, v.line) - v.width / 2)),
      ),
  })
  return { canvas: c, ambient: ambientAt(picks.time, picks.season === "winter") }
}

/** How wide the river through a village is. */
const STREAM = 4

function center(c: Canvas, hub: Vec2, rng: Rng): void {
  const data = dataOf<VillageData>(c.kit)
  c.object(data.things.well, hub, { scale: 1.2 })
  for (const s of [-1, 1]) {
    const at = { x: hub.x + s * 4.4, y: hub.y + rng.range(-2.4, -1.4) }
    c.object(rng.pick(data.stalls), at, { rot: rng.range(-8, 8), layer: LAYERS.mid })
    const low = { x: hub.x + s * rng.range(3.4, 4.6), y: hub.y + 2.6 }
    c.object(rng.pick(data.stalls), low, { rot: 180 + rng.range(-8, 8), layer: LAYERS.mid })
  }
}

function street(
  c: Canvas,
  ways: Way[],
  stream: Vec2[] | null,
  lots: { at: Vec2; w: number; h: number; rot: number }[],
  rng: Rng,
  dark: boolean,
): void {
  const data = dataOf<VillageData>(c.kit)
  const lit: Vec2[] = []
  for (const way of ways) {
    way.line.forEach((p, i) => {
      const q = way.line[Math.min(way.line.length - 1, i + 1)]
      const len = Math.hypot(q.x - p.x, q.y - p.y)
      if (len < 0.01 || lit.some((l) => Math.hypot(l.x - p.x, l.y - p.y) < 9)) return
      const s = i % 2 === 0 ? 1 : -1
      const off = (way.width / 2 + 0.75) * s
      const at = { x: p.x - ((q.y - p.y) / len) * off, y: p.y + ((q.x - p.x) / len) * off }
      if (at.x < 0.5 || at.y < 0.5 || at.x > c.width - 0.5 || at.y > c.height - 0.5) return
      if (ways.some((v) => distanceTo(at, v.line) < v.width / 2 + 0.5)) return
      if (stream && distanceTo(at, stream) < STREAM / 2 + 1.2) return
      c.object(data.things.lamp, at)
      c.take({ ...at, w: 0.8, h: 0.8, rot: 0 })
      if (dark) c.light(at, { range: 6.5, intensity: 0.65, color: "#ffc37a" })
      lit.push(at)
    })
  }
  // Firewood, barrels and a vegetable bed around each house.
  for (const l of lots) {
    const r = (l.rot * Math.PI) / 180
    for (let i = 0; i < 9; i++) {
      const s = rng.chance(0.5) ? 1 : -1
      const [u, v] = [s * (l.w / 2 + 1.25), rng.range(-0.5, 0.4) * l.h]
      const at = {
        x: l.at.x + u * Math.cos(r) - v * Math.sin(r),
        y: l.at.y + u * Math.sin(r) + v * Math.cos(r),
      }
      if (rng.chance(0.45))
        c.stand(rng.pick(data.props.slice(2)), at, { rot: l.rot + rng.pick([0, 90, 180]) }, 0.05)
    }
  }
}
