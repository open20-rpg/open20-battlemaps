import { pointInPolygon } from "../map/model/geometry"
import { type Vec2 } from "../map/model/types"
import { rectPoints, type Rect, type SideName } from "../rooms/shapes"
import { Canvas, LAYERS, smooth, type GeneratorKit } from "./canvas"
import { DUNGEON_THEMES, type DungeonTheme, type RoomChoice } from "./dungeonThemes"
import { distanceField } from "./field"
import { type Resolved } from "./options"
import {
  hallWalls,
  makePlan,
  type Plan,
  type PlanDoor,
  type PlanLayout,
  type RoomRole,
  type RoomShape,
  type RoomWish,
} from "./plan"
import { type Rng } from "./rng"

/** Dungeons: a plan of rooms and corridors dug in rock, each room furnished from a recipe. */

const SIZES: Record<string, { rooms: [number, number]; w: number; h: number }> = {
  small: { rooms: [4, 6], w: 36, h: 27 },
  medium: { rooms: [8, 10], w: 52, h: 38 },
  large: { rooms: [13, 16], w: 68, h: 50 },
  huge: { rooms: [22, 27], w: 92, h: 66 },
}

export const LEVEL = "level-1"
const MARGIN = 3
/** Rooms come this much smaller or larger than their recipe's usual size. */
const VARY: [number, number] = [0.85, 1.12]

export interface MapDraft {
  canvas: Canvas
  /** A cellar: another level of the same map. */
  below?: Canvas
  ambient: string
}

function shapeFor(id: string, kit: GeneratorKit, mood: string, rng: Rng): RoomShape {
  const own = kit.recipe(id)?.loaded.recipe.shape?.type
  if (own === "chamfer") return "chamfer"
  if (own === "ellipse") return "round"
  // Rooms in rows (pews, cells) are laid out for four walls.
  const strict = ["prison", "throne-room", "trap-corridor", "chapel", "arena"].includes(id)
  if (strict || mood === "square") return "rect"
  const odd = mood === "varied" ? 0.65 : 0.3
  return rng.chance(odd) ? rng.pick(["chamfer", "chamfer", "apse", "ell", "round"]) : "rect"
}

interface Picked extends RoomWish {
  choice: RoomChoice
}

function wishFor(
  choice: RoomChoice,
  role: RoomRole,
  kit: GeneratorKit,
  mood: string,
  rng: Rng,
): Picked | null {
  const recipe = kit.recipe(choice.id)?.loaded.recipe
  if (!recipe) return null
  const [w, h] = recipe.size.default
  const vary = (n: number) => Math.max(5, Math.round(n * rng.range(...VARY)))
  return {
    recipe: choice.id,
    choice,
    role,
    w: vary(w),
    h: vary(h),
    shape: shapeFor(choice.id, kit, mood, rng),
  }
}

/** The rooms a dungeon of `count` would have, none twice until all have come up. */
function program(theme: DungeonTheme, count: number, kit: GeneratorKit, mood: string, rng: Rng) {
  const known = (list: RoomChoice[]) => list.filter((c) => kit.recipe(c.id))
  const wishes: Picked[] = []
  const add = (choice: RoomChoice | undefined, role: RoomRole) => {
    const wish = choice && wishFor(choice, role, kit, mood, rng)
    if (wish) wishes.push(wish)
  }
  const boss = known(theme.boss)
  const treasure = known(theme.treasure)
  const entrance = known(theme.entrance)
  if (entrance.length > 0) add(rng.pick(entrance), "entrance")
  const chests = count >= 12 ? 2 : 1
  const commons = known(theme.common)
  // What the entrance is already doesn't come up again until the rest has.
  let left = commons.filter((c) => c.id !== wishes[0]?.recipe)
  for (let i = 0; i < count - 2 - chests && commons.length > 0; i++) {
    if (left.length === 0) left = [...commons]
    const choice = rng.weighted(left, (c) => c.weight ?? 1)
    left = left.filter((c) => c !== choice)
    add(choice, "common")
  }
  for (let i = 0; i < chests && treasure.length > 0; i++) add(rng.pick(treasure), "treasure")
  if (boss.length > 0)
    add(
      rng.weighted(boss, (c) => c.weight ?? 1),
      "boss",
    )
  return wishes
}

export function doorName(d: PlanDoor, theme: DungeonTheme, rng: Rng): string {
  if (d.kind === "secret") return theme.doors.secret
  if (d.kind === "arch") return d.width === 2 ? theme.doors.wideArch : theme.doors.arch
  return rng.pick(d.width === 2 ? theme.doors.double : theme.doors.single)
}

const areaOf = (points: Vec2[]): number =>
  Math.abs(
    points.reduce((sum, a, i) => {
      const b = points[(i + 1) % points.length]
      return sum + (a.x * b.y - b.x * a.y) / 2
    }, 0),
  )

export function makeDungeon(o: Resolved, kit: GeneratorKit, rng: Rng, within?: Vec2[]): MapDraft {
  const theme = DUNGEON_THEMES[o.picks.theme] ?? DUNGEON_THEMES.classic
  const size = SIZES[o.picks.size] ?? SIZES.medium
  const { custom } = o
  const whole = custom && { w: custom.width, h: custom.height }
  const flip = !custom && !within && rng.chance(0.25)
  const usual = flip
    ? { w: Math.round(size.h * 1.15), h: Math.round(size.w * 0.9) }
    : { w: size.w, h: size.h }
  const max = whole ?? usual
  // An outline has no rock around to leave room for.
  const area = within ? areaOf(within) * 1.6 : max.w * max.h
  const count = whole ? Math.max(within ? 2 : 4, Math.round(area / 190)) : rng.int(...size.rooms)
  const wishes = program(theme, count, kit, o.picks.shapes, rng.fork("rooms"))
  const plan = makePlan(
    wishes,
    {
      layout: o.picks.layout as PlanLayout,
      max,
      exact: !!o.custom,
      margin: MARGIN,
      stairs: o.picks.stairs as "none" | "one" | "many",
      loops: { none: 0, some: 0.5, many: 1 }[o.picks.loops] ?? 0.5,
      within,
    },
    rng.fork("plan"),
  )
  const canvas = new Canvas(plan.width, plan.height, rng, kit, LEVEL)
  if (!within) digRock(canvas, plan, theme)
  buildRooms(canvas, plan, wishes, theme, o.picks.furniture)
  buildHalls(canvas, plan, theme)
  if (o.picks.furniture !== "empty") litterHalls(canvas, plan, theme)
  else lightHalls(canvas, plan, theme)
  const light = o.picks.light
  const ambient = light === "bright" ? "#ffffff" : light === "dark" ? "#5a5a6a" : theme.ambient
  return { canvas, ambient }
}

export const inPlan = (plan: Plan) => {
  const halls = plan.halls.flatMap((h) => h.rects)
  return (x: number, y: number) =>
    halls.some((r) => x > r.x && y > r.y && x < r.x + r.w && y < r.y + r.h) ||
    plan.rooms.some(
      (r) =>
        x > r.x && y > r.y && x < r.x + r.w && y < r.y + r.h && pointInPolygon({ x, y }, r.outline),
    )
}

/** The rock around: rough and pale by the walls, darker the further away. */
export function digRock(
  c: Canvas,
  plan: Plan,
  theme: Pick<DungeonTheme, "rock" | "rubble" | "trees">,
): void {
  const far = distanceField(plan.width, plan.height, inPlan(plan))
  const n = c.noise("rock", 2.2)
  const wide = c.noise("rock wide", 6)
  c.paint(theme.rock.far, 1)
  c.paint(theme.rock.mid, (x, y) => 1 - smooth(1.1, 2.9, far(x, y) + (wide(x, y) - 0.5) * 2.4))
  c.paint(theme.rock.near, (x, y) => 1 - smooth(0.25, 1.15, far(x, y) + (n(x, y) - 0.5) * 1.1))
  for (const r of plan.rooms) c.takePolygon(r.outline, 0.45)
  for (const h of plan.halls)
    for (const r of h.rects) c.takeRect(r.x - 0.45, r.y - 0.45, r.w + 0.9, r.h + 0.9)
  const rng = c.rng.fork("rubble")
  if (theme.trees) {
    for (let i = 0; i < plan.width * plan.height * 0.55; i++) {
      const at = { x: rng.range(0, plan.width), y: rng.range(0, plan.height) }
      if (far(at.x, at.y) < 2.1) continue
      const look = { rot: rng.range(0, 360), scale: rng.range(0.85, 1.2), layer: LAYERS.high }
      c.stand(rng.pick(theme.trees), at, look, -0.28)
    }
  }
  const tries = Math.round(plan.width * plan.height * 0.2)
  for (let i = 0; i < tries; i++) {
    const at = { x: rng.range(0.6, plan.width - 0.6), y: rng.range(0.6, plan.height - 0.6) }
    const off = far(at.x, at.y)
    // Loose stones lie by the walls: alone in the dark they'd look lost.
    if (off < 0.7 || off > 2.4) continue
    c.stand(rng.pick(theme.rubble), at, { rot: rng.range(0, 360), scale: rng.range(0.6, 1.1) }, 0.2)
  }
}

export function openingsOf(plan: Plan, theme: DungeonTheme, rng: Rng) {
  const names = plan.doors.map((d) => doorName(d, theme, rng))
  return (room: number) =>
    plan.doors.flatMap((d, i) =>
      d.rooms.includes(room)
        ? [
            {
              at: d.at,
              width: d.width,
              clear: 1.2,
              // One door for the two rooms it joins: the first one's.
              item: d.rooms[0] === room ? names[i] : undefined,
            },
          ]
        : [],
    )
}

function buildRooms(
  c: Canvas,
  plan: Plan,
  wishes: Picked[],
  theme: DungeonTheme,
  furniture: string,
): void {
  const rng = c.rng.fork("furnish")
  const openings = openingsOf(plan, theme, rng)
  plan.rooms.forEach((room, i) => {
    const choice = wishes.find((w) => w.recipe === room.recipe && w.role === room.role)?.choice
    const fine = room.role === "boss" || room.role === "treasure"
    const floor = fine ? theme.fineFloor : theme.floor
    const bare = furniture === "empty" || (furniture === "sparse" && rng.chance(0.5))
    const seed = rng.int(1, 99999)
    if (bare) return bareRoom(c, room.outline, floor, theme.wall, openings(i))
    c.room(room.recipe, room.outline, {
      seed,
      props: choice?.props ? rng.pick(choice.props) : undefined,
      rotation: room.turn,
      openings: openings(i),
      wall: theme.wall,
      floor: choice?.ownFloor ? undefined : floor,
    })
  })
}

/** Walls and a floor, with nothing in it. */
export function bareRoom(
  c: Canvas,
  outline: Vec2[],
  floor: string,
  wall: string,
  openings: { at: Vec2; item?: string }[],
): void {
  const link = `l${Math.round(outline[0].x * 10)}-${Math.round(outline[0].y * 10)}`
  c.floor(outline, floor, { link })
  c.wall(outline, wall, true, { link })
  const across = (at: Vec2) =>
    outline.some((a, i) => {
      const b = outline[(i + 1) % outline.length]
      return Math.abs(a.y - at.y) < 0.01 && Math.abs(b.y - at.y) < 0.01
    })
  for (const o of openings) if (o.item) c.portal(o.item, o.at, across(o.at) ? 0 : 90)
}

function buildHalls(c: Canvas, plan: Plan, theme: DungeonTheme): void {
  for (const hall of plan.halls) for (const r of hall.rects) c.floor(rectPoints(r), theme.hallFloor)
  for (const line of hallWalls(plan)) {
    const [a, b] = [line[0], line[line.length - 1]]
    const closed = line.length > 3 && a.x === b.x && a.y === b.y
    c.wall(closed ? line.slice(0, -1) : line, theme.wall, closed)
  }
  for (const hall of plan.halls) if (hall.stairs) stairs(c, hall.stairs, theme.stairs)
}

/** A flight of steps that fills `rect`, darker the further from the room. */
export function stairs(
  c: Canvas,
  s: { rect: Rect; side: SideName; up: boolean },
  texture: string,
): void {
  const { rect: r, side, up } = s
  const down = side === "n" || side === "s"
  const length = down ? r.h : r.w
  const n = Math.round(length * 3)
  for (let i = 0; i < n; i++) {
    const t = i / n
    const from = side === "s" || side === "e" ? t * length : length - (t + 1 / n) * length
    const step = down
      ? { x: r.x, y: r.y + from, w: r.w, h: length / n }
      : { x: r.x + from, y: r.y, w: length / n, h: r.h }
    const v = Math.round(255 * (up ? 0.95 - 0.35 * t : 0.85 - 0.75 * t))
    const hex = v.toString(16).padStart(2, "0")
    c.pattern(rectPoints(step), texture, { color: `#${hex}${hex}${hex}`, outline: true })
  }
}

/** Doors' floor: nothing may be left lying there. */
function keepDoorsClear(c: Canvas, plan: Plan): void {
  for (const d of plan.doors) c.takeRect(d.at.x - 1, d.at.y - 1, 2, 2)
}

interface HallSpot {
  at: Vec2
  /** Which way the wall it's by is. */
  wall: SideName
}

/** Every tile of corridor by a wall, by its middle. */
function wallSpots(plan: Plan): HallSpot[] {
  const inside = inPlan(plan)
  const out: HallSpot[] = []
  for (const hall of plan.halls) {
    if (hall.stairs) continue
    for (const r of hall.rects) {
      for (let x = r.x + 0.5; x < r.x + r.w; x++) {
        for (let y = r.y + 0.5; y < r.y + r.h; y++) {
          if (!inside(x, y - 1)) out.push({ at: { x, y }, wall: "n" })
          if (!inside(x, y + 1)) out.push({ at: { x, y }, wall: "s" })
          if (!inside(x - 1, y)) out.push({ at: { x, y }, wall: "w" })
          if (!inside(x + 1, y)) out.push({ at: { x, y }, wall: "e" })
        }
      }
    }
  }
  return out
}

const AGAINST: Record<SideName, { x: number; y: number; rot: number }> = {
  n: { x: 0, y: -1, rot: 0 },
  s: { x: 0, y: 1, rot: 180 },
  w: { x: -1, y: 0, rot: 270 },
  e: { x: 1, y: 0, rot: 90 },
}

function lightHalls(c: Canvas, plan: Plan, theme: DungeonTheme): Canvas {
  const floor = new Canvas(plan.width, plan.height, c.rng.fork("halls"), c.kit, c.level)
  keepDoorsClear(floor, plan)
  const lit: Vec2[] = []
  for (const { at, wall } of floor.rng.shuffle(wallSpots(plan))) {
    if (lit.some((p) => Math.hypot(p.x - at.x, p.y - at.y) < 7)) continue
    const v = AGAINST[wall]
    const { h } = c.size(theme.torch.item)
    const spot = { x: at.x + v.x * (0.36 - h / 2), y: at.y + v.y * (0.36 - h / 2) }
    const look = { rot: v.rot, layer: LAYERS.mid }
    if (!floor.isFree(floor.boxAt(theme.torch.item, spot, look))) continue
    c.object(theme.torch.item, spot, look)
    floor.take(floor.boxAt(theme.torch.item, spot, look))
    c.light({ x: at.x, y: at.y }, { range: 4.5, intensity: 0.62, color: theme.torch.color })
    lit.push(at)
  }
  return floor
}

function litterHalls(c: Canvas, plan: Plan, theme: DungeonTheme): void {
  const floor = lightHalls(c, plan, theme)
  const { rng } = floor
  const put = (name: string, at: Vec2, rot: number, scale = 1) => {
    if (!c.has(name) || !floor.isFree(floor.boxAt(name, at, { rot, scale }, 0.05))) return
    floor.take(floor.boxAt(name, at, { rot, scale }, 0.05))
    c.object(name, at, { rot, scale })
  }
  for (const hall of plan.halls) {
    if (!hall.end || hall.stairs) continue
    const v = AGAINST[hall.end.side]
    const name = rng.pick(theme.finds.filter((n) => Math.max(c.size(n).w, c.size(n).h) < 1.7))
    const deep = c.size(name).h / 2 + 0.16
    const wide = c.size(name).w > 0.82 ? 0.82 / c.size(name).w : 1
    put(
      name,
      { x: hall.end.at.x - v.x * deep * wide, y: hall.end.at.y - v.y * deep * wide },
      v.rot,
      wide,
    )
  }
  for (const { at, wall } of rng.shuffle(wallSpots(plan))) {
    if (!rng.chance(0.24)) continue
    const v = AGAINST[wall]
    const name = rng.pick(theme.litter)
    const { w, h } = c.size(name)
    const off = 0.36 - Math.max(w, h) / 2
    put(
      name,
      {
        x: at.x + v.x * off + (v.x === 0 ? rng.range(-0.25, 0.25) : 0),
        y: at.y + v.y * off + (v.y === 0 ? rng.range(-0.25, 0.25) : 0),
      },
      rng.range(0, 360),
    )
  }
}
