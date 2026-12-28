import { type Vec2 } from "../map/model/types"
import { rectOf, rectPoints, type Rect, type SideName } from "../rooms/shapes"
import { Canvas, LAYERS, type GeneratorKit } from "./canvas"
import { bareRoom, digRock, LEVEL, type MapDraft } from "./dungeon"
import { type RoomChoice } from "./dungeonThemes"
import { distanceField } from "./field"
import { type Resolved } from "./options"
import { hallWalls, TURN, type Plan, type PlanRoom } from "./plan"
import { type Rng } from "./rng"

/** Sewers: channels between two walkways, crossing each other, with rooms along them. */

interface SewerTheme {
  wall: string
  walk: string
  roomFloor: string
  water: { deep: string; shallow: string }
  rock: { far: string; mid: string; near: string }
  rubble: string[]
  /** How wide the water is. */
  channel: number
  light: string
  lamp: string
  litter: string[]
  /** Afloat. */
  drift: string[]
  rooms: RoomChoice[]
}

const LITTER = [
  "Farm and Harbor/Rat",
  "Dungeon/Broken Barrel",
  "Cave and Ruins/Rubble Small",
  "Magic and Alchemy/Bones",
  "Dungeon/Skull Pile",
  "Cave and Ruins/Debris Puddle",
  "Essentials/Crate",
  "Nature/Brown Mushrooms",
  "Cave and Ruins/Wood Debris",
]
const RUBBLE = [
  "Variants/Rock Cluster",
  "Cave and Ruins/Rock Formation",
  "Cave and Ruins/Rubble Medium",
]
const ROOMS: RoomChoice[] = [
  { id: "bandit-hideout", props: [{ variant: "cellar" }], weight: 1.5 },
  { id: "dungeon-storage", props: [{ variant: "cellar" }, { variant: "ruined" }] },
  { id: "alchemy-lab", props: [{ variant: "green" }] },
  { id: "ritual-chamber", props: [{ variant: "nature", round: false }] },
  { id: "guard-post", props: [{ variant: "green", roof: false }] },
  { id: "crypt", props: [{ variant: "ruined" }] },
  { id: "treasury", props: [{ variant: "cursed" }], weight: 0.6 },
]

export const SEWER_THEMES: Record<string, SewerTheme> = {
  clean: {
    wall: "Brown Brick Wall",
    walk: "Grey Brick Floor",
    roomFloor: "Rough Stone",
    water: { deep: "#2c5f66", shallow: "#6b9c97" },
    rock: { far: "Dark Soil", mid: "Dirt", near: "Rubble Ground" },
    rubble: RUBBLE,
    channel: 2,
    light: "#ffb767",
    lamp: "Cave and Ruins/Wall Torch",
    litter: LITTER,
    drift: ["Essentials/Barrel", "Cave and Ruins/Wood Debris"],
    rooms: ROOMS,
  },
  toxic: {
    wall: "Mossy Stone Wall",
    walk: "Grey Flagstones",
    roomFloor: "Rough Stone",
    water: { deep: "#40611f", shallow: "#8aa648" },
    rock: { far: "Shadow Ground", mid: "Dark Soil", near: "Peat" },
    rubble: RUBBLE,
    channel: 2,
    light: "#cfe08a",
    lamp: "Cave and Ruins/Wall Torch",
    litter: [
      ...LITTER,
      "Dungeon/Slime Puddle",
      "Dungeon/Slime Puddle",
      "Cave and Ruins/Glowing Moss",
    ],
    drift: ["Dungeon/Broken Barrel", "Cave and Ruins/Wood Debris"],
    rooms: ROOMS,
  },
  flooded: {
    wall: "Dark Stone Wall",
    walk: "Mossy Flagstones",
    roomFloor: "Rough Stone",
    water: { deep: "#28504d", shallow: "#5f8a76" },
    rock: { far: "Shadow Ground", mid: "Granite Ground", near: "Wet Mud" },
    rubble: RUBBLE,
    channel: 4,
    light: "#ffc27d",
    lamp: "Cave and Ruins/Wall Torch",
    litter: [...LITTER, "Nature/Puddle", "Variants/Marsh Reeds"],
    drift: [
      "Essentials/Barrel",
      "Essentials/Crate",
      "Farm and Harbor/Small Boat",
      "Nature/Fallen Log",
    ],
    rooms: ROOMS,
  },
}

const SIZES: Record<string, { w: number; h: number; across: number; down: number }> = {
  small: { w: 38, h: 28, across: 1, down: 1 },
  medium: { w: 52, h: 38, across: 2, down: 2 },
  large: { w: 70, h: 50, across: 2, down: 3 },
  huge: { w: 92, h: 66, across: 3, down: 4 },
}

export function makeSewer(o: Resolved, kit: GeneratorKit, rng: Rng): MapDraft {
  const { picks } = o
  const t = SEWER_THEMES[picks.theme] ?? SEWER_THEMES.clean
  const s = SIZES[picks.size] ?? SIZES.medium
  const w = o.custom?.width ?? s.w
  const h = o.custom?.height ?? s.h
  const dice = rng.fork("layout")
  const wide = t.channel + 3
  const nAcross = o.custom ? Math.max(1, Math.round(h / 22)) : s.across
  const nDown = o.custom ? Math.max(1, Math.round(w / 26)) : s.down
  const lines = (n: number, size: number) =>
    Array.from({ length: n }, (_, i) =>
      Math.round((size * (i + 0.5 + dice.range(-0.12, 0.12))) / n - wide / 2),
    )
  const rows = lines(nAcross, h)
  const cols = lines(nDown, w)

  // Rows go from edge to edge; columns join them, and some go on to the edge.
  const tunnels: { rect: Rect; across: boolean; open: [boolean, boolean] }[] = rows.map((y, i) => {
    const from = i > 0 && dice.chance(0.5) ? cols[0] : 0
    return { rect: { x: from, y, w: w - from, h: wide }, across: true, open: [from === 0, true] }
  })
  cols.forEach((x, i) => {
    const up = nAcross === 1 ? i % 2 === 0 : dice.chance(0.4)
    const down = nAcross === 1 ? !up || dice.chance(0.4) : dice.chance(0.4)
    // Each stretch a bit to one side of the last, so it doesn't end up a grid.
    const stops = [...(up ? [0] : []), ...rows, ...(down ? [h - wide] : [])]
    let last = 0
    stops.slice(1).forEach((y, k) => {
      const top = stops[k]
      const jog = k === 0 ? 0 : dice.pick([-1, 1]) * dice.int(wide + 1, wide + 4)
      last = Math.abs(last + jog) > 9 ? last - jog : last + jog
      const at = Math.min(Math.max(x + last, i === 0 ? cols[0] : 3), w - wide - 3)
      tunnels.push({
        rect: { x: at, y: top, w: wide, h: y + wide - top },
        across: false,
        open: [up && k === 0, down && k === stops.length - 2],
      })
    })
  })
  const basins = cisterns(tunnels, wide, w, h, dice)
  const plan: Plan = {
    width: w,
    height: h,
    rooms: [],
    doors: [],
    halls: [{ rects: [...tunnels.map((x) => x.rect), ...basins] }],
  }
  const wants =
    { none: 0, some: Math.round((w * h) / 330), many: Math.round((w * h) / 170) }[picks.rooms] ?? 0
  const chosen = placeRooms(plan, tunnels, basins, t, kit, wants, dice)
  // Past the edges the tunnels go on: no wall there.
  const c = new Canvas(w, h, rng, kit, LEVEL)
  digRock(c, plan, t)
  const walls = hallWalls(plan).flatMap((line) => cutAtEdges(line, w, h))
  for (const { rect } of tunnels) c.floor(rectPoints(rect), t.walk)
  for (const r of basins) c.floor(rectPoints(r), t.walk)
  for (const line of walls) c.wall(line, t.wall, false)

  const beds = tunnels.map(({ rect, across, open }) => bed(rect, across, open, t.channel))
  for (const r of beds) c.water(rectPoints(r), { ...t.water, blend: t.channel * 0.35 })
  for (const r of basins) c.water(pool(r), { ...t.water, blend: t.channel * 0.5 })

  const furnish = rng.fork("rooms")
  plan.rooms.forEach((room, i) => {
    const openings = plan.doors
      .filter((d) => d.rooms.includes(i))
      .map((d) => ({ at: d.at, item: "Single Iron Gate", width: 1, clear: 1.3 }))
    if (picks.furniture === "empty" || (picks.furniture === "sparse" && furnish.chance(0.5)))
      return bareRoom(c, room.outline, t.roomFloor, t.wall, openings)
    const props = chosen[i].props
    c.room(room.recipe, room.outline, {
      seed: furnish.int(1, 99999),
      props: props && furnish.pick(props),
      rotation: room.turn,
      openings,
      wall: t.wall,
      floor: t.roomFloor,
    })
  })
  dress(c, t, plan, tunnels, basins, beds, picks.furniture !== "empty")
  const ambient = { bright: "#ffffff", dark: "#5a5a6a" }[picks.light] ?? "#96949c"
  return { canvas: c, ambient }
}

/** A wider chamber with a pool where some of the channels meet. */
function cisterns(
  tunnels: { rect: Rect; across: boolean }[],
  wide: number,
  w: number,
  h: number,
  rng: Rng,
): Rect[] {
  const out: Rect[] = []
  const meets = tunnels
    .filter((a) => a.across)
    .flatMap(({ rect: a }) =>
      tunnels
        .filter(({ rect: b, across }) => !across && b.y < a.y + a.h && b.y + b.h > a.y)
        .map(({ rect: b }) => ({ x: b.x + wide / 2, y: a.y + wide / 2 })),
    )
  const size = wide + 6
  for (const p of rng.shuffle(meets)) {
    const r = { x: p.x - size / 2, y: p.y - size / 2, w: size, h: size }
    if (r.x < 2 || r.y < 2 || r.x + size > w - 2 || r.y + size > h - 2) continue
    if (out.some((o) => Math.abs(o.x - r.x) < size + 6 && Math.abs(o.y - r.y) < size + 6)) continue
    out.push(r)
    if (out.length >= Math.max(1, Math.round((w * h) / 1900))) break
  }
  return out
}

/** The water in a cistern: an octagon with a walkway around it. */
function pool(r: Rect): Vec2[] {
  const reach = r.w / 2 - 1.5
  const at = { x: r.x + r.w / 2, y: r.y + r.h / 2 }
  return Array.from({ length: 8 }, (_, i) => {
    const a = ((i + 0.5) * Math.PI) / 4
    const long = reach / Math.cos(Math.PI / 8)
    return { x: at.x + Math.cos(a) * long, y: at.y + Math.sin(a) * long }
  })
}

/** The middle of a tunnel: from edge to edge, short of the wall where it ends. */
function bed(r: Rect, across: boolean, open: [boolean, boolean], channel: number): Rect {
  const side = ((across ? r.h : r.w) - channel) / 2
  const [a, z] = [open[0] ? -3 : side, open[1] ? -3 : side]
  return across
    ? { x: r.x + a, y: r.y + side, w: r.w - a - z, h: channel }
    : { x: r.x + side, y: r.y + a, w: channel, h: r.h - a - z }
}

/** The pieces of a line that aren't along the map's edge. */
function cutAtEdges(line: Vec2[], w: number, h: number): Vec2[][] {
  const out: Vec2[][] = []
  let run: Vec2[] = [line[0]]
  line.slice(1).forEach((b, i) => {
    const a = line[i]
    const edge =
      (a.x === b.x && (a.x === 0 || a.x === w)) || (a.y === b.y && (a.y === 0 || a.y === h))
    if (edge) {
      if (run.length > 1) out.push(run)
      run = [b]
    } else run.push(b)
  })
  if (run.length > 1) out.push(run)
  return out
}

function placeRooms(
  plan: Plan,
  tunnels: { rect: Rect; across: boolean }[],
  basins: Rect[],
  t: SewerTheme,
  kit: GeneratorKit,
  wants: number,
  rng: Rng,
): RoomChoice[] {
  const chosen: RoomChoice[] = []
  const known = t.rooms.filter((r) => kit.recipe(r.id))
  let left = [...known]
  const clash = (r: Rect, pad: number) =>
    [
      ...tunnels.map((x) => ({ r: x.rect, pad: 0 })),
      ...basins.map((r) => ({ r, pad: 0 })),
      ...plan.rooms.map((x) => ({ r: x as Rect, pad })),
    ].some(
      (o) =>
        r.x < o.r.x + o.r.w + o.pad &&
        r.x + r.w + o.pad > o.r.x &&
        r.y < o.r.y + o.r.h + o.pad &&
        r.y + r.h + o.pad > o.r.y,
    )
  for (let n = 0; n < wants && known.length > 0; n++) {
    if (left.length === 0) left = [...known]
    const choice = rng.weighted(left, (r) => r.weight ?? 1)
    left = left.filter((r) => r !== choice)
    const size = kit.recipe(choice.id)?.loaded.recipe.size.default ?? [8, 7]
    for (let k = 0; k < 60; k++) {
      const tunnel = rng.pick(tunnels)
      const s = tunnel.rect
      const side: SideName = tunnel.across ? rng.pick(["n", "s"]) : rng.pick(["e", "w"])
      const [w, d] = [Math.max(5, size[0] + rng.int(-1, 1)), Math.max(5, size[1] + rng.int(-1, 0))]
      const front: SideName = ({ n: "s", s: "n", e: "w", w: "e" } as const)[side]
      const box = { w: tunnel.across ? w : d, h: tunnel.across ? d : w }
      const at: Rect = tunnel.across
        ? {
            x: s.x + rng.int(0, Math.max(0, s.w - box.w)),
            y: side === "n" ? s.y - box.h : s.y + s.h,
            ...box,
          }
        : {
            x: side === "w" ? s.x - box.w : s.x + s.w,
            y: s.y + rng.int(0, Math.max(0, s.h - box.h)),
            ...box,
          }
      const m = 1.5
      if (at.x < m || at.y < m || at.x + at.w > plan.width - m || at.y + at.h > plan.height - m)
        continue
      if (clash(at, 1)) continue
      const door = tunnel.across
        ? { x: at.x + Math.floor(at.w / 2) + 0.5, y: side === "n" ? s.y : s.y + s.h }
        : { x: side === "w" ? s.x : s.x + s.w, y: at.y + Math.floor(at.h / 2) + 0.5 }
      const room: PlanRoom = {
        recipe: choice.id,
        shape: "rect",
        role: "common",
        ...at,
        turn: TURN[front],
        outline: rectPoints(at),
        parent: -1,
        depth: 1,
      }
      plan.rooms.push(room)
      plan.doors.push({
        at: door,
        side: front,
        width: 1,
        rooms: [plan.rooms.length - 1],
        kind: "door",
      })
      chosen.push(choice)
      break
    }
  }
  return chosen
}

function dress(
  c: Canvas,
  t: SewerTheme,
  plan: Plan,
  tunnels: { rect: Rect; across: boolean; open: [boolean, boolean] }[],
  basins: Rect[],
  channels: Rect[],
  litter: boolean,
): void {
  const beds = [...channels, ...basins.map((r) => rectOf(pool(r)))]
  // A sheet of its own: on the map's the tunnels are taken, by the rock.
  const s = new Canvas(c.width, c.height, c.rng.fork("dress"), c.kit, c.level)
  const { rng } = s
  const inBed = (x: number, y: number, pad = 0) =>
    beds.some((r) => x > r.x - pad && y > r.y - pad && x < r.x + r.w + pad && y < r.y + r.h + pad)
  const inTunnel = (x: number, y: number) =>
    [...tunnels.map((n) => n.rect), ...basins].some(
      (r) => x > r.x && y > r.y && x < r.x + r.w && y < r.y + r.h,
    )
  // Planks over the water: by every door, and every so often.
  const spans: Rect[] = []
  const plank = rng.pick(["Oak Planks", "Limestone Slabs", "Grey Weathered Planks"])
  const over = (at: Vec2, across: boolean) => {
    const long = t.channel + 0.7
    const r = across
      ? { x: at.x - 0.7, y: at.y - long / 2, w: 1.4, h: long }
      : { x: at.x - long / 2, y: at.y - 0.7, w: long, h: 1.4 }
    // Nor past the end of a channel, where there's only a wall to stand on.
    const ends = across ? [r.x, r.x + r.w] : [r.y, r.y + r.h]
    if (!ends.every((v) => (across ? inBed(v, at.y) : inBed(at.x, v)))) return
    const near = (o: Rect) => Math.hypot(o.x + o.w / 2 - at.x, o.y + o.h / 2 - at.y) < 6
    // Not where two channels meet.
    const waters = beds.filter(
      (b) =>
        r.x < b.x + b.w + 0.6 &&
        r.x + r.w + 0.6 > b.x &&
        r.y < b.y + b.h + 0.6 &&
        r.y + r.h + 0.6 > b.y,
    )
    if (waters.length > 1 || spans.some(near)) return
    spans.push(r)
    c.pattern(rectPoints(r), plank, {
      layer: LAYERS.water + 40,
      outline: true,
      rotation: across ? 0 : 90,
    })
    s.takeRect(r.x - 0.2, r.y - 0.2, r.w + 0.4, r.h + 0.4)
  }
  for (const d of plan.doors) {
    const { rect, across } =
      tunnels.find(
        ({ rect: r }) =>
          d.at.x >= r.x && d.at.x <= r.x + r.w && d.at.y >= r.y && d.at.y <= r.y + r.h,
      ) ?? tunnels[0]
    over(
      across ? { x: d.at.x, y: rect.y + rect.h / 2 } : { x: rect.x + rect.w / 2, y: d.at.y },
      across,
    )
    s.takeRect(d.at.x - 1, d.at.y - 1, 2, 2)
  }
  for (const { rect: r, across } of tunnels) {
    const len = across ? r.w : r.h
    for (let d = rng.range(5, 9); d < len - 4; d += rng.range(10, 14))
      over(across ? { x: r.x + d, y: r.y + r.h / 2 } : { x: r.x + r.w / 2, y: r.y + d }, across)
  }
  const dry = distanceField(c.width, c.height, (x, y) => !inTunnel(x, y) || inBed(x, y))
  const lit: Vec2[] = []
  const spots: { at: Vec2; rot: number }[] = []
  for (let x = 0.5; x < c.width; x++) {
    for (let y = 0.5; y < c.height; y++) {
      if (!inTunnel(x, y) || inBed(x, y)) continue
      const sides: [number, number, number][] = [
        [0, -1, 0],
        [1, 0, 90],
        [0, 1, 180],
        [-1, 0, 270],
      ]
      for (const [dx, dy, rot] of sides) {
        const out = { x: x + dx, y: y + dy }
        if (inTunnel(out.x, out.y) || out.x < 0 || out.y < 0 || out.x > c.width || out.y > c.height)
          continue
        spots.push({ at: { x: x + dx * 0.12, y: y + dy * 0.12 }, rot })
      }
    }
  }
  for (const { at, rot } of rng.shuffle(spots)) {
    if (lit.some((p) => Math.hypot(p.x - at.x, p.y - at.y) < 7.5)) continue
    if (!s.isFree(s.boxAt(t.lamp, at, { rot }))) continue
    c.object(t.lamp, at, { rot, layer: LAYERS.mid })
    s.take(s.boxAt(t.lamp, at, { rot }))
    c.light(at, { range: 5, intensity: 0.65, color: t.light })
    lit.push(at)
  }
  if (!litter) return
  for (const { at } of rng.shuffle(spots)) {
    if (!rng.chance(0.3)) continue
    const name = rng.pick(t.litter)
    const scale = Math.min(rng.range(0.8, 1), 1.05 / Math.max(c.size(name).w, c.size(name).h))
    const look = { rot: rng.range(0, 360), scale }
    if (dry(at.x, at.y) < 0.2 || !s.isFree(s.boxAt(name, at, look, 0.04))) continue
    c.object(name, at, look)
    s.take(s.boxAt(name, at, look, 0.04))
  }
  for (const r of beds) {
    for (let i = 0; i < (r.w * r.h) / 26; i++) {
      const at = {
        x: rng.range(r.x + 0.8, r.x + r.w - 0.8),
        y: rng.range(r.y + 0.8, r.y + r.h - 0.8),
      }
      const name = rng.pick(t.drift)
      const scale = Math.min(0.9, (t.channel * 0.55) / Math.max(c.size(name).w, c.size(name).h))
      const look = { rot: rng.range(0, 360), scale, shadow: false }
      if (!s.isFree(s.boxAt(name, at, look, 0.2))) continue
      c.object(name, at, look)
      s.take(s.boxAt(name, at, look, 0.2))
    }
  }
  if (t.light === SEWER_THEMES.toxic.light) {
    for (const r of beds) {
      const n = Math.max(1, Math.round(Math.max(r.w, r.h) / 7))
      for (let i = 0; i < n; i++) {
        const k = (i + 0.5) / n
        const at =
          r.w > r.h
            ? { x: r.x + r.w * k, y: r.y + r.h / 2 }
            : { x: r.x + r.w / 2, y: r.y + r.h * k }
        c.light(at, { range: 4.5, intensity: 0.45, color: "#a8ee3c", shadow: false })
      }
    }
  }
}
